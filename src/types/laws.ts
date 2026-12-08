import type { CabinetRoleId, EstateId } from "@/types/politics";

export type LawGroupId = "governance" | "economy" | "society";

export type LawCategoryId =
  | "legal_system"
  | "bureaucracy"
  | "press_speech"
  | "citizenship"
  | "labor_land"
  | "taxation"
  | "welfare"
  | "migration"
  | "church_state"
  | "education"
  | "policing"
  | "military_service";

export type LawStance = "support" | "neutral" | "oppose";

export type LawOptionDef = {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  estateStances: Partial<Record<EstateId, "support" | "oppose">>;
  taxEfficiencyMod?: number;
  ruralOutputMod?: number;
  craftOutputMod?: number;
  devRateMod?: number;
  popGrowthMod?: number;
  courtCostMod?: number;
  militaryUpkeepMod?: number;
  militaryPowerMod?: number;
  warExhaustionMod?: number;
  adminCapMod?: number;
  corruptionMod?: number;
  unrestMod?: number;
  legitimacyMod?: number;
  estateCloutBonus?: Partial<Record<EstateId, number>>;
  estateApprovalMod?: Partial<Record<EstateId, number>>;
  ideologyAxis?: number; // -2 traditional/authoritarian .. +2 reformist/pluralist
};

export type LawCategoryDef = {
  id: LawCategoryId;
  group: LawGroupId;
  label: string;
  description: string;
  options: LawOptionDef[];
};

export type StateLawCode = Record<LawCategoryId, string>;

export type ActiveLegislativeBill = {
  category: LawCategoryId;
  targetLawId: string;
  previousLawId: string;
  startedCycle: number;
  progress: number;
  stalls: number;
  supportPct: number;
  opposePct: number;
  neutralPct: number;
  compromisesUsed: number;
};

export type BillEstateStance = {
  estateId: EstateId;
  stance: LawStance;
  clout: number;
};

export type LawReformDemand = {
  estateId: EstateId;
  category: LawCategoryId;
  targetLawId: string;
  intensity: number;
  unrestPenalty: number;
  startedCycle: number;
  suppressedUntilCycle?: number;
};

export type BillEvaluation = {
  category: LawCategoryId;
  targetLawId: string;
  supportPct: number;
  opposePct: number;
  neutralPct: number;
  progressPerCycle: number;
  estateBreakdown: BillEstateStance[];
  parliamentWeighted?: boolean;
  coalitionOpposes?: boolean;
  ministerRole?: CabinetRoleId;
  ministerBonus?: number;
  rulerTraitBonus?: number;
  rulerBlocksReason?: string;
  constitutionalFriction?: number;
  constitutionalNote?: string;
  turmoilCostMod?: number;
  pushMinProgress?: number;
};

export type LawModifiers = {
  taxEfficiencyMod: number;
  ruralOutputMod: number;
  craftOutputMod: number;
  devRateMod: number;
  popGrowthMod: number;
  courtCostMod: number;
  militaryUpkeepMod: number;
  militaryPowerMod: number;
  warExhaustionMod: number;
  adminCapMod: number;
  corruptionMod: number;
  unrestMod: number;
  legitimacyMod: number;
  estateCloutBonus: Partial<Record<EstateId, number>>;
  estateApprovalMod: Partial<Record<EstateId, number>>;
};
