import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const example = 'model: /opt/tinyasr/model.tzf.gz\n'
const local = 'model: /Users/private/dev/model.tzf.gz\n'

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-pack-test-'))
  t.after(async () => { await rm(dir, { recursive: true, force: true }) })
  await mkdir(join(dir, 'scripts'))
  await copyFile(join(root, 'scripts', 'prepack.mjs'), join(dir, 'scripts', 'prepack.mjs'))
  await writeFile(join(dir, 'cordis.patch.example.yml'), example)
  await writeFile(join(dir, 'cordis.patch.yml'), local)
  return dir
}

test('ordinary packaging rejects a local patch without modifying it', async (t) => {
  const dir = await fixture(t)
  const run = spawnSync(process.execPath, ['scripts/prepack.mjs'], { cwd: dir, encoding: 'utf8', timeout: 5000 })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /pack:release/)
  assert.equal(await readFile(join(dir, 'cordis.patch.yml'), 'utf8'), local)
  assert.deepEqual((await readdir(dir)).sort(), ['cordis.patch.example.yml', 'cordis.patch.yml', 'scripts'])
  await writeFile(join(dir, 'cordis.patch.yml'), example)
  const checked = spawnSync(process.execPath, ['scripts/prepack.mjs'], { cwd: dir, encoding: 'utf8', timeout: 5000 })
  assert.equal(checked.status, 0, checked.stderr)
})
