import { getProvinceStatusDef, PROVINCE_CHARTER_CATALOG } from "@/data/autonomy";
import { getLawOption, LAW_CATEGORIES, LAW_CATEGORY_IDS } from "@/data/laws";
import { ESTATE_CATALOG } from "@/data/politics";
import { GOVERNOR_TRAIT_CATALOG, REGION_DIRECTIVE_CATALOG } from "@/data/regions";
import { Autonomy } from "@/model/political/autonomy";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import { Regions } from "@/model/political/regions";
import type { State } from "@/model/political/states-generator";
import type { ProvinceStatusId } from "@/types/autonomy";
import type { LawCategoryId } from "@/types/laws";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type GovernanceLensId = "autonomy" | "macroRegions" | "legal" | "adminReach";
export type LegalLensFocus = "ideology" | LawCategoryId;
export type AdminReachGranularity = "state" | "province";

const LEGAL_OPTION_PALETTE = ["#b45309", "#7c3aed", "#2563eb", "#059669"] as const;

export type AutonomyLensEntry = {
  provinceId: number;
  provinceName: string;
  stateId: number;
  stateName: string;
  autonomy: number;
  targetAutonomy: number;
  status: ProvinceStatusId;
  statusLabel: string;
  charterLabels: string[];
  taxRetentionPct: number;
  unrestMod: number;
};

export type AutonomyLensData = {
  regions: Map<number, AutonomyLensEntry>;
  provinceCount: number;
  avgAutonomy: number;
  highAutonomyCount: number;
  charteredCount: number;
  cellKey: (cellId: number) => number;
};

export type MacroRegionLensEntry = {
  regionKey: number;
  regionId: string;
  regionName: string;
  stateId: number;
  stateName: string;
  color: string;
  isCapitalRegion: boolean;
  provinceCount: number;
  directiveLabel: string;
  governorName: string;
  governorTitle: string;
  governorEstateLabel: string;
  governorSkill: number;
  governorLoyalty: number;
  governorTraitLabel: string;
  disloyal: boolean;
  sprawlReliefPct: number;
};

export type MacroRegionsLensData = {
  regions: Map<number, MacroRegionLensEntry>;
  regionCount: number;
  disloyalCount: number;
  legendItems: { label: string; color: string; count: number }[];
  cellKey: (cellId: number) => number;
};

export type LegalLandscapeEntry = {
  stateId: number;
  stateName: string;
  lawOptionId: string;
  lawLabel: string;
  lawShortLabel: string;
  color: string;
  ideologyScore: number;
  ideologyLabel: string;
  activeBillLabel: string;
  demandCount: number;
};

export type LegalLandscapeLensData = {
  focus: LegalLensFocus;
  focusLabel: string;
  regions: Map<number, LegalLandscapeEntry>;
  legendItems: { id: string; label: string; shortLabel: string; color: string; count: number }[];
  activeBillCount: number;
  cellKey: (cellId: number) => number;
};

export type AdminReachEntry = {
  id: number;
  name: string;
  stateId: number;
  stateName: string;
  reachScore: number;
  capacity: number;
  sprawl: number;
  ratio: number;
  overextension: number;
  sprawlSaved: number;
  corruptionPenalty: number;
  autonomy?: number;
  regionName?: string;
};

export type AdminReachLensData = {
  granularity: AdminReachGranularity;
  regions: Map<number, AdminReachEntry>;
  overextendedStateCount: number;
  avgReachScore: number;
  totalSprawlSaved: number;
  cellKey: (cellId: number) => number;
};

function livingStates(): State[] {
  return (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed && s.form !== "Anarchy"));
}

function stateDisplayName(state: State | undefined, fallbackId: number): string {
  return state?.fullName || state?.name || `${t("State")} #${fallbackId}`;
}

export function ensureGovernanceBackfilled(): State[] {
  const states = livingStates();
  if (states.some(s => !s.politics)) {
    Politics.backfillDefaults();
  }
  for (const s of states) {
    Laws.backfillState(s);
    Autonomy.backfillState(s);
    Regions.backfillState(s);
  }
  return states;
}

export function getIdeologyScoreAndLabel(state: State): { score: number; label: string } {
  const laws = state.politics?.laws;
  let axisSum = 0;
  for (const catId of LAW_CATEGORY_IDS) {
    const opt = getLawOption(catId, laws?.[catId]);
    axisSum += opt.ideologyAxis ?? 0;
  }
  const score = Math.round(minmax((axisSum / LAW_CATEGORY_IDS.length) * 50, -100, 100));
  let label = t("Mixed");
  if (score <= -45) label = t("Traditionalist");
  else if (score <= -15) label = t("Conservative");
  else if (score >= 45) label = t("Progressive");
  else if (score >= 15) label = t("Reformist");
  return { score, label };
}

export function computeAutonomyLens(): AutonomyLensData {
  const states = ensureGovernanceBackfilled();
  const stateMap = new Map(states.map(s => [s.i, s]));
  const regions = new Map<number, AutonomyLensEntry>();
  let autonomySum = 0;
  let highAutonomyCount = 0;
  let charteredCount = 0;

  for (const prov of pack.provinces ?? []) {
    if (!prov?.i || prov.removed) continue;
    const state = stateMap.get(prov.state);
    if (!state) continue;
    const mods = Autonomy.getProvinceModifiers(prov, state);
    const statusLabel = getProvinceStatusDef(mods.status).label();
    const charterLabels = mods.charters.map(cid => PROVINCE_CHARTER_CATALOG[cid]?.shortLabel() || cid);
    autonomySum += mods.autonomy;
    if (mods.autonomy >= 50) highAutonomyCount++;
    if (mods.charters.length > 0) charteredCount++;

    regions.set(prov.i, {
      provinceId: prov.i,
      provinceName: prov.fullName || prov.name || `${t("Province")} #${prov.i}`,
      stateId: state.i,
      stateName: stateDisplayName(state, state.i),
      autonomy: mods.autonomy,
      targetAutonomy: mods.targetAutonomy,
      status: mods.status,
      statusLabel,
      charterLabels,
      taxRetentionPct: Math.round(mods.taxRetentionMult * 100),
      unrestMod: mods.unrestMod
    });
  }

  return {
    regions,
    provinceCount: regions.size,
    avgAutonomy: regions.size ? rn(autonomySum / regions.size, 1) : 0,
    highAutonomyCount,
    charteredCount,
    cellKey: cellId => pack.cells.province?.[cellId] || 0
  };
}

export function computeMacroRegionsLens(): MacroRegionsLensData {
  const states = ensureGovernanceBackfilled();
  const regions = new Map<number, MacroRegionLensEntry>();
  const provToKey = new Map<number, number>();
  let nextKey = 1;
  let disloyalCount = 0;

  for (const state of states) {
    const stateName = stateDisplayName(state, state.i);
    for (const mr of state.politics?.macroRegions ?? []) {
      const validProvs = mr.provinceIds.filter(pid => {
        const p = pack.provinces?.[pid];
        return Boolean(p?.i && !p.removed && p.state === state.i);
      });
      if (!validProvs.length) continue;

      const key = nextKey++;
      for (const pid of validProvs) provToKey.set(pid, key);

      const dir = REGION_DIRECTIVE_CATALOG[mr.directive];
      const trait = GOVERNOR_TRAIT_CATALOG[mr.governor.trait];
      const estate = ESTATE_CATALOG[mr.governor.estate];
      const loyalty = Math.round(mr.governor.loyalty ?? 60);
      const disloyal = loyalty < 35;
      if (disloyal) disloyalCount++;

      const seatProv = pack.provinces?.[mr.seatProvinceId] ?? pack.provinces?.[validProvs[0]];
      const mods = seatProv ? Regions.getProvinceModifiers(seatProv, state) : undefined;

      regions.set(key, {
        regionKey: key,
        regionId: mr.id,
        regionName: mr.name,
        stateId: state.i,
        stateName,
        color: mr.color || state.color || "#6d7cc7",
        isCapitalRegion: Boolean(mr.isCapitalRegion),
        provinceCount: validProvs.length,
        directiveLabel: dir?.shortLabel() || mr.directive,
        governorName: mr.governor.name,
        governorTitle: mr.governor.title,
        governorEstateLabel: estate?.shortLabel() || mr.governor.estate,
        governorSkill: mr.governor.skill,
        governorLoyalty: loyalty,
        governorTraitLabel: trait?.label() || mr.governor.trait,
        disloyal,
        sprawlReliefPct: Math.round((mods?.sprawlDiscount ?? 0) * 100)
      });
    }
  }

  const legendItems = [...regions.values()]
    .sort((a, b) => b.provinceCount - a.provinceCount || a.regionKey - b.regionKey)
    .slice(0, 8)
    .map(r => ({
      label: `${r.regionName} (${r.stateName})`,
      color: r.color,
      count: r.provinceCount
    }));

  return {
    regions,
    regionCount: regions.size,
    disloyalCount,
    legendItems,
    cellKey: cellId => provToKey.get(pack.cells.province?.[cellId] || 0) ?? 0
  };
}

export function computeLegalLandscapeLens(focus: LegalLensFocus = "ideology"): LegalLandscapeLensData {
  const states = ensureGovernanceBackfilled();
  const regions = new Map<number, LegalLandscapeEntry>();
  let activeBillCount = 0;

  const isCategory = focus !== "ideology" && Boolean(LAW_CATEGORIES[focus]);
  const catDef = isCategory ? LAW_CATEGORIES[focus as LawCategoryId] : null;
  const focusLabel = catDef ? catDef.label : t("Legal Ideology Spectrum");

  const optionCounts = new Map<string, number>();
  if (catDef) {
    for (const opt of catDef.options) optionCounts.set(opt.id, 0);
  }

  for (const state of states) {
    const { score, label: ideologyLabel } = getIdeologyScoreAndLabel(state);
    const bill = state.politics?.activeBill;
    if (bill) activeBillCount++;
    const activeBillLabel = bill
      ? `${getLawOption(bill.category, bill.targetLawId).shortLabel} (${Math.round(bill.progress)}%)`
      : "";
    const demandCount = state.politics?.lawDemands?.length ?? 0;

    if (catDef) {
      const optId = state.politics?.laws?.[catDef.id] ?? catDef.options[0].id;
      const optIdx = Math.max(
        0,
        catDef.options.findIndex(o => o.id === optId)
      );
      const opt = catDef.options[optIdx] ?? catDef.options[0];
      const color = LEGAL_OPTION_PALETTE[optIdx % LEGAL_OPTION_PALETTE.length];
      optionCounts.set(opt.id, (optionCounts.get(opt.id) ?? 0) + 1);
      regions.set(state.i, {
        stateId: state.i,
        stateName: stateDisplayName(state, state.i),
        lawOptionId: opt.id,
        lawLabel: opt.label,
        lawShortLabel: opt.shortLabel,
        color,
        ideologyScore: score,
        ideologyLabel,
        activeBillLabel,
        demandCount
      });
    } else {
      regions.set(state.i, {
        stateId: state.i,
        stateName: stateDisplayName(state, state.i),
        lawOptionId: "ideology",
        lawLabel: ideologyLabel,
        lawShortLabel: ideologyLabel,
        color: "",
        ideologyScore: score,
        ideologyLabel,
        activeBillLabel,
        demandCount
      });
    }
  }

  const legendItems = catDef
    ? catDef.options.map((opt, idx) => ({
        id: opt.id,
        label: opt.label,
        shortLabel: opt.shortLabel,
        color: LEGAL_OPTION_PALETTE[idx % LEGAL_OPTION_PALETTE.length],
        count: optionCounts.get(opt.id) ?? 0
      }))
    : [];

  return {
    focus: catDef ? catDef.id : "ideology",
    focusLabel,
    regions,
    legendItems,
    activeBillCount,
    cellKey: cellId => pack.cells.state?.[cellId] || 0
  };
}

export function computeAdminReachLens(granularity: AdminReachGranularity = "state"): AdminReachLensData {
  const states = ensureGovernanceBackfilled();
  const regions = new Map<number, AdminReachEntry>();
  const analysisMap = new Map<
    number,
    {
      capacity: number;
      sprawl: number;
      ratio: number;
      overextension: number;
      corruptionPenalty: number;
      sprawlSaved: number;
      stateName: string;
    }
  >();

  let overextendedStateCount = 0;
  let totalSprawlSaved = 0;

  for (const state of states) {
    const analysis = Politics.analyze(state.i);
    const admin = analysis?.admin ?? {
      capacity: 25,
      sprawl: 25,
      ratio: 1,
      overextension: 0,
      corruptionPenalty: 0,
      remotenessMultiplier: 1,
      lawCapBonus: 0
    };
    const regSum = Regions.getStateSummary(state);
    const sprawlSaved = Math.round(regSum.sprawlSaved * 100);
    totalSprawlSaved += sprawlSaved;
    if (admin.overextension > 0.01 || admin.ratio < 0.99) overextendedStateCount++;

    const stateName = stateDisplayName(state, state.i);
    analysisMap.set(state.i, {
      capacity: rn(admin.capacity, 1),
      sprawl: rn(admin.sprawl, 1),
      ratio: rn(admin.ratio, 2),
      overextension: Math.round(admin.overextension * 100),
      corruptionPenalty: rn(admin.corruptionPenalty, 1),
      sprawlSaved,
      stateName
    });

    if (granularity === "state") {
      const reachScore = Math.round(minmax(admin.ratio * 100, 0, 100));
      regions.set(state.i, {
        id: state.i,
        name: stateName,
        stateId: state.i,
        stateName,
        reachScore,
        capacity: rn(admin.capacity, 1),
        sprawl: rn(admin.sprawl, 1),
        ratio: rn(admin.ratio, 2),
        overextension: Math.round(admin.overextension * 100),
        sprawlSaved,
        corruptionPenalty: rn(admin.corruptionPenalty, 1)
      });
    }
  }

  if (granularity === "province") {
    const stateMap = new Map(states.map(s => [s.i, s]));
    for (const prov of pack.provinces ?? []) {
      if (!prov?.i || prov.removed) continue;
      const state = stateMap.get(prov.state);
      const admin = analysisMap.get(prov.state);
      if (!state || !admin) continue;

      const autoMods = Autonomy.getProvinceModifiers(prov, state);
      const regMods = Regions.getProvinceModifiers(prov, state);
      const ratioFactor = minmax(admin.ratio, 0.4, 1.0);
      const reachScore = Math.round(minmax((100 - autoMods.autonomy) * ratioFactor, 0, 100));

      regions.set(prov.i, {
        id: prov.i,
        name: prov.fullName || prov.name || `${t("Province")} #${prov.i}`,
        stateId: state.i,
        stateName: admin.stateName,
        reachScore,
        capacity: admin.capacity,
        sprawl: admin.sprawl,
        ratio: admin.ratio,
        overextension: admin.overextension,
        sprawlSaved: Math.round(regMods.sprawlDiscount * 100),
        corruptionPenalty: admin.corruptionPenalty,
        autonomy: autoMods.autonomy,
        regionName: regMods.regionName || undefined
      });
    }
  }

  let reachSum = 0;
  for (const entry of regions.values()) reachSum += entry.reachScore;

  return {
    granularity,
    regions,
    overextendedStateCount,
    avgReachScore: regions.size ? rn(reachSum / regions.size, 1) : 0,
    totalSprawlSaved: states.length ? Math.round(totalSprawlSaved / states.length) : 0,
    cellKey: cellId =>
      granularity === "province" ? pack.cells.province?.[cellId] || 0 : pack.cells.state?.[cellId] || 0
  };
}
