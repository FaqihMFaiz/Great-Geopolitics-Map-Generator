import { sum } from "d3";
import {
  type EconomicDoctrineId,
  getDoctrineModifiers,
  getSubsidyBoost,
  getTotalSubsidyShare,
  noSubsidies,
  type StateSubsidies
} from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Markets } from "@/model/economy/markets-generator";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { getWelfareLawEffects } from "@/model/political/law-modifiers";
import { Military } from "@/model/political/military-generator";
import { Politics } from "@/model/political/politics";
import { Stability } from "@/model/political/stability";
import type { StateBudget, TariffRule } from "@/model/political/states-generator";
import type { FiscalPoliticsPreview } from "@/types/politics";
import { minmax, rn } from "@/utils/number-utils";

export type PolicyDraft = {
  doctrine?: EconomicDoctrineId;
  salesTax: number;
  landTax: number;
  exportDuty: number;
  transitToll: number;
  pollTax: number;
  marketFee: number;
  budget: StateBudget;
  subsidies: StateSubsidies;
  mintingRate: number;
  rules: TariffRule[];
  adjustments: { name: string; value: number }[];
};

export type PolicySnapshot = {
  treasury: number;
  prosperityPct: number;
  tradeBalance: number;
  inflationPct: number;
  stabilityPct: number;
  collected: number;
  spent: number;
  subsidies: number;
  seigniorage: number;
  welfare?: number;
  institutionUpkeep?: number;
  armyPayroll?: number;
};

export type PolicyProjection = {
  hasChanges: boolean;
  baseline: PolicySnapshot;
  projected: PolicySnapshot;
  deltas: {
    treasury: number;
    prosperityPct: number;
    tradeBalance: number;
    inflationPct: number;
    stabilityPct: number;
  };
  politics?: FiscalPoliticsPreview;
};

function resolvePartnerTariffFactor(
  stateId: number,
  partnerId: number,
  rules: TariffRule[]
): { blocked: boolean; avgRate: number } {
  if (!Taxes.isForeign(stateId, partnerId)) return { blocked: false, avgRate: 0 };
  if (TradeDiplomacy.isBlocked(stateId, partnerId)) return { blocked: true, avgRate: 0 };
  if (TradeDiplomacy.sameCustomsUnion(stateId, partnerId)) return { blocked: false, avgRate: 0 };
  const pact = TradeDiplomacy.getTradePact(stateId, partnerId);
  if (pact === "freeTrade") return { blocked: false, avgRate: 0 };

  let bestRank = -1;
  let bestRate = 0;
  let allBlocked = false;
  let partialEmbargoCount = 0;

  for (const rule of rules) {
    if (rule.states !== "all" && !rule.states.includes(partnerId)) continue;
    if (rule.rate === "embargo") {
      if (rule.goods === "all") allBlocked = true;
      else partialEmbargoCount += rule.goods.length;
      continue;
    }
    const rank = (rule.states === "all" ? 0 : 2) + (rule.goods === "all" ? 0 : 1);
    if (rank >= bestRank) {
      bestRank = rank;
      bestRate = rule.rate;
    }
  }

  if (allBlocked) return { blocked: true, avgRate: 0 };
  if (bestRank <= 1) {
    const union = TradeDiplomacy.getStateUnion(stateId);
    if (union) bestRate = Math.max(bestRate, union.externalTariff);
  }
  if (pact === "preferential") bestRate *= 0.5;
  if (partialEmbargoCount > 0) bestRate = Math.max(bestRate, Math.min(0.4, partialEmbargoCount * 0.04));
  return { blocked: false, avgRate: bestRate };
}

function estimateTariffRevenue(stateId: number, rules: TariffRule[], scaleFactor: number): number {
  const trade = Accounts.getTrade(stateId);
  if (trade.imports <= 0) {
    let avg = 0;
    let n = 0;
    for (const r of rules) {
      if (r.rate !== "embargo") {
        avg += r.rate;
        n++;
      }
    }
    return n > 0 ? (avg / n) * 5 * scaleFactor : 0;
  }

  let total = 0;
  for (const [partnerId, row] of trade.partners) {
    if (!Taxes.isForeign(stateId, partnerId) || row.imports <= 0) continue;
    const { blocked, avgRate } = resolvePartnerTariffFactor(stateId, partnerId, rules);
    if (blocked) continue;
    const demandElasticity = minmax(1 - Math.max(0, avgRate - 0.1) * 0.45, 0.35, 1.08);
    total += row.imports * avgRate * demandElasticity * scaleFactor;
  }
  return total;
}

function sameRules(a: TariffRule[], b: TariffRule[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((ra, idx) => {
    const rb = b[idx];
    if (!rb || ra.rate !== rb.rate) return false;
    const sa = Array.isArray(ra.states) ? ra.states.join(",") : "all";
    const sb = Array.isArray(rb.states) ? rb.states.join(",") : "all";
    const ga = Array.isArray(ra.goods) ? ra.goods.join(",") : "all";
    const gb = Array.isArray(rb.goods) ? rb.goods.join(",") : "all";
    return sa === sb && ga === gb;
  });
}

function sameDraft(state: (typeof pack.states)[number], draft: PolicyDraft): boolean {
  const e = state.economy;
  const sub = { ...noSubsidies(), ...e.subsidies };
  const adjA = (e.adjustments ?? []).map(x => `${x.name}:${x.value}`).join("|");
  const adjB = draft.adjustments.map(x => `${x.name}:${x.value}`).join("|");
  return (
    (e.doctrine || undefined) === (draft.doctrine || undefined) &&
    Math.abs((e.salesTax || 0) - draft.salesTax) < 1e-4 &&
    Math.abs((e.landTax || 0) - draft.landTax) < 1e-4 &&
    Math.abs((e.exportDuty || 0) - draft.exportDuty) < 1e-4 &&
    Math.abs((e.transitToll || 0) - draft.transitToll) < 1e-4 &&
    Math.abs((e.pollTax || 0) - draft.pollTax) < 1e-4 &&
    Math.abs((e.marketFee || 0) - draft.marketFee) < 1e-2 &&
    Math.abs((e.mintingRate || 0) - draft.mintingRate) < 1e-4 &&
    EXPENSES.every(k => e.budget[k] === draft.budget[k]) &&
    e.budget.corruption === draft.budget.corruption &&
    sub.rural === draft.subsidies.rural &&
    sub.craft === draft.subsidies.craft &&
    sub.trade === draft.subsidies.trade &&
    adjA === adjB &&
    sameRules(e.tariffs ?? [], draft.rules)
  );
}

/** Projects What-If deltas before committing tax, tariff, budget, subsidy, minting, or doctrine edits */
export function projectStatePolicy(stateId: number, draft: PolicyDraft): PolicyProjection {
  const state = pack.states?.[stateId];
  const zero: PolicySnapshot = {
    treasury: 0,
    prosperityPct: 0,
    tradeBalance: 0,
    inflationPct: 0,
    stabilityPct: 0,
    collected: 0,
    spent: 0,
    subsidies: 0,
    seigniorage: 0
  };
  if (!stateId || !state || state.removed) {
    return {
      hasChanges: false,
      baseline: zero,
      projected: zero,
      deltas: { treasury: 0, prosperityPct: 0, tradeBalance: 0, inflationPct: 0, stabilityPct: 0 }
    };
  }

  const accounts = Accounts.ofState(stateId);
  const budgetAcc = Accounts.getBudget(stateId);
  const tradeAcc = Accounts.getTrade(stateId);
  const currentSpent = sum(Object.values(state.economy.spent ?? {}));
  const currentMint = state.economy.mintingRate || 0;
  const currentCollected =
    state.economy.collected ||
    budgetAcc.salesTax +
      budgetAcc.exportDuties +
      budgetAcc.tariffs +
      budgetAcc.landTax +
      budgetAcc.transitTolls +
      budgetAcc.pollTax +
      budgetAcc.marketFees +
      budgetAcc.adjustments;
  const currentSeigniorage = state.economy.seigniorage ?? rn(Math.max(0, currentCollected) * currentMint * 0.6, 2);
  const currentWelfare =
    state.economy.welfareSpent ?? rn(Math.max(0, currentCollected) * getWelfareLawEffects(state).upkeepShare, 2);
  const currentInstitutionUpkeep =
    state.economy.institutionSpent ?? (Taxes.getInstitutionDailyUpkeep?.(state, currentCollected) || 0);
  const currentArmyPayroll = state.economy.armyPayroll ?? (Taxes.getArmyDailyPayroll?.(state) || 0);
  const baseProsperityPct = rn((accounts?.prosperity ?? 0) * 100, 2);
  const baseTradeBal = rn(tradeAcc.exports - tradeAcc.imports, 2);
  const baseInflationPct = rn((state.economy.inflation || 0) * 100, 2);
  const baseStabilityPct = rn((Stability.get(stateId)?.stability ?? 0.5) * 100, 2);

  const baseline: PolicySnapshot = {
    treasury: rn(state.economy.treasury || 0, 2),
    prosperityPct: baseProsperityPct,
    tradeBalance: baseTradeBal,
    inflationPct: baseInflationPct,
    stabilityPct: baseStabilityPct,
    collected: rn(currentCollected, 2),
    spent: rn(currentSpent, 2),
    subsidies: rn(state.economy.subsidySpent || budgetAcc.subsidies || 0, 2),
    seigniorage: rn(currentSeigniorage, 2),
    welfare: rn(currentWelfare, 2),
    institutionUpkeep: rn(currentInstitutionUpkeep, 2),
    armyPayroll: rn(currentArmyPayroll, 2)
  };

  if (sameDraft(state, draft)) {
    const politics = Politics.previewFiscalImpact(stateId, draft) ?? undefined;
    return {
      hasChanges: false,
      baseline,
      projected: { ...baseline },
      deltas: { treasury: 0, prosperityPct: 0, tradeBalance: 0, inflationPct: 0, stabilityPct: 0 },
      politics
    };
  }

  // Output multiplier shift from Doctrine + Sector Subsidies
  const curMods = getDoctrineModifiers(state);
  const draftStateStub = { removed: state.removed, economy: { doctrine: draft.doctrine, subsidies: draft.subsidies } };
  const newMods = getDoctrineModifiers(draftStateStub);

  const curRuralMult = curMods.ruralOutputMult * getSubsidyBoost(state, "rural");
  const newRuralMult = newMods.ruralOutputMult * getSubsidyBoost(draftStateStub, "rural");
  const ruralScale = curRuralMult > 0 ? newRuralMult / curRuralMult : 1;

  const curCraftMult = curMods.craftOutputMult * getSubsidyBoost(state, "craft");
  const newCraftMult = newMods.craftOutputMult * getSubsidyBoost(draftStateStub, "craft");
  const craftScale = curCraftMult > 0 ? newCraftMult / curCraftMult : 1;

  const curTradeMult = getSubsidyBoost(state, "trade");
  const newTradeMult = getSubsidyBoost(draftStateStub, "trade");
  const tradeScale = curTradeMult > 0 ? newTradeMult / curTradeMult : 1;

  // Tax base scaling (high taxes damp commercial turnover slightly)
  const taxDrag = minmax(1 - Math.max(0, draft.salesTax - state.economy.salesTax) * 0.35, 0.65, 1.15);
  const actScale = (ruralScale * 0.35 + craftScale * 0.45 + tradeScale * 0.2) * taxDrag;

  const salesRateCur = state.economy.salesTax || 0;
  const salesBase = salesRateCur > 0.001 ? budgetAcc.salesTax / salesRateCur : (accounts?.manufacturing || 0) * 0.5;
  const projSales = salesBase * draft.salesTax * craftScale * taxDrag;

  const landRateCur = state.economy.landTax || 0;
  const landBase = landRateCur > 0.001 ? budgetAcc.landTax / landRateCur : accounts?.rural || 0;
  const projLand = landBase * draft.landTax * ruralScale;

  const exportRateCur = state.economy.exportDuty || 0;
  const foreignSalesVolume = tradeAcc.exports > 0 ? tradeAcc.exports : (accounts?.manufacturing || 0) * 0.15;
  const exportBase = exportRateCur > 0.001 ? budgetAcc.exportDuties / exportRateCur : foreignSalesVolume * 0.85;
  const exportElasticity = minmax(1 - Math.max(0, draft.exportDuty - exportRateCur) * 0.7, 0.4, 1.2);
  const projExportDuty = exportBase * draft.exportDuty * craftScale * exportElasticity;

  const tollCur = state.economy.transitToll || 0;
  const tollBase = tollCur > 0.001 ? budgetAcc.transitTolls / tollCur : tradeAcc.exports * 0.25;
  const projTransit =
    tollBase * draft.transitToll * minmax(1 - Math.max(0, draft.transitToll - tollCur) * 0.5, 0.6, 1.1);

  const pollCur = state.economy.pollTax || 0;
  const popPoints = accounts?.people ?? (state.rural || 0) + (state.urban || 0);
  const pollBase = pollCur > 0.001 ? Math.min(popPoints, budgetAcc.pollTax / pollCur) : popPoints * 0.75;
  const projPoll = pollBase * draft.pollTax;

  const feeCur = state.economy.marketFee || 0;
  const marketCount = budgetAcc.markets || (pack.markets ?? []).filter(m => Markets.getState(m) === stateId).length;
  const feeMultCur = curMods.marketFeeMult || 1;
  const feeMultNew = newMods.marketFeeMult || 1;
  const projMarketFees =
    feeCur > 0
      ? budgetAcc.marketFees * (draft.marketFee / feeCur) * (feeMultNew / feeMultCur)
      : marketCount * draft.marketFee * feeMultNew;

  // Compute exact baseline vs draft partner tariff projection to extract tariffDelta clean of estimation noise
  const curTariffEst = estimateTariffRevenue(stateId, state.economy.tariffs ?? [], 1);
  const newTariffEst = estimateTariffRevenue(stateId, draft.rules, actScale);
  const projTariffs = Math.max(0, budgetAcc.tariffs + (newTariffEst - curTariffEst));

  const adjDelta = sum(draft.adjustments, x => x.value) - budgetAcc.adjustments;
  const projCollected =
    projSales +
    projExportDuty +
    projTariffs +
    projLand +
    projTransit +
    projPoll +
    projMarketFees +
    budgetAcc.adjustments +
    adjDelta;

  // Curbed corruption follows Administration ratio
  const setCorrRatio =
    (state.economy.budget.corruption || 0) > 0 ? draft.budget.corruption / state.economy.budget.corruption : 1;
  const baseTen = Corruption.getStateTendency(state);
  const curCurbed = Corruption.ofState(state, currentCollected);
  const draftedTendency = state.economy.budget.corruption > 0 ? draft.budget.corruption : baseTen;
  const adminScale =
    state.economy.budget.administration > 0 ? draft.budget.administration / state.economy.budget.administration : 1;
  const curReduction = Math.max(0, baseTen - curCurbed);
  const projCurbedCorr = Math.min(
    100,
    Math.max(0, draftedTendency * (state.economy.budget.corruption > 0 ? 1 : setCorrRatio) - curReduction * adminScale)
  );

  const totalExpensePct = sum(EXPENSES.map(e => draft.budget[e]));
  const totalSubsidyPct = getTotalSubsidyShare(draft.subsidies);
  const positiveCollected = Math.max(0, projCollected);
  const projPocketed = (positiveCollected * totalExpensePct * projCurbedCorr) / 10000;
  const projSubsidies = (positiveCollected * totalSubsidyPct) / 100;

  // State orders scale proportionally with available budget * tax collected
  const curExpensePct = sum(EXPENSES.map(e => state.economy.budget[e]));
  const curAllocated = Math.max(0.01, (Math.max(0, currentCollected) * curExpensePct) / 100);
  const newAllocated = (positiveCollected * totalExpensePct) / 100;
  const spendRatio = currentSpent > 0 ? minmax(newAllocated / curAllocated, 0, 3) : 1;
  const projSpent =
    currentSpent > 0
      ? (currentSpent * spendRatio * (1 - projCurbedCorr / 100)) / Math.max(0.1, 1 - curCurbed / 100)
      : newAllocated * (1 - projCurbedCorr / 100);

  const projSeigniorage = positiveCollected * draft.mintingRate * 0.6;
  const projWelfare = rn(positiveCollected * getWelfareLawEffects(state).upkeepShare, 2);
  const projInstitutionUpkeep = Taxes.getInstitutionDailyUpkeep?.(state, projCollected) || 0;
  const projArmyPayroll = Taxes.getArmyDailyPayroll?.(state) || 0;
  const curLedgerBal =
    currentCollected +
    currentSeigniorage -
    (state.economy.pocketed ?? budgetAcc.corruption ?? 0) -
    currentSpent -
    (state.economy.subsidySpent ?? budgetAcc.subsidies ?? 0) -
    currentWelfare -
    currentInstitutionUpkeep -
    currentArmyPayroll;
  const baselineOffset = (state.economy.treasury || 0) - curLedgerBal;
  const projTreasury =
    projCollected +
    projSeigniorage -
    projPocketed -
    projSpent -
    projSubsidies -
    projWelfare -
    projInstitutionUpkeep -
    projArmyPayroll +
    baselineOffset;

  // Inflation delta mirrors simulation target: 0.85 * mint + scarcity push from embargoes/tariffs
  let curTradeBlockShare = 0;
  let newTradeBlockShare = 0;
  let curAvgTariff = 0;
  let newAvgTariff = 0;
  let partnerTotalImp = 0;
  for (const [partnerId, row] of tradeAcc.partners) {
    if (!Taxes.isForeign(stateId, partnerId) || row.imports <= 0) continue;
    partnerTotalImp += row.imports;
    const cRes = resolvePartnerTariffFactor(stateId, partnerId, state.economy.tariffs ?? []);
    const nRes = resolvePartnerTariffFactor(stateId, partnerId, draft.rules);
    if (cRes.blocked) curTradeBlockShare += row.imports;
    else curAvgTariff += row.imports * cRes.avgRate;
    if (nRes.blocked) newTradeBlockShare += row.imports;
    else newAvgTariff += row.imports * nRes.avgRate;
  }
  const importDenom = Math.max(1, partnerTotalImp);
  const blockShift = (newTradeBlockShare - curTradeBlockShare) / importDenom;
  const tariffShift = (newAvgTariff - curAvgTariff) / importDenom;

  const curInfl = state.economy.inflation || 0;
  const targetInflDelta =
    (draft.mintingRate - currentMint) * 0.85 + Math.max(0, blockShift) * 0.08 + tariffShift * 0.06;
  const projInfl = minmax(
    curInfl * 0.88 + Math.max(0, curInfl + targetInflDelta) * 0.12 + (draft.mintingRate - currentMint) * 0.08,
    0,
    1
  );
  const deltaInflationPct = rn((projInfl - curInfl) * 100, 2);

  // Trade balance delta: craft/rural output & trade subsidy boost exports; export duties & inflation damp exports; tariffs/embargoes damp imports
  const exportDelta =
    tradeAcc.exports *
    (craftScale * 0.55 +
      ruralScale * 0.25 +
      tradeScale * 0.2 -
      1 -
      (draft.exportDuty - exportRateCur) * 0.85 -
      (projInfl - curInfl) * 0.5 -
      blockShift * 0.35);
  const importCarriageDelta = ((newMods.importCarriageMult || 1) - (curMods.importCarriageMult || 1)) * 0.4;
  const importDelta =
    tradeAcc.imports *
    ((draft.salesTax - state.economy.salesTax) * -0.15 - tariffShift * 0.55 - blockShift * 0.8 - importCarriageDelta);
  const projTradeBalance = tradeAcc.exports + exportDelta - (tradeAcc.imports + importDelta);

  // Prosperity delta: infrastructure provision (15% of prosperity) + tax/tariff drag + inflation erosion
  const curInfra = StateOrders.getProvision(state, "infrastructure");
  const infraRatio =
    state.economy.budget.infrastructure > 0 ? draft.budget.infrastructure / state.economy.budget.infrastructure : 1;
  const projInfra = minmax(curInfra * infraRatio * (positiveCollected / Math.max(1, currentCollected)), 0, 1);
  const infraProsperityShift = (projInfra - curInfra) * 15;
  const taxBurdenShift =
    ((draft.salesTax - state.economy.salesTax) * 34 +
      (draft.landTax - landRateCur) * 16 +
      (draft.pollTax - pollCur) * 5 +
      tariffShift * 14 +
      blockShift * 12) *
    -1;
  const subsidyProsperityLift = ((ruralScale + craftScale + tradeScale) / 3 - 1) * 12;
  const inflationErosion = -(projInfl - curInfl) * 45;
  const projProsperityPct = minmax(
    baseProsperityPct + infraProsperityShift + taxBurdenShift + subsidyProsperityLift + inflationErosion,
    0,
    100
  );

  // Projected Stability mirrors Stability parts: prosperity, court, army upkeep, corruption, tax burden, inflation, affordability
  const gdpBase = Math.max(1, accounts?.product || 1);
  const adjDeltaOnly = Math.max(0, projCollected - sum(draft.adjustments, x => x.value));
  const curTaxOnly = Math.max(0, currentCollected - budgetAcc.adjustments);
  const curBurdenPart = -15 * Math.min(1, curTaxOnly / gdpBase / 0.5);
  const projBurdenPart =
    -15 * Math.min(1, adjDeltaOnly / Math.max(1, gdpBase * (1 + (projProsperityPct - baseProsperityPct) / 100)) / 0.5);

  const taxWindfallScale = Math.min(1.08, Math.sqrt(positiveCollected / Math.max(1, currentCollected)));
  const curCourtProv = StateOrders.getProvision(state, "court");
  const courtRatio =
    state.economy.budget.court > 0 ? draft.budget.court / state.economy.budget.court : draft.budget.court > 0 ? 1.5 : 1;
  const projCourtProv = minmax(curCourtProv * courtRatio * taxWindfallScale, 0, 1);

  const curUpkeep = Military.getUpkeep(stateId);
  const milRatio =
    state.economy.budget.military > 0
      ? draft.budget.military / state.economy.budget.military
      : draft.budget.military > 0
        ? 1.4
        : 1;
  const projUpkeep = minmax(curUpkeep * milRatio * taxWindfallScale, 0, 1);
  const troops = (state.military ?? []).reduce((acc, r) => acc + (r.a || 0), 0);
  const armyShare = popPoints > 0 ? Math.min(1, troops / popPoints / 0.005) : 0;

  const prosStabShift = Math.min(50, projProsperityPct) - Math.min(50, baseProsperityPct);
  const courtStabShift = (projCourtProv - curCourtProv) * 25;
  const armyStabShift = armyShare * (projUpkeep - curUpkeep) * 30;
  const corrStabShift = -(Math.min(40, projCurbedCorr) - Math.min(40, curCurbed)) * 0.5;
  const burdenStabShift = (projBurdenPart - curBurdenPart) * 1.4;
  const inflStabShift = -(projInfl - curInfl) * 25;
  const affordStabShift = (taxBurdenShift + inflationErosion) * 0.6;

  const projStabilityPct = minmax(
    baseStabilityPct +
      prosStabShift +
      courtStabShift +
      armyStabShift +
      corrStabShift +
      burdenStabShift +
      inflStabShift +
      affordStabShift,
    0,
    100
  );

  const projected: PolicySnapshot = {
    treasury: rn(projTreasury, 2),
    prosperityPct: rn(projProsperityPct, 2),
    tradeBalance: rn(projTradeBalance, 2),
    inflationPct: rn(projInfl * 100, 2),
    stabilityPct: rn(projStabilityPct, 2),
    collected: rn(projCollected, 2),
    spent: rn(projSpent, 2),
    subsidies: rn(projSubsidies, 2),
    seigniorage: rn(projSeigniorage, 2),
    welfare: rn(projWelfare, 2),
    institutionUpkeep: rn(projInstitutionUpkeep, 2),
    armyPayroll: rn(projArmyPayroll, 2)
  };

  const politics = Politics.previewFiscalImpact(stateId, draft) ?? undefined;

  return {
    hasChanges: true,
    baseline,
    projected,
    deltas: {
      treasury: rn(projected.treasury - baseline.treasury, 1),
      prosperityPct: rn(projected.prosperityPct - baseline.prosperityPct, 1),
      tradeBalance: rn(projected.tradeBalance - baseline.tradeBalance, 1),
      inflationPct: rn(deltaInflationPct, 1),
      stabilityPct: rn(projected.stabilityPct - baseline.stabilityPct, 1)
    },
    politics
  };
}
