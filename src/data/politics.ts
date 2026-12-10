import type { EconomicDoctrineId } from "@/data/economic-doctrines";
import type {
  CabinetRoleId,
  Constitution,
  ConstitutionPillar,
  CulturalPolicyId,
  EstateId,
  ExecutiveType,
  FranchiseType,
  InstitutionId,
  JudiciaryType,
  LegislatureType,
  MartialDecreeId,
  MinisterTraitId,
  PartyId,
  PoliticalCrisisType,
  PrivilegeId,
  RegimeFamily,
  ReligiousDecreeId,
  RulerTraitId,
  StateStructureType,
  SuccessionLawId
} from "@/types/politics";
import { t } from "@/utils/i18n";

export type PillarOption<T extends string = string> = {
  id: T;
  label: () => string;
  description: () => string;
  taxEfficiencyMod: number;
  courtCostMod: number;
  corruptionMod: number;
  remotenessMod: number;
  sprawlCostMod: number;
  estateWeights: Partial<Record<EstateId, number>>;
};

export const EXECUTIVE_OPTIONS: readonly PillarOption<ExecutiveType>[] = [
  {
    id: "hereditary_monarch",
    label: () => t("Hereditary Monarch"),
    description: () => t("Dynastic sovereign crowned by birthright; bolsters nobles and court prestige"),
    taxEfficiencyMod: 0,
    courtCostMod: 0.12,
    corruptionMod: 1,
    remotenessMod: 0,
    sprawlCostMod: 1,
    estateWeights: { nobility: 18, clergy: 6 }
  },
  {
    id: "elective_monarch",
    label: () => t("Elective Monarch"),
    description: () => t("Crown chosen by high estates; balances noble autonomy with shared legitimacy"),
    taxEfficiencyMod: -0.02,
    courtCostMod: 0.08,
    corruptionMod: 1.5,
    remotenessMod: -0.05,
    sprawlCostMod: 0.96,
    estateWeights: { nobility: 15, merchants: 8, clergy: 5 }
  },
  {
    id: "elected_president",
    label: () => t("Elected President / Consul"),
    description: () => t("Term-limited magistrate accountable to voters and commercial towns"),
    taxEfficiencyMod: 0.04,
    courtCostMod: -0.06,
    corruptionMod: -1.5,
    remotenessMod: -0.04,
    sprawlCostMod: 0.98,
    estateWeights: { merchants: 14, artisans: 10, peasantry: 4 }
  },
  {
    id: "collective_council",
    label: () => t("Collective Council / Directory"),
    description: () => t("Shared executive college of guild, merchant, or regional elders"),
    taxEfficiencyMod: 0.03,
    courtCostMod: -0.08,
    corruptionMod: -1,
    remotenessMod: -0.08,
    sprawlCostMod: 0.92,
    estateWeights: { merchants: 16, artisans: 10, nobility: 6 }
  },
  {
    id: "supreme_cleric",
    label: () => t("Supreme Cleric"),
    description: () => t("Sacred authority uniting temple hierarchy and moral law"),
    taxEfficiencyMod: -0.01,
    courtCostMod: 0.1,
    corruptionMod: -0.5,
    remotenessMod: -0.06,
    sprawlCostMod: 0.96,
    estateWeights: { clergy: 26, peasantry: 5 }
  },
  {
    id: "military_dictator",
    label: () => t("Military Dictator"),
    description: () => t("Supreme commander governing through martial decrees and loyal garrisons"),
    taxEfficiencyMod: 0.05,
    courtCostMod: 0.04,
    corruptionMod: 2.5,
    remotenessMod: -0.1,
    sprawlCostMod: 0.95,
    estateWeights: { military: 28, nobility: 5 }
  },
  {
    id: "tribal_chief",
    label: () => t("Tribal Chief / Khan"),
    description: () => t("Personal allegiance among clans and warbands; minimal formal bureaucracy"),
    taxEfficiencyMod: -0.1,
    courtCostMod: -0.25,
    corruptionMod: -2,
    remotenessMod: -0.18,
    sprawlCostMod: 0.85,
    estateWeights: { peasantry: 14, military: 10, nobility: 8 }
  }
];

export const LEGISLATURE_OPTIONS: readonly PillarOption<LegislatureType>[] = [
  {
    id: "none",
    label: () => t("None (Autocratic Decree)"),
    description: () => t("Ruler governs directly without a legislative assembly or party competition"),
    taxEfficiencyMod: 0.02,
    courtCostMod: -0.05,
    corruptionMod: 2,
    remotenessMod: 0.05,
    sprawlCostMod: 1.05,
    estateWeights: { nobility: 6, military: 6 }
  },
  {
    id: "advisory_estates",
    label: () => t("Advisory Estates / Diet"),
    description: () => t("Traditional estates petition the crown on taxes without binding parliamentary rule"),
    taxEfficiencyMod: 0,
    courtCostMod: 0,
    corruptionMod: 0.5,
    remotenessMod: 0,
    sprawlCostMod: 1,
    estateWeights: { nobility: 10, clergy: 8, merchants: 6 }
  },
  {
    id: "oligarchic_senate",
    label: () => t("Oligarchic Senate"),
    description: () => t("Electoral chamber dominated by patrician families, magnates, and chartered towns"),
    taxEfficiencyMod: 0.03,
    courtCostMod: 0.04,
    corruptionMod: 1,
    remotenessMod: -0.04,
    sprawlCostMod: 0.96,
    estateWeights: { merchants: 14, nobility: 12 }
  },
  {
    id: "parliamentary",
    label: () => t("Parliamentary Chamber"),
    description: () =>
      t("Sovereign representative legislature with organized political parties and coalition cabinets"),
    taxEfficiencyMod: 0.06,
    courtCostMod: 0.06,
    corruptionMod: -2.5,
    remotenessMod: -0.08,
    sprawlCostMod: 0.92,
    estateWeights: { artisans: 12, merchants: 10, peasantry: 8 }
  },
  {
    id: "tribal_assembly",
    label: () => t("Tribal Assembly"),
    description: () => t("Open gathering of clan elders and armed freemen deciding war and tribute"),
    taxEfficiencyMod: -0.06,
    courtCostMod: -0.15,
    corruptionMod: -1.5,
    remotenessMod: -0.14,
    sprawlCostMod: 0.88,
    estateWeights: { peasantry: 16, military: 8 }
  }
];

export const JUDICIARY_OPTIONS: readonly PillarOption<JudiciaryType>[] = [
  {
    id: "ruler_prerogative",
    label: () => t("Ruler's Prerogative"),
    description: () => t("Magistrates serve directly at the executive's pleasure"),
    taxEfficiencyMod: 0.02,
    courtCostMod: -0.05,
    corruptionMod: 3,
    remotenessMod: 0.04,
    sprawlCostMod: 1.03,
    estateWeights: { military: 4, nobility: 4 }
  },
  {
    id: "estate_clerical",
    label: () => t("Noble / Clerical Courts"),
    description: () => t("Jurisdiction split across manorial lords, guild courts, and ecclesiastical benches"),
    taxEfficiencyMod: -0.02,
    courtCostMod: 0.02,
    corruptionMod: 1.5,
    remotenessMod: -0.04,
    sprawlCostMod: 0.98,
    estateWeights: { nobility: 10, clergy: 10, merchants: 4 }
  },
  {
    id: "independent",
    label: () => t("Independent Judiciary"),
    description: () => t("Codified rule of law curbing official graft and protecting commercial contracts"),
    taxEfficiencyMod: 0.05,
    courtCostMod: 0.08,
    corruptionMod: -4,
    remotenessMod: -0.06,
    sprawlCostMod: 0.95,
    estateWeights: { merchants: 10, artisans: 8 }
  }
];

export const FRANCHISE_OPTIONS: readonly PillarOption<FranchiseType>[] = [
  {
    id: "none",
    label: () => t("None (Autocratic)"),
    description: () => t("No formal voting franchise; power rests on court appointment or birth"),
    taxEfficiencyMod: 0,
    courtCostMod: -0.02,
    corruptionMod: 1.5,
    remotenessMod: 0.04,
    sprawlCostMod: 1.02,
    estateWeights: { nobility: 6, clergy: 4, military: 4 }
  },
  {
    id: "landed",
    label: () => t("Landed / Noble"),
    description: () => t("Political representation restricted to estate owners and titled gentry"),
    taxEfficiencyMod: -0.02,
    courtCostMod: 0.02,
    corruptionMod: 0.5,
    remotenessMod: -0.02,
    sprawlCostMod: 0.98,
    estateWeights: { nobility: 18, clergy: 4 }
  },
  {
    id: "wealth",
    label: () => t("Wealth / Burgher"),
    description: () => t("Voting tied to tax assessment, burgher citizenship, and property"),
    taxEfficiencyMod: 0.05,
    courtCostMod: 0.04,
    corruptionMod: -1.5,
    remotenessMod: -0.05,
    sprawlCostMod: 0.96,
    estateWeights: { merchants: 18, artisans: 10 }
  },
  {
    id: "universal",
    label: () => t("Universal Suffrage"),
    description: () => t("Broad popular franchise extending votes across urban workers and rural commons"),
    taxEfficiencyMod: 0.04,
    courtCostMod: 0.08,
    corruptionMod: -2.5,
    remotenessMod: -0.1,
    sprawlCostMod: 0.95,
    estateWeights: { artisans: 14, peasantry: 18 }
  }
];

export const STATE_STRUCTURE_OPTIONS: readonly PillarOption<StateStructureType>[] = [
  {
    id: "unitary",
    label: () => t("Unitary Central State"),
    description: () => t("Uniform central decrees maximize tax extraction but strain distant borders"),
    taxEfficiencyMod: 0.08,
    courtCostMod: 0.08,
    corruptionMod: -1,
    remotenessMod: 0.16,
    sprawlCostMod: 1.2,
    estateWeights: { military: 4, merchants: 4 }
  },
  {
    id: "federal",
    label: () => t("Federal Republic / Commonwealth"),
    description: () => t("Constitutional division of powers eases sprawl and provincial distance friction"),
    taxEfficiencyMod: 0.02,
    courtCostMod: 0.04,
    corruptionMod: -1.5,
    remotenessMod: -0.22,
    sprawlCostMod: 0.82,
    estateWeights: { merchants: 8, artisans: 6, peasantry: 4 }
  },
  {
    id: "feudal",
    label: () => t("Feudal / Decentralized"),
    description: () => t("Vassal lords administer provinces locally with low court overhead and lower taxes"),
    taxEfficiencyMod: -0.08,
    courtCostMod: -0.14,
    corruptionMod: 2,
    remotenessMod: -0.18,
    sprawlCostMod: 0.72,
    estateWeights: { nobility: 18, clergy: 4 }
  },
  {
    id: "confederation",
    label: () => t("Confederation / League"),
    description: () => t("Loose pact of autonomous cities, cantons, or clans; minimal central coercion"),
    taxEfficiencyMod: -0.12,
    courtCostMod: -0.2,
    corruptionMod: -0.5,
    remotenessMod: -0.28,
    sprawlCostMod: 0.62,
    estateWeights: { merchants: 10, peasantry: 10 }
  }
];

export const CONSTITUTION_PILLARS: {
  key: ConstitutionPillar;
  label: () => string;
  options: readonly PillarOption[];
}[] = [
  { key: "executive", label: () => t("Executive"), options: EXECUTIVE_OPTIONS },
  { key: "legislature", label: () => t("Legislature"), options: LEGISLATURE_OPTIONS },
  { key: "judiciary", label: () => t("Judiciary"), options: JUDICIARY_OPTIONS },
  { key: "franchise", label: () => t("Franchise"), options: FRANCHISE_OPTIONS },
  { key: "structure", label: () => t("State Structure"), options: STATE_STRUCTURE_OPTIONS }
];

export const ESTATE_IDS: readonly EstateId[] = ["nobility", "merchants", "clergy", "military", "artisans", "peasantry"];

export const ESTATE_CATALOG: Record<
  EstateId,
  {
    id: EstateId;
    label: () => string;
    shortLabel: () => string;
    color: string;
    privilegeId: PrivilegeId;
    preferredDoctrines: EconomicDoctrineId[];
  }
> = {
  nobility: {
    id: "nobility",
    label: () => t("Nobility & Landowners"),
    shortLabel: () => t("Nobility"),
    color: "#8b4513",
    privilegeId: "noble_tax_exemption",
    preferredDoctrines: ["agrarian", "mercantilist"]
  },
  merchants: {
    id: "merchants",
    label: () => t("Merchants & Industrialists"),
    shortLabel: () => t("Merchants"),
    color: "#2b7a78",
    privilegeId: "merchant_monopoly",
    preferredDoctrines: ["freeTrade", "mercantilist"]
  },
  clergy: {
    id: "clergy",
    label: () => t("Clergy & Temple Hierarchy"),
    shortLabel: () => t("Clergy"),
    color: "#9a6fb0",
    privilegeId: "clerical_tithe",
    preferredDoctrines: ["agrarian", "dirigiste"]
  },
  military: {
    id: "military",
    label: () => t("Officer Corps & Military"),
    shortLabel: () => t("Military"),
    color: "#b03a2e",
    privilegeId: "officer_land_grants",
    preferredDoctrines: ["dirigiste", "mercantilist"]
  },
  artisans: {
    id: "artisans",
    label: () => t("Artisans & Urban Labor"),
    shortLabel: () => t("Artisans"),
    color: "#d4882a",
    privilegeId: "guild_charters",
    preferredDoctrines: ["guild", "dirigiste"]
  },
  peasantry: {
    id: "peasantry",
    label: () => t("Peasantry & Rural Commons"),
    shortLabel: () => t("Peasantry"),
    color: "#5b8c5a",
    privilegeId: "free_commons",
    preferredDoctrines: ["agrarian", "freeTrade"]
  }
};

export const MAX_PRIVILEGES_PER_ESTATE = 2;
export const MAX_TOTAL_PRIVILEGES = 6;

export const PRIVILEGE_IDS: readonly PrivilegeId[] = [
  "noble_tax_exemption",
  "noble_officer_commissions",
  "noble_manorial_courts",
  "noble_primacy_of_peers",
  "merchant_monopoly",
  "merchant_free_ports",
  "merchant_state_banking",
  "merchant_commercial_assembly",
  "clerical_tithe",
  "clerical_sanctuary_courts",
  "clerical_monastic_schools",
  "clerical_inquisitorial_mandate",
  "officer_land_grants",
  "military_veteran_pensions",
  "military_garrison_autonomy",
  "military_war_council",
  "guild_charters",
  "artisan_apprentice_monopoly",
  "artisan_municipal_franchise",
  "artisan_price_controls",
  "free_commons",
  "peasant_corvee_abolition",
  "peasant_granary_rights",
  "peasant_yeoman_militia"
];

export type PrivilegeDef = {
  id: PrivilegeId;
  estate: EstateId;
  label: () => string;
  description: () => string;
  cloutBonus: number;
  approvalBonus: number;
  taxMod: number;
  corruptionMod: number;
  legitimacyMod: number;
  adminCapMod?: number;
  unrestMod?: number;
};

export const PRIVILEGE_CATALOG: Record<PrivilegeId, PrivilegeDef> = {
  noble_tax_exemption: {
    id: "noble_tax_exemption",
    estate: "nobility",
    label: () => t("Noble Tax Exemption"),
    description: () => t("+10 Nobility clout & +12 approval; reduces tax efficiency by 6%"),
    cloutBonus: 10,
    approvalBonus: 12,
    taxMod: -0.06,
    corruptionMod: 2,
    legitimacyMod: 3
  },
  noble_officer_commissions: {
    id: "noble_officer_commissions",
    estate: "nobility",
    label: () => t("Hereditary Officer Commissions"),
    description: () => t("+7 Nobility clout & +8 approval; +2 Legitimacy, slight graft (+1%)"),
    cloutBonus: 7,
    approvalBonus: 8,
    taxMod: -0.02,
    corruptionMod: 1,
    legitimacyMod: 2
  },
  noble_manorial_courts: {
    id: "noble_manorial_courts",
    estate: "nobility",
    label: () => t("Manorial Lordly Courts"),
    description: () => t("+8 Nobility clout & +9 approval; +4 Admin Cap via rural lords, -2% tax yield"),
    cloutBonus: 8,
    approvalBonus: 9,
    taxMod: -0.02,
    corruptionMod: 1.5,
    legitimacyMod: 2,
    adminCapMod: 4
  },
  noble_primacy_of_peers: {
    id: "noble_primacy_of_peers",
    estate: "nobility",
    label: () => t("Primacy of the Peers"),
    description: () => t("+11 Nobility clout, +10 approval & +4 Legitimacy; concentrates elite voice"),
    cloutBonus: 11,
    approvalBonus: 10,
    taxMod: -0.03,
    corruptionMod: 1.5,
    legitimacyMod: 4
  },
  merchant_monopoly: {
    id: "merchant_monopoly",
    estate: "merchants",
    label: () => t("Merchant Monopoly Charter"),
    description: () => t("+10 Merchants clout & +12 approval; +2% tax yield, +2% corruption tendency"),
    cloutBonus: 10,
    approvalBonus: 12,
    taxMod: 0.02,
    corruptionMod: 2,
    legitimacyMod: 1
  },
  merchant_free_ports: {
    id: "merchant_free_ports",
    estate: "merchants",
    label: () => t("Free Port Guilds"),
    description: () => t("+8 Merchants clout & +9 approval; +4% trade tax efficiency"),
    cloutBonus: 8,
    approvalBonus: 9,
    taxMod: 0.04,
    corruptionMod: 0.5,
    legitimacyMod: 1
  },
  merchant_state_banking: {
    id: "merchant_state_banking",
    estate: "merchants",
    label: () => t("State Banking Concession"),
    description: () => t("+9 Merchants clout & +8 approval; +4 Admin Cap & -1% corruption"),
    cloutBonus: 9,
    approvalBonus: 8,
    taxMod: 0.03,
    corruptionMod: -1,
    legitimacyMod: 2,
    adminCapMod: 4
  },
  merchant_commercial_assembly: {
    id: "merchant_commercial_assembly",
    estate: "merchants",
    label: () => t("Commercial Board Voice"),
    description: () => t("+7 Merchants clout & +10 approval; +3 Legitimacy in trade policy"),
    cloutBonus: 7,
    approvalBonus: 10,
    taxMod: 0.01,
    corruptionMod: 0.5,
    legitimacyMod: 3
  },
  clerical_tithe: {
    id: "clerical_tithe",
    estate: "clergy",
    label: () => t("Protected Clerical Tithe"),
    description: () => t("+10 Clergy clout, +12 approval & +4 legitimacy; reduces tax yield by 4%"),
    cloutBonus: 10,
    approvalBonus: 12,
    taxMod: -0.04,
    corruptionMod: 0,
    legitimacyMod: 4
  },
  clerical_sanctuary_courts: {
    id: "clerical_sanctuary_courts",
    estate: "clergy",
    label: () => t("Ecclesiastical Sanctuary"),
    description: () => t("+8 Clergy clout & +9 approval; -3 provincial unrest, -2% tax yield"),
    cloutBonus: 8,
    approvalBonus: 9,
    taxMod: -0.02,
    corruptionMod: 1,
    legitimacyMod: 2,
    unrestMod: -3
  },
  clerical_monastic_schools: {
    id: "clerical_monastic_schools",
    estate: "clergy",
    label: () => t("Monastic Chancery Schools"),
    description: () => t("+7 Clergy clout & +8 approval; +5 Admin Cap from literate scribes"),
    cloutBonus: 7,
    approvalBonus: 8,
    taxMod: -0.01,
    corruptionMod: -1,
    legitimacyMod: 2,
    adminCapMod: 5
  },
  clerical_inquisitorial_mandate: {
    id: "clerical_inquisitorial_mandate",
    estate: "clergy",
    label: () => t("Inquisitorial Mandate"),
    description: () => t("+10 Clergy clout & +10 approval; -4 unrest & +3 Legitimacy, slight graft"),
    cloutBonus: 10,
    approvalBonus: 10,
    taxMod: -0.02,
    corruptionMod: 1.5,
    legitimacyMod: 3,
    unrestMod: -4
  },
  officer_land_grants: {
    id: "officer_land_grants",
    estate: "military",
    label: () => t("Officer Land Grants"),
    description: () => t("+10 Military clout & +14 approval; lowers tax efficiency by 4%"),
    cloutBonus: 10,
    approvalBonus: 14,
    taxMod: -0.04,
    corruptionMod: 1.5,
    legitimacyMod: 2
  },
  military_veteran_pensions: {
    id: "military_veteran_pensions",
    estate: "military",
    label: () => t("Veteran Land & Pensions"),
    description: () => t("+7 Military clout & +10 approval; -2 unrest, -2% tax yield"),
    cloutBonus: 7,
    approvalBonus: 10,
    taxMod: -0.02,
    corruptionMod: 0,
    legitimacyMod: 2,
    unrestMod: -2
  },
  military_garrison_autonomy: {
    id: "military_garrison_autonomy",
    estate: "military",
    label: () => t("Autonomous Garrison Commands"),
    description: () => t("+9 Military clout & +11 approval; -4 unrest, +2% military graft"),
    cloutBonus: 9,
    approvalBonus: 11,
    taxMod: -0.02,
    corruptionMod: 2,
    legitimacyMod: 1,
    unrestMod: -4
  },
  military_war_council: {
    id: "military_war_council",
    estate: "military",
    label: () => t("Permanent War Council"),
    description: () => t("+8 Military clout & +9 approval; +4 Admin Cap for logistics"),
    cloutBonus: 8,
    approvalBonus: 9,
    taxMod: -0.01,
    corruptionMod: 0.5,
    legitimacyMod: 3,
    adminCapMod: 4
  },
  guild_charters: {
    id: "guild_charters",
    estate: "artisans",
    label: () => t("Protected Guild Charters"),
    description: () => t("+9 Artisans clout & +12 approval; modest urban revenue boost (+2%)"),
    cloutBonus: 9,
    approvalBonus: 12,
    taxMod: 0.02,
    corruptionMod: 1,
    legitimacyMod: 2
  },
  artisan_apprentice_monopoly: {
    id: "artisan_apprentice_monopoly",
    estate: "artisans",
    label: () => t("Master & Apprentice Courts"),
    description: () => t("+7 Artisans clout & +9 approval; +3% craft tax, -2 urban unrest"),
    cloutBonus: 7,
    approvalBonus: 9,
    taxMod: 0.03,
    corruptionMod: 0.5,
    legitimacyMod: 1,
    unrestMod: -2
  },
  artisan_municipal_franchise: {
    id: "artisan_municipal_franchise",
    estate: "artisans",
    label: () => t("Municipal Burgher Franchise"),
    description: () => t("+8 Artisans clout & +10 approval; +3 Admin Cap & +2 Legitimacy"),
    cloutBonus: 8,
    approvalBonus: 10,
    taxMod: 0.01,
    corruptionMod: -1,
    legitimacyMod: 2,
    adminCapMod: 3
  },
  artisan_price_controls: {
    id: "artisan_price_controls",
    estate: "artisans",
    label: () => t("Just Price & Wage Ordinances"),
    description: () => t("+6 Artisans clout & +11 approval; -3 unrest, -1% tax yield"),
    cloutBonus: 6,
    approvalBonus: 11,
    taxMod: -0.01,
    corruptionMod: 0,
    legitimacyMod: 2,
    unrestMod: -3
  },
  free_commons: {
    id: "free_commons",
    estate: "peasantry",
    label: () => t("Free Peasant Commons"),
    description: () => t("+10 Peasantry clout & +14 approval; trims elite extraction (-3% tax efficiency)"),
    cloutBonus: 10,
    approvalBonus: 14,
    taxMod: -0.03,
    corruptionMod: -1.5,
    legitimacyMod: 3
  },
  peasant_corvee_abolition: {
    id: "peasant_corvee_abolition",
    estate: "peasantry",
    label: () => t("Corvée Labor Exemption"),
    description: () => t("+8 Peasantry clout & +11 approval; -4 rural unrest, -2% tax yield"),
    cloutBonus: 8,
    approvalBonus: 11,
    taxMod: -0.02,
    corruptionMod: -1,
    legitimacyMod: 2,
    unrestMod: -4
  },
  peasant_granary_rights: {
    id: "peasant_granary_rights",
    estate: "peasantry",
    label: () => t("Village Granary Covenants"),
    description: () => t("+7 Peasantry clout & +10 approval; -5 unrest & +2 Legitimacy"),
    cloutBonus: 7,
    approvalBonus: 10,
    taxMod: -0.02,
    corruptionMod: -0.5,
    legitimacyMod: 2,
    unrestMod: -5
  },
  peasant_yeoman_militia: {
    id: "peasant_yeoman_militia",
    estate: "peasantry",
    label: () => t("Yeoman Parish Charters"),
    description: () => t("+8 Peasantry clout & +9 approval; +3 Admin Cap & +2 Legitimacy"),
    cloutBonus: 8,
    approvalBonus: 9,
    taxMod: -0.01,
    corruptionMod: -1,
    legitimacyMod: 2,
    adminCapMod: 3
  }
};

export function getEstatePrivileges(estateId: EstateId): PrivilegeDef[] {
  return PRIVILEGE_IDS.map(id => PRIVILEGE_CATALOG[id]).filter(p => p.estate === estateId);
}

export const PARTY_IDS: readonly PartyId[] = [
  "conservatives",
  "liberals",
  "mercantilists",
  "militarists",
  "clericalists",
  "populists"
];

export const PARTY_CATALOG: Record<
  PartyId,
  {
    id: PartyId;
    label: () => string;
    color: string;
    estates: EstateId[];
    allies: PartyId[];
  }
> = {
  conservatives: {
    id: "conservatives",
    label: () => t("Constitutional Conservatives"),
    color: "#335c81",
    estates: ["nobility", "clergy"],
    allies: ["clericalists", "militarists", "mercantilists"]
  },
  liberals: {
    id: "liberals",
    label: () => t("Civic Liberals"),
    color: "#d9a426",
    estates: ["merchants", "artisans"],
    allies: ["mercantilists", "populists"]
  },
  mercantilists: {
    id: "mercantilists",
    label: () => t("Mercantile Guild Party"),
    color: "#2a7f62",
    estates: ["merchants", "artisans"],
    allies: ["liberals", "conservatives"]
  },
  militarists: {
    id: "militarists",
    label: () => t("National Militarists"),
    color: "#a93226",
    estates: ["military", "nobility"],
    allies: ["conservatives"]
  },
  clericalists: {
    id: "clericalists",
    label: () => t("Clerical Traditionalists"),
    color: "#7d5ba6",
    estates: ["clergy", "peasantry"],
    allies: ["conservatives", "populists"]
  },
  populists: {
    id: "populists",
    label: () => t("Agrarian Populists"),
    color: "#528c45",
    estates: ["peasantry", "artisans"],
    allies: ["liberals", "clericalists"]
  }
};

export function getPillarOption<K extends ConstitutionPillar>(
  pillar: K,
  value: Constitution[K]
): PillarOption<Constitution[K]> {
  const def = CONSTITUTION_PILLARS.find(p => p.key === pillar)!;
  return (def.options.find(opt => opt.id === value) ?? def.options[0]) as PillarOption<Constitution[K]>;
}

export function synthesizeRegime(constitution: Constitution): {
  label: () => string;
  family: RegimeFamily;
  stateForm: "Monarchy" | "Republic" | "Theocracy" | "Union" | "Anarchy";
} {
  const { executive, legislature, judiciary, franchise, structure } = constitution;

  if (executive === "tribal_chief") {
    if (structure === "confederation" || legislature === "tribal_assembly") {
      return { label: () => t("Tribal Confederacy"), family: "tribal", stateForm: "Union" };
    }
    return { label: () => t("Tribal Chiefdom"), family: "tribal", stateForm: "Monarchy" };
  }

  if (executive === "military_dictator") {
    if (legislature === "parliamentary" || legislature === "oligarchic_senate") {
      return { label: () => t("Guided Stratocracy"), family: "military", stateForm: "Republic" };
    }
    return { label: () => t("Military Stratocracy"), family: "military", stateForm: "Monarchy" };
  }

  if (executive === "supreme_cleric") {
    if (legislature === "parliamentary" || legislature === "oligarchic_senate") {
      return { label: () => t("Clerical Republic"), family: "theocracy", stateForm: "Theocracy" };
    }
    if (structure === "confederation" || structure === "feudal") {
      return { label: () => t("Sacred Order"), family: "theocracy", stateForm: "Theocracy" };
    }
    return { label: () => t("Theocratic Autocracy"), family: "theocracy", stateForm: "Theocracy" };
  }

  if (executive === "hereditary_monarch" || executive === "elective_monarch") {
    if (legislature === "parliamentary") {
      return { label: () => t("Constitutional Monarchy"), family: "monarchy", stateForm: "Monarchy" };
    }
    if (executive === "elective_monarch") {
      return { label: () => t("Elective Monarchy"), family: "monarchy", stateForm: "Monarchy" };
    }
    if (structure === "feudal") {
      return { label: () => t("Feudal Monarchy"), family: "monarchy", stateForm: "Monarchy" };
    }
    if (legislature === "none" && judiciary === "ruler_prerogative") {
      return { label: () => t("Absolute Monarchy"), family: "monarchy", stateForm: "Monarchy" };
    }
    return { label: () => t("Royal Autocracy"), family: "monarchy", stateForm: "Monarchy" };
  }

  // Elected President / Collective Council
  const stateForm = structure === "confederation" ? "Union" : "Republic";
  if (structure === "confederation") {
    return { label: () => t("Confederal League"), family: "republic", stateForm };
  }
  if (structure === "federal" && legislature === "parliamentary") {
    return { label: () => t("Federal Parliamentary Republic"), family: "republic", stateForm };
  }
  if (legislature === "parliamentary" && franchise === "universal") {
    return { label: () => t("Parliamentary Republic"), family: "republic", stateForm };
  }
  if (executive === "collective_council" && (franchise === "wealth" || legislature === "oligarchic_senate")) {
    return { label: () => t("Merchant Republic"), family: "republic", stateForm };
  }
  if (franchise === "landed") {
    return { label: () => t("Noble Republic"), family: "republic", stateForm };
  }
  if (legislature === "none") {
    return { label: () => t("Presidential Autocracy"), family: "republic", stateForm };
  }
  return { label: () => t("Constitutional Republic"), family: "republic", stateForm };
}

export function computeConstitutionalDistance(a: Constitution, b: Constitution): number {
  let distance = 0;
  if (a.executive !== b.executive) distance += 2;
  if (a.legislature !== b.legislature) distance += 1.5;
  if (a.structure !== b.structure) distance += 1.2;
  if (a.judiciary !== b.judiciary) distance += 1;
  if (a.franchise !== b.franchise) distance += 1;
  return distance;
}

export const RULER_TRAIT_IDS: readonly RulerTraitId[] = [
  "reformer",
  "mercantile",
  "pious",
  "martial",
  "miser",
  "popular",
  "scholarly",
  "corrupt",
  "just",
  "ambitious"
];

export const RULER_TRAIT_CATALOG: Record<
  RulerTraitId,
  {
    id: RulerTraitId;
    label: () => string;
    description: () => string;
    tone: "pos" | "neg" | "mixed";
    legitimacyMod: number;
    corruptionMod: number;
    taxMod: number;
    adminCapMod: number;
    estateApproval?: Partial<Record<EstateId, number>>;
  }
> = {
  reformer: {
    id: "reformer",
    label: () => t("Reformer"),
    description: () => t("+8 Admin Capacity & +4 Artisans approval; -4 Nobility approval"),
    tone: "mixed",
    legitimacyMod: 1,
    corruptionMod: -1.5,
    taxMod: 0.02,
    adminCapMod: 8,
    estateApproval: { artisans: 4, nobility: -4 }
  },
  mercantile: {
    id: "mercantile",
    label: () => t("Mercantile"),
    description: () => t("+4% Tax Efficiency & +6 Merchants approval"),
    tone: "pos",
    legitimacyMod: 1,
    corruptionMod: 0,
    taxMod: 0.04,
    adminCapMod: 2,
    estateApproval: { merchants: 6 }
  },
  pious: {
    id: "pious",
    label: () => t("Pious"),
    description: () => t("+4 Legitimacy & +8 Clergy approval"),
    tone: "pos",
    legitimacyMod: 4,
    corruptionMod: -0.5,
    taxMod: 0,
    adminCapMod: 0,
    estateApproval: { clergy: 8 }
  },
  martial: {
    id: "martial",
    label: () => t("Martial Commander"),
    description: () => t("+3 Legitimacy & +8 Officer Corps approval"),
    tone: "pos",
    legitimacyMod: 3,
    corruptionMod: 0,
    taxMod: -0.01,
    adminCapMod: 2,
    estateApproval: { military: 8 }
  },
  miser: {
    id: "miser",
    label: () => t("Austere Miser"),
    description: () => t("+5% Tax Efficiency & -2% Corruption; -5 Nobility & Clergy approval"),
    tone: "mixed",
    legitimacyMod: -1,
    corruptionMod: -2,
    taxMod: 0.05,
    adminCapMod: 0,
    estateApproval: { nobility: -5, clergy: -5 }
  },
  popular: {
    id: "popular",
    label: () => t("Beloved Sovereign"),
    description: () => t("+6 Legitimacy, +6 Peasantry & +5 Artisans approval"),
    tone: "pos",
    legitimacyMod: 6,
    corruptionMod: 0,
    taxMod: 0,
    adminCapMod: 0,
    estateApproval: { peasantry: 6, artisans: 5 }
  },
  scholarly: {
    id: "scholarly",
    label: () => t("Scholar-Administrator"),
    description: () => t("+10 Admin Capacity & -2% Corruption"),
    tone: "pos",
    legitimacyMod: 2,
    corruptionMod: -2,
    taxMod: 0.01,
    adminCapMod: 10
  },
  corrupt: {
    id: "corrupt",
    label: () => t("Venal & Corrupt"),
    description: () => t("+5% Corruption tendency & -5 Legitimacy; -5 Peasantry approval"),
    tone: "neg",
    legitimacyMod: -5,
    corruptionMod: 5,
    taxMod: -0.04,
    adminCapMod: -4,
    estateApproval: { peasantry: -5, merchants: -3 }
  },
  just: {
    id: "just",
    label: () => t("Just Arbiter"),
    description: () => t("+5 Legitimacy & -3% Corruption; broadly respects law across estates"),
    tone: "pos",
    legitimacyMod: 5,
    corruptionMod: -3,
    taxMod: 0.01,
    adminCapMod: 4,
    estateApproval: { peasantry: 4, merchants: 4 }
  },
  ambitious: {
    id: "ambitious",
    label: () => t("Ambitious Autocrat"),
    description: () => t("+6 Admin Capacity & +4 Military approval; -3 Legitimacy among checks"),
    tone: "mixed",
    legitimacyMod: -3,
    corruptionMod: 1.5,
    taxMod: 0.02,
    adminCapMod: 6,
    estateApproval: { military: 4, nobility: -3 }
  }
};

export const SUCCESSION_LAW_IDS: readonly SuccessionLawId[] = [
  "primogeniture",
  "elective_monarchy",
  "seniority",
  "open_steppe",
  "term_election",
  "conclave",
  "junta_appointment"
];

export const SUCCESSION_LAW_CATALOG: Record<
  SuccessionLawId,
  {
    id: SuccessionLawId;
    label: () => string;
    description: () => string;
    usesHeir: boolean;
    usesElections: boolean;
    defaultTermMonths?: number;
    crisisBaseRisk: number;
    legitimacyMod: number;
  }
> = {
  primogeniture: {
    id: "primogeniture",
    label: () => t("Primogeniture"),
    description: () => t("Dynastic heir inherits automatically; steadies succession (+4 Legitimacy)"),
    usesHeir: true,
    usesElections: false,
    crisisBaseRisk: 0.12,
    legitimacyMod: 4
  },
  elective_monarchy: {
    id: "elective_monarchy",
    label: () => t("Elective Crown"),
    description: () => t("Magnates and estates select each monarch upon the throne's vacancy"),
    usesHeir: false,
    usesElections: false,
    crisisBaseRisk: 0.2,
    legitimacyMod: 1
  },
  seniority: {
    id: "seniority",
    label: () => t("House Seniority"),
    description: () => t("Eldest dynastic kinsman succeeds (+2 Legitimacy; lower child-regency risk)"),
    usesHeir: true,
    usesElections: false,
    crisisBaseRisk: 0.18,
    legitimacyMod: 2
  },
  open_steppe: {
    id: "open_steppe",
    label: () => t("Open / Steppe Succession"),
    description: () => t("Strongest claimant takes the mantle; high succession crisis risk if weak"),
    usesHeir: true,
    usesElections: false,
    crisisBaseRisk: 0.42,
    legitimacyMod: -2
  },
  term_election: {
    id: "term_election",
    label: () => t("Term-Limited Elections"),
    description: () => t("Regular 4-year electoral cycles refresh leadership and cabinet coalitions"),
    usesHeir: false,
    usesElections: true,
    defaultTermMonths: 48,
    crisisBaseRisk: 0.08,
    legitimacyMod: 4
  },
  conclave: {
    id: "conclave",
    label: () => t("Sacred Conclave"),
    description: () => t("High priesthood elects a lifelong successor from senior clerics (+3 Legitimacy)"),
    usesHeir: false,
    usesElections: false,
    crisisBaseRisk: 0.1,
    legitimacyMod: 3
  },
  junta_appointment: {
    id: "junta_appointment",
    label: () => t("Marshal Appointment"),
    description: () => t("Senior military command designates the next commander upon vacancy"),
    usesHeir: false,
    usesElections: false,
    crisisBaseRisk: 0.25,
    legitimacyMod: -1
  }
};

export const CABINET_ROLE_IDS: readonly CabinetRoleId[] = ["chancellor", "treasurer", "marshal", "envoy"];

export const CABINET_ROLE_CATALOG: Record<
  CabinetRoleId,
  {
    id: CabinetRoleId;
    label: () => string;
    description: () => string;
    defaultEstate: EstateId;
    effectSummary: (skill: number) => string;
  }
> = {
  chancellor: {
    id: "chancellor",
    label: () => t("Chancellor"),
    description: () => t("Governs central chancery: scales Administrative Capacity & Legitimacy"),
    defaultEstate: "nobility",
    effectSummary: skill =>
      t("+{{cap}} Admin Cap · +{{leg}} Legitimacy", { cap: skill * 4, leg: Math.max(1, Math.floor(skill / 2)) })
  },
  treasurer: {
    id: "treasurer",
    label: () => t("Grand Treasurer"),
    description: () => t("Oversees revenue & audit: improves Tax Efficiency and curbs corruption"),
    defaultEstate: "merchants",
    effectSummary: skill => t("+{{tax}}% Tax Eff. · -{{cor}}% Graft", { tax: skill * 1.5, cor: skill })
  },
  marshal: {
    id: "marshal",
    label: () => t("Lord Marshal"),
    description: () => t("Commands armed retainers: bolsters Military morale & deterrence Legitimacy"),
    defaultEstate: "military",
    effectSummary: skill =>
      t("+{{app}} Mil. Approval · +{{leg}} Legitimacy", { app: skill * 2, leg: Math.ceil(skill / 2) })
  },
  envoy: {
    id: "envoy",
    label: () => t("High Cleric / Envoy"),
    description: () => t("Mediates provinces & faiths: reduces provincial remoteness friction"),
    defaultEstate: "clergy",
    effectSummary: skill => t("-{{rem}}% Remoteness Friction", { rem: skill * 3 })
  }
};

export function pickDefaultSuccessionLaw(constitution: Constitution): SuccessionLawId {
  if (constitution.executive === "supreme_cleric") return "conclave";
  if (constitution.executive === "military_dictator") return "junta_appointment";
  if (constitution.executive === "elected_president" || constitution.executive === "collective_council") {
    return "term_election";
  }
  if (constitution.executive === "elective_monarch") return "elective_monarchy";
  if (constitution.executive === "tribal_chief") return "open_steppe";
  return "primogeniture";
}

export function pickRulerTitle(constitution: Constitution, formName?: string): string {
  const f = (formName || "").toLowerCase();
  if (f.includes("empire") || f.includes("imperium") || f.includes("tsardom")) return t("Emperor");
  if (f.includes("caliphate")) return t("Caliph");
  if (f.includes("sultanate")) return t("Sultan");
  if (f.includes("khaganate")) return t("Khagan");
  if (f.includes("horde")) return t("Khan");
  if (f.includes("grand duchy")) return t("Grand Duke");
  if (f.includes("duchy")) return t("Duke");
  if (f.includes("principality")) return t("Prince");

  switch (constitution.executive) {
    case "hereditary_monarch":
    case "elective_monarch":
      return constitution.legislature === "parliamentary" ? t("Constitutional Monarch") : t("King");
    case "elected_president":
      return t("Consul");
    case "collective_council":
      return t("Grand Syndic");
    case "supreme_cleric":
      return t("High Pontiff");
    case "military_dictator":
      return t("Supreme Marshal");
    case "tribal_chief":
      return t("High Chieftain");
  }
}

export const CULTURAL_POLICY_IDS: readonly CulturalPolicyId[] = ["pluralist", "kin_preference", "assimilationist"];

export const CULTURAL_POLICY_CATALOG: Record<
  CulturalPolicyId,
  {
    id: CulturalPolicyId;
    label: () => string;
    description: () => string;
    diversityPenaltyMult: number;
    separatismGrowthMult: number;
    clergyApprovalMod: number;
    nobilityApprovalMod: number;
    assimilates: boolean;
  }
> = {
  pluralist: {
    id: "pluralist",
    label: () => t("Pluralist Tolerance"),
    description: () => t("Protects local customs and minority faiths (-40% diversity unrest; dislikes zealous clergy)"),
    diversityPenaltyMult: 0.6,
    separatismGrowthMult: 0.75,
    clergyApprovalMod: -6,
    nobilityApprovalMod: -2,
    assimilates: false
  },
  kin_preference: {
    id: "kin_preference",
    label: () => t("Kin-Preference"),
    description: () => t("Favors sister subcultures from the same v0.1 clade while taxing non-kin outsiders"),
    diversityPenaltyMult: 0.85,
    separatismGrowthMult: 1,
    clergyApprovalMod: 3,
    nobilityApprovalMod: 3,
    assimilates: false
  },
  assimilationist: {
    id: "assimilationist",
    label: () => t("Cultural Assimilation"),
    description: () => t("Gradually converts minority cells toward state culture (+35% short-term separatism growth)"),
    diversityPenaltyMult: 1.15,
    separatismGrowthMult: 1.35,
    clergyApprovalMod: 4,
    nobilityApprovalMod: 2,
    assimilates: true
  }
};

export function pickDefaultCulturalPolicy(constitution: Constitution): CulturalPolicyId {
  if (
    constitution.executive === "elected_president" ||
    constitution.executive === "collective_council" ||
    constitution.structure === "federal" ||
    constitution.structure === "confederation"
  ) {
    return "pluralist";
  }
  if (
    constitution.executive === "supreme_cleric" ||
    (constitution.structure === "unitary" && constitution.legislature === "none")
  ) {
    return "assimilationist";
  }
  return "kin_preference";
}

export const POLITICAL_CRISIS_CATALOG: Record<
  PoliticalCrisisType,
  {
    type: PoliticalCrisisType;
    label: () => string;
    description: () => string;
  }
> = {
  bread_riots: {
    type: "bread_riots",
    label: () => t("Bread Riots / Jacquerie"),
    description: () => t("Food scarcity and heavy peasant taxes spark rural and urban unrest")
  },
  guild_uprising: {
    type: "guild_uprising",
    label: () => t("Burgher & Guild Uprising"),
    description: () => t("Disaffected townsfolk demand parliamentary checks against autocratic taxation")
  },
  military_coup: {
    type: "military_coup",
    label: () => t("Military Coup"),
    description: () => t("Disloyal officers seize executive power amid low legitimacy or default")
  },
  constitutional_revolution: {
    type: "constitutional_revolution",
    label: () => t("Constitutional Revolution"),
    description: () => t("Broad civic uprising forces an elected Parliament and property franchise")
  }
};

export const MINISTER_TRAIT_IDS: readonly MinisterTraitId[] = [
  "reformer",
  "embezzler",
  "master_diplomat",
  "hardliner",
  "master_treasurer",
  "spymaster",
  "populist_orator",
  "court_intriguer"
];

export type MinisterTraitDef = {
  id: MinisterTraitId;
  label: () => string;
  description: () => string;
  tone: "pos" | "neg" | "mixed";
  taxMod: number;
  corruptionMod: number;
  adminCapMod: number;
  legitimacyMod: number;
  billSpeedBonus: number;
  loyaltyDrift: number;
  scandalRisk: number;
};

export const MINISTER_TRAIT_CATALOG: Record<MinisterTraitId, MinisterTraitDef> = {
  reformer: {
    id: "reformer",
    label: () => t("Reformer"),
    description: () => t("+4 Admin Cap & faster law reforms; +1 Legitimacy"),
    tone: "pos",
    taxMod: 0.01,
    corruptionMod: -1,
    adminCapMod: 4,
    legitimacyMod: 1,
    billSpeedBonus: 4,
    loyaltyDrift: 0,
    scandalRisk: 0.04
  },
  embezzler: {
    id: "embezzler",
    label: () => t("Embezzler"),
    description: () => t("+4% Corruption, -3% Tax Eff., and elevated scandal risk"),
    tone: "neg",
    taxMod: -0.03,
    corruptionMod: 4,
    adminCapMod: -2,
    legitimacyMod: -2,
    billSpeedBonus: 0,
    loyaltyDrift: -1.2,
    scandalRisk: 0.24
  },
  master_diplomat: {
    id: "master_diplomat",
    label: () => t("Master Diplomat"),
    description: () => t("+3 Legitimacy & steady cabinet harmony"),
    tone: "pos",
    taxMod: 0,
    corruptionMod: 0,
    adminCapMod: 2,
    legitimacyMod: 3,
    billSpeedBonus: 2,
    loyaltyDrift: 1.5,
    scandalRisk: 0.03
  },
  hardliner: {
    id: "hardliner",
    label: () => t("Hardliner"),
    description: () => t("+3 Admin Cap; pushes conservative decrees, polarizes bills"),
    tone: "mixed",
    taxMod: 0.01,
    corruptionMod: 0,
    adminCapMod: 3,
    legitimacyMod: 0,
    billSpeedBonus: -2,
    loyaltyDrift: 0.5,
    scandalRisk: 0.08
  },
  master_treasurer: {
    id: "master_treasurer",
    label: () => t("Master Auditor"),
    description: () => t("+4% Tax Efficiency & -2.5% Corruption"),
    tone: "pos",
    taxMod: 0.04,
    corruptionMod: -2.5,
    adminCapMod: 2,
    legitimacyMod: 1,
    billSpeedBonus: 1,
    loyaltyDrift: 0.5,
    scandalRisk: 0.02
  },
  spymaster: {
    id: "spymaster",
    label: () => t("Spymaster"),
    description: () => t("+5 Admin Cap & curbs scandals, but +1% court graft"),
    tone: "mixed",
    taxMod: 0,
    corruptionMod: 1,
    adminCapMod: 5,
    legitimacyMod: 0,
    billSpeedBonus: 1,
    loyaltyDrift: -0.5,
    scandalRisk: 0.12
  },
  populist_orator: {
    id: "populist_orator",
    label: () => t("Populist Orator"),
    description: () => t("+3 Legitimacy & +3% progressive bill speed"),
    tone: "pos",
    taxMod: 0,
    corruptionMod: 0,
    adminCapMod: 1,
    legitimacyMod: 3,
    billSpeedBonus: 3,
    loyaltyDrift: 1,
    scandalRisk: 0.06
  },
  court_intriguer: {
    id: "court_intriguer",
    label: () => t("Court Intriguer"),
    description: () => t("-1.5/mo Loyalty drift & higher scandal risk"),
    tone: "neg",
    taxMod: -0.01,
    corruptionMod: 2,
    adminCapMod: 1,
    legitimacyMod: -1,
    billSpeedBonus: 1,
    loyaltyDrift: -1.5,
    scandalRisk: 0.2
  }
};

export const INSTITUTION_IDS: readonly InstitutionId[] = [
  "chancery",
  "courts",
  "intelligence",
  "provincial_office",
  "public_assembly"
];

export const MAX_INSTITUTION_TIER = 3;
export const INSTITUTION_TIER_COSTS = [0, 220, 520, 960] as const;

export type InstitutionDef = {
  id: InstitutionId;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  effectPerTier: () => string;
  courtCostAddPerTier: number;
};

export const INSTITUTION_CATALOG: Record<InstitutionId, InstitutionDef> = {
  chancery: {
    id: "chancery",
    label: () => t("Central Chancery"),
    shortLabel: () => t("Chancery"),
    description: () => t("Professional clerk corps scaling administrative reach and bill drafting speed."),
    effectPerTier: () => t("+6 Admin Cap · -5% Sprawl · +2.5% Bill Speed / tier"),
    courtCostAddPerTier: 0.04
  },
  courts: {
    id: "courts",
    label: () => t("Independent Courts"),
    shortLabel: () => t("Courts"),
    description: () => t("Salaried magistrates auditing corruption, upholding rule of law, and calming provinces."),
    effectPerTier: () => t("-2.5% Corruption · +2 Legitimacy · -2 Unrest / tier"),
    courtCostAddPerTier: 0.03
  },
  intelligence: {
    id: "intelligence",
    label: () => t("Intelligence & Constabulary"),
    shortLabel: () => t("Intelligence"),
    description: () => t("Internal security network detecting cabinet scandals early and curbing separatism."),
    effectPerTier: () => t("-15% Separatism · -28% Scandal Risk · -1.5 Unrest / tier"),
    courtCostAddPerTier: 0.04
  },
  provincial_office: {
    id: "provincial_office",
    label: () => t("Provincial Bureaucracy"),
    shortLabel: () => t("Provincial Office"),
    description: () => t("Regional intendants extending direct crown taxation and trimming remote sprawl."),
    effectPerTier: () => t("+2.5% Tax Eff. · -4 Autonomy Target · -6% Sprawl / tier"),
    courtCostAddPerTier: 0.03
  },
  public_assembly: {
    id: "public_assembly",
    label: () => t("Public Assembly Halls"),
    shortLabel: () => t("Public Assembly"),
    description: () => t("Civic chambers mediating estate demands and smoothing constitutional reforms."),
    effectPerTier: () => t("+2.5 Approval · +2 Legitimacy · +2% Bill Speed / tier"),
    courtCostAddPerTier: 0.03
  }
};

export const RELIGIOUS_DECREE_IDS: readonly ReligiousDecreeId[] = [
  "none",
  "inquisition",
  "charitable_tithes",
  "crusade_zeal",
  "ecumenical_council"
];

export const RELIGIOUS_DECREE_CATALOG: Record<
  ReligiousDecreeId,
  { id: ReligiousDecreeId; label: () => string; description: () => string }
> = {
  none: {
    id: "none",
    label: () => t("No Active Decree"),
    description: () => t("Standard temple liturgy without special extraordinary edicts.")
  },
  inquisition: {
    id: "inquisition",
    label: () => t("Holy Inquisition"),
    description: () => t("-6 Unrest & +Fervor; dampens Merchant & Artisan approval, sharpens sectarian divide")
  },
  charitable_tithes: {
    id: "charitable_tithes",
    label: () => t("Alms & Temple Granaries"),
    description: () => t("-4 Unrest & +6 Peasantry approval; costs 3% tax efficiency")
  },
  crusade_zeal: {
    id: "crusade_zeal",
    label: () => t("Sacred Militancy"),
    description: () => t("+4 Legitimacy & +6 Clergy/Military approval; +4 Unrest & stronger foreign zeal")
  },
  ecumenical_council: {
    id: "ecumenical_council",
    label: () => t("Ecumenical Synod"),
    description: () => t("+5 Legitimacy, -3 Unrest & +4 Clergy/Merchants approval")
  }
};

export const MARTIAL_DECREE_IDS: readonly MartialDecreeId[] = [
  "none",
  "curfew",
  "conscription_drive",
  "junta_requisition"
];

export const MARTIAL_DECREE_CATALOG: Record<
  MartialDecreeId,
  { id: MartialDecreeId; label: () => string; description: () => string }
> = {
  none: {
    id: "none",
    label: () => t("Garrison Routine"),
    description: () => t("Peacetime military command without emergency martial decrees.")
  },
  curfew: {
    id: "curfew",
    label: () => t("Provincial Curfew"),
    description: () => t("-7 Unrest & curbs separatism; -3% Tax Eff. & -5 Artisans approval")
  },
  conscription_drive: {
    id: "conscription_drive",
    label: () => t("Emergency Conscription"),
    description: () => t("+6 Officer Corps approval & +3 Legitimacy; +4 Unrest")
  },
  junta_requisition: {
    id: "junta_requisition",
    label: () => t("War Requisitions"),
    description: () => t("+6% Tax Efficiency; +5 Unrest & -6 Merchants/Peasantry approval")
  }
};
