import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import VersionBadge from '../VersionBadge.vue'
import { useUiTheme } from '@/theme/ui-theme-registry'
import { reactive } from 'vue'
import { routeLocationKey } from 'vue-router'

const route = reactive({ fullPath: '/keys' })
const panel = () => new DOMWrapper(document.body).get('[role="dialog"]')

const { auth, app, performUpdate, restartService } = vi.hoisted(() => ({
  auth: { isAdmin: true },
  app: {
    currentVersion: '0.2.1+OL.r2',
    latestVersion: '0.2.1-OL-r3',
    hasUpdate: true,
    versionWarning: '',
    versionLoading: false,
    releaseInfo: null,
    buildType: 'release',
    fetchVersion: vi.fn(),
    clearVersionCache: vi.fn()
  },
  performUpdate: vi.fn(),
  restartService: vi.fn()
}))

vi.mock('@/stores', () => ({ useAuthStore: () => auth, useAppStore: () => app }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/api/admin/system', () => ({
  performUpdate,
  restartService,
  getRollbackVersions: vi.fn(),
  rollback: vi.fn()
}))
vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copied: false, copyToClipboard: vi.fn() })
}))

let wrapper: VueWrapper
function render(compact = true, brand = false) {
  wrapper = mount(VersionBadge, {
    attachTo: document.body,
    props: { compact, brand, homePath: '/dashboard' },
    global: { provide: { [routeLocationKey as symbol]: route }, stubs: { Icon: true, transition: true, RouterLink: { props: ['to'], template: '<a :href="to" @click.prevent><slot /></a>' } } }
  })
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.isAdmin = true
  app.currentVersion = '0.2.1+OL.r2'
  app.latestVersion = '0.2.1-OL-r3'
  app.hasUpdate = true
  route.fullPath = '/keys'
  useUiTheme().setUiTheme('pearl')
})

afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('VersionBadge Pearl update entry', () => {
  it('portals the Pearl sidebar panel outside content stacking contexts and restores focus on Escape', async () => {
    useUiTheme().setUiTheme('pearl')
    render(false)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    const panel = document.querySelector<HTMLElement>('.pearl-version-panel')!
    expect(panel).not.toBeNull()
    expect(wrapper.element.contains(panel)).toBe(false)
    expect(panel.style.width).toBe('288px')
    await new DOMWrapper(panel).trigger('keydown', { key: 'Escape' })
    expect(document.querySelector('.pearl-version-panel')).toBeNull()
    expect(document.activeElement).toBe(wrapper.get('button').element)
  })
  it('renders an accessible compact entry and opens a bounded portal panel', async () => {
    render()
    const trigger = wrapper.get('button')
    expect(trigger.attributes('aria-label')).toBe('version.viewUpdate')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.text()).not.toContain('v0.2.1')
    expect(app.fetchVersion).toHaveBeenCalledWith(false)
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(panel().classes()).toContain('pearl-version-panel')
    expect(panel().classes()).toContain('max-w-[calc(100vw-1rem)]')
    expect(panel().classes()).toContain('max-h-[calc(100dvh-5rem)]')
    expect(panel().classes()).toContain('overflow-y-auto')
    expect(panel().text()).toContain('v0.2.1-OL-r2')
  })

  it('keeps the readable version entry in the same Pearl panel', async () => {
    render(false)
    expect(wrapper.get('button').text()).toContain('v0.2.1-OL-r2')
    await wrapper.get('button').trigger('click')
    expect(panel().classes()).toContain('pearl-version-panel')
  })

  it('does not expose update controls or request admin version data to non-admins', () => {
    auth.isAdmin = false
    render()
    expect(wrapper.find('button').exists()).toBe(false)
    expect(app.fetchVersion).not.toHaveBeenCalled()
  })

  it('closes on Escape and restores focus to the trigger', async () => {
    render()
    await wrapper.get('button').trigger('click')
    await panel().trigger('keydown', { key: 'Escape' })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(wrapper.get('button').element)
  })

  it('closes when another toolbar button is clicked', async () => {
    render()
    await wrapper.get('button').trigger('click')
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.click()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('reuses the update flow without restarting before the separate restart action', async () => {
    performUpdate.mockResolvedValue({ need_restart: true })
    render()
    await wrapper.get('button').trigger('click')
    const update = panel().findAll('button').find(button => button.text().includes('version.updateNow'))
    expect(update).toBeDefined()
    await update!.trigger('click')
    await flushPromises()
    expect(performUpdate).toHaveBeenCalledOnce()
    expect(app.clearVersionCache).toHaveBeenCalledOnce()
    expect(panel().text()).toContain('version.restartNow')
    expect(restartService).not.toHaveBeenCalled()
  })

  it('opens the same update panel from the brand image in the body portal', async () => {
    render(false, true)
    const trigger = wrapper.get('button')
    expect(trigger.get('img').attributes('src')).toBe('/logo.svg')
    expect(trigger.text()).toContain('Sub2API')
    expect(trigger.find('icon-stub[name="download"]').exists()).toBe(false)
    await trigger.trigger('click')
    const panel = new DOMWrapper(document.body).get('[role="dialog"]')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(panel.text()).toContain('version.updateNow')
    expect(document.activeElement).toBe(panel.get('a[href="/dashboard"]').element)
    performUpdate.mockResolvedValue({ need_restart: true })
    await panel.findAll('button').find(button => button.text().includes('version.updateNow'))!.trigger('click')
    await flushPromises()
    expect(performUpdate).toHaveBeenCalledOnce()
    expect(panel.text()).toContain('version.restartNow')
    expect(restartService).not.toHaveBeenCalled()
    await panel.trigger('keydown', { key: 'Escape' })
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(trigger.element)
  })

  it('gives a non-admin a logo menu with version and dashboard, without admin requests or actions', async () => {
    auth.isAdmin = false
    render(false, true)
    await wrapper.get('button').trigger('click')
    const panel = new DOMWrapper(document.body).get('[role="dialog"]')
    expect(panel.text()).toContain('v0.2.1-OL-r2')
    expect(panel.find('button').exists()).toBe(false)
    expect(app.fetchVersion).not.toHaveBeenCalled()
    expect(panel.text()).not.toContain('version.updateNow')
    await panel.get('a[href="/dashboard"]').trigger('click')
    expect(wrapper.emitted('navigate')).toEqual([['/dashboard']])
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('keeps the logo panel inside a narrow viewport and closes on focus leaving or navigation', async () => {
    vi.stubGlobal('innerWidth', 320)
    render(false, true)
    const trigger = wrapper.get('button')
    vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue({ left: 280, bottom: 60 } as DOMRect)
    await trigger.trigger('click')
    const panel = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(Number.parseFloat(panel.style.left) + Number.parseFloat(panel.style.width)).toBeLessThanOrEqual(312)
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    await trigger.trigger('click')
    route.fullPath = '/subscriptions'
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('formats upstream-scoped short OL.x revisions cleanly while preserving legacy -OL-rN support', async () => {
    app.currentVersion = '0.2.26+OL.1'
    app.latestVersion = '0.2.26-OL.1.1'
    render(false)
    expect(wrapper.get('button').text()).toContain('v0.2.26-OL.1')
    await wrapper.get('button').trigger('click')
    expect(panel().text()).toContain('v0.2.26-OL.1.1')

    wrapper.unmount()
    app.currentVersion = '0.2.26+OL.1.2'
    app.hasUpdate = false
    render(false)
    expect(wrapper.get('button').text()).toContain('v0.2.26-OL.1.2')
  })

  it('points the view release link to the public releases page when releaseInfo is absent or non-public', async () => {
    app.currentVersion = '0.2.26+OL.1.10'
    app.hasUpdate = false
    app.releaseInfo = {
      name: 'Private',
      body: '',
      published_at: '2026-12-05T05:17:42Z',
      html_url: 'https://github.com/margetrp-hub/private-mirror/releases/tag/v0.2.26-OL.1.10',
      assets: []
    }
    render(false)
    await wrapper.get('button').trigger('click')
    const link = panel().get('a[target="_blank"]')
    expect(link.attributes('href')).toBe('https://github.com/margetrp-hub/ohlao-sub2api/releases')

    wrapper.unmount()
    app.releaseInfo = {
      ...app.releaseInfo,
      html_url: 'https://github.com/margetrp-hub/ohlao-sub2api/releases/tag/v0.2.27-OL.1.0'
    }
    render(false)
    await wrapper.get('button').trigger('click')
    expect(panel().get('a[target="_blank"]').attributes('href')).toBe(
      'https://github.com/margetrp-hub/ohlao-sub2api/releases/tag/v0.2.27-OL.1.0'
    )
  })
})
