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
  | "crisis_started";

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
};

export type WorldDiplomacyRoot = {
  editMode: DiplomacyEditMode;
  treaties: DiplomaticTreaty[];
  blocs: PowerBloc[];
  log: DiplomacyLogEntry[];
  allowAiWars: boolean;
  allowBorderChanges: boolean;
  cycle: number;
  nextTreatySeq: number;
  nextBlocSeq: number;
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
  subjects: SubjectSummary[];
  bloc: PowerBloc | null;
  coalitionsAgainstMe: PowerBloc[];
  claimedTargets: number[];
  claimantsOnMe: number[];
};
