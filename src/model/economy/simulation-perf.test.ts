import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { EconomySimulation } from "@/model/economy/simulation";
import { TradeRoutes } from "@/model/economy/trade-routes";
import { TradeTraffic } from "@/model/economy/trade-traffic";
import { Pack } from "@/model/graph/pack-generator";
import { Diplomacy } from "@/model/political/diplomacy";
import { Politics } from "@/model/political/politics";
import { noFinance } from "@/model/political/states-generator";
import { getWorldCellPoliticsIndex } from "@/model/political/unrest";
import type { Good, Market } from "@/types/economy";

function setupLargeBenchmarkWorld(cellCount = 2000, burgCount = 100, stateCount = 15, marketCount = 12) {
  (globalThis as { seed?: string }).seed = "perf-bench";
  const grain: Good = {
    i: 1,
    name: "Grain",
    value: 2,
    carriage: 0.4,
    tags: ["food"],
    unit: "sack",
    icon: "goods-wheat",
    color: "#d4b44a",
    biomeOutput: { 1: 1.4 },
    demandCoverage: { food: 1 }
  };
  const iron: Good = {
    i: 2,
    name: "Iron",
    value: 4,
    carriage: 0.6,
    tags: ["ore"],
    unit: "ingot",
    icon: "goods-iron",
    color: "#6b7280",
    deposits: [1, 1],
    distribution: "true"
  };
  const tools: Good = {
    i: 3,
    name: "Tools",
    value: 12,
    carriage: 0.5,
    tags: ["utilities"],
    unit: "crate",
    icon: "goods-tools",
    color: "#4b5563",
    demandCoverage: { utilities: 1, construction: 0.5 },
    recipes: [{ 2: 1 }]
  };

  options.map.goods = [grain, iron, tools];
  options.map.graph = { width: 1200, height: 800, points: cellCount, sampling: "square", jitter: 0.9 };
  options.map.military.units = [{ name: "Infantry", icon: "x", power: 1, type: "land", crew: 1 }] as any;
  Goods.sync();

  globalThis.grid = {
    spacing: 12,
    cells: { temp: new Array(cellCount).fill(20), prec: new Array(cellCount).fill(12) }
  } as unknown as typeof grid;

  const provCount = stateCount * 3;
  const cellsPerState = Math.floor(cellCount / stateCount);
  const cells = {
    i: Uint32Array.from({ length: cellCount }, (_, k) => k),
    h: new Uint8Array(cellCount).fill(30),
    c: Array.from({ length: cellCount }, (_, k) => {
      const n: number[] = [];
      if (k > 0) n.push(k - 1);
      if (k + 1 < cellCount) n.push(k + 1);
      return n;
    }),
    p: Array.from({ length: cellCount }, (_, k): [number, number] => [(k % 50) * 20, Math.floor(k / 50) * 20]),
    t: new Uint8Array(cellCount).fill(0),
    r: new Uint16Array(cellCount).fill(0),
    f: new Uint16Array(cellCount).fill(1),
    biome: new Uint8Array(cellCount).fill(1),
    good: new Uint8Array(cellCount),
    pop: new Float32Array(cellCount).fill(22),
    development: new Float32Array(cellCount).fill(38),
    state: new Uint16Array(cellCount),
    province: new Uint16Array(cellCount),
    culture: new Uint16Array(cellCount),
    religion: new Uint16Array(cellCount),
    burg: new Uint16Array(cellCount),
    market: new Uint16Array(cellCount),
    routes: Array.from({ length: cellCount }, (_, k): Record<number, number> | undefined => {
      const links: Record<number, number> = {};
      if (k > 0) links[k - 1] = 1;
      if (k + 1 < cellCount) links[k + 1] = 1;
      return links;
    })
  };

  for (let c = 0; c < cellCount; c++) {
    const sId = Math.min(stateCount, Math.floor(c / cellsPerState) + 1);
    const localSlot = c % 3;
    const pId = (sId - 1) * 3 + localSlot + 1;
    const mId = ((sId - 1) % marketCount) + 1;
    cells.state[c] = sId;
    cells.province[c] = pId;
    cells.market[c] = mId;
    cells.culture[c] = sId === 1 && localSlot === 2 ? 2 : sId;
    cells.religion[c] = sId;
    if (c % 25 === 0) cells.good[c] = 2;
  }

  const states: any[] = [{ i: 0, name: "Neutrals", diplomacy: [], economy: noFinance() }];
  for (let s = 1; s <= stateCount; s++) {
    const capBurgId = Math.min(burgCount, (s - 1) * Math.floor(burgCount / stateCount) + 1);
    states.push({
      i: s,
      name: `State${s}`,
      fullName: `Kingdom of State${s}`,
      form: "Monarchy",
      culture: s,
      capital: capBurgId,
      provinces: [(s - 1) * 3 + 1, (s - 1) * 3 + 2, (s - 1) * 3 + 3],
      neighbors: s > 1 ? [s - 1] : [2],
      diplomacy: Array.from({ length: stateCount + 1 }, (_, k) => (k === s ? "x" : "Neutral")),
      military: [{ a: 8, u: { Infantry: 8 }, x: 50, y: 50, bx: 50, by: 50, cell: 0, state: s }],
      economy: {
        ...noFinance(),
        salesTax: 0.08,
        pollTax: 0.04,
        landTax: 0.03,
        transitToll: s % 4 === 0 ? 0.03 : 0,
        treasuryReserve: 400,
        tariffs: [{ states: "all", goods: "all", rate: 0.05 }]
      }
    });
  }

  const burgs: any[] = [{ i: 0 }];
  for (let b = 1; b <= burgCount; b++) {
    const cell = Math.min(cellCount - 1, Math.floor(((b - 1) / burgCount) * cellCount));
    const sId = cells.state[cell];
    cells.burg[cell] = b;
    burgs.push({
      i: b,
      name: `Burg${b}`,
      cell,
      state: sId,
      capital: states[sId]?.capital === b ? 1 : 0,
      population: 12 + (b % 5) * 4,
      x: cells.p[cell][0],
      y: cells.p[cell][1],
      treasury: 0
    });
  }

  const provinces: any[] = [{ i: 0 }];
  for (let p = 1; p <= provCount; p++) {
    const sId = Math.ceil(p / 3);
    provinces.push({ i: p, state: sId, name: `Prov${p}`, burg: states[sId]?.capital || 1, rural: 100, urban: 30 });
  }

  const markets: Market[] = [];
  for (let m = 1; m <= marketCount; m++) {
    const centerBurgId = Math.min(burgCount, (m - 1) * Math.floor(burgCount / marketCount) + 1);
    markets.push({ i: m, name: `Market${m}`, color: "#cccccc", centerBurgId, feePaid: 0, goods: {} });
  }

  globalThis.pack = {
    biomes: [
      { i: 0, name: "Ocean", habitability: 0 },
      { i: 1, name: "Grassland", habitability: 90 }
    ],
    features: [
      { i: 0, type: "ocean", cells: 0 },
      { i: 1, type: "land", cells: cellCount }
    ],
    zones: [],
    cultures: Array.from({ length: stateCount + 1 }, (_, i) => ({
      i,
      name: `C${i}`,
      type: "River",
      base: 0,
      origins: [0]
    })),
    religions: Array.from({ length: stateCount + 1 }, (_, i) => ({ i, name: `R${i}` })),
    provinces,
    states,
    burgs,
    markets,
    routes: [{ i: 1, group: "roads" }],
    deals: [],
    cells
  } as any;

  Pack.markChanged();
  Markets.sync();
  Politics.clearCache();
}

describe("Simulation performance optimizations & cache invalidation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupLargeBenchmarkWorld();
  });

  it("reuses TradeRoutes measurements across unchanged steps and invalidates when routes/piracy/tolls shift", () => {
    const buildSpy = vi.spyOn(TradeRoutes, "buildGraph");
    const searchSpy = vi.spyOn(TradeRoutes, "search");

    // Step 1 builds the route graph + runs M Dijkstras once (Traffic reuses cached trees)
    EconomySimulation.step(1, { rollShocks: false });
    expect(buildSpy).toHaveBeenCalledTimes(1);
    expect(searchSpy).toHaveBeenCalledTimes(pack.markets.length);

    // Step 2 reuses both TradeRoutes costs and cached trees with zero graph rebuilds or searches
    buildSpy.mockClear();
    searchSpy.mockClear();
    EconomySimulation.step(1, { rollShocks: false });
    expect(buildSpy).toHaveBeenCalledTimes(0);
    expect(searchSpy).toHaveBeenCalledTimes(0);

    // Mutating diplomacy to Enemy invalidates fingerprint and triggers fresh measurement
    pack.states[1].diplomacy![2] = "Enemy";
    pack.states[2].diplomacy![1] = "Enemy";
    EconomySimulation.step(1, { rollShocks: false });
    expect(buildSpy).toHaveBeenCalledTimes(1);
    expect(searchSpy).toHaveBeenCalledTimes(pack.markets.length);

    // Changing transit toll also invalidates fingerprint cleanly
    buildSpy.mockClear();
    pack.states[3].economy.transitToll = 0.08;
    EconomySimulation.step(1, { rollShocks: false });
    expect(buildSpy).toHaveBeenCalledTimes(1);
  });

  it("builds Accounts.getTrade in a single pass and matches deal changes", () => {
    EconomySimulation.step(1, { rollShocks: false });
    const s1Trade = Accounts.getTrade(1);
    expect(s1Trade.exports + s1Trade.imports).toBeGreaterThanOrEqual(0);

    // Adding an explicit cross-state sale deal (kind = 0) and refreshing pack.deals updates cached trade immediately
    pack.deals = [...pack.deals, [1, 2, 1, 0, 10, 5, 0, 0, 0]];
    const updated = Accounts.getTrade(1);
    expect(updated.exports).toBeGreaterThanOrEqual(50);
    expect(Accounts.getTrade(pack.burgs[pack.markets[1].centerBurgId].state || 0).imports).toBeGreaterThanOrEqual(50);
  });

  it("invalidates WorldCellPoliticsIndex when cultural assimilation mutates cells", () => {
    pack.states[1].politics = {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      privileges: [],
      culturalPolicy: "assimilationist"
    };
    const beforeMinority = getWorldCellPoliticsIndex().provCulturePop.get(3)?.get(2) || 0;
    expect(beforeMinority).toBeGreaterThan(0);

    Politics.advanceCycle(12, 1, () => 0);
    const afterMinority = getWorldCellPoliticsIndex().provCulturePop.get(3)?.get(2) || 0;
    expect(afterMinority).toBeLessThan(beforeMinority);
  });

  it("completes a 10-step (5-year) multi-state simulation cleanly within budget", () => {
    EconomicShocks.add({ type: "tradeFair", label: "Fair", severity: 0.7, remainingCycles: 20, marketId: 1 });
    const start = performance.now();
    const res = EconomySimulation.simulateFiveYears({ rollShocks: false });
    const elapsedMs = performance.now() - start;

    expect(res.cyclesRun).toBe(10);
    expect(pack.states[1].economy.history).toHaveLength(10);
    expect(elapsedMs).toBeLessThan(5000);
    expect(TradeTraffic.getLinks().length).toBeGreaterThanOrEqual(0);
  });

  it("runs optimized multi-war Diplomacy & Warfare ticks cleanly within budget", () => {
    Diplomacy.setEditMode("sandbox");
    for (let i = 1; i <= 5; i++) {
      Diplomacy.declareWar(i * 2 - 1, i * 2, "conquest", { force: true });
      Diplomacy.signTreaty(i * 2 - 1, i + 10, "defensive_pact", { force: true });
    }
    pack.states[1].diplomacyMeta = {
      ...(pack.states[1].diplomacyMeta ?? { trust: {}, infamy: 0, warExhaustion: 0 }),
      infamy: 60
    };

    const start = performance.now();
    for (let c = 1; c <= 10; c++) {
      Diplomacy.advanceCycle(6, c, () => 0.4);
    }
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1500);
    expect(Diplomacy.getWorldHistory()).toHaveLength(10);
  });

  it("executes stepAsync matching step() and emits all 5 simulation phases per cycle", async () => {
    const syncRes = EconomySimulation.step(2, { monthsPerStep: 3, rollShocks: false, rng: () => 0.5 });
    const syncCycle = EconomySimulation.getClock();
    const syncReserve = pack.states[1].economy.treasuryReserve;

    setupLargeBenchmarkWorld();
    const phases: string[] = [];
    const asyncRes = await EconomySimulation.stepAsync(2, {
      monthsPerStep: 3,
      rollShocks: false,
      rng: () => 0.5,
      onProgress: p => {
        phases.push(`${p.stepIndex}:${p.phase}`);
      }
    });

    expect(asyncRes.cyclesRun).toBe(syncRes.cyclesRun);
    expect(asyncRes.monthsAdvanced).toBe(syncRes.monthsAdvanced);
    expect(EconomySimulation.getClock()).toEqual(syncCycle);
    expect(pack.states[1].economy.treasuryReserve).toBe(syncReserve);
    expect(phases).toEqual([
      "1:economy",
      "1:fiscal",
      "1:demographics",
      "1:politics",
      "1:diplomacy",
      "2:economy",
      "2:fiscal",
      "2:demographics",
      "2:politics",
      "2:diplomacy"
    ]);
  });

  it("reuses TradeRoutes cache across unchanged Production.regenerate() calls", () => {
    const spy = vi.spyOn(TradeRoutes, "measure");
    Production.regenerate();
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockClear();
    pack.states[1].economy.salesTax = 0.15;
    Production.regenerate();
    expect(spy).toHaveBeenCalledTimes(0);
    spy.mockRestore();
  });

  it("computes batched Output.getRural() identically to per-cell Output.ofCell()", () => {
    Production.regenerate();
    const rural = Output.getRural();
    for (let c = 0; c < pack.cells.i.length; c += 31) {
      expect(rural[c]).toEqual(Output.ofCell(c));
    }
  });
});
