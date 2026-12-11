import { getProvinceStatusDef, PROVINCE_CHARTER_CATALOG } from "@/data/autonomy";
import { PRODUCTION_METHOD_TIERS } from "@/data/development";
import {
  CASUS_BELLI_CATALOG,
  CRISIS_CATALOG,
  POWER_BLOC_CATALOG,
  RELATIONS,
  SUBJECT_TIERS,
  TREATY_CATALOG
} from "@/data/diplomacy";
import {
  ECONOMIC_DOCTRINES,
  formatDoctrineEffects,
  getTotalSubsidyShare,
  isEconomicDoctrine
} from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { EXPENSE_LABELS, PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import { getLawOption, LAW_CATEGORIES, LAW_CATEGORY_IDS, LAW_GROUPS } from "@/data/laws";
import {
  CABINET_ROLE_CATALOG,
  CONSTITUTION_PILLARS,
  ESTATE_CATALOG,
  getPillarOption,
  PRIVILEGE_CATALOG,
  RULER_TRAIT_CATALOG
} from "@/data/politics";
import { GOVERNOR_TRAIT_CATALOG, REGION_DIRECTIVE_CATALOG, STRUCTURE_CENTRALIZATION_MODS } from "@/data/regions";
import { Accounts } from "@/model/economy/accounts";
import { CHOKEPOINT_KIND_LABELS, Chokepoints } from "@/model/economy/chokepoints";
import { SOCIAL_STRATA_IDS } from "@/model/economy/demand";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Infrastructure } from "@/model/economy/infrastructure";
import { Markets } from "@/model/economy/markets-generator";
import { Prosperity } from "@/model/economy/prosperity";
import { ANNUAL_GDP_DAYS } from "@/model/economy/simulation";
import { SocialStrata } from "@/model/economy/social-strata";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Autonomy } from "@/model/political/autonomy";
import { computeLawModifiers, getLawDoctrineSynergy } from "@/model/political/law-modifiers";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import type { Province } from "@/model/political/provinces-generator";
import { Regions } from "@/model/political/regions";
import { Stability } from "@/model/political/stability";
import { formatUnitCasualtiesBreakdown, formatWarCasualties, getWarCasualtyTotals } from "@/model/political/warfare";
import {
  composeReligionCreed,
  ensureReligionTheology,
  getReligionById,
  getStateReligionEffects
} from "@/model/society/religion-modifiers";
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
import {
  downloadReportPdf,
  type PdfColumn,
  type PdfReportBar,
  type PdfReportBlock,
  type PdfReportDocument,
  type PdfReportSparkline
} from "@/services/io/pdf";
import type { SocialStratumId } from "@/types/economy";
import type { StateStructureType } from "@/types/politics";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { rn, si } from "@/utils/number-utils";
import type { ProvinceGoodSummary, RegionsSubtab, StateDossier, StateOverviewTab } from "./state-overview";

export const REGIONS_SUBTABS: { id: RegionsSubtab; label: () => string }[] = [
  { id: "general", label: () => t("General") },
  { id: "macroRegions", label: () => t("Macro-Regions") },
  { id: "autonomy", label: () => t("Autonomy & Charters") },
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

const UNIT_CHART_COLORS = ["#4a7ac0", "#c97b36", "#5c9452", "#9e5398", "#c24b4b", "#3c9a9b"];
const fmtSigned = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${rn(Math.abs(v), 2)}`;
const fmtPct = (v: number | null | undefined, digits = 0) => (v == null ? "-" : `${rn(v * 100, digits)}%`);
const pdfSubtitle = () =>
  `${t("Map")}: ${options.map.lore.name || t("Fantasy Map")} | ${t("Currency")}: ${getMoneyUnit()}`;

function reportMetaRight(d: StateDossier): string {
  const cal = options.map.lore?.calendar;
  const yearPart = cal?.year ? `${cal.year}${cal.eraShort ? ` ${cal.eraShort}` : ""}` : "";
  const form = d.state.formName || d.state.form || t("State");
  return yearPart ? `${form} | ${yearPart}` : form;
}

function makeReportBase(
  d: StateDossier,
  kicker: string,
  title: string,
  blocks: PdfReportBlock[],
  orientation: "portrait" | "landscape" = "portrait"
): PdfReportDocument {
  return {
    title,
    kicker,
    subtitle: pdfSubtitle(),
    metaRight: reportMetaRight(d),
    accentColor: d.state.color || "#3d3b4d",
    orientation,
    footerLeft: `${d.state.fullName || d.state.name} - ${options.map.lore.name || t("Fantasy Map")}`,
    blocks
  };
}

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
  const capital = d.state.capital ? pack.burgs?.[d.state.capital] : undefined;
  const capitalName = capital && !capital.removed ? capital.name || t("None") : t("None");
  const areaUnit = getAreaUnit();
  const money = getMoneyUnit();
  const ruralPct = d.totalPop > 0 ? rn((d.ruralPop / d.totalPop) * 100, 1) : 0;
  const urbanPct = d.totalPop > 0 ? rn((d.urbanPop / d.totalPop) * 100, 1) : 0;
  const prosperityPct = d.accounts?.prosperity ?? null;
  const prosperityText =
    prosperityPct != null
      ? `${rn(prosperityPct * 100)}% (${PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(prosperityPct)]})`
      : "-";
  const gdp = d.accounts?.product ?? 0;

  const majCulture = d.majorityCulture ? `${d.majorityCulture.name} (${rn(d.majorityCulture.share, 1)}%)` : t("None");
  const majReligion = d.majorityReligion
    ? `${d.majorityReligion.name} (${rn(d.majorityReligion.share, 1)}%)`
    : t("None");

  const execSummary = t(
    "{{- state}} is a {{form}} spanning {{area}} across {{provinces}} provinces and {{burgs}} burgs, governed from {{capital}}. Its population of {{pop}} is {{urban}}% urbanized, with {{- culture}} as the largest cultural group and {{- religion}} as the leading faith. Daily economic output stands at {{gdp}} with {{stability}} political stability and {{troops}} troops under arms.",
    {
      state: fullName,
      form: d.state.formName || d.state.form || t("State"),
      area: `${si(d.totalArea)} ${areaUnit}`,
      provinces: d.provinces.length,
      burgs: d.burgs.length,
      capital: capitalName,
      pop: si(d.totalPop),
      urban: urbanPct,
      culture: majCulture,
      religion: majReligion,
      gdp: d.accounts ? `${si(gdp)} ${money}` : t("N/A"),
      stability: fmtPct(d.stability),
      troops: si(d.military.totalTroops)
    }
  );

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Executive Summary"), text: execSummary },
    {
      type: "kpis",
      items: [
        {
          label: t("Total Population"),
          value: si(d.totalPop),
          note: `${t("Rural")} ${ruralPct}% | ${t("Urban")} ${urbanPct}%`,
          tone: "accent"
        },
        {
          label: t("Territory Area"),
          value: `${si(d.totalArea)} ${areaUnit}`,
          note: `${d.provinces.length} ${t("provinces")} | ${d.burgs.length} ${t("burgs")}`,
          tone: "neutral"
        },
        {
          label: t("Daily GDP"),
          value: d.accounts ? `${si(gdp)} ${money}` : "-",
          note: `${t("Prosperity")}: ${prosperityText}`,
          tone: prosperityPct != null && prosperityPct >= 0.4 ? "positive" : "neutral"
        },
        {
          label: t("Stability & Forces"),
          value: fmtPct(d.stability),
          note: `${si(d.military.totalTroops)} ${t("troops")} (${d.military.regiments.length} ${t("regiments")})`,
          tone: d.stability != null && d.stability < 0.4 ? "negative" : "positive"
        }
      ]
    },
    { type: "section", title: t("State Profile & Governance"), subtitle: d.eraName || undefined },
    {
      type: "keyValue",
      columns: 2,
      items: [
        { label: t("Full Name"), value: fullName, note: `${t("Short Name")}: ${d.state.name}` },
        {
          label: t("Government Form"),
          value: d.state.formName || d.state.form || "-",
          note: `${t("Type")}: ${d.state.type || "Generic"} | ${t("Expansionism")}: ${rn(d.state.expansionism ?? 1, 2)}`
        },
        { label: t("Capital City"), value: capitalName, note: `${d.cells} ${t("land cells")}` },
        {
          label: t("Official Culture"),
          value: d.officialCultureName,
          note: `${t("Majority")}: ${majCulture}`
        },
        { label: t("Majority Religion"), value: majReligion, note: `${d.religions.length} ${t("religions present")}` },
        {
          label: t("Development & Era"),
          value: d.avgDevelopment !== null ? String(rn(d.avgDevelopment, 1)) : "-",
          note: d.corruption !== null ? `${t("Corruption")}: ${rn(d.corruption)}%` : t("No economy data")
        }
      ]
    }
  ];

  if (d.state.tags?.length) {
    blocks.push({ type: "callout", title: t("State Tags"), items: [d.state.tags.join(", ")], tone: "info" });
  }

  if (d.cultures.length) {
    blocks.push({
      type: "bars",
      title: t("Cultural Share (Top 5)"),
      items: d.cultures.slice(0, 5).map(c => ({
        label: c.isOfficial ? `${c.name} (${t("Official")})` : c.name,
        valueText: `${si(c.population)} (${rn(c.share, 1)}%)`,
        share: c.share,
        color: c.color
      }))
    });
  }

  if (d.accounts && gdp > 0) {
    blocks.push({
      type: "bars",
      title: t("GDP Composition by Sector"),
      items: [
        {
          label: t("Rural Production"),
          valueText: `${si(d.accounts.rural)} ${money} (${rn((d.accounts.rural / gdp) * 100, 1)}%)`,
          share: (d.accounts.rural / gdp) * 100,
          color: "#4d8a4b"
        },
        {
          label: t("Urban Craft & Goods"),
          valueText: `${si(d.accounts.manufacturing)} ${money} (${rn((d.accounts.manufacturing / gdp) * 100, 1)}%)`,
          share: (d.accounts.manufacturing / gdp) * 100,
          color: "#c97b36"
        },
        {
          label: t("Market Trade Margin"),
          valueText: `${si(d.accounts.trade)} ${money} (${rn((d.accounts.trade / gdp) * 100, 1)}%)`,
          share: (d.accounts.trade / gdp) * 100,
          color: "#4a7ac0"
        }
      ]
    });
  }

  if (d.provinces.length) {
    const provRows = [...d.provinces]
      .sort((a, b) => getProvinceMetrics(d, b).population - getProvinceMetrics(d, a).population)
      .slice(0, 14)
      .map(p => {
        const m = getProvinceMetrics(d, p);
        const cap = p.burg ? pack.burgs?.[p.burg]?.name || "-" : "-";
        const acc = Accounts.ofProvince(p.i);
        return [
          p.name,
          cap,
          si(m.population),
          `${si(m.area)} ${areaUnit}`,
          String(m.burgsCount),
          acc ? `${si(acc.product)} ${money}` : "-",
          fmtPct(acc?.prosperity)
        ];
      });
    blocks.push({
      type: "section",
      title: t("Provincial Directory"),
      subtitle: d.provinces.length > 14 ? `${t("Top 14 of")} ${d.provinces.length}` : `${d.provinces.length}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Province"), weight: 1.8 },
        { label: t("Capital"), weight: 1.4 },
        { label: t("Population"), weight: 1.0, align: "right" },
        { label: t("Area"), weight: 1.1, align: "right" },
        { label: t("Burgs"), weight: 0.7, align: "right" },
        { label: t("GDP"), weight: 1.1, align: "right" },
        { label: t("Prosperity"), weight: 0.9, align: "right" }
      ],
      rows: provRows
    });
  }

  downloadReportPdf(
    `State - ${d.state.name} - Overview`,
    makeReportBase(d, t("Official State Dossier"), fullName, blocks)
  );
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
  const relEff = getStateReligionEffects(d.state);
  const offRel = getReligionById(relEff.officialReligionId);
  const refRelExport = offRel ?? getReligionById(relEff.majorityReligionId);
  const thExport = refRelExport?.living ? ensureReligionTheology(refRelExport) : null;
  rows.push([
    t("State Faith"),
    relEff.isSecular ? t("Secular State (No Official Faith)") : offRel?.name || t("None"),
    relEff.blessed ? t("Coronation Blessed") : relEff.excommunicated ? t("Excommunicated") : t("Standard"),
    "",
    relEff.fervor || 0,
    "",
    "",
    `${t("Tithe")}: ${rn(d.state.economy?.titheSpent ?? 0, 2)}${thExport ? ` | ${thExport.lexicon.scripture}` : ""}`
  ]);
  if (refRelExport?.living) {
    rows.push([
      t("Faith Creed"),
      refRelExport.name,
      thExport?.lexicon.founder || "",
      "",
      "",
      "",
      "",
      composeReligionCreed(refRelExport)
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
  const ruralPct = d.totalPop > 0 ? rn((d.ruralPop / d.totalPop) * 100, 1) : 0;
  const urbanPct = d.totalPop > 0 ? rn((d.urbanPop / d.totalPop) * 100, 1) : 0;
  const majCulture = d.majorityCulture ? `${d.majorityCulture.name} (${rn(d.majorityCulture.share, 1)}%)` : t("None");
  const majReligion = d.majorityReligion
    ? `${d.majorityReligion.name} (${rn(d.majorityReligion.share, 1)}%)`
    : t("None");
  const relEffPdf = getStateReligionEffects(d.state);
  const offRelPdf = getReligionById(relEffPdf.officialReligionId);
  const refRelPdf = offRelPdf ?? getReligionById(relEffPdf.majorityReligionId);
  const officialFaithLabel = relEffPdf.isSecular
    ? t("Secular State (No Official Faith)")
    : offRelPdf?.name || majReligion;
  const pdfCreed = refRelPdf?.living ? composeReligionCreed(refRelPdf) : "";
  const strata = d.accounts?.strata;

  const summaryParts = [
    t(
      "The population of {{- state}} totals {{pop}} residents ({{rural}}% rural, {{urban}}% urban) across {{regions}} regions.",
      {
        state: fullName,
        pop: si(d.totalPop),
        rural: ruralPct,
        urban: urbanPct,
        regions: totalRegions
      }
    ),
    t("{{- culture}} forms the cultural majority while {{- religion}} is the predominant faith.", {
      culture: majCulture,
      religion: majReligion
    })
  ];
  if (pdfCreed) summaryParts.push(pdfCreed);
  if (strata) {
    summaryParts.push(
      t("Income inequality registers Gini {{gini}} (Elite:Peasant {{ratio}}x) with {{aff}}% staple affordability.", {
        gini: rn(strata.gini, 2),
        ratio: rn(strata.eliteToPeasantRatio, 1),
        aff: rn(strata.stapleAffordability * 100)
      })
    );
  }

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Demographic Overview"), text: summaryParts.join(" ") },
    {
      type: "kpis",
      items: [
        {
          label: t("Total Population"),
          value: si(d.totalPop),
          note: `${t("Rural")} ${ruralPct}% | ${t("Urban")} ${urbanPct}%`,
          tone: "accent"
        },
        {
          label: t("Cultures Present"),
          value: String(d.cultures.length),
          note: `${t("Majority")}: ${majCulture}`,
          tone: "neutral"
        },
        {
          label: t("Religions Present"),
          value: String(d.religions.length),
          note: `${t("Official")}: ${officialFaithLabel} · ${t("Majority")}: ${majReligion}`,
          tone: "neutral"
        },
        {
          label: t("Regions & Burgs"),
          value: `${totalRegions} / ${d.burgs.length}`,
          note: `${d.cells} ${t("cells")}`,
          tone: "neutral"
        }
      ]
    },
    { type: "section", title: t("Cultural Composition"), subtitle: `${d.cultures.length} ${t("cultures")}` }
  ];

  if (d.cultures.length) {
    blocks.push({
      type: "bars",
      items: d.cultures.slice(0, 6).map(c => ({
        label: c.isOfficial ? `${c.name} (${t("Official")})` : c.name,
        valueText: `${si(c.population)} (${rn(c.share, 1)}%)`,
        share: c.share,
        color: c.color
      }))
    });
  }

  blocks.push({
    type: "table",
    columns: [
      { label: t("Culture"), weight: 1.7 },
      { label: t("Type"), weight: 1.1 },
      { label: t("Population"), weight: 1.0, align: "right" },
      { label: t("Share"), weight: 0.9, align: "right" },
      { label: t("Regions"), weight: 0.9, align: "right" },
      { label: t("Notes"), weight: 2.0 }
    ],
    rows: d.cultures.map(c => {
      const prevailed = totalRegions ? `${c.prevailedRegions} / ${totalRegions}` : String(c.prevailedRegions);
      const notes = [c.isOfficial ? t("Official") : "", c.parentName ? t("From {{- p}}", { p: c.parentName }) : ""]
        .filter(Boolean)
        .join(", ");
      return [c.name, c.type, si(c.population), `${rn(c.share, 1)}%`, prevailed, notes || `${c.cells} ${t("cells")}`];
    }),
    emptyText: t("No cultures found")
  });

  blocks.push({
    type: "section",
    title: t("Religious Composition"),
    subtitle: `${d.religions.length} ${t("religions")}`
  });

  if (d.religions.length) {
    blocks.push({
      type: "bars",
      items: d.religions.slice(0, 6).map(r => ({
        label: r.name,
        valueText: `${si(r.population)} (${rn(r.share, 1)}%)`,
        share: r.share,
        color: r.color
      }))
    });
  }

  blocks.push({
    type: "table",
    columns: [
      { label: t("Religion"), weight: 1.8 },
      { label: t("Type / Form"), weight: 1.6 },
      { label: t("Population"), weight: 1.0, align: "right" },
      { label: t("Share"), weight: 0.9, align: "right" },
      { label: t("Regions"), weight: 0.9, align: "right" },
      { label: t("Cells"), weight: 0.8, align: "right" }
    ],
    rows: d.religions.map(r => [
      r.name,
      [r.type, r.form].filter(Boolean).join(" / ") || "-",
      si(r.population),
      `${rn(r.share, 1)}%`,
      totalRegions ? `${r.prevailedRegions} / ${totalRegions}` : String(r.prevailedRegions),
      String(r.cells)
    ]),
    emptyText: t("No religions found")
  });

  if (strata) {
    const money = getMoneyUnit();
    const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
    const totalIncome = Math.max(
      1,
      SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
    );
    const tier = getFarmingTierLabel(d.avgDevelopment);
    blocks.push({ type: "section", title: t("Social Strata & Inequality"), subtitle: tier || undefined });
    blocks.push({
      type: "keyValue",
      columns: 2,
      items: [
        { label: t("Income Inequality (Gini)"), value: String(rn(strata.gini, 2)) },
        { label: t("Elite : Peasant Wage"), value: `${rn(strata.eliteToPeasantRatio, 1)}x` },
        { label: t("Staple Affordability"), value: fmtPct(strata.stapleAffordability) },
        { label: t("Banking Liquidity"), value: `${si(strata.bankingLiquidity)} ${money}` }
      ]
    });
    blocks.push({
      type: "bars",
      title: t("Income Distribution by Class"),
      items: SOCIAL_STRATA_IDS.map((id, idx) => {
        const s = strata.strata[id];
        const share = (s.income / totalIncome) * 100;
        return {
          label: `${STRATA_LABELS[id]()} (${si(headcounts[idx])})`,
          valueText: `${rn(share, 1)}% (${si(s.income)} ${money})`,
          share,
          color: UNIT_CHART_COLORS[idx % UNIT_CHART_COLORS.length]
        };
      })
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Social Stratum"), weight: 2.0 },
        { label: t("Population"), weight: 1.0, align: "right" },
        { label: t("Daily Wage"), weight: 1.0, align: "right" },
        { label: t("Total Income"), weight: 1.2, align: "right" },
        { label: t("Share"), weight: 0.9, align: "right" },
        { label: t("Food Burden"), weight: 1.0, align: "right" }
      ],
      rows: SOCIAL_STRATA_IDS.map((id, idx) => {
        const s = strata.strata[id];
        return [
          STRATA_LABELS[id](),
          si(headcounts[idx]),
          String(rn(s.wage, 3)),
          `${si(s.income)} ${money}`,
          `${rn((s.income / totalIncome) * 100, 1)}%`,
          `${rn(s.foodBurden * 100)}%`
        ];
      })
    });
  }

  downloadReportPdf(
    `State - ${d.state.name} - Demographics`,
    makeReportBase(d, t("Demographics & Social Report"), fullName, blocks)
  );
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
  if (
    economy?.treasuryReserve ||
    economy?.debt ||
    economy?.inflation ||
    economy?.mintingRate ||
    economy?.fiscalCrisis
  ) {
    rows.push(
      [
        t("Summary"),
        t("Treasury Reserve"),
        num(economy.treasuryReserve || 0),
        num(economy.debt || 0),
        `${rn((economy.interestRate || 0) * 100, 1)}%`,
        economy.fiscalCrisis ? t("Fiscal Crisis") : t("Solvent"),
        t("Reserve | Debt | Rate")
      ],
      [
        t("Summary"),
        t("Monetary Policy"),
        `${Math.round((economy.mintingRate || 0) * 100)}%`,
        `${rn((economy.inflation || 0) * 100, 1)}%`,
        num(economy.interestEarned || 0),
        "",
        t("Minting | Inflation | Hub Interest")
      ]
    );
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
  const { accounts, worldAccounts, trade, state, stateId } = d;
  const { economy } = state;
  const fullName = state.fullName || state.name;
  const money = getMoneyUnit();
  const gdp = accounts?.product ?? 0;
  const worldGdp = worldAccounts?.product ?? 0;
  const worldShare = worldGdp > 0 ? rn((gdp / worldGdp) * 100, 1) : 0;
  const balance = trade.exports - trade.imports;
  const treasury = economy?.treasury ?? 0;
  const collected = economy?.collected ?? 0;
  const wealth = accounts?.wealth ?? 0;
  const prosperityPct = accounts?.prosperity ?? null;
  const prosperityLabel = prosperityPct != null ? PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(prosperityPct)] : "-";
  const corrRate = d.corruption ?? 0;
  const doctrineId = economy?.doctrine;
  const doctrineInfo = doctrineId && isEconomicDoctrine(doctrineId) ? ECONOMIC_DOCTRINES[doctrineId] : null;
  const unionInfo = TradeDiplomacy.getStateUnion(stateId);
  const infra = Infrastructure.getStateSummary(stateId);
  const dep = accounts ? TradeDependency.ofState(stateId) : null;

  const macroSummary = t(
    "{{- state}} generates {{gdp}} {{money}} daily ({{share}}% of global output) with {{prosperity}} prosperity. Foreign trade yields {{exports}} {{money}} in exports against {{imports}} {{money}} in imports (balance {{balance}} {{money}}), while the state treasury records a {{treasury}} {{money}} daily net balance under {{- doctrine}} policy.",
    {
      state: fullName,
      gdp: si(gdp),
      money,
      share: worldShare,
      prosperity: prosperityPct != null ? `${rn(prosperityPct * 100)}% (${prosperityLabel})` : t("untracked"),
      exports: si(trade.exports),
      imports: si(trade.imports),
      balance: fmtSigned(balance),
      treasury: fmtSigned(treasury),
      doctrine: doctrineInfo ? doctrineInfo.name() : t("Default")
    }
  );

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Macroeconomic Assessment"), text: macroSummary },
    {
      type: "kpis",
      items: [
        {
          label: t("Daily GDP"),
          value: accounts ? `${si(gdp)} ${money}` : "-",
          note: `${worldShare}% ${t("of world")} | ${t("Tax Burden")}: ${gdp > 0 && accounts ? rn((accounts.taxes / gdp) * 100, 1) : 0}%`,
          tone: "accent"
        },
        {
          label: t("Wealth & Prosperity"),
          value: fmtPct(prosperityPct),
          note: `${t("Per Capita")}: ${rn(wealth, 2)} ${money} (${prosperityLabel})`,
          tone: prosperityPct != null && prosperityPct >= 0.45 ? "positive" : "neutral"
        },
        {
          label: t("Day Treasury Balance"),
          value: `${fmtSigned(treasury)} ${money}`,
          note: `${t("Collected")}: ${si(collected)} ${money} | ${t("Corruption")}: ${rn(corrRate)}%`,
          tone: treasury >= 0 ? "positive" : "negative"
        },
        {
          label: t("Trade Balance"),
          value: `${fmtSigned(balance)} ${money}`,
          note: `${t("Exp")}: ${si(trade.exports)} | ${t("Imp")}: ${si(trade.imports)}`,
          tone: balance >= 0 ? "positive" : "negative"
        }
      ]
    }
  ];

  if (accounts && gdp > 0) {
    blocks.push({
      type: "bars",
      title: t("GDP Composition by Sector"),
      items: [
        {
          label: t("Rural Production"),
          valueText: `${si(accounts.rural)} ${money} (${rn((accounts.rural / gdp) * 100, 1)}%)`,
          share: (accounts.rural / gdp) * 100,
          color: "#4d8a4b"
        },
        {
          label: t("Urban Manufacturing"),
          valueText: `${si(accounts.manufacturing)} ${money} (${rn((accounts.manufacturing / gdp) * 100, 1)}%)`,
          share: (accounts.manufacturing / gdp) * 100,
          color: "#c97b36"
        },
        {
          label: t("Market Margin & Trade"),
          valueText: `${si(accounts.trade)} ${money} (${rn((accounts.trade / gdp) * 100, 1)}%)`,
          share: (accounts.trade / gdp) * 100,
          color: "#4a7ac0"
        }
      ]
    });
  }

  blocks.push({ type: "section", title: t("Economic Policy, Infrastructure & Trade Exposure") });
  blocks.push({
    type: "keyValue",
    columns: 2,
    items: [
      {
        label: t("Economic Doctrine"),
        value: doctrineInfo ? doctrineInfo.name() : t("Default"),
        note: doctrineInfo ? formatDoctrineEffects(doctrineInfo.id) : undefined
      },
      {
        label: t("Customs Union"),
        value: unionInfo ? unionInfo.name : t("None"),
        note: unionInfo
          ? `${t("External Tariff")}: ${rn(unionInfo.externalTariff * 100, 1)}% (${TradeDiplomacy.getUnionMembers(unionInfo.id).length} ${t("members")})`
          : undefined
      },
      {
        label: t("Infrastructure Provision"),
        value: `${infra.rating} (${rn(infra.provision * 100)}%)`,
        note: `${t("Rural")} +${infra.ruralBonusPct}% | ${t("Craft")} +${infra.craftBonusPct}% | ${t("Roads")} ${infra.roadCells}`
      },
      {
        label: t("Trade Dependency"),
        value: dep ? `${dep.index} / 100 (${dep.tierLabel})` : "-",
        note: dep?.topLeveragePartner
          ? `${t("Top Leverage")}: ${dep.topLeveragePartner.name} (${dep.topLeveragePartner.leverageScore})`
          : t("Self-sufficient")
      }
    ]
  });

  const history = economy?.history ?? [];
  if (
    economy?.treasuryReserve ||
    economy?.debt ||
    economy?.inflation ||
    economy?.mintingRate ||
    economy?.fiscalCrisis ||
    history.length >= 2
  ) {
    const reserve = economy?.treasuryReserve || 0;
    const debt = economy?.debt || 0;
    const annualGdp = Math.max(gdp * ANNUAL_GDP_DAYS, 10);
    const lender =
      debt > 0
        ? economy?.lenderStateId
          ? pack.states?.[economy.lenderStateId]?.fullName ||
            pack.states?.[economy.lenderStateId]?.name ||
            t("Foreign Hub")
          : t("Domestic Guilds")
        : t("Debt-free");
    blocks.push({
      type: "section",
      title: t("Treasury Reserves, Debt & Monetary Health"),
      subtitle: economy?.fiscalCrisis ? t("Fiscal Crisis / Default") : debt > 0 ? t("Indebted") : t("Solvent")
    });
    blocks.push({
      type: "keyValue",
      columns: 3,
      items: [
        { label: t("Treasury Reserve"), value: `${si(reserve)} ${money}` },
        {
          label: t("Sovereign Debt"),
          value: `${si(debt)} ${money}`,
          note: `${rn((debt / annualGdp) * 100, 1)}% ${t("annual GDP")} | ${rn((economy?.interestRate || 0) * 100, 1)}% ${t("rate")}`
        },
        { label: t("Primary Creditor"), value: lender },
        { label: t("Minting / Debasement"), value: `${Math.round((economy?.mintingRate || 0) * 100)}%` },
        { label: t("Domestic Inflation"), value: `${rn((economy?.inflation || 0) * 100, 1)}%` },
        { label: t("Banking Hub Interest"), value: `${si(economy?.interestEarned || 0)} ${money}` }
      ]
    });

    if (history.length >= 2) {
      const sparkItems: PdfReportSparkline[] = [
        { label: t("GDP Trend"), value: `${si(gdp)} ${money}`, values: history.map(h => h.gdp), color: "#3d7a3d" },
        {
          label: t("Treasury Reserve"),
          value: `${si(reserve)} ${money}`,
          values: history.map(h => h.treasuryReserve),
          color: "#2b6cb0"
        },
        {
          label: t("Trade Balance"),
          value: `${fmtSigned(balance)} ${money}`,
          values: history.map(h => h.tradeBalance),
          color: "#805ad5"
        },
        {
          label: t("Inflation %"),
          value: `${rn((economy?.inflation || 0) * 100, 1)}%`,
          values: history.map(h => h.inflation * 100),
          color: "#c97b36"
        },
        {
          label: t("Prosperity %"),
          value: fmtPct(prosperityPct),
          values: history.map(h => h.prosperity),
          color: "#319795"
        }
      ];
      blocks.push({ type: "sparklines", title: t("Multi-Cycle Trends"), items: sparkItems });
    }
  }

  const shocks = pack.cells?.state ? EconomicShocks.getForState(stateId) : [];
  if (shocks.length) {
    blocks.push({
      type: "callout",
      title: `${t("Active Economic Shocks")} (${shocks.length})`,
      tone: "warn",
      items: shocks.map(s => `${s.label} - ${t("Severity")} ${rn(s.severity * 100)}% (${s.remainingCycles} ${t("mo")})`)
    });
  }

  const budgetData = Accounts.getBudget(stateId);
  const subsidyShare = getTotalSubsidyShare(economy?.subsidies);
  const ledgerRows: string[][] = [
    [t("Revenue"), t("Sales Tax"), `${rn((economy?.salesTax || 0) * 100, 1)}%`, `${si(budgetData.salesTax)} ${money}`],
    [
      t("Revenue"),
      t("Land Tax"),
      `${rn((economy?.landTax || 0) * 100, 1)}%`,
      `${si(budgetData.landTax || 0)} ${money}`
    ],
    [
      t("Revenue"),
      t("Export Duty"),
      `${rn((economy?.exportDuty || 0) * 100, 1)}%`,
      `${si(budgetData.exportDuties || 0)} ${money}`
    ],
    [
      t("Revenue"),
      t("Transit Toll"),
      `${rn((economy?.transitToll || 0) * 100, 1)}%`,
      `${si(budgetData.transitTolls || 0)} ${money}`
    ],
    [
      t("Revenue"),
      t("Poll Tax"),
      `${rn(economy?.pollTax || 0, 2)} / ${t("head")}`,
      `${si(budgetData.pollTax)} ${money}`
    ],
    [
      t("Revenue"),
      t("Market License Fee"),
      String(rn(economy?.marketFee || 0, 1)),
      `${si(budgetData.marketFees)} ${money}`
    ],
    [t("Revenue"), t("Import Tariffs"), "-", `${si(budgetData.tariffs)} ${money}`],
    [t("Total"), t("Total Collected"), "-", `${si(collected)} ${money}`]
  ];
  for (const exp of EXPENSES) {
    ledgerRows.push([
      t("Expense"),
      EXPENSE_LABELS[exp],
      `${economy?.budget?.[exp] ?? 0}%`,
      `${si(-(economy?.spent?.[exp] ?? 0))} ${money}`
    ]);
  }
  if (subsidyShare > 0 || (budgetData.subsidies || 0) > 0) {
    ledgerRows.push([
      t("Expense"),
      t("Sector Subsidies"),
      `${subsidyShare}%`,
      `${si(-(budgetData.subsidies || 0))} ${money}`
    ]);
  }
  ledgerRows.push([t("Net"), t("Day Balance"), "-", `${fmtSigned(treasury)} ${money}`]);

  blocks.push({ type: "section", title: t("Public Finance & Budget Ledger") });
  blocks.push({
    type: "table",
    columns: [
      { label: t("Type"), weight: 0.9 },
      { label: t("Budget Line"), weight: 2.0 },
      { label: t("Rate / Share"), weight: 1.2, align: "right" },
      { label: t("Daily Flow"), weight: 1.3, align: "right" }
    ],
    rows: ledgerRows
  });

  const strata = accounts?.strata;
  if (strata) {
    const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
    const totalIncome = Math.max(
      1,
      SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
    );
    blocks.push({
      type: "section",
      title: t("Social Strata & Inequality"),
      subtitle: `Gini ${rn(strata.gini, 2)} | ${rn(strata.eliteToPeasantRatio, 1)}x | ${t("Staple Affordability")} ${fmtPct(strata.stapleAffordability)}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Social Stratum"), weight: 2.0 },
        { label: t("Population"), weight: 1.0, align: "right" },
        { label: t("Daily Wage"), weight: 1.0, align: "right" },
        { label: t("Income"), weight: 1.1, align: "right" },
        { label: t("Share"), weight: 0.8, align: "right" },
        { label: t("Food Burden"), weight: 1.0, align: "right" }
      ],
      rows: SOCIAL_STRATA_IDS.map((id, idx) => {
        const s = strata.strata[id];
        return [
          STRATA_LABELS[id](),
          si(headcounts[idx]),
          String(rn(s.wage, 3)),
          `${si(s.income)} ${money}`,
          `${rn((s.income / totalIncome) * 100, 1)}%`,
          `${rn(s.foodBurden * 100)}%`
        ];
      })
    });
  }

  if (d.stateGoods.length) {
    blocks.push({
      type: "section",
      title: t("Domestic Production & Trade by Good"),
      subtitle: `${d.stateGoods.length} ${t("goods")}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Good"), weight: 1.6 },
        { label: t("Output Units"), weight: 1.1, align: "right" },
        { label: t("Total Value"), weight: 1.0, align: "right" },
        { label: t("Rural"), weight: 0.9, align: "right" },
        { label: t("Craft"), weight: 0.9, align: "right" },
        { label: t("Exports"), weight: 0.9, align: "right" },
        { label: t("Imports"), weight: 0.9, align: "right" }
      ],
      rows: d.stateGoods.map(g => [
        g.name,
        `${rn(g.totalUnits, 1)}${g.unit ? ` ${g.unit}` : ""}`,
        si(g.totalValue),
        si(g.ruralValue),
        si(g.urbanValue),
        si(g.exportedValue),
        si(g.importedValue)
      ])
    });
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
  if (partners.length) {
    blocks.push({
      type: "section",
      title: t("Foreign Trade Partners"),
      subtitle: `${partners.length} ${t("partners")}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Partner State"), weight: 2.0 },
        { label: t("Exports"), weight: 1.1, align: "right" },
        { label: t("Imports"), weight: 1.1, align: "right" },
        { label: t("Total Volume"), weight: 1.1, align: "right" },
        { label: t("Net Balance"), weight: 1.1, align: "right" }
      ],
      rows: partners.map(p => [p.name, si(p.exports), si(p.imports), si(p.volume), fmtSigned(p.balance)])
    });
  }

  if (d.markets.length) {
    blocks.push({
      type: "section",
      title: t("Domestic Markets & Trade Centers"),
      subtitle: `${d.markets.length} ${t("markets")}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Market"), weight: 1.6 },
        { label: t("Center"), weight: 1.3 },
        { label: t("Margin"), weight: 0.8, align: "right" },
        { label: t("Rural Earned"), weight: 1.1, align: "right" },
        { label: t("Top Stocked Goods"), weight: 2.4 }
      ],
      rows: d.markets.map(m => {
        const stocked = Object.entries(m.goods ?? {})
          .filter(([, mg]) => mg.stock > 0)
          .sort((a, b) => b[1].stock * b[1].price - a[1].stock * a[1].price);
        const topGoods = stocked
          .slice(0, 3)
          .map(([gId, mg]) => `${Goods.get(+gId)?.name ?? `#${gId}`} (${rn(mg.stock, 1)})`)
          .join(", ");
        return [
          Markets.getName(m),
          pack.burgs[m.centerBurgId]?.name || "-",
          `${rn(Markets.getMarginRate(m) * 100, 1)}%`,
          m.rural ? si(m.rural.earned) : "-",
          topGoods || "-"
        ];
      })
    });
  }

  const chokepoints = Chokepoints.ofState(stateId, 10);
  if (chokepoints.length) {
    blocks.push({ type: "section", title: t("Strategic Trade Chokepoints") });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Location"), weight: 1.8 },
        { label: t("Kind"), weight: 1.2 },
        { label: t("Trade Value"), weight: 1.1, align: "right" },
        { label: t("World Share"), weight: 1.0, align: "right" },
        { label: t("Transit Toll"), weight: 1.0, align: "right" }
      ],
      rows: chokepoints.map(cp => [
        cp.name,
        CHOKEPOINT_KIND_LABELS[cp.kind](),
        si(cp.tradeValue),
        `${cp.worldShare}%`,
        cp.transitTollRevenue > 0 ? si(cp.transitTollRevenue) : "-"
      ])
    });
  }

  downloadReportPdf(
    `State - ${state.name} - Economic`,
    makeReportBase(d, t("Economic & Fiscal Ministry Report"), fullName, blocks)
  );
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
  const { geography } = d;
  const areaUnit = getAreaUnit();
  const coastVal = geography.coastalCells > 0 ? getDistance(geography.coastlineRaw) : t("Landlocked");
  const tempVal = geography.avgTemp !== null ? convertTemperature(geography.avgTemp) : "-";
  const tempRange =
    geography.minTemp !== null && geography.maxTemp !== null
      ? `${convertTemperature(geography.minTemp)} - ${convertTemperature(geography.maxTemp)}`
      : "";
  const precVal = geography.avgPrec !== null ? `${rn(geography.avgPrec * 100)} mm` : "-";
  const elevVal = geography.avgHeight !== null ? getHeight(geography.avgHeight) : "-";
  const elevRange =
    geography.minHeight !== null && geography.maxHeight !== null
      ? `${getHeight(geography.minHeight)} - ${getHeight(geography.maxHeight)}`
      : "";
  const lowlandShare = Math.max(0, 100 - geography.highlandShare - geography.mountainShare);
  const topBiome = geography.biomes[0];
  const longestRiver = geography.rivers[0];

  const geoSummary = t(
    "{{- state}} covers {{area}} ({{cells}} cells) with {{coast}} coastline and {{ports}} ports. Climate averages {{temp}} with {{prec}} precipitation, while mean elevation is {{elev}}. The leading biome is {{- biome}}, and {{- river}} is the longest waterway.",
    {
      state: fullName,
      area: `${si(d.totalArea)} ${areaUnit}`,
      cells: d.cells,
      coast: coastVal,
      ports: geography.portCount,
      temp: tempVal,
      prec: precVal,
      elev: elevVal,
      biome: topBiome ? `${topBiome.name} (${rn(topBiome.share, 1)}%)` : t("None"),
      river: longestRiver ? `${longestRiver.name} (${getDistance(longestRiver.length)})` : t("none")
    }
  );

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Geographical Overview"), text: geoSummary },
    {
      type: "kpis",
      items: [
        {
          label: t("Territory Area"),
          value: `${si(d.totalArea)} ${areaUnit}`,
          note: `${d.cells} ${t("land cells")}`,
          tone: "accent"
        },
        {
          label: t("Coastline & Ports"),
          value: coastVal,
          note: `${geography.coastalCells} ${t("coastal cells")} | ${geography.portCount} ${t("ports")}`,
          tone: "neutral"
        },
        { label: t("Mean Temperature"), value: tempVal, note: tempRange || undefined, tone: "neutral" },
        {
          label: t("Mean Elevation"),
          value: elevVal,
          note: `${elevRange}${precVal !== "-" ? ` | ${precVal}` : ""}`,
          tone: "neutral"
        }
      ]
    },
    {
      type: "bars",
      title: t("Terrain Relief Profile"),
      items: [
        { label: t("Lowlands"), valueText: `${rn(lowlandShare, 1)}%`, share: lowlandShare, color: "#65a365" },
        {
          label: t("Highlands"),
          valueText: `${rn(geography.highlandShare, 1)}%`,
          share: geography.highlandShare,
          color: "#b78d4a"
        },
        {
          label: t("Mountains"),
          valueText: `${rn(geography.mountainShare, 1)}%`,
          share: geography.mountainShare,
          color: "#7b6c64"
        }
      ]
    },
    { type: "section", title: t("Biome Distribution"), subtitle: `${geography.biomes.length} ${t("biomes")}` }
  ];

  if (geography.biomes.length) {
    blocks.push({
      type: "bars",
      items: geography.biomes.slice(0, 6).map(b => ({
        label: b.name,
        valueText: `${si(b.area)} ${areaUnit} (${rn(b.share, 1)}%)`,
        share: b.share,
        color: b.color,
        note: `${t("Habitability")}: ${b.habitability}%`
      }))
    });
  }

  blocks.push({
    type: "table",
    columns: [
      { label: t("Biome"), weight: 2.0 },
      { label: `${t("Area")} (${areaUnit})`, weight: 1.2, align: "right" },
      { label: t("Share"), weight: 0.9, align: "right" },
      { label: t("Cells"), weight: 0.8, align: "right" },
      { label: t("Habitability"), weight: 1.0, align: "right" }
    ],
    rows: geography.biomes.map(b => [b.name, si(b.area), `${rn(b.share, 1)}%`, String(b.cells), `${b.habitability}%`]),
    emptyText: t("No biome data")
  });

  if (geography.rivers.length) {
    blocks.push({
      type: "section",
      title: t("Rivers & Waterways"),
      subtitle: `${geography.rivers.length} ${t("rivers")}`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("River"), weight: 2.0 },
        { label: t("Type"), weight: 1.2 },
        { label: t("Length"), weight: 1.1, align: "right" },
        { label: t("Discharge"), weight: 1.1, align: "right" },
        { label: t("Width"), weight: 0.9, align: "right" },
        { label: t("Cells in State"), weight: 1.0, align: "right" }
      ],
      rows: geography.rivers.map(r => [
        r.name,
        r.type || "-",
        getDistance(r.length),
        `${rn(r.discharge)} m3/s`,
        String(rn(r.width, 2)),
        String(r.cellsInState)
      ])
    });
  } else {
    blocks.push({
      type: "callout",
      title: t("Rivers & Waterways"),
      items: [t("No named rivers traverse this territory.")],
      tone: "info"
    });
  }

  downloadReportPdf(
    `State - ${d.state.name} - Geography`,
    makeReportBase(d, t("Geographical & Environmental Survey"), fullName, blocks)
  );
}

function exportDiplomacyCsv(d: StateDossier): void {
  const snap = d.diplomacy.snapshot;
  const hasAny =
    d.diplomacy.rows.length > 0 ||
    snap.activeWars.length > 0 ||
    snap.warHistory.length > 0 ||
    snap.activeCrises.length > 0 ||
    snap.crisisHistory.length > 0;
  if (!hasAny) {
    tip(t("No diplomatic relations to export"), false, "warn");
    return;
  }
  const headers = [
    "State Id",
    "State",
    "Form",
    "Relation",
    "Opinion",
    "Active Treaties",
    "Subject Tier",
    "Bloc",
    "Trade Status",
    "Cultural Kinship",
    "Population",
    "GDP",
    "Troops"
  ];
  const rows: (string | number)[][] = d.diplomacy.rows.map(r => {
    const subMatch = snap.subjects.find(s => s.stateId === r.stateId);
    const tierLabel = subMatch ? SUBJECT_TIERS[subMatch.tier].shortLabel : "";
    const otherBloc = pack.states?.[r.stateId]?.diplomacyMeta?.blocId;
    const blocName = snap.bloc?.id === otherBloc ? (snap.bloc?.name ?? "") : "";
    return [
      r.stateId,
      r.fullName,
      r.form,
      RELATIONS[r.relation]?.label || r.relation,
      r.opinion,
      r.treaties.join("; "),
      tierLabel,
      blocName,
      r.tradeStatus,
      kinshipLabel(r.kinship),
      r.population,
      r.gdp !== null ? rn(r.gdp, 2) : "",
      r.troops
    ];
  });

  if (snap.warHistory.length) {
    rows.push([]);
    rows.push([
      "War & Conquest History",
      "Conflict",
      "Casus Belli",
      "Period",
      "Outcome",
      "Attackers",
      "Defenders",
      "Warscore",
      "Casualties (Units)",
      "Casualties (Personnel)",
      "Unit Losses",
      "Conquests",
      "Terms"
    ]);
    for (const w of snap.warHistory) {
      const conquests = w.conquests.map(c => `${c.provinceName} (${c.fromStateName} -> ${c.toStateName})`).join("; ");
      const c = getWarCasualtyTotals(w);
      rows.push([
        w.id,
        w.name,
        CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
        `Cycle ${w.startedCycle}-${w.endedCycle}`,
        w.outcome === "white_peace" ? "White Peace" : `Victor: ${w.victorName}`,
        w.attackerNames.join("; "),
        w.defenderNames.join("; "),
        `${w.finalWarscore}%`,
        c.totalUnits,
        c.totalPersonnel,
        formatUnitCasualtiesBreakdown(c.totalByUnit) || "-",
        conquests || "-",
        w.termsSummary.join("; ")
      ]);
    }
  }

  if (snap.crisisHistory.length) {
    rows.push([]);
    rows.push([
      "Great Power Congress & Crisis History",
      "Congress / Crisis",
      "Flashpoint",
      "Period",
      "Outcome",
      "Aggressor",
      "Defender",
      "Peak Tension",
      "Aggressor Backers",
      "Defender Backers",
      "Resolution",
      "",
      ""
    ]);
    for (const c of snap.crisisHistory) {
      rows.push([
        c.id,
        c.name,
        CRISIS_CATALOG[c.kind]?.label || c.kind,
        `Cycle ${c.startedCycle}-${c.resolvedCycle}`,
        c.outcome,
        c.aggressorName,
        c.defenderName,
        `${c.peakTension}%`,
        c.aggressorBackerNames.join("; "),
        c.defenderBackerNames.join("; "),
        c.summary,
        "",
        ""
      ]);
    }
  }

  Csv.download(`State ${d.state.name} Diplomacy`, headers, rows);
}

function exportDiplomacyPdf(d: StateDossier): void {
  const snap = d.diplomacy.snapshot;
  const hasAny =
    d.diplomacy.rows.length > 0 ||
    snap.activeWars.length > 0 ||
    snap.warHistory.length > 0 ||
    snap.activeCrises.length > 0 ||
    snap.crisisHistory.length > 0 ||
    snap.activeTreaties.length > 0;
  if (!hasAny) {
    tip(t("No diplomatic relations to export"), false, "warn");
    return;
  }
  const fullName = d.state.fullName || d.state.name;
  const counts = d.diplomacy.counts;
  const friendlyTotal = (counts.get("Ally") || 0) + (counts.get("Friendly") || 0);
  const hostileTotal = (counts.get("Enemy") || 0) + (counts.get("Rival") || 0) + (counts.get("Suspicion") || 0);
  const subjectTotal = (counts.get("Vassal") || 0) + (counts.get("Suzerain") || 0);
  const unionInfo = TradeDiplomacy.getStateUnion(d.stateId);
  const embargoes = d.diplomacy.rows.filter(r => r.tradeStatus.toLowerCase().includes("embargo")).length;
  const pacts = d.diplomacy.rows.filter(r => r.tradeStatus && !r.tradeStatus.toLowerCase().includes("embargo")).length;
  const blocNote = snap.bloc ? `${POWER_BLOC_CATALOG[snap.bloc.kind].shortLabel}: ${snap.bloc.name}` : t("Non-Aligned");
  const subjectNote = snap.overlordId
    ? `${SUBJECT_TIERS[snap.subjectTier ?? "vassal"].shortLabel} (${snap.libertyDesire?.total ?? 0}% lib.)`
    : `${snap.subjects.length} ${t("subjects")}`;

  const dipSummary = t(
    "{{- state}} maintains formal relations with {{total}} foreign states: {{friendly}} aligned (allies/friendly), {{hostile}} adversarial (rivals/enemies/suspicion), and {{subjects}} hierarchical ties. Trade policy tracks {{pacts}} active pacts and {{embargoes}} embargoes.",
    {
      state: fullName,
      total: d.diplomacy.rows.length,
      friendly: friendlyTotal,
      hostile: hostileTotal,
      subjects: subjectTotal,
      pacts,
      embargoes
    }
  );

  const relationEntries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  const relationBars: PdfReportBar[] = relationEntries.map(([rel, count]) => ({
    label: RELATIONS[rel]?.label || rel,
    valueText: `${count} (${rn((count / Math.max(1, d.diplomacy.rows.length)) * 100, 1)}%)`,
    share: (count / Math.max(1, d.diplomacy.rows.length)) * 100,
    color: d.diplomacy.rows.find(r => r.relation === rel)?.relationColor
  }));

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Foreign Policy Summary"), text: dipSummary },
    {
      type: "kpis",
      items: [
        {
          label: t("Great Power & Bloc"),
          value: snap.greatPowerRank ? `#${snap.greatPowerRank}` : String(d.diplomacy.rows.length),
          note: `${blocNote}${unionInfo ? ` · ${unionInfo.name}` : ""}`,
          tone: "accent"
        },
        {
          label: t("Allies & Friendly"),
          value: String(friendlyTotal),
          note: `${counts.get("Ally") || 0} ${t("allies")} · ${subjectNote}`,
          tone: "positive"
        },
        {
          label: t("Hostile & Rivals"),
          value: String(hostileTotal),
          note: `${counts.get("Enemy") || 0} ${t("enemies")} · ${t("Infamy")} ${rn(snap.infamy, 1)}`,
          tone: hostileTotal > 0 ? "negative" : "neutral"
        },
        {
          label: t("Wars / Congresses"),
          value: `${snap.activeWars.length + snap.warHistory.length} / ${snap.activeCrises.length + snap.crisisHistory.length}`,
          note: `${snap.activeTreaties.length} ${t("treaties")} · ${pacts}/${embargoes} ${t("trade")}`,
          tone: "neutral"
        }
      ]
    }
  ];

  if (relationBars.length) {
    blocks.push({ type: "bars", title: t("Diplomatic Alignment Distribution"), items: relationBars });
  }

  const getStateLabel = (id: number) => pack.states?.[id]?.fullName || pack.states?.[id]?.name || `State #${id}`;
  if (
    snap.bloc ||
    snap.coalitionsAgainstMe.length ||
    snap.overlordId ||
    snap.claimedTargets.length ||
    snap.claimantsOnMe.length
  ) {
    blocks.push({
      type: "keyValue",
      title: t("Blocs, Coalitions & Dynastic Standing"),
      columns: 2,
      items: [
        {
          label: t("Power Bloc"),
          value: snap.bloc
            ? `${snap.bloc.name} (${POWER_BLOC_CATALOG[snap.bloc.kind].label}, ${snap.bloc.cohesion}%)`
            : t("Non-Aligned")
        },
        {
          label: t("Coalitions Against Realm"),
          value: snap.coalitionsAgainstMe.length ? snap.coalitionsAgainstMe.map(c => c.name).join(", ") : t("None")
        },
        {
          label: t("Overlordship"),
          value: snap.overlordId
            ? `${getStateLabel(snap.overlordId)} (${SUBJECT_TIERS[snap.subjectTier ?? "vassal"].label}, ${snap.libertyDesire?.total ?? 0}% lib.)`
            : t("Sovereign")
        },
        {
          label: t("Dynastic Claims"),
          value:
            snap.claimedTargets.length || snap.claimantsOnMe.length
              ? `${snap.claimedTargets.map(getStateLabel).join(", ") || "-"} | Claimants: ${snap.claimantsOnMe.map(getStateLabel).join(", ") || "-"}`
              : t("None")
        }
      ]
    });
  }

  if (d.diplomacy.rows.length) {
    blocks.push(
      {
        type: "section",
        title: t("Foreign Relations Register"),
        subtitle: `${d.diplomacy.rows.length} ${t("states")}`
      },
      {
        type: "table",
        columns: [
          { label: t("State"), weight: 1.55 },
          { label: t("Form"), weight: 1.0 },
          { label: t("Relation"), weight: 0.9 },
          { label: t("Opinion"), weight: 0.65, align: "right" },
          { label: t("Treaties"), weight: 1.3 },
          { label: t("Trade"), weight: 1.0 },
          { label: t("Kinship"), weight: 0.95 },
          { label: t("Population"), weight: 0.85, align: "right" },
          { label: t("GDP"), weight: 0.85, align: "right" },
          { label: t("Troops"), weight: 0.8, align: "right" }
        ],
        rows: d.diplomacy.rows.map(r => [
          r.fullName,
          r.form || "-",
          RELATIONS[r.relation]?.label || r.relation,
          r.opinion > 0 ? `+${r.opinion}` : String(r.opinion),
          r.treaties.join(", ") || "-",
          r.tradeStatus || "-",
          kinshipLabel(r.kinship),
          si(r.population),
          r.gdp !== null ? si(r.gdp) : "-",
          si(r.troops)
        ])
      }
    );
  }

  if (snap.activeTreaties.length) {
    blocks.push(
      {
        type: "section",
        title: t("Active Treaties"),
        subtitle: `${snap.activeTreaties.length} ${t("treaties")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Treaty"), weight: 1.4 },
          { label: t("Partner"), weight: 1.6 },
          { label: t("Terms"), weight: 1.0 },
          { label: t("Remaining"), weight: 0.8, align: "right" },
          { label: t("Annual Value"), weight: 0.9, align: "right" }
        ],
        rows: snap.activeTreaties.map(tr => {
          const partnerId = tr.fromStateId === d.stateId ? tr.toStateId : tr.fromStateId;
          const dir =
            tr.kind === "reparations"
              ? tr.fromStateId === d.stateId
                ? t("Paying")
                : t("Receiving")
              : tr.kind === "guarantee"
                ? tr.fromStateId === d.stateId
                  ? t("Guarantor")
                  : t("Guaranteed")
                : t("Mutual");
          return [
            TREATY_CATALOG[tr.kind]?.label || tr.kind,
            getStateLabel(partnerId),
            dir,
            tr.remainingMonths !== null ? `${Math.round(tr.remainingMonths)}m` : t("Indefinite"),
            tr.annualValue ? si(tr.annualValue) : "-"
          ];
        })
      }
    );
  }

  if (snap.subjects.length) {
    blocks.push(
      {
        type: "section",
        title: t("Subjects & Vassals"),
        subtitle: `${snap.subjects.length} ${t("subjects")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Subject Realm"), weight: 1.5 },
          { label: t("Subject Tier"), weight: 1.05 },
          { label: t("Liberty Desire"), weight: 0.85, align: "right" },
          { label: t("Tribute"), weight: 0.7, align: "right" },
          { label: t("Supporters"), weight: 1.5 }
        ],
        rows: snap.subjects.map(sub => [
          sub.name,
          SUBJECT_TIERS[sub.tier].label,
          `${sub.libertyDesire}%`,
          `${rn(sub.tributeShare * 100)}%`,
          sub.supporters.map(getStateLabel).join(", ") || "-"
        ])
      }
    );
  }

  if (snap.activeWars.length) {
    blocks.push(
      {
        type: "section",
        title: t("Active Wars"),
        subtitle: `${snap.activeWars.length} ${t("active conflicts")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Conflict"), weight: 1.4 },
          { label: t("Casus Belli"), weight: 0.9 },
          { label: t("Started"), weight: 0.65, align: "right" },
          { label: t("Warscore"), weight: 0.7, align: "right" },
          { label: t("Attackers"), weight: 1.3 },
          { label: t("Defenders"), weight: 1.3 },
          { label: t("Casualties"), weight: 1.1, align: "right" },
          { label: t("Occupied"), weight: 1.2 }
        ],
        rows: snap.activeWars.map(war => {
          const c = getWarCasualtyTotals(war);
          return [
            war.name,
            CASUS_BELLI_CATALOG[war.casusBelli]?.label || war.casusBelli,
            `#${war.startedCycle}`,
            `${Math.round(war.warscore)}%`,
            war.attackers.map(getStateLabel).join(", "),
            war.defenders.map(getStateLabel).join(", "),
            formatWarCasualties(c.totalUnits, c.totalPersonnel),
            Object.entries(war.occupiedProvinces)
              .map(([pid, occId]) => `${pack.provinces?.[Number(pid)]?.name || pid} (${getStateLabel(occId)})`)
              .join(", ") || "-"
          ];
        })
      }
    );
  }

  if (snap.warHistory.length) {
    blocks.push(
      {
        type: "section",
        title: t("War & Conquest History"),
        subtitle: `${snap.warHistory.length} ${t("concluded wars")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Conflict"), weight: 1.35 },
          { label: t("Casus Belli"), weight: 0.85 },
          { label: t("Period"), weight: 0.75, align: "right" },
          { label: t("Outcome"), weight: 1.1 },
          { label: t("Belligerents"), weight: 1.65 },
          { label: t("Warscore"), weight: 0.65, align: "right" },
          { label: t("Casualties"), weight: 1.1, align: "right" },
          { label: t("Conquests & Terms"), weight: 1.7 }
        ],
        rows: snap.warHistory.map(w => {
          const conquests = w.conquests.map(c => `${c.provinceName} (${c.fromStateName} -> ${c.toStateName})`);
          const terms = w.termsSummary.filter(term => !term.startsWith(`${t("Ceded")} `));
          const c = getWarCasualtyTotals(w);
          return [
            w.name,
            CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
            `${w.startedCycle}-${w.endedCycle}`,
            w.outcome === "white_peace" ? t("White Peace") : `${t("Victor")}: ${w.victorName}`,
            `${w.attackerNames.join(", ")} vs ${w.defenderNames.join(", ")}`,
            `${w.finalWarscore}%`,
            formatWarCasualties(c.totalUnits, c.totalPersonnel),
            [...conquests, ...terms].join("; ") || w.summary
          ];
        })
      }
    );
  }

  if (snap.activeCrises.length) {
    blocks.push(
      {
        type: "section",
        title: t("Diplomatic Crises"),
        subtitle: `${snap.activeCrises.length} ${t("active congresses")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Crisis"), weight: 1.5 },
          { label: t("Flashpoint"), weight: 1.0 },
          { label: t("Tension"), weight: 0.7, align: "right" },
          { label: t("Aggressor & Backers"), weight: 1.5 },
          { label: t("Defender & Backers"), weight: 1.5 }
        ],
        rows: snap.activeCrises.map(cr => [
          cr.name,
          CRISIS_CATALOG[cr.kind]?.label || cr.kind,
          `${Math.round(cr.tension)}%`,
          cr.aggressorBackers.map(getStateLabel).join(", "),
          cr.defenderBackers.map(getStateLabel).join(", ")
        ])
      }
    );
  }

  if (snap.crisisHistory.length) {
    blocks.push(
      {
        type: "section",
        title: t("Great Power Congress & Crisis History"),
        subtitle: `${snap.crisisHistory.length} ${t("recorded congresses")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Congress / Crisis"), weight: 1.35 },
          { label: t("Flashpoint"), weight: 0.9 },
          { label: t("Period"), weight: 0.7, align: "right" },
          { label: t("Tension"), weight: 0.6, align: "right" },
          { label: t("Outcome"), weight: 0.85 },
          { label: t("Aggressor & Backers"), weight: 1.25 },
          { label: t("Defender & Backers"), weight: 1.25 },
          { label: t("Resolution"), weight: 1.7 }
        ],
        rows: snap.crisisHistory.map(c => [
          c.name,
          CRISIS_CATALOG[c.kind]?.label || c.kind,
          `${c.startedCycle}-${c.resolvedCycle}`,
          `${c.peakTension}%`,
          c.outcome,
          c.aggressorBackerNames.join(", "),
          c.defenderBackerNames.join(", "),
          c.summary
        ])
      }
    );
  }

  if (d.diplomacy.log.length) {
    blocks.push(
      {
        type: "section",
        title: t("Diplomatic Chronicle"),
        subtitle: `${d.diplomacy.log.length} ${t("events")}`
      },
      {
        type: "table",
        columns: [
          { label: t("Cycle"), weight: 0.6, align: "right" },
          { label: t("Event"), weight: 1.2 },
          { label: t("Summary"), weight: 3.4 }
        ],
        rows: d.diplomacy.log.map(ev => [`#${ev.cycle}`, ev.kind.replace(/_/g, " "), ev.summary])
      }
    );
  }

  downloadReportPdf(
    `State - ${d.state.name} - Diplomacy`,
    makeReportBase(d, t("Foreign Affairs & Diplomatic Dossier"), fullName, blocks, "landscape")
  );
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
  const { military, state, totalPop } = d;
  const money = getMoneyUnit();
  const mobilization = totalPop > 0 ? rn((military.totalTroops / totalPop) * 100, 2) : 0;
  const spentMil = state.economy?.spent?.military ?? 0;
  const budgetPct = state.economy?.budget?.military ?? 0;
  const upkeepPct = rn(military.upkeep * 100);

  const milSummary = t(
    "{{- state}} fields {{troops}} active troops ({{mob}}% mobilization) organized into {{regs}} regiments ({{land}} land, {{naval}} naval). Military allocation is {{budget}}% of state expenditures ({{spend}} {{money}}/day) at {{upkeep}}% supply readiness.",
    {
      state: fullName,
      troops: si(military.totalTroops),
      mob: mobilization,
      regs: military.regiments.length,
      land: military.landRegiments,
      naval: military.navalRegiments,
      budget: budgetPct,
      spend: si(spentMil),
      money,
      upkeep: upkeepPct
    }
  );

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Defense & Mobilization Summary"), text: milSummary },
    {
      type: "kpis",
      items: [
        {
          label: t("Total Forces"),
          value: si(military.totalTroops),
          note: `${mobilization}% ${t("of population")}`,
          tone: "accent"
        },
        {
          label: t("Regiments"),
          value: String(military.regiments.length),
          note: `${military.landRegiments} ${t("land")} | ${military.navalRegiments} ${t("naval")}`,
          tone: "neutral"
        },
        {
          label: t("Military Budget"),
          value: `${budgetPct}%`,
          note: `${t("Daily spend")}: ${si(spentMil)} ${money}`,
          tone: "neutral"
        },
        {
          label: t("Upkeep Effectiveness"),
          value: `${upkeepPct}%`,
          note: state.economy?.fiscalCrisis ? t("Fiscal Crisis penalty active") : t("Supply readiness"),
          tone: upkeepPct < 70 || state.economy?.fiscalCrisis ? "negative" : "positive"
        }
      ]
    }
  ];

  if (state.economy?.fiscalCrisis) {
    blocks.push({
      type: "callout",
      title: t("Fiscal Crisis Warning"),
      tone: "warn",
      items: [t("Sovereign default has reduced effective military readiness and supply upkeep by 50%.")]
    });
  }

  blocks.push({
    type: "section",
    title: t("Force Composition"),
    subtitle: `${military.units.length} ${t("unit types")}`
  });
  if (military.units.length) {
    blocks.push({
      type: "bars",
      items: military.units.map((u, idx) => ({
        label: u.name,
        valueText: `${si(u.troops)} (${rn(u.share, 1)}%)`,
        share: u.share,
        color: UNIT_CHART_COLORS[idx % UNIT_CHART_COLORS.length],
        note: `${u.regiments} ${t("regiments")}`
      }))
    });
  }
  blocks.push({
    type: "table",
    columns: [
      { label: t("Unit Type"), weight: 1.8 },
      { label: t("Troops"), weight: 1.0, align: "right" },
      { label: t("Share"), weight: 0.9, align: "right" },
      { label: t("Regiments"), weight: 0.9, align: "right" }
    ],
    rows: military.units.map(u => [u.name, si(u.troops), `${rn(u.share, 1)}%`, String(u.regiments)]),
    emptyText: t("No active military units")
  });

  blocks.push({
    type: "section",
    title: t("Order of Battle - Stationed Regiments"),
    subtitle: `${military.regiments.length} ${t("regiments")}`
  });
  blocks.push({
    type: "table",
    columns: [
      { label: t("Regiment"), weight: 1.6 },
      { label: t("Type"), weight: 0.8 },
      { label: t("Troops"), weight: 0.9, align: "right" },
      { label: t("Composition"), weight: 2.3 },
      { label: t("Stationed In"), weight: 1.6 }
    ],
    rows: military.regiments.map(({ regiment, troops, location, unitsText }) => [
      regiment.name,
      regiment.n ? t("Naval") : t("Land"),
      si(troops),
      unitsText || "-",
      location || "-"
    ]),
    emptyText: t("No stationed regiments")
  });

  downloadReportPdf(
    `State - ${d.state.name} - Military`,
    makeReportBase(d, t("Ministry of War & Force Assessment"), fullName, blocks)
  );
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

  if (subtab === "autonomy") {
    Autonomy.backfillState(d.state);
    const headers = [
      "Id",
      "Province",
      "Status",
      "Autonomy %",
      "Target %",
      "Charters",
      "Tax Retention %",
      "Sprawl Weight",
      "Unrest Mod",
      "Defense Mod"
    ];
    const rows = d.provinces.map(p => {
      const mods = Autonomy.getProvinceModifiers(p, d.state);
      const statusLabel = getProvinceStatusDef(mods.status).label();
      const charters = mods.charters.map(c => PROVINCE_CHARTER_CATALOG[c].shortLabel()).join("; ");
      return [
        p.i,
        p.name,
        statusLabel,
        mods.autonomy,
        mods.targetAutonomy,
        charters,
        rn(mods.taxRetentionMult * 100),
        rn(mods.sprawlWeight, 2),
        mods.unrestMod,
        rn(mods.defenseMod * 100)
      ];
    });
    Csv.download(`Provinces ${stateName} Autonomy`, headers, rows);
    return;
  }

  if (subtab === "macroRegions") {
    if (!d.state.politics) Politics.backfillDefaults();
    Regions.backfillState(d.state);
    const regions = d.state.politics?.macroRegions ?? [];
    const headers = [
      "Region Id",
      "Macro-Region",
      "Crown Region",
      "Seat Province",
      "Provinces",
      "Governor",
      "Title",
      "Estate",
      "Skill",
      "Loyalty %",
      "Trait",
      "Directive",
      "Sprawl Relief %",
      "Tax Mod %",
      "Unrest Mod"
    ];
    const rows = regions.map(r => {
      const seat = pack.provinces?.[r.seatProvinceId];
      const mods = Regions.getProvinceModifiers(seat, d.state);
      return [
        r.id,
        r.name,
        r.isCapitalRegion ? "Yes" : "No",
        seat?.name || "",
        r.provinceIds.map(pid => pack.provinces?.[pid]?.name || `#${pid}`).join("; "),
        r.governor.name,
        r.governor.title,
        ESTATE_CATALOG[r.governor.estate]?.shortLabel() || r.governor.estate,
        r.governor.skill,
        r.governor.loyalty,
        GOVERNOR_TRAIT_CATALOG[r.governor.trait]?.label() || r.governor.trait,
        REGION_DIRECTIVE_CATALOG[r.directive]?.label() || r.directive,
        rn(mods.sprawlDiscount * 100, 1),
        rn(mods.taxMod * 100, 1),
        mods.unrestMod
      ];
    });
    Csv.download(`Provinces ${stateName} Macro-Regions`, headers, rows);
    return;
  }

  const areaUnit = getAreaUnit();
  const headers = [
    "Id",
    "Province",
    "Form",
    "Status",
    "Autonomy %",
    "Capital",
    `Area ${areaUnit}`,
    "Population",
    "Burgs"
  ];
  const rows = d.provinces.map(p => {
    const m = getProvinceMetrics(d, p);
    const mods = Autonomy.getProvinceModifiers(p, d.state);
    return [
      p.i,
      p.name,
      p.formName || "",
      getProvinceStatusDef(mods.status).shortLabel(),
      mods.autonomy,
      p.burg ? pack.burgs?.[p.burg]?.name || "" : "",
      rn(m.area),
      m.population,
      m.burgsCount
    ];
  });
  Csv.download(`Provinces ${stateName}`, headers, rows);
}

export function exportRegionsPdf(d: StateDossier, mode: RegionsSubtab): void {
  const fullName = d.state.fullName || d.state.name;
  const money = getMoneyUnit();
  const unit = getAreaUnit();

  if (mode === "burgs") {
    if (!d.burgs.length) {
      tip(t("No burgs to export"), false, "warn");
      return;
    }
    const totalProduct = d.burgs.reduce((sum, b) => sum + b.product, 0);
    const prosList = d.burgs.map(b => b.prosperity).filter((p): p is number => p !== null);
    const avgPros = prosList.length ? prosList.reduce((a, b) => a + b, 0) / prosList.length : null;
    const topBurgs = [...d.burgs].sort((a, b) => b.population - a.population).slice(0, 6);
    const maxBurgPop = Math.max(1, ...topBurgs.map(b => b.population));

    const blocks: PdfReportBlock[] = [
      {
        type: "narrative",
        title: t("Urban Network Summary"),
        text: t(
          "{{- state}} encompasses {{count}} chartered burgs totaling {{urban}} urban inhabitants, led by {{- top}} ({{topPop}}). Combined urban craft & trade output reaches {{prod}} {{money}} daily.",
          {
            state: fullName,
            count: d.burgs.length,
            urban: si(d.urbanPop),
            top: topBurgs[0]?.name || "-",
            topPop: topBurgs[0] ? si(topBurgs[0].population) : "0",
            prod: si(totalProduct),
            money
          }
        )
      },
      {
        type: "kpis",
        items: [
          {
            label: t("Chartered Burgs"),
            value: String(d.burgs.length),
            note: `${d.provinces.length} ${t("provinces")}`,
            tone: "accent"
          },
          {
            label: t("Urban Population"),
            value: si(d.urbanPop),
            note: d.totalPop > 0 ? `${rn((d.urbanPop / d.totalPop) * 100, 1)}% ${t("of state")}` : undefined,
            tone: "neutral"
          },
          {
            label: t("Urban Product"),
            value: `${si(totalProduct)} ${money}`,
            note: t("Daily craft & market margin"),
            tone: "positive"
          },
          {
            label: t("Avg Prosperity"),
            value: fmtPct(avgPros),
            tone: avgPros != null && avgPros >= 0.45 ? "positive" : "neutral"
          }
        ]
      },
      {
        type: "bars",
        title: t("Largest Burgs by Population"),
        items: topBurgs.map(b => ({
          label: `${b.name} (${b.provinceName || "-"})`,
          valueText: `${si(b.population)} | ${si(b.product)} ${money}`,
          share: (b.population / maxBurgPop) * 100,
          color: d.state.color
        }))
      },
      { type: "section", title: t("Burgs Directory"), subtitle: `${d.burgs.length} ${t("burgs")}` },
      {
        type: "table",
        columns: [
          { label: t("Burg"), weight: 1.6 },
          { label: t("Province"), weight: 1.4 },
          { label: t("Tier"), weight: 0.9 },
          { label: t("Population"), weight: 1.0, align: "right" },
          { label: t("Market"), weight: 1.3 },
          { label: t("Industry"), weight: 2.2 },
          { label: t("Product"), weight: 0.9, align: "right" },
          { label: t("Prosperity"), weight: 0.9, align: "right" }
        ],
        rows: d.burgs.map(b => [
          b.name,
          b.provinceName || "-",
          b.group || "-",
          si(b.population),
          b.marketName || "-",
          b.craftedGoods.map(g => `${g.name} (${rn(g.units, 1)})`).join(", ") || "-",
          b.product > 0 ? si(b.product) : "-",
          fmtPct(b.prosperity)
        ])
      }
    ];

    downloadReportPdf(
      `Burgs - ${d.state.name}`,
      makeReportBase(d, t("Urban Administration Report"), `${fullName} - ${t("Burgs")}`, blocks, "landscape")
    );
    return;
  }

  if (!d.provinces.length) {
    tip(t("No provinces to export"), false, "warn");
    return;
  }
  const modeLabel = REGIONS_SUBTABS.find(s => s.id === mode)?.label() ?? t("General");
  const blocks: PdfReportBlock[] = [];
  let columns: PdfColumn[];
  let rows: string[][];

  if (mode === "economy") {
    const provAccounts = d.provinces.map(p => ({ p, acc: Accounts.ofProvince(p.i) }));
    const totalProvGdp = provAccounts.reduce((s, r) => s + (r.acc?.product || 0), 0);
    const ranked = [...provAccounts].sort((a, b) => (b.acc?.product || 0) - (a.acc?.product || 0)).slice(0, 6);
    const maxGdp = Math.max(1, ...ranked.map(r => r.acc?.product || 0));

    blocks.push({
      type: "narrative",
      title: t("Provincial Economic Summary"),
      text: t(
        "Provincial accounts track {{count}} regions generating {{gdp}} {{money}} daily, led by {{- top}} ({{topGdp}} {{money}}).",
        {
          count: d.provinces.length,
          gdp: si(totalProvGdp),
          money,
          top: ranked[0]?.p.name || "-",
          topGdp: si(ranked[0]?.acc?.product || 0)
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        {
          label: t("Provinces"),
          value: String(d.provinces.length),
          note: `${d.burgs.length} ${t("burgs")}`,
          tone: "accent"
        },
        { label: t("Provincial GDP"), value: `${si(totalProvGdp)} ${money}`, tone: "positive" },
        { label: t("State Prosperity"), value: fmtPct(d.accounts?.prosperity), tone: "neutral" },
        { label: t("State Stability"), value: fmtPct(d.stability), tone: "neutral" }
      ]
    });
    blocks.push({
      type: "bars",
      title: t("Top Provinces by Daily GDP"),
      items: ranked.map(({ p, acc }) => ({
        label: p.name,
        valueText: `${si(acc?.product || 0)} ${money}`,
        share: ((acc?.product || 0) / maxGdp) * 100,
        color: p.color
      }))
    });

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
    rows = provAccounts.map(({ p, acc }) => {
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
    const summaries = d.provinces.map(p => ({ p, summary: collectProvinceGoodSummary(p, d.provinceCellGoods) }));
    const totalOut = summaries.reduce((s, r) => s + r.summary.totalValue, 0);
    const ranked = [...summaries].sort((a, b) => b.summary.totalValue - a.summary.totalValue).slice(0, 6);
    const maxVal = Math.max(1, ...ranked.map(r => r.summary.totalValue));

    blocks.push({
      type: "narrative",
      title: t("Provincial Output Summary"),
      text: t(
        "Regional production spans {{types}} distinct state goods totaling {{val}} {{money}} across {{count}} provinces, led by {{- top}}.",
        {
          types: d.stateGoods.length,
          val: si(totalOut),
          money,
          count: d.provinces.length,
          top: ranked[0]?.p.name || "-"
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        { label: t("Provinces"), value: String(d.provinces.length), tone: "accent" },
        { label: t("Goods Produced"), value: String(d.stateGoods.length), tone: "neutral" },
        { label: t("Gross Output Value"), value: `${si(totalOut)} ${money}`, tone: "positive" },
        {
          label: t("Top Producer"),
          value: ranked[0]?.p.name || "-",
          note: ranked[0] ? `${si(ranked[0].summary.totalValue)} ${money}` : undefined,
          tone: "neutral"
        }
      ]
    });
    blocks.push({
      type: "bars",
      title: t("Top Provinces by Commodity Output Value"),
      items: ranked.map(({ p, summary }) => ({
        label: p.name,
        valueText: `${si(summary.totalValue)} ${money} (${summary.items.length} ${t("goods")})`,
        share: (summary.totalValue / maxVal) * 100,
        color: p.color
      }))
    });

    columns = [
      { label: t("Province"), weight: 1.8 },
      { label: t("Burgs"), weight: 0.7, align: "right" },
      { label: t("Goods"), weight: 0.7, align: "right" },
      { label: t("Output"), weight: 1.1, align: "right" },
      { label: t("All Goods"), weight: 4.5 }
    ];
    rows = summaries.map(({ p, summary }) => [
      p.name,
      String(getProvinceMetrics(d, p).burgsCount),
      String(summary.items.length),
      summary.totalValue > 0 ? si(summary.totalValue) : "-",
      summary.items.map(i => `${i.name} ${rn(i.units, 1)} (${si(i.value)})`).join(", ") || "-"
    ]);
  } else if (mode === "trade") {
    const provTrades = d.provinces.map(p => ({ p, tr: Accounts.getProvinceTrade(p.i) }));
    const totalExp = provTrades.reduce((s, r) => s + (r.tr?.exports || 0), 0);
    const totalImp = provTrades.reduce((s, r) => s + (r.tr?.imports || 0), 0);
    const ranked = [...provTrades]
      .sort((a, b) => (b.tr ? b.tr.exports + b.tr.imports : 0) - (a.tr ? a.tr.exports + a.tr.imports : 0))
      .slice(0, 6);
    const maxVol = Math.max(1, ...ranked.map(r => (r.tr ? r.tr.exports + r.tr.imports : 0)));

    blocks.push({
      type: "narrative",
      title: t("Provincial Trade Summary"),
      text: t(
        "Combined provincial trade totals {{exp}} {{money}} exports and {{imp}} {{money}} imports (aggregate balance {{bal}} {{money}}).",
        {
          exp: si(totalExp),
          imp: si(totalImp),
          bal: fmtSigned(totalExp - totalImp),
          money
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        { label: t("Provinces"), value: String(d.provinces.length), tone: "accent" },
        { label: t("Provincial Exports"), value: `${si(totalExp)} ${money}`, tone: "positive" },
        { label: t("Provincial Imports"), value: `${si(totalImp)} ${money}`, tone: "neutral" },
        {
          label: t("Aggregate Balance"),
          value: `${fmtSigned(totalExp - totalImp)} ${money}`,
          tone: totalExp >= totalImp ? "positive" : "negative"
        }
      ]
    });
    blocks.push({
      type: "bars",
      title: t("Top Provinces by Trade Volume"),
      items: ranked.map(({ p, tr }) => {
        const vol = tr ? tr.exports + tr.imports : 0;
        return {
          label: p.name,
          valueText: `${si(vol)} ${money} (${fmtSigned(tr ? tr.exports - tr.imports : 0)})`,
          share: (vol / maxVol) * 100,
          color: p.color
        };
      })
    });

    columns = [
      { label: t("Province"), weight: 1.8 },
      { label: t("Exports"), weight: 1.1, align: "right" },
      { label: t("Imports"), weight: 1.1, align: "right" },
      { label: t("Balance"), weight: 1.2, align: "right" },
      { label: t("Partners"), weight: 3.5 }
    ];
    rows = provTrades.map(({ p, tr }) => {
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
  } else if (mode === "autonomy") {
    Autonomy.backfillState(d.state);
    const summary = Autonomy.getStateSummary(d.state);
    const provMods = d.provinces.map(p => ({ p, mods: Autonomy.getProvinceModifiers(p, d.state) }));

    blocks.push({
      type: "narrative",
      title: t("Provincial Autonomy & Charters Summary"),
      text: t(
        "{{- state}} maintains {{avg}}% average provincial autonomy across {{count}} regions with {{tax}}% central tax retention, {{sprawl}}x sprawl relief weight, and {{charters}} active provincial charter(s).",
        {
          state: fullName,
          avg: rn(summary.avgAutonomy, 1),
          count: summary.totalProvinces,
          tax: rn(summary.taxRetentionMult * 100),
          sprawl: rn(summary.avgSprawlWeight, 2),
          charters: summary.charterCount
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        { label: t("Avg Local Autonomy"), value: `${rn(summary.avgAutonomy, 1)}%`, tone: "accent" },
        { label: t("Tax Retention"), value: `${rn(summary.taxRetentionMult * 100)}%`, tone: "neutral" },
        { label: t("Admin Sprawl Weight"), value: `${rn(summary.avgSprawlWeight, 2)}x`, tone: "positive" },
        { label: t("Active Charters"), value: String(summary.charterCount), tone: "neutral" }
      ]
    });

    columns = [
      { label: t("Province"), weight: 1.7 },
      { label: t("Status"), weight: 1.3 },
      { label: t("Autonomy"), weight: 0.9, align: "right" },
      { label: t("Charters"), weight: 2.0 },
      { label: t("Tax"), weight: 0.8, align: "right" },
      { label: t("Unrest"), weight: 0.8, align: "right" },
      { label: t("Defense"), weight: 0.9, align: "right" }
    ];
    rows = provMods.map(({ p, mods }) => [
      p.name,
      getProvinceStatusDef(mods.status).shortLabel(),
      `${mods.autonomy}% (->${mods.targetAutonomy}%)`,
      mods.charters.map(c => PROVINCE_CHARTER_CATALOG[c].shortLabel()).join(", ") || "-",
      `${rn(mods.taxRetentionMult * 100)}%`,
      `${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}`,
      `${rn(mods.defenseMod * 100)}%`
    ]);
  } else if (mode === "macroRegions") {
    if (!d.state.politics) Politics.backfillDefaults();
    Regions.backfillState(d.state);
    const regions = d.state.politics?.macroRegions ?? [];
    const summary = Regions.getStateSummary(d.state);
    const structure = (d.state.politics?.constitution?.structure ?? "unitary") as StateStructureType;

    blocks.push({
      type: "narrative",
      title: t("Macro-Regions & Governors Summary"),
      text: t(
        "{{- state}} governs {{count}} contiguous Macro-Region(s) under {{structure}}, averaging {{loyalty}}% governor loyalty and {{sprawl}}% provincial sprawl relief.",
        {
          state: fullName,
          count: summary.regionCount,
          structure: STRUCTURE_CENTRALIZATION_MODS[structure]?.label() || structure,
          loyalty: summary.avgLoyalty,
          sprawl: rn(summary.sprawlSaved * 100, 1)
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        { label: t("Macro-Regions"), value: String(summary.regionCount), tone: "accent" },
        {
          label: t("Avg Loyalty"),
          value: `${summary.avgLoyalty}%`,
          tone: summary.disloyalCount > 0 ? "negative" : "positive"
        },
        { label: t("Sprawl Relief"), value: `${rn(summary.sprawlSaved * 100, 1)}%`, tone: "positive" },
        {
          label: t("Disloyal"),
          value: String(summary.disloyalCount),
          tone: summary.disloyalCount > 0 ? "negative" : "neutral"
        }
      ]
    });

    columns = [
      { label: t("Macro-Region"), weight: 1.8 },
      { label: t("Governor"), weight: 1.8 },
      { label: t("Loyalty"), weight: 0.8, align: "right" },
      { label: t("Directive"), weight: 1.4 },
      { label: t("Provinces"), weight: 2.2 },
      { label: t("Tax"), weight: 0.7, align: "right" },
      { label: t("Unrest"), weight: 0.7, align: "right" }
    ];
    rows = regions.map(r => {
      const seat = pack.provinces?.[r.seatProvinceId];
      const mods = Regions.getProvinceModifiers(seat, d.state);
      return [
        `${r.name}${r.isCapitalRegion ? ` (${t("Crown")})` : ""}`,
        `${r.governor.title} ${r.governor.name} (Lv.${r.governor.skill})`,
        `${r.governor.loyalty}%`,
        REGION_DIRECTIVE_CATALOG[r.directive]?.shortLabel() || r.directive,
        r.provinceIds.map(pid => pack.provinces?.[pid]?.name || `#${pid}`).join(", "),
        `${mods.taxMod >= 0 ? "+" : ""}${rn(mods.taxMod * 100)}%`,
        `${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}`
      ];
    });
  } else {
    const provMetrics = d.provinces.map(p => ({
      p,
      m: getProvinceMetrics(d, p),
      mods: Autonomy.getProvinceModifiers(p, d.state)
    }));
    const ranked = [...provMetrics].sort((a, b) => b.m.population - a.m.population).slice(0, 6);
    const maxPop = Math.max(1, ...ranked.map(r => r.m.population));

    blocks.push({
      type: "narrative",
      title: t("Provincial Administration Summary"),
      text: t(
        "{{- state}} is divided into {{count}} provinces encompassing {{area}} {{unit}} and {{pop}} residents across {{burgs}} burgs.",
        {
          state: fullName,
          count: d.provinces.length,
          area: si(d.totalArea),
          unit,
          pop: si(d.totalPop),
          burgs: d.burgs.length
        }
      )
    });
    blocks.push({
      type: "kpis",
      items: [
        { label: t("Provinces"), value: String(d.provinces.length), tone: "accent" },
        { label: t("Total Population"), value: si(d.totalPop), tone: "neutral" },
        { label: t("Total Area"), value: `${si(d.totalArea)} ${unit}`, tone: "neutral" },
        { label: t("Chartered Burgs"), value: String(d.burgs.length), tone: "neutral" }
      ]
    });
    blocks.push({
      type: "bars",
      title: t("Most Populous Provinces"),
      items: ranked.map(({ p, m }) => ({
        label: p.name,
        valueText: `${si(m.population)} (${m.burgsCount} ${t("burgs")})`,
        share: (m.population / maxPop) * 100,
        color: p.color
      }))
    });

    columns = [
      { label: t("Province"), weight: 2 },
      { label: t("Form"), weight: 1.4 },
      { label: t("Status"), weight: 1.3 },
      { label: t("Capital"), weight: 1.5 },
      { label: t("Burgs"), weight: 0.8, align: "right" },
      { label: `${t("Area")} (${unit})`, weight: 1.2, align: "right" },
      { label: t("Population"), weight: 1.3, align: "right" },
      { label: t("Prosperity"), weight: 1, align: "right" }
    ];
    rows = provMetrics.map(({ p, m, mods }) => [
      p.name,
      p.formName || "-",
      `${getProvinceStatusDef(mods.status).shortLabel()} (${mods.autonomy}%)`,
      p.burg ? pack.burgs?.[p.burg]?.name || "-" : "-",
      String(m.burgsCount),
      si(m.area),
      si(m.population),
      fmtPct(Accounts.ofProvince(p.i)?.prosperity)
    ]);
  }

  blocks.push({
    type: "section",
    title: `${t("Provincial Register")} - ${modeLabel}`,
    subtitle: `${d.provinces.length} ${t("provinces")}`
  });
  blocks.push({ type: "table", columns, rows });

  downloadReportPdf(
    `Provinces - ${d.state.name} - ${modeLabel}`,
    makeReportBase(d, t("Provincial Administration Report"), `${fullName} - ${modeLabel}`, blocks, "landscape")
  );
}

function exportPoliticsCsv(d: StateDossier): void {
  const snap = Politics.analyze(d.stateId);
  if (!snap) {
    tip(t("No political data to export"), false, "error");
    return;
  }
  const traitsText = snap.ruler.traits.map(tid => RULER_TRAIT_CATALOG[tid]?.label() || tid).join(", ") || "None";
  const heirOrElection = snap.heir
    ? `${snap.heir.name} (Age ${Math.floor(snap.heir.age)}, Claim ${snap.heir.claimStrength}%)`
    : snap.nextElectionMonths !== null
      ? `${snap.nextElectionMonths}m until election`
      : snap.successionLabel;
  const rows: string[][] = [
    ["Regime", "Emergent Regime", snap.regimeLabel, snap.stateForm],
    [
      "Leadership",
      "Head of State",
      `${snap.ruler.title} ${snap.ruler.name}`,
      `House ${snap.ruler.dynasty} · Age ${Math.floor(snap.ruler.age)}`
    ],
    ["Leadership", "Ruler Traits", traitsText, snap.ruler.inRegency ? "Regency Council Active" : "Direct Rule"],
    ["Leadership", "Succession Law", snap.successionLabel, heirOrElection],
    [
      "Governance",
      "Cultural Policy",
      snap.culturalPolicyLabel,
      `${snap.provinceUnrest.length} provinces · Avg Unrest ${snap.avgUnrest}`
    ],
    ...(snap.activeCrisis
      ? [
          [
            "Crisis",
            snap.activeCrisis.label,
            `${snap.activeCrisis.monthsRemaining}m`,
            `-${snap.activeCrisis.legitimacyDrag} Legitimacy`
          ]
        ]
      : []),
    ...snap.cabinet.map(m => [
      "Cabinet",
      CABINET_ROLE_CATALOG[m.role]?.label() || m.role,
      `${m.name} (${ESTATE_CATALOG[m.estate]?.shortLabel() || m.estate})`,
      `Skill ${m.skill}/5 · ${CABINET_ROLE_CATALOG[m.role]?.effectSummary(m.skill) || ""}`
    ]),
    ["Legitimacy", "Total", String(snap.legitimacy.total), snap.legitimacy.label],
    ["Legitimacy", "Regime Pillar", String(snap.legitimacy.regimePillar), ""],
    ["Legitimacy", "Faction Support", String(snap.legitimacy.factionSupport), ""],
    ["Legitimacy", "Privilege Bonus", String(snap.legitimacy.privilegeBonus), ""],
    ["Legitimacy", "Leadership & Cabinet", String(snap.legitimacy.leadershipBonus), ""],
    ["Legitimacy", "Statutory Laws", String(snap.legitimacy.lawBonus), ""],
    ["Legitimacy", "Regency / Crisis Drag", String(snap.legitimacy.crisisPenalty), ""],
    ["Legitimacy", "Transition Penalty", String(snap.legitimacy.reformPenalty), ""],
    ["Admin", "Capacity / Sprawl", `${snap.admin.capacity} / ${snap.admin.sprawl}`, `${snap.admin.ratio}x`],
    ["Admin", "Laws Admin Cap Bonus", String(snap.admin.lawCapBonus), `${snap.lawCorruptionMod}% graft mod`],
    ["Admin", "Overextension Graft", `${snap.admin.corruptionPenalty}%`, `${snap.admin.remotenessMultiplier}x`],
    ["Admin", "Tax Efficiency", `${rn(snap.taxEfficiency * 100)}%`, ""],
    ...CONSTITUTION_PILLARS.map(({ key, label }) => [
      "Constitution",
      label(),
      getPillarOption(key, snap.constitution[key]).label(),
      snap.constitution[key]
    ]),
    ...snap.estates.map(e => [
      "Estate",
      e.label,
      `${e.clout}% (${e.approval}/100)`,
      `${e.privilegeActive ? PRIVILEGE_CATALOG[e.privilegeId].label() : "No Charter"} | ${e.drivers.join("; ")}`
    ]),
    ...snap.parliament.parties.map(p => [
      "Parliament",
      p.label,
      `${p.seats} / 100`,
      p.inCoalition ? "Coalition" : "Opposition"
    ]),
    ...snap.provinceUnrest.map(p => [
      "Province Unrest",
      p.name,
      `${p.unrest}/100 (${p.separatism}% sep)`,
      `${p.autonomous ? "Autonomous" : "Core"} | ${p.majorityCultureName} | ${p.drivers.join("; ") || "Calm"}`
    ])
  ];
  Csv.download(`State ${d.state.name} Politics`, ["Section", "Item", "Value", "Notes"], rows);
}

function exportPoliticsPdf(d: StateDossier): void {
  const snap = Politics.analyze(d.stateId);
  if (!snap) {
    tip(t("No political data to export"), false, "error");
    return;
  }
  const fullName = d.state.fullName || d.state.name;
  const adminStatus =
    snap.admin.overextension > 0
      ? t("overextended (+{{pct}}% corruption tendency)", { pct: snap.admin.corruptionPenalty })
      : t("within capacity ({{ratio}}x)", { ratio: snap.admin.ratio });

  const narrative = t(
    "{{- state}} operates as a {{regime}} ({{form}}) with {{leg}}/100 legitimacy ({{legLabel}}) and {{stab}} political stability. Administrative infrastructure provides {{cap}} capacity against {{sprawl}} empire sprawl, leaving governance {{adminStatus}}. Power rests primarily with the {{estate}} ({{clout}}% clout).",
    {
      state: fullName,
      regime: snap.regimeLabel,
      form: d.state.formName || snap.stateForm,
      leg: snap.legitimacy.total,
      legLabel: snap.legitimacy.label,
      stab: fmtPct(d.stability),
      cap: snap.admin.capacity,
      sprawl: snap.admin.sprawl,
      adminStatus,
      estate: snap.dominantEstate.label,
      clout: snap.dominantEstate.clout
    }
  );

  const traitsText = snap.ruler.traits.map(tid => RULER_TRAIT_CATALOG[tid]?.label() || tid).join(", ") || t("None");
  const heirOrElection = snap.heir
    ? `${snap.heir.name} (${t("Age")} ${Math.floor(snap.heir.age)}, ${t("Claim")} ${snap.heir.claimStrength}%)`
    : snap.nextElectionMonths !== null
      ? `${t("Next Election in")} ${snap.nextElectionMonths}m`
      : snap.successionLabel;
  const dynastyNote = snap.sharedDynastyStates.length
    ? `${t("Shared with")}: ${snap.sharedDynastyStates.map(s => s.name).join(", ")}`
    : t("Unshared House");

  const blocks: PdfReportBlock[] = [
    { type: "narrative", title: t("Constitutional & Governance Summary"), text: narrative },
    {
      type: "kpis",
      items: [
        {
          label: t("Emergent Regime"),
          value: snap.regimeLabel,
          note: `${d.state.formName || snap.stateForm}`,
          tone: "accent"
        },
        {
          label: t("Legitimacy"),
          value: `${snap.legitimacy.total}/100`,
          note: snap.legitimacy.label,
          tone: snap.legitimacy.total >= 60 ? "positive" : snap.legitimacy.total < 40 ? "negative" : "neutral"
        },
        {
          label: t("Admin Capacity"),
          value: `${snap.admin.capacity} / ${snap.admin.sprawl}`,
          note: `${snap.admin.ratio}x · +${snap.admin.corruptionPenalty}% ${t("graft")}`,
          tone: snap.admin.overextension > 0 ? "negative" : "positive"
        },
        {
          label: t("Tax Efficiency"),
          value: `${rn(snap.taxEfficiency * 100)}%`,
          note: `${t("Avg Approval")}: ${snap.avgApproval}/100`,
          tone: "neutral"
        }
      ]
    },
    { type: "section", title: t("Head of State, Dynasty & Cabinet") },
    {
      type: "keyValue",
      columns: 2,
      items: [
        {
          label: t("Head of State"),
          value: `${snap.ruler.title} ${snap.ruler.name}`,
          note: `${t("House")} ${snap.ruler.dynasty} · ${t("Age")} ${Math.floor(snap.ruler.age)} · ${traitsText}`
        },
        {
          label: t("Succession & Dynasty Ties"),
          value: `${snap.successionLabel} · ${heirOrElection}`,
          note: snap.successionCrisis?.active
            ? `${t("Active Crisis")}: ${snap.successionCrisis.claimantName}`
            : dynastyNote
        }
      ]
    },
    {
      type: "table",
      columns: [
        { label: t("Office"), weight: 1.5 },
        { label: t("Minister"), weight: 1.6 },
        { label: t("Aligned Estate"), weight: 1.3 },
        { label: t("Skill"), weight: 0.7, align: "right" },
        { label: t("Governance Bonus"), weight: 2.3 }
      ],
      rows: snap.cabinet.map(m => [
        CABINET_ROLE_CATALOG[m.role]?.label() || m.role,
        m.name,
        ESTATE_CATALOG[m.estate]?.shortLabel() || m.estate,
        `${m.skill}/5`,
        CABINET_ROLE_CATALOG[m.role]?.effectSummary(m.skill) || "-"
      ])
    },
    { type: "section", title: t("Constitutional Architecture") },
    {
      type: "keyValue",
      columns: 2,
      items: [
        ...CONSTITUTION_PILLARS.map(({ key, label }) => {
          const opt = getPillarOption(key, snap.constitution[key]);
          return { label: label(), value: opt.label(), note: opt.description() };
        }),
        {
          label: t("Legitimacy Components"),
          value: `${snap.legitimacy.total}/100`,
          note: `Base +${snap.legitimacy.base} | Regime ${snap.legitimacy.regimePillar >= 0 ? "+" : ""}${snap.legitimacy.regimePillar} | Factions ${snap.legitimacy.factionSupport >= 0 ? "+" : ""}${snap.legitimacy.factionSupport} | Laws ${snap.legitimacy.lawBonus >= 0 ? "+" : ""}${snap.legitimacy.lawBonus}`
        }
      ]
    },
    {
      type: "bars",
      title: t("Balance of Estates (Political Clout)"),
      items: snap.estates.map(e => ({
        label: e.label,
        valueText: `${e.clout}% (${t("Approval")} ${e.approval}/100)`,
        share: e.clout,
        color: e.color
      }))
    },
    { type: "section", title: t("Economic Estates & Active Privileges") },
    {
      type: "table",
      columns: [
        { label: t("Estate"), weight: 2 },
        { label: t("Clout"), weight: 0.9, align: "right" },
        { label: t("Approval"), weight: 1, align: "right" },
        { label: t("Active Charter"), weight: 1.8 },
        { label: t("Drivers"), weight: 2.5 }
      ],
      rows: snap.estates.map(e => [
        e.label,
        `${e.clout}%`,
        `${e.approval}/100`,
        e.privilegeActive ? PRIVILEGE_CATALOG[e.privilegeId].label() : "-",
        e.drivers.join("; ") || "-"
      ])
    }
  ];

  if (snap.parliament.isElected && snap.parliament.parties.length) {
    blocks.push({
      type: "section",
      title: `${t("Parliamentary Chamber")} (${snap.parliament.chamberLabel})`,
      subtitle: `${t("Coalition")}: ${snap.parliament.coalitionSeats}/100`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Party"), weight: 2.4 },
        { label: t("Seats"), weight: 1, align: "right" },
        { label: t("Role"), weight: 1.4 }
      ],
      rows: snap.parliament.parties.map(p => [
        p.label,
        `${p.seats} / 100`,
        p.inCoalition ? t("Ruling Coalition") : t("Opposition")
      ])
    });
  }

  if (snap.provinceUnrest.length) {
    blocks.push({
      type: "section",
      title: t("Cultural Policy & Provincial Unrest"),
      subtitle: `${snap.culturalPolicyLabel} · ${t("Avg Unrest")} ${snap.avgUnrest}/100`
    });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Province"), weight: 1.7 },
        { label: t("Culture"), weight: 1.4 },
        { label: t("Status"), weight: 1 },
        { label: t("Unrest"), weight: 0.9, align: "right" },
        { label: t("Separatism"), weight: 1, align: "right" },
        { label: t("Drivers"), weight: 2.2 }
      ],
      rows: snap.provinceUnrest.map(p => [
        p.name,
        p.majorityCultureName,
        p.isCapitalProvince ? t("Capital Core") : p.autonomous ? t("Autonomous") : t("Core"),
        `${p.unrest}/100`,
        `${p.separatism}%`,
        p.drivers.join("; ") || t("Calm")
      ])
    });
  }

  downloadReportPdf(
    `State - ${d.state.name} - Politics`,
    makeReportBase(d, t("Political & Constitutional Report"), fullName, blocks, "portrait")
  );
}

function formatLawModSummary(opt: ReturnType<typeof getLawOption>): string {
  const parts: string[] = [];
  if (opt.legitimacyMod) parts.push(`Legitimacy ${opt.legitimacyMod > 0 ? "+" : ""}${opt.legitimacyMod}`);
  if (opt.adminCapMod) parts.push(`Admin Cap ${opt.adminCapMod > 0 ? "+" : ""}${opt.adminCapMod}`);
  if (opt.taxEfficiencyMod)
    parts.push(`Tax Eff ${opt.taxEfficiencyMod > 0 ? "+" : ""}${rn(opt.taxEfficiencyMod * 100)}%`);
  if (opt.corruptionMod) parts.push(`Corruption ${opt.corruptionMod > 0 ? "+" : ""}${opt.corruptionMod}%`);
  if (opt.unrestMod) parts.push(`Unrest ${opt.unrestMod > 0 ? "+" : ""}${opt.unrestMod}`);
  if (opt.ruralOutputMod) parts.push(`Rural ${opt.ruralOutputMod > 0 ? "+" : ""}${rn(opt.ruralOutputMod * 100)}%`);
  if (opt.craftOutputMod) parts.push(`Craft ${opt.craftOutputMod > 0 ? "+" : ""}${rn(opt.craftOutputMod * 100)}%`);
  if (opt.devRateMod) parts.push(`Dev Rate ${opt.devRateMod > 0 ? "+" : ""}${rn(opt.devRateMod * 100)}%`);
  if (opt.popGrowthMod) parts.push(`Pop Growth ${opt.popGrowthMod > 0 ? "+" : ""}${rn(opt.popGrowthMod * 100, 1)}%`);
  if (opt.militaryPowerMod)
    parts.push(`Mil Power ${opt.militaryPowerMod > 0 ? "+" : ""}${rn(opt.militaryPowerMod * 100)}%`);
  if (opt.militaryUpkeepMod)
    parts.push(`Mil Upkeep ${opt.militaryUpkeepMod > 0 ? "+" : ""}${rn(opt.militaryUpkeepMod * 100)}%`);
  return parts.join("; ") || "Baseline";
}

function exportLawsCsv(d: StateDossier): void {
  if (!d.state.politics?.constitution || !pack.states?.[0]?.politics) Politics.backfillDefaults();
  Laws.backfillState(d.state);
  const laws = d.state.politics?.laws;
  if (!laws) {
    tip(t("No statutory laws to export"), false, "error");
    return;
  }
  const mods = computeLawModifiers(d.state);
  const rows: (string | number)[][] = [];
  for (const group of LAW_GROUPS) {
    const groupLabel = group.label();
    for (const catId of group.categories) {
      const catDef = LAW_CATEGORIES[catId];
      const opt = getLawOption(catId, laws[catId]);
      rows.push([groupLabel, catDef.label, opt.label, opt.shortLabel, opt.description, formatLawModSummary(opt)]);
    }
  }
  const bill = d.state.politics?.activeBill;
  if (bill) {
    const targetOpt = getLawOption(bill.category, bill.targetLawId);
    rows.push([
      "Active Bill",
      LAW_CATEGORIES[bill.category].label,
      targetOpt.label,
      `${bill.progress}%`,
      `Support ${bill.supportPct}% · Oppose ${bill.opposePct}%`,
      `Stalls ${bill.stalls}/3`
    ]);
  }
  for (const dm of d.state.politics?.lawDemands ?? []) {
    const dmOpt = getLawOption(dm.category, dm.targetLawId);
    rows.push([
      "Reform Demand",
      ESTATE_CATALOG[dm.estateId]?.shortLabel() || dm.estateId,
      dmOpt.label,
      dmOpt.shortLabel,
      LAW_CATEGORIES[dm.category].label,
      `+${dm.unrestPenalty} Unrest`
    ]);
  }
  const syn = getLawDoctrineSynergy(d.state.economy?.doctrine, laws);
  if (syn.bonuses.length || syn.warnings.length) {
    rows.push([
      "Doctrine Synergy",
      d.state.economy?.doctrine || "-",
      `${syn.efficiencyMod >= 0 ? "+" : ""}${rn(syn.efficiencyMod * 100, 1)}% Tax Eff`,
      "-",
      [...syn.bonuses, ...syn.warnings].join("; "),
      "-"
    ]);
  }
  rows.push([
    "Aggregate Modifiers",
    "Statutory Totals",
    `Tax ${rn(mods.taxEfficiencyMod * 100)}% / Cap ${mods.adminCapMod}`,
    `Unrest ${mods.unrestMod} / Graft ${mods.corruptionMod}%`,
    `Rural ${rn(mods.ruralOutputMod * 100)}% · Craft ${rn(mods.craftOutputMod * 100)}%`,
    `Mil ${rn(mods.militaryPowerMod * 100)}% · Upkeep ${rn(mods.militaryUpkeepMod * 100)}%`
  ]);
  Csv.download(
    `State ${d.state.name} Laws`,
    ["Group", "Category", "Enacted Law", "Short Label", "Description", "Effects"],
    rows
  );
}

function exportLawsPdf(d: StateDossier): void {
  if (!d.state.politics?.constitution || !pack.states?.[0]?.politics) Politics.backfillDefaults();
  Laws.backfillState(d.state);
  const laws = d.state.politics?.laws;
  if (!laws) {
    tip(t("No statutory laws to export"), false, "error");
    return;
  }
  const fullName = d.state.fullName || d.state.name;
  const mods = computeLawModifiers(d.state);
  const bill = d.state.politics?.activeBill ?? null;
  const enactedCount = LAW_CATEGORY_IDS.filter(cat => Boolean(laws[cat])).length;

  const billText = bill
    ? `${LAW_CATEGORIES[bill.category].label} → ${getLawOption(bill.category, bill.targetLawId).shortLabel} (${bill.progress}%)`
    : t("No active bill");

  const blocks: PdfReportBlock[] = [
    {
      type: "narrative",
      title: t("Statutory Law Code"),
      text: t(
        "{{- state}} maintains {{count}} active statutes across Governance, Economy, and Society. Combined statutory effects yield {{tax}}% tax efficiency, {{cap}} administrative capacity, {{unrest}} unrest shift, and {{mil}}% military power modifier.",
        {
          state: fullName,
          count: enactedCount,
          tax: `${mods.taxEfficiencyMod >= 0 ? "+" : ""}${rn(mods.taxEfficiencyMod * 100)}`,
          cap: `${mods.adminCapMod >= 0 ? "+" : ""}${mods.adminCapMod}`,
          unrest: `${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}`,
          mil: `${mods.militaryPowerMod >= 0 ? "+" : ""}${rn(mods.militaryPowerMod * 100)}`
        }
      )
    },
    {
      type: "kpis",
      items: [
        { label: t("Enacted Statutes"), value: `${enactedCount} / ${LAW_CATEGORY_IDS.length}`, tone: "accent" },
        { label: t("Legislative Status"), value: billText, tone: "neutral" },
        {
          label: t("Fiscal & Economy"),
          value: `${t("Tax")} ${mods.taxEfficiencyMod >= 0 ? "+" : ""}${rn(mods.taxEfficiencyMod * 100)}%`,
          note: `${t("Rural")} ${mods.ruralOutputMod >= 0 ? "+" : ""}${rn(mods.ruralOutputMod * 100)}% · ${t("Craft")} ${mods.craftOutputMod >= 0 ? "+" : ""}${rn(mods.craftOutputMod * 100)}%`,
          tone: "neutral"
        },
        {
          label: t("Order & Military"),
          value: `${t("Unrest")} ${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}`,
          note: `${t("Mil")} ${mods.militaryPowerMod >= 0 ? "+" : ""}${rn(mods.militaryPowerMod * 100)}% · ${t("Upkeep")} ${mods.militaryUpkeepMod >= 0 ? "+" : ""}${rn(mods.militaryUpkeepMod * 100)}%`,
          tone: "neutral"
        }
      ]
    }
  ];

  if (bill) {
    const targetOpt = getLawOption(bill.category, bill.targetLawId);
    blocks.push({ type: "section", title: t("Active Legislative Bill") });
    blocks.push({
      type: "keyValue",
      columns: 2,
      items: [
        { label: LAW_CATEGORIES[bill.category].label, value: `${targetOpt.label} (${bill.progress}%)` },
        {
          label: t("Estate Support"),
          value: `${t("Support")} ${bill.supportPct}% / ${t("Oppose")} ${bill.opposePct}%`,
          note: `${t("Stalls")}: ${bill.stalls}/3`
        }
      ]
    });
  }

  for (const group of LAW_GROUPS) {
    blocks.push({ type: "section", title: group.label() });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Category"), weight: 1.4 },
        { label: t("Enacted Law"), weight: 1.6 },
        { label: t("Effects & Mandate"), weight: 2.6 }
      ],
      rows: group.categories.map(catId => {
        const opt = getLawOption(catId, laws[catId]);
        return [LAW_CATEGORIES[catId].label, opt.label, `${opt.description} (${formatLawModSummary(opt)})`];
      })
    });
  }

  const lawDemands = d.state.politics?.lawDemands ?? [];
  if (lawDemands.length) {
    blocks.push({ type: "section", title: t("Political Reform Demands") });
    blocks.push({
      type: "table",
      columns: [
        { label: t("Estate"), weight: 1.3 },
        { label: t("Demanded Statute"), weight: 1.8 },
        { label: t("Unrest Pressure"), weight: 1.2 }
      ],
      rows: lawDemands.map(dm => [
        ESTATE_CATALOG[dm.estateId]?.shortLabel() || dm.estateId,
        getLawOption(dm.category, dm.targetLawId).label,
        `+${dm.unrestPenalty} ${t("Unrest")}`
      ])
    });
  }

  const syn = getLawDoctrineSynergy(d.state.economy?.doctrine, laws);
  if (syn.bonuses.length || syn.warnings.length) {
    blocks.push({ type: "section", title: t("Economic Doctrine Alignment") });
    blocks.push({
      type: "narrative",
      title: `${t("Net Tax Efficiency Shift")}: ${syn.efficiencyMod >= 0 ? "+" : ""}${rn(syn.efficiencyMod * 100, 1)}%`,
      text: [...syn.bonuses, ...syn.warnings].join(" · ")
    });
  }

  downloadReportPdf(
    `State - ${d.state.name} - Laws`,
    makeReportBase(d, t("Statutory Laws Report"), fullName, blocks, "portrait")
  );
}

export function exportStateTabCsv(d: StateDossier, tab: StateOverviewTab, regionsSubtab: RegionsSubtab): void {
  const exporters: Record<Exclude<StateOverviewTab, "regions">, (dossier: StateDossier) => void> = {
    main: exportMainCsv,
    demographics: exportDemographicsCsv,
    economic: exportEconomicCsv,
    politics: exportPoliticsCsv,
    laws: exportLawsCsv,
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
    politics: exportPoliticsPdf,
    laws: exportLawsPdf,
    geographical: exportGeographicalPdf,
    diplomacy: exportDiplomacyPdf,
    military: exportMilitaryPdf
  };
  if (tab === "regions") exportRegionsPdf(d, regionsSubtab);
  else exporters[tab](d);
}
