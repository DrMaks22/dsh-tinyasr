//! One-shot command line recognizer: a finished 16 kHz mono PCM16 WAV in, JSON with the text out.
//!
//! Used by the DeepSeek Harness `dsh-tinyasr` provider, which gunzips the model files once and
//! spawns this binary for each recording.
//!
//! ```text
//! tinyasr-cli --model model.tzf --vad silero_vad.onnx --wav recording.wav [--lang ru]
//!             [--beam 4] [--threads 4] [--para tinypar.tpar]
//! ```
//!
//! stdout: one JSON object `{"text":..,"language":..,"audioSeconds":..,"inferenceSeconds":..}`;
//! a failure prints `{"error":..}` to stderr and exits with status 1.

use std::io::Write;
use std::time::Instant;

use tinyasr::{Files, Models, Transcription, Word};

fn fail(message: &str) -> ! {
    let escaped = message.replace('\\', "\\\\").replace('"', "\\\"");
    eprintln!("{{\"error\":\"{escaped}\"}}");
    std::process::exit(1);
}

fn value<'a>(args: &'a [String], key: &str) -> Option<&'a str> {
    args.iter().position(|a| a == key).and_then(|i| args.get(i + 1)).map(String::as_str)
}

/// Read a canonical 16 kHz mono PCM16 WAV recording into f32 samples.
fn read_wav(path: &str) -> Vec<f32> {
    let data = std::fs::read(path).unwrap_or_else(|e| fail(&format!("cannot read {path}: {e}")));
    if data.len() < 44 || &data[0..4] != b"RIFF" || &data[8..12] != b"WAVE" {
        fail("audio is not a RIFF/WAVE file");
    }
    let mut fmt = None;
    let mut pcm: Option<&[u8]> = None;
    let mut at = 12;
    while at + 8 <= data.len() {
        let id = &data[at..at + 4];
        let size = u32::from_le_bytes([data[at + 4], data[at + 5], data[at + 6], data[at + 7]]) as usize;
        let body = at + 8;
        let end = body.saturating_add(size).min(data.len());
        match id {
            b"fmt " if body + 16 <= data.len() => {
                fmt = Some((
                    u16::from_le_bytes([data[body], data[body + 1]]),
                    u16::from_le_bytes([data[body + 2], data[body + 3]]),
                    u32::from_le_bytes([data[body + 4], data[body + 5], data[body + 6], data[body + 7]]),
                    u16::from_le_bytes([data[body + 14], data[body + 15]]),
                ));
            }
            b"data" => pcm = Some(&data[body..end]),
            _ => {}
        }
        at = body + size + (size & 1);
    }
    let Some((format, channels, rate, bits)) = fmt else { fail("WAV has no fmt chunk") };
    let Some(pcm) = pcm else { fail("WAV has no data chunk") };
    if format != 1 || channels != 1 || rate != 16_000 || bits != 16 {
        fail("audio must be mono 16 kHz PCM16");
    }
    pcm.chunks_exact(2).map(|s| f32::from(i16::from_le_bytes([s[0], s[1]])) / 32_768.0).collect()
}

/// Join recognized words the way the library's own demo does.
fn text(words: &[Word]) -> String {
    let mut out = String::new();
    for (i, word) in words.iter().enumerate() {
        if i > 0 && !word.join {
            out.push(' ');
        }
        out.push_str(&word.text);
    }
    out
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(model) = value(&args, "--model") else { fail("--model is required") };
    let Some(vad) = value(&args, "--vad") else { fail("--vad is required") };
    let Some(wav) = value(&args, "--wav") else { fail("--wav is required") };
    let lang = value(&args, "--lang").unwrap_or("auto");
    let beam: usize = value(&args, "--beam").and_then(|v| v.parse().ok()).unwrap_or(tinyasr::DEFAULT_BEAM);
    let threads: usize = value(&args, "--threads").and_then(|v| v.parse().ok()).unwrap_or(1);

    let audio = read_wav(wav);
    let asr = std::fs::read(model).unwrap_or_else(|e| fail(&format!("cannot read model {model}: {e}")));
    let vad_bytes = std::fs::read(vad).unwrap_or_else(|e| fail(&format!("cannot read VAD {vad}: {e}")));
    let started = Instant::now();
    let mut models = Models::load(Files { asr: &asr, vad: &vad_bytes }).unwrap_or_else(|e| fail(e));
    if let Some(para) = value(&args, "--para") {
        let bytes = std::fs::read(para).unwrap_or_else(|e| fail(&format!("cannot read tinypar {para}: {e}")));
        models.set_para(Some(&bytes)).unwrap_or_else(|e| fail(e));
    }
    models.set_threads(threads.max(1));

    let all: Vec<&str> = models.langs();
    let wanted: Vec<&str> = if lang.eq_ignore_ascii_case("auto") || lang.is_empty() {
        all.clone()
    } else {
        let mut picked: Vec<&str> = Vec::new();
        for wanted in lang.split(',') {
            let wanted = wanted.trim();
            if wanted.is_empty() {
                continue;
            }
            match all.iter().copied().find(|c| c.eq_ignore_ascii_case(wanted)) {
                Some(code) => picked.push(code),
                None => fail(&format!("model has no language {wanted}; has {}", all.join(","))),
            }
        }
        if picked.is_empty() {
            fail(&format!("no language selected; model has {}", all.join(",")));
        }
        picked
    };

    let mut words = Vec::new();
    let mut heard = String::new();
    {
        let mut run = Transcription::new(&models, &audio, &wanted, beam);
        heard.push_str(run.lang());
        for piece in run.by_ref() {
            words.extend(piece);
        }
        heard = run.lang().to_string();
    }
    let audio_seconds = audio.len() as f64 / 16_000.0;
    let inference_seconds = started.elapsed().as_secs_f64();
    let escaped = text(&words).replace('\\', "\\\\").replace('"', "\\\"");
    let out = format!(
        "{{\"text\":\"{escaped}\",\"language\":\"{heard}\",\"audioSeconds\":{audio_seconds:.3},\"inferenceSeconds\":{inference_seconds:.3}}}\n"
    );
    std::io::stdout().write_all(out.as_bytes()).unwrap_or_else(|e| fail(&format!("cannot write output: {e}")));
}
