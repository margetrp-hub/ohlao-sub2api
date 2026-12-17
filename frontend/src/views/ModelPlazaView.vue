<template>
  <AppLayout v-if="authStore.isAuthenticated && route.path !== '/catalog'">
    <PearlModelPlaza class="model-plaza-content" :response="data" :loading="loading" :error="loadFailed" embedded @retry="load" />
  </AppLayout>
  <PublicSiteLayout v-else label="MODELS / 02">
    <div class="oh-public-models">
      <PearlModelPlaza class="model-plaza-content" :response="data" :loading="loading" :error="loadFailed" @retry="load" />
    </div>
  </PublicSiteLayout>
</template>

<script setup lang="ts">
import { onActivated, onMounted, onUnmounted, ref, watch } from 'vue'
defineOptions({ name: 'ModelPlazaView' })
import { useRoute } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import PublicSiteLayout from '@/ui/public/PublicSiteLayout.vue'
import PearlModelPlaza from '@/ui/pearl/components/overview/PearlModelPlaza.vue'
import { getModelPlaza, type ModelPlazaResponse } from '@/api/modelPlaza'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const appStore = useAppStore()
const authStore = useAuthStore()
const route = useRoute()
const data = ref<ModelPlazaResponse | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
let controller: AbortController | null = null

async function load() {
  if (loading.value) return
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  loadFailed.value = false
  try {
    const response = await getModelPlaza({ signal: current.signal })
    if (!current.signal.aborted) data.value = response
  } catch {
    if (!current.signal.aborted) loadFailed.value = true
  } finally {
    if (controller === current) loading.value = false
  }
}

onMounted(() => {
  void appStore.fetchPublicSettings()
})
onActivated(() => {
  if (loadFailed.value && !loading.value) {
    void load()
  }
})
watch([() => authStore.isAuthenticated, () => authStore.user?.id], () => {
  controller?.abort()
  loading.value = false
  data.value = null
  void load()
}, { immediate: true })
onUnmounted(() => controller?.abort())
</script>
