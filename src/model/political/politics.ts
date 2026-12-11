import Alea from "alea";
import { citizenshipToCulturalPolicy, culturalPolicyToCitizenship } from "@/data/laws";
import {
  CONSTITUTION_PILLARS,
  CULTURAL_POLICY_CATALOG,
  computeConstitutionalDistance,
  ESTATE_CATALOG,
  ESTATE_IDS,
  getEstatePrivileges,
  getPillarOption,
  MAX_PRIVILEGES_PER_ESTATE,
  MAX_TOTAL_PRIVILEGES,
  PARTY_CATALOG,
  PARTY_IDS,
  PRIVILEGE_CATALOG,
  PRIVILEGE_IDS,
  pickDefaultCulturalPolicy,
  pickDefaultSuccessionLaw,
  pickRulerTitle,
  SUCCESSION_LAW_CATALOG,
  synthesizeRegime
} from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Infrastructure } from "@/model/economy/infrastructure";
import { StateOrders } from "@/model/economy/state-orders";
import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import {
  computeInstitutionModifiers,
  createEmptyInstitutions,
  getStateInstitutions,
  upgradeInstitution
} from "@/model/political/institutions";
import {
  advancePoliticalCycle,
  backfillMinister,
  computeLeadershipEffects,
  createHeadOfGovernment,
  createMinister,
  disinheritHeir,
  dismissMinister,
  generateDynastyName,
  generateLeadership,
  generatePersonName,
  hasParliamentaryExecutive,
  pickDistinctTraits,
  promoteGovernorToCabinet,
  recordRulerChronicle,
  seedSharedDynasties
} from "@/model/political/leadership";
import { Military } from "@/model/political/military-generator";
import {
  abdicateRuler,
  adjustCrownAuthority,
  advanceRegimeMechanicsCycle,
  advanceSedentarization,
  callSnapElection,
  completeSedentarization,
  computeRegimeMechanicsEffects,
  conveneClericalConclave,
  designateHeir,
  getNormalizedRegimeState,
  holdKurultai,
  holdNoConfidenceVote,
  rallyOfficerCorps,
  setMartialDecree,
  setReligiousDecree,
  toggleEmergencyPowers,
  transitionToCivilianRule
} from "@/model/political/regime-mechanics";
import { Regions } from "@/model/political/regions";
import { getStateReligionEffects } from "@/model/society/religion-modifiers";
import type {
  AdminCapacityMetrics,
  CabinetRoleId,
  Constitution,
  CulturalPolicyId,
  EstateId,
  EstateMetrics,
  ExecutiveType,
  FiscalPoliticsPreview,
  FranchiseType,
  InstitutionId,
  JudiciaryType,
  LegislatureType,
  MartialDecreeId,
  ParliamentMetrics,
  PartyId,
  PartySeat,
  PoliticalEditMode,
  PoliticalEventEntry,
  PoliticsSnapshot,
  PrivilegeId,
  ReformPreview,
  RegimeMechanicsState,
  ReligiousDecreeId,
  Ruler,
  SecessionRecord,
  SharedDynastyLink,
  StatePolitics,
  StateStructureType,
  SuccessionLawId
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import { computeLawModifiers } from "./law-modifiers";
import { Laws } from "./laws";
import {
  computePoliticalTaxEfficiency,
  getDiplomaticTradeDiscount,
  getPoliticalCourtCostMultiplier,
  getPoliticalCrisisOutputMultiplier,
  getPoliticalTaxEfficiency
} from "./political-modifiers";
import { Stability } from "./stability";
import type { State } from "./states-generator";
import {
  advanceUnrestAndCrises,
  computeProvinceUnrestList,
  getWorldCellPoliticsIndex,
  invalidateWorldCellPoliticsIndex
} from "./unrest";

const TRIBAL_DEV_THRESHOLD = 16;

function getStateAvgDevelopment(stateId: number): number {
  const cells = pack.cells;
  if (!cells?.state || !cells?.development) return 30;
  return getWorldCellPoliticsIndex().avgDevByState.get(stateId) ?? 30;
}

function getReligiousUnity(stateId: number): number {
  const cells = pack.cells;
  const state = pack.states?.[stateId];
  if (!cells?.religion || !cells?.state || !state) return 0.7;
  return getWorldCellPoliticsIndex().relUnityByState.get(stateId) ?? 0.75;
}

function getLegitimacyLabel(score: number): string {
  if (score >= 80) return t("Unquestioned");
  if (score >= 60) return t("Secure");
  if (score >= 40) return t("Contested");
  if (score >= 20) return t("Fragile");
  return t("Crisis");
}

function cloneConstitution(c: Constitution): Constitution {
  return {
    executive: c.executive,
    legislature: c.legislature,
    judiciary: c.judiciary,
    franchise: c.franchise,
    structure: c.structure
  };
}

function sanitizePrivileges(list: unknown): PrivilegeId[] {
  if (!Array.isArray(list)) return [];
  const valid = new Set<PrivilegeId>();
  const perEstate: Partial<Record<EstateId, number>> = {};
  for (const item of list) {
    if (typeof item !== "string" || !(PRIVILEGE_IDS as readonly string[]).includes(item)) continue;
    const pid = item as PrivilegeId;
    if (valid.has(pid)) continue;
    const estate = PRIVILEGE_CATALOG[pid].estate;
    if ((perEstate[estate] ?? 0) >= MAX_PRIVILEGES_PER_ESTATE) continue;
    if (valid.size >= MAX_TOTAL_PRIVILEGES) break;
    valid.add(pid);
    perEstate[estate] = (perEstate[estate] ?? 0) + 1;
  }
  return Array.from(valid);
}

class PoliticsModule {
  private sources: unknown[] = [];
  private cache = new Map<number, PoliticsSnapshot>();
  private statesByDynasty: Map<string, State[]> | null = null;
  private eventsByState: Map<number, PoliticalEventEntry[]> | null = null;

  clearCache(): void {
    this.cache.clear();
    this.sources = [];
    this.statesByDynasty = null;
    this.eventsByState = null;
    invalidateWorldCellPoliticsIndex();
  }

  getEditMode(): PoliticalEditMode {
    const mode = pack.states?.[0]?.politics?.defaultEditMode;
    return mode === "instant" ? "instant" : "reform";
  }

  isAllowSecessions(): boolean {
    return pack.states?.[0]?.politics?.allowSecessions !== false;
  }

  setAllowSecessions(enabled: boolean): void {
    if (!pack.states?.[0]) return;
    pack.states[0].politics ??= {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      privileges: [],
      defaultEditMode: "reform",
      allowSecessions: enabled
    };
    pack.states[0].politics.allowSecessions = enabled;
    this.clearCache();
    Pack.markChanged();
  }

  setEditMode(mode: PoliticalEditMode): void {
    if (!pack.states?.[0]) return;
    pack.states[0].politics ??= {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      privileges: [],
      defaultEditMode: mode
    };
    pack.states[0].politics.defaultEditMode = mode;
    Pack.markChanged();
  }

  generateForState(state: State): StatePolitics {
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rng = Alea(`${mapSeed}-politics-${state.i}-${state.name}`);
    const avgDev = getStateAvgDevelopment(state.i);
    const { constitution, privileges } = this.buildDefaultConstitution(state, rng);
    const leadership = generateLeadership(state, constitution, rng);
    const laws = Laws.generateForState(state, constitution, rng, avgDev);
    const pol: StatePolitics = {
      constitution,
      privileges,
      reformPenalty: 0,
      culturalPolicy: citizenshipToCulturalPolicy(laws.citizenship),
      autonomousProvinces: [],
      provinceSeparatism: {},
      activeCrisis: null,
      laws,
      institutions: createEmptyInstitutions(),
      rulerChronicle: [],
      ...leadership
    };
    pol.regimeState = getNormalizedRegimeState(state, constitution);
    return pol;
  }

  private buildDefaultConstitution(
    state: State,
    rng: () => number
  ): { constitution: Constitution; privileges: PrivilegeId[] } {
    const avgDev = getStateAvgDevelopment(state.i);
    const pop = (state.urban || 0) + (state.rural || 0);
    const urbanShare = pop > 0 ? (state.urban || 0) / pop : 0.1;
    const provinces = state.provinces?.length || 1;
    const form = state.form || "Monarchy";
    const formName = state.formName || "";

    let executive: ExecutiveType = "hereditary_monarch";
    if (form === "Theocracy") {
      executive = "supreme_cleric";
    } else if (form === "Republic") {
      executive =
        urbanShare >= 0.18 || formName.includes("Merchant") || formName.includes("Most Serene")
          ? rng() < 0.55
            ? "collective_council"
            : "elected_president"
          : "elected_president";
    } else if (form === "Union") {
      executive = avgDev < TRIBAL_DEV_THRESHOLD ? "tribal_chief" : "collective_council";
    } else if (form === "Anarchy" || avgDev < TRIBAL_DEV_THRESHOLD || formName === "Tribe" || formName === "Horde") {
      executive = "tribal_chief";
    } else if (formName.includes("Elective") || (provinces >= 4 && rng() < 0.18)) {
      executive = "elective_monarch";
    } else if (rng() < 0.08 && (state.expansionism || 1) >= 1.4) {
      executive = "military_dictator";
    }

    let legislature: LegislatureType = "none";
    if (executive === "tribal_chief") {
      legislature = rng() < 0.72 ? "tribal_assembly" : "none";
    } else if (executive === "elected_president" || executive === "collective_council") {
      if (avgDev >= 45 || (avgDev >= 30 && rng() < 0.6)) legislature = "parliamentary";
      else if (avgDev >= 22 || rng() < 0.75) legislature = "oligarchic_senate";
      else legislature = "advisory_estates";
    } else if (executive === "supreme_cleric") {
      legislature = avgDev >= 48 && rng() < 0.35 ? "oligarchic_senate" : rng() < 0.55 ? "advisory_estates" : "none";
    } else if (executive === "military_dictator") {
      legislature = avgDev >= 50 && rng() < 0.3 ? "oligarchic_senate" : "none";
    } else {
      if (avgDev >= 55 && rng() < 0.45) legislature = "parliamentary";
      else if (avgDev >= 34 && rng() < 0.35) legislature = "oligarchic_senate";
      else if (avgDev >= 18 || rng() < 0.6) legislature = "advisory_estates";
      else legislature = "none";
    }

    let judiciary: JudiciaryType = "ruler_prerogative";
    if (avgDev >= 46 && (legislature === "parliamentary" || rng() < 0.5)) judiciary = "independent";
    else if (avgDev >= 20 || legislature === "advisory_estates" || executive === "supreme_cleric") {
      judiciary = rng() < 0.65 ? "estate_clerical" : "ruler_prerogative";
    }

    let franchise: FranchiseType = "none";
    if (legislature === "none") {
      franchise = "none";
    } else if (legislature === "tribal_assembly") {
      franchise = avgDev >= 28 ? "landed" : "universal";
    } else if (legislature === "parliamentary") {
      franchise = avgDev >= 58 || (avgDev >= 42 && rng() < 0.55) ? "universal" : "wealth";
    } else if (legislature === "oligarchic_senate") {
      franchise = urbanShare >= 0.14 || form === "Republic" ? "wealth" : "landed";
    } else {
      franchise = avgDev >= 36 && urbanShare >= 0.15 ? "wealth" : "landed";
    }

    let structure: StateStructureType = "unitary";
    if (form === "Union" || executive === "tribal_chief") {
      structure = provinces >= 3 || rng() < 0.55 ? "confederation" : "feudal";
    } else if (provinces >= 5 && avgDev < 42) {
      structure = rng() < 0.65 ? "feudal" : "federal";
    } else if (provinces >= 3 && (legislature === "parliamentary" || form === "Republic")) {
      structure = rng() < 0.55 ? "federal" : "unitary";
    } else if (avgDev < 28 && provinces >= 2) {
      structure = rng() < 0.6 ? "feudal" : "unitary";
    }

    const privileges: PrivilegeId[] = [];
    if (structure === "feudal" || executive === "hereditary_monarch" || executive === "elective_monarch") {
      if (rng() < 0.65) privileges.push("noble_tax_exemption");
    } else if (executive === "supreme_cleric") {
      if (rng() < 0.7) privileges.push("clerical_tithe");
    } else if (executive === "collective_council" || urbanShare >= 0.2) {
      if (rng() < 0.6) privileges.push("merchant_monopoly");
    } else if (executive === "military_dictator") {
      privileges.push("officer_land_grants");
    } else if (executive === "tribal_chief" && rng() < 0.5) {
      privileges.push("free_commons");
    }

    const constitution: Constitution = { executive, legislature, judiciary, franchise, structure };
    return { constitution, privileges };
  }

  private computeTaxEfficiency(
    state: State,
    constitution: Constitution,
    privileges: PrivilegeId[],
    leadTaxMod: number
  ): number {
    return computePoliticalTaxEfficiency(state, constitution, privileges, leadTaxMod);
  }

  getTaxEfficiency(state: State | undefined): number {
    return getPoliticalTaxEfficiency(state);
  }

  getCourtCostMultiplier(state: State | undefined): number {
    return getPoliticalCourtCostMultiplier(state);
  }

  getCrisisOutputMultiplier(state: State | undefined): number {
    return getPoliticalCrisisOutputMultiplier(state);
  }

  getPoliticalBorrowingPremium(state: State | undefined): number {
    if (!state?.i || state.removed || !state.politics?.constitution) return 0;
    let prem = 0;
    if (state.politics.activeCrisis) prem += 0.03;
    if (state.politics.successionCrisis?.active) prem += 0.02;
    const snap = this.analyze(state.i);
    if (snap && snap.legitimacy.total < 45) prem += ((45 - snap.legitimacy.total) / 45) * 0.04;
    return rn(minmax(prem, 0, 0.09), 4);
  }

  getDiplomaticTradeDiscount(stateA: number, stateB: number): number {
    return getDiplomaticTradeDiscount(stateA, stateB);
  }

  syncFromStateForm(state: State): void {
    if (!state?.i || state.removed || !state.politics?.constitution) return;
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rng = Alea(`${mapSeed}-form-${state.i}-${state.formName || state.form || ""}`);
    const { constitution } = this.buildDefaultConstitution(state, rng);
    state.politics.constitution = constitution;
    state.politics.successionLaw = pickDefaultSuccessionLaw(constitution);
    if (state.politics.ruler) state.politics.ruler.title = pickRulerTitle(constitution, state.formName);
    this.clearCache();
  }

  backfillDefaults(): void {
    const states = pack.states;
    if (!states?.length) return;
    if (states[0]) {
      states[0].politics ??= {
        constitution: {
          executive: "hereditary_monarch",
          legislature: "none",
          judiciary: "ruler_prerogative",
          franchise: "none",
          structure: "unitary"
        },
        privileges: [],
        defaultEditMode: "reform",
        allowSecessions: true
      };
      states[0].politics.defaultEditMode ??= "reform";
      states[0].politics.allowSecessions ??= true;
      states[0].politics.allowAiLawReforms ??= true;
    }

    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    for (const state of states) {
      if (!state?.i || state.removed) continue;
      if (!state.politics?.constitution) {
        state.politics = this.generateForState(state);
      } else {
        state.politics.privileges = sanitizePrivileges(state.politics.privileges);
        state.politics.reformPenalty = minmax(state.politics.reformPenalty || 0, 0, 30);
        state.politics.culturalPolicy ??= pickDefaultCulturalPolicy(state.politics.constitution);
        state.politics.autonomousProvinces ??= [];
        state.politics.provinceSeparatism ??= {};
        state.politics.institutions ??= createEmptyInstitutions();
        state.politics.rulerChronicle ??= [];
        Laws.backfillState(state);
        const rng = Alea(`${mapSeed}-politics-fill-${state.i}-${state.name}`);
        if (!state.politics.ruler || !state.politics.cabinet || !state.politics.successionLaw) {
          const lead = generateLeadership(state, state.politics.constitution, rng);
          state.politics.successionLaw ??= lead.successionLaw;
          state.politics.ruler ??= lead.ruler;
          if (state.politics.heir === undefined) state.politics.heir = lead.heir;
          state.politics.termMonths ??= lead.termMonths;
          state.politics.nextElectionMonths ??= lead.nextElectionMonths;
          state.politics.cabinet ??= lead.cabinet;
          if (state.politics.headOfGovernment === undefined) state.politics.headOfGovernment = lead.headOfGovernment;
        }
        state.politics.cabinet = (state.politics.cabinet ?? []).map(m => backfillMinister(m, state, rng));
        if (state.politics.headOfGovernment === undefined && hasParliamentaryExecutive(state.politics.constitution)) {
          state.politics.headOfGovernment = createHeadOfGovernment(state, state.politics.constitution, rng);
        }
        state.politics.regimeState ??= getNormalizedRegimeState(state, state.politics.constitution);
      }
      Autonomy.backfillState(state);
      Regions.backfillState(state);
    }
    seedSharedDynasties();
    this.clearCache();
  }

  seedSharedDynasties(): void {
    seedSharedDynasties();
    this.clearCache();
  }

  /** Non-recursive corruption modifier read by CorruptionModule without calling back into Corruption.getTendency */
  getCorruptionAdjustment(state: State): number {
    if (!state?.i || state.removed || !state.politics?.constitution) return 0;
    const constitution = state.politics.constitution;
    const privileges = sanitizePrivileges(state.politics.privileges);
    const leadEffects = computeLeadershipEffects(
      state.politics.ruler,
      state.politics.cabinet,
      state.politics.successionLaw,
      state.politics.successionCrisis,
      state.politics.headOfGovernment
    );
    const lawMods = computeLawModifiers(state);
    const instMods = computeInstitutionModifiers(state);
    const regEff = computeRegimeMechanicsEffects(state, constitution);
    let privCapBonus = 0;
    let privCorrMod = 0;
    for (const pid of privileges) {
      privCorrMod += PRIVILEGE_CATALOG[pid]?.corruptionMod || 0;
      privCapBonus += PRIVILEGE_CATALOG[pid]?.adminCapMod || 0;
    }
    const admin = this.computeAdminMetrics(
      state,
      constitution,
      leadEffects.adminCapMod + lawMods.adminCapMod + instMods.adminCapMod + regEff.adminCapMod + privCapBonus,
      leadEffects.remotenessMod,
      instMods.sprawlMult
    );
    let mod =
      admin.corruptionPenalty +
      leadEffects.corruptionMod +
      lawMods.corruptionMod +
      instMods.corruptionMod +
      regEff.corruptionMod +
      privCorrMod;
    for (const { key, options: opts } of CONSTITUTION_PILLARS) {
      const opt = opts.find(o => o.id === constitution[key]);
      if (opt) mod += opt.corruptionMod;
    }
    return rn(mod, 1);
  }

  computeAdminMetrics(
    state: State,
    constitution: Constitution,
    adminCapBonus = 0,
    remotenessModBonus = 0,
    sprawlMult = 1
  ): AdminCapacityMetrics {
    const avgDev = getStateAvgDevelopment(state.i);
    const courtSpent = state.economy?.spent?.court || 0;
    const courtBudget = state.economy?.budget?.court || 0;
    const courtProvision =
      courtSpent > 0 ? StateOrders.getProvision(state, "court") : minmax(courtBudget / 25, 0, 0.85);
    const infraLevel = Infrastructure.getStateLevel(state.i);

    const provList = typeof Corruption.getProvinces === "function" ? Corruption.getProvinces(state.i) : [];
    const livingProvs = (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === state.i);
    let effectiveProvCount = Math.max(1, state.provinces?.length || provList.length || 1);
    if (livingProvs.length > 0) {
      let weightedSum = 0;
      for (const p of livingProvs) {
        const autoWeight = Autonomy.getProvinceModifiers(p, state).sprawlWeight;
        const regionDiscount = Regions.getProvinceModifiers(p, state).sprawlDiscount;
        weightedSum += autoWeight * Math.max(0.5, 1 - regionDiscount);
      }
      effectiveProvCount = Math.max(1, weightedSum);
    }
    const popPoints = (state.rural || 0) + (state.urban || 0);
    const avgRemoteness = provList.length ? provList.reduce((sum, p) => sum + p.share * p.remoteness, 0) : 0;

    const structureOpt = getPillarOption("structure", constitution.structure);
    let modRemoteness = 1 + structureOpt.remotenessMod + remotenessModBonus;
    let courtCostMod = 1 + structureOpt.courtCostMod + computeLawModifiers(state).courtCostMod;
    for (const pillar of CONSTITUTION_PILLARS) {
      if (pillar.key === "structure") continue;
      const opt = getPillarOption(pillar.key, constitution[pillar.key]);
      modRemoteness += opt.remotenessMod;
      courtCostMod += opt.courtCostMod;
    }

    const effectiveCourt = courtProvision / Math.max(0.65, courtCostMod);
    const capacity = rn(Math.max(5, 18 + effectiveCourt * 36 + avgDev * 0.65 + infraLevel * 24 + adminCapBonus), 1);
    const sprawl = rn(
      Math.max(
        8,
        (effectiveProvCount * 2.2 + Math.sqrt(Math.max(0, popPoints)) * 0.45 + avgRemoteness * 26) *
          structureOpt.sprawlCostMod *
          sprawlMult
      ),
      1
    );
    const ratio = rn(capacity / Math.max(1, sprawl), 2);
    const overextension = rn(Math.max(0, 1 - ratio), 3);
    const corruptionPenalty = rn(Math.min(22, overextension * 18), 1);
    const remotenessMultiplier = rn(minmax(modRemoteness + overextension * 0.35, 0.55, 1.55), 3);

    return {
      capacity,
      sprawl,
      ratio,
      overextension,
      corruptionPenalty,
      remotenessMultiplier,
      lawCapBonus: computeLawModifiers(state).adminCapMod
    };
  }

  analyze(
    stateId: number,
    override?: { constitution?: Constitution; privileges?: PrivilegeId[]; reformPenalty?: number }
  ): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed) return null;

    if (!override) {
      const currentSources = [Pack.revision, pack.deals, pack.states];
      if (!currentSources.every((s, idx) => s === this.sources[idx])) {
        this.cache.clear();
        this.sources = currentSources;
        this.statesByDynasty = null;
        this.eventsByState = null;
      }
      const cached = this.cache.get(stateId);
      if (cached) return cached;
    }

    const snapshot = this.analyzeState(state, override);
    if (!override) this.cache.set(stateId, snapshot);
    return snapshot;
  }

  private analyzeState(
    state: State,
    override?: {
      constitution?: Constitution;
      privileges?: PrivilegeId[];
      reformPenalty?: number;
      milUpkeepScale?: number;
    }
  ): PoliticsSnapshot {
    const stateId = state.i;
    const basePolitics = state.politics?.constitution ? state.politics : this.generateForState(state);
    const constitution = cloneConstitution(override?.constitution ?? basePolitics.constitution);
    const privileges = sanitizePrivileges(override?.privileges ?? basePolitics.privileges);
    const reformPenalty = minmax(override?.reformPenalty ?? basePolitics.reformPenalty ?? 0, 0, 30);

    const leadSeedRng = Alea(`${(globalThis as { seed?: string }).seed || "ggmg"}-lead-${stateId}-${state.name}`);
    const fallbackLead =
      !basePolitics.ruler || !basePolitics.cabinet || !basePolitics.successionLaw
        ? generateLeadership(state, constitution, leadSeedRng)
        : null;
    const successionLaw: SuccessionLawId = basePolitics.successionLaw ?? fallbackLead!.successionLaw!;
    const successionCrisis = basePolitics.successionCrisis ?? null;
    const activeCrisis = basePolitics.activeCrisis ?? null;
    const culturalPolicy: CulturalPolicyId = basePolitics.culturalPolicy ?? pickDefaultCulturalPolicy(constitution);
    const policyDef = CULTURAL_POLICY_CATALOG[culturalPolicy];
    const baseRuler = basePolitics.ruler ?? fallbackLead!.ruler!;
    const ruler: Ruler = override?.constitution
      ? { ...baseRuler, title: pickRulerTitle(constitution, state.formName) }
      : baseRuler;
    const heir = basePolitics.heir !== undefined ? basePolitics.heir : (fallbackLead?.heir ?? null);
    const cabinet = (basePolitics.cabinet ?? fallbackLead!.cabinet!).map(m => backfillMinister(m, state, leadSeedRng));
    const hasParl = hasParliamentaryExecutive(constitution);
    const headOfGovernment = hasParl
      ? (basePolitics.headOfGovernment ??
        fallbackLead?.headOfGovernment ??
        createHeadOfGovernment(state, constitution, leadSeedRng))
      : null;
    const institutions = getStateInstitutions(state);
    const institutionMods = computeInstitutionModifiers(state);
    const regimeState = getNormalizedRegimeState(state, constitution);
    const regimeEffects = computeRegimeMechanicsEffects(state, constitution);
    const rulerChronicle = [...(basePolitics.rulerChronicle ?? [])];

    let privAdminCapBonus = 0;
    for (const pid of new Set(privileges)) privAdminCapBonus += PRIVILEGE_CATALOG[pid]?.adminCapMod || 0;

    const leadEffects = computeLeadershipEffects(ruler, cabinet, successionLaw, successionCrisis, headOfGovernment);
    const lawMods = computeLawModifiers(state);

    const admin = this.computeAdminMetrics(
      state,
      constitution,
      leadEffects.adminCapMod +
        lawMods.adminCapMod +
        institutionMods.adminCapMod +
        regimeEffects.adminCapMod +
        privAdminCapBonus,
      leadEffects.remotenessMod,
      institutionMods.sprawlMult
    );
    const regime = synthesizeRegime(constitution);
    const religiousUnity = getReligiousUnity(stateId);
    const acc = Accounts.ofState(stateId);
    const strata = acc?.strata;
    const totalIncome = Math.max(
      1,
      strata
        ? strata.strata.elites.income +
            strata.strata.merchants.income +
            strata.strata.artisans.income +
            strata.strata.peasants.income
        : 100
    );

    const eliteShare = strata ? (strata.strata.elites.income / totalIncome) * 100 : 25;
    const merchantShare = strata ? (strata.strata.merchants.income / totalIncome) * 100 : 20;
    const artisanShare = strata ? (strata.strata.artisans.income / totalIncome) * 100 : 20;
    const peasantShare = strata ? (strata.strata.peasants.income / totalIncome) * 100 : 35;

    const pop = Math.max(1, (state.rural || 0) + (state.urban || 0));
    const troops = (state.military ?? []).reduce((sum, r) => sum + (r.a || 0), 0);
    const milDensity = minmax((troops / pop) * 3200, 0, 26);
    const milBudget = state.economy?.budget?.military ?? 15;
    const courtBudget = state.economy?.budget?.court ?? 15;
    const relEffects = getStateReligionEffects(state);

    const rawClout: Record<EstateId, number> = {
      nobility: 10 + eliteShare * 0.65,
      merchants: 8 + merchantShare * 0.72,
      clergy: 6 + religiousUnity * 12 + courtBudget * 0.25 + relEffects.clergyCloutBonus,
      military: 6 + milDensity * 0.55 + milBudget * 0.25,
      artisans: 8 + artisanShare * 0.68,
      peasantry: 10 + peasantShare * 0.62
    };

    let _taxEfficiency =
      1 + leadEffects.taxMod + lawMods.taxEfficiencyMod + institutionMods.taxMod + regimeEffects.taxMod;
    let courtCostMultiplier = 1 + lawMods.courtCostMod + institutionMods.courtCostAdd + regimeEffects.courtCostMod;
    let corruptionModifier =
      admin.corruptionPenalty +
      leadEffects.corruptionMod +
      lawMods.corruptionMod +
      institutionMods.corruptionMod +
      regimeEffects.corruptionMod;

    for (const pillar of CONSTITUTION_PILLARS) {
      const opt = getPillarOption(pillar.key, constitution[pillar.key]);
      _taxEfficiency += opt.taxEfficiencyMod;
      courtCostMultiplier += opt.courtCostMod;
      corruptionModifier += opt.corruptionMod;
      for (const eid of ESTATE_IDS) {
        const w = opt.estateWeights[eid];
        if (w) rawClout[eid] += w;
      }
    }

    for (const eid of ESTATE_IDS) {
      rawClout[eid] +=
        (leadEffects.estateCloutBonus[eid] || 0) +
        (lawMods.estateCloutBonus[eid] || 0) +
        (regimeEffects.estateCloutBonus[eid] || 0);
    }

    let privilegeLegitimacyBonus = 0;
    const privSet = new Set(privileges);
    for (const pid of privSet) {
      const priv = PRIVILEGE_CATALOG[pid];
      if (!priv) continue;
      rawClout[priv.estate] += priv.cloutBonus;
      _taxEfficiency += priv.taxMod;
      corruptionModifier += priv.corruptionMod;
      privilegeLegitimacyBonus += priv.legitimacyMod;
    }

    const totalRawClout = Math.max(
      1,
      ESTATE_IDS.reduce((s, id) => s + Math.max(1, rawClout[id]), 0)
    );
    const cloutValues = ESTATE_IDS.map(id => rn((Math.max(1, rawClout[id]) / totalRawClout) * 100, 1));
    const cloutSum = rn(
      cloutValues.reduce((s, v) => s + v, 0),
      1
    );
    if (cloutSum !== 100) {
      const maxIdx = cloutValues.indexOf(Math.max(...cloutValues));
      cloutValues[maxIdx] = rn(cloutValues[maxIdx] + (100 - cloutSum), 1);
    }

    const econ = state.economy;
    const salesTax = econ?.salesTax ?? 0.08;
    const pollTax = econ?.pollTax ?? 0.07;
    const landTax = econ?.landTax ?? 0.04;
    const exportDuty = econ?.exportDuty ?? 0.03;
    const doctrine = econ?.doctrine ?? "agrarian";
    const inflation = econ?.inflation ?? 0;
    const affordability = strata?.stapleAffordability ?? 0.85;
    const hasSubsidy = (s: "rural" | "craft" | "trade") => (econ?.subsidies?.[s] ?? 0) >= 4;

    const estates: EstateMetrics[] = ESTATE_IDS.map((id, idx) => {
      const cat = ESTATE_CATALOG[id];
      let approval = 56;
      const tagged: { text: string; score: number }[] = [];
      const addDriver = (score: number, label: string) => {
        approval += score;
        if (Math.abs(score) >= 3) tagged.push({ text: `${score > 0 ? "+" : ""}${Math.round(score)} ${label}`, score });
      };

      if (cat.preferredDoctrines.includes(doctrine)) addDriver(7, t("Doctrine alignment"));

      if (id === "nobility") {
        if (landTax >= 0.16) addDriver(-(landTax - 0.14) * 90, t("High land tax"));
        else if (landTax <= 0.05) addDriver(6, t("Light land tax"));
        if (constitution.executive === "hereditary_monarch" || constitution.executive === "elective_monarch") {
          addDriver(6, t("Monarchist executive"));
        } else if (constitution.executive === "elected_president") {
          addDriver(-5, t("Republican executive"));
        }
        if (constitution.structure === "feudal") addDriver(8, t("Feudal autonomy"));
        if (constitution.franchise === "universal") addDriver(-9, t("Universal suffrage"));
        if (hasSubsidy("rural")) addDriver(5, t("Rural subsidies"));
      } else if (id === "merchants") {
        if (salesTax >= 0.18) addDriver(-(salesTax - 0.16) * 85, t("Heavy sales tax"));
        if (exportDuty >= 0.12) addDriver(-(exportDuty - 0.1) * 75, t("High export duty"));
        if (inflation >= 0.08) addDriver(-Math.min(18, inflation * 90), t("Currency inflation"));
        if (constitution.judiciary === "independent") addDriver(7, t("Independent courts"));
        if (constitution.franchise === "wealth" || constitution.executive === "collective_council") {
          addDriver(7, t("Burgher charter voice"));
        }
        if (hasSubsidy("trade")) addDriver(6, t("Trade subsidies"));
      } else if (id === "clergy") {
        if (courtBudget >= 18) addDriver(6, t("Generous court patronage"));
        else if (courtBudget < 8) addDriver(-7, t("Low court patronage"));
        if (constitution.executive === "supreme_cleric") addDriver(12, t("Sacred rule"));
        if (constitution.judiciary === "estate_clerical") addDriver(6, t("Ecclesiastical courts"));
        if (constitution.judiciary === "independent") addDriver(-6, t("Secular courts"));
        if (religiousUnity >= 0.85) addDriver(5, t("Religious unity"));
        if (relEffects.clergyApprovalMod !== 0) {
          const label = relEffects.isSecular ? t("Secularization backlash") : t("Faith & Doctrines");
          addDriver(relEffects.clergyApprovalMod, label);
        }
      } else if (id === "military") {
        if (milBudget >= 24) addDriver(8, t("High military budget"));
        else if (milBudget < 12) addDriver(-11, t("Underfunded forces"));
        if (econ?.fiscalCrisis) addDriver(-10, t("Fiscal austerity cuts"));
        if (constitution.executive === "military_dictator") addDriver(12, t("Junta authority"));
        if (constitution.franchise === "universal" && constitution.legislature === "parliamentary") {
          addDriver(-4, t("Civilian parliament oversight"));
        }
      } else if (id === "artisans") {
        if (affordability < 0.7) addDriver(-(0.7 - affordability) * 45, t("Expensive staples"));
        else if (affordability >= 0.9) addDriver(6, t("Affordable staples"));
        if (salesTax >= 0.16) addDriver(-(salesTax - 0.14) * 75, t("High sales tax"));
        if (inflation >= 0.08) addDriver(-Math.min(16, inflation * 85), t("Inflation erodes wages"));
        if (constitution.legislature === "parliamentary") addDriver(7, t("Parliamentary representation"));
        if (hasSubsidy("craft")) addDriver(6, t("Craft subsidies"));
      } else if (id === "peasantry") {
        if (affordability < 0.7) addDriver(-(0.7 - affordability) * 55, t("Food affordability stress"));
        else if (affordability >= 0.9) addDriver(6, t("Abundant staples"));
        if (pollTax >= 0.14) addDriver(-(pollTax - 0.12) * 100, t("Heavy poll tax"));
        if (landTax >= 0.18) addDriver(-(landTax - 0.15) * 65, t("Heavy land tax"));
        if (constitution.franchise === "universal" || constitution.legislature === "tribal_assembly") {
          addDriver(8, t("Commons enfranchisement"));
        }
        if (hasSubsidy("rural")) addDriver(5, t("Rural subsidies"));
      }

      const activePrivileges = getEstatePrivileges(id)
        .filter(p => privSet.has(p.id))
        .map(p => p.id);
      for (const pid of activePrivileges) {
        const pDef = PRIVILEGE_CATALOG[pid];
        if (pDef) addDriver(pDef.approvalBonus, pDef.label());
      }
      const privActive = privSet.has(cat.privilegeId) || activePrivileges.length > 0;

      const leadApp = leadEffects.estateApprovalBonus[id] || 0;
      if (leadApp !== 0) addDriver(leadApp, t("Leadership & Cabinet"));

      if (institutionMods.approvalBonus > 0) {
        addDriver(institutionMods.approvalBonus, t("Public Assembly"));
      }
      const regApp = regimeEffects.estateApprovalBonus[id] || 0;
      if (regApp !== 0) addDriver(regApp, t("Regime Policy"));

      const lawApp = lawMods.estateApprovalMod[id] || 0;
      if (lawApp !== 0) addDriver(lawApp, t("Law code alignment"));
      const lawClout = lawMods.estateCloutBonus[id] || 0;
      if (Math.abs(lawClout) >= 3) {
        tagged.push({ text: `${lawClout > 0 ? "+" : ""}${lawClout}% ${t("Statutory clout")}`, score: lawClout });
      }

      if (id === "clergy" && policyDef.clergyApprovalMod) {
        addDriver(policyDef.clergyApprovalMod, policyDef.label());
      } else if (id === "nobility" && policyDef.nobilityApprovalMod) {
        addDriver(policyDef.nobilityApprovalMod, policyDef.label());
      }

      if (activeCrisis && activeCrisis.estate === id) {
        addDriver(-12, activeCrisis.label);
      }

      if (reformPenalty > 0) addDriver(-Math.round(reformPenalty * 0.4), t("Transition turmoil"));

      tagged.sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
      return {
        id,
        label: cat.label(),
        shortLabel: cat.shortLabel(),
        color: cat.color,
        clout: cloutValues[idx],
        approval: Math.round(minmax(approval, 0, 100)),
        privilegeId: cat.privilegeId,
        privilegeActive: privActive,
        activePrivileges,
        drivers: tagged.slice(0, 3).map(d => d.text)
      };
    });

    const parliament = this.buildParliament(constitution, estates, regimeState);

    const courtProvision =
      (econ?.spent?.court || 0) > 0 ? StateOrders.getProvision(state, "court") : minmax(courtBudget / 25, 0, 0.85);
    const milProvision =
      (econ?.spent?.military || 0) > 0
        ? minmax(Military.getUpkeep(stateId) * (override?.milUpkeepScale ?? 1), 0, 1)
        : minmax(milBudget / 25, 0, 0.85);

    let regimePillar = 0;
    if (regime.family === "monarchy") {
      regimePillar = (courtProvision - 0.35) * 26 + (constitution.judiciary === "ruler_prerogative" ? 4 : 7);
    } else if (regime.family === "republic") {
      const coalBonus = parliament.isElected ? (parliament.coalitionSeats - 40) * 0.35 : 4;
      const prosp = acc?.prosperity != null ? (acc.prosperity - 0.35) * 22 : 4;
      regimePillar = coalBonus + prosp - Math.min(10, inflation * 40);
    } else if (regime.family === "theocracy") {
      regimePillar = (religiousUnity - 0.5) * 28 + (courtProvision - 0.3) * 14;
    } else if (regime.family === "military") {
      regimePillar = (milProvision - 0.35) * 24 + (milDensity >= 10 ? 8 : -5);
    } else {
      regimePillar = (1 - Math.min(0.6, admin.overextension)) * 16 + (religiousUnity - 0.5) * 10;
    }
    regimePillar = rn(minmax(regimePillar, -16, 28), 1);

    const weightedApproval = estates.reduce((s, e) => s + (e.clout / 100) * e.approval, 0);
    const factionSupport = rn(minmax((weightedApproval - 50) * 0.42, -20, 20), 1);
    const baseLegitimacy = 44;
    const crisisPenalty = rn(leadEffects.crisisPenalty + (activeCrisis?.legitimacyDrag || 0), 1);
    const totalLegitimacy = Math.round(
      minmax(
        baseLegitimacy +
          regimePillar +
          factionSupport +
          privilegeLegitimacyBonus +
          leadEffects.legitimacyBonus +
          lawMods.legitimacyMod +
          institutionMods.legitimacyMod +
          regimeEffects.legitimacyMod +
          relEffects.legitimacyMod -
          crisisPenalty -
          reformPenalty,
        0,
        100
      )
    );

    const dominantEstate = estates.reduce((best, cur) => (cur.clout > best.clout ? cur : best), estates[0]);
    const provinceUnrest = computeProvinceUnrestList(state, culturalPolicy, affordability, Boolean(econ?.fiscalCrisis));
    const avgUnrest = provinceUnrest.length
      ? Math.round(provinceUnrest.reduce((s, p) => s + p.unrest, 0) / provinceUnrest.length)
      : 0;
    const maxSeparatism = provinceUnrest.length ? Math.max(...provinceUnrest.map(p => p.separatism)) : 0;
    const effectiveTaxEfficiency = this.computeTaxEfficiency(state, constitution, privileges, leadEffects.taxMod);

    if (!this.statesByDynasty) {
      const map = new Map<string, State[]>();
      for (const other of pack.states ?? []) {
        const dyn = other?.i && !other.removed ? other.politics?.ruler?.dynasty : undefined;
        if (!dyn) continue;
        let list = map.get(dyn);
        if (!list) {
          list = [];
          map.set(dyn, list);
        }
        list.push(other);
      }
      this.statesByDynasty = map;
    }
    const sharedDynastyStates: SharedDynastyLink[] = [];
    if (ruler.dynasty) {
      for (const other of this.statesByDynasty.get(ruler.dynasty) ?? []) {
        if (other.i === stateId) continue;
        sharedDynastyStates.push({
          stateId: other.i,
          name: other.fullName || other.name,
          color: other.color || "#999",
          relation: state.diplomacy?.[other.i] || "Neutral"
        });
      }
    }

    if (!this.eventsByState) {
      const evMap = new Map<number, PoliticalEventEntry[]>();
      for (const ev of pack.states?.[0]?.politics?.politicalLog ?? []) {
        let list = evMap.get(ev.stateId);
        if (!list) {
          list = [];
          evMap.set(ev.stateId, list);
        }
        if (list.length < 6) list.push(ev);
      }
      this.eventsByState = evMap;
    }
    const recentEvents = this.eventsByState.get(stateId) ?? [];

    const lawDef = SUCCESSION_LAW_CATALOG[successionLaw];
    const usesElectoralClock = lawDef.usesElections || hasParl;
    const nextElectionMonths = usesElectoralClock
      ? Math.max(0, Math.round(basePolitics.nextElectionMonths ?? lawDef.defaultTermMonths ?? 48))
      : null;

    const snapshot: PoliticsSnapshot = {
      stateId,
      constitution,
      privileges,
      regimeLabel: regime.label(),
      regimeFamily: regime.family,
      stateForm: regime.stateForm,
      legitimacy: {
        total: totalLegitimacy,
        label: getLegitimacyLabel(totalLegitimacy),
        base: baseLegitimacy,
        regimePillar,
        factionSupport,
        privilegeBonus: privilegeLegitimacyBonus,
        leadershipBonus: leadEffects.legitimacyBonus,
        lawBonus: lawMods.legitimacyMod,
        institutionBonus: institutionMods.legitimacyMod,
        regimeMechanicsBonus: regimeEffects.legitimacyMod,
        religionBonus: relEffects.legitimacyMod,
        crisisPenalty,
        reformPenalty: rn(reformPenalty, 1)
      },
      admin,
      estates,
      parliament,
      dominantEstate,
      taxEfficiency: rn(minmax(effectiveTaxEfficiency, 0.6, 1.3), 3),
      courtCostMultiplier: rn(minmax(courtCostMultiplier, 0.65, 1.35), 3),
      corruptionModifier: rn(corruptionModifier, 1),
      lawCorruptionMod: rn(lawMods.corruptionMod, 1),
      avgApproval: Math.round(weightedApproval),
      ruler,
      heir,
      successionLaw,
      successionLabel: lawDef.label(),
      nextElectionMonths,
      successionCrisis,
      cabinet,
      headOfGovernment,
      rulerChronicle,
      institutions,
      institutionMods,
      regimeState,
      sharedDynastyStates,
      recentEvents,
      culturalPolicy,
      culturalPolicyLabel: policyDef.label(),
      diversityUnrestMult: policyDef.diversityPenaltyMult,
      activeCrisis,
      provinceUnrest,
      avgUnrest,
      maxSeparatism,
      allowSecessions: this.isAllowSecessions()
    };

    return snapshot;
  }

  previewFiscalImpact(
    stateId: number,
    draft: {
      doctrine?: State["economy"]["doctrine"];
      salesTax: number;
      landTax: number;
      exportDuty: number;
      pollTax: number;
      budget: State["economy"]["budget"];
      subsidies: State["economy"]["subsidies"];
      mintingRate: number;
    }
  ): FiscalPoliticsPreview | null {
    const state = pack.states?.[stateId];
    if (!state?.i || state.removed || !state.politics?.constitution) return null;
    const baseline = this.analyze(stateId);
    if (!baseline) return null;

    const curSpent = state.economy.spent;
    const courtScale =
      state.economy.budget.court > 0
        ? draft.budget.court / state.economy.budget.court
        : draft.budget.court > 0
          ? 1.5
          : 1;
    const milScale =
      state.economy.budget.military > 0
        ? draft.budget.military / state.economy.budget.military
        : draft.budget.military > 0
          ? 1.4
          : 1;

    const draftState: State = {
      ...state,
      economy: {
        ...state.economy,
        doctrine: draft.doctrine ?? state.economy.doctrine,
        salesTax: draft.salesTax,
        landTax: draft.landTax,
        exportDuty: draft.exportDuty,
        pollTax: draft.pollTax,
        budget: { ...draft.budget },
        subsidies: {
          rural: draft.subsidies?.rural ?? 0,
          craft: draft.subsidies?.craft ?? 0,
          trade: draft.subsidies?.trade ?? 0
        },
        mintingRate: draft.mintingRate,
        spent: {
          ...curSpent,
          court: curSpent ? rn((curSpent.court || 0) * courtScale, 2) : 0,
          military: curSpent ? rn((curSpent.military || 0) * milScale, 2) : 0
        }
      }
    };

    const projected = this.analyzeState(draftState, {
      constitution: baseline.constitution,
      privileges: baseline.privileges,
      reformPenalty: state.politics.reformPenalty || 0,
      milUpkeepScale: milScale
    });

    const baseById = new Map(baseline.estates.map(e => [e.id, e]));
    const estateDeltas = projected.estates.map(e => {
      const prev = baseById.get(e.id)?.approval ?? e.approval;
      return {
        id: e.id,
        shortLabel: e.shortLabel,
        baseline: prev,
        projected: e.approval,
        delta: Math.round(e.approval - prev)
      };
    });

    const projMil = projected.estates.find(e => e.id === "military")?.approval ?? 50;
    const projArt = projected.estates.find(e => e.id === "artisans")?.approval ?? 50;
    const projMer = projected.estates.find(e => e.id === "merchants")?.approval ?? 50;
    const projPea = projected.estates.find(e => e.id === "peasantry")?.approval ?? 50;

    let crisisWarning: string | null = null;
    if (projMil < 36 && (projected.legitimacy.total < 42 || state.economy.fiscalCrisis)) {
      crisisWarning = t("Military Coup risk");
    } else if ((projArt < 38 || projMer < 38) && projected.constitution.legislature === "none") {
      crisisWarning = t("Guild Uprising risk");
    } else if (projPea < 42) {
      crisisWarning = t("Bread Riots / Rural Unrest risk");
    }

    return {
      baselineLegitimacy: baseline.legitimacy.total,
      projectedLegitimacy: projected.legitimacy.total,
      legitimacyDelta: projected.legitimacy.total - baseline.legitimacy.total,
      avgApprovalDelta: projected.avgApproval - baseline.avgApproval,
      estateDeltas,
      crisisWarning
    };
  }

  previewReform(
    stateId: number,
    draftConstitution: Constitution,
    draftPrivileges: PrivilegeId[],
    mode: PoliticalEditMode = this.getEditMode()
  ): ReformPreview | null {
    const current = this.analyze(stateId);
    const state = pack.states?.[stateId];
    if (!current || !state) return null;

    const cleanDraft = cloneConstitution(draftConstitution);
    const cleanPrivs = sanitizePrivileges(draftPrivileges);
    const distance = computeConstitutionalDistance(current.constitution, cleanDraft);

    const curPrivSet = new Set(current.privileges);
    const draftPrivSet = new Set(cleanPrivs);
    let privChanges = 0;
    for (const id of PRIVILEGE_IDS) if (curPrivSet.has(id) !== draftPrivSet.has(id)) privChanges++;

    const transitionPenalty = mode === "reform" ? Math.min(24, Math.round(distance * 5 + privChanges * 2.5)) : 0;
    const projectedPenalty =
      mode === "reform" ? Math.min(30, (state.politics?.reformPenalty || 0) + transitionPenalty) : 0;

    const projected = this.analyze(stateId, {
      constitution: cleanDraft,
      privileges: cleanPrivs,
      reformPenalty: projectedPenalty
    });
    if (!projected) return null;

    const baseStability = Stability.get(stateId);
    const legDelta = projected.legitimacy.total - current.legitimacy.total;
    const corrDelta = rn(projected.corruptionModifier - current.corruptionModifier, 1);
    const remDelta = projected.admin.remotenessMultiplier - current.admin.remotenessMultiplier;

    let stabilityDeltaPts = rn((legDelta / 50) * 14, 1);
    if (baseStability?.parts) {
      const curRemoteness = baseStability.parts.remoteness;
      const curRatio = Math.max(0.5, current.admin.remotenessMultiplier);
      const nextRemoteness = curRemoteness * (projected.admin.remotenessMultiplier / curRatio);
      stabilityDeltaPts += rn((nextRemoteness - curRemoteness) * 100 - corrDelta * 0.25, 1);
    } else {
      stabilityDeltaPts += rn(-remDelta * 10 - corrDelta * 0.25, 1);
    }

    const estateDeltas = Object.fromEntries(
      ESTATE_IDS.map(id => {
        const cEst = current.estates.find(e => e.id === id)!;
        const pEst = projected.estates.find(e => e.id === id)!;
        return [id, { clout: rn(pEst.clout - cEst.clout, 1), approval: pEst.approval - cEst.approval }];
      })
    ) as ReformPreview["deltas"]["estates"];

    return {
      mode,
      distance: rn(distance, 1),
      transitionPenalty,
      current,
      projected,
      deltas: {
        legitimacy: legDelta,
        stability: rn(stabilityDeltaPts, 1),
        corruption: corrDelta,
        taxYieldPct: rn((projected.taxEfficiency - current.taxEfficiency) * 100, 1),
        avgApproval: projected.avgApproval - current.avgApproval,
        adminRatio: rn(projected.admin.ratio - current.admin.ratio, 2),
        estates: estateDeltas
      }
    };
  }

  applyReform(
    stateId: number,
    draftConstitution: Constitution,
    draftPrivileges: PrivilegeId[],
    mode: PoliticalEditMode = this.getEditMode()
  ): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed) return null;

    const preview = this.previewReform(stateId, draftConstitution, draftPrivileges, mode);
    const cleanDraft = cloneConstitution(draftConstitution);
    const cleanPrivs = sanitizePrivileges(draftPrivileges);

    const prevPenalty = state.politics?.reformPenalty || 0;
    const nextPenalty = mode === "reform" ? Math.min(30, prevPenalty + (preview?.transitionPenalty || 0)) : 0;

    const prevPol = state.politics;
    const execChanged = prevPol?.constitution?.executive !== cleanDraft.executive;
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rng = Alea(`${mapSeed}-reform-${stateId}-${cleanDraft.executive}`);
    const leadFallback = !prevPol?.ruler || !prevPol?.cabinet ? generateLeadership(state, cleanDraft, rng) : null;
    const prevRuler = prevPol?.ruler ?? leadFallback!.ruler!;
    const ruler: Ruler = { ...prevRuler, title: pickRulerTitle(cleanDraft, state.formName) };
    const successionLaw = execChanged
      ? pickDefaultSuccessionLaw(cleanDraft)
      : (prevPol?.successionLaw ?? pickDefaultSuccessionLaw(cleanDraft));
    const lawDef = SUCCESSION_LAW_CATALOG[successionLaw];

    const heir = lawDef.usesHeir
      ? (prevPol?.heir ?? {
          name: generatePersonName(state.culture || 0, rng),
          dynasty: ruler.dynasty || generateDynastyName(state.culture || 0, rng),
          age: Math.max(5, Math.floor(ruler.age - 22)),
          traits: pickDistinctTraits(rng, 1),
          claimStrength: 70
        })
      : null;

    const hasParl = hasParliamentaryExecutive(cleanDraft);
    const usesElectoralClock = lawDef.usesElections || hasParl;
    const termMonths = usesElectoralClock ? (prevPol?.termMonths ?? lawDef.defaultTermMonths ?? 48) : undefined;
    const nextElectionMonths = usesElectoralClock ? (prevPol?.nextElectionMonths ?? termMonths) : undefined;
    const headOfGovernment = hasParl
      ? (prevPol?.headOfGovernment ?? createHeadOfGovernment(state, cleanDraft, rng))
      : null;

    state.politics = {
      constitution: cleanDraft,
      privileges: cleanPrivs,
      reformPenalty: nextPenalty,
      ruler,
      heir,
      successionLaw,
      termMonths,
      nextElectionMonths,
      successionCrisis: prevPol?.successionCrisis ?? null,
      cabinet: prevPol?.cabinet ?? leadFallback!.cabinet!,
      headOfGovernment,
      rulerChronicle: prevPol?.rulerChronicle ?? [],
      institutions: prevPol?.institutions ?? createEmptyInstitutions(),
      regimeState: getNormalizedRegimeState(state, cleanDraft),
      culturalPolicy: prevPol?.culturalPolicy ?? pickDefaultCulturalPolicy(cleanDraft),
      autonomousProvinces: prevPol?.autonomousProvinces ?? [],
      macroRegions: prevPol?.macroRegions,
      provinceSeparatism: prevPol?.provinceSeparatism ?? {},
      activeCrisis: prevPol?.activeCrisis ?? null,
      laws: prevPol?.laws,
      activeBill: prevPol?.activeBill ?? null,
      lawDemands: prevPol?.lawDemands,
      lawPushCount: prevPol?.lawPushCount
    };
    Laws.backfillState(state);
    state.form = synthesizeRegime(cleanDraft).stateForm;

    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  appointMinister(stateId: number, role: CabinetRoleId, estateId: EstateId): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed) return null;
    if (!state.politics?.constitution) state.politics = this.generateForState(state);

    const pol = state.politics;
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const counter = (pack.states?.[0]?.economy?.simCycle || 0) + (pol.cabinet?.length || 0);
    const rng = Alea(`${mapSeed}-minister-${stateId}-${role}-${estateId}-${counter}-${Math.random()}`);
    const nextMinister = createMinister(state, role, estateId, rng);
    const prev = pol.cabinet ?? [];
    const exists = prev.some(m => m.role === role);
    pol.cabinet = exists ? prev.map(m => (m.role === role ? nextMinister : m)) : [...prev, nextMinister];

    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  setSuccessionLaw(stateId: number, law: SuccessionLawId): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed || !SUCCESSION_LAW_CATALOG[law]) return null;
    if (!state.politics?.constitution) state.politics = this.generateForState(state);

    const pol = state.politics;
    pol.successionLaw = law;
    const lawDef = SUCCESSION_LAW_CATALOG[law];
    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rng = Alea(`${mapSeed}-law-${stateId}-${law}`);

    if (lawDef.usesHeir && !pol.heir) {
      const dynasty = pol.ruler?.dynasty || generateDynastyName(state.culture || 0, rng);
      pol.heir = {
        name: generatePersonName(state.culture || 0, rng),
        dynasty,
        age: Math.max(5, Math.floor((pol.ruler?.age || 35) - 21)),
        traits: pickDistinctTraits(rng, 1),
        claimStrength: 72
      };
    } else if (!lawDef.usesHeir) {
      pol.heir = null;
    }

    if (lawDef.usesElections) {
      pol.termMonths = pol.termMonths || lawDef.defaultTermMonths || 48;
      pol.nextElectionMonths = pol.nextElectionMonths ?? pol.termMonths;
    } else {
      delete pol.termMonths;
      delete pol.nextElectionMonths;
    }

    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  setCulturalPolicy(stateId: number, policy: CulturalPolicyId): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed || !CULTURAL_POLICY_CATALOG[policy]) return null;
    if (!state.politics?.constitution) state.politics = this.generateForState(state);
    state.politics.culturalPolicy = policy;
    if (state.politics.laws) {
      state.politics.laws.citizenship = culturalPolicyToCitizenship(policy);
    }
    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  toggleProvinceAutonomy(stateId: number, provinceId: number): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[provinceId];
    if (!stateId || !state || state.removed || !prov?.i || prov.removed || prov.state !== stateId) return null;
    if (!state.politics?.constitution) state.politics = this.generateForState(state);

    const capProvId = state.capital ? pack.cells?.province?.[pack.burgs?.[state.capital]?.cell ?? -1] || 0 : 0;
    if (provinceId === capProvId) return this.analyze(stateId);

    const cur = new Set(state.politics.autonomousProvinces ?? []);
    const isCurrentlyAuto = cur.has(provinceId) || prov.status === "autonomous_territory";
    Autonomy.setProvinceStatus(stateId, provinceId, isCurrentlyAuto ? "integrated" : "autonomous_territory", "instant");

    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  suppressUnrest(stateId: number, provinceId: number): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed) return null;
    if (!state.politics?.constitution) state.politics = this.generateForState(state);
    state.politics.provinceSeparatism ??= {};
    const prev = state.politics.provinceSeparatism[provinceId] || 0;
    state.politics.provinceSeparatism[provinceId] = Math.max(0, rn(prev - 25, 1));
    if ((state.economy.treasuryReserve || 0) > 15) {
      state.economy.treasuryReserve = rn((state.economy.treasuryReserve || 0) - 15, 2);
    }
    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  resolveCrisis(stateId: number): PoliticsSnapshot | null {
    const state = pack.states?.[stateId];
    if (!stateId || !state || state.removed || !state.politics?.activeCrisis) return null;
    state.politics.activeCrisis = null;
    state.politics.reformPenalty = Math.min(30, (state.politics.reformPenalty || 0) + 6);
    this.clearCache();
    Pack.markChanged();
    return this.analyze(stateId);
  }

  upgradeInstitution(stateId: number, instId: InstitutionId) {
    const res = upgradeInstitution(stateId, instId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  dismissMinister(stateId: number, role: CabinetRoleId, purge = false) {
    const res = dismissMinister(stateId, role, purge, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  disinheritHeir(stateId: number) {
    const res = disinheritHeir(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  promoteGovernorToCabinet(stateId: number, regionId: string, role: CabinetRoleId) {
    const res = promoteGovernorToCabinet(stateId, regionId, role, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  adjustCrownAuthority(stateId: number, delta: number) {
    const res = adjustCrownAuthority(stateId, delta, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  abdicateRuler(stateId: number) {
    const res = abdicateRuler(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  designateHeir(stateId: number, estateId: EstateId = "nobility") {
    const res = designateHeir(stateId, estateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  callSnapElection(stateId: number) {
    const snap = this.analyze(stateId);
    const res = callSnapElection(
      stateId,
      snap?.parliament,
      snap?.legitimacy.total ?? 50,
      snap?.avgUnrest ?? 20,
      this.getEditMode()
    );
    if (res.ok) this.clearCache();
    return res;
  }

  holdNoConfidenceVote(stateId: number) {
    const snap = this.analyze(stateId);
    const res = holdNoConfidenceVote(stateId, snap?.parliament, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  toggleEmergencyPowers(stateId: number, invoke: boolean) {
    const res = toggleEmergencyPowers(stateId, invoke, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  setReligiousDecree(stateId: number, decree: ReligiousDecreeId) {
    const res = setReligiousDecree(stateId, decree);
    if (res.ok) this.clearCache();
    return res;
  }

  conveneClericalConclave(stateId: number) {
    const res = conveneClericalConclave(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  setMartialDecree(stateId: number, decree: MartialDecreeId) {
    const res = setMartialDecree(stateId, decree);
    if (res.ok) this.clearCache();
    return res;
  }

  rallyOfficerCorps(stateId: number) {
    const res = rallyOfficerCorps(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  transitionToCivilianRule(stateId: number) {
    const res = transitionToCivilianRule(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  holdKurultai(stateId: number) {
    const res = holdKurultai(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  advanceSedentarization(stateId: number) {
    const res = advanceSedentarization(stateId, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  completeSedentarization(stateId: number, target: "monarchy" | "republic") {
    const res = completeSedentarization(stateId, target, this.getEditMode());
    if (res.ok) this.clearCache();
    return res;
  }

  advanceCycle(
    months: number,
    nextCycle: number,
    rng: () => number = Math.random
  ): { events: PoliticalEventEntry[]; crises: number[]; secessions: SecessionRecord[] } {
    if (months <= 0) return { events: [], crises: [], secessions: [] };
    const leadEvents = advancePoliticalCycle(
      months,
      nextCycle,
      rng,
      sId => this.analyze(sId)?.legitimacy.total ?? 50,
      sId => {
        const snap = this.analyze(sId);
        if (!snap?.estates.length) return "nobility";
        return snap.estates.reduce((low, cur) => (cur.approval < low.approval ? cur : low), snap.estates[0]).id;
      },
      (sId, eId) => this.analyze(sId)?.estates.find(e => e.id === eId)?.approval ?? 55
    );
    this.clearCache();
    Autonomy.advanceCycle(months);

    const unrestRes = advanceUnrestAndCrises(
      months,
      nextCycle,
      rng,
      sId => this.analyze(sId),
      (state, constitution) => {
        const prevRuler = state.politics?.ruler;
        if (prevRuler && state.politics) {
          recordRulerChronicle(state.politics, {
            name: prevRuler.name,
            title: prevRuler.title,
            dynasty: prevRuler.dynasty,
            role: "ruler",
            startedCycle: Math.max(0, nextCycle - Math.max(1, Math.round(prevRuler.tenureMonths))),
            endedCycle: nextCycle,
            reignYears: rn(prevRuler.tenureMonths / 12, 1),
            causeOfEnd: "deposed"
          });
        }
        constitution.executive = "military_dictator";
        state.form = synthesizeRegime(constitution).stateForm;
        state.politics!.reformPenalty = Math.min(30, (state.politics!.reformPenalty || 0) + 10);
      },
      (state, constitution) => {
        constitution.legislature = "parliamentary";
        constitution.franchise = "wealth";
        state.form = synthesizeRegime(constitution).stateForm;
        state.politics!.reformPenalty = Math.min(30, (state.politics!.reformPenalty || 0) + 12);
      }
    );

    const lawEvents = Laws.advanceCycle(months, nextCycle, rng, sId => this.analyze(sId)?.estates);
    const regionRes = Regions.advanceCycle(months, nextCycle, rng);
    const activeWars = pack.states?.[0]?.worldDiplomacy?.wars ?? [];
    const warHist = pack.states?.[0]?.worldDiplomacy?.warHistory ?? [];
    const regimeEvents = advanceRegimeMechanicsCycle(months, nextCycle, rng, sId => {
      const snap = this.analyze(sId);
      const atWar = activeWars.some(w => w.attackers.includes(sId) || w.defenders.includes(sId));
      const lostWarRecently = warHist.some(
        w =>
          w.endedCycle >= nextCycle - 6 &&
          ((w.outcome === "attackers" && w.defenders.includes(sId)) ||
            (w.outcome === "defenders" && w.attackers.includes(sId)))
      );
      return {
        legit: snap?.legitimacy.total ?? 50,
        unrest: snap?.avgUnrest ?? 20,
        parliament: snap?.parliament,
        atWar,
        lostWarRecently
      };
    });
    const mergedEvents = [...unrestRes.events, ...lawEvents, ...regionRes.events, ...regimeEvents];

    if (mergedEvents.length && pack.states?.[0]?.politics) {
      pack.states[0].politics.politicalLog ??= [];
      pack.states[0].politics.politicalLog.unshift(...mergedEvents);
      if (pack.states[0].politics.politicalLog.length > 40) {
        pack.states[0].politics.politicalLog = pack.states[0].politics.politicalLog.slice(0, 40);
      }
    }

    this.clearCache();

    // Record world political trend snapshot on state 0 root
    const polRoot = pack.states?.[0]?.politics;
    if (polRoot) {
      const living = (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed));
      let sumLegit = 0;
      let sumUnrest = 0;
      let activeCrises = 0;
      for (const s of living) {
        const snap = this.analyze(s.i);
        if (!snap) continue;
        sumLegit += snap.legitimacy.total;
        sumUnrest += snap.avgUnrest;
        if (snap.activeCrisis || snap.successionCrisis?.active) activeCrises++;
      }
      const prevHist = polRoot.worldHistory ?? [];
      const prevSec = prevHist.length ? prevHist[prevHist.length - 1].secessionsTotal : 0;
      polRoot.worldHistory = [
        ...prevHist,
        {
          cycle: nextCycle,
          avgLegitimacy: living.length ? rn(sumLegit / living.length, 1) : 0,
          avgUnrest: living.length ? rn(sumUnrest / living.length, 1) : 0,
          activeCrises,
          stateCount: living.length,
          secessionsTotal: prevSec + unrestRes.secessions.length
        }
      ].slice(-24);
    }

    return {
      events: [...leadEvents, ...mergedEvents],
      crises: unrestRes.crises,
      secessions: unrestRes.secessions
    };
  }

  decayTransitionPenalties(months: number): void {
    if (months <= 0) return;
    const drop = months * 3;
    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed || !state.politics?.reformPenalty) continue;
      state.politics.reformPenalty = Math.max(0, rn(state.politics.reformPenalty - drop, 1));
    }
    this.clearCache();
  }

  private buildParliament(
    constitution: Constitution,
    estates: EstateMetrics[],
    regimeState?: RegimeMechanicsState
  ): ParliamentMetrics {
    const isElected = constitution.legislature === "parliamentary" || constitution.legislature === "oligarchic_senate";
    const chamberLabel = getPillarOption("legislature", constitution.legislature).label();
    if (!isElected) {
      return { isElected: false, chamberLabel, totalSeats: 0, coalitionSeats: 0, parties: [] };
    }

    const cloutById = new Map(estates.map(e => [e.id, e.clout]));
    const franchise = constitution.franchise;

    const estateMultiplier: Record<EstateId, number> = {
      nobility: franchise === "landed" ? 1.55 : franchise === "wealth" ? 0.95 : franchise === "universal" ? 0.65 : 1.1,
      merchants: franchise === "wealth" ? 1.5 : franchise === "landed" ? 0.85 : franchise === "universal" ? 0.9 : 1,
      clergy: franchise === "landed" ? 1.15 : franchise === "universal" ? 0.75 : 1,
      military: constitution.executive === "military_dictator" ? 1.6 : franchise === "universal" ? 0.7 : 0.95,
      artisans: franchise === "universal" ? 1.45 : franchise === "wealth" ? 1.2 : 0.75,
      peasantry: franchise === "universal" ? 1.65 : franchise === "landed" ? 0.55 : 0.7
    };

    const swings = regimeState?.electionSeatSwings;
    const rawScores = new Map<PartyId, number>();
    let totalRaw = 0;
    for (const pid of PARTY_IDS) {
      const party = PARTY_CATALOG[pid];
      const [primary, secondary] = party.estates;
      const pScore = (cloutById.get(primary) || 0) * estateMultiplier[primary];
      const sScore = (cloutById.get(secondary) || 0) * estateMultiplier[secondary] * 0.55;
      const swingFactor = swings?.[pid] ? Math.max(0.25, 1 + swings[pid]! / 45) : 1;
      const val = (pScore + sScore) * swingFactor;
      rawScores.set(pid, val);
      totalRaw += val;
    }

    const eligible = PARTY_IDS.filter(pid => totalRaw > 0 && ((rawScores.get(pid) || 0) / totalRaw) * 100 >= 4);
    const activeIds = eligible.length ? eligible : [PARTY_IDS[0]];
    const activeSum = Math.max(
      1,
      activeIds.reduce((s, pid) => s + (rawScores.get(pid) || 0), 0)
    );

    const exact = activeIds.map(pid => ((rawScores.get(pid) || 0) / activeSum) * 100);
    const floors = exact.map(v => Math.floor(v));
    const remainder = 100 - floors.reduce((s, v) => s + v, 0);
    const order = activeIds.map((_, idx) => ({ idx, frac: exact[idx] - floors[idx] })).sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < remainder; i++) floors[order[i % order.length].idx]++;

    const seats: PartySeat[] = activeIds
      .map((pid, idx) => {
        const cat = PARTY_CATALOG[pid];
        return {
          id: pid,
          label: cat.label(),
          color: cat.color,
          seats: floors[idx],
          share: floors[idx],
          inCoalition: false,
          leadEstate: cat.estates[0]
        };
      })
      .filter(p => p.seats > 0)
      .sort((a, b) => b.seats - a.seats);

    if (seats.length) {
      const savedCoalition = regimeState?.coalitionParties?.length ? new Set(regimeState.coalitionParties) : null;
      if (savedCoalition && seats.some(s => savedCoalition.has(s.id))) {
        let coalSeats = 0;
        for (const s of seats) {
          if (savedCoalition.has(s.id)) {
            s.inCoalition = true;
            coalSeats += s.seats;
          }
        }
        return { isElected: true, chamberLabel, totalSeats: 100, coalitionSeats: coalSeats, parties: seats };
      }

      const chosen = new Set<PartyId>([seats[0].id]);
      let coalSeats = seats[0].seats;
      seats[0].inCoalition = true;
      const leadAllies = PARTY_CATALOG[seats[0].id].allies;
      for (const allyId of leadAllies) {
        if (coalSeats >= 51) break;
        const allySeat = seats.find(s => s.id === allyId && !chosen.has(s.id));
        if (allySeat) {
          chosen.add(allySeat.id);
          allySeat.inCoalition = true;
          coalSeats += allySeat.seats;
        }
      }
      return { isElected: true, chamberLabel, totalSeats: 100, coalitionSeats: coalSeats, parties: seats };
    }

    return { isElected: true, chamberLabel, totalSeats: 100, coalitionSeats: 0, parties: [] };
  }
}

export const Politics = new PoliticsModule();

Laws.registerHooks(
  sId => Politics.analyze(sId)?.estates,
  () => {
    Politics.clearCache();
  },
  sId => Politics.analyze(sId)?.parliament
);
