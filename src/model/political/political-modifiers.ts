import {
  CONSTITUTION_PILLARS,
  getPillarOption,
  PRIVILEGE_CATALOG,
  PRIVILEGE_IDS,
  RULER_TRAIT_CATALOG,
  synthesizeRegime
} from "@/data/politics";
import { computeLawModifiers, getLawDoctrineSynergy } from "@/model/political/law-modifiers";
import type { State } from "@/model/political/states-generator";
import type { Constitution, PrivilegeId } from "@/types/politics";
import { minmax, rn } from "@/utils/number-utils";

const VALID_PRIVILEGE_SET = new Set<string>(PRIVILEGE_IDS);

export function computePoliticalTaxEfficiency(
  state: State,
  constitution: Constitution,
  privileges: PrivilegeId[],
  leadTaxMod: number
): number {
  let eff = 1 + leadTaxMod;
  for (const pillar of CONSTITUTION_PILLARS) {
    eff += getPillarOption(pillar.key, constitution[pillar.key]).taxEfficiencyMod;
  }
  for (const pid of new Set(privileges)) {
    if (VALID_PRIVILEGE_SET.has(pid)) eff += PRIVILEGE_CATALOG[pid]?.taxMod || 0;
  }
  const autoIds = new Set(state.politics?.autonomousProvinces ?? []);
  if (autoIds.size > 0) {
    const capCell = state.capital ? (pack.burgs?.[state.capital]?.cell ?? -1) : -1;
    const capProvId = capCell >= 0 ? pack.cells?.province?.[capCell] || 0 : 0;
    const livingProvs = (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === state.i);
    const autoCount = livingProvs.filter(p => p.i !== capProvId && autoIds.has(p.i)).length;
    const autoShare = livingProvs.length ? autoCount / livingProvs.length : 0;
    eff -= autoShare * 0.16;
  }
  eff += computeLawModifiers(state).taxEfficiencyMod;
  eff += getLawDoctrineSynergy(state.economy?.doctrine, state.politics?.laws).efficiencyMod;
  eff -= (state.politics?.activeCrisis?.outputPenalty || 0) * 0.5;
  return rn(minmax(eff, 0.6, 1.3), 3);
}

export function getPoliticalTaxEfficiency(state: State | undefined): number {
  if (!state?.i || state.removed || !state.politics?.constitution) return 1;
  const pol = state.politics;
  let leadTaxMod = 0;
  for (const traitId of pol.ruler?.traits ?? []) {
    leadTaxMod += RULER_TRAIT_CATALOG[traitId]?.taxMod || 0;
  }
  for (const minister of pol.cabinet ?? []) {
    if (minister.role === "treasurer") {
      leadTaxMod += minmax(minister.skill || 1, 1, 5) * 0.015;
    }
  }
  const privs = (pol.privileges ?? []).filter((p): p is PrivilegeId => VALID_PRIVILEGE_SET.has(p));
  return computePoliticalTaxEfficiency(state, pol.constitution, privs, leadTaxMod);
}

export function getPoliticalCourtCostMultiplier(state: State | undefined): number {
  if (!state?.i || state.removed || !state.politics?.constitution) return 1;
  let mult = 1 + computeLawModifiers(state).courtCostMod;
  for (const pillar of CONSTITUTION_PILLARS) {
    mult += getPillarOption(pillar.key, state.politics.constitution[pillar.key]).courtCostMod;
  }
  return rn(minmax(mult, 0.65, 1.35), 3);
}

export function getPoliticalCrisisOutputMultiplier(state: State | undefined): number {
  const penalty = state?.politics?.activeCrisis?.outputPenalty || 0;
  if (!penalty) return 1;
  return rn(minmax(1 - penalty, 0.7, 1), 3);
}

export function getDiplomaticTradeDiscount(stateA: number, stateB: number): number {
  const a = pack.states?.[stateA];
  const b = pack.states?.[stateB];
  if (!a?.i || !b?.i || a.removed || b.removed || a.i === b.i) return 0;
  if (!a.politics?.constitution || !b.politics?.constitution) return 0;
  if (a.diplomacy?.[b.i] === "Enemy" || b.diplomacy?.[a.i] === "Enemy") return 0;
  if (a.politics.ruler?.dynasty && a.politics.ruler.dynasty === b.politics.ruler?.dynasty) return 0.25;
  if (synthesizeRegime(a.politics.constitution).family === synthesizeRegime(b.politics.constitution).family) {
    return 0.1;
  }
  return 0;
}
