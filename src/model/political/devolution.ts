import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { Diplomacy } from "@/model/political/diplomacy";
import { Emblems } from "@/model/political/emblems-generator";
import { Politics } from "@/model/political/politics";
import { type Province, Provinces } from "@/model/political/provinces-generator";
import { Regions } from "@/model/political/regions";
import { type State, States } from "@/model/political/states-generator";
import { invalidateWorldCellPoliticsIndex } from "@/model/political/unrest";
import type { SubjectTier } from "@/types/diplomacy";
import type { PoliticalEditMode, PoliticalEventEntry } from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

const MAX_CONCURRENT_INTEGRATIONS = 2;

function appendPoliticalEvent(event: PoliticalEventEntry): void {
  const rootPol = pack.states?.[0]?.politics;
  if (!rootPol) return;
  rootPol.politicalLog ??= [];
  rootPol.politicalLog.unshift(event);
  if (rootPol.politicalLog.length > 80) rootPol.politicalLog.length = 80;
}

/** Devolves a contiguous non-capital Macro-Region into a v0.4 sovereign Subject realm */
export function devolveMacroRegion(
  stateId: number,
  regionId: string,
  tier: SubjectTier = "vassal",
  _opts?: { mode?: PoliticalEditMode }
): { ok: boolean; subjectStateId?: number; subjectName?: string; reason?: string } {
  const overlord = pack.states?.[stateId];
  if (!overlord?.i || overlord.removed || overlord.lock) {
    return { ok: false, reason: t("This state cannot devolve regions.") };
  }
  Regions.backfillState(overlord);

  const macroRegions = overlord.politics?.macroRegions ?? [];
  const region = macroRegions.find(r => r.id === regionId);
  if (!region) return { ok: false, reason: t("Macro-Region not found.") };
  if (region.isCapitalRegion || macroRegions.length < 2) {
    return { ok: false, reason: t("Cannot devolve the Crown Capital Region.") };
  }

  const capProvId = Autonomy.getCapitalProvinceId(overlord);
  if (capProvId && region.provinceIds.includes(capProvId)) {
    return { ok: false, reason: t("Cannot devolve a region containing the state capital.") };
  }

  const { cells, burgs, cultures } = pack;
  if (!cells?.i) return { ok: false, reason: t("Cell grid unavailable for devolution.") };

  const regionProvSet = new Set(region.provinceIds);
  const regionCells: number[] = [];
  const cellProvMap = new Map<number, number>();
  const overlordCapCell = overlord.capital ? (burgs?.[overlord.capital]?.cell ?? -1) : -1;

  for (let idx = 0; idx < cells.i.length; idx++) {
    const c = cells.i[idx];
    const pId = cells.province?.[c] || 0;
    if (cells.state[c] === stateId && regionProvSet.has(pId) && c !== overlordCapCell) {
      regionCells.push(c);
      cellProvMap.set(c, pId);
    }
  }
  if (!regionCells.length) {
    return { ok: false, reason: t("No land cells found inside this Macro-Region.") };
  }

  const cellSet = new Set(regionCells);
  const seatProv = pack.provinces?.[region.seatProvinceId];
  const seatBurg = seatProv?.burg ? burgs?.[seatProv.burg] : undefined;
  let capBurg =
    seatBurg?.i && !seatBurg.removed && !seatBurg.capital && cellSet.has(seatBurg.cell) ? seatBurg : undefined;
  if (!capBurg) {
    capBurg = (burgs ?? [])
      .filter(b => b?.i && !b.removed && !b.capital && cellSet.has(b.cell))
      .sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  }
  if (!capBurg) {
    return { ok: false, reason: t("Region needs at least one town to serve as subject capital.") };
  }

  const savedProvs = region.provinceIds
    .map(pid => pack.provinces?.[pid])
    .filter((p): p is Province => Boolean(p?.i && !p.removed && p.state === stateId));

  const takenNames = new Set((pack.states ?? []).filter(s => s?.i && !s.removed).map(s => s.name));
  const rawName = region.name.trim() || seatProv?.name || capBurg.name || "Vassal March";
  const stateName = takenNames.has(rawName) ? `${rawName} (${overlord.name.slice(0, 3)})` : rawName;
  const majCulture = capBurg.culture || cells.culture?.[capBurg.cell] || overlord.culture;
  const coa = seatProv?.coa
    ? JSON.parse(JSON.stringify(seatProv.coa))
    : Emblems.generate(capBurg.coa, 0.4, null, cultures?.[majCulture]?.type || "Generic");

  // Detach region and clean overlord references before States.found mutates state arrays
  if (overlord.politics) {
    overlord.politics.macroRegions = macroRegions.filter(r => r.id !== regionId);
    if (overlord.politics.autonomousProvinces) {
      overlord.politics.autonomousProvinces = overlord.politics.autonomousProvinces.filter(
        id => !regionProvSet.has(id)
      );
    }
    if (overlord.politics.provinceSeparatism) {
      for (const pid of region.provinceIds) delete overlord.politics.provinceSeparatism[pid];
    }
  }

  // Ensure neutral chronicle slot exists before States.found records independence
  if (pack.states?.[0]) pack.states[0].diplomacy ??= [];
  const newId = States.found(stateName, capBurg.i, coa, regionCells, majCulture);
  const child = pack.states[newId];
  if (!child) return { ok: false, reason: t("Failed to create subject realm.") };

  // Restore original province partitions and ownership onto the devolved subject
  for (const [c, pid] of cellProvMap) {
    cells.province[c] = pid;
  }
  for (const prov of savedProvs) {
    prov.state = newId;
    prov.removed = false;
    if (prov.i === region.seatProvinceId) prov.burg = capBurg.i;
  }
  child.provinces = savedProvs.map(p => p.i);
  overlord.provinces = (overlord.provinces ?? []).filter(id => !regionProvSet.has(id));
  child.culture = majCulture;
  child.economy.treasuryReserve = rn(Math.max(25, (overlord.economy?.treasuryReserve || 0) * 0.14), 2);

  Politics.backfillDefaults();
  if (child.politics) {
    if (overlord.politics?.laws) child.politics.laws = { ...overlord.politics.laws };
    if (overlord.politics?.culturalPolicy) child.politics.culturalPolicy = overlord.politics.culturalPolicy;
    child.politics.ruler = {
      name: region.governor.name,
      title: region.governor.title,
      dynasty:
        tier === "personal_union" && overlord.politics?.ruler?.dynasty
          ? overlord.politics.ruler.dynasty
          : region.governor.name,
      age: region.governor.age,
      traits: ["reformer"],
      tenureMonths: 0
    };
  }
  Autonomy.backfillState(child);
  Regions.backfillState(child);

  Diplomacy.setSubjectRelation(stateId, newId, tier, { force: true });

  const cycle = pack.states?.[0]?.worldDiplomacy?.cycle || 0;
  appendPoliticalEvent({
    cycle,
    stateId,
    kind: "region_devolved",
    headline: t("{{state}}: Devolved {{region}}", { state: overlord.name, region: region.name }),
    detail: t("Established {{subject}} as a loyal subject realm.", { subject: child.fullName || child.name })
  });

  if (typeof Provinces.getPoles === "function") Provinces.getPoles();
  if (typeof Provinces.collectStatistics === "function") Provinces.collectStatistics();
  Politics.clearCache();
  invalidateWorldCellPoliticsIndex();
  if (typeof Pack?.markChanged === "function") Pack.markChanged();

  return { ok: true, subjectStateId: newId, subjectName: child.fullName || child.name };
}

export function computeIntegrationMonthlyRate(overlord: State, subject: State): number {
  const provCount = Math.max(1, subject.provinces?.length || 1);
  const totalPop = (subject.rural || 0) + (subject.urban || 0);
  let rate = 4.2 / (1 + provCount * 0.45 + totalPop / 250);

  if (overlord.politics?.constitution?.structure === "unitary") rate *= 1.2;
  if (overlord.politics?.laws?.bureaucracy === "merit_civil_service") rate *= 1.15;
  if (overlord.culture && overlord.culture === subject.culture) rate *= 1.2;
  if (subject.diplomacyMeta?.subjectTier === "personal_union") rate *= 1.15;

  return rn(minmax(rate, 0.8, 5.5), 2);
}

export function startSubjectIntegration(
  overlordId: number,
  subjectId: number,
  opts?: { force?: boolean }
): { ok: boolean; reason?: string } {
  const overlord = pack.states?.[overlordId];
  const subject = pack.states?.[subjectId];
  if (!overlord?.i || overlord.removed || !subject?.i || subject.removed) {
    return { ok: false, reason: t("Subject realm is unavailable.") };
  }
  if (Diplomacy.getOverlordId(subjectId) !== overlordId) {
    return { ok: false, reason: t("Target is not your subject.") };
  }
  if (overlord.diplomacy?.[subjectId] === "Enemy") {
    return { ok: false, reason: t("Cannot integrate a subject during war.") };
  }

  const meta = Diplomacy.ensureStateMeta(subjectId);
  if (meta.integration) {
    return { ok: false, reason: t("Integration is already underway.") };
  }

  const mode = Diplomacy.getEditMode();
  if (mode === "simulation" && !opts?.force) {
    const tier = meta.subjectTier ?? "vassal";
    if (tier === "tributary") {
      return {
        ok: false,
        reason: t("Tributaries cannot be directly annexed; elevate to Vassal or Protectorate first.")
      };
    }
    const lib = Diplomacy.getLibertyDesire(subjectId);
    if ((lib?.total ?? 0) >= 50) {
      return { ok: false, reason: t("Subject Liberty Desire must be below 50% to begin integration.") };
    }
    const op = Diplomacy.getBilateralOpinion(subjectId, overlordId).total;
    if (op < 15) {
      return { ok: false, reason: t("Subject Opinion must be at least +15 to begin integration.") };
    }
    const activeCount = Diplomacy.getSubjectIds(overlordId).filter(
      id => pack.states?.[id]?.diplomacyMeta?.integration?.overlordId === overlordId
    ).length;
    if (activeCount >= MAX_CONCURRENT_INTEGRATIONS) {
      return { ok: false, reason: t("Cannot integrate more than 2 subjects simultaneously.") };
    }
  }

  const root = Diplomacy.ensureRoot();
  const monthlyRate = computeIntegrationMonthlyRate(overlord, subject);
  meta.integration = {
    overlordId,
    progress: 0,
    monthlyRate,
    startedCycle: root.cycle
  };

  Diplomacy.appendLog({
    cycle: root.cycle,
    kind: "subject_integration_started",
    actorId: overlordId,
    targetId: subjectId,
    summary: t("{{overlord}} began integrating {{subject}}", { overlord: overlord.name, subject: subject.name })
  });
  Diplomacy.touch(true);
  return { ok: true };
}

export function cancelSubjectIntegration(overlordId: number, subjectId: number): boolean {
  const subject = pack.states?.[subjectId];
  const integration = subject?.diplomacyMeta?.integration;
  if (!integration || integration.overlordId !== overlordId) return false;
  delete subject!.diplomacyMeta!.integration;
  Diplomacy.touch(true);
  return true;
}

export function completeSubjectIntegration(
  overlordId: number,
  subjectId: number,
  cycleOverride?: number
): { ok: boolean; subjectName?: string } {
  const overlord = pack.states?.[overlordId];
  const subject = pack.states?.[subjectId];
  if (!overlord?.i || overlord.removed || !subject?.i || subject.removed) return { ok: false };

  const subjectName = subject.fullName || subject.name;
  const absorbedProvIds = (subject.provinces ?? []).filter(pid => !pack.provinces?.[pid]?.removed);
  const transferReserve = rn(Math.max(0, (subject.economy?.treasuryReserve || 0) * 0.5), 2);
  if (subject.economy)
    subject.economy.treasuryReserve = rn((subject.economy.treasuryReserve || 0) - transferReserve, 2);

  Diplomacy.clearSubjectMeta(subjectId);
  if (Diplomacy.getStateBloc(subjectId)) {
    Diplomacy.leavePowerBloc(subjectId);
  }
  const root = Diplomacy.ensureRoot();
  root.treaties = root.treaties.filter(tr => tr.fromStateId !== subjectId && tr.toStateId !== subjectId);

  const asSingleProvince = absorbedProvIds.length === 0;
  States.merge(overlordId, [subjectId], asSingleProvince);

  overlord.economy.treasuryReserve = rn((overlord.economy.treasuryReserve || 0) + transferReserve, 2);

  const mergedProvs = (overlord.provinces ?? []).filter(pid => {
    const p = pack.provinces?.[pid];
    return Boolean(
      p?.i && !p.removed && (absorbedProvIds.includes(pid) || (asSingleProvince && p.name === subject.name))
    );
  });
  const targetProvs = absorbedProvIds.length ? absorbedProvIds : mergedProvs;

  for (const pid of targetProvs) {
    const prov = pack.provinces?.[pid];
    if (!prov || prov.removed || prov.state !== overlordId) continue;
    prov.status = "integrated";
    prov.autonomy = 45;
  }

  Regions.backfillState(overlord);
  if (targetProvs.length > 0) {
    Regions.registerRegion(overlordId, subject.name, targetProvs);
  }

  const overMeta = Diplomacy.ensureStateMeta(overlordId);
  overMeta.infamy = minmax(rn(overMeta.infamy + 5, 1), 0, 100);

  const cycle = cycleOverride ?? root.cycle;
  Diplomacy.appendLog({
    cycle,
    kind: "subject_integrated",
    actorId: overlordId,
    targetId: subjectId,
    summary: t("{{overlord}} completed the integration of {{subject}}", {
      overlord: overlord.name,
      subject: subjectName
    })
  });
  appendPoliticalEvent({
    cycle,
    stateId: overlordId,
    kind: "subject_integrated",
    headline: t("{{overlord}}: Integrated {{subject}}", { overlord: overlord.name, subject: subjectName }),
    detail: t("Absorbed {{count}} province(s) as a new Macro-Region.", { count: targetProvs.length })
  });

  Diplomacy.touch(true);
  Politics.clearCache();
  invalidateWorldCellPoliticsIndex();
  if (typeof Pack?.markChanged === "function") Pack.markChanged();
  return { ok: true, subjectName };
}

export function advanceSubjectIntegrations(
  months: number,
  nextCycle: number
): { completed: { overlordId: number; subjectId: number; subjectName: string }[] } {
  const completed: { overlordId: number; subjectId: number; subjectName: string }[] = [];
  if (months <= 0) return { completed };

  for (const subject of pack.states ?? []) {
    if (!subject?.i || subject.removed) continue;
    const integ = subject.diplomacyMeta?.integration;
    if (!integ) continue;

    const overlordId = integ.overlordId;
    const overlord = pack.states?.[overlordId];
    if (!overlord?.i || overlord.removed || Diplomacy.getOverlordId(subject.i) !== overlordId) {
      delete subject.diplomacyMeta!.integration;
      continue;
    }

    if (overlord.diplomacy?.[subject.i] === "Enemy") {
      integ.paused = true;
      integ.pauseReason = t("War between overlord and subject");
      continue;
    }

    const lib = Diplomacy.getLibertyDesire(subject.i);
    if (lib?.rebellious) {
      integ.paused = true;
      integ.pauseReason = t("Subject is rebellious (Liberty Desire >= 65%)");
      continue;
    }

    integ.paused = false;
    delete integ.pauseReason;
    integ.monthlyRate = computeIntegrationMonthlyRate(overlord, subject);
    integ.progress = rn(Math.min(100, integ.progress + integ.monthlyRate * months), 1);

    if (integ.progress >= 100) {
      const done = completeSubjectIntegration(overlordId, subject.i, nextCycle);
      if (done.ok) {
        completed.push({
          overlordId,
          subjectId: subject.i,
          subjectName: done.subjectName || subject.name
        });
      }
    }
  }

  return { completed };
}
