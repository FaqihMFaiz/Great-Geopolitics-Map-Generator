import { describe, expect, it } from "vitest";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Pack } from "@/model/graph/pack-generator";
import { noFinance, type State } from "@/model/political/states-generator";
import type { Good } from "@/types/economy";
import { advanceMilitaryRecruitment, computeStateTargetForce, getStateArmamentShares } from "./military-recruitment";

function setupMilitaryWorld(opts?: {
  hasDealData?: boolean;
  armsStock?: number;
  artilleryStock?: number;
  boatsStock?: number;
  ruralPop?: number;
  urbanPop?: number;
  reserve?: number;
  fiscalCrisis?: boolean;
  atWar?: boolean;
  militaryLaw?: string;
  initialRegiments?: any[];
}) {
  (globalThis as { seed?: string }).seed = "recruit-test-seed";

  const arms: Good = {
    i: 1,
    name: "Arms",
    value: 14,
    carriage: 0.4,
    tags: ["military"],
    unit: "set",
    icon: "x",
    color: "#888",
    demandCoverage: { military: 2 }
  };
  const artilleryGood: Good = {
    i: 2,
    name: "Artillery",
    value: 25,
    carriage: 1,
    tags: ["military"],
    unit: "cannon",
    icon: "x",
    color: "#555",
    demandCoverage: { military: 1.5 }
  };
  const boats: Good = {
    i: 3,
    name: "Boats",
    value: 20,
    carriage: 1,
    tags: ["military"],
    unit: "boat",
    icon: "x",
    color: "#468",
    demandCoverage: { military: 1 }
  };

  options.map.goods = [arms, artilleryGood, boats];
  options.map.lore = {
    name: "Test",
    calendar: { year: 1200, era: "After Founding", eraShort: "AF" }
  } as any;
  options.map.units = {
    ...options.map.units,
    population: { scale: 1000, urbanization: { rate: 0.5, density: 1 } }
  };
  options.map.military = {
    units: [
      { icon: "L", name: "levies", rural: 0, urban: 0, crew: 1, power: 0.5, type: "levies", separate: 0 },
      {
        icon: "I",
        name: "infantry",
        rural: 0.4,
        urban: 0.3,
        crew: 1,
        power: 1,
        type: "melee",
        separate: 0,
        goods: [1]
      },
      {
        icon: "A",
        name: "artillery",
        rural: 0.05,
        urban: 0.1,
        crew: 8,
        power: 12,
        type: "machinery",
        separate: 0,
        goods: [2]
      },
      { icon: "F", name: "fleet", rural: 0, urban: 0.05, crew: 50, power: 40, type: "naval", separate: 1, goods: [3] }
    ]
  } as any;
  Goods.sync();

  const rural = opts?.ruralPop ?? 500;
  const urban = opts?.urbanPop ?? 200;
  const state: State = {
    i: 1,
    name: "Valen",
    fullName: "Republic of Valen",
    form: "Republic",
    type: "Generic",
    capital: 1,
    culture: 1,
    rural,
    urban,
    alert: 1,
    diplomacy: opts?.atWar ? ["x", "x", "Enemy"] : ["x", "x", "Neutral"],
    military: opts?.initialRegiments ?? [],
    economy: {
      ...noFinance(),
      treasuryReserve: opts?.reserve ?? 800,
      fiscalCrisis: opts?.fiscalCrisis ?? false,
      spent: { court: 10, administration: 10, infrastructure: 10, military: 30 }
    },
    politics: opts?.militaryLaw ? ({ laws: { military_service: opts.militaryLaw } } as any) : undefined
  } as State;

  const armsQty = opts?.armsStock ?? 0;
  const artQty = opts?.artilleryStock ?? 0;
  const boatQty = opts?.boatsStock ?? 0;

  globalThis.grid = {
    spacing: 10,
    cells: { temp: [18, 18], prec: [12, 12] }
  } as any;

  globalThis.pack = {
    biomes: [
      { i: 0, name: "Ocean", habitability: 0 },
      { i: 1, name: "Grassland", habitability: 90 }
    ],
    features: [
      { i: 0, type: "ocean", cells: 1 },
      { i: 1, type: "land", cells: 1 }
    ],
    zones: [],
    cells: {
      i: new Uint32Array([0, 1]),
      c: [[1], [0]],
      p: [
        [100, 100],
        [120, 100]
      ],
      h: new Uint8Array([30, 5]),
      biome: new Uint8Array([1, 0]),
      good: new Uint16Array([0, 0]),
      f: new Uint16Array([1, 0]),
      haven: new Uint16Array([1, 0]),
      state: new Uint16Array([1, 0]),
      province: new Uint16Array([1, 0]),
      burg: new Uint16Array([1, 0]),
      market: new Uint16Array([1, 0]),
      pop: new Float32Array([rural, 0]),
      development: new Float32Array([50, 0]),
      t: new Uint8Array([0, 0]),
      r: new Uint16Array([0, 0]),
      culture: new Uint16Array([1, 0]),
      religion: new Uint16Array([1, 0])
    },
    cultures: [{ i: 0 }, { i: 1, name: "Valen", type: "Generic" }],
    religions: [{ i: 0 }, { i: 1, name: "Civic" }],
    provinces: [{ i: 0 }, { i: 1, state: 1, name: "Valen Core", fullName: "Valen Core" }],
    burgs: [
      { i: 0 },
      { i: 1, name: "Port Valen", cell: 0, state: 1, capital: 1, port: 1, population: urban, x: 100, y: 100 }
    ],
    markets: [
      {
        i: 1,
        name: "Port Valen",
        centerBurgId: 1,
        goods: {
          1: { stock: armsQty, price: 14 },
          2: { stock: artQty, price: 25 },
          3: { stock: boatQty, price: 20 }
        }
      }
    ],
    deals: opts?.hasDealData
      ? [
          ...(armsQty > 0 ? [[1, 1, 1, 1, armsQty, 14, 0, 0, 0]] : []),
          ...(artQty > 0 ? [[1, 1, 2, 1, artQty, 25, 0, 0, 0]] : []),
          ...(boatQty > 0 ? [[1, 1, 3, 1, boatQty, 20, 0, 0, 0]] : [])
        ]
      : [],
    states: [{ i: 0, name: "Neutrals", economy: noFinance() }, state]
  } as any;
  Pack.markChanged();
  Markets.sync();

  return state;
}

describe("advanceMilitaryRecruitment (Simulation Army Mobilization)", () => {
  it("recruits equipped regulars, artillery, and naval fleets when armaments are stocked", () => {
    const state = setupMilitaryWorld({
      hasDealData: true,
      armsStock: 100,
      artilleryStock: 50,
      boatsStock: 40,
      initialRegiments: []
    });

    const target = computeStateTargetForce(state);
    expect(target.totalTarget).toBeGreaterThan(2);

    const shares = getStateArmamentShares(1, target.byUnit);
    expect(shares.infantry).toBe(1);
    expect(shares.artillery).toBe(1);
    expect(shares.fleet).toBe(1);

    const res = advanceMilitaryRecruitment(6, 1, () => 0.5);
    expect(res.recruitedStates).toBe(1);
    expect(res.recruitedTroops).toBeGreaterThan(0);
    expect(res.raisedRegiments).toBeGreaterThanOrEqual(2); // land regiment + fleet

    const land = state.military!.find(r => !r.n)!;
    const fleet = state.military!.find(r => Boolean(r.n))!;
    expect(land.u.infantry).toBeGreaterThan(0);
    expect(land.u.artillery).toBeGreaterThan(0);
    expect(fleet.u.fleet).toBeGreaterThan(0);
  });

  it("falls back to peasant levies and blocks artillery/fleets when war armaments are missing", () => {
    const state = setupMilitaryWorld({
      hasDealData: false,
      armsStock: 0,
      artilleryStock: 0,
      boatsStock: 0,
      initialRegiments: []
    });
    // Populate one zero-demand food deal so pack.deals marks economy as active with zero war arms
    pack.markets[0].goods = { 99: { stock: 10, price: 2 } };

    const target = computeStateTargetForce(state);
    const shares = getStateArmamentShares(1, target.byUnit);
    expect(shares.infantry).toBe(0);
    expect(shares.artillery).toBe(0);
    expect(shares.fleet).toBe(0);

    const res = advanceMilitaryRecruitment(6, 1, () => 0.5);
    expect(res.recruitedStates).toBe(1);

    const land = state.military!.find(r => !r.n)!;
    expect(land.u.levies).toBeGreaterThan(0);
    expect(land.u.infantry || 0).toBe(0);
    expect(land.u.artillery || 0).toBe(0);
    expect(state.military!.some(r => Boolean(r.n))).toBe(false);
  });

  it("caps target force by population and boosts mobilization under mass_conscription + war", () => {
    const peacefulSmall = setupMilitaryWorld({
      ruralPop: 40,
      urbanPop: 10,
      atWar: false,
      militaryLaw: "feudal_levies"
    });
    const smallTarget = computeStateTargetForce(peacefulSmall);
    expect(smallTarget.totalTarget).toBeLessThanOrEqual(smallTarget.popCap);

    const warConscript = setupMilitaryWorld({
      ruralPop: 400,
      urbanPop: 100,
      atWar: true,
      militaryLaw: "mass_conscription"
    });
    const conscriptTarget = computeStateTargetForce(warConscript);
    expect(conscriptTarget.totalTarget).toBeGreaterThan(smallTarget.totalTarget * 5);
    expect(conscriptTarget.totalTarget).toBeLessThanOrEqual(conscriptTarget.popCap);
  });

  it("respects fiscalCrisis in peacetime and allows emergency levies in wartime", () => {
    const crisisPeace = setupMilitaryWorld({
      fiscalCrisis: true,
      atWar: false,
      armsStock: 100,
      initialRegiments: []
    });
    const resPeace = advanceMilitaryRecruitment(6, 1, () => 0.5);
    expect(resPeace.recruitedStates).toBe(0);
    expect(crisisPeace.military).toHaveLength(0);

    const crisisWar = setupMilitaryWorld({
      fiscalCrisis: true,
      atWar: true,
      armsStock: 100,
      initialRegiments: []
    });
    const resWar = advanceMilitaryRecruitment(6, 1, () => 0.5);
    expect(resWar.recruitedStates).toBe(1);
    expect(crisisWar.military![0].u.levies).toBeGreaterThan(0);
  });
});
