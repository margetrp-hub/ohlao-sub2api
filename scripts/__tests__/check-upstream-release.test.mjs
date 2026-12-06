import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyTouchedAreas,
  parseSemverTag,
  pickLatestReleaseTag,
  sanitizePreviewBranchSuffix,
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
      { status: 'M', path: 'frontend/src/router/index.ts' },
      { status: 'M', path: 'README.md' },
    ])

    assert.deepEqual(result.migrations, ['A\tbackend/migrations/270_new_table.sql'])
    assert.deepEqual(result.billingAndPricing, [
      'M\tbackend/internal/service/pricing_service.go',
      'M\tbackend/internal/service/billing_inflight_reservation.go',
    ])
    assert.deepEqual(result.shellAndRouter, ['M\tfrontend/src/router/index.ts'])
  })

  it('sanitizes preview branch suffix cleanly', () => {
    assert.equal(sanitizePreviewBranchSuffix('v0.2.28'), 'v0.2.28')
    assert.equal(sanitizePreviewBranchSuffix('upstream/main'), 'main')
  })
})
