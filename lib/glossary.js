/** Editable «как услышано → как надо» glossary shared by the provider and the settings API. */
import { AtomicState } from './atomic-state.js'

export class Glossary {
  #state

  constructor(path) {
    this.#state = new AtomicState(path, (parsed) => {
      if (parsed === null || typeof parsed !== 'object') throw new Error('not a glossary')
      const pairs = Array.isArray(parsed) ? parsed.map(item => [item?.from, item?.to]) : Object.entries(parsed)
      return Object.fromEntries(pairs.filter(([from, to]) =>
        typeof from === 'string' && from.trim() !== '' && typeof to === 'string'))
    })
  }

  /** Current pairs, including external edits. */
  current() {
    return this.#state.read()
  }

  /** Add or replace one pair. */
  async add(from, to) {
    const text = from.trim()
    const replacement = to.trim()
    if (text === '' || replacement === '') throw new Error('both sides are required')
    return this.#state.update(current => ({ ...current, [text]: replacement }))
  }

  /** Remove one pair by its recognized spelling. */
  remove(from) {
    return this.#state.update(current => {
      delete current[from]
      return current
    })
  }
}
