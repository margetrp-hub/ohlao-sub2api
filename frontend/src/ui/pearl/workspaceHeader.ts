import { computed, inject, onBeforeUnmount, ref, shallowRef, watch, type InjectionKey, type Ref, type ShallowRef } from 'vue'

export interface WorkspaceHeaderPageMeta {
  title: string
  count?: number | string | null
  section?: string
  hasActions?: boolean
}

export interface WorkspaceHeaderController {
  actionsTarget: ShallowRef<HTMLElement | null>
  subbarTarget: ShallowRef<HTMLElement | null>
  activeActionsTarget: Ref<HTMLElement | null>
  contentWidth: Ref<number>
  isUndockedBar: Ref<boolean>
  isCompactHeader: Ref<boolean>
  activeOwner: Ref<symbol | null>
  pageMeta: Ref<WorkspaceHeaderPageMeta | null>
  setActionsTarget: (el: HTMLElement | null) => void
  setSubbarTarget: (el: HTMLElement | null) => void
  setContentWidth: (width: number) => void
  claim: (owner: symbol, meta: WorkspaceHeaderPageMeta) => void
  release: (owner: symbol) => void
}

export const workspaceHeaderKey: InjectionKey<WorkspaceHeaderController> = Symbol('pearl-workspace-header')

export function createWorkspaceHeaderController(): WorkspaceHeaderController {
  const actionsTarget = shallowRef<HTMLElement | null>(null)
  const subbarTarget = shallowRef<HTMLElement | null>(null)
  const contentWidth = ref(0)
  const activeOwner = ref<symbol | null>(null)
  const pageMeta = ref<WorkspaceHeaderPageMeta | null>(null)

  const isUndockedBar = computed(() =>
    contentWidth.value > 0 && contentWidth.value <= 1120 && Boolean(subbarTarget.value),
  )
  const isCompactHeader = computed(() => contentWidth.value > 0 && contentWidth.value <= 640)
  const activeActionsTarget = computed(() =>
    isUndockedBar.value ? subbarTarget.value : actionsTarget.value,
  )

  function setActionsTarget(el: HTMLElement | null) {
    actionsTarget.value = el
  }

  function setSubbarTarget(el: HTMLElement | null) {
    subbarTarget.value = el
  }

  function setContentWidth(width: number) {
    const next = Number.isFinite(width) && width > 0 ? Math.round(width) : 0
    if (contentWidth.value !== next) contentWidth.value = next
  }

  function claim(owner: symbol, meta: WorkspaceHeaderPageMeta) {
    activeOwner.value = owner
    pageMeta.value = meta
  }

  function release(owner: symbol) {
    if (activeOwner.value === owner) {
      activeOwner.value = null
      pageMeta.value = null
    }
  }

  return {
    actionsTarget,
    subbarTarget,
    activeActionsTarget,
    contentWidth,
    isUndockedBar,
    isCompactHeader,
    activeOwner,
    pageMeta,
    setActionsTarget,
    setSubbarTarget,
    setContentWidth,
    claim,
    release,
  }
}

export interface WorkspaceHeaderSlotSource {
  enabled?: boolean
  title: string
  count?: number | string | null
  section?: string
  hasActions?: boolean
}

export function useWorkspaceHeaderSlot(getSource: () => WorkspaceHeaderSlotSource) {
  const controller = inject(workspaceHeaderKey, null)
  const owner = Symbol('workspace-header-owner')

  if (controller) {
    watch(
      getSource,
      (source) => {
        if (source.enabled === false) {
          controller.release(owner)
          return
        }
        controller.claim(owner, {
          title: source.title,
          count: source.count,
          section: source.section,
          hasActions: source.hasActions,
        })
      },
      { immediate: true },
    )
    onBeforeUnmount(() => {
      controller.release(owner)
    })
  }

  const isDocked = computed(() =>
    Boolean(
      controller &&
      controller.activeActionsTarget.value &&
      controller.activeOwner.value === owner,
    ),
  )

  const actionsTarget = computed(() => (isDocked.value ? controller?.activeActionsTarget.value ?? null : null))

  return {
    isDocked,
    actionsTarget,
  }
}
