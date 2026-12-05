#!/usr/bin/env node
/** npm lifecycle: restore the working cordis.patch.yml after packing. */
import { rename, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = join(root, 'cordis.patch.yml')
const backup = join(root, 'cordis.patch.yml.local')

try {
  await stat(backup)
  await rename(backup, patch)
  console.log('postpack: working cordis.patch.yml restored')
} catch {
  // Nothing to restore: packing failed before prepack, or the backup is gone.
}
