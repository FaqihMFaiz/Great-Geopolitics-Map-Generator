import type { ProvinceCharterId, ProvinceStatusId } from "@/types/autonomy";
import type { ActiveLegislativeBill, LawReformDemand, StateLawCode } from "@/types/laws";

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

export type RulerTraitId =
  | "reformer"
  | "mercantile"
  | "pious"
  | "martial"
  | "miser"
  | "popular"
  | "scholarly"
  | "corrupt"
  | "just"
  | "ambitious";

export type SuccessionLawId =
  | "primogeniture"
  | "elective_monarchy"
  | "seniority"
  | "open_steppe"
  | "term_election"
  | "conclave"
  | "junta_appointment";

export type CabinetRoleId = "chancellor" | "treasurer" | "marshal" | "envoy";

export type Ruler = {
  name: string;
  title: string;
  dynasty: string;
  age: number;
  traits: RulerTraitId[];
  tenureMonths: number;
  inRegency?: boolean;
  regentName?: string;
  regentEstate?: EstateId;
};

export type Heir = {
  name: string;
  dynasty: string;
  age: number;
  traits: RulerTraitId[];
  claimStrength: number; // 0..100
};

export type CabinetMinister = {
  role: CabinetRoleId;
  name: string;
  estate: EstateId;
  skill: number; // 1..5
  age: number;
};

export type SuccessionCrisisState = {
  active: boolean;
  monthsRemaining: number;
  claimantName: string;
  claimantEstate: EstateId;
  legitimacyDrag: number;
};

export type CulturalPolicyId = "pluralist" | "kin_preference" | "assimilationist";

export type PoliticalCrisisType = "bread_riots" | "guild_uprising" | "military_coup" | "constitutional_revolution";

export type ActivePoliticalCrisis = {
  type: PoliticalCrisisType;
  label: string;
  monthsRemaining: number;
  severity: number;
  legitimacyDrag: number;
  outputPenalty: number;
  estate: EstateId;
};

export type ProvinceUnrestMetrics = {
  provinceId: number;
  name: string;
  color: string;
  x?: number;
  y?: number;
  isCapitalProvince: boolean;
  autonomous: boolean;
  autonomy?: number;
  status?: ProvinceStatusId;
  statusLabel?: string;
  charters?: ProvinceCharterId[];
  unrest: number; // 0..100
  separatism: number; // 0..100
  stabilityPct: number; // 0..100
  majorityCultureId: number;
  majorityCultureName: string;
  kinshipTier: -1 | 0 | 1 | 2;
  remotenessPct: number;
  drivers: string[];
};

export type SecessionRecord = {
  stateId: number;
  name: string;
  fromStateId: number;
  fromStateName: string;
};

export type PoliticalEventKind =
  | "election"
  | "succession"
  | "regency"
  | "succession_crisis"
  | "crisis_resolved"
  | "crisis"
  | "coup"
  | "revolution"
  | "secession"
  | "assimilation"
  | "law_proposed"
  | "law_enacted"
  | "law_failed";

export type PoliticalEventEntry = {
  cycle: number;
  stateId: number;
  kind: PoliticalEventKind;
  headline: string;
  detail: string;
};

export type PoliticalWorldHistoryEntry = {
  cycle: number;
  avgLegitimacy: number;
  avgUnrest: number;
  activeCrises: number;
  stateCount: number;
  secessionsTotal: number;
};

export type StatePolitics = {
  constitution: Constitution;
  privileges: PrivilegeId[];
  reformPenalty?: number;
  defaultEditMode?: PoliticalEditMode; // stored on state 0 as world edit-mode preference
  allowSecessions?: boolean; // stored on state 0 root; defaults to true
  ruler?: Ruler;
  heir?: Heir | null;
  successionLaw?: SuccessionLawId;
  termMonths?: number;
  nextElectionMonths?: number;
  successionCrisis?: SuccessionCrisisState | null;
  cabinet?: CabinetMinister[];
  culturalPolicy?: CulturalPolicyId;
  autonomousProvinces?: number[];
  provinceSeparatism?: Record<number, number>;
  activeCrisis?: ActivePoliticalCrisis | null;
  laws?: StateLawCode;
  activeBill?: ActiveLegislativeBill | null;
  lawDemands?: LawReformDemand[];
  lawPushCount?: number;
  allowAiLawReforms?: boolean; // stored on state 0 root; defaults to true
  politicalLog?: PoliticalEventEntry[]; // stored on state 0 root
  worldHistory?: PoliticalWorldHistoryEntry[]; // stored on state 0 root
};

export type AdminCapacityMetrics = {
  capacity: number;
  sprawl: number;
  ratio: number;
  overextension: number; // 0 when ratio >= 1, capped positive overrun otherwise
  corruptionPenalty: number; // percentage points added to base corruption tendency
  remotenessMultiplier: number; // multiplier on province remoteness unrest in Stability
  lawCapBonus: number;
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
  leadershipBonus: number;
  lawBonus: number;
  crisisPenalty: number;
  reformPenalty: number;
};

export type SharedDynastyLink = {
  stateId: number;
  name: string;
  color: string;
  relation: string;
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
  lawCorruptionMod: number;
  avgApproval: number;
  ruler: Ruler;
  heir: Heir | null;
  successionLaw: SuccessionLawId;
  successionLabel: string;
  nextElectionMonths: number | null;
  successionCrisis: SuccessionCrisisState | null;
  cabinet: CabinetMinister[];
  sharedDynastyStates: SharedDynastyLink[];
  recentEvents: PoliticalEventEntry[];
  culturalPolicy: CulturalPolicyId;
  culturalPolicyLabel: string;
  diversityUnrestMult: number;
  activeCrisis: ActivePoliticalCrisis | null;
  provinceUnrest: ProvinceUnrestMetrics[];
  avgUnrest: number;
  maxSeparatism: number;
  allowSecessions: boolean;
};

export type FiscalPoliticsPreview = {
  baselineLegitimacy: number;
  projectedLegitimacy: number;
  legitimacyDelta: number;
  avgApprovalDelta: number;
  estateDeltas: { id: EstateId; shortLabel: string; baseline: number; projected: number; delta: number }[];
  crisisWarning: string | null;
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
