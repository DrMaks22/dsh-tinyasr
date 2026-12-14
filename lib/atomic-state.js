import { randomUUID } from 'node:crypto'
import { link, mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

const pending = new Map()

/** Queue operations on the same path, including across instances in this process. */
export function serializePath(path, operation) {
  const key = resolve(path)
  const previous = pending.get(key) ?? Promise.resolve()
  const result = previous.then(operation)
  const settled = result.then(clear, clear)
  pending.set(key, settled)
  return result

  function clear() {
    if (pending.get(key) === settled) pending.delete(key)
  }
}

/** Publish a complete, private file atomically; optionally refuse to replace an existing name. */
export async function writeAtomic(path, bytes, { replace = true } = {}) {
  const temporary = join(dirname(path), `.tinyasr-${randomUUID()}.tmp`)
  const file = await open(temporary, 'wx', 0o600)
  try {
    try {
      await file.writeFile(bytes)
      await file.sync()
    } finally {
      await file.close()
    }
    if (replace) await rename(temporary, path)
    else await link(temporary, path)
  } finally {
    await unlink(temporary).catch(() => {})
  }
}

/** Small JSON object store, with an optional decoder for legacy formats. */
export class AtomicState {
  #path
  #decode
  #lastGood = {}

  constructor(path, decode) {
    this.#path = resolve(path)
    this.#decode = decode
  }

  async #load() {
    let bytes
    try {
      bytes = await readFile(this.#path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      this.#lastGood = {}
      return { value: this.#lastGood }
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      this.#lastGood = this.#decode(JSON.parse(text))
      return { value: this.#lastGood }
    } catch {
      return { value: this.#lastGood, corrupt: bytes }
    }
  }

  read() {
    return serializePath(this.#path, async () => structuredClone((await this.#load()).value))
  }

  update(change) {
    return serializePath(this.#path, async () => {
      const { value, corrupt } = await this.#load()
      const text = JSON.stringify(change(structuredClone(value)), null, 2)
      const next = this.#decode(JSON.parse(text))
      await mkdir(dirname(this.#path), { recursive: true, mode: 0o700 })
      if (corrupt !== undefined) {
        // Do not move or replace the original until its exact old bytes are recoverable.
        await writeAtomic(`${this.#path}.corrupt-${randomUUID()}`, corrupt, { replace: false })
      }
      await writeAtomic(this.#path, `${text}\n`)
      this.#lastGood = next
      return structuredClone(next)
    })
  }
}
