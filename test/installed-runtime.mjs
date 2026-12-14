/** Opt-in offline contract smoke test using shipped DSH services and synthetic audio. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'

const install = process.env.DSH_INSTALL_DIR
const engine = resolve(process.argv[2] ?? '../tinyasr')
assert.ok(install, 'Run using the installed DSH runtime with DSH_INSTALL_DIR set')
const require = createRequire(import.meta.url)
const fromInstall = name => require(require.resolve(name, { paths: [install] }))
const { Context } = fromInstall('@deepseek-ai/cordis')
const { default: SpeechToText } = fromInstall('@deepseek-ai/dsh-experimental-speech-to-text')
const ctx = new Context()
new SpeechToText(ctx, { defaultProvider: { get: () => 'tinyasr-local' }, language: { get: () => 'en' }, autoOrder: [] })
const speech = ctx.get('speechToText')
const temp = await mkdtemp(join(tmpdir(), 'tinyasr-runtime-test-'))
const routes = new Map()
const disposers = []

async function synthetic(language) {
  const file = join(temp, language)
  const [voice, text] = language === 'ru'
    ? ['Milena', 'Сегодня отличная погода, и мы проверяем распознавание речи локально.']
    : ['Samantha', 'The local speech recognizer is working on my computer.']
  execFileSync('say', ['-v', voice, text, '-o', `${file}.aiff`], { timeout: 10_000 })
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', `${file}.aiff`, `${file}.wav`], { timeout: 10_000 })
  const wave = await readFile(`${file}.wav`)
  // `afconvert` includes extra metadata chunks; the browser emits a canonical PCM header.
  let offset = 12
  while (offset + 8 < wave.length && wave.toString('ascii', offset, offset + 4) !== 'data') {
    const size = wave.readUInt32LE(offset + 4)
    offset += 8 + size + (size % 2)
  }
  assert.equal(wave.toString('ascii', offset, offset + 4), 'data')
  const pcm = wave.subarray(offset + 8, offset + 8 + wave.readUInt32LE(offset + 4))
  const audio = Buffer.concat([wave.subarray(0, 36), Buffer.from('data\0\0\0\0'), pcm])
  audio.writeUInt32LE(audio.length - 8, 4)
  audio.writeUInt32LE(pcm.length, 40)
  return { audio, text }
}

function mount(resident) {
  const webServer = {
    getOrigin: () => 'http://127.0.0.1:1',
    register(route) { routes.set(route.path, route); return () => routes.delete(route.path) },
  }
  apply({ speechToText: speech, get: name => name === 'webServer' ? webServer : name === 'speechToText' ? speech : undefined,
    effect: callback => disposers.push(callback()) }, {
    binary: join(engine, 'target/release/tinyasr-cli'), serveBinary: join(engine, 'target/release/tinyasr-serve'),
    model: join(engine, 'models/tinyasr.tzf.gz'), vad: join(engine, 'models/silero_vad.onnx.gz'),
    cacheDir: join(temp, 'cache'), dataDir: join(temp, 'data'), resident, polish: false, telemetry: false,
    timeoutMs: 9000, threads: 4, beam: 4,
  })
}

async function unmount() {
  while (disposers.length > 0) await disposers.pop()?.()
}

async function recovery(input) {
  const route = routes.get('/api/tinyasr/transcribe')
  assert.equal(route?.auth, 'required')
  const req = Readable.from([Buffer.from(JSON.stringify({ providerId: 'tinyasr-local', audio: input.toString('base64') }))])
  Object.assign(req, { method: 'POST', socket: { remoteAddress: '127.0.0.1' }, headers: { 'content-type': 'application/json', 'x-tinyasr': '1' } })
  const res = Object.assign(new EventEmitter(), {
    setHeader() {}, end(data) { this.data = JSON.parse(data); this.writableFinished = true },
  })
  await route.handler(req, res)
  assert.equal(res.statusCode, 200, JSON.stringify(res.data))
  return res.data.text
}

try {
  const ru = await synthetic('ru'), en = await synthetic('en')
  mount(true)
  const recognize = (sample, language) => speech.transcribe(speech.resolve({ audio: sample.audio, language }), new AbortController().signal)
  assert.equal((await recognize(ru, 'ru')).text, ru.text)
  assert.equal((await recognize(en, 'en')).text, en.text)
  assert.equal(await recovery(en.audio), en.text)
  console.log('Resident RU/EN and authenticated-route recovery contract passed')

  const profile = process.env.DSH_PROFILE_DIR
  if (profile) {
    const mobile = require(join(profile, 'node_modules/dsh-mobile-plugin/lib/mobile/voice/providers/host.js'))
    const provider = mobile.createHostProvider(mobile.createHostBridge(ctx))
    assert.equal(speech.__tinyasrBridge, undefined)
    assert.equal(await provider.hostProviderId(), 'tinyasr-local')
    assert.equal((await provider.transcribe({ audio: en.audio, signal: new AbortController().signal })).text, en.text)
    console.log('Installed mobile adapter reached native tinyasr without a shim')
  }
  await unmount()
  mount(false)
  assert.equal((await recognize(ru, 'ru')).text, ru.text)
  const multilingual = await recognize(ru, 'auto-uk')
  assert.ok(multilingual.text.trim(), 'extended automatic mode is a supported native language list')
  console.log('Independent CLI path and extended automatic mode passed')
} finally {
  await unmount()
  await rm(temp, { recursive: true, force: true })
}
