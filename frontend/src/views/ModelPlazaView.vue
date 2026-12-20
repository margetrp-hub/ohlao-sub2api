<template>
  <AppLayout v-if="authStore.isAuthenticated && route.path !== '/catalog'">
    <PearlModelPlaza class="model-plaza-content" :response="data" :loading="loading" :error="loadFailed" embedded @retry="load(true)" />
  </AppLayout>
  <PublicSiteLayout v-else label="MODELS / 02">
    <div class="oh-public-models">
      <PearlModelPlaza class="model-plaza-content" :response="data" :loading="loading" :error="loadFailed" @retry="load(true)" />
    </div>
  </PublicSiteLayout>
</template>

<script setup lang="ts">
import { defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
defineOptions({ name: 'ModelPlazaView' })
import { useRoute } from 'vue-router'
import PublicSiteLayout from '@/ui/public/PublicSiteLayout.vue'

const AppLayout = defineAsyncComponent(() => import('@/components/layout/AppLayout.vue').then((m) => m.default))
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

type CachedPlazaEntry = { identity: string; data: ModelPlazaResponse; fetchedAt: number }
const PLAZA_CACHE_TTL_MS = 60_000
const storeWithCache = appStore as typeof appStore & { _modelPlazaCache?: CachedPlazaEntry }
const currentIdentity = () => `${authStore.isAuthenticated ? 'auth' : 'guest'}:${authStore.user?.id ?? ''}`

async function load(force = false) {
  if (loading.value) return
  const identity = currentIdentity()
  const cached = storeWithCache._modelPlazaCache
  if (!force && cached && cached.identity === identity && Date.now() - cached.fetchedAt < PLAZA_CACHE_TTL_MS) {
    data.value = cached.data
    loadFailed.value = false
    return
  }
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  loadFailed.value = false
  try {
    const response = await getModelPlaza({ signal: current.signal })
    if (!current.signal.aborted) {
      data.value = response
      if (typeof appStore.$id === 'string') {
        storeWithCache._modelPlazaCache = { identity, data: response, fetchedAt: Date.now() }
      }
    }
  } catch {
    if (!current.signal.aborted) loadFailed.value = true
  } finally {
    if (controller === current) loading.value = false
  }
}

function onSoftRefresh(event: Event) {
  if (event.type === 'pearl:intent' && (event as CustomEvent<{ action?: string }>).detail?.action !== 'refresh') return
  event.preventDefault()
  void load(true)
}

onMounted(() => {
  void appStore.fetchPublicSettings()
  window.addEventListener('pearl:refresh', onSoftRefresh)
  window.addEventListener('pearl:intent', onSoftRefresh)
})
watch([() => authStore.isAuthenticated, () => authStore.user?.id], () => {
  controller?.abort()
  loading.value = false
  const identity = currentIdentity()
  const cached = storeWithCache._modelPlazaCache
  if (cached && cached.identity === identity && Date.now() - cached.fetchedAt < PLAZA_CACHE_TTL_MS) {
    data.value = cached.data
    loadFailed.value = false
    return
  }
  data.value = null
  void load()
}, { immediate: true })
onUnmounted(() => {
  window.removeEventListener('pearl:refresh', onSoftRefresh)
  window.removeEventListener('pearl:intent', onSoftRefresh)
  controller?.abort()
})
</script>
