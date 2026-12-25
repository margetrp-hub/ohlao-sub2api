import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import flattenSelectorBuckets from '../flatten-selector-buckets.cjs'

const transform = (css: string) =>
  postcss([flattenSelectorBuckets()]).process(css, { from: undefined }).css

describe('flatten-selector-buckets PostCSS plugin', () => {
  it('splits equal-specificity trailing :is() into hash-bucketed selectors', () => {
    const out = transform(':root[data-ui-design="ios"] .pearl-main :is(.card, .stat-card) { opacity: 1; }')
    expect(out).toBe(':root[data-ui-design="ios"] .pearl-main .card, :root[data-ui-design="ios"] .pearl-main .stat-card { opacity: 1; }')
  })

  it('preserves trailing pseudo-classes and pseudo-elements on expanded :is()', () => {
    const out = transform(':is(.btn-a, .btn-b):hover::after { content: ""; }')
    expect(out).toBe('.btn-a:hover::after, .btn-b:hover::after { content: ""; }')
  })

  it('keeps mixed-specificity :is() untouched so cascade specificity never shifts', () => {
    const input = '.scope :is(button, .btn) { color: red; }'
    expect(transform(input)).toBe(input)
  })

  it('splits trailing :where() into single-argument :where() branches to preserve 0 specificity', () => {
    const out = transform(':where(.ui-theme) :where(.ui-panel, button, [tabindex]):focus-visible { outline: 2px solid; }')
    expect(out).toBe(':where(.ui-theme) :where(.ui-panel):focus-visible, :where(.ui-theme) :where(button):focus-visible, :where(.ui-theme) :where([tabindex]):focus-visible { outline: 2px solid; }')
  })

  it('leaves already-bucketed dark-mode Tailwind selectors untouched', () => {
    const input = '.card-item:is(.dark *) { color: white; }'
    expect(transform(input)).toBe(input)
  })
})
