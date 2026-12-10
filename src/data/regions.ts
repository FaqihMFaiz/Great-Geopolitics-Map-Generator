import type { StateStructureType } from "@/types/politics";
import type { GovernorTraitId, RegionDirectiveId } from "@/types/regions";
import { t } from "@/utils/i18n";

export const MACRO_REGION_COLORS = [
  "#6d7cc7",
  "#4c9f8b",
  "#c98b44",
  "#9b66b3",
  "#d16b5d",
  "#4f8eb8",
  "#84a34a",
  "#b86e92"
] as const;

export const REGION_DIRECTIVE_IDS: readonly RegionDirectiveId[] = [
  "balanced",
  "fiscal_extraction",
  "economic_development",
  "pacification",
  "frontier_defense"
];

export type RegionDirectiveDef = {
  id: RegionDirectiveId;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  sprawlRelief: number;
  taxMod: number;
  ruralMod: number;
  craftMod: number;
  devRateMod: number;
  unrestMod: number;
  autonomyTargetShift: number;
  defenseMod: number;
};

export const REGION_DIRECTIVE_CATALOG: Record<RegionDirectiveId, RegionDirectiveDef> = {
  balanced: {
    id: "balanced",
    label: () => t("Balanced Governance"),
    shortLabel: () => t("Balanced"),
    description: () => t("Steady regional administration balancing taxes, order, and local output."),
    sprawlRelief: 0.14,
    taxMod: 0,
    ruralMod: 0.02,
    craftMod: 0.02,
    devRateMod: 0.02,
    unrestMod: -2,
    autonomyTargetShift: 0,
    defenseMod: 0
  },
  fiscal_extraction: {
    id: "fiscal_extraction",
    label: () => t("Fiscal Extraction"),
    shortLabel: () => t("Fiscal"),
    description: () => t("Maximizes regional tax remittances at the expense of local unrest."),
    sprawlRelief: 0.1,
    taxMod: 0.09,
    ruralMod: -0.04,
    craftMod: -0.02,
    devRateMod: -0.05,
    unrestMod: 6,
    autonomyTargetShift: -8,
    defenseMod: 0
  },
  economic_development: {
    id: "economic_development",
    label: () => t("Economic Development"),
    shortLabel: () => t("Develop"),
    description: () => t("Redirects governors toward roads, craft charters, and agrarian investment."),
    sprawlRelief: 0.12,
    taxMod: -0.04,
    ruralMod: 0.08,
    craftMod: 0.1,
    devRateMod: 0.18,
    unrestMod: -2,
    autonomyTargetShift: 4,
    defenseMod: 0
  },
  pacification: {
    id: "pacification",
    label: () => t("Pacification & Conciliation"),
    shortLabel: () => t("Pacify"),
    description: () => t("Focuses local courts and estates on suppressing unrest and separatism."),
    sprawlRelief: 0.18,
    taxMod: -0.03,
    ruralMod: 0,
    craftMod: 0,
    devRateMod: 0,
    unrestMod: -9,
    autonomyTargetShift: 5,
    defenseMod: 0.05
  },
  frontier_defense: {
    id: "frontier_defense",
    label: () => t("Frontier Defense"),
    shortLabel: () => t("Defense"),
    description: () => t("Fortifies border passes and garrisons to resist wartime occupation."),
    sprawlRelief: 0.12,
    taxMod: -0.05,
    ruralMod: -0.02,
    craftMod: 0,
    devRateMod: 0,
    unrestMod: -4,
    autonomyTargetShift: -4,
    defenseMod: 0.22
  }
};

export const GOVERNOR_TRAIT_IDS: readonly GovernorTraitId[] = [
  "administrator",
  "tax_farmer",
  "builder",
  "iron_fisted",
  "conciliator",
  "warden",
  "corrupt_satrap",
  "ambitious_viceroy"
];

export type GovernorTraitDef = {
  id: GovernorTraitId;
  label: () => string;
  description: () => string;
  sprawlRelief: number;
  taxMod: number;
  ruralMod: number;
  craftMod: number;
  devRateMod: number;
  unrestMod: number;
  autonomyTargetShift: number;
  defenseMod: number;
  loyaltyBias: number;
};

export const GOVERNOR_TRAIT_CATALOG: Record<GovernorTraitId, GovernorTraitDef> = {
  administrator: {
    id: "administrator",
    label: () => t("Skilled Administrator"),
    description: () => t("Streamlines regional chanceries and cuts admin sprawl burden."),
    sprawlRelief: 0.1,
    taxMod: 0.02,
    ruralMod: 0.02,
    craftMod: 0.02,
    devRateMod: 0.04,
    unrestMod: -2,
    autonomyTargetShift: -4,
    defenseMod: 0,
    loyaltyBias: 8
  },
  tax_farmer: {
    id: "tax_farmer",
    label: () => t("Tax Farmer"),
    description: () => t("Extracts aggressive revenue quotas, antagonizing taxpayers."),
    sprawlRelief: 0,
    taxMod: 0.07,
    ruralMod: -0.02,
    craftMod: -0.02,
    devRateMod: -0.02,
    unrestMod: 5,
    autonomyTargetShift: -5,
    defenseMod: 0,
    loyaltyBias: -2
  },
  builder: {
    id: "builder",
    label: () => t("Regional Builder"),
    description: () => t("Boosts urban workshops, mines, and provincial development."),
    sprawlRelief: 0.03,
    taxMod: 0,
    ruralMod: 0.05,
    craftMod: 0.07,
    devRateMod: 0.12,
    unrestMod: -1,
    autonomyTargetShift: 2,
    defenseMod: 0,
    loyaltyBias: 4
  },
  iron_fisted: {
    id: "iron_fisted",
    label: () => t("Iron-Fisted"),
    description: () => t("Forces strict centralization and order through heavy policing."),
    sprawlRelief: 0.04,
    taxMod: 0.01,
    ruralMod: -0.03,
    craftMod: -0.03,
    devRateMod: 0,
    unrestMod: -5,
    autonomyTargetShift: -10,
    defenseMod: 0.08,
    loyaltyBias: 0
  },
  conciliator: {
    id: "conciliator",
    label: () => t("Conciliator"),
    description: () => t("Appeases local elites and minorities to reduce regional unrest."),
    sprawlRelief: 0.05,
    taxMod: -0.02,
    ruralMod: 0.03,
    craftMod: 0.02,
    devRateMod: 0.03,
    unrestMod: -7,
    autonomyTargetShift: 6,
    defenseMod: 0,
    loyaltyBias: 10
  },
  warden: {
    id: "warden",
    label: () => t("Border Warden"),
    description: () => t("hardens regional fortresses and militia mobilization."),
    sprawlRelief: 0.02,
    taxMod: 0,
    ruralMod: 0,
    craftMod: 0,
    devRateMod: 0,
    unrestMod: -3,
    autonomyTargetShift: -2,
    defenseMod: 0.15,
    loyaltyBias: 6
  },
  corrupt_satrap: {
    id: "corrupt_satrap",
    label: () => t("Corrupt Satrap"),
    description: () => t("Skims provincial revenues and inflates regional sprawl."),
    sprawlRelief: -0.08,
    taxMod: -0.08,
    ruralMod: -0.03,
    craftMod: -0.03,
    devRateMod: -0.04,
    unrestMod: 4,
    autonomyTargetShift: 8,
    defenseMod: -0.05,
    loyaltyBias: -10
  },
  ambitious_viceroy: {
    id: "ambitious_viceroy",
    label: () => t("Ambitious Viceroy"),
    description: () => t("Builds a strong local power base, risking disloyalty if neglected."),
    sprawlRelief: 0.04,
    taxMod: 0.02,
    ruralMod: 0.04,
    craftMod: 0.04,
    devRateMod: 0.05,
    unrestMod: 2,
    autonomyTargetShift: 10,
    defenseMod: 0.06,
    loyaltyBias: -14
  }
};

export type StructureCentralizationDef = {
  id: StateStructureType;
  label: () => string;
  sprawlScale: number;
  autonomyTargetShift: number;
  loyaltyBonus: number;
  provincesPerRegion: number;
  governorTitle: () => string;
};

export const STRUCTURE_CENTRALIZATION_MODS: Record<StateStructureType, StructureCentralizationDef> = {
  unitary: {
    id: "unitary",
    label: () => t("Unitary Centralization"),
    sprawlScale: 0.88,
    autonomyTargetShift: -8,
    loyaltyBonus: 8,
    provincesPerRegion: 4,
    governorTitle: () => t("Intendant")
  },
  federal: {
    id: "federal",
    label: () => t("Federal Devolution"),
    sprawlScale: 0.96,
    autonomyTargetShift: 4,
    loyaltyBonus: 4,
    provincesPerRegion: 3,
    governorTitle: () => t("Governor")
  },
  feudal: {
    id: "feudal",
    label: () => t("Feudal Magnates"),
    sprawlScale: 1.05,
    autonomyTargetShift: 10,
    loyaltyBonus: -6,
    provincesPerRegion: 3,
    governorTitle: () => t("Duke-Viceroy")
  },
  confederation: {
    id: "confederation",
    label: () => t("Confederal Cantons"),
    sprawlScale: 1.12,
    autonomyTargetShift: 16,
    loyaltyBonus: -10,
    provincesPerRegion: 2,
    governorTitle: () => t("High Steward")
  }
};

export function pickGovernorTitle(structure: StateStructureType, formName?: string): string {
  const lower = (formName || "").toLowerCase();
  if (lower.includes("empire") || lower.includes("imperium")) return t("Viceroy");
  if (lower.includes("theocracy") || lower.includes("papacy")) return t("Exarch");
  if (lower.includes("horde") || lower.includes("khanate")) return t("Noyan");
  return STRUCTURE_CENTRALIZATION_MODS[structure]?.governorTitle() ?? t("Governor");
}
