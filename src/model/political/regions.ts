import Alea from "alea";
import { ESTATE_IDS } from "@/data/politics";
import {
  GOVERNOR_TRAIT_CATALOG,
  GOVERNOR_TRAIT_IDS,
  MACRO_REGION_COLORS,
  pickGovernorTitle,
  REGION_DIRECTIVE_CATALOG,
  STRUCTURE_CENTRALIZATION_MODS
} from "@/data/regions";
import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { generatePersonName } from "@/model/political/leadership";
import type { Province } from "@/model/political/provinces-generator";
import type { State } from "@/model/political/states-generator";
import type { EstateId, PoliticalEventEntry, StateStructureType } from "@/types/politics";
import type { MacroRegion, RegionDirectiveId, RegionGovernor, RegionModifiers, RegionSummary } from "@/types/regions";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";

const NEUTRAL_REGION_MODIFIERS: RegionModifiers = {
  regionId: "",
  regionName: "",
  sprawlDiscount: 0,
  taxMod: 0,
  ruralMod: 0,
  craftMod: 0,
  devRateMod: 0,
  unrestMod: 0,
  autonomyTargetShift: 0,
  defenseMod: 0,
  disloyal: false
};

function getProvincePos(prov: Province | undefined): [number, number] {
  if (!prov) return [0, 0];
  if (prov.pole) return [prov.pole[0], prov.pole[1]];
  const burg = prov.burg ? pack.burgs?.[prov.burg] : undefined;
  if (burg && !burg.removed) return [burg.x, burg.y];
  const centerCell = prov.center;
  if (centerCell !== undefined && pack.cells?.p?.[centerCell]) {
    return pack.cells.p[centerCell];
  }
  return [0, 0];
}

function getLivingStateProvinces(stateId: number): Province[] {
  return (pack.provinces ?? []).filter(p => p?.i && !p.removed && p.state === stateId);
}

function createGovernor(
  state: State,
  rng: () => number,
  estateOverride?: EstateId,
  skillOverride?: number
): RegionGovernor {
  const structure: StateStructureType = state.politics?.constitution?.structure ?? "unitary";
  const structDef = STRUCTURE_CENTRALIZATION_MODS[structure];
  const estate = estateOverride ?? ESTATE_IDS[Math.floor(rng() * 4)]; // bias toward governing elites/merchants/clergy/military
  const trait = GOVERNOR_TRAIT_IDS[Math.floor(rng() * GOVERNOR_TRAIT_IDS.length)];
  const skill = skillOverride ?? 1 + Math.floor(rng() * 5);
  const traitBias = GOVERNOR_TRAIT_CATALOG[trait]?.loyaltyBias ?? 0;
  const baseLoyalty = Math.round(minmax(58 + structDef.loyaltyBonus + traitBias + (rng() - 0.5) * 18, 25, 95));

  return {
    name: generatePersonName(state.culture || 0, rng),
    title: pickGovernorTitle(structure, state.formName),
    estate,
    skill,
    loyalty: baseLoyalty,
    trait,
    age: 26 + Math.floor(rng() * 34),
    tenureMonths: 0
  };
}

function nextRegionId(existing: MacroRegion[]): string {
  let n = existing.length + 1;
  const used = new Set(existing.map(r => r.id));
  while (used.has(`mr_${n}`)) n++;
  return `mr_${n}`;
}

function pickNearestRegion(
  prov: Province,
  candidates: MacroRegion[],
  adj: Map<number, Set<number>>
): MacroRegion | undefined {
  if (!candidates.length) return undefined;
  const neighbors = adj.get(prov.i);
  if (neighbors?.size) {
    for (const region of candidates) {
      if (region.provinceIds.some(id => neighbors.has(id))) return region;
    }
  }
  const [px, py] = getProvincePos(prov);
  let best = candidates[0];
  let bestDist = Infinity;
  for (const region of candidates) {
    const seat = pack.provinces?.[region.seatProvinceId] ?? pack.provinces?.[region.provinceIds[0]];
    const [sx, sy] = getProvincePos(seat);
    const d2 = (px - sx) ** 2 + (py - sy) ** 2;
    if (d2 < bestDist) {
      bestDist = d2;
      best = region;
    }
  }
  return best;
}

class RegionsModule {
  getProvinceAdjacency(stateId: number): Map<number, Set<number>> {
    const adj = new Map<number, Set<number>>();
    for (const p of pack.provinces ?? []) {
      if (p?.i && !p.removed && p.state === stateId) adj.set(p.i, new Set());
    }
    const cells = pack.cells;
    if (!cells?.i || !cells.c || !cells.province || !cells.state) return adj;

    const hArr = cells.h;
    for (let idx = 0; idx < cells.i.length; idx++) {
      const c = cells.i[idx];
      if (cells.state[c] !== stateId || (hArr && hArr[c] < 20)) continue;
      const p1 = cells.province[c];
      if (!p1 || !adj.has(p1)) continue;
      for (const n of cells.c[c] ?? []) {
        if (cells.state[n] !== stateId || (hArr && hArr[n] < 20)) continue;
        const p2 = cells.province[n];
        if (!p2 || p2 === p1 || !adj.has(p2)) continue;
        adj.get(p1)!.add(p2);
        adj.get(p2)!.add(p1);
      }
    }
    return adj;
  }

  autoPartitionState(state: State, rng?: () => number): MacroRegion[] {
    if (!state?.i || state.removed) return [];
    const provs = getLivingStateProvinces(state.i);
    if (!provs.length) return [];

    const mapSeed = (globalThis as { seed?: string }).seed || "ggmg";
    const rand = rng ?? Alea(`${mapSeed}-regions-${state.i}-${state.name}`);
    const structure: StateStructureType = state.politics?.constitution?.structure ?? "unitary";
    const structDef = STRUCTURE_CENTRALIZATION_MODS[structure];
    const targetRegions = provs.length <= 2 ? 1 : minmax(Math.round(provs.length / structDef.provincesPerRegion), 2, 6);

    const capProvId = Autonomy.getCapitalProvinceId(state) || provs[0].i;
    const capProv = provs.find(p => p.i === capProvId) ?? provs[0];
    const adj = this.getProvinceAdjacency(state.i);

    const seeds: Province[] = [capProv];
    const seedIds = new Set<number>([capProv.i]);
    while (seeds.length < targetRegions && seeds.length < provs.length) {
      let best: Province | null = null;
      let bestScore = -1;
      for (const candidate of provs) {
        if (seedIds.has(candidate.i)) continue;
        const [cx, cy] = getProvincePos(candidate);
        let minD2 = Infinity;
        for (const s of seeds) {
          const [sx, sy] = getProvincePos(s);
          const d2 = (cx - sx) ** 2 + (cy - sy) ** 2;
          if (d2 < minD2) minD2 = d2;
        }
        const popWeight = 1 + Math.min(1, ((candidate.rural || 0) + (candidate.urban || 0)) / 200) * 0.25;
        const score = minD2 * popWeight;
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      if (!best) break;
      seeds.push(best);
      seedIds.add(best.i);
    }

    // Multi-source BFS assignment over in-state province adjacency for contiguity
    const assignedRegion = new Map<number, number>();
    const queue: { provId: number; regionIdx: number }[] = [];
    seeds.forEach((s, idx) => {
      assignedRegion.set(s.i, idx);
      queue.push({ provId: s.i, regionIdx: idx });
    });

    let head = 0;
    while (head < queue.length) {
      const { provId, regionIdx } = queue[head++];
      for (const nProv of adj.get(provId) ?? []) {
        if (assignedRegion.has(nProv)) continue;
        assignedRegion.set(nProv, regionIdx);
        queue.push({ provId: nProv, regionIdx });
      }
    }

    // Fallback for disconnected/island provinces: nearest seed centroid
    for (const p of provs) {
      if (assignedRegion.has(p.i)) continue;
      const [px, py] = getProvincePos(p);
      let bestIdx = 0;
      let bestD2 = Infinity;
      seeds.forEach((s, idx) => {
        const [sx, sy] = getProvincePos(s);
        const d2 = (px - sx) ** 2 + (py - sy) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = idx;
        }
      });
      assignedRegion.set(p.i, bestIdx);
    }

    const buckets = seeds.map(() => [] as number[]);
    for (const p of provs) {
      buckets[assignedRegion.get(p.i) ?? 0].push(p.i);
    }

    return seeds.map((seat, idx) => {
      const ids = buckets[idx];
      const isCap = idx === 0;
      const baseName = seat.name || state.name;
      const name = isCap ? t("{{name}} Viceroyalty", { name: baseName }) : t("{{name}} March", { name: baseName });
      return {
        id: `mr_${idx + 1}`,
        name,
        color: MACRO_REGION_COLORS[idx % MACRO_REGION_COLORS.length],
        seatProvinceId: seat.i,
        provinceIds: ids,
        directive: isCap ? "balanced" : idx % 3 === 1 ? "economic_development" : "balanced",
        governor: createGovernor(state, rand),
        isCapitalRegion: isCap
      };
    });
  }

  backfillState(state: State): void {
    if (!state?.i || state.removed || !state.politics) return;
    const provs = getLivingStateProvinces(state.i);
    if (!provs.length) {
      state.politics.macroRegions = [];
      return;
    }

    const existing = state.politics.macroRegions;
    if (!existing?.length) {
      state.politics.macroRegions = this.autoPartitionState(state);
      return;
    }

    const validProvIds = new Set(provs.map(p => p.i));
    const seen = new Set<number>();
    const capProvId = Autonomy.getCapitalProvinceId(state) || provs[0].i;

    const cleaned: MacroRegion[] = [];
    for (const region of existing) {
      const kept = (region.provinceIds ?? []).filter(pid => {
        if (!validProvIds.has(pid) || seen.has(pid)) return false;
        seen.add(pid);
        return true;
      });
      if (!kept.length) continue;
      const seat =
        validProvIds.has(region.seatProvinceId) && kept.includes(region.seatProvinceId)
          ? region.seatProvinceId
          : kept[0];
      cleaned.push({
        ...region,
        seatProvinceId: seat,
        provinceIds: kept,
        directive: REGION_DIRECTIVE_CATALOG[region.directive] ? region.directive : "balanced",
        isCapitalRegion: kept.includes(capProvId)
      });
    }

    if (!cleaned.length) {
      state.politics.macroRegions = this.autoPartitionState(state);
      return;
    }

    // Ensure every province belongs to some region
    const adj = this.getProvinceAdjacency(state.i);
    for (const prov of provs) {
      if (seen.has(prov.i)) continue;
      const target = pickNearestRegion(prov, cleaned, adj) ?? cleaned[0];
      target.provinceIds.push(prov.i);
      if (prov.i === capProvId) target.isCapitalRegion = true;
      seen.add(prov.i);
    }

    state.politics.macroRegions = cleaned;
  }

  backfillAll(): void {
    for (const state of pack.states ?? []) {
      if (state?.i && !state.removed && state.politics) {
        this.backfillState(state);
      }
    }
  }

  getProvinceRegion(prov: Province | undefined, state?: State): MacroRegion | undefined {
    if (!prov?.i) return undefined;
    const owner = state ?? pack.states?.[prov.state];
    const regions = owner?.politics?.macroRegions;
    if (!regions?.length) return undefined;
    return regions.find(r => r.provinceIds.includes(prov.i));
  }

  getProvinceModifiers(prov: Province | undefined, state?: State): RegionModifiers {
    if (!prov?.i) return NEUTRAL_REGION_MODIFIERS;
    const owner = state ?? pack.states?.[prov.state];
    const region = this.getProvinceRegion(prov, owner);
    if (!region) return NEUTRAL_REGION_MODIFIERS;

    const dir = REGION_DIRECTIVE_CATALOG[region.directive] ?? REGION_DIRECTIVE_CATALOG.balanced;
    const trait = GOVERNOR_TRAIT_CATALOG[region.governor.trait] ?? GOVERNOR_TRAIT_CATALOG.administrator;
    const structure: StateStructureType = owner?.politics?.constitution?.structure ?? "unitary";
    const structDef = STRUCTURE_CENTRALIZATION_MODS[structure];
    const skillFactor = 0.75 + minmax(region.governor.skill || 3, 1, 5) * 0.12;
    const disloyal = (region.governor.loyalty ?? 60) < 35;

    const rawSprawlRelief = (dir.sprawlRelief + trait.sprawlRelief) * skillFactor;
    const sprawlDiscount = rn(minmax(disloyal ? rawSprawlRelief * 0.45 - 0.08 : rawSprawlRelief, -0.15, 0.38), 3);

    return {
      regionId: region.id,
      regionName: region.name,
      sprawlDiscount,
      taxMod: rn(minmax(dir.taxMod + trait.taxMod + (disloyal ? -0.08 : 0), -0.2, 0.18), 3),
      ruralMod: rn(minmax(dir.ruralMod + trait.ruralMod, -0.15, 0.2), 3),
      craftMod: rn(minmax(dir.craftMod + trait.craftMod, -0.15, 0.2), 3),
      devRateMod: rn(minmax(dir.devRateMod + trait.devRateMod, -0.15, 0.28), 3),
      unrestMod: Math.round(dir.unrestMod + trait.unrestMod + (disloyal ? 7 : 0)),
      autonomyTargetShift: Math.round(
        dir.autonomyTargetShift + trait.autonomyTargetShift + structDef.autonomyTargetShift + (disloyal ? 14 : 0)
      ),
      defenseMod: rn(minmax(dir.defenseMod + trait.defenseMod, -0.1, 0.35), 3),
      disloyal
    };
  }

  getStateSummary(state: State | undefined): RegionSummary {
    const regions = state?.politics?.macroRegions ?? [];
    if (!regions.length) {
      return { regionCount: 0, governedProvinces: 0, avgLoyalty: 100, disloyalCount: 0, sprawlSaved: 0 };
    }
    let provSum = 0;
    let loyaltySum = 0;
    let disloyalCount = 0;
    let discountSum = 0;

    for (const region of regions) {
      loyaltySum += region.governor.loyalty ?? 60;
      if ((region.governor.loyalty ?? 60) < 35) disloyalCount++;
      for (const pid of region.provinceIds) {
        const prov = pack.provinces?.[pid];
        if (!prov || prov.removed || prov.state !== state?.i) continue;
        provSum++;
        discountSum += this.getProvinceModifiers(prov, state).sprawlDiscount;
      }
    }

    return {
      regionCount: regions.length,
      governedProvinces: provSum,
      avgLoyalty: rn(loyaltySum / regions.length, 1),
      disloyalCount,
      sprawlSaved: provSum > 0 ? rn(discountSum / provSum, 3) : 0
    };
  }

  renameRegion(stateId: number, regionId: string, name: string): boolean {
    const state = pack.states?.[stateId];
    const trimmed = name.trim();
    const region = state?.politics?.macroRegions?.find(r => r.id === regionId);
    if (!region || !trimmed) return false;
    region.name = trimmed;
    Pack.markChanged();
    return true;
  }

  setRegionDirective(stateId: number, regionId: string, directiveId: RegionDirectiveId): boolean {
    const state = pack.states?.[stateId];
    const region = state?.politics?.macroRegions?.find(r => r.id === regionId);
    if (!region || !REGION_DIRECTIVE_CATALOG[directiveId]) return false;
    region.directive = directiveId;
    Pack.markChanged();
    return true;
  }

  assignProvinceToRegion(
    stateId: number,
    provinceId: number,
    targetRegionId: string
  ): { ok: boolean; reason?: string } {
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[provinceId];
    if (!state?.i || state.removed || !prov?.i || prov.removed || prov.state !== stateId) {
      return { ok: false, reason: t("Province does not belong to this state.") };
    }
    this.backfillState(state);
    const regions = state.politics!.macroRegions!;
    const source = regions.find(r => r.provinceIds.includes(provinceId));
    const target = regions.find(r => r.id === targetRegionId);
    if (!source || !target) return { ok: false, reason: t("Region not found.") };
    if (source.id === target.id) return { ok: true };

    const capProvId = Autonomy.getCapitalProvinceId(state);
    if (capProvId && provinceId === capProvId && !target.isCapitalRegion) {
      return { ok: false, reason: t("Capital province must remain inside the Crown Capital Region.") };
    }

    const adj = this.getProvinceAdjacency(stateId);
    const inStateNeighbors = adj.get(provinceId);
    if (inStateNeighbors && inStateNeighbors.size > 0) {
      const touchesTarget = target.provinceIds.some(pid => inStateNeighbors.has(pid));
      if (!touchesTarget) {
        return { ok: false, reason: t("Province must border the destination Macro-Region to preserve contiguity.") };
      }
    }

    source.provinceIds = source.provinceIds.filter(id => id !== provinceId);
    target.provinceIds.push(provinceId);

    if (source.provinceIds.length === 0) {
      state.politics!.macroRegions = regions.filter(r => r.id !== source.id);
    } else if (source.seatProvinceId === provinceId) {
      source.seatProvinceId = source.provinceIds[0];
    }

    Pack.markChanged();
    return { ok: true };
  }

  createRegion(
    stateId: number,
    seedProvinceId: number,
    name?: string,
    rng: () => number = Math.random
  ): { ok: boolean; region?: MacroRegion; reason?: string } {
    const state = pack.states?.[stateId];
    const prov = pack.provinces?.[seedProvinceId];
    if (!state?.i || state.removed || !prov?.i || prov.removed || prov.state !== stateId) {
      return { ok: false, reason: t("Invalid seed province.") };
    }
    this.backfillState(state);
    const regions = state.politics!.macroRegions!;
    const capProvId = Autonomy.getCapitalProvinceId(state);
    if (seedProvinceId === capProvId) {
      return { ok: false, reason: t("Cannot split the Crown Capital province out of the Capital Region.") };
    }

    const source = regions.find(r => r.provinceIds.includes(seedProvinceId));
    if (!source || source.provinceIds.length < 2) {
      return { ok: false, reason: t("Source region must contain at least 2 provinces before splitting.") };
    }

    source.provinceIds = source.provinceIds.filter(id => id !== seedProvinceId);
    if (source.seatProvinceId === seedProvinceId) source.seatProvinceId = source.provinceIds[0];

    const newRegion: MacroRegion = {
      id: nextRegionId(regions),
      name: name?.trim() || t("{{name}} Governorship", { name: prov.name }),
      color: MACRO_REGION_COLORS[regions.length % MACRO_REGION_COLORS.length],
      seatProvinceId: seedProvinceId,
      provinceIds: [seedProvinceId],
      directive: "balanced",
      governor: createGovernor(state, rng),
      isCapitalRegion: false
    };
    regions.push(newRegion);
    Pack.markChanged();
    return { ok: true, region: newRegion };
  }

  dissolveRegion(stateId: number, regionId: string): { ok: boolean; reason?: string } {
    const state = pack.states?.[stateId];
    if (!state?.i || state.removed || !state.politics) return { ok: false, reason: t("State unavailable.") };
    this.backfillState(state);
    const regions = state.politics.macroRegions!;
    if (regions.length <= 1) return { ok: false, reason: t("Cannot dissolve the sole remaining region.") };

    const target = regions.find(r => r.id === regionId);
    if (!target) return { ok: false, reason: t("Region not found.") };
    if (target.isCapitalRegion) return { ok: false, reason: t("Cannot dissolve the Crown Capital Region.") };

    const remaining = regions.filter(r => r.id !== regionId);
    const adj = this.getProvinceAdjacency(stateId);
    for (const pid of target.provinceIds) {
      const prov = pack.provinces?.[pid];
      const dest = (prov ? pickNearestRegion(prov, remaining, adj) : undefined) ?? remaining[0];
      dest.provinceIds.push(pid);
    }

    state.politics.macroRegions = remaining;
    Pack.markChanged();
    return { ok: true };
  }

  registerRegion(
    stateId: number,
    regionName: string,
    provinceIds: number[],
    rng: () => number = Math.random
  ): MacroRegion | null {
    const state = pack.states?.[stateId];
    const valid = provinceIds.filter(pid => {
      const p = pack.provinces?.[pid];
      return Boolean(p?.i && !p.removed && p.state === stateId);
    });
    if (!state?.i || state.removed || !state.politics || !valid.length) return null;

    state.politics.macroRegions ??= [];
    const validSet = new Set(valid);
    for (const r of state.politics.macroRegions) {
      r.provinceIds = r.provinceIds.filter(pid => !validSet.has(pid));
    }
    state.politics.macroRegions = state.politics.macroRegions.filter(r => r.provinceIds.length > 0);

    const newRegion: MacroRegion = {
      id: nextRegionId(state.politics.macroRegions),
      name: regionName.trim() || t("Integrated Governorship"),
      color: MACRO_REGION_COLORS[state.politics.macroRegions.length % MACRO_REGION_COLORS.length],
      seatProvinceId: valid[0],
      provinceIds: valid,
      directive: "balanced",
      governor: createGovernor(state, rng),
      isCapitalRegion: false
    };
    state.politics.macroRegions.push(newRegion);
    Pack.markChanged();
    return newRegion;
  }

  appointGovernor(
    stateId: number,
    regionId: string,
    estate?: EstateId,
    rng: () => number = Math.random
  ): { ok: boolean; governor?: RegionGovernor; reason?: string } {
    const state = pack.states?.[stateId];
    if (!state?.i || state.removed || !state.politics) return { ok: false, reason: t("State unavailable.") };
    this.backfillState(state);
    const region = state.politics.macroRegions?.find(r => r.id === regionId);
    if (!region) return { ok: false, reason: t("Region not found.") };

    const prevLoyalty = region.governor.loyalty ?? 50;
    const newGov = createGovernor(state, rng, estate);
    region.governor = newGov;

    if (prevLoyalty >= 55) {
      state.politics.reformPenalty = minmax((state.politics.reformPenalty || 0) + 3, 0, 30);
    }
    Pack.markChanged();
    return { ok: true, governor: newGov };
  }

  advanceCycle(months: number, nextCycle: number, rng: () => number): { events: PoliticalEventEntry[] } {
    const events: PoliticalEventEntry[] = [];
    if (months <= 0) return { events };
    const years = months / 12;

    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed || !state.politics) continue;
      this.backfillState(state);
      const regions = state.politics.macroRegions ?? [];
      const structure: StateStructureType = state.politics.constitution?.structure ?? "unitary";
      const structDef = STRUCTURE_CENTRALIZATION_MODS[structure];

      for (const region of regions) {
        const gov = region.governor;
        gov.tenureMonths = (gov.tenureMonths || 0) + months;
        gov.age = Math.round((gov.age || 35) + years);

        if (gov.age >= 72 && rng() < Math.min(0.85, (gov.age - 70) * 0.2 * years)) {
          region.governor = createGovernor(state, rng);
          continue;
        }

        const traitBias = GOVERNOR_TRAIT_CATALOG[gov.trait]?.loyaltyBias ?? 0;
        const crisisDrag = state.politics.activeCrisis ? -12 : 0;
        const targetLoyalty = minmax(
          62 + structDef.loyaltyBonus + traitBias + (region.isCapitalRegion ? 12 : 0) + crisisDrag,
          12,
          96
        );
        const step = Math.min(1, 0.25 * years);
        gov.loyalty = Math.round(minmax(gov.loyalty + (targetLoyalty - gov.loyalty) * step, 0, 100));

        if (!region.isCapitalRegion && gov.loyalty < 25) {
          state.politics.provinceSeparatism ??= {};
          for (const pid of region.provinceIds) {
            state.politics.provinceSeparatism[pid] = minmax(
              rn((state.politics.provinceSeparatism[pid] || 0) + 3 * years, 1),
              0,
              100
            );
          }
          if (rng() < 0.22 * years) {
            events.push({
              cycle: nextCycle,
              stateId: state.i,
              kind: "governor_crisis",
              headline: t("{{state}}: Disloyal Governor in {{region}}", { state: state.name, region: region.name }),
              detail: t("{{title}} {{gov}} is fueling autonomist unrest.", { title: gov.title, gov: gov.name })
            });
          }
        }
      }
    }

    return { events };
  }
}

export const Regions = new RegionsModule();
