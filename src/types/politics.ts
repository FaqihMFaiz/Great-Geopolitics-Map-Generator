export type ExecutiveType =
  | "hereditary_monarch"
  | "elective_monarch"
  | "elected_president"
  | "collective_council"
  | "supreme_cleric"
  | "military_dictator"
  | "tribal_chief";

export type LegislatureType = "none" | "advisory_estates" | "oligarchic_senate" | "parliamentary" | "tribal_assembly";

export type JudiciaryType = "ruler_prerogative" | "estate_clerical" | "independent";

export type FranchiseType = "none" | "landed" | "wealth" | "universal";

export type StateStructureType = "unitary" | "federal" | "feudal" | "confederation";

export type Constitution = {
  executive: ExecutiveType;
  legislature: LegislatureType;
  judiciary: JudiciaryType;
  franchise: FranchiseType;
  structure: StateStructureType;
};

export type ConstitutionPillar = keyof Constitution;

export type EstateId = "nobility" | "merchants" | "clergy" | "military" | "artisans" | "peasantry";

export type PartyId = "conservatives" | "liberals" | "mercantilists" | "militarists" | "clericalists" | "populists";

export type PrivilegeId =
  | "noble_tax_exemption"
  | "merchant_monopoly"
  | "clerical_tithe"
  | "officer_land_grants"
  | "guild_charters"
  | "free_commons";

export type PoliticalEditMode = "reform" | "instant";

export type RegimeFamily = "monarchy" | "republic" | "theocracy" | "military" | "tribal";

export type StatePolitics = {
  constitution: Constitution;
  privileges: PrivilegeId[];
  reformPenalty?: number;
  defaultEditMode?: PoliticalEditMode; // stored on state 0 as world edit-mode preference
};

export type AdminCapacityMetrics = {
  capacity: number;
  sprawl: number;
  ratio: number;
  overextension: number; // 0 when ratio >= 1, capped positive overrun otherwise
  corruptionPenalty: number; // percentage points added to base corruption tendency
  remotenessMultiplier: number; // multiplier on province remoteness unrest in Stability
};

export type EstateMetrics = {
  id: EstateId;
  label: string;
  shortLabel: string;
  color: string;
  clout: number; // percentage summing to 100
  approval: number; // 0..100
  privilegeId: PrivilegeId;
  privilegeActive: boolean;
  drivers: string[];
};

export type PartySeat = {
  id: PartyId;
  label: string;
  color: string;
  seats: number; // out of 100
  share: number;
  inCoalition: boolean;
  leadEstate: EstateId;
};

export type ParliamentMetrics = {
  isElected: boolean;
  chamberLabel: string;
  totalSeats: number;
  coalitionSeats: number;
  parties: PartySeat[];
};

export type LegitimacyBreakdown = {
  total: number; // 0..100
  label: string;
  base: number;
  regimePillar: number;
  factionSupport: number;
  privilegeBonus: number;
  reformPenalty: number;
};

export type PoliticsSnapshot = {
  stateId: number;
  constitution: Constitution;
  privileges: PrivilegeId[];
  regimeLabel: string;
  regimeFamily: RegimeFamily;
  stateForm: "Monarchy" | "Republic" | "Theocracy" | "Union" | "Anarchy";
  legitimacy: LegitimacyBreakdown;
  admin: AdminCapacityMetrics;
  estates: EstateMetrics[];
  parliament: ParliamentMetrics;
  dominantEstate: EstateMetrics;
  taxEfficiency: number;
  courtCostMultiplier: number;
  corruptionModifier: number;
  avgApproval: number;
};

export type ReformPreview = {
  mode: PoliticalEditMode;
  distance: number;
  transitionPenalty: number;
  current: PoliticsSnapshot;
  projected: PoliticsSnapshot;
  deltas: {
    legitimacy: number;
    stability: number; // percentage points
    corruption: number; // percentage points
    taxYieldPct: number;
    avgApproval: number;
    adminRatio: number;
    estates: Record<EstateId, { clout: number; approval: number }>;
  };
};
