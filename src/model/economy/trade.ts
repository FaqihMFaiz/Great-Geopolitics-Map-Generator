import { getDoctrineModifiers, getSubsidyBoost } from "@/data/economic-doctrines";
import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { getBurgPilgrimageBoost } from "@/model/society/religion-modifiers";
import { getDecima } from "@/model/units";
import type { Deal, DealKind, DemandCategory, Good, Market, MarketCarryOver, Transaction } from "@/types/economy";
import { minmax, rn } from "@/utils/number-utils";
import { DEAL_KINDS, Deals } from "./deals";
import {
  blendStrataWantShares,
  DEMAND_PRIORITY,
  DEMAND_TARGET_FACTORS,
  getVarietyShares,
  SAVINGS_RATE,
  WANT_LIMITS
} from "./demand";
import { EconomicShocks } from "./economic-shocks";
import { Goods } from "./goods-generator";
import { Markets } from "./markets-generator";
import { Routes } from "./routes-generator";
import { type TariffRate, Taxes } from "./taxes";
import { TradeDiplomacy } from "./trade-diplomacy";
import { TradeRoutes } from "./trade-routes";

export const PRICE_FLOOR_FACTOR = 0.15;
export const PRICE_CEILING_FACTOR = 3.5;
export const PRICE_CURVE = 1.4; // exponent of the demand to supply ratio in a price
export const STOCK_CARRYOVER_DAMPING = 0.35; // perishable carryover share
export const DURABLE_CARRYOVER_DAMPING = 0.7; // durable/raw carryover share
export const GLUT_DEPTH_CAP = 2.2;
export const PRICE_EMA_ALPHA = 0.55;
const WANTS_ESTIMATE = 0.93; // expected sales: what people buy beyond their needs, as a multiple of them
const OPENING_ELASTICITY = 0.21; // how far below its value an ingredient opens where its trades need less than a unit a day
const MAX_DECIMAS = 10; // the map's diagonal: the most carriage, paid with no route to the burg's own market
export const MIN_LOCAL_STOCK = 1; // a buyer stays at its own market while it stocks this much
export const IMPORT_CARRIAGE_FACTOR = 2; // carriage from another state's market: borders, tolls, longer hauls
const MIN_STOCK = 0.01; // less is no stock to buy from
const WHOLESALE_CARRIAGE_MULT = 0.65; // bulk inter-market transport discount

const RAW_RESOURCE_TAGS = new Set([
  "ore",
  "metal",
  "fuel",
  "construction",
  "mineral",
  "preservative",
  "wood",
  "stone",
  "fiber",
  "hide",
  "textile"
]);
const KEY_MFG_TAGS = new Set(["tools", "cloth", "arms", "weapons"]);

function isPerishableGood(good?: Good): boolean {
  return Boolean((good?.demandCoverage?.food || 0) > 0 || good?.tags?.includes("perishable"));
}

function isWholesaleCommodity(good: Good): "food" | "other" | null {
  if ((good.demandCoverage?.food || 0) > 0) return "food";
  if (good.tags?.some(tag => RAW_RESOURCE_TAGS.has(tag) || KEY_MFG_TAGS.has(tag))) return "other";
  if (
    (good.demandCoverage?.utilities || 0) > 0 ||
    (good.demandCoverage?.construction || 0) > 0 ||
    (good.demandCoverage?.military || 0) > 0
  )
    return "other";
  if ((good.deposits?.[1] ?? 0) > 0 && !(good.recipes?.length || good.productionMethods?.length)) return "other";
  return null;
}

// a deal's fields the run writes, by their place in the tuple
const UNITS = 4;
const PRICE = 5;
const TAX = 6;
const TARIFF = 7;
const CARRIAGE = 8;

/** A market's day: list prices, depth, demand and supply so far, rural stock share, rural money */
type MarketDay = {
  listPrice: number[];
  depth: number[];
  demand: number[];
  supply: number[];
  rural: number[];
  carried: number[];
  ruralPeople: number;
  cash: number;
  liquidity?: number;
  liquiditySeed?: number;
  income: number;
  spent: number;
  margin: number;
  covered: number[];
  bought: number[];
  pollTaxDue: number[]; // by the state of the rural people's cells
  pollTaxShare?: number; // the share of it they pay, settled before the day's last orders
  ruralValueByState?: number[];
  ruralValueTotal?: number;
  landTaxRate?: number;
  landTaxPaid?: number;
};

type Carriage = {
  decimas: Float64Array; // from every market to a burg, by market id
  factors: Float64Array;
  atDecimas: Float64Array; // as decimas and factors, by position in pack.markets
  atFactors: Float64Array;
  ownAt: number; // the position of the burg's own market, -1 without one
  nearestOther: number; // decimas to the nearest market not its own: no other market's carriage is less
  nearest?: Int32Array; // positions by distance to the burg, filled on first use
};
/** A good in every market, by position in pack.markets, with the orders the market scans walk */
type GoodBook = {
  rows: Market["goods"][number][];
  stocked: Uint8Array; // 1 where the market has more than MIN_STOCK
  stockedCount: number;
  sellPrices: Float64Array; // what the market pays for a unit, before carriage and tariff
  buyPrices: Float64Array; // what it asks for a unit, before taxes and carriage
  bySell: Int32Array; // positions, the best paying first
  byBuy: Int32Array; // positions, the cheapest first
  sellRanks: Int32Array; // each position's index in bySell
  buyRanks: Int32Array;
  revision: number; // bumped on every change to a market's row of the good
};
type RunIndex = {
  books: GoodBook[];
  positions: number[]; // books by good id, positions by market id
  demandGoods: Good[][]; // demandGoods by DEMAND_PRIORITY index
  coveragePairs: [number, number][][]; // [categoryIndex, share] pairs by good id
  runTerms: TradeTerms;
};

type TradeCosts = { taxPerUnit: number; tariffPerUnit: number };
type TradePair = {
  taxRate: number;
  exporterStateId: number;
  importerStateId: number;
  exportDutyRate: number;
  tariffs: TariffRate[]; // by good
};
export type TradeTerms = (source: Market, market: Market, good: Good, price: number) => TradeCosts | null;
export type SourceQuote = { source: Market; stock: number; buyPrice: number; carriage: number };
export type Outlet = { market: Market; price: number; carriage: number };
/** A market as a source of a good for a burg, at the burg's door, or why it cannot sell it there */
export type SourceOption = {
  market: number;
  stock: number;
  price: number; // with the margin
  tax: number;
  tariff: number;
  carriage: number;
  buyPrice: number;
  isImport: boolean; // from another state than the burg's market: a tariff applies, even a zero one
  excluded?: "stock" | "route" | "embargo";
};

export class TradeModule {
  private dealIds = new Map<number, number>(); // dealKey -> deal index, for summing trades
  private dealIdsSource: Deal[] | null = null;
  private routeCosts: Float32Array[] | null = null; // by market then burg id, in map units
  private routeCostsSource: unknown[] = []; // the route links, markets, their revision and burg count they were measured on
  private routeDiplomacyRev = TradeDiplomacy.revision;
  private decima = 0; // a tenth of the map's diagonal, kept with the routes
  private days: MarketDay[] = []; // by market, for the economy run
  private taxes: number[] = []; // by state: sales tax and tariffs collected so far in the economy run
  private carriage: Carriage[] | null = null; // by burg, for the economy run
  private marketStates: Int32Array | null = null; // by market position, for the economy run
  private foreignCarriageCache: Map<number, number> | null = null;
  private liquidityRev: number[] = [];
  private run: RunIndex | null = null; // for the economy run
  private licenseDue: number[] = []; // by market: what of its license its center has still to pay in the economy run

  collectRuralProduction(output: Record<number, number>[], carryOver?: MarketCarryOver): void {
    this.days = [];
    this.taxes = [];
    this.liquidityRev = [];
    for (const market of pack.markets)
      this.days[market.i] = {
        listPrice: [],
        depth: [],
        demand: [],
        supply: [],
        rural: [],
        carried: [],
        ruralPeople: 0,
        cash: 0,
        income: 0,
        spent: 0,
        margin: 0,
        covered: [],
        bought: [],
        pollTaxDue: [],
        ruralValueByState: [],
        ruralValueTotal: 0,
        landTaxRate: 0,
        landTaxPaid: 0
      };

    if (carryOver) {
      for (const market of pack.markets) {
        const prev = carryOver.get(market.i);
        if (!prev) continue;
        const day = this.days[market.i];
        for (const [goodId, row] of Object.entries(prev)) {
          const damping = isPerishableGood(Goods.get(+goodId)) ? STOCK_CARRYOVER_DAMPING : DURABLE_CARRYOVER_DAMPING;
          const carried = rn((row.stock || 0) * damping, 2);
          if (carried > 0) {
            market.goods[+goodId] = { stock: carried, price: row.price };
            if (day) day.carried[+goodId] = carried;
          }
        }
      }
    }

    for (const cellId of pack.cells.i) {
      const market = Markets.get(pack.cells.market[cellId]);
      if (!market) continue;
      const day = this.days[market.i];
      const people = pack.cells.pop[cellId] || 0;
      day.ruralPeople += people;
      const stateId = pack.cells.state[cellId];
      day.pollTaxDue[stateId] = (day.pollTaxDue[stateId] || 0) + Taxes.getPollTaxDue(stateId, people);

      for (const [goodId, amount] of Object.entries(output[cellId])) {
        const good = Goods.get(+goodId);
        if (!good) continue;
        const marketGood = this.getMarketGood(market, good);
        marketGood.stock = rn(marketGood.stock + amount, 2);
        day.rural[good.i] = (day.rural[good.i] || 0) + amount;
        const val = amount * good.value;
        day.ruralValueByState![stateId] = (day.ruralValueByState![stateId] || 0) + val;
        day.ruralValueTotal = (day.ruralValueTotal || 0) + val;
      }
    }

    const urbanPopByMarket = this.calculatePopulationByMarket();
    for (const market of pack.markets) {
      const day = this.days[market.i];
      if (!day) continue;
      const pop = day.ruralPeople + (urbanPopByMarket[market.i] || 0);
      const seed = Math.max(40, rn(pop * 6, 2));
      day.liquiditySeed = seed;
      const cur = market.liquidity;
      const initial = cur === undefined || !Number.isFinite(cur) ? seed : rn(cur * 0.9 + seed * 0.1, 2);
      market.liquidity = initial;
      day.liquidity = initial;
    }

    for (const day of this.days) {
      if (!day?.ruralValueTotal || !day.ruralValueByState) continue;
      const totalValue = day.ruralValueTotal;
      let weighted = 0;
      day.ruralValueByState.forEach((value, stateId) => {
        if (value > 0) weighted += (value / totalValue) * Taxes.getLandTaxRate(stateId);
      });
      day.landTaxRate = weighted;
    }
  }

  private getMarketGood(market: Market, good: Good) {
    const existing = market.goods[good.i];
    if (existing) return existing;

    const initial = { stock: 0, price: good.value };
    market.goods[good.i] = initial;
    return initial;
  }

  initializeMarketPrices(carryOver?: MarketCarryOver): void {
    const demandFactors = this.collectDemand(options.map.goods);
    const populationByMarket = this.calculatePopulationByMarket();

    for (const market of pack.markets) {
      const day = this.days[market.i];
      if (!day) continue;
      const stateId = Markets.getState(market);
      const infl = stateId ? pack.states?.[stateId]?.economy?.inflation || 0 : 0;
      const depthMult = EconomicShocks.getMarketDepthMultiplier(market.i);
      const heat = EconomicShocks.getMarketPriceHeat(market.i);
      const prevGoods = carryOver?.get(market.i);
      const people = (populationByMarket[market.i] || 0) + day.ruralPeople;
      for (const good of options.map.goods) {
        const expected = people * (demandFactors[good.i] || 0) * depthMult;
        day.depth[good.i] = Math.max(1, expected);
        const freshRural = day.rural[good.i] || 0;
        const carried = day.carried?.[good.i] || 0;
        day.supply[good.i] = freshRural + Math.min(carried * 0.2, day.depth[good.i] * 0.5);
        const coversNeeds = Object.keys(good.demandCoverage ?? {}).length > 0;
        day.listPrice[good.i] = coversNeeds ? good.value : good.value * Math.min(1, expected) ** OPENING_ELASTICITY;
        const freshPrice = this.getBalancePrice(day, good);
        const targetPrice = freshPrice * (1 + infl * 0.5) * heat;
        const prevPrice = prevGoods?.[good.i]?.price;
        const emaPrice =
          prevPrice && prevPrice > 0 ? targetPrice * PRICE_EMA_ALPHA + prevPrice * (1 - PRICE_EMA_ALPHA) : targetPrice;
        this.getMarketGood(market, good).price = minmax(
          emaPrice,
          good.value * PRICE_FLOOR_FACTOR,
          good.value * PRICE_CEILING_FACTOR
        );
      }
    }

    // the rows are only changed in place for the rest of the run, and fees are paid at dawn
    const demandGoods: Good[][] = DEMAND_PRIORITY.map(category =>
      options.map.goods.filter(good => good.demandCoverage?.[category])
    );
    const coveragePairs: [number, number][][] = [];
    for (const good of options.map.goods) {
      if (!good.demandCoverage) continue;
      const pairs: [number, number][] = [];
      for (const [cat, share] of Object.entries(good.demandCoverage)) {
        const idx = DEMAND_PRIORITY.indexOf(cat as DemandCategory);
        if (idx >= 0 && share) pairs.push([idx, share]);
      }
      coveragePairs[good.i] = pairs;
    }
    const run: RunIndex = {
      books: [],
      positions: [],
      demandGoods,
      coveragePairs,
      runTerms: this.getTradeTerms()
    };
    pack.markets.forEach((market, at) => {
      run.positions[market.i] = at;
    });
    for (const good of options.map.goods) run.books[good.i] = this.buildBook(good);
    this.run = run;
  }

  getLiquidityRevision(marketId: number): number {
    return this.liquidityRev[marketId] || 0;
  }

  private bumpLiquidity(marketId: number): void {
    this.liquidityRev[marketId] = (this.liquidityRev[marketId] || 0) + 1;
  }

  /** Shifts surplus food, raw resources, and key manufactures to deficit markets when price gaps clear carriage and tariffs */
  redistributeCommoditySurpluses(): void {
    if (!this.run || pack.markets.length < 2) return;
    const terms = this.run.runTerms ?? this.getTradeTerms();
    const commodities = options.map.goods
      .map(good => ({ good, kind: isWholesaleCommodity(good) }))
      .filter((entry): entry is { good: Good; kind: "food" | "other" } => entry.kind !== null);

    for (const { good, kind } of commodities) {
      const surplusThreshold = kind === "food" ? 1.15 : 1.2;
      const deficitThreshold = kind === "food" ? 0.85 : 0.78;
      const targetRatio = kind === "food" ? 0.9 : 0.82;
      const reserveRatio = kind === "food" ? 1.05 : 1.1;
      const markupMin = kind === "food" ? 1.05 : 1.08;
      const maxLotShare = kind === "food" ? 0.65 : 0.55;

      const surplus: Market[] = [];
      const deficit: Market[] = [];
      for (const market of pack.markets) {
        const day = this.days[market.i];
        const row = market.goods[good.i];
        if (!day || !row) continue;
        const depth = day.depth[good.i] || 0;
        if (row.stock > depth * surplusThreshold && ((day.supply[good.i] || 0) > 0 || row.stock > 1))
          surplus.push(market);
        else if (depth > 0 && row.stock < depth * deficitThreshold) deficit.push(market);
      }
      if (!surplus.length || !deficit.length) continue;
      deficit.sort((a, b) => (b.goods[good.i]?.price || 0) - (a.goods[good.i]?.price || 0));

      for (const dest of deficit) {
        const destCenter = pack.burgs[dest.centerBurgId];
        if (!destCenter?.i || destCenter.removed) continue;
        const destDay = this.days[dest.i];
        const destRow = dest.goods[good.i];
        const destDepth = destDay.depth[good.i] || 0;
        let needed = Math.max(0, destDepth * targetRatio - destRow.stock);
        if (needed < 0.25) continue;

        for (let pass = 0; pass < 2 && needed >= 0.25; pass++) {
          let bestSrc: Market | null = null;
          let bestLanded = Infinity;
          let bestCarriage = 0;
          let bestAvail = 0;

          for (const src of surplus) {
            if (src === dest) continue;
            const srcDay = this.days[src.i];
            const srcRow = src.goods[good.i];
            const avail = srcRow.stock - (srcDay.depth[good.i] || 0) * reserveRatio;
            if (avail < 0.25) continue;
            const rawCarriage = this.getTransport(src, destCenter, good);
            if (rawCarriage === Infinity) continue;
            const carriage = rawCarriage * WHOLESALE_CARRIAGE_MULT;
            const costs = terms(src, dest, good, srcRow.price);
            if (!costs) continue;
            const landed = this.priceAtDoor(
              this.customerBuyPrice(src, srcRow.price),
              costs.taxPerUnit,
              costs.tariffPerUnit,
              carriage
            );
            if (destRow.price > landed * markupMin && landed < bestLanded) {
              bestSrc = src;
              bestLanded = landed;
              bestCarriage = carriage;
              bestAvail = avail;
            }
          }
          if (!bestSrc) break;

          const destLiqCap =
            destDay.liquidity !== undefined
              ? Math.max(destDepth * 0.25, destDay.liquidity / Math.max(0.1, bestLanded))
              : Infinity;
          const moved = rn(Math.min(needed, bestAvail, destDepth * maxLotShare, destLiqCap), 2);
          if (moved < 0.25) break;
          const lot = this.getLotPrice(bestSrc, good, moved);
          const lotCosts = terms(bestSrc, dest, good, lot);
          if (!lotCosts) break;
          const lotLanded = this.priceAtDoor(
            this.customerBuyPrice(bestSrc, lot),
            lotCosts.taxPerUnit,
            lotCosts.tariffPerUnit,
            bestCarriage
          );
          if (destRow.price <= lotLanded) break;

          const trade: Transaction = {
            units: moved,
            price: lotLanded,
            tax: rn(lotCosts.taxPerUnit * moved, 2),
            tariff: rn(lotCosts.tariffPerUnit * moved, 2),
            carriage: rn(bestCarriage, 2)
          };
          this.recordDeal(destCenter.i, bestSrc.i, good.i, DEAL_KINDS.input, trade);
          this.payMargin(bestSrc, DEAL_KINDS.input, trade);
          const srcDay = this.days[bestSrc.i];
          const srcInflow = moved * this.customerBuyPrice(bestSrc, lot);
          if (srcDay?.liquidity !== undefined) {
            srcDay.liquidity += srcInflow;
            this.bumpLiquidity(bestSrc.i);
          }
          if (destDay.liquidity !== undefined) {
            destDay.liquidity = Math.max(0, destDay.liquidity - moved * lotLanded);
            this.bumpLiquidity(dest.i);
          }
          this.takeStock(bestSrc, good, moved, lot);
          this.trade(dest, good, rn(destRow.stock + moved, 2), 0, moved);
          needed -= moved;
        }
      }
    }
  }

  /** @deprecated Use redistributeCommoditySurpluses() */
  redistributeFoodSurpluses(): void {
    this.redistributeCommoditySurpluses();
  }

  /** The good's book, kept up to date for the economy run, otherwise as it stands */
  private getBook(good: Good): GoodBook {
    return this.run?.books[good.i] ?? this.buildBook(good);
  }

  private buildBook(good: Good): GoodBook {
    const rows = pack.markets.map(market => this.getMarketGood(market, good));
    const sellPrices = Float64Array.from(rows, (row, at) => this.customerSellPrice(pack.markets[at], row.price));
    const buyPrices = Float64Array.from(rows, (row, at) => this.customerBuyPrice(pack.markets[at], row.price));
    const positions = rows.map((_row, at) => at);
    const bySell = Int32Array.from(positions).sort((a, b) => sellPrices[b] - sellPrices[a]);
    const byBuy = Int32Array.from(positions).sort((a, b) => buyPrices[a] - buyPrices[b]);
    const sellRanks = new Int32Array(rows.length);
    const buyRanks = new Int32Array(rows.length);
    bySell.forEach((at, rank) => {
      sellRanks[at] = rank;
    });
    byBuy.forEach((at, rank) => {
      buyRanks[at] = rank;
    });
    const stocked = Uint8Array.from(rows, row => Number(row.stock > MIN_STOCK));
    const stockedCount = stocked.reduce((count, flag) => count + flag, 0);
    return { rows, stocked, stockedCount, sellPrices, buyPrices, bySell, byBuy, sellRanks, buyRanks, revision: 0 };
  }

  /** Changes with the good's market rows, so a quote can tell it is stale; NaN outside a run */
  getRevision(good: Good): number {
    return this.run?.books[good.i].revision ?? NaN;
  }

  /** A price change the rounded prices do not show changes no quote */
  private touchPrice(market: Market, good: Good, marketGood: Market["goods"][number]) {
    const book = this.run?.books[good.i];
    const at = this.run?.positions[market.i];
    if (book && at !== undefined) {
      const sell = this.customerSellPrice(market, marketGood.price);
      const buy = this.customerBuyPrice(market, marketGood.price);
      if (sell === book.sellPrices[at] && buy === book.buyPrices[at]) return;
    }
    this.touch(market, good, marketGood);
  }

  private touch(market: Market, good: Good, marketGood: Market["goods"][number]) {
    const book = this.run?.books[good.i];
    const at = this.run?.positions[market.i];
    if (!book || at === undefined) return; // outside a run, or a run that failed: the next one indexes afresh
    book.revision++;
    const stocked = Number(marketGood.stock > MIN_STOCK);
    book.stockedCount += stocked - book.stocked[at];
    book.stocked[at] = stocked;
    book.sellPrices[at] = this.customerSellPrice(market, marketGood.price);
    book.buyPrices[at] = this.customerBuyPrice(market, marketGood.price);
    reorder(book.bySell, book.sellRanks, book.sellPrices, at, true);
    reorder(book.byBuy, book.buyRanks, book.buyPrices, at, false);
  }

  private getBalancePrice(day: MarketDay, good: Good): number {
    const depth = day.depth[good.i];
    const ratio = (depth + (day.demand[good.i] || 0)) / (depth + (day.supply[good.i] || 0));
    return minmax(
      day.listPrice[good.i] * ratio ** PRICE_CURVE,
      good.value * PRICE_FLOOR_FACTOR,
      good.value * PRICE_CEILING_FACTOR
    );
  }

  /** Demand with no stock changing hands: buyers turned away, or a share of an import */
  private addDemand(market: Market, good: Good, units: number) {
    const day = this.days[market.i];
    if (!day?.depth[good.i]) return; // outside an economy run the price stays
    day.demand[good.i] = (day.demand[good.i] || 0) + units;
    const marketGood = this.getMarketGood(market, good);
    marketGood.price = this.getBalancePrice(day, good);
    this.touchPrice(market, good, marketGood);
  }

  /** A trade: the stock it leaves, and the demand or supply it adds */
  private trade(market: Market, good: Good, stock: number, demand: number, supply: number) {
    const marketGood = this.getMarketGood(market, good);
    marketGood.stock = stock;
    const day = this.days[market.i];
    if (day?.depth[good.i]) {
      day.demand[good.i] = (day.demand[good.i] || 0) + demand;
      day.supply[good.i] = (day.supply[good.i] || 0) + supply;
      marketGood.price = this.getBalancePrice(day, good);
    }
    this.touch(market, good, marketGood);
  }

  /** Nearer markets share the import's demand, the nearest most, so it counts once */
  private addNearerDemand(burg: Burg, source: Market, good: Good, units: number) {
    const at = this.run?.positions[source.i];
    if (at === undefined) return;
    const carriage = this.getCarriage(burg);
    const { atDecimas } = carriage;
    const far = atDecimas[at];
    if (!far) return;
    carriage.nearest ??= Int32Array.from(atDecimas.keys()).sort((a, b) => atDecimas[a] - atDecimas[b]);
    let total = 0;
    for (const k of carriage.nearest) {
      if (atDecimas[k] >= far) break;
      total += 1 - atDecimas[k] / far;
    }
    for (const k of carriage.nearest) {
      const share = atDecimas[k] < far ? (units * (1 - atDecimas[k] / far)) / total : 0;
      if (share < 0.01) break;
      this.addDemand(pack.markets[k], good, share);
    }
  }

  /** Average price over a lot as it moves the price, units negative on selling */
  private getLotPrice(market: Market, good: Good, units: number): number {
    return this.lotPrice(this.getMarketGood(market, good).price, market, good, units);
  }

  private lotPrice(price: number, market: Market, good: Good, units: number): number {
    const day = this.days[market.i];
    const depth = day?.depth[good.i];
    if (!depth || Math.abs(units) < 1e-9) return price;
    const growth =
      units > 0
        ? averageGrowth(units / (depth + (day.demand[good.i] || 0)), PRICE_CURVE)
        : averageGrowth(-units / (depth + (day.supply[good.i] || 0)), -PRICE_CURVE);
    return minmax(price * growth, good.value * PRICE_FLOOR_FACTOR, good.value * PRICE_CEILING_FACTOR);
  }

  /** Units the market expects to sell a day in a run; unlimited outside it */
  getDepth(market: Market, good: Good): number {
    return this.days[market.i]?.depth[good.i] ?? Infinity;
  }

  signalShortage(market: Market, good: Good, units: number) {
    if (units > 0.01) this.addDemand(market, good, units);
  }

  /** Takes units at the lot's price; the rural share pays rural people, less the center's margin */
  private takeStock(market: Market, good: Good, units: number, price: number) {
    const marketGood = this.getMarketGood(market, good);
    const day = this.days[market.i];
    if (day && marketGood.stock > 0) {
      const fromRural = Math.min(day.rural[good.i] || 0, (units * (day.rural[good.i] || 0)) / marketGood.stock);
      if (fromRural > 0) {
        day.rural[good.i] -= fromRural;
        const earned = fromRural * this.customerSellPrice(market, price);
        const landTax = earned * (day.landTaxRate || 0);
        day.cash += earned - landTax;
        day.income += earned;
        day.landTaxPaid = (day.landTaxPaid || 0) + landTax;
        if (landTax > 0 && day.ruralValueTotal && day.ruralValueByState) {
          const totalVal = day.ruralValueTotal;
          day.ruralValueByState.forEach((value, stateId) => {
            if (!stateId || value <= 0) return;
            const part = earned * (value / totalVal) * Taxes.getLandTaxRate(stateId);
            if (part > 0) this.taxes[stateId] = (this.taxes[stateId] || 0) + part;
          });
        }
        const margin = fromRural * price * Markets.getMarginRate(market);
        this.payMarginAmount(market, margin);
        day.margin += margin;
        if (day.liquidity !== undefined) {
          day.liquidity = Math.max(0, day.liquidity - earned);
          this.bumpLiquidity(market.i);
        }
      }
    }
    this.trade(market, good, rn(Math.max(0, marketGood.stock - units), 2), units, 0);
  }

  /** Rural people spend earnings, less savings, land tax and poll tax, at their market up to their wants */
  spendRural(market: Market) {
    const day = this.days[market.i];
    if (!day) return;
    const pollTax = day.pollTaxDue.reduce((total, due) => total + (due || 0), 0);
    const netIncome = day.income - (day.landTaxPaid || 0);
    const budget = Math.min(day.cash, Math.min((1 - SAVINGS_RATE) * netIncome, netIncome - pollTax) - day.spent);
    if (budget <= 0.01) return;
    const landShare = day.income > 0 ? Math.min(0.25, (day.landTaxPaid || 0) / day.income + 0.08) : 0.08;
    const wantShares = blendStrataWantShares({ peasants: 1 - landShare, elites: landShare });
    const runDemandGoods = this.run?.demandGoods;
    const runCoveragePairs = this.run?.coveragePairs;
    const runTerms = this.run?.runTerms;
    DEMAND_PRIORITY.forEach((category, categoryIndex) => {
      let money = budget * wantShares[category];
      const room = (good: Good) =>
        (day.ruralPeople * DEMAND_TARGET_FACTORS[category] * WANT_LIMITS[category] -
          (day.covered[categoryIndex] || 0)) /
        good.demandCoverage![category]!;
      const offers = (
        runDemandGoods?.[categoryIndex] ?? options.map.goods.filter(good => good.demandCoverage?.[category])
      ).map(good => ({
        good,
        price: this.customerBuyPrice(market, this.getMarketGood(market, good).price)
      }));
      const purchase = (good: Good, spend: number) => {
        const wanted = Math.min(market.goods[good.i].stock, room(good));
        const atOpen = Math.min(wanted, spend / this.customerBuyPrice(market, market.goods[good.i].price));
        // the smaller lot moves the price less, so it stays within the spend
        const units = Math.min(atOpen, spend / this.customerBuyPrice(market, this.getLotPrice(market, good, atOpen)));
        if (spend <= 0.01 || units < 0.01) return;
        const lot = this.getLotPrice(market, good, units);
        const cost = units * this.customerBuyPrice(market, lot);
        money -= cost;
        day.cash -= cost;
        day.spent += cost;
        day.bought[good.i] = (day.bought[good.i] || 0) + units;
        const pairs = runCoveragePairs?.[good.i];
        if (pairs) {
          for (let p = 0; p < pairs.length; p++) {
            const [idx, share] = pairs[p];
            day.covered[idx] = (day.covered[idx] || 0) + units * share;
          }
        } else {
          for (const [other, share] of Object.entries(good.demandCoverage!)) {
            const i = DEMAND_PRIORITY.indexOf(other as DemandCategory);
            day.covered[i] = (day.covered[i] || 0) + units * (share || 0);
          }
        }
        const margin = units * lot * Markets.getMarginRate(market);
        this.payMarginAmount(market, margin);
        day.margin += margin;
        if (day.liquidity !== undefined) {
          day.liquidity += units * this.customerBuyPrice(market, lot);
          this.bumpLiquidity(market.i);
        }
        this.takeStock(market, good, units, lot);
      };
      // goods out of stock turn them away, which is demand too
      const shares = getVarietyShares(offers.map(({ good, price }) => price / good.demandCoverage![category]!));
      const total = money;
      offers.forEach(({ good, price }, k) => {
        const spend = Math.min(money, total * shares[k]);
        if (market.goods[good.i].stock > 0.01) purchase(good, spend);
        else this.signalShortage(market, good, Math.min(spend / price, room(good)));
      });
      const stocked = offers
        .filter(({ good }) => market.goods[good.i].stock > 0.01)
        .sort((a, b) => a.price / a.good.demandCoverage![category]! - b.price / b.good.demandCoverage![category]!);
      for (const { good } of stocked) {
        if (money <= 0.01) break;
        purchase(good, money);
      }

      if (category === "food" && money > 0.01 && pack.markets.length > 1) {
        const centerBurg = pack.burgs[market.centerBurgId];
        if (!centerBurg?.i || centerBurg.removed) return;
        const terms = runTerms ?? this.getTradeTerms();
        const external = (
          runDemandGoods?.[categoryIndex] ?? options.map.goods.filter(g => (g.demandCoverage?.food || 0) > 0)
        )
          .map(g => ({ good: g, quote: this.quoteSource(centerBurg, g, terms) }))
          .filter((entry): entry is { good: Good; quote: SourceQuote } =>
            Boolean(entry.quote && entry.quote.stock > 0.01)
          )
          .sort(
            (a, b) => a.quote.buyPrice / a.good.demandCoverage!.food! - b.quote.buyPrice / b.good.demandCoverage!.food!
          );

        for (const { good, quote } of external) {
          if (money <= 0.01) break;
          const cap = Math.min(quote.stock, room(good));
          const atOpen = Math.min(cap, affordable(money, quote.buyPrice));
          if (atOpen < 0.01) continue;
          const openLot = this.getLotPrice(quote.source, good, atOpen);
          const openCosts = terms(quote.source, market, good, openLot);
          if (!openCosts) continue;
          const openDoor = this.priceAtDoor(
            this.customerBuyPrice(quote.source, openLot),
            openCosts.taxPerUnit,
            openCosts.tariffPerUnit,
            quote.carriage
          );
          const units = rn(Math.min(atOpen, affordable(money, openDoor)), 2);
          if (units < 0.01) continue;
          const lot = this.getLotPrice(quote.source, good, units);
          const costs = terms(quote.source, market, good, lot);
          if (!costs) continue;
          const price = this.priceAtDoor(
            this.customerBuyPrice(quote.source, lot),
            costs.taxPerUnit,
            costs.tariffPerUnit,
            quote.carriage
          );
          const cost = units * price;
          if (cost > money + 0.01) continue;

          money -= cost;
          day.cash -= cost;
          day.spent += cost;
          day.bought[good.i] = (day.bought[good.i] || 0) + units;
          const pairs = runCoveragePairs?.[good.i];
          if (pairs) {
            for (let p = 0; p < pairs.length; p++) {
              const [idx, share] = pairs[p];
              day.covered[idx] = (day.covered[idx] || 0) + units * share;
            }
          } else {
            for (const [other, share] of Object.entries(good.demandCoverage!)) {
              const idx = DEMAND_PRIORITY.indexOf(other as DemandCategory);
              day.covered[idx] = (day.covered[idx] || 0) + units * (share || 0);
            }
          }
          const trade: Transaction = {
            units,
            price,
            tax: rn(costs.taxPerUnit * units, 2),
            tariff: rn(costs.tariffPerUnit * units, 2),
            carriage: rn(quote.carriage, 2)
          };
          this.recordDeal(centerBurg.i, quote.source.i, good.i, DEAL_KINDS.input, trade);
          this.payMargin(quote.source, DEAL_KINDS.input, trade);
          const srcDay = this.days[quote.source.i];
          if (srcDay?.liquidity !== undefined) {
            srcDay.liquidity += units * this.customerBuyPrice(quote.source, lot);
            this.bumpLiquidity(quote.source.i);
          }
          this.takeStock(quote.source, good, units, lot);
        }
      }
    });
  }

  /** The share of their poll tax rural people can pay from what they kept */
  private getPollTaxShare(day: MarketDay): number {
    const due = day.pollTaxDue.reduce((total, amount) => total + (amount || 0), 0);
    return due > 0 ? Math.min(1, Math.max(0, day.cash) / due) : 0;
  }

  /** Rural poll tax, paid before the last orders so the states can spend it; returns it by state */
  settleRuralPollTax(): number[] {
    const paid: number[] = [];
    for (const market of pack.markets) {
      const day = this.days[market.i];
      if (!day) continue;
      const share = this.getPollTaxShare(day);
      day.pollTaxShare = share;
      day.pollTaxDue.forEach((owed, stateId) => {
        if (owed) paid[stateId] = (paid[stateId] || 0) + owed * share;
      });
    }
    return paid;
  }

  /** The best market to sell at, after carriage, export duty and the importer's tariff; none under an embargo */
  getOutlet(burg: Burg, good: Good, terms = this.getTradeTerms()): Outlet | null {
    const { atDecimas, atFactors, ownAt, nearestOther } = this.getCarriage(burg);
    const own = Markets.ofBurg(burg);
    const ownState = Markets.getState(own);
    const baseExportRate = Taxes.getExportDuty(ownState);
    const ownInfl = ownState ? pack.states?.[ownState]?.economy?.inflation || 0 : 0;
    const ownInflPenalty = ownInfl > 0 ? 1 / (1 + ownInfl * 0.5) : 1;
    const { rows, sellPrices, bySell } = this.getBook(good);
    const markets = pack.markets;
    const leastCarriage = nearestOther * good.carriage;
    let best: Market | null = null;
    let bestPrice = -Infinity;
    let bestCarriage = 0;
    let bestAt = Infinity; // an equal price goes to the market first in pack.markets
    // its own market first: it pays no import carriage, so the others can be cut off by their least
    for (let rank = ownAt < 0 ? 0 : -1; rank < bySell.length; rank++) {
      const at = rank < 0 ? ownAt : bySell[rank];
      if (rank >= 0) {
        if (at === ownAt) continue;
        if (best && sellPrices[at] - leastCarriage < bestPrice) break; // carriage and tariffs only lower the rest
      }
      const distance = atDecimas[at];
      if (distance === Infinity) continue;
      const carriage = distance * good.carriage * atFactors[at];
      const beforeTariff = sellPrices[at] - carriage;
      if (best && beforeTariff < bestPrice) continue; // a tariff only lowers it
      const market = markets[at];
      const tariff = this.getSaleTariff(own, market, good, rows[at].price, terms);
      if (tariff === null) continue;
      if (this.run) {
        const tariffRate = rows[at].price > 0 ? tariff / rows[at].price : 0;
        if (this.getSellable(market, good, carriage, tariffRate) < 0.01) continue;
      }
      const marketState = this.marketStates?.[at] ?? Markets.getState(market);
      const isForeign = Boolean(own && own !== market && Taxes.isForeign(ownState, marketState));
      const exportRate =
        baseExportRate && isForeign ? TradeDiplomacy.getEffectiveExportDuty(ownState, marketState, baseExportRate) : 0;
      const inflPenalty = isForeign ? ownInflPenalty : 1;
      const price = (beforeTariff - tariff - exportRate * rows[at].price) * inflPenalty;
      if (!best || price > bestPrice || (price === bestPrice && at < bestAt))
        [best, bestPrice, bestCarriage, bestAt] = [market, price, carriage, at];
    }
    return best && { market: best, price: bestPrice, carriage: bestCarriage };
  }

  /** Per-unit tariff another state's market levies on goods from the burg's; null under an embargo */
  private getSaleTariff(own: Market | undefined, market: Market, good: Good, price: number, terms: TradeTerms) {
    if (!own || own === market) return 0;
    return terms(own, market, good, price)?.tariffPerUnit ?? null;
  }

  /** Prices at the burg's door: buying adds sales tax and carriage, selling pays carriage */
  quoteMarket(
    market: Market,
    goodId: number,
    burg: Burg
  ): { stock: number; buyPrice: number; sellPrice: number; carriage: number } {
    const good = Goods.get(goodId);
    if (!good) return { stock: 0, buyPrice: 0, sellPrice: 0, carriage: 0 };
    const row = this.getMarketGood(market, good);
    const carriage = this.getTransport(market, burg, good);
    return {
      stock: row.stock,
      buyPrice: this.priceAtDoor(
        this.customerBuyPrice(market, row.price),
        this.getSalesTaxPerUnit(market, row.price),
        0,
        carriage
      ),
      sellPrice: rn(Math.max(0, this.customerSellPrice(market, row.price) - carriage), 2),
      carriage
    };
  }

  /** What a unit fetches at the burg's door and the carriage in it */
  quoteSale(market: Market, good: Good, burg: Burg): { sellPrice: number; carriage: number } {
    const carriage = this.getTransport(market, burg, good);
    const sellPrice = rn(
      Math.max(0, this.customerSellPrice(market, this.getMarketGood(market, good).price) - carriage),
      2
    );
    return { sellPrice, carriage };
  }

  /** A door price as a lot's, units negative on selling: the market's part moves, carriage stays */
  atLot(doorPrice: number, carriage: number, market: Market, good: Good, units: number): number {
    const price = market.goods[good.i]?.price;
    if (!price) return doorPrice;
    const factor = this.lotPrice(price, market, good, units) / price;
    const fixed = units < 0 ? -carriage : carriage;
    return (doorPrice - fixed) * factor + fixed;
  }

  private priceAtDoor(withMargin: number, tax: number, tariff: number, carriage: number): number {
    return rn(withMargin + tax + tariff + carriage, 2);
  }

  measureRoutes(opts?: { reuseRoutes?: boolean }): void {
    const decima = getDecima() || 1;
    let maxGoodDecimas = 0;
    for (const g of options.map?.goods ?? []) {
      if (g.carriage > 0) maxGoodDecimas = Math.max(maxGoodDecimas, (g.value * PRICE_CEILING_FACTOR) / g.carriage);
    }
    const maxCost = maxGoodDecimas > 0 ? Math.min(Math.max(MAX_DECIMAS * 2.5, maxGoodDecimas), 30) * decima : Infinity;

    if (opts?.reuseRoutes) {
      this.routeCosts = TradeRoutes.measureCached(false, maxCost);
    } else {
      this.routeCosts = null;
      this.getRouteCosts(maxCost);
    }
    this.routeCostsSource = [
      pack.cells.routes,
      pack.markets,
      Markets.revision,
      pack.burgs.length,
      Routes.revision,
      Pack.revision
    ];
    this.routeDiplomacyRev = TradeDiplomacy.revision;
    this.decima = decima;
    this.carriage = [];
    this.marketStates = Int32Array.from(pack.markets, m => Markets.getState(m));
    this.foreignCarriageCache = new Map();
  }

  /** Route costs from every market's center, measured again once routes, markets, diplomacy or burgs change */
  private getRouteCosts(maxCost = Infinity): Float32Array[] {
    if (this.carriage && this.routeCosts) return this.routeCosts; // measured for this run
    const source = [
      pack.cells.routes,
      pack.markets,
      Markets.revision,
      pack.burgs.length,
      Routes.revision,
      Pack.revision
    ];
    if (
      !this.routeCosts ||
      this.routeDiplomacyRev !== TradeDiplomacy.revision ||
      source.some((value, index) => value !== this.routeCostsSource[index])
    ) {
      this.routeCosts = TradeRoutes.measure(maxCost);
      this.routeCostsSource = source;
      this.routeDiplomacyRev = TradeDiplomacy.revision;
      this.decima = getDecima() || 1;
    }
    return this.routeCosts;
  }

  /** Ends the run: rounds prices; each market keeps its rural day and the poll tax its people paid */
  endRun(): void {
    // average prices keep 4 decimals, so units × price gives back what was paid to the cent
    for (const deal of pack.deals) {
      deal[UNITS] = rn(deal[UNITS], 2);
      deal[PRICE] = rn(deal[PRICE], 4);
      deal[TAX] = rn(deal[TAX], 2);
      deal[TARIFF] = rn(deal[TARIFF], 2);
      deal[CARRIAGE] = rn(deal[CARRIAGE], 4);
    }
    for (const market of pack.markets) {
      for (const marketGood of Object.values(market.goods)) marketGood.price = rn(marketGood.price, 2);
      const day = this.days[market.i];
      if (!day) continue;
      const bought = day.bought.flatMap((units, goodId) => (units ? [[goodId, rn(units, 2)] as [number, number]] : []));
      // every purchase took the rural share of the stock, so what is left of it is theirs
      const kept = day.rural.flatMap((units, goodId) => {
        const left = Math.min(units, market.goods[goodId]?.stock || 0);
        return left >= 0.01 ? [[goodId, rn(left, 2)] as [number, number]] : [];
      });
      const share = day.pollTaxShare ?? this.getPollTaxShare(day);
      const pollTax = day.pollTaxDue.flatMap((owed, stateId) =>
        owed ? [[stateId, rn(owed, 2), rn(owed * share, 2)] as [number, number, number]] : []
      );
      const landTax: [number, number][] = [];
      if ((day.landTaxPaid || 0) > 0 && (day.ruralValueTotal || 0) > 0 && day.ruralValueByState) {
        const totalValue = day.ruralValueTotal!;
        day.ruralValueByState.forEach((value, stateId) => {
          if (!value) return;
          const paid = rn(day.income * (value / totalValue) * Taxes.getLandTaxRate(stateId), 2);
          if (paid > 0) landTax.push([stateId, paid]);
        });
      }
      market.rural = {
        earned: rn(day.income, 2),
        spent: rn(day.spent, 2),
        bought,
        kept,
        margin: rn(day.margin, 2)
      };
      if (day.liquidity !== undefined) market.liquidity = rn(Math.max(10, day.liquidity), 2);
      if (pollTax.length) market.rural.pollTax = pollTax;
      if (landTax.length) market.rural.landTax = landTax;
    }
    this.carriage = null;
    this.marketStates = null;
    this.foreignCarriageCache = null;
    this.run = null;
  }

  /** Decimas between the market's center and the burg; Infinity with no route to another market */
  getDecimas(market: Market, burg: Burg): number {
    if (burg.i === market.centerBurgId) return 0;
    const distance = this.getRouteCosts()[market.i]?.[burg.i!] ?? Infinity;
    if (distance === Infinity && market !== Markets.ofBurg(burg)) return Infinity;
    return Math.min(distance / this.decima, MAX_DECIMAS);
  }

  /** Per-unit carriage, dearer from another state; Infinity with no route to another market */
  getTransport(market: Market, burg: Burg, good: Good): number {
    return this.carry(this.getCarriage(burg), market, good);
  }

  private carry({ decimas, factors }: Carriage, market: Market, good: Good): number {
    const distance = decimas[market.i];
    return distance === Infinity ? Infinity : distance * good.carriage * factors[market.i];
  }

  /** Decimas and carriage factors from every market to the burg, kept for the run */
  private getCarriage(burg: Burg): Carriage {
    const cached = this.carriage?.[burg.i!];
    if (cached) return cached;
    const { markets } = pack;
    const size = markets.reduce((max, market) => Math.max(max, market.i + 1), 0);
    const decimas = new Float64Array(size).fill(Infinity);
    const factors = new Float64Array(size);
    const atDecimas = new Float64Array(markets.length);
    const atFactors = new Float64Array(markets.length);
    const own = Markets.ofBurg(burg);
    const ownState = Markets.getState(own);
    let ownAt = -1;
    let nearestOther = Infinity;
    for (let at = 0; at < markets.length; at++) {
      const market = markets[at];
      const distance = this.getDecimas(market, burg);
      const foreignState = this.marketStates?.[at] ?? Markets.getState(market);
      const factor =
        own && own !== market && Taxes.isForeign(foreignState, ownState)
          ? this.getForeignCarriageFactor(ownState, foreignState)
          : 1;
      decimas[market.i] = atDecimas[at] = distance;
      factors[market.i] = atFactors[at] = factor;
      if (market === own) ownAt = at;
      else if (distance < nearestOther) nearestOther = distance;
    }
    const carriage = { decimas, factors, atDecimas, atFactors, ownAt, nearestOther };
    if (this.carriage) this.carriage[burg.i!] = carriage;
    return carriage;
  }

  private getForeignCarriageFactor(ownState: number, foreignState: number): number {
    const key = ownState * 65536 + foreignState;
    const cached = this.foreignCarriageCache?.get(key);
    if (cached !== undefined) return cached;
    const factor = this.computeForeignCarriageFactor(ownState, foreignState);
    this.foreignCarriageCache?.set(key, factor);
    return factor;
  }

  private computeForeignCarriageFactor(ownState: number, foreignState: number): number {
    if (TradeDiplomacy.sameCustomsUnion(ownState, foreignState)) return 1;
    const state = pack.states?.[ownState];
    const pactMult = TradeDiplomacy.getPactCarriageMultiplier(ownState, foreignState);
    const mult = (getDoctrineModifiers(state).importCarriageMult * pactMult) / getSubsidyBoost(state, "trade");
    return Math.max(1, IMPORT_CARRIAGE_FACTOR * mult);
  }

  getCarriageFactor(market: Market, burg: Burg): number {
    if (!this.isImportFor(market, burg)) return 1;
    const ownState = Markets.getState(Markets.ofBurg(burg));
    return this.computeForeignCarriageFactor(ownState, Markets.getState(market));
  }

  private isImportFor(market: Market, burg: Burg): boolean {
    const own = Markets.ofBurg(burg);
    return Boolean(own && own !== market && Taxes.isForeign(Markets.getState(market), Markets.getState(own)));
  }

  /** Buys from a market, its own unless a source is given, paying margin, taxes and carriage */
  buy({
    burg,
    good,
    units,
    kind,
    source = Markets.ofBurg(burg),
    terms = this.getTradeTerms(),
    budget = Infinity
  }: {
    burg: Burg;
    good: Good;
    units: number;
    kind: DealKind;
    source?: Market;
    terms?: TradeTerms;
    budget?: number;
  }): Transaction | null {
    const market = Markets.ofBurg(burg);
    const row = source?.goods[good.i];
    if (!market || !source || !row) return null;

    const carriage = this.getTransport(source, burg, good);
    if (carriage === Infinity) return null;
    const quote = (lot: number) => {
      const costs = terms(source, market, good, lot);
      return (
        costs && {
          costs,
          price: this.priceAtDoor(this.customerBuyPrice(source, lot), costs.taxPerUnit, costs.tariffPerUnit, carriage)
        }
      );
    };
    const opening = quote(row.price);
    if (!opening) return null;
    // the smaller lot the budget then buys moves the price less, so it stays within the budget
    const atOpen = Math.min(units, row.stock, affordable(budget, opening.price));
    const actualUnits = rn(
      Math.min(atOpen, affordable(budget, quote(this.getLotPrice(source, good, atOpen))!.price)),
      2
    );
    if (actualUnits < 0.01) return null;
    const lot = this.getLotPrice(source, good, actualUnits);
    const { costs, price } = quote(lot)!;

    const trade = {
      units: actualUnits,
      price,
      tax: rn(costs.taxPerUnit * actualUnits, 2),
      tariff: rn(costs.tariffPerUnit * actualUnits, 2),
      carriage: rn(carriage, 2)
    };
    this.recordDeal(burg.i!, source.i, good.i, kind, trade);
    this.payMargin(source, kind, trade);
    const srcDay = this.days[source.i];
    if (srcDay?.liquidity !== undefined) {
      srcDay.liquidity += actualUnits * this.customerBuyPrice(source, lot);
      this.bumpLiquidity(source.i);
    }

    this.takeStock(source, good, actualUnits, lot);
    if (source !== market) this.addNearerDemand(burg, source, good, actualUnits);
    return trade;
  }

  /** Own market while it stocks enough, else `cheapest`, else what its own has left; null if none */
  getSupplier(own: Market, good: Good, cheapest: () => Market | undefined): Market | null {
    const local = own.goods[good.i]?.stock || 0;
    if (local >= MIN_LOCAL_STOCK) return own;
    return cheapest() ?? (local > 0.01 ? own : null);
  }

  private getSalesTaxPerUnit(market: Market, price: number): number {
    return Taxes.getSalesTax(pack.burgs[market.centerBurgId]) * price;
  }

  /** Units sold to its own market it can take back, at what each earned; rural stock is not its */
  quoteKeep(burg: Burg, good: Good): { units: number; price: number } | null {
    const market = Markets.ofBurg(burg);
    const sale = market && this.findDeal(burg.i!, market.i, good.i, DEAL_KINDS.sale);
    if (!market || !sale) return null;

    const rural = this.days[market.i]?.rural[good.i] || 0;
    const units = Math.min(sale[UNITS], this.getMarketGood(market, good).stock - rural);
    if (units < 0.01) return null;
    return { units, price: sale[PRICE] - sale[TAX] / sale[UNITS] };
  }

  /** Takes back own sales to cover demand, as if never sold: the sale and its tax shrink */
  keep({
    burg,
    good,
    units,
    budget = Infinity
  }: {
    burg: Burg;
    good: Good;
    units: number;
    budget?: number;
  }): Transaction | null {
    const market = Markets.ofBurg(burg);
    const quote = this.quoteKeep(burg, good);
    if (!market || !quote) return null;

    const kept = rn(Math.min(units, quote.units, affordable(budget, quote.price)), 2);
    if (kept < 0.01) return null;

    const sale = this.findDeal(burg.i!, market.i, good.i, DEAL_KINDS.sale)!;
    this.payMargin(market, DEAL_KINDS.sale, { units: -kept, price: sale[PRICE], tax: 0, carriage: sale[CARRIAGE] }); // undone with the sale
    const tax = rn(sale[TAX] * (1 - kept / sale[UNITS]), 2);
    this.creditTaxes(sale, tax - sale[TAX], 0);
    sale[TAX] = tax;
    sale[UNITS] = rn(sale[UNITS] - kept, 2);
    this.recordDeal(burg.i!, market.i, good.i, DEAL_KINDS.kept, { units: kept, price: 0, tax: 0 });

    const marketGood = this.getMarketGood(market, good);
    const mDay = this.days[market.i];
    if (mDay?.liquidity !== undefined) {
      mDay.liquidity += kept * quote.price;
      this.bumpLiquidity(market.i);
    }
    this.trade(market, good, rn(Math.max(0, marketGood.stock - kept), 2), 0, -kept); // the sale undone
    return { units: kept, price: rn(quote.price, 2), tax: 0 };
  }

  /** Units the market takes before the next fetches under a cent at the burg's door or hits glut/liquidity limits */
  private getSellable(market: Market, good: Good, carriage: number, tariffRate: number): number {
    const kept = 1 - Markets.getMarginRate(market) - tariffRate; // of the market's price, what reaches the burg before carriage
    const price = this.getMarketGood(market, good).price;
    const least = kept > 0 ? (carriage + 0.01) / kept : Infinity; // the market's price at which a unit fetches a cent
    if (price <= least) return 0;
    const day = this.days[market.i];
    const depth = day?.depth[good.i];
    if (!depth) return Infinity;
    const priceLimit =
      least <= good.value * PRICE_FLOOR_FACTOR
        ? Infinity
        : (depth + (day.supply[good.i] || 0)) * ((price / least) ** (1 / PRICE_CURVE) - 1);
    if (!this.run || day.liquidity === undefined) return priceLimit;
    const glutRoom = Math.max(0, depth * GLUT_DEPTH_CAP - (market.goods[good.i]?.stock || 0));
    const unitOutlay = Math.max(0.05, this.customerSellPrice(market, price));
    const liqRoom = Math.max(depth * 0.25, day.liquidity / unitOutlay);
    return Math.min(priceLimit, glutRoom, liqRoom);
  }

  /** Public wrapper exposing remaining market absorption room for a burg selling a good */
  getSellableRoom(burg: Burg, market: Market, good: Good, terms = this.getTradeTerms()): number {
    if (!market) return 0;
    const own = Markets.ofBurg(burg);
    const tariffRate = this.getSaleTariff(own, market, good, 1, terms);
    if (tariffRate === null) return 0;
    const transport = this.getTransport(market, burg, good);
    if (transport === Infinity) return 0;
    return Math.max(0, this.getSellable(market, good, transport, tariffRate));
  }

  /** Sells to a market, its own by default, units that fetch something; null if none or embargoed */
  sell({
    burg,
    good,
    units,
    taxRate,
    market = Markets.ofBurg(burg),
    terms = this.getTradeTerms()
  }: {
    burg: Burg;
    good: Good;
    units: number;
    taxRate: number;
    market?: Market;
    terms?: TradeTerms;
  }): Transaction | null {
    if (!market || units <= 0) return null;

    const marketGood = this.getMarketGood(market, good);
    const own = Markets.ofBurg(burg);
    const tariffRate = this.getSaleTariff(own, market, good, 1, terms);
    if (tariffRate === null) return null;
    const transport = this.getTransport(market, burg, good);
    const sold = rn(Math.min(units, this.getSellable(market, good, transport, tariffRate)), 2);
    if (sold < 0.01) return null;

    const ownState = Markets.getState(own);
    const marketState = Markets.getState(market);
    const isForeign = Boolean(own && own !== market && Taxes.isForeign(ownState, marketState));
    const inflPenalty =
      isForeign && ownState && (pack.states?.[ownState]?.economy?.inflation || 0) > 0
        ? 1 / (1 + (pack.states![ownState]!.economy.inflation || 0) * 0.5)
        : 1;
    const lot = this.getLotPrice(market, good, -sold); // the lot pays its own impact
    const price = rn(this.customerSellPrice(market, lot) * inflPenalty - transport, 2);
    const exportDutyRate = isForeign ? Taxes.getEffectiveExportDuty(ownState, marketState) : 0;
    const tax = rn(sold * price * (taxRate + exportDutyRate), 2);
    const trade = { units: sold, price, tax, tariff: rn(sold * tariffRate * lot, 2), carriage: rn(transport, 2) };
    this.recordDeal(burg.i!, market.i, good.i, DEAL_KINDS.sale, trade);
    this.payMargin(market, DEAL_KINDS.sale, trade);
    const mDay = this.days[market.i];
    if (mDay?.liquidity !== undefined) {
      mDay.liquidity = Math.max(0, mDay.liquidity - sold * this.customerSellPrice(market, lot));
      this.bumpLiquidity(market.i);
    }

    this.trade(market, good, rn(marketGood.stock + sold, 2), 0, sold);
    return trade;
  }

  recordDeal(burgId: number, marketId: number, goodId: number, kind: DealKind, trade: Transaction) {
    const { tariff = 0, carriage = 0 } = trade;
    const deal = this.findDeal(burgId, marketId, goodId, kind);
    if (!deal) {
      this.dealIds.set(dealKey(burgId, marketId, goodId, kind), pack.deals.length);
      const added: Deal = [burgId, marketId, goodId, kind, trade.units, trade.price, trade.tax, tariff, carriage];
      pack.deals.push(added);
      this.creditTaxes(added, trade.tax, tariff);
      return;
    }
    this.creditTaxes(deal, trade.tax, tariff);

    const units = deal[UNITS] + trade.units;
    deal[PRICE] = (deal[UNITS] * deal[PRICE] + trade.units * trade.price) / units; // unrounded until the run ends
    deal[CARRIAGE] = (deal[UNITS] * deal[CARRIAGE] + trade.units * carriage) / units;
    deal[UNITS] = units;
    deal[TAX] += trade.tax;
    deal[TARIFF] += tariff;
  }

  /** The states' taxes so far in the run, which they spend as they come */
  private creditTaxes(deal: Deal, tax: number, tariff: number) {
    if (!tax && !tariff) return;
    const { taxState, tariffState } = Taxes.getTaxStates(deal);
    if (tax) this.taxes[taxState] = (this.taxes[taxState] || 0) + tax;
    if (tariff) this.taxes[tariffState] = (this.taxes[tariffState] || 0) + tariff;
  }

  getTaxesSoFar(stateId: number): number {
    return this.taxes[stateId] || 0;
  }

  private findDeal(burgId: number, marketId: number, goodId: number, kind: DealKind): Deal | undefined {
    if (this.dealIdsSource !== pack.deals) {
      this.dealIds = new Map(pack.deals.map(([b, m, g, k], i) => [dealKey(b, m, g, k), i]));
      this.dealIdsSource = pack.deals;
    }
    const id = this.dealIds.get(dealKey(burgId, marketId, goodId, kind));
    return id === undefined ? undefined : pack.deals[id];
  }

  /** Paid as the trade happens, so the center can spend it the same day */
  private payMargin(market: Market, kind: DealKind, trade: Transaction): void {
    this.payMarginAmount(market, Deals.marginOf(market, kind, trade));
  }

  /** To the market's center, first to the license it still owes */
  private payMarginAmount(market: Market, amount: number): void {
    const center = pack.burgs[market.centerBurgId];
    if (!center?.i || center.removed) return;
    const due = this.licenseDue[market.i] || 0;
    const toLicense = amount > 0 ? Math.min(due, amount) : 0; // a margin given back on goods kept stays with the center
    if (toLicense) this.licenseDue[market.i] = due - toLicense;
    center.treasury = (center.treasury || 0) + amount - toLicense;
  }

  /** Bills each market's center its license for the day, paid out of the margin as it comes in */
  billLicenses(): void {
    this.licenseDue = [];
    for (const market of pack.markets) if (market.feePaid) this.licenseDue[market.i] = market.feePaid;
  }

  settleLicenses(): void {
    for (const market of pack.markets) {
      const due = this.licenseDue[market.i];
      const center = pack.burgs[market.centerBurgId];
      if (due && center?.i && !center.removed) center.treasury = (center.treasury || 0) - due;
    }
    this.licenseDue = [];
  }

  /** Per-unit sales tax and any tariff from a source market to another's burg; null if embargoed */
  getTradeTerms(): TradeTerms {
    const pairs: (TradePair | null)[][] = []; // by source then buyer's market id, filled on first use

    const buildPair = (source: Market, market: Market): TradePair | null => {
      const sourceCenter = pack.burgs[source.centerBurgId];
      const marketCenter = pack.burgs[market.centerBurgId];
      if (!sourceCenter || !marketCenter) return null;
      const exporterStateId = sourceCenter.state || 0;
      const importerStateId = marketCenter.state || 0;
      return {
        taxRate: Taxes.getSalesTax(sourceCenter),
        exporterStateId,
        importerStateId,
        exportDutyRate: Taxes.getEffectiveExportDuty(exporterStateId, importerStateId),
        tariffs: []
      };
    };

    const resolvePolicy = (pair: TradePair, goodId: number): TariffRate => {
      const importerPolicy = Taxes.findTariff(pair.importerStateId, pair.exporterStateId, goodId);
      const exporterPolicy = Taxes.findTariff(pair.exporterStateId, pair.importerStateId, goodId);
      return importerPolicy === "embargo" || exporterPolicy === "embargo" ? "embargo" : importerPolicy;
    };

    return (source, market, good, price) => {
      pairs[source.i] ??= [];
      const row = pairs[source.i];
      if (row[market.i] === undefined) row[market.i] = buildPair(source, market);
      const pair = row[market.i];
      if (!pair) return null;

      let tariffRate: TariffRate = 0;
      const foreign = Taxes.isForeign(pair.exporterStateId, pair.importerStateId);
      if (foreign) {
        pair.tariffs[good.i] ??= resolvePolicy(pair, good.i);
        tariffRate = pair.tariffs[good.i];
        if (tariffRate === "embargo") return null;
      }

      return {
        taxPerUnit: (pair.taxRate + (foreign ? pair.exportDutyRate : 0)) * price,
        tariffPerUnit: tariffRate * price
      };
    };
  }

  /** Every market as a source, cheapest first, then the rest. Debug only: it prunes nothing */
  listSources(burg: Burg, good: Good, terms: TradeTerms): SourceOption[] {
    const own = Markets.ofBurg(burg);
    if (!own) return [];

    const options = pack.markets.map(source => {
      const row = source.goods[good.i];
      const stock = row?.stock ?? 0;
      const midPrice = row?.price ?? good.value;
      const carriage = this.getTransport(source, burg, good);
      const costs = terms(source, own, good, midPrice);
      const excluded = stock <= 0.01 ? "stock" : carriage === Infinity ? "route" : !costs ? "embargo" : undefined;
      const option: SourceOption = {
        market: source.i,
        stock: rn(stock, 2),
        price: this.customerBuyPrice(source, midPrice),
        tax: rn(costs?.taxPerUnit ?? 0, 2),
        tariff: rn(costs?.tariffPerUnit ?? 0, 2),
        isImport: Taxes.isForeign(Markets.getState(source), Markets.getState(own)),
        carriage: carriage === Infinity ? 0 : rn(carriage, 2),
        buyPrice: 0
      };
      if (excluded) option.excluded = excluded;
      else option.buyPrice = this.priceAtDoor(option.price, costs!.taxPerUnit, costs!.tariffPerUnit, carriage);
      return option;
    });
    return options.sort((a, b) => Number(!!a.excluded) - Number(!!b.excluded) || a.buyPrice - b.buyPrice);
  }

  /** The market a good reaches the burg cheapest from, with its stock and the burg's buy price */
  quoteSource(burg: Burg, good: Good, terms: TradeTerms): SourceQuote | null {
    const market = Markets.ofBurg(burg);
    if (!market) return null;

    const { atDecimas, atFactors, nearestOther } = this.getCarriage(burg);
    const { rows, stocked, buyPrices, byBuy, stockedCount } = this.getBook(good);
    const leastCarriage = nearestOther * good.carriage;
    const markets = pack.markets;
    let best: SourceQuote | null = null;
    let bestAt = Infinity; // an equal price goes to the market first in pack.markets
    let unseen = stockedCount; // the stocked markets still ahead: none left ends the search
    for (const at of byBuy) {
      if (!unseen) break;
      const withMargin = buyPrices[at];
      if (best && withMargin + leastCarriage > best.buyPrice + 0.006) break; // taxes and carriage only add to the rest; past 0.006 nothing rounds back to it
      if (!stocked[at]) continue;
      unseen--;
      const source = markets[at];
      if (source === market) continue;
      const distance = atDecimas[at];
      if (distance === Infinity) continue;
      const carriage = distance * good.carriage * atFactors[at];
      if (best && withMargin + carriage > best.buyPrice + 0.006) continue; // past 0.006 over the best nothing rounds back to it
      const row = rows[at];
      const costs = terms(source, market, good, row.price);
      if (!costs) continue;
      const buyPrice = this.priceAtDoor(withMargin, costs.taxPerUnit, costs.tariffPerUnit, carriage);
      if (!best || buyPrice < best.buyPrice || (buyPrice === best.buyPrice && at < bestAt)) {
        best = { source, stock: row.stock, buyPrice, carriage };
        bestAt = at;
      }
    }
    return best;
  }

  customerBuyPrice(market: Market, midPrice: number): number {
    return rn(midPrice * (1 + Markets.getMarginRate(market)), 2);
  }

  customerSellPrice(market: Market, midPrice: number): number {
    return rn(midPrice * (1 - Markets.getMarginRate(market)), 2);
  }

  /** Units a person buys of each good a day, plus what the trades making its products need */
  private collectDemand(goods: Good[]): number[] {
    const consumer: number[] = [];
    for (const category of DEMAND_PRIORITY) {
      const covering = goods.filter(good => good.demandCoverage?.[category]);
      const shares = getVarietyShares(covering.map(good => good.value / good.demandCoverage![category]!));
      covering.forEach((good, k) => {
        consumer[good.i] =
          (consumer[good.i] || 0) + (DEMAND_TARGET_FACTORS[category] * shares[k]) / good.demandCoverage![category]!;
      });
    }

    const users = new Map<number, [output: Good, amount: number][]>();
    for (const good of goods)
      for (const recipe of good.recipes || [])
        for (const [id, amount] of Object.entries(recipe)) {
          if (!users.has(+id)) users.set(+id, []);
          users.get(+id)!.push([good, amount / good.recipes!.length]);
        }

    const demand: number[] = [];
    const resolve = (good: Good, path: Set<number>): number => {
      if (demand[good.i] !== undefined) return demand[good.i];
      if (path.has(good.i)) return 0;
      path.add(good.i);
      let units = (consumer[good.i] || 0) * (1 + WANTS_ESTIMATE);
      for (const [output, amount] of users.get(good.i) || []) units += amount * resolve(output, path);
      path.delete(good.i);
      demand[good.i] = units;
      return units;
    };
    for (const good of goods) resolve(good, new Set());
    return demand;
  }

  private calculatePopulationByMarket(): number[] {
    const populationByMarket: number[] = [];
    for (const burg of pack.burgs) {
      const marketId = pack.cells.market[burg.cell];
      if (!burg.i || burg.removed || !marketId || !burg.population) continue;
      const pilgrimMult = getBurgPilgrimageBoost(burg.i).demandMult;
      populationByMarket[marketId] = (populationByMarket[marketId] || 0) + burg.population * pilgrimMult;
    }
    return populationByMarket;
  }
}

export const Trade = new TradeModule();

/** Moves a position to its place after its price moved, stepwise: a trade moves prices little */
function reorder(order: Int32Array, ranks: Int32Array, prices: Float64Array, at: number, descending: boolean): void {
  const sign = descending ? -1 : 1;
  const key = prices[at] * sign;
  let i = ranks[at];
  const move = (to: number, from: number) => {
    order[to] = order[from];
    ranks[order[to]] = to;
  };
  for (; i > 0 && prices[order[i - 1]] * sign > key; i--) move(i, i - 1);
  for (; i < order.length - 1 && prices[order[i + 1]] * sign < key; i++) move(i, i + 1);
  order[i] = at;
  ranks[at] = i;
}

/** A deal's identity as one number: burg, market and good ids are 16 bits each, the kind 3 */
function dealKey(burg: number, market: number, good: number, kind: number): number {
  return burg * 2 ** 35 + market * 2 ** 19 + good * 8 + kind;
}

/** Units the budget pays for, rounded down to the hundredth so the cost stays within it */
function affordable(budget: number, price: number): number {
  return Math.floor((budget / price) * 100 + 1e-6) / 100;
}

/** The average over t from 0 to x of (1 + t)^power */
function averageGrowth(x: number, power: number): number {
  const raised = power + 1;
  return raised ? Math.expm1(raised * Math.log1p(x)) / (raised * x) : Math.log1p(x) / x;
}
