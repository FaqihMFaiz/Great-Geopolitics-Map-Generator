import {
  CASUS_BELLI_CATALOG,
  CRISIS_CATALOG,
  getInverseRelation,
  POWER_BLOC_CATALOG,
  RELATIONS,
  SUBJECT_TIERS,
  TREATY_CATALOG
} from "@/data/diplomacy";
import { synthesizeRegime } from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import { Cultures } from "@/model/society/cultures-generator";
import type {
  AiPersonalityId,
  BilateralOpinion,
  CasusBelliKind,
  DiplomacyEditMode,
  DiplomacyEventKind,
  DiplomacyLogEntry,
  DiplomaticCrisis,
  DiplomaticCrisisKind,
  DiplomaticTreaty,
  DiplomaticWar,
  GreatPowerEntry,
  LibertyDesireBreakdown,
  OpinionDriver,
  PeaceTerms,
  PowerBloc,
  PowerBlocKind,
  StateDiplomacyMeta,
  StateDiplomacySnapshot,
  SubjectSummary,
  SubjectTier,
  TreatyKind,
  TreatyProposalEvaluation,
  WorldDiplomacyRoot
} from "@/types/diplomacy";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import type { State } from "./states-generator";
import {
  advanceFrontOccupation,
  advanceRegimentsAndClashes,
  restoreRegimentsToBase,
  transferProvinceOwnership
} from "./warfare";

const MAX_LOG_ENTRIES = 120;
const BASE_DIPLO_SLOTS = 4;
const COALITION_INFAMY_THRESHOLD = 45;
const COALITION_DISBAND_INFAMY = 25;

const isLivingState = (s?: State): s is State => Boolean(s?.i && !s.removed);
const isRuledState = (s?: State): s is State => isLivingState(s) && s.form !== "Anarchy";

function sumMilitaryTroops(state: State): number {
  let total = 0;
  for (const reg of state.military ?? []) total += reg.a || 0;
  return total;
}

function normalizeSubjectTier(tier: string | undefined): SubjectTier | undefined {
  if (!tier) return undefined;
  if (tier === "autonomous_vassal" || tier === "crown_vassal") return "vassal";
  if (tier in SUBJECT_TIERS) return tier as SubjectTier;
  return "vassal";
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
        blocs: [],
        wars: [],
        crises: [],
        log: [],
        allowAiWars: true,
        allowBorderChanges: true,
        cycle: 0,
        nextTreatySeq: 1,
        nextBlocSeq: 1,
        nextWarSeq: 1,
        nextCrisisSeq: 1
      };
    }
    neutral.worldDiplomacy ??= {
      editMode: "simulation",
      treaties: [],
      blocs: [],
      wars: [],
      crises: [],
      log: [],
      allowAiWars: true,
      allowBorderChanges: true,
      cycle: 0,
      nextTreatySeq: 1,
      nextBlocSeq: 1,
      nextWarSeq: 1,
      nextCrisisSeq: 1
    };
    const root = neutral.worldDiplomacy;
    root.editMode ||= "simulation";
    root.treaties ??= [];
    root.blocs ??= [];
    root.wars ??= [];
    root.crises ??= [];
    root.log ??= [];
    root.allowAiWars ??= true;
    root.allowBorderChanges ??= true;
    root.cycle ??= 0;
    root.nextTreatySeq ??= 1;
    root.nextBlocSeq ??= 1;
    root.nextWarSeq ??= 1;
    root.nextCrisisSeq ??= 1;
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
    if (state.diplomacyMeta.subjectTier) {
      state.diplomacyMeta.subjectTier = normalizeSubjectTier(state.diplomacyMeta.subjectTier);
    }
    return state.diplomacyMeta;
  }

  backfillDefaults(): void {
    const root = this.ensureRoot();
    for (const s of pack.states ?? []) {
      if (!isLivingState(s)) continue;
      const meta = this.ensureStateMeta(s.i);
      const overlordId = this.getOverlordId(s.i);
      if (overlordId) {
        const overlord = pack.states[overlordId];
        const sameDynasty =
          s.form === "Monarchy" &&
          overlord?.form === "Monarchy" &&
          Boolean(s.politics?.ruler?.dynasty && s.politics.ruler.dynasty === overlord.politics?.ruler?.dynasty);
        meta.subjectTier ??= sameDynasty ? "personal_union" : "vassal";
        meta.tributeRate ??= SUBJECT_TIERS[meta.subjectTier].tributeShare;
        meta.subjectAutonomy ??= SUBJECT_TIERS[meta.subjectTier].autonomyDefault;
      }
    }

    if (root.blocs.length === 0 && root.nextBlocSeq === 1) {
      this.seedInitialBlocs();
    }

    // Backfill active war trackers for pre-existing Enemy pairs
    const activeStates = (pack.states ?? []).filter(isRuledState);
    for (let i = 0; i < activeStates.length; i++) {
      const a = activeStates[i];
      for (let j = i + 1; j < activeStates.length; j++) {
        const b = activeStates[j];
        if (a.diplomacy?.[b.i] !== "Enemy" && b.diplomacy?.[a.i] !== "Enemy") continue;
        if (this.areAtWar(a.i, b.i)) continue;
        root.wars.push({
          id: `war-${root.nextWarSeq++}`,
          name: `${a.name}–${b.name} ${CASUS_BELLI_CATALOG.conquest.suffix}`,
          casusBelli: "conquest",
          attackerLeaderId: a.i,
          defenderLeaderId: b.i,
          attackers: [a.i],
          defenders: [b.i],
          startedCycle: root.cycle,
          warscore: 0,
          occupiedProvinces: {},
          attackerCasualties: 0,
          defenderCasualties: 0,
          battles: 0
        });
      }
    }

    this._mutationSeq++;
  }

  private seedInitialBlocs(): void {
    const root = this.ensureRoot();
    const gps = this.getGreatPowerRankings().filter(g => g.isGreatPower);
    for (const gp of gps) {
      const leader = pack.states?.[gp.stateId];
      if (!isRuledState(leader)) continue;
      if (leader.diplomacyMeta?.blocId) continue;

      const alliesAndSubjects = (pack.states ?? []).filter(other => {
        if (!isRuledState(other) || other.i === leader.i) return false;
        if (other.diplomacyMeta?.blocId) return false;
        const rel = leader.diplomacy?.[other.i];
        return rel === "Ally" || rel === "Vassal";
      });
      if (alliesAndSubjects.length < 2) continue;

      const fam = leader.politics?.constitution ? synthesizeRegime(leader.politics.constitution).family : "monarchy";
      const kind: PowerBlocKind = alliesAndSubjects.some(s => leader.diplomacy?.[s.i] === "Vassal")
        ? "hegemonic_sphere"
        : fam === "republic"
          ? "trade_confederation"
          : "defensive_league";
      const suffix = POWER_BLOC_CATALOG[kind].suffix;
      const blocId = `bloc-${root.nextBlocSeq++}`;
      const memberIds = [leader.i, ...alliesAndSubjects.slice(0, 4).map(s => s.i)];
      const bloc: PowerBloc = {
        id: blocId,
        name: `${leader.name} ${suffix}`,
        kind,
        leaderId: leader.i,
        memberIds,
        createdCycle: root.cycle,
        cohesion: 75,
        color: leader.color
      };
      root.blocs.push(bloc);
      for (const mId of memberIds) {
        this.ensureStateMeta(mId).blocId = blocId;
      }
    }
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
      } else if (tr.kind === "non_aggression" || tr.kind === "royal_marriage") {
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

  // --- 5-Tier Subjects & Liberty Desire ---

  getOverlordId(subjectId: number): number | null {
    const subject = pack.states?.[subjectId];
    if (!isLivingState(subject)) return null;
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === subjectId) continue;
      if (subject.diplomacy?.[other.i] === "Suzerain") return other.i;
    }
    return null;
  }

  getSubjectIds(overlordId: number): number[] {
    const overlord = pack.states?.[overlordId];
    if (!isLivingState(overlord)) return [];
    const ids: number[] = [];
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === overlordId) continue;
      if (overlord.diplomacy?.[other.i] === "Vassal" || other.diplomacy?.[overlordId] === "Suzerain") {
        ids.push(other.i);
      }
    }
    return ids;
  }

  getSubjectTier(subjectId: number): SubjectTier | null {
    if (!this.getOverlordId(subjectId)) return null;
    const raw = pack.states?.[subjectId]?.diplomacyMeta?.subjectTier;
    return normalizeSubjectTier(raw) ?? "vassal";
  }

  getLibertyDesire(subjectId: number): LibertyDesireBreakdown | null {
    const overlordId = this.getOverlordId(subjectId);
    const subject = pack.states?.[subjectId];
    const overlord = overlordId ? pack.states?.[overlordId] : undefined;
    if (!overlordId || !isLivingState(subject) || !isLivingState(overlord)) return null;

    const tier = this.getSubjectTier(subjectId) ?? "vassal";
    const def = SUBJECT_TIERS[tier];
    const drivers: OpinionDriver[] = [{ key: "tier_base", label: def.label, value: def.libertyBase }];

    const subjAcct = typeof Accounts?.ofState === "function" ? Accounts.ofState(subjectId) : undefined;
    const overAcct = typeof Accounts?.ofState === "function" ? Accounts.ofState(overlordId) : undefined;
    const subjPower =
      (subjAcct?.product ?? (subject.rural ?? 0) + (subject.urban ?? 0)) + sumMilitaryTroops(subject) * 20;
    const overPower = Math.max(
      1,
      (overAcct?.product ?? (overlord.rural ?? 0) + (overlord.urban ?? 0)) + sumMilitaryTroops(overlord) * 20
    );
    const powerRatio = subjPower / overPower;
    if (powerRatio >= 0.35) {
      drivers.push({
        key: "relative_power",
        label: t("Relative Strength"),
        value: Math.min(40, Math.round(powerRatio * 45))
      });
    } else if (powerRatio < 0.15) {
      drivers.push({ key: "relative_power", label: t("Overlord Dominance"), value: -8 });
    }

    const tribute = subject.diplomacyMeta?.tributeRate ?? def.tributeShare;
    if (tribute > 0) {
      drivers.push({ key: "tribute", label: t("Tribute Burden"), value: Math.round(tribute * 100) });
    }

    const overInfamy = Math.round(overlord.diplomacyMeta?.infamy ?? 0);
    if (overInfamy > 0) {
      drivers.push({
        key: "overlord_infamy",
        label: t("Overlord Infamy"),
        value: Math.min(25, Math.round(overInfamy * 0.35))
      });
    }

    if (overlord.politics?.activeCrisis || overlord.politics?.successionCrisis?.active) {
      drivers.push({ key: "overlord_crisis", label: t("Overlord Turmoil"), value: 12 });
    }

    if (subject.culture && overlord.culture && typeof Cultures?.getKinship === "function") {
      if (Cultures.getKinship(overlord.culture, subject.culture) === -1) {
        drivers.push({ key: "foreign_culture", label: t("Foreign Rule"), value: 6 });
      }
    }

    const relMap = this.getStateDominantReligions();
    const rSub = relMap.get(subjectId);
    const rOver = relMap.get(overlordId);
    if (rSub && rOver && rSub !== rOver) {
      drivers.push({ key: "religion", label: t("Religious Divide"), value: 6 });
    }

    const supporters = (subject.diplomacyMeta?.independenceSupporters ?? []).filter(id =>
      isLivingState(pack.states?.[id])
    );
    if (supporters.length > 0) {
      drivers.push({
        key: "supporters",
        label: t("Independence Supporters"),
        value: Math.min(35, supporters.length * 15)
      });
    }

    const op = this.getBilateralOpinion(subjectId, overlordId).total;
    const opFactor = minmax(Math.round(-op * 0.25), -20, 25);
    if (opFactor !== 0) {
      drivers.push({ key: "opinion", label: t("Subject Opinion"), value: opFactor });
    }

    const total = minmax(
      drivers.reduce((acc, d) => acc + d.value, 0),
      0,
      100
    );
    return { subjectId, overlordId, tier, total, rebellious: total >= 65, drivers };
  }

  setSubjectRelation(
    overlordId: number,
    subjectId: number,
    tier: SubjectTier,
    opts?: { force?: boolean }
  ): { ok: boolean; reason?: string } {
    const overlord = pack.states?.[overlordId];
    const subject = pack.states?.[subjectId];
    if (!isRuledState(overlord) || !isRuledState(subject) || overlordId === subjectId) {
      return { ok: false, reason: t("Subject relationships require two distinct ruled states.") };
    }
    if (this.getOverlordId(overlordId) === subjectId) {
      return { ok: false, reason: t("Cannot subjugate your own overlord.") };
    }

    const existingOverlord = this.getOverlordId(subjectId);
    const isTierChange = existingOverlord === overlordId;
    const mode = this.getEditMode();

    if (mode === "simulation" && !opts?.force) {
      if (isTierChange) {
        const lib = this.getLibertyDesire(subjectId);
        if (lib?.rebellious) {
          return { ok: false, reason: t("Rebellious subject refuses tier revision (Liberty Desire >= 65%).") };
        }
      } else {
        this.getGreatPowerRankings();
        const overGp = this._gpCache?.byState.get(overlordId)?.compositeScore ?? 20;
        const subjGp = this._gpCache?.byState.get(subjectId)?.compositeScore ?? 20;
        const opinion = this.getBilateralOpinion(subjectId, overlordId).total;
        if (overGp < subjGp * 1.35 || opinion < 10) {
          return { ok: false, reason: t("Target realm rejected vassalization offer.") };
        }
      }
    }

    const root = this.ensureRoot();
    if (existingOverlord && existingOverlord !== overlordId) {
      const oldOverlord = pack.states?.[existingOverlord];
      if (oldOverlord?.diplomacy) oldOverlord.diplomacy[subjectId] = "Neutral";
    }

    overlord.diplomacy ??= [];
    subject.diplomacy ??= [];
    overlord.diplomacy[subjectId] = "Vassal";
    subject.diplomacy[overlordId] = "Suzerain";

    const def = SUBJECT_TIERS[tier];
    const subjMeta = this.ensureStateMeta(subjectId);
    subjMeta.subjectTier = tier;
    subjMeta.tributeRate = def.tributeShare;
    subjMeta.subjectAutonomy = def.autonomyDefault;

    if (def.autoPreferentialTrade && typeof TradeDiplomacy?.setTradePact === "function") {
      try {
        const cur = TradeDiplomacy.getTradePact(overlordId, subjectId);
        if (!cur) TradeDiplomacy.setTradePact(overlordId, subjectId, "preferential");
      } catch {
        // ignore if trade fixture omits fields
      }
    }

    if (tier === "personal_union" && overlord.politics?.ruler?.dynasty && subject.politics?.ruler) {
      subject.politics.ruler.dynasty = overlord.politics.ruler.dynasty;
    }

    if (!isTierChange && mode === "simulation") {
      const overMeta = this.ensureStateMeta(overlordId);
      overMeta.infamy = minmax(rn(overMeta.infamy + 8, 1), 0, 100);
    }

    this.appendLog({
      cycle: root.cycle,
      kind: isTierChange
        ? "subject_tier_changed"
        : tier === "personal_union"
          ? "personal_union_formed"
          : "subject_created",
      actorId: overlordId,
      targetId: subjectId,
      summary: isTierChange
        ? `${overlord.name} restructured ${subject.name} as ${def.label}`
        : `${subject.name} became ${def.label} under ${overlord.name}`
    });

    this.touch(true);
    return { ok: true };
  }

  releaseSubject(overlordId: number, subjectId: number, rebellious = false): boolean {
    const overlord = pack.states?.[overlordId];
    const subject = pack.states?.[subjectId];
    if (!isLivingState(overlord) || !isLivingState(subject)) return false;
    if (this.getOverlordId(subjectId) !== overlordId) return false;

    const root = this.ensureRoot();
    const supporters = (subject.diplomacyMeta?.independenceSupporters ?? []).filter(id =>
      isRuledState(pack.states?.[id])
    );

    overlord.diplomacy ??= [];
    subject.diplomacy ??= [];
    const nextRel = rebellious ? "Neutral" : "Friendly";
    overlord.diplomacy[subjectId] = nextRel;
    subject.diplomacy[overlordId] = nextRel;

    const subjMeta = this.ensureStateMeta(subjectId);
    delete subjMeta.subjectTier;
    delete subjMeta.subjectAutonomy;
    delete subjMeta.tributeRate;
    delete subjMeta.independenceSupporters;

    if (rebellious) {
      this.declareWar(subjectId, overlordId, "independence", { force: true, extraAttackers: supporters });
    } else {
      this.appendLog({
        cycle: root.cycle,
        kind: "subject_released",
        actorId: overlordId,
        targetId: subjectId,
        summary: `${overlord.name} granted sovereignty to ${subject.name}`
      });
    }

    this.touch(true);
    return true;
  }

  toggleSupportIndependence(supporterId: number, subjectId: number): { supporting: boolean; reason?: string } {
    const supporter = pack.states?.[supporterId];
    const subject = pack.states?.[subjectId];
    const overlordId = this.getOverlordId(subjectId);
    if (!isRuledState(supporter) || !isRuledState(subject) || !overlordId) {
      return { supporting: false, reason: t("Target is not an active subject state.") };
    }
    if (supporterId === subjectId || supporterId === overlordId) {
      return { supporting: false, reason: t("Cannot support independence of own realm.") };
    }

    const root = this.ensureRoot();
    const subjMeta = this.ensureStateMeta(subjectId);
    const current = new Set(subjMeta.independenceSupporters ?? []);
    let supporting: boolean;
    if (current.has(supporterId)) {
      current.delete(supporterId);
      supporting = false;
    } else {
      current.add(supporterId);
      supporting = true;
      const overMeta = this.ensureStateMeta(overlordId);
      overMeta.trust[supporterId] = minmax((overMeta.trust[supporterId] ?? 50) - 15, 0, 100);
      this.appendLog({
        cycle: root.cycle,
        kind: "independence_supported",
        actorId: supporterId,
        targetId: subjectId,
        summary: `${supporter.name} pledged to support ${subject.name}'s independence`
      });
    }
    subjMeta.independenceSupporters = Array.from(current);
    this.touch(true);
    return { supporting };
  }

  // --- Royal Marriages & Succession Claims ---

  canClaimSuccession(claimantId: number, targetId: number): { allowed: boolean; reason?: string } {
    const claimant = pack.states?.[claimantId];
    const target = pack.states?.[targetId];
    if (!isRuledState(claimant) || !isRuledState(target) || claimantId === targetId) {
      return { allowed: false, reason: t("Claims require two distinct ruled states.") };
    }
    if (claimant.diplomacyMeta?.claimedSuccessionTargets?.includes(targetId)) {
      return { allowed: false, reason: t("Succession claim already pressed.") };
    }
    if (this.getEditMode() === "sandbox") return { allowed: true };

    if (claimant.form !== "Monarchy" || target.form !== "Monarchy") {
      return { allowed: false, reason: t("Succession claims require two monarchies.") };
    }
    const married = this.hasActiveTreaty(claimantId, targetId, "royal_marriage");
    const sameDynasty = Boolean(
      claimant.politics?.ruler?.dynasty && claimant.politics.ruler.dynasty === target.politics?.ruler?.dynasty
    );
    const vulnerable = Boolean(target.politics?.successionCrisis?.active || target.politics?.ruler?.inRegency);
    if (!married && !sameDynasty && !vulnerable) {
      return {
        allowed: false,
        reason: t("Requires a Royal Marriage, Shared Dynasty, or Succession Crisis on the target throne.")
      };
    }
    return { allowed: true };
  }

  claimSuccession(claimantId: number, targetId: number): { ok: boolean; reason?: string } {
    const check = this.canClaimSuccession(claimantId, targetId);
    if (!check.allowed) return { ok: false, reason: check.reason };

    const root = this.ensureRoot();
    const claimant = pack.states[claimantId];
    const target = pack.states[targetId];
    const claimantMeta = this.ensureStateMeta(claimantId);
    const targetMeta = this.ensureStateMeta(targetId);

    claimantMeta.claimedSuccessionTargets = [...(claimantMeta.claimedSuccessionTargets ?? []), targetId];
    claimantMeta.infamy = minmax(rn(claimantMeta.infamy + 8, 1), 0, 100);
    targetMeta.trust[claimantId] = minmax((targetMeta.trust[claimantId] ?? 50) - 20, 0, 100);

    this.appendLog({
      cycle: root.cycle,
      kind: "claim_pressed",
      actorId: claimantId,
      targetId,
      summary: `${claimant.name} pressed a dynastic claim on the throne of ${target.name}`
    });

    this.touch(true);
    return { ok: true };
  }

  // --- Multilateral Power Blocs & Anti-Hegemonic Coalitions ---

  getPowerBlocs(): PowerBloc[] {
    return [...this.ensureRoot().blocs];
  }

  getStateBloc(stateId: number): PowerBloc | null {
    const blocs = this.ensureRoot().blocs;
    const byMeta = pack.states?.[stateId]?.diplomacyMeta?.blocId;
    if (byMeta) {
      const found = blocs.find(b => b.id === byMeta && b.memberIds.includes(stateId));
      if (found) return found;
    }
    return blocs.find(b => b.memberIds.includes(stateId)) ?? null;
  }

  getCoalitionsTargeting(targetId: number): PowerBloc[] {
    return this.ensureRoot().blocs.filter(b => b.kind === "coalition" && b.targetStateId === targetId);
  }

  createPowerBloc(
    leaderId: number,
    name: string,
    kind: PowerBlocKind,
    initialMemberIds: number[] = [],
    targetStateId?: number
  ): { ok: boolean; bloc?: PowerBloc; reason?: string } {
    const leader = pack.states?.[leaderId];
    if (!isRuledState(leader)) return { ok: false, reason: t("Invalid bloc leader state.") };

    this.getGreatPowerRankings();
    const gp = this._gpCache?.byState.get(leaderId);
    if (this.getEditMode() === "simulation" && kind !== "coalition" && !gp?.isGreatPower) {
      return { ok: false, reason: t("Only Great Powers may found non-coalition Power Blocs.") };
    }

    if (this.getStateBloc(leaderId)) this.leavePowerBloc(leaderId);

    const root = this.ensureRoot();
    const memberSet = new Set<number>([leaderId]);
    for (const mId of initialMemberIds) {
      if (mId !== leaderId && isRuledState(pack.states?.[mId])) {
        if (this.getStateBloc(mId)) this.leavePowerBloc(mId);
        memberSet.add(mId);
      }
    }

    const cleanName = name.trim() || `${leader.name} ${POWER_BLOC_CATALOG[kind].suffix}`;
    const bloc: PowerBloc = {
      id: `bloc-${root.nextBlocSeq++}`,
      name: cleanName,
      kind,
      leaderId,
      memberIds: Array.from(memberSet),
      createdCycle: root.cycle,
      cohesion: 75,
      targetStateId,
      color: leader.color
    };
    root.blocs.push(bloc);
    for (const mId of bloc.memberIds) this.ensureStateMeta(mId).blocId = bloc.id;

    this.appendLog({
      cycle: root.cycle,
      kind: kind === "coalition" ? "coalition_formed" : "bloc_formed",
      actorId: leaderId,
      targetId: targetStateId,
      summary: `${leader.name} founded ${cleanName}`
    });

    this.touch(true);
    return { ok: true, bloc };
  }

  joinPowerBloc(stateId: number, blocId: string): { ok: boolean; reason?: string } {
    const state = pack.states?.[stateId];
    const root = this.ensureRoot();
    const bloc = root.blocs.find(b => b.id === blocId);
    if (!isRuledState(state) || !bloc) return { ok: false, reason: t("Bloc or realm not found.") };
    if (bloc.memberIds.includes(stateId)) return { ok: false, reason: t("Realm is already in this bloc.") };
    if (bloc.kind === "coalition" && bloc.targetStateId === stateId) {
      return { ok: false, reason: t("Cannot join a coalition targeting yourself.") };
    }

    const hostileToMember = bloc.memberIds.some(mId => state.diplomacy?.[mId] === "Enemy");
    if (hostileToMember) return { ok: false, reason: t("Cannot join a bloc while at war with a member.") };

    if (this.getStateBloc(stateId)) this.leavePowerBloc(stateId);
    bloc.memberIds.push(stateId);
    this.ensureStateMeta(stateId).blocId = bloc.id;

    this.appendLog({
      cycle: root.cycle,
      kind: "bloc_joined",
      actorId: stateId,
      targetId: bloc.leaderId,
      summary: `${state.name} joined ${bloc.name}`
    });

    this.touch(true);
    return { ok: true };
  }

  leavePowerBloc(stateId: number): boolean {
    const bloc = this.getStateBloc(stateId);
    if (!bloc) return false;
    const root = this.ensureRoot();
    const stateName = pack.states?.[stateId]?.name ?? `State ${stateId}`;

    bloc.memberIds = bloc.memberIds.filter(id => id !== stateId);
    const meta = pack.states?.[stateId]?.diplomacyMeta;
    if (meta?.blocId === bloc.id) delete meta.blocId;

    if (bloc.memberIds.length === 0 || (bloc.memberIds.length === 1 && bloc.kind === "coalition")) {
      return this.dissolvePowerBloc(bloc.id);
    }

    if (bloc.leaderId === stateId) {
      this.getGreatPowerRankings();
      bloc.memberIds.sort(
        (a, b) =>
          (this._gpCache?.byState.get(b)?.compositeScore ?? 0) - (this._gpCache?.byState.get(a)?.compositeScore ?? 0)
      );
      bloc.leaderId = bloc.memberIds[0];
    }

    this.appendLog({
      cycle: root.cycle,
      kind: "bloc_left",
      actorId: stateId,
      summary: `${stateName} withdrew from ${bloc.name}`
    });

    this.touch(true);
    return true;
  }

  dissolvePowerBloc(blocId: string): boolean {
    const root = this.ensureRoot();
    const idx = root.blocs.findIndex(b => b.id === blocId);
    if (idx === -1) return false;
    const [removed] = root.blocs.splice(idx, 1);
    for (const mId of removed.memberIds) {
      const meta = pack.states?.[mId]?.diplomacyMeta;
      if (meta?.blocId === blocId) delete meta.blocId;
    }
    this.appendLog({
      cycle: root.cycle,
      kind: removed.kind === "coalition" ? "coalition_disbanded" : "bloc_left",
      actorId: removed.leaderId,
      targetId: removed.targetStateId,
      summary: `${removed.name} dissolved`
    });
    this.touch(true);
    return true;
  }

  formOrJoinCoalition(actorId: number, targetId: number): { ok: boolean; bloc?: PowerBloc; reason?: string } {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!isRuledState(actor) || !isRuledState(target) || actorId === targetId) {
      return { ok: false, reason: t("Coalitions require two distinct ruled states.") };
    }
    const targetInfamy = target.diplomacyMeta?.infamy ?? 0;
    if (this.getEditMode() === "simulation" && targetInfamy < COALITION_INFAMY_THRESHOLD) {
      return { ok: false, reason: t("Target infamy is below the Coalition threshold (45).") };
    }
    const existing = this.getCoalitionsTargeting(targetId)[0];
    if (existing) {
      const join = this.joinPowerBloc(actorId, existing.id);
      return join.ok ? { ok: true, bloc: existing } : { ok: false, reason: join.reason };
    }
    return this.createPowerBloc(actorId, `${target.name} Containment Coalition`, "coalition", [], targetId);
  }

  evaluateCoalitions(): { formed: number; disbanded: number } {
    const root = this.ensureRoot();
    let formed = 0;
    let disbanded = 0;

    for (const bloc of [...root.blocs]) {
      if (bloc.kind !== "coalition") continue;
      const target = bloc.targetStateId ? pack.states?.[bloc.targetStateId] : undefined;
      if (!isRuledState(target) || (target.diplomacyMeta?.infamy ?? 0) < COALITION_DISBAND_INFAMY) {
        if (this.dissolvePowerBloc(bloc.id)) disbanded++;
      }
    }

    const active = (pack.states ?? []).filter(isRuledState);
    for (const target of active) {
      const infamy = target.diplomacyMeta?.infamy ?? 0;
      if (infamy < COALITION_INFAMY_THRESHOLD) continue;

      const existing = this.getCoalitionsTargeting(target.i)[0];
      const candidates = active.filter(other => {
        if (other.i === target.i) return false;
        if (existing?.memberIds.includes(other.i)) return false;
        if (other.diplomacy?.[target.i] === "Ally" || this.getOverlordId(other.i) === target.i) return false;
        if (this.getStateBloc(other.i)?.kind && this.getStateBloc(other.i)?.kind !== "coalition") return false;
        return this.getBilateralOpinion(other.i, target.i).total < 0 || other.neighbors?.includes(target.i);
      });

      if (existing) {
        for (const c of candidates) {
          this.joinPowerBloc(c.i, existing.id);
        }
      } else if (candidates.length >= 2) {
        const res = this.createPowerBloc(
          candidates[0].i,
          `${target.name} Containment Coalition`,
          "coalition",
          candidates.slice(1).map(c => c.i),
          target.i
        );
        if (res.ok) formed++;
      }
    }

    return { formed, disbanded };
  }

  // --- Bilateral Opinion ---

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
      else if (tr.kind === "royal_marriage") val = 18;
      else if (tr.kind === "non_aggression") val = 8;
      else if (tr.kind === "military_access") val = 5;
      else if (tr.kind === "truce") val = 4;
      else if (tr.kind === "reparations") val = tr.fromStateId === viewerId ? -12 : 4;
      if (val !== 0) drivers.push({ key: `treaty_${tr.kind}`, label: TREATY_CATALOG[tr.kind].shortLabel, value: val });
    }

    const viewerBloc = this.getStateBloc(viewerId);
    const targetBloc = this.getStateBloc(targetId);
    if (viewerBloc && targetBloc && viewerBloc.id === targetBloc.id) {
      drivers.push({ key: "power_bloc", label: t("Same Power Bloc"), value: 12 });
    }
    if (viewerBloc?.kind === "coalition" && viewerBloc.targetStateId === targetId) {
      drivers.push({ key: "coalition_target", label: t("Coalition Target"), value: -30 });
    }

    if (target.diplomacyMeta?.claimedSuccessionTargets?.includes(viewerId)) {
      drivers.push({ key: "throne_claim", label: t("Claims Our Throne"), value: -20 });
    }

    const viewerSubjects = this.getSubjectIds(viewerId);
    const meddling = viewerSubjects.some(sId =>
      pack.states?.[sId]?.diplomacyMeta?.independenceSupporters?.includes(targetId)
    );
    if (meddling) {
      drivers.push({ key: "support_indep", label: t("Supports Subject Independence"), value: -25 });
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
    else if (kind === "royal_marriage") {
      if (actor.form !== "Monarchy" || target.form !== "Monarchy") {
        reasons.push({ label: t("Non-Monarchy Regime"), value: -80 });
      }
      reasons.push({ label: t("Dynastic Ties"), value: -10 });
    } else if (kind === "reparations") reasons.push({ label: t("Tribute Resistance"), value: -45 });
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
      const trustBoost = kind === "royal_marriage" ? 10 : 5;
      aMeta.trust[targetId] = minmax((aMeta.trust[targetId] ?? 50) + trustBoost, 0, 100);
      tMeta.trust[actorId] = minmax((tMeta.trust[actorId] ?? 50) + trustBoost, 0, 100);
    }

    const logKind: DiplomacyEventKind =
      kind === "truce" ? "peace_signed" : kind === "royal_marriage" ? "royal_marriage" : "treaty_signed";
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
      tr.kind === "royal_marriage" ||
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
        this.ensureStateMeta(subjectId).subjectTier ??= "vassal";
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

  // --- Hybrid War Engine, Peace Negotiation & Diplomatic Crises ---

  getActiveWars(stateId?: number): DiplomaticWar[] {
    const wars = this.ensureRoot().wars;
    if (stateId === undefined) return [...wars];
    return wars.filter(w => w.attackers.includes(stateId) || w.defenders.includes(stateId));
  }

  getActiveCrises(stateId?: number): DiplomaticCrisis[] {
    const crises = this.ensureRoot().crises;
    if (stateId === undefined) return [...crises];
    return crises.filter(
      c =>
        c.aggressorId === stateId ||
        c.defenderId === stateId ||
        c.aggressorBackers.includes(stateId) ||
        c.defenderBackers.includes(stateId)
    );
  }

  areAtWar(stateA: number, stateB: number): boolean {
    if (!stateA || !stateB || stateA === stateB) return false;
    return this.ensureRoot().wars.some(
      w =>
        (w.attackers.includes(stateA) && w.defenders.includes(stateB)) ||
        (w.attackers.includes(stateB) && w.defenders.includes(stateA))
    );
  }

  declareWar(
    attackerId: number,
    defenderId: number,
    casusBelli: CasusBelliKind = "conquest",
    opts?: { force?: boolean; targetProvinceId?: number; extraAttackers?: number[]; extraDefenders?: number[] }
  ): { ok: boolean; war?: DiplomaticWar; reason?: string } {
    const attacker = pack.states?.[attackerId];
    const defender = pack.states?.[defenderId];
    if (!isRuledState(attacker) || !isRuledState(defender) || attackerId === defenderId) {
      return { ok: false, reason: t("War requires two distinct ruled states.") };
    }
    if (this.areAtWar(attackerId, defenderId)) {
      return { ok: false, reason: t("These realms are already at war.") };
    }

    const mode = this.getEditMode();
    if (mode === "simulation" && !opts?.force && this.hasActiveTreaty(attackerId, defenderId, "truce")) {
      return { ok: false, reason: t("Cannot declare war while an active formal truce holds.") };
    }

    const root = this.ensureRoot();
    const defSet = new Set<number>([
      defenderId,
      ...(opts?.extraDefenders ?? []).filter(id => isRuledState(pack.states?.[id]))
    ]);
    const atkSet = new Set<number>([
      attackerId,
      ...(opts?.extraAttackers ?? []).filter(id => isRuledState(pack.states?.[id]))
    ]);

    // Defensive allies, guarantors, overlord, auto-join subjects & bloc members
    const defOverlord = this.getOverlordId(defenderId);
    if (defOverlord && isRuledState(pack.states?.[defOverlord]) && defOverlord !== attackerId) defSet.add(defOverlord);

    for (const other of pack.states ?? []) {
      if (!isRuledState(other) || other.i === attackerId || other.i === defenderId) continue;
      if (other.diplomacy?.[defenderId] === "Ally") defSet.add(other.i);
      if (this.hasActiveTreaty(other.i, defenderId, "guarantee")) defSet.add(other.i);
      if (this.getOverlordId(other.i) === defenderId) {
        const tier = this.getSubjectTier(other.i) ?? "vassal";
        if (SUBJECT_TIERS[tier].autoJoinWar) defSet.add(other.i);
      }
    }

    const defBloc = this.getStateBloc(defenderId);
    if (defBloc && defBloc.kind !== "coalition") {
      for (const mId of defBloc.memberIds) {
        if (mId !== attackerId && isRuledState(pack.states?.[mId])) defSet.add(mId);
      }
    }
    for (const coalition of this.getCoalitionsTargeting(attackerId)) {
      for (const mId of coalition.memberIds) {
        if (mId !== attackerId && isRuledState(pack.states?.[mId])) defSet.add(mId);
      }
    }

    // Offensive allies & auto-join subjects join attacker unless already defending
    for (const other of pack.states ?? []) {
      if (!isRuledState(other) || defSet.has(other.i) || other.i === attackerId || other.i === defenderId) continue;
      if (this.hasActiveTreaty(attackerId, other.i, "offensive_alliance")) atkSet.add(other.i);
      if (this.getOverlordId(other.i) === attackerId) {
        const tier = this.getSubjectTier(other.i) ?? "vassal";
        if (SUBJECT_TIERS[tier].autoJoinWar) atkSet.add(other.i);
      }
    }
    for (const id of defSet) atkSet.delete(id);

    const attackers = Array.from(atkSet);
    const defenders = Array.from(defSet);

    // Clear active pacts between opposing belligerents and mark Enemy stances
    root.treaties = root.treaties.filter(tr => {
      if (tr.kind === "reparations") return true;
      const cross =
        (attackers.includes(tr.fromStateId) && defenders.includes(tr.toStateId)) ||
        (attackers.includes(tr.toStateId) && defenders.includes(tr.fromStateId));
      return !cross;
    });

    for (const aId of attackers) {
      const a = pack.states[aId];
      a.diplomacy ??= [];
      for (const dId of defenders) {
        const d = pack.states[dId];
        d.diplomacy ??= [];
        a.diplomacy[dId] = "Enemy";
        d.diplomacy[aId] = "Enemy";
      }
    }

    const cbDef = CASUS_BELLI_CATALOG[casusBelli];
    if (mode === "simulation" && !opts?.force) {
      const atkMeta = this.ensureStateMeta(attackerId);
      atkMeta.infamy = minmax(rn(atkMeta.infamy + cbDef.infamyCost, 1), 0, 100);
    }

    const war: DiplomaticWar = {
      id: `war-${root.nextWarSeq++}`,
      name: `${attacker.name}–${defender.name} ${cbDef.suffix}`,
      casusBelli,
      attackerLeaderId: attackerId,
      defenderLeaderId: defenderId,
      attackers,
      defenders,
      startedCycle: root.cycle,
      warscore: 0,
      occupiedProvinces: {},
      attackerCasualties: 0,
      defenderCasualties: 0,
      battles: 0,
      targetProvinceId: opts?.targetProvinceId
    };
    root.wars.push(war);

    this.appendLog({
      cycle: root.cycle,
      kind: "war_declared",
      actorId: attackerId,
      targetId: defenderId,
      summary: `${war.name} erupted (${attackers.length} vs ${defenders.length})`
    });

    this.touch(true);
    return { ok: true, war };
  }

  signPeaceTreaty(warId: string, terms: PeaceTerms = {}): { ok: boolean; cededProvinces: number; reason?: string } {
    const root = this.ensureRoot();
    const idx = root.wars.findIndex(w => w.id === warId);
    if (idx === -1) return { ok: false, cededProvinces: 0, reason: t("Active war not found.") };

    const [war] = root.wars.splice(idx, 1);
    const victorSide = terms.whitePeace
      ? "white_peace"
      : (terms.victorSide ?? (war.warscore >= 0 ? "attackers" : "defenders"));

    let cededProvinces = 0;
    const victorLeaderId = victorSide === "attackers" ? war.attackerLeaderId : war.defenderLeaderId;
    const loserLeaderId = victorSide === "attackers" ? war.defenderLeaderId : war.attackerLeaderId;
    const victor = pack.states?.[victorLeaderId];
    const loser = pack.states?.[loserLeaderId];

    if (victorSide !== "white_peace" && isRuledState(victor) && isRuledState(loser)) {
      if (terms.reparations && !this.hasActiveTreaty(victorLeaderId, loserLeaderId, "reparations")) {
        this.signTreaty(victorLeaderId, loserLeaderId, "reparations", { force: true, durationMonths: 60 });
      }
      if (terms.forcedTradePact && typeof TradeDiplomacy?.setTradePact === "function") {
        try {
          TradeDiplomacy.setTradePact(victorLeaderId, loserLeaderId, "preferential");
        } catch {
          // ignore on minimal test fixtures
        }
      }
      if (terms.forcedVassalization) {
        this.setSubjectRelation(victorLeaderId, loserLeaderId, "vassal", { force: true });
      }
      if (terms.forcedRegimeChange && victor.politics?.constitution && loser.politics?.constitution) {
        loser.politics.constitution = { ...victor.politics.constitution };
        loser.form = victor.form;
      }
      if (terms.humiliate) {
        const loserMeta = this.ensureStateMeta(loserLeaderId);
        loserMeta.trust[victorLeaderId] = minmax((loserMeta.trust[victorLeaderId] ?? 50) - 20, 0, 100);
      }

      if (terms.cedeProvinceIds?.length && (this.isAllowBorderChanges() || this.getEditMode() === "sandbox")) {
        for (const provId of terms.cedeProvinceIds) {
          if (transferProvinceOwnership(provId, loserLeaderId, victorLeaderId)) {
            cededProvinces++;
            const vMeta = this.ensureStateMeta(victorLeaderId);
            vMeta.infamy = minmax(rn(vMeta.infamy + 6, 1), 0, 100);
            const provName = pack.provinces?.[provId]?.name ?? `Province ${provId}`;
            this.appendLog({
              cycle: root.cycle,
              kind: "province_ceded",
              actorId: victorLeaderId,
              targetId: loserLeaderId,
              summary: `${loser.name} ceded ${provName} to ${victor.name}`
            });
          }
        }
      }

      for (const subId of terms.liberateSubjectIds ?? []) {
        this.releaseSubject(loserLeaderId, subId, false);
      }
    }

    // Cool down Enemy relations where no other shared war keeps them hostile
    for (const aId of war.attackers) {
      const a = pack.states?.[aId];
      if (!isLivingState(a)) continue;
      for (const dId of war.defenders) {
        const d = pack.states?.[dId];
        if (!isLivingState(d)) continue;
        if (!this.areAtWar(aId, dId)) {
          if (a.diplomacy?.[dId] === "Enemy") a.diplomacy[dId] = "Suspicion";
          if (d.diplomacy?.[aId] === "Enemy") d.diplomacy[aId] = "Suspicion";
        }
      }
    }

    if (
      isRuledState(pack.states?.[war.attackerLeaderId]) &&
      isRuledState(pack.states?.[war.defenderLeaderId]) &&
      !this.hasActiveTreaty(war.attackerLeaderId, war.defenderLeaderId, "truce")
    ) {
      this.signTreaty(war.attackerLeaderId, war.defenderLeaderId, "truce", { force: true, durationMonths: 36 });
    }

    restoreRegimentsToBase([...war.attackers, ...war.defenders], root.wars);

    this.appendLog({
      cycle: root.cycle,
      kind: "peace_signed",
      actorId: victorLeaderId,
      targetId: loserLeaderId,
      summary:
        victorSide === "white_peace"
          ? `${war.name} ended in White Peace`
          : `${victor?.name ?? "Victor"} prevailed in ${war.name}`
    });

    this.touch(true);
    return { ok: true, cededProvinces };
  }

  startCrisis(
    aggressorId: number,
    defenderId: number,
    kind: DiplomaticCrisisKind = "border_flashpoint",
    targetProvinceId?: number
  ): { ok: boolean; crisis?: DiplomaticCrisis; reason?: string } {
    const aggressor = pack.states?.[aggressorId];
    const defender = pack.states?.[defenderId];
    if (!isRuledState(aggressor) || !isRuledState(defender) || aggressorId === defenderId) {
      return { ok: false, reason: t("Diplomatic crises require two distinct ruled states.") };
    }
    const root = this.ensureRoot();
    const dup = root.crises.some(
      c =>
        (c.aggressorId === aggressorId && c.defenderId === defenderId) ||
        (c.aggressorId === defenderId && c.defenderId === aggressorId)
    );
    if (dup) return { ok: false, reason: t("A crisis is already active between these realms.") };

    const crisisDef = CRISIS_CATALOG[kind];
    const crisis: DiplomaticCrisis = {
      id: `crisis-${root.nextCrisisSeq++}`,
      name: `${aggressor.name}–${defender.name} ${crisisDef.label}`,
      kind,
      aggressorId,
      defenderId,
      targetProvinceId,
      tension: 35,
      startedCycle: root.cycle,
      aggressorBackers: [aggressorId],
      defenderBackers: [defenderId],
      abstained: []
    };
    root.crises.push(crisis);

    this.appendLog({
      cycle: root.cycle,
      kind: "crisis_started",
      actorId: aggressorId,
      targetId: defenderId,
      summary: `${crisis.name} convened Great Power mediation`
    });

    this.touch(true);
    return { ok: true, crisis };
  }

  takeCrisisSide(stateId: number, crisisId: string, side: "aggressor" | "defender" | "abstain"): boolean {
    const root = this.ensureRoot();
    const crisis = root.crises.find(c => c.id === crisisId);
    if (!crisis || !isRuledState(pack.states?.[stateId])) return false;

    crisis.aggressorBackers = crisis.aggressorBackers.filter(id => id !== stateId);
    crisis.defenderBackers = crisis.defenderBackers.filter(id => id !== stateId);
    crisis.abstained = crisis.abstained.filter(id => id !== stateId);

    if (side === "aggressor") crisis.aggressorBackers.push(stateId);
    else if (side === "defender") crisis.defenderBackers.push(stateId);
    else crisis.abstained.push(stateId);

    this.touch(true);
    return true;
  }

  resolveCrisis(
    crisisId: string,
    outcome: "yield_demand" | "back_down" | "escalate_war"
  ): { ok: boolean; war?: DiplomaticWar; reason?: string } {
    const root = this.ensureRoot();
    const idx = root.crises.findIndex(c => c.id === crisisId);
    if (idx === -1) return { ok: false, reason: t("Crisis not found.") };

    const [crisis] = root.crises.splice(idx, 1);
    const aggressor = pack.states?.[crisis.aggressorId];
    const defender = pack.states?.[crisis.defenderId];

    if (outcome === "escalate_war" && isRuledState(aggressor) && isRuledState(defender)) {
      const cb: CasusBelliKind =
        crisis.kind === "succession_crisis"
          ? "succession"
          : crisis.kind === "coalition_ultimatum"
            ? "coalition"
            : crisis.kind === "separatist_crisis"
              ? "reclamation"
              : "conquest";
      const warRes = this.declareWar(crisis.aggressorId, crisis.defenderId, cb, {
        force: true,
        targetProvinceId: crisis.targetProvinceId,
        extraAttackers: crisis.aggressorBackers,
        extraDefenders: crisis.defenderBackers
      });
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.aggressorId,
        targetId: crisis.defenderId,
        summary: `${crisis.name} collapsed into open war`
      });
      this.touch(true);
      return { ok: true, war: warRes.war };
    }

    if (outcome === "yield_demand" && isRuledState(aggressor) && isRuledState(defender)) {
      if (crisis.kind === "succession_crisis") {
        this.setSubjectRelation(crisis.aggressorId, crisis.defenderId, "personal_union", { force: true });
      } else if (crisis.kind === "separatist_crisis" && crisis.targetProvinceId && defender.politics) {
        defender.politics.autonomousProvinces = Array.from(
          new Set([...(defender.politics.autonomousProvinces ?? []), crisis.targetProvinceId])
        );
      } else if (crisis.targetProvinceId && (this.isAllowBorderChanges() || this.getEditMode() === "sandbox")) {
        transferProvinceOwnership(crisis.targetProvinceId, crisis.defenderId, crisis.aggressorId);
      } else {
        this.signTreaty(crisis.aggressorId, crisis.defenderId, "reparations", { force: true, durationMonths: 36 });
      }
      this.signTreaty(crisis.aggressorId, crisis.defenderId, "truce", { force: true, durationMonths: 36 });
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.defenderId,
        targetId: crisis.aggressorId,
        summary: `${defender.name} yielded to Congress demands in ${crisis.name}`
      });
    } else if (isRuledState(aggressor) && isRuledState(defender)) {
      this.signTreaty(crisis.aggressorId, crisis.defenderId, "truce", { force: true, durationMonths: 36 });
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.aggressorId,
        targetId: crisis.defenderId,
        summary: `${aggressor.name} backed down in ${crisis.name}`
      });
    }

    this.touch(true);
    return { ok: true };
  }

  remapAfterStateRegenerate(lockedStateIds: number[]): void {
    const root = this.ensureRoot();
    const mapId = (id: number | undefined): number => {
      if (!id) return 0;
      const idx = lockedStateIds.indexOf(id);
      return idx >= 0 ? idx + 1 : 0;
    };

    root.treaties = root.treaties.flatMap(tr => {
      const fromStateId = mapId(tr.fromStateId);
      const toStateId = mapId(tr.toStateId);
      return fromStateId > 0 && toStateId > 0 ? [{ ...tr, fromStateId, toStateId }] : [];
    });

    const keptBlocs: PowerBloc[] = [];
    for (const bloc of root.blocs) {
      const members = bloc.memberIds.map(mapId).filter(id => id > 0);
      const leaderId = mapId(bloc.leaderId) || members[0];
      const targetStateId = bloc.targetStateId ? mapId(bloc.targetStateId) : undefined;
      if (!leaderId || members.length < 2) continue;
      keptBlocs.push({
        ...bloc,
        leaderId,
        memberIds: Array.from(new Set(members)),
        targetStateId: targetStateId && targetStateId > 0 ? targetStateId : undefined
      });
    }
    root.blocs = keptBlocs;
    const validBlocIds = new Set(keptBlocs.map(b => b.id));

    root.wars = root.wars.flatMap(w => {
      const attackers = w.attackers.map(mapId).filter(id => id > 0);
      const defenders = w.defenders.map(mapId).filter(id => id > 0);
      const attackerLeaderId = mapId(w.attackerLeaderId) || attackers[0];
      const defenderLeaderId = mapId(w.defenderLeaderId) || defenders[0];
      if (!attackerLeaderId || !defenderLeaderId || !attackers.length || !defenders.length) return [];
      return [{ ...w, attackerLeaderId, defenderLeaderId, attackers, defenders, occupiedProvinces: {} }];
    });

    root.crises = root.crises.flatMap(c => {
      const aggressorId = mapId(c.aggressorId);
      const defenderId = mapId(c.defenderId);
      if (!aggressorId || !defenderId) return [];
      return [
        {
          ...c,
          aggressorId,
          defenderId,
          aggressorBackers: c.aggressorBackers.map(mapId).filter(id => id > 0),
          defenderBackers: c.defenderBackers.map(mapId).filter(id => id > 0),
          abstained: c.abstained.map(mapId).filter(id => id > 0)
        }
      ];
    });

    for (const s of pack.states ?? []) {
      if (!isLivingState(s) || !s.diplomacyMeta) continue;
      const meta = s.diplomacyMeta;
      const nextTrust: Record<number, number> = {};
      for (const [k, v] of Object.entries(meta.trust ?? {})) {
        const mapped = mapId(+k);
        if (mapped > 0) nextTrust[mapped] = v;
      }
      meta.trust = nextTrust;
      if (meta.blocId && !validBlocIds.has(meta.blocId)) delete meta.blocId;
      if (meta.independenceSupporters) {
        meta.independenceSupporters = meta.independenceSupporters.map(mapId).filter(id => id > 0);
      }
      if (meta.claimedSuccessionTargets) {
        meta.claimedSuccessionTargets = meta.claimedSuccessionTargets.map(mapId).filter(id => id > 0);
      }
    }
    this._mutationSeq++;
  }

  analyzeState(stateId: number): StateDiplomacySnapshot {
    this.getGreatPowerRankings();
    const gp = this._gpCache?.byState.get(stateId);
    const meta = pack.states?.[stateId]?.diplomacyMeta;
    const slots = this.getDiplomaticSlots(stateId);
    const overlordId = this.getOverlordId(stateId);
    const subjectTier = overlordId ? this.getSubjectTier(stateId) : null;
    const libertyDesire = overlordId ? this.getLibertyDesire(stateId) : null;

    const subjects: SubjectSummary[] = this.getSubjectIds(stateId)
      .map(sId => {
        const s = pack.states[sId];
        const tier = this.getSubjectTier(sId) ?? "vassal";
        const lib = this.getLibertyDesire(sId);
        return {
          stateId: sId,
          name: s.fullName || s.name,
          tier,
          tributeShare: s.diplomacyMeta?.tributeRate ?? SUBJECT_TIERS[tier].tributeShare,
          libertyDesire: lib?.total ?? 0,
          rebellious: lib?.rebellious ?? false,
          supporters: (s.diplomacyMeta?.independenceSupporters ?? []).filter(id => isLivingState(pack.states?.[id]))
        };
      })
      .sort((a, b) => b.libertyDesire - a.libertyDesire || a.stateId - b.stateId);

    const claimedTargets = (meta?.claimedSuccessionTargets ?? []).filter(id => isLivingState(pack.states?.[id]));
    const claimantsOnMe = (pack.states ?? [])
      .filter(
        other =>
          isLivingState(other) &&
          other.i !== stateId &&
          other.diplomacyMeta?.claimedSuccessionTargets?.includes(stateId)
      )
      .map(other => other.i);

    return {
      stateId,
      greatPowerRank: gp?.rank ?? null,
      greatPowerScore: gp?.compositeScore ?? 0,
      isGreatPower: gp?.isGreatPower ?? false,
      infamy: rn(meta?.infamy ?? 0, 1),
      warExhaustion: rn(meta?.warExhaustion ?? 0, 1),
      diplomaticSlotsUsed: slots.used,
      diplomaticSlotsMax: slots.max,
      activeTreaties: this.getActiveTreaties(stateId),
      overlordId,
      subjectTier,
      libertyDesire,
      subjects,
      bloc: this.getStateBloc(stateId),
      coalitionsAgainstMe: this.getCoalitionsTargeting(stateId),
      claimedTargets,
      claimantsOnMe,
      activeWars: this.getActiveWars(stateId),
      activeCrises: this.getActiveCrises(stateId)
    };
  }

  advanceCycle(
    months: number,
    nextCycle: number,
    rng: () => number
  ): { expiredTreaties: number; reparationsPaid: number; tributesPaid: number; coalitionsFormed: number } {
    const root = this.ensureRoot();
    root.cycle = nextCycle;

    for (const s of pack.states ?? []) {
      if (!isRuledState(s)) continue;
      const meta = this.ensureStateMeta(s.i);
      if (meta.infamy > 0) meta.infamy = Math.max(0, rn(meta.infamy - 0.25 * months, 2));

      const atWar =
        this.getActiveWars(s.i).length > 0 ||
        Boolean(s.diplomacy?.some((rel, idx) => idx > 0 && rel === "Enemy" && isLivingState(pack.states?.[idx])));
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

    // Step active wars: regiment clashes, front occupation & AI peace settlements
    for (const war of [...root.wars]) {
      war.attackers = war.attackers.filter(id => isRuledState(pack.states?.[id]));
      war.defenders = war.defenders.filter(id => isRuledState(pack.states?.[id]));
      if (!war.attackers.length || !war.defenders.length) {
        this.signPeaceTreaty(war.id, { whitePeace: true });
        continue;
      }

      const { momentum } = advanceRegimentsAndClashes(war, months, rng);
      const { newlyOccupied } = advanceFrontOccupation(war, momentum, months, rng);
      for (const occ of newlyOccupied) {
        const provName = pack.provinces?.[occ.provinceId]?.name ?? `Province ${occ.provinceId}`;
        const occName = pack.states?.[occ.occupierId]?.name ?? `State ${occ.occupierId}`;
        this.appendLog({
          cycle: nextCycle,
          kind: "province_occupied",
          actorId: occ.occupierId,
          summary: `${occName} occupied ${provName} in ${war.name}`
        });
      }

      const atkExh = pack.states[war.attackerLeaderId]?.diplomacyMeta?.warExhaustion ?? 0;
      const defExh = pack.states[war.defenderLeaderId]?.diplomacyMeta?.warExhaustion ?? 0;
      const durationCycles = nextCycle - war.startedCycle;
      if (Math.abs(war.warscore) >= 65) {
        const victorSide = war.warscore >= 0 ? "attackers" : "defenders";
        const victorLeader = victorSide === "attackers" ? war.attackerLeaderId : war.defenderLeaderId;
        const cessions = Object.entries(war.occupiedProvinces)
          .filter(([, occupier]) => occupier === victorLeader)
          .map(([pStr]) => Number(pStr))
          .slice(0, 1);
        this.signPeaceTreaty(war.id, {
          victorSide,
          reparations: true,
          forcedTradePact: war.casusBelli === "trade_war",
          forcedVassalization: war.casusBelli === "succession",
          cedeProvinceIds: cessions
        });
      } else if (durationCycles >= 6 && atkExh >= 55 && defExh >= 55) {
        this.signPeaceTreaty(war.id, { whitePeace: true });
      }
    }

    // Step active Great Power crises: escalate tension & auto-resolve at 100
    const gps = this.getGreatPowerRankings()
      .filter(g => g.isGreatPower)
      .map(g => g.stateId);
    for (const crisis of [...root.crises]) {
      crisis.tension = minmax(Math.round(crisis.tension + 10 * Math.max(1, months / 3)), 0, 100);
      for (const gpId of gps) {
        if (
          crisis.aggressorBackers.includes(gpId) ||
          crisis.defenderBackers.includes(gpId) ||
          crisis.abstained.includes(gpId)
        ) {
          continue;
        }
        const opAtk = this.getBilateralOpinion(gpId, crisis.aggressorId).total;
        const opDef = this.getBilateralOpinion(gpId, crisis.defenderId).total;
        if (opDef >= opAtk + 15) crisis.defenderBackers.push(gpId);
        else if (opAtk >= opDef + 15) crisis.aggressorBackers.push(gpId);
      }
      if (crisis.tension >= 100) {
        if (this.isAllowAiWars() || crisis.aggressorBackers.length >= crisis.defenderBackers.length) {
          this.resolveCrisis(crisis.id, this.isAllowAiWars() ? "escalate_war" : "yield_demand");
        } else {
          this.resolveCrisis(crisis.id, "back_down");
        }
      }
    }

    // Subject tributes transfer from subject treasuryReserve to overlord
    let tributesPaid = 0;
    for (const s of pack.states ?? []) {
      if (!isRuledState(s)) continue;
      const overlordId = this.getOverlordId(s.i);
      if (!overlordId) continue;
      const overlord = pack.states?.[overlordId];
      if (!isRuledState(overlord)) continue;

      const tier = this.getSubjectTier(s.i) ?? "vassal";
      const rate = s.diplomacyMeta?.tributeRate ?? SUBJECT_TIERS[tier].tributeShare;
      if (rate <= 0) continue;

      const acct = typeof Accounts?.ofState === "function" ? Accounts.ofState(s.i) : undefined;
      const gdp = acct?.product ?? Math.max(50, (s.rural ?? 0) * 1.2 + (s.urban ?? 0) * 3);
      const due = rn(gdp * 0.2 * rate * (months / 12), 1);
      const subjReserve = s.economy?.treasuryReserve ?? 0;
      const paid = Math.max(0, Math.min(due, subjReserve));
      if (paid > 0 && s.economy && overlord.economy) {
        s.economy.treasuryReserve = rn(subjReserve - paid, 1);
        overlord.economy.treasuryReserve = rn((overlord.economy.treasuryReserve ?? 0) + paid, 1);
        tributesPaid = rn(tributesPaid + paid, 1);
      }
    }

    // Enforce succession claims when target enters a succession crisis
    for (const claimant of pack.states ?? []) {
      if (!isRuledState(claimant) || !claimant.diplomacyMeta?.claimedSuccessionTargets?.length) continue;
      for (const targetId of [...claimant.diplomacyMeta.claimedSuccessionTargets]) {
        const target = pack.states?.[targetId];
        if (!isRuledState(target) || !target.politics?.successionCrisis?.active) continue;
        if (this.getOverlordId(targetId) || claimant.diplomacy?.[targetId] === "Enemy") continue;
        this.setSubjectRelation(claimant.i, targetId, "personal_union", { force: true });
        claimant.diplomacyMeta.claimedSuccessionTargets = claimant.diplomacyMeta.claimedSuccessionTargets.filter(
          id => id !== targetId
        );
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

    // Power Bloc cohesion update & coalition check
    for (const bloc of root.blocs) {
      bloc.memberIds = bloc.memberIds.filter(id => isRuledState(pack.states?.[id]));
      if (bloc.memberIds.length >= 2) {
        const leader = bloc.leaderId;
        const avgOp =
          bloc.memberIds
            .filter(id => id !== leader)
            .reduce((acc, id) => acc + this.getBilateralOpinion(id, leader).total, 0) /
          Math.max(1, bloc.memberIds.length - 1);
        bloc.cohesion = minmax(Math.round(60 + avgOp * 0.4), 10, 100);
      }
    }
    const { formed: coalitionsFormed } = this.evaluateCoalitions();

    // Gentle organic AI pacts & gated AI wars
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

    if (
      this.isAllowAiWars() &&
      ruled.length >= 4 &&
      root.wars.length < Math.max(1, Math.floor(ruled.length / 8)) &&
      rng() < 0.08
    ) {
      const a = ruled[Math.floor(rng() * ruled.length)];
      const targetId = a.neighbors?.find(nId => {
        if (!isRuledState(pack.states?.[nId])) return false;
        const rel = a.diplomacy?.[nId];
        return (rel === "Rival" || rel === "Enemy") && !this.areAtWar(a.i, nId);
      });
      if (targetId) {
        this.declareWar(a.i, targetId, "conquest");
      }
    }

    this.touch(false);
    return {
      expiredTreaties,
      reparationsPaid: rn(reparationsPaid, 1),
      tributesPaid: rn(tributesPaid, 1),
      coalitionsFormed
    };
  }
}

export const Diplomacy = new DiplomacyModule();
