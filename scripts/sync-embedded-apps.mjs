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
  const assetsSrc = path.join(srcDir, 'public', 'assets')
  if (!existsSync(assetsSrc)) {
    throw new Error(`Invalid Haolema source directory: ${srcDir}`)
  }
  const assetsDst = path.join(rootDir, 'apps', 'haolema', 'public', 'assets')
  mkdirSync(path.join(assetsDst, 'frame-animation', 'environment'), { recursive: true })
  mkdirSync(path.join(assetsDst, 'screen-real-v4'), { recursive: true })
  mkdirSync(path.join(assetsDst, 'station-master-v3'), { recursive: true })

  for (const f of ['lottery-capsule-machine.png', 'lottery-capsule-open-v1.png']) {
    copyFileSync(path.join(assetsSrc, f), path.join(assetsDst, f))
  }
  cpSync(
    path.join(assetsSrc, 'frame-animation', 'environment'),
    path.join(assetsDst, 'frame-animation', 'environment'),
    { recursive: true },
  )
  const screens = ['afk', 'api', 'card', 'dashboard', 'download', 'fishing', 'moba', 'rank', 'shooter', 'video']
  for (const s of screens) {
    copyFileSync(
      path.join(assetsSrc, 'screen-real-v4', `${s}.webp`),
      path.join(assetsDst, 'screen-real-v4', `${s}.webp`),
    )
  }
  for (const f of [
    'manifest.json',
    'netbar-background-empty.png',
    'workstation-frame.png',
    'screen-hole-mask.png',
    'cow-boss-strip.png',
    'horse-gaming-strip.png',
    'horse-sleeping-strip.png',
    'horse-working-strip.png',
  ]) {
    copyFileSync(path.join(assetsSrc, 'station-master-v3', f), path.join(assetsDst, 'station-master-v3', f))
  }
  rmSync(path.join(assetsDst, 'station-prototype'), { recursive: true, force: true })
  console.log(`[sync] Refreshed streamlined Haolema runtime assets from ${srcDir}.`)
}

const studioSrc = argValue('--studio')
const haolemaSrc = argValue('--haolema')
if (!studioSrc && !haolemaSrc) {
  console.error('Provide --studio <path> and/or --haolema <path>.')
  process.exit(1)
}
if (studioSrc) syncStudio(studioSrc)
if (haolemaSrc) syncHaolemaAssets(haolemaSrc)
