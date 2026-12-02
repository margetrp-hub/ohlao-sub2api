import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import type { AccountRequestSample } from '@/api/admin/accountRecentRequests'
import AccountRecentRequests from '../AccountRecentRequests.vue'

enableAutoUnmount(afterEach)
const options = { global: { plugins: [createI18n({ legacy: false, locale: 'zh-CN', messages: {} })], stubs: { PopoverPortal: { template: '<slot />' } } } }
const items: AccountRequestSample[] = [
  { id: 'ok', request_id: 'request-ok', outcome: 'success', model: 'gpt-test', status_code: 200, duration_ms: 1250, reason: '', created_at: '2026-11-14T00:00:00Z' },
  { id: 'unknown', request_id: 'request-unknown', outcome: 'unknown', model: 'claude-test', status_code: null, duration_ms: null, reason: 'ws_outcome_unlinked', created_at: '2026-11-14T00:01:00Z' },
]

describe('compact account request history', () => {
  it('keeps observed outcomes and the latest time while retaining hover and keyboard details', async () => {
    const wrapper = mount(AccountRecentRequests, { ...options, props: { items } })
    expect(wrapper.get('.history-caption').text()).toContain('成功 1/2')
    expect(wrapper.get('.history-caption time').attributes('datetime')).toBe(items[1].created_at)
    const buttons = wrapper.findAll('button.request-block')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].attributes('style')).toContain('grid-column: 9')
    expect(buttons[1].attributes('style')).toContain('grid-column: 10')
    await buttons[0].trigger('mouseenter')
    await flushPromises()
    expect(wrapper.get('.request-sample-popover').text()).toContain('HTTP 200')
    expect(wrapper.get('.request-sample-popover').text()).toContain('1.25s')
    await buttons[1].trigger('focus')
    await flushPromises()
    expect(wrapper.get('.request-sample-popover').text()).toContain('WebSocket 结算与最终结果未关联')
    expect(wrapper.get('.request-sample-popover').text()).toContain('request-unknown')
    expect(buttons[1].attributes('aria-label')).toContain('结果不明')
    await buttons[1].trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('.request-sample-popover').exists()).toBe(false)
  })

  it('distinguishes loading, empty and failed data and exposes retry', async () => {
    const wrapper = mount(AccountRecentRequests, { ...options, props: { loading: true } })
    expect(wrapper.attributes('aria-busy')).toBe('true')
    expect(wrapper.text()).toContain('加载中')
    await wrapper.setProps({ loading: false, error: true })
    expect(wrapper.text()).toContain('记录加载失败')
    await wrapper.get('.history-error button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: false, items: [] })
    expect(wrapper.text()).toContain('近24小时暂无记录')
    expect(wrapper.text()).not.toContain('成功')
  })
})
