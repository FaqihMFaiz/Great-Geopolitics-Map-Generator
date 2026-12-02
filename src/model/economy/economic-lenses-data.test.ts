import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEAL_KINDS } from "@/model/economy/deals";
import {
  computeGdpPerCapitaLens,
  computePriceStressLens,
  computeTradeFlowLens,
  computeTradeSphereLens
} from "@/model/economy/economic-lenses-data";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { noFinance } from "@/model/political/states-generator";
import type { Good } from "@/types/economy";

const makeGood = (overrides: Partial<Good> & { i: number; name: string }): Good => ({
  value: 4,
  carriage: 0.5,
  tags: [],
  unit: "unit",
  icon: "goods-unknown",
  color: "#cc8833",
  ...overrides
});

vi.mock("@/model/economy/accounts", () => ({
  Accounts: {
    ofState: (id: number) =>
      id === 1
        ? {
            product: 800,
            people: 40,
            manufacturing: 300,
            rural: 300,
            trade: 200,
            prosperity: 0.55,
            strata: { stapleAffordability: 0.9 }
          }
        : id === 2
          ? {
              product: 180,
              people: 30,
              manufacturing: 40,
              rural: 120,
              trade: 20,
              prosperity: 0.28,
              strata: { stapleAffordability: 0.45 }
            }
          : null,
    ofProvince: (id: number) =>
      id === 1
        ? { product: 600, people: 25, manufacturing: 250, rural: 200, trade: 150, prosperity: 0.6 }
        : id === 2
          ? { product: 180, people: 30, manufacturing: 40, rural: 120, trade: 20, prosperity: 0.28 }
          : null,
    getProvinceTrade: (id: number) =>
      id === 2
        ? { exports: 30, imports: 110, partners: new Map([[1, { exports: 30, imports: 110 }]]) }
        : { exports: 110, imports: 30, partners: new Map([[2, { exports: 110, imports: 30 }]]) },
    getTrade: (id: number) =>
      id === 2
        ? { exports: 30, imports: 110, partners: new Map([[1, { exports: 30, imports: 110 }]]) }
        : { exports: 110, imports: 30, partners: new Map([[2, { exports: 110, imports: 30 }]]) }
  }
}));

vi.mock("@/model/economy/trade-dependency", () => ({
  TradeDependency: {
    ofState: (id: number) =>
      id === 2
        ? {
            stateId: 2,
            index: 62,
            tier: "exposed",
            tierLabel: "Exposed",
            topLeveragePartner: { partnerId: 1, name: "Aurelia", color: "#3b82f6", leverageScore: 58, tradeShare: 0.78 }
          }
        : {
            stateId: 1,
            index: 14,
            tier: "autarkic",
            tierLabel: "Autarkic",
            topLeveragePartner: { partnerId: 2, name: "Vesper", color: "#ef4444", leverageScore: 12, tradeShare: 0.1 }
          }
  }
}));

vi.mock("@/model/economy/chokepoints", () => ({
  CHOKEPOINT_KIND_LABELS: { strait: () => "Maritime Strait" },
  Chokepoints: {
    getAll: () => [
      {
        cell: 1,
        kind: "strait",
        name: "Strait of Sol",
        x: 150,
        y: 110,
        controllerStateId: 1,
        tradeValue: 220,
        worldShare: 0.65,
        transitTollRevenue: 14,
        topGoods: [{ goodId: 1, name: "Grain", value: 180 }]
      }
    ]
  }
}));

describe("economic-lenses-data", () => {
  beforeEach(() => {
    const grain = makeGood({ i: 1, name: "Grain", value: 2, color: "#d4a648", demandCoverage: { food: 1 } });
    const coal = makeGood({ i: 2, name: "Coal", value: 6, color: "#444444", demandCoverage: { utilities: 1 } });
    const arms = makeGood({ i: 3, name: "Arms", value: 15, color: "#8c2d2d", demandCoverage: { military: 1 } });
    options.map.goods = [grain, coal, arms];
    Goods.sync();

    globalThis.pack = {
      biomes: [
        { i: 0, name: "Ocean", habitability: 0 },
        { i: 1, name: "Plains", habitability: 80 }
      ],
      states: [
        { i: 0, name: "Neutrals", economy: { ...noFinance(), shocks: [] } },
        {
          i: 1,
          name: "Aurelia",
          fullName: "Republic of Aurelia",
          color: "#3b82f6",
          rural: 15,
          urban: 25,
          economy: noFinance()
        },
        {
          i: 2,
          name: "Vesper",
          fullName: "Duchy of Vesper",
          color: "#ef4444",
          rural: 20,
          urban: 10,
          economy: noFinance()
        }
      ],
      provinces: [
        { i: 0 },
        { i: 1, name: "Aurum", fullName: "Aurum Province", state: 1, rural: 10, urban: 15 },
        { i: 2, name: "Vespia", fullName: "Vespia Province", state: 2, rural: 20, urban: 10 }
      ],
      burgs: [
        { i: 0 },
        { i: 1, name: "Solis", x: 100, y: 100, cell: 0, state: 1 },
        { i: 2, name: "Bruma", x: 240, y: 140, cell: 1, state: 2 }
      ],
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#3b82f6",
          goods: {
            1: { stock: 40, price: 2 },
            2: { stock: 25, price: 6 },
            3: { stock: 12, price: 15 }
          }
        },
        {
          i: 2,
          centerBurgId: 2,
          color: "#ef4444",
          goods: {
            1: { stock: 0, price: 4.8 },
            2: { stock: 2, price: 11 },
            3: { stock: 0, price: 32 }
          }
        }
      ],
      cells: {
        i: [0, 1],
        h: Uint8Array.from([35, 35]),
        state: Uint16Array.from([1, 2]),
        province: Uint16Array.from([1, 2]),
        market: Uint16Array.from([1, 2]),
        biome: Uint8Array.from([1, 1]),
        c: [[1], [0]],
        f: Uint16Array.from([1, 1])
      },
      deals: [
        // Burgess 1 (Market 1, Grain) sells to Market 2 -> Trade flow 1 -> 2
        [1, 2, 1, DEAL_KINDS.sale, 40, 2.2, 0.1, 0.1, 0.1],
        // Burgess 2 (Market 2) buys Arms from Market 1 -> Trade flow 1 -> 2
        [2, 1, 3, DEAL_KINDS.demand, 8, 16, 0.5, 0.5, 0.4]
      ]
    } as unknown as typeof pack;

    Markets.sync();
  });

  it("computes GDP/capita choropleth across provinces and states with monotonic normalization", () => {
    const provLens = computeGdpPerCapitaLens("province");
    expect(provLens.regions.get(1)!.wealth).toBeGreaterThan(provLens.regions.get(2)!.wealth);
    expect(provLens.regions.get(1)!.normalized).toBeGreaterThan(provLens.regions.get(2)!.normalized);
    expect(provLens.cellKey(0)).toBe(1);
    expect(provLens.cellKey(1)).toBe(2);

    const stateLens = computeGdpPerCapitaLens("state");
    expect(stateLens.regions.get(1)!.wealth).toBe(20);
    expect(stateLens.regions.get(2)!.wealth).toBe(6);
  });

  it("aggregates directional inter-market trade flows with top good color and chokepoints", () => {
    const flowsLens = computeTradeFlowLens(20);
    expect(flowsLens.flows).toHaveLength(1);
    const arc = flowsLens.flows[0]!;
    expect(arc.fromMarketId).toBe(1);
    expect(arc.toMarketId).toBe(2);
    expect(arc.topGoodName).toBe("Arms"); // 8 * 15 > 40 * 2
    expect(arc.topGoodColor).toBe("#8c2d2d");
    expect(flowsLens.chokepoints).toHaveLength(1);
  });

  it("classifies dominated foreign provinces under Great Power economic spheres", () => {
    const spheres = computeTradeSphereLens();
    const clientProv = spheres.regions.get(2)!;
    const coreProv = spheres.regions.get(1)!;
    expect(clientProv.mode).toBe("sphere");
    expect(clientProv.dominantStateId).toBe(1);
    expect(coreProv.mode).toBe("core");
    expect(spheres.spheres[0]!.stateId).toBe(1);
  });

  it("identifies food, utilities, and military price stress and shortages", () => {
    const allStress = computePriceStressLens("all");
    const calmMarket = allStress.markets.get(1)!;
    const stressedMarket = allStress.markets.get(2)!;
    expect(stressedMarket.stress).toBeGreaterThan(calmMarket.stress);
    expect(stressedMarket.tier === "amber" || stressedMarket.tier === "crimson").toBe(true);
    expect(allStress.stressedCenters.some(m => m.marketId === 2)).toBe(true);

    const foodStress = computePriceStressLens("food");
    expect(foodStress.markets.get(2)!.stress).toBeGreaterThan(0.5);

    // Abundant market with high inflation stays below crisis tier once deflated
    pack.states[1].economy.inflation = 0.5;
    pack.markets[0].goods[1] = { stock: 40, price: 2.5 };
    pack.markets[0].goods[2] = { stock: 25, price: 7.5 };
    pack.markets[0].goods[3] = { stock: 12, price: 18.75 };
    const inflMarket = computePriceStressLens("all").markets.get(1)!;
    expect(inflMarket.tier).toBe("calm");
  });

  it("pulls heavily indebted states into foreign Banking Hub economic spheres", () => {
    pack.deals = [];
    pack.states[2].economy.debt = 5000;
    pack.states[2].economy.lenderStateId = 1;
    const spheres = computeTradeSphereLens();
    expect(spheres.regions.get(2)!.mode).toBe("sphere");
    expect(spheres.regions.get(2)!.dominantStateId).toBe(1);
  });
});
