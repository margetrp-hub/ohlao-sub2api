#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_UPSTREAM_URL = 'https://github.com/Wei-Shaw/sub2api.git'
const SEMVER_TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/
const BASE_VERSION_RE = /^v?(\d+\.\d+\.\d+)(?:-OL\..+)?$/

export const AUTO_RESOLVABLE_META_FILES = new Set([
  'backend/cmd/server/VERSION',
  'README.md',
  'README_CN.md',
  'README_JA.md',
])

const README_FILES = ['README.md', 'README_CN.md', 'README_JA.md']

/**
 * 解析标准三段式语义化版本标签（排除预发布后缀与 -OL 二开后缀）。
 */
export function parseSemverTag(rawName) {
  if (typeof rawName !== 'string') return null
  const name = rawName.trim().replace(/^refs\/(?:tags|remotes\/upstream-tags)\//, '')
  const match = SEMVER_TAG_RE.exec(name)
  if (!match) return null
  return {
    name,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

/**
 * 判断冲突文件是否全部属于可安全自动消解的版本/文档元数据。
 * 只要有任何代码、配置、SQL 迁移或前端文件冲突，立即返回 false。
 */
export function isAutoResolvableMetaConflict(files) {
  if (!Array.isArray(files) || files.length === 0) return false
  return files.every((entry) => AUTO_RESOLVABLE_META_FILES.has(String(entry || '').replace(/\\/g, '/')))
}

/**
 * 根据上游正式 tag 计算下一版 OL 版本号（例如 v0.2.36 -> 0.2.36-OL.1.0）。
 */
export function computeNextOlVersion(targetLabel) {
  const parsed = parseSemverTag(targetLabel)
  if (!parsed) return null
  return `${parsed.major}.${parsed.minor}.${parsed.patch}-OL.1.0`
}

/**
 * 从当前 VERSION 文件内容提取已合入的上游基线 tag（例如 0.2.35-OL.1.0 -> v0.2.35）。
 */
export function extractBaseUpstreamTag(versionText) {
  if (typeof versionText !== 'string') return null
  const match = BASE_VERSION_RE.exec(versionText.trim())
  if (!match) return null
  return `v${match[1]}`
}

/**
 * 仅替换 README 中精确匹配上一上游基线 tag 的位置，避免误伤 Craft UI 或 Go 版本号。
 */
export function replaceUpstreamTagInReadme(content, prevTag, nextTag) {
  if (typeof content !== 'string' || !prevTag || !nextTag || prevTag === nextTag) {
    return content
  }
  if (!parseSemverTag(prevTag) || !parseSemverTag(nextTag)) {
    return content
  }
  return content.split(prevTag).join(nextTag)
}

/**
 * 从标签条目数组中按数值大小选出最新的正式版语义化标签。
 * @param {Array<{ name: string, commitSha: string }>} entries
 */
export function pickLatestReleaseTag(entries) {
  let best = null
  for (const entry of entries) {
    const parsed = parseSemverTag(entry.name)
    if (!parsed) continue
    if (
      !best ||
      parsed.major !== best.parsed.major && parsed.major > best.parsed.major ||
      parsed.major === best.parsed.major && parsed.minor !== best.parsed.minor && parsed.minor > best.parsed.minor ||
      parsed.major === best.parsed.major && parsed.minor === best.parsed.minor && parsed.patch > best.parsed.patch
    ) {
      best = {
        name: parsed.name,
        commitSha: entry.commitSha,
        parsed,
      }
    }
  }
  return best
}

/**
 * 识别上游改动涉及的高风险二开覆盖区域（SQL 迁移、计费定价、核心壳层/路由）。
 * @param {Array<{ status: string, path: string }>} changedFiles
 */
export function classifyTouchedAreas(changedFiles) {
  const migrations = []
  const billingAndPricing = []
  const shellAndRouter = []

  for (const item of changedFiles) {
    const filePath = item.path.replace(/\\/g, '/')
    if (filePath.startsWith('backend/migrations/') && filePath.endsWith('.sql')) {
      migrations.push(`${item.status}\t${filePath}`)
      continue
    }
    if (
      filePath.startsWith('backend/internal/service/') &&
      /(billing|pricing|quota|inflight)/i.test(path.posix.basename(filePath))
    ) {
      billingAndPricing.push(`${item.status}\t${filePath}`)
      continue
    }
    if (
      (filePath.startsWith('backend/cmd/server/') && filePath !== 'backend/cmd/server/VERSION') ||
      filePath.startsWith('frontend/src/router/') ||
      filePath.startsWith('frontend/src/stores/')
    ) {
      shellAndRouter.push(`${item.status}\t${filePath}`)
    }
  }

  return { migrations, billingAndPricing, shellAndRouter }
}

export function sanitizePreviewBranchSuffix(label) {
  const cleaned = String(label || 'target')
    .trim()
    .replace(/^upstream\//, '')
    .replace(/^refs\/(?:heads|tags|remotes\/upstream-tags)\//, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'target'
}

export function buildSyncPRPayload({
  targetLabel,
  targetSha = '',
  previewBranch,
  baseBranch = 'main',
  totalCommits = 0,
  commitLines = [],
  areas = { migrations: [], billingAndPricing: [], shellAndRouter: [] },
  autoResolvedMeta = [],
  workflowRunUrl = '',
}) {
  const nextOlVersion = computeNextOlVersion(targetLabel)
  const title = nextOlVersion
    ? `merge: sync upstream Wei-Shaw/sub2api ${targetLabel} (${nextOlVersion})`
    : `merge: sync upstream Wei-Shaw/sub2api ${targetLabel}`

  const highRiskReasons = []
  if (areas.migrations?.length) highRiskReasons.push(`SQL migrations (${areas.migrations.length})`)
  if (areas.billingAndPricing?.length) highRiskReasons.push(`billing/pricing/quota (${areas.billingAndPricing.length})`)
  if (areas.shellAndRouter?.length) highRiskReasons.push(`shell/router/stores (${areas.shellAndRouter.length})`)

  const draft = highRiskReasons.length > 0
  const formatList = (list, emptyText) =>
    list?.length ? list.map((entry) => `- \`${entry}\``).join('\n') : `- ${emptyText}`

  const lines = [
    `## Automated Upstream Sync PR — \`${targetLabel}\``,
    '',
    draft
      ? `> [!WARNING]\n> Opened as **Draft** because high-risk OHLAO areas were touched: ${highRiskReasons.join(', ')}. Please review semantic compatibility (especially P1-7 customer billing, migrations, and wire wiring) before marking Ready for Review.`
      : `> [!NOTE]\n> Zero code conflicts and no high-risk migration/billing/router files touched. All automated verification gates passed; human approval is still required to merge into \`${baseBranch}\`.`,
    '',
    `- **Upstream Target**: \`${targetLabel}\`${targetSha ? ` (\`${targetSha.slice(0, 9)}\`)` : ''}`,
    `- **Source Branch**: \`${previewBranch}\` → \`${baseBranch}\``,
    ...(nextOlVersion ? [`- **Target OHLAO Version**: \`${nextOlVersion}\``] : []),
    `- **Upstream Commits Included**: ${totalCommits}`,
    ...(workflowRunUrl ? [`- **Verification Run**: ${workflowRunUrl}`] : []),
    `- **Safety Guard**: Never auto-merges into \`${baseBranch}\` and never deploys to production.`,
    '',
    '### Verification Gates Passed',
    '- [x] `backend`: `make test-unit` (`go test -tags=unit ./...`)',
    '- [x] `frontend` (Vue Admin): `pnpm run check:i18n` & `pnpm run typecheck`',
    '- [x] `frontend-react` (Customer Plane): `check:versions`, `check:i18n`, `check:boundaries`, `typecheck`, `test`, `build`',
    '- [x] `scripts/check-sensitive.mjs`',
    '',
    `### Auto-Resolved Metadata Files (${autoResolvedMeta.length})`,
    formatList(autoResolvedMeta, 'None (pure zero-conflict git merge)'),
    '',
    `### SQL Migrations Touched (${areas.migrations?.length || 0})`,
    formatList(areas.migrations, 'None'),
    '',
    `### Billing / Pricing / Quota Files Touched (${areas.billingAndPricing?.length || 0})`,
    formatList(areas.billingAndPricing, 'None'),
    '',
    `### Shell / Router / Stores Touched (${areas.shellAndRouter?.length || 0})`,
    formatList(areas.shellAndRouter, 'None'),
    '',
    `### Upstream Commits (Top ${commitLines.length} of ${totalCommits})`,
    ...(commitLines.length ? commitLines.map((c) => `- \`${c}\``) : ['- None']),
  ]

  return {
    title,
    body: lines.join('\n'),
    draft,
    highRiskReasons,
  }
}

export async function upsertGitHubPullRequest({
  repo,
  token,
  head,
  base = 'main',
  title,
  body,
  draft = false,
  fetchImpl = fetch,
}) {
  if (!repo || !token) return { action: 'skipped', reason: 'missing_credentials' }
  const owner = repo.split('/')[0]
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ohlao-sub2api-upstream-watch',
    'Content-Type': 'application/json',
  }

  const listUrl = `https://api.github.com/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${head}`)}&base=${encodeURIComponent(base)}&per_page=10`
  const listRes = await fetchImpl(listUrl, { headers })
  if (!listRes.ok) {
    const errText = await listRes.text()
    throw new Error(`GitHub pulls list failed (${listRes.status}): ${errText}`)
  }
  const openPRs = await listRes.json()
  const existing = Array.isArray(openPRs) && openPRs.length > 0 ? openPRs[0] : null

  if (existing) {
    const patchRes = await fetchImpl(`https://api.github.com/repos/${repo}/pulls/${existing.number}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ title, body }),
    })
    if (!patchRes.ok) {
      const errText = await patchRes.text()
      throw new Error(`GitHub pull update failed (${patchRes.status}): ${errText}`)
    }
    const updated = await patchRes.json()
    return {
      action: 'updated',
      number: updated.number,
      url: updated.html_url,
      draft: Boolean(updated.draft),
    }
  }

  const createRes = await fetchImpl(`https://api.github.com/repos/${repo}/pulls`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title, head, base, body, draft }),
  })
  if (!createRes.ok) {
    const errText = await createRes.text()
    if (createRes.status === 403 && /not permitted to create or approve pull requests/i.test(errText)) {
      throw new Error(
        'GitHub Actions is not permitted to create pull requests. Enable: Settings -> Actions -> General -> Workflow permissions -> "Allow GitHub Actions to create and approve pull requests".',
      )
    }
    throw new Error(`GitHub pull create failed (${createRes.status}): ${errText}`)
  }
  const created = await createRes.json()
  return {
    action: 'created',
    number: created.number,
    url: created.html_url,
    draft: Boolean(created.draft),
  }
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
    if (allowFailure) {
      return null
    }
    const stderr = err.stderr ? String(err.stderr).trim() : ''
    throw new Error(`git ${args.join(' ')} failed: ${stderr || err.message}`)
  }
}

function parseCliArgs(argv) {
  const opts = {
    mode: (process.env.UPSTREAM_WATCH_MODE || 'check').trim(),
    dryRun: String(process.env.DRY_RUN || '').toLowerCase() === 'true',
    targetRef: (process.env.TARGET_REF || '').trim(),
    upstreamUrl: (process.env.UPSTREAM_URL || DEFAULT_UPSTREAM_URL).trim(),
    summaryFile: (process.env.GITHUB_STEP_SUMMARY || '').trim(),
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      opts.dryRun = true
    } else if (arg === '--open-pr') {
      opts.mode = 'open-pr'
    } else if (arg === '--report-verify-failure') {
      opts.mode = 'report-verify-failure'
    } else if (arg === '--target-ref' && argv[i + 1]) {
      opts.targetRef = argv[++i].trim()
    } else if (arg === '--upstream-url' && argv[i + 1]) {
      opts.upstreamUrl = argv[++i].trim()
    } else if (arg === '--summary-file' && argv[i + 1]) {
      opts.summaryFile = argv[++i].trim()
    }
  }
  return opts
}

function writeSummary(summaryFile, markdown) {
  console.log(markdown)
  if (summaryFile) {
    appendFileSync(summaryFile, `${markdown}\n`, 'utf8')
  }
}

export function writeGithubOutputs(outputFile, outputs) {
  if (!outputFile || !outputs) return
  const lines = Object.entries(outputs).map(([key, val]) => {
    const clean = String(val ?? '').replace(/[\r\n]+/g, ' ')
    return `${key}=${clean}`
  })
  if (lines.length) {
    appendFileSync(outputFile, `${lines.join('\n')}\n`, 'utf8')
  }
}

async function notifyGitHubIssue({
  repo,
  token,
  marker,
  title,
  body,
}) {
  if (!repo || !token) return { created: false, reason: 'missing_credentials' }
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ohlao-sub2api-upstream-watch',
    'Content-Type': 'application/json',
  }

  const listUrl = `https://api.github.com/repos/${repo}/issues?state=all&per_page=100`
  const listRes = await fetch(listUrl, { headers })
  if (!listRes.ok) {
    throw new Error(`GitHub issues list failed (${listRes.status})`)
  }
  const existingIssues = await listRes.json()
  const dup = Array.isArray(existingIssues)
    ? existingIssues.find((issue) => !issue?.pull_request && typeof issue?.title === 'string' && issue.title.includes(marker))
    : null
  if (dup) {
    return { created: false, reason: 'already_exists', url: dup.html_url }
  }

  const createRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title, body }),
  })
  if (!createRes.ok) {
    const errText = await createRes.text()
    throw new Error(`GitHub issue create failed (${createRes.status}): ${errText}`)
  }
  const created = await createRes.json()
  return { created: true, url: created.html_url }
}

async function notifyWebhook(webhookUrl, text) {
  if (!webhookUrl) return
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        content: text,
        msg_type: 'text',
      }),
    })
    if (!res.ok) {
      console.warn(`[upstream-watch] webhook returned HTTP ${res.status}`)
    }
  } catch (err) {
    console.warn(`[upstream-watch] webhook request warning: ${err.message}`)
  }
}

function buildRemotePreviewInfo(previewBranch, targetSha, baseSha) {
  const remoteRef = `refs/heads/${previewBranch}`
  const lsOut = runGit(['ls-remote', '--heads', 'origin', remoteRef], { allowFailure: true })
  if (!lsOut) {
    return { exists: false, upToDate: false, remoteSha: null }
  }
  const remoteSha = lsOut.split(/\s+/)[0]
  runGit(['fetch', '--no-tags', 'origin', `${remoteRef}:refs/remotes/origin/${previewBranch}`], { allowFailure: true })
  const msg = runGit(['log', '-1', '--format=%B', remoteSha], { allowFailure: true }) || ''
  const sameTarget =
    remoteSha === targetSha ||
    (msg.includes(`Upstream-Target-SHA: ${targetSha}`) && msg.includes(`Base-SHA: ${baseSha}`))
  return { exists: true, upToDate: sameTarget, remoteSha }
}

function applySafeMetaSync(origSha, targetLabel, conflictFiles) {
  const nextOlVersion = computeNextOlVersion(targetLabel)
  if (!nextOlVersion) return []

  const prevVersionRaw = runGit(['show', `${origSha}:backend/cmd/server/VERSION`], { allowFailure: true }) || ''
  const prevTag = extractBaseUpstreamTag(prevVersionRaw)
  const touched = new Set()

  // Always keep VERSION synced to <upstream>-OL.1.0 on clean semver release merges
  writeFileSync('backend/cmd/server/VERSION', `${nextOlVersion}\n`, 'utf8')
  touched.add('backend/cmd/server/VERSION')

  const conflictSet = new Set(conflictFiles.map((f) => f.replace(/\\/g, '/')))
  for (const readme of README_FILES) {
    if (!existsSync(readme)) continue
    if (conflictSet.has(readme)) {
      runGit(['checkout', '--ours', '--', readme])
      touched.add(readme)
    }
    if (prevTag && prevTag !== targetLabel) {
      const current = readFileSync(readme, 'utf8')
      const updated = replaceUpstreamTagInReadme(current, prevTag, targetLabel)
      if (updated !== current) {
        writeFileSync(readme, updated, 'utf8')
        touched.add(readme)
      }
    }
  }

  const touchedList = [...touched]
  if (touchedList.length > 0) {
    runGit(['add', '--', ...touchedList])
  }
  return touchedList
}

async function runOpenPRMode(opts) {
  const repo = (process.env.GITHUB_REPOSITORY || '').trim()
  const token = (process.env.GITHUB_TOKEN || '').trim()
  const targetLabel = (process.env.TARGET_LABEL || '').trim()
  const targetSha = (process.env.TARGET_SHA || '').trim()
  const previewBranch = (process.env.PREVIEW_BRANCH || '').trim()
  const baseBranch = (process.env.BASE_BRANCH || 'main').trim()
  const workflowRunUrl = (process.env.WORKFLOW_RUN_URL || '').trim()
  const autoResolvedMeta = (process.env.AUTO_RESOLVED_META || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  if (!targetLabel || !previewBranch) {
    throw new Error('TARGET_LABEL and PREVIEW_BRANCH are required in --open-pr mode')
  }

  runGit(['fetch', '--no-tags', 'origin', `${baseBranch}:refs/remotes/origin/${baseBranch}`], { allowFailure: true })
  const baseRef = runGit(['rev-parse', '--verify', `refs/remotes/origin/${baseBranch}^{commit}`], { allowFailure: true }) || `origin/${baseBranch}`

  const diffRaw = runGit(['diff', '--name-status', `${baseRef}...HEAD`], { allowFailure: true }) || ''
  const changedFiles = diffRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [status, ...rest] = line.split('\t')
      return { status, path: rest[rest.length - 1] }
    })
  const areas = classifyTouchedAreas(changedFiles)

  const logTarget = targetSha && runGit(['rev-parse', '--verify', `${targetSha}^{commit}`], { allowFailure: true })
    ? targetSha
    : 'HEAD'
  const commitListRaw = runGit(['log', '--oneline', '--no-merges', '-n', '25', `${baseRef}..${logTarget}`], { allowFailure: true }) || ''
  const commitLines = commitListRaw ? commitListRaw.split(/\r?\n/) : []
  const totalCommits = Number(runGit(['rev-list', '--count', '--no-merges', `${baseRef}..${logTarget}`], { allowFailure: true }) || String(commitLines.length))

  const payload = buildSyncPRPayload({
    targetLabel,
    targetSha,
    previewBranch,
    baseBranch,
    totalCommits,
    commitLines,
    areas,
    autoResolvedMeta,
    workflowRunUrl,
  })

  const prRes = await upsertGitHubPullRequest({
    repo,
    token,
    head: previewBranch,
    base: baseBranch,
    title: payload.title,
    body: payload.body,
    draft: payload.draft,
  })

  const summary = [
    `## Upstream Sync PR — \`${prRes.action}\``,
    '',
    `- **Target**: \`${targetLabel}\``,
    `- **Branch**: \`${previewBranch}\` → \`${baseBranch}\``,
    `- **PR**: ${prRes.url || '(dry/skipped)'} (${prRes.draft ? 'Draft' : 'Ready for Review'})`,
  ].join('\n')
  writeSummary(opts.summaryFile, summary)

  const webhook = (process.env.UPSTREAM_NOTIFY_WEBHOOK || '').trim()
  if (webhook && prRes.url && prRes.action === 'created') {
    const modeLabel = prRes.draft ? 'Draft PR（含高风险区需审查）' : 'Ready PR（零冲突且验证全绿）'
    await notifyWebhook(webhook, `[Sub2API 上游自动同步] 已自动提交 ${targetLabel} ${modeLabel}：${prRes.url}`)
  }

  writeGithubOutputs(process.env.GITHUB_OUTPUT || '', {
    pr_action: prRes.action || '',
    pr_number: prRes.number || '',
    pr_url: prRes.url || '',
    pr_draft: prRes.draft ? 'true' : 'false',
  })
  return prRes
}

async function runReportVerifyFailureMode(opts) {
  const repo = (process.env.GITHUB_REPOSITORY || '').trim()
  const token = (process.env.GITHUB_TOKEN || '').trim()
  const targetLabel = (process.env.TARGET_LABEL || '').trim()
  const targetSha = (process.env.TARGET_SHA || '').trim()
  const previewBranch = (process.env.PREVIEW_BRANCH || '').trim()
  const workflowRunUrl = (process.env.WORKFLOW_RUN_URL || '').trim()
  const autoResolvedMeta = (process.env.AUTO_RESOLVED_META || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const body = [
    `## Upstream Sub2API ${targetLabel} — Clean Trial Merge Failed Verification`,
    '',
    `- **Upstream Target**: \`${targetLabel}\`${targetSha ? ` (\`${targetSha.slice(0, 9)}\`)` : ''}`,
    `- **Preview Branch**: \`${previewBranch}\``,
    `- **Auto-Resolved Metadata**: ${autoResolvedMeta.length ? autoResolvedMeta.map((f) => `\`${f}\``).join(', ') : 'None'}`,
    ...(workflowRunUrl ? [`- **Failed CI Run**: ${workflowRunUrl}`] : []),
    '- **Action Taken**: Auto-PR was **blocked** because `verify-clean-trial-merge` failed. `main` and production are untouched.',
    '',
    '### Recommended Next Step',
    '```bash',
    `git fetch origin ${previewBranch} && git checkout ${previewBranch}`,
    '```',
  ].join('\n')

  const issueRes = await notifyGitHubIssue({
    repo,
    token,
    marker: `[Upstream] Sub2API ${targetLabel}`,
    title: `[Upstream] Sub2API ${targetLabel} (VERIFY_FAILED)`,
    body,
  })
  console.log(`[upstream-watch] verify failure issue: ${JSON.stringify(issueRes)}`)
  writeSummary(opts.summaryFile, body)

  const webhook = (process.env.UPSTREAM_NOTIFY_WEBHOOK || '').trim()
  if (webhook && issueRes.created) {
    await notifyWebhook(webhook, `[Sub2API 上游巡检] ${targetLabel} 零冲突试合并验证失败，已阻断自动 PR：${workflowRunUrl || issueRes.url}`)
  }
  return issueRes
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv)
  if (opts.mode === 'open-pr') {
    return runOpenPRMode(opts)
  }
  if (opts.mode === 'report-verify-failure') {
    return runReportVerifyFailureMode(opts)
  }

  // 1. 拉取上游 tag 与 main 分支到隔离命名空间（--no-tags 避免污染本地/远端 v* tags）
  runGit([
    'fetch',
    '--no-tags',
    '--prune',
    opts.upstreamUrl,
    '+refs/tags/v*:refs/remotes/upstream-tags/v*',
    '+refs/heads/main:refs/remotes/upstream/main',
  ])

  const rawTagRefs = runGit([
    'for-each-ref',
    '--format=%(refname:short)|%(objectname)|%(*objectname)',
    'refs/remotes/upstream-tags',
  ])

  const tagEntries = rawTagRefs
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [shortName, objSha, derefSha] = line.split('|')
      return {
        name: shortName.replace(/^upstream-tags\//, ''),
        commitSha: derefSha || objSha,
      }
    })

  const latestTag = pickLatestReleaseTag(tagEntries)
  if (!latestTag) {
    throw new Error('No semantic release tag (vX.Y.Z) found in upstream')
  }

  let targetLabel = latestTag.name
  let targetSha = runGit(['rev-parse', `${latestTag.commitSha}^{commit}`])
  if (opts.targetRef) {
    targetLabel = opts.targetRef
    const resolved =
      runGit(['rev-parse', '--verify', `${opts.targetRef}^{commit}`], { allowFailure: true }) ||
      runGit(['rev-parse', '--verify', `refs/remotes/upstream-tags/${opts.targetRef}^{commit}`], { allowFailure: true }) ||
      runGit(['rev-parse', '--verify', `refs/remotes/${opts.targetRef}^{commit}`], { allowFailure: true })
    if (!resolved) {
      throw new Error(`Unable to resolve target_ref: ${opts.targetRef}`)
    }
    targetSha = resolved
  }

  const origSha = runGit(['rev-parse', 'HEAD'])
  const origBranch = runGit(['symbolic-ref', '--short', '-q', 'HEAD'], { allowFailure: true }) || origSha
  const upstreamMainSha = runGit(['rev-parse', 'refs/remotes/upstream/main^{commit}'])
  const unmergedMainCommits = Number(
    runGit(['rev-list', '--count', `${latestTag.commitSha}..${upstreamMainSha}`]) || '0',
  )

  const alreadyMerged = runGit(['merge-base', '--is-ancestor', targetSha, origSha], { allowFailure: true }) !== null
  if (alreadyMerged) {
    const md = [
      `## Upstream Sub2API Check — \`UP_TO_DATE\``,
      '',
      `- **Current HEAD**: \`${origSha.slice(0, 9)}\` (\`${origBranch}\`)`,
      `- **Latest Upstream Release**: \`${latestTag.name}\` (\`${latestTag.commitSha.slice(0, 9)}\`) — already merged`,
      `- **Checked Target**: \`${targetLabel}\` (\`${targetSha.slice(0, 9)}\`)`,
      `- **Upstream \`main\` Ahead of \`${latestTag.name}\`**: ${unmergedMainCommits} commit(s) (unreleased)`,
      `- **Action Taken**: None (\`main\` and production untouched)`,
    ].join('\n')
    writeSummary(opts.summaryFile, md)
    const result = {
      status: 'UP_TO_DATE',
      latestTag: latestTag.name,
      targetLabel,
      targetSha,
      mergeState: '',
      previewBranch: '',
      previewAction: 'none',
      autoResolvedMeta: [],
    }
    writeGithubOutputs(process.env.GITHUB_OUTPUT || '', {
      status: result.status,
      target_label: result.targetLabel,
      target_sha: result.targetSha,
      merge_state: result.mergeState,
      preview_branch: result.previewBranch,
      preview_action: result.previewAction,
      auto_resolved_meta: '',
    })
    return result
  }

  // 2. 无损沙盒合并演练
  let mergeState = 'CLEAN'
  let conflictFiles = []
  let autoResolvedMeta = []
  let previewBranch = ''
  let previewAction = 'dry_run_skipped'

  const diffRaw = runGit(['diff', '--name-status', `${origSha}...${targetSha}`])
  const changedFiles = diffRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [status, ...rest] = line.split('\t')
      return { status, path: rest[rest.length - 1] }
    })
  const areas = classifyTouchedAreas(changedFiles)
  const commitListRaw = runGit(['log', '--oneline', '--no-merges', '-n', '25', `${origSha}..${targetSha}`])
  const commitLines = commitListRaw ? commitListRaw.split(/\r?\n/) : []
  const totalCommits = Number(runGit(['rev-list', '--count', `${origSha}..${targetSha}`]) || '0')

  const suffix = sanitizePreviewBranchSuffix(targetLabel)
  const nextOlVersion = computeNextOlVersion(targetLabel)

  try {
    runGit(['checkout', '--detach', origSha])
    const mergeResult = runGit(
      [
        '-c',
        'user.name=github-actions[bot]',
        '-c',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'merge',
        '--no-commit',
        '--no-ff',
        targetSha,
      ],
      { allowFailure: true },
    )

    if (mergeResult === null) {
      const unmerged = runGit(['diff', '--name-only', '--diff-filter=U'], { allowFailure: true }) || ''
      const rawConflicts = unmerged.split(/\r?\n/).filter(Boolean)
      if (nextOlVersion && isAutoResolvableMetaConflict(rawConflicts)) {
        autoResolvedMeta = applySafeMetaSync(origSha, targetLabel, rawConflicts)
        const remaining = runGit(['diff', '--name-only', '--diff-filter=U'], { allowFailure: true }) || ''
        if (!remaining.trim()) {
          mergeState = 'CLEAN'
          conflictFiles = []
        } else {
          mergeState = 'CONFLICT'
          conflictFiles = remaining.split(/\r?\n/).filter(Boolean)
          runGit(['merge', '--abort'], { allowFailure: true })
        }
      } else {
        mergeState = 'CONFLICT'
        conflictFiles = rawConflicts
        runGit(['merge', '--abort'], { allowFailure: true })
      }
    } else if (nextOlVersion) {
      autoResolvedMeta = applySafeMetaSync(origSha, targetLabel, [])
    }

    if (!opts.dryRun) {
      if (mergeState === 'CLEAN') {
        previewBranch = `upstream-preview/${suffix}`
        const remoteInfo = buildRemotePreviewInfo(previewBranch, targetSha, origSha)
        if (remoteInfo.upToDate) {
          previewAction = 'already_synced'
        } else {
          const subject = nextOlVersion
            ? `merge: sync upstream Wei-Shaw/sub2api ${targetLabel} (${nextOlVersion})`
            : `chore(upstream-preview): trial merge upstream ${targetLabel} [preview only]`
          const msg = [
            subject,
            '',
            `Upstream-Target-SHA: ${targetSha}`,
            `Base-SHA: ${origSha}`,
          ].join('\n')
          runGit([
            '-c',
            'user.name=github-actions[bot]',
            '-c',
            'user.email=41898282+github-actions[bot]@users.noreply.github.com',
            'commit',
            '--no-verify',
            '-m',
            msg,
          ])
          if (remoteInfo.exists) {
            runGit(['push', '--force-with-lease', 'origin', `HEAD:refs/heads/${previewBranch}`])
          } else {
            runGit(['push', 'origin', `HEAD:refs/heads/${previewBranch}`])
          }
          previewAction = 'pushed_trial_merge'
        }
      } else {
        previewBranch = `upstream-preview/${suffix}-raw`
        const remoteInfo = buildRemotePreviewInfo(previewBranch, targetSha, origSha)
        if (remoteInfo.upToDate) {
          previewAction = 'already_synced'
        } else if (remoteInfo.exists) {
          runGit(['push', '--force-with-lease', 'origin', `${targetSha}:refs/heads/${previewBranch}`])
          previewAction = 'pushed_raw_ref'
        } else {
          runGit(['push', 'origin', `${targetSha}:refs/heads/${previewBranch}`])
          previewAction = 'pushed_raw_ref'
        }
      }
    } else {
      previewBranch = mergeState === 'CLEAN' ? `upstream-preview/${suffix}` : `upstream-preview/${suffix}-raw`
    }
  } finally {
    runGit(['merge', '--abort'], { allowFailure: true })
    runGit(['reset', '--merge'], { allowFailure: true })
    runGit(['checkout', '-f', origBranch])
  }

  const repo = (process.env.GITHUB_REPOSITORY || '').trim()
  const compareLine = repo
    ? `https://github.com/${repo}/compare/main...${previewBranch}`
    : `\`main...${previewBranch}\``

  const formatList = (list, emptyText) =>
    list.length ? list.map((entry) => `- \`${entry}\``).join('\n') : `- ${emptyText}`

  const reportLines = [
    `## Upstream Sub2API Update Detected — \`${targetLabel}\``,
    '',
    `- **Latest Upstream Release**: \`${latestTag.name}\` (\`${latestTag.commitSha.slice(0, 9)}\`)`,
    `- **Checked Target**: \`${targetLabel}\` (\`${targetSha.slice(0, 9)}\`)`,
    `- **Current Base (\`${origBranch}\`)**: \`${origSha.slice(0, 9)}\``,
    `- **Total Commits Ahead**: ${totalCommits}`,
    `- **Trial Merge Result**: **${mergeState}**`,
    `- **Preview Branch**: \`${previewBranch}\` (${previewAction})`,
    `- **Compare Link**: ${compareLine}`,
    `- **Safety Guard**: \`main\` branch and production servers were NOT modified.`,
    '',
    `### Auto-Resolved Metadata Files (${autoResolvedMeta.length})`,
    formatList(autoResolvedMeta, 'None'),
    '',
    `### Conflict Files (${conflictFiles.length})`,
    formatList(conflictFiles, 'None (clean auto-merge)'),
    '',
    `### SQL Migrations Touched (${areas.migrations.length})`,
    formatList(areas.migrations, 'None'),
    '',
    `### Billing / Pricing / Quota Files Touched (${areas.billingAndPricing.length})`,
    formatList(areas.billingAndPricing, 'None'),
    '',
    `### Shell / Router / Stores Touched (${areas.shellAndRouter.length})`,
    formatList(areas.shellAndRouter, 'None'),
    '',
    `### Upstream Commits (Top ${commitLines.length} of ${totalCommits})`,
    ...(commitLines.length ? commitLines.map((c) => `- \`${c}\``) : ['- None']),
  ]

  if (mergeState === 'CONFLICT') {
    reportLines.push(
      '',
      '### Recommended Next Step',
      '```bash',
      `git fetch upstream --no-tags && git checkout -b merge/${suffix} main && git merge ${targetSha}`,
      '```',
    )
  }

  const markdown = reportLines.join('\n')
  writeSummary(opts.summaryFile, markdown)

  // CONFLICT 时开追踪 Issue；CLEAN 时交由下游验证作业通过后自动提 PR（失败则由 report-clean-verify-failure 开 Issue），避免重复刷屏。
  if (!opts.dryRun && mergeState === 'CONFLICT') {
    const issueTitle = `[Upstream] Sub2API ${targetLabel} (${mergeState})`
    const issueRes = await notifyGitHubIssue({
      repo,
      token: (process.env.GITHUB_TOKEN || '').trim(),
      marker: `[Upstream] Sub2API ${targetLabel}`,
      title: issueTitle,
      body: markdown,
    })
    console.log(`[upstream-watch] issue notification: ${JSON.stringify(issueRes)}`)

    const webhook = (process.env.UPSTREAM_NOTIFY_WEBHOOK || '').trim()
    if (webhook && (!issueRes.created || issueRes.reason !== 'already_exists')) {
      const hookText = `[Sub2API 上游巡检] 发现更新 ${targetLabel}（演练结果：${mergeState}，预览分支：${previewBranch}，冲突文件：${conflictFiles.length}）`
      await notifyWebhook(webhook, hookText)
    }
  }

  const result = {
    status: 'UPDATE_DETECTED',
    targetLabel,
    targetSha,
    mergeState,
    conflictCount: conflictFiles.length,
    previewBranch,
    previewAction,
    autoResolvedMeta,
  }
  writeGithubOutputs(process.env.GITHUB_OUTPUT || '', {
    status: result.status,
    target_label: result.targetLabel,
    target_sha: result.targetSha,
    merge_state: result.mergeState,
    preview_branch: result.previewBranch,
    preview_action: result.previewAction,
    auto_resolved_meta: result.autoResolvedMeta.join(','),
  })
  return result
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectRun) {
  main().catch((err) => {
    console.error(`[upstream-watch] ERROR: ${err.message}`)
    process.exit(1)
  })
}
