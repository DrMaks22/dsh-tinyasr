import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ResidentWorker } from '../lib/worker.js'

const files = { model: 'unused', vad: 'unused' }
const audio = new Float32Array(16000)

async function fixture(t, reply) {
  const dir = await mkdtemp(join(tmpdir(), 'tinyasr-worker-test-'))
  t.after(async () => { await rm(dir, { recursive: true, force: true }) })
  const executable = join(dir, 'worker')
  // A small shell fixture avoids timing Node startup under the parallel suite.
  await writeFile(executable, `#!/bin/sh
while IFS=' ' read -r command id data; do
  [ "$command" = END ] || continue
  ${reply}
done
`, { mode: 0o700 })
  const worker = new ResidentWorker({ serveBinary: executable, timeoutMs: 5000, threads: 1, beam: 1 })
  t.after(() => worker.stop())
  return worker
}

test('a resident reply is accepted only for the current recording id', { skip: process.platform === 'win32' }, async (t) => {
  const worker = await fixture(t, 'printf "FINAL %s belongs to another recording\nFINAL %s current recording\n" "$((id + 1))" "$id"')
  assert.equal((await worker.transcribe(files, audio, 'ru', new AbortController().signal)).text, 'current recording')
})

test('an aborted resident job cannot fail a replacement worker', { skip: process.platform === 'win32' }, async (t) => {
  const worker = await fixture(t, 'if [ "$id" != 1 ]; then printf "FINAL %s replacement recording\n" "$id"; fi')
  const controller = new AbortController()
  const pending = worker.transcribe(files, audio, 'ru', controller.signal)
  await Promise.resolve()
  const reason = new Error('cancel this recording')
  controller.abort(reason)
  await assert.rejects(pending, (error) => error === reason)
  assert.equal((await worker.transcribe(files, audio, 'en', new AbortController().signal)).text, 'replacement recording')
})
