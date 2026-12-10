import type { EstateId } from "@/types/politics";

export type RegionDirectiveId =
  | "balanced"
  | "fiscal_extraction"
  | "economic_development"
  | "pacification"
  | "frontier_defense";

export type GovernorTraitId =
  | "administrator"
  | "tax_farmer"
  | "builder"
  | "iron_fisted"
  | "conciliator"
  | "warden"
  | "corrupt_satrap"
  | "ambitious_viceroy";

export type RegionGovernor = {
  name: string;
  title: string;
  estate: EstateId;
  skill: number; // 1..5
  loyalty: number; // 0..100
  trait: GovernorTraitId;
  age: number;
  tenureMonths: number;
};

export type MacroRegion = {
  id: string;
  name: string;
  color: string;
  seatProvinceId: number;
  provinceIds: number[];
  directive: RegionDirectiveId;
  governor: RegionGovernor;
  isCapitalRegion?: boolean;
};

export type RegionModifiers = {
  regionId: string;
  regionName: string;
  sprawlDiscount: number;
  taxMod: number;
  ruralMod: number;
  craftMod: number;
  devRateMod: number;
  unrestMod: number;
  autonomyTargetShift: number;
  defenseMod: number;
  disloyal: boolean;
};

export type RegionSummary = {
  regionCount: number;
  governedProvinces: number;
  avgLoyalty: number;
  disloyalCount: number;
  sprawlSaved: number;
};

export type SubjectIntegrationState = {
  overlordId: number;
  progress: number; // 0..100
  monthlyRate: number;
  startedCycle: number;
  paused?: boolean;
  pauseReason?: string;
};
