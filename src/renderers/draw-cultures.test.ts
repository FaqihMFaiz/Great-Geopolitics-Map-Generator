// @vitest-environment jsdom

import Delaunator from "delaunator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type Point, Voronoi } from "@/model/graph/voronoi";
import { Options } from "@/model/options/options-model";
import { drawCultures } from "./draw-cultures";

function buildVoronoiMockPack() {
  const cols = 6;
  const rows = 6;
  const points: Point[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      // Stagger rows so Delaunay triangles avoid fourfold cocircular degeneracy
      points.push([x * 20 + (y % 2 ? 10 : 0) + 10, y * 20 + 10]);
    }
  }
  const flat = new Float64Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    flat[i * 2] = points[i][0];
    flat[i * 2 + 1] = points[i][1];
  }
  const voronoi = new Voronoi(new Delaunator(flat), points, points.length);
  const total = points.length;

  const h = new Uint8Array(total);
  const f = new Uint16Array(total);
  const culture = new Uint16Array(total);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const isIsland = x >= 1 && x <= cols - 2 && y >= 1 && y <= rows - 2;
      h[idx] = isIsland ? 30 : 10;
      f[idx] = isIsland ? 1 : 0;
      if (!isIsland) continue;
      if (y <= 2) culture[idx] = x <= 2 ? 1 : 2;
      else culture[idx] = 3;
    }
  }

  const cultures = [
    { i: 0, name: "Wildlands", color: "#ffffff", origins: [null] },
    { i: 1, name: "RootA", color: "#cc3333", origins: [0] },
    { i: 2, name: "SubA1", color: "#dd7777", origins: [1] },
    { i: 3, name: "RootB", color: "#3333cc", origins: [0] }
  ];

  return {
    cells: {
      i: Uint32Array.from({ length: total }, (_, idx) => idx),
      c: voronoi.cells.c,
      v: voronoi.cells.v,
      b: voronoi.cells.b,
      f,
      h,
      culture
    },
    vertices: voronoi.vertices,
    features: [{ type: "ocean" }, { type: "island" }],
    cultures
  };
}

describe("drawCultures", () => {
  beforeAll(async () => {
    await import("./draw-cultures");
  });

  it("renders fills with dashed subculture borders and bold clade borders, and groups fills in clade mode", () => {
    document.body.innerHTML = `<svg><g id="cults"></g></svg>`;
    globalThis.options = Options.getDefaultOptions();
    vi.stubGlobal("pack", buildVoronoiMockPack());

    drawCultures();
    const cults = document.getElementById("cults")!;
    expect(cults.querySelector("#cultureFills")).not.toBeNull();
    expect(cults.querySelector("#culture1")).not.toBeNull();
    expect(cults.querySelector("#culture2")).not.toBeNull();
    expect(cults.querySelector("#culture3")).not.toBeNull();

    const subBorders = cults.querySelector("#cultureSubBorders");
    const cladeBorders = cults.querySelector("#cultureCladeBorders");
    expect(subBorders?.getAttribute("stroke-dasharray")).toBe("2.5 2");
    expect(subBorders?.querySelector("path")?.getAttribute("d")?.startsWith("M")).toBe(true);
    expect(cladeBorders?.querySelector("path")?.getAttribute("d")?.startsWith("M")).toBe(true);
    expect(Number(cladeBorders?.getAttribute("stroke-width"))).toBeGreaterThan(
      Number(subBorders?.getAttribute("stroke-width"))
    );

    options.app.cultures.groupByClade = true;
    drawCultures();
    expect(cults.querySelector("#culture1")).not.toBeNull();
    expect(cults.querySelector("#culture2")).toBeNull(); // grouped into parent clade 1
    expect(cults.querySelector("#cultureSubBorders")).toBeNull();
    expect(cults.querySelector("#cultureCladeBorders")).not.toBeNull();
  });
});
