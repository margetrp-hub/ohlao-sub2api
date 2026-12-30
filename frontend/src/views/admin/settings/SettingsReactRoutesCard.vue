<template>
  <div class="card">
    <div class="flex flex-wrap items-start justify-between gap-4 border-b border-ui-border px-6 py-4">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="text-lg font-semibold text-ui-text">
            {{ t('admin.settings.features.reactRoutes.title') }}
          </h2>
          <UiBadge :tone="activeRoutes.length > 0 ? 'success' : 'neutral'" variant="dot">
            {{
              activeRoutes.length > 0
                ? t('admin.settings.features.reactRoutes.statusPartial', { count: activeRoutes.length })
                : t('admin.settings.features.reactRoutes.statusVueOnly')
            }}
          </UiBadge>
        </div>
        <p class="mt-1 text-sm text-ui-muted">
          {{ t('admin.settings.features.reactRoutes.description') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="saving || activeRoutes.length === 0"
          data-testid="react-routes-rollback-all"
          @click="handleRollbackAll"
        >
          {{ t('admin.settings.features.reactRoutes.rollbackAllBtn') }}
        </button>
        <button
          type="button"
          class="btn btn-primary btn-sm"
          :disabled="saving"
          data-testid="react-routes-apply-now"
          @click="handleApplyNow"
        >
          {{ saving ? t('common.saving') : t('admin.settings.features.reactRoutes.applyNowBtn') }}
        </button>
      </div>
    </div>

    <div class="space-y-5 p-6">
      <!-- Batch 1: Ready Public Read-Only Pages -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              {{ t('admin.settings.features.reactRoutes.batch1Title') }}
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch1AllEnabled"
            :aria-label="t('admin.settings.features.reactRoutes.batch1Toggle')"
            data-testid="react-routes-batch1-toggle"
            @update:model-value="toggleBatch1All"
          />
        </div>

        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_1_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 2: User Read-Only & Light Interactive Pages -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 2 · {{ t('nav.availableChannels') }} / {{ t('nav.channelStatus') }} / {{ t('usage.title') }} / {{ t('nav.mySubscriptions') }} / {{ t('nav.myOrders') }}
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch2AllEnabled"
            aria-label="Toggle Batch 2 React routes"
            data-testid="react-routes-batch2-toggle"
            @update:model-value="toggleBatch2All"
          />
        </div>

        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_2_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 3: User Core Workbench -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 3 · {{ t('dashboard.title') }} / {{ t('keys.title') }} / {{ t('nav.profile') }} / {{ t('nav.redeem') }} / {{ t('nav.tickets') }} / {{ t('nav.team') }}
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch3AllEnabled"
            aria-label="Toggle Batch 3 React routes"
            data-testid="react-routes-batch3-toggle"
            @update:model-value="toggleBatch3All"
          />
        </div>

        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_3_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 4: Auth & OAuth -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 4 · {{ t('auth.signIn') }} / {{ t('auth.createAccount') }} / OAuth / MCP
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch4AllEnabled"
            aria-label="Toggle Batch 4 React routes"
            data-testid="react-routes-batch4-toggle"
            @update:model-value="toggleBatch4All"
          />
        </div>
        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_4_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 5: Payment -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 5 · {{ t('payment.title') }} / {{ t('payment.result.title') }}
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch5AllEnabled"
            aria-label="Toggle Batch 5 React routes"
            data-testid="react-routes-batch5-toggle"
            @update:model-value="toggleBatch5All"
          />
        </div>
        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_5_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 6: Home Portal -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 6 · {{ t('admin.settings.features.reactRoutes.routeHome') }} (/) / (/home)
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch6AllEnabled"
            aria-label="Toggle Batch 6 React routes"
            data-testid="react-routes-batch6-toggle"
            @update:model-value="toggleBatch6All"
          />
        </div>
        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_6_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Batch 7: Subsite Owner Workspace -->
      <div class="rounded-xl border border-ui-border p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ui-text">
              Batch 7 · {{ t('subsite.nav.subsiteWorkspace') }} (/subsite-admin)
            </p>
            <p class="mt-0.5 text-xs text-ui-muted">
              {{ t('admin.settings.features.reactRoutes.batch1Hint') }}
            </p>
          </div>
          <Toggle
            :model-value="isBatch7AllEnabled"
            aria-label="Toggle Batch 7 React routes"
            data-testid="react-routes-batch7-toggle"
            @update:model-value="toggleBatch7All"
          />
        </div>
        <div class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="item in BATCH_7_REACT_ROUTES"
            :key="item.path"
            class="flex items-center justify-between gap-2 rounded-lg border border-ui-border px-3 py-2"
          >
            <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-ui-border text-primary-600 focus:ring-primary-500"
                :checked="isRouteEnabled(item.path)"
                :data-testid="`react-route-check-${item.path}`"
                @change="toggleRoute(item.path)"
              />
              <span class="min-w-0 truncate text-sm text-ui-text">
                {{ t(item.labelKey) }}
                <code class="ml-1 font-mono text-xs text-ui-muted">{{ item.path }}</code>
              </span>
            </label>
            <a
              :href="item.previewPath"
              target="_blank"
              rel="noopener noreferrer"
              class="shrink-0 text-xs text-primary-600 hover:underline dark:text-primary-400"
            >
              {{ t('admin.settings.features.reactRoutes.previewLink') }}
            </a>
          </div>
        </div>
      </div>

      <!-- Custom C-side prefix input -->
      <div class="space-y-2">
        <label class="text-sm font-medium text-ui-text">
          {{ t('admin.settings.features.reactRoutes.customTitle') }}
        </label>
        <div class="flex flex-wrap items-center gap-2">
          <input
            v-model="customDraft"
            type="text"
            class="input max-w-sm font-mono text-sm"
            :placeholder="t('admin.settings.features.reactRoutes.customPlaceholder')"
            data-testid="react-routes-custom-input"
            @keydown.enter.prevent="addCustomRoute"
          />
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            data-testid="react-routes-custom-add"
            @click="addCustomRoute"
          >
            {{ t('admin.settings.features.reactRoutes.customAddBtn') }}
          </button>
        </div>
        <p v-if="customError" class="text-xs text-red-600 dark:text-red-400" role="alert">
          {{ customError }}
        </p>
        <p class="text-xs text-ui-muted">
          {{ t('admin.settings.features.reactRoutes.customHint') }}
        </p>

        <div v-if="customRoutes.length > 0" class="flex flex-wrap gap-2 pt-1">
          <span
            v-for="route in customRoutes"
            :key="route"
            class="inline-flex items-center gap-1.5 rounded-full border border-ui-border px-2.5 py-1 font-mono text-xs text-ui-text"
          >
            {{ route }}
            <button
              type="button"
              class="text-ui-muted hover:text-ui-text"
              :aria-label="`Remove ${route}`"
              @click="removeRoute(route)"
            >
              ×
            </button>
          </span>
        </div>
      </div>

      <!-- Roadmap summary -->
      <div class="border-t border-ui-border pt-3 text-xs text-ui-muted">
        <span class="font-medium text-ui-text">
          {{ t('admin.settings.features.reactRoutes.plannedTitle') }}:
        </span>
        {{ t('admin.settings.features.reactRoutes.plannedBatches') }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiBadge } from '@ai-design-system/ui/primitives'
import Toggle from '@/components/common/Toggle.vue'
import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  BATCH_1_REACT_ROUTES,
  BATCH_2_REACT_ROUTES,
  BATCH_3_REACT_ROUTES,
  BATCH_4_REACT_ROUTES,
  BATCH_5_REACT_ROUTES,
  BATCH_6_REACT_ROUTES,
  BATCH_7_REACT_ROUTES,
  normalizeFrontendReactRoutes,
  validateFrontendReactRoute,
} from '@/utils/frontendPlane'

const props = defineProps<{
  modelValue: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [routes: string[]]
}>()

const { t } = useI18n()
const appStore = useAppStore()
const saving = ref(false)
const customDraft = ref('')
const customError = ref('')

const batch1PathSet = new Set<string>(BATCH_1_REACT_ROUTES.map((r) => r.path))
const batch2PathSet = new Set<string>(BATCH_2_REACT_ROUTES.map((r) => r.path))
const batch3PathSet = new Set<string>(BATCH_3_REACT_ROUTES.map((r) => r.path))
const batch4PathSet = new Set<string>(BATCH_4_REACT_ROUTES.map((r) => r.path))
const batch5PathSet = new Set<string>(BATCH_5_REACT_ROUTES.map((r) => r.path))
const batch6PathSet = new Set<string>(BATCH_6_REACT_ROUTES.map((r) => r.path))
const batch7PathSet = new Set<string>(BATCH_7_REACT_ROUTES.map((r) => r.path))
const presetPathSet = new Set<string>([...batch1PathSet, ...batch2PathSet, ...batch3PathSet, ...batch4PathSet, ...batch5PathSet, ...batch6PathSet, ...batch7PathSet])

const activeRoutes = computed(() =>
  Array.isArray(props.modelValue) ? props.modelValue : [],
)

const isBatch1AllEnabled = computed(() =>
  BATCH_1_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch2AllEnabled = computed(() =>
  BATCH_2_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch3AllEnabled = computed(() =>
  BATCH_3_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch4AllEnabled = computed(() =>
  BATCH_4_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch5AllEnabled = computed(() =>
  BATCH_5_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch6AllEnabled = computed(() =>
  BATCH_6_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const isBatch7AllEnabled = computed(() =>
  BATCH_7_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const customRoutes = computed(() =>
  activeRoutes.value.filter((r) => !presetPathSet.has(r)),
)

function setRoutes(next: string[]) {
  emit('update:modelValue', normalizeFrontendReactRoutes(next))
}

function isRouteEnabled(path: string): boolean {
  return activeRoutes.value.includes(path)
}

function toggleRoute(path: string) {
  if (isRouteEnabled(path)) {
    setRoutes(activeRoutes.value.filter((item) => item !== path))
  } else {
    setRoutes([...activeRoutes.value, path])
  }
}

function toggleBatch1All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch1PathSet.has(item))
  if (enabled) {
    setRoutes([...BATCH_1_REACT_ROUTES.map((r) => r.path), ...rest])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch2All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch2PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_2_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch3All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch3PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_3_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch4All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch4PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_4_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch5All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch5PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_5_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch6All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch6PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_6_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function toggleBatch7All(enabled: boolean) {
  const rest = activeRoutes.value.filter((item) => !batch7PathSet.has(item))
  if (enabled) {
    setRoutes([...rest, ...BATCH_7_REACT_ROUTES.map((r) => r.path)])
  } else {
    setRoutes(rest)
  }
}

function addCustomRoute() {
  customError.value = ''
  const result = validateFrontendReactRoute(customDraft.value)
  if (!result.valid) {
    if (result.error === 'mustStartWithSlash') {
      customError.value = t('admin.settings.features.reactRoutes.errMustStartWithSlash')
    } else if (result.error === 'reservedRoute') {
      customError.value = t('admin.settings.features.reactRoutes.errReservedRoute')
    } else if (result.error !== 'empty') {
      customError.value = t('admin.settings.features.reactRoutes.errInvalidFormat')
    }
    return
  }
  if (activeRoutes.value.includes(result.normalized)) {
    customError.value = t('admin.settings.features.reactRoutes.errDuplicate')
    return
  }
  setRoutes([...activeRoutes.value, result.normalized])
  customDraft.value = ''
}

function removeRoute(path: string) {
  setRoutes(activeRoutes.value.filter((item) => item !== path))
}

async function persistRoutes(routes: string[], successMessage: string) {
  saving.value = true
  try {
    const updated = await adminAPI.settings.updateSettings({
      frontend_react_routes: routes,
    })
    const nextRoutes = Array.isArray(updated.frontend_react_routes)
      ? [...updated.frontend_react_routes]
      : [...routes]
    emit('update:modelValue', nextRoutes)
    await appStore.fetchPublicSettings(true)
    appStore.showSuccess(successMessage)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    saving.value = false
  }
}

async function handleApplyNow() {
  await persistRoutes(
    normalizeFrontendReactRoutes(activeRoutes.value),
    t('admin.settings.features.reactRoutes.applySuccess'),
  )
}

async function handleRollbackAll() {
  await persistRoutes([], t('admin.settings.features.reactRoutes.rollbackSuccess'))
}
</script>
