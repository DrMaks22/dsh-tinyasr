import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TinyAsrProvider } from '../index.js'
import { Glossary } from '../lib/glossary.js'
import { SettingsStore } from '../lib/settings.js'

async function providerWith(llm, settingsPatch = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-polish-'))
  const settings = new SettingsStore(join(dir, 'settings.json'))
  await settings.update(settingsPatch)
  const glossary = new Glossary(join(dir, 'glossary.json'))
  const ctx = {
    get: (name) => {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return undefined
      return undefined
    },
  }
  const config = {
    providerId: 'tinyasr-local',
    polish: true, polishProvider: 'auto', polishModel: 'auto',
    polishTimeoutMs: 200, polishMaxTokens: 500, terms: [], fixes: {},
    telemetry: false, resident: false,
    autoLanguages: ['ru', 'en'], primaryLanguage: 'ru', fallbackLanguage: 'en', strategy: 'ru-first',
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
  const heard = await provider.recognize({ model: '/m', vad: '/v' }, { audio: Buffer.alloc(44 + 16000 * 2), language: 'auto' }, '/tmp/x.wav', new AbortController().signal, 'auto')
  assert.equal(heard.text, 'запасной проход')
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
