import { describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Prosperity } from "@/model/economy/prosperity";
import {
  advanceSubjectIntegrations,
  cancelSubjectIntegration,
  devolveMacroRegion,
  startSubjectIntegration
} from "./devolution";
import { Diplomacy } from "./diplomacy";
import { Politics } from "./politics";
import { Provinces } from "./provinces-generator";
import { Regions } from "./regions";
import { noFinance, type State, States } from "./states-generator";

function setupDevolutionWorld() {
  (globalThis as { seed?: string }).seed = "devolution-test-seed";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Khor", getState: () => "Khoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.2, density: 1 } } },
      military: { units: [{ name: "Infantry", power: 1 }] },
      burgs: { groups: [{ name: "town", isDefault: true, active: true }] }
    }
  } as any;

  // 4 provinces: 1 & 2 -> Crown Region; 3 & 4 -> Outer Region (Prov 3 is seat with burg 3)
  const cells = {
    i: new Uint32Array([0, 1, 2, 3]),
    c: [[1], [0, 2], [1, 3], [2]],
    v: [
      [0, 1, 2, 3],
      [1, 4, 5, 2],
      [4, 6, 7, 5],
      [6, 8, 9, 7]
    ],
    state: new Uint16Array([1, 1, 1, 1]),
    province: new Uint16Array([1, 2, 3, 4]),
    pop: new Float32Array([80, 60, 50, 40]),
    development: new Float32Array([65, 55, 50, 45]),
    culture: new Uint16Array([1, 1, 1, 1]),
    religion: new Uint16Array([1, 1, 1, 1]),
    burg: new Uint16Array([1, 2, 3, 4]),
    f: new Uint16Array([1, 1, 1, 1]),
    h: new Uint8Array([30, 30, 30, 30]),
    area: new Uint16Array([100, 100, 100, 100]),
    p: [
      [100, 200],
      [300, 200],
      [600, 200],
      [850, 200]
    ]
  } as any;

  const vertices = {
    p: [
      [0, 150],
      [200, 150],
      [200, 250],
      [0, 250],
      [450, 150],
      [450, 250],
      [750, 150],
      [750, 250],
      [950, 150],
      [950, 250]
    ]
  };

  const provinces = [
    { i: 0 },
    {
      i: 1,
      state: 1,
      name: "Coreland",
      fullName: "Coreland",
      burg: 1,
      center: 0,
      rural: 80,
      urban: 30,
      color: "#4a7ac0"
    },
    {
      i: 2,
      state: 1,
      name: "Heartland",
      fullName: "Heartland",
      burg: 2,
      center: 1,
      rural: 60,
      urban: 20,
      color: "#4c9f8b"
    },
    {
      i: 3,
      state: 1,
      name: "Eastmarch",
      fullName: "Eastmarch",
      burg: 3,
      center: 2,
      rural: 50,
      urban: 15,
      color: "#c98b44"
    },
    {
      i: 4,
      state: 1,
      name: "Coastvale",
      fullName: "Coastvale",
      burg: 4,
      center: 3,
      rural: 40,
      urban: 10,
      color: "#9b66b3"
    }
  ] as any[];

  const burgs = [
    { i: 0 },
    { i: 1, name: "Crowncity", cell: 0, x: 100, y: 200, state: 1, culture: 1, population: 30, capital: 1 },
    { i: 2, name: "Heartburg", cell: 1, x: 300, y: 200, state: 1, culture: 1, population: 20, capital: 0 },
    { i: 3, name: "Marchkeep", cell: 2, x: 600, y: 200, state: 1, culture: 1, population: 15, capital: 0 },
    { i: 4, name: "Valetown", cell: 3, x: 850, y: 200, state: 1, culture: 1, population: 10, capital: 0 }
  ] as any[];

  const states: State[] = [
    { i: 0, name: "Neutrals", diplomacy: [], economy: noFinance() } as unknown as State,
    {
      i: 1,
      name: "Aurelia",
      fullName: "Empire of Aurelia",
      form: "Monarchy",
      formName: "Empire",
      capital: 1,
      culture: 1,
      type: "Generic",
      expansionism: 1,
      center: 0,
      coa: { t1: "argent" },
      rural: 230,
      urban: 75,
      provinces: [1, 2, 3, 4],
      neighbors: [],
      diplomacy: ["x", "x"],
      economy: { ...noFinance(), treasuryReserve: 400 }
    } as State
  ];

  globalThis.pack = {
    deals: [
      [1, 0, 0],
      [0, 1, 0]
    ],
    features: [
      { i: 0, type: "ocean", cells: 0 },
      { i: 1, type: "land", cells: 4 }
    ],
    vertices,
    provinces,
    burgs,
    cells,
    states,
    cultures: [{ i: 0 }, { i: 1, name: "Aurelian", type: "Generic" }],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }]
  } as any;

  Accounts.ofState = ((id: number) => ({
    people: id === 1 ? 305 : 115,
    urbanPeople: id === 1 ? 75 : 25,
    rural: id === 1 ? 230 : 90,
    manufacturing: 100,
    trade: 50,
    product: id === 1 ? 450 : 90,
    wealth: 5,
    prosperity: 0.65,
    living: { urban: null, rural: null }
  })) as any;
  Prosperity.getBurg = (() => ({ needs: 1, comfort: 2.2, variety: 4, infrastructure: 0.7, prosperity: 0.65 })) as any;
  vi.spyOn(States, "getPoles").mockImplementation(() => {});
  vi.spyOn(Provinces, "getPoles").mockImplementation(() => {});

  Politics.backfillDefaults();
  Diplomacy.backfillDefaults();

  // Force clean 2-region layout: [1, 2] Crown and [3, 4] Outer
  states[1].politics!.macroRegions = [
    {
      id: "mr_1",
      name: "Crown Viceroyalty",
      color: "#6d7cc7",
      seatProvinceId: 1,
      provinceIds: [1, 2],
      directive: "balanced",
      isCapitalRegion: true,
      governor: {
        name: "Titus",
        title: "Viceroy",
        estate: "nobility",
        skill: 4,
        loyalty: 80,
        trait: "administrator",
        age: 42,
        tenureMonths: 12
      }
    },
    {
      id: "mr_2",
      name: "Eastern March",
      color: "#c98b44",
      seatProvinceId: 3,
      provinceIds: [3, 4],
      directive: "frontier_defense",
      isCapitalRegion: false,
      governor: {
        name: "Kaelen",
        title: "Viceroy",
        estate: "military",
        skill: 4,
        loyalty: 65,
        trait: "warden",
        age: 38,
        tenureMonths: 6
      }
    }
  ];
  return states[1];
}

describe("Devolution & Subject Integration (v0.5.2)", () => {
  it("devolves a non-capital Macro-Region into a sovereign v0.4 Subject preserving provinces & governor-ruler", () => {
    const overlord = setupDevolutionWorld();

    // Crown Region devolution is rejected
    expect(devolveMacroRegion(1, "mr_1", "vassal").ok).toBe(false);

    const res = devolveMacroRegion(1, "mr_2", "march");
    expect(res.ok).toBe(true);
    const subjId = res.subjectStateId!;
    const subj = pack.states[subjId];

    expect(subj).toBeTruthy();
    expect(subj.removed).toBeFalsy();
    expect(Diplomacy.getOverlordId(subjId)).toBe(1);
    expect(Diplomacy.getSubjectTier(subjId)).toBe("march");
    expect(overlord.diplomacy![subjId]).toBe("Suzerain");
    expect(subj.diplomacy![1]).toBe("Vassal");

    // Governor becomes subject ruler, provinces 3 & 4 remain intact under new subject
    expect(subj.politics?.ruler?.name).toBe("Kaelen");
    expect(subj.provinces).toEqual([3, 4]);
    expect(pack.provinces[3].state).toBe(subjId);
    expect(pack.provinces[4].state).toBe(subjId);
    expect(overlord.provinces).toEqual([1, 2]);
    expect(overlord.politics!.macroRegions).toHaveLength(1);
  });

  it("gates subject integration in Simulation mode and adds +15 Liberty Desire while active", () => {
    setupDevolutionWorld();
    const res = devolveMacroRegion(1, "mr_2", "vassal");
    const subjId = res.subjectStateId!;
    const subj = pack.states[subjId];

    // Tributary cannot be directly integrated in simulation mode
    Diplomacy.setEditMode("simulation");
    Diplomacy.setSubjectRelation(1, subjId, "tributary", { force: true });
    expect(startSubjectIntegration(1, subjId).ok).toBe(false);

    // Elevate back to vassal & boost opinion >= 15
    Diplomacy.setSubjectRelation(1, subjId, "vassal", { force: true });
    subj.diplomacyMeta!.trust[1] = 30;
    const libBefore = Diplomacy.getLibertyDesire(subjId)!.total;

    const startRes = startSubjectIntegration(1, subjId);
    expect(startRes.ok).toBe(true);
    expect(subj.diplomacyMeta!.integration?.overlordId).toBe(1);

    const libDuring = Diplomacy.getLibertyDesire(subjId)!;
    expect(libDuring.total).toBe(Math.min(100, libBefore + 15));
    expect(libDuring.drivers.some(d => d.key === "active_integration")).toBe(true);

    // Cancel clears integration state & removes driver
    expect(cancelSubjectIntegration(1, subjId)).toBe(true);
    expect(subj.diplomacyMeta!.integration).toBeUndefined();
    expect(Diplomacy.getLibertyDesire(subjId)!.drivers.some(d => d.key === "active_integration")).toBe(false);
  });

  it("pauses integration when rebellious and merges back into overlord as a new Macro-Region at 100%", () => {
    const overlord = setupDevolutionWorld();
    const res = devolveMacroRegion(1, "mr_2", "personal_union");
    const subjId = res.subjectStateId!;
    const subj = pack.states[subjId];

    expect(startSubjectIntegration(1, subjId, { force: true }).ok).toBe(true);
    const integ = subj.diplomacyMeta!.integration!;

    // Force rebellion (>= 65% Liberty Desire) via high overlord infamy + supporters -> tick pauses
    overlord.diplomacyMeta!.infamy = 90;
    subj.diplomacyMeta!.tributeRate = 0.5;
    advanceSubjectIntegrations(6, 1);
    expect(integ.paused).toBe(true);
    expect(integ.progress).toBe(0);

    // Calm infamy & advance until 100% completion
    overlord.diplomacyMeta!.infamy = 0;
    subj.diplomacyMeta!.tributeRate = 0;
    integ.progress = 92;
    const done = advanceSubjectIntegrations(12, 2);

    expect(done.completed).toHaveLength(1);
    expect(done.completed[0].subjectId).toBe(subjId);
    expect(subj.removed).toBe(true);
    expect(pack.provinces[3].state).toBe(1);
    expect(pack.provinces[4].state).toBe(1);
    expect(pack.provinces[3].autonomy).toBe(45);
    expect(overlord.politics!.macroRegions!.length).toBeGreaterThanOrEqual(2);
    expect(Regions.getProvinceRegion(pack.provinces[3], overlord)?.provinceIds).toEqual(expect.arrayContaining([3, 4]));
  });
});
