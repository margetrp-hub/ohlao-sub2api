import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import PearlMembershipSummary from '../PearlMembershipSummary.vue'
const api = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/api/membership', () => ({ getMembership: api.load }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-CN' } }) }))
const tiers = [0,100,500,2000,5000,10000].map((threshold, level) => ({threshold,level,name:['普通会员','青铜会员','白银会员','黄金会员','钻石会员','星耀会员'][level]}))
const value = {currency:'USD',total_consumption:0,tier:tiers[0],next_tier:tiers[1],remaining:100,progress:0,tiers,history_complete:false,history_from:'2026-10-12T00:00:00Z',as_of:'2026-11-11T00:00:00Z'}
const wrappers: ReturnType<typeof mount>[] = []
const open = () => { const wrapper = mount(PearlMembershipSummary,{props:{userId:7},global:{stubs:{RouterLink:{props:['to'],template:'<a :href="to"><slot /></a>'},PearlRollingNumber:{props:['value','prefix'],template:'<span>{{ prefix }}{{ value }}</span>'}}}});wrappers.push(wrapper);return wrapper }
afterEach(()=>{ wrappers.splice(0).forEach(w=>w.unmount());vi.clearAllMocks() })
describe('membership facts and recovery',()=>{
  it('does not invent a level on error and recovers through the visible retry',async()=>{
    api.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(value)
    const wrapper=open();await flushPromises()
    expect(wrapper.find('[data-testid="membership-badge"]').exists()).toBe(false)
    await wrapper.get('[role="alert"] button').trigger('click');await flushPromises()
    expect(wrapper.get('[data-testid="membership-badge"]').text()).toContain('普通会员')
    expect(wrapper.get('[data-testid="membership-total"]').text()).toBe('$0')
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('0')
    expect(wrapper.get('[role="tooltip"]').text()).toContain('已清理的历史尚未计入')
  })
  it('keeps the previous result on refresh failure and displays the terminal tier',async()=>{
    api.load.mockResolvedValueOnce({...value,total_consumption:12000,tier:tiers[5],next_tier:null,remaining:0,progress:1,history_complete:true}).mockRejectedValueOnce(new Error('offline'))
    const wrapper=open();await flushPromises()
    expect(wrapper.get('[data-testid="membership-badge"]').text()).toContain('星耀会员')
    expect(wrapper.text()).toContain('已达最高等级')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    await wrapper.get('[aria-label="刷新会员信息"]').trigger('click');await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('保留上次结果')
    expect(wrapper.get('[data-testid="membership-total"]').text()).toBe('$12000')
  })
  it('cancels stale user requests and cannot show another user response',async()=>{
    let resolve!:(data:unknown)=>void
    api.load.mockImplementationOnce(()=>new Promise(r=>{resolve=r})).mockResolvedValueOnce(value)
    const wrapper=open();const signal=api.load.mock.calls[0][0] as AbortSignal
    await wrapper.setProps({userId:8});await flushPromises()
    expect(signal.aborted).toBe(true)
    resolve({...value,total_consumption:99999,tier:tiers[5]});await flushPromises()
    expect(wrapper.get('[data-testid="membership-total"]').text()).toBe('$0')
  })
})
