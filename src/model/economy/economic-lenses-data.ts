import { Accounts } from "@/model/economy/accounts";
import { type Chokepoint, Chokepoints } from "@/model/economy/chokepoints";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { ANNUAL_GDP_DAYS } from "@/model/economy/simulation";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type GdpGranularity = "province" | "state";
export type StressCategory = "all" | "food" | "utilities" | "military";
export type StressTier = "calm" | "tight" | "amber" | "crimson";

export type RegionGdpEntry = {
  key: number;
  name: string;
  stateId: number;
  stateName: string;
  gdp: number;
  wealth: number;
  people: number;
  normalized: number;
};

export type GdpPerCapitaLensData = {
  granularity: GdpGranularity;
  regions: Map<number, RegionGdpEntry>;
  minWealth: number;
  medianWealth: number;
  maxWealth: number;
  cellKey: (cellId: number) => number;
};

export type TradeFlowArc = {
  fromMarketId: number;
  toMarketId: number;
  fromName: string;
  toName: string;
  fromStateId: number;
  toStateId: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  value: number;
  topGoodId: number;
  topGoodName: string;
  topGoodColor: string;
  topGoods: { goodId: number; name: string; color: string; value: number }[];
  isBidirectional: boolean;
};

export type TradeFlowLegendItem = {
  goodId: number;
  name: string;
  color: string;
  value: number;
};

export type TradeFlowLensData = {
  flows: TradeFlowArc[];
  maxValue: number;
  totalValue: number;
  chokepoints: Chokepoint[];
  topGoodLegend: TradeFlowLegendItem[];
};

export type SphereRegionEntry = {
  key: number;
  name: string;
  ownerStateId: number;
  ownerStateName: string;
  dominantStateId: number;
  dominantStateName: string;
  dominantColor: string;
  mode: "sphere" | "core" | "autarkic";
  tradeShare: number;
  dependencyIndex: number;
  strength: number;
};

export type TradeSpherePower = {
  stateId: number;
  name: string;
  color: string;
  clientCount: number;
  totalSphereGdp: number;
};

export type TradeSphereLensData = {
  regions: Map<number, SphereRegionEntry>;
  spheres: TradeSpherePower[];
  cellKey: (cellId: number) => number;
};

export type MarketStressGood = {
  goodId: number;
  name: string;
  priceRatio: number;
  deficit: boolean;
};

export type MarketStressEntry = {
  marketId: number;
  name: string;
  stateId: number;
  stateName: string;
  x: number;
  y: number;
  stress: number;
  tier: StressTier;
  categoryScores: Record<Exclude<StressCategory, "all">, number>;
  shockLabels: string[];
  topStressedGoods: MarketStressGood[];
};

export type PriceStressLensData = {
  category: StressCategory;
  markets: Map<number, MarketStressEntry>;
  stressedCenters: MarketStressEntry[];
  cellKey: (cellId: number) => number;
};

function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * minmax(p, 0, 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/** Province/state wealth-per-capita choropleth data, log-scaled across [p5..p95] */
export function computeGdpPerCapitaLens(granularity: GdpGranularity = "province"): GdpPerCapitaLensData {
  const regions = new Map<number, RegionGdpEntry>();
  const states = pack.states ?? [];
  const provinces = pack.provinces ?? [];
  const cells = pack.cells;

  const fallbackStates = new Set<number>();
  if (granularity === "province" && cells?.h) {
    for (let c = 0; c < cells.i.length; c++) {
      if ((cells.h[c] ?? 0) < 20) continue;
      const sId = cells.state?.[c] || 0;
      const pId = cells.province?.[c] || 0;
      if (sId > 0 && pId === 0) fallbackStates.add(sId);
    }
  }

  if (granularity === "province") {
    for (const prov of provinces) {
      if (!prov?.i || prov.removed) continue;
      const acc = Accounts.ofProvince(prov.i);
      const gdp = Math.max(0, acc?.product ?? 0);
      const people = Math.max(0, acc?.people ?? (prov.rural || 0) + (prov.urban || 0));
      const wealth = people > 0 ? gdp / people : 0;
      const stateName = states[prov.state]?.name || t("Neutrals");
      regions.set(prov.i, {
        key: prov.i,
        name: prov.fullName || prov.name,
        stateId: prov.state || 0,
        stateName,
        gdp: rn(gdp, 2),
        wealth: rn(wealth, 3),
        people: rn(people, 2),
        normalized: 0
      });
    }
    for (const sId of fallbackStates) {
      const state = states[sId];
      if (!state || state.removed) continue;
      const acc = Accounts.ofState(sId);
      const gdp = Math.max(0, acc?.product ?? 0);
      const people = Math.max(0, acc?.people ?? (state.rural || 0) + (state.urban || 0));
      const wealth = people > 0 ? gdp / people : 0;
      regions.set(-sId, {
        key: -sId,
        name: state.fullName || state.name,
        stateId: sId,
        stateName: state.name,
        gdp: rn(gdp, 2),
        wealth: rn(wealth, 3),
        people: rn(people, 2),
        normalized: 0
      });
    }
  } else {
    for (const state of states) {
      if (!state?.i || state.removed) continue;
      const acc = Accounts.ofState(state.i);
      const gdp = Math.max(0, acc?.product ?? 0);
      const people = Math.max(0, acc?.people ?? (state.rural || 0) + (state.urban || 0));
      const wealth = people > 0 ? gdp / people : 0;
      regions.set(state.i, {
        key: state.i,
        name: state.fullName || state.name,
        stateId: state.i,
        stateName: state.name,
        gdp: rn(gdp, 2),
        wealth: rn(wealth, 3),
        people: rn(people, 2),
        normalized: 0
      });
    }
  }

  const positiveWealth = [...regions.values()]
    .filter(r => r.people > 0 && r.wealth > 0)
    .map(r => r.wealth)
    .sort((a, b) => a - b);

  const minWealth = positiveWealth[0] ?? 0;
  const maxWealth = positiveWealth[positiveWealth.length - 1] ?? 0;
  const medianWealth = quantile(positiveWealth, 0.5);

  const loBound = positiveWealth.length >= 6 ? quantile(positiveWealth, 0.05) : minWealth;
  const hiBound = positiveWealth.length >= 6 ? quantile(positiveWealth, 0.95) : maxWealth;
  const logLo = Math.log1p(Math.max(0, loBound));
  const logHi = Math.log1p(Math.max(0, hiBound));
  const span = logHi - logLo;

  for (const entry of regions.values()) {
    if (entry.wealth <= 0) entry.normalized = 0;
    else if (span <= 1e-6) entry.normalized = 0.55;
    else entry.normalized = rn(minmax((Math.log1p(entry.wealth) - logLo) / span, 0, 1), 3);
  }

  const cellKey = (cellId: number): number => {
    if ((cells?.h?.[cellId] ?? 0) < 20) return 0;
    const sId = cells?.state?.[cellId] || 0;
    if (!sId || states[sId]?.removed) return 0;
    if (granularity === "state") return regions.has(sId) ? sId : 0;
    const pId = cells?.province?.[cellId] || 0;
    if (pId > 0 && regions.has(pId)) return pId;
    return regions.has(-sId) ? -sId : 0;
  };

  return {
    granularity,
    regions,
    minWealth: rn(minWealth, 2),
    medianWealth: rn(medianWealth, 2),
    maxWealth: rn(maxWealth, 2),
    cellKey
  };
}

/** Directional inter-market trade flows aggregated from pack.deals */
export function computeTradeFlowLens(maxFlows = 55): TradeFlowLensData {
  const pairMap = new Map<string, { from: number; to: number; total: number; goods: Map<number, number> }>();

  for (const deal of pack.deals ?? []) {
    const [burgId, marketId, goodId, kind, units] = deal;
    if (kind === DEAL_KINDS.kept || !units || units <= 0) continue;
    const burg = pack.burgs?.[burgId];
    if (!burg || burg.removed) continue;
    const burgMarket = pack.cells?.market?.[burg.cell] || 0;
    if (!burgMarket || !marketId || burgMarket === marketId) continue;

    const from = kind === DEAL_KINDS.sale ? burgMarket : marketId;
    const to = kind === DEAL_KINDS.sale ? marketId : burgMarket;
    const value = Deals.getGoodsValue(deal);
    if (!Number.isFinite(value) || value <= 0) continue;

    const key = `${from}->${to}`;
    let entry = pairMap.get(key);
    if (!entry) {
      entry = { from, to, total: 0, goods: new Map() };
      pairMap.set(key, entry);
    }
    entry.total += value;
    entry.goods.set(goodId, (entry.goods.get(goodId) || 0) + value);
  }

  const sorted = [...pairMap.values()].filter(e => e.total > 0).sort((a, b) => b.total - a.total);
  const topVal = sorted[0]?.total ?? 0;
  const minThreshold = topVal * 0.012;
  const kept = sorted.filter(e => e.total >= minThreshold).slice(0, Math.max(1, maxFlows));
  const keptPairs = new Set(kept.map(e => `${e.from}->${e.to}`));

  const legendTotals = new Map<number, TradeFlowLegendItem>();
  const flows: TradeFlowArc[] = [];
  let totalValue = 0;

  for (const entry of kept) {
    const fromMarket = Markets.get(entry.from);
    const toMarket = Markets.get(entry.to);
    const fromBurg = fromMarket ? pack.burgs?.[fromMarket.centerBurgId] : undefined;
    const toBurg = toMarket ? pack.burgs?.[toMarket.centerBurgId] : undefined;
    if (!fromMarket || !toMarket || !fromBurg || !toBurg) continue;

    const rankedGoods = [...entry.goods.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([goodId, val]) => {
        const good = Goods.get(goodId);
        return {
          goodId,
          name: good?.name ?? `#${goodId}`,
          color: good?.color || "#c97a2b",
          value: rn(val, 2)
        };
      });
    const topGood = rankedGoods[0];
    if (!topGood) continue;

    totalValue += entry.total;
    const prevLegend = legendTotals.get(topGood.goodId);
    legendTotals.set(topGood.goodId, {
      goodId: topGood.goodId,
      name: topGood.name,
      color: topGood.color,
      value: rn((prevLegend?.value || 0) + entry.total, 2)
    });

    flows.push({
      fromMarketId: entry.from,
      toMarketId: entry.to,
      fromName: Markets.getName(fromMarket),
      toName: Markets.getName(toMarket),
      fromStateId: fromBurg.state || 0,
      toStateId: toBurg.state || 0,
      x1: fromBurg.x,
      y1: fromBurg.y,
      x2: toBurg.x,
      y2: toBurg.y,
      value: rn(entry.total, 2),
      topGoodId: topGood.goodId,
      topGoodName: topGood.name,
      topGoodColor: topGood.color,
      topGoods: rankedGoods,
      isBidirectional: keptPairs.has(`${entry.to}->${entry.from}`)
    });
  }

  const topGoodLegend = [...legendTotals.values()].sort((a, b) => b.value - a.value).slice(0, 6);
  const chokepoints = Chokepoints.getAll(15);

  return {
    flows,
    maxValue: rn(flows[0]?.value ?? 0, 2),
    totalValue: rn(totalValue, 2),
    chokepoints,
    topGoodLegend
  };
}

/** Shades foreign provinces/states by which Great Power dominates their external trade */
export function computeTradeSphereLens(): TradeSphereLensData {
  const states = pack.states ?? [];
  const provinces = pack.provinces ?? [];
  const cells = pack.cells;

  const stateGdp = new Map<number, number>();
  for (const s of states) {
    if (s?.i && !s.removed) stateGdp.set(s.i, Accounts.ofState(s.i)?.product ?? 0);
  }

  const regions = new Map<number, SphereRegionEntry>();
  const dominatedForeignCounts = new Map<number, number>();

  const classifyRegion = (
    key: number,
    name: string,
    ownerStateId: number,
    partnerVolumeByState: Map<number, number>
  ) => {
    const ownerState = states[ownerStateId];
    if (!ownerStateId || !ownerState || ownerState.removed) return;

    let totalForeign = 0;
    let bestPartner = 0;
    let bestVol = 0;
    for (const [partnerStateId, vol] of partnerVolumeByState) {
      if (!partnerStateId || partnerStateId === ownerStateId || states[partnerStateId]?.removed) continue;
      totalForeign += vol;
      if (vol > bestVol) {
        bestVol = vol;
        bestPartner = partnerStateId;
      }
    }

    const stateDep = TradeDependency.ofState(ownerStateId);
    let share = totalForeign > 0 ? bestVol / totalForeign : 0;
    if (!bestPartner && stateDep?.topLeveragePartner) {
      bestPartner = stateDep.topLeveragePartner.partnerId;
      share = stateDep.topLeveragePartner.tradeShare;
    }

    const partnerState = bestPartner ? states[bestPartner] : undefined;
    const depIndex = stateDep?.index ?? 0;
    const ownerGdp = stateGdp.get(ownerStateId) ?? 0;
    const partnerGdp = bestPartner ? (stateGdp.get(bestPartner) ?? 0) : 0;

    // Check if a foreign Banking Hub holds substantial sovereign debt over this state
    const debt = ownerState.economy?.debt || 0;
    const lenderId = ownerState.economy?.lenderStateId || 0;
    const lenderState = lenderId && lenderId !== ownerStateId ? states[lenderId] : undefined;
    const debtToGdp = debt > 0 ? debt / Math.max(ownerGdp * ANNUAL_GDP_DAYS, 10) : 0;
    const lenderStrong = Boolean(lenderState && !lenderState.removed && debtToGdp >= 0.45);

    // A region falls into a Great Power sphere when a larger/high-leverage trade partner or foreign creditor dominates
    const leverage =
      stateDep?.topLeveragePartner?.partnerId === bestPartner ? stateDep.topLeveragePartner.leverageScore : 0;
    let chosenDominant = 0;
    let chosenState = partnerState;
    let isInSphere = Boolean(
      bestPartner &&
        partnerState &&
        !partnerState.removed &&
        share >= 0.15 &&
        ((partnerGdp >= ownerGdp * 0.85 && share >= 0.25) ||
          (leverage >= 25 && partnerGdp >= ownerGdp * 0.45) ||
          (depIndex >= 35 && share >= 0.35 && partnerGdp >= ownerGdp * 0.5))
    );
    if (isInSphere) chosenDominant = bestPartner;

    if (lenderStrong && lenderState) {
      const debtStrength = minmax(debtToGdp * 0.45, 0.25, 0.9);
      if (!isInSphere || debtStrength > share) {
        isInSphere = true;
        chosenDominant = lenderId;
        chosenState = lenderState;
        share = Math.max(share, rn(debtStrength, 3));
      }
    }

    if (isInSphere && chosenDominant && chosenState) {
      dominatedForeignCounts.set(chosenDominant, (dominatedForeignCounts.get(chosenDominant) || 0) + 1);
      const strength = rn(minmax(share * 0.65 + (depIndex / 100) * 0.35, 0.25, 1), 3);
      regions.set(key, {
        key,
        name,
        ownerStateId,
        ownerStateName: ownerState.name,
        dominantStateId: chosenDominant,
        dominantStateName: chosenState.fullName || chosenState.name,
        dominantColor: chosenState.color || "#888",
        mode: "sphere",
        tradeShare: rn(share, 3),
        dependencyIndex: depIndex,
        strength
      });
    } else {
      regions.set(key, {
        key,
        name,
        ownerStateId,
        ownerStateName: ownerState.name,
        dominantStateId: 0,
        dominantStateName: ownerState.fullName || ownerState.name,
        dominantColor: "#b8bec6",
        mode: "autarkic",
        tradeShare: rn(share, 3),
        dependencyIndex: depIndex,
        strength: 0.28
      });
    }
  };

  for (const prov of provinces) {
    if (!prov?.i || prov.removed || !prov.state || states[prov.state]?.removed) continue;
    const partnerMap = new Map<number, number>();
    const pTrade = Accounts.getProvinceTrade(prov.i);
    if (pTrade) {
      for (const [partnerProvId, row] of pTrade.partners) {
        const partnerStateId = partnerProvId > 0 ? provinces[partnerProvId]?.state || 0 : 0;
        const vol = row.exports + row.imports;
        if (partnerStateId > 0 && partnerStateId !== prov.state && vol > 0) {
          partnerMap.set(partnerStateId, (partnerMap.get(partnerStateId) || 0) + vol);
        }
      }
    }
    classifyRegion(prov.i, prov.fullName || prov.name, prov.state, partnerMap);
  }

  // Fallback for province-less state territories
  const fallbackStates = new Set<number>();
  if (cells?.h) {
    for (let c = 0; c < cells.i.length; c++) {
      if ((cells.h[c] ?? 0) < 20) continue;
      const sId = cells.state?.[c] || 0;
      const pId = cells.province?.[c] || 0;
      if (sId > 0 && pId === 0 && !states[sId]?.removed) fallbackStates.add(sId);
    }
  }
  for (const sId of fallbackStates) {
    const partnerMap = new Map<number, number>();
    const sTrade = Accounts.getTrade(sId);
    for (const [partnerId, row] of sTrade.partners) {
      if (partnerId > 0 && partnerId !== sId) partnerMap.set(partnerId, row.exports + row.imports);
    }
    classifyRegion(-sId, states[sId].fullName || states[sId].name, sId, partnerMap);
  }

  // Upgrade home provinces of Great Powers (states that dominate >= 1 foreign region) to "core"
  const spheresMap = new Map<number, { clientStateIds: Set<number>; gdpSum: number }>();
  for (const entry of regions.values()) {
    if (entry.mode === "sphere" && entry.dominantStateId > 0) {
      let bucket = spheresMap.get(entry.dominantStateId);
      if (!bucket) {
        bucket = { clientStateIds: new Set(), gdpSum: stateGdp.get(entry.dominantStateId) || 0 };
        spheresMap.set(entry.dominantStateId, bucket);
      }
      if (!bucket.clientStateIds.has(entry.ownerStateId)) {
        bucket.clientStateIds.add(entry.ownerStateId);
        bucket.gdpSum += stateGdp.get(entry.ownerStateId) || 0;
      }
    }
  }

  for (const entry of regions.values()) {
    if (entry.mode === "autarkic" && dominatedForeignCounts.get(entry.ownerStateId)) {
      const owner = states[entry.ownerStateId];
      entry.mode = "core";
      entry.dominantStateId = entry.ownerStateId;
      entry.dominantStateName = owner.fullName || owner.name;
      entry.dominantColor = owner.color || "#888";
      entry.strength = 0.85;
    }
  }

  const spheres: TradeSpherePower[] = [...spheresMap.entries()]
    .map(([stateId, bucket]) => {
      const s = states[stateId];
      return {
        stateId,
        name: s?.fullName || s?.name || `#${stateId}`,
        color: s?.color || "#888",
        clientCount: bucket.clientStateIds.size,
        totalSphereGdp: rn(bucket.gdpSum, 1)
      };
    })
    .sort((a, b) => b.clientCount - a.clientCount || b.totalSphereGdp - a.totalSphereGdp);

  const cellKey = (cellId: number): number => {
    if ((cells?.h?.[cellId] ?? 0) < 20) return 0;
    const sId = cells?.state?.[cellId] || 0;
    if (!sId || states[sId]?.removed) return 0;
    const pId = cells?.province?.[cellId] || 0;
    if (pId > 0 && regions.has(pId)) return pId;
    return regions.has(-sId) ? -sId : 0;
  };

  return { regions, spheres, cellKey };
}

function classifyStressTier(stress: number): StressTier {
  if (stress >= 0.68) return "crimson";
  if (stress >= 0.42) return "amber";
  if (stress >= 0.2) return "tight";
  return "calm";
}

/** Market-level food, utilities/fuel, and military supply deficits and price spikes */
export function computePriceStressLens(category: StressCategory = "all"): PriceStressLensData {
  const goods = options?.map?.goods ?? [];
  const activeShocks = EconomicShocks.getActive();
  const cells = pack.cells;

  // Map market biomes once so regional biome shocks link accurately to affected markets
  const marketBiomes = new Map<number, Set<number>>();
  if (cells?.market) {
    for (let c = 0; c < cells.i.length; c++) {
      const mId = cells.market[c];
      if (!mId) continue;
      let set = marketBiomes.get(mId);
      if (!set) {
        set = new Set();
        marketBiomes.set(mId, set);
      }
      if (cells.biome?.[c] !== undefined) set.add(cells.biome[c]);
    }
  }

  const catGoods: Record<Exclude<StressCategory, "all">, typeof goods> = {
    food: goods.filter(g => (g.demandCoverage?.food ?? 0) > 0),
    utilities: goods.filter(g => (g.demandCoverage?.utilities ?? 0) > 0),
    military: goods.filter(g => (g.demandCoverage?.military ?? 0) > 0)
  };
  const selectedCats: Exclude<StressCategory, "all">[] =
    category === "all" ? ["food", "utilities", "military"] : [category];

  const marketsMap = new Map<number, MarketStressEntry>();

  for (const market of pack.markets ?? []) {
    if (!market?.i) continue;
    const center = pack.burgs?.[market.centerBurgId];
    if (!center || center.removed) continue;
    const stateId = center.state || 0;
    const state = pack.states?.[stateId];
    const stateName = stateId && state ? state.fullName || state.name : t("Neutrals");
    const acc = stateId ? Accounts.ofState(stateId) : null;
    const affordability = acc?.strata?.stapleAffordability ?? 1;
    const biomes = marketBiomes.get(market.i);

    const matchingShocks = activeShocks.filter(s => {
      if (s.marketId && s.marketId === market.i) return true;
      if (s.stateId && s.stateId === stateId) return true;
      if (s.burgId && s.burgId === market.centerBurgId) return true;
      if (s.biomeId !== undefined && !s.stateId && biomes?.has(s.biomeId)) return true;
      return !s.stateId && !s.marketId && !s.burgId && s.biomeId === undefined && !s.waterFeatureId;
    });

    const stateInfl = state?.economy?.inflation || 0;
    const priceDeflator = 1 + stateInfl * 0.5;
    const catScores: Record<Exclude<StressCategory, "all">, number> = { food: 0, utilities: 0, military: 0 };
    const goodCandidates: MarketStressGood[] = [];

    for (const cat of ["food", "utilities", "military"] as const) {
      const list = catGoods[cat];
      if (!list.length) continue;

      let stockedCount = 0;
      let depletedCount = 0;
      let priceRatioSum = 0;
      let peakPriceRatio = 1;

      for (const good of list) {
        const mg = market.goods?.[good.i];
        if (!mg) continue;
        const basePrice = Math.max(0.1, good.value || 1);
        const rawRatio = mg.price > 0 ? mg.price / basePrice : 1;
        const ratio = rawRatio / priceDeflator;
        peakPriceRatio = Math.max(peakPriceRatio, ratio);
        priceRatioSum += ratio;
        const isDeficit = mg.stock <= 0.05;
        if (isDeficit) depletedCount++;
        else stockedCount++;

        if (selectedCats.includes(cat) && (ratio > 1.08 || isDeficit)) {
          goodCandidates.push({
            goodId: good.i,
            name: good.name,
            priceRatio: rn(rawRatio, 2),
            deficit: isDeficit
          });
        }
      }

      const tracked = stockedCount + depletedCount;
      const avgRatio = tracked > 0 ? priceRatioSum / tracked : 1;
      const stockDeficitShare = tracked > 0 ? depletedCount / tracked : stockedCount === 0 ? 0.65 : 0;
      const priceHeat = Math.max(0, (avgRatio - 1) * 0.75 + Math.max(0, peakPriceRatio - 1.2) * 0.25);
      let score = priceHeat * 0.55 + stockDeficitShare * 0.5 + minmax(stateInfl * 0.35, 0, 0.18);
      if (cat === "food") {
        score += Math.max(0, 0.85 - affordability) * 0.6;
        for (const s of matchingShocks) if (s.type === "harvestBlight") score += 0.28 * s.severity;
      }
      if (cat === "military") {
        for (const s of matchingShocks) if (s.type === "plagueStrike") score += 0.22 * s.severity;
      }
      for (const s of matchingShocks) if (s.type === "maritimePiracy") score += 0.14 * s.severity;
      catScores[cat] = rn(minmax(score, 0, 1), 3);
    }

    const activeScores = selectedCats.map(c => catScores[c]);
    const avgScore = activeScores.reduce((sum, v) => sum + v, 0) / Math.max(1, activeScores.length);
    const maxScore = Math.max(...activeScores);
    const stress = rn(minmax(category === "all" ? maxScore * 0.65 + avgScore * 0.35 : maxScore, 0, 1), 3);

    const uniqueGoods = new Map<number, MarketStressGood>();
    for (const g of goodCandidates) {
      const prev = uniqueGoods.get(g.goodId);
      if (!prev || g.priceRatio > prev.priceRatio || (g.deficit && !prev.deficit)) uniqueGoods.set(g.goodId, g);
    }
    const topStressedGoods = [...uniqueGoods.values()]
      .sort((a, b) => Number(b.deficit) - Number(a.deficit) || b.priceRatio - a.priceRatio)
      .slice(0, 3);

    marketsMap.set(market.i, {
      marketId: market.i,
      name: Markets.getName(market),
      stateId,
      stateName,
      x: center.x,
      y: center.y,
      stress,
      tier: classifyStressTier(stress),
      categoryScores: catScores,
      shockLabels: matchingShocks.map(s => s.label),
      topStressedGoods
    });
  }

  const stressedCenters = [...marketsMap.values()].filter(m => m.stress >= 0.42).sort((a, b) => b.stress - a.stress);

  const cellKey = (cellId: number): number => {
    if ((cells?.h?.[cellId] ?? 0) < 20) return 0;
    const mId = cells?.market?.[cellId] || 0;
    return mId && marketsMap.has(mId) ? mId : 0;
  };

  return { category, markets: marketsMap, stressedCenters, cellKey };
}
