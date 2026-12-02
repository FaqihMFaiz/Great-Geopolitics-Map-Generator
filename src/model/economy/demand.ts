// What people need and how they spend: read by the run, the accounts and the dialogs

import type { DemandCategory, Good, SocialStratumId } from "@/types/economy";
import { t } from "@/utils/i18n";

export const SOCIAL_STRATA_IDS = [
  "peasants",
  "artisans",
  "merchants",
  "elites"
] as const satisfies readonly SocialStratumId[];

export type StratumDemandProfile = {
  id: SocialStratumId;
  label: () => string;
  savingsRate: number;
  wantShares: Record<DemandCategory, number>;
  wantLimits: Record<DemandCategory, number>;
};

export const STRATA_DEMAND_PROFILES: Record<SocialStratumId, StratumDemandProfile> = {
  peasants: {
    id: "peasants",
    label: () => t("Rural Peasantry"),
    savingsRate: 0.22,
    wantShares: { food: 0.42, utilities: 0.33, construction: 0.13, military: 0.06, luxury: 0.06 },
    wantLimits: { food: 1.2, utilities: 1.0, construction: 0.7, military: 0.5, luxury: 1.0 }
  },
  artisans: {
    id: "artisans",
    label: () => t("Urban Artisans"),
    savingsRate: 0.26,
    wantShares: { food: 0.34, utilities: 0.28, construction: 0.18, military: 0.08, luxury: 0.12 },
    wantLimits: { food: 1.1, utilities: 1.1, construction: 1.0, military: 0.8, luxury: 2.0 }
  },
  merchants: {
    id: "merchants",
    label: () => t("Merchants & Burghers"),
    savingsRate: 0.36,
    wantShares: { food: 0.15, utilities: 0.18, construction: 0.24, military: 0.1, luxury: 0.33 },
    wantLimits: { food: 1.0, utilities: 1.2, construction: 1.5, military: 1.0, luxury: 4.5 }
  },
  elites: {
    id: "elites",
    label: () => t("Elites & Officials"),
    savingsRate: 0.44,
    wantShares: { food: 0.08, utilities: 0.12, construction: 0.16, military: 0.16, luxury: 0.48 },
    wantLimits: { food: 1.0, utilities: 1.2, construction: 1.5, military: 1.5, luxury: 6.5 }
  }
};

export const DEMAND_PRIORITY = [
  "food",
  "utilities",
  "construction",
  "military",
  "luxury"
] as const satisfies readonly DemandCategory[];

export const DEMAND_TARGET_FACTORS: Record<DemandCategory, number> = {
  food: 0.2,
  utilities: 0.15,
  construction: 0.1,
  military: 0.08,
  luxury: 0.07
};

export const DEMAND_CATEGORY_ICONS: Record<DemandCategory, string> = {
  food: "🍖",
  utilities: "🛠️",
  construction: "🧱",
  military: "🛡️",
  luxury: "💎"
};

export const WANT_SHARES: Record<DemandCategory, number> = {
  food: 0.25,
  utilities: 0.2,
  construction: 0.15,
  military: 0.1,
  luxury: 0.3
}; // how spare money is split once needs are met

export const WANT_LIMITS: Record<DemandCategory, number> = {
  food: 1,
  utilities: 1,
  construction: 1,
  military: 1,
  luxury: 4
}; // the most a person buys beyond needs, in days of need: richer people eat only so much more

export const WEALTH_WANTS: readonly DemandCategory[] = ["luxury"]; // wants that grow with affluence; staples stay capped, or the first in line buy them out

export const SAVINGS_RATE = 0.32; // share of a day's income households keep
export const VARIETY = 2.8; // spending over a need's goods goes by (price per coverage)^-VARIETY: higher buys only the cheapest
export const NOVELTY = 5.3; // how much more a buyer pays per tenfold of affluence for a good it has had none of yet

/** Spending shares: cheaper coverage gets more, every option gets some */
export function getVarietyShares(costs: number[], variety = VARIETY): number[] {
  const cheapest = Math.min(...costs.filter(cost => cost > 0));
  const weights = costs.map(cost => (cost > 0 ? (cost / cheapest) ** -variety : 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  return weights.map(weight => weight / total);
}

/** A person's daily needs at base prices, each covered the cheapest way */
export function getNeedsCost(goods: Good[]): number {
  return DEMAND_PRIORITY.reduce((sum, category) => {
    const costs = goods.flatMap(good =>
      good.demandCoverage?.[category] ? [good.value / good.demandCoverage[category]!] : []
    );
    return sum + (costs.length ? DEMAND_TARGET_FACTORS[category] * Math.min(...costs) : 0);
  }, 0);
}

export function getDemandTargets(population: number): number[] {
  return DEMAND_PRIORITY.map(category => population * DEMAND_TARGET_FACTORS[category]);
}

export function getClassDemandTargets(
  population: number,
  wantLimits: Record<DemandCategory, number> = WANT_LIMITS
): { targets: number[]; maxLimits: number[] } {
  const targets = DEMAND_PRIORITY.map(category => population * DEMAND_TARGET_FACTORS[category]);
  const maxLimits = DEMAND_PRIORITY.map(category => wantLimits[category] ?? WANT_LIMITS[category]);
  return { targets, maxLimits };
}

/** Computes class-weighted want shares from normalized income weights per stratum */
export function blendStrataWantShares(
  weights: Partial<Record<SocialStratumId, number>>
): Record<DemandCategory, number> {
  const blended: Record<DemandCategory, number> = { food: 0, utilities: 0, construction: 0, military: 0, luxury: 0 };
  let totalWeight = 0;
  for (const id of SOCIAL_STRATA_IDS) {
    const w = Math.max(0, weights[id] || 0);
    if (!w) continue;
    totalWeight += w;
    const profile = STRATA_DEMAND_PROFILES[id].wantShares;
    for (const cat of DEMAND_PRIORITY) blended[cat] += w * profile[cat];
  }
  if (totalWeight <= 0) return { ...STRATA_DEMAND_PROFILES.artisans.wantShares };
  for (const cat of DEMAND_PRIORITY) blended[cat] /= totalWeight;
  return blended;
}
