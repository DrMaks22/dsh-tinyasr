/**
 * Settings card for the tinyasr voice input bundle.
 *
 * Shows the recognition language, the DeepSeek cleanup switch and the editable
 * glossary in the bundle details. Every change is sent to the Host routes
 * under /api/tinyasr and applied immediately — no restart, no YAML editing.
 */
window.__ModuleLoader__.load({
  id: 'dsh-tinyasr',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-tinyasr'
    /** Own microphone button; disabled while the built-in recorder is the supported path. */
    const OWN_MIC = false
    /** Local write routes require this marker header. */
    const WRITE = { 'content-type': 'application/json', 'x-tinyasr': '1' }

    /** Report this module's lifecycle to the Host so failures stay diagnosable. */
    function hello(phase, extra) {
      try {
        const query = new URLSearchParams({ phase, ...Object.fromEntries(Object.entries(extra ?? {}).map(([key, value]) => [key, String(value)])) })
        void fetch(`/api/tinyasr/client-hello?${query}`, { credentials: 'same-origin' }).catch(() => {})
      } catch {}
    }
    hello('loaded')

    /** Linear resampling of one captured block to 16 kHz. */
    function resample(block, rate) {
      if (rate === 16000) return block
      const ratio = rate / 16000
      const length = Math.max(1, Math.round(block.length / ratio))
      const out = new Float32Array(length)
      for (let i = 0; i < length; i++) {
        const position = i * ratio
        const index = Math.floor(position)
        const next = Math.min(block.length - 1, index + 1)
        const weight = position - index
        out[i] = block[index] * (1 - weight) + block[next] * weight
      }
      return out
    }

    const ru = {
      title: 'tinyasr — голосовой ввод',
      language: 'Язык распознавания',
      auto: 'авто (русский, английский)',
      ru: 'русский',
      en: 'английский',
      polish: 'Правка текста моделью DeepSeek',
      polishHint: 'Орфография, пунктуация, термины и числа. При ошибке остаётся исходная расшифровка.',
      glossary: 'Глоссарий терминов',
      glossaryHint: 'Слева — как слышит модель, справа — как надо писать.',
      from: 'как слышно',
      to: 'как надо',
      add: 'Добавить',
      remove: 'Удалить',
      saved: 'Сохранено',
      error: 'Ошибка',
      empty: 'Глоссарий пуст',
      current: 'Сейчас',
      live: 'Живая диктовка',
      liveStop: 'Остановить и вставить',
      liveHint: 'Говорите — текст появляется здесь; пауза завершит запись',
      micDenied: 'Нет доступа к микрофону',
      liveFailed: 'Живая диктовка недоступна',
      copied: 'Текст скопирован в буфер обмена',
      engineReady: 'Движок на месте: бинарник, модель и VAD найдены',
      engineMissing: 'Не хватает файлов',
      selftest: 'Проверить движок',
      selftestOk: 'Движок ответил за {ms} мс',
      unauthorized: 'Нет доступа к API — обновите страницу',
      close: 'Закрыть',
      engine: 'Движок распознавания',
      engineHint: 'Локальные бинарник, модель и VAD. Проверка загружает модель в отдельном процессе.',
      ready: 'Готов',
      notReady: 'Нужны файлы',
      checking: 'Проверяю…',
      manage: 'Управлять',
      search: 'Поиск по глоссарию',
      variants: 'варианты',
      addTitle: 'Новый термин',
      languageHint: 'Авто определяет язык по записи. Фиксированный язык быстрее и точнее.',
      engineIdle: 'Ещё не проверяли',
      sAuto: 'Авто', sRu: 'Русский', sEn: 'Английский', sUk: 'Украинский',
      optAutoUk: 'Русский + английский + украинский',
      optUk: 'Только украинский',
      optAuto: 'Русский + английский',
      optRu: 'Только русский',
      optEn: 'Только английский',
      fromLabel: 'Если слышно так',
      toLabel: 'Писать так',
      modelTitle: 'Модель правки',
      modelEmpty: 'Модели не найдены — проверьте, что провайдеры подключены.',
      modelApply: 'Применить',
      modelReset: 'Сбросить',

      micStart: 'Начать запись',
      micStop: 'Остановить запись',
      micBusy: 'Расшифровка…',
      micDenied: 'Нет доступа к микрофону',
      micFailed: 'Не удалось распознать запись',
      micEmpty: 'Запись пустая',
      insertFailed: 'Не удалось вставить текст',
      insert: 'Вставить',
      secShort: 'с',
      noMatches: 'Ничего не найдено',
      close: 'Закрыть',
    }
    const en = {
      title: 'tinyasr voice input',
      language: 'Recognition language',
      auto: 'auto (Russian, English)',
      ru: 'Russian',
      en: 'English',
      polish: 'DeepSeek text cleanup',
      polishHint: 'Spelling, punctuation, terms and numbers. Any failure keeps the original transcript.',
      glossary: 'Term glossary',
      glossaryHint: 'Left is what the model hears, right is what should be written.',
      from: 'heard as',
      to: 'written as',
      add: 'Add',
      remove: 'Remove',
      saved: 'Saved',
      error: 'Error',
      empty: 'The glossary is empty',
      current: 'Now',
      live: 'Live dictation',
      liveStop: 'Stop and insert',
      liveHint: 'Speak — the text appears here; a pause ends the recording',
      micDenied: 'Microphone access was denied',
      liveFailed: 'Live dictation is unavailable',
      copied: 'Text copied to the clipboard',
      engineReady: 'Engine ready: binary, model and VAD found',
      engineMissing: 'Missing files',
      selftest: 'Test the engine',
      selftestOk: 'Engine answered in {ms} ms',
      unauthorized: 'No API access — reload the page',
      close: 'Close',
      engine: 'Recognition engine',
      engineHint: 'Local binary, model and VAD. The check loads the model in a separate process.',
      ready: 'Ready',
      notReady: 'Files missing',
      checking: 'Checking…',
      manage: 'Manage',
      search: 'Search the glossary',
      variants: 'variants',
      addTitle: 'New term',
      languageHint: 'Auto detects the language per recording. A fixed language is faster and more precise.',
      engineIdle: 'Not checked yet',
      sAuto: 'Auto', sRu: 'Russian', sEn: 'English', sUk: 'Ukrainian',
      optAuto: 'Russian + English',
      optAutoUk: 'Russian + English + Ukrainian',
      optRu: 'Russian only',
      optEn: 'English only',
      optUk: 'Ukrainian only',
      fromLabel: 'Heard as',
      toLabel: 'Write as',
      modelTitle: 'Cleanup model',
      modelEmpty: 'No models found — check that providers are connected.',
      modelApply: 'Apply',
      modelReset: 'Reset',

      micStart: 'Start recording',
      micStop: 'Stop recording',
      micBusy: 'Transcribing…',
      micDenied: 'Microphone access was denied',
      micFailed: 'The recording could not be transcribed',
      micEmpty: 'The recording is empty',
      insertFailed: 'The text could not be inserted',
      insert: 'Insert',
      secShort: 's',
      noMatches: 'Nothing found',
      close: 'Close',
    }
    const fallback = key => ru[key] ?? key

    /** Theme-aware styles injected once by the card itself. */
    const CSS = `
.tasr, .tasr *, .tasr *::before, .tasr *::after { box-sizing:border-box; }
.tasr { display:grid; gap:0; font-size:13px; color:inherit; }
.tasr-head { display:flex; align-items:center; gap:12px; padding-bottom:14px; }
.tasr-icon { width:34px; height:34px; border-radius:10px; display:grid; place-items:center; background:rgba(59,108,255,.12); color:#3b6cff; flex:none; }
.tasr-title { font-size:14px; font-weight:600; line-height:1.25; }
.tasr-sub { font-size:12px; color:var(--dsw-alias-label-tertiary,#8a8a8a); line-height:1.35; }
.tasr-pill { margin-left:auto; display:inline-flex; align-items:center; gap:6px; font-size:11px; font-weight:500; padding:3px 10px; border-radius:999px; white-space:nowrap; }
.tasr-dot { width:6px; height:6px; border-radius:50%; background:currentColor; }
.tasr-ok { color:#1a7f37; background:rgba(26,127,55,.12); }
.tasr-bad { color:#c0392b; background:rgba(192,57,43,.12); }
.tasr-sec { display:grid; gap:10px; padding:14px 0; border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18)); }
.tasr-h { font-size:12px; font-weight:600; color:var(--dsw-alias-label-secondary,#5f5f5f); }
.tasr-row { display:flex; align-items:center; gap:12px; justify-content:space-between; }
.tasr-note { margin:0; font-size:12px; color:var(--dsw-alias-label-tertiary,#8a8a8a); line-height:1.35; }
.tasr-card { display:grid; gap:10px; padding:12px; border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18)); border-radius:10px; background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.05)); }
.tasr-status { display:flex; align-items:center; gap:8px; font-size:12px; }
.tasr-status[data-ready="true"] { color:#1a7f37; }
.tasr-status[data-ready="false"] { color:#c0392b; }
.tasr-status b { font-weight:600; }
.tasr-btn { height:32px; padding:0 12px; border-radius:8px; border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28)); font:inherit; font-size:12px; font-weight:500; cursor:pointer; background:transparent; color:inherit; transition:background .12s ease; white-space:nowrap; }
.tasr-btn:hover:not([disabled]) { background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1)); }
.tasr-btn[disabled] { opacity:.5; cursor:default; }
.tasr-btn-primary { background:#3b6cff; border-color:#3b6cff; color:#fff; height:34px; padding:0 14px; }
.tasr-btn-primary:hover:not([disabled]) { background:#3b6cff; filter:brightness(1.06); }
.tasr-seg { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:3px; padding:3px; border-radius:10px; background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08)); }
.tasr-seg button { height:30px; border:none; border-radius:7px; background:transparent; color:inherit; font:inherit; font-size:12px; cursor:pointer; padding:0 4px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tasr-seg button:hover { background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.12)); }
.tasr-seg button[aria-pressed="true"] { background:var(--dsw-alias-bg-layer-1,#fff); box-shadow:0 1px 2px rgba(0,0,0,.18); font-weight:600; }
@media (max-width:460px) { .tasr-seg { grid-template-columns:repeat(2,minmax(0,1fr)); } }
.tasr-link { align-self:flex-start; padding:0; border:none; background:none; color:#3b6cff; font:inherit; font-size:12px; cursor:pointer; text-decoration:underline dotted; }
.tasr-model { display:grid; gap:8px; }
.tasr-switch { width:40px; height:24px; padding:2px; border:none; border-radius:999px; background:rgba(127,127,127,.35); cursor:pointer; transition:background .15s ease; flex:none; }
.tasr-switch[aria-checked="true"] { background:#3b6cff; }
.tasr-knob { display:block; width:20px; height:20px; border-radius:50%; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,.25); transition:transform .15s ease; }
.tasr-switch[aria-checked="true"] .tasr-knob { transform:translateX(16px); }
.tasr-count { margin-left:6px; font-weight:400; color:var(--dsw-alias-label-tertiary,#8a8a8a); }
.tasr-msg { font-size:12px; padding:8px 10px; border-radius:8px; margin-top:10px; }
.tasr-okmsg { color:#1a7f37; background:rgba(26,127,55,.1); }
.tasr-errmsg { color:#c0392b; background:rgba(192,57,43,.1); }
.tasr-backdrop { position:fixed; inset:0; z-index:60; display:grid; place-items:center; padding:16px; background:rgba(10,12,18,.45); backdrop-filter:blur(2px); }
.tasr-panel { width:min(560px,100%); max-height:min(78vh,640px); display:grid; grid-template-rows:auto auto auto 1fr; gap:12px; padding:16px; border-radius:14px; background:var(--dsw-alias-bg-layer-1,#fff); color:inherit; box-shadow:0 24px 60px rgba(0,0,0,.35); border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2)); }
@media (prefers-color-scheme:dark) { .tasr-panel { background:#1c1f26; } }
.tasr-panelhead { display:flex; align-items:center; gap:12px; }
.tasr-close { margin-left:auto; width:28px; height:28px; border:none; border-radius:8px; background:transparent; color:inherit; font-size:18px; line-height:1; cursor:pointer; opacity:.7; }
.tasr-close:hover { opacity:1; background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12)); }
.tasr-add { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:8px; align-items:end; }
.tasr-add > * { min-width:0; }
.tasr-add .tasr-addbtn { grid-column:1 / -1; }
@media (max-width:460px) { .tasr-add { grid-template-columns:1fr; } }
.tasr-grid { display:grid; gap:12px; grid-template-columns:repeat(2,minmax(0,1fr)); padding-top:14px; border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18)); }
@media (max-width:620px) { .tasr-grid { grid-template-columns:1fr; } }
.tasr-block { display:flex; flex-direction:column; gap:10px; min-width:0; padding:14px; border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18)); border-radius:12px; background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.05)); }
.tasr-blockhead { display:flex; align-items:center; gap:8px; justify-content:space-between; min-width:0; }
.tasr-blocktitle { font-size:13px; font-weight:600; line-height:1.25; }
.tasr-block .tasr-btn { margin-top:auto; width:100%; }
.tasr-block .tasr-note { margin:0; }
.tasr-field { display:grid; gap:6px; }
.tasr-label { font-size:12px; font-weight:500; color:var(--dsw-alias-label-secondary,#5f5f5f); }
.tasr-select { appearance:auto; padding-right:8px; }
.tasr-input { width:100%; max-width:100%; min-width:0; height:34px; padding:0 10px; border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.28)); border-radius:8px; background:transparent; color:inherit; font:inherit; }
.tasr-input:focus { outline:2px solid rgba(59,108,255,.35); outline-offset:1px; border-color:#3b6cff; }
.tasr-arrow { color:var(--dsw-alias-label-tertiary,#8a8a8a); }
.tasr-groups { overflow:auto; display:grid; gap:4px; align-content:start; padding-right:2px; }
.tasr-group { border-radius:8px; background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06)); }
.tasr-grouphead { width:100%; display:flex; align-items:center; gap:8px; padding:8px 10px; border:none; background:transparent; color:inherit; font:inherit; font-size:12px; cursor:pointer; text-align:left; }
.tasr-grouphead b { font-weight:600; }
.tasr-grouphead .tasr-count { margin-left:auto; }
.tasr-variants { display:grid; gap:2px; padding:0 10px 8px; }
.tasr-variant { display:flex; align-items:center; gap:8px; font-size:12px; color:var(--dsw-alias-label-secondary,#5f5f5f); padding:3px 0; }
.tasr-del { margin-left:auto; width:22px; height:22px; border:none; border-radius:6px; background:transparent; color:var(--dsw-alias-label-tertiary,#8a8a8a); font-size:14px; line-height:1; cursor:pointer; }
.tasr-del:hover { background:rgba(192,57,43,.12); color:#c0392b; }
`

    function translate(props) {
      return typeof props.t === 'function' ? props.t : fallback
    }

    /**
     * The card always speaks its own language: the slot's `t` may belong to another namespace.
     * The translator is cached per UI language, so it keeps a stable identity across renders —
     * a fresh function in an effect dependency used to re-run the loader forever.
     */
    let translatorCache
    function localTranslator() {
      const language = String(typeof document === 'undefined' ? 'ru' : (document.documentElement.lang ?? 'ru')).toLowerCase()
      const wanted = language === '' || language.startsWith('ru') ? 'ru' : 'en'
      if (translatorCache !== undefined && translatorCache.language === wanted) return translatorCache.translate
      const dict = wanted === 'en' ? en : ru
      const translate = (key, vars) => {
        let text = dict[key] ?? ru[key] ?? key
        if (vars !== undefined) for (const [name, value] of Object.entries(vars)) text = text.replace(`{${name}}`, String(value))
        return text
      }
      translatorCache = { language: wanted, translate }
      return translate
    }

    function Card(props) {
      const t = localTranslator()
      const [state, setState] = React.useState(null)
      const [status, setStatus] = React.useState('')
      const [failure, setFailure] = React.useState('')
      const [from, setFrom] = React.useState('')
      const [to, setTo] = React.useState('')
      const [checking, setChecking] = React.useState(false)
      const [check, setCheck] = React.useState('')
      const [open, setOpen] = React.useState(false)
      const [query, setQuery] = React.useState('')
      const [expanded, setExpanded] = React.useState({})
      const [models, setModels] = React.useState([])
      const [modelChoice, setModelChoice] = React.useState('')

      const read = React.useCallback(async () => {
        const [response, modelsResponse] = await Promise.all([
          fetch('/api/tinyasr/state', { credentials: 'same-origin' }),
          fetch('/api/tinyasr/models', { credentials: 'same-origin' }).catch(() => undefined),
        ])
        if (response.status === 401 || response.status === 403) throw new Error('unauthorized')
        if (!response.ok) throw new Error(`${response.status}`)
        setState(await response.json())
        if (modelsResponse !== undefined && modelsResponse.ok) {
          const payload = await modelsResponse.json().catch(() => ({}))
          setModels(Array.isArray(payload.models) ? payload.models : [])
        }
      }, [])

      React.useEffect(() => {
        read().catch(error => setFailure(error?.message === 'unauthorized' ? t('unauthorized') : String(error?.message ?? error)))
      }, [read])

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        window.addEventListener('keydown', onKey)
        return () => { window.removeEventListener('keydown', onKey) }
      }, [open])

      const send = async (path, patch) => {
        setFailure(''); setStatus('')
        try {
          const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: WRITE, body: JSON.stringify(patch) })
          const body = await response.json().catch(() => ({}))
          if (response.status === 401 || response.status === 403) throw new Error('unauthorized')
          if (!response.ok) throw new Error(body.error ?? `${response.status}`)
          setStatus(t('saved'))
          await read()
        } catch (error) {
          setFailure(`${t('error')}: ${String(error?.message ?? error)}`)
        }
      }

      const checkEngine = async () => {
        setChecking(true); setCheck('')
        try {
          const response = await fetch('/api/tinyasr/selftest', { method: 'POST', credentials: 'same-origin', headers: WRITE, body: '{}' })
          const body = await response.json().catch(() => ({}))
          setCheck(body.ok === true ? t('selftestOk', { ms: String(body.ms) }) : `${t('error')}: ${body.error ?? response.status}`)
        } catch (error) { setCheck(`${t('error')}: ${String(error?.message ?? error)}`) }
        finally { setChecking(false) }
      }

      const style = h('style', null, CSS)
      if (state === null) {
        return h('section', { className: 'tasr' }, style,
          failure === '' ? h('p', { className: 'tasr-note' }, '…') : h('p', { className: 'tasr-msg tasr-errmsg' }, failure))
      }
      const selection = state.selection ?? {}
      const settings = state.settings ?? {}
      const glossary = state.glossary ?? {}
      const readiness = state.readiness ?? {}
      const missing = [['binary', 'CLI'], ['model', 'модель'], ['vad', 'VAD']].filter(([key]) => readiness[key] === false).map(([, label]) => label)
      const ready = missing.length === 0
      const polishOn = settings.polish !== false
      const entries = Object.entries(glossary)
      const groups = new Map()
      for (const [heard, written] of entries) {
        if (!groups.has(written)) groups.set(written, [])
        groups.get(written).push(heard)
      }
      const needle = query.trim().toLowerCase()
      const visible = [...groups.entries()]
        .filter(([written, heard]) => needle === '' || written.toLowerCase().includes(needle) || heard.some(item => item.toLowerCase().includes(needle)))
        .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      const languages = [['auto', t('optAuto')], ['auto-uk', t('optAutoUk')], ['ru', t('optRu')], ['en', t('optEn')], ['uk', t('optUk')]]

      const groupRow = ([written, heard]) => {
        const isOpen = needle !== '' || expanded[written] === true
        const variants = heard.map(variant => h('div', { key: variant, className: 'tasr-variant' },
          h('span', null, variant),
          h('button', {
            type: 'button', className: 'tasr-del', title: t('remove'), 'aria-label': t('remove'),
            onClick: () => { void send('/api/tinyasr/glossary', { remove: variant }) },
          }, '×')))
        return h('div', { key: written, className: 'tasr-group' },
          h('button', {
            type: 'button', className: 'tasr-grouphead', 'aria-expanded': isOpen,
            onClick: () => setExpanded(current => ({ ...current, [written]: !current[written] })),
          },
          h('span', { className: 'tasr-arrow' }, isOpen ? '▾' : '▸'),
          h('b', null, written),
          h('span', { className: 'tasr-count' }, String(heard.length))),
          isOpen ? h('div', { className: 'tasr-variants' }, ...variants) : null)
      }

      const panel = !open ? null : h('div', { className: 'tasr-backdrop', onMouseDown: () => setOpen(false) },
        h('div', { className: 'tasr-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('glossary'), onMouseDown: event => event.stopPropagation() },
          h('div', { className: 'tasr-panelhead' },
            h('div', null,
              h('div', { className: 'tasr-title' }, t('glossary')),
              h('p', { className: 'tasr-note' }, t('glossaryHint'))),
            h('button', { type: 'button', className: 'tasr-close', 'aria-label': t('close'), onClick: () => setOpen(false) }, '×')),
          h('div', { className: 'tasr-add' },
            h('div', { className: 'tasr-field' },
              h('label', { className: 'tasr-label' }, t('fromLabel')),
              h('input', { className: 'tasr-input', placeholder: t('from'), value: from, onChange: event => setFrom(event.target.value) })),
            h('div', { className: 'tasr-field' },
              h('label', { className: 'tasr-label' }, t('toLabel')),
              h('input', { className: 'tasr-input', placeholder: t('to'), value: to, onChange: event => setTo(event.target.value) })),
            h('button', {
              type: 'button', className: 'tasr-btn tasr-btn-primary tasr-addbtn',
              disabled: from.trim() === '' || to.trim() === '',
              onClick: () => { void send('/api/tinyasr/glossary', { from, to }).then(() => { setFrom(''); setTo('') }) },
            }, t('add'))),
          h('input', { className: 'tasr-input', placeholder: t('search'), value: query, onChange: event => setQuery(event.target.value) }),
          h('div', { className: 'tasr-groups' },
            visible.length === 0
              ? h('p', { className: 'tasr-note' }, entries.length === 0 ? t('empty') : t('noMatches'))
              : visible.map(groupRow))))

      const block = (title, description, control) => h('div', { className: 'tasr-block' },
        h('div', { className: 'tasr-blockhead' },
          h('div', { className: 'tasr-blocktitle' }, title),
          control?.head ?? null),
        description !== undefined && h('p', { className: 'tasr-note' }, description),
        control?.body ?? null)

      const engineControl = {
        body: h('div', null,
          h('div', { className: 'tasr-status', 'data-ready': ready },
            h('span', { className: 'tasr-dot' }),
            h('b', null, ready ? t('ready') : t('notReady')),
            h('span', { className: 'tasr-note', style: { marginLeft: '8px' } }, check !== '' ? check : t('engineIdle'))),
          h('button', { type: 'button', className: 'tasr-btn', style: { marginTop: '10px' }, disabled: checking, onClick: () => { void checkEngine() } },
            checking ? t('checking') : t('selftest'))),
      }

      const modeControl = {
        body: h('select', {
          id: 'tasr-language', className: 'tasr-input tasr-select', style: { marginTop: '2px' }, value: selection.language ?? 'auto',
          onChange: event => { void send('/api/tinyasr/settings', { language: event.target.value }) },
        }, ...languages.map(([value, label]) => h('option', { key: value, value }, label))),
      }

      const defaultPair = state.polishDefault ?? { provider: 'auto', model: 'auto' }
      const chosen = settings.polishProvider !== undefined && settings.polishProvider !== 'auto'
        ? { provider: settings.polishProvider, model: settings.polishModel }
        : defaultPair
      const pairKey = (pair) => `${pair.provider}||${pair.model}`
      const options = [...models]
      if (chosen.provider !== 'auto' && !options.some(option => option.provider === chosen.provider && option.model === chosen.model)) {
        options.unshift({ provider: chosen.provider, model: chosen.model, name: chosen.model, providerName: chosen.provider })
      }
      const activeChoice = modelChoice === '' ? pairKey(chosen) : modelChoice
      const polishControl = {
        head: h('button', {
          type: 'button', role: 'switch', 'aria-checked': polishOn, 'aria-label': t('polish'),
          className: 'tasr-switch',
          onClick: () => { void send('/api/tinyasr/settings', { polish: !polishOn }) },
        }, h('span', { className: 'tasr-knob' })),
        body: h('div', { className: 'tasr-model' },
          h('label', { className: 'tasr-label', for: 'tasr-model' }, t('modelTitle')),
          h('select', {
            id: 'tasr-model', className: 'tasr-input tasr-select', value: activeChoice, disabled: !polishOn,
            onChange: event => setModelChoice(event.target.value),
          }, ...options.map(option => h('option', {
            key: `${option.provider}||${option.model}`, value: `${option.provider}||${option.model}`,
          }, `${option.name ?? option.model} — ${option.providerName ?? option.provider}`))),
          options.length === 0 && h('p', { className: 'tasr-note' }, t('modelEmpty')),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h('button', {
              type: 'button', className: 'tasr-btn tasr-btn-primary', disabled: !polishOn || models.length === 0,
              onClick: () => {
                const [provider, model] = activeChoice.split('||')
                if (provider === undefined || model === undefined) return
                void send('/api/tinyasr/settings', { polishProvider: provider, polishModel: model })
              },
            }, t('modelApply')),
            h('button', {
              type: 'button', className: 'tasr-btn', disabled: !polishOn,
              onClick: () => {
                setModelChoice('')
                void send('/api/tinyasr/settings', { polishProvider: defaultPair.provider, polishModel: defaultPair.model })
              },
            }, t('modelReset'))))
      }

      const glossaryControl = {
        head: h('span', { className: 'tasr-count', style: { marginLeft: 'auto', fontSize: '12px' } }, String(entries.length)),
        body: h('button', { type: 'button', className: 'tasr-btn', onClick: () => setOpen(true) }, t('manage')),
      }

      return h('section', { className: 'tasr', 'data-tinyasr-settings': '' }, style,
        h('div', { className: 'tasr-head' },
          h('span', { className: 'tasr-icon' },
            h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
              h('path', { d: 'M4 12h2.5M8 8v8M12 5v14M16 8v8M19.5 12H22', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))),
          h('div', null,
            h('div', { className: 'tasr-title' }, t('title')),
            h('div', { className: 'tasr-sub' }, ready ? t('engineReady') : `${t('engineMissing')}: ${missing.join(', ')}`)),
          h('span', { className: `tasr-pill ${ready ? 'tasr-ok' : 'tasr-bad'}` },
            h('span', { className: 'tasr-dot' }), ready ? t('ready') : t('notReady'))),

        h('div', { className: 'tasr-grid' },
          block(t('engine'), undefined, engineControl),
          block(t('language'), t('languageHint'), modeControl),
          block(t('polish'), t('polishHint'), polishControl),
          block(t('glossary'), t('glossaryHint'), glossaryControl)),

        status !== '' && h('div', { className: 'tasr-msg tasr-okmsg' }, status),
        failure !== '' && h('div', { className: 'tasr-msg tasr-errmsg' }, failure),
        panel)
    }

    /** Base64 for a byte array without blowing the call stack. */
    function toBase64(bytes) {
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + step))
      }
      return btoa(binary)
    }

    /**
     * Live dictation: 0.4 s blocks go to the Host over ordinary POSTs, the Host
     * feeds one native recognizer process and returns the partial text. Stop
     * returns the cleaned final transcript.
     */
    function LiveVoice(props) {
      const t = translate(props)
      const [phase, setPhase] = React.useState('idle')
      const [draft, setDraft] = React.useState('')
      const [message, setMessage] = React.useState('')
      const [seconds, setSeconds] = React.useState(0)
      const [rect, setRect] = React.useState(null)
      const button = React.useRef(null)
      const run = React.useRef(null)
      const startRef = React.useRef(null)
      const stopRef = React.useRef(null)
      const ticker = React.useRef(undefined)

      const pump = React.useCallback(async (session) => {
        if (session.busy) return
        const next = session.queue.shift()
        if (next === undefined) return
        session.busy = true
        try {
          const response = await fetch('/api/tinyasr/live/chunk', {
            method: 'POST',
            credentials: 'same-origin',
            headers: WRITE,
            body: JSON.stringify({ id: session.id, samples: toBase64(next), lang: 'auto' }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(body.error ?? String(response.status))
          if (run.current === session && typeof body.partial === 'string' && body.partial !== '') {
            session.text = body.partial
            setDraft(body.partial)
          }
        } catch (error) {
          if (run.current === session) setMessage(`${t('liveFailed')}: ${String(error?.message ?? error)}`)
        } finally {
          session.busy = false
          if (run.current === session || session.queue.length > 0) void pump(session)
        }
      }, [t])

      const cleanup = React.useCallback(async (insert) => {
        const session = run.current
        run.current = null
        if (ticker.current !== undefined) { clearInterval(ticker.current); ticker.current = undefined }
        setPhase('idle')
        setSeconds(0)
        if (session === null || session === undefined) { setMessage(''); setDraft(''); setRect(null); return }
        session.stopped = true
        try { session.processor.onaudioprocess = null } catch {}
        try { session.source.disconnect() } catch {}
        try { for (const track of session.media.getTracks()) track.stop() } catch {}
        try { await session.audio.close() } catch {}
        session.flush(true)
        // Let queued blocks reach the Host before finishing the recording.
        const deadline = Date.now() + 4000
        while ((session.busy || session.queue.length > 0) && Date.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 60))
        }
        let text = session.text
        if (insert) {
          try {
            const response = await fetch('/api/tinyasr/live/end', {
              method: 'POST',
              credentials: 'same-origin',
              headers: WRITE,
              body: JSON.stringify({ id: session.id }),
            })
            const body = await response.json().catch(() => ({}))
            if (typeof body.text === 'string' && body.text.trim() !== '') text = body.text
          } catch { /* the partial transcript is still usable */ }
        } else {
          void fetch('/api/tinyasr/live/cancel', { method: 'POST', credentials: 'same-origin', headers: WRITE, body: JSON.stringify({ id: session.id }) }).catch(() => {})
        }
        if (insert && text.trim() !== '') {
          let inserted = false
          try { inserted = props.inputActions?.insertText?.(text, session.span) === true } catch {}
          if (!inserted) {
            try { await navigator.clipboard.writeText(text); setMessage(t('copied')) } catch {}
          }
        }
        setDraft('')
        setRect(null)
      }, [props, t])

      React.useEffect(() => () => { void cleanup(false) }, [cleanup])

      // Alt+V toggles live dictation from anywhere on the page.
      React.useEffect(() => {
        const onKey = (event) => {
          if (!event.altKey || event.code !== 'KeyV' || event.ctrlKey || event.metaKey) return
          event.preventDefault()
          if (run.current === null) { if (typeof startRef.current === 'function') void startRef.current() }
          else { if (typeof stopRef.current === 'function') void stopRef.current() }
        }
        window.addEventListener('keydown', onKey)
        return () => { window.removeEventListener('keydown', onKey) }
      }, [])

      const start = async () => {
        if (run.current !== null) return
        setMessage('')
        setDraft('')
        const span = props.inputActions?.captureInsertion?.()
        setRect(button.current?.getBoundingClientRect?.() ?? null)
        let media
        try {
          media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
        } catch {
          setMessage(t('micDenied'))
          setPhase('error')
          return
        }
        let audio
        try {
          audio = new AudioContext({ sampleRate: 16000 })
          await audio.resume()
        } catch {
          for (const track of media.getTracks()) track.stop()
          setMessage(t('liveFailed'))
          setPhase('error')
          return
        }
        const source = audio.createMediaStreamSource(media)
        const processor = audio.createScriptProcessor(2048, 1, 1)
        const session = {
          id: (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 64),
          audio, media, source, processor, span,
          queue: [], busy: false, stopped: false, text: '',
          pieces: [], total: 0, started: Date.now(), lastVoiceAt: Date.now(), autoStop: undefined,
          flush: (force) => {
            if (session.total === 0) return
            if (!force && session.total < 6400) return
            const merged = new Float32Array(session.total)
            let offset = 0
            for (const piece of session.pieces) { merged.set(piece, offset); offset += piece.length }
            session.pieces = []
            session.total = 0
            session.queue.push(new Uint8Array(merged.buffer))
            void pump(session)
          },
        }
        session.autoStop = () => { void cleanup(true) }
        run.current = session
        setPhase('live')
        ticker.current = setInterval(() => {
          if (run.current === session) setSeconds(Math.round((Date.now() - session.started) / 1000))
        }, 500)
        processor.onaudioprocess = (event) => {
          if (session.stopped || run.current !== session) return
          const rate = audio.sampleRate
          const pcm = resample(event.inputBuffer.getChannelData(0), rate)
          let energy = 0
          for (let index = 0; index < pcm.length; index += 1) energy += pcm[index] * pcm[index]
          if (Math.sqrt(energy / Math.max(1, pcm.length)) > 0.008) session.lastVoiceAt = Date.now()
          session.pieces.push(pcm)
          session.total += pcm.length
          session.flush(false)
          // A pause after real speech ends the take, as the panel promises.
          if (session.text !== '' && Date.now() - session.started > 1500 && Date.now() - session.lastVoiceAt > 1200) {
            session.autoStop?.()
          }
        }
        source.connect(processor)
        processor.connect(audio.destination)
      }
      startRef.current = start
      stopRef.current = () => cleanup(true)

      const width = 380
      const left = rect === null ? 16 : Math.max(12, Math.min(rect.left - width + 44, (window.innerWidth || width) - width - 12))
      const panel = rect === null || phase === 'idle' ? null : h('div', {
        role: 'dialog',
        'aria-label': t('live'),
        style: {
          position: 'fixed', left, bottom: Math.max(12, (window.innerHeight || 0) - rect.top + 10),
          width, maxWidth: 'calc(100vw - 24px)', zIndex: 60,
          display: 'grid', gap: '8px', padding: '12px 14px',
          background: 'var(--dsw-alias-bg-layer-1, #fff)', color: 'var(--dsw-alias-label-primary, #111)',
          border: '0.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16))', borderRadius: '12px',
          boxShadow: '0 12px 32px rgba(0,0,0,.22)', fontSize: '12px', lineHeight: 1.45,
        },
      },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h('span', { style: { display: 'grid', placeItems: 'center', width: 18, height: 18, color: 'var(--dsw-alias-state-business-primary)' } },
          h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
            h('path', { d: 'M4 12h2.5M8 8v8M12 5v14M16 8v8M19.5 12H22', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))),
        h('strong', null, t('live')),
        h('span', { style: { marginLeft: 'auto', color: 'var(--dsw-alias-label-tertiary)' } }, `${seconds} с`)),
      h('div', {
        style: {
          whiteSpace: 'pre-wrap', overflowY: 'auto', maxHeight: '36vh', minHeight: '38px',
          padding: draft === '' ? '2px 0' : '8px 10px',
          background: draft === '' ? 'transparent' : 'var(--dsw-alias-bg-layer-2, rgba(0,0,0,.03))',
          borderRadius: '8px',
        },
      }, draft === '' ? h('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, message === '' ? t('liveHint') : message) : draft),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, message),
        h('button', {
          type: 'button',
          onClick: () => { if (phase === 'live') void cleanup(true); else { setPhase('idle'); setMessage(''); setRect(null) } },
          style: {
            marginLeft: 'auto', border: '0.5px solid var(--dsw-alias-border-l1)', borderRadius: '7px',
            background: 'var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.05))', color: 'inherit',
            font: 'inherit', padding: '4px 10px', cursor: 'pointer',
          },
        }, phase === 'live' ? t('liveStop') : t('close'))))

      return h('span', {
        ref: button,
        style: { display: 'inline-flex', flex: 'none', position: 'relative' },
        title: phase === 'live' ? t('liveStop') : t('live'),
      },
      h('button', {
        type: 'button',
        'aria-label': phase === 'live' ? t('liveStop') : t('live'),
        'aria-pressed': phase === 'live',
        onClick: () => { if (phase === 'live') void cleanup(true); else void start() },
        style: {
          width: '28px', height: '28px', borderRadius: '7px', cursor: 'pointer',
          border: phase === 'live' ? '0.5px solid var(--dsw-alias-state-business-primary)' : '0.5px solid var(--dsw-alias-border-l1)',
          background: phase === 'live' ? 'var(--dsw-alias-state-business-primary)' : 'transparent',
          color: phase === 'live' ? 'var(--dsw-alias-bg-layer-1, #fff)' : 'inherit',
          display: 'grid', placeItems: 'center',
        },
      }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M4 12h2.5M8 8v8M12 5v14M16 8v8M19.5 12H22', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))),
      panel)
    }

    /**
     * Composer integration for the built-in voice input:
     *  - the microphone and stop buttons get the same size as the Send button;
     *  - pressing Send while recording stops the recording, waits for the
     *    transcript and then sends the whole draft.
     * Everything is label-driven and reversible: a reload removes it.
     */
    function installComposerPolish() {
      const labelOf = (button) => button.getAttribute('aria-label') ?? ''
      const byLabel = (pattern) => [...document.querySelectorAll('button[aria-label]')].find(button => pattern.test(labelOf(button))) ?? null
      const SEND = /(отправить сообщение|send message)/i
      const START = /(начать запись|start recording)/i
      const STOP = /(остановись и перепиши|stop and transcribe)/i

      // CSS-module names keep their readable suffix, so these survive hash changes.
      const findSend = () => byLabel(SEND) ?? document.querySelector('button[class*="primary"]')
      const findStart = () => byLabel(START) ?? document.querySelector('[class*="triggerAnchor"] button')
      // The recording row renders Cancel first and Stop second; never treat Cancel as Stop.
      const isCancelLabel = (label) => /(отмен|cancel|undo|откат)/i.test(label)
      const roundButtons = () => [...document.querySelectorAll('[data-voice-activity] button[class*="roundButton"]')]
      const findStop = () => byLabel(STOP)
        ?? roundButtons().find(button => /(стоп|stop|перепиш|transcrib)/i.test(labelOf(button)))
        ?? roundButtons().find(button => !isCancelLabel(labelOf(button)))
        ?? null
      const find = (pattern) => (pattern === SEND ? findSend() : pattern === START ? findStart() : findStop())
      const voiceButtons = () => {
        const found = new Set()
        for (const button of document.querySelectorAll('button[aria-label]')) {
          if (START.test(labelOf(button)) || STOP.test(labelOf(button))) found.add(button)
        }
        for (const button of document.querySelectorAll('[class*="triggerAnchor"] button')) found.add(button)
        for (const button of document.querySelectorAll('[data-voice-activity] button[class*="roundButton"]')) found.add(button)
        return [...found]
      }
      let fitReported = ''

      const ourMic = () => document.querySelector('[data-tinyasr-mic][data-recording="true"]')
      const oursBusy = () => { try { return document.documentElement.dataset.tinyasrMic !== undefined } catch { return false } }
      const recording = () => oursBusy() || ourMic() !== null || find(STOP) !== null || document.querySelector('[data-voice-activity="recording"]') !== null
      /** The composer disables Send on an empty draft; while recording it must stay clickable. */
      const enableSend = () => {
        if (!recording()) return
        const send = find(SEND)
        if (send === null) return
        if (send.disabled) send.disabled = false
        if (send.getAttribute('aria-disabled') === 'true') send.setAttribute('aria-disabled', 'false')
      }

      // ---- Recovery across chat switches -------------------------------------------
      // The shipped recorder discards its take when the composer unmounts (chat switch).
      // A silent parallel tap keeps a second copy of the same microphone; when the
      // recorder is cancelled we transcribe that copy and stash the text per
      // conversation. Returning to that conversation inserts the text into the draft.
      let tap = null
      const pendingRecovery = new Map()
      const PENDING_TTL_MS = 10 * 60 * 1000
      const sessionOf = () => {
        const node = document.querySelector('[data-conversation-session]')
        const value = node?.getAttribute('data-conversation-session')
        return typeof value === 'string' ? value : ''
      }
      const insertIntoComposer = (text) => {
        const editor = document.querySelector('[data-lexical-editor]')
        if (editor === null) return false
        try {
          editor.focus()
          const selection = window.getSelection()
          const range = document.createRange()
          range.selectNodeContents(editor)
          range.collapse(false)
          selection?.removeAllRanges()
          selection?.addRange(range)
          return document.execCommand('insertText', false, text) === true
        } catch {
          return false
        }
      }
      const startTap = async () => {
        if (tap !== null) return
        if (typeof navigator === 'undefined' || navigator.mediaDevices === undefined) return
        try {
          const media = await navigator.mediaDevices.getUserMedia({ audio: true })
          const audio = new AudioContext()
          await audio.resume()
          const source = audio.createMediaStreamSource(media)
          const processor = audio.createScriptProcessor(2048, 1, 1)
          // The session must be read now: by the time the recorder cancels, the URL and the DOM
          // already belong to the conversation the user switched to.
          const state = { media, audio, source, processor, chunks: [], length: 0, session: sessionOf() }
          processor.onaudioprocess = (event) => {
            if (state.length >= 16000 * 310) return // the recorder caps at 300 s; never grow past it
            const block = event.inputBuffer.getChannelData(0)
            const samples = audio.sampleRate === 16000 ? block : resample(block, audio.sampleRate)
            const copy = new Float32Array(samples.length)
            copy.set(samples)
            state.chunks.push(copy)
            state.length += copy.length
          }
          source.connect(processor)
          processor.connect(audio.destination)
          tap = state
          hello('tap', { stage: 'start', session: state.session.slice(-8) })
        } catch (error) {
          hello('tap', { stage: 'failed', message: String(error?.message ?? error).slice(0, 120) })
        }
      }
      const stopTap = async (keep) => {
        const state = tap
        tap = null
        if (state === null) return null
        try { state.processor.onaudioprocess = null } catch {}
        try { state.source.disconnect() } catch {}
        try { for (const track of state.media.getTracks()) track.stop() } catch {}
        try { await state.audio.close() } catch {}
        if (!keep) { hello('tap', { stage: 'discard', ms: String(state.length * 1000 / 16000 | 0) }); return null }
        const wav = encodeWav(state.chunks, state.length, 16000)
        if (wav.length <= 44) return { text: '', session: state.session }
        try {
          const response = await fetch('/api/tinyasr/transcribe', {
            method: 'POST', credentials: 'same-origin', headers: WRITE,
            body: JSON.stringify({ audio: toBase64(wav), language: 'auto' }),
          })
          const body = await response.json().catch(() => ({}))
          return { text: typeof body.text === 'string' ? body.text : '', session: state.session }
        } catch (error) {
          hello('recover', { stage: 'failed', message: String(error?.message ?? error).slice(0, 120) })
          return { text: '', session: state.session }
        }
      }
      const waitingLogged = new Set()
      const flushRecovery = () => {
        if (pendingRecovery.size === 0) return
        const now = Date.now()
        for (const [key, entry] of pendingRecovery) {
          if (now - entry.at > PENDING_TTL_MS) { pendingRecovery.delete(key); hello('recover', { stage: 'expired', session: key.slice(-8) }) }
        }
        if (pendingRecovery.size === 0) return
        if (tap !== null) return
        const session = sessionOf()
        if (session === '' || !pendingRecovery.has(session)) {
          // The text waits for its own conversation: log the mismatch once per session.
          for (const key of pendingRecovery.keys()) {
            if (key !== session && !waitingLogged.has(key)) {
              waitingLogged.add(key)
              hello('recover', { stage: 'waiting', for: key.slice(-8), session: session.slice(-8) })
            }
          }
          return
        }
        waitingLogged.delete(session)
        if (document.querySelector('[data-voice-activity]') !== null) return
        const entry = pendingRecovery.get(session)
        if (insertIntoComposer(entry.text)) {
          pendingRecovery.delete(session)
          hello('recover', { stage: 'inserted', chars: String(entry.text.length), session: session.slice(-8) })
        }
      }
      const recoverCancelledTake = async () => {
        const result = await stopTap(true)
        if (result === null) return
        const text = result.text.trim()
        if (text === '') return
        const session = result.session
        if (session === '') { hello('recover', { stage: 'no-session', chars: String(text.length) }); return }
        const previous = pendingRecovery.get(session)
        pendingRecovery.set(session, { text: previous === undefined ? text : `${previous.text} ${text}`, at: Date.now() })
        hello('recover', { stage: 'stashed', chars: String(text.length), session: session.slice(-8) })
      }

      // Track the built-in recorder's phase so a dropped recording leaves evidence on the Host.
      let lastPhase
      let recordingAt = 0
      const track = () => {
        const row = document.querySelector('[data-voice-activity]')
        const phase = row?.getAttribute('data-voice-activity') ?? 'idle'
        if (phase === lastPhase) return
        const previous = lastPhase
        lastPhase = phase
        if (phase === 'recording') { recordingAt = Date.now(); void startTap() }
        hello('voice', { phase, message: (row?.textContent ?? '').slice(0, 140) })
        if (phase === 'transcribing') void stopTap(false)
        if (tap !== null && phase !== 'recording' && !(previous === 'recording' && phase === 'idle')) void stopTap(false)
        // recording → idle without transcribing means the recorder was cancelled (chat switch,
        // window blur, Escape). The parallel tap turns that into a transcript for the draft.
        if (previous === 'recording' && phase === 'idle' && recordingAt > 0) {
          hello('cancel', { ms: String(Date.now() - recordingAt) })
          void recoverCancelledTake()
        }
      }

      const equalize = () => {
        track()
        enableSend()
        const send = find(SEND)
        if (send === null) return
        const rect = send.getBoundingClientRect()
        if (rect.width < 16 || rect.height < 16) return
        const radius = getComputedStyle(send).borderRadius
        const targets = [...voiceButtons(), ...document.querySelectorAll('[data-tinyasr-mic]')]
        for (const button of targets) {
          // Important: React re-renders replace inline styles, so keep the size authoritative.
          button.style.setProperty('width', `${rect.width}px`, 'important')
          button.style.setProperty('height', `${rect.height}px`, 'important')
          button.style.setProperty('min-width', `${rect.width}px`, 'important')
          button.style.setProperty('border-radius', radius, 'important')
        }
        if (targets.length === 0) return
        const report = `${Math.round(rect.width)}x${Math.round(rect.height)}/${targets.length}`
        if (report !== fitReported) { fitReported = report; hello('fit', { size: report }) }
      }

      let sending = false
      const onClick = (event) => {
        if (sending) return
        const target = event.target instanceof Element ? event.target.closest('button') : null
        if (target === null) return
        const label = target.getAttribute('aria-label') ?? ''
        const isPrimary = SEND.test(label) || target.matches('button[class*="primary"]')
        if (!isPrimary) return
        // Only while a recording is active: otherwise the composer's own action must run.
        if (!recording()) return
        const stop = ourMic() ?? findStop()
        if (stop === null) return
        event.preventDefault()
        event.stopPropagation()
        sending = true
        hello('send-stop', { stage: 'intercept' })
        try { stop.click() } catch { sending = false; return }
        const started = Date.now()
        const wait = setInterval(() => {
          const row = document.querySelector('[data-voice-activity]')
          const phase = row?.getAttribute('data-voice-activity')
          const busy = oursBusy() || (row !== null && phase !== 'feedback')
          if (busy && Date.now() - started < 20000) return
          clearInterval(wait)
          sending = false
          // Feedback means nothing was transcribed; sending the old draft would be wrong.
          if (row !== null && phase === 'feedback') return
          const draft = () => {
            const field = document.querySelector('[contenteditable="true"], textarea')
            return (field?.innerText ?? field?.value ?? '').trim()
          }
          const before = draft()
          hello('send-stop', { stage: 'before-send', chars: String(before.length) })
          if (before.length === 0) { hello('send-stop', { stage: 'empty-draft' }); return }
          const again = find(SEND)
          if (again === null) { hello('send-stop', { stage: 'no-send-button' }); return }
          if (again.disabled) again.disabled = false
          again.click()
          setTimeout(() => {
            const after = draft()
            hello('send-stop', { stage: 'after-send', chars: String(after.length) })
            // The click did not submit: retry once with a fresh event.
            if (after.length > 0) {
              const retry = find(SEND)
              if (retry !== null) { if (retry.disabled) retry.disabled = false; retry.click() }
            }
          }, 500)
        }, 150)
      }

      let scheduled = false
      const schedule = () => {
        if (scheduled) return
        scheduled = true
        setTimeout(() => { scheduled = false; equalize() }, 150)
      }
      const observer = new MutationObserver(schedule)
      observer.observe(document.body, { childList: true, subtree: true })
      const timer = setInterval(equalize, 2000)
      const watcher = setInterval(() => { track(); enableSend(); flushRecovery() }, 250)
      document.addEventListener('click', onClick, true)
      // The built-in recorder cancels on focus loss and page hiding. While a recording is
      // active these capture listeners run first (they are registered at boot) and keep the
      // recorder alive: switching windows must not throw the take away. Escape still cancels.
      const holdBlur = (event) => {
        if (!recording()) return
        event.stopImmediatePropagation()
        hello('hold', { kind: 'blur' })
      }
      const holdVisibility = (event) => {
        if (!document.hidden || !recording()) return
        event.stopImmediatePropagation()
        hello('hold', { kind: 'hidden' })
      }
      const onBlur = () => { if (recording()) hello('cancel-risk', { kind: 'window-blur' }) }
      const onVisibility = () => { if (document.hidden && recording()) hello('cancel-risk', { kind: 'page-hidden' }) }
      const onEscape = (event) => { if (event.key === 'Escape' && recording()) hello('cancel-risk', { kind: 'escape' }) }
      window.addEventListener('blur', holdBlur, true)
      document.addEventListener('visibilitychange', holdVisibility, true)
      window.addEventListener('blur', onBlur)
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('keydown', onEscape)
      equalize()
      return () => {
        observer.disconnect()
        clearInterval(timer)
        clearInterval(watcher)
        document.removeEventListener('click', onClick, true)
        window.removeEventListener('blur', holdBlur, true)
        document.removeEventListener('visibilitychange', holdVisibility, true)
        window.removeEventListener('blur', onBlur)
        document.removeEventListener('visibilitychange', onVisibility)
        window.removeEventListener('keydown', onEscape)
      }
    }


    const MIC_CSS = `
.tasr-mic { width:32px; height:32px; flex:none; display:grid; place-items:center; padding:0; border-radius:50%; cursor:pointer;
  border:0.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.3)); background:transparent; color:inherit; }
.tasr-mic:hover:not([disabled]) { background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12)); }
.tasr-mic[data-recording="true"] { background:#e5484d; border-color:#e5484d; color:#fff; }
.tasr-mic[disabled] { opacity:.5; cursor:default; }
.tasr-mic-stop { width:10px; height:10px; border-radius:2px; background:currentColor; }
.tasr-mic-time { font-size:12px; color:var(--dsw-alias-label-secondary,#5f5f5f); white-space:nowrap; }
.tasr-mic-msg { font-size:12px; color:var(--dsw-alias-state-error-primary,#c0392b); white-space:nowrap; }
`

    /** Encode collected f32 blocks into a canonical 16 kHz mono PCM16 WAV. */
    function encodeWav(chunks, total, sampleRate) {
      const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
      const buffer = new ArrayBuffer(44 + length * 2)
      const view = new DataView(buffer)
      const text = (offset, value) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)) }
      text(0, 'RIFF'); view.setUint32(4, 36 + length * 2, true); text(8, 'WAVE'); text(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
      view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true)
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data')
      view.setUint32(40, length * 2, true)
      let offset = 44
      for (const chunk of chunks) {
        for (let i = 0; i < chunk.length; i++) {
          const sample = Math.max(-1, Math.min(1, chunk[i]))
          view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
          offset += 2
        }
      }
      return new Uint8Array(buffer, 0, 44 + length * 2)
    }

    /**
     * The plugin's own microphone button. It does not cancel when the window
     * loses focus, keeps recording until Stop or Send, and sends the canonical
     * WAV to the Host for transcription.
     */
    function MicRecorder(props) {
      const t = localTranslator()
      const [phase, setPhase] = React.useState('idle')
      const [seconds, setSeconds] = React.useState(0)
      const [message, setMessage] = React.useState('')
      const run = React.useRef(null)
      const startRef = React.useRef(null)
      const stopRef = React.useRef(null)
      const button = React.useRef(null)
      const pending = React.useRef('')

      const mark = (value) => {
        try {
          if (value === undefined) delete document.documentElement.dataset.tinyasrMic
          else document.documentElement.dataset.tinyasrMic = value
        } catch {}
      }

      const finish = async (session, insert) => {
        if (run.current !== session) return
        run.current = null
        mark('busy')
        clearInterval(session.timer)
        try { session.processor.onaudioprocess = null } catch {}
        try { session.source.disconnect() } catch {}
        try { for (const track of session.media.getTracks()) track.stop() } catch {}
        try { await session.audio.close() } catch {}
        setSeconds(0)
        try {
          if (!insert) return
          const wav = encodeWav(session.chunks, session.length, 16000)
          if (wav.length <= 44) { setMessage(t('micEmpty')); return }
          setPhase('sending')
          const response = await fetch('/api/tinyasr/transcribe', {
            method: 'POST', credentials: 'same-origin', headers: WRITE,
            body: JSON.stringify({ audio: toBase64(wav), language: 'auto' }),
          })
          const payload = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(payload.error ?? String(response.status))
          const text = typeof payload.text === 'string' ? payload.text : ''
          if (text.trim() !== '') {
            let inserted = false
            try { inserted = props.inputActions?.insertText?.(text, session.span) === true } catch {}
            if (!inserted) {
              // The draft may have moved while recording: retry at the current caret once.
              try { inserted = props.inputActions?.insertText?.(text, props.inputActions?.captureInsertion?.()) === true } catch {}
            }
            if (!inserted) {
              // Never touch the clipboard: that side effect opened unrelated windows.
              pending.current = text
              setMessage(t('insertFailed'))
              hello('mic', { stage: 'insert-failed' })
            } else {
              hello('mic', { stage: 'insert-ok' })
            }
          } else {
            setMessage(t('micEmpty'))
          }
        } catch (error) {
          setMessage(`${t('micFailed')}: ${String(error?.message ?? error)}`)
          hello('mic', { stage: 'error', message: String(error?.message ?? error).slice(0, 200) })
        } finally {
          mark(undefined)
          setPhase('idle')
          try { window.dispatchEvent(new CustomEvent('tinyasr:transcribed')) } catch {}
        }
      }

      const start = async () => {
        if (run.current !== null) return
        setMessage('')
        setSeconds(0)
        const span = props.inputActions?.captureInsertion?.()
        let media
        try {
          media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
        } catch (error) {
          setMessage(t('micDenied'))
          hello('mic', { stage: 'denied', message: String(error?.message ?? error) })
          return
        }
        let audio
        try {
          audio = new AudioContext()
          await audio.resume()
        } catch {
          for (const track of media.getTracks()) track.stop()
          setMessage(t('micFailed'))
          hello('mic', { stage: 'audio-context-failed' })
          return
        }
        const source = audio.createMediaStreamSource(media)
        const processor = audio.createScriptProcessor(4096, 1, 1)
        const session = { audio, media, source, processor, chunks: [], length: 0, span, timer: undefined }
        processor.onaudioprocess = (event) => {
          const block = event.inputBuffer.getChannelData(0)
          const samples = audio.sampleRate === 16000 ? block : resample(block, audio.sampleRate)
          const copy = new Float32Array(samples.length)
          copy.set(samples)
          session.chunks.push(copy)
          session.length += copy.length
        }
        source.connect(processor)
        processor.connect(audio.destination)
        session.timer = setInterval(() => {
          setSeconds((value) => {
            const next = value + 1
            // Keep one recording below the Host's 120 s / 4 MB speech limits.
            if (next >= 120) setTimeout(() => { stop(true) }, 0)
            return next
          })
        }, 1000)
        run.current = session
        mark('recording')
        setPhase('recording')
        hello('mic', { stage: 'recording', rate: String(audio.sampleRate) })
      }

      const stop = (insert = true) => {
        const session = run.current
        if (session !== null) void finish(session, insert)
      }

      React.useEffect(() => () => { stop(false) }, [])
      React.useEffect(() => {
        const onKey = (event) => {
          if (!event.altKey || event.code !== 'KeyV' || event.ctrlKey || event.metaKey) return
          event.preventDefault()
          if (run.current === null) { if (typeof startRef.current === 'function') void startRef.current() }
          else stop(true)
        }
        window.addEventListener('keydown', onKey)
        return () => { window.removeEventListener('keydown', onKey) }
      }, [])

      startRef.current = start
      stopRef.current = stop
      const recording = phase === 'recording'

      return h(React.Fragment, null,
        h('style', null, MIC_CSS),
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flex: 'none' } },
          h('button', {
            ref: button, type: 'button', className: 'tasr-mic', 'data-tinyasr-mic': '',
            'data-recording': recording ? 'true' : 'false',
            disabled: props.locked === true || phase === 'sending',
            'aria-label': recording ? t('micStop') : t('micStart'),
            title: recording ? t('micStop') : t('micStart'),
            onClick: () => { if (run.current === null) { void start() } else { stop(true) } },
          },
          recording
            ? h('span', { className: 'tasr-mic-stop' })
            : h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
              h('path', { d: 'M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3ZM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))),
          recording && h('span', { className: 'tasr-mic-time' }, `${seconds} ${t('secShort')}`),
          pending.current !== '' && h('button', {
            type: 'button', className: 'tasr-btn', style: { height: '26px', padding: '0 10px' },
            onClick: () => {
              const text = pending.current
              let ok = false
              try { ok = props.inputActions?.insertText?.(text, props.inputActions?.captureInsertion?.()) === true } catch {}
              if (ok) { pending.current = ''; setMessage('') } else { setMessage(t('insertFailed')) }
            },
          }, t('insert')),
          message !== '' && h('span', { className: 'tasr-mic-msg' }, message)))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && window.__tinyasrErrorHook !== true) {
            window.__tinyasrErrorHook = true
            window.addEventListener('unhandledrejection', (event) => {
              hello('error', { kind: 'rejection', message: String(event.reason?.message ?? event.reason).slice(0, 200) })
            })
            window.addEventListener('error', (event) => {
              hello('error', { kind: 'error', message: String(event.message ?? event.error?.message ?? event).slice(0, 200) })
            })
          }
          // `locale` is declared in inject; the guard rejects undeclared service reads.
          try { if (ctx.locale?.register !== undefined) ctx.locale.register(NS, { ru, en }) } catch {}
          ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
            name: 'plugins.bundle.config', key: 'dsh-tinyasr', locale: NS,
          }, Card))
          // The live button is intentionally not registered: it replaced the standard
          // microphone in the composer and its panel did not produce text. The Host API
          // (/api/tinyasr/live/*) stays for a later, properly tested entry point.
          // The own microphone is disabled: it crashed the renderer with repeated uncaught
          // errors before this was fixed, and the built-in recorder is the stable path.
          if (OWN_MIC) {
            ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
              name: 'conversation.input.activity', id: 'tinyasr-mic', locale: NS,
            }, MicRecorder))
          }
          void LiveVoice
          if (typeof document !== 'undefined' && typeof ctx.effect === 'function') {
            ctx.effect(() => installComposerPolish(), 'tinyasr: composer polish')
          }
          hello('applied', { slots: 'config' })
        } catch (error) {
          hello('failed', { error: String(error?.message ?? error) })
          throw error
        }
      },
    }
  },
})
