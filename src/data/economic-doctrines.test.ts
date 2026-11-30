import { describe, expect, it } from "vitest";
import {
  ECONOMIC_DOCTRINE_IDS,
  ECONOMIC_DOCTRINES,
  formatDoctrineEffects,
  getDoctrineModifiers,
  getSubsidyBoost,
  getTotalSubsidyShare,
  isEconomicDoctrine,
  NEUTRAL_DOCTRINE_MODIFIERS,
  pickDefaultDoctrine
} from "./economic-doctrines";

describe("economic-doctrines", () => {
  it("recognizes valid doctrine ids", () => {
    for (const id of ECONOMIC_DOCTRINE_IDS) expect(isEconomicDoctrine(id)).toBe(true);
    expect(isEconomicDoctrine("unknown")).toBe(false);
    expect(isEconomicDoctrine(undefined)).toBe(false);
  });

  it("returns neutral 1.0 modifiers when doctrine is omitted or state is removed", () => {
    expect(getDoctrineModifiers(undefined)).toEqual(NEUTRAL_DOCTRINE_MODIFIERS);
    expect(getDoctrineModifiers({ economy: {} })).toEqual(NEUTRAL_DOCTRINE_MODIFIERS);
    expect(getDoctrineModifiers({ removed: true, economy: { doctrine: "agrarian" } })).toEqual(
      NEUTRAL_DOCTRINE_MODIFIERS
    );
    expect(getDoctrineModifiers({ economy: { doctrine: "guild" } })).toBe(ECONOMIC_DOCTRINES.guild);
  });

  it("amplifies sector subsidies using doctrine subsidyEfficacy", () => {
    expect(getSubsidyBoost({ economy: { doctrine: "agrarian", subsidies: { rural: 0 } } }, "rural")).toBe(1);
    expect(getSubsidyBoost({ economy: { doctrine: "agrarian", subsidies: { rural: 10 } } }, "rural")).toBeCloseTo(
      1.06,
      4
    );
    expect(getSubsidyBoost({ economy: { doctrine: "dirigiste", subsidies: { craft: 10 } } }, "craft")).toBeCloseTo(
      1.09,
      4
    );
    expect(
      getSubsidyBoost({ removed: true, economy: { doctrine: "dirigiste", subsidies: { craft: 20 } } }, "craft")
    ).toBe(1);
  });

  it("sums sector subsidy shares safely", () => {
    expect(getTotalSubsidyShare(undefined)).toBe(0);
    expect(getTotalSubsidyShare({ rural: 5, craft: 10 })).toBe(15);
    expect(getTotalSubsidyShare({ rural: 5, craft: 5, trade: 3 })).toBe(13);
  });

  it("picks sensible default doctrines from government form and profile", () => {
    expect(pickDefaultDoctrine({ form: "Anarchy" })).toBe("agrarian");
    expect(pickDefaultDoctrine({ form: "Monarchy", type: "Naval", urban: 5, rural: 100 })).toBe("freeTrade");
    expect(pickDefaultDoctrine({ form: "Republic", type: "Generic", urban: 20, rural: 80 })).toBe("freeTrade");
    expect(pickDefaultDoctrine({ form: "Republic", type: "Generic", urban: 5, rural: 95 })).toBe("guild");
    expect(pickDefaultDoctrine({ form: "Union", type: "River", urban: 10, rural: 90 })).toBe("freeTrade");
    expect(pickDefaultDoctrine({ form: "Union", type: "Generic", urban: 10, rural: 90 })).toBe("mercantilist");
    expect(pickDefaultDoctrine({ form: "Theocracy", type: "Generic", urban: 20, rural: 80 })).toBe("dirigiste");
    expect(pickDefaultDoctrine({ form: "Theocracy", type: "Generic", urban: 2, rural: 98 })).toBe("agrarian");
    expect(pickDefaultDoctrine({ form: "Monarchy", formName: "Empire", urban: 10, rural: 90 })).toBe("dirigiste");
    expect(pickDefaultDoctrine({ form: "Monarchy", formName: "Kingdom", area: 200, urban: 20, rural: 80 })).toBe(
      "mercantilist"
    );
    expect(pickDefaultDoctrine({ form: "Monarchy", formName: "Duchy", area: 40, urban: 5, rural: 95 })).toBe(
      "agrarian"
    );
  });

  it("formats non-zero doctrine effect summaries", () => {
    const summary = formatDoctrineEffects("guild");
    expect(summary).toContain("Specialization +25%");
    expect(summary).toContain("Craft +8%");
  });
});
