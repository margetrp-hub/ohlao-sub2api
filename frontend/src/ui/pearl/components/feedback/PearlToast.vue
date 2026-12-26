<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from '@lucide/vue'
import { useAppStore } from '@/stores/app'

const appStore = useAppStore()
const { t } = useI18n()
const toasts = computed(() => appStore.toasts)
const isApplePlatform = typeof navigator !== 'undefined' && /(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent || '')
const undoShortcutLabel = isApplePlatform ? '⌘Z' : 'Ctrl+Z'

function onPointerEnter(id: string, event: PointerEvent): void {
  if (event.pointerType === 'mouse') appStore.pauseToast(id, 'hover')
}

function onFocusOut(id: string, event: FocusEvent): void {
  if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) return
  appStore.resumeToast(id, 'focus')
}

onBeforeUnmount(() => {
  for (const toast of toasts.value) {
    appStore.resumeToast(toast.id, 'hover')
    appStore.resumeToast(toast.id, 'focus')
  }
})
</script>

<template>
  <Teleport to="body">
    <div class="pearl-ui pearl-toast-stack">
      <TransitionGroup name="pearl-toast">
        <div v-for="toast in toasts" :key="toast.id" class="pearl-toast-card" :data-toast-id="toast.id" :data-kind="toast.type"
          :role="toast.type === 'error' ? 'alert' : 'status'" :aria-live="toast.type === 'error' ? 'assertive' : 'polite'" aria-atomic="true"
          @pointerenter="onPointerEnter(toast.id, $event)" @pointerleave="appStore.resumeToast(toast.id, 'hover')"
          @focusin="appStore.pauseToast(toast.id, 'focus')" @focusout="onFocusOut(toast.id, $event)">
          <div class="pearl-toast-body">
            <span class="pearl-toast-icon" aria-hidden="true">
              <CircleCheck v-if="toast.type === 'success'" :size="16" />
              <CircleAlert v-else-if="toast.type === 'error'" :size="16" />
              <TriangleAlert v-else-if="toast.type === 'warning'" :size="16" />
              <Info v-else :size="16" />
            </span>
            <div class="pearl-toast-copy">
              <p v-if="toast.title" class="pearl-toast-title">{{ toast.title }}</p>
              <p class="pearl-toast-message">{{ toast.message }}</p>
            </div>
            <div v-if="toast.actions?.length || toast.action" class="pearl-toast-actions">
              <button
                v-for="(act, idx) in (toast.actions?.length ? toast.actions : toast.action ? [toast.action] : [])"
                :key="`${toast.id}-act-${idx}`"
                type="button"
                class="pearl-toast-action"
                @click="appStore.triggerToastAction(toast.id, idx)"
              >
                <span>{{ act.label }}</span>
                <kbd v-if="toast.undoable && idx === 0" class="pearl-toast-kbd">{{ undoShortcutLabel }}</kbd>
              </button>
            </div>
            <button type="button" class="pearl-toast-close" :aria-label="t('common.close')" @click="appStore.hideToast(toast.id)"><X :size="14" aria-hidden="true" /></button>
          </div>
          <div v-if="toast.duration" class="pearl-toast-progress-track" aria-hidden="true">
            <div class="toast-progress pearl-toast-progress" :style="{ animationDuration: `${toast.duration}ms`, animationPlayState: appStore.isToastPaused(toast.id) ? 'paused' : 'running' }" />
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.pearl-toast-stack{position:fixed;z-index:100000500;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;top:calc(58px + env(safe-area-inset-top));inset-inline:0;margin-inline:auto;width:min(440px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)));max-height:calc(100dvh - 74px - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain}
.pearl-toast-card{--toast-color:var(--accent,#376e97);position:relative;overflow:hidden;flex:none;width:fit-content;min-width:min(220px,100%);max-width:100%;pointer-events:auto;border:1px solid var(--border,#dce5e9);border-radius:11px;background:var(--surface,#fff);color:var(--text,#253540);box-shadow:0 6px 18px rgba(15,23,42,.1),0 14px 32px -12px color-mix(in srgb,var(--text,#102838) 26%,transparent)}
.pearl-toast-card::before{content:'';position:absolute;inset:8px auto 10px 0;width:3px;border-radius:0 999px 999px 0;background:var(--toast-color);opacity:.85}
.pearl-toast-card[data-kind=success]{--toast-color:var(--success,#25856a)}.pearl-toast-card[data-kind=error]{--toast-color:var(--danger,#b14848)}.pearl-toast-card[data-kind=warning]{--toast-color:var(--warning,#9a701c)}
.pearl-toast-body{display:flex;align-items:flex-start;gap:9px;min-width:0;padding:11px 11px 11px 15px}
.pearl-toast-icon{display:flex;align-items:center;justify-content:center;flex:none;width:16px;height:21px;color:var(--toast-color)}.pearl-toast-icon svg{stroke-width:1.7}
.pearl-toast-copy{flex:1;min-width:0;padding-top:1px}.pearl-toast-copy p{margin:0;font-size:13px;line-height:20px;overflow-wrap:anywhere}.pearl-toast-title{font-weight:550}.pearl-toast-title+.pearl-toast-message{margin-top:3px;color:var(--muted,#65737c)}
.pearl-toast-actions{display:flex;align-items:center;gap:6px;flex:none;align-self:center;flex-wrap:wrap}
.pearl-toast-action{display:inline-flex;align-items:center;gap:5px;flex:none;align-self:center;min-height:28px;padding:0 10px;border:1px solid color-mix(in srgb,var(--toast-color) 32%,var(--border,#dce5e9));border-radius:7px;background:color-mix(in srgb,var(--toast-color) 10%,var(--surface,#fff));color:var(--toast-color);font-size:12.5px;font-weight:580;white-space:nowrap;cursor:pointer;transition:background-color 120ms,border-color 120ms,transform 240ms var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.pearl-toast-kbd{display:inline-flex;align-items:center;padding:1px 4px;border:1px solid color-mix(in srgb,var(--toast-color) 28%,var(--border,#dce5e9));border-radius:4px;background:color-mix(in srgb,var(--surface,#fff) 80%,transparent);color:inherit;font-family:var(--font-mono,ui-monospace,monospace);font-size:10px;font-weight:550;line-height:1.2;opacity:.88}
.pearl-toast-action:hover{background:color-mix(in srgb,var(--toast-color) 18%,var(--surface,#fff));border-color:color-mix(in srgb,var(--toast-color) 55%,var(--border,#dce5e9))}
.pearl-toast-action:active{transform:scale(.93);transition-duration:75ms}
.pearl-toast-action:focus-visible{outline:2px solid var(--toast-color);outline-offset:1px}
.pearl-toast-close{position:relative;display:flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;margin:-2px -2px -2px 0;padding:0;border:0;border-radius:7px;background:transparent;color:var(--muted,#65737c);transition:color 120ms,background-color 120ms}.pearl-toast-close:hover{background:var(--surface-soft,#f4f7f8);color:var(--text,#253540)}.pearl-toast-close:focus-visible{outline:2px solid var(--accent,#376e97);outline-offset:1px}
.pearl-toast-progress-track{height:2.5px;margin:0;overflow:hidden;border-radius:0;background:color-mix(in srgb,var(--border,#dce5e9) 55%,transparent)}.pearl-toast-progress{width:100%;height:100%;background:var(--toast-color);opacity:.6;transform-origin:left;animation-name:pearl-toast-shrink;animation-timing-function:linear;animation-fill-mode:forwards}
.pearl-toast-enter-active,.pearl-toast-leave-active{transition:opacity 180ms ease-out,transform 280ms var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}.pearl-toast-leave-active{pointer-events:none;transition-duration:130ms;transition-timing-function:ease-in}.pearl-toast-enter-from,.pearl-toast-leave-to{opacity:0;transform:translateY(-12px) scale(.94)}
@keyframes pearl-toast-shrink{from{transform:scaleX(1)}to{transform:scaleX(0)}}
@media (prefers-reduced-motion: no-preference) {
  .pearl-toast-move { transition: transform 210ms var(--craft-spring, ease-out); }
  .pearl-toast-enter-active .pearl-toast-icon { animation: toast-confirm 230ms var(--craft-spring, ease-out) both; }
  .pearl-toast-close svg { transition: transform 145ms ease-out; }
  .pearl-toast-close:active svg { transform: scale(.8); }
}
@keyframes toast-confirm { from { transform: scale(.65); opacity: 0; } 70% { transform: scale(1.12); } }
@media(pointer:coarse){.pearl-toast-close::after{content:'';position:absolute;inset:-10px;min-width:44px;min-height:44px;margin:auto}}
@media(prefers-reduced-motion:reduce){.pearl-toast-enter-active,.pearl-toast-leave-active,.pearl-toast-close{transition:none}.pearl-toast-enter-from,.pearl-toast-leave-to{transform:none}.pearl-toast-progress{animation:none}}
</style>
