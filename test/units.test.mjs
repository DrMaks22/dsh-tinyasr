import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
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

test('a corrupt glossary file is preserved instead of overwritten', async () => {
  const path = join(await dir(), 'glossary.json')
  await writeFile(path, '{ broken json')
  const glossary = new Glossary(path)
  assert.deepEqual(await glossary.current(), {})
  await glossary.add('новый', 'new')
  assert.deepEqual(await glossary.current(), { новый: 'new' })
  const files = await readdir(join(path, '..'))
  assert.ok(files.some(name => name.startsWith('glossary.json.corrupt-')), 'broken file was kept aside')
})

test('a corrupt settings file is preserved instead of overwritten', async () => {
  const path = join(await dir(), 'settings.json')
  await writeFile(path, 'not json')
  const settings = new SettingsStore(path)
  assert.deepEqual(await settings.get(), {})
  await settings.update({ polish: false })
  assert.equal((await settings.get()).polish, false)
  const files = await readdir(join(path, '..'))
  assert.ok(files.some(name => name.startsWith('settings.json.corrupt-')), 'broken file was kept aside')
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
