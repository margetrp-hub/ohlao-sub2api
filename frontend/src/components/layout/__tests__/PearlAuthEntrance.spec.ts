import { defineComponent, h, nextTick, ref } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMediaQuery } from '@vueuse/core'
import PearlAuthLayout from '@/ui/pearl/components/header/PearlAuthLayout.vue'

vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { site_subtitle: 'Subtitle' }, fetchPublicSettings: vi.fn() }) }))
vi.mock('@/theme/ui-theme-registry', () => ({ useUiTheme: vi.fn() }))
vi.mock('@/ui/public/siteConfig', async () => {
  const { ref } = await import('vue')
  return { usePublicSite: () => ({ name: ref('Sub2API'), logo: ref('') }) }
})
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ locale: { value: 'en' } }) }))
vi.mock('@vueuse/core', async () => {
  const { ref } = await import('vue')
  const actual = await vi.importActual<typeof import('@vueuse/core')>('@vueuse/core')
  const reduced = ref(false)
  return { ...actual, useMediaQuery: () => reduced }
})

const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const calls: { element: Element; options: KeyframeAnimationOptions; cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }[] = []
const originalAnimate = Element.prototype.animate
enableAutoUnmount(afterEach)
beforeEach(() => {
  reduced.value = false
  calls.length = 0
  Element.prototype.animate = function (_frames, options) {
    const cancel = vi.fn()
    const pause = vi.fn()
    calls.push({ element: this, options: options as KeyframeAnimationOptions, cancel, pause })
    return { cancel, pause, onfinish: null } as unknown as Animation
  }
})
afterEach(() => { Element.prototype.animate = originalAnimate })

function authPage() {
  const ready = ref(false)
  const error = ref('')
  const wrapper = mount(defineComponent({
    setup: () => () => h(PearlAuthLayout, {}, {
      default: () => [
        h('h2', { class: 'pearl-auth-heading' }, 'Sign in'),
        h('form', { class: 'pearl-auth-form' }, [
          h('div', { class: 'pearl-auth-field', id: 'email-field' }, [h('input')]),
          ready.value && h('div', { class: 'pearl-auth-agreement' }, 'Terms'),
          h('button', { id: 'submit' }, 'Sign in'),
          error.value && h('div', { class: 'pearl-auth-notice' }, error.value),
        ]),
        ready.value && h('div', { class: 'pearl-auth-alternatives' }, [h('button', { id: 'oauth' }, 'OAuth')]),
        ready.value && h('footer', { class: 'pearl-auth-footer' }, [h('a', { href: '/register' }, 'Register')]),
      ],
    }),
  }), {
    global: { stubs: { LocaleSwitcher: true, PearlAppearance: true, PearlTypewriter: true, PearlAuthMedia: true, PearlAuthPlatforms: true, PearlPointerTrail: true, PearlBrandMark: true } },
  })
  return { wrapper, ready, error }
}

describe('authentication entrance lifecycle', () => {
  it('stages the form in reading order and adds async controls without replaying existing content', async () => {
    const { wrapper, ready, error } = authPage()
    const heading = calls.find(call => call.element.classList.contains('pearl-auth-heading'))!
    const email = calls.find(call => call.element.id === 'email-field')!
    const submit = calls.find(call => call.element.id === 'submit')!
    expect(Number(email.options.delay)).toBeGreaterThan(Number(heading.options.delay))
    expect(Number(submit.options.delay)).toBeGreaterThan(Number(email.options.delay))
    ready.value = true
    await nextTick()
    expect(calls.filter(call => call.element.classList.contains('pearl-auth-agreement'))).toHaveLength(1)
    expect(calls.filter(call => call.element.id === 'oauth')).toHaveLength(1)
    expect(calls.filter(call => call.element.id === 'email-field')).toHaveLength(1)
    const afterReady = calls.length
    error.value = 'Retry your password'
    await wrapper.get('input').setValue('person@example.com')
    await nextTick()
    expect(calls).toHaveLength(afterReady)
  })

  it.each(['click', 'keydown'])('reveals everything immediately on %s and never restarts after interaction', async event => {
    const { wrapper, ready } = authPage()
    const started = calls.length
    await wrapper.get('input').trigger(event)
    expect(calls.every(call => call.cancel.mock.calls.length === 1)).toBe(true)
    ready.value = true
    await nextTick()
    expect(calls).toHaveLength(started)
    expect(wrapper.find('#oauth').exists()).toBe(true)
  })

  it('holds the pressed control in place until its click can activate', async () => {
    const { wrapper } = authPage()
    await wrapper.get('input').trigger('pointerdown')
    expect(calls.every(call => call.pause.mock.calls.length === 1)).toBe(true)
    expect(calls.every(call => call.cancel.mock.calls.length === 0)).toBe(true)
    window.dispatchEvent(new Event('pointerup'))
    await wrapper.get('input').trigger('click')
    expect(calls.every(call => call.cancel.mock.calls.length === 1)).toBe(true)
  })

  it('shows final content under reduced motion and cancels active entrance when preference changes', async () => {
    reduced.value = true
    const first = authPage()
    expect(calls).toHaveLength(0)
    reduced.value = false
    first.ready.value = true
    await nextTick()
    expect(calls).toHaveLength(0)
    first.wrapper.unmount()
    reduced.value = false
    const second = authPage()
    expect(calls.length).toBeGreaterThan(0)
    reduced.value = true
    await nextTick()
    expect(calls.every(call => call.cancel.mock.calls.length === 1)).toBe(true)
    reduced.value = false
    second.ready.value = true
    const started = calls.length
    await nextTick()
    expect(calls).toHaveLength(started)
  })

  it('releases unfinished animations when navigating away', () => {
    const { wrapper } = authPage()
    wrapper.unmount()
    expect(calls.every(call => call.cancel.mock.calls.length === 1)).toBe(true)
  })
})
