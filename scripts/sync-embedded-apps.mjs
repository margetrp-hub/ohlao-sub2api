#!/usr/bin/env node
/**
 * Read-only upstream sync helper: refreshes bundled Studio source from a local
 * image-agent-studio checkout and refreshes Haolema runtime assets from a local
 * sub2api-horse-arena checkout, excluding upstream private/prototype snapshots.
 *
 * Usage:
 *   node scripts/sync-embedded-apps.mjs --studio ../image-sub2api-studio --haolema ../sub2api-horse-arena
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

function argValue(flag) {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 && idx + 1 < process.argv.length ? path.resolve(process.argv[idx + 1]) : ''
}

function syncStudio(srcDir) {
  if (!existsSync(path.join(srcDir, 'studio.html'))) {
    throw new Error(`Invalid Studio source directory: ${srcDir}`)
  }
  const targetDir = path.join(rootDir, 'apps', 'studio')
  const filesRaw = execFileSync(
    'git',
    [
      '-C',
      srcDir,
      'ls-files',
      'src',
      'public',
      'packages',
      'scripts/build-studio.mjs',
      'scripts/lib',
      'index.html',
      'studio.html',
      'login.html',
      'package.json',
      'package-lock.json',
      'vite.config.js',
      'jsconfig.json',
      'LICENSE',
      'README.md',
      'README.zh-CN.md',
    ],
    { encoding: 'utf8' },
  )
  const excludedFiles = new Set([
    // Standalone admin entry (admin.html) is not shipped inside embedded Sub2API Studio.
    'src/studioAdmin.jsx',
    'src/styles/studio.admin.css',
  ])
  for (const rel of filesRaw.split(/\r?\n/).filter(Boolean)) {
    if (excludedFiles.has(rel)) continue
    const dest = path.join(targetDir, rel)
    mkdirSync(path.dirname(dest), { recursive: true })
    copyFileSync(path.join(srcDir, rel), dest)
  }
  console.log(`[sync] Refreshed Studio frontend sources from ${srcDir} (server-go patches preserved separately).`)
}

function syncHaolemaAssets(srcDir) {
  const assetsSrc = path.join(srcDir, 'public', 'assets', 'bunker-aaa')
  if (!existsSync(assetsSrc)) {
    throw new Error(`Invalid Haolema source directory (missing public/assets/bunker-aaa): ${srcDir}`)
  }
  const assetsDst = path.join(rootDir, 'apps', 'haolema', 'public', 'assets', 'bunker-aaa')
  mkdirSync(path.dirname(assetsDst), { recursive: true })
  cpSync(assetsSrc, assetsDst, { recursive: true })
  console.log(`[sync] Refreshed Haolema bunker assets from ${srcDir}.`)
}

const studioSrc = argValue('--studio')
const haolemaSrc = argValue('--haolema')
if (!studioSrc && !haolemaSrc) {
  console.error('Provide --studio <path> and/or --haolema <path>.')
  process.exit(1)
}
if (studioSrc) syncStudio(studioSrc)
if (haolemaSrc) syncHaolemaAssets(haolemaSrc)
