import { Controllers } from "@/controllers";
import { Accounts } from "@/model/economy/accounts";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import {
  computePriceStressLens,
  computeTradeSphereLens,
  type MarketStressEntry
} from "@/model/economy/economic-lenses-data";
import { ECONOMIC_SHOCK_TYPES, EconomicShocks, SHOCK_CATALOG } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { ANNUAL_GDP_DAYS, EconomySimulation, type SimulationStepResult } from "@/model/economy/simulation";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { Politics } from "@/model/political/politics";
import { formatPrice } from "@/model/units";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { getFileName } from "@/services/io/file-name";
import { downloadReportPdf, type PdfReportBlock, type PdfReportDocument } from "@/services/io/pdf";
import type { BankingHubRank, EconomicShock, EconomicShockLogEntry, EconomicShockType } from "@/types/economy";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { runSimulationWithProgress } from "@/ui/sim-progress";
import { tip } from "@/ui/tooltips";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type LedgerTab = "states" | "burgs" | "markets" | "spheres" | "shocks" | "trends";
export type SortDir = "asc" | "desc";

export type LedgerStateRow = {
  stateId: number;
  name: string;
  color: string;
  population: number;
  gdp: number;
  gdpPerCapita: number;
  tradeBalance: number;
  exports: number;
  imports: number;
  industrialSharePct: number;
  reserve: number;
  debt: number;
  debtToGdpPct: number;
  interestRatePct: number;
  mintingPct: number;
  creditor: string;
  status: string;
  netReserve: number;
  inflationPct: number;
  prosperityPct: number;
  fiscalCrisis: boolean;
};

export type LedgerBurgRow = {
  burgId: number;
  name: string;
  stateId: number;
  stateName: string;
  color: string;
  population: number;
  gdp: number;
  gdpPerCapita: number;
  prosperityPct: number;
  treasury: number;
  workingCapital: number;
  topGood: string;
};

export type LedgerMarketRow = {
  marketId: number;
  name: string;
  stateId: number;
  stateName: string;
  color: string;
  volume: number;
  exports: number;
  imports: number;
  tradeBalance: number;
  margin: number;
  liquidity: number;
  stressPct: number;
  tierLabel: string;
};

export type LedgerSphereRow = {
  stateId: number;
  name: string;
  color: string;
  role: string;
  dominantPower: string;
  dominantColor: string;
  dependencyIndex: number;
  opennessPct: number;
  topPartner: string;
  leverageScore: number;
  foreignDebtHeld: number;
};

export type LedgerTrendRow = {
  cycle: number;
  worldGdp: number;
  totalDebt: number;
  avgInflationPct: number;
  avgProsperityPct: number;
};

export type EconomicLedgerData = {
  cycle: number;
  months: number;
  autoShocks: boolean;
  allowSecessions: boolean;
  worldGdp: number;
  avgGdpPerCapita: number;
  worldIndustrialSharePct: number;
  totalReserve: number;
  totalDebt: number;
  avgInflationPct: number;
  bankingHubs: BankingHubRank[];
  states: LedgerStateRow[];
  burgs: LedgerBurgRow[];
  markets: LedgerMarketRow[];
  spheres: LedgerSphereRow[];
  shocks: EconomicShock[];
  shockLog: EconomicShockLogEntry[];
  trends: LedgerTrendRow[];
};

const dialogId = "economicLedger";

const STYLE = /* css */ `
  #${dialogId} { display: flex; flex-direction: column; gap: 0.45em; width: 100%; max-width: 100%; min-width: 0; overflow: hidden !important; box-sizing: border-box; padding: 0.55em 0.75em; }
  #${dialogId} * { box-sizing: border-box; }
  #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
  #${dialogId} .el-bar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding: 0.4em 0.55em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .el-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.32em; min-width: 0; }
  #${dialogId} .el-kpis { flex: 0 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.35em; }
  #${dialogId} .el-kpi { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.32em 0.5em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .el-kpi-label { font-size: 0.78em; opacity: 0.78; }
  #${dialogId} .el-kpi-val { font-size: 1.02em; font-weight: 700; font-variant-numeric: tabular-nums; }
  #${dialogId} .el-tabs { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.35em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; }
  #${dialogId} .el-tab-list { display: flex; flex-wrap: wrap; gap: 0.25em; }
  #${dialogId} .el-tab { padding: 0.3em 0.65em; border-radius: 5px 5px 0 0; cursor: pointer; font-weight: 600; font-size: 0.88em; }
  #${dialogId} .el-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
  #${dialogId} .el-toggle { display: inline-flex; align-items: center; gap: 0.28em; font-size: 0.86em; padding: 0.14em 0.48em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; background: var(--ui-input-bg, rgba(255,255,255,0.7)); }
  #${dialogId} .el-body { flex: 1 1 auto; min-height: 0; max-height: min(58vh, calc(100vh - 235px)); overflow: auto; scrollbar-width: thin; display: flex; flex-direction: column; gap: 0.5em; }
  #${dialogId} .el-body::-webkit-scrollbar, #${dialogId} .el-table-wrap::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  #${dialogId} .el-body::-webkit-scrollbar-thumb, #${dialogId} .el-table-wrap::-webkit-scrollbar-thumb { background: #aaa; border-radius: 6px; }
  #${dialogId} .el-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.48em 0.58em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .el-panel-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding-bottom: 0.35em; }
  #${dialogId} .el-hubs { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.3em; }
  #${dialogId} .el-badge { display: inline-flex; align-items: center; gap: 0.24em; padding: 0.1em 0.44em; border-radius: 4px; font-size: 0.82em; background: var(--ui-surface-subtle, #eaeaea); line-height: 1.3; }
  #${dialogId} .el-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .el-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .el-table-wrap { width: 100%; overflow: auto; scrollbar-width: thin; }
  #${dialogId} .el-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.85em; }
  #${dialogId} .el-table thead th { position: sticky; top: 0; z-index: 1; background: var(--ui-table-head, #eef1f5); color: var(--ui-text, inherit); white-space: nowrap; padding: 0.32em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); text-align: left; cursor: pointer; user-select: none; }
  #${dialogId} .el-table thead th:hover { filter: brightness(0.95); }
  #${dialogId} .el-table tbody td { padding: 0.26em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); vertical-align: middle; }
  #${dialogId} .el-table tbody tr:nth-child(even) { background: var(--ui-table-zebra, rgba(15,23,42,0.022)); }
  #${dialogId} .el-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.1)); }
  #${dialogId} .el-table th.right, #${dialogId} .el-table td.right { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #${dialogId} .el-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.28em; vertical-align: middle; flex-shrink: 0; }
  #${dialogId} .el-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline dotted; text-align: left; }
  #${dialogId} .el-mint-btn { padding: 0.08em 0.35em; font-size: 0.92em; }
  #${dialogId} .el-search { min-width: 11em; max-width: 16em; }
  #${dialogId} .el-sparks { display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: 0.5em; }
  #${dialogId} .el-spark-card { border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; padding: 0.45em 0.55em; }
  #${dialogId} .el-spark-head { display: flex; justify-content: space-between; font-size: 0.86em; margin-bottom: 0.25em; }
  #${dialogId} svg.el-spark { width: 100%; height: 38px; display: block; }
  #${dialogId} .el-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.48em; }
  #${dialogId} .el-field { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.86em; }
  #${dialogId} .el-field select { max-width: 15em; }
  #${dialogId} .el-muted { opacity: 0.72; font-style: italic; }
`;

function csvEscape(cell: string | number): string {
  const s = String(cell ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function tierLabelOf(entry?: MarketStressEntry): string {
  if (!entry) return t("Stable");
  if (entry.tier === "crimson") return t("Crisis");
  if (entry.tier === "amber") return t("Amber");
  if (entry.tier === "tight") return t("Tight");
  return t("Stable");
}

function buildSparklineSvg(values: number[], stroke: string): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * 136 + 2 : 70;
      const y = 30 - ((v - min) / span) * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<svg class="el-spark" viewBox="0 0 140 34" preserveAspectRatio="none"><polyline fill="none" stroke="${escapeHtml(stroke)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
}

/** Builds world, state, burg, market, sphere, banking hub, shock, and multi-cycle trend datasets */
export function buildEconomicLedgerData(): EconomicLedgerData {
  const { cycle, months } = EconomySimulation.getClock();
  const autoShocks = EconomySimulation.isAutoShocks?.() ?? true;
  const stressData = computePriceStressLens("all");
  const sphereData = computeTradeSphereLens();
  const bankingHubs = EconomySimulation.getBankingHubs?.() ?? [];
  const statesList: LedgerStateRow[] = [];

  for (const state of pack.states ?? []) {
    if (!state?.i || state.removed) continue;
    const acc = Accounts.ofState(state.i);
    const trade = Accounts.getTrade(state.i);
    const gdp = Math.max(0, acc?.product ?? 0);
    const annualGdp = Math.max(gdp * ANNUAL_GDP_DAYS, 10);
    const pop = Math.max(0, acc?.people ?? (state.rural || 0) + (state.urban || 0));
    const industrialSharePct = gdp > 0 ? rn(((acc?.manufacturing ?? 0) / gdp) * 100, 1) : 0;
    const reserve = rn(state.economy?.treasuryReserve ?? 0, 2);
    const debt = rn(state.economy?.debt ?? 0, 2);
    const debtToGdpPct = rn((debt / annualGdp) * 100, 1);
    const rate =
      state.economy?.interestRate ?? EconomySimulation.computeBorrowingRate?.(state.i, debt / annualGdp) ?? 0.08;
    const mintingPct = Math.round((state.economy?.mintingRate || 0) * 100);
    const creditor =
      debt > 0
        ? state.economy?.lenderStateId
          ? pack.states?.[state.economy.lenderStateId]?.name || t("Foreign Hub")
          : t("Domestic Guilds")
        : "—";
    const fiscalCrisis = Boolean(state.economy?.fiscalCrisis);
    const polCrisis = state.politics?.activeCrisis;
    const status = fiscalCrisis
      ? t("Crisis")
      : polCrisis
        ? t("Political Crisis")
        : debt > 0
          ? t("Indebted")
          : t("Solvent");

    statesList.push({
      stateId: state.i,
      name: state.fullName || state.name,
      color: state.color || "#ccc",
      population: rn(pop, 2),
      gdp: rn(gdp, 2),
      gdpPerCapita: pop > 0 ? rn(gdp / pop, 3) : 0,
      tradeBalance: rn(trade.exports - trade.imports, 2),
      exports: rn(trade.exports, 2),
      imports: rn(trade.imports, 2),
      industrialSharePct,
      reserve,
      debt,
      debtToGdpPct,
      interestRatePct: rn(rate * 100, 1),
      mintingPct,
      creditor,
      status,
      netReserve: rn(reserve - debt, 2),
      inflationPct: rn((state.economy?.inflation ?? 0) * 100, 1),
      prosperityPct: rn((acc?.prosperity ?? 0) * 100, 1),
      fiscalCrisis
    });
  }
  statesList.sort((a, b) => b.gdp - a.gdp || b.gdpPerCapita - a.gdpPerCapita);

  const burgsList: LedgerBurgRow[] = [];
  for (const burg of pack.burgs ?? []) {
    if (!burg?.i || burg.removed) continue;
    const state = pack.states?.[burg.state || 0];
    const pop = Math.max(0, burg.population || 0);
    const gdp = Math.max(0, burg.product || 0);
    const pros = Prosperity.getBurg(burg.i)?.prosperity ?? 0;

    let topGood = "—";
    let bestVal = 0;
    for (const [goodId, units] of burg.production ?? []) {
      const g = Goods.get(goodId);
      const val = units * (g?.value || 0);
      if (g && val > bestVal) {
        bestVal = val;
        topGood = g.name;
      }
    }

    burgsList.push({
      burgId: burg.i,
      name: burg.name || `#${burg.i}`,
      stateId: burg.state || 0,
      stateName: state?.i ? state.name : t("Neutrals"),
      color: state?.color || "#ccc",
      population: rn(pop, 2),
      gdp: rn(gdp, 2),
      gdpPerCapita: pop > 0 ? rn(gdp / pop, 3) : 0,
      prosperityPct: rn(pros * 100, 1),
      treasury: rn(burg.treasury || 0, 2),
      workingCapital: rn(burg.workingCapital || 0, 2),
      topGood
    });
  }
  burgsList.sort((a, b) => b.gdp - a.gdp || b.population - a.population);

  const marketStats = new Map<number, { volume: number; exports: number; imports: number; margin: number }>();
  for (const market of pack.markets ?? []) {
    if (!market?.i) continue;
    marketStats.set(market.i, {
      volume: market.rural?.earned || 0,
      exports: 0,
      imports: 0,
      margin: market.rural?.margin || 0
    });
  }
  for (const deal of pack.deals ?? []) {
    const [burgId, marketId, , kind] = deal;
    if (kind === DEAL_KINDS.kept) continue;
    const stats = marketStats.get(marketId);
    if (!stats) continue;
    const val = Deals.getGoodsValue(deal);
    const margin = Deals.getMargin(deal);
    stats.volume += val;
    stats.margin += margin;
    const burgMarket = pack.cells?.market?.[pack.burgs?.[burgId]?.cell ?? -1] || 0;
    if (burgMarket && burgMarket !== marketId) {
      if (kind === DEAL_KINDS.sale) stats.imports += val;
      else stats.exports += val;
    }
  }

  const marketsList: LedgerMarketRow[] = [];
  for (const market of pack.markets ?? []) {
    if (!market?.i) continue;
    const center = pack.burgs?.[market.centerBurgId];
    if (!center || center.removed) continue;
    const sId = center.state || 0;
    const state = pack.states?.[sId];
    const stats = marketStats.get(market.i) ?? { volume: 0, exports: 0, imports: 0, margin: 0 };
    const stress = stressData.markets.get(market.i);
    marketsList.push({
      marketId: market.i,
      name: Markets.getName(market),
      stateId: sId,
      stateName: sId && state ? state.name : t("Neutrals"),
      color: state?.color || market.color || "#ccc",
      volume: rn(stats.volume, 2),
      exports: rn(stats.exports, 2),
      imports: rn(stats.imports, 2),
      tradeBalance: rn(stats.exports - stats.imports, 2),
      margin: rn(stats.margin, 2),
      liquidity: rn(market.liquidity || 0, 2),
      stressPct: Math.round((stress?.stress ?? 0) * 100),
      tierLabel: tierLabelOf(stress)
    });
  }
  marketsList.sort((a, b) => b.volume - a.volume || b.margin - a.margin);

  // Aggregate state-level spheres & trade/debt dependency
  const powerIds = new Set(sphereData.spheres.map(sp => sp.stateId));
  const spheresList: LedgerSphereRow[] = [];
  for (const stRow of statesList) {
    const dep = TradeDependency.ofState?.(stRow.stateId) ?? null;
    const lenderId = pack.states?.[stRow.stateId]?.economy?.lenderStateId || 0;
    const regionEntry = [...sphereData.regions.values()].find(r => r.ownerStateId === stRow.stateId);
    const topPartner = dep?.topLeveragePartner;
    const isCore = powerIds.has(stRow.stateId) && regionEntry?.mode !== "sphere";
    const dominantId = regionEntry?.mode === "sphere" ? regionEntry.dominantStateId : isCore ? stRow.stateId : 0;
    const domState = dominantId ? pack.states?.[dominantId] : undefined;
    const role = isCore ? t("Great Power") : dominantId ? t("Sphere Client") : t("Autarkic");

    spheresList.push({
      stateId: stRow.stateId,
      name: stRow.name,
      color: stRow.color,
      role,
      dominantPower: domState ? domState.name : "—",
      dominantColor: domState?.color || "#b8bec6",
      dependencyIndex: dep?.index ?? 0,
      opennessPct: rn((dep?.openness ?? 0) * 100, 1),
      topPartner: topPartner?.name || "—",
      leverageScore: topPartner?.leverageScore ?? 0,
      foreignDebtHeld: lenderId > 0 && lenderId !== stRow.stateId ? stRow.debt : 0
    });
  }
  spheresList.sort((a, b) => b.dependencyIndex - a.dependencyIndex || b.leverageScore - a.leverageScore);

  // Aggregate multi-cycle trends across all state histories
  const byCycle = new Map<number, { gdp: number; debt: number; inflSum: number; prosSum: number; count: number }>();
  for (const state of pack.states ?? []) {
    if (!state?.i || state.removed) continue;
    for (const snap of state.economy?.history ?? []) {
      const row = byCycle.get(snap.cycle) ?? { gdp: 0, debt: 0, inflSum: 0, prosSum: 0, count: 0 };
      row.gdp += snap.gdp;
      row.debt += snap.debt;
      row.inflSum += snap.inflation * 100;
      row.prosSum += snap.prosperity;
      row.count++;
      byCycle.set(snap.cycle, row);
    }
  }
  const trends: LedgerTrendRow[] = [...byCycle.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([c, r]) => ({
      cycle: c,
      worldGdp: rn(r.gdp, 2),
      totalDebt: rn(r.debt, 2),
      avgInflationPct: r.count ? rn(r.inflSum / r.count, 1) : 0,
      avgProsperityPct: r.count ? rn(r.prosSum / r.count, 1) : 0
    }));

  const worldAcc = Accounts.getWorld();
  const worldGdp = rn(worldAcc?.product ?? statesList.reduce((sum, s) => sum + s.gdp, 0), 2);
  const worldPop = worldAcc?.people ?? statesList.reduce((sum, s) => sum + s.population, 0);
  const worldMfg = worldAcc?.manufacturing ?? 0;
  const totalReserve = rn(
    statesList.reduce((sum, s) => sum + s.reserve, 0),
    2
  );
  const totalDebt = rn(
    statesList.reduce((sum, s) => sum + s.debt, 0),
    2
  );
  const avgInflationPct = statesList.length
    ? rn(statesList.reduce((sum, s) => sum + s.inflationPct, 0) / statesList.length, 1)
    : 0;

  return {
    cycle,
    months,
    autoShocks,
    allowSecessions: Politics.isAllowSecessions?.() ?? true,
    worldGdp,
    avgGdpPerCapita: worldPop > 0 ? rn(worldGdp / worldPop, 3) : 0,
    worldIndustrialSharePct: worldGdp > 0 ? rn((worldMfg / worldGdp) * 100, 1) : 0,
    totalReserve,
    totalDebt,
    avgInflationPct,
    bankingHubs,
    states: statesList,
    burgs: burgsList,
    markets: marketsList,
    spheres: spheresList,
    shocks: EconomicShocks.getActive?.() ?? [],
    shockLog: EconomicShocks.getLog?.() ?? [],
    trends
  };
}

export function sortRows<T>(rows: T[], key: keyof T, dir: SortDir): T[] {
  const factor = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = a[key];
    const vb = b[key];
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
    return String(va ?? "").localeCompare(String(vb ?? "")) * factor;
  });
}

export function formatLedgerCsv(
  tab: LedgerTab,
  data: EconomicLedgerData,
  rows?: LedgerStateRow[] | LedgerBurgRow[] | LedgerMarketRow[] | LedgerSphereRow[]
): string {
  if (tab === "states") {
    const list = (rows as LedgerStateRow[] | undefined) ?? data.states;
    const header = [
      "Rank",
      "State",
      "Population",
      "GDP",
      "GDP/Capita",
      "Exports",
      "Imports",
      "Trade Balance",
      "Industrial Share %",
      "Reserve",
      "Debt",
      "Rate %",
      "Minting %",
      "Creditor",
      "Status",
      "Net Reserve",
      "Inflation %",
      "Prosperity %"
    ];
    const lines = list.map((s, idx) =>
      [
        idx + 1,
        s.name,
        s.population,
        s.gdp,
        s.gdpPerCapita,
        s.exports,
        s.imports,
        s.tradeBalance,
        s.industrialSharePct,
        s.reserve,
        s.debt,
        s.interestRatePct,
        s.mintingPct,
        s.creditor,
        s.status,
        s.netReserve,
        s.inflationPct,
        s.prosperityPct
      ]
        .map(csvEscape)
        .join(",")
    );
    return [header.join(","), ...lines].join("\r\n");
  }
  if (tab === "burgs") {
    const list = (rows as LedgerBurgRow[] | undefined) ?? data.burgs.slice(0, 20);
    const header = [
      "Rank",
      "Burg",
      "State",
      "Population",
      "GDP",
      "GDP/Capita",
      "Prosperity %",
      "Treasury",
      "Working Capital",
      "Top Good"
    ];
    const lines = list.map((b, idx) =>
      [
        idx + 1,
        b.name,
        b.stateName,
        b.population,
        b.gdp,
        b.gdpPerCapita,
        b.prosperityPct,
        b.treasury,
        b.workingCapital,
        b.topGood
      ]
        .map(csvEscape)
        .join(",")
    );
    return [header.join(","), ...lines].join("\r\n");
  }
  if (tab === "markets") {
    const list = (rows as LedgerMarketRow[] | undefined) ?? data.markets.slice(0, 20);
    const header = [
      "Rank",
      "Market",
      "State",
      "Volume",
      "Exports",
      "Imports",
      "Trade Balance",
      "Margin",
      "Liquidity",
      "Price Stress %",
      "Status"
    ];
    const lines = list.map((m, idx) =>
      [
        idx + 1,
        m.name,
        m.stateName,
        m.volume,
        m.exports,
        m.imports,
        m.tradeBalance,
        m.margin,
        m.liquidity,
        m.stressPct,
        m.tierLabel
      ]
        .map(csvEscape)
        .join(",")
    );
    return [header.join(","), ...lines].join("\r\n");
  }
  if (tab === "spheres") {
    const list = (rows as LedgerSphereRow[] | undefined) ?? data.spheres;
    const header = [
      "Rank",
      "State",
      "Role",
      "Dominant Power",
      "Dependency Index",
      "Trade Openness %",
      "Top Partner",
      "Partner Leverage",
      "Foreign Debt"
    ];
    const lines = list.map((r, idx) =>
      [
        idx + 1,
        r.name,
        r.role,
        r.dominantPower,
        r.dependencyIndex,
        r.opennessPct,
        r.topPartner,
        r.leverageScore,
        r.foreignDebtHeld
      ]
        .map(csvEscape)
        .join(",")
    );
    return [header.join(","), ...lines].join("\r\n");
  }
  if (tab === "shocks") {
    const header = ["Type", "Label", "Severity %", "Months Remaining", "Started Cycle"];
    const lines = data.shocks.map(s =>
      [s.type, s.label, rn(s.severity * 100, 0), s.remainingCycles, s.startedCycle].map(csvEscape).join(",")
    );
    return [header.join(","), ...lines].join("\r\n");
  }
  const header = ["Cycle", "World Daily GDP", "Total Sovereign Debt", "Avg Inflation %", "Avg Prosperity %"];
  const lines = data.trends.map(tr =>
    [tr.cycle, tr.worldGdp, tr.totalDebt, tr.avgInflationPct, tr.avgProsperityPct].map(csvEscape).join(",")
  );
  return [header.join(","), ...lines].join("\r\n");
}

export function buildLedgerPdfDocument(data: EconomicLedgerData): PdfReportDocument {
  const totalGdp = Math.max(1, data.worldGdp);
  const netPos = rn(data.totalReserve - data.totalDebt, 1);

  const blocks: PdfReportBlock[] = [
    {
      type: "kpis",
      items: [
        { label: t("World Daily GDP"), value: formatPrice(data.worldGdp), tone: "accent" },
        { label: t("Avg GDP / Capita"), value: formatPrice(data.avgGdpPerCapita), tone: "neutral" },
        { label: t("Industrial Share"), value: `${data.worldIndustrialSharePct}%`, tone: "neutral" },
        {
          label: t("Net Sovereign Reserves"),
          value: formatPrice(netPos),
          note: `${t("Res")}: ${formatPrice(data.totalReserve)} / ${t("Debt")}: ${formatPrice(data.totalDebt)}`,
          tone: netPos >= 0 ? "positive" : "negative"
        },
        {
          label: t("Avg Inflation"),
          value: `${data.avgInflationPct}%`,
          tone: data.avgInflationPct > 5 ? "negative" : "neutral"
        }
      ]
    },
    {
      type: "bars",
      title: t("Leading Economies by Share of World GDP"),
      items: data.states.slice(0, 8).map(s => ({
        label: s.name,
        valueText: `${formatPrice(s.gdp)} (${rn((s.gdp / totalGdp) * 100, 1)}%)`,
        share: s.gdp / totalGdp,
        color: s.color
      }))
    }
  ];

  if (data.trends.length >= 2) {
    blocks.push({
      type: "sparklines",
      title: t("World Multi-Cycle Trends"),
      items: [
        {
          label: t("World Daily GDP"),
          value: si(data.trends.at(-1)!.worldGdp),
          values: data.trends.map(t => t.worldGdp),
          color: "#3d7a3d"
        },
        {
          label: t("Total Sovereign Debt"),
          value: si(data.trends.at(-1)!.totalDebt),
          values: data.trends.map(t => t.totalDebt),
          color: "#b63b32"
        },
        {
          label: t("Avg Inflation %"),
          value: `${data.trends.at(-1)!.avgInflationPct}%`,
          values: data.trends.map(t => t.avgInflationPct),
          color: "#c97b36"
        },
        {
          label: t("Avg Prosperity %"),
          value: `${data.trends.at(-1)!.avgProsperityPct}%`,
          values: data.trends.map(t => t.avgProsperityPct),
          color: "#4a7ac0"
        }
      ]
    });
  }

  blocks.push(
    {
      type: "table",
      title: t("State Economic Output & Trade"),
      columns: [
        { label: "#", weight: 0.4, align: "right" },
        { label: t("State"), weight: 1.65 },
        { label: t("Pop"), weight: 0.75, align: "right" },
        { label: t("GDP"), weight: 0.85, align: "right" },
        { label: t("GDP/Cap"), weight: 0.75, align: "right" },
        { label: t("Exports"), weight: 0.8, align: "right" },
        { label: t("Imports"), weight: 0.8, align: "right" },
        { label: t("Trade Bal."), weight: 0.85, align: "right" },
        { label: t("Ind. Share"), weight: 0.7, align: "right" },
        { label: t("Prosperity"), weight: 0.75, align: "right" }
      ],
      rows: data.states.map((s, idx) => [
        String(idx + 1),
        s.name,
        si(s.population),
        formatPrice(s.gdp),
        formatPrice(s.gdpPerCapita),
        formatPrice(s.exports),
        formatPrice(s.imports),
        formatPrice(s.tradeBalance),
        `${s.industrialSharePct}%`,
        `${s.prosperityPct}%`
      ])
    },
    {
      type: "table",
      title: t("State Sovereign Finance & Debt"),
      columns: [
        { label: t("State"), weight: 1.6 },
        { label: t("Reserves"), weight: 0.85, align: "right" },
        { label: t("Debt"), weight: 0.85, align: "right" },
        { label: t("Net Reserve"), weight: 0.9, align: "right" },
        { label: t("Debt/GDP"), weight: 0.75, align: "right" },
        { label: t("Rate"), weight: 0.65, align: "right" },
        { label: t("Minting"), weight: 0.65, align: "right" },
        { label: t("Creditor"), weight: 1.25 },
        { label: t("Infl. %"), weight: 0.65, align: "right" },
        { label: t("Status"), weight: 0.85 }
      ],
      rows: data.states.map(s => [
        s.name,
        formatPrice(s.reserve),
        formatPrice(s.debt),
        formatPrice(s.netReserve),
        `${s.debtToGdpPct}%`,
        `${s.interestRatePct}%`,
        `${s.mintingPct}%`,
        s.creditor || "-",
        `${s.inflationPct}%`,
        s.status
      ])
    }
  );

  if (data.bankingHubs.length) {
    blocks.push({
      type: "table",
      title: t("Global Banking Hubs"),
      columns: [
        { label: "#", weight: 0.4, align: "right" },
        { label: t("State"), weight: 1.6 },
        { label: t("Hub Score"), weight: 0.8, align: "right" },
        { label: t("Banking Liquidity"), weight: 1.1, align: "right" },
        { label: t("Interest Earned"), weight: 1.0, align: "right" },
        { label: t("Debtors"), weight: 0.7, align: "right" }
      ],
      rows: data.bankingHubs.map((h, idx) => [
        String(idx + 1),
        h.stateName,
        String(rn(h.score, 1)),
        formatPrice(h.bankingLiquidity),
        formatPrice(h.interestEarned),
        String(h.debtorCount)
      ])
    });
  }

  blocks.push(
    {
      type: "table",
      title: t("Economic Spheres & Global Banking Hubs"),
      columns: [
        { label: t("State"), weight: 1.55 },
        { label: t("Role"), weight: 0.95 },
        { label: t("Dominant Power"), weight: 1.4 },
        { label: t("Dep. Index"), weight: 0.75, align: "right" },
        { label: t("Openness"), weight: 0.75, align: "right" },
        { label: t("Top Partner"), weight: 1.3 },
        { label: t("Leverage"), weight: 0.7, align: "right" },
        { label: t("Foreign Debt"), weight: 0.9, align: "right" }
      ],
      rows: data.spheres.map(r => [
        r.name,
        r.role,
        r.dominantPower,
        `${r.dependencyIndex}/100`,
        `${r.opennessPct}%`,
        r.topPartner,
        String(r.leverageScore),
        formatPrice(r.foreignDebtHeld)
      ])
    },
    {
      type: "table",
      title: t("All Burgs by Daily GDP"),
      columns: [
        { label: "#", weight: 0.45, align: "right" },
        { label: t("Burg"), weight: 1.5 },
        { label: t("State"), weight: 1.35 },
        { label: t("Pop"), weight: 0.75, align: "right" },
        { label: t("GDP"), weight: 0.85, align: "right" },
        { label: t("GDP/Cap"), weight: 0.75, align: "right" },
        { label: t("Prosperity"), weight: 0.75, align: "right" },
        { label: t("Treasury"), weight: 0.8, align: "right" },
        { label: t("Capital"), weight: 0.8, align: "right" },
        { label: t("Top Good"), weight: 1.15 }
      ],
      rows: data.burgs.map((b, idx) => [
        String(idx + 1),
        b.name,
        b.stateName,
        si(b.population),
        formatPrice(b.gdp),
        formatPrice(b.gdpPerCapita),
        `${b.prosperityPct}%`,
        formatPrice(b.treasury),
        formatPrice(b.workingCapital),
        b.topGood
      ])
    },
    {
      type: "table",
      title: t("All Markets by Trade Volume"),
      columns: [
        { label: "#", weight: 0.45, align: "right" },
        { label: t("Market"), weight: 1.5 },
        { label: t("State"), weight: 1.3 },
        { label: t("Volume"), weight: 0.85, align: "right" },
        { label: t("Exports"), weight: 0.8, align: "right" },
        { label: t("Imports"), weight: 0.8, align: "right" },
        { label: t("Trade Bal."), weight: 0.8, align: "right" },
        { label: t("Margin"), weight: 0.75, align: "right" },
        { label: t("Liquidity"), weight: 0.85, align: "right" },
        { label: t("Price Stress"), weight: 1.0, align: "right" }
      ],
      rows: data.markets.map((m, idx) => [
        String(idx + 1),
        m.name,
        m.stateName,
        formatPrice(m.volume),
        formatPrice(m.exports),
        formatPrice(m.imports),
        formatPrice(m.tradeBalance),
        formatPrice(m.margin),
        formatPrice(m.liquidity),
        `${m.stressPct}% (${m.tierLabel})`
      ])
    }
  );

  if (data.shocks.length) {
    blocks.push({
      type: "table",
      title: t("Active World Shocks"),
      columns: [
        { label: t("Event"), weight: 2.1 },
        { label: t("Type"), weight: 1.0 },
        { label: t("Severity"), weight: 0.75, align: "right" },
        { label: t("Remaining"), weight: 0.8, align: "right" },
        { label: t("Started Cycle"), weight: 0.8, align: "right" }
      ],
      rows: data.shocks.map(s => [
        s.label,
        s.type,
        `${rn(s.severity * 100, 0)}%`,
        `${s.remainingCycles} mo`,
        `#${s.startedCycle}`
      ])
    });
  }

  if (data.shockLog.length) {
    blocks.push({
      type: "table",
      title: t("Economic Shock Chronicle"),
      columns: [
        { label: t("Cycle"), weight: 0.65, align: "right" },
        { label: t("Type"), weight: 1.0 },
        { label: t("Event"), weight: 1.6 },
        { label: t("Detail"), weight: 2.4 }
      ],
      rows: data.shockLog.map(ev => [`#${ev.cycle}`, ev.type, ev.label, ev.detail])
    });
  }

  if (data.trends.length) {
    blocks.push({
      type: "table",
      title: t("World Multi-Cycle Economic History"),
      columns: [
        { label: t("Cycle"), weight: 0.7, align: "right" },
        { label: t("World Daily GDP"), weight: 1.2, align: "right" },
        { label: t("Total Sovereign Debt"), weight: 1.2, align: "right" },
        { label: t("Avg Inflation %"), weight: 1.0, align: "right" },
        { label: t("Avg Prosperity %"), weight: 1.0, align: "right" }
      ],
      rows: data.trends.map(tr => [
        `#${tr.cycle}`,
        formatPrice(tr.worldGdp),
        formatPrice(tr.totalDebt),
        `${tr.avgInflationPct}%`,
        `${tr.avgProsperityPct}%`
      ])
    });
  }

  return {
    title: t("Global Economic Ledger"),
    kicker: t("World Macroeconomic Rankings & Simulation Report"),
    subtitle: t("Cycle #{{c}} · {{y}}y {{m}}m elapsed", {
      c: data.cycle,
      y: Math.floor(data.months / 12),
      m: data.months % 12
    }),
    metaRight: t("{{s}} States · {{b}} Burgs · {{mk}} Markets", {
      s: data.states.length,
      b: data.burgs.length,
      mk: data.markets.length
    }),
    accentColor: "#6e2c2b",
    orientation: "landscape",
    footerLeft: t("Great Geopolitics Map Generator — Global Economic Ledger"),
    blocks
  };
}

let activeTab: LedgerTab = "states";
let searchTerm = "";
let showAllEntities = false;
const sortState: Record<"states" | "burgs" | "markets" | "spheres", { key: string; dir: SortDir }> = {
  states: { key: "gdp", dir: "desc" },
  burgs: { key: "gdp", dir: "desc" },
  markets: { key: "volume", dir: "desc" },
  spheres: { key: "dependencyIndex", dir: "desc" }
};

function afterSimStep(res: SimulationStepResult): void {
  const econLayers = (["goods", "trade", "routes", "markets"] as const).filter(id => Layers.isOn(id));
  const extraIds: ("states" | "borders" | "provinces" | "labels" | "burgIcons" | "emblems" | "military")[] = [];
  if (res.secessions?.length || res.integratedSubjects)
    extraIds.push("states", "borders", "provinces", "labels", "burgIcons", "emblems");
  if (res.recruitedTroops) extraIds.push("military");
  const polLayers = extraIds.filter(id => Layers.isOn(id));
  const toRedraw = [...econLayers, ...polLayers];
  if (toRedraw.length) {
    try {
      Layers.draw(...toRedraw);
    } catch {
      // headless DOM tests omit full SVG canvas
    }
  }
  EconomicLenses.redraw();
  PoliticalLenses.redraw();
  DiplomaticLenses.redraw();
  GovernanceLenses.redraw();
  refreshEditors();

  const msg = t("Simulated {{cycles}} cycles ({{months}} mo)", {
    cycles: res.cyclesRun,
    months: res.monthsAdvanced
  });
  const extras = [
    res.spawnedShocks.length ? t("{{n}} shock(s)", { n: res.spawnedShocks.length }) : "",
    res.defaults.length ? t("{{n}} default(s)", { n: res.defaults.length }) : "",
    res.restructurings?.length ? t("{{n}} restructured", { n: res.restructurings.length }) : "",
    res.repudiations?.length ? t("{{n}} debt repudiated", { n: res.repudiations.length }) : "",
    res.unlockedDeposits ? t("{{n}} deposit(s) unlocked", { n: res.unlockedDeposits }) : "",
    res.prospectedDeposits ? t("{{n}} deposit(s) prospected", { n: res.prospectedDeposits }) : "",
    res.expandedProvinces ? t("{{n}} province(s) expanded", { n: res.expandedProvinces }) : "",
    res.recruitedTroops ? t("{{n}} troops recruited", { n: si(res.recruitedTroops) }) : "",
    res.integratedSubjects ? t("{{n}} subject(s) integrated", { n: res.integratedSubjects }) : "",
    res.politicalCrises?.length ? t("{{n}} political crisis", { n: res.politicalCrises.length }) : "",
    res.secessions?.length ? t("{{n}} breakaway secession", { n: res.secessions.length }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  tip(extras ? `${msg} · ${extras}` : msg, false, res.defaults.length ? "warn" : "success", 3800);
}

function populateShockTargets(): void {
  const typeSelect = findEl<HTMLSelectElement>("elShockType");
  const targetSelect = findEl<HTMLSelectElement>("elShockTarget");
  if (!typeSelect || !targetSelect) return;

  const type = typeSelect.value as EconomicShockType;
  let optionsHtml = "";
  if (type === "harvestBlight" || type === "bumperHarvest") {
    const biomes = (pack.biomes ?? []).filter((b): b is NonNullable<typeof b> => Boolean(b?.i));
    optionsHtml =
      `<option value="">${t("All biomes")}</option>` +
      biomes.map(b => `<option value="biome:${b.i}">${escapeHtml(b.name)}</option>`).join("");
  } else if (type === "mineralRush") {
    const rawGoods = (options.map.goods ?? []).filter(g => (g.deposits?.[1] ?? 0) > 0 || g.distribution);
    optionsHtml =
      `<option value="">${t("All deposits")}</option>` +
      rawGoods.map(g => `<option value="good:${g.i}">${escapeHtml(g.name)}</option>`).join("");
  } else if (type === "maritimePiracy") {
    const oceans = (pack.features ?? []).filter(ft => ft && ft.type === "ocean");
    optionsHtml =
      `<option value="">${t("All ocean waters")}</option>` +
      oceans
        .map(ft => `<option value="water:${ft.i}">${t("Sea Zone")} #${ft.i} (${ft.cells} ${t("cells")})</option>`)
        .join("");
  } else if (type === "tradeFair") {
    const markets = (pack.markets ?? []).filter(m => m?.i);
    optionsHtml =
      `<option value="">${t("All markets")}</option>` +
      markets.map(m => `<option value="market:${m.i}">${escapeHtml(Markets.getName(m))}</option>`).join("");
  } else {
    const states = (pack.states ?? []).filter(s => s?.i && !s.removed);
    optionsHtml =
      `<option value="">${t("All states")}</option>` +
      states.map(s => `<option value="state:${s.i}">${escapeHtml(s.name)}</option>`).join("");
  }
  targetSelect.innerHTML = optionsHtml;

  const meta = SHOCK_CATALOG[type];
  const durInput = findEl<HTMLInputElement>("elShockDuration");
  const sevInput = findEl<HTMLInputElement>("elShockSeverity");
  if (durInput) durInput.value = String(meta.defaultDuration);
  if (sevInput) sevInput.value = String(Math.round(meta.defaultSeverity * 100));
}

function triggerShock(): void {
  const type = ensureEl<HTMLSelectElement>("elShockType").value as EconomicShockType;
  const targetVal = ensureEl<HTMLSelectElement>("elShockTarget").value;
  const severity = minmax((ensureEl<HTMLInputElement>("elShockSeverity").valueAsNumber || 60) / 100, 0.1, 1);
  const remainingCycles = Math.max(1, Math.round(ensureEl<HTMLInputElement>("elShockDuration").valueAsNumber || 6));

  const meta = SHOCK_CATALOG[type];
  const [kind, idStr] = targetVal ? targetVal.split(":") : ["", ""];
  const numId = idStr ? Number(idStr) : undefined;
  let targetName = t("Global");
  const extra: Partial<Parameters<typeof EconomicShocks.add>[0]> = {};

  if (kind === "biome" && numId !== undefined) {
    extra.biomeId = numId;
    targetName = pack.biomes?.[numId]?.name ?? `#${numId}`;
  } else if (kind === "good" && numId) {
    extra.goodId = numId;
    targetName = options.map.goods?.find(g => g.i === numId)?.name ?? `#${numId}`;
  } else if (kind === "water" && numId) {
    extra.waterFeatureId = numId;
    targetName = `${t("Sea Zone")} #${numId}`;
  } else if (kind === "market" && numId) {
    extra.marketId = numId;
    const market = Markets.get(numId);
    targetName = market ? Markets.getName(market) : `#${numId}`;
    extra.stateId = market ? Markets.getState(market) || undefined : undefined;
  } else if (kind === "state" && numId) {
    extra.stateId = numId;
    targetName = pack.states?.[numId]?.name ?? `#${numId}`;
  }

  EconomicShocks.add({ type, label: `${meta.label()}: ${targetName}`, severity, remainingCycles, ...extra });
  EconomicLenses.redraw();
  PoliticalLenses.redraw();
  DiplomaticLenses.redraw();
  GovernanceLenses.redraw();
  refreshEditors();
  render();
}

function open(tab: LedgerTab = "states"): void {
  activeTab = tab;
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Bar" class="el-bar"></div><div id="${dialogId}Kpis" class="el-kpis"></div><div id="${dialogId}Tabs" class="el-tabs"></div><div id="${dialogId}Body" class="el-body"></div></div>`
  );
  bindEvents();
  render();

  Dialog.open(dialogId, {
    title: t("Global Economic Ledger & Simulation"),
    width: "min(70em, calc(100vw - 32px))",
    minWidth: 460,
    maxWidth: Math.max(460, window.innerWidth - 20),
    maxHeight: Math.max(440, window.innerHeight - 36),
    resizable: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: () => Dialog.destroy(dialogId)
  });
}

function getFilteredSorted(data: EconomicLedgerData) {
  const q = searchTerm.trim().toLowerCase();
  const sSort = sortState.states;
  const states = sortRows(
    data.states.filter(r => !q || r.name.toLowerCase().includes(q) || r.creditor.toLowerCase().includes(q)),
    sSort.key as keyof LedgerStateRow,
    sSort.dir
  );

  const bSort = sortState.burgs;
  const filteredBurgs = sortRows(
    data.burgs.filter(
      r =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.stateName.toLowerCase().includes(q) ||
        r.topGood.toLowerCase().includes(q)
    ),
    bSort.key as keyof LedgerBurgRow,
    bSort.dir
  );
  const burgs = showAllEntities ? filteredBurgs : filteredBurgs.slice(0, 20);

  const mSort = sortState.markets;
  const filteredMarkets = sortRows(
    data.markets.filter(r => !q || r.name.toLowerCase().includes(q) || r.stateName.toLowerCase().includes(q)),
    mSort.key as keyof LedgerMarketRow,
    mSort.dir
  );
  const markets = showAllEntities ? filteredMarkets : filteredMarkets.slice(0, 20);

  const spSort = sortState.spheres;
  const spheres = sortRows(
    data.spheres.filter(
      r =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.dominantPower.toLowerCase().includes(q) ||
        r.topPartner.toLowerCase().includes(q)
    ),
    spSort.key as keyof LedgerSphereRow,
    spSort.dir
  );

  return { states, burgs, markets, spheres };
}

function bindEvents(): void {
  const root = ensureEl(dialogId);

  root.addEventListener("input", event => {
    const target = event.target as HTMLElement;
    if (target.id === "elSearchInput") {
      searchTerm = (target as HTMLInputElement).value;
      renderBody();
    }
  });

  root.addEventListener("change", event => {
    const target = event.target as HTMLElement;
    if (target.id === "elShowAllCheck") {
      showAllEntities = (target as HTMLInputElement).checked;
      renderBody();
      return;
    }
    if (target.id === "elAutoShocks") {
      EconomySimulation.setAutoShocks((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "elAllowSecessions") {
      Politics.setAllowSecessions((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "elShockType") {
      populateShockTargets();
    }
  });

  root.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const th = target.closest<HTMLElement>("th[data-sort-key]");
    if (th && (activeTab === "states" || activeTab === "burgs" || activeTab === "markets" || activeTab === "spheres")) {
      const key = th.dataset.sortKey!;
      const cur = sortState[activeTab];
      if (cur.key === key) cur.dir = cur.dir === "desc" ? "asc" : "desc";
      else {
        cur.key = key;
        cur.dir = [
          "name",
          "stateName",
          "topGood",
          "creditor",
          "status",
          "role",
          "dominantPower",
          "topPartner"
        ].includes(key)
          ? "asc"
          : "desc";
      }
      renderBody();
      return;
    }

    const tabBtn = target.closest<HTMLElement>("[data-el-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.elTab as LedgerTab;
      render();
      return;
    }

    const act = target.closest<HTMLElement>("[data-el-action]");
    if (!act) return;
    const action = act.dataset.elAction;

    if (action === "refresh") return render();
    if (action === "simMonth") {
      void runSimulationWithProgress("month", res => {
        afterSimStep(res);
        render();
      });
      return;
    }
    if (action === "simYear") {
      void runSimulationWithProgress("year", res => {
        afterSimStep(res);
        render();
      });
      return;
    }
    if (action === "simFiveYears") {
      void runSimulationWithProgress("fiveYears", res => {
        afterSimStep(res);
        render();
      });
      return;
    }
    if (action === "resetSim") {
      EconomySimulation.resetHistory();
      EconomicLenses.redraw();
      refreshEditors();
      tip(t("Simulation reserves, debt, and shocks reset"), false, "success", 2500);
      return render();
    }
    if (action === "triggerShock") return triggerShock();
    if (action === "removeShock" && act.dataset.id) {
      EconomicShocks.remove(act.dataset.id);
      EconomicLenses.redraw();
      refreshEditors();
      return render();
    }
    if (action === "clearShocks") {
      EconomicShocks.clear();
      EconomicLenses.redraw();
      refreshEditors();
      return render();
    }
    if (action === "exportCsv") {
      const data = buildEconomicLedgerData();
      const view = getFilteredSorted(data);
      const viewRows =
        activeTab === "states" || activeTab === "burgs" || activeTab === "markets" || activeTab === "spheres"
          ? view[activeTab]
          : undefined;
      const csv = formatLedgerCsv(activeTab, data, viewRows);
      downloadFile(csv, `${getFileName(`Economic-Ledger-${activeTab}`)}.csv`, "text/csv;charset=utf-8");
      tip(t("Exported CSV ledger"), false, "success", 2200);
      return;
    }
    if (action === "exportPdf") {
      const data = buildEconomicLedgerData();
      downloadReportPdf("Global Economic Ledger", buildLedgerPdfDocument(data));
      tip(t("Exported PDF Global Economic Ledger"), false, "success", 2200);
      return;
    }
    if (action === "inspectState" && act.dataset.id)
      return void Controllers.StateOverview.open(+act.dataset.id, "economic");
    if (action === "editBudget" && act.dataset.id) {
      return void Controllers.StateBudgetEditor.open(+act.dataset.id, () => {
        refreshEditors();
        render();
      });
    }
    if (action === "inspectBurg" && act.dataset.id) return void Controllers.BurgEconomyOverview.open(+act.dataset.id);
    if (action === "inspectMarket" && act.dataset.id) return void Controllers.MarketOverview.open(+act.dataset.id);
  });
}

function render(): void {
  const data = buildEconomicLedgerData();
  const bar = ensureEl(`${dialogId}Bar`);
  const kpis = ensureEl(`${dialogId}Kpis`);
  const tabs = ensureEl(`${dialogId}Tabs`);
  const years = Math.floor(data.months / 12);
  const remMonths = data.months % 12;

  bar.innerHTML = /* html */ `
    <div class="el-group">
      <b>${t("Cycle")} #${data.cycle}</b>
      <span class="el-badge accent">${t("{{y}}y {{m}}m", { y: years, m: remMonths })}</span>
      <label class="el-toggle"><input id="elAutoShocks" type="checkbox" class="native" ${data.autoShocks ? "checked" : ""}/><span>${t("Auto-roll Shocks")}</span></label>
      <label class="el-toggle" data-tip="${t("Allow provincial separatism at 100% to spawn independent breakaway states")}"><input id="elAllowSecessions" type="checkbox" class="native" ${data.allowSecessions ? "checked" : ""}/><span>${t("Allow Secessions")}</span></label>
      <input id="elSearchInput" class="el-search" type="search" value="${escapeHtml(searchTerm)}" placeholder="${t("Filter states, burgs, powers...")}"/>
    </div>
    <div class="el-group">
      <button type="button" data-el-action="simMonth" data-tip="${t("Advance economy by 1 month")}">${t("+1 Mo")}</button>
      <button type="button" data-el-action="simYear" data-tip="${t("Advance 4 quarterly cycles (1 year)")}">${t("+1 Yr")}</button>
      <button type="button" data-el-action="simFiveYears" data-tip="${t("Advance 10 semi-annual cycles (5 years)")}">${t("+5 Yr")}</button>
      <button type="button" data-el-action="resetSim" class="icon-arrows-cw" data-tip="${t("Reset simulation clock, reserves, debt, inflation & shocks")}">${t("Reset")}</button>
      <button type="button" data-el-action="exportCsv" class="icon-download" data-tip="${t("Export active ledger tab as CSV")}">${t("CSV")}</button>
      <button type="button" data-el-action="exportPdf" class="icon-doc-text-inv" data-tip="${t("Export Global Economic Ledger as PDF Report")}">${t("PDF")}</button>
      <button type="button" id="economicLedgerRefresh" class="icon-cw" data-el-action="refresh" data-tip="${t("Refresh")}"></button>
    </div>
  `;

  kpis.innerHTML = /* html */ `
    <div class="el-kpi"><div class="el-kpi-label">${t("World Daily GDP")}</div><div class="el-kpi-val">${formatPrice(data.worldGdp)}</div></div>
    <div class="el-kpi"><div class="el-kpi-label">${t("Avg GDP / Capita")}</div><div class="el-kpi-val">${formatPrice(data.avgGdpPerCapita)}</div></div>
    <div class="el-kpi"><div class="el-kpi-label">${t("Industrial Share")}</div><div class="el-kpi-val">${data.worldIndustrialSharePct}%</div></div>
    <div class="el-kpi"><div class="el-kpi-label">${t("World Reserves / Debt")}</div><div class="el-kpi-val">${formatPrice(data.totalReserve)} / ${formatPrice(data.totalDebt)}</div></div>
    <div class="el-kpi"><div class="el-kpi-label">${t("Avg Inflation")}</div><div class="el-kpi-val">${data.avgInflationPct}%</div></div>
  `;

  tabs.innerHTML = /* html */ `
    <div class="el-tab-list">
      <button type="button" class="el-tab ${activeTab === "states" ? "active" : ""}" data-el-tab="states">${t("States")} (${data.states.length})</button>
      <button type="button" class="el-tab ${activeTab === "spheres" ? "active" : ""}" data-el-tab="spheres">${t("Economic Spheres")} (${data.spheres.length})</button>
      <button type="button" class="el-tab ${activeTab === "burgs" ? "active" : ""}" data-el-tab="burgs">${t("Top 20 Burgs")} (${Math.min(20, data.burgs.length)}/${data.burgs.length})</button>
      <button type="button" class="el-tab ${activeTab === "markets" ? "active" : ""}" data-el-tab="markets">${t("Top 20 Markets")} (${Math.min(20, data.markets.length)}/${data.markets.length})</button>
      <button type="button" class="el-tab ${activeTab === "shocks" ? "active" : ""}" data-el-tab="shocks">${t("Shocks")} (${data.shocks.length})</button>
      <button type="button" class="el-tab ${activeTab === "trends" ? "active" : ""}" data-el-tab="trends">${t("Trends")}</button>
    </div>
    ${
      activeTab === "burgs" || activeTab === "markets"
        ? `<label class="el-toggle"><input id="elShowAllCheck" type="checkbox" class="native" ${showAllEntities ? "checked" : ""}/><span>${t("Show All")}</span></label>`
        : ""
    }
  `;

  renderBody(data);
}

function renderHubsBanner(hubs: BankingHubRank[]): string {
  const top = hubs.slice(0, 6);
  const chips = top.length
    ? `<div class="el-hubs">${top
        .map(h => {
          const interest = h.interestEarned > 0 ? ` (+${formatPrice(h.interestEarned)})` : "";
          return `<span class="el-badge accent" data-tip="${escapeHtml(h.stateName)} · ${t("Score")} ${h.score} · ${t("Debtors")}: ${h.debtorCount}"><i class="el-swatch" style="background:${escapeHtml(h.color)}"></i><button type="button" class="el-link" data-el-action="inspectState" data-id="${h.stateId}"><b>${escapeHtml(h.stateName)}</b></button> · ${h.score} · ${formatPrice(h.bankingLiquidity)}${interest}</span>`;
        })
        .join("")}</div>`
    : `<div class="el-muted" style="margin-top:0.2em">${t("Run a cycle or build market liquidity with low corruption to establish Banking Hubs")}</div>`;
  return `<div class="el-panel"><b>${t("Global Banking Hubs")}</b>${chips}</div>`;
}

function renderBody(precomputed?: EconomicLedgerData): void {
  const data = precomputed ?? buildEconomicLedgerData();
  const body = ensureEl(`${dialogId}Body`);
  const view = getFilteredSorted(data);
  const activeSort =
    activeTab === "states" || activeTab === "burgs" || activeTab === "markets" || activeTab === "spheres"
      ? sortState[activeTab]
      : null;

  const th = (colKey: string, label: string, right = true) => {
    const arrow = activeSort?.key === colKey ? (activeSort.dir === "asc" ? " ▲" : " ▼") : "";
    return `<th data-sort-key="${colKey}" class="${right ? "right" : ""}">${label}${arrow}</th>`;
  };

  if (activeTab === "states") {
    const rowsHtml = view.states
      .map((s, idx) => {
        const tbTone = s.tradeBalance >= 0 ? "positive" : "negative";
        const netTone = s.netReserve >= 0 ? "positive" : "negative";
        const infTone = s.inflationPct >= 8 ? "negative" : "";
        const statusCls = s.fiscalCrisis ? "warn" : s.debt > 0 ? "" : "accent";
        return `<tr>
          <td class="right">${idx + 1}</td>
          <td><span class="el-swatch" style="background:${escapeHtml(s.color)}"></span><button type="button" class="el-link" data-el-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
          <td class="right">${formatPrice(s.gdp)}</td>
          <td class="right">${formatPrice(s.gdpPerCapita)}</td>
          <td class="right ${tbTone}">${s.tradeBalance > 0 ? "+" : ""}${formatPrice(s.tradeBalance)}</td>
          <td class="right">${s.industrialSharePct}%</td>
          <td class="right ${netTone}">${formatPrice(s.reserve)} / ${formatPrice(s.debt)}</td>
          <td class="right">${s.interestRatePct}%</td>
          <td class="right ${infTone}">${s.inflationPct}%</td>
          <td class="right"><button type="button" class="el-mint-btn" data-el-action="editBudget" data-id="${s.stateId}" data-tip="${t("Edit Minting & Budget")}">${s.mintingPct}%</button></td>
          <td>${escapeHtml(s.creditor)}</td>
          <td><span class="el-badge ${statusCls}">${escapeHtml(s.status)}</span></td>
          <td class="right">${s.prosperityPct}%</td>
        </tr>`;
      })
      .join("");
    body.innerHTML = /* html */ `
      ${renderHubsBanner(data.bankingHubs)}
      <div class="el-panel"><div class="el-table-wrap"><table class="el-table"><thead><tr>
        <th class="right">#</th>
        ${th("name", t("State"), false)}
        ${th("gdp", t("GDP"))}
        ${th("gdpPerCapita", t("GDP/Cap"))}
        ${th("tradeBalance", t("Trade Bal."))}
        ${th("industrialSharePct", t("Ind. %"))}
        ${th("netReserve", t("Reserve / Debt"))}
        ${th("interestRatePct", t("Rate"))}
        ${th("inflationPct", t("Infl."))}
        ${th("mintingPct", t("Mint"))}
        ${th("creditor", t("Creditor"), false)}
        ${th("status", t("Status"), false)}
        ${th("prosperityPct", t("Pros."))}
      </tr></thead><tbody>${rowsHtml || `<tr><td colspan="13" class="el-muted">${t("No matching states")}</td></tr>`}</tbody></table></div></div>`;
    return;
  }

  if (activeTab === "spheres") {
    const rowsHtml = view.spheres
      .map(
        (r, idx) => `<tr>
          <td class="right">${idx + 1}</td>
          <td><span class="el-swatch" style="background:${escapeHtml(r.color)}"></span><button type="button" class="el-link" data-el-action="inspectState" data-id="${r.stateId}">${escapeHtml(r.name)}</button></td>
          <td><span class="el-badge ${r.role === t("Great Power") ? "accent" : ""}">${escapeHtml(r.role)}</span></td>
          <td>${r.dominantPower !== "—" ? `<span class="el-swatch" style="background:${escapeHtml(r.dominantColor)}"></span>` : ""}${escapeHtml(r.dominantPower)}</td>
          <td class="right">${r.dependencyIndex}/100</td>
          <td class="right">${r.opennessPct}%</td>
          <td>${escapeHtml(r.topPartner)}</td>
          <td class="right">${r.leverageScore}</td>
          <td class="right ${r.foreignDebtHeld > 0 ? "negative" : ""}">${formatPrice(r.foreignDebtHeld)}</td>
        </tr>`
      )
      .join("");
    body.innerHTML = /* html */ `
      ${renderHubsBanner(data.bankingHubs)}
      <div class="el-panel"><div class="el-table-wrap"><table class="el-table"><thead><tr>
        <th class="right">#</th>
        ${th("name", t("State"), false)}
        ${th("role", t("Sphere Role"), false)}
        ${th("dominantPower", t("Dominant Power"), false)}
        ${th("dependencyIndex", t("Dep. Index"))}
        ${th("opennessPct", t("Openness"))}
        ${th("topPartner", t("Top Partner"), false)}
        ${th("leverageScore", t("Leverage"))}
        ${th("foreignDebtHeld", t("Foreign Debt"))}
      </tr></thead><tbody>${rowsHtml || `<tr><td colspan="9" class="el-muted">${t("No states available")}</td></tr>`}</tbody></table></div></div>`;
    return;
  }

  if (activeTab === "burgs") {
    const rowsHtml = view.burgs
      .map(
        (b, idx) => `<tr>
          <td class="right">${idx + 1}</td>
          <td><span class="el-swatch" style="background:${escapeHtml(b.color)}"></span><button type="button" class="el-link" data-el-action="inspectBurg" data-id="${b.burgId}">${escapeHtml(b.name)}</button></td>
          <td>${escapeHtml(b.stateName)}</td>
          <td class="right">${si(b.population)}</td>
          <td class="right">${formatPrice(b.gdp)}</td>
          <td class="right">${formatPrice(b.gdpPerCapita)}</td>
          <td class="right">${b.prosperityPct}%</td>
          <td class="right">${formatPrice(b.treasury)}</td>
          <td class="right">${formatPrice(b.workingCapital)}</td>
          <td>${escapeHtml(b.topGood)}</td>
        </tr>`
      )
      .join("");
    body.innerHTML = /* html */ `<div class="el-panel"><div class="el-table-wrap"><table class="el-table"><thead><tr>
      <th class="right">#</th>
      ${th("name", t("Burg"), false)}
      ${th("stateName", t("State"), false)}
      ${th("population", t("Pop"))}
      ${th("gdp", t("GDP"))}
      ${th("gdpPerCapita", t("GDP/Cap"))}
      ${th("prosperityPct", t("Prosperity"))}
      ${th("treasury", t("Treasury"))}
      ${th("workingCapital", t("Capital"))}
      ${th("topGood", t("Top Good"), false)}
    </tr></thead><tbody>${rowsHtml || `<tr><td colspan="10" class="el-muted">${t("No matching burgs")}</td></tr>`}</tbody></table></div></div>`;
    return;
  }

  if (activeTab === "markets") {
    const rowsHtml = view.markets
      .map((m, idx) => {
        const tbTone = m.tradeBalance >= 0 ? "positive" : "negative";
        const stressTone = m.stressPct >= 42 ? "negative" : "";
        return `<tr>
          <td class="right">${idx + 1}</td>
          <td><span class="el-swatch" style="background:${escapeHtml(m.color)}"></span><button type="button" class="el-link" data-el-action="inspectMarket" data-id="${m.marketId}">${escapeHtml(m.name)}</button></td>
          <td>${escapeHtml(m.stateName)}</td>
          <td class="right">${formatPrice(m.volume)}</td>
          <td class="right">${formatPrice(m.exports)}</td>
          <td class="right">${formatPrice(m.imports)}</td>
          <td class="right ${tbTone}">${m.tradeBalance > 0 ? "+" : ""}${formatPrice(m.tradeBalance)}</td>
          <td class="right">${formatPrice(m.margin)}</td>
          <td class="right">${formatPrice(m.liquidity)}</td>
          <td class="right ${stressTone}">${m.stressPct}% (${escapeHtml(m.tierLabel)})</td>
        </tr>`;
      })
      .join("");
    body.innerHTML = /* html */ `<div class="el-panel"><div class="el-table-wrap"><table class="el-table"><thead><tr>
      <th class="right">#</th>
      ${th("name", t("Market"), false)}
      ${th("stateName", t("State"), false)}
      ${th("volume", t("Volume"))}
      ${th("exports", t("Exports"))}
      ${th("imports", t("Imports"))}
      ${th("tradeBalance", t("Trade Bal."))}
      ${th("margin", t("Margin"))}
      ${th("liquidity", t("Liquidity"))}
      ${th("stressPct", t("Price Stress"))}
    </tr></thead><tbody>${rowsHtml || `<tr><td colspan="10" class="el-muted">${t("No matching markets")}</td></tr>`}</tbody></table></div></div>`;
    return;
  }

  if (activeTab === "shocks") {
    const typeOpts = ECONOMIC_SHOCK_TYPES.map(
      type => `<option value="${type}">${SHOCK_CATALOG[type].icon} ${escapeHtml(SHOCK_CATALOG[type].label())}</option>`
    ).join("");
    const activeRows = data.shocks
      .map(
        s => `<tr>
          <td>${SHOCK_CATALOG[s.type]?.icon || ""} <b>${escapeHtml(s.label)}</b></td>
          <td class="right">${rn(s.severity * 100)}%</td>
          <td class="right">${s.remainingCycles} ${t("mo")}</td>
          <td class="right"><button type="button" data-el-action="removeShock" data-id="${escapeHtml(s.id)}">${t("End")}</button></td>
        </tr>`
      )
      .join("");
    const logRows = data.shockLog
      .slice(0, 12)
      .map(
        entry =>
          `<div style="font-size:0.86em;padding:0.12em 0"><b>#${entry.cycle}</b> ${SHOCK_CATALOG[entry.type]?.icon || ""} ${escapeHtml(entry.label)} <span class="el-muted">(${escapeHtml(entry.detail)})</span></div>`
      )
      .join("");
    body.innerHTML = /* html */ `
      <div class="el-panel">
        <div class="el-panel-head">
          <b>${t("Trigger Economic Shock")}</b>
          ${data.shocks.length ? `<button type="button" data-el-action="clearShocks">${t("Clear All Shocks")}</button>` : ""}
        </div>
        <div class="el-form">
          <label class="el-field"><span>${t("Event Type")}</span><select id="elShockType">${typeOpts}</select></label>
          <label class="el-field"><span>${t("Target")}</span><select id="elShockTarget"></select></label>
          <label class="el-field"><span>${t("Severity %")}</span><input id="elShockSeverity" type="number" min="10" max="100" step="5" value="65" style="width:4.5em"/></label>
          <label class="el-field"><span>${t("Months")}</span><input id="elShockDuration" type="number" min="1" max="36" step="1" value="6" style="width:4.5em"/></label>
          <button type="button" data-el-action="triggerShock">${t("Trigger Shock")}</button>
        </div>
      </div>
      <div class="el-panel">
        <b>${t("Active World Shocks")}</b>
        <div class="el-table-wrap"><table class="el-table">
          <thead><tr><th>${t("Event")}</th><th class="right">${t("Severity")}</th><th class="right">${t("Remaining")}</th><th class="right"></th></tr></thead>
          <tbody>${activeRows || `<tr><td colspan="4" class="el-muted">${t("No active economic shocks")}</td></tr>`}</tbody>
        </table></div>
      </div>
      <div class="el-panel">
        <b>${t("Recent Event & Debt Log")}</b>
        <div style="margin-top:0.25em">${logRows || `<span class="el-muted">${t("No events recorded yet")}</span>`}</div>
      </div>`;
    populateShockTargets();
    return;
  }

  // World Trends tab
  if (data.trends.length < 2) {
    body.innerHTML = `<div class="el-panel"><span class="el-muted">${t("Run at least two simulation steps (+1 Mo / +1 Yr above) to plot multi-cycle World Trend sparklines")}</span></div>`;
    return;
  }
  const series = [
    {
      label: t("World Daily GDP"),
      vals: data.trends.map(r => r.worldGdp),
      color: "#3d7a3d",
      fmt: (v: number) => si(v)
    },
    {
      label: t("Total Sovereign Debt"),
      vals: data.trends.map(r => r.totalDebt),
      color: "#b63b32",
      fmt: (v: number) => si(v)
    },
    {
      label: t("Avg Inflation %"),
      vals: data.trends.map(r => r.avgInflationPct),
      color: "#c97b36",
      fmt: (v: number) => `${rn(v, 1)}%`
    },
    {
      label: t("Avg Prosperity %"),
      vals: data.trends.map(r => r.avgProsperityPct),
      color: "#4a7ac0",
      fmt: (v: number) => `${rn(v, 1)}%`
    }
  ];
  const cards = series
    .map(item => {
      const latest = item.vals[item.vals.length - 1];
      return `<div class="el-spark-card">
        <div class="el-spark-head"><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.fmt(latest))}</b></div>
        ${buildSparklineSvg(item.vals, item.color)}
      </div>`;
    })
    .join("");
  body.innerHTML = `<div class="el-panel"><div class="el-sparks">${cards}</div></div>`;
}

export const EconomicLedger = { open };
