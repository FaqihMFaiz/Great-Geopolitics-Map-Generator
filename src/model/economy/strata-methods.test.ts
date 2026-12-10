import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCTION_METHOD_TIERS } from "@/data/development";
import { Accounts } from "@/model/economy/accounts";
import { Chokepoints } from "@/model/economy/chokepoints";
import { blendStrataWantShares, SOCIAL_STRATA_IDS, STRATA_DEMAND_PROFILES } from "@/model/economy/demand";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production, ProductionModule } from "@/model/economy/production-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { computeWeightedGini, SocialStrata } from "@/model/economy/social-strata";
import { Trade } from "@/model/economy/trade";
import { TradeRoutes } from "@/model/economy/trade-routes";
import { TradeTraffic } from "@/model/economy/trade-traffic";
import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { Military, UPKEEP_COST } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { noFinance } from "@/model/political/states-generator";
import type { Good, Market } from "@/types/economy";

const makeGood = (overrides: Partial<Good> & { i: number; name: string }): Good => ({
  value: 5,
  carriage: 0.5,
  tags: [],
  unit: "unit",
  icon: "goods-unknown",
  color: "#aaaaaa",
  ...overrides
});

describe("Social strata & weighted demand", () => {
  it("defines distinct demand profiles for all 4 strata and shifts wants with class mix", () => {
    for (const id of SOCIAL_STRATA_IDS) {
      expect(STRATA_DEMAND_PROFILES[id]).toBeDefined();
    }

    const peasantHeavy = blendStrataWantShares({ peasants: 100, elites: 0 });
    const eliteHeavy = blendStrataWantShares({ peasants: 0, elites: 100 });
    expect(peasantHeavy.food).toBeGreaterThan(eliteHeavy.food);
    expect(peasantHeavy.utilities).toBeGreaterThan(eliteHeavy.utilities);
    expect(eliteHeavy.luxury).toBeGreaterThan(peasantHeavy.luxury);
    expect(eliteHeavy.military).toBeGreaterThan(peasantHeavy.military);
  });

  it("computes analytical weighted Gini accurately for equal vs polarized wages", () => {
    const equal = computeWeightedGini([
      { people: 80, wage: 10 },
      { people: 20, wage: 10 }
    ]);
    const polarized = computeWeightedGini([
      { people: 90, wage: 1 },
      { people: 10, wage: 50 }
    ]);

    expect(equal).toBeCloseTo(0, 4);
    expect(polarized).toBeGreaterThan(0.5);
  });

  it("summarizes 4-class incomes, liquidity, and staple affordability under price and poll-tax stress", () => {
    const foodGood = makeGood({
      i: 1,
      name: "Grain",
      value: 2,
      tags: ["grain"],
      demandCoverage: { food: 1 }
    });
    options.map.goods = [foodGood];
    Goods.sync();

    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      burgs: [{ i: 0 }, { i: 1, cell: 0, state: 1, population: 20 } as Burg],
      cells: {
        i: [0],
        state: [1],
        burg: [1],
        market: [1],
        biome: [0],
        culture: [1],
        religion: [0],
        h: [30],
        r: [0],
        pop: [80],
        development: [25],
        good: [0],
        c: [[]],
        f: [1]
      },
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#fff",
          goods: { 1: { stock: 100, price: 2 } }
        } as unknown as Market
      ],
      states: [
        { i: 0, economy: noFinance() },
        {
          i: 1,
          culture: 1,
          economy: { ...noFinance(), landTax: 0.05, pollTax: 0, pocketed: 5 }
        }
      ],
      deals: [],
      cultures: [{ i: 0 }, { i: 1, type: "River" }],
      religions: [{ i: 0 }],
      zones: []
    } as unknown as typeof pack;
    Markets.sync();

    const cheap = SocialStrata.summarizeState(1, {
      people: 100,
      urbanPeople: 20,
      rural: 200,
      manufacturing: 100,
      trade: 50,
      prosperity: 0.6,
      burgWealth: [10]
    });

    expect(cheap.strata.peasants.people).toBeGreaterThan(cheap.strata.elites.people);
    expect(cheap.bankingLiquidity).toBeGreaterThan(0);
    expect(cheap.stapleAffordability).toBeGreaterThan(0.5);

    // Spike market grain price and poll tax to squeeze lower-strata staple affordability
    pack.markets[0].goods[1].price = 20;
    pack.states[1].economy.pollTax = 5;
    const stressed = SocialStrata.summarizeState(1, {
      people: 100,
      urbanPeople: 20,
      rural: 200,
      manufacturing: 100,
      trade: 50,
      prosperity: 0.3,
      burgWealth: [10]
    });

    expect(stressed.stapleAffordability).toBeLessThan(cheap.stapleAffordability);
    expect(stressed.strata.peasants.foodBurden).toBeGreaterThan(cheap.strata.peasants.foodBurden);

    const burgWeights = SocialStrata.getBurgWeights(100, 40);
    expect(burgWeights.artisans).toBeGreaterThan(burgWeights.elites);
    expect(burgWeights.merchants).toBeGreaterThan(0);
  });

  it("keeps high staple affordability in food-surplus agrarian states and reflects rural poll tax & sales tax squeeze", () => {
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 1.5,
      tags: ["grain"],
      demandCoverage: { food: 0.4 }
    });
    options.map.goods = [grain];
    Goods.sync();

    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      burgs: [{ i: 0 }, { i: 1, cell: 0, state: 1, population: 1500 } as Burg],
      cells: { i: [0], state: [1], burg: [1], market: [1], biome: [0], culture: [1], religion: [0], f: [1] },
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#fff",
          feePaid: 0,
          goods: { 1: { stock: 3000, price: 0.63 } },
          rural: { pollTax: [[1, 520, 520]] }
        } as unknown as Market
      ],
      states: [
        { i: 0, economy: noFinance() },
        {
          i: 1,
          culture: 1,
          economy: { ...noFinance(), landTax: 0.08, salesTax: 0.01, pollTax: 0.02, pocketed: 300 }
        }
      ],
      deals: [[1, 1, 1, 0, 10, 1]],
      cultures: [{ i: 0 }, { i: 1, type: "River" }],
      religions: [{ i: 0 }],
      zones: []
    } as unknown as typeof pack;
    Markets.sync();

    const bolidamesLike = SocialStrata.summarizeState(1, {
      people: 26200,
      urbanPeople: 1500,
      rural: 5500,
      manufacturing: 4700,
      trade: 1100,
      prosperity: 0.45,
      burgWealth: [3.1]
    });

    expect(bolidamesLike.stapleAffordability).toBeGreaterThanOrEqual(0.7);
    expect(bolidamesLike.strata.peasants.foodBurden).toBeLessThan(1);

    // Apply heavy rural poll tax (~40% of rural cash) + 9% sales tax
    pack.markets[0].rural = { pollTax: [[1, 2200, 2200]] } as Market["rural"];
    pack.states[1].economy.salesTax = 0.09;
    pack.states[1].economy.pollTax = 0.08;

    const heavilyTaxed = SocialStrata.summarizeState(1, {
      people: 26200,
      urbanPeople: 1500,
      rural: 5500,
      manufacturing: 4700,
      trade: 1100,
      prosperity: 0.45,
      burgWealth: [3.1]
    });

    expect(heavilyTaxed.strata.peasants.income).toBeLessThan(bolidamesLike.strata.peasants.income);
    expect(heavilyTaxed.strata.peasants.foodBurden).toBeGreaterThan(bolidamesLike.strata.peasants.foodBurden);
    expect(heavilyTaxed.stapleAffordability).toBeLessThan(bolidamesLike.stapleAffordability);
  });

  it("ignores unstocked food goods when pricing famine and averages across state markets", () => {
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 1.5,
      tags: ["grain"],
      demandCoverage: { food: 0.4 }
    });
    const dates = makeGood({
      i: 2,
      name: "Dates",
      value: 0.5,
      tags: ["food"],
      demandCoverage: { food: 1 }
    });
    options.map.goods = [grain, dates];
    Goods.sync();

    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      burgs: [
        { i: 0 },
        { i: 1, cell: 0, state: 1, population: 500 } as Burg,
        { i: 2, cell: 1, state: 1, population: 500 } as Burg
      ],
      cells: {
        i: [0, 1],
        state: [1, 1],
        burg: [1, 2],
        market: [1, 2],
        biome: [0, 0],
        culture: [1, 1],
        religion: [0, 0],
        f: [1, 1]
      },
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#fff",
          goods: { 1: { stock: 500, price: 0.6 } } // cheap Grain; Dates completely missing
        } as unknown as Market,
        {
          i: 2,
          centerBurgId: 2,
          color: "#eee",
          goods: { 1: { stock: 500, price: 0.6 } }
        } as unknown as Market
      ],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, culture: 1, economy: { ...noFinance(), landTax: 0.05, salesTax: 0.02 } }
      ],
      deals: [[1, 1, 1, 0, 10, 1]],
      cultures: [{ i: 0 }, { i: 1, type: "River" }],
      religions: [{ i: 0 }],
      zones: []
    } as unknown as typeof pack;
    Markets.sync();

    const bothCheap = SocialStrata.summarizeState(1, {
      people: 5000,
      urbanPeople: 1000,
      rural: 1200,
      manufacturing: 3000,
      trade: 400,
      prosperity: 0.5,
      burgWealth: [3]
    });

    // Spike market 2 into shortage while leaving cheap Dates unstocked (or 0 stock)
    pack.markets[1].goods = {
      1: { stock: 50, price: 2.2 },
      2: { stock: 0, price: 0.5 }
    };

    const oneFamineMarket = SocialStrata.summarizeState(1, {
      people: 5000,
      urbanPeople: 1000,
      rural: 1200,
      manufacturing: 3000,
      trade: 400,
      prosperity: 0.5,
      burgWealth: [3]
    });

    expect(oneFamineMarket.stapleAffordability).toBeGreaterThan(0);
    expect(oneFamineMarket.strata.artisans.foodBurden).toBeGreaterThan(bothCheap.strata.artisans.foodBurden);
    expect(oneFamineMarket.stapleAffordability).toBeLessThan(bothCheap.stapleAffordability);

    // Put both markets into shortage -> even worse than one shortage market
    pack.markets[0].goods[1].price = 2.2;
    const bothFamine = SocialStrata.summarizeState(1, {
      people: 5000,
      urbanPeople: 1000,
      rural: 1200,
      manufacturing: 3000,
      trade: 400,
      prosperity: 0.5,
      burgWealth: [3]
    });

    expect(bothFamine.stapleAffordability).toBeLessThan(oneFamineMarket.stapleAffordability);
    expect(bothFamine.strata.artisans.foodBurden).toBeGreaterThan(oneFamineMarket.strata.artisans.foodBurden);
  });
});

describe("Discovery thresholds, agrarian tiers & production methods", () => {
  beforeEach(() => {
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 2,
      tags: ["grain"],
      biomeOutput: { 0: 1 },
      demandCoverage: { food: 1 }
    });
    const iron = makeGood({
      i: 2,
      name: "Iron",
      value: 5,
      deposits: [1, 1],
      distribution: "true"
    });
    const coal = makeGood({
      i: 3,
      name: "Coal",
      value: 6,
      deposits: [1, 1],
      distribution: "true",
      discoveryThreshold: PRODUCTION_METHOD_TIERS.coalDiscovery
    });
    const cloth = makeGood({
      i: 4,
      name: "Cloth",
      value: 15,
      demandCoverage: { utilities: 0.6, comfort: 0.2 } as unknown as Good["demandCoverage"],
      recipes: [{ 1: 1 }],
      productionMethods: [
        {
          name: "Watermill Loom",
          minDevelopment: PRODUCTION_METHOD_TIERS.watermill,
          inputs: { 1: 1 },
          outputMult: 1.5,
          riverBonus: 1.4
        },
        {
          name: "Steam Factory",
          minDevelopment: PRODUCTION_METHOD_TIERS.mechanized,
          inputs: { 1: 1, 3: 1 },
          outputMult: 2.5
        }
      ]
    });

    options.map.goods = [grain, iron, coal, cloth];
    Goods.sync();

    globalThis.grid = { cells: { temp: [20, 20, 20] } } as unknown as typeof grid;
    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      features: [{ type: "land" }, { type: "land" }],
      zones: [],
      cultures: [{ i: 0 }, { i: 1, type: "River" }],
      religions: [{ i: 0 }],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, culture: 1, economy: noFinance() }
      ],
      cells: {
        i: [0, 1, 2],
        biome: [0, 0, 0],
        h: [30, 30, 30],
        r: [0, 12, 0],
        f: [1, 1, 1],
        c: [[1], [0, 2], [1]],
        t: [1, 1, 1],
        g: [0, 0, 0],
        pop: [5, 5, 5],
        state: [1, 1, 1],
        culture: [1, 1, 1],
        religion: [0, 0, 0],
        market: [1, 1, 1],
        development: [10, 40, 75],
        good: [3, 0, 3],
        burg: [0, 1, 2]
      },
      burgs: [
        { i: 0 } as Burg,
        { i: 1, cell: 1, state: 1, population: 40 } as Burg,
        { i: 2, cell: 2, state: 1, population: 40 } as Burg
      ],
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#fff",
          goods: {
            1: { stock: 500, price: 2 },
            2: { stock: 500, price: 5 },
            3: { stock: 500, price: 6 },
            4: { stock: 0, price: 15 }
          }
        } as unknown as Market
      ],
      deals: [],
      routes: []
    } as unknown as typeof pack;
    Markets.sync();
  });

  it("gates deposits by development discovery threshold and scales rural food tiers", () => {
    const coal = Goods.get(3)!;
    // Cell 0 has development 10 (< coalDiscovery 36) -> dormant
    expect(Output.getDeposit(coal, 0)).toBe(0);
    expect(Output.ofCell(0)[3]).toBeUndefined();

    // Cell 2 has development 75 (>= 36) -> active coal deposit
    expect(Output.getDeposit(coal, 2)).toBeGreaterThan(0);
    expect(Output.ofCell(2)[3]).toBeGreaterThan(0);

    // Agrarian food tier scaling: dev 10 (1.0x) < dev 40 (1.25x) < dev 75 (1.8x)
    const grainLow = Output.ofCell(0)[1];
    const grainMid = Output.ofCell(1)[1];
    const grainHigh = Output.ofCell(2)[1];
    expect(grainMid).toBeGreaterThan(grainLow);
    expect(grainHigh).toBeGreaterThan(grainMid);
  });

  it("preserves discoveryThreshold and productionMethods via Goods setters", () => {
    Goods.setDiscoveryThreshold(2, 42);
    Goods.setProduction(2, {
      productionMethods: [{ name: "Bessemer", minDevelopment: 50, inputs: { 3: 1 }, outputMult: 2 }]
    });
    expect(Goods.get(2)?.discoveryThreshold).toBe(42);
    expect(Goods.get(2)?.productionMethods?.[0]?.name).toBe("Bessemer");
  });

  afterEach(() => vi.restoreAllMocks());

  it("applies riverBonus and unlocks higher productionMethods by burg development", () => {
    vi.spyOn(TradeRoutes, "measure").mockReturnValue([new Float32Array(), Float32Array.from([Infinity, 0])]);
    Trade.measureRoutes();
    pack.cells.good[2] = 0; // isolate manufacturing from deposit mining prep
    const production = new ProductionModule();
    vi.spyOn(production, "getWorkers").mockImplementation(burg => burg.population || 0);

    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const index = production["buildProductionIndex"](options.map.goods);
    const cloth = Goods.get(4)!;

    // Burg 1 (cell 1: river=12, dev=40) gets Watermill Loom + riverBonus 1.4x
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const riverDay = production["createBurgDay"](index, pack.burgs[1], pack.markets[0]);
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const riverPlan = production["planGoodAction"](index, riverDay, cloth, 1, 1, 20);
    expect(riverPlan).not.toBeNull();
    expect(riverPlan!.action.methodName).toBe("Watermill Loom");

    // Non-river burg on dev 40 without Steam Factory unlocked
    pack.cells.development[2] = 40;
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const dryDay = production["createBurgDay"](index, pack.burgs[2], pack.markets[0]);
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const dryPlan = production["planGoodAction"](index, dryDay, cloth, 1, 1, 20);
    expect(dryPlan).not.toBeNull();
    expect(riverPlan!.action.outputMult).toBeGreaterThan(dryPlan!.action.outputMult ?? 1);
    expect(riverPlan!.normalizedGain).toBeGreaterThan(dryPlan!.normalizedGain);

    // Executing manufacture records active method on burg.methods and yields higher river output
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    production["executeManufacture"](
      index,
      riverDay,
      { action: riverPlan!.action, candidates: [], goalGoodId: cloth.i, runnerUp: 0 },
      1
    );
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    production["executeManufacture"](
      index,
      dryDay,
      { action: dryPlan!.action, candidates: [], goalGoodId: cloth.i, runnerUp: 0 },
      1
    );
    expect(riverDay.inventory[cloth.i]).toBeGreaterThan(dryDay.inventory[cloth.i]);

    // Dev 75 unlocks Steam Factory (outputMult 2.5x)
    pack.cells.development[2] = 75;
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const steamDay = production["createBurgDay"](index, pack.burgs[2], pack.markets[0]);
    // biome-ignore lint/complexity/useLiteralKeys: private test access
    const steamPlan = production["planGoodAction"](index, steamDay, cloth, 1, 1, 20);
    expect(steamPlan!.action.methodName).toBe("Steam Factory");

    // biome-ignore lint/complexity/useLiteralKeys: private test access
    production["executeManufacture"](
      index,
      steamDay,
      { action: steamPlan!.action, candidates: [], goalGoodId: cloth.i, runnerUp: 0 },
      1
    );
    expect(riverDay.methods[cloth.i]).toBe("Watermill Loom");
    expect(steamDay.methods[cloth.i]).toBe("Steam Factory");
  });
});

describe("Stability inequality & staple affordability integration", () => {
  beforeEach(() => {
    options.map.units.population.scale = 1000;
    options.map.units.population.urbanization.rate = 1;
    options.map.military.units = [{ name: "infantry", power: 1 }] as unknown as typeof options.map.military.units;
    globalThis.pack = {
      deals: [[1]],
      burgs: [{ i: 0 }],
      provinces: [],
      cells: { i: [0, 1], state: [1, 1], culture: [1, 1], religion: [0, 0], pop: [50, 50], burg: [0, 0], f: [1, 1] },
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        {
          i: 1,
          culture: 1,
          capital: 0,
          cells: 2,
          burgs: 0,
          rural: 100,
          urban: 0,
          military: [{ a: 0.5, u: { infantry: 0.5 } }],
          economy: { ...noFinance(), spent: { ...noFinance().spent, military: UPKEEP_COST } }
        }
      ]
    } as unknown as typeof pack;
    vi.spyOn(Prosperity, "getRuralCell").mockReturnValue({
      living: { prosperity: 0.25 }
    } as ReturnType<typeof Prosperity.getRuralCell>);
  });

  afterEach(() => vi.restoreAllMocks());

  it("penalizes high Gini inequality and staple food unaffordability while keeping missing strata at zero", () => {
    const spy = vi.spyOn(Accounts, "ofState");
    spy.mockReturnValue({ prosperity: 0.25, taxes: 0, product: 100 } as ReturnType<typeof Accounts.ofState>);
    const baseline = Stability.get(1)!;
    expect(baseline.parts.inequality).toBe(0);
    expect(baseline.parts.affordability).toBe(0);

    spy.mockReturnValue({
      prosperity: 0.25,
      taxes: 0,
      product: 100,
      strata: {
        gini: 0.75,
        eliteToPeasantRatio: 12,
        stapleAffordability: 0.25,
        bankingLiquidity: 50,
        strata: {} as NonNullable<ReturnType<typeof Accounts.ofState>>["strata"] extends infer S
          ? S extends { strata: infer R }
            ? R
            : never
          : never
      }
    } as ReturnType<typeof Accounts.ofState>);
    const unstable = Stability.get(1)!;
    expect(unstable.parts.inequality).toBeLessThan(0);
    expect(unstable.parts.affordability).toBeLessThan(0);
    expect(unstable.stability).toBeLessThan(baseline.stability);
  });
});

describe("Regeneration invalidation & military variation", () => {
  it("clears burg.methods and bumps Pack.revision on Production.clear()", () => {
    globalThis.pack = {
      deals: [],
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: {} }],
      burgs: [
        { i: 0 } as Burg,
        { i: 1, cell: 0, state: 1, x: 0, y: 0, methods: { 1: "Steam Factory" }, production: [[1, 2]] } as Burg
      ],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, economy: noFinance() }
      ],
      cells: { i: [0], h: [30], pop: [10], state: [1], prosperity: new Uint8Array(1) }
    } as unknown as typeof pack;

    const revBefore = Pack.revision;
    Production.clear();
    expect(pack.burgs[1].methods).toBeUndefined();
    expect(Pack.revision).toBeGreaterThan(revBefore);
  });

  it("keeps Military.regenerate() deterministic while Military.regenerate(true) varies armies", () => {
    options.map.units.population.scale = 1000;
    options.map.units.population.urbanization.rate = 1;
    options.map.military.units = [
      { name: "infantry", rural: 0.5, urban: 0.5, power: 1, type: "melee", separate: 0 }
    ] as unknown as typeof options.map.military.units;
    globalThis.pack = {
      deals: [],
      routes: [],
      provinces: [],
      burgs: [{ i: 0 } as Burg, { i: 1, cell: 0, state: 1, population: 20, culture: 1 } as Burg],
      states: [
        { i: 0, economy: noFinance() },
        {
          i: 1,
          name: "State 1",
          culture: 1,
          center: 0,
          type: "Generic",
          form: "Monarchy",
          expansionism: 1,
          area: 100,
          neighbors: [],
          diplomacy: [],
          economy: noFinance()
        }
      ],
      cells: {
        i: [0, 1],
        p: [
          [10, 10],
          [20, 20]
        ],
        h: [30, 30],
        f: [1, 1],
        c: [[1], [0]],
        biome: [0, 0],
        state: [1, 1],
        culture: [1, 1],
        religion: [0, 0],
        pop: [50, 50],
        burg: [1, 0],
        province: [0, 0],
        haven: [0, 0]
      }
    } as unknown as typeof pack;

    Military.regenerate();
    const det1 = pack.states[1].military!.map(r => r.a);
    Military.regenerate();
    const det2 = pack.states[1].military!.map(r => r.a);
    expect(det1).toEqual(det2);

    const results = Array.from({ length: 4 }, () => {
      Military.regenerate(true);
      return `${pack.states[1].alert}:${pack.states[1].military!.map(r => r.a).join(",")}`;
    });
    expect(new Set(results).size).toBeGreaterThan(1);
  });

  it("invalidates TradeTraffic and Chokepoints when Pack.revision changes", () => {
    const foodGood = makeGood({ i: 1, name: "Grain", value: 4 });
    options.map.goods = [foodGood];
    Goods.sync();
    globalThis.pack = {
      deals: [[1, 1, 1, 0, 10, 4, 0, 0, 0]],
      routes: [
        {
          i: 1,
          group: "roads",
          points: [
            [0, 0, 0],
            [10, 0, 1]
          ]
        }
      ],
      burgs: [{ i: 0 }, { i: 1, cell: 0, state: 1, x: 0, y: 0 } as Burg],
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: {} }],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, economy: { ...noFinance(), transitToll: 0.1 } }
      ],
      cells: {
        i: [0, 1],
        p: [
          [0, 0],
          [10, 0]
        ],
        h: [30, 30],
        f: [1, 1],
        c: [[1], [0]],
        burg: [1, 0],
        state: [1, 1],
        routes: [{ 1: 1 }, { 0: 1 }]
      }
    } as unknown as typeof pack;

    const linksBefore = TradeTraffic.getLinks().length;
    const cpBefore = Chokepoints.getAll().length;
    pack.deals = [];
    Pack.markChanged();
    expect(TradeTraffic.getLinks().length).toBeLessThanOrEqual(linksBefore);
    expect(Chokepoints.getAll().length).toBe(0);
    expect(cpBefore).toBeGreaterThanOrEqual(0);
  });

  it("normalizes burg strata shares, scales headcount, computes province strata, rural tiers, and backfills defaults", () => {
    // 1) SocialStrata.getBurgShares normalizes coin weights to sum to 1 (and falls back cleanly at 0)
    const shares = SocialStrata.getBurgShares(500, 120);
    expect(shares.artisans + shares.merchants + shares.elites).toBeCloseTo(1, 5);
    expect(shares.artisans).toBeGreaterThan(0);
    expect(shares.artisans).toBeLessThan(1);
    expect(SocialStrata.getBurgShares(0, 0)).toEqual({ peasants: 0, artisans: 0.68, merchants: 0.22, elites: 0.1 });

    // 2) Scaled headcounts, province strata, dormant deposits, and rural farming tiers
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 2,
      tags: ["food"],
      biomeOutput: { 0: 1 },
      demandCoverage: { food: 1 }
    });
    const tools = makeGood({ i: 2, name: "Tools", value: 8 });
    const coal = makeGood({
      i: 3,
      name: "Coal",
      value: 6,
      deposits: [1, 1],
      distribution: "true",
      discoveryThreshold: PRODUCTION_METHOD_TIERS.coalDiscovery
    });
    options.map.goods = [grain, tools, coal];
    options.map.units.population = { scale: 1000, urbanization: { rate: 0.5 } } as any;
    Goods.sync();

    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      provinces: [{ i: 0 }, { i: 1, state: 1, name: "Heartland", area: 100 }],
      burgs: [{ i: 0 }, { i: 1, cell: 0, state: 1, population: 20, product: 100 } as Burg],
      cells: {
        i: [0, 1, 2],
        state: [1, 1, 1],
        province: [1, 1, 1],
        burg: [1, 0, 0],
        market: [1, 1, 1],
        biome: [0, 0, 0],
        culture: [1, 1, 1],
        religion: [0, 0, 0],
        h: [30, 30, 30],
        r: [0, 0, 0],
        area: [100, 100, 100],
        pop: [10, 10, 10],
        development: [10, 30, 75],
        good: [3, 0, 3],
        c: [[1], [0, 2], [1]],
        f: [1, 1, 1]
      },
      markets: [{ i: 1, centerBurgId: 1, color: "#fff", goods: { 1: { stock: 10, price: 2 } } } as unknown as Market],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, culture: 1, economy: { ...noFinance(), pocketed: 4 } }
      ],
      deals: [[1, 1, 1, 0, 5, 2, 0, 0, 0]],
      cultures: [{ i: 0 }, { i: 1, type: "Generic" }],
      religions: [{ i: 0 }],
      zones: []
    } as unknown as typeof pack;
    Markets.sync();
    Pack.markChanged();

    // Rural farming tiers & Tools/Coal stock boost
    expect(Output.isDepositDormant(coal, 0)).toBe(true);
    expect(Output.isDepositDormant(coal, 2)).toBe(false);
    expect(Output.getRuralFarmingMethod(0)).toMatchObject({ name: "Subsistence Farming", multiplier: 1 });
    expect(Output.getRuralFarmingMethod(1)).toMatchObject({ name: "Iron Tools Farming", multiplier: 1.35 });
    expect(Output.getRuralFarmingMethod(2)).toMatchObject({ name: "Mechanized Farming", multiplier: 2.2 });

    pack.markets[0].goods[2] = { stock: 10, price: 8 };
    expect(Output.getRuralFarmingMethod(1).multiplier).toBe(1.6);
    expect(Output.getRuralFarmingMethod(2).multiplier).toBe(2.8);

    // Headcount scaling on StateAccounts and ProvinceAccounts
    const stateStrata = Accounts.ofState(1)!.strata!;
    expect(stateStrata.strata.peasants.headcount).toBe(29400);
    expect(SocialStrata.getStratumHeadcount("artisans", stateStrata.strata.artisans)).toBe(7200);
    const provStrata = Accounts.ofProvince(1)?.strata;
    expect(provStrata).toBeDefined();
    expect(provStrata!.strata.peasants.headcount).toBe(29400);

    // Goods.backfillDefaults restores stock methods/discovery thresholds while preserving custom & edited goods
    Goods.restoreDefaults();
    const coalDef = options.map.goods.find(g => g.name === "Coal")!;
    const clothDef = options.map.goods.find(g => g.name === "Cloth")!;
    delete coalDef.discoveryThreshold;
    delete clothDef.productionMethods;
    const armsDef = options.map.goods.find(g => g.name === "Arms")!;
    armsDef.productionMethods = [
      { name: "Custom Forge", minDevelopment: 10, inputs: { [coalDef.i]: 1 }, outputMult: 1.5 }
    ];
    const customGood = makeGood({ i: 99, name: "Starstone" });
    options.map.goods.push(customGood);
    Goods.sync();

    expect(Goods.backfillDefaults()).toBe(true);
    expect(Goods.get(coalDef.i)?.discoveryThreshold).toBe(PRODUCTION_METHOD_TIERS.coalDiscovery);
    expect(Goods.get(clothDef.i)?.productionMethods?.length).toBeGreaterThan(1);
    expect(Goods.get(armsDef.i)?.productionMethods?.[0]?.name).toBe("Custom Forge");
    expect(Goods.get(99)?.discoveryThreshold).toBeUndefined();
  });

  it("scopes summarizeProvince staple costs to the province's own markets and tracks empty-market vs normal-market affordability", () => {
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 1.5,
      tags: ["food"],
      demandCoverage: { food: 0.75 }
    });
    options.map.goods = [grain];
    Goods.sync();

    globalThis.pack = {
      biomes: [{ i: 0, habitability: 50 }],
      burgs: [
        { i: 0 },
        { i: 1, cell: 0, state: 1, population: 100 } as Burg,
        { i: 2, cell: 1, state: 1, population: 100 } as Burg
      ],
      cells: {
        i: [0, 1],
        state: [1, 1],
        province: [1, 2],
        burg: [1, 2],
        market: [1, 2],
        biome: [0, 0],
        culture: [1, 1],
        religion: [0, 0],
        pop: [900, 900],
        f: [1, 1]
      },
      provinces: [{ i: 0 }, { i: 1, state: 1, burg: 1 }, { i: 2, state: 1, burg: 2 }],
      markets: [
        { i: 1, centerBurgId: 1, color: "#fff", goods: { 1: { stock: 500, price: 1.4 } } } as unknown as Market,
        { i: 2, centerBurgId: 2, color: "#eee", goods: { 1: { stock: 0, price: 7.5 } } } as unknown as Market
      ],
      states: [
        { i: 0, economy: noFinance() },
        { i: 1, culture: 1, economy: { ...noFinance(), landTax: 0.04, salesTax: 0.05, pollTax: 0.02 } }
      ],
      deals: [[1, 1, 1, 0, 10, 1.4]],
      cultures: [{ i: 0 }, { i: 1, type: "Generic" }],
      religions: [{ i: 0 }],
      zones: []
    } as unknown as typeof pack;
    Markets.sync();

    const input = {
      people: 1000,
      urbanPeople: 100,
      rural: 250,
      manufacturing: 150,
      trade: 30,
      prosperity: 0.5,
      burgWealth: [1.5]
    };

    const breadbasket = SocialStrata.summarizeProvince(1, input, 0, 0, 1);
    const starving = SocialStrata.summarizeProvince(1, input, 0, 0, 2);

    expect(breadbasket.stapleAffordability).toBeGreaterThanOrEqual(0.7);
    expect(starving.stapleAffordability).toBeLessThan(0.7);
    expect(breadbasket.stapleAffordability).toBeGreaterThan(starving.stapleAffordability);
  });
});
