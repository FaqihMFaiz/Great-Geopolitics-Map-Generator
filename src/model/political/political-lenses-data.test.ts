import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import {
  computeFactionLens,
  computeLegitimacyLens,
  computeRegimeLens,
  computeUnrestLens
} from "./political-lenses-data";
import { Politics } from "./politics";
import { Stability } from "./stability";
import { noFinance, type State } from "./states-generator";

function setupLensWorld() {
  (globalThis as { seed?: string }).seed = "test-pol-lens";
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] }
    }
  } as any;

  const cells = {
    i: new Uint32Array([0, 1, 2, 3]),
    state: new Uint16Array([1, 1, 2, 0]),
    province: new Uint16Array([1, 2, 3, 0]),
    pop: new Float32Array([50, 40, 60, 10]),
    development: new Float32Array([50, 35, 65, 10]),
    culture: new Uint16Array([1, 2, 1, 1]),
    religion: new Uint16Array([1, 2, 1, 1]),
    burg: new Uint16Array([1, 2, 3, 0])
  };

  const burgs: any[] = [
    { i: 0 },
    { i: 1, name: "Cap1", cell: 0, x: 50, y: 50, state: 1, capital: 1, population: 30 },
    { i: 2, name: "Border2", cell: 1, x: 250, y: 50, state: 1, capital: 0, population: 15 },
    { i: 3, name: "Cap2", cell: 2, x: 400, y: 50, state: 2, capital: 1, population: 35 }
  ];

  const provinces: any[] = [
    { i: 0 },
    { i: 1, state: 1, name: "Heartland", burg: 1, pole: [50, 50], rural: 50, urban: 30 },
    { i: 2, state: 1, name: "Frontier", burg: 2, pole: [250, 50], rural: 40, urban: 15 },
    { i: 3, state: 2, name: "Senate Seat", burg: 3, pole: [400, 50], rural: 60, urban: 35 }
  ];

  const baseFinance = noFinance();
  const makeState = (i: number, form: string, exec: any, leg: any, franchise: any): State =>
    ({
      i,
      name: `State${i}`,
      fullName: `Realm ${i}`,
      form,
      formName: form,
      color: i === 1 ? "#b8860b" : "#3b82f6",
      culture: 1,
      capital: i === 1 ? 1 : 3,
      center: i === 1 ? 0 : 2,
      provinces: i === 1 ? [1, 2] : [3],
      diplomacy: ["x", "Neutral", "Neutral"],
      rural: 80,
      urban: 40,
      military: [{ a: 80, u: { infantry: 80 } }],
      economy: { ...baseFinance, treasuryReserve: 300, budget: { ...baseFinance.budget, court: 20, military: 20 } },
      politics: {
        constitution: { executive: exec, legislature: leg, judiciary: "independent", franchise, structure: "unitary" },
        privileges: [],
        culturalPolicy: i === 1 ? "assimilationist" : "pluralist",
        autonomousProvinces: [],
        provinceSeparatism: i === 1 ? { 2: 75 } : {}
      }
    }) as any;

  globalThis.pack = {
    deals: [[1]],
    cells,
    burgs,
    provinces,
    states: [
      { i: 0, name: "Neutrals", diplomacy: [] },
      makeState(1, "Monarchy", "hereditary_monarch", "none", "none"),
      makeState(2, "Republic", "elected_president", "parliamentary", "universal")
    ],
    cultures: [
      { i: 0, name: "Wild", origins: [], type: "Generic" },
      { i: 1, name: "Imperial", origins: [], type: "Generic" },
      { i: 2, name: "Outlander", origins: [], type: "Nomadic" }
    ],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old Gods" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([
    { id: 1, burg: burgs[1], people: 80, share: 0.55, diversity: 0, remoteness: 0, factor: 1 },
    { id: 2, burg: burgs[2], people: 55, share: 0.45, diversity: 0.5, remoteness: 0.75, factor: 1.5 }
  ]);
  vi.spyOn(Stability, "get").mockReturnValue({ stability: 0.65 } as any);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 120,
    urbanPeople: 40,
    rural: 80,
    manufacturing: 80,
    trade: 60,
    product: 240,
    taxes: 18,
    prosperity: 0.5,
    strata: {
      gini: 0.3,
      eliteToPeasantRatio: 3,
      stapleAffordability: 0.85,
      bankingLiquidity: 40,
      strata: {
        elites: { id: "elites", people: 5, income: 60, wage: 12, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 15, income: 55, wage: 3.6, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 30, income: 65, wage: 2.1, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 70, income: 90, wage: 1.2, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);

  Politics.clearCache();
}

describe("political-lenses-data", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupLensWorld();
  });

  it("computes Regime lens keyed by state and groups family legend counts", () => {
    const lens = computeRegimeLens();
    expect(lens.regions.get(1)?.regimeFamily).toBe("monarchy");
    expect(lens.regions.get(2)?.regimeFamily).toBe("republic");
    expect(lens.cellKey(0)).toBe(1);
    expect(lens.cellKey(2)).toBe(2);
    expect(lens.cellKey(3)).toBe(0);
    expect(lens.legendItems).toHaveLength(2);
  });

  it("computes Unrest heatmap by province with frontier flashpoints", () => {
    const lens = computeUnrestLens();
    const heart = lens.regions.get(1)!;
    const front = lens.regions.get(2)!;
    expect(front.unrest).toBeGreaterThan(heart.unrest);
    expect(front.separatism).toBe(75);
    expect(lens.secessionRiskCount).toBeGreaterThanOrEqual(1);
    expect(lens.cellKey(1)).toBe(2);
  });

  it("computes Legitimacy lens in both state and province modes", () => {
    const stateLens = computeLegitimacyLens("state");
    expect(stateLens.cellKey(0)).toBe(1);
    expect(stateLens.regions.get(1)?.score).toBeGreaterThan(0);

    const provLens = computeLegitimacyLens("province");
    expect(provLens.cellKey(1)).toBe(2);
    expect(provLens.regions.get(1)!.score).toBeGreaterThan(provLens.regions.get(2)!.score);
  });

  it("computes Faction lens in Estate mode and Parliamentary Party mode", () => {
    const estateLens = computeFactionLens("estates");
    expect(estateLens.regions.get(1)?.isParty).toBe(false);
    expect(estateLens.legendItems.length).toBeGreaterThan(0);

    const partyLens = computeFactionLens("parties");
    expect(partyLens.regions.get(1)?.isParty).toBe(false);
    expect(partyLens.regions.get(2)?.isParty).toBe(true);
  });
});
