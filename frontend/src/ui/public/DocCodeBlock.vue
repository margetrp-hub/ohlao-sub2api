<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Copy, Check } from '@lucide/vue'
import type { DocCode } from './docs'
import { useCopyFeedback } from './useCopyFeedback'
const props = defineProps<{ examples: DocCode[] }>()
const selected = ref(0)
const current = computed(() => props.examples[selected.value] || props.examples[0])
const { state, copy } = useCopyFeedback(() => current.value.code)
watch(() => props.examples, () => { selected.value = 0 })
</script>
<template>
  <div class="oh-doc-code">
    <div class="oh-doc-code-toolbar">
      <div class="oh-doc-code-tabs" role="group" aria-label="代码语言">
        <button v-for="(example,i) in examples" :key="example.label" type="button" :aria-pressed="selected === i" @click="selected = i">{{ example.label }}</button>
      </div>
      <button type="button" class="oh-doc-copy" :data-state="state" :aria-busy="state === 'pending'" @click="copy">
        <Check v-if="state === 'done'" :size="14" /><Copy v-else :size="14" />
        <span aria-live="polite">{{ state === 'done' ? '已复制' : '复制' }}</span>
      </button>
    </div>
    <pre :key="current.label" tabindex="0" :aria-label="`${current.label} 示例代码`"><code>{{ current.code }}</code></pre>
    <p v-if="state === 'failed'" role="status" class="oh-doc-copy-error">无法访问剪贴板，请选中代码手动复制。</p>
  </div>
</template>
