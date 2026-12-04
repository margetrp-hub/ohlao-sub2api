import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import InboundIPAccessCard from "../InboundIPAccessCard.vue";

const {
  getInboundIPAccessSettings,
  updateInboundIPAccessSettings,
  syncInboundIPAccessCloudflare,
  reviewUserIPWhitelistEntry,
  showSuccess,
  showError,
} = vi.hoisted(() => ({
  getInboundIPAccessSettings: vi.fn(),
  updateInboundIPAccessSettings: vi.fn(),
  syncInboundIPAccessCloudflare: vi.fn(),
  reviewUserIPWhitelistEntry: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock("@/api/admin/ipAccess", () => ({
  getInboundIPAccessSettings,
  updateInboundIPAccessSettings,
  syncInboundIPAccessCloudflare,
  reviewUserIPWhitelistEntry,
}));

vi.mock("@/stores", () => ({
  useAppStore: () => ({ showSuccess, showError }),
}));

const ToggleStub = defineComponent({
  props: { modelValue: { type: Boolean, default: false } },
  emits: ["update:modelValue"],
  template: `<input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', $event.target.checked)" />`,
});

const IconStub = defineComponent({ template: "<span />" });

const baseView = {
  enabled: true,
  trusted_ips: ["203.0.113.1"],
  blocked_ips: [
    {
      value: "173.249.209.85",
      note: "refresh loop",
      created_at: "2026-12-05T04:00:00Z",
      cf_rule_id: "cf-1",
    },
  ],
  invalid_auth_abuse: {
    enabled: true,
    threshold: 20,
    window_seconds: 300,
    block_seconds: 3600,
    capacity: 16384,
  },
  invalid_auth_abuse_health: {
    enabled: true,
    tracked: 2,
    capacity: 16384,
    recorded: 25,
    blocks: 1,
    rejected: 10,
    expired: 0,
    overflowed: 0,
    global_blocked: 0,
  },
  self_service: {
    enabled: true,
    recharge_per_slot: 100,
    max_slots_per_user: 5,
    allow_manual_review: true,
    sync_whitelist_to_cloudflare: true,
  },
  cloudflare: {
    enabled: true,
    zone_id: "1856ba965c4984425814850fcf62d267",
    api_token_configured: true,
    last_synced_at: "2026-12-05T04:20:00Z",
    last_sync_status: "ok",
    last_sync_message: "synced",
  },
  current_client_ip: "203.0.113.99",
  encryption_key_configured: true,
  user_entries: [
    {
      id: "req-1",
      user_id: 42,
      user_email: "alice@example.com",
      ip: "198.51.100.7",
      note: "home nat",
      status: "pending" as const,
      auto_approved: false,
      created_at: "2026-12-05T04:10:00Z",
    },
  ],
};

describe("InboundIPAccessCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getInboundIPAccessSettings.mockResolvedValue(baseView);
    updateInboundIPAccessSettings.mockResolvedValue(baseView);
    syncInboundIPAccessCloudflare.mockResolvedValue(baseView);
    reviewUserIPWhitelistEntry.mockResolvedValue({
      entry: { ...baseView.user_entries[0], status: "approved" },
      overview: {
        ...baseView,
        user_entries: [{ ...baseView.user_entries[0], status: "approved" }],
      },
    });
  });

  it("loads settings, adds trusted/blocked IPs, triggers CF sync and reviews user request", async () => {
    const wrapper = mount(InboundIPAccessCard, {
      global: { stubs: { Toggle: ToggleStub, Icon: IconStub } },
    });
    await flushPromises();

    expect(getInboundIPAccessSettings).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("173.249.209.85");
    expect(wrapper.text()).toContain("alice@example.com");

    await wrapper.get('[data-testid="trusted-ip-input"]').setValue("198.51.100.55");
    await wrapper.get('[data-testid="trusted-ip-add"]').trigger("click");

    await wrapper.get('[data-testid="blocked-ip-input"]').setValue("192.0.2.10");
    await wrapper.get('[data-testid="blocked-note-input"]').setValue("scanner");
    await wrapper.get('[data-testid="blocked-ip-add"]').trigger("click");

    await wrapper.get('[data-testid="inbound-ip-save"]').trigger("click");
    await flushPromises();

    expect(updateInboundIPAccessSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        trusted_ips: expect.arrayContaining(["203.0.113.1", "198.51.100.55"]),
        blocked_ips: expect.arrayContaining([
          expect.objectContaining({ value: "192.0.2.10", note: "scanner" }),
        ]),
      }),
    );
    expect(showSuccess).toHaveBeenCalled();

    await wrapper.get('[data-testid="cf-sync-both"]').trigger("click");
    await flushPromises();
    expect(syncInboundIPAccessCloudflare).toHaveBeenCalledWith("both");

    const approveBtn = wrapper
      .findAll("button")
      .find((b) => b.text().trim() === "通过");
    expect(approveBtn).toBeDefined();
    await approveBtn!.trigger("click");
    await flushPromises();
    expect(reviewUserIPWhitelistEntry).toHaveBeenCalledWith("req-1", "approve", "");
  });
});
