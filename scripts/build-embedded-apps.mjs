#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const studioDir = path.join(rootDir, 'apps', 'studio')
const haolemaDir = path.join(rootDir, 'apps', 'haolema')
const backendDistDir = path.join(rootDir, 'backend', 'internal', 'web', 'dist')
const skipInstall = process.argv.includes('--skip-install')

function run(cmd, args, cwd, envExtra = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...envExtra },
  })
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')} in ${cwd}`)
  }
}

function main() {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const isoTmp = mkdtempSync(path.join(rootDir, '.tmp-embed-build-'))
  try {
    // 1. Build pure-Go embedded Studio frontend (always without admin.html)
    if (!skipInstall && !existsSync(path.join(studioDir, 'node_modules'))) {
      run(npmCmd, ['ci'], studioDir, { TEMP: isoTmp, TMP: isoTmp })
    }
    run(npmCmd, ['run', 'build:studio'], studioDir, { TEMP: isoTmp, TMP: isoTmp })

    const studioDist = path.join(studioDir, 'dist')
    if (!existsSync(path.join(studioDist, 'studio.html'))) {
      throw new Error('Studio build output missing studio.html')
    }
    if (existsSync(path.join(studioDist, 'admin.html'))) {
      throw new Error('Studio embedded build must NOT emit admin.html')
    }

    // 2. Build Haolema SPA
    if (!skipInstall && !existsSync(path.join(haolemaDir, 'node_modules'))) {
      run(npmCmd, ['ci'], haolemaDir, { TEMP: isoTmp, TMP: isoTmp })
    }
    run(npmCmd, ['run', 'build'], haolemaDir, { TEMP: isoTmp, TMP: isoTmp })

    const haolemaDist = path.join(haolemaDir, 'dist')
    if (!existsSync(path.join(haolemaDist, 'index.html'))) {
      throw new Error('Haolema build output missing index.html')
    }

    // 3. Copy only into backend/internal/web/dist/{studio,game} without wiping main frontend files
    const targetStudio = path.join(backendDistDir, 'studio')
    const targetGame = path.join(backendDistDir, 'game')
    mkdirSync(backendDistDir, { recursive: true })
    rmSync(targetStudio, { recursive: true, force: true })
    rmSync(targetGame, { recursive: true, force: true })
    cpSync(studioDist, targetStudio, { recursive: true })
    cpSync(haolemaDist, targetGame, { recursive: true })

    console.log('[embedded-apps] Synced dist/studio and dist/game into backend/internal/web/dist/')
  } finally {
    rmSync(isoTmp, { recursive: true, force: true })
  }
}

main()
