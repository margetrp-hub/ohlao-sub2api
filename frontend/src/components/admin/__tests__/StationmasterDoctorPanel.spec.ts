import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import StationmasterDoctorPanel from '../StationmasterDoctorPanel.vue'

const { getDoctorMock } = vi.hoisted(() => ({
  getDoctorMock: vi.fn()
}))

vi.mock('@/api/admin/antiBanDoctor', () => ({
  getAntiBanDoctor: getDoctorMock
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
    locale: ref('zh-CN')
  })
}))

describe('StationmasterDoctorPanel', () => {
  beforeEach(() => {
    getDoctorMock.mockReset()
  })

  it('renders anti-ban score, critical issues and jump button', async () => {
    const pushMock = vi.fn()
    getDoctorMock.mockResolvedValueOnce({
      score: 45,
      grade: 'critical',
      checked_at: '2026-12-02T01:00:00Z',
      summary: {
        total_active_accounts: 5,
        oauth_without_proxy_count: 2,
        high_density_proxy_count: 1,
        oauth_without_tls_count: 1,
        isolated_or_cooldown_count: 0,
        error_accounts_count: 0,
        active_groups_count: 1
      },
      checks: [
        {
          id: 'oauth_direct_no_proxy',
          severity: 'critical',
          category: 'anti_ban',
          title_zh: '2 个活跃 OAuth 账号未绑定代理',
          title_en: '2 active OAuth accounts missing proxy',
          detail_zh: '机房直连易触发风控',
          detail_en: 'Direct IP risks bans',
          action_label_zh: '去账号管理绑定代理',
          action_label_en: 'Bind Proxies',
          action_route: '/admin/accounts',
          affected_items: ['#1 claude-a (anthropic)', '#2 codex-b (openai)']
        }
      ]
    })

    const wrapper = mount(StationmasterDoctorPanel, {
      global: {
        mocks: {
          $router: { push: pushMock }
        }
      }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('45 分')
    expect(wrapper.text()).toContain('2 个活跃 OAuth 账号未绑定代理')
    expect(wrapper.text()).toContain('#1 claude-a (anthropic)')

    await wrapper.get('[data-test="doctor-action-btn"]').trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/admin/accounts')
  })

  it('starts collapsed when collapsible prop is enabled and expands on toggle', async () => {
    getDoctorMock.mockResolvedValueOnce({
      score: 88,
      grade: 'good',
      checked_at: '2026-12-02T01:00:00Z',
      summary: {
        total_active_accounts: 3,
        oauth_without_proxy_count: 0,
        high_density_proxy_count: 1,
        oauth_without_tls_count: 0,
        isolated_or_cooldown_count: 0,
        error_accounts_count: 0,
        active_groups_count: 2
      },
      checks: [
        {
          id: 'proxy_density',
          severity: 'warning',
          category: 'anti_ban',
          title_zh: '1 个代理绑号超过 3 个',
          title_en: '1 dense proxy',
          detail_zh: '建议分散代理节点',
          detail_en: 'Spread accounts across proxies',
          action_label_zh: '查看代理',
          action_label_en: 'View Proxies',
          action_route: '/admin/proxies'
        }
      ]
    })

    const wrapper = mount(StationmasterDoctorPanel, {
      props: { collapsible: true }
    })
    await flushPromises()

    expect(wrapper.text()).toContain('88 分')
    expect(wrapper.text()).toContain('建议优化 1 项')
    expect(wrapper.text()).not.toContain('1 个代理绑号超过 3 个')

    await wrapper.get('[data-test="doctor-toggle-btn"]').trigger('click')
    expect(wrapper.text()).toContain('1 个代理绑号超过 3 个')
    expect(wrapper.text()).toContain('查看代理')
  })
})
