import { ESTATE_CATALOG, getPillarOption } from "@/data/politics";
import { Politics } from "@/model/political/politics";
import type { State } from "@/model/political/states-generator";
import type { RegimeFamily } from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type PoliticalLensId = "regime" | "unrest" | "legitimacy" | "faction";
export type LegitimacyGranularity = "state" | "province";
export type FactionLensMode = "estates" | "parties";

export const REGIME_FAMILY_COLORS: Record<RegimeFamily, string> = {
  monarchy: "#7b4ca0",
  republic: "#2f78b4",
  theocracy: "#d4a024",
  military: "#b53838",
  tribal: "#6a8f4e"
};

export const REGIME_FAMILY_LABELS: Record<RegimeFamily, () => string> = {
  monarchy: () => t("Monarchy"),
  republic: () => t("Republic"),
  theocracy: () => t("Theocracy"),
  military: () => t("Military"),
  tribal: () => t("Tribal")
};

export type RegimeLensEntry = {
  stateId: number;
  stateName: string;
  regimeLabel: string;
  regimeFamily: RegimeFamily;
  color: string;
  executiveLabel: string;
  legislatureLabel: string;
  structureLabel: string;
  rulerLabel: string;
  dynasty: string;
};

export type RegimeLensData = {
  regions: Map<number, RegimeLensEntry>;
  legendItems: { family: RegimeFamily; label: string; color: string; count: number }[];
  cellKey: (cellId: number) => number;
};

export type UnrestLensEntry = {
  key: number;
  name: string;
  stateId: number;
  stateName: string;
  unrest: number;
  separatism: number;
  autonomous: boolean;
  majorityCultureName: string;
  drivers: string[];
};

export type UnrestLensData = {
  regions: Map<number, UnrestLensEntry>;
  avgUnrest: number;
  maxUnrest: number;
  secessionRiskCount: number;
  cellKey: (cellId: number) => number;
};

export type LegitimacyLensEntry = {
  key: number;
  name: string;
  stateId: number;
  stateName: string;
  score: number;
  label: string;
  adminRatio: number;
  overextended: boolean;
  taxEfficiencyPct: number;
  autonomous: boolean;
};

export type LegitimacyLensData = {
  granularity: LegitimacyGranularity;
  regions: Map<number, LegitimacyLensEntry>;
  avgScore: number;
  overextendedCount: number;
  cellKey: (cellId: number) => number;
};

export type FactionLensEntry = {
  stateId: number;
  stateName: string;
  label: string;
  shortLabel: string;
  color: string;
  sharePct: number;
  secondaryNote: string;
  isParty: boolean;
};

export type FactionLensData = {
  mode: FactionLensMode;
  regions: Map<number, FactionLensEntry>;
  legendItems: { label: string; color: string; count: number }[];
  cellKey: (cellId: number) => number;
};

function livingStates(): State[] {
  return (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed));
}

export function computeRegimeLens(): RegimeLensData {
  const regions = new Map<number, RegimeLensEntry>();
  const familyCounts = new Map<RegimeFamily, number>();

  for (const state of livingStates()) {
    const snap = Politics.analyze(state.i);
    if (!snap) continue;
    const color = REGIME_FAMILY_COLORS[snap.regimeFamily] || "#888";
    familyCounts.set(snap.regimeFamily, (familyCounts.get(snap.regimeFamily) || 0) + 1);
    regions.set(state.i, {
      stateId: state.i,
      stateName: state.fullName || state.name,
      regimeLabel: snap.regimeLabel,
      regimeFamily: snap.regimeFamily,
      color,
      executiveLabel: getPillarOption("executive", snap.constitution.executive).label(),
      legislatureLabel: getPillarOption("legislature", snap.constitution.legislature).label(),
      structureLabel: getPillarOption("structure", snap.constitution.structure).label(),
      rulerLabel: `${snap.ruler.title} ${snap.ruler.name}`,
      dynasty: snap.ruler.dynasty || ""
    });
  }

  const legendItems = Array.from(familyCounts.entries())
    .map(([family, count]) => ({
      family,
      label: REGIME_FAMILY_LABELS[family](),
      color: REGIME_FAMILY_COLORS[family],
      count
    }))
    .sort((a, b) => b.count - a.count);

  const cellKey = (cellId: number) => {
    const sId = pack.cells?.state?.[cellId] || 0;
    return sId && regions.has(sId) ? sId : 0;
  };

  return { regions, legendItems, cellKey };
}

export function computeUnrestLens(): UnrestLensData {
  const regions = new Map<number, UnrestLensEntry>();
  let provSum = 0;
  let provCount = 0;
  let maxUnrest = 0;
  let secessionRiskCount = 0;

  for (const state of livingStates()) {
    const snap = Politics.analyze(state.i);
    if (!snap) continue;
    const stateName = state.fullName || state.name;

    for (const p of snap.provinceUnrest) {
      provSum += p.unrest;
      provCount++;
      if (p.unrest > maxUnrest) maxUnrest = p.unrest;
      if (p.separatism >= 70 || p.unrest >= 65) secessionRiskCount++;
      regions.set(p.provinceId, {
        key: p.provinceId,
        name: p.name,
        stateId: state.i,
        stateName,
        unrest: p.unrest,
        separatism: p.separatism,
        autonomous: p.autonomous,
        majorityCultureName: p.majorityCultureName,
        drivers: p.drivers
      });
    }

    // Fallback entry for state cells outside any province
    regions.set(100000 + state.i, {
      key: 100000 + state.i,
      name: stateName,
      stateId: state.i,
      stateName,
      unrest: snap.avgUnrest,
      separatism: snap.maxSeparatism,
      autonomous: false,
      majorityCultureName: pack.cultures?.[state.culture]?.name || t("Unknown"),
      drivers: snap.activeCrisis ? [snap.activeCrisis.label] : []
    });
  }

  const cellKey = (cellId: number) => {
    const sId = pack.cells?.state?.[cellId] || 0;
    if (!sId || !pack.states?.[sId] || pack.states[sId].removed) return 0;
    const pId = pack.cells?.province?.[cellId] || 0;
    return pId > 0 && regions.has(pId) ? pId : regions.has(100000 + sId) ? 100000 + sId : 0;
  };

  return {
    regions,
    avgUnrest: provCount ? Math.round(provSum / provCount) : 0,
    maxUnrest,
    secessionRiskCount,
    cellKey
  };
}

export function computeLegitimacyLens(granularity: LegitimacyGranularity = "state"): LegitimacyLensData {
  const regions = new Map<number, LegitimacyLensEntry>();
  let sumScore = 0;
  let scoreCount = 0;
  let overextendedCount = 0;

  for (const state of livingStates()) {
    const snap = Politics.analyze(state.i);
    if (!snap) continue;
    const stateName = state.fullName || state.name;
    const overextended = snap.admin.overextension > 0;
    if (overextended) overextendedCount++;
    const taxEfficiencyPct = Math.round(snap.taxEfficiency * 100);

    if (granularity === "state") {
      sumScore += snap.legitimacy.total;
      scoreCount++;
      regions.set(state.i, {
        key: state.i,
        name: stateName,
        stateId: state.i,
        stateName,
        score: snap.legitimacy.total,
        label: snap.legitimacy.label,
        adminRatio: snap.admin.ratio,
        overextended,
        taxEfficiencyPct,
        autonomous: false
      });
    } else {
      for (const p of snap.provinceUnrest) {
        const controlPenalty = p.remotenessPct * 0.55 + (p.autonomous ? 22 : 0) + snap.admin.overextension * 35;
        const score = Math.round(minmax(snap.legitimacy.total * 0.5 + (100 - controlPenalty) * 0.5, 0, 100));
        sumScore += score;
        scoreCount++;
        regions.set(p.provinceId, {
          key: p.provinceId,
          name: p.name,
          stateId: state.i,
          stateName,
          score,
          label:
            score >= 75 ? t("Tight Control") : score >= 50 ? t("Governed") : score >= 30 ? t("Loose") : t("Frontier"),
          adminRatio: snap.admin.ratio,
          overextended,
          taxEfficiencyPct,
          autonomous: p.autonomous
        });
      }
      regions.set(100000 + state.i, {
        key: 100000 + state.i,
        name: stateName,
        stateId: state.i,
        stateName,
        score: snap.legitimacy.total,
        label: snap.legitimacy.label,
        adminRatio: snap.admin.ratio,
        overextended,
        taxEfficiencyPct,
        autonomous: false
      });
    }
  }

  const cellKey = (cellId: number) => {
    const sId = pack.cells?.state?.[cellId] || 0;
    if (!sId || !pack.states?.[sId] || pack.states[sId].removed) return 0;
    if (granularity === "state") return regions.has(sId) ? sId : 0;
    const pId = pack.cells?.province?.[cellId] || 0;
    return pId > 0 && regions.has(pId) ? pId : regions.has(100000 + sId) ? 100000 + sId : 0;
  };

  return {
    granularity,
    regions,
    avgScore: scoreCount ? Math.round(sumScore / scoreCount) : 0,
    overextendedCount,
    cellKey
  };
}

export function computeFactionLens(mode: FactionLensMode = "estates"): FactionLensData {
  const regions = new Map<number, FactionLensEntry>();
  const bucketMap = new Map<string, { label: string; color: string; count: number }>();

  const bump = (label: string, color: string) => {
    const existing = bucketMap.get(label);
    if (existing) existing.count++;
    else bucketMap.set(label, { label, color, count: 1 });
  };

  for (const state of livingStates()) {
    const snap = Politics.analyze(state.i);
    if (!snap) continue;
    const stateName = state.fullName || state.name;
    const dom = snap.dominantEstate;

    if (mode === "parties" && snap.parliament.isElected && snap.parliament.parties.length) {
      const lead = snap.parliament.parties[0];
      bump(lead.label, lead.color);
      regions.set(state.i, {
        stateId: state.i,
        stateName,
        label: lead.label,
        shortLabel: lead.label,
        color: lead.color,
        sharePct: lead.seats,
        secondaryNote: t("Coalition {{seats}}/100 seats · {{chamber}}", {
          seats: snap.parliament.coalitionSeats,
          chamber: snap.parliament.chamberLabel
        }),
        isParty: true
      });
    } else {
      const color = ESTATE_CATALOG[dom.id]?.color || dom.color;
      const bucketLabel = mode === "parties" ? `${dom.shortLabel} (${t("Autocratic")})` : dom.shortLabel;
      bump(bucketLabel, color);
      regions.set(state.i, {
        stateId: state.i,
        stateName,
        label: dom.label,
        shortLabel: dom.shortLabel,
        color,
        sharePct: rn(dom.clout, 1),
        secondaryNote: t("Approval {{app}}/100 · {{policy}}", {
          app: dom.approval,
          policy: snap.culturalPolicyLabel
        }),
        isParty: false
      });
    }
  }

  const legendItems = Array.from(bucketMap.values()).sort((a, b) => b.count - a.count);
  const cellKey = (cellId: number) => {
    const sId = pack.cells?.state?.[cellId] || 0;
    return sId && regions.has(sId) ? sId : 0;
  };

  return { mode, regions, legendItems, cellKey };
}
