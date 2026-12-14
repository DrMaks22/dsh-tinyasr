#!/usr/bin/env node
/** Build the npm archive in an owned staging directory, never editing the live patch. */
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const destination = resolve(process.argv[2] ?? process.cwd())
const npm = process.env.npm_execpath
  ? [process.execPath, process.env.npm_execpath]
  : ['npm']
const run = (args, cwd) => execFileSync(npm[0], [...npm.slice(1), ...args], { cwd, encoding: 'utf8' })
const stage = await mkdtemp(join(tmpdir(), 'dsh-tinyasr-pack-'))
try {
  const [preview] = JSON.parse(run(['pack', '--dry-run', '--ignore-scripts', '--json'], root))
  const files = new Set([...preview.files.map(({ path }) => path), 'scripts/prepack.mjs'])
  for (const name of files) {
    if (isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error('Invalid package member path')
    const target = join(stage, name)
    await mkdir(dirname(target), { recursive: true })
    const source = name === 'cordis.patch.yml' ? 'cordis.patch.example.yml' : name
    await copyFile(join(root, source), target)
  }
  const [archive] = JSON.parse(run(['pack', '--pack-destination', destination, '--json'], stage))
  console.log(join(destination, archive.filename))
} finally {
  await rm(stage, { recursive: true, force: true })
}
