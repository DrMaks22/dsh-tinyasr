import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerRoutes } from '../lib/routes.js'
import { Glossary } from '../lib/glossary.js'
import { SettingsStore } from '../lib/settings.js'

const PREFIX = '/api/tinyasr'

async function harness({ listModels, selectionLanguage = 'auto', selectedProvider = 'tinyasr-local', transcribe, serveBinary, plainFiles } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-routes-'))
  const handlers = new Map()
  const admission = new Map()
  const webServer = {
    register({ path, handler, auth }) {
      handlers.set(path, handler)
      admission.set(path, auth)
      return () => handlers.delete(path)
    },
    getOrigin() { return 'http://127.0.0.1:1' },
  }
  const llm = {
    listProviders: () => ([
      { id: 'deepseek-account', name: 'DeepSeek' },
      { id: 'openai-codex', name: 'Codex' },
      { id: 'broken-provider', name: 'Broken' },
    ]),
    listModels: listModels ?? (async (id) => {
      if (id === 'broken-provider') throw new Error('model catalog unavailable')
      return id === 'deepseek-account'
        ? [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-pro', name: 'DeepSeek Pro' }]
        : [{ id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol' }]
    }),
  }
  const ctx = {
    logger: { warn() {} },
    get: (name) => (name === 'webServer' ? webServer : name === 'llm' ? llm : undefined),
    speechToText: {
      snapshot: () => ({
        selection: { providerId: selectedProvider, language: selectionLanguage },
        providers: [{ id: 'tinyasr-local', name: 'tinyasr', languages: ['auto', 'auto-uk', 'ru', 'en', 'uk'] }],
      }),
      configure: async () => {},
    },
  }
  const provider = {
    plainFiles,
    transcribe: transcribe ?? (async (input) => {
      if (!(input.audio?.length > 44)) throw new Error('recording is empty')
      return { text: 'проверка связи', audioSeconds: 1, inferenceSeconds: 0.1 }
    }),
  }
  const config = {
    providerId: 'tinyasr-local',
    binary: join(dir, 'missing-binary'), serveBinary: serveBinary ?? join(dir, 'missing-serve'),
    model: join(dir, 'missing-model'), vad: join(dir, 'missing-vad'),
    autoLanguages: ['ru', 'en'], strategy: 'ru-first', resident: true,
    dataDir: join(dir, 'data'), glossaryPath: join(dir, 'glossary.json'),
  }
  const settings = new SettingsStore(join(dir, 'settings.json'))
  const glossary = new Glossary(join(dir, 'glossary.json'))
  registerRoutes(ctx, { config, settings, glossary, provider, logger: ctx.logger })
  return { handlers, admission, settings, glossary, dir }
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

async function call(handlers, path, { method = 'GET', body, headers = {}, remote = '127.0.0.1', onResponse } = {}) {
  const handler = handlers.get(path)
  assert.ok(handler, `route ${path} is registered`)
  const request = {
    method,
    headers: { 'content-type': 'application/json', 'x-tinyasr': '1', ...headers },
    socket: { remoteAddress: remote },
  }
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  request[Symbol.asyncIterator] = async function* () { yield* chunks }
  const response = Object.assign(new EventEmitter(), {
    statusCode: 0, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(chunk) { this.body = String(chunk ?? '') },
  })
  onResponse?.(response)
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

test('all custom endpoints require standard Host admission', async () => {
  const { admission } = await harness()
  assert.ok(admission.size >= 8)
  for (const [path, auth] of admission) assert.equal(auth, 'required', path)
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

test('an unresponsive catalog is bounded without delaying launch of the other provider catalogs', { timeout: 3000 }, async () => {
  const requested = []
  const { handlers } = await harness({ listModels: async (id) => {
    requested.push(id)
    if (id === 'deepseek-account') await new Promise(() => {})
    if (id === 'broken-provider') throw new Error('offline')
    return [{ id: 'test-model', name: 'Healthy provider model' }]
  } })
  const response = call(handlers, `${PREFIX}/models`)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(requested, ['deepseek-account', 'openai-codex', 'broken-provider'])
  const { status, json } = await response
  assert.equal(status, 200)
  assert.deepEqual(json.models.map(({ model }) => model), ['test-model'])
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

test('a partial cleanup pair is rejected without changing the previous selection', async () => {
  const { handlers, settings } = await harness()
  await settings.update({ polishProvider: 'p1', polishModel: 'm1' })
  const response = await call(handlers, `${PREFIX}/settings`, {
    method: 'POST', body: { polish: false, polishProvider: 'p2' },
  })
  assert.equal(response.status, 400)
  assert.deepEqual(await settings.get(), { polishProvider: 'p1', polishModel: 'm1' })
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
  assert.equal(empty.status, 400)
  assert.equal(empty.json.code, 'invalid-audio')
})

test('recovery uses the effective Host language and validates a pinned provider before transcribing', async () => {
  const seen = []
  const { handlers } = await harness({ selectionLanguage: 'auto-uk', selectedProvider: 'other', transcribe: async input => {
    seen.push(input.language)
    return { text: 'sample' }
  } })
  const selection = await call(handlers, `${PREFIX}/selection`)
  assert.deepEqual(selection.json, { selection: { providerId: 'other', language: 'auto-uk' }, providerId: 'tinyasr-local' })

  const audio = wav().toString('base64')
  const refused = await call(handlers, `${PREFIX}/transcribe`, { method: 'POST', body: { audio, providerId: 'tinyasr-local' } })
  assert.equal(refused.status, 409)
  assert.equal(refused.json.code, 'provider-changed')
  const accepted = await call(handlers, `${PREFIX}/transcribe`, { method: 'POST', body: { audio } })
  assert.equal(accepted.status, 200)
  assert.deepEqual(seen, ['auto-uk'])
})

test('recovery validates WAV/base64 and accepts exactly 300 seconds', async () => {
  const accepted = []
  const { handlers } = await harness({ transcribe: async ({ audio }) => { accepted.push(audio.length); return { text: 'ok' } } })
  const submit = body => call(handlers, `${PREFIX}/transcribe`, { method: 'POST', body })
  const forged = wav(); forged.writeUInt32LE(4, 40)
  const valid = wav().toString('base64')
  const cases = [
    ['{', 400, 'invalid-json'],
    [{ audio: `#${valid}` }, 400, 'invalid-audio'],
    [{ audio: wav(1, 8000).toString('base64') }, 400, 'invalid-audio'],
    [{ audio: forged.toString('base64') }, 400, 'invalid-audio'],
    [{ audio: valid, language: 'zz' }, 400, 'invalid-language'],
    [{ audio: wav(300.001).toString('base64') }, 413, 'audio-too-long'],
  ]
  for (const [body, status, code] of cases) {
    const result = await submit(body)
    assert.equal(result.status, status, code)
    assert.equal(result.json.code, code)
  }
  assert.equal((await submit({ audio: wav(300).toString('base64') })).status, 200)
  assert.deepEqual(accepted, [44 + 300 * 32_000])
})

test('closing the response cancels an active recovery and does not send a reply', { timeout: 1000 }, async () => {
  let start
  const started = new Promise(resolve => { start = resolve })
  const { handlers } = await harness({ transcribe(_input, signal) {
    start(signal)
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
  } })
  let response
  const request = call(handlers, `${PREFIX}/transcribe`, {
    method: 'POST', body: { audio: wav().toString('base64') }, onResponse: value => { response = value },
  })
  const signal = await started
  response.emit('close')
  assert.equal(signal.aborted, true)
  assert.equal((await request).status, 0)
})

test('the engine check reports a worker that exits without a result immediately', { timeout: 2000 }, async () => {
  // Node does not understand the worker's --model flag, so it starts and exits
  // without a protocol frame. The endpoint must not wait for the 15 s deadline.
  const { handlers } = await harness({ serveBinary: process.execPath, plainFiles: async () => ({ model: '/m', vad: '/v' }) })
  const reply = await call(handlers, `${PREFIX}/selftest`, { method: 'POST', body: {} })
  assert.equal(reply.status, 200)
  assert.equal(reply.json.ok, false)
  assert.match(reply.json.error, /exited/)
})

test('method mismatch is reported with an Allow header', async () => {
  const { handlers } = await harness()
  const { status, headers, body } = await call(handlers, `${PREFIX}/state`, { method: 'POST', body: {} })
  assert.equal(status, 405)
  assert.match(headers.allow ?? '', /GET/)
  assert.equal(body, '')
})
