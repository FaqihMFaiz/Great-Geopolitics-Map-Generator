import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { TradeTraffic } from "@/model/economy/trade-traffic";
import { Pack } from "@/model/graph/pack-generator";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";

export type ChokepointKind = "strait" | "pass" | "port" | "crossing" | "border";

export const CHOKEPOINT_KIND_LABELS: Record<ChokepointKind, () => string> = {
  strait: () => t("Maritime Strait"),
  pass: () => t("Mountain Pass"),
  port: () => t("Port Hub"),
  crossing: () => t("River Crossing"),
  border: () => t("Border Gate")
};

export type Chokepoint = {
  cell: number;
  kind: ChokepointKind;
  name: string;
  x: number;
  y: number;
  controllerStateId: number;
  tradeValue: number;
  worldShare: number;
  transitTollRevenue: number;
  topGoods: { goodId: number; name: string; value: number }[];
};

type CellTraffic = {
  linkValueSum: number;
  linksCount: number;
  hasWater: boolean;
  hasLand: boolean;
  borderCrossing: boolean;
  goods: Map<number, number>;
};

class ChokepointsModule {
  private source: unknown = null;
  private network: unknown = null;
  private diplomacyRev = -1;
  private packRevision = -1;
  private marketsRev = -1;
  private routesRev = -1;
  private marketsSource: unknown = null;
  private statesSource: unknown = null;
  private list: Chokepoint[] = [];

  getAll(limit = 20): Chokepoint[] {
    this.index();
    return this.list.slice(0, limit);
  }

  ofState(stateId: number, limit = 10): Chokepoint[] {
    if (!stateId) return [];
    this.index();
    return this.list.filter(cp => cp.controllerStateId === stateId).slice(0, limit);
  }

  private index(): void {
    const { cells } = pack;
    if (
      this.source === pack.deals &&
      this.network === cells.routes &&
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
    this.diplomacyRev = TradeDiplomacy.revision;
    this.packRevision = Pack.revision;
    this.marketsRev = Markets.revision;
    this.routesRev = Routes.revision;
    this.marketsSource = pack.markets;
    this.statesSource = pack.states;
    this.list = [];

    const links = TradeTraffic.getLinks();
    if (!links.length) return;

    const perCell = new Map<number, CellTraffic>();

    const touch = (cell: number, linkVal: number, water: boolean, border: boolean, goods: Map<number, number>) => {
      let stats = perCell.get(cell);
      if (!stats) {
        stats = {
          linkValueSum: 0,
          linksCount: 0,
          hasWater: false,
          hasLand: false,
          borderCrossing: false,
          goods: new Map()
        };
        perCell.set(cell, stats);
      }
      stats.linkValueSum += linkVal;
      stats.linksCount++;
      if (water) stats.hasWater = true;
      else stats.hasLand = true;
      if (border) stats.borderCrossing = true;
      for (const [goodId, units] of goods) {
        const val = units * (Goods.get(goodId)?.value || 0);
        if (val > 0) stats.goods.set(goodId, (stats.goods.get(goodId) || 0) + val);
      }
    };

    for (const link of links) {
      let linkValue = 0;
      for (const [goodId, units] of link.goods) linkValue += units * (Goods.get(goodId)?.value || 0);
      if (linkValue <= 0) continue;
      const [a, b] = link.cells;
      const sA = cells.state?.[a] || 0;
      const sB = cells.state?.[b] || 0;
      const border = !link.water && sA > 0 && sB > 0 && sA !== sB;
      touch(a, linkValue, link.water, border, link.goods);
      touch(b, linkValue, link.water, border, link.goods);
    }

    // Total routed trade value counted once per deal (not summed per route hop)
    let totalRoutedValue = 0;
    for (const [burgId, marketId, goodId, kind, units] of pack.deals ?? []) {
      if (kind === DEAL_KINDS.kept || !units) continue;
      const burgCell = pack.burgs?.[burgId]?.cell;
      const market = Markets.get(marketId);
      const centerCell = market ? pack.burgs?.[market.centerBurgId]?.cell : undefined;
      if (burgCell === undefined || centerCell === undefined || burgCell === centerCell) continue;
      totalRoutedValue += Math.abs(units) * (Goods.get(goodId)?.value || 0);
    }
    if (totalRoutedValue <= 0) return;

    const tollByCell = TradeTraffic.getCellTransitRevenue();
    const candidatesByKind = new Map<ChokepointKind, Map<number, Chokepoint>>();

    for (const [cell, stats] of perCell) {
      const kind = this.classify(cell, stats);
      if (!kind) continue;
      const controllerStateId = this.getController(cell, kind);
      const tradeValue = rn(stats.linksCount >= 2 ? stats.linkValueSum / 2 : stats.linkValueSum, 2);
      if (tradeValue <= 0) continue;

      const topGoods = [...stats.goods.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([goodId, value]) => ({
          goodId,
          name: Goods.get(goodId)?.name ?? `#${goodId}`,
          value: rn(stats.linksCount >= 2 ? value / 2 : value, 2)
        }));

      const [x, y] = this.getPoint(cell);
      const byCell = candidatesByKind.get(kind) ?? new Map<number, Chokepoint>();
      candidatesByKind.set(kind, byCell);
      byCell.set(cell, {
        cell,
        kind,
        name: this.buildName(cell, kind, controllerStateId),
        x,
        y,
        controllerStateId,
        tradeValue,
        worldShare: 0,
        transitTollRevenue: rn(tollByCell.get(cell) || 0, 2),
        topGoods
      });
    }

    // Group adjacent candidates of the same kind into connected corridor components so long chains collapse to 1 entry
    const clustered: Chokepoint[] = [];
    for (const byCell of candidatesByKind.values()) {
      const visited = new Set<number>();
      for (const start of byCell.keys()) {
        if (visited.has(start)) continue;
        const queue = [start];
        visited.add(start);
        const component: Chokepoint[] = [];
        for (let i = 0; i < queue.length; i++) {
          const cur = queue[i];
          const cp = byCell.get(cur);
          if (cp) component.push(cp);
          for (const next of cells.c?.[cur] ?? []) {
            if (!visited.has(next) && byCell.has(next)) {
              visited.add(next);
              queue.push(next);
            }
          }
        }
        if (!component.length) continue;
        component.sort(
          (a, b) =>
            b.tradeValue - a.tradeValue ||
            b.transitTollRevenue - a.transitTollRevenue ||
            Number(Boolean(cells.burg?.[b.cell])) - Number(Boolean(cells.burg?.[a.cell]))
        );
        const rep = component[0];
        const totalToll = component.reduce((sumToll, cp) => sumToll + cp.transitTollRevenue, 0);
        rep.transitTollRevenue = rn(totalToll, 2);
        clustered.push(rep);
      }
    }

    clustered.sort((a, b) => b.tradeValue - a.tradeValue);

    // Second-pass spatial merge + same-corridor coastal narrows deduplication
    const spacing = typeof grid !== "undefined" && grid?.spacing ? grid.spacing : 10;
    const minDistSq = Math.max(35, spacing * 4) ** 2;
    for (const item of clustered) {
      const near = this.list.find(kept => {
        if (kept.kind !== item.kind) return false;
        const dx = kept.x - item.x;
        const dy = kept.y - item.y;
        if (dx * dx + dy * dy <= minDistSq) return true;
        // Merge duplicate unnamed fallback straits carrying the exact same trade stream
        if (
          kept.controllerStateId === item.controllerStateId &&
          kept.name === item.name &&
          Math.abs(kept.tradeValue - item.tradeValue) <= Math.max(1, kept.tradeValue * 0.02)
        )
          return true;
        return false;
      });
      if (near) {
        near.transitTollRevenue = rn(near.transitTollRevenue + item.transitTollRevenue, 2);
        continue;
      }
      item.worldShare = rn(Math.min(100, (item.tradeValue / totalRoutedValue) * 100), 1);
      this.list.push(item);
    }
  }

  private classify(cell: number, stats: CellTraffic): ChokepointKind | null {
    const { cells, burgs } = pack;
    const h = cells.h?.[cell] ?? 20;
    const neighbors = cells.c?.[cell] ?? [];

    if (h < 20) {
      const landNeighbors = neighbors.filter(n => (cells.h?.[n] ?? 0) >= 20);
      if (landNeighbors.length < 2) return null;
      if (landNeighbors.length >= Math.ceil(neighbors.length / 2)) return "strait";
      for (let i = 0; i < landNeighbors.length; i++) {
        const a = landNeighbors[i];
        const neighborsA = cells.c?.[a];
        for (let j = i + 1; j < landNeighbors.length; j++) {
          const b = landNeighbors[j];
          if (cells.f && cells.f[a] !== cells.f[b]) return "strait";
          if (neighborsA && !neighborsA.includes(b)) return "strait";
        }
      }
      return null;
    }

    const burgId = cells.burg?.[cell] || 0;
    const burg = burgId ? burgs?.[burgId] : undefined;
    if (burg && !burg.removed && burg.port && stats.hasWater) return "port";
    if (stats.borderCrossing) return "border";
    if (h >= 55 || (h >= 45 && stats.linksCount <= 2)) return "pass";
    if ((cells.r?.[cell] ?? 0) > 0 && stats.hasLand) return "crossing";
    return null;
  }

  private getController(cell: number, kind: ChokepointKind): number {
    const { cells } = pack;
    const direct = cells.state?.[cell] || 0;
    if (direct > 0) return direct;
    if (kind !== "strait") return 0;

    const counts = new Map<number, number>();
    for (const n of cells.c?.[cell] ?? []) {
      if ((cells.h?.[n] ?? 0) < 20) continue;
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

  private getPoint(cell: number): [number, number] {
    const burgId = pack.cells.burg?.[cell] || 0;
    const burg = burgId ? pack.burgs?.[burgId] : undefined;
    if (burg && !burg.removed) return [burg.x, burg.y];
    const p = pack.cells.p?.[cell];
    return p ? [p[0], p[1]] : [0, 0];
  }

  private buildName(cell: number, kind: ChokepointKind, controllerStateId: number): string {
    const burgId = pack.cells.burg?.[cell] || 0;
    const burg = burgId ? pack.burgs?.[burgId] : undefined;
    if (burg?.name) return burg.name;

    const provinceId = pack.cells.province?.[cell] || 0;
    const province = provinceId ? pack.provinces?.[provinceId] : undefined;
    if (province?.name) return `${province.name} ${CHOKEPOINT_KIND_LABELS[kind]()}`;

    const neighborBurgId = (pack.cells.c?.[cell] ?? []).map(n => pack.cells.burg?.[n] || 0).find(id => id > 0);
    const neighborBurg = neighborBurgId ? pack.burgs?.[neighborBurgId] : undefined;
    if (neighborBurg?.name)
      return t("{{kind}} near {{place}}", { kind: CHOKEPOINT_KIND_LABELS[kind](), place: neighborBurg.name });

    const state = controllerStateId ? pack.states?.[controllerStateId] : undefined;
    if (state?.name) return `${state.name} ${CHOKEPOINT_KIND_LABELS[kind]()}`;
    return `${CHOKEPOINT_KIND_LABELS[kind]()} #${cell}`;
  }
}

export const Chokepoints = new ChokepointsModule();
