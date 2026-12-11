import {
  blendStrataWantShares,
  DEMAND_TARGET_FACTORS,
  getNeedsCost,
  SOCIAL_STRATA_IDS,
  STRATA_DEMAND_PROFILES,
  type StratumDemandProfile
} from "@/model/economy/demand";
import { Markets } from "@/model/economy/markets-generator";
import { Taxes } from "@/model/economy/taxes";
import { Pack } from "@/model/graph/pack-generator";
import { getWelfareLawEffects } from "@/model/political/law-modifiers";
import { getStateReligionEffects } from "@/model/society/religion-modifiers";
import type { Good, Market, SocialStratumId, StrataSummary, StratumAccount } from "@/types/economy";
import { minmax, rn } from "@/utils/number-utils";

export { blendStrataWantShares, SOCIAL_STRATA_IDS, STRATA_DEMAND_PROFILES, type StratumDemandProfile };

export type StrataAccountInputs = {
  people: number;
  urbanPeople: number;
  rural: number;
  manufacturing: number;
  trade: number;
  prosperity: number | null;
  burgWealth: number[];
};

/** Population-weighted analytical Gini across buckets of `{ people, wage }` */
export function computeWeightedGini(buckets: { people: number; wage: number }[]): number {
  const valid = buckets.filter(b => b.people > 0 && b.wage >= 0).sort((a, b) => a.wage - b.wage);
  const totalPop = valid.reduce((sum, b) => sum + b.people, 0);
  const totalIncome = valid.reduce((sum, b) => sum + b.people * b.wage, 0);
  if (totalPop <= 0 || totalIncome <= 0 || valid.length < 2) return 0;

  let prevIncShare = 0;
  let giniArea = 0;
  for (const bucket of valid) {
    const popShare = bucket.people / totalPop;
    const incShare = (bucket.people * bucket.wage) / totalIncome;
    const nextIncShare = prevIncShare + incShare;
    giniArea += popShare * (prevIncShare + nextIncShare) * 0.5;
    prevIncShare = nextIncShare;
  }
  return minmax(1 - 2 * giniArea, 0, 1);
}

class SocialStrataModule {
  private indexSources: unknown[] = [];
  private indexData: {
    foodGoods: Good[];
    baseCost: number;
    marketsByState: Map<number, Market[]>;
    marketsByProvince: Map<number, Market[]>;
  } | null = null;

  private ensureIndex() {
    const goodsList = options?.map?.goods ?? [];
    const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
    const mRev = typeof Markets?.revision === "number" ? Markets.revision : 0;
    const sources = [pack?.deals, rev, mRev, goodsList, pack?.markets, pack?.cells?.province, pack?.cells?.market];
    if (this.indexData && sources.every((v, i) => v === this.indexSources[i])) return this.indexData;

    const foodGoods = goodsList.filter(g => (g.demandCoverage?.food || 0) > 0);
    let baseMinCostPerUnit = Infinity;
    for (const good of foodGoods) {
      const cov = good.demandCoverage?.food || 0;
      if (cov > 0 && good.value > 0) baseMinCostPerUnit = Math.min(baseMinCostPerUnit, good.value / cov);
    }
    const baseCost = Number.isFinite(baseMinCostPerUnit)
      ? DEMAND_TARGET_FACTORS.food * baseMinCostPerUnit
      : getNeedsCost(goodsList) * 0.4;

    const marketsByState = new Map<number, Market[]>();
    const marketById = new Map<number, Market>();
    for (const market of pack?.markets ?? []) {
      if (!market?.i) continue;
      marketById.set(market.i, market);
      const sId = Markets.getState(market);
      let arr = marketsByState.get(sId);
      if (!arr) {
        arr = [];
        marketsByState.set(sId, arr);
      }
      arr.push(market);
    }

    const marketsByProvince = new Map<number, Market[]>();
    const cells = pack?.cells;
    if (cells?.i && cells.province && cells.market) {
      const provMarketIds = new Map<number, Set<number>>();
      const addCell = (pid: number, mid: number) => {
        let set = provMarketIds.get(pid);
        if (!set) {
          set = new Set();
          provMarketIds.set(pid, set);
        }
        set.add(mid);
      };
      for (const cid of cells.i) {
        const pid = cells.province[cid];
        const mid = cells.market[cid];
        if (!pid || !mid || !marketById.has(mid)) continue;
        if (cells.pop && (cells.pop[cid] || 0) <= 0) continue;
        addCell(pid, mid);
      }
      for (const cid of cells.i) {
        const pid = cells.province[cid];
        const mid = cells.market[cid];
        if (!pid || !mid || !marketById.has(mid) || provMarketIds.has(pid)) continue;
        addCell(pid, mid);
      }
      for (const [pid, mids] of provMarketIds) {
        marketsByProvince.set(pid, Array.from(mids, mid => marketById.get(mid)!).filter(Boolean));
      }
    }

    this.indexSources = sources;
    this.indexData = { foodGoods, baseCost, marketsByState, marketsByProvince };
    return this.indexData;
  }

  /** Weights of urban strata at one burg based on its craft product vs market center margins */
  getBurgWeights(manufacturing: number, marketMargin: number): Record<SocialStratumId, number> {
    const craft = Math.max(0, manufacturing);
    const margin = Math.max(0, marketMargin);
    return {
      peasants: 0,
      artisans: craft * 0.68,
      merchants: margin * 0.8 + craft * 0.22,
      elites: margin * 0.2 + craft * 0.1
    };
  }

  /** Normalized 0..1 shares of urban strata at a burg */
  getBurgShares(manufacturing: number, marketMargin: number): Record<SocialStratumId, number> {
    const weights = this.getBurgWeights(manufacturing, marketMargin);
    const total = weights.artisans + weights.merchants + weights.elites;
    if (total <= 0) return { peasants: 0, artisans: 0.68, merchants: 0.22, elites: 0.1 };
    return {
      peasants: 0,
      artisans: weights.artisans / total,
      merchants: weights.merchants / total,
      elites: weights.elites / total
    };
  }

  /** Real-world headcount for a stratum (falls back to scaling `stratum.people` when pre-0.2.1 mocks omit `headcount`) */
  getStratumHeadcount(id: SocialStratumId, stratum: StratumAccount): number {
    if (typeof stratum.headcount === "number") return stratum.headcount;
    const popUnits = options?.map?.units?.population;
    const scale = popUnits?.scale ?? 1000;
    const urbanRate = popUnits?.urbanization?.rate ?? 1;
    return Math.round(stratum.people * scale * (id === "artisans" || id === "merchants" ? urbanRate : 1));
  }

  /** Analytical 4-stratum income breakdown, inequality (Gini), liquidity, and staple affordability */
  summarizeState(stateId: number, accounts: StrataAccountInputs): StrataSummary {
    return this.summarizeEntity(stateId, accounts);
  }

  /** Province-level 4-stratum breakdown using province pocketed/poll-tax overrides and local markets */
  summarizeProvince(
    stateId: number,
    accounts: StrataAccountInputs,
    pocketed = 0,
    pollTaxPaid = 0,
    provinceId?: number
  ): StrataSummary {
    return this.summarizeEntity(stateId, accounts, { pocketed, pollTaxPaid, provinceId });
  }

  private summarizeEntity(
    stateId: number,
    accounts: StrataAccountInputs,
    overrides?: { pocketed?: number; pollTaxPaid?: number; provinceId?: number }
  ): StrataSummary {
    const ruralPopRaw = Math.max(0, accounts.people - accounts.urbanPeople);
    const urbanPop = Math.max(0, accounts.urbanPeople);
    const totalPop = ruralPopRaw + urbanPop;

    const eliteRuralShare = ruralPopRaw > 0 ? 0.02 : 0;
    const peasantPeople = ruralPopRaw * (1 - eliteRuralShare);
    const artisanPeople = urbanPop * 0.72;
    const merchantPeople = urbanPop * 0.22;
    const elitePeople = urbanPop * 0.06 + ruralPopRaw * eliteRuralShare;

    const state = pack.states?.[stateId];
    const laws = state?.politics?.laws;
    const landTaxRate = state?.economy?.landTax || 0;
    const landRentLawMod = laws?.labor_land === "serfdom" ? 0.12 : laws?.labor_land === "freeholders" ? -0.04 : 0;
    const landRentRate = stateId ? Math.max(0.02, 0.08 + landTaxRate * 0.5 + landRentLawMod) : 0;
    const landRent = accounts.rural * Math.min(0.45, landRentRate);
    let rawRuralPollTax = 0;
    if (overrides?.pollTaxPaid !== undefined) {
      rawRuralPollTax = totalPop > 0 ? overrides.pollTaxPaid * (ruralPopRaw / totalPop) : 0;
    } else if (stateId) {
      rawRuralPollTax = this.getRuralPollTaxPaid(stateId);
      if (rawRuralPollTax === 0) {
        const totalPaid = Taxes.getPollTax().paid[stateId] || 0;
        rawRuralPollTax = totalPaid > 0 && totalPop > 0 ? totalPaid * (ruralPopRaw / totalPop) : 0;
        if (rawRuralPollTax === 0 && (state?.economy?.pollTax || 0) > 0 && !pack.deals?.length) {
          rawRuralPollTax = ruralPopRaw * state!.economy.pollTax;
        }
      }
    }
    const ruralPollTaxPaid = Math.min(Math.max(0, accounts.rural - landRent), rawRuralPollTax);
    const pocketed = overrides?.pocketed ?? (state?.economy?.pocketed || 0);

    const wageAct = laws?.labor_land === "wage_factory_act";
    const artMfgShare = wageAct ? 0.72 : 0.68;
    const merMfgShare = wageAct ? 0.21 : 0.22;
    const eliMfgShare = wageAct ? 0.07 : 0.1;

    let peasantIncome = Math.max(0, accounts.rural - landRent - ruralPollTaxPaid);
    let artisanIncome = Math.max(0, accounts.manufacturing * artMfgShare);
    const merchantIncome = Math.max(0, accounts.trade * 0.8 + accounts.manufacturing * merMfgShare);
    let eliteIncome = Math.max(0, landRent + pocketed + accounts.trade * 0.2 + accounts.manufacturing * eliMfgShare);

    if (laws?.taxation === "progressive_income" && eliteIncome > 0) {
      const levy = eliteIncome * 0.06;
      eliteIncome -= levy;
      peasantIncome += levy * 0.55;
      artisanIncome += levy * 0.45;
    }

    const wageOf = (inc: number, ppl: number) => (ppl > 0 ? inc / ppl : 0);
    const peasantWage = wageOf(peasantIncome, peasantPeople);
    const artisanWage = wageOf(artisanIncome, artisanPeople);
    const merchantWage = wageOf(merchantIncome, merchantPeople);
    const eliteWage = wageOf(eliteIncome, elitePeople);

    const baseProsperity = accounts.prosperity ?? 0.35;
    const avgWage = totalPop > 0 ? (peasantIncome + artisanIncome + merchantIncome + eliteIncome) / totalPop : 1;
    const livingFor = (wage: number) =>
      avgWage > 0 ? minmax(baseProsperity * (0.45 + 0.55 * Math.min(2.2, wage / avgWage)), 0, 1) : baseProsperity;

    const { marketCost, baseCost, stockedRatio } = this.getStapleCosts(stateId, overrides?.provinceId);
    const inflation = state?.economy?.inflation || 0;
    const realDiv = 1 + inflation * 0.6;
    const ruralRetention = accounts.rural > 0 ? minmax(peasantIncome / accounts.rural, 0.15, 1) : 0.75;
    const subsistenceBase = baseCost + Math.max(0, marketCost - baseCost) * 0.4 * stockedRatio;
    const subsistenceMult = 2.2 * (0.5 + 0.5 * stockedRatio);
    const peasantEffectiveWage = (peasantWage + subsistenceBase * subsistenceMult * ruralRetention) / realDiv;
    const realArtisanWage = artisanWage / realDiv;
    const foodBurdenOf = (wage: number) => (wage > 0 ? rn(marketCost / wage, 2) : marketCost > 0 ? 1 : 0);
    const peasantFoodBurden = foodBurdenOf(peasantEffectiveWage);
    const popUnits = options?.map?.units?.population;
    const scale = popUnits?.scale ?? 1000;
    const urbanRate = popUnits?.urbanization?.rate ?? 1;
    const headcountOf = (ruralPts: number, urbanPts: number) =>
      Math.round(ruralPts * scale + urbanPts * scale * urbanRate);

    const mk = (
      id: SocialStratumId,
      people: number,
      headcount: number,
      income: number,
      wage: number,
      foodBurden = foodBurdenOf(wage)
    ): StratumAccount => ({
      id,
      people: rn(people, 2),
      headcount,
      income: rn(income, 2),
      wage: rn(wage, 3),
      living: rn(livingFor(wage), 3),
      foodBurden
    });

    const strata: Record<SocialStratumId, StratumAccount> = {
      peasants: mk(
        "peasants",
        peasantPeople,
        headcountOf(peasantPeople, 0),
        peasantIncome,
        peasantWage,
        peasantFoodBurden
      ),
      artisans: mk(
        "artisans",
        artisanPeople,
        headcountOf(0, artisanPeople),
        artisanIncome,
        artisanWage,
        foodBurdenOf(realArtisanWage)
      ),
      merchants: mk("merchants", merchantPeople, headcountOf(0, merchantPeople), merchantIncome, merchantWage),
      elites: mk(
        "elites",
        elitePeople,
        headcountOf(ruralPopRaw * eliteRuralShare, urbanPop * 0.06),
        eliteIncome,
        eliteWage
      )
    };

    const classGini = computeWeightedGini([
      { people: peasantPeople, wage: peasantWage },
      { people: artisanPeople, wage: artisanWage },
      { people: merchantPeople, wage: merchantWage },
      { people: elitePeople, wage: eliteWage }
    ]);
    const spatialGini = computeWeightedGini(accounts.burgWealth.map(w => ({ people: 1, wage: w })));
    const gini = rn(accounts.burgWealth.length > 1 ? classGini * 0.7 + spatialGini * 0.3 : classGini, 3);

    const floorWage =
      peasantPeople + artisanPeople > 0 ? (peasantIncome + artisanIncome) / (peasantPeople + artisanPeople) : avgWage;
    const eliteToPeasantRatio = floorWage > 0 ? rn(eliteWage / floorWage, 2) : 1;

    // 1.0 when food takes <= 25% of real wage (cash + retained rural subsistence), 0.0 at >= 100%
    const affordOf = (burden: number) => minmax(1 - (burden - 0.25) / 0.75, 0, 1);
    const ruralAfford = affordOf(peasantFoodBurden);
    const urbanAfford = artisanPeople > 0 ? affordOf(foodBurdenOf(realArtisanWage)) : ruralAfford;
    let stapleAffordability = 1;
    if (peasantPeople > 0 && artisanPeople > 0) {
      const urbanWeight = minmax(artisanPeople / (peasantPeople + artisanPeople), 0.15, 0.75);
      stapleAffordability = rn(ruralAfford * (1 - urbanWeight) + urbanAfford * urbanWeight, 3);
    } else if (peasantPeople > 0) {
      stapleAffordability = rn(ruralAfford, 3);
    } else if (artisanPeople > 0) {
      stapleAffordability = rn(urbanAfford, 3);
    }
    const welfareEffects = getWelfareLawEffects(state);
    const relStapleBonus = getStateReligionEffects(state).stapleFloorBonus;
    const totalFloor = welfareEffects.affordabilityFloor + relStapleBonus;
    if (totalFloor > 0) {
      const floor = Math.min(0.95, totalFloor * (state?.economy?.fiscalCrisis ? 0.5 : 1));
      stapleAffordability = rn(Math.max(stapleAffordability, floor), 3);
    }
    const bankingLiquidity = rn(accounts.trade * 0.6 + merchantIncome * 0.35, 2);

    return {
      gini,
      eliteToPeasantRatio,
      stapleAffordability,
      bankingLiquidity,
      strata
    };
  }

  private getRuralPollTaxPaid(stateId: number): number {
    let paid = 0;
    for (const market of pack.markets ?? []) {
      for (const [id, , pays] of market?.rural?.pollTax ?? []) {
        if (id === stateId) paid += pays || 0;
      }
    }
    return paid;
  }

  /** Market-door and base daily food cost per population point across province or state markets */
  private getStapleCosts(
    stateId: number,
    provinceId?: number
  ): { marketCost: number; baseCost: number; stockedRatio: number } {
    const idx = this.ensureIndex();
    const { foodGoods, baseCost, marketsByState, marketsByProvince } = idx;
    if (!foodGoods.length) return { marketCost: 0, baseCost: 0, stockedRatio: 1 };

    const salesTaxRate = stateId ? pack.states?.[stateId]?.economy?.salesTax || 0 : 0;
    const provMarkets = provinceId ? marketsByProvince.get(provinceId) : undefined;
    const scopedMarkets = provMarkets?.length ? provMarkets : (marketsByState.get(stateId) ?? []);
    let marketCostSum = 0;
    let marketCount = 0;
    let stockedCount = 0;
    for (const market of scopedMarkets) {
      const priceMult = (1 + Markets.getMarginRate(market)) * (1 + salesTaxRate);
      let cheapestStocked = Infinity;
      let cheapestListed = Infinity;
      for (const good of foodGoods) {
        const cov = good.demandCoverage?.food || 0;
        const row = market.goods?.[good.i];
        if (!row || cov <= 0 || row.price <= 0) continue;
        const doorPerCov = (row.price * priceMult) / cov;
        if (row.stock > 0.01) cheapestStocked = Math.min(cheapestStocked, doorPerCov);
        else cheapestListed = Math.min(cheapestListed, doorPerCov);
      }
      const hasStock = Number.isFinite(cheapestStocked);
      const chosen = hasStock ? cheapestStocked : cheapestListed;
      if (Number.isFinite(chosen)) {
        marketCostSum += chosen;
        marketCount++;
        if (hasStock) stockedCount++;
      }
    }

    const marketCost =
      marketCount > 0 ? DEMAND_TARGET_FACTORS.food * (marketCostSum / marketCount) : baseCost * (1 + salesTaxRate);
    const stockedRatio = marketCount > 0 ? stockedCount / marketCount : 1;
    return { marketCost, baseCost, stockedRatio };
  }
}

export const SocialStrata = new SocialStrataModule();
