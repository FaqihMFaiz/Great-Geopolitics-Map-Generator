import Alea from "alea";
import {
  citizenshipToCulturalPolicy,
  culturalPolicyToCitizenship,
  getLawOption,
  LAW_CATEGORIES,
  LAW_CATEGORY_IDS
} from "@/data/laws";
import { ESTATE_IDS, MINISTER_TRAIT_CATALOG, synthesizeRegime } from "@/data/politics";
import { Pack } from "@/model/graph/pack-generator";
import { computeInstitutionModifiers } from "@/model/political/institutions";
import { getLawConstitutionalFriction } from "@/model/political/law-modifiers";
import type { State } from "@/model/political/states-generator";
import type {
  ActiveLegislativeBill,
  BillEstateStance,
  BillEvaluation,
  LawCategoryId,
  StateLawCode
} from "@/types/laws";
import type {
  CabinetRoleId,
  Constitution,
  EstateMetrics,
  ParliamentMetrics,
  PoliticalEditMode,
  PoliticalEventEntry,
  PoliticalEventKind
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

type EstateAnalyzerFn = (stateId: number) => EstateMetrics[] | undefined;
type ParliamentAnalyzerFn = (stateId: number) => ParliamentMetrics | undefined;

const CATEGORY_MINISTER_ROLE: Record<LawCategoryId, CabinetRoleId> = {
  legal_system: "chancellor",
  bureaucracy: "chancellor",
  press_speech: "chancellor",
  citizenship: "chancellor",
  labor_land: "treasurer",
  taxation: "treasurer",
  welfare: "treasurer",
  migration: "treasurer",
  church_state: "envoy",
  education: "envoy",
  policing: "marshal",
  military_service: "marshal"
};

const FALLBACK_ESTATES: EstateMetrics[] = ESTATE_IDS.map(id => ({
  id,
  label: id,
  shortLabel: id,
  color: "#888",
  clout: rn(100 / ESTATE_IDS.length, 1),
  approval: 55,
  privilegeId: "noble_tax_exemption",
  privilegeActive: false,
  activePrivileges: [],
  drivers: []
}));

function getCycleClock(): number {
  const worldState = typeof pack !== "undefined" ? pack.states?.[0] : undefined;
  return worldState?.economy?.simCycle ?? worldState?.worldDiplomacy?.cycle ?? 0;
}

class LawsModule {
  private analyzeEstatesFn: EstateAnalyzerFn | null = null;
  private onMutateFn: (() => void) | null = null;
  private analyzeParliamentFn: ParliamentAnalyzerFn | null = null;

  registerHooks(
    analyzeEstates: EstateAnalyzerFn,
    onMutate: () => void,
    analyzeParliament?: ParliamentAnalyzerFn
  ): void {
    this.analyzeEstatesFn = analyzeEstates;
    this.onMutateFn = onMutate;
    this.analyzeParliamentFn = analyzeParliament ?? null;
  }

  isAllowAiLawReforms(): boolean {
    if (typeof pack === "undefined") return true;
    return pack.states?.[0]?.politics?.allowAiLawReforms ?? true;
  }

  setAllowAiLawReforms(enabled: boolean): void {
    if (typeof pack === "undefined" || !pack.states?.[0]) return;
    pack.states[0].politics ??= {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      privileges: []
    };
    pack.states[0].politics.allowAiLawReforms = enabled;
    Pack.markChanged();
  }

  generateForState(state: State, constitution: Constitution, rng: () => number, avgDev = 25): StateLawCode {
    const family = synthesizeRegime(constitution).family;
    const pop = Math.max(1, (state.urban || 0) + (state.rural || 0));
    const urbanShare = (state.urban || 0) / pop;
    const parl = constitution.legislature === "parliamentary";
    const senate = constitution.legislature === "oligarchic_senate";
    const feudal = constitution.structure === "feudal";

    const legal_system =
      constitution.judiciary === "independent"
        ? parl && avgDev >= 45
          ? "constitutional_rights"
          : "statutory_charter"
        : constitution.judiciary === "estate_clerical"
          ? "estate_courts"
          : avgDev >= 42 && !feudal
            ? "statutory_charter"
            : "customary_edict";

    const bureaucracy = parl
      ? avgDev >= 48
        ? "local_self_gov"
        : "merit_civil_service"
      : avgDev >= 42 && !feudal
        ? "merit_civil_service"
        : feudal && rng() < 0.65
          ? "hereditary_offices"
          : "patronage_council";

    const press_speech =
      parl || family === "republic"
        ? avgDev >= 40
          ? "free_press"
          : "licensed_press"
        : family === "military" || family === "theocracy" || constitution.legislature === "none"
          ? "strict_censorship"
          : "licensed_press";

    const existingPolicy = state.politics?.culturalPolicy;
    const citizenship = existingPolicy
      ? culturalPolicyToCitizenship(existingPolicy)
      : parl && avgDev >= 48
        ? "multicultural_charter"
        : family === "republic" || senate
          ? "civic_equality"
          : family === "theocracy" || (state.expansionism || 1) >= 1.35
            ? "core_exclusivity"
            : "kin_favored";

    const labor_land =
      family === "republic" || urbanShare >= 0.24
        ? avgDev >= 45
          ? "wage_factory_act"
          : "freeholders"
        : feudal || (constitution.franchise === "none" && avgDev < 34)
          ? rng() < 0.65
            ? "serfdom"
            : "tenant_farming"
          : avgDev >= 38
            ? "freeholders"
            : "tenant_farming";

    const taxation = parl
      ? avgDev >= 45
        ? "progressive_income"
        : "customs_excise"
      : urbanShare >= 0.18 || family === "republic"
        ? "customs_excise"
        : feudal && avgDev < 30
          ? "feudal_dues"
          : "land_poll_code";

    const welfare =
      parl && avgDev >= 44
        ? "poor_law_boards"
        : family === "theocracy" || avgDev >= 22
          ? "temple_granaries"
          : "no_relief";

    const migration =
      family === "republic" || urbanShare >= 0.2
        ? "open_asylum"
        : constitution.legislature === "none" && avgDev < 25
          ? "closed_borders"
          : "chartered_settlement";

    const church_state =
      family === "theocracy"
        ? "theocratic_supremacy"
        : family === "republic" && parl && avgDev >= 60
          ? "secular_separation"
          : family === "republic"
            ? "freedom_conscience"
            : "state_orthodoxy";

    const education =
      avgDev >= 50 && parl
        ? "public_schools"
        : avgDev >= 35 || family === "republic"
          ? "guild_academies"
          : family === "theocracy" || avgDev >= 20
            ? "religious_schools"
            : "no_schooling";

    const policing =
      family === "military" || (constitution.legislature === "none" && avgDev >= 30)
        ? "secret_gendarmerie"
        : avgDev >= 32
          ? "civic_constabulary"
          : "local_watch";

    const military_service =
      family === "military" || avgDev >= 38
        ? constitution.franchise === "universal" && avgDev >= 46
          ? "mass_conscription"
          : "standing_army"
        : family === "republic" && urbanShare >= 0.22
          ? "mercenary_charters"
          : "feudal_levies";

    return {
      legal_system,
      bureaucracy,
      press_speech,
      citizenship,
      labor_land,
      taxation,
      welfare,
      migration,
      church_state,
      education,
      policing,
      military_service
    };
  }

  backfillState(state: State): void {
    if (!state?.i || state.removed || !state.politics?.constitution) return;
    const pol = state.politics;
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rng = Alea(`${mapSeed}-laws-fill-${state.i}-${state.name}`);
    const avgDev = this.estimateStateDev(state.i);
    const defaults = this.generateForState(state, pol.constitution, rng, avgDev);

    if (!pol.laws) {
      pol.laws = defaults;
      if (!pol.culturalPolicy) pol.culturalPolicy = citizenshipToCulturalPolicy(pol.laws.citizenship);
      return;
    }

    for (const cat of LAW_CATEGORY_IDS) {
      const cur = pol.laws[cat];
      const valid = Boolean(cur && LAW_CATEGORIES[cat].options.some(o => o.id === cur));
      if (!valid) {
        pol.laws[cat] =
          cat === "citizenship" && pol.culturalPolicy ? culturalPolicyToCitizenship(pol.culturalPolicy) : defaults[cat];
      }
    }
    if (!pol.culturalPolicy) pol.culturalPolicy = citizenshipToCulturalPolicy(pol.laws.citizenship);
  }

  evaluateBill(
    stateId: number,
    category: LawCategoryId,
    targetLawId: string,
    providedEstates?: EstateMetrics[],
    providedParliament?: ParliamentMetrics
  ): BillEvaluation {
    const opt = getLawOption(category, targetLawId);
    const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
    const pol = state?.politics;
    const constitution = pol?.constitution;
    const estates = providedEstates ?? this.analyzeEstatesFn?.(stateId) ?? FALLBACK_ESTATES;

    let support = 0;
    let oppose = 0;
    let neutral = 0;
    const estateBreakdown: BillEstateStance[] = [];

    for (const est of estates) {
      const stance = opt.estateStances[est.id] ?? "neutral";
      if (stance === "support") support += est.clout;
      else if (stance === "oppose") oppose += est.clout;
      else neutral += est.clout;
      estateBreakdown.push({ estateId: est.id, stance, clout: est.clout });
    }

    const total = Math.max(1, support + oppose + neutral);
    let supportPct = Math.round((support / total) * 100);
    let opposePct = Math.round((oppose / total) * 100);

    // Parliament coalition & seat voting when legislature is elected
    const parliament =
      providedParliament ??
      (constitution?.legislature === "parliamentary" || constitution?.legislature === "oligarchic_senate"
        ? this.analyzeParliamentFn?.(stateId)
        : undefined);
    let parliamentWeighted = false;
    let coalitionOpposes = false;
    if (
      constitution &&
      (constitution.legislature === "parliamentary" || constitution.legislature === "oligarchic_senate") &&
      parliament?.isElected &&
      parliament.parties.length
    ) {
      let seatSup = 0;
      let seatOpp = 0;
      let seatTot = 0;
      let coalSup = 0;
      let coalOpp = 0;
      for (const party of parliament.parties) {
        const stance = opt.estateStances[party.leadEstate] ?? "neutral";
        const weight = party.seats * (party.inCoalition ? 1.25 : 0.85);
        seatTot += weight;
        if (stance === "support") {
          seatSup += weight;
          if (party.inCoalition) coalSup += party.seats;
        } else if (stance === "oppose") {
          seatOpp += weight;
          if (party.inCoalition) coalOpp += party.seats;
        }
      }
      if (seatTot > 0) {
        const parlSupPct = (seatSup / seatTot) * 100;
        const parlOppPct = (seatOpp / seatTot) * 100;
        supportPct = Math.round(parlSupPct * 0.7 + supportPct * 0.3);
        opposePct = Math.round(parlOppPct * 0.7 + opposePct * 0.3);
        parliamentWeighted = true;
        coalitionOpposes = coalOpp > coalSup && coalOpp >= 15;
      }
    }

    // Constitutional guardrails & friction
    const friction = getLawConstitutionalFriction(constitution, category, opt.id);
    const instMods = state ? computeInstitutionModifiers(state) : null;
    const rawOpposeMod =
      friction.opposeMod > 0 && instMods
        ? Math.max(0, friction.opposeMod - instMods.frictionReduction)
        : friction.opposeMod;
    if (rawOpposeMod > 0) {
      opposePct = Math.min(98, opposePct + rawOpposeMod);
      supportPct = Math.max(2, Math.min(supportPct, 100 - opposePct));
    } else if (rawOpposeMod < 0) {
      const gain = Math.abs(rawOpposeMod);
      supportPct = Math.min(98, supportPct + gain);
      opposePct = Math.max(2, opposePct - Math.round(gain * 0.6));
    }

    // Cabinet minister competence & trait synergy
    const ministerRole = CATEGORY_MINISTER_ROLE[category];
    const minister = pol?.cabinet?.find(m => m.role === ministerRole);
    let ministerBonus = 0;
    if (minister) {
      const skill = minmax(minister.skill || 1, 1, 5);
      const stance = opt.estateStances[minister.estate] ?? "neutral";
      const traitMod = minister.trait ? (MINISTER_TRAIT_CATALOG[minister.trait]?.billSpeedBonus ?? 0) : 0;
      ministerBonus = (stance === "oppose" ? -rn(skill * 1.2, 1) : rn(skill * 2, 1)) + traitMod;
    }

    // Ruler traits synergy & soft blocks
    const traits = new Set(pol?.ruler?.traits ?? []);
    const axis = opt.ideologyAxis ?? 0;
    let rulerTraitBonus = 0;
    let rulerBlocksReason: string | undefined;
    if (traits.has("reformer")) rulerTraitBonus += axis > 0 ? 5 : axis < 0 ? -3 : 1;
    if (traits.has("pious")) {
      if (category === "church_state" && (opt.id === "theocratic_supremacy" || opt.id === "state_orthodoxy")) {
        rulerTraitBonus += 5;
      }
      if (category === "church_state" && opt.id === "secular_separation") {
        rulerBlocksReason = t("Pious ruler refuses to advance Secular Separation (override in Instant Sandbox).");
      }
    }
    if (traits.has("just")) {
      if (category === "legal_system" && (opt.id === "statutory_charter" || opt.id === "constitutional_rights")) {
        rulerTraitBonus += 4;
      }
      if (category === "policing" && opt.id === "secret_gendarmerie") {
        rulerBlocksReason = t("Just ruler refuses to establish a Royal Gendarmerie (override in Instant Sandbox).");
      }
    }
    if (traits.has("scholarly") && (category === "education" || category === "press_speech")) rulerTraitBonus += 3;
    if (traits.has("martial") && (category === "military_service" || category === "policing")) rulerTraitBonus += 4;
    if (traits.has("mercantile") && (category === "taxation" || category === "migration")) rulerTraitBonus += 3;
    if (traits.has("ambitious")) rulerTraitBonus += 2;
    if (traits.has("popular")) supportPct = Math.min(98, supportPct + 5);
    if (traits.has("miser") && (opt.courtCostMod ?? 0) > 0.03) opposePct = Math.min(98, opposePct + 6);
    if (traits.has("corrupt") && (opt.corruptionMod ?? 0) <= -2) opposePct = Math.min(98, opposePct + 5);

    const overflow = supportPct + opposePct - 100;
    if (overflow > 0) {
      opposePct = Math.max(0, opposePct - Math.ceil(overflow / 2));
      supportPct = Math.max(0, 100 - opposePct);
    }
    const neutralPct = Math.max(0, 100 - supportPct - opposePct);

    const turmoilCostMod = friction.turmoilMod + (traits.has("reformer") && axis > 0 ? -2 : 0);
    const pushMinProgress =
      constitution?.legislature === "none" ? 0 : traits.has("ambitious") ? 20 : traits.has("martial") ? 25 : 35;

    const instBillBonus = instMods?.billSpeedBonus ?? 0;
    const progressPerCycle = rn(
      minmax(supportPct * 0.45 - opposePct * 0.16 + 10 + ministerBonus + rulerTraitBonus + instBillBonus, 3, 45),
      1
    );

    return {
      category,
      targetLawId: opt.id,
      supportPct,
      opposePct,
      neutralPct,
      progressPerCycle,
      estateBreakdown,
      parliamentWeighted,
      coalitionOpposes,
      ministerRole,
      ministerBonus,
      rulerTraitBonus,
      rulerBlocksReason,
      constitutionalFriction: friction.opposeMod,
      constitutionalNote: friction.note,
      turmoilCostMod,
      pushMinProgress
    };
  }

  proposeLaw(
    stateId: number,
    category: LawCategoryId,
    targetLawId: string,
    mode?: PoliticalEditMode,
    providedEstates?: EstateMetrics[]
  ): { ok: boolean; enacted?: boolean; bill?: ActiveLegislativeBill; reason?: string } {
    const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
    const catDef = LAW_CATEGORIES[category];
    if (!stateId || !state || state.removed || !catDef) {
      return { ok: false, reason: t("Invalid state or law category.") };
    }
    if (!state.politics?.constitution) return { ok: false, reason: t("State politics not initialized.") };
    this.backfillState(state);

    const opt = catDef.options.find(o => o.id === targetLawId);
    if (!opt) return { ok: false, reason: t("Invalid law option.") };

    const laws = state.politics.laws!;
    const currentId = laws[category];
    if (currentId === opt.id) {
      return { ok: false, reason: t("This statute is already enacted.") };
    }

    const effectiveMode: PoliticalEditMode =
      mode ?? (typeof pack !== "undefined" ? pack.states?.[0]?.politics?.defaultEditMode : undefined) ?? "reform";
    const cycle = getCycleClock();

    if (effectiveMode === "instant") {
      laws[category] = opt.id;
      if (category === "citizenship") state.politics.culturalPolicy = citizenshipToCulturalPolicy(opt.id);
      if (state.politics.activeBill?.category === category) state.politics.activeBill = null;
      if (state.politics.lawDemands?.length) {
        state.politics.lawDemands = state.politics.lawDemands.filter(d => d.category !== category);
      }
      this.appendLogEntry(
        cycle,
        stateId,
        "law_enacted",
        `${state.name} enacted ${opt.label}`,
        `${catDef.label}: ${opt.shortLabel}`
      );
      this.onMutateFn?.();
      Pack.markChanged();
      return { ok: true, enacted: true };
    }

    const evalRes = this.evaluateBill(stateId, category, opt.id, providedEstates);
    if (evalRes.rulerBlocksReason) {
      return { ok: false, reason: evalRes.rulerBlocksReason };
    }
    const bill: ActiveLegislativeBill = {
      category,
      targetLawId: opt.id,
      previousLawId: currentId,
      startedCycle: cycle,
      progress: 12,
      stalls: 0,
      supportPct: evalRes.supportPct,
      opposePct: evalRes.opposePct,
      neutralPct: evalRes.neutralPct,
      compromisesUsed: 0
    };
    state.politics.activeBill = bill;
    this.appendLogEntry(
      cycle,
      stateId,
      "law_proposed",
      `${state.name} introduced ${opt.label}`,
      `${catDef.label} (${evalRes.supportPct}% support)`
    );
    Pack.markChanged();
    return { ok: true, enacted: false, bill };
  }

  billAction(
    stateId: number,
    action: "compromise" | "push" | "abandon"
  ): { ok: boolean; enacted?: boolean; reason?: string } {
    const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
    const pol = state?.politics;
    const bill = pol?.activeBill;
    if (!state || state.removed || !pol || !bill) {
      return { ok: false, reason: t("No active legislative bill.") };
    }

    if (action === "abandon") {
      pol.activeBill = null;
      Pack.markChanged();
      return { ok: true, enacted: false };
    }

    const opt = getLawOption(bill.category, bill.targetLawId);
    const catDef = LAW_CATEGORIES[bill.category];
    const evalRes = this.evaluateBill(stateId, bill.category, bill.targetLawId);
    const cycle = getCycleClock();

    if (action === "compromise") {
      if (bill.compromisesUsed >= 2) {
        return { ok: false, reason: t("Maximum compromises already used on this bill.") };
      }
      bill.compromisesUsed += 1;
      bill.progress = Math.min(100, rn(bill.progress + 24, 1));
      const turmoilAdd = Math.max(2, 4 + Math.round((evalRes.turmoilCostMod ?? 0) * 0.5));
      pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + turmoilAdd);
      if (bill.progress >= 100) {
        this.enactBill(state, bill, cycle, true, evalRes);
        this.onMutateFn?.();
        Pack.markChanged();
        return { ok: true, enacted: true };
      }
      this.onMutateFn?.();
      Pack.markChanged();
      return { ok: true, enacted: false };
    }

    // "push" action
    const minReq = evalRes.pushMinProgress ?? 35;
    if (bill.progress < minReq && pol.constitution.legislature !== "none") {
      return {
        ok: false,
        reason: t("Bill needs at least {{pct}}% progress before pushing through.", { pct: minReq })
      };
    }
    const pushTurmoil = Math.max(6, 10 + (evalRes.turmoilCostMod ?? 0));
    pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + pushTurmoil);
    pol.lawPushCount = (pol.lawPushCount || 0) + 1;
    this.enactBill(state, bill, cycle, false, evalRes);
    this.appendLogEntry(
      cycle,
      stateId,
      "law_enacted",
      `${state.name} forced passage of ${opt.label}`,
      `${catDef.label} (+${pushTurmoil} reform turmoil)`
    );

    if (!pol.activeCrisis && ((pol.lawPushCount || 0) >= 2 || pol.reformPenalty >= 16 || evalRes.coalitionOpposes)) {
      const topOpposer =
        evalRes.estateBreakdown.filter(b => b.stance === "oppose").sort((a, b) => b.clout - a.clout)[0]?.estateId ??
        "nobility";
      pol.activeCrisis = {
        type: "constitutional_revolution",
        label: t("Constitutional Crisis"),
        monthsRemaining: 12,
        severity: 0.7,
        legitimacyDrag: 14,
        outputPenalty: 0.1,
        estate: topOpposer
      };
      this.appendLogEntry(
        cycle,
        stateId,
        "crisis",
        `${state.name}: Constitutional Crisis`,
        `Forced passage of ${opt.label} provoked opposition backlash`
      );
    }

    this.onMutateFn?.();
    Pack.markChanged();
    return { ok: true, enacted: true };
  }

  suppressDemand(stateId: number, category: LawCategoryId): { ok: boolean; reason?: string } {
    const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
    const pol = state?.politics;
    const demand = pol?.lawDemands?.find(d => d.category === category);
    if (!state || state.removed || !pol || !demand) {
      return { ok: false, reason: t("No active reform demand for this statute.") };
    }
    const policing = pol.laws?.policing;
    const cycle = getCycleClock();
    const duration = policing === "secret_gendarmerie" ? 8 : policing === "civic_constabulary" ? 6 : 4;
    demand.suppressedUntilCycle = cycle + duration;
    if (policing !== "secret_gendarmerie") {
      pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + (policing === "civic_constabulary" ? 2 : 4));
    }
    this.onMutateFn?.();
    Pack.markChanged();
    return { ok: true };
  }

  advanceCycle(
    months: number,
    nextCycle: number,
    rng: () => number,
    analyzeEstates: EstateAnalyzerFn
  ): PoliticalEventEntry[] {
    if (typeof pack === "undefined" || months <= 0) return [];
    const events: PoliticalEventEntry[] = [];
    const states = (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed && s.form !== "Anarchy"));
    const idleStates: State[] = [];

    for (const s of states) {
      if (!s.politics?.constitution) continue;
      this.backfillState(s);
      const pol = s.politics;
      if ((pol.lawPushCount || 0) > 0 && rng() < 0.3) pol.lawPushCount = Math.max(0, (pol.lawPushCount || 0) - 1);

      const estates = analyzeEstates(s.i);
      // Sync existing reform demands
      if (pol.lawDemands?.length && pol.laws) {
        pol.lawDemands = pol.lawDemands.filter(d => {
          if (pol.laws![d.category] === d.targetLawId) return false;
          if (d.suppressedUntilCycle !== undefined && d.suppressedUntilCycle <= nextCycle) {
            delete d.suppressedUntilCycle;
          }
          return true;
        });
      }

      // Spawn new estate-backed Reform Demands when an Estate is very unhappy
      if (estates?.length && pol.laws) {
        pol.lawDemands ??= [];
        if (pol.lawDemands.length < 2) {
          const unhappy = [...estates]
            .filter(e => e.approval < 30 || (e.approval < 38 && e.clout >= 16 && Boolean(pol.activeCrisis)))
            .sort((a, b) => a.approval - b.approval);
          for (const est of unhappy) {
            if (pol.lawDemands.length >= 2) break;
            if (pol.lawDemands.some(d => d.estateId === est.id)) continue;
            for (const catId of LAW_CATEGORY_IDS) {
              if (pol.lawDemands.some(d => d.category === catId)) continue;
              const opt = LAW_CATEGORIES[catId].options.find(
                o => o.id !== pol.laws![catId] && o.estateStances[est.id] === "support"
              );
              if (opt) {
                const penalty = Math.round(minmax(4 + est.clout * 0.14, 4, 8));
                pol.lawDemands.push({
                  estateId: est.id,
                  category: catId,
                  targetLawId: opt.id,
                  intensity: Math.round(100 - est.approval),
                  unrestPenalty: penalty,
                  startedCycle: nextCycle
                });
                break;
              }
            }
          }
        }
      }

      const bill = pol.activeBill;
      if (!bill) {
        idleStates.push(s);
        continue;
      }

      const evalRes = this.evaluateBill(s.i, bill.category, bill.targetLawId, estates);
      bill.supportPct = evalRes.supportPct;
      bill.opposePct = evalRes.opposePct;
      bill.neutralPct = evalRes.neutralPct;

      const stepDelta = evalRes.progressPerCycle * Math.max(0.5, months / 3);
      bill.progress = Math.min(100, rn(bill.progress + stepDelta, 1));

      if (bill.progress >= 100) {
        const opt = getLawOption(bill.category, bill.targetLawId);
        const catDef = LAW_CATEGORIES[bill.category];
        this.enactBill(s, bill, nextCycle, false, evalRes);
        events.push({
          cycle: nextCycle,
          stateId: s.i,
          kind: "law_enacted",
          headline: `${s.name}: ${opt.shortLabel}`,
          detail: `${s.name} enacted ${opt.label} (${catDef.label})`
        });
      } else {
        const minSkill =
          evalRes.ministerRole && evalRes.ministerBonus && evalRes.ministerBonus > 0
            ? Math.min(5, evalRes.ministerBonus / 2)
            : 0;
        const stallChance = Math.max(0.12, 0.35 - minSkill * 0.04);
        if (bill.opposePct > bill.supportPct + 25 && rng() < stallChance) {
          bill.stalls += 1;
          if (bill.stalls >= 3) {
            const opt = getLawOption(bill.category, bill.targetLawId);
            pol.activeBill = null;
            events.push({
              cycle: nextCycle,
              stateId: s.i,
              kind: "law_failed",
              headline: `${s.name}: Bill collapsed`,
              detail: `Opposition stalled ${opt.label} after 3 setbacks`
            });
            const avgApp = estates?.length ? estates.reduce((sum, e) => sum + e.approval, 0) / estates.length : 55;
            if (!pol.activeCrisis && Math.abs(opt.ideologyAxis ?? 0) === 2 && avgApp < 48) {
              const topOpp =
                evalRes.estateBreakdown.filter(b => b.stance === "oppose").sort((a, b) => b.clout - a.clout)[0]
                  ?.estateId ?? "nobility";
              pol.activeCrisis = {
                type: "constitutional_revolution",
                label: t("Constitutional Crisis"),
                monthsRemaining: 10,
                severity: 0.65,
                legitimacyDrag: 12,
                outputPenalty: 0.08,
                estate: topOpp
              };
              events.push({
                cycle: nextCycle,
                stateId: s.i,
                kind: "crisis",
                headline: `${s.name}: Constitutional Crisis`,
                detail: `Collapse of ${opt.label} sparked a constitutional crisis`
              });
            }
          }
        }
      }
    }

    // Bounded AI law reforms: up to 2 idle states per cycle attempt a demanded or estate-backed statute
    if (this.isAllowAiLawReforms() && idleStates.length > 0 && rng() < 0.45) {
      const attempts = Math.min(2, idleStates.length);
      for (let i = 0; i < attempts; i++) {
        const s = idleStates[Math.floor(rng() * idleStates.length)];
        if (s.politics?.activeBill) continue;
        const estates = analyzeEstates(s.i);
        if (!estates?.length) continue;
        const laws = s.politics?.laws;
        if (!laws) continue;

        const demand = s.politics?.lawDemands?.[0];
        if (demand && demand.targetLawId !== laws[demand.category]) {
          const res = this.proposeLaw(s.i, demand.category, demand.targetLawId, "reform", estates);
          if (res.ok) {
            const cand = getLawOption(demand.category, demand.targetLawId);
            events.push({
              cycle: nextCycle,
              stateId: s.i,
              kind: "law_proposed",
              headline: `${s.name}: ${cand.shortLabel}`,
              detail: `${demand.estateId} reform demand introduced ${cand.label}`
            });
            continue;
          }
        }

        const sortedEstates = [...estates].sort((a, b) => b.clout - a.clout);
        const driverEstate = sortedEstates[0];
        const catId = LAW_CATEGORY_IDS[Math.floor(rng() * LAW_CATEGORY_IDS.length)];
        const catDef = LAW_CATEGORIES[catId];
        const candidate = catDef.options.find(
          o => o.id !== laws[catId] && o.estateStances[driverEstate.id] === "support"
        );
        if (!candidate) continue;
        const evalRes = this.evaluateBill(s.i, catId, candidate.id, estates);
        if (evalRes.supportPct >= 42 && !evalRes.rulerBlocksReason) {
          const prop = this.proposeLaw(s.i, catId, candidate.id, "reform", estates);
          if (prop.ok) {
            events.push({
              cycle: nextCycle,
              stateId: s.i,
              kind: "law_proposed",
              headline: `${s.name}: ${candidate.shortLabel}`,
              detail: `${driverEstate.shortLabel} backed ${candidate.label} (${evalRes.supportPct}% support)`
            });
          }
        }
      }
    }

    return events;
  }

  private enactBill(
    state: State,
    bill: ActiveLegislativeBill,
    cycle: number,
    writeLog = true,
    evalRes?: BillEvaluation
  ): void {
    const pol = state.politics!;
    pol.laws ??= {} as StateLawCode;
    pol.laws[bill.category] = bill.targetLawId;
    if (bill.category === "citizenship") {
      pol.culturalPolicy = citizenshipToCulturalPolicy(bill.targetLawId);
    }
    if (pol.lawDemands?.length) {
      pol.lawDemands = pol.lawDemands.filter(d => d.category !== bill.category);
    }
    pol.activeBill = null;

    if (evalRes?.parliamentWeighted && evalRes.coalitionOpposes) {
      pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 6);
      if (pol.nextElectionMonths !== undefined) {
        pol.nextElectionMonths = Math.min(pol.nextElectionMonths, 3);
      }
      this.appendLogEntry(
        cycle,
        state.i,
        "election",
        `${state.name}: Coalition fractured`,
        `Passing ${getLawOption(bill.category, bill.targetLawId).shortLabel} against coalition triggered snap elections`
      );
    }

    if (writeLog) {
      const opt = getLawOption(bill.category, bill.targetLawId);
      const catDef = LAW_CATEGORIES[bill.category];
      this.appendLogEntry(
        cycle,
        state.i,
        "law_enacted",
        `${state.name} enacted ${opt.label}`,
        `${catDef.label}: ${opt.shortLabel}`
      );
    }
  }

  private appendLogEntry(
    cycle: number,
    stateId: number,
    kind: PoliticalEventKind,
    headline: string,
    detail: string
  ): void {
    const rootPol = typeof pack !== "undefined" ? pack.states?.[0]?.politics : undefined;
    if (!rootPol) return;
    rootPol.politicalLog ??= [];
    rootPol.politicalLog.unshift({ cycle, stateId, kind, headline, detail });
    if (rootPol.politicalLog.length > 40) rootPol.politicalLog = rootPol.politicalLog.slice(0, 40);
  }

  private estimateStateDev(stateId: number): number {
    const cells = typeof pack !== "undefined" ? pack.cells : undefined;
    if (!cells?.state || !cells?.development || !cells?.i?.length) return 28;
    let sum = 0;
    let cnt = 0;
    for (let i = 0; i < cells.i.length; i++) {
      if (cells.state[i] === stateId && (cells.h?.[i] ?? 25) >= 20) {
        sum += cells.development[i] || 0;
        cnt++;
      }
    }
    return cnt ? sum / cnt : 28;
  }
}

export const Laws = new LawsModule();
