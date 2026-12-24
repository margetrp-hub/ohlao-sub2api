<template>
  <button
    type="button"
    role="switch"
    class="ui-switch pearl-switch"
    :data-size="size"
    :aria-checked="modelValue"
    :disabled="disabled"
    @click="toggle"
  >
    <span class="ui-switch-track" aria-hidden="true">
      <i v-if="showGlyphs" class="ui-switch-glyph ui-switch-glyph-on" />
      <i v-if="showGlyphs" class="ui-switch-glyph ui-switch-glyph-off" />
      <span class="ui-switch-knob" />
    </span>
  </button>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    size?: 'sm' | 'md' | 'lg'
    showGlyphs?: boolean
    disabled?: boolean
  }>(),
  { size: 'md', showGlyphs: true, disabled: false },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<style scoped>
.pearl-switch {
  padding: 0;
  border: 0;
  background: transparent;
  min-height: auto;
  flex: none;
  vertical-align: middle;
}
.pearl-switch[aria-checked='true'] .ui-switch-track {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--ui-accent) 92%, var(--ui-surface)),
    color-mix(in srgb, var(--ui-accent) 88%, var(--ui-text))
  );
  box-shadow:
    inset 0 1px 2px color-mix(in srgb, var(--ui-text) 20%, transparent),
    inset 0 0 0 1px color-mix(in srgb, var(--ui-accent) 70%, var(--ui-text)),
    0 1px 6px -1px color-mix(in srgb, var(--ui-accent) 34%, transparent);
}
.pearl-switch[aria-checked='true'] .ui-switch-glyph-on {
  opacity: 1;
  transform: translateY(-50%) scaleY(1);
}
.pearl-switch[aria-checked='true'] .ui-switch-glyph-off {
  opacity: 0;
  transform: translateY(-50%) scale(0.5);
}
.pearl-switch[aria-checked='true'] .ui-switch-knob {
  transform: translateX(calc(var(--ui-sw-w) - var(--ui-sw-knob) - var(--ui-sw-pad) * 2));
  background: var(--ui-control-thumb-on, var(--ui-on-accent));
}
.pearl-switch:enabled:active .ui-switch-knob {
  width: var(--ui-sw-stretch);
}
.pearl-switch:enabled:active[aria-checked='true'] .ui-switch-knob {
  transform: translateX(calc(var(--ui-sw-w) - var(--ui-sw-stretch) - var(--ui-sw-pad) * 2));
}
@media (hover: hover) and (pointer: fine) {
  .pearl-switch:enabled:hover[aria-checked='false'] .ui-switch-track {
    background: var(--ui-control-track-hover, color-mix(in srgb, var(--ui-muted) 44%, var(--ui-border)));
  }
  .pearl-switch:enabled:hover[aria-checked='true'] .ui-switch-track {
    box-shadow:
      inset 0 1px 2px color-mix(in srgb, var(--ui-text) 18%, transparent),
      inset 0 0 0 1px color-mix(in srgb, var(--ui-accent) 72%, var(--ui-text)),
      0 0 0 3px color-mix(in srgb, var(--ui-accent) 14%, transparent);
  }
}
.pearl-switch:focus-visible {
  outline: none;
}
.pearl-switch:focus-visible .ui-switch-track {
  outline: 2px solid var(--ui-accent);
  outline-offset: 3px;
}
.pearl-switch:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
@media (prefers-reduced-motion: reduce) {
  .pearl-switch .ui-switch-track,
  .pearl-switch .ui-switch-knob,
  .pearl-switch .ui-switch-glyph {
    transition: none;
  }
  .pearl-switch:enabled:active .ui-switch-knob {
    width: var(--ui-sw-knob);
  }
  .pearl-switch:enabled:active[aria-checked='true'] .ui-switch-knob {
    transform: translateX(calc(var(--ui-sw-w) - var(--ui-sw-knob) - var(--ui-sw-pad) * 2));
  }
}
</style>
