import type { RulerTraitId } from "@/types/politics";

export type PluralismDoctrine = "fundamentalist" | "righteous" | "pluralist";
export type HeadOfFaithDoctrine = "none" | "spiritual" | "temporal";
export type ClericalAppointmentDoctrine = "theocratic" | "temporal_revocable" | "congregational";
export type GenderDoctrine = "male_dominated" | "equal" | "female_dominated";
export type MarriageDoctrine = "monogamous" | "polygamous" | "concubinage";
export type EconomicEthicDoctrine = "charity_alms" | "merchant_guild" | "monastic_scholarship" | "tithe_estates";
export type MilitancyDoctrine = "pacifist" | "defensive" | "sanctioned_holy_war";

export type DoctrineSlotId =
  | "pluralism"
  | "headOfFaith"
  | "clericalAppointment"
  | "gender"
  | "marriage"
  | "economicEthic"
  | "militancy";

export type ReligionDoctrines = {
  pluralism: PluralismDoctrine;
  headOfFaith: HeadOfFaithDoctrine;
  clericalAppointment: ClericalAppointmentDoctrine;
  gender: GenderDoctrine;
  marriage: MarriageDoctrine;
  economicEthic: EconomicEthicDoctrine;
  militancy: MilitancyDoctrine;
  virtues: RulerTraitId[];
  sins: RulerTraitId[];
};

export type ReligionTenetId =
  | "sacred_pilgrimages"
  | "mendicant_preachers"
  | "armed_pilgrimages"
  | "monasticism"
  | "communal_identity"
  | "syncretic_folk"
  | "legalism"
  | "asceticism"
  | "divine_right"
  | "esotericism"
  | "merchant_sanctuaries"
  | "chthonic_redoubts"
  | "pastoral_isolation"
  | "ritual_hospitality"
  | "crusading_orders"
  | "scholarly_scripture";

export type HolySiteBonusKind = "fervor" | "pilgrimage" | "scholarship" | "legitimacy" | "defense";

export type HolySite = {
  id: string;
  name: string;
  cellId: number;
  burgId?: number;
  stateId?: number;
  bonusKind: HolySiteBonusKind;
  primary?: boolean;
};

export type SpiritualHead = {
  title: string;
  name: string;
  age: number;
  traits: RulerTraitId[];
  seatBurgId?: number;
  seatStateId?: number;
  temporalStateId?: number;
  tenureMonths: number;
  piety: number;
};

export type ReligionChronicleEntry = {
  cycle: number;
  kind: "blessing" | "excommunication" | "lifted" | "sacred_war" | "succession" | "holy_site" | "doctrine" | "theology";
  stateId?: number;
  summary: string;
};

export type CosmologyId =
  | "creator_covenant"
  | "cosmic_dualism"
  | "pantheon_domains"
  | "world_soul"
  | "cyclical_cosmos"
  | "natural_law";

export type SoteriologyId =
  | "faith_grace"
  | "righteous_works"
  | "enlightenment_release"
  | "ancestral_continuity"
  | "heroic_apotheosis"
  | "civic_harmony";

export type AuthoritySourceId =
  | "revealed_scripture"
  | "living_prophets"
  | "sacred_tradition"
  | "philosophical_canon"
  | "ancestral_oral";

export type SacredDomainId =
  | "sun_radiance"
  | "law_scales"
  | "hearth_harvest"
  | "sea_storm"
  | "stars_fate"
  | "flame_forge"
  | "shadow_mystery"
  | "mountain_stone";

export type TheologyPillarId = "cosmology" | "soteriology" | "authority" | "domain";

export type ReligionLexicon = {
  scripture: string;
  founder: string;
  primateTitle: string;
  clergyTitle: string;
  templeNoun: string;
  demonym: string;
};

export type ReligionTheology = {
  cosmology: CosmologyId;
  soteriology: SoteriologyId;
  authority: AuthoritySourceId;
  domain: SacredDomainId;
  lexicon: ReligionLexicon;
  customCreed?: string;
};

export type LivingReligionData = {
  doctrines: ReligionDoctrines;
  tenets: ReligionTenetId[];
  holySites: HolySite[];
  fervor: number;
  headOfFaith: SpiritualHead | null;
  blessedStates: Record<number, number>;
  excommunicatedStates: Record<number, number>;
  theology?: ReligionTheology;
  log?: ReligionChronicleEntry[];
};

export type StateReligionEffects = {
  isSecular: boolean;
  officialReligionId: number | null;
  majorityReligionId: number | null;
  fervor: number;
  ruralOutMod: number;
  craftOutMod: number;
  devRateMod: number;
  tradeMarginMod: number;
  stapleFloorBonus: number;
  titheShare: number;
  legitimacyMod: number;
  clergyCloutBonus: number;
  clergyApprovalMod: number;
  militaryMoraleMod: number;
  unrestMinorityMult: number;
  blessed: boolean;
  excommunicated: boolean;
  matchingVirtues: RulerTraitId[];
  matchingSins: RulerTraitId[];
  lawFriction: number;
  lawFrictionNote?: string;
  drivers: string[];
};
