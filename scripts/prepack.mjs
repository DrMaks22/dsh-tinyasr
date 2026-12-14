#!/usr/bin/env node
/** Never rewrite the linked bundle in the npm lifecycle. */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const [patch, example] = await Promise.all(['cordis.patch.yml', 'cordis.patch.example.yml']
  .map(name => readFile(join(root, name), 'utf8')))

if (patch !== example || /(?:\/Users\/|\/home\/|[a-z]:[\\/]Users[\\/])/i.test(patch)) {
  console.error('Refusing to pack a machine-specific patch. Use npm run pack:release from a linked checkout.')
  process.exitCode = 1
}
