import { beforeEach, describe, expect, it, vi } from "vitest";
import { synthesizeRegime } from "@/data/politics";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Prosperity } from "@/model/economy/prosperity";
import { Politics } from "./politics";
import { Stability } from "./stability";
import { noFinance, type State } from "./states-generator";

function setupMockWorld(optionsOverride?: { dev?: number; provinces?: number; inflation?: number; afford?: number }) {
  const dev = optionsOverride?.dev ?? 52;
  const provCount = optionsOverride?.provinces ?? 2;
  const inflation = optionsOverride?.inflation ?? 0.01;
  const afford = optionsOverride?.afford ?? 0.9;

  (globalThis as { seed?: string }).seed = "test-politics-seed";
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: {
        population: { scale: 1000, urbanization: { rate: 1 } }
      },
      military: { units: [{ name: "infantry", power: 1 }] }
    }
  } as any;

  const provinces: any[] = [{ i: 0 }];
  const stateProvinces: number[] = [];
  const cellsState: number[] = [];
  const cellsProv: number[] = [];
  const cellsPop: number[] = [];
  const cellsDev: number[] = [];
  const cellsRel: number[] = [];
  const cellsCult: number[] = [];
  const cellsBurg: number[] = [];
  const cellsF: number[] = [];
  const burgs: any[] = [{ i: 0 }, { i: 1, name: "Alderwick", cell: 0, x: 100, y: 100, state: 1, population: 20 }];

  for (let p = 1; p <= provCount; p++) {
    const cellIdx = p - 1;
    if (p > 1) {
      burgs.push({ i: p, name: `Burg${p}`, cell: cellIdx, x: 100 + p * 80, y: 100, state: 1, population: 10 });
    }
    provinces.push({ i: p, state: 1, name: `Prov${p}`, burg: p, rural: 40, urban: 10 });
    stateProvinces.push(p);
    cellsState.push(1);
    cellsProv.push(p);
    cellsPop.push(40);
    cellsDev.push(dev);
    cellsRel.push(1);
    cellsCult.push(1);
    cellsBurg.push(p);
    cellsF.push(1);
  }

  globalThis.pack = {
    deals: [[1]],
    provinces,
    burgs,
    cells: {
      i: stateProvinces.map((_, idx) => idx),
      state: cellsState,
      province: cellsProv,
      pop: cellsPop,
      development: cellsDev,
      religion: cellsRel,
      culture: cellsCult,
      burg: cellsBurg,
      f: cellsF
    },
    states: [
      { i: 0, name: "Neutrals", economy: noFinance() },
      {
        i: 1,
        name: "Aurelia",
        form: "Monarchy",
        formName: "Kingdom",
        capital: 1,
        culture: 1,
        rural: 40 * provCount,
        urban: 10 * provCount,
        provinces: stateProvinces,
        military: [{ a: 1.5, u: { infantry: 1.5 } }],
        economy: {
          ...noFinance(),
          doctrine: "mercantilist",
          salesTax: 0.08,
          pollTax: 0.06,
          landTax: 0.05,
          exportDuty: 0.04,
          inflation,
          budget: {
            ...noFinance().budget,
            corruption: 8,
            court: 20,
            military: 20,
            infrastructure: 15,
            administration: 20
          },
          spent: { court: 20, military: 20, infrastructure: 15, administration: 20 }
        }
      } as unknown as State
    ]
  } as any;

  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 50 * provCount,
    urbanPeople: 10 * provCount,
    rural: 100,
    manufacturing: 100,
    trade: 80,
    product: 280,
    taxes: 24,
    prosperity: 0.45,
    strata: {
      gini: 0.32,
      eliteToPeasantRatio: 4,
      stapleAffordability: afford,
      bankingLiquidity: 40,
      strata: {
        elites: { id: "elites", people: 2, income: 60, wage: 30, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 5, income: 70, wage: 14, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 13, income: 65, wage: 5, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 40, income: 85, wage: 2.1, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);
  vi.spyOn(Prosperity, "getRuralCell").mockReturnValue({ living: { prosperity: 0.4 } } as any);
  vi.spyOn(Prosperity, "getBurg").mockReturnValue({ prosperity: 0.45 } as any);
  Politics.clearCache();
}

beforeEach(() => {
  vi.restoreAllMocks();
  setupMockWorld();
});

describe("synthesizeRegime", () => {
  it("resolves distinct regime families and forms cleanly", () => {
    expect(
      synthesizeRegime({
        executive: "hereditary_monarch",
        legislature: "parliamentary",
        judiciary: "independent",
        franchise: "wealth",
        structure: "unitary"
      }).family
    ).toBe("monarchy");

    expect(
      synthesizeRegime({
        executive: "collective_council",
        legislature: "oligarchic_senate",
        judiciary: "independent",
        franchise: "wealth",
        structure: "unitary"
      }).stateForm
    ).toBe("Republic");

    expect(
      synthesizeRegime({
        executive: "supreme_cleric",
        legislature: "none",
        judiciary: "estate_clerical",
        franchise: "none",
        structure: "unitary"
      }).family
    ).toBe("theocracy");

    expect(
      synthesizeRegime({
        executive: "military_dictator",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      }).family
    ).toBe("military");

    expect(
      synthesizeRegime({
        executive: "tribal_chief",
        legislature: "tribal_assembly",
        judiciary: "estate_clerical",
        franchise: "universal",
        structure: "confederation"
      }).stateForm
    ).toBe("Union");
  });
});

describe("PoliticsModule generation, estates, parliament, admin & reforms", () => {
  it("backfills state.politics non-destructively without overwriting legacy forms", () => {
    pack.states[1].form = "Republic";
    pack.states[1].formName = "Most Serene Republic";
    delete pack.states[1].politics;

    Politics.backfillDefaults();
    expect(pack.states[0].politics?.defaultEditMode).toBe("reform");
    expect((pack.states[1] as State).politics?.constitution).toBeDefined();
    expect(pack.states[1].form).toBe("Republic");
    expect(pack.states[1].formName).toBe("Most Serene Republic");
  });

  it("computes normalized estate clout (100%) and responds to taxes and privileges", () => {
    Politics.backfillDefaults();
    const baseSnap = Politics.analyze(1)!;
    const cloutSum = baseSnap.estates.reduce((s, e) => s + e.clout, 0);
    expect(cloutSum).toBeCloseTo(100, 1);

    const merchantsBase = baseSnap.estates.find(e => e.id === "merchants")!;
    pack.states[1].economy.salesTax = 0.28;
    pack.states[1].politics!.privileges = ["merchant_monopoly"];
    Politics.clearCache();
    const nextSnap = Politics.analyze(1)!;
    const merchantsNext = nextSnap.estates.find(e => e.id === "merchants")!;
    expect(merchantsNext.clout).toBeGreaterThan(merchantsBase.clout);
    expect(merchantsNext.privilegeActive).toBe(true);
  });

  it("builds a 100-seat parliament with ruling coalition only when elected", () => {
    Politics.applyReform(
      1,
      {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      [],
      "instant"
    );
    expect(Politics.analyze(1)!.parliament.isElected).toBe(false);
    expect(Politics.analyze(1)!.parliament.parties).toHaveLength(0);

    const rep = Politics.applyReform(
      1,
      {
        executive: "elected_president",
        legislature: "parliamentary",
        judiciary: "independent",
        franchise: "wealth",
        structure: "federal"
      },
      [],
      "instant"
    )!;
    expect(rep.parliament.isElected).toBe(true);
    const totalSeats = rep.parliament.parties.reduce((s, p) => s + p.seats, 0);
    expect(totalSeats).toBe(100);
    expect(rep.parliament.coalitionSeats).toBeGreaterThan(0);
    expect(pack.states[1].form).toBe("Republic");
  });

  it("applies administrative overextension to Corruption and legitimacy to Stability", () => {
    Politics.backfillDefaults();
    const compactCorr = Corruption.ofState(pack.states[1], 100);
    setupMockWorld({ dev: 10, provinces: 18 });
    pack.states[1].economy.budget.court = 2;
    pack.states[1].economy.spent.court = 0;
    pack.states[1].politics = {
      constitution: {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      privileges: [],
      reformPenalty: 18
    };
    Politics.clearCache();
    const sprawlingSnap = Politics.analyze(1)!;
    expect(sprawlingSnap.admin.overextension).toBeGreaterThan(0);
    expect(sprawlingSnap.admin.corruptionPenalty).toBeGreaterThan(0);
    expect(Corruption.ofState(pack.states[1], 100)).toBeGreaterThan(compactCorr);

    const stab = Stability.get(1)!;
    expect(stab.parts.legitimacy).not.toBe(0);
  });

  it("computes What-If preview and applies reform penalty only in reform mode", () => {
    Politics.applyReform(
      1,
      {
        executive: "hereditary_monarch",
        legislature: "none",
        judiciary: "ruler_prerogative",
        franchise: "none",
        structure: "unitary"
      },
      [],
      "instant"
    );

    const draft = {
      executive: "elected_president" as const,
      legislature: "parliamentary" as const,
      judiciary: "independent" as const,
      franchise: "universal" as const,
      structure: "federal" as const
    };
    const previewReform = Politics.previewReform(1, draft, ["free_commons"], "reform")!;
    const previewInstant = Politics.previewReform(1, draft, ["free_commons"], "instant")!;
    expect(previewReform.transitionPenalty).toBeGreaterThan(0);
    expect(previewInstant.transitionPenalty).toBe(0);

    const applied = Politics.applyReform(1, draft, ["free_commons"], "reform")!;
    expect(applied.legitimacy.reformPenalty).toBe(previewReform.transitionPenalty);
    Politics.decayTransitionPenalties(12);
    expect(Politics.analyze(1)!.legitimacy.reformPenalty).toBe(0);
  });

  it("generates ruler, heir, 4-slot cabinet, and detects shared dynasties", () => {
    Politics.backfillDefaults();
    const snap = Politics.analyze(1)!;
    expect(snap.ruler.name.length).toBeGreaterThan(1);
    expect(snap.ruler.dynasty.length).toBeGreaterThan(1);
    expect(snap.cabinet).toHaveLength(4);

    // Add a second state sharing the same dynasty
    pack.states.push({
      i: 2,
      name: "Boreal",
      culture: 1,
      capital: 1,
      diplomacy: ["", "Ally"],
      provinces: [],
      economy: noFinance(),
      politics: {
        constitution: snap.constitution,
        privileges: [],
        ruler: { ...snap.ruler, name: "Kaelen" },
        successionLaw: "primogeniture",
        cabinet: snap.cabinet
      }
    } as unknown as State);
    Politics.clearCache();
    const updated = Politics.analyze(1)!;
    expect(updated.sharedDynastyStates).toHaveLength(1);
    expect(updated.sharedDynastyStates[0].stateId).toBe(2);
  });

  it("appoints cabinet ministers, runs elections, graduates regencies, and triggers succession crises", () => {
    Politics.backfillDefaults();
    const beforeMerchants = Politics.analyze(1)!.estates.find(e => e.id === "merchants")!.clout;
    const afterAppoint = Politics.appointMinister(1, "chancellor", "merchants")!;
    expect(afterAppoint.cabinet.find(m => m.role === "chancellor")!.estate).toBe("merchants");
    expect(afterAppoint.estates.find(e => e.id === "merchants")!.clout).toBeGreaterThan(beforeMerchants);

    // Term election cycle firing
    Politics.setSuccessionLaw(1, "term_election");
    pack.states[1].politics!.nextElectionMonths = 6;
    const elecEvents = Politics.advanceCycle(12, 2, () => 0.9);
    expect(elecEvents.events.some(e => e.kind === "election")).toBe(true);
    expect(Politics.analyze(1)!.recentEvents.length).toBeGreaterThan(0);

    // Regency graduation at age 16 + mortality/succession crisis under low legitimacy
    Politics.setSuccessionLaw(1, "open_steppe");
    pack.states[1].politics!.ruler = {
      name: "Young Aldric",
      title: "King",
      dynasty: "Alderid",
      age: 15,
      traits: ["popular"],
      tenureMonths: 24,
      inRegency: true,
      regentName: "Lord Regent"
    };
    Politics.advanceCycle(18, 3, () => 0.99);
    expect(Politics.analyze(1)!.ruler.inRegency).toBeFalsy();

    // Force mortality & crisis with low legitimacy (rng = 0)
    pack.states[1].politics!.reformPenalty = 30;
    pack.states[1].politics!.ruler!.age = 82;
    pack.states[1].politics!.heir = { name: "Weak Heir", dynasty: "Alderid", age: 19, traits: [], claimStrength: 30 };
    const deathEvents = Politics.advanceCycle(12, 4, () => 0.0);
    expect(deathEvents.events.some(e => e.kind === "succession_crisis" || e.kind === "succession")).toBe(true);
    expect(Politics.analyze(1)!.ruler.name).toBe("Weak Heir");
    expect(Politics.analyze(1)!.successionCrisis?.active).toBe(true);
  });
});
