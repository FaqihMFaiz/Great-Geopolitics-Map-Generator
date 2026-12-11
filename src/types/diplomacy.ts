import type { SubjectIntegrationState } from "@/types/regions";

export type DiplomacyEditMode = "simulation" | "sandbox";

export type TreatyKind =
  | "defensive_pact"
  | "offensive_alliance"
  | "non_aggression"
  | "military_access"
  | "guarantee"
  | "reparations"
  | "truce"
  | "royal_marriage";

export type SubjectTier = "tributary" | "vassal" | "protectorate" | "march" | "personal_union";

export type PowerBlocKind =
  | "defensive_league"
  | "military_entente"
  | "hegemonic_sphere"
  | "trade_confederation"
  | "coalition";

export type CasusBelliKind =
  | "conquest"
  | "reclamation"
  | "trade_war"
  | "succession"
  | "independence"
  | "coalition"
  | "regime_change"
  | "humiliation"
  | "holy_war"
  | "reclaim_holy_site";

export type DiplomaticCrisisKind =
  | "separatist_crisis"
  | "succession_crisis"
  | "border_flashpoint"
  | "coalition_ultimatum";

export type AiPersonalityId = "opportunist" | "status_quo" | "expansionist" | "mercantile" | "defensive";

export type DiplomaticTreaty = {
  id: string;
  kind: TreatyKind;
  fromStateId: number;
  toStateId: number;
  signedCycle: number;
  durationMonths: number;
  remainingMonths: number | null;
  annualValue?: number;
  autoRenew?: boolean;
  note?: string;
};

export type PowerBloc = {
  id: string;
  name: string;
  kind: PowerBlocKind;
  leaderId: number;
  memberIds: number[];
  createdCycle: number;
  cohesion: number;
  targetStateId?: number;
  customsLinked?: boolean;
  color?: string;
};

export type DiplomaticWar = {
  id: string;
  name: string;
  casusBelli: CasusBelliKind;
  attackerLeaderId: number;
  defenderLeaderId: number;
  attackers: number[];
  defenders: number[];
  startedCycle: number;
  warscore: number; // -100 (defender) .. +100 (attacker)
  occupiedProvinces: Record<number, number>; // provinceId -> occupying stateId
  attackerCasualties: number;
  defenderCasualties: number;
  attackerPersonnelCasualties?: number;
  defenderPersonnelCasualties?: number;
  attackerUnitCasualties?: Record<string, number>;
  defenderUnitCasualties?: Record<string, number>;
  battles: number;
  targetProvinceId?: number;
};

export type PeaceTerms = {
  victorSide?: "attackers" | "defenders" | "white_peace";
  whitePeace?: boolean;
  reparations?: boolean;
  forcedVassalization?: boolean;
  forcedRegimeChange?: boolean;
  forcedTradePact?: boolean;
  humiliate?: boolean;
  cedeProvinceIds?: number[];
  liberateSubjectIds?: number[];
};

export type DiplomaticCrisis = {
  id: string;
  name: string;
  kind: DiplomaticCrisisKind;
  aggressorId: number;
  defenderId: number;
  targetProvinceId?: number;
  tension: number; // 0..100
  startedCycle: number;
  aggressorBackers: number[];
  defenderBackers: number[];
  abstained: number[];
};

export type DiplomacyEventKind =
  | "treaty_signed"
  | "treaty_broken"
  | "treaty_expired"
  | "relation_shift"
  | "war_declared"
  | "peace_signed"
  | "subject_created"
  | "subject_released"
  | "subject_tier_changed"
  | "royal_marriage"
  | "claim_pressed"
  | "bloc_formed"
  | "bloc_joined"
  | "bloc_left"
  | "coalition_formed"
  | "coalition_disbanded"
  | "independence_supported"
  | "personal_union_formed"
  | "crisis_started"
  | "crisis_resolved"
  | "province_ceded"
  | "province_occupied"
  | "battle_fought"
  | "subject_integration_started"
  | "subject_integrated"
  | "region_devolved";

export type DiplomacyLogEntry = {
  id: string;
  cycle: number;
  kind: DiplomacyEventKind;
  actorId: number;
  targetId?: number;
  summary: string;
  treatyKind?: TreatyKind;
};

export type StateDiplomacyMeta = {
  trust: Record<number, number>;
  opinionOverrides?: Record<number, number>;
  infamy: number;
  warExhaustion: number;
  warScore?: Record<number, number>;
  subjectTier?: SubjectTier;
  subjectAutonomy?: number;
  tributeRate?: number;
  blocId?: string;
  independenceSupporters?: number[];
  claimedSuccessionTargets?: number[];
  diplomaticCapacityBonus?: number;
  aiPersonality?: AiPersonalityId;
  integration?: SubjectIntegrationState;
};

export type DiplomacyWorldHistoryEntry = {
  cycle: number;
  activeWars: number;
  activeCrises: number;
  treatyCount: number;
  blocCount: number;
  avgInfamy: number;
  avgWarExhaustion: number;
};

export type ConquestTransfer = {
  provinceId: number;
  provinceName: string;
  fromStateId: number;
  fromStateName: string;
  toStateId: number;
  toStateName: string;
};

export type WarHistoryEntry = {
  id: string;
  warId: string;
  name: string;
  casusBelli: CasusBelliKind;
  attackerLeaderId: number;
  defenderLeaderId: number;
  attackers: number[];
  defenders: number[];
  attackerNames: string[];
  defenderNames: string[];
  startedCycle: number;
  endedCycle: number;
  outcome: "attackers" | "defenders" | "white_peace";
  victorLeaderId: number | null;
  victorName: string;
  finalWarscore: number;
  attackerCasualties: number;
  defenderCasualties: number;
  attackerPersonnelCasualties?: number;
  defenderPersonnelCasualties?: number;
  attackerUnitCasualties?: Record<string, number>;
  defenderUnitCasualties?: Record<string, number>;
  battles: number;
  conquests: ConquestTransfer[];
  termsSummary: string[];
  summary: string;
};

export type CrisisHistoryOutcome = "yield_demand" | "back_down" | "escalate_war" | "cancelled";

export type CrisisHistoryEntry = {
  id: string;
  crisisId: string;
  name: string;
  kind: DiplomaticCrisisKind;
  aggressorId: number;
  defenderId: number;
  aggressorName: string;
  defenderName: string;
  targetProvinceId?: number;
  targetProvinceName?: string;
  startedCycle: number;
  resolvedCycle: number;
  peakTension: number;
  aggressorBackers: number[];
  defenderBackers: number[];
  abstained: number[];
  aggressorBackerNames: string[];
  defenderBackerNames: string[];
  outcome: CrisisHistoryOutcome;
  resultingWarId?: string;
  conquest?: ConquestTransfer;
  summary: string;
};

export type WorldDiplomacyRoot = {
  editMode: DiplomacyEditMode;
  treaties: DiplomaticTreaty[];
  blocs: PowerBloc[];
  wars: DiplomaticWar[];
  crises: DiplomaticCrisis[];
  log: DiplomacyLogEntry[];
  worldHistory?: DiplomacyWorldHistoryEntry[];
  warHistory?: WarHistoryEntry[];
  crisisHistory?: CrisisHistoryEntry[];
  allowAiWars: boolean;
  allowBorderChanges: boolean;
  cycle: number;
  nextTreatySeq: number;
  nextBlocSeq: number;
  nextWarSeq: number;
  nextCrisisSeq: number;
};

export type OpinionDriver = {
  key: string;
  label: string;
  value: number;
};

export type BilateralOpinion = {
  fromId: number;
  toId: number;
  total: number;
  trust: number;
  drivers: OpinionDriver[];
};

export type LibertyDesireBreakdown = {
  subjectId: number;
  overlordId: number;
  tier: SubjectTier;
  total: number;
  rebellious: boolean;
  drivers: OpinionDriver[];
};

export type SubjectSummary = {
  stateId: number;
  name: string;
  tier: SubjectTier;
  tributeShare: number;
  libertyDesire: number;
  rebellious: boolean;
  supporters: number[];
  integration?: SubjectIntegrationState;
};

export type GreatPowerEntry = {
  stateId: number;
  rank: number;
  compositeScore: number;
  gdpScore: number;
  armyScore: number;
  populationScore: number;
  legitimacyScore: number;
  projectionScore: number;
  isGreatPower: boolean;
};

export type TreatyProposalEvaluation = {
  treatyKind: TreatyKind;
  actorId: number;
  targetId: number;
  acceptanceScore: number;
  accepted: boolean;
  reasons: { label: string; value: number }[];
  slotCost: number;
  blockedReason?: string;
};

export type StateDiplomacySnapshot = {
  stateId: number;
  greatPowerRank: number | null;
  greatPowerScore: number;
  isGreatPower: boolean;
  infamy: number;
  warExhaustion: number;
  diplomaticSlotsUsed: number;
  diplomaticSlotsMax: number;
  activeTreaties: DiplomaticTreaty[];
  overlordId: number | null;
  subjectTier: SubjectTier | null;
  libertyDesire: LibertyDesireBreakdown | null;
  overlordIntegration?: SubjectIntegrationState | null;
  subjects: SubjectSummary[];
  bloc: PowerBloc | null;
  coalitionsAgainstMe: PowerBloc[];
  claimedTargets: number[];
  claimantsOnMe: number[];
  activeWars: DiplomaticWar[];
  activeCrises: DiplomaticCrisis[];
  warHistory: WarHistoryEntry[];
  crisisHistory: CrisisHistoryEntry[];
};
