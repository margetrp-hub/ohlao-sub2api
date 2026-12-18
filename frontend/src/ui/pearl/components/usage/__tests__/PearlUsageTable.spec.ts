import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { AdminUsageLog } from '@/types'
import PearlUsageTable from '../PearlUsageTable.vue'
import UsageMetricPopover from '../UsageMetricPopover.vue'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showSuccess: vi.fn(), showError: vi.fn() }) }))
vi.mock('@/utils/ipGeoLookup', () => ({ getEntry: () => ({ status: 'idle' }), fetchBatch: vi.fn() }))
vi.mock('vue-i18n', async () => ({
  ...await vi.importActual<typeof import('vue-i18n')>('vue-i18n'),
  useI18n: () => ({ t: (key: string) => key }),
}))

const wrappers: VueWrapper[] = []
const DataTableStub = {
  props: ['data'],
  emits: ['sort'],
  template: `<div><div v-for="row in data" :key="row.id">
    <slot name="cell-account" :row="row" />
    <slot name="cell-reasoning_effort" :row="row" />
    <slot name="cell-scheduling_trace" :row="row" />
    <slot name="cell-upstream_request_id" :row="row" />
    <slot name="cell-group" :row="row" />
    <slot name="cell-tokens" :row="row" />
    <slot name="cell-cost" :row="row" />
    <slot name="cell-latency" :row="row" />
    <slot name="cell-endpoint" :row="row" />
  </div></div>`,
}
const row = {
  id: 12, request_id: 'req-pearl-test', model: 'Claude Sonnet', group_id: 71,
  group: { id: 71, name: 'Claude Pro', platform: 'anthropic' },
  input_tokens: 100, output_tokens: 200, cache_creation_tokens: 30, cache_read_tokens: 70,
  cache_creation_5m_tokens: 10, cache_creation_1h_tokens: 20, cache_ttl_overridden: false,
  input_cost: .01, output_cost: .02, cache_creation_cost: .003, cache_read_cost: .007,
  total_cost: .04, actual_cost: .12345678, rate_multiplier: .5,
  account_rate_multiplier: 3, account_stats_cost: 2.88,
  duration_ms: 20000, first_token_ms: 10000, image_count: 0, image_input_tokens: 0, image_output_tokens: 0,
  billing_mode: 'token', request_type: 'stream', stream: true,
  inbound_endpoint: '/v1/messages', upstream_endpoint: '/internal/provider-path',
} as unknown as AdminUsageLog

function renderTable(options: { admin?: boolean; record?: AdminUsageLog } = {}) {
  const wrapper = mount(PearlUsageTable, {
    attachTo: document.body,
    props: {
      data: [options.record || row], columns: [{ key: 'tokens', label: 'Tokens' }],
      showAdminRouting: options.admin, showAccountBilling: options.admin ?? false, showUpstreamEndpoint: options.admin ?? false,
    },
    global: { stubs: { DataTable: DataTableStub, Icon: true, PlatformIcon: true, EmptyState: true, IpGeoCell: true } },
  })
  wrappers.push(wrapper)
  return wrapper
}
async function openDetail(wrapper: VueWrapper, label: string) {
  const button = wrapper.findAll('button.pearl-usage-info').find(item => item.attributes('aria-label')?.includes(label))
  expect(button).toBeDefined()
  await button!.trigger('click')
  await nextTick()
  await flushPromises()
  await vi.waitFor(() => expect(document.querySelector('.pearl-usage-popover')).not.toBeNull())
  return document.querySelector('.pearl-usage-popover') as HTMLElement
}
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  document.body.innerHTML = ''
})

describe('Pearl usage records keep production accounting boundaries', () => {
  it('shows OpenAI cache write lifetimes without inventing Anthropic buckets', async () => {
    const wrapper = renderTable({ record: { ...row, cache_creation_tokens: 1500,
      cache_creation_5m_tokens: 0, cache_creation_1h_tokens: 0,
      cache_creation_30m_tokens: 400, cache_creation_12h_tokens: 1100 } })
    expect(wrapper.text()).toContain('12h')
    const detail = await openDetail(wrapper, 'usage.tokenDetails')
    expect(detail.textContent).toContain('30m')
    expect(detail.textContent).toContain('12h')
    expect(detail.textContent).toContain('400')
    expect(detail.textContent).toContain('1,100')
    expect(detail.textContent).not.toContain('cacheCreation5mTokens')
    expect(detail.textContent).not.toContain('cacheCreation1hTokens')
  })

  it('only shows Persistent mapping to administrators even if passed an admin record', () => {
    const record = { ...row, reasoning_effort: 'persistent', upstream_reasoning_effort: 'high' }
    for (const admin of [false, true]) {
      const cell = renderTable({ admin, record }).get('[data-testid="reasoning-effort-cell"]')
      expect(cell.text()).toBe(admin ? 'Persistent↳High' : 'Persistent')
    }
  })

  it('only renders account and scheduling details with explicit admin routing access', async () => {
    const record = { ...row, account_id: 77331, account: { id: 77331, name: 'internal-owner' }, upstream_request_id: 'internal-upstream',
      scheduling_trace: { id: '112233445566778899aabbcc', source: 'header', hit: false, started_at: '2026-12-01T00:00:00Z', queue_ms: 2, selection_ms: 1 } }
    const customer = renderTable({ record })
    const admin = renderTable({ admin: true, record })
    for (const field of ['112233445566', 'internal-owner', 'internal-upstream', '77331', 'admin.usage.affinity.miss']) {
      expect(customer.html()).not.toContain(field)
      expect(admin.text()).toContain(field)
    }
    await admin.get('button[title="112233445566778899aabbcc"]').trigger('click')
    expect(admin.emitted('sessionClick')?.[0]).toEqual([record])
  })

  it('opens exact customer charges without exposing account billing or upstream endpoints', async () => {
    const wrapper = renderTable()
    const detail = await openDetail(wrapper, 'usage.costDetails')
    expect(detail.textContent).toContain('$0.12345678')
    expect(detail.querySelector('.pearl-usage-popover-description')).toBeNull()
    expect(detail.textContent).not.toContain('usage.accountMultiplier')
    expect(detail.textContent).not.toContain('usage.accountBilled')
    expect(detail.textContent).not.toContain('usage.accountCostBase')
    expect(wrapper.find('.usage-account-cost').exists()).toBe(false)
    expect(detail.textContent).not.toContain('$8.64000000')
    expect(wrapper.text()).not.toContain('/internal/provider-path')
  })

  it('keeps the existing administrator account billing formula', async () => {
    const wrapper = renderTable({ admin: true })
    const detail = await openDetail(wrapper, 'usage.costDetails')
    expect(wrapper.get('.usage-account-cost').text()).toBe('usage.accountBilled $8.640000')
    expect(detail.textContent).toContain('usage.accountCostBase')
    expect(detail.textContent).toContain('$2.88000000')
    expect(detail.textContent).toContain('usage.accountBilled')
    expect(detail.textContent).toContain('$8.64000000')
    expect(wrapper.text()).toContain('/internal/provider-path')
  })

  it.each([1, 0])('keeps user spend unchanged for an account cost multiplier of %s', async multiplier => {
    const wrapper = renderTable({ admin: true, record: { ...row, account_stats_cost: null, account_rate_multiplier: multiplier } })
    const detail = await openDetail(wrapper, 'usage.costDetails')
    expect(detail.textContent).not.toContain('usage.accountCostBase')
    expect(wrapper.get('.usage-account-cost').text()).toBe(`usage.accountBilled $${(.04 * multiplier).toFixed(6)}`)
    expect(detail.textContent).toContain('$0.12345678')
  })

  it('adds independent cache quantities once, preserving TTL breakdowns', async () => {
    const wrapper = renderTable()
    const detail = await openDetail(wrapper, 'usage.tokenDetails')
    expect(detail.textContent).toContain('admin.usage.cacheCreation5mTokens')
    expect(detail.textContent).toContain('admin.usage.cacheCreation1hTokens')
    const total = [...detail.querySelectorAll('.border-t')].find(item => item.textContent?.includes('usage.totalTokens'))
    expect(total?.textContent?.replace(/\s/g, '')).toContain('usage.totalTokens400')
    expect(detail.textContent).toContain('缓存读取 ÷（未缓存输入 + 缓存创建 + 缓存读取）× 100%')
    expect(detail.textContent).toContain('70 ÷ (100 + 30 + 70) × 100%')
    expect(detail.querySelector('.usage-token-cache-detail strong')?.textContent).toBe('35%')
  })

  it.each([false, true])('shows cache rate beside the cache quantities for admin=%s', admin => {
    const wrapper = renderTable({ admin })
    expect(wrapper.get('.usage-token-cache-rate b').text()).toBe('35%')
  })

  it('distinguishes absent and zero cache denominators from known uncached input', async () => {
    const incomplete = { ...row, cache_creation_tokens: undefined } as unknown as AdminUsageLog
    const wrapper = renderTable({ record: incomplete })
    expect(wrapper.get('.usage-token-cache-rate b').text()).toBe('—')
    await wrapper.setProps({ data: [{ ...row, input_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0 }] })
    expect(wrapper.get('.usage-token-cache-rate b').text()).toBe('—')
    await wrapper.setProps({ data: [{ ...row, input_tokens: 100, cache_creation_tokens: 0, cache_read_tokens: 0 }] })
    expect(wrapper.get('.usage-token-cache-rate b').text()).toBe('0%')
  })

  it('shows exact milliseconds and uses the official full-duration output speed', async () => {
    const wrapper = renderTable()
    const detail = await openDetail(wrapper, '响应表现')
    expect(detail.textContent).toContain('20,000 ms · 20.000 s')
    expect(detail.textContent).toContain('10.0 tok/s')
    expect(detail.textContent).not.toContain('20.0 tok/s')
  })

  it('keeps missing duration unknown and uses actual group identity', async () => {
    const wrapper = renderTable({ record: { ...row, duration_ms: null, first_token_ms: null } })
    expect(wrapper.find('[data-testid="output-tps"]').text()).toBe('—')
    const badge = wrapper.findComponent({ name: 'PearlGroupBadge' })
    expect(badge.props()).toMatchObject({ groupId: 71, name: 'Claude Pro', platform: 'anthropic' })
    const detail = await openDetail(wrapper, '响应表现')
    expect(detail.textContent).not.toContain('0.000 s')
    expect(detail.textContent).toContain('—')
  })

  it('hides redundant first-token row for non-stream sync requests without TTFT', async () => {
    const wrapper = mount(PearlUsageTable, {
      attachTo: document.body,
      props: {
        data: [{ ...row, request_type: 'sync', stream: false, first_token_ms: null, duration_ms: 2520, output_tokens: 75 } as unknown as AdminUsageLog],
        columns: [{ key: 'latency', label: 'Latency' }],
        showAccountBilling: false,
        showUpstreamEndpoint: false,
      },
      global: { stubs: { DataTable: DataTableStub, Icon: true, PlatformIcon: true, EmptyState: true, IpGeoCell: true } },
    })
    wrappers.push(wrapper)
    expect(wrapper.text()).not.toContain('usage.latencyFirstToken')
    expect(wrapper.text()).toContain('2.52s')
    const detail = await openDetail(wrapper, '响应表现')
    expect(detail.textContent).not.toContain('usage.latencyFirstToken')
    expect(detail.textContent).toContain('2,520 ms')
    expect(detail.textContent).toContain('29.8 tok/s')
  })

  it('forwards server sorting unchanged', () => {
    const wrapper = renderTable()
    wrapper.findComponent(DataTableStub).vm.$emit('sort', 'actual_cost', 'desc')
    expect(wrapper.emitted('sort')).toEqual([['actual_cost', 'desc']])
  })

  it('opens Token, cost and performance details on hover with a single consistent surface', async () => {
    const wrapper = renderTable()
    for (const [label, detailText] of [['usage.tokenDetails', '缓存率'], ['usage.costDetails', '$0.12345678'], ['响应表现', '20,000 ms']]) {
      const button = wrapper.findAll('button.pearl-usage-info').find(item => item.attributes('aria-label')?.includes(label))
      expect(button).toBeDefined()
      await button!.trigger('pointerenter', { pointerType: 'mouse' })
      await flushPromises()
      await vi.waitFor(() => expect(document.querySelectorAll('.pearl-usage-popover')).toHaveLength(1))
      expect(document.querySelector('.pearl-usage-popover')?.textContent).toContain(detailText)
    }
  })
})

describe('metric detail keyboard recovery', () => {
  it('opens from an actual button and restores focus after closing or Escape', async () => {
    const wrapper = mount(UsageMetricPopover, { attachTo: document.body, props: { title: '精确详情' }, slots: { default: '0.12345678 USD' } })
    wrappers.push(wrapper)
    const trigger = wrapper.get('button.pearl-usage-info')
    expect(trigger.attributes('type')).toBe('button')
    ;(trigger.element as HTMLButtonElement).focus()
    await trigger.trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('.pearl-usage-popover')).not.toBeNull())
    ;(document.querySelector('.pearl-usage-popover-close') as HTMLButtonElement).click()
    await flushPromises()
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger.element))
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    await flushPromises()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await vi.waitFor(() => expect(trigger.attributes('aria-expanded')).toBe('false'))
    expect(document.activeElement).toBe(trigger.element)
  })
})
