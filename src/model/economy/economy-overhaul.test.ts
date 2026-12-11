import { beforeEach, describe, expect, it } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { MAX_WORKERS, Production } from "@/model/economy/production-generator";
import { ANNUAL_GDP_DAYS, DAYS_PER_MONTH, EconomySimulation } from "@/model/economy/simulation";
import { SocialStrata } from "@/model/economy/social-strata";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import {
  DURABLE_CARRYOVER_DAMPING,
  GLUT_DEPTH_CAP,
  PRICE_CURVE,
  PRICE_FLOOR_FACTOR,
  STOCK_CARRYOVER_DAMPING,
  Trade
} from "@/model/economy/trade";
import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { Politics } from "@/model/political/politics";
import { noFinance, type State, States } from "@/model/political/states-generator";
import type { Good, Market } from "@/types/economy";

function setupOverhaulWorld() {
  const goods: Good[] = [
    {
      i: 1,
      name: "Grain",
      value: 2,
      carriage: 0.2,
      tags: ["food"],
      unit: "sack",
      icon: "goods-grain",
      color: "#c8a43e",
      demandCoverage: { food: 1 }
    },
    {
      i: 2,
      name: "Iron",
      value: 6,
      carriage: 0.4,
      tags: ["ore"],
      unit: "ingot",
      icon: "goods-iron",
      color: "#777",
      deposits: [1, 2]
    },
    {
      i: 3,
      name: "Tools",
      value: 16,
      carriage: 0.5,
      tags: ["tools"],
      unit: "set",
      icon: "goods-tools",
      color: "#4a7ac0",
      recipes: [{ 2: 2 }],
      demandCoverage: { utilities: 1 }
    }
  ];

  options.map.goods = goods;
  options.map.graph = { width: 1000, height: 800, points: 4, sampling: "square", jitter: 0.9 };
  options.map.military = { units: [] } as any;
  Goods.sync();

  globalThis.grid = {
    spacing: 10,
    cells: { i: new Uint32Array([0, 1, 2, 3]), temp: [18, 18, 18, 18], prec: [12, 12, 12, 12] }
  } as any;

  const s1: State = {
    i: 1,
    name: "Aurelia",
    form: "Monarchy",
    capital: 1,
    rural: 120,
    urban: 40,
    provinces: [1],
    neighbors: [2],
    diplomacy: ["", "x", "Friendly"],
    military: [{ a: 2000, u: { Infantry: 2000 } }] as any,
    politics: {
      institutions: { chancery: 2, courts: 1 },
      laws: { labor_land: "wage_factory_act" }
    } as any,
    economy: {
      ...noFinance(),
      salesTax: 0.1,
      landTax: 0.05,
      pollTax: 0.2,
      budget: { court: 15, administration: 20, infrastructure: 20, military: 20, corruption: 5 }
    }
  } as State;

  const s2: State = {
    i: 2,
    name: "Vesper",
    form: "Monarchy",
    capital: 2,
    rural: 100,
    urban: 30,
    provinces: [2],
    neighbors: [1],
    diplomacy: ["", "Friendly", "x"],
    economy: {
      ...noFinance(),
      salesTax: 0.1,
      budget: { court: 20, administration: 20, infrastructure: 15, military: 25, corruption: 8 }
    }
  } as State;

  globalThis.pack = {
    biomes: [
      { i: 0, name: "Ocean", habitability: 0 },
      { i: 1, name: "Plains", habitability: 90 }
    ],
    features: [
      { i: 0, type: "ocean", cells: 0 },
      { i: 1, type: "land", cells: 4 }
    ],
    zones: [],
    provinces: [
      { i: 0 },
      { i: 1, state: 1, name: "Aurelia Core", burg: 1, rural: 120, urban: 40 },
      { i: 2, state: 2, name: "Vesper Core", burg: 2, rural: 100, urban: 30 }
    ],
    cells: {
      i: new Uint32Array([0, 1, 2, 3]),
      c: [[1], [0, 2], [1, 3], [2]],
      p: [
        [0, 0],
        [40, 0],
        [80, 0],
        [120, 0]
      ],
      h: new Uint8Array([30, 30, 30, 30]),
      biome: new Uint8Array([1, 1, 1, 1]),
      pop: new Float32Array([60, 60, 50, 50]),
      state: new Uint16Array([1, 1, 2, 2]),
      province: new Uint16Array([1, 1, 2, 2]),
      market: new Uint16Array([1, 1, 2, 2]),
      development: new Uint8Array([50, 45, 40, 35]),
      good: new Uint16Array([2, 1, 1, 0]),
      burg: new Uint16Array([1, 0, 2, 0]),
      routes: [{ 1: 1 }, { 0: 1, 2: 1 }, { 1: 1, 3: 1 }, { 2: 1 }],
      f: new Uint16Array([1, 1, 1, 1])
    },
    burgs: [
      { i: 0 } as Burg,
      { i: 1, name: "Aurelia City", x: 0, y: 0, cell: 0, state: 1, population: 40, capital: 1 } as Burg,
      { i: 2, name: "Vesper City", x: 80, y: 0, cell: 2, state: 2, population: 30, capital: 1 } as Burg
    ],
    markets: [
      { i: 1, centerBurgId: 1, color: "#3b82f6", goods: {} } as unknown as Market,
      { i: 2, centerBurgId: 2, color: "#ef4444", goods: {} } as unknown as Market
    ],
    routes: [{ i: 1, group: "roads" }],
    deals: [],
    states: [{ i: 0, name: "Neutrals", economy: { ...noFinance(), shockLog: [] } } as unknown as State, s1, s2]
  } as unknown as typeof pack;

  Markets.sync();
  Politics.clearCache();
  Pack.markChanged();
}

describe("Economy–Fiscal–Market Deep Overhaul", () => {
  beforeEach(() => {
    setupOverhaulWorld();
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    Trade["run"] = null;
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    Trade["days"] = [];
  });

  it("seeds market liquidity, separates perishable vs durable carryover, and enforces glut absorption caps", () => {
    expect(PRICE_CURVE).toBe(1.4);
    expect(PRICE_FLOOR_FACTOR).toBe(0.15);

    const carryOver = new Map([
      [
        1,
        {
          1: { stock: 100, price: 2 },
          2: { stock: 100, price: 6 }
        }
      ]
    ]);
    const emptyRural = [{}, {}, {}, {}];
    Trade.collectRuralProduction(emptyRural, carryOver);

    const m1 = pack.markets[0];
    expect(m1.liquidity).toBeGreaterThan(0);
    expect(m1.goods[1].stock).toBeCloseTo(100 * STOCK_CARRYOVER_DAMPING, 2);
    expect(m1.goods[2].stock).toBeCloseTo(100 * DURABLE_CARRYOVER_DAMPING, 2);

    // Glut cap stops runaway oversupply at 2.2 * depth during a live economy run
    Trade.initializeMarketPrices();
    Trade.measureRoutes();
    const depthTools = Trade.getDepth(m1, Goods.get(3)!);
    m1.goods[3] = { stock: 0, price: 16 };
    const sale = Trade.sell({ burg: pack.burgs[1], good: Goods.get(3)!, units: 10000, taxRate: 0 });
    expect(sale).not.toBeNull();
    expect(m1.goods[3].stock).toBeLessThanOrEqual(depthTools * GLUT_DEPTH_CAP + 0.05);
    Trade.endRun();
    expect(m1.liquidity).toBeGreaterThanOrEqual(10);
  });

  it("redistributes raw materials and key manufactures across markets via redistributeCommoditySurpluses", () => {
    const emptyRural = [{}, {}, {}, {}];
    Trade.collectRuralProduction(emptyRural);
    Trade.initializeMarketPrices();
    Trade.measureRoutes();

    const m1 = pack.markets[0];
    const m2 = pack.markets[1];
    m1.goods[2] = { stock: 300, price: 3 };
    m2.goods[2] = { stock: 0, price: 16 };
    m2.liquidity = 1000;
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    Trade["days"][2].depth[2] = 60;
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    Trade["days"][2].liquidity = 1000;

    Trade.redistributeCommoditySurpluses();
    expect(m2.goods[2].stock).toBeGreaterThan(0);
    expect(m1.goods[2].stock).toBeLessThan(300);

    // Embargo blocks non-food wholesale arbitrage cleanly
    pack.states[2].economy.tariffs = [{ states: [1], goods: "all", rate: "embargo" }];
    m1.goods[3] = { stock: 200, price: 8 };
    m2.goods[3] = { stock: 0, price: 35 };
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    Trade["days"][2].depth[3] = 50;
    Trade.redistributeCommoditySurpluses();
    expect(m2.goods[3].stock).toBe(0);
  });

  it("compounds burg workingCapital from net surplus and smoothly scales workers above MAX_WORKERS", () => {
    expect(Production.getWorkers({ population: 5000 } as Burg)).toBeGreaterThan(MAX_WORKERS);

    const burg = pack.burgs[1];
    delete burg.workingCapital;
    Production.produce();
    expect(burg.workingCapital).toBeDefined();
    expect(burg.workingCapital!).toBeGreaterThan(0);
  });

  it("reconciles Taxes.collect() with institution upkeep, wartime army payroll, and single-counted seigniorage", () => {
    Production.regenerate();
    const s1 = pack.states[1];
    s1.economy.mintingRate = 0.2;
    Taxes.collect();

    const peacePayroll = s1.economy.armyPayroll || 0;
    const instSpent = s1.economy.institutionSpent || 0;
    const seig = s1.economy.seigniorage || 0;
    expect(peacePayroll).toBeGreaterThan(0);
    expect(instSpent).toBeGreaterThan(0);
    expect(seig).toBeGreaterThan(0);

    const spentSum = Object.values(s1.economy.spent).reduce((a, b) => a + b, 0);
    const expectedTreasury =
      s1.economy.collected +
      seig -
      s1.economy.pocketed -
      spentSum -
      (s1.economy.subsidySpent || 0) -
      (s1.economy.welfareSpent || 0) -
      instSpent -
      peacePayroll;
    expect(s1.economy.treasury).toBeCloseTo(expectedTreasury, 1);

    // StateOrders does not double-count seigniorage in collected
    StateOrders.start();
    StateOrders.place(true);
    StateOrders.end();
    const stateOrdersCollected = s1.economy.collected;
    Taxes.collect();
    expect(s1.economy.collected).toBeCloseTo(stateOrdersCollected, 0);

    // Wartime surge raises army payroll by +40%
    s1.diplomacy![2] = "Enemy";
    Taxes.collect();
    expect(s1.economy.armyPayroll).toBeCloseTo(peacePayroll * 1.4, 1);

    // Peacetime States.defineExpenses normalizes extremes while high war alert stays uncapped
    s1.alert = 0.5;
    s1.burgs = 10;
    s1.rural = 50;
    s1.urban = 50;
    const exp = States.defineExpenses(s1);
    expect(exp.court + exp.administration + exp.infrastructure + exp.military).toBeLessThanOrEqual(95);
    s1.alert = 100;
    expect(States.defineExpenses(s1).military).toBe(100);
  });

  it("scales monthly simulation reserves by 30d/360d, drives rural->urban migration, and guards locked states from AI fiscal edits", () => {
    expect(DAYS_PER_MONTH).toBe(30);
    expect(ANNUAL_GDP_DAYS).toBe(360);

    Production.regenerate();
    const s1 = pack.states[1];
    s1.economy.treasuryReserve = 100;
    s1.economy.debt = 0;
    const expectedFlow = (s1.economy.treasury || 0) * DAYS_PER_MONTH;

    EconomySimulation.simulateMonth({ rollShocks: false });
    // After step runs, reserve moved cleanly by ~30x daily flow (allowing for single-step market/price evolution)
    expect(Math.abs((s1.economy.treasuryReserve ?? 0) - 100)).toBeGreaterThanOrEqual(
      Math.min(5, Math.abs(expectedFlow) * 0.25)
    );
    expect(s1.economy.lastUrbanizationNet).toBeDefined();

    // Locked state keeps taxes/budget untouched even under high debt
    const s2 = pack.states[2];
    const s2AnnualGdp = Math.max(10, (Accounts.ofState(2)?.product || 5) * ANNUAL_GDP_DAYS);
    s2.lock = true;
    s2.economy.salesTax = 0.1;
    s2.economy.subsidies = { rural: 10, craft: 10, trade: 10 };
    s2.economy.debt = s2AnnualGdp * 1.5;
    s2.economy.treasuryReserve = 0;
    EconomySimulation.simulateMonth({ rollShocks: false });
    expect(s2.economy.salesTax).toBe(0.1);
    expect(s2.economy.subsidies?.rural).toBe(10);

    // Unlocked indebted state gets AI fiscal tightening
    s2.lock = false;
    EconomySimulation.simulateMonth({ rollShocks: false });
    expect(s2.economy.salesTax).toBeGreaterThan(0.1);
    expect(s2.economy.subsidies?.rural).toBeLessThan(10);
  });

  it("keeps Craft GDP and artisan income non-negative under market glut, tight liquidity, and Trade.keep self-consumption", () => {
    Production.regenerate();
    const burg1 = pack.burgs[1];
    const tools = Goods.get(3)!;

    const initialAcct = Accounts.ofState(1)!;
    expect(burg1.product ?? 0).toBeGreaterThan(0);
    expect(initialAcct.manufacturing).toBeGreaterThan(0);
    expect(SocialStrata.summarizeState(1, initialAcct).strata.artisans.income).toBeGreaterThan(0);

    // Direct Trade check: saturated market + tight liquidity leaves zero sellable room and no outlet
    Trade.collectRuralProduction([{ 2: 200 }, { 1: 200 }, { 1: 200 }, {}]);
    Trade.initializeMarketPrices();
    Trade.measureRoutes();
    for (const m of pack.markets) {
      m.goods[tools.i] = { price: tools.value, stock: 500 };
    }
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const tradeDays = Trade["days"];
    if (tradeDays?.[1]) tradeDays[1].liquidity = 1;
    if (tradeDays?.[2]) tradeDays[2].liquidity = 1;

    expect(Trade.getSellableRoom(burg1, pack.markets[0], tools)).toBe(0);
    expect(Trade.getOutlet(burg1, tools, Trade.getTradeTerms())).toBeNull();
    Trade.endRun();

    // Live production pass carrying a deep Tools glut skips Tools crafting instead of plunging Craft GDP negative
    const glutCarryOver = new Map([
      [1, { [tools.i]: { stock: 1000, price: tools.value } }],
      [2, { [tools.i]: { stock: 1000, price: tools.value } }]
    ]);
    Production.produce({ carryOver: glutCarryOver });

    const glutAcct = Accounts.ofState(1)!;
    expect(burg1.production?.find(([id]) => id === tools.i)?.[1] ?? 0).toBe(0);
    expect(burg1.product ?? 0).toBeGreaterThanOrEqual(0);
    expect(glutAcct.manufacturing).toBeGreaterThanOrEqual(0);
    expect(SocialStrata.summarizeState(1, glutAcct).strata.artisans.income).toBeGreaterThanOrEqual(0);
  });
});
