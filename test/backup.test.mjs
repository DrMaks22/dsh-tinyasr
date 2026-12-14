import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupState } from '../lib/backup.js'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-backup-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return { dir, source: join(dir, 'settings.json'), target: join(dir, 'backups') }
}

test('copies preserve source bytes but not permissive source or backup directory modes', async (t) => {
  const { dir, source, target } = await fixture(t)
  const state = '{"polish":true}\n'
  await writeFile(source, state)
  await chmod(source, 0o644)
  await mkdir(target, { mode: 0o755 })
  const first = await backupState([source, join(dir, 'missing.json')], target, 2)
  assert.equal(first.length, 1)
  assert.match(first[0], /^settings\.json\..*\.bak$/)
  const copy = join(target, first[0])
  assert.equal(await readFile(copy, 'utf8'), state)
  if (process.platform !== 'win32') {
    assert.equal((await stat(copy)).mode & 0o777, 0o600)
    assert.equal((await stat(target)).mode & 0o777, 0o700)
    assert.equal((await stat(source)).mode & 0o777, 0o644)
  }
})

test('simultaneous backups at the same millisecond all get separate names', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  const { source, target } = await fixture(t)
  await writeFile(source, 'settings')
  const copies = (await Promise.all(Array.from({ length: 4 }, () => backupState([source], target)))).flat()
  assert.equal(copies.length, 4)
  assert.equal(new Set(copies).size, 4)
  assert.deepEqual((await readdir(target)).sort(), copies.sort())
})

test('retention keeps the latest contents per source, even for matching basenames', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 2, 3, 4, 5) })
  const { dir, source, target } = await fixture(t)
  const otherDir = join(dir, 'other')
  const other = join(otherDir, 'settings.json')
  await mkdir(otherDir)
  await mkdir(target)
  await writeFile(join(target, 'settings.json.manual.bak'), 'keep me')
  for (const version of [1, 2, 3]) {
    await writeFile(source, `settings ${version}`)
    await writeFile(other, `other ${version}`)
    assert.equal((await backupState([source, other], target, 2)).length, 2)
  }
  const contents = await Promise.all((await readdir(target)).map(name => readFile(join(target, name), 'utf8')))
  assert.deepEqual(contents.sort(), ['keep me', 'other 2', 'other 3', 'settings 2', 'settings 3'])
})
