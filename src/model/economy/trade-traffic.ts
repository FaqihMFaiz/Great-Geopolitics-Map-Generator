import { DEAL_KINDS } from "@/model/economy/deals";
import { Pack } from "@/model/graph/pack-generator";
import { rn } from "@/utils/number-utils";
import { Goods } from "./goods-generator";
import { Markets } from "./markets-generator";
import { Routes } from "./routes-generator";
import { TradeDiplomacy } from "./trade-diplomacy";
import { TradeRoutes } from "./trade-routes";

/** A route link's traffic: units of each good carried over it either way a day, by good id */
export type TrafficLink = { cells: [number, number]; goods: Map<number, number>; water: boolean };

export class TradeTrafficModule {
  private source: unknown = null; // the deals the cache describes
  private network: unknown = null; // and the route links they followed
  private routeCount = 0;
  private diplomacyRev = -1;
  private packRevision = -1;
  private marketsRev = -1;
  private routesRev = -1;
  private marketsSource: unknown = null;
  private statesSource: unknown = null;
  private links = new Map<number, TrafficLink>(); // by link key
  private transitRevenueByState: number[] = [];
  private cellTransitRevenue = new Map<number, number>();

  /** Every link that carried goods in the last run */
  getLinks(): TrafficLink[] {
    this.index();
    return [...this.links.values()];
  }

  /** The link between two neighbor cells, if it carried goods */
  get(cellA: number, cellB: number): TrafficLink | undefined {
    this.index();
    return this.links.get(this.key(cellA, cellB));
  }

  /** Daily transit toll revenue collected by each state from third-party trade crossing its land or straits */
  getTransitRevenueByState(): number[] {
    this.index();
    return this.transitRevenueByState;
  }

  /** Transit toll revenue attributed to individual bottleneck cells */
  getCellTransitRevenue(): Map<number, number> {
    this.index();
    return this.cellTransitRevenue;
  }

  private key(a: number, b: number): number {
    const count = pack.cells.h.length;
    return a < b ? a * count + b : b * count + a;
  }

  private getControllerState(cell: number): number {
    const { cells } = pack;
    const direct = cells.state?.[cell] || 0;
    if (direct > 0) return direct;
    if ((cells.h?.[cell] ?? 20) >= 20) return 0;
    const neighbors = cells.c?.[cell];
    if (!neighbors?.length) return 0;
    const counts = new Map<number, number>();
    for (const n of neighbors) {
      if ((cells.h[n] ?? 0) < 20) continue;
      const st = cells.state?.[n] || 0;
      if (st > 0) counts.set(st, (counts.get(st) || 0) + 1);
    }
    let best = 0;
    let bestCount = 0;
    let tie = false;
    for (const [st, c] of counts) {
      if (c > bestCount) {
        best = st;
        bestCount = c;
        tie = false;
      } else if (c === bestCount) {
        tie = true;
      }
    }
    return tie ? 0 : best;
  }

  /** Each deal's goods follow the cheapest route, as their carriage was priced */
  private index(): void {
    const { cells } = pack;
    const routes = pack.routes ?? [];
    if (
      this.source === pack.deals &&
      this.network === cells.routes &&
      this.routeCount === routes.length &&
      this.diplomacyRev === TradeDiplomacy.revision &&
      this.packRevision === Pack.revision &&
      this.marketsRev === Markets.revision &&
      this.routesRev === Routes.revision &&
      this.marketsSource === pack.markets &&
      this.statesSource === pack.states
    )
      return;
    this.source = pack.deals;
    this.network = cells.routes;
    this.routeCount = routes.length;
    this.diplomacyRev = TradeDiplomacy.revision;
    this.packRevision = Pack.revision;
    this.marketsRev = Markets.revision;
    this.routesRev = Routes.revision;
    this.marketsSource = pack.markets;
    this.statesSource = pack.states;
    this.links.clear();
    this.transitRevenueByState = [];
    this.cellTransitRevenue.clear();
    if (!pack.deals?.length || !routes.length || !cells.routes) return;

    const hasTolls = (pack.states ?? []).some(s => s?.i && !s.removed && (s.economy?.transitToll || 0) > 0);
    const flowsByMarket = new Map<
      number,
      Map<number, { goods: Map<number, number>; value: number; burgState: number }>
    >();
    for (const [burgId, marketId, goodId, kind, units, price] of pack.deals) {
      const burg = pack.burgs[burgId];
      const cell = burg?.cell;
      if (kind === DEAL_KINDS.kept || !units || cell === undefined) continue;
      const flows = flowsByMarket.get(marketId) ?? new Map();
      let entry = flows.get(cell);
      if (!entry) {
        entry = { goods: new Map(), value: 0, burgState: burg?.state || 0 };
        flows.set(cell, entry);
      }
      entry.goods.set(goodId, (entry.goods.get(goodId) ?? 0) + Math.abs(units));
      if (hasTolls) {
        const unitPrice = price || Goods.get(goodId)?.value || 0;
        entry.value += Math.abs(units) * unitPrice;
      }
      flowsByMarket.set(marketId, flows);
    }

    const cachedTrees = TradeRoutes.getCachedTrees();
    let graph: ReturnType<typeof TradeRoutes.buildGraph> | null = null;
    let search: ReturnType<typeof TradeRoutes.createSearch> | null = null;
    const controllerCache = hasTolls ? new Int16Array(cells.h.length).fill(-1) : null;

    for (const market of pack.markets) {
      const center = pack.burgs[market.centerBurgId];
      const flows = flowsByMarket.get(market.i);
      if (!center || !flows) continue;

      const marketState = center.state || 0;
      const tree = cachedTrees?.get(market.i);
      let pathResult = tree;
      if (!pathResult) {
        if (!graph) graph = TradeRoutes.buildGraph();
        if (!search) search = TradeRoutes.createSearch();
        pathResult = TradeRoutes.search(center.cell, -1, graph, search, marketState).search;
      }
      const { cost, prevCell, prevState } = pathResult;
      for (const [cell, entry] of flows) {
        if (cell === center.cell) continue;
        let state = cost[cell * 2] <= cost[cell * 2 + 1] ? cell * 2 : cell * 2 + 1;
        if (cost[state] === Infinity) continue;

        const transitCells = hasTolls && entry.value > 0 ? new Map<number, number>() : null;
        while (state !== -1) {
          const from = prevCell[state];
          const to = state >> 1;
          this.add(from, to, entry.goods, (state & 1) === 1);
          if (transitCells && controllerCache) {
            let st = controllerCache[to];
            if (st < 0) {
              st = this.getControllerState(to);
              controllerCache[to] = st;
            }
            if (st > 0 && st !== marketState && st !== entry.burgState && !transitCells.has(st)) {
              transitCells.set(st, to);
            }
          }
          state = prevState[state];
        }

        if (transitCells?.size) {
          for (const [transitState, bottleneckCell] of transitCells) {
            const toll = pack.states?.[transitState]?.economy?.transitToll || 0;
            if (toll <= 0) continue;
            if (
              TradeDiplomacy.sameCustomsUnion(transitState, marketState) ||
              TradeDiplomacy.sameCustomsUnion(transitState, entry.burgState) ||
              TradeDiplomacy.getTradePact(transitState, marketState) === "freeTrade" ||
              TradeDiplomacy.getTradePact(transitState, entry.burgState) === "freeTrade"
            )
              continue;
            const fee = rn(entry.value * toll, 2);
            if (fee <= 0) continue;
            this.transitRevenueByState[transitState] = rn((this.transitRevenueByState[transitState] || 0) + fee, 2);
            this.cellTransitRevenue.set(
              bottleneckCell,
              rn((this.cellTransitRevenue.get(bottleneckCell) || 0) + fee, 2)
            );
          }
        }
      }
    }
  }

  private add(from: number, to: number, goods: Map<number, number>, water: boolean): void {
    const key = this.key(from, to);
    let link = this.links.get(key);
    if (!link) {
      link = { cells: [from, to], goods: new Map(), water };
      this.links.set(key, link);
    }
    for (const [goodId, units] of goods) link.goods.set(goodId, (link.goods.get(goodId) ?? 0) + units);
  }
}

export const TradeTraffic = new TradeTrafficModule();
