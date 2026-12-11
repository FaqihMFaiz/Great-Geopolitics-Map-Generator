import { getDoctrineOption, getTheologyOption, RELIGION_TENET_CATALOG, validateTenetSelection } from "@/data/religions";
import { Pack } from "@/model/graph/pack-generator";
import { Diplomacy } from "@/model/political/diplomacy";
import {
  backfillLivingReligions,
  canDeclareHolyWar,
  createLivingReligionData,
  ensureReligionTheology,
  forgetReligionCache,
  generateReligionLexicon,
  generateTheologyReligionName,
  getHolySiteOwnershipSummary,
  getMajorityReligionId,
  getOfficialReligionId,
  getReligionById,
  getStateReligionEffects,
  isSecularState,
  refreshAllHolySiteOwnership
} from "@/model/society/religion-modifiers";
import type { Religion } from "@/model/society/religions-generator";
import type { CasusBelliKind, DiplomaticWar } from "@/types/diplomacy";
import type { RulerTraitId } from "@/types/politics";
import type {
  DoctrineSlotId,
  HolySite,
  HolySiteBonusKind,
  LivingReligionData,
  MilitancyDoctrine,
  ReligionChronicleEntry,
  ReligionLexicon,
  ReligionTenetId,
  TheologyPillarId
} from "@/types/religions";
import { t } from "@/utils/i18n";
import { abbreviate } from "@/utils/language-utils";
import { minmax, rn } from "@/utils/number-utils";
import { requireName } from "@/utils/validation-utils";

const HEAD_SUCCESSION_NAMES = [
  "Benedict",
  "Aeliana",
  "Cyprian",
  "Valerius",
  "Sophronia",
  "Damian",
  "Eulalia",
  "Nicodemus",
  "Severin",
  "Marcella"
];

function getCurrentCycle(): number {
  return pack?.states?.[0]?.economy?.simCycle ?? pack?.states?.[0]?.worldDiplomacy?.cycle ?? 0;
}

function appendReligionLog(religion: Religion, entry: ReligionChronicleEntry): void {
  if (!religion.living) return;
  religion.living.log ??= [];
  religion.living.log.unshift(entry);
  if (religion.living.log.length > 30) religion.living.log.length = 30;
}

class LivingReligionsModule {
  backfillDefaults(force = false): void {
    backfillLivingReligions(force);
  }

  ensureLiving(religionId: number): LivingReligionData | null {
    const rel = getReligionById(religionId);
    if (!rel) return null;
    if (!rel.living) createLivingReligionData(rel);
    else if (!rel.living.theology) ensureReligionTheology(rel);
    return rel.living ?? null;
  }

  setTheologyPillar(religionId: number, pillar: TheologyPillarId, value: string): { ok: boolean; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };

    const opt = getTheologyOption(pillar, value);
    if (opt.id !== value) return { ok: false, reason: t("Invalid theology option.") };

    const th = ensureReligionTheology(rel);
    (th as unknown as Record<string, unknown>)[pillar] = value;

    appendReligionLog(rel, {
      cycle: getCurrentCycle(),
      kind: "theology",
      summary: t("Theology revised: {{pillar}} → {{val}}", { pillar, val: opt.shortLabel() })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  setLexiconField(religionId: number, field: keyof ReligionLexicon, value: string): { ok: boolean; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };

    const th = ensureReligionTheology(rel);
    const clean = value.trim();
    if (!clean) return { ok: false, reason: t("Value cannot be empty.") };
    th.lexicon[field] = clean;
    if (field === "primateTitle" && living.headOfFaith && living.doctrines.headOfFaith !== "temporal") {
      living.headOfFaith.title = clean;
    }
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  setCustomCreed(religionId: number, text: string): { ok: boolean } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false };
    const th = ensureReligionTheology(rel);
    const clean = text.trim();
    if (clean) th.customCreed = clean;
    else delete th.customCreed;
    Pack.markChanged();
    return { ok: true };
  }

  renameReligion(religionId: number, rawName: string): { ok: boolean; name?: string; reason?: string } {
    const rel = getReligionById(religionId);
    if (!rel) return { ok: false, reason: t("Religion not found.") };
    const clean = rawName.trim();
    if (!clean) return { ok: false, reason: t("Religion name cannot be empty.") };
    rel.name = requireName(clean);
    rel.code = abbreviate(
      rel.name,
      (pack.religions ?? []).flatMap(other => (other && other !== rel && other.code ? [other.code] : []))
    );
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true, name: rel.name };
  }

  regenerateNameFromTheology(religionId: number): { ok: boolean; name?: string; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };
    const th = ensureReligionTheology(rel);
    const nextName = generateTheologyReligionName(
      rel,
      living.doctrines,
      living.tenets,
      th,
      Math.abs(religionId * 31 + living.fervor + Math.floor(Math.random() * 97))
    );
    rel.name = nextName;
    rel.code = abbreviate(
      rel.name,
      (pack.religions ?? []).flatMap(other => (other && other !== rel && other.code ? [other.code] : []))
    );
    appendReligionLog(rel, {
      cycle: getCurrentCycle(),
      kind: "theology",
      summary: t("Faith renamed to {{name}}", { name: rel.name })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true, name: rel.name };
  }

  regenerateLexicon(religionId: number): { ok: boolean; lexicon?: ReligionLexicon; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };
    const th = ensureReligionTheology(rel);
    const nextLex = generateReligionLexicon(
      rel,
      living.doctrines,
      th,
      Math.abs(religionId * 29 + living.fervor + Math.floor(Math.random() * 89))
    );
    th.lexicon = nextLex;
    if (living.headOfFaith && living.doctrines.headOfFaith !== "temporal") {
      living.headOfFaith.title = nextLex.primateTitle;
    }
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true, lexicon: nextLex };
  }

  setDoctrine(religionId: number, slot: DoctrineSlotId, value: string): { ok: boolean; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };

    const opt = getDoctrineOption(slot, value);
    if (opt.id !== value) return { ok: false, reason: t("Invalid doctrine option.") };

    (living.doctrines as unknown as Record<string, unknown>)[slot] = value;

    if (slot === "militancy") {
      const mil = value as MilitancyDoctrine;
      living.tenets = living.tenets.filter(tid => !RELIGION_TENET_CATALOG[tid]?.incompatibleMilitancy?.includes(mil));
    }

    if (slot === "headOfFaith") {
      if (value === "none") {
        living.headOfFaith = null;
      } else {
        const primary = living.holySites.find(s => s.primary) ?? living.holySites[0];
        const temporalHost =
          value === "temporal"
            ? (pack?.states ?? []).find(
                st => st?.i && !st.removed && !isSecularState(st) && getMajorityReligionId(st) === religionId
              )
            : undefined;
        living.headOfFaith = {
          title: value === "temporal" ? t("Sacred Sovereign") : t("Supreme Primate"),
          name: temporalHost?.politics?.ruler?.name || living.headOfFaith?.name || t("Arch-Prelate"),
          age: living.headOfFaith?.age ?? 48,
          traits: living.headOfFaith?.traits ?? living.doctrines.virtues.slice(0, 2),
          seatBurgId: primary?.burgId,
          seatStateId: temporalHost?.i ?? primary?.stateId,
          temporalStateId: temporalHost?.i,
          tenureMonths: living.headOfFaith?.tenureMonths ?? 0,
          piety: living.headOfFaith?.piety ?? 70
        };
      }
    }

    appendReligionLog(rel, {
      cycle: getCurrentCycle(),
      kind: "doctrine",
      summary: t("Doctrine updated: {{slot}} → {{val}}", { slot, val: opt.shortLabel() })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  setTenets(religionId: number, tenets: ReligionTenetId[]): { ok: boolean; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };

    if (tenets.length > 3) return { ok: false, reason: t("A religion can hold at most 3 tenets.") };
    const check = validateTenetSelection(tenets, living.doctrines.militancy);
    if (!check.ok) return check;

    living.tenets = [...tenets];
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  setVirtuesAndSins(
    religionId: number,
    virtues: RulerTraitId[],
    sins: RulerTraitId[]
  ): { ok: boolean; reason?: string } {
    const living = this.ensureLiving(religionId);
    if (!living) return { ok: false, reason: t("Religion not found.") };

    const cleanVirtues = Array.from(new Set(virtues)).slice(0, 3);
    const virtueSet = new Set(cleanVirtues);
    const cleanSins = Array.from(new Set(sins))
      .filter(s => !virtueSet.has(s))
      .slice(0, 3);

    living.doctrines.virtues = cleanVirtues;
    living.doctrines.sins = cleanSins;
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  setFervor(religionId: number, value: number): void {
    const living = this.ensureLiving(religionId);
    if (!living) return;
    living.fervor = Math.round(minmax(value, 0, 100));
    forgetReligionCache();
    Pack.markChanged();
  }

  addHolySite(
    religionId: number,
    opts: { burgId?: number; cellId?: number; name?: string; bonusKind?: HolySiteBonusKind }
  ): { ok: boolean; site?: HolySite; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };
    if (living.holySites.length >= 6) {
      return { ok: false, reason: t("A religion can sustain at most 6 Holy Sites.") };
    }

    const burg = opts.burgId ? pack?.burgs?.[opts.burgId] : undefined;
    const cellId = burg && !burg.removed ? burg.cell : (opts.cellId ?? -1);
    if (cellId < 0) return { ok: false, reason: t("Select a valid burg or cell.") };
    if (living.holySites.some(hs => hs.cellId === cellId || (burg?.i && hs.burgId === burg.i))) {
      return { ok: false, reason: t("That location is already a Holy Site for this faith.") };
    }

    const bonusKind = opts.bonusKind ?? "pilgrimage";
    const site: HolySite = {
      id: `hs-${religionId}-${Date.now().toString(36)}-${living.holySites.length + 1}`,
      name: opts.name?.trim() || (burg?.name ? `${burg.name} Shrine` : `${rel.name.split(" ")[0]} Shrine #${cellId}`),
      cellId,
      burgId: burg?.i,
      stateId: burg?.state || pack?.cells?.state?.[cellId] || undefined,
      bonusKind,
      primary: living.holySites.length === 0
    };
    living.holySites.push(site);
    refreshAllHolySiteOwnership();
    Pack.markChanged();
    return { ok: true, site };
  }

  removeHolySite(religionId: number, siteId: string): { ok: boolean; reason?: string } {
    const living = this.ensureLiving(religionId);
    if (!living) return { ok: false, reason: t("Religion not found.") };
    if (living.holySites.length <= 1) {
      return { ok: false, reason: t("Cannot remove the final Holy Site of a faith.") };
    }
    const idx = living.holySites.findIndex(s => s.id === siteId);
    if (idx === -1) return { ok: false, reason: t("Holy Site not found.") };
    const [removed] = living.holySites.splice(idx, 1);
    if (removed.primary && living.holySites[0]) {
      living.holySites[0].primary = true;
    }
    refreshAllHolySiteOwnership();
    Pack.markChanged();
    return { ok: true };
  }

  setPrimaryHolySite(religionId: number, siteId: string): { ok: boolean; reason?: string } {
    const living = this.ensureLiving(religionId);
    if (!living) return { ok: false, reason: t("Religion not found.") };
    const target = living.holySites.find(s => s.id === siteId);
    if (!target) return { ok: false, reason: t("Holy Site not found.") };
    for (const hs of living.holySites) hs.primary = hs.id === siteId;
    refreshAllHolySiteOwnership();
    Pack.markChanged();
    return { ok: true };
  }

  requestCoronationBlessing(stateId: number): { ok: boolean; reason?: string } {
    const state = pack?.states?.[stateId];
    if (!state?.i || state.removed) return { ok: false, reason: t("State not found.") };
    if (isSecularState(state)) {
      return { ok: false, reason: t("Secular states have no official religion and cannot seek coronation blessings.") };
    }
    const relId = getOfficialReligionId(state);
    const rel = getReligionById(relId);
    const living = rel ? this.ensureLiving(rel.i) : null;
    if (!rel || !living) return { ok: false, reason: t("State has no official religion.") };
    if (living.doctrines.headOfFaith === "none" || !living.headOfFaith) {
      return { ok: false, reason: t("This faith has no Head of Faith to anoint rulers.") };
    }

    const cycle = getCurrentCycle();
    if ((living.excommunicatedStates[stateId] ?? -1) > cycle) {
      return { ok: false, reason: t("An excommunicated sovereign cannot receive a Coronation Blessing.") };
    }

    const effects = getStateReligionEffects(state);
    if (effects.matchingSins.length >= 2 && Diplomacy.getEditMode() !== "sandbox") {
      return { ok: false, reason: t("The Primate refuses to bless a ruler bearing multiple religious sins.") };
    }

    if (Diplomacy.getEditMode() !== "sandbox" && (state.economy?.treasury ?? 0) > 10) {
      state.economy.treasury = rn(state.economy.treasury * 0.96, 2);
    }
    living.blessedStates[stateId] = cycle + 36;
    living.fervor = Math.min(100, living.fervor + 2);

    appendReligionLog(rel, {
      cycle,
      kind: "blessing",
      stateId,
      summary: t("{{head}} bestowed a Coronation Blessing upon {{state}}.", {
        head: living.headOfFaith.title,
        state: state.fullName || state.name
      })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  petitionExcommunication(actorId: number, targetId: number): { ok: boolean; reason?: string } {
    const actor = pack?.states?.[actorId];
    const target = pack?.states?.[targetId];
    if (!actor?.i || actor.removed || !target?.i || target.removed || actorId === targetId) {
      return { ok: false, reason: t("Select a valid target realm.") };
    }
    if (isSecularState(actor)) {
      return { ok: false, reason: t("Secular states cannot petition ecclesiastical excommunications.") };
    }
    if (isSecularState(target)) {
      return { ok: false, reason: t("Secular states are immune to excommunication.") };
    }

    const relA = getOfficialReligionId(actor);
    const relB = getOfficialReligionId(target);
    if (!relA || relA !== relB) {
      return { ok: false, reason: t("Excommunication only applies against realms of the same official faith.") };
    }

    const rel = getReligionById(relA);
    const living = rel ? this.ensureLiving(relA) : null;
    if (!rel || !living || living.doctrines.headOfFaith === "none" || !living.headOfFaith) {
      return { ok: false, reason: t("This faith lacks a Head of Faith to decree excommunication.") };
    }

    const cycle = getCurrentCycle();
    if ((living.excommunicatedStates[targetId] ?? -1) > cycle) {
      return { ok: false, reason: t("Target realm is already excommunicated.") };
    }

    living.excommunicatedStates[targetId] = cycle + 48;
    delete living.blessedStates[targetId];
    living.fervor = Math.max(10, living.fervor - 3);

    appendReligionLog(rel, {
      cycle,
      kind: "excommunication",
      stateId: targetId,
      summary: t("{{target}} was excommunicated at the petition of {{actor}}.", {
        target: target.fullName || target.name,
        actor: actor.fullName || actor.name
      })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  liftExcommunication(religionId: number, targetId: number): { ok: boolean; reason?: string } {
    const rel = getReligionById(religionId);
    const living = this.ensureLiving(religionId);
    const target = pack?.states?.[targetId];
    if (!rel || !living) return { ok: false, reason: t("Religion not found.") };
    if (!living.excommunicatedStates[targetId]) {
      return { ok: false, reason: t("Realm is not currently excommunicated.") };
    }

    delete living.excommunicatedStates[targetId];
    appendReligionLog(rel, {
      cycle: getCurrentCycle(),
      kind: "lifted",
      stateId: targetId,
      summary: t("Excommunication lifted on {{target}}.", {
        target: target?.fullName || target?.name || `#${targetId}`
      })
    });
    forgetReligionCache();
    Pack.markChanged();
    return { ok: true };
  }

  callSacredWar(actorId: number, targetId: number): { ok: boolean; war?: DiplomaticWar; reason?: string } {
    const check = canDeclareHolyWar(actorId, targetId);
    if (!check.holyWar && !check.reclaimHolySite) {
      return { ok: false, reason: check.reason || t("Sacred War prerequisites not met.") };
    }
    const actor = pack?.states?.[actorId];
    const relId = getOfficialReligionId(actor);
    const rel = getReligionById(relId);
    if (!rel?.living) return { ok: false, reason: t("Official religion not found.") };

    const cb: CasusBelliKind = check.reclaimHolySite ? "reclaim_holy_site" : "holy_war";
    const extraAttackers: number[] = [];
    for (const st of pack?.states ?? []) {
      if (!st?.i || st.removed || st.i === actorId || st.i === targetId) continue;
      if (isSecularState(st) || getOfficialReligionId(st) !== relId) continue;
      if (st.diplomacy?.[actorId] === "Ally" || st.form === "Theocracy") {
        extraAttackers.push(st.i);
        if (extraAttackers.length >= 2) break;
      }
    }

    const res = Diplomacy.declareWar(actorId, targetId, cb, {
      force: true,
      extraAttackers
    });
    if (!res.ok) return res;

    rel.living.fervor = Math.max(15, rel.living.fervor - 10);
    appendReligionLog(rel, {
      cycle: getCurrentCycle(),
      kind: "sacred_war",
      stateId: actorId,
      summary: t("{{actor}} proclaimed a {{cb}} against {{target}}.", {
        actor: actor?.fullName || actor?.name || `#${actorId}`,
        cb: cb === "reclaim_holy_site" ? t("Holy Site Crusade") : t("Sacred War"),
        target: pack?.states?.[targetId]?.fullName || pack?.states?.[targetId]?.name || `#${targetId}`
      })
    });
    forgetReligionCache();
    return res;
  }

  advanceCycle(monthsPerStep: number, nextCycle: number, rng: () => number): void {
    if (!pack?.religions?.length) return;
    this.backfillDefaults(false);
    refreshAllHolySiteOwnership();

    const activeReligions = pack.religions.filter(r => r?.i && !r.removed && r.living);
    const statesByRel = new Map<number, number[]>();

    for (const st of pack.states ?? []) {
      if (!st?.i || st.removed) continue;
      const off = getOfficialReligionId(st);
      if (off) {
        let list = statesByRel.get(off);
        if (!list) {
          list = [];
          statesByRel.set(off, list);
        }
        list.push(st.i);
      }
    }

    for (const rel of activeReligions) {
      const living = rel.living!;
      const summary = getHolySiteOwnershipSummary(rel);

      for (const sIdStr of Object.keys(living.blessedStates)) {
        const sId = Number(sIdStr);
        const st = pack.states?.[sId];
        if (!st || st.removed || isSecularState(st) || living.blessedStates[sId] <= nextCycle) {
          delete living.blessedStates[sId];
        }
      }
      for (const sIdStr of Object.keys(living.excommunicatedStates)) {
        const sId = Number(sIdStr);
        const st = pack.states?.[sId];
        if (!st || st.removed || isSecularState(st) || living.excommunicatedStates[sId] <= nextCycle) {
          delete living.excommunicatedStates[sId];
        }
      }

      let fervorFloor = 15;
      for (const tid of living.tenets) {
        const floor = RELIGION_TENET_CATALOG[tid]?.fervorFloor || 0;
        if (floor > fervorFloor) fervorFloor = floor;
      }

      let targetFervor = rel.type === "Heresy" ? 68 : 54;
      targetFervor += summary.heldByFaith * 4;
      targetFervor -= summary.heldByHostile * 9;
      targetFervor -= summary.heldBySecular * 2; // Open secular stewardship causes only mild tension
      if (living.doctrines.pluralism === "fundamentalist") targetFervor += 8;
      else if (living.doctrines.pluralism === "pluralist") targetFervor -= 6;

      targetFervor = minmax(targetFervor, fervorFloor, 96);
      const driftRate = Math.min(0.45, 0.12 * monthsPerStep);
      living.fervor = Math.round(minmax(living.fervor + (targetFervor - living.fervor) * driftRate, fervorFloor, 100));

      const confessionalIds = statesByRel.get(rel.i) ?? [];
      for (const sId of confessionalIds) {
        const st = pack.states?.[sId];
        if (!st?.politics?.regimeState) continue;
        if (st.form === "Theocracy" || st.politics.constitution?.executive === "supreme_cleric") {
          const cur = st.politics.regimeState.religiousFervor ?? living.fervor;
          st.politics.regimeState.religiousFervor = Math.round(minmax(cur + (living.fervor - cur) * 0.35, 0, 100));
        }
      }

      if (living.headOfFaith) {
        const hof = living.headOfFaith;
        hof.tenureMonths += monthsPerStep;
        if (living.doctrines.headOfFaith === "temporal" && hof.temporalStateId) {
          const host = pack.states?.[hof.temporalStateId];
          if (host?.politics?.ruler) {
            hof.name = host.politics.ruler.name;
            hof.age = host.politics.ruler.age;
            hof.traits = host.politics.ruler.traits.slice(0, 2);
          }
        } else {
          hof.age = rn(hof.age + monthsPerStep / 12, 1);
          const deathChance = hof.age >= 86 ? 1 : hof.age >= 72 ? 0.14 * monthsPerStep : 0;
          if (deathChance > 0 && rng() < deathChance) {
            const nextName = HEAD_SUCCESSION_NAMES[Math.floor(rng() * HEAD_SUCCESSION_NAMES.length)];
            hof.name = nextName;
            hof.age = 42 + Math.floor(rng() * 18);
            hof.tenureMonths = 0;
            hof.traits = living.doctrines.virtues.slice(0, 2);
            appendReligionLog(rel, {
              cycle: nextCycle,
              kind: "succession",
              summary: t("Conclave elected {{name}} as the new {{title}}.", {
                name: nextName,
                title: hof.title
              })
            });
          }
        }

        // Restrained AI Spiritual Head blessings (skip secular states)
        if (
          living.doctrines.headOfFaith === "spiritual" &&
          confessionalIds.length > 0 &&
          rng() < 0.04 * monthsPerStep
        ) {
          const pickId = confessionalIds[Math.floor(rng() * confessionalIds.length)];
          const st = pack.states?.[pickId];
          if (st && !isSecularState(st) && !(living.excommunicatedStates[pickId] > nextCycle)) {
            const eff = getStateReligionEffects(st);
            if (eff.matchingVirtues.length > 0 && !eff.blessed) {
              living.blessedStates[pickId] = nextCycle + 24;
            } else if (eff.matchingSins.length >= 2 && living.fervor >= 60 && rng() < 0.35) {
              living.excommunicatedStates[pickId] = nextCycle + 30;
            }
          }
        }
      }
    }

    forgetReligionCache();
  }
}

export const LivingReligions = new LivingReligionsModule();
