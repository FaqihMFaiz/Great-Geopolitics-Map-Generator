import { color, interpolateRgbBasis } from "d3";
import { CHOKEPOINT_KIND_LABELS } from "@/model/economy/chokepoints";
import {
  computeGdpPerCapitaLens,
  computePriceStressLens,
  computeTradeFlowLens,
  computeTradeSphereLens,
  type GdpGranularity,
  type GdpPerCapitaLensData,
  type PriceStressLensData,
  type StressCategory,
  type StressTier,
  type TradeFlowLensData,
  type TradeSphereLensData
} from "@/model/economy/economic-lenses-data";
import { formatPrice } from "@/model/units";
import { buildFillPaths } from "@/renderers/isoline-fills";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { minmax, rn, si } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { escapeHtml } from "@/utils/string-utils";

export type EconomicLensId = "gdpPerCapita" | "tradeFlows" | "tradeSphere" | "priceStress";
type ChoroplethLensId = Exclude<EconomicLensId, "tradeFlows">;

const FILL_GROUP_ID = "economicLensFill";
const FLOWS_GROUP_ID = "economicLensFlows";
const LEGEND_ID = "economicLensLegend";

const GDP_RAMP = interpolateRgbBasis(["#f2e6c9", "#cde09b", "#6ec07e", "#2b8cbe", "#134b6e"]);

const STRESS_COLORS: Record<StressTier, string> = {
  calm: "#a7d39c",
  tight: "#f1cf65",
  amber: "#e88824",
  crimson: "#c92a2a"
};

const STRESS_OPACITY: Record<StressTier, number> = {
  calm: 0.28,
  tight: 0.56,
  amber: 0.8,
  crimson: 0.92
};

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

class EconomicLensesModule {
  revision = 0;
  private activeChoropleth: ChoroplethLensId | null = null;
  private tradeFlowsOn = false;
  private gdpGranularity: GdpGranularity = "province";
  private stressCategory: StressCategory = "all";
  private listeners = new Set<() => void>();

  private lastGdp: GdpPerCapitaLensData | null = null;
  private lastFlows: TradeFlowLensData | null = null;
  private lastSphere: TradeSphereLensData | null = null;
  private lastStress: PriceStressLensData | null = null;

  isOn(id: EconomicLensId): boolean {
    if (id === "tradeFlows") return this.tradeFlowsOn;
    return this.activeChoropleth === id;
  }

  isAnyActive(): boolean {
    return this.activeChoropleth !== null || this.tradeFlowsOn;
  }

  getActiveChoropleth(): ChoroplethLensId | null {
    return this.activeChoropleth;
  }

  getGdpGranularity(): GdpGranularity {
    return this.gdpGranularity;
  }

  setGdpGranularity(mode: GdpGranularity): void {
    if (this.gdpGranularity === mode) return;
    this.gdpGranularity = mode;
    if (this.activeChoropleth === "gdpPerCapita") this.redraw();
    else this.emit();
  }

  getStressCategory(): StressCategory {
    return this.stressCategory;
  }

  setStressCategory(category: StressCategory): void {
    if (this.stressCategory === category) return;
    this.stressCategory = category;
    if (this.activeChoropleth === "priceStress") this.redraw();
    else this.emit();
  }

  toggle(id: EconomicLensId): void {
    this.set(id, !this.isOn(id));
  }

  set(id: EconomicLensId, on: boolean): void {
    if (id === "tradeFlows") {
      if (this.tradeFlowsOn === on) return;
      this.tradeFlowsOn = on;
    } else if (on) {
      if (this.activeChoropleth === id) return;
      this.activeChoropleth = id;
    } else {
      if (this.activeChoropleth !== id) return;
      this.activeChoropleth = null;
    }
    this.redraw();
  }

  clear(): void {
    if (!this.isAnyActive()) return;
    this.activeChoropleth = null;
    this.tradeFlowsOn = false;
    this.clearDom();
    this.emit();
  }

  clearDom(): void {
    findEl(FILL_GROUP_ID)?.remove();
    findEl(FLOWS_GROUP_ID)?.remove();
    findEl(LEGEND_ID)?.remove();
    this.lastGdp = null;
    this.lastFlows = null;
    this.lastSphere = null;
    this.lastStress = null;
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
    this.renderVectors();
    this.renderLegend();
    this.revision++;
    this.emit();
  }

  getElementTip(target: SVGElement): string | undefined {
    const flowEl = target.closest<SVGElement>("[data-trade-flow]");
    if (flowEl && this.lastFlows) {
      const flow = this.lastFlows.flows[Number(flowEl.dataset.tradeFlow)];
      if (!flow) return undefined;
      const topList = flow.topGoods.map(g => `${escapeHtml(g.name)} (${formatPrice(g.value)})`).join(", ");
      return t("<b>{{from}} → {{to}}</b><br/>Daily trade: {{val}}<br/>Top goods: {{goods}}", {
        from: escapeHtml(flow.fromName),
        to: escapeHtml(flow.toName),
        val: formatPrice(flow.value),
        goods: topList
      });
    }

    const cpEl = target.closest<SVGElement>("[data-chokepoint]");
    if (cpEl && this.lastFlows) {
      const cp = this.lastFlows.chokepoints[Number(cpEl.dataset.chokepoint)];
      if (!cp) return undefined;
      const controller = pack.states?.[cp.controllerStateId]?.name || t("Neutrals");
      const kind = CHOKEPOINT_KIND_LABELS[cp.kind]?.() || cp.kind;
      const sharePct = rn(cp.worldShare * 100, 1);
      const tollStr = cp.transitTollRevenue > 0 ? ` · ${t("Tolls")}: ${formatPrice(cp.transitTollRevenue)}` : "";
      return t("<b>{{name}}</b> ({{kind}})<br/>Controller: {{ctrl}} · Share: {{share}}% · Flow: {{val}}{{tolls}}", {
        name: escapeHtml(cp.name),
        kind: escapeHtml(kind),
        ctrl: escapeHtml(controller),
        share: sharePct,
        val: formatPrice(cp.tradeValue),
        tolls: tollStr
      });
    }

    const stressEl = target.closest<SVGElement>("[data-stress-market]");
    if (stressEl && this.lastStress) {
      const m = this.lastStress.markets.get(Number(stressEl.dataset.stressMarket));
      if (!m) return undefined;
      return this.formatMarketStressTip(m);
    }

    return undefined;
  }

  getCellTip(cellId: number): string | undefined {
    if (this.activeChoropleth === "gdpPerCapita" && this.lastGdp) {
      const key = this.lastGdp.cellKey(cellId);
      const entry = key ? this.lastGdp.regions.get(key) : undefined;
      if (!entry) return undefined;
      return t("<b>{{name}}</b> ({{state}})<br/>GDP/Capita: {{wealth}} · Daily GDP: {{gdp}} · Pop pts: {{pop}}", {
        name: escapeHtml(entry.name),
        state: escapeHtml(entry.stateName),
        wealth: formatPrice(entry.wealth),
        gdp: formatPrice(entry.gdp),
        pop: si(entry.people)
      });
    }

    if (this.activeChoropleth === "tradeSphere" && this.lastSphere) {
      const key = this.lastSphere.cellKey(cellId);
      const entry = key ? this.lastSphere.regions.get(key) : undefined;
      if (!entry) return undefined;
      const status =
        entry.mode === "core"
          ? t("Great Power Core ({{power}})", { power: escapeHtml(entry.dominantStateName) })
          : entry.mode === "sphere"
            ? t("Sphere of {{power}} ({{pct}}% trade · Dep {{idx}}/100)", {
                power: escapeHtml(entry.dominantStateName),
                pct: rn(entry.tradeShare * 100, 0),
                idx: entry.dependencyIndex
              })
            : t("Autarkic / Diversified (Dep {{idx}}/100)", { idx: entry.dependencyIndex });
      return `<b>${escapeHtml(entry.name)}</b> (${escapeHtml(entry.ownerStateName)})<br/>${status}`;
    }

    if (this.activeChoropleth === "priceStress" && this.lastStress) {
      const mId = this.lastStress.cellKey(cellId);
      const m = mId ? this.lastStress.markets.get(mId) : undefined;
      if (!m) return undefined;
      return this.formatMarketStressTip(m);
    }

    return undefined;
  }

  private formatMarketStressTip(m: PriceStressLensData["markets"] extends Map<number, infer V> ? V : never): string {
    const tierLabel =
      m.tier === "crimson"
        ? t("Critical Shortage")
        : m.tier === "amber"
          ? t("High Price Stress")
          : m.tier === "tight"
            ? t("Tight Supply")
            : t("Stable");
    const goodsText = m.topStressedGoods.length
      ? `<br/>${t("Pressures")}: ${m.topStressedGoods
          .map(g => `${escapeHtml(g.name)} (${g.deficit ? t("deficit") : `${g.priceRatio}×`})`)
          .join(", ")}`
      : "";
    const shockText = m.shockLabels.length ? `<br/>${t("Shocks")}: ${escapeHtml(m.shockLabels.join(", "))}` : "";
    return t(
      "<b>{{market}} Market</b> ({{state}})<br/>Status: {{tier}} ({{score}}%) · Food {{food}}% · Fuel/Util {{util}}% · Mil {{mil}}%{{goods}}{{shocks}}",
      {
        market: escapeHtml(m.name),
        state: escapeHtml(m.stateName),
        tier: tierLabel,
        score: Math.round(m.stress * 100),
        food: Math.round(m.categoryScores.food * 100),
        util: Math.round(m.categoryScores.utilities * 100),
        mil: Math.round(m.categoryScores.military * 100),
        goods: goodsText,
        shocks: shockText
      }
    );
  }

  private renderChoropleth(): void {
    if (!this.activeChoropleth) {
      findEl(FILL_GROUP_ID)?.remove();
      this.lastGdp = null;
      this.lastSphere = null;
      this.lastStress = null;
      return;
    }

    const group = getOrCreateGroup(FILL_GROUP_ID, "borders", {
      mask: "url(#land)",
      style: "pointer-events: none; opacity: 0.78"
    });
    if (!group) return;

    if (this.activeChoropleth === "gdpPerCapita") {
      const data = computeGdpPerCapitaLens(this.gdpGranularity);
      this.lastGdp = data;
      this.lastSphere = null;
      this.lastStress = null;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("econ-gdp", isolines, idx => {
        const entry = data.regions.get(idx);
        return entry ? GDP_RAMP(entry.normalized) : "#d9d4c7";
      });
      return;
    }

    if (this.activeChoropleth === "tradeSphere") {
      const data = computeTradeSphereLens();
      this.lastSphere = data;
      this.lastGdp = null;
      this.lastStress = null;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("econ-sphere", isolines, idx => {
        const entry = data.regions.get(idx);
        if (!entry) return "rgba(184,190,198,0.35)";
        const alpha = entry.mode === "core" ? 0.85 : entry.mode === "sphere" ? 0.4 + entry.strength * 0.45 : 0.25;
        return withAlpha(entry.dominantColor, alpha);
      });
      return;
    }

    const data = computePriceStressLens(this.stressCategory);
    this.lastStress = data;
    this.lastGdp = null;
    this.lastSphere = null;
    const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
    group.innerHTML = buildFillPaths("econ-stress", isolines, idx => {
      const m = data.markets.get(idx);
      if (!m) return "rgba(167,211,156,0.22)";
      return withAlpha(STRESS_COLORS[m.tier], STRESS_OPACITY[m.tier]);
    });
  }

  private renderVectors(): void {
    const showStressMarkers =
      this.activeChoropleth === "priceStress" && Boolean(this.lastStress?.stressedCenters.length);
    if (!this.tradeFlowsOn && !showStressMarkers) {
      findEl(FLOWS_GROUP_ID)?.remove();
      this.lastFlows = null;
      return;
    }

    const group = getOrCreateGroup(FLOWS_GROUP_ID, "labels", {
      style: "pointer-events: none"
    });
    if (!group) return;

    const parts: string[] = [];

    if (this.tradeFlowsOn) {
      const data = computeTradeFlowLens(55);
      this.lastFlows = data;
      const maxVal = Math.max(1, data.maxValue);

      data.flows.forEach((flow, idx) => {
        const dx = flow.x2 - flow.x1;
        const dy = flow.y2 - flow.y1;
        const dist = Math.hypot(dx, dy);
        if (dist < 1) return;

        // Curve perpendicular right of flow direction so reciprocal A->B and B->A arcs separate cleanly
        const bend = Math.min(48, dist * (flow.isBidirectional ? 0.24 : 0.16));
        const nx = -dy / dist;
        const ny = dx / dist;
        const cx = (flow.x1 + flow.x2) * 0.5 + nx * bend;
        const cy = (flow.y1 + flow.y2) * 0.5 + ny * bend;

        const ratio = Math.sqrt(minmax(flow.value / maxVal, 0, 1));
        const width = rn(1.2 + ratio * 4.2, 2);
        const casingW = rn(width + 1.4, 2);

        // Trim tip slightly back along tangent from center pin so arrowheads don't overlap burgs
        const tx = flow.x2 - cx;
        const ty = flow.y2 - cy;
        const tLen = Math.hypot(tx, ty) || 1;
        const ux = tx / tLen;
        const uy = ty / tLen;
        const tipOffset = Math.min(dist * 0.18, 4.5 + width);
        const ex = rn(flow.x2 - ux * tipOffset, 2);
        const ey = rn(flow.y2 - uy * tipOffset, 2);
        const d = `M${rn(flow.x1, 2)},${rn(flow.y1, 2)} Q${rn(cx, 2)},${rn(cy, 2)} ${ex},${ey}`;

        // Directional arrowhead triangle at (ex, ey)
        const arrowLen = Math.max(4.5, width * 1.9);
        const arrowHalf = Math.max(2.6, width * 1.05);
        const bx = ex - ux * arrowLen;
        const by = ey - uy * arrowLen;
        const px = -uy * arrowHalf;
        const py = ux * arrowHalf;
        const headPts = `${ex},${ey} ${rn(bx + px, 2)},${rn(by + py, 2)} ${rn(bx - px, 2)},${rn(by - py, 2)}`;

        parts.push(
          `<g data-trade-flow="${idx}" style="pointer-events: stroke; cursor: help;">` +
            `<path d="${d}" fill="none" stroke="rgba(22,16,12,0.58)" stroke-width="${casingW}" stroke-linecap="round"/>` +
            `<path d="${d}" fill="none" stroke="${escapeHtml(flow.topGoodColor)}" stroke-width="${width}" stroke-linecap="round" stroke-opacity="0.92"/>` +
            `<polygon points="${headPts}" fill="${escapeHtml(flow.topGoodColor)}" stroke="#1e1610" stroke-width="0.6" style="pointer-events: all;"/>` +
            `</g>`
        );
      });

      data.chokepoints.forEach((cp, idx) => {
        const r = rn(5.5 + Math.min(4.5, Math.sqrt(cp.worldShare * 100) * 1.2), 2);
        const x = rn(cp.x, 2);
        const y = rn(cp.y, 2);
        const dPts = `${x},${rn(y - r * 0.65, 2)} ${rn(x + r * 0.65, 2)},${y} ${x},${rn(y + r * 0.65, 2)} ${rn(x - r * 0.65, 2)},${y}`;
        parts.push(
          `<g data-chokepoint="${idx}" style="pointer-events: all; cursor: help;">` +
            `<circle cx="${x}" cy="${y}" r="${r}" fill="rgba(218,165,32,0.22)" stroke="#b72b2b" stroke-width="1.4" stroke-dasharray="2.5 1.5"/>` +
            `<polygon points="${dPts}" fill="#f6c445" stroke="#5b1414" stroke-width="0.9"/>` +
            `</g>`
        );
      });
    } else {
      this.lastFlows = null;
    }

    if (showStressMarkers && this.lastStress) {
      for (const m of this.lastStress.stressedCenters) {
        const x = rn(m.x, 2);
        const y = rn(m.y - 6, 2);
        const fill = STRESS_COLORS[m.tier];
        parts.push(
          `<g data-stress-market="${m.marketId}" style="pointer-events: all; cursor: help;">` +
            `<circle cx="${x}" cy="${y}" r="5.5" fill="${fill}" stroke="#23120b" stroke-width="1.1"/>` +
            `<text x="${x}" y="${rn(y + 2.3, 2)}" text-anchor="middle" font-size="7.5" font-weight="bold" fill="#fff">!</text>` +
            `</g>`
        );
      }
    }

    group.innerHTML = parts.join("");
  }

  private renderLegend(): void {
    findEl(LEGEND_ID)?.remove();
    if (!this.isAnyActive()) return;

    const legend = document.createElement("aside");
    legend.id = LEGEND_ID;
    legend.className = "economic-lens-legend";

    const sections: string[] = [];

    if (this.activeChoropleth === "gdpPerCapita" && this.lastGdp) {
      const { minWealth, medianWealth, maxWealth, granularity } = this.lastGdp;
      sections.push(/* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("GDP / Capita")}</span>
            <div class="ell-pills">
              <button type="button" class="ell-pill ${granularity === "province" ? "active" : ""}" data-ell-gran="province">${t("Province")}</button>
              <button type="button" class="ell-pill ${granularity === "state" ? "active" : ""}" data-ell-gran="state">${t("State")}</button>
            </div>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #f2e6c9, #cde09b, #6ec07e, #2b8cbe, #134b6e);"></div>
          <div class="ell-scale">
            <span>${formatPrice(minWealth)}</span>
            <span>${t("Med")}: ${formatPrice(medianWealth)}</span>
            <span>${formatPrice(maxWealth)}</span>
          </div>
        </div>
      `);
    } else if (this.activeChoropleth === "tradeSphere" && this.lastSphere) {
      const chips = this.lastSphere.spheres
        .slice(0, 6)
        .map(
          s =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(s.color)}"></span>${escapeHtml(s.name)} (${s.clientCount})</span>`
        )
        .join("");
      sections.push(/* html */ `
        <div class="ell-section">
          <div class="ell-title-row"><span>${t("Trade Spheres & Dependency")}</span></div>
          <div class="ell-chips">${chips || `<span class="ell-muted">${t("No dominant foreign spheres")}</span>`}</div>
          <div class="ell-chips" style="margin-top:0.2em"><span class="ell-chip"><span class="ell-dot" style="background:#b8bec6"></span>${t("Autarkic / Diversified")}</span></div>
        </div>
      `);
    } else if (this.activeChoropleth === "priceStress" && this.lastStress) {
      const cat = this.stressCategory;
      sections.push(/* html */ `
        <div class="ell-section">
          <div class="ell-title-row"><span>${t("Price Stress & Shortages")}</span></div>
          <div class="ell-pills" style="margin-bottom:0.3em">
            <button type="button" class="ell-pill ${cat === "all" ? "active" : ""}" data-ell-stress="all">${t("All")}</button>
            <button type="button" class="ell-pill ${cat === "food" ? "active" : ""}" data-ell-stress="food">${t("Food")}</button>
            <button type="button" class="ell-pill ${cat === "utilities" ? "active" : ""}" data-ell-stress="utilities">${t("Fuel")}</button>
            <button type="button" class="ell-pill ${cat === "military" ? "active" : ""}" data-ell-stress="military">${t("Military")}</button>
          </div>
          <div class="ell-chips">
            <span class="ell-chip"><span class="ell-dot" style="background:${STRESS_COLORS.calm}"></span>${t("Calm")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:${STRESS_COLORS.tight}"></span>${t("Tight")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:${STRESS_COLORS.amber}"></span>${t("Amber")}</span>
            <span class="ell-chip"><span class="ell-dot" style="background:${STRESS_COLORS.crimson}"></span>${t("Crisis")}</span>
          </div>
        </div>
      `);
    }

    if (this.tradeFlowsOn && this.lastFlows) {
      const goods = this.lastFlows.topGoodLegend
        .map(
          g =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(g.color)}"></span>${escapeHtml(g.name)}</span>`
        )
        .join("");
      sections.push(/* html */ `
        <div class="ell-section">
          <div class="ell-title-row"><span>${t("Trade Flows & Chokepoints")}</span></div>
          <div class="ell-chips">${goods || `<span class="ell-muted">${t("No inter-market deals")}</span>`}</div>
          <div class="ell-chips" style="margin-top:0.2em"><span class="ell-chip"><span class="ell-dot" style="background:#f6c445;border-color:#b72b2b"></span>${t("Strategic Chokepoints")} (${this.lastFlows.chokepoints.length})</span></div>
        </div>
      `);
    }

    legend.innerHTML = /* html */ `
      <div class="ell-header">
        <strong>${t("Economic Map Lens")}</strong>
        <button type="button" class="ell-close" id="economicLensClose" title="${t("Close lens")}">×</button>
      </div>
      ${sections.join("")}
    `;

    legend.addEventListener("click", event => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
      if (!target) return;
      if (target.id === "economicLensClose") return this.clear();
      if (target.dataset.ellGran) return this.setGdpGranularity(target.dataset.ellGran as GdpGranularity);
      if (target.dataset.ellStress) return this.setStressCategory(target.dataset.ellStress as StressCategory);
    });

    (findEl("optionsContainer") ?? document.body).append(legend);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export const EconomicLenses = new EconomicLensesModule();
