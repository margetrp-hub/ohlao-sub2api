import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildSyncPRPayload,
  classifyTouchedAreas,
  computeNextOlVersion,
  extractBaseUpstreamTag,
  isAutoResolvableMetaConflict,
  parseSemverTag,
  pickLatestReleaseTag,
  replaceUpstreamTagInReadme,
  sanitizePreviewBranchSuffix,
  upsertGitHubPullRequest,
  writeGithubOutputs,
} from '../check-upstream-release.mjs'

describe('check-upstream-release helpers', () => {
  it('parses only stable three-part release tags and skips OL/pre-release variants', () => {
    assert.deepEqual(parseSemverTag('v0.2.27'), {
      name: 'v0.2.27',
      major: 0,
      minor: 2,
      patch: 27,
    })
    assert.equal(parseSemverTag('v0.2.27-OL.1.7'), null)
    assert.equal(parseSemverTag('v0.2.28-rc.1'), null)
    assert.equal(parseSemverTag('0.2.28'), null)
  })

  it('picks the highest numeric semver release tag regardless of lexicographical order', () => {
    const chosen = pickLatestReleaseTag([
      { name: 'v0.2.9', commitSha: 'aaa' },
      { name: 'v0.2.28-rc.1', commitSha: 'rc1' },
      { name: 'v0.2.27-OL.1.7', commitSha: 'ol17' },
      { name: 'v0.2.10', commitSha: 'bbb' },
      { name: 'v0.2.27', commitSha: 'ccc' },
    ])
    assert.equal(chosen?.name, 'v0.2.27')
    assert.equal(chosen?.commitSha, 'ccc')

    const withNewer = pickLatestReleaseTag([
      { name: 'v0.2.27', commitSha: 'ccc' },
      { name: 'v0.2.28', commitSha: 'ddd' },
      { name: 'v0.2.28-alpha.2', commitSha: 'alp' },
    ])
    assert.equal(withNewer?.name, 'v0.2.28')
    assert.equal(withNewer?.commitSha, 'ddd')
  })

  it('classifies SQL migrations, billing/pricing services, and shell/router files', () => {
    const result = classifyTouchedAreas([
      { status: 'A', path: 'backend/migrations/270_new_table.sql' },
      { status: 'M', path: 'backend/internal/service/pricing_service.go' },
      { status: 'M', path: 'backend/internal/service/billing_inflight_reservation.go' },
      { status: 'M', path: 'backend/cmd/server/VERSION' },
      { status: 'M', path: 'backend/cmd/server/wire_gen.go' },
      { status: 'M', path: 'frontend/src/router/index.ts' },
      { status: 'M', path: 'README.md' },
    ])

    assert.deepEqual(result.migrations, ['A\tbackend/migrations/270_new_table.sql'])
    assert.deepEqual(result.billingAndPricing, [
      'M\tbackend/internal/service/pricing_service.go',
      'M\tbackend/internal/service/billing_inflight_reservation.go',
    ])
    assert.deepEqual(result.shellAndRouter, [
      'M\tbackend/cmd/server/wire_gen.go',
      'M\tfrontend/src/router/index.ts',
    ])
  })

  it('sanitizes preview branch suffix cleanly', () => {
    assert.equal(sanitizePreviewBranchSuffix('v0.2.28'), 'v0.2.28')
    assert.equal(sanitizePreviewBranchSuffix('upstream/main'), 'main')
  })

  it('only treats VERSION and README files as auto-resolvable metadata conflicts', () => {
    assert.equal(isAutoResolvableMetaConflict(['backend/cmd/server/VERSION']), true)
    assert.equal(
      isAutoResolvableMetaConflict(['backend/cmd/server/VERSION', 'README.md', 'README_CN.md', 'README_JA.md']),
      true,
    )
    assert.equal(isAutoResolvableMetaConflict([]), false)
    assert.equal(
      isAutoResolvableMetaConflict(['backend/cmd/server/VERSION', 'backend/internal/service/pricing_service.go']),
      false,
    )
    assert.equal(isAutoResolvableMetaConflict(['frontend/src/views/admin/UsageView.vue']), false)
  })

  it('computes OL versions and updates only exact upstream tags in READMEs', () => {
    assert.equal(computeNextOlVersion('v0.2.36'), '0.2.36-OL.1.0')
    assert.equal(computeNextOlVersion('upstream/main'), null)
    assert.equal(extractBaseUpstreamTag('0.2.35-OL.1.4\n'), 'v0.2.35')
    assert.equal(extractBaseUpstreamTag('0.2.35'), 'v0.2.35')
    assert.equal(extractBaseUpstreamTag('invalid'), null)

    const sample = 'Merged through Wei-Shaw/sub2api (`v0.2.35`) with Craft UI `v27.101.1`.'
    assert.equal(
      replaceUpstreamTagInReadme(sample, 'v0.2.35', 'v0.2.36'),
      'Merged through Wei-Shaw/sub2api (`v0.2.36`) with Craft UI `v27.101.1`.',
    )
  })

  it('builds Ready PR for low-risk clean merges and Draft PR when high-risk areas are touched', () => {
    const lowRisk = buildSyncPRPayload({
      targetLabel: 'v0.2.36',
      targetSha: '1234567890abcdef',
      previewBranch: 'upstream-preview/v0.2.36',
      totalCommits: 3,
      commitLines: ['aaa fix: minor typo'],
      areas: { migrations: [], billingAndPricing: [], shellAndRouter: [] },
      autoResolvedMeta: ['backend/cmd/server/VERSION'],
      workflowRunUrl: 'https://github.com/ohlao/ohlao-sub2api/actions/runs/42',
    })
    assert.equal(lowRisk.draft, false)
    assert.equal(lowRisk.title, 'merge: sync upstream Wei-Shaw/sub2api v0.2.36 (0.2.36-OL.1.0)')
    assert.match(lowRisk.body, /Zero code conflicts/)
    assert.match(lowRisk.body, /backend\/cmd\/server\/VERSION/)

    const highRisk = buildSyncPRPayload({
      targetLabel: 'v0.2.36',
      targetSha: '1234567890abcdef',
      previewBranch: 'upstream-preview/v0.2.36',
      totalCommits: 5,
      commitLines: ['bbb fix(billing): adjust pricing'],
      areas: {
        migrations: ['A\tbackend/migrations/256_foo.sql'],
        billingAndPricing: ['M\tbackend/internal/service/pricing_service.go'],
        shellAndRouter: [],
      },
      autoResolvedMeta: [],
    })
    assert.equal(highRisk.draft, true)
    assert.match(highRisk.body, /Opened as \*\*Draft\*\*/)
    assert.match(highRisk.body, /SQL migrations \(1\)/)
  })

  it('upserts GitHub PRs idempotently and reports actionable 403 permission guidance', async () => {
    const calls = []
    const createFetch = async (url, init = {}) => {
      calls.push({ url, method: init.method || 'GET', body: init.body })
      if (!init.method || init.method === 'GET') {
        return { ok: true, status: 200, json: async () => [] }
      }
      return {
        ok: true,
        status: 201,
        json: async () => ({ number: 12, html_url: 'https://github.com/ohlao/ohlao-sub2api/pull/12', draft: false }),
      }
    }
    const created = await upsertGitHubPullRequest({
      repo: 'ohlao/ohlao-sub2api',
      token: 'tok',
      head: 'upstream-preview/v0.2.36',
      title: 'sync',
      body: 'body',
      draft: false,
      fetchImpl: createFetch,
    })
    assert.equal(created.action, 'created')
    assert.equal(created.number, 12)
    assert.equal(calls.length, 2)
    assert.equal(calls[1].method, 'POST')

    const updateFetch = async (url, init = {}) => {
      if (!init.method || init.method === 'GET') {
        return { ok: true, status: 200, json: async () => [{ number: 12, draft: true }] }
      }
      assert.equal(init.method, 'PATCH')
      assert.match(url, /\/pulls\/12$/)
      return {
        ok: true,
        status: 200,
        json: async () => ({ number: 12, html_url: 'https://github.com/ohlao/ohlao-sub2api/pull/12', draft: true }),
      }
    }
    const updated = await upsertGitHubPullRequest({
      repo: 'ohlao/ohlao-sub2api',
      token: 'tok',
      head: 'upstream-preview/v0.2.36',
      title: 'sync updated',
      body: 'body updated',
      draft: false,
      fetchImpl: updateFetch,
    })
    assert.equal(updated.action, 'updated')
    assert.equal(updated.draft, true)

    const forbiddenFetch = async (_url, init = {}) => {
      if (!init.method || init.method === 'GET') {
        return { ok: true, status: 200, json: async () => [] }
      }
      return {
        ok: false,
        status: 403,
        text: async () => 'GitHub Actions is not permitted to create or approve pull requests.',
      }
    }
    await assert.rejects(
      () =>
        upsertGitHubPullRequest({
          repo: 'ohlao/ohlao-sub2api',
          token: 'tok',
          head: 'upstream-preview/v0.2.36',
          title: 'sync',
          body: 'body',
          fetchImpl: forbiddenFetch,
        }),
      /Allow GitHub Actions to create and approve pull requests/,
    )
  })

  it('writes single-line GITHUB_OUTPUT key=value entries safely', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'upstream-watch-test-'))
    try {
      const out = path.join(dir, 'github_output.txt')
      writeGithubOutputs(out, {
        status: 'UPDATE_DETECTED',
        merge_state: 'CLEAN',
        preview_branch: 'upstream-preview/v0.2.34\nignored',
      })
      const content = readFileSync(out, 'utf8')
      assert.equal(
        content,
        'status=UPDATE_DETECTED\nmerge_state=CLEAN\npreview_branch=upstream-preview/v0.2.34 ignored\n',
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
