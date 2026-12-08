import { getLawCommercialTradeBonus } from "@/model/political/law-modifiers";
import { getDiplomaticTradeDiscount } from "@/model/political/political-modifiers";
import type { State } from "@/model/political/states-generator";
import { getRandomColor } from "@/utils/color-utils";
import { t } from "@/utils/i18n";
import { getAdjective } from "@/utils/language-utils";
import { minmax, rn } from "@/utils/number-utils";

export const TRADE_PACT_TYPES = ["freeTrade", "preferential", "sanctions"] as const;
export type TradePactType = (typeof TRADE_PACT_TYPES)[number];

export type CustomsUnion = {
  id: string;
  name: string;
  externalTariff: number;
  color?: string;
};

export const MAX_TRANSIT_TOLL = 0.25;
export const MAX_EXTERNAL_TARIFF = 0.5;

export const TRADE_PACT_LABELS: Record<TradePactType, () => string> = {
  freeTrade: () => t("Free Trade"),
  preferential: () => t("Preferential"),
  sanctions: () => t("Sanctions")
};

export function isTradePact(value: unknown): value is TradePactType {
  return typeof value === "string" && (TRADE_PACT_TYPES as readonly string[]).includes(value);
}

const isLiving = (state?: State): state is State => Boolean(state?.i && !state.removed);
const isRuled = (state?: State): state is State => isLiving(state) && state.form !== "Anarchy";

class TradeDiplomacyModule {
  revision = 0;

  private unionsMap(): Record<string, CustomsUnion> | undefined {
    return pack.states?.[0]?.economy?.unions;
  }

  private ensureUnionsMap(): Record<string, CustomsUnion> {
    const neutral = pack.states?.[0];
    if (!neutral) throw new Error("Neutral state 0 is missing");
    neutral.economy ??= {} as State["economy"];
    neutral.economy.unions ??= {};
    return neutral.economy.unions;
  }

  private nextUnionId(name: string, existing: Record<string, CustomsUnion>): string {
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const base = slug || "union";
    if (!existing[base]) return base;
    let index = 2;
    while (existing[`${base}-${index}`]) index++;
    return `${base}-${index}`;
  }

  getUnions(): CustomsUnion[] {
    const map = this.unionsMap() ?? {};
    const list: CustomsUnion[] = Object.values(map);
    const seen = new Set(list.map(u => u.id));
    for (const state of pack.states ?? []) {
      const id = isLiving(state) ? state.economy?.customsUnion : undefined;
      if (id && !seen.has(id)) {
        seen.add(id);
        list.push({ id, name: id, externalTariff: 0.1 });
      }
    }
    return list;
  }

  getUnion(id: string | undefined): CustomsUnion | undefined {
    if (!id) return undefined;
    const stored = this.unionsMap()?.[id];
    if (stored) return stored;
    const referenced = (pack.states ?? []).some(s => isLiving(s) && s.economy?.customsUnion === id);
    return referenced ? { id, name: id, externalTariff: 0.1 } : undefined;
  }

  getStateUnion(stateId: number): CustomsUnion | undefined {
    const state = pack.states?.[stateId];
    if (!isLiving(state)) return undefined;
    return this.getUnion(state.economy?.customsUnion);
  }

  getUnionMembers(unionId: string): number[] {
    return (pack.states ?? [])
      .filter(state => isLiving(state) && state.economy?.customsUnion === unionId)
      .map(state => state.i);
  }

  sameCustomsUnion(stateA: number, stateB: number): boolean {
    if (!stateA || !stateB || stateA === stateB) return false;
    const a = pack.states?.[stateA];
    const b = pack.states?.[stateB];
    if (!isLiving(a) || !isLiving(b)) return false;
    const unionA = a.economy?.customsUnion;
    if (!unionA || unionA !== b.economy?.customsUnion) return false;
    return !this.isBlocked(stateA, stateB);
  }

  createUnion(name: string, externalTariff = 0.1, memberIds: number[] = [], color?: string): CustomsUnion {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Customs union name cannot be empty");
    if (!Number.isFinite(externalTariff) || externalTariff < 0 || externalTariff > MAX_EXTERNAL_TARIFF)
      throw new Error(`External tariff must be from 0 to ${MAX_EXTERNAL_TARIFF}`);
    const unions = this.ensureUnionsMap();
    const id = this.nextUnionId(cleanName, unions);
    const union: CustomsUnion = {
      id,
      name: cleanName,
      externalTariff: rn(externalTariff, 4),
      color: color || getRandomColor()
    };
    unions[id] = union;
    for (const memberId of memberIds) {
      const state = pack.states?.[memberId];
      if (isRuled(state)) {
        state.economy ??= {} as State["economy"];
        state.economy.customsUnion = id;
      }
    }
    this.revision++;
    return union;
  }

  updateUnion(
    unionId: string,
    patch: { name?: string; externalTariff?: number; color?: string }
  ): CustomsUnion | undefined {
    const unions = this.ensureUnionsMap();
    const existing = unions[unionId] ?? this.getUnion(unionId);
    if (!existing) return undefined;
    const union = { ...existing };
    if (patch.name !== undefined) {
      const cleanName = patch.name.trim();
      if (!cleanName) throw new Error("Customs union name cannot be empty");
      union.name = cleanName;
    }
    if (patch.externalTariff !== undefined) {
      if (
        !Number.isFinite(patch.externalTariff) ||
        patch.externalTariff < 0 ||
        patch.externalTariff > MAX_EXTERNAL_TARIFF
      )
        throw new Error(`External tariff must be from 0 to ${MAX_EXTERNAL_TARIFF}`);
      union.externalTariff = rn(patch.externalTariff, 4);
    }
    if (patch.color !== undefined) union.color = patch.color;
    unions[unionId] = union;
    this.revision++;
    return union;
  }

  deleteUnion(unionId: string): void {
    const unions = this.unionsMap();
    if (unions) delete unions[unionId];
    for (const state of pack.states ?? []) {
      if (state?.economy?.customsUnion === unionId) delete state.economy.customsUnion;
    }
    this.revision++;
  }

  setStateUnion(stateId: number, unionId: string | undefined): void {
    const state = pack.states?.[stateId];
    if (!isRuled(state)) throw new Error(`State ${stateId} cannot belong to a customs union`);
    state.economy ??= {} as State["economy"];
    if (!unionId) {
      delete state.economy.customsUnion;
    } else {
      const unions = this.ensureUnionsMap();
      if (!unions[unionId]) {
        unions[unionId] = { id: unionId, name: unionId, externalTariff: 0.1, color: getRandomColor() };
      }
      state.economy.customsUnion = unionId;
    }
    this.revision++;
  }

  getTradePact(stateA: number, stateB: number): TradePactType | null {
    if (!stateA || !stateB || stateA === stateB) return null;
    const pactAB = pack.states?.[stateA]?.economy?.tradePacts?.[stateB] ?? null;
    const pactBA = pack.states?.[stateB]?.economy?.tradePacts?.[stateA] ?? null;
    if (pactAB === "sanctions" || pactBA === "sanctions") return "sanctions";
    return pactAB ?? pactBA ?? null;
  }

  setTradePact(stateA: number, stateB: number, pact: TradePactType | null): void {
    const a = pack.states?.[stateA];
    const b = pack.states?.[stateB];
    if (!isLiving(a) || !isLiving(b) || a === b) throw new Error("Trade pacts require two different states");
    if (pact !== null && !isTradePact(pact)) throw new Error(`Unknown trade pact: ${String(pact)}`);
    a.economy ??= {} as State["economy"];
    b.economy ??= {} as State["economy"];
    if (pact === null) {
      delete a.economy.tradePacts?.[stateB];
      delete b.economy.tradePacts?.[stateA];
    } else {
      a.economy.tradePacts ??= {};
      b.economy.tradePacts ??= {};
      a.economy.tradePacts[stateB] = pact;
      b.economy.tradePacts[stateA] = pact;
    }
    this.revision++;
  }

  /** True when bilateral trade or transit is blocked by war (Enemy) or trade sanctions */
  isBlocked(stateA: number, stateB: number): boolean {
    if (!stateA || !stateB || stateA === stateB) return false;
    const a = pack.states?.[stateA];
    const b = pack.states?.[stateB];
    if (!isLiving(a) || !isLiving(b)) return false;
    if (a.diplomacy?.[stateB] === "Enemy" || b.diplomacy?.[stateA] === "Enemy") return true;
    return this.getTradePact(stateA, stateB) === "sanctions";
  }

  isTransitBlocked(originState: number, transitState: number): boolean {
    return this.isBlocked(originState, transitState);
  }

  /** Foreign carriage multiplier from bilateral pacts & commercial laws; 1 inside a customs union is handled by caller */
  getPactCarriageMultiplier(stateA: number, stateB: number): number {
    const pact = this.getTradePact(stateA, stateB);
    let mult = 1;
    if (pact === "freeTrade") mult = 0.8;
    else if (pact === "preferential") mult = 0.9;

    const aBloc = pack.states?.[stateA]?.diplomacyMeta?.blocId;
    const bBloc = pack.states?.[stateB]?.diplomacyMeta?.blocId;
    const sharedTradeConfed =
      Boolean(aBloc && aBloc === bBloc) &&
      Boolean(pack.states?.[0]?.worldDiplomacy?.blocs?.some(b => b.id === aBloc && b.kind === "trade_confederation"));

    if (pact === "freeTrade" || pact === "preferential" || sharedTradeConfed) {
      mult = rn(mult * getLawCommercialTradeBonus(stateA, stateB), 3);
    }
    return mult;
  }

  getEffectiveExportDuty(exporterStateId: number, importerStateId: number, baseRate: number): number {
    if (!baseRate || !exporterStateId || !importerStateId || exporterStateId === importerStateId) return baseRate || 0;
    if (this.sameCustomsUnion(exporterStateId, importerStateId)) return 0;
    const pact = this.getTradePact(exporterStateId, importerStateId);
    if (pact === "freeTrade") return 0;
    let rate = pact === "preferential" ? rn(baseRate * 0.5, 4) : baseRate;
    if (rate > 0) {
      const polDiscount = getDiplomaticTradeDiscount(exporterStateId, importerStateId);
      if (polDiscount > 0) rate = rn(rate * (1 - polDiscount), 4);
    }
    return rate;
  }

  prune(removedStates: Iterable<number>): void {
    const removed = new Set(removedStates);
    if (!removed.size) return;
    for (const state of pack.states ?? []) {
      if (!state) continue;
      if (removed.has(state.i) && state.economy) {
        delete state.economy.customsUnion;
        delete state.economy.tradePacts;
      } else if (state.economy?.tradePacts) {
        for (const id of removed) delete state.economy.tradePacts[id];
      }
    }
    const unions = this.unionsMap();
    if (unions) {
      for (const id of Object.keys(unions)) {
        if (!this.getUnionMembers(id).length) delete unions[id];
      }
    }
    this.revision++;
  }

  /** Forms realistic customs unions, bilateral trade pacts, and default transit tolls after diplomacy generation */
  generate(): void {
    const states = pack.states ?? [];
    if (!states.length) return;
    const valid = states.filter(s => isRuled(s));
    const unions = this.ensureUnionsMap();

    // Preserve unions still used by locked states; drop old generated unions and unlocked pacts
    const lockedUnionIds = new Set<string>();
    for (const s of valid) {
      if (s.lock) {
        if (s.economy?.customsUnion) lockedUnionIds.add(s.economy.customsUnion);
        continue;
      }
      if (!s.economy) continue;
      delete s.economy.customsUnion;
      if (s.economy.tradePacts) {
        for (const key of Object.keys(s.economy.tradePacts)) {
          if (!states[+key]?.lock) delete s.economy.tradePacts[+key];
        }
      }
    }
    for (const id of Object.keys(unions)) {
      if (!lockedUnionIds.has(id)) delete unions[id];
    }
    if (valid.length < 2) {
      this.revision++;
      return;
    }

    const unlocked = valid.filter(s => !s.lock);
    const inUnion = new Set<number>(valid.filter(s => s.economy?.customsUnion).map(s => s.i));
    const maxUnions = Math.min(3, Math.max(1, Math.floor(valid.length / 4)));
    let formed = 0;

    // 1) Hegemonic unions anchored by suzerains with unlocked vassals
    for (const leader of unlocked) {
      if (formed >= maxUnions) break;
      if (inUnion.has(leader.i)) continue;
      const vassals = unlocked.filter(
        v => v.i !== leader.i && !inUnion.has(v.i) && leader.diplomacy?.[v.i] === "Suzerain"
      );
      if (!vassals.length) continue;
      const members = [leader.i, ...vassals.slice(0, 4).map(v => v.i)];
      const suffix = leader.form === "Republic" || leader.form === "Union" ? t("Trade League") : t("Customs Union");
      const tariff = leader.economy?.doctrine === "freeTrade" ? 0.08 : 0.14;
      this.createUnion(`${getAdjective(leader.name)} ${suffix}`, tariff, members, leader.color);
      for (const id of members) inUnion.add(id);
      formed++;
    }

    // 2) Cooperative regional alliances for remaining unlocked neighbors
    for (const leader of unlocked) {
      if (formed >= maxUnions) break;
      if (inUnion.has(leader.i)) continue;
      const allies = (leader.neighbors ?? [])
        .map(id => states[id])
        .filter(n => isRuled(n) && !n.lock && !inUnion.has(n.i) && leader.diplomacy?.[n.i] === "Ally");
      if (allies.length < 1) continue;
      const members = [leader.i, ...allies.slice(0, 3).map(n => n.i)];
      const suffix = leader.form === "Republic" || leader.form === "Union" ? t("Trade League") : t("Customs Union");
      const tariff = leader.economy?.doctrine === "freeTrade" ? 0.07 : 0.12;
      this.createUnion(`${getAdjective(leader.name)} ${suffix}`, tariff, members, leader.color);
      for (const id of members) inUnion.add(id);
      formed++;
    }

    // Bilateral pacts between distinct unlocked states not already sharing a customs union
    for (let aIdx = 0; aIdx < unlocked.length; aIdx++) {
      const a = unlocked[aIdx];
      for (let bIdx = aIdx + 1; bIdx < unlocked.length; bIdx++) {
        const b = unlocked[bIdx];
        if (this.sameCustomsUnion(a.i, b.i)) continue;
        if (a.economy?.tradePacts?.[b.i] || b.economy?.tradePacts?.[a.i]) continue;
        const rel = a.diplomacy?.[b.i];
        if (rel === "Ally" && (a.i + b.i) % 2 === 0) {
          this.setTradePact(a.i, b.i, "freeTrade");
        } else if (
          rel !== "Enemy" &&
          rel !== "Rival" &&
          a.politics?.ruler?.dynasty &&
          a.politics.ruler.dynasty === b.politics?.ruler?.dynasty
        ) {
          this.setTradePact(a.i, b.i, "preferential");
        } else if (rel === "Friendly" && a.neighbors?.includes(b.i) && (a.i + b.i) % 3 === 0) {
          this.setTradePact(a.i, b.i, "preferential");
        } else if (rel === "Rival" && (a.i + b.i) % 2 === 0) {
          this.setTradePact(a.i, b.i, "sanctions");
        }
      }
    }

    // Strategic default transit tolls on mercantilist/dirigiste states when unset
    for (const s of unlocked) {
      if (!s.economy || s.economy.transitToll !== undefined) continue;
      const doc = s.economy.doctrine;
      s.economy.transitToll = doc === "dirigiste" ? 0.04 : doc === "mercantilist" ? 0.03 : 0;
    }

    this.revision++;
  }
}

export const TradeDiplomacy = new TradeDiplomacyModule();

export function clampTransitToll(rate: number): number {
  return minmax(rn(rate, 4), 0, MAX_TRANSIT_TOLL);
}
