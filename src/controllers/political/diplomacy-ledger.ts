import { Controllers } from "@/controllers";
import {
  CASUS_BELLI_CATALOG,
  CRISIS_CATALOG,
  POWER_BLOC_CATALOG,
  SUBJECT_TIERS,
  TREATY_CATALOG
} from "@/data/diplomacy";
import { EconomySimulation, type SimulationStepResult } from "@/model/economy/simulation";
import { Diplomacy } from "@/model/political/diplomacy";
import { Politics } from "@/model/political/politics";
import { formatUnitCasualtiesBreakdown, formatWarCasualties, getWarCasualtyTotals } from "@/model/political/warfare";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { getFileName } from "@/services/io/file-name";
import { downloadReportPdf, type PdfReportBlock, type PdfReportDocument } from "@/services/io/pdf";
import type {
  CrisisHistoryEntry,
  DiplomacyLogEntry,
  DiplomacyWorldHistoryEntry,
  DiplomaticCrisis,
  DiplomaticWar,
  PeaceTerms,
  WarHistoryEntry
} from "@/types/diplomacy";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { runSimulationWithProgress } from "@/ui/sim-progress";
import { tip } from "@/ui/tooltips";
import { downloadFile } from "@/utils/file-utils";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type DiplomacyLedgerTab = "greatPowers" | "blocs" | "subjects" | "wars" | "crises" | "trends";
type SortDir = "asc" | "desc";

export type DipLedgerStateRow = {
  stateId: number;
  name: string;
  color: string;
  rank: number;
  isGreatPower: boolean;
  compositeScore: number;
  gdpScore: number;
  armyScore: number;
  populationScore: number;
  legitimacyScore: number;
  projectionScore: number;
  infamy: number;
  warExhaustion: number;
  coalitionCount: number;
  blocName: string;
  overlordName: string;
  subjectTierLabel: string;
  treatyCount: number;
  activeWarCount: number;
};

export type DipLedgerSubjectRow = {
  stateId: number;
  name: string;
  color: string;
  overlordId: number;
  overlordName: string;
  tierLabel: string;
  tributeShare: number;
  libertyDesire: number;
  rebellious: boolean;
  supporters: string;
};

export type DipLedgerBlocRow = {
  id: string;
  name: string;
  kindLabel: string;
  badgeColor: string;
  leaderId: number;
  leaderName: string;
  cohesion: number;
  members: { stateId: number; name: string; color: string }[];
};

export type DipLedgerTreatyRow = {
  id: string;
  kind: string;
  kindLabel: string;
  badgeColor: string;
  fromId: number;
  fromName: string;
  toId: number;
  toName: string;
  remainingMonths: number | null;
};

export type DiplomacyLedgerData = {
  cycle: number;
  months: number;
  autoShocks: boolean;
  allowSecessions: boolean;
  allowAiWars: boolean;
  allowBorderChanges: boolean;
  stateCount: number;
  greatPowerCount: number;
  activeWarCount: number;
  concludedWarCount: number;
  activeCrisisCount: number;
  recordedCrisisCount: number;
  blocCount: number;
  treatyCount: number;
  subjectCount: number;
  avgInfamy: number;
  avgWarExhaustion: number;
  states: DipLedgerStateRow[];
  blocs: DipLedgerBlocRow[];
  treaties: DipLedgerTreatyRow[];
  truces: DipLedgerTreatyRow[];
  subjects: DipLedgerSubjectRow[];
  wars: DiplomaticWar[];
  warHistory: WarHistoryEntry[];
  crises: DiplomaticCrisis[];
  crisisHistory: CrisisHistoryEntry[];
  log: DiplomacyLogEntry[];
  trends: DiplomacyWorldHistoryEntry[];
};

const dialogId = "diplomacyLedger" as const;

const STYLE = /* css */ `
  #${dialogId} { display: flex; flex-direction: column; gap: 0.45em; width: 100%; max-width: 100%; min-width: 0; overflow: hidden !important; box-sizing: border-box; padding: 0.5em 0.7em; }
  #${dialogId} * { box-sizing: border-box; }
  #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
  #${dialogId} .dl-bar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding: 0.38em 0.55em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .dl-bar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35em; min-width: 0; }
  #${dialogId} .dl-bar button { font-size: 0.88em; padding: 0.24em 0.52em; }
  #${dialogId} .dl-toggle { display: inline-flex; align-items: center; gap: 0.28em; font-size: 0.86em; padding: 0.14em 0.45em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; cursor: pointer; }
  #${dialogId} .dl-toggle input[type="checkbox"] { appearance: auto; -webkit-appearance: checkbox; position: static; opacity: 1; display: inline-block; width: 14px; height: 14px; margin: 0; accent-color: var(--header); cursor: pointer; flex-shrink: 0; }
  #${dialogId} .dl-search { padding: 0.22em 0.5em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; font-size: 0.88em; min-width: 14em; }
  #${dialogId} .dl-kpis { flex: 0 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr)); gap: 0.4em; }
  #${dialogId} .dl-kpi { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.35em 0.55em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .dl-kpi-label { font-size: 0.74em; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.72; }
  #${dialogId} .dl-kpi-val { font-size: 1.05em; font-weight: 700; margin-top: 0.1em; font-variant-numeric: tabular-nums; }
  #${dialogId} .dl-tabs { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 0.25em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; }
  #${dialogId} .dl-tab { padding: 0.28em 0.65em; border-radius: 5px 5px 0 0; cursor: pointer; font-weight: 600; font-size: 0.88em; }
  #${dialogId} .dl-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); }
  #${dialogId} .dl-body { flex: 1 1 auto; min-height: 0; max-height: min(62vh, calc(100vh - 210px)); overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 0.55em; padding-right: 4px; scrollbar-width: thin; }
  #${dialogId} .dl-body::-webkit-scrollbar, #${dialogId} .dl-table-wrap::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  #${dialogId} .dl-body::-webkit-scrollbar-thumb, #${dialogId} .dl-table-wrap::-webkit-scrollbar-thumb { background: #aaa; border-radius: 6px; }
  #${dialogId} .dl-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.45em 0.6em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .dl-table-wrap { width: 100%; overflow: auto; scrollbar-width: thin; }
  #${dialogId} .dl-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.85em; }
  #${dialogId} .dl-table thead th { position: sticky; top: 0; z-index: 1; background: var(--ui-table-head, #eef1f5); padding: 0.3em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); text-align: left; white-space: nowrap; cursor: pointer; }
  #${dialogId} .dl-table tbody td { padding: 0.28em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); vertical-align: middle; }
  #${dialogId} .dl-table tbody tr:nth-child(even) { background: var(--ui-table-zebra, rgba(15,23,42,0.022)); }
  #${dialogId} .dl-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.09)); }
  #${dialogId} .dl-table th.right, #${dialogId} .dl-table td.right { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #${dialogId} .dl-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.3em; vertical-align: middle; }
  #${dialogId} .dl-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline dotted; }
  #${dialogId} .dl-badge { display: inline-flex; align-items: center; gap: 0.25em; padding: 0.1em 0.42em; border-radius: 4px; font-size: 0.83em; background: var(--ui-surface-subtle, #eaeaea); }
  #${dialogId} .dl-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .dl-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .dl-badges { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.3em; }
  #${dialogId} .dl-btn-xs { padding: 0.12em 0.45em; font-size: 0.82em; }
  #${dialogId} .dl-card-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.4em; margin-bottom: 0.3em; }
  #${dialogId} .dl-bar-meter { height: 7px; border-radius: 999px; background: var(--ui-notch-light, rgba(0,0,0,0.08)); overflow: hidden; margin: 0.25em 0; }
  #${dialogId} .dl-bar-fill { display: block; height: 100%; background: linear-gradient(90deg, #f59e0b, #dc2626); }
  #${dialogId} .dl-sparks { display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: 0.5em; }
  #${dialogId} .dl-spark-card { border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; padding: 0.45em 0.55em; }
  #${dialogId} .dl-spark-head { display: flex; justify-content: space-between; font-size: 0.86em; margin-bottom: 0.25em; }
  #${dialogId} svg.dl-spark { width: 100%; height: 36px; display: block; }
  #${dialogId} .dl-muted { color: var(--ui-text-muted, #666); font-style: italic; }
`;

function getStateDisplay(id: number): { name: string; color: string } {
  const s = pack.states?.[id];
  return { name: s?.fullName || s?.name || `${t("State")} #${id}`, color: s?.color || "#999" };
}

function getProvName(id: number): string {
  const p = pack.provinces?.[id];
  return p?.fullName || p?.name || `${t("Province")} #${id}`;
}

function formatWarOutcomeLabel(w: WarHistoryEntry): string {
  if (w.outcome === "white_peace") return t("White Peace");
  return `${t("Victor")}: ${w.victorName}`;
}

function formatWarConquestsAndTerms(w: WarHistoryEntry): string {
  const conquests = w.conquests.map(c => `${c.provinceName} (${c.fromStateName} -> ${c.toStateName})`);
  const parts = [...conquests, ...w.termsSummary.filter(term => !term.startsWith(`${t("Ceded")} `))];
  return parts.length ? parts.join("; ") : w.summary;
}

function formatCrisisOutcomeLabel(c: CrisisHistoryEntry): string {
  if (c.outcome === "yield_demand") return t("Concession");
  if (c.outcome === "back_down") return t("Backed Down");
  if (c.outcome === "escalate_war") return t("Escalated to War");
  return t("Dissolved");
}

function renderStateRefsHtml(ids: number[], names: string[]): string {
  return ids
    .map((id, idx) => {
      const label = names[idx] || getStateDisplay(id).name;
      const alive = Boolean(pack.states?.[id] && !pack.states[id].removed);
      return alive
        ? `<button type="button" class="dl-link" data-dl-action="inspectState" data-id="${id}">${escapeHtml(label)}</button>`
        : `<span>${escapeHtml(label)}</span>`;
    })
    .join(", ");
}

function buildSparklineSvg(values: number[], stroke: string): string {
  if (values.length < 2) return "";
  const w = 140;
  const h = 34;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 4 - ((v - min) / span) * (h - 8);
      return `${rn(x, 1)},${rn(y, 1)}`;
    })
    .join(" ");
  return `<svg class="dl-spark" viewBox="0 0 140 34" preserveAspectRatio="none"><polyline fill="none" stroke="${escapeHtml(stroke)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
}

export function buildDiplomacyLedgerData(): DiplomacyLedgerData {
  return Diplomacy.withBatchCache(() => buildDiplomacyLedgerDataInner());
}

function buildDiplomacyLedgerDataInner(): DiplomacyLedgerData {
  const { cycle, months } = EconomySimulation.getClock();
  const autoShocks = EconomySimulation.isAutoShocks?.() ?? true;
  const allowSecessions = Politics.isAllowSecessions?.() ?? true;
  const allowAiWars = Diplomacy.isAllowAiWars?.() ?? true;
  const allowBorderChanges = Diplomacy.isAllowBorderChanges?.() ?? true;

  const rankings = Diplomacy.getGreatPowerRankings();
  const rankMap = new Map(rankings.map(r => [r.stateId, r]));
  const worldBlocs = Diplomacy.getPowerBlocs();
  const allTreaties = Diplomacy.getActiveTreaties();
  const wars = Diplomacy.getActiveWars();
  const crises = Diplomacy.getActiveCrises();

  const states: DipLedgerStateRow[] = [];
  const subjects: DipLedgerSubjectRow[] = [];
  let infamySum = 0;
  let exhSum = 0;
  let gpCount = 0;

  for (const state of pack.states ?? []) {
    if (!state?.i || state.removed || state.form === "Anarchy") continue;
    const gp = rankMap.get(state.i);
    const isGreatPower = Boolean(gp?.isGreatPower);
    if (isGreatPower) gpCount++;

    const infamy = rn(state.diplomacyMeta?.infamy ?? 0, 1);
    const warExhaustion = rn(state.diplomacyMeta?.warExhaustion ?? 0, 1);
    infamySum += infamy;
    exhSum += warExhaustion;

    const bloc = Diplomacy.getStateBloc(state.i);
    const overlordId = Diplomacy.getOverlordId(state.i);
    const tier = overlordId ? Diplomacy.getSubjectTier(state.i) : null;
    const stateTreaties = allTreaties.filter(tr => tr.fromStateId === state.i || tr.toStateId === state.i);
    const stateWars = wars.filter(w => w.attackers.includes(state.i) || w.defenders.includes(state.i));

    states.push({
      stateId: state.i,
      name: state.fullName || state.name,
      color: state.color || "#999",
      rank: gp?.rank ?? states.length + 1,
      isGreatPower,
      compositeScore: gp?.compositeScore ?? 0,
      gdpScore: gp?.gdpScore ?? 0,
      armyScore: gp?.armyScore ?? 0,
      populationScore: gp?.populationScore ?? 0,
      legitimacyScore: gp?.legitimacyScore ?? 0,
      projectionScore: gp?.projectionScore ?? 0,
      infamy,
      warExhaustion,
      coalitionCount: Diplomacy.getCoalitionsTargeting(state.i).length,
      blocName: bloc?.name || "—",
      overlordName: overlordId ? getStateDisplay(overlordId).name : "—",
      subjectTierLabel: tier ? SUBJECT_TIERS[tier].label : t("Sovereign"),
      treatyCount: stateTreaties.length,
      activeWarCount: stateWars.length
    });

    if (overlordId && tier) {
      const lib = Diplomacy.getLibertyDesire(state.i);
      const supporters = (state.diplomacyMeta?.independenceSupporters ?? [])
        .map(id => getStateDisplay(id).name)
        .join(", ");
      subjects.push({
        stateId: state.i,
        name: state.fullName || state.name,
        color: state.color || "#999",
        overlordId,
        overlordName: getStateDisplay(overlordId).name,
        tierLabel: SUBJECT_TIERS[tier].label,
        tributeShare: state.diplomacyMeta?.tributeRate ?? SUBJECT_TIERS[tier].tributeShare,
        libertyDesire: lib?.total ?? 0,
        rebellious: Boolean(lib?.rebellious),
        supporters: supporters || "—"
      });
    }
  }

  states.sort((a, b) => a.rank - b.rank || b.compositeScore - a.compositeScore);
  subjects.sort((a, b) => b.libertyDesire - a.libertyDesire);

  const blocs: DipLedgerBlocRow[] = worldBlocs.map(b => {
    const def = POWER_BLOC_CATALOG[b.kind];
    return {
      id: b.id,
      name: b.name,
      kindLabel: def.label,
      badgeColor: def.badgeColor,
      leaderId: b.leaderId,
      leaderName: getStateDisplay(b.leaderId).name,
      cohesion: Math.round(b.cohesion),
      members: b.memberIds.map(id => ({ stateId: id, ...getStateDisplay(id) }))
    };
  });

  const mappedTreaties: DipLedgerTreatyRow[] = allTreaties.map(tr => {
    const def = TREATY_CATALOG[tr.kind];
    return {
      id: tr.id,
      kind: tr.kind,
      kindLabel: def.label,
      badgeColor: def.badgeColor,
      fromId: tr.fromStateId,
      fromName: getStateDisplay(tr.fromStateId).name,
      toId: tr.toStateId,
      toName: getStateDisplay(tr.toStateId).name,
      remainingMonths: tr.remainingMonths
    };
  });

  const treaties = mappedTreaties.filter(tr => tr.kind !== "truce");
  const truces = mappedTreaties.filter(tr => tr.kind === "truce");
  const warHistory = Diplomacy.getWarHistory?.() ?? [];
  const crisisHistory = Diplomacy.getCrisisHistory?.() ?? [];
  const log = [...(pack.states?.[0]?.worldDiplomacy?.log ?? [])];
  const trends = Diplomacy.getWorldHistory?.() ?? [];

  return {
    cycle,
    months,
    autoShocks,
    allowSecessions,
    allowAiWars,
    allowBorderChanges,
    stateCount: states.length,
    greatPowerCount: gpCount,
    activeWarCount: wars.length,
    concludedWarCount: warHistory.length,
    activeCrisisCount: crises.length,
    recordedCrisisCount: crisisHistory.length,
    blocCount: blocs.length,
    treatyCount: treaties.length,
    subjectCount: subjects.length,
    avgInfamy: states.length ? rn(infamySum / states.length, 1) : 0,
    avgWarExhaustion: states.length ? rn(exhSum / states.length, 1) : 0,
    states,
    blocs,
    treaties,
    truces,
    subjects,
    wars,
    warHistory,
    crises,
    crisisHistory,
    log,
    trends
  };
}

export function buildDiplomacyLedgerCsv(data: DiplomacyLedgerData, tab: DiplomacyLedgerTab = activeTab): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const toCsv = (headers: string[], rows: (string | number)[][]) =>
    [headers.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\n");

  if (tab === "subjects") {
    return toCsv(
      [t("Subject"), t("Overlord"), t("Tier"), t("Liberty Desire"), t("Tribute"), t("Supporters")],
      data.subjects.map(s => [
        s.name,
        s.overlordName,
        s.tierLabel,
        `${s.libertyDesire}%`,
        `${rn(s.tributeShare * 100)}%`,
        s.supporters
      ])
    );
  }
  if (tab === "wars") {
    return toCsv(
      [
        t("Status"),
        t("Conflict"),
        t("Casus Belli"),
        t("Period"),
        t("Warscore"),
        t("Outcome"),
        t("Attackers"),
        t("Defenders"),
        t("Casualties (Units)"),
        t("Casualties (Personnel)"),
        t("Unit Losses"),
        t("Occupied / Conquests & Terms")
      ],
      [
        ...data.wars.map(w => {
          const c = getWarCasualtyTotals(w);
          return [
            t("Active"),
            w.name,
            CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
            `${t("Cycle")} ${w.startedCycle}–`,
            `${Math.round(w.warscore)}%`,
            t("Ongoing"),
            w.attackers.map(id => getStateDisplay(id).name).join("; "),
            w.defenders.map(id => getStateDisplay(id).name).join("; "),
            c.totalUnits,
            c.totalPersonnel,
            formatUnitCasualtiesBreakdown(c.totalByUnit) || "-",
            Object.entries(w.occupiedProvinces)
              .map(([pid, occId]) => `${getProvName(Number(pid))} (${getStateDisplay(occId).name})`)
              .join("; ")
          ];
        }),
        ...data.warHistory.map(w => {
          const c = getWarCasualtyTotals(w);
          return [
            t("Concluded"),
            w.name,
            CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
            `${t("Cycle")} ${w.startedCycle}–${w.endedCycle}`,
            `${Math.round(w.finalWarscore)}%`,
            formatWarOutcomeLabel(w),
            w.attackerNames.join("; "),
            w.defenderNames.join("; "),
            c.totalUnits,
            c.totalPersonnel,
            formatUnitCasualtiesBreakdown(c.totalByUnit) || "-",
            formatWarConquestsAndTerms(w)
          ];
        })
      ]
    );
  }
  if (tab === "blocs") {
    return toCsv(
      [t("Power Bloc"), t("Type"), t("Leader"), t("Cohesion"), t("Members")],
      data.blocs.map(b => [b.name, b.kindLabel, b.leaderName, `${b.cohesion}%`, b.members.map(m => m.name).join("; ")])
    );
  }
  if (tab === "crises") {
    return toCsv(
      [
        t("Status"),
        t("Congress / Crisis"),
        t("Flashpoint"),
        t("Period"),
        t("Aggressor"),
        t("Defender"),
        t("Tension"),
        t("Outcome"),
        t("Aggressor Backers"),
        t("Defender Backers"),
        t("Resolution")
      ],
      [
        ...data.crises.map(c => [
          t("Active"),
          c.name,
          CRISIS_CATALOG[c.kind]?.label || c.kind,
          `${t("Cycle")} ${c.startedCycle}–`,
          getStateDisplay(c.aggressorId).name,
          getStateDisplay(c.defenderId).name,
          `${Math.round(c.tension)}%`,
          t("Ongoing"),
          c.aggressorBackers.map(id => getStateDisplay(id).name).join("; "),
          c.defenderBackers.map(id => getStateDisplay(id).name).join("; "),
          c.targetProvinceId ? getProvName(c.targetProvinceId) : ""
        ]),
        ...data.crisisHistory.map(c => [
          t("Resolved"),
          c.name,
          CRISIS_CATALOG[c.kind]?.label || c.kind,
          `${t("Cycle")} ${c.startedCycle}–${c.resolvedCycle}`,
          c.aggressorName,
          c.defenderName,
          `${c.peakTension}%`,
          formatCrisisOutcomeLabel(c),
          c.aggressorBackerNames.join("; "),
          c.defenderBackerNames.join("; "),
          c.summary
        ])
      ]
    );
  }
  if (tab === "trends") {
    return toCsv(
      [t("Cycle"), t("Kind"), t("Summary")],
      data.log.map(ev => [ev.cycle, ev.kind, ev.summary])
    );
  }
  return toCsv(
    [t("Rank"), t("State"), t("Power Score"), t("Infamy"), t("War Exhaustion"), t("Power Bloc"), t("Status")],
    data.states.map(s => [
      s.rank,
      s.name,
      rn(s.compositeScore, 1),
      s.infamy,
      `${s.warExhaustion}%`,
      s.blocName,
      s.subjectTierLabel
    ])
  );
}

export function buildDiplomacyLedgerPdfDocument(data: DiplomacyLedgerData): PdfReportDocument {
  const blocks: PdfReportBlock[] = [
    {
      type: "kpis",
      items: [
        { label: t("Great Powers"), value: `${data.greatPowerCount} / ${data.stateCount}`, tone: "accent" },
        { label: t("Blocs & Treaties"), value: `${data.blocCount} / ${data.treatyCount}` },
        { label: t("Subject Realms"), value: String(data.subjectCount) },
        {
          label: t("Wars (Active / Hist.)"),
          value: `${data.activeWarCount} / ${data.concludedWarCount}`,
          tone: data.activeWarCount > 0 ? "negative" : "neutral"
        },
        { label: t("Crises & Congresses"), value: `${data.activeCrisisCount} / ${data.recordedCrisisCount}` },
        { label: t("Avg Infamy / Exh."), value: `${data.avgInfamy} / ${data.avgWarExhaustion}%` }
      ]
    }
  ];

  if (data.trends.length >= 2) {
    const latest = data.trends[data.trends.length - 1];
    blocks.push({
      type: "sparklines",
      title: t("World Diplomatic Trajectory"),
      items: [
        {
          label: t("Active Wars"),
          value: String(latest.activeWars),
          values: data.trends.map(tr => tr.activeWars),
          color: "#dc2626"
        },
        {
          label: t("Active Treaties"),
          value: String(latest.treatyCount),
          values: data.trends.map(tr => tr.treatyCount),
          color: "#2563eb"
        },
        {
          label: t("Avg Infamy"),
          value: String(latest.avgInfamy),
          values: data.trends.map(tr => tr.avgInfamy),
          color: "#d97706"
        },
        {
          label: t("Avg War Exhaustion"),
          value: `${latest.avgWarExhaustion}%`,
          values: data.trends.map(tr => tr.avgWarExhaustion),
          color: "#7c3aed"
        }
      ]
    });
  }

  blocks.push({
    type: "table",
    title: t("Great Power Rankings & International Standing"),
    columns: [
      { label: "#", weight: 0.4, align: "right" },
      { label: t("State"), weight: 1.45 },
      { label: t("Power"), weight: 0.7, align: "right" },
      { label: t("GDP/Arm/Pop/Leg/Proj"), weight: 1.25, align: "right" },
      { label: t("Infamy"), weight: 0.6, align: "right" },
      { label: t("Exh."), weight: 0.6, align: "right" },
      { label: t("Coal."), weight: 0.45, align: "right" },
      { label: t("Power Bloc"), weight: 1.2 },
      { label: t("Status"), weight: 1.05 },
      { label: t("Treaties"), weight: 0.55, align: "right" },
      { label: t("Wars"), weight: 0.5, align: "right" }
    ],
    rows: data.states.map(s => [
      s.isGreatPower ? `${s.rank} GP` : String(s.rank),
      s.name,
      `${rn(s.compositeScore, 1)}/100`,
      `${Math.round(s.gdpScore)}/${Math.round(s.armyScore)}/${Math.round(s.populationScore)}/${Math.round(s.legitimacyScore)}/${Math.round(s.projectionScore)}`,
      String(s.infamy),
      `${s.warExhaustion}%`,
      String(s.coalitionCount),
      s.blocName,
      s.subjectTierLabel,
      String(s.treatyCount),
      String(s.activeWarCount)
    ])
  });

  if (data.blocs.length) {
    blocks.push({
      type: "table",
      title: t("Power Blocs & Anti-Hegemonic Coalitions"),
      columns: [
        { label: t("Power Bloc"), weight: 1.5 },
        { label: t("Doctrine"), weight: 1.1 },
        { label: t("Leader"), weight: 1.2 },
        { label: t("Cohesion"), weight: 0.65, align: "right" },
        { label: t("Members"), weight: 2.5 }
      ],
      rows: data.blocs.map(b => [
        b.name,
        b.kindLabel,
        b.leaderName,
        `${b.cohesion}%`,
        b.members.map(m => m.name).join(", ")
      ])
    });
  }

  if (data.treaties.length) {
    blocks.push({
      type: "table",
      title: t("Active Bilateral Treaties"),
      columns: [
        { label: t("Treaty"), weight: 1.3 },
        { label: t("Signatory A"), weight: 1.6 },
        { label: t("Signatory B"), weight: 1.6 },
        { label: t("Remaining"), weight: 0.8, align: "right" }
      ],
      rows: data.treaties.map(tr => [
        tr.kindLabel,
        tr.fromName,
        tr.toName,
        tr.remainingMonths !== null ? `${Math.round(tr.remainingMonths)}m` : t("Indefinite")
      ])
    });
  }

  if (data.subjects.length) {
    blocks.push({
      type: "table",
      title: t("Subject Realms & Liberty Desire"),
      columns: [
        { label: t("Subject"), weight: 1.4 },
        { label: t("Overlord"), weight: 1.4 },
        { label: t("Tier"), weight: 1.0 },
        { label: t("Liberty"), weight: 0.7, align: "right" },
        { label: t("Tribute"), weight: 0.65, align: "right" },
        { label: t("Supporters"), weight: 1.6 }
      ],
      rows: data.subjects.map(s => [
        s.name,
        s.overlordName,
        s.tierLabel,
        `${s.libertyDesire}%`,
        `${rn(s.tributeShare * 100)}%`,
        s.supporters || "-"
      ])
    });
  }

  if (data.wars.length) {
    blocks.push({
      type: "table",
      title: t("Active Wars & Territorial Fronts"),
      columns: [
        { label: t("Conflict"), weight: 1.4 },
        { label: t("Casus Belli"), weight: 0.9 },
        { label: t("Started"), weight: 0.6, align: "right" },
        { label: t("Warscore"), weight: 0.65, align: "right" },
        { label: t("Attackers"), weight: 1.3 },
        { label: t("Defenders"), weight: 1.3 },
        { label: t("Casualties"), weight: 1.1, align: "right" },
        { label: t("Occupied Provinces"), weight: 1.5 }
      ],
      rows: data.wars.map(w => {
        const c = getWarCasualtyTotals(w);
        return [
          w.name,
          CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
          `#${w.startedCycle}`,
          `${Math.round(w.warscore)}%`,
          w.attackers.map(id => getStateDisplay(id).name).join(", "),
          w.defenders.map(id => getStateDisplay(id).name).join(", "),
          formatWarCasualties(c.totalUnits, c.totalPersonnel),
          Object.entries(w.occupiedProvinces)
            .map(([pid, occId]) => `${getProvName(Number(pid))} (${getStateDisplay(occId).name})`)
            .join(", ") || "-"
        ];
      })
    });
  }

  if (data.truces.length) {
    blocks.push({
      type: "table",
      title: t("Active Truces"),
      columns: [
        { label: t("Realm A"), weight: 1.8 },
        { label: t("Realm B"), weight: 1.8 },
        { label: t("Remaining"), weight: 0.9, align: "right" }
      ],
      rows: data.truces.map(tr => [
        tr.fromName,
        tr.toName,
        tr.remainingMonths !== null ? `${Math.round(tr.remainingMonths)}m` : t("Indefinite")
      ])
    });
  }

  if (data.warHistory.length) {
    blocks.push({
      type: "table",
      title: t("War & Conquest History"),
      columns: [
        { label: t("Conflict"), weight: 1.35 },
        { label: t("Casus Belli"), weight: 0.85 },
        { label: t("Period"), weight: 0.75, align: "right" },
        { label: t("Outcome"), weight: 1.15 },
        { label: t("Attackers"), weight: 1.2 },
        { label: t("Defenders"), weight: 1.2 },
        { label: t("Warscore"), weight: 0.65, align: "right" },
        { label: t("Casualties"), weight: 1.1, align: "right" },
        { label: t("Conquests & Peace Terms"), weight: 1.75 }
      ],
      rows: data.warHistory.map(w => {
        const c = getWarCasualtyTotals(w);
        return [
          w.name,
          CASUS_BELLI_CATALOG[w.casusBelli]?.label || w.casusBelli,
          `${w.startedCycle}-${w.endedCycle}`,
          formatWarOutcomeLabel(w),
          w.attackerNames.join(", "),
          w.defenderNames.join(", "),
          `${w.finalWarscore}%`,
          formatWarCasualties(c.totalUnits, c.totalPersonnel),
          formatWarConquestsAndTerms(w)
        ];
      })
    });
  }

  if (data.crises.length) {
    blocks.push({
      type: "table",
      title: t("Active Great Power Crises & Congresses"),
      columns: [
        { label: t("Crisis"), weight: 1.5 },
        { label: t("Flashpoint"), weight: 1.0 },
        { label: t("Started"), weight: 0.6, align: "right" },
        { label: t("Tension"), weight: 0.65, align: "right" },
        { label: t("Aggressor & Backers"), weight: 1.5 },
        { label: t("Defender & Backers"), weight: 1.5 }
      ],
      rows: data.crises.map(c => [
        c.name,
        CRISIS_CATALOG[c.kind]?.label || c.kind,
        `#${c.startedCycle}`,
        `${Math.round(c.tension)}%`,
        c.aggressorBackers.map(id => getStateDisplay(id).name).join(", "),
        c.defenderBackers.map(id => getStateDisplay(id).name).join(", ")
      ])
    });
  }

  if (data.crisisHistory.length) {
    blocks.push({
      type: "table",
      title: t("Recorded Great Power Congresses & Crises"),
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
      rows: data.crisisHistory.map(c => [
        c.name,
        CRISIS_CATALOG[c.kind]?.label || c.kind,
        `${c.startedCycle}-${c.resolvedCycle}`,
        `${c.peakTension}%`,
        formatCrisisOutcomeLabel(c),
        c.aggressorBackerNames.join(", "),
        c.defenderBackerNames.join(", "),
        c.summary
      ])
    });
  }

  if (data.trends.length) {
    blocks.push({
      type: "table",
      title: t("World Diplomatic History by Cycle"),
      columns: [
        { label: t("Cycle"), weight: 0.7, align: "right" },
        { label: t("Active Wars"), weight: 0.9, align: "right" },
        { label: t("Active Crises"), weight: 0.9, align: "right" },
        { label: t("Blocs"), weight: 0.8, align: "right" },
        { label: t("Treaties"), weight: 0.8, align: "right" },
        { label: t("Avg Infamy"), weight: 0.9, align: "right" },
        { label: t("Avg Exh."), weight: 0.9, align: "right" }
      ],
      rows: data.trends.map(tr => [
        `#${tr.cycle}`,
        String(tr.activeWars),
        String(tr.activeCrises),
        String(tr.blocCount),
        String(tr.treatyCount),
        String(tr.avgInfamy),
        `${tr.avgWarExhaustion}%`
      ])
    });
  }

  if (data.log.length) {
    blocks.push({
      type: "table",
      title: t("Diplomatic Chronicle"),
      columns: [
        { label: t("Cycle"), weight: 0.6, align: "right" },
        { label: t("Event"), weight: 1.2 },
        { label: t("Summary"), weight: 3.4 }
      ],
      rows: data.log.map(ev => [`#${ev.cycle}`, ev.kind.replace(/_/g, " "), ev.summary])
    });
  }

  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;
  return {
    title: t("Global Diplomacy Ledger"),
    kicker: t("Great Powers, Blocs, Subjects, Wars & Congresses Report"),
    subtitle: `${t("Cycle")} #${data.cycle} · ${t("{{y}}y {{m}}m", { y: years, m: remM })}`,
    metaRight: `${data.stateCount} ${t("States")}`,
    orientation: "landscape",
    footerLeft: t("Global Diplomacy Ledger — World Summary"),
    blocks
  };
}

let activeTab: DiplomacyLedgerTab = "greatPowers";
let searchTerm = "";
const sortState: Record<"greatPowers" | "subjects", { key: string; dir: SortDir }> = {
  greatPowers: { key: "rank", dir: "asc" },
  subjects: { key: "libertyDesire", dir: "desc" }
};

function afterSimStep(res: SimulationStepResult): void {
  const polLayers = (["states", "borders", "provinces", "labels", "burgIcons", "emblems", "military"] as const).filter(
    id => Layers.isOn(id)
  );
  if (polLayers.length && (res.secessions?.length || res.recruitedTroops || res.integratedSubjects)) {
    try {
      Layers.draw(...polLayers);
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

function redrawMapOnBorderChange(): void {
  const visLayers = (["states", "borders", "provinces", "labels", "military"] as const).filter(l => Layers.isOn(l));
  if (visLayers.length) {
    try {
      Layers.draw(...visLayers);
    } catch {
      // headless guard
    }
  }
}

function open(tab: DiplomacyLedgerTab = "greatPowers"): void {
  activeTab = tab;
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Bar" class="dl-bar"></div><div id="${dialogId}Kpis" class="dl-kpis"></div><div id="${dialogId}Tabs" class="dl-tabs"></div><div id="${dialogId}Body" class="dl-body"></div></div>`
  );
  wireEvents(ensureEl(dialogId));
  render();

  Dialog.open(dialogId, {
    title: t("Global Diplomacy Ledger"),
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
    if (target?.id !== "dlSearchInput") return;
    searchTerm = (target as HTMLInputElement).value;
    renderBody();
  });

  host.addEventListener("change", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.id === "dlAutoShocks") {
      EconomySimulation.setAutoShocks((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "dlAllowSecessions") {
      Politics.setAllowSecessions((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "dlAllowAiWars") {
      Diplomacy.setAllowAiWars((target as HTMLInputElement).checked);
      refreshEditors();
    } else if (target.id === "dlAllowBorderChanges") {
      Diplomacy.setAllowBorderChanges((target as HTMLInputElement).checked);
      refreshEditors();
    }
  });

  host.addEventListener("click", event => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>("[data-dl-tab]");
    if (tabBtn?.dataset.dlTab) {
      activeTab = tabBtn.dataset.dlTab as DiplomacyLedgerTab;
      render();
      return;
    }

    const th = target.closest<HTMLElement>("th[data-dl-sort]");
    if (th?.dataset.dlSort && (activeTab === "greatPowers" || activeTab === "subjects")) {
      const key = th.dataset.dlSort;
      const cur = sortState[activeTab];
      if (cur.key === key) cur.dir = cur.dir === "desc" ? "asc" : "desc";
      else {
        cur.key = key;
        cur.dir = key === "rank" || key === "name" ? "asc" : "desc";
      }
      renderBody();
      return;
    }

    const act = target.closest<HTMLElement>("[data-dl-action]");
    if (!act?.dataset.dlAction) return;
    const action = act.dataset.dlAction;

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
      refreshEditors();
      render();
      tip(t("Simulation reserves, debt, and shocks reset"), false, "success");
      return;
    }
    if (action === "exportCsv") {
      const data = buildDiplomacyLedgerData();
      downloadFile(
        buildDiplomacyLedgerCsv(data, activeTab),
        `${getFileName(`diplomacy-${activeTab}`)}.csv`,
        "text/csv"
      );
      return;
    }
    if (action === "exportPdf") {
      const data = buildDiplomacyLedgerData();
      downloadReportPdf("Global Diplomacy Ledger", buildDiplomacyLedgerPdfDocument(data));
      return;
    }
    if (action === "inspectState" && act.dataset.id) {
      void Controllers.StateOverview.open(Number(act.dataset.id), "diplomacy");
      return;
    }
    if (action === "dissolveBloc" && act.dataset.blocId) {
      if (Diplomacy.dissolvePowerBloc(act.dataset.blocId)) {
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        render();
        tip(t("Power Bloc dissolved"), false, "warn");
      }
      return;
    }
    if (action === "breakTreaty" && act.dataset.treatyId && act.dataset.actorId) {
      if (Diplomacy.breakTreaty(act.dataset.treatyId, Number(act.dataset.actorId))) {
        DiplomaticLenses.redraw();
        refreshEditors();
        render();
        tip(t("Treaty abrogated (+10 Infamy)"), false, "warn");
      }
      return;
    }
    if (action === "releaseSubject" && act.dataset.overlordId && act.dataset.subjectId) {
      if (Diplomacy.releaseSubject(Number(act.dataset.overlordId), Number(act.dataset.subjectId), false)) {
        DiplomaticLenses.redraw();
        refreshEditors();
        render();
        tip(t("Released subject state"), false, "success");
      }
      return;
    }
    if (action === "signPeace" && act.dataset.warId) {
      const warId = act.dataset.warId;
      const war = Diplomacy.getActiveWars().find(w => w.id === warId);
      const body = findEl(`${dialogId}Body`);
      const termSel = Array.from(body?.querySelectorAll<HTMLSelectElement>("select[data-dl-peace-terms]") ?? []).find(
        el => el.dataset.warId === warId
      );
      const termMode = termSel?.value || "victor_default";
      let terms: PeaceTerms = { whitePeace: true };
      if (termMode !== "white_peace" && war) {
        const attFavored = war.warscore >= 0;
        const victorSide = attFavored ? "attackers" : "defenders";
        const victorMembers = attFavored ? war.attackers : war.defenders;
        const occIds = Object.entries(war.occupiedProvinces)
          .filter(([, occId]) => victorMembers.includes(occId))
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
        if (res.cededProvinces > 0) redrawMapOnBorderChange();
        PoliticalLenses.redraw();
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        render();
        tip(t("Peace treaty signed"), false, "success");
      }
      return;
    }
    if (action === "resolveCrisis" && act.dataset.crisisId && act.dataset.outcome) {
      const outcome = act.dataset.outcome as "yield_demand" | "back_down" | "escalate_war";
      const res = Diplomacy.resolveCrisis(act.dataset.crisisId, outcome);
      if (res.ok) {
        redrawMapOnBorderChange();
        PoliticalLenses.redraw();
        DiplomaticLenses.redraw();
        GovernanceLenses.redraw();
        refreshEditors();
        render();
        tip(
          res.war ? t("Crisis escalated into open war!") : t("Crisis resolved at diplomatic congress"),
          false,
          "success"
        );
      }
    }
  });
}

function render(): void {
  if (!findEl(dialogId)) return;
  const data = buildDiplomacyLedgerData();
  const bar = findEl(`${dialogId}Bar`);
  const kpis = findEl(`${dialogId}Kpis`);
  const tabs = findEl(`${dialogId}Tabs`);
  if (!bar || !kpis || !tabs) return;

  const years = Math.floor(data.months / 12);
  const remM = data.months % 12;

  bar.innerHTML = /* html */ `
    <div class="dl-bar-group">
      <button type="button" data-dl-action="simMonth">${t("+1 Mo")}</button>
      <button type="button" data-dl-action="simYear">${t("+1 Yr")}</button>
      <button type="button" data-dl-action="simFiveYears">${t("+5 Yr")}</button>
      <button type="button" data-dl-action="resetSim" class="icon-arrows-cw">${t("Reset")}</button>
      <span class="dl-muted">${t("Cycle")} #${data.cycle} · ${years}y ${remM}m</span>
    </div>
    <div class="dl-bar-group">
      <label class="dl-toggle"><input id="dlAutoShocks" type="checkbox" class="native" ${data.autoShocks ? "checked" : ""}/><span>${t("Auto-roll Shocks")}</span></label>
      <label class="dl-toggle"><input id="dlAllowSecessions" type="checkbox" class="native" ${data.allowSecessions ? "checked" : ""}/><span>${t("Allow Secessions")}</span></label>
      <label class="dl-toggle"><input id="dlAllowAiWars" type="checkbox" class="native" ${data.allowAiWars ? "checked" : ""}/><span>${t("Allow AI Wars")}</span></label>
      <label class="dl-toggle"><input id="dlAllowBorderChanges" type="checkbox" class="native" ${data.allowBorderChanges ? "checked" : ""}/><span>${t("Allow Border Changes")}</span></label>
      <input id="dlSearchInput" class="dl-search" type="search" value="${escapeHtml(searchTerm)}" placeholder="${t("Filter states, blocs, wars, crises...")}"/>
      <button type="button" data-dl-action="exportCsv" class="icon-download">${t("CSV")}</button>
      <button type="button" data-dl-action="exportPdf" class="icon-doc-text-inv">${t("PDF")}</button>
      <button type="button" id="diplomacyLedgerRefresh" class="icon-cw" data-dl-action="refresh" title="${t("Refresh")}"></button>
    </div>
  `;

  kpis.innerHTML = /* html */ `
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Great Powers")}</div><div class="dl-kpi-val">${data.greatPowerCount} / ${data.stateCount}</div></div>
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Power Blocs & Treaties")}</div><div class="dl-kpi-val">${data.blocCount} · ${data.treatyCount}</div></div>
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Subject Realms")}</div><div class="dl-kpi-val">${data.subjectCount}</div></div>
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Wars (Active / Hist.)")}</div><div class="dl-kpi-val">${data.activeWarCount} · ${data.concludedWarCount}</div></div>
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Crises & Congresses")}</div><div class="dl-kpi-val">${data.activeCrisisCount} · ${data.recordedCrisisCount}</div></div>
    <div class="dl-kpi"><div class="dl-kpi-label">${t("Avg Infamy / Exhaustion")}</div><div class="dl-kpi-val">${data.avgInfamy} · ${data.avgWarExhaustion}%</div></div>
  `;

  tabs.innerHTML = /* html */ `
    <button type="button" class="dl-tab ${activeTab === "greatPowers" ? "active" : ""}" data-dl-tab="greatPowers">${t("Great Powers")} (${data.states.length})</button>
    <button type="button" class="dl-tab ${activeTab === "blocs" ? "active" : ""}" data-dl-tab="blocs">${t("Power Blocs & Treaties")} (${data.blocs.length}/${data.treaties.length})</button>
    <button type="button" class="dl-tab ${activeTab === "subjects" ? "active" : ""}" data-dl-tab="subjects">${t("Subjects & Liberty")} (${data.subjects.length})</button>
    <button type="button" class="dl-tab ${activeTab === "wars" ? "active" : ""}" data-dl-tab="wars">${t("Wars & Conquests")} (${data.wars.length}/${data.warHistory.length})</button>
    <button type="button" class="dl-tab ${activeTab === "crises" ? "active" : ""}" data-dl-tab="crises">${t("Crises & Congresses")} (${data.crises.length}/${data.crisisHistory.length})</button>
    <button type="button" class="dl-tab ${activeTab === "trends" ? "active" : ""}" data-dl-tab="trends">${t("Chronicle & Trends")}</button>
  `;

  renderBody(data);
}

function cmpVals(a: unknown, b: unknown, dir: SortDir): number {
  const d = dir === "asc" ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return (a - b) * d;
  return String(a ?? "").localeCompare(String(b ?? "")) * d;
}

function renderBody(precomputed?: DiplomacyLedgerData): void {
  const data = precomputed ?? buildDiplomacyLedgerData();
  const body = findEl(`${dialogId}Body`);
  if (!body) return;
  const q = searchTerm.trim().toLowerCase();

  const sortCfg = activeTab === "greatPowers" || activeTab === "subjects" ? sortState[activeTab] : null;
  const th = (key: string, label: string, right = false) => {
    const arrow = sortCfg?.key === key ? (sortCfg.dir === "asc" ? " ▲" : " ▼") : "";
    return `<th class="${right ? "right" : ""}" data-dl-sort="${key}">${escapeHtml(label)}${arrow}</th>`;
  };

  if (activeTab === "greatPowers") {
    const rows = data.states
      .filter(
        s =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.blocName.toLowerCase().includes(q) ||
          s.subjectTierLabel.toLowerCase().includes(q)
      )
      .sort((a, b) =>
        cmpVals(
          a[sortState.greatPowers.key as keyof DipLedgerStateRow],
          b[sortState.greatPowers.key as keyof DipLedgerStateRow],
          sortState.greatPowers.dir
        )
      )
      .map(
        s => `<tr>
          <td class="right"><b>#${s.rank}</b>${s.isGreatPower ? ` <span class="dl-badge accent">GP</span>` : ""}</td>
          <td><i class="dl-swatch" style="background:${escapeHtml(s.color)}"></i><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
          <td class="right"><b>${rn(s.compositeScore, 1)}</b></td>
          <td class="right">${Math.round(s.gdpScore)}/${Math.round(s.armyScore)}/${Math.round(s.populationScore)}</td>
          <td class="right"><span class="${s.infamy >= 45 ? "dl-badge warn" : ""}">${s.infamy}</span></td>
          <td class="right">${s.warExhaustion}%</td>
          <td>${escapeHtml(s.blocName)}</td>
          <td>${escapeHtml(s.subjectTierLabel)}</td>
          <td class="right">${s.treatyCount}</td>
          <td class="right">${s.activeWarCount}</td>
        </tr>`
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="dl-panel dl-table-wrap">
        <table class="dl-table">
          <thead><tr>${th("rank", t("Rank"), true)}${th("name", t("State"))}${th("compositeScore", t("Power"), true)}<th>${t("GDP/Arm/Pop")}</th>${th("infamy", t("Infamy"), true)}${th("warExhaustion", t("Exhaustion"), true)}${th("blocName", t("Power Bloc"))}${th("subjectTierLabel", t("Status"))}${th("treatyCount", t("Treaties"), true)}${th("activeWarCount", t("Wars"), true)}</tr></thead>
          <tbody>${rows || `<tr><td colspan="10" class="dl-muted">${t("No matching states")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "blocs") {
    const blocs = data.blocs.filter(
      b =>
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.kindLabel.toLowerCase().includes(q) ||
        b.members.some(m => m.name.toLowerCase().includes(q))
    );
    const blocHtml = blocs.length
      ? blocs
          .map(b => {
            const members = b.members
              .map(
                m =>
                  `<button type="button" class="dl-badge dl-link" data-dl-action="inspectState" data-id="${m.stateId}"><i class="dl-swatch" style="background:${escapeHtml(m.color)}"></i>${escapeHtml(m.name)}</button>`
              )
              .join(" ");
            return `<div class="dl-panel">
              <div class="dl-card-head">
                <div><span class="dl-badge" style="background:${escapeHtml(b.badgeColor)};color:#fff">${escapeHtml(b.kindLabel)}</span> <b>${escapeHtml(b.name)}</b> · ${t("Cohesion")}: ${b.cohesion}%</div>
                <button type="button" class="dl-btn-xs" data-dl-action="dissolveBloc" data-bloc-id="${escapeHtml(b.id)}">${t("Dissolve")}</button>
              </div>
              <div class="dl-badges">${members}</div>
            </div>`;
          })
          .join("")
      : `<div class="dl-panel dl-muted">${t("No active Power Blocs or Coalitions")}</div>`;

    const trRows = data.treaties
      .filter(
        tr =>
          !q ||
          tr.kindLabel.toLowerCase().includes(q) ||
          tr.fromName.toLowerCase().includes(q) ||
          tr.toName.toLowerCase().includes(q)
      )
      .map(
        tr => `<tr>
          <td><span class="dl-badge" style="background:${escapeHtml(tr.badgeColor)};color:#fff">${escapeHtml(tr.kindLabel)}</span></td>
          <td><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${tr.fromId}">${escapeHtml(tr.fromName)}</button> ↔ <button type="button" class="dl-link" data-dl-action="inspectState" data-id="${tr.toId}">${escapeHtml(tr.toName)}</button></td>
          <td class="right">${tr.remainingMonths !== null ? `${Math.round(tr.remainingMonths)}m` : t("Indefinite")}</td>
          <td class="right"><button type="button" class="dl-btn-xs" data-dl-action="breakTreaty" data-treaty-id="${escapeHtml(tr.id)}" data-actor-id="${tr.fromId}">${t("Break")}</button></td>
        </tr>`
      )
      .join("");

    body.innerHTML = /* html */ `
      ${blocHtml}
      <div class="dl-panel dl-table-wrap">
        <b>${t("Active Treaties")} (${data.treaties.length})</b>
        <table class="dl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("Treaty")}</th><th>${t("Signatories")}</th><th class="right">${t("Remaining")}</th><th class="right">${t("Action")}</th></tr></thead>
          <tbody>${trRows || `<tr><td colspan="4" class="dl-muted">${t("No active bilateral treaties")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "subjects") {
    const rows = data.subjects
      .filter(
        s =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.overlordName.toLowerCase().includes(q) ||
          s.tierLabel.toLowerCase().includes(q)
      )
      .sort((a, b) =>
        cmpVals(
          a[sortState.subjects.key as keyof DipLedgerSubjectRow],
          b[sortState.subjects.key as keyof DipLedgerSubjectRow],
          sortState.subjects.dir
        )
      )
      .map(
        s => `<tr>
          <td><i class="dl-swatch" style="background:${escapeHtml(s.color)}"></i><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${s.stateId}">${escapeHtml(s.name)}</button></td>
          <td><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${s.overlordId}">${escapeHtml(s.overlordName)}</button></td>
          <td>${escapeHtml(s.tierLabel)}</td>
          <td class="right"><span class="dl-badge ${s.rebellious ? "warn" : ""}">${s.libertyDesire}%</span></td>
          <td class="right">${rn(s.tributeShare * 100)}%</td>
          <td>${escapeHtml(s.supporters)}</td>
          <td class="right"><button type="button" class="dl-btn-xs" data-dl-action="releaseSubject" data-overlord-id="${s.overlordId}" data-subject-id="${s.stateId}">${t("Release")}</button></td>
        </tr>`
      )
      .join("");

    body.innerHTML = /* html */ `
      <div class="dl-panel dl-table-wrap">
        <table class="dl-table">
          <thead><tr>${th("name", t("Subject"))}${th("overlordName", t("Overlord"))}${th("tierLabel", t("Tier"))}${th("libertyDesire", t("Liberty Desire"), true)}${th("tributeShare", t("Tribute"), true)}<th>${t("Supporters")}</th><th class="right">${t("Action")}</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="7" class="dl-muted">${t("No subject realms")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "wars") {
    const wars = data.wars.filter(
      w =>
        !q ||
        w.name.toLowerCase().includes(q) ||
        w.attackers.some(id => getStateDisplay(id).name.toLowerCase().includes(q)) ||
        w.defenders.some(id => getStateDisplay(id).name.toLowerCase().includes(q))
    );

    const warCards = wars.length
      ? wars
          .map(w => {
            const cb = CASUS_BELLI_CATALOG[w.casusBelli] || CASUS_BELLI_CATALOG.conquest;
            const atks = w.attackers
              .map(
                id =>
                  `<button type="button" class="dl-badge dl-link" data-dl-action="inspectState" data-id="${id}">${escapeHtml(getStateDisplay(id).name)}</button>`
              )
              .join(" ");
            const defs = w.defenders
              .map(
                id =>
                  `<button type="button" class="dl-badge dl-link" data-dl-action="inspectState" data-id="${id}">${escapeHtml(getStateDisplay(id).name)}</button>`
              )
              .join(" ");
            const occ = Object.entries(w.occupiedProvinces)
              .map(
                ([pid, occId]) => `${escapeHtml(getProvName(Number(pid)))} (${escapeHtml(getStateDisplay(occId).name)})`
              )
              .join(", ");
            const c = getWarCasualtyTotals(w);
            const totalBreakdown = formatUnitCasualtiesBreakdown(c.totalByUnit);
            const atkBreakdown = formatUnitCasualtiesBreakdown(c.attackerByUnit);
            const defBreakdown = formatUnitCasualtiesBreakdown(c.defenderByUnit);
            return `<div class="dl-panel">
              <div class="dl-card-head">
                <div><span class="dl-badge" style="background:#b91c1c;color:#fff">${escapeHtml(cb.label)}</span> <b>${escapeHtml(w.name)}</b> · ${t("Cycle")} ${w.startedCycle}</div>
                <span data-tip="${escapeHtml(totalBreakdown || `${c.totalUnits.toLocaleString()} / ${c.totalPersonnel.toLocaleString()}`)}"><b>${t("Warscore")}: ${Math.round(w.warscore)}%</b> · ${t("Casualties")}: ${escapeHtml(formatWarCasualties(c.totalUnits, c.totalPersonnel))}</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:0.5em;font-size:0.88em;margin-bottom:0.2em"><span><b>${t("Attackers")}:</b> ${atks}</span><span class="dl-muted" data-tip="${escapeHtml(atkBreakdown)}">${escapeHtml(formatWarCasualties(c.attackerUnits, c.attackerPersonnel))}</span></div>
              <div style="display:flex;justify-content:space-between;gap:0.5em;font-size:0.88em;margin-bottom:0.25em"><span><b>${t("Defenders")}:</b> ${defs}</span><span class="dl-muted" data-tip="${escapeHtml(defBreakdown)}">${escapeHtml(formatWarCasualties(c.defenderUnits, c.defenderPersonnel))}</span></div>
              ${occ ? `<div class="dl-muted" style="font-size:0.84em;margin-bottom:0.3em">${t("Occupied Provinces")}: ${occ}</div>` : ""}
              <div class="dl-bar-group">
                <select data-dl-peace-terms data-war-id="${escapeHtml(w.id)}">
                  <option value="victor_default">${t("Victor's Terms")}</option>
                  <option value="white_peace">${t("White Peace")}</option>
                  <option value="reparations">${t("War Reparations")}</option>
                  <option value="ceding">${t("Cede Occupied Provinces")}</option>
                  <option value="vassalize">${t("Enforce Subjugation")}</option>
                </select>
                <button type="button" class="dl-btn-xs" data-dl-action="signPeace" data-war-id="${escapeHtml(w.id)}">${t("Sign Peace")}</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="dl-panel dl-muted">${t("No active wars — the world is at peace")}</div>`;

    const truceRows = data.truces
      .map(
        tr => `<tr>
          <td><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${tr.fromId}">${escapeHtml(tr.fromName)}</button> ↔ <button type="button" class="dl-link" data-dl-action="inspectState" data-id="${tr.toId}">${escapeHtml(tr.toName)}</button></td>
          <td class="right">${tr.remainingMonths !== null ? `${Math.round(tr.remainingMonths)}m` : t("Indefinite")}</td>
        </tr>`
      )
      .join("");

    const warHist = data.warHistory.filter(
      w =>
        !q ||
        w.name.toLowerCase().includes(q) ||
        w.victorName.toLowerCase().includes(q) ||
        w.attackerNames.some(n => n.toLowerCase().includes(q)) ||
        w.defenderNames.some(n => n.toLowerCase().includes(q)) ||
        w.conquests.some(c => c.provinceName.toLowerCase().includes(q))
    );
    const warHistRows = warHist
      .map(w => {
        const cb = CASUS_BELLI_CATALOG[w.casusBelli] || CASUS_BELLI_CATALOG.conquest;
        const outcomeBadge =
          w.outcome === "white_peace"
            ? `<span class="dl-badge">${t("White Peace")}</span>`
            : `<span class="dl-badge accent">${escapeHtml(formatWarOutcomeLabel(w))}</span>`;
        const conquestHtml = w.conquests.length
          ? `<div class="dl-badges">${w.conquests
              .map(
                c =>
                  `<span class="dl-badge warn">${escapeHtml(c.provinceName)}: ${escapeHtml(c.fromStateName)} → ${escapeHtml(c.toStateName)}</span>`
              )
              .join(" ")}</div>`
          : "";
        const termsText = w.termsSummary.filter(term => !term.startsWith(`${t("Ceded")} `)).join(", ");
        const c = getWarCasualtyTotals(w);
        const atkBreakdown = formatUnitCasualtiesBreakdown(c.attackerByUnit);
        const defBreakdown = formatUnitCasualtiesBreakdown(c.defenderByUnit);
        const casTip = `${t("Attackers")}: ${formatWarCasualties(c.attackerUnits, c.attackerPersonnel)}${atkBreakdown ? ` (${atkBreakdown})` : ""} · ${t("Defenders")}: ${formatWarCasualties(c.defenderUnits, c.defenderPersonnel)}${defBreakdown ? ` (${defBreakdown})` : ""}`;
        return `<tr>
          <td><b>${escapeHtml(w.name)}</b></td>
          <td><span class="dl-badge">${escapeHtml(cb.label)}</span></td>
          <td class="right">#${w.startedCycle}–${w.endedCycle}</td>
          <td>${outcomeBadge}</td>
          <td>${renderStateRefsHtml(w.attackers, w.attackerNames)} vs ${renderStateRefsHtml(w.defenders, w.defenderNames)}</td>
          <td class="right">${w.finalWarscore}%</td>
          <td class="right" data-tip="${escapeHtml(casTip)}">${escapeHtml(formatWarCasualties(c.totalUnits, c.totalPersonnel))}</td>
          <td>${conquestHtml}${termsText ? `<span>${escapeHtml(termsText)}</span>` : ""}</td>
        </tr>`;
      })
      .join("");

    body.innerHTML = /* html */ `
      ${warCards}
      <div class="dl-panel dl-table-wrap">
        <b>${t("War & Conquest History")} (${warHist.length})</b>
        <table class="dl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("Conflict")}</th><th>${t("Casus Belli")}</th><th class="right">${t("Period")}</th><th>${t("Outcome")}</th><th>${t("Belligerents")}</th><th class="right">${t("Warscore")}</th><th class="right">${t("Casualties")}</th><th>${t("Conquests & Terms")}</th></tr></thead>
          <tbody>${warHistRows || `<tr><td colspan="8" class="dl-muted">${t("No concluded wars recorded yet")}</td></tr>`}</tbody>
        </table>
      </div>
      <div class="dl-panel dl-table-wrap">
        <b>${t("Active Truces")} (${data.truces.length})</b>
        <table class="dl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("Realms")}</th><th class="right">${t("Remaining")}</th></tr></thead>
          <tbody>${truceRows || `<tr><td colspan="2" class="dl-muted">${t("No active truces")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  if (activeTab === "crises") {
    const crises = data.crises.filter(
      c =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        getStateDisplay(c.aggressorId).name.toLowerCase().includes(q) ||
        getStateDisplay(c.defenderId).name.toLowerCase().includes(q)
    );
    const activeCrisesHtml = crises.length
      ? crises
          .map(c => {
            const def = CRISIS_CATALOG[c.kind];
            const aggr = c.aggressorBackers.map(id => getStateDisplay(id).name).join(", ");
            const defs = c.defenderBackers.map(id => getStateDisplay(id).name).join(", ");
            return `<div class="dl-panel">
              <div class="dl-card-head">
                <div><span class="dl-badge warn">${escapeHtml(def.label)}</span> <b>${escapeHtml(c.name)}</b></div>
                <span class="dl-badge ${c.tension >= 75 ? "warn" : "accent"}">${t("Tension")}: ${Math.round(c.tension)}%</span>
              </div>
              <div class="dl-bar-meter"><span class="dl-bar-fill" style="width:${Math.min(100, Math.round(c.tension))}%"></span></div>
              <div style="font-size:0.86em;margin-bottom:0.3em"><b>${t("Aggressor")}:</b> ${escapeHtml(aggr)} &nbsp;|&nbsp; <b>${t("Defender")}:</b> ${escapeHtml(defs)}</div>
              <div class="dl-bar-group">
                <button type="button" class="dl-btn-xs" data-dl-action="resolveCrisis" data-crisis-id="${escapeHtml(c.id)}" data-outcome="yield_demand">${t("Compromise")}</button>
                <button type="button" class="dl-btn-xs" data-dl-action="resolveCrisis" data-crisis-id="${escapeHtml(c.id)}" data-outcome="back_down">${t("Back Down")}</button>
                <button type="button" class="dl-btn-xs" data-dl-action="resolveCrisis" data-crisis-id="${escapeHtml(c.id)}" data-outcome="escalate_war">${t("Escalate War")}</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="dl-panel dl-muted">${t("No active Great Power Crises")}</div>`;

    const crisisHist = data.crisisHistory.filter(
      c =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.aggressorName.toLowerCase().includes(q) ||
        c.defenderName.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q)
    );
    const crisisHistRows = crisisHist
      .map(c => {
        const def = CRISIS_CATALOG[c.kind];
        const cls = c.outcome === "escalate_war" ? "warn" : c.outcome === "yield_demand" ? "accent" : "";
        return `<tr>
          <td><b>${escapeHtml(c.name)}</b></td>
          <td><span class="dl-badge">${escapeHtml(def?.label || c.kind)}</span></td>
          <td class="right">#${c.startedCycle}–${c.resolvedCycle}</td>
          <td class="right">${c.peakTension}%</td>
          <td><span class="dl-badge ${cls}">${escapeHtml(formatCrisisOutcomeLabel(c))}</span></td>
          <td>${renderStateRefsHtml(c.aggressorBackers, c.aggressorBackerNames)}</td>
          <td>${renderStateRefsHtml(c.defenderBackers, c.defenderBackerNames)}</td>
          <td>${escapeHtml(c.summary)}</td>
        </tr>`;
      })
      .join("");

    body.innerHTML = /* html */ `
      ${activeCrisesHtml}
      <div class="dl-panel dl-table-wrap">
        <b>${t("Recorded Great Power Congresses & Crises")} (${crisisHist.length})</b>
        <table class="dl-table" style="margin-top:0.3em">
          <thead><tr><th>${t("Congress / Crisis")}</th><th>${t("Flashpoint")}</th><th class="right">${t("Period")}</th><th class="right">${t("Tension")}</th><th>${t("Outcome")}</th><th>${t("Aggressor Backers")}</th><th>${t("Defender Backers")}</th><th>${t("Resolution")}</th></tr></thead>
          <tbody>${crisisHistRows || `<tr><td colspan="8" class="dl-muted">${t("No Great Power Congresses recorded yet")}</td></tr>`}</tbody>
        </table>
      </div>`;
    return;
  }

  const sparkHtml =
    data.trends.length >= 2
      ? `<div class="dl-sparks">
          ${[
            {
              label: t("Active Wars"),
              vals: data.trends.map(r => r.activeWars),
              color: "#dc2626",
              fmt: (v: number) => String(Math.round(v))
            },
            {
              label: t("Active Treaties"),
              vals: data.trends.map(r => r.treatyCount),
              color: "#2563eb",
              fmt: (v: number) => String(Math.round(v))
            },
            {
              label: t("Avg Infamy"),
              vals: data.trends.map(r => r.avgInfamy),
              color: "#d97706",
              fmt: (v: number) => `${rn(v, 1)}`
            },
            {
              label: t("Avg War Exhaustion"),
              vals: data.trends.map(r => r.avgWarExhaustion),
              color: "#7c3aed",
              fmt: (v: number) => `${rn(v, 1)}%`
            }
          ]
            .map(item => {
              const latest = item.vals[item.vals.length - 1];
              return `<div class="dl-spark-card">
                <div class="dl-spark-head"><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.fmt(latest))}</b></div>
                ${buildSparklineSvg(item.vals, item.color)}
              </div>`;
            })
            .join("")}
        </div>`
      : `<div class="dl-panel dl-muted">${t("Simulate at least 2 cycles to plot diplomatic trends")}</div>`;

  const logRows = data.log
    .filter(ev => !q || ev.summary.toLowerCase().includes(q) || ev.kind.toLowerCase().includes(q))
    .map(
      ev => `<tr>
        <td class="right">#${ev.cycle}</td>
        <td><span class="dl-badge">${escapeHtml(ev.kind.replace(/_/g, " "))}</span></td>
        <td><button type="button" class="dl-link" data-dl-action="inspectState" data-id="${ev.actorId}">${escapeHtml(ev.summary)}</button></td>
      </tr>`
    )
    .join("");

  body.innerHTML = /* html */ `
    ${sparkHtml}
    <div class="dl-panel dl-table-wrap">
      <b>${t("Diplomatic Chronicle")} (${data.log.length})</b>
      <table class="dl-table" style="margin-top:0.3em">
        <thead><tr><th class="right">${t("Cycle")}</th><th>${t("Event")}</th><th>${t("Summary")}</th></tr></thead>
        <tbody>${logRows || `<tr><td colspan="3" class="dl-muted">${t("No diplomatic events recorded yet")}</td></tr>`}</tbody>
      </table>
    </div>`;
}

export const DiplomacyLedger = {
  open,
  refresh: render
};
