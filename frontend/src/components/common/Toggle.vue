<template>
  <button
    type="button"
    role="switch"
    :aria-checked="modelValue ? 'true' : 'false'"
    :disabled="disabled"
    class="ui-switch pearl-switch"
    :data-size="size"
    :data-checked="modelValue ? 'true' : undefined"
    v-bind="$attrs"
    @click="toggle"
  >
    <span class="ui-switch-track" aria-hidden="true">
      <i v-if="showGlyphs" class="ui-switch-state" data-on>{{ checkedLabel }}</i>
      <i v-if="showGlyphs" class="ui-switch-state" data-off>{{ uncheckedLabel }}</i>
      <span class="ui-switch-thumb" />
    </span>
  </button>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    size?: 'sm' | 'md' | 'lg'
    showGlyphs?: boolean
    checkedLabel?: string
    uncheckedLabel?: string
    disabled?: boolean
  }>(),
  { size: 'md', showGlyphs: false, checkedLabel: '开', uncheckedLabel: '关', disabled: false },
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
  margin: 0;
  border: 0;
  background: transparent;
  gap: 0;
  min-height: auto;
  flex: none;
  vertical-align: middle;
  cursor: pointer;
}
.pearl-switch:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.pearl-switch[aria-checked='true'] > .ui-switch-track {
  background: var(--ui-accent-grad);
  box-shadow: var(--ui-switch-on-shadow);
}
.pearl-switch[aria-checked='true'] > .ui-switch-track > .ui-switch-thumb {
  transform: translateX(var(--ui-switch-travel));
  background: var(--ui-thumb-grad);
}
.pearl-switch[aria-checked='true'] .ui-switch-state[data-on] {
  opacity: 0.95;
}
.pearl-switch[aria-checked='true'] .ui-switch-state[data-off] {
  opacity: 0;
}
@media (hover: hover) and (pointer: fine) {
  .pearl-switch:hover:not(:disabled)[aria-checked='false'] > .ui-switch-track {
    background: var(--ui-control-track-hover);
  }
  .pearl-switch:hover:not(:disabled) .ui-switch-thumb {
    box-shadow: var(--ui-thumb-shadow-lift);
  }
}
.pearl-switch:active:not(:disabled)[aria-checked='true'] > .ui-switch-track > .ui-switch-thumb {
  transform: translateX(calc(var(--ui-switch-travel) - 6px));
}
.pearl-switch:disabled .ui-switch-thumb {
  width: calc(var(--ui-switch-thumb-w) * var(--ui-switch-scale));
}
.pearl-switch:focus-visible {
  outline: none;
}
.pearl-switch:focus-visible > .ui-switch-track {
  outline: 2px solid var(--ui-accent);
  outline-offset: 3px;
  box-shadow: var(--ui-focus-halo), var(--ui-track-inset);
}
</style>
