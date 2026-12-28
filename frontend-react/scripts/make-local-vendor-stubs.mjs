#!/usr/bin/env node
/**
 * LOCAL-ONLY vendor stubs.
 *
 * package.json pins @ai-design-system/{effects,styles,tokens,ui} to
 * file:../frontend/vendor/ai-design-system-*-1.44.2.tgz (same version the Vue
 * frontend vendors). Inside the repo those tarballs exist; in a standalone
 * checkout they do not, and `npm install` would fail on the missing file.
 *
 * This script creates minimal placeholder tarballs ONLY where the real file is
 * missing. It never overwrites an existing tarball. The React code does not
 * import these packages yet (plan §3.2: only framework-agnostic tokens/styles
 * are shared; the Vue component package is not reused), so a stub is enough
 * for install/build verification. Delete ../frontend/vendor stubs before
 * committing anything outside frontend-react/ — they are not deliverables.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const vendorDir = join(root, '..', 'frontend', 'vendor')
const VERSION = '1.44.2'
const pkgs = ['effects', 'styles', 'tokens', 'ui']

mkdirSync(vendorDir, { recursive: true })
for (const name of pkgs) {
  const tgz = join(vendorDir, `ai-design-system-${name}-${VERSION}.tgz`)
  if (existsSync(tgz)) {
    console.log(`[vendor-stubs] exists, untouched: ${tgz}`)
    continue
  }
  const tmp = mkdtempSync(join(tmpdir(), 'ads-stub-'))
  const pkgDir = join(tmp, 'package')
  mkdirSync(pkgDir)
  writeFileSync(
    join(pkgDir, 'package.json'),
    JSON.stringify(
      {
        name: `@ai-design-system/${name}`,
        version: VERSION,
        description: 'LOCAL STUB — real tarball lives in ohlao-sub2api frontend/vendor. Do not publish/commit.',
        main: 'index.js',
        types: 'index.d.ts',
        exports: { '.': { types: './index.d.ts', default: './index.js' } },
      },
      null,
      2,
    ) + '\n',
  )
  writeFileSync(join(pkgDir, 'index.js'), 'export {}\n')
  writeFileSync(join(pkgDir, 'index.d.ts'), 'export {}\n')
  execFileSync('tar', ['-czf', tgz, '-C', tmp, 'package'])
  rmSync(tmp, { recursive: true, force: true })
  console.log(`[vendor-stubs] created stub: ${tgz}`)
}
