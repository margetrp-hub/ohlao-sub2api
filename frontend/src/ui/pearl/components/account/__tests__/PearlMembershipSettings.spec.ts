import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import PearlMembershipSettings from '../PearlMembershipSettings.vue'
const api=vi.hoisted(()=>({getMembershipSettings:vi.fn(),saveMembershipSettings:vi.fn(),getPointsPolicy:vi.fn(),savePointsPolicy:vi.fn()}))
const appStore=vi.hoisted(()=>({showSuccess:vi.fn()}))
vi.mock('@/api/membership',()=>api);vi.mock('@/api/points',()=>api);vi.mock('@/stores/app',()=>({useAppStore:()=>appStore}));vi.mock('vue-i18n',()=>({useI18n:()=>({locale:{value:'zh'}})}))
enableAutoUnmount(afterEach)
describe('membership settings preserve drafts',()=>{
 it('retries the failed policy independently and retains failed membership edits',async()=>{
  const tiers=[0,100,500,2000,5000,10000].map((threshold,level)=>({level,threshold,discount:1,name:'等级'+level}))
  api.getMembershipSettings.mockResolvedValue(tiers);api.getPointsPolicy.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({check_in_enabled:true,check_in_points:10})
  api.saveMembershipSettings.mockRejectedValueOnce(new Error('保存失败')).mockImplementationOnce(async value=>value)
  const w=mount(PearlMembershipSettings);await flushPromises();const name=w.get('[aria-label="等级名称 1"]');await name.setValue('我的会员')
  await w.findAll('button').find(b=>b.text()==='重试读取')!.trigger('click');await flushPromises();expect((name.element as HTMLInputElement).value).toBe('我的会员');expect(api.getMembershipSettings).toHaveBeenCalledTimes(1)
  const save=w.findAll('button').find(b=>b.text()==='保存会员设置')!;await save.trigger('click');await flushPromises();expect(w.get('[role="alert"]').text()).toContain('保存失败');expect((name.element as HTMLInputElement).value).toBe('我的会员')
  await save.trigger('click');await flushPromises();expect(appStore.showSuccess).toHaveBeenCalledWith('已保存');expect(w.find('form').exists()).toBe(false)
 })
})
