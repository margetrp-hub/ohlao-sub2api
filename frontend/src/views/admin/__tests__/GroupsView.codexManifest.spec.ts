import { defineComponent, h, ref, type PropType } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminGroup, CodexModelsManifestConfig } from "@/types";
import GroupsView from "@/views/admin/GroupsView.vue";

const {
  listGroups,
  getModelAllowlistCandidates,
  getUsageSummary,
  getCapacitySummary,
  getLiveCapability,
  updateGroup,
  beforeLeave,
} = vi.hoisted(() => ({
  listGroups: vi.fn(),
  getModelAllowlistCandidates: vi.fn(),
  getUsageSummary: vi.fn(),
  getCapacitySummary: vi.fn(),
  getLiveCapability: vi.fn(),
  updateGroup: vi.fn(),
  beforeLeave: vi.fn(),
}));

vi.mock('vue-router', () => ({ onBeforeRouteLeave: beforeLeave }));

vi.mock("@/api/admin", () => ({
  adminAPI: {
    groups: {
      list: listGroups,
      getAll: vi.fn(),
      getModelAllowlistCandidates,
      getUsageSummary,
      getCapacitySummary,
      getLiveCapability,
      create: vi.fn(),
      update: updateGroup,
      delete: vi.fn(),
      duplicate: vi.fn(),
      updateSortOrder: vi.fn(),
    },
    accounts: {
      list: vi.fn(),
      getById: vi.fn(),
    },
  },
}));

vi.mock("@/stores/app", () => ({
  useAppStore: () => ({
    showError: vi.fn(),
    showSuccess: vi.fn(),
  }),
}));

vi.mock("@/stores/onboarding", () => ({
  useOnboardingStore: () => ({
    isCurrentStep: vi.fn(() => false),
    nextStep: vi.fn(),
  }),
}));

vi.mock("@/stores/auth", () => ({
  useAuthStore: () => ({ isSimpleMode: false }),
}));

vi.mock("vue-i18n", async () => {
  const actual = await vi.importActual<typeof import("vue-i18n")>("vue-i18n");
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key, locale: ref('zh-CN') }),
  };
});

const sourceGroup = {
  id: 42,
  name: "OpenAI",
  description: null,
  platform: "openai",
  rate_multiplier: 1,
  rpm_limit: 0,
  is_exclusive: false,
  status: "active",
  subscription_type: "standard",
  daily_limit_usd: null,
  weekly_limit_usd: null,
  monthly_limit_usd: null,
  long_context_pricing_enabled: true,
  force_openai_fast: false,
  free_openai_fast: false,
  model_pricing: [],
  profit_control_enabled: false,
  profit_min_margin: 0,
  profit_safety_buffer: 0,
  allow_image_generation: false,
  allow_batch_image_generation: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  batch_image_discount_multiplier: 0.5,
  batch_image_hold_multiplier: 0.6,
  image_price_1k: null,
  image_price_2k: null,
  image_price_4k: null,
  image_price_8k: null,
  video_rate_independent: false,
  video_rate_multiplier: 1,
  video_price_480p: null,
  video_price_720p: null,
  video_price_1080p: null,
  web_search_price_per_call: null,
  search_price_per_1k: null,
  audio_realtime_price_per_min: null,
  audio_tts_price_per_million_chars: null,
  audio_stt_price_per_hour: null,
  peak_rate_enabled: false,
  peak_start: "",
  peak_end: "",
  peak_rate_multiplier: 1,
  claude_code_only: false,
  fallback_group_id: null,
  fallback_group_id_on_invalid_request: null,
  allow_messages_dispatch: false,
  allow_live: false,
  require_oauth_only: false,
  require_privacy_set: false,
  created_at: "2026-09-05T00:00:00Z",
  updated_at: "2026-09-05T00:00:00Z",
  model_routing: null,
  model_routing_enabled: false,
  mcp_xml_inject: true,
  supported_model_scopes: [],
  account_count: 1,
  active_account_count: 1,
  rate_limited_account_count: 0,
  model_allowlist: undefined,
  codex_models_manifest_config: {
    enabled: false,
    account_ids: [],
    fallback_to_scheduler: false,
  },
  sort_order: 10,
} satisfies AdminGroup;

const AppLayoutStub = defineComponent({
  template: "<main><slot /></main>",
});

const TablePageLayoutStub = defineComponent({
  template: '<section><slot name="filters" /><slot name="table" /><slot name="pagination" /></section>',
});

const DataTableStub = defineComponent({
  props: {
    data: { type: Array, default: () => [] },
  },
  template: '<div><div v-if="data.length"><slot name="cell-actions" :row="data[0]" /></div></div>',
});

const BaseDialogStub = defineComponent({
  props: {
    show: { type: Boolean, default: false },
  },
  template: '<div v-if="show"><slot /><slot name="footer" /></div>',
});

const CodexManifestAccountsFieldStub = defineComponent({
  name: "CodexManifestAccountsField",
  props: {
    modelValue: {
      type: Object as PropType<CodexModelsManifestConfig>,
      required: true,
    },
  },
  emits: ["update:modelValue"],
  setup(props, { emit, expose }) {
    expose({ validate: () => true, resetValidation: () => undefined });
    return () =>
      h("div", { "data-testid": "codex-manifest-field" }, [
        h(
          "output",
          { "data-testid": "codex-manifest-value" },
          JSON.stringify(props.modelValue),
        ),
        h(
          "button",
          {
            type: "button",
            "data-testid": "codex-manifest-enable",
            onClick: () =>
              emit("update:modelValue", {
                ...props.modelValue,
                enabled: true,
              }),
          },
          "enable",
        ),
        h(
          "button",
          {
            type: "button",
            "data-testid": "codex-manifest-select-account",
            onClick: () =>
              emit("update:modelValue", {
                ...props.modelValue,
                account_ids: [17],
              }),
          },
          "select account",
        ),
      ]);
  },
});

const mountView = () =>
  mount(GroupsView, {
    global: {
      plugins: [createPinia()],
      stubs: {
        AppLayout: AppLayoutStub,
        TablePageLayout: TablePageLayoutStub,
        DataTable: DataTableStub,
        Pagination: true,
        BaseDialog: BaseDialogStub,
        ConfirmDialog: true,
        EmptyState: true,
        Select: true,
        PlatformIcon: true,
        Icon: true,
        GroupCapacityBadge: true,
        GroupRateMultipliersModal: true,
        GroupRPMOverridesModal: true,
        ReasoningEffortPolicyFields: defineComponent({
          setup(_, { expose }) {
            expose({ validate: () => true, resetValidation: () => undefined });
            return () => h('div');
          },
        }),
        CodexManifestAccountsField: CodexManifestAccountsFieldStub,
        PricingEntryCard: true,
        VueDraggable: true,
      },
    },
  });

describe("GroupsView Codex manifest binding", () => {
  beforeEach(() => {
    localStorage.clear();
    listGroups.mockReset();
    getModelAllowlistCandidates.mockReset();
    getUsageSummary.mockReset();
    getCapacitySummary.mockReset();
    getLiveCapability.mockReset();
    updateGroup.mockReset().mockResolvedValue(sourceGroup);
    beforeLeave.mockClear();

    listGroups.mockResolvedValue({
      items: [sourceGroup],
      total: 1,
      page: 1,
      page_size: 20,
      pages: 1,
    });
    getModelAllowlistCandidates.mockResolvedValue([]);
    getUsageSummary.mockResolvedValue([]);
    getCapacitySummary.mockResolvedValue([]);
    getLiveCapability.mockResolvedValue({ supported: false });
  });

  it("preserves consecutive child updates on the reactive edit config", async () => {
    const wrapper = mountView();
    await flushPromises();

    const editButton = wrapper
      .findAll("button")
      .find((button) => button.text().includes("common.edit"));
    expect(editButton).toBeTruthy();
    await editButton!.trigger("click");
    await flushPromises();

    expect(wrapper.get('[data-testid="codex-manifest-value"]').text()).toBe(
      JSON.stringify({
        ...sourceGroup.codex_models_manifest_config,
        keep_hidden_auto_modes: false,
      }),
    );

    await wrapper.get('[data-testid="codex-manifest-enable"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="codex-manifest-value"]').text()).toContain(
      '"enabled":true',
    );

    await wrapper
      .get('[data-testid="codex-manifest-select-account"]')
      .trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="codex-manifest-value"]').text()).toBe(
      JSON.stringify({
        enabled: true,
        account_ids: [17],
        fallback_to_scheduler: false,
        keep_hidden_auto_modes: false,
      }),
    );

    wrapper.unmount();
  });

  it('closes pristine drafts directly but keeps changed values until explicit discard', async () => {
    const wrapper = mountView();
    await flushPromises();
    const edit = () => wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click');
    const activeDialog = () => wrapper.findAllComponents(BaseDialogStub).find(dialog => dialog.props('show'))!;
    const confirm = () => wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(dialog => dialog.props('title') === 'common.unsavedChanges')!;
    await edit();
    await flushPromises();
    activeDialog().vm.$emit('close');
    await flushPromises();
    expect(wrapper.find('#edit-group-form').exists()).toBe(false);
    expect(confirm().props('show')).toBe(false);

    await edit();
    await flushPromises();
    await wrapper.get('#edit-group-form input').setValue('Edited group');
    activeDialog().vm.$emit('close');
    await flushPromises();
    expect(confirm().props('show')).toBe(true);
    confirm().vm.$emit('cancel');
    await flushPromises();
    expect((wrapper.get('#edit-group-form input').element as HTMLInputElement).value).toBe('Edited group');
    activeDialog().vm.$emit('close');
    await flushPromises();
    confirm().vm.$emit('confirm');
    await flushPromises();
    expect(wrapper.find('#edit-group-form').exists()).toBe(false);
    await edit();
    await flushPromises();
    expect((wrapper.get('#edit-group-form input').element as HTMLInputElement).value).toBe('OpenAI');
    wrapper.unmount();
  });

  it('retains a failed edit for retry and closes after one successful save', async () => {
    const wrapper = mountView();
    await flushPromises();
    await wrapper.findAll('button').find(button => button.text() === 'common.edit')!.trigger('click');
    await flushPromises();
    await wrapper.get('#edit-group-form input').setValue('Retained name');
    updateGroup.mockRejectedValueOnce(new Error('Unavailable'));
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await wrapper.get('#edit-group-form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.group-save-error').exists()).toBe(true);
    expect((wrapper.get('#edit-group-form input').element as HTMLInputElement).value).toBe('Retained name');
    await wrapper.get('#edit-group-form').trigger('submit');
    await flushPromises();
    expect(updateGroup).toHaveBeenCalledTimes(2);
    expect(updateGroup.mock.calls[1][1].name).toBe('Retained name');
    expect(wrapper.find('#edit-group-form').exists()).toBe(false);
    logged.mockRestore();
    wrapper.unmount();
  });

  it('uses the same decision when leaving the route and cancels pending navigation on unmount', async () => {
    const wrapper = mountView();
    await flushPromises();
    await wrapper.get('[data-tour="groups-create-btn"]').trigger('click');
    await flushPromises();
    await wrapper.get('#create-group-form input').setValue('New group');
    const decision = beforeLeave.mock.calls[0][0]();
    await flushPromises();
    const dialog = wrapper.findAllComponents({ name: 'ConfirmDialog' }).find(item => item.props('title') === 'common.unsavedChanges')!;
    expect(dialog.props('show')).toBe(true);
    dialog.vm.$emit('cancel');
    expect(await decision).toBe(false);
    expect((wrapper.get('#create-group-form input').element as HTMLInputElement).value).toBe('New group');
    const pending = beforeLeave.mock.calls[0][0]();
    wrapper.unmount();
    expect(await pending).toBe(false);
  });
});
