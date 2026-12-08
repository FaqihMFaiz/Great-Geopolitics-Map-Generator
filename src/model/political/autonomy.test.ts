import { describe, expect, it } from "vitest";
import { MAX_PROVINCE_CHARTERS } from "@/data/autonomy";
import { Accounts } from "@/model/economy/accounts";
import { Prosperity } from "@/model/economy/prosperity";
import type { DiplomaticWar } from "@/types/diplomacy";
import { Autonomy } from "./autonomy";
import { getPoliticalTaxEfficiency } from "./political-modifiers";
import { Politics } from "./politics";
import { noFinance, type State } from "./states-generator";
import { advanceFrontOccupation } from "./warfare";

function setupAutonomyWorld() {
  (globalThis as { seed?: string }).seed = "autonomy-test-seed";
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.2 } } },
      military: { units: [{ name: "Infantry", power: 1 }] }
    }
  } as any;

  const provinces = [
    { i: 0 },
    { i: 1, state: 1, name: "Royal Capital", burg: 1, center: 0, rural: 70, urban: 30 },
    { i: 2, state: 1, name: "Border March", burg: 2, center: 1, rural: 50, urban: 10 },
    { i: 3, state: 1, name: "Old Free Port", burg: 3, center: 2, rural: 35, urban: 40 },
    { i: 4, state: 2, name: "Rival Capital", burg: 4, center: 3, rural: 60, urban: 20 }
  ] as any[];

  const burgs = [
    { i: 0 },
    { i: 1, name: "Crownburg", cell: 0, x: 100, y: 100, state: 1, population: 30, capital: 1 },
    { i: 2, name: "Marchkeep", cell: 1, x: 400, y: 100, state: 1, population: 10 },
    { i: 3, name: "Port Haven", cell: 2, x: 700, y: 100, state: 1, population: 40 },
    { i: 4, name: "Rivalburg", cell: 3, x: 900, y: 100, state: 2, population: 20, capital: 1 }
  ] as any[];

  const cells = {
    i: new Uint32Array([0, 1, 2, 3]),
    c: [[1], [0, 2], [1, 3], [2]],
    state: new Uint16Array([1, 1, 1, 2]),
    province: new Uint16Array([1, 2, 3, 4]),
    pop: new Float32Array([70, 50, 45, 60]),
    development: new Float32Array([75, 45, 65, 60]),
    culture: new Uint16Array([1, 2, 2, 3]),
    religion: new Uint16Array([1, 2, 1, 3]),
    burg: new Uint16Array([1, 2, 3, 4]),
    f: new Uint16Array([1, 1, 1, 1]),
    h: new Uint8Array([30, 30, 30, 30]),
    area: new Uint16Array([100, 100, 100, 100]),
    p: [
      [100, 100],
      [400, 100],
      [700, 100],
      [900, 100]
    ]
  } as any;

  const states: State[] = [
    { i: 0, name: "Neutrals", economy: noFinance() } as State,
    {
      i: 1,
      name: "Aurelia",
      form: "Monarchy",
      formName: "Kingdom",
      capital: 1,
      culture: 1,
      rural: 155,
      urban: 80,
      provinces: [1, 2, 3],
      diplomacy: ["x", "x", "Neutral"],
      economy: noFinance()
    } as State,
    {
      i: 2,
      name: "Valken",
      form: "Republic",
      formName: "Republic",
      capital: 4,
      culture: 3,
      rural: 60,
      urban: 20,
      provinces: [4],
      diplomacy: ["x", "Neutral", "x"],
      economy: noFinance()
    } as State
  ];

  globalThis.pack = {
    deals: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ],
    provinces,
    burgs,
    cells,
    states,
    cultures: [{ i: 0 }, { i: 1, name: "Aurelian" }, { i: 2, name: "Marcher" }, { i: 3, name: "Valk" }],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old Faith" }, { i: 3, name: "Star" }]
  } as any;

  Accounts.ofState = ((id: number) => ({
    people: id === 1 ? 235 : 80,
    urbanPeople: id === 1 ? 80 : 20,
    rural: 155,
    manufacturing: 120,
    trade: 60,
    product: 335,
    wealth: 5.5,
    prosperity: 0.65,
    living: { urban: null, rural: null }
  })) as any;
  Prosperity.getBurg = (() => ({ needs: 1, comfort: 2.2, variety: 4, infrastructure: 0.7, prosperity: 0.65 })) as any;

  Politics.backfillDefaults();
  // Simulate a legacy save with autonomousProvinces = [3] before v0.5.1 backfill
  states[1].politics!.autonomousProvinces = [3];
  states[1].politics!.provinceSeparatism = { 2: 28, 3: 35 };
  delete provinces[3].status;
  delete provinces[3].autonomy;
  Autonomy.backfillState(states[1]);
}

describe("Autonomy (v0.5.1 Multi-Tier Provincial Autonomy & Special Charters)", () => {
  it("backfills capital to Crown Core 0% and legacy autonomousProvinces to autonomous_territory", () => {
    setupAutonomyWorld();
    const prov1 = pack.provinces[1];
    const prov2 = pack.provinces[2];
    const prov3 = pack.provinces[3];

    expect(Autonomy.getEffectiveStatus(prov1, pack.states[1])).toBe("crown_core");
    expect(Autonomy.getEffectiveAutonomy(prov1, pack.states[1])).toBe(0);
    expect(Autonomy.getEffectiveStatus(prov2, pack.states[1])).toBe("integrated");
    expect(Autonomy.getEffectiveStatus(prov3, pack.states[1])).toBe("autonomous_territory");
    expect(Autonomy.getEffectiveAutonomy(prov3, pack.states[1])).toBeGreaterThanOrEqual(45);
  });

  it("sets province statuses, blocks capital status change, and inflicts turmoil when centralizing", () => {
    setupAutonomyWorld();
    const state = pack.states[1];

    const capRes = Autonomy.setProvinceStatus(1, 1, "free_city", "reform");
    expect(capRes.ok).toBe(false);

    const marchRes = Autonomy.setProvinceStatus(1, 2, "frontier_march", "reform");
    expect(marchRes.ok).toBe(true);
    expect(pack.provinces[2].status).toBe("frontier_march");

    const sepBefore = state.politics!.provinceSeparatism?.[3] ?? 0;
    const revokeRes = Autonomy.setProvinceStatus(1, 3, "integrated", "reform");
    expect(revokeRes.ok).toBe(true);
    expect(pack.provinces[3].status).toBe("integrated");
    expect(state.politics!.autonomousProvinces).not.toContain(3);
    expect(state.politics!.provinceSeparatism?.[3] ?? 0).toBeGreaterThan(sepBefore);
    expect(state.politics!.reformPenalty).toBeGreaterThan(0);
  });

  it("enforces MAX_PROVINCE_CHARTERS cap and toggles charters cleanly", () => {
    setupAutonomyWorld();
    const r1 = Autonomy.toggleProvinceCharter(1, 3, "free_port");
    const r2 = Autonomy.toggleProvinceCharter(1, 3, "development_grant");
    const r3 = Autonomy.toggleProvinceCharter(1, 3, "local_diet");

    expect(r1).toEqual({ ok: true, active: true });
    expect(r2).toEqual({ ok: true, active: true });
    expect(r3.ok).toBe(false);
    expect(pack.provinces[3].charters).toHaveLength(MAX_PROVINCE_CHARTERS);

    const removeRes = Autonomy.toggleProvinceCharter(1, 3, "free_port");
    expect(removeRes).toEqual({ ok: true, active: false });
    expect(pack.provinces[3].charters).toEqual(["development_grant"]);
  });

  it("adjusts autonomy in 20% steps, clamps to bounds, and shifts separatism", () => {
    setupAutonomyWorld();
    Autonomy.setProvinceStatus(1, 2, "integrated", "instant");
    pack.provinces[2].autonomy = 20;
    pack.states[1].politics!.provinceSeparatism![2] = 30;

    const down = Autonomy.adjustAutonomy(1, 2, -20);
    expect(down.ok).toBe(true);
    expect(down.autonomy).toBe(8);
    expect(pack.states[1].politics!.provinceSeparatism![2]).toBe(42);
    expect(pack.states[1].politics!.reformPenalty).toBeGreaterThanOrEqual(2);

    const up = Autonomy.adjustAutonomy(1, 2, 20);
    expect(up.ok).toBe(true);
    expect(up.autonomy).toBe(28);
    expect(pack.states[1].politics!.provinceSeparatism![2]).toBe(27);
  });

  it("drifts autonomy toward target over advanceCycle (accelerated under Martial Law)", () => {
    setupAutonomyWorld();
    pack.provinces[2].status = "integrated";
    pack.provinces[2].autonomy = 35;
    Autonomy.toggleProvinceCharter(1, 2, "martial_law");

    Autonomy.advanceCycle(12);
    expect(pack.provinces[2].autonomy).toBeLessThan(35);
  });

  it("integrates with tax efficiency, politics sprawl/unrest, modifiers, and warfare defense", () => {
    setupAutonomyWorld();
    const baseTaxEff = getPoliticalTaxEfficiency(pack.states[1]);

    Autonomy.setProvinceStatus(1, 2, "autonomous_territory", "instant");
    Autonomy.toggleProvinceCharter(1, 2, "tax_immunity");
    const devolvedTaxEff = getPoliticalTaxEfficiency(pack.states[1]);
    expect(devolvedTaxEff).toBeLessThan(baseTaxEff);

    Autonomy.toggleProvinceCharter(1, 2, "local_diet");
    Politics.clearCache();
    const snap = Politics.analyze(1)!;
    expect(snap).toBeTruthy();
    const prov2Row = snap.provinceUnrest.find(p => p.provinceId === 2)!;
    expect(prov2Row.status).toBe("autonomous_territory");
    expect(prov2Row.charters).toContain("local_diet");
    expect(prov2Row.autonomy).toBeGreaterThanOrEqual(45);

    Autonomy.setProvinceStatus(1, 3, "free_city", "instant");
    Autonomy.toggleProvinceCharter(1, 3, "free_port");
    Autonomy.toggleProvinceCharter(1, 3, "development_grant");
    const freePortMod = Autonomy.getProvinceModifiers(pack.provinces[3], pack.states[1]);
    expect(freePortMod.craftOutputMult).toBeGreaterThan(1.1);
    expect(freePortMod.expandCostMult).toBeLessThan(0.85);
    expect(freePortMod.devRateMult).toBeGreaterThan(1.2);

    // Warfare occupation check: Frontier March + Martial Law grants defense resistance
    Autonomy.setProvinceStatus(1, 2, "frontier_march", "instant");
    Autonomy.toggleProvinceCharter(1, 2, "martial_law");
    const war: DiplomaticWar = {
      id: "war-autonomy-1",
      name: "March War",
      casusBelli: "conquest",
      attackerLeaderId: 2,
      defenderLeaderId: 1,
      attackers: [2],
      defenders: [1],
      startedCycle: 0,
      warscore: 0,
      occupiedProvinces: {},
      attackerCasualties: 0,
      defenderCasualties: 0,
      battles: 0,
      targetProvinceId: 2
    };
    const repelled = advanceFrontOccupation(war, 10, 6, () => 0.05);
    expect(repelled.newlyOccupied).toHaveLength(0);
    const taken = advanceFrontOccupation(war, 10, 6, () => 0.95);
    expect(taken.newlyOccupied).toHaveLength(1);
    expect(taken.newlyOccupied[0].provinceId).toBe(2);
  });
});
