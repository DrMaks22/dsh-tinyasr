import { test } from 'node:test'
import assert from 'node:assert/strict'

/**
 * Reproduces the Client runtime's service allowlist: a plugin may read only the
 * services it declares in `inject`. Proves that the client half touches nothing
 * else, and that a missing locale declaration degrades instead of parking apply.
 */
const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: value => [value, () => {}],
  useEffect: () => {},
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
  Fragment: 'Fragment',
}

function guardedContext(declared) {
  const allowed = new Set(declared)
  const slots = {
    inject: (_name, callback) => { callback(); return () => {} },
    register: () => () => {},
  }
  const services = { slots, locale: { register: () => () => {} } }
  return new Proxy({}, {
    get(_target, property) {
      if (typeof property === 'symbol') return undefined
      if (!allowed.has(property)) throw new Error(`service "${String(property)}" is not declared by your plugin`)
      return services[property]
    },
  })
}

test('client half stays inside its declared services and degrades without locale', async () => {
  const beacons = []
  let loaded
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  globalThis.window = { __ModuleLoader__: { load: ({ factory }) => { loaded = factory((name) => {
    if (name === 'react') return fakeReact
    throw new Error(`unexpected import ${name}`)
  }) } } }
  globalThis.fetch = async (url, options) => {
    beacons.push({ url, ...options })
    return { ok: true, status: 204, json: async () => ({}) }
  }
  try {
    await import('../client.js')
    assert.equal(typeof loaded.apply, 'function')

    const registrations = []
    const full = guardedContext(['slots', 'locale'])
    full.slots.register = options => { registrations.push(options); return () => {} }
    loaded.apply(full)
    assert.deepEqual(registrations.map(option => [option.name, option.id ?? option.key]), [
      ['settings.section', 'tinyasr-voice-input'],
      ['settings.section.icon', 'tinyasr-voice-input'],
      ['plugins.row.config', 'dsh-tinyasr#tinyasr-speech-to-text'],
      ['conversation.input.overlay', 'tinyasr-recovery'],
    ])
    assert.equal(registrations[0].label(), 'Голосовой ввод')
    assert.ok(beacons.some(beacon => beacon.url === '/api/tinyasr/client-hello' && beacon.method === 'POST'
      && beacon.body === '{"phase":"applied"}'), 'apply reported only its lifecycle phase')

    const narrowRegistrations = []
    const narrow = guardedContext(['slots'])
    narrow.slots.register = options => { narrowRegistrations.push(options.name); return () => {} }
    loaded.apply(narrow)
    assert.deepEqual(narrowRegistrations, registrations.map(option => option.name), 'degrades when locale is undeclared')
  } finally {
    globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  }
})
