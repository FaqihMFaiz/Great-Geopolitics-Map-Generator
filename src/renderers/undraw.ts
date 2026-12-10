// Clearing the map: everything drawn for the previous world has to go before the next one is drawn.
// A leaf on purpose - the editors that erase a map must not have to pull in the whole app lifecycle

import { removeLakeEmbellishments } from "@/renderers/draw-lakes";
import { Layers } from "@/renderers/layers";
import { legendPositions } from "@/renderers/legend-positions";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { unfog } from "@/renderers/overlays/fogging";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { ensureEl } from "@/utils/node-utils";

/** Clear the map: every layer and the transient defs */
export function undraw(): void {
  Layers.eraseAll();
  EconomicLenses.clearDom();
  PoliticalLenses.clearDom();
  DiplomaticLenses.clearDom();
  GovernanceLenses.clearDom();
  for (const el of ensureEl("deftemp").querySelectorAll("path, clipPath, svg")) el.remove();
  removeLakeEmbellishments();
  ensureEl("coas").innerHTML = ""; // auto-generated emblems are re-created on demand
  unfog();
  legendPositions.releaseAll(); // the boxes of the next map stack afresh
}
