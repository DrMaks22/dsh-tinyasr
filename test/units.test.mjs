import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rmdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyFixes, polishDeadline } from '../index.js'
import { Glossary } from '../lib/glossary.js'
import { SettingsStore } from '../lib/settings.js'

const dir = () => mkdtemp(join(tmpdir(), 'tinyasr-unit-'))

test('cleanup deadline grows with the transcript and is capped', () => {
  assert.equal(polishDeadline(6000, 0), 6000)
  assert.equal(polishDeadline(6000, 200), 6000)
  assert.equal(polishDeadline(6000, 369), 7352)
  assert.equal(polishDeadline(6000, 2000), 20400)
  assert.equal(polishDeadline(6000, 100000), 30000)
})

test('glossary replacements are literal and case-insensitive, longest first', () => {
  const fixes = { tinyasr: 'tinyasr', 'Tiny ACR': 'tinyasr', 'DeepSeq Hornis': 'DeepSeek Harness' }
  assert.equal(applyFixes('я использую Tiny ACR и deepseq hornis', fixes), 'я использую tinyasr и DeepSeek Harness')
  assert.equal(applyFixes('цена 100$ не трогается', fixes), 'цена 100$ не трогается')
  // A regex metacharacter in the key must be matched literally.
  assert.equal(applyFixes('логин a.b', { 'a.b': 'a-b' }), 'логин a-b')
})

test('glossary persists, reloads on change and removes entries', async () => {
  const path = join(await dir(), 'glossary.json')
  const glossary = new Glossary(path)
  assert.deepEqual(await glossary.current(), {})
  await glossary.add('тайной АЭСР', 'tinyasr')
  assert.deepEqual(await glossary.current(), { 'тайной АЭСР': 'tinyasr' })
  // External edit is picked up by the next read.
  await writeFile(path, JSON.stringify({ 'Тинаесыр': 'tinyasr' }))
  assert.deepEqual(await glossary.current(), { Тинаесыр: 'tinyasr' })
  await glossary.remove('Тинаесыр')
  assert.deepEqual(await glossary.current(), {})
  await assert.rejects(glossary.add('  ', 'x'), /both sides/)
})

test('concurrent glossary adds and removes preserve earlier changes in the same file', async (t) => {
  const directory = await dir()
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'glossary.json')
  await writeFile(path, JSON.stringify([{ from: 'obsolete', to: 'old' }]))
  const first = new Glossary(path)
  const second = new Glossary(path)
  const edits = await Promise.all([
    first.add('тайной АЭСР', 'tinyasr'),
    second.remove('obsolete'),
    first.add('ди эc эйч', 'DSH'),
  ])
  assert.deepEqual(edits[0], { obsolete: 'old', 'тайной АЭСР': 'tinyasr' })
  assert.deepEqual(edits[1], { 'тайной АЭСР': 'tinyasr' })
  assert.deepEqual(await new Glossary(path).current(), { 'тайной АЭСР': 'tinyasr', 'ди эc эйч': 'DSH' })
})

test('a malformed glossary preserves the last good pairs and the exact broken file', async (t) => {
  const directory = await dir()
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'glossary.json')
  const glossary = new Glossary(path)
  await glossary.add('старый', 'old')
  await writeFile(path, 'null\n') // JSON syntax is valid, but this is not a glossary.
  assert.deepEqual(await glossary.current(), { старый: 'old' })
  await glossary.add('новый', 'new')
  assert.deepEqual(await new Glossary(path).current(), { старый: 'old', новый: 'new' })
  const recoveries = (await readdir(directory)).filter(name => name.startsWith('glossary.json.corrupt-'))
  assert.equal(recoveries.length, 1)
  const copy = join(directory, recoveries[0])
  assert.equal(await readFile(copy, 'utf8'), 'null\n')
  if (process.platform !== 'win32') assert.equal((await stat(copy)).mode & 0o777, 0o600)
})

test('an invalid settings save leaves corrupt bytes intact and does not poison the queue', async (t) => {
  const directory = await dir()
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'settings.json')
  const corrupt = Buffer.from([0x7b, 0xff, 0x0a])
  await writeFile(path, corrupt)
  const settings = new SettingsStore(path)
  assert.deepEqual(await settings.get(), {})
  await assert.rejects(settings.update({ invalid: 1n }), /BigInt/)
  assert.deepEqual(await readFile(path), corrupt)
  await settings.update({ polish: false })
  assert.deepEqual(await new SettingsStore(path).get(), { polish: false })
  const recoveries = (await readdir(directory)).filter(name => name.startsWith('settings.json.corrupt-'))
  assert.equal(recoveries.length, 1)
  assert.deepEqual(await readFile(join(directory, recoveries[0])), corrupt)
})

test('an unreadable settings path is not treated as a missing file during a save', async (t) => {
  const directory = await dir()
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'settings.json')
  await mkdir(path)
  const settings = new SettingsStore(path)
  await assert.rejects(settings.update({ polish: false }))
  assert.deepEqual(await readdir(directory), ['settings.json'])
  assert.ok((await stat(path)).isDirectory())
  await rmdir(path)
  assert.deepEqual(await settings.update({ polish: true }), { polish: true })
})

test('settings merge patches and report an empty default', async () => {
  const path = join(await dir(), 'settings.json')
  const settings = new SettingsStore(path)
  assert.deepEqual(await settings.get(), {})
  await settings.update({ polish: false })
  await settings.update({ polishModel: 'deepseek-flash', polishProvider: 'deepseek-account' })
  assert.deepEqual(await settings.get(), { polish: false, polishModel: 'deepseek-flash', polishProvider: 'deepseek-account' })
  await settings.update({ polish: undefined })
  assert.equal((await settings.get()).polish, undefined)
})

test('concurrent updates to one settings file merge without losing patches', async (t) => {
  const directory = await dir()
  t.after(() => rm(directory, { recursive: true, force: true }))
  const path = join(directory, 'settings.json')
  const first = new SettingsStore(path)
  const second = new SettingsStore(path)
  const writes = await Promise.all([
    first.update({ polish: false }),
    second.update({ strategy: 'auto' }),
    first.update({ polishProvider: 'deepseek-account', polishModel: 'deepseek-flash' }),
  ])
  assert.deepEqual(writes[0], { polish: false })
  assert.deepEqual(writes[1], { polish: false, strategy: 'auto' })
  assert.deepEqual(await new SettingsStore(path).get(), {
    polish: false, strategy: 'auto', polishProvider: 'deepseek-account', polishModel: 'deepseek-flash',
  })
})
