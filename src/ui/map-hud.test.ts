// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  openOmnibar,
  openStyleEditor,
  openEconomicLedger,
  openPoliticalLedger,
  openDiplomacyLedger,
  openGovernanceLedger,
  resetZoomMock
} = vi.hoisted(() => ({
  openOmnibar: vi.fn(),
  openStyleEditor: vi.fn(),
  openEconomicLedger: vi.fn(),
  openPoliticalLedger: vi.fn(),
  openDiplomacyLedger: vi.fn(),
  openGovernanceLedger: vi.fn(),
  resetZoomMock: vi.fn()
}));

const activeLayers = new Set<string>(["states", "borders"]);
const activeLenses = new Set<string>();
const activePolLenses = new Set<string>();
const activeDipLenses = new Set<string>();
const activeGovLenses = new Set<string>();
const listeners = new Set<() => void>();
const lensListeners = new Set<() => void>();
const polLensListeners = new Set<() => void>();
const dipLensListeners = new Set<() => void>();
const govLensListeners = new Set<() => void>();

vi.mock("@/controllers", () => ({
  Controllers: {
    Omnibar: { open: openOmnibar },
    StyleEditor: { open: openStyleEditor },
    EconomicLedger: { open: openEconomicLedger },
    PoliticalLedger: { open: openPoliticalLedger },
    DiplomacyLedger: { open: openDiplomacyLedger },
    GovernanceLedger: { open: openGovernanceLedger }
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
vi.mock("@/renderers/overlays/economic-lenses", () => ({
  EconomicLenses: {
    isOn: (id: string) => activeLenses.has(id),
    toggle: (id: string) => {
      if (activeLenses.has(id)) activeLenses.delete(id);
      else {
        if (id !== "tradeFlows") {
          activeLenses.delete("gdpPerCapita");
          activeLenses.delete("tradeSphere");
          activeLenses.delete("priceStress");
        }
        activeLenses.add(id);
      }
      for (const listener of lensListeners) listener();
    },
    subscribe: (listener: () => void) => {
      lensListeners.add(listener);
      return () => lensListeners.delete(listener);
    }
  }
}));
vi.mock("@/renderers/overlays/political-lenses", () => ({
  PoliticalLenses: {
    isOn: (id: string) => activePolLenses.has(id),
    toggle: (id: string) => {
      if (activePolLenses.has(id)) activePolLenses.delete(id);
      else {
        activePolLenses.clear();
        activePolLenses.add(id);
      }
      for (const listener of polLensListeners) listener();
    },
    subscribe: (listener: () => void) => {
      polLensListeners.add(listener);
      return () => polLensListeners.delete(listener);
    }
  }
}));

vi.mock("@/renderers/overlays/diplomatic-lenses", () => ({
  DiplomaticLenses: {
    isOn: (id: string) => activeDipLenses.has(id),
    toggle: (id: string) => {
      if (activeDipLenses.has(id)) activeDipLenses.delete(id);
      else {
        activeDipLenses.clear();
        activeDipLenses.add(id);
      }
      for (const listener of dipLensListeners) listener();
    },
    subscribe: (listener: () => void) => {
      dipLensListeners.add(listener);
      return () => dipLensListeners.delete(listener);
    }
  }
}));
vi.mock("@/renderers/overlays/governance-lenses", () => ({
  GovernanceLenses: {
    isOn: (id: string) => activeGovLenses.has(id),
    toggle: (id: string) => {
      if (activeGovLenses.has(id)) activeGovLenses.delete(id);
      else {
        activeGovLenses.clear();
        activeGovLenses.add(id);
      }
      for (const listener of govLensListeners) listener();
    },
    subscribe: (listener: () => void) => {
      govLensListeners.add(listener);
      return () => govLensListeners.delete(listener);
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
    openEconomicLedger.mockReset();
    openPoliticalLedger.mockReset();
    openDiplomacyLedger.mockReset();
    openGovernanceLedger.mockReset();
    resetZoomMock.mockReset();
    activeLayers.clear();
    activeLayers.add("states");
    activeLenses.clear();
    activePolLenses.clear();
    activeDipLenses.clear();
    activeGovLenses.clear();
    listeners.clear();
    lensListeners.clear();
    polLensListeners.clear();
    dipLensListeners.clear();
    govLensListeners.clear();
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

  it("toggles economic lenses and opens the Global Economic Ledger from the HUD", () => {
    const gdpBtn = document.querySelector<HTMLElement>('[data-hud-lens="gdpPerCapita"]')!;
    const flowsBtn = document.querySelector<HTMLElement>('[data-hud-lens="tradeFlows"]')!;
    const sphereBtn = document.querySelector<HTMLElement>('[data-hud-lens="tradeSphere"]')!;

    gdpBtn.click();
    expect(gdpBtn.classList.contains("active")).toBe(true);

    // Trade flows composes over active choropleth; sphere replaces GDP choropleth
    flowsBtn.click();
    expect(flowsBtn.classList.contains("active")).toBe(true);
    expect(gdpBtn.classList.contains("active")).toBe(true);

    sphereBtn.click();
    expect(sphereBtn.classList.contains("active")).toBe(true);
    expect(gdpBtn.classList.contains("active")).toBe(false);
    expect(flowsBtn.classList.contains("active")).toBe(true);

    document.getElementById("mapHudLedger")!.click();
    expect(openEconomicLedger).toHaveBeenCalledTimes(1);
  });

  it("toggles political lenses and opens the Global Political Ledger from the HUD", () => {
    const regimeBtn = document.querySelector<HTMLElement>('[data-hud-pol-lens="regime"]')!;
    const unrestBtn = document.querySelector<HTMLElement>('[data-hud-pol-lens="unrest"]')!;

    regimeBtn.click();
    expect(regimeBtn.classList.contains("active")).toBe(true);

    unrestBtn.click();
    expect(unrestBtn.classList.contains("active")).toBe(true);
    expect(regimeBtn.classList.contains("active")).toBe(false);

    document.getElementById("mapHudPoliticalLedger")!.click();
    expect(openPoliticalLedger).toHaveBeenCalledTimes(1);
  });

  it("switches HUD domains (Econ | Pol | Diplo), toggles diplomatic lenses, and opens Diplomacy Ledger", () => {
    const econBtn = document.querySelector<HTMLElement>('[data-hud-domain="econ"]')!;
    const diploBtn = document.querySelector<HTMLElement>('[data-hud-domain="diplo"]')!;
    const econPanel = document.querySelector<HTMLElement>('[data-hud-domain-panel="econ"]')!;
    const diploPanel = document.querySelector<HTMLElement>('[data-hud-domain-panel="diplo"]')!;

    expect(econBtn.classList.contains("active")).toBe(true);
    expect(econPanel.hidden).toBe(false);
    expect(diploPanel.hidden).toBe(true);

    diploBtn.click();
    expect(diploBtn.classList.contains("active")).toBe(true);
    expect(econPanel.hidden).toBe(true);
    expect(diploPanel.hidden).toBe(false);
    expect(localStorage.getItem("ggmg-hud-domain")).toBe("diplo");

    const blocsBtn = document.querySelector<HTMLElement>('[data-hud-dip-lens="blocs"]')!;
    const warsBtn = document.querySelector<HTMLElement>('[data-hud-dip-lens="wars"]')!;

    blocsBtn.click();
    expect(blocsBtn.classList.contains("active")).toBe(true);

    warsBtn.click();
    expect(warsBtn.classList.contains("active")).toBe(true);
    expect(blocsBtn.classList.contains("active")).toBe(false);

    document.getElementById("mapHudDiplomacyLedger")!.click();
    expect(openDiplomacyLedger).toHaveBeenCalledTimes(1);
  });

  it("switches to Gov domain, toggles governance lenses, and opens Governance Ledger", () => {
    const govBtn = document.querySelector<HTMLElement>('[data-hud-domain="gov"]')!;
    const govPanel = document.querySelector<HTMLElement>('[data-hud-domain-panel="gov"]')!;

    govBtn.click();
    expect(govBtn.classList.contains("active")).toBe(true);
    expect(govPanel.hidden).toBe(false);
    expect(localStorage.getItem("ggmg-hud-domain")).toBe("gov");

    const autoBtn = document.querySelector<HTMLElement>('[data-hud-gov-lens="autonomy"]')!;
    const legalBtn = document.querySelector<HTMLElement>('[data-hud-gov-lens="legal"]')!;

    autoBtn.click();
    expect(autoBtn.classList.contains("active")).toBe(true);

    legalBtn.click();
    expect(legalBtn.classList.contains("active")).toBe(true);
    expect(autoBtn.classList.contains("active")).toBe(false);

    document.getElementById("mapHudGovernanceLedger")!.click();
    expect(openGovernanceLedger).toHaveBeenCalledTimes(1);
  });
});
