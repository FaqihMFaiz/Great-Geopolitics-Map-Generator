import { getInverseRelation, RELATIONS, TREATY_CATALOG } from "@/data/diplomacy";
import { synthesizeRegime } from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import { Cultures } from "@/model/society/cultures-generator";
import type {
  AiPersonalityId,
  BilateralOpinion,
  DiplomacyEditMode,
  DiplomacyEventKind,
  DiplomacyLogEntry,
  DiplomaticTreaty,
  GreatPowerEntry,
  OpinionDriver,
  StateDiplomacyMeta,
  StateDiplomacySnapshot,
  TreatyKind,
  TreatyProposalEvaluation,
  WorldDiplomacyRoot
} from "@/types/diplomacy";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import type { State } from "./states-generator";

const MAX_LOG_ENTRIES = 120;
const BASE_DIPLO_SLOTS = 4;

const isLivingState = (s?: State): s is State => Boolean(s?.i && !s.removed);
const isRuledState = (s?: State): s is State => isLivingState(s) && s.form !== "Anarchy";

function sumMilitaryTroops(state: State): number {
  let total = 0;
  for (const reg of state.military ?? []) total += reg.a || 0;
  return total;
}

function deriveAiPersonality(state: State): AiPersonalityId {
  const constitution = state.politics?.constitution;
  if (constitution) {
    const family = synthesizeRegime(constitution).family;
    if (family === "republic") return "mercantile";
    if (family === "military") return "expansionist";
    if (family === "theocracy") return "status_quo";
  }
  if (state.type === "Naval") return "mercantile";
  if (state.type === "Nomadic" || state.type === "Hunting") return "opportunist";
  if (state.type === "Highland") return "defensive";
  return "status_quo";
}

function estimateLegitimacyScore(state: State): number {
  const pol = state.politics;
  if (!pol) return 68;
  let score = 74;
  if (pol.reformPenalty) score -= Math.min(25, pol.reformPenalty * 2);
  if (pol.activeCrisis) score -= 18;
  if (pol.successionCrisis?.active) score -= 22;
  if (pol.ruler?.inRegency) score -= 8;
  const infamy = state.diplomacyMeta?.infamy ?? 0;
  if (infamy > 20) score -= Math.min(20, (infamy - 20) * 0.5);
  return minmax(rn(score), 15, 100);
}

function relationOpinionValue(relation: string | undefined): number {
  switch (relation) {
    case "Ally":
      return 35;
    case "Friendly":
      return 20;
    case "Suzerain":
      return 18;
    case "Vassal":
      return 10;
    case "Suspicion":
      return -20;
    case "Rival":
      return -45;
    case "Enemy":
      return -75;
    default:
      return 0;
  }
}

class DiplomacyModule {
  private _mutationSeq = 0;
  private _gpCache: {
    rev: number;
    mut: number;
    entries: GreatPowerEntry[];
    byState: Map<number, GreatPowerEntry>;
  } | null = null;
  private _relCache: { rev: number; mut: number; byState: Map<number, number> } | null = null;

  private touch(markPack = true): void {
    this._mutationSeq++;
    if (markPack && typeof Pack?.markChanged === "function") Pack.markChanged();
  }

  ensureRoot(): WorldDiplomacyRoot {
    const neutral = typeof pack !== "undefined" ? pack.states?.[0] : undefined;
    if (!neutral) {
      return {
        editMode: "simulation",
        treaties: [],
        log: [],
        allowAiWars: true,
        allowBorderChanges: true,
        cycle: 0,
        nextTreatySeq: 1
      };
    }
    neutral.worldDiplomacy ??= {
      editMode: "simulation",
      treaties: [],
      log: [],
      allowAiWars: true,
      allowBorderChanges: true,
      cycle: 0,
      nextTreatySeq: 1
    };
    const root = neutral.worldDiplomacy;
    root.editMode ||= "simulation";
    root.treaties ??= [];
    root.log ??= [];
    root.allowAiWars ??= true;
    root.allowBorderChanges ??= true;
    root.cycle ??= 0;
    root.nextTreatySeq ??= 1;
    return root;
  }

  getEditMode(): DiplomacyEditMode {
    return this.ensureRoot().editMode;
  }

  setEditMode(mode: DiplomacyEditMode): void {
    this.ensureRoot().editMode = mode;
    this.touch(true);
  }

  isAllowAiWars(): boolean {
    return this.ensureRoot().allowAiWars;
  }

  setAllowAiWars(enabled: boolean): void {
    this.ensureRoot().allowAiWars = enabled;
    this.touch(true);
  }

  isAllowBorderChanges(): boolean {
    return this.ensureRoot().allowBorderChanges;
  }

  setAllowBorderChanges(enabled: boolean): void {
    this.ensureRoot().allowBorderChanges = enabled;
    this.touch(true);
  }

  ensureStateMeta(stateId: number): StateDiplomacyMeta {
    const state = pack.states?.[stateId];
    if (!state) return { trust: {}, infamy: 0, warExhaustion: 0 };
    state.diplomacyMeta ??= {
      trust: {},
      infamy: 0,
      warExhaustion: 0,
      aiPersonality: deriveAiPersonality(state)
    };
    state.diplomacyMeta.trust ??= {};
    state.diplomacyMeta.infamy ??= 0;
    state.diplomacyMeta.warExhaustion ??= 0;
    state.diplomacyMeta.aiPersonality ??= deriveAiPersonality(state);
    return state.diplomacyMeta;
  }

  backfillDefaults(): void {
    this.ensureRoot();
    for (const s of pack.states ?? []) {
      if (!isLivingState(s)) continue;
      this.ensureStateMeta(s.i);
    }
    this._mutationSeq++;
  }

  private getStateDominantReligions(): Map<number, number> {
    const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
    if (this._relCache && this._relCache.rev === rev && this._relCache.mut === this._mutationSeq) {
      return this._relCache.byState;
    }

    const byState = new Map<number, number>();
    const cells = typeof pack !== "undefined" ? pack.cells : undefined;
    if (cells?.state && cells?.religion && cells?.i?.length) {
      const counts = new Map<number, Map<number, number>>();
      for (let i = 0; i < cells.i.length; i++) {
        const sId = cells.state[i];
        const rId = cells.religion[i];
        if (!sId || !rId) continue;
        let inner = counts.get(sId);
        if (!inner) {
          inner = new Map();
          counts.set(sId, inner);
        }
        inner.set(rId, (inner.get(rId) ?? 0) + 1);
      }
      for (const [sId, inner] of counts) {
        let bestRel = 0;
        let bestCount = -1;
        for (const [rId, cnt] of inner) {
          if (cnt > bestCount) {
            bestCount = cnt;
            bestRel = rId;
          }
        }
        if (bestRel > 0) byState.set(sId, bestRel);
      }
    }

    this._relCache = { rev, mut: this._mutationSeq, byState };
    return byState;
  }

  private getPairProjectionScore(state: State, treaties: DiplomaticTreaty[]): number {
    let score = 0;
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === state.i) continue;
      const rel = state.diplomacy?.[other.i];
      if (rel === "Ally") score += 12;
      else if (rel === "Vassal" || rel === "Suzerain") score += 10;
      else if (rel === "Friendly") score += 4;
    }
    for (const tr of treaties) {
      if (tr.fromStateId !== state.i && tr.toStateId !== state.i) continue;
      if (tr.kind === "offensive_alliance" || tr.kind === "defensive_pact" || tr.kind === "guarantee") {
        score += 10;
      } else if (tr.kind === "non_aggression") {
        score += 4;
      }
    }
    return minmax(score, 0, 100);
  }

  getGreatPowerRankings(): GreatPowerEntry[] {
    const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
    if (this._gpCache && this._gpCache.rev === rev && this._gpCache.mut === this._mutationSeq) {
      return this._gpCache.entries;
    }

    const active = (pack.states ?? []).filter(isRuledState);
    if (!active.length) {
      const empty = {
        rev,
        mut: this._mutationSeq,
        entries: [] as GreatPowerEntry[],
        byState: new Map<number, GreatPowerEntry>()
      };
      this._gpCache = empty;
      return empty.entries;
    }

    const treaties = this.ensureRoot().treaties;
    const raw = active.map(s => {
      const acct = typeof Accounts?.ofState === "function" ? Accounts.ofState(s.i) : undefined;
      const gdp = acct?.product ?? Math.max(100, (s.rural ?? 0) * 1.2 + (s.urban ?? 0) * 3.5 + (s.cells ?? 0) * 8);
      const army = sumMilitaryTroops(s);
      const pop = (s.rural ?? 0) + (s.urban ?? 0) || (s.cells ?? 0) * 50;
      const leg = estimateLegitimacyScore(s);
      const proj = this.getPairProjectionScore(s, treaties);
      return { stateId: s.i, gdp, army, pop, leg, proj };
    });

    const maxGdp = Math.max(1, ...raw.map(r => r.gdp));
    const maxArmy = Math.max(1, ...raw.map(r => r.army));
    const maxPop = Math.max(1, ...raw.map(r => r.pop));

    const scored: GreatPowerEntry[] = raw.map(r => {
      const gdpScore = rn((r.gdp / maxGdp) * 100, 1);
      const armyScore = rn((r.army / maxArmy) * 100, 1);
      const populationScore = rn((r.pop / maxPop) * 100, 1);
      const legitimacyScore = rn(r.leg, 1);
      const projectionScore = rn(r.proj, 1);
      const compositeScore = rn(
        0.35 * gdpScore + 0.25 * armyScore + 0.2 * populationScore + 0.1 * legitimacyScore + 0.1 * projectionScore,
        1
      );
      return {
        stateId: r.stateId,
        rank: 0,
        compositeScore,
        gdpScore,
        armyScore,
        populationScore,
        legitimacyScore,
        projectionScore,
        isGreatPower: false
      };
    });

    scored.sort((a, b) => b.compositeScore - a.compositeScore || a.stateId - b.stateId);
    const gpCap = Math.min(scored.length, Math.max(3, Math.min(8, Math.round(scored.length * 0.12))));
    const byState = new Map<number, GreatPowerEntry>();
    for (let i = 0; i < scored.length; i++) {
      scored[i].rank = i + 1;
      scored[i].isGreatPower = i < gpCap;
      byState.set(scored[i].stateId, scored[i]);
    }

    this._gpCache = { rev, mut: this._mutationSeq, entries: scored, byState };
    return scored;
  }

  getActiveTreaties(stateId?: number): DiplomaticTreaty[] {
    const treaties = this.ensureRoot().treaties;
    if (stateId === undefined) return [...treaties];
    return treaties.filter(tEntry => tEntry.fromStateId === stateId || tEntry.toStateId === stateId);
  }

  getTreatiesBetween(stateA: number, stateB: number): DiplomaticTreaty[] {
    if (!stateA || !stateB || stateA === stateB) return [];
    return this.ensureRoot().treaties.filter(
      tr =>
        (tr.fromStateId === stateA && tr.toStateId === stateB) || (tr.fromStateId === stateB && tr.toStateId === stateA)
    );
  }

  hasActiveTreaty(actorId: number, targetId: number, kind: TreatyKind): boolean {
    const def = TREATY_CATALOG[kind];
    return this.ensureRoot().treaties.some(tr => {
      if (tr.kind !== kind) return false;
      if (def.mutual) {
        return (
          (tr.fromStateId === actorId && tr.toStateId === targetId) ||
          (tr.fromStateId === targetId && tr.toStateId === actorId)
        );
      }
      if (kind === "reparations") {
        return tr.fromStateId === targetId && tr.toStateId === actorId;
      }
      return tr.fromStateId === actorId && tr.toStateId === targetId;
    });
  }

  getDiplomaticSlots(stateId: number): { used: number; max: number } {
    this.getGreatPowerRankings();
    const gp = this._gpCache?.byState.get(stateId);
    const bonus = pack.states?.[stateId]?.diplomacyMeta?.diplomaticCapacityBonus ?? 0;
    const max = Math.max(2, BASE_DIPLO_SLOTS + (gp?.isGreatPower ? 2 : 0) + bonus);

    let used = 0;
    for (const tr of this.getActiveTreaties(stateId)) {
      const def = TREATY_CATALOG[tr.kind];
      if (!def || def.slotCost <= 0) continue;
      if (tr.kind === "guarantee" && tr.toStateId === stateId && tr.fromStateId !== stateId) continue;
      used += def.slotCost;
    }
    return { used: rn(used, 1), max };
  }

  getBilateralOpinion(viewerId: number, targetId: number): BilateralOpinion {
    const viewer = pack.states?.[viewerId];
    const target = pack.states?.[targetId];
    if (!isLivingState(viewer) || !isLivingState(target) || viewerId === targetId) {
      return { fromId: viewerId, toId: targetId, total: 0, trust: 50, drivers: [] };
    }

    const drivers: OpinionDriver[] = [];
    const relation = viewer.diplomacy?.[targetId];
    const relVal = relationOpinionValue(relation);
    if (relVal !== 0 && relation) {
      drivers.push({ key: "relation", label: RELATIONS[relation]?.label ?? relation, value: relVal });
    }

    const pairTreaties = this.getTreatiesBetween(viewerId, targetId);
    for (const tr of pairTreaties) {
      let val = 0;
      if (tr.kind === "offensive_alliance") val = 20;
      else if (tr.kind === "defensive_pact") val = 15;
      else if (tr.kind === "guarantee") val = tr.toStateId === viewerId ? 12 : 6;
      else if (tr.kind === "non_aggression") val = 8;
      else if (tr.kind === "military_access") val = 5;
      else if (tr.kind === "truce") val = 4;
      else if (tr.kind === "reparations") val = tr.fromStateId === viewerId ? -12 : 4;
      if (val !== 0) drivers.push({ key: `treaty_${tr.kind}`, label: TREATY_CATALOG[tr.kind].shortLabel, value: val });
    }

    if (typeof TradeDiplomacy?.sameCustomsUnion === "function" && TradeDiplomacy.sameCustomsUnion(viewerId, targetId)) {
      drivers.push({ key: "customs_union", label: t("Customs Union"), value: 20 });
    } else if (typeof TradeDiplomacy?.getTradePact === "function") {
      const pact = TradeDiplomacy.getTradePact(viewerId, targetId);
      if (pact === "freeTrade") drivers.push({ key: "trade_pact", label: t("Free Trade"), value: 15 });
      else if (pact === "preferential") drivers.push({ key: "trade_pact", label: t("Preferential Trade"), value: 8 });
      else if (pact === "sanctions") drivers.push({ key: "trade_pact", label: t("Sanctions"), value: -25 });
    }

    const viewerDyn = viewer.politics?.ruler?.dynasty;
    const targetDyn = target.politics?.ruler?.dynasty;
    if (viewerDyn && targetDyn && viewerDyn === targetDyn) {
      drivers.push({ key: "dynasty", label: t("Shared Dynasty"), value: 25 });
    }

    if (viewer.culture && target.culture && typeof Cultures?.getKinship === "function") {
      const kin = Cultures.getKinship(viewer.culture, target.culture);
      if (kin === 0) drivers.push({ key: "culture", label: t("Same Culture"), value: 12 });
      else if (kin === 1) drivers.push({ key: "culture", label: t("Close Kin"), value: 6 });
      else if (kin === 2) drivers.push({ key: "culture", label: t("Distant Kin"), value: 2 });
      else drivers.push({ key: "culture", label: t("Foreign Culture"), value: -4 });
    }

    const relMap = this.getStateDominantReligions();
    const rA = relMap.get(viewerId);
    const rB = relMap.get(targetId);
    if (rA && rB) {
      drivers.push(
        rA === rB
          ? { key: "religion", label: t("Shared Faith"), value: 10 }
          : { key: "religion", label: t("Religious Divide"), value: -8 }
      );
    }

    if (viewer.politics?.constitution && target.politics?.constitution) {
      const famA = synthesizeRegime(viewer.politics.constitution).family;
      const famB = synthesizeRegime(target.politics.constitution).family;
      if (famA === famB) {
        drivers.push({ key: "regime", label: t("Regime Affinity"), value: 8 });
      } else if ((famA === "monarchy" && famB === "republic") || (famA === "republic" && famB === "monarchy")) {
        drivers.push({ key: "regime", label: t("Ideological Friction"), value: -6 });
      }
    }

    if (viewer.neighbors?.includes(targetId)) {
      drivers.push({ key: "border", label: t("Border Friction"), value: -5 });
    }

    const targetInfamy = Math.round(target.diplomacyMeta?.infamy ?? 0);
    if (targetInfamy > 0) {
      drivers.push({ key: "infamy", label: t("Target Infamy"), value: -Math.min(40, Math.round(targetInfamy * 0.6)) });
    }

    const trust = minmax(viewer.diplomacyMeta?.trust?.[targetId] ?? 50, 0, 100);
    const trustMod = minmax(Math.round((trust - 50) * 0.5), -25, 25);
    if (trustMod !== 0) {
      drivers.push({ key: "trust", label: t("Diplomatic Trust"), value: trustMod });
    }

    let mutualFoes = 0;
    for (const third of pack.states ?? []) {
      if (!isLivingState(third) || third.i === viewerId || third.i === targetId) continue;
      const r1 = viewer.diplomacy?.[third.i];
      const r2 = target.diplomacy?.[third.i];
      if ((r1 === "Enemy" || r1 === "Rival") && (r2 === "Enemy" || r2 === "Rival")) {
        mutualFoes++;
        if (mutualFoes >= 2) break;
      }
    }
    if (mutualFoes > 0) {
      drivers.push({ key: "common_foe", label: t("Common Rivals"), value: mutualFoes * 10 });
    }

    const manualOverride = viewer.diplomacyMeta?.opinionOverrides?.[targetId] ?? 0;
    if (manualOverride !== 0) {
      drivers.push({ key: "override", label: t("Diplomatic Decree"), value: manualOverride });
    }

    const total = minmax(
      drivers.reduce((acc, d) => acc + d.value, 0),
      -100,
      100
    );
    return { fromId: viewerId, toId: targetId, total, trust, drivers };
  }

  evaluateTreatyProposal(actorId: number, targetId: number, kind: TreatyKind): TreatyProposalEvaluation {
    const def = TREATY_CATALOG[kind];
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];

    if (!isRuledState(actor) || !isRuledState(target) || actorId === targetId) {
      return {
        treatyKind: kind,
        actorId,
        targetId,
        acceptanceScore: -100,
        accepted: false,
        reasons: [],
        slotCost: def.slotCost,
        blockedReason: t("Treaties require two distinct ruled states.")
      };
    }

    if (this.hasActiveTreaty(actorId, targetId, kind)) {
      return {
        treatyKind: kind,
        actorId,
        targetId,
        acceptanceScore: -100,
        accepted: false,
        reasons: [],
        slotCost: def.slotCost,
        blockedReason: t("This treaty is already active between these realms.")
      };
    }

    const rel = actor.diplomacy?.[targetId];
    if (rel === "Enemy" && kind !== "truce" && kind !== "reparations") {
      return {
        treatyKind: kind,
        actorId,
        targetId,
        acceptanceScore: -100,
        accepted: false,
        reasons: [{ label: t("At War"), value: -100 }],
        slotCost: def.slotCost,
        blockedReason: t("Cannot sign pacts while actively at war.")
      };
    }

    const targetView = this.getBilateralOpinion(targetId, actorId);
    const reasons: { label: string; value: number }[] = [];

    const opFactor = Math.round(targetView.total * 0.65);
    reasons.push({ label: t("Target Opinion"), value: opFactor });

    const trustFactor = Math.round((targetView.trust - 50) * 0.35);
    if (trustFactor !== 0) reasons.push({ label: t("Mutual Trust"), value: trustFactor });

    if (def.slotCost > 0) {
      const targetSlots = this.getDiplomaticSlots(targetId);
      if (targetSlots.used + def.slotCost > targetSlots.max) {
        reasons.push({ label: t("Target Diplomatic Capacity Full"), value: -25 });
      }
      const actorSlots = this.getDiplomaticSlots(actorId);
      if (actorSlots.used + def.slotCost > actorSlots.max) {
        reasons.push({ label: t("Actor Over Diplomatic Capacity"), value: -10 });
      }
    }

    this.getGreatPowerRankings();
    const actorGp = this._gpCache?.byState.get(actorId)?.compositeScore ?? 20;
    const targetGp = this._gpCache?.byState.get(targetId)?.compositeScore ?? 20;
    if (kind === "defensive_pact" || kind === "offensive_alliance" || kind === "guarantee") {
      const powerDelta = minmax(Math.round((actorGp - targetGp) * 0.35), -15, 20);
      if (powerDelta !== 0) reasons.push({ label: t("Military & Realm Strength"), value: powerDelta });
    }

    const actorInfamy = Math.round(actor.diplomacyMeta?.infamy ?? 0);
    if (actorInfamy >= 10) {
      reasons.push({ label: t("Actor Infamy"), value: -Math.min(35, Math.round(actorInfamy * 0.6)) });
    }

    if (kind === "defensive_pact") reasons.push({ label: t("Alliance Commitment"), value: -18 });
    else if (kind === "offensive_alliance") reasons.push({ label: t("Offensive Burden"), value: -28 });
    else if (kind === "non_aggression") reasons.push({ label: t("Sovereign Caution"), value: -8 });
    else if (kind === "military_access") reasons.push({ label: t("Foreign Troops on Soil"), value: -12 });
    else if (kind === "guarantee") reasons.push({ label: t("Protective Guarantee"), value: 12 });
    else if (kind === "reparations") reasons.push({ label: t("Tribute Resistance"), value: -45 });
    else if (kind === "truce") {
      const exh = Math.round(target.diplomacyMeta?.warExhaustion ?? 0);
      if (exh > 0) reasons.push({ label: t("War Exhaustion"), value: Math.min(45, Math.round(exh * 0.9)) });
      reasons.push({ label: t("Armistice Terms"), value: -12 });
    }

    const acceptanceScore = reasons.reduce((acc, r) => acc + r.value, 0);
    return {
      treatyKind: kind,
      actorId,
      targetId,
      acceptanceScore,
      accepted: acceptanceScore >= 0,
      reasons,
      slotCost: def.slotCost
    };
  }

  private appendLog(entry: Omit<DiplomacyLogEntry, "id">): void {
    const root = this.ensureRoot();
    const id = `dlog-${root.cycle}-${root.log.length + 1}-${root.nextTreatySeq}`;
    root.log.unshift({ id, ...entry });
    if (root.log.length > MAX_LOG_ENTRIES) root.log.length = MAX_LOG_ENTRIES;
  }

  signTreaty(
    actorId: number,
    targetId: number,
    kind: TreatyKind,
    opts?: { force?: boolean; durationMonths?: number; annualValue?: number; autoRenew?: boolean; note?: string }
  ): { ok: boolean; treaty?: DiplomaticTreaty; reason?: string; evaluation?: TreatyProposalEvaluation } {
    const evaluation = this.evaluateTreatyProposal(actorId, targetId, kind);
    if (evaluation.blockedReason) {
      return { ok: false, reason: evaluation.blockedReason, evaluation };
    }

    const mode = this.getEditMode();
    if (mode === "simulation" && !opts?.force && !evaluation.accepted) {
      return { ok: false, reason: t("Target realm declined treaty proposal."), evaluation };
    }

    const root = this.ensureRoot();
    const def = TREATY_CATALOG[kind];
    const fromStateId = kind === "reparations" ? targetId : actorId;
    const toStateId = kind === "reparations" ? actorId : targetId;
    const duration = opts?.durationMonths ?? def.durationMonths;
    const annualValue =
      kind === "reparations"
        ? (opts?.annualValue ?? Math.max(10, rn((Accounts.ofState(fromStateId)?.product ?? 250) * 0.04, 0)))
        : opts?.annualValue;

    const treaty: DiplomaticTreaty = {
      id: `tr-${root.nextTreatySeq++}`,
      kind,
      fromStateId,
      toStateId,
      signedCycle: root.cycle,
      durationMonths: duration,
      remainingMonths: duration,
      annualValue,
      autoRenew: opts?.autoRenew,
      note: opts?.note
    };
    root.treaties.push(treaty);

    const actor = pack.states[actorId];
    const target = pack.states[targetId];
    actor.diplomacy ??= [];
    target.diplomacy ??= [];
    const aMeta = this.ensureStateMeta(actorId);
    const tMeta = this.ensureStateMeta(targetId);

    if (def.relationSync) {
      actor.diplomacy[targetId] = def.relationSync;
      target.diplomacy[actorId] = getInverseRelation(def.relationSync);
    } else if (kind === "truce" && actor.diplomacy[targetId] === "Enemy") {
      actor.diplomacy[targetId] = "Suspicion";
      target.diplomacy[actorId] = "Suspicion";
    }

    if (kind !== "reparations") {
      aMeta.trust[targetId] = minmax((aMeta.trust[targetId] ?? 50) + 5, 0, 100);
      tMeta.trust[actorId] = minmax((tMeta.trust[actorId] ?? 50) + 5, 0, 100);
    }

    const logKind: DiplomacyEventKind = kind === "truce" ? "peace_signed" : "treaty_signed";
    this.appendLog({
      cycle: root.cycle,
      kind: logKind,
      actorId,
      targetId,
      treatyKind: kind,
      summary: `${actor.name} and ${target.name} signed ${def.label}`
    });

    this.touch(true);
    return { ok: true, treaty, evaluation };
  }

  breakTreaty(treatyId: string, breakerStateId?: number): boolean {
    const root = this.ensureRoot();
    const idx = root.treaties.findIndex(tr => tr.id === treatyId);
    if (idx === -1) return false;
    const [tr] = root.treaties.splice(idx, 1);

    const breakerId = breakerStateId ?? tr.fromStateId;
    const partnerId = breakerId === tr.fromStateId ? tr.toStateId : tr.fromStateId;
    const def = TREATY_CATALOG[tr.kind];
    const severe =
      tr.kind === "offensive_alliance" ||
      tr.kind === "defensive_pact" ||
      tr.kind === "non_aggression" ||
      tr.kind === "guarantee" ||
      tr.kind === "truce";

    const breakerMeta = this.ensureStateMeta(breakerId);
    const partnerMeta = this.ensureStateMeta(partnerId);
    breakerMeta.infamy = minmax(rn(breakerMeta.infamy + (severe ? 10 : 4), 1), 0, 100);
    partnerMeta.trust[breakerId] = minmax((partnerMeta.trust[breakerId] ?? 50) - (severe ? 25 : 12), 0, 100);

    const breakerName = pack.states?.[breakerId]?.name ?? `State ${breakerId}`;
    const partnerName = pack.states?.[partnerId]?.name ?? `State ${partnerId}`;
    this.appendLog({
      cycle: root.cycle,
      kind: "treaty_broken",
      actorId: breakerId,
      targetId: partnerId,
      treatyKind: tr.kind,
      summary: `${breakerName} abrogated ${def.label} with ${partnerName}`
    });

    this.touch(true);
    return true;
  }

  setRelation(actorId: number, targetId: number, newRelation: string): boolean {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!isLivingState(actor) || !isLivingState(target) || actorId === targetId) return false;

    const prev = actor.diplomacy?.[targetId];
    if (prev === newRelation) return false;

    const root = this.ensureRoot();
    actor.diplomacy ??= [];
    target.diplomacy ??= [];
    actor.diplomacy[targetId] = newRelation;
    target.diplomacy[actorId] = getInverseRelation(newRelation);

    const actorMeta = this.ensureStateMeta(actorId);
    const partnerMeta = this.ensureStateMeta(targetId);

    if (newRelation === "Enemy") {
      actorMeta.infamy = minmax(rn(actorMeta.infamy + 12, 1), 0, 100);
      partnerMeta.trust[actorId] = minmax((partnerMeta.trust[actorId] ?? 50) - 30, 0, 100);
      for (const tr of this.getTreatiesBetween(actorId, targetId)) {
        if (tr.kind !== "reparations") this.breakTreaty(tr.id, actorId);
      }
      this.appendLog({
        cycle: root.cycle,
        kind: "war_declared",
        actorId,
        targetId,
        summary: `${actor.name} declared war on ${target.name}`
      });
    } else {
      if (newRelation === "Vassal" || newRelation === "Suzerain") {
        const subjectId = newRelation === "Vassal" ? targetId : actorId;
        this.ensureStateMeta(subjectId).subjectTier ??= "autonomous_vassal";
      }
      this.appendLog({
        cycle: root.cycle,
        kind: "relation_shift",
        actorId,
        targetId,
        summary: `${actor.name} shifted stance with ${target.name} to ${newRelation}`
      });
    }

    this.touch(true);
    return true;
  }

  analyzeState(stateId: number): StateDiplomacySnapshot {
    this.getGreatPowerRankings();
    const gp = this._gpCache?.byState.get(stateId);
    const meta = pack.states?.[stateId]?.diplomacyMeta;
    const slots = this.getDiplomaticSlots(stateId);
    return {
      stateId,
      greatPowerRank: gp?.rank ?? null,
      greatPowerScore: gp?.compositeScore ?? 0,
      isGreatPower: gp?.isGreatPower ?? false,
      infamy: rn(meta?.infamy ?? 0, 1),
      warExhaustion: rn(meta?.warExhaustion ?? 0, 1),
      diplomaticSlotsUsed: slots.used,
      diplomaticSlotsMax: slots.max,
      activeTreaties: this.getActiveTreaties(stateId)
    };
  }

  advanceCycle(
    months: number,
    nextCycle: number,
    rng: () => number
  ): { expiredTreaties: number; reparationsPaid: number } {
    const root = this.ensureRoot();
    root.cycle = nextCycle;

    for (const s of pack.states ?? []) {
      if (!isRuledState(s)) continue;
      const meta = this.ensureStateMeta(s.i);
      if (meta.infamy > 0) meta.infamy = Math.max(0, rn(meta.infamy - 0.25 * months, 2));

      const atWar = s.diplomacy?.some((rel, idx) => idx > 0 && rel === "Enemy" && isLivingState(pack.states?.[idx]));
      if (atWar) {
        meta.warExhaustion = minmax(rn(meta.warExhaustion + 0.4 * months, 2), 0, 100);
      } else if (meta.warExhaustion > 0) {
        meta.warExhaustion = Math.max(0, rn(meta.warExhaustion - 0.8 * months, 2));
      }

      for (const [k, trustVal] of Object.entries(meta.trust)) {
        const id = Number(k);
        if (trustVal < 50) meta.trust[id] = Math.min(50, rn(trustVal + 0.15 * months, 2));
        else if (trustVal > 50) meta.trust[id] = Math.max(50, rn(trustVal - 0.15 * months, 2));
      }
    }

    let expiredTreaties = 0;
    let reparationsPaid = 0;
    const remaining: DiplomaticTreaty[] = [];

    for (const tr of root.treaties) {
      if (!isLivingState(pack.states?.[tr.fromStateId]) || !isLivingState(pack.states?.[tr.toStateId])) continue;

      if (tr.kind === "reparations" && tr.annualValue && tr.annualValue > 0) {
        const payer = pack.states[tr.fromStateId];
        const payee = pack.states[tr.toStateId];
        const due = rn((tr.annualValue * months) / 12, 1);
        const payerTreasury = payer.economy?.treasuryReserve ?? 0;
        const paid = Math.max(0, Math.min(due, payerTreasury));
        if (paid > 0 && payer.economy && payee.economy) {
          payer.economy.treasuryReserve = rn(payerTreasury - paid, 1);
          payee.economy.treasuryReserve = rn((payee.economy.treasuryReserve ?? 0) + paid, 1);
          reparationsPaid = rn(reparationsPaid + paid, 1);
        }
      }

      if (tr.remainingMonths !== null) {
        tr.remainingMonths -= months;
        if (tr.remainingMonths <= 0) {
          if (tr.autoRenew) {
            tr.remainingMonths = tr.durationMonths;
          } else {
            expiredTreaties++;
            const fromName = pack.states[tr.fromStateId].name;
            const toName = pack.states[tr.toStateId].name;
            this.appendLog({
              cycle: nextCycle,
              kind: "treaty_expired",
              actorId: tr.fromStateId,
              targetId: tr.toStateId,
              treatyKind: tr.kind,
              summary: `${TREATY_CATALOG[tr.kind].label} between ${fromName} and ${toName} expired`
            });
            continue;
          }
        }
      }
      remaining.push(tr);
    }
    root.treaties = remaining;

    // Gentle organic AI non-aggression signing for friendly neighbors
    const ruled = (pack.states ?? []).filter(isRuledState);
    if (ruled.length >= 2 && rng() < 0.2) {
      const a = ruled[Math.floor(rng() * ruled.length)];
      const neighborId = a.neighbors?.find(
        nId => isRuledState(pack.states?.[nId]) && a.diplomacy?.[nId] === "Friendly"
      );
      if (neighborId && !this.hasActiveTreaty(a.i, neighborId, "non_aggression")) {
        const evalRes = this.evaluateTreatyProposal(a.i, neighborId, "non_aggression");
        if (evalRes.accepted) this.signTreaty(a.i, neighborId, "non_aggression");
      }
    }

    this.touch(false);
    return { expiredTreaties, reparationsPaid: rn(reparationsPaid, 1) };
  }
}

export const Diplomacy = new DiplomacyModule();
