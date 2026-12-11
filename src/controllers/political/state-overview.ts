import { Controllers } from "@/controllers";
import {
  getProvinceStatusDef,
  PROVINCE_CHARTER_CATALOG,
  PROVINCE_CHARTER_IDS,
  PROVINCE_STATUS_CATALOG,
  PROVINCE_STATUS_IDS
} from "@/data/autonomy";
import { PRODUCTION_METHOD_TIERS } from "@/data/development";
import { RELATIONS, SUBJECT_TIER_IDS, SUBJECT_TIERS, TREATY_CATALOG } from "@/data/diplomacy";
import {
  ECONOMIC_DOCTRINES,
  formatDoctrineEffects,
  getTotalSubsidyShare,
  isEconomicDoctrine
} from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { EXPENSE_LABELS, PROSPERITY_LEVEL_LABELS } from "@/data/id-labels";
import { getLawOption } from "@/data/laws";
import {
  ESTATE_CATALOG,
  ESTATE_IDS,
  MAX_PRIVILEGES_PER_ESTATE,
  MAX_TOTAL_PRIVILEGES,
  PRIVILEGE_CATALOG
} from "@/data/politics";
import {
  GOVERNOR_TRAIT_CATALOG,
  REGION_DIRECTIVE_CATALOG,
  REGION_DIRECTIVE_IDS,
  STRUCTURE_CENTRALIZATION_MODS
} from "@/data/regions";
import { getTheologyOption, RULER_TRAIT_META } from "@/data/religions";
import { Accounts, type ProvinceGoodProduction, type StateAccounts, type StateTrade } from "@/model/economy/accounts";
import { CHOKEPOINT_KIND_LABELS, Chokepoints } from "@/model/economy/chokepoints";
import { Corruption } from "@/model/economy/corruption";
import { DEAL_KINDS, Deals } from "@/model/economy/deals";
import { SOCIAL_STRATA_IDS } from "@/model/economy/demand";
import { EconomicShocks, SHOCK_CATALOG } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Infrastructure } from "@/model/economy/infrastructure";
import { Markets } from "@/model/economy/markets-generator";
import { Production } from "@/model/economy/production-generator";
import { PROSPERITY_LEVELS, Prosperity } from "@/model/economy/prosperity";
import { ANNUAL_GDP_DAYS, DAYS_PER_MONTH, EconomySimulation } from "@/model/economy/simulation";
import { SocialStrata } from "@/model/economy/social-strata";
import { getProvinceExpandCost, MAX_INDUSTRIAL_TIER, PROSPECT_COST } from "@/model/economy/state-investment";
import { Taxes } from "@/model/economy/taxes";
import { TradeDependency } from "@/model/economy/trade-dependency";
import { TRADE_PACT_LABELS, TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import { Icons } from "@/model/icons";
import { Autonomy } from "@/model/political/autonomy";
import type { Burg } from "@/model/political/burgs-generator";
import { cancelSubjectIntegration, devolveMacroRegion, startSubjectIntegration } from "@/model/political/devolution";
import { Diplomacy } from "@/model/political/diplomacy";
import { getLawDoctrineSynergy } from "@/model/political/law-modifiers";
import { Laws } from "@/model/political/laws";
import { Military, type Regiment } from "@/model/political/military-generator";
import { Politics } from "@/model/political/politics";
import type { Province } from "@/model/political/provinces-generator";
import { Regions } from "@/model/political/regions";
import { Stability } from "@/model/political/stability";
import type { State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { LivingReligions } from "@/model/society/living-religions";
import {
  canDeclareHolyWar,
  composeReligionCreed,
  ensureReligionTheology,
  getOfficialReligionId,
  getReligionById,
  getStateReligionEffects,
  isSecularState
} from "@/model/society/religion-modifiers";
import { Tags } from "@/model/tags";
import {
  convertTemperature,
  formatPrice,
  getArea,
  getAreaUnit,
  getDistance,
  getHeight,
  getPeople
} from "@/model/units";
import { goodBadge } from "@/renderers/draw-goods";
import { EmblemRenderer } from "@/renderers/emblems/renderer";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import type { ProvinceCharterId, ProvinceStatusId } from "@/types/autonomy";
import type {
  CasusBelliKind,
  DiplomacyEditMode,
  DiplomacyLogEntry,
  PeaceTerms,
  PowerBlocKind,
  StateDiplomacySnapshot,
  SubjectTier,
  TreatyKind
} from "@/types/diplomacy";
import type { Market, SocialStratumId, StrataSummary } from "@/types/economy";
import type { LawCategoryId } from "@/types/laws";
import type {
  CabinetRoleId,
  Constitution,
  ConstitutionPillar,
  CulturalPolicyId,
  EstateId,
  InstitutionId,
  MartialDecreeId,
  PoliticalEditMode,
  PrivilegeId,
  ReligiousDecreeId,
  StateStructureType,
  SuccessionLawId
} from "@/types/politics";
import type { RegionDirectiveId } from "@/types/regions";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { dialogState } from "@/ui/dialog/state";
import { budgetBackground, EconomyTerms, prosperityColor, tone } from "@/ui/economy-view";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";
import { renderDiplomacyTabContent } from "./state-diplomacy-tab";
import { renderLawsTab } from "./state-laws-tab";
import {
  collectProvinceGoodSummary,
  exportRegionsCsv,
  exportRegionsPdf,
  exportStateTabCsv,
  exportStateTabPdf,
  getProvinceMetrics,
  kinshipLabel,
  REGIONS_SUBTABS
} from "./state-overview-export";
import { renderPoliticsTab } from "./state-politics-tab";

const dialogId = "stateOverview" as const;

export type StateOverviewTab =
  | "main"
  | "demographics"
  | "economic"
  | "politics"
  | "laws"
  | "regions"
  | "geographical"
  | "diplomacy"
  | "military";

export type RegionsSubtab = "general" | "macroRegions" | "autonomy" | "economy" | "goods" | "trade" | "burgs";

type TabDef = { id: StateOverviewTab; label: () => string };
const TABS: TabDef[] = [
  { id: "main", label: () => t("Main") },
  { id: "demographics", label: () => t("Demographics") },
  { id: "economic", label: () => t("Economic") },
  { id: "politics", label: () => t("Politics") },
  { id: "laws", label: () => t("Laws") },
  { id: "regions", label: () => t("Regions") },
  { id: "geographical", label: () => t("Geographical") },
  { id: "diplomacy", label: () => t("Diplomacy") },
  { id: "military", label: () => t("Military") }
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

const RELATION_BADGE_STYLES: Record<string, { bg: string; color: string; border: string }> = {
  Suzerain: { bg: "#273b94", color: "#ffffff", border: "#19286b" },
  Vassal: { bg: "#d9effd", color: "#0c466e", border: "#6db4e3" },
  Ally: { bg: "#1e7a3a", color: "#ffffff", border: "#145728" },
  Friendly: { bg: "#dff3be", color: "#285012", border: "#95c25c" },
  Neutral: { bg: "#e8e7df", color: "#3d3b34", border: "#bfbdb1" },
  Suspicion: { bg: "#fae0dc", color: "#78261f", border: "#db978f" },
  Rival: { bg: "#9c4e1a", color: "#ffffff", border: "#6e350f" },
  Enemy: { bg: "#c9332b", color: "#ffffff", border: "#8f1f1a" },
  Unknown: { bg: "#dfe2e7", color: "#434952", border: "#b2b8c2" }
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
  workingCapital: number;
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
  opinion: number;
  opinionDrivers: string;
  trust: number;
  treaties: string[];
  kinship: -1 | 0 | 1 | 2;
  tradeStatus: string;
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
    snapshot: StateDiplomacySnapshot;
    log: DiplomacyLogEntry[];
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

const DOCK_STORAGE_KEY = "ggmg-state-overview-docked";
const UNIT_CHART_COLORS = ["#4a7ac0", "#c97b36", "#5c9452", "#9e5398", "#c24b4b", "#3c9a9b"];

let activeStateId = 0;
let activeTab: StateOverviewTab = "main";
let activeRegionsSubtab: RegionsSubtab = "general";
let activeRelationFilter = "all";
let isDocked = readDockedPref();
const searchQueries: Record<string, string> = {};
const tableSort: Record<string, { col: number; dir: 1 | -1; type: "text" | "num" }> = {};
let lastDossier: StateDossier | null = null;
let politicsDraft: { constitution: Constitution; privileges: PrivilegeId[] } | null = null;
let lawDraftSelections: Partial<Record<LawCategoryId, string>> = {};
let diplomacyDraftTargetId = 0;
let diplomacyDraftTreaty: TreatyKind = "non_aggression";
let diplomacyDraftBlocKind: PowerBlocKind = "defensive_league";
let diplomacyDraftCb: CasusBelliKind = "conquest";

function readDockedPref(): boolean {
  try {
    return localStorage.getItem(DOCK_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeDockedPref(value: boolean): void {
  try {
    localStorage.setItem(DOCK_STORAGE_KEY, value ? "1" : "0");
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function getLivingStates(): State[] {
  return (pack.states ?? [])
    .filter((s): s is State => Boolean(s && s.i > 0 && !s.removed))
    .sort((a, b) => (a.fullName || a.name).localeCompare(b.fullName || b.name));
}

function openDialogChrome(state: State): void {
  const root = findEl(dialogId);
  if (root) root.classList.toggle("so-docked", isDocked);

  if (isDocked) {
    Dialog.open(dialogId, {
      title: t("State Information: {{- state}}", { state: state.fullName || state.name }),
      width: "min(40em, calc(100vw - 24px))",
      height: Math.max(420, window.innerHeight - 68),
      maxHeight: Math.max(420, window.innerHeight - 56),
      resizable: true,
      rememberPosition: false,
      position: { my: "right top", at: "right-10 top+56", of: "svg" },
      onClose: close
    });
    return;
  }

  Dialog.open(dialogId, {
    title: t("State Information: {{- state}}", { state: state.fullName || state.name }),
    width: "min(72em, calc(100vw - 24px))",
    height: Math.min(Math.max(480, Math.round(window.innerHeight * 0.82)), Math.max(420, window.innerHeight - 36)),
    maxHeight: Math.max(420, window.innerHeight - 24),
    resizable: true,
    rememberPosition: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: close
  });
}

function toggleDock(): void {
  isDocked = !isDocked;
  writeDockedPref(isDocked);
  if (!lastDossier) return;
  const state = lastDossier.state;
  renderShell();
  refresh();
  openDialogChrome(state);
}

/** Open the comprehensive state overview popup for a living state */
function open(stateId: number, initialTab?: StateOverviewTab): void {
  void Icons.retry("goods");
  const state = pack.states[stateId];
  if (!stateId || !state || state.removed) {
    tip(t("Invalid state selected"), false, "error");
    return;
  }

  const stateChanged = stateId !== activeStateId;
  if (stateChanged) {
    activeRelationFilter = "all";
    politicsDraft = null;
    lawDraftSelections = {};
    diplomacyDraftTargetId = 0;
    for (const key of Object.keys(searchQueries)) delete searchQueries[key];
  }
  activeStateId = stateId;
  if (initialTab) activeTab = initialTab;

  const alreadyOpen = Boolean(findEl(dialogId));
  if (!alreadyOpen) {
    isDocked = readDockedPref();
    renderShell();
    refresh();
    openDialogChrome(state);
    return;
  }

  findEl(dialogId)?.classList.toggle("so-docked", isDocked);
  refresh();
  const bodyEl = findEl("stateOverviewBody");
  if (bodyEl && (stateChanged || initialTab)) bodyEl.scrollTop = 0;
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
    restoreSavedTableSorts();
    triggerStateCoa(dossier.state);
  }
}

function renderShell(): void {
  Dialog.destroy(dialogId);
  const dockedClass = isDocked ? " so-docked" : "";
  const html = /* html */ `<div id="${dialogId}" class="dialog stable stateOverviewDialog${dockedClass}">
    ${renderStyle()}
    <div id="stateOverviewBanner" class="so-banner"></div>
    <div id="stateOverviewTabs" class="so-tabs" role="tablist"></div>
    <div id="stateOverviewBody" class="so-body"></div>
  </div>`;
  ensureEl("dialogs").insertAdjacentHTML("beforeend", html);

  const root = ensureEl(dialogId);
  root.addEventListener("click", onClick);
  root.addEventListener("input", onInput);
  root.addEventListener("change", onChange);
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

function applyTableSort(tableEl: HTMLTableElement, col: number, dir: 1 | -1, type: "text" | "num"): void {
  const tbody = tableEl.tBodies[0];
  if (!tbody) return;
  const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>("tr[data-search]"));
  if (!rows.length) return;

  rows.sort((a, b) => {
    const rawA = a.cells[col]?.dataset.sortVal ?? a.cells[col]?.textContent?.trim() ?? "";
    const rawB = b.cells[col]?.dataset.sortVal ?? b.cells[col]?.textContent?.trim() ?? "";
    if (type === "num") {
      const numA = Number(rawA);
      const numB = Number(rawB);
      const aOk = Number.isFinite(numA);
      const bOk = Number.isFinite(numB);
      if (aOk && bOk) return (numA - numB) * dir;
      if (aOk !== bOk) return aOk ? -1 : 1;
    }
    return rawA.localeCompare(rawB) * dir;
  });

  for (const row of rows) tbody.appendChild(row);

  tableEl.querySelectorAll<HTMLElement>("th.so-sortable").forEach(th => {
    const isCurrent = Number(th.dataset.sortCol) === col;
    if (isCurrent) {
      th.dataset.sortDir = dir === 1 ? "asc" : "desc";
      th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
    } else {
      delete th.dataset.sortDir;
      th.removeAttribute("aria-sort");
    }
  });
}

function restoreSavedTableSorts(): void {
  const body = findEl("stateOverviewBody");
  if (!body) return;
  body.querySelectorAll<HTMLTableElement>("table[data-sort-table]").forEach(tableEl => {
    const tableId = tableEl.dataset.sortTable;
    if (!tableId) return;
    const saved = tableSort[tableId];
    if (saved) applyTableSort(tableEl, saved.col, saved.dir, saved.type);
  });
}

function ensurePoliticsDraft(stateId: number): { constitution: Constitution; privileges: PrivilegeId[] } | null {
  if (politicsDraft) return politicsDraft;
  const current = Politics.analyze(stateId);
  if (!current) return null;
  politicsDraft = {
    constitution: { ...current.constitution },
    privileges: [...current.privileges]
  };
  return politicsDraft;
}

function onChange(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.id === "stateOverviewSelect") {
    const nextId = Number((target as HTMLSelectElement).value);
    if (nextId && nextId !== activeStateId) open(nextId, activeTab);
    return;
  }
  if (!lastDossier) return;
  const pillar = target.dataset.politicsPillar as ConstitutionPillar | undefined;
  if (pillar) {
    const draft = ensurePoliticsDraft(lastDossier.stateId);
    if (!draft) return;
    draft.constitution = { ...draft.constitution, [pillar]: (target as HTMLSelectElement).value };
    refresh();
    return;
  }
  const privId = target.dataset.politicsPrivilege as PrivilegeId | undefined;
  if (privId) {
    const draft = ensurePoliticsDraft(lastDossier.stateId);
    if (!draft) return;
    const inputEl = target as HTMLInputElement;
    const checked = inputEl.checked;
    const next = new Set(draft.privileges);
    if (checked) {
      const est = PRIVILEGE_CATALOG[privId]?.estate;
      const estCount = [...next].filter(id => PRIVILEGE_CATALOG[id]?.estate === est).length;
      if (estCount >= MAX_PRIVILEGES_PER_ESTATE) {
        inputEl.checked = false;
        tip(t("Maximum {{n}} privileges per estate.", { n: MAX_PRIVILEGES_PER_ESTATE }), false, "warn");
        return;
      }
      if (next.size >= MAX_TOTAL_PRIVILEGES) {
        inputEl.checked = false;
        tip(t("Maximum {{n}} total privileges across realm.", { n: MAX_TOTAL_PRIVILEGES }), false, "warn");
        return;
      }
      next.add(privId);
    } else {
      next.delete(privId);
    }
    draft.privileges = Array.from(next);
    refresh();
    return;
  }
  if (target.hasAttribute("data-politics-religious-decree")) {
    const dec = (target as HTMLSelectElement).value as ReligiousDecreeId;
    const res = Politics.setReligiousDecree(lastDossier.stateId, dec);
    if (res.ok) {
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      refreshEditors();
      tip(t("Updated religious decree"), false, "success");
    } else {
      refresh();
      tip(res.reason || t("Could not update religious decree"), false, "warn");
    }
    return;
  }
  if (target.hasAttribute("data-politics-martial-decree")) {
    const dec = (target as HTMLSelectElement).value as MartialDecreeId;
    const res = Politics.setMartialDecree(lastDossier.stateId, dec);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Updated martial decree"), false, "success");
    } else {
      refresh();
      tip(res.reason || t("Could not update martial decree"), false, "warn");
    }
    return;
  }
  const cabinetRole = target.dataset.cabinetRole as CabinetRoleId | undefined;
  if (cabinetRole) {
    const estateId = (target as HTMLSelectElement).value as EstateId;
    const snap = Politics.appointMinister(lastDossier.stateId, cabinetRole, estateId);
    refreshEditors();
    if (snap) {
      const m = snap.cabinet.find(c => c.role === cabinetRole);
      if (m) tip(t("Appointed {{name}} ({{estate}}) to Cabinet", { name: m.name, estate: m.estate }), false, "success");
    }
    return;
  }
  if (target.hasAttribute("data-politics-succession")) {
    const law = (target as HTMLSelectElement).value as SuccessionLawId;
    Politics.setSuccessionLaw(lastDossier.stateId, law);
    refreshEditors();
    tip(t("Updated succession law"), false, "success");
    return;
  }
  if (target.hasAttribute("data-politics-cultural-policy")) {
    const policy = (target as HTMLSelectElement).value as CulturalPolicyId;
    Politics.setCulturalPolicy(lastDossier.stateId, policy);
    lawDraftSelections = {};
    refreshEditors();
    tip(t("Updated cultural integration policy"), false, "success");
    return;
  }
  const lawCategory = target.getAttribute("data-law-category") as LawCategoryId | null;
  if (lawCategory) {
    lawDraftSelections[lawCategory] = (target as HTMLSelectElement).value;
    refresh();
    return;
  }
  if (target.hasAttribute("data-allow-ai-law-reforms")) {
    const enabled = (target as HTMLInputElement).checked;
    Laws.setAllowAiLawReforms(enabled);
    refresh();
    tip(enabled ? t("Enabled AI law reforms") : t("Disabled AI law reforms"), false, "success");
    return;
  }
  if (target.hasAttribute("data-prov-status")) {
    const provId = Number(target.getAttribute("data-prov-id"));
    const status = (target as HTMLSelectElement).value as ProvinceStatusId;
    if (provId && status) {
      const res = Autonomy.setProvinceStatus(lastDossier.stateId, provId, status, Politics.getEditMode());
      if (res.ok) {
        Politics.clearCache();
        PoliticalLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        tip(t("Updated status to {{status}}", { status: getProvinceStatusDef(status).label() }), false, "success");
      } else {
        refresh();
        tip(res.reason || t("Cannot change province status"), false, "warn");
      }
    }
    return;
  }
  if (target.hasAttribute("data-region-directive")) {
    const regionId = target.getAttribute("data-region-id") || "";
    const directive = (target as HTMLSelectElement).value as RegionDirectiveId;
    if (regionId && Regions.setRegionDirective(lastDossier.stateId, regionId, directive)) {
      Politics.clearCache();
      PoliticalLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(
        t("Updated directive to {{directive}}", { directive: REGION_DIRECTIVE_CATALOG[directive].label() }),
        false,
        "success"
      );
    }
    return;
  }
  if (target.hasAttribute("data-assign-region-prov")) {
    const provId = Number(target.getAttribute("data-prov-id"));
    const targetRegionId = (target as HTMLSelectElement).value;
    if (provId && targetRegionId) {
      const res = Regions.assignProvinceToRegion(lastDossier.stateId, provId, targetRegionId);
      if (res.ok) {
        Politics.clearCache();
        PoliticalLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        tip(t("Reassigned province to Macro-Region"), false, "success");
      } else {
        refresh();
        tip(res.reason || t("Could not reassign province"), false, "warn");
      }
    }
    return;
  }
  if (target.hasAttribute("data-diplomacy-target")) {
    diplomacyDraftTargetId = Number((target as HTMLSelectElement).value) || 0;
    refresh();
    return;
  }
  if (target.hasAttribute("data-diplomacy-treaty")) {
    diplomacyDraftTreaty = ((target as HTMLSelectElement).value as TreatyKind) || "non_aggression";
    refresh();
    return;
  }
  if (target.hasAttribute("data-diplomacy-bloc-kind")) {
    diplomacyDraftBlocKind = ((target as HTMLSelectElement).value as PowerBlocKind) || "defensive_league";
    return;
  }
  if (target.hasAttribute("data-diplomacy-cb")) {
    diplomacyDraftCb = ((target as HTMLSelectElement).value as CasusBelliKind) || "conquest";
    refresh();
    return;
  }
  if (target.hasAttribute("data-allow-ai-wars")) {
    Diplomacy.setAllowAiWars((target as HTMLInputElement).checked);
    refresh();
    return;
  }
  if (target.hasAttribute("data-allow-border-changes")) {
    Diplomacy.setAllowBorderChanges((target as HTMLInputElement).checked);
    refresh();
    return;
  }
  if (target.hasAttribute("data-subject-tier")) {
    const subId = Number(target.dataset.subjectId || 0);
    const tier = ((target as HTMLSelectElement).value as SubjectTier) || "vassal";
    const res = Diplomacy.setSubjectRelation(lastDossier.stateId, subId, tier);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Updated subject tier to {{tier}}", { tier: SUBJECT_TIERS[tier].label }), false, "success");
    } else {
      refresh();
      tip(res.reason || t("Unable to revise subject tier"), false, "warn");
    }
  }
}

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  if (!lastDossier) return;

  const sortTh = target.closest<HTMLElement>("th.so-sortable");
  if (sortTh) {
    const tableId = sortTh.dataset.sortTable || "";
    const col = Number(sortTh.dataset.sortCol || 0);
    const type = sortTh.dataset.sortType === "num" ? "num" : "text";
    const tableEl = sortTh.closest<HTMLTableElement>("table");
    if (tableId && tableEl) {
      const prev = tableSort[tableId];
      const dir: 1 | -1 = prev && prev.col === col ? (prev.dir === 1 ? -1 : 1) : type === "num" ? -1 : 1;
      tableSort[tableId] = { col, dir, type };
      applyTableSort(tableEl, col, dir, type);
    }
    return;
  }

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
  if (action === "toggleDock") {
    toggleDock();
    return;
  }
  if (action === "prevState" || action === "nextState") {
    const living = getLivingStates();
    if (living.length > 1) {
      const idx = living.findIndex(s => s.i === stateId);
      const offset = action === "nextState" ? 1 : -1;
      const next = living[(Math.max(0, idx) + offset + living.length) % living.length];
      if (next) open(next.i, activeTab);
    }
    return;
  }
  if (action === "openStatesEditor") return void Controllers.StatesEditor.open();
  if (action === "openProvincesEditor") {
    dialogState.set("provincesEditor", "filters", { stateId, search: "" });
    return void Controllers.ProvincesEditor.open();
  }
  if (action === "openDiplomacyEditor") return void Controllers.DiplomacyEditor.open(stateId);
  if (action === "setDiplomacyEditMode") {
    const mode = (actionEl.dataset.mode as DiplomacyEditMode) || "simulation";
    Diplomacy.setEditMode(mode);
    refresh();
    return;
  }
  if (action === "signDiplomaticTreaty") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const treatyKind = (actionEl.dataset.treatyKind as TreatyKind) || diplomacyDraftTreaty;
    const res = Diplomacy.signTreaty(stateId, targetId, treatyKind);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      const targetName = pack.states?.[targetId]?.name ?? t("Partner");
      tip(
        t("Signed {{treaty}} with {{partner}}", {
          treaty: TREATY_CATALOG[treatyKind].label,
          partner: targetName
        }),
        false,
        "success"
      );
    } else {
      tip(res.reason || t("Treaty proposal declined"), false, "warn");
    }
    return;
  }
  if (action === "establishContact") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.establishContact(stateId, targetId);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Established diplomatic contact"), false, "success");
    } else {
      tip(res.reason || t("Unable to establish contact"), false, "warn");
    }
    return;
  }
  if (action === "breakDiplomaticTreaty") {
    const treatyId = actionEl.dataset.treatyId || "";
    if (treatyId && Diplomacy.breakTreaty(treatyId, stateId)) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Treaty abrogated (+10 Infamy)"), false, "warn");
    }
    return;
  }
  if (action === "subjugatePartner") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.setSubjectRelation(stateId, targetId, "vassal");
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Established Vassal relationship"), false, "success");
    } else {
      tip(res.reason || t("Vassalization declined"), false, "warn");
    }
    return;
  }
  if (action === "claimThrone") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.claimSuccession(stateId, targetId);
    if (res.ok) {
      refreshEditors();
      tip(t("Pressed dynastic claim (+8 Infamy)"), false, "warn");
    } else {
      tip(res.reason || t("Cannot claim succession"), false, "warn");
    }
    return;
  }
  if (action === "supportIndependence") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.toggleSupportIndependence(stateId, targetId);
    if (res.reason) {
      tip(res.reason, false, "warn");
    } else {
      refreshEditors();
      tip(res.supporting ? t("Supporting subject independence") : t("Withdrew independence support"), false, "success");
    }
    return;
  }
  if (action === "joinCoalition") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.formOrJoinCoalition(stateId, targetId);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Joined Anti-Hegemonic Coalition"), false, "success");
    } else {
      tip(res.reason || t("Cannot form coalition"), false, "warn");
    }
    return;
  }
  if (action === "createPowerBloc") {
    const body = findEl("stateOverviewBody");
    const name = body?.querySelector<HTMLInputElement>("input[data-bloc-name]")?.value ?? "";
    const kind =
      (body?.querySelector<HTMLSelectElement>("select[data-diplomacy-bloc-kind]")?.value as PowerBlocKind) ||
      diplomacyDraftBlocKind;
    const res = Diplomacy.createPowerBloc(stateId, name, kind);
    if (res.ok && res.bloc) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Founded {{bloc}}", { bloc: res.bloc.name }), false, "success");
    } else {
      tip(res.reason || t("Unable to found Power Bloc"), false, "warn");
    }
    return;
  }
  if (action === "joinPowerBloc") {
    const blocId = actionEl.dataset.blocId || "";
    const res = Diplomacy.joinPowerBloc(stateId, blocId);
    if (res.ok) {
      refreshEditors();
      tip(t("Joined Power Bloc"), false, "success");
    } else {
      tip(res.reason || t("Cannot join Power Bloc"), false, "warn");
    }
    return;
  }
  if (action === "leavePowerBloc") {
    if (Diplomacy.leavePowerBloc(stateId)) {
      refreshEditors();
      tip(t("Left Power Bloc"), false, "warn");
    }
    return;
  }
  if (action === "dissolvePowerBloc") {
    const blocId = actionEl.dataset.blocId || "";
    if (blocId && Diplomacy.dissolvePowerBloc(blocId)) {
      refreshEditors();
      tip(t("Power Bloc dissolved"), false, "warn");
    }
    return;
  }
  if (action === "releaseSubject" && id) {
    if (Diplomacy.releaseSubject(stateId, id, false)) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Released subject state"), false, "success");
    }
    return;
  }
  if (action === "declareIndependence" && id) {
    if (Diplomacy.releaseSubject(id, stateId, true)) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Declared Independence War against overlord"), false, "warn");
    }
    return;
  }
  if (action === "declareWar") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const cb = (actionEl.dataset.cbKind as CasusBelliKind) || diplomacyDraftCb;
    const res = Diplomacy.declareWar(stateId, targetId, cb);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("War declared!"), false, "warn");
    } else {
      tip(res.reason || t("Cannot declare war"), false, "warn");
    }
    return;
  }
  if (action === "sparkCrisis") {
    const targetId = Number(actionEl.dataset.targetId || diplomacyDraftTargetId || 0);
    const res = Diplomacy.startCrisis(stateId, targetId, "border_flashpoint");
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("International crisis sparked"), false, "warn");
    } else {
      tip(res.reason || t("Cannot spark crisis"), false, "warn");
    }
    return;
  }
  if (action === "signPeace") {
    const warId = actionEl.dataset.warId || "";
    const war = Diplomacy.getActiveWars(stateId).find(w => w.id === warId);
    const body = findEl("stateOverviewBody");
    const termSelect = Array.from(body?.querySelectorAll<HTMLSelectElement>("select[data-peace-terms]") ?? []).find(
      el => el.dataset.warId === warId
    );
    const termMode = termSelect?.value || "victor_default";
    let terms: PeaceTerms = { whitePeace: true };
    if (termMode !== "white_peace" && war) {
      const attFavored = war.warscore > 0 || (war.warscore === 0 && war.attackers.includes(stateId));
      const victorSide = attFavored ? "attackers" : "defenders";
      const victorMembers = attFavored ? war.attackers : war.defenders;
      const occIds = Object.entries(war.occupiedProvinces)
        .filter(([, occStateId]) => victorMembers.includes(occStateId))
        .map(([pid]) => Number(pid))
        .slice(0, 2);
      if (termMode === "reparations") terms = { victorSide, reparations: true };
      else if (termMode === "ceding") terms = { victorSide, reparations: true, cedeProvinceIds: occIds };
      else if (termMode === "vassalize") terms = { victorSide, forcedVassalization: true };
      else
        terms = {
          victorSide,
          reparations: true,
          cedeProvinceIds: Diplomacy.isAllowBorderChanges() ? occIds : undefined
        };
    }
    const res = Diplomacy.signPeaceTreaty(warId, terms);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      if (res.cededProvinces > 0) {
        const visLayers = (["states", "borders", "provinces", "labels", "military"] as const).filter(l =>
          Layers.isOn(l)
        );
        if (visLayers.length) {
          try {
            Layers.draw(...visLayers);
          } catch {
            // Skip headless test layer redraw failures
          }
        }
      }
      tip(
        res.cededProvinces > 0
          ? t("Peace treaty signed ({{count}} provinces ceded)", { count: res.cededProvinces })
          : t("Peace treaty signed"),
        false,
        "success"
      );
    } else {
      tip(res.reason || t("Unable to sign peace"), false, "warn");
    }
    return;
  }
  if (action === "takeCrisisSide") {
    const crisisId = actionEl.dataset.crisisId || "";
    const side = (actionEl.dataset.side as "aggressor" | "defender" | "abstain") || "abstain";
    if (crisisId && Diplomacy.takeCrisisSide(stateId, crisisId, side)) {
      refreshEditors();
      tip(t("Declared diplomatic stance in crisis"), false, "success");
    }
    return;
  }
  if (action === "resolveCrisis") {
    const crisisId = actionEl.dataset.crisisId || "";
    const outcome = (actionEl.dataset.outcome as "yield_demand" | "back_down" | "escalate_war") || "back_down";
    const res = Diplomacy.resolveCrisis(crisisId, outcome);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      const visLayers = (["states", "borders", "provinces", "labels", "military"] as const).filter(l => Layers.isOn(l));
      if (visLayers.length) {
        try {
          Layers.draw(...visLayers);
        } catch {
          // Skip headless test layer redraw failures
        }
      }
      tip(
        res.war ? t("Crisis escalated into open war!") : t("Crisis resolved at diplomatic congress"),
        false,
        res.war ? "warn" : "success"
      );
    } else {
      tip(res.reason || t("Unable to resolve crisis"), false, "warn");
    }
    return;
  }
  if (action === "openTradeDiplomacy")
    return void Controllers.TradeDiplomacyOverview.open(
      stateId,
      (actionEl.dataset.tab as "unions" | "pacts" | "chokepoints" | "dependency") || "unions"
    );
  if (action === "openMilitaryOverview") return void Controllers.MilitaryOverview.open();
  if (action === "openStabilityOverview") return void Controllers.StabilityOverview.open(stateId);
  if (action === "inspectReligion") {
    const religionId = Number(actionEl.dataset.religionId || 0);
    if (religionId) void Controllers.ReligionInspector.open(religionId);
    return;
  }
  if (action === "requestCoronationBlessing") {
    const res = LivingReligions.requestCoronationBlessing(stateId);
    if (res.ok) {
      refreshEditors();
      tip(t("Coronation Blessing bestowed by the Spiritual Head!"), false, "success");
    } else {
      tip(res.reason || t("Unable to receive Coronation Blessing"), false, "warn");
    }
    return;
  }
  if (action === "petitionExcommunication") {
    const panel = actionEl.closest(".so-panel") ?? findEl("stateOverviewBody");
    const targetId = Number(
      (panel?.querySelector("select[data-excomm-target]") as HTMLSelectElement | null)?.value || 0
    );
    const res = LivingReligions.petitionExcommunication(stateId, targetId);
    if (res.ok) {
      refreshEditors();
      tip(t("Excommunication decreed against rival sovereign!"), false, "warn");
    } else {
      tip(res.reason || t("Petition refused"), false, "warn");
    }
    return;
  }
  if (action === "callSacredWar") {
    const panel = actionEl.closest(".so-panel") ?? findEl("stateOverviewBody");
    const targetId = Number(
      (panel?.querySelector("select[data-sacred-war-target]") as HTMLSelectElement | null)?.value || 0
    );
    const res = LivingReligions.callSacredWar(stateId, targetId);
    if (res.ok) {
      refreshEditors();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      tip(t("Sacred War proclaimed!"), false, "warn");
    } else {
      tip(res.reason || t("Unable to call Sacred War"), false, "warn");
    }
    return;
  }
  if (action === "toggleProvinceAutonomy" && id) {
    Politics.toggleProvinceAutonomy(stateId, id);
    PoliticalLenses.redraw();
    DiplomaticLenses.redraw();
    GovernanceLenses.redraw();
    refreshEditors();
    return;
  }
  if (action === "suppressUnrest" && id) {
    Politics.suppressUnrest(stateId, id);
    PoliticalLenses.redraw();
    DiplomaticLenses.redraw();
    GovernanceLenses.redraw();
    refreshEditors();
    tip(t("Suppressed provincial unrest (-25% separatism)"), false, "success");
    return;
  }
  if (action === "resolvePoliticalCrisis") {
    Politics.resolveCrisis(stateId);
    PoliticalLenses.redraw();
    DiplomaticLenses.redraw();
    GovernanceLenses.redraw();
    refreshEditors();
    tip(t("Concessions ended the active crisis"), false, "success");
    return;
  }
  if (action === "upgradeInstitution") {
    const instId = actionEl.dataset.inst as InstitutionId | undefined;
    if (instId) {
      const res = Politics.upgradeInstitution(stateId, instId);
      if (res.ok) {
        PoliticalLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        tip(t("Expanded institution to Tier {{tier}}", { tier: res.newTier ?? 1 }), false, "success");
      } else {
        tip(res.reason || t("Cannot upgrade institution"), false, "warn");
      }
    }
    return;
  }
  if (action === "dismissMinister" || action === "purgeMinister") {
    const role = actionEl.dataset.role as CabinetRoleId | undefined;
    if (role) {
      const purge = action === "purgeMinister";
      const res = Politics.dismissMinister(stateId, role, purge);
      if (res.ok && res.newMinister) {
        PoliticalLenses.redraw();
        refreshEditors();
        tip(
          purge
            ? t("Purged minister and appointed {{name}}", { name: res.newMinister.name })
            : t("Dismissed minister and appointed {{name}}", { name: res.newMinister.name }),
          false,
          "success"
        );
      } else {
        tip(res.reason || t("Could not replace minister"), false, "warn");
      }
    }
    return;
  }
  if (action === "promoteGovernorToCabinet") {
    const host = findEl(dialogId);
    const regSel = host?.querySelector<HTMLSelectElement>("select[data-promote-gov-region]");
    const roleSel = host?.querySelector<HTMLSelectElement>("select[data-promote-gov-role]");
    const regionId = regSel?.value || "";
    const role = (roleSel?.value as CabinetRoleId | undefined) || "chancellor";
    if (regionId) {
      const res = Politics.promoteGovernorToCabinet(stateId, regionId, role);
      if (res.ok && res.minister) {
        PoliticalLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        tip(t("Promoted {{name}} to Cabinet", { name: res.minister.name }), false, "success");
      } else {
        tip(res.reason || t("Could not promote governor"), false, "warn");
      }
    }
    return;
  }
  if (action === "arrangeDynasticMarriage") {
    const targetId = Number(
      findEl(dialogId)?.querySelector<HTMLSelectElement>("select[data-marriage-target]")?.value || 0
    );
    if (targetId) {
      const res = Diplomacy.arrangeDynasticMarriage(stateId, targetId);
      if (res.ok) {
        DiplomaticLenses.redraw();
        refreshEditors();
        tip(t("Sealed royal marriage pact"), false, "success");
      } else {
        tip(res.reason || t("Could not arrange marriage"), false, "warn");
      }
    }
    return;
  }
  if (action === "abdicateRuler") {
    const res = Politics.abdicateRuler(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Ruler abdicated in favor of {{name}}", { name: res.newRulerName || "" }), false, "success");
    } else {
      tip(res.reason || t("Cannot abdicate"), false, "warn");
    }
    return;
  }
  if (action === "designateHeir") {
    const res = Politics.designateHeir(stateId);
    if (res.ok) {
      refreshEditors();
      tip(t("Designated new heir: {{name}}", { name: res.heirName || "" }), false, "success");
    } else {
      tip(res.reason || t("Cannot designate heir"), false, "warn");
    }
    return;
  }
  if (action === "disinheritHeir") {
    const res = Politics.disinheritHeir(stateId);
    if (res.ok && res.heir) {
      refreshEditors();
      tip(t("Disinherited heir; {{name}} named successor", { name: res.heir.name }), false, "success");
    } else {
      tip(res.reason || t("Cannot disinherit heir"), false, "warn");
    }
    return;
  }
  if (action === "adjustCrownAuthority") {
    const delta = Number(actionEl.dataset.delta || 0);
    const res = Politics.adjustCrownAuthority(stateId, delta);
    if (res.ok) {
      PoliticalLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Crown Authority adjusted to {{pct}}%", { pct: res.crownAuthority ?? 50 }), false, "success");
    } else {
      tip(res.reason || t("Cannot adjust Crown Authority"), false, "warn");
    }
    return;
  }
  if (action === "callSnapElection") {
    const res = Politics.callSnapElection(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Snap election returned {{name}}", { name: res.headName || "" }), false, "success");
    } else {
      tip(res.reason || t("Cannot hold snap election"), false, "warn");
    }
    return;
  }
  if (action === "holdNoConfidenceVote") {
    const res = Politics.holdNoConfidenceVote(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("New coalition led by {{name}}", { name: res.headName || "" }), false, "success");
    } else {
      tip(res.reason || t("No Confidence motion unavailable"), false, "warn");
    }
    return;
  }
  if (action === "toggleEmergencyPowers") {
    const invoke = actionEl.dataset.invoke === "1";
    const res = Politics.toggleEmergencyPowers(stateId, invoke);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Emergency Powers at {{pct}}%", { pct: res.emergencyPowers ?? 0 }), false, "success");
    } else {
      tip(res.reason || t("Cannot update emergency powers"), false, "warn");
    }
    return;
  }
  if (action === "conveneClericalConclave") {
    const res = Politics.conveneClericalConclave(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Conclave raised fervor to {{pct}}%", { pct: res.fervor ?? 60 }), false, "success");
    } else {
      tip(res.reason || t("Cannot convene conclave"), false, "warn");
    }
    return;
  }
  if (action === "rallyOfficerCorps") {
    const res = Politics.rallyOfficerCorps(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Officer Cohesion raised to {{pct}}%", { pct: res.cohesion ?? 60 }), false, "success");
    } else {
      tip(res.reason || t("Cannot rally officers"), false, "warn");
    }
    return;
  }
  if (action === "transitionToCivilianRule") {
    const res = Politics.transitionToCivilianRule(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      refreshEditors();
      tip(t("Transitioned to civilian constitutional rule"), false, "success");
    } else {
      tip(res.reason || t("Cannot transition regime"), false, "warn");
    }
    return;
  }
  if (action === "holdKurultai") {
    const res = Politics.holdKurultai(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Grand Kurultai lifted clan loyalty to {{pct}}%", { pct: res.clanLoyalty ?? 60 }), false, "success");
    } else {
      tip(res.reason || t("Cannot hold Kurultai"), false, "warn");
    }
    return;
  }
  if (action === "advanceSedentarization") {
    const res = Politics.advanceSedentarization(stateId);
    if (res.ok) {
      PoliticalLenses.redraw();
      refreshEditors();
      tip(t("Sedentarization progress at {{pct}}%", { pct: res.sedentarization ?? 0 }), false, "success");
    } else {
      tip(res.reason || t("Cannot advance sedentarization"), false, "warn");
    }
    return;
  }
  if (action === "completeSedentarization") {
    const targetForm = (actionEl.dataset.target as "monarchy" | "republic") || "monarchy";
    const res = Politics.completeSedentarization(stateId, targetForm);
    if (res.ok) {
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      refreshEditors();
      tip(t("Completed sedentarization into permanent statehood"), false, "success");
    } else {
      tip(res.reason || t("Cannot complete sedentarization yet"), false, "warn");
    }
    return;
  }
  if (action === "prospectProvince" && id) {
    const prov = pack.provinces?.[id];
    if (!prov || prov.removed || prov.state !== stateId) return;
    const state = lastDossier.state;
    const cycle = EconomySimulation.getClock().cycle;
    const cost = PROSPECT_COST;
    let charged = false;
    if (cycle > 0) {
      if ((state.economy.treasuryReserve ?? 0) < cost) {
        tip(t("Insufficient treasury reserve ({{cost}} required)", { cost }), false, "warn");
        return;
      }
      state.economy.treasuryReserve = rn((state.economy.treasuryReserve ?? 0) - cost, 1);
      charged = true;
    }
    const res = Goods.prospectProvince(id);
    if (res.ok && res.good) {
      try {
        if (pack.markets?.length) Production.regenerate();
        if (Layers.isOn("goods")) Layers.draw("goods");
      } catch {
        // headless guard
      }
      refreshEditors();
      tip(
        t("Discovered {{good}} deposit in {{province}}", { good: res.good.name, province: prov.name }),
        false,
        "success"
      );
    } else {
      if (charged) state.economy.treasuryReserve = rn((state.economy.treasuryReserve ?? 0) + cost, 1);
      tip(res.reason || t("No suitable uncharted deposit found in this province"), false, "warn");
    }
    return;
  }
  if (action === "expandProvinceIndustry" && id) {
    const prov = pack.provinces?.[id];
    if (!prov || prov.removed || prov.state !== stateId) return;
    const tier = Math.min(MAX_INDUSTRIAL_TIER, Math.max(0, prov.industrialTier || 0));
    if (tier >= MAX_INDUSTRIAL_TIER) return;
    const state = lastDossier.state;
    const cost = getProvinceExpandCost(state, prov);
    if (EconomySimulation.getClock().cycle > 0) {
      if ((state.economy.treasuryReserve ?? 0) < cost) {
        tip(t("Insufficient treasury reserve ({{cost}} required)", { cost }), false, "warn");
        return;
      }
      state.economy.treasuryReserve = rn((state.economy.treasuryReserve ?? 0) - cost, 1);
    }
    prov.industrialTier = tier + 1;
    Pack.markChanged();
    try {
      if (pack.markets?.length) Production.regenerate();
    } catch {
      // headless guard
    }
    refreshEditors();
    tip(
      t("Expanded industry in {{province}} to Level {{level}}", { province: prov.name, level: prov.industrialTier }),
      false,
      "success"
    );
    return;
  }
  if (action === "switchPoliticsTab") {
    activeTab = "politics";
    refresh();
    const bodyEl = findEl("stateOverviewBody");
    if (bodyEl) bodyEl.scrollTop = 0;
    return;
  }
  if (action === "switchLawsTab") {
    activeTab = "laws";
    refresh();
    const bodyEl = findEl("stateOverviewBody");
    if (bodyEl) bodyEl.scrollTop = 0;
    return;
  }
  if (action === "setPoliticalEditMode") {
    const mode = (actionEl.dataset.mode as PoliticalEditMode) || "reform";
    Politics.setEditMode(mode);
    refresh();
    return;
  }
  if (action === "resetPoliticalDraft") {
    politicsDraft = null;
    refresh();
    return;
  }
  if (action === "commitPoliticalReform") {
    if (politicsDraft) {
      const mode = Politics.getEditMode();
      const res = Politics.applyReform(stateId, politicsDraft.constitution, politicsDraft.privileges, mode);
      politicsDraft = null;
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      if (res) {
        tip(
          mode === "reform"
            ? t("Enacted constitutional reform: {{regime}}", { regime: res.regimeLabel })
            : t("Applied government configuration: {{regime}}", { regime: res.regimeLabel }),
          false,
          "success",
          2500
        );
      }
    }
    return;
  }
  if (action === "proposeLaw") {
    const category = actionEl.dataset.category as LawCategoryId | undefined;
    const targetLawId = actionEl.dataset.lawId;
    if (category && targetLawId) {
      const mode = Politics.getEditMode();
      const res = Laws.proposeLaw(stateId, category, targetLawId, mode);
      if (res.ok) {
        delete lawDraftSelections[category];
        PoliticalLenses.redraw();
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        const optLabel = getLawOption(category, targetLawId).label;
        tip(
          res.enacted
            ? t("Enacted law: {{law}}", { law: optLabel })
            : t("Proposed legislative bill: {{law}}", { law: optLabel }),
          false,
          "success",
          2500
        );
      } else {
        tip(res.reason || t("Could not propose law"), false, "warn");
      }
    }
    return;
  }
  if (action === "lawBillAction") {
    const billAction = actionEl.dataset.billAction as "compromise" | "push" | "abandon" | undefined;
    if (billAction) {
      const res = Laws.billAction(stateId, billAction);
      if (res.ok) {
        PoliticalLenses.redraw();
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        tip(
          res.enacted
            ? t("Bill enacted into law")
            : billAction === "abandon"
              ? t("Legislative bill withdrawn")
              : t("Updated legislative bill"),
          false,
          "success",
          2500
        );
      } else {
        tip(res.reason || t("Could not update legislative bill"), false, "warn");
      }
    }
    return;
  }
  if (action === "suppressLawDemand") {
    const category = actionEl.dataset.category as LawCategoryId | undefined;
    if (category) {
      const res = Laws.suppressDemand(stateId, category);
      if (res.ok) {
        refreshEditors();
        tip(t("Dispatched constabulary to quell reform demand"), false, "success");
      } else {
        tip(res.reason || t("Could not suppress reform demand"), false, "warn");
      }
    }
    return;
  }
  if (action === "adjustProvinceAutonomy" && id) {
    const delta = Number(actionEl.dataset.delta || 0);
    const res = Autonomy.adjustAutonomy(stateId, id, delta);
    if (res.ok) {
      Politics.clearCache();
      PoliticalLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(
        delta > 0
          ? t("Granted local autonomy ({{pct}}%)", { pct: res.autonomy ?? 0 })
          : t("Centralized province authority ({{pct}}%)", { pct: res.autonomy ?? 0 }),
        false,
        "success"
      );
    } else {
      tip(res.reason || t("Cannot adjust province autonomy further"), false, "warn");
    }
    return;
  }
  if (action === "toggleProvinceCharter" && id) {
    const charterId = actionEl.dataset.charter as ProvinceCharterId | undefined;
    if (charterId) {
      const res = Autonomy.toggleProvinceCharter(stateId, id, charterId);
      if (res.ok) {
        Politics.clearCache();
        PoliticalLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        const chLabel = PROVINCE_CHARTER_CATALOG[charterId].shortLabel();
        tip(
          res.active
            ? t("Granted charter: {{charter}}", { charter: chLabel })
            : t("Revoked charter: {{charter}}", { charter: chLabel }),
          false,
          "success"
        );
      } else {
        tip(res.reason || t("Cannot update provincial charter"), false, "warn");
      }
    }
    return;
  }
  if (action === "appointGovernor") {
    const regionId = actionEl.dataset.region || "";
    const estateSel = findEl(dialogId)?.querySelector<HTMLSelectElement>(
      `select[data-gov-estate][data-region-id="${regionId}"]`
    );
    const estate = (estateSel?.value as EstateId | undefined) || undefined;
    const res = Regions.appointGovernor(stateId, regionId, estate);
    if (res.ok && res.governor) {
      Politics.clearCache();
      PoliticalLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(
        t("Appointed {{title}} {{name}} ({{estate}})", {
          title: res.governor.title,
          name: res.governor.name,
          estate: ESTATE_CATALOG[res.governor.estate]?.shortLabel() || res.governor.estate
        }),
        false,
        "success"
      );
    } else {
      tip(res.reason || t("Could not appoint governor"), false, "warn");
    }
    return;
  }
  if (action === "createRegion" && id) {
    const res = Regions.createRegion(stateId, id);
    if (res.ok && res.region) {
      Politics.clearCache();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Created Macro-Region: {{name}}", { name: res.region.name }), false, "success");
    } else {
      tip(res.reason || t("Could not create Macro-Region"), false, "warn");
    }
    return;
  }
  if (action === "dissolveRegion") {
    const regionId = actionEl.dataset.region || "";
    const res = Regions.dissolveRegion(stateId, regionId);
    if (res.ok) {
      Politics.clearCache();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Dissolved Macro-Region into neighboring governorships"), false, "success");
    } else {
      tip(res.reason || t("Could not dissolve Macro-Region"), false, "warn");
    }
    return;
  }
  if (action === "devolveRegion") {
    const regionId = actionEl.dataset.region || "";
    const tierSel = findEl(dialogId)?.querySelector<HTMLSelectElement>(
      `select[data-devolve-tier][data-region-id="${regionId}"]`
    );
    const tier = (tierSel?.value as SubjectTier | undefined) || "vassal";
    const res = devolveMacroRegion(stateId, regionId, tier, { mode: Politics.getEditMode() });
    if (res.ok) {
      const polLayers = (["states", "borders", "provinces", "labels", "burgIcons", "emblems"] as const).filter(l =>
        Layers.isOn(l)
      );
      if (polLayers.length) {
        try {
          Layers.draw(...polLayers);
        } catch {
          // headless guard
        }
      }
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Devolved region into subject realm: {{subject}}", { subject: res.subjectName || "" }), false, "success");
    } else {
      tip(res.reason || t("Could not devolve Macro-Region"), false, "warn");
    }
    return;
  }
  if (action === "startSubjectIntegration" && id) {
    const res = startSubjectIntegration(stateId, id);
    if (res.ok) {
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Started subject integration"), false, "success");
    } else {
      tip(res.reason || t("Could not start subject integration"), false, "warn");
    }
    return;
  }
  if (action === "cancelSubjectIntegration" && id) {
    if (cancelSubjectIntegration(stateId, id)) {
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Cancelled subject integration"), false, "info");
    }
    return;
  }
  if (action === "pressSubjectLaw" && id) {
    const sel = findEl(dialogId)?.querySelector<HTMLSelectElement>(
      `select[data-press-law-category][data-subject-id="${id}"]`
    );
    const category = (sel?.value as LawCategoryId | undefined) || "citizenship";
    const res = Diplomacy.pressLawAlignment(stateId, id, category);
    if (res.ok) {
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Pressed {{law}} onto subject realm", { law: res.lawLabel || category }), false, "success", 2500);
    } else {
      tip(res.reason || t("Could not press law alignment"), false, "warn");
    }
    return;
  }
  if (action === "openBudgetEditor") return void Controllers.StateBudgetEditor.open(stateId, () => refresh());
  if (action === "openEconomySimulation") return void Controllers.EconomySimulation.open(stateId);
  if (action === "simulateMonth") {
    const res = EconomySimulation.simulateMonth();
    const drawLayers: (
      | "states"
      | "borders"
      | "provinces"
      | "labels"
      | "burgIcons"
      | "emblems"
      | "goods"
      | "military"
    )[] = [];
    if (res.secessions?.length || res.integratedSubjects) {
      drawLayers.push("states", "borders", "provinces", "labels", "burgIcons", "emblems");
    }
    if (res.prospectedDeposits) drawLayers.push("goods");
    if (res.recruitedTroops) drawLayers.push("military");
    const activeDraw = drawLayers.filter(l => Layers.isOn(l));
    if (activeDraw.length) {
      try {
        Layers.draw(...activeDraw);
      } catch {
        // headless guard
      }
    }
    refreshEditors();
    PoliticalLenses.redraw();
    DiplomaticLenses.redraw();
    GovernanceLenses.redraw();
    tip(
      t("Simulated 1 month") +
        (res.spawnedShocks.length ? ` · ${res.spawnedShocks[0].label}` : "") +
        (res.secessions?.length ? ` · ${res.secessions.length} ${t("secession")}` : ""),
      false,
      "success",
      2500
    );
    return;
  }
  if (action === "simulateYear") {
    const res = EconomySimulation.simulateYear();
    const drawLayers: (
      | "states"
      | "borders"
      | "provinces"
      | "labels"
      | "burgIcons"
      | "emblems"
      | "goods"
      | "military"
    )[] = [];
    if (res.secessions?.length || res.integratedSubjects) {
      drawLayers.push("states", "borders", "provinces", "labels", "burgIcons", "emblems");
    }
    if (res.prospectedDeposits) drawLayers.push("goods");
    if (res.recruitedTroops) drawLayers.push("military");
    const activeDraw = drawLayers.filter(l => Layers.isOn(l));
    if (activeDraw.length) {
      try {
        Layers.draw(...activeDraw);
      } catch {
        // headless guard
      }
    }
    refreshEditors();
    PoliticalLenses.redraw();
    DiplomaticLenses.redraw();
    GovernanceLenses.redraw();
    tip(
      t("Simulated 1 year") +
        (res.spawnedShocks.length ? ` · ${res.spawnedShocks.length} ${t("shock(s)")}` : "") +
        (res.secessions?.length ? ` · ${res.secessions.length} ${t("secession(s)")}` : ""),
      false,
      "success",
      2500
    );
    return;
  }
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
  if (action === "exportTabCsv") {
    exportStateTabCsv(lastDossier, activeTab, activeRegionsSubtab);
    return;
  }
  if (action === "exportTabPdf") {
    exportStateTabPdf(lastDossier, activeTab, activeRegionsSubtab);
    return;
  }
  if (action === "exportRegionsCsv") {
    exportRegionsCsv(lastDossier, activeRegionsSubtab);
    return;
  }
  if (action === "exportRegionsPdf") {
    exportRegionsPdf(lastDossier, activeRegionsSubtab);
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
  const stateCount = pack.states?.length ?? 0;
  const stateRuralPop = new Float64Array(stateCount);
  const stateUrbanPop = new Float64Array(stateCount);
  const stateProvinces = (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === stateId);
  const validProvinceIds = new Set(stateProvinces.map(p => p.i));
  const provinceStats = new Map<number, ProvinceStat>(
    stateProvinces.map(p => [p.i, { cells: 0, area: 0, ruralPop: 0, urbanPop: 0, totalPop: 0, burgsCount: 0 }])
  );

  for (let c = 0; c < nCells; c++) {
    const cellState = cells.state[c];
    const h = cells.h?.[c] ?? 20;
    if (h < 20) continue;
    if (cellState > 0 && cellState < stateCount) {
      stateRuralPop[cellState] += (cells.pop?.[c] || 0) * popScale;
    }
    if (cellState !== stateId) continue;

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

  // Burgs in the state (including shared-cell and flying burgs) and live urban pop per state
  const livingBurgs: Burg[] = [];
  for (const b of pack.burgs ?? []) {
    if (!b?.i || b.removed) continue;
    const bState = b.state ?? cells.state?.[b.cell] ?? 0;
    if (bState > 0 && bState < stateCount) {
      stateUrbanPop[bState] += Math.round((b.population || 0) * popScale * urbanRate);
    }
    if (bState === stateId) livingBurgs.push(b);
  }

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
      workingCapital: b.workingCapital ?? 0,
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

  const unitCrewMap = new Map((options.map.military?.units ?? []).map(u => [u.name, u.crew || 1]));
  const getStatePersonnel = (regiments: Regiment[] | undefined): number => {
    let points = 0;
    for (const reg of regiments ?? []) {
      const entries = Object.entries(reg.u ?? {});
      if (!entries.length) {
        points += reg.a || 0;
        continue;
      }
      for (const [uName, count] of entries) {
        if (!count) continue;
        points += count * (unitCrewMap.get(uName) ?? 1);
      }
    }
    return Military.getTroops(points);
  };

  // Diplomacy
  const diplomacyRows: StateDiplomacyRow[] = [];
  const relationCounts = new Map<string, number>();
  for (const other of pack.states ?? []) {
    if (!other?.i || other.removed || other.i === stateId) continue;
    const rawRel = state.diplomacy?.[other.i];
    const rel = rawRel && rawRel !== "x" ? rawRel : "Neutral";
    relationCounts.set(rel, (relationCounts.get(rel) || 0) + 1);
    const otherPop =
      nCells > 0 && other.i < stateCount
        ? Math.round(stateRuralPop[other.i] + stateUrbanPop[other.i])
        : getPeople(other.rural || 0, other.urban || 0);
    const otherAcc = Accounts.ofState(other.i);
    const otherTroops = getStatePersonnel(other.military);
    const sameUnion = TradeDiplomacy.sameCustomsUnion(stateId, other.i);
    const pact = TradeDiplomacy.getTradePact(stateId, other.i);
    const tradeStatus =
      rel === "Enemy"
        ? t("War Embargo")
        : pact === "sanctions"
          ? TRADE_PACT_LABELS.sanctions()
          : sameUnion
            ? t("Customs Union")
            : pact
              ? TRADE_PACT_LABELS[pact]()
              : "";
    const opinionBreakdown = Diplomacy.getBilateralOpinion(stateId, other.i);
    const pairTreaties = Diplomacy.getTreatiesBetween(stateId, other.i).map(
      tr => TREATY_CATALOG[tr.kind]?.shortLabel || tr.kind
    );
    const opinionDrivers = opinionBreakdown.drivers
      .map(dr => `${dr.label}: ${dr.value > 0 ? `+${dr.value}` : dr.value}`)
      .join(" · ");
    diplomacyRows.push({
      stateId: other.i,
      name: other.name,
      fullName: other.fullName || other.name,
      form: other.formName || other.form || "",
      color: other.color || "#ccc",
      relation: rel,
      relationColor: RELATIONS[rel]?.color || "#d0d0d0",
      opinion: opinionBreakdown.total,
      opinionDrivers,
      trust: opinionBreakdown.trust,
      treaties: pairTreaties,
      kinship: Cultures.getKinship(state.culture, other.culture),
      tradeStatus,
      population: otherPop,
      gdp: otherAcc?.product ?? null,
      troops: otherTroops
    });
  }
  const dipSnapshot = Diplomacy.analyzeState(stateId);
  const dipLog = Diplomacy.ensureRoot().log.filter(e => e.actorId === stateId || e.targetId === stateId);
  diplomacyRows.sort(
    (a, b) =>
      (RELATION_PRIORITY[a.relation] ?? 99) - (RELATION_PRIORITY[b.relation] ?? 99) || b.population - a.population
  );

  // Military
  const regimentsRaw = state.military ?? [];
  const unitIconMap = new Map((options.map.military?.units ?? []).map(u => [u.name, u.icon || ""]));
  const unitAgg = new Map<string, { troops: number; regiments: number }>();
  const totalTroops = getStatePersonnel(regimentsRaw);
  let landRegiments = 0;
  let navalRegiments = 0;

  const regimentRows: RegimentRow[] = regimentsRaw.map(reg => {
    const troops = Military.getTroops(reg.a);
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
      counts: relationCounts,
      snapshot: dipSnapshot,
      log: dipLog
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
  const { state, stateId } = d;
  const color = state.color || "#ccc";
  const form = state.formName || state.form || t("State");
  const areaText = `${si(d.totalArea)} ${getAreaUnit()}`;
  const living = getLivingStates();
  const stateOptions = living
    .map(
      s => `<option value="${s.i}"${s.i === stateId ? " selected" : ""}>${escapeHtml(s.fullName || s.name)}</option>`
    )
    .join("");
  const navDisabled = living.length <= 1 ? " disabled" : "";

  return /* html */ `
    <div class="so-banner-left">
      <span class="so-swatch-lg" style="background: ${escapeHtml(color)}"></span>
      <div>
        <div class="so-banner-title">${escapeHtml(state.fullName || state.name)}</div>
        <div class="so-banner-sub">${escapeHtml(form)} · ${si(d.totalPop)} ${t("people")} · ${areaText} · ${d.provinces.length} ${t("provinces")}</div>
      </div>
    </div>
    <div class="so-banner-actions">
      <div class="so-nav-group">
        <button type="button" id="stateOverviewPrev" data-action="prevState" data-tip="${t("Previous state")}"${navDisabled}>‹</button>
        <select id="stateOverviewSelect" class="so-state-select" aria-label="${t("Switch state")}">${stateOptions}</select>
        <button type="button" id="stateOverviewNext" data-action="nextState" data-tip="${t("Next state")}"${navDisabled}>›</button>
      </div>
      <button type="button" id="stateOverviewDock" data-action="toggleDock" aria-pressed="${isDocked}" class="${isDocked ? "pressed" : ""}" data-tip="${isDocked ? t("Switch to floating window") : t("Dock to right side of map")}">${isDocked ? t("Float") : t("Dock")}</button>
      <button type="button" data-action="openStatesEditor" class="icon-flag" data-tip="${t("Open States Editor")}">${t("States Editor")}</button>
      <button type="button" id="stateOverviewRefresh" data-action="refresh" class="icon-cw" data-tip="${t("Refresh")}"></button>
    </div>`;
}

function renderSortTh(
  tableId: string,
  col: number,
  type: "text" | "num",
  label: string,
  cls = "",
  extraAttrs = ""
): string {
  const saved = tableSort[tableId];
  const isActive = saved && saved.col === col;
  const dirAttr = isActive ? ` data-sort-dir="${saved.dir === 1 ? "asc" : "desc"}"` : "";
  const ariaSort = isActive ? ` aria-sort="${saved.dir === 1 ? "ascending" : "descending"}"` : "";
  const classAttr = cls ? `${cls} so-sortable` : "so-sortable";
  return `<th class="${classAttr}" data-sort-table="${tableId}" data-sort-col="${col}" data-sort-type="${type}"${dirAttr}${ariaSort}${extraAttrs ? ` ${extraAttrs}` : ""}>${label}<span class="so-sort-ind" aria-hidden="true"></span></th>`;
}

type DonutSlice = { label: string; color: string; value: number; share: number; detail?: string };

function renderDonutChart(title: string, rawSlices: DonutSlice[], centerTop: string, centerSub: string): string {
  const positive = rawSlices.filter(s => s.share > 0);
  if (!positive.length) return "";

  const slices =
    positive.length > 5
      ? [
          ...positive.slice(0, 5),
          {
            label: t("Other"),
            color: "#94a3b8",
            value: positive.slice(5).reduce((s, x) => s + x.value, 0),
            share: positive.slice(5).reduce((s, x) => s + x.share, 0),
            detail: `${positive.length - 5} ${t("more")}`
          }
        ]
      : positive;

  const r = 36;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const arcs = slices
    .map(slice => {
      const seg = (Math.min(100, slice.share) / 100) * circ;
      const circle = `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${escapeHtml(slice.color)}" stroke-width="14" stroke-dasharray="${seg.toFixed(2)} ${(circ - seg).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"><title>${escapeHtml(slice.label)}: ${rn(slice.share, 1)}%</title></circle>`;
      offset += seg;
      return circle;
    })
    .join("");

  const legend = slices
    .map(
      slice => `<div class="so-donut-legend-row">
        <span class="so-donut-legend-name"><span class="so-swatch" style="background: ${escapeHtml(slice.color)}"></span>${escapeHtml(slice.label)}</span>
        <span class="so-donut-legend-val">${slice.detail ? `${escapeHtml(slice.detail)} · ` : ""}<b>${rn(slice.share, 1)}%</b></span>
      </div>`
    )
    .join("");

  return `<div class="so-panel so-donut-card">
    <h4>${escapeHtml(title)}</h4>
    <div class="so-donut-layout">
      <svg class="so-donut" viewBox="0 0 100 100" role="img" aria-label="${escapeHtml(title)}">
        <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--ui-surface-subtle, rgba(128,128,128,0.14))" stroke-width="14" />
        ${arcs}
        <text x="50" y="48" text-anchor="middle" class="so-donut-center-val">${escapeHtml(centerTop)}</text>
        <text x="50" y="61" text-anchor="middle" class="so-donut-center-sub">${escapeHtml(centerSub)}</text>
      </svg>
      <div class="so-donut-legend">${legend}</div>
    </div>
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
    case "politics":
      return renderPoliticsTab(
        d,
        politicsDraft,
        Politics.getEditMode(),
        searchQueries.politics ?? "",
        renderExportButtons()
      );
    case "laws":
      return renderLawsTab(d, lawDraftSelections, Politics.getEditMode(), renderExportButtons());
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

function renderExportButtons(csvAction = "exportTabCsv", pdfAction = "exportTabPdf"): string {
  return `<div class="so-export-group">
    <button type="button" data-action="${csvAction}" class="icon-download" data-tip="${t("Export this tab as CSV")}">${t("CSV")}</button>
    <button type="button" data-action="${pdfAction}" class="icon-doc" data-tip="${t("Export this tab as PDF report")}">${t("PDF Report")}</button>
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

function renderSparkline(label: string, values: number[], color: string, latestText: string): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * 136 + 2 : 70;
      const y = 30 - ((v - min) / span) * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<div class="so-spark-card">
    <div class="so-spark-head"><span>${escapeHtml(label)}</span><b>${latestText}</b></div>
    <svg class="so-sparkline" viewBox="0 0 140 34" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(label)}">
      <polyline fill="none" stroke="${escapeHtml(color)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${points}" />
    </svg>
  </div>`;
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
  const politicsSnap = Politics.analyze(stateId);
  const regimeValue = politicsSnap
    ? escapeHtml(politicsSnap.regimeLabel)
    : escapeHtml(state.formName || state.form || "—");
  const regimeNote = politicsSnap
    ? `${escapeHtml(state.formName || state.form || "—")} · ${t("Legitimacy")} ${politicsSnap.legitimacy.total}/100`
    : `${t("Expansionism")}: ${rn(state.expansionism ?? 1, 2)}`;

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
          <div><b>${t("Regime & Legitimacy")}:</b> ${regimeValue}${politicsSnap ? ` (${politicsSnap.legitimacy.total}/100)` : ""}</div>
          ${
            politicsSnap
              ? `<div><b>${t("Head of State")}:</b> ${escapeHtml(politicsSnap.ruler.title)} ${escapeHtml(politicsSnap.ruler.name)} (${t("House")} ${escapeHtml(politicsSnap.ruler.dynasty)})</div>`
              : ""
          }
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
      ${renderKpiCard(t("Regime & Government"), regimeValue, regimeNote)}
      ${renderKpiCard(t("Development"), devText, d.eraName || t("No development data"))}
      ${renderKpiCard(t("Prosperity"), prosperityText, d.accounts ? `${t("GDP")}: ${formatPrice(d.accounts.product)}` : t("Run economy for details"))}
      ${renderKpiCard(t("Stability"), stabText, corrText)}
      ${renderKpiCard(t("Military"), si(d.military.totalTroops), `${d.military.regiments.length} ${t("regiments")}`)}
    </div>

    <div class="so-actions-bar">
      <button type="button" data-action="switchPoliticsTab">${t("Politics & Estates")}</button>
      <button type="button" data-action="openProvincesEditor">${t("Provinces Editor")}</button>
      <button type="button" data-action="openBudgetEditor">${t("Economic Policy & Budget")}</button>
      <button type="button" data-action="openDiplomacyEditor">${t("Diplomacy Editor")}</button>
      <button type="button" data-action="openMilitaryOverview">${t("Military Overview")}</button>
      <button type="button" data-action="openEconomyOverview">${t("Economy Overview")}</button>
      ${renderExportButtons()}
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
        <td data-sort-val="${escapeHtml(c.name)}"><span class="so-swatch" style="background: ${escapeHtml(c.color)}"></span><b>${escapeHtml(c.name)}</b> ${badges}</td>
        <td data-sort-val="${escapeHtml(c.type)}">${escapeHtml(c.type)}</td>
        <td class="right" data-sort-val="${c.population}">${si(c.population)}</td>
        <td data-sort-val="${c.share}"><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, c.share)}%; background: ${escapeHtml(c.color)}"></div></div><span>${rn(c.share, 1)}%</span></div></td>
        <td class="right" data-sort-val="${c.prevailedRegions}">${prevailedText}</td>
        <td class="right" data-sort-val="${c.cells}">${c.cells}</td>
      </tr>`;
    })
    .join("");

  const religionRows = d.religions
    .map(r => {
      const prevailedText = totalRegions ? `${r.prevailedRegions} / ${totalRegions}` : `${r.prevailedRegions}`;
      const typeForm = [r.type, r.form].filter(Boolean).join(" · ") || "—";
      const nameHtml = r.id
        ? `<button type="button" class="so-link-btn" data-action="inspectReligion" data-religion-id="${r.id}"><b>${escapeHtml(r.name)}</b></button>`
        : `<b>${escapeHtml(r.name)}</b>`;
      return `<tr ${rowFilterAttrs("demographics", `${r.name} ${r.type} ${r.form}`)}>
        <td data-sort-val="${escapeHtml(r.name)}"><span class="so-swatch" style="background: ${escapeHtml(r.color)}"></span>${nameHtml}</td>
        <td data-sort-val="${escapeHtml(typeForm)}">${escapeHtml(typeForm)}</td>
        <td class="right" data-sort-val="${r.population}">${si(r.population)}</td>
        <td data-sort-val="${r.share}"><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, r.share)}%; background: ${escapeHtml(r.color)}"></div></div><span>${rn(r.share, 1)}%</span></div></td>
        <td class="right" data-sort-val="${r.prevailedRegions}">${prevailedText}</td>
        <td class="right" data-sort-val="${r.cells}">${r.cells}</td>
      </tr>`;
    })
    .join("");

  LivingReligions.backfillDefaults(false);
  const relEff = getStateReligionEffects(d.state);
  const refRel = getReligionById(relEff.officialReligionId ?? relEff.majorityReligionId ?? d.majorityReligion?.id);
  const hasHead = Boolean(refRel?.living?.headOfFaith && refRel.living.doctrines.headOfFaith !== "none");
  const titheVal = d.state.economy?.titheSpent ?? 0;
  const heldSites = refRel?.living ? refRel.living.holySites.filter(hs => hs.stateId === d.stateId).length : 0;

  const coRelRivals = refRel
    ? (pack.states ?? []).filter(
        other =>
          other?.i &&
          !other.removed &&
          other.i !== d.stateId &&
          !isSecularState(other) &&
          getOfficialReligionId(other) === refRel.i
      )
    : [];
  const holyWarTargets = (pack.states ?? []).filter(other => {
    if (!other?.i || other.removed || other.i === d.stateId) return false;
    const chk = canDeclareHolyWar(d.stateId, other.i);
    return chk.holyWar || chk.reclaimHolySite;
  });

  const virtueBadges = relEff.matchingVirtues
    .map(id => `<span class="so-badge accent">+ ${escapeHtml(RULER_TRAIT_META[id]?.label() || id)}</span>`)
    .join(" ");
  const sinBadges = relEff.matchingSins
    .map(id => `<span class="so-badge warn">- ${escapeHtml(RULER_TRAIT_META[id]?.label() || id)}</span>`)
    .join(" ");

  const faithBadgeHtml = relEff.isSecular
    ? `<span class="so-badge accent">${t("Secular State (No Official Faith)")}</span>`
    : refRel
      ? `<button type="button" class="so-pill so-link-btn" data-action="inspectReligion" data-religion-id="${refRel.i}"><span class="so-swatch" style="background:${escapeHtml(refRel.color)}"></span><b>${escapeHtml(refRel.name)}</b></button>`
      : `<span class="so-muted">${t("No Official Faith")}</span>`;

  const statusTags = [
    relEff.blessed ? `<span class="so-badge accent">${t("Coronation Blessed")}</span>` : "",
    relEff.excommunicated ? `<span class="so-badge warn">${t("Excommunicated (-14 Legit)")}</span>` : "",
    relEff.isSecular ? `<span class="so-badge">${t("-80% Minority Unrest · 0 Tithes · Excomm Immune")}</span>` : ""
  ]
    .filter(Boolean)
    .join(" ");

  const refTheology = refRel?.living ? ensureReligionTheology(refRel) : null;
  const theologyMetaLine = refTheology
    ? `${escapeHtml(getTheologyOption("cosmology", refTheology.cosmology).shortLabel())} · ${escapeHtml(getTheologyOption("domain", refTheology.domain).label())} · ${escapeHtml(refTheology.lexicon.scripture)}`
    : "";
  const creedLine = refRel?.living ? composeReligionCreed(refRel) : "";

  const stateFaithPanel = /* html */ `<div class="so-panel" style="margin-bottom:0.8em">
    <div class="so-section-head" style="display:flex;justify-content:space-between;align-items:center;gap:0.5em;flex-wrap:wrap">
      <h4>${t("State Faith & Spiritual Desk")}</h4>
      <div>${statusTags}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0.45em;margin-bottom:0.4em">
      <div><span class="so-muted">${t("Official Faith")}:</span><div>${faithBadgeHtml}</div></div>
      <div><span class="so-muted">${t("Popular Majority")}:</span><div><b>${escapeHtml(d.majorityReligion?.name || t("None"))}</b>${refRel?.living ? ` (${refRel.living.fervor}% ${t("Fervor")})` : ""}</div></div>
      <div><span class="so-muted">${t("Holy Sites & Tithe")}:</span><div><b>${heldSites}</b> ${t("sites")} · ${t("Tithe")} <b>${rn(titheVal, 1)}</b></div></div>
      <div><span class="so-muted">${t("Ruler Resonance")}:</span><div>${virtueBadges}${sinBadges || (!virtueBadges ? `<span class="so-muted">${t("Neutral")}</span>` : "")}</div></div>
    </div>
    ${
      theologyMetaLine
        ? `<div style="font-size:0.82em;color:#5c5247;margin-bottom:0.45em">
            <div><b>${t("Theology")}:</b> ${theologyMetaLine}</div>
            ${creedLine ? `<div style="font-style:italic;margin-top:0.15em">${escapeHtml(creedLine)}</div>` : ""}
          </div>`
        : ""
    }
    <div style="display:flex;gap:0.45em;flex-wrap:wrap;align-items:center">
      ${refRel ? `<button type="button" class="so-mini-btn" data-action="inspectReligion" data-religion-id="${refRel.i}">${t("Inspect Faith & Doctrines")}</button>` : ""}
      <button type="button" class="so-mini-btn" data-action="requestCoronationBlessing" ${relEff.isSecular || !hasHead || relEff.blessed ? "disabled" : ""} data-tip="${relEff.isSecular ? t("Disabled for Secular States") : !hasHead ? t("Requires a Head of Faith") : t("Seek Coronation Blessing from the Spiritual Head")}">${t("Request Coronation Blessing")}</button>
      ${
        !relEff.isSecular && hasHead && coRelRivals.length
          ? `<span style="display:inline-flex;gap:0.25em;align-items:center">
              <select class="so-pol-cabinet-select" data-excomm-target aria-label="${t("Excommunication Target")}">
                ${coRelRivals
                  .slice(0, 20)
                  .map(o => `<option value="${o.i}">${escapeHtml(o.fullName || o.name)}</option>`)
                  .join("")}
              </select>
              <button type="button" class="so-mini-btn" data-action="petitionExcommunication">${t("Petition Excommunication")}</button>
            </span>`
          : ""
      }
      ${
        !relEff.isSecular && holyWarTargets.length
          ? `<span style="display:inline-flex;gap:0.25em;align-items:center">
              <select class="so-pol-cabinet-select" data-sacred-war-target aria-label="${t("Sacred War Target")}">
                ${holyWarTargets
                  .slice(0, 20)
                  .map(o => `<option value="${o.i}">${escapeHtml(o.fullName || o.name)}</option>`)
                  .join("")}
              </select>
              <button type="button" class="so-mini-btn" data-action="callSacredWar">${t("Call Sacred War")}</button>
            </span>`
          : ""
      }
    </div>
  </div>`;

  const cultureChart = renderDonutChart(
    t("Cultures Share"),
    d.cultures.map(c => ({
      label: c.name,
      color: c.color,
      value: c.population,
      share: c.share,
      detail: si(c.population)
    })),
    String(d.cultures.length),
    t("cultures")
  );
  const religionChart = renderDonutChart(
    t("Religions Share"),
    d.religions.map(r => ({
      label: r.name,
      color: r.color,
      value: r.population,
      share: r.share,
      detail: si(r.population)
    })),
    String(d.religions.length),
    t("religions")
  );
  const chartsHtml =
    cultureChart || religionChart ? `<div class="so-two-col">${cultureChart}${religionChart}</div>` : "";

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Total Population"), si(d.totalPop), `${t("Rural")}: ${rn(ruralShare, 1)}% · ${t("Urban")}: ${rn(urbanShare, 1)}%`)}
      ${renderKpiCard(t("Cultures Present"), String(d.cultures.length), d.majorityCulture ? `${t("Majority")}: ${d.majorityCulture.name}` : "")}
      ${renderKpiCard(t("Religions Present"), String(d.religions.length), d.majorityReligion ? `${t("Majority")}: ${d.majorityReligion.name}` : "")}
      ${renderKpiCard(t("Regions (Provinces)"), String(totalRegions), `${d.burgs.length} ${t("burgs")}`)}
    </div>

    ${chartsHtml}
    ${stateFaithPanel}
    ${d.accounts?.strata ? renderSocialStrataPanel(d.stateId, d.accounts.strata, d.avgDevelopment) : ""}

    ${renderSearchToolbar("demographics", t("Search cultures or religions..."), renderExportButtons())}

    <div class="so-section" data-filter-group="demographics" data-filter-id="demographics-cultures">
      <div class="so-section-head">
        <h4>${t("Cultures")}</h4>
        <span class="so-count" data-filter-count="demographics-cultures">${d.cultures.length} / ${d.cultures.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="demographics-cultures">
          <thead><tr>
            ${renderSortTh("demographics-cultures", 0, "text", t("Culture"))}
            ${renderSortTh("demographics-cultures", 1, "text", t("Type"))}
            ${renderSortTh("demographics-cultures", 2, "num", t("Population"), "right")}
            ${renderSortTh("demographics-cultures", 3, "num", t("Share"))}
            ${renderSortTh("demographics-cultures", 4, "num", t("Prevailed Regions"), "right", `data-tip="${t("Provinces where this culture holds the largest population")}"`)}
            ${renderSortTh("demographics-cultures", 5, "num", t("Cells"), "right")}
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
        <table class="so-table" data-sort-table="demographics-religions">
          <thead><tr>
            ${renderSortTh("demographics-religions", 0, "text", t("Religion"))}
            ${renderSortTh("demographics-religions", 1, "text", t("Type / Form"))}
            ${renderSortTh("demographics-religions", 2, "num", t("Population"), "right")}
            ${renderSortTh("demographics-religions", 3, "num", t("Share"))}
            ${renderSortTh("demographics-religions", 4, "num", t("Prevailed Regions"), "right", `data-tip="${t("Provinces where this religion holds the largest population")}"`)}
            ${renderSortTh("demographics-religions", 5, "num", t("Cells"), "right")}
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
  const subsidies = economy?.subsidies;
  const subsidyShare = getTotalSubsidyShare(subsidies);
  const budgetBalancePct = 100 - EXPENSES.reduce((sum, exp) => sum + (economy?.budget?.[exp] ?? 0), 0) - subsidyShare;
  const doctrineId = economy?.doctrine;
  const doctrineInfo = doctrineId && isEconomicDoctrine(doctrineId) ? ECONOMIC_DOCTRINES[doctrineId] : null;
  const doctrineEffects = doctrineInfo ? formatDoctrineEffects(doctrineInfo.id) : "";
  const unionInfo = TradeDiplomacy.getStateUnion(stateId);
  const unionMembersCount = unionInfo ? TradeDiplomacy.getUnionMembers(unionInfo.id).length : 0;
  const docLawSynergy = getLawDoctrineSynergy(
    doctrineId && isEconomicDoctrine(doctrineId) ? doctrineId : undefined,
    d.state.politics?.laws
  );
  const stateChokepoints = Chokepoints.ofState(stateId, 10);
  const infraSummary = Infrastructure.getStateSummary(stateId);
  const dep = accounts ? TradeDependency.ofState(stateId) : null;
  const subsidySplit = subsidyShare
    ? `${t("Rural")} ${subsidies?.rural ?? 0}% · ${t("Craft")} ${subsidies?.craft ?? 0}% · ${t("Trade")} ${subsidies?.trade ?? 0}%`
    : t("None");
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
        <td data-sort-val="${escapeHtml(g.name)}"><span class="so-good-label">${renderGoodIcon(g.goodId)}<b>${escapeHtml(g.name)}</b></span></td>
        <td class="right" data-sort-val="${g.totalUnits}">${unitsStr}</td>
        <td class="right" data-sort-val="${g.totalValue}">${formatPrice(g.totalValue)}</td>
        <td data-sort-val="${g.ruralValue + g.urbanValue}">${splitStr}</td>
        <td class="right positive" data-sort-val="${g.exportedValue}">${g.exportedValue > 0 ? formatPrice(g.exportedValue) : "—"}</td>
        <td class="right negative" data-sort-val="${g.importedValue}">${g.importedValue > 0 ? formatPrice(g.importedValue) : "—"}</td>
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
        <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color)}"></span>${
          p.partnerId > 0
            ? `<button type="button" class="so-link-btn" data-action="inspectState" data-id="${p.partnerId}">${escapeHtml(p.name)}</button>`
            : escapeHtml(p.name)
        }</td>
        <td class="right positive" data-sort-val="${p.exports}">${formatPrice(p.exports)}</td>
        <td class="right negative" data-sort-val="${p.imports}">${formatPrice(p.imports)}</td>
        <td class="right ${tone(p.balance)}" data-sort-val="${p.balance}">${p.balance >= 0 ? "+" : ""}${formatPrice(p.balance)}</td>
        <td data-sort-val="${p.volume}"><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${(p.volume / maxVolume) * 100}%; background: var(--header)"></div></div><span>${formatPrice(p.volume)}</span></div></td>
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
      const marginRaw = Markets.getMarginRate(m) * 100;
      const marginRate = rn(marginRaw, 1);
      return `<tr ${rowFilterAttrs("economic", `${mName} ${center?.name || ""} ${topGoods}`)}>
        <td data-sort-val="${escapeHtml(mName)}"><span class="so-swatch" style="background: ${escapeHtml(m.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openMarket" data-id="${m.i}">${escapeHtml(mName)}</button></td>
        <td data-sort-val="${escapeHtml(center?.name || "")}">${center?.name ? escapeHtml(center.name) : "—"}</td>
        <td class="right" data-sort-val="${marginRaw}">${marginRate}%</td>
        <td class="right" data-sort-val="${m.rural ? m.rural.earned : -1}">${m.rural ? formatPrice(m.rural.earned) : "—"}</td>
        <td class="right" data-sort-val="${m.liquidity ?? 0}">${formatPrice(m.liquidity || 0)}</td>
        <td class="right" data-sort-val="${stocked.length}">${stocked.length}</td>
        <td data-sort-val="${escapeHtml(topGoods)}">${escapeHtml(topGoods) || "—"}</td>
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
      ${renderKpiCard(
        t("Trade Dependency"),
        dep
          ? `<span class="${dep.tier === "dependent" ? "negative" : dep.tier === "autarkic" ? "positive" : ""}">${dep.index} / 100 (${escapeHtml(dep.tierLabel)})</span>`
          : "—",
        dep
          ? dep.topLeveragePartner
            ? t("Top leverage: {{name}} ({{score}})", {
                name: escapeHtml(dep.topLeveragePartner.name),
                score: dep.topLeveragePartner.leverageScore
              })
            : t("Self-sufficient")
          : EconomyTerms.noData()
      )}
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
    ${accounts?.strata ? renderSocialStrataPanel(stateId, accounts.strata, d.avgDevelopment) : ""}
    ${renderReserveDebtAndShocksPanel(d)}

    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Infrastructure Impact")}</h4>
        <span class="so-badge accent">${escapeHtml(infraSummary.rating)} · ${t("Provision")}: ${rn(infraSummary.provision * 100)}%</span>
      </div>
      <div class="so-policy-grid">
        <div>
          <div class="so-kv"><span>${t("Rural Output Boost")}</span><b>+${infraSummary.ruralBonusPct}%</b></div>
          <div class="so-kv"><span>${t("Craft Output Boost")}</span><b>+${infraSummary.craftBonusPct}%</b></div>
        </div>
        <div>
          <div class="so-kv"><span>${t("Road Carriage Cost")}</span><b>-${infraSummary.roadCostReductionPct}%</b></div>
          <div class="so-kv"><span>${t("Port Loading Cost")}</span><b>-${infraSummary.portEfficiencyPct}%</b></div>
        </div>
      </div>
      <div class="so-tags" style="margin-top: 0.45em">
        <span class="so-badge">${t("Paved road cells")}: ${infraSummary.roadCells}</span>
        <span class="so-badge">${t("Trail cells")}: ${infraSummary.trailCells}</span>
        <span class="so-badge">${t("Ports")}: ${infraSummary.portCount}</span>
        <span class="so-badge">${t("Civic plazas")}: ${infraSummary.plazaCount}</span>
      </div>
    </div>

    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("State Economic Policy & Budget")}</h4>
        <div>
          <button type="button" data-action="openTradeDiplomacy" data-tab="unions" class="icon-bank">${t("Trade Blocs")}</button>
          <button type="button" data-action="openBudgetEditor" class="icon-bank">${t("Edit Policy & Budget")}</button>
        </div>
      </div>
      ${
        doctrineInfo || unionInfo
          ? `<div class="so-tags" style="margin-bottom: 0.45em">${
              doctrineInfo
                ? `<span class="so-badge accent" data-tip="${escapeHtml(doctrineInfo.summary())}"><b>${t("Doctrine")}: ${escapeHtml(doctrineInfo.name())}</b></span>`
                : ""
            }${
              unionInfo
                ? `<span class="so-badge accent" data-tip="${t("Common external tariff: {{rate}}% · {{members}} members", { rate: rn(unionInfo.externalTariff * 100, 1), members: unionMembersCount })}"><b>${t("Customs Union")}: ${escapeHtml(unionInfo.name)}</b></span>`
                : ""
            }${doctrineEffects ? `<span class="so-muted" style="font-style: normal; font-size: 0.86em">${escapeHtml(doctrineEffects)}</span>` : ""}${docLawSynergy.bonuses.map(b => `<span class="so-pol-delta pos">${escapeHtml(b)}</span>`).join("")}${docLawSynergy.warnings.map(w => `<span class="so-pol-delta neg">${escapeHtml(w)}</span>`).join("")}</div>`
          : ""
      }
      <div class="so-policy-grid">
        <div>
          <div class="so-subheading">${t("Tax & Fee Rates")}</div>
          <div class="so-kv"><span>${t("Sales Tax")}</span><b>${rn((economy?.salesTax || 0) * 100, 1)}% (${formatPrice(budgetData.salesTax)})</b></div>
          <div class="so-kv"><span>${t("Land Tax")}</span><b>${rn((economy?.landTax || 0) * 100, 1)}% (${formatPrice(budgetData.landTax || 0)})</b></div>
          <div class="so-kv"><span>${t("Export Duty")}</span><b>${rn((economy?.exportDuty || 0) * 100, 1)}% (${formatPrice(budgetData.exportDuties || 0)})</b></div>
          <div class="so-kv"><span>${t("Transit Toll")}</span><b>${rn((economy?.transitToll || 0) * 100, 1)}% (${formatPrice(budgetData.transitTolls || 0)})</b></div>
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
          ${
            subsidyShare > 0 || (budgetData.subsidies || 0) > 0
              ? `<div class="so-kv" data-tip="${escapeHtml(subsidySplit)}"><span>${t("Sector Subsidies")} (${subsidyShare}%)</span><b class="negative">${formatPrice(-(budgetData.subsidies || 0))}</b></div>`
              : ""
          }
          ${
            (economy?.seigniorage || 0) > 0
              ? `<div class="so-kv"><span>${t("Seigniorage (Minting)")}</span><b class="positive">+${formatPrice(economy?.seigniorage || 0)}</b></div>`
              : ""
          }
          ${
            (economy?.welfareSpent || 0) > 0
              ? `<div class="so-kv"><span>${t("Statutory Poor Relief")}</span><b class="negative">${formatPrice(-(economy?.welfareSpent || 0))}</b></div>`
              : ""
          }
          ${
            (economy?.institutionSpent ?? Taxes.getInstitutionDailyUpkeep(d.state)) > 0
              ? `<div class="so-kv"><span>${t("Institution Upkeep")}</span><b class="negative">${formatPrice(-(economy?.institutionSpent ?? Taxes.getInstitutionDailyUpkeep(d.state)))}</b></div>`
              : ""
          }
          ${
            (economy?.armyPayroll ?? Taxes.getArmyDailyPayroll(d.state)) > 0
              ? `<div class="so-kv"><span>${t("Army Payroll")}</span><b class="negative">${formatPrice(-(economy?.armyPayroll ?? Taxes.getArmyDailyPayroll(d.state)))}</b></div>`
              : ""
          }
          ${
            (economy?.lastMigrationNet || 0) !== 0
              ? `<div class="so-kv"><span>${t("Net Cross-Border Migration")}</span><b class="${(economy?.lastMigrationNet || 0) > 0 ? "positive" : "negative"}">${(economy?.lastMigrationNet || 0) > 0 ? "+" : ""}${rn(economy?.lastMigrationNet || 0, 2)}%</b></div>`
              : ""
          }
          ${
            (economy?.lastUrbanizationNet || 0) !== 0
              ? `<div class="so-kv"><span>${t("Internal Urbanization")}</span><b class="${(economy?.lastUrbanizationNet || 0) > 0 ? "positive" : "negative"}">${(economy?.lastUrbanizationNet || 0) > 0 ? "+" : ""}${rn(economy?.lastUrbanizationNet || 0, 2)}%</b></div>`
              : ""
          }
          <div class="so-kv total"><span>${t("Day Balance")} (${budgetBalancePct}%)</span><b class="${tone(treasury)}">${formatPrice(treasury)}</b></div>
          <div class="so-kv"><span>${t("Est. Monthly Flow (×30d)")}</span><b class="${tone(treasury * DAYS_PER_MONTH)}">${formatPrice(rn(treasury * DAYS_PER_MONTH, 2))}</b></div>
        </div>
      </div>
      ${tariffsSummary.length ? `<div class="so-tags" style="margin-top:0.5em"><b>${t("Tariff Rules")}:</b> ${tariffsSummary.join("")}</div>` : ""}
    </div>

    ${renderSearchToolbar("economic", t("Filter goods, trade partners, or markets..."), renderExportButtons())}

    <div class="so-section" data-filter-group="economic" data-filter-id="economic-goods">
      <div class="so-section-head">
        <h4>${t("Goods Production & Trade")}</h4>
        <span class="so-count" data-filter-count="economic-goods">${d.stateGoods.length} / ${d.stateGoods.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="economic-goods">
          <thead><tr>
            ${renderSortTh("economic-goods", 0, "text", t("Good"))}
            ${renderSortTh("economic-goods", 1, "num", t("Units"), "right")}
            ${renderSortTh("economic-goods", 2, "num", t("Output Value"), "right")}
            ${renderSortTh("economic-goods", 3, "num", t("Rural vs Craft"))}
            ${renderSortTh("economic-goods", 4, "num", t("Exports"), "right")}
            ${renderSortTh("economic-goods", 5, "num", t("Imports"), "right")}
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
          <table class="so-table" data-sort-table="economic-partners">
            <thead><tr>
              ${renderSortTh("economic-partners", 0, "text", t("Partner"))}
              ${renderSortTh("economic-partners", 1, "num", t("Exports"), "right")}
              ${renderSortTh("economic-partners", 2, "num", t("Imports"), "right")}
              ${renderSortTh("economic-partners", 3, "num", t("Balance"), "right")}
              ${renderSortTh("economic-partners", 4, "num", t("Volume"))}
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
          <table class="so-table" data-sort-table="economic-markets">
            <thead><tr>
              ${renderSortTh("economic-markets", 0, "text", t("Market"))}
              ${renderSortTh("economic-markets", 1, "text", t("Center"))}
              ${renderSortTh("economic-markets", 2, "num", t("Margin"), "right")}
              ${renderSortTh("economic-markets", 3, "num", t("Rural Sales"), "right")}
              ${renderSortTh("economic-markets", 4, "num", t("Liquidity"), "right")}
              ${renderSortTh("economic-markets", 5, "num", t("Goods"), "right")}
              ${renderSortTh("economic-markets", 6, "text", t("Top Stock"))}
            </tr></thead>
            <tbody>${marketRows || `<tr><td colspan="7" class="so-muted">${t("No markets centered in this state")}</td></tr>`}</tbody>
          </table>
        </div>
        <div class="so-empty-filter" hidden>${t("No markets match the filter")}</div>
      </div>
    </div>
    ${
      dep && (dep.partners.length || dep.criticalImports.length)
        ? `<div class="so-section">
            <div class="so-section-head">
              <h4>${t("Trade Dependency & Economic Leverage")}</h4>
              <button type="button" data-action="openTradeDiplomacy" data-tab="dependency" class="icon-bank">${t("All Rankings")}</button>
            </div>
            <div class="so-tags" style="margin-bottom: 0.45em">
              <span class="so-badge">${t("Index")}: <b>${dep.index} / 100 (${escapeHtml(dep.tierLabel)})</b></span>
              <span class="so-badge">${t("Trade / GDP")}: ${rn(dep.openness * 100, 1)}%</span>
              <span class="so-badge">${t("Import Dep.")}: ${rn(dep.importDependence * 100, 1)}%</span>
              <span class="so-badge">${t("Export Dep.")}: ${rn(dep.exportDependence * 100, 1)}%</span>
              <span class="so-badge">${t("Partner Concentration")}: ${rn(dep.concentration * 100, 1)}%</span>
            </div>
            ${
              dep.partners.length
                ? `<div class="so-table-wrap">
                    <table class="so-table">
                      <thead><tr>
                        <th>${t("Partner")}</th>
                        <th class="right">${t("Trade Share")}</th>
                        <th class="right">${t("Exports / Imports")}</th>
                        <th>${t("Critical Goods")}</th>
                        <th class="right">${t("Leverage Score")}</th>
                      </tr></thead>
                      <tbody>${dep.partners
                        .slice(0, 8)
                        .map(
                          p => `<tr>
                            <td><button type="button" class="so-link-btn" data-action="inspectState" data-id="${p.partnerId}"><span class="so-color" style="background:${p.color}"></span><b>${escapeHtml(p.name)}</b></button></td>
                            <td class="right">${rn(p.tradeShare * 100, 1)}%</td>
                            <td class="right">${formatPrice(p.exports)} / ${formatPrice(p.imports)}</td>
                            <td>${p.criticalGoods.length ? escapeHtml(p.criticalGoods.join(", ")) : "—"}</td>
                            <td class="right"><span class="so-badge ${p.leverageScore >= 50 ? "accent" : ""}">${p.leverageScore}</span></td>
                          </tr>`
                        )
                        .join("")}</tbody>
                    </table>
                  </div>`
                : ""
            }
            ${
              dep.criticalImports.length
                ? `<div class="so-tags" style="margin-top: 0.45em">
                    ${dep.criticalImports
                      .slice(0, 8)
                      .map(
                        ci =>
                          `<span class="so-badge" data-tip="${t("Category")}: ${ci.category}">${escapeHtml(ci.name)}: ${rn(ci.importShare * 100)}% (${escapeHtml(ci.topSupplierName)})</span>`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>`
        : ""
    }
    ${
      stateChokepoints.length
        ? `<div class="so-section">
            <div class="so-section-head">
              <h4>${t("Controlled Chokepoints")}</h4>
              <button type="button" data-action="openTradeDiplomacy" data-tab="chokepoints" class="icon-bank">${t("All Chokepoints")}</button>
            </div>
            <div class="so-table-wrap">
              <table class="so-table" data-sort-table="economic-chokepoints">
                <thead><tr>
                  ${renderSortTh("economic-chokepoints", 0, "text", t("Chokepoint"))}
                  ${renderSortTh("economic-chokepoints", 1, "text", t("Type"))}
                  ${renderSortTh("economic-chokepoints", 2, "num", t("Daily Flow"), "right")}
                  ${renderSortTh("economic-chokepoints", 3, "num", t("World Share"), "right")}
                  ${renderSortTh("economic-chokepoints", 4, "num", t("Toll Revenue"), "right")}
                  <th></th>
                </tr></thead>
                <tbody>${stateChokepoints
                  .map(
                    cp => `<tr>
                      <td data-sort-val="${escapeHtml(cp.name)}"><button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${cp.x}" data-y="${cp.y}" data-scale="5"><b>${escapeHtml(cp.name)}</b></button></td>
                      <td data-sort-val="${escapeHtml(CHOKEPOINT_KIND_LABELS[cp.kind]())}"><span class="so-badge">${escapeHtml(CHOKEPOINT_KIND_LABELS[cp.kind]())}</span></td>
                      <td class="right" data-sort-val="${cp.tradeValue}">${formatPrice(cp.tradeValue)}</td>
                      <td class="right" data-sort-val="${cp.worldShare}">${cp.worldShare}%</td>
                      <td class="right" data-sort-val="${cp.transitTollRevenue}">${cp.transitTollRevenue > 0 ? formatPrice(cp.transitTollRevenue) : "—"}</td>
                      <td class="right"><button type="button" class="so-mini-btn" data-action="zoomPoint" data-x="${cp.x}" data-y="${cp.y}" data-scale="5" data-tip="${t("Locate on map")}">${t("Locate")}</button></td>
                    </tr>`
                  )
                  .join("")}</tbody>
              </table>
            </div>
          </div>`
        : ""
    }`;
}

function renderReserveDebtAndShocksPanel(d: StateDossier): string {
  const { state, stateId, accounts } = d;
  const econ = state.economy;
  const reserve = econ?.treasuryReserve ?? 0;
  const debt = econ?.debt ?? 0;
  const gdp = accounts?.product || 0;
  const annualGdp = Math.max(gdp * ANNUAL_GDP_DAYS, 10);
  const debtRatioPct = rn((debt / annualGdp) * 100, 1);
  const ratePct = rn(
    (econ?.interestRate ?? EconomySimulation.computeBorrowingRate(stateId, debt / annualGdp)) * 100,
    1
  );
  const inflPct = rn((econ?.inflation || 0) * 100, 1);
  const mintPct = Math.round((econ?.mintingRate || 0) * 100);
  const earned = econ?.interestEarned || 0;
  const lenderLabel =
    debt > 0
      ? econ?.lenderStateId
        ? pack.states?.[econ.lenderStateId]?.name || t("Foreign Hub")
        : t("Domestic Guilds")
      : t("Debt-free");
  const shocks = EconomicShocks.getForState(stateId);
  const history = econ?.history ?? [];

  const sparklinesHtml =
    history.length >= 2
      ? `<div class="so-spark-grid">
          ${renderSparkline(
            t("GDP"),
            history.map(h => h.gdp),
            "#4a7ac0",
            formatPrice(history[history.length - 1].gdp)
          )}
          ${renderSparkline(
            t("Treasury Reserve"),
            history.map(h => h.treasuryReserve),
            "#3d7a3d",
            formatPrice(history[history.length - 1].treasuryReserve)
          )}
          ${renderSparkline(
            t("Trade Balance"),
            history.map(h => h.tradeBalance),
            "#8a5ab5",
            formatPrice(history[history.length - 1].tradeBalance)
          )}
          ${renderSparkline(
            t("Inflation"),
            history.map(h => h.inflation * 100),
            "#c97b36",
            `${rn(history[history.length - 1].inflation * 100, 1)}%`
          )}
          ${renderSparkline(
            t("Prosperity"),
            history.map(h => h.prosperity),
            "#2d8a8a",
            `${rn(history[history.length - 1].prosperity, 1)}%`
          )}
        </div>`
      : "";

  const shocksHtml = shocks.length
    ? `<div class="so-tags" style="margin-top: 0.45em">
        <b>${t("Active Economic Shocks")}:</b>
        ${shocks
          .map(
            s =>
              `<span class="so-badge ${s.type === "bumperHarvest" || s.type === "tradeFair" ? "accent" : "warn"}" data-tip="${escapeHtml(SHOCK_CATALOG[s.type]?.summary() || "")}">${SHOCK_CATALOG[s.type]?.icon || ""} ${escapeHtml(s.label)} · ${s.remainingCycles}m</span>`
          )
          .join("")}
      </div>`
    : "";

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Treasury Reserves, Debt & Monetary Health")}</h4>
        <div class="so-export-group">
          ${econ?.fiscalCrisis ? `<span class="so-badge warn">${t("Fiscal Crisis / Default")}</span>` : ""}
          <button type="button" data-action="simulateMonth" data-tip="${t("Advance simulation by 1 month")}">${t("Simulate Month")}</button>
          <button type="button" data-action="simulateYear" data-tip="${t("Advance simulation by 1 year (4 cycles)")}">${t("Simulate Year")}</button>
          <button type="button" data-action="openEconomySimulation" class="icon-chart-bar">${t("Simulation & Shocks")}</button>
        </div>
      </div>
      <div class="so-policy-grid">
        <div>
          <div class="so-kv"><span>${t("Treasury Reserve")}</span><b class="positive">${formatPrice(reserve)}</b></div>
          <div class="so-kv"><span>${t("Sovereign Debt")} (${escapeHtml(lenderLabel)})</span><b class="${debt > 0 ? "negative" : ""}">${formatPrice(debt)} (${debtRatioPct}% GDP · ${ratePct}%)</b></div>
        </div>
        <div>
          <div class="so-kv"><span>${t("Minting / Inflation")}</span><b class="${inflPct >= 10 ? "negative" : ""}">${mintPct}% ${t("mint")} · ${inflPct}% ${t("inflation")}</b></div>
          <div class="so-kv"><span>${earned > 0 ? t("Banking Hub Interest") : t("Interest Paid (Cycle)")}</span><b>${formatPrice(earned > 0 ? earned : econ?.interestPaid || 0)}</b></div>
        </div>
      </div>
      ${sparklinesHtml}
      ${shocksHtml}
    </div>`;
}

function renderSocialStrataPanel(stateId: number, strata: StrataSummary, avgDevelopment?: number | null): string {
  const labels: Record<SocialStratumId, string> = {
    peasants: t("Rural Peasantry"),
    artisans: t("Urban Laborers & Artisans"),
    merchants: t("Merchants & Burghers"),
    elites: t("Elites & Nobility")
  };
  const headcounts = SOCIAL_STRATA_IDS.map(id => SocialStrata.getStratumHeadcount(id, strata.strata[id]));
  const totalPop = Math.max(
    1,
    headcounts.reduce((sum, count) => sum + count, 0)
  );
  const totalIncome = Math.max(
    1,
    SOCIAL_STRATA_IDS.reduce((sum, id) => sum + strata.strata[id].income, 0)
  );
  const activeMethods = new Map<string, number>();
  for (const burg of pack.burgs) {
    if (!burg.i || burg.removed || burg.state !== stateId || !burg.methods) continue;
    for (const [goodId, methodName] of Object.entries(burg.methods)) {
      const key = `${Goods.get(+goodId)?.name ?? goodId}: ${methodName}`;
      activeMethods.set(key, (activeMethods.get(key) ?? 0) + 1);
    }
  }
  const farmingTier =
    avgDevelopment == null || avgDevelopment <= 0
      ? null
      : avgDevelopment >= PRODUCTION_METHOD_TIERS.mechanized
        ? t("Mechanized Farming")
        : avgDevelopment >= PRODUCTION_METHOD_TIERS.ironTools
          ? t("Iron Tools Farming")
          : t("Subsistence Farming");
  const methodBadges = [
    ...(farmingTier ? [`<span class="so-badge accent">${escapeHtml(farmingTier)}</span>`] : []),
    ...[...activeMethods]
      .slice(0, 10)
      .map(([label, count]) => `<span class="so-badge">${escapeHtml(label)}${count > 1 ? ` ×${count}` : ""}</span>`)
  ];
  const affordabilityTone =
    strata.stapleAffordability >= 0.75 ? "positive" : strata.stapleAffordability < 0.45 ? "negative" : "";

  return /* html */ `
    <div class="so-panel">
      <div class="so-section-head">
        <h4>${t("Social Strata & Inequality")}</h4>
        <span class="so-badge accent">${t("Gini")}: ${rn(strata.gini, 2)} · ${t("Elite : Peasant")}: ${rn(strata.eliteToPeasantRatio, 1)}x</span>
      </div>
      <div class="so-policy-grid">
        <div>
          ${SOCIAL_STRATA_IDS.map((id, idx) => {
            const s = strata.strata[id];
            const pop = headcounts[idx];
            const popShare = rn((pop / totalPop) * 100, 1);
            const incShare = rn((s.income / totalIncome) * 100, 1);
            return `<div class="so-kv" data-tip="${t("Population: {{pop}} ({{popShare}}%), Daily wage: {{wage}}, Food burden: {{burden}}%", { pop: si(pop), popShare, wage: formatPrice(s.wage), burden: rn(s.foodBurden * 100) })}"><span>${labels[id]} <span class="so-muted">(${si(pop)})</span></span><b>${incShare}% (${formatPrice(s.income)})</b></div>`;
          }).join("")}
        </div>
        <div>
          <div class="so-kv"><span>${t("Income Inequality (Gini)")}</span><b>${rn(strata.gini, 2)}</b></div>
          <div class="so-kv"><span>${t("Elite : Peasant Wage")}</span><b>${rn(strata.eliteToPeasantRatio, 1)}x</b></div>
          <div class="so-kv"><span>${t("Staple Affordability")}</span><b class="${affordabilityTone}">${rn(strata.stapleAffordability * 100)}%</b></div>
          <div class="so-kv"><span>${t("Banking Liquidity")}</span><b>${formatPrice(strata.bankingLiquidity)}</b></div>
        </div>
      </div>
      ${methodBadges.length ? `<div class="so-tags" style="margin-top: 0.45em">${methodBadges.join("")}</div>` : ""}
    </div>`;
}

function renderRegionsTab(d: StateDossier): string {
  const subtabsHtml = REGIONS_SUBTABS.map(
    st =>
      `<button type="button" class="so-subtab ${activeRegionsSubtab === st.id ? "active" : ""}" data-subtab="${st.id}">${st.label()}</button>`
  ).join("");

  const exportButtons = renderExportButtons("exportRegionsCsv", "exportRegionsPdf");

  const placeholder =
    activeRegionsSubtab === "burgs"
      ? t("Filter burgs by name, province, industry, or market...")
      : activeRegionsSubtab === "macroRegions"
        ? t("Filter Macro-Regions by name, governor, directive, or province...")
        : t("Filter provinces by name, capital, goods, or partners...");

  const content =
    activeRegionsSubtab === "burgs"
      ? renderBurgsSubtab(d)
      : activeRegionsSubtab === "macroRegions"
        ? renderMacroRegionsSubtab(d)
        : activeRegionsSubtab === "autonomy"
          ? renderAutonomySubtab(d)
          : renderProvincesSubtab(d, activeRegionsSubtab);

  return /* html */ `
    <div class="so-subtabs-bar">
      <div class="so-subtabs">${subtabsHtml}</div>
      ${exportButtons}
    </div>
    ${renderSearchToolbar("regions", placeholder)}
    ${content}`;
}

function renderAutonomySubtab(d: StateDossier): string {
  Autonomy.backfillState(d.state);
  const summary = Autonomy.getStateSummary(d.state);
  const tableId = "regions-provinces-autonomy";

  const rowsHtml = d.provinces
    .map(p => {
      const mods = Autonomy.getProvinceModifiers(p, d.state);
      const isCap = mods.status === "crown_core";
      const statusOpts = PROVINCE_STATUS_IDS.filter(sid => isCap || sid !== "crown_core")
        .map(
          sid =>
            `<option value="${sid}"${sid === mods.status ? " selected" : ""}>${escapeHtml(PROVINCE_STATUS_CATALOG[sid].label())}</option>`
        )
        .join("");

      const charterBtns = PROVINCE_CHARTER_IDS.map(cid => {
        const cDef = PROVINCE_CHARTER_CATALOG[cid];
        const active = mods.charters.includes(cid);
        return `<button type="button" class="so-auto-charter-btn${active ? " active" : ""}" data-action="toggleProvinceCharter" data-id="${p.i}" data-charter="${cid}" data-tip="${escapeHtml(cDef.description())}">${escapeHtml(cDef.shortLabel())}</button>`;
      }).join("");

      const statusDef = getProvinceStatusDef(mods.status);
      const hay = `${p.name} ${statusDef.label()} ${mods.charters.join(" ")}`.toLowerCase();
      return `<tr ${rowFilterAttrs("regions", hay)}>
        <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
        <td data-sort-val="${escapeHtml(mods.status)}">
          ${
            isCap
              ? `<span class="so-badge accent" data-tip="${escapeHtml(statusDef.description())}">${escapeHtml(statusDef.label())}</span>`
              : `<select class="so-pol-cabinet-select" data-prov-status data-prov-id="${p.i}" data-tip="${escapeHtml(statusDef.description())}">${statusOpts}</select>`
          }
        </td>
        <td data-sort-val="${mods.autonomy}">
          <div class="so-auto-bar-wrap">
            <div class="so-bar"><div class="so-bar-fill" style="width:${mods.autonomy}%; background:${escapeHtml(statusDef.color)}"></div></div>
            <span><b>${mods.autonomy}%</b> <span class="so-muted">→${mods.targetAutonomy}%</span></span>
            <span class="so-auto-ctrl">
              <button type="button" class="so-mini-btn" data-action="adjustProvinceAutonomy" data-id="${p.i}" data-delta="-20" data-tip="${t("Centralize authority (-20% autonomy, +12 separatism, +2 turmoil)")}"${mods.autonomy <= mods.floor ? " disabled" : ""}>-20%</button>
              <button type="button" class="so-mini-btn" data-action="adjustProvinceAutonomy" data-id="${p.i}" data-delta="20" data-tip="${t("Grant autonomy (+20% autonomy, -15 separatism)")}"${mods.autonomy >= mods.cap ? " disabled" : ""}>+20%</button>
            </span>
          </div>
        </td>
        <td data-sort-val="${mods.charters.length}"><div class="so-auto-charters">${charterBtns}</div></td>
        <td class="right" data-sort-val="${mods.taxRetentionMult}">${rn(mods.taxRetentionMult * 100)}%</td>
        <td class="right" data-sort-val="${mods.unrestMod}">${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}</td>
        <td class="right" data-sort-val="${mods.defenseMod}">${rn(mods.defenseMod * 100)}%</td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="so-cards" style="margin-bottom:0.75em">
      ${renderKpiCard(t("Avg Local Autonomy"), `${rn(summary.avgAutonomy, 1)}%`, `${summary.totalProvinces} ${t("provinces")}`)}
      ${renderKpiCard(t("Central Tax Retention"), `${rn(summary.taxRetentionMult * 100)}%`, t("Effective provincial share"))}
      ${renderKpiCard(t("Admin Sprawl Weight"), `${rn(summary.avgSprawlWeight, 2)}x`, t("Average province admin burden"))}
      ${renderKpiCard(t("Active Charters"), `${summary.charterCount}`, t("Up to 2 charters per province"))}
    </div>
    <div class="so-section" data-filter-group="regions" data-filter-id="regions-provinces">
      <div class="so-section-head">
        <h4>${t("Provincial Status, Autonomy & Special Charters")}</h4>
        <span class="so-count" data-filter-count="regions-provinces">${d.provinces.length} / ${d.provinces.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="${tableId}">
          <thead><tr>
            ${renderSortTh(tableId, 0, "text", t("Province"))}
            ${renderSortTh(tableId, 1, "text", t("Status"))}
            ${renderSortTh(tableId, 2, "num", t("Autonomy & Control"))}
            ${renderSortTh(tableId, 3, "num", t("Provincial Charters (Max 2)"))}
            ${renderSortTh(tableId, 4, "num", t("Tax"), "right")}
            ${renderSortTh(tableId, 5, "num", t("Unrest"), "right")}
            ${renderSortTh(tableId, 6, "num", t("Defense"), "right")}
          </tr></thead>
          <tbody>${rowsHtml || `<tr><td colspan="7" class="so-muted">${t("This state has no provinces")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No provinces match the filter")}</div>
    </div>`;
}

function renderMacroRegionsSubtab(d: StateDossier): string {
  if (!d.state.politics) Politics.backfillDefaults();
  Regions.backfillState(d.state);
  const regions = d.state.politics?.macroRegions ?? [];
  const summary = Regions.getStateSummary(d.state);
  const structure = (d.state.politics?.constitution?.structure ?? "unitary") as StateStructureType;
  const structDef = STRUCTURE_CENTRALIZATION_MODS[structure];
  const capProvId = Autonomy.getCapitalProvinceId(d.state);
  const tierOpts = SUBJECT_TIER_IDS.map(
    tid =>
      `<option value="${tid}"${tid === "vassal" ? " selected" : ""}>${escapeHtml(SUBJECT_TIERS[tid].label)}</option>`
  ).join("");

  const cardsHtml = regions
    .map(r => {
      const seat = pack.provinces?.[r.seatProvinceId];
      const mods = Regions.getProvinceModifiers(seat, d.state);
      const gov = r.governor;
      const traitDef = GOVERNOR_TRAIT_CATALOG[gov.trait];
      const dirOpts = REGION_DIRECTIVE_IDS.map(
        did =>
          `<option value="${did}"${did === r.directive ? " selected" : ""}>${escapeHtml(REGION_DIRECTIVE_CATALOG[did].label())}</option>`
      ).join("");
      const estateOpts = ESTATE_IDS.map(
        eid =>
          `<option value="${eid}"${eid === gov.estate ? " selected" : ""}>${escapeHtml(ESTATE_CATALOG[eid].shortLabel())}</option>`
      ).join("");

      const provChips = r.provinceIds
        .map(pid => {
          const p = pack.provinces?.[pid];
          if (!p || p.removed) return "";
          const isCap = pid === capProvId;
          const moveSelect =
            !isCap && regions.length > 1
              ? `<select class="so-pol-cabinet-select" data-assign-region-prov data-prov-id="${pid}" aria-label="${t("Move Province")}">${regions
                  .map(
                    optR =>
                      `<option value="${optR.id}"${optR.id === r.id ? " selected" : ""}>${escapeHtml(optR.name)}</option>`
                  )
                  .join("")}</select>`
              : "";
          const splitBtn =
            !isCap && r.provinceIds.length >= 2
              ? `<button type="button" class="so-mini-btn" data-action="createRegion" data-id="${pid}" data-tip="${t("Split this province into a new Macro-Region")}">${t("Split")}</button>`
              : "";
          return `<span class="so-mr-prov-chip">
            <span class="so-swatch" style="background:${escapeHtml(p.color || "#ccc")}"></span>
            <span>${escapeHtml(p.name)}</span>
            ${isCap ? `<span class="so-badge accent">${t("Capital")}</span>` : ""}
            ${moveSelect}
            ${splitBtn}
          </span>`;
        })
        .join("");

      const devActions = !r.isCapitalRegion
        ? `<div class="so-export-group">
            <button type="button" class="so-mini-btn" data-action="dissolveRegion" data-region="${escapeHtml(r.id)}" data-tip="${t("Merge provinces back into neighboring Macro-Regions")}">${t("Dissolve")}</button>
            <select class="so-pol-cabinet-select" data-devolve-tier data-region-id="${escapeHtml(r.id)}" aria-label="${t("Devolve Tier")}">${tierOpts}</select>
            <button type="button" class="so-mini-btn" data-action="devolveRegion" data-region="${escapeHtml(r.id)}" data-tip="${t("Devolve this Macro-Region into a sovereign v0.4 Subject realm ruled by its governor")}">${t("Devolve")}</button>
          </div>`
        : `<span class="so-muted">${t("Crown Heartland cannot be devolved")}</span>`;

      const hay =
        `${r.name} ${gov.name} ${gov.title} ${REGION_DIRECTIVE_CATALOG[r.directive].label()} ${r.provinceIds.map(pid => pack.provinces?.[pid]?.name || "").join(" ")}`.toLowerCase();
      return `<div class="so-panel so-mr-card" ${rowFilterAttrs("regions", hay)}>
        <div class="so-section-head">
          <span>
            <span class="so-swatch" style="background:${escapeHtml(r.color)}"></span>
            <b>${escapeHtml(r.name)}</b>
            ${r.isCapitalRegion ? `<span class="so-badge accent">${t("Crown Region")}</span>` : `<span class="so-badge">${r.provinceIds.length} ${t("prov.")}</span>`}
          </span>
          <select class="so-pol-cabinet-select" data-region-directive data-region-id="${escapeHtml(r.id)}" aria-label="${t("Regional Directive")}">${dirOpts}</select>
        </div>
        <div class="so-kv">
          <span><b>${escapeHtml(gov.title)} ${escapeHtml(gov.name)}</b> · ${t("Lv.")}${gov.skill} · <span data-tip="${escapeHtml(traitDef?.description() || "")}">${escapeHtml(traitDef?.label() || gov.trait)}</span></span>
          <span class="so-badge ${mods.disloyal ? "warn" : "accent"}">${t("Loyalty")}: ${gov.loyalty}%</span>
        </div>
        <div class="so-kv">
          <span>${t("Sprawl")} <b>-${rn(mods.sprawlDiscount * 100)}%</b> · ${t("Tax")} <b>${mods.taxMod >= 0 ? "+" : ""}${rn(mods.taxMod * 100)}%</b> · ${t("Unrest")} <b>${mods.unrestMod >= 0 ? "+" : ""}${mods.unrestMod}</b></span>
          <span class="so-export-group">
            <select class="so-pol-cabinet-select" data-gov-estate data-region-id="${escapeHtml(r.id)}" aria-label="${t("Governor Estate")}">${estateOpts}</select>
            <button type="button" class="so-mini-btn" data-action="appointGovernor" data-region="${escapeHtml(r.id)}" data-tip="${t("Appoint a new regional governor (+3 turmoil if replacing a loyal governor)")}">${t("Appoint")}</button>
          </span>
        </div>
        <div class="so-mr-provs">${provChips}</div>
        <div class="so-kv">${devActions}</div>
      </div>`;
    })
    .join("");

  return /* html */ `
    <div class="so-cards" style="margin-bottom:0.75em">
      ${renderKpiCard(t("Macro-Regions"), `${summary.regionCount}`, `${summary.governedProvinces} ${t("governed provinces")}`)}
      ${renderKpiCard(t("Avg Governor Loyalty"), `${summary.avgLoyalty}%`, `${summary.disloyalCount} ${t("disloyal (< 35%)")}`)}
      ${renderKpiCard(t("Admin Sprawl Saved"), `${rn(summary.sprawlSaved * 100, 1)}%`, t("Provincial governance relief"))}
      ${renderKpiCard(t("Governance Structure"), structDef.label(), `${structDef.autonomyTargetShift >= 0 ? "+" : ""}${structDef.autonomyTargetShift}% ${t("autonomy target")}`)}
    </div>
    <div class="so-section" data-filter-group="regions" data-filter-id="regions-macro">
      <div class="so-section-head">
        <h4>${t("Contiguous Macro-Regions, Governors & Devolution")}</h4>
        <span class="so-count" data-filter-count="regions-macro">${regions.length} / ${regions.length}</span>
      </div>
      <div class="so-mr-grid">${cardsHtml || `<span class="so-muted">${t("No Macro-Regions defined")}</span>`}</div>
      <div class="so-empty-filter" hidden>${t("No Macro-Regions match the filter")}</div>
    </div>`;
}

function renderProvincesSubtab(
  d: StateDossier,
  mode: Exclude<RegionsSubtab, "burgs" | "macroRegions" | "autonomy">
): string {
  const unit = getAreaUnit();
  const tableId = `regions-provinces-${mode}`;
  let headerCols = "";
  const rowsHtml = d.provinces
    .map(p => {
      const cap = p.burg ? pack.burgs?.[p.burg] : undefined;
      const capName = cap && !cap.removed ? cap.name || "" : "";
      const metrics = getProvinceMetrics(d, p);
      const pop = metrics.population;
      const area = rn(metrics.area);
      const burgsCount = metrics.burgsCount;
      const acc = Accounts.ofProvince(p.i);
      const stab = Stability.getProvince(p.i);
      const corr = stab ? Corruption.ofProvince(d.state, stab.province, d.state.economy.collected) : null;

      if (mode === "general") {
        const mods = Autonomy.getProvinceModifiers(p, d.state);
        const stDef = getProvinceStatusDef(mods.status);
        const searchTerms = `${p.name} ${p.formName || ""} ${stDef.label()} ${capName} ${Tags.format(p.tags)}`;
        return `<tr ${rowFilterAttrs("regions", searchTerms)}>
          <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td data-sort-val="${escapeHtml(p.formName || "")}">${escapeHtml(p.formName || "—")}</td>
          <td data-sort-val="${mods.autonomy}"><span class="so-badge">${escapeHtml(stDef.shortLabel())} · ${mods.autonomy}%</span></td>
          <td data-sort-val="${escapeHtml(capName)}">${capName ? escapeHtml(capName) : "—"}</td>
          <td class="right" data-sort-val="${burgsCount}">${burgsCount}</td>
          <td class="right" data-sort-val="${area}">${si(area)} ${unit}</td>
          <td class="right" data-sort-val="${pop}">${si(pop)}</td>
          <td class="right" data-sort-val="${acc?.prosperity ?? -1}">${acc?.prosperity != null ? `${rn(acc.prosperity * 100)}%` : "—"}</td>
          <td class="right" data-sort-val="${stab ? stab.stability : -1}">${stab ? `${rn(stab.stability * 100)}%` : "—"}</td>
        </tr>`;
      }

      if (mode === "economy") {
        const taxes = acc ? acc.taxes.salesTax + acc.taxes.tariffs + acc.taxes.pollTax + acc.taxes.marketFees : null;
        return `<tr ${rowFilterAttrs("regions", `${p.name} ${capName}`)}>
          <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td class="right" data-sort-val="${pop}">${si(pop)}</td>
          <td class="right" data-sort-val="${acc?.prosperity ?? -1}">${acc?.prosperity != null ? `${rn(acc.prosperity * 100)}%` : "—"}</td>
          <td class="right" data-sort-val="${corr ?? -1}">${corr !== null ? `${rn(corr)}%` : "—"}</td>
          <td class="right" data-sort-val="${stab ? stab.stability : -1}">${stab ? `${rn(stab.stability * 100)}%` : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.product : -1}">${acc ? formatPrice(acc.product) : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.wealth : -1}">${acc ? formatPrice(acc.wealth) : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.rural : -1}">${acc ? formatPrice(acc.rural) : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.manufacturing : -1}">${acc ? formatPrice(acc.manufacturing) : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.trade : -1}">${acc ? formatPrice(acc.trade) : "—"}</td>
          <td class="right" data-sort-val="${taxes ?? -1}">${taxes !== null ? formatPrice(taxes) : "—"}</td>
          <td class="right" data-sort-val="${acc ? acc.spent : -1}">${acc ? formatPrice(acc.spent) : "—"}</td>
        </tr>`;
      }

      if (mode === "goods") {
        const summary = collectProvinceGoodSummary(p, d.provinceCellGoods);
        const ruralItems = summary.items.filter(i => i.ruralUnits > 0 || i.ruralValue > 0).slice(0, 3);
        const craftItems = summary.items.filter(i => i.urbanUnits > 0 || i.urbanValue > 0).slice(0, 3);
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
        const ruralHtml = renderGoodChips(ruralItems, "rural");
        const craftHtml = renderGoodChips(craftItems, "urban");
        const depositsText =
          summary.items
            .filter(i => i.depositCells > 0)
            .slice(0, 3)
            .map(i => `${i.name} (${i.depositCells})`)
            .join(", ") || "—";
        const allNames = summary.items.map(i => i.name).join(" ");
        const tier = Math.min(MAX_INDUSTRIAL_TIER, Math.max(0, p.industrialTier || 0));
        const expandCost = getProvinceExpandCost(d.state, p);
        return `<tr ${rowFilterAttrs("regions", `${p.name} ${allNames}`)}>
          <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
          <td class="right" data-sort-val="${burgsCount}">${burgsCount}</td>
          <td class="right" data-sort-val="${summary.items.length}">${summary.items.length}</td>
          <td class="right" data-sort-val="${summary.totalUnits}">${summary.totalUnits > 0 ? rn(summary.totalUnits, 1) : "—"}</td>
          <td class="right" data-sort-val="${summary.totalValue}">${summary.totalValue > 0 ? formatPrice(summary.totalValue) : "—"}</td>
          <td data-sort-val="${escapeHtml(ruralItems.map(i => i.name).join(", "))}">${ruralHtml}</td>
          <td data-sort-val="${escapeHtml(craftItems.map(i => i.name).join(", "))}">${craftHtml}</td>
          <td data-sort-val="${escapeHtml(depositsText === "—" ? "" : depositsText)}">${escapeHtml(depositsText)}</td>
          <td class="right" data-sort-val="${tier}">
            ${tier > 0 ? `<span class="so-badge accent">Lv.${tier}</span> ` : ""}
            <button type="button" class="so-mini-btn" data-action="prospectProvince" data-id="${p.i}" data-tip="${t("Prospect an empty province cell for a new resource deposit (50 treasury during simulation)")}">${t("Prospect")}</button>
            <button type="button" class="so-mini-btn" data-action="expandProvinceIndustry" data-id="${p.i}"${tier >= MAX_INDUSTRIAL_TIER ? " disabled" : ""} data-tip="${tier >= MAX_INDUSTRIAL_TIER ? t("Maximum provincial industrial tier reached") : t("Expand provincial guilds and extraction by +15% ({{cost}} treasury during simulation)", { cost: expandCost })}">${tier >= MAX_INDUSTRIAL_TIER ? t("Max") : t("Expand")}</button>
          </td>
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
        <td data-sort-val="${escapeHtml(p.name)}"><span class="so-swatch" style="background: ${escapeHtml(p.color || "#ccc")}"></span><button type="button" class="so-link-btn" data-action="openProvinceEconomy" data-id="${p.i}">${escapeHtml(p.name)}</button></td>
        <td class="right positive" data-sort-val="${pTrade ? pTrade.exports : -1}">${pTrade ? formatPrice(pTrade.exports) : "—"}</td>
        <td class="right negative" data-sort-val="${pTrade ? pTrade.imports : -1}">${pTrade ? formatPrice(pTrade.imports) : "—"}</td>
        <td class="right ${pTrade ? tone(balance) : ""}" data-sort-val="${pTrade ? balance : -Infinity}">${pTrade ? `${balance >= 0 ? "+" : ""}${formatPrice(balance)}` : "—"}</td>
        <td class="right" data-sort-val="${acc ? acc.trade : -1}">${acc ? formatPrice(acc.trade) : "—"}</td>
        <td data-sort-val="${escapeHtml(partners)}">${escapeHtml(partners) || "—"}</td>
        <td data-sort-val="${escapeHtml(topGoods)}">${escapeHtml(topGoods) || "—"}</td>
      </tr>`;
    })
    .join("");

  if (mode === "general") {
    headerCols = `${renderSortTh(tableId, 0, "text", t("Province"))}${renderSortTh(tableId, 1, "text", t("Form"))}${renderSortTh(tableId, 2, "num", t("Status & Autonomy"))}${renderSortTh(tableId, 3, "text", t("Capital"))}${renderSortTh(tableId, 4, "num", t("Burgs"), "right")}${renderSortTh(tableId, 5, "num", t("Area"), "right")}${renderSortTh(tableId, 6, "num", t("Population"), "right")}${renderSortTh(tableId, 7, "num", t("Prosperity"), "right")}${renderSortTh(tableId, 8, "num", t("Stability"), "right")}`;
  } else if (mode === "economy") {
    headerCols = `${renderSortTh(tableId, 0, "text", t("Province"))}${renderSortTh(tableId, 1, "num", t("Population"), "right")}${renderSortTh(tableId, 2, "num", t("Prosperity"), "right")}${renderSortTh(tableId, 3, "num", t("Corruption"), "right")}${renderSortTh(tableId, 4, "num", t("Stability"), "right")}${renderSortTh(tableId, 5, "num", t("GDP"), "right")}${renderSortTh(tableId, 6, "num", t("Wealth"), "right")}${renderSortTh(tableId, 7, "num", t("Rural"), "right")}${renderSortTh(tableId, 8, "num", t("Craft"), "right")}${renderSortTh(tableId, 9, "num", t("Margin"), "right")}${renderSortTh(tableId, 10, "num", t("Taxes"), "right")}${renderSortTh(tableId, 11, "num", t("Orders"), "right")}`;
  } else if (mode === "goods") {
    headerCols = `${renderSortTh(tableId, 0, "text", t("Province"))}${renderSortTh(tableId, 1, "num", t("Burgs"), "right")}${renderSortTh(tableId, 2, "num", t("Goods"), "right")}${renderSortTh(tableId, 3, "num", t("Units"), "right")}${renderSortTh(tableId, 4, "num", t("Output"), "right")}${renderSortTh(tableId, 5, "text", t("Rural Goods"))}${renderSortTh(tableId, 6, "text", t("Crafted Goods"))}${renderSortTh(tableId, 7, "text", t("Deposits"))}${renderSortTh(tableId, 8, "num", t("Investment"), "right")}`;
  } else {
    headerCols = `${renderSortTh(tableId, 0, "text", t("Province"))}${renderSortTh(tableId, 1, "num", t("Exports"), "right")}${renderSortTh(tableId, 2, "num", t("Imports"), "right")}${renderSortTh(tableId, 3, "num", t("Balance"), "right")}${renderSortTh(tableId, 4, "num", t("Margin"), "right")}${renderSortTh(tableId, 5, "text", t("Top Partners"))}${renderSortTh(tableId, 6, "text", t("Traded Goods"))}`;
  }

  return `<div class="so-section" data-filter-group="regions" data-filter-id="regions-provinces">
    <div class="so-section-head">
      <h4>${t("Provinces")} (${REGIONS_SUBTABS.find(s => s.id === mode)?.label() ?? ""})</h4>
      <span class="so-count" data-filter-count="regions-provinces">${d.provinces.length} / ${d.provinces.length}</span>
    </div>
    <div class="so-table-wrap">
      <table class="so-table" data-sort-table="${tableId}">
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
        <td data-sort-val="${escapeHtml(b.name)}">
          <div class="so-burg-cell">
            <button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${b.x}" data-y="${b.y}" data-scale="8"><b>${escapeHtml(b.name)}</b></button>
            <button type="button" class="so-mini-btn icon-pencil" data-action="openBurgEditor" data-id="${b.id}" data-tip="${t("Edit Burg")}"></button>
            <button type="button" class="so-mini-btn icon-chart-bar" data-action="openBurgEconomy" data-id="${b.id}" data-tip="${t("Burg Economy")}"></button>
          </div>
          ${featureBadges ? `<div class="so-burg-badges">${featureBadges}</div>` : ""}
        </td>
        <td data-sort-val="${escapeHtml(b.provinceName || "")}">${escapeHtml(b.provinceName || "—")}</td>
        <td data-sort-val="${escapeHtml(b.group || "")}">${escapeHtml(b.group || "—")}</td>
        <td class="right" data-sort-val="${b.population}">${si(b.population)}</td>
        <td data-sort-val="${escapeHtml(b.marketName || "")}">${b.marketId ? `<button type="button" class="so-link-btn" data-action="openMarket" data-id="${b.marketId}">${escapeHtml(b.marketName)}</button>` : "—"}</td>
        <td data-sort-val="${escapeHtml(industryNames)}">${industryHtml}</td>
        <td class="right" data-sort-val="${b.product}">${b.product > 0 ? formatPrice(b.product) : "—"}</td>
        <td class="right" data-sort-val="${b.workingCapital}">${b.workingCapital > 0 ? formatPrice(b.workingCapital) : "—"}</td>
        <td class="right positive" data-sort-val="${b.tradeSales}">${b.tradeSales > 0 ? formatPrice(b.tradeSales) : "—"}</td>
        <td class="right negative" data-sort-val="${b.tradePurchases}">${b.tradePurchases > 0 ? formatPrice(b.tradePurchases) : "—"}</td>
        <td class="right" data-sort-val="${b.prosperity ?? -1}">${b.prosperity !== null ? `${rn(b.prosperity * 100)}%` : "—"}</td>
      </tr>`;
    })
    .join("");

  return `<div class="so-section" data-filter-group="regions" data-filter-id="regions-burgs">
    <div class="so-section-head">
      <h4>${t("Burgs & Settlements")}</h4>
      <span class="so-count" data-filter-count="regions-burgs">${d.burgs.length} / ${d.burgs.length}</span>
    </div>
    <div class="so-table-wrap">
      <table class="so-table" data-sort-table="regions-burgs">
        <thead><tr>
          ${renderSortTh("regions-burgs", 0, "text", t("Burg"))}
          ${renderSortTh("regions-burgs", 1, "text", t("Province"))}
          ${renderSortTh("regions-burgs", 2, "text", t("Tier / Type"))}
          ${renderSortTh("regions-burgs", 3, "num", t("Population"), "right")}
          ${renderSortTh("regions-burgs", 4, "text", t("Market"))}
          ${renderSortTh("regions-burgs", 5, "text", t("Industry & Goods"))}
          ${renderSortTh("regions-burgs", 6, "num", t("Product"), "right")}
          ${renderSortTh("regions-burgs", 7, "num", t("Capital"), "right")}
          ${renderSortTh("regions-burgs", 8, "num", t("Sales"), "right")}
          ${renderSortTh("regions-burgs", 9, "num", t("Purchases"), "right")}
          ${renderSortTh("regions-burgs", 10, "num", t("Prosperity"), "right")}
        </tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="11" class="so-muted">${t("This state has no burgs")}</td></tr>`}</tbody>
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
        <td data-sort-val="${escapeHtml(b.name)}"><span class="so-swatch" style="background: ${escapeHtml(b.color)}"></span><b>${escapeHtml(b.name)}</b></td>
        <td class="right" data-sort-val="${b.cells}">${b.cells}</td>
        <td class="right" data-sort-val="${b.area}">${si(b.area)} ${areaUnit}</td>
        <td data-sort-val="${b.share}"><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, b.share)}%; background: ${escapeHtml(b.color)}"></div></div><span>${rn(b.share, 1)}%</span></div></td>
        <td class="right" data-sort-val="${b.habitability}">${b.habitability}%</td>
      </tr>`
    )
    .join("");

  const riverRows = geography.rivers
    .map(
      r => `<tr ${rowFilterAttrs("geographical", `${r.name} ${r.type}`)}>
        <td data-sort-val="${escapeHtml(r.name)}"><button type="button" class="so-link-btn" data-action="openRiver" data-id="${r.id}"><b>${escapeHtml(r.name)}</b></button></td>
        <td data-sort-val="${escapeHtml(r.type || "")}">${escapeHtml(r.type || "—")}</td>
        <td class="right" data-sort-val="${r.length}">${getDistance(r.length)}</td>
        <td class="right" data-sort-val="${r.discharge}">${rn(r.discharge)} m³/s</td>
        <td class="right" data-sort-val="${r.width}">${rn(r.width, 2)}</td>
        <td class="right" data-sort-val="${r.cellsInState}">${r.cellsInState}</td>
      </tr>`
    )
    .join("");

  const biomeChart = renderDonutChart(
    t("Biome Coverage"),
    geography.biomes.map(b => ({
      label: b.name,
      color: b.color,
      value: b.area,
      share: b.share,
      detail: `${si(b.area)} ${areaUnit}`
    })),
    String(geography.biomes.length),
    t("biomes")
  );
  const lowlandShare = Math.max(0, 100 - geography.highlandShare - geography.mountainShare);
  const terrainProfile = `<div class="so-panel">
    <h4>${t("Terrain & Relief Profile")}</h4>
    <div class="so-living-label"><span>${t("Lowlands / Plains")} vs ${t("Highlands")} vs ${t("Mountains")}</span></div>
    <div class="so-stack">
      <div style="width: ${lowlandShare}%; background: #6aa05a" data-tip="${t("Lowlands")}: ${rn(lowlandShare, 1)}%"></div>
      <div style="width: ${geography.highlandShare}%; background: #c59b49" data-tip="${t("Highlands")}: ${rn(geography.highlandShare, 1)}%"></div>
      <div style="width: ${geography.mountainShare}%; background: #8f6254" data-tip="${t("Mountains")}: ${rn(geography.mountainShare, 1)}%"></div>
    </div>
    <div class="so-legend" style="margin-bottom: 0.4em">
      <span><i class="so-swatch" style="background:#6aa05a"></i>${t("Lowlands")}: ${rn(lowlandShare, 1)}%</span>
      <span><i class="so-swatch" style="background:#c59b49"></i>${t("Highlands")}: ${rn(geography.highlandShare, 1)}%</span>
      <span><i class="so-swatch" style="background:#8f6254"></i>${t("Mountains")}: ${rn(geography.mountainShare, 1)}%</span>
    </div>
    <div class="so-kv"><span>${t("Elevation Range")}</span><b>${elevNote}</b></div>
    <div class="so-kv"><span>${t("Climate Range")}</span><b>${tempNote}</b></div>
    <div class="so-kv"><span>${t("Coastline & Ports")}</span><b>${coastVal} · ${coastNote}</b></div>
  </div>`;

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Territory Area"), `${si(d.totalArea)} ${areaUnit}`, `${d.cells} ${t("land cells")}`)}
      ${renderKpiCard(t("Coastline Length"), coastVal, coastNote)}
      ${renderKpiCard(t("Mean Temperature"), tempVal, tempNote)}
      ${renderKpiCard(t("Precipitation"), precVal, precNote)}
      ${renderKpiCard(t("Mean Elevation"), elevVal, elevNote)}
      ${renderKpiCard(t("Relief & Rivers"), `${geography.rivers.length} ${t("rivers")}`, `${t("Highlands")}: ${rn(geography.highlandShare, 1)}% · ${t("Mountains")}: ${rn(geography.mountainShare, 1)}%`)}
    </div>

    <div class="so-two-col">${biomeChart}${terrainProfile}</div>

    ${renderSearchToolbar("geographical", t("Filter biomes or rivers..."), renderExportButtons())}

    <div class="so-section" data-filter-group="geographical" data-filter-id="geo-biomes">
      <div class="so-section-head">
        <h4>${t("Biomes")}</h4>
        <span class="so-count" data-filter-count="geo-biomes">${geography.biomes.length} / ${geography.biomes.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="geo-biomes">
          <thead><tr>
            ${renderSortTh("geo-biomes", 0, "text", t("Biome"))}
            ${renderSortTh("geo-biomes", 1, "num", t("Cells"), "right")}
            ${renderSortTh("geo-biomes", 2, "num", t("Area"), "right")}
            ${renderSortTh("geo-biomes", 3, "num", t("Share"))}
            ${renderSortTh("geo-biomes", 4, "num", t("Habitability"), "right")}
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
        <table class="so-table" data-sort-table="geo-rivers">
          <thead><tr>
            ${renderSortTh("geo-rivers", 0, "text", t("River"))}
            ${renderSortTh("geo-rivers", 1, "text", t("Type"))}
            ${renderSortTh("geo-rivers", 2, "num", t("Total Length"), "right")}
            ${renderSortTh("geo-rivers", 3, "num", t("Discharge"), "right")}
            ${renderSortTh("geo-rivers", 4, "num", t("Width"), "right")}
            ${renderSortTh("geo-rivers", 5, "num", t("Cells in State"), "right")}
          </tr></thead>
          <tbody>${riverRows || `<tr><td colspan="6" class="so-muted">${t("No major rivers cross this state")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No rivers match the filter")}</div>
    </div>`;
}

function renderDiplomacyTab(d: StateDossier): string {
  return renderDiplomacyTabContent(d, {
    activeRelationFilter,
    draftTargetId: diplomacyDraftTargetId,
    draftTreatyKind: diplomacyDraftTreaty,
    draftBlocKind: diplomacyDraftBlocKind,
    draftCbKind: diplomacyDraftCb,
    relationPriority: RELATION_PRIORITY,
    relationBadgeStyles: RELATION_BADGE_STYLES,
    kinshipLabel,
    formatPrice,
    renderSearchToolbar,
    renderExportButtons,
    renderSortTh,
    rowFilterAttrs
  });
}

function renderMilitaryTab(d: StateDossier): string {
  const { military, state, totalPop } = d;
  const mobilization = totalPop > 0 ? rn((military.totalTroops / totalPop) * 100, 2) : 0;
  const spentMil = state.economy?.spent?.military ?? 0;
  const budgetPct = state.economy?.budget?.military ?? 0;

  const unitRows = military.units
    .map(
      (u, idx) => `<tr ${rowFilterAttrs("military", u.name)}>
        <td data-sort-val="${escapeHtml(u.name)}">${u.icon ? `<span class="so-good-icon">${escapeHtml(u.icon)}</span>` : ""}<b>${escapeHtml(u.name)}</b></td>
        <td class="right" data-sort-val="${u.troops}">${si(u.troops)}</td>
        <td data-sort-val="${u.share}"><div class="so-bar-cell"><div class="so-bar"><div class="so-bar-fill" style="width: ${Math.min(100, u.share)}%; background: ${UNIT_CHART_COLORS[idx % UNIT_CHART_COLORS.length]}"></div></div><span>${rn(u.share, 1)}%</span></div></td>
        <td class="right" data-sort-val="${u.regiments}">${u.regiments}</td>
      </tr>`
    )
    .join("");

  const regimentRows = military.regiments
    .map(({ regiment, troops, location, unitsText }) => {
      const typeLabel = regiment.n ? t("Naval") : t("Land");
      const terms = `${regiment.name} ${typeLabel} ${location} ${unitsText}`;
      return `<tr ${rowFilterAttrs("military", terms)}>
        <td data-sort-val="${escapeHtml(regiment.name)}">${regiment.icon ? `<span class="so-good-icon">${escapeHtml(regiment.icon)}</span>` : ""}<b>${escapeHtml(regiment.name)}</b></td>
        <td data-sort-val="${escapeHtml(typeLabel)}"><span class="so-badge">${typeLabel}</span></td>
        <td class="right" data-sort-val="${troops}">${si(troops)}</td>
        <td data-sort-val="${escapeHtml(unitsText)}">${escapeHtml(unitsText || "—")}</td>
        <td data-sort-val="${escapeHtml(location)}"><button type="button" class="so-link-btn" data-action="zoomPoint" data-x="${regiment.x}" data-y="${regiment.y}" data-scale="5">${escapeHtml(location)}</button></td>
        <td class="right"><button type="button" class="so-mini-btn icon-pencil" data-action="openRegimentEditor" data-id="${regiment.i}" data-tip="${t("Edit Regiment")}"></button></td>
      </tr>`;
    })
    .join("");

  const unitChart = renderDonutChart(
    t("Force Composition"),
    military.units.map((u, idx) => ({
      label: u.name,
      color: UNIT_CHART_COLORS[idx % UNIT_CHART_COLORS.length],
      value: u.troops,
      share: u.share,
      detail: si(u.troops)
    })),
    si(military.totalTroops),
    t("troops")
  );

  return /* html */ `
    <div class="so-cards">
      ${renderKpiCard(t("Total Forces"), si(military.totalTroops), `${mobilization}% ${t("of population")}`)}
      ${renderKpiCard(t("Regiments"), String(military.regiments.length), `${military.landRegiments} ${t("land")} · ${military.navalRegiments} ${t("naval")}`)}
      ${renderKpiCard(t("Military Budget"), `${budgetPct}%`, `${t("Daily spend")}: ${formatPrice(spentMil)}`)}
      ${renderKpiCard(t("Upkeep Effectiveness"), `${rn(military.upkeep * 100)}%`, t("Supply readiness from military spending"))}
    </div>

    ${unitChart}

    ${renderSearchToolbar("military", t("Filter units, regiments, or stationed locations..."), `<button type="button" data-action="openMilitaryOverview">${t("Military Overview")}</button>${renderExportButtons()}`)}

    <div class="so-section" data-filter-group="military" data-filter-id="military-units">
      <div class="so-section-head">
        <h4>${t("Unit Composition")}</h4>
        <span class="so-count" data-filter-count="military-units">${military.units.length} / ${military.units.length}</span>
      </div>
      <div class="so-table-wrap">
        <table class="so-table" data-sort-table="military-units">
          <thead><tr>
            ${renderSortTh("military-units", 0, "text", t("Unit Type"))}
            ${renderSortTh("military-units", 1, "num", t("Troops"), "right")}
            ${renderSortTh("military-units", 2, "num", t("Share"))}
            ${renderSortTh("military-units", 3, "num", t("Regiments"), "right")}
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
        <table class="so-table" data-sort-table="military-regiments">
          <thead><tr>
            ${renderSortTh("military-regiments", 0, "text", t("Regiment"))}
            ${renderSortTh("military-regiments", 1, "text", t("Type"))}
            ${renderSortTh("military-regiments", 2, "num", t("Troops"), "right")}
            ${renderSortTh("military-regiments", 3, "text", t("Composition"))}
            ${renderSortTh("military-regiments", 4, "text", t("Stationed In"))}
            <th class="right"></th>
          </tr></thead>
          <tbody>${regimentRows || `<tr><td colspan="6" class="so-muted">${t("No stationed regiments")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="so-empty-filter" hidden>${t("No regiments match the filter")}</div>
    </div>`;
}

// --- Scoped CSS ---

function renderStyle(): string {
  return /* html */ `<style id="stateOverviewStyle">
    #${dialogId} { display: flex; flex-direction: column; width: auto; min-width: min(56em, calc(100vw - 36px)); overflow: hidden !important; box-sizing: border-box; color: var(--ui-text, #222); }
    #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
    #${dialogId}.so-docked { min-width: min(32em, calc(100vw - 36px)); height: 100%; }
    #${dialogId}.so-docked .so-body { flex: 1 1 auto; min-height: 0; max-height: none; }
    #${dialogId}.so-docked .so-banner, #${dialogId}.so-docked .so-hero { flex-wrap: wrap; }
    #${dialogId} * { box-sizing: border-box; }
    #${dialogId} .so-banner { flex: 0 0 auto; width: 100%; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.6em; padding: 0.45em 0.65em; background: var(--ui-surface-subtle, rgba(128, 128, 128, 0.08)); border: 1px solid var(--ui-border, #d8d8d8); border-radius: 6px; margin-bottom: 0.45em; }
    #${dialogId} .so-banner-left { display: flex; align-items: center; gap: 0.65em; min-width: 0; }
    #${dialogId} .so-banner-title { font-size: 1.15em; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #${dialogId} .so-banner-sub { font-size: 0.85em; color: var(--ui-text-muted, #555); }
    #${dialogId} .so-banner-actions { display: flex; flex-wrap: wrap; gap: 0.35em; align-items: center; flex-shrink: 0; }
    #${dialogId} .so-nav-group { display: inline-flex; align-items: center; gap: 0.2em; }
    #${dialogId} .so-state-select { max-width: 13em; min-width: 7.5em; height: 1.75em; padding: 0 0.35em; font-size: 0.9em; }
    #${dialogId} .so-swatch-lg { width: 1.4em; height: 1.4em; border-radius: 4px; border: 1px solid rgba(0,0,0,0.3); flex-shrink: 0; }
    #${dialogId} .so-swatch { display: inline-block; width: 0.8em; height: 0.8em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.25); margin-right: 0.35em; vertical-align: middle; }
    #${dialogId} .so-tabs { flex: 0 0 auto; width: 100%; display: flex; flex-wrap: wrap; gap: 0.25em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; margin-bottom: 0.55em; }
    #${dialogId} .so-tab { padding: 0.34em 0.78em; border-radius: 5px 5px 0 0; background-color: var(--ui-btn-bg, #f3f3f3); color: var(--ui-text, inherit); cursor: pointer; font-weight: 600; font-size: 0.92em; }
    #${dialogId} .so-tab.active { background-color: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
    #${dialogId} .so-body { flex: 1 1 auto; min-height: 0; max-height: none; width: 100%; overflow-y: auto; overflow-x: hidden; min-width: 0; scrollbar-width: thin; padding: 0 6px 1.25em 0; display: flex; flex-direction: column; gap: 0.75em; }
    #${dialogId} .so-body > * { flex-shrink: 0; }
    #${dialogId} .so-body::-webkit-scrollbar, #${dialogId} .so-table-wrap::-webkit-scrollbar, #${dialogId} .so-dip-scroll-list::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
    #${dialogId} .so-body::-webkit-scrollbar-thumb, #${dialogId} .so-table-wrap::-webkit-scrollbar-thumb, #${dialogId} .so-dip-scroll-list::-webkit-scrollbar-thumb { background: #aaa; border-radius: 6px; }
    #${dialogId} .so-hero { display: flex; gap: 1em; align-items: center; padding: 0.65em; border: 1px solid var(--ui-border, #ddd); border-radius: 6px; background: var(--ui-surface-elevated, rgba(255,255,255,0.6)); }
    #${dialogId} .so-coa-box { flex-shrink: 0; display: flex; align-items: center; justify-content: center; width: 108px; height: 108px; border: 1px solid var(--ui-border, #e0e0e0); border-radius: 6px; background: var(--ui-input-bg, #fafafa); }
    #${dialogId} .so-hero-info { flex: 1; min-width: 0; }
    #${dialogId} .so-hero-title { font-size: 1.25em; font-weight: bold; display: flex; flex-wrap: wrap; align-items: center; gap: 0.45em; margin-bottom: 0.4em; }
    #${dialogId} .so-meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(12em, 1fr)); gap: 0.25em 0.9em; font-size: 0.92em; }
    #${dialogId} .so-tags { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.45em; align-items: center; }
    #${dialogId} .so-pill { display: inline-block; padding: 0.1em 0.45em; font-size: 0.8em; background: var(--ui-surface-subtle, #eee); border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; color: var(--ui-text, inherit); }
    #${dialogId} .so-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(10.5em, 1fr)); gap: 0.45em; min-width: 0; }
    #${dialogId} .so-card { border: 1px solid var(--ui-border, #ccc); border-top: 3px solid var(--header); padding: 0.45em 0.6em; background: var(--ui-surface-elevated, rgba(255,255,255,0.75)); border-radius: 4px; min-width: 0; }
    #${dialogId} .so-card-label { font-size: 0.78em; text-transform: uppercase; color: var(--ui-text-muted, #666); }
    #${dialogId} .so-card-value { font-size: 1.15em; font-weight: bold; margin: 0.1em 0; }
    #${dialogId} .so-card-note { font-size: 0.8em; color: var(--ui-text-muted, #666); }
    #${dialogId} .so-actions-bar { display: flex; flex-wrap: wrap; gap: 0.4em; align-items: center; }
    #${dialogId} .so-actions-bar .so-export-group { margin-left: auto; }
    #${dialogId} .so-toolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5em; }
    #${dialogId} .so-search-wrap { display: inline-flex; align-items: center; gap: 0.4em; font-size: 0.92em; }
    #${dialogId} .so-search { width: min(26em, 60vw); padding: 0.3em 0.55em; }
    #${dialogId} .so-section, #${dialogId} .so-panel { border: 1px solid var(--ui-border, #ddd); border-radius: 6px; padding: 0.55em 0.7em; background: var(--ui-surface-elevated, rgba(255,255,255,0.55)); min-width: 0; max-width: 100%; }
    #${dialogId} .so-section-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--ui-notch-dark, #999); box-shadow: 0 1px 0 var(--ui-notch-light, transparent); margin-bottom: 0.4em; padding-bottom: 0.25em; }
    #${dialogId} h4 { margin: 0; font-size: 0.98em; }
    #${dialogId} .so-count { font-size: 0.82em; color: var(--ui-text-muted, #666); }
    #${dialogId} .so-table-wrap { max-height: 22em; overflow: auto; max-width: 100%; scrollbar-width: thin; }
    #${dialogId} .so-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.9em; }
    #${dialogId} .so-table thead th { position: sticky; top: 0; background: var(--ui-table-head, #eee); color: var(--ui-text, inherit); text-align: left; padding: 0.34em 0.45em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); box-shadow: 0 1px 0 var(--ui-notch-light, transparent); z-index: 1; white-space: nowrap; }
    #${dialogId} .so-table thead th.so-sortable { cursor: pointer; user-select: none; transition: background-color 110ms ease; }
    #${dialogId} .so-table thead th.so-sortable:hover { background: var(--ui-hover, rgba(128,128,128,0.12)); }
    #${dialogId} .so-table th[data-sort-dir="asc"] .so-sort-ind::after { content: " ▲"; font-size: 0.75em; opacity: 0.8; }
    #${dialogId} .so-table th[data-sort-dir="desc"] .so-sort-ind::after { content: " ▼"; font-size: 0.75em; opacity: 0.8; }
    #${dialogId} .so-table th.right, #${dialogId} .so-table td.right { text-align: right; font-variant-numeric: tabular-nums; }
    #${dialogId} .so-table tbody td { padding: 0.32em 0.45em; vertical-align: middle; }
    #${dialogId} .so-table tbody tr:not(:last-child) > td { border-bottom: 1px solid var(--ui-notch-dark, #ececec); }
    #${dialogId} .so-table tbody tr:not(:first-child) > td { box-shadow: inset 0 1px 0 var(--ui-notch-light, transparent); }
    #${dialogId} .so-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.08)); }
    #${dialogId} .so-donut-layout { display: flex; align-items: center; gap: 0.85em; margin-top: 0.35em; flex-wrap: wrap; }
    #${dialogId} .so-donut { width: 92px; height: 92px; flex-shrink: 0; }
    #${dialogId} .so-donut-center-val { font-size: 15px; font-weight: bold; fill: var(--ui-text, #222); }
    #${dialogId} .so-donut-center-sub { font-size: 8.5px; fill: var(--ui-text-muted, #666); }
    #${dialogId} .so-donut-legend { flex: 1; min-width: 11em; display: flex; flex-direction: column; font-size: 0.86em; }
    #${dialogId} .so-donut-legend-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5em; padding: 0.2em 0; }
    #${dialogId} .so-donut-legend-row:not(:last-child) { border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); box-shadow: 0 1px 0 var(--ui-notch-light, transparent); }
    #${dialogId} .so-donut-legend-name { display: inline-flex; align-items: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #${dialogId} .so-donut-legend-val { color: var(--ui-text-muted, #555); white-space: nowrap; font-variant-numeric: tabular-nums; }
    #${dialogId} .so-bar-cell { display: flex; align-items: center; gap: 0.4em; min-width: 7.5em; }
    #${dialogId} .so-bar { flex: 1; height: 0.65em; background: var(--ui-surface-subtle, #e8e8e8); border-radius: 3px; overflow: hidden; min-width: 3em; }
    #${dialogId} .so-bar-fill { height: 100%; }
    #${dialogId} .so-stack { display: flex; height: 0.9em; border-radius: 3px; overflow: hidden; margin: 0.3em 0; }
    #${dialogId} .so-legend { display: flex; flex-wrap: wrap; gap: 0.6em; font-size: 0.86em; }
    #${dialogId} .so-two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22em), 1fr)); gap: 0.65em; min-width: 0; }
    #${dialogId} .so-two-col > *, #${dialogId} .so-policy-grid > * { min-width: 0; }
    #${dialogId} .so-policy-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18em), 1fr)); gap: 0.8em; min-width: 0; }
    #${dialogId} .so-subheading { font-weight: bold; font-size: 0.88em; color: var(--ui-text-muted, #555); margin-bottom: 0.25em; }
    #${dialogId} .so-kv { display: flex; justify-content: space-between; gap: 0.5em; line-height: 1.55; font-size: 0.9em; padding: 0.12em 0; }
    #${dialogId} .so-kv:not(:last-child):not(.total) { border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); box-shadow: 0 1px 0 var(--ui-notch-light, transparent); }
    #${dialogId} .so-kv.total { border-top: 1px solid var(--ui-border, #ccc); margin-top: 0.2em; padding-top: 0.2em; font-weight: bold; }
    #${dialogId} .so-budget-row { display: grid; grid-template-columns: minmax(0, 7.5em) 2.8em minmax(3em, 1fr) auto; align-items: center; gap: 0.4em; line-height: 1.5; font-size: 0.88em; padding: 0.12em 0; }
    #${dialogId} .so-budget-row:not(:last-of-type) { border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); box-shadow: 0 1px 0 var(--ui-notch-light, transparent); }
    #${dialogId} .so-living-row { margin: 0.35em 0; }
    #${dialogId} .so-living-label { display: flex; justify-content: space-between; font-size: 0.88em; }
    #${dialogId} .so-subtabs-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.45em; }
    #${dialogId} .so-subtabs, #${dialogId} .so-export-group { display: flex; flex-wrap: wrap; gap: 0.3em; }
    #${dialogId} .so-subtab { padding: 0.25em 0.65em; background-color: var(--ui-btn-bg, #f5f5f5); color: var(--ui-text, inherit); border-radius: 4px; cursor: pointer; }
    #${dialogId} .so-subtab.active { background-color: var(--header); color: var(--header-color, #fff); border-color: var(--header); font-weight: 600; }
    #${dialogId} .so-rel-bar { display: flex; flex-wrap: wrap; gap: 0.3em; }
    #${dialogId} .so-rel-pill { padding: 0.2em 0.55em; background-color: var(--ui-btn-bg, #f6f6f6); color: var(--ui-text, inherit); border-radius: 4px; cursor: pointer; font-size: 0.86em; }
    #${dialogId} .so-rel-pill.active { outline: 2px solid var(--header); font-weight: bold; background-color: var(--ui-surface-elevated, #fff); }
    #${dialogId} .so-rel-badge { display: inline-block; padding: 0.14em 0.58em; border-radius: 999px; border: 1px solid transparent; font-size: 0.85em; font-weight: 600; letter-spacing: 0.01em; }
    #${dialogId} .so-badge { display: inline-block; padding: 0.05em 0.35em; font-size: 0.78em; border-radius: 3px; background: var(--ui-surface-subtle, #eaeaea); color: var(--ui-text, inherit); }
    #${dialogId} .so-badge.accent { background: #dcebfa; color: #1b4d7e; }
    #${dialogId} .so-badge.warn { background: #f8d7da; color: #842029; }
    #${dialogId} .so-spark-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5em, 1fr)); gap: 0.45em; margin-top: 0.5em; }
    #${dialogId} .so-spark-card { border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; padding: 0.35em 0.45em; background: var(--ui-surface-subtle, rgba(128,128,128,0.05)); }
    #${dialogId} .so-spark-head { display: flex; justify-content: space-between; font-size: 0.8em; gap: 0.3em; margin-bottom: 0.15em; }
    #${dialogId} .so-sparkline { width: 100%; height: 32px; display: block; }
    #${dialogId} .so-link-btn { background: none; border: none; padding: 0; color: inherit; cursor: pointer; text-decoration: underline dotted; font: inherit; text-align: left; }
    #${dialogId} .so-link-btn:hover { color: var(--header); }
    #${dialogId} .so-mini-btn { padding: 0.1em 0.3em; font-size: 0.82em; cursor: pointer; }
    #${dialogId} .so-burg-cell { display: flex; align-items: center; gap: 0.3em; }
    #${dialogId} .so-burg-badges { display: flex; flex-wrap: wrap; gap: 0.2em; margin-top: 0.15em; }
    #${dialogId} .so-good-label, #${dialogId} .so-good-chip { display: inline-flex; align-items: center; gap: 0.25em; }
    #${dialogId} .so-good-svg { vertical-align: middle; flex-shrink: 0; }
    #${dialogId} .so-good-icon { margin-right: 0.25em; }
    #${dialogId} .so-notice, #${dialogId} .so-empty-filter { padding: 0.45em 0.6em; font-style: italic; color: var(--ui-text-muted, #666); }
    #${dialogId} .so-muted { color: var(--ui-text-muted, #777); font-style: italic; }
    #${dialogId} .so-pol-leg-pos { color: #1e7a3a; }
    #${dialogId} .so-pol-leg-neg { color: #b82e28; }
    #${dialogId} .so-pol-pillars-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(11em, 1fr)); gap: 0.45em 0.65em; margin-top: 0.35em; }
    #${dialogId} .so-pol-pillar { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.86em; }
    #${dialogId} .so-pol-pillar > span { font-weight: 600; color: var(--ui-text-muted, #555); }
    #${dialogId} .so-pol-pillar > select { width: 100%; height: auto; min-height: 2.1em; line-height: 1.35; padding: 0.28em 1.8em 0.28em 0.45em; }
    #${dialogId} .so-pol-preview { margin-top: 0.6em; padding: 0.5em 0.65em; border-radius: 5px; border: 1px dashed var(--header); background: var(--ui-surface-subtle, rgba(128,128,128,0.06)); display: flex; flex-direction: column; gap: 0.45em; }
    #${dialogId} .so-pol-preview-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.4em; }
    #${dialogId} .so-pol-delta-row { display: flex; flex-wrap: wrap; gap: 0.35em; }
    #${dialogId} .so-pol-delta { padding: 0.14em 0.48em; border-radius: 999px; font-size: 0.82em; font-weight: 600; border: 1px solid var(--ui-border, #ccc); }
    #${dialogId} .so-pol-delta.pos { background: #dff3be; color: #224b10; border-color: #95c25c; }
    #${dialogId} .so-pol-delta.neg { background: #fae0dc; color: #78261f; border-color: #db978f; }
    #${dialogId} .so-pol-delta.neutral { background: var(--ui-surface-subtle, #eee); color: var(--ui-text-muted, #555); }
    #${dialogId} .so-pol-preview-actions { display: flex; flex-wrap: wrap; gap: 0.4em; }
    #${dialogId} .so-pol-hemicycle-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 1em; margin-top: 0.35em; }
    #${dialogId} .so-pol-hemicycle { width: min(260px, 100%); height: auto; flex-shrink: 0; }
    #${dialogId} .so-pol-party-list { flex: 1; min-width: 14em; display: flex; flex-direction: column; gap: 0.22em; font-size: 0.88em; }
    #${dialogId} .so-pol-party-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5em; padding: 0.16em 0; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); }
    #${dialogId} .so-pol-party-right { display: inline-flex; align-items: center; gap: 0.4em; white-space: nowrap; }
    #${dialogId} .so-pol-priv-toggle { display: inline-flex; align-items: center; gap: 0.4em; cursor: pointer; font-size: 0.9em; }
    #${dialogId} .so-pol-priv-toggle input[type="checkbox"] { appearance: auto; -webkit-appearance: checkbox; position: static; opacity: 1; display: inline-block; width: 14px; height: 14px; margin: 0; accent-color: var(--header); cursor: pointer; flex-shrink: 0; }
    #${dialogId} .so-pol-mini-delta { font-size: 0.82em; color: var(--header); font-weight: 600; }
    #${dialogId} .so-pol-ruler-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(15em, 1fr)); gap: 0.65em; align-items: start; margin-top: 0.35em; }
    #${dialogId} .so-pol-ruler-name { font-size: 1.06em; }
    #${dialogId} .so-pol-traits { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.35em; }
    #${dialogId} .so-pol-succession-box { display: flex; flex-direction: column; gap: 0.35em; }
    #${dialogId} .so-pol-heir-line { display: flex; flex-wrap: wrap; gap: 0.35em; font-size: 0.88em; align-items: center; }
    #${dialogId} .so-pol-dynasty-links { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; margin-top: 0.45em; padding-top: 0.35em; border-top: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); font-size: 0.86em; }
    #${dialogId} .so-pol-alert { margin-top: 0.35em; padding: 0.35em 0.55em; border-radius: 4px; font-size: 0.86em; font-weight: 600; }
    #${dialogId} .so-pol-alert.warn { background: #fdf3d7; color: #7a5200; border: 1px solid #e0be6b; }
    #${dialogId} .so-pol-alert.crisis { background: #f8d7da; color: #842029; border: 1px solid #d99aa1; }
    #${dialogId} .so-pol-cabinet-select { height: auto; min-height: 1.9em; padding: 0.18em 1.6em 0.18em 0.4em; font-size: 0.9em; }
    #${dialogId} .so-pol-hog-box { padding: 0.35em 0.55em; border-radius: 4px; border: 1px solid var(--ui-border, #ccc); background: var(--ui-surface-subtle, rgba(128,128,128,0.06)); }
    #${dialogId} .so-pol-chronicle { margin-top: 0.45em; font-size: 0.88em; }
    #${dialogId} .so-pol-chronicle > summary { cursor: pointer; font-weight: 600; color: var(--header); }
    #${dialogId} .so-pol-regime-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(18em, 1fr)); gap: 0.55em; margin-top: 0.35em; }
    #${dialogId} .so-pol-regime-card, #${dialogId} .so-pol-inst-card { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.45em 0.6em; background: var(--ui-surface-subtle, rgba(128,128,128,0.05)); }
    #${dialogId} .so-pol-inst-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(13.5em, 1fr)); gap: 0.45em; margin-top: 0.35em; }
    #${dialogId} .so-pol-meter-row { margin-bottom: 0.3em; }
    #${dialogId} .so-pol-priv-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(11em, 1fr)); gap: 0.2em 0.55em; }
    #${dialogId} .so-dip-desk { display: flex; flex-direction: column; gap: 0.45em; }
    #${dialogId} .so-dip-controls { display: grid; grid-template-columns: repeat(auto-fit, minmax(12em, 1fr)); gap: 0.5em 0.7em; align-items: end; }
    #${dialogId} .so-dip-controls .so-pol-pillar > input { width: 100%; height: auto; min-height: 2.1em; padding: 0.25em 0.45em; }
    #${dialogId} .so-dip-submit { display: flex; align-items: center; justify-content: flex-end; gap: 0.45em; flex-wrap: wrap; }
    #${dialogId} .so-dip-head-right { display: flex; align-items: center; gap: 0.65em; flex-wrap: wrap; }
    #${dialogId} .so-dip-rules { display: flex; align-items: center; gap: 0.55em; flex-wrap: wrap; }
    #${dialogId} .so-dip-toggle { display: inline-flex; align-items: center; gap: 0.3em; font-size: 0.85em; cursor: pointer; user-select: none; }
    #${dialogId} .so-dip-toggle input[type="checkbox"] { appearance: auto; -webkit-appearance: checkbox; position: static; opacity: 1; display: inline-block; width: 14px; height: 14px; margin: 0; accent-color: var(--header); cursor: pointer; flex-shrink: 0; }
    #${dialogId} .so-dip-war-bar { display: inline-flex; align-items: center; gap: 0.35em; flex-wrap: wrap; margin-left: auto; }
    #${dialogId} .so-dip-scroll-list { max-height: 22em; overflow-y: auto; overflow-x: hidden; scrollbar-width: thin; padding-right: 4px; display: flex; flex-direction: column; gap: 0.45em; }
    #${dialogId} .so-dip-war-card { display: flex; flex-direction: column; gap: 0.35em; flex-shrink: 0; }
    #${dialogId} .so-dip-scorebar { position: relative; height: 8px; border-radius: 999px; background: var(--ui-notch-light, rgba(0,0,0,0.08)); overflow: hidden; }
    #${dialogId} .so-dip-scorebar-mid { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: rgba(0,0,0,0.28); z-index: 1; }
    #${dialogId} .so-dip-scorebar-fill { position: absolute; top: 0; bottom: 0; }
    #${dialogId} .so-dip-scorebar-fill.att { background: #16a34a; }
    #${dialogId} .so-dip-scorebar-fill.def { background: #dc2626; }
    #${dialogId} .so-dip-tension { height: 7px; border-radius: 999px; background: var(--ui-notch-light, rgba(0,0,0,0.08)); overflow: hidden; }
    #${dialogId} .so-dip-tension-fill { display: block; height: 100%; background: linear-gradient(90deg, #f59e0b, #dc2626); }
  </style>`;
}

export const StateOverview = { open, refresh, close, collectStateDossier };
