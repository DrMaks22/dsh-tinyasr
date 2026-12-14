/** Loopback-only HTTP endpoints behind the plugin settings card. */
import { spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { LANGUAGE_HINTS, SpeechError, effectiveLanguage, explicitPolishPair, polishModel } from './contracts.js'

const PREFIX = '/api/tinyasr'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const MAX_AUDIO_BYTES = 44 + 300 * 16_000 * 2
const MAX_RECOVERY_BODY = Math.ceil(MAX_AUDIO_BYTES / 3) * 4 + 4096
const MODEL_CATALOG_MS = 1500
const CLIENT_PHASES = new Set(['loaded', 'applied', 'failed', 'recover', 'tap', 'send-stop', 'voice', 'cancel'])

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

const UI_PAGE = `<!doctype html>
<html lang="ru"><meta charset="utf-8"><title>tinyasr voice input</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { color-scheme: light dark; --line: #0003; --muted: #0009; --accent: #3b6cff; }
  @media (prefers-color-scheme: dark) { :root { --line: #fff3; --muted: #fff9; } }
  body { font: 14px/1.4 -apple-system, system-ui, sans-serif; margin: 0; padding: 24px; max-width: 720px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .muted { color: var(--muted); font-size: 12px; }
  section { border: 1px solid var(--line); border-radius: 10px; padding: 14px; margin: 14px 0; display: grid; gap: 10px; }
  label { display: grid; grid-template-columns: 160px 1fr; gap: 10px; align-items: center; }
  select, input { font: inherit; padding: 5px 8px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: inherit; }
  button { font: inherit; padding: 5px 10px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: inherit; cursor: pointer; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: 8px; align-items: center; }
  .row { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: 8px; }
  #status { font-size: 12px; min-height: 16px; }
</style>
<body>
<h1>tinyasr — голосовой ввод</h1>
<p class="muted">Локальная страница настроек. Работает, даже если карточка в плагинах не отображается.</p>
<section id="engine"><h2 style="font-size:15px;margin:0">Движок</h2><div id="engine-status" class="muted">проверяю…</div>
<div><button id="check">Проверить движок</button> <span id="check-result" class="muted"></span></div></section>
<section><label>Язык распознавания
  <select id="language"><option value="auto">авто (русский, английский)</option><option value="auto-uk">авто (русский, английский, украинский)</option><option value="ru">русский</option><option value="en">английский</option><option value="uk">украинский</option></select>
</label>
<label>Правка текста DeepSeek <input type="checkbox" id="polish"></label>
<p class="muted">Орфография, пунктуация, термины и числа. При ошибке остаётся исходная расшифровка.</p></section>
<section><h2 style="font-size:15px;margin:0">Глоссарий</h2><p class="muted">Слева — как слышит модель, справа — как надо писать.</p>
<ul id="glossary"></ul>
<div class="row"><input id="from" placeholder="как слышно"><span>→</span><input id="to" placeholder="как надо"><button id="add">Добавить</button></div></section>
<div id="status"></div>
<script>
const send = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tinyasr': '1' }, body: JSON.stringify(body) })
  .then(r => r.json().then(v => { if (!r.ok) throw new Error(v.error || r.status) ; return v }))
const status = (text) => { document.getElementById('status').textContent = text }
const draw = (s) => {
  document.getElementById('language').value = s.selection?.language ?? 'auto'
  document.getElementById('polish').checked = s.settings?.polish !== false
  const list = document.getElementById('glossary'); list.innerHTML = ''
  for (const [from, to] of Object.entries(s.glossary ?? {})) {
    const li = document.createElement('li')
    li.innerHTML = '<span></span><span>→</span><span></span><button>Удалить</button>'
    li.children[0].textContent = from; li.children[2].textContent = to
    li.children[3].onclick = () => send('/api/tinyasr/glossary', { remove: from }).then(reload)
    list.append(li)
  }
  const r = s.readiness ?? {}
  document.getElementById('engine-status').textContent = r.binary && r.model && r.vad
    ? 'бинарник, модель и VAD найдены' + (s.resident ? ', резидентный воркер включён' : '')
    : 'не хватает файлов: ' + [['binary','CLI'],['model','модель'],['vad','VAD']].filter(([k]) => r[k] === false).map(([,l]) => l).join(', ')
}
const reload = () => fetch('/api/tinyasr/state').then(r => r.json()).then(draw).catch(e => status('Ошибка: ' + e.message))
document.getElementById('language').onchange = (e) => send('/api/tinyasr/settings', { language: e.target.value }).then(() => { status('Сохранено'); reload() }).catch(e => status('Ошибка: ' + e.message))
document.getElementById('polish').onchange = (e) => send('/api/tinyasr/settings', { polish: e.target.checked }).then(() => { status('Сохранено'); reload() }).catch(e => status('Ошибка: ' + e.message))
document.getElementById('add').onclick = () => {
  const from = document.getElementById('from').value, to = document.getElementById('to').value
  send('/api/tinyasr/glossary', { from, to }).then(() => { document.getElementById('from').value = ''; document.getElementById('to').value = ''; status('Добавлено'); reload() }).catch(e => status('Ошибка: ' + e.message))
}
document.getElementById('check').onclick = () => {
  document.getElementById('check-result').textContent = 'проверяю…'
  send('/api/tinyasr/selftest', {}).then(v => { document.getElementById('check-result').textContent = v.ok ? 'ответил за ' + v.ms + ' мс' : 'ошибка: ' + v.error }).catch(e => { document.getElementById('check-result').textContent = 'ошибка: ' + e.message })
}
reload()
</script>
`;

function loopback(req) {
  return LOOPBACK.has(req.socket?.remoteAddress ?? '')
}

async function body(req, limit = 64 * 1024) {
  if (Number(req.headers['content-length']) > limit) {
    req.resume?.()
    throw new SpeechError('body-too-large', 'Request body is too large', 413)
  }
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator?.({ destroyOnReturn: false }) ?? req) {
    size += chunk.length
    if (size > limit) {
      req.resume?.()
      throw new SpeechError('body-too-large', 'Request body is too large', 413)
    }
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch { /* Normalized request error, without echoing input. */ }
  throw new SpeechError('invalid-json', 'Expected a JSON object', 400)
}

function canonicalWav(encoded) {
  const invalid = () => new SpeechError('invalid-audio', 'Expected base64-encoded, 16 kHz mono PCM16 WAV', 400)
  if (typeof encoded !== 'string' || encoded.length % 4 !== 0) throw invalid()
  const audio = Buffer.from(encoded, 'base64')
  if (audio.toString('base64') !== encoded || audio.length < 46 || audio.length % 2 !== 0
    || audio.toString('latin1', 0, 4) !== 'RIFF' || audio.readUInt32LE(4) !== audio.length - 8
    || audio.toString('latin1', 8, 16) !== 'WAVEfmt ' || audio.readUInt32LE(16) !== 16
    || audio.readUInt16LE(20) !== 1 || audio.readUInt16LE(22) !== 1
    || audio.readUInt32LE(24) !== 16_000 || audio.readUInt32LE(28) !== 32_000
    || audio.readUInt16LE(32) !== 2 || audio.readUInt16LE(34) !== 16
    || audio.toString('latin1', 36, 40) !== 'data' || audio.readUInt32LE(40) !== audio.length - 44) throw invalid()
  if (audio.length > MAX_AUDIO_BYTES) throw new SpeechError('audio-too-long', 'Recording exceeds 300 seconds', 413)
  return audio
}

/**
 * Register the settings API used by this bundle's card.
 * @param ctx - Host context with the web server, speech registry and logger.
 * @param options - profile configuration, the settings store and the glossary store.
 * @returns disposer removing every route.
 */
export function registerRoutes(ctx, { config, settings, glossary, provider, logger }) {
  const webServer = ctx.get('webServer')
  if (webServer === undefined) return () => {}
  const register = (name, handler) => webServer.register({ kind: 'exact', auth: 'required', path: `${PREFIX}/${name}`, handler })
  let lastClient
  const recoveryLifetime = new AbortController()

  /** Reject non-loopback peers and cross-origin writes. */
  const guarded = (req, res, write = false) => {
    if (!loopback(req)) {
      sendJson(res, 403, { code: 'forbidden', error: 'Local connection required' })
      return false
    }
    if (!write) return true
    if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
      sendJson(res, 415, { code: 'content-type', error: 'Expected application/json' })
      return false
    }
    if (req.headers['x-tinyasr'] !== '1') {
      sendJson(res, 403, { code: 'missing-header', error: 'Missing request marker' })
      return false
    }
    const origin = req.headers.origin
    if (typeof origin === 'string' && origin !== '' && origin !== 'null') {
      let expected
      try { expected = new URL(webServer.getOrigin()).origin } catch { expected = undefined }
      if (origin !== expected) {
        sendJson(res, 403, { code: 'origin', error: 'Unexpected request origin' })
        return false
      }
    }
    return true
  }

  /** Whether each configured binary and model file can be read. */
  const readiness = async () => {
    const check = async (path) => {
      if (typeof path !== 'string' || path === '') return false
      try { await access(path); return true } catch { return false }
    }
    return {
      binary: await check(config.binary),
      serve: await check(config.serveBinary),
      model: await check(config.model),
      vad: await check(config.vad),
    }
  }

  const offState = register('state', async (req, res) => {
    if (!guarded(req, res)) return
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
    try {
      const snapshot = ctx.speechToText.snapshot()
      sendJson(res, 200, {
        selection: snapshot.selection,
        providers: snapshot.providers.map(provider => ({ id: provider.id, name: provider.name, languages: provider.languages })),
        settings: await settings.get(),
        glossary: await glossary.current(),
        readiness: await readiness(),
        client: lastClient,
        resident: config.resident === true,
        autoLanguages: config.autoLanguages,
        strategy: config.strategy,
        polishDefault: polishModel(config),
        mobileBridge: provider.mobileBridge === true,
      })
    } catch (error) {
      logger?.warn?.('tinyasr: settings read failed', error)
      sendJson(res, 500, { error: 'Speech settings could not be read' })
    }
  })

  const offSelection = register('selection', (req, res) => {
    if (!guarded(req, res)) return
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
    sendJson(res, 200, { selection: ctx.speechToText.snapshot().selection, providerId: config.providerId })
  })

  // Models the connected providers advertise; the card offers them as the cleanup model.
  // The public API has no cancellation parameter. Keep at most one outstanding
  // lookup per route even after a caller's deadline, so repeated opens don't pile up.
  const pendingCatalogs = new WeakMap()
  async function catalog(llm, provider) {
    let pending = pendingCatalogs.get(llm)
    if (pending === undefined) { pending = new Map(); pendingCatalogs.set(llm, pending) }
    let lookup = pending.get(provider.id)
    if (lookup === undefined) {
      lookup = Promise.resolve().then(() => llm.listModels(provider.id)).finally(() => pending.delete(provider.id))
      pending.set(provider.id, lookup)
    }
    let timer
    try {
      const list = await Promise.race([lookup, new Promise(resolve => { timer = setTimeout(resolve, MODEL_CATALOG_MS, []) })])
      return list.flatMap(model => typeof model?.id !== 'string' ? [] : [{
        provider: provider.id, model: model.id, name: model.name ?? model.id, providerName: provider.name ?? provider.id,
      }])
    } catch (error) {
      logger?.warn?.('tinyasr: models unavailable for provider', provider.id, error)
      return []
    } finally {
      clearTimeout(timer)
    }
  }
  const offModels = register('models', async (req, res) => {
    if (!guarded(req, res)) return
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
    const llm = ctx.get('llm')
    let models = []
    try {
      if (typeof llm?.listModels === 'function') {
        models = (await Promise.all(llm.listProviders().map(provider => catalog(llm, provider)))).flat()
      }
    } catch (error) {
      logger?.warn?.('tinyasr: model discovery failed', error)
    }
    models.sort((a, b) => `${a.provider}/${a.model}`.localeCompare(`${b.provider}/${b.model}`))
    sendJson(res, 200, { models, current: polishModel(config, await settings.get().catch(() => ({}))) })
  })

  const offSettings = register('settings', async (req, res) => {
    if (!guarded(req, res, true)) return
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    try {
      const patch = await body(req)
      if (patch.polishProvider !== undefined || patch.polishModel !== undefined) {
        const reset = patch.polishProvider === 'auto' && patch.polishModel === 'auto'
        if (!reset && !explicitPolishPair(patch.polishProvider, patch.polishModel)) {
          throw new SpeechError('invalid-model-pair', 'Select both a cleanup provider and model', 400)
        }
      }
      if (patch.language !== undefined) {
        if (!LANGUAGE_HINTS.includes(patch.language)) throw new SpeechError('invalid-language', 'Unsupported recognition language', 400)
        await ctx.speechToText.configure({ language: patch.language })
      }
      const saved = await settings.update({
        ...typeof patch.polish === 'boolean' ? { polish: patch.polish } : {},
        ...patch.strategy === 'ru-first' || patch.strategy === 'auto' ? { strategy: patch.strategy } : {},
        ...typeof patch.polishProvider === 'string' ? { polishProvider: patch.polishProvider } : {},
        ...typeof patch.polishModel === 'string' ? { polishModel: patch.polishModel } : {},
      })
      sendJson(res, 200, { settings: saved, selection: ctx.speechToText.snapshot().selection })
    } catch (error) {
      sendJson(res, error instanceof SpeechError ? error.status : 400, { code: error.code, error: String(error?.message ?? error) })
    }
  })

  /** Decode half a second of silence to prove the engine loads. */
  const selftest = async () => {
    const started = Date.now()
    let files
    try {
      files = provider === undefined ? undefined : await provider.plainFiles()
    } catch {}
    if (files === undefined) return { ok: false, error: 'engine files are missing', ms: Date.now() - started }
    const child = spawn(config.serveBinary, ['--model', files.model, '--vad', files.vad,
      '--threads', String(config.threads), '--beam', '1'], { stdio: ['pipe', 'pipe', 'pipe'] })
    const id = Math.floor(Math.random() * 1000)
    // Killing the child after FINAL can fail pending writes; that is expected here.
    child.stdin.on('error', () => {})
    child.stdout.on('error', () => {})
    child.stderr.on('error', () => {})
    child.stderr.resume()
    return await new Promise((resolve) => {
      const reader = createInterface({ input: child.stdout })
      let settled = false
      const finish = result => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reader.close()
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
        resolve({ ...result, ms: Date.now() - started })
      }
      const timer = setTimeout(() => finish({ ok: false, error: 'selftest timed out' }), 15000)
      reader.on('line', (line) => {
        const prefix = `FINAL ${id}`
        if (line === prefix || line.startsWith(`${prefix} `)) finish({ ok: true, text: line.slice(prefix.length + 1) })
      })
      child.on('error', () => finish({ ok: false, error: 'selftest worker could not start' }))
      child.on('close', () => finish({ ok: false, error: 'selftest worker exited' }))
      const silence = Buffer.alloc(16000 * 4)
      const send = (line) => { try { if (child.stdin.writable) child.stdin.write(line) } catch {} }
      send(`STARTF ${id} ${config.primaryLanguage ?? 'ru'}\n`)
      send(`DATA ${id} ${silence.toString('base64')}\n`)
      send(`END ${id}\n`)
    })
  }

  // A self-contained settings page: the same actions as the plugin card, reachable
  // directly at /api/tinyasr/ui when the card is unavailable.
  const offUi = register('ui', (req, res) => {
    if (!guarded(req, res)) return
    if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
    res.statusCode = 200
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(UI_PAGE)
  })

  const offClient = register('client-hello', async (req, res) => {
    // An older mounted client can still send a GET beacon; it no longer writes anything.
    if (!guarded(req, res, req.method === 'POST')) return
    if (req.method === 'GET') { res.statusCode = 204; res.end(); return }
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    try {
      const { phase } = await body(req, 512)
      if (CLIENT_PHASES.has(phase)) lastClient = { t: new Date().toISOString(), phase }
      sendJson(res, 200, { ok: true })
    } catch (error) {
      sendJson(res, error instanceof SpeechError ? error.status : 400, { code: error.code, error: String(error?.message ?? error) })
    }
  })

  // Recovery of the stock recorder: canonical PCM WAV in, final transcript out.
  const offTranscribe = register('transcribe', async (req, res) => {
    if (!guarded(req, res)) return
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    if (!guarded(req, res, true)) return
    const client = new AbortController()
    const disconnect = () => { if (!res.writableFinished) client.abort(new Error('Client disconnected')) }
    res.once('close', disconnect)
    if (res.destroyed) disconnect()
    const signal = AbortSignal.any([client.signal, recoveryLifetime.signal])
    try {
      const payload = await body(req, MAX_RECOVERY_BODY)
      signal.throwIfAborted()
      const { selection } = ctx.speechToText.snapshot()
      if (payload.providerId !== undefined && (payload.providerId !== config.providerId || selection?.providerId !== config.providerId)) {
        throw new SpeechError('provider-changed', 'The selected recognition provider changed', 409)
      }
      if (payload.language !== undefined && !LANGUAGE_HINTS.includes(payload.language)) {
        throw new SpeechError('invalid-language', 'Unsupported recognition language', 400)
      }
      const audio = canonicalWav(payload.audio)
      const language = payload.language ?? effectiveLanguage(selection?.language)
      const started = Date.now()
      const result = await provider.transcribe({ audio, language }, signal)
      signal.throwIfAborted()
      sendJson(res, 200, { ...result, totalMs: Date.now() - started })
    } catch (error) {
      if (client.signal.aborted || res.destroyed) return
      if (error instanceof SpeechError) sendJson(res, error.status, { code: error.code, error: error.message })
      else {
        logger?.warn?.('tinyasr: recovery transcription failed')
        sendJson(res, 500, { code: 'transcription-failed', error: 'Speech transcription failed' })
      }
    } finally {
      res.removeListener('close', disconnect)
    }
  })

  const offSelftest = register('selftest', async (req, res) => {
    if (!guarded(req, res, true)) return
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    try { sendJson(res, 200, await selftest()) }
    catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }) }
  })

  const offGlossary = register('glossary', async (req, res) => {
    if (!guarded(req, res, true)) return
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    try {
      const patch = await body(req)
      if (typeof patch.from === 'string' && typeof patch.to === 'string') await glossary.add(patch.from, patch.to)
      else if (typeof patch.remove === 'string') await glossary.remove(patch.remove)
      else throw new Error('pass { from, to } or { remove }')
      sendJson(res, 200, { glossary: await glossary.current() })
    } catch (error) {
      sendJson(res, error instanceof SpeechError ? error.status : 400, { code: error.code, error: String(error?.message ?? error) })
    }
  })

  return () => {
    recoveryLifetime.abort(new SpeechError('provider-unavailable', 'Recognition provider was unloaded', 503))
    offState()
    offSelection()
    offModels()
    offSettings()
    offGlossary()
    offSelftest()
    offTranscribe()
    offClient()
    offUi()
  }
}
