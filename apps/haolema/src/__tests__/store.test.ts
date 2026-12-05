import { describe, expect, it, vi } from "vitest";
import { createStore } from "../core/store";

describe("AppStore", () => {
  it("notifies subscribers on state updates and respects unsubscribe", () => {
    const store = createStore({ activeTab: "office", theme: "light" });
    const listener = vi.fn();
    const unsub = store.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].activeTab).toBe("office");

    store.setState({ activeTab: "lottery", theme: "pearl" });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getState().activeTab).toBe("lottery");
    expect(store.getState().theme).toBe("pearl");

    unsub();
    store.setState({ bossHits: 3 });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getState().soundMuted).toBe(false);
    expect(store.getState().winners).toEqual([]);
  });
});
