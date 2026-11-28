import { Controllers } from "@/controllers";
import { RELATIONS } from "@/data/diplomacy";
import { EXPENSES } from "@/data/expenses";
import { EXPENSE_LABELS, PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import { Accounts, type ProvinceGoodProduction, type StateAccounts, type StateTrade } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { PROSPERITY_LEVELS, Prosperity } from "@/model/economy/prosperity";
import { Icons } from "@/model/icons";
import { Military, type Regiment } from "@/model/political/military-generator";
import type { Province } from "@/model/political/provinces-generator";
import { Stability } from "@/model/political/stability";
import type { State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { Tags } from "@/model/tags";
import {
  convertTemperature,
  formatPrice,
  getArea,
  getAreaUnit,
  getDistance,
  getHeight,
  getMoneyUnit,
  getPeople
} from "@/model/units";
import { goodBadge } from "@/renderers/draw-goods";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Csv } from "@/services/io/csv";
import { downloadTablePdf, type PdfColumn, type PdfTableReport } from "@/services/io/pdf";
import type { Market } from "@/types/economy";
import { Dialog } from "@/ui/dialog/dialog";
import { dialogState } from "@/ui/dialog/state";
import { budgetBackground, EconomyTerms, prosperityColor, tone } from "@/ui/economy-view";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

const dialogId = "stateOverview" as const;

export type StateOverviewTab =
  | "main"
  | "demographics"
  | "economic"
  | "regions"
  | "geographical"
  | "diplomacy"
  | "military";

export type RegionsSubtab = "general" | "economy" | "goods" | "trade" | "burgs";

type TabDef = { id: StateOverviewTab; label: () => string };
const TABS: TabDef[] = [
  { id: "main", label: () => t("Main") },
  { id: "demographics", label: () => t("Demographics") },
  { id: "economic", label: () => t("Economic") },
  { id: "regions", label: () => t("Regions") },
  { id: "geographical", label: () => t("Geographical") },
  { id: "diplomacy", label: () => t("Diplomacy") },
  { id: "military", label: () => t("Military") }
];

const REGIONS_SUBTABS: { id: RegionsSubtab; label: () => string }[] = [
  { id: "general", label: () => t("General") },
  { id: "economy", label: () => t("Economics") },
  { id: "goods", label: () => t("Goods") },
  { id: "trade", label: () => t("Trade") },
  { id: "burgs", label: () => t("Burgs") }
];

const RELATION_PRIORITY: Record<string, number> = {
  Suzerain: 1,
  Vassal: 2,
  Ally: 3,
  Friendly: 4,
  Rival: 5,
  Enemy: 6,
  Suspicion: 7,
  Neutral: 8,
  Unknown: 9
};

export type CultureStat = {
  id: number;
  name: string;
  color: string;
  type: string;
  parentName: string;
  isOfficial: boolean;
  population: number;
  share: number;
  cells: number;
  area: number;
  prevailedRegions: number;
};

export type ReligionStat = {
  id: number;
  name: string;
  color: string;
  type: string;
  form: string;
  population: number;
  share: number;
  cells: number;
  area: number;
  prevailedRegions: number;
};

export type BiomeStat = {
  id: number;
  name: string;
  color: string;
  cells: number;
  area: number;
  share: number;
  habitability: number;
};

export type RiverStat = {
  id: number;
  name: string;
  type: string;
  length: number;
  discharge: number;
  width: number;
  cellsInState: number;
};

export type ProvinceGoodSummary = {
  items: {
    goodId: number;
    name: string;
    icon: string;
    unit: string;
    units: number;
    value: number;
    ruralUnits: number;
    ruralValue: number;
    urbanUnits: number;
    urbanValue: number;
    depositCells: number;
  }[];
  ruralGoodsCount: number;
  craftedGoodsCount: number;
  totalValue: number;
  totalUnits: number;
};

export type StateBurgStat = {
  id: number;
  name: string;
  provinceId: number;
  provinceName: string;
  population: number;
  group: string;
  features: string[];
  marketId: number;
  marketName: string;
  product: number;
  wealth: number;
  treasury: number | null;
  prosperity: number | null;
  craftedGoods: { goodId: number; name: string; icon: string; units: number; unit: string }[];
  tradeSales: number;
  tradePurchases: number;
  tradeVolume: number;
  x: number;
  y: number;
};

export type StateGoodRow = {
  goodId: number;
  name: string;
  icon: string;
  unit: string;
  totalValue: number;
  totalUnits: number;
  ruralValue: number;
  ruralUnits: number;
  urbanValue: number;
  urbanUnits: number;
  exportedValue: number;
  importedValue: number;
};

export type StateDiplomacyRow = {
  stateId: number;
  name: string;
  fullName: string;
  form: string;
  color: string;
  relation: string;
  relationColor: string;
  kinship: -1 | 0 | 1 | 2;
  population: number;
  gdp: number | null;
  troops: number;
};

export type UnitCompositionRow = {
  name: string;
  icon: string;
  troops: number;
  share: number;
  regiments: number;
};

export type RegimentRow = {
  regiment: Regiment;
  troops: number;
  location: string;
  unitsText: string;
};

export type ProvinceStat = {
  cells: number;
  area: number;
  ruralPop: number;
  urbanPop: number;
  totalPop: number;
  burgsCount: number;
};

export type StateDossier = {
  state: State;
  stateId: number;
  cells: number;
  totalArea: number;
  ruralPop: number;
  urbanPop: number;
  totalPop: number;
  avgDevelopment: number | null;
  eraName: string;
  majorityCulture: CultureStat | null;
  officialCultureName: string;
  majorityReligion: ReligionStat | null;
  cultures: CultureStat[];
  religions: ReligionStat[];
  provinces: Province[];
  provinceStats: Map<number, ProvinceStat>;
  provinceCellGoods: Map<number, Map<number, number>>;
  burgs: StateBurgStat[];
  accounts: StateAccounts | null;
  worldAccounts: StateAccounts | null;
  trade: StateTrade;
  stability: number | null;
  corruption: number | null;
  stateGoods: StateGoodRow[];
  markets: Market[];
  geography: {
    biomes: BiomeStat[];
    coastlineRaw: number;
    coastalCells: number;
    portCount: number;
    avgTemp: number | null;
    minTemp: number | null;
    maxTemp: number | null;
    avgPrec: number | null;
    minPrec: number | null;
    maxPrec: number | null;
    avgHeight: number | null;
    minHeight: number | null;
    maxHeight: number | null;
    highlandShare: number;
    mountainShare: number;
    rivers: RiverStat[];
  };
  diplomacy: {
    rows: StateDiplomacyRow[];
    counts: Map<string, number>;
  };
  military: {
    totalTroops: number;
    landRegiments: number;
    navalRegiments: number;
    upkeep: number;
    units: UnitCompositionRow[];
    regiments: RegimentRow[];
  };
};

let activeStateId = 0;
let activeTab: StateOverviewTab = "main";
let activeRegionsSubtab: RegionsSubtab = "general";
let activeRelationFilter = "all";
const searchQueries: Record<string, string> = {};
let lastDossier: StateDossier | null = null;

/** Open the comprehensive state overview popup for a living state */
function open(stateId: number, initialTab?: StateOverviewTab): void {
  void Icons.retry("goods");
  const state = pack.states[stateId];
  if (!stateId || !state || state.removed) {
    tip(t("Invalid state selected"), false, "error");
    return;
  }

  if (stateId !== activeStateId) {
    activeRelationFilter = "all";
    for (const key of Object.keys(searchQueries)) delete searchQueries[key];
  }
  activeStateId = stateId;
  if (initialTab) activeTab = initialTab;

  renderShell();
  refresh();

  Dialog.open(dialogId, {
    title: t("State Information: {{- state}}", { state: state.fullName || state.name }),
    width: "min(72em, calc(100vw - 24px))",
    maxHeight: Math.max(420, window.innerHeight - 20),
    resizable: true,
    rememberPosition: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: close
  });
}

function close(): void {
  activeStateId = 0;
  lastDossier = null;
  Dialog.destroy(dialogId);
}

function refresh(): void {
  if (!activeStateId || !findEl(dialogId)) return;
  const dossier = collectStateDossier(activeStateId);
  if (!dossier) {
    close();
    return;
  }
  lastDossier = dossier;

  Dialog.update(dialogId, {
    title: t("State Information: {{- state}}", { state: dossier.state.fullName || dossier.state.name })
  });

  const bannerEl = findEl("stateOverviewBanner");
  if (bannerEl) bannerEl.innerHTML = renderBanner(dossier);

  const tabsEl = findEl("stateOverviewTabs");
  if (tabsEl) tabsEl.innerHTML = renderTabs();

  const bodyEl = findEl("stateOverviewBody");
  if (bodyEl) {
    bodyEl.innerHTML = renderActiveTab(dossier);
    triggerStateCoa(dossier.state);
  }
}

function renderShell(): void {
  Dialog.destroy(dialogId);
  const html = /* html */ `<div id="${dialogId}" class="dialog stable stateOverviewDialog">
    ${renderStyle()}
    <div id="stateOverviewBanner" class="so-banner"></div>
    <div id="stateOverviewTabs" class="so-tabs" role="tablist"></div>
    <div id="stateOverviewBody" class="so-body"></div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  const root = ensureEl(dialogId);
  root.addEventListener("click", onClick);
  root.addEventListener("input", onInput);
}

function triggerStateCoa(state: State): void {
  if (!state.coa || ("custom" in state.coa && Boolean(state.coa.custom))) return;
  if (findEl("stateOverviewCoa")) {
    try {
      void EmblemRenderer.trigger(`stateCOA${state.i}`, state.coa);
    } catch {
      // ignore if emblems layer SVG is absent in tests
    }
  }
}

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  if (!lastDossier) return;

  const tabBtn = target.closest<HTMLElement>("[data-tab]");
  if (tabBtn) {
    const nextTab = tabBtn.dataset.tab as StateOverviewTab;
    if (nextTab && nextTab !== activeTab) {
      activeTab = nextTab;
      refresh();
      const bodyEl = findEl("stateOverviewBody");
      if (bodyEl) bodyEl.scrollTop = 0;
    }
    return;
  }

  const subtabBtn = target.closest<HTMLElement>("[data-subtab]");
  if (subtabBtn) {
    const nextSub = subtabBtn.dataset.subtab as RegionsSubtab;
    if (nextSub && nextSub !== activeRegionsSubtab) {
      activeRegionsSubtab = nextSub;
      refresh();
    }
    return;
  }

  const relBtn = target.closest<HTMLElement>("[data-rel-filter]");
  if (relBtn) {
    activeRelationFilter = relBtn.dataset.relFilter || "all";
    refresh();
    return;
  }

  const actionEl = target.closest<HTMLElement>("[data-action]");
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  const id = Number(actionEl.dataset.id || 0);
  const stateId = lastDossier.stateId;

  if (action === "refresh") {
    refresh();
    return;
  }
  if (action === "openStatesEditor") return void Controllers.StatesEditor.open();
  if (action === "openProvincesEditor") {
    dialogState.set("provincesEditor", "filters", { stateId, search: "" });
    return void Controllers.ProvincesEditor.open();
  }
  if (action === "openDiplomacyEditor") return void Controllers.DiplomacyEditor.open(stateId);
  if (action === "openMilitaryOverview") return void Controllers.MilitaryOverview.open();
  if (action === "openBudgetEditor") return void Controllers.StateBudgetEditor.open(stateId, () => refresh());
  if (action === "openEconomyOverview") return void Controllers.EconomyOverview.open("state", stateId);
  if (action === "openProvinceEconomy" && id) return void Controllers.EconomyOverview.open("province", id);
  if (action === "openMarket" && id) return void Controllers.MarketOverview.open(id);
  if (action === "openRiver" && id) return void Controllers.RiverEditor.open(`river${id}`);
  if (action === "openBurgEditor" && id) return void Controllers.BurgEditor.open(id);
  if (action === "openBurgEconomy" && id) return void Controllers.BurgEconomyOverview.open(id);
  if (action === "openRegimentEditor" && id) return void Controllers.RegimentEditor.open(`#regiment${stateId}-${id}`);
  if (action === "inspectState" && id) {
    open(id, activeTab);
    return;
  }
  if (action === "zoomPoint") {
    const x = Number(actionEl.dataset.x);
    const y = Number(actionEl.dataset.y);
    const scale = Number(actionEl.dataset.scale || 4);
    if (Number.isFinite(x) && Number.isFinite(y)) zoomTo(x, y, scale, 1200);
    return;
  }
  if (action === "exportRegionsCsv") {
    exportRegionsCsv(lastDossier, activeRegionsSubtab);
    return;
  }
  if (action === "exportRegionsPdf") {
    const mode = activeRegionsSubtab === "burgs" ? "general" : activeRegionsSubtab;
    exportRegionsPdf(lastDossier, mode);
    return;
  }
}

function onInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!input.classList.contains("so-search")) return;
  const scope = input.dataset.searchScope || activeTab;
  const query = input.value;
  searchQueries[scope] = query;
  applySearchFilterInPlace(scope, query);
}

function applySearchFilterInPlace(scope: string, rawQuery: string): void {
  const body = findEl("stateOverviewBody");
  if (!body) return;
  const q = rawQuery.trim().toLowerCase();
  const sections = body.querySelectorAll<HTMLElement>(`[data-filter-group="${scope}"]`);
  sections.forEach(group => {
    const rows = group.querySelectorAll<HTMLElement>("[data-search]");
    let visible = 0;
    rows.forEach(row => {
      const matchesRelation =
        scope !== "diplomacy" || activeRelationFilter === "all" || row.dataset.relation === activeRelationFilter;
      const hay = row.dataset.search || "";
      const matchesText = !q || hay.includes(q);
      const show = matchesRelation && matchesText;
      row.hidden = !show;
      if (show) visible++;
    });
    const counter = body.querySelector<HTMLElement>(`[data-filter-count="${group.dataset.filterId || scope}"]`);
    if (counter) counter.textContent = `${visible} / ${rows.length}`;
    const emptyNotice = group.querySelector<HTMLElement>(".so-empty-filter");
    if (emptyNotice) emptyNotice.hidden = visible > 0 || rows.length === 0;
  });
}

function collectStateDossier(stateId: number): StateDossier | null {
  const state = pack.states[stateId];
  if (!stateId || !state || state.removed) return null;

  const cells = pack.cells;
  const popScale = options.map.units.population.scale || 1000;
  const urbanRate = options.map.units.population.urbanization?.rate ?? 0.2;
  const spacingFallback = grid?.spacing || 10;

  let cellCount = 0;
  let totalArea = 0;
  let ruralPop = 0;
  let urbanPop = 0;

  let devWeightedSum = 0;
  let devWeightTotal = 0;

  const cultureStats = new Map<number, { pop: number; cells: number; area: number }>();
  const religionStats = new Map<number, { pop: number; cells: number; area: number }>();
  const biomeStats = new Map<number, { cells: number; area: number }>();
  const provCulturePop = new Map<number, Map<number, number>>();
  const provReligionPop = new Map<number, Map<number, number>>();
  const provinceCellGoods = new Map<number, Map<number, number>>();
  const riverCellCounts = new Map<number, number>();

  let minH = Infinity;
  let maxH = -Infinity;
  let sumH = 0;
  let highlandCells = 0;
  let mountainCells = 0;

  let minTemp = Infinity;
  let maxTemp = -Infinity;
  let sumTemp = 0;
  let tempCount = 0;

  let minPrec = Infinity;
  let maxPrec = -Infinity;
  let sumPrec = 0;
  let precCount = 0;

  let coastlineRaw = 0;
  let coastalCells = 0;

  const nCells = cells.i?.length ?? cells.state?.length ?? 0;
  const stateProvinces = (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === stateId);
  const validProvinceIds = new Set(stateProvinces.map(p => p.i));
  const provinceStats = new Map<number, ProvinceStat>(
    stateProvinces.map(p => [p.i, { cells: 0, area: 0, ruralPop: 0, urbanPop: 0, totalPop: 0, burgsCount: 0 }])
  );

  for (let c = 0; c < nCells; c++) {
    if (cells.state[c] !== stateId) continue;
    const h = cells.h?.[c] ?? 20;
    if (h < 20) continue;

    cellCount++;
    const rawArea = cells.area?.[c] || 0;
    const cellArea = getArea(rawArea);
    totalArea += cellArea;

    const cellRural = (cells.pop?.[c] || 0) * popScale;
    ruralPop += cellRural;

    const provId = cells.province?.[c] || 0;
    const cultureId = cells.culture?.[c] || 0;
    const religionId = cells.religion?.[c] || 0;
    const biomeId = cells.biome?.[c] || 0;

    // Track cell-level resource deposits per province
    const goodId = cells.good?.[c] || 0;
    if (goodId && validProvinceIds.has(provId)) {
      let map = provinceCellGoods.get(provId);
      if (!map) {
        map = new Map();
        provinceCellGoods.set(provId, map);
      }
      map.set(goodId, (map.get(goodId) || 0) + 1);
    }

    // Cultures & Religions
    const cEntry = cultureStats.get(cultureId) ?? { pop: 0, cells: 0, area: 0 };
    cEntry.pop += cellRural;
    cEntry.cells += 1;
    cEntry.area += cellArea;
    cultureStats.set(cultureId, cEntry);

    const rEntry = religionStats.get(religionId) ?? { pop: 0, cells: 0, area: 0 };
    rEntry.pop += cellRural;
    rEntry.cells += 1;
    rEntry.area += cellArea;
    religionStats.set(religionId, rEntry);

    if (validProvinceIds.has(provId)) {
      const pStat = provinceStats.get(provId)!;
      pStat.cells += 1;
      pStat.area += cellArea;
      pStat.ruralPop += cellRural;

      let pc = provCulturePop.get(provId);
      if (!pc) {
        pc = new Map();
        provCulturePop.set(provId, pc);
      }
      pc.set(cultureId, (pc.get(cultureId) || 0) + Math.max(0.001, cellRural));

      let pr = provReligionPop.get(provId);
      if (!pr) {
        pr = new Map();
        provReligionPop.set(provId, pr);
      }
      pr.set(religionId, (pr.get(religionId) || 0) + Math.max(0.001, cellRural));
    }

    // Biomes
    const bEntry = biomeStats.get(biomeId) ?? { cells: 0, area: 0 };
    bEntry.cells += 1;
    bEntry.area += cellArea;
    biomeStats.set(biomeId, bEntry);

    // Elevation
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    sumH += h;
    if (h >= 50) highlandCells++;
    if (h >= 70) mountainCells++;

    // Development
    const dev = cells.development?.[c] || 0;
    if (dev > 0) {
      const weight = Math.max(1, cells.pop?.[c] || 0);
      devWeightedSum += dev * weight;
      devWeightTotal += weight;
    }

    // Climate (temperature & precipitation on grid cell)
    const g = cells.g?.[c];
    if (g !== undefined) {
      const tempVal = grid?.cells?.temp?.[g];
      if (tempVal !== undefined) {
        if (tempVal < minTemp) minTemp = tempVal;
        if (tempVal > maxTemp) maxTemp = tempVal;
        sumTemp += tempVal;
        tempCount++;
      }
      const precVal = grid?.cells?.prec?.[g];
      if (precVal !== undefined) {
        if (precVal < minPrec) minPrec = precVal;
        if (precVal > maxPrec) maxPrec = precVal;
        sumPrec += precVal;
        precCount++;
      }
    }

    // Rivers
    const riverId = cells.r?.[c] || 0;
    if (riverId) riverCellCounts.set(riverId, (riverCellCounts.get(riverId) || 0) + 1);

    // Coastline length: sum shared Voronoi edge lengths against water neighbor cells
    const neighbors = cells.c?.[c];
    if (neighbors?.length) {
      let isCoastal = false;
      for (const nb of neighbors) {
        if ((cells.h?.[nb] ?? 20) < 20) {
          isCoastal = true;
          coastlineRaw += sharedEdgeLength(c, nb, rawArea, spacingFallback);
        }
      }
      if (isCoastal) coastalCells++;
    }
  }

  // Burgs in the state (including shared-cell and flying burgs)
  const livingBurgs = (pack.burgs ?? []).filter(
    b => b?.i && !b.removed && (b.state ?? cells.state?.[b.cell]) === stateId
  );

  // Deal volumes indexed per burg in a single pass over pack.deals
  const burgTradeTotals = new Map<number, { sales: number; purchases: number }>();
  for (const deal of pack.deals ?? []) {
    const [burgId, , , kind] = deal;
    if (kind === DEAL_KINDS.kept || kind === DEAL_KINDS.demand) continue;
    const value = Deals.getGoodsValue(deal);
    const entry = burgTradeTotals.get(burgId) ?? { sales: 0, purchases: 0 };
    if (kind === DEAL_KINDS.sale) entry.sales += value;
    else if (kind === DEAL_KINDS.input) entry.purchases += value;
    burgTradeTotals.set(burgId, entry);
  }

  let portCount = 0;
  const burgs: StateBurgStat[] = livingBurgs.map(b => {
    if (b.port) portCount++;
    const burgPop = Math.round((b.population || 0) * popScale * urbanRate);
    urbanPop += burgPop;

    const cId = b.culture ?? cells.culture?.[b.cell] ?? state.culture ?? 0;
    const rId = cells.religion?.[b.cell] ?? 0;
    const provId = cells.province?.[b.cell] || 0;

    const cEntry = cultureStats.get(cId) ?? { pop: 0, cells: 0, area: 0 };
    cEntry.pop += burgPop;
    cultureStats.set(cId, cEntry);

    const rEntry = religionStats.get(rId) ?? { pop: 0, cells: 0, area: 0 };
    rEntry.pop += burgPop;
    religionStats.set(rId, rEntry);

    if (validProvinceIds.has(provId)) {
      const pStat = provinceStats.get(provId)!;
      pStat.burgsCount += 1;
      pStat.urbanPop += burgPop;

      let pc = provCulturePop.get(provId);
      if (!pc) {
        pc = new Map();
        provCulturePop.set(provId, pc);
      }
      pc.set(cId, (pc.get(cId) || 0) + burgPop);

      let pr = provReligionPop.get(provId);
      if (!pr) {
        pr = new Map();
        provReligionPop.set(provId, pr);
      }
      pr.set(rId, (pr.get(rId) || 0) + burgPop);
    }

    const features: string[] = [];
    if (b.capital) features.push(t("Capital"));
    if (b.port) features.push(t("Port"));
    if (b.citadel) features.push(t("Citadel"));
    if (b.walls) features.push(t("Walls"));
    if (b.plaza) features.push(t("Plaza"));
    if (b.temple) features.push(t("Temple"));
    if (b.shanty) features.push(t("Shanty"));
    if (b.flying) features.push(t("Skyburg"));

    const market = Markets.ofBurg(b);
    const marketId = market?.i ?? 0;
    const marketName = market ? Markets.getName(market) : "";

    const product = b.product ?? 0;
    const wealth = burgPop > 0 && b.product !== undefined ? product / burgPop : 0;
    const living = Prosperity.getBurg(b.i!);
    const trade = burgTradeTotals.get(b.i!) ?? { sales: 0, purchases: 0 };

    const craftedGoods = (b.production ?? [])
      .slice()
      .sort((a, z) => z[1] - a[1])
      .slice(0, 4)
      .map(([gId, units]) => {
        const good = Goods.get(gId);
        return { goodId: gId, name: good?.name ?? `#${gId}`, icon: good?.icon ?? "", units, unit: good?.unit ?? "" };
      });

    return {
      id: b.i!,
      name: b.name || "",
      provinceId: provId,
      provinceName: provId ? pack.provinces[provId]?.name || "" : "",
      population: burgPop,
      group: b.group || b.type || "",
      features,
      marketId,
      marketName,
      product,
      wealth,
      treasury: b.treasury ?? null,
      prosperity: living?.prosperity ?? null,
      craftedGoods,
      tradeSales: trade.sales,
      tradePurchases: trade.purchases,
      tradeVolume: trade.sales + trade.purchases,
      x: b.x,
      y: b.y
    };
  });
  burgs.sort((a, b) => b.population - a.population);

  const totalPop = Math.round(ruralPop + urbanPop);
  const roundedRural = Math.round(ruralPop);
  const roundedUrban = Math.round(urbanPop);

  for (const p of stateProvinces) {
    const pStat = provinceStats.get(p.i)!;
    if (pStat.cells > 0 || pStat.burgsCount > 0) {
      pStat.totalPop = Math.round(pStat.ruralPop + pStat.urbanPop);
      if (!pStat.cells) pStat.area = getArea(p.area || 0);
      if (!pStat.burgsCount) pStat.burgsCount = p.burgs?.length || 0;
    } else {
      pStat.area = getArea(p.area || 0);
      pStat.ruralPop = getPeople(p.rural || 0, 0);
      pStat.urbanPop = getPeople(0, p.urban || 0);
      pStat.totalPop = getPeople(p.rural || 0, p.urban || 0);
      pStat.burgsCount = p.burgs?.length || 0;
    }
  }

  // Fallback area/cells if minimal mock omits cell coordinates
  if (!cellCount && state.cells) {
    cellCount = state.cells;
    totalArea = getArea(state.area || 0);
  }
  const effectiveArea = totalArea || getArea(state.area || 0);

  // Prevailed province counts
  const culturePrevailCount = countPrevailedRegions(provCulturePop);
  const religionPrevailCount = countPrevailedRegions(provReligionPop);

  const cultures: CultureStat[] = Array.from(cultureStats.entries())
    .map(([id, stat]) => {
      const c = pack.cultures?.[id];
      const parentId = c ? Cultures.getParent(id) : 0;
      const parentName = parentId ? pack.cultures?.[parentId]?.name || "" : "";
      return {
        id,
        name: c?.name || t("Unknown"),
        color: c?.color || "#999",
        type: c?.type || "Generic",
        parentName,
        isOfficial: id === state.culture,
        population: Math.round(stat.pop),
        share: totalPop > 0 ? (stat.pop / totalPop) * 100 : 0,
        cells: stat.cells,
        area: stat.area,
        prevailedRegions: culturePrevailCount.get(id) || 0
      };
    })
    .sort((a, b) => b.population - a.population || b.cells - a.cells);

  const religions: ReligionStat[] = Array.from(religionStats.entries())
    .map(([id, stat]) => {
      const r = pack.religions?.[id];
      return {
        id,
        name: r?.name || t("No religion"),
        color: r?.color || "#999",
        type: r?.type || "",
        form: r?.form || "",
        population: Math.round(stat.pop),
        share: totalPop > 0 ? (stat.pop / totalPop) * 100 : 0,
        cells: stat.cells,
        area: stat.area,
        prevailedRegions: religionPrevailCount.get(id) || 0
      };
    })
    .sort((a, b) => b.population - a.population || b.cells - a.cells);

  const biomes: BiomeStat[] = Array.from(biomeStats.entries())
    .map(([id, stat]) => {
      const b = pack.biomes?.[id];
      return {
        id,
        name: b?.name || `${t("Biome")} #${id}`,
        color: b?.color || "#ccc",
        cells: stat.cells,
        area: stat.area,
        share: effectiveArea > 0 ? (stat.area / effectiveArea) * 100 : 0,
        habitability: b?.habitability ?? 0
      };
    })
    .sort((a, b) => b.area - a.area || b.cells - a.cells);

  const rivers: RiverStat[] = Array.from(riverCellCounts.entries())
    .flatMap(([rId, cellsInState]) => {
      const river = pack.rivers?.find(r => r.i === rId);
      if (!river) return [];
      return [
        {
          id: river.i,
          name: river.name,
          type: river.type || "",
          length: river.length || 0,
          discharge: river.discharge || 0,
          width: river.width || 0,
          cellsInState
        }
      ];
    })
    .sort((a, b) => b.length - a.length || b.discharge - a.discharge);

  const avgDevelopment = devWeightTotal > 0 ? devWeightedSum / devWeightTotal : null;
  const eraName = avgDevelopment !== null && options.map.eras?.length ? Development.getEra(avgDevelopment) : "";

  const accounts = Accounts.ofState(stateId);
  const worldAccounts = Accounts.getWorld();
  const trade = Accounts.getTrade(stateId);
  const stability = Stability.get(stateId)?.stability ?? null;
  const corruption = state.economy ? Corruption.ofState(state, state.economy.collected) : null;

  // Goods aggregation across state output, province detailed goods, and state trade
  const stateGoods = aggregateStateGoods(stateId, stateProvinces, trade);
  const markets = (pack.markets ?? []).filter(m => Markets.getState(m) === stateId);

  // Diplomacy
  const diplomacyRows: StateDiplomacyRow[] = [];
  const relationCounts = new Map<string, number>();
  for (const other of pack.states ?? []) {
    if (!other?.i || other.removed || other.i === stateId) continue;
    const rawRel = state.diplomacy?.[other.i];
    const rel = rawRel && rawRel !== "x" ? rawRel : "Neutral";
    relationCounts.set(rel, (relationCounts.get(rel) || 0) + 1);
    const otherPop = getPeople(other.rural || 0, other.urban || 0);
    const otherAcc = Accounts.ofState(other.i);
    const otherTroops = (other.military ?? []).reduce((sum, reg) => sum + Military.getTroops(reg.a), 0);
    diplomacyRows.push({
      stateId: other.i,
      name: other.name,
      fullName: other.fullName || other.name,
      form: other.formName || other.form || "",
      color: other.color || "#ccc",
      relation: rel,
      relationColor: RELATIONS[rel]?.color || "#d0d0d0",
      kinship: Cultures.getKinship(state.culture, other.culture),
      population: otherPop,
      gdp: otherAcc?.product ?? null,
      troops: otherTroops
    });
  }
  diplomacyRows.sort(
    (a, b) =>
      (RELATION_PRIORITY[a.relation] ?? 99) - (RELATION_PRIORITY[b.relation] ?? 99) || b.population - a.population
  );

  // Military
  const regimentsRaw = state.military ?? [];
  const unitIconMap = new Map((options.map.military?.units ?? []).map(u => [u.name, u.icon || ""]));
  const unitAgg = new Map<string, { troops: number; regiments: number }>();
  let totalTroops = 0;
  let landRegiments = 0;
  let navalRegiments = 0;

  const regimentRows: RegimentRow[] = regimentsRaw.map(reg => {
    const troops = Military.getTroops(reg.a);
    totalTroops += troops;
    if (reg.n) navalRegiments++;
    else landRegiments++;

    const unitParts: string[] = [];
    for (const [uName, points] of Object.entries(reg.u ?? {})) {
      if (!points) continue;
      const uTroops = Military.getTroops(points);
      unitParts.push(`${uName}: ${si(uTroops)}`);
      const agg = unitAgg.get(uName) ?? { troops: 0, regiments: 0 };
      agg.troops += uTroops;
      agg.regiments += 1;
      unitAgg.set(uName, agg);
    }

    const pId = reg.cell !== undefined ? cells.province?.[reg.cell] || 0 : 0;
    const bId = reg.cell !== undefined ? cells.burg?.[reg.cell] || 0 : 0;
    const locParts = [
      bId && pack.burgs[bId] ? pack.burgs[bId].name : "",
      pId && pack.provinces[pId] ? pack.provinces[pId].name : ""
    ].filter(Boolean);

    return {
      regiment: reg,
      troops,
      location: locParts.join(", ") || `(${rn(reg.x)}, ${rn(reg.y)})`,
      unitsText: unitParts.join(", ")
    };
  });
  regimentRows.sort((a, b) => b.troops - a.troops);

  const unitTotal = Math.max(
    1,
    Array.from(unitAgg.values()).reduce((sum, item) => sum + item.troops, 0)
  );
  const unitRows: UnitCompositionRow[] = Array.from(unitAgg.entries())
    .map(([name, agg]) => ({
      name,
      icon: unitIconMap.get(name) || "",
      troops: agg.troops,
      share: (agg.troops / unitTotal) * 100,
      regiments: agg.regiments
    }))
    .sort((a, b) => b.troops - a.troops);

  return {
    state,
    stateId,
    cells: cellCount,
    totalArea: effectiveArea,
    ruralPop: roundedRural,
    urbanPop: roundedUrban,
    totalPop,
    avgDevelopment,
    eraName,
    majorityCulture: cultures[0] ?? null,
    officialCultureName: pack.cultures?.[state.culture]?.name || t("Unknown"),
    majorityReligion: religions[0] ?? null,
    cultures,
    religions,
    provinces: stateProvinces,
    provinceStats,
    provinceCellGoods,
    burgs,
    accounts,
    worldAccounts,
    trade,
    stability,
    corruption,
    stateGoods,
    markets,
    geography: {
      biomes,
      coastlineRaw,
      coastalCells,
      portCount,
      avgTemp: tempCount ? sumTemp / tempCount : null,
      minTemp: tempCount ? minTemp : null,
      maxTemp: tempCount ? maxTemp : null,
      avgPrec: precCount ? sumPrec / precCount : null,
      minPrec: precCount ? minPrec : null,
      maxPrec: precCount ? maxPrec : null,
      avgHeight: cellCount ? sumH / cellCount : null,
      minHeight: cellCount && minH < Infinity ? minH : null,
      maxHeight: cellCount && maxH > -Infinity ? maxH : null,
      highlandShare: cellCount ? (highlandCells / cellCount) * 100 : 0,
      mountainShare: cellCount ? (mountainCells / cellCount) * 100 : 0,
      rivers
    },
    diplomacy: {
      rows: diplomacyRows,
      counts: relationCounts
    },
    military: {
      totalTroops,
      landRegiments,
      navalRegiments,
      upkeep: Military.getUpkeep(stateId),
      units: unitRows,
      regiments: regimentRows
    }
  };
}

function sharedEdgeLength(cellA: number, cellB: number, areaFallback: number, spacingFallback: number): number {
  const verticesA = pack.cells.v?.[cellA];
  const verticesB = pack.cells.v?.[cellB];
  const points = pack.vertices?.p;
  if (verticesA?.length && verticesB?.length && points?.length) {
    const shared: [number, number][] = [];
    for (const v of verticesA) {
      if (verticesB.includes(v) && points[v]) shared.push(points[v]);
    }
    if (shared.length >= 2) {
      return Math.hypot(shared[0][0] - shared[1][0], shared[0][1] - shared[1][1]);
    }
  }
  return areaFallback > 0 ? Math.sqrt(areaFallback) : spacingFallback;
}

function countPrevailedRegions(perProvince: Map<number, Map<number, number>>): Map<number, number> {
  const counts = new Map<number, number>();
  for (const tally of perProvince.values()) {
    let bestId = -1;
    let bestScore = -1;
    for (const [id, score] of tally.entries()) {
      if (score > bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
    if (bestId >= 0) counts.set(bestId, (counts.get(bestId) || 0) + 1);
  }
  return counts;
}

function aggregateStateGoods(stateId: number, provinces: Province[], trade: StateTrade): StateGoodRow[] {
  const byGood = new Map<number, StateGoodRow>();
  const ensureRow = (goodId: number) => {
    let row = byGood.get(goodId);
    if (!row) {
      const good = Goods.get(goodId);
      row = {
        goodId,
        name: good?.name ?? `#${goodId}`,
        icon: good?.icon ?? "",
        unit: good?.unit ?? "",
        totalValue: 0,
        totalUnits: 0,
        ruralValue: 0,
        ruralUnits: 0,
        urbanValue: 0,
        urbanUnits: 0,
        exportedValue: 0,
        importedValue: 0
      };
      byGood.set(goodId, row);
    }
    return row;
  };

  let hadProvinceDetails = false;
  for (const province of provinces) {
    const details: ProvinceGoodProduction[] | null = Accounts.getProvinceGoods(province.i);
    if (!details?.length) continue;
    hadProvinceDetails = true;
    for (const item of details) {
      const row = ensureRow(item.goodId);
      row.totalValue += item.value;
      row.totalUnits += item.units;
      row.ruralValue += item.ruralValue;
      row.ruralUnits += item.ruralUnits;
      row.urbanValue += item.urbanValue;
      row.urbanUnits += item.urbanUnits;
    }
  }

  if (!hadProvinceDetails) {
    const output = Accounts.getOutput(stateId);
    output.forEach((value, goodId) => {
      if (value > 0) {
        const row = ensureRow(goodId);
        row.totalValue += value;
      }
    });
  }

  trade.exported.forEach((value, goodId) => {
    if (value > 0) ensureRow(goodId).exportedValue = value;
  });
  trade.imported.forEach((value, goodId) => {
    if (value > 0) ensureRow(goodId).importedValue = value;
  });

  return Array.from(byGood.values()).sort(
    (a, b) => b.totalValue - a.totalValue || b.exportedValue + b.importedValue - (a.exportedValue + a.importedValue)
  );
}

function collectProvinceGoodSummary(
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

function renderGoodIcon(goodId: number): string {
  const good = Goods.get(goodId);
  if (!good?.icon) return "";
  if (typeof styles !== "undefined" && styles?.goods?.groups?.goodsIcons) {
    return `<svg width="1.25em" height="1.25em" class="so-good-svg">${goodBadge(good)}</svg>`;
  }
  if (!good.icon.startsWith("goods-")) return `<span class="so-good-icon">${escapeHtml(good.icon)}</span>`;
  return `<span class="so-swatch" style="background: ${escapeHtml(good.color || "#ccc")}"></span>`;
}

// --- Rendering ---

function renderBanner(d: StateDossier): string {
  const { state } = d;
  const color = state.color || "#ccc";
  const form = state.formName || state.form || t("State");
  const areaText = `${si(d.totalArea)} ${getAreaUnit()}`;
  return /* html */ `
    <div class="so-banner-left">
      <span class="so-swatch-lg" style="background: ${escapeHtml(color)}"></span>
      <div>
        <div class="so-banner-title">${escapeHtml(state.fullName || state.name)}</div>
        <div class="so-banner-sub">${escapeHtml(form)} · ${si(d.totalPop)} ${t("people")} · ${areaText} · ${d.provinces.length} ${t("provinces")}</div>
      </div>
    </div>
    <div class="so-banner-actions">
      <button type="button" data-action="openStatesEditor" class="icon-flag" data-tip="${t("Open States Editor")}">${t("States Editor")}</button>
      <button type="button" data-action="refresh" class="icon-cw" data-tip="${t("Refresh")}"></button>
    </div>`;
}

function renderTabs(): string {
  return TABS.map(
    tab =>
      `<button type="button" role="tab" aria-selected="${activeTab === tab.id}" class="so-tab ${activeTab === tab.id ? "active" : ""}" data-tab="${tab.id}">${tab.label()}</button>`
  ).join("");
}

function renderActiveTab(d: StateDossier): string {
  switch (activeTab) {
    case "main":
      return renderMainTab(d);
    case "demographics":
      return renderDemographicsTab(d);
    case "economic":
      return renderEconomicTab(d);
    case "regions":
      return renderRegionsTab(d);
    case "geographical":
      return renderGeographicalTab(d);
    case "diplomacy":
      return renderDiplomacyTab(d);
    case "military":
      return renderMilitaryTab(d);
  }
}

function renderKpiCard(label: string, value: string, note = "", tipText = ""): string {
  return `<div class="so-card" ${tipText ? `data-tip="${escapeHtml(tipText)}"` : ""}>
    <div class="so-card-label">${escapeHtml(label)}</div>
    <div class="so-card-value">${value}</div>
    ${note ? `<div class="so-card-note">${note}</div>` : ""}
  </div>`;
}

function renderSearchToolbar(scope: string, placeholder: string, extraHtml = ""): string {
  const value = searchQueries[scope] ?? "";
  return `<div class="so-toolbar">
    <label class="so-search-wrap">
      <span>${t("Filter")}:</span>
      <input type="search" class="so-search" data-search-scope="${scope}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" />
    </label>
    ${extraHtml}
  </div>`;
}

function rowFilterAttrs(scope: string, terms: string, relation?: string): string {
  const hay = terms.toLowerCase();
  const q = (searchQueries[scope] ?? "").trim().toLowerCase();
  const relMatch = scope !== "diplomacy" || activeRelationFilter === "all" || relation === activeRelationFilter;
  const hidden = !relMatch || (q !== "" && !hay.includes(q));
  const relAttr = relation ? ` data-relation="${escapeHtml(relation)}"` : "";
  return `data-search="${escapeHtml(hay)}"${relAttr}${hidden ? " hidden" : ""}`;
}

function renderMainTab(d: StateDossier): string {
  const { state, stateId } = d;
  const capital = state.capital ? pack.burgs?.[state.capital] : undefined;
  const capitalHtml =
    capital && !capital.removed
      ? `<button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${capital.x}" data-y="${capital.y}" data-scale="6">${escapeHtml(capital.name || "")}</button>`
      : `<span class="so-muted">${t("None")}</span>`;

  const majCulture = d.majorityCulture
    ? `${escapeHtml(d.majorityCulture.name)} (${rn(d.majorityCulture.share, 1)}%)`
    : t("None");
  const cultureNote =
    d.majorityCulture && d.majorityCulture.name !== d.officialCultureName
      ? t("Official: {{- culture}}", { culture: d.officialCultureName })
      : t("Matches official state culture");

  const majReligion = d.majorityReligion
    ? `${escapeHtml(d.majorityReligion.name)} (${rn(d.majorityReligion.share, 1)}%)`
    : t("None");

  const prosperityText =
    d.accounts?.prosperity != null
      ? `${rn(d.accounts.prosperity * 100)}% (${PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(d.accounts.prosperity)]})`
      : "—";

  const devText = d.avgDevelopment !== null ? `${rn(d.avgDevelopment, 1)}` : "—";
  const stabText = d.stability !== null ? `${rn(d.stability * 100)}%` : "—";
  const corrText =
    d.corruption !== null ? t("Corruption: {{rate}}%", { rate: rn(d.corruption) }) : t("No economy data");

  const tags = (state.tags ?? []).map(tag => `<span class="so-pill">#${escapeHtml(tag)}</span>`).join("");

  return /* html */ `
    <div class="so-hero">
      <div class="so-coa-box">
        <svg id="stateOverviewCoa" width="104" height="104" viewBox="0 0 200 200">
          <use href="#stateCOA${stateId}"></use>
        </svg>
      </div>
      <div class="so-hero-info">
        <div class="so-hero-title">
          <span class="so-swatch" style="background: ${escapeHtml(state.color || "#ccc")}"></span>
          <span>${escapeHtml(state.fullName || state.name)}</span>
          <span class="so-pill">${escapeHtml(state.formName || state.form || t("State"))}</span>
        </div>
        <div class="so-meta-grid">
          <div><b>${t("Short name")}:</b> ${escapeHtml(state.name)}</div>
          <div><b>${t("Government form")}:</b> ${escapeHtml(state.formName || state.form || "—")}</div>
          <div><b>${t("Capital")}:</b> ${capitalHtml}</div>
          <div><b>${t("Type")}:</b> ${escapeHtml(state.type || "Generic")}</div>
          <div><b>${t("Provinces")}:</b> ${d.provinces.length}</div>
          <div><b>${t("Burgs")}:</b> ${d.burgs.length}</div>
        </div>
        ${tags ? `<div class="so-tags">${tags}</div>` : ""}
      </div>
    </div>

    <div class="so-cards">
      ${renderKpiCard(t("Total Population"), si(d.totalPop), `${t("Rural")}: ${si(d.ruralPop)} · ${t("Urban")}: ${si(d.urbanPop)}`)}
      ${renderKpiCard(t("Total Area"), `${si(d.totalArea)} ${getAreaUnit()}`, `${d.cells} ${t("cells")}`)}
      ${renderKpiCard(t("Majority Culture"), majCulture, cultureNote)}
      ${renderKpiCard(t("Majority Religion"), majReligion, `${d.religions.length} ${t("religions present")}`)}
      ${renderKpiCard(t("Government Form"), escapeHtml(state.formName || state.form || "—"), `${t("Expansionism")}: ${rn(state.expansionism ?? 1, 2)}`)}
      ${renderKpiCard(t("Development"), devText, d.eraName || t("No development data"))}
      ${renderKpiCard(t("Prosperity"), prosperityText, d.accounts ? `${t("GDP")}: ${formatPrice(d.accounts.product)}` : t("Run economy for details"))}
      ${renderKpiCard(t("Stability"), stabText, corrText)}
      ${renderKpiCard(t("Military"), si(d.military.totalTroops), `${d.military.regiments.length} ${t("regiments")}`)}
    </div>

    <div class="so-actions-bar">
      <button type="button" data-action="openProvincesEditor">${t("Provinces Editor")}</button>
      <button type="button" data-action="openBudgetEditor">${t("Economic Policy & Budget")}</button>
      <button type="button" data-action="openDiplomacyEditor">${t("Diplomacy Editor")}</button>
      <button type="button" data-action="openMilitaryOverview">${t("Military Overview")}</button>
      <button type="button" data-action="openEconomyOverview">${t("Economy Overview")}</button>
    </div>`;
}

function renderDemographicsTab(d: StateDossier): string {
  const urbanShare = d.totalPop > 0 ? (d.urbanPop / d.totalPop) * 100 : 0;
  const ruralShare = d.totalPop > 0 ? (d.ruralPop / d.totalPop) * 100 : 0;
  const totalRegions = d.provinces.length;

  const cultureRows = d.cultures
    .map(c => {
      const prevailedText = totalRegions ? `${c.prevailedRegions} / ${totalRegions}` : `${c.prevailedRegions}`;
      const badges = [
        c.isOfficial ? `<span class="so-badge accent">${t("Official")}</span>` : "",
        c.parentName ? `<span class="so-badge">${t("From {{- p}}", { p: c.parentName })}</span>` : ""
      ]
        .filter(Boolean)
        .join(" ");
      return `<tr ${rowFilterAttrs("demographics", `${c.name} ${c.type} ${c.parentName}`)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(c.color)}"></span><b>${escapeHtml(c.name)}</b> ${badges}</td>
        <td>${escapeHtml(c.type)}</td>
        <td class="right">${si(c.population)}</td>
        <td><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, c.share)}%; background: ${escapeHtml(c.color)}"></div></div><span>${rn(c.share, 1)}%</span></div></td>
        <td class="right">${prevailedText}</td>
        <td class="right">${c.cells}</td>
      </tr>`;
    })
    .join("");

  const religionRows = d.religions
    .map(r => {
      const prevailedText = totalRegions ? `${r.prevailedRegions} / ${totalRegions}` : `${r.prevailedRegions}`;
      return `<tr ${rowFilterAttrs("demographics", `${r.name} ${r.type} ${r.form}`)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(r.color)}"></span><b>${escapeHtml(r.name)}</b></td>
        <td>${escapeHtml([r.type, r.form].filter(Boolean).join(" · ") || "—")}</td>
        <td class="right">${si(r.population)}</td>
        <td><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, r.share)}%; background: ${escapeHtml(r.color)}"></div></div><span>${rn(r.share, 1)}%</span></div></td>
        <td class="right">${prevailedText}</td>
        <td class="right">${r.cells}</td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Total Population"), si(d.totalPop), `${t("Rural")}: ${rn(ruralShare, 1)}% · ${t("Urban")}: ${rn(urbanShare, 1)}%`)}
      ${renderKpiCard(t("Cultures Present"), String(d.cultures.length), d.majorityCulture ? `${t("Majority")}: ${d.majorityCulture.name}` : "")}
      ${renderKpiCard(t("Religions Present"), String(d.religions.length), d.majorityReligion ? `${t("Majority")}: ${d.majorityReligion.name}` : "")}
      ${renderKpiCard(t("Regions (Provinces)"), String(totalRegions), `${d.burgs.length} ${t("burgs")}`)}
    </div>

    ${renderSearchToolbar("demographics", t("Search cultures or religions..."))}

    <div class="so-section" data-filter-group="demographics" data-filter-id="demographics-cultures">
      <div class="so-section-head">
        <h4>${t("Cultures")}</h4>
        <span class="so-count" data-filter-count="demographics-cultures">${d.cultures.length} / ${d.cultures.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Culture")}</th>
            <th>${t("Type")}</th>
            <th class="right">${t("Population")}</th>
            <th>${t("Share")}</th>
            <th class="right" data-tip="${t("Provinces where this culture holds the largest population")}">${t("Prevailed Regions")}</th>
            <th class="right">${t("Cells")}</th>
          </tr></thead>
          <tbody>${cultureRows}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No cultures match the filter")}</div>
    </div>

    <div class="so-section" data-filter-group="demographics" data-filter-id="demographics-religions">
      <div class="so-section-head">
        <h4>${t("Religions")}</h4>
        <span class="so-count" data-filter-count="demographics-religions">${d.religions.length} / ${d.religions.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Religion")}</th>
            <th>${t("Type / Form")}</th>
            <th class="right">${t("Population")}</th>
            <th>${t("Share")}</th>
            <th class="right" data-tip="${t("Provinces where this religion holds the largest population")}">${t("Prevailed Regions")}</th>
            <th class="right">${t("Cells")}</th>
          </tr></thead>
          <tbody>${religionRows}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No religions match the filter")}</div>
    </div>`;
}

function renderEconomicTab(d: StateDossier): string {
  const { accounts, worldAccounts, trade, state, stateId } = d;
  const { economy } = state;

  const gdp = accounts?.product ?? 0;
  const worldGdp = worldAccounts?.product ?? 0;
  const worldShare = worldGdp > 0 ? rn((gdp / worldGdp) * 100, 1) : 0;
  const wealth = accounts?.wealth ?? 0;
  const tradeBalance = trade.exports - trade.imports;
  const treasury = economy?.treasury ?? 0;
  const burden = gdp > 0 && accounts ? rn((accounts.taxes / gdp) * 100, 1) : 0;

  // Sectors bar
  const ruralShare = gdp > 0 && accounts ? (accounts.rural / gdp) * 100 : 0;
  const craftShare = gdp > 0 && accounts ? (accounts.manufacturing / gdp) * 100 : 0;
  const marginShare = gdp > 0 && accounts ? (accounts.trade / gdp) * 100 : 0;

  // Living breakdown bars
  const renderLivingBar = (label: string, levels: number[], prosVal: number | null) => {
    const total = levels.reduce((s, n) => s + n, 0);
    if (!total && prosVal === null) return "";
    const parts = PROSPERITY_LEVELS.map((_, i) => {
      const pct = total ? (levels[i] / total) * 100 : 0;
      if (!pct) return "";
      const mid = i / 10 + 0.05;
      return `<div style="width: ${pct}%; background: ${prosperityColor(mid)}" data-tip="${PROSPERITY_LEVEL_LABELS[PROSPERITY_LEVELS[i]]}: ${rn(pct, 1)}%"></div>`;
    }).join("");
    const text =
      prosVal !== null ? `${rn(prosVal * 100)}% (${PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(prosVal)]})` : "—";
    return `<div class="so-living-row">
      <div class="so-living-label"><span>${label}</span><b>${text}</b></div>
      <div class="so-stack">${parts || `<div style="width: 100%; background: #e8e8e8"></div>`}</div>
    </div>`;
  };

  // Budget & Policy
  const budgetData = Accounts.getBudget(stateId);
  const corrRate = d.corruption ?? 0;
  const budgetBalancePct = 100 - EXPENSES.reduce((sum, exp) => sum + (economy?.budget?.[exp] ?? 0), 0);
  const tariffsSummary = (economy?.tariffs ?? []).map(rule => {
    const statesText =
      rule.states === "all" ? t("All states") : rule.states.map(id => pack.states[id]?.name || `#${id}`).join(", ");
    const goodsText =
      rule.goods === "all" ? t("All goods") : rule.goods.map(id => Goods.get(id)?.name || `#${id}`).join(", ");
    const rateText = rule.rate === "embargo" ? t("Embargo") : `${rn(rule.rate * 100, 1)}%`;
    return `<span class="so-pill">${escapeHtml(statesText)} · ${escapeHtml(goodsText)}: <b>${rateText}</b></span>`;
  });

  // Goods rows
  const goodsRows = d.stateGoods
    .map(g => {
      const unitsStr = g.totalUnits > 0 ? `${rn(g.totalUnits, 1)}${g.unit ? ` ${escapeHtml(g.unit)}` : ""}` : "—";
      const splitStr =
        g.ruralValue > 0 || g.urbanValue > 0
          ? `${t("Rural")}: ${formatPrice(g.ruralValue)} · ${t("Craft")}: ${formatPrice(g.urbanValue)}`
          : "—";
      return `<tr ${rowFilterAttrs("economic", g.name)}>
        <td><span class="so-good-label">${renderGoodIcon(g.goodId)}<b>${escapeHtml(g.name)}</b></span></td>
        <td class="right">${unitsStr}</td>
        <td class="right">${formatPrice(g.totalValue)}</td>
        <td>${splitStr}</td>
        <td class="right positive">${g.exportedValue > 0 ? formatPrice(g.exportedValue) : "—"}</td>
        <td class="right negative">${g.importedValue > 0 ? formatPrice(g.importedValue) : "—"}</td>
      </tr>`;
    })
    .join("");

  // Partners rows
  const partnerEntries = Array.from(trade.partners.entries())
    .map(([partnerId, row]) => {
      const partner = pack.states[partnerId];
      return {
        partnerId,
        name: partner?.name || t("Neutrals"),
        color: partner?.color || "#ccc",
        exports: row.exports,
        imports: row.imports,
        balance: row.exports - row.imports,
        volume: row.exports + row.imports
      };
    })
    .sort((a, b) => b.volume - a.volume);
  const maxVolume = Math.max(1, ...partnerEntries.map(p => p.volume));

  const partnerRows = partnerEntries
    .map(
      p => `<tr ${rowFilterAttrs("economic", p.name)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(p.color)}"></span>${
          p.partnerId > 0
            ? `<button type="button" class="so-link-btn" data-action="inspectState" data-id="${p.partnerId}">${escapeHtml(p.name)}</button>`
            : escapeHtml(p.name)
        }</td>
        <td class="right positive">${formatPrice(p.exports)}</td>
        <td class="right negative">${formatPrice(p.imports)}</td>
        <td class="right ${tone(p.balance)}">${p.balance >= 0 ? "+" : ""}${formatPrice(p.balance)}</td>
        <td><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${(p.volume / maxVolume) * 100}%; background: var(--header)"></div></div><span>${formatPrice(p.volume)}</span></div></td>
      </tr>`
    )
    .join("");

  // Markets rows
  const marketRows = d.markets
    .map(m => {
      const mName = Markets.getName(m);
      const center = pack.burgs[m.centerBurgId];
      const stocked = Object.entries(m.goods ?? {})
        .filter(([, mg]) => mg.stock > 0)
        .sort((a, b) => b[1].stock * b[1].price - a[1].stock * a[1].price);
      const topGoods = stocked
        .slice(0, 3)
        .map(([gId, mg]) => `${Goods.get(+gId)?.name ?? `#${gId}`} (${rn(mg.stock, 1)})`)
        .join(", ");
      const marginRate = rn(Markets.getMarginRate(m) * 100, 1);
      return `<tr ${rowFilterAttrs("economic", `${mName} ${center?.name || ""} ${topGoods}`)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(m.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openMarket" data-id="${m.i}">${escapeHtml(mName)}</button></td>
        <td>${center?.name ? escapeHtml(center.name) : "—"}</td>
        <td class="right">${marginRate}%</td>
        <td class="right">${m.rural ? formatPrice(m.rural.earned) : "—"}</td>
        <td class="right">${stocked.length}</td>
        <td>${escapeHtml(topGoods) || "—"}</td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Prosperity"), accounts?.prosperity != null ? `${rn(accounts.prosperity * 100)}%` : "—", accounts?.prosperity != null ? PROSPERITY_LEVEL_LABELS[Prosperity.getLevel(accounts.prosperity)] : EconomyTerms.noData())}
      ${renderKpiCard(t("GDP (Product)"), accounts ? formatPrice(gdp) : "—", t("{{share}}% of world", { share: worldShare }))}
      ${renderKpiCard(t("Wealth / Person"), accounts ? formatPrice(wealth) : "—", `${t("Taxes")}: ${accounts ? formatPrice(accounts.taxes) : "—"} (${burden}%)`)}
      ${renderKpiCard(t("Development"), d.avgDevelopment !== null ? `${rn(d.avgDevelopment, 1)}` : "—", d.eraName || t("No development data"))}
      ${renderKpiCard(t("Day Balance"), `<span class="${tone(treasury)}">${formatPrice(treasury)}</span>`, `${t("Stability")}: ${d.stability !== null ? `${rn(d.stability * 100)}%` : "—"} · ${t("Corruption")}: ${rn(corrRate)}%`)}
      ${renderKpiCard(t("Trade Balance"), `<span class="${tone(tradeBalance)}">${tradeBalance >= 0 ? "+" : ""}${formatPrice(tradeBalance)}</span>`, `${t("Exports")}: ${formatPrice(trade.exports)} · ${t("Imports")}: ${formatPrice(trade.imports)}`)}
    </div>

    ${
      accounts
        ? `<div class="so-two-col">
            <div class="so-panel">
              <h4>${t("Economic Sectors")}</h4>
              <div class="so-stack">
                <div style="width: ${ruralShare}%; background: #6a9a3a" data-tip="${t("Rural")}: ${rn(ruralShare, 1)}%"></div>
                <div style="width: ${craftShare}%; background: #d98a32" data-tip="${t("Manufacturing")}: ${rn(craftShare, 1)}%"></div>
                <div style="width: ${marginShare}%; background: #4a7ac0" data-tip="${t("Trade")}: ${rn(marginShare, 1)}%"></div>
              </div>
              <div class="so-legend">
                <span><i class="so-swatch" style="background:#6a9a3a"></i>${t("Rural")}: ${formatPrice(accounts.rural)} (${rn(ruralShare, 1)}%)</span>
                <span><i class="so-swatch" style="background:#d98a32"></i>${t("Craft")}: ${formatPrice(accounts.manufacturing)} (${rn(craftShare, 1)}%)</span>
                <span><i class="so-swatch" style="background:#4a7ac0"></i>${t("Trade")}: ${formatPrice(accounts.trade)} (${rn(marginShare, 1)}%)</span>
              </div>
            </div>
            <div class="so-panel">
              <h4>${t("Prosperity Breakdown")}</h4>
              ${renderLivingBar(t("Urban"), accounts.levels.urban, accounts.living.urban?.prosperity ?? null)}
              ${renderLivingBar(t("Rural"), accounts.levels.rural, accounts.living.rural?.prosperity ?? null)}
            </div>
          </div>`
        : `<div class="so-notice">${EconomyTerms.noData()}</div>`
    }

    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("State Economic Policy & Budget")}</h4>
        <button type="button" data-action="openBudgetEditor" class="icon-bank">${t("Edit Policy & Budget")}</button>
      </div>
      <div class="so-policy-grid">
        <div>
          <div class="so-subheading">${t("Tax & Fee Rates")}</div>
          <div class="so-kv"><span>${t("Sales Tax")}</span><b>${rn((economy?.salesTax || 0) * 100, 1)}% (${formatPrice(budgetData.salesTax)})</b></div>
          <div class="so-kv"><span>${t("Poll Tax")}</span><b>${rn(economy?.pollTax || 0, 2)} / ${t("head")} (${formatPrice(budgetData.pollTax)})</b></div>
          <div class="so-kv"><span>${t("Market License Fee")}</span><b>${rn(economy?.marketFee || 0, 1)} (${formatPrice(budgetData.marketFees)})</b></div>
          <div class="so-kv"><span>${t("Import Tariffs")}</span><b>${formatPrice(budgetData.tariffs)}</b></div>
          <div class="so-kv total"><span>${t("Total Collected")}</span><b>${formatPrice(economy?.collected ?? 0)}</b></div>
        </div>
        <div>
          <div class="so-subheading">${t("Budget Allocation")}</div>
          ${EXPENSES.map(exp => {
            const share = economy?.budget?.[exp] ?? 0;
            const spent = economy?.spent?.[exp] ?? 0;
            return `<div class="so-budget-row">
              <span>${EXPENSE_LABELS[exp]}</span>
              <span class="right">${share}%</span>
              <div class="so-bar"><div class="so-bar-fill" style="width: 100%; background: ${budgetBackground(share, corrRate)}"></div></div>
              <span class="right negative">${formatPrice(-spent)}</span>
            </div>`;
          }).join("")}
          <div class="so-kv total"><span>${t("Day Balance")} (${budgetBalancePct}%)</span><b class="${tone(treasury)}">${formatPrice(treasury)}</b></div>
        </div>
      </div>
      ${tariffsSummary.length ? `<div class="so-tags" style="margin-top:0.5em"><b>${t("Tariff Rules")}:</b> ${tariffsSummary.join("")}</div>` : ""}
    </div>

    ${renderSearchToolbar("economic", t("Filter goods, trade partners, or markets..."))}

    <div class="so-section" data-filter-group="economic" data-filter-id="economic-goods">
      <div class="so-section-head">
        <h4>${t("Goods Production & Trade")}</h4>
        <span class="so-count" data-filter-count="economic-goods">${d.stateGoods.length} / ${d.stateGoods.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Good")}</th>
            <th class="right">${t("Units")}</th>
            <th class="right">${t("Output Value")}</th>
            <th>${t("Rural vs Craft")}</th>
            <th class="right">${t("Exports")}</th>
            <th class="right">${t("Imports")}</th>
          </tr></thead>
          <tbody>${goodsRows || `<tr><td colspan="6" class="so-muted">${t("No goods data available")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No goods match the filter")}</div>
    </div>

    <div class="so-two-col">
      <div class="so-section" data-filter-group="economic" data-filter-id="economic-partners">
        <div class="so-section-head">
          <h4>${t("Trade Partners")}</h4>
          <span class="so-count" data-filter-count="economic-partners">${partnerEntries.length} / ${partnerEntries.length}</span>
        </div>
        <div class="so-table-wrap">
          <table class="so-table">
            <thead><tr>
              <th>${t("Partner")}</th>
              <th class="right">${t("Exports")}</th>
              <th class="right">${t("Imports")}</th>
              <th class="right">${t("Balance")}</th>
              <th>${t("Volume")}</th>
            </tr></thead>
            <tbody>${partnerRows || `<tr><td colspan="5" class="so-muted">${t("No foreign trade recorded")}</td></tr>`}</tbody>
          </table>
        </div>
        <div class="so-empty-filter" hidden>${t("No trade partners match the filter")}</div>
      </div>

      <div class="so-section" data-filter-group="economic" data-filter-id="economic-markets">
        <div class="so-section-head">
          <h4>${t("State Markets")}</h4>
          <span class="so-count" data-filter-count="economic-markets">${d.markets.length} / ${d.markets.length}</span>
        </div>
        <div class="so-table-wrap">
          <table class="so-table">
            <thead><tr>
              <th>${t("Market")}</th>
              <th>${t("Center")}</th>
              <th class="right">${t("Margin")}</th>
              <th class="right">${t("Rural Sales")}</th>
              <th class="right">${t("Goods")}</th>
              <th>${t("Top Stock")}</th>
            </tr></thead>
            <tbody>${marketRows || `<tr><td colspan="6" class="so-muted">${t("No markets centered in this state")}</td></tr>`}</tbody>
          </table>
        </div>
        <div class="so-empty-filter" hidden>${t("No markets match the filter")}</div>
      </div>
    </div>`;
}

function renderRegionsTab(d: StateDossier): string {
  const subtabsHtml = REGIONS_SUBTABS.map(
    st =>
      `<button type="button" class="so-subtab ${activeRegionsSubtab === st.id ? "active" : ""}" data-subtab="${st.id}">${st.label()}</button>`
  ).join("");

  const exportButtons =
    activeRegionsSubtab === "burgs"
      ? `<button type="button" data-action="exportRegionsCsv" class="icon-download">${t("Export Burgs CSV")}</button>`
      : `<button type="button" data-action="exportRegionsCsv" class="icon-download">${t("CSV")}</button>
         <button type="button" data-action="exportRegionsPdf" class="icon-doc">${t("PDF Report")}</button>`;

  const placeholder =
    activeRegionsSubtab === "burgs"
      ? t("Filter burgs by name, province, industry, or market...")
      : t("Filter provinces by name, capital, goods, or partners...");

  const content =
    activeRegionsSubtab === "burgs" ? renderBurgsSubtab(d) : renderProvincesSubtab(d, activeRegionsSubtab);

  return /* html */ `
    <div class="so-subtabs-bar">
      <div class="so-subtabs">${subtabsHtml}</div>
      <div class="so-export-group">${exportButtons}</div>
    </div>
    ${renderSearchToolbar("regions", placeholder)}
    ${content}`;
}

function getProvinceMetrics(d: StateDossier, p: Province): { area: number; population: number; burgsCount: number } {
  const stat = d.provinceStats.get(p.i);
  if (stat) return { area: stat.area, population: stat.totalPop, burgsCount: stat.burgsCount };
  return {
    area: getArea(p.area || 0),
    population: getPeople(p.rural || 0, p.urban || 0),
    burgsCount: p.burgs?.length || 0
  };
}

function renderProvincesSubtab(d: StateDossier, mode: Exclude<RegionsSubtab, "burgs">): string {
  const unit = getAreaUnit();
  let headerCols = "";
  const rowsHtml = d.provinces
    .map(p => {
      const cap = p.burg ? pack.burgs?.[p.burg] : undefined;
      const capName = cap && !cap.removed ? cap.name : "";
      const metrics = getProvinceMetrics(d, p);
      const pop = metrics.population;
      const area = rn(metrics.area);
      const burgsCount = metrics.burgsCount;
      const acc = Accounts.ofProvince(p.i);
      const stab = Stability.getProvince(p.i);
      const corr = stab ? Corruption.ofProvince(d.state, stab.province, d.state.economy.collected) : null;

      if (mode === "general") {
        const searchTerms = `${p.name} ${p.formName || ""} ${capName} ${Tags.format(p.tags)}`;
        return `<tr ${rowFilterAttrs("regions", searchTerms)}>
          <td><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td>${escapeHtml(p.formName || "—")}</td>
          <td>${capName ? escapeHtml(capName) : "—"}</td>
          <td class="right">${burgsCount}</td>
          <td class="right">${si(area)} ${unit}</td>
          <td class="right">${si(pop)}</td>
          <td class="right">${acc?.prosperity != null ? `${rn(acc.prosperity * 100)}%` : "—"}</td>
          <td class="right">${stab ? `${rn(stab.stability * 100)}%` : "—"}</td>
        </tr>`;
      }

      if (mode === "economy") {
        const taxes = acc ? acc.taxes.salesTax + acc.taxes.tariffs + acc.taxes.pollTax + acc.taxes.marketFees : null;
        return `<tr ${rowFilterAttrs("regions", `${p.name} ${capName}`)}>
          <td><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td class="right">${si(pop)}</td>
          <td class="right">${acc?.prosperity != null ? `${rn(acc.prosperity * 100)}%` : "—"}</td>
          <td class="right">${corr !== null ? `${rn(corr)}%` : "—"}</td>
          <td class="right">${stab ? `${rn(stab.stability * 100)}%` : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.product) : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.wealth) : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.rural) : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.manufacturing) : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.trade) : "—"}</td>
          <td class="right">${taxes !== null ? formatPrice(taxes) : "—"}</td>
          <td class="right">${acc ? formatPrice(acc.spent) : "—"}</td>
        </tr>`;
      }

      if (mode === "goods") {
        const summary = collectProvinceGoodSummary(p, d.provinceCellGoods);
        const renderGoodChips = (list: ProvinceGoodSummary["items"], scope: "rural" | "urban"): string =>
          list.length
            ? list
                .map(i => {
                  const units = scope === "rural" ? i.ruralUnits : i.urbanUnits;
                  const val = scope === "rural" ? i.ruralValue : i.urbanValue;
                  return `<span class="so-good-chip">${renderGoodIcon(i.goodId)}${escapeHtml(i.name)} (${rn(units, 1)} / ${si(val)})</span>`;
                })
                .join(", ")
            : "—";
        const ruralHtml = renderGoodChips(
          summary.items.filter(i => i.ruralUnits > 0 || i.ruralValue > 0).slice(0, 3),
          "rural"
        );
        const craftHtml = renderGoodChips(
          summary.items.filter(i => i.urbanUnits > 0 || i.urbanValue > 0).slice(0, 3),
          "urban"
        );
        const depositsText =
          summary.items
            .filter(i => i.depositCells > 0)
            .slice(0, 3)
            .map(i => `${i.name} (${i.depositCells})`)
            .join(", ") || "—";
        const allNames = summary.items.map(i => i.name).join(" ");
        return `<tr ${rowFilterAttrs("regions", `${p.name} ${allNames}`)}>
          <td><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td class="right">${burgsCount}</td>
          <td class="right">${summary.items.length}</td>
          <td class="right">${summary.totalUnits > 0 ? rn(summary.totalUnits, 1) : "—"}</td>
          <td class="right">${summary.totalValue > 0 ? formatPrice(summary.totalValue) : "—"}</td>
          <td>${ruralHtml}</td>
          <td>${craftHtml}</td>
          <td>${escapeHtml(depositsText)}</td>
        </tr>`;
      }

      // trade
      const pTrade = Accounts.getProvinceTrade(p.i);
      const balance = pTrade ? pTrade.exports - pTrade.imports : 0;
      const partners = pTrade
        ? Array.from(pTrade.partners.entries())
            .sort((a, b) => b[1].exports + b[1].imports - (a[1].exports + a[1].imports))
            .slice(0, 3)
            .map(
              ([id, r]) =>
                `${id ? pack.provinces[id]?.name || `#${id}` : t("Wildlands")} (+${si(r.exports)}/-${si(r.imports)})`
            )
            .join(", ")
        : "";
      const topGoods = pTrade
        ? pTrade.exported
            .map((v, gId) => ({ name: Goods.get(gId)?.name ?? "", val: v + (pTrade.imported[gId] || 0) }))
            .filter(x => x.val > 0 && x.name)
            .sort((a, b) => b.val - a.val)
            .slice(0, 3)
            .map(x => `${x.name} (${si(x.val)})`)
            .join(", ")
        : "";
      return `<tr ${rowFilterAttrs("regions", `${p.name} ${partners} ${topGoods}`)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
        <td class="right positive">${pTrade ? formatPrice(pTrade.exports) : "—"}</td>
        <td class="right negative">${pTrade ? formatPrice(pTrade.imports) : "—"}</td>
        <td class="right ${pTrade ? tone(balance) : ""}">${pTrade ? `${balance >= 0 ? "+" : ""}${formatPrice(balance)}` : "—"}</td>
        <td class="right">${acc ? formatPrice(acc.trade) : "—"}</td>
        <td>${escapeHtml(partners) || "—"}</td>
        <td>${escapeHtml(topGoods) || "—"}</td>
      </tr>`;
    })
    .join("");

  if (mode === "general") {
    headerCols = `<th>${t("Province")}</th><th>${t("Form")}</th><th>${t("Capital")}</th><th class="right">${t("Burgs")}</th><th class="right">${t("Area")}</th><th class="right">${t("Population")}</th><th class="right">${t("Prosperity")}</th><th class="right">${t("Stability")}</th>`;
  } else if (mode === "economy") {
    headerCols = `<th>${t("Province")}</th><th class="right">${t("Population")}</th><th class="right">${t("Prosperity")}</th><th class="right">${t("Corruption")}</th><th class="right">${t("Stability")}</th><th class="right">${t("GDP")}</th><th class="right">${t("Wealth")}</th><th class="right">${t("Rural")}</th><th class="right">${t("Craft")}</th><th class="right">${t("Margin")}</th><th class="right">${t("Taxes")}</th><th class="right">${t("Orders")}</th>`;
  } else if (mode === "goods") {
    headerCols = `<th>${t("Province")}</th><th class="right">${t("Burgs")}</th><th class="right">${t("Goods")}</th><th class="right">${t("Units")}</th><th class="right">${t("Output")}</th><th>${t("Rural Goods")}</th><th>${t("Crafted Goods")}</th><th>${t("Deposits")}</th>`;
  } else {
    headerCols = `<th>${t("Province")}</th><th class="right">${t("Exports")}</th><th class="right">${t("Imports")}</th><th class="right">${t("Balance")}</th><th class="right">${t("Margin")}</th><th>${t("Top Partners")}</th><th>${t("Traded Goods")}</th>`;
  }

  return `<div class="so-section" data-filter-group="regions" data-filter-id="regions-provinces">
    <div class="so-section-head">
      <h4>${t("Provinces")} (${REGIONS_SUBTABS.find(s => s.id === mode)?.label() ?? ""})</h4>
      <span class="so-count" data-filter-count="regions-provinces">${d.provinces.length} / ${d.provinces.length}</span>
    </div>
    <div class="so-table-wrap">
      <table class="so-table">
        <thead><tr>${headerCols}</tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="12" class="so-muted">${t("This state has no provinces")}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="so-empty-filter" hidden>${t("No provinces match the filter")}</div>
  </div>`;
}

function renderBurgsSubtab(d: StateDossier): string {
  const rowsHtml = d.burgs
    .map(b => {
      const industryHtml =
        b.craftedGoods
          .map(
            g =>
              `<span class="so-good-chip">${renderGoodIcon(g.goodId)}${escapeHtml(g.name)} (${rn(g.units, 1)}${g.unit ? ` ${escapeHtml(g.unit)}` : ""})</span>`
          )
          .join(", ") || "—";
      const industryNames = b.craftedGoods.map(g => g.name).join(" ");
      const featureBadges = b.features.map(f => `<span class="so-badge">${escapeHtml(f)}</span>`).join(" ");
      const terms = `${b.name} ${b.provinceName} ${b.group} ${b.marketName} ${industryNames} ${b.features.join(" ")}`;
      return `<tr ${rowFilterAttrs("regions", terms)}>
        <td>
          <div class="so-burg-cell">
            <button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${b.x}" data-y="${b.y}" data-scale="8"><b>${escapeHtml(b.name)}</b></button>
            <button type="button" class="so-mini-btn icon-pencil" data-action="openBurgEditor" data-id="${b.id}" data-tip="${t("Edit Burg")}"></button>
            <button type="button" class="so-mini-btn icon-chart-bar" data-action="openBurgEconomy" data-id="${b.id}" data-tip="${t("Burg Economy")}"></button>
          </div>
          ${featureBadges ? `<div class="so-burg-badges">${featureBadges}</div>` : ""}
        </td>
        <td>${escapeHtml(b.provinceName || "—")}</td>
        <td>${escapeHtml(b.group || "—")}</td>
        <td class="right">${si(b.population)}</td>
        <td>${b.marketId ? `<button type="button" class="so-link-btn" data-action="openMarket" data-id="${b.marketId}">${escapeHtml(b.marketName)}</button>` : "—"}</td>
        <td>${industryHtml}</td>
        <td class="right">${b.product > 0 ? formatPrice(b.product) : "—"}</td>
        <td class="right positive">${b.tradeSales > 0 ? formatPrice(b.tradeSales) : "—"}</td>
        <td class="right negative">${b.tradePurchases > 0 ? formatPrice(b.tradePurchases) : "—"}</td>
        <td class="right">${b.prosperity !== null ? `${rn(b.prosperity * 100)}%` : "—"}</td>
      </tr>`;
    })
    .join("");

  return `<div class="so-section" data-filter-group="regions" data-filter-id="regions-burgs">
    <div class="so-section-head">
      <h4>${t("Burgs & Settlements")}</h4>
      <span class="so-count" data-filter-count="regions-burgs">${d.burgs.length} / ${d.burgs.length}</span>
    </div>
    <div class="so-table-wrap">
      <table class="so-table">
        <thead><tr>
          <th>${t("Burg")}</th>
          <th>${t("Province")}</th>
          <th>${t("Tier / Type")}</th>
          <th class="right">${t("Population")}</th>
          <th>${t("Market")}</th>
          <th>${t("Industry & Goods")}</th>
          <th class="right">${t("Product")}</th>
          <th class="right">${t("Sales")}</th>
          <th class="right">${t("Purchases")}</th>
          <th class="right">${t("Prosperity")}</th>
        </tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="10" class="so-muted">${t("This state has no burgs")}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="so-empty-filter" hidden>${t("No burgs match the filter")}</div>
  </div>`;
}

function renderGeographicalTab(d: StateDossier): string {
  const { geography } = d;
  const areaUnit = getAreaUnit();

  const coastVal = geography.coastalCells > 0 ? getDistance(geography.coastlineRaw) : t("Landlocked");
  const coastNote =
    geography.coastalCells > 0
      ? `${geography.coastalCells} ${t("coastal cells")} · ${geography.portCount} ${t("ports")}`
      : t("No maritime coastline");

  const tempVal = geography.avgTemp !== null ? convertTemperature(geography.avgTemp) : "—";
  const tempNote =
    geography.minTemp !== null && geography.maxTemp !== null
      ? `${t("Min")}: ${convertTemperature(geography.minTemp)} · ${t("Max")}: ${convertTemperature(geography.maxTemp)}`
      : t("Temperature grid unavailable");

  const precVal = geography.avgPrec !== null ? `${rn(geography.avgPrec * 100)} mm` : "—";
  const precNote =
    geography.minPrec !== null && geography.maxPrec !== null
      ? `${t("Range")}: ${rn(geography.minPrec * 100)}–${rn(geography.maxPrec * 100)} mm`
      : t("Precipitation grid unavailable");

  const elevVal = geography.avgHeight !== null ? getHeight(geography.avgHeight) : "—";
  const elevNote =
    geography.minHeight !== null && geography.maxHeight !== null
      ? `${t("Low")}: ${getHeight(geography.minHeight)} · ${t("High")}: ${getHeight(geography.maxHeight)}`
      : t("Elevation unavailable");

  const biomeRows = geography.biomes
    .map(
      b => `<tr ${rowFilterAttrs("geographical", b.name)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(b.color)}"></span><b>${escapeHtml(b.name)}</b></td>
        <td class="right">${b.cells}</td>
        <td class="right">${si(b.area)} ${areaUnit}</td>
        <td><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, b.share)}%; background: ${escapeHtml(b.color)}"></div></div><span>${rn(b.share, 1)}%</span></div></td>
        <td class="right">${b.habitability}%</td>
      </tr>`
    )
    .join("");

  const riverRows = geography.rivers
    .map(
      r => `<tr ${rowFilterAttrs("geographical", `${r.name} ${r.type}`)}>
        <td><button type="button" class="so-link-btn" data-action="openRiver" data-id="${r.id}"><b>${escapeHtml(r.name)}</b></button></td>
        <td>${escapeHtml(r.type || "—")}</td>
        <td class="right">${getDistance(r.length)}</td>
        <td class="right">${rn(r.discharge)} m³/s</td>
        <td class="right">${rn(r.width, 2)}</td>
        <td class="right">${r.cellsInState}</td>
      </tr>`
    )
    .join("");

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Territory Area"), `${si(d.totalArea)} ${areaUnit}`, `${d.cells} ${t("land cells")}`)}
      ${renderKpiCard(t("Coastline Length"), coastVal, coastNote)}
      ${renderKpiCard(t("Mean Temperature"), tempVal, tempNote)}
      ${renderKpiCard(t("Precipitation"), precVal, precNote)}
      ${renderKpiCard(t("Mean Elevation"), elevVal, elevNote)}
      ${renderKpiCard(t("Relief & Rivers"), `${geography.rivers.length} ${t("rivers")}`, `${t("Highlands")}: ${rn(geography.highlandShare, 1)}% · ${t("Mountains")}: ${rn(geography.mountainShare, 1)}%`)}
    </div>

    ${renderSearchToolbar("geographical", t("Filter biomes or rivers..."))}

    <div class="so-section" data-filter-group="geographical" data-filter-id="geo-biomes">
      <div class="so-section-head">
        <h4>${t("Biomes")}</h4>
        <span class="so-count" data-filter-count="geo-biomes">${geography.biomes.length} / ${geography.biomes.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Biome")}</th>
            <th class="right">${t("Cells")}</th>
            <th class="right">${t("Area")}</th>
            <th>${t("Share")}</th>
            <th class="right">${t("Habitability")}</th>
          </tr></thead>
          <tbody>${biomeRows || `<tr><td colspan="5" class="so-muted">${t("No biome data available")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No biomes match the filter")}</div>
    </div>

    <div class="so-section" data-filter-group="geographical" data-filter-id="geo-rivers">
      <div class="so-section-head">
        <h4>${t("Rivers")}</h4>
        <span class="so-count" data-filter-count="geo-rivers">${geography.rivers.length} / ${geography.rivers.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("River")}</th>
            <th>${t("Type")}</th>
            <th class="right">${t("Total Length")}</th>
            <th class="right">${t("Discharge")}</th>
            <th class="right">${t("Width")}</th>
            <th class="right">${t("Cells in State")}</th>
          </tr></thead>
          <tbody>${riverRows || `<tr><td colspan="6" class="so-muted">${t("No major rivers cross this state")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No rivers match the filter")}</div>
    </div>`;
}

function kinshipLabel(tier: -1 | 0 | 1 | 2): string {
  if (tier === 0) return t("Same culture");
  if (tier === 1) return t("Close kin");
  if (tier === 2) return t("Same clade");
  return t("Unrelated");
}

function renderDiplomacyTab(d: StateDossier): string {
  const relOrder = Object.keys(RELATIONS).filter(r => d.diplomacy.counts.has(r));
  const pillsHtml = [
    `<button type="button" class="so-rel-pill ${activeRelationFilter === "all" ? "active" : ""}" data-rel-filter="all">${t("All")} (${d.diplomacy.rows.length})</button>`,
    ...relOrder.map(rel => {
      const count = d.diplomacy.counts.get(rel) || 0;
      const color = RELATIONS[rel]?.color || "#e0e0e0";
      return `<button type="button" class="so-rel-pill ${activeRelationFilter === rel ? "active" : ""}" data-rel-filter="${escapeHtml(rel)}" style="border-left: 4px solid ${escapeHtml(color)}">${escapeHtml(RELATIONS[rel]?.label || rel)} (${count})</button>`;
    })
  ].join("");

  const rowsHtml = d.diplomacy.rows
    .map(row => {
      const kinText = kinshipLabel(row.kinship);
      return `<tr ${rowFilterAttrs("diplomacy", `${row.fullName} ${row.form} ${row.relation} ${kinText}`, row.relation)}>
        <td><span class="so-swatch" style="background: ${escapeHtml(row.color)}"></span><button type="button" class="so-link-btn" data-action="inspectState" data-id="${row.stateId}">${escapeHtml(row.fullName)}</button></td>
        <td><span class="so-rel-badge" style="background: ${escapeHtml(row.relationColor)}">${escapeHtml(RELATIONS[row.relation]?.label || row.relation)}</span></td>
        <td><span class="so-badge ${row.kinship >= 0 ? "accent" : ""}">${escapeHtml(kinText)}</span></td>
        <td class="right">${si(row.population)}</td>
        <td class="right">${row.gdp !== null ? formatPrice(row.gdp) : "—"}</td>
        <td class="right">${si(row.troops)}</td>
      </tr>`;
    })
    .join("");

  const visibleInitial = d.diplomacy.rows.filter(
    r => activeRelationFilter === "all" || r.relation === activeRelationFilter
  ).length;

  return /* html */ `
    <div class="so-rel-bar">${pillsHtml}</div>
    ${renderSearchToolbar("diplomacy", t("Filter states, relations, or kinship..."), `<button type="button" data-action="openDiplomacyEditor">${t("Diplomacy Editor")}</button>`)}
    <div class="so-section" data-filter-group="diplomacy" data-filter-id="diplomacy-list">
      <div class="so-section-head">
        <h4>${t("Diplomatic Relations")}</h4>
        <span class="so-count" data-filter-count="diplomacy-list">${visibleInitial} / ${d.diplomacy.rows.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("State")}</th>
            <th>${t("Relation")}</th>
            <th>${t("Cultural Kinship")}</th>
            <th class="right">${t("Population")}</th>
            <th class="right">${t("GDP")}</th>
            <th class="right">${t("Troops")}</th>
          </tr></thead>
          <tbody>${rowsHtml || `<tr><td colspan="6" class="so-muted">${t("No other states on the map")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No diplomatic relations match the filter")}</div>
    </div>`;
}

function renderMilitaryTab(d: StateDossier): string {
  const { military, state, totalPop } = d;
  const mobilization = totalPop > 0 ? rn((military.totalTroops / totalPop) * 100, 2) : 0;
  const spentMil = state.economy?.spent?.military ?? 0;
  const budgetPct = state.economy?.budget?.military ?? 0;

  const unitRows = military.units
    .map(
      u => `<tr ${rowFilterAttrs("military", u.name)}>
        <td>${u.icon ? `<span class="so-good-icon">${escapeHtml(u.icon)}</span>` : ""}<b>${escapeHtml(u.name)}</b></td>
        <td class="right">${si(u.troops)}</td>
        <td><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, u.share)}%; background: var(--header)"></div></div><span>${rn(u.share, 1)}%</span></div></td>
        <td class="right">${u.regiments}</td>
      </tr>`
    )
    .join("");

  const regimentRows = military.regiments
    .map(({ regiment, troops, location, unitsText }) => {
      const typeLabel = regiment.n ? t("Naval") : t("Land");
      const terms = `${regiment.name} ${typeLabel} ${location} ${unitsText}`;
      return `<tr ${rowFilterAttrs("military", terms)}>
        <td>${regiment.icon ? `<span class="so-good-icon">${escapeHtml(regiment.icon)}</span>` : ""}<b>${escapeHtml(regiment.name)}</b></td>
        <td><span class="so-badge">${typeLabel}</span></td>
        <td class="right">${si(troops)}</td>
        <td>${escapeHtml(unitsText || "—")}</td>
        <td><button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${regiment.x}" data-y="${regiment.y}" data-scale="5">${escapeHtml(location)}</button></td>
        <td class="right"><button type="button" class="so-mini-btn icon-pencil" data-action="openRegimentEditor" data-id="${regiment.i}" data-tip="${t("Edit Regiment")}"></button></td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Total Forces"), si(military.totalTroops), `${mobilization}% ${t("of population")}`)}
      ${renderKpiCard(t("Regiments"), String(military.regiments.length), `${military.landRegiments} ${t("land")} · ${military.navalRegiments} ${t("naval")}`)}
      ${renderKpiCard(t("Military Budget"), `${budgetPct}%`, `${t("Daily spend")}: ${formatPrice(spentMil)}`)}
      ${renderKpiCard(t("Upkeep Effectiveness"), `${rn(military.upkeep * 100)}%`, t("Supply readiness from military spending"))}
    </div>

    ${renderSearchToolbar("military", t("Filter units, regiments, or stationed locations..."), `<button type="button" data-action="openMilitaryOverview">${t("Military Overview")}</button>`)}

    <div class="so-section" data-filter-group="military" data-filter-id="military-units">
      <div class="so-section-head">
        <h4>${t("Unit Composition")}</h4>
        <span class="so-count" data-filter-count="military-units">${military.units.length} / ${military.units.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Unit Type")}</th>
            <th class="right">${t("Troops")}</th>
            <th>${t("Share")}</th>
            <th class="right">${t("Regiments")}</th>
          </tr></thead>
          <tbody>${unitRows || `<tr><td colspan="4" class="so-muted">${t("No active military units")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No unit types match the filter")}</div>
    </div>

    <div class="so-section" data-filter-group="military" data-filter-id="military-regiments">
      <div class="so-section-head">
        <h4>${t("Stationed Regiments")}</h4>
        <span class="so-count" data-filter-count="military-regiments">${military.regiments.length} / ${military.regiments.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table">
          <thead><tr>
            <th>${t("Regiment")}</th>
            <th>${t("Type")}</th>
            <th class="right">${t("Troops")}</th>
            <th>${t("Composition")}</th>
            <th>${t("Stationed In")}</th>
            <th class="right"></th>
          </tr></thead>
          <tbody>${regimentRows || `<tr><td colspan="6" class="so-muted">${t("No stationed regiments")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No regiments match the filter")}</div>
    </div>`;
}

// --- Exports from Regions Tab ---

function exportRegionsCsv(d: StateDossier, subtab: RegionsSubtab): void {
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

function exportRegionsPdf(d: StateDossier, mode: "general" | "economy" | "goods" | "trade"): void {
  if (!d.provinces.length) {
    tip(t("No provinces to export"), false, "warn");
    return;
  }
  const modeLabel = REGIONS_SUBTABS.find(s => s.id === mode)?.label() ?? t("General");
  const unit = getAreaUnit();
  const money = getMoneyUnit();
  const fmtSigned = (v: number) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${rn(Math.abs(v), 2)}`;
  const fmtPct = (v: number | null | undefined) => (v == null ? "-" : `${rn(v * 100)}%`);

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

  const report: PdfTableReport = {
    title: `${t("Provinces Report")}: ${d.state.fullName || d.state.name} — ${modeLabel}`,
    subtitle: `${t("Map")}: ${options.map.lore.name || t("Fantasy Map")} | ${t("Currency")}: ${money}`,
    summary: `${t("Provinces")}: ${d.provinces.length} | ${t("Population")}: ${si(d.totalPop)}`,
    columns,
    rows
  };
  downloadTablePdf(`Provinces - ${d.state.name} - ${modeLabel}`, report);
}

// --- Scoped CSS ---

function renderStyle(): string {
  return /* html */ `<style id="stateOverviewStyle">
    #${dialogId} { display: flex; flex-direction: column; width: auto; min-width: min(56em, calc(100vw - 36px)); box-sizing: border-box; }
    #${dialogId} * { box-sizing: border-box; }
    #${dialogId} .so-banner { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 0.8em; padding: 0.4em 0.6em; background: rgba(128, 128, 128, 0.08); border-radius: 4px; margin-bottom: 0.45em; }
    #${dialogId} .so-banner-left { display: flex; align-items: center; gap: 0.65em; min-width: 0; }
    #${dialogId} .so-banner-title { font-size: 1.15em; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #${dialogId} .so-banner-sub { font-size: 0.85em; color: #555; }
    #${dialogId} .so-banner-actions { display: flex; gap: 0.35em; align-items: center; flex-shrink: 0; }
    #${dialogId} .so-swatch-lg { width: 1.4em; height: 1.4em; border-radius: 3px; border: 1px solid rgba(0,0,0,0.3); flex-shrink: 0; }
    #${dialogId} .so-swatch { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.25); margin-right: 0.35em; vertical-align: middle; }
    #${dialogId} .so-tabs { width: 100%; display: flex; flex-wrap: wrap; gap: 0.25em; border-bottom: 2px solid var(--header); padding-bottom: 0.25em; margin-bottom: 0.55em; }
    #${dialogId} .so-tab { padding: 0.32em 0.75em; border: 1px solid #ccc; border-bottom: none; border-radius: 4px 4px 0 0; background: #f3f3f3; cursor: pointer; font-weight: 600; font-size: 0.92em; }
    #${dialogId} .so-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
    #${dialogId} .so-body { width: 100%; max-height: min(68vh, calc(100vh - 150px)); overflow-y: auto; overflow-x: hidden; min-width: 0; scrollbar-width: thin; padding-right: 6px; display: flex; flex-direction: column; gap: 0.75em; }
    #${dialogId} .so-hero { display: flex; gap: 1em; align-items: center; padding: 0.6em; border: 1px solid #ddd; border-radius: 4px; background: rgba(255,255,255,0.6); }
    #${dialogId} .so-coa-box { flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 108px; height: 108px; border: 1px solid #e0e0e0; border-radius: 4px; background: #fafafa; }
    #${dialogId} .so-hero-info { flex: 1; min-width: 0; }
    #${dialogId} .so-hero-title { font-size: 1.25em; font-weight: bold; display: flex; flex-wrap: wrap; align-items: center; gap: 0.45em; margin-bottom: 0.4em; }
    #${dialogId} .so-meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(12em, 1fr)); gap: 0.25em 0.9em; font-size: 0.92em; }
    #${dialogId} .so-tags { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.45em; align-items: center; }
    #${dialogId} .so-pill { display: inline-block; padding: 0.1em 0.45em; font-size: 0.8em; background: #eee; border: 1px solid #d5d5d5; border-radius: 3px; }
    #${dialogId} .so-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(10.5em, 1fr)); gap: 0.45em; min-width: 0; }
    #${dialogId} .so-card { border: 1px solid #ccc; border-top: 3px solid var(--header); padding: 0.4em 0.55em; background: rgba(255,255,255,0.75); border-radius: 2px; min-width: 0; }
    #${dialogId} .so-card-label { font-size: 0.78em; text-transform: uppercase; color: #666; }
    #${dialogId} .so-card-value { font-size: 1.15em; font-weight: bold; margin: 0.1em 0; }
    #${dialogId} .so-card-note { font-size: 0.8em; color: #666; }
    #${dialogId} .so-actions-bar { display: flex; flex-wrap: wrap; gap: 0.4em; }
    #${dialogId} .so-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5em; }
    #${dialogId} .so-search-wrap { display: inline-flex; align-items: center; gap: 0.4em; font-size: 0.92em; }
    #${dialogId} .so-search { width: min(26em, 60vw); padding: 0.25em 0.45em; }
    #${dialogId} .so-section, #${dialogId} .so-panel { border: 1px solid #ddd; border-radius: 4px; padding: 0.5em 0.65em; background: rgba(255,255,255,0.55); min-width: 0; max-width: 100%; }
    #${dialogId} .so-section-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--dark-solid, #999); margin-bottom: 0.4em; padding-bottom: 0.2em; }
    #${dialogId} h4 { margin: 0; font-size: 0.98em; }
    #${dialogId} .so-count { font-size: 0.82em; color: #666; }
    #${dialogId} .so-table-wrap { max-height: 22em; overflow: auto; max-width: 100%; scrollbar-width: thin; }
    #${dialogId} .so-table { width: 100%; border-collapse: collapse; font-size: 0.9em; }
    #${dialogId} .so-table thead th { position: sticky; top: 0; background: #eee; text-align: left; padding: 0.32em 0.45em; border-bottom: 1px solid #ccc; z-index: 1; white-space: nowrap; }
    #${dialogId} .so-table th.right, #${dialogId} .so-table td.right { text-align: right; font-variant-numeric: tabular-nums; }
    #${dialogId} .so-table tbody td { padding: 0.28em 0.45em; border-bottom: 1px solid #ececec; vertical-align: middle; }
    #${dialogId} .so-table tbody tr:hover { background: rgba(128,128,128,0.08); }
    #${dialogId} .so-bar-cell { display: flex; align-items: center; gap: 0.4em; min-width: 7.5em; }
    #${dialogId} .so-bar { flex: 1; height: 0.65em; background: #e8e8e8; border-radius: 2px; overflow: hidden; min-width: 3em; }
    #${dialogId} .so-bar-fill { height: 100%; }
    #${dialogId} .so-stack { display: flex; height: 0.9em; border-radius: 2px; overflow: hidden; margin: 0.3em 0; }
    #${dialogId} .so-legend { display: flex; flex-wrap: wrap; gap: 0.6em; font-size: 0.86em; }
    #${dialogId} .so-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22em), 1fr)); gap: 0.65em; min-width: 0; }
    #${dialogId} .so-two-col > *, #${dialogId} .so-policy-grid > * { min-width: 0; }
    #${dialogId} .so-policy-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18em), 1fr)); gap: 0.8em; min-width: 0; }
    #${dialogId} .so-subheading { font-weight: bold; font-size: 0.88em; color: #555; margin-bottom: 0.25em; }
    #${dialogId} .so-kv { display: flex; justify-content: space-between; gap: 0.5em; line-height: 1.55; font-size: 0.9em; }
    #${dialogId} .so-kv.total { border-top: 1px solid #ccc; margin-top: 0.2em; padding-top: 0.2em; font-weight: bold; }
    #${dialogId} .so-budget-row { display: grid; grid-template-columns: minmax(0, 7.5em) 2.8em minmax(3em, 1fr) auto; align-items: center; gap: 0.4em; line-height: 1.5; font-size: 0.88em; }
    #${dialogId} .so-living-row { margin: 0.35em 0; }
    #${dialogId} .so-living-label { display: flex; justify-content: space-between; font-size: 0.88em; }
    #${dialogId} .so-subtabs-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.45em; }
    #${dialogId} .so-subtabs, #${dialogId} .so-export-group { display: flex; flex-wrap: wrap; gap: 0.3em; }
    #${dialogId} .so-subtab { padding: 0.25em 0.65em; border: 1px solid #ccc; background: #f5f5f5; border-radius: 3px; cursor: pointer; }
    #${dialogId} .so-subtab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); font-weight: 600; }
    #${dialogId} .so-rel-bar { display: flex; flex-wrap: wrap; gap: 0.3em; }
    #${dialogId} .so-rel-pill { padding: 0.2em 0.55em; border: 1px solid #ccc; background: #f6f6f6; border-radius: 3px; cursor: pointer; font-size: 0.86em; }
    #${dialogId} .so-rel-pill.active { outline: 2px solid var(--header); font-weight: bold; background: #fff; }
    #${dialogId} .so-rel-badge { display: inline-block; padding: 0.1em 0.45em; border-radius: 3px; font-size: 0.85em; font-weight: 600; color: #222; }
    #${dialogId} .so-badge { display: inline-block; padding: 0.05em 0.35em; font-size: 0.78em; border-radius: 2px; background: #eaeaea; }
    #${dialogId} .so-badge.accent { background: #dcebfa; color: #1b4d7e; }
    #${dialogId} .so-link-btn { background: none; border: none; padding: 0; color: inherit; cursor: pointer; text-decoration: underline dotted; font: inherit; text-align: left; }
    #${dialogId} .so-link-btn:hover { color: var(--header); }
    #${dialogId} .so-mini-btn { padding: 0.1em 0.3em; font-size: 0.82em; cursor: pointer; }
    #${dialogId} .so-burg-cell { display: flex; align-items: center; gap: 0.3em; }
    #${dialogId} .so-burg-badges { display: flex; flex-wrap: wrap; gap: 0.2em; margin-top: 0.15em; }
    #${dialogId} .so-good-label, #${dialogId} .so-good-chip { display: inline-flex; align-items: center; gap: 0.25em; }
    #${dialogId} .so-good-svg { vertical-align: middle; flex-shrink: 0; }
    #${dialogId} .so-good-icon { margin-right: 0.25em; }
    #${dialogId} .so-notice, #${dialogId} .so-empty-filter { padding: 0.45em 0.6em; font-style: italic; color: #666; }
    #${dialogId} .so-muted { color: #777; font-style: italic; }
  </style>`;
}

export const StateOverview = { open, refresh, close, collectStateDossier };
