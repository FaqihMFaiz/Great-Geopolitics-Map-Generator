import { Pack } from "@/model/graph/pack-generator";
import type { Burg } from "@/model/political/burgs-generator";
import { getPolicingShockMitigation, getWelfareLawEffects } from "@/model/political/law-modifiers";
import type { EconomicShock, EconomicShockLogEntry, EconomicShockType } from "@/types/economy";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export const ECONOMIC_SHOCK_TYPES: readonly EconomicShockType[] = [
  "harvestBlight",
  "bumperHarvest",
  "mineralRush",
  "maritimePiracy",
  "tradeFair",
  "plagueStrike"
];

export const SHOCK_CATALOG: Record<
  EconomicShockType,
  {
    label: () => string;
    icon: string;
    defaultDuration: number;
    defaultSeverity: number;
    summary: () => string;
  }
> = {
  harvestBlight: {
    label: () => t("Harvest Blight"),
    icon: "🌾",
    defaultDuration: 6,
    defaultSeverity: 0.65,
    summary: () => t("Regional food yields fall, tightening grain markets and raising staple costs")
  },
  bumperHarvest: {
    label: () => t("Bumper Harvest"),
    icon: "🍞",
    defaultDuration: 6,
    defaultSeverity: 0.6,
    summary: () => t("Rich rural yields flood markets with food and lower staple prices")
  },
  mineralRush: {
    label: () => t("Mineral Rush"),
    icon: "⛏️",
    defaultDuration: 12,
    defaultSeverity: 0.7,
    summary: () => t("Booming deposits lift extraction, fuel local price heat, and draw boomtown growth")
  },
  maritimePiracy: {
    label: () => t("Maritime Piracy"),
    icon: "🏴‍☠️",
    defaultDuration: 9,
    defaultSeverity: 0.7,
    summary: () => t("Privateers hike sea carriage across a water zone until patrolled by naval fleets")
  },
  tradeFair: {
    label: () => t("Commercial Trade Fair"),
    icon: "🎪",
    defaultDuration: 4,
    defaultSeverity: 0.65,
    summary: () => t("Expands market throughput and boosts merchant center margins")
  },
  plagueStrike: {
    label: () => t("Plague / Guild Strike"),
    icon: "☣️",
    defaultDuration: 5,
    defaultSeverity: 0.6,
    summary: () => t("Shrinks urban crafting workforce, creating industrial scarcity and wage pressure")
  }
};

const MAX_ACTIVE_SHOCKS = 6;
const MAX_SHOCK_LOG = 30;

class EconomicShocksModule {
  private geoSources: unknown[] = [];
  private geoCache: {
    marketsByState: Map<number, Set<number>>;
    biomesByState: Map<number, Set<number>> | null;
    coastalFeaturesByState: Map<number, Set<number>> | null;
  } | null = null;

  getActive(): EconomicShock[] {
    const economy = pack.states?.[0]?.economy;
    return economy?.shocks ?? [];
  }

  hasActiveFoodShocks(): boolean {
    for (const s of this.getActive()) {
      if (s.type === "harvestBlight" || s.type === "bumperHarvest") return true;
    }
    return false;
  }

  getLog(): EconomicShockLogEntry[] {
    return pack.states?.[0]?.economy?.shockLog ?? [];
  }

  add(input: Omit<EconomicShock, "id" | "startedCycle"> & { id?: string; startedCycle?: number }): EconomicShock {
    const root = pack.states?.[0]?.economy;
    if (!root) throw new Error("World state root is missing");
    root.shocks ??= [];
    root.shockLog ??= [];
    const cycle = input.startedCycle ?? (root.simCycle || 0);
    const id = input.id ?? `shock_${cycle}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const shock: EconomicShock = {
      ...input,
      id,
      startedCycle: cycle,
      severity: rn(minmax(input.severity, 0.1, 1), 2),
      remainingCycles: Math.max(1, Math.round(input.remainingCycles))
    };
    root.shocks.push(shock);
    this.pushLog(cycle, shock.type, shock.label, `${shock.remainingCycles}m`);
    Pack.markChanged();
    return shock;
  }

  remove(id: string): void {
    const shocks = pack.states?.[0]?.economy?.shocks;
    if (!shocks) return;
    const idx = shocks.findIndex(s => s.id === id);
    if (idx < 0) return;
    shocks.splice(idx, 1);
    Pack.markChanged();
  }

  clear(): void {
    const root = pack.states?.[0]?.economy;
    if (!root) return;
    root.shocks = [];
    root.shockLog = [];
    Pack.markChanged();
  }

  private ensureGeoIndex(needsBiomes: boolean, needsCoastal: boolean) {
    const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
    const sources = [rev, pack.states, pack.markets, pack.cells?.i];
    if (!this.geoCache || sources.some((v, i) => v !== this.geoSources[i])) {
      const marketsByState = new Map<number, Set<number>>();
      for (const m of pack.markets ?? []) {
        const sId = m?.i ? pack.burgs?.[m.centerBurgId]?.state : 0;
        if (!sId) continue;
        let set = marketsByState.get(sId);
        if (!set) {
          set = new Set();
          marketsByState.set(sId, set);
        }
        set.add(m.i);
      }
      this.geoSources = sources;
      this.geoCache = { marketsByState, biomesByState: null, coastalFeaturesByState: null };
    }

    if ((needsBiomes && !this.geoCache.biomesByState) || (needsCoastal && !this.geoCache.coastalFeaturesByState)) {
      const biomesByState = needsBiomes ? new Map<number, Set<number>>() : this.geoCache.biomesByState;
      const coastalFeaturesByState = needsCoastal
        ? new Map<number, Set<number>>()
        : this.geoCache.coastalFeaturesByState;
      const { state, biome, c, h, f } = pack.cells ?? {};
      if (state) {
        for (let cellId = 0; cellId < state.length; cellId++) {
          const sId = state[cellId];
          if (!sId) continue;
          if (biomesByState && biome?.[cellId] !== undefined) {
            let bSet = biomesByState.get(sId);
            if (!bSet) {
              bSet = new Set();
              biomesByState.set(sId, bSet);
            }
            bSet.add(biome[cellId]);
          }
          if (coastalFeaturesByState && h?.[cellId] >= 20 && c?.[cellId]) {
            let cfSet = coastalFeaturesByState.get(sId);
            for (const n of c[cellId]) {
              if (h[n] < 20 && f?.[n]) {
                if (!cfSet) {
                  cfSet = new Set();
                  coastalFeaturesByState.set(sId, cfSet);
                }
                cfSet.add(f[n]);
              }
            }
          }
        }
      }
      this.geoCache.biomesByState = biomesByState;
      this.geoCache.coastalFeaturesByState = coastalFeaturesByState;
    }

    return this.geoCache;
  }

  getForState(stateId: number): EconomicShock[] {
    const shocks = this.getActive();
    if (!shocks.length || !stateId) return [];

    let needsBiomes = false;
    let needsCoastal = false;
    for (const s of shocks) {
      if (s.biomeId !== undefined && !s.stateId) needsBiomes = true;
      if (s.waterFeatureId) needsCoastal = true;
    }
    const geo = this.ensureGeoIndex(needsBiomes, needsCoastal);
    const marketIds = geo.marketsByState.get(stateId);
    const stateBiomes = geo.biomesByState?.get(stateId);
    const coastalFeatures = geo.coastalFeaturesByState?.get(stateId);

    return shocks.filter(s => {
      if (s.stateId === stateId) return true;
      if (s.marketId && marketIds?.has(s.marketId)) return true;
      if (s.burgId && pack.burgs?.[s.burgId]?.state === stateId) return true;
      if (s.biomeId !== undefined && !s.stateId && stateBiomes?.has(s.biomeId)) return true;
      if (s.waterFeatureId && coastalFeatures?.has(s.waterFeatureId)) return true;
      return !s.stateId && !s.marketId && !s.burgId && s.biomeId === undefined && !s.waterFeatureId;
    });
  }

  tick(monthsElapsed = 1): EconomicShock[] {
    const root = pack.states?.[0]?.economy;
    const shocks = root?.shocks;
    if (!shocks?.length) return [];

    const expired: EconomicShock[] = [];
    const remaining: EconomicShock[] = [];
    const cycle = root.simCycle || 0;
    for (const s of shocks) {
      s.remainingCycles -= monthsElapsed;
      if (s.remainingCycles > 0) remaining.push(s);
      else {
        expired.push(s);
        this.pushLog(cycle, s.type, s.label, t("Ended"));
      }
    }
    root.shocks = remaining;
    if (expired.length) Pack.markChanged();
    return expired;
  }

  applyStepEffects(monthsElapsed = 1): void {
    const shocks = this.getActive();
    if (!shocks.length) return;
    for (const s of shocks) {
      if (s.type !== "mineralRush" || !s.burgId) continue;
      const burg = pack.burgs?.[s.burgId];
      if (!burg || burg.removed) continue;
      const growth = Math.min(0.05, 0.015 * s.severity * monthsElapsed);
      burg.population = rn((burg.population || 1) * (1 + growth), 3);
    }
  }

  rollRandom(cycle: number, rng = Math.random): EconomicShock | null {
    const shocks = this.getActive();
    if (shocks.length >= MAX_ACTIVE_SHOCKS) return null;

    const pick = <T>(arr: readonly T[]): T | undefined =>
      arr.length ? arr[Math.floor(rng() * arr.length)] : undefined;
    const type = pick(ECONOMIC_SHOCK_TYPES);
    if (!type) return null;

    const meta = SHOCK_CATALOG[type];
    const severity = rn(0.45 + rng() * 0.45, 2);
    const duration = Math.max(2, Math.round(meta.defaultDuration * (0.7 + rng() * 0.6)));

    if (type === "harvestBlight" || type === "bumperHarvest") {
      const landBiomesSet = new Set<number>();
      const biomes = pack.cells?.biome;
      const heights = pack.cells?.h;
      if (biomes) {
        for (let idx = 0; idx < biomes.length; idx++) {
          if ((heights?.[idx] ?? 0) >= 20 && biomes[idx] > 0) landBiomesSet.add(biomes[idx]);
        }
      }
      const biomeId = pick(Array.from(landBiomesSet));
      if (biomeId === undefined) return null;
      const biomeName = pack.biomes?.[biomeId]?.name ?? `${t("Biome")} #${biomeId}`;
      return this.add({
        type,
        label: `${meta.label()}: ${biomeName}`,
        severity,
        remainingCycles: duration,
        startedCycle: cycle,
        biomeId
      });
    }

    if (type === "mineralRush") {
      const depositCells = (pack.cells?.i ?? []).filter(id => (pack.cells?.good?.[id] || 0) > 0);
      const cellId = pick(depositCells);
      if (cellId === undefined) return null;
      const goodId = pack.cells.good[cellId];
      const stateId = pack.cells.state[cellId] || undefined;
      const marketId = pack.cells.market?.[cellId] || undefined;
      const burgId = pack.cells.burg?.[cellId] || undefined;
      const goodName = options.map.goods?.find(g => g.i === goodId)?.name ?? `#${goodId}`;
      return this.add({
        type,
        label: `${meta.label()}: ${goodName}`,
        severity,
        remainingCycles: duration,
        startedCycle: cycle,
        goodId,
        stateId,
        marketId,
        burgId
      });
    }

    if (type === "maritimePiracy") {
      const oceanSet = new Set<number>();
      for (const ft of pack.features ?? []) {
        if (ft && ft.type === "ocean") oceanSet.add(ft.i);
      }
      const waterFeatureId = pick(Array.from(oceanSet));
      if (!waterFeatureId) return null;
      return this.add({
        type,
        label: `${meta.label()} #${waterFeatureId}`,
        severity,
        remainingCycles: duration,
        startedCycle: cycle,
        waterFeatureId
      });
    }

    if (type === "tradeFair") {
      const markets = (pack.markets ?? []).filter(m => m?.i);
      const market = pick(markets);
      if (!market) return null;
      const mName = market.name || pack.burgs?.[market.centerBurgId]?.name || `#${market.i}`;
      return this.add({
        type,
        label: `${meta.label()}: ${mName}`,
        severity,
        remainingCycles: duration,
        startedCycle: cycle,
        marketId: market.i,
        stateId: pack.burgs?.[market.centerBurgId]?.state || undefined
      });
    }

    const livingBurgs = (pack.burgs ?? []).filter(b => b?.i && !b.removed);
    const burg = pick(livingBurgs);
    if (burg) {
      return this.add({
        type,
        label: `${meta.label()}: ${burg.name}`,
        severity,
        remainingCycles: duration,
        startedCycle: cycle,
        burgId: burg.i,
        stateId: burg.state || undefined
      });
    }
    const livingStates = (pack.states ?? []).filter(s => s?.i && !s.removed && s.form !== "Anarchy");
    const state = pick(livingStates);
    if (!state) return null;
    return this.add({
      type,
      label: `${meta.label()}: ${state.name}`,
      severity,
      remainingCycles: duration,
      startedCycle: cycle,
      stateId: state.i
    });
  }

  getFoodOutputMultiplier(cellId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    const biomeId = pack.cells?.biome?.[cellId];
    const stateId = pack.cells?.state?.[cellId];
    const state = stateId ? pack.states?.[stateId] : undefined;
    const blightMit = getWelfareLawEffects(state).shockMitigation;
    let mult = 1;
    for (const s of shocks) {
      if (s.type !== "harvestBlight" && s.type !== "bumperHarvest") continue;
      if (s.biomeId !== undefined && s.biomeId !== biomeId) continue;
      if (s.stateId !== undefined && s.stateId !== stateId) continue;
      mult *= s.type === "harvestBlight" ? 1 - 0.55 * s.severity * (1 - blightMit) : 1 + 0.5 * s.severity;
    }
    return minmax(mult, 0.25, 2.0);
  }

  getDepositMultiplier(goodId: number, cellId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    const stateId = pack.cells?.state?.[cellId];
    const marketId = pack.cells?.market?.[cellId];
    let mult = 1;
    for (const s of shocks) {
      if (s.type !== "mineralRush") continue;
      if (s.goodId && s.goodId !== goodId) continue;
      if (s.stateId && s.stateId !== stateId) continue;
      if (s.marketId && s.marketId !== marketId) continue;
      mult *= 1 + 1.25 * s.severity;
    }
    return mult;
  }

  getSeaCostMultiplier(waterCellId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    const featureId = pack.cells?.f?.[waterCellId];
    let mult = 1;
    for (const s of shocks) {
      if (s.type !== "maritimePiracy") continue;
      if (s.waterFeatureId && s.waterFeatureId !== featureId) continue;
      const suppression = this.getNavalPatrolSuppression(s.waterFeatureId || featureId);
      mult *= 1 + 1.5 * s.severity * (1 - suppression);
    }
    return mult;
  }

  private getNavalPatrolSuppression(waterFeatureId?: number): number {
    if (!waterFeatureId) return 0;
    let navalPower = 0;
    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed || !state.military?.length) continue;
      for (const reg of state.military) {
        if (!reg.n) continue;
        const onFeature = pack.cells?.f?.[reg.cell] === waterFeatureId;
        const burgPort = pack.burgs?.[pack.cells?.burg?.[reg.cell] || 0]?.port === waterFeatureId;
        const nearWater = !onFeature && pack.cells?.c?.[reg.cell]?.some(n => pack.cells.f[n] === waterFeatureId);
        if (!onFeature && !burgPort && !nearWater) continue;
        const unitPower = (options.map?.military?.units ?? []).reduce(
          (sum, u) => sum + (reg.u?.[u.name] || 0) * (+u.power || 0),
          0
        );
        navalPower += Math.max(unitPower, reg.a || 0);
      }
    }
    return Math.min(1, navalPower / 2);
  }

  getMarketMarginBonus(marketId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 0;
    let bonus = 0;
    for (const s of shocks) {
      if (s.type === "tradeFair" && (!s.marketId || s.marketId === marketId)) bonus += 0.02 * s.severity;
    }
    return bonus;
  }

  getMarketDepthMultiplier(marketId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    let mult = 1;
    for (const s of shocks) {
      if (s.type === "tradeFair" && (!s.marketId || s.marketId === marketId)) mult *= 1 + 0.6 * s.severity;
    }
    return mult;
  }

  getMarketPriceHeat(marketId: number): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    let mult = 1;
    for (const s of shocks) {
      if (s.type === "mineralRush" && s.marketId === marketId) mult *= 1 + 0.15 * s.severity;
    }
    return mult;
  }

  getBurgWorkforceMultiplier(burg: Burg): number {
    const shocks = this.getActive();
    if (!shocks.length) return 1;
    const marketId = pack.cells?.market?.[burg.cell];
    const st = burg.state ? pack.states?.[burg.state] : undefined;
    const strikeMit = Math.min(0.55, getWelfareLawEffects(st).shockMitigation + getPolicingShockMitigation(st));
    let mult = 1;
    for (const s of shocks) {
      if (s.type !== "plagueStrike") continue;
      if (s.burgId && s.burgId !== burg.i) continue;
      if (s.stateId && s.stateId !== (burg.state || 0)) continue;
      if (s.marketId && s.marketId !== marketId) continue;
      mult *= 1 - 0.45 * s.severity * (1 - strikeMit);
    }
    return Math.max(0.35, mult);
  }

  logEvent(cycle: number, type: EconomicShockType, label: string, detail: string): void {
    this.pushLog(cycle, type, label, detail);
  }

  private pushLog(cycle: number, type: EconomicShockType, label: string, detail: string): void {
    const root = pack.states?.[0]?.economy;
    if (!root) return;
    root.shockLog ??= [];
    root.shockLog.unshift({ cycle, type, label, detail });
    if (root.shockLog.length > MAX_SHOCK_LOG) root.shockLog.length = MAX_SHOCK_LOG;
  }
}

export const EconomicShocks = new EconomicShocksModule();
