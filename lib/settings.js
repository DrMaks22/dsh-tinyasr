/** Small persisted settings file for the tinyasr provider, reloaded when it changes. */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export class SettingsStore {
  constructor(path) {
    this.path = path
    this.value = {}
    this.at = -1
  }

  /** Read the current settings, reusing the cache until the file changes. */
  async get() {
    try {
      const info = await stat(this.path)
      if (info.mtimeMs !== this.at) {
        const text = await readFile(this.path, 'utf8')
        try {
          const parsed = JSON.parse(text)
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
          this.value = parsed
          this.corrupt = false
        } catch {
          this.corrupt = true
        }
        this.at = info.mtimeMs
      }
    } catch {
      this.value = {}
      this.at = -1
    }
    return this.value
  }

  /** Merge a patch into the file atomically and read the result back. */
  async update(patch) {
    const current = await this.get()
    const next = { ...current, ...patch }
    await mkdir(dirname(this.path), { recursive: true })
    if (this.corrupt === true) {
      try { await rename(this.path, `${this.path}.corrupt-${Date.now()}`) } catch {}
      this.corrupt = false
    }
    const temporary = `${this.path}.${process.pid}.tmp`
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`)
    await rename(temporary, this.path)
    this.at = -1
    return await this.get()
  }
}
