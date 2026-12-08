import { sum } from "d3";
import { Accounts } from "@/model/economy/accounts";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Pack } from "@/model/graph/pack-generator";
import { EQUIPMENT, Military, type Regiment } from "@/model/political/military-generator";
import { levies, type State, States } from "@/model/political/states-generator";
import type { MilitaryUnit } from "@/types/military";
import { minmax, rn } from "@/utils/number-utils";

export const RECRUIT_COST_PER_POINT = 12;

function hasCoastalPort(stateId: number): boolean {
  const haven = pack.cells?.haven;
  if (!haven) return false;
  for (const b of pack.burgs ?? []) {
    if (b?.i && !b.removed && b.state === stateId && b.port && haven[b.cell]) return true;
  }
  return false;
}

export function computeStateTargetForce(state: State): {
  byUnit: Record<string, number>;
  totalTarget: number;
  popCap: number;
} {
  const rural = Math.max(0, state.rural || 0);
  const urban = Math.max(0, state.urban || 0);
  const totalPop = rural + urban;
  const units = options.map?.military?.units ?? [];
  if (totalPop < 1 || !units.length) return { byUnit: {}, totalTarget: 0, popCap: 0 };

  const urbanRate = options.map?.units?.population?.urbanization?.rate ?? 1;
  const alertRaw =
    typeof state.alert === "number"
      ? state.alert
      : typeof States?.defineAlert === "function"
        ? States.defineAlert(state)
        : 1;
  const alert = minmax(alertRaw || 1, 0.2, 5);
  const atWar = Boolean(state.diplomacy?.some(rel => rel === "Enemy"));

  const law = state.politics?.laws?.military_service;
  let lawPoolMult = 0.92;
  let popCapShare = 0.05;
  if (law === "mass_conscription") {
    lawPoolMult = 1.28;
    popCapShare = 0.08;
  } else if (law === "standing_army") {
    lawPoolMult = 1.08;
    popCapShare = 0.055;
  } else if (law === "mercenary_charters") {
    lawPoolMult = 0.95;
    popCapShare = 0.05;
  }

  const warMult = atWar ? 1.25 : 1;
  const popCap = rn(totalPop * popCapShare * warMult, 3);
  const canNaval = hasCoastalPort(state.i);

  const byUnit: Record<string, number> = {};
  let rawSum = 0;

  for (const unit of units) {
    if (unit.type === "levies") continue;
    if (unit.states?.length && !unit.states.includes(state.i)) continue;
    if (unit.cultures?.length && !unit.cultures.includes(state.culture)) continue;
    if (unit.type === "naval" && !canNaval) continue;

    const rPerc = Math.max(0, Number(unit.rural) || 0);
    const uPerc = Math.max(0, Number(unit.urban) || 0);
    if (!rPerc && !uPerc) continue;

    let typeMod = 1;
    if (unit.type === "mounted" && (state.type === "Nomadic" || state.formName?.includes("Horde"))) typeMod = 1.6;
    else if (unit.type === "naval" && (state.type === "Naval" || state.form === "Republic")) typeMod = 1.35;
    else if (unit.type === "ranged" && (state.type === "Hunting" || state.type === "Highland")) typeMod = 1.3;

    const pts = ((rural * rPerc) / 100 + (urban * urbanRate * uPerc) / 100) * alert * lawPoolMult * warMult * typeMod;
    if (pts >= 0.005) {
      const rounded = rn(pts, 3);
      byUnit[unit.name] = rounded;
      rawSum += rounded;
    }
  }

  if (rawSum > popCap && rawSum > 0) {
    const scale = popCap / rawSum;
    let clampedSum = 0;
    for (const [name, val] of Object.entries(byUnit)) {
      const scaled = rn(val * scale, 3);
      if (scaled >= 0.005) {
        byUnit[name] = scaled;
        clampedSum += scaled;
      } else {
        delete byUnit[name];
      }
    }
    return { byUnit, totalTarget: rn(clampedSum, 3), popCap };
  }

  return { byUnit, totalTarget: rn(rawSum, 3), popCap };
}

/** Evaluates armament coverage (0..1 per unit) from consumed goods + domestic market stocks */
export function getStateArmamentShares(stateId: number, demand: Record<string, number>): Record<string, number> {
  const units = options.map?.military?.units ?? [];
  const shares: Record<string, number> = {};
  if (!units.length) return shares;

  const marketStock: Record<number, number> = {};
  let hasMarketStock = false;
  for (const m of pack.markets ?? []) {
    if (!m?.i || !m.goods || Markets.getState(m) !== stateId) continue;
    for (const [gidStr, entry] of Object.entries(m.goods)) {
      if ((entry?.stock || 0) > 0) {
        const gid = +gidStr;
        marketStock[gid] = (marketStock[gid] || 0) + entry.stock;
        hasMarketStock = true;
      }
    }
  }

  const hasEconData = Boolean(pack.deals?.length) || hasMarketStock;
  const consumed = hasEconData ? Accounts.getConsumption(stateId) : [];

  const goodsOf = (unit: MilitaryUnit) => (unit.goods ?? []).flatMap(goodId => Goods.get(goodId) ?? []);
  const needing = (goodId: number) => sum(units, u => (u.goods?.includes(goodId) ? demand[u.name] || 0 : 0));

  for (const unit of units) {
    const troops = demand[unit.name] || 0;
    const goods = goodsOf(unit);
    if (!troops || !goods.length || !hasEconData) {
      shares[unit.name] = 1;
      continue;
    }
    const kits = sum(goods, good => {
      const supply = (consumed[good.i] || 0) + (marketStock[good.i] || 0) * 0.35;
      const stock = supply * EQUIPMENT * (good.demandCoverage?.military || 1);
      const totalNeed = needing(good.i);
      return totalNeed > 0 ? (stock * troops) / totalNeed : 0;
    });
    shares[unit.name] = minmax(rn(kits / troops, 4), 0, 1);
  }

  return shares;
}

function resolveLandSpawnCell(state: State): number | null {
  const capBurg = state.capital ? pack.burgs?.[state.capital] : undefined;
  if (capBurg?.i && !capBurg.removed && pack.cells?.p?.[capBurg.cell]) return capBurg.cell;

  let bestCell: number | null = null;
  let bestPop = -1;
  for (const b of pack.burgs ?? []) {
    if (!b?.i || b.removed || b.state !== state.i || !pack.cells?.p?.[b.cell]) continue;
    if ((b.population || 0) > bestPop) {
      bestPop = b.population || 0;
      bestCell = b.cell;
    }
  }
  if (bestCell !== null) return bestCell;

  if (state.center !== undefined && pack.cells?.p?.[state.center] && (pack.cells.h?.[state.center] ?? 20) >= 20) {
    return state.center;
  }
  return null;
}

function resolveNavalSpawnHaven(state: State): { cell: number; haven: number } | null {
  const havenArr = pack.cells?.haven;
  if (!havenArr || !pack.cells?.p) return null;
  let best: { cell: number; haven: number; pop: number } | null = null;
  for (const b of pack.burgs ?? []) {
    if (!b?.i || b.removed || b.state !== state.i || !b.port) continue;
    const haven = havenArr[b.cell];
    if (!haven || !pack.cells.p[haven]) continue;
    if (!best || b.capital || (b.population || 0) > best.pop) {
      best = { cell: b.cell, haven, pop: b.population || 0 };
      if (b.capital) break;
    }
  }
  return best ? { cell: best.cell, haven: best.haven } : null;
}

function addUnitCountsToRegiment(reg: Regiment, addByUnit: Record<string, number>): void {
  reg.u ??= {};
  for (const [unitName, pts] of Object.entries(addByUnit)) {
    if (pts <= 0) continue;
    reg.u[unitName] = rn((reg.u[unitName] || 0) + pts, 3);
  }
  reg.a = rn(sum(Object.values(reg.u)), 3);
  reg.t = reg.a;
  try {
    reg.icon = Military.getEmblem(reg);
  } catch {
    // headless icon guard
  }
}

/** Recruits troops into depleted or missing regiments using manpower caps and war armaments */
export function advanceMilitaryRecruitment(
  monthsPerStep: number,
  _nextCycle: number,
  _rng: () => number
): { recruitedStates: number; recruitedTroops: number; raisedRegiments: number } {
  const units = options.map?.military?.units;
  if (!units?.length || !pack.cells?.p) {
    return { recruitedStates: 0, recruitedTroops: 0, raisedRegiments: 0 };
  }

  const levyUnit = units.find(u => u.type === "levies");
  const unitByName = new Map(units.map(u => [u.name, u]));
  const popScale = options.map?.units?.population?.scale || 1000;

  let recruitedStates = 0;
  let recruitedTroops = 0;
  let raisedRegiments = 0;

  for (const state of pack.states ?? []) {
    if (!state || !levies(state)) continue;
    const target = computeStateTargetForce(state);
    if (target.totalTarget < 0.05) continue;

    state.military ??= [];
    let currentTotal = 0;
    const currentByUnit: Record<string, number> = {};
    for (const reg of state.military) {
      currentTotal += reg.a || 0;
      for (const [uName, uPts] of Object.entries(reg.u ?? {})) {
        if (uPts > 0) currentByUnit[uName] = (currentByUnit[uName] || 0) + uPts;
      }
    }

    const atWar = Boolean(state.diplomacy?.some(rel => rel === "Enemy"));
    const threshold = atWar ? 0.92 : 0.75;
    if (currentTotal >= target.totalTarget * threshold) continue;

    const emergencyLevyOnly =
      Boolean(state.economy.fiscalCrisis) && atWar && currentTotal < target.totalTarget * 0.35 && Boolean(levyUnit);
    if (state.economy.fiscalCrisis && !emergencyLevyOnly) continue;
    if (!atWar && Military.getUpkeep(state.i) < 0.35 && currentTotal > 0.1) continue;

    const law = state.politics?.laws?.military_service;
    const lawRateMult =
      law === "mass_conscription" ? 1.35 : law === "standing_army" ? 1.1 : law === "feudal_levies" ? 0.85 : 1.0;
    const fillRate = minmax((monthsPerStep / 12) * (atWar ? 0.45 : 0.28) * lawRateMult, 0.04, 0.55);
    const maxAdd = Math.min(
      target.totalTarget - currentTotal,
      target.popCap - currentTotal,
      target.totalTarget * fillRate
    );
    if (maxAdd < 0.02) continue;

    const desiredTotal: Record<string, number> = {};
    const deficits: [string, number][] = [];
    let totalDeficit = 0;
    for (const [uName, tPts] of Object.entries(target.byUnit)) {
      const cur = currentByUnit[uName] || 0;
      desiredTotal[uName] = Math.max(cur, tPts);
      const def = Math.max(0, tPts - cur);
      if (def > 0.005) {
        deficits.push([uName, def]);
        totalDeficit += def;
      }
    }
    if (totalDeficit <= 0) continue;

    const armShares = getStateArmamentShares(state.i, desiredTotal);
    const equipPlanned: Record<string, number> = {};
    let equippedSum = 0;
    let levySum = 0;

    for (const [uName, def] of deficits) {
      const slice = maxAdd * (def / totalDeficit);
      const uDef = unitByName.get(uName);
      const armShare = emergencyLevyOnly ? 0 : (armShares[uName] ?? 1);
      const equipped = slice * armShare;
      if (equipped >= 0.005) {
        equipPlanned[uName] = equipped;
        equippedSum += equipped;
      }
      const unequipped = slice - equipped;
      if (levyUnit && unequipped >= 0.005 && uDef && uDef.type !== "naval" && uDef.type !== "machinery") {
        levySum += unequipped * (atWar ? 0.85 : 0.55);
      }
    }

    // Reserve funding for equipped recruits (levies muster from population without reserve outlay)
    if (equippedSum > 0) {
      const costMult = law === "mercenary_charters" ? 1.3 : law === "mass_conscription" ? 0.8 : 1.0;
      const unitCost = RECRUIT_COST_PER_POINT * costMult;
      const reserve = state.economy.treasuryReserve ?? 0;
      const reserveFloor = atWar ? 0 : 20;
      const reserveBudget = Math.max(0, reserve - reserveFloor);
      const ongoingAllowance = (state.economy.spent?.military || 0) * monthsPerStep * 0.25;
      const totalFunds = reserveBudget + ongoingAllowance;
      const totalCost = equippedSum * unitCost;
      if (totalCost > totalFunds) {
        const affordScale = totalFunds > 0 ? totalFunds / totalCost : 0;
        for (const uName of Object.keys(equipPlanned)) {
          equipPlanned[uName] *= affordScale;
          if (equipPlanned[uName] < 0.005) delete equipPlanned[uName];
        }
        const paidReserve = Math.min(reserveBudget, totalFunds - Math.min(totalFunds, ongoingAllowance));
        if (paidReserve > 0) state.economy.treasuryReserve = rn(Math.max(0, reserve - paidReserve), 2);
      } else {
        const fromReserve = Math.max(0, totalCost - ongoingAllowance);
        if (fromReserve > 0) state.economy.treasuryReserve = rn(Math.max(0, reserve - fromReserve), 2);
      }
    }

    const landAdd: Record<string, number> = {};
    const navalAdd: Record<string, number> = {};
    let landPts = 0;
    let navalPts = 0;

    for (const [uName, pts] of Object.entries(equipPlanned)) {
      const rounded = rn(pts, 3);
      if (rounded < 0.005) continue;
      if (unitByName.get(uName)?.type === "naval") {
        navalAdd[uName] = rounded;
        navalPts += rounded;
      } else {
        landAdd[uName] = rounded;
        landPts += rounded;
      }
    }
    if (levyUnit && levySum >= 0.01) {
      const roundedLevy = rn(Math.min(levySum, Math.max(0, maxAdd - landPts - navalPts)), 3);
      if (roundedLevy >= 0.01) {
        landAdd[levyUnit.name] = (landAdd[levyUnit.name] || 0) + roundedLevy;
        landPts += roundedLevy;
      }
    }

    let addedTotalPts = 0;

    if (landPts >= 0.01) {
      const landRegs = state.military.filter(r => !r.n);
      const smallestLand = landRegs.toSorted((a, b) => (a.a || 0) - (b.a || 0))[0];
      const spawnCell =
        !smallestLand || (smallestLand.a >= 3.5 && landPts >= 0.35) ? resolveLandSpawnCell(state) : null;

      if (spawnCell !== null && (!smallestLand || (smallestLand.a >= 3.5 && landPts >= 0.35))) {
        const [x, y] = pack.cells.p[spawnCell];
        const nextId = state.military.length ? Math.max(...state.military.map(r => r.i)) + 1 : 0;
        const reg: Regiment = {
          i: nextId,
          a: 0,
          t: 0,
          n: 0,
          s: 0,
          type: "",
          cell: spawnCell,
          x,
          y,
          bx: x,
          by: y,
          u: {},
          state: state.i,
          icon: "",
          name: "",
          tags: []
        };
        addUnitCountsToRegiment(reg, landAdd);
        reg.name = Military.getName(reg, state.military);
        state.military.push(reg);
        Military.generateNote(reg, state);
        raisedRegiments++;
        addedTotalPts += landPts;
      } else if (smallestLand) {
        addUnitCountsToRegiment(smallestLand, landAdd);
        addedTotalPts += landPts;
      }
    }

    if (navalPts >= 0.005) {
      const existingFleet = state.military.find(r => Boolean(r.n));
      if (existingFleet) {
        addUnitCountsToRegiment(existingFleet, navalAdd);
        addedTotalPts += navalPts;
      } else {
        const navalSpawn = resolveNavalSpawnHaven(state);
        if (navalSpawn) {
          const [x, y] = pack.cells.p[navalSpawn.haven];
          const nextId = state.military.length ? Math.max(...state.military.map(r => r.i)) + 1 : 0;
          const fleet: Regiment = {
            i: nextId,
            a: 0,
            t: 0,
            n: 1,
            s: 1,
            type: "naval",
            cell: navalSpawn.cell,
            x,
            y,
            bx: x,
            by: y,
            u: {},
            state: state.i,
            icon: "",
            name: "",
            tags: []
          };
          addUnitCountsToRegiment(fleet, navalAdd);
          fleet.name = Military.getName(fleet, state.military);
          state.military.push(fleet);
          Military.generateNote(fleet, state);
          raisedRegiments++;
          addedTotalPts += navalPts;
        }
      }
    }

    if (addedTotalPts > 0) {
      recruitedStates++;
      recruitedTroops += Math.ceil(rn(addedTotalPts * popScale, 3));
    }
  }

  if (recruitedStates > 0) Pack.markChanged();
  return { recruitedStates, recruitedTroops, raisedRegiments };
}
