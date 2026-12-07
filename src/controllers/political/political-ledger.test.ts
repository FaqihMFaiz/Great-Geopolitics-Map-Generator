// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Politics } from "@/model/political/politics";
import { Stability } from "@/model/political/stability";
import { noFinance } from "@/model/political/states-generator";
import { Dialog } from "@/ui/dialog/dialog";
import {
  buildPoliticalLedgerCsv,
  buildPoliticalLedgerData,
  buildPoliticalLedgerPdfDocument,
  PoliticalLedger
} from "./political-ledger";

function setupLedgerWorld() {
  (globalThis as { seed?: string }).seed = "test-pol-ledger";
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
    state: new Uint16Array([1, 1, 2]),
    province: new Uint16Array([1, 2, 3]),
    pop: new Float32Array([50, 40, 60]),
    development: new Float32Array([50, 35, 65]),
    culture: new Uint16Array([1, 2, 1]),
    religion: new Uint16Array([1, 2, 1]),
    burg: new Uint16Array([1, 2, 3])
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
    { i: 3, state: 2, name: "CapProv2", burg: 3, pole: [400, 50], rural: 60, urban: 35 }
  ];

  const baseFinance = noFinance();
  const states: any[] = [
    {
      i: 0,
      name: "Neutrals",
      diplomacy: [],
      economy: { ...baseFinance, simCycle: 3, simMonths: 18 },
      politics: {
        constitution: {
          executive: "hereditary_monarch",
          legislature: "none",
          judiciary: "ruler_prerogative",
          franchise: "none",
          structure: "unitary"
        },
        privileges: [],
        allowSecessions: true,
        politicalLog: [{ cycle: 3, stateId: 1, kind: "crisis", headline: "Bread Riots", detail: "Shortage" }],
        worldHistory: [
          { cycle: 1, avgLegitimacy: 64, avgUnrest: 28, activeCrises: 0, stateCount: 2, secessionsTotal: 0 },
          { cycle: 3, avgLegitimacy: 56, avgUnrest: 38, activeCrises: 1, stateCount: 2, secessionsTotal: 0 }
        ]
      }
    },
    {
      i: 1,
      name: "Aurelia",
      fullName: "Kingdom of Aurelia",
      form: "Monarchy",
      formName: "Kingdom",
      color: "#d4af37",
      culture: 1,
      capital: 1,
      provinces: [1, 2],
      rural: 90,
      urban: 45,
      military: [{ a: 80, u: { infantry: 80 } }],
      economy: { ...baseFinance, budget: { ...baseFinance.budget, court: 20, military: 20 } },
      politics: {
        constitution: {
          executive: "hereditary_monarch",
          legislature: "advisory_estates",
          judiciary: "ruler_prerogative",
          franchise: "landed",
          structure: "unitary"
        },
        privileges: [],
        culturalPolicy: "kin_preference",
        provinceSeparatism: { 2: 52 },
        ruler: { name: "Alden", title: "King", dynasty: "House Solis", age: 38, traits: [], tenureMonths: 60 },
        activeCrisis: {
          type: "bread_riots",
          label: "Bread Riots & Jacquerie",
          monthsRemaining: 8,
          severity: 0.6,
          legitimacyDrag: 12,
          outputPenalty: 0.12,
          estate: "peasantry"
        }
      }
    },
    {
      i: 2,
      name: "Valen",
      fullName: "Grand Duchy of Valen",
      form: "Monarchy",
      formName: "Grand Duchy",
      color: "#3b82f6",
      culture: 1,
      capital: 3,
      provinces: [3],
      rural: 60,
      urban: 35,
      military: [{ a: 60, u: { infantry: 60 } }],
      economy: { ...baseFinance, budget: { ...baseFinance.budget, court: 20, military: 20 } },
      politics: {
        constitution: {
          executive: "hereditary_monarch",
          legislature: "parliamentary",
          judiciary: "independent",
          franchise: "wealth",
          structure: "federal"
        },
        privileges: [],
        culturalPolicy: "pluralist",
        ruler: { name: "Lyra", title: "Grand Duchess", dynasty: "House Solis", age: 31, traits: [], tenureMonths: 24 }
      }
    }
  ];

  globalThis.pack = {
    deals: [[1]],
    cells,
    burgs,
    provinces,
    states,
    cultures: [
      { i: 0, name: "Wild", origins: [] },
      { i: 1, name: "Solar", origins: [] },
      { i: 2, name: "Nomad", origins: [] }
    ],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Old" }]
  } as any;

  vi.spyOn(Corruption, "getProvinces").mockReturnValue([
    { id: 1, burg: burgs[1], people: 80, share: 0.55, diversity: 0, remoteness: 0, factor: 1 },
    { id: 2, burg: burgs[2], people: 55, share: 0.45, diversity: 0.5, remoteness: 0.7, factor: 1.4 }
  ]);
  vi.spyOn(Stability, "get").mockReturnValue({ stability: 0.62 } as any);
  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 100,
    urbanPeople: 35,
    rural: 65,
    manufacturing: 60,
    trade: 50,
    product: 200,
    taxes: 15,
    prosperity: 0.48,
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

describe("Global Political Ledger", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupLedgerWorld();
  });

  it("builds states, shared dynasties, active crises, hotspots, logs, and trends", () => {
    const data = buildPoliticalLedgerData();
    expect(data.stateCount).toBe(2);
    expect(data.sharedDynastyCount).toBe(1);
    expect(data.dynasties[0].dynasty).toBe("House Solis");
    expect(data.dynasties[0].count).toBe(2);
    expect(data.crises).toHaveLength(1);
    expect(data.crises[0].stateId).toBe(1);
    expect(data.hotspots.some(h => h.name === "Frontier" && h.separatism === 52)).toBe(true);
    expect(data.log).toHaveLength(1);
    expect(data.trends).toHaveLength(2);
  });

  it("exports CSV across tabs and generates a Landscape PDF report", () => {
    const data = buildPoliticalLedgerData();
    const regimesCsv = buildPoliticalLedgerCsv(data, "regimes");
    const dynastiesCsv = buildPoliticalLedgerCsv(data, "dynasties");
    const crisesCsv = buildPoliticalLedgerCsv(data, "crises");

    expect(regimesCsv).toContain("Kingdom of Aurelia");
    expect(dynastiesCsv).toContain("House Solis");
    expect(crisesCsv).toContain("Frontier");

    const pdf = buildPoliticalLedgerPdfDocument(data);
    expect(pdf.orientation).toBe("landscape");
    expect(pdf.blocks.some(b => b.type === "sparklines")).toBe(true);
    expect(pdf.blocks.some(b => b.type === "table")).toBe(true);
    const pdfJson = JSON.stringify(pdf);
    expect(pdfJson).toContain("Factions, Estates & Administration");
    expect(pdfJson).toContain("Rulers, Dynasties & Succession");
    expect(pdfJson).toContain("Ruling Houses & Shared Dynasties");
    expect(pdfJson).toContain("Active Political & Succession Crises");
    expect(pdfJson).toContain("Provincial Separatism & Unrest Flashpoints");
    expect(pdfJson).toContain("World Political Chronicle");
    expect(pdfJson).toContain("World Political History by Cycle");
  });

  it("mounts #politicalLedger into #dialogs and opens the dialog", () => {
    document.body.innerHTML = `<div id="dialogs"></div>`;
    const destroySpy = vi.spyOn(Dialog, "destroy").mockImplementation(() => {});
    const openSpy = vi.spyOn(Dialog, "open").mockImplementation(() => {});

    PoliticalLedger.open();

    expect(destroySpy).toHaveBeenCalledWith("politicalLedger");
    const host = document.getElementById("politicalLedger");
    expect(host).not.toBeNull();
    expect(document.getElementById("politicalLedgerBar")).not.toBeNull();
    expect(document.getElementById("politicalLedgerKpis")).not.toBeNull();
    expect(document.getElementById("politicalLedgerTabs")).not.toBeNull();
    expect(document.getElementById("politicalLedgerBody")?.textContent).toContain("Kingdom of Aurelia");
    expect(openSpy).toHaveBeenCalledWith(
      "politicalLedger",
      expect.objectContaining({ title: "Global Political Ledger", resizable: true })
    );
  });
});
