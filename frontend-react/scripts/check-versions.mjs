#!/usr/bin/env node
/**
 * CraftUI version parity check (plan §3.3 / §6).
 * Guarantees frontend/ and frontend-react/ stay locked to the exact same
 * @ai-design-system/* tarball version across all shared packages + react.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const vuePkg = JSON.parse(readFileSync(join(root, '..', 'frontend', 'package.json'), 'utf8'))
const reactPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const VERSION_RE = /-((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\.tgz$/

function extractVersion(pkg, name) {
  const spec = pkg.dependencies?.[name] ?? pkg.pnpm?.overrides?.[name]
  if (typeof spec !== 'string') return null
  const match = VERSION_RE.exec(spec)
  return match ? match[1] : spec
}

const shared = [
  '@ai-design-system/tokens',
  '@ai-design-system/styles',
  '@ai-design-system/effects',
  '@ai-design-system/stream',
]

const errors = []
const versions = new Set()

for (const name of shared) {
  const vueVer = extractVersion(vuePkg, name)
  const reactVer = extractVersion(reactPkg, name)
  if (!vueVer || !reactVer) {
    errors.push(`missing ${name} (vue=${vueVer ?? 'none'}, react=${reactVer ?? 'none'})`)
    continue
  }
  versions.add(vueVer)
  if (vueVer !== reactVer) {
    errors.push(`version mismatch for ${name}: vue=${vueVer} vs react=${reactVer}`)
  }
}

const uiVer = extractVersion(vuePkg, '@ai-design-system/ui')
const reactAdapterVer = extractVersion(reactPkg, '@ai-design-system/react')
if (!reactAdapterVer) {
  errors.push('missing @ai-design-system/react in frontend-react/package.json')
} else if (uiVer && reactAdapterVer !== uiVer) {
  errors.push(`adapter mismatch: @ai-design-system/ui=${uiVer} vs @ai-design-system/react=${reactAdapterVer}`)
}
if (reactPkg.dependencies?.['@ai-design-system/ui']) {
  errors.push('frontend-react must depend on @ai-design-system/react, not @ai-design-system/ui')
}

if (errors.length > 0) {
  for (const err of errors) console.error(`[check-versions] ${err}`)
  process.exit(1)
}
const locked = [...versions][0] ?? reactAdapterVer
console.log(`[check-versions] OK: Vue and React frontends locked on @ai-design-system/* ${locked}.`)
