import { Cultures } from "@/model/society/cultures-generator";
import { log } from "@/utils/logger";
import { ensureEl } from "@/utils/node-utils";
import { getIsolines } from "@/utils/path-utils";
import { buildFillPaths } from "./isoline-fills";

function sharedEdgeVertices(aVerts: number[], bVerts: number[]): [number, number] | null {
  let v1 = -1;
  for (let i = 0; i < aVerts.length; i++) {
    const v = aVerts[i];
    if (!bVerts.includes(v)) continue;
    if (v1 < 0) v1 = v;
    else return [v1, v];
  }
  return null;
}

export function drawCultures(): void {
  log.time("drawCultures");
  const { cells, cultures, vertices } = pack;
  const groupByClade = Boolean(options.app?.cultures?.groupByClade);

  const rootById = new Uint16Array(cultures.length);
  for (const culture of cultures) {
    if (culture?.i && !culture.removed) rootById[culture.i] = Cultures.getRootCulture(culture.i);
  }

  const getCellCulture = (cellId: number): number => {
    const owner = cells.culture[cellId] || 0;
    return groupByClade ? rootById[owner] || owner : owner;
  };

  const isolines = getIsolines(pack, getCellCulture, { fill: true, waterGap: true });
  const fillPaths = buildFillPaths("culture", isolines, index => cultures[index]?.color || "#ffffff");

  const subBorderPath: string[] = [];
  const cladeBorderPath: string[] = [];
  const hasVertices = Boolean(cells.v && vertices?.p);

  if (hasVertices) {
    for (let cellId = 0; cellId < cells.i.length; cellId++) {
      if (cells.h[cellId] < 20) continue;
      const rawA = cells.culture[cellId] || 0;
      const ownerA = groupByClade ? rootById[rawA] || rawA : rawA;

      for (const neibId of cells.c[cellId]) {
        if (neibId <= cellId || cells.h[neibId] < 20) continue;
        const rawB = cells.culture[neibId] || 0;
        const ownerB = groupByClade ? rootById[rawB] || rawB : rawB;
        if (ownerA === ownerB || (!ownerA && !ownerB)) continue;

        const edge = sharedEdgeVertices(cells.v[cellId], cells.v[neibId]);
        if (!edge) continue;
        const p1 = vertices.p[edge[0]];
        const p2 = vertices.p[edge[1]];
        if (!p1 || !p2) continue;

        const segment = `M${p1[0]},${p1[1]}L${p2[0]},${p2[1]}`;
        const sameClade =
          !groupByClade && ownerA > 0 && ownerB > 0 && rootById[ownerA] > 0 && rootById[ownerA] === rootById[ownerB];
        if (sameClade) subBorderPath.push(segment);
        else cladeBorderPath.push(segment);
      }
    }
  }

  const subBordersHtml = subBorderPath.length
    ? /* html */ `<g id="cultureSubBorders" fill="none" stroke="#333333" stroke-opacity="0.55" stroke-width="0.6" stroke-dasharray="2.5 2" pointer-events="none"><path d="${subBorderPath.join("")}" /></g>`
    : "";
  const cladeBordersHtml = cladeBorderPath.length
    ? /* html */ `<g id="cultureCladeBorders" fill="none" stroke="#222222" stroke-opacity="0.8" stroke-width="1.35" pointer-events="none"><path d="${cladeBorderPath.join("")}" /></g>`
    : "";

  ensureEl("cults").innerHTML =
    /* html */ `<g id="cultureFills" stroke="none">${fillPaths}</g>${subBordersHtml}${cladeBordersHtml}`;

  log.timeEnd("drawCultures");
}
