import Alea from "alea";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCanonicalNameBase, NAME_BASE_FAMILIES } from "@/data/name-bases";
import { getSubculturePresets } from "@/data/subculture-presets";
import { Grid } from "@/model/graph/grid-generator";
import { Options } from "@/model/options/options-model";
import { optionsSchema } from "@/model/options/options-schema";
import { Cultures } from "./cultures-generator";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("uses the requested culture set when regenerating an existing map", () => {
  options = Options.getDefaultOptions();
  options.map.cultures.set = "english";
  options.generation.cultures = { ...options.generation.cultures, set: "highFantasy", limit: 16 };
  const cells = { i: Array.from({ length: 500 }, (_, i) => i), s: Array(500).fill(1), h: [], t: [] };
  vi.stubGlobal("pack", { cells });
  vi.stubGlobal("grid", { cells: { temp: [] } });
  const getDefault = Cultures.getDefault.bind(Cultures);
  let names: string[] = [];
  vi.spyOn(Cultures, "getDefault").mockImplementation(count => {
    names = getDefault(count).map(culture => culture.name);
    throw new Error("stop before placement");
  });

  expect(() => Cultures.regenerate()).toThrow("stop before placement");
  expect(options.map.cultures.set).toBe("highFantasy");
  expect(Cultures.getDefault).toHaveBeenCalledWith(16);
  expect(names.includes("Quenian")).toBe(true);
});

it("sets ancestry on highFantasy and darkFantasy cultures and allows setting ancestry", () => {
  options = Options.getDefaultOptions();
  const cells = { i: Array.from({ length: 500 }, (_, i) => i), s: Array(500).fill(1), h: [], t: [] };
  vi.stubGlobal("pack", {
    cells,
    cultures: [
      { i: 0, name: "Wildlands", code: "Wi" },
      { i: 1, name: "Quenian", ancestry: "Elfish", code: "Qu" }
    ]
  });
  vi.stubGlobal("grid", { cells: { temp: [] } });

  options.map.cultures.set = "highFantasy";
  const highFantasy = Cultures.getDefault();
  const quenian = highFantasy.find(c => c.name === "Quenian");
  expect(quenian?.ancestry).toBe("Elfish");

  options.map.cultures.set = "darkFantasy";
  const darkFantasy = Cultures.getDefault();
  const eldar = darkFantasy.find(c => c.name === "Eldar");
  expect(eldar?.ancestry).toBe("Elfish");

  Cultures.setAncestry(1, "High Elf");
  expect(pack.cultures[1].ancestry).toBe("High Elf");

  Cultures.setAncestry(1, "   ");
  expect(pack.cultures[1].ancestry).toBeUndefined();
});

it("recomputes a renamed culture's code without clashing with other cultures", () => {
  vi.stubGlobal("pack", {
    cultures: [
      { i: 0, name: "Wildlands", code: "Wi" },
      { i: 1, name: "Old", code: "Ol" },
      { i: 2, name: "Salt", code: "Sa" }
    ]
  });
  Cultures.rename(1, "Saltmere");
  expect(pack.cultures[1]).toMatchObject({ name: "Saltmere", code: "SA" });
  expect(() => Cultures.rename(5, "X")).toThrow("Culture 5 does not exist");
});

it("finds a predefined culture's development by its name, for maps made before cultures had one", () => {
  options = Options.getDefaultOptions();
  const cells = { i: [0], s: [1], h: [], t: [] };
  vi.stubGlobal("pack", { cells });
  vi.stubGlobal("grid", { cells: { temp: [] } });
  expect(Cultures.getDefaultDevelopment("Khazadur")).toBe(53);
  expect(Cultures.getDefaultDevelopment("Uruk")).toBe(18);
  expect(Cultures.getDefaultDevelopment("Germanic")).toBe(16);
  expect(Cultures.getDefaultDevelopment("Nobody")).toBeUndefined();
});

function buildCultureTestPack(width = 10, height = 10) {
  const total = width * height;
  const i = Uint16Array.from({ length: total }, (_, idx) => idx);
  const p: [number, number][] = Array.from({ length: total }, (_, idx) => [idx % width, Math.floor(idx / width)]);
  const c: number[][] = Array.from({ length: total }, (_, idx) => {
    const x = idx % width;
    const y = Math.floor(idx / width);
    const neibs: number[] = [];
    if (x > 0) neibs.push(idx - 1);
    if (x < width - 1) neibs.push(idx + 1);
    if (y > 0) neibs.push(idx - width);
    if (y < height - 1) neibs.push(idx + width);
    return neibs;
  });
  const h = new Uint8Array(total).fill(30);
  const f = new Uint16Array(total).fill(1);
  const t = new Int8Array(total).fill(3);
  const biome = new Uint8Array(total).fill(6);
  const s = new Uint16Array(total).fill(10);
  const pop = new Float32Array(total).fill(5);
  const area = new Uint16Array(total).fill(10);
  const r = new Uint16Array(total);
  const fl = new Uint16Array(total);
  const harbor = new Uint8Array(total);
  const haven = new Uint16Array(total);
  const culture = new Uint16Array(total);
  const halfX = Math.floor(width / 2);
  const halfY = Math.floor(height / 2);

  for (let idx = 0; idx < total; idx++) {
    culture[idx] = idx % width < halfX ? 1 : 2;
    if (idx % width >= halfX && Math.floor(idx / width) >= halfY) {
      f[idx] = 2;
      biome[idx] = 8;
    }
  }

  return {
    cells: { i, p, c, h, f, t, biome, s, pop, area, r, fl, harbor, haven, culture },
    features: [undefined, { i: 1, type: "island", cells: total - 10 }, { i: 2, type: "island", cells: 10 }],
    biomes: Array.from({ length: 13 }, () => ({ cost: 10 })),
    cultures: [
      { i: 0, name: "Wildlands", base: 1, shield: "round", type: "Generic", origins: [null] },
      {
        i: 1,
        name: "Yamoto",
        base: 12,
        shield: "round",
        ancestry: "Human",
        center: Math.floor(height / 2) * width + Math.floor(width / 4),
        color: "#66aa88",
        type: "Generic",
        expansionism: 1.2,
        development: 35,
        origins: [0],
        code: "Ya"
      },
      {
        i: 2,
        name: "Hantzu",
        base: 11,
        shield: "banner",
        ancestry: "Human",
        center: Math.floor(height / 2) * width + Math.floor((width * 3) / 4),
        color: "#cc6644",
        type: "Generic",
        expansionism: 1.1,
        development: 42,
        origins: [0],
        code: "Ha"
      }
    ]
  };
}

it("generates regional subcultures with parent origins, distinct codes, and regional name bases", () => {
  Math.random = Alea("subculture-test-1");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 10, height: 10, points: 100, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack();
  vi.stubGlobal("pack", mockPack);

  expect(Cultures.generateSubcultures(0)).toEqual([]);
  expect(mockPack.cultures).toHaveLength(3);

  const created = Cultures.generateSubcultures(4);
  expect(created).toHaveLength(4);
  expect(mockPack.cultures).toHaveLength(7);

  const codes = new Set(mockPack.cultures.map(c => c.code));
  expect(codes.size).toBe(mockPack.cultures.length);

  for (const id of created) {
    const sub = mockPack.cultures[id];
    const parentId = sub.origins?.[0] as number;
    expect([1, 2]).toContain(parentId);
    expect(sub.ancestry).toBe("Human");
    expect(sub.color).toMatch(/^#/);
    expect(
      NAME_BASE_FAMILIES.some(fam => fam.includes(mockPack.cultures[parentId].base) && fam.includes(sub.base))
    ).toBe(true);
    expect(mockPack.cells.culture.some(owner => owner === id)).toBe(true);
  }
});

it("supports targeting a specific parent culture and rejects invalid parents", () => {
  Math.random = Alea("subculture-parent");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 10, height: 10, points: 100, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack();
  vi.stubGlobal("pack", mockPack);

  expect(() => Cultures.generateSubcultures(2, 0)).toThrow("Wildlands cannot have subcultures");
  expect(() => Cultures.generateSubcultures(2, 99)).toThrow("Culture 99 does not exist");

  const created = Cultures.generateSubcultures(2, 1);
  expect(created).toHaveLength(2);
  for (const id of created) {
    expect(mockPack.cultures[id].origins).toEqual([1]);
    expect(NAME_BASE_FAMILIES[1]).toContain(mockPack.cultures[id].base);
  }
});

it("defaults generation.cultures.subcultures to 8 in optionsSchema", () => {
  const defaults = Options.getDefaultOptions();
  expect(defaults.generation.cultures.subcultures).toBe(8);

  const withoutSubcultures = structuredClone(defaults);
  delete (withoutSubcultures.generation.cultures as Record<string, unknown>).subcultures;
  const parsed = optionsSchema.parse(withoutSubcultures);
  expect(parsed.generation.cultures.subcultures).toBe(8);
});

it("navigates culture tree lineages and detects cycle-safe relatedness", () => {
  vi.stubGlobal("pack", {
    cultures: [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "RootA", origins: [0] },
      { i: 2, name: "ChildA1", origins: [1] },
      { i: 3, name: "ChildA2", origins: [1] },
      { i: 4, name: "GrandchildA1a", origins: [2] },
      { i: 5, name: "RootB", origins: [0] },
      { i: 6, name: "RemovedChild", origins: [1], removed: true }
    ]
  });

  expect(Cultures.getParent(1)).toBe(0);
  expect(Cultures.getParent(2)).toBe(1);
  expect(Cultures.getRootCulture(4)).toBe(1);
  expect(Cultures.getSubcultures(1).map(c => c.i)).toEqual([2, 3]);
  expect(Cultures.getSiblings(2)).toEqual([3]);
  expect(Cultures.areRelated(2, 4)).toBe(true);
  expect(Cultures.areRelated(3, 4)).toBe(true);
  expect(Cultures.areRelated(2, 5)).toBe(false);
  expect(Cultures.areRelated(0, 1)).toBe(false);

  // Cycle guard
  pack.cultures[1].origins = [4];
  expect(Cultures.getRootCulture(4)).toBeGreaterThan(0);
});

it("clusters same-parent subcultures adjacent to each other inside kin territory before foreign borders", () => {
  Math.random = Alea("subculture-cluster");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 24, height: 16, points: 384, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack(24, 16);
  vi.stubGlobal("pack", mockPack);

  const created = Cultures.generateSubcultures(4, 1);
  expect(created).toHaveLength(4);

  let siblingBorders = 0;
  let kinBorders = 0;
  let foreignBorders = 0;
  const subSet = new Set(created);

  for (const cell of mockPack.cells.i) {
    const owner = mockPack.cells.culture[cell];
    if (!subSet.has(owner)) continue;
    // Subcultures of parent 1 stay inside parent 1's western homeland
    expect(mockPack.cells.p[cell][0]).toBeLessThan(15);
    for (const neib of mockPack.cells.c[cell]) {
      const other = mockPack.cells.culture[neib];
      if (!other || other === owner) continue;
      if (subSet.has(other)) siblingBorders++;
      if (Cultures.areRelated(owner, other)) kinBorders++;
      else foreignBorders++;
    }
  }

  expect(siblingBorders).toBeGreaterThan(0);
  expect(kinBorders).toBeGreaterThan(foreignBorders);

  // Re-parenting a subculture under Root 2 via the culture tree shifts its clade alignment on expand()
  Cultures.setOrigins(created[0], [2]);
  expect(Cultures.getRootCulture(created[0])).toBe(2);
  expect(Cultures.areRelated(created[0], 1)).toBe(false);
  Cultures.expand();
  expect(Cultures.getSiblings(created[1])).not.toContain(created[0]);
});

it("computes kinship tiers safely including wildlands, removed entries, and missing pack.cultures", () => {
  vi.stubGlobal("pack", {});
  expect(Cultures.getKinship(1, 2)).toBe(-1);

  vi.stubGlobal("pack", {
    cultures: [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "RootA", origins: [0] },
      { i: 2, name: "ChildA1", origins: [1] },
      { i: 3, name: "ChildA2", origins: [1] },
      { i: 4, name: "GrandchildA1a", origins: [2] },
      { i: 5, name: "RootB", origins: [0] },
      { i: 6, name: "RemovedChild", origins: [1], removed: true }
    ]
  });

  expect(Cultures.getKinship(1, 1)).toBe(0);
  expect(Cultures.getKinship(1, 2)).toBe(1);
  expect(Cultures.getKinship(2, 1)).toBe(1);
  expect(Cultures.getKinship(2, 3)).toBe(1);
  expect(Cultures.getKinship(1, 4)).toBe(2);
  expect(Cultures.getKinship(3, 4)).toBe(2);
  expect(Cultures.getKinship(2, 5)).toBe(-1);
  expect(Cultures.getKinship(0, 1)).toBe(-1);
  expect(Cultures.getKinship(1, 6)).toBe(-1);
});

it("remaps origins of locked subcultures during regenerate()", () => {
  options = Options.getDefaultOptions();
  options.map.cultures.set = "english";
  options.generation.cultures = { ...options.generation.cultures, set: "english", limit: 6, subcultures: 0 };

  const total = 400;
  const cells = {
    i: Uint16Array.from({ length: total }, (_, i) => i),
    p: Array.from({ length: total }, (_, i) => [i % 20, Math.floor(i / 20)]),
    c: Array.from({ length: total }, (_, i) => (i > 0 ? [i - 1] : [1])),
    h: new Uint8Array(total).fill(30),
    s: new Int16Array(total).fill(10),
    t: new Int8Array(total).fill(2),
    f: new Uint16Array(total).fill(1),
    r: new Uint16Array(total),
    fl: new Uint16Array(total),
    haven: new Uint16Array(total),
    harbor: new Uint8Array(total),
    biome: new Uint8Array(total).fill(6),
    area: new Uint16Array(total).fill(1),
    pop: new Float32Array(total).fill(10),
    culture: new Uint16Array(total)
  };
  cells.culture[10] = 2;
  cells.culture[20] = 3;
  cells.culture[30] = 5;
  cells.culture[40] = 6;

  vi.stubGlobal("grid", { cells: { temp: new Int8Array(total).fill(15) } });
  vi.stubGlobal("pack", {
    cells,
    features: [0, { type: "island" }],
    biomes: Array.from({ length: 13 }, () => ({ cost: 10 })),
    states: [],
    burgs: [],
    religions: [],
    cultures: [
      { i: 0, name: "Wildlands", origins: [null], base: 1, shield: "round", type: "Generic", tags: [] },
      { i: 1, name: "UnlockedParent", origins: [0], base: 1, shield: "round", type: "Generic", tags: [], center: 5 },
      {
        i: 2,
        name: "LockedRoot",
        origins: [0],
        lock: true,
        code: "LR",
        base: 1,
        shield: "round",
        type: "Generic",
        tags: [],
        center: 10
      },
      {
        i: 3,
        name: "LockedDirectChild",
        origins: [2],
        lock: true,
        code: "LD",
        base: 1,
        shield: "round",
        type: "Generic",
        tags: [],
        center: 20
      },
      {
        i: 4,
        name: "UnlockedMid",
        origins: [2],
        base: 1,
        shield: "round",
        type: "Generic",
        tags: [],
        center: 25
      },
      {
        i: 5,
        name: "LockedGrandchild",
        origins: [4],
        lock: true,
        code: "LG",
        base: 1,
        shield: "round",
        type: "Generic",
        tags: [],
        center: 30
      },
      {
        i: 6,
        name: "LockedFromUnlocked",
        origins: [1],
        lock: true,
        code: "LU",
        base: 1,
        shield: "round",
        type: "Generic",
        tags: [],
        center: 40
      }
    ]
  });

  Cultures.regenerate();

  const keptRoot = pack.cultures.find(c => c.name === "LockedRoot")!;
  const keptDirect = pack.cultures.find(c => c.name === "LockedDirectChild")!;
  const keptGrandchild = pack.cultures.find(c => c.name === "LockedGrandchild")!;
  const keptOrphaned = pack.cultures.find(c => c.name === "LockedFromUnlocked")!;

  expect(keptRoot.i).toBe(1);
  expect(keptRoot.origins).toEqual([0]);
  expect(keptDirect.origins).toEqual([keptRoot.i]);
  expect(keptGrandchild.origins).toEqual([keptRoot.i]);
  expect(keptOrphaned.origins).toEqual([0]);
});

it("promotes child origins to grandparent when a culture is removed", () => {
  vi.stubGlobal("pack", {
    cells: { culture: Uint16Array.from([0, 1, 2, 3, 4]) },
    burgs: [],
    states: [],
    religions: [],
    cultures: [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Root", origins: [0] },
      { i: 2, name: "Middle", origins: [1] },
      { i: 3, name: "Child", origins: [2] },
      { i: 4, name: "Hybrid", origins: [2, 1] }
    ]
  });

  Cultures.remove(2);
  expect(pack.cultures[3].origins).toEqual([1]);
  expect(pack.cultures[4].origins).toEqual([1]);

  Cultures.remove(1);
  expect(pack.cultures[3].origins).toEqual([0]);
  expect(pack.cultures[4].origins).toEqual([0]);
});

it("expands NAME_BASE_FAMILIES without altering getCanonicalNameBase()", () => {
  expect(NAME_BASE_FAMILIES.length).toBeGreaterThanOrEqual(10);
  expect(NAME_BASE_FAMILIES.some(f => f.includes(0) && f.includes(6))).toBe(true); // Germanic
  expect(NAME_BASE_FAMILIES.some(f => f.includes(2) && f.includes(8))).toBe(true); // Romance
  expect(getCanonicalNameBase(43)).toBe(12);
  expect(getCanonicalNameBase(44)).toBe(12);
  expect(getCanonicalNameBase(1)).toBe(1);
  expect(getCanonicalNameBase(31)).toBe(31);
});

it("uses curated presets with regional names and falls back to Markov names once exhausted", () => {
  Math.random = Alea("presets-fallback");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 24, height: 16, points: 384, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack(24, 16);
  mockPack.cultures[1].name = "Yamoto";
  mockPack.cultures[1].base = 12;
  vi.stubGlobal("pack", mockPack);

  const presetNames = new Set(getSubculturePresets("Yamoto").map(p => p.name));
  const created = Cultures.generateSubcultures(6, 1, { maxDepth: 2 });
  expect(created).toHaveLength(6);

  const createdNames = created.map(id => mockPack.cultures[id].name);
  expect(createdNames.filter(n => presetNames.has(n)).length).toBe(5);
  expect(createdNames.filter(n => !presetNames.has(n)).length).toBe(1); // procedural fallback once presets exhausted
});

it("supports multi-depth branching into 3rd-tier dialects and protects parent core in branch mode", () => {
  Math.random = Alea("multi-depth");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 24, height: 16, points: 384, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack(24, 16);
  mockPack.cultures[1].center = 6 + 8 * 24;
  vi.stubGlobal("pack", mockPack);

  const created = Cultures.generateSubcultures(10, undefined, { mode: "branch", deepBranchChance: 1, maxDepth: 3 });
  expect(created.length).toBeGreaterThanOrEqual(8);
  expect(created.some(id => Cultures.getDepth(id) === 2)).toBe(true);

  const tier1Subs = created.filter(id => Cultures.getParent(id) === 1);
  expect(tier1Subs.length).toBeGreaterThan(0);
  const [px, py] = mockPack.cells.p[mockPack.cultures[1].center];
  for (const subId of tier1Subs) {
    const [sx, sy] = mockPack.cells.p[mockPack.cultures[subId].center!];
    expect(Math.hypot(sx - px, sy - py)).toBeGreaterThan(1);
  }
});

it("spawns borderland hybrid cultures with multi-origin kinship, blended color, and averaged development", () => {
  Math.random = Alea("borderland-hybrids");
  options = Options.getDefaultOptions();
  options.map.graph = { width: 24, height: 16, points: 384, sampling: "square", jitter: 0 };
  const mockPack = buildCultureTestPack(24, 16);
  mockPack.cultures[1].color = "#ff0000";
  mockPack.cultures[1].development = 20;
  mockPack.cultures[2].color = "#0000ff";
  mockPack.cultures[2].development = 40;
  vi.stubGlobal("pack", mockPack);

  const hybrids = Cultures.generateHybrids(1);
  expect(hybrids).toHaveLength(1);

  const hybrid = mockPack.cultures[hybrids[0]] as {
    i: number;
    origins?: (number | null)[];
    tags?: string[];
    development?: number;
    color?: string;
  };
  expect(hybrid.origins).toEqual([1, 2]);
  expect(hybrid.tags).toContain("hybrid");
  expect(hybrid.development).toBe(30);
  expect(hybrid.color).toBe("#800080");
  expect(Cultures.getKinship(hybrid.i, 1)).toBe(1);
  expect(Cultures.getKinship(hybrid.i, 2)).toBe(1);
  expect(Cultures.areRelated(hybrid.i, 1)).toBe(true);
  expect(Cultures.areRelated(hybrid.i, 2)).toBe(true);
});

it("merges a subculture cleanly into its parent via merge()", () => {
  vi.stubGlobal("pack", {
    cells: { culture: Uint16Array.from([0, 1, 2, 3]) },
    burgs: [0, { i: 1, culture: 2 }],
    states: [{ i: 0 }, { i: 1, culture: 2 }],
    religions: [{ i: 0 }, { i: 1, culture: 2 }],
    cultures: [
      { i: 0, name: "Wildlands", origins: [null] },
      { i: 1, name: "Parent", origins: [0] },
      { i: 2, name: "Child", origins: [1], lock: true },
      { i: 3, name: "Grandchild", origins: [2] }
    ]
  });

  Cultures.merge(2, 1);

  expect(pack.cultures[2].removed).toBe(true);
  expect(Array.from(pack.cells.culture)).toEqual([0, 1, 1, 3]);
  expect(pack.burgs[1].culture).toBe(1);
  expect(pack.states[1].culture).toBe(1);
  expect(pack.religions[1].culture).toBe(1);
  expect(pack.cultures[3].origins).toEqual([1]);
});

it("always includes core Eurasian/Mediterranean/East Asian cultures and their subcultures on continentsAndArcs", () => {
  const coreNames = ["Hantzu", "Koryo", "Yamoto", "Romian", "Angshire", "Shwazen"];
  for (const seed of ["ca-core-1", "ca-core-2"]) {
    Math.random = Alea(seed);
    options = Options.getDefaultOptions();
    options.generation.template = "continentsAndArcs";
    options.generation.cultures.set = "world";
    options.generation.cultures.limit = 10;
    options.generation.cultures.subcultures = 8;
    options.map.cultures.set = "world";
    options.map.graph = { width: 32, height: 24, points: 768, sampling: "square", jitter: 0 };

    const grid = Grid.generate(seed, options.map.graph);
    grid.cells.h = Uint8Array.from({ length: grid.cells.i.length }, (_, i) => {
      const x = grid.points[i][0];
      const y = grid.points[i][1];
      if (x < 3 || x > 29 || y < 2 || y > 22) return 15;
      return x > 24 && y > 14 ? 45 : 35;
    });
    grid.cells.t = Int8Array.from(grid.cells.h, (h: number) => (h >= 20 ? 1 : -1));
    grid.cells.temp = Int8Array.from({ length: grid.cells.i.length }, () => 15);
    grid.cells.prec = Uint8Array.from({ length: grid.cells.i.length }, () => 30);
    grid.features = [0, { i: 1, land: true, border: false, type: "continent" }] as any;
    grid.cells.f = Uint16Array.from(grid.cells.h, (h: number) => (h >= 20 ? 1 : 0));

    vi.stubGlobal("grid", grid);
    const mockPack = {
      cells: {
        i: Array.from(grid.cells.i),
        p: grid.points,
        c: grid.cells.c,
        g: Array.from(grid.cells.i),
        h: grid.cells.h,
        t: grid.cells.t,
        f: grid.cells.f,
        biome: Uint8Array.from({ length: grid.cells.i.length }, () => 6),
        area: Float32Array.from({ length: grid.cells.i.length }, () => 1),
        s: Uint16Array.from({ length: grid.cells.i.length }, () => 25),
        pop: Float32Array.from({ length: grid.cells.i.length }, () => 10),
        burg: Uint16Array.from({ length: grid.cells.i.length }, () => 0),
        haven: Uint16Array.from({ length: grid.cells.i.length }, () => 0),
        harbor: Uint8Array.from({ length: grid.cells.i.length }, () => 0),
        r: Uint16Array.from({ length: grid.cells.i.length }, () => 0),
        culture: Uint16Array.from({ length: grid.cells.i.length }, () => 0)
      },
      burgs: [0],
      features: grid.features,
      cultures: []
    } as any;
    vi.stubGlobal("pack", mockPack);

    Cultures.generate();
    Cultures.expand();
    const createdSubs = Cultures.generateSubcultures(8);

    const activeNames = new Set(pack.cultures.filter(c => c.i && !c.removed).map(c => c.name));
    for (const core of coreNames) {
      expect(activeNames.has(core)).toBe(true);
    }
    const nonCoreRoots = pack.cultures.filter(c => c.i && !c.removed && !c.origins?.[0] && !coreNames.includes(c.name));
    expect(nonCoreRoots.length).toBeGreaterThan(0);
    expect(createdSubs.length).toBeGreaterThanOrEqual(coreNames.length);
  }
});

function buildContinentsAndArcsMock({
  seed,
  bridgeMode,
  withEasternIslands,
  limit = 16,
  subcultures = 6
}: {
  seed: string;
  bridgeMode: "north" | "south" | "both";
  withEasternIslands: boolean;
  limit?: number;
  subcultures?: number;
}) {
  Math.random = Alea(seed);
  options = Options.getDefaultOptions();
  options.generation.template = "continentsAndArcs";
  options.generation.cultures.set = "world";
  options.generation.cultures.limit = limit;
  options.generation.cultures.subcultures = subcultures;
  options.map.cultures.set = "world";
  options.map.graph = { width: 40, height: 30, points: 1200, sampling: "square", jitter: 0 };

  const grid = Grid.generate(seed, options.map.graph);
  const n = grid.cells.i.length;
  const h = new Uint8Array(n);
  const f = new Uint16Array(n);

  for (let i = 0; i < n; i++) {
    const [x, y] = grid.points[i];
    const inWest = x >= 2 && x <= 14 && y >= 3 && y <= 27;
    const inEast = x >= 22 && x <= 33 && y >= 3 && y <= 27;
    const inNorthBridge = x > 14 && x < 22 && y >= 4 && y <= 9;
    const inSouthBridge = x > 14 && x < 22 && y >= 21 && y <= 26;
    const onBridge =
      (bridgeMode === "north" && inNorthBridge) ||
      (bridgeMode === "south" && inSouthBridge) ||
      (bridgeMode === "both" && (inNorthBridge || inSouthBridge));
    const inEastIsland = withEasternIslands && x >= 35 && x <= 38 && y >= 6 && y <= 24;

    if (inWest || inEast || onBridge) {
      h[i] = 35;
      f[i] = 1;
    } else if (inEastIsland) {
      h[i] = 32;
      f[i] = 2;
    } else {
      h[i] = 10;
      f[i] = 0;
    }
  }

  grid.cells.h = h;
  grid.cells.f = f;
  grid.cells.t = Int8Array.from(h, v => (v >= 20 ? 1 : -1));
  grid.cells.temp = Int8Array.from({ length: n }, () => 15);
  grid.cells.prec = Uint8Array.from({ length: n }, () => 30);
  grid.features = [
    { i: 0, land: false, border: true, type: "ocean" },
    { i: 1, land: true, border: false, type: "continent" },
    ...(withEasternIslands ? [{ i: 2, land: true, border: false, type: "island", subtype: "island" }] : [])
  ] as any;

  vi.stubGlobal("grid", grid);
  vi.stubGlobal("pack", {
    cells: {
      i: Array.from(grid.cells.i),
      p: grid.points,
      c: grid.cells.c,
      g: Array.from(grid.cells.i),
      h,
      t: grid.cells.t,
      f,
      biome: Uint8Array.from({ length: n }, () => 6),
      area: Float32Array.from({ length: n }, () => 1),
      s: Uint16Array.from({ length: n }, (_, i) => (h[i] >= 20 ? 25 : 0)),
      pop: Float32Array.from({ length: n }, (_, i) => (h[i] >= 20 ? 10 : 0)),
      burg: Uint16Array.from({ length: n }, () => 0),
      haven: Uint16Array.from({ length: n }, () => 0),
      harbor: Uint8Array.from({ length: n }, () => 0),
      r: Uint16Array.from({ length: n }, () => 0),
      culture: Uint16Array.from({ length: n }, () => 0)
    },
    burgs: [0],
    features: grid.features,
    cultures: []
  } as any);
}

describe("continentsAndArcs regional culture rules", () => {
  it("excludes Native American and Sub-Saharan cultures by default and assigns West/East continents cleanly", () => {
    const excluded = ["Nawatli", "Inuk", "Inqan", "Yoruba", "Kiswaili"];
    const eastAsianMainland = ["Hantzu", "Koryo", "Vietic"];
    const westernEuropean = ["Romian", "Angshire", "Shwazen", "Portuzian", "Astellian", "Tallian", "Luari", "Norse"];

    for (const seed of ["ca-reg-1", "ca-reg-2", "ca-reg-3"]) {
      buildContinentsAndArcsMock({ seed, bridgeMode: "both", withEasternIslands: true, limit: 22 });
      Cultures.generate();

      const active = pack.cultures.filter(c => c.i && !c.removed);
      const names = new Set(active.map(c => c.name));
      for (const bad of excluded) expect(names.has(bad)).toBe(false);

      for (const name of eastAsianMainland) {
        const c = active.find(entry => entry.name === name);
        expect(c).toBeDefined();
        const x = pack.cells.p[c!.center!][0];
        expect(x).toBeGreaterThanOrEqual(16);
      }

      for (const c of active.filter(entry => westernEuropean.includes(entry.name))) {
        const x = pack.cells.p[c.center!][0];
        expect(x).toBeLessThan(19);
      }
    }
  });

  it("prioritizes Eastern Islands for Yamato and its subcultures, defaulting to Eastern Continent when absent", () => {
    buildContinentsAndArcsMock({ seed: "ca-yamato-isl", bridgeMode: "both", withEasternIslands: true, limit: 12 });
    Cultures.generate();
    Cultures.expand();
    Cultures.generateSubcultures(10);

    const yamato = pack.cultures.find(c => c.i && !c.removed && c.name === "Yamoto")!;
    expect(yamato).toBeDefined();
    expect(pack.cells.f[yamato.center!]).toBe(2);

    const yamatoSubs = Cultures.getSubcultures(yamato.i!);
    expect(yamatoSubs.length).toBeGreaterThan(0);
    for (const sub of yamatoSubs) {
      expect(pack.cells.f[sub.center!]).toBe(2);
    }

    buildContinentsAndArcsMock({ seed: "ca-yamato-main", bridgeMode: "both", withEasternIslands: false, limit: 12 });
    Cultures.generate();
    Cultures.expand();
    Cultures.generateSubcultures(8);

    const mainlandYamato = pack.cultures.find(c => c.i && !c.removed && c.name === "Yamoto")!;
    expect(mainlandYamato).toBeDefined();
    expect(pack.cells.f[mainlandYamato.center!]).toBe(1);
    expect(pack.cells.p[mainlandYamato.center!][0]).toBeGreaterThanOrEqual(18);
  });

  it("spawns Slovan on northern bridges, Middle Eastern on southern bridges, and both on dual bridges", () => {
    const midEast = new Set(["Eurabic", "Tehrani", "Levent", "Efratic", "Turchian", "Amazi"]);

    buildContinentsAndArcsMock({ seed: "ca-bridge-n", bridgeMode: "north", withEasternIslands: true, limit: 18 });
    Cultures.generate();
    const northActive = pack.cultures.filter(c => c.i && !c.removed);
    const northNames = new Set(northActive.map(c => c.name));
    expect(northNames.has("Slovan")).toBe(true);
    expect(northActive.some(c => midEast.has(c.name))).toBe(false);
    const slovanNorth = northActive.find(c => c.name === "Slovan")!;
    expect(pack.cells.p[slovanNorth.center!][1]).toBeLessThan(15);

    buildContinentsAndArcsMock({ seed: "ca-bridge-s", bridgeMode: "south", withEasternIslands: true, limit: 18 });
    Cultures.generate();
    const southActive = pack.cultures.filter(c => c.i && !c.removed);
    const southNames = new Set(southActive.map(c => c.name));
    expect(southNames.has("Slovan")).toBe(false);
    const meSouth = southActive.find(c => midEast.has(c.name));
    expect(meSouth).toBeDefined();
    expect(pack.cells.p[meSouth!.center!][1]).toBeGreaterThanOrEqual(15);

    buildContinentsAndArcsMock({ seed: "ca-bridge-both", bridgeMode: "both", withEasternIslands: true, limit: 18 });
    Cultures.generate();
    const dualActive = pack.cultures.filter(c => c.i && !c.removed);
    const dualSlovan = dualActive.find(c => c.name === "Slovan");
    const dualMe = dualActive.find(c => midEast.has(c.name));
    expect(dualSlovan).toBeDefined();
    expect(dualMe).toBeDefined();
    expect(pack.cells.p[dualSlovan!.center!][1]).toBeLessThan(15);
    expect(pack.cells.p[dualMe!.center!][1]).toBeGreaterThanOrEqual(15);
  });

  it("spawns Slovan and/or Middle Eastern cultures on disconnected middle lands even without a land bridge", () => {
    const midEast = new Set(["Eurabic", "Tehrani", "Levent", "Efratic", "Turchian", "Amazi"]);

    const setupDisconnectedMiddle = (seed: string, mode: "north" | "south" | "both", withEastIsland: boolean) => {
      Math.random = Alea(seed);
      options = Options.getDefaultOptions();
      options.generation.template = "continentsAndArcs";
      options.generation.cultures.set = "world";
      options.generation.cultures.limit = 18;
      options.map.cultures.set = "world";
      options.map.graph = { width: 40, height: 30, points: 1200, sampling: "square", jitter: 0 };

      const grid = Grid.generate(seed, options.map.graph);
      const n = grid.cells.i.length;
      const h = new Uint8Array(n);
      const f = new Uint16Array(n);

      for (let i = 0; i < n; i++) {
        const [x, y] = grid.points[i];
        const inWest = x >= 2 && x <= 12 && y >= 3 && y <= 27;
        const inEast = x >= 23 && x <= 33 && y >= 3 && y <= 27;
        const inNorthMid = (mode === "north" || mode === "both") && x >= 15 && x <= 20 && y >= 4 && y <= 10;
        const inSouthMid = (mode === "south" || mode === "both") && x >= 15 && x <= 20 && y >= 20 && y <= 26;
        const inEastIsland = withEastIsland && x >= 35 && x <= 38 && y >= 8 && y <= 22;

        if (inWest) {
          h[i] = 35;
          f[i] = 1;
        } else if (inEast) {
          h[i] = 35;
          f[i] = 2;
        } else if (inNorthMid) {
          h[i] = 32;
          f[i] = 3;
        } else if (inSouthMid) {
          h[i] = 32;
          f[i] = 4;
        } else if (inEastIsland) {
          h[i] = 32;
          f[i] = 5;
        } else {
          h[i] = 10;
          f[i] = 0;
        }
      }

      grid.cells.h = h;
      grid.cells.f = f;
      grid.cells.t = Int8Array.from(h, v => (v >= 20 ? 1 : -1));
      grid.cells.temp = Int8Array.from({ length: n }, () => 15);
      grid.cells.prec = Uint8Array.from({ length: n }, () => 30);
      grid.features = [
        { i: 0, land: false, border: true, type: "ocean" },
        { i: 1, land: true, border: false, type: "continent" },
        { i: 2, land: true, border: false, type: "continent" },
        { i: 3, land: true, border: false, type: "island" },
        { i: 4, land: true, border: false, type: "island" },
        { i: 5, land: true, border: false, type: "island" }
      ] as any;

      vi.stubGlobal("grid", grid);
      vi.stubGlobal("pack", {
        cells: {
          i: Array.from(grid.cells.i),
          p: grid.points,
          c: grid.cells.c,
          g: Array.from(grid.cells.i),
          h,
          t: grid.cells.t,
          f,
          biome: Uint8Array.from({ length: n }, () => 6),
          area: Float32Array.from({ length: n }, () => 1),
          s: Uint16Array.from({ length: n }, (_, i) => (h[i] >= 20 ? 25 : 0)),
          pop: Float32Array.from({ length: n }, (_, i) => (h[i] >= 20 ? 10 : 0)),
          burg: Uint16Array.from({ length: n }, () => 0),
          haven: Uint16Array.from({ length: n }, () => 0),
          harbor: Uint8Array.from({ length: n }, () => 0),
          r: Uint16Array.from({ length: n }, () => 0),
          culture: Uint16Array.from({ length: n }, () => 0)
        },
        burgs: [0],
        features: grid.features,
        cultures: []
      } as any);
    };

    setupDisconnectedMiddle("ca-mid-south", "south", true);
    Cultures.generate();
    const sActive = pack.cultures.filter(c => c.i && !c.removed);
    expect(sActive.some(c => c.name === "Slovan")).toBe(false);
    const sMid = sActive.find(c => midEast.has(c.name))!;
    expect(sMid).toBeDefined();
    expect(pack.cells.f[sMid.center!]).toBe(4);

    setupDisconnectedMiddle("ca-mid-north", "north", true);
    Cultures.generate();
    const nActive = pack.cultures.filter(c => c.i && !c.removed);
    expect(nActive.some(c => midEast.has(c.name))).toBe(false);
    const nMid = nActive.find(c => c.name === "Slovan")!;
    expect(nMid).toBeDefined();
    expect(pack.cells.f[nMid.center!]).toBe(3);

    setupDisconnectedMiddle("ca-mid-both", "both", true);
    Cultures.generate();
    const bActive = pack.cultures.filter(c => c.i && !c.removed);
    const bSlovan = bActive.find(c => c.name === "Slovan")!;
    const bMe = bActive.find(c => midEast.has(c.name))!;
    const bYamato = bActive.find(c => c.name === "Yamoto")!;
    expect(bSlovan).toBeDefined();
    expect(bMe).toBeDefined();
    expect(bYamato).toBeDefined();
    expect(pack.cells.f[bSlovan.center!]).toBe(3);
    expect(pack.cells.f[bMe.center!]).toBe(4);
    expect(pack.cells.f[bYamato.center!]).toBe(5);
  });
});
