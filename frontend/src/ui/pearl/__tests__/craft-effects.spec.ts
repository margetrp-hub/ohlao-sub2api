import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { usePearlCraftEffects } from '../composables/usePearlCraftEffects'

let wrapper: ReturnType<typeof mount>

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  wrapper = mount({
    setup() {
      const shell = ref<HTMLElement | null>(null)
      usePearlCraftEffects(shell)
      return { shell }
    },
    template: '<main ref="shell"><div class="period-switch" data-state="foreign"></div></main>',
  }, { attachTo: document.body })
})

afterEach(() => {
  wrapper.unmount()
  vi.unstubAllGlobals()
})

describe('Pearl segmented controls', () => {
  it('tracks a dynamically mounted aria-pressed group and disconnects it on removal', async () => {
    const group = document.createElement('div')
    group.className = 'chart-modes'
    const buttons = [2, 32].map((left, index) => {
      const button = document.createElement('button')
      button.setAttribute('aria-pressed', String(index === 0))
      button.getBoundingClientRect = () => new DOMRect(left, 0, 28, 28)
      group.append(button)
      return button
    })
    wrapper.element.append(group)
    await flushPromises()
    expect(group.dataset.indicatorReady).toBe('true')
    expect(group.style.getPropertyValue('--ui-tab-indicator-x')).toBe('2.00px')
    buttons[0].setAttribute('aria-pressed', 'false')
    buttons[1].setAttribute('aria-pressed', 'true')
    await flushPromises()
    expect(group.style.getPropertyValue('--ui-tab-indicator-x')).toBe('32.00px')
    expect(group.style.getPropertyValue('--ui-tab-indicator-w')).toBe('28.00px')
    group.remove()
    await flushPromises()
    expect(group.dataset.indicatorReady).toBeUndefined()
    expect(group.dataset.state).toBeUndefined()
  })

  it('does not claim a control already managed by another component', () => {
    const existing = wrapper.get('.period-switch')
    expect(existing.attributes('data-state')).toBe('foreign')
    expect(existing.attributes('data-pearl-segment')).toBeUndefined()
  })
})
