import {
  getProvinceStatusDef,
  MAX_PROVINCE_CHARTERS,
  PROVINCE_CHARTER_CATALOG,
  PROVINCE_STATUS_CATALOG
} from "@/data/autonomy";
import { GOVERNOR_TRAIT_CATALOG, REGION_DIRECTIVE_CATALOG } from "@/data/regions";
import { Pack } from "@/model/graph/pack-generator";
import { computeInstitutionModifiers } from "@/model/political/institutions";
import type { Province } from "@/model/political/provinces-generator";
import { computeRegimeMechanicsEffects } from "@/model/political/regime-mechanics";
import type { State } from "@/model/political/states-generator";
import type {
  ProvinceAutonomyModifiers,
  ProvinceCharterId,
  ProvinceStatusId,
  StateAutonomySummary
} from "@/types/autonomy";
import type { PoliticalEditMode } from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

const NEUTRAL_MODIFIERS: ProvinceAutonomyModifiers = {
  autonomy: 0,
  targetAutonomy: 0,
  floor: 0,
  cap: 70,
  status: "integrated",
  charters: [],
  taxRetentionMult: 1,
  sprawlWeight: 1,
  ruralOutputMult: 1,
  craftOutputMult: 1,
  devRateMult: 1,
  expandCostMult: 1,
  unrestMod: 0,
  separatismGrowthMult: 1,
  defenseMod: 1
};

function getValidCharters(prov: Province | undefined): ProvinceCharterId[] {
  if (!prov?.charters?.length) return [];
  const seen = new Set<ProvinceCharterId>();
  for (const cid of prov.charters) {
    if (PROVINCE_CHARTER_CATALOG[cid]) seen.add(cid);
    if (seen.size >= MAX_PROVINCE_CHARTERS) break;
  }
  return Array.from(seen);
}

class AutonomyModule {
  getCapitalProvinceId(state: State | undefined): number {
    if (!state?.i || !state.capital || typeof pack === "undefined") return 0;
    const capBurg = pack.burgs?.[state.capital];
    const capCell = capBurg?.cell ?? -1;
    return capCell >= 0 ? pack.cells?.province?.[capCell] || 0 : 0;
  }

  getEffectiveStatus(prov: Province | undefined, state?: State): ProvinceStatusId {
    if (!prov?.i) return "integrated";
    const owner = state ?? (typeof pack !== "undefined" ? pack.states?.[prov.state] : undefined);
    const capProvId = owner ? this.getCapitalProvinceId(owner) : 0;
    if (capProvId && prov.i === capProvId) return "crown_core";
    if (prov.status && PROVINCE_STATUS_CATALOG[prov.status] && prov.status !== "crown_core") {
      return prov.status;
    }
    if (owner?.politics?.autonomousProvinces?.includes(prov.i)) return "autonomous_territory";
    return "integrated";
  }

  getAutonomyBounds(prov: Province | undefined, state?: State): { floor: number; cap: number } {
    const owner = state ?? (prov && typeof pack !== "undefined" ? pack.states?.[prov.state] : undefined);
    const status = this.getEffectiveStatus(prov, owner);
    const def = getProvinceStatusDef(status);
    if (status === "crown_core") return { floor: 0, cap: 15 };

    let floor = def.autonomyFloor;
    const cap = def.autonomyCap;
    const structure = owner?.politics?.constitution?.structure;
    if (structure === "feudal") floor += 12;
    else if (structure === "confederation") floor += 22;
    if (owner?.politics?.laws?.bureaucracy === "local_self_gov") floor += 8;

    for (const cid of getValidCharters(prov)) {
      floor += PROVINCE_CHARTER_CATALOG[cid].autonomyFloorAdd;
    }

    const clampedFloor = Math.round(minmax(floor, 0, cap));
    return { floor: clampedFloor, cap };
  }

  getAutonomyTarget(prov: Province | undefined, state?: State, remoteness = 0): number {
    const owner = state ?? (prov && typeof pack !== "undefined" ? pack.states?.[prov.state] : undefined);
    const { floor, cap } = this.getAutonomyBounds(prov, owner);
    const status = this.getEffectiveStatus(prov, owner);
    if (status === "crown_core") return 0;

    const structure = owner?.politics?.constitution?.structure ?? "unitary";
    let target = structure === "confederation" ? 52 : structure === "feudal" ? 38 : structure === "federal" ? 24 : 8;

    const bur = owner?.politics?.laws?.bureaucracy;
    if (bur === "merit_civil_service") target -= 8;
    else if (bur === "hereditary_offices") target += 10;
    else if (bur === "local_self_gov") target += 14;

    if (status === "autonomous_territory") target = Math.max(target, 60);
    else if (status === "free_city") target = Math.max(target, 45);
    else if (status === "frontier_march") target = Math.max(target, 30);

    target += remoteness * 32;

    for (const cid of getValidCharters(prov)) {
      target += PROVINCE_CHARTER_CATALOG[cid].autonomyTargetShift;
    }

    const region = owner?.politics?.macroRegions?.find(r => r.provinceIds.includes(prov?.i ?? 0));
    if (region) {
      const dir = REGION_DIRECTIVE_CATALOG[region.directive];
      const trait = GOVERNOR_TRAIT_CATALOG[region.governor.trait];
      if (dir) target += dir.autonomyTargetShift;
      if (trait) target += trait.autonomyTargetShift;
      if ((region.governor.loyalty ?? 60) < 35) target += 14;
    }

    target += computeInstitutionModifiers(owner).autonomyTargetShift;
    target += computeRegimeMechanicsEffects(owner).autonomyTargetShift;

    return Math.round(minmax(target, floor, cap));
  }

  getEffectiveAutonomy(prov: Province | undefined, state?: State): number {
    if (!prov?.i) return 0;
    const owner = state ?? (typeof pack !== "undefined" ? pack.states?.[prov.state] : undefined);
    const { floor, cap } = this.getAutonomyBounds(prov, owner);
    if (typeof prov.autonomy === "number" && Number.isFinite(prov.autonomy)) {
      return Math.round(minmax(prov.autonomy, floor, cap));
    }
    const status = this.getEffectiveStatus(prov, owner);
    if (status === "crown_core") return 0;
    if (status === "autonomous_territory") return Math.round(minmax(60, floor, cap));
    return Math.round(minmax(0, floor, cap));
  }

  getProvinceModifiers(prov: Province | undefined, state?: State, remoteness = 0): ProvinceAutonomyModifiers {
    if (!prov?.i) return NEUTRAL_MODIFIERS;
    const owner = state ?? (typeof pack !== "undefined" ? pack.states?.[prov.state] : undefined);
    const status = this.getEffectiveStatus(prov, owner);
    const def = getProvinceStatusDef(status);
    const charters = getValidCharters(prov);
    const { floor, cap } = this.getAutonomyBounds(prov, owner);
    const autonomy = this.getEffectiveAutonomy(prov, owner);
    const targetAutonomy = this.getAutonomyTarget(prov, owner, remoteness);

    let charterTaxSum = 0;
    let charterSprawlMult = 1;
    let charterRuralSum = 0;
    let charterCraftSum = 0;
    let charterDevSum = 0;
    let charterExpandMult = 1;
    let charterUnrestSum = 0;
    let charterSepMult = 1;
    let charterDefSum = 0;

    for (const cid of charters) {
      const ch = PROVINCE_CHARTER_CATALOG[cid];
      charterTaxSum += ch.taxMod;
      charterSprawlMult *= ch.sprawlMult;
      charterRuralSum += ch.ruralMod;
      charterCraftSum += ch.craftMod;
      charterDevSum += ch.devRateMod;
      charterExpandMult *= ch.expandCostMult;
      charterUnrestSum += ch.unrestMod;
      charterSepMult *= ch.separatismMult;
      charterDefSum += ch.defenseMod;
    }

    const taxRetentionMult = rn(
      minmax((1 - (autonomy / 100) * 0.45) * def.taxScale * (1 + charterTaxSum), 0.25, 1.05),
      3
    );
    const sprawlWeight = rn(
      minmax(def.sprawlWeight * charterSprawlMult * (1 - (autonomy / 100) * 0.35), 0.35, 1.15),
      3
    );
    const ruralOutputMult = rn(minmax(1 + def.ruralMod + charterRuralSum, 0.7, 1.3), 3);
    const craftOutputMult = rn(minmax(1 + def.craftMod + charterCraftSum, 0.7, 1.4), 3);
    const devRateMult = rn(minmax(1 + def.devRateMod + charterDevSum, 0.65, 1.6), 3);
    const expandCostMult = rn(minmax(charterExpandMult, 0.7, 1.2), 3);
    const unrestMod = Math.round(def.unrestMod + charterUnrestSum - (autonomy / 100) * 10);
    const separatismGrowthMult = rn(minmax(def.separatismMult * charterSepMult, 0.35, 1.25), 3);
    const defenseMod = rn(minmax(def.defenseMod + charterDefSum, 0.85, 1.75), 2);

    return {
      autonomy,
      targetAutonomy,
      floor,
      cap,
      status,
      charters,
      taxRetentionMult,
      sprawlWeight,
      ruralOutputMult,
      craftOutputMult,
      devRateMult,
      expandCostMult,
      unrestMod,
      separatismGrowthMult,
      defenseMod
    };
  }

  getStateSummary(state: State | undefined): StateAutonomySummary {
    const byStatus: Record<ProvinceStatusId, number> = {
      crown_core: 0,
      integrated: 0,
      free_city: 0,
      frontier_march: 0,
      autonomous_territory: 0
    };
    if (!state?.i || state.removed || typeof pack === "undefined") {
      return { avgAutonomy: 0, taxRetentionMult: 1, avgSprawlWeight: 1, totalProvinces: 0, charterCount: 0, byStatus };
    }

    const provs = (pack.provinces ?? []).filter((p): p is Province =>
      Boolean(p?.i && !p.removed && p.state === state.i)
    );
    if (!provs.length) {
      return { avgAutonomy: 0, taxRetentionMult: 1, avgSprawlWeight: 1, totalProvinces: 0, charterCount: 0, byStatus };
    }

    let sumAuto = 0;
    let sumTax = 0;
    let sumSprawl = 0;
    let charterCount = 0;

    for (const p of provs) {
      const mods = this.getProvinceModifiers(p, state);
      byStatus[mods.status]++;
      sumAuto += mods.autonomy;
      sumTax += mods.taxRetentionMult;
      sumSprawl += mods.sprawlWeight;
      charterCount += mods.charters.length;
    }

    const n = provs.length;
    return {
      avgAutonomy: rn(sumAuto / n, 1),
      taxRetentionMult: rn(sumTax / n, 3),
      avgSprawlWeight: rn(sumSprawl / n, 3),
      totalProvinces: n,
      charterCount,
      byStatus
    };
  }

  backfillState(state: State): void {
    if (!state?.i || state.removed || typeof pack === "undefined") return;
    const provs = (pack.provinces ?? []).filter((p): p is Province =>
      Boolean(p?.i && !p.removed && p.state === state.i)
    );
    if (!provs.length) return;

    const capProvId = this.getCapitalProvinceId(state);
    const legacyAutoSet = new Set(state.politics?.autonomousProvinces ?? []);
    const isRepublicOrTrade = state.form === "Republic" || state.economy?.doctrine === "freeTrade";
    const isMilitaryOrMonarchy =
      state.form === "Monarchy" || state.politics?.constitution?.executive === "military_dictator";

    const syncedAuto: number[] = [];
    for (const p of provs) {
      p.charters = getValidCharters(p);
      if (capProvId && p.i === capProvId) {
        p.status = "crown_core";
        p.autonomy = 0;
        continue;
      }

      if (!p.status || !PROVINCE_STATUS_CATALOG[p.status] || p.status === "crown_core") {
        if (legacyAutoSet.has(p.i)) {
          p.status = "autonomous_territory";
        } else {
          const urban = p.urban || 0;
          const rural = p.rural || 0;
          const capBurg = p.burg ? pack.burgs?.[p.burg] : undefined;
          const isPortBurg = Boolean(capBurg?.port);
          const marchForm = /march|margrave/i.test(p.formName || "");
          if (marchForm && isMilitaryOrMonarchy) {
            p.status = "frontier_march";
          } else if (isRepublicOrTrade && (isPortBurg || urban >= 15) && urban > rural * 0.35) {
            p.status = "free_city";
          } else {
            p.status = "integrated";
          }
        }
      }

      if (typeof p.autonomy !== "number" || !Number.isFinite(p.autonomy)) {
        const target = this.getAutonomyTarget(p, state);
        p.autonomy = target;
      } else {
        const { floor, cap } = this.getAutonomyBounds(p, state);
        p.autonomy = Math.round(minmax(p.autonomy, floor, cap));
      }

      if (p.status === "autonomous_territory") syncedAuto.push(p.i);
    }

    if (state.politics) state.politics.autonomousProvinces = syncedAuto;
  }

  backfillAll(): void {
    if (typeof pack === "undefined") return;
    for (const st of pack.states ?? []) {
      if (st?.i && !st.removed) this.backfillState(st);
    }
  }

  setProvinceStatus(
    stateId: number,
    provinceId: number,
    status: ProvinceStatusId,
    mode?: PoliticalEditMode
  ): { ok: boolean; reason?: string } {
    if (typeof pack === "undefined") return { ok: false, reason: t("World not loaded.") };
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[provinceId];
    if (!state?.i || state.removed || !prov?.i || prov.removed || prov.state !== stateId) {
      return { ok: false, reason: t("Invalid state or province.") };
    }
    if (!PROVINCE_STATUS_CATALOG[status]) return { ok: false, reason: t("Invalid province status.") };

    const capProvId = this.getCapitalProvinceId(state);
    if (capProvId && provinceId === capProvId && status !== "crown_core") {
      return { ok: false, reason: t("Capital province must remain Crown Core.") };
    }
    if (status === "crown_core" && provinceId !== capProvId) {
      return { ok: false, reason: t("Only the capital province holds Crown Core status.") };
    }

    const prevStatus = this.getEffectiveStatus(prov, state);
    prov.status = status;
    const { floor, cap } = this.getAutonomyBounds(prov, state);
    const curAuto = typeof prov.autonomy === "number" ? prov.autonomy : this.getAutonomyTarget(prov, state);
    prov.autonomy = Math.round(minmax(curAuto, floor, cap));

    if (state.politics) {
      const autoSet = new Set(state.politics.autonomousProvinces ?? []);
      if (status === "autonomous_territory") autoSet.add(provinceId);
      else autoSet.delete(provinceId);
      state.politics.autonomousProvinces = Array.from(autoSet);

      const effectiveMode: PoliticalEditMode = mode ?? pack.states?.[0]?.politics?.defaultEditMode ?? "reform";
      if (effectiveMode === "reform" && prevStatus === "autonomous_territory" && status !== "autonomous_territory") {
        state.politics.reformPenalty = Math.min(30, (state.politics.reformPenalty || 0) + 3);
        state.politics.provinceSeparatism ??= {};
        state.politics.provinceSeparatism[provinceId] = Math.min(
          100,
          (state.politics.provinceSeparatism[provinceId] || 0) + 12
        );
      }
    }

    Pack.markChanged();
    return { ok: true };
  }

  toggleProvinceCharter(
    stateId: number,
    provinceId: number,
    charterId: ProvinceCharterId
  ): { ok: boolean; active?: boolean; reason?: string } {
    if (typeof pack === "undefined") return { ok: false, reason: t("World not loaded.") };
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[provinceId];
    if (!state?.i || state.removed || !prov?.i || prov.removed || prov.state !== stateId) {
      return { ok: false, reason: t("Invalid state or province.") };
    }
    if (!PROVINCE_CHARTER_CATALOG[charterId]) return { ok: false, reason: t("Invalid charter.") };

    const cur = getValidCharters(prov);
    const idx = cur.indexOf(charterId);
    let active = false;
    if (idx >= 0) {
      cur.splice(idx, 1);
    } else {
      if (cur.length >= MAX_PROVINCE_CHARTERS) {
        return {
          ok: false,
          reason: t("A province can hold at most {{max}} active charters.", { max: MAX_PROVINCE_CHARTERS })
        };
      }
      cur.push(charterId);
      active = true;
    }

    prov.charters = cur;
    const { floor, cap } = this.getAutonomyBounds(prov, state);
    const baseAuto = typeof prov.autonomy === "number" ? prov.autonomy : this.getAutonomyTarget(prov, state);
    prov.autonomy = Math.round(minmax(baseAuto, floor, cap));

    Pack.markChanged();
    return { ok: true, active };
  }

  adjustAutonomy(
    stateId: number,
    provinceId: number,
    delta: number
  ): { ok: boolean; autonomy?: number; reason?: string } {
    if (typeof pack === "undefined") return { ok: false, reason: t("World not loaded.") };
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[provinceId];
    if (!state?.i || state.removed || !prov?.i || prov.removed || prov.state !== stateId) {
      return { ok: false, reason: t("Invalid state or province.") };
    }
    const { floor, cap } = this.getAutonomyBounds(prov, state);
    const prev = this.getEffectiveAutonomy(prov, state);
    const next = Math.round(minmax(prev + delta, floor, cap));
    if (next === prev) {
      return {
        ok: false,
        autonomy: prev,
        reason:
          delta < 0
            ? t("Autonomy is already at its minimum floor ({{pct}}%).", { pct: floor })
            : t("Autonomy is already at its maximum cap ({{pct}}%).", { pct: cap })
      };
    }

    prov.autonomy = next;
    if (state.politics) {
      state.politics.provinceSeparatism ??= {};
      const curSep = state.politics.provinceSeparatism[provinceId] || 0;
      if (next < prev) {
        state.politics.provinceSeparatism[provinceId] = Math.min(100, rn(curSep + 12, 1));
        state.politics.reformPenalty = Math.min(30, (state.politics.reformPenalty || 0) + 2);
      } else {
        state.politics.provinceSeparatism[provinceId] = Math.max(0, rn(curSep - 15, 1));
      }
    }

    Pack.markChanged();
    return { ok: true, autonomy: next };
  }

  advanceCycle(months: number): void {
    if (typeof pack === "undefined" || months <= 0) return;
    const stepScale = Math.max(0.4, months / 3);
    for (const prov of pack.provinces ?? []) {
      if (!prov?.i || prov.removed || !prov.state) continue;
      const state = pack.states?.[prov.state];
      if (!state?.i || state.removed || state.form === "Anarchy") continue;

      const status = this.getEffectiveStatus(prov, state);
      if (status === "crown_core") {
        prov.autonomy = 0;
        continue;
      }

      const { floor, cap } = this.getAutonomyBounds(prov, state);
      const cur = this.getEffectiveAutonomy(prov, state);
      let target = this.getAutonomyTarget(prov, state);
      if (state.politics?.activeCrisis || state.diplomacy?.some(rel => rel === "Enemy")) {
        target = Math.min(cap, target + 8);
      }

      const speed = (prov.charters?.includes("martial_law") ? 4.0 : 2.5) * stepScale;
      const diff = target - cur;
      if (Math.abs(diff) <= 0.1) {
        prov.autonomy = Math.round(minmax(cur, floor, cap));
      } else {
        const move = Math.sign(diff) * Math.min(Math.abs(diff), speed);
        prov.autonomy = Math.round(minmax(cur + move, floor, cap));
      }
    }
  }
}

export const Autonomy = new AutonomyModule();
