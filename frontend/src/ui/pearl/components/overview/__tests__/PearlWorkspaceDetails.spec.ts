import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh/dashboard'
import type { UserDashboardStats } from '@/api/usage'
import type { PlatformQuotaItem } from '@/types'
import PearlWorkspaceDetails from '../PearlWorkspaceDetails.vue'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const mountDetails = (props: { stats: UserDashboardStats; simple: boolean; platformQuotas: PlatformQuotaItem[] | null }) =>
  mount(PearlWorkspaceDetails, { props, global: { plugins: [i18n] } })

const stats = { total_actual_cost: 12, today_actual_cost: 3, total_input_tokens: 100, total_output_tokens: 50, total_cache_creation_tokens: 20, total_cache_read_tokens: 30, today_input_tokens: 10, today_output_tokens: 5, today_cache_creation_tokens: 2, today_cache_read_tokens: 3, total_cost: 25, average_duration_ms: 2500, by_platform: [{ platform: 'openai', total_actual_cost: 10, today_actual_cost: 2, total_requests: 8, total_tokens: 200 }] } as UserDashboardStats
const quota = (platform: PlatformQuotaItem['platform'], daily: number | null): PlatformQuotaItem => ({ platform, daily_limit_usd: daily, weekly_limit_usd: null, monthly_limit_usd: null, daily_usage_usd: 3, weekly_usage_usd: 3, monthly_usage_usd: 3 })

describe('Pearl workspace detailed accounting', () => {
  it('preserves unattributed platform deductions as other instead of dropping the difference', () => {
    const wrapper = mountDetails({ stats, simple: false, platformQuotas: [] })
    const cards = wrapper.findAll('.workspace-platforms article')
    expect(cards).toHaveLength(2)
    expect(cards[1].text()).toContain('其他')
    expect(cards[1].text()).toContain('$2.0000')
    expect(cards[1].text()).toContain('今日 $1.0000')
  })

  it('keeps explicit zero limits disabled and includes configured quota-only platforms', () => {
    const wrapper = mountDetails({ stats, simple: false, platformQuotas: [quota('anthropic', 0), quota('gemini', null)] })
    expect(wrapper.text()).toContain('Claude')
    expect(wrapper.text()).toContain('已禁用')
    expect(wrapper.text()).not.toContain('Gemini')
  })

  it('hides all billing and platform quotas in simple mode', () => {
    const wrapper = mountDetails({ stats, simple: true, platformQuotas: [quota('anthropic', 100)] })
    expect(wrapper.find('.workspace-platforms').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('$')
    expect(wrapper.text()).toContain('累计输入 / 输出')
  })
})
