import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installMobileVoiceBridge } from '../lib/mobile-bridge.js'

/** A stand-in for the DSH speech registry with the current (request-shaped) API. */
function registry() {
  const calls = []
  const provider = { info: { id: 'tinyasr-local', name: 'tinyasr', languages: ['auto', 'ru', 'en'] } }
  const service = {
    providers: new Map([[provider.info.id, provider]]),
    snapshot() {
      return {
        providers: [provider.info],
        selection: { providerId: 'tinyasr-local', language: 'auto' },
      }
    },
    resolve(request) {
      calls.push(['resolve', request])
      return { provider, audio: request.audio, language: request.language ?? 'auto' }
    },
    async transcribe(spec, signal) {
      calls.push(['transcribe', spec.audio?.length])
      signal.throwIfAborted()
      return { text: 'проверка', audioSeconds: 1 }
    },
  }
  return { service, calls }
}

test('the mobile host bridge can resolve and transcribe through the current registry', async () => {
  const { service } = registry()
  installMobileVoiceBridge(service)

  // The mobile plugin calls resolve() with no arguments and expects a provider object.
  const picked = service.resolve()
  assert.equal(picked.id, 'tinyasr-local')
  assert.equal(typeof picked.transcribe, 'function')

  const audio = Buffer.alloc(3200)
  const result = await picked.transcribe(audio, { signal: new AbortController().signal })
  assert.equal(result.text, 'проверка')

  // The bridge also calls the service directly with a raw audio buffer.
  const direct = await service.transcribe(audio, { signal: new AbortController().signal })
  assert.equal(direct.text, 'проверка')
})

test('request-shaped calls keep the original registry behaviour', async () => {
  const { service, calls } = registry()
  installMobileVoiceBridge(service)
  const request = { audio: Buffer.alloc(10), language: 'ru' }
  const spec = service.resolve(request)
  assert.equal(spec.language, 'ru')
  const text = await service.transcribe(spec, new AbortController().signal)
  assert.equal(text.text, 'проверка')
  assert.deepEqual(calls[0], ['resolve', request])
})

test('the bridge is idempotent and removable', async () => {
  const { service } = registry()
  const originalResolve = service.resolve
  const originalTranscribe = service.transcribe
  const remove = installMobileVoiceBridge(service)
  const removeAgain = installMobileVoiceBridge(service)
  removeAgain()
  remove()
  assert.equal(service.resolve, originalResolve)
  assert.equal(service.transcribe, originalTranscribe)
  assert.equal(service.__tinyasrBridge, undefined)
})

test('the real mobile plugin host provider talks to the bridged registry', async (t) => {
  const { existsSync } = await import('node:fs')
  const { createRequire } = await import('node:module')
  const { homedir } = await import('node:os')
  const { join } = await import('node:path')
  const hostPath = join(homedir(), '.dsh/profiles/desktop/node_modules/dsh-mobile-plugin/lib/mobile/voice/providers/host.js')
  if (!existsSync(hostPath)) { t.skip('dsh-mobile-plugin is not installed in this profile'); return }
  const require = createRequire(import.meta.url)
  const host = require(hostPath)
  const { service } = registry()
  installMobileVoiceBridge(service)
  const ctx = { root: { get: (name) => (name === 'speechToText' ? service : undefined) } }
  const bridge = host.createHostBridge(ctx)
  const provider = host.createHostProvider(bridge)
  assert.equal(provider.ready(), true)
  assert.equal(await provider.hostProviderId(), 'tinyasr-local')
  const result = await provider.transcribe({ audio: Buffer.alloc(3200), signal: new AbortController().signal })
  assert.equal(result.text, 'проверка')
})
