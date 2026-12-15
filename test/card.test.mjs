import { test } from 'node:test'
import assert from 'node:assert/strict'

/**
 * Renders the settings card with a tiny hook runtime. Unlike a no-op fake React,
 * this one really re-renders on setState and compares effect dependencies — it
 * catches render loops such as a fresh translator identity in an effect.
 */
function createRuntime() {
  const slots = []
  let cursor = 0
  let dirty = false
  let renders = 0

  const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))

  const React = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    Fragment: 'Fragment',
    useState(init) {
      const index = cursor++
      if (!(index in slots)) slots[index] = typeof init === 'function' ? init() : init
      return [slots[index], (value) => {
        const next = typeof value === 'function' ? value(slots[index]) : value
        if (!Object.is(next, slots[index])) { slots[index] = next; dirty = true }
      }]
    },
    useRef(init) {
      const index = cursor++
      if (!(index in slots)) slots[index] = { current: init }
      return slots[index]
    },
    useCallback(fn, deps) {
      const index = cursor++
      if (slots[index] !== undefined && sameDeps(slots[index].deps, deps)) return slots[index].fn
      slots[index] = { fn, deps }
      return fn
    },
    useMemo(fn, deps) {
      const index = cursor++
      if (slots[index] !== undefined && sameDeps(slots[index].deps, deps)) return slots[index].value
      slots[index] = { value: fn(), deps }
      return slots[index].value
    },
    useEffect(fn, deps) {
      const index = cursor++
      if (slots[index] === undefined || !sameDeps(slots[index].deps, deps)) {
        const previous = slots[index]
        slots[index] = { deps, pending: () => { previous?.cleanup?.(); return fn() } }
      }
    },
  }

  const render = (component, props) => {
    cursor = 0
    renders += 1
    const tree = component(props)
    for (const slot of slots) {
      if (slot?.pending !== undefined) {
        const run = slot.pending
        delete slot.pending
        const cleanup = run()
        slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
      }
    }
    return tree
  }

  return {
    React,
    render,
    get renders() { return renders },
    resetDirty() { dirty = false },
    get dirty() { return dirty },
  }
}

test('voice settings render before the model catalog, preserving options and saved settings', async () => {
  let loaded
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  globalThis.window = { __ModuleLoader__: { load: ({ factory }) => { loaded = factory((name) => {
    if (name === 'react') return runtime.React
    throw new Error(`unexpected import ${name}`)
  }) } } }
  const requests = []
  const state = {
    selection: { providerId: 'tinyasr-local', language: 'auto' },
    providers: [{ id: 'tinyasr-local', name: 'tinyasr', languages: ['auto', 'auto-uk', 'ru', 'en', 'uk'] }],
    settings: { polishProvider: 'legacy-provider' }, polishDefault: { provider: 'deepseek-account', model: 'deepseek-flash' },
    glossary: {}, readiness: { binary: true, serve: true, model: true, vad: true },
    client: undefined, resident: true, autoLanguages: ['ru', 'en'], strategy: 'ru-first',
  }
  let resolveModels
  const models = new Promise(resolve => { resolveModels = resolve })
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), body: options?.body })
    const payload = url === '/api/tinyasr/models' ? await models : state
    return { ok: true, status: 200, json: async () => structuredClone(payload) }
  }
  const runtime = createRuntime()
  try {
    await import('../client.js')
    const registered = []
    loaded.apply({
      slots: {
        inject: (_name, callback) => { callback(); return () => {} },
        register: (options, component) => { registered.push({ options, component }); return () => {} },
      },
      locale: { register: () => () => {} },
    })
    const card = registered.find(entry => entry.options.name === 'settings.section')
    assert.ok(card, 'settings section is registered')

    // Drive the hook runtime until it settles, but never allow endless renders.
    let tree = runtime.render(card.component, { t: key => key, config: {} })
    for (let round = 0; round < 15; round += 1) {
      runtime.resetDirty()
      await new Promise(resolve => setTimeout(resolve, 0))
      if (!runtime.dirty && round > 1) break
      tree = runtime.render(card.component, { t: key => key, config: {} })
    }
    assert.ok(runtime.renders < 25, `card settled in ${runtime.renders} renders`)
    assert.equal(tree.props['data-tinyasr-settings'], '', 'ready settings do not wait for the model response')
    const nodes = []
    const collect = (node) => {
      if (Array.isArray(node)) return node.forEach(collect)
      if (node === null || node === undefined || typeof node !== 'object') return
      nodes.push(node)
      ;(node.children ?? []).forEach(collect)
    }
    collect(tree)
    assert.ok(nodes.some(node => node.type === 'h2' && node.children.includes('Голосовой ввод')), 'settings page has a title')
    const diagnostics = nodes.find(node => node.type === 'button' && node.children.includes('Диагностика'))
    const glossary = nodes.find(node => node.type === 'button' && node.children.includes('Глоссарий терминов'))
    assert.equal(diagnostics.props['aria-expanded'], false)
    assert.equal(glossary.props['aria-expanded'], false)
    assert.ok(!nodes.some(node => node.type === 'form' || node.children?.includes('Проверить движок')), 'collapsed controls are not mounted in the native modal focus trap')
    diagnostics.props.onClick()
    glossary.props.onClick()
    nodes.length = 0
    collect(runtime.render(card.component, { t: key => key }))
    assert.ok(nodes.some(node => node.type === 'button' && node.children.includes('Проверить движок')))
    assert.ok(nodes.some(node => node.type === 'form'))
    const language = nodes.find(node => node.props?.id === 'tasr-language')
    assert.deepEqual(language.children.map(option => option.props.value), ['auto', 'auto-uk', 'ru', 'en', 'uk'])
    assert.equal(nodes.find(node => node.props?.id === 'tasr-model').props.value, 'deepseek-account||deepseek-flash', 'a stored half-pair never overrides the configured default')
    language.props.onChange({ target: { value: 'uk' } })
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(requests.filter(request => request.url === '/api/tinyasr/models').length, 1)
    assert.equal(requests.filter(request => request.url === '/api/tinyasr/state').length, 2)
    assert.deepEqual(requests.filter(request => request.url === '/api/tinyasr/settings').map(request => JSON.parse(request.body)), [{ language: 'uk' }])
    resolveModels({ models: [] })
    assert.equal(tree.type, 'section', 'card root is a section')
  } finally {
    resolveModels({ models: [] })
    globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  }
})
