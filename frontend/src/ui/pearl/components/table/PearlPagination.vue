<template>
  <div class="pearl-pagination">
    <div class="pearl-page-layout">
      <p class="pearl-page-summary"><strong>{{ fromItem.toLocaleString() }}–{{ toItem.toLocaleString() }}</strong><span>{{ t(totalIsLowerBound ? 'pagination.ofAtLeast' : 'pagination.of') }} {{ total.toLocaleString() }} {{ t('pagination.results') }}</span></p>
      <div class="pearl-page-controls" :class="{ 'has-page-jump': showJump }">
        <label v-if="showPageSizeSelector" class="pearl-page-size"><span>{{ t('pagination.perPage') }}</span><span class="pearl-page-size-field"><select :value="pageSize" :aria-label="t('pagination.perPage')" @change="handlePageSizeChange(($event.target as HTMLSelectElement).value)"><option v-for="option in pageSizeSelectOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select><ChevronDown :size="12" aria-hidden="true" /></span></label>
        <nav class="pearl-page-navigation" aria-label="Pagination">
          <button type="button" :disabled="page <= 1" :aria-label="t('pagination.previous')" @click="goToPage(page - 1)"><ChevronLeft :size="15" /></button>
          <div class="pearl-page-numbers"><button v-for="(pageNum,index) in visiblePages" :key="`${pageNum}-${index}`" type="button" :disabled="typeof pageNum !== 'number'" :data-ellipsis="typeof pageNum !== 'number' || undefined" :aria-label="typeof pageNum === 'number' ? t('pagination.goToPage', { page:pageNum }) : undefined" :aria-current="pageNum === page ? 'page' : undefined" @click="typeof pageNum === 'number' && goToPage(pageNum)">{{ pageNum }}</button></div>
          <span class="pearl-page-current">{{ t(totalIsLowerBound ? 'pagination.pageOfAtLeast' : 'pagination.pageOf', { page, total: totalPages }) }}</span>
          <button type="button" :disabled="page >= totalPages || total === 0" :aria-label="t('pagination.next')" @click="goToPage(page + 1)"><ChevronRight :size="15" /></button>
        </nav>
        <form v-if="showJump" class="pearl-page-jump" @submit.prevent="submitJump"><label><span>{{ t('pagination.jumpTo') }}</span><input v-model="jumpPage" type="number" min="1" :max="totalPages" :aria-label="t('pagination.jumpTo')" :placeholder="t('pagination.jumpPlaceholder')" @keyup.enter="submitJump" /></label><button type="button" :aria-label="t('pagination.jumpAction')" @click="submitJump">{{ t('pagination.jumpAction') }}</button></form>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronLeft, ChevronRight } from '@lucide/vue'
import { getConfiguredTablePageSizeOptions, normalizeTablePageSize } from '@/utils/tablePreferences'
import { setPersistedPageSize } from '@/composables/usePersistedPageSize'

const { t } = useI18n()

interface Props {
  total: number
  totalIsLowerBound?: boolean
  page: number
  pageSize: number
  pageSizeOptions?: number[]
  showPageSizeSelector?: boolean
  showJump?: boolean
}

interface Emits {
  (e: 'update:page', page: number): void
  (e: 'update:pageSize', pageSize: number): void
}

const props = withDefaults(defineProps<Props>(), {
  pageSizeOptions: () => getConfiguredTablePageSizeOptions(),
  showPageSizeSelector: true,
  showJump: false
})

const emit = defineEmits<Emits>()

const totalPages = computed(() => Math.max(1, Math.ceil(Math.max(0, props.total) / Math.max(1, props.pageSize))))

const fromItem = computed(() => {
  if (props.total === 0) return 0
  return (props.page - 1) * props.pageSize + 1
})

const toItem = computed(() => {
  const to = props.page * props.pageSize
  return to > props.total ? props.total : to
})

const pageSizeSelectOptions = computed(() => {
  const options = Array.from(
    new Set([
      ...props.pageSizeOptions,
      normalizeTablePageSize(props.pageSize)
    ])
  ).sort((a, b) => a - b)

  return options.map((size) => ({
    value: size,
    label: String(size)
  }))
})

const jumpPage = ref('')

const visiblePages = computed(() => {
  const pages: (number | string)[] = []
  const maxVisible = 7
  const total = totalPages.value

  if (total <= maxVisible) {
    // Show all pages if total is small
    for (let i = 1; i <= total; i++) {
      pages.push(i)
    }
  } else {
    // Always show first page
    pages.push(1)

    const start = Math.max(2, props.page - 2)
    const end = Math.min(total - 1, props.page + 2)

    // Add ellipsis before if needed
    if (start > 2) {
      pages.push('...')
    }

    // Add middle pages
    for (let i = start; i <= end; i++) {
      pages.push(i)
    }

    // Add ellipsis after if needed
    if (end < total - 1) {
      pages.push('...')
    }

    // Always show last page
    pages.push(total)
  }

  return pages
})

const goToPage = (newPage: number) => {
  if (newPage >= 1 && newPage <= totalPages.value && newPage !== props.page) {
    emit('update:page', newPage)
  }
}

const handlePageSizeChange = (value: string | number | boolean | null) => {
  if (value === null || typeof value === 'boolean') return
  const newPageSize = normalizeTablePageSize(typeof value === 'string' ? parseInt(value, 10) : value)
  setPersistedPageSize(newPageSize)
  emit('update:pageSize', newPageSize)
}

const submitJump = () => {
  const value = String(jumpPage.value).trim()
  if (!value) return
  const pageNum = Number.parseInt(value, 10)
  if (Number.isNaN(pageNum)) return
  const nextPage = Math.min(Math.max(pageNum, 1), totalPages.value)
  jumpPage.value = ''
  goToPage(nextPage)
}
</script>

<style scoped>
.pearl-pagination{container:pearl-pagination / inline-size;min-width:0;max-width:100%;color:var(--text,#34434a);background:var(--surface,#fff);padding:12px 15px}.pearl-page-layout{display:flex;align-items:center;justify-content:space-between;gap:18px;min-width:0}.pearl-page-summary{display:flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px;color:var(--muted,#7a8a92);font-variant-numeric:tabular-nums}.pearl-page-summary strong{font-size:12.5px;font-weight:500;color:var(--text,#34434a)}.pearl-page-controls{display:flex;align-items:center;justify-content:flex-end;gap:18px;min-width:0}.pearl-page-size{display:flex;align-items:center;gap:7px;white-space:nowrap;font-size:12px;color:var(--muted,#7a8a92)}.pearl-page-size-field{display:block;position:relative}.pearl-page-size select{appearance:none;min-width:62px;padding:6px 23px 6px 9px;min-height:31px;border:1px solid var(--border,#e1e6e8);border-radius:6px;background:var(--surface,#fff);font-size:12.5px;color:var(--text,#34434a);font-variant-numeric:tabular-nums;outline:none}.pearl-page-size-field>svg{position:absolute;right:7px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--muted,#7a8a92)}.pearl-page-navigation,.pearl-page-numbers{display:flex;align-items:center;gap:3px}.pearl-page-navigation button{display:grid;place-items:center;min-width:31px;height:31px;padding:5px 7px;border:1px solid transparent;border-radius:6px;background:transparent;font-size:12.5px;font-weight:450;color:var(--muted,#7a8a92);font-variant-numeric:tabular-nums;cursor:pointer}.pearl-page-navigation button:hover:not(:disabled){background:var(--surface-soft,#f4f6f7);color:var(--text,#34434a)}.pearl-page-navigation button[aria-current=page]{background:var(--accent-soft,#edf5f1);border-color:color-mix(in srgb,var(--accent,#648b83) 20%,transparent);color:var(--accent,#648b83);font-weight:550}.pearl-page-navigation button:disabled{opacity:.35;cursor:default}.pearl-page-navigation button[data-ellipsis=true]{opacity:.7;min-width:22px}.pearl-page-current{display:none;min-width:68px;text-align:center;white-space:nowrap;font-size:12.5px;font-variant-numeric:tabular-nums}.pearl-page-current>span{color:var(--muted,#7a8a92)}.pearl-page-jump{display:flex;align-items:center;gap:6px;font-size:12px}.pearl-page-jump label{display:flex;align-items:center;gap:7px;white-space:nowrap;color:var(--muted,#7a8a92)}.pearl-page-jump input{width:48px;min-width:0;min-height:31px;padding:5px 7px;border:1px solid var(--border,#e1e6e8);border-radius:6px;background:var(--surface,#fff);font-size:12.5px;color:var(--text,#34434a);font-variant-numeric:tabular-nums;appearance:textfield}.pearl-page-jump input::-webkit-inner-spin-button,.pearl-page-jump input::-webkit-outer-spin-button{appearance:none;margin:0}.pearl-page-jump>button{min-height:31px;padding:5px 8px;border:1px solid var(--border,#e1e6e8);border-radius:6px;background:var(--surface-soft,#f4f6f7);font-size:12px;color:var(--text,#34434a);white-space:nowrap;cursor:pointer}.pearl-pagination :focus-visible{outline:2px solid var(--accent,#648b83);outline-offset:2px}
@container pearl-pagination (max-width:1000px){.pearl-page-layout{align-items:flex-start;flex-direction:column;gap:10px}.pearl-page-controls{justify-content:space-between;width:100%;gap:12px}.pearl-page-summary{margin:0}.pearl-page-controls.has-page-jump{display:grid;grid-template-columns:auto minmax(0,1fr) auto}}
@container pearl-pagination (max-width:700px){.pearl-page-numbers{display:none}.pearl-page-current{display:block}.pearl-page-jump label>span{display:none}.pearl-page-controls{gap:8px}.pearl-page-controls.has-page-jump{grid-template-columns:auto minmax(0,1fr)}.pearl-page-jump{grid-column:1/-1;justify-content:flex-end}.pearl-page-jump label>span{display:inline}.pearl-page-navigation{justify-content:flex-end}.pearl-page-size select{min-width:56px}}
@container pearl-pagination (max-width:330px){.pearl-page-controls{gap:6px}.pearl-page-size>span:first-child{font-size:12px}.pearl-page-current{min-width:55px}.pearl-page-navigation button{min-width:28px;height:30px}.pearl-page-size select{min-width:51px;padding-left:6px}}
</style>
