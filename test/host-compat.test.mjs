import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

test('modern Host registration does not replace the shared speech service methods', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-host-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const resolve = () => ({})
  const transcribe = async () => ({ text: '' })
  const disposers = []
  let registered
  const speechToText = { resolve, transcribe, register(provider) { registered = provider; return async () => {} } }
  const ctx = {
    speechToText,
    get(name) { return name === 'speechToText' ? speechToText : undefined },
    effect(effect) { disposers.push(effect()) },
  }
  apply(ctx, { binary: join(dir, 'cli'), model: join(dir, 'model'), vad: join(dir, 'vad'), dataDir: dir })
  t.after(async () => { for (const dispose of disposers.reverse()) await dispose() })
  assert.equal(registered.info.id, 'tinyasr-local')
  assert.equal(speechToText.resolve, resolve)
  assert.equal(speechToText.transcribe, transcribe)
  assert.equal(speechToText.__tinyasrBridge, undefined)
})
