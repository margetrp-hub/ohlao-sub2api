import { computed, onActivated, onDeactivated, ref, type Ref } from 'vue'
import { useDocumentVisibility, useElementVisibility, usePreferredReducedMotion } from '@vueuse/core'

// Decorative motion only runs while the user can see the component.
export function useVisibleMotion(element: Ref<HTMLElement | SVGElement | null>) {
  const visible = useElementVisibility(element)
  const visibility = useDocumentVisibility()
  const reduced = usePreferredReducedMotion()
  const active = ref(true)
  onDeactivated(() => { active.value = false })
  onActivated(() => { active.value = true })
  return computed(() => active.value && visible.value && visibility.value === 'visible' && reduced.value !== 'reduce')
}
