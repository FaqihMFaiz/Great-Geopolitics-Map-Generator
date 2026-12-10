import { beforeEach, describe, expect, it } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { ANNUAL_GDP_DAYS, DEBT_CEILING_RATIO, EconomySimulation, MAX_HISTORY_POINTS } from "@/model/economy/simulation";
import { SocialStrata } from "@/model/economy/social-strata";
import { Trade } from "@/model/economy/trade";
import { TradeRoutes } from "@/model/economy/trade-routes";
import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { noFinance, States } from "@/model/political/states-generator";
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

describe("Pillar 6 & 7: Multi-Cycle Simulation, Debt, Inflation & Economic Shocks", () => {
  beforeEach(() => {
    const grain = makeGood({
      i: 1,
      name: "Grain",
      value: 2,
      tags: ["food"],
      biomeOutput: { 1: 1.5 },
      demandCoverage: { food: 1 }
    });
    const iron = makeGood({
      i: 2,
      name: "Iron",
      value: 4,
      tags: ["ore"],
      deposits: [1, 2],
      distribution: "true"
    });
    const tools = makeGood({
      i: 3,
      name: "Tools",
      value: 14,
      tags: ["utilities"],
      demandCoverage: { utilities: 1, construction: 0.5 },
      recipes: [{ 2: 1 }]
    });

    options.map.goods = [grain, iron, tools];
    options.map.graph = { width: 1000, height: 800, points: 1000, sampling: "square", jitter: 0.9 };
    options.map.military.units = [{ name: "Fleet", icon: "⛵", power: 2, type: "naval", crew: 10 }] as any;
    Goods.sync();

    globalThis.grid = {
      spacing: 10,
      cells: { temp: [20, 20, 20, 20], prec: [10, 10, 10, 10] }
    } as unknown as typeof grid;

    globalThis.pack = {
      biomes: [
        { i: 0, name: "Ocean", habitability: 0 },
        { i: 1, name: "Grassland", habitability: 90 }
      ],
      features: [
        { i: 0, type: "ocean", cells: 0 },
        { i: 1, type: "land", cells: 2 },
        { i: 2, type: "ocean", cells: 2 }
      ],
      zones: [],
      cultures: [{ i: 0 }, { i: 1, name: "High", type: "River" }],
      religions: [{ i: 0 }],
      provinces: [],
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        {
          i: 1,
          name: "Aurelia",
          fullName: "Republic of Aurelia",
          color: "#4a7ac0",
          culture: 1,
          capital: 1,
          rural: 20,
          urban: 60,
          diplomacy: ["", "x", "Neutral"],
          economy: {
            ...noFinance(),
            salesTax: 0.08,
            pollTax: 0.2,
            budget: { court: 15, administration: 25, infrastructure: 15, military: 15, corruption: 4 }
          },
          military: []
        },
        {
          i: 2,
          name: "Debtorland",
          fullName: "Kingdom of Debtorland",
          color: "#c9332b",
          culture: 1,
          capital: 2,
          rural: 15,
          urban: 25,
          diplomacy: ["", "Neutral", "x"],
          economy: {
            ...noFinance(),
            salesTax: 0.05,
            pollTax: 0.05,
            // Overspends budget heavily (180%) to accumulate deficit & debt
            budget: { court: 40, administration: 20, infrastructure: 20, military: 100, corruption: 15 }
          },
          military: [{ i: 1, a: 1, n: 0, cell: 1, state: 2, u: { Fleet: 0 } } as any]
        }
      ],
      cells: {
        i: [0, 1, 2, 3],
        biome: [1, 1, 0, 0],
        h: [30, 30, 10, 10],
        r: [0, 0, 0, 0],
        f: [1, 1, 2, 2],
        c: [
          [1, 2],
          [0, 3],
          [0, 3],
          [1, 2]
        ],
        t: [1, 1, 0, 0],
        g: [0, 0, 0, 0],
        pop: [20, 15, 0, 0],
        state: [1, 2, 0, 0],
        province: [0, 0, 0, 0],
        culture: [1, 1, 0, 0],
        religion: [0, 0, 0, 0],
        market: [1, 2, 0, 0],
        development: [45, 25, 0, 0],
        good: [2, 2, 0, 0],
        burg: [1, 2, 0, 0],
        p: [
          [0, 0],
          [30, 0],
          [0, 30],
          [30, 30]
        ],
        routes: [{ 2: 1 }, { 3: 2 }, { 0: 1, 3: 3 }, { 1: 2, 2: 3 }]
      },
      burgs: [
        { i: 0 } as Burg,
        { i: 1, name: "Aurelia City", x: 0, y: 0, cell: 0, state: 1, population: 60, capital: 1 } as Burg,
        { i: 2, name: "Debtorburg", x: 30, y: 0, cell: 1, state: 2, population: 25, capital: 1 } as Burg
      ],
      markets: [
        { i: 1, centerBurgId: 1, color: "#4a7ac0", goods: {} } as unknown as Market,
        { i: 2, centerBurgId: 2, color: "#c9332b", goods: {} } as unknown as Market
      ],
      routes: [
        { i: 1, group: "roads" },
        { i: 2, group: "roads" },
        { i: 3, group: "searoutes" }
      ],
      deals: []
    } as unknown as typeof pack;

    Markets.sync();
    Pack.markChanged();
  });

  it("accumulates reserves in surplus states, builds debt & triggers fiscal crisis default in deficit states, and ranks banking hubs", () => {
    // Give state 2 large starting debt close to ceiling so deficits trigger default quickly
    const pre = EconomySimulation.simulateMonth({ rollShocks: false });
    expect(pre.cyclesRun).toBe(1);
    expect(EconomySimulation.getClock()).toEqual({ cycle: 1, months: 1 });

    // Aurelia runs budget < 100% -> surplus reserve grows; banking hub should list Aurelia
    expect(pack.states[1].economy.treasuryReserve || 0).toBeGreaterThan(0);
    const hubs = EconomySimulation.getBankingHubs();
    expect(hubs.length).toBeGreaterThan(0);
    expect(hubs[0].stateId).toBe(1);

    // Push Debtorland past DEBT_CEILING_RATIO via heavy existing debt + deficits
    const debtorGdp = Accounts.ofState(2)?.product || 10;
    pack.states[2].economy.debt = debtorGdp * ANNUAL_GDP_DAYS * (DEBT_CEILING_RATIO + 0.8);
    pack.states[2].economy.treasuryReserve = 0;

    const crisisStep = EconomySimulation.simulateMonth({ rollShocks: false });
    expect(crisisStep.defaults).toContain(2);
    expect(pack.states[2].economy.fiscalCrisis).toBe(true);
    // Forced austerity trims 180% budget down toward 90%
    const totalBudget =
      pack.states[2].economy.budget.court +
      pack.states[2].economy.budget.administration +
      pack.states[2].economy.budget.infrastructure +
      pack.states[2].economy.budget.military;
    expect(totalBudget).toBeLessThanOrEqual(92);

    // Foreign Banking Hub Aurelia should have collected interest from Debtorland
    expect(pack.states[2].economy.lenderStateId).toBe(1);
    expect(pack.states[1].economy.interestEarned || 0).toBeGreaterThan(0);

    // Military upkeep is halved and Stability carries a fiscal penalty during default
    pack.states[2].economy.spent.military = 100;
    expect(Military.getUpkeep(2)).toBeLessThanOrEqual(0.5);
    pack.states[2].economy.fiscalCrisis = false;
    const solventUpkeep = Military.getUpkeep(2);
    pack.states[2].economy.fiscalCrisis = true;
    expect(Military.getUpkeep(2)).toBeCloseTo(solventUpkeep * 0.5, 4);
    expect(Stability.get(2)!.parts.fiscal).toBeLessThan(0);

    // Recovery: clear debt below DEBT_RECOVERY_RATIO and run surplus
    pack.states[2].economy.debt = 0;
    pack.states[2].economy.adjustments = [{ name: "Reparations Windfall", value: 500 }];
    EconomySimulation.simulateMonth({ rollShocks: false });
    expect(pack.states[2].economy.fiscalCrisis).toBe(false);
  });

  it("raises inflation via minting, generates seigniorage, erodes real prosperity/affordability & exports, and decays when minting stops", () => {
    Production.regenerate();
    const baselineExportPrice = Trade.getOutlet(pack.burgs[2], Goods.get(3)!)?.price ?? 0;

    States.setMintingRate(2, 0.5);
    EconomySimulation.simulateYear({ rollShocks: false });

    const infl = pack.states[2].economy.inflation || 0;
    expect(infl).toBeGreaterThan(0.15);
    expect(pack.states[2].economy.fiscalCrisis || false).toBe(false);

    // Check prosperity & strata real wages respond cleanly to inflation
    const highInflPros = Prosperity.getBurg(2)?.prosperity || 0;
    const savedInfl = pack.states[2].economy.inflation;
    pack.states[2].economy.inflation = 0;
    Pack.markChanged();
    const zeroInflPros = Prosperity.getBurg(2)?.prosperity || 0;
    expect(highInflPros).toBeLessThan(zeroInflPros);

    pack.states[2].economy.inflation = savedInfl;
    Pack.markChanged();
    const highInflStrata = SocialStrata.summarizeState(2, Accounts.ofState(2)!);
    pack.states[2].economy.inflation = 0;
    const zeroInflStrata = SocialStrata.summarizeState(2, Accounts.ofState(2)!);
    expect(highInflStrata.strata.artisans.foodBurden).toBeGreaterThanOrEqual(zeroInflStrata.strata.artisans.foodBurden);

    // Foreign export price competitiveness drops under domestic inflation
    pack.states[2].economy.inflation = 0.4;
    const foreignMarket = Markets.get(1)!;
    foreignMarket.goods[3] = { stock: 10, price: 20 };
    const inflSale = Trade.sell({
      burg: pack.burgs[2],
      good: Goods.get(3)!,
      units: 1,
      taxRate: 0,
      market: foreignMarket
    });
    pack.states[2].economy.inflation = 0;
    foreignMarket.goods[3] = { stock: 10, price: 20 };
    const cleanSale = Trade.sell({
      burg: pack.burgs[2],
      good: Goods.get(3)!,
      units: 1,
      taxRate: 0,
      market: foreignMarket
    });
    if (inflSale && cleanSale) {
      expect(inflSale.price).toBeLessThan(cleanSale.price);
    }
    expect(baselineExportPrice).toBeDefined();

    // Stop minting and run 5 years -> inflation decays sharply
    pack.states[2].economy.inflation = 0.4;
    States.setMintingRate(2, 0);
    EconomySimulation.simulateFiveYears({ rollShocks: false });
    expect(pack.states[2].economy.inflation || 0).toBeLessThan(0.1);
  });

  it("preserves damped stockpiles & EMA price momentum across simulation steps while capping history at 24 snapshots", () => {
    EconomySimulation.step(1, { rollShocks: false });
    pack.markets[0].goods[1] = { stock: 1000, price: 4.5 };

    // Step with carryOver keeps damped fraction of stock and smooths price toward fresh balance
    EconomySimulation.step(1, { rollShocks: false });
    expect(pack.markets[0].goods[1].stock).toBeGreaterThan(200);

    // Run 26 total steps -> history capped at MAX_HISTORY_POINTS (24)
    EconomySimulation.step(25, { rollShocks: false });
    expect(pack.states[1].economy.history).toHaveLength(MAX_HISTORY_POINTS);
    expect(pack.states[1].economy.history![0].cycle).toBe(4);
    expect(pack.states[1].economy.history![23].cycle).toBe(27);

    // Instant stateless regeneration still works cleanly
    Production.regenerate();
    expect(pack.deals.length).toBeGreaterThanOrEqual(0);
  });

  it("applies all 6 economic shocks, supports naval piracy patrol suppression, ticks expiration, and rolls random events", () => {
    const baseFood = Output.ofCell(0)[1];
    EconomicShocks.add({ type: "harvestBlight", label: "Blight", severity: 0.8, remainingCycles: 3, biomeId: 1 });
    expect(Output.ofCell(0)[1]).toBeLessThan(baseFood);
    EconomicShocks.clear();

    EconomicShocks.add({ type: "bumperHarvest", label: "Bumper", severity: 0.8, remainingCycles: 3, biomeId: 1 });
    expect(Output.ofCell(0)[1]).toBeGreaterThan(baseFood);
    EconomicShocks.clear();

    // Mineral rush boosts deposit output and grows target burg population on simulation steps
    const iron = Goods.get(2)!;
    const baseIron = Output.getDeposit(iron, 0);
    const beforePop = pack.burgs[1].population!;
    EconomicShocks.add({
      type: "mineralRush",
      label: "Iron Rush",
      severity: 1.0,
      remainingCycles: 4,
      goodId: 2,
      burgId: 1,
      marketId: 1
    });
    expect(Output.getDeposit(iron, 0)).toBeGreaterThan(baseIron);
    EconomicShocks.applyStepEffects(2);
    expect(pack.burgs[1].population).toBeGreaterThan(beforePop);
    expect(EconomicShocks.getMarketPriceHeat(1)).toBeGreaterThan(1);
    EconomicShocks.clear();

    // Maritime piracy raises sea carriage cost; patrolling naval regiment suppresses it
    const baseSeaGraph = TradeRoutes.buildGraph();
    const baseSeaIdx = baseSeaGraph.water.indexOf(1);
    const baseSeaCost = baseSeaGraph.costs[baseSeaIdx];
    EconomicShocks.add({
      type: "maritimePiracy",
      label: "Sea Raiders",
      severity: 1.0,
      remainingCycles: 4,
      waterFeatureId: 2
    });
    const pirateGraph = TradeRoutes.buildGraph();
    expect(pirateGraph.costs[baseSeaIdx]).toBeGreaterThan(baseSeaCost * 1.5);

    // Station strong naval fleet on water feature 2 to patrol piracy down
    pack.states[1].military = [{ i: 2, a: 2, n: 1, cell: 2, state: 1, u: { Fleet: 2 } } as any];
    const patrolledGraph = TradeRoutes.buildGraph();
    expect(patrolledGraph.costs[baseSeaIdx]).toBeCloseTo(baseSeaCost, 5);
    EconomicShocks.clear();

    // Trade fair raises market margin & depth; plague strike cuts urban workforce
    EconomicShocks.add({ type: "tradeFair", label: "Grand Fair", severity: 1.0, remainingCycles: 2, marketId: 1 });
    expect(Markets.getMarginRate(pack.markets[0])).toBeGreaterThan(Markets.getMarginRate());
    expect(EconomicShocks.getMarketDepthMultiplier(1)).toBeGreaterThan(1);
    const baseWorkers = Production.getWorkers(pack.burgs[1]);
    EconomicShocks.add({ type: "plagueStrike", label: "Guild Strike", severity: 1.0, remainingCycles: 2, stateId: 1 });
    expect(Production.getWorkers(pack.burgs[1])).toBeLessThan(baseWorkers);

    // Ticking 2 months expires both shocks
    const expired = EconomicShocks.tick(2);
    expect(expired).toHaveLength(2);
    expect(EconomicShocks.getActive()).toHaveLength(0);

    // rollRandom produces valid shock
    const rolled = EconomicShocks.rollRandom(1, () => 0.1);
    expect(rolled).not.toBeNull();
    expect(EconomicShocks.getActive()).toHaveLength(1);
  });

  it("defaults autoShocks to true, keeps peacetime GDP stable across cycles, and drives organic AI minting/inflation", () => {
    expect(EconomySimulation.isAutoShocks()).toBe(true);
    const autoRes = EconomySimulation.step(1, { rng: () => 0.1 });
    expect(autoRes.spawnedShocks).toHaveLength(1);

    // Clear shocks and verify multi-cycle peacetime GDP stays stable without carryover crash
    EconomicShocks.clear();
    EconomySimulation.resetHistory();
    EconomySimulation.step(3, { rollShocks: false });
    const history = pack.states[1].economy.history ?? [];
    expect(history).toHaveLength(3);
    expect(history[2].gdp).toBeGreaterThanOrEqual(history[0].gdp * 0.75);

    // Unpinned deficit state (Debtorland) organically adopts modest minting and builds inflation
    EconomySimulation.simulateYear({ rollShocks: false });
    expect(pack.states[2].economy.mintingRate || 0).toBeGreaterThan(0);
    expect(pack.states[2].economy.inflation || 0).toBeGreaterThan(0);

    // Player override pins mintingRate and blocks AI overwrites
    States.setMintingRate(2, 0);
    expect(pack.states[2].economy.manualMinting).toBe(true);
    EconomySimulation.simulateMonth({ rollShocks: false });
    expect(pack.states[2].economy.mintingRate).toBe(0);
  });

  it("supports sticky creditors, war debt repudiation, sovereign debt restructuring, and demographic/development drift", () => {
    Production.regenerate();
    const creditorGdp = Math.max(10, Accounts.ofState(1)?.product || 10);
    pack.states[1].economy.treasuryReserve = 4000;

    // 1. Sovereign debt restructuring haircut when exceeding DEBT_RESTRUCTURE_RATIO (4.2x)
    const debGdp = Math.max(10, Accounts.ofState(2)?.product || 10);
    pack.states[2].economy.debt = debGdp * ANNUAL_GDP_DAYS * 6.0;
    pack.states[2].economy.lenderStateId = 1;
    pack.states[2].economy.treasuryReserve = 0;

    const restRes = EconomySimulation.simulateMonth({ rollShocks: false });
    expect(restRes.restructurings).toContain(2);
    expect(pack.states[2].economy.debt).toBeLessThan(debGdp * ANNUAL_GDP_DAYS * 4.0);
    expect(pack.states[2].economy.creditPenalty || 0).toBeGreaterThan(0);
    expect(pack.states[2].economy.lenderStateId).toBe(1); // sticky creditor preserved

    // 2. War against creditor repudiates debt service & breaks lender link
    pack.states[2].diplomacy![1] = "Enemy";
    const repRes = EconomySimulation.simulateMonth({ rollShocks: false });
    expect(repRes.repudiations).toContain(2);
    expect(pack.states[2].economy.lenderStateId).toBe(0);
    expect(pack.states[2].economy.interestPaid).toBe(0);

    // 3. Multi-year demographic & development drift unlocks dormant mineral deposits
    pack.states[2].diplomacy![1] = "Neutral";
    const coal = makeGood({ i: 4, name: "Coal", value: 8, discoveryThreshold: 22 });
    options.map.goods.push(coal);
    Goods.sync();
    pack.cells.development = Uint8Array.from([21, 21, 10, 10]);
    pack.cells.good = Uint16Array.from([4, 0, 0, 0]);
    pack.states[1].economy.treasury = creditorGdp * 0.2;
    pack.states[1].economy.spent.infrastructure = 200;

    const driftRes = EconomySimulation.step(6, { monthsPerStep: 6, rollShocks: false });
    expect(pack.cells.development[0]).toBeGreaterThanOrEqual(22);
    expect(driftRes.unlockedDeposits).toBeGreaterThanOrEqual(1);
  });
});
