import Alea from "alea";
import { LAW_CATEGORIES, LAW_CATEGORY_IDS } from "@/data/laws";
import {
  ESTATE_CATALOG,
  MARTIAL_DECREE_CATALOG,
  PARTY_CATALOG,
  PARTY_IDS,
  pickDefaultSuccessionLaw,
  pickRulerTitle,
  RELIGIOUS_DECREE_CATALOG,
  SUCCESSION_LAW_CATALOG,
  synthesizeRegime
} from "@/data/politics";
import { Pack } from "@/model/graph/pack-generator";
import { Laws } from "@/model/political/laws";
import {
  appendLeadershipLog,
  createHeadOfGovernment,
  generateDynastyName,
  generatePersonName,
  hasParliamentaryExecutive,
  pickDistinctTraits,
  recordRulerChronicle
} from "@/model/political/leadership";
import type { State } from "@/model/political/states-generator";
import type {
  Constitution,
  EstateId,
  MartialDecreeId,
  ParliamentMetrics,
  PartyId,
  PoliticalEditMode,
  PoliticalEventEntry,
  RegimeMechanicsState,
  ReligiousDecreeId,
  RulerEndCause
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type RegimeMechanicsEffects = {
  legitimacyMod: number;
  taxMod: number;
  corruptionMod: number;
  adminCapMod: number;
  unrestMod: number;
  autonomyTargetShift: number;
  courtCostMod: number;
  estateCloutBonus: Record<EstateId, number>;
  estateApprovalBonus: Record<EstateId, number>;
};

function emptyEstates(): Record<EstateId, number> {
  return { nobility: 0, merchants: 0, clergy: 0, military: 0, artisans: 0, peasantry: 0 };
}

function getCycle(): number {
  if (typeof pack === "undefined") return 0;
  return pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;
}

export function getNormalizedRegimeState(state: State | undefined, constitution?: Constitution): RegimeMechanicsState {
  const c = constitution ?? state?.politics?.constitution;
  const raw = state?.politics?.regimeState ?? {};
  const family = c ? synthesizeRegime(c).family : "monarchy";
  const hasParl = c ? hasParliamentaryExecutive(c) : false;

  const out: RegimeMechanicsState = { ...raw };
  if (family === "monarchy") {
    const baseAuth = c?.structure === "feudal" ? 35 : c?.legislature === "none" ? 72 : 52;
    out.crownAuthority = Math.round(minmax(raw.crownAuthority ?? baseAuth, 0, 100));
  }
  if (family === "republic" || hasParl) {
    out.emergencyPowers = Math.round(minmax(raw.emergencyPowers ?? 0, 0, 100));
  }
  if (family === "theocracy") {
    out.religiousFervor = Math.round(minmax(raw.religiousFervor ?? 64, 0, 100));
    out.activeReligiousDecree = raw.activeReligiousDecree ?? "none";
  }
  if (family === "military") {
    out.officerCohesion = Math.round(minmax(raw.officerCohesion ?? 68, 0, 100));
    out.civilianTransitionPressure = Math.round(minmax(raw.civilianTransitionPressure ?? 18, 0, 100));
    out.activeMartialDecree = raw.activeMartialDecree ?? "none";
  }
  if (family === "tribal") {
    out.clanLoyalty = Math.round(minmax(raw.clanLoyalty ?? 64, 0, 100));
    out.sedentarization = Math.round(minmax(raw.sedentarization ?? 22, 0, 100));
  }
  return out;
}

export function ensureRegimeState(state: State, constitution?: Constitution): RegimeMechanicsState {
  state.politics ??= {
    constitution: constitution ?? {
      executive: "hereditary_monarch",
      legislature: "none",
      judiciary: "ruler_prerogative",
      franchise: "none",
      structure: "unitary"
    },
    privileges: []
  };
  const norm = getNormalizedRegimeState(state, constitution ?? state.politics.constitution);
  state.politics.regimeState = norm;
  return norm;
}

export function computeRegimeMechanicsEffects(
  state: State | undefined,
  constitution?: Constitution
): RegimeMechanicsEffects {
  const c = constitution ?? state?.politics?.constitution;
  const estateCloutBonus = emptyEstates();
  const estateApprovalBonus = emptyEstates();
  if (!state || !c) {
    return {
      legitimacyMod: 0,
      taxMod: 0,
      corruptionMod: 0,
      adminCapMod: 0,
      unrestMod: 0,
      autonomyTargetShift: 0,
      courtCostMod: 0,
      estateCloutBonus,
      estateApprovalBonus
    };
  }

  const rs = getNormalizedRegimeState(state, c);
  const family = synthesizeRegime(c).family;
  const hasParl = hasParliamentaryExecutive(c);

  let legitimacyMod = 0;
  let taxMod = 0;
  let corruptionMod = 0;
  let adminCapMod = 0;
  let unrestMod = 0;
  let autonomyTargetShift = 0;
  let courtCostMod = 0;

  if (family === "monarchy") {
    const auth = rs.crownAuthority ?? 52;
    const delta = (auth - 50) / 50; // -1..+1
    taxMod += rn(delta * 0.05, 3);
    adminCapMod += Math.round(delta * 6);
    autonomyTargetShift += Math.round(-delta * 10);
    estateCloutBonus.nobility += Math.round(-delta * 6);
    estateApprovalBonus.nobility += Math.round(-delta * 8);
    if (auth >= 70) {
      legitimacyMod += 3;
      unrestMod += 2;
    } else if (auth <= 30) {
      unrestMod -= 2;
    }
  }

  if (family === "republic" || hasParl) {
    const ep = rs.emergencyPowers ?? 0;
    if (ep > 0) {
      const high = ep / 100;
      unrestMod -= Math.round(high * 7);
      adminCapMod += Math.round(high * 5);
      if (ep > 25) {
        legitimacyMod -= rn((ep - 25) * 0.14, 1);
        estateApprovalBonus.merchants -= Math.round((ep - 25) * 0.15);
        estateApprovalBonus.artisans -= Math.round((ep - 25) * 0.15);
      }
    }
    const gov = state.politics?.headOfGovernment;
    if (gov) {
      legitimacyMod += rn(minmax((gov.confidence - 55) * 0.1, -5, 4), 1);
    }
  }

  if (family === "theocracy") {
    const fervor = rs.religiousFervor ?? 64;
    legitimacyMod += rn(minmax((fervor - 50) * 0.14, -7, 7), 1);
    estateApprovalBonus.clergy += Math.round((fervor - 50) * 0.2);
    const dec = rs.activeReligiousDecree ?? "none";
    if (dec === "inquisition") {
      unrestMod -= 6;
      estateApprovalBonus.clergy += 5;
      estateApprovalBonus.merchants -= 4;
      estateApprovalBonus.artisans -= 4;
      courtCostMod += 0.04;
    } else if (dec === "charitable_tithes") {
      unrestMod -= 4;
      taxMod -= 0.03;
      estateApprovalBonus.peasantry += 6;
    } else if (dec === "crusade_zeal") {
      legitimacyMod += 4;
      unrestMod += 4;
      estateApprovalBonus.clergy += 6;
      estateApprovalBonus.military += 6;
    } else if (dec === "ecumenical_council") {
      legitimacyMod += 5;
      unrestMod -= 3;
      estateApprovalBonus.clergy += 4;
      estateApprovalBonus.merchants += 4;
    }
  }

  if (family === "military") {
    const coh = rs.officerCohesion ?? 68;
    legitimacyMod += rn(minmax((coh - 50) * 0.18, -9, 7), 1);
    estateApprovalBonus.military += Math.round((coh - 50) * 0.22);
    if (coh < 35) corruptionMod += 4;
    if ((rs.civilianTransitionPressure ?? 0) >= 65) {
      legitimacyMod -= 4;
      unrestMod += 3;
    }
    const dec = rs.activeMartialDecree ?? "none";
    if (dec === "curfew") {
      unrestMod -= 7;
      taxMod -= 0.03;
      estateApprovalBonus.artisans -= 5;
    } else if (dec === "conscription_drive") {
      legitimacyMod += 3;
      unrestMod += 4;
      estateApprovalBonus.military += 6;
    } else if (dec === "junta_requisition") {
      taxMod += 0.06;
      unrestMod += 5;
      estateApprovalBonus.merchants -= 6;
      estateApprovalBonus.peasantry -= 6;
    }
  }

  if (family === "tribal") {
    const clan = rs.clanLoyalty ?? 64;
    const sed = rs.sedentarization ?? 22;
    legitimacyMod += rn(minmax((clan - 50) * 0.16, -8, 6), 1);
    if (clan < 35) unrestMod += 5;
    adminCapMod += Math.round((sed / 100) * 14);
    taxMod += rn((sed / 100) * 0.08, 3);
    estateApprovalBonus.peasantry += Math.round((clan - 50) * 0.12);
    if (sed > 60) estateApprovalBonus.nobility -= Math.round((sed - 60) * 0.15);
  }

  return {
    legitimacyMod: rn(legitimacyMod, 1),
    taxMod: rn(taxMod, 3),
    corruptionMod: rn(corruptionMod, 1),
    adminCapMod,
    unrestMod,
    autonomyTargetShift,
    courtCostMod: rn(courtCostMod, 3),
    estateCloutBonus,
    estateApprovalBonus
  };
}

export function adjustCrownAuthority(
  stateId: number,
  delta: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; crownAuthority?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "monarchy") {
    return { ok: false, reason: t("Crown Authority applies only to monarchies.") };
  }
  const rs = ensureRegimeState(state);
  const next = Math.round(minmax((rs.crownAuthority ?? 52) + delta, 0, 100));
  if (next === rs.crownAuthority) return { ok: false, reason: t("Crown Authority already at boundary.") };
  rs.crownAuthority = next;
  if (mode !== "instant") {
    pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + (delta > 0 ? 3 : 2));
  }
  Pack.markChanged();
  return { ok: true, crownAuthority: next };
}

export function abdicateRuler(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; newRulerName?: string; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution || !pol.ruler) {
    return { ok: false, reason: t("Invalid state.") };
  }
  const lawId = pol.successionLaw ?? pickDefaultSuccessionLaw(pol.constitution);
  const lawDef = SUCCESSION_LAW_CATALOG[lawId];
  if (lawDef.usesElections) {
    return { ok: false, reason: t("Term-elected presidents leave office via elections.") };
  }

  const cycle = getCycle();
  const prev = pol.ruler;
  recordRulerChronicle(pol, {
    name: prev.name,
    title: prev.title,
    dynasty: prev.dynasty,
    role: "ruler",
    startedCycle: Math.max(0, cycle - Math.max(1, Math.round(prev.tenureMonths))),
    endedCycle: cycle,
    reignYears: rn(prev.tenureMonths / 12, 1),
    causeOfEnd: "abdicated"
  });

  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-abdicate-${stateId}-${cycle}-${prev.name}`);
  const title = pickRulerTitle(pol.constitution, state.formName);

  if (lawDef.usesHeir && pol.heir) {
    const oldHeir = pol.heir;
    const isMinor = oldHeir.age < 16;
    pol.ruler = {
      name: oldHeir.name,
      title,
      dynasty: oldHeir.dynasty,
      age: oldHeir.age,
      traits: oldHeir.traits.length ? oldHeir.traits : pickDistinctTraits(rng, 2),
      tenureMonths: 0,
      ...(isMinor
        ? {
            inRegency: true,
            regentName: pol.cabinet?.[0]?.name || generatePersonName(state.culture || 0, rng),
            regentEstate: "nobility"
          }
        : {})
    };
    pol.heir = {
      name: generatePersonName(state.culture || 0, rng),
      dynasty: oldHeir.dynasty,
      age: Math.max(2, Math.floor(oldHeir.age - 20)),
      traits: pickDistinctTraits(rng, 1),
      claimStrength: 68
    };
  } else {
    pol.ruler = {
      name: generatePersonName(state.culture || 0, rng),
      title,
      dynasty: generateDynastyName(state.culture || 0, rng),
      age: 38 + Math.floor(rng() * 18),
      traits: pickDistinctTraits(rng, 2),
      tenureMonths: 0
    };
  }

  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 5);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "abdication",
      headline: t("{{state}}: {{name}} abdicated", { state: state.name, name: prev.name }),
      detail: t("{{title}} {{next}} assumes the seat of power.", { title: pol.ruler.title, next: pol.ruler.name })
    }
  ]);

  Pack.markChanged();
  return { ok: true, newRulerName: pol.ruler.name };
}

export function designateHeir(
  stateId: number,
  estateId: EstateId = "nobility",
  mode: PoliticalEditMode = "reform"
): { ok: boolean; heirName?: string; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  const lawDef = pol.successionLaw ? SUCCESSION_LAW_CATALOG[pol.successionLaw] : undefined;
  if (!lawDef?.usesHeir) return { ok: false, reason: t("Heir designation requires a hereditary succession law.") };

  const cycle = getCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-designate-${stateId}-${cycle}-${estateId}-${pol.heir?.name || "none"}`);
  const estateTrait =
    estateId === "military"
      ? "martial"
      : estateId === "clergy"
        ? "pious"
        : estateId === "merchants"
          ? "mercantile"
          : "reformer";

  pol.heir = {
    name: generatePersonName(state.culture || 0, rng),
    dynasty: pol.ruler?.dynasty || generateDynastyName(state.culture || 0, rng),
    age: Math.max(16, Math.floor((pol.ruler?.age || 40) - 18)),
    traits: [estateTrait],
    claimStrength: 78
  };
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 3);
  Pack.markChanged();
  return { ok: true, heirName: pol.heir.name };
}

function runParliamentaryElection(
  state: State,
  parliament: ParliamentMetrics | undefined,
  cycle: number,
  legit: number,
  unrest: number,
  rng: () => number,
  cause: RulerEndCause
): void {
  const pol = state.politics!;
  const rs = ensureRegimeState(state);
  const swings: Partial<Record<PartyId, number>> = {};

  for (const pid of PARTY_IDS) {
    const antiIncumbent = legit < 48 || unrest >= 45;
    const isGovParty = rs.coalitionParties?.includes(pid);
    let delta = Math.round((rng() - 0.5) * 14);
    if (antiIncumbent && isGovParty) delta -= 6;
    if (antiIncumbent && !isGovParty) delta += 5;
    swings[pid] = minmax(delta, -18, 18);
  }
  rs.electionSeatSwings = swings;

  const sortedParties = [...(parliament?.parties ?? [])].sort((a, b) => {
    const sa = a.seats + (swings[a.id] ?? 0);
    const sb = b.seats + (swings[b.id] ?? 0);
    return sb - sa;
  });

  const lead = sortedParties[0];
  if (lead) {
    const chosen: PartyId[] = [lead.id];
    let seats = lead.seats;
    for (const ally of PARTY_CATALOG[lead.id].allies) {
      if (seats >= 51) break;
      const hit = sortedParties.find(p => p.id === ally);
      if (hit) {
        chosen.push(ally);
        seats += hit.seats;
      }
    }
    rs.coalitionParties = chosen;
  }

  const prevGov = pol.headOfGovernment;
  if (prevGov) {
    recordRulerChronicle(pol, {
      name: prevGov.name,
      title: prevGov.title,
      dynasty: PARTY_CATALOG[prevGov.partyId]?.label() || prevGov.partyId,
      role: "head_of_government",
      startedCycle: Math.max(0, cycle - Math.max(1, Math.round(prevGov.tenureMonths))),
      endedCycle: cycle,
      reignYears: rn(prevGov.tenureMonths / 12, 1),
      causeOfEnd: cause,
      partyLabel: PARTY_CATALOG[prevGov.partyId]?.label()
    });
  }

  const newLeadParty = lead?.id ?? "conservatives";
  const nextGov = createHeadOfGovernment(
    state,
    pol.constitution,
    rng,
    newLeadParty,
    PARTY_CATALOG[newLeadParty].estates[0]
  );
  pol.headOfGovernment = nextGov;
}

export function callSnapElection(
  stateId: number,
  parliament: ParliamentMetrics | undefined,
  legit: number,
  unrest: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; headName?: string; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (!hasParliamentaryExecutive(pol.constitution)) {
    return { ok: false, reason: t("Requires a Parliamentary Legislature or Oligarchic Senate.") };
  }

  const cycle = getCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-snap-${stateId}-${cycle}-${pol.headOfGovernment?.name || ""}`);
  runParliamentaryElection(state, parliament, cycle, legit, unrest, rng, "voted_out");
  pol.nextElectionMonths = pol.termMonths || 48;
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 4);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "election",
      headline: t("{{state}}: Snap election held", { state: state.name }),
      detail: t("{{title}} {{name}} formed a new parliamentary coalition.", {
        title: pol.headOfGovernment?.title || t("Prime Minister"),
        name: pol.headOfGovernment?.name || ""
      })
    }
  ]);

  Pack.markChanged();
  return { ok: true, headName: pol.headOfGovernment?.name };
}

export function holdNoConfidenceVote(
  stateId: number,
  parliament: ParliamentMetrics | undefined,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; headName?: string; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (!hasParliamentaryExecutive(pol.constitution)) {
    return { ok: false, reason: t("Vote of No Confidence requires an elected chamber.") };
  }

  const cycle = getCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(
    `${mapSeed}-noconf-${stateId}-${cycle}-${pol.rulerChronicle?.length || 0}-${pol.headOfGovernment?.name || ""}`
  );
  const rs = ensureRegimeState(state);

  const oppParty =
    parliament?.parties.find(p => !p.inCoalition)?.id ??
    PARTY_IDS.find(id => !rs.coalitionParties?.includes(id)) ??
    "liberals";
  rs.coalitionParties = [oppParty, ...(PARTY_CATALOG[oppParty]?.allies.slice(0, 1) ?? [])];

  if (pol.headOfGovernment) {
    recordRulerChronicle(pol, {
      name: pol.headOfGovernment.name,
      title: pol.headOfGovernment.title,
      dynasty: PARTY_CATALOG[pol.headOfGovernment.partyId]?.label() || pol.headOfGovernment.partyId,
      role: "head_of_government",
      startedCycle: Math.max(0, cycle - Math.max(1, Math.round(pol.headOfGovernment.tenureMonths))),
      endedCycle: cycle,
      reignYears: rn(pol.headOfGovernment.tenureMonths / 12, 1),
      causeOfEnd: "lost_confidence",
      partyLabel: PARTY_CATALOG[pol.headOfGovernment.partyId]?.label()
    });
  }
  pol.headOfGovernment = createHeadOfGovernment(
    state,
    pol.constitution,
    rng,
    oppParty,
    PARTY_CATALOG[oppParty].estates[0]
  );
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 5);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "no_confidence",
      headline: t("{{state}}: Government fell on No Confidence", { state: state.name }),
      detail: t("{{name}} ({{party}}) took office as opposition coalition.", {
        name: pol.headOfGovernment.name,
        party: PARTY_CATALOG[oppParty].label()
      })
    }
  ]);

  Pack.markChanged();
  return { ok: true, headName: pol.headOfGovernment.name };
}

export function toggleEmergencyPowers(
  stateId: number,
  invoke: boolean,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; emergencyPowers?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  const family = synthesizeRegime(pol.constitution).family;
  if (family !== "republic" && !hasParliamentaryExecutive(pol.constitution)) {
    return { ok: false, reason: t("Emergency Powers apply to Republics and Constitutional regimes.") };
  }
  const rs = ensureRegimeState(state);
  const cur = rs.emergencyPowers ?? 0;
  const next = invoke ? Math.min(100, cur + 35) : Math.max(0, cur - 40);
  rs.emergencyPowers = next;
  if (invoke && mode !== "instant") {
    pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 4);
  }

  appendLeadershipLog([
    {
      cycle: getCycle(),
      stateId,
      kind: "emergency_decree",
      headline: invoke
        ? t("{{state}}: Emergency Powers expanded ({{pct}}%)", { state: state.name, pct: next })
        : t("{{state}}: Emergency Powers scaled back ({{pct}}%)", { state: state.name, pct: next }),
      detail: invoke
        ? t("Central executive assumes extraordinary decree authority.")
        : t("Constitutional checks restored over emergency governance.")
    }
  ]);
  Pack.markChanged();
  return { ok: true, emergencyPowers: next };
}

export function setReligiousDecree(stateId: number, decree: ReligiousDecreeId): { ok: boolean; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "theocracy") {
    return { ok: false, reason: t("Religious Decrees require a Theocracy.") };
  }
  if (!RELIGIOUS_DECREE_CATALOG[decree]) return { ok: false, reason: t("Unknown religious decree.") };
  const rs = ensureRegimeState(state);
  rs.activeReligiousDecree = decree;
  if (decree !== "none") {
    appendLeadershipLog([
      {
        cycle: getCycle(),
        stateId,
        kind: "religious_decree",
        headline: t("{{state}}: Proclaimed {{decree}}", {
          state: state.name,
          decree: RELIGIOUS_DECREE_CATALOG[decree].label()
        }),
        detail: RELIGIOUS_DECREE_CATALOG[decree].description()
      }
    ]);
  }
  Pack.markChanged();
  return { ok: true };
}

export function conveneClericalConclave(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; fervor?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "theocracy") {
    return { ok: false, reason: t("Conclaves require a Theocracy.") };
  }
  const rs = ensureRegimeState(state);
  if (mode !== "instant") {
    const reserve = state.economy?.treasuryReserve || 0;
    if (reserve < 20) return { ok: false, reason: t("Needs 20 treasury reserve to host a Sacred Conclave.") };
    state.economy.treasuryReserve = rn(reserve - 20, 2);
  }
  rs.religiousFervor = Math.min(100, (rs.religiousFervor ?? 64) + 18);
  Pack.markChanged();
  return { ok: true, fervor: rs.religiousFervor };
}

export function setMartialDecree(stateId: number, decree: MartialDecreeId): { ok: boolean; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "military") {
    return { ok: false, reason: t("Martial Decrees require a Military Junta.") };
  }
  if (!MARTIAL_DECREE_CATALOG[decree]) return { ok: false, reason: t("Unknown martial decree.") };
  const rs = ensureRegimeState(state);
  rs.activeMartialDecree = decree;
  if (decree !== "none") {
    appendLeadershipLog([
      {
        cycle: getCycle(),
        stateId,
        kind: "martial_decree",
        headline: t("{{state}}: Enacted {{decree}}", {
          state: state.name,
          decree: MARTIAL_DECREE_CATALOG[decree].label()
        }),
        detail: MARTIAL_DECREE_CATALOG[decree].description()
      }
    ]);
  }
  Pack.markChanged();
  return { ok: true };
}

export function rallyOfficerCorps(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; cohesion?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "military") {
    return { ok: false, reason: t("Officer Corps Cohesion applies only to Military Juntas.") };
  }
  const rs = ensureRegimeState(state);
  if (mode !== "instant") {
    const reserve = state.economy?.treasuryReserve || 0;
    if (reserve < 25) return { ok: false, reason: t("Needs 25 treasury reserve to grant officer bonuses.") };
    state.economy.treasuryReserve = rn(reserve - 25, 2);
  }
  rs.officerCohesion = Math.min(100, (rs.officerCohesion ?? 68) + 16);
  rs.civilianTransitionPressure = Math.max(0, (rs.civilianTransitionPressure ?? 18) - 10);
  Pack.markChanged();
  return { ok: true, cohesion: rs.officerCohesion };
}

export function transitionToCivilianRule(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "military") {
    return { ok: false, reason: t("Only a Military Junta can transition back to civilian rule.") };
  }

  const cycle = getCycle();
  if (pol.ruler) {
    recordRulerChronicle(pol, {
      name: pol.ruler.name,
      title: pol.ruler.title,
      dynasty: pol.ruler.dynasty,
      role: "ruler",
      startedCycle: Math.max(0, cycle - Math.max(1, Math.round(pol.ruler.tenureMonths))),
      endedCycle: cycle,
      reignYears: rn(pol.ruler.tenureMonths / 12, 1),
      causeOfEnd: "abdicated"
    });
  }

  pol.constitution = {
    ...pol.constitution,
    executive: "elected_president",
    legislature: "parliamentary",
    judiciary: pol.constitution.judiciary === "ruler_prerogative" ? "independent" : pol.constitution.judiciary,
    franchise: pol.constitution.franchise === "none" ? "wealth" : pol.constitution.franchise
  };
  pol.successionLaw = "term_election";
  pol.termMonths = 48;
  pol.nextElectionMonths = 48;
  pol.heir = null;
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-civilian-${stateId}-${cycle}`);
  pol.ruler = {
    name: generatePersonName(state.culture || 0, rng),
    title: pickRulerTitle(pol.constitution, state.formName),
    dynasty: generateDynastyName(state.culture || 0, rng),
    age: 42 + Math.floor(rng() * 14),
    traits: ["reformer"],
    tenureMonths: 0
  };
  pol.headOfGovernment = createHeadOfGovernment(state, pol.constitution, rng, "liberals");
  const rs = ensureRegimeState(state);
  rs.activeMartialDecree = "none";
  rs.civilianTransitionPressure = 0;
  rs.emergencyPowers = 0;
  state.form = synthesizeRegime(pol.constitution).stateForm;
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 6);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "revolution",
      headline: t("{{state}}: Restored Civilian Rule", { state: state.name }),
      detail: t("Junta dissolved; Parliament and Consul {{name}} seated.", { name: pol.ruler.name })
    }
  ]);

  Pack.markChanged();
  return { ok: true };
}

export function holdKurultai(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; clanLoyalty?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "tribal") {
    return { ok: false, reason: t("Kurultai assemblies are unique to Tribal realms.") };
  }
  const rs = ensureRegimeState(state);
  if (mode !== "instant") {
    const reserve = state.economy?.treasuryReserve || 0;
    if (reserve < 15) return { ok: false, reason: t("Needs 15 treasury reserve to host a Clan Kurultai.") };
    state.economy.treasuryReserve = rn(reserve - 15, 2);
  }
  rs.clanLoyalty = Math.min(100, (rs.clanLoyalty ?? 64) + 18);
  appendLeadershipLog([
    {
      cycle: getCycle(),
      stateId,
      kind: "kurultai",
      headline: t("{{state}}: Grand Kurultai convened", { state: state.name }),
      detail: t("Clan chiefs renewed allegiance (Loyalty {{pct}}%).", { pct: rs.clanLoyalty })
    }
  ]);
  Pack.markChanged();
  return { ok: true, clanLoyalty: rs.clanLoyalty };
}

export function advanceSedentarization(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; sedentarization?: number; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "tribal") {
    return { ok: false, reason: t("Sedentarization applies only to Tribal realms.") };
  }
  const rs = ensureRegimeState(state);
  const next = Math.min(100, (rs.sedentarization ?? 22) + 20);
  if (next === rs.sedentarization) return { ok: false, reason: t("Sedentarization is already complete (100%).") };
  rs.sedentarization = next;
  if (mode !== "instant") {
    rs.clanLoyalty = Math.max(10, (rs.clanLoyalty ?? 64) - 6);
  }
  Pack.markChanged();
  return { ok: true, sedentarization: next };
}

export function completeSedentarization(
  stateId: number,
  target: "monarchy" | "republic",
  mode: PoliticalEditMode = "reform"
): { ok: boolean; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  if (synthesizeRegime(pol.constitution).family !== "tribal") {
    return { ok: false, reason: t("Only Tribal realms can complete Sedentarization.") };
  }
  const rs = ensureRegimeState(state);
  if (mode !== "instant" && (rs.sedentarization ?? 0) < 100) {
    return { ok: false, reason: t("Reach 100% Sedentarization progress first (or use Instant Edit mode).") };
  }

  const cycle = getCycle();
  if (target === "monarchy") {
    pol.constitution = {
      ...pol.constitution,
      executive: "hereditary_monarch",
      legislature: "advisory_estates",
      judiciary: "estate_clerical",
      structure: "feudal"
    };
    pol.successionLaw = "primogeniture";
    rs.crownAuthority = 50;
  } else {
    pol.constitution = {
      ...pol.constitution,
      executive: "elected_president",
      legislature: "parliamentary",
      judiciary: "independent",
      franchise: "wealth",
      structure: "federal"
    };
    pol.successionLaw = "term_election";
    pol.termMonths = 48;
    pol.nextElectionMonths = 48;
    const rng = Alea(`sedent-gov-${stateId}-${cycle}`);
    pol.headOfGovernment = createHeadOfGovernment(state, pol.constitution, rng, "liberals");
  }
  if (pol.ruler) pol.ruler.title = pickRulerTitle(pol.constitution, state.formName);
  state.form = synthesizeRegime(pol.constitution).stateForm;
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 8);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "sedentarization",
      headline: t("{{state}}: Reformed into {{form}}", {
        state: state.name,
        form: synthesizeRegime(pol.constitution).label()
      }),
      detail: t("Tribal confederation settled into permanent institutions.")
    }
  ]);
  Pack.markChanged();
  return { ok: true };
}

export function advanceRegimeMechanicsCycle(
  months: number,
  nextCycle: number,
  rng: () => number,
  getMetrics: (stateId: number) => {
    legit: number;
    unrest: number;
    parliament?: ParliamentMetrics;
    atWar?: boolean;
    lostWarRecently?: boolean;
  }
): PoliticalEventEntry[] {
  if (months <= 0 || typeof pack === "undefined") return [];
  const events: PoliticalEventEntry[] = [];

  for (const state of pack.states ?? []) {
    if (!state?.i || state.removed || state.form === "Anarchy" || !state.politics?.constitution) continue;
    const pol = state.politics;
    const rs = ensureRegimeState(state, pol.constitution);
    const family = synthesizeRegime(pol.constitution).family;
    const hasParl = hasParliamentaryExecutive(pol.constitution);
    const metrics = getMetrics(state.i);

    // Monarchy: Active Regency Councils push estate-friendly laws & slightly weaken Crown Authority
    if (family === "monarchy" && pol.ruler?.inRegency) {
      rs.crownAuthority = Math.max(10, Math.round((rs.crownAuthority ?? 52) - 0.5 * months));
      const sincePush = nextCycle - (rs.regencyLawPushCycle ?? -99);
      if (!pol.activeBill && sincePush >= 6 && pol.laws) {
        const regentEstate = pol.ruler.regentEstate ?? "nobility";
        for (const catId of LAW_CATEGORY_IDS) {
          const cand = LAW_CATEGORIES[catId].options.find(
            o => o.id !== pol.laws![catId] && o.estateStances[regentEstate] === "support"
          );
          if (cand) {
            const prop = Laws.proposeLaw(state.i, catId, cand.id, "reform");
            if (prop.ok) {
              rs.regencyLawPushCycle = nextCycle;
              events.push({
                cycle: nextCycle,
                stateId: state.i,
                kind: "law_proposed",
                headline: t("{{state}}: Regency Council proposed {{law}}", {
                  state: state.name,
                  law: cand.shortLabel
                }),
                detail: t("Regent {{regent}} ({{estate}}) champions estate-backed legislation.", {
                  regent: pol.ruler.regentName || t("Council"),
                  estate: ESTATE_CATALOG[regentEstate]?.shortLabel() || regentEstate
                })
              });
            }
            break;
          }
        }
      }
    }

    // Republic & Constitutional Monarchy: Head of Government electoral clock & Emergency Dictatorship slide
    if (family === "republic" || hasParl) {
      if (!pol.headOfGovernment && hasParl) {
        pol.headOfGovernment = createHeadOfGovernment(state, pol.constitution, rng);
      }
      if (pol.headOfGovernment) {
        pol.headOfGovernment.age = rn(pol.headOfGovernment.age + months / 12, 2);
        pol.headOfGovernment.tenureMonths += months;
        const confDelta = ((metrics.legit - 50) * 0.15 - metrics.unrest * 0.08) * months;
        pol.headOfGovernment.confidence = Math.round(minmax(pol.headOfGovernment.confidence + confDelta, 15, 95));
      }

      if (hasParl && !SUCCESSION_LAW_CATALOG[pol.successionLaw ?? "term_election"]?.usesElections) {
        const term = pol.termMonths || 48;
        pol.termMonths = term;
        pol.nextElectionMonths = (pol.nextElectionMonths ?? term) - months;
        if (pol.nextElectionMonths <= 0) {
          pol.nextElectionMonths = term;
          runParliamentaryElection(
            state,
            metrics.parliament,
            nextCycle,
            metrics.legit,
            metrics.unrest,
            rng,
            metrics.legit < 50 ? "voted_out" : "term_ended"
          );
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "election",
            headline: t("{{state}}: Parliamentary Election", { state: state.name }),
            detail: t("{{title}} {{name}} leads the new coalition.", {
              title: pol.headOfGovernment?.title || t("Prime Minister"),
              name: pol.headOfGovernment?.name || ""
            })
          });
        }
      }

      const ep = rs.emergencyPowers ?? 0;
      if (ep > 0) {
        if (metrics.atWar || pol.activeCrisis) {
          rs.emergencyPowers = Math.min(100, ep + Math.round(3 * months));
        } else {
          rs.emergencyPowers = Math.max(0, ep - Math.round(2 * months));
        }
        if ((rs.emergencyPowers ?? 0) >= 85 && pol.constitution.legislature !== "none") {
          pol.constitution.legislature = "none";
          pol.constitution.franchise = "none";
          rs.emergencyPowers = 40;
          state.form = synthesizeRegime(pol.constitution).stateForm;
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "emergency_decree",
            headline: t("{{state}}: Emergency Dictatorship Declared!", { state: state.name }),
            detail: t("Prolonged emergency decrees suspended Parliament.")
          });
        }
      }
    }

    // Theocracy: Fervor drift
    if (family === "theocracy") {
      const decBoost =
        rs.activeReligiousDecree === "inquisition" || rs.activeReligiousDecree === "crusade_zeal" ? 1.5 : 0;
      const drift = (metrics.legit >= 55 ? 0.5 : -0.8) + decBoost - (metrics.unrest >= 60 ? 1 : 0);
      rs.religiousFervor = Math.round(minmax((rs.religiousFervor ?? 64) + drift * months, 10, 100));
    }

    // Military Junta: Officer cohesion & civilian transition pressure
    if (family === "military") {
      const milSpent = state.economy?.budget?.military ?? 15;
      const cohDrift = (milSpent >= 20 ? 1 : -1) - (metrics.lostWarRecently ? 3 : 0);
      rs.officerCohesion = Math.round(minmax((rs.officerCohesion ?? 68) + cohDrift * months, 10, 100));
      const presDelta = (metrics.lostWarRecently ? 6 : 0) + (metrics.legit < 45 ? 2 : -1);
      rs.civilianTransitionPressure = Math.round(
        minmax((rs.civilianTransitionPressure ?? 18) + presDelta * months, 0, 100)
      );
      if ((rs.civilianTransitionPressure ?? 0) >= 90 && (rs.officerCohesion ?? 68) < 35) {
        transitionToCivilianRule(state.i, "reform");
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "revolution",
          headline: t("{{state}}: Junta Yielded to Civilian Rule", { state: state.name }),
          detail: t("Falling officer cohesion forced restoration of elected government.")
        });
      }
    }

    // Tribal: Clan loyalty drift & gradual sedentarization
    if (family === "tribal") {
      const clanDrift = (metrics.legit >= 52 ? 0.6 : -1.2) - (metrics.unrest >= 55 ? 1.2 : 0);
      rs.clanLoyalty = Math.round(minmax((rs.clanLoyalty ?? 64) + clanDrift * months, 10, 100));
      if ((rs.sedentarization ?? 22) < 100 && ((state.urban || 0) > 15 || (pol.institutions?.chancery ?? 0) > 0)) {
        rs.sedentarization = Math.min(100, Math.round((rs.sedentarization ?? 22) + 1.5 * months));
      }
    }
  }

  return events;
}
