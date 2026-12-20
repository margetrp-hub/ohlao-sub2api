import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import AccountBulkActionsBar from '../AccountBulkActionsBar.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}))

describe('AccountBulkActionsBar', () => {
  it('allows selecting all results before any row is selected', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: {
        selectedIds: [],
        totalResults: 45,
        selectingAll: false,
        allResultsSelected: false
      }
    })

    const button = wrapper.findAll('button').find(item =>
      item.text().includes('admin.accounts.bulkActions.selectAllResults')
    )

    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.emitted('select-all-results')).toHaveLength(1)
  })

  it('preserves the upstream billing probe action from v0.1.166', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: {
        selectedIds: [1],
        totalResults: 45,
        selectingAll: false,
        allResultsSelected: false
      }
    })

    const button = wrapper.findAll('button').find(item =>
      item.text().includes('admin.accounts.bulkActions.probeUpstreamBilling')
    )

    expect(button).toBeDefined()
    await button!.trigger('click')
    expect(wrapper.emitted('probe-upstream-billing')).toHaveLength(1)
  })

  it('disables filtered bulk-edit button with explanatory title when no filter is active and uses btn-secondary', async () => {
    const wrapper = mount(AccountBulkActionsBar, {
      props: {
        selectedIds: [],
        totalResults: 45,
        selectingAll: false,
        allResultsSelected: false,
        hasActiveFilters: false
      }
    })

    const filteredBtn = wrapper.get('[data-testid="bulk-edit-filtered-btn"]')
    expect(filteredBtn.classes()).toContain('btn-secondary')
    expect(filteredBtn.classes()).not.toContain('btn-primary')
    expect(filteredBtn.attributes('disabled')).toBeDefined()
    expect(filteredBtn.attributes('title')).toBe('admin.accounts.bulkEdit.editFilteredRequiresFilter')

    await wrapper.setProps({ hasActiveFilters: true })
    expect(filteredBtn.attributes('disabled')).toBeUndefined()
    await filteredBtn.trigger('click')
    expect(wrapper.emitted('edit-filtered')).toHaveLength(1)
  })
})
