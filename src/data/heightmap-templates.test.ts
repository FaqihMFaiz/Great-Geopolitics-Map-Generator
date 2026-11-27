import Alea from "alea";
import { beforeAll, describe, expect, it } from "vitest";
import { heightmapTemplates } from "@/data/heightmap-templates";
import { Grid } from "@/model/graph/grid-generator";
import { HeightmapGenerator as HeightmapGeneratorModel } from "@/model/physical/heightmap-generator";
import { rw } from "@/utils/probability-utils";

let HeightmapGenerator: any;

beforeAll(async () => {
  const g = globalThis as any;
  g.WARN = false;
  g.ERROR = false;
  g.graphWidth = 100;
  g.graphHeight = 100;

  await import("@/model/physical/heightmap-generator");
  HeightmapGenerator = HeightmapGeneratorModel;
});

function buildSquareGrid(cellsX: number, cellsY: number, cellsDesired: number) {
  const totalCells = cellsX * cellsY;
  const c: number[][] = new Array(totalCells);
  const points: [number, number][] = new Array(totalCells);

  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      const idx = y * cellsX + x;
      points[idx] = [x, y];
      const neibs: number[] = [];
      if (x > 0) neibs.push(idx - 1);
      if (x < cellsX - 1) neibs.push(idx + 1);
      if (y > 0) neibs.push(idx - cellsX);
      if (y < cellsY - 1) neibs.push(idx + cellsX);
      c[idx] = neibs;
    }
  }

  return {
    cellsDesired,
    spacing: 1,
    sampling: "square",
    cellsX,
    cellsY,
    points,
    cells: { c, h: new Uint8Array(totalCells) }
  };
}

function landComponentData(grid: ReturnType<typeof buildSquareGrid>, heights: Uint8Array) {
  const visited = new Uint8Array(heights.length);
  const components: { size: number; minX: number; maxX: number }[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] < 20 || visited[i]) continue;
    let size = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    const queue = [i];
    visited[i] = 1;
    for (let head = 0; head < queue.length; head++) {
      const q = queue[head];
      size++;
      const x = grid.points[q][0];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      for (const n of grid.cells.c[q]) {
        if (!visited[n] && heights[n] >= 20) {
          visited[n] = 1;
          queue.push(n);
        }
      }
    }
    components.push({ size, minX, maxX });
  }
  return components.sort((a, b) => b.size - a.size);
}

describe("blank heightmap template", () => {
  it("is registered but never picked by weighted random selection", () => {
    expect(heightmapTemplates.blank?.name).toBe("Blank");
    expect(heightmapTemplates.blank?.probability).toBe(0);

    const weights: Record<string, number> = {};
    for (const key in heightmapTemplates) {
      weights[key] = heightmapTemplates[key].probability || 0;
    }
    for (let i = 0; i < 500; i++) {
      expect(rw(weights)).not.toBe("blank");
    }
  });

  it("produces an all-ocean map: every cell height is 0", () => {
    const grid = buildSquareGrid(100, 100, 10000);
    const heights = HeightmapGenerator.fromTemplate(grid, "blank");
    expect(heights).toHaveLength(10000);
    expect(heights.every((h: number) => h === 0)).toBe(true);
  });
});

describe("continentsAndArcs heightmap template", () => {
  it("is registered with 5-token steps and positive selection weight", () => {
    const entry = heightmapTemplates.continentsAndArcs;
    expect(entry?.name).toBe("Continents & Arcs");
    expect(entry?.probability).toBeGreaterThan(0);

    const lines = entry.template.split("\n").map(line => line.trim());
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.split(" ")).toHaveLength(5);
    }
  });

  it("produces connected yet distinct continents and multiple large offshore islands across seeds", () => {
    for (const seed of ["ca-1", "ca-2", "ca-3", "ca-4", "ca-5", "ca-6", "ca-7", "ca-8", "ca-9", "ca-10"]) {
      Math.random = Alea(seed);
      const grid = buildSquareGrid(100, 100, 10000);
      const heights = HeightmapGenerator.fromTemplate(grid, "continentsAndArcs", {
        width: 100,
        height: 100,
        points: 10000,
        sampling: "square",
        jitter: 0
      });
      const land = heights.reduce((sum: number, h: number) => sum + (h >= 20 ? 1 : 0), 0);
      const landShare = land / heights.length;
      const components = landComponentData(grid, heights);
      const offshoreIslands = components.slice(1);
      const largeOffshore = offshoreIslands.filter(c => c.size >= 20);
      const maxHeight = Math.max(...heights);

      expect(landShare).toBeGreaterThan(0.18);
      expect(landShare).toBeLessThan(0.58);
      expect(maxHeight).toBeGreaterThanOrEqual(65);
      expect(components[0].size).toBeGreaterThan(1000);
      // Both continents are connected into one super-landmass spanning west (<30) and east (>65)
      expect(components[0].minX).toBeLessThan(30);
      expect(components[0].maxX).toBeGreaterThan(65);
      // Southern gulf / central constriction keeps the two lobes geographically distinct (in normal or x-inverted orientation)
      const colLand = (x: number) =>
        Array.from({ length: 65 }, (_, y) => heights[y * 100 + x] >= 20).filter(Boolean).length;
      const rangeMax = (a: number, b: number) =>
        Math.max(...Array.from({ length: b - a + 1 }, (_, k) => colLand(a + k)));
      const rangeMin = (a: number, b: number) =>
        Math.min(...Array.from({ length: b - a + 1 }, (_, k) => colLand(a + k)));
      const normalPinch = rangeMin(34, 49) < Math.min(rangeMax(12, 28), rangeMax(55, 72)) * 0.85;
      const invertedPinch = rangeMin(50, 65) < Math.min(rangeMax(71, 87), rangeMax(27, 44)) * 0.85;
      expect(normalPinch || invertedPinch).toBe(true);
      expect(largeOffshore.length).toBeGreaterThanOrEqual(5);
      expect(offshoreIslands.length).toBeGreaterThanOrEqual(10);
    }
  });

  it("varies offshore island counts and shapes across different seeds", () => {
    const islandProfiles = Array.from({ length: 6 }, (_, i) => {
      Math.random = Alea(`ca-vary-${i + 1}`);
      const grid = buildSquareGrid(100, 100, 10000);
      const heights = HeightmapGenerator.fromTemplate(grid, "continentsAndArcs", {
        width: 100,
        height: 100,
        points: 10000,
        sampling: "square",
        jitter: 0
      });
      const components = landComponentData(grid, heights).slice(1);
      return {
        count: components.length,
        largest: components[0]?.size ?? 0,
        totalIslandCells: components.reduce((sum, c) => sum + c.size, 0)
      };
    });

    expect(new Set(islandProfiles.map(p => p.count)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(islandProfiles.map(p => p.largest)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(islandProfiles.map(p => p.totalIslandCells)).size).toBeGreaterThanOrEqual(3);
  });

  it("scales cleanly to 100k Voronoi cells on a wide map", () => {
    const config = { width: 1600, height: 900, points: 100000, sampling: "square" as const, jitter: 0.9 };
    const voronoiGrid = Grid.generate("ca-100k-grid", config);
    Math.random = Alea("ca-100k-map");
    const heights = HeightmapGenerator.fromTemplate(voronoiGrid, "continentsAndArcs", config);

    let land = 0;
    for (let i = 0; i < heights.length; i++) if (heights[i] >= 20) land++;
    const landShare = land / heights.length;
    const components = landComponentData(voronoiGrid as unknown as ReturnType<typeof buildSquareGrid>, heights);
    const offshoreIslands = components.slice(1);
    const largeOffshore = offshoreIslands.filter(c => c.size >= 200);

    expect(landShare).toBeGreaterThan(0.18);
    expect(landShare).toBeLessThan(0.58);
    expect(components[0].size).toBeGreaterThan(10000);
    expect(components[0].minX).toBeLessThan(1600 * 0.3);
    expect(components[0].maxX).toBeGreaterThan(1600 * 0.65);
    expect(largeOffshore.length).toBeGreaterThanOrEqual(5);
    expect(offshoreIslands.length).toBeGreaterThanOrEqual(10);
  });
});
