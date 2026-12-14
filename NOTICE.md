This bundle runs the tinyasr speech recognizer locally. The `native/` files are GPL-3.0-or-later
adapter sources; the bundle does not distribute the upstream recognizer binaries or models.

- tinyasr, including the model files in tinyasr/models/, is licensed under the
  GNU General Public License v3.0 or later: https://github.com/dkaraush/tinyasr
  (source stays in this workspace; the compiled binary and models are local only).
- Voice activity detection uses Silero VAD (MIT):
  https://github.com/snakers4/silero-vad
- The microphone button and the chat UI belong to DeepSeek Harness.

If this bundle is ever distributed together with the tinyasr binary or models, the
GPL requires publishing the complete corresponding source code.
