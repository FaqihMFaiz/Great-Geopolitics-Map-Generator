import { describe, expect, it } from "vitest";
import { validateTenetSelection } from "@/data/religions";
import { Production } from "@/model/economy/production-generator";
import { Taxes } from "@/model/economy/taxes";
import { Politics } from "@/model/political/politics";
import { noFinance, type State } from "@/model/political/states-generator";
import { computeProvinceUnrestList } from "@/model/political/unrest";
import { LivingReligions } from "@/model/society/living-religions";
import {
  backfillLivingReligions,
  canDeclareHolyWar,
  composeReligionCreed,
  forgetReligionCache,
  getBurgPilgrimageBoost,
  getInterfaithOpinion,
  getMajorityReligionId,
  getMarketPilgrimageBoost,
  getOfficialReligionId,
  getStateReligionEffects,
  isSecularState
} from "@/model/society/religion-modifiers";
import type { Religion } from "@/model/society/religions-generator";
import type { PoliticalEditMode, RulerTraitId } from "@/types/politics";

const VALID_RULER_TRAITS = new Set<RulerTraitId>([
  "reformer",
  "mercantile",
  "pious",
  "martial",
  "miser",
  "popular",
  "scholarly",
  "corrupt",
  "just",
  "ambitious"
]);

function setupLivingReligionWorld() {
  (globalThis as { seed?: string }).seed = "living-religion-v06";
  (globalThis as Record<string, unknown>).Names = {
    getCultureShort: () => "Cassian",
    getState: () => "Aurelia"
  };

  const wheat = {
    i: 0,
    name: "Grain",
    value: 4,
    unit: "bu",
    demandCoverage: { food: 1 },
    biomeOutput: [1, 1]
  };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [wheat],
      units: { population: { scale: 1000, urbanization: { rate: 0.25, density: 1 } } },
      military: { units: [{ name: "Infantry", power: 1 }] },
      politics: { defaultEditMode: "instant" as PoliticalEditMode }
    }
  } as unknown as typeof options;

  // Cells: 0,1 belong to state 1 (Faith 1 + minority Faith 2); 2,3 belong to state 2 (Faith 1); 4,5 belong to state 3 (Faith 2)
  const cellsIdx = [0, 1, 2, 3, 4, 5];
  const cells = {
    i: new Uint32Array(cellsIdx),
    c: [[1], [0, 2], [1, 3], [2, 4], [3, 5], [4]],
    state: new Uint16Array([1, 1, 2, 2, 3, 3]),
    province: new Uint16Array([1, 2, 3, 3, 4, 4]),
    pop: new Float32Array([60, 60, 55, 45, 50, 50]),
    development: new Float32Array([45, 40, 45, 42, 40, 40]),
    biome: new Uint8Array([1, 1, 1, 1, 1, 1]),
    culture: new Uint16Array([1, 1, 1, 1, 2, 2]),
    religion: new Uint16Array([1, 2, 1, 1, 2, 2]),
    burg: new Uint16Array([1, 2, 3, 0, 4, 0]),
    market: new Uint16Array([1, 1, 2, 2, 3, 3]),
    good: new Int8Array([-1, -1, -1, -1, -1, -1]),
    routes: {},
    f: new Uint16Array([1, 1, 1, 1, 1, 1]),
    h: new Uint8Array([30, 30, 30, 30, 30, 30]),
    t: new Int8Array([0, 0, 0, 0, 0, 0]),
    r: new Uint16Array([0, 0, 0, 0, 0, 0]),
    area: new Uint16Array([100, 100, 100, 100, 100, 100]),
    p: [
      [100, 100],
      [150, 100],
      [250, 100],
      [300, 100],
      [420, 100],
      [480, 100]
    ]
  } as unknown as typeof pack.cells;

  const provinces = [
    { i: 0 },
    { i: 1, state: 1, name: "Aurelia Core", burg: 1, center: 0, pole: [100, 100] },
    { i: 2, state: 1, name: "Luna March", burg: 2, center: 1, pole: [150, 100] },
    { i: 3, state: 2, name: "Solis", burg: 3, center: 2, pole: [250, 100] },
    { i: 4, state: 3, name: "Nocturne", burg: 4, center: 4, pole: [420, 100] }
  ] as unknown as typeof pack.provinces;

  const burgs = [
    { i: 0 },
    {
      i: 1,
      name: "Aurelia City",
      cell: 0,
      x: 100,
      y: 100,
      state: 1,
      culture: 1,
      population: 40,
      capital: 1,
      market: 1,
      pollTaxPaid: 12
    },
    {
      i: 2,
      name: "Moonhaven",
      cell: 1,
      x: 150,
      y: 100,
      state: 1,
      culture: 1,
      population: 25,
      capital: 0,
      market: 1,
      pollTaxPaid: 8
    },
    {
      i: 3,
      name: "Solisburg",
      cell: 2,
      x: 250,
      y: 100,
      state: 2,
      culture: 1,
      population: 35,
      capital: 1,
      market: 2,
      pollTaxPaid: 10
    },
    {
      i: 4,
      name: "Umbra",
      cell: 4,
      x: 420,
      y: 100,
      state: 3,
      culture: 2,
      population: 30,
      capital: 1,
      market: 3,
      pollTaxPaid: 9
    }
  ] as unknown as typeof pack.burgs;

  const emptyRural = (stateId: number) => ({
    people: 100,
    produce: [],
    bought: [],
    kept: [],
    pollTax: [[stateId, 10, 10]],
    landTax: [[stateId, 12]]
  });
  const markets = [
    {
      i: 1,
      centerBurgId: 1,
      feePaid: 0,
      goods: { 0: { price: 4, stock: 100, demand: 40, supply: 60 } },
      rural: emptyRural(1)
    },
    {
      i: 2,
      centerBurgId: 3,
      feePaid: 0,
      goods: { 0: { price: 4, stock: 100, demand: 40, supply: 60 } },
      rural: emptyRural(2)
    },
    {
      i: 3,
      centerBurgId: 4,
      feePaid: 0,
      goods: { 0: { price: 4, stock: 100, demand: 40, supply: 60 } },
      rural: emptyRural(3)
    }
  ] as unknown as typeof pack.markets;

  const makeState = (
    i: number,
    name: string,
    form: string,
    traits: RulerTraitId[],
    exec: "hereditary_monarch" | "supreme_cleric"
  ): State =>
    ({
      i,
      name,
      fullName: `Realm of ${name}`,
      form,
      formName: form,
      color: i === 1 ? "#4f8eb8" : i === 2 ? "#c98b32" : "#6c4f99",
      capital: i === 1 ? 1 : i === 2 ? 3 : 4,
      center: i === 1 ? 0 : i === 2 ? 2 : 4,
      culture: i === 3 ? 2 : 1,
      rural: 120,
      urban: 40,
      provinces: i === 1 ? [1, 2] : [i + 1],
      neighbors: [1, 2, 3].filter(id => id !== i),
      diplomacy: ["", "Friendly", "Friendly", "Rival"].map((rel, idx) => (idx === i ? "x" : rel)),
      military: [{ a: 15, u: { Infantry: 15 }, x: 100, y: 100, cell: i === 1 ? 0 : i === 2 ? 2 : 4 }],
      economy: { ...noFinance(), salesTax: 0.1, pollTax: 0.08, landTax: 0.05, treasury: 250, treasuryReserve: 400 },
      politics: {
        constitution: {
          executive: exec,
          legislature: "advisory_estates",
          judiciary: "estate_clerical",
          franchise: "landed",
          structure: "unitary"
        },
        privileges: [],
        ruler: { name: `Ruler ${i}`, title: "Sovereign", dynasty: `House ${i}`, age: 40, traits, tenureMonths: 60 },
        laws: {
          legal_system: "estate_courts",
          bureaucracy: "appointed_patronage",
          press_speech: "state_censorship",
          citizenship: "cultural_integration",
          labor_land: "freeholders",
          taxation: "feudal_dues",
          welfare: "guild_relief",
          migration: "chartered_settlement",
          church_state: form === "Theocracy" ? "theocratic_supremacy" : "state_orthodoxy",
          education: "religious_seminaries",
          policing: "constabulary",
          military_service: "standing_army"
        },
        culturalPolicy: "kin_preference"
      }
    }) as unknown as State;

  const s0 = {
    i: 0,
    name: "Neutrals",
    diplomacy: [],
    economy: { ...noFinance(), simCycle: 10, simMonths: 10 },
    politics: { defaultEditMode: "instant" as PoliticalEditMode },
    worldDiplomacy: {
      cycle: 10,
      editMode: "simulation",
      allowAiWars: false,
      treaties: [],
      wars: [],
      warHistory: [],
      crises: [],
      blocs: [],
      log: []
    }
  } as unknown as State;

  const s1 = makeState(1, "Aurelia", "Monarchy", ["pious", "just"], "hereditary_monarch");
  const s2 = makeState(2, "Solis", "Theocracy", ["pious"], "supreme_cleric");
  const s3 = makeState(3, "Nocturne", "Monarchy", ["corrupt", "ambitious"], "hereditary_monarch");

  const r1: Religion = {
    i: 1,
    name: "Solar Orthodoxy",
    deity: "Helios",
    type: "Organized",
    form: "Monotheism",
    culture: 1,
    center: 0,
    expansion: "global",
    expansionism: 5,
    color: "#e6b800"
  };
  const r2: Religion = {
    i: 2,
    name: "Lunar Spirits",
    deity: "Selene",
    type: "Folk",
    form: "Animism",
    culture: 2,
    center: 4,
    expansion: "culture",
    expansionism: 0,
    color: "#6a4c93"
  };

  globalThis.pack = {
    cells,
    burgs,
    provinces,
    markets,
    routes: [],
    deals: [[1, 0, 1, "local", 12, 5, 6, 0, 0]],
    states: [s0, s1, s2, s3],
    cultures: [{ i: 0 }, { i: 1, name: "Solaran", ancestry: "A" }, { i: 2, name: "Nocturn", ancestry: "B" }],
    religions: [{ i: 0 }, r1, r2]
  } as unknown as typeof pack;

  globalThis.grid = {
    cells: { i: new Uint32Array(cellsIdx), temp: new Int8Array(6).fill(15) }
  } as unknown as typeof grid;

  forgetReligionCache();
  Politics.clearCache();
  LivingReligions.backfillDefaults(true);
}

describe("Living Religions (v0.6.0) & Secular State Integration", () => {
  it("deterministically backfills 8 doctrines, 3 compatible tenets, valid Virtues/Sins, 3-5 Holy Sites, and Spiritual Heads", () => {
    setupLivingReligionWorld();

    const r1 = pack.religions[1];
    const r2 = pack.religions[2];
    expect(r1.living).toBeTruthy();
    expect(r2.living).toBeTruthy();

    const l1 = r1.living!;
    const l2 = r2.living!;
    expect(l1.tenets).toHaveLength(3);
    expect(validateTenetSelection(l1.tenets, l1.doctrines.militancy).ok).toBe(true);
    expect(l1.doctrines.virtues.length).toBe(3);
    expect(l1.doctrines.sins.length).toBe(3);
    for (const v of l1.doctrines.virtues) {
      expect(VALID_RULER_TRAITS.has(v)).toBe(true);
      expect(l1.doctrines.sins).not.toContain(v);
    }
    expect(l1.holySites.length).toBeGreaterThanOrEqual(3);
    expect(l1.holySites.length).toBeLessThanOrEqual(5);
    expect(l2.holySites.length).toBeGreaterThanOrEqual(1);
    expect(l2.holySites.length).toBeLessThanOrEqual(2);
    expect(l1.headOfFaith).toBeTruthy();
    expect(l2.doctrines.headOfFaith).toBe("none");
    expect(l2.headOfFaith).toBeNull();
  });

  it("enforces worldbuilder validation when editing doctrines, incompatible tenets, virtues/sins, and Holy Sites", () => {
    setupLivingReligionWorld();

    const badTenets = LivingReligions.setTenets(1, ["armed_pilgrimages", "asceticism", "monasticism"]);
    expect(badTenets.ok).toBe(false);

    expect(LivingReligions.setDoctrine(1, "militancy", "pacifist").ok).toBe(true);
    const badPacifistTenet = LivingReligions.setTenets(1, ["crusading_orders", "monasticism", "legalism"]);
    expect(badPacifistTenet.ok).toBe(false);

    LivingReligions.setVirtuesAndSins(1, ["pious", "just", "scholarly"], ["pious", "corrupt", "ambitious"]);
    expect(pack.religions[1].living!.doctrines.sins).not.toContain("pious");

    const addSite = LivingReligions.addHolySite(1, { burgId: 4, bonusKind: "pilgrimage" });
    expect(addSite.ok).toBe(true);
    expect(pack.religions[1].living!.holySites.some(hs => hs.burgId === 4)).toBe(true);
    expect(LivingReligions.removeHolySite(1, addSite.site!.id).ok).toBe(true);
  });

  it("handles Secular Separation states (null official faith, excomm immune, zero tithes, -80% minority unrest, open Holy Sites)", () => {
    setupLivingReligionWorld();

    // Configure Solar Orthodoxy as Fundamentalist & Theocratic Appointment with Spiritual Head
    LivingReligions.setDoctrine(1, "pluralism", "fundamentalist");
    LivingReligions.setDoctrine(1, "clericalAppointment", "theocratic");
    LivingReligions.setDoctrine(1, "headOfFaith", "spiritual");
    LivingReligions.setDoctrine(1, "economicEthic", "tithe_estates");
    LivingReligions.setVirtuesAndSins(1, ["pious", "just", "scholarly"], ["corrupt", "ambitious", "miser"]);

    // Baseline confessional metrics for State 1
    Taxes.collect();
    const confessionalTithe = pack.states[1].economy.titheSpent || 0;
    expect(confessionalTithe).toBeGreaterThan(0);

    const confUnrest = computeProvinceUnrestList(pack.states[1], "kin_preference", 0.9, false);
    const lunaConfUnrest = confUnrest.find(p => p.provinceId === 2)!.unrest;
    const confRelEffects = getStateReligionEffects(pack.states[1]);
    expect(confRelEffects.legitimacyMod).toBeGreaterThan(0);

    // Enact Secular Separation on State 1
    pack.states[1].politics!.laws!.church_state = "secular_separation";
    forgetReligionCache();

    expect(isSecularState(pack.states[1])).toBe(true);
    expect(getOfficialReligionId(pack.states[1])).toBeNull();
    expect(getMajorityReligionId(pack.states[1])).toBe(1);

    // Blocked from Spiritual Head & Holy War actions, and immune to Excommunication
    expect(LivingReligions.requestCoronationBlessing(1).ok).toBe(false);
    expect(LivingReligions.petitionExcommunication(2, 1).ok).toBe(false);
    expect(LivingReligions.callSacredWar(1, 3).ok).toBe(false);

    // Zero tithes collected
    Taxes.collect();
    expect(pack.states[1].economy.titheSpent).toBe(0);

    // Open Holy Site stewardship: burg 1 still receives pilgrimage boost
    const burgBoost = getBurgPilgrimageBoost(1);
    const marketBoost = getMarketPilgrimageBoost(1);
    expect(burgBoost.siteCount).toBeGreaterThan(0);
    expect(burgBoost.demandMult).toBeGreaterThan(1);
    expect(marketBoost.marginBonus).toBeGreaterThan(0);

    // Minority religious unrest (-80%) drops sharply in Luna March (province 2 holds Faith 2)
    const secUnrest = computeProvinceUnrestList(pack.states[1], "kin_preference", 0.9, false);
    const lunaSecUnrest = secUnrest.find(p => p.provinceId === 2)!.unrest;
    expect(lunaSecUnrest).toBeLessThan(lunaConfUnrest);

    // Conservative Clergy backlash against Fundamentalist/Theocratic majority, but 0 Crown Virtue/Sin Legitimacy swing
    const secEffects = getStateReligionEffects(pack.states[1]);
    expect(secEffects.legitimacyMod).toBe(0);
    expect(secEffects.clergyApprovalMod).toBeLessThan(0);
    expect(secEffects.unrestMinorityMult).toBe(0.2);

    // Diplomacy opinion from Theocracy / Fundamentalist neighbor (State 2) penalizes secularism
    const theocracyOpinion = getInterfaithOpinion(2, 1);
    expect(theocracyOpinion.drivers.some(d => d.label.includes("Secularist") || d.label.includes("Impious"))).toBe(
      true
    );

    // Hostile Sacred War / Reclaim Holy Site vs Secular Steward requires Fundamentalist + Fervor >= 75
    LivingReligions.setFervor(1, 55);
    expect(canDeclareHolyWar(2, 1).reclaimHolySite).toBe(false);
    LivingReligions.setFervor(1, 82);
    expect(canDeclareHolyWar(2, 1).reclaimHolySite).toBe(true);
  });

  it("integrates Virtue/Sin legitimacy, Coronation Blessing, Excommunication, Sacred Wars, and cycle simulation", () => {
    setupLivingReligionWorld();

    LivingReligions.setDoctrine(1, "headOfFaith", "spiritual");
    LivingReligions.setDoctrine(1, "militancy", "sanctioned_holy_war");
    LivingReligions.setVirtuesAndSins(1, ["pious", "just", "scholarly"], ["corrupt", "ambitious", "miser"]);

    const beforeBlessing = Politics.analyze(1)!.legitimacy.total;
    const bless = LivingReligions.requestCoronationBlessing(1);
    expect(bless.ok).toBe(true);
    const afterBlessing = Politics.analyze(1)!.legitimacy.total;
    expect(afterBlessing).toBeGreaterThan(beforeBlessing);

    // Make State 3 share Faith 1 temporarily so State 2 can petition Excommunication against sinful State 3
    pack.cells.religion[4] = 1;
    pack.cells.religion[5] = 1;
    forgetReligionCache();

    const excomm = LivingReligions.petitionExcommunication(2, 3);
    expect(excomm.ok).toBe(true);
    const exOpinion = getInterfaithOpinion(2, 3);
    expect(exOpinion.drivers.some(d => d.key === "excommunication" && d.value === -18)).toBe(true);
    expect(Politics.analyze(3)!.legitimacy.religionBonus).toBeLessThan(0);

    // Restore State 3 to Faith 2 and launch Sacred War via State 2
    pack.cells.religion[4] = 2;
    pack.cells.religion[5] = 2;
    forgetReligionCache();
    LivingReligions.liftExcommunication(1, 3);

    const warRes = LivingReligions.callSacredWar(2, 3);
    expect(warRes.ok).toBe(true);
    expect(warRes.war?.casusBelli === "holy_war" || warRes.war?.casusBelli === "reclaim_holy_site").toBe(true);

    // Simulation cycle refreshes Holy Site ownership, drifts fervor, and handles Spiritual Head aging succession
    pack.religions[1].living!.headOfFaith!.age = 89;
    const oldHead = pack.religions[1].living!.headOfFaith!.name;
    LivingReligions.advanceCycle(12, 11, () => 0.1);
    expect(pack.religions[1].living!.headOfFaith!.name).not.toBe(oldHead);
    expect(pack.religions[1].living!.headOfFaith!.age).toBeLessThan(70);
    // Sync production run doesn't crash when Living Religions Holy Sites are active
    Production.produce();
    expect(pack.deals.length).toBeGreaterThanOrEqual(0);
  });

  it("seeds geography-aware Theology Pillars, Lexicon, Hybrid Naming, Creed, Diplomatic Kinship, and Cosmology Secular Friction", () => {
    setupLivingReligionWorld();

    // Preserves loaded religion names on backfillLivingReligions(false) while keeping theology complete
    pack.religions[1].name = "Saved Custom Faith";
    delete pack.religions[1].living!.theology;
    backfillLivingReligions(false);
    expect(pack.religions[1].name).toBe("Saved Custom Faith");
    const th1 = pack.religions[1].living!.theology!;
    expect(th1.cosmology).toBe("creator_covenant");
    expect(th1.lexicon.scripture.length).toBeGreaterThan(3);
    expect(th1.lexicon.founder.length).toBeGreaterThan(3);
    expect(th1.lexicon.templeNoun.length).toBeGreaterThan(2);

    // Coastal cell -> sea_storm; Mountain cell -> mountain_stone
    (pack.cells.t as Int8Array)[0] = 1;
    (pack.cells.h as Uint8Array)[4] = 72;
    backfillLivingReligions(true, { applyTheologyNames: true });
    expect(pack.religions[1].living!.theology!.domain).toBe("sea_storm");
    expect(pack.religions[2].living!.theology!.domain).toBe("mountain_stone");
    expect(pack.religions[1].name).not.toBe("Saved Custom Faith");

    // Primary Holy Site uses templeNoun and Spiritual Head inherits primateTitle
    LivingReligions.regenerateLexicon(1);
    const lex1 = pack.religions[1].living!.theology!.lexicon;
    expect(pack.religions[1].living!.headOfFaith!.title).toBe(lex1.primateTitle);

    // Editing lexicon, theology pillars, custom creed override, and regenerating name from theology
    LivingReligions.setTheologyPillar(1, "cosmology", "natural_law");
    LivingReligions.setLexiconField(1, "primateTitle", "Grand Philosopher");
    expect(pack.religions[1].living!.headOfFaith!.title).toBe("Grand Philosopher");
    const autoCreed = composeReligionCreed(pack.religions[1]);
    expect(autoCreed).toContain("Natural Law");
    LivingReligions.setCustomCreed(1, "Honor reason and the turning sky.");
    expect(composeReligionCreed(pack.religions[1])).toBe("Honor reason and the turning sky.");
    LivingReligions.setCustomCreed(1, "");
    expect(composeReligionCreed(pack.religions[1])).toContain(lex1.scripture);

    const regen = LivingReligions.regenerateNameFromTheology(1);
    expect(regen.ok).toBe(true);
    expect(regen.name!.length).toBeGreaterThan(3);

    // Diplomacy: shared Cosmology adds +4 Theological Kinship; Fundamentalist Parent vs Heresy child adds -5 Heresy Schism
    LivingReligions.setTheologyPillar(1, "cosmology", "pantheon_domains");
    LivingReligions.setTheologyPillar(2, "cosmology", "pantheon_domains");
    const kinOpinion = getInterfaithOpinion(1, 3);
    expect(kinOpinion.drivers.some(d => d.key === "theology" && d.value === 4)).toBe(true);

    LivingReligions.setDoctrine(1, "pluralism", "fundamentalist");
    pack.religions[2].type = "Heresy";
    pack.religions[2].origins = [1];
    forgetReligionCache();
    const schismOpinion = getInterfaithOpinion(1, 3);
    expect(schismOpinion.drivers.some(d => d.key === "theology" && d.value === -5 && d.label.includes("Heresy"))).toBe(
      true
    );

    // Cosmology-aware Secularization friction: Natural Law + Civic Harmony gives gentler backlash than Creator Covenant + Revealed Scripture
    pack.states[1].politics!.laws!.church_state = "secular_separation";
    LivingReligions.setDoctrine(1, "pluralism", "fundamentalist");
    LivingReligions.setTheologyPillar(1, "cosmology", "creator_covenant");
    LivingReligions.setTheologyPillar(1, "soteriology", "faith_grace");
    LivingReligions.setTheologyPillar(1, "authority", "revealed_scripture");
    forgetReligionCache();
    const strictBacklash = getStateReligionEffects(pack.states[1]).clergyApprovalMod;

    LivingReligions.setTheologyPillar(1, "cosmology", "natural_law");
    LivingReligions.setTheologyPillar(1, "soteriology", "civic_harmony");
    LivingReligions.setTheologyPillar(1, "authority", "philosophical_canon");
    forgetReligionCache();
    const rationalBacklash = getStateReligionEffects(pack.states[1]).clergyApprovalMod;
    expect(rationalBacklash).toBeGreaterThan(strictBacklash);
  });
});
