/**
 * Compatibility bridge between the DSH speech registry and the mobile plugin's
 * `host` voice provider.
 *
 * The mobile plugin (dsh-mobile-plugin) delegates voice recognition to the host
 * through `ctx.speechToText` using an older shape:
 *
 *   service.resolve()                    -> a provider-like object with `.id` and `.transcribe(audio, opts)`
 *   service.transcribe(audioBuffer, opts) -> `{text}`
 *
 * The current registry (0.2.x) instead exposes:
 *
 *   resolve({ audio, providerId?, language? }) -> { provider, audio, language }
 *   transcribe({ provider, audio, language }, signal) -> result
 *
 * Without adaptation the mobile "host" provider resolves to `undefined` and its
 * transcription call throws, so the phone silently depends on cloud providers.
 * This wrapper accepts both shapes and never changes the registry for the other
 * callers: a request-shaped call passes straight through.
 *
 * @param {object} service - the `speechToText` registry service.
 * @returns {() => void} remover that restores the original methods.
 */
export function installMobileVoiceBridge(service) {
  if (service === undefined || service === null) return () => {}
  if (typeof service.resolve !== 'function' || typeof service.transcribe !== 'function') return () => {}
  if (service.__tinyasrBridge === true) return () => {}

  const originalResolve = service.resolve
  const originalTranscribe = service.transcribe
  const resolve = originalResolve.bind(service)
  const transcribe = originalTranscribe.bind(service)

  const signalOf = (value) => {
    if (value instanceof AbortSignal) return value
    if (value !== null && typeof value === 'object' && value.signal instanceof AbortSignal) return value.signal
    return new AbortController().signal
  }

  // What the mobile bridge believes a resolved provider looks like.
  const legacy = {
    get id() {
      try { return String(service.snapshot()?.selection?.providerId ?? '') } catch { return '' }
    },
    get info() {
      try { return service.snapshot()?.providers?.find(entry => entry.id === legacy.id) ?? {} } catch { return {} }
    },
    transcribe(audio, options) {
      return transcribe(resolve({ audio }), signalOf(options))
    },
  }

  service.resolve = (request) => (request === undefined ? legacy : resolve(request))
  service.transcribe = (spec, signal) => {
    const raw = ArrayBuffer.isView(spec) || spec instanceof ArrayBuffer
    return raw ? transcribe(resolve({ audio: spec }), signalOf(signal)) : transcribe(spec, signal)
  }
  service.__tinyasrBridge = true

  return () => {
    if (service.__tinyasrBridge !== true) return
    service.resolve = originalResolve
    service.transcribe = originalTranscribe
    delete service.__tinyasrBridge
  }
}
