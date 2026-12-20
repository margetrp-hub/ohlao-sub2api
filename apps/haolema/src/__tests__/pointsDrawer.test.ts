import { afterEach, describe, expect, it, vi } from "vitest";
import { PointsDrawer } from "../components/PointsDrawer";
import type { AppState } from "../core/store";

function createBaseState(overrides: Partial<AppState> = {}): AppState {
  return {
    theme: "pearl",
    palette: "black-gold",
    themeRevision: 0,
    activeTab: "office",
    period: "week",
    loadingRanking: false,
    rankingError: "",
    ranking: null,
    selectedRank: null,
    pointsDrawerOpen: false,
    pointsLoading: false,
    pointsError: "",
    points: {
      balance: 100,
      checkedIn: false,
      needsActivation: false,
      consumptionRewardEnabled: false,
      consumptionPointsPerUsd: 0,
      pendingConsumptionMicros: 0,
      entries: [],
    },
    wheelOpen: false,
    lotteryLoading: false,
    lotteryError: "",
    lotterySpinning: false,
    lotteryState: null,
    lastSpinResult: null,
    engagement: null,
    engagementLoading: false,
    actionNotice: "",
    ...overrides,
  } as unknown as AppState;
}

describe("PointsDrawer keydown listener hygiene", () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalHTMLElement = globalThis.HTMLElement;

  afterEach(() => {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    globalThis.HTMLElement = originalHTMLElement;
  });

  it("cleans up keydown listeners across re-renders, closes, and destroy without leaking duplicates", () => {
    const listeners = new Set<EventListenerOrEventListenerObject>();

    class FakeHTMLElement {
      innerHTML = "";
      isConnected = true;
      tagName = "DIV";
      focus = vi.fn();
      addEventListener = vi.fn();
      querySelector = vi.fn(() => null);
      querySelectorAll = vi.fn(() => []);
    }

    globalThis.HTMLElement = FakeHTMLElement as unknown as typeof HTMLElement;
    const createSvgStub = (): Record<string, unknown> => ({
      setAttribute: vi.fn(),
      appendChild: vi.fn(),
      outerHTML: "<svg></svg>",
    });
    globalThis.document = {
      activeElement: null,
      createElementNS: vi.fn(() => createSvgStub()),
    } as unknown as Document;
    globalThis.window = {
      addEventListener: vi.fn((type: string, fn: EventListenerOrEventListenerObject) => {
        if (type === "keydown") listeners.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: EventListenerOrEventListenerObject) => {
        if (type === "keydown") listeners.delete(fn);
      }),
    } as unknown as Window & typeof globalThis;

    const onClose = vi.fn();
    const mount = new FakeHTMLElement() as unknown as HTMLElement;
    const drawer = new PointsDrawer(mount, {
      onClose,
      onActivate: vi.fn(),
      onCheckin: vi.fn(),
    });

    // Open drawer -> 1 keydown listener
    drawer.render(createBaseState({ pointsDrawerOpen: true }));
    expect(listeners.size).toBe(1);

    // Re-render while open (balance updated) -> still exactly 1 listener (old detached)
    drawer.render(
      createBaseState({
        pointsDrawerOpen: true,
        points: {
          balance: 250,
          checkedIn: true,
          needsActivation: false,
          consumptionRewardEnabled: false,
          consumptionPointsPerUsd: 0,
          pendingConsumptionMicros: 0,
          entries: [],
        } as unknown as AppState["points"],
      }),
    );
    expect(listeners.size).toBe(1);

    // Close via state -> 0 listeners
    drawer.render(createBaseState({ pointsDrawerOpen: false }));
    expect(listeners.size).toBe(0);

    // Re-open -> Escape closes & detaches listener
    drawer.render(createBaseState({ pointsDrawerOpen: true }));
    expect(listeners.size).toBe(1);
    const handler = Array.from(listeners)[0] as (evt: KeyboardEvent) => void;
    handler({ key: "Escape", isComposing: false, keyCode: 27, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);

    // Re-open & destroy -> 0 listeners
    drawer.render(createBaseState({ pointsDrawerOpen: false }));
    drawer.render(createBaseState({ pointsDrawerOpen: true }));
    expect(listeners.size).toBe(1);
    drawer.destroy();
    expect(listeners.size).toBe(0);
  });

  it("shows login CTA instead of fake activation card when authRequired, surfaces direct redeem, and traps Tab focus", () => {
    const listeners = new Set<(evt: KeyboardEvent) => void>();
    const btnFirst = {
      focus: vi.fn(),
      hasAttribute: () => false,
      getAttribute: () => null,
    };
    const btnLast = {
      focus: vi.fn(),
      hasAttribute: () => false,
      getAttribute: () => null,
    };
    const fakeDialog = {
      contains: (node: unknown) => node === btnFirst || node === btnLast,
      querySelectorAll: vi.fn(() => [btnFirst, btnLast]),
    };

    class FakeHTMLElement {
      innerHTML = "";
      isConnected = true;
      tagName = "DIV";
      focus = vi.fn();
      addEventListener = vi.fn();
      querySelector = vi.fn((sel: string) => (sel === ".points-drawer" ? fakeDialog : null));
      querySelectorAll = vi.fn(() => []);
    }

    globalThis.HTMLElement = FakeHTMLElement as unknown as typeof HTMLElement;
    const createSvgStub = (): Record<string, unknown> => ({
      setAttribute: vi.fn(),
      appendChild: vi.fn(),
      outerHTML: "<svg></svg>",
    });
    globalThis.document = {
      activeElement: btnLast,
      createElementNS: vi.fn(() => createSvgStub()),
    } as unknown as Document;
    globalThis.window = {
      addEventListener: vi.fn((type: string, fn: (evt: KeyboardEvent) => void) => {
        if (type === "keydown") listeners.add(fn);
      }),
      removeEventListener: vi.fn((type: string, fn: (evt: KeyboardEvent) => void) => {
        if (type === "keydown") listeners.delete(fn);
      }),
    } as unknown as Window & typeof globalThis;

    const mount = new FakeHTMLElement() as unknown as HTMLElement;
    const drawer = new PointsDrawer(mount, {
      onClose: vi.fn(),
      onActivate: vi.fn(),
      onCheckin: vi.fn(),
      onOpenRedeem: vi.fn(),
    });

    // Logged-out (authRequired: true, points: null) must NOT show fake activation prompt
    drawer.render(createBaseState({ pointsDrawerOpen: true, authRequired: true, points: null }));
    expect(mount.innerHTML).toContain("前往登录");
    expect(mount.innerHTML).not.toContain("尚未开通积分账户");

    // Logged-in with active account surfaces direct points redemption CTA
    drawer.render(createBaseState({ pointsDrawerOpen: true, authRequired: false }));
    expect(mount.innerHTML).toContain("积分直兑余额 / 通行证");
    expect(mount.innerHTML).toContain("前往积分直兑");

    // Tab wraps from last -> first; Shift+Tab wraps from first -> last
    const handler = Array.from(listeners)[0];
    const preventTab = vi.fn();
    handler({ key: "Tab", shiftKey: false, isComposing: false, keyCode: 9, preventDefault: preventTab } as unknown as KeyboardEvent);
    expect(preventTab).toHaveBeenCalledTimes(1);
    expect(btnFirst.focus).toHaveBeenCalledTimes(1);

    (globalThis.document as unknown as { activeElement: unknown }).activeElement = btnFirst;
    const preventShiftTab = vi.fn();
    handler({ key: "Tab", shiftKey: true, isComposing: false, keyCode: 9, preventDefault: preventShiftTab } as unknown as KeyboardEvent);
    expect(preventShiftTab).toHaveBeenCalledTimes(1);
    expect(btnLast.focus).toHaveBeenCalledTimes(1);

    drawer.destroy();
  });
});
