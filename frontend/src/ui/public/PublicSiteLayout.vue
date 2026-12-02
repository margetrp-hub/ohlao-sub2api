<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { ArrowUpRight, Menu, X } from '@lucide/vue'
import PearlAppearance from '@/ui/pearl/components/PearlAppearance.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import PaperGrid from './PaperGrid.vue'
import { usePublicSite } from './siteConfig'
import './public-site.css'
defineProps<{ label?: string }>()
const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const { config, name, logo } = usePublicSite()
const auth = useAuthStore()
const menu = ref(false)
const internal = (href: string) => href.startsWith('/') && !href.startsWith('//')
const standaloneEntries = new Set(['/', '/home', '/image', '/video'])
const isStandaloneEntry = (href: string) => {
  if (!internal(href)) return false
  const clean = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return standaloneEntries.has(clean)
}
</script>
<template>
  <div class="oh-site pearl-ui" :data-template="config.template">
    <PaperGrid :interactive="config.background.interactive" :brand="name" />
    <div class="oh-site-shell">
      <header class="oh-site-header">
        <a href="/" class="oh-site-brand" @click="menu = false"><img v-if="logo" :src="logo" alt="" width="28" height="28" />{{ name }}<b>*</b></a>
        <span v-if="label" class="oh-site-route">{{ label }}</span>
        <nav class="oh-site-nav" :class="{ 'is-open': menu }" :aria-label="isZh ? '官网导航' : 'Site navigation'">
          <template v-for="link in config.navigation" :key="link.href">
            <a v-if="isStandaloneEntry(link.href)" :href="link.href" @click="menu = false">{{ link.label }}</a>
            <RouterLink v-else-if="internal(link.href)" :to="link.href" @click="menu = false">{{ link.label }}</RouterLink>
            <a v-else :href="link.href" rel="noopener noreferrer">{{ link.label }}<ArrowUpRight :size="12" /></a>
          </template>
          <div class="oh-site-mobile-prefs"><LocaleSwitcher /><PearlAppearance /></div>
        </nav>
        <div class="oh-site-preferences"><LocaleSwitcher /><PearlAppearance compact /></div>
        <RouterLink class="oh-site-console" :to="auth.isAuthenticated ? (auth.isAdmin ? '/admin/dashboard' : '/dashboard') : '/login'">{{ auth.isAuthenticated ? (isZh ? '控制台' : 'Console') : (isZh ? '登录' : 'Sign in') }}<ArrowUpRight :size="14" /></RouterLink>
        <button class="oh-site-menu" :aria-expanded="menu" :aria-label="isZh ? '展开官网导航' : 'Toggle navigation'" @click="menu = !menu"><X v-if="menu" :size="20" /><Menu v-else :size="20" /></button>
      </header>
      <main class="oh-site-main"><slot /></main>
      <footer class="oh-site-footer"><a href="/">{{ name }} / {{ new Date().getFullYear() }}</a><span>{{ config.footer }}</span><RouterLink to="/docs">{{ isZh ? '开发文档' : 'Docs' }} <ArrowUpRight :size="14" /></RouterLink></footer>
    </div>
  </div>
</template>
