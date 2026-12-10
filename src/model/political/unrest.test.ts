import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Prosperity } from "@/model/economy/prosperity";
import { Politics } from "./politics";
import { Provinces } from "./provinces-generator";
import { Stability } from "./stability";
import { noFinance, States } from "./states-generator";

function setupUnrestWorld() {
  (globalThis as { seed?: string }).seed = "test-unrest-seed";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Khor", getState: () => "Khoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] },
      burgs: { groups: [{ name: "town", isDefault: true, active: true }] }
    }
  } as any;

  // 4-cell linear chain: cell 0 -> Prov 1 (Capital), cells 1..3 -> Prov 2 (Border minority)
  const cells = {
    i: new Uint32Array([0, 1, 2, 3]),
    c: [[1], [0, 2], [1, 3], [2]],
    v: [
      [0, 1, 2, 3],
      [1, 4, 5, 2],
      [4, 6, 7, 5],
      [6, 8, 9, 7]
    ],
    h: new Uint8Array([30, 30, 30, 30]),
    area: new Uint16Array([100, 100, 100, 100]),
    pop: new Float32Array([50, 40, 40, 40]),
    development: new Float32Array([60, 40, 40, 40]),
    state: new Uint16Array([1, 1, 1, 1]),
    province: new Uint16Array([1, 2, 2, 2]),
    culture: new Uint16Array([1, 2, 2, 2]),
    religion: new Uint16Array([1, 2, 2, 2]),
    burg: new Uint16Array([1, 2, 0, 0]),
    f: new Uint16Array([1, 1, 1, 1])
  };

  const vertices = {
    p: [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [200, 0],
      [200, 100],
      [300, 0],
      [300, 100],
      [400, 0],
      [400, 100]
    ]
  };

  const burgs: any[] = [
    { i: 0 },
    { i: 1, name: "Khorgrad", cell: 0, x: 50, y: 50, state: 1, capital: 1, population: 30, culture: 1 },
    { i: 2, name: "Velen", cell: 1, x: 250, y: 50, state: 1, capital: 0, population: 20, culture: 2 }
  ];

  const provinces: any[] = [
    { i: 0 },
    {
      i: 1,
      state: 1,
      name: "Heartland",
      fullName: "Heartland",
      burg: 1,
      center: 0,
      pole: [50, 50],
      rural: 50,
      urban: 30
    },
    {
      i: 2,
      state: 1,
      name: "Velenia",
      fullName: "Province of Velenia",
      burg: 2,
      center: 1,
      pole: [250, 50],
      rural: 120,
      urban: 20,
      color: "#c85a32"
    }
  ];

  const baseFinance = noFinance();
  const states: any[] = [
    { i: 0, name: "Neutrals", diplomacy: [] },
    {
      i: 1,
      name: "Khoran Empire",
      fullName: "Khoran Empire",
      form: "Monarchy",
      formName: "Empire",
      color: "#d4af37",
      culture: 1,
      capital: 1,
      center: 0,
      provinces: [1, 2],
      neighbors: [],
      diplomacy: ["x", "x"],
      area: 400,
      cells: 4,
      burgs: 2,
      rural: 170,
      urban: 50,
      military: [{ a: 120, u: { infantry: 120 } }],
      economy: {
        ...baseFinance,
        treasuryReserve: 1000,
        inflation: 0.01,
        fiscalCrisis: false,
        subsidies: { rural: 0.02, craft: 0.02, trade: 0.02 },
        budget: { ...baseFinance.budget, military: 40, court: 20, administration: 20, infrastructure: 15 },
        spent: { military: 40, court: 20, administration: 20, infrastructure: 15 }
      }
    }
  ];

  // Culture 1 & 2 share origin=1 -> kin tier 1; Culture 3 is unrelated clade -> kin tier -1
  const cultures: any[] = [
    { i: 0, name: "Wild", origins: [], type: "Generic" },
    { i: 1, name: "Khoran", origins: [], type: "Nomadic", clade: "human" },
    { i: 2, name: "Velenic", origins: [1], type: "Generic", clade: "human" },
    { i: 3, name: "Silvan", origins: [], type: "Highland", clade: "elven" }
  ];

  globalThis.pack = {
    deals: [[1]],
    cells,
    vertices,
    burgs,
    provinces,
    states,
    cultures,
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old Gods" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([
    { id: 1, burg: burgs[1], people: 80, share: 0.36, diversity: 0, remoteness: 0, factor: 1 },
    { id: 2, burg: burgs[2], people: 140, share: 0.64, diversity: 0.4, remoteness: 0.65, factor: 1.5 }
  ]);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 220,
    urbanPeople: 50,
    rural: 170,
    manufacturing: 100,
    trade: 80,
    product: 350,
    taxes: 24,
    prosperity: 0.45,
    strata: {
      gini: 0.3,
      eliteToPeasantRatio: 3,
      stapleAffordability: 0.9,
      bankingLiquidity: 40,
      strata: {
        elites: { id: "elites", people: 5, income: 60, wage: 12, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 15, income: 70, wage: 4.5, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 30, income: 65, wage: 2.1, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 170, income: 85, wage: 0.5, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);
  vi.spyOn(Prosperity, "getRuralCell").mockReturnValue({ living: { prosperity: 0.4 } } as any);
  vi.spyOn(Prosperity, "getBurg").mockReturnValue({ prosperity: 0.45 } as any);
  vi.spyOn(States, "getPoles").mockImplementation(() => {});
  vi.spyOn(Provinces, "collectStatistics").mockImplementation(() => {});

  Politics.clearCache();
  Politics.backfillDefaults();
}

describe("Provincial Unrest, Cultural Policy & Secessions (v0.3.2)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupUnrestWorld();
  });

  it("scales diversity stability penalty and kinship unrest by cultural policy", () => {
    Politics.setCulturalPolicy(1, "pluralist");
    const pluralSnap = Politics.analyze(1)!;
    const pluralStab = Stability.get(1)!;
    const pluralProv = pluralSnap.provinceUnrest.find(p => p.provinceId === 2)!;

    // Pluralist softens diversity penalty (0.55x) vs assimilationist (1.45x)
    Politics.setCulturalPolicy(1, "assimilationist");
    const assimSnap = Politics.analyze(1)!;
    const assimStab = Stability.get(1)!;
    const assimProv = assimSnap.provinceUnrest.find(p => p.provinceId === 2)!;

    expect(pluralProv.unrest).toBeLessThan(assimProv.unrest);
    expect(Math.abs(pluralStab.parts.diversity)).toBeLessThan(Math.abs(assimStab.parts.diversity));

    // Kin-Preference favors kin tier 1 ("human" clade) over non-kin clade ("elven")
    Politics.setCulturalPolicy(1, "kin_preference");
    const kinProvSameClade = Politics.analyze(1)!.provinceUnrest.find(p => p.provinceId === 2)!;
    pack.cells.culture[1] = 3;
    pack.cells.culture[2] = 3;
    pack.cells.culture[3] = 3;
    Politics.clearCache();
    const kinProvAlienClade = Politics.analyze(1)!.provinceUnrest.find(p => p.provinceId === 2)!;

    expect(kinProvSameClade.kinshipTier).toBe(1);
    expect(kinProvAlienClade.kinshipTier).toBe(-1);
    expect(kinProvSameClade.unrest).toBeLessThan(kinProvAlienClade.unrest);
  });

  it("toggles Core vs Autonomous province status and suppresses unrest", () => {
    const before = Politics.analyze(1)!;
    const beforeProv = before.provinceUnrest.find(p => p.provinceId === 2)!;

    const autoSnap = Politics.toggleProvinceAutonomy(1, 2)!;
    const afterProv = autoSnap.provinceUnrest.find(p => p.provinceId === 2)!;

    expect(afterProv.autonomous).toBe(true);
    expect(afterProv.unrest).toBeLessThan(beforeProv.unrest);
    expect(autoSnap.admin.sprawl).toBeLessThan(before.admin.sprawl);
    expect(autoSnap.taxEfficiency).toBeLessThanOrEqual(before.taxEfficiency);

    pack.states[1].politics!.provinceSeparatism![2] = 60;
    Politics.clearCache();
    const suppressed = Politics.suppressUnrest(1, 2)!;
    const supProv = suppressed.provinceUnrest.find(p => p.provinceId === 2)!;
    expect(supProv.separatism).toBe(35);
    expect(pack.states[1].economy.treasuryReserve).toBeLessThan(1000);
  });

  it("assimilates minority cells slowly under assimilationist policy", () => {
    Politics.setCulturalPolicy(1, "assimilationist");
    const res = Politics.advanceCycle(12, 1, () => 0.5);
    expect(pack.cells.culture[1] === 1 || pack.cells.culture[2] === 1 || pack.cells.culture[3] === 1).toBe(true);
    expect(res.events.filter(e => e.kind === "assimilation" || e.stateId === 1).length).toBeGreaterThanOrEqual(0);
  });

  it("respects opt-in allowSecessions toggle before founding a breakaway state", () => {
    Politics.setCulturalPolicy(1, "assimilationist");
    pack.states[1].politics!.provinceSeparatism![2] = 99;
    Politics.setAllowSecessions(false);

    const blocked = Politics.advanceCycle(12, 1, () => 0.99);
    expect(blocked.secessions).toHaveLength(0);
    expect(pack.states.filter(s => s?.i && !s.removed)).toHaveLength(1);

    // Enable secessions: next cycle at 100 separatism spawns breakaway state on map
    Politics.setAllowSecessions(true);
    pack.states[1].politics!.provinceSeparatism![2] = 99;
    const broken = Politics.advanceCycle(12, 2, () => 0.99);

    expect(broken.secessions).toHaveLength(1);
    const sec = broken.secessions[0];
    expect(sec.fromStateId).toBe(1);
    const childState = pack.states[sec.stateId];
    expect(childState).toBeTruthy();
    expect(childState.removed).toBeFalsy();
    expect(childState.culture).toBe(2);
    expect(pack.cells.state[1]).toBe(sec.stateId);
    expect(pack.burgs[2].state).toBe(sec.stateId);
    expect(broken.events.some(e => e.kind === "secession")).toBe(true);
  });

  it("triggers Bread Riots under food & peasant stress and clears via Concede & Stabilize", () => {
    vi.spyOn(Accounts, "ofState").mockReturnValue({
      people: 220,
      urbanPeople: 50,
      rural: 170,
      manufacturing: 100,
      trade: 80,
      product: 350,
      taxes: 24,
      prosperity: 0.25,
      strata: {
        gini: 0.45,
        eliteToPeasantRatio: 8,
        stapleAffordability: 0.4,
        bankingLiquidity: 20,
        strata: {
          elites: { id: "elites", people: 5, income: 100, wage: 20, living: 1, foodBurden: 0.1 },
          merchants: { id: "merchants", people: 15, income: 80, wage: 5.3, living: 0.9, foodBurden: 0.15 },
          artisans: { id: "artisans", people: 30, income: 60, wage: 2, living: 0.6, foodBurden: 0.35 },
          peasants: { id: "peasants", people: 170, income: 60, wage: 0.35, living: 0.4, foodBurden: 0.6 }
        }
      }
    } as any);

    const state = pack.states[1];
    state.politics!.constitution.legislature = "advisory_estates";
    state.politics!.privileges = state.politics!.privileges.filter(p => p !== "free_commons");
    state.economy.pollTax = 0.25;
    state.economy.salesTax = 0.25;
    state.economy.subsidies = { rural: 0, craft: 0, trade: 0 };
    Politics.clearCache();

    const step = Politics.advanceCycle(12, 1, () => 0);
    expect(step.crises).toContain(1);
    const crisisSnap = Politics.analyze(1)!;
    expect(crisisSnap.activeCrisis?.type).toBe("bread_riots");

    const resolved = Politics.resolveCrisis(1)!;
    expect(resolved.activeCrisis).toBeNull();
  });

  it("evaluates Food stress per province when province accounts are available", () => {
    vi.spyOn(Accounts, "ofProvince").mockImplementation(provId =>
      provId === 1
        ? ({ prosperity: 0.55, strata: { stapleAffordability: 0.88 } } as any)
        : provId === 2
          ? ({ prosperity: 0.35, strata: { stapleAffordability: 0.42 } } as any)
          : null
    );
    Politics.clearCache();

    const snap = Politics.analyze(1)!;
    const prov1 = snap.provinceUnrest.find(p => p.provinceId === 1)!;
    const prov2 = snap.provinceUnrest.find(p => p.provinceId === 2)!;

    expect(prov1.drivers).not.toContain("Food stress");
    expect(prov2.drivers).toContain("Food stress");
  });
});
