import type { LawCategoryDef, LawCategoryId, LawGroupId, LawOptionDef } from "@/types/laws";
import type { CulturalPolicyId } from "@/types/politics";
import { t } from "@/utils/i18n";

export const LAW_GROUPS: { id: LawGroupId; label: () => string; categories: LawCategoryId[] }[] = [
  {
    id: "governance",
    label: () => t("Governance & Rights"),
    categories: ["legal_system", "bureaucracy", "press_speech", "citizenship"]
  },
  {
    id: "economy",
    label: () => t("Economy & Labor"),
    categories: ["labor_land", "taxation", "welfare", "migration"]
  },
  {
    id: "society",
    label: () => t("Society & Order"),
    categories: ["church_state", "education", "policing", "military_service"]
  }
];

export const LAW_CATEGORY_IDS: LawCategoryId[] = [
  "legal_system",
  "bureaucracy",
  "press_speech",
  "citizenship",
  "labor_land",
  "taxation",
  "welfare",
  "migration",
  "church_state",
  "education",
  "policing",
  "military_service"
];

export const LAW_CATEGORIES: Record<LawCategoryId, LawCategoryDef> = {
  legal_system: {
    id: "legal_system",
    group: "governance",
    label: t("Legal System & Rule of Law"),
    description: t("Defines courts, due process, and constitutional equality before the law."),
    options: [
      {
        id: "customary_edict",
        label: t("Customary & Royal Edict"),
        shortLabel: t("Edict"),
        description: t("Justice flows directly from ruler and customary lords."),
        estateStances: { nobility: "support", military: "support", peasantry: "oppose", artisans: "oppose" },
        courtCostMod: -0.04,
        corruptionMod: 2,
        unrestMod: 2,
        ideologyAxis: -2
      },
      {
        id: "estate_courts",
        label: t("Estate Privilege Courts"),
        shortLabel: t("Estate Courts"),
        description: t("Nobility, clergy, and guilds administer separate jurisdictions."),
        estateStances: { nobility: "support", clergy: "support", artisans: "support", merchants: "oppose" },
        legitimacyMod: 2,
        adminCapMod: -3,
        corruptionMod: 1,
        ideologyAxis: -1
      },
      {
        id: "statutory_charter",
        label: t("Codified Statutory Law"),
        shortLabel: t("Statutory"),
        description: t("Uniform published statutes enforce contracts across provinces."),
        estateStances: { merchants: "support", artisans: "support", nobility: "oppose" },
        taxEfficiencyMod: 0.02,
        craftOutputMod: 0.02,
        adminCapMod: 4,
        corruptionMod: -1,
        ideologyAxis: 1
      },
      {
        id: "constitutional_rights",
        label: t("Constitutional Bill of Rights"),
        shortLabel: t("Bill of Rights"),
        description: t("Independent judiciary binds crown and council to equal citizen rights."),
        estateStances: {
          merchants: "support",
          artisans: "support",
          peasantry: "support",
          nobility: "oppose",
          military: "oppose"
        },
        courtCostMod: 0.05,
        devRateMod: 0.04,
        corruptionMod: -3,
        unrestMod: -3,
        legitimacyMod: 3,
        ideologyAxis: 2
      }
    ]
  },

  bureaucracy: {
    id: "bureaucracy",
    group: "governance",
    label: t("Administrative Bureaucracy"),
    description: t("Determines how state officials and tax collectors are recruited."),
    options: [
      {
        id: "hereditary_offices",
        label: t("Hereditary & Venal Offices"),
        shortLabel: t("Hereditary"),
        description: t("Noble houses hold provincial offices as inherited benefices."),
        estateStances: { nobility: "support", merchants: "oppose", artisans: "oppose" },
        courtCostMod: -0.05,
        taxEfficiencyMod: -0.03,
        adminCapMod: -6,
        corruptionMod: 3,
        estateCloutBonus: { nobility: 4 },
        ideologyAxis: -2
      },
      {
        id: "patronage_council",
        label: t("Appointed Patronage"),
        shortLabel: t("Patronage"),
        description: t("Royal or senatorial ministers appoint loyal provincial stewards."),
        estateStances: { nobility: "support", clergy: "support" },
        adminCapMod: 2,
        ideologyAxis: 0
      },
      {
        id: "merit_civil_service",
        label: t("Merit Civil Service"),
        shortLabel: t("Meritocratic"),
        description: t("Examinations and salaried mandarins curb graft and extend reach."),
        estateStances: { merchants: "support", artisans: "support", nobility: "oppose" },
        courtCostMod: 0.06,
        taxEfficiencyMod: 0.04,
        adminCapMod: 10,
        corruptionMod: -4,
        ideologyAxis: 1
      },
      {
        id: "local_self_gov",
        label: t("Elected Local Councils"),
        shortLabel: t("Elected"),
        description: t("Municipal and provincial assemblies govern local taxation."),
        estateStances: { merchants: "support", peasantry: "support", artisans: "support", military: "oppose" },
        taxEfficiencyMod: -0.02,
        adminCapMod: 6,
        unrestMod: -3,
        devRateMod: 0.03,
        ideologyAxis: 2
      }
    ]
  },

  press_speech: {
    id: "press_speech",
    group: "governance",
    label: t("Press & Public Assembly"),
    description: t("Balances state censorship against public debate and innovation."),
    options: [
      {
        id: "strict_censorship",
        label: t("Strict Censorship"),
        shortLabel: t("Censorship"),
        description: t("State and clerical censors suppress pamphlets and assemblies."),
        estateStances: { clergy: "support", military: "support", merchants: "oppose", artisans: "oppose" },
        devRateMod: -0.04,
        unrestMod: -2,
        warExhaustionMod: -0.05,
        ideologyAxis: -2
      },
      {
        id: "licensed_press",
        label: t("Licensed Broadsheets"),
        shortLabel: t("Licensed"),
        description: t("Chartered printers operate under royal and guild oversight."),
        estateStances: { merchants: "support", nobility: "support" },
        devRateMod: 0.02,
        ideologyAxis: 0
      },
      {
        id: "free_press",
        label: t("Free Press & Assembly"),
        shortLabel: t("Free Press"),
        description: t("Protected newspapers and civic clubs accelerate literacy and trade."),
        estateStances: {
          merchants: "support",
          artisans: "support",
          peasantry: "support",
          clergy: "oppose",
          military: "oppose"
        },
        devRateMod: 0.07,
        craftOutputMod: 0.03,
        corruptionMod: -2,
        unrestMod: 2,
        ideologyAxis: 2
      }
    ]
  },

  citizenship: {
    id: "citizenship",
    group: "governance",
    label: t("Citizenship & Minority Rights"),
    description: t("Governs status of non-dominant cultures; synced with Cultural Integration Policy."),
    options: [
      {
        id: "core_exclusivity",
        label: t("Core Exclusivity"),
        shortLabel: t("Exclusive"),
        description: t("Full civic rights belong solely to the state's founding culture."),
        estateStances: { nobility: "support", military: "support", peasantry: "oppose" },
        taxEfficiencyMod: 0.02,
        unrestMod: 3,
        ideologyAxis: -2
      },
      {
        id: "kin_favored",
        label: t("Kin-Favored Subjecthood"),
        shortLabel: t("Kin-Favored"),
        description: t("Sibling clade peoples enjoy privileged standing over distant foreigners."),
        estateStances: { nobility: "support", clergy: "support" },
        legitimacyMod: 1,
        ideologyAxis: -1
      },
      {
        id: "civic_equality",
        label: t("Civic Equality Charter"),
        shortLabel: t("Civic Equal"),
        description: t("All settled subjects hold equal property and guild standing."),
        estateStances: { merchants: "support", artisans: "support", peasantry: "support", nobility: "oppose" },
        craftOutputMod: 0.03,
        unrestMod: -2,
        ideologyAxis: 1
      },
      {
        id: "multicultural_charter",
        label: t("Multicultural Federation"),
        shortLabel: t("Multicultural"),
        description: t("Recognizes every culture's language and autonomy equally."),
        estateStances: { merchants: "support", peasantry: "support", nobility: "oppose", military: "oppose" },
        adminCapMod: 4,
        unrestMod: -5,
        popGrowthMod: 0.001,
        ideologyAxis: 2
      }
    ]
  },

  labor_land: {
    id: "labor_land",
    group: "economy",
    label: t("Labor & Land Tenure"),
    description: t("Sets peasant freedom, guild rules, and urban industrial labor."),
    options: [
      {
        id: "serfdom",
        label: t("Hereditary Serfdom"),
        shortLabel: t("Serfdom"),
        description: t("Peasants are bound to noble estates and owe forced labor dues."),
        estateStances: { nobility: "support", peasantry: "oppose", merchants: "oppose", artisans: "oppose" },
        ruralOutputMod: 0.05,
        craftOutputMod: -0.06,
        devRateMod: -0.06,
        unrestMod: 3,
        estateCloutBonus: { nobility: 6 },
        estateApprovalMod: { peasantry: -6, nobility: 5 },
        ideologyAxis: -2
      },
      {
        id: "tenant_farming",
        label: t("Customary Tenantry"),
        shortLabel: t("Tenant Farm"),
        description: t("Smallholders rent manor or temple plots for harvest shares."),
        estateStances: { nobility: "support", clergy: "support" },
        ruralOutputMod: 0.02,
        ideologyAxis: -1
      },
      {
        id: "freeholders",
        label: t("Freehold & Homesteads"),
        shortLabel: t("Freeholders"),
        description: t("Free peasantry own transferable farms, boosting yields and mobility."),
        estateStances: { peasantry: "support", merchants: "support", nobility: "oppose" },
        ruralOutputMod: 0.04,
        popGrowthMod: 0.0015,
        devRateMod: 0.03,
        unrestMod: -2,
        estateCloutBonus: { peasantry: 4 },
        ideologyAxis: 1
      },
      {
        id: "wage_factory_act",
        label: t("Wage & Manufactory Code"),
        shortLabel: t("Wage Code"),
        description: t("Standardizes urban wage contracts and commercial factory labor."),
        estateStances: { merchants: "support", artisans: "support", nobility: "oppose" },
        craftOutputMod: 0.07,
        devRateMod: 0.06,
        taxEfficiencyMod: 0.02,
        estateCloutBonus: { artisans: 4, merchants: 3 },
        ideologyAxis: 2
      }
    ]
  },

  taxation: {
    id: "taxation",
    group: "economy",
    label: t("Taxation & Revenue Code"),
    description: t("Governs whether fiscal burdens rest on peasants, land, trade, or income."),
    options: [
      {
        id: "feudal_dues",
        label: t("Feudal Tribute & Poll"),
        shortLabel: t("Feudal Dues"),
        description: t("Traditional head taxes and noble exemptions keep admin overhead low."),
        estateStances: { nobility: "support", clergy: "support", peasantry: "oppose" },
        taxEfficiencyMod: -0.04,
        courtCostMod: -0.04,
        unrestMod: 2,
        ideologyAxis: -2
      },
      {
        id: "land_poll_code",
        label: t("Cadastral Land & Poll"),
        shortLabel: t("Land & Poll"),
        description: t("Balanced state assessments across rural holdings and town hearths."),
        estateStances: { peasantry: "support", nobility: "support" },
        taxEfficiencyMod: 0.02,
        ideologyAxis: 0
      },
      {
        id: "customs_excise",
        label: t("Customs & Excise Code"),
        shortLabel: t("Customs Code"),
        description: t("Shifts collection toward port tariffs, guild excises, and fairs."),
        estateStances: { merchants: "support", nobility: "support", artisans: "oppose" },
        taxEfficiencyMod: 0.04,
        craftOutputMod: -0.02,
        adminCapMod: 2,
        ideologyAxis: 1
      },
      {
        id: "progressive_income",
        label: t("Graduated Wealth Levy"),
        shortLabel: t("Graduated Tax"),
        description: t("Taxes large estates and capital proportionally more than staples."),
        estateStances: { peasantry: "support", artisans: "support", nobility: "oppose", merchants: "oppose" },
        taxEfficiencyMod: 0.07,
        courtCostMod: 0.05,
        unrestMod: -3,
        estateApprovalMod: { peasantry: 4, nobility: -5 },
        ideologyAxis: 2
      }
    ]
  },

  welfare: {
    id: "welfare",
    group: "economy",
    label: t("Poor Relief & Granaries"),
    description: t("Sets public grain reserves, guild relief, or state poor laws."),
    options: [
      {
        id: "no_relief",
        label: t("Private Alms Only"),
        shortLabel: t("No Relief"),
        description: t("Treasury spends nothing on famine relief or destitute households."),
        estateStances: { merchants: "support", peasantry: "oppose", artisans: "oppose" },
        courtCostMod: -0.05,
        unrestMod: 2,
        popGrowthMod: -0.001,
        ideologyAxis: -1
      },
      {
        id: "temple_granaries",
        label: t("Temple & Parish Granaries"),
        shortLabel: t("Granaries"),
        description: t("Clergy and local parishes distribute emergency grain in lean years."),
        estateStances: { clergy: "support", peasantry: "support" },
        popGrowthMod: 0.0005,
        legitimacyMod: 1,
        ideologyAxis: 0
      },
      {
        id: "poor_law_boards",
        label: t("Civic Poor Laws"),
        shortLabel: t("Poor Laws"),
        description: t("Municipal stipends and public workshops stabilize urban wages."),
        estateStances: { artisans: "support", peasantry: "support", merchants: "oppose", nobility: "oppose" },
        courtCostMod: 0.07,
        popGrowthMod: 0.0015,
        unrestMod: -4,
        ideologyAxis: 2
      }
    ]
  },

  migration: {
    id: "migration",
    group: "economy",
    label: t("Migration & Settlement"),
    description: t("Controls internal peasant movement and foreign artisan settlement."),
    options: [
      {
        id: "closed_borders",
        label: t("Closed Frontiers"),
        shortLabel: t("Closed"),
        description: t("Forbids unauthorized settlement and restricts movement between provinces."),
        estateStances: { nobility: "support", military: "support", merchants: "oppose" },
        popGrowthMod: -0.0015,
        unrestMod: -1,
        craftOutputMod: -0.03,
        ideologyAxis: -2
      },
      {
        id: "chartered_settlement",
        label: t("Chartered Settlement"),
        shortLabel: t("Chartered"),
        description: t("Crown grants travel passes to merchants and frontier colonists."),
        estateStances: { merchants: "support", nobility: "support" },
        ruralOutputMod: 0.02,
        ideologyAxis: 0
      },
      {
        id: "open_asylum",
        label: t("Open Guild Settlement"),
        shortLabel: t("Open"),
        description: t("Welcomes skilled craftsmen and settlers from abroad with tax grace."),
        estateStances: { merchants: "support", artisans: "support", nobility: "oppose" },
        popGrowthMod: 0.002,
        craftOutputMod: 0.04,
        devRateMod: 0.04,
        unrestMod: 2,
        ideologyAxis: 2
      }
    ]
  },

  church_state: {
    id: "church_state",
    group: "society",
    label: t("Church & State"),
    description: t("Defines official faith authority, religious tolerance, and secular law."),
    options: [
      {
        id: "theocratic_supremacy",
        label: t("Ecclesiastical Supremacy"),
        shortLabel: t("Supremacy"),
        description: t("High priesthood vets laws, courts, and state appointments."),
        estateStances: { clergy: "support", merchants: "oppose", artisans: "oppose" },
        legitimacyMod: 4,
        devRateMod: -0.03,
        unrestMod: 2,
        estateCloutBonus: { clergy: 6 },
        ideologyAxis: -2
      },
      {
        id: "state_orthodoxy",
        label: t("Established State Faith"),
        shortLabel: t("Orthodoxy"),
        description: t("A privileged state church anchors morality and legitimacy."),
        estateStances: { clergy: "support", nobility: "support" },
        legitimacyMod: 2,
        estateCloutBonus: { clergy: 2 },
        ideologyAxis: -1
      },
      {
        id: "freedom_conscience",
        label: t("Freedom of Conscience"),
        shortLabel: t("Toleration"),
        description: t("Dissident congregations worship freely while the state remains pious."),
        estateStances: { merchants: "support", artisans: "support", peasantry: "support", clergy: "oppose" },
        unrestMod: -3,
        devRateMod: 0.03,
        ideologyAxis: 1
      },
      {
        id: "secular_separation",
        label: t("Secular Separation"),
        shortLabel: t("Secular"),
        description: t("Separates civil law and academies from religious doctrine."),
        estateStances: { merchants: "support", artisans: "support", clergy: "oppose" },
        devRateMod: 0.06,
        taxEfficiencyMod: 0.02,
        unrestMod: -2,
        estateCloutBonus: { clergy: -4 },
        estateApprovalMod: { clergy: -6 },
        ideologyAxis: 2
      }
    ]
  },

  education: {
    id: "education",
    group: "society",
    label: t("Schools & Academies"),
    description: t("Drives long-term provincial development, research, and bureaucratic talent."),
    options: [
      {
        id: "no_schooling",
        label: t("Apprenticeship Only"),
        shortLabel: t("Informal"),
        description: t("No funded schools; trades pass down inside families and workshops."),
        estateStances: { nobility: "support", peasantry: "oppose", artisans: "oppose" },
        courtCostMod: -0.04,
        devRateMod: -0.04,
        ideologyAxis: -2
      },
      {
        id: "religious_schools",
        label: t("Monastic & Temple Schools"),
        shortLabel: t("Clerical"),
        description: t("Clergy teach letters, chronicles, and sacred law in towns."),
        estateStances: { clergy: "support", nobility: "support" },
        devRateMod: 0.02,
        legitimacyMod: 1,
        ideologyAxis: -1
      },
      {
        id: "guild_academies",
        label: t("Private & Guild Academies"),
        shortLabel: t("Academies"),
        description: t("Chartered colleges train navigators, engineers, and merchants."),
        estateStances: { merchants: "support", artisans: "support" },
        devRateMod: 0.07,
        craftOutputMod: 0.03,
        courtCostMod: 0.03,
        ideologyAxis: 1
      },
      {
        id: "public_schools",
        label: t("State Public Schools"),
        shortLabel: t("Public"),
        description: t("Universal civic schooling fuels rapid modernization and admin reach."),
        estateStances: {
          artisans: "support",
          peasantry: "support",
          merchants: "support",
          nobility: "oppose",
          clergy: "oppose"
        },
        devRateMod: 0.12,
        adminCapMod: 6,
        courtCostMod: 0.08,
        ideologyAxis: 2
      }
    ]
  },

  policing: {
    id: "policing",
    group: "society",
    label: t("Policing & Internal Order"),
    description: t("Controls constabularies, corruption checks, and unrest suppression."),
    options: [
      {
        id: "local_watch",
        label: t("Parish & Manor Watch"),
        shortLabel: t("Local Watch"),
        description: t("Local bailiffs and town watches keep loose peace at minimal cost."),
        estateStances: { nobility: "support", peasantry: "support" },
        courtCostMod: -0.03,
        corruptionMod: 1,
        ideologyAxis: -1
      },
      {
        id: "civic_constabulary",
        label: t("Professional Constabulary"),
        shortLabel: t("Constabulary"),
        description: t("Salaried magistrates and marshals patrol roads and markets."),
        estateStances: { merchants: "support", artisans: "support" },
        courtCostMod: 0.03,
        corruptionMod: -2,
        unrestMod: -3,
        ideologyAxis: 1
      },
      {
        id: "secret_gendarmerie",
        label: t("Royal Gendarmerie"),
        shortLabel: t("Gendarmerie"),
        description: t("Armed state police aggressively crush dissent and smuggling."),
        estateStances: { military: "support", nobility: "support", peasantry: "oppose", artisans: "oppose" },
        courtCostMod: 0.06,
        corruptionMod: -1,
        unrestMod: -6,
        legitimacyMod: -2,
        ideologyAxis: -2
      }
    ]
  },

  military_service: {
    id: "military_service",
    group: "society",
    label: t("Military Service & Recruitment"),
    description: t("Determines army upkeep, combat effectiveness, and war exhaustion pacing."),
    options: [
      {
        id: "feudal_levies",
        label: t("Feudal Muster"),
        shortLabel: t("Levies"),
        description: t("Noble retainers and peasant levies muster seasonally at low peacetime cost."),
        estateStances: { nobility: "support", merchants: "oppose" },
        militaryUpkeepMod: -0.1,
        militaryPowerMod: -0.05,
        warExhaustionMod: 0.08,
        ideologyAxis: -2
      },
      {
        id: "mercenary_charters",
        label: t("Free Company Charters"),
        shortLabel: t("Mercenaries"),
        description: t("Hires professional foreign companies to spare domestic taxpayers."),
        estateStances: { merchants: "support", peasantry: "support", military: "oppose" },
        militaryUpkeepMod: 0.12,
        militaryPowerMod: 0.04,
        warExhaustionMod: -0.1,
        ideologyAxis: 0
      },
      {
        id: "standing_army",
        label: t("Professional Standing Army"),
        shortLabel: t("Standing"),
        description: t("Permanent drilled regiments under a dedicated Officer Corps."),
        estateStances: { military: "support", nobility: "support", peasantry: "oppose" },
        militaryUpkeepMod: 0.08,
        militaryPowerMod: 0.1,
        warExhaustionMod: -0.06,
        estateCloutBonus: { military: 5 },
        ideologyAxis: 1
      },
      {
        id: "mass_conscription",
        label: t("National Conscription"),
        shortLabel: t("Conscription"),
        description: t("Broad citizen service fields vast reserves at steep social strain."),
        estateStances: { military: "support", peasantry: "oppose", merchants: "oppose" },
        militaryUpkeepMod: 0.04,
        militaryPowerMod: 0.14,
        warExhaustionMod: 0.14,
        popGrowthMod: -0.001,
        ideologyAxis: 2
      }
    ]
  }
};

export function getLawOption(category: LawCategoryId, lawId?: string): LawOptionDef {
  const def = LAW_CATEGORIES[category];
  return def.options.find(o => o.id === lawId) ?? def.options[0];
}

export function citizenshipToCulturalPolicy(lawId: string): CulturalPolicyId {
  if (lawId === "core_exclusivity") return "assimilationist";
  if (lawId === "kin_favored") return "kin_preference";
  return "pluralist";
}

export function culturalPolicyToCitizenship(policy: CulturalPolicyId): string {
  if (policy === "assimilationist") return "core_exclusivity";
  if (policy === "kin_preference") return "kin_favored";
  return "civic_equality";
}
