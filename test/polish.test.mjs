import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TinyAsrProvider } from '../index.js'
import { Glossary } from '../lib/glossary.js'
import { SettingsStore } from '../lib/settings.js'

function pcmWav(pcm, metadata = false) {
  const chunkSize = metadata ? 12 : 0
  const audio = Buffer.alloc(44 + chunkSize + pcm.length * 2)
  audio.write('RIFF', 0); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8)
  audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22)
  audio.writeUInt32LE(16_000, 24); audio.writeUInt32LE(32_000, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34)
  if (metadata) { audio.write('JUNK', 36); audio.writeUInt32LE(3, 40); audio.write('xyz', 44) }
  audio.write('data', 36 + chunkSize); audio.writeUInt32LE(pcm.length * 2, 40 + chunkSize)
  for (let i = 0; i < pcm.length; i++) audio.writeInt16LE(pcm[i], 44 + chunkSize + i * 2)
  return audio
}

async function providerWith(llm, settingsPatch = {}, configPatch = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-polish-'))
  const settings = new SettingsStore(join(dir, 'settings.json'))
  await settings.update(settingsPatch)
  const glossary = new Glossary(join(dir, 'glossary.json'))
  const ctx = {
    get: (name) => {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'agent', model: 'unrelated' }) }
      return undefined
    },
  }
  const config = {
    providerId: 'tinyasr-local',
    polish: true, polishProvider: 'auto', polishModel: 'auto',
    polishTimeoutMs: 200, polishMaxTokens: 500, terms: [], fixes: {},
    telemetry: false, resident: false,
    autoLanguages: ['ru', 'en'], primaryLanguage: 'ru', fallbackLanguage: 'en', strategy: 'ru-first',
    ...configPatch,
  }
  return new TinyAsrProvider(ctx, config, { warn() {} }, { settings, glossary })
}

test('cleanup falls back to the recognized text when the model fails', async () => {
  const llm = {
    async *stream() { throw new Error('provider is not configured') },
  }
  const provider = await providerWith(llm, { polishProvider: 'openai-codex', polishModel: 'gpt-6.1-sol' })
  const result = await provider.polish('привет мир', 'ru', new AbortController().signal)
  assert.equal(result.text, 'привет мир')
  assert.equal(result.status, 'failed')
})

test('cleanup is skipped when no model can be resolved', async () => {
  const provider = await providerWith(undefined)
  const result = await provider.polish('привет', 'ru', new AbortController().signal)
  assert.equal(result.status, 'unavailable')
  assert.equal(result.text, 'привет')
})

test('the Flash default ignores agent model and incomplete saved or configured pairs', async () => {
  let requested
  const llm = { async *stream(input) {
    requested = { provider: input.provider, model: input.model }
    yield { type: 'text-delta', text: 'Привет, мир!' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } }
  const provider = await providerWith(llm, { polishProvider: 'half-saved' }, { polishModel: 'half-configured' })
  const result = await provider.polish('привет мир', 'ru', new AbortController().signal)
  assert.deepEqual(requested, { provider: 'deepseek-account', model: 'deepseek-flash' })
  assert.equal(result.text, 'Привет, мир!')
})

test('a cleanup adapter that ignores abort cannot hold the transcript indefinitely', { timeout: 1000 }, async () => {
  let adapterSignal
  const llm = { async *stream({ signal }) { adapterSignal = signal; await new Promise(() => {}) } }
  const provider = await providerWith(llm, {}, { polishTimeoutMs: 25, polishProvider: 'deepseek-account', polishModel: 'deepseek-flash' })
  const result = await provider.polish('привет мир', 'ru', new AbortController().signal)
  assert.equal(adapterSignal.aborted, true)
  assert.equal(result.text, 'привет мир')
  assert.equal(result.status, 'failed')
})

test('a plausible truncated cleanup is discarded rather than replacing the original', async () => {
  const llm = { async *stream() {
    yield { type: 'text-delta', text: 'Привет, мир' }
    yield { type: 'finish', reason: { kind: 'max-tokens' } }
  } }
  const provider = await providerWith(llm, {}, { polishProvider: 'deepseek-account', polishModel: 'deepseek-flash' })
  const text = 'привет мир и все здесь'
  const result = await provider.polish(text, 'ru', new AbortController().signal)
  assert.equal(result.text, text)
  assert.equal(result.status, 'failed')
})

test('a rejected reply keeps the original text', async () => {
  const llm = {
    async *stream() {
      yield { type: 'text-delta', text: 'Вот исправленный текст: привет мир' }
      yield { type: 'text-delta', text: ' и ещё много лишнего текста, которого не было в исходной фразе' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
  const provider = await providerWith(llm, { polishProvider: 'deepseek-account', polishModel: 'deepseek-flash' })
  const result = await provider.polish('привет мир', 'ru', new AbortController().signal)
  assert.equal(result.text, 'привет мир')
  assert.equal(result.status, 'rejected')
})

test('an empty resident result is retried through a per-process pass', async () => {
  const provider = await providerWith(undefined)
  provider.config.strategy = 'auto'
  provider.worker = { transcribe: async () => ({ text: '', ms: 1 }), stop() {} }
  provider.run = async () => ({ text: 'запасной проход', language: 'ru', audioSeconds: 2, inferenceSeconds: 0.2 })
  const heard = await provider.recognize({ model: '/m', vad: '/v' }, { audio: pcmWav(new Int16Array(16000)), language: 'auto' }, async () => '/tmp/x.wav', new AbortController().signal, 'auto')
  assert.equal(heard.text, 'запасной проход')
})

test('resident recognition reads just the WAV data chunk and does not materialize a temporary recording', async (t) => {
  const provider = await providerWith(undefined, {}, { timeoutMs: 1000 })
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-resident-audio-'))
  const previous = process.env.TMPDIR
  process.env.TMPDIR = dir
  t.after(async () => {
    if (previous === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = previous
    await rm(dir, { recursive: true, force: true })
  })
  provider.plainFiles = async () => ({ model: '/m', vad: '/v' })
  provider.run = async () => assert.fail('resident success should not start CLI transcription')
  provider.worker = { async transcribe(_files, samples) {
    assert.deepEqual([...samples], [-1, 0, 0.5])
    assert.deepEqual(await readdir(dir), [])
    return { text: 'готово', ms: 1 }
  }, stop() {} }
  provider.settings.get = async () => { throw new Error('settings unavailable') }
  const result = await provider.transcribe({ audio: pcmWav([-32768, 0, 16384], true), language: 'ru' }, new AbortController().signal)
  assert.equal(result.text, 'готово')
})

test('one-shot fallback receives the exact private WAV and removes it afterward', async () => {
  const provider = await providerWith(undefined, {}, { timeoutMs: 1000 })
  const audio = pcmWav([-32768, 0, 16384], true)
  provider.plainFiles = async () => ({ model: '/m', vad: '/v' })
  let temporaryPath
  provider.run = async (_files, path) => {
    temporaryPath = path
    assert.deepEqual(await readFile(path), audio)
    assert.equal((await stat(path)).mode & 0o777, 0o600)
    return { text: 'готово', audioSeconds: 0, inferenceSeconds: 0 }
  }
  const result = await provider.transcribe({ audio, language: 'ru' }, new AbortController().signal)
  assert.equal(result.text, 'готово')
  await assert.rejects(stat(temporaryPath), { code: 'ENOENT' })
})

test('when both single-language passes are empty, one combined pass is tried', async () => {
  const provider = await providerWith(undefined)
  provider.config.strategy = 'ru-first'
  const seen = []
  const runOnce = async (langs) => {
    seen.push(langs)
    return langs.includes(',')
      ? { text: 'смешанная речь', language: 'ru', audioSeconds: 2, inferenceSeconds: 0.2 }
      : { text: '   ', language: 'ru', audioSeconds: 2, inferenceSeconds: 0.2 }
  }
  const heard = await provider.decode(runOnce, { language: 'auto' }, 'ru-first')
  assert.equal(heard.text, 'смешанная речь')
  assert.deepEqual(seen, ['ru', 'en', 'ru,en'])
})

test('the extended automatic UI hint adds Ukrainian without passing its alias to native code', async () => {
  const provider = await providerWith(undefined)
  const seen = []
  await provider.decode(async languages => { seen.push(languages); return { text: 'тест' } }, { language: 'auto-uk' })
  assert.deepEqual(seen, ['ru,en,uk'])
})
