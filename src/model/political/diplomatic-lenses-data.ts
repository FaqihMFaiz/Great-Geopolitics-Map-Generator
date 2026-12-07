import { POWER_BLOC_CATALOG, RELATIONS, SUBJECT_TIERS, TREATY_CATALOG } from "@/data/diplomacy";
import { Diplomacy } from "@/model/political/diplomacy";
import type { State } from "@/model/political/states-generator";
import { formatWarCasualties, getWarCasualtyTotals } from "@/model/political/warfare";
import { t } from "@/utils/i18n";
import { rn } from "@/utils/number-utils";

export type DiplomaticLensId = "blocs" | "infamy" | "wars" | "opinion";

export type PowerBlocLensEntry = {
  stateId: number;
  stateName: string;
  color: string;
  blocName: string;
  blocKindLabel: string;
  cohesion: number;
  isLeader: boolean;
  overlordName: string;
  subjectTierLabel: string;
};

export type PowerBlocsLensData = {
  regions: Map<number, PowerBlocLensEntry>;
  legendItems: { label: string; color: string; count: number }[];
  cellKey: (cellId: number) => number;
};

export type InfamyLensEntry = {
  stateId: number;
  stateName: string;
  rank: number;
  isGreatPower: boolean;
  powerScore: number;
  infamy: number;
  warExhaustion: number;
  coalitionCount: number;
  threatScore: number;
};

export type InfamyLensData = {
  regions: Map<number, InfamyLensEntry>;
  greatPowerCount: number;
  maxInfamy: number;
  coalitionTargetCount: number;
  cellKey: (cellId: number) => number;
};

export type WarFrontStatus = "peace" | "attacker" | "defender" | "occupied" | "crisis";

export type WarsLensEntry = {
  key: number;
  name: string;
  stateId: number;
  stateName: string;
  status: WarFrontStatus;
  warName?: string;
  warscore?: number;
  occupierName?: string;
  casualties?: number;
  personnelCasualties?: number;
  crisisName?: string;
  crisisTension?: number;
};

export type WarFrontArc = {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  warName: string;
  warscore: number;
};

export type WarsLensData = {
  regions: Map<number, WarsLensEntry>;
  warArcs: WarFrontArc[];
  activeWarCount: number;
  occupiedProvinceCount: number;
  activeCrisisCount: number;
  cellKey: (cellId: number) => number;
};

export type OpinionLensEntry = {
  stateId: number;
  stateName: string;
  isSelf: boolean;
  opinion: number;
  trust: number;
  relation: string;
  treatyLabels: string[];
  topDrivers: string;
};

export type OpinionLensData = {
  focusStateId: number;
  focusStateName: string;
  regions: Map<number, OpinionLensEntry>;
  selectableStates: { stateId: number; name: string }[];
  cellKey: (cellId: number) => number;
};

function livingStates(): State[] {
  return (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed && s.form !== "Anarchy"));
}

function stateDisplayName(stateId: number): string {
  const s = pack.states?.[stateId];
  return s?.fullName || s?.name || `${t("State")} #${stateId}`;
}

function getCapitalCoords(stateId: number): { x: number; y: number } | null {
  const state = pack.states?.[stateId];
  if (!state) return null;
  const burg = state.capital ? pack.burgs?.[state.capital] : undefined;
  if (burg && !burg.removed) return { x: burg.x, y: burg.y };
  const centerCell = state.center;
  if (centerCell !== undefined && pack.cells?.p?.[centerCell]) {
    return { x: pack.cells.p[centerCell][0], y: pack.cells.p[centerCell][1] };
  }
  return null;
}

export function computePowerBlocsLens(): PowerBlocsLensData {
  const regions = new Map<number, PowerBlocLensEntry>();
  const blocLegend = new Map<string, { label: string; color: string; count: number }>();
  let unalignedCount = 0;

  for (const state of livingStates()) {
    const directBloc = Diplomacy.getStateBloc(state.i);
    const overlordId = Diplomacy.getOverlordId(state.i);
    const overlordBloc = !directBloc && overlordId ? Diplomacy.getStateBloc(overlordId) : undefined;
    const bloc = directBloc ?? overlordBloc;
    const subjectTier = overlordId ? Diplomacy.getSubjectTier(state.i) : null;
    const subjectTierLabel = subjectTier ? SUBJECT_TIERS[subjectTier].label : "";
    const overlordName = overlordId ? stateDisplayName(overlordId) : "";

    let color = "#9ca3af";
    if (bloc) {
      color = bloc.color || pack.states?.[bloc.leaderId]?.color || "#3b82f6";
      const existing = blocLegend.get(bloc.id);
      if (existing) existing.count++;
      else blocLegend.set(bloc.id, { label: bloc.name, color, count: 1 });
    } else if (overlordId && pack.states?.[overlordId]?.color) {
      color = pack.states[overlordId].color!;
      unalignedCount++;
    } else {
      unalignedCount++;
    }

    regions.set(state.i, {
      stateId: state.i,
      stateName: stateDisplayName(state.i),
      color,
      blocName: bloc?.name || (overlordId ? `${overlordName} (${t("Subject")})` : t("Non-Aligned")),
      blocKindLabel: bloc ? POWER_BLOC_CATALOG[bloc.kind].label : t("Independent"),
      cohesion: bloc?.cohesion ?? 0,
      isLeader: Boolean(bloc && bloc.leaderId === state.i),
      overlordName,
      subjectTierLabel
    });
  }

  const legendItems = Array.from(blocLegend.values()).sort((a, b) => b.count - a.count);
  if (unalignedCount > 0) {
    legendItems.push({ label: t("Non-Aligned"), color: "#9ca3af", count: unalignedCount });
  }

  return {
    regions,
    legendItems,
    cellKey: cellId => pack.cells?.state?.[cellId] || 0
  };
}

export function computeInfamyLens(): InfamyLensData {
  const regions = new Map<number, InfamyLensEntry>();
  const rankings = Diplomacy.getGreatPowerRankings();
  const rankMap = new Map(rankings.map(r => [r.stateId, r]));
  let greatPowerCount = 0;
  let maxInfamy = 0;
  let coalitionTargetCount = 0;

  for (const state of livingStates()) {
    const gp = rankMap.get(state.i);
    const infamy = rn(state.diplomacyMeta?.infamy ?? 0, 1);
    const warExhaustion = rn(state.diplomacyMeta?.warExhaustion ?? 0, 1);
    const coalitionCount = Diplomacy.getCoalitionsTargeting(state.i).length;
    const isGreatPower = Boolean(gp?.isGreatPower);
    if (isGreatPower) greatPowerCount++;
    if (infamy > maxInfamy) maxInfamy = infamy;
    if (infamy >= 45 || coalitionCount > 0) coalitionTargetCount++;

    const threatScore = rn(Math.min(100, infamy + coalitionCount * 15), 1);
    regions.set(state.i, {
      stateId: state.i,
      stateName: stateDisplayName(state.i),
      rank: gp?.rank ?? 0,
      isGreatPower,
      powerScore: gp?.compositeScore ?? 0,
      infamy,
      warExhaustion,
      coalitionCount,
      threatScore
    });
  }

  return {
    regions,
    greatPowerCount,
    maxInfamy,
    coalitionTargetCount,
    cellKey: cellId => pack.cells?.state?.[cellId] || 0
  };
}

export function computeWarsLens(): WarsLensData {
  const regions = new Map<number, WarsLensEntry>();
  const wars = Diplomacy.getActiveWars();
  const crises = Diplomacy.getActiveCrises();

  const livingProvs = (pack.provinces ?? []).filter(p => Boolean(p?.i && !p.removed));
  const useProvs = livingProvs.length > 0 && Boolean(pack.cells?.province);

  const warByState = new Map<number, { status: "attacker" | "defender"; war: (typeof wars)[number] }>();
  const occByProv = new Map<number, { occupierId: number; war: (typeof wars)[number] }>();
  const crisisByState = new Map<number, (typeof crises)[number]>();
  const crisisByProv = new Map<number, (typeof crises)[number]>();

  const warArcs: WarFrontArc[] = [];
  for (const war of wars) {
    for (const sid of war.attackers) {
      if (!warByState.has(sid)) warByState.set(sid, { status: "attacker", war });
    }
    for (const sid of war.defenders) {
      if (!warByState.has(sid)) warByState.set(sid, { status: "defender", war });
    }
    for (const [pidStr, occId] of Object.entries(war.occupiedProvinces)) {
      occByProv.set(Number(pidStr), { occupierId: occId, war });
    }
    const fromPt = getCapitalCoords(war.attackerLeaderId);
    const toPt = getCapitalCoords(war.defenderLeaderId);
    if (fromPt && toPt) {
      warArcs.push({
        fromX: fromPt.x,
        fromY: fromPt.y,
        toX: toPt.x,
        toY: toPt.y,
        warName: war.name,
        warscore: Math.round(war.warscore)
      });
    }
  }

  for (const cr of crises) {
    if (cr.targetProvinceId) crisisByProv.set(cr.targetProvinceId, cr);
    crisisByState.set(cr.aggressorId, cr);
    crisisByState.set(cr.defenderId, cr);
  }

  if (useProvs) {
    for (const prov of livingProvs) {
      const stateId = prov.state || 0;
      const stateName = stateId ? stateDisplayName(stateId) : t("Neutral");
      const occ = occByProv.get(prov.i);
      const provCrisis = crisisByProv.get(prov.i);
      const stateWar = stateId ? warByState.get(stateId) : undefined;
      const stateCrisis = stateId ? crisisByState.get(stateId) : undefined;

      if (occ) {
        const totals = getWarCasualtyTotals(occ.war);
        regions.set(prov.i, {
          key: prov.i,
          name: prov.fullName || prov.name,
          stateId,
          stateName,
          status: "occupied",
          warName: occ.war.name,
          warscore: Math.round(occ.war.warscore),
          occupierName: stateDisplayName(occ.occupierId),
          casualties: totals.totalUnits,
          personnelCasualties: totals.totalPersonnel
        });
      } else if (stateWar) {
        const totals = getWarCasualtyTotals(stateWar.war);
        regions.set(prov.i, {
          key: prov.i,
          name: prov.fullName || prov.name,
          stateId,
          stateName,
          status: stateWar.status,
          warName: stateWar.war.name,
          warscore: Math.round(stateWar.war.warscore),
          casualties: totals.totalUnits,
          personnelCasualties: totals.totalPersonnel
        });
      } else if (provCrisis || stateCrisis) {
        const cr = provCrisis ?? stateCrisis!;
        regions.set(prov.i, {
          key: prov.i,
          name: prov.fullName || prov.name,
          stateId,
          stateName,
          status: "crisis",
          crisisName: cr.name,
          crisisTension: Math.round(cr.tension)
        });
      } else {
        regions.set(prov.i, {
          key: prov.i,
          name: prov.fullName || prov.name,
          stateId,
          stateName,
          status: "peace"
        });
      }
    }
  } else {
    for (const s of livingStates()) {
      const stateWar = warByState.get(s.i);
      const totals = stateWar ? getWarCasualtyTotals(stateWar.war) : undefined;
      const cr = crisisByState.get(s.i);
      regions.set(s.i, {
        key: s.i,
        name: stateDisplayName(s.i),
        stateId: s.i,
        stateName: stateDisplayName(s.i),
        status: stateWar ? stateWar.status : cr ? "crisis" : "peace",
        warName: stateWar?.war.name,
        warscore: stateWar ? Math.round(stateWar.war.warscore) : undefined,
        casualties: totals?.totalUnits,
        personnelCasualties: totals?.totalPersonnel,
        crisisName: cr?.name,
        crisisTension: cr ? Math.round(cr.tension) : undefined
      });
    }
  }

  return {
    regions,
    warArcs,
    activeWarCount: wars.length,
    occupiedProvinceCount: occByProv.size,
    activeCrisisCount: crises.length,
    cellKey: cellId => (useProvs ? pack.cells?.province?.[cellId] || 0 : pack.cells?.state?.[cellId] || 0)
  };
}

export function computeOpinionLens(requestedFocusId?: number): OpinionLensData {
  return Diplomacy.withBatchCache(() => computeOpinionLensInner(requestedFocusId));
}

function computeOpinionLensInner(requestedFocusId?: number): OpinionLensData {
  const states = livingStates();
  const rankings = Diplomacy.getGreatPowerRankings();
  const rankMap = new Map(rankings.map(r => [r.stateId, r.compositeScore]));

  const selectableStates = states
    .map(s => ({ stateId: s.i, name: stateDisplayName(s.i), score: rankMap.get(s.i) ?? 0 }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map(({ stateId, name }) => ({ stateId, name }));

  const validFocus =
    requestedFocusId && states.some(s => s.i === requestedFocusId)
      ? requestedFocusId
      : (selectableStates[0]?.stateId ?? 0);

  const regions = new Map<number, OpinionLensEntry>();
  const focusState = validFocus ? pack.states?.[validFocus] : undefined;

  if (validFocus && focusState) {
    for (const state of states) {
      if (state.i === validFocus) {
        regions.set(state.i, {
          stateId: state.i,
          stateName: stateDisplayName(state.i),
          isSelf: true,
          opinion: 100,
          trust: 100,
          relation: t("Focus Realm"),
          treatyLabels: [],
          topDrivers: ""
        });
        continue;
      }

      const op = Diplomacy.getBilateralOpinion(validFocus, state.i);
      const rawRel = focusState.diplomacy?.[state.i] || "Neutral";
      const relLabel = RELATIONS[rawRel]?.label || rawRel;
      const treaties = Diplomacy.getActiveTreaties(validFocus)
        .filter(
          tr =>
            (tr.fromStateId === validFocus && tr.toStateId === state.i) ||
            (tr.toStateId === validFocus && tr.fromStateId === state.i)
        )
        .map(tr => TREATY_CATALOG[tr.kind].label);
      const topDrivers = op.drivers
        .slice(0, 3)
        .map(d => `${d.label} ${d.value > 0 ? `+${d.value}` : d.value}`)
        .join(" · ");

      regions.set(state.i, {
        stateId: state.i,
        stateName: stateDisplayName(state.i),
        isSelf: false,
        opinion: Math.round(op.total),
        trust: Math.round(op.trust),
        relation: relLabel,
        treatyLabels: treaties,
        topDrivers
      });
    }
  }

  return {
    focusStateId: validFocus,
    focusStateName: validFocus ? stateDisplayName(validFocus) : t("None"),
    regions,
    selectableStates,
    cellKey: cellId => pack.cells?.state?.[cellId] || 0
  };
}

export function formatWarsTooltipSummary(entry: WarsLensEntry): string {
  if (entry.status === "occupied") {
    return `${entry.name} (${entry.stateName}) — ${t("Occupied by")} ${entry.occupierName} (${entry.warName || ""})`;
  }
  if (entry.status === "attacker" || entry.status === "defender") {
    const role = entry.status === "attacker" ? t("Attacker") : t("Defender");
    const cas = formatWarCasualties(entry.casualties || 0, entry.personnelCasualties ?? entry.casualties ?? 0);
    return `${entry.name} (${entry.stateName}) — ${role} · ${entry.warName || ""} (${cas} ${t("casualties")})`;
  }
  if (entry.status === "crisis") {
    return `${entry.name} (${entry.stateName}) — ${entry.crisisName || ""} (${entry.crisisTension ?? 0}%)`;
  }
  return `${entry.name} (${entry.stateName}) — ${t("At Peace")}`;
}
