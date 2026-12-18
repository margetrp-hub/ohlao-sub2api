<template>
  <button
    type="button"
    @click="toggle"
    class="pearl-switch"
    role="switch"
    :aria-checked="modelValue"
  >
    <span class="pearl-switch-thumb" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
const props = defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

function toggle() {
  emit('update:modelValue', !props.modelValue)
}
</script>

<style scoped>
.pearl-switch {
  --track: color-mix(in srgb, var(--muted) 46%, var(--surface-soft));
  --travel: 0rem;
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  width: 2.75rem;
  height: 1.5rem;
  padding: .125rem;
  border: 0;
  border-radius: 999px;
  background-color: var(--track);
  box-shadow: inset 0 1px 2px color-mix(in srgb, var(--text) 15%, transparent);
  cursor: pointer;
  transition: background-color 170ms ease, box-shadow 170ms ease;
}
.pearl-switch[aria-checked='true'] { --track: var(--accent); --travel: 1.25rem; }
.pearl-switch-thumb {
  pointer-events: none;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: inherit;
  background: white;
  box-shadow: 0 1px 3px rgb(0 0 0 / 22%), 0 0 0 1px rgb(0 0 0 / 4%);
  transform: translateX(var(--travel));
  transform-origin: left center;
  transition: transform 265ms cubic-bezier(.2, .86, .26, 1.12), background-color 170ms ease;
}
.pearl-switch[aria-checked='true'] .pearl-switch-thumb {
  background: var(--on-accent, white);
  transform-origin: right center;
}
.pearl-switch:enabled:active .pearl-switch-thumb {
  transform: translateX(var(--travel)) scaleX(1.2) scaleY(.94);
  transition-duration: 90ms;
}
.pearl-switch:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.pearl-switch:disabled { opacity: .5; cursor: not-allowed; }
@media (hover: hover) and (pointer: fine) {
  .pearl-switch:enabled:hover { box-shadow: 0 0 0 3px color-mix(in srgb, var(--track) 17%, transparent); }
}
@media (prefers-reduced-motion: reduce) {
  .pearl-switch, .pearl-switch-thumb { transition: none; }
  .pearl-switch:enabled:active .pearl-switch-thumb { transform: translateX(var(--travel)); }
}
@media (forced-colors: active) {
  .pearl-switch { outline: 1px solid ButtonText; }
  .pearl-switch-thumb { forced-color-adjust: none; background: ButtonText !important; }
}
</style>
