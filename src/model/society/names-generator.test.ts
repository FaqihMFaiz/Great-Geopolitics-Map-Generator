import { afterEach, describe, expect, it, vi } from "vitest";
import { getDefaultNameBases, NAME_BASE_DIALECT_FAMILIES, NAME_BASE_FAMILIES } from "@/data/name-bases";
import { Names } from "./names-generator";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Names.calculateChain", () => {
  it("splits CJK names into single-character syllables", () => {
    const chain = Names.calculateChain("长安,洛阳,ソウル,서울");
    expect(chain[""]).toEqual(["长", "洛", "ソ", "서"]);
    expect(chain.长).toEqual(["安"]);
    expect(chain.安).toEqual([""]);
    expect(chain.ウ).toEqual(["ル"]);
    expect(chain.서).toEqual(["울"]);
  });

  it("keeps multi-letter syllables for alphabetic names", () => {
    expect(Names.calculateChain("Chester")[""]).toEqual(["ches"]);
  });
});

describe("East Asian name bases", () => {
  it("preserves legacy indices 0..42 and adds regional bases 43..51", () => {
    const bases = getDefaultNameBases();
    expect(bases.length).toBe(52);
    expect(bases[11].name).toBe("Chinese");
    expect(bases[12].name).toBe("Japanese");
    expect(bases[30].name).toBe("Cantonese");
    expect(bases[42].name).toBe("Levantine");

    for (let i = 0; i < bases.length; i++) {
      expect(bases[i].i).toBe(i);
      const entries = bases[i].b
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      expect(entries.length).toBeGreaterThan(50);
    }

    for (const id of [11, 12, 30]) {
      const entries = bases[id].b
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      expect(entries.length).toBeGreaterThan(250);
    }

    for (let id = 43; id <= 51; id++) {
      const entries = bases[id].b
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      expect(entries.length).toBeGreaterThanOrEqual(150);
      const generated = Names.getBase(id);
      expect(generated).not.toBe("ERROR");
      expect(generated.length).toBeGreaterThanOrEqual(2);
    }

    expect(NAME_BASE_DIALECT_FAMILIES).toHaveLength(3);
    expect(NAME_BASE_FAMILIES.length).toBeGreaterThan(3);
  });

  it("applies Japanese, Chinese, and Cantonese state naming conventions to regional bases", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    expect(Names.getState("Kansai", 0, 43)).toBe("Kansai");
    expect(Names.getState("Aomori", 0, 45)).toBe("Aomori");
    expect(Names.getState("Hakodat", 0, 45)).toBe("Hakodatu");

    expect(Names.getState("Wuxing", 0, 47)).toBe("Wuxin Guo");
    expect(Names.getState("Xiamen", 0, 48)).toBe("Xiamen Guo");

    expect(Names.getState("Heungshan", 0, 49)).toBe("Heungshan Gwok");
    expect(Names.getState("Shaukeiwan", 0, 50)).toBe("Shaukeiwan Gwok");
  });

  it("expands German (Shwazen) and Roman (Romian) namebases cleanly", () => {
    const bases = getDefaultNameBases();
    for (const id of [0, 8]) {
      const entries = bases[id].b
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
      expect(entries.length).toBeGreaterThanOrEqual(350);
      expect(new Set(entries).size).toBe(entries.length);
      const generated = Names.getBase(id);
      expect(generated).not.toBe("ERROR");
      expect(generated.length).toBeGreaterThanOrEqual(2);
    }
  });
});
