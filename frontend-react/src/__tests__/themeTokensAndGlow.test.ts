import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../../..')

const reactPalettesPath = path.join(repoRoot, 'frontend-react/src/styles/pearl-core/palettes.css')
const vuePalettesPath = path.join(repoRoot, 'frontend/src/ui/pearl/palettes.css')
const craftMotionPath = path.join(
  repoRoot,
  'frontend-react/src/styles/pearl-core/motion/craft-motion.css',
)
const batch3Path = path.join(repoRoot, 'frontend-react/src/styles/batch3-pages.css')

function readText(filePath: string): string {
  return fs.readFileSync(filePath, 'utf8')
}

describe('Pearl ios palette token bridge & Plan 2 hover/glow invariants', () => {
  it.each([
    ['frontend-react palettes.css', reactPalettesPath],
    ['frontend Vue palettes.css', vuePalettesPath],
  ])('%s keeps [data-palette="ios"] inside core Pearl bridge while excluding only --wallet-*', (_label, filePath) => {
    const css = readText(filePath)
    const coreBridgeMatch = css.match(
      /:root\[data-ui-theme="pearl"\]\[data-palette\]:not\(:is\(([^)]+)\)\)\s*\{([^}]+)\}/,
    )
    expect(coreBridgeMatch).not.toBeNull()
    const excludedPalettes = coreBridgeMatch?.[1] ?? ''
    const coreBridgeBody = coreBridgeMatch?.[2] ?? ''

    // Core Pearl hover & surface tokens MUST apply to [data-palette="ios"]
    expect(excludedPalettes).not.toContain('data-palette="ios"')
    expect(coreBridgeBody).toContain('--surface-soft: var(--ui-soft);')
    expect(coreBridgeBody).toContain('--accent: var(--ui-accent);')
    expect(coreBridgeBody).toContain('--accent-soft: var(--ui-accent-soft);')
    expect(coreBridgeBody).toContain('--border: var(--ui-border);')
    // Core bridge must NOT override --wallet-surface (owned by pearl-theme-liquid.css for ios)
    expect(coreBridgeBody).not.toContain('--wallet-surface:')

    // Separate wallet fallback block MUST exclude [data-palette="ios"]
    expect(css).toMatch(
      /:root\[data-ui-theme="pearl"\]\[data-palette\]:not\(:is\([^)]*\[data-palette="ios"\][^)]*\)\)\s*\{[^}]*--wallet-surface:/,
    )
  })

  it('wires Plan 2 rotating glow borders on selectable/interactive cards with pause guards', () => {
    const motionCss = readText(craftMotionPath)
    for (const selector of [
      '.pearl-checkout-amount-option',
      '.pearl-checkout-method',
      '.pmc-tier-track > li',
      '.subsite-theme-card',
      '.plaza-model-card:not(.plaza-model-card--drawer)',
      '.pearl-group-platform-btn',
      '.pearl-group-option-btn',
      '.workspace-metrics > div',
      '.account-card',
      '.channel-card',
      '.pearl-subscription-card',
      '.pearl-monitor-card::after',
    ]) {
      expect(motionCss).toContain(selector)
    }
    expect(motionCss).toContain('animation: ui-glow-turn')
    expect(motionCss).toContain(":root[data-ui-scrolling='true']")
    expect(motionCss).toContain(":root[data-pearl-motion-paused='true']")
    expect(motionCss).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('keeps KeyGroupMenu hover micro-interactions crisp (border + chevron + icon mark)', () => {
    const css = readText(batch3Path)
    expect(css).toContain('.pearl-group-platform-btn:hover .pearl-group-platform-chevron')
    expect(css).toContain('translateX(3px)')
    expect(css).toContain('.pearl-group-platform-btn:hover .pearl-group-platform-mark')
  })
})
