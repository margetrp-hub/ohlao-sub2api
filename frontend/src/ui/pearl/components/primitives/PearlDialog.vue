<script lang="ts">
const visibleDialogs = new Set<string>()
let instanceCounter = 0
</script>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { ConfigProvider, injectConfigProviderContext, DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle } from 'reka-ui'
import { resolveRekaScrollBody } from '@/ui/pearl/rekaConfig'

const props = withDefaults(defineProps<{
  show: boolean
  title: string
  subtitle?: string
  width?: 'narrow' | 'normal' | 'wide' | 'extra-wide' | 'full'
  closeOnEscape?: boolean
  closeOnClickOutside?: boolean
  showCloseButton?: boolean
  zIndex?: number
  presentation?: 'modal' | 'sheet' | 'page'
  dialogClass?: string
}>(), { width: 'normal', closeOnEscape: true, closeOnClickOutside: false, showCloseButton: true, zIndex: 50, presentation: 'modal' })
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
// Vue useId is scoped to one app; dialogs may also be mounted by a second app.
const id = `pearl-dialog-${++instanceCounter}`
const inheritedConfig = injectConfigProviderContext({})
const providerSettings = computed(() => ({
  dir: inheritedConfig.dir?.value,
  locale: inheritedConfig.locale?.value,
  scrollBody: inheritedConfig.scrollBody?.value ?? resolveRekaScrollBody(),
  nonce: inheritedConfig.nonce?.value,
  teleportTo: inheritedConfig.teleportTo?.value
}))
let rekaIdCounter = 0
const nextRekaId = () => `${id}-${++rekaIdCounter}`
const body = ref<HTMLElement>()
const layer = computed(() => Math.max(100000020, props.zIndex >= 100000000 ? props.zIndex : 100000020 + props.zIndex - 50))
let restoreTarget: HTMLElement | null = null
let unmounting = false
let restoreOnClose = false
let remainingTopAtClose: string | undefined
function releaseDialog() {
  if (visibleDialogs.has(id)) {
    restoreOnClose = [...visibleDialogs].at(-1) === id
    visibleDialogs.delete(id)
    remainingTopAtClose = [...visibleDialogs].at(-1)
  }
  document.body.classList.toggle('modal-open', visibleDialogs.size > 0)
}
watch(() => props.show, async (show) => {
  if (show) {
    restoreTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null
    restoreOnClose = false
    visibleDialogs.add(id)
  } else releaseDialog()
  document.body.classList.toggle('modal-open', visibleDialogs.size > 0)
  if (show) { await nextTick(); if (props.show && body.value) body.value.scrollTop = 0 }
}, { immediate: true })
onBeforeUnmount(() => { unmounting = true; releaseDialog() })
function restoreFocus(event: Event) {
  event.preventDefault()
  // Closing an underlying layer must not move focus out of the active dialog.
  if (!restoreOnClose || (props.show && !unmounting) || [...visibleDialogs].at(-1) !== remainingTopAtClose) return
  const remainingDialog = remainingTopAtClose ? document.getElementById(remainingTopAtClose) : null
  const closingDialog = document.getElementById(id)
  if (restoreTarget?.isConnected && !restoreTarget.matches(':disabled') && !closingDialog?.contains(restoreTarget) && (!remainingDialog || remainingDialog.contains(restoreTarget))) {
    restoreTarget.focus({ preventScroll: true })
  } else if (remainingDialog) {
    const candidate = remainingDialog.querySelector<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')
    ;(candidate ?? remainingDialog).focus({ preventScroll: true })
  } else if (!document.activeElement || document.activeElement === document.body || closingDialog?.contains(document.activeElement)) {
    // A refreshed row may have removed its trigger. Return to the owning page,
    // but preserve an explicit focus handoff (for example a checkout heading).
    const destination = document.querySelector<HTMLElement>('main h1,main')
    if (destination) {
      const hadTabIndex = destination.hasAttribute('tabindex')
      if (!hadTabIndex) destination.setAttribute('tabindex', '-1')
      destination.focus({ preventScroll: true })
      if (!hadTabIndex) destination.addEventListener('blur', () => destination.removeAttribute('tabindex'), { once: true })
    }
  }
}
function escape(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) {
    event.preventDefault()
    return
  }
  if (!props.closeOnEscape) event.preventDefault()
}
function outside(event: Event) {
  const target = event.target instanceof Element ? event.target : null
  if (!props.closeOnClickOutside || target?.closest('.pearl-toast-stack')) event.preventDefault()
}
</script>

<template>
  <ConfigProvider v-bind="providerSettings" :use-id="nextRekaId">
  <DialogRoot :open="show" @update:open="value => { if (!value) emit('close') }">
    <DialogPortal>
      <DialogOverlay class="pearl-dialog-backdrop" :style="{ zIndex: layer }" />
      <DialogContent :id="id" :class="['pearl-ui pearl-dialog', dialogClass]" :data-width="width" :data-presentation="presentation" :style="{ zIndex: layer + 1 }" :aria-describedby="undefined" @escape-key-down="escape" @pointer-down-outside="outside" @close-auto-focus="restoreFocus">
        <header class="pearl-dialog-header">
          <div class="pearl-dialog-heading">
            <DialogTitle class="pearl-dialog-title">{{ title }}</DialogTitle>
            <p v-if="subtitle || $slots.subtitle" class="pearl-dialog-subtitle"><slot name="subtitle">{{ subtitle }}</slot></p>
          </div>
          <button v-if="showCloseButton" type="button" class="pearl-dialog-close" :aria-label="t('common.close')" @click="emit('close')"><X :size="18" /></button>
        </header>
        <div ref="body" class="pearl-dialog-body"><slot /></div>
        <footer v-if="$slots.footer" class="pearl-dialog-footer"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  </ConfigProvider>
</template>

<style>
.pearl-dialog-backdrop { position:fixed; inset:0; background:var(--overlay); animation:pearl-dialog-shade-in .15s ease; }
.pearl-dialog { position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); display:flex; flex-direction:column; width:calc(100vw - 40px); max-width:540px; max-height:calc(100dvh - 48px); min-width:0; border:1px solid var(--border); border-radius:18px; background:var(--surface); color:var(--text); box-shadow:inset 0 1px 0 var(--glass-highlight),0 20px 56px -12px #10253d38; overflow:hidden; animation:pearl-dialog-enter .15s cubic-bezier(.16,1,.3,1); outline:none; }
.pearl-dialog[data-width='narrow'] { max-width:420px; }.pearl-dialog[data-width='wide'] { max-width:900px; }.pearl-dialog[data-width='extra-wide'] { max-width:1152px; }.pearl-dialog[data-width='full'] { max-width:1400px; }
.pearl-dialog-header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:18px 22px; flex:none; border-bottom:1px solid var(--pearl-divider,var(--border)); }.pearl-dialog-heading { min-width:0; flex:1; }.pearl-dialog-title { margin:0; min-width:0; overflow-wrap:anywhere; font-size:18px; font-weight:500; letter-spacing:-.025em; }.pearl-dialog-subtitle { margin:3px 0 0; font-size:12px; color:var(--muted); line-height:1.5; overflow-wrap:anywhere; }.pearl-dialog-close { display:grid; place-items:center; flex:none; height:36px; width:36px; border:1px solid transparent; border-radius:10px; background:transparent; color:var(--muted); transition:color .16s ease,background-color .16s ease,border-color .16s ease; }.pearl-dialog-close:hover { color:var(--text); border-color:var(--border); background:var(--pearl-field,var(--surface-soft)); }
.pearl-dialog-body { min-height:0; min-width:0; padding:22px 24px; overflow:auto; overscroll-behavior:contain; scrollbar-gutter:stable; }.pearl-dialog-footer { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:10px; flex:none; padding:16px 24px; border-top:1px solid var(--border); background:var(--surface-soft); }.pearl-dialog :is(button,input,select,textarea,a):focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.pearl-dialog[data-presentation='sheet'] { top:12px; right:12px; left:auto; bottom:12px; transform:none; width:min(760px,calc(100vw - 24px)); max-height:none; animation:pearl-dialog-slide .24s cubic-bezier(.16,1,.3,1); }.pearl-dialog[data-presentation='sheet']>.pearl-dialog-body { flex:1; }
.pearl-dialog[data-presentation='page'] { inset:12px; width:auto; max-width:none; max-height:none; transform:none; }.pearl-dialog[data-presentation='page']>.pearl-dialog-body { flex:1; }
.pearl-dialog[data-state='closed'] { animation:pearl-dialog-scale-exit .14s cubic-bezier(.4,0,1,1) forwards; pointer-events:none; }
.pearl-dialog[data-presentation='sheet'][data-state='closed'] { animation:pearl-dialog-slide-exit .18s cubic-bezier(.4,0,1,1) forwards; pointer-events:none; }
.pearl-dialog-backdrop[data-state='closed'] { animation:pearl-dialog-exit .14s ease forwards; pointer-events:none; }
@keyframes pearl-dialog-shade-in { from { opacity:0; } }
@keyframes pearl-dialog-enter { from { opacity:0; transform:translate(-50%,calc(-50% + 10px)) scale(.985); } }
@keyframes pearl-dialog-scale-exit { to { opacity:0; transform:translate(-50%,calc(-50% + 6px)) scale(.98); } }
@keyframes pearl-dialog-slide { from { opacity:0; transform:translateX(20px); } }
@keyframes pearl-dialog-slide-exit { to { opacity:0; transform:translateX(20px); } }
@keyframes pearl-dialog-exit { to { opacity:0; } }
@media(max-width:640px) { .pearl-dialog { width:calc(100vw - 20px); max-height:calc(100dvh - 24px); border-radius:14px; }.pearl-dialog-header { padding:14px 16px; }.pearl-dialog-title { font-size:18px; }.pearl-dialog-body { padding:16px; }.pearl-dialog-footer { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr)); padding:12px 16px; }.pearl-dialog-footer>*,.pearl-dialog-footer button { min-width:0; max-width:100%; white-space:normal; overflow-wrap:anywhere; }.pearl-dialog[data-presentation='sheet'],.pearl-dialog[data-presentation='page'] { inset:10px; width:auto; } }
@media(prefers-reduced-motion:reduce) { .pearl-dialog,.pearl-dialog-backdrop { animation:none!important; } }
</style>
