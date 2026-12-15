#!/usr/bin/env node
/**
 * Builds `docs/index.json` — a DSH plugin index (format 1) that points at this
 * repository's git source, so the plugin can be installed from Discover →
 * Add index source without an npm release.
 */
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const repository = String(manifest.repository?.url ?? '').replace(/^git\+/, '').replace(/\.git$/, '')
const commit = process.env.GITHUB_SHA
  ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()

const index = {
  format: 1,
  title: { en: 'tinyasr for DeepSeek Harness', ru: 'tinyasr для DeepSeek Harness' },
  plugins: [
    {
      name: manifest.name,
      title: 'tinyasr dictation (ru/en)',
      description: 'Offline Russian and English dictation for the DeepSeek Harness composer, powered by the local tinyasr recognizer with an optional model cleanup pass. Other CIS languages can be added later.',
      icon: 'icon.png',
      author: manifest.author,
      homepage: `${repository}#readme`,
      repository: { url: repository },
      versions: [
        {
          version: manifest.version,
          publishTimestamp: Math.floor(Date.now() / 1000),
          engines: { dsh: manifest.engines.dsh },
          source: { type: 'git', url: repository, commit },
        },
      ],
    },
  ],
}

await mkdir(join(root, 'docs'), { recursive: true })
await writeFile(join(root, 'docs', 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
await copyFile(join(root, 'icon.png'), join(root, 'docs', 'icon.png'))
console.log(`docs/index.json: ${manifest.name}@${manifest.version} at ${commit.slice(0, 7)}`)
