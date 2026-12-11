import {
  CASUS_BELLI_CATALOG,
  CRISIS_CATALOG,
  getInverseRelation,
  POWER_BLOC_CATALOG,
  RELATIONS,
  SUBJECT_TIERS,
  TREATY_CATALOG
} from "@/data/diplomacy";
import { citizenshipToCulturalPolicy, getLawOption, LAW_CATEGORIES } from "@/data/laws";
import { synthesizeRegime } from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import {
  computeLawModifiers,
  getLawIdeologicalOpinion,
  isAbolitionistLawCode,
  isOppressiveLawCode
} from "@/model/political/law-modifiers";
import { Cultures } from "@/model/society/cultures-generator";
import {
  canDeclareHolyWar,
  getInterfaithOpinion,
  getOfficialReligionId,
  getReligionById,
  isSecularState,
  refreshAllHolySiteOwnership
} from "@/model/society/religion-modifiers";
import type {
  AiPersonalityId,
  BilateralOpinion,
  CasusBelliKind,
  ConquestTransfer,
  CrisisHistoryEntry,
  CrisisHistoryOutcome,
  DiplomacyEditMode,
  DiplomacyEventKind,
  DiplomacyLogEntry,
  DiplomacyWorldHistoryEntry,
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
  WarHistoryEntry,
  WorldDiplomacyRoot
} from "@/types/diplomacy";
import type { LawCategoryId, StateLawCode } from "@/types/laws";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import type { State } from "./states-generator";
import {
  advanceFrontOccupation,
  advanceRegimentsAndClashes,
  buildWarTickContext,
  restoreRegimentsToBase,
  syncWarContextTransfer,
  transferProvinceOwnership,
  type WarTickContext
} from "./warfare";

const MAX_LOG_ENTRIES = 250;
const MAX_HISTORY_ENTRIES = 200;
const BASE_DIPLO_SLOTS = 4;
const COALITION_INFAMY_THRESHOLD = 45;
const COALITION_DISBAND_INFAMY = 25;
const MAX_COALITION_MEMBERS = 8;
const COALITION_STRENGTH_CAP_MULT = 2.0;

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
      return 14;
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

function deriveInitialSubjectTier(subject: State, overlord: State): SubjectTier {
  const formName = subject.formName || "";
  if (formName === "Marches" || formName === "March") return "march";
  if (formName === "Protectorate") return "protectorate";
  const sameDynasty =
    subject.form === "Monarchy" &&
    overlord.form === "Monarchy" &&
    Boolean(subject.politics?.ruler?.dynasty && subject.politics.ruler.dynasty === overlord.politics?.ruler?.dynasty);
  return sameDynasty ? "personal_union" : "vassal";
}

type DiplomacyTickCache = {
  overlordBySubject: Map<number, number>;
  subjectsByOverlord: Map<number, number[]>;
  treatiesByState: Map<number, DiplomaticTreaty[]>;
  treatiesByPair: Map<string, DiplomaticTreaty[]>;
  blocByState: Map<number, PowerBloc>;
  coalitionsByTarget: Map<number, PowerBloc[]>;
  warsByState: Map<number, DiplomaticWar[]>;
  regimeFamilyByState: Map<number, string>;
  foesByState: Map<number, Set<number>>;
  opinionByPair: Map<number, BilateralOpinion>;
  dominantReligions: Map<number, number>;
};

class DiplomacyModule {
  private _mutationSeq = 0;
  private _tickDepth = 0;
  private _tickCache: DiplomacyTickCache | null = null;
  private _gpCache: {
    packRef: unknown;
    rev: number;
    mut: number;
    entries: GreatPowerEntry[];
    byState: Map<number, GreatPowerEntry>;
  } | null = null;
  private _relCache: { packRef: unknown; rev: number; mut: number; byState: Map<number, number> } | null = null;

  touch(markPack = true): void {
    this._mutationSeq++;
    this._tickCache = null;
    if (markPack && typeof Pack?.markChanged === "function") Pack.markChanged();
  }

  private pairKey(a: number, b: number): string {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
  }

  private getTickCache(): DiplomacyTickCache | null {
    if (this._tickDepth <= 0) return null;
    if (!this._tickCache) this._tickCache = this.buildTickCache();
    return this._tickCache;
  }

  private buildTickCache(): DiplomacyTickCache {
    const root = this.ensureRoot();
    const overlordBySubject = new Map<number, number>();
    const subjectsByOverlord = new Map<number, number[]>();
    const regimeFamilyByState = new Map<number, string>();
    const foesByState = new Map<number, Set<number>>();

    const livingIds = new Set<number>();
    for (const s of pack.states ?? []) {
      if (!isLivingState(s)) continue;
      livingIds.add(s.i);
      if (s.politics?.constitution) {
        regimeFamilyByState.set(s.i, synthesizeRegime(s.politics.constitution).family);
      }
    }

    for (const s of pack.states ?? []) {
      if (!isLivingState(s) || !s.diplomacy?.length) continue;
      const foes = new Set<number>();
      for (let j = 1; j < s.diplomacy.length; j++) {
        if (j === s.i || !livingIds.has(j)) continue;
        const rel = s.diplomacy[j];
        if (rel === "Enemy" || rel === "Rival") foes.add(j);
        else if (rel === "Vassal" && !overlordBySubject.has(s.i)) {
          overlordBySubject.set(s.i, j);
          let subs = subjectsByOverlord.get(j);
          if (!subs) {
            subs = [];
            subjectsByOverlord.set(j, subs);
          }
          subs.push(s.i);
        }
      }
      if (foes.size) foesByState.set(s.i, foes);
    }

    // Defensive fallback for single-sided Suzerain rows lacking a mirror Vassal entry
    for (const s of pack.states ?? []) {
      if (!isLivingState(s) || !s.diplomacy?.length) continue;
      for (let j = 1; j < s.diplomacy.length; j++) {
        if (j === s.i || !livingIds.has(j)) continue;
        if (s.diplomacy[j] === "Suzerain" && !overlordBySubject.has(j)) {
          overlordBySubject.set(j, s.i);
          let subs = subjectsByOverlord.get(s.i);
          if (!subs) {
            subs = [];
            subjectsByOverlord.set(s.i, subs);
          }
          subs.push(j);
        }
      }
    }

    const treatiesByState = new Map<number, DiplomaticTreaty[]>();
    const treatiesByPair = new Map<string, DiplomaticTreaty[]>();
    for (const tr of root.treaties) {
      let fromList = treatiesByState.get(tr.fromStateId);
      if (!fromList) {
        fromList = [];
        treatiesByState.set(tr.fromStateId, fromList);
      }
      fromList.push(tr);
      let toList = treatiesByState.get(tr.toStateId);
      if (!toList) {
        toList = [];
        treatiesByState.set(tr.toStateId, toList);
      }
      toList.push(tr);

      const pk = this.pairKey(tr.fromStateId, tr.toStateId);
      let pList = treatiesByPair.get(pk);
      if (!pList) {
        pList = [];
        treatiesByPair.set(pk, pList);
      }
      pList.push(tr);
    }

    const blocByState = new Map<number, PowerBloc>();
    const coalitionsByTarget = new Map<number, PowerBloc[]>();
    for (const bloc of root.blocs) {
      for (const mId of bloc.memberIds) {
        if (!blocByState.has(mId)) blocByState.set(mId, bloc);
      }
      if (bloc.kind === "coalition" && bloc.targetStateId) {
        let cList = coalitionsByTarget.get(bloc.targetStateId);
        if (!cList) {
          cList = [];
          coalitionsByTarget.set(bloc.targetStateId, cList);
        }
        cList.push(bloc);
      }
    }

    const warsByState = new Map<number, DiplomaticWar[]>();
    for (const w of root.wars) {
      for (const sId of w.attackers) {
        let list = warsByState.get(sId);
        if (!list) {
          list = [];
          warsByState.set(sId, list);
        }
        list.push(w);
      }
      for (const sId of w.defenders) {
        let list = warsByState.get(sId);
        if (!list) {
          list = [];
          warsByState.set(sId, list);
        }
        list.push(w);
      }
    }

    return {
      overlordBySubject,
      subjectsByOverlord,
      treatiesByState,
      treatiesByPair,
      blocByState,
      coalitionsByTarget,
      warsByState,
      regimeFamilyByState,
      foesByState,
      opinionByPair: new Map(),
      dominantReligions: this.getStateDominantReligions()
    };
  }

  withBatchCache<T>(fn: () => T): T {
    this._tickDepth++;
    try {
      return fn();
    } finally {
      this._tickDepth = Math.max(0, this._tickDepth - 1);
      if (this._tickDepth === 0) this._tickCache = null;
    }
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
        worldHistory: [],
        warHistory: [],
        crisisHistory: [],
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
      worldHistory: [],
      warHistory: [],
      crisisHistory: [],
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
    root.worldHistory ??= [];
    root.warHistory ??= [];
    root.crisisHistory ??= [];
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

  getWorldHistory(): DiplomacyWorldHistoryEntry[] {
    return this.ensureRoot().worldHistory ?? [];
  }

  getWarHistory(stateId?: number): WarHistoryEntry[] {
    const list = this.ensureRoot().warHistory ?? [];
    if (!stateId) return list;
    return list.filter(
      w =>
        w.attackers.includes(stateId) ||
        w.defenders.includes(stateId) ||
        w.conquests.some(c => c.fromStateId === stateId || c.toStateId === stateId)
    );
  }

  getCrisisHistory(stateId?: number): CrisisHistoryEntry[] {
    const list = this.ensureRoot().crisisHistory ?? [];
    if (!stateId) return list;
    return list.filter(
      c =>
        c.aggressorId === stateId ||
        c.defenderId === stateId ||
        c.aggressorBackers.includes(stateId) ||
        c.defenderBackers.includes(stateId) ||
        c.abstained.includes(stateId)
    );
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

  clearSubjectMeta(subjectId: number): void {
    const meta = pack.states?.[subjectId]?.diplomacyMeta;
    if (!meta) return;
    delete meta.subjectTier;
    delete meta.subjectAutonomy;
    delete meta.tributeRate;
    delete meta.independenceSupporters;
    delete meta.integration;
  }

  private addMemberToBlocDirect(bloc: PowerBloc, stateId: number): void {
    if (bloc.memberIds.includes(stateId)) return;
    const prevBloc = this.getStateBloc(stateId);
    if (prevBloc && prevBloc.id !== bloc.id) {
      prevBloc.memberIds = prevBloc.memberIds.filter(id => id !== stateId);
      if (prevBloc.leaderId === stateId || prevBloc.memberIds.length === 0) {
        this.dissolvePowerBloc(prevBloc.id);
      }
    }
    bloc.memberIds.push(stateId);
    this.ensureStateMeta(stateId).blocId = bloc.id;
  }

  private syncSubjectBlocMembership(overlordId: number, subjectId: number, tier: SubjectTier): void {
    const overlord = pack.states?.[overlordId];
    if (!isRuledState(overlord) || !isRuledState(pack.states?.[subjectId])) return;
    const overlordBloc = this.getStateBloc(overlordId);
    const subjBloc = this.getStateBloc(subjectId);

    if (tier !== "tributary" && overlordBloc && overlordBloc.kind !== "coalition") {
      if (subjBloc?.id !== overlordBloc.id && overlord.diplomacy?.[subjectId] !== "Enemy") {
        this.addMemberToBlocDirect(overlordBloc, subjectId);
      }
    } else if (subjBloc && subjBloc.leaderId !== overlordId && subjBloc.kind !== "coalition") {
      if ((this.getLibertyDesire(subjectId)?.total ?? 0) < 65) {
        this.leavePowerBloc(subjectId);
      }
    }
  }

  backfillDefaults(): void {
    const root = this.ensureRoot();
    for (const s of pack.states ?? []) {
      if (!isLivingState(s)) continue;
      const meta = this.ensureStateMeta(s.i);
      const overlordId = this.getOverlordId(s.i);
      if (overlordId) {
        const overlord = pack.states[overlordId];
        s.diplomacy ??= [];
        overlord.diplomacy ??= [];
        s.diplomacy[overlordId] = "Vassal";
        overlord.diplomacy[s.i] = "Suzerain";
        meta.subjectTier ??= deriveInitialSubjectTier(s, overlord);
        meta.tributeRate ??= SUBJECT_TIERS[meta.subjectTier].tributeShare;
        meta.subjectAutonomy ??= SUBJECT_TIERS[meta.subjectTier].autonomyDefault;
        if (
          SUBJECT_TIERS[meta.subjectTier].autoPreferentialTrade &&
          typeof TradeDiplomacy?.setTradePact === "function"
        ) {
          try {
            if (!TradeDiplomacy.getTradePact(overlordId, s.i)) {
              TradeDiplomacy.setTradePact(overlordId, s.i, "preferential");
            }
          } catch {
            // ignore when trade fixtures omit fields
          }
        }
      } else {
        this.clearSubjectMeta(s.i);
      }
    }

    const activeStates = (pack.states ?? []).filter(isRuledState);

    // Sync initial map-generated Ally pairs into formal alliance treaties within slot caps
    if (root.treaties.length === 0 && root.nextTreatySeq === 1) {
      for (let i = 0; i < activeStates.length; i++) {
        const a = activeStates[i];
        for (let j = i + 1; j < activeStates.length; j++) {
          const b = activeStates[j];
          if (a.diplomacy?.[b.i] !== "Ally" && b.diplomacy?.[a.i] !== "Ally") continue;
          if (this.getOverlordId(a.i) === b.i || this.getOverlordId(b.i) === a.i) continue;
          const aSlots = this.getDiplomaticSlots(a.i);
          const bSlots = this.getDiplomaticSlots(b.i);
          if (aSlots.used + 1 <= aSlots.max && bSlots.used + 1 <= bSlots.max) {
            const shareFoe = activeStates.some(other => {
              if (other.i === a.i || other.i === b.i) return false;
              const ra = a.diplomacy?.[other.i];
              const rb = b.diplomacy?.[other.i];
              return (ra === "Enemy" || ra === "Rival") && (rb === "Enemy" || rb === "Rival");
            });
            const aIsSub = Boolean(this.getOverlordId(a.i));
            const bIsSub = Boolean(this.getOverlordId(b.i));
            const kind: TreatyKind = shareFoe && !aIsSub && !bIsSub ? "offensive_alliance" : "defensive_pact";
            root.treaties.push({
              id: `tr-${root.nextTreatySeq++}`,
              kind,
              fromStateId: a.i,
              toStateId: b.i,
              signedCycle: root.cycle,
              durationMonths: 120,
              remainingMonths: 120
            });
            a.diplomacy ??= [];
            b.diplomacy ??= [];
            a.diplomacy[b.i] = "Ally";
            b.diplomacy[a.i] = "Ally";
          } else {
            a.diplomacy ??= [];
            b.diplomacy ??= [];
            a.diplomacy[b.i] = "Friendly";
            b.diplomacy[a.i] = "Friendly";
          }
        }
      }
      this._mutationSeq++;
    }

    if (root.blocs.length === 0 && root.nextBlocSeq === 1) {
      this.seedInitialBlocs();
    }

    // Backfill active war trackers by grouping connected Enemy components into shared multi-side wars
    const enemyAdj = new Map<number, Set<number>>();
    const addEnemyEdge = (u: number, v: number) => {
      let su = enemyAdj.get(u);
      if (!su) {
        su = new Set();
        enemyAdj.set(u, su);
      }
      su.add(v);
    };
    for (let i = 0; i < activeStates.length; i++) {
      const a = activeStates[i];
      for (let j = i + 1; j < activeStates.length; j++) {
        const b = activeStates[j];
        if (a.diplomacy?.[b.i] !== "Enemy" && b.diplomacy?.[a.i] !== "Enemy") continue;
        if (this.areAtWar(a.i, b.i)) continue;
        addEnemyEdge(a.i, b.i);
        addEnemyEdge(b.i, a.i);
      }
    }

    while (enemyAdj.size > 0) {
      let start: number | undefined;
      for (const [id, nbrs] of enemyAdj) {
        if (nbrs.size > 0) {
          start = id;
          break;
        }
        enemyAdj.delete(id);
      }
      if (start === undefined) break;

      const color = new Map<number, 0 | 1>([[start, 0]]);
      const queue = [start];
      for (let q = 0; q < queue.length; q++) {
        const u = queue[q];
        const uc = color.get(u)!;
        const nextC = (1 - uc) as 0 | 1;
        for (const v of enemyAdj.get(u) ?? []) {
          if (!color.has(v)) {
            color.set(v, nextC);
            queue.push(v);
          }
        }
      }

      const side0: number[] = [];
      const side1: number[] = [];
      for (const [id, c] of color) {
        if (c === 0) side0.push(id);
        else side1.push(id);
      }
      if (!side0.length || !side1.length) {
        enemyAdj.delete(start);
        continue;
      }

      const side0Set = new Set(side0);
      const side1Set = new Set(side1);
      let matchedCampaign: { name?: string; attacker: number; defender: number } | undefined;
      for (const id of color.keys()) {
        const camp = pack.states?.[id]?.campaigns?.find(
          c =>
            (side0Set.has(c.attacker) && side1Set.has(c.defender)) ||
            (side1Set.has(c.attacker) && side0Set.has(c.defender))
        );
        if (camp) {
          matchedCampaign = camp;
          break;
        }
      }

      const flipSides = matchedCampaign ? side1Set.has(matchedCampaign.attacker) : false;
      const attackers = flipSides ? side1 : side0;
      const defenders = flipSides ? side0 : side1;
      const strongest = (ids: number[]) =>
        ids.reduce(
          (best, id) => (this.estimateStateWarStrength(id) > this.estimateStateWarStrength(best) ? id : best),
          ids[0]
        );
      const attackerLeaderId = matchedCampaign?.attacker ?? strongest(attackers);
      const defenderLeaderId = matchedCampaign?.defender ?? strongest(defenders);
      const atkLeader = pack.states[attackerLeaderId];
      const defLeader = pack.states[defenderLeaderId];

      root.wars.push({
        id: `war-${root.nextWarSeq++}`,
        name:
          matchedCampaign?.name ||
          `${atkLeader?.name ?? `State #${attackerLeaderId}`}–${defLeader?.name ?? `State #${defenderLeaderId}`} ${CASUS_BELLI_CATALOG.conquest.suffix}`,
        casusBelli: "conquest",
        attackerLeaderId,
        defenderLeaderId,
        attackers,
        defenders,
        startedCycle: root.cycle,
        warscore: 0,
        occupiedProvinces: {},
        attackerCasualties: 0,
        defenderCasualties: 0,
        attackerPersonnelCasualties: 0,
        defenderPersonnelCasualties: 0,
        attackerUnitCasualties: {},
        defenderUnitCasualties: {},
        battles: 0
      });

      for (const u of color.keys()) {
        const uColor = color.get(u)!;
        const nbrs = enemyAdj.get(u);
        if (!nbrs) continue;
        for (const v of [...nbrs]) {
          if (color.get(v) !== undefined && color.get(v) !== uColor) {
            nbrs.delete(v);
            enemyAdj.get(v)?.delete(u);
          }
        }
        if (nbrs.size === 0) enemyAdj.delete(u);
      }
    }

    this._mutationSeq++;
  }

  private getDiplomaticProximity(stateA: number, stateB: number): "neighbor" | "regional" | "distant" {
    const a = pack.states?.[stateA];
    const b = pack.states?.[stateB];
    if (!a || !b) return "distant";
    if (a.neighbors?.includes(stateB) || b.neighbors?.includes(stateA)) return "neighbor";
    if (a.neighbors?.some(n => b.neighbors?.includes(n))) return "regional";
    const graph = options?.map?.graph;
    if (a.pole && b.pole && graph?.width && graph?.height) {
      const diag = Math.hypot(graph.width, graph.height);
      const dist = Math.hypot(a.pole[0] - b.pole[0], a.pole[1] - b.pole[1]);
      const ratio = a.type === "Naval" && b.type === "Naval" ? 0.4 : 0.3;
      if (dist < diag * ratio) return "regional";
    }
    return "distant";
  }

  private estimateStateWarStrength(stateId: number): number {
    const s = pack.states?.[stateId];
    if (!isLivingState(s)) return 0;
    const base = Math.max(1, sumMilitaryTroops(s) || Math.round(((s.rural ?? 0) + (s.urban ?? 0)) * 0.02));
    const fiscalMult = s.economy?.fiscalCrisis ? 0.75 : 1;
    const exhMult = Math.max(0.45, 1 - (s.diplomacyMeta?.warExhaustion ?? 0) / 220);
    return base * fiscalMult * exhMult;
  }

  private seedInitialBlocs(): void {
    const root = this.ensureRoot();
    const gps = this.getGreatPowerRankings().filter(g => g.isGreatPower);
    for (const gp of gps) {
      const leader = pack.states?.[gp.stateId];
      if (!isRuledState(leader)) continue;
      if (leader.diplomacyMeta?.blocId) continue;

      const loyalSubjectIds = this.getSubjectIds(leader.i).filter(subId => {
        const sub = pack.states?.[subId];
        if (!isRuledState(sub) || sub.diplomacyMeta?.blocId) return false;
        const tier = this.getSubjectTier(subId) ?? "vassal";
        return tier !== "tributary";
      });

      const allyIds = (pack.states ?? [])
        .filter(other => {
          if (!isRuledState(other) || other.i === leader.i) return false;
          if (other.diplomacyMeta?.blocId || this.getOverlordId(other.i)) return false;
          return leader.diplomacy?.[other.i] === "Ally";
        })
        .slice(0, 4)
        .map(s => s.i);

      if (loyalSubjectIds.length === 0 && allyIds.length < 2) continue;

      const fam = leader.politics?.constitution ? synthesizeRegime(leader.politics.constitution).family : "monarchy";
      const kind: PowerBlocKind =
        loyalSubjectIds.length > 0
          ? "hegemonic_sphere"
          : fam === "republic"
            ? "trade_confederation"
            : "defensive_league";
      const suffix = POWER_BLOC_CATALOG[kind].suffix;
      const blocId = `bloc-${root.nextBlocSeq++}`;
      const memberIds = Array.from(new Set([leader.i, ...loyalSubjectIds, ...allyIds]));
      if (memberIds.length < 2) continue;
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
    const packRef = typeof pack !== "undefined" ? pack : null;
    if (
      this._relCache &&
      this._relCache.packRef === packRef &&
      this._relCache.rev === rev &&
      this._relCache.mut === this._mutationSeq
    ) {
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

    this._relCache = { packRef, rev, mut: this._mutationSeq, byState };
    return byState;
  }

  private getPairProjectionScore(state: State, treatiesByState: DiplomaticTreaty[]): number {
    let score = 0;
    let rivalScore = 0;
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === state.i) continue;
      const rel = state.diplomacy?.[other.i];
      if (rel === "Ally") score += 12;
      else if (rel === "Suzerain") score += 14;
      else if (rel === "Friendly") score += 4;
      else if (rel === "Rival") rivalScore = Math.min(15, rivalScore + 5);
    }
    score += rivalScore;
    for (const tr of treatiesByState) {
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
    const packRef = typeof pack !== "undefined" ? pack : null;
    if (
      this._gpCache &&
      this._gpCache.packRef === packRef &&
      this._gpCache.rev === rev &&
      this._gpCache.mut === this._mutationSeq
    ) {
      return this._gpCache.entries;
    }

    const active = (pack.states ?? []).filter(isRuledState);
    if (!active.length) {
      const empty = {
        packRef,
        rev,
        mut: this._mutationSeq,
        entries: [] as GreatPowerEntry[],
        byState: new Map<number, GreatPowerEntry>()
      };
      this._gpCache = empty;
      return empty.entries;
    }

    const treaties = this.ensureRoot().treaties;
    const treatiesByState = new Map<number, DiplomaticTreaty[]>();
    for (const tr of treaties) {
      let aList = treatiesByState.get(tr.fromStateId);
      if (!aList) {
        aList = [];
        treatiesByState.set(tr.fromStateId, aList);
      }
      aList.push(tr);
      let bList = treatiesByState.get(tr.toStateId);
      if (!bList) {
        bList = [];
        treatiesByState.set(tr.toStateId, bList);
      }
      bList.push(tr);
    }

    const raw = active.map(s => {
      const acct = typeof Accounts?.ofState === "function" ? Accounts.ofState(s.i) : undefined;
      const gdp = acct?.product ?? Math.max(100, (s.rural ?? 0) * 1.2 + (s.urban ?? 0) * 3.5 + (s.cells ?? 0) * 8);
      const army = sumMilitaryTroops(s);
      const pop = (s.rural ?? 0) + (s.urban ?? 0) || (s.cells ?? 0) * 50;
      const leg = estimateLegitimacyScore(s);
      const proj = this.getPairProjectionScore(s, treatiesByState.get(s.i) ?? []);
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

    this._gpCache = { packRef, rev, mut: this._mutationSeq, entries: scored, byState };
    return scored;
  }

  getActiveTreaties(stateId?: number): DiplomaticTreaty[] {
    if (stateId !== undefined) {
      const tc = this.getTickCache();
      if (tc) return tc.treatiesByState.get(stateId) ?? [];
    }
    const treaties = this.ensureRoot().treaties;
    if (stateId === undefined) return [...treaties];
    return treaties.filter(tEntry => tEntry.fromStateId === stateId || tEntry.toStateId === stateId);
  }

  getTreatiesBetween(stateA: number, stateB: number): DiplomaticTreaty[] {
    if (!stateA || !stateB || stateA === stateB) return [];
    const tc = this.getTickCache();
    if (tc) return tc.treatiesByPair.get(this.pairKey(stateA, stateB)) ?? [];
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
    const subjectBonus = Math.min(2, Math.floor(this.getSubjectIds(stateId).length / 2));
    const max = Math.max(2, BASE_DIPLO_SLOTS + (gp?.isGreatPower ? 2 : 0) + bonus + subjectBonus);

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
    const tc = this.getTickCache();
    if (tc) return tc.overlordBySubject.get(subjectId) ?? null;
    const subject = pack.states?.[subjectId];
    if (!isLivingState(subject)) return null;
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === subjectId) continue;
      if (subject.diplomacy?.[other.i] === "Vassal" || other.diplomacy?.[subjectId] === "Suzerain") return other.i;
    }
    return null;
  }

  getSubjectIds(overlordId: number): number[] {
    const tc = this.getTickCache();
    if (tc) return tc.subjectsByOverlord.get(overlordId) ?? [];
    const overlord = pack.states?.[overlordId];
    if (!isLivingState(overlord)) return [];
    const ids: number[] = [];
    for (const other of pack.states ?? []) {
      if (!isLivingState(other) || other.i === overlordId) continue;
      if (overlord.diplomacy?.[other.i] === "Suzerain" || other.diplomacy?.[overlordId] === "Vassal") {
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
        const overCit = overlord.politics?.laws?.citizenship;
        if (overCit === "multicultural_charter") {
          drivers.push({ key: "overlord_citizenship", label: t("Overlord Multiculturalism"), value: -8 });
        } else if (overCit === "civic_equality") {
          drivers.push({ key: "overlord_citizenship", label: t("Overlord Civic Equality"), value: -4 });
        } else if (overCit === "core_exclusivity") {
          drivers.push({ key: "overlord_citizenship", label: t("Overlord Exclusivity"), value: 10 });
        }
      }
    }

    const lawIdeo = getLawIdeologicalOpinion(subjectId, overlordId);
    if (lawIdeo <= -8) {
      drivers.push({ key: "ideological_clash", label: t("Statutory Clash"), value: 6 });
    } else if (lawIdeo >= 8) {
      drivers.push({ key: "ideological_harmony", label: t("Harmonized Laws"), value: -4 });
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

    if (subject.diplomacyMeta?.integration?.overlordId === overlordId) {
      drivers.push({
        key: "active_integration",
        label: t("Active Integration"),
        value: 15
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
      if (subject.diplomacy) subject.diplomacy[existingOverlord] = "Neutral";
    }

    overlord.diplomacy ??= [];
    subject.diplomacy ??= [];
    overlord.diplomacy[subjectId] = "Suzerain";
    subject.diplomacy[overlordId] = "Vassal";

    const def = SUBJECT_TIERS[tier];
    const subjMeta = this.ensureStateMeta(subjectId);
    subjMeta.subjectTier = tier;
    subjMeta.tributeRate = def.tributeShare;
    subjMeta.subjectAutonomy = def.autonomyDefault;
    this.syncSubjectBlocMembership(overlordId, subjectId, tier);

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

    this.clearSubjectMeta(subjectId);

    if (rebellious) {
      const subjBloc = this.getStateBloc(subjectId);
      if (subjBloc && subjBloc.leaderId === overlordId) {
        this.leavePowerBloc(subjectId);
      }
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

  arrangeDynasticMarriage(
    actorId: number,
    targetId: number,
    opts?: { force?: boolean }
  ): { ok: boolean; reason?: string } {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!isRuledState(actor) || !isRuledState(target) || actorId === targetId) {
      return { ok: false, reason: t("Select another sovereign realm.") };
    }
    if (this.hasActiveTreaty(actorId, targetId, "royal_marriage")) {
      return { ok: false, reason: t("A Royal Marriage already binds these houses.") };
    }
    const modeForced = opts?.force ?? this.getEditMode() === "sandbox";
    if (!modeForced && (actor.form !== "Monarchy" || target.form !== "Monarchy")) {
      return { ok: false, reason: t("Dynastic marriages require two monarchies.") };
    }

    const res = this.signTreaty(actorId, targetId, "royal_marriage", { force: modeForced });
    if (!res.ok) return { ok: false, reason: res.reason };

    const aMeta = this.ensureStateMeta(actorId);
    const tMeta = this.ensureStateMeta(targetId);
    aMeta.trust[targetId] = minmax((aMeta.trust[targetId] ?? 50) + 5, 0, 100);
    tMeta.trust[actorId] = minmax((tMeta.trust[actorId] ?? 50) + 5, 0, 100);

    // If target throne is in regency or lacks an heir, marriage binds heir house lineage
    if (
      actor.politics?.ruler?.dynasty &&
      target.politics &&
      (target.politics.ruler?.inRegency || !target.politics.heir) &&
      target.politics.heir
    ) {
      target.politics.heir.dynasty = actor.politics.ruler.dynasty;
    }

    const rootPol = pack.states?.[0]?.politics;
    if (rootPol) {
      rootPol.politicalLog ??= [];
      rootPol.politicalLog.unshift({
        cycle: this.ensureRoot().cycle,
        stateId: actorId,
        kind: "royal_marriage",
        headline: t("{{actor}} sealed a dynastic marriage with {{target}}", {
          actor: actor.name,
          target: target.name
        }),
        detail: t("Enables dynastic succession claims and strengthens trust.")
      });
      if (rootPol.politicalLog.length > 40) rootPol.politicalLog.length = 40;
    }

    return { ok: true };
  }

  // --- Multilateral Power Blocs & Anti-Hegemonic Coalitions ---

  getPowerBlocs(): PowerBloc[] {
    return [...this.ensureRoot().blocs];
  }

  getStateBloc(stateId: number): PowerBloc | null {
    const tc = this.getTickCache();
    if (tc) return tc.blocByState.get(stateId) ?? null;
    const blocs = this.ensureRoot().blocs;
    const byMeta = pack.states?.[stateId]?.diplomacyMeta?.blocId;
    if (byMeta) {
      const found = blocs.find(b => b.id === byMeta && b.memberIds.includes(stateId));
      if (found) return found;
    }
    return blocs.find(b => b.memberIds.includes(stateId)) ?? null;
  }

  getCoalitionsTargeting(targetId: number): PowerBloc[] {
    const tc = this.getTickCache();
    if (tc) return tc.coalitionsByTarget.get(targetId) ?? [];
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
    if (kind !== "coalition") {
      for (const subId of this.getSubjectIds(leaderId)) {
        const sub = pack.states?.[subId];
        if (!isRuledState(sub) || subId === leaderId) continue;
        const tier = this.getSubjectTier(subId) ?? "vassal";
        if (tier === "tributary" || leader.diplomacy?.[subId] === "Enemy") continue;
        if ((this.getLibertyDesire(subId)?.total ?? 0) >= 65) continue;
        if (this.getStateBloc(subId)) this.leavePowerBloc(subId);
        memberSet.add(subId);
      }
    }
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
    bloc.cohesion = minmax(Math.round(75 + this.getPowerBlocIdeologyShift(bloc)), 20, 100);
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

    const leaderRel = state.diplomacy?.[bloc.leaderId];
    if (leaderRel === "Unknown") {
      return { ok: false, reason: t("Establish diplomatic contact with the bloc leader first.") };
    }
    if (this.getEditMode() === "simulation" && bloc.kind !== "coalition") {
      if (leaderRel === "Rival" || leaderRel === "Suspicion") {
        return { ok: false, reason: t("Cannot join a Power Bloc led by a rival or distrusted realm.") };
      }
      const overlordId = this.getOverlordId(stateId);
      if (overlordId && overlordId !== bloc.leaderId && (this.getLibertyDesire(stateId)?.total ?? 0) < 65) {
        return { ok: false, reason: t("Loyal subjects cannot join a foreign Power Bloc.") };
      }
      if (getLawIdeologicalOpinion(stateId, bloc.leaderId) <= -10 && leaderRel !== "Ally") {
        return { ok: false, reason: t("Deep statutory ideology divide prevents joining this Power Bloc.") };
      }
    }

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

  getPowerBlocIdeologyShift(bloc: PowerBloc): number {
    const followers = bloc.memberIds.filter(id => id !== bloc.leaderId && isRuledState(pack.states?.[id]));
    if (!followers.length) return 0;
    const avgIdeo =
      followers.reduce((acc, mId) => acc + getLawIdeologicalOpinion(mId, bloc.leaderId), 0) / followers.length;
    return Math.round(minmax(avgIdeo * 1.1, -14, 14));
  }

  getIdeologicalWarContext(
    actorId: number,
    targetId: number
  ): { ideologicalClash: boolean; abolitionistMandate: boolean; infamyMult: number; motiveLabel?: string } {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!isRuledState(actor) || !isRuledState(target)) {
      return { ideologicalClash: false, abolitionistMandate: false, infamyMult: 1 };
    }
    const op = getLawIdeologicalOpinion(actorId, targetId);
    const ideologicalClash = op <= -10;
    const abolitionistMandate = isAbolitionistLawCode(actor) && isOppressiveLawCode(target);
    const motiveLabel = abolitionistMandate
      ? t("Abolitionist / Liberation Mandate")
      : ideologicalClash
        ? t("Ideological Crusade (-40% Infamy)")
        : undefined;
    return {
      ideologicalClash,
      abolitionistMandate,
      infamyMult: abolitionistMandate || ideologicalClash ? 0.6 : 1,
      motiveLabel
    };
  }

  pressLawAlignment(
    overlordId: number,
    subjectId: number,
    category: LawCategoryId
  ): { ok: boolean; lawLabel?: string; reason?: string } {
    const overlord = pack.states?.[overlordId];
    const subject = pack.states?.[subjectId];
    if (!isRuledState(overlord) || !isRuledState(subject) || this.getOverlordId(subjectId) !== overlordId) {
      return { ok: false, reason: t("Target realm is not your subject.") };
    }
    const harmonizable: LawCategoryId[] = [
      "citizenship",
      "church_state",
      "labor_land",
      "taxation",
      "legal_system",
      "press_speech"
    ];
    if (!harmonizable.includes(category) || !LAW_CATEGORIES[category]) {
      return { ok: false, reason: t("This statute cannot be harmonized diplomatically.") };
    }
    const overLawId = overlord.politics?.laws?.[category];
    if (!overLawId) return { ok: false, reason: t("Overlord has no enacted statute in this category.") };
    if (!subject.politics?.constitution) return { ok: false, reason: t("Subject politics not initialized.") };
    subject.politics.laws ??= {} as StateLawCode;
    if (subject.politics.laws[category] === overLawId) {
      return { ok: false, reason: t("Subject already enforces this matching statute.") };
    }

    subject.politics.laws[category] = overLawId;
    if (category === "citizenship") {
      subject.politics.culturalPolicy = citizenshipToCulturalPolicy(overLawId);
    }
    if (subject.politics.activeBill?.category === category) {
      subject.politics.activeBill = null;
    }
    subject.politics.reformPenalty = Math.min(30, (subject.politics.reformPenalty || 0) + 10);

    const subjMeta = this.ensureStateMeta(subjectId);
    subjMeta.trust[overlordId] = minmax((subjMeta.trust[overlordId] ?? 50) - 12, 0, 100);

    const opt = getLawOption(category, overLawId);
    const root = this.ensureRoot();
    this.appendLog({
      cycle: root.cycle,
      kind: "relation_shift",
      actorId: overlordId,
      targetId: subjectId,
      summary: `${overlord.name} pressed ${opt.label} onto ${subject.name}`
    });
    this.touch(true);
    return { ok: true, lawLabel: opt.label };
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
    return this.withBatchCache(() => {
      const root = this.ensureRoot();
      let formed = 0;
      let disbanded = 0;

      for (const bloc of [...root.blocs]) {
        if (bloc.kind !== "coalition") continue;
        const target = bloc.targetStateId ? pack.states?.[bloc.targetStateId] : undefined;
        if (!isRuledState(target) || (target.diplomacyMeta?.infamy ?? 0) < COALITION_DISBAND_INFAMY) {
          if (this.dissolvePowerBloc(bloc.id)) disbanded++;
          continue;
        }
        for (const mId of [...bloc.memberIds]) {
          const member = pack.states?.[mId];
          const rel = member?.diplomacy?.[target.i];
          if (!isRuledState(member) || rel === "Ally" || rel === "Unknown" || this.getOverlordId(mId) === target.i) {
            if (this.leavePowerBloc(mId) && !root.blocs.includes(bloc)) {
              disbanded++;
              break;
            }
          }
        }
      }

      const gpIds = new Set(
        this.getGreatPowerRankings()
          .filter(g => g.isGreatPower)
          .map(g => g.stateId)
      );
      const active = (pack.states ?? []).filter(isRuledState);
      for (const target of active) {
        const infamy = target.diplomacyMeta?.infamy ?? 0;
        if (infamy < COALITION_INFAMY_THRESHOLD) continue;

        let targetThreatStrength = this.estimateStateWarStrength(target.i);
        for (const subId of this.getSubjectIds(target.i)) {
          const tier = this.getSubjectTier(subId) ?? "vassal";
          if (SUBJECT_TIERS[tier].autoJoinWar) targetThreatStrength += this.estimateStateWarStrength(subId);
        }
        for (const other of active) {
          if (other.i !== target.i && other.diplomacy?.[target.i] === "Ally" && !this.getOverlordId(other.i)) {
            targetThreatStrength += this.estimateStateWarStrength(other.i) * 0.5;
          }
        }

        const existing = this.getCoalitionsTargeting(target.i)[0];
        let totalMembers = existing ? existing.memberIds.length : 0;
        let totalStr = existing
          ? existing.memberIds.reduce((sum, id) => sum + this.estimateStateWarStrength(id), 0)
          : 0;
        if (
          totalMembers >= MAX_COALITION_MEMBERS ||
          (totalMembers >= 2 && totalStr >= targetThreatStrength * COALITION_STRENGTH_CAP_MULT)
        ) {
          continue;
        }

        const existingSet = existing ? new Set(existing.memberIds) : null;
        const candidates = active
          .map(other => {
            if (other.i === target.i || existingSet?.has(other.i)) return null;
            if (this.getOverlordId(other.i)) return null;
            const rel = other.diplomacy?.[target.i];
            if (rel === "Ally" || rel === "Unknown") return null;
            const blocKind = this.getStateBloc(other.i)?.kind;
            if (blocKind && blocKind !== "coalition") return null;

            const prox = this.getDiplomaticProximity(other.i, target.i);
            const isGp = gpIds.has(other.i);
            const ownStr = this.estimateStateWarStrength(other.i);
            const opinion = this.getBilateralOpinion(other.i, target.i).total;

            if (prox === "distant") {
              if (!isGp) return null;
              if (!gpIds.has(target.i) && targetThreatStrength < ownStr * 0.75) return null;
              if (rel !== "Rival" && rel !== "Enemy" && opinion > -20) return null;
            } else if (prox === "regional") {
              if (rel !== "Rival" && rel !== "Enemy" && opinion > -25) return null;
              if (targetThreatStrength < ownStr * 0.6 && !gpIds.has(target.i)) return null;
            } else {
              if (rel !== "Rival" && rel !== "Enemy" && rel !== "Suspicion" && opinion >= -15) return null;
              if (targetThreatStrength < ownStr * 0.35 && rel !== "Rival" && rel !== "Enemy") return null;
            }

            return { state: other, prox, rel, opinion, str: ownStr };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        candidates.sort((a, b) => {
          const proxScore = (p: "neighbor" | "regional" | "distant") =>
            p === "neighbor" ? 2 : p === "regional" ? 1 : 0;
          const pDiff = proxScore(b.prox) - proxScore(a.prox);
          if (pDiff !== 0) return pDiff;
          const hostileScore = (r: string | undefined) => (r === "Enemy" ? 2 : r === "Rival" ? 1 : 0);
          const hDiff = hostileScore(b.rel) - hostileScore(a.rel);
          if (hDiff !== 0) return hDiff;
          if (a.opinion !== b.opinion) return a.opinion - b.opinion;
          return b.str - a.str;
        });

        const picked: typeof candidates = [];
        for (const c of candidates) {
          if (totalMembers >= MAX_COALITION_MEMBERS) break;
          if (totalMembers >= 2 && totalStr >= targetThreatStrength * COALITION_STRENGTH_CAP_MULT) break;
          picked.push(c);
          totalMembers++;
          totalStr += c.str;
        }

        if (existing) {
          for (const c of picked) {
            this.joinPowerBloc(c.state.i, existing.id);
          }
        } else if (picked.length >= 2) {
          const res = this.createPowerBloc(
            picked[0].state.i,
            `${target.name} Containment Coalition`,
            "coalition",
            picked.slice(1).map(c => c.state.i),
            target.i
          );
          if (res.ok) formed++;
        }
      }

      return { formed, disbanded };
    });
  }

  // --- Bilateral Opinion ---

  getBilateralOpinion(viewerId: number, targetId: number): BilateralOpinion {
    const viewer = pack.states?.[viewerId];
    const target = pack.states?.[targetId];
    if (!isLivingState(viewer) || !isLivingState(target) || viewerId === targetId) {
      return { fromId: viewerId, toId: targetId, total: 0, trust: 50, drivers: [] };
    }

    const tc = this.getTickCache();
    const opKey = viewerId * 65536 + targetId;
    const cachedOp = tc?.opinionByPair.get(opKey);
    if (cachedOp) return cachedOp;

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

    const { drivers: interfaithDrivers } = getInterfaithOpinion(viewerId, targetId);
    for (const drv of interfaithDrivers) drivers.push(drv);

    const famA =
      tc?.regimeFamilyByState.get(viewerId) ??
      (viewer.politics?.constitution ? synthesizeRegime(viewer.politics.constitution).family : undefined);
    const famB =
      tc?.regimeFamilyByState.get(targetId) ??
      (target.politics?.constitution ? synthesizeRegime(target.politics.constitution).family : undefined);
    if (famA && famB) {
      if (famA === famB) {
        drivers.push({ key: "regime", label: t("Regime Affinity"), value: 8 });
      } else if ((famA === "monarchy" && famB === "republic") || (famA === "republic" && famB === "monarchy")) {
        drivers.push({ key: "regime", label: t("Ideological Friction"), value: -6 });
      }
    }

    const lawIdeology = getLawIdeologicalOpinion(viewerId, targetId);
    if (lawIdeology !== 0) {
      drivers.push({
        key: "law_ideology",
        label: lawIdeology > 0 ? t("Shared Legal Tradition") : t("Legal Code Friction"),
        value: lawIdeology
      });
    }

    if (viewer.neighbors?.includes(targetId)) {
      drivers.push({ key: "border", label: t("Border Friction"), value: -5 });
    }

    const targetInfamy = Math.round(target.diplomacyMeta?.infamy ?? 0);
    if (targetInfamy > 0 && relation !== "Unknown") {
      const prox = this.getDiplomaticProximity(viewerId, targetId);
      let infamyPenalty = 0;
      if (prox === "neighbor") {
        infamyPenalty = Math.min(40, Math.round(targetInfamy * 0.6));
      } else {
        this.getGreatPowerRankings();
        const isGp = Boolean(this._gpCache?.byState.get(viewerId)?.isGreatPower);
        infamyPenalty =
          prox === "regional" || isGp
            ? Math.min(24, Math.round(targetInfamy * 0.33))
            : Math.min(10, Math.round(targetInfamy * 0.12));
      }
      if (infamyPenalty > 0) {
        drivers.push({ key: "infamy", label: t("Target Infamy"), value: -infamyPenalty });
      }
    }

    const trust = minmax(viewer.diplomacyMeta?.trust?.[targetId] ?? 50, 0, 100);
    const trustMod = minmax(Math.round((trust - 50) * 0.5), -25, 25);
    if (trustMod !== 0) {
      drivers.push({ key: "trust", label: t("Diplomatic Trust"), value: trustMod });
    }

    let mutualFoes = 0;
    if (tc) {
      const f1 = tc.foesByState.get(viewerId);
      const f2 = tc.foesByState.get(targetId);
      if (f1 && f2) {
        const [smaller, larger] = f1.size <= f2.size ? [f1, f2] : [f2, f1];
        for (const foeId of smaller) {
          if (larger.has(foeId)) {
            mutualFoes++;
            if (mutualFoes >= 2) break;
          }
        }
      }
    } else {
      for (const third of pack.states ?? []) {
        if (!isLivingState(third) || third.i === viewerId || third.i === targetId) continue;
        const r1 = viewer.diplomacy?.[third.i];
        const r2 = target.diplomacy?.[third.i];
        if ((r1 === "Enemy" || r1 === "Rival") && (r2 === "Enemy" || r2 === "Rival")) {
          mutualFoes++;
          if (mutualFoes >= 2) break;
        }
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
    const result: BilateralOpinion = { fromId: viewerId, toId: targetId, total, trust, drivers };
    tc?.opinionByPair.set(opKey, result);
    return result;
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

    if (rel === "Unknown" || target.diplomacy?.[actorId] === "Unknown") {
      return {
        treatyKind: kind,
        actorId,
        targetId,
        acceptanceScore: -100,
        accepted: false,
        reasons: [{ label: t("Unknown"), value: -100 }],
        slotCost: def.slotCost,
        blockedReason: t("No diplomatic contact established with this realm yet.")
      };
    }

    if (
      rel === "Rival" &&
      (kind === "defensive_pact" || kind === "offensive_alliance" || kind === "royal_marriage" || kind === "guarantee")
    ) {
      const blockReasons = [{ label: t("Rival"), value: -100 }];
      if (kind === "royal_marriage" && (actor.form !== "Monarchy" || target.form !== "Monarchy")) {
        blockReasons.push({ label: t("Non-Monarchy Regime"), value: -80 });
      }
      return {
        treatyKind: kind,
        actorId,
        targetId,
        acceptanceScore: -100,
        accepted: false,
        reasons: blockReasons,
        slotCost: def.slotCost,
        blockedReason: t("Rivals will not enter alliances or dynastic pacts.")
      };
    }

    if (this.getEditMode() === "simulation") {
      const checkSubjectRestriction = (subjId: number, otherId: number): string | null => {
        const ovId = this.getOverlordId(subjId);
        if (!ovId || ovId === otherId || (this.getLibertyDesire(subjId)?.total ?? 0) >= 65) return null;
        if (kind === "offensive_alliance") return t("Loyal subjects cannot forge independent offensive alliances.");
        const ovRel = pack.states?.[ovId]?.diplomacy?.[otherId];
        if (kind === "defensive_pact" && (ovRel === "Enemy" || ovRel === "Rival")) {
          return t("Loyal subjects cannot ally with their overlord's foes.");
        }
        return null;
      };
      const subjBlocked = checkSubjectRestriction(actorId, targetId) || checkSubjectRestriction(targetId, actorId);
      if (subjBlocked) {
        return {
          treatyKind: kind,
          actorId,
          targetId,
          acceptanceScore: -100,
          accepted: false,
          reasons: [{ label: t("Subject Constraint"), value: -100 }],
          slotCost: def.slotCost,
          blockedReason: subjBlocked
        };
      }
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

    const lawIdeo = getLawIdeologicalOpinion(actorId, targetId);
    const actorBloc = this.getStateBloc(actorId);
    const actorAuthorityBonus = actorBloc?.leaderId === actorId || this.getOverlordId(targetId) === actorId ? 3 : 0;
    if (lawIdeo >= 5) {
      reasons.push({
        label: t("Ideological Alignment"),
        value: Math.min(14, Math.round(lawIdeo * 0.7) + actorAuthorityBonus)
      });
    } else if (
      lawIdeo <= -8 &&
      (kind === "defensive_pact" || kind === "offensive_alliance" || kind === "royal_marriage")
    ) {
      reasons.push({ label: t("Ideological Divide"), value: -8 });
    }

    if (rel === "Rival" && (kind === "non_aggression" || kind === "military_access")) {
      reasons.push({ label: t("Rival Hostility"), value: -25 });
    } else if (rel === "Suspicion") {
      if (kind === "defensive_pact" || kind === "offensive_alliance" || kind === "royal_marriage") {
        reasons.push({ label: t("Mutual Suspicion"), value: -20 });
      } else if (kind === "military_access") {
        reasons.push({ label: t("Mutual Suspicion"), value: -15 });
      }
    } else if (rel === "Friendly") {
      if (
        kind === "defensive_pact" ||
        kind === "non_aggression" ||
        kind === "royal_marriage" ||
        kind === "military_access"
      ) {
        reasons.push({ label: t("Friendly Relations"), value: 10 });
      }
    } else if (rel === "Ally") {
      if (kind === "offensive_alliance" || kind === "military_access" || kind === "royal_marriage") {
        reasons.push({ label: t("Existing Alliance"), value: 15 });
      }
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

  appendLog(entry: Omit<DiplomacyLogEntry, "id">): void {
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

  private downgradeAllyIfNoAlliance(aId: number, bId: number, fallback: "Friendly" | "Suspicion"): void {
    const a = pack.states?.[aId];
    const b = pack.states?.[bId];
    if (!isLivingState(a) || !isLivingState(b) || a.diplomacy?.[bId] !== "Ally") return;
    const stillAllied = this.getTreatiesBetween(aId, bId).some(
      tr => tr.kind === "defensive_pact" || tr.kind === "offensive_alliance"
    );
    if (stillAllied) return;
    a.diplomacy ??= [];
    b.diplomacy ??= [];
    a.diplomacy[bId] = fallback;
    b.diplomacy[aId] = fallback;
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

    if (tr.kind === "defensive_pact" || tr.kind === "offensive_alliance") {
      this.downgradeAllyIfNoAlliance(tr.fromStateId, tr.toStateId, "Suspicion");
    }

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
      this.syncRelationChange(actorId, targetId, prev, newRelation);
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

  establishContact(actorId: number, targetId: number): { ok: boolean; reason?: string } {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!isRuledState(actor) || !isRuledState(target) || actorId === targetId) {
      return { ok: false, reason: t("Contact requires two distinct ruled states.") };
    }
    if (actor.diplomacy?.[targetId] !== "Unknown" && target.diplomacy?.[actorId] !== "Unknown") {
      return { ok: false, reason: t("Diplomatic contact is already established.") };
    }

    const root = this.ensureRoot();
    actor.diplomacy ??= [];
    target.diplomacy ??= [];
    actor.diplomacy[targetId] = "Neutral";
    target.diplomacy[actorId] = "Neutral";

    this.appendLog({
      cycle: root.cycle,
      kind: "relation_shift",
      actorId,
      targetId,
      summary: `${actor.name} established diplomatic contact with ${target.name}`
    });

    this.touch(true);
    return { ok: true };
  }

  /** Reconcile v0.4 treaties, subject tiers, blocs, and active wars after a direct matrix edit */
  syncRelationChange(actorId: number, targetId: number, oldRelation: string | undefined, newRelation: string): void {
    const actor = pack.states?.[actorId];
    const target = pack.states?.[targetId];
    if (!pack?.states?.[0] || !isLivingState(actor) || !isLivingState(target) || actorId === targetId) return;

    const root = this.ensureRoot();

    if (
      (oldRelation === "Vassal" || oldRelation === "Suzerain") &&
      newRelation !== "Vassal" &&
      newRelation !== "Suzerain"
    ) {
      const oldSubId = oldRelation === "Vassal" ? actorId : targetId;
      this.clearSubjectMeta(oldSubId);
    }

    if (newRelation === "Vassal" || newRelation === "Suzerain") {
      const subjectId = newRelation === "Vassal" ? actorId : targetId;
      const overlordId = subjectId === actorId ? targetId : actorId;
      const subj = pack.states[subjectId];
      const overlord = pack.states[overlordId];
      const meta = this.ensureStateMeta(subjectId);
      meta.subjectTier ??= deriveInitialSubjectTier(subj, overlord);
      meta.tributeRate ??= SUBJECT_TIERS[meta.subjectTier].tributeShare;
      meta.subjectAutonomy ??= SUBJECT_TIERS[meta.subjectTier].autonomyDefault;
      this.syncSubjectBlocMembership(overlordId, subjectId, meta.subjectTier);
    }

    if (newRelation === "Ally") {
      const hasAlliance = this.getTreatiesBetween(actorId, targetId).some(
        tr => tr.kind === "defensive_pact" || tr.kind === "offensive_alliance"
      );
      if (!hasAlliance) {
        root.treaties.push({
          id: `tr-${root.nextTreatySeq++}`,
          kind: "defensive_pact",
          fromStateId: actorId,
          toStateId: targetId,
          signedCycle: root.cycle,
          durationMonths: 120,
          remainingMonths: 120
        });
      }
    } else if (oldRelation === "Ally") {
      root.treaties = root.treaties.filter(tr => {
        if (tr.kind !== "defensive_pact" && tr.kind !== "offensive_alliance") return true;
        const samePair =
          (tr.fromStateId === actorId && tr.toStateId === targetId) ||
          (tr.fromStateId === targetId && tr.toStateId === actorId);
        return !samePair;
      });
    }

    if (newRelation === "Enemy") {
      root.treaties = root.treaties.filter(tr => {
        if (tr.kind === "reparations") return true;
        const samePair =
          (tr.fromStateId === actorId && tr.toStateId === targetId) ||
          (tr.fromStateId === targetId && tr.toStateId === actorId);
        return !samePair;
      });
      if (!this.areAtWar(actorId, targetId)) {
        root.wars.push({
          id: `war-${root.nextWarSeq++}`,
          name: `${actor.name}–${target.name} ${CASUS_BELLI_CATALOG.conquest.suffix}`,
          casusBelli: "conquest",
          attackerLeaderId: actorId,
          defenderLeaderId: targetId,
          attackers: [actorId],
          defenders: [targetId],
          startedCycle: root.cycle,
          warscore: 0,
          occupiedProvinces: {},
          attackerCasualties: 0,
          defenderCasualties: 0,
          attackerPersonnelCasualties: 0,
          defenderPersonnelCasualties: 0,
          attackerUnitCasualties: {},
          defenderUnitCasualties: {},
          battles: 0
        });
      }
    } else if (oldRelation === "Enemy") {
      for (let i = root.wars.length - 1; i >= 0; i--) {
        const w = root.wars[i];
        const aAtk = w.attackers.includes(actorId);
        const aDef = w.defenders.includes(actorId);
        const tAtk = w.attackers.includes(targetId);
        const tDef = w.defenders.includes(targetId);
        if (!((aAtk && tDef) || (aDef && tAtk))) continue;
        if (w.attackers.length === 1 && w.defenders.length === 1) {
          root.wars.splice(i, 1);
          restoreRegimentsToBase([...w.attackers, ...w.defenders], root.wars);
        }
      }
    }

    this.touch(false);
  }

  // --- Hybrid War Engine, Peace Negotiation & Diplomatic Crises ---

  getActiveWars(stateId?: number): DiplomaticWar[] {
    if (stateId !== undefined) {
      const tc = this.getTickCache();
      if (tc) return tc.warsByState.get(stateId) ?? [];
    }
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

  previewWarSides(
    attackerId: number,
    defenderId: number,
    casusBelli: CasusBelliKind = "conquest",
    opts?: { force?: boolean; extraAttackers?: number[]; extraDefenders?: number[] }
  ): { attackers: number[]; defenders: number[] } {
    const mode = this.getEditMode();
    const selective = mode === "simulation" && !opts?.force;

    const defSet = new Set<number>([
      defenderId,
      ...(opts?.extraDefenders ?? []).filter(id => isRuledState(pack.states?.[id]))
    ]);
    const atkSet = new Set<number>([
      attackerId,
      ...(opts?.extraAttackers ?? []).filter(id => isRuledState(pack.states?.[id]))
    ]);

    const defOverlord = this.getOverlordId(defenderId);
    if (defOverlord && isRuledState(pack.states?.[defOverlord]) && defOverlord !== attackerId) defSet.add(defOverlord);

    for (const other of pack.states ?? []) {
      if (!isRuledState(other) || other.i === attackerId || other.i === defenderId) continue;
      if (this.getOverlordId(other.i) === defenderId) {
        const tier = this.getSubjectTier(other.i) ?? "vassal";
        if (SUBJECT_TIERS[tier].autoJoinWar) defSet.add(other.i);
      }
      if (this.hasActiveTreaty(other.i, defenderId, "guarantee")) defSet.add(other.i);

      const isAlly =
        other.diplomacy?.[defenderId] === "Ally" ||
        this.hasActiveTreaty(other.i, defenderId, "defensive_pact") ||
        this.hasActiveTreaty(other.i, defenderId, "offensive_alliance");
      if (isAlly) {
        if (selective) {
          if (other.diplomacy?.[attackerId] === "Ally") continue;
          const ov = this.getOverlordId(other.i);
          if (ov && !defSet.has(ov) && (this.getLibertyDesire(other.i)?.total ?? 0) < 65) continue;
          const overloaded =
            this.getActiveWars(other.i).length >= 2 ||
            (other.diplomacyMeta?.warExhaustion ?? 0) >= 65 ||
            Boolean(other.economy?.fiscalCrisis);
          if (overloaded && this.getDiplomaticProximity(other.i, attackerId) === "distant") continue;
        }
        defSet.add(other.i);
      }
    }

    const defBloc = this.getStateBloc(defenderId);
    if (defBloc && defBloc.kind !== "coalition" && defBloc.kind !== "trade_confederation") {
      for (const mId of defBloc.memberIds) {
        const member = pack.states?.[mId];
        if (mId === attackerId || !isRuledState(member)) continue;
        if (selective && this.getOverlordId(mId) !== defenderId) {
          if (member.diplomacy?.[attackerId] === "Ally") continue;
          if (this.getActiveWars(mId).length >= 2 || (member.diplomacyMeta?.warExhaustion ?? 0) >= 65) continue;
        }
        defSet.add(mId);
      }
    }

    if (casusBelli !== "independence") {
      for (const coalition of this.getCoalitionsTargeting(attackerId)) {
        for (const mId of coalition.memberIds) {
          if (mId === attackerId || !isRuledState(pack.states?.[mId])) continue;
          const inRegion =
            coalition.memberIds.includes(defenderId) ||
            this.getDiplomaticProximity(mId, attackerId) !== "distant" ||
            this.getDiplomaticProximity(mId, defenderId) !== "distant";
          if (!inRegion) continue;
          if (!opts?.force && this.getActiveWars(mId).length >= 2) continue;
          defSet.add(mId);
        }
      }
    }

    for (const other of pack.states ?? []) {
      if (!isRuledState(other) || defSet.has(other.i) || other.i === attackerId || other.i === defenderId) continue;
      if (this.getOverlordId(other.i) === attackerId) {
        const tier = this.getSubjectTier(other.i) ?? "vassal";
        if (SUBJECT_TIERS[tier].autoJoinWar) atkSet.add(other.i);
      }
      if (this.hasActiveTreaty(attackerId, other.i, "offensive_alliance")) {
        if (!opts?.force) {
          const defRel = other.diplomacy?.[defenderId];
          if (this.getActiveWars(other.i).length > 0) continue;
          if ((other.diplomacyMeta?.warExhaustion ?? 0) >= 50 || other.economy?.fiscalCrisis) continue;
          if (defRel === "Ally" || defRel === "Friendly") continue;
          if (
            this.getDiplomaticProximity(other.i, defenderId) === "distant" &&
            defRel !== "Rival" &&
            defRel !== "Enemy"
          ) {
            continue;
          }
        }
        atkSet.add(other.i);
      }
    }
    if (casusBelli === "holy_war" || casusBelli === "reclaim_holy_site") {
      const defRelId = getOfficialReligionId(pack.states?.[defenderId]);
      if (defRelId && !isSecularState(pack.states?.[defenderId])) {
        let coRelCount = 0;
        for (const other of pack.states ?? []) {
          if (!isRuledState(other) || other.i === attackerId || other.i === defenderId || defSet.has(other.i)) continue;
          if (isSecularState(other) || getOfficialReligionId(other) !== defRelId) continue;
          if (this.getActiveWars(other.i).length >= 1 || other.economy?.fiscalCrisis) continue;
          if (other.diplomacy?.[defenderId] === "Enemy" || other.diplomacy?.[defenderId] === "Rival") continue;
          if (this.getDiplomaticProximity(other.i, defenderId) === "distant") continue;
          defSet.add(other.i);
          if (++coRelCount >= 2) break;
        }
      }
    }

    for (const id of defSet) atkSet.delete(id);

    return { attackers: Array.from(atkSet), defenders: Array.from(defSet) };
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
    if (mode === "simulation" && !opts?.force && attacker.diplomacy?.[defenderId] === "Unknown") {
      return { ok: false, reason: t("Cannot declare war on an unknown realm — establish contact first.") };
    }
    if (mode === "simulation" && !opts?.force && this.hasActiveTreaty(attackerId, defenderId, "truce")) {
      return { ok: false, reason: t("Cannot declare war while an active formal truce holds.") };
    }
    if ((casusBelli === "holy_war" || casusBelli === "reclaim_holy_site") && mode === "simulation" && !opts?.force) {
      const check = canDeclareHolyWar(attackerId, defenderId);
      const valid = casusBelli === "reclaim_holy_site" ? check.reclaimHolySite : check.holyWar;
      if (!valid) return { ok: false, reason: check.reason || t("Sacred War prerequisites not met.") };
    }

    const root = this.ensureRoot();
    const { attackers, defenders } = this.previewWarSides(attackerId, defenderId, casusBelli, opts);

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
    const ideoCtx = casusBelli === "regime_change" ? this.getIdeologicalWarContext(attackerId, defenderId) : null;
    if (mode === "simulation" && !opts?.force) {
      const atkMeta = this.ensureStateMeta(attackerId);
      const cost = rn(cbDef.infamyCost * (ideoCtx?.infamyMult ?? 1), 1);
      atkMeta.infamy = minmax(rn(atkMeta.infamy + cost, 1), 0, 100);
    }

    const suffix =
      casusBelli === "regime_change" && ideoCtx?.abolitionistMandate ? t("War of Liberation") : cbDef.suffix;
    const war: DiplomaticWar = {
      id: `war-${root.nextWarSeq++}`,
      name: `${attacker.name}–${defender.name} ${suffix}`,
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
      attackerPersonnelCasualties: 0,
      defenderPersonnelCasualties: 0,
      attackerUnitCasualties: {},
      defenderUnitCasualties: {},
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

  signPeaceTreaty(
    warId: string,
    terms: PeaceTerms = {},
    ctx?: WarTickContext
  ): { ok: boolean; cededProvinces: number; reason?: string } {
    const root = this.ensureRoot();
    const idx = root.wars.findIndex(w => w.id === warId);
    if (idx === -1) return { ok: false, cededProvinces: 0, reason: t("Active war not found.") };

    const stateLabel = (id: number): string => pack.states?.[id]?.fullName || pack.states?.[id]?.name || `State #${id}`;
    const [war] = root.wars.splice(idx, 1);
    const victorSide = terms.whitePeace
      ? "white_peace"
      : (terms.victorSide ?? (war.warscore >= 0 ? "attackers" : "defenders"));

    const attackerNames = war.attackers.map(stateLabel);
    const defenderNames = war.defenders.map(stateLabel);
    let cededProvinces = 0;
    const conquests: ConquestTransfer[] = [];
    const termsSummary: string[] = [];
    const victorLeaderId = victorSide === "attackers" ? war.attackerLeaderId : war.defenderLeaderId;
    const loserLeaderId = victorSide === "attackers" ? war.defenderLeaderId : war.attackerLeaderId;
    const victor = pack.states?.[victorLeaderId];
    const loser = pack.states?.[loserLeaderId];
    const victorName = victorSide === "white_peace" ? t("White Peace") : stateLabel(victorLeaderId);

    if (victorSide === "white_peace") {
      termsSummary.push(t("White Peace"));
    } else if (isRuledState(victor) && isRuledState(loser)) {
      if (terms.reparations) {
        if (!this.hasActiveTreaty(victorLeaderId, loserLeaderId, "reparations")) {
          this.signTreaty(victorLeaderId, loserLeaderId, "reparations", { force: true, durationMonths: 60 });
        }
        termsSummary.push(t("War Reparations"));
      }
      if (terms.forcedTradePact) {
        if (typeof TradeDiplomacy?.setTradePact === "function") {
          try {
            TradeDiplomacy.setTradePact(victorLeaderId, loserLeaderId, "preferential");
          } catch {
            // ignore on minimal test fixtures
          }
        }
        termsSummary.push(t("Preferential Trade Pact"));
      }
      if (terms.forcedVassalization) {
        this.setSubjectRelation(victorLeaderId, loserLeaderId, "vassal", { force: true });
        termsSummary.push(t("Forced Vassalization"));
      }
      if (terms.forcedRegimeChange && victor.politics?.constitution && loser.politics?.constitution) {
        loser.politics.constitution = { ...victor.politics.constitution };
        loser.form = victor.form;
        termsSummary.push(t("Regime Change"));
        if (victor.politics.laws) {
          loser.politics.laws ??= {} as StateLawCode;
          const imposed: LawCategoryId[] = ["legal_system", "press_speech", "church_state"];
          let updatedLaws = 0;
          for (const cat of imposed) {
            const vLaw = victor.politics.laws[cat];
            if (vLaw && loser.politics.laws[cat] !== vLaw) {
              loser.politics.laws[cat] = vLaw;
              updatedLaws++;
            }
          }
          if (loser.politics.laws.labor_land === "serfdom" && victor.politics.laws.labor_land !== "serfdom") {
            loser.politics.laws.labor_land = victor.politics.laws.labor_land;
            updatedLaws++;
          }
          if (updatedLaws > 0) {
            loser.politics.activeBill = null;
            termsSummary.push(t("Statutory Overhaul"));
          }
        }
      }
      if (terms.humiliate) {
        const loserMeta = this.ensureStateMeta(loserLeaderId);
        loserMeta.trust[victorLeaderId] = minmax((loserMeta.trust[victorLeaderId] ?? 50) - 20, 0, 100);
        termsSummary.push(t("Humiliated"));
      }

      if (terms.cedeProvinceIds?.length && (this.isAllowBorderChanges() || this.getEditMode() === "sandbox")) {
        const fromName = stateLabel(loserLeaderId);
        const toName = stateLabel(victorLeaderId);
        for (const provId of terms.cedeProvinceIds) {
          if (transferProvinceOwnership(provId, loserLeaderId, victorLeaderId)) {
            syncWarContextTransfer(ctx, provId, loserLeaderId, victorLeaderId);
            cededProvinces++;
            const vMeta = this.ensureStateMeta(victorLeaderId);
            const cedingInfamy = victorSide === "defenders" ? 3 : 6;
            vMeta.infamy = minmax(rn(vMeta.infamy + cedingInfamy, 1), 0, 100);
            const provName =
              pack.provinces?.[provId]?.fullName || pack.provinces?.[provId]?.name || `Province #${provId}`;
            conquests.push({
              provinceId: provId,
              provinceName: provName,
              fromStateId: loserLeaderId,
              fromStateName: fromName,
              toStateId: victorLeaderId,
              toStateName: toName
            });
            termsSummary.push(`${t("Ceded")} ${provName}`);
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
        const subName = stateLabel(subId);
        if (this.releaseSubject(loserLeaderId, subId, false)) {
          termsSummary.push(`${t("Liberated")} ${subName}`);
        }
      }
      if (!termsSummary.length) termsSummary.push(t("Victor's Peace"));
    }

    if (war.casusBelli === "holy_war" || war.casusBelli === "reclaim_holy_site") {
      if (victorSide !== "white_peace") {
        const winLeader = victorSide === "attackers" ? war.attackerLeaderId : war.defenderLeaderId;
        const loseLeader = victorSide === "attackers" ? war.defenderLeaderId : war.attackerLeaderId;
        const winRel = getReligionById(getOfficialReligionId(pack.states?.[winLeader]));
        const loseRel = getReligionById(getOfficialReligionId(pack.states?.[loseLeader]));
        if (winRel?.living) winRel.living.fervor = Math.min(100, winRel.living.fervor + 8);
        if (loseRel?.living) loseRel.living.fervor = Math.max(10, loseRel.living.fervor - 6);
      }
      refreshAllHolySiteOwnership();
    } else if (cededProvinces > 0) {
      refreshAllHolySiteOwnership();
    }

    // Cool down Enemy relations where no other shared war keeps them hostile
    for (const aId of war.attackers) {
      const a = pack.states?.[aId];
      if (!isLivingState(a)) continue;
      const aIsLeader = aId === war.attackerLeaderId || aId === war.defenderLeaderId;
      for (const dId of war.defenders) {
        const d = pack.states?.[dId];
        if (!isLivingState(d)) continue;
        if (!this.areAtWar(aId, dId)) {
          const dIsLeader = dId === war.attackerLeaderId || dId === war.defenderLeaderId;
          const postRel = aIsLeader || dIsLeader || a.neighbors?.includes(dId) ? "Suspicion" : "Neutral";
          if (a.diplomacy?.[dId] === "Enemy") a.diplomacy[dId] = postRel;
          if (d.diplomacy?.[aId] === "Enemy") d.diplomacy[aId] = postRel;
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

    const summary =
      victorSide === "white_peace"
        ? `${war.name} ended in White Peace`
        : `${victor?.name ?? "Victor"} prevailed in ${war.name}${conquests.length ? ` (${conquests.map(c => c.provinceName).join(", ")} ceded)` : ""}`;

    root.warHistory ??= [];
    root.warHistory.unshift({
      id: `wh-${root.cycle}-${war.id}`,
      warId: war.id,
      name: war.name,
      casusBelli: war.casusBelli,
      attackerLeaderId: war.attackerLeaderId,
      defenderLeaderId: war.defenderLeaderId,
      attackers: [...war.attackers],
      defenders: [...war.defenders],
      attackerNames,
      defenderNames,
      startedCycle: war.startedCycle,
      endedCycle: root.cycle,
      outcome: victorSide,
      victorLeaderId: victorSide === "white_peace" ? null : victorLeaderId,
      victorName,
      finalWarscore: Math.round(war.warscore),
      attackerCasualties: Math.round(war.attackerCasualties || 0),
      defenderCasualties: Math.round(war.defenderCasualties || 0),
      attackerPersonnelCasualties: Math.round(war.attackerPersonnelCasualties ?? war.attackerCasualties ?? 0),
      defenderPersonnelCasualties: Math.round(war.defenderPersonnelCasualties ?? war.defenderCasualties ?? 0),
      attackerUnitCasualties:
        war.attackerUnitCasualties && Object.keys(war.attackerUnitCasualties).length
          ? { ...war.attackerUnitCasualties }
          : undefined,
      defenderUnitCasualties:
        war.defenderUnitCasualties && Object.keys(war.defenderUnitCasualties).length
          ? { ...war.defenderUnitCasualties }
          : undefined,
      battles: war.battles,
      conquests,
      termsSummary,
      summary
    });
    if (root.warHistory.length > MAX_HISTORY_ENTRIES) root.warHistory.length = MAX_HISTORY_ENTRIES;

    this.appendLog({
      cycle: root.cycle,
      kind: "peace_signed",
      actorId: victorLeaderId,
      targetId: loserLeaderId,
      summary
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
    let startTension = 35;
    if (kind === "separatist_crisis") {
      const defCit = defender.politics?.laws?.citizenship;
      if (defCit === "core_exclusivity") startTension = 45;
      else if (defCit === "multicultural_charter") startTension = 27;
    }
    const crisis: DiplomaticCrisis = {
      id: `crisis-${root.nextCrisisSeq++}`,
      name: `${aggressor.name}–${defender.name} ${crisisDef.label}`,
      kind,
      aggressorId,
      defenderId,
      targetProvinceId,
      tension: startTension,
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
    outcome: CrisisHistoryOutcome,
    ctx?: WarTickContext
  ): { ok: boolean; war?: DiplomaticWar; reason?: string } {
    const root = this.ensureRoot();
    const idx = root.crises.findIndex(c => c.id === crisisId);
    if (idx === -1) return { ok: false, reason: t("Crisis not found.") };

    const stateLabel = (id: number): string => pack.states?.[id]?.fullName || pack.states?.[id]?.name || `State #${id}`;
    const [crisis] = root.crises.splice(idx, 1);
    const aggressor = pack.states?.[crisis.aggressorId];
    const defender = pack.states?.[crisis.defenderId];
    const aggressorName = stateLabel(crisis.aggressorId);
    const defenderName = stateLabel(crisis.defenderId);
    const targetProvinceName = crisis.targetProvinceId
      ? pack.provinces?.[crisis.targetProvinceId]?.fullName ||
        pack.provinces?.[crisis.targetProvinceId]?.name ||
        `Province #${crisis.targetProvinceId}`
      : undefined;

    let resultingWar: DiplomaticWar | undefined;
    let conquest: ConquestTransfer | undefined;
    let summary = `${crisis.name} dissolved without resolution`;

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
      resultingWar = warRes.war;
      summary = `${crisis.name} collapsed into open war`;
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.aggressorId,
        targetId: crisis.defenderId,
        summary
      });
    } else if (outcome === "yield_demand" && isRuledState(aggressor) && isRuledState(defender)) {
      if (crisis.kind === "succession_crisis") {
        this.setSubjectRelation(crisis.aggressorId, crisis.defenderId, "personal_union", { force: true });
        summary = `${defender.name} entered Personal Union under ${aggressor.name} via ${crisis.name}`;
      } else if (crisis.kind === "separatist_crisis" && crisis.targetProvinceId && defender.politics) {
        defender.politics.autonomousProvinces = Array.from(
          new Set([...(defender.politics.autonomousProvinces ?? []), crisis.targetProvinceId])
        );
        summary = `${defender.name} granted autonomy to ${targetProvinceName ?? "province"} in ${crisis.name}`;
      } else if (
        crisis.targetProvinceId &&
        (this.isAllowBorderChanges() || this.getEditMode() === "sandbox") &&
        transferProvinceOwnership(crisis.targetProvinceId, crisis.defenderId, crisis.aggressorId)
      ) {
        syncWarContextTransfer(ctx, crisis.targetProvinceId, crisis.defenderId, crisis.aggressorId);
        const provName = targetProvinceName ?? `Province #${crisis.targetProvinceId}`;
        conquest = {
          provinceId: crisis.targetProvinceId,
          provinceName: provName,
          fromStateId: crisis.defenderId,
          fromStateName: defenderName,
          toStateId: crisis.aggressorId,
          toStateName: aggressorName
        };
        summary = `${defender.name} yielded to Congress demands (ceded ${provName}) in ${crisis.name}`;
        this.appendLog({
          cycle: root.cycle,
          kind: "province_ceded",
          actorId: crisis.aggressorId,
          targetId: crisis.defenderId,
          summary: `${defender.name} ceded ${provName} to ${aggressor.name}`
        });
      } else {
        this.signTreaty(crisis.aggressorId, crisis.defenderId, "reparations", { force: true, durationMonths: 36 });
        summary = `${defender.name} yielded to Congress demands in ${crisis.name}`;
      }
      this.signTreaty(crisis.aggressorId, crisis.defenderId, "truce", { force: true, durationMonths: 36 });
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.defenderId,
        targetId: crisis.aggressorId,
        summary
      });
    } else if (outcome === "back_down" && isRuledState(aggressor) && isRuledState(defender)) {
      this.signTreaty(crisis.aggressorId, crisis.defenderId, "truce", { force: true, durationMonths: 36 });
      summary = `${aggressor.name} backed down in ${crisis.name}`;
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.aggressorId,
        targetId: crisis.defenderId,
        summary
      });
    } else {
      this.appendLog({
        cycle: root.cycle,
        kind: "crisis_resolved",
        actorId: crisis.aggressorId,
        targetId: crisis.defenderId,
        summary
      });
    }

    root.crisisHistory ??= [];
    root.crisisHistory.unshift({
      id: `ch-${root.cycle}-${crisis.id}`,
      crisisId: crisis.id,
      name: crisis.name,
      kind: crisis.kind,
      aggressorId: crisis.aggressorId,
      defenderId: crisis.defenderId,
      aggressorName,
      defenderName,
      targetProvinceId: crisis.targetProvinceId,
      targetProvinceName,
      startedCycle: crisis.startedCycle,
      resolvedCycle: root.cycle,
      peakTension: Math.round(crisis.tension),
      aggressorBackers: [...crisis.aggressorBackers],
      defenderBackers: [...crisis.defenderBackers],
      abstained: [...crisis.abstained],
      aggressorBackerNames: crisis.aggressorBackers.map(stateLabel),
      defenderBackerNames: crisis.defenderBackers.map(stateLabel),
      outcome,
      resultingWarId: resultingWar?.id,
      conquest,
      summary
    });
    if (root.crisisHistory.length > MAX_HISTORY_ENTRIES) root.crisisHistory.length = MAX_HISTORY_ENTRIES;

    this.touch(true);
    return resultingWar ? { ok: true, war: resultingWar } : { ok: true };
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

    root.warHistory = (root.warHistory ?? []).map(w => ({
      ...w,
      attackerLeaderId: mapId(w.attackerLeaderId),
      defenderLeaderId: mapId(w.defenderLeaderId),
      victorLeaderId: w.victorLeaderId ? mapId(w.victorLeaderId) || null : null,
      attackers: w.attackers.map(mapId).filter(id => id > 0),
      defenders: w.defenders.map(mapId).filter(id => id > 0),
      conquests: w.conquests.map(c => ({
        ...c,
        fromStateId: mapId(c.fromStateId),
        toStateId: mapId(c.toStateId)
      }))
    }));

    root.crisisHistory = (root.crisisHistory ?? []).map(c => ({
      ...c,
      aggressorId: mapId(c.aggressorId),
      defenderId: mapId(c.defenderId),
      aggressorBackers: c.aggressorBackers.map(mapId).filter(id => id > 0),
      defenderBackers: c.defenderBackers.map(mapId).filter(id => id > 0),
      abstained: c.abstained.map(mapId).filter(id => id > 0),
      conquest: c.conquest
        ? { ...c.conquest, fromStateId: mapId(c.conquest.fromStateId), toStateId: mapId(c.conquest.toStateId) }
        : undefined
    }));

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
    return this.withBatchCache(() => {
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
            supporters: (s.diplomacyMeta?.independenceSupporters ?? []).filter(id => isLivingState(pack.states?.[id])),
            integration: s.diplomacyMeta?.integration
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
        overlordIntegration: overlordId ? (meta?.integration ?? null) : null,
        subjects,
        bloc: this.getStateBloc(stateId),
        coalitionsAgainstMe: this.getCoalitionsTargeting(stateId),
        claimedTargets,
        claimantsOnMe,
        activeWars: this.getActiveWars(stateId),
        activeCrises: this.getActiveCrises(stateId),
        warHistory: this.getWarHistory(stateId),
        crisisHistory: this.getCrisisHistory(stateId)
      };
    });
  }

  advanceCycle(
    months: number,
    nextCycle: number,
    rng: () => number
  ): { expiredTreaties: number; reparationsPaid: number; tributesPaid: number; coalitionsFormed: number } {
    return this.withBatchCache(() => {
      const root = this.ensureRoot();
      root.cycle = nextCycle;

      const statesInWar = new Set<number>();
      for (const w of root.wars) {
        for (const id of w.attackers) statesInWar.add(id);
        for (const id of w.defenders) statesInWar.add(id);
      }

      for (const s of pack.states ?? []) {
        if (!isRuledState(s)) continue;
        const meta = this.ensureStateMeta(s.i);
        if (meta.infamy > 0) {
          const decayRate = statesInWar.has(s.i) ? 0.25 : 0.4;
          meta.infamy = Math.max(0, rn(meta.infamy - decayRate * months, 2));
        }

        const atWar =
          statesInWar.has(s.i) ||
          Boolean(s.diplomacy?.some((rel, idx) => idx > 0 && rel === "Enemy" && isLivingState(pack.states?.[idx])));
        if (atWar) {
          const exhScale = Math.max(0.6, 1 + computeLawModifiers(s).warExhaustionMod);
          meta.warExhaustion = minmax(rn(meta.warExhaustion + 0.4 * months * exhScale, 2), 0, 100);
        } else if (meta.warExhaustion > 0) {
          meta.warExhaustion = Math.max(0, rn(meta.warExhaustion - 0.8 * months, 2));
        }

        for (const [k, trustVal] of Object.entries(meta.trust)) {
          const id = Number(k);
          if (trustVal < 50) meta.trust[id] = Math.min(50, rn(trustVal + 0.15 * months, 2));
          else if (trustVal > 50) meta.trust[id] = Math.max(50, rn(trustVal - 0.15 * months, 2));
        }
      }
      this.touch(false);

      // Step active wars: regiment clashes, front occupation & AI peace settlements
      const warCtx = buildWarTickContext();
      for (const war of [...root.wars]) {
        war.attackers = war.attackers.filter(id => isRuledState(pack.states?.[id]));
        war.defenders = war.defenders.filter(id => isRuledState(pack.states?.[id]));
        if (!war.attackers.length || !war.defenders.length) {
          this.signPeaceTreaty(war.id, { whitePeace: true }, warCtx);
          continue;
        }

        const { momentum } = advanceRegimentsAndClashes(war, months, rng, warCtx);
        const { newlyOccupied } = advanceFrontOccupation(war, momentum, months, rng, warCtx);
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
          this.signPeaceTreaty(
            war.id,
            {
              victorSide,
              reparations: true,
              forcedTradePact: war.casusBelli === "trade_war",
              forcedVassalization: war.casusBelli === "succession",
              cedeProvinceIds: cessions
            },
            warCtx
          );
        } else if (durationCycles >= 6 && atkExh >= 55 && defExh >= 55) {
          this.signPeaceTreaty(war.id, { whitePeace: true }, warCtx);
        }
      }

      // Step active Great Power crises: escalate tension & auto-resolve at 100
      const gps = this.getGreatPowerRankings()
        .filter(g => g.isGreatPower)
        .map(g => g.stateId);
      for (const crisis of [...root.crises]) {
        if (!isRuledState(pack.states?.[crisis.aggressorId]) || !isRuledState(pack.states?.[crisis.defenderId])) {
          this.resolveCrisis(crisis.id, "cancelled", warCtx);
          continue;
        }
        crisis.tension = minmax(Math.round(crisis.tension + 10 * Math.max(1, months / 3)), 0, 100);
        for (const gpId of gps) {
          if (
            crisis.aggressorBackers.includes(gpId) ||
            crisis.defenderBackers.includes(gpId) ||
            crisis.abstained.includes(gpId)
          ) {
            continue;
          }
          let opAtk = this.getBilateralOpinion(gpId, crisis.aggressorId).total;
          const opDef = this.getBilateralOpinion(gpId, crisis.defenderId).total;
          if (
            crisis.kind === "separatist_crisis" &&
            crisis.targetProvinceId &&
            pack.states?.[crisis.defenderId]?.politics?.laws?.citizenship === "core_exclusivity"
          ) {
            const provBurg = pack.provinces?.[crisis.targetProvinceId]?.burg;
            const provCell = provBurg ? pack.burgs?.[provBurg]?.cell : undefined;
            const provCult = provCell !== undefined ? pack.cells?.culture?.[provCell] : undefined;
            const gpCult = pack.states?.[gpId]?.culture;
            if (provCult && gpCult && Cultures?.getKinship?.(gpCult, provCult) >= 0) {
              opAtk += 20;
            }
          }
          if (opDef >= opAtk + 15) crisis.defenderBackers.push(gpId);
          else if (opAtk >= opDef + 15) crisis.aggressorBackers.push(gpId);
        }
        if (crisis.tension >= 100) {
          if (this.isAllowAiWars() || crisis.aggressorBackers.length >= crisis.defenderBackers.length) {
            this.resolveCrisis(crisis.id, this.isAllowAiWars() ? "escalate_war" : "yield_demand", warCtx);
          } else {
            this.resolveCrisis(crisis.id, "back_down", warCtx);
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
      const expiredAlliances: [number, number][] = [];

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
              if (tr.kind === "defensive_pact" || tr.kind === "offensive_alliance") {
                expiredAlliances.push([tr.fromStateId, tr.toStateId]);
              }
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
      if (remaining.length !== root.treaties.length) {
        root.treaties = remaining;
        for (const [aId, bId] of expiredAlliances) {
          this.downgradeAllyIfNoAlliance(aId, bId, "Friendly");
        }
        this.touch(false);
      }

      this.reconcileStancesAndContact(rng);

      // Power Bloc cohesion update (subject liberty drags cohesion) & coalition check
      let blocChanged = false;
      for (const bloc of root.blocs) {
        const filtered = bloc.memberIds.filter(id => isRuledState(pack.states?.[id]));
        if (filtered.length !== bloc.memberIds.length) {
          bloc.memberIds = filtered;
          blocChanged = true;
        }
        if (bloc.memberIds.length >= 2) {
          const leader = bloc.leaderId;
          const followers = bloc.memberIds.filter(id => id !== leader);
          const avgOp =
            followers.reduce((acc, id) => acc + this.getBilateralOpinion(id, leader).total, 0) /
            Math.max(1, followers.length);
          let rebelliousCount = 0;
          for (const mId of followers) {
            if (this.getOverlordId(mId) === leader && this.getLibertyDesire(mId)?.rebellious) {
              rebelliousCount++;
            }
          }
          const libertyDrag = Math.min(36, rebelliousCount * 12);
          const ideoShift = this.getPowerBlocIdeologyShift(bloc);
          bloc.cohesion = minmax(Math.round(60 + avgOp * 0.4 + ideoShift - libertyDrag), 10, 100);
        }
      }
      if (blocChanged) this.touch(false);
      const { formed: coalitionsFormed } = this.evaluateCoalitions();

      // Passive subject law harmonization for loyal vassals & protectorates
      const harmonizableCats: LawCategoryId[] = ["citizenship", "church_state", "labor_land", "taxation"];
      for (const s of pack.states ?? []) {
        if (!isRuledState(s) || rng() >= 0.08) continue;
        const ovId = this.getOverlordId(s.i);
        if (!ovId) continue;
        const tier = this.getSubjectTier(s.i);
        if (tier !== "vassal" && tier !== "protectorate") continue;
        if ((this.getLibertyDesire(s.i)?.total ?? 100) >= 40) continue;
        const overLaws = pack.states?.[ovId]?.politics?.laws;
        const subLaws = s.politics?.laws;
        if (!overLaws || !subLaws) continue;
        const diffCat = harmonizableCats.find(cat => overLaws[cat] && subLaws[cat] !== overLaws[cat]);
        if (diffCat) {
          subLaws[diffCat] = overLaws[diffCat];
          if (diffCat === "citizenship" && s.politics) {
            s.politics.culturalPolicy = citizenshipToCulturalPolicy(overLaws[diffCat]);
          }
        }
      }

      // Gentle organic AI pacts, bloc accession, independence backing & gated AI wars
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

      if (ruled.length >= 3 && rng() < 0.25) {
        const bloc = root.blocs.find(b => b.kind !== "coalition");
        if (bloc) {
          const ally = ruled.find(
            s =>
              s.i !== bloc.leaderId &&
              !this.getStateBloc(s.i) &&
              !this.getOverlordId(s.i) &&
              s.diplomacy?.[bloc.leaderId] === "Ally" &&
              getLawIdeologicalOpinion(s.i, bloc.leaderId) >= 2
          );
          if (ally) this.joinPowerBloc(ally.i, bloc.id);
        }
      }

      if (gps.length >= 1 && rng() < 0.2) {
        const gpId = gps[Math.floor(rng() * gps.length)];
        const gp = pack.states?.[gpId];
        const rival = ruled.find(o => o.i !== gpId && gp?.diplomacy?.[o.i] === "Rival");
        if (rival) {
          const restiveSub = this.getSubjectIds(rival.i).find(subId => {
            const alreadySupporting = pack.states?.[subId]?.diplomacyMeta?.independenceSupporters?.includes(gpId);
            return !alreadySupporting && (this.getLibertyDesire(subId)?.total ?? 0) >= 45;
          });
          if (restiveSub) this.toggleSupportIndependence(gpId, restiveSub);
        }
      }

      if (
        this.isAllowAiWars() &&
        ruled.length >= 4 &&
        root.wars.length < Math.max(1, Math.floor(ruled.length / 8)) &&
        rng() < 0.08
      ) {
        const aiAttackers = ruled.filter(
          s =>
            !this.getOverlordId(s.i) &&
            this.getActiveWars(s.i).length === 0 &&
            (s.diplomacyMeta?.warExhaustion ?? 0) < 30 &&
            !s.economy?.fiscalCrisis &&
            (s.diplomacyMeta?.infamy ?? 0) < COALITION_INFAMY_THRESHOLD
        );
        if (aiAttackers.length) {
          const a = aiAttackers[Math.floor(rng() * aiAttackers.length)];
          const minRatio = a.diplomacyMeta?.aiPersonality === "expansionist" ? 0.75 : 0.9;
          const targetId = a.neighbors?.find(nId => {
            if (!isRuledState(pack.states?.[nId])) return false;
            const rel = a.diplomacy?.[nId];
            if ((rel !== "Rival" && rel !== "Enemy") || this.areAtWar(a.i, nId)) return false;
            if (this.hasActiveTreaty(a.i, nId, "truce") || this.hasActiveTreaty(a.i, nId, "non_aggression")) {
              return false;
            }
            const ideoCtx = this.getIdeologicalWarContext(a.i, nId);
            const holyCheck = canDeclareHolyWar(a.i, nId);
            const cb: CasusBelliKind = holyCheck.reclaimHolySite
              ? "reclaim_holy_site"
              : holyCheck.holyWar && rng() < 0.35
                ? "holy_war"
                : ideoCtx.ideologicalClash
                  ? "regime_change"
                  : "conquest";
            const { attackers, defenders } = this.previewWarSides(a.i, nId, cb);
            const atkStr = attackers.reduce((sum, id) => sum + this.estimateStateWarStrength(id), 0);
            const defStr = defenders.reduce((sum, id) => sum + this.estimateStateWarStrength(id), 0);
            return atkStr >= defStr * minRatio;
          });
          if (targetId) {
            const ideoCtx = this.getIdeologicalWarContext(a.i, targetId);
            const holyCheck = canDeclareHolyWar(a.i, targetId);
            const cb: CasusBelliKind = holyCheck.reclaimHolySite
              ? "reclaim_holy_site"
              : holyCheck.holyWar && rng() < 0.35
                ? "holy_war"
                : ideoCtx.ideologicalClash
                  ? "regime_change"
                  : "conquest";
            this.declareWar(a.i, targetId, cb);
          }
        }
      }

      const ruledNow = (pack.states ?? []).filter(isRuledState);
      let infamySum = 0;
      let exhSum = 0;
      for (const s of ruledNow) {
        infamySum += s.diplomacyMeta?.infamy ?? 0;
        exhSum += s.diplomacyMeta?.warExhaustion ?? 0;
      }
      const prevHist = root.worldHistory ?? [];
      root.worldHistory = [
        ...prevHist,
        {
          cycle: nextCycle,
          activeWars: root.wars.length,
          activeCrises: root.crises.length,
          treatyCount: root.treaties.length,
          blocCount: root.blocs.filter(b => b.kind !== "coalition").length,
          avgInfamy: ruledNow.length ? rn(infamySum / ruledNow.length, 1) : 0,
          avgWarExhaustion: ruledNow.length ? rn(exhSum / ruledNow.length, 1) : 0
        }
      ].slice(-24);

      this.touch(false);
      return {
        expiredTreaties,
        reparationsPaid: rn(reparationsPaid, 1),
        tributesPaid: rn(tributesPaid, 1),
        coalitionsFormed
      };
    });
  }

  private reconcileStancesAndContact(rng: () => number): void {
    const ruled = (pack.states ?? []).filter(isRuledState);
    if (ruled.length < 2) return;

    const root = this.ensureRoot();
    const gpScores = new Map<number, number>();
    for (const gp of this.getGreatPowerRankings()) gpScores.set(gp.stateId, gp.compositeScore);

    let changed = false;
    const candidatePairs = new Map<string, [number, number]>();
    const addPair = (aId: number, bId: number) => {
      const pk = this.pairKey(aId, bId);
      if (!candidatePairs.has(pk)) candidatePairs.set(pk, aId < bId ? [aId, bId] : [bId, aId]);
    };

    const neighborSets = new Map<number, Set<number>>();
    for (const s of ruled) {
      const nSet = new Set(s.neighbors ?? []);
      neighborSets.set(s.i, nSet);
      for (const nId of nSet) {
        if (isRuledState(pack.states?.[nId]) && nId !== s.i) addPair(s.i, nId);
      }
      for (const other of ruled) {
        if (other.i <= s.i) continue;
        const rel = s.diplomacy?.[other.i];
        if (rel === "Friendly" || rel === "Suspicion" || rel === "Rival" || rel === "Unknown") {
          addPair(s.i, other.i);
        }
      }
    }

    const gpIds = ruled.filter(s => (gpScores.get(s.i) ?? 0) >= 25).map(s => s.i);
    for (let i = 0; i < gpIds.length; i++) {
      for (let j = i + 1; j < gpIds.length; j++) addPair(gpIds[i], gpIds[j]);
    }

    let evaluated = 0;
    for (const [aId, bId] of candidatePairs.values()) {
      if (evaluated >= 400) break;
      const a = pack.states[aId];
      const b = pack.states[bId];
      const rel = a.diplomacy?.[bId] ?? "Neutral";

      if (rel === "Unknown" || b.diplomacy?.[aId] === "Unknown") {
        const isNeib = Boolean(neighborSets.get(aId)?.has(bId) || neighborSets.get(bId)?.has(aId));
        const hasTrade =
          typeof TradeDiplomacy?.getTradePact === "function" && Boolean(TradeDiplomacy.getTradePact(aId, bId));
        const sameBloc = Boolean(this.getStateBloc(aId) && this.getStateBloc(aId)?.id === this.getStateBloc(bId)?.id);
        let discover = isNeib || hasTrade || sameBloc || this.areAtWar(aId, bId);
        if (!discover && rng() < 0.15) {
          const aNeibs = neighborSets.get(aId);
          const bNeibs = neighborSets.get(bId);
          if (aNeibs && bNeibs) {
            for (const third of aNeibs) {
              if (bNeibs.has(third) && a.diplomacy?.[third] !== "Unknown" && b.diplomacy?.[third] !== "Unknown") {
                discover = true;
                break;
              }
            }
          }
        }
        if (discover) {
          a.diplomacy ??= [];
          b.diplomacy ??= [];
          a.diplomacy[bId] = "Neutral";
          b.diplomacy[aId] = "Neutral";
          changed = true;
        }
        evaluated++;
        continue;
      }

      if (rel !== "Friendly" && rel !== "Neutral" && rel !== "Suspicion" && rel !== "Rival") continue;
      evaluated++;

      const avgOp = (this.getBilateralOpinion(aId, bId).total + this.getBilateralOpinion(bId, aId).total) * 0.5;
      const isNeib = Boolean(neighborSets.get(aId)?.has(bId) || neighborSets.get(bId)?.has(aId));
      const sA = gpScores.get(aId) ?? 20;
      const sB = gpScores.get(bId) ?? 20;
      const ratio = sA / Math.max(1, sB);
      const comparable = ratio >= 0.45 && ratio <= 2.2;

      let next: string = rel;
      if (rel === "Neutral") {
        if (avgOp >= 35) next = "Friendly";
        else if (avgOp <= -25) next = "Suspicion";
      } else if (rel === "Friendly") {
        if (avgOp <= 10) next = "Neutral";
      } else if (rel === "Suspicion") {
        if (avgOp >= -5) next = "Neutral";
        else if (avgOp <= -50 && (isNeib || comparable)) next = "Rival";
      } else if (rel === "Rival") {
        if (avgOp >= -20) next = "Suspicion";
      }

      if (next !== rel) {
        a.diplomacy ??= [];
        b.diplomacy ??= [];
        a.diplomacy[bId] = next;
        b.diplomacy[aId] = next;
        changed = true;
        if (next === "Rival") {
          this.appendLog({
            cycle: root.cycle,
            kind: "relation_shift",
            actorId: aId,
            targetId: bId,
            summary: `${a.name} and ${b.name} declared formal Rivalry`
          });
        } else if (rel === "Rival" && next === "Suspicion") {
          this.appendLog({
            cycle: root.cycle,
            kind: "relation_shift",
            actorId: aId,
            targetId: bId,
            summary: `Rivalry eased between ${a.name} and ${b.name}`
          });
        }
      }
    }

    if (changed) this.touch(false);
  }
}

export const Diplomacy = new DiplomacyModule();
