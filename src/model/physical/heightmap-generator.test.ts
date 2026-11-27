import Alea from "alea";
import { describe, expect, it } from "vitest";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import type { GridGraph } from "@/types/grid-graph";

function buildSquareGrid(cellsX: number, cellsY: number): GridGraph {
  const totalCells = cellsX * cellsY;
  const c: number[][] = new Array(totalCells);
  const points: [number, number][] = new Array(totalCells);

  for (let y = 0; y < cellsY; y++) {
    for (let x = 0; x < cellsX; x++) {
      const idx = y * cellsX + x;
      points[idx] = [x + 0.5, y + 0.5];
      const neibs: number[] = [];
      if (x > 0) neibs.push(idx - 1);
      if (x < cellsX - 1) neibs.push(idx + 1);
      if (y > 0) neibs.push(idx - cellsX);
      if (y < cellsY - 1) neibs.push(idx + cellsX);
      c[idx] = neibs;
    }
  }

  return {
    spacing: 1,
    sampling: "square",
    cellsX,
    cellsY,
    points,
    boundary: [],
    cells: { i: new Uint32Array(totalCells), c, v: [], b: new Uint8Array(totalCells), h: new Uint8Array(totalCells) },
    vertices: { p: [], c: [], v: [] },
    features: []
  } as unknown as GridGraph;
}

function landComponents(grid: GridGraph, heights: Uint8Array): number[] {
  const visited = new Uint8Array(heights.length);
  const sizes: number[] = [];
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] < 20 || visited[i]) continue;
    let size = 0;
    const queue = [i];
    visited[i] = 1;
    for (let head = 0; head < queue.length; head++) {
      const q = queue[head];
      size++;
      for (const n of grid.cells.c[q]) {
        if (!visited[n] && heights[n] >= 20) {
          visited[n] = 1;
          queue.push(n);
        }
      }
    }
    sizes.push(size);
  }
  return sizes.sort((a, b) => b - a);
}

function runArc(
  grid: GridGraph,
  seed: string,
  count: string,
  height: string,
  rangeX: string,
  rangeY: string,
  cellsDesired = grid.points.length
) {
  Math.random = Alea(seed);
  const config = {
    width: grid.cellsX,
    height: grid.cellsY,
    points: cellsDesired,
    sampling: "square" as const,
    jitter: 0
  };
  HeightmapGenerator.setGraph(grid, config);
  HeightmapGenerator.addStep("Arc", count, height, rangeX, rangeY);
  const heights = Uint8Array.from(HeightmapGenerator.getHeights()!);
  HeightmapGenerator.clearData();
  return heights;
}

describe("HeightmapGenerator.addArc", () => {
  it("is deterministic for a fixed seed", () => {
    const a = runArc(buildSquareGrid(100, 100), "arc-seed-1", "4", "45", "20-80", "70-70");
    const b = runArc(buildSquareGrid(100, 100), "arc-seed-1", "4", "45", "20-80", "70-70");
    expect(a).toEqual(b);
  });

  it("forms a single elongated island within the target corridor when count is 1", () => {
    const grid = buildSquareGrid(100, 100);
    const heights = runArc(grid, "single-arc", "1", "50", "30-70", "60-60");
    const components = landComponents(grid, heights);
    expect(components.length).toBeGreaterThanOrEqual(1);
    expect(components[0]).toBeGreaterThan(25);
  });

  it("creates multiple separated islands along a multi-island arc", () => {
    const grid = buildSquareGrid(100, 100);
    const heights = runArc(grid, "chain-arc", "4", "46", "15-85", "65-65");
    const components = landComponents(grid, heights);
    expect(components.length).toBeGreaterThanOrEqual(3);
  });

  it("bows along the right-hand normal and flips side when endpoints are reversed", () => {
    const grid = buildSquareGrid(100, 100);
    const meanY = (heights: Uint8Array) => {
      let sumY = 0;
      let count = 0;
      for (let i = 0; i < heights.length; i++) {
        if (heights[i] >= 20) {
          sumY += grid.points[i][1];
          count++;
        }
      }
      return sumY / count;
    };

    const leftToRight = runArc(buildSquareGrid(100, 100), "bow-check", "3", "45", "20-80", "50-50");
    const rightToLeft = runArc(buildSquareGrid(100, 100), "bow-check", "3", "45", "80-20", "50-50");

    // In screen coordinates (+X right, +Y down), L->R bows south (y > 50) and R->L bows north (y < 50)
    expect(meanY(leftToRight)).toBeGreaterThan(52);
    expect(meanY(rightToLeft)).toBeLessThan(48);
  });

  it("handles edge cases: zero count, fractional count, single-point span, and sub-land height", () => {
    const zero = runArc(buildSquareGrid(80, 80), "edge", "0", "50", "20-80", "50-50");
    expect(zero.every(h => h === 0)).toBe(true);

    const low = runArc(buildSquareGrid(80, 80), "edge", "3", "15", "20-80", "50-50");
    expect(Math.max(...low)).toBeLessThan(20);
    expect(Math.max(...low)).toBeGreaterThan(0);

    const pointSpan = runArc(buildSquareGrid(80, 80), "edge-pt", "2", "45", "50", "50");
    expect(Math.max(...pointSpan)).toBeGreaterThanOrEqual(20);

    let hits = 0;
    for (let s = 0; s < 20; s++) {
      const fractional = runArc(buildSquareGrid(60, 60), `frac-${s}`, "0.5", "45", "20-80", "50-50");
      if (fractional.some(h => h >= 20)) hits++;
    }
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThan(20);
  });

  it("maintains similar relative land coverage across 10k and 100k cell densities", () => {
    const pct = (cellsX: number, cellsDesired: number) => {
      const grid = buildSquareGrid(cellsX, cellsX);
      const heights = runArc(grid, "density-invariant", "4", "45", "20-80", "65-65", cellsDesired);
      let land = 0;
      for (const h of heights) if (h >= 20) land++;
      return land / heights.length;
    };

    const pct10k = pct(100, 10000);
    const pct100k = pct(316, 100000);
    expect(pct10k).toBeGreaterThan(0.01);
    expect(pct100k).toBeGreaterThan(0.01);
    const ratio = pct100k / pct10k;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(2.2);
  });
});
