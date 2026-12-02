import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Infrastructure } from "@/model/economy/infrastructure";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Routes } from "@/model/economy/routes-generator";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { TradeRoutesModule } from "@/model/economy/trade-routes";
import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { noFinance } from "@/model/political/states-generator";

function setupBaseWorld() {
  globalThis.grid = { spacing: 10, cells: { i: [0, 1, 2, 3, 4] } } as any;
  globalThis.options = {
    map: {
      seed: "infra-dep-test",
      graph: { width: 1000, height: 800 },
      goods: [
        {
          i: 1,
          name: "Grain",
          tags: [],
          value: 10,
          carriage: 1,
          biomeOutput: { 1: 2 },
          demandCoverage: { food: 1 },
          unit: "t",
          icon: "",
          color: "#d9b"
        },
        {
          i: 2,
          name: "Iron Weapons",
          tags: [],
          value: 40,
          carriage: 2,
          demandCoverage: { military: 1 },
          unit: "crate",
          icon: "",
          color: "#889"
        },
        {
          i: 3,
          name: "Silks",
          tags: [],
          value: 50,
          carriage: 1,
          demandCoverage: { luxury: 1 },
          unit: "bolt",
          icon: "",
          color: "#c5a"
        }
      ],
      biomes: [
        { i: 0, name: "Marine", goods: {} },
        { i: 1, name: "Plains", goods: { 1: 2 } }
      ],
      units: { population: { scale: 1, urbanization: { rate: 1 } }, distance: { scale: 1 } },
      burgs: { groups: [{ name: "town", isDefault: true }] }
    }
  } as any;
  Goods.sync();

  globalThis.pack = {
    states: [
      { i: 0, name: "Neutrals", economy: noFinance() },
      {
        i: 1,
        name: "Aldoria",
        color: "#d44",
        rural: 100,
        urban: 0,
        provinces: [1],
        economy: noFinance()
      },
      {
        i: 2,
        name: "Borealis",
        color: "#48d",
        rural: 100,
        urban: 0,
        provinces: [],
        economy: noFinance()
      },
      {
        i: 3,
        name: "Caledon",
        color: "#4a4",
        rural: 100,
        urban: 0,
        provinces: [],
        economy: noFinance()
      }
    ],
    provinces: [{ i: 0 }, { i: 1, state: 1, name: "Heartland" }],
    burgs: [
      { i: 0 },
      { i: 1, name: "Aldor City", state: 1, cell: 0, x: 0, y: 0, population: 10, plaza: 1, port: 1 },
      { i: 2, name: "Boreal Port", state: 2, cell: 3, x: 30, y: 0, population: 10 },
      { i: 3, name: "Calehold", state: 3, cell: 4, x: 40, y: 0, population: 10 }
    ],
    cells: {
      i: [0, 1, 2, 3, 4],
      h: [30, 30, 30, 30, 30],
      area: [10, 10, 10, 10, 10],
      biome: [1, 1, 1, 1, 1],
      culture: [0, 0, 0, 0, 0],
      religion: [0, 0, 0, 0, 0],
      state: [1, 1, 2, 2, 3],
      province: [1, 1, 0, 0, 0],
      burg: [1, 0, 0, 2, 3],
      good: [0, 0, 0, 0, 0],
      pop: [10, 10, 10, 10, 10],
      r: [0, 0, 0, 0, 0],
      development: [30, 30, 30, 30, 30],
      market: [1, 1, 2, 2, 3],
      c: [[1], [0, 2], [1, 3], [2, 4], [3]],
      p: [
        [0, 0],
        [10, 0],
        [20, 0],
        [30, 0],
        [40, 0]
      ],
      routes: {
        0: { 1: 0 },
        1: { 0: 0, 2: 1 },
        2: { 1: 1, 3: 0 },
        3: { 2: 0, 4: 0 },
        4: { 3: 0 }
      }
    },
    routes: [
      { i: 0, group: "roads" },
      { i: 1, group: "trails" }
    ],
    markets: [
      { i: 1, centerBurgId: 1, color: "#f00", goods: { 1: { price: 10, stock: 100 }, 2: { price: 40, stock: 50 } } },
      { i: 2, centerBurgId: 2, color: "#00f", goods: { 1: { price: 10, stock: 100 }, 2: { price: 40, stock: 50 } } },
      { i: 3, centerBurgId: 3, color: "#0a0", goods: { 1: { price: 10, stock: 100 }, 2: { price: 40, stock: 50 } } }
    ],
    deals: [],
    cultures: [{ i: 0, type: "Generic" }],
    zones: []
  } as any;
  Markets.sync();
  Pack.revision++;
}

describe("Infrastructure", () => {
  beforeEach(() => {
    setupBaseWorld();
  });

  it("leaves multipliers at 1.0 when infrastructure is unfunded", () => {
    const state = pack.states[1];
    expect(Infrastructure.getStateLevel(1)).toBe(0);
    expect(Infrastructure.getRuralMultiplier(0)).toBe(1);
    expect(Infrastructure.getCraftMultiplier(pack.burgs[1] as Burg)).toBe(1);
    expect(Infrastructure.getRoadCostMultiplier(1, true)).toBe(1);
    expect(Infrastructure.getPortSwitchMultiplier(1)).toBe(1);
    expect(state.economy.spent.infrastructure).toBe(0);
  });

  it("boosts rural output via Output.ofCell and rewards road/river connectivity", () => {
    const baseline = Output.ofCell(1)[1];

    // Full provision: people = 100, PROVISION_NEED.infrastructure = 0.05 -> need = 5
    pack.states[1].economy.spent.infrastructure = 5;
    Pack.revision++;

    const noRoadBoosted = Output.ofCell(1)[1]; // cell 1 connects 1->0 (roads), let's compare connected vs unconnected cell
    expect(noRoadBoosted).toBeGreaterThan(baseline);

    // Cell 1 has paved road link 1->0 (1.20x); drop route from cell 1 -> falls back to 1.14x
    expect(Infrastructure.getRuralMultiplier(1)).toBeCloseTo(1.2, 5);
    pack.cells.routes = { 2: { 3: 0 }, 3: { 2: 0 } } as any;
    expect(Infrastructure.getRuralMultiplier(1)).toBeCloseTo(1.14, 5);
  });

  it("scales urban craft multiplier with civic facilities vs shanties", () => {
    pack.states[1].economy.spent.infrastructure = 5;
    Pack.revision++;

    const civicBurg = { i: 10, cell: 0, plaza: 1, port: 1, citadel: 1 } as Burg;
    const plainBurg = { i: 11, cell: 0 } as Burg;
    const shantyBurg = { i: 12, cell: 0, shanty: 1 } as Burg;

    expect(Infrastructure.getCraftMultiplier(plainBurg)).toBeCloseTo(1.16, 5);
    expect(Infrastructure.getCraftMultiplier(civicBurg)).toBeCloseTo(1.26, 5);
    expect(Infrastructure.getCraftMultiplier(shantyBurg)).toBeCloseTo(1.13, 5);
  });

  it("reduces paved road (-30%), trail (-10%), and port switching (-40%) costs in TradeRoutes", () => {
    const routes = new TradeRoutesModule();
    pack.cells.routes = {
      0: { 1: 0 },
      1: { 0: 0, 2: 1 },
      2: { 1: 1, 3: 2 },
      3: { 2: 2 }
    } as any;
    pack.routes = [
      { i: 0, group: "roads" },
      { i: 1, group: "trails" },
      { i: 2, group: "searoutes" }
    ] as any;
    pack.cells.state = Uint16Array.from([1, 1, 1, 2, 3]);
    pack.cells.burg = Uint16Array.from([1, 0, 4, 0, 0]);
    pack.burgs[4] = { i: 4, cell: 2, x: 20, y: 0, port: 1 } as any;

    const baseSearch = routes.search(0, 3);
    expect(baseSearch.endState).toBe(7);
    // 10 (road) + 10 (trail) + 40 (port load at cell 2) + 2 (sea 10*0.2) = 62
    expect(baseSearch.search.cost[baseSearch.endState]).toBeCloseTo(62, 4);

    pack.states[1].economy.spent.infrastructure = 5;
    Pack.revision++;
    const fundedSearch = routes.search(0, 3, undefined, undefined, 1);
    expect(fundedSearch.endState).toBe(7);
    // 10*0.7 (road -30%) + 10*0.9 (trail -10%) + 40*0.6 (port -40%) + 2 (sea) = 7 + 9 + 24 + 2 = 42
    expect(fundedSearch.search.cost[fundedSearch.endState]).toBeCloseTo(42, 4);

    const summary = Infrastructure.getStateSummary(1);
    expect(summary.ruralBonusPct).toBe(20);
    expect(summary.craftBonusPct).toBe(24);
    expect(summary.roadCostReductionPct).toBe(30);
    expect(summary.portEfficiencyPct).toBe(40);
  });

  it("invalidates route group cache when routes are created or reclassified in place", () => {
    const savedStyles = (globalThis as any).styles;
    (globalThis as any).styles = { routes: { groups: { roads: {}, trails: {} } } };
    try {
      pack.cells.f = Uint16Array.from([0, 0, 0, 0, 0]);
      pack.cells.routes = {};
      pack.routes = [];
      Pack.markChanged();

      expect(Infrastructure.hasPavedRoad(1)).toBe(false);
      expect(Infrastructure.getStateSummary(1).roadCells).toBe(0);

      // Push a new trail via Routes.create() onto the same pack.routes array
      const trailId = Routes.create(
        [
          [0, 0],
          [10, 0]
        ],
        "trails"
      );
      expect(Infrastructure.hasPavedRoad(1)).toBe(false);
      expect(Infrastructure.getStateSummary(1).trailCells).toBe(2);

      // Reclassify that route in place from trails -> roads without replacing pack.routes
      Routes.setGroup(trailId, "roads");
      expect(Infrastructure.hasPavedRoad(1)).toBe(true);
      expect(Infrastructure.getStateSummary(1).roadCells).toBe(2);
    } finally {
      (globalThis as any).styles = savedStyles;
    }
  });
});

describe("TradeDependency", () => {
  beforeEach(() => {
    setupBaseWorld();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mockAccounts = (
    states: Record<
      number,
      {
        product: number;
        exports?: number;
        imports?: number;
        partners?: Map<number, { exports: number; imports: number }>;
        output?: number[];
      }
    >
  ) => {
    vi.spyOn(Accounts, "ofState").mockImplementation(id =>
      states[id] ? ({ product: states[id].product } as any) : null
    );
    vi.spyOn(Accounts, "getTrade").mockImplementation(id => {
      const s = states[id];
      return {
        exports: s?.exports ?? 0,
        imports: s?.imports ?? 0,
        partners: s?.partners ?? new Map(),
        exported: [],
        imported: [],
        exportedUnits: [],
        importedUnits: []
      };
    });
    vi.spyOn(Accounts, "getOutput").mockImplementation(id => states[id]?.output ?? []);
  };

  it("returns autarkic 0 index when a state has no foreign trade", () => {
    mockAccounts({ 1: { product: 700, output: [0, 50, 10] } });
    const dep = TradeDependency.ofState(1)!;
    expect(dep.index).toBe(0);
    expect(dep.tier).toBe("autarkic");
    expect(dep.partners).toHaveLength(0);
    expect(dep.criticalImports).toHaveLength(0);
  });

  it("assigns high dependency, critical import alerts, and partner leverage for single-supplier food/arms reliance", () => {
    // Market 1 (state 1) buys large Grain (food) and Iron Weapons (military) from Boreal Port (state 2)
    pack.deals = [
      [2, 1, 1, DEAL_KINDS.sale, 20, 10, 0, 0, 0], // ~200 value food import from state 2
      [2, 1, 2, DEAL_KINDS.sale, 5, 40, 0, 0, 0] // ~200 value military import from state 2
    ];
    Pack.revision++;

    mockAccounts({
      1: {
        product: 300,
        exports: 0,
        imports: 400,
        partners: new Map([[2, { exports: 0, imports: 400 }]]),
        output: [0, 50, 20]
      },
      2: { product: 700, exports: 400, imports: 0, output: [0, 300, 100] }
    });

    const dep = TradeDependency.ofState(1)!;
    expect(dep.index).toBeGreaterThanOrEqual(70);
    expect(dep.tier).toBe("dependent");
    expect(dep.concentration).toBe(1);
    expect(dep.criticalImports.map(c => c.name)).toEqual(expect.arrayContaining(["Grain", "Iron Weapons"]));
    expect(dep.topLeveragePartner?.partnerId).toBe(2);
    expect(dep.topLeveragePartner?.leverageScore).toBe(100);
  });

  it("lowers partner concentration (HHI) and overall dependency index when diversified across partners", () => {
    // Compare 100% trade from state 2 vs 50%/50% split between state 2 and state 3 (same volume)
    pack.deals = [[2, 1, 1, DEAL_KINDS.sale, 20, 10, 0, 0, 0]];
    Pack.revision++;
    mockAccounts({
      1: {
        product: 550,
        exports: 0,
        imports: 200,
        partners: new Map([[2, { exports: 0, imports: 200 }]]),
        output: [0, 50]
      },
      2: { product: 500, exports: 200, imports: 0, output: [0, 200] },
      3: { product: 500, exports: 0, imports: 0, output: [0, 200] }
    });
    const singleSupplier = TradeDependency.ofState(1)!;

    vi.restoreAllMocks();
    pack.deals = [
      [2, 1, 1, DEAL_KINDS.sale, 10, 10, 0, 0, 0],
      [3, 1, 1, DEAL_KINDS.sale, 10, 10, 0, 0, 0]
    ];
    Pack.revision++;
    mockAccounts({
      1: {
        product: 550,
        exports: 0,
        imports: 200,
        partners: new Map([
          [2, { exports: 0, imports: 100 }],
          [3, { exports: 0, imports: 100 }]
        ]),
        output: [0, 50]
      },
      2: { product: 500, exports: 100, imports: 0, output: [0, 200] },
      3: { product: 500, exports: 100, imports: 0, output: [0, 200] }
    });
    const diversified = TradeDependency.ofState(1)!;

    expect(singleSupplier.concentration).toBe(1);
    expect(diversified.concentration).toBe(0.5);
    expect(diversified.index).toBeLessThan(singleSupplier.index);

    const rankings = TradeDependency.getWorldRankings();
    expect(rankings[0].stateId).toBe(1);
    expect(rankings[0].index).toBeGreaterThanOrEqual(rankings[1].index);
  });
});
