import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Infrastructure } from "@/model/economy/infrastructure";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import type { Point } from "@/model/graph/voronoi";
import { getDecima } from "@/model/units";
import { FlatQueue } from "@/utils/flat-queue";
import { rn } from "@/utils/number-utils";

const WATER_COST = 0.2; // per map unit; land travel costs 1
const SWITCH_SPACINGS = 4; // loading between land and water at a port, in cell spacings
const LANDING_SPACINGS = 40; // loading anywhere else a road meets a river route: taken only when there is no other way

/** A search over the route network; states are `cell * 2`, plus 1 when arriving by water */
export type CachedRouteTree = { cost: Float64Array; prevCell: Int32Array; prevState: Int32Array };
type RouteSearch = CachedRouteTree;
type InfraMults = { roadMult: Float64Array; trailMult: Float64Array; portMult: Float64Array };

/** The network as flat arrays: each cell's links from `offsets[cell]`, with their cost and mode */
type RouteGraph = {
  offsets: Int32Array;
  targets: Int32Array;
  costs: Float64Array;
  water: Uint8Array;
  paved: Uint8Array;
  isPort: Uint8Array; // by cell
  cellState: ArrayLike<number>;
  switchCost: number;
  landingCost: number;
};

/** Travel over routes, for prices and the animation: goods pay for the path they are drawn along */
export class TradeRoutesModule {
  private cachedCosts: Float32Array[] | null = null;
  private cachedTrees = new Map<number, CachedRouteTree>();
  private cachedSources: unknown[] = [];
  private cachedFingerprint = "";
  private cachedTrafficFingerprint = "";
  private cachedMaxCost = Infinity;

  private getRouteFingerprint(includeInfra = true): string {
    const decima = typeof options !== "undefined" && options?.map?.graph ? getDecima() : 0;
    const spacing = typeof grid !== "undefined" ? (grid?.spacing ?? 0) : 0;
    let portChecksum = 0;
    for (const b of pack.burgs ?? []) {
      if (b?.i && !b.removed && b.port) portChecksum += b.i;
    }
    const piracyParts: string[] = [];
    for (const s of EconomicShocks.getActive()) {
      if (s.type === "maritimePiracy") piracyParts.push(`${s.id}:${s.severity}:${s.waterFeatureId ?? 0}`);
    }
    const stateParts: string[] = [];
    for (const s of pack.states ?? []) {
      if (!s?.i || s.removed) continue;
      let enemies = "";
      if (s.diplomacy) {
        for (let idx = 1; idx < s.diplomacy.length; idx++) {
          if (s.diplomacy[idx] === "Enemy") enemies += `,${idx}`;
        }
      }
      const infra =
        includeInfra && typeof Infrastructure?.getStateLevel === "function"
          ? rn(Infrastructure.getStateLevel(s.i), 2)
          : 0;
      stateParts.push(
        `${s.i}:${infra}:${s.economy?.transitToll || 0}:${s.cells || 0}:${s.provinces?.length || 0}:${enemies}`
      );
    }
    return [
      pack.routes?.length ?? 0,
      Routes?.revision ?? 0,
      Markets?.revision ?? 0,
      pack.burgs?.length ?? 0,
      TradeDiplomacy?.revision ?? 0,
      spacing,
      decima,
      portChecksum,
      piracyParts.join(","),
      stateParts.join("|")
    ].join("#");
  }

  private isCacheValid(fp = this.getRouteFingerprint(), expectedFp = this.cachedFingerprint): boolean {
    if (!this.cachedCosts || fp !== expectedFp) return false;
    const sources = [pack.cells?.routes, pack.markets, pack.states, pack.cells?.state];
    return sources.every((v, i) => v === this.cachedSources[i]);
  }

  getCachedTrees(): Map<number, CachedRouteTree> | null {
    if (!this.cachedTrees.size || !this.isCacheValid(this.getRouteFingerprint(false), this.cachedTrafficFingerprint))
      return null;
    return this.cachedTrees;
  }

  /** Cheapest travel from a cell; with an end cell, stops there and returns its state, else -1 */
  search(
    startCell: number,
    endCell = -1,
    graph = this.buildGraph(),
    search = this.createSearch(),
    originState = 0,
    infraMults?: InfraMults,
    maxCost = Infinity
  ) {
    const { offsets, targets, costs, water, paved, isPort, cellState, switchCost, landingCost } = graph;
    const { cost, prevCell, prevState } = search;
    cost.fill(Infinity);
    cost[startCell * 2] = 0;
    cost[startCell * 2 + 1] = 0;
    const queue = new FlatQueue();

    const stateCount = pack.states?.length || 0;
    let blocked: Uint8Array | null = null;
    let tollMult: Float64Array | null = null;
    let roadMult: Float64Array | null =
      infraMults && infraMults.roadMult.length >= stateCount ? infraMults.roadMult : null;
    let trailMult: Float64Array | null =
      infraMults && infraMults.trailMult.length >= stateCount ? infraMults.trailMult : null;
    let portMult: Float64Array | null =
      infraMults && infraMults.portMult.length >= stateCount ? infraMults.portMult : null;
    if (originState > 0 && stateCount > 0) {
      blocked = new Uint8Array(stateCount);
      tollMult = new Float64Array(stateCount).fill(1);
      if (!roadMult || !trailMult || !portMult) {
        roadMult = new Float64Array(stateCount).fill(1);
        trailMult = new Float64Array(stateCount).fill(1);
        portMult = new Float64Array(stateCount).fill(1);
        for (let s = 1; s < stateCount; s++) {
          roadMult[s] = Infrastructure.getRoadCostMultiplier(s, true);
          trailMult[s] = Infrastructure.getRoadCostMultiplier(s, false);
          portMult[s] = Infrastructure.getPortSwitchMultiplier(s);
        }
      }
      for (let s = 1; s < stateCount; s++) {
        if (s === originState) continue;
        if (TradeDiplomacy.isTransitBlocked(originState, s)) blocked[s] = 1;
        const toll = pack.states?.[s]?.economy?.transitToll || 0;
        if (
          toll > 0 &&
          !TradeDiplomacy.sameCustomsUnion(originState, s) &&
          TradeDiplomacy.getTradePact(originState, s) !== "freeTrade"
        ) {
          tollMult[s] = 1 + toll * 2;
        }
      }
    }

    const visit = (from: number, fromState: number, link: number, baseCost: number) => {
      const isWater = water[link] === 1;
      const nextCell = targets[link];
      const nextState = !isWater && originState > 0 ? cellState[nextCell] || 0 : 0;
      if (nextState > 0 && nextState !== originState) {
        if (blocked?.[nextState] && nextCell !== endCell) return;
      }
      const switching = fromState !== -1 && isWater !== ((fromState & 1) === 1);
      let linkCost = costs[link];
      if (!isWater && originState > 0) {
        const landState = nextState || cellState[from] || 0;
        if (landState > 0 && roadMult && trailMult) {
          linkCost *= paved[link] ? (roadMult[landState] ?? 1) : (trailMult[landState] ?? 1);
        }
        if (nextState > 0 && nextState !== originState && tollMult) {
          linkCost *= tollMult[nextState] || 1;
        }
      }
      let switchFee = 0;
      if (switching) {
        if (isPort[from]) {
          const portState = originState > 0 ? cellState[from] || 0 : 0;
          switchFee = switchCost * (portState > 0 && portMult ? (portMult[portState] ?? 1) : 1);
        } else {
          switchFee = landingCost;
        }
      }
      const total = baseCost + linkCost + switchFee;
      const state = nextCell * 2 + (isWater ? 1 : 0);
      if (total > maxCost || total >= cost[state]) return;
      cost[state] = total;
      prevCell[state] = from;
      prevState[state] = fromState;
      queue.push(state, total);
    };

    for (let link = offsets[startCell]; link < offsets[startCell + 1]; link++) visit(startCell, -1, link, 0);

    while (queue.length) {
      const stateCost = queue.peekValue();
      const state = queue.pop();
      if (stateCost > maxCost) break;
      if (stateCost > cost[state]) continue;

      const cell = state >> 1;
      if (cell === endCell) return { search, endState: state };
      for (let link = offsets[cell]; link < offsets[cell + 1]; link++) visit(cell, state, link, stateCost);
    }

    return { search, endState: -1 };
  }

  /** Cost from each market's center to every burg, by market then burg id; Infinity with no route */
  measure(maxCost = Infinity): Float32Array[] {
    const graph = this.buildGraph();
    const search = this.createSearch();
    const stateCount = pack.states?.length || 0;
    const roadMult = new Float64Array(stateCount).fill(1);
    const trailMult = new Float64Array(stateCount).fill(1);
    const portMult = new Float64Array(stateCount).fill(1);
    for (let s = 1; s < stateCount; s++) {
      roadMult[s] = Infrastructure.getRoadCostMultiplier(s, true);
      trailMult[s] = Infrastructure.getRoadCostMultiplier(s, false);
      portMult[s] = Infrastructure.getPortSwitchMultiplier(s);
    }
    const infraMults: InfraMults = { roadMult, trailMult, portMult };
    const storeTrees = (pack.markets?.length || 0) * (pack.cells?.h?.length || 0) <= 4_000_000;
    const trees = new Map<number, CachedRouteTree>();
    const costs: Float32Array[] = [];
    for (const market of pack.markets) {
      const center = pack.burgs[market.centerBurgId];
      if (!center) continue;

      const { cost, prevCell, prevState } = this.search(
        center.cell,
        -1,
        graph,
        search,
        center.state || 0,
        infraMults,
        maxCost
      ).search;
      const row = new Float32Array(pack.burgs.length).fill(Infinity);
      for (const burg of pack.burgs) {
        if (!burg?.i || burg.removed) continue;
        row[burg.i] = burg.cell === center.cell ? 0 : Math.min(cost[burg.cell * 2], cost[burg.cell * 2 + 1]);
      }
      costs[market.i] = row;
      if (storeTrees) {
        trees.set(market.i, { cost: cost.slice(), prevCell: prevCell.slice(), prevState: prevState.slice() });
      }
    }
    this.cachedCosts = costs;
    this.cachedTrees = trees;
    this.cachedSources = [pack.cells?.routes, pack.markets, pack.states, pack.cells?.state];
    this.cachedFingerprint = this.getRouteFingerprint(true);
    this.cachedTrafficFingerprint = this.getRouteFingerprint(false);
    this.cachedMaxCost = maxCost;
    return costs;
  }

  measureCached(force = false, maxCost = Infinity): Float32Array[] {
    const fp = this.getRouteFingerprint();
    if (!force && maxCost <= this.cachedMaxCost && this.isCacheValid(fp)) return this.cachedCosts!;
    return this.measure(maxCost);
  }

  createSearch(): RouteSearch {
    const states = pack.cells.h.length * 2;
    return { cost: new Float64Array(states), prevCell: new Int32Array(states), prevState: new Int32Array(states) };
  }

  /** Each route link's travel cost: its length, a fifth of it on water */
  buildGraph(): RouteGraph {
    const { cells, routes } = pack;
    const isWaterRoute: boolean[] = [];
    const isPavedRoute: boolean[] = [];
    for (const route of routes) {
      isWaterRoute[route.i] = route.group === "searoutes";
      isPavedRoute[route.i] = route.group === "roads" || route.group === "traderoutes";
    }

    const hasPiracy = EconomicShocks.getActive().some(s => s.type === "maritimePiracy");
    const seaCostByFeature = hasPiracy ? new Map<number, number>() : null;
    const getSeaMult = (c: number): number => {
      if (!seaCostByFeature) return 1;
      const feat = cells.f?.[c] ?? 0;
      let val = seaCostByFeature.get(feat);
      if (val === undefined) {
        val = EconomicShocks.getSeaCostMultiplier(c);
        seaCostByFeature.set(feat, val);
      }
      return val;
    };

    const cellCount = cells.h.length;
    const cellX = new Float64Array(cellCount).fill(NaN);
    const cellY = new Float64Array(cellCount);

    const offsets = new Int32Array(cellCount + 1);
    const targets: number[] = [];
    const costs: number[] = [];
    const water: number[] = [];
    const paved: number[] = [];
    for (let cell = 0; cell < cellCount; cell++) {
      offsets[cell] = targets.length;
      const links = cells.routes[cell];
      if (!links) continue;
      if (Number.isNaN(cellX[cell])) {
        const [x, y] = this.getCellPoint(cell);
        cellX[cell] = x;
        cellY[cell] = y;
      }
      const x1 = cellX[cell];
      const y1 = cellY[cell];
      for (const next in links) {
        const nextId = +next;
        const routeId = links[nextId];
        const isWater = isWaterRoute[routeId] ?? false;
        if (Number.isNaN(cellX[nextId])) {
          const [nx, ny] = this.getCellPoint(nextId);
          cellX[nextId] = nx;
          cellY[nextId] = ny;
        }
        const seaShock = isWater ? Math.max(getSeaMult(cell), getSeaMult(nextId)) : 1;
        targets.push(nextId);
        costs.push(Math.hypot(cellX[nextId] - x1, cellY[nextId] - y1) * (isWater ? WATER_COST * seaShock : 1));
        water.push(isWater ? 1 : 0);
        paved.push(!isWater && (isPavedRoute[routeId] ?? false) ? 1 : 0);
      }
    }
    offsets[cellCount] = targets.length;

    const isPort = new Uint8Array(cellCount);
    for (const burg of pack.burgs) if (burg?.i && !burg.removed && burg.port) isPort[burg.cell] = 1;

    return {
      offsets,
      targets: Int32Array.from(targets),
      costs: Float64Array.from(costs),
      water: Uint8Array.from(water),
      paved: Uint8Array.from(paved),
      isPort,
      cellState: cells.state ?? [],
      switchCost: SWITCH_SPACINGS * grid.spacing,
      landingCost: LANDING_SPACINGS * grid.spacing
    };
  }

  /** A burg's position on its cell, otherwise the cell's center */
  getCellPoint(cellId: number): Point {
    const burgId = pack.cells.burg[cellId];
    const burg = burgId ? pack.burgs[burgId] : null;
    return burg ? [burg.x, burg.y] : pack.cells.p[cellId];
  }
}

export const TradeRoutes = new TradeRoutesModule();
