import { color, interpolateRgbBasis } from "d3";
import {
  computeInfamyLens,
  computeOpinionLens,
  computePowerBlocsLens,
  computeWarsLens,
  type DiplomaticLensId,
  type InfamyLensData,
  type OpinionLensData,
  type PowerBlocsLensData,
  type WarsLensData
} from "@/model/political/diplomatic-lenses-data";
import { formatWarCasualties } from "@/model/political/warfare";
import { buildFillPaths } from "@/renderers/isoline-fills";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { escapeHtml } from "@/utils/string-utils";

export type { DiplomaticLensId } from "@/model/political/diplomatic-lenses-data";

const FILL_GROUP_ID = "diplomaticLensFill";
const FLOWS_GROUP_ID = "diplomaticLensFlows";
const LEGEND_ID = "diplomaticLensLegend";

const INFAMY_RAMP = interpolateRgbBasis(["#6ee7b7", "#fcd34d", "#f97316", "#dc2626", "#7f1d1d"]);
const OPINION_RAMP = interpolateRgbBasis(["#b91c1c", "#ea580c", "#d4d4d8", "#22c55e", "#15803d"]);

function withAlpha(hex: string, alpha: number): string {
  const c = color(hex)?.rgb();
  if (!c) return hex;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${rn(minmax(alpha, 0, 1), 2)})`;
}

function getOrCreateGroup(id: string, beforeId: string, attrs: Record<string, string>): SVGGElement | null {
  const viewbox = findEl("viewbox");
  if (!viewbox) return null;
  let el = findEl<SVGGElement>(id);
  if (!el) {
    el = document.createElementNS("http://www.w3.org/2000/svg", "g");
    el.id = id;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    const anchor = findEl(beforeId) ?? findEl("labels");
    if (anchor && anchor.parentNode === viewbox) viewbox.insertBefore(el, anchor);
    else viewbox.appendChild(el);
  }
  return el;
}

class DiplomaticLensesModule {
  revision = 0;
  private activeLens: DiplomaticLensId | null = null;
  private focusStateId = 0;
  private listeners = new Set<() => void>();

  private lastBlocs: PowerBlocsLensData | null = null;
  private lastInfamy: InfamyLensData | null = null;
  private lastWars: WarsLensData | null = null;
  private lastOpinion: OpinionLensData | null = null;

  constructor() {
    EconomicLenses.subscribe(() => {
      if (EconomicLenses.getActiveChoropleth() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
    PoliticalLenses.subscribe(() => {
      if (PoliticalLenses.isAnyActive() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
  }

  isOn(id: DiplomaticLensId): boolean {
    return this.activeLens === id;
  }

  isAnyActive(): boolean {
    return this.activeLens !== null;
  }

  getActive(): DiplomaticLensId | null {
    return this.activeLens;
  }

  getFocusStateId(): number {
    return this.lastOpinion?.focusStateId ?? this.focusStateId;
  }

  setFocusStateId(stateId: number): void {
    const next = Math.max(0, Math.round(stateId));
    if (this.focusStateId === next) return;
    this.focusStateId = next;
    if (this.activeLens === "opinion") this.redraw();
    else this.emit();
  }

  toggle(id: DiplomaticLensId): void {
    this.set(id, !this.isOn(id));
  }

  set(id: DiplomaticLensId, on: boolean): void {
    if (on) {
      if (this.activeLens === id) return;
      this.activeLens = id;
      const econActive = EconomicLenses.getActiveChoropleth();
      if (econActive) EconomicLenses.set(econActive, false);
      if (PoliticalLenses.isAnyActive()) PoliticalLenses.clear();
    } else {
      if (this.activeLens !== id) return;
      this.activeLens = null;
    }
    this.redraw();
  }

  clear(): void {
    if (!this.isAnyActive()) return;
    this.activeLens = null;
    this.clearDom();
    this.emit();
  }

  clearDom(): void {
    findEl(FILL_GROUP_ID)?.remove();
    findEl(FLOWS_GROUP_ID)?.remove();
    findEl(LEGEND_ID)?.remove();
    this.lastBlocs = null;
    this.lastInfamy = null;
    this.lastWars = null;
    this.lastOpinion = null;
    this.revision++;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  redraw(): void {
    if (!this.isAnyActive() || !globalThis.pack?.cells?.p) {
      this.clearDom();
      this.emit();
      return;
    }

    this.renderChoropleth();
    this.renderFlows();
    this.renderLegend();
    this.revision++;
    this.emit();
  }

  getCellTip(cellId: number): string | undefined {
    if (this.activeLens === "blocs" && this.lastBlocs) {
      const key = this.lastBlocs.cellKey(cellId);
      const e = key ? this.lastBlocs.regions.get(key) : undefined;
      if (!e) return undefined;
      const subLine = e.overlordName ? `<br/>${escapeHtml(e.subjectTierLabel)} · ${escapeHtml(e.overlordName)}` : "";
      const cohLine = e.cohesion ? ` · ${t("Cohesion")}: ${e.cohesion}%` : "";
      return `<b>${escapeHtml(e.stateName)}</b><br/>${escapeHtml(e.blocName)} (${escapeHtml(e.blocKindLabel)}${cohLine})${subLine}`;
    }

    if (this.activeLens === "infamy" && this.lastInfamy) {
      const key = this.lastInfamy.cellKey(cellId);
      const e = key ? this.lastInfamy.regions.get(key) : undefined;
      if (!e) return undefined;
      const gpTag = e.isGreatPower ? ` · ${t("Great Power")} #${e.rank}` : e.rank ? ` · #${e.rank}` : "";
      const coalTag = e.coalitionCount ? ` · ${t("Coalitions")}: ${e.coalitionCount}` : "";
      return `<b>${escapeHtml(e.stateName)}</b>${gpTag}<br/>${t("Infamy")}: ${e.infamy} · ${t("War Exhaustion")}: ${e.warExhaustion}%${coalTag}`;
    }

    if (this.activeLens === "wars" && this.lastWars) {
      const key = this.lastWars.cellKey(cellId);
      const e = key ? this.lastWars.regions.get(key) : undefined;
      if (!e) return undefined;
      if (e.status === "occupied") {
        return `<b>${escapeHtml(e.name)}</b> (${escapeHtml(e.stateName)})<br/>${t("Occupied by")} <b>${escapeHtml(e.occupierName || "")}</b><br/>${escapeHtml(e.warName || "")} (${t("Warscore")}: ${e.warscore ?? 0}%)`;
      }
      if (e.status === "attacker" || e.status === "defender") {
        const side = e.status === "attacker" ? t("Attacker") : t("Defender");
        const cas = formatWarCasualties(e.casualties || 0, e.personnelCasualties ?? e.casualties ?? 0);
        return `<b>${escapeHtml(e.name)}</b> (${escapeHtml(e.stateName)})<br/>${side} · ${escapeHtml(e.warName || "")}<br/>${t("Warscore")}: ${e.warscore ?? 0}% · ${t("Casualties")}: ${escapeHtml(cas)}`;
      }
      if (e.status === "crisis") {
        return `<b>${escapeHtml(e.name)}</b> (${escapeHtml(e.stateName)})<br/>${t("Diplomatic Crisis")}: ${escapeHtml(e.crisisName || "")} (${e.crisisTension ?? 0}%)`;
      }
      return `<b>${escapeHtml(e.name)}</b> (${escapeHtml(e.stateName)})<br/>${t("At Peace")}`;
    }

    if (this.activeLens === "opinion" && this.lastOpinion) {
      const key = this.lastOpinion.cellKey(cellId);
      const e = key ? this.lastOpinion.regions.get(key) : undefined;
      if (!e) return undefined;
      if (e.isSelf) {
        return `<b>${escapeHtml(e.stateName)}</b><br/>${t("Selected Focus Realm")}`;
      }
      const signedOp = e.opinion > 0 ? `+${e.opinion}` : String(e.opinion);
      const pactStr = e.treatyLabels.length ? `<br/>${e.treatyLabels.map(l => escapeHtml(l)).join(", ")}` : "";
      const drvStr = e.topDrivers ? `<br/>${escapeHtml(e.topDrivers)}` : "";
      return `<b>${escapeHtml(e.stateName)}</b> (${escapeHtml(e.relation)})<br/>${t("Opinion vs")} ${escapeHtml(this.lastOpinion.focusStateName)}: <b>${signedOp}</b> · ${t("Trust")}: ${e.trust}${pactStr}${drvStr}`;
    }

    return undefined;
  }

  private renderChoropleth(): void {
    if (!this.activeLens) {
      findEl(FILL_GROUP_ID)?.remove();
      this.lastBlocs = null;
      this.lastInfamy = null;
      this.lastWars = null;
      this.lastOpinion = null;
      return;
    }

    const group = getOrCreateGroup(FILL_GROUP_ID, "borders", {
      mask: "url(#land)",
      style: "pointer-events: none; opacity: 0.78"
    });
    if (!group) return;

    this.lastBlocs = null;
    this.lastInfamy = null;
    this.lastWars = null;
    this.lastOpinion = null;

    if (this.activeLens === "blocs") {
      const data = computePowerBlocsLens();
      this.lastBlocs = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("dip-blocs", isolines, idx => {
        const e = data.regions.get(idx);
        return e ? withAlpha(e.color, 0.76) : "#d9d4c7";
      });
      return;
    }

    if (this.activeLens === "infamy") {
      const data = computeInfamyLens();
      this.lastInfamy = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("dip-infamy", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        if (e.threatScore <= 1 && e.isGreatPower) return "rgba(59, 130, 246, 0.72)";
        const tVal = minmax(e.threatScore / 100, 0, 1);
        return withAlpha(INFAMY_RAMP(tVal), 0.72);
      });
      return;
    }

    if (this.activeLens === "wars") {
      const data = computeWarsLens();
      this.lastWars = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("dip-wars", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        if (e.status === "occupied") return "rgba(249, 115, 22, 0.84)";
        if (e.status === "attacker") return "rgba(220, 38, 38, 0.76)";
        if (e.status === "defender") return "rgba(37, 99, 235, 0.76)";
        if (e.status === "crisis") return "rgba(234, 179, 8, 0.76)";
        return "rgba(156, 163, 175, 0.34)";
      });
      return;
    }

    const data = computeOpinionLens(this.focusStateId);
    this.lastOpinion = data;
    this.focusStateId = data.focusStateId;
    const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
    group.innerHTML = buildFillPaths("dip-opinion", isolines, idx => {
      const e = data.regions.get(idx);
      if (!e) return "#d9d4c7";
      if (e.isSelf) return "rgba(59, 130, 246, 0.85)";
      const tVal = minmax((e.opinion + 100) / 200, 0, 1);
      return withAlpha(OPINION_RAMP(tVal), 0.78);
    });
  }

  private renderFlows(): void {
    findEl(FLOWS_GROUP_ID)?.remove();
    if (this.activeLens !== "wars" || !this.lastWars?.warArcs.length) return;

    const group = getOrCreateGroup(FLOWS_GROUP_ID, "labels", {
      style: "pointer-events: none"
    });
    if (!group) return;

    group.innerHTML = this.lastWars.warArcs
      .map(arc => {
        const mx = (arc.fromX + arc.toX) / 2;
        const my = (arc.fromY + arc.toY) / 2;
        const dx = arc.toX - arc.fromX;
        const dy = arc.toY - arc.fromY;
        const dist = Math.hypot(dx, dy) || 1;
        const lift = Math.min(48, dist * 0.16);
        const cx = rn(mx - (dy / dist) * lift, 1);
        const cy = rn(my + (dx / dist) * lift, 1);
        return `<path d="M${rn(arc.fromX, 1)},${rn(arc.fromY, 1)} Q${cx},${cy} ${rn(arc.toX, 1)},${rn(arc.toY, 1)}" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-dasharray="6,4" opacity="0.88"><title>${escapeHtml(arc.warName)} (${arc.warscore}%)</title></path>`;
      })
      .join("");
  }

  private renderLegend(): void {
    findEl(LEGEND_ID)?.remove();
    if (!this.isAnyActive()) return;

    const legend = document.createElement("aside");
    legend.id = LEGEND_ID;
    legend.className = "economic-lens-legend";

    let sectionHtml = "";

    if (this.activeLens === "blocs" && this.lastBlocs) {
      const chips = this.lastBlocs.legendItems
        .slice(0, 8)
        .map(
          item =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.label)} (${item.count})</span>`
        )
        .join("");
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row"><span>${t("Power Blocs & Spheres")}</span></div>
          <div class="ell-chips">${chips || `<span class="ell-muted">${t("No active states")}</span>`}</div>
        </div>
      `;
    } else if (this.activeLens === "infamy" && this.lastInfamy) {
      const { greatPowerCount, maxInfamy, coalitionTargetCount } = this.lastInfamy;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Great Powers & Infamy")}</span>
            <span class="ell-muted">${t("GPs")}: ${greatPowerCount} · ${t("Threat")}: ${coalitionTargetCount}</span>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #6ee7b7, #fcd34d, #f97316, #dc2626, #7f1d1d);"></div>
          <div class="ell-scale">
            <span>0</span>
            <span>${t("Max Infamy")}: ${maxInfamy}</span>
            <span>100+</span>
          </div>
        </div>
      `;
    } else if (this.activeLens === "wars" && this.lastWars) {
      const { activeWarCount, occupiedProvinceCount, activeCrisisCount } = this.lastWars;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Active Wars & Fronts")}</span>
            <span class="ell-muted">${activeWarCount} ${t("wars")} · ${occupiedProvinceCount} ${t("occ.")} · ${activeCrisisCount} ${t("crises")}</span>
          </div>
          <div class="ell-chips">
            <span class="ell-chip"><span class="ell-dot" style="background:#dc2626"></span>${t("Attackers")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:#2563eb"></span>${t("Defenders")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:#f97316"></span>${t("Occupied")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:#eab308"></span>${t("Crisis")}</span>
          </div>
        </div>
      `;
    } else if (this.activeLens === "opinion" && this.lastOpinion) {
      const opts = this.lastOpinion.selectableStates
        .map(
          s =>
            `<option value="${s.stateId}"${s.stateId === this.lastOpinion!.focusStateId ? " selected" : ""}>${escapeHtml(s.name)}</option>`
        )
        .join("");
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Diplomatic Opinion")}</span>
            <select data-dip-focus style="max-width:12em;font-size:0.9em">${opts}</select>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #b91c1c, #ea580c, #d4d4d8, #22c55e, #15803d);"></div>
          <div class="ell-scale">
            <span>-100 (${t("Hostile")})</span>
            <span>0</span>
            <span>+100 (${t("Allied")})</span>
          </div>
        </div>
      `;
    }

    legend.innerHTML = /* html */ `
      <div class="ell-header">
        <strong>${t("Diplomatic Map Lens")}</strong>
        <button type="button" class="ell-close" id="diplomaticLensClose" title="${t("Close lens")}">×</button>
      </div>
      ${sectionHtml}
    `;

    legend.addEventListener("click", event => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
      if (target?.id === "diplomaticLensClose") this.clear();
    });
    legend.addEventListener("change", event => {
      const target = event.target as HTMLSelectElement | null;
      if (target?.hasAttribute("data-dip-focus")) {
        this.setFocusStateId(Number(target.value) || 0);
      }
    });

    (findEl("optionsContainer") ?? document.body).append(legend);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export const DiplomaticLenses = new DiplomaticLensesModule();
