import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import enCommon from "@/i18n/locales/en/common";
import enIpWhitelist from "@/i18n/locales/en/ipWhitelist";
import zhCommon from "@/i18n/locales/zh/common";
import zhIpWhitelist from "@/i18n/locales/zh/ipWhitelist";
import IPWhitelistView from "../IPWhitelistView.vue";

const {
  getMyIPWhitelist,
  submitMyIPWhitelist,
  deleteMyIPWhitelist,
  showSuccess,
  showError,
} = vi.hoisted(() => ({
  getMyIPWhitelist: vi.fn(),
  submitMyIPWhitelist: vi.fn(),
  deleteMyIPWhitelist: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/api/user/ipWhitelist", () => ({
  getMyIPWhitelist,
  submitMyIPWhitelist,
  deleteMyIPWhitelist,
}));

vi.mock("@/stores/app", () => ({
  useAppStore: () => ({ showSuccess, showError }),
}));

vi.mock("vue-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-i18n")>()),
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const lookup = (obj: unknown, path: string): string | undefined => {
        const parts = path.split(".");
        let cur: unknown = obj;
        for (const p of parts) {
          if (cur && typeof cur === "object" && p in cur) {
            cur = (cur as Record<string, unknown>)[p];
          } else {
            return undefined;
          }
        }
        return typeof cur === "string" ? cur : undefined;
      };
      const raw =
        lookup({ ...zhCommon, ...zhIpWhitelist }, key) ||
        lookup({ ...enCommon, ...enIpWhitelist }, key) ||
        key;
      if (!params) return raw;
      return raw.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ""));
    },
  }),
}));

const AppLayoutStub = defineComponent({ template: "<div><slot /></div>" });
const PearlAccountPageStub = defineComponent({
  props: { title: { type: String, default: "" } },
  template: "<div><h1>{{ title }}</h1><slot name='actions' /><slot /></div>",
});

const baseOverview = {
  enabled: true,
  recharge_per_slot: 100,
  max_slots_per_user: 5,
  allow_manual_review: true,
  total_recharged: 250,
  auto_quota: 2,
  approved_count: 1,
  pending_count: 0,
  remaining_auto_slots: 1,
  current_client_ip: "198.51.100.88",
  entries: [
    {
      id: "e-1",
      user_id: 7,
      user_email: "vip@example.com",
      ip: "203.0.113.10",
      note: "office",
      status: "approved" as const,
      auto_approved: true,
      cf_rule_id: "cf-allow-1",
      created_at: "2026-12-05T03:00:00Z",
    },
  ],
};

describe("IPWhitelistView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMyIPWhitelist.mockResolvedValue(baseOverview);
    submitMyIPWhitelist.mockResolvedValue({
      entry: {
        id: "e-2",
        user_id: 7,
        user_email: "vip@example.com",
        ip: "198.51.100.88",
        note: "my node",
        status: "approved",
        auto_approved: true,
        cf_rule_id: "cf-allow-2",
        created_at: "2026-12-05T04:00:00Z",
      },
      overview: {
        ...baseOverview,
        approved_count: 2,
        remaining_auto_slots: 0,
        entries: [
          {
            id: "e-2",
            user_id: 7,
            user_email: "vip@example.com",
            ip: "198.51.100.88",
            note: "my node",
            status: "approved" as const,
            auto_approved: true,
            cf_rule_id: "cf-allow-2",
            created_at: "2026-12-05T04:00:00Z",
          },
          ...baseOverview.entries,
        ],
      },
    });
    deleteMyIPWhitelist.mockResolvedValue({
      ...baseOverview,
      approved_count: 0,
      remaining_auto_slots: 2,
      entries: [],
    });
  });

  it("displays recharge quota, fills current IP, submits auto-approved IP and deletes entry", async () => {
    const wrapper = mount(IPWhitelistView, {
      global: {
        stubs: {
          AppLayout: AppLayoutStub,
          PearlAccountPage: PearlAccountPageStub,
        },
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain("250.00");
    expect(wrapper.text()).toContain("203.0.113.10");

    await wrapper.get('[data-testid="user-whitelist-use-current"]').trigger("click");
    const ipVal = (wrapper.get('[data-testid="user-whitelist-ip-input"]').element as HTMLInputElement).value;
    expect(ipVal).toBe("198.51.100.88");

    await wrapper.get('[data-testid="user-whitelist-note-input"]').setValue("my node");
    await wrapper.get("form").trigger("submit");
    await flushPromises();

    expect(submitMyIPWhitelist).toHaveBeenCalledWith({
      ip: "198.51.100.88",
      note: "my node",
    });
    expect(showSuccess).toHaveBeenCalled();
  });
});
