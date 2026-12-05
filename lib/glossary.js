/** Editable «как услышано → как надо» glossary shared by the provider and the settings API. */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export class Glossary {
  constructor(path) {
    this.path = path
    this.value = {}
    this.at = -1
  }

  /** Current pairs, reloaded when the file changes. */
  async current() {
    try {
      const info = await stat(this.path)
      if (info.mtimeMs !== this.at) {
        const text = await readFile(this.path, 'utf8')
        let parsed
        try { parsed = JSON.parse(text) } catch {
          // Keep the last good pairs and remember the file is broken: the next write
          // moves the broken file aside instead of silently overwriting it.
          this.corrupt = true
          this.at = info.mtimeMs
          return this.value
        }
        const pairs = Array.isArray(parsed) ? parsed.map(item => [item?.from, item?.to]) : Object.entries(parsed)
        this.value = Object.fromEntries(pairs.filter(([from, to]) =>
          typeof from === 'string' && from.trim() !== '' && typeof to === 'string'))
        this.at = info.mtimeMs
        this.corrupt = false
      }
    } catch {
      this.value = {}
      this.at = -1
    }
    return this.value
  }

  /** Add or replace one pair. */
  async add(from, to) {
    const text = from.trim()
    if (text === '' || to.trim() === '') throw new Error('both sides are required')
    return await this.write({ ...await this.current(), [text]: to.trim() })
  }

  /** Remove one pair by its recognized spelling. */
  async remove(from) {
    const next = { ...await this.current() }
    delete next[from]
    return await this.write(next)
  }

  async write(next) {
    await mkdir(dirname(this.path), { recursive: true })
    if (this.corrupt === true) {
      try { await rename(this.path, `${this.path}.corrupt-${Date.now()}`) } catch {}
      this.corrupt = false
    }
    const temporary = `${this.path}.${process.pid}.tmp`
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`)
    await rename(temporary, this.path)
    this.at = -1
    return await this.current()
  }
}
