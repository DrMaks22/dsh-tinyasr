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
    /** Local write routes require this marker header. */
    const WRITE = { 'content-type': 'application/json', 'x-tinyasr': '1' }

    /** The Host stores only this allowlisted module lifecycle marker, never draft or session data. */
    function hello(phase) {
      try {
        void fetch('/api/tinyasr/client-hello', {
          method: 'POST', credentials: 'same-origin', headers: WRITE, body: JSON.stringify({ phase }),
        }).catch(() => {})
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
      polishHint: 'Выбранному провайдеру отправляются текст расшифровки и глоссарий, но не аудио. При ошибке остаётся исходный текст.',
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

      micFailed: 'Не удалось распознать запись',
      micEmpty: 'Запись пустая',
      insert: 'Вставить',
      recovering: 'Восстанавливаем диктовку…',
      recoverConflict: 'Диктовка восстановлена. Вставьте её в черновик, когда будете готовы.',
      recoverQueue: 'Распознавание занято. Попробуйте ещё раз.',
      recoverTimeout: 'Время ожидания распознавания истекло.',
      recoverProvider: 'Провайдер распознавания изменился. Резервная копия не отправлена на распознавание.',
      recoverUnavailable: 'Не удалось сохранить резервную копию диктовки.',
      recoverRetry: 'Повторить',
      recoverDismiss: 'Убрать',
      noMatches: 'Ничего не найдено',
    }
    const en = {
      title: 'tinyasr voice input',
      language: 'Recognition language',
      auto: 'auto (Russian, English)',
      ru: 'Russian',
      en: 'English',
      polish: 'DeepSeek text cleanup',
      polishHint: 'The selected provider receives the transcript and glossary, not audio. If cleanup fails, the original transcript is kept.',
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

      micFailed: 'The recording could not be transcribed',
      micEmpty: 'The recording is empty',
      insert: 'Insert',
      recovering: 'Recovering dictation…',
      recoverConflict: 'Dictation recovered. Insert it into the draft when you’re ready.',
      recoverQueue: 'The recognizer is busy. Try again.',
      recoverTimeout: 'Transcription timed out.',
      recoverProvider: 'The speech provider changed. The backup was not transcribed.',
      recoverUnavailable: 'Could not keep a backup of this dictation.',
      recoverRetry: 'Retry',
      recoverDismiss: 'Dismiss',
      noMatches: 'Nothing found',
    }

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
      const [models, setModels] = React.useState(null)
      const [modelChoice, setModelChoice] = React.useState('')

      const read = React.useCallback(async () => {
        const response = await fetch('/api/tinyasr/state', { credentials: 'same-origin' })
        if (response.status === 401 || response.status === 403) throw new Error('unauthorized')
        if (!response.ok) throw new Error(`${response.status}`)
        setState(await response.json())
      }, [])

      React.useEffect(() => {
        read().catch(error => setFailure(error?.message === 'unauthorized' ? t('unauthorized') : String(error?.message ?? error)))
      }, [read])

      React.useEffect(() => {
        const controller = new AbortController()
        const readModels = async () => {
          let models = []
          try {
            const response = await fetch('/api/tinyasr/models', { credentials: 'same-origin', signal: controller.signal })
            if (response.ok) {
              const payload = await response.json()
              if (Array.isArray(payload.models)) models = payload.models
            }
          } catch {}
          if (!controller.signal.aborted) setModels(models)
        }
        void readModels()
        return () => controller.abort()
      }, [])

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
          return true
        } catch (error) {
          setFailure(`${t('error')}: ${String(error?.message ?? error)}`)
          return false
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
              onClick: () => { void send('/api/tinyasr/glossary', { from, to }).then(saved => { if (saved) { setFrom(''); setTo('') } }) },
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
      const validModelId = id => typeof id === 'string' && id !== '' && id !== 'auto' && id.trim() === id
      const chosen = validModelId(settings.polishProvider) && validModelId(settings.polishModel)
        ? { provider: settings.polishProvider, model: settings.polishModel }
        : defaultPair
      const pairKey = (pair) => `${pair.provider}||${pair.model}`
      const options = [...(models ?? [])]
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
            id: 'tasr-model', className: 'tasr-input tasr-select', value: activeChoice, disabled: !polishOn || models === null,
            onChange: event => setModelChoice(event.target.value),
          }, ...options.map(option => h('option', {
            key: `${option.provider}||${option.model}`, value: `${option.provider}||${option.model}`,
          }, `${option.name ?? option.model} — ${option.providerName ?? option.provider}`))),
          (models === null || models.length === 0) && h('p', { className: 'tasr-note' }, t(models === null ? 'checking' : 'modelEmpty')),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h('button', {
              type: 'button', className: 'tasr-btn tasr-btn-primary', disabled: !polishOn || !models?.length,
              onClick: () => {
                const [provider, model] = activeChoice.split('||')
                if (!validModelId(provider) || !validModelId(model)) return
                void send('/api/tinyasr/settings', { polishProvider: provider, polishModel: model }).then(saved => { if (saved) setModelChoice('') })
              },
            }, t('modelApply')),
            h('button', {
              type: 'button', className: 'tasr-btn', disabled: !polishOn,
              onClick: () => {
                void send('/api/tinyasr/settings', { polishProvider: 'auto', polishModel: 'auto' }).then(saved => { if (saved) setModelChoice('') })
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
      if (typeof bytes.toBase64 === 'function') return bytes.toBase64()
      let binary = ''
      const step = 0x8000
      for (let index = 0; index < bytes.length; index += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(index, index + step))
      }
      return btoa(binary)
    }

    const MAX_SAMPLES = 16000 * 300
    const RECOVERY_TIMEOUT = 660_000 // stock inference (600 s) plus conversion and cleanup
    const TEXT_TTL = 24 * 60 * 60_000
    const RETRY_TTL = 2 * 60_000
    const RECOVERY_KEY = 'dsh-tinyasr.recovered-drafts.v1'
    const MAX_ENTRIES = 8
    const MAX_PERSISTED_CHARS = 64_000
    const VOICE_ROW = '[data-voice-activity]'
    const ROUND_BUTTON = 'button[class*="roundButton"][aria-label]'
    const SEND_LABEL = /^(?:send message|отправить сообщение)$/iu
    const RECOVERY_CSS = `
[data-composer-card]:has([data-tinyasr-composer]) [class*="triggerAnchor"] > button[class*="trigger"] {
  width: 32px; height: 32px; min-width: 32px; border-radius: 999px;
}
[data-tinyasr-composer] { position:absolute; inset-inline:4px; bottom:8px; z-index:2; gap:4px;
  max-height: min(34vh, 270px); overflow:auto; }
.tasr-recovery { padding:6px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px;
  color:var(--dsw-alias-label-secondary); background:var(--dsw-alias-bg-layer-1); font-size:12px; }
.tasr-recovery button { appearance:none; font:inherit; border:0; padding:4px; color:var(--dsw-alias-link);
  background:none; cursor:pointer; }
.tasr-recovery button:disabled { opacity:.5; cursor:default; }
.tasr-recovery summary { cursor:pointer; }
.tasr-recovery p { margin:4px 0; max-height:100px; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; }
`
    const inputSnapshot = input => input
    const activePanel = panel => panel.activePanelId
    const draftStamp = input => JSON.stringify([input.draft, input.occurrences, input.attachmentIds])

    function stopTracks(media) {
      for (const track of media?.getTracks() ?? []) track.stop()
    }

    function stopCapture(take) {
      if (take.capture.signal.aborted) return
      take.capture.abort()
      clearTimeout(take.captureTimer)
      if (take.processor) take.processor.onaudioprocess = null
      for (const node of [take.source, take.processor, take.gain]) {
        try { node?.disconnect() } catch {}
      }
      stopTracks(take.media)
      try { void take.audio?.close().catch(() => {}) } catch {}
      take.source = take.processor = take.gain = take.audio = take.media = undefined
    }

    /** The secondary tap is silent, bounded, and never runs for another provider. */
    async function startCapture(take) {
      const signal = take.capture.signal
      const deadline = setTimeout(() => stopCapture(take), 5_000)
      try {
        const response = await fetch('/api/tinyasr/selection', { credentials: 'same-origin', signal })
        if (!response.ok) return
        const { providerId, selection } = await response.json()
        if (signal.aborted || typeof providerId !== 'string' || typeof selection?.providerId !== 'string') return
        if (selection.providerId !== providerId) { take.otherProvider = true; return }
        take.providerId = providerId
        take.language = selection.language
      } catch { return } finally { clearTimeout(deadline) }
      if (signal.aborted) return
      try {
        // Match the stock recorder’s browser-selected input when it is explicitly set.
        let deviceId
        try { deviceId = JSON.parse(window.localStorage.getItem('dsh.voice-input.microphone'))?.id } catch {}
        const media = await navigator.mediaDevices.getUserMedia({ audio: {
          echoCancellation: true, noiseSuppression: true,
          ...(typeof deviceId === 'string' && deviceId !== '' ? { deviceId: { exact: deviceId } } : {}),
        }, video: false })
        if (signal.aborted) { stopTracks(media); return }
        take.media = media
        take.captureTimer = setTimeout(() => stopCapture(take), 5_000)
        try { take.audio = new AudioContext({ sampleRate: 16000 }) } catch { take.audio = new AudioContext() }
        await take.audio.resume()
        if (signal.aborted) return
        take.source = take.audio.createMediaStreamSource(media)
        take.processor = take.audio.createScriptProcessor(2048, 1, 1)
        take.gain = take.audio.createGain()
        take.gain.gain.value = 0
        const { sampleRate } = take.audio
        take.processor.onaudioprocess = (event) => {
          if (signal.aborted) return
          const samples = resample(event.inputBuffer.getChannelData(0), sampleRate)
          const copy = samples.slice(0, MAX_SAMPLES - take.length)
          take.chunks.push(copy)
          take.length += copy.length
          if (take.length >= MAX_SAMPLES) stopCapture(take)
        }
        take.source.connect(take.processor)
        take.processor.connect(take.gain)
        take.gain.connect(take.audio.destination)
        clearTimeout(take.captureTimer)
        take.captureTimer = setTimeout(() => stopCapture(take), 300_000)
      } catch {
        take.captureFailed = true
        stopCapture(take)
      }
    }

    /** A short-lived tab-local outbox for transcripts the session has not accepted. */
    function createDraftRecovery() {
      const entries = new Map()
      const subscribers = new Map()
      const takes = new Set()
      const inputOwners = new WeakMap()
      let nextOwner = 0
      let nextId = 0
      let disposed = false
      const notify = (sessionId) => { for (const subscriber of subscribers.get(sessionId) ?? []) subscriber() }
      const persist = () => {
        const saved = [...entries.values()].filter(entry => typeof entry.text === 'string' && entry.text.length <= MAX_PERSISTED_CHARS)
          .map(({ id, sessionId, text, expires }) => ({ id, sessionId, text, expires }))
        try {
          if (saved.length) window.sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(saved))
          else window.sessionStorage.removeItem(RECOVERY_KEY)
        } catch {}
      }
      const deleteEntry = (entry) => {
        if (entries.get(entry.id) !== entry) return
        entries.delete(entry.id)
        clearTimeout(entry.timer)
        entry.request?.abort()
        entry.wav = undefined
        persist()
        notify(entry.sessionId)
      }
      const expiresIn = (entry, time) => {
        clearTimeout(entry.timer)
        entry.expires = Date.now() + time
        entry.timer = setTimeout(() => deleteEntry(entry), time)
      }
      try {
        const raw = window.sessionStorage.getItem(RECOVERY_KEY)
        const saved = raw && raw.length <= MAX_ENTRIES * (6 * MAX_PERSISTED_CHARS + 512) ? JSON.parse(raw) : []
        for (const item of Array.isArray(saved) ? saved.slice(-MAX_ENTRIES) : []) {
          if (!item || typeof item.id !== 'string' || item.id.length > 128 || typeof item.sessionId !== 'string'
            || item.sessionId.length > 256 || typeof item.text !== 'string' || item.text.trim() === ''
            || item.text.length > MAX_PERSISTED_CHARS || !Number.isFinite(item.expires) || item.expires <= Date.now()) continue
          const entry = { id: item.id, sessionId: item.sessionId, text: item.text }
          expiresIn(entry, Math.min(TEXT_TTL, item.expires - Date.now()))
          entries.set(entry.id, entry)
        }
        if (raw) persist()
      } catch {}

      const release = (take) => {
        stopCapture(take)
        clearTimeout(take.retentionTimer)
        take.chunks = []
        takes.delete(take)
      }
      const decode = async (entry) => {
        if (!entry.wav || entry.request || disposed || entries.get(entry.id) !== entry) return
        const request = new AbortController()
        entry.status = 'busy'
        entry.request = request
        const timer = setTimeout(() => request.abort(), RECOVERY_TIMEOUT)
        expiresIn(entry, RECOVERY_TIMEOUT + 1_000)
        notify(entry.sessionId)
        let keepAudio = false
        try {
          const response = await fetch('/api/tinyasr/transcribe', {
            method: 'POST', credentials: 'same-origin', headers: WRITE, signal: request.signal,
            body: JSON.stringify({ audio: toBase64(entry.wav), providerId: entry.providerId, language: entry.language }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok) {
            entry.status = body.code === 'provider-changed' ? 'provider' : body.code === 'queue-full' ? 'queue'
              : response.status === 504 ? 'timeout' : 'failed'
            keepAudio = response.status === 429 || response.status >= 500
          } else if (typeof body.text === 'string' && body.text.trim() !== '') {
            entry.status = undefined
            entry.text = body.text
          } else {
            entry.status = 'empty'
          }
        } catch {
          entry.status = request.signal.aborted ? 'timeout' : 'failed'
          keepAudio = true
        } finally {
          clearTimeout(timer)
          entry.request = undefined
          if (disposed || entries.get(entry.id) !== entry) { entry.wav = undefined; return }
          if (!keepAudio) entry.wav = undefined
          expiresIn(entry, entry.text ? TEXT_TTL : RETRY_TTL)
          notify(entry.sessionId)
          persist()
        }
      }

      return {
        begin(sessionId, inputActions, input) {
          if (disposed || takes.size >= 2 || [...takes].some(take => !take.capture.signal.aborted)) return null
          let span
          try { span = inputActions.captureInsertion() } catch { return null }
          if (!inputOwners.has(inputActions)) inputOwners.set(inputActions, ++nextOwner)
          const take = { sessionId, owner: inputOwners.get(inputActions), span: { ...span, start: span.end },
            stamp: input?.draftRev === span.draftRev ? draftStamp(input) : undefined,
            capture: new AbortController(), length: 0, chunks: [] }
          takes.add(take)
          void startCapture(take)
          return take
        },
        freeze(take) {
          if (!takes.has(take)) return
          stopCapture(take)
          take.retentionTimer ??= setTimeout(() => release(take), RECOVERY_TIMEOUT)
        },
        release,
        recover(take) {
          if (disposed || !takes.has(take)) return
          const { sessionId, owner, span, stamp, providerId, language } = take
          const wav = take.length > 0 && providerId ? encodeWav(take.chunks, 16000) : undefined
          release(take)
          if (take.otherProvider) return
          const entry = { id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${++nextId}`,
            sessionId, owner, span, stamp, providerId, language, wav,
            status: !providerId || take.captureFailed ? 'unavailable' : 'empty' }
          // At most two recovery WAVs in browser memory, including retryable results.
          const audio = [...entries.values()].filter(item => item.wav)
          if (wav && audio.length >= 2) deleteEntry(audio[0])
          while (entries.size >= MAX_ENTRIES) deleteEntry(entries.values().next().value)
          entries.set(entry.id, entry)
          if (wav) void decode(entry)
          else { expiresIn(entry, RETRY_TTL); notify(sessionId) }
        },
        list: (sessionId) => [...entries.values()].filter(entry => entry.sessionId === sessionId && entry.expires > Date.now()),
        subscribe(sessionId, subscriber) {
          if (!subscribers.has(sessionId)) subscribers.set(sessionId, new Set())
          subscribers.get(sessionId).add(subscriber)
          return () => {
            const callbacks = subscribers.get(sessionId)
            callbacks?.delete(subscriber)
            if (callbacks?.size === 0) subscribers.delete(sessionId)
          }
        },
        insert(entry, inputActions, input, manual = false) {
          if (entries.get(entry.id) !== entry || !entry.text || input?.phase !== 'plain') return false
          try {
            const current = inputActions.captureInsertion()
            let span
            if (manual) span = { ...current, start: current.end }
            else if (entry.owner === inputOwners.get(inputActions) && entry.span?.draftRev === current.draftRev) span = entry.span
            else if (entry.owner !== inputOwners.get(inputActions) && entry.stamp !== undefined
              && input.draftRev === current.draftRev && entry.stamp === draftStamp(input)) span = { ...entry.span, draftRev: current.draftRev }
            if (!span || !inputActions.insertText(entry.text, span)) return false
          } catch { return false }
          try { inputActions.persistDraft() } catch {} // The editor already accepted the edit; do not duplicate it.
          deleteEntry(entry)
          return true
        },
        retry: decode,
        dismiss: deleteEntry,
        dispose() {
          disposed = true
          for (const take of takes) release(take)
          for (const entry of entries.values()) {
            clearTimeout(entry.timer)
            entry.request?.abort()
            entry.wav = undefined
          }
          entries.clear(); subscribers.clear()
        },
      }
    }

    /** Observe the rc.2 stock activity only within the card that owns this slot. */
    function watchComposer({ card, sessionId, inputActions, latest, recovery, flush, conversationT, onPhase }) {
      const occurrence = card.closest('[data-conversation-session]')
      if (!occurrence || occurrence.getAttribute('data-conversation-session') !== sessionId) return () => {}
      const embedded = occurrence.getAttribute('data-conversation-variant') === 'embedded'
      const ownsCard = () => card.isConnected && card.closest('[data-conversation-session]') === occurrence
        && occurrence.getAttribute('data-conversation-session') === sessionId
      const offstage = () => !embedded && latest.current.panel != null
      const row = () => card.querySelector(VOICE_ROW)
      const phaseOf = () => row()?.getAttribute('data-voice-activity') ?? 'idle'
      const buttons = () => [...(row()?.querySelectorAll(ROUND_BUTTON) ?? [])]
      const sendButton = () => {
        const localized = conversationT?.('input.send')
        return [...card.querySelectorAll('button[class*="primary"][aria-label]')].find(button => {
          const label = button.getAttribute('aria-label') ?? ''
          return localized && localized !== 'input.send' ? localized === label : SEND_LABEL.test(label)
        })
      }
      let take = null
      let phase = 'idle'
      let sendIntent
      let enabled
      let ambientCancel = false
      let mounted = true
      const release = () => {
        if (take) recovery.release(take)
        take = null
        sendIntent = undefined
        ambientCancel = false
      }
      const emptyDraft = () => latest.current.input?.draft === '' && latest.current.input?.attachmentIds?.length === 0
      const restoreSend = (nativeBecameEnabled = false) => {
        if (!enabled) return
        if (!nativeBecameEnabled && ownsCard() && sendButton() === enabled) enabled.disabled = true
        enabled = undefined
      }
      const sync = () => {
        if (!mounted || !ownsCard()) return
        const next = phaseOf()
        const previous = phase
        phase = next
        if (next !== previous) {
          onPhase(next)
          if (next === 'requesting' || (next === 'recording' && take === null)) {
            release()
            if (!offstage()) take = recovery.begin(sessionId, inputActions, latest.current.input)
          } else if (next === 'transcribing' || next === 'feedback') {
            if (take) recovery.freeze(take)
            ambientCancel = false
            if (next === 'feedback') sendIntent = undefined
          } else if (next === 'idle') {
            const expected = sendIntent
            if (ambientCancel && take && (previous === 'recording' || previous === 'requesting')) {
              const interrupted = take
              take = null
              recovery.recover(interrupted)
            }
            release()
            restoreSend(!emptyDraft())
            // Rc.2 publishes idle after accepting the transcript; conflict, empty, and failure publish feedback.
            // An exact +1 revision proves this click did not include an unrelated draft edit or clear.
            if (previous === 'transcribing' && expected !== undefined && ownsCard() && !offstage()
              && latest.current.input?.phase === 'plain' && JSON.stringify(latest.current.input.attachmentIds) === expected.attachments
              && inputActions.captureInsertion().draftRev === expected.rev + 1 && sendButton()?.disabled === false) inputActions.submit()
            flush()
          }
        }
        if (offstage()) {
          sendIntent = undefined
          restoreSend()
          // A resident composer keeps its native recorder; ask it to finish to its own draft.
          if (phase === 'recording' && buttons().length === 2) buttons()[1].click()
          return
        }
        if (phase === 'recording' && buttons().length === 2 && latest.current.input?.phase === 'plain' && emptyDraft()
          && card.querySelector('[data-composer-input][contenteditable="true"]')) {
          const send = sendButton()
          if (send !== enabled) restoreSend()
          if (send?.disabled) { enabled = send; send.disabled = false }
        } else restoreSend(!emptyDraft())
      }
      const onClick = (event) => {
        const button = event.target?.closest?.('button')
        if (!button || !ownsCard()) return
        const controls = buttons()
        // Stock row owns these exclusively: Cancel/Discard first, and Stop second while recording.
        if (button === controls[0]) { release(); return }
        const currentPhase = phaseOf()
        if (button === controls[1] && currentPhase === 'recording') {
          if (event.isTrusted === true) sendIntent = undefined
          restoreSend(!emptyDraft())
          return
        }
        if (event.isTrusted !== true || offstage() || button !== sendButton()
          || !['requesting', 'recording', 'transcribing'].includes(currentPhase)) return
        event.preventDefault()
        event.stopPropagation()
        if (currentPhase === 'requesting' || (currentPhase === 'recording' && controls.length !== 2)) return
        sendIntent ??= { rev: inputActions.captureInsertion().draftRev, attachments: JSON.stringify(latest.current.input?.attachmentIds) }
        if (currentPhase === 'recording') controls[1].click()
      }
      const escape = (event) => {
        if (event.key === 'Escape' && ownsCard() && (phaseOf() !== 'idle' || take)) release()
      }
      // Stock cancels these interruptions. Preserve the take as draft-only without swallowing global events.
      const blur = () => { if (ownsCard() && phaseOf() === 'recording') { ambientCancel = true; sendIntent = undefined } }
      const hidden = () => {
        if (document.hidden && ownsCard() && ['requesting', 'recording'].includes(phaseOf())) { ambientCancel = true; sendIntent = undefined }
      }
      const observer = new MutationObserver(sync)
      observer.observe(card, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-voice-activity'] })
      card.addEventListener('click', onClick, true)
      document.addEventListener('keydown', escape, true)
      window.addEventListener('blur', blur, true)
      document.addEventListener('visibilitychange', hidden, true)
      onPhase(phase)
      sync()
      return Object.assign(() => {
        mounted = false
        observer.disconnect()
        card.removeEventListener('click', onClick, true)
        document.removeEventListener('keydown', escape, true)
        window.removeEventListener('blur', blur, true)
        document.removeEventListener('visibilitychange', hidden, true)
        restoreSend()
        sendIntent = undefined
        const active = take
        take = null
        if (active) {
          recovery.freeze(active)
          // React may run layout-effect cleanup before the old card leaves the DOM.
          queueMicrotask(() => {
            if (!ownsCard() || offstage()) recovery.recover(active)
            else recovery.release(active) // plugin reload or non-navigation teardown
          })
        }
      }, { sync })
    }

    function RecoveryComposer({ sessionId, inputActions, useInput, usePanelInfo, recovery, conversationT }) {
      const t = localTranslator()
      const anchor = React.useRef(null)
      const connection = React.useRef(null)
      const input = useInput(inputSnapshot)
      const panel = usePanelInfo?.(activePanel)
      const latest = React.useRef({ input, panel })
      latest.current = { input, panel }
      const [, refresh] = React.useState(0)
      const [voicePhase, setVoicePhase] = React.useState('idle')
      React.useLayoutEffect(() => {
        const card = anchor.current?.closest('[data-composer-card]')
        if (!card || !inputActions || typeof sessionId !== 'string' || sessionId === '') return
        const canInsert = () => {
          const occurrence = card.closest('[data-conversation-session]')
          return card.isConnected && occurrence?.getAttribute('data-conversation-session') === sessionId
            && (latest.current.panel == null || occurrence.getAttribute('data-conversation-variant') === 'embedded')
            && !card.querySelector(VOICE_ROW)
        }
        const flush = () => {
          if (!canInsert()) return
          for (const entry of recovery.list(sessionId)) {
            if (recovery.insert(entry, inputActions, latest.current.input)) break
          }
        }
        const changed = () => { flush(); refresh(value => value + 1) }
        const unsubscribe = recovery.subscribe(sessionId, changed)
        const dispose = watchComposer({ card, sessionId, inputActions, latest, recovery, flush, conversationT, onPhase: setVoicePhase })
        connection.current = { sync: dispose.sync, flush, canInsert }
        changed()
        return () => { connection.current = null; unsubscribe(); dispose() }
      }, [sessionId, inputActions, recovery, conversationT])
      React.useLayoutEffect(() => { connection.current?.sync?.(); connection.current?.flush() }, [panel, input?.phase, input?.draftRev, input?.attachmentIds])

      const entries = recovery.list(sessionId)
      const control = (label, onClick, disabled = false) => h('button', {
        type: 'button', onClick, disabled, onMouseDown: event => event.preventDefault(),
      }, t(label))
      const status = { busy: 'recovering', provider: 'recoverProvider', queue: 'recoverQueue', timeout: 'recoverTimeout',
        failed: 'micFailed', empty: 'micEmpty', unavailable: 'recoverUnavailable' }
      return h('div', { ref: anchor, 'data-tinyasr-composer': '', style: { display: entries.length ? 'grid' : 'none' } },
        h('style', null, RECOVERY_CSS),
        entries.map(entry => h('div', { key: entry.id, className: 'tasr-recovery' },
          entry.text ? h('details', null, h('summary', null, t('recoverConflict')), h('p', null, entry.text))
            : h('span', { role: 'status' }, t(status[entry.status] ?? 'micFailed')), ' ',
          entry.text ? control('insert', () => {
            if (connection.current?.canInsert()) recovery.insert(entry, inputActions, latest.current.input, true)
          }, input?.phase !== 'plain' || voicePhase !== 'idle') : null,
          entry.wav && entry.status !== 'busy' ? control('recoverRetry', () => void recovery.retry(entry)) : null,
          control('recoverDismiss', () => recovery.dismiss(entry)))))
    }

    /** Encode collected f32 blocks into a canonical 16 kHz mono PCM16 WAV. */
    function encodeWav(chunks, sampleRate) {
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

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const recovery = createDraftRecovery()
        let conversationT
        try { ctx.locale?.register(NS, { ru, en }); conversationT = ctx.locale?.bind?.('conversation') } catch {}
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config', key: 'dsh-tinyasr', locale: NS,
        }, Card))
        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay', id: 'tinyasr-recovery', locale: NS,
        }, props => RecoveryComposer({ ...props, recovery, conversationT })))
        if (typeof document !== 'undefined' && typeof ctx.effect === 'function') {
          ctx.effect(() => {
            const pageHide = (event) => { if (!event.persisted) recovery.dispose() }
            window.addEventListener('pagehide', pageHide)
            return () => { window.removeEventListener('pagehide', pageHide); recovery.dispose() }
          }, 'tinyasr: draft recovery')
        }
        hello('applied')
      },
    }
  },
})
