import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AccountUsageCell from '../AccountUsageCell.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import type { Account } from '@/types'

vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key })
}))

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const cases = [
  { platform: 'antigravity', detail: 'admin.accounts.ineligibleWarning' },
  { platform: 'gemini', detail: 'admin.accounts.gemini.quotaPolicy.title' }
] as const

describe('AccountUsageCell mobile details', () => {
  it.each(cases.flatMap((item) => [320, 390].map((width) => ({ ...item, width }))))(
    'opens $platform details on touch inside a $width px viewport',
    async ({ platform, detail, width }) => {
      vi.stubGlobal('innerWidth', width)
      vi.stubGlobal('innerHeight', 640)
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
      const requestBatchedUsage = vi.fn()
      const host = document.createElement('div')
      host.style.overflow = 'hidden'
      document.body.append(host)
      const wrapper = mount(AccountUsageCell, {
        attachTo: host,
        props: {
          account: {
            id: 9401,
            name: 'mobile usage fixture',
            platform,
            type: 'oauth',
            status: 'active',
            credentials: { oauth_type: 'google_one', tier_id: 'google_ai_pro' },
            extra: {
              load_code_assist: {
                currentTier: { id: 'g1-pro-tier' },
                ineligibleTiers: [{ reasonCode: 'UNSUPPORTED' }]
              }
            }
          } as Account,
          requestBatchedUsage
        }
      })
      await flushPromises()

      const trigger = wrapper.getComponent(HelpTooltip)
      const tooltip = document.body.querySelector<HTMLElement>('[role="tooltip"]')!
      expect(tooltip).not.toBeNull()
      expect(tooltip.parentElement).toBe(document.body)
      expect(tooltip.style.display).toBe('none')
      const tooltipWidth = Math.min(320, width - 16)
      vi.spyOn(tooltip, 'getBoundingClientRect').mockReturnValue({ width: tooltipWidth, height: 120 } as DOMRect)
      vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue({
        left: width - 20, right: width - 4, width: 16, top: 4, bottom: 20
      } as DOMRect)

      await trigger.trigger('pointerdown', { pointerType: 'touch' })
      await trigger.trigger('mouseenter')
      expect(tooltip.style.display).toBe('none')
      await trigger.trigger('click')
      await nextTick()
      expect(tooltip.style.display).not.toBe('none')
      expect(tooltip.textContent).toContain(detail)
      expect(parseFloat(tooltip.style.left)).toBeGreaterThanOrEqual(8)
      expect(parseFloat(tooltip.style.left) + tooltipWidth).toBeLessThanOrEqual(width - 8)
      expect(parseFloat(tooltip.style.top)).toBeGreaterThanOrEqual(28)
      expect(tooltip.classList.contains('max-w-[calc(100vw-1rem)]')).toBe(true)
      expect(tooltip.querySelector('.overflow-y-auto')).not.toBeNull()

      await trigger.trigger('mouseleave')
      expect(tooltip.style.display).not.toBe('none')
      document.body.click()
      await nextTick()
      expect(tooltip.style.display).toBe('none')
      expect(requestBatchedUsage).toHaveBeenCalledTimes(1)
    }
  )
})
