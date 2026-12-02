import { PRODUCTION_METHOD_TIERS } from "@/data/development";
import { RELATIONS } from "@/data/diplomacy";
import {
  ECONOMIC_DOCTRINES,
  formatDoctrineEffects,
  getTotalSubsidyShare,
  isEconomicDoctrine
} from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { EXPENSE_LABELS, PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import { Accounts } from "@/model/economy/accounts";
import { CHOKEPOINT_KIND_LABELS, Chokepoints } from "@/model/economy/chokepoints";
import { SOCIAL_STRATA_IDS } from "@/model/economy/demand";
import { Goods } from "@/model/economy/goods-generator";
import { Infrastructure } from "@/model/economy/infrastructure";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { SocialStrata } from "@/model/economy/social-strata";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import type { Province } from "@/model/political/provinces-generator";
import { Stability } from "@/model/political/stability";
import {
  convertTemperature,
  getArea,
  getAreaUnit,
  getDistance,
  getHeight,
  getMoneyUnit,
  getPeople
} from "@/model/units";
import { Csv } from "@/services/io/csv";
import { downloadTablePdf, type PdfColumn, type PdfTableReport } from "@/services/io/pdf";
import type { SocialStratumId } from "@/types/economy";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { rn, si } from "@/utils/number-utils";
import type { ProvinceGoodSummary, RegionsSubtab, StateDossier, StateOverviewTab } from "./state-overview";

export const REGIONS_SUBTABS: { id: RegionsSubtab; label: () => string }[] = [
  { id: "general", label: () => t("General") },
  { id: "economy", label: () => t("Economics") },
  { id: "goods", label: () => t("Goods") },
  { id: "trade", label: () => t("Trade") },
  { id: "burgs", label: () => t("Burgs") }
];

export function kinshipLabel(tier: -1 | 0 | 1 | 2): string {
  if (tier === 0) return t("Same culture");
  if (tier === 1) return t("Close kin");
  if (tier === 2) return t("Same clade");
  return t("Unrelated");
}

export function getProvinceMetrics(
  d: StateDossier,
  p: Province
): { area: number; population: number; burgsCount: number } {
  const stat = d.provinceStats.get(p.i);
  if (stat) return { area: stat.area, population: stat.totalPop, burgsCount: stat.burgsCount };
  return {
    area: getArea(p.area || 0),
    population: getPeople(p.rural || 0, p.urban || 0),
    burgsCount: p.burgs?.length || 0
  };
}

export function collectProvinceGoodSummary(
  province: Province,
  cellGoodsMap: Map<number, Map<number, number>>
): ProvinceGoodSummary {
  const accounts = Accounts.ofProvince(province.i);
  const details = Accounts.getProvinceGoods(province.i) ?? [];
  const detailById = new Map(details.map(item => [item.goodId, item]));
  const deposits = cellGoodsMap.get(province.i);
  const seen = new Set<number>();

  for (const item of details) if (item.value > 0 || item.units > 0) seen.add(item.goodId);
  accounts?.output.forEach((value, gId) => {
    if (value > 0) seen.add(gId);
  });
  deposits?.forEach((count, gId) => {
    if (count > 0) seen.add(gId);
  });

  const items = Array.from(seen)
    .map(goodId => {
      const good = Goods.get(goodId);
      const detail = detailById.get(goodId);
      return {
        goodId,
        name: good?.name ?? `#${goodId}`,
        icon: good?.icon ?? "",
        unit: good?.unit ?? "",
        units: detail?.units || 0,
        value: detail?.value ?? (accounts?.output?.[goodId] || 0),
        ruralUnits: detail?.ruralUnits || 0,
        ruralValue: detail?.ruralValue || 0,
        urbanUnits: detail?.urbanUnits || 0,
        urbanValue: detail?.urbanValue || 0,
        depositCells: deposits?.get(goodId) || 0
      };
    })
    .sort((a, b) => b.value - a.value || b.units - a.units || b.depositCells - a.depositCells);

  return {
    items,
    ruralGoodsCount: items.filter(i => i.ruralUnits > 0 || i.ruralValue > 0).length,
    craftedGoodsCount: items.filter(i => i.urbanUnits > 0 || i.urbanValue > 0).length,
    totalValue: items.reduce((s, i) => s + i.value, 0),
    totalUnits: items.reduce((s, i) => s + i.units, 0)
  };
}

const fmtSigned = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${rn(Math.abs(v), 2)}`;
const fmtPct = (v: number | null | undefined, digits = 0) => (v == null ? "-" : `${rn(v * 100, digits)}%`);
const pdfSubtitle = () =>
  `${t("Map")}: ${options.map.lore.name || t("Fantasy Map")} | ${t("Currency")}: ${getMoneyUnit()}`;

const STRATA_LABELS: Record<SocialStratumId, () => string> = {
  peasants: () => t("Rural Peasantry"),
  artisans: () => t("Urban Laborers & Artisans"),
  merchants: () => t("Merchants & Burghers"),
  elites: () => t("Elites & Nobility")
};

function getFarmingTierLabel(avgDev: number | null): string | null {
  if (avgDev == null || avgDev <= 0) return null;
  if (avgDev >= PRODUCTION_METHOD_TIERS.mechanized) return t("Mechanized Farming");
  if (avgDev >= PRODUCTION_METHOD_TIERS.ironTools) return t("Iron Tools Farming");
  return t("Subsistence Farming");
}

function buildMainRows(d: StateDossier, compact: boolean): [string, string, string, string][] {
  const { state } = d;
  const capital = state.capital ? pack.burgs?.[state.capital] : undefined;
  const capitalName = capital && !capital.removed ? capital.name || t("None") : t("None");
  const areaUnit = getAreaUnit();
  const money = getMoneyUnit();
  const fmtPop = (v: number) => (compact ? si(v) : String(v));
  const fmtMoney = (v: number) => (compact ? `${si(v)} ${money}` : String(rn(v, 2)));

  const majCulture = d.majorityCulture ? `${d.majorityCulture.name} (${rn(d.majorityCulture.share, 1)}%)` : t("None");
  const cultureNote =
    d.majorityCulture && d.majorityCulture.name !== d.officialCultureName
      ? t("Official: {{- culture}}", { culture: d.officialCultureName })
      : t("Matches official state culture");
  const majReligion = d.majorityReligion
    ? `${d.majorityReligion.name} (${rn(d.majorityReligion.share, 1)}%)`
    : t("None");
  const prosperityText =
    d.accounts?.prosperity != null
      ? `${rn(d.accounts.prosperity * 100)}% (${PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(d.accounts.prosperity)]})`
      : "-";

  const rows: [string, string, string, string][] = [
    [t("Profile"), t("Full Name"), state.fullName || state.name, ""],
    [t("Profile"), t("Short Name"), state.name, ""],
    [
      t("Profile"),
      t("Government Form"),
      state.formName || state.form || "-",
      `${t("Expansionism")}: ${rn(state.expansionism ?? 1, 2)}`
    ],
    [t("Profile"), t("Type"), state.type || "Generic", ""],
    [t("Profile"), t("Capital"), capitalName, ""],
    [t("Profile"), t("Provinces"), String(d.provinces.length), `${t("Burgs")}: ${d.burgs.length}`],
    [
      t("Metrics"),
      t("Total Population"),
      fmtPop(d.totalPop),
      `${t("Rural")}: ${fmtPop(d.ruralPop)} | ${t("Urban")}: ${fmtPop(d.urbanPop)}`
    ],
    [
      t("Metrics"),
      t("Total Area"),
      `${compact ? si(d.totalArea) : rn(d.totalArea)} ${areaUnit}`,
      `${d.cells} ${t("cells")}`
    ],
    [t("Metrics"), t("Majority Culture"), majCulture, cultureNote],
    [t("Metrics"), t("Majority Religion"), majReligion, `${d.religions.length} ${t("religions present")}`],
    [
      t("Metrics"),
      t("Development"),
      d.avgDevelopment !== null ? String(rn(d.avgDevelopment, 1)) : "-",
      d.eraName || t("No development data")
    ],
    [
      t("Metrics"),
      t("Prosperity"),
      prosperityText,
      d.accounts ? `${t("GDP")}: ${fmtMoney(d.accounts.product)}` : t("Run economy for details")
    ],
    [
      t("Metrics"),
      t("Stability"),
      fmtPct(d.stability),
      d.corruption !== null ? `${t("Corruption")}: ${rn(d.corruption)}%` : t("No economy data")
    ],
    [t("Metrics"), t("Military"), fmtPop(d.military.totalTroops), `${d.military.regiments.length} ${t("regiments")}`]
  ];
  if (state.tags?.length) {
    rows.push([t("Profile"), t("Tags"), state.tags.join(", "), ""]);
  }
  return rows;
}

function exportMainCsv(d: StateDossier): void {
  const headers = ["Section", "Metric", "Value", "Notes"];
  Csv.download(`State ${d.state.name} Overview`, headers, buildMainRows(d, false));
}

function exportMainPdf(d: StateDossier): void {
  const fullName = d.state.fullName || d.state.name;
  const columns: PdfColumn[] = [
    { label: t("Section"), weight: 1.2 },
    { label: t("Metric"), weight: 1.8 },
    { label: t("Value"), weight: 1.8 },
    { label: t("Notes"), weight: 3.2 }
  ];
  const report: PdfTableReport = {
    title: `${t("State Overview")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("Population")}: ${si(d.totalPop)} | ${t("Area")}: ${si(d.totalArea)} ${getAreaUnit()} | ${t("Provinces")}: ${d.provinces.length}`,
    columns,
    rows: buildMainRows(d, true)
  };
  downloadTablePdf(`State - ${d.state.name} - Overview`, report);
}

function exportDemographicsCsv(d: StateDossier): void {
  const headers = [
    "Category",
    "Name",
    "Type / Details",
    "Population",
    "Share %",
    "Prevailed Regions",
    "Cells",
    "Notes"
  ];
  const rows: (string | number)[][] = [];
  for (const c of d.cultures) {
    const notes = [c.isOfficial ? t("Official") : "", c.parentName ? t("From {{- p}}", { p: c.parentName }) : ""]
      .filter(Boolean)
      .join("; ");
    rows.push([t("Culture"), c.name, c.type, c.population, rn(c.share, 1), c.prevailedRegions, c.cells, notes]);
  }
  for (const r of d.religions) {
    const typeForm = [r.type, r.form].filter(Boolean).join(" / ");
    rows.push([t("Religion"), r.name, typeForm, r.population, rn(r.share, 1), r.prevailedRegions, r.cells, ""]);
  }
  const strata = d.accounts?.strata;
  if (strata) {
    const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
    const totalIncome = Math.max(
      1,
      SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
    );
    SOCIAL_STRATA_IDS.forEach((id, idx) => {
      const s = strata.strata[id];
      const incShare = rn((s.income / totalIncome) * 100, 1);
      rows.push([
        t("Social Stratum"),
        STRATA_LABELS[id](),
        `${t("Wage")}: ${rn(s.wage, 3)} | ${t("Food Burden")}: ${rn(s.foodBurden * 100)}%`,
        headcounts[idx],
        incShare,
        "",
        "",
        `${t("Income")}: ${rn(s.income, 2)}`
      ]);
    });
    const tier = getFarmingTierLabel(d.avgDevelopment);
    rows.push([
      t("Inequality"),
      t("Summary"),
      tier ?? "",
      "",
      rn(strata.stapleAffordability * 100, 1),
      "",
      "",
      `Gini: ${rn(strata.gini, 2)}; Elite:Peasant: ${rn(strata.eliteToPeasantRatio, 1)}x; Liquidity: ${rn(strata.bankingLiquidity, 2)}`
    ]);
  }
  Csv.download(`State ${d.state.name} Demographics`, headers, rows);
}

function exportDemographicsPdf(d: StateDossier): void {
  const fullName = d.state.fullName || d.state.name;
  const totalRegions = d.provinces.length;
  const columns: PdfColumn[] = [
    { label: t("Category"), weight: 1.1 },
    { label: t("Name"), weight: 1.6 },
    { label: t("Details"), weight: 1.5 },
    { label: t("Population"), weight: 1.0, align: "right" },
    { label: t("Share"), weight: 0.9, align: "right" },
    { label: t("Regions"), weight: 0.8, align: "right" },
    { label: t("Notes"), weight: 2.2 }
  ];
  const rows: string[][] = [];
  for (const c of d.cultures) {
    const prevailed = totalRegions ? `${c.prevailedRegions} / ${totalRegions}` : String(c.prevailedRegions);
    const notes = [c.isOfficial ? t("Official") : "", c.parentName ? t("From {{- p}}", { p: c.parentName }) : ""]
      .filter(Boolean)
      .join(", ");
    rows.push([
      t("Culture"),
      c.name,
      c.type,
      si(c.population),
      `${rn(c.share, 1)}%`,
      prevailed,
      notes || `${c.cells} ${t("cells")}`
    ]);
  }
  for (const r of d.religions) {
    const prevailed = totalRegions ? `${r.prevailedRegions} / ${totalRegions}` : String(r.prevailedRegions);
    const typeForm = [r.type, r.form].filter(Boolean).join(" / ") || "-";
    rows.push([
      t("Religion"),
      r.name,
      typeForm,
      si(r.population),
      `${rn(r.share, 1)}%`,
      prevailed,
      `${r.cells} ${t("cells")}`
    ]);
  }
  const strata = d.accounts?.strata;
  if (strata) {
    const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
    const totalIncome = Math.max(
      1,
      SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
    );
    SOCIAL_STRATA_IDS.forEach((id, idx) => {
      const s = strata.strata[id];
      const incShare = rn((s.income / totalIncome) * 100, 1);
      rows.push([
        t("Stratum"),
        STRATA_LABELS[id](),
        `${t("Wage")} ${rn(s.wage, 2)}`,
        si(headcounts[idx]),
        `${incShare}%`,
        "-",
        `${t("Income")}: ${si(s.income)} | ${t("Food")}: ${rn(s.foodBurden * 100)}%`
      ]);
    });
    rows.push([
      t("Inequality"),
      t("Summary"),
      getFarmingTierLabel(d.avgDevelopment) ?? "-",
      "-",
      fmtPct(strata.stapleAffordability),
      "-",
      `Gini ${rn(strata.gini, 2)} | ${rn(strata.eliteToPeasantRatio, 1)}x | ${t("Liquidity")} ${si(strata.bankingLiquidity)}`
    ]);
  }

  const report: PdfTableReport = {
    title: `${t("Demographics Report")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("Population")}: ${si(d.totalPop)} | ${t("Cultures")}: ${d.cultures.length} | ${t("Religions")}: ${d.religions.length}`,
    columns,
    rows
  };
  downloadTablePdf(`State - ${d.state.name} - Demographics`, report);
}

function buildEconomicRows(d: StateDossier, compact: boolean): (string | number)[][] {
  const { accounts, worldAccounts, trade, state, stateId } = d;
  const { economy } = state;
  const num = (v: number) => (compact ? si(v) : rn(v, 2));
  const gdp = accounts?.product ?? 0;
  const worldGdp = worldAccounts?.product ?? 0;
  const worldShare = worldGdp > 0 ? rn((gdp / worldGdp) * 100, 1) : 0;
  const wealth = accounts?.wealth ?? 0;
  const tradeBalance = trade.exports - trade.imports;
  const treasury = economy?.treasury ?? 0;
  const burden = gdp > 0 && accounts ? rn((accounts.taxes / gdp) * 100, 1) : 0;
  const corrRate = d.corruption ?? 0;

  const rows: (string | number)[][] = [
    [
      t("Summary"),
      t("GDP (Product)"),
      accounts ? num(gdp) : "-",
      accounts ? `${worldShare}%` : "-",
      "",
      "",
      `${t("Rural")}: ${accounts ? num(accounts.rural) : "-"} | ${t("Craft")}: ${accounts ? num(accounts.manufacturing) : "-"} | ${t("Trade")}: ${accounts ? num(accounts.trade) : "-"}`
    ],
    [
      t("Summary"),
      t("Wealth / Person"),
      accounts ? rn(wealth, 2) : "-",
      accounts ? num(accounts.taxes) : "-",
      `${burden}%`,
      "",
      t("Taxes and share of GDP")
    ],
    [
      t("Summary"),
      t("Day Balance"),
      num(treasury),
      fmtPct(d.stability),
      `${rn(corrRate)}%`,
      "",
      `${t("Stability")} | ${t("Corruption")}`
    ],
    [
      t("Summary"),
      t("Trade Balance"),
      compact ? fmtSigned(tradeBalance) : rn(tradeBalance, 2),
      num(trade.exports),
      num(trade.imports),
      "",
      `${t("Exports")} | ${t("Imports")}`
    ],
    [
      t("Summary"),
      t("Prosperity"),
      fmtPct(accounts?.prosperity),
      d.avgDevelopment !== null ? rn(d.avgDevelopment, 1) : "-",
      "",
      "",
      d.eraName || ""
    ]
  ];

  const doctrineId = economy?.doctrine;
  const doctrineInfo = doctrineId && isEconomicDoctrine(doctrineId) ? ECONOMIC_DOCTRINES[doctrineId] : null;
  if (doctrineInfo) {
    rows.push([t("Summary"), t("Doctrine"), doctrineInfo.name(), "", "", "", formatDoctrineEffects(doctrineInfo.id)]);
  }
  const unionInfo = TradeDiplomacy.getStateUnion(stateId);
  if (unionInfo) {
    rows.push([
      t("Summary"),
      t("Customs Union"),
      unionInfo.name,
      `${rn(unionInfo.externalTariff * 100, 1)}%`,
      "",
      "",
      `${TradeDiplomacy.getUnionMembers(unionInfo.id).length} ${t("members")}`
    ]);
  }
  const infra = Infrastructure.getStateSummary(stateId);
  rows.push([
    t("Summary"),
    t("Infrastructure"),
    infra.rating,
    `${rn(infra.provision * 100)}%`,
    "",
    "",
    `${t("Rural")} +${infra.ruralBonusPct}% | ${t("Craft")} +${infra.craftBonusPct}% | ${t("Roads")} ${infra.roadCells}`
  ]);
  const dep = accounts ? TradeDependency.ofState(stateId) : null;
  if (dep) {
    rows.push([
      t("Summary"),
      t("Trade Dependency"),
      `${dep.index} / 100`,
      dep.tierLabel,
      "",
      "",
      dep.topLeveragePartner
        ? `${dep.topLeveragePartner.name} (${dep.topLeveragePartner.leverageScore})`
        : t("Self-sufficient")
    ]);
  }

  const budgetData = Accounts.getBudget(stateId);
  const subsidyShare = getTotalSubsidyShare(economy?.subsidies);
  rows.push(
    [
      t("Tax & Budget"),
      t("Sales Tax"),
      `${rn((economy?.salesTax || 0) * 100, 1)}%`,
      num(budgetData.salesTax),
      "",
      "",
      ""
    ],
    [
      t("Tax & Budget"),
      t("Land Tax"),
      `${rn((economy?.landTax || 0) * 100, 1)}%`,
      num(budgetData.landTax || 0),
      "",
      "",
      ""
    ],
    [
      t("Tax & Budget"),
      t("Export Duty"),
      `${rn((economy?.exportDuty || 0) * 100, 1)}%`,
      num(budgetData.exportDuties || 0),
      "",
      "",
      ""
    ],
    [
      t("Tax & Budget"),
      t("Transit Toll"),
      `${rn((economy?.transitToll || 0) * 100, 1)}%`,
      num(budgetData.transitTolls || 0),
      "",
      "",
      ""
    ],
    [
      t("Tax & Budget"),
      t("Poll Tax"),
      `${rn(economy?.pollTax || 0, 2)}`,
      num(budgetData.pollTax),
      "",
      "",
      t("per head")
    ],
    [
      t("Tax & Budget"),
      t("Market License Fee"),
      `${rn(economy?.marketFee || 0, 1)}`,
      num(budgetData.marketFees),
      "",
      "",
      ""
    ],
    [t("Tax & Budget"), t("Import Tariffs"), "", num(budgetData.tariffs), "", "", ""],
    [
      t("Tax & Budget"),
      t("Total Collected"),
      num(economy?.collected ?? 0),
      num(treasury),
      "",
      "",
      t("Collected | Day Balance")
    ]
  );
  for (const exp of EXPENSES) {
    rows.push([
      t("Tax & Budget"),
      EXPENSE_LABELS[exp],
      `${economy?.budget?.[exp] ?? 0}%`,
      num(-(economy?.spent?.[exp] ?? 0)),
      "",
      "",
      t("Expense")
    ]);
  }
  if (subsidyShare > 0 || (budgetData.subsidies || 0) > 0) {
    rows.push([
      t("Tax & Budget"),
      t("Sector Subsidies"),
      `${subsidyShare}%`,
      num(-(budgetData.subsidies || 0)),
      "",
      "",
      ""
    ]);
  }

  const strata = accounts?.strata;
  if (strata) {
    const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
    const totalIncome = Math.max(
      1,
      SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
    );
    SOCIAL_STRATA_IDS.forEach((id, idx) => {
      const s = strata.strata[id];
      rows.push([
        t("Social Strata"),
        STRATA_LABELS[id](),
        compact ? si(headcounts[idx]) : headcounts[idx],
        num(s.income),
        rn(s.wage, 3),
        `${rn((s.income / totalIncome) * 100, 1)}%`,
        `${t("Food Burden")}: ${rn(s.foodBurden * 100)}%`
      ]);
    });
    rows.push([
      t("Social Strata"),
      t("Inequality Summary"),
      `Gini ${rn(strata.gini, 2)}`,
      `${rn(strata.eliteToPeasantRatio, 1)}x`,
      fmtPct(strata.stapleAffordability),
      num(strata.bankingLiquidity),
      t("Gini | Elite:Peasant | Affordability | Liquidity")
    ]);
  }

  for (const g of d.stateGoods) {
    rows.push([
      t("Good"),
      g.name,
      `${rn(g.totalUnits, 1)}${g.unit ? ` ${g.unit}` : ""}`,
      num(g.totalValue),
      num(g.exportedValue),
      num(g.importedValue),
      `${t("Rural")}: ${num(g.ruralValue)} | ${t("Craft")}: ${num(g.urbanValue)}`
    ]);
  }

  const partners = Array.from(trade.partners.entries())
    .map(([partnerId, row]) => ({
      name: pack.states[partnerId]?.name || t("Neutrals"),
      exports: row.exports,
      imports: row.imports,
      balance: row.exports - row.imports,
      volume: row.exports + row.imports
    }))
    .sort((a, b) => b.volume - a.volume);
  for (const p of partners) {
    rows.push([
      t("Trade Partner"),
      p.name,
      num(p.exports),
      num(p.imports),
      num(p.volume),
      compact ? fmtSigned(p.balance) : rn(p.balance, 2),
      ""
    ]);
  }

  for (const m of d.markets) {
    const center = pack.burgs[m.centerBurgId]?.name || "";
    const stocked = Object.entries(m.goods ?? {})
      .filter(([, mg]) => mg.stock > 0)
      .sort((a, b) => b[1].stock * b[1].price - a[1].stock * a[1].price);
    const topGoods = stocked
      .slice(0, 3)
      .map(([gId, mg]) => `${Goods.get(+gId)?.name ?? `#${gId}`} (${rn(mg.stock, 1)})`)
      .join(", ");
    rows.push([
      t("Market"),
      Markets.getName(m),
      center || "-",
      `${rn(Markets.getMarginRate(m) * 100, 1)}%`,
      m.rural ? num(m.rural.earned) : "-",
      String(stocked.length),
      topGoods
    ]);
  }

  for (const cp of Chokepoints.ofState(stateId, 10)) {
    rows.push([
      t("Chokepoint"),
      cp.name,
      CHOKEPOINT_KIND_LABELS[cp.kind](),
      num(cp.tradeValue),
      `${cp.worldShare}%`,
      cp.transitTollRevenue > 0 ? num(cp.transitTollRevenue) : "-",
      ""
    ]);
  }

  return rows;
}

function exportEconomicCsv(d: StateDossier): void {
  const headers = ["Section", "Item", "Primary", "Secondary", "Tertiary", "Balance / Share", "Details"];
  Csv.download(`State ${d.state.name} Economic`, headers, buildEconomicRows(d, false));
}

function exportEconomicPdf(d: StateDossier): void {
  const fullName = d.state.fullName || d.state.name;
  const columns: PdfColumn[] = [
    { label: t("Section"), weight: 1.1 },
    { label: t("Item"), weight: 1.6 },
    { label: t("Primary"), weight: 1.1, align: "right" },
    { label: t("Secondary"), weight: 1.1, align: "right" },
    { label: t("Tertiary"), weight: 1.1, align: "right" },
    { label: t("Share / Net"), weight: 1.1, align: "right" },
    { label: t("Details"), weight: 2.3 }
  ];
  const gdp = d.accounts?.product ?? 0;
  const balance = d.trade.exports - d.trade.imports;
  const report: PdfTableReport = {
    title: `${t("Economic Report")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("GDP")}: ${si(gdp)} | ${t("Prosperity")}: ${fmtPct(d.accounts?.prosperity)} | ${t("Trade Balance")}: ${fmtSigned(balance)}`,
    columns,
    rows: buildEconomicRows(d, true).map(r => r.map(v => (v === "" ? "-" : String(v))))
  };
  downloadTablePdf(`State - ${d.state.name} - Economic`, report);
}

function buildGeographyRows(d: StateDossier, compact: boolean): (string | number)[][] {
  const { geography } = d;
  const areaUnit = getAreaUnit();
  const coastVal = geography.coastalCells > 0 ? getDistance(geography.coastlineRaw) : t("Landlocked");
  const tempVal = geography.avgTemp !== null ? convertTemperature(geography.avgTemp) : "-";
  const tempRange =
    geography.minTemp !== null && geography.maxTemp !== null
      ? `${convertTemperature(geography.minTemp)} - ${convertTemperature(geography.maxTemp)}`
      : "";
  const precVal = geography.avgPrec !== null ? `${rn(geography.avgPrec * 100)} mm` : "-";
  const precRange =
    geography.minPrec !== null && geography.maxPrec !== null
      ? `${rn(geography.minPrec * 100)}-${rn(geography.maxPrec * 100)} mm`
      : "";
  const elevVal = geography.avgHeight !== null ? getHeight(geography.avgHeight) : "-";
  const elevRange =
    geography.minHeight !== null && geography.maxHeight !== null
      ? `${getHeight(geography.minHeight)} - ${getHeight(geography.maxHeight)}`
      : "";
  const lowlandShare = Math.max(0, 100 - geography.highlandShare - geography.mountainShare);

  const rows: (string | number)[][] = [
    [t("Summary"), t("Territory Area"), areaUnit, compact ? si(d.totalArea) : rn(d.totalArea), "100%", d.cells, ""],
    [
      t("Summary"),
      t("Coastline & Ports"),
      t("Coastline"),
      coastVal,
      "",
      geography.coastalCells,
      `${geography.portCount} ${t("ports")}`
    ],
    [t("Summary"), t("Temperature"), t("Climate"), tempVal, "", "", tempRange],
    [t("Summary"), t("Precipitation"), t("Climate"), precVal, "", "", precRange],
    [t("Summary"), t("Elevation"), t("Relief"), elevVal, "", "", elevRange],
    [
      t("Summary"),
      t("Terrain Profile"),
      t("Relief"),
      "",
      `${rn(lowlandShare, 1)}% / ${rn(geography.highlandShare, 1)}% / ${rn(geography.mountainShare, 1)}%`,
      "",
      t("Lowlands / Highlands / Mountains")
    ]
  ];

  for (const b of geography.biomes) {
    rows.push([
      t("Biome"),
      b.name,
      t("Biome"),
      compact ? `${si(b.area)} ${areaUnit}` : rn(b.area),
      `${rn(b.share, 1)}%`,
      b.cells,
      `${t("Habitability")}: ${b.habitability}%`
    ]);
  }
  for (const r of geography.rivers) {
    rows.push([
      t("River"),
      r.name,
      r.type || "-",
      getDistance(r.length),
      `${rn(r.discharge)} m3/s`,
      r.cellsInState,
      `${t("Width")}: ${rn(r.width, 2)}`
    ]);
  }
  return rows;
}

function exportGeographicalCsv(d: StateDossier): void {
  const areaUnit = getAreaUnit();
  const headers = ["Section", "Name", "Type", `Measure (${areaUnit} / Dist)`, "Share % / Flow", "Cells", "Details"];
  Csv.download(`State ${d.state.name} Geography`, headers, buildGeographyRows(d, false));
}

function exportGeographicalPdf(d: StateDossier): void {
  const fullName = d.state.fullName || d.state.name;
  const columns: PdfColumn[] = [
    { label: t("Section"), weight: 1.0 },
    { label: t("Name"), weight: 1.7 },
    { label: t("Type"), weight: 1.2 },
    { label: t("Measure"), weight: 1.3, align: "right" },
    { label: t("Share / Flow"), weight: 1.1, align: "right" },
    { label: t("Cells"), weight: 0.8, align: "right" },
    { label: t("Details"), weight: 2.2 }
  ];
  const report: PdfTableReport = {
    title: `${t("Geographical Report")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("Area")}: ${si(d.totalArea)} ${getAreaUnit()} | ${t("Biomes")}: ${d.geography.biomes.length} | ${t("Rivers")}: ${d.geography.rivers.length}`,
    columns,
    rows: buildGeographyRows(d, true).map(r => r.map(v => (v === "" ? "-" : String(v))))
  };
  downloadTablePdf(`State - ${d.state.name} - Geography`, report);
}

function exportDiplomacyCsv(d: StateDossier): void {
  if (!d.diplomacy.rows.length) {
    tip(t("No diplomatic relations to export"), false, "warn");
    return;
  }
  const headers = [
    "State Id",
    "State",
    "Form",
    "Relation",
    "Trade Status",
    "Cultural Kinship",
    "Population",
    "GDP",
    "Troops"
  ];
  const rows = d.diplomacy.rows.map(r => [
    r.stateId,
    r.fullName,
    r.form,
    RELATIONS[r.relation]?.label || r.relation,
    r.tradeStatus,
    kinshipLabel(r.kinship),
    r.population,
    r.gdp !== null ? rn(r.gdp, 2) : "",
    r.troops
  ]);
  Csv.download(`State ${d.state.name} Diplomacy`, headers, rows);
}

function exportDiplomacyPdf(d: StateDossier): void {
  if (!d.diplomacy.rows.length) {
    tip(t("No diplomatic relations to export"), false, "warn");
    return;
  }
  const fullName = d.state.fullName || d.state.name;
  const columns: PdfColumn[] = [
    { label: t("State"), weight: 1.8 },
    { label: t("Form"), weight: 1.2 },
    { label: t("Relation"), weight: 1.0 },
    { label: t("Trade"), weight: 1.2 },
    { label: t("Kinship"), weight: 1.1 },
    { label: t("Population"), weight: 1.0, align: "right" },
    { label: t("GDP"), weight: 1.0, align: "right" },
    { label: t("Troops"), weight: 0.9, align: "right" }
  ];
  const rows = d.diplomacy.rows.map(r => [
    r.fullName,
    r.form || "-",
    RELATIONS[r.relation]?.label || r.relation,
    r.tradeStatus || "-",
    kinshipLabel(r.kinship),
    si(r.population),
    r.gdp !== null ? si(r.gdp) : "-",
    si(r.troops)
  ]);
  const report: PdfTableReport = {
    title: `${t("Diplomacy Report")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("States")}: ${d.diplomacy.rows.length}`,
    columns,
    rows
  };
  downloadTablePdf(`State - ${d.state.name} - Diplomacy`, report);
}

function buildMilitaryRows(d: StateDossier, compact: boolean): (string | number)[][] {
  const { military, state, totalPop } = d;
  const mobilization = totalPop > 0 ? rn((military.totalTroops / totalPop) * 100, 2) : 0;
  const spentMil = state.economy?.spent?.military ?? 0;
  const budgetPct = state.economy?.budget?.military ?? 0;

  const rows: (string | number)[][] = [
    [
      t("Summary"),
      t("Total Forces"),
      "",
      compact ? si(military.totalTroops) : military.totalTroops,
      `${mobilization}%`,
      "",
      t("of population")
    ],
    [
      t("Summary"),
      t("Regiments"),
      "",
      military.regiments.length,
      `${military.landRegiments} / ${military.navalRegiments}`,
      "",
      t("Land / Naval")
    ],
    [
      t("Summary"),
      t("Military Budget"),
      `${budgetPct}%`,
      compact ? si(spentMil) : rn(spentMil, 2),
      "",
      "",
      t("Daily spend")
    ],
    [t("Summary"), t("Upkeep Effectiveness"), "", "", `${rn(military.upkeep * 100)}%`, "", t("Supply readiness")]
  ];

  for (const u of military.units) {
    rows.push([
      t("Unit Type"),
      u.name,
      t("Unit"),
      compact ? si(u.troops) : u.troops,
      `${rn(u.share, 1)}%`,
      "",
      `${u.regiments} ${t("regiments")}`
    ]);
  }
  for (const { regiment, troops, location, unitsText } of military.regiments) {
    rows.push([
      t("Regiment"),
      regiment.name,
      regiment.n ? t("Naval") : t("Land"),
      compact ? si(troops) : troops,
      "1",
      unitsText || "-",
      location
    ]);
  }
  return rows;
}

function exportMilitaryCsv(d: StateDossier): void {
  const headers = ["Section", "Name", "Type", "Troops", "Share % / Regiments", "Composition", "Location / Details"];
  Csv.download(`State ${d.state.name} Military`, headers, buildMilitaryRows(d, false));
}

function exportMilitaryPdf(d: StateDossier): void {
  const fullName = d.state.fullName || d.state.name;
  const columns: PdfColumn[] = [
    { label: t("Section"), weight: 1.0 },
    { label: t("Name"), weight: 1.6 },
    { label: t("Type"), weight: 0.9 },
    { label: t("Troops"), weight: 1.0, align: "right" },
    { label: t("Share / Reg."), weight: 1.0, align: "right" },
    { label: t("Composition"), weight: 2.2 },
    { label: t("Location / Details"), weight: 1.8 }
  ];
  const report: PdfTableReport = {
    title: `${t("Military Report")}: ${fullName}`,
    subtitle: pdfSubtitle(),
    summary: `${t("Forces")}: ${si(d.military.totalTroops)} | ${t("Regiments")}: ${d.military.regiments.length} | ${t("Upkeep")}: ${rn(d.military.upkeep * 100)}%`,
    columns,
    rows: buildMilitaryRows(d, true).map(r => r.map(v => (v === "" ? "-" : String(v))))
  };
  downloadTablePdf(`State - ${d.state.name} - Military`, report);
}

export function exportRegionsCsv(d: StateDossier, subtab: RegionsSubtab): void {
  const stateName = d.state.name;
  if (subtab === "burgs") {
    if (!d.burgs.length) {
      tip(t("No burgs to export"), false, "warn");
      return;
    }
    const headers = [
      "Id",
      "Burg",
      "Province",
      "Tier",
      "Population",
      "Market",
      "Industry",
      "Product",
      "Trade Sales",
      "Trade Purchases",
      "Prosperity %"
    ];
    const rows = d.burgs.map(b => [
      b.id,
      b.name,
      b.provinceName,
      b.group,
      b.population,
      b.marketName,
      b.craftedGoods.map(g => `${g.name} (${rn(g.units, 1)})`).join("; "),
      rn(b.product, 2),
      rn(b.tradeSales, 2),
      rn(b.tradePurchases, 2),
      b.prosperity !== null ? rn(b.prosperity * 100, 1) : ""
    ]);
    Csv.download(`${stateName} Burgs`, headers, rows);
    return;
  }

  if (!d.provinces.length) {
    tip(t("No provinces to export"), false, "warn");
    return;
  }
  if (subtab === "economy") {
    const headers = [
      "Id",
      "Province",
      "Population",
      "GDP",
      "Wealth",
      "Rural",
      "Craft",
      "Margin",
      "Taxes",
      "Prosperity %",
      "Stability %"
    ];
    const rows = d.provinces.map(p => {
      const acc = Accounts.ofProvince(p.i);
      const tx = acc ? acc.taxes.salesTax + acc.taxes.tariffs + acc.taxes.pollTax + acc.taxes.marketFees : null;
      const stab = Stability.getProvince(p.i)?.stability ?? null;
      return [
        p.i,
        p.name,
        getProvinceMetrics(d, p).population,
        acc ? rn(acc.product, 2) : "",
        acc ? rn(acc.wealth, 2) : "",
        acc ? rn(acc.rural, 2) : "",
        acc ? rn(acc.manufacturing, 2) : "",
        acc ? rn(acc.trade, 2) : "",
        tx !== null ? rn(tx, 2) : "",
        acc?.prosperity != null ? rn(acc.prosperity * 100, 1) : "",
        stab !== null ? rn(stab * 100, 1) : ""
      ];
    });
    Csv.download(`Provinces ${stateName} Economics`, headers, rows);
    return;
  }

  if (subtab === "goods") {
    const headers = ["Id", "Province", "Burgs", "Goods", "Units", "Output Value", "All Goods"];
    const rows = d.provinces.map(p => {
      const summary = collectProvinceGoodSummary(p, d.provinceCellGoods);
      return [
        p.i,
        p.name,
        getProvinceMetrics(d, p).burgsCount,
        summary.items.length,
        rn(summary.totalUnits, 2),
        rn(summary.totalValue, 2),
        summary.items.map(i => `${i.name}: ${rn(i.units, 1)} (${rn(i.value, 2)})`).join("; ")
      ];
    });
    Csv.download(`Provinces ${stateName} Goods`, headers, rows);
    return;
  }

  if (subtab === "trade") {
    const headers = ["Id", "Province", "Exports", "Imports", "Balance", "Margin", "Partners"];
    const rows = d.provinces.map(p => {
      const acc = Accounts.ofProvince(p.i);
      const tr = Accounts.getProvinceTrade(p.i);
      const partners = tr
        ? Array.from(tr.partners.entries())
            .map(
              ([id, r]) =>
                `${id ? pack.provinces[id]?.name || `#${id}` : t("Wildlands")} (+${rn(r.exports, 2)}/-${rn(r.imports, 2)})`
            )
            .join("; ")
        : "";
      return [
        p.i,
        p.name,
        tr ? rn(tr.exports, 2) : "",
        tr ? rn(tr.imports, 2) : "",
        tr ? rn(tr.exports - tr.imports, 2) : "",
        acc ? rn(acc.trade, 2) : "",
        partners
      ];
    });
    Csv.download(`Provinces ${stateName} Trade`, headers, rows);
    return;
  }

  const areaUnit = getAreaUnit();
  const headers = ["Id", "Province", "Form", "Capital", `Area ${areaUnit}`, "Population", "Burgs"];
  const rows = d.provinces.map(p => {
    const m = getProvinceMetrics(d, p);
    return [
      p.i,
      p.name,
      p.formName || "",
      p.burg ? pack.burgs?.[p.burg]?.name || "" : "",
      rn(m.area),
      m.population,
      m.burgsCount
    ];
  });
  Csv.download(`Provinces ${stateName}`, headers, rows);
}

export function exportRegionsPdf(d: StateDossier, mode: RegionsSubtab): void {
  if (mode === "burgs") {
    if (!d.burgs.length) {
      tip(t("No burgs to export"), false, "warn");
      return;
    }
    const columns: PdfColumn[] = [
      { label: t("Burg"), weight: 1.6 },
      { label: t("Province"), weight: 1.4 },
      { label: t("Tier"), weight: 0.9 },
      { label: t("Population"), weight: 1.0, align: "right" },
      { label: t("Market"), weight: 1.3 },
      { label: t("Industry"), weight: 2.2 },
      { label: t("Product"), weight: 0.9, align: "right" },
      { label: t("Prosperity"), weight: 0.9, align: "right" }
    ];
    const rows = d.burgs.map(b => [
      b.name,
      b.provinceName || "-",
      b.group || "-",
      si(b.population),
      b.marketName || "-",
      b.craftedGoods.map(g => `${g.name} (${rn(g.units, 1)})`).join(", ") || "-",
      b.product > 0 ? si(b.product) : "-",
      fmtPct(b.prosperity)
    ]);
    downloadTablePdf(`Burgs - ${d.state.name}`, {
      title: `${t("Burgs Report")}: ${d.state.fullName || d.state.name}`,
      subtitle: pdfSubtitle(),
      summary: `${t("Burgs")}: ${d.burgs.length} | ${t("Urban Population")}: ${si(d.urbanPop)}`,
      columns,
      rows
    });
    return;
  }

  if (!d.provinces.length) {
    tip(t("No provinces to export"), false, "warn");
    return;
  }
  const modeLabel = REGIONS_SUBTABS.find(s => s.id === mode)?.label() ?? t("General");
  const unit = getAreaUnit();

  let columns: PdfColumn[];
  let rows: string[][];
  if (mode === "economy") {
    columns = [
      { label: t("Province"), weight: 2 },
      { label: t("Population"), weight: 1.1, align: "right" },
      { label: t("GDP"), weight: 1.1, align: "right" },
      { label: t("Wealth"), weight: 1, align: "right" },
      { label: t("Rural"), weight: 1, align: "right" },
      { label: t("Craft"), weight: 1, align: "right" },
      { label: t("Margin"), weight: 1, align: "right" },
      { label: t("Prosperity"), weight: 1, align: "right" },
      { label: t("Stability"), weight: 1, align: "right" }
    ];
    rows = d.provinces.map(p => {
      const acc = Accounts.ofProvince(p.i);
      const stab = Stability.getProvince(p.i)?.stability ?? null;
      return [
        p.name,
        si(getProvinceMetrics(d, p).population),
        acc ? si(acc.product) : "-",
        acc ? String(rn(acc.wealth, 2)) : "-",
        acc ? si(acc.rural) : "-",
        acc ? si(acc.manufacturing) : "-",
        acc ? si(acc.trade) : "-",
        fmtPct(acc?.prosperity),
        fmtPct(stab)
      ];
    });
  } else if (mode === "goods") {
    columns = [
      { label: t("Province"), weight: 1.8 },
      { label: t("Burgs"), weight: 0.7, align: "right" },
      { label: t("Goods"), weight: 0.7, align: "right" },
      { label: t("Output"), weight: 1.1, align: "right" },
      { label: t("All Goods"), weight: 4.5 }
    ];
    rows = d.provinces.map(p => {
      const summary = collectProvinceGoodSummary(p, d.provinceCellGoods);
      return [
        p.name,
        String(getProvinceMetrics(d, p).burgsCount),
        String(summary.items.length),
        summary.totalValue > 0 ? si(summary.totalValue) : "-",
        summary.items.map(i => `${i.name} ${rn(i.units, 1)} (${si(i.value)})`).join(", ") || "-"
      ];
    });
  } else if (mode === "trade") {
    columns = [
      { label: t("Province"), weight: 1.8 },
      { label: t("Exports"), weight: 1.1, align: "right" },
      { label: t("Imports"), weight: 1.1, align: "right" },
      { label: t("Balance"), weight: 1.2, align: "right" },
      { label: t("Partners"), weight: 3.5 }
    ];
    rows = d.provinces.map(p => {
      const tr = Accounts.getProvinceTrade(p.i);
      const partners = tr?.partners.size
        ? Array.from(tr.partners.entries())
            .slice(0, 4)
            .map(
              ([id, r]) =>
                `${id ? pack.provinces[id]?.name || `#${id}` : t("Wildlands")} (+${si(r.exports)}/-${si(r.imports)})`
            )
            .join(", ")
        : "-";
      return [
        p.name,
        tr ? si(tr.exports) : "-",
        tr ? si(tr.imports) : "-",
        tr ? fmtSigned(tr.exports - tr.imports) : "-",
        partners
      ];
    });
  } else {
    columns = [
      { label: t("Province"), weight: 2 },
      { label: t("Form"), weight: 1.5 },
      { label: t("Capital"), weight: 1.6 },
      { label: t("Burgs"), weight: 0.8, align: "right" },
      { label: `${t("Area")} (${unit})`, weight: 1.2, align: "right" },
      { label: t("Population"), weight: 1.3, align: "right" },
      { label: t("Prosperity"), weight: 1, align: "right" }
    ];
    rows = d.provinces.map(p => {
      const m = getProvinceMetrics(d, p);
      return [
        p.name,
        p.formName || "-",
        p.burg ? pack.burgs?.[p.burg]?.name || "-" : "-",
        String(m.burgsCount),
        si(m.area),
        si(m.population),
        fmtPct(Accounts.ofProvince(p.i)?.prosperity)
      ];
    });
  }

  downloadTablePdf(`Provinces - ${d.state.name} - ${modeLabel}`, {
    title: `${t("Provinces Report")}: ${d.state.fullName || d.state.name} - ${modeLabel}`,
    subtitle: pdfSubtitle(),
    summary: `${t("Provinces")}: ${d.provinces.length} | ${t("Population")}: ${si(d.totalPop)}`,
    columns,
    rows
  });
}

export function exportStateTabCsv(d: StateDossier, tab: StateOverviewTab, regionsSubtab: RegionsSubtab): void {
  const exporters: Record<Exclude<StateOverviewTab, "regions">, (dossier: StateDossier) => void> = {
    main: exportMainCsv,
    demographics: exportDemographicsCsv,
    economic: exportEconomicCsv,
    geographical: exportGeographicalCsv,
    diplomacy: exportDiplomacyCsv,
    military: exportMilitaryCsv
  };
  if (tab === "regions") exportRegionsCsv(d, regionsSubtab);
  else exporters[tab](d);
}

export function exportStateTabPdf(d: StateDossier, tab: StateOverviewTab, regionsSubtab: RegionsSubtab): void {
  const exporters: Record<Exclude<StateOverviewTab, "regions">, (dossier: StateDossier) => void> = {
    main: exportMainPdf,
    demographics: exportDemographicsPdf,
    economic: exportEconomicPdf,
    geographical: exportGeographicalPdf,
    diplomacy: exportDiplomacyPdf,
    military: exportMilitaryPdf
  };
  if (tab === "regions") exportRegionsPdf(d, regionsSubtab);
  else exporters[tab](d);
}
