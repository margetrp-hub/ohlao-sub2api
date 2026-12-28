#!/usr/bin/env node
/**
 * i18n single-source-of-truth sync (plan §3.3).
 *
 * Source of truth (transition period): ../frontend/src/i18n/locales/{zh,en}/**
 * (common / user / admin-extra tiers + per-domain modules).
 * This script copies that tree READ-ONLY into src/i18n/locales-synced/ and
 * records a sha256 manifest. React code must never hand-edit the copy, and
 * wording changes go through the Vue source + an independent PR.
 *
 * Usage:
 *   node scripts/sync-i18n.mjs           copy + write manifest
 *   node scripts/sync-i18n.mjs --check   verify copy matches source (CI gate);
 *                                        exits 1 on any drift/missing file
 *
 * When ../frontend is absent (standalone checkout / local preview), the script
 * reports the blocker and exits 0 for copy mode (runtime falls back to the
 * generated batch-1 snapshot in src/i18n/messages.generated.ts), but --check
 * exits 1 so CI in-repo can never silently skip the gate.
 */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, '..', 'frontend', 'src', 'i18n', 'locales')
const destDir = join(root, 'src', 'i18n', 'locales-synced')
const manifestPath = join(destDir, '.sync-manifest.json')
const checkOnly = process.argv.includes('--check')

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')

if (!existsSync(srcDir)) {
  console.warn(`[sync-i18n] source not found: ${srcDir}`)
  console.warn('[sync-i18n] standalone mode: runtime uses src/i18n/messages.generated.ts snapshot.')
  process.exit(checkOnly ? 1 : 0)
}

const files = walk(srcDir).filter((p) => /\.(ts|json)$/.test(p))
const manifest = Object.fromEntries(files.map((p) => [relative(srcDir, p), sha(p)]))

if (checkOnly) {
  let drift = 0
  if (!existsSync(manifestPath)) {
    console.error('[sync-i18n] --check: no synced copy present; run `npm run sync:i18n` first.')
    process.exit(1)
  }
  const recorded = JSON.parse(readFileSync(manifestPath, 'utf8')).files ?? {}
  for (const [rel, hash] of Object.entries(manifest)) {
    const dest = join(destDir, rel)
    if (!existsSync(dest) || sha(dest) !== hash || recorded[rel] !== hash) {
      console.error(`[sync-i18n] drift: ${rel}`)
      drift++
    }
  }
  for (const rel of Object.keys(recorded)) {
    if (!(rel in manifest)) {
      console.error(`[sync-i18n] stale file in copy (removed upstream): ${rel}`)
      drift++
    }
  }
  if (drift) {
    console.error(`[sync-i18n] --check FAILED: ${drift} file(s) differ. Re-run sync; never hand-edit the copy.`)
    process.exit(1)
  }
  console.log(`[sync-i18n] --check OK: ${files.length} locale files identical to ../frontend source.`)
  process.exit(0)
}

rmSync(destDir, { recursive: true, force: true })
mkdirSync(destDir, { recursive: true })
cpSync(srcDir, destDir, { recursive: true })
writeFileSync(manifestPath, JSON.stringify({ source: '../frontend/src/i18n/locales', files: manifest }, null, 2) + '\n')
console.log(`[sync-i18n] copied ${files.length} locale files -> src/i18n/locales-synced/ (read-only; do not edit).`)
