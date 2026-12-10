import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildEconomicLedgerData,
  buildLedgerPdfDocument,
  formatLedgerCsv,
  sortRows
} from "@/controllers/economy/economic-ledger";
import { DEAL_KINDS } from "@/model/economy/deals";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { noFinance } from "@/model/political/states-generator";
import { buildReportPdf } from "@/services/io/pdf";
import type { Good } from "@/types/economy";

const makeGood = (i: number, name: string, value: number): Good => ({
  i,
  name,
  value,
  carriage: 0.5,
  tags: ["food"],
  unit: "unit",
  icon: "goods-unknown",
  color: "#c88"
});

vi.mock("@/model/economy/accounts", () => ({
  Accounts: {
    getWorld: () => ({ product: 1450, people: 80, manufacturing: 580, rural: 600, trade: 270, prosperity: 0.52 }),
    ofState: (id: number) =>
      id === 1
        ? {
            product: 1000,
            people: 50,
            manufacturing: 450,
            rural: 350,
            trade: 200,
            prosperity: 0.58,
            strata: { stapleAffordability: 0.9 }
          }
        : {
            product: 450,
            people: 30,
            manufacturing: 130,
            rural: 250,
            trade: 70,
            prosperity: 0.41,
            strata: { stapleAffordability: 0.7 }
          },
    ofProvince: () => null,
    getProvinceTrade: () => null,
    getOutput: () => [],
    getTrade: (id: number) =>
      id === 1
        ? { exports: 240, imports: 120, partners: new Map() }
        : { exports: 120, imports: 240, partners: new Map() }
  }
}));

vi.mock("@/model/economy/prosperity", () => ({
  Prosperity: {
    getBurg: (id: number) => ({ prosperity: id === 1 ? 0.65 : 0.4 })
  }
}));

vi.mock("@/model/economy/simulation", () => ({
  ANNUAL_GDP_DAYS: 360,
  DAYS_PER_MONTH: 30,
  EconomySimulation: {
    getClock: () => ({ cycle: 12, months: 36 }),
    isAutoShocks: () => true,
    computeBorrowingRate: () => 0.09,
    getBankingHubs: () => [
      {
        stateId: 1,
        stateName: "Republic of Aurelia",
        color: "#3b82f6",
        score: 82,
        bankingLiquidity: 540,
        interestEarned: 18,
        debtorCount: 1,
        debtorStates: [2]
      }
    ]
  }
}));

describe("EconomicLedger", () => {
  beforeEach(() => {
    options.map.goods = [makeGood(1, "Grain", 2), makeGood(2, "Tools", 12)];
    Goods.sync();

    const burgs: any[] = [{ i: 0 }];
    const markets: any[] = [];
    for (let i = 1; i <= 24; i++) {
      const stateId = i <= 12 ? 1 : 2;
      burgs.push({
        i,
        name: `Burg-${i}`,
        state: stateId,
        cell: i % 2,
        population: 25 + i,
        product: 100 + i * 10,
        treasury: 15 + i,
        production: [[2, 4 + i]]
      });
      markets.push({
        i,
        centerBurgId: i,
        color: stateId === 1 ? "#3b82f6" : "#ef4444",
        rural: { earned: 50 + i * 5, margin: 4 + i },
        goods: { 1: { stock: 10, price: 2 } }
      });
    }

    globalThis.pack = {
      biomes: [
        { i: 0, name: "Ocean" },
        { i: 1, name: "Plains" }
      ],
      states: [
        { i: 0, name: "Neutrals", economy: { ...noFinance(), simCycle: 12, simMonths: 36, shocks: [] } },
        {
          i: 1,
          name: "Aurelia",
          fullName: "Republic of Aurelia",
          color: "#3b82f6",
          economy: {
            ...noFinance(),
            treasuryReserve: 1200,
            debt: 0,
            inflation: 0.015,
            history: [
              {
                cycle: 11,
                gdp: 950,
                treasuryReserve: 1100,
                debt: 0,
                tradeBalance: 90,
                inflation: 0.01,
                prosperity: 55
              },
              {
                cycle: 12,
                gdp: 1000,
                treasuryReserve: 1200,
                debt: 0,
                tradeBalance: 120,
                inflation: 0.015,
                prosperity: 58
              }
            ]
          }
        },
        {
          i: 2,
          name: "Vesper",
          fullName: "Kingdom of Vesper",
          color: "#ef4444",
          economy: {
            ...noFinance(),
            treasuryReserve: 0,
            debt: 640,
            lenderStateId: 1,
            inflation: 0.082,
            history: [
              {
                cycle: 11,
                gdp: 460,
                treasuryReserve: 0,
                debt: 580,
                tradeBalance: -90,
                inflation: 0.07,
                prosperity: 42
              },
              {
                cycle: 12,
                gdp: 450,
                treasuryReserve: 0,
                debt: 640,
                tradeBalance: -120,
                inflation: 0.082,
                prosperity: 41
              }
            ]
          }
        }
      ],
      burgs,
      markets,
      cells: {
        i: [0, 1],
        h: Uint8Array.from([30, 30]),
        market: Uint16Array.from([1, 24]),
        biome: Uint8Array.from([1, 1])
      },
      deals: [[1, 24, 2, DEAL_KINDS.sale, 10, 13, 0.5, 0.5, 0.3]]
    } as unknown as typeof pack;

    Markets.sync();
  });

  it("ranks states, burgs, and markets and exposes reserve, debt, industrial share, and inflation", () => {
    const data = buildEconomicLedgerData();
    expect(data.cycle).toBe(12);
    expect(data.worldGdp).toBe(1450);
    expect(data.worldIndustrialSharePct).toBe(40);
    expect(data.states[0]!.name).toBe("Republic of Aurelia");
    expect(data.states[0]!.industrialSharePct).toBe(45);
    expect(data.states[0]!.reserve).toBe(1200);
    expect(data.states[1]!.debt).toBe(640);
    expect(data.states[1]!.inflationPct).toBe(8.2);
    expect(data.burgs[0]!.burgId).toBe(24);
    expect(data.burgs[0]!.topGood).toBe("Tools");
    expect(data.markets[0]!.marketId).toBe(24);
    expect(data.bankingHubs[0]!.stateId).toBe(1);
    expect(data.spheres).toHaveLength(2);
    expect(data.trends).toHaveLength(2);
  });

  it("supports sorting and Top 20 CSV + valid PDF Report export across all tabs", () => {
    const data = buildEconomicLedgerData();
    const byDebtDesc = sortRows(data.states, "inflationPct", "desc");
    expect(byDebtDesc[0]!.stateId).toBe(2);

    const statesCsv = formatLedgerCsv("states", data);
    expect(statesCsv).toContain("Rank,State,Population,GDP");
    expect(statesCsv).toContain("Republic of Aurelia");

    const spheresCsv = formatLedgerCsv("spheres", data);
    expect(spheresCsv).toContain("Role,Dominant Power");

    const trendsCsv = formatLedgerCsv("trends", data);
    expect(trendsCsv).toContain("Cycle,World Daily GDP");

    const burgsCsv = formatLedgerCsv("burgs", data);
    expect(burgsCsv.split("\r\n")).toHaveLength(21); // header + top 20 burgs

    const marketsCsv = formatLedgerCsv("markets", data);
    expect(marketsCsv.split("\r\n")).toHaveLength(21); // header + top 20 markets

    const doc = buildLedgerPdfDocument(data);
    const pdfText = new TextDecoder().decode(buildReportPdf(doc));
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("Global Economic Ledger");
    expect(pdfText).toContain("World Multi-Cycle Trends");
    const pdfJson = JSON.stringify(doc);
    expect(pdfJson).toContain("State Economic Output & Trade");
    expect(pdfJson).toContain("State Sovereign Finance & Debt");
    expect(pdfJson).toContain("All Burgs by Daily GDP");
    expect(pdfJson).toContain("All Markets by Trade Volume");
    expect(pdfJson).toContain("World Multi-Cycle Economic History");
    const allBurgsTable = doc.blocks.find(b => b.type === "table" && b.title === "All Burgs by Daily GDP");
    expect(allBurgsTable?.type === "table" ? allBurgsTable.rows.length : 0).toBe(data.burgs.length);
  });
});
