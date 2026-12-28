#!/usr/bin/env node
/**
 * API boundary lint (plan §4.3), dependency-free stand-in until ESLint lands:
 * features/ and components/ may only call api/domains/* — no transport import,
 * no bare fetch(, no hard-coded '/api/' strings. Run in CI alongside lint.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const scanDirs = [join(root, 'src', 'features'), join(root, 'src', 'components'), join(root, 'src', 'app')]
const rules = [
  { re: /from\s+['"][^'"]*api\/transport['"]/, msg: 'imports api/transport directly (use api/domains/*)' },
  { re: /from\s+['"][^'"]*api\/tokenRefresh['"]/, msg: 'imports api/tokenRefresh directly' },
  { re: /\bfetch\s*\(/, msg: 'bare fetch( (use api/domains/*)' },
  { re: /['"`]\/api\//, msg: "hard-coded '/api/' string (paths belong in api/domains/*)" },
  { re: /from\s+['"]axios['"]/, msg: 'imports axios (transport is the only HTTP exit)' },
]

function walk(dir) {
  if (!statSync(dir, { throwIfNoEntry: false })) return []
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(name) ? [p] : []
  })
}

let violations = 0
for (const file of scanDirs.flatMap(walk)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, i) => {
    for (const { re, msg } of rules) {
      if (re.test(line)) {
        console.error(`${relative(root, file)}:${i + 1}  ${msg}\n    ${line.trim()}`)
        violations++
      }
    }
  })
}
if (violations) {
  console.error(`[check-boundaries] FAILED: ${violations} violation(s).`)
  process.exit(1)
}
console.log('[check-boundaries] OK: features/components/app only reach the API via api/domains/*.')
