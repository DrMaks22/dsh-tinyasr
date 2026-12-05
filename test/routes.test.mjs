import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerRoutes } from '../lib/routes.js'
import { Glossary } from '../lib/glossary.js'
import { SettingsStore } from '../lib/settings.js'

const PREFIX = '/api/tinyasr'

async function harness() {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-routes-'))
  const handlers = new Map()
  const webServer = {
    register({ path, handler }) { handlers.set(path, handler); return () => handlers.delete(path) },
    getOrigin() { return 'http://127.0.0.1:1' },
  }
  const llm = {
    listProviders: () => ([
      { id: 'deepseek-account', name: 'DeepSeek' },
      { id: 'openai-codex', name: 'Codex' },
      { id: 'broken-provider', name: 'Broken' },
    ]),
    registration: (id) => {
      if (id === 'broken-provider') throw new Error('no adapter registered')
      const models = id === 'deepseek-account'
        ? [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-pro', name: 'DeepSeek Pro' }]
        : [{ id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol' }]
      return { adapter: { listModels: async () => models } }
    },
  }
  const ctx = {
    logger: { warn() {} },
    get: (name) => (name === 'webServer' ? webServer : name === 'llm' ? llm : undefined),
    speechToText: {
      snapshot: () => ({
        selection: { providerId: 'tinyasr-local', language: 'auto' },
        providers: [{ id: 'tinyasr-local', name: 'tinyasr', languages: ['auto', 'auto-uk', 'ru', 'en', 'uk'] }],
      }),
      configure: async () => {},
    },
  }
  const provider = {
    transcribe: async (input) => {
      if (!(input.audio?.length > 44)) throw new Error('recording is empty')
      return { text: 'проверка связи', audioSeconds: 1, inferenceSeconds: 0.1 }
    },
  }
  const config = {
    binary: join(dir, 'missing-binary'), serveBinary: join(dir, 'missing-serve'),
    model: join(dir, 'missing-model'), vad: join(dir, 'missing-vad'),
    autoLanguages: ['ru', 'en'], strategy: 'ru-first', resident: true,
    dataDir: join(dir, 'data'), glossaryPath: join(dir, 'glossary.json'),
  }
  const settings = new SettingsStore(join(dir, 'settings.json'))
  const glossary = new Glossary(join(dir, 'glossary.json'))
  registerRoutes(ctx, { config, settings, glossary, provider, logger: ctx.logger })
  return { handlers, settings, glossary, dir }
}

function wav(seconds = 0.2, rate = 16000) {
  const samples = Math.round(seconds * rate)
  const buffer = Buffer.alloc(44 + samples * 2)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write('WAVE', 8)
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36)
  buffer.writeUInt32LE(samples * 2, 40)
  return buffer
}

async function call(handlers, path, { method = 'GET', body, headers = {}, remote = '127.0.0.1' } = {}) {
  const handler = handlers.get(path)
  assert.ok(handler, `route ${path} is registered`)
  const request = {
    method,
    headers: { 'content-type': 'application/json', 'x-tinyasr': '1', ...headers },
    socket: { remoteAddress: remote },
  }
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  request[Symbol.asyncIterator] = async function* () { yield* chunks }
  const response = {
    statusCode: 0, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(chunk) { this.body = String(chunk ?? '') },
  }
  await handler(request, response)
  let json
  try { json = JSON.parse(response.body) } catch {}
  return { status: response.statusCode, json, body: response.body, headers: response.headers }
}

test('state reports the provider, languages and readiness', async () => {
  const { handlers } = await harness()
  const { status, json } = await call(handlers, `${PREFIX}/state`)
  assert.equal(status, 200)
  assert.equal(json.selection.providerId, 'tinyasr-local')
  assert.deepEqual(json.providers[0].languages, ['auto', 'auto-uk', 'ru', 'en', 'uk'])
  assert.deepEqual(json.readiness, { binary: false, serve: false, model: false, vad: false })
  assert.deepEqual(json.settings, {})
})

test('models lists the connected providers and survives a broken one', async () => {
  const { handlers } = await harness()
  const { status, json } = await call(handlers, `${PREFIX}/models`)
  assert.equal(status, 200)
  assert.deepEqual(json.models.map(entry => `${entry.provider}/${entry.model}`), [
    'deepseek-account/deepseek-flash',
    'deepseek-account/deepseek-pro',
    'openai-codex/gpt-6.1-sol',
  ])
  assert.equal(json.models[0].providerName, 'DeepSeek')
})

test('settings persist polish and a cleanup model pair', async () => {
  const { handlers, settings } = await harness()
  const saved = await call(handlers, `${PREFIX}/settings`, {
    method: 'POST', body: { polish: false, polishProvider: 'deepseek-account', polishModel: 'deepseek-flash' },
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.json.settings.polish, false)
  assert.equal(saved.json.settings.polishModel, 'deepseek-flash')
  assert.equal((await settings.get()).polishProvider, 'deepseek-account')
})

test('write routes reject a foreign origin, a missing header and a wrong content type', async () => {
  const { handlers } = await harness()
  const path = `${PREFIX}/settings`
  assert.equal((await call(handlers, path, { method: 'POST', body: {}, headers: { origin: 'http://evil.example' } })).status, 403)
  assert.equal((await call(handlers, path, { method: 'POST', body: {}, headers: { 'x-tinyasr': 'no' } })).status, 403)
  assert.equal((await call(handlers, path, { method: 'POST', body: {}, headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await call(handlers, path, { method: 'POST', body: {}, remote: '10.0.0.5' })).status, 403)
})

test('glossary adds, lists and removes pairs', async () => {
  const { handlers } = await harness()
  const added = await call(handlers, `${PREFIX}/glossary`, { method: 'POST', body: { from: 'Тинаесыр', to: 'tinyasr' } })
  assert.equal(added.status, 200)
  assert.equal(added.json.glossary['Тинаесыр'], 'tinyasr')
  const removed = await call(handlers, `${PREFIX}/glossary`, { method: 'POST', body: { remove: 'Тинаесыр' } })
  assert.deepEqual(removed.json.glossary, {})
  assert.equal((await call(handlers, `${PREFIX}/glossary`, { method: 'POST', body: {} })).status, 400)
})

test('transcribe returns the provider text and rejects an empty recording', async () => {
  const { handlers } = await harness()
  const ok = await call(handlers, `${PREFIX}/transcribe`, {
    method: 'POST', body: { audio: wav().toString('base64'), language: 'auto' },
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.text, 'проверка связи')
  assert.equal(typeof ok.json.totalMs, 'number')
  const empty = await call(handlers, `${PREFIX}/transcribe`, { method: 'POST', body: { audio: '' } })
  assert.equal(empty.status, 500)
  assert.match(empty.json.error, /empty/)
})

test('method mismatch is reported with an Allow header', async () => {
  const { handlers } = await harness()
  const { status, headers, body } = await call(handlers, `${PREFIX}/state`, { method: 'POST', body: {} })
  assert.equal(status, 405)
  assert.match(headers.allow ?? '', /GET/)
  assert.equal(body, '')
})
