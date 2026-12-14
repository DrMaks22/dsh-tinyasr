/**
 * Live dictation over ordinary HTTP requests.
 *
 * The browser records 0.4 s blocks and posts each block to
 * `/api/tinyasr/live/chunk`; the Host keeps one `tinyasr-serve` process per
 * session, feeds the block and answers with the current partial text. Stop is a
 * final request that returns the cleaned transcript. A streaming request body
 * is deliberately not used: ordinary short POSTs behave the same in every
 * browser and survive the desktop shell's transport.
 */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { SpeechError, effectiveLanguage, modelLanguages } from './contracts.js'

const PREFIX = '/api/tinyasr'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const MAX_CHUNK_BYTES = 64 * 1024
const IDLE_MS = 25_000
const PARTIAL_WAIT_MS = 1_500
const FINAL_WAIT_MS = 20_000
const MAX_SAMPLES = 16_000 * 300

function sendJson(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

function methodNotAllowed(res, allowed) {
  res.statusCode = 405
  res.setHeader('allow', allowed.join(', '))
  res.end()
}

/** Read and parse a JSON body with a byte cap. */
async function body(req, limit = 160 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator?.({ destroyOnReturn: false }) ?? req) {
    size += chunk.length
    if (size > limit) {
      req.resume?.()
      throw new Error('body-too-large')
    }
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  const value = text === '' ? {} : JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('expected a JSON object')
  return value
}

/** One live recording backed by its own tinyasr-serve process. */
function createSession(protoId, langs) {
  return {
    protoId,
    langs,
    startedAt: Date.now(),
    receivedSamples: 0,
    child: undefined,
    reader: undefined,
    lastText: '',
    finalText: undefined,
    error: undefined,
    exited: false,
    busy: false,
    ending: false,
    lifetime: new AbortController(),
    waitPartial: undefined,
    waitFinal: undefined,
    timer: undefined,
  }
}

/**
 * Register the live dictation routes.
 * @param ctx - Host context with the web server.
 * @param options - configuration, provider, and logger.
 * @returns disposer removing every route and killing live workers.
 */
export function registerLiveRoutes(ctx, { config, provider, logger }) {
  const webServer = ctx.get('webServer')
  if (webServer === undefined) return () => {}

  const sessions = new Map()
  let ids = 0

  const guarded = (req, res, write) => {
    if (!LOOPBACK.has(req.socket?.remoteAddress ?? '')) {
      sendJson(res, 403, { error: 'forbidden' })
      return false
    }
    if (!write) return true
    if (req.method !== 'POST') {
      methodNotAllowed(res, ['POST'])
      return false
    }
    if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
      sendJson(res, 415, { error: 'content-type' })
      return false
    }
    if (req.headers['x-tinyasr'] !== '1') {
      sendJson(res, 403, { error: 'missing-header' })
      return false
    }
    const origin = req.headers.origin
    if (typeof origin === 'string' && origin !== '' && origin !== 'null') {
      let expected
      try { expected = new URL(webServer.getOrigin()).origin } catch { expected = undefined }
      if (origin !== expected) {
        sendJson(res, 403, { error: 'origin' })
        return false
      }
    }
    return true
  }

  const resetIdle = (session) => {
    clearTimeout(session.timer)
    session.timer = setTimeout(() => { kill(session, 'live dictation timed out') }, IDLE_MS)
    session.timer.unref?.()
  }

  const kill = (session, reason) => {
    if (session.exited) return
    session.exited = true
    session.error = reason
    session.lifetime.abort(new Error(reason))
    clearTimeout(session.timer)
    try { session.waitPartial?.(session.lastText) } catch {}
    try { session.waitFinal?.(undefined, new Error(reason)) } catch {}
    session.waitPartial = undefined
    session.waitFinal = undefined
    const child = session.child
    session.child = undefined
    session.reader?.close()
    if (child !== undefined) {
      child.stdin.destroy()
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
    if (sessions.get(session.key) === session) sessions.delete(session.key)
  }

  const onLine = (session, line) => {
    const match = /^(PARTIAL|FINAL|ERROR) (\d+)(?: (.*))?$/u.exec(line)
    if (match === null || match[2] !== String(session.protoId)) return
    const [, kind, , text = ''] = match
    if (kind === 'PARTIAL') {
      session.lastText = text
      const waiter = session.waitPartial
      session.waitPartial = undefined
      waiter?.(text)
      return
    }
    if (kind === 'FINAL') {
      session.finalText = text
      session.lastText = text
      const finalWaiter = session.waitFinal
      session.waitFinal = undefined
      finalWaiter?.(text)
      return
    }
    session.error = text
    const finalWaiter = session.waitFinal
    session.waitFinal = undefined
    finalWaiter?.(undefined, new Error(text))
    const partialWaiter = session.waitPartial
    session.waitPartial = undefined
    partialWaiter?.(session.lastText)
  }

  /** Spawn the recognizer for one session and send START. */
  const ensure = async (session) => {
    if (session.child !== undefined) return session.child
    const files = await provider.plainFiles()
    if (session.exited) throw new SpeechError('live-session-closed', 'Live dictation was stopped', 409)
    const child = spawn(config.serveBinary, ['--model', files.model, '--vad', files.vad,
      '--threads', String(config.threads), '--beam', String(config.beam)], { stdio: ['pipe', 'pipe', 'pipe'] })
    child.stdin.on('error', () => {})
    child.stdout.on('error', () => {})
    child.stderr.on('error', () => {})
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      const text = String(chunk).trim()
      if (text !== '' && !/took \d+ ms/u.test(text)) logger?.warn?.('tinyasr-live:', text.slice(0, 300))
    })
    session.reader = createInterface({ input: child.stdout }).on('line', line => onLine(session, line))
    // A missing or non-executable serve binary emits 'error', not 'exit'. Without this
    // handler the whole Host dies on an unhandled 'error' event.
    child.on('error', (error) => {
      if (session.exited) return
      logger?.warn?.('tinyasr-live: worker could not start', error)
      kill(session, 'tinyasr live worker could not start')
    })
    child.on('close', () => {
      // Some workers exit after emitting the final frame. Do not abort cleanup
      // of that successful frame; the /end request owns final disposal.
      if (session.finalText === undefined) kill(session, 'tinyasr live worker exited')
    })
    session.child = child
    write(session, `START ${session.protoId} ${session.langs}`)
    return child
  }

  const write = (session, line) => {
    const child = session.child
    if (child === undefined || child.exitCode !== null || !child.stdin.writable) return false
    try { child.stdin.write(`${line}\n`); return true } catch { return false }
  }

  /** Resolve with the next partial text, or the last one after a short wait. */
  const nextPartial = (session) => new Promise((resolve) => {
    if (session.exited) { resolve(session.lastText); return }
    let settled = false
    const finish = (text) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      session.waitPartial = undefined
      resolve(typeof text === 'string' ? text : session.lastText)
    }
    const timer = setTimeout(() => finish(session.lastText), PARTIAL_WAIT_MS)
    session.waitPartial = finish
  })

  const waitFinal = (session) => new Promise((resolve, reject) => {
    if (session.finalText !== undefined) { resolve(session.finalText); return }
    if (session.exited) { reject(new Error(session.error ?? 'live dictation stopped')); return }
    const timer = setTimeout(() => {
      session.waitFinal = undefined
      reject(new Error('tinyasr live worker timed out'))
    }, FINAL_WAIT_MS)
    session.waitFinal = (text, error) => {
      clearTimeout(timer)
      session.waitFinal = undefined
      if (error !== undefined) reject(error)
      else resolve(text ?? session.lastText)
    }
  })

  /** Language list for one stream, matching the standard microphone behaviour. */
  const languagesFor = (requested) => {
    let selected = 'auto'
    try { selected = ctx.speechToText?.snapshot?.().selection?.language ?? 'auto' } catch {}
    const language = effectiveLanguage(requested ?? selected)
    if (language === 'auto' && config.strategy === 'ru-first') return config.primaryLanguage
    return modelLanguages(language, config)
  }

  const chunkRoute = webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${PREFIX}/live/chunk`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      let payload
      try {
        payload = await body(req)
      } catch (error) {
        sendJson(res, 400, { error: String(error?.message ?? error) })
        return
      }
      const key = typeof payload.id === 'string' ? payload.id.slice(0, 64) : ''
      const samples = typeof payload.samples === 'string' ? payload.samples : ''
      if (key === '' || samples === '') {
        sendJson(res, 400, { error: 'pass id and samples' })
        return
      }
      const bytes = Buffer.from(samples, 'base64')
      if (bytes.length === 0 || bytes.length % 4 !== 0 || bytes.length > MAX_CHUNK_BYTES || bytes.toString('base64') !== samples) {
        sendJson(res, 400, { error: 'invalid samples' })
        return
      }
      let session = sessions.get(key)
      let ownsChunk = false
      try {
        if (session === undefined) {
          if (sessions.size >= 2) {
            sendJson(res, 409, { error: 'another live dictation is already running' })
            return
          }
          if (++ids > 0xffff_ffff) ids = 1
          session = createSession(ids, languagesFor(payload.lang))
          session.key = key
          sessions.set(key, session)
        }
        if (session.busy || session.ending) {
          sendJson(res, 409, { error: 'live dictation is processing another request' })
          return
        }
        if (session.receivedSamples + bytes.length / 4 > MAX_SAMPLES) {
          sendJson(res, 413, { error: 'recording exceeds 300 seconds' })
          return
        }
        session.busy = true
        ownsChunk = true
        resetIdle(session)
        await ensure(session)
        const partialReady = nextPartial(session)
        if (!write(session, `DATA ${session.protoId} ${samples}`)) throw new Error('live worker is not writable')
        session.receivedSamples += bytes.length / 4
        const partial = await partialReady
        if (session.exited) throw new Error(session.error)
        sendJson(res, 200, { partial })
      } catch (error) {
        if (session !== undefined) kill(session, String(error?.message ?? error))
        sendJson(res, error instanceof SpeechError ? error.status : 500, { error: String(error?.message ?? error) })
      } finally {
        if (ownsChunk) session.busy = false
      }
    },
  })

  const endRoute = webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${PREFIX}/live/end`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      let payload
      try {
        payload = await body(req)
      } catch (error) {
        sendJson(res, 400, { error: String(error?.message ?? error) })
        return
      }
      const key = typeof payload.id === 'string' ? payload.id.slice(0, 64) : ''
      const session = sessions.get(key)
      if (session === undefined) {
        sendJson(res, 200, { text: '' })
        return
      }
      if (session.busy || session.ending) {
        sendJson(res, 409, { error: 'live dictation is processing another request' })
        return
      }
      session.ending = true
      clearTimeout(session.timer)
      try {
        if (!write(session, `END ${session.protoId}`)) throw new Error('live worker is not writable')
        const raw = await waitFinal(session)
        const language = session.langs.split(',')[0]
        let text = raw
        try {
          if (typeof provider.finalize === 'function') text = await provider.finalize(raw, language, session.lifetime.signal)
        } catch { /* Preserve raw ASR text when cleanup fails. */ }
        session.lifetime.signal.throwIfAborted()
        try {
          await provider.record?.({
            t: new Date().toISOString(),
            live: true,
            audioSeconds: session.receivedSamples / 16000,
            asrMs: Date.now() - session.startedAt,
            changed: text !== raw,
            chars: text.length,
          })
        } catch { /* telemetry must never fail a recording */ }
        sendJson(res, 200, { text })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error), text: session.lastText })
      } finally {
        kill(session, 'finished')
      }
    },
  })

  const cancelRoute = webServer.register({
    kind: 'exact',
    auth: 'required',
    path: `${PREFIX}/live/cancel`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      let payload
      try {
        payload = await body(req)
      } catch {
        payload = {}
      }
      const key = typeof payload.id === 'string' ? payload.id.slice(0, 64) : ''
      const session = sessions.get(key)
      if (session !== undefined) kill(session, 'cancelled')
      sendJson(res, 200, { ok: true })
    },
  })

  return () => {
    chunkRoute()
    endRoute()
    cancelRoute()
    for (const session of [...sessions.values()]) kill(session, 'plugin unloaded')
  }
}
