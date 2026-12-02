import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import type { DemandCategory } from "@/types/economy";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type DependencyTier = "autarkic" | "balanced" | "exposed" | "dependent";

export type CriticalImport = {
  goodId: number;
  name: string;
  category: DemandCategory;
  importedValue: number;
  importShare: number;
  topSupplierId: number;
  topSupplierName: string;
  supplierShare: number;
};

export type PartnerLeverage = {
  partnerId: number;
  name: string;
  color: string;
  exports: number;
  imports: number;
  volume: number;
  tradeShare: number;
  importShare: number;
  leverageScore: number;
  criticalGoods: string[];
  debtHeld?: number;
  debtLeverage?: number;
};

export type StateTradeDependency = {
  stateId: number;
  index: number;
  tier: DependencyTier;
  tierLabel: string;
  openness: number;
  importDependence: number;
  exportDependence: number;
  concentration: number;
  totalTrade: number;
  gdp: number;
  topLeveragePartner: PartnerLeverage | null;
  partners: PartnerLeverage[];
  criticalImports: CriticalImport[];
};

const CRITICAL_PRIORITY: { category: DemandCategory; weight: number }[] = [
  { category: "food", weight: 1.5 },
  { category: "military", weight: 1.5 },
  { category: "construction", weight: 1.0 },
  { category: "utilities", weight: 1.0 }
];

type BilateralImports = Map<number, Map<number, number>>; // partnerId -> goodId -> importedValue

class TradeDependencyModule {
  private source: unknown[] = [];
  private stateCache = new Map<number, StateTradeDependency | null>();
  private importsByState = new Map<number, BilateralImports>();

  ofState(stateId: number): StateTradeDependency | null {
    this.ensureIndex();
    if (this.stateCache.has(stateId)) return this.stateCache.get(stateId) ?? null;

    const state = pack.states?.[stateId];
    const accounts = Accounts.ofState(stateId);
    if (!stateId || !state || state.removed || !accounts) {
      this.stateCache.set(stateId, null);
      return null;
    }

    const gdp = Math.max(0, accounts.product);
    const trade = Accounts.getTrade(stateId);
    const totalTrade = trade.exports + trade.imports;
    const openness = gdp > 0 ? totalTrade / gdp : totalTrade > 0 ? 1 : 0;
    const importDependence = gdp > 0 ? trade.imports / gdp : trade.imports > 0 ? 1 : 0;
    const exportDependence = gdp > 0 ? trade.exports / gdp : trade.exports > 0 ? 1 : 0;

    let concentration = 0;
    if (totalTrade > 0) {
      for (const row of trade.partners.values()) {
        const share = (row.exports + row.imports) / totalTrade;
        concentration += share * share;
      }
    }

    const bilateral = this.importsByState.get(stateId) ?? new Map();
    const localOutput = Accounts.getOutput(stateId);
    const totalGoodImports = new Map<number, number>();
    const topSupplierByGood = new Map<number, { partnerId: number; value: number }>();

    for (const [partnerId, byGood] of bilateral) {
      for (const [goodId, val] of byGood) {
        totalGoodImports.set(goodId, (totalGoodImports.get(goodId) || 0) + val);
        const prev = topSupplierByGood.get(goodId);
        if (!prev || val > prev.value) topSupplierByGood.set(goodId, { partnerId, value: val });
      }
    }

    const criticalImports: CriticalImport[] = [];
    let critWeightedSum = 0;
    let critWeightTotal = 0;

    for (const [goodId, importedValue] of totalGoodImports) {
      const good = Goods.get(goodId);
      const crit = good?.demandCoverage
        ? CRITICAL_PRIORITY.find(c => (good.demandCoverage?.[c.category] || 0) > 0)
        : undefined;
      if (!good || !crit) continue;

      const local = localOutput[goodId] || 0;
      const importShare = minmax(importedValue / Math.max(0.01, importedValue + local), 0, 1);
      critWeightedSum += importShare * crit.weight;
      critWeightTotal += crit.weight;
      if (importShare < 0.25) continue;

      const top = topSupplierByGood.get(goodId);
      const topPartner = top ? pack.states?.[top.partnerId] : undefined;
      const supplierShare = top && importedValue > 0 ? minmax(top.value / importedValue, 0, 1) : 0;

      criticalImports.push({
        goodId,
        name: good.name,
        category: crit.category,
        importedValue: rn(importedValue, 2),
        importShare: rn(importShare, 3),
        topSupplierId: top?.partnerId ?? 0,
        topSupplierName: topPartner?.name || t("Neutrals"),
        supplierShare: rn(supplierShare, 3)
      });
    }
    criticalImports.sort((a, b) => b.importShare * b.importedValue - a.importShare * a.importedValue);

    const criticalGoodIds = new Set(criticalImports.map(c => c.goodId));
    const partners: PartnerLeverage[] = [];
    const totalImports = trade.imports;

    for (const [partnerId, row] of trade.partners) {
      const volume = row.exports + row.imports;
      if (volume <= 0) continue;
      const partnerState = pack.states?.[partnerId];
      const tradeShare = totalTrade > 0 ? volume / totalTrade : 0;
      const importShare = totalImports > 0 ? row.imports / totalImports : 0;

      const byGood = bilateral.get(partnerId);
      const criticalGoods: string[] = [];
      let critPartnerShare = 0;
      if (byGood) {
        for (const [goodId, val] of byGood) {
          if (!criticalGoodIds.has(goodId)) continue;
          const totalGood = totalGoodImports.get(goodId) || 1;
          const share = val / totalGood;
          if (share >= 0.2 || topSupplierByGood.get(goodId)?.partnerId === partnerId) {
            criticalGoods.push(Goods.get(goodId)?.name ?? `#${goodId}`);
            critPartnerShare = Math.max(critPartnerShare, share);
          }
        }
      }

      const rawScore = importShare * 45 + tradeShare * 25 + critPartnerShare * 30;
      const gdpScale = minmax((row.imports + row.exports * 0.5) / Math.max(1, gdp * 0.35), 0, 1);
      const leverageScore = Math.round(minmax(rawScore * gdpScale, 0, 100));

      partners.push({
        partnerId,
        name: partnerState?.name || t("Neutrals"),
        color: partnerState?.color || "#ccc",
        exports: rn(row.exports, 2),
        imports: rn(row.imports, 2),
        volume: rn(volume, 2),
        tradeShare: rn(tradeShare, 3),
        importShare: rn(importShare, 3),
        leverageScore,
        criticalGoods
      });
    }
    // Add Banking Hub sovereign debt leverage when owed to a foreign creditor state
    const debt = state.economy?.debt || 0;
    const lenderId = state.economy?.lenderStateId || 0;
    const lenderState = lenderId ? pack.states?.[lenderId] : undefined;
    const debtToGdp = debt > 0 ? debt / Math.max(gdp * 12, 10) : 0;
    const debtLeverage =
      debt > 0 && lenderId && lenderId !== stateId && lenderState && !lenderState.removed
        ? Math.round(minmax(debtToGdp * 35, 0, 45))
        : 0;
    if (debtLeverage > 0 && lenderState) {
      const existing = partners.find(p => p.partnerId === lenderId);
      if (existing) {
        existing.debtHeld = rn(debt, 2);
        existing.debtLeverage = debtLeverage;
        existing.leverageScore = Math.min(100, existing.leverageScore + debtLeverage);
      } else {
        partners.push({
          partnerId: lenderId,
          name: lenderState.name || t("Neutrals"),
          color: lenderState.color || "#ccc",
          exports: 0,
          imports: 0,
          volume: 0,
          tradeShare: 0,
          importShare: 0,
          leverageScore: debtLeverage,
          criticalGoods: [],
          debtHeld: rn(debt, 2),
          debtLeverage
        });
      }
    }
    partners.sort((a, b) => b.leverageScore - a.leverageScore || b.volume - a.volume);

    const exposureScore = minmax((trade.imports * 1.2 + trade.exports * 0.6) / Math.max(1, gdp), 0, 1);
    const concWeight = minmax(openness / 0.25, 0, 1);
    const critScore = critWeightTotal > 0 ? minmax(critWeightedSum / critWeightTotal, 0, 1) : 0;
    const debtExposureBoost = debtLeverage > 0 ? Math.round(minmax(debtToGdp * 12, 0, 18)) : 0;
    const index = Math.round(
      minmax(
        (exposureScore * 0.4 + concentration * concWeight * 0.35 + critScore * 0.25) * 100 + debtExposureBoost,
        0,
        100
      )
    );
    const tier = this.getTier(index);

    const result: StateTradeDependency = {
      stateId,
      index,
      tier,
      tierLabel: this.getTierLabel(tier),
      openness: rn(openness, 3),
      importDependence: rn(importDependence, 3),
      exportDependence: rn(exportDependence, 3),
      concentration: rn(concentration, 3),
      totalTrade: rn(totalTrade, 2),
      gdp: rn(gdp, 2),
      topLeveragePartner: partners[0] ?? null,
      partners,
      criticalImports
    };
    this.stateCache.set(stateId, result);
    return result;
  }

  getWorldRankings(): StateTradeDependency[] {
    const list: StateTradeDependency[] = [];
    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed) continue;
      const dep = this.ofState(state.i);
      if (dep) list.push(dep);
    }
    return list.sort((a, b) => b.index - a.index || b.totalTrade - a.totalTrade);
  }

  private getTier(index: number): DependencyTier {
    if (index <= 20) return "autarkic";
    if (index <= 45) return "balanced";
    if (index <= 70) return "exposed";
    return "dependent";
  }

  private getTierLabel(tier: DependencyTier): string {
    if (tier === "autarkic") return t("Autarkic");
    if (tier === "balanced") return t("Balanced");
    if (tier === "exposed") return t("Exposed");
    return t("Dependent");
  }

  private ensureIndex(): void {
    const stamp = [pack.deals, Pack.revision, TradeDiplomacy.revision, Markets.revision];
    if (stamp.every((v, i) => v === this.source[i])) return;
    this.source = stamp;
    this.stateCache.clear();
    this.importsByState.clear();

    for (const deal of pack.deals ?? []) {
      const [burgId, marketId, goodId, kind, units] = deal;
      if (kind === DEAL_KINDS.kept || !units) continue;
      const burgState = pack.burgs?.[burgId]?.state || 0;
      const marketState = Markets.getState(Markets.get(marketId));
      if (burgState === marketState) continue;

      const importerState = kind === DEAL_KINDS.sale ? marketState : burgState;
      const exporterState = kind === DEAL_KINDS.sale ? burgState : marketState;
      if (!importerState) continue;

      const value = Deals.getGoodsValue(deal);
      if (!Number.isFinite(value) || value <= 0) continue;

      let partners = this.importsByState.get(importerState);
      if (!partners) {
        partners = new Map();
        this.importsByState.set(importerState, partners);
      }
      let byGood = partners.get(exporterState);
      if (!byGood) {
        byGood = new Map();
        partners.set(exporterState, byGood);
      }
      byGood.set(goodId, (byGood.get(goodId) || 0) + value);
    }
  }
}

export const TradeDependency = new TradeDependencyModule();
