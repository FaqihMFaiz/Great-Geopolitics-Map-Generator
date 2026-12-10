import { Controllers } from "@/controllers";
import { RULER_TRAIT_CATALOG } from "@/data/politics";
import { EconomySimulation, type SimulationStepResult } from "@/model/economy/simulation";
import { Diplomacy } from "@/model/political/diplomacy";
import { REGIME_FAMILY_COLORS, REGIME_FAMILY_LABELS } from "@/model/political/political-lenses-data";
import { Politics } from "@/model/political/politics";
import { Stability } from "@/model/political/stability";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { getFileName } from "@/services/io/file-name";
import { downloadReportPdf, type PdfReportBlock, type PdfReportDocument } from "@/services/io/pdf";
import type { PoliticalEventEntry, PoliticalWorldHistoryEntry, RegimeFamily } from "@/types/politics";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { zoomTo } from "@/ui/map/zoom";
import { runSimulationWithProgress } from "@/ui/sim-progress";
import { tip } from "@/ui/tooltips";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type PoliticalLedgerTab = "regimes" | "factions" | "dynasties" | "crises" | "log" | "trends";
type SortDir = "asc" | "desc";

export type PolLedgerStateRow = {
  stateId: number;
  name: string;
  color: string;
  regimeLabel: string;
  regimeFamily: RegimeFamily;
  legitimacy: number;
  legitimacyLabel: string;
  stabilityPct: number;
  adminCap: number;
  adminSprawl: number;
  adminRatio: number;
  taxEfficiencyPct: number;
  culturalPolicyLabel: string;
  dominantEstate: string;
  dominantEstateColor: string;
  dominantClout: number;
  dominantApproval: number;
  parliamentLabel: string;
  coalitionSeats: number;
  isElected: boolean;
  privilegeCount: number;
  rulerName: string;
  rulerTitle: string;
  dynasty: string;
  rulerAge: number;
  traitsText: string;
  successionLabel: string;
  heirOrElection: string;
  avgUnrest: number;
  maxSeparatism: number;
  activeCrisisLabel: string;
  hasActiveCrisis: boolean;
  hasSuccessionCrisis: boolean;
  status: string;
};

export type PolLedgerDynastyGroup = {
  dynasty: string;
  count: number;
  members: { stateId: number; name: string; color: string; rulerTitle: string; rulerName: string }[];
};

export type PolLedgerCrisisRow = {
  stateId: number;
  stateName: string;
  color: string;
  kind: "political" | "succession";
  label: string;
  monthsRemaining: number;
  legitimacyDrag: number;
  canConcede: boolean;
};

export type PolLedgerHotspotRow = {
  provinceId: number;
  name: string;
  stateId: number;
  stateName: string;
  color: string;
  x?: number;
  y?: number;
  majorityCultureName: string;
  kinshipTier: number;
  autonomous: boolean;
  unrest: number;
  separatism: number;
  drivers: string[];
};

export type PoliticalLedgerData = {
  cycle: number;
  months: number;
  autoShocks: boolean;
  allowSecessions: boolean;
  allowAiWars: boolean;
  allowBorderChanges: boolean;
  stateCount: number;
  avgLegitimacy: number;
  avgUnrest: number;
  activeCrisisCount: number;
  sharedDynastyCount: number;
  regimeCounts: { family: RegimeFamily; label: string; color: string; count: number }[];
  states: PolLedgerStateRow[];
  dynasties: PolLedgerDynastyGroup[];
  crises: PolLedgerCrisisRow[];
  hotspots: PolLedgerHotspotRow[];
  log: PoliticalEventEntry[];
  trends: PoliticalWorldHistoryEntry[];
};

const dialogId = "politicalLedger";

const STYLE = /* css */ `
  #${dialogId} { display: flex; flex-direction: column; gap: 0.45em; width: 100%; max-width: 100%; min-width: 0; overflow: hidden !important; box-sizing: border-box; padding: 0.55em 0.75em; }
  #${dialogId} * { box-sizing: border-box; }
  #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
  #${dialogId} .pl-bar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding: 0.4em 0.55em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .pl-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.32em; min-width: 0; }
  #${dialogId} .pl-kpis { flex: 0 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.35em; }
  #${dialogId} .pl-kpi { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.32em 0.5em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .pl-kpi-label { font-size: 0.78em; opacity: 0.78; }
  #${dialogId} .pl-kpi-val { font-size: 1.02em; font-weight: 700; font-variant-numeric: tabular-nums; }
  #${dialogId} .pl-tabs { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.35em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; }
  #${dialogId} .pl-tab-list { display: flex; flex-wrap: wrap; gap: 0.25em; }
  #${dialogId} .pl-tab { padding: 0.3em 0.65em; border-radius: 5px 5px 0 0; cursor: pointer; font-weight: 600; font-size: 0.88em; }
  #${dialogId} .pl-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
  #${dialogId} .pl-toggle { display: inline-flex; align-items: center; gap: 0.28em; font-size: 0.86em; padding: 0.14em 0.48em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; background: var(--ui-input-bg, rgba(255,255,255,0.7)); }
  #${dialogId} .pl-body { flex: 1 1 auto; min-height: 0; max-height: min(58vh, calc(100vh - 235px)); overflow: auto; scrollbar-width: thin; display: flex; flex-direction: column; gap: 0.5em; }
  #${dialogId} .pl-body::-webkit-scrollbar, #${dialogId} .pl-table-wrap::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  #${dialogId} .pl-body::-webkit-scrollbar-thumb, #${dialogId} .pl-table-wrap::-webkit-scrollbar-thumb { background: #aaa; border-radius: 6px; }
  #${dialogId} .pl-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.48em 0.58em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .pl-badges { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.25em; }
  #${dialogId} .pl-badge { display: inline-flex; align-items: center; gap: 0.24em; padding: 0.1em 0.44em; border-radius: 4px; font-size: 0.82em; background: var(--ui-surface-subtle, #eaeaea); line-height: 1.3; }
  #${dialogId} .pl-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .pl-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .pl-table-wrap { width: 100%; overflow: auto; scrollbar-width: thin; }
  #${dialogId} .pl-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.85em; }
  #${dialogId} .pl-table thead th { position: sticky; top: 0; z-index: 1; background: var(--ui-table-head, #eef1f5); color: var(--ui-text, inherit); white-space: nowrap; padding: 0.32em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); text-align: left; cursor: pointer; user-select: none; }
  #${dialogId} .pl-table thead th:hover { filter: brightness(0.95); }
  #${dialogId} .pl-table tbody td { padding: 0.26em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); vertical-align: middle; }
  #${dialogId} .pl-table tbody tr:nth-child(even) { background: var(--ui-table-zebra, rgba(15,23,42,0.022)); }
  #${dialogId} .pl-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.1)); }
  #${dialogId} .pl-table th.right, #${dialogId} .pl-table td.right { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #${dialogId} .pl-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.28em; vertical-align: middle; flex-shrink: 0; }
  #${dialogId} .pl-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline dotted; text-align: left; }
  #${dialogId} .pl-btn-xs { padding: 0.08em 0.38em; font-size: 0.88em; }
  #${dialogId} .pl-search { min-width: 11em; max-width: 16em; }
  #${dialogId} .pl-sparks { display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: 0.5em; }
  #${dialogId} .pl-spark-card { border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; padding: 0.45em 0.55em; }
  #${dialogId} .pl-spark-head { display: flex; justify-content: space-between; font-size: 0.86em; margin-bottom: 0.25em; }
  #${dialogId} svg.pl-spark { width: 100%; height: 38px; display: block; }
  #${dialogId} .pl-muted { opacity: 0.72; font-style: italic; }
`;

function csvEscape(cell: string | number): string {
  const s = String(cell ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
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
  return `<svg class="pl-spark" viewBox="0 0 140 34" preserveAspectRatio="none"><polyline fill="none" stroke="${escapeHtml(stroke)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
}

export function buildPoliticalLedgerData(): PoliticalLedgerData {
  const { cycle, months } = EconomySimulation.getClock();
  const autoShocks = EconomySimulation.isAutoShocks?.() ?? true;
  const allowSecessions = Politics.isAllowSecessions?.() ?? true;
  const allowAiWars = Diplomacy.isAllowAiWars?.() ?? true;
  const allowBorderChanges = Diplomacy.isAllowBorderChanges?.() ?? true;

  const states: PolLedgerStateRow[] = [];
  const familyMap = new Map<RegimeFamily, number>();
  const dynastyMap = new Map<string, PolLedgerDynastyGroup["members"]>();
  const crises: PolLedgerCrisisRow[] = [];
  const hotspots: PolLedgerHotspotRow[] = [];

  for (const state of pack.states ?? []) {
    if (!state?.i || state.removed) continue;
    const snap = Politics.analyze(state.i);
    if (!snap) continue;

    const stateName = state.fullName || state.name;
    const color = state.color || "#ccc";
    const stabPct = Math.round((Stability.get(state.i)?.stability ?? 0.5) * 100);
    familyMap.set(snap.regimeFamily, (familyMap.get(snap.regimeFamily) || 0) + 1);

    const hasActiveCrisis = Boolean(snap.activeCrisis);
    const hasSuccessionCrisis = Boolean(snap.successionCrisis?.active);
    const activeCrisisLabel = snap.activeCrisis?.label ?? (hasSuccessionCrisis ? t("Succession Crisis") : "");

    const traitsText = snap.ruler.traits.map(id => RULER_TRAIT_CATALOG[id]?.label() || id).join(", ") || "—";
    const heirOrElection =
      snap.nextElectionMonths !== null
        ? t("Election {{m}}m", { m: snap.nextElectionMonths })
        : snap.heir
          ? `${snap.heir.name} (${snap.heir.age}y)`
          : "—";

    const status = hasActiveCrisis
      ? snap.activeCrisis!.label
      : hasSuccessionCrisis
        ? t("Succession Crisis")
        : snap.avgUnrest >= 55
          ? t("Restive")
          : snap.admin.overextension > 0
            ? t("Overextended")
            : t("Stable");

    states.push({
      stateId: state.i,
      name: stateName,
      color,
      regimeLabel: snap.regimeLabel,
      regimeFamily: snap.regimeFamily,
      legitimacy: snap.legitimacy.total,
      legitimacyLabel: snap.legitimacy.label,
      stabilityPct: stabPct,
      adminCap: snap.admin.capacity,
      adminSprawl: snap.admin.sprawl,
      adminRatio: snap.admin.ratio,
      taxEfficiencyPct: Math.round(snap.taxEfficiency * 100),
      culturalPolicyLabel: snap.culturalPolicyLabel,
      dominantEstate: snap.dominantEstate.shortLabel,
      dominantEstateColor: snap.dominantEstate.color,
      dominantClout: snap.dominantEstate.clout,
      dominantApproval: snap.dominantEstate.approval,
      parliamentLabel: snap.parliament.isElected ? snap.parliament.chamberLabel : t("None"),
      coalitionSeats: snap.parliament.coalitionSeats,
      isElected: snap.parliament.isElected,
      privilegeCount: snap.privileges.length,
      rulerName: snap.ruler.name,
      rulerTitle: snap.ruler.title,
      dynasty: snap.ruler.dynasty || "",
      rulerAge: snap.ruler.age,
      traitsText,
      successionLabel: snap.successionLabel,
      heirOrElection,
      avgUnrest: snap.avgUnrest,
      maxSeparatism: snap.maxSeparatism,
      activeCrisisLabel,
      hasActiveCrisis,
      hasSuccessionCrisis,
      status
    });

    if (snap.ruler.dynasty) {
      const list = dynastyMap.get(snap.ruler.dynasty) ?? [];
      list.push({
        stateId: state.i,
        name: stateName,
        color,
        rulerTitle: snap.ruler.title,
        rulerName: snap.ruler.name
      });
      dynastyMap.set(snap.ruler.dynasty, list);
    }

    if (snap.activeCrisis) {
      crises.push({
        stateId: state.i,
        stateName,
        color,
        kind: "political",
        label: snap.activeCrisis.label,
        monthsRemaining: Math.max(0, Math.round(snap.activeCrisis.monthsRemaining)),
        legitimacyDrag: snap.activeCrisis.legitimacyDrag,
        canConcede: true
      });
    }
    if (snap.successionCrisis?.active) {
      crises.push({
        stateId: state.i,
        stateName,
        color,
        kind: "succession",
        label: t("Claimant {{name}}", { name: snap.successionCrisis.claimantName }),
        monthsRemaining: Math.max(0, Math.round(snap.successionCrisis.monthsRemaining)),
        legitimacyDrag: snap.successionCrisis.legitimacyDrag,
        canConcede: false
      });
    }

    for (const p of snap.provinceUnrest) {
      if (p.isCapitalProvince) continue;
      if (p.unrest >= 25 || p.separatism > 0) {
        hotspots.push({
          provinceId: p.provinceId,
          name: p.name,
          stateId: state.i,
          stateName,
          color,
          x: p.x,
          y: p.y,
          majorityCultureName: p.majorityCultureName,
          kinshipTier: p.kinshipTier,
          autonomous: p.autonomous,
          unrest: p.unrest,
          separatism: p.separatism,
          drivers: p.drivers
        });
      }
    }
  }

  states.sort((a, b) => b.legitimacy - a.legitimacy || b.stabilityPct - a.stabilityPct);

  const dynasties: PolLedgerDynastyGroup[] = Array.from(dynastyMap.entries())
    .filter(([, members]) => members.length >= 2)
    .map(([dynasty, members]) => ({ dynasty, count: members.length, members }))
    .sort((a, b) => b.count - a.count || a.dynasty.localeCompare(b.dynasty));

  hotspots.sort((a, b) => b.separatism - a.separatism || b.unrest - a.unrest);

  const regimeCounts = Array.from(familyMap.entries())
    .map(([family, count]) => ({
      family,
      label: REGIME_FAMILY_LABELS[family](),
      color: REGIME_FAMILY_COLORS[family],
      count
    }))
    .sort((a, b) => b.count - a.count);

  const n = states.length;
  const avgLegitimacy = n ? Math.round(states.reduce((s, r) => s + r.legitimacy, 0) / n) : 0;
  const avgUnrest = n ? Math.round(states.reduce((s, r) => s + r.avgUnrest, 0) / n) : 0;

  return {
    cycle,
    months,
    autoShocks,
    allowSecessions,
    allowAiWars,
    allowBorderChanges,
    stateCount: n,
    avgLegitimacy,
    avgUnrest,
    activeCrisisCount: crises.length,
    sharedDynastyCount: dynasties.length,
    regimeCounts,
    states,
    dynasties,
    crises,
    hotspots: hotspots.slice(0, 60),
    log: pack.states?.[0]?.politics?.politicalLog ?? [],
    trends: pack.states?.[0]?.politics?.worldHistory ?? []
  };
}

export function buildPoliticalLedgerCsv(data: PoliticalLedgerData, tab: PoliticalLedgerTab): string {
  const rows: (string | number)[][] = [];
  if (tab === "regimes") {
    rows.push([
      "State",
      "Regime",
      "Legitimacy",
      "Stability %",
      "Admin Ratio",
      "Tax Efficiency %",
      "Cultural Policy",
      "Avg Unrest",
      "Max Separatism %",
      "Status"
    ]);
    for (const s of data.states) {
      rows.push([
        s.name,
        s.regimeLabel,
        s.legitimacy,
        s.stabilityPct,
        s.adminRatio,
        s.taxEfficiencyPct,
        s.culturalPolicyLabel,
        s.avgUnrest,
        s.maxSeparatism,
        s.status
      ]);
    }
  } else if (tab === "factions") {
    rows.push(["State", "Dominant Estate", "Clout %", "Approval", "Parliament", "Coalition Seats", "Privileges"]);
    for (const s of data.states) {
      rows.push([
        s.name,
        s.dominantEstate,
        s.dominantClout,
        s.dominantApproval,
        s.parliamentLabel,
        s.isElected ? s.coalitionSeats : 0,
        s.privilegeCount
      ]);
    }
  } else if (tab === "dynasties") {
    rows.push(["State", "Title", "Ruler", "Age", "Dynasty", "Traits", "Succession Law", "Heir / Next Election"]);
    for (const s of data.states) {
      rows.push([
        s.name,
        s.rulerTitle,
        s.rulerName,
        s.rulerAge,
        s.dynasty || "—",
        s.traitsText,
        s.successionLabel,
        s.heirOrElection
      ]);
    }
  } else if (tab === "crises") {
    rows.push(["Province", "State", "Culture", "Status", "Unrest", "Separatism %", "Key Drivers"]);
    for (const h of data.hotspots) {
      rows.push([
        h.name,
        h.stateName,
        h.majorityCultureName,
        h.autonomous ? "Autonomous" : "Core",
        h.unrest,
        h.separatism,
        h.drivers.join("; ")
      ]);
    }
  } else if (tab === "log") {
    rows.push(["Cycle", "Kind", "Headline", "Detail"]);
    for (const ev of data.log) {
      rows.push([ev.cycle, ev.kind, ev.headline, ev.detail]);
    }
  } else {
    rows.push(["Cycle", "States", "Avg Legitimacy", "Avg Unrest", "Active Crises", "Cumulative Secessions"]);
    for (const r of data.trends) {
      rows.push([r.cycle, r.stateCount, r.avgLegitimacy, r.avgUnrest, r.activeCrises, r.secessionsTotal]);
    }
  }
  return rows.map(line => line.map(csvEscape).join(",")).join("\r\n");
}

export function buildPoliticalLedgerPdfDocument(data: PoliticalLedgerData): PdfReportDocument {
  const blocks: PdfReportBlock[] = [
    {
      type: "kpis",
      items: [
        { label: t("Active States"), value: String(data.stateCount), tone: "accent" },
        {
          label: t("Avg Legitimacy"),
          value: `${data.avgLegitimacy}/100`,
          tone: data.avgLegitimacy < 45 ? "negative" : "positive"
        },
        {
          label: t("Avg Provincial Unrest"),
          value: `${data.avgUnrest}/100`,
          tone: data.avgUnrest >= 45 ? "negative" : "neutral"
        },
        {
          label: t("Active Crises"),
          value: String(data.activeCrisisCount),
          tone: data.activeCrisisCount > 0 ? "negative" : "neutral"
        },
        { label: t("Shared Dynasties"), value: String(data.sharedDynastyCount), tone: "neutral" }
      ]
    },
    {
      type: "bars",
      title: t("World Regime Distribution"),
      items: data.regimeCounts.map(r => ({
        label: r.label,
        valueText: `${r.count} ${t("states")}`,
        share: data.stateCount > 0 ? r.count / data.stateCount : 0,
        color: r.color
      }))
    }
  ];

  if (data.trends.length >= 2) {
    const latest = data.trends.at(-1)!;
    blocks.push({
      type: "sparklines",
      title: t("World Political Trends"),
      items: [
        {
          label: t("Avg Legitimacy"),
          value: `${latest.avgLegitimacy}`,
          values: data.trends.map(t => t.avgLegitimacy),
          color: "#1d7a74"
        },
        {
          label: t("Avg Unrest"),
          value: `${latest.avgUnrest}`,
          values: data.trends.map(t => t.avgUnrest),
          color: "#c92a2a"
        },
        {
          label: t("Active Crises"),
          value: String(latest.activeCrises),
          values: data.trends.map(t => t.activeCrises),
          color: "#d97706"
        },
        {
          label: t("Total Secessions"),
          value: String(latest.secessionsTotal),
          values: data.trends.map(t => t.secessionsTotal),
          color: "#7b4ca0"
        }
      ]
    });
  }

  blocks.push(
    {
      type: "table",
      title: t("Regimes, Legitimacy & Stability Ranking"),
      columns: [
        { label: t("State"), weight: 1.5 },
        { label: t("Regime"), weight: 1.35 },
        { label: t("Legitimacy"), weight: 0.75, align: "right" },
        { label: t("Stability"), weight: 0.7, align: "right" },
        { label: t("Avg Unrest"), weight: 0.7, align: "right" },
        { label: t("Max Sep."), weight: 0.7, align: "right" },
        { label: t("Cultural Policy"), weight: 1.1 },
        { label: t("Status"), weight: 1.0 }
      ],
      rows: data.states.map(s => [
        s.name,
        `${s.regimeLabel} (${s.legitimacyLabel})`,
        `${s.legitimacy}/100`,
        `${s.stabilityPct}%`,
        `${s.avgUnrest}/100`,
        `${s.maxSeparatism}%`,
        s.culturalPolicyLabel,
        s.status
      ])
    },
    {
      type: "table",
      title: t("Factions, Estates & Administration"),
      columns: [
        { label: t("State"), weight: 1.45 },
        { label: t("Dominant Estate"), weight: 1.25 },
        { label: t("Clout"), weight: 0.6, align: "right" },
        { label: t("Approval"), weight: 0.65, align: "right" },
        { label: t("Parliament"), weight: 1.1 },
        { label: t("Coalition"), weight: 0.7, align: "right" },
        { label: t("Privileges"), weight: 0.65, align: "right" },
        { label: t("Admin Cap / Sprawl"), weight: 1.1, align: "right" },
        { label: t("Tax Eff."), weight: 0.65, align: "right" }
      ],
      rows: data.states.map(s => [
        s.name,
        s.dominantEstate,
        `${s.dominantClout}%`,
        `${s.dominantApproval}/100`,
        s.parliamentLabel,
        s.isElected ? `${s.coalitionSeats}%` : "-",
        String(s.privilegeCount),
        `${s.adminCap}/${s.adminSprawl} (${s.adminRatio}x)`,
        `${s.taxEfficiencyPct}%`
      ])
    },
    {
      type: "table",
      title: t("Rulers, Dynasties & Succession"),
      columns: [
        { label: t("State"), weight: 1.4 },
        { label: t("Ruler"), weight: 1.4 },
        { label: t("Dynasty"), weight: 1.05 },
        { label: t("Age"), weight: 0.5, align: "right" },
        { label: t("Traits"), weight: 1.4 },
        { label: t("Succession Law"), weight: 1.15 },
        { label: t("Heir / Next Election"), weight: 1.4 }
      ],
      rows: data.states.map(s => [
        s.name,
        `${s.rulerTitle} ${s.rulerName}`,
        s.dynasty || "-",
        String(Math.floor(s.rulerAge)),
        s.traitsText || "-",
        s.successionLabel,
        s.heirOrElection
      ])
    }
  );

  if (data.dynasties.length) {
    blocks.push({
      type: "table",
      title: t("Ruling Houses & Shared Dynasties"),
      columns: [
        { label: t("Dynasty"), weight: 1.3 },
        { label: t("Realms"), weight: 0.6, align: "right" },
        { label: t("Thrones & Rulers"), weight: 3.4 }
      ],
      rows: data.dynasties.map(d => [
        d.dynasty,
        String(d.count),
        d.members.map(m => `${m.name} (${m.rulerTitle} ${m.rulerName})`).join(", ")
      ])
    });
  }

  if (data.crises.length) {
    blocks.push({
      type: "table",
      title: t("Active Political & Succession Crises"),
      columns: [
        { label: t("State"), weight: 1.5 },
        { label: t("Kind"), weight: 0.9 },
        { label: t("Crisis"), weight: 1.8 },
        { label: t("Remaining"), weight: 0.85, align: "right" },
        { label: t("Legitimacy Drag"), weight: 0.9, align: "right" }
      ],
      rows: data.crises.map(c => [
        c.stateName,
        c.kind === "succession" ? t("Succession") : t("Political"),
        c.label,
        `${c.monthsRemaining}m`,
        `-${c.legitimacyDrag}`
      ])
    });
  }

  if (data.hotspots.length) {
    blocks.push({
      type: "table",
      title: t("Provincial Separatism & Unrest Flashpoints"),
      columns: [
        { label: t("Province"), weight: 1.3 },
        { label: t("State"), weight: 1.4 },
        { label: t("Culture"), weight: 1.0 },
        { label: t("Status"), weight: 0.85 },
        { label: t("Unrest"), weight: 0.7, align: "right" },
        { label: t("Separatism"), weight: 0.75, align: "right" },
        { label: t("Drivers"), weight: 1.8 }
      ],
      rows: data.hotspots.map(h => [
        h.name,
        h.stateName,
        h.majorityCultureName,
        h.autonomous ? t("Autonomous") : t("Core"),
        `${h.unrest}/100`,
        `${h.separatism}%`,
        h.drivers.join(" · ") || "-"
      ])
    });
  }

  if (data.log.length) {
    blocks.push({
      type: "table",
      title: t("World Political Chronicle"),
      columns: [
        { label: t("Cycle"), weight: 0.6, align: "right" },
        { label: t("State"), weight: 1.2 },
        { label: t("Event"), weight: 0.9 },
        { label: t("Headline"), weight: 1.5 },
        { label: t("Detail"), weight: 2.0 }
      ],
      rows: data.log.map(ev => [
        `#${ev.cycle}`,
        pack.states?.[ev.stateId]?.name || `#${ev.stateId}`,
        ev.kind,
        ev.headline,
        ev.detail
      ])
    });
  }

  if (data.trends.length) {
    blocks.push({
      type: "table",
      title: t("World Political History by Cycle"),
      columns: [
        { label: t("Cycle"), weight: 0.7, align: "right" },
        { label: t("States"), weight: 0.7, align: "right" },
        { label: t("Avg Legitimacy"), weight: 0.95, align: "right" },
        { label: t("Avg Unrest"), weight: 0.9, align: "right" },
        { label: t("Active Crises"), weight: 0.9, align: "right" },
        { label: t("Total Secessions"), weight: 0.95, align: "right" }
      ],
      rows: data.trends.map(tr => [
        `#${tr.cycle}`,
        String(tr.stateCount),
        `${tr.avgLegitimacy}/100`,
        `${tr.avgUnrest}/100`,
        String(tr.activeCrises),
        String(tr.secessionsTotal)
      ])
    });
  }

  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;
  return {
    title: t("Global Political Ledger"),
    kicker: t("World Governance, Dynasties & Crises Report"),
    subtitle: `${t("Cycle")} #${data.cycle} · ${t("{{y}}y {{m}}m", { y: years, m: remM })}`,
    metaRight: `${data.stateCount} ${t("States")}`,
    orientation: "landscape",
    footerLeft: t("Global Political Ledger — World Summary"),
    blocks
  };
}

let activeTab: PoliticalLedgerTab = "regimes";
let searchTerm = "";
const sortState: Record<"regimes" | "factions", { key: keyof PolLedgerStateRow; dir: SortDir }> = {
  regimes: { key: "legitimacy", dir: "desc" },
  factions: { key: "dominantClout", dir: "desc" }
};

function afterSimStep(res: SimulationStepResult): void {
  if (res.secessions?.length) {
    const polLayers = (["states", "borders", "provinces", "labels", "burgIcons", "emblems"] as const).filter(id =>
      Layers.isOn(id)
    );
    if (polLayers.length) {
      try {
        Layers.draw(...polLayers);
      } catch {
        // headless guard
      }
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
  const secNote = res.secessions?.length ? ` · ${res.secessions.length} ${t("secession(s)")}` : "";
  const crisisNote = res.politicalCrises?.length ? ` · ${res.politicalCrises.length} ${t("political crisis(es)")}` : "";
  tip(`${msg}${secNote}${crisisNote}`, false, res.secessions?.length ? "warn" : "success", 3200);
}

function getFilteredSorted(data: PoliticalLedgerData) {
  const q = searchTerm.trim().toLowerCase();
  const cmp = (a: unknown, b: unknown, dir: SortDir) => {
    const d = dir === "asc" ? 1 : -1;
    if (typeof a === "number" && typeof b === "number") return (a - b) * d;
    return String(a ?? "").localeCompare(String(b ?? "")) * d;
  };

  const stateRows = data.states
    .filter(
      r =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.regimeLabel.toLowerCase().includes(q) ||
        r.dynasty.toLowerCase().includes(q) ||
        r.dominantEstate.toLowerCase().includes(q) ||
        r.rulerName.toLowerCase().includes(q)
    )
    .sort((a, b) => {
      const cfg = activeTab === "factions" ? sortState.factions : sortState.regimes;
      return cmp(a[cfg.key], b[cfg.key], cfg.dir);
    });

  const dynasties = data.dynasties.filter(
    d => !q || d.dynasty.toLowerCase().includes(q) || d.members.some(m => m.name.toLowerCase().includes(q))
  );
  const crises = data.crises.filter(
    c => !q || c.stateName.toLowerCase().includes(q) || c.label.toLowerCase().includes(q)
  );
  const hotspots = data.hotspots.filter(
    h =>
      !q ||
      h.name.toLowerCase().includes(q) ||
      h.stateName.toLowerCase().includes(q) ||
      h.majorityCultureName.toLowerCase().includes(q)
  );
  const log = data.log.filter(ev => !q || ev.headline.toLowerCase().includes(q) || ev.detail.toLowerCase().includes(q));

  return { stateRows, dynasties, crises, hotspots, log };
}

function open(tab: PoliticalLedgerTab = "regimes"): void {
  activeTab = tab;
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Bar" class="pl-bar"></div><div id="${dialogId}Kpis" class="pl-kpis"></div><div id="${dialogId}Tabs" class="pl-tabs"></div><div id="${dialogId}Body" class="pl-body"></div></div>`
  );
  wireEvents(ensureEl(dialogId));
  render();

  Dialog.open(dialogId, {
    title: t("Global Political Ledger"),
    width: "min(70em, calc(100vw - 32px))",
    minWidth: 460,
    maxWidth: Math.max(460, window.innerWidth - 20),
    maxHeight: Math.max(440, window.innerHeight - 36),
    resizable: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: () => Dialog.destroy(dialogId)
  });
}

function wireEvents(host: HTMLElement): void {
  host.addEventListener("input", event => {
    const target = event.target as HTMLElement | null;
    if (target?.id !== "plSearchInput") return;
    searchTerm = (target as HTMLInputElement).value;
    renderBody();
  });

  host.addEventListener("change", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.id === "plAutoShocks") {
      EconomySimulation.setAutoShocks((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "plAllowSecessions") {
      Politics.setAllowSecessions((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "plAllowAiWars") {
      Diplomacy.setAllowAiWars((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "plAllowBorderChanges") {
      Diplomacy.setAllowBorderChanges((target as HTMLInputElement).checked);
      refreshEditors();
    }
  });

  host.addEventListener("click", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>("[data-pl-tab]");
    if (tabBtn?.dataset.plTab) {
      activeTab = tabBtn.dataset.plTab as PoliticalLedgerTab;
      render();
      return;
    }

    const th = target.closest<HTMLElement>("th[data-pl-sort]");
    if (th?.dataset.plSort && (activeTab === "regimes" || activeTab === "factions")) {
      const key = th.dataset.plSort as keyof PolLedgerStateRow;
      const cur = sortState[activeTab];
      if (cur.key === key) cur.dir = cur.dir === "desc" ? "asc" : "desc";
      else {
        cur.key = key;
        cur.dir = "desc";
      }
      renderBody();
      return;
    }

    const act = target.closest<HTMLElement>("[data-pl-action]");
    if (!act?.dataset.plAction) return;
    const action = act.dataset.plAction;

    if (action === "simMonth") return void runSimulationWithProgress("month", res => afterSimStep(res));
    if (action === "simYear") return void runSimulationWithProgress("year", res => afterSimStep(res));
    if (action === "simFiveYears") return void runSimulationWithProgress("fiveYears", res => afterSimStep(res));
    if (action === "resetSim") {
      EconomySimulation.resetHistory();
      EconomicLenses.redraw();
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      tip(t("Simulation history reset"), false, "success", 2000);
      return;
    }
    if (action === "refresh") return void render();
    if (action === "exportCsv") {
      const data = buildPoliticalLedgerData();
      downloadFile(
        buildPoliticalLedgerCsv(data, activeTab),
        `${getFileName(`Political-Ledger-${activeTab}`)}.csv`,
        "text/csv;charset=utf-8"
      );
      return;
    }
    if (action === "exportPdf") {
      const data = buildPoliticalLedgerData();
      void downloadReportPdf("Global Political Ledger", buildPoliticalLedgerPdfDocument(data));
      tip(t("Exported PDF Global Political Ledger"), false, "success", 2200);
      return;
    }
    if (action === "inspectState" && act.dataset.id) {
      Controllers.StateOverview.open(+act.dataset.id, "politics");
      return;
    }
    if (action === "zoomProv") {
      const x = Number(act.dataset.x);
      const y = Number(act.dataset.y);
      if (Number.isFinite(x) && Number.isFinite(y)) zoomTo(x, y, 4, 900);
      return;
    }
    if (action === "concedeCrisis" && act.dataset.state) {
      Politics.resolveCrisis(+act.dataset.state);
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      render();
      tip(t("Concessions ended active crisis"), false, "success", 2000);
      return;
    }
    if (action === "suppressHotspot" && act.dataset.state && act.dataset.prov) {
      Politics.suppressUnrest(+act.dataset.state, +act.dataset.prov);
      PoliticalLenses.redraw();
      DiplomaticLenses.redraw();
      GovernanceLenses.redraw();
      refreshEditors();
      render();
      tip(t("Suppressed provincial unrest (-25% separatism)"), false, "success", 2000);
    }
  });
}

function render(): void {
  const data = buildPoliticalLedgerData();
  const bar = ensureEl(`${dialogId}Bar`);
  const kpis = ensureEl(`${dialogId}Kpis`);
  const tabs = ensureEl(`${dialogId}Tabs`);
  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;

  bar.innerHTML = /* html */ `
    <div class="pl-group">
      <b>${t("Cycle")} #${data.cycle}</b>
      <span class="pl-badge accent">${t("{{y}}y {{m}}m", { y: years, m: remM })}</span>
      <label class="pl-toggle"><input id="plAutoShocks" type="checkbox" class="native" ${data.autoShocks ? "checked" : ""}/><span>${t("Auto-roll Shocks")}</span></label>
      <label class="pl-toggle" data-tip="${t("Allow provincial separatism at 100% to spawn independent breakaway states")}"><input id="plAllowSecessions" type="checkbox" class="native" ${data.allowSecessions ? "checked" : ""}/><span>${t("Allow Secessions")}</span></label>
      <label class="pl-toggle" data-tip="${t("Allow AI realms to declare wars and spark crises during simulation ticks")}"><input id="plAllowAiWars" type="checkbox" class="native" ${data.allowAiWars ? "checked" : ""}/><span>${t("Allow AI Wars")}</span></label>
      <label class="pl-toggle" data-tip="${t("Allow victorious peace treaties to transfer occupied provinces across borders")}"><input id="plAllowBorderChanges" type="checkbox" class="native" ${data.allowBorderChanges ? "checked" : ""}/><span>${t("Allow Border Changes")}</span></label>
      <input id="plSearchInput" class="pl-search" type="search" value="${escapeHtml(searchTerm)}" placeholder="${t("Filter states, dynasties, regimes...")}"/>
    </div>
    <div class="pl-group">
      <button type="button" data-pl-action="simMonth" data-tip="${t("Advance economy & politics by 1 month")}">${t("+1 Mo")}</button>
      <button type="button" data-pl-action="simYear" data-tip="${t("Advance 4 quarterly cycles (1 year)")}">${t("+1 Yr")}</button>
      <button type="button" data-pl-action="simFiveYears" data-tip="${t("Advance 10 semi-annual cycles (5 years)")}">${t("+5 Yr")}</button>
      <button type="button" data-pl-action="resetSim" class="icon-arrows-cw" data-tip="${t("Reset simulation history")}">${t("Reset")}</button>
      <button type="button" data-pl-action="exportCsv" class="icon-download" data-tip="${t("Export active tab as CSV")}">${t("CSV")}</button>
      <button type="button" data-pl-action="exportPdf" class="icon-doc-text-inv" data-tip="${t("Export Global Political Ledger as PDF Report")}">${t("PDF")}</button>
      <button type="button" id="politicalLedgerRefresh" class="icon-cw" data-pl-action="refresh" data-tip="${t("Refresh")}"></button>
    </div>
  `;

  kpis.innerHTML = /* html */ `
    <div class="pl-kpi"><div class="pl-kpi-label">${t("Active States")}</div><div class="pl-kpi-val">${data.stateCount}</div></div>
    <div class="pl-kpi"><div class="pl-kpi-label">${t("Avg Legitimacy")}</div><div class="pl-kpi-val">${data.avgLegitimacy}/100</div></div>
    <div class="pl-kpi"><div class="pl-kpi-label">${t("Avg Provincial Unrest")}</div><div class="pl-kpi-val">${data.avgUnrest}/100</div></div>
    <div class="pl-kpi"><div class="pl-kpi-label">${t("Active Crises")}</div><div class="pl-kpi-val">${data.activeCrisisCount}</div></div>
    <div class="pl-kpi"><div class="pl-kpi-label">${t("Shared Dynasties")}</div><div class="pl-kpi-val">${data.sharedDynastyCount}</div></div>
  `;

  tabs.innerHTML = /* html */ `
    <div class="pl-tab-list">
      <button type="button" class="pl-tab ${activeTab === "regimes" ? "active" : ""}" data-pl-tab="regimes">${t("Regimes & Legitimacy")} (${data.states.length})</button>
      <button type="button" class="pl-tab ${activeTab === "factions" ? "active" : ""}" data-pl-tab="factions">${t("Factions & Parliaments")}</button>
      <button type="button" class="pl-tab ${activeTab === "dynasties" ? "active" : ""}" data-pl-tab="dynasties">${t("Dynasties & Rulers")} (${data.dynasties.length})</button>
      <button type="button" class="pl-tab ${activeTab === "crises" ? "active" : ""}" data-pl-tab="crises">${t("Crises & Unrest")} (${data.crises.length}/${data.hotspots.length})</button>
      <button type="button" class="pl-tab ${activeTab === "log" ? "active" : ""}" data-pl-tab="log">${t("Political Log")} (${data.log.length})</button>
      <button type="button" class="pl-tab ${activeTab === "trends" ? "active" : ""}" data-pl-tab="trends">${t("Trends")}</button>
    </div>
  `;

  renderBody(data);
}

function renderBody(precomputed?: PoliticalLedgerData): void {
  const data = precomputed ?? buildPoliticalLedgerData();
  const body = findEl(`${dialogId}Body`);
  if (!body) return;
  const view = getFilteredSorted(data);

  const activeSort = activeTab === "regimes" || activeTab === "factions" ? sortState[activeTab] : null;
  const th = (key: keyof PolLedgerStateRow, label: string, right = false) => {
    const arrow = activeSort?.key === key ? (activeSort.dir === "asc" ? " ▲" : " ▼") : "";
    return `<th class="${right ? "right" : ""}" data-pl-sort="${key}">${escapeHtml(label)}${arrow}</th>`;
  };

  if (activeTab === "regimes") {
    const chips = data.regimeCounts
      .map(
        r =>
          `<span class="pl-badge"><i class="pl-swatch" style="background:${escapeHtml(r.color)}"></i>${escapeHtml(r.label)}: <b>${r.count}</b></span>`
      )
      .join("");
    const rows = view.stateRows
      .map(
        (s, idx) => /* html */ `
          <tr>
            <td class="right">${idx + 1}</td>
            <td><i class="pl-swatch" style="background:${escapeHtml(s.color)}"></i><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
            <td>${escapeHtml(s.regimeLabel)}</td>
            <td class="right"><b>${s.legitimacy}</b>/100</td>
            <td class="right">${s.stabilityPct}%</td>
            <td class="right">${rn(s.adminRatio, 2)}×</td>
            <td class="right">${s.taxEfficiencyPct}%</td>
            <td>${escapeHtml(s.culturalPolicyLabel)}</td>
            <td class="right">${s.avgUnrest}/100</td>
            <td><span class="pl-badge ${s.hasActiveCrisis || s.hasSuccessionCrisis ? "warn" : ""}">${escapeHtml(s.status)}</span></td>
          </tr>
        `
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="pl-panel"><b>${t("Regime Families")}</b><div class="pl-badges">${chips}</div></div>
      <div class="pl-panel pl-table-wrap">
        <table class="pl-table">
          <thead><tr><th class="right">#</th>${th("name", t("State"))}${th("regimeLabel", t("Regime"))}${th("legitimacy", t("Legitimacy"), true)}${th("stabilityPct", t("Stability"), true)}${th("adminRatio", t("Admin Ratio"), true)}${th("taxEfficiencyPct", t("Tax Eff."), true)}${th("culturalPolicyLabel", t("Cultural Policy"))}${th("avgUnrest", t("Avg Unrest"), true)}<th>${t("Status")}</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="10" class="pl-muted">${t("No matching states")}</td></tr>`}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (activeTab === "factions") {
    const rows = view.stateRows
      .map(
        s => /* html */ `
          <tr>
            <td><i class="pl-swatch" style="background:${escapeHtml(s.color)}"></i><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
            <td><i class="pl-swatch" style="background:${escapeHtml(s.dominantEstateColor)}"></i>${escapeHtml(s.dominantEstate)}</td>
            <td class="right"><b>${rn(s.dominantClout, 1)}%</b></td>
            <td class="right">${s.dominantApproval}/100</td>
            <td>${escapeHtml(s.parliamentLabel)}</td>
            <td class="right">${s.isElected ? `${s.coalitionSeats}/100` : "—"}</td>
            <td class="right">${s.privilegeCount}</td>
          </tr>
        `
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="pl-panel pl-table-wrap">
        <table class="pl-table">
          <thead><tr>${th("name", t("State"))}${th("dominantEstate", t("Dominant Estate"))}${th("dominantClout", t("Clout"), true)}${th("dominantApproval", t("Approval"), true)}${th("parliamentLabel", t("Legislature"))}${th("coalitionSeats", t("Coalition"), true)}${th("privilegeCount", t("Charters"), true)}</tr></thead>
          <tbody>${rows || `<tr><td colspan="7" class="pl-muted">${t("No matching states")}</td></tr>`}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (activeTab === "dynasties") {
    const dynastyCards = view.dynasties.length
      ? view.dynasties
          .map(d => {
            const members = d.members
              .map(
                m =>
                  `<button type="button" class="pl-badge accent pl-link" data-pl-action="inspectState" data-id="${m.stateId}"><i class="pl-swatch" style="background:${escapeHtml(m.color)}"></i>${escapeHtml(m.name)} (${escapeHtml(m.rulerTitle)} ${escapeHtml(m.rulerName)})</button>`
              )
              .join("");
            return `<div class="pl-panel"><b>${escapeHtml(d.dynasty)}</b> (${d.count} ${t("realms")})<div class="pl-badges">${members}</div></div>`;
          })
          .join("")
      : `<div class="pl-panel pl-muted">${t("No cross-state shared dynasties")}</div>`;

    const rulerRows = view.stateRows
      .map(
        s => /* html */ `
          <tr>
            <td><i class="pl-swatch" style="background:${escapeHtml(s.color)}"></i><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
            <td>${escapeHtml(s.rulerTitle)} ${escapeHtml(s.rulerName)} (${s.rulerAge})</td>
            <td>${escapeHtml(s.dynasty || "—")}</td>
            <td>${escapeHtml(s.traitsText)}</td>
            <td>${escapeHtml(s.successionLabel)}</td>
            <td>${escapeHtml(s.heirOrElection)}</td>
          </tr>
        `
      )
      .join("");

    body.innerHTML = /* html */ `
      ${dynastyCards}
      <div class="pl-panel pl-table-wrap">
        <table class="pl-table">
          <thead><tr><th>${t("State")}</th><th>${t("Head of State")}</th><th>${t("Dynasty")}</th><th>${t("Traits")}</th><th>${t("Succession")}</th><th>${t("Heir / Term")}</th></tr></thead>
          <tbody>${rulerRows}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (activeTab === "crises") {
    const crisisRows = view.crises
      .map(
        c => /* html */ `
          <tr>
            <td><i class="pl-swatch" style="background:${escapeHtml(c.color)}"></i><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${c.stateId}">${escapeHtml(c.stateName)}</button></td>
            <td><span class="pl-badge warn">${escapeHtml(c.label)}</span></td>
            <td class="right">${c.monthsRemaining}m</td>
            <td class="right">-${c.legitimacyDrag}</td>
            <td class="right">${c.canConcede ? `<button type="button" class="pl-btn-xs" data-pl-action="concedeCrisis" data-state="${c.stateId}">${t("Concede")}</button>` : t("In Progress")}</td>
          </tr>
        `
      )
      .join("");

    const hotspotRows = view.hotspots
      .map(h => {
        const provBtn =
          h.x != null && h.y != null
            ? `<button type="button" class="pl-link" data-pl-action="zoomProv" data-x="${h.x}" data-y="${h.y}">${escapeHtml(h.name)}</button>`
            : escapeHtml(h.name);
        return /* html */ `
          <tr>
            <td>${provBtn}</td>
            <td><i class="pl-swatch" style="background:${escapeHtml(h.color)}"></i><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${h.stateId}">${escapeHtml(h.stateName)}</button></td>
            <td>${escapeHtml(h.majorityCultureName)}</td>
            <td>${h.autonomous ? t("Autonomous") : t("Core")}</td>
            <td class="right">${h.unrest}/100</td>
            <td class="right"><b>${h.separatism}%</b></td>
            <td>${escapeHtml(h.drivers.join(" · "))}</td>
            <td class="right"><button type="button" class="pl-btn-xs" data-pl-action="suppressHotspot" data-state="${h.stateId}" data-prov="${h.provinceId}">${t("Suppress")}</button></td>
          </tr>
        `;
      })
      .join("");

    body.innerHTML = /* html */ `
      <div class="pl-panel pl-table-wrap">
        <b>${t("Active State Crises")} (${view.crises.length})</b>
        <table class="pl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("State")}</th><th>${t("Crisis")}</th><th class="right">${t("Duration")}</th><th class="right">${t("Legit. Drag")}</th><th class="right">${t("Action")}</th></tr></thead>
          <tbody>${crisisRows || `<tr><td colspan="5" class="pl-muted">${t("No active state or succession crises")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="pl-panel pl-table-wrap">
        <b>${t("Provincial Unrest & Separatism Flashpoints")} (${view.hotspots.length})</b>
        <table class="pl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("Province")}</th><th>${t("State")}</th><th>${t("Culture")}</th><th>${t("Status")}</th><th class="right">${t("Unrest")}</th><th class="right">${t("Separatism")}</th><th>${t("Drivers")}</th><th class="right">${t("Action")}</th></tr></thead>
          <tbody>${hotspotRows || `<tr><td colspan="8" class="pl-muted">${t("No provinces above unrest threshold")}</td></tr>`}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (activeTab === "log") {
    const logRows = view.log
      .map(
        ev => /* html */ `
          <tr>
            <td class="right">#${ev.cycle}</td>
            <td><span class="pl-badge">${escapeHtml(ev.kind)}</span></td>
            <td><button type="button" class="pl-link" data-pl-action="inspectState" data-id="${ev.stateId}"><b>${escapeHtml(ev.headline)}</b></button></td>
            <td>${escapeHtml(ev.detail)}</td>
          </tr>
        `
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="pl-panel pl-table-wrap">
        <table class="pl-table">
          <thead><tr><th class="right">${t("Cycle")}</th><th>${t("Event")}</th><th>${t("Headline")}</th><th>${t("Details")}</th></tr></thead>
          <tbody>${logRows || `<tr><td colspan="4" class="pl-muted">${t("Advance simulation cycles to record elections, successions, assimilation, crises, and secessions")}</td></tr>`}</tbody>
        </table>
      </div>
    `;
    return;
  }

  if (data.trends.length < 2) {
    body.innerHTML = `<div class="pl-panel pl-muted">${t("Simulate at least 2 cycles to plot world political trends")}</div>`;
    return;
  }

  const series = [
    {
      label: t("Avg Legitimacy"),
      vals: data.trends.map(r => r.avgLegitimacy),
      color: "#1d7a74",
      fmt: (v: number) => `${rn(v, 1)}`
    },
    {
      label: t("Avg Provincial Unrest"),
      vals: data.trends.map(r => r.avgUnrest),
      color: "#c92a2a",
      fmt: (v: number) => `${rn(v, 1)}`
    },
    {
      label: t("Active Crises"),
      vals: data.trends.map(r => r.activeCrises),
      color: "#d97706",
      fmt: (v: number) => `${Math.round(v)}`
    },
    {
      label: t("Cumulative Secessions"),
      vals: data.trends.map(r => r.secessionsTotal),
      color: "#7b4ca0",
      fmt: (v: number) => `${Math.round(v)}`
    }
  ];
  const cards = series
    .map(item => {
      const latest = item.vals[item.vals.length - 1];
      return `<div class="pl-spark-card">
        <div class="pl-spark-head"><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.fmt(latest))}</b></div>
        ${buildSparklineSvg(item.vals, item.color)}
      </div>`;
    })
    .join("");
  body.innerHTML = `<div class="pl-panel"><div class="pl-sparks">${cards}</div></div>`;
}

export const PoliticalLedger = { open };
