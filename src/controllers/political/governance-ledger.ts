import { Controllers } from "@/controllers";
import { getProvinceStatusDef, PROVINCE_CHARTER_CATALOG } from "@/data/autonomy";
import { SUBJECT_TIERS } from "@/data/diplomacy";
import { getLawOption, LAW_CATEGORIES, LAW_CATEGORY_IDS } from "@/data/laws";
import { ESTATE_CATALOG, STATE_STRUCTURE_OPTIONS } from "@/data/politics";
import { GOVERNOR_TRAIT_CATALOG, REGION_DIRECTIVE_CATALOG } from "@/data/regions";
import { EconomySimulation, type SimulationStepResult } from "@/model/economy/simulation";
import { Autonomy } from "@/model/political/autonomy";
import { cancelSubjectIntegration } from "@/model/political/devolution";
import { Diplomacy } from "@/model/political/diplomacy";
import { ensureGovernanceBackfilled, getIdeologyScoreAndLabel } from "@/model/political/governance-lenses-data";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import { Regions } from "@/model/political/regions";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { getFileName } from "@/services/io/file-name";
import { downloadReportPdf, type PdfReportBlock, type PdfReportDocument } from "@/services/io/pdf";
import type { ProvinceStatusId } from "@/types/autonomy";
import type { LawCategoryId } from "@/types/laws";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { zoomTo } from "@/ui/map/zoom";
import { runSimulationWithProgress } from "@/ui/sim-progress";
import { tip } from "@/ui/tooltips";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type GovernanceLedgerTab = "laws" | "autonomy" | "regions" | "admin";
type SortDir = "asc" | "desc";

export type GovLedgerStateLawRow = {
  stateId: number;
  name: string;
  color: string;
  ideologyScore: number;
  ideologyLabel: string;
  legalSystem: string;
  bureaucracy: string;
  citizenship: string;
  laborLand: string;
  taxation: string;
  churchState: string;
  activeBillLabel: string;
  demandCount: number;
  lawMap: Record<LawCategoryId, string>;
};

export type GovLedgerBillRow = {
  stateId: number;
  stateName: string;
  color: string;
  category: LawCategoryId;
  categoryLabel: string;
  targetLawId: string;
  targetLawLabel: string;
  progress: number;
  stalls: number;
  supportPct: number;
  opposePct: number;
  compromisesUsed: number;
};

export type GovLedgerProvinceRow = {
  provinceId: number;
  name: string;
  stateId: number;
  stateName: string;
  color: string;
  status: ProvinceStatusId;
  statusLabel: string;
  autonomy: number;
  targetAutonomy: number;
  charterLabels: string[];
  taxRetentionPct: number;
  unrestMod: number;
  defensePct: number;
  x?: number;
  y?: number;
};

export type GovLedgerRegionRow = {
  regionId: string;
  name: string;
  color: string;
  stateId: number;
  stateName: string;
  stateColor: string;
  isCapitalRegion: boolean;
  provinceCount: number;
  seatProvinceId: number;
  directiveLabel: string;
  governorName: string;
  governorTitle: string;
  governorEstateLabel: string;
  governorTraitLabel: string;
  governorSkill: number;
  governorLoyalty: number;
  disloyal: boolean;
  sprawlReliefPct: number;
  x?: number;
  y?: number;
};

export type GovLedgerAdminRow = {
  stateId: number;
  name: string;
  color: string;
  structureLabel: string;
  capacity: number;
  sprawl: number;
  ratioPct: number;
  overextensionPct: number;
  sprawlSavedPct: number;
  avgAutonomy: number;
  corruptionPenalty: number;
};

export type GovLedgerIntegrationRow = {
  subjectId: number;
  subjectName: string;
  subjectColor: string;
  overlordId: number;
  overlordName: string;
  tierLabel: string;
  progress: number;
  monthlyRate: number;
  paused: boolean;
  pauseReason: string;
};

export type GovernanceLedgerData = {
  cycle: number;
  months: number;
  allowAiLawReforms: boolean;
  stateCount: number;
  provinceCount: number;
  activeBillCount: number;
  totalDemandCount: number;
  avgAutonomy: number;
  charteredProvinceCount: number;
  macroRegionCount: number;
  disloyalGovernorCount: number;
  overextendedStateCount: number;
  totalSprawlSavedPct: number;
  activeIntegrationCount: number;
  states: GovLedgerStateLawRow[];
  activeBills: GovLedgerBillRow[];
  provinces: GovLedgerProvinceRow[];
  regions: GovLedgerRegionRow[];
  admin: GovLedgerAdminRow[];
  integrations: GovLedgerIntegrationRow[];
};

const dialogId = "governanceLedger" as const;

const STYLE = /* css */ `
  #${dialogId} { display: flex; flex-direction: column; gap: 0.45em; width: 100%; max-width: 100%; min-width: 0; overflow: hidden !important; box-sizing: border-box; padding: 0.5em 0.7em; }
  #${dialogId} * { box-sizing: border-box; }
  #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
  #${dialogId} .gl-bar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding: 0.38em 0.55em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .gl-bar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; min-width: 0; }
  #${dialogId} .gl-bar button { font-size: 0.88em; padding: 0.24em 0.52em; }
  #${dialogId} .gl-toggle { display: inline-flex; align-items: center; gap: 0.28em; font-size: 0.86em; padding: 0.14em 0.45em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; cursor: pointer; }
  #${dialogId} .gl-toggle input[type="checkbox"] { appearance: auto; -webkit-appearance: checkbox; position: static; opacity: 1; display: inline-block; width: 14px; height: 14px; margin: 0; accent-color: var(--header); cursor: pointer; flex-shrink: 0; }
  #${dialogId} .gl-search { padding: 0.22em 0.5em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; font-size: 0.88em; min-width: 14em; }
  #${dialogId} .gl-kpis { flex: 0 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; }
  #${dialogId} .gl-kpi { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.35em 0.55em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .gl-kpi-label { font-size: 0.74em; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.72; }
  #${dialogId} .gl-kpi-val { font-size: 1.05em; font-weight: 700; margin-top: 0.1em; font-variant-numeric: tabular-nums; }
  #${dialogId} .gl-tabs { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 0.25em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; }
  #${dialogId} .gl-tab { padding: 0.28em 0.65em; border-radius: 5px 5px 0 0; cursor: pointer; font-weight: 600; font-size: 0.88em; }
  #${dialogId} .gl-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
  #${dialogId} .gl-body { flex: 1 1 auto; min-height: 0; max-height: min(62vh, calc(100vh - 210px)); overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 0.55em; padding-right: 4px; scrollbar-width: thin; }
  #${dialogId} .gl-body::-webkit-scrollbar, #${dialogId} .gl-table-wrap::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  #${dialogId} .gl-body::-webkit-scrollbar-thumb, #${dialogId} .gl-table-wrap::-webkit-scrollbar-thumb { background: #aaa; border-radius: 6px; }
  #${dialogId} .gl-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.45em 0.6em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .gl-table-wrap { width: 100%; overflow: auto; scrollbar-width: thin; }
  #${dialogId} .gl-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.85em; }
  #${dialogId} .gl-table thead th { position: sticky; top: 0; z-index: 1; background: var(--ui-table-head, #eef1f5); padding: 0.3em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); text-align: left; white-space: nowrap; cursor: pointer; }
  #${dialogId} .gl-table tbody td { padding: 0.28em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); vertical-align: middle; }
  #${dialogId} .gl-table tbody tr:nth-child(even) { background: var(--ui-table-zebra, rgba(15,23,42,0.022)); }
  #${dialogId} .gl-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.09)); }
  #${dialogId} .gl-table th.right, #${dialogId} .gl-table td.right { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #${dialogId} .gl-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.3em; vertical-align: middle; }
  #${dialogId} .gl-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline dotted; }
  #${dialogId} .gl-badge { display: inline-flex; align-items: center; gap: 0.25em; padding: 0.1em 0.42em; border-radius: 4px; font-size: 0.83em; background: var(--ui-surface-subtle, #eaeaea); }
  #${dialogId} .gl-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .gl-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .gl-btn-xs { padding: 0.12em 0.45em; font-size: 0.82em; }
  #${dialogId} .gl-filter-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; margin-bottom: 0.3em; }
  #${dialogId} .gl-muted { color: var(--ui-text-muted, #666); font-style: italic; }
`;

function getProvCoords(provId: number): { x?: number; y?: number } {
  const prov = pack.provinces?.[provId];
  if (!prov) return {};
  if (prov.pole) return { x: prov.pole[0], y: prov.pole[1] };
  const burg = prov.burg ? pack.burgs?.[prov.burg] : undefined;
  if (burg && !burg.removed) return { x: burg.x, y: burg.y };
  const c = prov.center;
  if (c !== undefined && pack.cells?.p?.[c]) return { x: pack.cells.p[c][0], y: pack.cells.p[c][1] };
  return {};
}

function getStructureLabel(structureId: string | undefined): string {
  const opt = STATE_STRUCTURE_OPTIONS.find(o => o.id === structureId);
  return opt ? opt.label() : t("Unitary Central State");
}

export function buildGovernanceLedgerData(): GovernanceLedgerData {
  const livingStates = ensureGovernanceBackfilled();
  const stateMap = new Map(livingStates.map(s => [s.i, s]));
  const { cycle, months } = EconomySimulation.getClock();
  const allowAiLawReforms = Laws.isAllowAiLawReforms();

  const states: GovLedgerStateLawRow[] = [];
  const activeBills: GovLedgerBillRow[] = [];
  const provinces: GovLedgerProvinceRow[] = [];
  const regions: GovLedgerRegionRow[] = [];
  const admin: GovLedgerAdminRow[] = [];
  const integrations: GovLedgerIntegrationRow[] = [];

  let totalDemandCount = 0;
  let autonomySum = 0;
  let charteredProvinceCount = 0;
  let disloyalGovernorCount = 0;
  let overextendedStateCount = 0;
  let sprawlSavedSum = 0;

  for (const state of livingStates) {
    const name = state.fullName || state.name || `${t("State")} #${state.i}`;
    const color = state.color || "#999";
    const laws = state.politics?.laws;
    const { score: ideologyScore, label: ideologyLabel } = getIdeologyScoreAndLabel(state);

    const lawMap = {} as Record<LawCategoryId, string>;
    for (const catId of LAW_CATEGORY_IDS) {
      lawMap[catId] = getLawOption(catId, laws?.[catId]).shortLabel;
    }

    const bill = state.politics?.activeBill;
    const activeBillLabel = bill
      ? `${getLawOption(bill.category, bill.targetLawId).shortLabel} (${Math.round(bill.progress)}%)`
      : "";
    if (bill) {
      const evalRes = Laws.evaluateBill(state.i, bill.category, bill.targetLawId);
      activeBills.push({
        stateId: state.i,
        stateName: name,
        color,
        category: bill.category,
        categoryLabel: LAW_CATEGORIES[bill.category].label,
        targetLawId: bill.targetLawId,
        targetLawLabel: getLawOption(bill.category, bill.targetLawId).label,
        progress: Math.round(bill.progress),
        stalls: bill.stalls,
        supportPct: evalRes.supportPct,
        opposePct: evalRes.opposePct,
        compromisesUsed: bill.compromisesUsed
      });
    }

    const demandCount = state.politics?.lawDemands?.length ?? 0;
    totalDemandCount += demandCount;

    states.push({
      stateId: state.i,
      name,
      color,
      ideologyScore,
      ideologyLabel,
      legalSystem: lawMap.legal_system,
      bureaucracy: lawMap.bureaucracy,
      citizenship: lawMap.citizenship,
      laborLand: lawMap.labor_land,
      taxation: lawMap.taxation,
      churchState: lawMap.church_state,
      activeBillLabel,
      demandCount,
      lawMap
    });

    const autoSummary = Autonomy.getStateSummary(state);
    const regSummary = Regions.getStateSummary(state);
    const analysis = Politics.analyze(state.i);
    const ad = analysis?.admin ?? {
      capacity: 25,
      sprawl: 25,
      ratio: 1,
      overextension: 0,
      corruptionPenalty: 0,
      remotenessMultiplier: 1,
      lawCapBonus: 0
    };
    const overextPct = Math.round(ad.overextension * 100);
    const sprawlSavedPct = Math.round(regSummary.sprawlSaved * 100);
    sprawlSavedSum += sprawlSavedPct;
    if (overextPct > 0 || ad.ratio < 0.99) overextendedStateCount++;

    admin.push({
      stateId: state.i,
      name,
      color,
      structureLabel: getStructureLabel(state.politics?.constitution?.structure),
      capacity: rn(ad.capacity, 1),
      sprawl: rn(ad.sprawl, 1),
      ratioPct: Math.round(ad.ratio * 100),
      overextensionPct: overextPct,
      sprawlSavedPct,
      avgAutonomy: autoSummary.avgAutonomy,
      corruptionPenalty: rn(ad.corruptionPenalty, 1)
    });

    for (const mr of state.politics?.macroRegions ?? []) {
      const validProvs = mr.provinceIds.filter(pid => {
        const p = pack.provinces?.[pid];
        return Boolean(p?.i && !p.removed && p.state === state.i);
      });
      if (!validProvs.length) continue;

      const seatProv = pack.provinces?.[mr.seatProvinceId] ?? pack.provinces?.[validProvs[0]];
      const mods = seatProv ? Regions.getProvinceModifiers(seatProv, state) : undefined;
      const loyalty = Math.round(mr.governor.loyalty ?? 60);
      const disloyal = loyalty < 35;
      if (disloyal) disloyalGovernorCount++;
      const coords = getProvCoords(mr.seatProvinceId || validProvs[0]);

      regions.push({
        regionId: mr.id,
        name: mr.name,
        color: mr.color || color,
        stateId: state.i,
        stateName: name,
        stateColor: color,
        isCapitalRegion: Boolean(mr.isCapitalRegion),
        provinceCount: validProvs.length,
        seatProvinceId: mr.seatProvinceId || validProvs[0],
        directiveLabel: REGION_DIRECTIVE_CATALOG[mr.directive]?.shortLabel() || mr.directive,
        governorName: mr.governor.name,
        governorTitle: mr.governor.title,
        governorEstateLabel: ESTATE_CATALOG[mr.governor.estate]?.shortLabel() || mr.governor.estate,
        governorTraitLabel: GOVERNOR_TRAIT_CATALOG[mr.governor.trait]?.label() || mr.governor.trait,
        governorSkill: mr.governor.skill,
        governorLoyalty: loyalty,
        disloyal,
        sprawlReliefPct: Math.round((mods?.sprawlDiscount ?? 0) * 100),
        ...coords
      });
    }

    const integ = state.diplomacyMeta?.integration;
    if (integ) {
      const overlord = stateMap.get(integ.overlordId);
      const tier = Diplomacy.getSubjectTier(state.i);
      integrations.push({
        subjectId: state.i,
        subjectName: name,
        subjectColor: color,
        overlordId: integ.overlordId,
        overlordName: overlord ? overlord.fullName || overlord.name : `${t("State")} #${integ.overlordId}`,
        tierLabel: tier ? SUBJECT_TIERS[tier].label : t("Subject"),
        progress: Math.round(integ.progress),
        monthlyRate: rn(integ.monthlyRate, 1),
        paused: Boolean(integ.paused),
        pauseReason: integ.pauseReason || ""
      });
    }
  }

  for (const prov of pack.provinces ?? []) {
    if (!prov?.i || prov.removed) continue;
    const state = stateMap.get(prov.state);
    if (!state) continue;
    const mods = Autonomy.getProvinceModifiers(prov, state);
    const charterLabels = mods.charters.map(cid => PROVINCE_CHARTER_CATALOG[cid]?.shortLabel() || cid);
    autonomySum += mods.autonomy;
    if (mods.charters.length > 0) charteredProvinceCount++;
    const coords = getProvCoords(prov.i);

    provinces.push({
      provinceId: prov.i,
      name: prov.fullName || prov.name || `${t("Province")} #${prov.i}`,
      stateId: state.i,
      stateName: state.fullName || state.name || `${t("State")} #${state.i}`,
      color: state.color || "#999",
      status: mods.status,
      statusLabel: getProvinceStatusDef(mods.status).label(),
      autonomy: mods.autonomy,
      targetAutonomy: mods.targetAutonomy,
      charterLabels,
      taxRetentionPct: Math.round(mods.taxRetentionMult * 100),
      unrestMod: mods.unrestMod,
      defensePct: Math.round(mods.defenseMod * 100),
      ...coords
    });
  }

  return {
    cycle,
    months,
    allowAiLawReforms,
    stateCount: states.length,
    provinceCount: provinces.length,
    activeBillCount: activeBills.length,
    totalDemandCount,
    avgAutonomy: provinces.length ? rn(autonomySum / provinces.length, 1) : 0,
    charteredProvinceCount,
    macroRegionCount: regions.length,
    disloyalGovernorCount,
    overextendedStateCount,
    totalSprawlSavedPct: states.length ? Math.round(sprawlSavedSum / states.length) : 0,
    activeIntegrationCount: integrations.length,
    states,
    activeBills,
    provinces,
    regions,
    admin,
    integrations
  };
}

export function buildGovernanceLedgerCsv(data: GovernanceLedgerData, tab: GovernanceLedgerTab = activeTab): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const toCsv = (headers: string[], rows: (string | number)[][]) =>
    [headers.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\n");

  if (tab === "autonomy") {
    return toCsv(
      [
        t("Province"),
        t("Realm"),
        t("Status"),
        t("Autonomy"),
        t("Target"),
        t("Charters"),
        t("Tax Retention"),
        t("Unrest"),
        t("Defense")
      ],
      data.provinces.map(p => [
        p.name,
        p.stateName,
        p.statusLabel,
        `${p.autonomy}%`,
        `${p.targetAutonomy}%`,
        p.charterLabels.join("; "),
        `${p.taxRetentionPct}%`,
        p.unrestMod,
        `${p.defensePct}%`
      ])
    );
  }

  if (tab === "regions") {
    return toCsv(
      [
        t("Macro-Region"),
        t("Realm"),
        t("Provinces"),
        t("Directive"),
        t("Governor"),
        t("Estate"),
        t("Trait"),
        t("Skill"),
        t("Loyalty"),
        t("Sprawl Relief")
      ],
      data.regions.map(r => [
        r.name,
        r.stateName,
        r.provinceCount,
        r.directiveLabel,
        `${r.governorTitle} ${r.governorName}`,
        r.governorEstateLabel,
        r.governorTraitLabel,
        `${r.governorSkill}/5`,
        `${r.governorLoyalty}%`,
        `${r.sprawlReliefPct}%`
      ])
    );
  }

  if (tab === "admin") {
    return toCsv(
      [
        t("Realm"),
        t("Structure"),
        t("Admin Cap"),
        t("Admin Sprawl"),
        t("Ratio"),
        t("Overextension"),
        t("Sprawl Relief"),
        t("Avg Autonomy"),
        t("Corruption")
      ],
      data.admin.map(a => [
        a.name,
        a.structureLabel,
        a.capacity,
        a.sprawl,
        `${a.ratioPct}%`,
        `${a.overextensionPct}%`,
        `${a.sprawlSavedPct}%`,
        `${a.avgAutonomy}%`,
        `+${a.corruptionPenalty}%`
      ])
    );
  }

  return toCsv(
    [
      t("Realm"),
      t("Alignment"),
      t("Score"),
      t("Legal System"),
      t("Bureaucracy"),
      t("Citizenship"),
      t("Labor & Land"),
      t("Taxation"),
      t("Church & State"),
      t("Active Bill"),
      t("Demands")
    ],
    data.states.map(s => [
      s.name,
      s.ideologyLabel,
      s.ideologyScore,
      s.legalSystem,
      s.bureaucracy,
      s.citizenship,
      s.laborLand,
      s.taxation,
      s.churchState,
      s.activeBillLabel,
      s.demandCount
    ])
  );
}

export function buildGovernanceLedgerPdfDocument(data: GovernanceLedgerData): PdfReportDocument {
  const blocks: PdfReportBlock[] = [
    {
      type: "kpis",
      items: [
        {
          label: t("Active Bills"),
          value: String(data.activeBillCount),
          note: `${data.totalDemandCount} ${t("demands")}`
        },
        {
          label: t("Avg Autonomy"),
          value: `${data.avgAutonomy}%`,
          note: `${data.charteredProvinceCount} ${t("chartered")}`
        },
        {
          label: t("Macro-Regions"),
          value: String(data.macroRegionCount),
          note: `${data.disloyalGovernorCount} ${t("disloyal")}`
        },
        {
          label: t("Overextended"),
          value: String(data.overextendedStateCount),
          note: `${t("Avg Relief")} ${data.totalSprawlSavedPct}%`
        },
        { label: t("Integrations"), value: String(data.activeIntegrationCount), note: t("Active annexations") }
      ]
    },
    {
      type: "table",
      title: t("World Statutory Law Codes"),
      columns: [
        { label: t("Realm"), weight: 1.5 },
        { label: t("Alignment"), weight: 1.0 },
        { label: t("Legal System"), weight: 1.0 },
        { label: t("Bureaucracy"), weight: 1.0 },
        { label: t("Citizenship"), weight: 1.0 },
        { label: t("Labor & Land"), weight: 1.0 },
        { label: t("Taxation"), weight: 1.0 },
        { label: t("Church & State"), weight: 1.0 },
        { label: t("Active Bill"), weight: 1.3 }
      ],
      rows: data.states.map(s => [
        s.name,
        `${s.ideologyLabel} (${s.ideologyScore > 0 ? `+${s.ideologyScore}` : s.ideologyScore})`,
        s.legalSystem,
        s.bureaucracy,
        s.citizenship,
        s.laborLand,
        s.taxation,
        s.churchState,
        s.activeBillLabel || "—"
      ])
    }
  ];

  const featuredProvs = data.provinces.filter(p => p.autonomy >= 30 || p.charterLabels.length > 0).slice(0, 45);
  if (featuredProvs.length) {
    blocks.push({
      type: "table",
      title: t("Autonomous & Chartered Provinces"),
      columns: [
        { label: t("Province"), weight: 1.4 },
        { label: t("Realm"), weight: 1.3 },
        { label: t("Status"), weight: 1.2 },
        { label: t("Autonomy"), weight: 0.9, align: "right" },
        { label: t("Charters"), weight: 1.5 },
        { label: t("Tax Retention"), weight: 0.9, align: "right" }
      ],
      rows: featuredProvs.map(p => [
        p.name,
        p.stateName,
        p.statusLabel,
        `${p.autonomy}% -> ${p.targetAutonomy}%`,
        p.charterLabels.join(", ") || "—",
        `${p.taxRetentionPct}%`
      ])
    });
  }

  if (data.regions.length) {
    blocks.push({
      type: "table",
      title: t("Macro-Regions & Governors"),
      columns: [
        { label: t("Macro-Region"), weight: 1.4 },
        { label: t("Realm"), weight: 1.3 },
        { label: t("Governor"), weight: 1.5 },
        { label: t("Trait"), weight: 1.1 },
        { label: t("Loyalty"), weight: 0.75, align: "right" },
        { label: t("Directive"), weight: 1.1 },
        { label: t("Relief"), weight: 0.7, align: "right" }
      ],
      rows: data.regions
        .slice(0, 45)
        .map(r => [
          r.name,
          r.stateName,
          `${r.governorTitle} ${r.governorName} (${r.governorSkill}/5)`,
          r.governorTraitLabel,
          `${r.governorLoyalty}%`,
          r.directiveLabel,
          `${r.sprawlReliefPct}%`
        ])
    });
  }

  blocks.push({
    type: "table",
    title: t("Administrative Reach & Capacity"),
    columns: [
      { label: t("Realm"), weight: 1.5 },
      { label: t("Structure"), weight: 1.4 },
      { label: t("Capacity"), weight: 0.85, align: "right" },
      { label: t("Sprawl"), weight: 0.85, align: "right" },
      { label: t("Ratio"), weight: 0.75, align: "right" },
      { label: t("Overextension"), weight: 0.9, align: "right" },
      { label: t("Sprawl Relief"), weight: 0.9, align: "right" }
    ],
    rows: data.admin.map(a => [
      a.name,
      a.structureLabel,
      String(a.capacity),
      String(a.sprawl),
      `${a.ratioPct}%`,
      `${a.overextensionPct}%`,
      `${a.sprawlSavedPct}%`
    ])
  });

  if (data.integrations.length) {
    blocks.push({
      type: "table",
      title: t("Active Subject Integrations"),
      columns: [
        { label: t("Subject"), weight: 1.4 },
        { label: t("Overlord"), weight: 1.4 },
        { label: t("Tier"), weight: 1.0 },
        { label: t("Progress"), weight: 0.85, align: "right" },
        { label: t("Monthly Rate"), weight: 0.85, align: "right" },
        { label: t("Status"), weight: 1.2 }
      ],
      rows: data.integrations.map(i => [
        i.subjectName,
        i.overlordName,
        i.tierLabel,
        `${i.progress}%`,
        `+${i.monthlyRate}%`,
        i.paused ? i.pauseReason || t("Paused") : t("Integrating")
      ])
    });
  }

  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;
  return {
    title: t("Global Laws & Governance Ledger"),
    kicker: t("Laws, Provincial Autonomy, Macro-Regions & Administrative Reach Report"),
    subtitle: `${t("Cycle")} #${data.cycle} · ${t("{{y}}y {{m}}m", { y: years, m: remM })}`,
    metaRight: `${data.stateCount} ${t("States")}`,
    orientation: "landscape",
    footerLeft: t("Global Laws & Governance Ledger — World Summary"),
    blocks
  };
}

let activeTab: GovernanceLedgerTab = "laws";
let searchTerm = "";
let onlyHighAutonomy = false;
let onlyDisloyalRegions = false;

const sortState: Record<GovernanceLedgerTab, { key: string; dir: SortDir }> = {
  laws: { key: "ideologyScore", dir: "desc" },
  autonomy: { key: "autonomy", dir: "desc" },
  regions: { key: "governorLoyalty", dir: "asc" },
  admin: { key: "ratioPct", dir: "asc" }
};

function sortRows<T extends Record<string, unknown>>(rows: T[], tab: GovernanceLedgerTab): T[] {
  const { key, dir } = sortState[tab];
  const mul = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul;
    return String(av ?? "").localeCompare(String(bv ?? "")) * mul;
  });
}

function afterSimStep(res: SimulationStepResult): void {
  const layers = (
    ["states", "borders", "provinces", "labels", "burgIcons", "emblems", "goods", "military"] as const
  ).filter(id => Layers.isOn(id));
  if (
    layers.length &&
    (res.secessions?.length || res.integratedSubjects || res.prospectedDeposits || res.recruitedTroops)
  ) {
    try {
      Layers.draw(...layers);
    } catch {
      // headless guard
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
    res.recruitedTroops ? t("{{n}} troops recruited", { n: si(res.recruitedTroops) }) : "",
    res.integratedSubjects ? t("{{n}} subject(s) integrated", { n: res.integratedSubjects }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  tip(extras ? `${msg} · ${extras}` : msg, false, "success", 2800);
}

function open(tab: GovernanceLedgerTab = "laws"): void {
  activeTab = tab;
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Bar" class="gl-bar"></div><div id="${dialogId}Kpis" class="gl-kpis"></div><div id="${dialogId}Tabs" class="gl-tabs"></div><div id="${dialogId}Body" class="gl-body"></div></div>`
  );
  wireEvents(ensureEl(dialogId));
  render();

  Dialog.open(dialogId, {
    title: t("Global Laws & Governance Ledger"),
    width: "min(70em, calc(100vw - 32px))",
    minWidth: 460,
    maxWidth: Math.max(460, window.innerWidth - 20),
    maxHeight: Math.max(440, window.innerHeight - 36),
    resizable: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: () => {
      searchTerm = "";
      onlyHighAutonomy = false;
      onlyDisloyalRegions = false;
      Dialog.destroy(dialogId);
    }
  });
}

function wireEvents(host: HTMLElement): void {
  host.addEventListener("input", event => {
    const target = event.target as HTMLElement | null;
    if (target?.id !== "glSearchInput") return;
    searchTerm = (target as HTMLInputElement).value;
    renderBody();
  });

  host.addEventListener("change", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.id === "glAllowAiLaws") {
      Laws.setAllowAiLawReforms((target as HTMLInputElement).checked);
      refreshEditors();
      return;
    }
    if (target.id === "glFilterHighAuto") {
      onlyHighAutonomy = (target as HTMLInputElement).checked;
      renderBody();
      return;
    }
    if (target.id === "glFilterDisloyal") {
      onlyDisloyalRegions = (target as HTMLInputElement).checked;
      renderBody();
    }
  });

  host.addEventListener("click", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>("[data-gl-tab]");
    if (tabBtn?.dataset.glTab) {
      activeTab = tabBtn.dataset.glTab as GovernanceLedgerTab;
      render();
      return;
    }

    const th = target.closest<HTMLElement>("th[data-gl-sort]");
    if (th?.dataset.glSort) {
      const key = th.dataset.glSort;
      const cur = sortState[activeTab];
      if (cur.key === key) cur.dir = cur.dir === "desc" ? "asc" : "desc";
      else {
        cur.key = key;
        cur.dir =
          key === "name" || key === "stateName" || key === "governorLoyalty" || key === "ratioPct" ? "asc" : "desc";
      }
      renderBody();
      return;
    }

    const act = target.closest<HTMLElement>("[data-gl-action]");
    if (!act?.dataset.glAction) return;
    const action = act.dataset.glAction;

    if (action === "refresh") {
      render();
      return;
    }
    if (action === "simMonth") {
      void runSimulationWithProgress("month", res => afterSimStep(res));
      return;
    }
    if (action === "simYear") {
      void runSimulationWithProgress("year", res => afterSimStep(res));
      return;
    }
    if (action === "simFiveYears") {
      void runSimulationWithProgress("fiveYears", res => afterSimStep(res));
      return;
    }
    if (action === "resetSim") {
      EconomySimulation.resetHistory();
      EconomicLenses.redraw();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      render();
      tip(t("Simulation reserves, debt, and shocks reset"), false, "success");
      return;
    }
    if (action === "exportCsv") {
      const data = buildGovernanceLedgerData();
      downloadFile(
        buildGovernanceLedgerCsv(data, activeTab),
        `${getFileName(`governance-${activeTab}`)}.csv`,
        "text/csv"
      );
      return;
    }
    if (action === "exportPdf") {
      const data = buildGovernanceLedgerData();
      downloadReportPdf("Global Laws & Governance Ledger", buildGovernanceLedgerPdfDocument(data));
      return;
    }
    if (action === "inspectState" && act.dataset.id) {
      const tab = (act.dataset.tab as "laws" | "regions" | "politics" | "diplomacy" | undefined) || "laws";
      void Controllers.StateOverview.open(Number(act.dataset.id), tab);
      return;
    }
    if (action === "zoomSpot" && act.dataset.x && act.dataset.y) {
      zoomTo(Number(act.dataset.x), Number(act.dataset.y), 6, 1200);
      return;
    }
    if (action === "billAction" && act.dataset.id && act.dataset.billAction) {
      const res = Laws.billAction(Number(act.dataset.id), act.dataset.billAction as "compromise" | "push" | "abandon");
      if (res.ok) {
        Politics.clearCache();
        PoliticalLenses.redraw();
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        render();
        tip(res.enacted ? t("Bill enacted into law") : t("Updated legislative bill"), false, "success");
      } else {
        tip(res.reason || t("Could not update legislative bill"), false, "warn");
      }
      return;
    }
    if (action === "cancelIntegration" && act.dataset.overlordId && act.dataset.subjectId) {
      if (cancelSubjectIntegration(Number(act.dataset.overlordId), Number(act.dataset.subjectId))) {
        GovernanceLenses.redraw();
        refreshEditors();
        render();
        tip(t("Cancelled subject integration"), false, "info");
      }
    }
  });
}

function render(): void {
  if (!findEl(dialogId)) return;
  const data = buildGovernanceLedgerData();
  const bar = findEl(`${dialogId}Bar`);
  const kpis = findEl(`${dialogId}Kpis`);
  const tabs = findEl(`${dialogId}Tabs`);
  if (!bar || !kpis || !tabs) return;

  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;

  bar.innerHTML = /* html */ `
    <div class="gl-bar-group">
      <button type="button" data-gl-action="simMonth">${t("+1 Mo")}</button>
      <button type="button" data-gl-action="simYear">${t("+1 Yr")}</button>
      <button type="button" data-gl-action="simFiveYears">${t("+5 Yr")}</button>
      <button type="button" data-gl-action="resetSim" class="icon-arrows-cw">${t("Reset")}</button>
      <span class="gl-muted">${t("Cycle")} #${data.cycle} · ${years}y ${remM}m</span>
    </div>
    <div class="gl-bar-group">
      <label class="gl-toggle"><input id="glAllowAiLaws" type="checkbox" class="native" ${data.allowAiLawReforms ? "checked" : ""}/><span>${t("Allow AI Law Reforms")}</span></label>
      <input id="glSearchInput" class="gl-search" type="search" value="${escapeHtml(searchTerm)}" placeholder="${t("Filter states, laws, provinces, governors...")}"/>
      <button type="button" data-gl-action="exportCsv" class="icon-download">${t("CSV")}</button>
      <button type="button" data-gl-action="exportPdf" class="icon-doc-text-inv">${t("PDF")}</button>
      <button type="button" id="governanceLedgerRefresh" class="icon-cw" data-gl-action="refresh" title="${t("Refresh")}"></button>
    </div>
  `;

  kpis.innerHTML = /* html */ `
    <div class="gl-kpi"><div class="gl-kpi-label">${t("Active Bills")}</div><div class="gl-kpi-val">${data.activeBillCount} <small class="gl-muted">(${data.totalDemandCount} ${t("demands")})</small></div></div>
    <div class="gl-kpi"><div class="gl-kpi-label">${t("Avg Autonomy")}</div><div class="gl-kpi-val">${data.avgAutonomy}% <small class="gl-muted">(${data.charteredProvinceCount} ${t("charters")})</small></div></div>
    <div class="gl-kpi"><div class="gl-kpi-label">${t("Macro-Regions")}</div><div class="gl-kpi-val">${data.macroRegionCount} <small class="gl-muted">(${data.disloyalGovernorCount} ${t("disloyal")})</small></div></div>
    <div class="gl-kpi"><div class="gl-kpi-label">${t("Overextended Realms")}</div><div class="gl-kpi-val">${data.overextendedStateCount} <small class="gl-muted">(${t("Relief")} ${data.totalSprawlSavedPct}%)</small></div></div>
    <div class="gl-kpi"><div class="gl-kpi-label">${t("Subject Integrations")}</div><div class="gl-kpi-val">${data.activeIntegrationCount}</div></div>
  `;

  const tabDefs: { id: GovernanceLedgerTab; label: string }[] = [
    { id: "laws", label: t("Legal Codes & Bills") },
    { id: "autonomy", label: t("Autonomy & Charters") },
    { id: "regions", label: t("Macro-Regions & Governors") },
    { id: "admin", label: t("Admin Reach & Integration") }
  ];
  tabs.innerHTML = tabDefs
    .map(
      td =>
        `<button type="button" data-gl-tab="${td.id}" class="gl-tab ${activeTab === td.id ? "active" : ""}">${td.label}</button>`
    )
    .join("");

  renderBody(data);
}

function renderBody(cachedData?: GovernanceLedgerData): void {
  const body = findEl(`${dialogId}Body`);
  if (!body) return;
  const data = cachedData ?? buildGovernanceLedgerData();
  const q = searchTerm.trim().toLowerCase();

  if (activeTab === "laws") {
    const bills = data.activeBills.filter(
      b =>
        !q ||
        b.stateName.toLowerCase().includes(q) ||
        b.targetLawLabel.toLowerCase().includes(q) ||
        b.categoryLabel.toLowerCase().includes(q)
    );
    const billsHtml = bills.length
      ? `<div class="gl-panel gl-table-wrap">
          <b>${t("Active Legislative Bills")} (${bills.length})</b>
          <table class="gl-table" style="margin-top:0.3em">
            <thead><tr><th>${t("Realm")}</th><th>${t("Category")}</th><th>${t("Target Law")}</th><th class="right">${t("Progress")}</th><th class="right">${t("Support / Oppose")}</th><th>${t("Actions")}</th></tr></thead>
            <tbody>${bills
              .map(
                b => `<tr>
                  <td><span class="gl-swatch" style="background:${escapeHtml(b.color)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${b.stateId}" data-tab="laws">${escapeHtml(b.stateName)}</button></td>
                  <td>${escapeHtml(b.categoryLabel)}</td>
                  <td><b>${escapeHtml(b.targetLawLabel)}</b></td>
                  <td class="right">${b.progress}%${b.stalls ? ` (${b.stalls} ${t("stalls")})` : ""}</td>
                  <td class="right">${b.supportPct}% / ${b.opposePct}%</td>
                  <td>
                    <button type="button" class="gl-btn-xs" data-gl-action="billAction" data-id="${b.stateId}" data-bill-action="compromise">${t("Compromise")}</button>
                    <button type="button" class="gl-btn-xs" data-gl-action="billAction" data-id="${b.stateId}" data-bill-action="push">${t("Push")}</button>
                    <button type="button" class="gl-btn-xs" data-gl-action="billAction" data-id="${b.stateId}" data-bill-action="abandon">${t("Abandon")}</button>
                  </td>
                </tr>`
              )
              .join("")}</tbody>
          </table>
        </div>`
      : `<div class="gl-panel gl-muted">${t("No active legislative bills across world realms")}</div>`;

    const filteredStates = sortRows(
      data.states.filter(
        s =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.ideologyLabel.toLowerCase().includes(q) ||
          s.legalSystem.toLowerCase().includes(q) ||
          s.citizenship.toLowerCase().includes(q) ||
          s.taxation.toLowerCase().includes(q)
      ),
      "laws"
    );

    const stateRows = filteredStates
      .map(s => {
        const signed = s.ideologyScore > 0 ? `+${s.ideologyScore}` : String(s.ideologyScore);
        return `<tr>
          <td><span class="gl-swatch" style="background:${escapeHtml(s.color)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${s.stateId}" data-tab="laws">${escapeHtml(s.name)}</button></td>
          <td class="right"><span class="gl-badge ${s.ideologyScore >= 15 ? "accent" : s.ideologyScore <= -15 ? "warn" : ""}">${escapeHtml(s.ideologyLabel)} (${signed})</span></td>
          <td>${escapeHtml(s.legalSystem)}</td>
          <td>${escapeHtml(s.bureaucracy)}</td>
          <td>${escapeHtml(s.citizenship)}</td>
          <td>${escapeHtml(s.laborLand)}</td>
          <td>${escapeHtml(s.taxation)}</td>
          <td>${escapeHtml(s.churchState)}</td>
          <td>${s.activeBillLabel ? escapeHtml(s.activeBillLabel) : `<span class="gl-muted">—</span>`}</td>
          <td class="right">${s.demandCount}</td>
        </tr>`;
      })
      .join("");

    body.innerHTML = /* html */ `
      ${billsHtml}
      <div class="gl-panel gl-table-wrap">
        <b>${t("World Statutory Law Codes")} (${filteredStates.length})</b>
        <table class="gl-table" style="margin-top:0.3em">
          <thead><tr>
            <th data-gl-sort="name">${t("Realm")}</th>
            <th class="right" data-gl-sort="ideologyScore">${t("Alignment")}</th>
            <th data-gl-sort="legalSystem">${t("Legal System")}</th>
            <th data-gl-sort="bureaucracy">${t("Bureaucracy")}</th>
            <th data-gl-sort="citizenship">${t("Citizenship")}</th>
            <th data-gl-sort="laborLand">${t("Labor & Land")}</th>
            <th data-gl-sort="taxation">${t("Taxation")}</th>
            <th data-gl-sort="churchState">${t("Church & State")}</th>
            <th>${t("Active Bill")}</th>
            <th class="right" data-gl-sort="demandCount">${t("Demands")}</th>
          </tr></thead>
          <tbody>${stateRows || `<tr><td colspan="10" class="gl-muted">${t("No realms match filter")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "autonomy") {
    const provs = sortRows(
      data.provinces.filter(p => {
        if (onlyHighAutonomy && p.autonomy < 40) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.stateName.toLowerCase().includes(q) ||
          p.statusLabel.toLowerCase().includes(q) ||
          p.charterLabels.some(c => c.toLowerCase().includes(q))
        );
      }),
      "autonomy"
    );

    const rows = provs
      .map(
        p => `<tr>
          <td>${
            p.x !== undefined && p.y !== undefined
              ? `<button type="button" class="gl-link" data-gl-action="zoomSpot" data-x="${p.x}" data-y="${p.y}">${escapeHtml(p.name)}</button>`
              : escapeHtml(p.name)
          }</td>
          <td><span class="gl-swatch" style="background:${escapeHtml(p.color)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${p.stateId}" data-tab="regions">${escapeHtml(p.stateName)}</button></td>
          <td><span class="gl-badge">${escapeHtml(p.statusLabel)}</span></td>
          <td class="right"><b>${p.autonomy}%</b> → ${p.targetAutonomy}%</td>
          <td>${p.charterLabels.length ? escapeHtml(p.charterLabels.join(", ")) : `<span class="gl-muted">—</span>`}</td>
          <td class="right">${p.taxRetentionPct}%</td>
          <td class="right">${p.unrestMod > 0 ? `+${p.unrestMod}` : p.unrestMod}</td>
          <td class="right">${p.defensePct}%</td>
        </tr>`
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="gl-panel gl-table-wrap">
        <div class="gl-filter-row">
          <b>${t("Provincial Autonomy & Charters")} (${provs.length})</b>
          <label class="gl-toggle"><input id="glFilterHighAuto" type="checkbox" class="native" ${onlyHighAutonomy ? "checked" : ""}/><span>${t("High Autonomy (>= 40%) Only")}</span></label>
        </div>
        <table class="gl-table">
          <thead><tr>
            <th data-gl-sort="name">${t("Province")}</th>
            <th data-gl-sort="stateName">${t("Realm")}</th>
            <th data-gl-sort="statusLabel">${t("Status")}</th>
            <th class="right" data-gl-sort="autonomy">${t("Autonomy")}</th>
            <th>${t("Charters")}</th>
            <th class="right" data-gl-sort="taxRetentionPct">${t("Tax Retention")}</th>
            <th class="right" data-gl-sort="unrestMod">${t("Unrest Mod")}</th>
            <th class="right" data-gl-sort="defensePct">${t("Defense")}</th>
          </tr></thead>
          <tbody>${rows || `<tr><td colspan="8" class="gl-muted">${t("No provinces match filter")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "regions") {
    const regs = sortRows(
      data.regions.filter(r => {
        if (onlyDisloyalRegions && !r.disloyal) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.stateName.toLowerCase().includes(q) ||
          r.governorName.toLowerCase().includes(q) ||
          r.governorTraitLabel.toLowerCase().includes(q) ||
          r.directiveLabel.toLowerCase().includes(q)
        );
      }),
      "regions"
    );

    const rows = regs
      .map(
        r => `<tr>
          <td><span class="gl-swatch" style="background:${escapeHtml(r.color)}"></span>${
            r.x !== undefined && r.y !== undefined
              ? `<button type="button" class="gl-link" data-gl-action="zoomSpot" data-x="${r.x}" data-y="${r.y}">${escapeHtml(r.name)}</button>`
              : escapeHtml(r.name)
          }${r.isCapitalRegion ? ` <span class="gl-badge accent">${t("Seat")}</span>` : ""}</td>
          <td><span class="gl-swatch" style="background:${escapeHtml(r.stateColor)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${r.stateId}" data-tab="regions">${escapeHtml(r.stateName)}</button></td>
          <td class="right">${r.provinceCount}</td>
          <td><span class="gl-badge">${escapeHtml(r.directiveLabel)}</span></td>
          <td>${escapeHtml(r.governorTitle)} <b>${escapeHtml(r.governorName)}</b> <small class="gl-muted">(${escapeHtml(r.governorEstateLabel)})</small></td>
          <td>${escapeHtml(r.governorTraitLabel)}</td>
          <td class="right">${r.governorSkill}/5</td>
          <td class="right"><span class="gl-badge ${r.disloyal ? "warn" : ""}">${r.governorLoyalty}%${r.disloyal ? ` · ${t("Disloyal")}` : ""}</span></td>
          <td class="right">${r.sprawlReliefPct}%</td>
        </tr>`
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="gl-panel gl-table-wrap">
        <div class="gl-filter-row">
          <b>${t("World Macro-Regions & Governors")} (${regs.length})</b>
          <label class="gl-toggle"><input id="glFilterDisloyal" type="checkbox" class="native" ${onlyDisloyalRegions ? "checked" : ""}/><span>${t("Disloyal Governors Only")}</span></label>
        </div>
        <table class="gl-table">
          <thead><tr>
            <th data-gl-sort="name">${t("Macro-Region")}</th>
            <th data-gl-sort="stateName">${t("Realm")}</th>
            <th class="right" data-gl-sort="provinceCount">${t("Provs")}</th>
            <th data-gl-sort="directiveLabel">${t("Directive")}</th>
            <th data-gl-sort="governorName">${t("Governor")}</th>
            <th data-gl-sort="governorTraitLabel">${t("Trait")}</th>
            <th class="right" data-gl-sort="governorSkill">${t("Skill")}</th>
            <th class="right" data-gl-sort="governorLoyalty">${t("Loyalty")}</th>
            <th class="right" data-gl-sort="sprawlReliefPct">${t("Sprawl Relief")}</th>
          </tr></thead>
          <tbody>${rows || `<tr><td colspan="9" class="gl-muted">${t("No Macro-Regions match filter")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  const adminRows = sortRows(
    data.admin.filter(a => !q || a.name.toLowerCase().includes(q) || a.structureLabel.toLowerCase().includes(q)),
    "admin"
  );
  const adminHtml = adminRows
    .map(
      a => `<tr>
        <td><span class="gl-swatch" style="background:${escapeHtml(a.color)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${a.stateId}" data-tab="politics">${escapeHtml(a.name)}</button></td>
        <td>${escapeHtml(a.structureLabel)}</td>
        <td class="right">${a.capacity}</td>
        <td class="right">${a.sprawl}</td>
        <td class="right"><span class="gl-badge ${a.ratioPct < 100 ? "warn" : "accent"}">${a.ratioPct}%</span></td>
        <td class="right">${a.overextensionPct}%</td>
        <td class="right">${a.sprawlSavedPct}%</td>
        <td class="right">${a.avgAutonomy}%</td>
        <td class="right">+${a.corruptionPenalty}%</td>
      </tr>`
    )
    .join("");

  const integRows = data.integrations
    .filter(i => !q || i.subjectName.toLowerCase().includes(q) || i.overlordName.toLowerCase().includes(q))
    .map(
      i => `<tr>
        <td><span class="gl-swatch" style="background:${escapeHtml(i.subjectColor)}"></span><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${i.subjectId}" data-tab="diplomacy">${escapeHtml(i.subjectName)}</button></td>
        <td><button type="button" class="gl-link" data-gl-action="inspectState" data-id="${i.overlordId}" data-tab="diplomacy">${escapeHtml(i.overlordName)}</button></td>
        <td><span class="gl-badge">${escapeHtml(i.tierLabel)}</span></td>
        <td class="right"><b>${i.progress}%</b> (+${i.monthlyRate}%/mo)</td>
        <td>${i.paused ? `<span class="gl-badge warn">${escapeHtml(i.pauseReason || t("Paused"))}</span>` : `<span class="gl-badge accent">${t("Integrating")}</span>`}</td>
        <td><button type="button" class="gl-btn-xs" data-gl-action="cancelIntegration" data-overlord-id="${i.overlordId}" data-subject-id="${i.subjectId}">${t("Cancel")}</button></td>
      </tr>`
    )
    .join("");

  body.innerHTML = /* html */ `
    <div class="gl-panel gl-table-wrap">
      <b>${t("Administrative Capacity & Reach")} (${adminRows.length})</b>
      <table class="gl-table" style="margin-top:0.3em">
        <thead><tr>
          <th data-gl-sort="name">${t("Realm")}</th>
          <th data-gl-sort="structureLabel">${t("Structure")}</th>
          <th class="right" data-gl-sort="capacity">${t("Capacity")}</th>
          <th class="right" data-gl-sort="sprawl">${t("Sprawl")}</th>
          <th class="right" data-gl-sort="ratioPct">${t("Ratio")}</th>
          <th class="right" data-gl-sort="overextensionPct">${t("Overextension")}</th>
          <th class="right" data-gl-sort="sprawlSavedPct">${t("Sprawl Relief")}</th>
          <th class="right" data-gl-sort="avgAutonomy">${t("Avg Autonomy")}</th>
          <th class="right" data-gl-sort="corruptionPenalty">${t("Corruption")}</th>
        </tr></thead>
        <tbody>${adminHtml || `<tr><td colspan="9" class="gl-muted">${t("No realms match filter")}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="gl-panel gl-table-wrap">
      <b>${t("Active Subject Integrations")} (${data.integrations.length})</b>
      <table class="gl-table" style="margin-top:0.3em">
        <thead><tr><th>${t("Subject")}</th><th>${t("Overlord")}</th><th>${t("Tier")}</th><th class="right">${t("Progress")}</th><th>${t("Status")}</th><th>${t("Action")}</th></tr></thead>
        <tbody>${integRows || `<tr><td colspan="6" class="gl-muted">${t("No active subject integrations")}</td></tr>`}</tbody>
      </table>
    </div>`;
}

export const GovernanceLedger = {
  open,
  refresh: render
};
