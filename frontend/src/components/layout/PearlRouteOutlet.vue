<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const WorkspaceShell = defineAsyncComponent(() => import('./PearlWorkspaceShell.vue'))
const auth = useAuthStore()
const route = useRoute()
const denied = computed(
  () =>
    (route.meta.requiresAuth === true && !auth.isAuthenticated) ||
    (route.meta.requiresAdmin === true && !auth.isAdmin),
)
const inWorkspace = computed(() => auth.isAuthenticated && route.meta.requiresAuth === true)
// Identity changes must never retain another user's navigation or account UI.
const identity = computed(() => `${auth.user?.id}:${auth.user?.role}`)
// Session expiry or a role downgrade can happen without a navigation. Never
// remount the protected admin page while handing off back to the React 19 C-side plane.
watch(denied, (blocked) => {
  if (!blocked || typeof window === 'undefined') return
  const target = auth.isAuthenticated
    ? '/dashboard'
    : `/login?redirect=${encodeURIComponent(route.fullPath)}`
  window.location.assign(target)
})
</script>

<template>
  <template v-if="!denied">
    <WorkspaceShell v-if="inWorkspace" :key="identity">
      <RouterView v-slot="{ Component, route: currentRoute }">
        <div v-if="Component" :key="currentRoute.path" class="pearl-route-stage">
          <component :is="Component" />
        </div>
      </RouterView>
    </WorkspaceShell>
    <RouterView v-else />
  </template>
</template>
