import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

const client = await readFile(new URL('../client.js', import.meta.url), 'utf8')
const flush = () => new Promise(resolve => setImmediate(resolve))

function events() {
  const callbacks = new Map()
  return {
    addEventListener(type, callback) {
      if (!callbacks.has(type)) callbacks.set(type, new Set())
      callbacks.get(type).add(callback)
    },
    removeEventListener(type, callback) { callbacks.get(type)?.delete(callback) },
    trigger(type, event) { for (const callback of callbacks.get(type) ?? []) callback(event) },
  }
}

function fixture({ audio, providerId = 'tinyasr-local', language = 'uk', decode, storage = new Map() } = {}) {
  let module, component, rendering
  const scopes = new Map()
  const requests = [], processors = [], tracks = [], contexts = [], disposers = []
  const document = { ...events(), documentElement: { lang: 'en' }, hidden: false }
  const sessionStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  const window = { ...events(), sessionStorage, __ModuleLoader__: { load: ({ factory }) => { module = factory(() => React) } } }
  const hook = (initial) => rendering.hooks[rendering.cursor++] ??= { current: initial }
  const effect = (callback, deps) => {
    const state = hook(undefined)
    if (state.deps?.length === deps.length && deps.every((value, index) => Object.is(value, state.deps[index]))) return
    state.deps = deps
    rendering.effects.push(() => { state.cleanup?.(); state.cleanup = callback() })
  }
  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState(initial) {
      const state = hook(initial)
      return [state.current, value => { state.current = typeof value === 'function' ? value(state.current) : value }]
    },
    useRef: hook,
    useEffect: effect,
    useLayoutEffect: effect,
  }
  class MutationObserver {
    constructor(callback) { this.callback = callback }
    observe(card) { this.card = card; card.observer = this }
    disconnect() { if (this.card) this.card.observer = undefined }
  }
  class AudioContext {
    constructor() { this.sampleRate = 16000; this.destination = {}; contexts.push(this) }
    async resume() {}
    async close() { this.closed = true }
    createGain() { return { gain: {}, connect() {}, disconnect() {} } }
    createMediaStreamSource() { return { connect() {}, disconnect() {} } }
    createScriptProcessor() {
      const processor = { connect() {}, disconnect() {} }
      processors.push(processor)
      return processor
    }
  }
  const timers = new Map()
  let timerId = 0
  runInNewContext(client, {
    window, document, sessionStorage, AudioContext, MutationObserver, AbortController, queueMicrotask,
    setTimeout: (callback, ms) => { timers.set(++timerId, { callback, ms }); return timerId },
    clearTimeout: id => timers.delete(id),
    setInterval: () => 0, clearInterval() {}, URLSearchParams, btoa,
    navigator: { mediaDevices: { getUserMedia: async options => {
      requests.push({ media: options })
      if (audio) await audio
      const track = { stop() { this.stopped = true } }
      tracks.push(track)
      return { getTracks: () => [track] }
    } } },
    fetch: async (url, options = {}) => {
      requests.push({ url, body: options.body && JSON.parse(options.body), signal: options.signal })
      if (url.endsWith('/selection')) return { ok: true, json: async () => ({ providerId: 'tinyasr-local', selection: { providerId, language } }) }
      if (url.endsWith('/transcribe') && decode) return decode(options)
      return { ok: true, json: async () => ({ text: 'recovered speech' }) }
    },
  })
  module.apply({
    slots: {
      inject: (_name, callback) => callback(),
      register: (options, entry) => { if (options.name === 'conversation.input.overlay') component = entry },
    },
    locale: { register() {} },
    effect: callback => disposers.push(callback()),
  })

  function mount(sessionId, initial = '', persistent, variant = 'main') {
    assert.ok(component, 'the recovery entry is registered in the session composer overlay')
    const draft = persistent ?? { value: initial, rev: 0, sends: 0, persists: 0 }
    const row = { phase: 'idle', getAttribute: () => row.phase, querySelectorAll: () => [cancel, stop] }
    const button = (click = () => {}) => ({ click, disabled: false, closest: () => null, matches: () => true, style: {} })
    const cancel = button(() => composer.phase('idle'))
    const stop = button(() => composer.phase('transcribing'))
    const send = button()
    send.getAttribute = name => name === 'aria-label' ? 'Send message' : null
    send.disabled = draft.value === ''
    const editor = { getAttribute: () => 'true' }
    const occurrence = { getAttribute: key => key === 'data-conversation-variant' ? variant : sessionId }
    const card = {
      ...events(), isConnected: true,
      closest: () => occurrence,
      querySelector: selector => selector.includes('voice-activity') ? (row.phase === 'idle' ? null : row)
        : selector.includes('composer-input') ? editor : null,
      querySelectorAll: () => [send],
    }
    const marker = { closest: () => card }
    const actions = draft.actions ??= {
      captureInsertion: () => ({ start: draft.value.length, end: draft.value.length, draftRev: draft.rev }),
      insertText(text, span) {
        if (draft.rev !== span.draftRev) return false
        draft.value = `${draft.value.slice(0, span.start)}${text}${draft.value.slice(span.end)}`
        draft.rev++
        return true
      },
      persistDraft: () => { draft.persists++ },
      submit: () => { draft.sends++ },
    }
    const composer = {
      card, draft, stop, send, cancel, hooks: [], effects: [],
      render() {
        rendering = this; this.cursor = 0
        this.tree = component({
          sessionId, inputActions: actions, usePanelInfo: selector => selector({ activePanelId: this.panel ?? null }),
          useInput: selector => selector({ draft: draft.value, draftRev: draft.rev, phase: 'plain', attachmentIds: [], occurrences: [] }),
        })
        this.tree.props.ref.current = marker
        this.effects.splice(0).forEach(run => run())
      },
      phase(phase) { row.phase = phase; card.observer?.callback(); this.render() },
      click(target) {
        let prevented = false
        card.trigger('click', { target: { closest: () => target }, isTrusted: true,
          preventDefault() { prevented = true }, stopPropagation() {} })
        if (!prevented) target.click()
        return prevented
      },
      leave() { card.isConnected = false; this.hooks.forEach(state => state?.cleanup?.()); scopes.delete(sessionId) },
      edit(text) { draft.value = text; draft.rev++; send.disabled = text === ''; this.render() },
      button(label) {
        this.render()
        const find = node => {
          if (Array.isArray(node)) return node.map(find).find(Boolean)
          if (node?.type === 'button' && node.children[0] === label) return node
          return node?.children?.map(find).find(Boolean)
        }
        return find(this.tree)
      },
    }
    scopes.set(sessionId, composer)
    composer.render()
    return composer
  }

  return { mount, requests, tracks, contexts, storage, timers, document, window,
    sample(size = 1600) { for (const processor of processors) processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(size).fill(0.2) } }) },
    stop() { disposers.forEach(dispose => dispose?.()); for (const composer of scopes.values()) composer.leave() },
  }
}

test('leaving while stock is transcribing retains this take and restores only the original draft, without sending', async () => {
  const f = fixture()
  const a = f.mount('original', 'draft: ')
  a.phase('requesting')
  await flush()
  a.phase('recording')
  f.sample()
  a.phase('transcribing')
  assert.ok(f.tracks[0]?.stopped, 'the supplementary microphone stops before recognition')
  a.leave()
  const b = f.mount('different', 'untouched')
  await flush()
  assert.equal(b.draft.value, 'untouched')
  assert.equal(b.draft.sends, 0)
  const recovered = f.mount('original', '', a.draft)
  await flush()
  assert.equal(recovered.draft.value, 'draft: recovered speech')
  assert.equal(recovered.draft.sends, 0)
  const fallback = f.requests.filter(request => request.url?.endsWith('/transcribe'))
  assert.equal(fallback.length, 1)
  assert.equal(fallback[0].body.language, 'uk')
  assert.equal(fallback[0].body.providerId, 'tinyasr-local')
  f.stop()
})

test('window blur immediately before navigating does not discard the recovery take', async () => {
  const f = fixture()
  const a = f.mount('original')
  a.phase('recording')
  await flush()
  f.sample()
  f.window.trigger('blur', {})
  a.phase('idle') // The stock recorder cancels on window blur.
  a.leave()
  f.mount('different')
  await flush()
  assert.equal(f.mount('original', '', a.draft).draft.value, 'recovered speech')
  assert.equal(a.draft.sends, 0)
  f.stop()
})

test('a late microphone grant after navigation is stopped and cannot attach to the next chat', async () => {
  let grant
  const f = fixture({ audio: new Promise(resolve => { grant = resolve }) })
  const a = f.mount('original')
  a.phase('requesting')
  await flush()
  a.leave()
  const b = f.mount('different', 'untouched')
  grant()
  await flush()
  assert.equal(f.tracks.length, 1)
  assert.equal(f.tracks[0].stopped, true)
  assert.equal(f.contexts.length, 0)
  assert.equal(b.draft.value, 'untouched')
  assert.equal(f.requests.filter(request => request.url?.endsWith('/transcribe')).length, 0)
  f.stop()
})

test('Escape or explicit Cancel discards audio even if followed immediately by a different chat', async (t) => {
  for (const method of ['escape', 'cancel']) await t.test(method, async () => {
    const f = fixture()
    const a = f.mount('original', 'before')
    a.phase('recording')
    await flush()
    f.sample()
    if (method === 'escape') f.document.trigger('keydown', { key: 'Escape' })
    else a.click(a.cancel)
    a.leave()
    f.mount('different')
    await flush()
    assert.equal(f.requests.filter(request => request.url?.endsWith('/transcribe')).length, 0)
    assert.equal(f.tracks[0]?.stopped, true)
    assert.equal(a.draft.value, 'before')
    f.stop()
  })
})

test('conflicting draft is preserved; only pending text survives a tab reload for explicit insertion', async () => {
  const f = fixture()
  const a = f.mount('original', 'before ')
  a.phase('recording')
  await flush()
  f.sample()
  a.edit('typed while recording: ')
  a.leave()
  await flush()
  const saved = JSON.parse([...f.storage.values()][0])
  assert.deepEqual(Object.keys(saved[0]).sort(), ['expires', 'id', 'sessionId', 'text'])
  assert.equal(saved[0].text, 'recovered speech')
  assert.ok(saved[0].expires - Date.now() > 23 * 60 * 60_000, 'pending transcript is recoverable for up to 24 hours')
  assert.equal(a.draft.value, 'typed while recording: ')
  f.stop()

  const reopened = fixture({ storage: f.storage })
  const b = reopened.mount('different')
  assert.equal(b.button('Insert'), undefined)
  const same = reopened.mount('original', a.draft.value)
  assert.equal(same.draft.value, 'typed while recording: ')
  same.button('Insert').props.onClick()
  assert.equal(same.draft.value, 'typed while recording: recovered speech')
  assert.equal(same.draft.sends, 0)
  assert.equal(f.storage.size, 0)
  reopened.stop()
})

test('stock Stop never sends and does not re-disable Send after the user fills an empty draft', async () => {
  const f = fixture()
  const a = f.mount('original')
  a.phase('recording')
  await flush()
  f.sample()
  assert.equal(a.send.disabled, false)
  a.edit('existing draft ')
  a.click(a.stop)
  a.edit('existing draft recognized')
  a.phase('idle')
  assert.equal(a.send.disabled, false)
  assert.equal(a.draft.sends, 0)
  assert.equal(f.requests.filter(request => request.url?.endsWith('/transcribe')).length, 0)
  f.stop()
})

test('only the exact trusted Send action submits, once, after the stock insertion into that origin', async (t) => {
  for (const result of ['success', 'failed', 'additional-edit', 'navigation', 'not-send']) await t.test(result, async () => {
    const f = fixture()
    const a = f.mount('original', 'draft ')
    a.phase('recording')
    await flush()
    f.sample()
    if (result === 'not-send') a.send.getAttribute = () => 'Stop generating'
    assert.equal(a.click(a.send), result !== 'not-send')
    if (result === 'navigation') {
      a.leave()
      const b = f.mount('different', 'untouched')
      await flush()
      assert.equal(b.draft.sends, 0)
      assert.equal(b.draft.value, 'untouched')
    } else if (result === 'failed') {
      a.phase('feedback')
      a.phase('idle')
    } else {
      a.edit('draft recognized')
      if (result === 'additional-edit') a.edit('draft recognized changed')
      a.phase('idle')
      a.render()
    }
    assert.equal(a.draft.sends, result === 'success' ? 1 : 0)
    f.stop()
  })
})

test('a transient recovery error shows Retry, never inserts the error, and releases audio on success', async () => {
  let attempts = 0
  const f = fixture({ decode: async () => ++attempts === 1 ? {
    status: 429, ok: false, json: async () => ({ code: 'queue-full', error: 'busy' }),
  } : { ok: true, json: async () => ({ text: 'recovered after retry' }) } })
  const a = f.mount('original', 'draft ')
  a.phase('recording')
  await flush()
  f.sample()
  a.leave()
  const returned = f.mount('original', 'draft ')
  await flush()
  assert.equal(returned.draft.value, 'draft ')
  returned.button('Retry').props.onClick()
  await flush()
  assert.equal(attempts, 2)
  assert.equal(returned.draft.value, 'draft recovered after retry')
  assert.equal(returned.button('Retry'), undefined)
  f.stop()
})

test('another selected provider disables the tinyasr tap without starting a second microphone', async () => {
  const f = fixture({ providerId: 'some-other-provider' })
  const a = f.mount('original')
  a.phase('recording')
  await flush()
  a.leave()
  await flush()
  assert.ok(f.requests.some(request => request.url === '/api/tinyasr/selection'))
  assert.equal(f.requests.filter(request => request.media || request.url?.endsWith('/transcribe')).length, 0)
  assert.equal(f.storage.size, 0)
  f.stop()
})

test('global panel changes stop the mounted main composer to its own draft, but leave embedded composers alone', async () => {
  for (const variant of ['main', 'embedded']) {
    const f = fixture()
    const a = f.mount('origin', '', undefined, variant)
    a.phase('recording')
    await flush()
    f.sample()
    a.panel = 'settings'
    a.render()
    assert.equal(f.tracks[0].stopped === true, variant === 'main')
    assert.equal(a.draft.sends, 0)
    f.stop()
  }
})

test('capture truncates the fallback WAV at the exact 300-second PCM16 limit', async () => {
  const f = fixture()
  const a = f.mount('original')
  a.phase('recording')
  await flush()
  f.sample(16_000 * 300 + 2_048)
  assert.equal(f.tracks[0].stopped, true)
  a.leave()
  await flush()
  const payload = f.requests.find(request => request.url === '/api/tinyasr/transcribe').body
  const wav = Buffer.from(payload.audio, 'base64')
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(24), 16_000)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.readUInt32LE(40), 16_000 * 2 * 300)
  assert.equal(wav.length, 44 + 16_000 * 2 * 300)
  f.stop()
})

test('disposing the client aborts in-flight recovery instead of accepting its late result', async () => {
  let finish
  const f = fixture({ decode: async () => new Promise(resolve => { finish = resolve }) })
  const a = f.mount('origin')
  a.phase('recording')
  await flush()
  f.sample()
  a.leave()
  await flush()
  const pending = f.requests.find(request => request.url === '/api/tinyasr/transcribe')
  f.stop()
  assert.equal(pending.signal.aborted, true)
  finish({ ok: true, json: async () => ({ text: 'late transcript' }) })
  await flush()
  assert.equal(f.storage.size, 0)
  assert.equal(f.timers.size, 0)
})
