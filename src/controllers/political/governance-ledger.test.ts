// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import { Regions } from "@/model/political/regions";
import { noFinance, type State } from "@/model/political/states-generator";
import { Dialog } from "@/ui/dialog/dialog";
import {
  buildGovernanceLedgerCsv,
  buildGovernanceLedgerData,
  buildGovernanceLedgerPdfDocument,
  GovernanceLedger
} from "./governance-ledger";

function setupGovernanceLedgerWorld() {
  (globalThis as { seed?: string }).seed = "gov-ledger-test";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Val", getState: () => "Valoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.3, density: 1 } } },
      military: { units: [{ name: "Infantry", power: 1 }] }
    }
  } as unknown as typeof options;

  const cells = {
    i: new Uint32Array([0, 1, 2]),
    c: [[1], [0], []],
    state: new Uint16Array([1, 1, 2]),
    province: new Uint16Array([1, 2, 3]),
    pop: new Float32Array([65, 45, 30]),
    development: new Float32Array([60, 40, 50]),
    culture: new Uint16Array([1, 2, 2]),
    religion: new Uint16Array([1, 1, 1]),
    burg: new Uint16Array([1, 2, 3]),
    f: new Uint16Array([1, 1, 1]),
    h: new Uint8Array([30, 30, 30]),
    area: new Uint16Array([100, 100, 100]),
    p: [
      [100, 100],
      [260, 120],
      [480, 160]
    ]
  };

  const burgs = [
    { i: 0 },
    { i: 1, name: "Aurelia", cell: 0, x: 100, y: 100, state: 1, culture: 1, population: 40, capital: 1 },
    { i: 2, name: "Marchia", cell: 1, x: 260, y: 120, state: 1, culture: 2, population: 20, capital: 0 },
    { i: 3, name: "Vassalia", cell: 2, x: 480, y: 160, state: 2, culture: 2, population: 18, capital: 1 }
  ];

  const provinces = [
    { i: 0 },
    {
      i: 1,
      state: 1,
      name: "Heartland",
      fullName: "Heartland",
      burg: 1,
      center: 0,
      pole: [100, 100],
      status: "crown_core",
      autonomy: 5,
      charters: []
    },
    {
      i: 2,
      state: 1,
      name: "Borderland",
      fullName: "Borderland",
      burg: 2,
      center: 1,
      pole: [260, 120],
      status: "frontier_march",
      autonomy: 48,
      charters: ["martial_law"]
    },
    {
      i: 3,
      state: 2,
      name: "Subjectia",
      fullName: "Subjectia",
      burg: 3,
      center: 2,
      pole: [480, 160],
      status: "crown_core",
      autonomy: 10,
      charters: []
    }
  ];

  const baseFinance = noFinance();
  const s1: State = {
    i: 1,
    name: "Aurelia",
    fullName: "Empire of Aurelia",
    form: "Monarchy",
    formName: "Empire",
    color: "#6d7cc7",
    culture: 1,
    capital: 1,
    provinces: [1, 2],
    neighbors: [2],
    rural: 110,
    urban: 45,
    military: [{ a: 20, u: { Infantry: 20 } }],
    economy: { ...baseFinance, treasuryReserve: 450, budget: { ...baseFinance.budget, court: 20, military: 20 } },
    politics: {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "advisory_estates",
        judiciary: "ruler_prerogative",
        franchise: "landed",
        structure: "unitary"
      },
      privileges: [],
      activeBill: {
        category: "taxation",
        targetLawId: "commercial_excise",
        progress: 55,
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
          provinceIds: [1],
          directive: "balanced",
          isCapitalRegion: true,
          governor: {
            name: "Lyra",
            title: "Chancellor",
            estate: "nobility",
            skill: 4,
            loyalty: 82,
            trait: "administrator",
            age: 41,
            tenureMonths: 10
          }
        },
        {
          id: "mr_2",
          name: "Outer March",
          color: "#d16b5d",
          seatProvinceId: 2,
          provinceIds: [2],
          directive: "frontier_defense",
          isCapitalRegion: false,
          governor: {
            name: "Kaelen",
            title: "Warden",
            estate: "military",
            skill: 3,
            loyalty: 20,
            trait: "ambitious_viceroy",
            age: 37,
            tenureMonths: 18
          }
        }
      ]
    },
    diplomacy: ["", "x", "Suzerain"]
  } as unknown as State;

  const s2: State = {
    i: 2,
    name: "Vassalia",
    fullName: "Duchy of Vassalia",
    form: "Monarchy",
    formName: "Duchy",
    color: "#4c9f8b",
    culture: 2,
    capital: 3,
    provinces: [3],
    neighbors: [1],
    rural: 30,
    urban: 18,
    military: [{ a: 8, u: { Infantry: 8 } }],
    economy: { ...baseFinance, treasuryReserve: 140, budget: { ...baseFinance.budget, court: 10, military: 10 } },
    politics: {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "feudal"
      },
      privileges: []
    },
    diplomacy: ["", "Vassal", "x"],
    diplomacyMeta: {
      subjectTier: "vassal",
      tributeRate: 0.15,
      integration: {
        overlordId: 1,
        progress: 42,
        monthlyRate: 4,
        startedCycle: 1
      }
    }
  } as unknown as State;

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    states: [
      {
        i: 0,
        name: "Neutrals",
        diplomacy: [],
        economy: { ...baseFinance, simCycle: 6, simMonths: 36 },
        worldDiplomacy: { cycle: 6 }
      } as unknown as State,
      s1,
      s2
    ],
    cultures: [{ i: 0 }, { i: 1, name: "Aurelian" }, { i: 2, name: "Vassalian" }],
    religions: [{ i: 0 }, { i: 1, name: "Solaris" }],
    markets: []
  } as unknown as typeof pack;

  globalThis.grid = {
    cells: { i: new Uint32Array([0, 1, 2]), temp: new Int8Array([15, 15, 15]) }
  } as unknown as typeof grid;
  Politics.clearCache();
  Regions.backfillState(s2);

  document.body.innerHTML = `<div id="dialogs"></div><svg id="map"><g id="viewbox"><g id="borders"></g><g id="labels"></g></g></svg><div id="optionsContainer"></div>`;
}

describe("Global Laws & Governance Ledger", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupGovernanceLedgerWorld();
  });

  it("builds comprehensive governance ledger data and exports valid CSV/PDF payloads for all tabs", () => {
    const data = buildGovernanceLedgerData();

    expect(data.stateCount).toBe(2);
    expect(data.provinceCount).toBe(3);
    expect(data.activeBillCount).toBe(1);
    expect(data.disloyalGovernorCount).toBe(1);
    expect(data.activeIntegrationCount).toBe(1);
    expect(data.integrations[0].subjectName).toBe("Duchy of Vassalia");
    expect(data.integrations[0].progress).toBe(42);

    const lawsCsv = buildGovernanceLedgerCsv(data, "laws");
    const autoCsv = buildGovernanceLedgerCsv(data, "autonomy");
    const regCsv = buildGovernanceLedgerCsv(data, "regions");
    const adminCsv = buildGovernanceLedgerCsv(data, "admin");

    expect(lawsCsv).toContain("Empire of Aurelia");
    expect(autoCsv).toContain("Borderland");
    expect(regCsv).toContain("Outer March");
    expect(adminCsv).toContain("Duchy of Vassalia");

    const pdfDoc = buildGovernanceLedgerPdfDocument(data);
    expect(pdfDoc.orientation).toBe("landscape");
    expect(pdfDoc.blocks.length).toBeGreaterThanOrEqual(4);
  });

  it("renders all 4 ledger tabs, supports search/filter/toggles and inline bill/integration actions", () => {
    GovernanceLedger.open("laws");
    const host = document.getElementById("governanceLedger")!;
    expect(host).toBeTruthy();

    expect(host.textContent).toContain("Empire of Aurelia");
    expect(host.textContent).toContain("Active Legislative Bills");

    // Toggle AI Law Reforms checkbox
    const aiToggle = document.getElementById("glAllowAiLaws") as HTMLInputElement;
    expect(Laws.isAllowAiLawReforms()).toBe(true);
    aiToggle.checked = false;
    aiToggle.dispatchEvent(new Event("change", { bubbles: true }));
    expect(Laws.isAllowAiLawReforms()).toBe(false);

    // Abandon active bill inline
    host.querySelector<HTMLElement>('[data-gl-action="billAction"][data-bill-action="abandon"]')!.click();
    expect(pack.states[1].politics?.activeBill).toBeNull();

    // Switch through Autonomy -> Macro-Regions -> Admin Reach tabs
    host.querySelector<HTMLElement>('[data-gl-tab="autonomy"]')!.click();
    expect(host.textContent).toContain("Borderland");

    host.querySelector<HTMLElement>('[data-gl-tab="regions"]')!.click();
    expect(host.textContent).toContain("Outer March");

    host.querySelector<HTMLElement>('[data-gl-tab="admin"]')!.click();
    expect(host.textContent).toContain("Active Subject Integrations");
    expect(host.textContent).toContain("Duchy of Vassalia");

    // Cancel integration inline
    host.querySelector<HTMLElement>('[data-gl-action="cancelIntegration"]')!.click();
    expect(pack.states[2].diplomacyMeta?.integration).toBeUndefined();

    // Search filters rows cleanly
    const search = document.getElementById("glSearchInput") as HTMLInputElement;
    search.value = "Aurelia";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    expect(document.getElementById("governanceLedgerBody")!.textContent).toContain("Empire of Aurelia");

    Dialog.destroy("governanceLedger");
  });
});
