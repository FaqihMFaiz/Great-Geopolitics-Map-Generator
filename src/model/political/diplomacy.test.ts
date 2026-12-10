import { beforeEach, describe, expect, it } from "vitest";
import { TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Pack } from "@/model/graph/pack-generator";
import { Diplomacy } from "./diplomacy";
import { noFinance } from "./states-generator";
import { computeProvinceUnrestList } from "./unrest";

function setupDiplomacyWorld() {
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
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
    expect(pack.states[1].diplomacy?.[2]).toBe("Suzerain");
    expect(pack.states[2].diplomacy?.[1]).toBe("Vassal");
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

  it("runs hybrid wars: regiment advance, occupation, war exhaustion unrest, and border-changing peace", () => {
    pack.cells.i = [0, 1, 2, 3] as any;
    pack.cells.state = [1, 2, 3, 3] as any;
    pack.cells.province = [1, 2, 3, 4] as any;
    pack.cells.c = [[1], [0, 2], [1, 3], [2]] as any;
    pack.burgs = [
      { i: 0 },
      { i: 1, name: "Valoria City", cell: 0, x: 50, y: 50, state: 1, capital: 1 },
      { i: 2, name: "Oak City", cell: 1, x: 150, y: 50, state: 2, capital: 1 },
      { i: 3, name: "Drakehold", cell: 2, x: 250, y: 50, state: 3, capital: 1 },
      { i: 4, name: "Borderfort", cell: 3, x: 200, y: 50, state: 3, capital: 0 }
    ] as any;
    pack.provinces = [
      { i: 0 },
      { i: 1, state: 1, name: "Valoric Heart", burg: 1, pole: [50, 50], cells: 1, center: 0, neighbors: [2] },
      { i: 2, state: 2, name: "Oaklands", burg: 2, pole: [150, 50], cells: 1, center: 1, neighbors: [1, 3] },
      { i: 3, state: 3, name: "Drake Capital", burg: 3, pole: [250, 50], cells: 1, center: 2, neighbors: [4] },
      { i: 4, state: 3, name: "Drakemarch", burg: 4, pole: [200, 50], cells: 1, center: 3, neighbors: [2, 3] }
    ] as any;
    pack.states[1].capital = 1;
    pack.states[1].military = [
      { i: 0, a: 20, u: { infantry: 20 }, x: 50, y: 50, bx: 50, by: 50, cell: 0, state: 1 } as any
    ];
    pack.states[3].capital = 3;
    pack.states[3].military = [
      { i: 0, a: 2, u: { infantry: 2 }, x: 250, y: 50, bx: 250, by: 50, cell: 2, state: 3 } as any
    ];

    const decl = Diplomacy.declareWar(1, 3, "conquest", { force: true, targetProvinceId: 4 });
    expect(decl.ok).toBe(true);
    const war = decl.war!;
    expect(pack.states[1].diplomacy![3]).toBe("Enemy");
    expect(Diplomacy.areAtWar(1, 3)).toBe(true);
    expect(Diplomacy.getActiveWars(1)).toHaveLength(1);

    Diplomacy.advanceCycle(3, 1, () => 0.5);
    expect(war.battles).toBeGreaterThanOrEqual(1);
    expect(war.attackerCasualties + war.defenderCasualties).toBeGreaterThan(0);
    expect(pack.states[1].military![0].x).toBeGreaterThan(50);

    // War exhaustion drives unrest in provinces when exhaustion >= 15
    pack.states[1].diplomacyMeta!.warExhaustion = 40;
    const unrestRows = computeProvinceUnrestList(pack.states[1] as any, "pluralist", 0.9, false);
    expect(unrestRows[0]?.drivers).toContain("War exhaustion");

    // Border transfer respects Allow Border Changes toggle
    Diplomacy.setAllowBorderChanges(false);
    const blockedCede = Diplomacy.signPeaceTreaty(war.id, { victorSide: "attackers", cedeProvinceIds: [4] });
    expect(blockedCede.ok).toBe(true);
    expect(blockedCede.cededProvinces).toBe(0);
    expect(pack.provinces[4].state).toBe(3);

    // Re-declare & allow border change -> province transfers and regiments snap home
    const decl2 = Diplomacy.declareWar(1, 3, "conquest", { force: true, targetProvinceId: 4 });
    expect(decl2.ok).toBe(true);
    Diplomacy.advanceCycle(3, 5, () => 0.5);
    Diplomacy.setAllowBorderChanges(true);
    const peace2 = Diplomacy.signPeaceTreaty(decl2.war!.id, {
      victorSide: "attackers",
      reparations: true,
      cedeProvinceIds: [4]
    });
    expect(peace2.cededProvinces).toBe(1);
    expect(pack.provinces[4].state).toBe(1);
    expect(pack.cells.state[3]).toBe(1);
    expect(pack.states[1].military![0].x).toBe(50);
    expect(Diplomacy.hasActiveTreaty(1, 3, "truce")).toBe(true);

    const warHist = Diplomacy.getWarHistory();
    expect(warHist).toHaveLength(2);
    expect(warHist[0].conquests).toHaveLength(1);
    expect(warHist[0].conquests[0]).toMatchObject({ provinceId: 4, fromStateId: 3, toStateId: 1 });
    expect(warHist[0].termsSummary).toContain("War Reparations");
    expect(Diplomacy.getWarHistory(1)).toHaveLength(2);
    expect(Diplomacy.getWarHistory(2)).toHaveLength(0);
  });

  it("manages Great Power Crises through siding, Congress compromise, and war escalation", () => {
    pack.provinces = [
      { i: 0 },
      { i: 1, state: 1, name: "Heartland" },
      { i: 2, state: 2, name: "Midlands" },
      { i: 3, state: 3, name: "Disputed Valley" }
    ] as any;
    Diplomacy.setAllowBorderChanges(true);

    const c1 = Diplomacy.startCrisis(1, 3, "border_flashpoint", 3);
    expect(c1.ok).toBe(true);
    expect(Diplomacy.takeCrisisSide(2, c1.crisis!.id, "defender")).toBe(true);
    expect(c1.crisis!.defenderBackers).toContain(2);

    const comp = Diplomacy.resolveCrisis(c1.crisis!.id, "yield_demand");
    expect(comp.ok).toBe(true);
    expect(comp.war).toBeUndefined();
    expect(pack.provinces[3].state).toBe(1);

    const c2 = Diplomacy.startCrisis(1, 2, "coalition_ultimatum");
    expect(c2.ok).toBe(true);
    const esc = Diplomacy.resolveCrisis(c2.crisis!.id, "escalate_war");
    expect(esc.ok).toBe(true);
    expect(esc.war).toBeDefined();
    expect(Diplomacy.areAtWar(1, 2)).toBe(true);

    const c3 = Diplomacy.startCrisis(1, 3, "border_flashpoint");
    expect(c3.ok).toBe(true);
    pack.states[3].removed = true;
    Diplomacy.advanceCycle(3, 6, () => 0.5);

    const crisisHist = Diplomacy.getCrisisHistory();
    expect(crisisHist).toHaveLength(3);
    expect(crisisHist[0].outcome).toBe("cancelled");
    expect(crisisHist[1].outcome).toBe("escalate_war");
    expect(crisisHist[1].resultingWarId).toBe(esc.war!.id);
    expect(crisisHist[2].outcome).toBe("yield_demand");
    expect(crisisHist[2].conquest?.provinceId).toBe(3);
    expect(Diplomacy.getCrisisHistory(2).length).toBeGreaterThanOrEqual(2);
  });

  it("tracks both military units and crewed personnel casualties across clashes and war history", () => {
    options.map.military.units = [
      { name: "infantry", power: 1, crew: 1 },
      { name: "artillery", power: 12, crew: 8 },
      { name: "fleet", power: 50, crew: 100 }
    ] as any;
    pack.provinces = [
      { i: 0 },
      { i: 1, state: 1, name: "Valoric Heart", center: 0, neighbors: [3] },
      { i: 2, state: 2, name: "Oaklands", center: 1, neighbors: [3] },
      { i: 3, state: 3, name: "Drakemarch", center: 2, neighbors: [1, 2] }
    ] as any;
    pack.states[1].military = [
      { i: 0, a: 12, n: 0, u: { infantry: 10, artillery: 2 }, x: 50, y: 50, bx: 50, by: 50, cell: 0, state: 1 } as any,
      { i: 1, a: 0.05, n: 1, u: { fleet: 0.05 }, x: 60, y: 60, bx: 60, by: 60, cell: 0, state: 1 } as any
    ];
    pack.states[3].military = [
      { i: 0, a: 6, n: 0, u: { infantry: 5, artillery: 1 }, x: 200, y: 50, bx: 200, by: 50, cell: 2, state: 3 } as any,
      { i: 1, a: 0.03, n: 1, u: { fleet: 0.03 }, x: 210, y: 60, bx: 210, by: 60, cell: 2, state: 3 } as any
    ];

    const decl = Diplomacy.declareWar(1, 3, "conquest", { force: true, targetProvinceId: 3 });
    expect(decl.ok).toBe(true);
    const war = decl.war!;

    Diplomacy.advanceCycle(3, 1, () => 0.5);
    Diplomacy.advanceCycle(3, 2, () => 0.5);
    expect(war.battles).toBe(2);
    expect(war.attackerCasualties).toBeGreaterThan(100);
    expect(war.defenderCasualties).toBeGreaterThan(50);
    expect(war.attackerPersonnelCasualties).toBeGreaterThan(war.attackerCasualties);
    expect(war.defenderPersonnelCasualties).toBeGreaterThan(war.defenderCasualties);
    expect(war.attackerUnitCasualties?.infantry ?? 0).toBeGreaterThan(0);
    expect(war.attackerUnitCasualties?.artillery ?? 0).toBeGreaterThan(0);
    expect(war.attackerUnitCasualties?.fleet ?? 0).toBeGreaterThan(0);

    const expectedAtkUnits = war.attackerCasualties;
    const expectedAtkPersonnel = war.attackerPersonnelCasualties;
    const expectedDefUnits = war.defenderCasualties;
    const expectedDefPersonnel = war.defenderPersonnelCasualties;
    const expectedArtillery = war.attackerUnitCasualties?.artillery;

    Diplomacy.signPeaceTreaty(war.id, { whitePeace: true });
    const entry = Diplomacy.getWarHistory()[0];
    expect(entry.attackerCasualties).toBe(expectedAtkUnits);
    expect(entry.attackerPersonnelCasualties).toBe(expectedAtkPersonnel);
    expect(entry.defenderCasualties).toBe(expectedDefUnits);
    expect(entry.defenderPersonnelCasualties).toBe(expectedDefPersonnel);
    expect(entry.attackerUnitCasualties?.artillery).toBe(expectedArtillery);
  });

  it("supports multi-subject overlordship, smart tier/Ally backfill, and bloc auto-membership", () => {
    pack.states[0].worldDiplomacy = undefined;
    pack.states[1].diplomacy = ["", "x", "Suzerain", "Suzerain"];
    pack.states[1].diplomacyMeta = { trust: {}, infamy: 4, warExhaustion: 0, subjectTier: "vassal" } as any;
    pack.states[2].diplomacy = ["", "Vassal", "x", "Ally"];
    pack.states[2].formName = "Marches";
    pack.states[3].diplomacy = ["", "Vassal", "Ally", "x"];
    pack.states[3].formName = "Protectorate";

    Diplomacy.backfillDefaults();

    expect(Diplomacy.getOverlordId(1)).toBeNull();
    expect(pack.states[1].diplomacyMeta?.subjectTier).toBeUndefined();
    expect(Diplomacy.getSubjectIds(1)).toEqual([2, 3]);
    expect(Diplomacy.getSubjectTier(2)).toBe("march");
    expect(Diplomacy.getSubjectTier(3)).toBe("protectorate");

    // Legacy Ally pair backfilled into formal alliance treaty & GP seeded a Hegemonic Sphere with subjects
    const bloc = Diplomacy.getStateBloc(1);
    expect(bloc?.kind).toBe("hegemonic_sphere");
    expect(bloc?.memberIds).toContain(1);
    expect(bloc?.memberIds).toContain(2);
    expect(bloc?.memberIds).toContain(3);

    const pairTreaties = Diplomacy.getTreatiesBetween(2, 3);
    expect(pairTreaties.some(t => t.kind === "defensive_pact" || t.kind === "offensive_alliance")).toBe(true);
    // Breaking that alliance downgrades Ally -> Suspicion
    Diplomacy.breakTreaty(pairTreaties[0].id, 2);
    expect(pack.states[2].diplomacy?.[3]).toBe("Suspicion");
    expect(pack.states[3].diplomacy?.[2]).toBe("Suspicion");
  });

  it("enforces Unknown contact, Rival/Suspicion gating, loyal subject limits, and opinion drift", () => {
    pack.states[1].diplomacy![3] = "Unknown";
    pack.states[3].diplomacy![1] = "Unknown";
    pack.states[1].neighbors = [2];
    pack.states[3].neighbors = [2];

    expect(Diplomacy.evaluateTreatyProposal(1, 3, "non_aggression").blockedReason).toContain("contact");
    expect(Diplomacy.declareWar(1, 3, "conquest").ok).toBe(false);

    expect(Diplomacy.establishContact(1, 3).ok).toBe(true);
    expect(pack.states[1].diplomacy![3]).toBe("Neutral");
    expect(pack.states[3].diplomacy![1]).toBe("Neutral");

    // High opinion pulls Neutral neighbor -> Friendly during advanceCycle
    pack.states[1].diplomacy![2] = "Neutral";
    pack.states[2].diplomacy![1] = "Neutral";
    Diplomacy.advanceCycle(3, 1, () => 0.9);
    expect(pack.states[1].diplomacy![2]).toBe("Friendly");

    // Hostile decree pulls Neutral -> Suspicion / Rival
    pack.states[1].diplomacyMeta!.opinionOverrides = { 3: -80 };
    pack.states[3].diplomacyMeta!.opinionOverrides = { 1: -80 };
    pack.states[1].neighbors = [2, 3];
    Diplomacy.advanceCycle(3, 2, () => 0.9);
    expect(pack.states[1].diplomacy![3]).toBe("Suspicion");
    Diplomacy.advanceCycle(3, 3, () => 0.9);
    expect(pack.states[1].diplomacy![3]).toBe("Rival");
    expect(Diplomacy.evaluateTreatyProposal(1, 3, "defensive_pact").blockedReason).toContain("Rivals");

    // Loyal subject cannot forge independent offensive alliances or join rival foreign bloc
    Diplomacy.setEditMode("sandbox");
    Diplomacy.createPowerBloc(3, "Drakemoor League", "defensive_league");
    Diplomacy.setSubjectRelation(1, 2, "vassal");
    Diplomacy.setEditMode("simulation");
    expect(Diplomacy.evaluateTreatyProposal(2, 3, "offensive_alliance").blockedReason).toContain("Loyal subjects");
    expect(Diplomacy.joinPowerBloc(2, Diplomacy.getStateBloc(3)!.id).ok).toBe(false);
  });

  it("groups connected Enemy components in backfillDefaults into one multi-side war instead of M*N pairwise wars", () => {
    pack.states[0].worldDiplomacy = undefined;
    pack.states.push({
      i: 4,
      name: "Ironmere",
      form: "Monarchy",
      culture: 2,
      rural: 40,
      urban: 10,
      cells: 10,
      neighbors: [1, 2],
      diplomacy: ["", "Enemy", "Enemy", "Ally", "x"],
      military: [{ a: 7 }],
      economy: { ...noFinance(), treasuryReserve: 150 }
    } as any);
    // Side A: [1, 2] vs Side B: [3, 4] -> 2x2 = 4 Enemy pairs, plus an attributed campaign
    pack.states[1].diplomacy = ["", "x", "Ally", "Enemy", "Enemy"];
    pack.states[2].diplomacy = ["", "Ally", "x", "Enemy", "Enemy"];
    pack.states[3].diplomacy = ["", "Enemy", "Enemy", "x", "Ally"];
    pack.states[1].campaigns = [{ name: "War of the Four Crowns", start: 95, attacker: 1, defender: 3 }];

    Diplomacy.backfillDefaults();
    const wars = Diplomacy.getActiveWars();
    expect(wars).toHaveLength(1);
    expect(wars[0].name).toBe("War of the Four Crowns");
    expect(wars[0].attackerLeaderId).toBe(1);
    expect(wars[0].defenderLeaderId).toBe(3);
    expect(wars[0].attackers.toSorted((a, b) => a - b)).toEqual([1, 2]);
    expect(wars[0].defenders.toSorted((a, b) => a - b)).toEqual([3, 4]);
  });

  it("bounds coalitions by discovery, regional reach, threat strength, and distance-decayed infamy", () => {
    // 10 ruled states: 1 is high-infamy aggressor, 2 & 3 are neighbors, 4 is Unknown, 5..10 are distant weak minors
    pack.states = [
      pack.states[0],
      {
        ...pack.states[1],
        neighbors: [2, 3],
        pole: [100, 100],
        military: [{ a: 12 }],
        diplomacy: [
          "",
          "x",
          "Rival",
          "Rival",
          "Unknown",
          "Neutral",
          "Neutral",
          "Neutral",
          "Neutral",
          "Neutral",
          "Neutral"
        ]
      },
      {
        ...pack.states[2],
        neighbors: [1],
        pole: [140, 100],
        military: [{ a: 10 }],
        diplomacy: ["", "Rival", "x", "Neutral"]
      },
      {
        ...pack.states[3],
        neighbors: [1],
        pole: [140, 140],
        military: [{ a: 10 }],
        diplomacy: ["", "Rival", "Neutral", "x"]
      },
      {
        i: 4,
        name: "Fogland",
        form: "Republic",
        culture: 2,
        rural: 10,
        urban: 5,
        cells: 5,
        neighbors: [],
        pole: [150, 120],
        military: [{ a: 6 }],
        diplomacy: ["", "Unknown"],
        economy: { ...noFinance() }
      },
      {
        i: 5,
        name: "FarA",
        form: "Republic",
        culture: 2,
        rural: 10,
        urban: 2,
        cells: 5,
        neighbors: [],
        pole: [900, 550],
        military: [{ a: 3 }],
        diplomacy: ["", "Neutral"],
        economy: { ...noFinance() }
      },
      {
        i: 6,
        name: "FarB",
        form: "Republic",
        culture: 2,
        rural: 10,
        urban: 2,
        cells: 5,
        neighbors: [],
        pole: [910, 560],
        military: [{ a: 3 }],
        diplomacy: ["", "Neutral"],
        economy: { ...noFinance() }
      },
      {
        i: 7,
        name: "FarC",
        form: "Republic",
        culture: 2,
        rural: 10,
        urban: 2,
        cells: 5,
        neighbors: [],
        pole: [920, 540],
        military: [{ a: 3 }],
        diplomacy: ["", "Neutral"],
        economy: { ...noFinance() }
      },
      {
        i: 8,
        name: "FarD",
        form: "Republic",
        culture: 2,
        rural: 10,
        urban: 2,
        cells: 5,
        neighbors: [],
        pole: [930, 530],
        military: [{ a: 3 }],
        diplomacy: ["", "Neutral"],
        economy: { ...noFinance() }
      }
    ] as any;
    Diplomacy.backfillDefaults();
    pack.states[1].diplomacyMeta!.infamy = 70;

    // Distance-scaled infamy: neighbor 2 feels strong infamy penalty, distant minor 5 feels mild penalty, Unknown 4 feels 0
    const opNeib = Diplomacy.getBilateralOpinion(2, 1).drivers.find(d => d.key === "infamy")?.value ?? 0;
    const opFar = Diplomacy.getBilateralOpinion(5, 1).drivers.find(d => d.key === "infamy")?.value ?? 0;
    const opUnk = Diplomacy.getBilateralOpinion(4, 1).drivers.find(d => d.key === "infamy")?.value ?? 0;
    expect(Math.abs(opNeib)).toBeGreaterThan(Math.abs(opFar));
    expect(opUnk).toBe(0);

    const res = Diplomacy.evaluateCoalitions();
    expect(res.formed).toBe(1);
    const coal = Diplomacy.getCoalitionsTargeting(1)[0];
    expect(coal.memberIds.toSorted((a, b) => a - b)).toEqual([2, 3]);
    expect(coal.memberIds).not.toContain(4);
    expect(coal.memberIds).not.toContain(5);
    expect(coal.memberIds).not.toContain(8);
  });

  it("applies selective call-to-arms and blocks suicidal or busy AI war declarations", () => {
    // Give state 2 & 3 a Trade Confederation bloc; confederation members must NOT auto-join wars
    pack.states.push({
      i: 4,
      name: "DistantConfed",
      form: "Republic",
      culture: 1,
      rural: 20,
      urban: 10,
      cells: 8,
      neighbors: [],
      pole: [950, 550],
      diplomacy: ["", "Neutral", "Friendly", "Friendly", "x"],
      military: [{ a: 5 }],
      economy: { ...noFinance() }
    } as any);
    Diplomacy.backfillDefaults();
    Diplomacy.setEditMode("sandbox");
    const confed = Diplomacy.createPowerBloc(3, "Hanseatic Pact", "trade_confederation", [4]);
    expect(confed.ok).toBe(true);
    pack.states[3].diplomacy![4] = "Friendly";
    pack.states[4].diplomacy![3] = "Friendly";
    Diplomacy.setEditMode("simulation");

    // Trade confederation members do NOT auto-join defensive wars
    const preview = Diplomacy.previewWarSides(1, 3, "conquest");
    expect(preview.defenders).toEqual([3]);

    // Weak rival AI (state 3: str 2) must NOT declare suicide war against strong state 1 (str 30)
    pack.states[1].military = [{ a: 30 }] as any;
    pack.states[1].diplomacyMeta!.warExhaustion = 40;
    pack.states[3].military = [{ a: 2 }] as any;
    pack.states[3].diplomacy![1] = "Rival";
    Diplomacy.setAllowAiWars(true);
    Diplomacy.advanceCycle(3, 1, () => 0.01);
    expect(Diplomacy.getActiveWars()).toHaveLength(0);
  });
});
