// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/renderers/layers", () => ({ Layers: { show: vi.fn(), hide: vi.fn(), draw: vi.fn(), isOn: () => false } }));
vi.mock("@/ui/tooltips", () => ({ tip: vi.fn(), clearMainTip: vi.fn(), loadingTip: { start: vi.fn(), end: vi.fn() } }));
vi.mock("@/ui/map/viewbox-events", () => ({ applyDefaultViewboxEvents: vi.fn() }));
vi.mock("@/ui/dialog/highlighting", () => ({ applyLineHighlighting: vi.fn() }));
vi.mock("@/ui/dialog/sorting", () => ({
  bindColumnSorting: vi.fn(),
  sortDataByColumns: (_id: string, data: unknown[]) => data
}));
vi.mock("@/ui/map/annex-mode", () => ({ createAnnexMode: () => ({ toggle: vi.fn() }) }));
vi.mock("@/model/story/notes", () => ({ Notes: {} }));
vi.mock("@/controllers", () => ({ Controllers: {} }));
vi.mock("@/model/political/emblems-generator", () => ({ Emblems: {} }));
vi.mock("@/renderers/draw-emblems", () => ({ redrawEmblem: vi.fn(), redrawEmblems: vi.fn(), removeEmblem: vi.fn() }));
vi.mock("@/renderers/emblems/renderer", () => ({ EmblemRenderer: { trigger: vi.fn() } }));
vi.mock("@/renderers/overlays/fogging", () => ({ fog: vi.fn(), unfog: vi.fn() }));
vi.mock("@/ui/map/highlight", () => ({ highlightElement: vi.fn(), highlightOutline: vi.fn() }));

import { Accounts } from "@/model/economy/accounts";
import { Goods } from "@/model/economy/goods-generator";
import { Names } from "@/model/society/names-generator";
import { Layers } from "@/renderers/layers";
import { Dialog } from "@/ui/dialog/dialog";
import { DIALOGS_MARKUP } from "@/ui/dialog/dialog-testing";
import { dialogState } from "@/ui/dialog/state";
import { ProvincesEditor } from "./provinces-editor";

beforeEach(() => {
  vi.clearAllMocks();
  dialogState.clear();
  document.body.innerHTML = /* html */ `<svg></svg><input id="uiSize" value="1" />${DIALOGS_MARKUP}`;
  (SVGElement.prototype as unknown as { getBBox: () => object }).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 });

  // a fresh map: the generator leaves province statistics for the editor to collect
  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      province: [1, 2, 2],
      area: [100, 200, 200],
      pop: [1, 2, 3],
      burg: [0, 0, 0],
      culture: [2, 0, 2],
      development: [0, 0, 0]
    },
    burgs: [{}],
    states: [
      { i: 0, name: "Neutrals" },
      { i: 1, name: "Land", fullName: "Land", color: "#ff0000", culture: 1 }
    ],
    provinces: [
      0,
      { i: 1, state: 1, center: 0, name: "One", fullName: "One", color: "#00ff00", burg: 0 },
      { i: 2, state: 1, center: 1, name: "Two", fullName: "Two", color: "#0000ff", burg: 0 }
    ]
  } as unknown as typeof globalThis.pack;
});

afterEach(() => {
  Dialog.destroy("provincesEditor");
  vi.restoreAllMocks();
});

describe("ProvincesEditor name regeneration", () => {
  beforeEach(() => {
    vi.spyOn(Names, "getCultureShort").mockImplementation(culture => `Culture${culture}`);
    vi.spyOn(Names, "getState").mockImplementation(name => name);
  });

  it("uses each province's local culture, including Wildlands, and updates names and labels", () => {
    Object.assign(pack.provinces[1], { fullName: "County of One", label: { text: "One|County", dx: 5 } });
    ProvincesEditor.open();
    document.querySelector<HTMLButtonElement>("#regenerateProvinceNames")!.click();

    expect(pack.provinces[1]).toMatchObject({
      name: "Culture2",
      fullName: "County of Culture2",
      label: { text: "Culture2|County", dx: 5 }
    });
    expect(pack.provinces[2].name).toBe("Culture0");
    expect(document.querySelector<HTMLInputElement>('[data-id="1"] .name')!.value).toBe("Culture2");
    expect(Layers.draw).toHaveBeenCalledExactlyOnceWith("labels");
  });

  it("respects locks, removed provinces, and both state and search filters", () => {
    pack.provinces[1].lock = true;
    pack.provinces[2].tags = ["selected"];
    pack.provinces.push(
      { ...pack.provinces[2], i: 3, name: "Other state", state: 2 },
      { ...pack.provinces[2], i: 4, name: "Removed", removed: true },
      { ...pack.provinces[2], i: 5, name: "Search excluded", tags: [] }
    );
    pack.provinces[1].tags = ["selected"];
    dialogState.set("provincesEditor", "filters", { stateId: 1, search: "selected" });
    ProvincesEditor.open();
    document.querySelector<HTMLButtonElement>("#regenerateProvinceNames")!.click();

    expect(pack.provinces.slice(1).map(province => province.name)).toEqual([
      "One",
      "Culture0",
      "Other state",
      "Removed",
      "Search excluded"
    ]);
    expect(Names.getCultureShort).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("renames matching provinces beyond the first table page", () => {
    for (let i = 3; i <= 105; i++) pack.provinces.push({ ...pack.provinces[1], i, name: `Province${i}` });
    ProvincesEditor.open();
    expect(document.querySelector('[data-id="105"]')).toBeNull();
    document.querySelector<HTMLButtonElement>("#regenerateProvinceNames")!.click();

    expect(pack.provinces[105].name).toBe("Culture2");
    expect(Names.getCultureShort).toHaveBeenCalledTimes(105);
  });
});

describe("ProvincesEditor.showChart", () => {
  it("sizes the treemap from freshly collected statistics without opening the editor", () => {
    ProvincesEditor.showChart();

    const heights = [...document.querySelectorAll("#provincesTree rect")].map(rect => +rect.getAttribute("height")!);
    expect(heights).toHaveLength(2);
    for (const height of heights) expect(height).toBeGreaterThan(0);
    expect(pack.provinces[1]).toMatchObject({ area: 100, rural: 1 });
    expect(pack.provinces[2]).toMatchObject({ area: 400, rural: 5 });
  });
});

describe("ProvincesEditor view modes", () => {
  it("switches between General, Economics, Goods, and Trade view modes", () => {
    vi.spyOn(Accounts, "ofProvince").mockImplementation(id =>
      id === 1
        ? ({
            people: 100,
            urbanPeople: 40,
            rural: 120,
            manufacturing: 80,
            trade: 45,
            product: 245,
            wealth: 2.45,
            prosperity: 0.72,
            living: { urban: null, rural: null },
            levels: { urban: [], rural: [] },
            output: [0, 90, 50],
            taxes: { salesTax: 12, tariffs: 4, pollTax: 6, marketFees: 3 },
            spent: 15,
            pocketed: 1
          } as ReturnType<typeof Accounts.ofProvince>)
        : null
    );
    vi.spyOn(Accounts, "getProvinceGoods").mockImplementation(id =>
      id === 1
        ? [
            { goodId: 1, units: 120, value: 90, ruralUnits: 120, ruralValue: 90, urbanUnits: 0, urbanValue: 0 },
            { goodId: 2, units: 25, value: 50, ruralUnits: 0, ruralValue: 0, urbanUnits: 25, urbanValue: 50 }
          ]
        : null
    );
    vi.spyOn(Accounts, "getProvinceTrade").mockImplementation(id =>
      id === 1
        ? {
            exports: 160,
            imports: 95,
            partners: new Map([[2, { exports: 160, imports: 95 }]]),
            exported: [0, 160],
            imported: [0, 0, 95],
            exportedUnits: [0, 10],
            importedUnits: [0, 0, 5]
          }
        : null
    );
    vi.spyOn(Goods, "get").mockImplementation(id =>
      id === 1
        ? ({ name: "Grain", icon: "🌾", unit: "ton", value: 0.75 } as any)
        : id === 2
          ? ({ name: "Iron", icon: "⛏️", unit: "ingot", value: 2 } as any)
          : undefined
    );

    ProvincesEditor.open();

    const generalBtn = document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="general"]')!;
    const economyBtn = document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="economy"]')!;
    const goodsBtn = document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="goods"]')!;
    const tradeBtn = document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="trade"]')!;

    expect(generalBtn.classList.contains("pressed")).toBe(true);
    let hiddenStyle = document.getElementById("provincesEditorColumnsStyle")?.textContent ?? "";
    expect(hiddenStyle).toContain('[data-col="product"]');
    expect(hiddenStyle).toContain('[data-col="ruralGoods"]');
    expect(hiddenStyle).toContain('[data-col="craftedGoods"]');
    expect(hiddenStyle).toContain('[data-col="topGoods"]');
    expect(hiddenStyle).toContain('[data-col="exports"]');

    economyBtn.click();
    expect(economyBtn.classList.contains("pressed")).toBe(true);
    expect(generalBtn.classList.contains("pressed")).toBe(false);
    hiddenStyle = document.getElementById("provincesEditorColumnsStyle")?.textContent ?? "";
    expect(hiddenStyle).not.toContain('[data-col="product"]');
    expect(hiddenStyle).not.toContain('[data-col="taxes"]');
    expect(document.querySelector('[data-id="1"] [data-col="product"]')?.textContent).toContain("245");

    goodsBtn.click();
    expect(goodsBtn.classList.contains("pressed")).toBe(true);
    hiddenStyle = document.getElementById("provincesEditorColumnsStyle")?.textContent ?? "";
    expect(hiddenStyle).not.toContain('[data-col="goodsCount"]');
    expect(hiddenStyle).not.toContain('[data-col="goodsOutput"]');
    expect(hiddenStyle).not.toContain('[data-col="ruralGoods"]');
    expect(hiddenStyle).not.toContain('[data-col="craftedGoods"]');
    expect(hiddenStyle).not.toContain('[data-col="topGoods"]');
    expect(document.querySelector('[data-id="1"] [data-col="goodsCount"]')?.textContent).toBe("2");
    expect(document.querySelector('[data-id="1"] [data-col="goodsOutput"]')?.textContent).toContain("140");
    expect(document.querySelector('[data-id="1"] [data-col="ruralGoods"]')?.textContent).toContain("Grain 120 ton");
    expect(document.querySelector('[data-id="1"] [data-col="craftedGoods"]')?.textContent).toContain("Iron 25 ingot");
    expect(document.querySelector('[data-id="1"] [data-col="topGoods"]')?.textContent).toContain("Grain");

    tradeBtn.click();
    expect(tradeBtn.classList.contains("pressed")).toBe(true);
    hiddenStyle = document.getElementById("provincesEditorColumnsStyle")?.textContent ?? "";
    expect(hiddenStyle).not.toContain('[data-col="exports"]');
    expect(hiddenStyle).not.toContain('[data-col="partners"]');
    expect(document.querySelector('[data-id="1"] [data-col="tradeBalance"]')?.textContent).toContain("+");
    expect(document.querySelector('[data-id="1"] [data-col="partners"]')?.textContent).toContain("Two");
  });

  it("downloads a PDF detailing the selected view mode and state provinces", async () => {
    pack.states.push({ i: 2, name: "Kingdom Two", fullName: "Kingdom of Two", color: "#00ff00", culture: 1 } as any);
    pack.provinces.push({
      i: 3,
      state: 2,
      center: 2,
      name: "ForeignProv",
      fullName: "ForeignProv",
      color: "#999999",
      burg: 0
    } as any);

    vi.spyOn(Accounts, "ofProvince").mockImplementation(id =>
      id === 1
        ? ({
            people: 100,
            urbanPeople: 40,
            rural: 120,
            manufacturing: 80,
            trade: 45,
            product: 245,
            wealth: 2.45,
            prosperity: 0.72,
            living: { urban: null, rural: null },
            levels: { urban: [], rural: [] },
            output: [0, 90, 50],
            taxes: { salesTax: 12, tariffs: 4, pollTax: 6, marketFees: 3 },
            spent: 15,
            pocketed: 1
          } as ReturnType<typeof Accounts.ofProvince>)
        : null
    );
    vi.spyOn(Accounts, "getProvinceTrade").mockImplementation(id =>
      id === 1
        ? {
            exports: 160,
            imports: 95,
            partners: new Map([[2, { exports: 160, imports: 95 }]]),
            exported: [0, 160],
            imported: [0, 0, 95],
            exportedUnits: [0, 10],
            importedUnits: [0, 0, 5]
          }
        : null
    );
    vi.spyOn(Goods, "get").mockImplementation(id =>
      id === 1 ? ({ name: "Grain", icon: "🌾" } as any) : id === 2 ? ({ name: "Iron", icon: "⛏️" } as any) : undefined
    );

    const downloads: { filename: string; blob: Blob }[] = [];
    let latestBlob: Blob | null = null;
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: (blob: Blob) => {
        latestBlob = blob;
        return "blob:pdf-test";
      }
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn()
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      if (latestBlob) downloads.push({ filename: this.download, blob: latestBlob });
    });

    ProvincesEditor.open();
    const pdfBtn = document.getElementById("provincesExportPdf") as HTMLButtonElement;
    expect(pdfBtn).not.toBeNull();

    // Economics mode for selected State 1 ("Land")
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="economy"]')!.click();
    pdfBtn.click();

    // Trade mode for selected State 1 ("Land")
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="trade"]')!.click();
    pdfBtn.click();

    // Goods mode for All States (-1)
    const stateFilter = document.getElementById("provincesFilterState") as HTMLSelectElement;
    stateFilter.value = "-1";
    stateFilter.dispatchEvent(new Event("change"));
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="goods"]')!.click();
    pdfBtn.click();

    expect(downloads).toHaveLength(3);

    expect(downloads[0].blob.type).toBe("application/pdf");
    expect(downloads[0].filename).toMatch(/Provinces Land Economics.*\.pdf$/);
    const econText = await downloads[0].blob.text();
    expect(econText.startsWith("%PDF-1.4")).toBe(true);
    expect(econText).toContain("Land - Provinces \\(Economics\\)");
    expect(econText).toContain("One");
    expect(econText).toContain("245");
    expect(econText).not.toContain("ForeignProv");

    expect(downloads[1].filename).toMatch(/Provinces Land Trade.*\.pdf$/);
    const tradeText = await downloads[1].blob.text();
    expect(tradeText).toContain("Land - Provinces \\(Trade\\)");
    expect(tradeText).toContain("Two \\(+160/-95\\)");
    expect(tradeText).not.toContain("ForeignProv");

    expect(downloads[2].filename).toMatch(/Provinces All States Goods.*\.pdf$/);
    const goodsText = await downloads[2].blob.text();
    expect(goodsText).toContain("All States - Provinces \\(Goods\\)");
    expect(goodsText).toContain("Grain \\(90\\)");
    expect(goodsText).toContain("ForeignProv");
  });

  it("downloads mode-specific CSV files for General, Economics, Goods, and Trade views separately", async () => {
    vi.spyOn(Accounts, "ofProvince").mockImplementation(id =>
      id === 1
        ? ({
            people: 100,
            urbanPeople: 40,
            rural: 120,
            manufacturing: 80,
            trade: 45,
            product: 245,
            wealth: 2.45,
            prosperity: 0.72,
            living: { urban: null, rural: null },
            levels: { urban: [], rural: [] },
            output: [0, 90, 50],
            taxes: { salesTax: 12, tariffs: 4, pollTax: 6, marketFees: 3 },
            spent: 15,
            pocketed: 1
          } as ReturnType<typeof Accounts.ofProvince>)
        : null
    );
    vi.spyOn(Accounts, "getProvinceGoods").mockImplementation(id =>
      id === 1
        ? [
            { goodId: 1, units: 120, value: 90, ruralUnits: 120, ruralValue: 90, urbanUnits: 0, urbanValue: 0 },
            { goodId: 2, units: 25, value: 50, ruralUnits: 0, ruralValue: 0, urbanUnits: 25, urbanValue: 50 }
          ]
        : null
    );
    vi.spyOn(Accounts, "getProvinceTrade").mockImplementation(id =>
      id === 1
        ? {
            exports: 160,
            imports: 95,
            partners: new Map([[2, { exports: 160, imports: 95 }]]),
            exported: [0, 160],
            imported: [0, 0, 95],
            exportedUnits: [0, 10],
            importedUnits: [0, 0, 5]
          }
        : null
    );
    vi.spyOn(Goods, "get").mockImplementation(id =>
      id === 1
        ? ({ name: "Grain", icon: "🌾", unit: "ton" } as any)
        : id === 2
          ? ({ name: "Iron", icon: "⛏️", unit: "ingot" } as any)
          : undefined
    );

    const downloads: { filename: string; blob: Blob }[] = [];
    let latestBlob: Blob | null = null;
    Object.defineProperty(window.URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: (blob: Blob) => {
        latestBlob = blob;
        return "blob:csv-test";
      }
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn()
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      if (latestBlob) downloads.push({ filename: this.download, blob: latestBlob });
    });

    ProvincesEditor.open();
    const csvBtn = document.getElementById("provincesExport") as HTMLButtonElement;

    // 1. General CSV (classic import-compatible format)
    csvBtn.click();

    // 2. Economics CSV
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="economy"]')!.click();
    csvBtn.click();

    // 3. Goods CSV (with units + rural vs crafted breakdown)
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="goods"]')!.click();
    csvBtn.click();

    // 4. Trade CSV
    document.querySelector<HTMLButtonElement>('#provincesViewModes button[data-mode="trade"]')!.click();
    csvBtn.click();

    expect(downloads).toHaveLength(4);

    expect(downloads[0].filename).toMatch(/Provinces .*\.csv$/);
    expect(downloads[0].filename).not.toMatch(/Economics|Goods|Trade/);
    const generalCsv = await downloads[0].blob.text();
    expect(generalCsv).toContain("Id,Province,Full Name,Form,State,Color,Capital,Area");
    expect(generalCsv).toContain("1,One,One");

    expect(downloads[1].filename).toMatch(/Provinces Land Economics.*\.csv$/);
    const econCsv = await downloads[1].blob.text();
    expect(econCsv).toContain("GDP,Wealth,Rural,Craft,Margin,Total Taxes,Sales Tax,Tariffs,Poll Tax,Market Fees");
    expect(econCsv).toContain("245,2.45,120,80,45,25,12,4,6,3");

    expect(downloads[2].filename).toMatch(/Provinces Land Goods.*\.csv$/);
    const goodsCsv = await downloads[2].blob.text();
    expect(goodsCsv).toContain(
      "Distinct Goods,Total Units,Total Output Value,Rural Output,Manufacturing,Deposits,Rural Goods Detail,Crafted Goods Detail"
    );
    expect(goodsCsv).toContain("Grain: 120 ton");
    expect(goodsCsv).toContain("Iron: 25 ingot");

    expect(downloads[3].filename).toMatch(/Provinces Land Trade.*\.csv$/);
    const tradeCsv = await downloads[3].blob.text();
    expect(tradeCsv).toContain(
      "Exports,Imports,Net Balance,Trade Margin,Total Taxes,Partner Count,Exported Goods,Imported Goods,Trade Partners"
    );
    expect(tradeCsv).toContain("Grain: 10 ton (160)");
    expect(tradeCsv).toContain("Iron: 5 ingot (95)");
    expect(tradeCsv).toContain("Two (+160/-95)");
  });
});
