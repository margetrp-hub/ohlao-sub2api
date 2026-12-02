<script setup lang="ts">
// Preserve the upstream import contract with one current header implementation.
import PearlHeader from '@/ui/pearl/components/PearlHeader.vue'
defineProps<{ embedded?: boolean }>()
</script>
<template><PearlHeader /></template>
