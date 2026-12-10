import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { Regions } from "@/model/political/regions";
import type { DiplomaticWar, WarHistoryEntry } from "@/types/diplomacy";
import { t } from "@/utils/i18n";
import { minmax, rn, si } from "@/utils/number-utils";
import type { Regiment } from "./military-generator";
import type { Province } from "./provinces-generator";
import type { State } from "./states-generator";

const isLivingState = (s?: State): s is State => Boolean(s?.i && !s.removed);

export type WarTickContext = {
  provincesByState: Map<number, Province[]>;
  capitalProvByState: Map<number, number>;
  strengthByState: Map<number, { atk?: number; def?: number }>;
  unitCrewMap: Map<string, number>;
};

export type SideCasualtyAcc = {
  units: number;
  personnel: number;
  byUnit: Record<string, number>;
};

function buildUnitCrewMap(): Map<string, number> {
  const map = new Map<string, number>();
  for (const u of options.map?.military?.units ?? []) {
    map.set(u.name, Math.max(1, u.crew || 1));
  }
  return map;
}

function getCapitalProvinceId(stateId: number, ctx?: WarTickContext): number {
  const cached = ctx?.capitalProvByState.get(stateId);
  if (cached !== undefined) return cached;
  const capBurgId = pack.states?.[stateId]?.capital;
  const capCell = capBurgId ? pack.burgs?.[capBurgId]?.cell : undefined;
  return capCell !== undefined ? (pack.cells?.province?.[capCell] ?? 0) : 0;
}

export function buildWarTickContext(): WarTickContext {
  const provincesByState = new Map<number, Province[]>();
  const capitalProvByState = new Map<number, number>();

  for (const s of pack.states ?? []) {
    if (!isLivingState(s)) continue;
    const capBurgId = s.capital;
    const capCell = capBurgId ? pack.burgs?.[capBurgId]?.cell : undefined;
    capitalProvByState.set(s.i, capCell !== undefined ? (pack.cells?.province?.[capCell] ?? 0) : 0);
  }

  for (const p of pack.provinces ?? []) {
    if (!p?.i || p.removed || !p.state) continue;
    let list = provincesByState.get(p.state);
    if (!list) {
      list = [];
      provincesByState.set(p.state, list);
    }
    list.push(p);
  }

  return { provincesByState, capitalProvByState, strengthByState: new Map(), unitCrewMap: buildUnitCrewMap() };
}

export function syncWarContextTransfer(
  ctx: WarTickContext | undefined,
  provinceId: number,
  fromStateId: number,
  toStateId: number
): void {
  if (!ctx) return;
  const prov = pack.provinces?.[provinceId];
  if (!prov) return;
  const fromList = ctx.provincesByState.get(fromStateId);
  if (fromList) {
    const idx = fromList.indexOf(prov);
    if (idx !== -1) fromList.splice(idx, 1);
  }
  let toList = ctx.provincesByState.get(toStateId);
  if (!toList) {
    toList = [];
    ctx.provincesByState.set(toStateId, toList);
  }
  if (!toList.includes(prov)) toList.push(prov);
}

function getProvinceCenter(prov: Province): { x: number; y: number } | null {
  if (prov.pole) return { x: prov.pole[0], y: prov.pole[1] };
  const burg = prov.burg ? pack.burgs?.[prov.burg] : undefined;
  if (burg && !burg.removed) return { x: burg.x, y: burg.y };
  const cells = pack.cells;
  if (cells?.p && prov.center !== undefined && cells.p[prov.center]) {
    return { x: cells.p[prov.center][0], y: cells.p[prov.center][1] };
  }
  return null;
}

function scaleRegimentCasualties(
  reg: Regiment,
  lossShare: number,
  popScale: number,
  crewMap: Map<string, number>,
  acc: SideCasualtyAcc
): boolean {
  const before = Math.max(0, reg.a || 0);
  const minPoints = reg.n ? 0.001 : 0.05;
  if (before <= minPoints) return false;
  const afterTarget = Math.max(minPoints, rn(before * (1 - lossShare), 6));
  if (afterTarget >= before) return false;
  const ratio = afterTarget / before;

  const unitKeys = reg.u ? Object.keys(reg.u) : [];
  if (unitKeys.length > 0) {
    let sumAfter = 0;
    for (const unitName of unitKeys) {
      const beforePts = Math.max(0, reg.u[unitName] || 0);
      if (!beforePts) continue;
      const afterPts = rn(beforePts * ratio, 6);
      const beforeCount = Math.ceil(rn(beforePts * popScale, 3));
      const afterCount = Math.ceil(rn(afterPts * popScale, 3));
      const lostCount = Math.max(0, beforeCount - afterCount);
      reg.u[unitName] = afterPts;
      sumAfter += afterPts;
      if (lostCount > 0) {
        const crew = crewMap.get(unitName) ?? 1;
        acc.units += lostCount;
        acc.personnel += lostCount * crew;
        acc.byUnit[unitName] = (acc.byUnit[unitName] || 0) + lostCount;
      }
    }
    reg.a = rn(sumAfter, 6);
    return true;
  }

  const beforeCount = Math.ceil(rn(before * popScale, 3));
  const afterCount = Math.ceil(rn(afterTarget * popScale, 3));
  const lostCount = Math.max(0, beforeCount - afterCount);
  reg.a = afterTarget;
  if (lostCount > 0) {
    acc.units += lostCount;
    acc.personnel += lostCount;
  }
  return true;
}

function hasActiveNavalForces(stateIds: number[]): boolean {
  for (const stateId of stateIds) {
    const state = pack.states?.[stateId];
    if (!isLivingState(state)) continue;
    for (const reg of state.military ?? []) {
      if (reg.n && (reg.a || 0) > 0.001) return true;
    }
  }
  return false;
}

function mergeUnitCounts(target: Record<string, number>, src: Record<string, number>): void {
  for (const [k, v] of Object.entries(src)) {
    if (v > 0) target[k] = (target[k] || 0) + v;
  }
}

function advanceSideForces(
  stateIds: number[],
  targetCenter: { x: number; y: number } | null,
  moveStep: number,
  lossShare: number,
  navalClash: boolean,
  popScale: number,
  crewMap: Map<string, number>,
  ctx?: WarTickContext
): SideCasualtyAcc {
  const acc: SideCasualtyAcc = { units: 0, personnel: 0, byUnit: {} };
  for (const stateId of stateIds) {
    const state = pack.states?.[stateId];
    if (!isLivingState(state)) continue;
    let changed = false;
    for (const reg of state.military ?? []) {
      if (!reg.a) continue;
      if (!reg.n && targetCenter) {
        reg.bx ??= reg.x;
        reg.by ??= reg.y;
        reg.x = rn(reg.x + (targetCenter.x - reg.x) * moveStep, 1);
        reg.y = rn(reg.y + (targetCenter.y - reg.y) * moveStep, 1);
      }
      const regShare = reg.n ? (navalClash ? lossShare * 0.5 : 0) : lossShare;
      if (regShare > 0 && scaleRegimentCasualties(reg, regShare, popScale, crewMap, acc)) {
        changed = true;
      }
    }
    if (changed) ctx?.strengthByState.delete(stateId);
  }
  return acc;
}

function computeSingleStateStrength(s: State, isDefender: boolean): number {
  let troops = 0;
  for (const reg of s.military ?? []) troops += reg.a || 0;
  const baseTroops = Math.max(1, troops || Math.round(((s.rural ?? 0) + (s.urban ?? 0)) * 0.02));
  const exh = s.diplomacyMeta?.warExhaustion ?? 0;
  const fiscalMult = s.economy?.fiscalCrisis ? 0.75 : 1;
  const exhMult = Math.max(0.45, 1 - exh / 220);
  const marchBonus = isDefender && s.diplomacyMeta?.subjectTier === "march" ? 1.25 : 1;
  return baseTroops * fiscalMult * exhMult * marchBonus;
}

export function computeSideStrength(stateIds: number[], isDefender: boolean, ctx?: WarTickContext): number {
  let total = 0;
  for (const stateId of stateIds) {
    const s = pack.states?.[stateId];
    if (!isLivingState(s)) continue;
    let entry = ctx?.strengthByState.get(stateId);
    let val = isDefender ? entry?.def : entry?.atk;
    if (val === undefined) {
      val = computeSingleStateStrength(s, isDefender);
      if (ctx) {
        entry ??= {};
        if (isDefender) entry.def = val;
        else entry.atk = val;
        ctx.strengthByState.set(stateId, entry);
      }
    }
    total += val;
  }
  return Math.max(1, rn(total, 2));
}

function findSideTargetProvince(
  sideIds: number[],
  preferredProvId: number | undefined,
  ctx?: WarTickContext
): Province | undefined {
  const sideSet = new Set(sideIds);
  if (preferredProvId) {
    const preferred = pack.provinces?.[preferredProvId];
    if (preferred?.i && !preferred.removed && sideSet.has(preferred.state)) return preferred;
  }

  let fallbackCap: Province | undefined;
  if (ctx) {
    for (const sid of sideIds) {
      const capId = getCapitalProvinceId(sid, ctx);
      for (const p of ctx.provincesByState.get(sid) ?? []) {
        if (!p.removed && p.i !== capId) return p;
        if (!p.removed && !fallbackCap) fallbackCap = p;
      }
    }
    return fallbackCap;
  }

  for (const p of pack.provinces ?? []) {
    if (!p?.i || p.removed || !sideSet.has(p.state)) continue;
    if (p.i !== getCapitalProvinceId(p.state)) return p;
    fallbackCap ??= p;
  }
  return fallbackCap;
}

export function advanceRegimentsAndClashes(
  war: DiplomaticWar,
  months: number,
  rng: () => number,
  ctx?: WarTickContext
): { atkLoss: number; defLoss: number; atkPersonnelLoss: number; defPersonnelLoss: number; momentum: number } {
  const atkStrength = computeSideStrength(war.attackers, false, ctx);
  const defStrength = computeSideStrength(war.defenders, true, ctx);
  const totalStr = Math.max(1, atkStrength + defStrength);
  const atkEdge = (atkStrength - defStrength) / totalStr;
  const momentum = clampMomentum(atkEdge * 22 + (rng() - 0.5) * 8);

  const defTargetProv = findSideTargetProvince(war.defenders, war.targetProvinceId, ctx);
  const atkTargetProv = findSideTargetProvince(war.attackers, undefined, ctx);
  const defCenter = defTargetProv ? getProvinceCenter(defTargetProv) : null;
  const atkCenter = atkTargetProv ? getProvinceCenter(atkTargetProv) : null;

  const popScale = options.map?.units?.population?.scale || 1000;
  const crewMap = ctx?.unitCrewMap ?? buildUnitCrewMap();
  const navalClash = hasActiveNavalForces(war.attackers) && hasActiveNavalForces(war.defenders);
  const baseLossRate = Math.min(0.12, 0.025 * Math.max(1, months / 3));

  const atkAcc = advanceSideForces(
    war.attackers,
    defCenter,
    momentum >= 0 ? 0.35 : 0.15,
    baseLossRate * (momentum < 0 ? 1.35 : 0.85),
    navalClash,
    popScale,
    crewMap,
    ctx
  );
  const defAcc = advanceSideForces(
    war.defenders,
    atkCenter,
    momentum <= 0 ? 0.35 : 0.15,
    baseLossRate * (momentum > 0 ? 1.35 : 0.85),
    navalClash,
    popScale,
    crewMap,
    ctx
  );

  const prevAtkPersonnel = war.attackerPersonnelCasualties ?? war.attackerCasualties ?? 0;
  const prevDefPersonnel = war.defenderPersonnelCasualties ?? war.defenderCasualties ?? 0;

  war.battles += 1;
  war.attackerCasualties = Math.round((war.attackerCasualties || 0) + atkAcc.units);
  war.defenderCasualties = Math.round((war.defenderCasualties || 0) + defAcc.units);
  war.attackerPersonnelCasualties = Math.round(prevAtkPersonnel + atkAcc.personnel);
  war.defenderPersonnelCasualties = Math.round(prevDefPersonnel + defAcc.personnel);

  war.attackerUnitCasualties ??= {};
  war.defenderUnitCasualties ??= {};
  mergeUnitCounts(war.attackerUnitCasualties, atkAcc.byUnit);
  mergeUnitCounts(war.defenderUnitCasualties, defAcc.byUnit);

  return {
    atkLoss: atkAcc.units,
    defLoss: defAcc.units,
    atkPersonnelLoss: atkAcc.personnel,
    defPersonnelLoss: defAcc.personnel,
    momentum
  };
}

function clampMomentum(val: number): number {
  return minmax(val, -25, 25);
}

export function advanceFrontOccupation(
  war: DiplomaticWar,
  momentum: number,
  months: number,
  rng: () => number,
  ctx?: WarTickContext
): { newlyOccupied: { provinceId: number; occupierId: number }[] } {
  const stepDelta = rn(momentum * Math.max(0.5, months / 3), 1);
  war.warscore = minmax(rn(war.warscore + stepDelta, 1), -100, 100);

  const newlyOccupied: { provinceId: number; occupierId: number }[] = [];
  if (Math.abs(momentum) < 2 && rng() > 0.35) return { newlyOccupied };

  const attackersWinning = momentum >= 0;
  const attackerSet = new Set(war.attackers);
  const defenderSet = new Set(war.defenders);
  const winnerSet = attackersWinning ? attackerSet : defenderSet;
  const loserSides = attackersWinning ? war.defenders : war.attackers;
  const loserSet = attackersWinning ? defenderSet : attackerSet;
  const winnerLeader = attackersWinning ? war.attackerLeaderId : war.defenderLeaderId;

  // First liberate any home province held by the opposing side
  for (const [provStr, holderId] of Object.entries(war.occupiedProvinces)) {
    const provId = Number(provStr);
    const prov = pack.provinces?.[provId];
    if (!prov || prov.removed) continue;
    if (winnerSet.has(prov.state) && holderId !== prov.state) {
      delete war.occupiedProvinces[provId];
      return { newlyOccupied };
    }
  }

  // Otherwise occupy an eligible non-capital province (capital only when warscore >= 60 or no other left)
  const allowCap = Math.abs(war.warscore) >= 60;
  if (war.targetProvinceId && !war.occupiedProvinces[war.targetProvinceId]) {
    const targetProv = pack.provinces?.[war.targetProvinceId];
    if (targetProv?.i && !targetProv.removed && loserSet.has(targetProv.state)) {
      const isCap = targetProv.i === getCapitalProvinceId(targetProv.state, ctx);
      if (!isCap || allowCap) {
        const owner = pack.states?.[targetProv.state];
        const defMod =
          Autonomy.getProvinceModifiers(targetProv, owner).defenseMod +
          Regions.getProvinceModifiers(targetProv, owner).defenseMod;
        if (defMod > 1 && rng() < (defMod - 1) * 0.55) return { newlyOccupied };
        war.occupiedProvinces[targetProv.i] = winnerLeader;
        war.warscore = minmax(rn(war.warscore + (attackersWinning ? 8 : -8), 1), -100, 100);
        newlyOccupied.push({ provinceId: targetProv.i, occupierId: winnerLeader });
        return { newlyOccupied };
      }
    }
  }

  const candidates: Province[] = [];
  if (ctx) {
    for (const sid of loserSides) {
      const capId = getCapitalProvinceId(sid, ctx);
      for (const p of ctx.provincesByState.get(sid) ?? []) {
        if (p.removed || war.occupiedProvinces[p.i]) continue;
        if (p.i !== capId || allowCap) candidates.push(p);
      }
    }
  } else {
    for (const p of pack.provinces ?? []) {
      if (!p?.i || p.removed || !loserSet.has(p.state) || war.occupiedProvinces[p.i]) continue;
      if (p.i !== getCapitalProvinceId(p.state) || allowCap) candidates.push(p);
    }
  }

  if (candidates.length) {
    const picked = candidates[Math.floor(rng() * candidates.length)];
    const owner = pack.states?.[picked.state];
    const defMod =
      Autonomy.getProvinceModifiers(picked, owner).defenseMod + Regions.getProvinceModifiers(picked, owner).defenseMod;
    if (defMod > 1 && rng() < (defMod - 1) * 0.55) return { newlyOccupied };
    war.occupiedProvinces[picked.i] = winnerLeader;
    war.warscore = minmax(rn(war.warscore + (attackersWinning ? 8 : -8), 1), -100, 100);
    newlyOccupied.push({ provinceId: picked.i, occupierId: winnerLeader });
  }

  return { newlyOccupied };
}

export function restoreRegimentsToBase(stateIds: number[], remainingWars: DiplomaticWar[]): void {
  const stillAtWar = new Set<number>();
  for (const w of remainingWars) {
    for (const id of w.attackers) stillAtWar.add(id);
    for (const id of w.defenders) stillAtWar.add(id);
  }
  for (const stateId of stateIds) {
    if (stillAtWar.has(stateId)) continue;
    const state = pack.states?.[stateId];
    if (!isLivingState(state)) continue;
    for (const reg of state.military ?? []) {
      if (reg.bx !== undefined) reg.x = reg.bx;
      if (reg.by !== undefined) reg.y = reg.by;
    }
  }
}

export function transferProvinceOwnership(provinceId: number, fromStateId: number, toStateId: number): boolean {
  const prov = pack.provinces?.[provinceId];
  const fromState = pack.states?.[fromStateId];
  const toState = pack.states?.[toStateId];
  if (!prov || prov.removed || !isLivingState(fromState) || !isLivingState(toState) || fromStateId === toStateId) {
    return false;
  }
  if (prov.state !== fromStateId) return false;
  if (getCapitalProvinceId(fromStateId) === provinceId) return false;

  const cells = pack.cells;
  if (cells?.province && cells?.state) {
    for (let i = 0; i < cells.i.length; i++) {
      if (cells.province[i] === provinceId && cells.state[i] === fromStateId) {
        cells.state[i] = toStateId;
      }
    }
  }

  prov.state = toStateId;
  fromState.provinces = (fromState.provinces ?? []).filter(id => id !== provinceId);
  toState.provinces = Array.from(new Set([...(toState.provinces ?? []), provinceId]));

  for (const burg of pack.burgs ?? []) {
    if (!burg?.i || burg.removed) continue;
    if (cells?.province?.[burg.cell] === provinceId && burg.state === fromStateId) {
      burg.state = toStateId;
    }
  }

  if (typeof Pack?.markChanged === "function") Pack.markChanged();
  return true;
}

export type WarCasualtyTotals = {
  attackerUnits: number;
  attackerPersonnel: number;
  defenderUnits: number;
  defenderPersonnel: number;
  totalUnits: number;
  totalPersonnel: number;
  attackerByUnit: Record<string, number>;
  defenderByUnit: Record<string, number>;
  totalByUnit: Record<string, number>;
};

export function getWarCasualtyTotals(
  war: Pick<
    DiplomaticWar | WarHistoryEntry,
    | "attackerCasualties"
    | "defenderCasualties"
    | "attackerPersonnelCasualties"
    | "defenderPersonnelCasualties"
    | "attackerUnitCasualties"
    | "defenderUnitCasualties"
  >
): WarCasualtyTotals {
  const attackerUnits = Math.round(war.attackerCasualties || 0);
  const defenderUnits = Math.round(war.defenderCasualties || 0);
  const attackerPersonnel = Math.round(war.attackerPersonnelCasualties ?? attackerUnits);
  const defenderPersonnel = Math.round(war.defenderPersonnelCasualties ?? defenderUnits);
  const attackerByUnit = war.attackerUnitCasualties ?? {};
  const defenderByUnit = war.defenderUnitCasualties ?? {};
  const totalByUnit: Record<string, number> = {};
  mergeUnitCounts(totalByUnit, attackerByUnit);
  mergeUnitCounts(totalByUnit, defenderByUnit);

  return {
    attackerUnits,
    attackerPersonnel,
    defenderUnits,
    defenderPersonnel,
    totalUnits: attackerUnits + defenderUnits,
    totalPersonnel: attackerPersonnel + defenderPersonnel,
    attackerByUnit,
    defenderByUnit,
    totalByUnit
  };
}

export function formatWarCasualties(units: number, personnel: number): string {
  return `${si(units)} ${t("units")} / ${si(personnel)} ${t("personnel")}`;
}

export function formatUnitCasualtiesBreakdown(byUnit?: Record<string, number>): string {
  if (!byUnit) return "";
  return Object.entries(byUnit)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name}: ${si(count)}`)
    .join(", ");
}
