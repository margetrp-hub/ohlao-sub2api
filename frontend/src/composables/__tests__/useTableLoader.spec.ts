import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearSessionSnapshots, useTableLoader } from '../useTableLoader'

const result = (id: number) => ({ items: [{ id }], total: 1, pages: 1, page: 1, page_size: 20 })
function setup(cacheKey?: string) {
  const fetchFn = vi.fn().mockResolvedValue(result(1))
  let table!: ReturnType<typeof useTableLoader<{ id: number }, { search: string }>>
  const wrapper = mount(defineComponent({
    setup() { table = useTableLoader({ fetchFn, initialParams: { search: '' }, clearOnScopeChange: true, cacheKey }); return () => null },
  }))
  return { wrapper, fetchFn, table }
}

afterEach(() => {
  clearSessionSnapshots()
  if (typeof localStorage !== 'undefined') localStorage.clear()
})

describe('table request context', () => {
  it('retains a successful scope on refresh failure and recovers without clearing rows', async () => {
    const { wrapper, fetchFn, table } = setup()
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await table.load()
    let reject!: (error: Error) => void
    fetchFn.mockReturnValueOnce(new Promise((_resolve, no) => { reject = no }))
    const pending = table.load()
    expect(table.items.value).toEqual([{ id: 1 }])
    expect(table.ready.value).toBe(true)
    expect(table.loading.value).toBe(true)
    reject(new Error('Unavailable'))
    await expect(pending).resolves.toBe(false)
    expect(table.failed.value).toBe(true)
    expect(table.items.value).toEqual([{ id: 1 }])
    fetchFn.mockResolvedValueOnce(result(2))
    await table.load()
    expect(table.failed.value).toBe(false)
    expect(table.items.value).toEqual([{ id: 2 }])
    wrapper.unmount()
    logged.mockRestore()
  })

  it('clears another scope and ignores late results even when the transport ignores cancellation', async () => {
    const { wrapper, fetchFn, table } = setup()
    await table.load()
    let resolveOld!: (value: ReturnType<typeof result>) => void
    fetchFn.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    table.params.search = 'old'
    const old = table.load()
    const signal = fetchFn.mock.calls[1][3].signal
    expect(table.items.value).toEqual([])
    expect(table.ready.value).toBe(false)
    expect(table.pagination.total).toBe(0)
    table.params.search = 'new'
    fetchFn.mockResolvedValueOnce(result(3))
    await table.load()
    expect(signal.aborted).toBe(true)
    resolveOld(result(99))
    await old
    expect(table.items.value).toEqual([{ id: 3 }])
    expect(table.failed.value).toBe(false)
    wrapper.unmount()
  })

  it('does not commit results or report a failure after leaving the page', async () => {
    const { wrapper, fetchFn, table } = setup()
    let finish!: (value: ReturnType<typeof result>) => void
    fetchFn.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const pending = table.load()
    const signal = fetchFn.mock.calls[0][3].signal
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
    finish(result(7))
    await pending
    expect(table.items.value).toEqual([])
    expect(table.failed.value).toBe(false)
  })

  it('hydrates cached session snapshot immediately across remounts without flashing skeleton', async () => {
    localStorage.setItem('auth_token', 'token-a')
    const first = setup('accounts-swr')
    await first.table.load()
    first.wrapper.unmount()

    const second = setup('accounts-swr')
    expect(second.table.ready.value).toBe(true)
    expect(second.table.items.value).toEqual([{ id: 1 }])

    second.fetchFn.mockReturnValueOnce(new Promise(() => {}))
    void second.table.load()
    expect(second.table.loading.value).toBe(true)
    expect(second.table.items.value).toEqual([{ id: 1 }])
    second.wrapper.unmount()
  })

  it('isolates session snapshots across auth_token changes', async () => {
    localStorage.setItem('auth_token', 'token-a')
    const first = setup('accounts-swr')
    await first.table.load()
    first.wrapper.unmount()

    localStorage.setItem('auth_token', 'token-b')
    const other = setup('accounts-swr')
    expect(other.table.ready.value).toBe(false)
    expect(other.table.items.value).toEqual([])
    other.wrapper.unmount()
  })

  it('keeps previous rows mounted during scope changes in staleWhileRevalidate mode and clears only on error', async () => {
    const fetchFn = vi.fn().mockResolvedValue(result(1))
    let table!: ReturnType<typeof useTableLoader<{ id: number }, { search: string }>>
    const wrapper = mount(defineComponent({
      setup() { table = useTableLoader({ fetchFn, initialParams: { search: '' }, staleWhileRevalidate: true }); return () => null },
    }))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await table.load()
    expect(table.items.value).toEqual([{ id: 1 }])

    let rejectNew!: (error: Error) => void
    fetchFn.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectNew = reject }))
    table.params.search = 'beta'
    const pending = table.load()
    expect(table.items.value).toEqual([{ id: 1 }])
    expect(table.ready.value).toBe(true)
    expect(table.loading.value).toBe(true)

    rejectNew(new Error('network'))
    await expect(pending).resolves.toBe(false)
    expect(table.failed.value).toBe(true)
    expect(table.items.value).toEqual([])
    expect(table.ready.value).toBe(false)
    wrapper.unmount()
    logged.mockRestore()
  })
})
