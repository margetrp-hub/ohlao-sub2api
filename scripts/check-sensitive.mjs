import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'

const repoRoot = process.cwd()
const SELF_PATH = 'scripts/check-sensitive.mjs'

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.mp4', '.webm',
  '.woff', '.woff2', '.ttf', '.eot', '.pdf', '.zip', '.tar', '.gz',
])

const LEGACY_MAIN_DOMAIN_ALLOWLIST = new Set([
  'backend/internal/server/routes/agent_setup.go',
  'backend/internal/service/setting_public.go',
  'backend/internal/web/seo.go',
  'backend/internal/web/seo_test.go',
  'frontend/src/ui/pearl/brand.ts',
  'frontend/src/ui/public/PublicSiteLayout.vue',
  'frontend-react/src/app/PublicSiteLayout.tsx',
  'frontend/src/utils/seoHead.ts',
  'backend/internal/service/setting_service_public_test.go',
])

const RULES = [
  { name: 'private-domain-ohlao', regex: /\bohlao\.cfd\b/i, allowFiles: LEGACY_MAIN_DOMAIN_ALLOWLIST },
  { name: 'private-domain-ohlaoo', regex: /\bohlaoo\.com\b/i },
  { name: 'private-domain-cmgptm', regex: /\bcmgptm\.online\b/i },
  { name: 'private-repo-release', regex: /\bsub2api-release\b/i },
  { name: 'private-repo-erdai', regex: /\berdai-agent\b/i },
  { name: 'private-repo-regfactory', regex: /\breg-factory\b/i },
  { name: 'server-ip-sj01', regex: /100\.92\.179\.108/ },
  { name: 'server-host-racknerd', regex: /\bracknerd\b/i },
  { name: 'server-host-sjc', regex: /\bsjc-?01\b/i },
  { name: 'local-path-wiki', regex: /[A-Za-z]:[/\\]{1,2}wiki\b/i },
  { name: 'local-path-user', regex: /C:[/\\]{1,2}Users[/\\]{1,2}Administrator\b/i },
  { name: 'private-key-header', regex: /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED |PGP )?PRIVATE KEY-----/, skipTestFiles: true },
  { name: 'real-private-key-body', regex: /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED |PGP )?PRIVATE KEY-----(?:\\n|\r?\n)[A-Za-z0-9+/=]{48,}/ },
  { name: 'private-bot-name', regex: /二呆/ },
  { name: 'private-slug-erdai', regex: /\berdai\b/i },
  { name: 'private-domain-yhoo', regex: /\byhoo\.lol\b/i },
  { name: 'private-domain-wsphl', regex: /\bwsphl\.cfd\b/i },
]

function listCandidateFiles() {
  const out = execFileSync('git', ['ls-files', '-z', '-c', '-o', '--exclude-standard'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return out.split('\0').filter(Boolean)
}

const files = listCandidateFiles()
const hits = []
let scanned = 0

for (const rel of files) {
  const norm = rel.replace(/\\/g, '/')
  if (norm === SELF_PATH) continue
  if (norm.startsWith('backend/internal/web/dist/')) continue
  if (norm.startsWith('frontend/dist/')) continue
  if (BINARY_EXTS.has(extname(norm).toLowerCase())) continue

  let content
  try {
    content = readFileSync(resolve(repoRoot, norm), 'utf8')
  } catch {
    continue
  }
  scanned++
  const isTestFile = /(?:^|\/)(?:[^/]*_test\.go|[^/]*\.(?:spec|test)\.[jt]s)$/.test(norm)
  const lines = content.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    for (const rule of RULES) {
      if (rule.skipTestFiles && isTestFile) continue
      if (rule.allowFiles?.has(norm)) continue
      if (rule.regex.test(line)) {
        hits.push({ file: norm, line: i + 1, rule: rule.name, sample: line.trim().slice(0, 120) })
      }
    }
  }
}

if (hits.length > 0) {
  console.error(`Sensitive scan FAILED with ${hits.length} hit(s):`)
  for (const h of hits) {
    console.error(`  - ${h.file}:${h.line} [${h.rule}] ${h.sample}`)
  }
  process.exit(1)
}

console.log(`Sensitive scan passed: checked ${scanned} files, 0 hits.`)
