<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { RouterView } from 'vue-router'
import { ArrowUpRight } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import PearlAppearance from '../PearlAppearance.vue'
import PearlTypewriter from '../primitives/PearlTypewriter.vue'
import PearlBrandMark from '../brand/PearlBrandMark.vue'
import PearlAuthMedia from '../auth/PearlAuthMedia.vue'
import PearlAuthPlatforms from '../auth/PearlAuthPlatforms.vue'
import PearlPointerTrail from '../auth/PearlPointerTrail.vue'
import { resolvePublicWebsiteUrl } from '../../brand'
import '../auth/auth.css'
import { usePublicSite } from '@/ui/public/siteConfig'
import { useUiTheme } from '@/theme/ui-theme-registry'

const props = defineProps<{ routeKey?: string }>()
const { locale } = useI18n()
const appStore = useAppStore()
useUiTheme()
const { name: siteName, logo } = usePublicSite()
const logoFailed = ref(false)
const websiteUrl = computed(() => resolvePublicWebsiteUrl())
const subtitle = computed(() => appStore.cachedPublicSettings?.site_subtitle?.trim() || '')
const websiteLabel = computed(() => String(locale?.value || 'en').startsWith('zh') ? '返回官网' : 'Visit website')
watch(logo, () => { logoFailed.value = false })

const shell = ref<HTMLElement>()
const formSurface = ref<HTMLElement>()
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const entrance: Animation[] = []
const revealed = new WeakSet<HTMLElement>()
let identityEntranceStarted = 0
let formEntranceStarted = 0
let entranceInterrupted = false
let pointerReleaseFrame: number | undefined
function pauseEntrance() {
  if (!entrance.length) return
  entrance.forEach(animation => animation.pause())
  window.addEventListener('pointerup', releaseEntrance, { once: true })
  window.addEventListener('pointercancel', finishEntrance, { once: true })
}
function releaseEntrance() {
  // Let the click reach the pressed target before restoring its final position.
  pointerReleaseFrame = requestAnimationFrame(finishEntrance)
}
function finishEntrance() {
  window.removeEventListener('pointerup', releaseEntrance)
  window.removeEventListener('pointercancel', finishEntrance)
  if (pointerReleaseFrame !== undefined) cancelAnimationFrame(pointerReleaseFrame)
  pointerReleaseFrame = undefined
  entranceInterrupted = true
  entrance.splice(0).forEach(animation => animation.cancel())
}
function revealNewItems() {
  if (entranceInterrupted || reducedMotion.value || !shell.value || typeof Element.prototype.animate !== 'function') return
  // 左右两栏分别独立计时：异步懒加载的 LoginView / RegisterView 挂载晚于外壳时，
  // 表单序列从自身首次出现时开始计时，避免 elapsed 把首屏错峰延迟扣成 0ms。
  const sequences = [
    '.pearl-auth-identity-copy > *, .pearl-auth-platforms-heading, .pearl-auth-platforms-window',
    '.pearl-auth-heading, .pearl-auth-form > :not(.pearl-auth-notice):not(.pearl-auth-captcha), .pearl-auth-alternatives > *, .pearl-auth-footer',
  ]
  sequences.forEach((selector, seqIndex) => {
    const matched = Array.from(shell.value!.querySelectorAll<HTMLElement>(selector))
    if (!matched.length) return
    const now = performance.now()
    if (seqIndex === 0 && identityEntranceStarted === 0) identityEntranceStarted = now
    if (seqIndex === 1 && formEntranceStarted === 0) formEntranceStarted = now
    const seqElapsed = now - (seqIndex === 0 ? identityEntranceStarted : formEntranceStarted)
    matched.forEach((element, index) => {
      if (revealed.has(element)) return
      revealed.add(element)
      // Explicit slots keep late settings from putting the submit button ahead
      // of consent or the footer ahead of optional sign-in methods.
      const step = Number(element.dataset.authEntranceStep ?? index)
      const animation = element.animate([
        { opacity: 0, transform: 'translateY(24px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], {
        duration: 520,
        delay: Math.max(0, Math.min(step * 110, 770) - seqElapsed),
        easing: 'cubic-bezier(.16,1,.3,1)',
        fill: 'backwards',
      })
      animation.onfinish = () => {
        animation.cancel()
        const activeIndex = entrance.indexOf(animation)
        if (activeIndex !== -1) entrance.splice(activeIndex, 1)
      }
      entrance.push(animation)
    })
  })
}
onMounted(() => {
  void appStore.fetchPublicSettings()
  if (reducedMotion.value) { finishEntrance(); return }
  revealNewItems()
})
// The scene survives auth navigation. Right-hand form items stagger in cleanly
// one by one while the backdrop stays steady and private inputs unmount cleanly.
watch(() => props.routeKey, async (_next, _previous, onCleanup) => {
  const previousTop = formSurface.value!.getBoundingClientRect().top
  finishEntrance()
  let cancelled = false
  onCleanup(() => { cancelled = true; finishEntrance() })
  await nextTick()
  if (cancelled || reducedMotion.value || typeof Element.prototype.animate !== 'function') return
  const surface = formSurface.value!
  // 切到注册/登录/找回密码时，按实际 DOM 顺序逐项从容错峰浮现（640ms / 115ms 间隔，与首屏 520ms 与容器 320ms 区分）
  const items = surface.querySelectorAll<HTMLElement>(
    '.pearl-auth-heading, .pearl-auth-form > :not(.pearl-auth-notice):not(.pearl-auth-captcha), .pearl-auth-alternatives > *, .pearl-auth-footer'
  )
  items.forEach((element, index) => {
    const itemAnim = element.animate([
      { opacity: 0, transform: 'translateY(24px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], {
      duration: 640,
      delay: Math.min(index * 115, 805),
      easing: 'cubic-bezier(.16,1,.3,1)',
      fill: 'backwards',
    })
    itemAnim.onfinish = () => {
      itemAnim.cancel()
      const idx = entrance.indexOf(itemAnim)
      if (idx !== -1) entrance.splice(idx, 1)
    }
    entrance.push(itemAnim)
  })
  const animation = surface.animate([
    { opacity: 1, transform: `translateY(${previousTop - surface.getBoundingClientRect().top}px)` },
    { opacity: 1, transform: 'translateY(0)' },
  ], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' })
  animation.onfinish = () => {
    animation.cancel()
    const idx = entrance.indexOf(animation)
    if (idx !== -1) entrance.splice(idx, 1)
  }
  entrance.push(animation)
})
onUpdated(revealNewItems)
watch(reducedMotion, reduced => { if (reduced) finishEntrance() })
onBeforeUnmount(finishEntrance)
</script>

<template>
  <div ref="shell" class="pearl-ui pearl-auth-shell" @pointerdown.capture="pauseEntrance" @click.capture="finishEntrance" @keydown.capture="finishEntrance">
    <header class="pearl-auth-toolbar">
      <a class="pearl-auth-wordmark" :href="websiteUrl" :title="siteName">
        <img v-if="logo && !logoFailed" :src="logo" alt="" width="32" height="32" @error="logoFailed = true" />
        <span v-else class="pearl-auth-logo-fallback"><PearlBrandMark /></span>
        <span>{{ siteName }}</span>
      </a>
      <div class="pearl-auth-preferences">
        <a :href="websiteUrl" class="pearl-auth-website" :aria-label="websiteLabel" :title="websiteLabel"><span>{{ websiteLabel }}</span><ArrowUpRight :size="14" aria-hidden="true" /></a>
        <PearlAppearance compact /><LocaleSwitcher segmented />
      </div>
    </header>
    <main class="pearl-auth-frame">
      <aside class="pearl-auth-identity" :aria-label="siteName">
        <PearlAuthMedia />
        <div class="pearl-auth-identity-copy">
          <span class="pearl-auth-identity-rule" aria-hidden="true" />
          <h1><PearlTypewriter :text="siteName" /></h1>
          <p v-if="subtitle">{{ subtitle }}</p>
        </div>
        <PearlAuthPlatforms />
        <PearlPointerTrail />
      </aside>
      <div class="pearl-auth-form-region">
        <div ref="formSurface" class="pearl-auth-switch">
          <slot><RouterView v-slot="{ Component }"><component :is="Component" @vue:updated="revealNewItems" /></RouterView></slot>
        </div>
      </div>
    </main>
  </div>
</template>

<style>
.pearl-auth-shell{--auth-input-surface:var(--pearl-field,var(--surface));position:relative;isolation:isolate;min-height:100dvh;display:flex;flex-direction:column;background:var(--surface);color:var(--text)}
.pearl-auth-toolbar{position:absolute;inset:24px 28px auto;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:16px;min-width:0}
.pearl-auth-wordmark{display:flex;align-items:center;gap:9px;min-width:0;max-width:calc(56% - 28px);color:#fff;text-decoration:none;font-size:.875rem;font-weight:500}
.pearl-auth-wordmark>img,.pearl-auth-logo-fallback{flex:none;width:28px;height:28px;object-fit:contain}
.pearl-auth-wordmark>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pearl-auth-logo-fallback{display:grid;place-items:center;color:inherit}
.pearl-auth-preferences{display:flex;align-items:center;gap:8px;flex:none}
.pearl-auth-preferences>.relative>button{min-width:34px;min-height:34px;border-radius:8px;color:var(--muted)}
.pearl-auth-website{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:7px 10px;margin-right:8px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text);text-decoration:none;font-size:.75rem;white-space:nowrap;transition:background .16s}
.pearl-auth-website>svg{flex:none}
.pearl-auth-website:hover{background:var(--surface-soft)}
.pearl-auth-website:focus-visible,.pearl-auth-wordmark:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:8px}
.pearl-auth-frame{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr);align-items:stretch;width:100%;min-height:100dvh;min-width:0;background:var(--surface)}
.pearl-auth-identity{position:relative;isolation:isolate;display:flex;flex-direction:column;justify-content:flex-end;min-width:0;overflow:hidden;background:#173148}
.pearl-auth-identity>.pearl-auth-media{position:absolute;inset:0;isolation:auto}
.pearl-auth-identity::after{content:'';position:absolute;inset:0;z-index:1;pointer-events:none;background:linear-gradient(180deg,#071a2a70,transparent 22%,transparent 55%,#071a2a9c)}
.pearl-auth-identity-copy{position:relative;z-index:2;padding:clamp(28px,4vw,64px);padding-bottom:20px;color:#fff;pointer-events:none}
.pearl-auth-identity-rule{display:block;width:36px;height:3px;border-radius:3px;background:#ffffffe6;margin-bottom:22px}
.pearl-auth-identity-copy h1{margin:0;font-size:clamp(2rem,3.5vw,3.5rem);font-weight:450;line-height:1.15;letter-spacing:-.045em;overflow-wrap:anywhere;text-shadow:0 2px 16px #071a2a40}
.pearl-auth-identity-copy p{margin:14px 0 0;max-width:34ch;font-size:.875rem;line-height:1.7;color:#ffffffe0;overflow-wrap:anywhere}
.pearl-auth-form-region{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;width:100%;padding:96px clamp(28px,4vw,64px) 64px;background:var(--surface)}
.pearl-auth-switch,.pearl-auth-content{width:100%;max-width:400px;min-width:0}
.pearl-auth-body,.pearl-auth-footer{width:100%;max-width:400px;min-width:0}
.pearl-auth-body{overflow-wrap:anywhere}
.pearl-auth-footer{padding-top:20px;margin-top:24px;border-top:1px solid var(--border);color:var(--muted);font-size:.75rem;line-height:1.7}
.pearl-auth-footer p{margin:0}
.pearl-auth-footer a{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:6px 10px;margin-left:6px;border-radius:8px;color:var(--accent);font-weight:500;text-decoration:none;transition:background .16s}
.pearl-auth-footer a:hover{background:var(--accent-soft)}
.pearl-auth-footer a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.pearl-auth-body :is(form,input,button){max-width:100%}
@media(min-width:861px){.pearl-auth-identity{position:sticky;top:0;height:100dvh;align-self:start}}
@media(max-width:1024px){.pearl-auth-frame{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.pearl-auth-wordmark{max-width:calc(50% - 28px)}.pearl-auth-form-region{padding:88px 32px 48px}.pearl-auth-identity-copy{padding:32px}}
@media(max-width:860px){.pearl-auth-toolbar{position:relative;inset:auto;padding:12px 18px;gap:8px;background:var(--surface);border-bottom:1px solid var(--border)}.pearl-auth-wordmark{max-width:none;color:var(--text)}.pearl-auth-frame{display:flex;flex:1;flex-direction:column;min-height:0}.pearl-auth-identity{min-height:84px;max-height:96px;justify-content:center}.pearl-auth-identity-copy{padding:14px 20px}.pearl-auth-identity-rule{display:none}.pearl-auth-identity-copy h1{font-size:1.35rem}.pearl-auth-identity-copy p{display:none}.pearl-auth-form-region{flex:1;justify-content:flex-start;padding:24px 20px 36px}.pearl-auth-preferences{gap:2px}.pearl-auth-website{margin-right:4px;padding-inline:8px;font-size:.75rem}.pearl-auth-wordmark{font-size:.875rem;gap:7px}.pearl-auth-wordmark>img,.pearl-auth-logo-fallback{width:24px;height:24px}}
@media(max-width:380px){.pearl-auth-toolbar{flex-wrap:wrap;row-gap:8px;padding:12px 16px}.pearl-auth-wordmark{flex:1 0 100%}.pearl-auth-preferences{width:100%;justify-content:flex-end}.pearl-auth-website{margin-right:auto}.pearl-auth-form-region{padding:20px 16px 32px}}
@media(min-width:381px) and (max-width:560px){.pearl-auth-website{width:34px;padding-inline:0}.pearl-auth-website>span{display:none}}
@media(pointer:coarse){.pearl-auth-preferences>.relative>button{min-width:40px;min-height:44px}.pearl-auth-website{min-height:44px}}
@media(prefers-reduced-motion:reduce){.pearl-auth-website{transition:none}.pearl-auth-form-region{animation:none}}
html:root[data-ui-theme=pearl]:has(.pearl-auth-shell){--auth-input-surface:#f7f2e7}
html:root[data-ui-theme=pearl][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#27201b}
html:root[data-ui-theme=pearl][data-palette=vermilion]:has(.pearl-auth-shell){--auth-input-surface:#f7f2e7}
html:root[data-ui-theme=pearl][data-palette=vermilion][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#27201b}
html:root[data-ui-theme=pearl][data-palette=black-gold]:has(.pearl-auth-shell){--auth-input-surface:#f7f4ee}
html:root[data-ui-theme=pearl][data-palette=black-gold][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#1a1711}
html:root[data-ui-theme=pearl][data-palette=liquid-glass]:has(.pearl-auth-shell){--auth-input-surface:#f5f8fd}
html:root[data-ui-theme=pearl][data-palette=liquid-glass][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#161e2e}
html:root[data-ui-theme=pearl][data-palette=wasteland-industrial]:has(.pearl-auth-shell){--auth-input-surface:#f1f3f6}
html:root[data-ui-theme=pearl][data-palette=wasteland-industrial][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#191f26}
html:root[data-ui-theme=pearl][data-palette=neutral-black]:has(.pearl-auth-shell){--auth-input-surface:#f7f7f9}
html:root[data-ui-theme=pearl][data-palette=neutral-black][data-theme=dark]:has(.pearl-auth-shell){--auth-input-surface:#121216}
</style>
