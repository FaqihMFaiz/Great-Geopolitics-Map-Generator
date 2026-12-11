import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import { Routes } from "./routes-generator";
import { StateOrders } from "./state-orders";

export type StateInfrastructureSummary = {
  level: number; // 0..1 effective infrastructure level
  provision: number; // 0..1 last-run StateOrders provision
  rating: string;
  roadCells: number;
  trailCells: number;
  portCount: number;
  plazaCount: number;
  ruralBonusPct: number;
  craftBonusPct: number;
  roadCostReductionPct: number;
  portEfficiencyPct: number;
};

class InfrastructureModule {
  private provSource: unknown[] = [];
  private byStateProv = new Map<number, Map<number, number>>();
  private routeSource: unknown[] = [];
  private routeGroupById: string[] = [];

  getStateLevel(stateId: number): number {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed || !state.economy) return 0;
    const spent = state.economy.spent?.infrastructure || 0;
    if (spent > 0) return StateOrders.getProvision(state, "infrastructure");
    const budget = state.economy.budget?.infrastructure || 0;
    if (budget > 0 && state.economy.doctrine) return minmax(budget / 35, 0, 0.85);
    return 0;
  }

  getProvinceLevel(stateId: number, provinceId: number): number {
    if (!stateId) return 0;
    const state = pack.states?.[stateId];
    if (!state || state.removed || !state.economy) return 0;
    if ((state.economy.spent?.infrastructure || 0) > 0 && provinceId > 0) {
      const provLevel = this.getProvinceMap(stateId)?.get(provinceId);
      if (provLevel !== undefined) return provLevel;
    }
    return this.getStateLevel(stateId);
  }

  getCellLevel(cellId: number): number {
    const stateId = pack.cells.state?.[cellId] || 0;
    return this.getProvinceLevel(stateId, pack.cells.province?.[cellId] || 0);
  }

  hasPavedRoad(cellId: number): boolean {
    const links = pack.cells.routes?.[cellId];
    if (!links) return false;
    const groups = this.getRouteGroups();
    for (const next in links) {
      const group = groups[links[+next]];
      if (group === "roads" || group === "traderoutes") return true;
    }
    return false;
  }

  getRuralMultiplierFromLevel(workingCellId: number, level: number): number {
    if (level <= 0) return 1;
    const connectivity = this.hasPavedRoad(workingCellId) || (pack.cells.r?.[workingCellId] || 0) > 0 ? 0.06 : 0;
    return 1 + level * (0.14 + connectivity);
  }

  getRuralMultiplier(workingCellId: number): number {
    return this.getRuralMultiplierFromLevel(workingCellId, this.getCellLevel(workingCellId));
  }

  getCraftMultiplier(burg: Burg): number {
    const level = this.getCellLevel(burg.cell);
    if (level <= 0) return 1;
    const civic =
      (burg.plaza ? 0.04 : 0) +
      (burg.port ? 0.04 : 0) +
      (burg.citadel || burg.walls ? 0.02 : 0) -
      (burg.shanty ? 0.03 : 0);
    return Math.max(1, 1 + level * (0.16 + civic));
  }

  getRoadCostMultiplier(stateId: number, isPavedRoad: boolean): number {
    const level = this.getStateLevel(stateId);
    if (level <= 0) return 1;
    return 1 - level * (isPavedRoad ? 0.3 : 0.1);
  }

  getPortSwitchMultiplier(stateId: number): number {
    const level = this.getStateLevel(stateId);
    if (level <= 0) return 1;
    return 1 - level * 0.4;
  }

  getStateSummary(stateId: number): StateInfrastructureSummary {
    const state = pack.states?.[stateId];
    const level = this.getStateLevel(stateId);
    const provision = state ? StateOrders.getProvision(state, "infrastructure") : 0;
    const groups = this.getRouteGroups();
    let roadCells = 0;
    let trailCells = 0;
    const cells = pack.cells;
    for (const cellId of cells.i ?? []) {
      if ((cells.state?.[cellId] || 0) !== stateId) continue;
      const links = cells.routes?.[cellId];
      if (!links) continue;
      let hasRoad = false;
      let hasTrail = false;
      for (const next in links) {
        const g = groups[links[+next]];
        if (g === "roads" || g === "traderoutes") hasRoad = true;
        else if (g === "trails") hasTrail = true;
      }
      if (hasRoad) roadCells++;
      else if (hasTrail) trailCells++;
    }

    let portCount = 0;
    let plazaCount = 0;
    for (const burg of pack.burgs ?? []) {
      if (!burg?.i || burg.removed || (burg.state || 0) !== stateId) continue;
      if (burg.port) portCount++;
      if (burg.plaza) plazaCount++;
    }

    const ruralConnected = roadCells > 0 ? 0.2 : 0.14;
    const ruralBonusPct = rn(level * ruralConnected * 100, 1);
    const craftCivic = (plazaCount > 0 ? 0.04 : 0) + (portCount > 0 ? 0.04 : 0);
    const craftBonusPct = rn(level * (0.16 + craftCivic) * 100, 1);
    const roadCostReductionPct = rn((1 - this.getRoadCostMultiplier(stateId, true)) * 100, 1);
    const portEfficiencyPct = rn((1 - this.getPortSwitchMultiplier(stateId)) * 100, 1);

    return {
      level: rn(level, 3),
      provision: rn(provision, 3),
      rating: this.getRatingLabel(level),
      roadCells,
      trailCells,
      portCount,
      plazaCount,
      ruralBonusPct,
      craftBonusPct,
      roadCostReductionPct,
      portEfficiencyPct
    };
  }

  private getRatingLabel(level: number): string {
    if (level >= 0.85) return t("Imperial Network");
    if (level >= 0.6) return t("Modern");
    if (level >= 0.35) return t("Developing");
    if (level > 0) return t("Basic");
    return t("Neglected");
  }

  private getProvinceMap(stateId: number): Map<number, number> | undefined {
    const stamp = [pack.deals, Pack.revision];
    if (stamp.some((v, i) => v !== this.provSource[i])) {
      this.provSource = stamp;
      this.byStateProv.clear();
    }
    let map = this.byStateProv.get(stateId);
    if (!map) {
      const state = pack.states?.[stateId];
      map = state ? StateOrders.getInfrastructure(state) : new Map();
      this.byStateProv.set(stateId, map);
    }
    return map;
  }

  private getRouteGroups(): string[] {
    const stamp = [pack.routes, pack.routes?.length ?? 0, Routes.revision, Pack.revision];
    if (stamp.some((v, i) => v !== this.routeSource[i])) {
      this.routeSource = stamp;
      this.routeGroupById = [];
      for (const route of pack.routes ?? []) {
        if (route) this.routeGroupById[route.i] = route.group;
      }
    }
    return this.routeGroupById;
  }
}

export const Infrastructure = new InfrastructureModule();
