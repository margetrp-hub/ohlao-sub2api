<script setup lang="ts">
import { computed, defineAsyncComponent, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const WorkspaceShell = defineAsyncComponent(() => import('./PearlWorkspaceShell.vue'))
const AuthShell = defineAsyncComponent(() => import('@/ui/pearl/components/header/PearlAuthLayout.vue'))
const PublicShell = defineAsyncComponent(() => import('@/ui/public/PublicSiteLayout.vue'))
const app = useAppStore()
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
const inPublicShell = computed(() => !inWorkspace.value && (
  (route.name === 'Home' && !(app.isSubsite && app.subsiteHomeTheme === 'custom')) ||
  route.name === 'PublicDocs' ||
  route.name === 'PublicDocsPage' ||
  route.name === 'PublicImage' ||
  route.name === 'PublicVideo' ||
  route.name === 'ModelPlaza'
))
const publicShellLabel = computed(() => {
  if (route.name === 'ModelPlaza') return 'MODELS · 01'
  if (route.name === 'PublicImage') return 'IMAGE · 02'
  if (route.name === 'PublicVideo') return 'VIDEO · 03'
  if (route.name === 'PublicDocs' || route.name === 'PublicDocsPage') {
    const slug = typeof route.params.slug === 'string' ? route.params.slug : route.query.page
    if (slug === 'ohlao-assistant') return 'ASSISTANT · 04'
    if (slug === 'agent-setup') return 'AGENTS · 05'
    return 'DOCS · 06'
  }
  return ''
})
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
        <div v-if="Component" :key="currentRoute.path" class="pearl-route-stage">
          <component :is="Component" />
        </div>
      </RouterView>
    </WorkspaceShell>
    <AuthShell v-else-if="route.meta.authLayout" :route-key="route.path" />
    <PublicShell v-else-if="inPublicShell" :label="publicShellLabel">
      <RouterView v-slot="{ Component, route: currentRoute }">
        <div v-if="Component" :key="currentRoute.path" class="oh-public-content">
          <component :is="Component" />
        </div>
      </RouterView>
    </PublicShell>
    <RouterView v-else />
  </template>
</template>
