// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { persistMock } = vi.hoisted(() => ({ persistMock: vi.fn() }));

vi.mock("@/model/options/options-model", () => ({
  DEFAULT_THEME_COLOR: "#997787",
  Options: {
    set(mutate: (o: typeof options) => void) {
      mutate(options);
    },
    persist: persistMock
  }
}));

import { applyUiTheme, cycleUiTheme, onUiThemeChange, setUiTheme } from "./theme";

describe("UI theme engine", () => {
  beforeEach(() => {
    persistMock.mockReset();
    document.documentElement.removeAttribute("data-theme");
    vi.stubGlobal("options", {
      app: {
        ui: {
          themeMode: "light",
          themeColor: "#997787",
          transparency: 10
        }
      }
    });
  });

  it("applies light, dark, and parchment theme attributes and variables", () => {
    applyUiTheme("dark", "#997787", 10);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.getPropertyValue("--bg-dialogs")).toContain("21, 25, 34");

    applyUiTheme("parchment", "#997787", 10);
    expect(document.documentElement.dataset.theme).toBe("parchment");
    expect(document.documentElement.style.getPropertyValue("--bg-dialogs")).toContain("246, 239, 224");

    applyUiTheme("light", "#997787", 10);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.getPropertyValue("--bg-dialogs")).toContain("250, 251, 253");
  });

  it("persists theme selection and cycles light -> dark -> parchment -> light", () => {
    const listener = vi.fn();
    const unsub = onUiThemeChange(listener);

    expect(cycleUiTheme()).toBe("dark");
    expect(options.app.ui.themeMode).toBe("dark");
    expect(persistMock).toHaveBeenCalledTimes(1);

    expect(cycleUiTheme()).toBe("parchment");
    expect(options.app.ui.themeMode).toBe("parchment");

    expect(cycleUiTheme()).toBe("light");
    expect(options.app.ui.themeMode).toBe("light");

    setUiTheme("dark");
    expect(listener).toHaveBeenLastCalledWith("dark");
    unsub();
  });

  it("defaults invalid or unset theme modes to parchment", () => {
    applyUiTheme("invalid" as unknown as "parchment", "#997787", 10);
    expect(document.documentElement.dataset.theme).toBe("parchment");

    delete (options.app.ui as { themeMode?: string }).themeMode;
    expect(cycleUiTheme()).toBe("light"); // parchment -> light
  });
});
