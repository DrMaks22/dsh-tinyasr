/**
 * Timestamped backups of the small state files a plugin profile accumulates:
 * the tinyasr settings and glossary, and the mobile plugin's voice settings.
 * A plugin update replaces the package directory, and a profile reset wipes
 * `~/.dsh`; both would take those files with them, so each start keeps a copy in
 * the plugin's data directory (which lives outside the package and the profile).
 */
import { copyFile, mkdir, readdir, stat, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')

/**
 * Copy each source file into `dir` under a timestamped name and keep the newest
 * `keep` copies per file.
 * @param sources - absolute paths that may or may not exist.
 * @param dir - backup directory.
 * @param keep - how many historical copies of each file to retain.
 * @returns the names written.
 */
export async function backupState(sources, dir, keep = 5) {
  await mkdir(dir, { recursive: true })
  const written = []
  for (const source of sources) {
    if (typeof source !== 'string' || source === '') continue
    try {
      const info = await stat(source)
      if (!info.isFile()) continue
    } catch {
      continue
    }
    const name = basename(source)
    const target = join(dir, `${name}.${stamp()}.bak`)
    try {
      await copyFile(source, target)
      written.push(basename(target))
    } catch {
      continue
    }
    const prefix = `${name}.`
    const history = (await readdir(dir))
      .filter(entry => entry.startsWith(prefix) && entry.endsWith('.bak'))
      .sort()
    for (const stale of history.slice(0, Math.max(0, history.length - keep))) {
      try { await unlink(join(dir, stale)) } catch {}
    }
  }
  return written
}
