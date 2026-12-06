/** Loopback-only HTTP endpoints behind the plugin settings card. */
import { spawn } from 'node:child_process'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { access } from 'node:fs/promises'

const PREFIX = '/api/tinyasr'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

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
  <select id="language"><option value="auto">авто (русский, английский)</option><option value="ru">русский</option><option value="en">английский</option><option value="uk">украинский</option></select>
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
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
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

  /** Reject non-loopback peers and cross-origin writes. */
  const guarded = (req, res, write = false) => {
    if (!loopback(req)) {
      sendJson(res, 403, { error: 'forbidden' })
      return false
    }
    if (!write) return true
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
      if (expected !== undefined && origin !== expected) {
        sendJson(res, 403, { error: 'origin' })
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

  const offState = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/state`,
    handler: async (req, res) => {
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
          client: await (async () => {
            try {
              const lines = (await readFile(clientLog, 'utf8')).trim().split('\n')
              return JSON.parse(lines[lines.length - 1])
            } catch { return undefined }
          })(),
          resident: config.resident === true,
          autoLanguages: config.autoLanguages,
          strategy: config.strategy,
          polishDefault: { provider: config.polishProvider, model: config.polishModel },
          mobileBridge: provider.mobileBridge === true,
        })
      } catch (error) {
        logger?.warn?.('tinyasr: settings read failed', error)
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  })

  // Models the connected providers advertise; the card offers them as the cleanup model.
  const offModels = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/models`,
    handler: async (req, res) => {
      if (!guarded(req, res)) return
      if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
      const llm = ctx.get?.('llm')
      if (llm === undefined) { sendJson(res, 200, { models: [] }); return }
      const models = []
      try {
        for (const provider of llm.listProviders()) {
          try {
            const registration = llm.registration(provider.id)
            const list = await registration.adapter.listModels(provider)
            for (const model of list) {
              const id = typeof model?.id === 'string' ? model.id : typeof model === 'string' ? model : undefined
              if (id === undefined) continue
              models.push({
                provider: provider.id,
                model: id,
                name: typeof model?.name === 'string' ? model.name : id,
                providerName: typeof provider.name === 'string' ? provider.name : provider.id,
              })
            }
          } catch (error) {
            logger?.warn?.('tinyasr: models unavailable for provider', provider.id, error)
          }
        }
      } catch (error) {
        logger?.warn?.('tinyasr: model discovery failed', error)
      }
      models.sort((a, b) => `${a.provider}/${a.model}`.localeCompare(`${b.provider}/${b.model}`))
      sendJson(res, 200, { models, current: { provider: config.polishProvider, model: config.polishModel } })
    },
  })

  const offSettings = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/settings`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
      try {
        const patch = await body(req)
        if (typeof patch.language === 'string') {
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
        sendJson(res, 400, { error: String(error?.message ?? error) })
      }
    },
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
      let text
      const timer = setTimeout(() => { child.kill('SIGTERM'); resolve({ ok: false, error: 'selftest timed out', ms: Date.now() - started }) }, 15000)
      createInterface({ input: child.stdout }).on('line', (line) => {
        if (line.startsWith(`FINAL ${id} `)) {
          text = line.slice(`FINAL ${id} `.length)
          clearTimeout(timer)
          child.kill('SIGTERM')
          resolve({ ok: true, ms: Date.now() - started, text })
        }
      })
      child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, error: String(error?.message ?? error), ms: Date.now() - started }) })
      const silence = Buffer.alloc(16000 * 4)
      const send = (line) => { try { if (child.stdin.writable) child.stdin.write(line) } catch {} }
      send(`STARTF ${id} ${config.primaryLanguage ?? 'ru'}\n`)
      send(`DATA ${id} ${silence.toString('base64')}\n`)
      send(`END ${id}\n`)
    })
  }

  const clientLog = join(config.dataDir, 'client.log')
  // A self-contained settings page: the same actions as the plugin card, reachable
  // directly at /api/tinyasr/ui when the card is unavailable.
  const offUi = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/ui`,
    handler: (req, res) => {
      if (!guarded(req, res)) return
      if (req.method !== 'GET') return methodNotAllowed(res, ['GET'])
      res.statusCode = 200
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(UI_PAGE)
    },
  })

  const offClient = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/client-hello`,
    handler: async (req, res) => {
      // GET carries the beacon in the query: browsers send no Origin for it, so a page
      // served from the desktop scheme can still report its lifecycle.
      if (req.method === 'GET') {
        if (!loopback(req)) { res.statusCode = 403; res.end(); return }
        try {
          const url = new URL(req.url ?? '/', 'http://127.0.0.1')
          const entry = Object.fromEntries(url.searchParams)
          await mkdir(config.dataDir, { recursive: true })
          await appendFile(clientLog, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`)
          res.statusCode = 204
          res.end()
        } catch { res.statusCode = 400; res.end() }
        return
      }
      if (!guarded(req, res, true)) return
      if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
      try {
        const patch = await body(req)
        await mkdir(config.dataDir, { recursive: true })
        await appendFile(clientLog, `${JSON.stringify({ t: new Date().toISOString(), ...patch })}\n`)
        sendJson(res, 200, { ok: true })
      } catch (error) {
        sendJson(res, 400, { error: String(error?.message ?? error) })
      }
    },
  })

  // One-shot transcription for the plugin's own microphone button: a canonical
  // 16 kHz WAV in, the cleaned transcript out (glossary, cleanup, telemetry).
  const offTranscribe = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/transcribe`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
      try {
        const payload = await body(req, 8 * 1024 * 1024)
        const audio = Buffer.from(String(payload.audio ?? ''), 'base64')
        if (audio.length < 46) throw new Error('recording is empty')
        const language = typeof payload.language === 'string' && payload.language !== '' ? payload.language : 'auto'
        const started = Date.now()
        const result = await provider.transcribe({ audio, language }, new AbortController().signal)
        sendJson(res, 200, { ...result, totalMs: Date.now() - started })
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  })

  const offSelftest = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/selftest`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
      try { sendJson(res, 200, await selftest()) }
      catch (error) { sendJson(res, 500, { ok: false, error: String(error?.message ?? error) }) }
    },
  })

  const offGlossary = webServer.register({
    kind: 'exact',
    path: `${PREFIX}/glossary`,
    handler: async (req, res) => {
      if (!guarded(req, res, true)) return
      if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
      try {
        const patch = await body(req)
        if (typeof patch.from === 'string' && typeof patch.to === 'string') await glossary.add(patch.from, patch.to)
        else if (typeof patch.remove === 'string') await glossary.remove(patch.remove)
        else throw new Error('pass { from, to } or { remove }')
        sendJson(res, 200, { glossary: await glossary.current() })
      } catch (error) {
        sendJson(res, 400, { error: String(error?.message ?? error) })
      }
    },
  })

  return () => {
    offState()
    offModels()
    offSettings()
    offGlossary()
    offSelftest()
    offTranscribe()
    offClient()
    offUi()
  }
}
