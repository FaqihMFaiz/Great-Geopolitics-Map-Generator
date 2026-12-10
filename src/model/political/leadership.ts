import Alea from "alea";
import {
  CABINET_ROLE_CATALOG,
  CABINET_ROLE_IDS,
  ESTATE_CATALOG,
  ESTATE_IDS,
  MINISTER_TRAIT_CATALOG,
  MINISTER_TRAIT_IDS,
  PARTY_CATALOG,
  pickDefaultSuccessionLaw,
  pickRulerTitle,
  RULER_TRAIT_CATALOG,
  RULER_TRAIT_IDS,
  SUCCESSION_LAW_CATALOG
} from "@/data/politics";
import { Pack } from "@/model/graph/pack-generator";
import { computeInstitutionModifiers } from "@/model/political/institutions";
import type { State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Names } from "@/model/society/names-generator";
import type {
  CabinetMinister,
  CabinetRoleId,
  Constitution,
  EstateId,
  HeadOfGovernment,
  Heir,
  MinisterTraitId,
  PartyId,
  PoliticalEditMode,
  PoliticalEventEntry,
  Ruler,
  RulerChronicleEntry,
  RulerEndCause,
  RulerTraitId,
  StatePolitics,
  SuccessionCrisisState,
  SuccessionLawId
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

const FIRST_SYLLABLES = [
  "Al",
  "Bel",
  "Cor",
  "Dal",
  "El",
  "Far",
  "Gar",
  "Hal",
  "Is",
  "Kas",
  "Lor",
  "Mar",
  "Nor",
  "Or",
  "Val",
  "Zan"
];
const SECOND_SYLLABLES = ["aric", "bert", "dor", "en", "gar", "ian", "ko", "mir", "on", "ric", "tar", "van", "win"];
const DYNASTY_SUFFIXES = ["id", "en", "ar", "os", "berg", "mont", "holm", "ford", "ling"];

export type LeadershipEffects = {
  legitimacyBonus: number;
  crisisPenalty: number;
  corruptionMod: number;
  taxMod: number;
  adminCapMod: number;
  remotenessMod: number;
  estateCloutBonus: Record<EstateId, number>;
  estateApprovalBonus: Record<EstateId, number>;
};

function emptyEstateRecord(): Record<EstateId, number> {
  return { nobility: 0, merchants: 0, clergy: 0, military: 0, artisans: 0, peasantry: 0 };
}

function getCurrentCycle(): number {
  if (typeof pack === "undefined") return 0;
  return pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;
}

function fallbackName(rng: () => number, suffix = false): string {
  const a = FIRST_SYLLABLES[Math.floor(rng() * FIRST_SYLLABLES.length)];
  const b = SECOND_SYLLABLES[Math.floor(rng() * SECOND_SYLLABLES.length)];
  if (!suffix) return `${a}${b}`;
  const c = DYNASTY_SUFFIXES[Math.floor(rng() * DYNASTY_SUFFIXES.length)];
  return `${a}${b.slice(0, 2)}${c}`;
}

export function generatePersonName(cultureId: number, rng: () => number): string {
  try {
    const culture = pack?.cultures?.[cultureId];
    if (culture && typeof Names?.getCultureShort === "function") {
      const candidate = Names.getCultureShort(cultureId)?.trim();
      if (candidate && candidate.length >= 2 && candidate.toUpperCase() !== "ERROR") return candidate;
    }
  } catch {
    // fallback in minimal headless test fixtures without nameBases
  }
  return fallbackName(rng, false);
}

export function generateDynastyName(cultureId: number, rng: () => number): string {
  try {
    const culture = pack?.cultures?.[cultureId];
    if (culture && typeof Names?.getCultureShort === "function") {
      const candidate = Names.getCultureShort(cultureId)?.trim();
      if (candidate && candidate.length >= 2 && candidate.toUpperCase() !== "ERROR") return candidate;
    }
  } catch {
    // fallback in minimal headless test fixtures
  }
  return fallbackName(rng, true);
}

export function pickDistinctTraits(rng: () => number, count: number): RulerTraitId[] {
  const pool = [...RULER_TRAIT_IDS];
  const chosen: RulerTraitId[] = [];
  while (chosen.length < count && pool.length) {
    const idx = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

export function pickMinisterTrait(role: CabinetRoleId, rng: () => number): MinisterTraitId {
  const r = rng();
  if (role === "treasurer" && r < 0.35) return "master_treasurer";
  if (role === "envoy" && r < 0.35) return "master_diplomat";
  if (role === "marshal" && r < 0.35) return "hardliner";
  return MINISTER_TRAIT_IDS[Math.floor(rng() * MINISTER_TRAIT_IDS.length)];
}

export function createMinister(
  state: State,
  role: CabinetRoleId,
  estate: EstateId,
  rng: () => number,
  skillOverride?: number,
  traitOverride?: MinisterTraitId,
  loyaltyOverride?: number
): CabinetMinister {
  const skill = skillOverride ?? 1 + Math.floor(rng() * 5);
  const trait = traitOverride ?? pickMinisterTrait(role, rng);
  const loyalty = loyaltyOverride ?? Math.round(52 + rng() * 34);
  return {
    role,
    name: generatePersonName(state.culture || 0, rng),
    estate,
    skill: minmax(skill, 1, 5),
    age: 29 + Math.floor(rng() * 26),
    trait,
    loyalty: minmax(loyalty, 0, 100),
    scandalActive: false,
    tenureMonths: 0
  };
}

export function backfillMinister(minister: CabinetMinister, _state: State, rng: () => number): CabinetMinister {
  if (minister.trait && MINISTER_TRAIT_CATALOG[minister.trait] && typeof minister.loyalty === "number") {
    return minister;
  }
  return {
    ...minister,
    trait:
      minister.trait && MINISTER_TRAIT_CATALOG[minister.trait] ? minister.trait : pickMinisterTrait(minister.role, rng),
    loyalty: typeof minister.loyalty === "number" ? minmax(minister.loyalty, 0, 100) : 65,
    scandalActive: Boolean(minister.scandalActive),
    tenureMonths: minister.tenureMonths ?? 0
  };
}

export function hasParliamentaryExecutive(constitution: Constitution): boolean {
  return constitution.legislature === "parliamentary" || constitution.legislature === "oligarchic_senate";
}

export function createHeadOfGovernment(
  state: State,
  constitution: Constitution,
  rng: () => number,
  partyIdOverride?: PartyId,
  estateOverride?: EstateId
): HeadOfGovernment {
  const defaultParty: PartyId =
    partyIdOverride ??
    (constitution.franchise === "universal"
      ? "populists"
      : constitution.franchise === "wealth"
        ? "liberals"
        : constitution.executive === "supreme_cleric"
          ? "clericalists"
          : constitution.executive === "military_dictator"
            ? "militarists"
            : "conservatives");
  const partyDef = PARTY_CATALOG[defaultParty];
  const estate = estateOverride ?? partyDef.estates[0];
  const title =
    constitution.legislature === "oligarchic_senate"
      ? t("First Senator")
      : constitution.executive === "hereditary_monarch" || constitution.executive === "elective_monarch"
        ? t("Prime Minister")
        : t("Chancellor of the Diet");
  return {
    name: generatePersonName(state.culture || 0, rng),
    title,
    partyId: defaultParty,
    estate,
    age: 35 + Math.floor(rng() * 22),
    traits: pickDistinctTraits(rng, 1),
    tenureMonths: 0,
    confidence: Math.round(58 + rng() * 22)
  };
}

export function recordRulerChronicle(pol: StatePolitics, entry: RulerChronicleEntry): void {
  pol.rulerChronicle ??= [];
  pol.rulerChronicle.unshift(entry);
  if (pol.rulerChronicle.length > 24) pol.rulerChronicle.length = 24;
}

export function generateLeadership(
  state: State,
  constitution: Constitution,
  rng: () => number
): Pick<
  StatePolitics,
  "ruler" | "heir" | "successionLaw" | "termMonths" | "nextElectionMonths" | "cabinet" | "headOfGovernment"
> {
  const successionLaw = pickDefaultSuccessionLaw(constitution);
  const lawDef = SUCCESSION_LAW_CATALOG[successionLaw];
  const age = 26 + Math.floor(rng() * 32);
  const dynasty = generateDynastyName(state.culture || 0, rng);
  const ruler: Ruler = {
    name: generatePersonName(state.culture || 0, rng),
    title: pickRulerTitle(constitution, state.formName),
    dynasty,
    age,
    traits: pickDistinctTraits(rng, 2),
    tenureMonths: Math.floor(rng() * 8) * 12
  };

  const heir: Heir | null = lawDef.usesHeir
    ? {
        name: generatePersonName(state.culture || 0, rng),
        dynasty,
        age: Math.max(5, age - (19 + Math.floor(rng() * 7))),
        traits: pickDistinctTraits(rng, 1),
        claimStrength: 58 + Math.floor(rng() * 36)
      }
    : null;

  const isElectedChamber = hasParliamentaryExecutive(constitution);
  const usesElectoralClock = lawDef.usesElections || isElectedChamber;
  const termMonths = usesElectoralClock ? lawDef.defaultTermMonths || 48 : undefined;
  const nextElectionMonths = usesElectoralClock ? 12 + Math.floor(rng() * (termMonths || 48)) : undefined;

  const cabinet: CabinetMinister[] = CABINET_ROLE_IDS.map(role => {
    let estate = CABINET_ROLE_CATALOG[role].defaultEstate;
    if (
      role === "chancellor" &&
      (constitution.executive === "elected_president" || constitution.executive === "collective_council")
    ) {
      estate = constitution.franchise === "universal" ? "artisans" : "merchants";
    } else if (role === "chancellor" && constitution.executive === "supreme_cleric") {
      estate = "clergy";
    } else if (role === "chancellor" && constitution.executive === "military_dictator") {
      estate = "military";
    }
    return createMinister(state, role, estate, rng);
  });

  const headOfGovernment = isElectedChamber ? createHeadOfGovernment(state, constitution, rng) : null;

  return { ruler, heir, successionLaw, termMonths, nextElectionMonths, cabinet, headOfGovernment };
}

export function seedSharedDynasties(): void {
  const states = (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed && s.politics?.ruler));
  const dynastic = states.filter(s => {
    const law = s.politics?.successionLaw;
    return Boolean(law && SUCCESSION_LAW_CATALOG[law]?.usesHeir);
  });
  if (dynastic.length < 2) return;

  for (let i = 0; i < dynastic.length; i++) {
    const senior = dynastic[i];
    const seniorRuler = senior.politics?.ruler;
    if (!seniorRuler) continue;

    for (let j = i + 1; j < dynastic.length; j++) {
      const junior = dynastic[j];
      const juniorPol = junior.politics;
      if (!juniorPol?.ruler || juniorPol.ruler.dynasty === seniorRuler.dynasty) continue;

      const rel = senior.diplomacy?.[junior.i] || "";
      const friendlyRel = rel === "Ally" || rel === "Friendly" || rel === "Suzerain" || rel === "Vassal";
      let sameKin = senior.culture === junior.culture;
      if (!sameKin && typeof Cultures?.getKinship === "function") {
        const tier = Cultures.getKinship(senior.culture, junior.culture);
        if (tier >= 0 && tier <= 2) sameKin = true;
      }
      if (!sameKin && !friendlyRel) continue;

      const pairHash = ((senior.i * 37 + junior.i * 17) % 100) / 100;
      if (pairHash < 0.32) {
        juniorPol.ruler.dynasty = seniorRuler.dynasty;
        if (juniorPol.heir) juniorPol.heir.dynasty = seniorRuler.dynasty;
      }
    }
  }
}

export function computeLeadershipEffects(
  ruler: Ruler | undefined,
  cabinet: CabinetMinister[] | undefined,
  successionLaw: SuccessionLawId | undefined,
  crisis: SuccessionCrisisState | null | undefined,
  headOfGovernment?: HeadOfGovernment | null
): LeadershipEffects {
  const estateCloutBonus = emptyEstateRecord();
  const estateApprovalBonus = emptyEstateRecord();

  let legitimacyBonus = successionLaw ? SUCCESSION_LAW_CATALOG[successionLaw]?.legitimacyMod || 0 : 0;
  let crisisPenalty = 0;
  let corruptionMod = 0;
  let taxMod = 0;
  let adminCapMod = 0;
  let remotenessMod = 0;

  if (ruler) {
    for (const traitId of ruler.traits ?? []) {
      const trait = RULER_TRAIT_CATALOG[traitId];
      if (!trait) continue;
      legitimacyBonus += trait.legitimacyMod;
      corruptionMod += trait.corruptionMod;
      taxMod += trait.taxMod;
      adminCapMod += trait.adminCapMod;
      if (trait.estateApproval) {
        for (const [eid, delta] of Object.entries(trait.estateApproval)) {
          estateApprovalBonus[eid as EstateId] += delta || 0;
        }
      }
    }
    if (ruler.inRegency) {
      crisisPenalty += 6;
      adminCapMod -= 4;
    }
  }

  if (headOfGovernment) {
    for (const traitId of headOfGovernment.traits ?? []) {
      const trait = RULER_TRAIT_CATALOG[traitId];
      if (!trait) continue;
      legitimacyBonus += trait.legitimacyMod * 0.6;
      corruptionMod += trait.corruptionMod * 0.6;
      taxMod += trait.taxMod * 0.6;
      adminCapMod += trait.adminCapMod * 0.6;
    }
    if (headOfGovernment.confidence < 35) crisisPenalty += 3;
  }

  for (const minister of cabinet ?? []) {
    const skill = minmax(minister.skill || 1, 1, 5);
    estateCloutBonus[minister.estate] += 4;
    estateApprovalBonus[minister.estate] += 6;

    if (minister.role === "chancellor") {
      adminCapMod += skill * 4;
      legitimacyBonus += Math.max(1, Math.floor(skill / 2));
    } else if (minister.role === "treasurer") {
      taxMod += skill * 0.015;
      corruptionMod -= skill;
    } else if (minister.role === "marshal") {
      estateApprovalBonus.military += skill * 2;
      legitimacyBonus += Math.ceil(skill / 2);
    } else if (minister.role === "envoy") {
      remotenessMod -= skill * 0.03;
      estateApprovalBonus[minister.estate] += skill;
    }

    const mTrait = minister.trait ? MINISTER_TRAIT_CATALOG[minister.trait] : undefined;
    if (mTrait) {
      taxMod += mTrait.taxMod;
      corruptionMod += mTrait.corruptionMod;
      adminCapMod += mTrait.adminCapMod;
      legitimacyBonus += mTrait.legitimacyMod;
    }
    if ((minister.loyalty ?? 65) < 30) {
      corruptionMod += 2;
      legitimacyBonus -= 2;
    }
    if (minister.scandalActive) {
      corruptionMod += 3;
      crisisPenalty += 4;
    }
  }

  if (crisis?.active) {
    crisisPenalty += crisis.legitimacyDrag || 14;
    estateApprovalBonus[crisis.claimantEstate] -= 10;
  }

  return {
    legitimacyBonus: rn(legitimacyBonus, 1),
    crisisPenalty: rn(crisisPenalty, 1),
    corruptionMod: rn(corruptionMod, 1),
    taxMod: rn(taxMod, 3),
    adminCapMod: rn(adminCapMod, 1),
    remotenessMod: rn(remotenessMod, 3),
    estateCloutBonus,
    estateApprovalBonus
  };
}

export function appendLeadershipLog(entries: PoliticalEventEntry[]): void {
  const root = typeof pack !== "undefined" ? pack.states?.[0]?.politics : undefined;
  if (!root || !entries.length) return;
  root.politicalLog ??= [];
  root.politicalLog.unshift(...entries);
  if (root.politicalLog.length > 40) {
    root.politicalLog = root.politicalLog.slice(0, 40);
  }
}

export function dismissMinister(
  stateId: number,
  role: CabinetRoleId,
  purge = false,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; newMinister?: CabinetMinister; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) {
    return { ok: false, reason: t("Invalid state.") };
  }
  const existing = pol.cabinet?.find(m => m.role === role);
  if (!existing) return { ok: false, reason: t("Cabinet post not found.") };

  const cycle = getCurrentCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-dismiss-${stateId}-${role}-${cycle}-${existing.name}`);
  const replacement = createMinister(state, role, existing.estate, rng, undefined, undefined, purge ? 74 : 62);
  pol.cabinet = (pol.cabinet ?? []).map(m => (m.role === role ? replacement : m));

  if (purge) {
    if (mode !== "instant") {
      pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + (existing.scandalActive ? 2 : 5));
    }
    appendLeadershipLog([
      {
        cycle,
        stateId,
        kind: "minister_purged",
        headline: t("{{state}}: {{name}} purged from Cabinet", { state: state.name, name: existing.name }),
        detail: existing.scandalActive
          ? t("Scandal ended; {{next}} appointed to clean house.", { next: replacement.name })
          : t("Replaced by {{next}} ({{estate}}).", {
              next: replacement.name,
              estate: ESTATE_CATALOG[replacement.estate]?.shortLabel() || replacement.estate
            })
      }
    ]);
  }

  Pack.markChanged();
  return { ok: true, newMinister: replacement };
}

export function disinheritHeir(
  stateId: number,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; heir?: Heir; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  const lawDef = pol.successionLaw ? SUCCESSION_LAW_CATALOG[pol.successionLaw] : undefined;
  if (!lawDef?.usesHeir) return { ok: false, reason: t("Current succession law does not use a hereditary heir.") };

  const cycle = getCurrentCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-disinherit-${stateId}-${cycle}-${pol.heir?.name || "none"}`);
  const nextHeir: Heir = {
    name: generatePersonName(state.culture || 0, rng),
    dynasty: pol.ruler?.dynasty || generateDynastyName(state.culture || 0, rng),
    age: Math.max(6, Math.floor((pol.ruler?.age || 38) - (16 + rng() * 8))),
    traits: pickDistinctTraits(rng, 1),
    claimStrength: Math.round(52 + rng() * 34)
  };
  pol.heir = nextHeir;
  if (mode !== "instant") pol.reformPenalty = Math.min(30, (pol.reformPenalty || 0) + 4);

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "succession",
      headline: t("{{state}}: Heir disinherited", { state: state.name }),
      detail: t("{{heir}} named new heir apparent (Claim {{claim}}%).", {
        heir: nextHeir.name,
        claim: nextHeir.claimStrength
      })
    }
  ]);

  Pack.markChanged();
  return { ok: true, heir: nextHeir };
}

export function promoteGovernorToCabinet(
  stateId: number,
  regionId: string,
  role: CabinetRoleId,
  mode: PoliticalEditMode = "reform"
): { ok: boolean; minister?: CabinetMinister; reason?: string } {
  const state = typeof pack !== "undefined" ? pack.states?.[stateId] : undefined;
  const pol = state?.politics;
  if (!state?.i || state.removed || !pol?.constitution) return { ok: false, reason: t("Invalid state.") };
  const region = pol.macroRegions?.find(r => r.id === regionId);
  if (!region) return { ok: false, reason: t("Macro-Region not found.") };
  if (mode !== "instant" && (region.governor.loyalty ?? 60) < 45) {
    return { ok: false, reason: t("Governor must have at least 45% loyalty to join the Cabinet.") };
  }

  const traitByGov: Record<string, MinisterTraitId> = {
    administrator: "reformer",
    tax_farmer: "master_treasurer",
    builder: "reformer",
    iron_fisted: "hardliner",
    conciliator: "master_diplomat",
    warden: "hardliner",
    corrupt_satrap: "embezzler",
    ambitious_viceroy: "court_intriguer"
  };

  const gov = region.governor;
  const promoted: CabinetMinister = {
    role,
    name: gov.name,
    estate: gov.estate,
    skill: minmax(gov.skill, 1, 5),
    age: gov.age,
    trait: traitByGov[gov.trait] ?? "reformer",
    loyalty: minmax(Math.round((gov.loyalty ?? 65) + 15), 40, 100),
    scandalActive: false,
    tenureMonths: 0
  };

  const exists = pol.cabinet?.some(m => m.role === role);
  pol.cabinet = exists
    ? (pol.cabinet ?? []).map(m => (m.role === role ? promoted : m))
    : [...(pol.cabinet ?? []), promoted];

  const cycle = getCurrentCycle();
  const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
  const rng = Alea(`${mapSeed}-gov-promote-${stateId}-${regionId}-${cycle}`);
  region.governor = {
    ...gov,
    name: generatePersonName(state.culture || 0, rng),
    age: 30 + Math.floor(rng() * 22),
    skill: Math.max(2, Math.min(5, Math.round(2 + rng() * 3))),
    loyalty: 62,
    tenureMonths: 0
  };

  appendLeadershipLog([
    {
      cycle,
      stateId,
      kind: "succession",
      headline: t("{{state}}: {{name}} promoted to Cabinet", { state: state.name, name: promoted.name }),
      detail: t("Elevated from {{region}} to {{role}}.", {
        region: region.name,
        role: CABINET_ROLE_CATALOG[role].label()
      })
    }
  ]);

  Pack.markChanged();
  return { ok: true, minister: promoted };
}

export function advancePoliticalCycle(
  months: number,
  nextCycle: number,
  rng: () => number,
  getStateLegitimacy: (stateId: number) => number,
  getLowestApprovalEstate: (stateId: number) => EstateId,
  getEstateApproval?: (stateId: number, estateId: EstateId) => number
): PoliticalEventEntry[] {
  if (months <= 0) return [];
  const states = pack.states ?? [];
  const events: PoliticalEventEntry[] = [];
  const years = months / 12;

  for (const state of states) {
    if (!state?.i || state.removed || !state.politics?.constitution) continue;
    const pol = state.politics;

    if (pol.reformPenalty) {
      pol.reformPenalty = Math.max(0, rn(pol.reformPenalty - months * 3, 1));
    }

    if (!pol.ruler || !pol.cabinet || !pol.successionLaw) {
      Object.assign(pol, generateLeadership(state, pol.constitution, rng));
    }
    const ruler = pol.ruler!;
    const lawId = pol.successionLaw!;
    const lawDef = SUCCESSION_LAW_CATALOG[lawId];
    const instMods = computeInstitutionModifiers(state);
    const legit = getStateLegitimacy(state.i);
    const hasDisloyalGov = (pol.macroRegions ?? []).some(r => (r.governor.loyalty ?? 60) < 35);

    if (pol.successionCrisis?.active) {
      pol.successionCrisis.monthsRemaining -= months;
      if (pol.successionCrisis.monthsRemaining <= 0) {
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "crisis_resolved",
          headline: t("{{state}}: Succession crisis settled", { state: state.name }),
          detail: t("{{ruler}} consolidated authority over {{claimant}}'s faction.", {
            ruler: `${ruler.title} ${ruler.name}`,
            claimant: pol.successionCrisis.claimantName
          })
        });
        pol.successionCrisis = null;
      }
    }

    ruler.age = rn(ruler.age + years, 2);
    ruler.tenureMonths += months;
    if (pol.heir) pol.heir.age = rn(pol.heir.age + years, 2);

    // Update cabinet cast: traits backfill, aging, loyalty drift, scandals, resignations
    const nextCabinet: CabinetMinister[] = [];
    for (const rawMinister of pol.cabinet ?? []) {
      const m = backfillMinister(rawMinister, state, rng);
      const nextAge = rn(m.age + years, 2);
      if (nextAge >= 72) {
        nextCabinet.push(createMinister(state, m.role, m.estate, rng));
        continue;
      }

      const traitDef = m.trait ? MINISTER_TRAIT_CATALOG[m.trait] : undefined;
      const estateApp = getEstateApproval ? getEstateApproval(state.i, m.estate) : 55;
      const loyaltyDrift =
        ((estateApp - 50) * 0.08 + (legit - 50) * 0.06 + (traitDef?.loyaltyDrift ?? 0) - (hasDisloyalGov ? 0.6 : 0)) *
        months;
      const nextLoyalty = Math.round(minmax((m.loyalty ?? 65) + loyaltyDrift, 0, 100));
      let scandalActive = Boolean(m.scandalActive);

      if (!scandalActive && traitDef) {
        const risk = Math.min(0.4, traitDef.scandalRisk * 0.14 * months * instMods.scandalRiskMult);
        if (rng() < risk) {
          scandalActive = true;
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "minister_scandal",
            headline: t("{{state}}: {{name}} implicated in scandal", { state: state.name, name: m.name }),
            detail: t("{{role}} accused of malpractice (-4 Legitimacy, +3% Graft until purged).", {
              role: CABINET_ROLE_CATALOG[m.role].label()
            })
          });
        }
      }

      if (nextLoyalty <= 12) {
        const replacement = createMinister(state, m.role, m.estate, rng, undefined, undefined, 62);
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "minister_resigned",
          headline: t("{{state}}: {{name}} resigned from Cabinet", { state: state.name, name: m.name }),
          detail: t("{{role}} stepped down amid low loyalty; replaced by {{next}}.", {
            role: CABINET_ROLE_CATALOG[m.role].label(),
            next: replacement.name
          })
        });
        nextCabinet.push(replacement);
        continue;
      }

      nextCabinet.push({
        ...m,
        age: nextAge,
        loyalty: nextLoyalty,
        scandalActive,
        tenureMonths: (m.tenureMonths ?? 0) + months
      });
    }
    pol.cabinet = nextCabinet;

    if (ruler.inRegency && ruler.age >= 16) {
      ruler.inRegency = false;
      delete ruler.regentName;
      delete ruler.regentEstate;
      events.push({
        cycle: nextCycle,
        stateId: state.i,
        kind: "regency",
        headline: t("{{state}}: {{title}} {{name}} comes of age", {
          state: state.name,
          title: ruler.title,
          name: ruler.name
        }),
        detail: t("The regency council dissolves as personal rule begins.")
      });
    }

    // Presidential / Non-hereditary Electoral Cycle (Republics without monarch Head of State)
    if (lawDef.usesElections) {
      const term = pol.termMonths || lawDef.defaultTermMonths || 48;
      pol.nextElectionMonths = (pol.nextElectionMonths ?? term) - months;
      if (pol.nextElectionMonths <= 0) {
        pol.nextElectionMonths = term;
        const keepIncumbent = legit >= 58 && ruler.tenureMonths < term * 2 && rng() < 0.55;
        if (keepIncumbent) {
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "election",
            headline: t("{{state}}: {{title}} {{name}} re-elected", {
              state: state.name,
              title: ruler.title,
              name: ruler.name
            }),
            detail: t("Incumbent mandate renewed for another {{yrs}}-year term.", { yrs: rn(term / 12, 1) })
          });
        } else {
          const reignYears = rn(ruler.tenureMonths / 12, 1);
          const cause: RulerEndCause = legit < 50 ? "voted_out" : "term_ended";
          recordRulerChronicle(pol, {
            name: ruler.name,
            title: ruler.title,
            dynasty: ruler.dynasty,
            role: "ruler",
            startedCycle: Math.max(0, nextCycle - Math.max(1, Math.round(ruler.tenureMonths))),
            endedCycle: nextCycle,
            reignYears,
            causeOfEnd: cause
          });

          const nextName = generatePersonName(state.culture || 0, rng);
          pol.ruler = {
            name: nextName,
            title: pickRulerTitle(pol.constitution, state.formName),
            dynasty: generateDynastyName(state.culture || 0, rng),
            age: 34 + Math.floor(rng() * 24),
            traits: pickDistinctTraits(rng, 2),
            tenureMonths: 0
          };
          if (pol.cabinet?.length) {
            const dominant = ESTATE_IDS[Math.floor(rng() * ESTATE_IDS.length)];
            pol.cabinet = pol.cabinet.map(m =>
              m.role === "treasurer" ? createMinister(state, "treasurer", dominant, rng) : m
            );
          }
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "election",
            headline: t("{{state}}: {{title}} {{name}} elected", {
              state: state.name,
              title: pol.ruler.title,
              name: nextName
            }),
            detail: t("New executive administration seated for a {{yrs}}-year mandate.", { yrs: rn(term / 12, 1) })
          });
        }
      }
      continue;
    }

    const annualMortality = ruler.age >= 75 ? 0.16 : ruler.age >= 65 ? 0.065 : ruler.age >= 50 ? 0.02 : 0.004;
    const deathChance = 1 - (1 - annualMortality) ** years;
    if (rng() < deathChance) {
      recordRulerChronicle(pol, {
        name: ruler.name,
        title: ruler.title,
        dynasty: ruler.dynasty,
        role: "ruler",
        startedCycle: Math.max(0, nextCycle - Math.max(1, Math.round(ruler.tenureMonths))),
        endedCycle: nextCycle,
        reignYears: rn(ruler.tenureMonths / 12, 1),
        causeOfEnd: "natural"
      });

      const title = pickRulerTitle(pol.constitution, state.formName);
      const oldHeir = pol.heir;

      if (lawDef.usesHeir && oldHeir) {
        const isMinor = oldHeir.age < 16;
        const regentEstate = CABINET_ROLE_CATALOG.chancellor.defaultEstate;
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
                regentEstate
              }
            : {})
        };
        pol.heir = {
          name: generatePersonName(state.culture || 0, rng),
          dynasty: oldHeir.dynasty,
          age: Math.max(2, Math.floor(oldHeir.age - 20)),
          traits: pickDistinctTraits(rng, 1),
          claimStrength: 60 + Math.floor(rng() * 35)
        };

        const crisisChance =
          (legit < 40 ? 0.45 : 0) +
          (oldHeir.claimStrength < 48 ? 0.35 : 0) +
          (isMinor && legit < 55 ? 0.25 : 0) +
          lawDef.crisisBaseRisk * (legit < 55 ? 0.7 : 0.15);

        if (rng() < crisisChance) {
          const claimantEstate = getLowestApprovalEstate(state.i);
          const claimantName = generatePersonName(state.culture || 0, rng);
          pol.successionCrisis = {
            active: true,
            monthsRemaining: 12 + Math.floor(rng() * 13),
            claimantName,
            claimantEstate,
            legitimacyDrag: 15
          };
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "succession_crisis",
            headline: t("{{state}}: Succession crisis under {{title}} {{name}}", {
              state: state.name,
              title,
              name: pol.ruler.name
            }),
            detail: t("Pretender {{claimant}} challenges House {{dynasty}}!", {
              claimant: claimantName,
              dynasty: pol.ruler.dynasty
            })
          });
        } else {
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: isMinor ? "regency" : "succession",
            headline: t("{{state}}: {{title}} {{name}} ascends the throne", {
              state: state.name,
              title,
              name: pol.ruler.name
            }),
            detail: isMinor
              ? t("Age {{age}} — Regency led by {{regent}}.", {
                  age: Math.floor(pol.ruler.age),
                  regent: pol.ruler.regentName || ""
                })
              : t("House {{dynasty}} continues smoothly.", { dynasty: pol.ruler.dynasty })
          });
        }
      } else {
        const nextName = generatePersonName(state.culture || 0, rng);
        pol.ruler = {
          name: nextName,
          title,
          dynasty: generateDynastyName(state.culture || 0, rng),
          age: 40 + Math.floor(rng() * 22),
          traits: pickDistinctTraits(rng, 2),
          tenureMonths: 0
        };
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "succession",
          headline: t("{{state}}: {{title}} {{name}} chosen to rule", {
            state: state.name,
            title,
            name: nextName
          }),
          detail: t("Selected under {{law}}.", { law: lawDef.label() })
        });
      }
    }
  }

  appendLeadershipLog(events);
  return events;
}
