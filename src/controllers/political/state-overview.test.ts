// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Accounts } from "@/model/economy/accounts";

const { csvDownloadMock, pdfDownloadMock } = vi.hoisted(() => ({
  csvDownloadMock: vi.fn(),
  pdfDownloadMock: vi.fn()
}));

vi.mock("@/ui/tooltips", () => ({ tip: vi.fn(), clearMainTip: vi.fn(), loadingTip: { start: vi.fn(), end: vi.fn() } }));
vi.mock("@/ui/map/zoom", () => ({ zoomTo: vi.fn() }));
vi.mock("@/renderers/emblems/renderer", () => ({ EmblemRenderer: { trigger: vi.fn() } }));
vi.mock("@/services/io/csv", () => ({ Csv: { download: csvDownloadMock } }));
vi.mock("@/services/io/pdf", () => ({ downloadTablePdf: pdfDownloadMock, downloadReportPdf: pdfDownloadMock }));
vi.mock("@/controllers", () => ({
  Controllers: {
    StatesEditor: { open: vi.fn() },
    ProvincesEditor: { open: vi.fn() },
    DiplomacyEditor: { open: vi.fn() },
    MilitaryOverview: { open: vi.fn() },
    StabilityOverview: { open: vi.fn() },
    StateBudgetEditor: { open: vi.fn() },
    EconomyOverview: { open: vi.fn() },
    EconomySimulation: { open: vi.fn() },
    MarketOverview: { open: vi.fn() },
    RiverEditor: { open: vi.fn() },
    BurgEditor: { open: vi.fn() },
    BurgEconomyOverview: { open: vi.fn() },
    RegimentEditor: { open: vi.fn() }
  }
}));
vi.mock("@/model/economy/accounts", () => ({
  Accounts: {
    ofState: (id: number) =>
      id === 1
        ? {
            people: 100,
            urbanPeople: 20,
            rural: 300,
            manufacturing: 220,
            trade: 80,
            product: 600,
            wealth: 6,
            prosperity: 0.58,
            living: {
              urban: { needs: 1, comfort: 2.5, variety: 4, infrastructure: 0.7, prosperity: 0.62, people: 20 },
              rural: { needs: 0.9, comfort: 1.5, variety: 3, infrastructure: 0.5, prosperity: 0.54, people: 80 }
            },
            levels: {
              urban: [0, 0, 0, 0, 0, 10, 10, 0, 0, 0],
              rural: [0, 0, 0, 0, 20, 40, 20, 0, 0, 0]
            },
            taxes: 95,
            burgWealth: [12, 8]
          }
        : id === 2
          ? { product: 420 }
          : null,
    getWorld: () => ({
      people: 300,
      urbanPeople: 50,
      rural: 600,
      manufacturing: 400,
      trade: 200,
      product: 1200,
      wealth: 4,
      prosperity: 0.48,
      living: { urban: null, rural: null },
      levels: { urban: [], rural: [] },
      taxes: 180,
      burgWealth: [10]
    }),
    getTrade: (id: number) =>
      id === 1
        ? {
            exports: 150,
            imports: 90,
            partners: new Map([[2, { exports: 150, imports: 90 }]]),
            exported: [0, 150],
            imported: [0, 0, 90],
            exportedUnits: [0, 30],
            importedUnits: [0, 0, 15]
          }
        : {
            exports: 0,
            imports: 0,
            partners: new Map(),
            exported: [],
            imported: [],
            exportedUnits: [],
            importedUnits: []
          },
    getBudget: () => ({
      salesTax: 40,
      tariffs: 20,
      pollTax: 25,
      pollTaxOwed: 30,
      marketFees: 10,
      markets: 1,
      corruption: 8,
      pocketed: 5
    }),
    getOutput: () => [0, 320, 180],
    ofProvince: (id: number) => ({
      people: 50,
      urbanPeople: 10,
      rural: 150,
      manufacturing: id === 1 ? 140 : 80,
      trade: 40,
      product: id === 1 ? 330 : 270,
      wealth: 5.5,
      prosperity: 0.56,
      living: { urban: null, rural: null },
      levels: { urban: [], rural: [] },
      output: [0, 160, 90],
      taxes: { salesTax: 20, tariffs: 10, pollTax: 12, marketFees: 5 },
      spent: 35,
      pocketed: 2
    }),
    getProvinceGoods: (id: number) => [
      {
        goodId: 1,
        units: id === 1 ? 40 : 25,
        value: id === 1 ? 200 : 120,
        ruralUnits: 25,
        ruralValue: 125,
        urbanUnits: 15,
        urbanValue: 75
      },
      {
        goodId: 2,
        units: 12,
        value: 140,
        ruralUnits: 0,
        ruralValue: 0,
        urbanUnits: 12,
        urbanValue: 140
      }
    ],
    getProvinceTrade: () => ({
      exports: 85,
      imports: 40,
      partners: new Map([[3, { exports: 85, imports: 40 }]]),
      exported: [0, 85],
      imported: [0, 0, 40],
      exportedUnits: [0, 15],
      importedUnits: [0, 0, 8]
    })
  }
}));
vi.mock("@/model/political/stability", () => ({
  Stability: {
    get: () => ({ stability: 0.78 }),
    getProvince: () => ({ province: 1, stability: 0.8 })
  }
}));
vi.mock("@/model/economy/corruption", () => ({
  Corruption: {
    ofState: () => 9,
    ofProvince: () => 7
  }
}));
vi.mock("@/model/economy/prosperity", () => ({
  PROSPERITY_LEVELS: [
    "Desolate",
    "Destitute",
    "Poor",
    "Modest",
    "Comfortable",
    "Thriving",
    "Affluent",
    "Opulent",
    "Splendid",
    "Peerless"
  ],
  Prosperity: {
    getBurg: () => ({ needs: 1, comfort: 2.2, variety: 4, infrastructure: 0.7, prosperity: 0.62 }),
    getLevel: () => "Thriving"
  }
}));

import { Deals } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Diplomacy } from "@/model/political/diplomacy";
import { Laws } from "@/model/political/laws";
import { Politics } from "@/model/political/politics";
import { Provinces } from "@/model/political/provinces-generator";
import { noFinance, States } from "@/model/political/states-generator";
import { tip } from "@/ui/tooltips";
import { rn } from "@/utils/number-utils";
import { StateOverview, type StateOverviewTab } from "./state-overview";

describe("StateOverview", () => {
  beforeEach(() => {
    localStorage.clear();
    csvDownloadMock.mockReset();
    pdfDownloadMock.mockReset();
    StateOverview.close();
    document.body.innerHTML = `<div id="dialogs"></div><svg id="viewbox"></svg>`;

    vi.stubGlobal("options", {
      app: { mode: null },
      map: {
        lore: { name: "Test World", calendar: { year: 1000, eraShort: "AE" } },
        eras: [{ name: "Classical Era", level: 0 }],
        goods: [
          { i: 0, name: "None", value: 0, unit: "", icon: "" },
          { i: 1, name: "Grain", value: 5, unit: "bu", icon: "🌾" },
          { i: 2, name: "Steel", value: 12, unit: "ingots", icon: "⚒️" }
        ],
        military: {
          units: [
            { name: "Infantry", icon: "⚔️", power: 1 },
            { name: "Cavalry", icon: "🐎", power: 2 }
          ]
        },
        units: {
          distance: { scale: 1, unit: "mi" },
          population: { scale: 1000, urbanization: { rate: 0.2 } },
          area: { scale: 1, unit: "square" },
          height: { unit: "m", exponent: 1 },
          temperature: { unit: "°C" },
          money: { unit: "uncia" }
        }
      }
    });

    vi.stubGlobal("grid", {
      spacing: 10,
      cells: {
        temp: [12, 18, 8],
        prec: [8, 12, 6]
      }
    });

    Goods.sync();

    vi.stubGlobal("pack", {
      vertices: {
        p: [
          [0, 0],
          [0, 10],
          [10, 0],
          [10, 10]
        ]
      },
      cells: {
        i: [0, 1, 2, 3, 4],
        state: [1, 1, 1, 0, 2],
        h: [25, 45, 72, 10, 30],
        area: [100, 120, 80, 100, 90],
        pop: [40, 30, 10, 0, 20],
        culture: [1, 1, 2, 0, 3],
        religion: [1, 1, 2, 0, 1],
        province: [1, 1, 2, 0, 3],
        biome: [1, 2, 2, 0, 1],
        development: [35, 38, 28, 0, 22],
        good: [1, 2, 0, 0, 1],
        g: [0, 1, 2, 0, 1],
        r: [1, 1, 0, 0, 0],
        burg: [1, 0, 2, 0, 0],
        market: [1, 1, 1, 0, 0],
        c: [[1, 3], [0, 2], [1], [0], []],
        v: [[0, 1, 2], [1, 2, 3], [2, 3], [0, 1], []]
      },
      cultures: [
        { i: 0, name: "Wildlands", color: "#999", type: "Generic" },
        { i: 1, name: "Valorian", color: "#d44", type: "Generic", origins: [0] },
        { i: 2, name: "Highlander", color: "#48a", type: "Highland", origins: [1] },
        { i: 3, name: "Sunnish", color: "#cc4", type: "Nomadic", origins: [0] }
      ],
      religions: [
        { i: 0, name: "No religion", color: "#aaa", type: "Folk", form: "Animism" },
        { i: 1, name: "Solar Faith", color: "#ec3", type: "Organized", form: "Monotheism" },
        { i: 2, name: "Mountain Spirits", color: "#59c", type: "Folk", form: "Shamanism" }
      ],
      biomes: [
        { i: 0, name: "Marine", color: "#369", habitability: 0 },
        { i: 1, name: "Temperate Forest", color: "#494", habitability: 85 },
        { i: 2, name: "Alpine", color: "#89a", habitability: 35 }
      ],
      rivers: [{ i: 1, name: "Valer River", type: "River", length: 140, discharge: 220, width: 0.45, cells: [0, 1] }],
      provinces: [
        { i: 0 },
        {
          i: 1,
          name: "Heartland",
          formName: "Duchy",
          state: 1,
          burg: 1,
          color: "#f66"
        },
        {
          i: 2,
          name: "Northreach",
          formName: "March",
          state: 1,
          burg: 2,
          color: "#66f"
        },
        {
          i: 3,
          name: "Borderlands",
          formName: "County",
          state: 2,
          burg: 0,
          color: "#6f6",
          area: 90,
          rural: 20,
          urban: 0,
          burgs: []
        }
      ],
      burgs: [
        { i: 0 },
        {
          i: 1,
          name: "Valora",
          state: 1,
          cell: 0,
          x: 5,
          y: 5,
          population: 50,
          capital: 1,
          port: 1,
          citadel: 1,
          walls: 1,
          plaza: 1,
          group: "capital",
          product: 260,
          treasury: 40,
          production: [
            [1, 18],
            [2, 9]
          ]
        },
        {
          i: 2,
          name: "Ironhold",
          state: 1,
          cell: 2,
          x: 20,
          y: 25,
          population: 15,
          group: "town",
          product: 110,
          production: [[2, 12]]
        }
      ],
      markets: [
        {
          i: 1,
          centerBurgId: 1,
          color: "#fa3",
          name: "Valora Grand Market",
          goods: { 1: { stock: 45, price: 6 }, 2: { stock: 20, price: 14 } },
          rural: { earned: 120, spent: 80, bought: [] },
          feePaid: 10
        }
      ],
      deals: [
        [1, 1, 2, 0, 10, 12, 1, 0, 0.5], // sale by burg 1
        [2, 1, 1, 1, 8, 5, 0.5, 0, 0.4] // purchase by burg 2
      ],
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        {
          i: 1,
          name: "Valoria",
          fullName: "Kingdom of Valoria",
          formName: "Kingdom",
          color: "#d44",
          capital: 1,
          culture: 1,
          type: "Generic",
          expansionism: 1.1,
          cells: 3,
          area: 300,
          burgs: 2,
          rural: 80,
          urban: 65,
          tags: ["coastal", "mercantile"],
          coa: { t1: "argent" },
          diplomacy: ["", "x", "Ally"],
          economy: {
            ...noFinance(),
            salesTax: 0.08,
            pollTax: 0.5,
            marketFee: 10,
            collected: 95,
            treasury: 28,
            budget: { court: 15, administration: 20, infrastructure: 25, military: 30, corruption: 10 },
            spent: { court: 12, administration: 18, infrastructure: 22, military: 25 },
            tariffs: [{ states: [2], goods: "all", rate: 0.12 }]
          },
          military: [
            {
              i: 1,
              a: 25,
              n: 0,
              name: "1st Royal Guard",
              icon: "⚔️",
              state: 1,
              cell: 0,
              x: 5,
              y: 5,
              t: 0,
              u: { Infantry: 20, Cavalry: 5 }
            }
          ]
        },
        {
          i: 2,
          name: "Oakhaven",
          fullName: "Duchy of Oakhaven",
          formName: "Duchy",
          color: "#4a4",
          capital: 0,
          culture: 3,
          cells: 1,
          area: 90,
          rural: 20,
          urban: 0,
          diplomacy: ["", "Ally", "x"],
          economy: noFinance(),
          military: []
        }
      ]
    });
    Markets.sync();
  });

  it("opens on Main tab with coat of arms, demographics, area, and scrollable container", () => {
    StateOverview.open(1);

    const dialog = document.getElementById("stateOverview");
    expect(dialog).not.toBeNull();
    const styleText = document.getElementById("stateOverviewStyle")?.textContent || "";
    expect(styleText).toContain("#stateOverview > div { width: 100%; max-width: 100%; min-width: 0; }");
    expect(styleText).toContain("#stateOverview .so-body { flex: 1 1 auto; min-height: 0; max-height: none;");
    expect(styleText).toContain("#stateOverview .so-body > * { flex-shrink: 0; }");
    expect(document.getElementById("stateOverviewBody")).not.toBeNull();
    expect(document.getElementById("stateOverviewCoa")).not.toBeNull();

    const tabs = dialog!.querySelectorAll(".so-tab");
    expect(tabs).toHaveLength(9);

    const text = dialog!.textContent || "";
    expect(text).toContain("Kingdom of Valoria");
    expect(text).toContain("Kingdom");
    expect(text).toContain("93K"); // 80K rural + 13K urban (65 * 0.2 * 1000)
    expect(text).toContain("300 mi²");
    expect(text).toContain("Valorian");
    expect(text).toContain("Solar Faith");
  });

  it("renders Demographics tab with prevailed regions count and filters via search bar", () => {
    StateOverview.open(1, "demographics");

    const culturesGroup = document.querySelector('[data-filter-id="demographics-cultures"]')!;
    expect(culturesGroup.textContent).toContain("Valorian");
    expect(culturesGroup.textContent).toContain("Highlander");
    expect(culturesGroup.textContent).toContain("1 / 2"); // prevailed regions

    const search = document.querySelector<HTMLInputElement>('.so-search[data-search-scope="demographics"]')!;
    search.value = "highland";
    search.dispatchEvent(new Event("input", { bubbles: true }));

    const visibleRows = Array.from(culturesGroup.querySelectorAll("tbody tr")).filter(r => !(r as HTMLElement).hidden);
    expect(visibleRows).toHaveLength(1);
    expect(visibleRows[0].textContent).toContain("Highlander");
  });

  it("renders Economic tab with policy, goods, trade partners, and markets", () => {
    StateOverview.open(1, "economic");

    const text = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(text).toContain("58%");
    expect(text).toContain("Sales Tax");
    expect(text).toContain("8%");
    expect(text).toContain("Grain");
    expect(text).toContain("Steel");
    expect(text).toContain("Oakhaven");
    expect(text).toContain("Valora Grand Market");

    const search = document.querySelector<HTMLInputElement>('.so-search[data-search-scope="economic"]')!;
    search.value = "steel";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const goodsRows = document.querySelectorAll('[data-filter-id="economic-goods"] tbody tr');
    const visibleGoods = Array.from(goodsRows).filter(r => !(r as HTMLElement).hidden);
    expect(visibleGoods).toHaveLength(1);
    expect(visibleGoods[0].textContent).toContain("Steel");
  });

  it("renders Regions tab across all province modes, Burgs subtab, and CSV/PDF export", () => {
    StateOverview.open(1, "regions");

    // General subtab computes burgs, area, and population directly from cells and burgs
    const generalText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(generalText).toContain("Heartland");
    expect(generalText).toContain("220 mi²");
    expect(generalText).toContain("80K");
    expect(generalText).toContain("80 mi²");
    expect(generalText).toContain("13K");

    // Export CSV & PDF in Economics mode
    document.querySelector<HTMLElement>('[data-subtab="economy"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("330");
    document.querySelector<HTMLElement>('[data-action="exportRegionsCsv"]')!.click();
    expect(csvDownloadMock).toHaveBeenCalledWith("Provinces Valoria Economics", expect.any(Array), expect.any(Array));
    document.querySelector<HTMLElement>('[data-action="exportRegionsPdf"]')!.click();
    expect(pdfDownloadMock).toHaveBeenCalledTimes(1);

    // Goods & Trade subtabs
    document.querySelector<HTMLElement>('[data-subtab="goods"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Grain");
    document.querySelector<HTMLElement>('[data-subtab="trade"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Borderlands");

    // Burgs subtab
    document.querySelector<HTMLElement>('[data-subtab="burgs"]')!.click();
    const burgsText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(burgsText).toContain("Valora");
    expect(burgsText).toContain("Ironhold");
    expect(burgsText).toContain("Valora Grand Market");
    expect(burgsText).toContain(String(rn(Deals.getGoodsValue(pack.deals[0]), 2)));

    const search = document.querySelector<HTMLInputElement>('.so-search[data-search-scope="regions"]')!;
    search.value = "ironhold";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const visibleBurgs = Array.from(document.querySelectorAll('[data-filter-id="regions-burgs"] tbody tr')).filter(
      r => !(r as HTMLElement).hidden
    );
    expect(visibleBurgs).toHaveLength(1);
    expect(visibleBurgs[0].textContent).toContain("Ironhold");
  });

  it("renders Geographical tab with biomes, coastline length, temperature, elevation, and rivers", () => {
    StateOverview.open(1, "geographical");

    const text = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(text).toContain("Temperate Forest");
    expect(text).toContain("Alpine");
    expect(text).toContain("10 mi"); // shared edge between [0,0]-[0,10]
    expect(text).toContain("13°C"); // mean of 12, 18, 8 = 12.67 -> 13°C
    expect(text).toContain("Valer River");
    expect(text).toContain("220 m³/s");
  });

  it("renders Diplomacy and Military tabs with relation filters, composition, and stationed regiments", () => {
    StateOverview.open(1, "diplomacy");

    const diploText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(diploText).toContain("Duchy of Oakhaven");
    expect(diploText).toContain("Ally");
    expect(diploText).toContain("Unrelated");

    document.querySelector<HTMLElement>('[data-tab="military"]')!.click();
    const milText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(milText).toContain("25K");
    expect(milText).toContain("Infantry");
    expect(milText).toContain("Cavalry");
    expect(milText).toContain("1st Royal Guard");
    expect(milText).toContain("Valora, Heartland");
  });

  it("does not leak raw goods-* icon identifiers into text", () => {
    options.map.goods[1].icon = "goods-grain";
    Goods.sync();
    StateOverview.open(1, "economic");
    const economicText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(economicText).toContain("Grain");
    expect(economicText).not.toContain("goods-grain");

    document.querySelector<HTMLElement>('[data-tab="regions"]')!.click();
    document.querySelector<HTMLElement>('[data-subtab="goods"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).not.toContain("goods-grain");

    document.querySelector<HTMLElement>('[data-subtab="burgs"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).not.toContain("goods-grain");
  });

  it("supports prev/next buttons and dropdown state switcher while keeping the active tab", () => {
    StateOverview.open(1, "demographics");

    const select = document.getElementById("stateOverviewSelect") as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe("1");

    // Navigate to next state (alphabetically: Oakhaven vs Valoria -> wraps cleanly between 1 and 2)
    document.getElementById("stateOverviewNext")!.click();
    expect((document.getElementById("stateOverviewSelect") as HTMLSelectElement).value).toBe("2");
    expect(document.querySelector('[data-tab="demographics"]')!.classList.contains("active")).toBe(true);
    expect(document.getElementById("stateOverviewBanner")!.textContent).toContain("Duchy of Oakhaven");

    // Navigate via select back to state 1
    const nextSelect = document.getElementById("stateOverviewSelect") as HTMLSelectElement;
    nextSelect.value = "1";
    nextSelect.dispatchEvent(new Event("change", { bubbles: true }));
    expect(document.getElementById("stateOverviewBanner")!.textContent).toContain("Kingdom of Valoria");

    // Navigate via prev button to state 2
    document.getElementById("stateOverviewPrev")!.click();
    expect(document.getElementById("stateOverviewBanner")!.textContent).toContain("Duchy of Oakhaven");
  });

  it("toggles dockable right-side inspector mode and persists preference", () => {
    StateOverview.open(1);

    const dialog = document.getElementById("stateOverview")!;
    const dockBtn = document.getElementById("stateOverviewDock")!;
    expect(dialog.classList.contains("so-docked")).toBe(false);
    expect(dockBtn.getAttribute("aria-pressed")).toBe("false");

    dockBtn.click();
    expect(document.getElementById("stateOverview")!.classList.contains("so-docked")).toBe(true);
    expect(document.getElementById("stateOverviewDock")!.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("ggmg-state-overview-docked")).toBe("1");

    // Reopening from scratch preserves docked state
    StateOverview.close();
    StateOverview.open(1);
    expect(document.getElementById("stateOverview")!.classList.contains("so-docked")).toBe(true);
  });

  it("sorts table rows ascending and descending on clickable headers and renders SVG donut charts", () => {
    StateOverview.open(1, "demographics");

    // Demographics renders Culture & Religion SVG donut charts
    expect(document.querySelectorAll("#stateOverviewBody svg.so-donut")).toHaveLength(2);

    // Click Culture (col 0, text -> asc: Highlander before Valorian)
    const cultureTable = document.querySelector<HTMLTableElement>('table[data-sort-table="demographics-cultures"]')!;
    const nameTh = cultureTable.querySelector<HTMLElement>('th[data-sort-col="0"]')!;
    nameTh.click();
    expect(nameTh.dataset.sortDir).toBe("asc");
    let rows = Array.from(cultureTable.querySelectorAll("tbody tr"));
    expect(rows[0].textContent).toContain("Highlander");
    expect(rows[1].textContent).toContain("Valorian");

    // Click again to flip to descending (Valorian before Highlander)
    nameTh.click();
    expect(nameTh.dataset.sortDir).toBe("desc");
    rows = Array.from(cultureTable.querySelectorAll("tbody tr"));
    expect(rows[0].textContent).toContain("Valorian");

    // Numeric sort on Population (col 2, default first click desc, second asc)
    const popTh = cultureTable.querySelector<HTMLElement>('th[data-sort-col="2"]')!;
    popTh.click();
    expect(popTh.dataset.sortDir).toBe("desc");
    rows = Array.from(cultureTable.querySelectorAll("tbody tr"));
    expect(rows[0].textContent).toContain("Valorian");

    popTh.click();
    expect(popTh.dataset.sortDir).toBe("asc");
    rows = Array.from(cultureTable.querySelectorAll("tbody tr"));
    expect(rows[0].textContent).toContain("Highlander");

    // Geographical and Military tabs render their SVG donut charts
    document.querySelector<HTMLElement>('[data-tab="geographical"]')!.click();
    expect(document.querySelectorAll("#stateOverviewBody svg.so-donut")).toHaveLength(1);

    document.querySelector<HTMLElement>('[data-tab="military"]')!.click();
    expect(document.querySelectorAll("#stateOverviewBody svg.so-donut")).toHaveLength(1);
  });

  it("renders high-contrast readable relation badges including Suzerain", () => {
    pack.states[1].diplomacy![2] = "Suzerain";
    StateOverview.open(1, "diplomacy");

    const badge = document.querySelector<HTMLElement>(".so-rel-badge")!;
    expect(badge.textContent).toBe("Suzerain");
    expect(badge.style.color).toMatch(/^(#ffffff|rgb\(255, 255, 255\))$/i);
    expect(badge.style.background).not.toBe("");
  });

  it("renders active economic doctrine, land tax, export duty, and sector subsidies in Economic tab", () => {
    pack.states[1].economy.doctrine = "mercantilist";
    pack.states[1].economy.landTax = 0.06;
    pack.states[1].economy.exportDuty = 0.08;
    pack.states[1].economy.transitToll = 0.04;
    pack.states[1].economy.customsUnion = "golden-league";
    pack.states[0].economy.unions = {
      "golden-league": { id: "golden-league", name: "Golden League", externalTariff: 0.12 }
    };
    pack.states[1].economy.subsidies = { rural: 0, craft: 6, trade: 2 };
    StateOverview.open(1, "economic");

    const text = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(text).toContain("Doctrine: Mercantilist");
    expect(text).toContain("Customs Union: Golden League");
    expect(text).toContain("Land Tax");
    expect(text).toContain("6%");
    expect(text).toContain("Export Duty");
    expect(text).toContain("8%");
    expect(text).toContain("Transit Toll");
    expect(text).toContain("4%");
    expect(text).toContain("Sector Subsidies");

    pack.states[1].economy.tradePacts = { 2: "freeTrade" };
    document.querySelector<HTMLElement>('[data-tab="diplomacy"]')!.click();
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Free Trade");
  });

  it("toggles dialog-minimized when clicking the minimize button on floating or docked dialog", () => {
    StateOverview.open(1, "economic");
    const frame = document.getElementById("stateOverview")!.closest(".dialog-window")!;
    const collapseBtn = frame.querySelector<HTMLElement>(".dialog-titlebar-collapse")!;

    expect(frame.classList.contains("dialog-minimized")).toBe(false);
    collapseBtn.click();
    expect(frame.classList.contains("dialog-minimized")).toBe(true);
    collapseBtn.click();
    expect(frame.classList.contains("dialog-minimized")).toBe(false);

    // Works identically when docked
    frame.classList.add("dialog-docked");
    collapseBtn.click();
    expect(frame.classList.contains("dialog-minimized")).toBe(true);
  });

  it("renders infrastructure impact and trade dependency leverage in Economic tab", () => {
    pack.states[1].economy.spent.infrastructure = 20;
    pack.states[1].rural = 100;
    pack.states[1].urban = 20;
    StateOverview.open(1, "economic");

    const text = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(text).toContain("Trade Dependency");
    expect(text).toContain("Infrastructure Impact");
    expect(text).toContain("Rural Output Boost");
    expect(text).toContain("Craft Output Boost");
    expect(text).toContain("Trade Dependency & Economic Leverage");
    expect(text).toContain("48 / 100 (Exposed)");
    expect(text).toContain("Oakhaven");
  });

  it("updates other states' populations dynamically in Diplomacy tab when cells or burgs change", () => {
    StateOverview.open(1, "diplomacy");
    const rowText = () =>
      document.querySelector('#stateOverviewBody table[data-sort-table="diplomacy-list"] tbody tr')?.textContent || "";

    // Baseline State 2: cell 4 has pop 20 * 1000 = 20K, 0 burgs
    expect(rowText()).toContain("Oakhaven");
    expect(rowText()).toContain("20K");

    // Mutate cell 4 rural population and add a burg in state 2 without touching stale state.rural / state.urban
    pack.cells.pop[4] = 55;
    pack.burgs.push({
      i: 3,
      name: "Oakburg",
      state: 2,
      cell: 4,
      x: 30,
      y: 30,
      population: 50,
      group: "town"
    } as any);
    document.querySelector<HTMLElement>('#stateOverview [data-action="refresh"]')!.click();

    // Updated live population: rural 55 * 1000 (55K) + urban 50 * 1000 * 0.2 (10K) = 65K
    expect(rowText()).toContain("65K");
  });

  it("renders social strata breakdown, Gini, staple affordability, and active methods in Economic tab", () => {
    const spy = vi.spyOn(Accounts, "ofState").mockReturnValueOnce({
      people: 100,
      urbanPeople: 20,
      rural: 300,
      manufacturing: 220,
      trade: 80,
      product: 600,
      wealth: 6,
      prosperity: 0.58,
      living: { urban: null, rural: null },
      levels: { urban: [], rural: [] },
      taxes: 95,
      burgWealth: [12, 8],
      strata: {
        gini: 0.44,
        eliteToPeasantRatio: 5.5,
        stapleAffordability: 0.82,
        bankingLiquidity: 112,
        strata: {
          peasants: { id: "peasants", people: 78, income: 260, wage: 3.33, living: 0.48, foodBurden: 0.25 },
          artisans: { id: "artisans", people: 14, income: 150, wage: 10.71, living: 0.65, foodBurden: 0.12 },
          merchants: { id: "merchants", people: 4.4, income: 112, wage: 25.45, living: 0.8, foodBurden: 0.05 },
          elites: { id: "elites", people: 3.6, income: 78, wage: 21.67, living: 0.85, foodBurden: 0.04 }
        }
      }
    } as any);
    const stateBurg = pack.burgs.find(b => b.i && b.state === 1)!;
    stateBurg.methods = { 1: "Watermill Loom" };

    StateOverview.open(1, "economic");
    spy.mockRestore();
    delete stateBurg.methods;

    const text = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(text).toContain("Social Strata & Inequality");
    expect(text).toContain("0.44");
    expect(text).toContain("5.5x");
    expect(text).toContain("82%");
    expect(text).toContain("Rural Peasantry");
    expect(text).toContain("Merchants & Burghers");
    expect(text).toContain("Watermill Loom");
  });

  it("includes unit crew in state-level military totals on Main, Military, and Diplomacy tabs", () => {
    options.map.military.units = [
      { name: "Infantry", icon: "⚔️", power: 1, crew: 1 },
      { name: "Cavalry", icon: "🐎", power: 2, crew: 1 },
      { name: "Artillery", icon: "💣", power: 1, crew: 8 },
      { name: "Fleet", icon: "⛵", power: 0, crew: 100 }
    ] as any;
    pack.states[1].military = [
      {
        i: 1,
        a: 27,
        s: 0,
        n: 0,
        name: "1st Field Army",
        icon: "⚔️",
        state: 1,
        cell: 0,
        x: 5,
        y: 5,
        bx: 5,
        by: 5,
        t: 0,
        type: "melee",
        u: { Infantry: 20, Cavalry: 5, Artillery: 2 }
      }
    ];
    pack.states[2].military = [
      {
        i: 1,
        a: 0.05,
        s: 1,
        n: 1,
        name: "1st Fleet",
        icon: "⛵",
        state: 2,
        cell: 4,
        x: 10,
        y: 10,
        bx: 10,
        by: 10,
        t: 0,
        type: "naval",
        u: { Fleet: 0.05 }
      }
    ];

    // State 1 crewed personnel = (20*1 + 5*1 + 2*8) * 1000 = 41K (vs 27K uncrewed)
    StateOverview.open(1, "main");
    const mainText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(mainText).toContain("41K");

    document.querySelector<HTMLElement>('[data-tab="military"]')!.click();
    const milText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(milText).toContain("41K");

    // State 2 crewed fleet personnel = (0.05 * 100) * 1000 = 5K (vs 50 uncrewed)
    document.querySelector<HTMLElement>('[data-tab="diplomacy"]')!.click();
    const diploRowText =
      document.querySelector('#stateOverviewBody table[data-sort-table="diplomacy-list"] tbody tr')?.textContent || "";
    expect(diploRowText).toContain("5K");
  });

  it("renders scaled strata headcounts, farming tier, and social strata on Demographics tab too", () => {
    const strataPayload = {
      gini: 0.41,
      eliteToPeasantRatio: 4.2,
      stapleAffordability: 0.85,
      bankingLiquidity: 90,
      strata: {
        peasants: { id: "peasants", people: 78, income: 260, wage: 3.33, living: 0.48, foodBurden: 0.25 },
        artisans: { id: "artisans", people: 14, income: 150, wage: 10.71, living: 0.65, foodBurden: 0.12 },
        merchants: { id: "merchants", people: 4.4, income: 112, wage: 25.45, living: 0.8, foodBurden: 0.05 },
        elites: { id: "elites", people: 3.6, income: 78, wage: 21.67, living: 0.85, foodBurden: 0.04 }
      }
    };
    const spy = vi.spyOn(Accounts, "ofState").mockReturnValue({
      people: 100,
      urbanPeople: 20,
      rural: 300,
      manufacturing: 220,
      trade: 80,
      product: 600,
      wealth: 6,
      prosperity: 0.58,
      living: { urban: null, rural: null },
      levels: { urban: [], rural: [] },
      taxes: 95,
      burgWealth: [12, 8],
      strata: strataPayload
    } as any);

    try {
      StateOverview.open(1, "demographics");
      const demoText = document.getElementById("stateOverviewBody")!.textContent || "";
      expect(demoText).toContain("Social Strata & Inequality");
      // 78 points * scale 1000 = 78K
      expect(demoText).toContain("(78K)");
      expect(demoText).toContain("Iron Tools Farming");
    } finally {
      spy.mockRestore();
    }
  });

  it("exports CSV and PDF without HTML markup from every non-Regions tab and Burgs subtab", () => {
    const cases: { tab: StateOverviewTab; csvName: string; pdfName: string; expectedText: string }[] = [
      {
        tab: "main",
        csvName: "State Valoria Overview",
        pdfName: "State - Valoria - Overview",
        expectedText: "Kingdom of Valoria"
      },
      {
        tab: "demographics",
        csvName: "State Valoria Demographics",
        pdfName: "State - Valoria - Demographics",
        expectedText: "Valorian"
      },
      {
        tab: "economic",
        csvName: "State Valoria Economic",
        pdfName: "State - Valoria - Economic",
        expectedText: "Grain"
      },
      {
        tab: "politics",
        csvName: "State Valoria Politics",
        pdfName: "State - Valoria - Politics",
        expectedText: "Nobility"
      },
      {
        tab: "geographical",
        csvName: "State Valoria Geography",
        pdfName: "State - Valoria - Geography",
        expectedText: "Valer River"
      },
      {
        tab: "diplomacy",
        csvName: "State Valoria Diplomacy",
        pdfName: "State - Valoria - Diplomacy",
        expectedText: "Duchy of Oakhaven"
      },
      {
        tab: "military",
        csvName: "State Valoria Military",
        pdfName: "State - Valoria - Military",
        expectedText: "1st Royal Guard"
      }
    ];

    const assertNoHtml = (cells: unknown[][]) => {
      for (const row of cells) {
        for (const cell of row) {
          expect(String(cell)).not.toMatch(/<[^>]+>/);
        }
      }
    };

    for (const c of cases) {
      csvDownloadMock.mockClear();
      pdfDownloadMock.mockClear();
      StateOverview.open(1, c.tab);

      document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
      expect(csvDownloadMock).toHaveBeenCalledTimes(1);
      const [csvFile, csvHeaders, csvRows] = csvDownloadMock.mock.calls[0];
      expect(csvFile).toBe(c.csvName);
      expect(Array.isArray(csvHeaders) && csvHeaders.length).toBeGreaterThan(2);
      expect(csvRows.length).toBeGreaterThan(0);
      expect(JSON.stringify(csvRows)).toContain(c.expectedText);
      assertNoHtml(csvRows);

      document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
      expect(pdfDownloadMock).toHaveBeenCalledTimes(1);
      const [pdfFile, pdfReport] = pdfDownloadMock.mock.calls[0];
      expect(pdfFile).toBe(c.pdfName);
      expect(pdfReport.title).toContain("Kingdom of Valoria");
      expect(pdfReport.kicker).toBeTruthy();
      expect(pdfReport.accentColor).toBeTruthy();
      expect(Array.isArray(pdfReport.blocks)).toBe(true);
      expect(pdfReport.blocks.some((b: { type: string }) => b.type === "kpis")).toBe(true);
      expect(pdfReport.blocks.some((b: { type: string }) => b.type === "narrative")).toBe(true);
      expect(pdfReport.blocks.some((b: { type: string }) => b.type === "table")).toBe(true);
      expect(JSON.stringify(pdfReport.blocks)).toContain(c.expectedText);
      expect(JSON.stringify(pdfReport)).not.toMatch(/<[^>]+>/);
    }

    // Regions -> Burgs & Provinces subtabs support both CSV and structured landscape PDF reports
    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    StateOverview.open(1, "regions");
    document.querySelector<HTMLElement>('[data-subtab="burgs"]')!.click();
    document.querySelector<HTMLElement>('[data-action="exportRegionsCsv"]')!.click();
    expect(csvDownloadMock).toHaveBeenCalledWith("Valoria Burgs", expect.any(Array), expect.any(Array));
    document.querySelector<HTMLElement>('[data-action="exportRegionsPdf"]')!.click();
    expect(pdfDownloadMock).toHaveBeenCalledWith(
      "Burgs - Valoria",
      expect.objectContaining({
        title: expect.stringContaining("Kingdom of Valoria"),
        orientation: "landscape",
        blocks: expect.arrayContaining([
          expect.objectContaining({ type: "kpis" }),
          expect.objectContaining({ type: "table" })
        ])
      })
    );
  });

  it("warns instead of exporting Diplomacy CSV/PDF when no other states exist", () => {
    vi.mocked(tip).mockClear();
    pack.states = pack.states.slice(0, 2);
    StateOverview.open(1, "diplomacy");

    document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();

    expect(csvDownloadMock).not.toHaveBeenCalled();
    expect(pdfDownloadMock).not.toHaveBeenCalled();
    expect(tip).toHaveBeenCalledTimes(2);
  });

  it("renders Treasury Reserves, Sovereign Debt, Monetary Health sparklines, and Active Economic Shocks in Economic tab", () => {
    pack.states[0].economy.shocks = [
      {
        id: "s1",
        type: "tradeFair",
        label: "Grand Fair: Valora",
        severity: 0.7,
        remainingCycles: 4,
        startedCycle: 1,
        stateId: 1,
        marketId: 1
      }
    ];
    pack.states[1].economy.treasuryReserve = 420;
    pack.states[1].economy.debt = 150;
    pack.states[1].economy.interestRate = 0.08;
    pack.states[1].economy.inflation = 0.06;
    pack.states[1].economy.mintingRate = 0.1;
    pack.states[1].economy.fiscalCrisis = true;
    pack.states[1].economy.history = [
      { cycle: 1, gdp: 500, treasuryReserve: 200, debt: 50, tradeBalance: 40, inflation: 0.02, prosperity: 54 },
      { cycle: 2, gdp: 600, treasuryReserve: 420, debt: 150, tradeBalance: 60, inflation: 0.06, prosperity: 58 }
    ];

    StateOverview.open(1, "economic");
    const bodyText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(bodyText).toContain("Treasury Reserves, Debt & Monetary Health");
    expect(bodyText).toContain("Fiscal Crisis / Default");
    expect(bodyText).toContain("Domestic Guilds");
    expect(bodyText).toContain("Grand Fair: Valora");
    expect(document.querySelectorAll("#stateOverviewBody svg.so-sparkline")).toHaveLength(5);
  });

  it("renders Politics tab, What-If Reform Preview, SVG Parliament, and commits reforms", () => {
    StateOverview.open(1, "politics");
    const body = document.getElementById("stateOverviewBody")!;
    expect(body.textContent).toContain("Modular Constitution Builder");
    expect(body.textContent).toContain("Economic Estates & Privileges");

    const legSelect = document.querySelector<HTMLSelectElement>('select[data-politics-pillar="legislature"]')!;
    legSelect.value = "parliamentary";
    legSelect.dispatchEvent(new Event("change", { bubbles: true }));

    const execSelect = document.querySelector<HTMLSelectElement>('select[data-politics-pillar="executive"]')!;
    execSelect.value = "elected_president";
    execSelect.dispatchEvent(new Event("change", { bubbles: true }));

    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("What-If Reform Preview");
    expect(document.querySelector("svg.so-pol-hemicycle")).not.toBeNull();

    document.querySelector<HTMLElement>('[data-action="commitPoliticalReform"]')!.click();
    expect(pack.states[1].form).toBe("Republic");
    expect(pack.states[1].politics?.constitution.legislature).toBe("parliamentary");
    expect(document.querySelector("svg.so-pol-hemicycle")).not.toBeNull();

    // Verify Ruler, Dynasty, Succession & 4-slot Cabinet controls + CSV/PDF export
    const polText = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(polText).toContain("Head of State, Dynasty & Succession");
    expect(polText).toContain("Cabinet & Key Ministers");

    const cabinetSel = document.querySelector<HTMLSelectElement>('select[data-cabinet-role="treasurer"]')!;
    cabinetSel.value = "clergy";
    cabinetSel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[1].politics?.cabinet?.find(c => c.role === "treasurer")?.estate).toBe("clergy");

    const lawSel = document.querySelector<HTMLSelectElement>("select[data-politics-succession]")!;
    lawSel.value = "primogeniture";
    lawSel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[1].politics?.successionLaw).toBe("primogeniture");

    const culPolicySel = document.querySelector<HTMLSelectElement>("select[data-politics-cultural-policy]")!;
    culPolicySel.value = "assimilationist";
    culPolicySel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[1].politics?.culturalPolicy).toBe("assimilationist");
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Cultural Integration Policy");

    const autoBtn = document.querySelector<HTMLElement>('[data-action="toggleProvinceAutonomy"]');
    if (autoBtn) {
      autoBtn.click();
      expect((pack.states[1].politics?.autonomousProvinces ?? []).length).toBeGreaterThan(0);
    }

    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[2])).toContain("Head of State");
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[2])).toContain("Cultural Policy");
    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Head of State, Dynasty & Cabinet");
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Cultural Policy & Provincial Unrest");
  });

  it("renders v0.4.0 Diplomacy KPIs, Action Desk, treaty signing/breaking, and opinion breakdown", () => {
    StateOverview.open(1, "diplomacy");
    const body = document.getElementById("stateOverviewBody")!;
    const initialText = body.textContent || "";
    expect(initialText).toContain("Great Power Rank");
    expect(initialText).toContain("Diplomatic Action Desk");
    expect(initialText).toContain("Opinion");

    // Switch to Instant Sandbox mode so any treaty can be signed cleanly
    body.querySelector<HTMLElement>('[data-action="setDiplomacyEditMode"][data-mode="sandbox"]')!.click();
    expect(pack.states[0].worldDiplomacy?.editMode).toBe("sandbox");

    const treatySel = body.querySelector<HTMLSelectElement>("select[data-diplomacy-treaty]")!;
    treatySel.value = "defensive_pact";
    treatySel.dispatchEvent(new Event("change", { bubbles: true }));

    body.querySelector<HTMLElement>('[data-action="signDiplomaticTreaty"]')!.click();
    const afterSignText = body.textContent || "";
    expect(afterSignText).toContain("Active Treaties");
    expect(afterSignText).toContain("Defensive Pact");
    expect(pack.states[0].worldDiplomacy?.treaties).toHaveLength(1);

    // Verify Active Treaties badge appears in Relations table row
    const rowText = body.querySelector('table[data-sort-table="diplomacy-list"] tbody tr')?.textContent || "";
    expect(rowText).toContain("Def. Pact");

    // Break treaty and confirm removal + infamy increment
    body.querySelector<HTMLElement>('[data-action="breakDiplomaticTreaty"]')!.click();
    expect(pack.states[0].worldDiplomacy?.treaties).toHaveLength(0);
    expect(pack.states[1].diplomacyMeta?.infamy).toBe(10);
  });

  it("renders Prospect and Expand controls on Regions -> Goods and upgrades province industrialTier", () => {
    StateOverview.open(1, "regions");
    const body = document.getElementById("stateOverviewBody")!;
    body.querySelector<HTMLElement>('[data-subtab="goods"]')!.click();

    expect(body.textContent).toContain("Investment");
    const expandBtn = body.querySelector<HTMLElement>('[data-action="expandProvinceIndustry"]')!;
    expect(expandBtn).not.toBeNull();
    expandBtn.click();

    expect(pack.provinces[1].industrialTier).toBe(1);
    expect(body.textContent).toContain("Lv.1");
  });

  it("renders v0.4.1 horizontal .so-cards, Power Bloc founding, Subject management, and exports", () => {
    StateOverview.open(1, "diplomacy");
    const body = document.getElementById("stateOverviewBody")!;
    expect(body.querySelector(".so-cards")).not.toBeNull();
    expect(body.textContent).toContain("Power Blocs & Anti-Hegemonic Coalitions");

    // Switch to Sandbox and found a Power Bloc
    body.querySelector<HTMLElement>('[data-action="setDiplomacyEditMode"][data-mode="sandbox"]')!.click();
    const blocInput = body.querySelector<HTMLInputElement>("input[data-bloc-name]")!;
    blocInput.value = "Grand Concordat";
    body.querySelector<HTMLElement>('[data-action="createPowerBloc"]')!.click();
    expect(body.textContent).toContain("Grand Concordat");

    // Subjugate partner and verify Subjects table + tier revision + export
    body.querySelector<HTMLElement>('[data-action="subjugatePartner"]')!.click();
    expect(body.textContent).toContain("Subjects, Overlordship & Dynastic Claims");
    const tierSel = body.querySelector<HTMLSelectElement>("select[data-subject-tier]")!;
    tierSel.value = "march";
    tierSel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[2].diplomacyMeta?.subjectTier).toBe("march");

    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[1])).toContain("Subject Tier");
    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Subjects & Vassals");

    body.querySelector<HTMLElement>('[data-action="dissolvePowerBloc"]')!.click();
    expect(pack.states[0].worldDiplomacy?.blocs).toHaveLength(0);
  });

  it("renders v0.4.2 War & Crisis controls, Peace negotiation, and Active Wars PDF", () => {
    StateOverview.open(1, "diplomacy");
    const body = document.getElementById("stateOverviewBody")!;

    const aiToggle = body.querySelector<HTMLInputElement>("input[data-allow-ai-wars]")!;
    aiToggle.checked = false;
    aiToggle.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[0].worldDiplomacy?.allowAiWars).toBe(false);

    const cbSel = body.querySelector<HTMLSelectElement>("select[data-diplomacy-cb]")!;
    cbSel.value = "reclamation";
    cbSel.dispatchEvent(new Event("change", { bubbles: true }));

    body.querySelector<HTMLElement>('[data-action="declareWar"]')!.click();
    expect(body.textContent).toContain("Active Wars & Peace Negotiation");
    expect(body.textContent).toContain("units");
    expect(body.textContent).toContain("personnel");
    expect(pack.states[0].worldDiplomacy?.wars).toHaveLength(1);
    const activeWar = pack.states[0].worldDiplomacy!.wars[0];
    activeWar.attackerCasualties = 1200;
    activeWar.attackerPersonnelCasualties = 2600;
    activeWar.attackerUnitCasualties = { Infantry: 1000, Artillery: 200 };

    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Active Wars");
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("personnel");

    body.querySelector<HTMLElement>('[data-action="signPeace"]')!.click();
    expect(pack.states[0].worldDiplomacy?.wars).toHaveLength(0);
    expect(body.textContent).toContain("War & Conquest History");
    expect(body.textContent).toContain("1.2K units / 2.6K personnel");
    expect(body.querySelectorAll(".so-dip-scroll-list").length).toBeGreaterThanOrEqual(2);

    body.querySelector<HTMLElement>('[data-action="sparkCrisis"]')!.click();
    expect(body.textContent).toContain("Great Power Crises & Congresses");
    body.querySelector<HTMLElement>('[data-action="resolveCrisis"][data-outcome="yield_demand"]')!.click();
    expect(pack.states[0].worldDiplomacy?.crises).toHaveLength(0);
    expect(body.textContent).toContain("Great Power Congress & Crisis History");

    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
    const csvRowsJson = JSON.stringify(csvDownloadMock.mock.calls[0]?.[2]);
    expect(csvRowsJson).toContain("War & Conquest History");
    expect(csvRowsJson).toContain("Casualties (Units)");
    expect(csvRowsJson).toContain("Casualties (Personnel)");
    expect(csvRowsJson).toContain("2600");
    expect(csvRowsJson).toContain("Great Power Congress & Crisis History");

    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
    const pdfDocJson = JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1]);
    expect(pdfDocJson).toContain("War & Conquest History");
    expect(pdfDocJson).toContain("1.2K units / 2.6K personnel");
    expect(pdfDocJson).toContain("Great Power Congress & Crisis History");
    expect(pdfDocJson).toContain("Diplomatic Chronicle");
  });

  it("renders v0.5.0 Laws tab with bill negotiation, instant enactment, AI toggle, and exports", () => {
    StateOverview.open(1, "laws");
    const body = document.getElementById("stateOverviewBody")!;

    expect(body.textContent).toContain("Governance & Rights");
    expect(body.textContent).toContain("Economy & Labor");
    expect(body.textContent).toContain("Society & Order");
    expect(body.textContent).toContain("12 / 12");

    // Toggle AI law reforms rule
    const aiToggle = body.querySelector<HTMLInputElement>("input[data-allow-ai-law-reforms]")!;
    aiToggle.checked = false;
    aiToggle.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[0].politics?.allowAiLawReforms).toBe(false);
    const aiToggle2 = document.querySelector<HTMLInputElement>("input[data-allow-ai-law-reforms]")!;
    aiToggle2.checked = true;
    aiToggle2.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[0].politics?.allowAiLawReforms).toBe(true);

    // Select a different taxation law in Reform Mode to preview and propose a bill
    const taxSelect = document.querySelector<HTMLSelectElement>('select[data-law-category="taxation"]')!;
    const currentTax = pack.states[1].politics!.laws!.taxation;
    const altTax = Array.from(taxSelect.options).find(o => o.value !== currentTax)!.value;
    taxSelect.value = altTax;
    taxSelect.dispatchEvent(new Event("change", { bubbles: true }));

    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Support:");
    document.querySelector<HTMLElement>('[data-action="proposeLaw"][data-category="taxation"]')!.click();
    expect(pack.states[1].politics?.activeBill?.category).toBe("taxation");
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Active Legislative Bill");

    // Compromise increases bill progress
    const prevProgress = pack.states[1].politics!.activeBill!.progress;
    document.querySelector<HTMLElement>('[data-action="lawBillAction"][data-bill-action="compromise"]')!.click();
    expect(pack.states[1].politics!.activeBill!.progress).toBeGreaterThan(prevProgress);

    // CSV & PDF export on Laws tab
    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportTabCsv"]')!.click();
    expect(csvDownloadMock.mock.calls[0]?.[0]).toContain("Laws");
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[2])).toContain("Active Bill");

    document.querySelector<HTMLElement>('[data-action="exportTabPdf"]')!.click();
    const lawsPdfJson = JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1]);
    expect(lawsPdfJson).toContain("Statutory Law Code");
    expect(lawsPdfJson).toContain("Active Legislative Bill");

    // Abandon bill, switch to Instant Sandbox, and enact multicultural citizenship -> culturalPolicy sync
    document.querySelector<HTMLElement>('[data-action="lawBillAction"][data-bill-action="abandon"]')!.click();
    expect(pack.states[1].politics?.activeBill).toBeNull();

    document.querySelector<HTMLElement>('[data-action="setPoliticalEditMode"][data-mode="instant"]')!.click();
    const citSelect = document.querySelector<HTMLSelectElement>('select[data-law-category="citizenship"]')!;
    const currentCit = pack.states[1].politics!.laws!.citizenship;
    const expectedCit = currentCit === "multicultural_charter" ? "core_exclusivity" : "multicultural_charter";
    citSelect.value = expectedCit;
    citSelect.dispatchEvent(new Event("change", { bubbles: true }));
    document.querySelector<HTMLElement>('[data-action="proposeLaw"][data-category="citizenship"]')!.click();

    expect(pack.states[1].politics?.laws?.citizenship).toBe(expectedCit);
    expect(pack.states[1].politics?.culturalPolicy).toBe(
      expectedCit === "multicultural_charter" ? "pluralist" : "assimilationist"
    );

    // Reset edit mode back to reform
    document.querySelector<HTMLElement>('[data-action="setPoliticalEditMode"][data-mode="reform"]')!.click();

    // Politics tab displays Statutory Laws breakdown; Economic tab shows Doctrine synergy badge
    StateOverview.open(1, "politics");
    const polHtml = document.getElementById("stateOverviewBody")!.textContent || "";
    expect(polHtml).toContain("Statutory Laws");
    expect(polHtml).toContain("Laws Admin Cap Bonus");

    pack.states[1].economy.doctrine = "freeTrade";
    Laws.proposeLaw(1, "labor_land", "serfdom", "instant");
    StateOverview.open(1, "economic");
    expect(document.getElementById("stateOverviewBody")!.textContent).toContain("Free Trade + Hereditary Serfdom");

    // Diplomacy tab renders Press Law Alignment for subjects and harmonizes subject statute
    Diplomacy.setSubjectRelation(1, 2, "vassal", { force: true });
    Laws.proposeLaw(1, "taxation", "progressive_income", "instant");
    Laws.proposeLaw(2, "taxation", "feudal_dues", "instant");
    StateOverview.open(1, "diplomacy");
    const pressSel = document.querySelector<HTMLSelectElement>('select[data-press-law-category][data-subject-id="2"]')!;
    pressSel.value = "taxation";
    document.querySelector<HTMLElement>('[data-action="pressSubjectLaw"][data-id="2"]')!.click();
    expect(pack.states[2].politics?.laws?.taxation).toBe("progressive_income");
  });

  it("renders v0.5.1 Regions -> Autonomy & Charters subtab, status/charter/step edits, expand cost discount, and exports", () => {
    StateOverview.open(1, "regions");
    const body = document.getElementById("stateOverviewBody")!;
    body.querySelector<HTMLElement>('[data-subtab="general"]')?.click();
    expect(body.textContent).toContain("Status & Autonomy");
    expect(body.textContent).toContain("Autonomy & Charters");

    body.querySelector<HTMLElement>('[data-subtab="autonomy"]')!.click();
    expect(body.textContent).toContain("Provincial Status, Autonomy & Special Charters");

    const statusSel = body.querySelector<HTMLSelectElement>('select[data-prov-status][data-prov-id="2"]')!;
    expect(statusSel).toBeTruthy();
    statusSel.value = "frontier_march";
    statusSel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.provinces[2].status).toBe("frontier_march");

    // Capital province 1 status selector should not allow arbitrary non-capital change
    expect(body.querySelector('select[data-prov-status][data-prov-id="1"]')).toBeNull();

    // Toggle up to MAX_PROVINCE_CHARTERS = 2 charters; 3rd should be blocked
    body
      .querySelector<HTMLElement>('[data-action="toggleProvinceCharter"][data-id="2"][data-charter="free_port"]')!
      .click();
    body
      .querySelector<HTMLElement>(
        '[data-action="toggleProvinceCharter"][data-id="2"][data-charter="development_grant"]'
      )!
      .click();
    body
      .querySelector<HTMLElement>('[data-action="toggleProvinceCharter"][data-id="2"][data-charter="local_diet"]')!
      .click();
    expect(pack.provinces[2].charters).toEqual(["free_port", "development_grant"]);

    // Step autonomy +20% first (frontier_march floor is 15%), then -20% back down
    const beforeAuto = pack.provinces[2].autonomy ?? 0;
    body.querySelector<HTMLElement>('[data-action="adjustProvinceAutonomy"][data-id="2"][data-delta="20"]')!.click();
    const raisedAuto = pack.provinces[2].autonomy ?? 0;
    expect(raisedAuto).toBeGreaterThan(beforeAuto);
    body.querySelector<HTMLElement>('[data-action="adjustProvinceAutonomy"][data-id="2"][data-delta="-20"]')!.click();
    expect(pack.provinces[2].autonomy).toBeLessThan(raisedAuto);

    // Export autonomy CSV and PDF
    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportRegionsCsv"]')!.click();
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[2])).toContain("Frontier March");
    document.querySelector<HTMLElement>('[data-action="exportRegionsPdf"]')!.click();
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Provincial Autonomy & Charters Summary");
  });

  it("renders v0.5.2 Regions -> Macro-Regions subtab, split/directive/governor/devolve/export, and Diplomacy Subject Integration", () => {
    (options.map as any).burgs = { groups: [{ name: "town", isDefault: true, active: true }] };
    (pack as any).features = [
      { i: 0, type: "ocean", cells: 1 },
      { i: 1, type: "land", cells: 4 }
    ];
    pack.states[0].diplomacy = [];
    vi.spyOn(States, "getPoles").mockImplementation(() => {});
    vi.spyOn(Provinces, "getPoles").mockImplementation(() => {});

    StateOverview.open(1, "regions");
    const body = document.getElementById("stateOverviewBody")!;
    body.querySelector<HTMLElement>('[data-subtab="macroRegions"]')!.click();
    expect(body.textContent).toContain("Contiguous Macro-Regions, Governors & Devolution");

    // Split non-capital province 2 (Northreach) into its own Macro-Region
    const splitBtn = body.querySelector<HTMLElement>('[data-action="createRegion"][data-id="2"]')!;
    expect(splitBtn).toBeTruthy();
    splitBtn.click();
    expect(pack.states[1].politics!.macroRegions!).toHaveLength(2);

    const outerId = pack.states[1].politics!.macroRegions![1].id;
    const dirSel = body.querySelector<HTMLSelectElement>(`select[data-region-directive][data-region-id="${outerId}"]`)!;
    dirSel.value = "fiscal_extraction";
    dirSel.dispatchEvent(new Event("change", { bubbles: true }));
    expect(pack.states[1].politics!.macroRegions!.find(r => r.id === outerId)!.directive).toBe("fiscal_extraction");

    const estSel = body.querySelector<HTMLSelectElement>(`select[data-gov-estate][data-region-id="${outerId}"]`)!;
    estSel.value = "merchants";
    body.querySelector<HTMLElement>(`[data-action="appointGovernor"][data-region="${outerId}"]`)!.click();
    expect(pack.states[1].politics!.macroRegions!.find(r => r.id === outerId)!.governor.estate).toBe("merchants");

    // Export Macro-Regions CSV & PDF
    csvDownloadMock.mockClear();
    pdfDownloadMock.mockClear();
    document.querySelector<HTMLElement>('[data-action="exportRegionsCsv"]')!.click();
    expect(JSON.stringify(csvDownloadMock.mock.calls[0]?.[2])).toContain("Fiscal Extraction");
    document.querySelector<HTMLElement>('[data-action="exportRegionsPdf"]')!.click();
    expect(JSON.stringify(pdfDownloadMock.mock.calls[0]?.[1])).toContain("Macro-Regions & Governors Summary");

    // Devolve outer region into a v0.4 Subject (Northreach has burg 2)
    const tierSel = body.querySelector<HTMLSelectElement>(`select[data-devolve-tier][data-region-id="${outerId}"]`)!;
    tierSel.value = "march";
    body.querySelector<HTMLElement>(`[data-action="devolveRegion"][data-region="${outerId}"]`)!.click();
    expect(pack.states[1].politics!.macroRegions!).toHaveLength(1);
    const devolved = pack.states.find(s => s?.i > 2 && !s.removed);
    expect(devolved).toBeTruthy();
    expect(Diplomacy.getOverlordId(devolved!.i)).toBe(1);

    // Diplomacy tab renders Integrate / Cancel for non-tributary subjects
    Diplomacy.setEditMode("sandbox");
    StateOverview.open(1, "diplomacy");
    const dipBody = document.getElementById("stateOverviewBody")!;
    dipBody.querySelector<HTMLElement>(`[data-action="startSubjectIntegration"][data-id="${devolved!.i}"]`)!.click();
    expect(devolved!.diplomacyMeta?.integration?.overlordId).toBe(1);
    expect(dipBody.textContent).toContain("Integrating");

    dipBody.querySelector<HTMLElement>(`[data-action="cancelSubjectIntegration"][data-id="${devolved!.i}"]`)!.click();
    expect(devolved!.diplomacyMeta?.integration).toBeUndefined();
  });

  it("renders Politics tab regime mechanics, institutions, living cabinet, chronicle, and multi-privilege estates", () => {
    pack.states[1].economy.treasuryReserve = 400;
    pack.states[1].form = "Monarchy";
    pack.states[1].politics = {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "parliamentary",
        judiciary: "independent",
        franchise: "wealth",
        structure: "unitary"
      },
      privileges: ["noble_tax_exemption"]
    };
    Politics.backfillDefaults();
    StateOverview.open(1, "politics");
    const body = document.getElementById("stateOverviewBody")!;

    expect(body.textContent).toContain("Head of Government");
    expect(body.textContent).toContain("Regime-Specific Governance Mechanics");
    expect(body.textContent).toContain("State Institutions & Administrative Expansion");
    expect(body.textContent).toContain("Available Privileges (Max 2/estate)");

    // Fund Chancery institution
    body.querySelector<HTMLElement>('[data-action="upgradeInstitution"][data-inst="chancery"]')!.click();
    expect(pack.states[1].politics!.institutions?.chancery).toBe(1);

    // Adjust Crown Authority & Abdicate -> shows Chronicle
    const prevAuth = Politics.analyze(1)!.regimeState.crownAuthority!;
    body.querySelector<HTMLElement>('[data-action="adjustCrownAuthority"][data-delta="10"]')!.click();
    expect(Politics.analyze(1)!.regimeState.crownAuthority).toBe(prevAuth + 10);

    body.querySelector<HTMLElement>('[data-action="abdicateRuler"]')!.click();
    expect(body.textContent).toContain("Ruler & Administration Chronicle");
  });
});
