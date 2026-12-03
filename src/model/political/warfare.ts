import { Pack } from "@/model/graph/pack-generator";
import type { DiplomaticWar } from "@/types/diplomacy";
import { minmax, rn } from "@/utils/number-utils";
import type { Regiment } from "./military-generator";
import type { Province } from "./provinces-generator";
import type { State } from "./states-generator";

const isLivingState = (s?: State): s is State => Boolean(s?.i && !s.removed);

function getCapitalProvinceId(stateId: number): number {
  const capBurgId = pack.states?.[stateId]?.capital;
  const capCell = capBurgId ? pack.burgs?.[capBurgId]?.cell : undefined;
  return capCell !== undefined ? (pack.cells?.province?.[capCell] ?? 0) : 0;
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

function scaleRegimentSize(reg: Regiment, lossShare: number): number {
  const before = Math.max(0, reg.a || 0);
  if (before <= 0.05) return 0;
  const after = Math.max(0.05, rn(before * (1 - lossShare), 2));
  const lost = rn(before - after, 2);
  if (lost <= 0) return 0;
  const ratio = after / before;
  reg.a = after;
  if (reg.u) {
    for (const unitName of Object.keys(reg.u)) {
      reg.u[unitName] = rn((reg.u[unitName] || 0) * ratio, 2);
    }
  }
  return lost;
}

export function computeSideStrength(stateIds: number[], isDefender: boolean): number {
  let total = 0;
  for (const stateId of stateIds) {
    const s = pack.states?.[stateId];
    if (!isLivingState(s)) continue;
    let troops = 0;
    for (const reg of s.military ?? []) troops += reg.a || 0;
    const baseTroops = Math.max(1, troops || Math.round(((s.rural ?? 0) + (s.urban ?? 0)) * 0.02));
    const exh = s.diplomacyMeta?.warExhaustion ?? 0;
    const fiscalMult = s.economy?.fiscalCrisis ? 0.75 : 1;
    const exhMult = Math.max(0.45, 1 - exh / 220);
    const marchBonus = isDefender && s.diplomacyMeta?.subjectTier === "march" ? 1.25 : 1;
    total += baseTroops * fiscalMult * exhMult * marchBonus;
  }
  return Math.max(1, rn(total, 2));
}

export function advanceRegimentsAndClashes(
  war: DiplomaticWar,
  months: number,
  rng: () => number
): { atkLoss: number; defLoss: number; momentum: number } {
  const atkStrength = computeSideStrength(war.attackers, false);
  const defStrength = computeSideStrength(war.defenders, true);
  const totalStr = Math.max(1, atkStrength + defStrength);
  const atkEdge = (atkStrength - defStrength) / totalStr;
  const momentum = clampMomentum(atkEdge * 22 + (rng() - 0.5) * 8);

  const defTargetProv = (pack.provinces ?? []).find(
    p =>
      p?.i &&
      !p.removed &&
      war.defenders.includes(p.state) &&
      (war.targetProvinceId === p.i || p.i !== getCapitalProvinceId(p.state))
  );
  const atkTargetProv = (pack.provinces ?? []).find(
    p => p?.i && !p.removed && war.attackers.includes(p.state) && p.i !== getCapitalProvinceId(p.state)
  );
  const defCenter = defTargetProv ? getProvinceCenter(defTargetProv) : null;
  const atkCenter = atkTargetProv ? getProvinceCenter(atkTargetProv) : null;

  let atkLoss = 0;
  let defLoss = 0;
  const baseLossRate = Math.min(0.12, 0.025 * Math.max(1, months / 3));

  for (const atkId of war.attackers) {
    const state = pack.states?.[atkId];
    if (!isLivingState(state)) continue;
    for (const reg of state.military ?? []) {
      if (reg.n || !reg.a) continue;
      if (defCenter) {
        reg.bx ??= reg.x;
        reg.by ??= reg.y;
        const step = momentum >= 0 ? 0.35 : 0.15;
        reg.x = rn(reg.x + (defCenter.x - reg.x) * step, 1);
        reg.y = rn(reg.y + (defCenter.y - reg.y) * step, 1);
      }
      const lossShare = baseLossRate * (momentum < 0 ? 1.35 : 0.85);
      atkLoss = rn(atkLoss + scaleRegimentSize(reg, lossShare), 2);
    }
  }

  for (const defId of war.defenders) {
    const state = pack.states?.[defId];
    if (!isLivingState(state)) continue;
    for (const reg of state.military ?? []) {
      if (reg.n || !reg.a) continue;
      if (atkCenter) {
        reg.bx ??= reg.x;
        reg.by ??= reg.y;
        const step = momentum <= 0 ? 0.35 : 0.15;
        reg.x = rn(reg.x + (atkCenter.x - reg.x) * step, 1);
        reg.y = rn(reg.y + (atkCenter.y - reg.y) * step, 1);
      }
      const lossShare = baseLossRate * (momentum > 0 ? 1.35 : 0.85);
      defLoss = rn(defLoss + scaleRegimentSize(reg, lossShare), 2);
    }
  }

  war.battles += 1;
  war.attackerCasualties = rn(war.attackerCasualties + atkLoss, 1);
  war.defenderCasualties = rn(war.defenderCasualties + defLoss, 1);
  return { atkLoss, defLoss, momentum };
}

function clampMomentum(val: number): number {
  return minmax(val, -25, 25);
}

export function advanceFrontOccupation(
  war: DiplomaticWar,
  momentum: number,
  months: number,
  rng: () => number
): { newlyOccupied: { provinceId: number; occupierId: number }[] } {
  const stepDelta = rn(momentum * Math.max(0.5, months / 3), 1);
  war.warscore = minmax(rn(war.warscore + stepDelta, 1), -100, 100);

  const newlyOccupied: { provinceId: number; occupierId: number }[] = [];
  if (Math.abs(momentum) < 2 && rng() > 0.35) return { newlyOccupied };

  const attackersWinning = momentum >= 0;
  const losingSides = attackersWinning ? war.defenders : war.attackers;
  const winnerLeader = attackersWinning ? war.attackerLeaderId : war.defenderLeaderId;

  // First liberate any home province held by the opposing side
  for (const [provStr, holderId] of Object.entries(war.occupiedProvinces)) {
    const provId = Number(provStr);
    const prov = pack.provinces?.[provId];
    if (!prov || prov.removed) continue;
    const isWinnersOwn = attackersWinning ? war.attackers.includes(prov.state) : war.defenders.includes(prov.state);
    if (isWinnersOwn && holderId !== prov.state) {
      delete war.occupiedProvinces[provId];
      return { newlyOccupied };
    }
  }

  // Otherwise occupy an eligible non-capital province (capital only when warscore >= 60 or no other left)
  const candidates = (pack.provinces ?? []).filter(p => {
    if (!p?.i || p.removed || !losingSides.includes(p.state)) return false;
    if (war.occupiedProvinces[p.i]) return false;
    const isCap = p.i === getCapitalProvinceId(p.state);
    return !isCap || Math.abs(war.warscore) >= 60;
  });

  if (candidates.length) {
    const prioritized =
      war.targetProvinceId && candidates.some(c => c.i === war.targetProvinceId)
        ? candidates.find(c => c.i === war.targetProvinceId)!
        : candidates[Math.floor(rng() * candidates.length)];
    war.occupiedProvinces[prioritized.i] = winnerLeader;
    war.warscore = minmax(rn(war.warscore + (attackersWinning ? 8 : -8), 1), -100, 100);
    newlyOccupied.push({ provinceId: prioritized.i, occupierId: winnerLeader });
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
