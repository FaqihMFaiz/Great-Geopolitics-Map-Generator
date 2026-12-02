import { beforeEach, describe, expect, it, vi } from "vitest";
import { noSubsidies } from "@/data/economic-doctrines";
import { type PolicyDraft, projectStatePolicy } from "@/model/economy/policy-preview";
import { noFinance } from "@/model/political/states-generator";

vi.mock("@/model/economy/accounts", () => ({
  Accounts: {
    ofState: () => ({
      people: 100,
      urbanPeople: 30,
      rural: 400,
      manufacturing: 500,
      trade: 150,
      product: 1050,
      wealth: 10.5,
      prosperity: 0.45
    }),
    getBudget: () => ({
      salesTax: 40,
      exportDuties: 6,
      tariffs: 12,
      landTax: 16,
      transitTolls: 4,
      pollTax: 10,
      pollTaxOwed: 10,
      marketFees: 12,
      markets: 2,
      adjustments: 0,
      corruption: 5,
      subsidies: 4
    }),
    getTrade: () => ({
      exports: 200,
      imports: 180,
      partners: new Map([[2, { exports: 200, imports: 180 }]]),
      exported: [],
      imported: [],
      exportedUnits: [],
      importedUnits: []
    })
  }
}));

vi.mock("@/model/economy/corruption", () => ({
  Corruption: {
    ofState: () => 5,
    getStateTendency: () => 8
  }
}));

vi.mock("@/model/economy/state-orders", () => ({
  StateOrders: {
    getProvision: () => 0.7
  }
}));

vi.mock("@/model/economy/trade-diplomacy", () => ({
  TradeDiplomacy: {
    isBlocked: () => false,
    sameCustomsUnion: () => false,
    getTradePact: () => undefined,
    getStateUnion: () => undefined
  }
}));

vi.mock("@/model/political/stability", () => ({
  Stability: {
    get: () => ({ stability: 0.62, parts: {} })
  }
}));

vi.mock("@/model/political/military-generator", () => ({
  Military: {
    getUpkeep: () => 0.8
  }
}));

function baseDraft(): PolicyDraft {
  const e = pack.states[1].economy;
  return {
    doctrine: e.doctrine,
    salesTax: e.salesTax,
    landTax: e.landTax || 0,
    exportDuty: e.exportDuty || 0,
    transitToll: e.transitToll || 0,
    pollTax: e.pollTax || 0,
    marketFee: e.marketFee || 0,
    budget: { ...e.budget },
    subsidies: { ...noSubsidies(), ...e.subsidies },
    mintingRate: e.mintingRate || 0,
    rules: [...e.tariffs],
    adjustments: [...e.adjustments]
  };
}

describe("projectStatePolicy What-If preview", () => {
  beforeEach(() => {
    globalThis.pack = {
      markets: [{ i: 1, centerBurgId: 1 }],
      burgs: [{ i: 0 }, { i: 1, state: 1 }],
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        {
          i: 1,
          name: "Aurelia",
          rural: 70,
          urban: 30,
          economy: {
            ...noFinance(),
            doctrine: "mercantilist",
            salesTax: 0.1,
            landTax: 0.04,
            exportDuty: 0.03,
            transitToll: 0.02,
            pollTax: 0.1,
            marketFee: 6,
            budget: { court: 15, administration: 20, infrastructure: 25, military: 20, corruption: 8 },
            spent: { court: 15, administration: 20, infrastructure: 25, military: 20 },
            subsidies: { rural: 0, craft: 4, trade: 0 },
            subsidySpent: 4,
            mintingRate: 0,
            inflation: 0,
            collected: 100,
            pocketed: 5,
            treasury: 11,
            tariffs: [{ states: "all", goods: "all", rate: 0.05 }]
          }
        },
        { i: 2, name: "Vesper", economy: noFinance() }
      ]
    } as unknown as typeof pack;
  });

  it("returns zero deltas when draft matches current state policy", () => {
    const res = projectStatePolicy(1, baseDraft());
    expect(res.hasChanges).toBe(false);
    expect(res.deltas).toEqual({ treasury: 0, prosperityPct: 0, tradeBalance: 0, inflationPct: 0, stabilityPct: 0 });
  });

  it("projects higher treasury and lower prosperity & stability when raising sales tax", () => {
    const draft = baseDraft();
    draft.salesTax = 0.25;
    const res = projectStatePolicy(1, draft);
    expect(res.hasChanges).toBe(true);
    expect(res.deltas.treasury).toBeGreaterThan(0);
    expect(res.deltas.prosperityPct).toBeLessThan(0);
    expect(res.deltas.stabilityPct).toBeLessThan(0);
  });

  it("projects positive treasury seigniorage and higher inflation when raising minting", () => {
    const draft = baseDraft();
    draft.mintingRate = 0.2;
    const res = projectStatePolicy(1, draft);
    expect(res.deltas.treasury).toBeGreaterThan(0);
    expect(res.deltas.inflationPct).toBeGreaterThan(0);
    expect(res.deltas.prosperityPct).toBeLessThan(0);
    expect(res.deltas.stabilityPct).toBeLessThan(0);
  });

  it("projects trade balance and inflation shift when embargoing trading partner", () => {
    const draft = baseDraft();
    draft.rules = [{ states: [2], goods: "all", rate: "embargo" }];
    const res = projectStatePolicy(1, draft);
    expect(res.hasChanges).toBe(true);
    expect(res.deltas.tradeBalance).toBeGreaterThan(0); // imports collapse faster than exports
    expect(res.deltas.inflationPct).toBeGreaterThan(0);
  });

  it("projects higher stability when shifting spending to court and infrastructure", () => {
    const draft = baseDraft();
    draft.budget.court = 35;
    draft.budget.infrastructure = 40;
    const res = projectStatePolicy(1, draft);
    expect(res.deltas.stabilityPct).toBeGreaterThan(0);
  });
});
