import { getProvinceStatusDef, PROVINCE_CHARTER_CATALOG } from "@/data/autonomy";
import { getLawOption } from "@/data/laws";
import { CULTURAL_POLICY_CATALOG, POLITICAL_CRISIS_CATALOG, pickRulerTitle } from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { Emblems } from "@/model/political/emblems-generator";
import { computeInstitutionModifiers } from "@/model/political/institutions";
import { computeLawModifiers } from "@/model/political/law-modifiers";
import { generateDynastyName, generatePersonName, pickDistinctTraits } from "@/model/political/leadership";
import { type Province, Provinces } from "@/model/political/provinces-generator";
import { computeRegimeMechanicsEffects } from "@/model/political/regime-mechanics";
import { Regions } from "@/model/political/regions";
import { type State, States } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { getStateReligionEffects } from "@/model/society/religion-modifiers";
import type {
  Constitution,
  CulturalPolicyId,
  PoliticalEventEntry,
  PoliticsSnapshot,
  ProvinceUnrestMetrics,
  SecessionRecord
} from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

export type WorldCellPoliticsIndex = {
  provincesByState: Map<number, Province[]>;
  avgDevByState: Map<number, number>;
  relUnityByState: Map<number, number>;
  provCulturePop: Map<number, Map<number, number>>;
  provRelMismatch: Map<number, { total: number; mismatch: number }>;
};

let worldCellIdxSources: unknown[] = [];
let worldCellIdxCache: WorldCellPoliticsIndex | null = null;
let worldCellIdxMutSeq = 0;

export function invalidateWorldCellPoliticsIndex(): void {
  worldCellIdxMutSeq++;
  worldCellIdxCache = null;
}

export function getWorldCellPoliticsIndex(): WorldCellPoliticsIndex {
  const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
  const cells = pack.cells;
  const sources = [rev, pack.deals, cells?.i, pack.states, pack.provinces, worldCellIdxMutSeq];
  if (worldCellIdxCache && sources.every((v, idx) => v === worldCellIdxSources[idx])) {
    return worldCellIdxCache;
  }

  const provincesByState = new Map<number, Province[]>();
  const provStateById = new Map<number, number>();
  for (const p of pack.provinces ?? []) {
    if (!p?.i || p.removed || !p.state) continue;
    provStateById.set(p.i, p.state);
    let list = provincesByState.get(p.state);
    if (!list) {
      list = [];
      provincesByState.set(p.state, list);
    }
    list.push(p);
  }

  const states = pack.states ?? [];
  const burgs = pack.burgs ?? [];
  const stateRelById = new Map<number, number>();
  for (const st of states) {
    if (!st?.i || st.removed) continue;
    const capCell = st.capital ? burgs[st.capital]?.cell : undefined;
    stateRelById.set(st.i, capCell !== undefined && capCell >= 0 ? cells?.religion?.[capCell] || 0 : 0);
  }

  const devSums = new Map<number, { sum: number; count: number }>();
  const relUnity = new Map<number, { total: number; matching: number }>();
  const provCulturePop = new Map<number, Map<number, number>>();
  const provRelMismatch = new Map<number, { total: number; mismatch: number }>();

  if (cells?.i?.length && cells.state) {
    const cIds = cells.i;
    const cStates = cells.state;
    const cProvs = cells.province;
    const cDev = cells.development;
    const cPop = cells.pop;
    const cRel = cells.religion;
    const cCul = cells.culture;
    const cBurg = cells.burg;

    for (let idx = 0; idx < cIds.length; idx++) {
      const c = cIds[idx];
      const sId = cStates[c] || 0;
      if (!sId) continue;

      if (cDev) {
        const dev = cDev[c] || 0;
        if (dev > 0) {
          const acc = devSums.get(sId) ?? { sum: 0, count: 0 };
          acc.sum += dev;
          acc.count++;
          devSums.set(sId, acc);
        }
      }

      const ruralPop = cPop?.[c] || 0;
      const cellRel = cRel?.[c] || 0;
      const stateRel = stateRelById.get(sId) || 0;
      if (ruralPop > 0 && cRel) {
        const uAcc = relUnity.get(sId) ?? { total: 0, matching: 0 };
        uAcc.total += ruralPop;
        if (cellRel === stateRel) uAcc.matching += ruralPop;
        relUnity.set(sId, uAcc);
      }

      if (cProvs) {
        const pId = cProvs[c] || 0;
        if (!pId || provStateById.get(pId) !== sId) continue;
        const provPop = ruralPop + (cBurg?.[c] ? burgs[cBurg[c]]?.population || 0 : 0);
        if (provPop <= 0) continue;

        const cul = cCul?.[c] || 0;
        let cMap = provCulturePop.get(pId);
        if (!cMap) {
          cMap = new Map();
          provCulturePop.set(pId, cMap);
        }
        cMap.set(cul, (cMap.get(cul) || 0) + provPop);

        const relEntry = provRelMismatch.get(pId) ?? { total: 0, mismatch: 0 };
        relEntry.total += provPop;
        if (cellRel !== stateRel) relEntry.mismatch += provPop;
        provRelMismatch.set(pId, relEntry);
      }
    }
  }

  const avgDevByState = new Map<number, number>();
  for (const [sId, d] of devSums) {
    avgDevByState.set(sId, d.count > 0 ? d.sum / d.count : 30);
  }
  const relUnityByState = new Map<number, number>();
  for (const [sId, u] of relUnity) {
    relUnityByState.set(sId, u.total > 0 ? u.matching / u.total : 0.75);
  }

  worldCellIdxSources = sources;
  worldCellIdxCache = { provincesByState, avgDevByState, relUnityByState, provCulturePop, provRelMismatch };
  return worldCellIdxCache;
}

function safeKinship(a: number, b: number): -1 | 0 | 1 | 2 {
  if (!a || !b) return -1;
  if (a === b) return 0;
  if (typeof Cultures?.getKinship === "function") return Cultures.getKinship(a, b);
  return -1;
}

export function computeProvinceUnrestList(
  state: State,
  culturalPolicy: CulturalPolicyId,
  affordability: number,
  fiscalCrisis: boolean
): ProvinceUnrestMetrics[] {
  const worldIdx = getWorldCellPoliticsIndex();
  const provinces = worldIdx.provincesByState.get(state.i);
  if (!provinces?.length) return [];

  const cells = pack.cells;
  const burgs = pack.burgs ?? [];
  const capBurg = state.capital ? burgs[state.capital] : undefined;
  const capCell = capBurg?.cell ?? -1;
  const capitalProvId = capCell >= 0 ? cells?.province?.[capCell] || 0 : 0;

  const { provCulturePop, provRelMismatch } = worldIdx;

  const corrList = typeof Corruption.getProvinces === "function" ? Corruption.getProvinces(state.i) : [];
  const corrByProv = new Map(corrList.map(c => [c.id, c]));
  const autoSet = new Set(state.politics?.autonomousProvinces ?? []);
  const sepMap = state.politics?.provinceSeparatism ?? {};
  const acc = Accounts.ofState(state.i);
  const crisisPenalty = state.politics?.activeCrisis ? 10 : 0;
  const lawUnrest = computeLawModifiers(state).unrestMod;
  const instMods = computeInstitutionModifiers(state);
  const regimeUnrest = computeRegimeMechanicsEffects(state).unrestMod;
  const worldCycle = pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;
  const relMinorityMult = getStateReligionEffects(state).unrestMinorityMult;
  const activeBillCat = state.politics?.activeBill?.category;
  const effectiveDemands = (state.politics?.lawDemands ?? []).filter(
    d => d.suppressedUntilCycle === undefined || d.suppressedUntilCycle <= worldCycle
  );
  let demandUnrest = 0;
  let topDemandLabel = "";
  for (const dm of effectiveDemands) {
    const mult = activeBillCat === dm.category ? 0.5 : 1;
    demandUnrest += Math.round(dm.unrestPenalty * mult);
    if (!topDemandLabel) topDemandLabel = getLawOption(dm.category, dm.targetLawId).shortLabel;
  }

  const list: ProvinceUnrestMetrics[] = provinces.map(prov => {
    const cMap = provCulturePop.get(prov.i);
    let majCulture = state.culture;
    let majPop = -1;
    cMap?.forEach((pop, cId) => {
      if (pop > majPop) {
        majPop = pop;
        majCulture = cId;
      }
    });
    const majCultureName = pack.cultures?.[majCulture]?.name || t("Unknown");
    const kinshipTier = safeKinship(state.culture, majCulture);

    const relData = provRelMismatch.get(prov.i);
    const relMismatch = relData && relData.total > 0 ? relData.mismatch / relData.total : 0;
    const corrInfo = corrByProv.get(prov.i);
    const remoteness = corrInfo?.remoteness ?? 0;
    const diversity = corrInfo?.diversity ?? 0;
    const provMods = Autonomy.getProvinceModifiers(prov, state, remoteness);
    const autonomous = prov.i !== capitalProvId && (provMods.status === "autonomous_territory" || autoSet.has(prov.i));

    const provAcc = typeof Accounts.ofProvince === "function" ? Accounts.ofProvince(prov.i) : null;
    const pros = provAcc?.prosperity ?? acc?.prosperity ?? 0.35;
    const provAffordability = provAcc?.strata?.stapleAffordability ?? affordability;
    const baseCorr = state.economy?.budget?.corruption || 0;
    const estStab = minmax(
      0.5 +
        Math.min(0.4, pros * 0.8) -
        remoteness * (autonomous ? 0.08 : 0.15) -
        diversity * 0.16 * (CULTURAL_POLICY_CATALOG[culturalPolicy]?.diversityPenaltyMult ?? 1) -
        Math.min(0.2, baseCorr / 200) -
        (fiscalCrisis ? 0.14 : 0),
      0.05,
      1
    );

    const drivers: string[] = [];
    let unrest = 14 + (1 - estStab) * 32 + crisisPenalty;

    if (culturalPolicy === "pluralist") {
      if (kinshipTier === -1) {
        unrest += 7;
        drivers.push(t("Non-kin minority"));
      }
    } else if (culturalPolicy === "kin_preference") {
      if (kinshipTier === -1) {
        unrest += 20;
        drivers.push(t("Non-kin exclusion"));
      } else if (kinshipTier > 0) {
        unrest += 3;
      }
    } else {
      if (kinshipTier === -1) {
        unrest += 26;
        drivers.push(t("Forced assimilation"));
      } else if (kinshipTier > 0) {
        unrest += 14;
        drivers.push(t("Kin assimilation friction"));
      }
    }

    if (relMismatch > 0.35 && culturalPolicy !== "pluralist") {
      unrest += relMismatch * 12 * relMinorityMult;
      if (relMinorityMult >= 0.45) drivers.push(t("Religious divide"));
      else if (relMinorityMult <= 0.3) drivers.push(t("Secular tolerance"));
    }
    if (remoteness > 0.45) {
      unrest += remoteness * (autonomous ? 8 : 18);
      drivers.push(t("Distant border"));
    }
    if (provAffordability < 0.7) {
      unrest += (0.7 - provAffordability) * 36;
      drivers.push(t("Food stress"));
    }
    if (fiscalCrisis) {
      unrest += 10;
      drivers.push(t("Fiscal crisis"));
    }
    const warExh = state.diplomacyMeta?.warExhaustion ?? 0;
    if (warExh >= 15) {
      unrest += Math.min(18, Math.round(warExh * 0.22));
      drivers.push(t("War exhaustion"));
    }
    if (provMods.unrestMod !== 0) {
      unrest += provMods.unrestMod;
      if (autonomous) {
        drivers.push(t("Autonomous charter"));
      } else if (provMods.charters.length > 0) {
        drivers.push(PROVINCE_CHARTER_CATALOG[provMods.charters[0]].shortLabel());
      } else if (Math.abs(provMods.unrestMod) >= 4) {
        drivers.push(getProvinceStatusDef(provMods.status).shortLabel());
      }
    }
    const regionMods = Regions.getProvinceModifiers(prov, state);
    if (regionMods.unrestMod !== 0) {
      unrest += regionMods.unrestMod;
      if (Math.abs(regionMods.unrestMod) >= 3) {
        drivers.push(regionMods.disloyal ? t("Disloyal Governor") : t("Governor & Region"));
      }
    }
    if (lawUnrest !== 0) {
      unrest += lawUnrest;
      if (Math.abs(lawUnrest) >= 3) drivers.push(t("Law code"));
    }
    if (instMods.unrestMod !== 0) {
      unrest += instMods.unrestMod;
      if (instMods.unrestMod <= -3) drivers.push(t("State institutions"));
    }
    if (regimeUnrest !== 0) {
      unrest += regimeUnrest;
      if (Math.abs(regimeUnrest) >= 3) drivers.push(t("Regime decree"));
    }
    if (demandUnrest > 0) {
      unrest += demandUnrest;
      drivers.push(`${t("Reform demand")}: ${topDemandLabel}`);
    }

    const pBurg = prov.burg ? burgs[prov.burg] : undefined;
    return {
      provinceId: prov.i,
      name: prov.name,
      color: prov.color || "#999",
      x: prov.pole?.[0] ?? pBurg?.x,
      y: prov.pole?.[1] ?? pBurg?.y,
      isCapitalProvince: prov.i === capitalProvId,
      autonomous,
      autonomy: provMods.autonomy,
      status: provMods.status,
      statusLabel: getProvinceStatusDef(provMods.status).shortLabel(),
      charters: provMods.charters,
      unrest: Math.round(minmax(unrest, 0, 100)),
      separatism: Math.round(minmax(sepMap[prov.i] ?? 0, 0, 100)),
      stabilityPct: Math.round(estStab * 100),
      majorityCultureId: majCulture,
      majorityCultureName: majCultureName,
      kinshipTier,
      remotenessPct: Math.round(remoteness * 100),
      drivers: drivers.slice(0, 3)
    };
  });

  list.sort((a, b) => b.separatism - a.separatism || b.unrest - a.unrest);
  return list;
}

export function spawnBreakawayState(
  overlord: State,
  provinceId: number,
  majCultureId?: number
): SecessionRecord | null {
  if (!overlord?.i || overlord.removed || overlord.lock) return null;
  const province = pack.provinces?.[provinceId];
  if (!province?.i || province.removed || province.state !== overlord.i) return null;

  const livingProvs = (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === overlord.i);
  if (livingProvs.length < 2) return null;

  const { cells, burgs, cultures } = pack;
  const overlordCapCell = overlord.capital ? (burgs[overlord.capital]?.cell ?? -1) : -1;
  const provCells: number[] = [];
  for (let idx = 0; idx < cells.i.length; idx++) {
    const c = cells.i[idx];
    if (cells.state[c] === overlord.i && cells.province?.[c] === provinceId && c !== overlordCapCell) {
      provCells.push(c);
    }
  }
  if (!provCells.length) return null;

  const cellSet = new Set(provCells);
  const provSeat = province.burg ? burgs[province.burg] : undefined;
  let capitalBurg =
    provSeat?.i && !provSeat.removed && !provSeat.capital && cellSet.has(provSeat.cell) ? provSeat : undefined;
  if (!capitalBurg) {
    capitalBurg = (burgs ?? [])
      .filter(b => b?.i && !b.removed && !b.capital && cellSet.has(b.cell))
      .sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  }
  if (!capitalBurg) return null;

  const baseName = province.name || capitalBurg.name || "Freehold";
  const takenNames = new Set((pack.states ?? []).filter(s => s?.i && !s.removed).map(s => s.name));
  const stateName = takenNames.has(baseName) ? `${t("Free")} ${baseName}` : baseName;

  const majCulture = majCultureId || capitalBurg.culture || cells.culture?.[capitalBurg.cell] || overlord.culture;
  const coa = province.coa
    ? JSON.parse(JSON.stringify(province.coa))
    : Emblems.generate(capitalBurg.coa, 0.4, null, cultures?.[majCulture]?.type || "Generic");

  // Mark seceding province removed first so States.found won't re-seat it
  pack.provinces[provinceId] = { i: provinceId, removed: true } as Province;
  overlord.provinces = (overlord.provinces ?? []).filter(id => id !== provinceId);
  if (overlord.politics?.autonomousProvinces) {
    overlord.politics.autonomousProvinces = overlord.politics.autonomousProvinces.filter(id => id !== provinceId);
  }
  if (overlord.politics?.provinceSeparatism) {
    delete overlord.politics.provinceSeparatism[provinceId];
  }

  const newId = States.found(stateName, capitalBurg.i, coa, provCells, majCulture);
  const child = pack.states[newId];
  if (child) {
    child.culture = majCulture;
    child.economy.treasuryReserve = rn(Math.max(25, (overlord.economy?.treasuryReserve || 0) * 0.12), 2);
  }
  if (typeof Provinces.collectStatistics === "function") Provinces.collectStatistics();

  return {
    stateId: newId,
    name: child?.fullName || child?.name || stateName,
    fromStateId: overlord.i,
    fromStateName: overlord.name
  };
}

export function advanceUnrestAndCrises(
  months: number,
  nextCycle: number,
  rng: () => number,
  getSnapshot: (stateId: number) => PoliticsSnapshot | null,
  setExecutiveDictator: (state: State, constitution: Constitution) => void,
  setExecutiveParliamentary: (state: State, constitution: Constitution) => void
): { events: PoliticalEventEntry[]; crises: number[]; secessions: SecessionRecord[] } {
  const events: PoliticalEventEntry[] = [];
  const crises: number[] = [];
  const secessions: SecessionRecord[] = [];
  if (months <= 0) return { events, crises, secessions };

  const states = pack.states ?? [];
  const allowSecessions = states[0]?.politics?.allowSecessions !== false;
  const years = months / 12;

  let minorityCellsByState: Map<number, number[]> | null = null;
  if (
    pack.cells?.i &&
    pack.cells?.culture &&
    states.some(s => s?.i && !s.removed && s.politics?.culturalPolicy === "assimilationist")
  ) {
    minorityCellsByState = new Map();
    const cIds = pack.cells.i;
    const cStates = pack.cells.state;
    const cCul = pack.cells.culture;
    for (let idx = 0; idx < cIds.length; idx++) {
      const c = cIds[idx];
      const sId = cStates?.[c];
      if (!sId) continue;
      const st = states[sId];
      if (!st?.i || st.removed || st.politics?.culturalPolicy !== "assimilationist") continue;
      if (cCul[c] !== st.culture) {
        let arr = minorityCellsByState.get(sId);
        if (!arr) {
          arr = [];
          minorityCellsByState.set(sId, arr);
        }
        arr.push(c);
      }
    }
  }
  let cellCulturesChanged = false;

  for (const state of states) {
    if (!state?.i || state.removed || !state.politics?.constitution) continue;
    const pol = state.politics;

    // Active political crisis countdown
    if (pol.activeCrisis) {
      pol.activeCrisis.monthsRemaining -= months;
      if (pol.activeCrisis.monthsRemaining <= 0) {
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "crisis_resolved",
          headline: t("{{state}}: {{crisis}} subsided", { state: state.name, crisis: pol.activeCrisis.label }),
          detail: t("Public order restored after prolonged turmoil.")
        });
        pol.activeCrisis = null;
      }
    }

    const snap = getSnapshot(state.i);
    if (!snap) continue;

    // Cultural Assimilation cell drift
    if (pol.culturalPolicy === "assimilationist" && minorityCellsByState && pack.cells?.culture) {
      const minorityCells = minorityCellsByState.get(state.i);
      if (minorityCells?.length) {
        const converts = Math.min(minorityCells.length, Math.max(1, Math.floor(minorityCells.length * 0.04 * years)));
        for (let k = 0; k < converts; k++) {
          const pickIdx = Math.floor(rng() * minorityCells.length);
          const cellId = minorityCells.splice(pickIdx, 1)[0];
          pack.cells.culture[cellId] = state.culture;
          cellCulturesChanged = true;
        }
        if (converts >= 2) {
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "assimilation",
            headline: t("{{state}}: {{count}} districts assimilated", { state: state.name, count: converts }),
            detail: t("Cultural assimilation shifted border demographics toward {{culture}}.", {
              culture: pack.cultures?.[state.culture]?.name || t("State culture")
            })
          });
        }
      }
    }

    // Provincial Separatism & Opt-in Breakaway State Secession
    pol.provinceSeparatism ??= {};
    const policyDef = CULTURAL_POLICY_CATALOG[snap.culturalPolicy];
    const instSepMult = computeInstitutionModifiers(state).separatismMult;
    let secededThisTick = false;

    for (const prov of snap.provinceUnrest) {
      if (prov.isCapitalProvince) {
        pol.provinceSeparatism[prov.provinceId] = 0;
        continue;
      }
      let sep = pol.provinceSeparatism[prov.provinceId] ?? prov.separatism;
      if (prov.unrest >= 42) {
        const rawProv = pack.provinces?.[prov.provinceId];
        const sepMult = rawProv
          ? Autonomy.getProvinceModifiers(rawProv, state).separatismGrowthMult
          : prov.autonomous
            ? 0.35
            : 1;
        sep += (prov.unrest - 38) * 0.55 * years * sepMult * policyDef.separatismGrowthMult * instSepMult;
      } else if (prov.unrest < 36) {
        sep -= (38 - prov.unrest) * 0.5 * years * (prov.autonomous ? 1.5 : 1);
      }
      sep = rn(minmax(sep, 0, 100), 1);
      pol.provinceSeparatism[prov.provinceId] = sep;

      if (sep >= 100 && allowSecessions && !secededThisTick && !state.lock) {
        const sec = spawnBreakawayState(state, prov.provinceId, prov.majorityCultureId);
        if (sec) {
          secededThisTick = true;
          secessions.push(sec);
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "secession",
            headline: t("{{child}} declared independence from {{parent}}!", {
              child: sec.name,
              parent: sec.fromStateName
            }),
            detail: t("Unchecked separatism severed the province of {{prov}}.", { prov: prov.name })
          });
        }
      }
    }

    // Roll internal political crises when none is currently active
    if (!pol.activeCrisis) {
      const military = snap.estates.find(e => e.id === "military")!;
      const artisans = snap.estates.find(e => e.id === "artisans")!;
      const merchants = snap.estates.find(e => e.id === "merchants")!;
      const peasantry = snap.estates.find(e => e.id === "peasantry")!;
      const afford = Accounts.ofState(state.i)?.strata?.stapleAffordability ?? 0.85;

      if (
        military.approval < 36 &&
        (snap.legitimacy.total < 42 || state.economy.fiscalCrisis) &&
        pol.constitution.executive !== "military_dictator" &&
        rng() < 0.25 * years
      ) {
        const legitLow = snap.legitimacy.total < 28;
        if (legitLow) setExecutiveDictator(state, pol.constitution);
        pol.ruler = {
          name: generatePersonName(state.culture || 0, rng),
          title: pickRulerTitle(pol.constitution, state.formName),
          dynasty: generateDynastyName(state.culture || 0, rng),
          age: 42 + Math.floor(rng() * 16),
          traits: pickDistinctTraits(rng, 2),
          tenureMonths: 0
        };
        pol.activeCrisis = {
          type: "military_coup",
          label: POLITICAL_CRISIS_CATALOG.military_coup.label(),
          monthsRemaining: 12 + Math.floor(rng() * 10),
          severity: 0.7,
          legitimacyDrag: 14,
          outputPenalty: 0.08,
          estate: "military"
        };
        crises.push(state.i);
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "coup",
          headline: t("{{state}}: Military Coup seized capital!", { state: state.name }),
          detail: legitLow
            ? t("Disloyal commanders toppled the government and declared a Stratocracy.")
            : t("Generals purged the cabinet under martial emergency.")
        });
      } else if (
        (artisans.approval < 38 || merchants.approval < 38) &&
        pol.constitution.legislature === "none" &&
        rng() < 0.22 * years
      ) {
        if (snap.legitimacy.total < 35) {
          setExecutiveParliamentary(state, pol.constitution);
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "revolution",
            headline: t("{{state}}: Constitutional Revolution!", { state: state.name }),
            detail: t("Burgher & artisan barricades forced an elected Parliamentary Chamber.")
          });
        } else {
          pol.activeCrisis = {
            type: "guild_uprising",
            label: POLITICAL_CRISIS_CATALOG.guild_uprising.label(),
            monthsRemaining: 12 + Math.floor(rng() * 7),
            severity: 0.65,
            legitimacyDrag: 12,
            outputPenalty: 0.1,
            estate: "artisans"
          };
          events.push({
            cycle: nextCycle,
            stateId: state.i,
            kind: "crisis",
            headline: t("{{state}}: Burgher & Guild Uprising", { state: state.name }),
            detail: t("Chartered guilds and laborers struck against autocratic levies.")
          });
        }
        crises.push(state.i);
      } else if (afford < 0.65 && peasantry.approval < 42 && rng() < 0.32 * years) {
        pol.activeCrisis = {
          type: "bread_riots",
          label: POLITICAL_CRISIS_CATALOG.bread_riots.label(),
          monthsRemaining: 12 + Math.floor(rng() * 7),
          severity: 0.6,
          legitimacyDrag: 12,
          outputPenalty: 0.12,
          estate: "peasantry"
        };
        crises.push(state.i);
        events.push({
          cycle: nextCycle,
          stateId: state.i,
          kind: "crisis",
          headline: t("{{state}}: Bread Riots & Jacquerie", { state: state.name }),
          detail: t("Staple food scarcity ignited rural protests across the realm.")
        });
      }
    }
  }

  if (cellCulturesChanged || secessions.length > 0) {
    invalidateWorldCellPoliticsIndex();
  }

  return { events, crises, secessions };
}
