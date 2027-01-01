#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_MAX_ADDED_LINES = 25

export const GUARDED_UPSTREAM_HOTSPOTS = {
  'backend/internal/handler/openai_gateway_handler.go': 'backend/internal/handler/openai_gateway_ohlao.go',
  'backend/internal/handler/gateway_handler.go': 'backend/internal/handler/gateway_handler_ohlao.go',
  'backend/internal/service/openai_account_scheduler.go': 'backend/internal/service/openai_account_scheduler_ohlao.go',
  'backend/internal/service/openai_gateway_scheduling.go': 'backend/internal/service/openai_gateway_scheduling_ohlao.go',
  'backend/internal/service/openai_ws_forwarder_support.go': 'backend/internal/service/openai_ws_forwarder_ohlao.go',
}

/**
 * Parse `git diff --numstat` output and flag guarded upstream hotspot files
 * whose added lines exceed maxAddedLines.
 * @param {string} numstatText
 * @param {number} maxAddedLines
 */
export function evaluateHotspotNumstat(numstatText, maxAddedLines = DEFAULT_MAX_ADDED_LINES) {
  const violations = []
  for (const rawLine of String(numstatText || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const parts = line.split('\t')
    if (parts.length < 3) continue
    const added = parts[0] === '-' ? 0 : Number(parts[0])
    const deleted = parts[1] === '-' ? 0 : Number(parts[1])
    const filePath = parts[parts.length - 1].replace(/\\/g, '/')
    const companion = GUARDED_UPSTREAM_HOTSPOTS[filePath]
    if (!companion) continue
    if (Number.isFinite(added) && added > maxAddedLines) {
      violations.push({ filePath, added, deleted, companion })
    }
  }
  return violations
}

function runGit(args, options = {}) {
  const { allowFailure = false, cwd = process.cwd() } = options
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  } catch (err) {
    if (allowFailure) return null
    const stderr = err.stderr ? String(err.stderr).trim() : ''
    throw new Error(`git ${args.join(' ')} failed: ${stderr || err.message}`)
  }
}

function isHeadMergeCommit(cwd) {
  const line = runGit(['rev-list', '--parents', '-n', '1', 'HEAD'], { allowFailure: true, cwd })
  if (!line) return false
  return line.trim().split(/\s+/).length > 2
}

function parseCliArgs(argv) {
  const opts = {
    baseRef: (process.env.HOTSPOT_BASE_REF || '').trim(),
    workingTree: false,
    maxAdded: Number(process.env.HOTSPOT_MAX_ADDED_LINES || DEFAULT_MAX_ADDED_LINES),
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--working-tree') {
      opts.workingTree = true
    } else if (arg === '--base' && argv[i + 1]) {
      opts.baseRef = argv[++i].trim()
    } else if (arg === '--max-added' && argv[i + 1]) {
      opts.maxAdded = Number(argv[++i])
    }
  }
  return opts
}

function main() {
  if (String(process.env.ALLOW_UPSTREAM_HOTSPOT_EDIT || '').trim() === '1') {
    console.log('[hotspot-guard] SKIPPED via ALLOW_UPSTREAM_HOTSPOT_EDIT=1')
    return
  }

  const opts = parseCliArgs(process.argv.slice(2))
  const cwd = process.cwd()

  if (!opts.workingTree && !opts.baseRef && isHeadMergeCommit(cwd)) {
    console.log('[hotspot-guard] SKIPPED: HEAD is a merge commit (upstream sync exempt)')
    return
  }

  let numstat = ''
  const guardedPaths = Object.keys(GUARDED_UPSTREAM_HOTSPOTS)

  if (opts.workingTree) {
    numstat = runGit(['diff', '--numstat', 'HEAD', '--', ...guardedPaths], { allowFailure: true, cwd }) || ''
  } else if (opts.baseRef) {
    numstat = runGit(['diff', '--numstat', `${opts.baseRef}...HEAD`, '--', ...guardedPaths], { allowFailure: true, cwd }) || ''
  } else {
    const parent = runGit(['rev-parse', '--verify', 'HEAD~1'], { allowFailure: true, cwd })
    if (!parent) {
      console.log('[hotspot-guard] SKIPPED: shallow/root commit without HEAD~1')
      return
    }
    numstat = runGit(['diff', '--numstat', 'HEAD~1', 'HEAD', '--', ...guardedPaths], { allowFailure: true, cwd }) || ''
  }

  const violations = evaluateHotspotNumstat(numstat, opts.maxAdded)
  if (violations.length === 0) {
    console.log(`[hotspot-guard] PASS: no guarded upstream hotspot exceeded +${opts.maxAdded} lines`)
    return
  }

  console.error(`[hotspot-guard] FAIL: guarded upstream hotspot file(s) exceeded +${opts.maxAdded} added lines:`)
  for (const v of violations) {
    console.error(`  - ${v.filePath} (+${v.added}/-${v.deleted}) -> move OHLAO logic into sibling ${v.companion} and keep only 1-3 line hook calls in the upstream file.`)
  }
  console.error('  (For genuine upstream sync/cherry-pick commits, merge commits are auto-exempt or set ALLOW_UPSTREAM_HOTSPOT_EDIT=1.)')
  process.exit(1)
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectRun) {
  main()
}
