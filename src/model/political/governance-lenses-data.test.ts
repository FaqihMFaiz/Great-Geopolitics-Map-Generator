import { describe, expect, it } from "vitest";
import { Autonomy } from "./autonomy";
import {
  computeAdminReachLens,
  computeAutonomyLens,
  computeLegalLandscapeLens,
  computeMacroRegionsLens
} from "./governance-lenses-data";
import { Politics } from "./politics";
import { Regions } from "./regions";
import { noFinance, type State } from "./states-generator";

function setupGovernanceWorld() {
  (globalThis as { seed?: string }).seed = "gov-lenses-test";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Val", getState: () => "Valoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.25, density: 1 } } },
      military: { units: [{ name: "Infantry", power: 1 }] }
    }
  } as unknown as typeof options;

  const cellsIdx = [0, 1, 2, 3];
  const cells = {
    i: new Uint32Array(cellsIdx),
    c: [[1], [0, 2], [1], []],
    state: new Uint16Array([1, 1, 1, 2]),
    province: new Uint16Array([1, 2, 3, 4]),
    pop: new Float32Array([70, 50, 40, 45]),
    development: new Float32Array([65, 50, 35, 70]),
    culture: new Uint16Array([1, 1, 2, 2]),
    religion: new Uint16Array([1, 1, 1, 2]),
    burg: new Uint16Array([1, 2, 3, 4]),
    f: new Uint16Array([1, 1, 1, 1]),
    h: new Uint8Array([30, 30, 30, 30]),
    area: new Uint16Array([100, 100, 100, 100]),
    p: [
      [100, 200],
      [300, 200],
      [500, 200],
      [800, 200]
    ]
  } as unknown as typeof pack.cells;

  const provinces = [
    { i: 0 },
    {
      i: 1,
      state: 1,
      name: "Crownland",
      fullName: "Crownland",
      burg: 1,
      center: 0,
      pole: [100, 200],
      status: "crown_core",
      autonomy: 5,
      charters: []
    },
    {
      i: 2,
      state: 1,
      name: "Portia",
      fullName: "Free Portia",
      burg: 2,
      center: 1,
      pole: [300, 200],
      status: "free_city",
      autonomy: 55,
      charters: ["free_port"]
    },
    {
      i: 3,
      state: 1,
      name: "Westmarch",
      fullName: "Westmarch",
      burg: 3,
      center: 2,
      pole: [500, 200],
      status: "autonomous_territory",
      autonomy: 75,
      charters: ["local_diet"]
    },
    {
      i: 4,
      state: 2,
      name: "Republica",
      fullName: "Republica",
      burg: 4,
      center: 3,
      pole: [800, 200],
      status: "crown_core",
      autonomy: 0,
      charters: []
    }
  ] as unknown as typeof pack.provinces;

  const burgs = [
    { i: 0 },
    { i: 1, name: "Aurelia", cell: 0, x: 100, y: 200, state: 1, culture: 1, population: 30, capital: 1 },
    { i: 2, name: "Portia", cell: 1, x: 300, y: 200, state: 1, culture: 1, population: 25, capital: 0 },
    { i: 3, name: "Marchkeep", cell: 2, x: 500, y: 200, state: 1, culture: 2, population: 15, capital: 0 },
    { i: 4, name: "Civitas", cell: 3, x: 800, y: 200, state: 2, culture: 2, population: 35, capital: 1 }
  ] as unknown as typeof pack.burgs;

  const state1: State = {
    i: 1,
    name: "Valoria",
    fullName: "Empire of Valoria",
    form: "Monarchy",
    formName: "Empire",
    color: "#6d7cc7",
    capital: 1,
    culture: 1,
    rural: 160,
    urban: 70,
    provinces: [1, 2, 3],
    neighbors: [2],
    diplomacy: ["x", "x", "Rival"],
    economy: { ...noFinance(), treasuryReserve: 300 },
    politics: {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "feudal"
      },
      privileges: [],
      laws: {
        legal_system: "customary_edict",
        bureaucracy: "hereditary_offices",
        press_speech: "state_censor",
        citizenship: "core_exclusivity",
        labor_land: "serfdom",
        taxation: "feudal_dues",
        welfare: "no_relief",
        migration: "closed_borders",
        church_state: "theocratic_supremacy",
        education: "no_schooling",
        policing: "secret_gendarmerie",
        military_service: "feudal_levies"
      },
      activeBill: {
        category: "citizenship",
        targetLawId: "kin_favored",
        progress: 40,
        stalls: 0,
        proposedCycle: 2,
        compromisesUsed: 0
      },
      macroRegions: [
        {
          id: "mr_1",
          name: "Crown Viceroyalty",
          color: "#6d7cc7",
          seatProvinceId: 1,
          provinceIds: [1, 2],
          directive: "balanced",
          isCapitalRegion: true,
          governor: {
            name: "Cassian",
            title: "Lord Steward",
            estate: "nobility",
            skill: 4,
            loyalty: 78,
            trait: "administrator",
            age: 44,
            tenureMonths: 12
          }
        },
        {
          id: "mr_2",
          name: "Western March",
          color: "#d16b5d",
          seatProvinceId: 3,
          provinceIds: [3],
          directive: "frontier_defense",
          isCapitalRegion: false,
          governor: {
            name: "Draven",
            title: "Margrave",
            estate: "military",
            skill: 3,
            loyalty: 22,
            trait: "ambitious_viceroy",
            age: 39,
            tenureMonths: 24
          }
        }
      ]
    }
  } as unknown as State;

  const state2: State = {
    i: 2,
    name: "Civitas",
    fullName: "Republic of Civitas",
    form: "Republic",
    formName: "Republic",
    color: "#2b7a78",
    capital: 4,
    culture: 2,
    rural: 50,
    urban: 35,
    provinces: [4],
    neighbors: [1],
    diplomacy: ["x", "Rival", "x"],
    economy: { ...noFinance(), treasuryReserve: 400 },
    politics: {
      constitution: {
        executive: "elected_president",
        legislature: "parliamentary",
        judiciary: "independent",
        franchise: "universal",
        structure: "federal"
      },
      privileges: [],
      laws: {
        legal_system: "constitutional_rights",
        bureaucracy: "merit_civil_service",
        press_speech: "free_press",
        citizenship: "multicultural_charter",
        labor_land: "wage_factory_act",
        taxation: "graduated_income",
        welfare: "social_insurance",
        migration: "open_asylum",
        church_state: "secular_separation",
        education: "public_schools",
        policing: "civic_constabulary",
        military_service: "standing_army"
      }
    }
  } as unknown as State;

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    states: [{ i: 0, name: "Neutrals", diplomacy: [], economy: noFinance() } as unknown as State, state1, state2],
    cultures: [{ i: 0 }, { i: 1, name: "Valoran" }, { i: 2, name: "Civitani" }],
    religions: [{ i: 0 }, { i: 1, name: "Solaris" }, { i: 2, name: "Civic" }],
    markets: []
  } as unknown as typeof pack;

  globalThis.grid = {
    cells: { i: new Uint32Array(cellsIdx), temp: new Int8Array(4).fill(15) }
  } as unknown as typeof grid;
  Politics.clearCache?.();
  Autonomy.backfillState(state1);
  Regions.backfillState(state2);
}

describe("Governance Lenses Data Layer", () => {
  it("computes Local Autonomy lens across provinces with statuses, charters, and tax retention", () => {
    setupGovernanceWorld();
    const data = computeAutonomyLens();

    expect(data.provinceCount).toBe(4);
    expect(data.charteredCount).toBe(2);
    expect(data.highAutonomyCount).toBe(2);
    expect(data.avgAutonomy).toBeGreaterThan(25);

    const crown = data.regions.get(data.cellKey(0))!;
    const portia = data.regions.get(data.cellKey(1))!;
    const march = data.regions.get(data.cellKey(2))!;

    expect(crown.status).toBe("crown_core");
    expect(portia.status).toBe("free_city");
    expect(portia.charterLabels.length).toBe(1);
    expect(march.status).toBe("autonomous_territory");
    expect(march.autonomy).toBe(75);
    expect(march.taxRetentionPct).toBeLessThan(crown.taxRetentionPct);
  });

  it("computes Macro-Regions lens mapping provinces to governorships and tracking disloyalty", () => {
    setupGovernanceWorld();
    const data = computeMacroRegionsLens();

    expect(data.regionCount).toBeGreaterThanOrEqual(3);
    expect(data.disloyalCount).toBe(1);

    const crownKey = data.cellKey(0);
    const portiaKey = data.cellKey(1);
    const marchKey = data.cellKey(2);

    expect(crownKey).toBeGreaterThan(0);
    expect(portiaKey).toBe(crownKey);
    expect(marchKey).not.toBe(crownKey);

    const marchRegion = data.regions.get(marchKey)!;
    expect(marchRegion.regionName).toBe("Western March");
    expect(marchRegion.governorName).toBe("Draven");
    expect(marchRegion.disloyal).toBe(true);
    expect(marchRegion.governorLoyalty).toBe(22);
  });

  it("computes World Legal Landscape lens in both ideology spectrum and specific law category modes", () => {
    setupGovernanceWorld();

    const ideo = computeLegalLandscapeLens("ideology");
    expect(ideo.focus).toBe("ideology");
    expect(ideo.activeBillCount).toBe(1);

    const valoria = ideo.regions.get(1)!;
    const civitas = ideo.regions.get(2)!;
    expect(valoria.ideologyScore).toBeLessThan(-40);
    expect(civitas.ideologyScore).toBeGreaterThan(50);
    expect(valoria.activeBillLabel).toContain("40%");

    const cat = computeLegalLandscapeLens("citizenship");
    expect(cat.focus).toBe("citizenship");
    expect(cat.legendItems).toHaveLength(4);
    expect(cat.regions.get(1)!.lawOptionId).toBe("core_exclusivity");
    expect(cat.regions.get(2)!.lawOptionId).toBe("multicultural_charter");
  });

  it("computes Administrative Reach lens by state and by province", () => {
    setupGovernanceWorld();

    const byState = computeAdminReachLens("state");
    expect(byState.granularity).toBe("state");
    expect(byState.regions.size).toBe(2);
    expect(byState.regions.get(1)!.sprawlSaved).toBeGreaterThanOrEqual(0);
    expect(byState.regions.get(2)!.ratio).toBeGreaterThan(0);

    const byProv = computeAdminReachLens("province");
    expect(byProv.granularity).toBe("province");
    expect(byProv.regions.size).toBe(4);
    expect(byProv.regions.get(1)!.reachScore).toBeGreaterThan(byProv.regions.get(3)!.reachScore);
  });
});
