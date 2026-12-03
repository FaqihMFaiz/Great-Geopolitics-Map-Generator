import { beforeEach, describe, expect, it } from "vitest";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import { Diplomacy } from "./diplomacy";
import { noFinance } from "./states-generator";

function setupDiplomacyWorld() {
  globalThis.options = {
    map: {
      units: { population: { scale: 1000, urbanization: { rate: 1 } } },
      military: { units: [{ name: "infantry", power: 1 }] }
    }
  } as any;

  globalThis.pack = {
    cells: {
      i: [0, 1, 2],
      state: [1, 2, 3],
      religion: [1, 1, 2],
      culture: [1, 1, 2],
      pop: [50, 30, 10],
      development: [60, 50, 20]
    },
    cultures: [
      { i: 0, name: "Wilds" },
      { i: 1, name: "Valoric", base: 0, origins: [0] },
      { i: 2, name: "Khoran", base: 1, origins: [0] }
    ],
    religions: [{ i: 0 }, { i: 1, name: "Solarism" }, { i: 2, name: "Moonism" }],
    states: [
      { i: 0, name: "Neutrals", diplomacy: [], economy: noFinance() },
      {
        i: 1,
        name: "Valoria",
        form: "Monarchy",
        culture: 1,
        rural: 80,
        urban: 40,
        cells: 20,
        neighbors: [2, 3],
        diplomacy: ["", "x", "Friendly", "Rival"],
        military: [{ a: 12 }],
        politics: {
          constitution: {
            executive: "hereditary_monarch",
            legislature: "advisory_estates",
            judiciary: "ruler_prerogative",
            franchise: "landed",
            structure: "unitary"
          },
          privileges: [],
          ruler: { name: "Alden", title: "King", dynasty: "Vance", age: 40, traits: [], tenureMonths: 120 }
        },
        economy: { ...noFinance(), treasuryReserve: 500 }
      },
      {
        i: 2,
        name: "Oakhaven",
        form: "Monarchy",
        culture: 1,
        rural: 50,
        urban: 25,
        cells: 15,
        neighbors: [1],
        diplomacy: ["", "Friendly", "x", "Neutral"],
        military: [{ a: 8 }],
        politics: {
          constitution: {
            executive: "hereditary_monarch",
            legislature: "advisory_estates",
            judiciary: "ruler_prerogative",
            franchise: "landed",
            structure: "unitary"
          },
          privileges: [],
          ruler: { name: "Bram", title: "Duke", dynasty: "Vance", age: 35, traits: [], tenureMonths: 48 }
        },
        economy: { ...noFinance(), treasuryReserve: 300 }
      },
      {
        i: 3,
        name: "Drakemoor",
        form: "Republic",
        culture: 2,
        rural: 20,
        urban: 5,
        cells: 8,
        neighbors: [1],
        diplomacy: ["", "Rival", "Neutral", "x"],
        military: [{ a: 3 }],
        politics: {
          constitution: {
            executive: "elected_president",
            legislature: "parliamentary",
            judiciary: "independent",
            franchise: "universal",
            structure: "federal"
          },
          privileges: []
        },
        economy: { ...noFinance(), treasuryReserve: 200 }
      }
    ]
  } as any;

  TradeDiplomacy.setTradePact(1, 2, "freeTrade");
  Pack.markChanged();
  Diplomacy.backfillDefaults();
}

describe("Diplomacy model (v0.4.0)", () => {
  beforeEach(() => {
    setupDiplomacyWorld();
  });

  it("backfills worldDiplomacy root and state diplomacyMeta without overwriting legacy relations", () => {
    expect(pack.states[0].worldDiplomacy).toBeDefined();
    expect(pack.states[0].worldDiplomacy?.editMode).toBe("simulation");
    expect(pack.states[1].diplomacy?.[2]).toBe("Friendly");
    expect(pack.states[1].diplomacy?.[3]).toBe("Rival");
    expect(pack.states[1].diplomacyMeta).toEqual(expect.objectContaining({ infamy: 0, warExhaustion: 0 }));
  });

  it("computes deterministic Great Power rankings ordered by composite strength", () => {
    const rankings = Diplomacy.getGreatPowerRankings();
    expect(rankings).toHaveLength(3);
    expect(rankings[0].stateId).toBe(1);
    expect(rankings[0].rank).toBe(1);
    expect(rankings[0].isGreatPower).toBe(true);
    expect(rankings[0].compositeScore).toBeGreaterThan(rankings[1].compositeScore);
    expect(rankings[1].stateId).toBe(2);
    expect(rankings[2].stateId).toBe(3);
  });

  it("breaks down bilateral opinion with diplomatic, dynastic, trade, and religious drivers", () => {
    const warm = Diplomacy.getBilateralOpinion(1, 2);
    expect(warm.total).toBeGreaterThan(40);
    expect(warm.drivers.some(d => d.key === "dynasty" && d.value > 0)).toBe(true);
    expect(warm.drivers.some(d => d.key === "trade_pact" && d.value > 0)).toBe(true);

    const cold = Diplomacy.getBilateralOpinion(1, 3);
    expect(cold.total).toBeLessThan(-20);
    expect(cold.drivers.some(d => d.key === "relation" && d.value < 0)).toBe(true);
  });

  it("enforces acceptance in simulation mode and allows decrees in sandbox mode", () => {
    const blockedSim = Diplomacy.signTreaty(1, 3, "defensive_pact");
    expect(blockedSim.ok).toBe(false);
    expect(Diplomacy.getActiveTreaties()).toHaveLength(0);

    const okSim = Diplomacy.signTreaty(1, 2, "defensive_pact");
    expect(okSim.ok).toBe(true);
    expect(okSim.treaty?.kind).toBe("defensive_pact");
    expect(Diplomacy.getActiveTreaties(1)).toHaveLength(1);

    Diplomacy.setEditMode("sandbox");
    const okSandbox = Diplomacy.signTreaty(1, 3, "non_aggression");
    expect(okSandbox.ok).toBe(true);
    expect(Diplomacy.getActiveTreaties(1)).toHaveLength(2);
  });

  it("applies infamy, trust loss, and log entry when breaking a treaty", () => {
    const signed = Diplomacy.signTreaty(1, 2, "offensive_alliance");
    expect(signed.ok).toBe(true);
    expect(pack.states[1].diplomacy?.[2]).toBe("Ally");

    const broken = Diplomacy.breakTreaty(signed.treaty!.id, 1);
    expect(broken).toBe(true);
    expect(Diplomacy.getActiveTreaties()).toHaveLength(0);
    expect(pack.states[1].diplomacyMeta?.infamy).toBe(10);
    expect(pack.states[2].diplomacyMeta?.trust[1]).toBeLessThan(50);
    expect(Diplomacy.ensureRoot().log[0].kind).toBe("treaty_broken");
  });

  it("advances cycle to decay infamy, expire treaties, and transfer reparations", () => {
    Diplomacy.setEditMode("sandbox");
    const rep = Diplomacy.signTreaty(1, 3, "reparations", { annualValue: 24, durationMonths: 12 });
    expect(rep.ok).toBe(true);

    pack.states[1].diplomacyMeta!.infamy = 12;
    const beforePayer = pack.states[3].economy.treasuryReserve!;
    const beforePayee = pack.states[1].economy.treasuryReserve!;

    const res1 = Diplomacy.advanceCycle(6, 1, () => 0.9);
    expect(res1.reparationsPaid).toBe(12);
    expect(pack.states[3].economy.treasuryReserve).toBe(beforePayer - 12);
    expect(pack.states[1].economy.treasuryReserve).toBe(beforePayee + 12);
    expect(pack.states[1].diplomacyMeta!.infamy).toBeLessThan(12);

    const res2 = Diplomacy.advanceCycle(6, 2, () => 0.9);
    expect(res2.expiredTreaties).toBe(1);
    expect(Diplomacy.getActiveTreaties()).toHaveLength(0);
  });

  it("manages 5-tier subjects, protectorate preferential trade, liberty desire, and tributes", () => {
    Diplomacy.setEditMode("sandbox");
    expect(Diplomacy.setSubjectRelation(1, 2, "protectorate").ok).toBe(true);
    expect(pack.states[1].diplomacy?.[2]).toBe("Vassal");
    expect(pack.states[2].diplomacy?.[1]).toBe("Suzerain");
    expect(Diplomacy.getSubjectTier(2)).toBe("protectorate");
    expect(TradeDiplomacy.getTradePact(1, 2)).toBe("freeTrade"); // preserves stronger existing Free Trade

    expect(Diplomacy.setSubjectRelation(1, 3, "vassal").ok).toBe(true);
    expect(TradeDiplomacy.getTradePact(1, 3)).toBeNull();
    Diplomacy.setSubjectRelation(1, 3, "protectorate");
    expect(TradeDiplomacy.getTradePact(1, 3)).toBe("preferential");

    const baseLib = Diplomacy.getLibertyDesire(3)!.total;
    const supp = Diplomacy.toggleSupportIndependence(2, 3);
    expect(supp.supporting).toBe(true);
    const boostedLib = Diplomacy.getLibertyDesire(3)!.total;
    expect(boostedLib).toBeGreaterThan(baseLib);

    pack.states[3].diplomacyMeta!.tributeRate = 0.2;
    const subjBefore = pack.states[3].economy.treasuryReserve!;
    const overBefore = pack.states[1].economy.treasuryReserve!;
    const step = Diplomacy.advanceCycle(12, 1, () => 0.9);
    expect(step.tributesPaid).toBeGreaterThan(0);
    expect(pack.states[3].economy.treasuryReserve!).toBeLessThan(subjBefore);
    expect(pack.states[1].economy.treasuryReserve!).toBeGreaterThan(overBefore);

    expect(Diplomacy.releaseSubject(1, 3, false)).toBe(true);
    expect(Diplomacy.getOverlordId(3)).toBeNull();
  });

  it("supports Royal Marriages, dynastic succession claims, Power Blocs, and Anti-Hegemonic Coalitions", () => {
    // 3 is Republic in fixture -> marriage accepted only after making it Monarchy or via sandbox
    const marriageSim = Diplomacy.evaluateTreatyProposal(1, 3, "royal_marriage");
    expect(marriageSim.reasons.some(r => r.label.includes("Non-Monarchy"))).toBe(true);

    Diplomacy.setEditMode("simulation");
    pack.states[3].form = "Monarchy";
    pack.states[3].politics!.ruler = {
      name: "Kael",
      title: "King",
      dynasty: "Vance2",
      age: 30,
      traits: [],
      tenureMonths: 12
    };
    pack.states[3].politics!.successionCrisis = {
      active: true,
      monthsRemaining: 12,
      claimantName: "X",
      claimantEstate: "nobility",
      legitimacyDrag: 10
    };

    const claim = Diplomacy.claimSuccession(1, 3);
    expect(claim.ok).toBe(true);
    expect(pack.states[1].diplomacyMeta?.claimedSuccessionTargets).toContain(3);

    const gpBloc = Diplomacy.createPowerBloc(1, "Valoric Entente", "military_entente", [2]);
    expect(gpBloc.ok).toBe(true);
    expect(Diplomacy.getStateBloc(1)?.name).toBe("Valoric Entente");
    expect(Diplomacy.getStateBloc(2)?.id).toBe(gpBloc.bloc!.id);

    // High infamy triggers an Anti-Hegemonic Coalition against state 1 when 2+ eligible non-bloc neighbors/rivals exist
    Diplomacy.leavePowerBloc(2);
    Diplomacy.dissolvePowerBloc(gpBloc.bloc!.id);
    pack.states[1].diplomacyMeta!.infamy = 60;
    pack.states[2].diplomacy![1] = "Rival";
    pack.states[1].diplomacy![2] = "Rival";
    const coalRes = Diplomacy.evaluateCoalitions();
    expect(coalRes.formed).toBe(1);
    expect(Diplomacy.getCoalitionsTargeting(1)).toHaveLength(1);
  });
});
