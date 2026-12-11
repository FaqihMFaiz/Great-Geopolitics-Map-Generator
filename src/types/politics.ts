import type { ProvinceCharterId, ProvinceStatusId } from "@/types/autonomy";
import type { ActiveLegislativeBill, LawReformDemand, StateLawCode } from "@/types/laws";
import type { MacroRegion } from "@/types/regions";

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
  | "noble_officer_commissions"
  | "noble_manorial_courts"
  | "noble_primacy_of_peers"
  | "merchant_monopoly"
  | "merchant_free_ports"
  | "merchant_state_banking"
  | "merchant_commercial_assembly"
  | "clerical_tithe"
  | "clerical_sanctuary_courts"
  | "clerical_monastic_schools"
  | "clerical_inquisitorial_mandate"
  | "officer_land_grants"
  | "military_veteran_pensions"
  | "military_garrison_autonomy"
  | "military_war_council"
  | "guild_charters"
  | "artisan_apprentice_monopoly"
  | "artisan_municipal_franchise"
  | "artisan_price_controls"
  | "free_commons"
  | "peasant_corvee_abolition"
  | "peasant_granary_rights"
  | "peasant_yeoman_militia";

export type MinisterTraitId =
  | "reformer"
  | "embezzler"
  | "master_diplomat"
  | "hardliner"
  | "master_treasurer"
  | "spymaster"
  | "populist_orator"
  | "court_intriguer";

export type InstitutionId = "chancery" | "courts" | "intelligence" | "provincial_office" | "public_assembly";

export type StateInstitutions = Record<InstitutionId, number>;

export type InstitutionModifiers = {
  adminCapMod: number;
  corruptionMod: number;
  legitimacyMod: number;
  taxMod: number;
  unrestMod: number;
  separatismMult: number;
  sprawlMult: number;
  autonomyTargetShift: number;
  billSpeedBonus: number;
  courtCostAdd: number;
  approvalBonus: number;
  scandalRiskMult: number;
  frictionReduction: number;
};

export type ReligiousDecreeId = "none" | "inquisition" | "charitable_tithes" | "crusade_zeal" | "ecumenical_council";

export type MartialDecreeId = "none" | "curfew" | "conscription_drive" | "junta_requisition";

export type RegimeMechanicsState = {
  crownAuthority?: number; // 0..100 (monarchy)
  regencyLawPushCycle?: number;
  emergencyPowers?: number; // 0..100 (republic / constitutional monarchy)
  electionSeatSwings?: Partial<Record<PartyId, number>>;
  coalitionParties?: PartyId[];
  religiousFervor?: number; // 0..100 (theocracy)
  activeReligiousDecree?: ReligiousDecreeId;
  officerCohesion?: number; // 0..100 (military)
  civilianTransitionPressure?: number; // 0..100 (military)
  activeMartialDecree?: MartialDecreeId;
  clanLoyalty?: number; // 0..100 (tribal)
  sedentarization?: number; // 0..100 (tribal)
};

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
  trait?: MinisterTraitId;
  loyalty?: number; // 0..100
  scandalActive?: boolean;
  tenureMonths?: number;
};

export type HeadOfGovernment = {
  name: string;
  title: string;
  partyId: PartyId;
  estate: EstateId;
  age: number;
  traits: RulerTraitId[];
  tenureMonths: number;
  confidence: number; // 0..100
};

export type RulerEndCause =
  | "natural"
  | "assassinated"
  | "deposed"
  | "voted_out"
  | "abdicated"
  | "term_ended"
  | "lost_confidence";

export type RulerChronicleEntry = {
  name: string;
  title: string;
  dynasty: string;
  role: "ruler" | "head_of_government";
  startedCycle: number;
  endedCycle: number;
  reignYears: number;
  causeOfEnd: RulerEndCause;
  partyLabel?: string;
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
  | "law_failed"
  | "region_devolved"
  | "subject_integrated"
  | "governor_crisis"
  | "minister_scandal"
  | "minister_resigned"
  | "minister_purged"
  | "no_confidence"
  | "emergency_decree"
  | "religious_decree"
  | "martial_decree"
  | "kurultai"
  | "sedentarization"
  | "royal_marriage"
  | "abdication"
  | "institution_upgrade";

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
  headOfGovernment?: HeadOfGovernment | null;
  rulerChronicle?: RulerChronicleEntry[];
  institutions?: Partial<StateInstitutions>;
  regimeState?: RegimeMechanicsState;
  culturalPolicy?: CulturalPolicyId;
  autonomousProvinces?: number[];
  macroRegions?: MacroRegion[];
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
  activePrivileges: PrivilegeId[];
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
  institutionBonus: number;
  regimeMechanicsBonus: number;
  religionBonus?: number;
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
  headOfGovernment: HeadOfGovernment | null;
  rulerChronicle: RulerChronicleEntry[];
  institutions: StateInstitutions;
  institutionMods: InstitutionModifiers;
  regimeState: RegimeMechanicsState;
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
