import {
  CABINET_ROLE_CATALOG,
  CABINET_ROLE_IDS,
  ESTATE_IDS,
  pickDefaultSuccessionLaw,
  pickRulerTitle,
  RULER_TRAIT_CATALOG,
  RULER_TRAIT_IDS,
  SUCCESSION_LAW_CATALOG
} from "@/data/politics";
import type { State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Names } from "@/model/society/names-generator";
import type {
  CabinetMinister,
  CabinetRoleId,
  Constitution,
  EstateId,
  Heir,
  PoliticalEventEntry,
  Ruler,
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
      if (candidate && candidate.length >= 2) return candidate;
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
      if (candidate && candidate.length >= 2) return candidate;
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

export function createMinister(
  state: State,
  role: CabinetRoleId,
  estate: EstateId,
  rng: () => number,
  skillOverride?: number
): CabinetMinister {
  const skill = skillOverride ?? 1 + Math.floor(rng() * 5);
  return {
    role,
    name: generatePersonName(state.culture || 0, rng),
    estate,
    skill: minmax(skill, 1, 5),
    age: 29 + Math.floor(rng() * 26)
  };
}

export function generateLeadership(
  state: State,
  constitution: Constitution,
  rng: () => number
): Pick<StatePolitics, "ruler" | "heir" | "successionLaw" | "termMonths" | "nextElectionMonths" | "cabinet"> {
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

  const termMonths = lawDef.usesElections ? lawDef.defaultTermMonths || 48 : undefined;
  const nextElectionMonths = lawDef.usesElections ? 12 + Math.floor(rng() * (termMonths || 48)) : undefined;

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

  return { ruler, heir, successionLaw, termMonths, nextElectionMonths, cabinet };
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

      // Deterministic ~32% pairing without mutating Math.random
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
  crisis: SuccessionCrisisState | null | undefined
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

function appendLogEntries(entries: PoliticalEventEntry[]): void {
  const root = pack.states?.[0]?.politics;
  if (!root || !entries.length) return;
  root.politicalLog ??= [];
  root.politicalLog.unshift(...entries);
  if (root.politicalLog.length > 40) {
    root.politicalLog = root.politicalLog.slice(0, 40);
  }
}

export function advancePoliticalCycle(
  months: number,
  nextCycle: number,
  rng: () => number,
  getStateLegitimacy: (stateId: number) => number,
  getLowestApprovalEstate: (stateId: number) => EstateId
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

    // Active succession crisis countdown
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

    // Age ruler, heir, and cabinet ministers; retire elders in cabinet
    ruler.age = rn(ruler.age + years, 2);
    ruler.tenureMonths += months;
    if (pol.heir) pol.heir.age = rn(pol.heir.age + years, 2);
    pol.cabinet = (pol.cabinet ?? []).map(m => {
      const nextAge = rn(m.age + years, 2);
      if (nextAge >= 72) return createMinister(state, m.role, m.estate, rng);
      return { ...m, age: nextAge };
    });

    // End child regency at age 16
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

    // Electoral cycle for republics / elected leadership
    if (lawDef.usesElections) {
      const term = pol.termMonths || lawDef.defaultTermMonths || 48;
      pol.nextElectionMonths = (pol.nextElectionMonths ?? term) - months;
      if (pol.nextElectionMonths <= 0) {
        pol.nextElectionMonths = term;
        const legit = getStateLegitimacy(state.i);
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
          const nextName = generatePersonName(state.culture || 0, rng);
          pol.ruler = {
            name: nextName,
            title: pickRulerTitle(pol.constitution, state.formName),
            dynasty: generateDynastyName(state.culture || 0, rng),
            age: 34 + Math.floor(rng() * 24),
            traits: pickDistinctTraits(rng, 2),
            tenureMonths: 0
          };
          // Rotate Treasurer on administration handover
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

    // Lifetime ruler mortality check
    const annualMortality = ruler.age >= 75 ? 0.16 : ruler.age >= 65 ? 0.065 : ruler.age >= 50 ? 0.02 : 0.004;
    const deathChance = 1 - (1 - annualMortality) ** years;
    if (rng() < deathChance) {
      const legit = getStateLegitimacy(state.i);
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
        // Non-hereditary lifelong executive (Elective Crown, Conclave, Marshal Appointment)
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

  appendLogEntries(events);
  return events;
}
