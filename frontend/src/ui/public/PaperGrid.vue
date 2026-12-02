<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { ambientCells, mountPaperGrid } from './paperGridMotion'
const props = withDefaults(defineProps<{ interactive?: boolean; brand?: string }>(), { interactive: true, brand: 'Sub2API' })
const root = ref<HTMLElement | null>(null)
const surface = ref<HTMLElement | null>(null)
let motion: ReturnType<typeof mountPaperGrid> | undefined
onMounted(() => { if (root.value && surface.value) motion = mountPaperGrid(root.value, surface.value, props.interactive) })
watch(() => props.interactive, value => motion?.setInteractive(value))
onBeforeUnmount(() => motion?.destroy())
</script>
<template>
  <div ref="root" class="oh-paper-grid" aria-hidden="true">
    <div class="oh-paper-glow" />
    <div class="oh-paper-ambient"><i v-for="(cell, i) in ambientCells" :key="i" :style="{ left: cell.left, right: cell.right, top: cell.top, '--phase': cell.phase, '--period': cell.period }" /></div>
    <div ref="surface" class="oh-paper-cells" />
    <span class="oh-paper-corner corner-tl">＋</span><span class="oh-paper-corner corner-tr">＋</span>
    <span class="oh-paper-corner corner-bl">＋ {{ brand }}</span><span class="oh-paper-corner corner-br">＋</span>
  </div>
</template>
<style src="./paper-grid.css" />
