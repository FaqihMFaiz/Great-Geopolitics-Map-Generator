import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export const ECONOMIC_DOCTRINE_IDS = ["agrarian", "mercantilist", "freeTrade", "guild", "dirigiste"] as const;
export type EconomicDoctrineId = (typeof ECONOMIC_DOCTRINE_IDS)[number];

export const SUBSIDY_SECTORS = ["rural", "craft", "trade"] as const;
export type SubsidySector = (typeof SUBSIDY_SECTORS)[number];
export type StateSubsidies = Record<SubsidySector, number>;

export const MAX_SUBSIDY_SHARE = 50;
export const MAX_LAND_TAX = 0.5;
export const MAX_EXPORT_DUTY = 0.5;

export type DoctrineModifiers = {
  ruralOutputMult: number;
  craftOutputMult: number;
  specializationMult: number;
  importCarriageMult: number;
  marketFeeMult: number;
  subsidyEfficacy: number;
};

export type EconomicDoctrine = DoctrineModifiers & {
  id: EconomicDoctrineId;
  name: () => string;
  summary: () => string;
  defaultLandTax: number;
  defaultExportDuty: number;
  defaultSubsidies: StateSubsidies;
};

export const noSubsidies = (): StateSubsidies => ({ rural: 0, craft: 0, trade: 0 });

export const NEUTRAL_DOCTRINE_MODIFIERS: Readonly<DoctrineModifiers> = Object.freeze({
  ruralOutputMult: 1,
  craftOutputMult: 1,
  specializationMult: 1,
  importCarriageMult: 1,
  marketFeeMult: 1,
  subsidyEfficacy: 1
});

export const ECONOMIC_DOCTRINES: Record<EconomicDoctrineId, EconomicDoctrine> = {
  agrarian: {
    id: "agrarian",
    name: () => t("Agrarian"),
    summary: () => t("Favors rural estates and primary extraction; lower urban craft throughput"),
    ruralOutputMult: 1.15,
    craftOutputMult: 0.92,
    specializationMult: 0.9,
    importCarriageMult: 1.05,
    marketFeeMult: 1.1,
    subsidyEfficacy: 1.0,
    defaultLandTax: 0.08,
    defaultExportDuty: 0.02,
    defaultSubsidies: { rural: 5, craft: 0, trade: 0 }
  },
  mercantilist: {
    id: "mercantilist",
    name: () => t("Mercantilist"),
    summary: () => t("Boosts domestic workshops and export duties; resists foreign imports"),
    ruralOutputMult: 1.0,
    craftOutputMult: 1.12,
    specializationMult: 1.05,
    importCarriageMult: 1.15,
    marketFeeMult: 1.0,
    subsidyEfficacy: 1.1,
    defaultLandTax: 0.04,
    defaultExportDuty: 0.06,
    defaultSubsidies: { rural: 0, craft: 6, trade: 2 }
  },
  freeTrade: {
    id: "freeTrade",
    name: () => t("Free Trade"),
    summary: () => t("Slashes foreign carriage and market barriers to grow trade hubs"),
    ruralOutputMult: 0.98,
    craftOutputMult: 1.03,
    specializationMult: 1.0,
    importCarriageMult: 0.75,
    marketFeeMult: 0.75,
    subsidyEfficacy: 0.9,
    defaultLandTax: 0.03,
    defaultExportDuty: 0.0,
    defaultSubsidies: { rural: 0, craft: 0, trade: 6 }
  },
  guild: {
    id: "guild",
    name: () => t("Guild"),
    summary: () => t("Deepens urban craft specialization; tighter control over market centers"),
    ruralOutputMult: 0.96,
    craftOutputMult: 1.08,
    specializationMult: 1.25,
    importCarriageMult: 1.05,
    marketFeeMult: 1.15,
    subsidyEfficacy: 1.0,
    defaultLandTax: 0.04,
    defaultExportDuty: 0.03,
    defaultSubsidies: { rural: 0, craft: 8, trade: 0 }
  },
  dirigiste: {
    id: "dirigiste",
    name: () => t("Dirigiste"),
    summary: () => t("State-directed economy that strongly amplifies sector subsidies"),
    ruralOutputMult: 1.04,
    craftOutputMult: 1.06,
    specializationMult: 1.05,
    importCarriageMult: 1.05,
    marketFeeMult: 1.1,
    subsidyEfficacy: 1.5,
    defaultLandTax: 0.06,
    defaultExportDuty: 0.05,
    defaultSubsidies: { rural: 5, craft: 5, trade: 3 }
  }
};

export function isEconomicDoctrine(value: unknown): value is EconomicDoctrineId {
  return typeof value === "string" && (ECONOMIC_DOCTRINE_IDS as readonly string[]).includes(value);
}

/** Returns neutral 1.0 multipliers when `doctrine` is unset so legacy saves and minimal fixtures keep baseline math */
export function getDoctrineModifiers(state?: {
  removed?: boolean;
  economy?: { doctrine?: EconomicDoctrineId };
}): DoctrineModifiers {
  const id = state?.economy?.doctrine;
  if (!state || state.removed || !id || !isEconomicDoctrine(id)) return NEUTRAL_DOCTRINE_MODIFIERS;
  return ECONOMIC_DOCTRINES[id];
}

export function getSubsidyBoost(
  state:
    | { removed?: boolean; economy?: { doctrine?: EconomicDoctrineId; subsidies?: Partial<StateSubsidies> } }
    | undefined,
  sector: SubsidySector
): number {
  const pct = minmax(state?.economy?.subsidies?.[sector] || 0, 0, MAX_SUBSIDY_SHARE);
  if (!pct || !state || state.removed) return 1;
  const { subsidyEfficacy } = getDoctrineModifiers(state);
  return 1 + (pct / 100) * 0.6 * subsidyEfficacy;
}

export function getTotalSubsidyShare(subsidies?: Partial<StateSubsidies>): number {
  if (!subsidies) return 0;
  let total = 0;
  for (const sector of SUBSIDY_SECTORS) total += subsidies[sector] || 0;
  return total;
}

export function pickDefaultDoctrine(state: {
  form?: string;
  formName?: string;
  type?: string;
  urban?: number;
  rural?: number;
  area?: number;
}): EconomicDoctrineId {
  const pop = (state.urban || 0) + (state.rural || 0);
  const urbanShare = pop > 0 ? (state.urban || 0) / pop : 0;

  if (state.form === "Anarchy") return "agrarian";
  if (state.type === "Naval") return "freeTrade";
  if (state.form === "Republic") return urbanShare >= 0.15 ? "freeTrade" : "guild";
  if (state.form === "Union") return state.type === "River" || state.type === "Lake" ? "freeTrade" : "mercantilist";
  if (state.form === "Theocracy") return urbanShare >= 0.12 ? "dirigiste" : "agrarian";
  if (state.formName === "Empire") return "dirigiste";
  if ((state.area || 0) > 100 && urbanShare >= 0.1) return "mercantilist";
  return "agrarian";
}

export function formatDoctrineEffects(doctrineId: EconomicDoctrineId): string {
  const d = ECONOMIC_DOCTRINES[doctrineId];
  const signed = (label: string, mult: number) => {
    const pct = rn((mult - 1) * 100, 1);
    if (!pct) return "";
    return `${label} ${pct > 0 ? "+" : ""}${pct}%`;
  };
  return [
    signed(t("Rural"), d.ruralOutputMult),
    signed(t("Craft"), d.craftOutputMult),
    signed(t("Specialization"), d.specializationMult),
    signed(t("Import Carriage"), d.importCarriageMult),
    signed(t("Market Fee"), d.marketFeeMult),
    signed(t("Subsidy Efficacy"), d.subsidyEfficacy)
  ]
    .filter(Boolean)
    .join(" · ");
}
