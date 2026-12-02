import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useEventListener, useIntervalFn } from '@vueuse/core'
import { getAccountRecentRequests, type AccountRequestSample } from '@/api/admin/accountRecentRequests'

export function useAccountRecentRequests(ids: Ref<number[]>, enabled: Ref<boolean>) {
 const items = ref<Record<string, AccountRequestSample[]>>({})
 const loading = ref(false), error = ref(false)
 let generation = 0
 let controller: AbortController | undefined
 async function refresh() {
  if (!enabled.value || !ids.value.length || document.hidden || loading.value) return
  const current = ++generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = false
  try {
   const responses = await Promise.all(Array.from({length:Math.ceil(ids.value.length/100)}, (_,index) => getAccountRecentRequests(ids.value.slice(index*100,index*100+100),controller!.signal)))
   if (current !== generation) return
   items.value = Object.assign({}, ...responses.map(result => result.items))
  } catch {
   if (current === generation) { error.value = true; items.value = {} }
  } finally { if (current === generation) loading.value = false }
 }
 watch(computed(() => [ids.value.join(','),enabled.value] as const), () => {
  generation++
  controller?.abort()
  items.value = {}
  loading.value = false
  error.value = false
  void refresh()
 }, {immediate:true})
 useIntervalFn(refresh,15000)
 useEventListener(document,'visibilitychange',() => { if (!document.hidden) void refresh() })
 onBeforeUnmount(() => { generation++; controller?.abort() })
 return {items,loading,error,refresh}
}
