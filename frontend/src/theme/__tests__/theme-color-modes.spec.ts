import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { parse } from 'vue/compiler-sfc'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (path: string) => readFileSync(resolve(srcRoot, path), 'utf8')
const declarations = (source: string, selector: string) => {
  const values: Record<string, string> = {}
  postcss.parse(source).walkRules(rule => {
    if (rule.selectors.includes(selector)) {
      rule.walkDecls(decl => { values[decl.prop] = decl.value })
    }
  })
  return values
}

describe('Pearl color-mode ownership', () => {
  it('uses the current Pearl palette for login text, links and input surfaces', () => {
    const source = read('ui/pearl/components/auth/auth.css')
    expect(declarations(source, '.pearl-auth-heading p').color).toBe('var(--muted)')
    expect(declarations(source, '.pearl-auth-link').color).toBe('var(--accent)')
    expect(declarations(source, '.pearl-auth-input').background).toBe('var(--auth-input-surface,var(--surface))')
    const authSource = parse(read('ui/pearl/components/header/PearlAuthLayout.vue')).descriptor.styles[0]!.content
    for (const palette of ['black-gold', 'liquid-glass', 'wasteland-industrial', 'neutral-black']) {
      const selector = `:root[data-ui-theme="pearl"][data-palette="${palette}"]`
      const light = declarations(read('ui/pearl/palettes.css'), selector)
      const dark = declarations(read('ui/pearl/palettes.css'), `${selector}[data-theme="dark"]`)
      for (const token of ['--canvas', '--surface', '--text', '--muted', '--accent']) {
        expect(light[token]).toBeTruthy()
        expect(dark[token]).toBeTruthy()
        expect(light[token]).not.toBe(dark[token])
      }
      const authSelector = `html:root[data-ui-theme=pearl]${palette === 'black-gold' ? '' : `[data-palette=${palette}]`}`
      const authLight = declarations(authSource, `${authSelector}:has(.pearl-auth-shell)`)
      const authDark = declarations(authSource, `${authSelector}[data-theme=dark]:has(.pearl-auth-shell)`)
      expect(authLight['--auth-input-surface']).toMatch(/^#[\da-f]+$/i)
      expect(authDark['--auth-input-surface']).toMatch(/^#[\da-f]+$/i)
      expect(authLight['--auth-input-surface']).not.toBe(authDark['--auth-input-surface'])
    }
  })

})
