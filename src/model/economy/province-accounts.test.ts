import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Output } from "@/model/economy/output";
import { noFinance } from "@/model/political/states-generator";
import { Markets } from "./markets-generator";
import { Prosperity } from "./prosperity";

// state A rules provinces 1 and 2, state B province 3; market 1 is centered in province 1, market 2 in province 3
beforeEach(() => {
  const markets = [{ i: 0 }, { i: 1, centerBurgId: 1, feePaid: 7 }, { i: 2, centerBurgId: 3 }];
  vi.spyOn(Markets, "get").mockImplementation(id => (id ? (markets[id] as any) : undefined));
  vi.spyOn(Deals, "getMargin").mockReturnValue(0);
  vi.spyOn(Output, "getRural").mockReturnValue([]);
  vi.spyOn(Prosperity, "getBurg").mockReturnValue(null);
  vi.spyOn(Prosperity, "getRuralCell").mockReturnValue(null);
  globalThis.pack = {
    markets,
    burgs: [
      { i: 0 },
      { i: 1, cell: 0, state: 1, population: 10, product: 50, pollTaxPaid: 4 },
      { i: 2, cell: 1, state: 1, population: 10, product: 30 },
      { i: 3, cell: 2, state: 2, population: 10, product: 20 }
    ],
    provinces: [{ i: 0 }, { i: 1, state: 1, burg: 1 }, { i: 2, state: 1, burg: 2 }, { i: 3, state: 2, burg: 3 }],
    states: [
      { i: 0, economy: noFinance() },
      { i: 1, capital: 1, economy: noFinance() },
      { i: 2, capital: 3, economy: noFinance() }
    ],
    cells: { i: [0, 1, 2], state: [1, 1, 2], province: [1, 2, 3], market: [1, 1, 2], pop: [0, 0, 0], burg: [1, 2, 3] },
    deals: [
      [2, 1, 1, DEAL_KINDS.sale, 1, 10, 5, 0, 0], // A's burg sells at A's market: A's tax, raised by its province 2
      [3, 1, 1, DEAL_KINDS.demand, 1, 10, 3, 2, 0], // B's burg buys at A's market: A's tax at the market, B's tariff at home
      [1, 2, 1, DEAL_KINDS.order, 2, 10, 1, 0, 0] // A's order at B's market: delivered to province 1, B's tax at its market
    ]
  } as any;
});

describe("ProvinceEconomy", () => {
  it("counts each tax where its state's own taxpayer is, or at the market where a foreigner paid it", () => {
    expect(Accounts.ofProvince(1)!.taxes).toEqual({ salesTax: 3, tariffs: 0, pollTax: 4, marketFees: 7 });
    expect(Accounts.ofProvince(2)!.taxes).toEqual({ salesTax: 5, tariffs: 0, pollTax: 0, marketFees: 0 });
    expect(Accounts.ofProvince(3)!.taxes).toEqual({ salesTax: 1, tariffs: 2, pollTax: 0, marketFees: 0 });
  });

  it("sums its people and product, and the state spending delivered to its burgs", () => {
    expect(Accounts.ofProvince(1)).toMatchObject({ people: 10, manufacturing: 50, product: 50, wealth: 5, spent: 20 });
    expect(Accounts.ofProvince(2)!.spent).toBe(0);
  });

  it("follows regenerated provinces without an economy run", () => {
    expect(Accounts.ofProvince(2)!.people).toBe(10);
    pack.provinces = [{ i: 0 }, { i: 1, state: 1, burg: 1 }, { i: 2, state: 2, burg: 3 }] as any;
    pack.cells.province = [1, 1, 2] as any;
    expect(Accounts.ofProvince(1)!.people).toBe(20);
    expect(Accounts.ofProvince(3)).toBeNull();
  });

  it("has nothing before the economy has run", () => {
    pack.deals = [];
    expect(Accounts.ofProvince(1)).toBeNull();
    expect(Accounts.getProvinceTrade(1)).toBeNull();
  });

  it("tracks inter-province exports, imports, goods, and partners while excluding internal trade", () => {
    // Market 1 is in province 1 (burg 1), Market 2 is in province 3 (burg 3)
    // Deal 1: burg 2 (prov 2) sells 1 unit @ 10 at market 1 (prov 1) -> prov 2 exports 10 to prov 1, prov 1 imports 10
    // Deal 2: burg 3 (prov 3) demands 1 unit @ 10 (tax 3, tariff 2) at market 1 (prov 1) -> goodsValue = 10 - 3 - 2 = 5 -> prov 1 exports 5 to prov 3
    // Deal 3: burg 1 (prov 1) orders 2 units @ 10 (tax 1) at market 2 (prov 3) -> goodsValue = 20 - 1 = 19 -> prov 3 exports 19 to prov 1
    // Add an internal deal inside province 1 (burg 1 sells at market 1) which should be ignored
    pack.deals.push([1, 1, 2, DEAL_KINDS.sale, 4, 25, 0, 0, 0]);

    const p1 = Accounts.getProvinceTrade(1)!;
    expect(p1.exports).toBe(5);
    expect(p1.imports).toBe(29);
    expect(p1.exported[1]).toBe(5);
    expect(p1.exported[2]).toBeUndefined();
    expect(p1.imported[1]).toBe(29);
    expect(p1.partners.get(2)).toEqual({ exports: 0, imports: 10 });
    expect(p1.partners.get(3)).toEqual({ exports: 5, imports: 19 });

    const p2 = Accounts.getProvinceTrade(2)!;
    expect(p2.exports).toBe(10);
    expect(p2.imports).toBe(0);
    expect(p2.partners.get(1)).toEqual({ exports: 10, imports: 0 });
  });

  it("tracks detailed per-good units and rural vs urban output for each province", () => {
    vi.spyOn(Goods, "get").mockImplementation(id =>
      id === 1
        ? ({ i: 1, name: "Grain", value: 2 } as any)
        : id === 2
          ? ({ i: 2, name: "Tools", value: 10 } as any)
          : undefined
    );
    vi.spyOn(Output, "getWorkingCell").mockImplementation(cellId => cellId);
    vi.spyOn(Output, "getRural").mockReturnValue([
      { 1: 30 }, // cell 0 (prov 1): 30 units Grain = 60 value
      { 1: 10, 2: 2 }, // cell 1 (prov 2): Grain 20 + Tools 20
      {}
    ]);
    pack.burgs[1].production = [
      [1, 5], // +10 value Grain urban in prov 1
      [2, 8] // +80 value Tools urban in prov 1
    ];

    const p1Goods = Accounts.getProvinceGoods(1)!;
    expect(p1Goods).toEqual([
      { goodId: 2, units: 8, value: 80, ruralUnits: 0, ruralValue: 0, urbanUnits: 8, urbanValue: 80 },
      { goodId: 1, units: 35, value: 70, ruralUnits: 30, ruralValue: 60, urbanUnits: 5, urbanValue: 10 }
    ]);

    const p2Goods = Accounts.getProvinceGoods(2)!;
    expect(p2Goods).toEqual([
      { goodId: 1, units: 10, value: 20, ruralUnits: 10, ruralValue: 20, urbanUnits: 0, urbanValue: 0 },
      { goodId: 2, units: 2, value: 20, ruralUnits: 2, ruralValue: 20, urbanUnits: 0, urbanValue: 0 }
    ]);

    pack.deals = [];
    expect(Accounts.getProvinceGoods(1)).toBeNull();
  });
});
