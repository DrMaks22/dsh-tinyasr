/** Small persisted settings file for the tinyasr provider. */
import { AtomicState } from './atomic-state.js'

export class SettingsStore {
  #state

  constructor(path) {
    this.#state = new AtomicState(path, (parsed) => {
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
      return parsed
    })
  }

  /** Read the current settings, including external edits. */
  get() {
    return this.#state.read()
  }

  /** Merge a patch atomically and return the exact state saved by this call. */
  update(patch) {
    return this.#state.update(current => ({ ...current, ...patch }))
  }
}
