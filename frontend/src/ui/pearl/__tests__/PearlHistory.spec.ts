import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import PearlAffiliateRebates from '../components/account/PearlAffiliateRebates.vue'
import AccountRecentRequests from '../components/resources/AccountRecentRequests.vue'
const { getMyRebates } = vi.hoisted(() => ({ getMyRebates:vi.fn() }))
vi.mock('@/api/affiliateRecords', async importOriginal => ({...await importOriginal<typeof import('@/api/affiliateRecords')>(),getMyRebates}))
let wrapper: VueWrapper | undefined
const plugins = () => [createI18n({legacy:false,locale:'zh-CN',messages:{'zh-CN':{}}})]
afterEach(() => wrapper?.unmount())
beforeEach(() => vi.clearAllMocks())
describe('cashback history', () => {
 it('shows real totals and recovers from a failed filter load', async () => {
  getMyRebates.mockResolvedValueOnce({items:[{ledger_id:1,invitee_email:'invitee@example.invalid',rebate_amount:0.0123,source:'other',created_at:'2026-11-10T00:00:00Z',frozen_until:null}],total:44,total_rebate:80.0123,page:1,page_size:20,pages:3,currency:'USD'})
  wrapper=mount(PearlAffiliateRebates,{global:{plugins:plugins(),stubs:{Pagination:true}}})
  await flushPromises()
  expect(wrapper.text()).toContain('$80.0123')
  expect(wrapper.get('tbody').text()).toContain('$0.0123')
  expect(wrapper.get('tbody').text()).toContain('非订单返利')
  getMyRebates.mockRejectedValueOnce(new Error('offline'))
  await wrapper.findAll('input')[0].setValue('2026-11-10')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('加载失败')
  expect(wrapper.text()).not.toContain('$80.0123')
  getMyRebates.mockResolvedValueOnce({items:[],total:0,total_rebate:0,page:1,page_size:20,pages:1,currency:'USD'})
  await wrapper.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('暂无返现记录')
  expect(getMyRebates).toHaveBeenLastCalledWith(expect.objectContaining({start_at:'2026-11-10',page:1}))
  expect(getMyRebates.mock.calls.every(([query]) => !('user_id' in query) && !('inviter_id' in query))).toBe(true)
 })
 it('ignores a slower response for an obsolete filter', async () => {
  let resolve!: (value:unknown)=>void
  getMyRebates.mockReturnValueOnce(new Promise(r => {resolve=r})).mockResolvedValueOnce({items:[],total:3,total_rebate:7,page:1,page_size:20,pages:1,currency:'USD'})
  wrapper=mount(PearlAffiliateRebates,{global:{plugins:plugins(),stubs:{Pagination:true}}})
  await wrapper.findAll('input')[0].setValue('2026-11-10')
  await flushPromises()
  resolve({items:[],total:99,total_rebate:999,page:1,page_size:20,pages:5,currency:'USD'})
  await flushPromises()
  expect(wrapper.get('.rebate-summary').text()).toContain('$7.00')
  expect(wrapper.text()).not.toContain('$999')
 })
})
describe('account request strips', () => {
 it('counts only successes, keeps missing samples neutral and opens a sample on focus', async () => {
  const items = ['success','error','unknown'].map((outcome,index) => ({id:String(index),request_id:'request-'+index,outcome:outcome as 'success'|'error'|'unknown',model:'model',duration_ms:500,status_code:index===1?502:null,reason:index===2?'ws_outcome_unlinked':'',created_at:'2026-11-10T12:00:00Z'}))
  wrapper=mount(AccountRecentRequests,{props:{items},global:{plugins:plugins(),stubs:{PopoverPortal:{template:'<div><slot /></div>'}}}})
  expect(wrapper.text()).toContain('1/3')
  // 空位不再渲染为 .is-empty 节点，而是由条带背景的中性色块占位；3 条样本靠右从第 8 列开始排列，左侧 7 格为空
  const blocks = wrapper.findAll('button.request-block')
  expect(blocks).toHaveLength(3)
  expect(blocks.map(block => (block.element as HTMLElement).style.gridColumn)).toEqual(['8', '9', '10'])
  expect(wrapper.findAll('.is-success')).toHaveLength(1)
  await wrapper.get('button.is-unknown').trigger('focus')
  await flushPromises()
  expect(wrapper.text()).toContain('WebSocket 结算与最终结果未关联')
  await wrapper.setProps({items:[],error:true})
  expect(wrapper.text()).toContain('记录加载失败')
  await wrapper.get('.history-error button').trigger('click')
  expect(wrapper.emitted('retry')).toHaveLength(1)
 })
})
