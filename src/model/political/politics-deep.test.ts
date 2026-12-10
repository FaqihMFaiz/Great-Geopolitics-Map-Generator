import { describe, expect, it } from "vitest";
import { getEstatePrivileges, INSTITUTION_IDS, PRIVILEGE_IDS } from "@/data/politics";
import { Diplomacy } from "./diplomacy";
import { Politics } from "./politics";
import { Regions } from "./regions";
import { noFinance, type State } from "./states-generator";

function setupDeepPoliticsWorld() {
  (globalThis as { seed?: string }).seed = "deep-politics-test";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Val", getState: () => "Valoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.25, density: 1 } } },
      military: { units: [{ name: "Infantry", power: 1 }] }
    }
  } as unknown as typeof options;

  const cellsIdx = [0, 1, 2, 3, 4];
  const cells = {
    i: new Uint32Array(cellsIdx),
    c: [[], [], [], [], []],
    state: new Uint16Array([1, 2, 3, 4, 5]),
    province: new Uint16Array([1, 2, 3, 4, 5]),
    pop: new Float32Array([60, 55, 50, 50, 45]),
    development: new Float32Array([50, 65, 45, 40, 15]),
    culture: new Uint16Array([1, 1, 1, 2, 2]),
    religion: new Uint16Array([1, 1, 1, 2, 2]),
    burg: new Uint16Array([1, 2, 3, 4, 5]),
    f: new Uint16Array([1, 1, 1, 1, 1]),
    h: new Uint8Array([30, 30, 30, 30, 30]),
    area: new Uint16Array([100, 100, 100, 100, 100]),
    p: [
      [100, 100],
      [250, 100],
      [400, 100],
      [550, 100],
      [700, 100]
    ]
  } as unknown as typeof pack.cells;

  const provinces = [
    { i: 0 },
    { i: 1, state: 1, name: "Royalvale", burg: 1, center: 0, pole: [100, 100] },
    { i: 2, state: 2, name: "Civitas", burg: 2, center: 1, pole: [250, 100] },
    { i: 3, state: 3, name: "Sanctum", burg: 3, center: 2, pole: [400, 100] },
    { i: 4, state: 4, name: "Garrison", burg: 4, center: 3, pole: [550, 100] },
    { i: 5, state: 5, name: "Steppe", burg: 5, center: 4, pole: [700, 100] }
  ] as unknown as typeof pack.provinces;

  const burgs = [
    { i: 0 },
    { i: 1, name: "Royalvale", cell: 0, x: 100, y: 100, state: 1, culture: 1, population: 30, capital: 1 },
    { i: 2, name: "Civitas", cell: 1, x: 250, y: 100, state: 2, culture: 1, population: 35, capital: 1 },
    { i: 3, name: "Sanctum", cell: 2, x: 400, y: 100, state: 3, culture: 1, population: 25, capital: 1 },
    { i: 4, name: "Bastion", cell: 3, x: 550, y: 100, state: 4, culture: 2, population: 22, capital: 1 },
    { i: 5, name: "Ordu", cell: 4, x: 700, y: 100, state: 5, culture: 2, population: 15, capital: 1 }
  ] as unknown as typeof pack.burgs;

  const baseFin = noFinance();
  const makeState = (
    i: number,
    name: string,
    form: string,
    exec: NonNullable<State["politics"]>["constitution"]["executive"],
    leg: NonNullable<State["politics"]>["constitution"]["legislature"]
  ): State =>
    ({
      i,
      name,
      fullName: name,
      form,
      formName: form,
      color: "#4f8eb8",
      capital: i,
      culture: i <= 3 ? 1 : 2,
      rural: 60,
      urban: 30,
      provinces: [i],
      neighbors: [],
      diplomacy: ["", "Friendly", "Friendly", "Friendly", "Neutral", "Neutral"],
      military: [{ a: 12, u: { Infantry: 12 } }],
      economy: { ...baseFin, treasuryReserve: 500 },
      politics: {
        constitution: {
          executive: exec,
          legislature: leg,
          judiciary: "independent",
          franchise: leg === "none" ? "none" : "wealth",
          structure: "unitary"
        },
        privileges: []
      }
    }) as unknown as State;

  const s0 = {
    i: 0,
    name: "Neutrals",
    diplomacy: [],
    economy: { ...baseFin, simCycle: 10 },
    worldDiplomacy: { cycle: 10, treaties: [], wars: [], warHistory: [], crises: [], blocs: [], log: [] }
  } as unknown as State;

  const s1 = makeState(1, "Valoria", "Monarchy", "hereditary_monarch", "parliamentary");
  const s2 = makeState(2, "Civitas", "Republic", "elected_president", "parliamentary");
  const s3 = makeState(3, "Solaria", "Theocracy", "supreme_cleric", "advisory_estates");
  const s4 = makeState(4, "Ferria", "Monarchy", "military_dictator", "none");
  const s5 = makeState(5, "Khaganate", "Union", "tribal_chief", "tribal_assembly");

  // Extra monarchy for marriage test (state 6)
  const s6 = makeState(6, "Osteria", "Monarchy", "hereditary_monarch", "none");
  s6.provinces = [1];
  s1.diplomacy![6] = "Friendly";
  s6.diplomacy![1] = "Friendly";

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    states: [s0, s1, s2, s3, s4, s5, s6],
    cultures: [{ i: 0 }, { i: 1, name: "Valoran" }, { i: 2, name: "Steppe" }],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }, { i: 2, name: "Pagan" }],
    markets: []
  } as unknown as typeof pack;

  globalThis.grid = {
    cells: { i: new Uint32Array(cellsIdx), temp: new Int8Array(5).fill(15) }
  } as unknown as typeof grid;
  Politics.clearCache();
  Politics.backfillDefaults();
  Politics.setEditMode("reform");
}

describe("Deep Politics, Institutions, Privileges & Regime Mechanics", () => {
  it("supports 24 estate privileges capped at 2 per estate and 6 total, plus fundable State Institutions", () => {
    setupDeepPoliticsWorld();

    expect(PRIVILEGE_IDS).toHaveLength(24);
    expect(getEstatePrivileges("nobility")).toHaveLength(4);
    expect(INSTITUTION_IDS).toHaveLength(5);

    const before = Politics.analyze(1)!;
    const beforeCap = before.admin.capacity;
    const beforeReserve = pack.states[1].economy.treasuryReserve ?? 0;

    const upg = Politics.upgradeInstitution(1, "chancery");
    expect(upg.ok).toBe(true);
    expect(upg.newTier).toBe(1);
    expect(pack.states[1].economy.treasuryReserve ?? 0).toBeLessThan(beforeReserve);

    // Granting 3 privileges for Nobility enforces the 2-per-estate cap
    Politics.applyReform(
      1,
      before.constitution,
      [
        "noble_tax_exemption",
        "noble_officer_commissions",
        "noble_manorial_courts",
        "merchant_free_ports",
        "merchant_state_banking"
      ],
      "instant"
    );

    const after = Politics.analyze(1)!;
    expect(after.admin.capacity).toBeGreaterThan(beforeCap);
    expect(after.institutions.chancery).toBe(1);
    expect(after.legitimacy.institutionBonus).toBeGreaterThanOrEqual(0);
    const noble = after.estates.find(e => e.id === "nobility")!;
    expect(noble.activePrivileges).toHaveLength(2);
    expect(after.privileges.length).toBeLessThanOrEqual(6);
  });

  it("provides living cabinet cast with traits/loyalty/scandals, ruler chronicle, governor promotion, and royal marriage", () => {
    setupDeepPoliticsWorld();

    const snap = Politics.analyze(1)!;
    expect(snap.headOfGovernment).toBeTruthy();
    expect(snap.cabinet.every(m => Boolean(m.trait) && typeof m.loyalty === "number")).toBe(true);

    // Purge & Dismiss minister
    const oldTreas = snap.cabinet.find(m => m.role === "treasurer")!.name;
    const purgeRes = Politics.dismissMinister(1, "treasurer", true);
    expect(purgeRes.ok).toBe(true);
    expect(Politics.analyze(1)!.cabinet.find(m => m.role === "treasurer")!.name).not.toBe(oldTreas);

    // Promote Macro-Region governor to Cabinet
    Regions.backfillState(pack.states[1]);
    const mrId = pack.states[1].politics!.macroRegions![0].id;
    pack.states[1].politics!.macroRegions![0].governor.loyalty = 80;
    const govName = pack.states[1].politics!.macroRegions![0].governor.name;
    const promRes = Politics.promoteGovernorToCabinet(1, mrId, "marshal");
    expect(promRes.ok).toBe(true);
    expect(Politics.analyze(1)!.cabinet.find(m => m.role === "marshal")!.name).toBe(govName);

    // Disinherit heir & Abdicate writes Ruler Chronicle entry
    const oldRulerName = Politics.analyze(1)!.ruler.name;
    expect(Politics.disinheritHeir(1).ok).toBe(true);
    const abd = Politics.abdicateRuler(1);
    expect(abd.ok).toBe(true);
    const afterAbd = Politics.analyze(1)!;
    expect(afterAbd.ruler.name).not.toBe(oldRulerName);
    expect(afterAbd.rulerChronicle[0].name).toBe(oldRulerName);
    expect(afterAbd.rulerChronicle[0].causeOfEnd).toBe("abdicated");

    // Dynastic marriage creates Diplomacy royal_marriage treaty
    Diplomacy.setEditMode("sandbox");
    const mar = Diplomacy.arrangeDynasticMarriage(1, 6);
    expect(mar.ok).toBe(true);
    expect(Diplomacy.hasActiveTreaty(1, 6, "royal_marriage")).toBe(true);
  });

  it("executes distinct mechanics across Monarchy, Republic/Constitutional Monarchy, Theocracy, Junta, and Tribal realms", () => {
    setupDeepPoliticsWorld();

    // 1. Monarchy Crown Authority & Regency Council law push
    expect(Politics.adjustCrownAuthority(1, 15).crownAuthority).toBeGreaterThan(55);
    pack.states[1].politics!.ruler!.inRegency = true;
    pack.states[1].politics!.ruler!.age = 10;
    pack.states[1].politics!.ruler!.regentEstate = "nobility";
    pack.states[1].politics!.activeBill = null;
    const cycRes = Politics.advanceCycle(1, 11, () => 0.4);
    expect(cycRes.events.some(e => e.stateId === 1 && e.kind === "law_proposed")).toBe(true);

    // 2. Republic & Constitutional Monarchy: Snap Election, No Confidence & Emergency Powers
    const prevPm = Politics.analyze(2)!.headOfGovernment!.name;
    const snapEl = Politics.callSnapElection(2);
    expect(snapEl.ok).toBe(true);
    const noConf = Politics.holdNoConfidenceVote(2);
    expect(noConf.ok).toBe(true);
    expect(Politics.analyze(2)!.headOfGovernment!.name).not.toBe(prevPm);
    expect(Politics.analyze(2)!.rulerChronicle.some(r => r.causeOfEnd === "lost_confidence")).toBe(true);
    expect(Politics.toggleEmergencyPowers(2, true).emergencyPowers).toBe(35);

    // 3. Theocracy: Fervor, Decrees, Conclave & Cross-Border Sectarian Diplomatic Opinion
    expect(Politics.setReligiousDecree(3, "crusade_zeal").ok).toBe(true);
    expect(Politics.conveneClericalConclave(3).fervor).toBeGreaterThan(70);
    const sameFaithOp = Diplomacy.getBilateralOpinion(3, 1);
    const diffFaithOp = Diplomacy.getBilateralOpinion(3, 4);
    expect(sameFaithOp.drivers.some(d => d.key === "sectarian" && d.value > 0)).toBe(true);
    expect(diffFaithOp.drivers.some(d => d.key === "sectarian" && d.value < 0)).toBe(true);

    // 4. Military Junta: Decrees, Rally Officers & Transition to Civilian Rule
    expect(Politics.setMartialDecree(4, "curfew").ok).toBe(true);
    expect(Politics.rallyOfficerCorps(4).cohesion).toBeGreaterThan(70);
    expect(Politics.transitionToCivilianRule(4).ok).toBe(true);
    expect(Politics.analyze(4)!.regimeFamily).toBe("republic");

    // 5. Tribal Realm: Kurultai & Sedentarization into Monarchy
    expect(Politics.holdKurultai(5).clanLoyalty).toBeGreaterThan(70);
    Politics.setEditMode("instant");
    expect(Politics.completeSedentarization(5, "monarchy").ok).toBe(true);
    expect(Politics.analyze(5)!.regimeFamily).toBe("monarchy");
  });
});
