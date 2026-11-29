// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { openOmnibar, openStyleEditor, resetZoomMock } = vi.hoisted(() => ({
  openOmnibar: vi.fn(),
  openStyleEditor: vi.fn(),
  resetZoomMock: vi.fn()
}));

const activeLayers = new Set<string>(["states", "borders"]);
const listeners = new Set<() => void>();

vi.mock("@/controllers", () => ({
  Controllers: {
    Omnibar: { open: openOmnibar },
    StyleEditor: { open: openStyleEditor }
  }
}));
vi.mock("@/renderers/layers", () => ({
  Layers: {
    isOn: (id: string) => activeLayers.has(id),
    toggle: (id: string) => {
      if (activeLayers.has(id)) activeLayers.delete(id);
      else activeLayers.add(id);
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  }
}));
vi.mock("@/ui/map/zoom", () => ({ resetZoom: resetZoomMock }));
vi.mock("@/model/options/options-model", () => ({
  DEFAULT_THEME_COLOR: "#997787",
  Options: {
    set(mutate: (o: typeof options) => void) {
      mutate(options);
    },
    persist: vi.fn()
  }
}));

import { initMapHud } from "./map-hud";

describe("Floating Map HUD", () => {
  beforeEach(() => {
    openOmnibar.mockReset();
    openStyleEditor.mockReset();
    resetZoomMock.mockReset();
    activeLayers.clear();
    activeLayers.add("states");
    listeners.clear();
    localStorage.clear();

    document.body.innerHTML = `<div id="optionsContainer"></div>`;
    vi.stubGlobal("options", {
      app: {
        ui: {
          themeMode: "light",
          themeColor: "#997787",
          transparency: 10
        }
      }
    });

    initMapHud();
  });

  it("mounts quick layer toggles and updates active state when clicked", () => {
    const statesBtn = document.querySelector<HTMLElement>('[data-hud-layer="states"]')!;
    const provincesBtn = document.querySelector<HTMLElement>('[data-hud-layer="provinces"]')!;

    expect(statesBtn.classList.contains("active")).toBe(true);
    expect(provincesBtn.classList.contains("active")).toBe(false);

    provincesBtn.click();
    expect(activeLayers.has("provinces")).toBe(true);
    expect(provincesBtn.classList.contains("active")).toBe(true);

    statesBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
    expect(openStyleEditor).toHaveBeenCalledWith("states");
  });

  it("triggers Search, Reset Zoom, Theme cycle, and Collapsible state", () => {
    document.getElementById("mapHudSearch")!.click();
    expect(openOmnibar).toHaveBeenCalledTimes(1);

    document.getElementById("mapHudZoom")!.click();
    expect(resetZoomMock).toHaveBeenCalledTimes(1);

    const themeBtn = document.getElementById("mapHudTheme")!;
    expect(themeBtn.textContent).toContain("Light");
    themeBtn.click();
    expect(themeBtn.textContent).toContain("Dark");

    const hud = document.getElementById("mapHud")!;
    const toggle = document.getElementById("mapHudToggle")!;
    toggle.click();
    expect(hud.classList.contains("collapsed")).toBe(true);
    expect(localStorage.getItem("ggmg-hud-collapsed")).toBe("1");
  });
});
