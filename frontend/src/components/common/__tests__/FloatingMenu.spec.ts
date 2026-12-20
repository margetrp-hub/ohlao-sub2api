import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import FloatingMenu from '../FloatingMenu.vue'

describe('FloatingMenu', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('teleports menu panel to document.body with fixed positioning and flips upward near bottom edge', async () => {
    const anchor = document.createElement('button')
    document.body.appendChild(anchor)
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true })

    anchor.getBoundingClientRect = () =>
      ({
        top: 660,
        bottom: 692,
        left: 1180,
        right: 1260,
        width: 80,
        height: 32,
        x: 1180,
        y: 660,
        toJSON: () => ({}),
      }) as DOMRect

    const wrapper = mount(FloatingMenu, {
      props: {
        open: true,
        anchor,
        align: 'right',
        menuClass: 'test-floating-panel',
      },
      slots: {
        default: '<button type="button" role="menuitem">Edit</button>',
      },
      attachTo: document.body,
    })

    await nextTick()
    const panel = document.body.querySelector<HTMLElement>('[data-floating-menu-panel="true"]')
    expect(panel).not.toBeNull()
    expect(panel!.parentElement).toBe(document.body)
    expect(panel!.style.position).toBe('fixed')
    expect(panel!.classList.contains('test-floating-panel')).toBe(true)
    // Near bottom edge (692px of 720px), it must flip above anchor (< 660px)
    expect(parseFloat(panel!.style.top)).toBeLessThan(660)

    // Escape closes the menu
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.unmount()
  })

  it('dismisses on outside click while ignoring clicks inside anchor or panel', async () => {
    const anchor = document.createElement('button')
    const outside = document.createElement('div')
    document.body.append(anchor, outside)

    const wrapper = mount(FloatingMenu, {
      props: {
        open: true,
        anchor,
      },
      slots: {
        default: '<button type="button" data-test="inside-item">Inside</button>',
      },
      attachTo: document.body,
    })

    await nextTick()
    await Promise.resolve()

    const inside = document.body.querySelector<HTMLElement>('[data-test="inside-item"]')!
    inside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    anchor.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(wrapper.emitted('close')).toBeUndefined()

    outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.unmount()
  })
})
