#!/usr/bin/env node
/**
 * npm lifecycle: replace machine-specific absolute paths in cordis.patch.yml
 * before packing, so the published tarball never contains the author's home
 * directory. `postpack` puts the working copy back.
 *
 * The backup is a sibling file (`cordis.patch.yml.local`). If packing is
 * interrupted, the next `npm pack` restores the backup before rewriting, so the
 * working file is never lost.
 */
import { copyFile, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = join(root, 'cordis.patch.yml')
const backup = join(root, 'cordis.patch.yml.local')
const example = join(root, 'cordis.patch.example.yml')

const exists = async (path) => { try { await stat(path); return true } catch { return false } }

if (await exists(backup)) await rename(backup, patch)
await copyFile(patch, backup)
await writeFile(patch, await readFile(example, 'utf8'))
console.log('prepack: cordis.patch.yml replaced with cordis.patch.example.yml (backup kept)')
