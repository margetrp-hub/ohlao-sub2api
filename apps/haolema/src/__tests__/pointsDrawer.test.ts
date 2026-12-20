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
});
