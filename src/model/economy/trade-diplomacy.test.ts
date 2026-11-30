import { beforeEach, describe, expect, it } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Chokepoints } from "@/model/economy/chokepoints";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Taxes } from "@/model/economy/taxes";
import { IMPORT_CARRIAGE_FACTOR, Trade } from "@/model/economy/trade";
import { MAX_EXTERNAL_TARIFF, MAX_TRANSIT_TOLL, TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { TradeRoutes } from "@/model/economy/trade-routes";
import { noFinance, States } from "@/model/political/states-generator";

// 4 cells on a corridor 0-1-2-3 plus bypass branch 0-4-3:
// Cell 0 = State 1 (Alpha), Cell 1 = State 2 (Transit Kingdom), Cell 2 = State 2, Cell 3 = State 3 (Beta), Cell 4 = State 4 (Highland Pass)
function buildCorridorPack() {
  globalThis.grid = { spacing: 10, cells: { i: [0, 1, 2, 3, 4] } } as any;
  globalThis.options = {
    map: {
      seed: "td-test",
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
          color: "#d9b"
        }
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
        name: "Alpha",
        form: "Monarchy",
        diplomacy: ["x", "x", "Neutral", "Neutral", "Neutral"],
        neighbors: [2, 4],
        economy: noFinance()
      },
      {
        i: 2,
        name: "Transit",
        form: "Monarchy",
        diplomacy: ["x", "Neutral", "x", "Neutral", "Neutral"],
        neighbors: [1, 3],
        economy: noFinance()
      },
      {
        i: 3,
        name: "Beta",
        form: "Republic",
        diplomacy: ["x", "Neutral", "Neutral", "x", "Neutral"],
        neighbors: [2, 4],
        economy: noFinance()
      },
      {
        i: 4,
        name: "Passland",
        form: "Union",
        diplomacy: ["x", "Neutral", "Neutral", "Neutral", "x"],
        neighbors: [1, 3],
        economy: noFinance()
      }
    ],
    provinces: [],
    burgs: [
      { i: 0 },
      { i: 1, name: "Alpha City", state: 1, cell: 0, x: 0, y: 0, capital: 1, plaza: 1 },
      { i: 2, name: "Midburg", state: 2, cell: 1, x: 10, y: 0, capital: 1 },
      { i: 3, name: "Beta Port", state: 3, cell: 3, x: 30, y: 0, capital: 1, plaza: 1, port: 1 },
      { i: 4, name: "Highpass", state: 4, cell: 4, x: 15, y: 30, capital: 1 }
    ],
    cells: {
      i: [0, 1, 2, 3, 4],
      area: [10, 10, 10, 10, 10],
      h: [30, 30, 30, 30, 62],
      c: [
        [1, 4],
        [0, 2],
        [1, 3],
        [2, 4],
        [0, 3]
      ],
      f: [1, 1, 1, 1, 1],
      biome: [1, 1, 1, 1, 1],
      culture: [0, 0, 0, 0, 0],
      religion: [0, 0, 0, 0, 0],
      state: [1, 2, 2, 3, 4],
      province: [0, 0, 0, 0, 0],
      burg: [1, 2, 0, 3, 4],
      good: [0, 0, 0, 0, 0],
      pop: [10, 10, 10, 10, 10],
      market: [1, 1, 3, 3, 1],
      p: [
        [0, 0],
        [10, 0],
        [20, 0],
        [30, 0],
        [15, 30]
      ],
      routes: [
        { 1: 1, 4: 1 },
        { 0: 1, 2: 1 },
        { 1: 1, 3: 1 },
        { 2: 1, 4: 1 },
        { 0: 1, 3: 1 }
      ]
    },
    routes: [{ i: 1, group: "roads" }],
    markets: [
      { i: 1, centerBurgId: 1, color: "#f00", goods: {} },
      { i: 3, centerBurgId: 3, color: "#00f", goods: {} }
    ],
    deals: [],
    cultures: [{ i: 0, type: "Generic" }],
    zones: []
  } as any;
  Markets.sync();
  TradeDiplomacy.revision++;
}

describe("geopolitical trade diplomacy, customs unions, and chokepoints", () => {
  beforeEach(() => {
    buildCorridorPack();
  });

  it("manages customs unions, member lists, and external tariff enforcement", () => {
    const union = TradeDiplomacy.createUnion("Northern League", 0.15, [1, 3]);
    expect(TradeDiplomacy.getUnions()).toHaveLength(1);
    expect(TradeDiplomacy.sameCustomsUnion(1, 3)).toBe(true);
    expect(TradeDiplomacy.sameCustomsUnion(1, 2)).toBe(false);

    // Members pay 0 tariff & 0 export duty + 1.0 carriage factor inside union
    States.setTariffs(1, [{ states: "all", goods: "all", rate: 0.05 }]);
    States.setExportDuty(3, 0.2);
    expect(Taxes.findTariff(1, 3, 1)).toBe(0);
    expect(Taxes.getEffectiveExportDuty(3, 1)).toBe(0);
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBe(1);

    // Non-members face Common External Tariff floor unless overridden by a state-specific rule
    expect(Taxes.findTariff(1, 2, 1)).toBe(0.15);
    States.setTariffs(1, [
      { states: "all", goods: "all", rate: 0.05 },
      { states: [2], goods: "all", rate: 0.02 }
    ]);
    expect(Taxes.findTariff(1, 2, 1)).toBe(0.02);

    // Validation & delete
    expect(() => TradeDiplomacy.createUnion("", 0.1)).toThrow();
    expect(() => TradeDiplomacy.createUnion("Bad", MAX_EXTERNAL_TARIFF + 0.1)).toThrow();
    TradeDiplomacy.deleteUnion(union.id);
    expect(TradeDiplomacy.sameCustomsUnion(1, 3)).toBe(false);
  });

  it("applies bilateral freeTrade, preferential, and sanctions pacts including embargo override", () => {
    States.setTariffs(1, [{ states: "all", goods: "all", rate: 0.2 }]);
    States.setExportDuty(3, 0.1);

    TradeDiplomacy.setTradePact(1, 3, "preferential");
    expect(Taxes.findTariff(1, 3, 1)).toBe(0.1);
    expect(Taxes.getEffectiveExportDuty(3, 1)).toBe(0.05);
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBeCloseTo(IMPORT_CARRIAGE_FACTOR * 0.9, 4);

    TradeDiplomacy.setTradePact(1, 3, "freeTrade");
    expect(Taxes.findTariff(1, 3, 1)).toBe(0);
    expect(Taxes.getEffectiveExportDuty(3, 1)).toBe(0);
    expect(Trade.getCarriageFactor(pack.markets[1], pack.burgs[1] as any)).toBeCloseTo(IMPORT_CARRIAGE_FACTOR * 0.8, 4);

    // Sanctions override even customs union membership
    TradeDiplomacy.createUnion("Broken Union", 0.1, [1, 3]);
    TradeDiplomacy.setTradePact(1, 3, "sanctions");
    expect(TradeDiplomacy.sameCustomsUnion(1, 3)).toBe(false);
    expect(Taxes.findTariff(1, 3, 1)).toBe("embargo");
  });

  it("blocks transit through sanctioned or enemy states and reroutes around them", () => {
    // Normal route from cell 0 (State 1) to cell 3 (State 3): direct 0-1-2-3 costs 30
    const direct = TradeRoutes.search(0, 3, TradeRoutes.buildGraph(), TradeRoutes.createSearch(), 1);
    expect(direct.search.cost[direct.endState]).toBe(30);

    // Sanctioning Transit (State 2) forces reroute 0 -> 4 -> 3 (cost hypot(15,30) * 2 ~= 67.08)
    TradeDiplomacy.setTradePact(1, 2, "sanctions");
    const rerouted = TradeRoutes.search(0, 3, TradeRoutes.buildGraph(), TradeRoutes.createSearch(), 1);
    expect(rerouted.endState).not.toBe(-1);
    expect(rerouted.search.cost[rerouted.endState]).toBeCloseTo(2 * Math.hypot(15, 30), 2);

    // Block Passland (State 4) as Enemy too -> completely unreachable
    pack.states[1].diplomacy![4] = "Enemy";
    const blocked = TradeRoutes.search(0, 3, TradeRoutes.buildGraph(), TradeRoutes.createSearch(), 1);
    expect(blocked.endState).toBe(-1);
  });

  it("collects third-party transit tolls once per deal flow and exempts union/FTA partners", () => {
    expect(() => States.setTransitToll(2, MAX_TRANSIT_TOLL + 0.05)).toThrow();
    States.setTransitToll(2, 0.1); // 10% toll on Transit state (cells 1 and 2)

    // Burg 3 (State 3) buys 5 units @ 10 = 50 from Market 1 (State 1), transiting State 2 along 0-1-2-3
    pack.deals = [[3, 1, 1, DEAL_KINDS.demand, 5, 10, 0, 0, 0]] as any;
    Taxes.collect();

    expect(Accounts.getBudget(2).transitTolls).toBeCloseTo(5, 2);
    expect(pack.states[2].economy.collected).toBeCloseTo(5, 2);
    expect(pack.states[2].economy.treasury).toBeCloseTo(5, 2);

    // Free-trade pact with State 1 exempts the flow from State 2's toll
    TradeDiplomacy.setTradePact(2, 1, "freeTrade");
    Taxes.collect();
    expect(Accounts.getBudget(2).transitTolls).toBe(0);
  });

  it("detects and deduplicates strategic chokepoints (borders, mountain passes, straits)", () => {
    States.setTransitToll(2, 0.1);
    pack.deals = [[3, 1, 1, DEAL_KINDS.demand, 10, 10, 0, 0, 0]] as any;

    const all = Chokepoints.getAll(20);
    expect(all.length).toBeGreaterThan(0);
    const borderCp = all.find(cp => cp.kind === "border");
    expect(borderCp).toBeDefined();
    expect(borderCp!.tradeValue).toBeCloseTo(100, 1);

    // Route passes cell 1 and 2 in State 2; adjacent borders shouldn't duplicate identical kinds
    const transitCps = Chokepoints.ofState(2, 10);
    expect(transitCps.some(cp => cp.transitTollRevenue > 0)).toBe(true);

    // Test maritime strait classification & deduplication: State 2 holds two shore neighbors vs State 1's one
    pack.cells.h = Uint8Array.from([30, 10, 10, 30, 30, 30]);
    pack.cells.state = Uint16Array.from([1, 0, 0, 3, 2, 2]);
    pack.cells.c = [
      [1, 4],
      [0, 2, 4, 5],
      [1, 3, 4, 5],
      [2, 4],
      [0, 1, 2, 3],
      [1, 2]
    ];
    pack.routes = [{ i: 1, group: "searoutes" }] as any;
    pack.deals = [[3, 1, 1, DEAL_KINDS.demand, 8, 10, 0, 0, 0]] as any;
    TradeDiplomacy.revision++;

    const straits = Chokepoints.getAll(20).filter(cp => cp.kind === "strait");
    expect(straits).toHaveLength(1); // deduplicated from adjacent cells 1 and 2
    expect(straits[0].controllerStateId).toBe(2);
    expect(straits[0].worldShare).toBeGreaterThanOrEqual(99);
  });

  it("collapses long multi-cell sea corridors and excludes open coastlines from straits", () => {
    // Long chain 0(A) -> 1..6(sea) -> 7(B) with land cells 8,9 flanking cells 1..6 (same shore = open coast except opposite narrows at 3-4)
    pack.cells.i = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    pack.cells.h = Uint8Array.from([30, 10, 10, 10, 10, 10, 10, 30, 30, 30]);
    pack.cells.state = Uint16Array.from([1, 0, 0, 0, 0, 0, 0, 3, 2, 2]);
    pack.cells.f = Uint16Array.from([1, 0, 0, 0, 0, 0, 0, 2, 1, 2]);
    pack.cells.p = [
      [0, 0],
      [20, 0],
      [40, 0],
      [60, 0],
      [80, 0],
      [100, 0],
      [120, 0],
      [140, 0],
      [60, 20],
      [80, -20]
    ];
    // Cells 1, 6 only border 1 land cell (open coast -> not a strait); cells 2,3,4,5 border opposite landmasses 8 & 9 -> connected strait chain
    pack.cells.c = [
      [1, 8],
      [0, 2],
      [1, 3, 8],
      [2, 4, 8, 9],
      [3, 5, 8, 9],
      [4, 6, 9],
      [5, 7],
      [6, 9],
      [0, 2, 3, 4],
      [3, 4, 5, 7]
    ];
    pack.cells.routes = [
      { 1: 1 },
      { 0: 1, 2: 1 },
      { 1: 1, 3: 1 },
      { 2: 1, 4: 1 },
      { 3: 1, 5: 1 },
      { 4: 1, 6: 1 },
      { 5: 1, 7: 1 },
      { 6: 1 },
      {},
      {}
    ];
    pack.burgs[3] = { i: 3, name: "Beta Port", state: 3, cell: 7, x: 140, y: 0, capital: 1, plaza: 1, port: 1 } as any;
    pack.cells.burg = Uint16Array.from([1, 0, 0, 0, 0, 0, 0, 3, 0, 0]);
    pack.routes = [{ i: 1, group: "searoutes" }] as any;
    pack.deals = [[3, 1, 1, DEAL_KINDS.demand, 10, 10, 0, 0, 0]] as any;
    TradeDiplomacy.revision++;

    const straits = Chokepoints.getAll(20).filter(cp => cp.kind === "strait");
    expect(straits).toHaveLength(1);
    expect(straits[0].worldShare).toBe(100);
  });

  it("generates and prunes unions and pacts cleanly without breaking legacy state shapes", () => {
    pack.states[1].diplomacy![2] = "Suzerain";
    pack.states[2].diplomacy![1] = "Vassal";
    TradeDiplomacy.generate();
    expect(TradeDiplomacy.sameCustomsUnion(1, 2)).toBe(true);

    States.remove(2);
    expect(TradeDiplomacy.getTradePact(1, 2)).toBeNull();
    expect(TradeDiplomacy.getUnionMembers(pack.states[1].economy.customsUnion!)).toEqual([1]);

    // Legacy state 3 without transitToll / tradePacts / customsUnion works seamlessly
    pack.states[3].economy = {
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
    expect(() => Taxes.collect()).not.toThrow();
    expect(Accounts.getBudget(3).transitTolls).toBe(0);
  });
});
