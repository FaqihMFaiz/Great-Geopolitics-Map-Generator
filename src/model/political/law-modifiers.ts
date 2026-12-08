import type { EconomicDoctrineId } from "@/data/economic-doctrines";
import { getLawOption, LAW_CATEGORY_IDS } from "@/data/laws";
import type { State } from "@/model/political/states-generator";
import type { LawCategoryId, LawModifiers, StateLawCode } from "@/types/laws";
import type { Constitution, EstateId } from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

const EMPTY_MODIFIERS: LawModifiers = {
  taxEfficiencyMod: 0,
  ruralOutputMod: 0,
  craftOutputMod: 0,
  devRateMod: 0,
  popGrowthMod: 0,
  courtCostMod: 0,
  militaryUpkeepMod: 0,
  militaryPowerMod: 0,
  warExhaustionMod: 0,
  adminCapMod: 0,
  corruptionMod: 0,
  unrestMod: 0,
  legitimacyMod: 0,
  estateCloutBonus: {},
  estateApprovalMod: {}
};

const IDEOLOGY_CATEGORIES: LawCategoryId[] = [
  "labor_land",
  "press_speech",
  "citizenship",
  "church_state",
  "legal_system"
];

export function computeLawModifiers(state: State | undefined): LawModifiers {
  const laws = state?.politics?.laws;
  if (!state?.i || state.removed || !laws) return { ...EMPTY_MODIFIERS, estateCloutBonus: {}, estateApprovalMod: {} };

  let taxEfficiencyMod = 0;
  let ruralOutputMod = 0;
  let craftOutputMod = 0;
  let devRateMod = 0;
  let popGrowthMod = 0;
  let courtCostMod = 0;
  let militaryUpkeepMod = 0;
  let militaryPowerMod = 0;
  let warExhaustionMod = 0;
  let adminCapMod = 0;
  let corruptionMod = 0;
  let unrestMod = 0;
  let legitimacyMod = 0;
  const estateCloutBonus: Partial<Record<EstateId, number>> = {};
  const estateApprovalMod: Partial<Record<EstateId, number>> = {};

  for (const cat of LAW_CATEGORY_IDS) {
    const opt = getLawOption(cat, laws[cat]);
    if (opt.taxEfficiencyMod) taxEfficiencyMod += opt.taxEfficiencyMod;
    if (opt.ruralOutputMod) ruralOutputMod += opt.ruralOutputMod;
    if (opt.craftOutputMod) craftOutputMod += opt.craftOutputMod;
    if (opt.devRateMod) devRateMod += opt.devRateMod;
    if (opt.popGrowthMod) popGrowthMod += opt.popGrowthMod;
    if (opt.courtCostMod) courtCostMod += opt.courtCostMod;
    if (opt.militaryUpkeepMod) militaryUpkeepMod += opt.militaryUpkeepMod;
    if (opt.militaryPowerMod) militaryPowerMod += opt.militaryPowerMod;
    if (opt.warExhaustionMod) warExhaustionMod += opt.warExhaustionMod;
    if (opt.adminCapMod) adminCapMod += opt.adminCapMod;
    if (opt.corruptionMod) corruptionMod += opt.corruptionMod;
    if (opt.unrestMod) unrestMod += opt.unrestMod;
    if (opt.legitimacyMod) legitimacyMod += opt.legitimacyMod;

    if (opt.estateCloutBonus) {
      for (const [eid, val] of Object.entries(opt.estateCloutBonus)) {
        const key = eid as EstateId;
        if (val) estateCloutBonus[key] = (estateCloutBonus[key] || 0) + val;
      }
    }
    if (opt.estateApprovalMod) {
      for (const [eid, val] of Object.entries(opt.estateApprovalMod)) {
        const key = eid as EstateId;
        if (val) estateApprovalMod[key] = (estateApprovalMod[key] || 0) + val;
      }
    }
  }

  return {
    taxEfficiencyMod: rn(minmax(taxEfficiencyMod, -0.25, 0.25), 3),
    ruralOutputMod: rn(minmax(ruralOutputMod, -0.2, 0.25), 3),
    craftOutputMod: rn(minmax(craftOutputMod, -0.2, 0.25), 3),
    devRateMod: rn(minmax(devRateMod, -0.2, 0.35), 3),
    popGrowthMod: rn(minmax(popGrowthMod, -0.004, 0.004), 5),
    courtCostMod: rn(minmax(courtCostMod, -0.25, 0.3), 3),
    militaryUpkeepMod: rn(minmax(militaryUpkeepMod, -0.25, 0.3), 3),
    militaryPowerMod: rn(minmax(militaryPowerMod, -0.15, 0.2), 3),
    warExhaustionMod: rn(minmax(warExhaustionMod, -0.25, 0.25), 3),
    adminCapMod: rn(minmax(adminCapMod, -20, 30), 1),
    corruptionMod: rn(minmax(corruptionMod, -12, 14), 1),
    unrestMod: rn(minmax(unrestMod, -14, 14), 1),
    legitimacyMod: rn(minmax(legitimacyMod, -10, 12), 1),
    estateCloutBonus,
    estateApprovalMod
  };
}

export function getLawOutputMultiplier(state: State | undefined, kind: "rural" | "craft"): number {
  const mods = computeLawModifiers(state);
  const delta = kind === "rural" ? mods.ruralOutputMod : mods.craftOutputMod;
  return delta ? rn(minmax(1 + delta, 0.75, 1.3), 3) : 1;
}

export function getLawIdeologicalOpinion(stateAId: number, stateBId: number): number {
  if (typeof pack === "undefined") return 0;
  const aLaws = pack.states?.[stateAId]?.politics?.laws;
  const bLaws = pack.states?.[stateBId]?.politics?.laws;
  if (!aLaws || !bLaws) return 0;

  let diffSum = 0;
  let compared = 0;
  for (const cat of IDEOLOGY_CATEGORIES) {
    if (!aLaws[cat] || !bLaws[cat]) continue;
    const axA = getLawOption(cat, aLaws[cat]).ideologyAxis ?? 0;
    const axB = getLawOption(cat, bLaws[cat]).ideologyAxis ?? 0;
    diffSum += Math.abs(axA - axB);
    compared++;
  }
  if (!compared) return 0;
  const avgDiff = diffSum / compared; // 0..4
  if (avgDiff <= 0.75) return Math.round((1 - avgDiff / 0.75) * 10 + 2);
  if (avgDiff >= 2.0) return -Math.min(12, Math.round((avgDiff - 1.5) * 5));
  return 0;
}

export function getLawConstitutionalFriction(
  constitution: Constitution | undefined,
  category: LawCategoryId,
  lawId: string
): { opposeMod: number; turmoilMod: number; favored?: boolean; note?: string } {
  if (!constitution) return { opposeMod: 0, turmoilMod: 0 };

  if (
    (category === "press_speech" && lawId === "free_press") ||
    (category === "legal_system" && lawId === "constitutional_rights")
  ) {
    if (constitution.legislature === "none" && constitution.judiciary === "ruler_prerogative") {
      return { opposeMod: 15, turmoilMod: 5, note: t("Clashes with autocratic constitution (+15% opposition)") };
    }
  }
  if (category === "church_state" && lawId === "theocratic_supremacy") {
    if (constitution.executive === "supreme_cleric") {
      return {
        opposeMod: -12,
        turmoilMod: -2,
        favored: true,
        note: t("Reinforces sacred executive (-12% opposition)")
      };
    }
    if (constitution.executive === "elected_president" && constitution.judiciary === "independent") {
      return { opposeMod: 16, turmoilMod: 4, note: t("Clashes with secular republic (+16% opposition)") };
    }
  }
  if (category === "church_state" && lawId === "secular_separation" && constitution.executive === "supreme_cleric") {
    return { opposeMod: 18, turmoilMod: 5, note: t("Clashes with theocratic executive (+18% opposition)") };
  }
  if (category === "bureaucracy" && lawId === "local_self_gov") {
    if (constitution.structure === "federal" || constitution.structure === "confederation") {
      return { opposeMod: -10, turmoilMod: -2, favored: true, note: t("Aligned with decentralized constitution") };
    }
    if (constitution.structure === "unitary" && constitution.legislature === "none") {
      return { opposeMod: 12, turmoilMod: 3, note: t("Resisted by centralized autocracy (+12% opposition)") };
    }
  }
  if (category === "labor_land" && lawId === "serfdom" && constitution.franchise === "universal") {
    return { opposeMod: 18, turmoilMod: 5, note: t("Incompatible with universal franchise (+18% opposition)") };
  }
  if (
    category === "military_service" &&
    lawId === "mass_conscription" &&
    constitution.executive === "military_dictator"
  ) {
    return { opposeMod: -10, turmoilMod: -2, favored: true, note: t("Backed by military junta") };
  }
  return { opposeMod: 0, turmoilMod: 0 };
}

export function getLawDoctrineSynergy(
  doctrine: EconomicDoctrineId | undefined,
  laws: StateLawCode | undefined
): { efficiencyMod: number; warnings: string[]; bonuses: string[] } {
  if (!doctrine || !laws) return { efficiencyMod: 0, warnings: [], bonuses: [] };
  let mod = 0;
  const warnings: string[] = [];
  const bonuses: string[] = [];

  if (doctrine === "freeTrade" && laws.labor_land === "serfdom") {
    mod -= 0.025;
    warnings.push(t("Free Trade + Hereditary Serfdom drags labor mobility (-2.5% tax eff.)"));
  }
  if (doctrine === "freeTrade" && laws.migration === "closed_borders") {
    mod -= 0.025;
    warnings.push(t("Free Trade + Closed Frontiers chokes merchant inflow (-2.5% tax eff.)"));
  }
  if (doctrine === "dirigiste" && laws.press_speech === "free_press") {
    mod -= 0.025;
    warnings.push(t("Dirigiste Command + Free Press fuels policy friction (-2.5% tax eff.)"));
  }
  if (doctrine === "guild" && laws.labor_land === "wage_factory_act") {
    mod -= 0.025;
    warnings.push(t("Guild monopolies clash with Wage & Manufactory Code (-2.5% tax eff.)"));
  }
  if (doctrine === "agrarian" && laws.taxation === "progressive_income") {
    mod -= 0.025;
    warnings.push(t("Agrarian doctrine + Graduated Wealth Levy alienates manor lords (-2.5% tax eff.)"));
  }

  if (doctrine === "freeTrade" && (laws.migration === "open_asylum" || laws.taxation === "customs_excise")) {
    mod += 0.02;
    bonuses.push(t("Free Trade + Open Guilds/Customs lifts commercial throughput (+2% tax eff.)"));
  }
  if (
    doctrine === "mercantilist" &&
    (laws.taxation === "customs_excise" || laws.migration === "chartered_settlement")
  ) {
    mod += 0.02;
    bonuses.push(t("Mercantilism + Customs/Chartered Settlement reinforces state revenue (+2% tax eff.)"));
  }
  if (doctrine === "dirigiste" && (laws.bureaucracy === "merit_civil_service" || laws.education === "public_schools")) {
    mod += 0.02;
    bonuses.push(t("Dirigiste + Meritocratic/Public Schools sharpens state planning (+2% tax eff.)"));
  }
  if (doctrine === "agrarian" && (laws.labor_land === "freeholders" || laws.taxation === "land_poll_code")) {
    mod += 0.02;
    bonuses.push(t("Agrarian doctrine + Freehold/Land Code steadies rural collection (+2% tax eff.)"));
  }
  if (doctrine === "guild" && laws.education === "guild_academies") {
    mod += 0.02;
    bonuses.push(t("Guild doctrine + Guild Academies deepens craft mastery (+2% tax eff.)"));
  }

  return { efficiencyMod: rn(minmax(mod, -0.1, 0.08), 3), warnings, bonuses };
}

export function getTaxLawChannelMultipliers(state: State | undefined): {
  poll: number;
  land: number;
  sales: number;
  marketFees: number;
  tariffs: number;
  incomeLevy: number;
} {
  const taxLaw = state?.politics?.laws?.taxation;
  if (taxLaw === "feudal_dues")
    return { poll: 1.18, land: 1.14, sales: 0.78, marketFees: 0.9, tariffs: 0.92, incomeLevy: 0 };
  if (taxLaw === "land_poll_code")
    return { poll: 1.06, land: 1.12, sales: 1.0, marketFees: 1.0, tariffs: 1.0, incomeLevy: 0 };
  if (taxLaw === "customs_excise")
    return { poll: 0.9, land: 0.92, sales: 1.16, marketFees: 1.25, tariffs: 1.22, incomeLevy: 0 };
  if (taxLaw === "progressive_income") {
    return { poll: 0.72, land: 1.04, sales: 1.06, marketFees: 1.08, tariffs: 1.05, incomeLevy: 0.1 };
  }
  return { poll: 1, land: 1, sales: 1, marketFees: 1, tariffs: 1, incomeLevy: 0 };
}

export function getWelfareLawEffects(state: State | undefined): {
  upkeepShare: number;
  affordabilityFloor: number;
  shockMitigation: number;
} {
  const welfareLaw = state?.politics?.laws?.welfare;
  if (welfareLaw === "temple_granaries") return { upkeepShare: 0.025, affordabilityFloor: 0.52, shockMitigation: 0.25 };
  if (welfareLaw === "poor_law_boards") return { upkeepShare: 0.06, affordabilityFloor: 0.68, shockMitigation: 0.45 };
  return { upkeepShare: 0, affordabilityFloor: 0, shockMitigation: 0 };
}

export function getPolicingShockMitigation(state: State | undefined): number {
  const pol = state?.politics?.laws?.policing;
  if (pol === "civic_constabulary") return 0.2;
  if (pol === "secret_gendarmerie") return 0.25;
  return 0;
}

export function getEducationIndustryDiscount(state: State | undefined): number {
  const laws = state?.politics?.laws;
  if (!laws) return 1;
  let mult = 1;
  if (laws.education === "public_schools") mult = 0.72;
  else if (laws.education === "guild_academies") mult = 0.85;
  else if (laws.education === "no_schooling") mult = 1.15;
  if (laws.labor_land === "wage_factory_act") mult *= 0.88;
  return rn(minmax(mult, 0.65, 1.15), 2);
}

export function getLawCommercialTradeBonus(stateAId: number, stateBId: number): number {
  if (typeof pack === "undefined") return 1;
  const aLaws = pack.states?.[stateAId]?.politics?.laws;
  const bLaws = pack.states?.[stateBId]?.politics?.laws;
  if (!aLaws || !bLaws) return 1;
  const isCommercial = (laws: StateLawCode) =>
    (laws.legal_system === "statutory_charter" || laws.legal_system === "constitutional_rights" ? 1 : 0) +
    (laws.labor_land === "wage_factory_act" ? 1 : 0);
  const score = isCommercial(aLaws) + isCommercial(bLaws);
  if (score >= 4) return 0.88;
  if (score >= 2) return 0.94;
  return 1;
}

export function isOppressiveLawCode(state: State | undefined): boolean {
  const laws = state?.politics?.laws;
  if (!laws) return false;
  return (
    laws.labor_land === "serfdom" || laws.citizenship === "core_exclusivity" || laws.policing === "secret_gendarmerie"
  );
}

export function isAbolitionistLawCode(state: State | undefined): boolean {
  const laws = state?.politics?.laws;
  if (!laws) return false;
  return (
    laws.labor_land !== "serfdom" &&
    (laws.citizenship === "multicultural_charter" || laws.citizenship === "civic_equality")
  );
}
