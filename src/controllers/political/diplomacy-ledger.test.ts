// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Politics } from "@/model/political/politics";
import { Stability } from "@/model/political/stability";
import { noFinance } from "@/model/political/states-generator";
import { Dialog } from "@/ui/dialog/dialog";
import {
  buildDiplomacyLedgerCsv,
  buildDiplomacyLedgerData,
  buildDiplomacyLedgerPdfDocument,
  DiplomacyLedger
} from "./diplomacy-ledger";

function setupDiplomacyLedgerWorld() {
  (globalThis as { seed?: string }).seed = "test-dip-ledger";
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] }
    }
  } as any;

  const cells = {
    i: new Uint32Array([0, 1, 2]),
    state: new Uint16Array([1, 2, 3]),
    province: new Uint16Array([1, 2, 3]),
    pop: new Float32Array([60, 40, 35]),
    development: new Float32Array([60, 45, 40]),
    culture: new Uint16Array([1, 1, 2]),
    religion: new Uint16Array([1, 1, 2]),
    burg: new Uint16Array([1, 2, 3])
  };

  const burgs: any[] = [
    { i: 0 },
    { i: 1, name: "Aurelia", cell: 0, x: 100, y: 100, state: 1, capital: 1, population: 40 },
    { i: 2, name: "Brampton", cell: 1, x: 250, y: 120, state: 2, capital: 1, population: 25 },
    { i: 3, name: "Korin", cell: 2, x: 450, y: 140, state: 3, capital: 1, population: 20 }
  ];

  const provinces: any[] = [
    { i: 0 },
    { i: 1, state: 1, name: "Heartland", burg: 1, pole: [100, 100], rural: 60, urban: 40 },
    { i: 2, state: 2, name: "Lowlands", burg: 2, pole: [250, 120], rural: 40, urban: 25 },
    { i: 3, state: 3, name: "Highlands", burg: 3, pole: [450, 140], rural: 35, urban: 20 }
  ];

  const baseFinance = noFinance();
  const makeState = (i: number, name: string, color: string, army: number) => ({
    i,
    name,
    fullName: `Kingdom of ${name}`,
    form: "Monarchy",
    formName: "Kingdom",
    color,
    culture: i === 3 ? 2 : 1,
    capital: i,
    provinces: [i],
    neighbors: [1, 2, 3].filter(id => id !== i),
    rural: 60,
    urban: 30,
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
      privileges: []
    },
    diplomacy: [
      "",
      i === 1 ? "x" : i === 2 ? "Vassal" : "Rival",
      i === 2 ? "x" : i === 1 ? "Suzerain" : "Neutral",
      i === 3 ? "x" : i === 1 ? "Rival" : "Neutral"
    ]
  });

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    states: [
      {
        i: 0,
        name: "Neutrals",
        diplomacy: [],
        economy: { ...baseFinance, simCycle: 5, simMonths: 30 },
        worldDiplomacy: {
          editMode: "simulation",
          treaties: [
            {
              id: "tr_1",
              kind: "defensive_pact",
              fromStateId: 1,
              toStateId: 2,
              signedCycle: 2,
              durationMonths: 60,
              remainingMonths: 42
            }
          ],
          blocs: [
            {
              id: "bloc_1",
              name: "Aurelian League",
              kind: "defensive_league",
              leaderId: 1,
              memberIds: [1, 2],
              createdCycle: 2,
              cohesion: 84,
              color: "#d4af37"
            },
            {
              id: "bloc_coalition",
              name: "Korin Containment Coalition",
              kind: "coalition",
              leaderId: 3,
              memberIds: [3],
              createdCycle: 4,
              cohesion: 70,
              targetStateId: 1,
              color: "#dc2626"
            }
          ],
          wars: [
            {
              id: "war_1",
              name: "Aurelia-Korin War",
              casusBelli: "conquest",
              attackerLeaderId: 1,
              defenderLeaderId: 3,
              attackers: [1, 2],
              defenders: [3],
              startedCycle: 4,
              warscore: 35,
              occupiedProvinces: { 3: 1 },
              attackerCasualties: 900,
              defenderCasualties: 1800,
              attackerPersonnelCasualties: 2400,
              defenderPersonnelCasualties: 4200,
              attackerUnitCasualties: { infantry: 700, artillery: 200 },
              defenderUnitCasualties: { infantry: 1500, artillery: 300 },
              battles: 2
            }
          ],
          crises: [
            {
              id: "crisis_1",
              name: "Highland Succession",
              kind: "succession_crisis",
              aggressorId: 1,
              defenderId: 3,
              startedCycle: 5,
              tension: 65,
              aggressorBackers: [2],
              defenderBackers: [],
              abstained: []
            }
          ],
          warHistory: [
            {
              id: "wh_1",
              warId: "war_old",
              name: "First Aurelian Reclamation",
              casusBelli: "reclamation",
              attackerLeaderId: 1,
              defenderLeaderId: 3,
              attackers: [1],
              defenders: [3],
              attackerNames: ["Kingdom of Aurelia"],
              defenderNames: ["Kingdom of Korin"],
              startedCycle: 1,
              endedCycle: 3,
              outcome: "attackers",
              victorLeaderId: 1,
              victorName: "Kingdom of Aurelia",
              finalWarscore: 72,
              attackerCasualties: 500,
              defenderCasualties: 1100,
              attackerPersonnelCasualties: 1200,
              defenderPersonnelCasualties: 2300,
              attackerUnitCasualties: { infantry: 400, artillery: 100 },
              defenderUnitCasualties: { infantry: 950, artillery: 150 },
              battles: 3,
              conquests: [
                {
                  provinceId: 3,
                  provinceName: "Lowlands Reach",
                  fromStateId: 3,
                  fromStateName: "Kingdom of Korin",
                  toStateId: 1,
                  toStateName: "Kingdom of Aurelia"
                }
              ],
              termsSummary: ["Ceded Lowlands Reach", "War Reparations"],
              summary: "Kingdom of Aurelia prevailed in First Aurelian Reclamation (Lowlands Reach ceded)"
            }
          ],
          crisisHistory: [
            {
              id: "ch_1",
              crisisId: "crisis_old",
              name: "Congress of Korin",
              kind: "border_flashpoint",
              aggressorId: 1,
              defenderId: 3,
              aggressorName: "Kingdom of Aurelia",
              defenderName: "Kingdom of Korin",
              targetProvinceId: 3,
              targetProvinceName: "Lowlands Reach",
              startedCycle: 2,
              resolvedCycle: 3,
              peakTension: 80,
              aggressorBackers: [1, 2],
              defenderBackers: [3],
              abstained: [],
              aggressorBackerNames: ["Kingdom of Aurelia", "Kingdom of Brampton"],
              defenderBackerNames: ["Kingdom of Korin"],
              outcome: "yield_demand",
              summary: "Korin yielded to Congress demands in Congress of Korin"
            }
          ],
          log: [
            { id: "log_1", cycle: 5, kind: "war_declared", actorId: 1, targetId: 3, summary: "Offensive launched" }
          ],
          worldHistory: [
            {
              cycle: 2,
              avgInfamy: 10,
              avgWarExhaustion: 4,
              activeWars: 0,
              activeCrises: 0,
              blocCount: 1,
              treatyCount: 1
            },
            {
              cycle: 5,
              avgInfamy: 22,
              avgWarExhaustion: 14,
              activeWars: 1,
              activeCrises: 1,
              blocCount: 1,
              treatyCount: 1
            }
          ],
          cycle: 5,
          nextTreatySeq: 2,
          nextBlocSeq: 2,
          nextWarSeq: 2,
          nextCrisisSeq: 2,
          allowAiWars: true,
          allowBorderChanges: true
        }
      },
      {
        ...makeState(1, "Aurelia", "#d4af37", 100),
        diplomacyMeta: {
          infamy: 36,
          warExhaustion: 12,
          blocId: "bloc_1",
          opinionOverrides: { 2: 65, 3: -60 },
          trust: {}
        }
      },
      {
        ...makeState(2, "Brampton", "#2563eb", 120),
        diplomacyMeta: {
          subjectTier: "vassal",
          tributeRate: 0.12,
          blocId: "bloc_1",
          independenceSupporters: [3],
          infamy: 5,
          warExhaustion: 8,
          opinionOverrides: { 1: -10, 3: 10 },
          trust: {}
        }
      },
      {
        ...makeState(3, "Korin", "#dc2626", 55),
        diplomacyMeta: { infamy: 25, warExhaustion: 22, opinionOverrides: { 1: -65, 2: 15 }, trust: {} }
      }
    ],
    cultures: [
      { i: 0, name: "Wild", origins: [], type: "Generic" },
      { i: 1, name: "Solar", origins: [], type: "Generic" },
      { i: 2, name: "Highland", origins: [], type: "Nomadic" }
    ],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([]);
  vi.spyOn(Stability, "get").mockReturnValue({ stability: 0.68 } as any);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 100,
    urbanPeople: 35,
    rural: 65,
    manufacturing: 60,
    trade: 50,
    product: 220,
    taxes: 18,
    prosperity: 0.52,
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

describe("Global Diplomacy Ledger", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupDiplomacyLedgerWorld();
  });

  it("builds rankings, power blocs, subjects, active wars, crises, logs, and world trends", () => {
    const data = buildDiplomacyLedgerData();
    expect(data.stateCount).toBe(3);
    expect(data.greatPowerCount).toBeGreaterThanOrEqual(1);
    expect(data.blocCount).toBe(2);
    expect(data.blocCount).toBe(data.blocs.length);
    expect(data.treatyCount).toBe(1);
    expect(data.subjectCount).toBe(1);
    expect(data.activeWarCount).toBe(1);
    expect(data.concludedWarCount).toBe(1);
    expect(data.activeCrisisCount).toBe(1);
    expect(data.recordedCrisisCount).toBe(1);
    expect(data.blocs[0].name).toBe("Aurelian League");
    expect(data.subjects[0].rebellious).toBe(true);
    expect(data.wars[0].name).toBe("Aurelia-Korin War");
    expect(data.warHistory[0].name).toBe("First Aurelian Reclamation");
    expect(data.crises[0].name).toBe("Highland Succession");
    expect(data.crisisHistory[0].name).toBe("Congress of Korin");
    expect(data.log).toHaveLength(1);
    expect(data.trends).toHaveLength(2);
  });

  it("exports CSV across tabs and generates a Landscape PDF report", () => {
    const data = buildDiplomacyLedgerData();
    const gpCsv = buildDiplomacyLedgerCsv(data, "greatPowers");
    const blocsCsv = buildDiplomacyLedgerCsv(data, "blocs");
    const subjectsCsv = buildDiplomacyLedgerCsv(data, "subjects");
    const warsCsv = buildDiplomacyLedgerCsv(data, "wars");
    const crisesCsv = buildDiplomacyLedgerCsv(data, "crises");

    expect(gpCsv).toContain("Kingdom of Aurelia");
    expect(blocsCsv).toContain("Aurelian League");
    expect(subjectsCsv).toContain("Kingdom of Brampton");
    expect(warsCsv).toContain("Aurelia-Korin War");
    expect(warsCsv).toContain("First Aurelian Reclamation");
    expect(warsCsv).toContain("Lowlands Reach");
    expect(warsCsv).toContain("Casualties (Units)");
    expect(warsCsv).toContain("Casualties (Personnel)");
    expect(warsCsv).toContain("Unit Losses");
    expect(warsCsv).toContain("2700");
    expect(warsCsv).toContain("6600");
    expect(warsCsv).toContain("artillery");
    expect(crisesCsv).toContain("Highland Succession");
    expect(crisesCsv).toContain("Congress of Korin");

    const pdf = buildDiplomacyLedgerPdfDocument(data);
    expect(pdf.orientation).toBe("landscape");
    expect(pdf.blocks.some(b => b.type === "sparklines")).toBe(true);
    expect(pdf.blocks.some(b => b.type === "table")).toBe(true);
    const pdfJson = JSON.stringify(pdf);
    expect(pdfJson).toContain("Power Blocs & Anti-Hegemonic Coalitions");
    expect(pdfJson).toContain("Active Bilateral Treaties");
    expect(pdfJson).toContain("Subject Realms & Liberty Desire");
    expect(pdfJson).toContain("Active Wars & Territorial Fronts");
    expect(pdfJson).toContain("War & Conquest History");
    expect(pdfJson).toContain("First Aurelian Reclamation");
    expect(pdfJson).toContain("units /");
    expect(pdfJson).toContain("personnel");
    expect(pdfJson).toContain("Recorded Great Power Congresses & Crises");
    expect(pdfJson).toContain("Congress of Korin");
    expect(pdfJson).toContain("Diplomatic Chronicle");
    expect(pdfJson).toContain("World Diplomatic History by Cycle");
  });

  it("mounts #diplomacyLedger into #dialogs and switches tabs", () => {
    document.body.innerHTML = `<div id="dialogs"></div>`;
    const destroySpy = vi.spyOn(Dialog, "destroy").mockImplementation(() => {});
    const openSpy = vi.spyOn(Dialog, "open").mockImplementation(() => {});

    DiplomacyLedger.open();

    expect(destroySpy).toHaveBeenCalledWith("diplomacyLedger");
    const host = document.getElementById("diplomacyLedger");
    expect(host).not.toBeNull();
    expect(host?.querySelector("style")?.textContent).toContain(
      "#diplomacyLedger > div { width: 100%; max-width: 100%; min-width: 0; }"
    );
    expect(document.getElementById("diplomacyLedgerBar")).not.toBeNull();
    expect(document.getElementById("diplomacyLedgerKpis")).not.toBeNull();
    expect(document.getElementById("diplomacyLedgerTabs")).not.toBeNull();
    expect(document.getElementById("diplomacyLedgerBody")?.textContent).toContain("Kingdom of Aurelia");

    document.querySelector<HTMLButtonElement>('[data-dl-tab="wars"]')?.click();
    const warsBody = document.getElementById("diplomacyLedgerBody")?.textContent || "";
    expect(warsBody).toContain("Aurelia-Korin War");
    expect(warsBody).toContain("First Aurelian Reclamation");
    expect(warsBody).toContain("Lowlands Reach");
    expect(warsBody).toContain("units");
    expect(warsBody).toContain("personnel");

    document.querySelector<HTMLButtonElement>('[data-dl-tab="crises"]')?.click();
    const crisesBody = document.getElementById("diplomacyLedgerBody")?.textContent || "";
    expect(crisesBody).toContain("Highland Succession");
    expect(crisesBody).toContain("Congress of Korin");

    expect(openSpy).toHaveBeenCalledWith(
      "diplomacyLedger",
      expect.objectContaining({ title: "Global Diplomacy Ledger", resizable: true })
    );
  });
});
