import { computed, inject, onBeforeUnmount, ref, shallowRef, watch, type InjectionKey, type Ref, type ShallowRef } from 'vue'

export interface WorkspaceHeaderPageMeta {
  title: string
  count?: number | string | null
  section?: string
  hasActions?: boolean
}

export interface WorkspaceHeaderController {
  actionsTarget: ShallowRef<HTMLElement | null>
  activeOwner: Ref<symbol | null>
  pageMeta: Ref<WorkspaceHeaderPageMeta | null>
  setActionsTarget: (el: HTMLElement | null) => void
  claim: (owner: symbol, meta: WorkspaceHeaderPageMeta) => void
  release: (owner: symbol) => void
}

export const workspaceHeaderKey: InjectionKey<WorkspaceHeaderController> = Symbol('pearl-workspace-header')

export function createWorkspaceHeaderController(): WorkspaceHeaderController {
  const actionsTarget = shallowRef<HTMLElement | null>(null)
  const activeOwner = ref<symbol | null>(null)
  const pageMeta = ref<WorkspaceHeaderPageMeta | null>(null)

  function setActionsTarget(el: HTMLElement | null) {
    actionsTarget.value = el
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
    activeOwner,
    pageMeta,
    setActionsTarget,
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
      controller.actionsTarget.value &&
      controller.activeOwner.value === owner,
    ),
  )

  const actionsTarget = computed(() => (isDocked.value ? controller?.actionsTarget.value ?? null : null))

  return {
    isDocked,
    actionsTarget,
  }
}
