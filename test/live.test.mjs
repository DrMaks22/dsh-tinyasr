import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerLiveRoutes } from '../lib/live.js'

/** Minimal webServer stand-in shared by the live-route tests. */
function server() {
  const handlers = new Map()
  return {
    handlers,
    register({ path, handler }) { handlers.set(path, handler); return () => handlers.delete(path) },
    getOrigin() { return 'http://127.0.0.1:1' },
  }
}

async function call(webServer, path, body) {
  const handler = webServer.handlers.get(path)
  assert.ok(handler, `route ${path} is registered`)
  const request = {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tinyasr': '1' },
    socket: { remoteAddress: '127.0.0.1' },
  }
  const chunks = [Buffer.from(JSON.stringify(body ?? {}))]
  request[Symbol.asyncIterator] = async function* () { yield* chunks }
  const response = {
    statusCode: 0, headers: {}, body: '',
    setHeader(key, value) { this.headers[key.toLowerCase()] = value },
    end(chunk) { this.body = String(chunk ?? '') },
  }
  await handler(request, response)
  let json
  try { json = JSON.parse(response.body) } catch {}
  return { status: response.statusCode, json }
}

test('a missing live worker binary is reported instead of killing the Host', async () => {
  const webServer = server()
  const provider = { plainFiles: async () => ({ model: '/nonexistent/model', vad: '/nonexistent/vad' }) }
  registerLiveRoutes(
    { get: (name) => (name === 'webServer' ? webServer : undefined), logger: { warn() {} } },
    { config: { serveBinary: '/nonexistent/tinyasr-serve', threads: 1, beam: 1 }, provider, logger: { warn() {} } },
  )
  const samples = Buffer.alloc(64).toString('base64')
  const first = await call(webServer, '/api/tinyasr/live/chunk', { id: 'probe', samples })
  assert.equal(first.status, 500)
  assert.ok(typeof first.json.error === 'string')
  // Spawn errors arrive asynchronously; an unhandled one would abort this process.
  await new Promise(resolve => setTimeout(resolve, 200))
  const second = await call(webServer, '/api/tinyasr/live/chunk', { id: 'probe-2', samples })
  assert.equal(second.status, 500)
})

test('live cancel cleans a session without throwing', async () => {
  const webServer = server()
  const provider = { plainFiles: async () => ({ model: '/nonexistent/model', vad: '/nonexistent/vad' }) }
  registerLiveRoutes(
    { get: (name) => (name === 'webServer' ? webServer : undefined), logger: { warn() {} } },
    { config: { serveBinary: '/nonexistent/tinyasr-serve', threads: 1, beam: 1 }, provider, logger: { warn() {} } },
  )
  const samples = Buffer.alloc(64).toString('base64')
  await call(webServer, '/api/tinyasr/live/chunk', { id: 'probe', samples })
  const cancelled = await call(webServer, '/api/tinyasr/live/cancel', { id: 'probe' })
  assert.equal(cancelled.status, 200)
})
