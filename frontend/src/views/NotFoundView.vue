<template>
  <div class="pearl-notfound-page">
    <section class="pearl-notfound-card">
      <p class="pearl-notfound-eyebrow">ERROR · 404</p>
      <div class="pearl-notfound-code" aria-hidden="true">404</div>
      <h1>{{ t('errors.pageNotFound') }}</h1>
      <p class="pearl-notfound-desc">
        {{
          isZh
            ? '你访问的页面不存在、已迁址或链接已失效，可返回上一页或回到控制台继续操作。'
            : "The page you're looking for doesn't exist or has been moved."
        }}
      </p>
      <div class="pearl-notfound-actions">
        <button type="button" class="btn btn-secondary" @click="goBack">
          <Icon name="arrowLeft" size="sm" />
          {{ isZh ? '返回上一页' : 'Go Back' }}
        </button>
        <RouterLink :to="homePath" class="btn btn-primary">
          <Icon name="home" size="sm" />
          {{ authStore.isAuthenticated ? (isZh ? '返回工作台' : 'Go to Dashboard') : (isZh ? '回到首页' : 'Back to Home') }}
        </RouterLink>
      </div>
      <p class="pearl-notfound-help">
        {{ isZh ? '需要帮助？查看' : 'Need help? Visit' }}
        <RouterLink to="/docs">{{ isZh ? '开发文档' : 'API Docs' }}</RouterLink>
        <template v-if="authStore.isAuthenticated">
          {{ isZh ? ' 或 ' : ' or ' }}
          <RouterLink to="/tickets">{{ isZh ? '提交工单' : 'Support Tickets' }}</RouterLink>
        </template>
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'
import { useAuthStore } from '@/stores/auth'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const router = useRouter()
const authStore = useAuthStore()
const homePath = computed(() =>
  authStore.isAuthenticated ? (authStore.isAdmin ? '/admin/dashboard' : '/dashboard') : '/home',
)

function goBack(): void {
  if (window.history.length > 1) router.back()
  else void router.push(homePath.value)
}
</script>

<style scoped>
.pearl-notfound-page{min-height:100dvh;display:grid;place-items:center;padding:24px 16px;background:var(--canvas,var(--surface-soft));color:var(--text)}
.pearl-notfound-card{width:min(100%,460px);padding:34px 28px;border:1px solid var(--border);border-radius:var(--radius-panel,18px);background:var(--glass-surface,var(--surface));box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);text-align:center}
.pearl-notfound-eyebrow{margin:0;font-family:var(--font-mono);font-size:11px;font-weight:600;letter-spacing:.14em;color:var(--accent)}
.pearl-notfound-code{margin:10px 0 6px;font-family:var(--font-display);font-size:clamp(58px,14vw,84px);font-weight:700;line-height:1;letter-spacing:-.05em;color:color-mix(in srgb,var(--accent) 78%,var(--text))}
.pearl-notfound-card h1{margin:0 0 8px;font-family:var(--font-display);font-size:22px;font-weight:620;color:var(--text)}
.pearl-notfound-desc{margin:0 auto 22px;max-width:34ch;font-size:13px;line-height:1.65;color:var(--muted)}
.pearl-notfound-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
.pearl-notfound-help{margin:20px 0 0;font-size:12px;color:var(--muted)}
.pearl-notfound-help a{color:var(--accent);font-weight:550;text-decoration:underline;text-underline-offset:3px}
</style>
