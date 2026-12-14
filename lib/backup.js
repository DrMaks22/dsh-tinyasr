/**
 * Timestamped backups of TinyASR's own settings and glossary only.
 */
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readdir, unlink } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { serializePath, writeAtomic } from './atomic-state.js'

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')
const backupSuffix = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z(?:\.([a-f0-9]{16})\.(\d{12}))?\.bak$/

async function makePrivateDir(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const folder = await open(dir, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY)
  try {
    await folder.chmod(0o700)
  } finally {
    await folder.close()
  }
}

async function readSource(source) {
  const file = await open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    if (!(await file.stat()).isFile()) return undefined
    return await file.readFile()
  } finally {
    await file.close()
  }
}

async function historyFor(dir, name, sourceId, includeLegacy) {
  const entries = await readdir(dir, { withFileTypes: true })
  const prefix = `${name}.`
  const history = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(prefix)) continue
    const match = backupSuffix.exec(entry.name.slice(prefix.length))
    if (match === null) continue
    if (match[1] === sourceId || (match[1] === undefined && includeLegacy)) {
      history.push({ name: entry.name, sequence: Number(match[2] ?? 0) })
    }
  }
  return history.sort((a, b) => a.sequence - b.sequence || a.name.localeCompare(b.name))
}

/**
 * Copy each source file into `dir` under a timestamped name and keep the newest
 * `keep` copies per file.
 * @param sources - paths of TinyASR's own state files; missing files are skipped.
 * @param dir - backup directory.
 * @param keep - how many historical copies of each file to retain.
 * @returns the names written.
 */
export function backupState(sources, dir, keep = 5) {
  const directory = resolve(dir)
  return serializePath(directory, () => backup(sources, directory, keep))
}

async function backup(sources, dir, keep) {
  if (!Number.isSafeInteger(keep) || keep < 0) throw new RangeError('keep must be a nonnegative integer')
  if (keep === 0) return []
  await makePrivateDir(dir)
  const paths = [...new Set(sources.filter(path => typeof path === 'string' && path !== '').map(path => resolve(path)))]
  const written = []
  for (const source of paths) {
    let bytes
    try {
      bytes = await readSource(source)
    } catch {
      continue
    }
    if (bytes === undefined) continue
    const name = basename(source)
    const sourceId = createHash('sha256').update(source).digest('hex').slice(0, 16)
    // The old names identify only a basename; leave them alone if that is ambiguous.
    const includeLegacy = !paths.some(path => path !== source && basename(path) === name)
    const history = () => historyFor(dir, name, sourceId, includeLegacy)
    const time = stamp()
    const previous = await history()
    // Persist the ordering in names so retention does not depend on clock resolution.
    let sequence = (previous.at(-1)?.sequence ?? 0) + 1
    for (;;) {
      const target = `${name}.${time}.${sourceId}.${String(sequence++).padStart(12, '0')}.bak`
      try {
        await writeAtomic(join(dir, target), bytes, { replace: false })
        written.push(target)
        break
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    }
    const copies = await history()
    for (const stale of copies.slice(0, Math.max(0, copies.length - keep))) {
      try { await unlink(join(dir, stale.name)) } catch {}
    }
  }
  return written
}
