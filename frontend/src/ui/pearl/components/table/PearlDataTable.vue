<template>
  <div v-if="!isDesktopViewport" class="pearl-mobile-table data-table-mobile" :data-virtual="shouldVirtualizeMobile || undefined" :aria-busy="loading || refreshing" :style="{ '--pearl-record-height': `${dataColumns.length * 42 + 60}px` }">
    <div v-if="error && data.length && !loading" class="pearl-table-error" role="alert">
      <span>{{ t('common.refreshFailed') }}</span>
      <button type="button" class="btn btn-secondary" :disabled="refreshing" @click="emit('retry')">{{ t('common.tryAgain') }}</button>
    </div>
    <div v-if="refreshing" class="pearl-table-updating" role="status"><i /><span class="sr-only">{{ t('common.refreshing') }}</span></div>
    <div v-if="!loading && data?.length && (selectable || sortableColumns.length)" class="pearl-mobile-controls">
      <label v-if="selectable" class="pearl-table-selection"><input type="checkbox" :checked="allVisibleSelected" :indeterminate="someVisibleSelected" data-test="select-all-mobile" @change="toggleAllVisible(($event.target as HTMLInputElement).checked)" /><span>{{ t('common.selectAll') }}</span></label>
      <div v-if="sortableColumns.length" class="pearl-mobile-sort"><select :value="sortKey" :aria-label="t('common.sortField')" @change="handleSort(($event.target as HTMLSelectElement).value)"><option v-if="!sortKey" value="" disabled>{{ t('common.sort') }}</option><option v-for="column in sortableColumns" :key="column.key" :value="column.key">{{ column.label }}</option></select><button type="button" :disabled="!sortKey" :aria-label="sortOrder === 'asc' ? t('common.sortDesc') : t('common.sortAsc')" @click="handleSort(sortKey)"><ArrowUpWideNarrow v-if="sortOrder === 'asc'" :size="15" /><ArrowDownWideNarrow v-else :size="15" /></button></div>
    </div>
    <template v-if="loading"><div v-for="i in 4" :key="i" class="pearl-record-skeleton data-table-mobile-card data-table-mobile-card--loading" role="status" :aria-label="t('common.loading')"><span class="ui-skeleton pearl-loading-block pearl-skeleton pearl-skeleton-title" /><span v-for="j in 3" :key="j" class="ui-skeleton pearl-loading-block pearl-skeleton" /></div></template>
    <div v-else-if="!data?.length" class="pearl-table-empty data-table-mobile-empty">
      <template v-if="error"><p role="alert">{{ t('common.loadFailed') }}</p><button type="button" class="btn btn-secondary" @click="emit('retry')">{{ t('common.tryAgain') }}</button></template>
      <slot v-else name="empty"><span class="pearl-empty-symbol"><Inbox :size="22" /></span><p>{{ t('empty.noData') }}</p></slot>
    </div>
    <div v-else ref="mobileRowsRef" class="pearl-mobile-rows">
      <div v-if="mobilePaddingTop > 0" :style="{ height: `${mobilePaddingTop}px` }" aria-hidden="true" />
      <article v-for="{ row, index, measure } in mobileRenderRows" :key="resolveRowKey(row, index)" :ref="measure ? measureMobileElement : undefined" :data-index="index" class="pearl-record data-table-mobile-card" :data-row-id="resolveRowKey(row,index)" :data-selected="selectable && isRowSelected(row,index) ? 'true' : undefined" :data-inspected="inspectedKey === resolveRowKey(row,index) ? 'true' : undefined" :data-clickable="clickableRows || undefined" :tabindex="clickableRows ? 0 : undefined" @click="clickableRows && emit('rowClick',row)" @keydown.enter.self="clickableRows && emit('rowClick',row)">
        <div v-if="selectable" class="pearl-record-select"><input type="checkbox" :checked="isRowSelected(row,index)" :aria-label="getRowSelectionLabel(row,index)" data-test="select-row" @click.stop @change="toggleRowSelection(row,index,($event.target as HTMLInputElement).checked)" /></div>
        <dl class="pearl-record-fields">
          <div v-for="(column, columnIndex) in dataColumns" :key="column.key" :data-field="column.key" class="pearl-record-field min-w-0" :class="{ 'pearl-record-primary': columnIndex === 0 }"><dt class="data-table-mobile-label">{{ column.label }}</dt><div class="data-table-mobile-value min-w-0 max-w-full"><slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">{{ column.formatter ? column.formatter(row[column.key],row) : row[column.key] ?? '—' }}</slot></div></div>
        </dl>
        <footer v-if="hasActionsColumn" class="pearl-record-actions data-table-mobile-actions"><slot name="cell-actions" :row="row" :value="row.actions" /></footer>
        <div v-if="expandedRowKey === resolveRowKey(row,index)" class="pearl-record-detail"><slot name="expanded-row" :row="row" /></div>
      </article>
      <div v-if="mobilePaddingBottom > 0" :style="{ height: `${mobilePaddingBottom}px` }" aria-hidden="true" />
    </div>
  </div>
  <div v-else ref="tableWrapperRef" class="pearl-table-scroll table-wrapper" :class="{ 'is-scrollable': isScrollable, 'at-left': atLeft, 'at-right': atRight }" @scroll.passive="checkScrollable" :data-virtual="shouldVirtualize || undefined" :data-selectable="selectable || undefined" :data-density="columns.length >= 10 ? 'dense' : 'normal'" :aria-busy="loading || refreshing" tabindex="0" :aria-label="t('common.scrollableTable')">
    <div v-if="error && data.length && !loading" class="pearl-table-error" role="alert">
      <span>{{ t('common.refreshFailed') }}</span>
      <button type="button" class="btn btn-secondary" :disabled="refreshing" @click="emit('retry')">{{ t('common.tryAgain') }}</button>
    </div>
    <div v-if="refreshing" class="pearl-table-updating" role="status"><i /><span class="sr-only">{{ t('common.refreshing') }}</span></div>
    <table ref="tableRef" class="pearl-table" :class="{ 'is-columns-locked': isColumnsLocked }" :style="lockedTableStyle">
      <colgroup v-if="isColumnsLocked">
        <col v-for="(width, colIdx) in lockedColumnWidths" :key="colIdx" :style="{ width: `${width}px` }" />
      </colgroup>
      <thead class="pearl-table-head table-header"><tr>
        <th v-if="selectable" scope="col" class="pearl-selection-cell pearl-table-heading" :class="{ 'pearl-sticky-cell pearl-sticky-select': stickyFirstColumn }"><input type="checkbox" :checked="allVisibleSelected" :indeterminate="someVisibleSelected" :aria-label="t('common.selectAll')" data-test="select-all" :disabled="loading || !data?.length" @change="toggleAllVisible(($event.target as HTMLInputElement).checked)" /></th>
        <th v-for="(column,index) in columns" :key="column.key" scope="col" :data-field="column.key" :aria-sort="column.sortable ? getColumnAriaSort(column.key) : undefined" :tabindex="column.sortable ? 0 : undefined" :class="['pearl-table-heading',getStickyColumnClass(column,index),column.class]" :data-sortable="column.sortable || undefined" @click="column.sortable && handleSort(column.key)" @keydown.enter.prevent="column.sortable && handleSort(column.key)" @keydown.space.prevent="column.sortable && handleSort(column.key)">
          <div :class="['pearl-heading-content',getHeaderContentAlignmentClass(column)]"><slot :name="`header-${column.key}`" :column="column" :sort-key="sortKey" :sort-order="sortOrder"><span>{{ column.label }}</span></slot><span v-if="column.sortable" class="pearl-sort-pair" aria-hidden="true"><ChevronUp :size="11" :data-active="sortKey === column.key && sortOrder === 'asc' || undefined" /><ChevronDown :size="11" :data-active="sortKey === column.key && sortOrder === 'desc' || undefined" /></span></div>
        </th>
      </tr></thead>
      <tbody class="pearl-table-body table-body">
        <template v-if="loading"><tr v-for="i in 5" :key="i" class="pearl-loading-row"><td v-if="selectable" class="pearl-selection-cell"><span class="ui-skeleton pearl-loading-block pearl-skeleton pearl-skeleton-check" /></td><td v-for="(column,index) in columns" :key="column.key"><span class="ui-skeleton pearl-loading-block pearl-skeleton" :style="{ width: index === 0 ? '72%' : '58%' }" /></td></tr></template>
        <tr v-else-if="!data?.length"><td :colspan="tableColumnCount"><div class="pearl-table-empty">
          <template v-if="error"><p role="alert">{{ t('common.loadFailed') }}</p><button type="button" class="btn btn-secondary" @click="emit('retry')">{{ t('common.tryAgain') }}</button></template>
          <slot v-else name="empty"><span class="pearl-empty-symbol"><Inbox :size="22" /></span><p>{{ t('empty.noData') }}</p></slot>
        </div></td></tr>
        <template v-else>
          <tr v-if="virtualPaddingTop > 0" class="pearl-virtual-spacer" aria-hidden="true"><td :colspan="tableColumnCount" :style="{ height: virtualPaddingTop + 'px', padding:0, border:'none' }" /></tr>
          <template v-for="item in renderRows" :key="resolveRowKey(item.row,item.index)">
            <tr :data-row-id="resolveRowKey(item.row,item.index)" :data-expanded="expandedRowKey === resolveRowKey(item.row,item.index) ? 'true' : undefined" :data-inspected="inspectedKey === resolveRowKey(item.row,item.index) ? 'true' : undefined" :data-index="item.index" :ref="item.measure ? measureElement : undefined" :data-selected="selectable && isRowSelected(item.row,item.index) ? 'true' : undefined" :data-clickable="clickableRows || undefined" :tabindex="clickableRows ? 0 : undefined" @click="clickableRows && emit('rowClick',item.row)" @keydown.enter.self="clickableRows && emit('rowClick',item.row)">
              <td v-if="selectable" class="pearl-selection-cell" :class="{ 'pearl-sticky-cell pearl-sticky-select': stickyFirstColumn }"><input type="checkbox" :checked="isRowSelected(item.row,item.index)" :aria-label="getRowSelectionLabel(item.row,item.index)" data-test="select-row" @click.stop @change="toggleRowSelection(item.row,item.index,($event.target as HTMLInputElement).checked)" /></td>
              <td v-for="(column,colIndex) in columns" :key="column.key" :data-field="column.key" :class="[getStickyColumnClass(column,colIndex),column.class]"><slot :name="`cell-${column.key}`" :row="item.row" :value="item.row[column.key]">{{ column.formatter ? column.formatter(item.row[column.key],item.row) : item.row[column.key] ?? '—' }}</slot></td>
            </tr>
            <tr v-if="expandedRowKey === resolveRowKey(item.row,item.index)" class="pearl-detail-row"><td :colspan="tableColumnCount" class="data-table-expanded-cell"><slot name="expanded-row" :row="item.row" /></td></tr>
          </template>
          <tr v-if="virtualPaddingBottom > 0" class="pearl-virtual-spacer" aria-hidden="true"><td :colspan="tableColumnCount" :style="{ height:virtualPaddingBottom+'px',padding:0,border:'none' }" /></tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useVirtualizer, useWindowVirtualizer, observeElementRect as observeElementRectDefault, measureElement as measureElementDefault } from '@tanstack/vue-virtual'
import { useI18n } from 'vue-i18n'
import type { Column } from '@/components/common/types'
import { ArrowDownWideNarrow, ArrowUpWideNarrow, ChevronDown, ChevronUp, Inbox } from '@lucide/vue'

const { t } = useI18n()

const desktopViewportQuery = '(min-width: 768px)'
const isDesktopViewport = ref(
  typeof window === 'undefined' ? true : window.matchMedia(desktopViewportQuery).matches
)

const emit = defineEmits<{
  retry: []
  sort: [key: string, order: 'asc' | 'desc']
  rowClick: [row: any]
  'update:selectedKeys': [keys: Array<string | number>]
  selectionChange: [keys: Array<string | number>]
}>()

// 表格容器与固定列宽锁引用
const tableWrapperRef = ref<HTMLElement | null>(null)
const tableRef = ref<HTMLTableElement | null>(null)
const isScrollable = ref(false)
const atLeft = ref(true)
const atRight = ref(true)
const lockedColumnWidths = ref<number[]>([])
const lockedTableWidth = ref<number>(0)
let columnLockFrame = 0
let lastWrapperClientWidth = 0

// --- 虚拟滚动「整表空白」根治 ---
// 根因:本组件根 .table-wrapper 为 flex:1 / min-h-0,高度由父级 flex 链决定。@tanstack 虚拟化器
// 仅在 observeElementRect 回调里写 scrollRect;一旦该回调读到 0 高度(加载瞬间 flex 未结算,或
// 滚动中动态行高校正触发的 reflow),scrollRect 被钉死为 0 → calculateRange 返回 null → 整表空白。
// 对策(见下方 virtualizer 选项):
//   1) 覆写 observeElementRect,直接丢弃 height<=0 的读数,scrollRect 永不被钉成 0;
//   2) initialRect 给一屏兜底高度,首个有效读数到来前也有行可渲染,绝不空白。
// 兜底高度:表格区域大致 = 视口高度 - 顶栏/外边距/筛选/分页 ≈ 320px
const estimatedViewportHeight = () => {
  if (typeof window === 'undefined') return 600
  return Math.max(window.innerHeight - 320, 400)
}

// Use the browser's completed layout rather than forcing one while Vue is still
// mounting the table. initialRect keeps rows visible until the first observation.
const observeElementRectNonZero = (
  instance: any,
  cb: (rect: { width: number; height: number }) => void
) => {
  const element = instance.scrollElement
  if (!element) return
  if (typeof ResizeObserver === 'undefined') {
    return observeElementRectDefault(instance, rect => { if (rect.height > 0) cb(rect) })
  }
  const observer = new ResizeObserver(entries => {
    const entry = entries[0]
    if (!entry) return
    const box = entry.borderBoxSize?.[0]
    const width = Math.round(box?.inlineSize ?? entry.contentRect.width)
    const height = Math.round(box?.blockSize ?? entry.contentRect.height)
    if (height > 0) cb({ width, height })
  })
  observer.observe(element, { box: 'border-box' })
  return () => observer.disconnect()
}

// 检查是否可滚动
const checkScrollable = () => {
  const el = tableWrapperRef.value
  if (!el) return
  const range = el.scrollWidth - el.clientWidth
  isScrollable.value = range > 1
  atLeft.value = el.scrollLeft <= 1
  atRight.value = el.scrollLeft >= range - 1
}

// 监听尺寸变化
let resizeObserver: ResizeObserver | null = null
let resizeHandler: (() => void) | null = null
let desktopViewportMediaQuery: MediaQueryList | null = null
let desktopViewportListener: ((event: MediaQueryListEvent) => void) | null = null

const detachDesktopTableTracking = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
    resizeHandler = null
  }
}

const attachDesktopTableTracking = () => {
  if (tableWrapperRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      checkScrollable()
      const wrapper = tableWrapperRef.value
      if (wrapper && isColumnsLocked.value) {
        const currentWidth = Math.floor(wrapper.clientWidth)
        if (currentWidth > 0 && Math.abs(currentWidth - lastWrapperClientWidth) >= 2) {
          unlockVirtualColumnWidths()
          scheduleColumnWidthLock()
        }
      }
    })
    resizeObserver.observe(tableWrapperRef.value)
    const table = tableWrapperRef.value.querySelector('table')
    if (table) resizeObserver.observe(table)
  } else {
    checkScrollable()
    // 降级方案：不支持 ResizeObserver 时使用 window resize
    resizeHandler = () => {
      checkScrollable()
    }
    window.addEventListener('resize', resizeHandler)
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    desktopViewportMediaQuery = window.matchMedia(desktopViewportQuery)
    isDesktopViewport.value = desktopViewportMediaQuery.matches
    desktopViewportListener = (event: MediaQueryListEvent) => {
      isDesktopViewport.value = event.matches
    }
    if (typeof desktopViewportMediaQuery.addEventListener === 'function') {
      desktopViewportMediaQuery.addEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.addListener(desktopViewportListener)
    }
  }
})

onUnmounted(() => {
  cancelAnimationFrame(columnLockFrame)
  detachDesktopTableTracking()
  if (desktopViewportMediaQuery && desktopViewportListener) {
    if (typeof desktopViewportMediaQuery.removeEventListener === 'function') {
      desktopViewportMediaQuery.removeEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.removeListener(desktopViewportListener)
    }
    desktopViewportListener = null
  }
  desktopViewportMediaQuery = null
})

interface Props {
  columns: Column[]
  data: any[]
  loading?: boolean
  refreshing?: boolean
  error?: boolean
  stickyFirstColumn?: boolean
  stickyActionsColumn?: boolean
  rowKey?: string | ((row: any) => string | number)
  /**
   * Default sort configuration (only applied when there is no persisted sort state)
   */
  defaultSortKey?: string
  defaultSortOrder?: 'asc' | 'desc'
  /**
   * Persist sort state (key + order) to localStorage using this key.
   * If provided, DataTable will load the stored sort state on mount.
   */
  sortStorageKey?: string
  /**
   * Enable server-side sorting mode. When true, clicking sort headers
   * will emit 'sort' events instead of performing client-side sorting.
   */
  serverSideSort?: boolean
  /** Emit 'rowClick' on row/card click and show pointer cursor (interactive cells should @click.stop) */
  clickableRows?: boolean
  /** Estimated row height in px for the virtualizer (default 56) */
  estimateRowHeight?: number
  /** Number of rows to render beyond the visible area (default 5) */
  overscan?: number
  /**
   * Virtualize when the row count reaches this threshold (default 100).
   * Standard 10–50 row pages render directly in document flow, avoiding both
   * nested vertical scroll trapping and variable-row-height scroll compensation jank.
   */
  virtualizeThreshold?: number
  /** Enable controlled row selection. Stable row keys are strongly recommended. */
  selectable?: boolean
  /** Selected row keys. Keys outside the current data page are preserved. */
  selectedKeys?: Array<string | number>
  /** Accessible label for a row selection checkbox. */
  selectionLabel?: string | ((row: any) => string)
  inspectedKey?: string | number | null
  expandedRowKey?: string | number | null
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  stickyFirstColumn: true,
  stickyActionsColumn: true,
  defaultSortOrder: 'asc',
  serverSideSort: false,
  selectable: false,
  selectedKeys: () => []
})

const sortKey = ref<string>('')
const sortOrder = ref<'asc' | 'desc'>('asc')

type PersistedSortState = {
  key: string
  order: 'asc' | 'desc'
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

const getSortableKeys = () => {
  const keys = new Set<string>()
  for (const col of props.columns) {
    if (col.sortable) keys.add(col.key)
  }
  return keys
}

const normalizeSortKey = (candidate: string) => {
  if (!candidate) return ''
  const sortableKeys = getSortableKeys()
  return sortableKeys.has(candidate) ? candidate : ''
}

const normalizeSortOrder = (candidate: any): 'asc' | 'desc' => {
  return candidate === 'desc' ? 'desc' : 'asc'
}

const readPersistedSortState = (): PersistedSortState | null => {
  if (!props.sortStorageKey) return null
  try {
    const raw = localStorage.getItem(props.sortStorageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedSortState>
    const key = normalizeSortKey(typeof parsed.key === 'string' ? parsed.key : '')
    if (!key) return null
    return { key, order: normalizeSortOrder(parsed.order) }
  } catch (e) {
    console.error('[DataTable] Failed to read persisted sort state:', e)
    return null
  }
}

const writePersistedSortState = (state: PersistedSortState) => {
  if (!props.sortStorageKey) return
  try {
    localStorage.setItem(props.sortStorageKey, JSON.stringify(state))
  } catch (e) {
    console.error('[DataTable] Failed to persist sort state:', e)
  }
}

const resolveInitialSortState = (): PersistedSortState | null => {
  const persisted = readPersistedSortState()
  if (persisted) return persisted

  const key = normalizeSortKey(props.defaultSortKey || '')
  if (!key) return null
  return { key, order: normalizeSortOrder(props.defaultSortOrder) }
}

const applySortState = (state: PersistedSortState | null) => {
  if (!state) return
  sortKey.value = state.key
  sortOrder.value = state.order
}

const getColumnAriaSort = (key: string) => {
  if (sortKey.value !== key) return 'none'
  return sortOrder.value === 'asc' ? 'ascending' : 'descending'
}

const getHeaderContentAlignmentClass = (column: Column) => {
  const className = column.class || ''
  if (className.includes('text-center')) return 'is-centered'
  if (className.includes('text-right')) return 'is-end'
  return ''
}

const isNullishOrEmpty = (value: any) => value === null || value === undefined || value === ''

const toFiniteNumberOrNull = (value: any): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  return null
}

const toSortableString = (value: any): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString()
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const compareSortValues = (a: any, b: any): number => {
  const aEmpty = isNullishOrEmpty(a)
  const bEmpty = isNullishOrEmpty(b)
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return 1
  if (bEmpty) return -1

  const aNum = toFiniteNumberOrNull(a)
  const bNum = toFiniteNumberOrNull(b)
  if (aNum !== null && bNum !== null) {
    if (aNum === bNum) return 0
    return aNum < bNum ? -1 : 1
  }

  const aStr = toSortableString(a)
  const bStr = toSortableString(b)
  const res = collator.compare(aStr, bStr)
  if (res === 0) return 0
  return res < 0 ? -1 : 1
}
const resolveStableRowKey = (row: any): string | number | undefined => {
  if (typeof props.rowKey === 'function') {
    const key = props.rowKey(row)
    return key ?? undefined
  }
  if (typeof props.rowKey === 'string' && props.rowKey) {
    const key = row?.[props.rowKey]
    return key ?? undefined
  }
  const key = row?.id
  return key ?? undefined
}

const resolveRowKey = (row: any, index: number) => resolveStableRowKey(row) ?? index

const dataColumns = computed(() => props.columns.filter((column) => column.key !== 'actions'))
const sortableColumns = computed(() => props.columns.filter(column => column.sortable))
const columnsSignature = computed(() =>
  props.columns.map((column) => `${column.key}:${column.sortable ? '1' : '0'}`).join('|')
)

watch(
  isDesktopViewport,
  async (isDesktop) => {
    detachDesktopTableTracking()
    if (!isDesktop) return
    await nextTick()
    attachDesktopTableTracking()
  },
  { immediate: true, flush: 'post' }
)

// 数据/列变化时重新检查滚动状态
watch(
  [() => props.data.length, columnsSignature, () => props.loading],
  async () => {
    await nextTick()
    // ResizeObserver sees both the viewport and table after browser layout.
    // Reading scrollWidth here forced layout in the middle of data rendering.
    if (typeof ResizeObserver === 'undefined') checkScrollable()
  },
  { flush: 'post' }
)

const handleSort = (key: string) => {
  let newOrder: 'asc' | 'desc' = 'asc'
  if (sortKey.value === key) {
    newOrder = sortOrder.value === 'asc' ? 'desc' : 'asc'
  }

  if (props.serverSideSort) {
    // Server-side sort mode: emit event and update internal state for UI feedback
    sortKey.value = key
    sortOrder.value = newOrder
    emit('sort', key, newOrder)
  } else {
    // Client-side sort mode: just update internal state
    sortKey.value = key
    sortOrder.value = newOrder
  }
}

const sortedData = computed(() => {
  // Server-side sort mode: return data as-is (server handles sorting)
  if (props.serverSideSort || !sortKey.value || !props.data) return props.data

  const key = sortKey.value
  const order = sortOrder.value

  // Stable sort (tie-break with original index) to avoid jitter when values are equal.
  return props.data
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const cmp = compareSortValues(a.row?.[key], b.row?.[key])
      if (cmp !== 0) return order === 'asc' ? cmp : -cmp
      return a.index - b.index
    })
    .map(item => item.row)
})

const tableColumnCount = computed(() => props.columns.length + (props.selectable ? 1 : 0))
const selectedKeySet = computed(() => new Set(props.selectedKeys))
const visibleRowKeys = computed(() =>
  (sortedData.value ?? []).map((row, index) => resolveRowKey(row, index))
)
const allVisibleSelected = computed(() =>
  visibleRowKeys.value.length > 0
  && visibleRowKeys.value.every((key) => selectedKeySet.value.has(key))
)
const someVisibleSelected = computed(() => {
  if (allVisibleSelected.value) return false
  return visibleRowKeys.value.some((key) => selectedKeySet.value.has(key))
})

const emitSelection = (next: Set<string | number>) => {
  const keys = Array.from(next)
  emit('update:selectedKeys', keys)
  emit('selectionChange', keys)
}

const isRowSelected = (row: any, index: number) =>
  selectedKeySet.value.has(resolveRowKey(row, index))

const getRowSelectionLabel = (row: any, index: number) => {
  if (typeof props.selectionLabel === 'function') return props.selectionLabel(row)
  if (props.selectionLabel) return props.selectionLabel
  return `${t('common.selectOption')} ${resolveRowKey(row, index)}`
}

const toggleRowSelection = (row: any, index: number, checked: boolean) => {
  const next = new Set(props.selectedKeys)
  const key = resolveRowKey(row, index)
  if (checked) next.add(key)
  else next.delete(key)
  emitSelection(next)
}

const toggleAllVisible = (checked: boolean) => {
  const next = new Set(props.selectedKeys)
  for (const key of visibleRowKeys.value) {
    if (checked) next.add(key)
    else next.delete(key)
  }
  emitSelection(next)
}

// --- Virtual scrolling ---
// 是否启用虚拟化:仅桌面端且行数超过阈值时开启。小列表全量渲染,彻底绕开虚拟器的
// 估算/测量/滚动补偿链路,消除可变行高与列宽重算导致的滚动抖动。
const shouldVirtualize = computed(() =>
  // An expanded detail spans a second table row, outside a virtual row's measurement.
  props.expandedRowKey == null && isDesktopViewport.value && (sortedData.value?.length ?? 0) >= (props.virtualizeThreshold ?? 100)
)

const shouldVirtualizeMobile = computed(() =>
  props.expandedRowKey == null && !isDesktopViewport.value && (sortedData.value?.length ?? 0) >= (props.virtualizeThreshold ?? 100)
)

watch(shouldVirtualizeMobile, (enabled) => {
  if (typeof document === 'undefined') return
  if (enabled) document.documentElement.dataset.pearlVirtualTable = 'true'
  else delete document.documentElement.dataset.pearlVirtualTable
}, { immediate: true })

// Apply one ResizeObserver delivery in one frame. Updating virtual rows inside
// the observer changes the observed table again, producing resize-loop errors.
const pendingRowSizes = new Map<Element, { instance: any; index: number; key: unknown; size: number }>()
let rowSizeFrame = 0
onUnmounted(() => {
  if (typeof document !== 'undefined') delete document.documentElement.dataset.pearlVirtualTable
  cancelAnimationFrame(rowSizeFrame)
  pendingRowSizes.clear()
})
const measureRenderedItem = (element: Element, entry: ResizeObserverEntry | undefined, instance: any) => {
  const index = instance.indexFromElement(element)
  const key = instance.options.getItemKey(index)
  const previous = instance.itemSizeCache.get(key) ?? instance.options.estimateSize(index)
  if (!entry && typeof ResizeObserver !== 'undefined') return previous
  const measured = measureElementDefault(element, entry, instance)
  if (measured > 0 && measured !== previous) {
    pendingRowSizes.set(element, { instance, index, key, size: measured })
    if (!rowSizeFrame) rowSizeFrame = requestAnimationFrame(() => {
      rowSizeFrame = 0
      for (const [row, item] of pendingRowSizes) {
        if (row.isConnected && item.instance.options.enabled && item.instance.options.getItemKey(item.index) === item.key) {
          item.instance.resizeItem(item.index, item.size)
        }
      }
      pendingRowSizes.clear()
    })
  }
  return previous
}

const rowVirtualizer = useVirtualizer(computed(() => ({
  enabled: shouldVirtualize.value && !props.loading,
  count: shouldVirtualize.value ? (sortedData.value?.length ?? 0) : 0,
  getScrollElement: () => tableWrapperRef.value,
  // 用行主键(与模板 :key 一致)而非默认的 index 作为 itemSizeCache 键,
  // 这样排序/筛选/跨阈值来回都能复用正确的已测行高,而不是残留的按 index 缓存 → 消除高度校正抖动。
  getItemKey: (index: number) => {
    const row = sortedData.value?.[index]
    return row != null ? resolveRowKey(row, index) : index
  },
  estimateSize: () => props.estimateRowHeight ?? 56,
  overscan: props.overscan ?? 5,
  // 兜底高度:首个有效高度读数到来前,先按一屏渲染,避免空白帧
  initialRect: { width: 0, height: estimatedViewportHeight() },
  // 关键:过滤 0 高度读数,杜绝 scrollRect 被钉成 0 → calculateRange 返回 null → 整表空白
  observeElementRect: observeElementRectNonZero,
  // A template ref runs between DOM writes. Reading offsetHeight there once per
  // row repeatedly lays out the whole table. Register the observer immediately,
  // retain the last size/estimate, and accept real dimensions from its callback.
  measureElement: measureRenderedItem,
  // measureRenderedItem batches all entries into one frame, rather than a
  // separate Vue render for every row's animation-frame callback.
  useAnimationFrameWithResizeObserver: false,
})))

const mobileRowsRef = ref<HTMLElement | null>(null)
const mobileScrollMargin = ref(0)
const mobileVirtualizer = useWindowVirtualizer(computed(() => ({
  enabled: shouldVirtualizeMobile.value && !props.loading,
  count: shouldVirtualizeMobile.value ? sortedData.value.length : 0,
  getItemKey: (index: number) => resolveRowKey(sortedData.value[index], index),
  estimateSize: () => dataColumns.value.length * 42 + 60,
  overscan: 2,
  initialRect: { width: 0, height: estimatedViewportHeight() },
  scrollMargin: mobileScrollMargin.value,
  measureElement: measureRenderedItem,
  useAnimationFrameWithResizeObserver: false,
})))

// Mobile retains the page's scroll owner. Observe the enclosing page so filters,
// loading feedback and responsive headers can move the list without a nested scroller.
watch([mobileRowsRef, shouldVirtualizeMobile], ([element, enabled], _previous, onCleanup) => {
  if (!element || !enabled) return
  const updateMargin = () => { mobileScrollMargin.value = element.getBoundingClientRect().top + window.scrollY }
  const observer = new ResizeObserver(updateMargin)
  observer.observe(element.closest('main') ?? element)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })

const mobileItems = computed(() => mobileVirtualizer.value.getVirtualItems())
const mobilePaddingTop = computed(() => Math.max(0, (mobileItems.value[0]?.start ?? mobileScrollMargin.value) - mobileScrollMargin.value))
const mobilePaddingBottom = computed(() => {
  const last = mobileItems.value[mobileItems.value.length - 1]
  return last ? Math.max(0, mobileVirtualizer.value.getTotalSize() - (last.end - mobileScrollMargin.value)) : 0
})
const mobileRenderRows = computed(() => shouldVirtualizeMobile.value
  ? mobileItems.value.map(item => ({ index: item.index, row: sortedData.value[item.index], measure: true }))
  : sortedData.value.map((row, index) => ({ index, row, measure: false })))
const measureMobileElement = (element: any) => {
  if (element) mobileVirtualizer.value.measureElement(element as Element)
}

const virtualItems = computed(() => rowVirtualizer.value.getVirtualItems())

const virtualPaddingTop = computed(() => {
  const items = virtualItems.value
  return items.length > 0 ? items[0].start : 0
})

const virtualPaddingBottom = computed(() => {
  const items = virtualItems.value
  if (items.length === 0) return 0
  return rowVirtualizer.value.getTotalSize() - items[items.length - 1].end
})

const measureElement = (el: any) => {
  if (el) {
    rowVirtualizer.value.measureElement(el as Element)
  }
}

type RowIdentityToken = string | number | object | symbol

const rowIdentityKeys = computed<RowIdentityToken[]>(() =>
  (sortedData.value ?? []).map((row) => {
    const stableKey = resolveStableRowKey(row)
    if (stableKey !== undefined) return stableKey

    // Object references survive pure reordering but change across page/filter results.
    // Primitive rows have no stable identity, so force conservative invalidation.
    return row !== null && typeof row === 'object' ? row : Symbol('unstable-row')
  })
)

const hasSameRowIdentitySet = (
  current: RowIdentityToken[],
  previous: RowIdentityToken[]
) => {
  if (current.length !== previous.length) return false
  const currentKeys = new Set(current)
  const previousKeys = new Set(previous)
  // Duplicate keys make row-to-cache ownership ambiguous, even when the unique
  // key set looks unchanged (for example [1, 1, 2] -> [1, 2, 2]).
  if (currentKeys.size !== current.length || previousKeys.size !== previous.length) return false
  return [...currentKeys].every(key => previousKeys.has(key))
}

watch(
  rowIdentityKeys,
  (current, previous) => {
    if (hasSameRowIdentitySet(current, previous)) return

    // The virtualizer owns caches across option updates. A new page/filter result
    // must release detached rows and sizes, while pure reordering keeps them.
    rowVirtualizer.value.measureElement(null)
    rowVirtualizer.value.measure()
    mobileVirtualizer.value.measureElement(null)
    mobileVirtualizer.value.measure()
    unlockVirtualColumnWidths()
    scheduleColumnWidthLock()
  },
  { flush: 'post' }
)

// 统一的渲染行列表:虚拟化开启时只取窗口内的行(需 measure 交给虚拟器测量),
// 关闭时取全部行(无需测量)。模板据此渲染,两种模式共用同一套单元格结构。
const renderRows = computed<Array<{ index: number; row: any; measure: boolean }>>(() => {
  const data = sortedData.value ?? []
  if (shouldVirtualize.value) {
    return virtualItems.value.map(vr => ({ index: vr.index, row: data[vr.index], measure: true }))
  }
  return data.map((row, index) => ({ index, row, measure: false }))
})

const isColumnsLocked = computed(() =>
  shouldVirtualize.value && !props.loading && lockedColumnWidths.value.length === tableColumnCount.value && lockedTableWidth.value > 0
)

const lockedTableStyle = computed(() =>
  isColumnsLocked.value ? { width: `${lockedTableWidth.value}px`, minWidth: `${lockedTableWidth.value}px` } : undefined
)

function unlockVirtualColumnWidths() {
  if (columnLockFrame) {
    cancelAnimationFrame(columnLockFrame)
    columnLockFrame = 0
  }
  if (lockedColumnWidths.value.length > 0) lockedColumnWidths.value = []
  if (lockedTableWidth.value !== 0) lockedTableWidth.value = 0
}

function scheduleColumnWidthLock() {
  if (typeof window === 'undefined') return
  if (!tableRef.value || !shouldVirtualize.value || props.loading || renderRows.value.length === 0 || lockedColumnWidths.value.length > 0) return
  if (columnLockFrame) cancelAnimationFrame(columnLockFrame)
  let ranSync = false
  const frameId = requestAnimationFrame(() => {
    ranSync = true
    columnLockFrame = 0
    const tableEl = tableRef.value
    if (!tableEl || !shouldVirtualize.value || props.loading || renderRows.value.length === 0) return
    const headers = Array.from(tableEl.querySelectorAll('thead > tr > th'))
    if (headers.length !== tableColumnCount.value || headers.length === 0) return
    const widths = headers.map(th => Math.ceil(th.getBoundingClientRect().width))
    if (widths.some(width => width <= 0)) return
    const wrapperWidth = Math.floor(tableWrapperRef.value?.clientWidth ?? 0)
    const totalWidth = widths.reduce((sum, width) => sum + width, 0)
    lockedColumnWidths.value = widths
    lockedTableWidth.value = Math.max(wrapperWidth, totalWidth)
    lastWrapperClientWidth = wrapperWidth
  })
  if (!ranSync) columnLockFrame = frameId
}

watch(
  [columnsSignature, () => props.selectable, shouldVirtualize, () => props.loading],
  () => {
    unlockVirtualColumnWidths()
    void nextTick(scheduleColumnWidthLock)
  },
  { flush: 'post' }
)

watch(
  [tableRef, () => renderRows.value.length],
  ([tableEl, len]) => {
    if (tableEl && len > 0 && lockedColumnWidths.value.length === 0) {
      scheduleColumnWidthLock()
    }
  },
  { flush: 'post' }
)

const hasActionsColumn = computed(() => {
  return props.columns.some(column => column.key === 'actions')
})

const hasSelectColumn = computed(() => {
  return props.columns.length > 0 && props.columns[0].key === 'select'
})

// 生成固定列的 CSS 类
const getStickyColumnClass = (column: Column, index: number) => {
  const classes: string[] = []

  if (props.stickyFirstColumn) {
    // 如果第一列是勾选列，固定前两列（勾选+名称）
    if (hasSelectColumn.value) {
      if (index === 0) {
        classes.push('pearl-sticky-cell pearl-sticky-select')
      } else if (index === 1) {
        classes.push('pearl-sticky-cell pearl-sticky-name')
      }
    } else {
      // 否则只固定第一列
      if (index === 0) {
        classes.push('pearl-sticky-cell pearl-sticky-first')
      }
    }
  }

  // 操作列固定（最后一列）
  if (props.stickyActionsColumn && column.key === 'actions') {
    classes.push('pearl-sticky-cell pearl-sticky-actions')
  }

  return classes.join(' ')
}

// Init + keep persisted sort state consistent with current columns
const didInitSort = ref(false)

onMounted(() => {
  const initial = resolveInitialSortState()
  applySortState(initial)
  didInitSort.value = true
})

watch(
  columnsSignature,
  () => {
    // If current sort key is no longer sortable/visible, fall back to default/persisted.
    const normalized = normalizeSortKey(sortKey.value)
    if (!sortKey.value) {
      const initial = resolveInitialSortState()
      applySortState(initial)
      return
    }

    if (!normalized) {
      const fallback = resolveInitialSortState()
      if (fallback) {
        applySortState(fallback)
      } else {
        sortKey.value = ''
        sortOrder.value = 'asc'
      }
    }
  },
  { flush: 'post' }
)

watch(
  [sortKey, sortOrder],
  ([nextKey, nextOrder]) => {
    if (!didInitSort.value) return
    if (!props.sortStorageKey) return
    const key = normalizeSortKey(nextKey)
    if (!key) return
    writePersistedSortState({ key, order: normalizeSortOrder(nextOrder) })
  },
  { flush: 'post' }
)

defineExpose({
  virtualizer: rowVirtualizer,
  shouldVirtualize,
  sortedData,
  resolveRowKey,
  tableWrapperEl: tableWrapperRef,
})
</script>

<style scoped>
.pearl-table-scroll.at-left :is(.pearl-sticky-first, .pearl-sticky-name),
.pearl-table-scroll.at-right .pearl-sticky-actions { box-shadow: none; }
.pearl-table-heading[data-sortable=true]:is([aria-sort=ascending], [aria-sort=descending]) {
  color: var(--accent);
  border-bottom-color: color-mix(in srgb, var(--accent) 52%, var(--border));
}
.pearl-table-body tr[data-index]:focus-within:not([data-selected], [data-inspected]) > td {
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
}
.pearl-table-body tr:is([data-selected=true], [data-inspected=true]) > td,
.pearl-record:is([data-selected=true], [data-inspected=true]) { background: color-mix(in srgb, var(--accent) 7%, var(--surface)); }
.pearl-table-body tr:is(:focus-within, [data-expanded='true']) > .pearl-sticky-cell { z-index: 35; }
@media (prefers-reduced-motion: no-preference) {
  .pearl-table-heading[data-sortable=true], .pearl-sort-pair svg { transition: color 140ms, opacity 140ms, transform 175ms var(--craft-spring, ease-out); }
  .pearl-table-heading[aria-sort=ascending] .pearl-sort-pair [data-active] { transform: translateY(-1px); }
  .pearl-table-heading[aria-sort=descending] .pearl-sort-pair [data-active] { transform: translateY(1px); }
}
.pearl-mobile-table:not([data-virtual]) .pearl-record { content-visibility: auto; contain-intrinsic-block-size: auto var(--pearl-record-height); }
.pearl-mobile-table[data-virtual] .pearl-mobile-rows { overflow-anchor: none; }
/* Dynamic card measurements must compensate scroll immediately. The site's
   global smooth scrolling otherwise animates each correction and stops early. */
:global(html[data-pearl-virtual-table='true']) { scroll-behavior: auto; }
@media print { .pearl-record { content-visibility: visible; contain-intrinsic-block-size: none; } }
.pearl-table-error{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;color:var(--text);background:var(--surface-soft);border-bottom:1px solid var(--border);font-size:.875rem}
.pearl-table-error .btn{flex:none;min-height:32px;padding:4px 10px}
.pearl-table-updating{position:sticky;top:0;z-index:45;display:block;height:2px;margin-bottom:-2px;overflow:hidden;pointer-events:none}
.pearl-table-updating i{display:block;width:34%;height:100%;background:linear-gradient(90deg,transparent,var(--accent) 45%,var(--glow-primary,var(--accent)) 70%,transparent);animation:pearl-table-update 1.45s cubic-bezier(.35,.6,.35,1) infinite}
@keyframes pearl-table-update{from{transform:translateX(-110%)}to{transform:translateX(435%)}}
@media(prefers-reduced-motion:reduce){.pearl-table-updating i{width:100%;animation:none}}
.pearl-table-scroll{--pearl-cell-x:14px;--pearl-select-width:44px;position:relative;isolation:isolate;contain:layout style;min-width:0;max-width:100%;min-height:0;max-height:min(76dvh,920px);overflow-x:auto;overflow-y:auto;overscroll-behavior-x:contain;overscroll-behavior-y:auto;scrollbar-gutter:stable;outline:none;color:var(--text,#34434a);background:var(--surface,#fff)}.pearl-table-scroll[data-virtual=true]{max-height:min(72dvh,860px);height:clamp(280px,calc(100dvh - 280px),780px);overflow:auto}.pearl-table-scroll[data-density=dense]{--pearl-cell-x:11px}.pearl-table{width:100%;min-width:max-content;border-collapse:separate;border-spacing:0;font-variant-numeric:tabular-nums}.pearl-table.is-columns-locked{table-layout:fixed}.pearl-table.is-columns-locked :is(th,td){overflow:hidden;text-overflow:ellipsis}.pearl-table :is(th,td){padding:12px var(--pearl-cell-x);border-bottom:1px solid var(--pearl-divider,var(--border,#e1e6e8));vertical-align:middle;text-align:left;white-space:nowrap}.pearl-table :is(th,td):first-child:not(.pearl-selection-cell){padding-left:20px}.pearl-table :is(th,td):last-child{padding-right:20px}.pearl-table .pearl-table-heading{position:sticky;top:0;z-index:30;padding-block:11px;background:var(--surface,var(--ui-surface,#fff));font-size:12.5px;line-height:1.5;font-weight:500;letter-spacing:.015em;color:var(--muted,#7a8a92);text-transform:none;user-select:none}.pearl-table-scroll[data-virtual=true] .pearl-table-heading{background:color-mix(in srgb,var(--surface,#fff) 92%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}.pearl-table-heading[data-sortable=true]{cursor:pointer}.pearl-table-heading[data-sortable=true]:hover{color:var(--text,#34434a)}.pearl-heading-content{display:flex;align-items:center;gap:6px;min-height:18px}.pearl-heading-content.is-centered{justify-content:center}.pearl-heading-content.is-end{justify-content:flex-end}.pearl-sort-pair{display:inline-flex;flex-direction:column;gap:0;flex:none;color:var(--muted,#7a8a92)}.pearl-sort-pair svg{opacity:.35;stroke-width:2.5}.pearl-sort-pair svg+svg{margin-top:-4px}.pearl-sort-pair [data-active=true]{opacity:1;color:var(--accent,#648b83)}.pearl-table-body td{font-size:13px;line-height:1.55;font-weight:400;color:var(--text,#34434a);background:var(--surface,#fff)}.pearl-table-body tr:last-child>td{border-bottom:0}.pearl-table-body tr[data-index]:hover>td{background:color-mix(in srgb,var(--accent,#648b83) 4%,var(--surface,#fff))}.pearl-table-body tr[data-selected=true]>td,.pearl-table-body tr[data-inspected=true]>td{background:var(--accent-soft,#edf5f1)}.pearl-table :is(th,td).text-center{text-align:center}.pearl-table :is(th,td).text-right{text-align:right}.pearl-table-scroll .pearl-selection-cell{width:var(--pearl-select-width);min-width:var(--pearl-select-width);max-width:var(--pearl-select-width);padding-left:20px;padding-right:8px;text-align:left}.pearl-table-scroll [data-field=select]{width:var(--pearl-select-width);min-width:var(--pearl-select-width);max-width:var(--pearl-select-width)}.pearl-table-scroll :is(input[type=checkbox]),.pearl-mobile-table input[type=checkbox]{width:15px;height:15px;accent-color:var(--accent,#648b83);border-radius:4px;cursor:pointer;vertical-align:middle;flex:none}.pearl-sticky-cell{position:sticky;z-index:10}.pearl-sticky-first,.pearl-sticky-select{left:0}.pearl-sticky-name{left:var(--pearl-select-width)}.pearl-table-scroll[data-selectable=true] .pearl-sticky-first{left:var(--pearl-select-width)}.pearl-sticky-actions{right:0}.pearl-table .pearl-table-heading.pearl-sticky-cell{z-index:40}.is-scrollable .pearl-sticky-actions{box-shadow:-10px 0 14px -10px color-mix(in srgb,var(--text,#1e3540) 14%,transparent)}.is-scrollable :is(.pearl-sticky-first,.pearl-sticky-name){box-shadow:10px 0 14px -10px color-mix(in srgb,var(--text,#1e3540) 14%,transparent)}.pearl-table-scroll [data-clickable=true],.pearl-record[data-clickable=true]{cursor:pointer}.pearl-table-scroll :focus-visible,.pearl-mobile-table :focus-visible{outline:2px solid var(--accent,#648b83);outline-offset:-2px}.pearl-skeleton{height:10px;min-width:35px;border-radius:4px}.pearl-loading-row>td{height:52px}.pearl-loading-row:nth-child(1){opacity:.78}.pearl-loading-row:nth-child(2){opacity:.58}.pearl-loading-row:nth-child(3){opacity:.4}.pearl-loading-row:nth-child(4){opacity:.24}.pearl-loading-row:nth-child(5){opacity:.12}.pearl-skeleton-check{height:15px;min-width:15px;width:15px;margin:auto}.pearl-table-empty{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;min-height:160px;padding:24px 20px;text-align:center;color:var(--muted,#7a8a92);font-size:12px}.pearl-table-empty :deep(.empty-state){padding-block:8px}.pearl-empty-symbol{display:grid;place-items:center;width:48px;height:48px;border:1px solid var(--border,#e1e6e8);border-radius:14px;background:var(--surface-soft,#f4f6f7)}.pearl-table-empty p{margin:0;font-weight:450}.pearl-table .pearl-detail-row>td{padding:0;white-space:normal;background:var(--surface-soft,#f4f6f7)}.pearl-virtual-spacer>td{background:transparent!important}.pearl-mobile-table{min-width:0;color:var(--text,#34434a);background:var(--surface,#fff)}.pearl-mobile-controls{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid var(--border,#e1e6e8)}.pearl-table-selection{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted,#7a8a92)}.pearl-mobile-sort{display:flex;align-items:center;gap:6px;margin-left:auto}.pearl-mobile-sort select{max-width:155px;min-width:0;padding:6px 7px;border:1px solid var(--border,#e1e6e8);border-radius:6px;background:var(--surface,#fff);font-size:12.5px;color:var(--text,#34434a)}.pearl-mobile-sort button{display:grid;place-items:center;width:30px;height:30px;border:1px solid var(--border,#e1e6e8);border-radius:6px;background:var(--surface,#fff);color:var(--muted,#7a8a92)}.pearl-record{min-width:0;padding:16px;border-bottom:1px solid var(--border,#e1e6e8);outline:none}.pearl-record:last-child{border-bottom:0}.pearl-record[data-selected=true],.pearl-record[data-inspected=true]{background:var(--accent-soft,#edf5f1)}.pearl-record-select{display:flex;justify-content:flex-end;margin-bottom:10px}.pearl-record-fields{display:grid;gap:11px;margin:0}.pearl-record-field{display:grid;grid-template-columns:minmax(65px,.35fr) minmax(0,1fr);align-items:start;gap:16px;min-width:0}.pearl-record-field dt{font-size:12.5px;color:var(--muted,#7a8a92);font-weight:450;overflow-wrap:anywhere;line-height:1.6}.pearl-record-field>.data-table-mobile-value{min-width:0;max-width:100%;text-align:right;font-size:12.5px;line-height:1.55;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.pearl-record-primary>.data-table-mobile-value{font-weight:560}.pearl-record-actions{display:flex;justify-content:flex-end;margin-top:14px;padding-top:12px;border-top:1px solid var(--border,#e1e6e8);min-width:0}.pearl-record-actions :deep(>div){min-width:0;max-width:100%}.pearl-record-detail{margin:14px -16px -16px;background:var(--surface-soft,#f4f6f7)}.pearl-record-skeleton{display:grid;gap:16px;padding:20px 16px;border-bottom:1px solid var(--border,#e1e6e8)}.pearl-record-skeleton:nth-child(2){opacity:.65}.pearl-record-skeleton:nth-child(3){opacity:.42}.pearl-record-skeleton:nth-child(4){opacity:.22}.pearl-record-skeleton>.pearl-skeleton{width:100%;height:11px}.pearl-record-skeleton>.pearl-skeleton-title{width:45%;height:15px;margin-bottom:4px}@media(max-width:360px){.pearl-record-field{grid-template-columns:minmax(55px,.3fr) minmax(0,1fr);gap:11px}.pearl-record{padding:14px}.pearl-record-detail{margin:14px -14px -14px}}
</style>
