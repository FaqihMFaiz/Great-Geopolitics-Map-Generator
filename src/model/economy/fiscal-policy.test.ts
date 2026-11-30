import { beforeEach, describe, expect, it } from "vitest";
import { ECONOMIC_DOCTRINES, MAX_EXPORT_DUTY, MAX_LAND_TAX, MAX_SUBSIDY_SHARE } from "@/data/economic-doctrines";
import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Taxes } from "@/model/economy/taxes";
import { IMPORT_CARRIAGE_FACTOR, Trade } from "@/model/economy/trade";
import { noFinance, States } from "@/model/political/states-generator";

describe("economic doctrines and expanded fiscal policy", () => {
  beforeEach(() => {
    globalThis.window = globalThis.window || ({} as any);
    globalThis.grid = { spacing: 10, cells: { i: [0, 1] } } as any;
    globalThis.options = {
      map: {
        seed: "fiscal-test",
        graph: { width: 1000, height: 800 },
        goods: [
          {
            i: 1,
            name: "Grain",
            tags: [],
            value: 10,
            carriage: 1,
            unit: "t",
            icon: "",
            color: "#d9b",
            biomeOutput: { 1: 1 },
            demandCoverage: { food: 1 }
          },
          {
            i: 2,
            name: "Cloth",
            tags: [],
            value: 20,
            carriage: 1,
            unit: "yd",
            icon: "",
            color: "#69c",
            recipes: [{ 1: 1 }],
            demandCoverage: { utilities: 1 }
          }
        ],
        units: { population: { scale: 1, urbanization: { rate: 1 } }, distance: { scale: 1 } },
        development: { base: 50, era: 1 }
      }
    } as any;
    Goods.sync();

    globalThis.pack = {
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        { i: 1, name: "Kingdom of A", form: "Monarchy", formName: "Kingdom", type: "Generic", economy: noFinance() },
        { i: 2, name: "Republic of B", form: "Republic", formName: "Republic", type: "Naval", economy: noFinance() }
      ],
      provinces: [],
      burgs: [
        { i: 0 },
        { i: 1, name: "Alpha", state: 1, cell: 0, x: 100, y: 100, population: 10, capital: 1, plaza: 1 },
        { i: 2, name: "Beta", state: 2, cell: 1, x: 300, y: 100, population: 10, capital: 1, plaza: 1 }
      ],
      cells: {
        i: [0, 1],
        h: [30, 30],
        c: [[1], [0]],
        f: [1, 1],
        biome: [1, 1],
        culture: [0, 0],
        religion: [0, 0],
        state: [1, 2],
        province: [0, 0],
        burg: [1, 2],
        good: [0, 0],
        pop: [10, 10],
        development: [50, 50],
        market: [1, 2],
        p: [
          [100, 100],
          [300, 100]
        ],
        routes: [{ 1: 1 }, { 0: 1 }]
      },
      markets: [
        { i: 1, centerBurgId: 1, color: "#f00", goods: {} },
        { i: 2, centerBurgId: 2, color: "#00f", goods: {} }
      ],
      routes: [{ i: 1, group: "roads" }],
      deals: [],
      cultures: [{ i: 0, type: "Generic" }],
      zones: []
    } as any;
    Markets.sync();
    Trade.measureRoutes();
  });

  it("validates and applies doctrine, land tax, export duty, and subsidies setters", () => {
    States.setDoctrine(1, "mercantilist", true);
    expect(pack.states[1].economy.doctrine).toBe("mercantilist");
    expect(pack.states[1].economy.landTax).toBe(ECONOMIC_DOCTRINES.mercantilist.defaultLandTax);
    expect(pack.states[1].economy.exportDuty).toBe(ECONOMIC_DOCTRINES.mercantilist.defaultExportDuty);
    expect(pack.states[1].economy.subsidies).toEqual(ECONOMIC_DOCTRINES.mercantilist.defaultSubsidies);

    States.setLandTax(1, 0.15);
    States.setExportDuty(1, 0.12);
    States.setSubsidies(1, { rural: 10, craft: 15, trade: 5 });
    expect(pack.states[1].economy.landTax).toBe(0.15);
    expect(pack.states[1].economy.exportDuty).toBe(0.12);
    expect(pack.states[1].economy.subsidies).toEqual({ rural: 10, craft: 15, trade: 5 });

    expect(() => States.setLandTax(1, MAX_LAND_TAX + 0.1)).toThrow();
    expect(() => States.setExportDuty(1, -0.05)).toThrow();
    expect(() => States.setExportDuty(1, MAX_EXPORT_DUTY + 0.1)).toThrow();
    expect(() => States.setSubsidies(1, { craft: MAX_SUBSIDY_SHARE + 1 })).toThrow();
  });

  it("applies agrarian and rural subsidy multipliers to rural output while leaving urban getModifiers unchanged", () => {
    const baseCell = Output.ofCell(0)[1];
    const baseModifier = Output.getModifiers(Goods.get(1)!, 0);

    States.setDoctrine(1, "agrarian");
    expect(Output.getModifiers(Goods.get(1)!, 0)).toBeCloseTo(baseModifier, 6);
    expect(Output.ofCell(0)[1]).toBeCloseTo(baseCell * ECONOMIC_DOCTRINES.agrarian.ruralOutputMult, 1);

    States.setSubsidies(1, { rural: 20 }); // 1 + 0.2 * 0.6 * 1.0 = 1.12x
    expect(Output.ofCell(0)[1]).toBeCloseTo(baseCell * ECONOMIC_DOCTRINES.agrarian.ruralOutputMult * 1.12, 1);
  });

  it("scales foreign import carriage factor with freeTrade and mercantilist doctrines", () => {
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBe(IMPORT_CARRIAGE_FACTOR);

    States.setDoctrine(1, "freeTrade");
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBeCloseTo(
      IMPORT_CARRIAGE_FACTOR * ECONOMIC_DOCTRINES.freeTrade.importCarriageMult,
      4
    );

    States.setSubsidies(1, { trade: 50 }); // 2 * 0.75 / 1.27 = 1.181... >= 1
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBeGreaterThanOrEqual(1);

    States.setDoctrine(1, "mercantilist");
    States.setSubsidies(1, { trade: 0 });
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBeCloseTo(
      IMPORT_CARRIAGE_FACTOR * ECONOMIC_DOCTRINES.mercantilist.importCarriageMult,
      4
    );
  });

  it("collects rural land tax, foreign export duty, and deducts subsidies from state treasury", () => {
    pack.states[1].economy.salesTax = 0.1;
    States.setDoctrine(1, "mercantilist");
    States.setLandTax(1, 0.2);
    States.setExportDuty(1, 0.1);
    States.setSubsidies(1, { rural: 10, craft: 10, trade: 0 });

    // Rural output on market 1 is taxed at 20% when bought
    Trade.collectRuralProduction([{ 1: 10 }, { 1: 0 }]);
    Trade.initializeMarketPrices();
    Trade.measureRoutes();
    Trade.buy({
      burg: pack.burgs[2] as any,
      good: Goods.get(1)!,
      units: 5,
      kind: DEAL_KINDS.demand,
      source: pack.markets[0]
    });
    Trade.endRun();
    Taxes.collect();

    const m1 = pack.markets[0];
    expect(m1.rural?.earned).toBeGreaterThan(0);
    expect(m1.rural?.landTax?.[0][0]).toBe(1);
    expect(m1.rural?.landTax?.[0][1]).toBeCloseTo((m1.rural?.earned || 0) * 0.2, 1);

    // Export deal from market 1 (state 1) to burg 2 (state 2) carries 10% sales tax + 10% export duty = equal 50/50 split
    const budget = Accounts.getBudget(1);
    expect(budget.landTax).toBeGreaterThan(0);
    expect(budget.salesTax).toBeCloseTo(budget.exportDuties, 2);
    expect(budget.exportDuties).toBeGreaterThan(0);

    // Subsidies take 20% of collected taxes out of treasury
    const econ1 = pack.states[1].economy;
    expect(econ1.subsidySpent).toBeCloseTo(econ1.collected * 0.2, 2);
    expect(econ1.treasury).toBeCloseTo(econ1.collected - econ1.pocketed - (econ1.subsidySpent || 0), 2);
  });

  it("boosts craft specialization and workshop output on regeneration under guild doctrine", () => {
    Object.assign(Routes, { getDistance: () => 5, areConnected: () => true });
    Production.regenerate();
    const baselineCloth = pack.burgs[1].production?.find(([g]) => g === 2)?.[1] || 0;

    States.setDoctrine(1, "guild");
    States.setSubsidies(1, { craft: 25 });
    Production.regenerate();
    const guildCloth = pack.burgs[1].production?.find(([g]) => g === 2)?.[1] || 0;

    expect(guildCloth).toBeGreaterThan(baselineCloth);
  });

  it("handles legacy state finance objects missing doctrine, landTax, exportDuty, and subsidies", () => {
    // Strip new fields to simulate an older v1.157.0 .map load
    const legacy = {
      salesTax: 0.1,
      pollTax: 0,
      marketFee: 0,
      adjustments: [],
      budget: { court: 0, administration: 0, infrastructure: 0, military: 0, corruption: 0 },
      collected: 0,
      spent: { court: 0, administration: 0, infrastructure: 0, military: 0 },
      pocketed: 0,
      treasury: 0,
      tariffs: []
    };
    pack.states[1].economy = legacy as any;
    pack.deals = [[1, 1, 1, DEAL_KINDS.sale, 2, 10, 2, 0, 0]];

    Taxes.collect();
    const budget = Accounts.getBudget(1);
    expect(budget.salesTax).toBe(2);
    expect(budget.exportDuties).toBe(0);
    expect(budget.landTax).toBe(0);
    expect(budget.subsidies).toBe(0);
    expect(pack.states[1].economy.treasury).toBe(2);
  });
});
