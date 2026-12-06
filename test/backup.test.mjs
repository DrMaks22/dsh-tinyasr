import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupState } from '../lib/backup.js'

test('state files are copied with a timestamp and old copies are pruned', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-backup-'))
  const source = join(dir, 'settings.json')
  await writeFile(source, '{"polish":true}\n')
  const target = join(dir, 'backups')
  const first = await backupState([source, join(dir, 'missing.json')], target, 2)
  assert.equal(first.length, 1)
  assert.match(first[0], /^settings\.json\..*\.bak$/)
  // A second run keeps both copies, a third prunes to the newest two.
  await backupState([source], target, 2)
  await backupState([source], target, 2)
  const files = (await readdir(target)).filter(name => name.startsWith('settings.json.'))
  assert.equal(files.length, 2)
})
