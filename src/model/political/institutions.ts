import { INSTITUTION_CATALOG, INSTITUTION_IDS, INSTITUTION_TIER_COSTS, MAX_INSTITUTION_TIER } from "@/data/politics";
import { Pack } from "@/model/graph/pack-generator";
import type { State } from "@/model/political/states-generator";
import type {
  InstitutionId,
  InstitutionModifiers,
  PoliticalEditMode,
  PoliticalEventEntry,
  StateInstitutions
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export function createEmptyInstitutions(): StateInstitutions {
  return {
    chancery: 0,
    courts: 0,
    intelligence: 0,
    provincial_office: 0,
    public_assembly: 0
  };
}

export function getStateInstitutions(state: State | undefined): StateInstitutions {
  const raw = state?.politics?.institutions;
  const out = createEmptyInstitutions();
  if (!raw) return out;
  for (const id of INSTITUTION_IDS) {
    out[id] = Math.round(minmax(raw[id] ?? 0, 0, MAX_INSTITUTION_TIER));
  }
  return out;
}

export function computeInstitutionModifiers(state: State | undefined): InstitutionModifiers {
  const tiers = getStateInstitutions(state);
  const chancery = tiers.chancery;
  const courts = tiers.courts;
  const intelligence = tiers.intelligence;
  const provOffice = tiers.provincial_office;
  const assembly = tiers.public_assembly;

  const sprawlMult = rn(minmax(0.95 ** chancery * 0.94 ** provOffice, 0.65, 1), 3);
  const separatismMult = rn(minmax(0.85 ** intelligence, 0.55, 1), 3);
  const scandalRiskMult = rn(minmax(0.72 ** intelligence, 0.35, 1), 3);

  const courtCostAdd = rn(
    chancery * INSTITUTION_CATALOG.chancery.courtCostAddPerTier +
      courts * INSTITUTION_CATALOG.courts.courtCostAddPerTier +
      intelligence * INSTITUTION_CATALOG.intelligence.courtCostAddPerTier +
      provOffice * INSTITUTION_CATALOG.provincial_office.courtCostAddPerTier +
      assembly * INSTITUTION_CATALOG.public_assembly.courtCostAddPerTier,
    3
  );

  const frictionReduction = (courts >= 2 ? 4 : courts >= 1 ? 2 : 0) + (assembly >= 2 ? 4 : assembly >= 1 ? 2 : 0);

  return {
    adminCapMod: chancery * 6,
    corruptionMod: rn(-courts * 2.5, 1),
    legitimacyMod: courts * 2 + assembly * 2,
    taxMod: rn(provOffice * 0.025, 3),
    unrestMod: -(courts * 2 + intelligence * 1.5),
    separatismMult,
    sprawlMult,
    autonomyTargetShift: -(provOffice * 4),
    billSpeedBonus: rn(chancery * 2.5 + assembly * 2, 1),
    courtCostAdd,
    approvalBonus: rn(assembly * 2.5, 1),
    scandalRiskMult,
    frictionReduction
  };
}

export function getInstitutionUpgradeCost(state: State | undefined, instId: InstitutionId): number | null {
  if (!state?.i || state.removed) return null;
  const current = getStateInstitutions(state)[instId];
  if (current >= MAX_INSTITUTION_TIER) return null;
  const base = INSTITUTION_TIER_COSTS[current + 1] ?? 240;
  const provCount = Math.max(1, state.provinces?.length || 1);
  const scale = 1 + Math.min(1.5, Math.max(0, provCount - 1) * 0.06);
  return Math.round(base * scale);
}

function appendInstitutionLog(entry: PoliticalEventEntry): void {
  const rootPol = typeof pack !== "undefined" ? pack.states?.[0]?.politics : undefined;
  if (!rootPol) return;
  rootPol.politicalLog ??= [];
  rootPol.politicalLog.unshift(entry);
  if (rootPol.politicalLog.length > 40) rootPol.politicalLog = rootPol.politicalLog.slice(0, 40);
}

export function upgradeInstitution(
  stateId: number,
  instId: InstitutionId,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; newTier?: number; cost?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  if (!state?.i || state.removed || !state.politics?.constitution) {
    return { ok: false, reason: t("Invalid state.") };
  }
  if (!INSTITUTION_CATALOG[instId]) {
    return { ok: false, reason: t("Unknown state institution.") };
  }

  const current = getStateInstitutions(state);
  const curTier = current[instId];
  if (curTier >= MAX_INSTITUTION_TIER) {
    return { ok: false, reason: t("Institution is already at maximum tier.") };
  }

  const cost = getInstitutionUpgradeCost(state, instId) ?? 0;
  if (mode !== "instant") {
    const reserve = state.economy?.treasuryReserve || 0;
    if (reserve < cost) {
      return {
        ok: false,
        reason: t("Insufficient treasury reserve (needs {{cost}}).", { cost })
      };
    }
    state.economy.treasuryReserve = rn(reserve - cost, 2);
  }

  state.politics.institutions ??= createEmptyInstitutions();
  const nextTier = curTier + 1;
  state.politics.institutions[instId] = nextTier;

  const cycle = pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;
  appendInstitutionLog({
    cycle,
    stateId,
    kind: "institution_upgrade",
    headline: t("{{state}}: {{inst}} Tier {{tier}}", {
      state: state.name,
      inst: INSTITUTION_CATALOG[instId].shortLabel(),
      tier: nextTier
    }),
    detail:
      mode === "instant"
        ? t("Expanded via sandbox reform")
        : t("Invested {{cost}} treasury into institutional capacity", { cost })
  });

  Pack.markChanged();
  return { ok: true, newTier: nextTier, cost: mode === "instant" ? 0 : cost };
}
