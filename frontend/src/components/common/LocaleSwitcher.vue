<template>
  <div v-if="props.segmented" class="pearl-locale-pill" role="group" :aria-label="currentLocale?.name || 'Language'">
    <button
      v-for="item in availableLocales"
      :key="item.code"
      type="button"
      :disabled="switching"
      :aria-pressed="item.code === currentLocaleCode"
      class="pearl-locale-pill-btn"
      :class="{ 'is-active': item.code === currentLocaleCode }"
      @click="selectLocale(item.code)"
    >
      {{ item.code.startsWith('zh') ? '中' : 'EN' }}
    </button>
  </div>
  <div v-else-if="props.inline" class="pearl-locale-segment" role="group" :aria-label="currentLocale?.name || 'Language'">
    <button
      v-for="item in availableLocales"
      :key="item.code"
      type="button"
      :disabled="switching"
      :aria-pressed="item.code === currentLocaleCode"
      class="pearl-locale-chip"
      :class="{ 'is-active': item.code === currentLocaleCode }"
      @click="selectLocale(item.code)"
    >
      {{ item.code.startsWith('zh') ? '中文' : 'EN' }}
    </button>
  </div>
  <div v-else class="relative" ref="dropdownRef">
    <button
      @click="toggleDropdown"
      :disabled="switching"
      class="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700"
      :title="currentLocale?.name"
    >
      <span class="text-base">{{ currentLocale?.flag }}</span>
      <span class="hidden sm:inline">{{ currentLocale?.code.toUpperCase() }}</span>
      <Icon
        name="chevronDown"
        size="xs"
        class="text-gray-400 transition-transform duration-200"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>

    <transition name="dropdown">
      <div
        v-if="isOpen"
        class="absolute right-0 z-50 mt-1 w-32 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-dark-700 dark:bg-dark-800"
      >
        <button
          v-for="locale in availableLocales"
          :key="locale.code"
          :disabled="switching"
          @click="selectLocale(locale.code)"
          class="flex w-full items-center gap-2 px-3 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-dark-700"
          :class="{
            'bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-400':
              locale.code === currentLocaleCode
          }"
        >
          <span class="text-base">{{ locale.flag }}</span>
          <span>{{ locale.name }}</span>
          <Icon v-if="locale.code === currentLocaleCode" name="check" size="sm" class="ml-auto text-primary-500" />
        </button>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'
import Icon from '@/components/icons/Icon.vue'
import { setLocale, availableLocales } from '@/i18n'

const props = withDefaults(defineProps<{ inline?: boolean; segmented?: boolean }>(), { inline: false, segmented: false })
const { locale, t } = useI18n()
const route = useRoute()
let appStore: ReturnType<typeof useAppStore> | null = null
try {
  appStore = useAppStore()
} catch {
  appStore = null
}

const isOpen = ref(false)
const dropdownRef = ref<HTMLElement | null>(null)
const switching = ref(false)

const currentLocaleCode = computed(() => locale.value)
const currentLocale = computed(() => availableLocales.find((l) => l.code === locale.value))

function toggleDropdown() {
  isOpen.value = !isOpen.value
}

async function selectLocale(code: string) {
  if (switching.value || code === currentLocaleCode.value) {
    isOpen.value = false
    return
  }
  switching.value = true
  try {
    await (route?.meta?.authLayout ? setLocale(code, 'auth') : setLocale(code))
    isOpen.value = false
    // 分组名称等内容由后端按请求语言返回，整页刷新让已加载的数据换成新语言
    if (!route?.meta?.authLayout) window.location.reload()
  } catch {
    appStore?.showError(t('common.loadFailed'))
  } finally {
    switching.value = false
  }
}

function handleClickOutside(event: MouseEvent) {
  if (dropdownRef.value && !dropdownRef.value.contains(event.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>

<style scoped>
.dropdown-enter-active,
.dropdown-leave-active {
  transition: color 0.15s ease, background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease, opacity 0.15s ease;
}

.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-4px);
}

.pearl-locale-segment {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-soft);
}

.pearl-locale-chip {
  min-width: 38px;
  padding: 4px 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--muted);
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
}

.pearl-locale-chip:hover:not(:disabled) {
  color: var(--text);
}

.pearl-locale-chip.is-active {
  background: var(--surface);
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 28%, var(--border));
  font-weight: 600;
}

.pearl-locale-pill {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 2px;
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.45));
}

.pearl-locale-pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 26px;
  padding: 0 7px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.pearl-locale-pill-btn:hover:not(:disabled) {
  color: var(--text);
}

.pearl-locale-pill-btn.is-active {
  background: var(--text);
  color: var(--surface);
}
</style>
