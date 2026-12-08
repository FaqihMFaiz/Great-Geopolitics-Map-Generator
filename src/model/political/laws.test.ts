import { beforeEach, describe, expect, it, vi } from "vitest";
import { citizenshipToCulturalPolicy, culturalPolicyToCitizenship, getLawOption, LAW_CATEGORY_IDS } from "@/data/laws";
import { Accounts } from "@/model/economy/accounts";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Prosperity } from "@/model/economy/prosperity";
import { SocialStrata } from "@/model/economy/social-strata";
import { Taxes } from "@/model/economy/taxes";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Diplomacy } from "./diplomacy";
import {
  computeLawModifiers,
  getEducationIndustryDiscount,
  getLawDoctrineSynergy,
  getLawIdeologicalOpinion,
  getLawOutputMultiplier
} from "./law-modifiers";
import { Laws } from "./laws";
import { Politics } from "./politics";
import { noFinance, type State } from "./states-generator";

function setupMockLawWorld() {
  (globalThis as { seed?: string }).seed = "test-laws-seed";
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] }
    }
  } as any;

  globalThis.pack = {
    deals: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ],
    provinces: [
      { i: 0 },
      { i: 1, state: 1, name: "Crownland", burg: 1, rural: 60, urban: 20 },
      { i: 2, state: 2, name: "Freehold", burg: 2, rural: 55, urban: 25 }
    ],
    burgs: [
      { i: 0 },
      { i: 1, name: "Valoria City", cell: 0, x: 100, y: 100, state: 1, population: 20 },
      { i: 2, name: "Port Free", cell: 1, x: 300, y: 100, state: 2, population: 25 }
    ],
    cells: {
      i: [0, 1],
      state: [1, 2],
      province: [1, 2],
      pop: [60, 55],
      development: [35, 65],
      religion: [1, 2],
      culture: [1, 2],
      burg: [1, 2],
      f: [1, 1],
      h: [30, 30]
    },
    states: [
      { i: 0, name: "Neutrals", economy: noFinance() },
      {
        i: 1,
        name: "Kingdom One",
        form: "Monarchy",
        formName: "Kingdom",
        capital: 1,
        culture: 1,
        rural: 60,
        urban: 20,
        provinces: [1],
        military: [{ a: 1.5, u: { infantry: 1.5 } }],
        diplomacy: ["", "x", "Neutral"],
        economy: { ...noFinance(), treasury: 500, gdp: 200, doctrine: "mercantilist", stability: 0.7 }
      } as unknown as State,
      {
        i: 2,
        name: "Republic Two",
        form: "Republic",
        formName: "Republic",
        capital: 2,
        culture: 2,
        rural: 55,
        urban: 25,
        provinces: [2],
        military: [{ a: 1.5, u: { infantry: 1.5 } }],
        diplomacy: ["", "Neutral", "x"],
        economy: { ...noFinance(), treasury: 600, gdp: 240, doctrine: "laissez_faire", stability: 0.75 }
      } as unknown as State
    ]
  } as any;

  vi.spyOn(Accounts, "ofState").mockReturnValue({
    people: 80,
    urbanPeople: 20,
    rural: 100,
    manufacturing: 100,
    trade: 80,
    product: 280,
    taxes: 24,
    prosperity: 0.5,
    strata: {
      gini: 0.3,
      eliteToPeasantRatio: 3,
      stapleAffordability: 0.9,
      bankingLiquidity: 40,
      strata: {
        elites: { id: "elites", people: 2, income: 60, wage: 30, living: 1, foodBurden: 0.1 },
        merchants: { id: "merchants", people: 5, income: 70, wage: 14, living: 0.9, foodBurden: 0.12 },
        artisans: { id: "artisans", people: 13, income: 65, wage: 5, living: 0.7, foodBurden: 0.25 },
        peasants: { id: "peasants", people: 40, income: 85, wage: 2.1, living: 0.6, foodBurden: 0.3 }
      }
    }
  } as any);
  vi.spyOn(Prosperity, "getRuralCell").mockReturnValue({ living: { prosperity: 0.45 } } as any);
  vi.spyOn(Prosperity, "getBurg").mockReturnValue({ prosperity: 0.5 } as any);
  Politics.clearCache();
  Politics.backfillDefaults();
  Politics.analyze(1);
  Politics.analyze(2);
}

describe("Laws domain, legislative bills & cross-system modifiers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    setupMockLawWorld();
  });

  it("generates and backfills all 12 law categories and keeps citizenship synced", () => {
    const s1 = pack.states[1];
    expect(s1.politics?.laws).toBeDefined();
    for (const cat of LAW_CATEGORY_IDS) {
      expect(s1.politics?.laws?.[cat]).toBeTruthy();
      const opt = getLawOption(cat, s1.politics!.laws![cat]);
      expect(opt.id).toBe(s1.politics!.laws![cat]);
    }

    // Partial/legacy deletion is safely restored without overwriting valid entries
    const prevTax = s1.politics!.laws!.taxation;
    delete (s1.politics!.laws as Record<string, string | undefined>).taxation;
    Laws.backfillState(s1);
    expect(s1.politics!.laws!.taxation).toBeTruthy();
    expect(typeof prevTax).toBe("string");

    // Bidirectional culturalPolicy <-> citizenship mapping
    Politics.setCulturalPolicy(1, "pluralist");
    expect(s1.politics?.laws?.citizenship).toBe(culturalPolicyToCitizenship("pluralist"));
    expect(citizenshipToCulturalPolicy("multicultural_charter")).toBe("pluralist");
  });

  it("computes statutory modifiers, sectoral output multipliers, and ideological opinion", () => {
    const s1 = pack.states[1];
    const ensureOpt = (stateId: number, cat: (typeof LAW_CATEGORY_IDS)[number], optId: string) => {
      if (pack.states[stateId].politics?.laws?.[cat] !== optId) {
        expect(Laws.proposeLaw(stateId, cat, optId, "instant").ok).toBe(true);
      }
    };

    ensureOpt(1, "legal_system", "customary_edict");
    ensureOpt(1, "labor_land", "serfdom");
    ensureOpt(1, "taxation", "feudal_dues");
    ensureOpt(1, "policing", "secret_gendarmerie");

    const mods = computeLawModifiers(s1);
    expect(mods.taxEfficiencyMod).not.toBe(0);
    expect(mods.unrestMod).not.toBe(0);
    expect(getLawOutputMultiplier(s1, "rural")).not.toBe(1);
    expect(getLawOutputMultiplier(s1, "craft")).not.toBe(1);
    expect(Politics.analyze(1)).not.toBeNull();

    // Opposite ideological laws yield negative ideological opinion, identical yields positive
    ensureOpt(1, "press_speech", "strict_censorship");
    ensureOpt(1, "church_state", "theocratic_supremacy");
    ensureOpt(1, "education", "no_schooling");

    ensureOpt(2, "legal_system", "constitutional_rights");
    ensureOpt(2, "press_speech", "free_press");
    ensureOpt(2, "church_state", "secular_separation");
    ensureOpt(2, "education", "public_schools");
    ensureOpt(2, "labor_land", "wage_factory_act");

    expect(getLawIdeologicalOpinion(1, 2)).toBeLessThan(0);
    expect(getLawIdeologicalOpinion(1, 1)).toBeGreaterThan(0);
  });

  it("runs multi-cycle bills, compromise cap, push threshold, stall collapse, and AI law toggles", () => {
    const s1 = pack.states[1];
    s1.politics!.constitution.legislature = "advisory_estates";
    const estates = Politics.analyze(1)!.estates;

    const target = s1.politics!.laws!.education === "public_schools" ? "religious_schools" : "public_schools";
    const prop = Laws.proposeLaw(1, "education", target, "reform", estates);
    expect(prop.ok).toBe(true);
    expect(prop.enacted).toBe(false);
    expect(s1.politics?.activeBill?.category).toBe("education");

    // Push blocked under 35% when legislature is active
    const pushEarly = Laws.billAction(1, "push");
    expect(pushEarly.ok).toBe(false);

    // Max 2 compromises (+24 each => >= 60)
    expect(Laws.billAction(1, "compromise").ok).toBe(true);
    expect(Laws.billAction(1, "compromise").ok).toBe(true);
    expect(Laws.billAction(1, "compromise").ok).toBe(false);

    // Push succeeds once >= 35%
    const pushLate = Laws.billAction(1, "push");
    expect(pushLate.ok).toBe(true);
    expect(pushLate.enacted).toBe(true);
    expect(s1.politics?.laws?.education).toBe(target);
    expect(s1.politics?.activeBill).toBeNull();

    // Advance cycles with opposition-heavy bill stalls after 3 setbacks
    const oppEstates = estates.map(e => ({
      ...e,
      clout: e.id === "clergy" || e.id === "nobility" ? 45 : 2
    }));
    if (s1.politics!.laws!.education === "public_schools") {
      Laws.proposeLaw(1, "education", "no_schooling", "instant", oppEstates);
    }
    const propStall = Laws.proposeLaw(1, "education", "public_schools", "reform", oppEstates);
    expect(propStall.ok).toBe(true);
    s1.politics!.activeBill!.progress = 1;
    let failedEventCount = 0;
    for (let i = 1; i <= 5; i++) {
      const evs = Laws.advanceCycle(
        3,
        i,
        () => 0.1,
        () => oppEstates
      );
      failedEventCount += evs.filter(e => e.kind === "law_failed").length;
      if (!s1.politics?.activeBill) break;
    }
    expect(failedEventCount).toBe(1);
    expect(s1.politics?.activeBill).toBeNull();

    // AI reform toggle stops idle AI proposals
    Laws.setAllowAiLawReforms(false);
    expect(Laws.isAllowAiLawReforms()).toBe(false);
    s1.politics!.activeBill = null;
    pack.states[2].politics!.activeBill = null;
    const aiOffEvents = Laws.advanceCycle(
      3,
      10,
      () => 0.05,
      id => Politics.analyze(id)?.estates ?? estates
    );
    expect(aiOffEvents.filter(e => e.kind === "law_proposed")).toHaveLength(0);
  });

  it("integrates with Parliament, Cabinet, Ruler traits, Constitution, Demands & Crises", () => {
    const s1 = pack.states[1];
    s1.politics!.constitution = {
      executive: "hereditary_monarch",
      legislature: "parliamentary",
      judiciary: "independent",
      franchise: "universal",
      structure: "unitary"
    };
    s1.politics!.successionLaw = "term_election";
    s1.politics!.nextElectionMonths = 36;
    s1.politics!.ruler = {
      name: "Edric",
      title: "King",
      dynasty: "Valois",
      age: 40,
      traits: ["pious"],
      tenureMonths: 24
    };
    s1.politics!.cabinet = [
      { role: "chancellor", name: "C1", estate: "nobility", skill: 5, age: 40 },
      { role: "treasurer", name: "T1", estate: "merchants", skill: 5, age: 42 },
      { role: "marshal", name: "M1", estate: "military", skill: 3, age: 45 },
      { role: "envoy", name: "E1", estate: "clergy", skill: 3, age: 39 }
    ];
    Politics.clearCache();

    // Pious ruler blocks secular_separation in reform mode, allowed in instant
    Laws.proposeLaw(1, "church_state", "state_orthodoxy", "instant");
    const blocked = Laws.proposeLaw(1, "church_state", "secular_separation", "reform");
    expect(blocked.ok).toBe(false);
    expect(Laws.proposeLaw(1, "church_state", "secular_separation", "instant").ok).toBe(true);

    // Parliament coalition weighting + snap election + crisis on coalition-opposed push
    s1.politics!.ruler!.traits = ["ambitious"];
    const parlEstates = Politics.analyze(1)!.estates.map(e => ({
      ...e,
      clout: e.id === "nobility" || e.id === "clergy" ? 40 : 5
    }));
    const parl = {
      isElected: true,
      chamberLabel: "Parliament",
      totalSeats: 100,
      coalitionSeats: 60,
      parties: [
        {
          id: "conservatives" as const,
          label: "Cons",
          color: "#333",
          seats: 60,
          share: 60,
          inCoalition: true,
          leadEstate: "nobility" as const
        },
        {
          id: "liberals" as const,
          label: "Libs",
          color: "#555",
          seats: 40,
          share: 40,
          inCoalition: false,
          leadEstate: "merchants" as const
        }
      ]
    };
    s1.politics!.constitution.franchise = "landed";
    Politics.clearCache();
    Laws.proposeLaw(1, "labor_land", "serfdom", "instant");
    const evalOpp = Laws.evaluateBill(1, "labor_land", "wage_factory_act", parlEstates, parl);
    expect(evalOpp.parliamentWeighted).toBe(true);
    expect(evalOpp.coalitionOpposes).toBe(true);
    expect(evalOpp.pushMinProgress).toBe(20);

    Laws.proposeLaw(1, "labor_land", "wage_factory_act", "reform", parlEstates);
    s1.politics!.activeBill!.progress = 22;
    const pushRes = Laws.billAction(1, "push");
    expect(pushRes.ok).toBe(true);
    expect(pushRes.enacted).toBe(true);
    expect(s1.politics?.nextElectionMonths).toBeLessThanOrEqual(3);
    expect(s1.politics?.activeCrisis?.type).toBe("constitutional_revolution");

    // Low estate approval (< 30) spawns LawReformDemand; suppressDemand cools it down
    Laws.proposeLaw(1, "labor_land", "freeholders", "instant");
    const angryEstates = parlEstates.map(e =>
      e.id === "nobility" ? { ...e, approval: 18, clout: 40 } : { ...e, approval: 60 }
    );
    Laws.advanceCycle(
      3,
      5,
      () => 0.9,
      () => angryEstates
    );
    expect((s1.politics?.lawDemands ?? []).length).toBeGreaterThan(0);
    const demandCat = s1.politics!.lawDemands![0].category;
    expect(Laws.suppressDemand(1, demandCat).ok).toBe(true);
    expect(s1.politics!.lawDemands![0].suppressedUntilCycle).toBeGreaterThan(0);
  });

  it("integrates deeply with Economy taxes, strata Gini, shocks, doctrine synergy & commercial trade", () => {
    const s1 = pack.states[1];
    const s2 = pack.states[2];
    (pack.markets as any) = [
      {
        i: 1,
        centerBurgId: 1,
        feePaid: 10,
        rural: { landTax: [[1, 20]], pollTax: [[1, 15, 15]] },
        goods: {}
      }
    ];
    pack.deals = [[1, 1, 1, 0, 1, 10, 20, 4]] as any;

    Laws.proposeLaw(1, "taxation", "feudal_dues", "instant");
    Taxes.collect();
    const feudalCollected = s1.economy.collected;

    Laws.proposeLaw(1, "taxation", "progressive_income", "instant");
    Laws.proposeLaw(1, "welfare", "poor_law_boards", "instant");
    Taxes.collect();
    expect(s1.economy.collected).toBeGreaterThan(feudalCollected);
    expect(s1.economy.welfareSpent).toBeGreaterThan(0);

    // Serfdom raises Gini relative to freeholders + progressive_income; poor_law_boards floors stapleAffordability
    Laws.proposeLaw(1, "labor_land", "serfdom", "instant");
    Laws.proposeLaw(1, "taxation", "feudal_dues", "instant");
    const serfStrata = SocialStrata.summarizeState(1, {
      people: 100,
      urbanPeople: 20,
      rural: 200,
      manufacturing: 100,
      trade: 50,
      prosperity: 0.4,
      burgWealth: [10]
    });

    Laws.proposeLaw(1, "labor_land", "freeholders", "instant");
    Laws.proposeLaw(1, "taxation", "progressive_income", "instant");
    const progStrata = SocialStrata.summarizeState(1, {
      people: 100,
      urbanPeople: 20,
      rural: 200,
      manufacturing: 100,
      trade: 50,
      prosperity: 0.4,
      burgWealth: [10]
    });
    expect(serfStrata.gini).toBeGreaterThan(progStrata.gini);
    expect(progStrata.stapleAffordability).toBeGreaterThanOrEqual(0.68);

    // Welfare + policing mitigate economic shocks
    pack.states[0].economy.shocks = [
      {
        id: "sh1",
        type: "harvestBlight",
        label: "Blight",
        severity: 0.8,
        remainingCycles: 3,
        startedCycle: 1,
        stateId: 1
      },
      {
        id: "sh2",
        type: "plagueStrike",
        label: "Strike",
        severity: 0.8,
        remainingCycles: 3,
        startedCycle: 1,
        stateId: 1
      }
    ];
    Laws.proposeLaw(1, "welfare", "no_relief", "instant");
    Laws.proposeLaw(1, "policing", "local_watch", "instant");
    const unmitFood = EconomicShocks.getFoodOutputMultiplier(0);
    const unmitWork = EconomicShocks.getBurgWorkforceMultiplier(pack.burgs[1] as any);

    Laws.proposeLaw(1, "welfare", "poor_law_boards", "instant");
    Laws.proposeLaw(1, "policing", "civic_constabulary", "instant");
    expect(EconomicShocks.getFoodOutputMultiplier(0)).toBeGreaterThan(unmitFood);
    expect(EconomicShocks.getBurgWorkforceMultiplier(pack.burgs[1] as any)).toBeGreaterThan(unmitWork);

    // Doctrine synergy & education industry discount & commercial trade bonus
    s1.economy.doctrine = "freeTrade";
    Laws.proposeLaw(1, "labor_land", "serfdom", "instant");
    expect(getLawDoctrineSynergy("freeTrade", s1.politics!.laws).efficiencyMod).toBeLessThan(0);
    Laws.proposeLaw(1, "education", "public_schools", "instant");
    Laws.proposeLaw(1, "labor_land", "wage_factory_act", "instant");
    expect(getEducationIndustryDiscount(s1)).toBeLessThan(0.75);

    Laws.proposeLaw(1, "legal_system", "constitutional_rights", "instant");
    Laws.proposeLaw(2, "legal_system", "constitutional_rights", "instant");
    Laws.proposeLaw(2, "labor_land", "wage_factory_act", "instant");
    s1.economy.tradePacts = { 2: "freeTrade" };
    s2.economy.tradePacts = { 1: "freeTrade" };
    expect(TradeDiplomacy.getPactCarriageMultiplier(1, 2)).toBeLessThan(0.8);
  });

  it("integrates deeply with Diplomacy power blocs, subjects, peace law overhaul & crises", () => {
    const s1 = pack.states[1];
    const s2 = pack.states[2];
    s1.diplomacy = ["", "x", "Ally"];
    s2.diplomacy = ["", "Ally", "x"];

    // Aligned laws lift bloc cohesion & opposing laws drag cohesion
    for (const cat of ["legal_system", "press_speech", "citizenship", "church_state", "labor_land"] as const) {
      if (s2.politics!.laws![cat] !== s1.politics!.laws![cat]) {
        Laws.proposeLaw(2, cat, s1.politics!.laws![cat], "instant");
      }
    }
    const blocRes = Diplomacy.createPowerBloc(1, "Concert of Equals", "defensive_league", [2]);
    expect(blocRes.ok).toBe(true);
    const alignedCohesion = blocRes.bloc!.cohesion;
    expect(Diplomacy.getPowerBlocIdeologyShift(blocRes.bloc!)).toBeGreaterThan(0);

    Laws.proposeLaw(1, "citizenship", "core_exclusivity", "instant");
    Laws.proposeLaw(2, "citizenship", "multicultural_charter", "instant");
    Laws.proposeLaw(1, "labor_land", "serfdom", "instant");
    Laws.proposeLaw(2, "labor_land", "wage_factory_act", "instant");
    Laws.proposeLaw(1, "church_state", "theocratic_supremacy", "instant");
    Laws.proposeLaw(2, "church_state", "secular_separation", "instant");
    expect(Diplomacy.getPowerBlocIdeologyShift(blocRes.bloc!)).toBeLessThan(0);
    expect(alignedCohesion).toBeGreaterThan(75);

    // Subject liberty desire & overlord Press Law Alignment
    Diplomacy.setSubjectRelation(1, 2, "vassal", { force: true });
    const libHigh = Diplomacy.getLibertyDesire(2)!.total;
    Laws.proposeLaw(1, "citizenship", "multicultural_charter", "instant");
    for (const cat of ["church_state", "labor_land"] as const) {
      expect(Diplomacy.pressLawAlignment(1, 2, cat).ok).toBe(true);
    }
    expect(s2.politics!.laws!.church_state).toBe(s1.politics!.laws!.church_state);
    expect(Diplomacy.getLibertyDesire(2)!.total).toBeLessThan(libHigh);

    // forcedRegimeChange imposes victor signature laws on defeat
    Diplomacy.releaseSubject(1, 2, false);
    Laws.proposeLaw(1, "press_speech", "free_press", "instant");
    Laws.proposeLaw(2, "press_speech", "strict_censorship", "instant");
    Laws.proposeLaw(2, "labor_land", "serfdom", "instant");
    const warRes = Diplomacy.declareWar(1, 2, "regime_change", { force: true });
    expect(warRes.ok).toBe(true);
    expect(Diplomacy.signPeaceTreaty(warRes.war!.id, { victorSide: "attackers", forcedRegimeChange: true }).ok).toBe(
      true
    );
    expect(s2.politics!.laws!.press_speech).toBe("free_press");
    expect(s2.politics!.laws!.labor_land).toBe(s1.politics!.laws!.labor_land);

    // Separatist crisis opens hotter against core_exclusivity
    Laws.proposeLaw(2, "citizenship", "core_exclusivity", "instant");
    const crisisRes = Diplomacy.startCrisis(1, 2, "separatist_crisis", 2);
    expect(crisisRes.crisis?.tension).toBe(45);
  });
});
