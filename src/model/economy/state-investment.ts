import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { getEducationIndustryDiscount } from "@/model/political/law-modifiers";
import type { Province } from "@/model/political/provinces-generator";
import { levies, type State } from "@/model/political/states-generator";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";
import { EconomicShocks } from "./economic-shocks";
import { Goods } from "./goods-generator";

export const PROSPECT_COST = 250;
export const MAX_INDUSTRIAL_TIER = 3;

export function getProvinceExpandCost(state: State, prov: Province): number {
  const tier = Math.min(MAX_INDUSTRIAL_TIER, Math.max(0, prov.industrialTier || 0));
  return Math.round(
    350 * (tier + 1) * getEducationIndustryDiscount(state) * Autonomy.getProvinceModifiers(prov, state).expandCostMult
  );
}

/** Lets solvent states autonomously prospect provincial deposits and upgrade industrial tiers each cycle */
export function advanceStateInvestments(
  monthsPerStep: number,
  nextCycle: number,
  rng: () => number
): { prospectedDeposits: number; expandedProvinces: number } {
  const provinces = pack.provinces;
  const cells = pack.cells;
  const states = pack.states ?? [];
  if (!provinces?.length || !cells?.province || !cells?.good) {
    return { prospectedDeposits: 0, expandedProvinces: 0 };
  }

  let anyEligible = false;
  for (const state of states) {
    if (!state || !levies(state) || state.economy.fiscalCrisis) continue;
    if ((state.economy.treasuryReserve ?? 0) >= PROSPECT_COST + 150) {
      anyEligible = true;
      break;
    }
  }
  if (!anyEligible) return { prospectedDeposits: 0, expandedProvinces: 0 };

  const provsByState = new Map<number, Province[]>();
  for (const prov of provinces) {
    if (!prov?.i || prov.removed || !prov.state) continue;
    let list = provsByState.get(prov.state);
    if (!list) {
      list = [];
      provsByState.set(prov.state, list);
    }
    list.push(prov);
  }

  const provDepositCount = new Map<number, number>();
  const provEmptyCells = new Map<number, number[]>();
  const hArr = cells.h;
  const biomeArr = cells.biome;
  const desertBlocked = pack.biomes?.[11]?.habitability === 0;

  for (const cellId of cells.i) {
    const provId = cells.province[cellId];
    if (!provId) continue;
    if (cells.good[cellId]) {
      provDepositCount.set(provId, (provDepositCount.get(provId) || 0) + 1);
    } else if ((!hArr || hArr[cellId] >= 20) && !(desertBlocked && biomeArr?.[cellId] === 11)) {
      let empty = provEmptyCells.get(provId);
      if (!empty) {
        empty = [];
        provEmptyCells.set(provId, empty);
      }
      empty.push(cellId);
    }
  }

  let prospectedDeposits = 0;
  let expandedProvinces = 0;

  const sortedStates = states.filter(s => s && levies(s) && !s.economy.fiscalCrisis).sort((a, b) => a.i - b.i);

  for (const state of sortedStates) {
    const stateProvs = provsByState.get(state.i);
    if (!stateProvs?.length) continue;

    const reserve = state.economy.treasuryReserve ?? 0;
    const debt = state.economy.debt || 0;
    if (debt > Math.max(50, reserve * 0.5)) continue;

    const atWar = Boolean(state.diplomacy?.some(rel => rel === "Enemy"));
    let buffer = Math.max(
      60,
      Math.abs(Math.min(0, state.economy.treasury || 0)) * 6,
      (state.economy.collected || 0) * 1.5
    );
    if (atWar) buffer *= 1.6;
    const spendable = reserve - buffer;
    if (spendable < PROSPECT_COST) continue;

    const doctrine = state.economy.doctrine;
    let prob = Math.min(0.85, 0.14 * monthsPerStep);
    if (doctrine === "dirigiste" || doctrine === "mercantilist" || doctrine === "guild") prob += 0.1;
    if (spendable >= 250) prob += 0.12;
    if (atWar) prob *= 0.55;
    prob = Math.min(0.9, prob);
    if (rng() > prob) continue;

    // Best province for prospecting (fewest deposits, highest population tie-break)
    let prospectCandidate: Province | null = null;
    let bestProspectDeposits = Infinity;
    let bestProspectPop = -1;
    let totalStateDeposits = 0;

    // Best province for industrial expansion
    let expandCandidate: { prov: Province; cost: number; score: number } | null = null;

    for (const prov of stateProvs) {
      const deps = provDepositCount.get(prov.i) || 0;
      totalStateDeposits += deps;
      const pop = (prov.rural || 0) + (prov.urban || 0);
      if ((provEmptyCells.get(prov.i)?.length ?? 0) > 0) {
        if (deps < bestProspectDeposits || (deps === bestProspectDeposits && pop > bestProspectPop)) {
          bestProspectDeposits = deps;
          bestProspectPop = pop;
          prospectCandidate = prov;
        }
      }

      const tier = Math.min(MAX_INDUSTRIAL_TIER, Math.max(0, prov.industrialTier || 0));
      if (tier < MAX_INDUSTRIAL_TIER) {
        const cost = getProvinceExpandCost(state, prov);
        if (cost <= spendable) {
          const expandMult = Math.max(0.5, Autonomy.getProvinceModifiers(prov, state).expandCostMult);
          const score = ((prov.rural || 0) + (prov.urban || 0) * 1.8) / ((tier + 1) * expandMult);
          if (!expandCandidate || score > expandCandidate.score) {
            expandCandidate = { prov, cost, score };
          }
        }
      }
    }

    if (!prospectCandidate && !expandCandidate) continue;

    const avgDeposits = totalStateDeposits / stateProvs.length;
    const preferProspect = prospectCandidate && (!expandCandidate || rng() < (avgDeposits < 0.75 ? 0.6 : 0.35));

    let invested = false;
    if (preferProspect && prospectCandidate) {
      const candidateCells = provEmptyCells.get(prospectCandidate.i);
      const res = Goods.prospectProvince(prospectCandidate.i, { rng, candidateCells, skipSync: true });
      if (res.ok && res.good) {
        state.economy.treasuryReserve = rn(reserve - PROSPECT_COST, 2);
        prospectedDeposits++;
        invested = true;
        EconomicShocks.logEvent(
          nextCycle,
          "mineralRush",
          t("Survey Discovery: {{state}}", { state: state.name }),
          t("{{good}} in {{province}}", { good: res.good.name, province: prospectCandidate.name })
        );
      }
    }

    if (!invested && expandCandidate) {
      const { prov, cost } = expandCandidate;
      const tier = Math.min(MAX_INDUSTRIAL_TIER, Math.max(0, prov.industrialTier || 0));
      state.economy.treasuryReserve = rn(reserve - cost, 2);
      prov.industrialTier = tier + 1;
      expandedProvinces++;
    }
  }

  if (prospectedDeposits > 0) Goods.sync();
  if (prospectedDeposits > 0 || expandedProvinces > 0) Pack.markChanged();
  return { prospectedDeposits, expandedProvinces };
}
