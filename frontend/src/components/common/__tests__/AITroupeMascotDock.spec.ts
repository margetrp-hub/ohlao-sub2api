import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import AITroupeMascotDock from '../AITroupeMascotDock.vue'
import { AI_TROUPE_SECRET_CLICKS_REQUIRED, emitAITroupeTopUp } from '@/constants/aiTroupePersonas'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/composables/usePublicTelemetryHealth', () => ({
  usePublicTelemetryHealth: () => ({
    overview: ref(null),
    loading: ref(false),
    error: ref(null),
    lastFetchedAt: ref(0),
    healthState: ref<'healthy' | 'degraded' | 'outage'>('healthy'),
    refresh: vi.fn(),
  }),
}))

describe('AITroupeMascotDock', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
    document.documentElement.classList.remove('matrix-geek-mode')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountDock() {
    return mount(AITroupeMascotDock, {
      attachTo: document.body,
      global: {
        stubs: {
          Teleport: true,
        },
      },
    })
  }

  it('collapses and expands cleanly on click without swallowing events', async () => {
    const wrapper = mountDock()
    await flushPromises()

    expect(wrapper.find('.ai-troupe-expanded').exists()).toBe(true)
    await wrapper.get('.ai-troupe-pill-collapse').trigger('click')
    await flushPromises()

    expect(wrapper.find('.ai-troupe-collapsed-pill').exists()).toBe(true)
    expect(wrapper.get('.ai-troupe-collapsed-pill').text()).toContain('呼出')

    await wrapper.get('.ai-troupe-collapsed-pill').trigger('click')
    await flushPromises()

    expect(wrapper.find('.ai-troupe-expanded').exists()).toBe(true)
    wrapper.unmount()
  })

  it('requires 20 silent clicks per character with zero progress hint and does not leak unlock across members', async () => {
    const wrapper = mountDock()
    await flushPromises()

    const stage = wrapper.get('.ai-troupe-stage')
    // 连点 19 次：零进度提示，不弹窗
    for (let i = 0; i < AI_TROUPE_SECRET_CLICKS_REQUIRED - 1; i++) {
      await stage.trigger('click')
    }
    await flushPromises()
    expect(wrapper.text()).not.toContain('/20')
    expect(wrapper.find('.ai-troupe-theater-modal').exists()).toBe(false)

    // 第 20 次：静默解锁当前角色（哈吉米）隐藏彩蛋放映厅
    await stage.trigger('click')
    await flushPromises()
    expect(wrapper.find('.ai-troupe-theater-modal').exists()).toBe(true)
    expect(wrapper.get('.ai-troupe-theater-title').text()).toContain('哈吉米')

    // 关闭放映厅并切换到 C 妹：绝不继承解锁状态、不自动播放 C 妹隐藏视频
    await wrapper.get('.ai-troupe-theater-close').trigger('click')
    await wrapper.get('.ai-troupe-pill-btn').trigger('click')
    const cards = wrapper.findAll('.ai-troupe-member-card')
    const cmeiCard = cards.find((c) => c.text().includes('C 妹'))!
    await cmeiCard.trigger('click')
    await flushPromises()

    expect(wrapper.find('.ai-troupe-theater-modal').exists()).toBe(false)
    expect(wrapper.find('.ai-troupe-overclock-ring').exists()).toBe(false)

    // 再打开选人面板：C 妹未解锁时绝不显示重温按钮
    await wrapper.get('.ai-troupe-pill-btn').trigger('click')
    expect(wrapper.find('.ai-troupe-rewatch-btn').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sizes the comic cloud width dynamically from line length with safe padding', async () => {
    const wrapper = mountDock()
    await flushPromises()
    const cloudWrap = wrapper.get('.ai-troupe-cloud-wrap')
    const widthStyle = cloudWrap.attributes('style') || ''
    expect(widthStyle).toMatch(/width:\s*(272|304|332)px/)
    wrapper.unmount()
  })

  it('announces exact top-up amount despite concurrent API spend, and avoids fabricating delta on passive balance jumps', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const authStore = useAuthStore(pinia)
    authStore.token = 'test-token'
    authStore.user = { id: 101, email: 'u@example.com', username: 'u', balance: 12.43 } as any

    const wrapper = mount(AITroupeMascotDock, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
        stubs: { Teleport: true },
      },
    })
    await flushPromises()

    // 显式充值 $10.00，但期间并发 API 请求扣了 $0.01，净余额只涨了 $9.99（12.43 -> 22.42）
    emitAITroupeTopUp({ amount: 10, source: 'payment' })
    authStore.user = { ...authStore.user!, balance: 22.42 } as any
    await flushPromises()

    expect(wrapper.text()).toContain('+$10.00')
    expect(wrapper.text()).toContain('$22.42')
    expect(wrapper.text()).not.toContain('+$9.99')
    wrapper.unmount()

    // 被动余额跃升（无显式充值事件）：绝不编造 +$9.99
    const pinia2 = createPinia()
    setActivePinia(pinia2)
    const authStore2 = useAuthStore(pinia2)
    authStore2.token = 'test-token'
    authStore2.user = { id: 102, email: 'u2@example.com', username: 'u2', balance: 12.43 } as any

    const wrapper2 = mount(AITroupeMascotDock, {
      attachTo: document.body,
      global: {
        plugins: [pinia2],
        stubs: { Teleport: true },
      },
    })
    await flushPromises()

    authStore2.user = { ...authStore2.user!, balance: 22.42 } as any
    await flushPromises()

    expect(wrapper2.text()).toContain('$22.42')
    expect(wrapper2.text()).not.toContain('+$9.99')
    wrapper2.unmount()
  })
})
