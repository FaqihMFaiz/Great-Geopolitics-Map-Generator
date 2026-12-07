import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import {
  computeInfamyLens,
  computeOpinionLens,
  computePowerBlocsLens,
  computeWarsLens,
  formatWarsTooltipSummary
} from "./diplomatic-lenses-data";
import { Politics } from "./politics";
import { Stability } from "./stability";
import { noFinance, type State } from "./states-generator";

function setupDiplomaticLensWorld() {
  (globalThis as { seed?: string }).seed = "test-dip-lens";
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
    state: new Uint16Array([1, 2, 3, 0]),
    province: new Uint16Array([1, 2, 3, 0]),
    pop: new Float32Array([60, 45, 30, 5]),
    development: new Float32Array([65, 50, 35, 10]),
    culture: new Uint16Array([1, 1, 2, 1]),
    religion: new Uint16Array([1, 1, 2, 1]),
    burg: new Uint16Array([1, 2, 3, 0])
  };

  const burgs: any[] = [
    { i: 0 },
    { i: 1, name: "CapValoria", cell: 0, x: 100, y: 120, state: 1, capital: 1, population: 40 },
    { i: 2, name: "CapOakhaven", cell: 1, x: 320, y: 140, state: 2, capital: 1, population: 25 },
    { i: 3, name: "CapKhora", cell: 2, x: 640, y: 200, state: 3, capital: 1, population: 20 }
  ];

  const provinces: any[] = [
    { i: 0 },
    { i: 1, state: 1, name: "Valoris", burg: 1, pole: [100, 120], rural: 60, urban: 40 },
    { i: 2, state: 2, name: "Oaks", burg: 2, pole: [320, 140], rural: 45, urban: 25 },
    { i: 3, state: 3, name: "Khor", burg: 3, pole: [640, 200], rural: 30, urban: 20 }
  ];

  const baseFinance = noFinance();
  const makeState = (i: number, name: string, color: string, army: number, rural: number, urban: number): State =>
    ({
      i,
      name,
      fullName: `Realm of ${name}`,
      form: "Monarchy",
      formName: "Kingdom",
      color,
      culture: i === 3 ? 2 : 1,
      capital: i,
      center: i - 1,
      provinces: [i],
      neighbors: [1, 2, 3].filter(id => id !== i),
      diplomacy: [
        "",
        i === 1 ? "x" : i === 2 ? "Vassal" : "Rival",
        i === 2 ? "x" : i === 1 ? "Suzerain" : "Neutral",
        i === 3 ? "x" : i === 1 ? "Rival" : "Neutral"
      ],
      rural,
      urban,
      military: [{ a: army, u: { infantry: army } }],
      economy: { ...baseFinance, treasuryReserve: 400, budget: { ...baseFinance.budget, court: 20, military: 20 } },
      politics: {
        constitution: {
          executive: "hereditary_monarch",
          legislature: "advisory_estates",
          judiciary: "ruler_prerogative",
          franchise: "landed",
          structure: "unitary"
        },
        privileges: [],
        culturalPolicy: "kin_preference"
      }
    }) as any;

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    states: [
      {
        i: 0,
        name: "Neutrals",
        diplomacy: [],
        economy: { ...baseFinance, simCycle: 4, simMonths: 24 },
        worldDiplomacy: {
          editMode: "simulation",
          treaties: [
            {
              id: "tr_1",
              kind: "defensive_pact",
              fromStateId: 1,
              toStateId: 2,
              signedCycle: 1,
              durationMonths: 60,
              remainingMonths: 48
            }
          ],
          blocs: [
            {
              id: "bloc_1",
              name: "Solar Concord",
              kind: "defensive_league",
              leaderId: 1,
              memberIds: [1, 2],
              createdCycle: 1,
              cohesion: 82,
              color: "#2563eb"
            },
            {
              id: "bloc_coalition",
              name: "Anti-Valoria Coalition",
              kind: "coalition",
              leaderId: 3,
              memberIds: [3],
              createdCycle: 4,
              cohesion: 75,
              targetStateId: 1,
              color: "#dc2626"
            }
          ],
          wars: [
            {
              id: "war_1",
              name: "Khoran Border War",
              casusBelli: "conquest",
              attackerLeaderId: 1,
              defenderLeaderId: 3,
              attackers: [1, 2],
              defenders: [3],
              startedCycle: 3,
              warscore: 28,
              occupiedProvinces: { 3: 1 },
              attackerCasualties: 1200,
              defenderCasualties: 2400,
              attackerPersonnelCasualties: 2400,
              defenderPersonnelCasualties: 4800,
              battles: 3
            }
          ],
          crises: [
            {
              id: "crisis_1",
              name: "Khoran Flashpoint",
              kind: "border_flashpoint",
              aggressorId: 1,
              defenderId: 3,
              startedCycle: 4,
              tension: 72,
              aggressorBackers: [2],
              defenderBackers: [],
              abstained: []
            }
          ],
          log: [],
          worldHistory: [],
          cycle: 4,
          nextTreatySeq: 2,
          nextBlocSeq: 3,
          nextWarSeq: 2,
          nextCrisisSeq: 2,
          allowAiWars: true,
          allowBorderChanges: true
        }
      },
      {
        ...makeState(1, "Valoria", "#2563eb", 120, 90, 50),
        diplomacyMeta: {
          opinionOverrides: { 2: 68, 3: -65 },
          trust: { 2: 40, 3: -30 },
          infamy: 42,
          warExhaustion: 14,
          blocId: "bloc_1",
          diplomaticCapacityBonus: 1,
          aiPersonality: "expansionist"
        }
      },
      {
        ...makeState(2, "Oakhaven", "#059669", 70, 60, 30),
        diplomacyMeta: {
          opinionOverrides: { 1: 65, 3: -10 },
          trust: { 1: 35, 3: 0 },
          subjectTier: "vassal",
          tributeRate: 0.12,
          blocId: "bloc_1",
          infamy: 6,
          warExhaustion: 8
        }
      },
      {
        ...makeState(3, "Khora", "#dc2626", 55, 50, 20),
        diplomacyMeta: {
          opinionOverrides: { 1: -70, 2: -15 },
          trust: { 1: -45, 2: -5 },
          blocId: "bloc_coalition",
          infamy: 18,
          warExhaustion: 32
        }
      }
    ],
    cultures: [
      { i: 0, name: "Wild", origins: [], type: "Generic" },
      { i: 1, name: "Solaric", origins: [], type: "Generic" },
      { i: 2, name: "Khoran", origins: [], type: "Nomadic" }
    ],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old Gods" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([]);
  vi.spyOn(Stability, "get").mockReturnValue({ stability: 0.65 } as any);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 100,
    urbanPeople: 35,
    rural: 65,
    manufacturing: 60,
    trade: 50,
    product: 200,
    taxes: 15,
    prosperity: 0.5,
    strata: {
      gini: 0.3,
      eliteToPeasantRatio: 3,
      stapleAffordability: 0.8,
      bankingLiquidity: 35,
      strata: {
        elites: { id: "elites", people: 5, income: 60, wage: 12, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 15, income: 55, wage: 3.6, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 30, income: 65, wage: 2.1, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 50, income: 70, wage: 1.4, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);

  Politics.clearCache();
}

describe("Diplomatic Map Lenses Data", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupDiplomaticLensWorld();
  });

  it("computes power blocs and subject spheres with legend counts", () => {
    const blocs = computePowerBlocsLens();
    expect(blocs.regions.get(1)?.blocName).toBe("Solar Concord");
    expect(blocs.regions.get(1)?.isLeader).toBe(true);
    expect(blocs.regions.get(2)?.overlordName).toBe("Realm of Valoria");
    expect(blocs.regions.get(2)?.subjectTierLabel).toBe("Vassal");
    expect(blocs.legendItems.some(item => item.label === "Solar Concord" && item.count === 2)).toBe(true);
    expect(blocs.cellKey(0)).toBe(1);
    expect(blocs.cellKey(3)).toBe(0);
  });

  it("computes Great Powers, infamy, and coalition targets", () => {
    const infamy = computeInfamyLens();
    const valoria = infamy.regions.get(1)!;
    const khora = infamy.regions.get(3)!;
    expect(infamy.greatPowerCount).toBeGreaterThanOrEqual(1);
    expect(infamy.maxInfamy).toBe(42);
    expect(infamy.coalitionTargetCount).toBe(1);
    expect(valoria.infamy).toBe(42);
    expect(valoria.coalitionCount).toBe(1);
    expect(khora.threatScore).toBeGreaterThan(0);
  });

  it("computes active wars, occupied provinces, and front arcs", () => {
    const wars = computeWarsLens();
    expect(wars.activeWarCount).toBe(1);
    expect(wars.occupiedProvinceCount).toBe(1);
    expect(wars.regions.get(1)?.status).toBe("attacker");
    expect(wars.regions.get(1)?.casualties).toBe(3600);
    expect(wars.regions.get(1)?.personnelCasualties).toBe(7200);
    expect(formatWarsTooltipSummary(wars.regions.get(1)!)).toContain("units /");
    expect(formatWarsTooltipSummary(wars.regions.get(1)!)).toContain("personnel");
    expect(wars.regions.get(3)?.status).toBe("occupied");
    expect(wars.regions.get(3)?.occupierName).toBe("Realm of Valoria");
    expect(wars.warArcs).toHaveLength(1);
    expect(wars.warArcs[0].warName).toBe("Khoran Border War");
    expect(formatWarsTooltipSummary(wars.regions.get(3)!)).toContain("Occupied by Realm of Valoria");
  });

  it("computes bilateral opinion lens relative to a selected focus state", () => {
    const op = computeOpinionLens(1);
    expect(op.focusStateId).toBe(1);
    expect(op.focusStateName).toBe("Realm of Valoria");
    expect(op.regions.get(1)?.isSelf).toBe(true);
    expect(op.regions.get(2)?.opinion).toBeGreaterThan(40);
    expect(op.regions.get(2)?.treatyLabels.length).toBeGreaterThan(0);
    expect(op.regions.get(3)?.opinion).toBeLessThan(-30);
    expect(op.selectableStates).toHaveLength(3);
  });
});
