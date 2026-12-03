import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { reactive } from 'vue'
import PearlAnnouncementCenter from '../components/header/PearlAnnouncementCenter.vue'
import { useAnnouncementStore } from '@/stores/announcements'
const {list,markRead}=vi.hoisted(()=>({list:vi.fn(),markRead:vi.fn()}))
vi.mock('@/api',()=>({announcementsAPI:{list,markRead}}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>({user:{id:42}})}))
const route = reactive({ fullPath: '/dashboard' })
vi.mock('vue-router', () => ({ useRoute: () => route }))
let wrapper:VueWrapper|undefined
afterEach(()=>{wrapper?.unmount();vi.clearAllMocks()})
describe('dashboard announcement card',()=>{
 it('renders published items, opens a detail and retries saving its read state',async()=>{
  const pinia=createPinia();setActivePinia(pinia)
  list.mockResolvedValue([{id:1,title:'Notice',content:'Actual announcement',notify_mode:'silent',created_at:'2026-11-10T00:00:00Z',updated_at:'2026-11-10T00:00:00Z'}])
  markRead.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({message:'ok'})
  wrapper=mount(PearlAnnouncementCenter,{props:{variant:'card'},global:{plugins:[pinia,createI18n({legacy:false,locale:'zh-CN'})],stubs:{PopoverPortal:{template:'<div><slot /></div>'}}}})
  await flushPromises()
  expect(wrapper.find('.pearl-ann-ticker').exists()).toBe(false)
  expect(wrapper.get('.pearl-ann-card').text()).toContain('Notice')
  await wrapper.get('.pearl-ann-card-list button').trigger('click');await flushPromises()
  await vi.waitFor(() => expect(wrapper!.text()).toContain('Actual announcement'))
  expect(wrapper.text()).toContain('已读状态未保存')
  await wrapper.get('[role="alert"] button').trigger('click');await flushPromises()
  expect(useAnnouncementStore().unreadCount).toBe(0)
  expect(wrapper.text()).toContain('已标记已读')
  route.fullPath = '/usage'; await flushPromises()
  expect(wrapper.find('.pearl-ann-detail').exists()).toBe(false)
 })
 it('shows a retryable loading error rather than a false empty state',async()=>{
  const pinia=createPinia();setActivePinia(pinia)
  list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([])
  wrapper=mount(PearlAnnouncementCenter,{props:{variant:'card'},global:{plugins:[pinia,createI18n({legacy:false,locale:'zh-CN'})],stubs:{PopoverPortal:{template:'<div><slot /></div>'}}}})
  await flushPromises()
  expect(wrapper.get('.pearl-ann-card [role="alert"]').text()).toContain('公告加载失败')
  await wrapper.get('.pearl-ann-card [role="alert"] button').trigger('click');await flushPromises()
  expect(wrapper.get('.pearl-ann-card').text()).toContain('暂无公告')
 })
})
