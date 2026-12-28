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

const activeRoutes = computed(() =>
  Array.isArray(props.modelValue) ? props.modelValue : [],
)

const isBatch1AllEnabled = computed(() =>
  BATCH_1_REACT_ROUTES.every((r) => activeRoutes.value.includes(r.path)),
)

const customRoutes = computed(() =>
  activeRoutes.value.filter((r) => !batch1PathSet.has(r)),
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
