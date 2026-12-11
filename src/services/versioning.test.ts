// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORK_VERSION, FORK_VERSION_KEY, hasNewForkVersion, VERSION } from "./versioning";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("versioning & release changelog announcement", () => {
  it("tracks v0.6.0 as fork version while keeping v1.157.0 map serialization compatibility", () => {
    expect(FORK_VERSION).toBe("0.6.0");
    expect(VERSION).toBe("1.157.0");
  });

  it("triggers the changelog popup on every new version including patch updates", () => {
    expect(hasNewForkVersion(null)).toBe(true);
    expect(hasNewForkVersion("0.1.0", "0.1.1")).toBe(true);
    expect(hasNewForkVersion("0.1.1", "0.1.2")).toBe(true);
    expect(hasNewForkVersion("0.1.2", "0.1.3")).toBe(true);
    expect(hasNewForkVersion("0.1.3", "0.1.3a")).toBe(true);
    expect(hasNewForkVersion("0.1.3a", "0.2.0")).toBe(true);
    expect(hasNewForkVersion("0.2.0", "0.2.1")).toBe(true);
    expect(hasNewForkVersion("0.2.1", "0.2.2")).toBe(true);
    expect(hasNewForkVersion("0.2.2", "0.2.3")).toBe(true);
    expect(hasNewForkVersion("0.2.3", "0.3.0")).toBe(true);
    expect(hasNewForkVersion("0.3.0", "0.3.1")).toBe(true);
    expect(hasNewForkVersion("0.3.1", "0.3.2")).toBe(true);
    expect(hasNewForkVersion("0.3.2", "0.3.3")).toBe(true);
    expect(hasNewForkVersion("0.3.3", "0.4.0")).toBe(true);
    expect(hasNewForkVersion("0.4.0", "0.4.1")).toBe(true);
    expect(hasNewForkVersion("0.4.3", "0.5.0")).toBe(true);
    expect(hasNewForkVersion("0.5.0", "0.5.1")).toBe(true);
    expect(hasNewForkVersion("0.5.1", "0.5.3")).toBe(true);
    expect(hasNewForkVersion("0.5.3", "0.6.0")).toBe(true);
    expect(hasNewForkVersion("0.6.0", "0.6.0")).toBe(false);
  });

  it("opens ReleaseNotes automatically when no matching fork version is stored", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    localStorage.clear();

    const openSpy = vi.fn();
    vi.doMock("@/services", () => ({ Services: { ReleaseNotes: { open: openSpy } } }));

    await import("./versioning");
    expect(openSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1500);
    expect(openSpy).toHaveBeenCalledWith({ afterUpdate: true });
    expect(localStorage.getItem(FORK_VERSION_KEY)).toBe(FORK_VERSION);
  });
});
