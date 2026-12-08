<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const WorkspaceShell = defineAsyncComponent(() => import('./PearlWorkspaceShell.vue'))
const AuthShell = defineAsyncComponent(() => import('@/ui/pearl/components/header/PearlAuthLayout.vue'))
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const denied = computed(() => (route.meta.requiresAuth === true && !auth.isAuthenticated) || (route.meta.requiresAdmin === true && !auth.isAdmin))
const inWorkspace = computed(() => auth.isAuthenticated && (
  (route.meta.requiresAuth === true && route.name !== 'MCPOAuthAuthorize') ||
  (route.name === 'ModelPlaza' && route.path !== '/catalog') ||
  route.name === 'ChannelStatus' ||
  route.name === 'AirwallexPayment' || (route.name === 'StripePayment' && !route.query.method)
))
// Identity changes must never retain another user's navigation or account UI.
const identity = computed(() => `${auth.user?.id}:${auth.user?.role}`)
// Session expiry or a role downgrade can happen without a navigation. Never
// remount the protected page through the public outlet while redirecting.
watch(denied, blocked => {
  if (blocked) void router.replace(auth.isAuthenticated ? '/dashboard' : { path: '/login', query: { redirect: route.fullPath } })
})
</script>

<template>
  <template v-if="!denied">
    <WorkspaceShell v-if="inWorkspace" :key="identity">
      <RouterView v-slot="{ Component, route: currentRoute }">
        <Transition name="pearl-view" mode="out-in">
          <component :is="Component" :key="currentRoute.path" />
        </Transition>
      </RouterView>
    </WorkspaceShell>
    <AuthShell v-else-if="route.meta.authLayout" :route-key="route.path" />
    <RouterView v-else />
  </template>
</template>
