<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Eye, EyeOff, LoaderCircle, Check } from '@lucide/vue'
import './auth.css'

defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{
  id: string
  modelValue?: string
  label: string
  type?: string
  password?: boolean
  visible?: boolean
  disabled?: boolean
  error?: string
  hint?: string
  optional?: boolean
  pending?: boolean
  success?: boolean
}>(), { modelValue: '', type: 'text' })
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:visible': [value: boolean]
  input: [event: Event]
}>()
const { t, locale } = useI18n()
const describedBy = computed(() => [props.error ? `${props.id}-error` : '', props.hint ? `${props.id}-hint` : ''].filter(Boolean).join(' ') || undefined)
const visibilityLabel = computed(() => String(locale?.value || 'en').startsWith('zh')
  ? (props.visible ? '隐藏密码' : '显示密码')
  : (props.visible ? 'Hide password' : 'Show password'))
function updateValue(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
  emit('input', event)
}
</script>

<template>
  <div class="pearl-auth-field">
    <div class="pearl-auth-label-row">
      <label :for="id">{{ label }}<span v-if="optional" class="pearl-auth-optional">{{ t('common.optional') }}</span></label>
      <slot name="action" />
    </div>
    <div class="pearl-auth-input-wrap" :data-invalid="!!error" :data-disabled="disabled">
      <span v-if="$slots.icon" class="pearl-auth-field-icon" aria-hidden="true"><slot name="icon" /></span>
      <input
        v-bind="$attrs"
        :id="id"
        :value="modelValue"
        :type="password ? (visible ? 'text' : 'password') : type"
        :disabled="disabled"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        class="pearl-auth-input"
        :class="{ 'input-error': error, 'pearl-auth-input-with-icon': $slots.icon, 'pearl-auth-input-with-trailing': password || pending || success }"
        @input="updateValue"
      />
      <button v-if="password" type="button" class="pearl-auth-visibility" :disabled="disabled" :aria-label="visibilityLabel" :aria-pressed="visible" :aria-controls="id" @click="emit('update:visible', !visible)">
        <EyeOff v-if="visible" :size="17" aria-hidden="true" /><Eye v-else :size="17" aria-hidden="true" />
      </button>
      <span v-else-if="pending || success" class="pearl-auth-field-status" aria-hidden="true"><LoaderCircle v-if="pending" :size="16" class="pearl-auth-spin" /><Check v-else :size="16" /></span>
    </div>
    <p v-if="hint" :id="`${id}-hint`" class="pearl-auth-hint">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="pearl-auth-field-error" role="alert">{{ error }}</p>
  </div>
</template>
