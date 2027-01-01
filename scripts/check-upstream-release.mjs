#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DEFAULT_UPSTREAM_URL = 'https://github.com/Wei-Shaw/sub2api.git'
const SEMVER_TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/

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
      filePath.startsWith('backend/cmd/server/') ||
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
    dryRun: String(process.env.DRY_RUN || '').toLowerCase() === 'true',
    targetRef: (process.env.TARGET_REF || '').trim(),
    upstreamUrl: (process.env.UPSTREAM_URL || DEFAULT_UPSTREAM_URL).trim(),
    summaryFile: (process.env.GITHUB_STEP_SUMMARY || '').trim(),
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      opts.dryRun = true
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
  targetLabel,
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
  const marker = `[Upstream] Sub2API ${targetLabel}`
  const dup = Array.isArray(existingIssues)
    ? existingIssues.find((issue) => typeof issue?.title === 'string' && issue.title.includes(marker))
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

export async function main(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv)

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
      mergeState: '',
      previewBranch: '',
      previewAction: 'none',
    }
    writeGithubOutputs(process.env.GITHUB_OUTPUT || '', {
      status: result.status,
      target_label: result.targetLabel,
      merge_state: result.mergeState,
      preview_branch: result.previewBranch,
      preview_action: result.previewAction,
    })
    return result
  }

  // 2. 无损沙盒合并演练
  let mergeState = 'CLEAN'
  let conflictFiles = []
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
      mergeState = 'CONFLICT'
      const unmerged = runGit(['diff', '--name-only', '--diff-filter=U'], { allowFailure: true }) || ''
      conflictFiles = unmerged.split(/\r?\n/).filter(Boolean)
      runGit(['merge', '--abort'], { allowFailure: true })
    }

    if (!opts.dryRun) {
      if (mergeState === 'CLEAN') {
        previewBranch = `upstream-preview/${suffix}`
        const remoteInfo = buildRemotePreviewInfo(previewBranch, targetSha, origSha)
        if (remoteInfo.upToDate) {
          previewAction = 'already_synced'
        } else {
          const msg = [
            `chore(upstream-preview): trial merge upstream ${targetLabel} [preview only]`,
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

  if (!opts.dryRun) {
    const issueTitle = `[Upstream] Sub2API ${targetLabel} (${mergeState})`
    const issueRes = await notifyGitHubIssue({
      repo,
      token: (process.env.GITHUB_TOKEN || '').trim(),
      targetLabel,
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
    mergeState,
    conflictCount: conflictFiles.length,
    previewBranch,
    previewAction,
  }
  writeGithubOutputs(process.env.GITHUB_OUTPUT || '', {
    status: result.status,
    target_label: result.targetLabel,
    merge_state: result.mergeState,
    preview_branch: result.previewBranch,
    preview_action: result.previewAction,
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
