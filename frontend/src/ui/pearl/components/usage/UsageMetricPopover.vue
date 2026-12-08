<script lang="ts">
let closeActiveMetric: (() => void) | undefined
</script>

<script setup lang="ts">
import { onBeforeUnmount, onDeactivated, ref, useId } from 'vue'
import { Info, X } from '@lucide/vue'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'

defineProps<{ title: string; label?: string; description?: string }>()
const open = ref(false)
const contentId = useId()
const trigger = ref<HTMLButtonElement | null>(null)
const content = ref<HTMLElement | null>(null)
let closeTimer: ReturnType<typeof setTimeout> | undefined
let pinned = false
let pointerActivation = false
let ignoreFocus = false
let hoveredTrigger = false
let hoveredContent = false
let restoreOnClose = false

function cancelClose() {
  if (closeTimer !== undefined) clearTimeout(closeTimer)
  closeTimer = undefined
}
function ownsFocus() {
  return document.activeElement === trigger.value || Boolean(content.value?.contains(document.activeElement))
}
function close(restore = false) {
  cancelClose()
  restoreOnClose = restore
  pinned = false
  hoveredTrigger = false
  hoveredContent = false
  open.value = false
  if (closeActiveMetric === closeQuietly) closeActiveMetric = undefined
}
function closeQuietly() { close(false) }
function show(pin = false) {
  cancelClose()
  if (closeActiveMetric && closeActiveMetric !== closeQuietly) closeActiveMetric()
  closeActiveMetric = closeQuietly
  restoreOnClose = false
  pinned ||= pin
  open.value = true
}
function scheduleClose() {
  cancelClose()
  closeTimer = setTimeout(() => {
    closeTimer = undefined
    if (!pinned && !hoveredTrigger && !hoveredContent && !ownsFocus()) closeQuietly()
  }, 150)
}
function hoverTrigger(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hoveredTrigger = true
  show()
}
function leaveTrigger(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hoveredTrigger = false
  scheduleClose()
}
function hoverContent(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hoveredContent = true
  cancelClose()
}
function leaveContent(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  hoveredContent = false
  scheduleClose()
}
function focusTrigger() {
  if (!ignoreFocus && !pointerActivation) show()
}
function activate(event: MouseEvent) {
  // Own the click before Reka's trigger toggle: hovering/focusing must not make the first tap close it.
  event.stopImmediatePropagation()
  pointerActivation = false
  if (open.value && pinned) close(ownsFocus())
  else show(true)
}
function dismissWithEscape(event: Event) {
  event.preventDefault()
  close(ownsFocus())
}
function restoreFocus(event: Event) {
  event.preventDefault()
  if (!restoreOnClose) return
  restoreOnClose = false
  ignoreFocus = true
  trigger.value?.focus({ preventScroll: true })
  ignoreFocus = false
}
function changeOpen(value: boolean) { if (value) show(true); else closeQuietly() }
function interactOutside(event: CustomEvent<{ originalEvent: Event }>) {
  if (trigger.value?.contains(event.detail.originalEvent.target as Node)) event.preventDefault()
}
function cleanup() { closeQuietly(); pointerActivation = false }
onBeforeUnmount(cleanup)
onDeactivated(cleanup)
</script>

<template>
      <button ref="trigger" class="pearl-usage-info" :class="{ 'pearl-usage-info--amount': $slots.trigger }" type="button" :aria-label="label || title" :aria-expanded="open" :aria-controls="open ? contentId : undefined" aria-haspopup="dialog" :data-state="open ? 'open' : 'closed'" @pointerenter="hoverTrigger" @pointerleave="leaveTrigger" @pointerdown="pointerActivation = true" @pointercancel="pointerActivation = false" @focus="focusTrigger" @blur="pointerActivation = false; scheduleClose()" @click.capture.stop.prevent="activate" @keydown.esc.stop="dismissWithEscape">
        <slot name="trigger" /><Info :size="14" :stroke-width="1.65" aria-hidden="true" />
      </button>
  <PopoverRoot v-if="open" :open="open" @update:open="changeOpen">
    <PopoverAnchor :reference="trigger || undefined" style="display:none" />
    <PopoverPortal>
      <PopoverContent :id="contentId" class="pearl-usage-popover" side="bottom" align="end" :side-offset="8" :collision-padding="12" :aria-label="title" @pointerenter="hoverContent" @pointerleave="leaveContent" @focusin="cancelClose" @focusout="scheduleClose" @open-auto-focus.prevent @close-auto-focus="restoreFocus" @escape-key-down="dismissWithEscape" @interact-outside="interactOutside">
        <div ref="content" class="pearl-usage-popover-inner"><div class="pearl-usage-popover-heading"><strong>{{ title }}</strong><button type="button" class="pearl-icon-button pearl-usage-popover-close" aria-label="关闭详情" @click="close(ownsFocus())"><X :size="15" aria-hidden="true" /></button></div>
        <p v-if="description" class="pearl-usage-popover-description">{{ description }}</p>
        <div class="pearl-usage-popover-content"><slot /></div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style>
.pearl-usage-info{display:inline-flex;flex:none;align-items:center;justify-content:center;width:25px;height:25px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--muted,#75858a);cursor:pointer;transition:background .14s,color .14s,border-color .14s}
.pearl-usage-info:hover,.pearl-usage-info[data-state=open]{color:var(--accent,#3c7a96);background:var(--accent-soft,#edf5f8);border-color:var(--border,#dce6eb)}
.pearl-usage-info:focus-visible,.pearl-usage-popover-close:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent,#3c7a96) 34%,transparent)}
.pearl-usage-popover{z-index:210;width:min(340px,calc(100vw - 24px));max-height:min(620px,var(--reka-popover-content-available-height,80dvh));overflow:auto;padding:12px 14px;border:1px solid var(--border,#dce6eb);border-radius:min(var(--radius-overlay,16px),18px);background:var(--surface,#fff);color:var(--text,#26363d);box-shadow:0 15px 44px #142b3a22;transform-origin:var(--reka-popover-content-transform-origin);animation:pearl-usage-popover-in .14s ease-out;font-variant-numeric:tabular-nums}
.pearl-usage-popover-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px;line-height:1.4}.pearl-usage-popover-heading>strong{font-size:13px;font-weight:600;line-height:1.4}.pearl-usage-popover-close{width:26px;height:26px}
.pearl-usage-popover-description{font-size:12.5px;line-height:1.5;color:var(--muted,#75858a);margin:0 0 8px}.pearl-usage-popover-content{font-size:12px;line-height:1.55;min-width:0}.pearl-usage-popover-content .flex{gap:12px}.pearl-usage-popover-content .flex>span:first-child{min-width:0;overflow-wrap:anywhere}.pearl-usage-popover-content .flex>span:last-child{flex:none;text-align:right}.pearl-usage-popover-content .text-gray-300,.pearl-usage-popover-content .text-gray-400{color:var(--muted,#75858a)}.pearl-usage-popover-content .text-white{color:var(--text,#26363d)}.pearl-usage-popover-content .text-blue-400,.pearl-usage-popover-content .text-sky-300,.pearl-usage-popover-content .text-cyan-300{color:var(--accent,#3c7a96)}.pearl-usage-popover-content .text-green-400{color:#39866d}.pearl-usage-popover-content .border-gray-700{border-color:var(--border,#dce6eb)}.pearl-usage-popover-content dl{margin:0}.pearl-usage-popover-content dl>div{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:4px 0}.pearl-usage-popover-content dt{color:var(--muted,#75858a)}.pearl-usage-popover-content dd{margin:0;text-align:right;font-weight:500}.pearl-usage-popover-note{margin:10px 0 0;padding-top:10px;border-top:1px solid var(--border,#dce6eb);font-size:12.5px;line-height:1.65;color:var(--muted,#75858a)}
.pearl-usage-popover-content .text-fuchsia-300,.pearl-usage-popover-content .text-pink-300,.pearl-usage-popover-content .text-violet-300{color:color-mix(in srgb,var(--text,#26363d) 42%,#ad7faf)}.pearl-usage-popover-content .text-amber-400,.pearl-usage-popover-content .text-orange-400{color:var(--warning,#a77832)}.pearl-usage-popover-content .text-rose-400{color:var(--danger,#b94f60)}
@keyframes pearl-usage-popover-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}@media(prefers-reduced-motion:reduce){.pearl-usage-info{transition:none}.pearl-usage-popover{animation:none}}
.pearl-usage-info--amount{width:auto;height:auto;min-height:25px;gap:5px;padding-inline:3px;max-width:100%;font-variant-numeric:tabular-nums}
@media(max-width:767px),(pointer:coarse){.pearl-usage-info--amount{min-height:44px;min-width:44px}}
</style>
