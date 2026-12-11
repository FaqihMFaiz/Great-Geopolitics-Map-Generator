import {
  getDoctrineOption,
  getSeedDoctrineTemplate,
  getSeedTheologyPillars,
  getTheologyOption,
  RELIGION_TENET_CATALOG,
  RULER_TRAIT_META
} from "@/data/religions";
import { Pack } from "@/model/graph/pack-generator";
import type { State } from "@/model/political/states-generator";
import { Names } from "@/model/society/names-generator";
import type { Religion } from "@/model/society/religions-generator";
import type { RulerTraitId } from "@/types/politics";
import type {
  AuthoritySourceId,
  CosmologyId,
  HolySite,
  HolySiteBonusKind,
  LivingReligionData,
  ReligionDoctrines,
  ReligionLexicon,
  ReligionTenetId,
  ReligionTheology,
  SacredDomainId,
  SoteriologyId,
  SpiritualHead,
  StateReligionEffects
} from "@/types/religions";
import { t } from "@/utils/i18n";
import { abbreviate, getAdjective, trimVowels } from "@/utils/language-utils";
import { minmax, rn } from "@/utils/number-utils";

const HEAD_FIRST_NAMES = [
  "Aurelius",
  "Seraphina",
  "Cassian",
  "Vaelora",
  "Thaddeus",
  "Miriam",
  "Ignatius",
  "Celestia",
  "Simeon",
  "Isadora",
  "Aldous",
  "Theodosia"
];

const BONUS_KINDS: HolySiteBonusKind[] = ["pilgrimage", "fervor", "scholarship", "legitimacy", "defense"];
const SITE_SUFFIXES: Record<HolySiteBonusKind, string> = {
  pilgrimage: "Basilica",
  fervor: "Shrine",
  scholarship: "Seminary",
  legitimacy: "Cathedral",
  defense: "Citadel"
};

let cacheSources: unknown[] = [];
let cachedStateRel: Map<number, number> | null = null;
let cachedHolySitesByBurg: Map<number, { religion: Religion; site: HolySite }[]> | null = null;
let cachedHolySitesByMarket: Map<number, { religion: Religion; site: HolySite }[]> | null = null;

export function forgetReligionCache(): void {
  cacheSources = [];
  cachedStateRel = null;
  cachedHolySitesByBurg = null;
  cachedHolySitesByMarket = null;
}

function getWorldSimCycle(): number {
  return pack?.states?.[0]?.economy?.simCycle ?? pack?.states?.[0]?.worldDiplomacy?.cycle ?? 0;
}

function ensureIndexes(): void {
  const rev = typeof Pack?.revision === "number" ? Pack.revision : 0;
  const sources = [
    rev,
    pack?.religions,
    pack?.states,
    pack?.burgs,
    pack?.cells?.religion,
    pack?.cells?.state,
    pack?.cells?.market
  ];
  if (
    cachedStateRel &&
    cachedHolySitesByBurg &&
    cachedHolySitesByMarket &&
    sources.every((v, i) => v === cacheSources[i])
  ) {
    return;
  }

  const stateRel = new Map<number, number>();
  const popMapByState = new Map<number, Map<number, number>>();
  const cells = pack?.cells;
  if (cells?.i?.length && cells.state && cells.religion) {
    for (let idx = 0; idx < cells.i.length; idx++) {
      const c = cells.i[idx];
      const sId = cells.state[c] || 0;
      const rId = cells.religion[c] || 0;
      if (!sId || !rId) continue;
      let map = popMapByState.get(sId);
      if (!map) {
        map = new Map();
        popMapByState.set(sId, map);
      }
      const w = Math.max(0.1, cells.pop?.[c] || 0) + (cells.burg?.[c] ? 5 : 0);
      map.set(rId, (map.get(rId) || 0) + w);
    }
  }

  for (const st of pack?.states ?? []) {
    if (!st?.i || st.removed) continue;
    const counts = popMapByState.get(st.i);
    if (counts?.size) {
      let bestId = 0;
      let bestPop = -1;
      for (const [rId, weight] of counts) {
        if (weight > bestPop) {
          bestPop = weight;
          bestId = rId;
        }
      }
      if (bestId) {
        stateRel.set(st.i, bestId);
        continue;
      }
    }
    const capBurg = st.capital ? pack?.burgs?.[st.capital] : undefined;
    const capCell = capBurg?.cell ?? st.center;
    const capRel = capCell !== undefined && capCell >= 0 ? cells?.religion?.[capCell] || 0 : 0;
    if (capRel) stateRel.set(st.i, capRel);
  }

  const byBurg = new Map<number, { religion: Religion; site: HolySite }[]>();
  const byMarket = new Map<number, { religion: Religion; site: HolySite }[]>();
  for (const rel of pack?.religions ?? []) {
    if (!rel?.i || rel.removed || !rel.living?.holySites?.length) continue;
    for (const site of rel.living.holySites) {
      if (site.burgId) {
        let list = byBurg.get(site.burgId);
        if (!list) {
          list = [];
          byBurg.set(site.burgId, list);
        }
        list.push({ religion: rel, site });
      }
      const siteCell = site.burgId ? pack?.burgs?.[site.burgId]?.cell : site.cellId;
      const marketId =
        siteCell !== undefined && siteCell >= 0
          ? cells?.market?.[siteCell] || 0
          : site.cellId >= 0
            ? cells?.market?.[site.cellId] || 0
            : 0;
      if (marketId) {
        let mList = byMarket.get(marketId);
        if (!mList) {
          mList = [];
          byMarket.set(marketId, mList);
        }
        mList.push({ religion: rel, site });
      }
    }
  }

  cacheSources = sources;
  cachedStateRel = stateRel;
  cachedHolySitesByBurg = byBurg;
  cachedHolySitesByMarket = byMarket;
}

export function isSecularState(state: State | undefined | null): boolean {
  return Boolean(state?.politics?.laws?.church_state === "secular_separation");
}

export function getReligionById(id: number | null | undefined): Religion | null {
  if (!id || id <= 0) return null;
  const rel = pack?.religions?.[id];
  if (!rel?.i || rel.removed) return null;
  return rel;
}

export function getMajorityReligionId(state: State | undefined | null): number | null {
  if (!state?.i || state.removed) return null;
  ensureIndexes();
  const found = cachedStateRel?.get(state.i) || 0;
  if (found <= 0) return null;
  const rel = pack?.religions?.[found];
  return rel?.removed ? null : found;
}

export function getOfficialReligionId(state: State | undefined | null): number | null {
  if (!state?.i || state.removed || isSecularState(state)) return null;
  return getMajorityReligionId(state);
}

function getSeedUnitForReligion(religion: Religion): number {
  const globalSeed = (globalThis as { seed?: string }).seed;
  const numericSeed = Number.parseInt(String(globalSeed || "1"), 36) || religion.i * 37;
  return Math.abs(numericSeed + religion.i * 17);
}

function resolveReligionRoots(religion: Religion): {
  deityRoot: string;
  cultureRoot: string;
  placeRoot: string;
  placeAdj: string;
} {
  const deityRoot = religion.deity ? religion.deity.split(/[ ,]+/)[0].trim() : "";
  const cul = pack?.cultures?.[religion.culture];
  const cultureRoot = cul?.name?.trim() || religion.name.split(" ")[0] || "Ancient";

  const center = religion.center ?? -1;
  const burgId = center >= 0 ? pack?.cells?.burg?.[center] : 0;
  const stateId = center >= 0 ? pack?.cells?.state?.[center] : 0;
  const rawPlace =
    (burgId ? pack?.burgs?.[burgId]?.name : undefined) ||
    (stateId ? pack?.states?.[stateId]?.name : undefined) ||
    cultureRoot;
  const placeRoot = trimVowels(rawPlace.split(/[ ,]+/)[0] || cultureRoot) || cultureRoot;
  const placeAdj = getAdjective(placeRoot) || placeRoot;
  return { deityRoot, cultureRoot, placeRoot, placeAdj };
}

export function generateReligionLexicon(
  religion: Religion,
  doctrines: ReligionDoctrines,
  pillars: { cosmology: CosmologyId; soteriology: SoteriologyId; authority: AuthoritySourceId; domain: SacredDomainId },
  seedUnit: number
): ReligionLexicon {
  const cosmDef = getTheologyOption("cosmology", pillars.cosmology);
  const authDef = getTheologyOption("authority", pillars.authority);
  const domDef = getTheologyOption("domain", pillars.domain);
  const { deityRoot, cultureRoot, placeRoot } = resolveReligionRoots(religion);

  const epithets = domDef.epithets ?? ["Sacred Light"];
  const domainEpithet = epithets[seedUnit % epithets.length];

  const prefixes = authDef.scripturePrefixes ?? ["Codex"];
  const prefix = prefixes[seedUnit % prefixes.length];
  const anchor = deityRoot || domainEpithet;
  const scripture =
    pillars.authority === "ancestral_oral"
      ? `${prefix} of ${cultureRoot}`
      : seedUnit % 2 === 0
        ? `The ${prefix} of ${anchor}`
        : `${prefix} of the ${domainEpithet}`;

  let founderFirst = HEAD_FIRST_NAMES[(seedUnit * 3 + religion.i) % HEAD_FIRST_NAMES.length];
  if (Names?.nameBases?.length && typeof Names.getCultureShort === "function") {
    const candidate = Names.getCultureShort(religion.culture || 0);
    if (candidate && candidate !== "ERROR") founderFirst = candidate;
  }
  const founder =
    pillars.authority === "ancestral_oral"
      ? `The First Elders of ${cultureRoot}`
      : pillars.cosmology === "natural_law" || pillars.authority === "philosophical_canon"
        ? `Sage ${founderFirst} of ${placeRoot}`
        : `Prophet ${founderFirst} of ${placeRoot}`;

  const primateTitles = cosmDef.primateTitles ?? ["Supreme Primate"];
  const primateTitle =
    doctrines.headOfFaith === "temporal"
      ? t("Sacred Sovereign")
      : religion.type === "Heresy"
        ? t("Elder Confessor")
        : primateTitles[seedUnit % primateTitles.length];

  const clergyTitles = cosmDef.clergyTitles ?? ["Priests"];
  const clergyTitle = clergyTitles[(seedUnit + 1) % clergyTitles.length];

  const templeNouns = cosmDef.templeNouns ?? ["Sanctum"];
  const templeNoun = templeNouns[seedUnit % templeNouns.length];

  const rawRoot = trimVowels(deityRoot || placeRoot || cultureRoot) || "Faith";
  const demonym = rawRoot.endsWith("i") || rawRoot.endsWith("a") ? `${rawRoot}ns` : `${rawRoot}ites`;

  return {
    scripture,
    founder,
    primateTitle,
    clergyTitle,
    templeNoun,
    demonym
  };
}

export function ensureReligionTheology(
  religion: Religion,
  seedUnit = getSeedUnitForReligion(religion)
): ReligionTheology {
  const living = religion.living;
  if (living?.theology) return living.theology;
  const doctrines = living?.doctrines ?? getSeedDoctrineTemplate(religion.type, religion.form, seedUnit).doctrines;

  const c = religion.center ?? -1;
  const geo = {
    isCoast: c >= 0 && pack?.cells?.t?.[c] === 1,
    height: c >= 0 ? (pack?.cells?.h?.[c] ?? 20) : 20,
    biome: c >= 0 ? (pack?.cells?.biome?.[c] ?? 0) : 0,
    meaning: religion.deity?.split(", The ")[1] || ""
  };
  const pillars = getSeedTheologyPillars(religion.type, religion.form, doctrines, geo, seedUnit);
  const lexicon = generateReligionLexicon(religion, doctrines, pillars, seedUnit);
  const theology: ReligionTheology = { ...pillars, lexicon };
  if (living) living.theology = theology;
  return theology;
}

export function generateTheologyReligionName(
  religion: Religion,
  doctrines: ReligionDoctrines,
  tenets: ReligionTenetId[],
  theology: ReligionTheology,
  seedUnit = getSeedUnitForReligion(religion)
): string {
  const { deityRoot, cultureRoot, placeRoot, placeAdj } = resolveReligionRoots(religion);
  const domDef = getTheologyOption("domain", theology.domain);
  const epithets = domDef.epithets ?? ["Sacred Light"];
  const adjs = domDef.adjectives ?? ["Sacred"];
  const epithet = epithets[seedUnit % epithets.length];
  const domAdj = adjs[seedUnit % adjs.length];

  let candidate: string;
  if (religion.type === "Heresy") {
    const parentId = religion.origins?.find(id => id > 0 && id !== religion.i);
    const parent = parentId ? getReligionById(parentId) : null;
    const parentRoot = parent?.deity?.split(/[ ,]+/)[0] || parent?.name.split(" ")[0] || placeRoot;
    const founderFirst = theology.lexicon.founder.replace(/^(Prophet|Sage)\s+/i, "").split(" ")[0] || placeRoot;
    const pattern = seedUnit % 5;
    if (pattern === 0) candidate = `Reformed ${parentRoot} Covenant`;
    else if (pattern === 1) candidate = `True-Rite ${parentRoot} Church`;
    else if (pattern === 2) candidate = `Iconoclasts of ${placeRoot}`;
    else if (pattern === 3) candidate = `Free ${parentRoot} Synod`;
    else candidate = `${founderFirst}ite Creed of the ${epithet}`;
  } else if (religion.type === "Folk") {
    const ancestry = pack?.cultures?.[religion.culture]?.ancestry?.trim() || cultureRoot;
    const pat = seedUnit % 3;
    if (pat === 0) candidate = `${ancestry} ${domAdj} Rites`;
    else if (pat === 1) candidate = `${ancestry} Hearth-Lore`;
    else candidate = `${cultureRoot} Ancestor Traditions`;
  } else if (theology.cosmology === "natural_law" || theology.cosmology === "cyclical_cosmos") {
    const pat = seedUnit % 3;
    if (pat === 0) candidate = `Way of the ${epithet}`;
    else if (pat === 1) candidate = `School of ${placeAdj} Harmony`;
    else candidate = `Order of the ${domAdj} Path`;
  } else if (doctrines.economicEthic === "merchant_guild" || tenets.includes("merchant_sanctuaries")) {
    candidate =
      seedUnit % 2 === 0 ? `Chartered ${theology.lexicon.templeNoun} of ${placeRoot}` : `Gilded Covenant of ${epithet}`;
  } else if (doctrines.pluralism === "fundamentalist" || doctrines.militancy === "sanctioned_holy_war") {
    const anchor = deityRoot || placeRoot;
    const pat = seedUnit % 3;
    if (pat === 0) candidate = `Orthodox Church of ${anchor}`;
    else if (pat === 1) candidate = `Iron Covenant of ${anchor}`;
    else candidate = `Militant Order of the ${epithet}`;
  } else if (doctrines.pluralism === "pluralist" || tenets.includes("syncretic_folk")) {
    const pat = seedUnit % 3;
    if (pat === 0) candidate = `Harmonious Pantheon of ${placeRoot}`;
    else if (pat === 1) candidate = `Fellowship of the ${epithet}`;
    else candidate = `Sanctuary Rites of ${cultureRoot}`;
  } else {
    const anchor = deityRoot || placeRoot;
    const pat = seedUnit % 3;
    if (pat === 0) candidate = `Faith of ${anchor} & the ${epithet}`;
    else if (pat === 1) candidate = `${placeAdj} ${domAdj} Church`;
    else candidate = `Covenant of ${anchor}`;
  }

  const taken = new Set(
    (pack?.religions ?? []).filter(r => r?.i && !r.removed && r.i !== religion.i).map(r => r.name.toLowerCase())
  );
  if (taken.has(candidate.toLowerCase()) && !candidate.includes(placeRoot)) {
    candidate = `${candidate} of ${placeRoot}`;
  }
  return candidate;
}

export function composeReligionCreed(religion: Religion | null | undefined): string {
  if (!religion?.living) return "";
  const living = religion.living;
  const th = ensureReligionTheology(religion);
  if (th.customCreed?.trim()) return th.customCreed.trim();

  const cosm = getTheologyOption("cosmology", th.cosmology);
  const sot = getTheologyOption("soteriology", th.soteriology);
  const auth = getTheologyOption("authority", th.authority);
  const dom = getTheologyOption("domain", th.domain);
  const plur = getDoctrineOption("pluralism", living.doctrines.pluralism);
  const tenetNames = living.tenets
    .map(tid => RELIGION_TENET_CATALOG[tid]?.shortLabel())
    .filter(Boolean)
    .join(", ");

  return t(
    "{{- name}} {{- cosm}}, {{- sot}}. Rooted in {{- domain}} and {{- auth}} ({{- scripture}}, handed down by {{- founder}}), its {{- clergy}} uphold {{- plur}} fellowship marked by {{- tenets}}.",
    {
      name: religion.name,
      cosm: cosm.creedPhrase(),
      sot: sot.creedPhrase(),
      domain: dom.creedPhrase(),
      auth: auth.creedPhrase(),
      scripture: th.lexicon.scripture,
      founder: th.lexicon.founder,
      clergy: th.lexicon.clergyTitle,
      plur: plur.shortLabel().toLowerCase(),
      tenets: tenetNames || t("sacred custom")
    }
  );
}

function seedSpiritualHead(religion: Religion, holySites: HolySite[], seedUnit: number): SpiritualHead | null {
  const hof = religion.living?.doctrines.headOfFaith ?? "none";
  if (hof === "none") return null;

  const primary = holySites.find(s => s.primary) ?? holySites[0];
  let temporalStateId: number | undefined;
  let temporalRulerName: string | undefined;
  if (hof === "temporal") {
    for (const st of pack?.states ?? []) {
      if (!st?.i || st.removed || isSecularState(st)) continue;
      if (getMajorityReligionId(st) === religion.i) {
        temporalStateId = st.i;
        temporalRulerName = st.politics?.ruler?.name;
        break;
      }
    }
  }

  let generatedName = HEAD_FIRST_NAMES[(seedUnit + religion.i) % HEAD_FIRST_NAMES.length];
  if (temporalRulerName) {
    generatedName = temporalRulerName;
  } else if (Names?.nameBases?.length && typeof Names.getCultureShort === "function") {
    const cul = religion.culture || 0;
    const candidate = Names.getCultureShort(cul);
    if (candidate && candidate !== "ERROR") generatedName = candidate;
  }

  const virtues = religion.living?.doctrines.virtues ?? ["pious"];
  const traits: RulerTraitId[] = virtues.slice(0, 2);
  if (!traits.length) traits.push("pious");

  const primateTitle = religion.living?.theology?.lexicon?.primateTitle || t("Supreme Primate");

  return {
    title: hof === "temporal" ? t("Sacred Sovereign") : primateTitle,
    name: generatedName,
    age: 42 + ((seedUnit * 7 + religion.i * 5) % 24),
    traits,
    seatBurgId: primary?.burgId,
    seatStateId: temporalStateId ?? primary?.stateId,
    temporalStateId,
    tenureMonths: 12 + ((seedUnit * 3) % 72),
    piety: 55 + ((seedUnit + religion.i * 11) % 35)
  };
}

function seedHolySitesForReligion(religion: Religion, templeNoun?: string): HolySite[] {
  const targetCount = religion.type === "Organized" ? 3 + (religion.i % 3) : 1 + (religion.i % 2);
  const cells = pack?.cells;
  const burgs = pack?.burgs ?? [];
  const candidates: { cellId: number; burgId?: number; name: string; score: number; stateId?: number }[] = [];
  const usedCells = new Set<number>();

  if (cells?.i?.length && cells.religion) {
    for (const b of burgs) {
      if (!b?.i || b.removed || b.cell === undefined || b.cell < 0) continue;
      if ((cells.religion[b.cell] || 0) !== religion.i) continue;
      usedCells.add(b.cell);
      candidates.push({
        cellId: b.cell,
        burgId: b.i,
        name: b.name || `Burg #${b.i}`,
        score: (b.population || 1) * 10 + (b.capital ? 60 : 0) + (b.cell === religion.center ? 500 : 0),
        stateId: b.state || cells.state?.[b.cell] || undefined
      });
    }

    if (candidates.length < targetCount) {
      const ruralCandidates: { cellId: number; score: number; stateId?: number }[] = [];
      for (let idx = 0; idx < cells.i.length; idx++) {
        const c = cells.i[idx];
        if ((cells.religion[c] || 0) !== religion.i || usedCells.has(c)) continue;
        const pop = cells.pop?.[c] || 0;
        const score = c === religion.center ? 5000 : pop + (cells.state?.[c] ? 1 : 0);
        ruralCandidates.push({ cellId: c, score, stateId: cells.state?.[c] || undefined });
      }
      ruralCandidates.sort((a, b) => b.score - a.score || a.cellId - b.cellId);
      for (const rc of ruralCandidates.slice(0, Math.max(0, targetCount - candidates.length + 2))) {
        const provId = cells.province?.[rc.cellId];
        const provName = provId ? pack?.provinces?.[provId]?.name : undefined;
        candidates.push({
          cellId: rc.cellId,
          name: provName ? `${provName} Sanctuary` : `${religion.name.split(" ")[0]} Shrine #${rc.cellId}`,
          score: rc.score,
          stateId: rc.stateId
        });
      }
    }
  }

  if (!candidates.length && religion.center >= 0) {
    const burgId = cells?.burg?.[religion.center] || undefined;
    const burg = burgId ? burgs[burgId] : undefined;
    candidates.push({
      cellId: religion.center,
      burgId: burg?.i,
      name: burg?.name || `${religion.name.split(" ")[0]} Origin`,
      score: 1000,
      stateId: burg?.state || cells?.state?.[religion.center] || undefined
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.cellId - b.cellId);
  const picked: HolySite[] = [];
  for (let i = 0; i < Math.min(targetCount, candidates.length); i++) {
    const c = candidates[i];
    const bonusKind = BONUS_KINDS[(religion.i + i) % BONUS_KINDS.length];
    const suffix =
      i === 0 || bonusKind === "pilgrimage" ? templeNoun || SITE_SUFFIXES[bonusKind] : SITE_SUFFIXES[bonusKind];
    picked.push({
      id: `hs-${religion.i}-${i + 1}`,
      name: c.name.includes(suffix) ? c.name : `${c.name} ${suffix}`,
      cellId: c.cellId,
      burgId: c.burgId,
      stateId: c.stateId,
      bonusKind,
      primary: i === 0
    });
  }
  return picked;
}

export function createLivingReligionData(religion: Religion): LivingReligionData {
  const seedUnit = getSeedUnitForReligion(religion);
  const { doctrines, tenets } = getSeedDoctrineTemplate(religion.type, religion.form, seedUnit);
  const c = religion.center ?? -1;
  const geo = {
    isCoast: c >= 0 && pack?.cells?.t?.[c] === 1,
    height: c >= 0 ? (pack?.cells?.h?.[c] ?? 20) : 20,
    biome: c >= 0 ? (pack?.cells?.biome?.[c] ?? 0) : 0,
    meaning: religion.deity?.split(", The ")[1] || ""
  };
  const pillars = getSeedTheologyPillars(religion.type, religion.form, doctrines, geo, seedUnit);
  const lexicon = generateReligionLexicon(religion, doctrines, pillars, seedUnit);
  const theology: ReligionTheology = { ...pillars, lexicon };
  const holySites = seedHolySitesForReligion(religion, lexicon.templeNoun);

  const baseFervor =
    religion.type === "Heresy"
      ? 72
      : doctrines.pluralism === "fundamentalist"
        ? 68
        : doctrines.pluralism === "pluralist"
          ? 48
          : 58;
  const living: LivingReligionData = {
    doctrines,
    tenets,
    holySites,
    fervor: minmax(baseFervor + ((seedUnit % 11) - 5), 25, 92),
    headOfFaith: null,
    blessedStates: {},
    excommunicatedStates: {},
    theology,
    log: []
  };
  religion.living = living;
  living.headOfFaith = seedSpiritualHead(religion, holySites, seedUnit);
  return living;
}

export function refreshAllHolySiteOwnership(): void {
  const cells = pack?.cells;
  if (!cells?.state) return;
  for (const rel of pack?.religions ?? []) {
    if (!rel?.i || rel.removed || !rel.living) continue;
    for (const site of rel.living.holySites) {
      if (site.burgId && pack?.burgs?.[site.burgId] && !pack.burgs[site.burgId].removed) {
        site.cellId = pack.burgs[site.burgId].cell;
      }
      const stId = site.cellId >= 0 ? cells.state[site.cellId] || 0 : 0;
      site.stateId = stId > 0 ? stId : undefined;
    }
    if (rel.living.headOfFaith) {
      const hof = rel.living.headOfFaith;
      if (rel.living.doctrines.headOfFaith === "temporal" && hof.temporalStateId) {
        const host = pack?.states?.[hof.temporalStateId];
        if (!host || host.removed || isSecularState(host) || getMajorityReligionId(host) !== rel.i) {
          const replacement = (pack?.states ?? []).find(
            s => s?.i && !s.removed && !isSecularState(s) && getMajorityReligionId(s) === rel.i
          );
          hof.temporalStateId = replacement?.i;
          hof.seatStateId = replacement?.i;
          if (replacement?.politics?.ruler?.name) hof.name = replacement.politics.ruler.name;
        }
      } else {
        const primary = rel.living.holySites.find(s => s.primary) ?? rel.living.holySites[0];
        if (primary) {
          hof.seatBurgId = primary.burgId;
          hof.seatStateId = primary.stateId;
        }
      }
    }
  }
  forgetReligionCache();
}

export function backfillLivingReligions(force = false, opts?: { applyTheologyNames?: boolean }): void {
  if (!pack?.religions?.length) return;
  for (const rel of pack.religions) {
    if (!rel?.i || rel.removed) continue;
    if (force || !rel.living) {
      createLivingReligionData(rel);
    } else if (!rel.living.theology) {
      ensureReligionTheology(rel);
    }
  }
  if (opts?.applyTheologyNames) {
    const usedCodes = (pack.religions ?? []).flatMap(r => (r?.code && r.lock ? [r.code] : []));
    for (const rel of pack.religions) {
      if (!rel?.i || rel.removed || rel.lock || !rel.living) continue;
      const th = ensureReligionTheology(rel);
      rel.name = generateTheologyReligionName(rel, rel.living.doctrines, rel.living.tenets, th);
      rel.code = abbreviate(rel.name, usedCodes);
      usedCodes.push(rel.code);
    }
  }
  refreshAllHolySiteOwnership();
}

export function getHolySiteOwnershipSummary(religion: Religion | null | undefined): {
  total: number;
  heldByFaith: number;
  heldBySecular: number;
  heldByHostile: number;
} {
  const sites = religion?.living?.holySites ?? [];
  let heldByFaith = 0;
  let heldBySecular = 0;
  let heldByHostile = 0;
  for (const site of sites) {
    const owner = site.stateId ? pack?.states?.[site.stateId] : undefined;
    if (!owner || owner.removed) continue;
    if (isSecularState(owner)) {
      heldBySecular++;
    } else if (getOfficialReligionId(owner) === religion?.i) {
      heldByFaith++;
    } else {
      heldByHostile++;
    }
  }
  return { total: sites.length, heldByFaith, heldBySecular, heldByHostile };
}

export function getBurgPilgrimageBoost(burgId: number): {
  demandMult: number;
  marginBonus: number;
  siteCount: number;
} {
  if (!burgId || !pack?.religions?.length) return { demandMult: 1, marginBonus: 0, siteCount: 0 };
  ensureIndexes();
  const entries = cachedHolySitesByBurg?.get(burgId);
  if (!entries?.length) return { demandMult: 1, marginBonus: 0, siteCount: 0 };

  let demandAdd = 0;
  let marginAdd = 0;
  for (const { religion, site } of entries) {
    const living = religion.living;
    if (!living) continue;
    const owner = site.stateId ? pack?.states?.[site.stateId] : undefined;
    const headStateId = living.headOfFaith?.seatStateId;
    const atWarWithHead =
      headStateId && owner?.i && owner.i !== headStateId && owner.diplomacy?.[headStateId] === "Enemy";
    const warFactor = atWarWithHead ? 0.45 : 1;
    const fervorFactor = 0.5 + (living.fervor || 50) / 100;
    let tenetMult = 1;
    for (const tid of living.tenets) {
      const def = RELIGION_TENET_CATALOG[tid];
      if (def?.pilgrimageMult) tenetMult *= def.pilgrimageMult;
    }
    const kindBonus = site.bonusKind === "pilgrimage" ? 1.35 : 1;
    demandAdd += 0.08 * fervorFactor * tenetMult * kindBonus * warFactor;
    marginAdd += 0.03 * fervorFactor * tenetMult * warFactor;
  }

  return {
    demandMult: rn(1 + Math.min(0.4, demandAdd), 3),
    marginBonus: rn(Math.min(0.14, marginAdd), 3),
    siteCount: entries.length
  };
}

export function getMarketPilgrimageBoost(marketId: number): {
  demandMult: number;
  marginBonus: number;
  siteCount: number;
} {
  if (!marketId || !pack?.religions?.length) return { demandMult: 1, marginBonus: 0, siteCount: 0 };
  ensureIndexes();
  const entries = cachedHolySitesByMarket?.get(marketId);
  if (!entries?.length) return { demandMult: 1, marginBonus: 0, siteCount: 0 };

  let demandAdd = 0;
  let marginAdd = 0;
  for (const { religion, site } of entries) {
    const living = religion.living;
    if (!living) continue;
    const fervorFactor = 0.5 + (living.fervor || 50) / 100;
    let tenetMult = 1;
    for (const tid of living.tenets) {
      const def = RELIGION_TENET_CATALOG[tid];
      if (def?.pilgrimageMult) tenetMult *= def.pilgrimageMult;
    }
    const kindBonus = site.bonusKind === "pilgrimage" ? 1.35 : 1;
    demandAdd += 0.06 * fervorFactor * tenetMult * kindBonus;
    marginAdd += 0.025 * fervorFactor * tenetMult;
  }

  return {
    demandMult: rn(1 + Math.min(0.35, demandAdd), 3),
    marginBonus: rn(Math.min(0.12, marginAdd), 3),
    siteCount: entries.length
  };
}

export function getStateReligionEffects(state: State | undefined | null): StateReligionEffects {
  const isSecular = isSecularState(state);
  const majorityReligionId = getMajorityReligionId(state);
  const officialReligionId = isSecular ? null : majorityReligionId;
  const neutral: StateReligionEffects = {
    isSecular,
    officialReligionId,
    majorityReligionId,
    fervor: 0,
    ruralOutMod: 0,
    craftOutMod: 0,
    devRateMod: 0,
    tradeMarginMod: 0,
    stapleFloorBonus: 0,
    titheShare: 0,
    legitimacyMod: 0,
    clergyCloutBonus: isSecular ? -6 : 0,
    clergyApprovalMod: 0,
    militaryMoraleMod: 0,
    unrestMinorityMult: isSecular ? 0.2 : 1,
    blessed: false,
    excommunicated: false,
    matchingVirtues: [],
    matchingSins: [],
    lawFriction: 0,
    drivers: []
  };

  if (!state?.i || state.removed) return neutral;
  const refReligion = getReligionById(officialReligionId ?? majorityReligionId);
  if (!refReligion?.living) {
    if (isSecular) neutral.drivers.push(t("Secular separation (-80% minority unrest)"));
    return neutral;
  }

  const living = refReligion.living;
  const doc = living.doctrines;
  const simCycle = getWorldSimCycle();
  const rulerTraits = new Set<RulerTraitId>(state.politics?.ruler?.traits ?? []);
  const matchingVirtues = doc.virtues.filter(tr => rulerTraits.has(tr));
  const matchingSins = doc.sins.filter(tr => rulerTraits.has(tr));

  const docPluralism = getDoctrineOption("pluralism", doc.pluralism);
  const docHof = getDoctrineOption("headOfFaith", doc.headOfFaith);
  const docAppt = getDoctrineOption("clericalAppointment", doc.clericalAppointment);
  const docGender = getDoctrineOption("gender", doc.gender);
  const docMarriage = getDoctrineOption("marriage", doc.marriage);
  const docEthic = getDoctrineOption("economicEthic", doc.economicEthic);
  const docMilitancy = getDoctrineOption("militancy", doc.militancy);
  const docOptions = [docPluralism, docHof, docAppt, docGender, docMarriage, docEthic, docMilitancy];

  let ruralOutMod = 0;
  let craftOutMod = 0;
  let devRateMod = 0;
  let tradeMarginMod = 0;
  let stapleFloorBonus = 0;
  let clergyCloutBonus = 0;
  let clergyApprovalMod = 0;
  let legitimacyMod = 0;
  let militaryMoraleMod = 0;

  for (const opt of docOptions) {
    ruralOutMod += opt.ruralOutMod || 0;
    craftOutMod += opt.craftOutMod || 0;
    devRateMod += opt.devRateMod || 0;
    tradeMarginMod += opt.tradeMarginMod || 0;
    stapleFloorBonus += opt.stapleFloorBonus || 0;
    clergyCloutBonus += opt.clergyCloutMod || 0;
    clergyApprovalMod += opt.clergyApprovalMod || 0;
    legitimacyMod += opt.legitimacyMod || 0;
    militaryMoraleMod += opt.militaryMoraleMod || 0;
  }

  let opinionTolerance = docPluralism.opinionTolerance || 0;
  for (const tid of living.tenets) {
    const def = RELIGION_TENET_CATALOG[tid];
    if (!def) continue;
    ruralOutMod += def.ruralOutMod || 0;
    craftOutMod += def.craftOutMod || 0;
    devRateMod += def.devRateMod || 0;
    tradeMarginMod += def.tradeMarginMod || 0;
    stapleFloorBonus += def.stapleFloorBonus || 0;
    legitimacyMod += def.legitimacyMod || 0;
    clergyApprovalMod += def.clergyApprovalMod || 0;
    militaryMoraleMod += def.militaryMoraleMod || 0;
    opinionTolerance += def.opinionTolerance || 0;
  }

  for (const site of living.holySites) {
    if (site.stateId !== state.i) continue;
    if (site.bonusKind === "scholarship") devRateMod += 0.04;
    else if (site.bonusKind === "legitimacy") legitimacyMod += 2;
    else if (site.bonusKind === "defense") militaryMoraleMod += 0.03;
  }

  const drivers: string[] = [];

  if (isSecular) {
    const th = living.theology;
    const cosmFriction = th ? getTheologyOption("cosmology", th.cosmology).secularFrictionMod || 0 : 0;
    const sotFriction = th ? getTheologyOption("soteriology", th.soteriology).secularFrictionMod || 0 : 0;
    const authFriction = th ? getTheologyOption("authority", th.authority).secularFrictionMod || 0 : 0;
    const thFrictionSum = cosmFriction + sotFriction + authFriction;

    let baseSecularBacklash = 0;
    if (doc.pluralism === "fundamentalist" || doc.clericalAppointment === "theocratic") {
      baseSecularBacklash = -10;
    } else if (doc.pluralism === "righteous") {
      baseSecularBacklash = -5;
    }
    const secularClergyAppBase =
      baseSecularBacklash !== 0 ? Math.round(minmax(baseSecularBacklash - thFrictionSum * 0.7, -18, -1)) : 0;
    let secularClergyApp = secularClergyAppBase;
    if (secularClergyApp <= -10) drivers.push(t("Secularization backlash"));
    else if (secularClergyApp < 0) drivers.push(t("Disestablished church"));

    secularClergyApp += matchingVirtues.length * 3 - matchingSins.length * 4;
    drivers.push(t("Secular separation"));

    return {
      isSecular: true,
      officialReligionId: null,
      majorityReligionId,
      fervor: living.fervor,
      ruralOutMod: rn(ruralOutMod * 0.5, 4),
      craftOutMod: rn(craftOutMod * 0.5, 4),
      devRateMod: rn(devRateMod * 0.5, 4),
      tradeMarginMod: rn(tradeMarginMod * 0.5, 4),
      stapleFloorBonus: rn(stapleFloorBonus * 0.5, 4),
      titheShare: 0,
      legitimacyMod: 0,
      clergyCloutBonus: -6,
      clergyApprovalMod: secularClergyApp,
      militaryMoraleMod: 0,
      unrestMinorityMult: 0.2,
      blessed: false,
      excommunicated: false,
      matchingVirtues,
      matchingSins,
      lawFriction: 0,
      drivers
    };
  }

  const blessed = Boolean((living.blessedStates[state.i] ?? -1) > simCycle);
  const excommunicated = Boolean((living.excommunicatedStates[state.i] ?? -1) > simCycle);

  if (matchingVirtues.length > 0) {
    legitimacyMod += matchingVirtues.length * 5;
    clergyApprovalMod += matchingVirtues.length * 6;
    const names = matchingVirtues.map(id => RULER_TRAIT_META[id]?.label() ?? id).join(", ");
    drivers.push(`${t("Virtuous")}: ${names}`);
  }
  if (matchingSins.length > 0) {
    legitimacyMod -= matchingSins.length * 6;
    clergyApprovalMod -= matchingSins.length * 8;
    const names = matchingSins.map(id => RULER_TRAIT_META[id]?.label() ?? id).join(", ");
    drivers.push(`${t("Sinful")}: ${names}`);
  }

  if (blessed) {
    legitimacyMod += 8;
    clergyApprovalMod += 6;
    drivers.push(t("Coronation Blessing"));
  }
  if (excommunicated) {
    legitimacyMod -= 14;
    clergyApprovalMod -= 16;
    drivers.push(t("Excommunicated"));
  }

  let lawFriction = 0;
  let lawFrictionNote: string | undefined;
  const churchLaw = state.politics?.laws?.church_state;
  if (churchLaw === "theocratic_supremacy" && doc.pluralism === "pluralist") {
    lawFriction = 8;
    lawFrictionNote = t("Pluralist faith clashes with Theocratic Supremacy");
    clergyApprovalMod -= 6;
  } else if (churchLaw === "freedom_conscience" && doc.pluralism === "fundamentalist") {
    lawFriction = 8;
    lawFrictionNote = t("Fundamentalist clergy oppose Freedom of Conscience");
    clergyApprovalMod -= 8;
  }

  let titheShare = docAppt.titheShare ?? 0.015;
  if (docEthic.titheShare) titheShare += docEthic.titheShare;
  if (doc.clericalAppointment === "congregational") titheShare = 0;
  else if (churchLaw === "theocratic_supremacy") titheShare += 0.01;
  else if (churchLaw === "freedom_conscience") titheShare *= 0.65;

  const baseMinorityMult = docPluralism.unrestMinorityMult ?? 1;
  const toleranceShift = opinionTolerance >= 6 ? 0.78 : 1;

  return {
    isSecular: false,
    officialReligionId,
    majorityReligionId,
    fervor: living.fervor,
    ruralOutMod: rn(ruralOutMod, 4),
    craftOutMod: rn(craftOutMod, 4),
    devRateMod: rn(devRateMod, 4),
    tradeMarginMod: rn(tradeMarginMod, 4),
    stapleFloorBonus: rn(stapleFloorBonus, 4),
    titheShare: rn(minmax(titheShare, 0, 0.06), 4),
    legitimacyMod: Math.round(minmax(legitimacyMod, -22, 20)),
    clergyCloutBonus: Math.round(minmax(clergyCloutBonus, -8, 12)),
    clergyApprovalMod: Math.round(minmax(clergyApprovalMod, -22, 18)),
    militaryMoraleMod: rn(militaryMoraleMod, 4),
    unrestMinorityMult: rn(minmax(baseMinorityMult * toleranceShift, 0.25, 1.45), 2),
    blessed,
    excommunicated,
    matchingVirtues,
    matchingSins,
    lawFriction,
    lawFrictionNote,
    drivers
  };
}

export function getInterfaithOpinion(
  viewerId: number,
  targetId: number
): { drivers: { key: string; label: string; value: number }[] } {
  const viewer = pack?.states?.[viewerId];
  const target = pack?.states?.[targetId];
  if (!viewer?.i || !target?.i || viewer.removed || target.removed) return { drivers: [] };

  const secA = isSecularState(viewer);
  const secB = isSecularState(target);
  const offA = getOfficialReligionId(viewer);
  const offB = getOfficialReligionId(target);
  const majA = getMajorityReligionId(viewer);
  const majB = getMajorityReligionId(target);
  const drivers: { key: string; label: string; value: number }[] = [];

  if (secA && secB) {
    drivers.push({ key: "religion", label: t("Secular Accord"), value: 4 });
    return { drivers };
  }

  if (secA || secB) {
    const confessional = secA ? target : viewer;
    const secular = secA ? viewer : target;
    const rel = getReligionById(getOfficialReligionId(confessional));
    const isFund = rel?.living?.doctrines.pluralism === "fundamentalist";
    const isTheo =
      confessional.form === "Theocracy" || confessional.politics?.constitution?.executive === "supreme_cleric";
    if (isFund || isTheo) {
      let penalty = isTheo && isFund ? -12 : -9;
      const holdsSite = Boolean(rel?.living?.holySites.some(hs => hs.stateId === secular.i));
      if (holdsSite) {
        penalty -= 3;
        drivers.push({ key: "religion", label: t("Impious Holy Site Stewardship"), value: penalty });
      } else {
        drivers.push({ key: "religion", label: t("Secularist State"), value: penalty });
      }
    }
    return { drivers };
  }

  const rA = offA ?? majA;
  const rB = offB ?? majB;
  if (!rA || !rB) return { drivers };
  const relA = getReligionById(rA);
  const relB = getReligionById(rB);
  const docA = relA?.living?.doctrines;
  const docB = relB?.living?.doctrines;
  const simCycle = getWorldSimCycle();

  if (rA === rB) {
    let base = 10;
    if (docA?.pluralism === "fundamentalist") base = 14;
    else if (docA?.pluralism === "pluralist") base = 7;
    drivers.push({ key: "religion", label: t("Shared Faith"), value: base });

    const excommB = Boolean(relA?.living && (relA.living.excommunicatedStates[targetId] ?? -1) > simCycle);
    if (excommB) {
      drivers.push({ key: "excommunication", label: t("Excommunicated"), value: -18 });
    }

    const faithFervor = relA?.living?.fervor ?? 40;
    const stateFervorA =
      viewer.form === "Theocracy" || viewer.politics?.constitution?.executive === "supreme_cleric"
        ? (viewer.politics?.regimeState?.religiousFervor ?? 60)
        : 40;
    const stateFervorB =
      target.form === "Theocracy" || target.politics?.constitution?.executive === "supreme_cleric"
        ? (target.politics?.regimeState?.religiousFervor ?? 60)
        : 40;
    const fervor = Math.max(faithFervor, stateFervorA, stateFervorB);
    const decA = viewer.politics?.regimeState?.activeReligiousDecree;
    const decB = target.politics?.regimeState?.activeReligiousDecree;
    const zealBoost =
      decA === "crusade_zeal" || decB === "crusade_zeal" || decA === "inquisition" || decB === "inquisition" ? 4 : 0;
    const theo =
      viewer.form === "Theocracy" ||
      target.form === "Theocracy" ||
      viewer.politics?.constitution?.executive === "supreme_cleric" ||
      target.politics?.constitution?.executive === "supreme_cleric";
    if (theo && fervor >= 55) {
      drivers.push({
        key: "sectarian",
        label: t("Sacred Solidarity"),
        value: Math.min(12, Math.round((fervor - 40) * 0.15) + zealBoost)
      });
    }
    return { drivers };
  }

  let divide = -8;
  if (docA?.pluralism === "fundamentalist" || docB?.pluralism === "fundamentalist") divide = -14;
  else if (docA?.pluralism === "pluralist" && docB?.pluralism === "pluralist") divide = -2;
  else if (docA?.pluralism === "pluralist" || docB?.pluralism === "pluralist") divide = -4;

  const hasSyncretic =
    relA?.living?.tenets.includes("syncretic_folk") ||
    relB?.living?.tenets.includes("syncretic_folk") ||
    relA?.living?.tenets.includes("ritual_hospitality") ||
    relB?.living?.tenets.includes("ritual_hospitality");
  if (hasSyncretic) divide = Math.min(-1, divide + 3);

  drivers.push({ key: "religion", label: t("Religious Divide"), value: divide });

  const thA = relA?.living?.theology;
  const thB = relB?.living?.theology;
  const isHeresySplit =
    (relA?.type === "Heresy" && relA.origins?.includes(rB)) || (relB?.type === "Heresy" && relB.origins?.includes(rA));
  if (isHeresySplit) {
    const parentDoc = relA?.type === "Heresy" ? docB : docA;
    if (parentDoc?.pluralism === "fundamentalist") {
      drivers.push({ key: "theology", label: t("Heresy Schism"), value: -5 });
    } else {
      drivers.push({ key: "theology", label: t("Theological Kinship"), value: 3 });
    }
  } else if (thA && thB && thA.cosmology === thB.cosmology) {
    drivers.push({ key: "theology", label: t("Theological Kinship"), value: 4 });
  }

  const theo =
    viewer.form === "Theocracy" ||
    target.form === "Theocracy" ||
    viewer.politics?.constitution?.executive === "supreme_cleric" ||
    target.politics?.constitution?.executive === "supreme_cleric";
  const stateFervorA =
    viewer.form === "Theocracy" || viewer.politics?.constitution?.executive === "supreme_cleric"
      ? (viewer.politics?.regimeState?.religiousFervor ?? 60)
      : 40;
  const stateFervorB =
    target.form === "Theocracy" || target.politics?.constitution?.executive === "supreme_cleric"
      ? (target.politics?.regimeState?.religiousFervor ?? 60)
      : 40;
  const maxFervor = Math.max(relA?.living?.fervor ?? 40, relB?.living?.fervor ?? 40, stateFervorA, stateFervorB);
  const decA = viewer.politics?.regimeState?.activeReligiousDecree;
  const decB = target.politics?.regimeState?.activeReligiousDecree;
  const zealBoost =
    decA === "crusade_zeal" || decB === "crusade_zeal" || decA === "inquisition" || decB === "inquisition" ? 4 : 0;
  if (theo && maxFervor >= 55) {
    drivers.push({
      key: "sectarian",
      label: t("Sectarian Zeal"),
      value: -Math.min(10, Math.round((maxFervor - 40) * 0.15) + zealBoost)
    });
  }
  return { drivers };
}

export function canDeclareHolyWar(
  attackerId: number,
  defenderId: number
): { holyWar: boolean; reclaimHolySite: boolean; targetSite?: HolySite; reason?: string } {
  const attacker = pack?.states?.[attackerId];
  const defender = pack?.states?.[defenderId];
  if (!attacker?.i || attacker.removed || !defender?.i || defender.removed) {
    return { holyWar: false, reclaimHolySite: false, reason: t("Invalid belligerents.") };
  }
  if (isSecularState(attacker)) {
    return { holyWar: false, reclaimHolySite: false, reason: t("Secular states cannot proclaim Sacred Wars.") };
  }
  const atkRelId = getOfficialReligionId(attacker);
  const rel = getReligionById(atkRelId);
  if (!rel?.living) {
    return { holyWar: false, reclaimHolySite: false, reason: t("Realm has no official living faith.") };
  }

  const defRelId = getOfficialReligionId(defender);
  if (defRelId && defRelId === atkRelId) {
    return {
      holyWar: false,
      reclaimHolySite: false,
      reason: t("Cannot declare Sacred War against a co-religionist realm.")
    };
  }

  const militancy = rel.living.doctrines.militancy;
  if (militancy === "pacifist") {
    return { holyWar: false, reclaimHolySite: false, reason: t("Pacifist doctrine forbids Sacred Wars.") };
  }

  const defSecular = isSecularState(defender);
  const fervor = rel.living.fervor ?? 50;
  const isFund = rel.living.doctrines.pluralism === "fundamentalist";
  const targetSite = rel.living.holySites.find(hs => hs.stateId === defenderId);

  const reclaimHolySite = Boolean(targetSite && (!defSecular || (isFund && fervor >= 75)));
  const isTheo = attacker.form === "Theocracy" || attacker.politics?.constitution?.executive === "supreme_cleric";
  const holyWarAllowedByDoctrine = militancy === "sanctioned_holy_war" || (isTheo && fervor >= 65);
  const holyWar = Boolean(holyWarAllowedByDoctrine && (!defSecular || (isFund && fervor >= 75)));

  if (!holyWar && !reclaimHolySite) {
    if (defSecular && targetSite) {
      return {
        holyWar: false,
        reclaimHolySite: false,
        reason: t(
          "Peaceful secular stewardship only triggers a Crusade for Fundamentalist faiths at high Fervor (>=75)."
        )
      };
    }
    return {
      holyWar: false,
      reclaimHolySite: false,
      reason: t("Requires Sanctioned Holy War doctrine, militant Theocracy, or a held Holy Site.")
    };
  }

  return { holyWar, reclaimHolySite, targetSite };
}
