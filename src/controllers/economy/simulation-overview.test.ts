// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EconomicShock, EconomicShockLogEntry } from "@/types/economy";

const { simState, shockState, openSpy } = vi.hoisted(() => ({
  simState: {
    cycle: 0,
    months: 0,
    autoShocks: true,
    setAutoShocks: vi.fn((on: boolean) => {
      simState.autoShocks = on;
    }),
    simulateMonth: vi.fn(() => {
      simState.cycle += 1;
      simState.months += 1;
      return { cyclesRun: 1, monthsAdvanced: 1, spawnedShocks: [], defaults: [] };
    })
  },
  shockState: {
    active: [] as EconomicShock[],
    log: [] as EconomicShockLogEntry[],
    add: vi.fn((entry: Partial<EconomicShock>) => {
      shockState.active.push({
        id: `shock-${shockState.active.length + 1}`,
        type: entry.type ?? "tradeFair",
        label: entry.label ?? "Trade Fair",
        severity: entry.severity ?? 0.6,
        remainingCycles: entry.remainingCycles ?? 6,
        startedCycle: simState.cycle
      });
    }),
    remove: vi.fn((id: string) => {
      shockState.active = shockState.active.filter(s => s.id !== id);
    }),
    clear: vi.fn(() => {
      shockState.active = [];
    })
  },
  openSpy: vi.fn()
}));

vi.mock("@/ui/tooltips", () => ({ tip: vi.fn(), clearMainTip: vi.fn(), loadingTip: { start: vi.fn(), end: vi.fn() } }));
vi.mock("@/renderers/layers", () => ({ Layers: { isOn: () => false, draw: vi.fn() } }));
vi.mock("@/controllers", () => ({
  Controllers: {
    StateOverview: { open: vi.fn() },
    StateBudgetEditor: { open: vi.fn() }
  }
}));
vi.mock("@/model/economy/accounts", () => ({
  Accounts: {
    ofState: (id: number) => ({ product: id === 1 ? 15748.35 : 3009.67 })
  }
}));
vi.mock("@/model/economy/markets-generator", () => ({
  Markets: {
    get: (id: number) => ({ i: id }),
    getName: () => "Danyang",
    getState: () => 1
  }
}));
vi.mock("@/model/economy/simulation", async importOriginal => {
  const actual = await importOriginal<typeof import("@/model/economy/simulation")>();
  return {
    ...actual,
    EconomySimulation: {
      getClock: () => ({ cycle: simState.cycle, months: simState.months }),
      isAutoShocks: () => simState.autoShocks,
      setAutoShocks: (on: boolean) => simState.setAutoShocks(on),
      simulateMonth: () => simState.simulateMonth(),
      simulateMonthAsync: async () => simState.simulateMonth(),
      simulateYear: () => ({ cyclesRun: 4, monthsAdvanced: 12, spawnedShocks: [], defaults: [] }),
      simulateYearAsync: async () => ({ cyclesRun: 4, monthsAdvanced: 12, spawnedShocks: [], defaults: [] }),
      simulateFiveYears: () => ({ cyclesRun: 10, monthsAdvanced: 60, spawnedShocks: [], defaults: [] }),
      simulateFiveYearsAsync: async () => ({ cyclesRun: 10, monthsAdvanced: 60, spawnedShocks: [], defaults: [] }),
      resetHistory: vi.fn(),
      computeBorrowingRate: () => 0.1,
      getBankingHubs: () => [
        {
          stateId: 1,
          stateName: "Shanyang Empire",
          color: "#6a7bd8",
          score: 76.3,
          bankingLiquidity: 3442.73,
          interestEarned: 12.4
        },
        {
          stateId: 2,
          stateName: "Emirate of Alhasam",
          color: "#52a2cf",
          score: 70.2,
          bankingLiquidity: 1516.88,
          interestEarned: 0
        }
      ]
    }
  };
});
vi.mock("@/model/economy/economic-shocks", () => ({
  ECONOMIC_SHOCK_TYPES: [
    "harvestBlight",
    "bumperHarvest",
    "mineralRush",
    "maritimePiracy",
    "tradeFair",
    "plagueStrike"
  ],
  SHOCK_CATALOG: {
    harvestBlight: { icon: "🥀", defaultSeverity: 0.65, defaultDuration: 6, label: () => "Harvest Blight" },
    bumperHarvest: { icon: "🌾", defaultSeverity: 0.65, defaultDuration: 6, label: () => "Bumper Harvest" },
    mineralRush: { icon: "⛏️", defaultSeverity: 0.6, defaultDuration: 6, label: () => "Mineral Rush" },
    maritimePiracy: { icon: "🏴‍☠️", defaultSeverity: 0.6, defaultDuration: 6, label: () => "Maritime Piracy" },
    tradeFair: { icon: "🏮", defaultSeverity: 0.65, defaultDuration: 6, label: () => "Trade Fair" },
    plagueStrike: { icon: "🤒", defaultSeverity: 0.55, defaultDuration: 6, label: () => "Plague / Guild Strike" }
  },
  EconomicShocks: {
    getActive: () => shockState.active,
    getLog: () => shockState.log,
    add: (entry: Partial<EconomicShock>) => shockState.add(entry),
    remove: (id: string) => shockState.remove(id),
    clear: () => shockState.clear()
  }
}));

import { Dialog } from "@/ui/dialog/dialog";
import { EconomySimulationOverview } from "./simulation-overview";

describe("EconomySimulationOverview", () => {
  beforeEach(() => {
    simState.cycle = 0;
    simState.months = 0;
    simState.autoShocks = true;
    simState.setAutoShocks.mockClear();
    simState.simulateMonth.mockClear();
    shockState.active = [];
    shockState.log = [];
    document.body.innerHTML = `<div id="dialogs"></div><svg id="viewbox"></svg>`;

    vi.stubGlobal("options", {
      map: {
        goods: [{ i: 1, name: "Grain", deposits: [0, 12] }],
        units: { money: { unit: "gold" } }
      }
    });
    vi.stubGlobal("pack", {
      biomes: [{ i: 0 }, { i: 1, name: "Grassland" }],
      features: [{ i: 1, type: "ocean", cells: 120 }],
      markets: [{ i: 1 }],
      states: [
        { i: 0, removed: false },
        {
          i: 1,
          name: "Shanyang",
          form: "Empire",
          color: "#6a7bd8",
          removed: false,
          economy: {
            treasuryReserve: 14779.59,
            debt: 0,
            inflation: 0.02,
            mintingRate: 0,
            history: [
              { cycle: 0, gdp: 15000, debt: 0, inflation: 0.02, prosperity: 55 },
              { cycle: 1, gdp: 15748, debt: 0, inflation: 0.02, prosperity: 56 }
            ]
          }
        },
        {
          i: 2,
          name: "Alhasam",
          form: "Monarchy",
          color: "#52a2cf",
          removed: false,
          economy: {
            treasuryReserve: 0,
            debt: 850.5,
            lenderStateId: 1,
            inflation: 0.04,
            mintingRate: 0.05,
            history: [
              { cycle: 0, gdp: 3000, debt: 900, inflation: 0.04, prosperity: 48 },
              { cycle: 1, gdp: 3009, debt: 850.5, inflation: 0.04, prosperity: 49 }
            ]
          }
        }
      ]
    });
  });

  it("separates fixed bar/tabs from scrollable body and counteracts .dialog > div max-content", () => {
    const spy = vi.spyOn(Dialog, "open").mockImplementation(function (this: typeof Dialog, id, opts) {
      openSpy(id, opts);
    });

    EconomySimulationOverview.open();

    const root = document.getElementById("economySimulation");
    const bar = document.getElementById("economySimulationBar");
    const tabs = document.getElementById("economySimulationTabs");
    const body = document.getElementById("economySimulationBody");
    const refresh = document.getElementById("economySimulationRefresh");
    const styleText = root?.querySelector("style")?.textContent ?? "";

    expect(root).not.toBeNull();
    expect(bar).not.toBeNull();
    expect(tabs).not.toBeNull();
    expect(body).not.toBeNull();
    expect(refresh).not.toBeNull();
    expect(body?.contains(bar!)).toBe(false);
    expect(body?.contains(tabs!)).toBe(false);

    expect(styleText).toContain("#economySimulation > div { width: 100%; max-width: 100%; min-width: 0; }");
    expect(styleText).toContain("overflow: hidden !important");
    expect(styleText).toContain("#economySimulation .es-body");
    expect(styleText).toContain("overflow-y: auto");
    expect(styleText).toContain("#economySimulation .es-table-wrap");

    expect(spy).toHaveBeenCalledWith(
      "economySimulation",
      expect.objectContaining({
        width: "min(62em, calc(100vw - 32px))",
        minWidth: 420,
        maxWidth: expect.any(Number),
        maxHeight: expect.any(Number)
      })
    );
    spy.mockRestore();
  });

  it("renders styled auto-shocks checkbox, wrapping hubs container, and bounded fiscal table", () => {
    vi.spyOn(Dialog, "open").mockImplementation(() => {});
    EconomySimulationOverview.open();

    const checkbox = document.getElementById("esAutoShocks") as HTMLInputElement | null;
    const label = document.querySelector<HTMLLabelElement>('label.checkbox-label[for="esAutoShocks"]');
    expect(checkbox).not.toBeNull();
    expect(checkbox?.classList.contains("checkbox")).toBe(true);
    expect(label).not.toBeNull();

    checkbox!.checked = false;
    checkbox!.dispatchEvent(new Event("change", { bubbles: true }));
    expect(simState.setAutoShocks).toHaveBeenCalledWith(false);

    const hubs = document.querySelector("#economySimulationBody .es-hubs");
    const tableWrap = document.querySelector("#economySimulationBody .es-table-wrap");
    expect(hubs?.querySelectorAll(".es-badge").length).toBe(2);
    expect(tableWrap?.querySelectorAll("tbody tr").length).toBe(2);
  });

  it("keeps bar/tabs fixed while switching tabs and running monthly simulation", async () => {
    vi.spyOn(Dialog, "open").mockImplementation(() => {});
    EconomySimulationOverview.open();

    const bar = document.getElementById("economySimulationBar")!;
    const tabs = document.getElementById("economySimulationTabs")!;
    const body = document.getElementById("economySimulationBody")!;

    tabs.querySelector<HTMLElement>('[data-es-tab="shocks"]')!.click();
    expect(document.getElementById("economySimulationBar")).toBe(bar);
    expect(document.getElementById("economySimulationTabs")).toBe(tabs);
    expect(document.getElementById("economySimulationBody")).toBe(body);
    expect(body.querySelector("#esShockType")).not.toBeNull();
    expect(body.querySelector(".es-table-wrap")).not.toBeNull();

    tabs.querySelector<HTMLElement>('[data-es-tab="trends"]')!.click();
    expect(body.querySelectorAll("svg.es-spark").length).toBe(4);

    bar.querySelector<HTMLElement>('[data-es-action="simMonth"]')!.click();
    await vi.waitFor(() => {
      expect(simState.simulateMonth).toHaveBeenCalledTimes(1);
      expect(bar.textContent).toContain("#1");
    });
  });
});
