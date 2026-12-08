import { beforeEach, describe, expect, it } from "vitest";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { EconomySimulation } from "@/model/economy/simulation";
import { advanceStateInvestments, getProvinceExpandCost, PROSPECT_COST } from "@/model/economy/state-investment";
import { Pack } from "@/model/graph/pack-generator";
import { noFinance, type State } from "@/model/political/states-generator";
import type { Good } from "@/types/economy";

function setupInvestmentWorld(opts?: { emptyCells?: boolean; fiscalCrisis?: boolean; reserve?: number }) {
  (globalThis as { seed?: string }).seed = "inv-test-seed";

  const iron: Good = {
    i: 1,
    name: "Iron",
    value: 5,
    carriage: 0.5,
    tags: ["ore"],
    unit: "ingot",
    icon: "goods-iron",
    color: "#6b7280",
    deposits: [1, 2],
    distribution: "true"
  };

  options.map.goods = [iron];
  options.map.graph = { width: 1000, height: 600, points: 4, sampling: "square", jitter: 0.9 };
  options.map.units = {
    ...options.map.units,
    population: { scale: 1000, urbanization: { rate: 0.2, density: 1 } }
  };
  options.map.military = {
    units: [{ name: "Infantry", icon: "x", power: 1, type: "melee", crew: 1, rural: 0.2, urban: 0.2, separate: 0 }]
  } as any;
  Goods.sync();

  globalThis.grid = {
    spacing: 10,
    cells: { temp: [18, 18, 18, 18], prec: [12, 12, 12, 12] }
  } as any;

  const emptyCells = opts?.emptyCells ?? true;
  const cells = {
    i: new Uint32Array([0, 1, 2, 3]),
    c: [[1], [0, 2], [1, 3], [2]],
    p: [
      [100, 100],
      [200, 100],
      [300, 100],
      [400, 100]
    ],
    h: new Uint8Array([30, 30, 30, 30]),
    biome: new Uint8Array([1, 1, 1, 1]),
    good: new Uint16Array(emptyCells ? [0, 0, 0, 0] : [1, 1, 1, 1]),
    pop: new Float32Array([40, 40, 40, 40]),
    development: new Float32Array([50, 50, 50, 50]),
    state: new Uint16Array([1, 1, 1, 1]),
    province: new Uint16Array([1, 1, 2, 2]),
    culture: new Uint16Array([1, 1, 1, 1]),
    religion: new Uint16Array([1, 1, 1, 1]),
    burg: new Uint16Array([1, 0, 2, 0]),
    market: new Uint16Array([1, 1, 1, 1]),
    t: new Uint8Array([0, 0, 0, 0]),
    r: new Uint16Array([0, 0, 0, 0]),
    routes: [undefined, undefined, undefined, undefined],
    f: new Uint16Array([1, 1, 1, 1])
  };

  const state: State = {
    i: 1,
    name: "solara",
    fullName: "Kingdom of Solara",
    form: "Monarchy",
    capital: 1,
    culture: 1,
    rural: 160,
    urban: 40,
    provinces: [1, 2],
    diplomacy: ["x", "x"],
    economy: {
      ...noFinance(),
      doctrine: "dirigiste",
      treasuryReserve: opts?.reserve ?? 600,
      treasury: 12,
      collected: 25,
      fiscalCrisis: opts?.fiscalCrisis ?? false
    }
  } as State;

  globalThis.pack = {
    biomes: [
      { i: 0, name: "Ocean", habitability: 0 },
      { i: 1, name: "Grassland", habitability: 90 }
    ],
    features: [
      { i: 0, type: "ocean", cells: 0 },
      { i: 1, type: "land", cells: 4 }
    ],
    zones: [],
    cultures: [{ i: 0 }, { i: 1, name: "Solari", type: "River" }],
    religions: [{ i: 0 }, { i: 1, name: "Sun" }],
    provinces: [
      { i: 0 },
      { i: 1, state: 1, name: "Heartland", burg: 1, rural: 80, urban: 30, industrialTier: 0 },
      { i: 2, state: 1, name: "Outland", burg: 2, rural: 80, urban: 10, industrialTier: 0 }
    ],
    burgs: [
      { i: 0 },
      { i: 1, name: "Solis", cell: 0, state: 1, capital: 1, population: 30, x: 100, y: 100 },
      { i: 2, name: "Outpost", cell: 2, state: 1, capital: 0, population: 10, x: 300, y: 100 }
    ],
    markets: [{ i: 1, name: "Solis", centerBurgId: 1, goods: {} }],
    routes: [],
    deals: [],
    states: [{ i: 0, name: "Neutrals", economy: { ...noFinance(), shockLog: [] } }, state],
    cells
  } as any;
  Pack.markChanged();
  Markets.sync();
}

describe("advanceStateInvestments (Simulation Prospecting & Expansion)", () => {
  beforeEach(() => {
    setupInvestmentWorld();
  });

  it("prospects a new deposit in an empty province and deducts treasuryReserve", () => {
    const startReserve = pack.states[1].economy.treasuryReserve!;
    // rng = 0.05 passes both action roll and preferProspect (< 0.6)
    const res = advanceStateInvestments(3, 1, () => 0.05);

    expect(res.prospectedDeposits).toBe(1);
    expect(res.expandedProvinces).toBe(0);
    expect(pack.states[1].economy.treasuryReserve).toBe(startReserve - PROSPECT_COST);
    expect(Array.from(pack.cells.good).some(g => g === 1)).toBe(true);
  });

  it("expands provincial industrialTier when deposits exist and boosts output multiplier", () => {
    setupInvestmentWorld({ emptyCells: false });
    const state = pack.states[1];
    const startReserve = state.economy.treasuryReserve!;
    const expectedCost = getProvinceExpandCost(state, pack.provinces[1]);
    const beforeMult = Output.getProvinceIndustryMultiplier(0);

    const res = advanceStateInvestments(3, 1, () => 0.05);

    expect(res.prospectedDeposits).toBe(0);
    expect(res.expandedProvinces).toBe(1);
    expect(pack.provinces[1].industrialTier).toBe(1);
    expect(state.economy.treasuryReserve).toBe(startReserve - expectedCost);
    expect(Output.getProvinceIndustryMultiplier(0)).toBeGreaterThan(beforeMult);
  });

  it("does not invest when in fiscalCrisis or below liquidity buffer", () => {
    setupInvestmentWorld({ fiscalCrisis: true, reserve: 600 });
    expect(advanceStateInvestments(6, 1, () => 0.01)).toEqual({ prospectedDeposits: 0, expandedProvinces: 0 });

    setupInvestmentWorld({ fiscalCrisis: false, reserve: 45 });
    expect(advanceStateInvestments(6, 1, () => 0.01)).toEqual({ prospectedDeposits: 0, expandedProvinces: 0 });
  });

  it("runs deterministically inside EconomySimulation.step()", () => {
    const res = EconomySimulation.step(2, { monthsPerStep: 6, rollShocks: false, rng: () => 0.1 });
    expect((res.prospectedDeposits || 0) + (res.expandedProvinces || 0)).toBeGreaterThan(0);
  });
});
