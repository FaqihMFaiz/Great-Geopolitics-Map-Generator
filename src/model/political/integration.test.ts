import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Goods } from "@/model/economy/goods-generator";
import { Output } from "@/model/economy/output";
import { type PolicyDraft, projectStatePolicy } from "@/model/economy/policy-preview";
import { EconomySimulation } from "@/model/economy/simulation";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Politics } from "./politics";
import { Provinces } from "./provinces-generator";
import { Stability } from "./stability";
import { noFinance, type State, States } from "./states-generator";
import { spawnBreakawayState } from "./unrest";

function setupIntegrationWorld() {
  (globalThis as { seed?: string }).seed = "test-integration-seed";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Val", getState: () => "Valoria" };
  globalThis.options = {
    year: 500,
    era: "Renaissance",
    map: {
      graph: { width: 1000, height: 600 },
      goods: [
        { i: 1, name: "Grain", type: "food", tags: ["food"], demandCoverage: { food: 1 }, biomeOutput: { 5: 1 } }
      ],
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] },
      burgs: { groups: [{ name: "town", isDefault: true, active: true }] }
    }
  } as any;

  const baseFinance = noFinance();
  const baseConstitution = {
    executive: "hereditary_monarch" as const,
    legislature: "none" as const,
    judiciary: "ruler_prerogative" as const,
    franchise: "none" as const,
    structure: "unitary" as const
  };

  const makeState = (id: number, overrides: Partial<State> = {}): State =>
    ({
      i: id,
      name: `State${id}`,
      fullName: `Kingdom of State${id}`,
      form: "Monarchy",
      formName: "Kingdom",
      color: "#d4af37",
      culture: 1,
      capital: id,
      center: id - 1,
      provinces: id === 1 ? [1, 2] : [id + 1],
      neighbors: [1, 2, 3].filter(x => x !== id),
      diplomacy: ["x", "Neutral", "Neutral", "Neutral"],
      area: 200,
      cells: 2,
      burgs: 1,
      rural: 100,
      urban: 50,
      military: [{ a: 80, u: { infantry: 80 } }],
      economy: {
        ...baseFinance,
        doctrine: "agrarian",
        salesTax: 0.08,
        pollTax: 0.06,
        landTax: 0.05,
        exportDuty: 0.1,
        transitToll: 0,
        treasuryReserve: 400,
        inflation: 0.02,
        tariffs: [{ states: "all", goods: "all", rate: 0.2 }],
        budget: { court: 20, administration: 20, infrastructure: 15, military: 20, corruption: 8 },
        spent: { court: 12, administration: 10, infrastructure: 8, military: 12 }
      },
      politics: {
        constitution: { ...baseConstitution },
        privileges: [],
        reformPenalty: 0,
        culturalPolicy: "pluralist",
        autonomousProvinces: [],
        provinceSeparatism: {},
        activeCrisis: null,
        ruler: {
          name: `King ${id}`,
          title: "King",
          dynasty: id <= 2 ? "House Valen" : "House Drak",
          age: 35,
          traits: [],
          tenureMonths: 24
        },
        heir: null,
        successionLaw: "primogeniture",
        cabinet: []
      },
      ...overrides
    }) as State;

  const states: any[] = [
    { i: 0, name: "Neutrals", diplomacy: [] },
    makeState(1),
    makeState(2),
    makeState(3, {
      politics: {
        constitution: {
          executive: "elected_president",
          legislature: "parliamentary",
          judiciary: "independent",
          franchise: "universal",
          structure: "federal"
        },
        privileges: [],
        reformPenalty: 0,
        culturalPolicy: "pluralist",
        autonomousProvinces: [],
        provinceSeparatism: {},
        activeCrisis: null,
        ruler: { name: "Consul 3", title: "Consul", dynasty: "House Drak", age: 44, traits: [], tenureMonths: 12 },
        heir: null,
        successionLaw: "term_election",
        cabinet: []
      }
    }),
    // Legacy state without state.politics
    {
      i: 4,
      name: "Legacy4",
      fullName: "Legacy4",
      form: "Monarchy",
      formName: "Kingdom",
      color: "#888",
      culture: 1,
      capital: 4,
      center: 3,
      provinces: [],
      diplomacy: ["x", "Neutral", "Neutral", "Neutral", "x"],
      rural: 80,
      urban: 20,
      economy: { ...baseFinance, tariffs: [{ states: "all", goods: "all", rate: 0.2 }] }
    }
  ];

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
    development: new Float32Array([45, 35, 35, 35]),
    biome: new Uint8Array([5, 5, 5, 5]),
    good: new Uint16Array([0, 0, 0, 0]),
    market: new Uint16Array([0, 0, 0, 0]),
    state: new Uint16Array([1, 1, 2, 3]),
    province: new Uint16Array([1, 2, 3, 4]),
    culture: new Uint16Array([1, 2, 1, 1]),
    religion: new Uint16Array([1, 2, 1, 1]),
    burg: new Uint16Array([1, 2, 3, 4]),
    f: new Uint16Array([1, 1, 1, 1])
  };

  const burgs: any[] = [
    { i: 0 },
    { i: 1, name: "Cap1", cell: 0, x: 50, y: 50, state: 1, capital: 1, population: 30, culture: 1 },
    { i: 2, name: "SecedeBurg", cell: 1, x: 150, y: 50, state: 1, capital: 0, population: 20, culture: 2 },
    { i: 3, name: "Cap2", cell: 2, x: 250, y: 50, state: 2, capital: 1, population: 25, culture: 1 },
    { i: 4, name: "Cap3", cell: 3, x: 350, y: 50, state: 3, capital: 1, population: 25, culture: 1 }
  ];

  const provinces: any[] = [
    { i: 0 },
    { i: 1, state: 1, name: "Core1", burg: 1, center: 0, pole: [50, 50], rural: 50, urban: 30 },
    { i: 2, state: 1, name: "Border2", burg: 2, center: 1, pole: [150, 50], rural: 40, urban: 20, color: "#a45" },
    { i: 3, state: 2, name: "Core2", burg: 3, center: 2, pole: [250, 50], rural: 40, urban: 25 },
    { i: 4, state: 3, name: "Core3", burg: 4, center: 3, pole: [350, 50], rural: 40, urban: 25 }
  ];

  globalThis.pack = {
    deals: [[1, 1, 1, 1, 1, 100, 10, 0]],
    cells,
    vertices: {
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
    },
    burgs,
    provinces,
    states,
    cultures: [
      { i: 0, name: "Wild", origins: [], type: "Generic" },
      { i: 1, name: "Valoric", origins: [], type: "Generic" },
      { i: 2, name: "Marcher", origins: [], type: "Nomadic" }
    ],
    markets: [{ i: 1, rural: { landTax: [], pollTax: [] }, feePaid: 0 }],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old Gods" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([]);
  vi.spyOn(Corruption, "ofState").mockReturnValue(0);
  vi.spyOn(Stability, "get").mockReturnValue({ stability: 0.7 } as any);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 150,
    urbanPeople: 50,
    rural: 100,
    manufacturing: 100,
    trade: 80,
    product: 300,
    taxes: 20,
    prosperity: 0.45,
    strata: {
      gini: 0.3,
      eliteToPeasantRatio: 3,
      stapleAffordability: 0.85,
      bankingLiquidity: 40,
      strata: {
        elites: { id: "elites", people: 5, income: 60, wage: 12, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 15, income: 70, wage: 4.5, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 30, income: 65, wage: 2.1, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 100, income: 85, wage: 0.85, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);
  vi.spyOn(Accounts, "getBudget").mockReturnValue({
    salesTax: 10,
    exportDuties: 2,
    tariffs: 3,
    landTax: 4,
    transitTolls: 1,
    pollTax: 5,
    pollTaxOwed: 5,
    marketFees: 0,
    markets: 1,
    adjustments: 0,
    corruption: 2,
    subsidies: 0
  });
  vi.spyOn(Accounts, "getTrade").mockReturnValue({
    exports: 50,
    imports: 40,
    partners: new Map(),
    exported: [],
    imported: [],
    exportedUnits: [],
    importedUnits: []
  } as any);
  Politics.clearCache();
}

describe("Economy <-> Politics <-> States Integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupIntegrationWorld();
  });

  it("scales Taxes.collect() by Politics.getTaxEfficiency and keeps legacy states unchanged", () => {
    vi.spyOn(Taxes, "getTaxesByState").mockReturnValue({
      salesTax: [0, 100, 0, 0, 100],
      tariffs: [],
      exportDuties: []
    });
    vi.spyOn(Taxes, "getLandTax").mockReturnValue([]);
    vi.spyOn(Taxes, "getPollTax").mockReturnValue({ owed: [], paid: [] });
    vi.spyOn(Taxes, "getTransitTolls").mockReturnValue([]);
    vi.spyOn(Taxes, "getMarketFees").mockReturnValue([]);

    Taxes.collect();
    const baseCollected = pack.states[1].economy.collected;
    const legacyCollected = pack.states[4].economy.collected;
    expect(baseCollected).toBeGreaterThan(100);
    expect(legacyCollected).toBe(100);

    // Grant noble tax exemption + autonomous province -> lower tax efficiency
    pack.states[1].politics!.privileges = ["noble_tax_exemption"];
    pack.states[1].politics!.autonomousProvinces = [2];
    Politics.clearCache();

    Taxes.collect();
    expect(Politics.getTaxEfficiency(pack.states[1])).toBeLessThan(1);
    expect(pack.states[1].economy.collected).toBeLessThan(baseCollected);
    expect(pack.states[4].economy.collected).toBe(legacyCollected);
  });

  it("scales court provision in StateOrders.getProvision by courtCostMultiplier", () => {
    const s = pack.states[1];
    const baseProv = StateOrders.getProvision(s, "court");

    // Independent judiciary + parliamentary increases courtCostMultiplier above 1
    s.politics!.constitution.legislature = "parliamentary";
    s.politics!.constitution.judiciary = "independent";
    expect(Politics.getCourtCostMultiplier(s)).toBeGreaterThan(1);
    expect(StateOrders.getProvision(s, "court")).toBeLessThan(baseProv);
  });

  it("reduces Output.ofCell rural output under active political crisis outputPenalty", () => {
    vi.spyOn(Goods, "get").mockImplementation((id: number) =>
      id === 1
        ? ({ i: 1, name: "Grain", tags: ["food"], demandCoverage: { food: 1 }, biomeOutput: { 5: 1 } } as any)
        : undefined
    );
    vi.spyOn(Goods, "getBiomesProduction").mockReturnValue({
      5: [{ goodId: 1, production: 1 }]
    } as any);
    vi.spyOn(Output, "getModifiers").mockReturnValue(1);

    const normalOut = Output.ofCell(0)[1];
    pack.states[1].politics!.activeCrisis = {
      type: "bread_riots",
      label: "Bread Riots",
      monthsRemaining: 12,
      severity: 0.6,
      legitimacyDrag: 12,
      outputPenalty: 0.12,
      estate: "peasantry"
    };
    const crisisOut = Output.ofCell(0)[1];
    expect(crisisOut).toBeCloseTo(normalOut * 0.88, 1);
  });

  it("initializes fiscal policy, starting treasuryReserve, and culture-aligned politics on breakaway states", () => {
    vi.spyOn(States, "getPoles").mockImplementation(() => {});
    vi.spyOn(States, "collectStatistics").mockImplementation(() => {});
    vi.spyOn(Provinces, "collectStatistics").mockImplementation(() => {});

    const sec = spawnBreakawayState(pack.states[1], 2, 2);
    expect(sec).not.toBeNull();
    const child = pack.states[sec!.stateId];
    expect(child.culture).toBe(2);
    expect(child.economy.treasuryReserve).toBeGreaterThanOrEqual(25);
    expect(child.economy.salesTax).toBeGreaterThan(0);
    expect(child.economy.doctrine).toBeDefined();
    expect(child.politics?.constitution).toBeDefined();
    expect(child.politics?.ruler).toBeDefined();
  });

  it("syncs constitution and ruler title when States.setForm changes government", () => {
    const s = pack.states[1];
    expect(s.politics!.constitution.executive).toBe("hereditary_monarch");
    States.setForm(1, "Republic", "Republic");
    expect(s.form).toBe("Republic");
    expect(["elected_president", "collective_council"]).toContain(s.politics!.constitution.executive);
  });

  it("adds political borrowing premium under activeCrisis, successionCrisis, and low legitimacy", () => {
    const cleanRate = EconomySimulation.computeBorrowingRate(1, 0.2);

    pack.states[1].politics!.activeCrisis = {
      type: "guild_uprising",
      label: "Guild Uprising",
      monthsRemaining: 10,
      severity: 0.65,
      legitimacyDrag: 14,
      outputPenalty: 0.1,
      estate: "artisans"
    };
    pack.states[1].politics!.successionCrisis = {
      active: true,
      claimantName: "Pretender",
      claimantEstate: "nobility",
      legitimacyDrag: 10,
      monthsRemaining: 12
    };
    pack.states[1].politics!.reformPenalty = 20;
    Politics.clearCache();

    const stressedRate = EconomySimulation.computeBorrowingRate(1, 0.2);
    expect(stressedRate).toBeGreaterThan(cleanRate);
  });

  it("projects estate approval deltas and crisis warnings in projectStatePolicy", () => {
    const baseDraft: PolicyDraft = {
      doctrine: "agrarian",
      salesTax: 0.08,
      landTax: 0.05,
      exportDuty: 0.1,
      transitToll: 0,
      pollTax: 0.06,
      marketFee: 0.05,
      budget: { court: 20, administration: 20, infrastructure: 15, military: 20, corruption: 8 },
      subsidies: { rural: 0, craft: 0, trade: 0 },
      mintingRate: 0.02,
      rules: pack.states[1].economy.tariffs,
      adjustments: []
    };

    const hostileDraft: PolicyDraft = {
      ...baseDraft,
      pollTax: 0.3,
      landTax: 0.3,
      salesTax: 0.24,
      budget: { ...baseDraft.budget, military: 2 }
    };

    const proj = projectStatePolicy(1, hostileDraft);
    expect(proj.politics).toBeDefined();
    const peaDelta = proj.politics!.estateDeltas.find(e => e.id === "peasantry")!.delta;
    expect(peaDelta).toBeLessThan(0);
    expect(proj.politics!.crisisWarning).toBeTruthy();
  });

  it("applies 25% shared dynasty and 10% same regime family tariff & export duty discounts", () => {
    // State 1 & 2 share House Valen (25% discount) -> 0.2 * 0.75 = 0.15
    expect(Taxes.findTariff(1, 2, 1)).toBeCloseTo(0.15, 4);
    expect(TradeDiplomacy.getEffectiveExportDuty(1, 2, 0.1)).toBeCloseTo(0.075, 4);

    // Give State 2 different dynasty & same regime (10% discount) -> 0.2 * 0.9 = 0.18
    pack.states[2].politics!.ruler!.dynasty = "House Other";
    expect(Taxes.findTariff(1, 2, 1)).toBeCloseTo(0.18, 4);

    // State 1 (Monarchy) vs State 3 (Republic, House Drak) -> 0% discount -> full 0.2
    expect(Taxes.findTariff(1, 3, 1)).toBeCloseTo(0.2, 4);

    // Enemy diplomacy voids discount
    pack.states[2].politics!.ruler!.dynasty = "House Valen";
    pack.states[1].diplomacy![2] = "Enemy";
    pack.states[2].diplomacy![1] = "Enemy";
    expect(Taxes.findTariff(1, 2, 1)).toBe("embargo");
    expect(TradeDiplomacy.getEffectiveExportDuty(1, 2, 0.1)).toBeCloseTo(0.1, 4);
  });
});
