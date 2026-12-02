import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AnnouncementPopup from '../AnnouncementPopup.vue'
import { useAnnouncementStore } from '@/stores/announcements'
import { useUiTheme } from '@/theme/ui-theme-registry'
import type { UserAnnouncement } from '@/types'

const markRead = vi.hoisted(() => vi.fn())
vi.mock('@/api', () => ({ announcementsAPI: { list: vi.fn(), markRead } }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof mount>
const notice = { id: 1, title: '本地公告预览', content: '正文 **重要内容** <script>alert(1)</script>', created_at: '2026-11-10T00:00:00Z' } as UserAnnouncement
beforeEach(() => { setActivePinia(createPinia()); useUiTheme().setUiTheme('pearl'); markRead.mockReset().mockResolvedValue({}) })
afterEach(() => { wrapper?.unmount(); document.body.innerHTML = '' })
describe('Pearl announcement modal', () => {
  it('uses the shared opaque modal and sanitized content without marking a preview read', async () => {
    wrapper = mount(AnnouncementPopup, { props: { preview: true, announcement: notice } })
    await flushPromises()
    const panel = document.querySelector('.pearl-dialog')!
    expect(panel?.getAttribute('role')).toBe('dialog')
    expect(panel?.textContent).toContain('重要内容')
    expect(panel?.querySelector('script')).toBeNull()
    expect(document.querySelector('.announcement-overlay')).toBeNull()
    ;(panel.querySelector('[data-testid="announcement-popup-dismiss"]') as HTMLElement).click()
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(markRead).not.toHaveBeenCalled()
    await wrapper.setProps({ announcement: null })
    expect(document.body.classList.contains('modal-open')).toBe(false)
  })
  it('uses the existing read flow for a real popup', async () => {
    const store = useAnnouncementStore()
    store.announcements = [notice]
    store.currentPopup = notice
    wrapper = mount(AnnouncementPopup)
    await flushPromises()
    expect(document.querySelector('.pearl-dialog-close')).toBeNull()
    ;(document.querySelector('[data-testid="announcement-popup-dismiss"]') as HTMLElement).click()
    await flushPromises()
    expect(markRead).toHaveBeenCalledWith(1)
    expect(store.unreadCount).toBe(0)
    expect(store.currentPopup).toBeNull()
  })
})
