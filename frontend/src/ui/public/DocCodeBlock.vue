<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Copy, Check } from '@lucide/vue'
import type { DocCode } from './docs'
const props = defineProps<{ examples: DocCode[] }>()
const selected = ref(0), copied = ref(false), failed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
const current = computed(() => props.examples[selected.value] || props.examples[0])
watch(() => props.examples, () => { selected.value = 0; copied.value = false; failed.value = false })
async function copy() {
  failed.value = false
  try { await navigator.clipboard.writeText(current.value.code); copied.value = true; if (timer) clearTimeout(timer); timer = setTimeout(() => { copied.value = false }, 1800) }
  catch { failed.value = true }
}
onBeforeUnmount(() => { if (timer) clearTimeout(timer) })
</script>
<template><div class="oh-doc-code"><div class="oh-doc-code-toolbar"><div class="oh-doc-code-tabs" role="group" aria-label="代码语言"><button v-for="(example,i) in examples" :key="example.label" :aria-pressed="selected === i" @click="selected=i;copied=false;failed=false">{{ example.label }}</button></div><button class="oh-doc-copy" @click="copy"><Check v-if="copied" :size="14" /><Copy v-else :size="14" />{{ copied ? '已复制' : '复制' }}</button></div><pre tabindex="0" :aria-label="`${current.label} 示例代码`"><code>{{ current.code }}</code></pre><p v-if="failed" role="status" class="oh-doc-copy-error">无法访问剪贴板，请选中代码手动复制。</p></div></template>
