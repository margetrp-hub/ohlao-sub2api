import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import PearlPointsAccount from '../PearlPointsAccount.vue'
const api = vi.hoisted(() => ({ getPoints:vi.fn(),getPointsBindings:vi.fn(),registerPoints:vi.fn(),checkinPoints:vi.fn(),createPointsBinding:vi.fn(),revokePointsBinding:vi.fn(),getPointsRedeemCatalog:vi.fn(),redeemPointsItem:vi.fn() }))
const appStore = vi.hoisted(() => ({ showSuccess: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }))
const authStore = vi.hoisted(() => ({ refreshUser: vi.fn().mockResolvedValue(undefined) }))
const subscriptionStore = vi.hoisted(() => ({ fetchActiveSubscriptions: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/api/points',()=>api)
vi.mock('@/stores/app',()=>({useAppStore:()=>appStore}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>authStore}))
vi.mock('@/stores/subscriptions',()=>({useSubscriptionStore:()=>subscriptionStore}))
vi.mock('vue-i18n',()=>({useI18n:()=>({locale:{value:'zh'}})}))
enableAutoUnmount(afterEach)
const account={accountId:'central',balance:10,checkedIn:false,checkInEnabled:true,checkInPoints:10,entries:[],offset:0,limit:10,hasMore:false}
const linked={transport:'qq_official',instance:'qq_official',subject:'qq-test'}
const button=(w:ReturnType<typeof mount>,text:string)=>w.findAll('button').find(b=>b.text()===text)!
const mountAccount=(props:{userId?:number;embedded?:boolean}={userId:7})=>mount(PearlPointsAccount,{props,global:{plugins:[createPinia()],stubs:{RouterLink:{props:['to'],template:'<a :href="to"><slot /></a>'}}}})
beforeEach(()=>{vi.resetAllMocks();authStore.refreshUser.mockResolvedValue(undefined);subscriptionStore.fetchActiveSubscriptions.mockResolvedValue(undefined);api.getPoints.mockResolvedValue({...account});api.getPointsBindings.mockResolvedValue([]);api.getPointsRedeemCatalog.mockResolvedValue(null)})
describe('unified points and binding',()=>{
 it('registers without inventing balance, shows an unknown result and safely reconciles',async()=>{
  api.getPoints.mockRejectedValueOnce({reason:'points_account_required'});api.registerPoints.mockResolvedValue({...account,balance:0});api.checkinPoints.mockRejectedValueOnce(new Error('结果暂未确认'))
  const w=mountAccount({userId:7});await flushPromises()
  expect(w.get('.points-balance strong').text()).toBe('—');await button(w,'开通积分').trigger('click');await flushPromises()
  expect(w.get('.points-balance strong').text()).toBe('0');await button(w,'签到 +10').trigger('click');await flushPromises()
  expect(w.get('[role="alert"]').text()).toContain('暂未确认');expect(w.get('.points-balance strong').text()).toBe('0')
  api.getPoints.mockResolvedValue({...account,checkedIn:true});await w.get('[role="alert"] button').trigger('click');await flushPromises()
  expect(w.get('.points-balance strong').text()).toBe('10');expect(button(w,'今日已签到').attributes('disabled')).toBeDefined();expect(api.checkinPoints).toHaveBeenCalledTimes(1)
 })
 it('retains a fresh code while refreshing existing bindings and clears it on a newly confirmed binding',async()=>{
  api.getPointsBindings.mockResolvedValue([linked]);api.createPointsBinding.mockResolvedValue({code:'TEST-CODE',expires_at:'2026-11-13T00:00:00Z'})
  const w=mountAccount({userId:7});await flushPromises();await button(w,'生成绑定码').trigger('click');await flushPromises()
  await button(w,'已发送，刷新关联结果').trigger('click');await flushPromises();expect(w.get('.points-code code').text()).toContain('TEST-CODE')
  api.getPointsBindings.mockResolvedValue([linked,{...linked,subject:'second'}]);await button(w,'已发送，刷新关联结果').trigger('click');await flushPromises()
  expect(w.find('.points-code').exists()).toBe(false);expect(w.findAll('.points-bindings li')).toHaveLength(2)
 })
 it('requires unlink confirmation and keeps the site balance',async()=>{
  api.getPointsBindings.mockResolvedValue([linked]);api.revokePointsBinding.mockResolvedValue([])
  const w=mountAccount({userId:7});await flushPromises();await w.get('[aria-label="解除关联 qq-test"]').trigger('click')
  expect(api.revokePointsBinding).not.toHaveBeenCalled();await button(w,'解除关联').trigger('click');await flushPromises()
  expect(api.revokePointsBinding).toHaveBeenCalledWith(linked);expect(w.get('.points-balance strong').text()).toBe('10');expect(appStore.showSuccess).toHaveBeenCalledWith(expect.stringContaining('积分保留'));expect(w.find('.points-notice').exists()).toBe(false)
 })
 it('emits global top toast notifications for check-in instead of inline notice text',async()=>{
  api.checkinPoints.mockResolvedValueOnce({account:{...account,balance:20,checkedIn:true},awarded:true})
   .mockResolvedValueOnce({account:{...account,balance:20,checkedIn:true},awarded:false})
  const w=mountAccount({userId:7});await flushPromises()
  await button(w,'签到 +10').trigger('click');await flushPromises()
  expect(appStore.showSuccess).toHaveBeenCalledWith('签到已入账')
  expect(w.find('.points-notice').exists()).toBe(false)
  const w2=mountAccount({userId:7});await flushPromises()
  await button(w2,'签到 +10').trigger('click');await flushPromises()
  expect(appStore.showInfo).toHaveBeenCalledWith('今天已经签到')
 })
 it('rejects late responses from the previous signed-in user',async()=>{
  let finish!:(value:unknown)=>void;api.getPoints.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  const w=mountAccount({userId:7});await w.setProps({userId:8});await flushPromises();finish({...account,balance:999});await flushPromises()
  expect(w.get('.points-balance strong').text()).toBe('10')
 })
 it('renders and redeems points-only hourly subscription passes',async()=>{
  api.getPoints.mockResolvedValue({...account,balance:30})
  api.getPointsRedeemCatalog.mockResolvedValue({
   redeemEnabled:true,redeemAvailable:true,redeemDailyLimit:3,redeemTodayCount:0,redeemRemainingToday:3,balance:30,
   items:[{id:'pass-24h',label:'活动专属 24h',detail:'免余额畅用',kind:'subscription_pass',cost_points:20,reward_usd:0,group_id:136,group_name:'活动专属',duration_hours:24}]
  })
  api.redeemPointsItem.mockResolvedValue({
   redeemId:'r-1',itemId:'pass-24h',label:'活动专属 24h',kind:'subscription_pass',costPoints:20,rewardUsd:0,balanceDelta:0,
   groupId:136,groupName:'活动专属',durationHours:24,grantedExpiresAt:'2026-12-08T19:00:00Z',points:10
  })
  const w=mountAccount({userId:7});await flushPromises()
  expect(w.text()).toContain('活动专属 24h')
  await button(w,'20 积分兑换').trigger('click');await flushPromises()
  expect(api.redeemPointsItem).toHaveBeenCalledWith('pass-24h')
  expect(authStore.refreshUser).toHaveBeenCalled()
  expect(subscriptionStore.fetchActiveSubscriptions).toHaveBeenCalledWith(true)
  expect(appStore.showSuccess).toHaveBeenCalledWith(expect.stringContaining('活动专属'))
  expect(w.get('.points-redeem-banner').text()).toContain('去绑定 API Key')
 })
 it('shows explicit disabled reasons on redeem buttons when unavailable, daily limit reached, or insufficient points',async()=>{
  api.getPoints.mockResolvedValue({...account,balance:5})
  api.getPointsRedeemCatalog.mockResolvedValue({
   redeemEnabled:true,redeemAvailable:true,redeemDailyLimit:3,redeemTodayCount:0,redeemRemainingToday:3,balance:5,
   items:[{id:'usd-1',label:'余额 $1',detail:'实时到账',kind:'balance',cost_points:20,reward_usd:1}]
  })
  const w1=mountAccount({userId:7});await flushPromises()
  expect(w1.get('.points-redeem-btn').attributes('disabled')).toBeDefined()
  expect(w1.get('.points-redeem-btn').text()).toContain('积分不足')

  api.getPointsRedeemCatalog.mockResolvedValue({
   redeemEnabled:true,redeemAvailable:true,redeemDailyLimit:3,redeemTodayCount:3,redeemRemainingToday:0,balance:100,
   items:[{id:'usd-1',label:'余额 $1',detail:'实时到账',kind:'balance',cost_points:20,reward_usd:1}]
  })
  api.getPoints.mockResolvedValue({...account,balance:100})
  const w2=mountAccount({userId:7});await flushPromises()
  expect(w2.get('.points-redeem-btn').text()).toContain('今日次数已用完')

  api.getPointsRedeemCatalog.mockResolvedValue({
   redeemEnabled:true,redeemAvailable:false,redeemDailyLimit:3,redeemTodayCount:0,redeemRemainingToday:3,balance:100,
   items:[{id:'usd-1',label:'余额 $1',detail:'实时到账',kind:'balance',cost_points:20,reward_usd:1}]
  })
  const w3=mountAccount({userId:7});await flushPromises()
  expect(w3.get('.points-redeem-btn').text()).toContain('暂不可兑换')
 })
})
