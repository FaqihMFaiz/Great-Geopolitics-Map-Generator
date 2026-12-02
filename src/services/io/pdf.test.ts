import { describe, expect, it } from "vitest";
import { buildReportPdf, buildTablePdf, sanitizePdfText } from "./pdf";

describe("PDF report builder", () => {
  it("sanitizes emoji, arrows, dashes, and control characters for WinAnsi", () => {
    expect(sanitizePdfText("🟡 Grain — ↑10 / ↓5\n(Côte)")).toBe("Grain - +10 / -5 (Côte)");
  });

  it("emits a valid PDF 1.4 document with exact xref offsets, escaping, and multi-page pagination", () => {
    const rows = Array.from({ length: 48 }, (_, i) => [
      `Province (${i + 1}) \\ Sector`,
      "State A",
      `${(i + 1) * 100}`,
      `🌾 Grain (${i + 1})`
    ]);

    const bytes = buildTablePdf({
      title: "State A - Provinces (Goods)",
      subtitle: "Map: Testoria | Generated: 2026-11-27",
      summary: "Provinces: 48 | Producing provinces: 48",
      columns: [
        { label: "Province", weight: 2 },
        { label: "State", weight: 1.5 },
        { label: "Rural", weight: 1, align: "right" },
        { label: "Top goods", weight: 3 }
      ],
      rows
    });

    const text = new TextDecoder("ascii").decode(bytes);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    // Every object offset in xref points cleanly to `<id> 0 obj`
    const startxrefMatch = /startxref\r?\n(\d+)\r?\n%%EOF/.exec(text);
    expect(startxrefMatch).not.toBeNull();
    const xrefOffset = Number(startxrefMatch![1]);
    const xrefSection = text.slice(xrefOffset);
    const entryMatches = [...xrefSection.matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(entryMatches.length).toBeGreaterThanOrEqual(6);
    entryMatches.forEach((match, idx) => {
      const objOffset = Number(match[1]);
      expect(text.slice(objOffset, objOffset + 16)).toContain(`${idx + 1} 0 obj`);
    });

    // Multi-page pagination and escaped literals are present
    expect(text).toContain("/Count 3");
    expect(text).toContain("Page 1 / 3");
    expect(text).toContain("Page 2 / 3");
    expect(text).toContain("Page 3 / 3");
    expect(text).toContain("Province \\(1\\) \\\\ Sector");
    expect(text).toContain("State A - Provinces \\(Goods\\)");
  });

  it("renders a structured multi-page State Report PDF with masthead, KPIs, bars, sparklines, callout, and valid xref", () => {
    const longRows = Array.from({ length: 36 }, (_, i) => [`Province ${i + 1}`, `${(i + 1) * 120}`, `${rnPct(i)}%`]);
    function rnPct(i: number) {
      return 30 + (i % 60);
    }

    const bytes = buildReportPdf({
      title: "Kingdom of Valoria",
      kicker: "OFFICIAL STATE DOSSIER",
      subtitle: "Map: Testoria | Currency: gold",
      metaRight: "Kingdom | 1000 AE",
      accentColor: "#4a7ac0",
      orientation: "portrait",
      footerLeft: "Kingdom of Valoria - Testoria",
      blocks: [
        {
          type: "narrative",
          title: "Executive Summary",
          text: "Valoria is a prosperous coastal kingdom with steady trade surpluses and modest sovereign reserves."
        },
        {
          type: "kpis",
          items: [
            { label: "Population", value: "100K", note: "80% rural | 20% urban", tone: "accent" },
            { label: "Daily GDP", value: "600 gold", note: "Prosperity: 58%", tone: "positive" },
            { label: "Trade Balance", value: "+60 gold", note: "Exp: 150 | Imp: 90", tone: "positive" },
            { label: "Inflation", value: "6%", note: "Caution", tone: "negative" }
          ]
        },
        { type: "section", title: "Economic & Fiscal Health", subtitle: "Updated Cycle #2" },
        {
          type: "keyValue",
          columns: 2,
          items: [
            { label: "Economic Doctrine", value: "Mercantilism", note: "Exports +8%" },
            { label: "Customs Union", value: "Northern League", note: "3 members" }
          ]
        },
        {
          type: "bars",
          title: "GDP Sectors",
          items: [
            { label: "Rural", valueText: "300 gold (50%)", share: 50, color: "#4d8a4b" },
            { label: "Craft", valueText: "220 gold (36.7%)", share: 36.7, color: "#c97b36" }
          ]
        },
        {
          type: "sparklines",
          title: "Multi-Cycle Trends",
          items: [
            { label: "GDP", value: "600 gold", values: [500, 540, 580, 600], color: "#3d7a3d" },
            { label: "Reserve", value: "420 gold", values: [200, 310, 420], color: "#2b6cb0" }
          ]
        },
        {
          type: "callout",
          title: "Active Economic Shocks",
          tone: "warn",
          items: ["Grand Fair: Valora - Severity 70% (4 mo)"]
        },
        {
          type: "table",
          title: "Provincial Register",
          columns: [
            { label: "Province", weight: 2 },
            { label: "GDP", weight: 1, align: "right" },
            { label: "Prosperity", weight: 1, align: "right" }
          ],
          rows: longRows
        }
      ]
    });

    const text = new TextDecoder("ascii").decode(bytes);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 595 842]");
    expect(text).toContain("/BaseFont /Helvetica-Oblique");
    expect(text).toContain("/F3 5 0 R");

    const startxrefMatch = /startxref\r?\n(\d+)\r?\n%%EOF/.exec(text);
    expect(startxrefMatch).not.toBeNull();
    const xrefOffset = Number(startxrefMatch![1]);
    const entryMatches = [...text.slice(xrefOffset).matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(entryMatches.length).toBeGreaterThanOrEqual(7);
    entryMatches.forEach((match, idx) => {
      const objOffset = Number(match[1]);
      expect(text.slice(objOffset, objOffset + 16)).toContain(`${idx + 1} 0 obj`);
    });

    expect(text).toContain("OFFICIAL STATE DOSSIER");
    expect(text).toContain("Executive Summary");
    expect(text).toContain("Active Economic Shocks");
    expect(text).toContain("Kingdom of Valoria - Testoria");
    expect(text).toContain("Page 2 / ");
  });

  it("supports landscape orientation for wide regional PDF reports", () => {
    const bytes = buildReportPdf({
      title: "Provincial Administration",
      orientation: "landscape",
      blocks: [{ type: "narrative", text: "Wide provincial table briefing." }]
    });
    const text = new TextDecoder("ascii").decode(bytes);
    expect(text).toContain("/MediaBox [0 0 842 595]");
  });
});
