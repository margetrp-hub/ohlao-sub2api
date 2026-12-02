<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CaptchaChallenge from '@/components/CaptchaChallenge.vue'
const props = defineProps<{
  siteKey?: string
  turnstileEnabled: boolean
  turnstileSiteKey: string
  tencentEnabled: boolean
  tencentAppId: string
  tencentRegion?: string
  aliyunEnabled?: boolean
  aliyunSceneId?: string
  aliyunPrefix?: string
  aliyunRegion?: string
}>()
const emit = defineEmits<{ verify: [token: string, randstr: string]; expire: []; error: [] }>()
const container = ref<HTMLElement | null>(null)
const challenge = ref<InstanceType<typeof CaptchaChallenge> | null>(null)
const size = ref<'flexible' | 'compact'>('flexible')
const ready = ref(false)
const widgetKey = ref(0)
let observer: ResizeObserver | undefined

function measure() {
  const width = container.value?.getBoundingClientRect().width || 0
  const next = width > 0 && width < 300 ? 'compact' : 'flexible'
  if (next !== size.value) {
    size.value = next
    if (ready.value && props.turnstileEnabled) {
      // A different Turnstile widget cannot keep the previous widget's proof.
      emit('expire')
      widgetKey.value += 1
    }
  }
}
onMounted(() => {
  measure()
  ready.value = true
  if (typeof ResizeObserver !== 'undefined' && container.value) {
    observer = new ResizeObserver(measure)
    observer.observe(container.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
defineExpose({
  reset: () => challenge.value?.reset(),
  verifyAction: () => challenge.value?.verifyAction() ?? Promise.resolve(null)
})
</script>

<template>
  <div ref="container" class="pearl-auth-captcha-instance" :data-size="size">
    <CaptchaChallenge v-if="ready" :key="widgetKey" ref="challenge" v-bind="props" :turnstile-size="size" @verify="(token, randstr) => emit('verify', token, randstr)" @expire="emit('expire')" @error="emit('error')" />
  </div>
</template>

<style>
.pearl-auth-captcha-instance{width:100%;min-width:0}
.pearl-auth-captcha-instance[data-size=compact] .turnstile-wrapper{width:150px;max-width:100%;margin-inline:auto}
.pearl-auth-captcha-instance[data-size=compact] .turnstile-container{min-height:140px}
</style>
