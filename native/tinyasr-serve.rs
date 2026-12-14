//! Live recognition for the DeepSeek Harness voice-input provider.
//!
//! Reads a line protocol from stdin and writes one line per result to stdout,
//! keeping the models loaded between recordings:
//!
//! ```text
//! START <id> <langs>      begin a recording; langs are comma separated
//! DATA <id> <base64>      one chunk of little-endian f32 mono 16 kHz samples
//! END <id>                finish the recording
//! ```
//!
//! Answers: `PARTIAL <id> <text>` after each chunk, `FINAL <id> <text>` at the
//! end, `ERROR <id> <message>` on failure.

use std::io::{BufRead, Write};
use std::time::Instant;

use tinyasr::{Event, Files, Models, Options, Session, Transcription, Word};

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Decode standard base64 with optional padding.
fn base64(text: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut acc = 0u32;
    let mut bits = 0u32;
    for &byte in text {
        if byte == b'=' || byte.is_ascii_whitespace() {
            continue;
        }
        let value = B64.iter().position(|&c| c == byte)? as u32;
        acc = (acc << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

/// Little-endian f32 samples from decoded bytes.
fn samples(bytes: &[u8]) -> Vec<f32> {
    bytes.chunks_exact(4)
        .map(|chunk| f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]))
        .collect()
}

/// Join words the way the library's demo does.
fn join_words(words: &[Word]) -> String {
    let mut out = String::new();
    for (index, word) in words.iter().enumerate() {
        if index > 0 && !word.join {
            out.push(' ');
        }
        out.push_str(&word.text);
    }
    out.replace('\n', " ")
}

fn say(id: u32, kind: &str, text: &str) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{kind} {id} {text}");
    let _ = out.flush();
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let value = |key: &str| args.iter().position(|a| a == key).and_then(|i| args.get(i + 1)).cloned();
    let (Some(model), Some(vad)) = (value("--model"), value("--vad")) else {
        eprintln!("usage: tinyasr-cli --serve --model <tzf> --vad <onnx> [--para <tpar>] [--threads n] [--beam n]");
        std::process::exit(2);
    };
    let threads: usize = value("--threads").and_then(|v| v.parse().ok()).unwrap_or(1);
    let beam: usize = value("--beam").and_then(|v| v.parse().ok()).unwrap_or(tinyasr::DEFAULT_BEAM);

    let asr = std::fs::read(&model).expect("model");
    let vad_bytes = std::fs::read(&vad).expect("vad");
    let mut models = Models::load(Files { asr: &asr, vad: &vad_bytes }).expect("load models");
    if let Some(path) = value("--para") {
        let bytes = std::fs::read(&path).expect("tinypar");
        models.set_para(Some(&bytes)).expect("tinypar");
    }
    models.set_threads(threads.max(1));

    let stdin = std::io::stdin();
    let mut lines = stdin.lock().lines();
    while let Some(Ok(line)) = lines.next() {
        let mut parts = line.splitn(3, ' ');
        let Some(command) = parts.next() else { continue };
        if command != "START" && command != "STARTF" {
            continue;
        }
        let file_mode = command == "STARTF";
        let id: u32 = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        let langs: Vec<&str> = parts.next().unwrap_or("ru").split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
        let started = Instant::now();
        if file_mode {
            let mut audio: Vec<f32> = Vec::new();
            loop {
                let Some(Ok(line)) = lines.next() else { return };
                let mut parts = line.splitn(3, ' ');
                match parts.next() {
                    Some("DATA") => {
                        let _id = parts.next();
                        let Some(encoded) = parts.next() else { continue };
                        match base64(encoded.as_bytes()) {
                            Some(bytes) => audio.extend(samples(&bytes)),
                            None => say(id, "ERROR", "invalid base64"),
                        }
                    }
                    Some("END") => {
                        let mut words: Vec<Word> = Vec::new();
                        for piece in Transcription::new(&models, &audio, &langs, beam) {
                            words.extend(piece);
                        }
                        say(id, "FINAL", &join_words(&words));
                        eprintln!("tinyasr-serve: file {} took {} ms", id, started.elapsed().as_millis());
                        break;
                    }
                    Some(_) | None => continue,
                }
            }
            continue;
        }
        let mut session = Session::new(&models, &langs, Options { beam, ..Options::default() });
        let mut final_words: Vec<Word> = Vec::new();
        let mut display: Vec<Word> = Vec::new();
        loop {
            let Some(Ok(line)) = lines.next() else { return };
            let mut parts = line.splitn(3, ' ');
            match parts.next() {
                Some("DATA") => {
                    let _id = parts.next();
                    let Some(encoded) = parts.next() else { continue };
                    let Some(bytes) = base64(encoded.as_bytes()) else {
                        say(id, "ERROR", "invalid base64");
                        continue;
                    };
                    let chunk = samples(&bytes);
                    if chunk.is_empty() {
                        continue;
                    }
                    let events = session.push(&chunk);
                    apply(&mut final_words, &mut display, events);
                    say(id, "PARTIAL", &join_words(&display));
                }
                Some("END") => {
                    let events = session.finish();
                    apply(&mut final_words, &mut display, events);
                    say(id, "FINAL", &join_words(&display));
                    eprintln!("tinyasr-serve: {} took {} ms", id, started.elapsed().as_millis());
                    break;
                }
                Some(_) | None => continue,
            }
        }
    }
}

/// Fold session events into final words and the current display.
fn apply(final_words: &mut Vec<Word>, display: &mut Vec<Word>, events: Vec<Event>) {
    for event in events {
        match event {
            Event::Commit(words) => {
                final_words.extend(words);
                *display = final_words.clone();
            }
            Event::Replace(words) => {
                *final_words = words;
                *display = final_words.clone();
            }
            Event::Partial { open, tail } => {
                let mut next = final_words.clone();
                next.extend(open);
                next.extend(tail);
                *display = next;
            }
            Event::Language(_) | Event::Eou { .. } => {}
        }
    }
}
