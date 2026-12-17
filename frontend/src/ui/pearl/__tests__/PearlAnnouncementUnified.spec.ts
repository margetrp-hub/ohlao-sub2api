import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { defineComponent, h, reactive } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import PearlAnnouncementCenter from '../components/header/PearlAnnouncementCenter.vue'
import AnnouncementPopup from '@/components/common/AnnouncementPopup.vue'
import { useAnnouncementStore } from '@/stores/announcements'
import type { UserAnnouncement } from '@/types'

const { list, markRead } = vi.hoisted(() => ({ list: vi.fn(), markRead: vi.fn() }))
vi.mock('@/api', () => ({ announcementsAPI: { list, markRead } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 7 } }) }))
const route = reactive({ fullPath: '/admin/users' })
vi.mock('vue-router', () => ({ useRoute: () => route }))

const sampleAnnouncements: UserAnnouncement[] = [
  {
    id: 101,
    title: '域名全新升级与渠道优惠通知',
    content: '## 升级说明\n\n主站已升级至 **ohlaoai.com**。',
    notify_mode: 'silent',
    created_at: '2026-12-16T08:00:00Z',
    updated_at: '2026-12-16T08:00:00Z',
  },
  {
    id: 102,
    title: 'GPT 0.08x 极速渠道上线',
    content: '新增极速节点，首字延迟显著降低。',
    notify_mode: 'silent',
    created_at: '2026-12-15T08:00:00Z',
    updated_at: '2026-12-15T08:00:00Z',
  },
]

let wrapper: VueWrapper | undefined

beforeEach(() => {
  list.mockReset().mockResolvedValue(sampleAnnouncements.map(item => ({ ...item })))
  markRead.mockReset().mockResolvedValue({ message: 'ok' })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  document.body.className = ''
})

describe('Unified topbar announcement center & wide reading modal', () => {
  it('renders a single header trigger without duplicate ticker and opens the wide reading modal with pager', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useAnnouncementStore()
    store.setModalHostAvailable(true)

    const i18n = createI18n({
      legacy: false,
      locale: 'zh-CN',
      messages: {
        'zh-CN': {
          announcements: { title: '公告', markRead: '我已阅读' },
          common: { close: '关闭' },
        },
      },
    })

    const Host = defineComponent({
      setup() {
        return () => h('div', [
          h(PearlAnnouncementCenter, { variant: 'header' }),
          store.currentPopup || store.activeAnnouncement ? h(AnnouncementPopup) : null,
        ])
      },
    })

    wrapper = mount(Host, {
      global: {
        plugins: [pinia, i18n],
        stubs: {
          PopoverPortal: { template: '<div><slot /></div>' },
        },
      },
    })
    await flushPromises()

    // Single unified announcement trigger (no duplicate ticker)
    expect(wrapper.find('.pearl-ann-ticker').exists()).toBe(false)
    const trigger = wrapper.get('.pearl-ann-trigger')
    expect(trigger.text()).toContain('2')

    // Open popover list and select first announcement -> opens wide centered modal
    await trigger.trigger('click')
    await flushPromises()
    const items = wrapper.findAll('.pearl-ann-list-item')
    expect(items).toHaveLength(2)
    await items[0].trigger('click')
    await flushPromises()

    expect(store.activeAnnouncement?.id).toBe(101)
    expect(markRead).toHaveBeenCalledWith(101)

    const dialog = document.body.querySelector('.pearl-dialog')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('域名全新升级与渠道优惠通知')
    expect(dialog?.textContent).toContain('ohlaoai.com')
    expect(dialog?.querySelector('.pearl-dialog-close')).not.toBeNull()
    expect(dialog?.textContent).toContain('1 / 2')

    // Navigate to next announcement inside the wide modal
    const navButtons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('.pearl-announcement-nav-btn') ?? [])
    expect(navButtons).toHaveLength(2)
    expect(navButtons[0].disabled).toBe(true)
    expect(navButtons[1].disabled).toBe(false)
    navButtons[1].click()
    await flushPromises()

    expect(store.activeAnnouncement?.id).toBe(102)
    expect(markRead).toHaveBeenCalledWith(102)
    expect(document.body.querySelector('.pearl-dialog')?.textContent).toContain('GPT 0.08x 极速渠道上线')
    expect(document.body.querySelector('.pearl-dialog')?.textContent).toContain('2 / 2')

    // Close modal cleanly
    const dismiss = document.body.querySelector<HTMLButtonElement>('[data-testid="announcement-popup-dismiss"]')
    dismiss?.click()
    await flushPromises()
    expect(store.activeAnnouncement).toBeNull()
  })

  it('uses an expanded 820px max-width for comfortable announcement reading', () => {
    const popupSource = readFileSync(
      resolve(process.cwd(), 'src/components/common/AnnouncementPopup.vue'),
      'utf8',
    )
    expect(popupSource).toContain('max-width: 820px')
  })
})
