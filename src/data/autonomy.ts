import type { ProvinceCharterDef, ProvinceCharterId, ProvinceStatusDef, ProvinceStatusId } from "@/types/autonomy";
import { t } from "@/utils/i18n";

export const MAX_PROVINCE_CHARTERS = 2;

export const PROVINCE_STATUS_IDS: readonly ProvinceStatusId[] = [
  "crown_core",
  "integrated",
  "free_city",
  "frontier_march",
  "autonomous_territory"
];

export const PROVINCE_STATUS_CATALOG: Record<ProvinceStatusId, ProvinceStatusDef> = {
  crown_core: {
    id: "crown_core",
    label: () => t("Crown Core"),
    shortLabel: () => t("Crown Core"),
    description: () => t("Capital heartland governed directly under sovereign ministers"),
    color: "#8a5a18",
    autonomyFloor: 0,
    autonomyCap: 15,
    sprawlWeight: 0.75,
    taxScale: 1.05,
    craftMod: 0.04,
    ruralMod: 0.02,
    devRateMod: 0.08,
    unrestMod: -6,
    separatismMult: 0.5,
    defenseMod: 1.15
  },
  integrated: {
    id: "integrated",
    label: () => t("Integrated Province"),
    shortLabel: () => t("Integrated"),
    description: () => t("Standard directly administered province under central statutory law"),
    color: "#3f729b",
    autonomyFloor: 0,
    autonomyCap: 70,
    sprawlWeight: 1.0,
    taxScale: 1.0,
    craftMod: 0,
    ruralMod: 0,
    devRateMod: 0,
    unrestMod: 0,
    separatismMult: 1.0,
    defenseMod: 1.0
  },
  free_city: {
    id: "free_city",
    label: () => t("Free City / Urban Charter"),
    shortLabel: () => t("Free City"),
    description: () => t("Self-ruling mercantile metropolis paying reduced tribute in exchange for guild autonomy"),
    color: "#2b7a78",
    autonomyFloor: 35,
    autonomyCap: 85,
    sprawlWeight: 0.7,
    taxScale: 0.88,
    craftMod: 0.14,
    ruralMod: -0.02,
    devRateMod: 0.15,
    unrestMod: -5,
    separatismMult: 0.75,
    defenseMod: 1.05
  },
  frontier_march: {
    id: "frontier_march",
    label: () => t("Frontier March"),
    shortLabel: () => t("March"),
    description: () => t("Fortified borderlord command exempt from some fiscal overhead to repel invaders"),
    color: "#8c3b32",
    autonomyFloor: 20,
    autonomyCap: 75,
    sprawlWeight: 0.75,
    taxScale: 0.85,
    craftMod: -0.02,
    ruralMod: 0.02,
    devRateMod: -0.02,
    unrestMod: -3,
    separatismMult: 0.8,
    defenseMod: 1.35
  },
  autonomous_territory: {
    id: "autonomous_territory",
    label: () => t("Autonomous Territory"),
    shortLabel: () => t("Autonomous"),
    description: () => t("Devolved home-rule region retaining local assemblies, cutting separatism and central sprawl"),
    color: "#6a8a3d",
    autonomyFloor: 50,
    autonomyCap: 100,
    sprawlWeight: 0.55,
    taxScale: 0.78,
    craftMod: 0.02,
    ruralMod: 0.03,
    devRateMod: 0.04,
    unrestMod: -14,
    separatismMult: 0.55,
    defenseMod: 1.0
  }
};

export const PROVINCE_CHARTER_IDS: readonly ProvinceCharterId[] = [
  "free_port",
  "tax_immunity",
  "local_diet",
  "martial_law",
  "development_grant"
];

export const PROVINCE_CHARTER_CATALOG: Record<ProvinceCharterId, ProvinceCharterDef> = {
  free_port: {
    id: "free_port",
    label: () => t("Free Port Charter"),
    shortLabel: () => t("Free Port"),
    description: () => t("+10% Craft output, +10% Dev growth, -6% direct tax retention"),
    autonomyFloorAdd: 6,
    autonomyTargetShift: 6,
    taxMod: -0.06,
    sprawlMult: 0.95,
    craftMod: 0.1,
    ruralMod: 0,
    devRateMod: 0.1,
    expandCostMult: 0.92,
    unrestMod: -2,
    separatismMult: 0.95,
    defenseMod: 0
  },
  tax_immunity: {
    id: "tax_immunity",
    label: () => t("Fiscal Immunity Writ"),
    shortLabel: () => t("Tax Writ"),
    description: () => t("-20% direct tax retention, -7 Unrest, +10% local autonomy target"),
    autonomyFloorAdd: 10,
    autonomyTargetShift: 10,
    taxMod: -0.2,
    sprawlMult: 0.9,
    craftMod: 0.03,
    ruralMod: 0.05,
    devRateMod: 0.05,
    expandCostMult: 1,
    unrestMod: -7,
    separatismMult: 0.8,
    defenseMod: 0
  },
  local_diet: {
    id: "local_diet",
    label: () => t("Provincial Diet"),
    shortLabel: () => t("Local Diet"),
    description: () => t("-18% Admin Sprawl, -8 Unrest, -25% Separatism growth, +12% autonomy target"),
    autonomyFloorAdd: 12,
    autonomyTargetShift: 12,
    taxMod: -0.05,
    sprawlMult: 0.82,
    craftMod: 0,
    ruralMod: 0.02,
    devRateMod: 0.04,
    expandCostMult: 1,
    unrestMod: -8,
    separatismMult: 0.75,
    defenseMod: 0
  },
  martial_law: {
    id: "martial_law",
    label: () => t("Martial Law Garrison"),
    shortLabel: () => t("Martial Law"),
    description: () => t("-20% autonomy target, +25% Defense, -6 Unrest, -12% Craft & Rural output"),
    autonomyFloorAdd: 0,
    autonomyTargetShift: -20,
    taxMod: -0.04,
    sprawlMult: 1.15,
    craftMod: -0.12,
    ruralMod: -0.12,
    devRateMod: -0.15,
    expandCostMult: 1.1,
    unrestMod: -6,
    separatismMult: 0.9,
    defenseMod: 0.25
  },
  development_grant: {
    id: "development_grant",
    label: () => t("Chartered Development Grant"),
    shortLabel: () => t("Dev Grant"),
    description: () => t("+22% Dev growth, -15% Expand cost, -8% tax retention"),
    autonomyFloorAdd: 0,
    autonomyTargetShift: -4,
    taxMod: -0.08,
    sprawlMult: 1,
    craftMod: 0.06,
    ruralMod: 0.04,
    devRateMod: 0.22,
    expandCostMult: 0.85,
    unrestMod: -2,
    separatismMult: 0.9,
    defenseMod: 0
  }
};

export function getProvinceStatusDef(status: ProvinceStatusId | undefined): ProvinceStatusDef {
  return PROVINCE_STATUS_CATALOG[status && PROVINCE_STATUS_CATALOG[status] ? status : "integrated"];
}
