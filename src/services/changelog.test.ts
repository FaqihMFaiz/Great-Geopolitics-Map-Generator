import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChangelog, renderChanges } from "./changelog";

describe("parseChangelog", () => {
  it("reads releases newest first with their date and changes", () => {
    const markdown = [
      "- intro bullet before any release",
      "**[1.157.0](https://github.com/x/releases/tag/v1.157.0) - 2026-10-30**:",
      "",
      "- Heightmap: elevation labels",
      "- Editors: cut too long column names",
      "",
      "# Releases",
      "",
      "**[1.156.0](https://github.com/x/releases/tag/v1.156.0) - 2026-10-25**:",
      "- Legend boxes are saved as map data"
    ].join("\n");

    expect(parseChangelog(markdown)).toEqual([
      {
        version: "1.157.0",
        date: "2026-10-30",
        changes: ["Heightmap: elevation labels", "Editors: cut too long column names"]
      },
      { version: "1.156.0", date: "2026-10-25", changes: ["Legend boxes are saved as map data"] }
    ]);
  });

  it("accepts headers without a date and two-part versions", () => {
    const markdown =
      "**[1.152.0](https://x/v1.152.0.zip)**:\n- a\n**[1.140](https://x/v1.140.zip) - 2026-06-12**:\n- b";
    expect(parseChangelog(markdown)).toEqual([
      { version: "1.152.0", date: undefined, changes: ["a"] },
      { version: "1.140.0", date: "2026-06-12", changes: ["b"] }
    ]);
  });

  it("parses the real changelog, the current version first", () => {
    const markdown = readFileSync(new URL("../../docs/wiki/Changelog.md", import.meta.url), "utf8");
    const releases = parseChangelog(markdown);
    expect(releases.length).toBeGreaterThan(10);
    expect(releases[0]!.version).toMatch(/^\d+\.\d+\.\d+[a-z]?$/);
    expect(releases.every(({ changes }) => changes.length > 0)).toBe(true);
    expect(releases[0]!.version).toBe("0.6.0");
    expect(releases[0]!.images).toHaveLength(1);
    expect(releases[0]!.images?.[0]?.src).toContain("v0.6.0-faith-inspector.png");
    expect(releases[1]!.version).toBe("0.5.3");
    expect(releases[1]!.images).toHaveLength(1);
    expect(releases[1]!.images?.[0]?.src).toContain("v0.5.3-global-governance-ledger.jpg");
    expect(releases[2]!.version).toBe("0.5.1");
    expect(releases[2]!.images).toHaveLength(1);
    expect(releases[2]!.images?.[0]?.src).toContain("v0.5.1-autonomy-and-charters.jpg");
    expect(releases[3]!.version).toBe("0.5.0");
    expect(releases[3]!.images).toHaveLength(1);
    expect(releases[3]!.images?.[0]?.src).toContain("v0.5.0-statutory-laws-tab.jpg");
    expect(releases[4]!.version).toBe("0.4.3");
    expect(releases[4]!.images).toHaveLength(1);
    expect(releases[4]!.images?.[0]?.src).toContain("v0.4.3-diplomatic-wars-lens.jpg");
    expect(releases[5]!.version).toBe("0.4.2");
    expect(releases[5]!.images).toHaveLength(1);
    expect(releases[5]!.images?.[0]?.src).toContain("v0.4.2-active-wars-and-peace-negotiation.jpg");
    expect(releases[6]!.version).toBe("0.4.1");
    expect(releases[6]!.images).toHaveLength(1);
    expect(releases[6]!.images?.[0]?.src).toContain("v0.4.1-power-blocs-and-subjects.jpg");
    expect(releases[7]!.version).toBe("0.4.0");
    expect(releases[7]!.images).toHaveLength(1);
    expect(releases[7]!.images?.[0]?.src).toContain("v0.4-diplomacy-and-action-desk.png");
    expect(releases[8]!.version).toBe("0.3.3");
    expect(releases[8]!.images).toHaveLength(1);
    expect(releases[8]!.images?.[0]?.src).toContain("v0.3.3-global-political-ledger.jpg");
    expect(releases[9]!.version).toBe("0.3.2");
    expect(releases[9]!.images).toHaveLength(1);
    expect(releases[9]!.images?.[0]?.src).toContain("v0.3.2-cultural-policy-and-provincial-unrest.jpg");
    expect(releases[10]!.version).toBe("0.3.1");
    expect(releases[10]!.images).toHaveLength(1);
    expect(releases[10]!.images?.[0]?.src).toContain("v0.3.1-rulers-dynasties-and-cabinet.jpg");
    expect(releases[11]!.version).toBe("0.3.0");
    expect(releases[11]!.images).toHaveLength(1);
    expect(releases[11]!.images?.[0]?.src).toContain("v0.3-politics-constitution-and-estates.jpg");
    expect(releases[12]!.version).toBe("0.2.3");
    expect(releases[12]!.images).toHaveLength(3);
    expect(releases[12]!.images?.[0]?.src).toContain("v0.2.3-gdp-per-capita-lens.jpg");
    expect(releases[12]!.images?.[1]?.src).toContain("v0.2.3-trade-spheres-lens.jpg");
    expect(releases[12]!.images?.[2]?.src).toContain("v0.2.3-global-economic-ledger.jpg");
    expect(releases[13]!.version).toBe("0.2.2");
    expect(releases[13]!.images).toHaveLength(2);
    expect(releases[13]!.images?.[0]?.src).toContain("v0.2.2-treasury-reserves-and-sparklines.png");
    expect(releases[13]!.images?.[1]?.src).toContain("v0.2.2-multi-cycle-simulation-and-banking-hubs.png");
    expect(releases[14]!.version).toBe("0.2.1");
    expect(releases[14]!.images).toHaveLength(1);
    expect(releases[14]!.images?.[0]?.src).toContain("v0.2.1-social-strata-and-production-methods.png");
    expect(releases[15]!.version).toBe("0.2.0");
    expect(releases[15]!.images).toHaveLength(2);
    expect(releases[15]!.images?.[0]?.src).toContain("v0.2-infrastructure-and-economic-policy.jpg");
    expect(releases[15]!.images?.[1]?.src).toContain("v0.2-trade-dependency-and-chokepoints.jpg");
    expect(releases[16]!.version).toBe("0.1.3a");
    expect(releases[17]!.version).toBe("0.1.3");
    expect(releases[17]!.images).toHaveLength(2);
    expect(releases[17]!.images?.[0]?.src).toContain("v0.1.3-parchment-ui-and-hud.jpg");
    expect(releases[17]!.images?.[1]?.src).toContain("v0.1.3-state-overview-charts.jpg");
  });

  it("extracts release screenshot lines without treating them as change bullets", () => {
    const markdown = [
      "**[0.1.2](https://example.com/v0.1.2) - 2026-11-28**:",
      "",
      "![Preview](../images/v0.1.2-state-information-popup.jpg)",
      "",
      "- Added feature"
    ].join("\n");

    expect(parseChangelog(markdown)).toEqual([
      {
        version: "0.1.2",
        date: "2026-11-28",
        images: [{ alt: "Preview", src: "../images/v0.1.2-state-information-popup.jpg" }],
        changes: ["Added feature"]
      }
    ]);
  });
});

describe("renderChanges", () => {
  it("renders a list with links and code", () => {
    expect(renderChanges(["Use `F1` to see [the wiki](https://example.com/wiki)"])).toBe(
      '<ul><li>Use <code>F1</code> to see <a href="https://example.com/wiki" target="_blank" rel="noopener noreferrer">the wiki</a></li></ul>'
    );
  });

  it("turns underscore credits into italics without touching the link markup", () => {
    expect(renderChanges(["Population layer by _[inviktos](https://github.com/inviktos)_"])).toBe(
      '<ul><li>Population layer by <em><a href="https://github.com/inviktos" target="_blank" rel="noopener noreferrer">inviktos</a></em></li></ul>'
    );
    expect(renderChanges(["An _old_ map, snake_case stays"])).toBe(
      "<ul><li>An <em>old</em> map, snake_case stays</li></ul>"
    );
  });

  it("escapes markup", () => {
    expect(renderChanges(["<b>x</b>"])).toBe("<ul><li>&lt;b&gt;x&lt;/b&gt;</li></ul>");
  });
});
