import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'
import { compileStyle, parse } from 'vue/compiler-sfc'
import { parse as parseCss } from 'postcss'

const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readSource = (path: string) => readFileSync(resolve(srcRoot, path), 'utf8')

describe('native theme isolation', () => {
  it('uses the unified workspace while preserving retry and loading boundaries', () => {
    const source = readSource('views/user/DashboardView.vue')

    expect(source).toContain('<template v-else-if="stats">')
    expect(source).toContain('<PearlUserDashboard :stats="stats"')
    expect(source).toContain('v-if="loadError || statsFailed"')
    expect(source).toContain('@click="refreshAll()"')
    expect(source).toContain('v-if="loading && !stats"')
    expect(source).not.toContain('<WorkspaceDashboard')
  })

  it('routes the unified sidebar through the existing permission-filtered navigation', () => {
    const source = readSource('components/layout/AppSidebar.vue')

    expect(source).toContain('<PearlNavigation :items="studioItems"')
    expect(source).not.toContain('WorkspaceNavigation')
    expect(source).not.toContain('activeThemeId')
    expect(source).not.toContain('<aside')
    expect(source).not.toContain('OH LAO / AI WORKSPACE')
    expect(source).not.toContain('当前页面')
    expect(source).not.toContain('<strong>ONLINE</strong>')
  })

  it('never compiles theme switcher button selectors into html rules', () => {
    const source = readSource('components/common/UiThemeSwitcher.vue')
    expect(source).not.toContain(':global(html')
    const { descriptor } = parse(source)
    for (const style of descriptor.styles) {
      const result = compileStyle({ source: style.content, filename: 'UiThemeSwitcher.vue', id: 'data-v-theme-test', scoped: style.scoped })
      expect(result.errors).toEqual([])
      expect(result.code).not.toMatch(/html(?:\.[\w-]+)?\[data-ui-theme[^\]]+\]\s*\{/)
      expect(result.code).toContain('.ui-theme-icon[data-v-theme-test]')
    }
  })

  it('keeps themed header shortcuts limited to the contact action', () => {
    const source = readSource('components/common/ThemeHeaderQuickActions.vue')

    expect(source).not.toContain('class="ohlao-header-action"')
    expect(source).not.toContain('to="/monitor/cards"')
  })

  it.each([
    'ui/pearl/components/keys/PearlGroupBadge.vue',
    'ui/pearl/components/keys/KeyGroupMenu.vue',
    'ui/pearl/components/keys/PearlKeysLayout.vue',
    'ui/pearl/components/usage/PearlUsageMetrics.vue',
    'ui/pearl/components/usage/PearlUsageCharts.vue',
    'ui/pearl/components/usage/PearlUsageTable.vue',
    'views/user/KeysView.vue',
    'views/KeyUsageView.vue',
    'features/channel-monitor-v2/RelayPulseMatrix.vue'
  ])('keeps compiled dark rules local to %s instead of painting the document root', path => {
    const { descriptor } = parse(readSource(path))
    for (const style of descriptor.styles) {
      const result = compileStyle({ source: style.content, filename: path, id: 'data-v-theme-test', scoped: style.scoped })
      expect(result.errors).toEqual([])
      parseCss(result.code).walkRules(rule => {
        expect(rule.selectors).not.toContain('.dark')
      })
    }
  })

  it('actually matches the dark badge and shares its current border with the multiplier', () => {
    const { descriptor } = parse(readSource('ui/pearl/components/keys/PearlGroupBadge.vue'))
    const style = descriptor.styles[0]
    const result = compileStyle({ source: style.content, filename: 'PearlGroupBadge.vue', id: 'data-v-theme-test', scoped: style.scoped })
    const root = document.createElement('div')
    root.className = 'dark'
    root.innerHTML = '<span class="pearl-group-badge" data-v-theme-test><small class="pearl-group-rate" data-v-theme-test></small></span>'
    const badge = root.firstElementChild!
    let darkBadgeMatched = false
    let rateUsesCurrentBorder = false
    parseCss(result.code).walkRules(rule => {
      rule.walkDecls('--group-badge-color', decl => {
        if (decl.value !== 'var(--group-dark-color)') return
        expect(badge.matches(rule.selector)).toBe(true)
        expect(root.matches(rule.selector)).toBe(false)
        darkBadgeMatched = true
      })
      if (badge.firstElementChild!.matches(rule.selector)) {
        rule.walkDecls('border-left', decl => { rateUsesCurrentBorder = decl.value.includes('var(--group-badge-border)') })
      }
    })
    expect(darkBadgeMatched).toBe(true)
    expect(rateUsesCurrentBorder).toBe(true)
  })

  it.each([
    ['PearlUsageMetrics.vue', 'pearl-usage-metrics'],
    ['PearlUsageCharts.vue', 'pearl-usage-charts'],
  ])('keeps %s Token text readable on all dark Pearl surfaces', (file, className) => {
    const { descriptor } = parse(readSource(`ui/pearl/components/usage/${file}`))
    const style = descriptor.styles[0]
    const result = compileStyle({ source: style.content, filename: file, id: 'data-v-theme-test', scoped: style.scoped })
    expect(result.errors).toEqual([])
    const rules = parseCss(result.code)
    const root = document.createElement('div')
    root.className = 'dark'
    root.innerHTML = `<section class="${className}" data-v-theme-test></section>`
    const surface = root.firstElementChild!
    const colors = new Map<string, string>()
    rules.walkRules(rule => {
      if (!surface.matches(rule.selector)) return
      rule.walkDecls(/^--token-/, decl => { colors.set(decl.prop, decl.value) })
    })

    const backgrounds = ['#1b2833'] // Actual dark usage panel from browser acceptance.
    parseCss(readSource('ui/pearl/palettes.css')).walkRules(rule => {
      if (!rule.selector.includes('[data-theme="dark"]')) return
      rule.walkDecls(/^--(?:canvas|surface|surface-soft)$/, decl => { backgrounds.push(decl.value) })
    })
    const luminance = (hex: string) => {
      const channels = hex.slice(1).match(/.{2}/g)!.map(value => parseInt(value, 16) / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
    }
    expect(colors.size).toBeGreaterThanOrEqual(3)
    for (const token of colors.keys()) {
      const color = colors.get(token)!
      expect(color).toMatch(/^#[0-9a-f]{6}$/i)
      for (const background of backgrounds) {
        const foregroundLight = luminance(color), backgroundLight = luminance(background)
        const contrast = (Math.max(foregroundLight, backgroundLight) + .05) / (Math.min(foregroundLight, backgroundLight) + .05)
        expect(contrast, `${file} ${token} on ${background}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    root.className = ''
    colors.clear()
    rules.walkRules(rule => {
      if (!surface.matches(rule.selector)) return
      rule.walkDecls(/^--token-/, decl => { colors.set(decl.prop, decl.value) })
    })
    expect(colors.get('--token-input')).toBe('#2c745c')
    expect(colors.get('--token-output')).toBe('#7c5b9f')
    expect(colors.get('--token-cache')).toBe('#267582')
  })

  it('uses the same readable dark Token semantics in table icons and cache counts only', () => {
    const { descriptor } = parse(readSource('ui/pearl/components/usage/PearlUsageTable.vue'))
    const style = descriptor.styles[0]
    const result = compileStyle({ source: style.content, filename: 'PearlUsageTable.vue', id: 'data-v-theme-test', scoped: style.scoped })
    expect(result.errors).toEqual([])
    const rules = parseCss(result.code)
    const root = document.createElement('div')
    root.className = 'dark'
    for (const [className, expected] of [
      ['usage-token-input-icon', '#9adabd'], ['usage-token-output-icon', '#d0b8ee'],
      ['usage-token-cache-read', '#91dce4'], ['usage-token-cache-creation', '#ecc38e'],
    ]) {
      root.innerHTML = `<div class="pearl-usage-table" data-v-theme-test><span class="${className}" data-v-theme-test></span></div>`
      const element = root.querySelector('span')!
      let color: string | undefined
      rules.walkRules(rule => {
        if (!element.matches(rule.selector)) return
        rule.walkDecls('color', decl => { color = decl.value })
      })
      expect(color).toBe(expected)
      root.className = ''
      rules.walkRules(rule => {
        if (!rule.selector.includes(className)) return
        expect(element.matches(rule.selector)).toBe(false)
      })
      root.className = 'dark'
    }
  })
})
