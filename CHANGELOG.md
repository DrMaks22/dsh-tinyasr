# Changelog

All notable changes to this plugin. The public package starts at 1.2.0.

## 1.14.0 — 29 December 2026

- Declare support for DSH `^0.4.0-rc.1`; the live Host and Client contracts used by the plugin
  remain compatible with `0.4.0-rc.1`.
- Compose with the official voice-input bundle without inserting duplicate service, API, or UI rows.
  Register only `tinyasr-local` and target the existing speech/API rows; automatic selection keeps
  the shipped providers and puts the offline provider first.
- Document the required bundle ordering and update the publishing compatibility guide.

## 1.13.0 — 15 December 2026

- Find language, text cleanup, and the term glossary under **Settings → Voice input**.
  The plugin detail page points to Settings instead of rendering a second form.
- The glossary and engine diagnostics expand in place. Recognition, existing preferences,
  and the stock microphone/recording workflow are unchanged.
- The TinyASR description and Discover index no longer reference an unrelated collection.

## 1.12.0 — 15 December 2026

- On DSH 0.3.0-rc.2, recover interrupted dictation into the original session's draft without
  sending it. Use scoped input actions and keep an explicit recovery action if the draft changed.
- Share the five-minute recording limits with recovery, preserve the recognition language, and
  use the Host's authenticated routes and public model catalog. Cleanup stays independent of the
  chat model and defaults to DeepSeek 4.1 Flash.
- Isolate cancelled resident jobs from their replacements, respect pipe backpressure, and keep
  settings/glossary writes atomic. Backups no longer copy the mobile credential-bearing file.
- Native adapter sources and a staging-based `pack:release` make builds reproducible without
  replacing the local DSH patch. Existing recognition weights and VAD are unchanged.

## 1.11.0 — 7 December 2026

- State safety net: on every start the plugin copies `settings.json`, `glossary.json` and the mobile
  plugin's `voice-settings.json` into `<dataDir>/backups` with a timestamp, keeping five copies. Those
  files live outside the package directory and outside `~/.dsh`, so a plugin update or a profile reset
  no longer takes them with it.

## 1.10.2 — 7 December 2026

- Recovery housekeeping: the tap buffer stops growing at 310 s, an unclaimed transcript expires after
  10 minutes, discards are logged (`tap discard`), and `tap`/`recover` lines carry the session tail so
  a recovery can be traced to its conversation.

## 1.10.1 — 7 December 2026

- The recovery keeps the conversation captured when the recording started instead of reading it
  when the recorder cancels — by then the DOM already belongs to the conversation the user switched
  to, which is why the text was inserted into the wrong chat. A `waiting` log line shows when the
  text waits for its own conversation.

## 1.10.0 — 7 December 2026

- Switching chats (or leaving the conversation) while dictating no longer loses the take. The
  recorder still unmounts and cancels, but a silent parallel tap transcribes its own copy and
  stashes the text per conversation; returning to that conversation inserts the text into the draft
  without sending it. The tap logs `tap`/`recover` stages in `client.log`.
- The recovery is client-side only: reload the page to pick it up.

## 1.9.0 — 7 December 2026

- When both single-language passes come back empty, one combined-language pass decodes the take
  before the recognizer gives up. A phone take that the language passes miss (mixed speech, a quiet
  or interrupted recording) is now more likely to produce text instead of an empty result.

## 1.8.0 — 7 December 2026

- A take is never lost to an empty resident result: when the resident worker returns no text for a
  recording longer than 0.6 s, the take is retried once through a process per recording (the first
  dictation after a restart used to come back empty).
- The mobile voice bridge is confirmed by `/api/tinyasr/state` (`mobileBridge: true`).

## 1.7.1 — 6 December 2026

- `/api/tinyasr/state` reports whether the mobile voice bridge is installed, which makes the mobile
  path verifiable from the desktop after a restart.

## 1.7.0 — 6 December 2026

- Mobile voice works with the local recognizer: the plugin bridges the DSH speech registry to the
  call shape the mobile plugin's `host` provider expects (`resolve()` without a request and
  `transcribe(audio, { signal })`). The provider choice on the phone stays zero-configuration, and
  the audio never leaves the computer.
- `lib/mobile-bridge.js` with unit tests, including one against the real `dsh-mobile-plugin`
  `host.js` when the plugin is installed.

## 1.6.0 — 6 December 2026

- The cleanup model is an explicit choice, not the chat's model: the default is
  `deepseek-account/deepseek-flash`, and the card lists every model the connected providers
  advertise (`GET /api/tinyasr/models`) in a dropdown with **Apply** and **Reset**. Working with
  another model in the chat no longer changes dictation cleanup.
- Reset returns to DeepSeek Flash, not to the session model.

## 1.5.0 — 6 December 2026

- The cleanup model picker is back in the settings card: it shows the session default and lets you
  set any provider/model pair connected to Harness, with **Apply** and **Reset**. The picker was
  dropped during the card redesign, so only the DeepSeek switch remained visible.
- The card smoke test now fails if the picker disappears again.

## 1.4.0 — 6 December 2026

- The additional language of the model is selectable in the card again, next to `auto`, `ru` and
  `en`. Descriptions, titles, README and the marketplace entry stay Russian and English only, so the
  feature is available without being advertised.

## 1.3.0 — 5 December 2026

- Russian and English were the only language choices in this version. Other CIS languages are
  planned.
- Titles, bundle descriptions, README, publishing guide, marketplace entry and the plugin index
  describe the plugin as offline Russian and English dictation.
- The model file is referenced through a neutral name (`tinyasr.tzf.gz`) so configurations do not
  encode the language mix of the model file.

## 1.2.0 — 5 December 2026 (public release)

- Recordings survive focus loss: capture-phase listeners on `blur`/`visibilitychange` keep the
  built-in recorder alive while a take is running, so switching windows no longer discards it.
  Escape and the cancel button still cancel, and switching chats still unmounts the recorder.
- A cleanup failure can no longer sink a take: `transcribe` falls back to the recognized text when
  polishing throws (for example when the selected model provider is not configured).
- The cleanup model is selectable in the card (provider/model pair, default: the session model).
- Recording limit 300 s, 16 MiB audio, cleanup up to 3000 output tokens, deadline cap 30 s.
- Send-as-stop verifies the draft before and after clicking, retries once, and logs every stage.
- Portable test suite (`npm test`): units, routes with a mocked provider, client allowlist guard and
  a card smoke test. Publishing metadata, GPL-3.0 LICENSE, public README and PUBLISHING guide.
- `npm pack` swaps `cordis.patch.yml` for the path-free `cordis.patch.example.yml`, so the tarball
  never contains the author's home directory.
- Fixed after the audit: a missing live-worker binary no longer kills the Host (the spawn `error`
  event had no handler); the settings card no longer re-fetches `/state` on every render (the
  translator was a fresh effect dependency); Send-as-stop never mistakes the Cancel button for Stop;
  a corrupt `glossary.json`/`settings.json` is moved aside instead of being overwritten; `~` in
  configured paths is expanded; the saved `strategy` setting is actually used; the inference timeout
  covers 300 s recordings; the locale descriptions state the optional cleanup request honestly.

## 1.11.0 — 5 December 2026

- Recording limit raised from 120 s to 300 s (`api-speech-to-text`: `maxDurationSeconds`, 16 MiB
  audio); the built-in recorder stops exactly at this limit, which was the "self-stop" at 120 s.
- The cleanup model is selectable: the card stores `polishProvider`/`polishModel` through the
  settings service; the session default (DeepSeek) stays unless a pair is set.
- Cleanup for long transcripts: up to 3000 output tokens, deadline cap 30 s, rejected replies now
  log their length.
- Send-as-stop verifies the draft before clicking and after it, retries once, and logs every stage.

## 1.10.0 — 5 December 2026

- Reverted to the built-in microphone. The own recorder referenced a `resample` helper that had
  disappeared in an earlier rewrite: every audio block threw `Uncaught ReferenceError`, the page
  died and the Harness window showed an empty white screen. The helper is restored and the own
  microphone is dormant behind `OWN_MIC = false` until it is tested end to end.
- The built-in voice UI row is composed again; the settings card, the Send-as-stop behaviour and the
  button sizing stay.

## 1.9.0 — 5 December 2026

- The microphone no longer writes to the clipboard: a failed insertion opened unrelated windows
  through clipboard tooling (the same window appeared on Cmd+V). The text stays in the plugin and a
  small **Insert** button retries it, first at the current caret.
- `AudioContext` is created with the device's own rate and resampled to 16 kHz instead of forcing a
  16 kHz context, which is safer with aggregate/Bluetooth devices.
- Every microphone stage (`recording`, `denied`, `audio-context-failed`, `insert-ok`,
  `insert-failed`, `error`) and every page error is reported to `client.log`.

## 1.8.0 — 5 December 2026

- The plugin owns the microphone button. The built-in voice UI row is no longer composed: its
  recorder cancels on window blur and visibility changes, which showed up as 1 s and 17 s recordings
  that vanished without a transcript.
- New recorder: records regardless of focus until Stop/Send/Alt+V, caps at 120 s, encodes a canonical
  16 kHz WAV and posts it to `/api/tinyasr/transcribe` (glossary, cleanup, telemetry included).
- Send keeps working as Stop-and-send with the new recorder; the button is sized like Send.

## 1.7.0 — 5 December 2026

- Cleanup deadline scales with the transcript: `base + 6 ms per character above 300`, capped at 20 s.
  Telemetry showed two real long dictations (925 and 1595 characters) losing the cleanup at the flat
  6 s timeout; 900 characters now get 9.6 s and 2000 characters 16.2 s.

## 1.6.1 — 5 December 2026

- Fixed the overlapping glossary inputs: the card now sets `box-sizing: border-box` for every control,
  so `width: 100%` no longer adds padding and border on top of the column width.

## 1.6.0 — 5 December 2026

- Settings card is a responsive four-card grid: engine, language, cleanup and glossary; two columns
  on wide panels, one column below 620 px, equal heights, controls pinned to the card bottom.
- Glossary modal inputs no longer overlap: grid columns use `minmax(0,1fr)` and every input has
  `min-width: 0`; the add form is a labelled two-column row with a full-width button.
- The client beacon no longer reports a `live` slot that does not exist.

## 1.5.0 — 5 December 2026

- Card layout v3: engine and language side by side in one panel row, then the cleanup block and the
  glossary block; language options are now language sets (`Русский + английский`,
  `Русский + английский`) plus single languages.
- The built-in recorder's phase changes are reported to the Host (`client.log`), so a dropped
  recording leaves its final phase and message behind.

## 1.4.0 — 5 December 2026

- Settings card v2: segmented language control, engine row with a status dot and a check button,
  glossary as a summary line with a **Manage** modal (search, terms grouped by their target spelling,
  collapsible variants, add form). The modal keeps its own scroll, so the card stays short.
- Composer integration for the built-in voice input: the microphone and stop buttons are sized like
  Send (measured at runtime), and pressing Send while recording stops the recording, waits for the
  transcript and then sends the whole draft. Label-driven (ru/en) and removed by a page reload.

## 1.3.0 — 5 December 2026

- The live-button registration in the composer is removed: it replaced the standard microphone and
  its panel never produced text. The Host API under `/api/tinyasr/live/*` stays for a later,
  properly tested entry point; the standard microphone works as before.
- The settings card is rebuilt on a small stylesheet: status pill, engine block with a secondary
  button, full-width language field, real switch, glossary rows with remove buttons, responsive
  add-form.

## 1.2.0 — 5 December 2026

- Live route no longer crashes the Host when its worker dies: every pipe has an error handler and a
  worker exit settles the request (regression test `tinyasr/bench/crash-guard.mjs`).
- Client plugin declares the `locale` service it reads; previously the client runtime parked it
  before `apply`, so the settings card never appeared.
- Lifecycle beacon (`loaded` / `applied` / `failed`) and `tinyasr/bench/doctor.mjs` for diagnosing
  the running Host from outside the UI.
- Standalone settings page at `GET /api/tinyasr/ui`.

## 1.1.0 — 5 December 2026

- Settings card in the bundle details: recognition language, DeepSeek cleanup switch and an
  editable term glossary, all applied without a restart through loopback routes under `/api/tinyasr`.
- Live dictation button and **Alt+V**: streaming partial text, auto-stop after 1.2 s of silence, the
  final transcript goes through the same glossary and cleanup pass, and falls back to the clipboard
  when the draft moved.
- Resident `tinyasr-serve` worker with a file-mode command, reusing the loaded models across
  recordings (87–98 ms per take instead of 207 ms) and falling back to one process per take.
- `ru-first` language strategy: `auto` decodes Russian and falls back to English only when the
  Russian transcript is empty or implausibly sparse. Corpus WER fell from 11.6 % to 1.7 %.
- Glossary of 24 entries, telemetry per dictation (`events.jsonl`, timings only), corpus capture,
  and the `bench/` tools: `replay.mjs`, `wer.mjs`, `live.mjs`, `matrix.mjs`.
- One stricter retry when the cleanup model explains itself instead of returning text.

## 1.0.0 — 5 December 2026

- First version: `tinyasr-local` provider for the shipped voice-input UI, the tinyasr model,
  per-request CLI process, optional DeepSeek cleanup with validation and fallback.
