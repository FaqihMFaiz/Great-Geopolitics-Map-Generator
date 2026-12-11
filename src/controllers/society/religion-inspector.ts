import { Controllers } from "@/controllers";
import {
  ALL_RULER_TRAITS,
  DOCTRINE_SLOT_DEFS,
  DOCTRINE_SLOT_ORDER,
  getDoctrineOption,
  getTheologyOption,
  HOLY_SITE_BONUS_CATALOG,
  RELIGION_TENET_CATALOG,
  RELIGION_TENET_IDS,
  RULER_TRAIT_META,
  THEOLOGY_PILLAR_DEFS,
  THEOLOGY_PILLAR_ORDER
} from "@/data/religions";
import { LivingReligions } from "@/model/society/living-religions";
import {
  composeReligionCreed,
  ensureReligionTheology,
  getBurgPilgrimageBoost,
  getHolySiteOwnershipSummary,
  getMajorityReligionId,
  getOfficialReligionId,
  getReligionById,
  isSecularState
} from "@/model/society/religion-modifiers";
import { getArea, getAreaUnit, getPeople } from "@/model/units";
import { Layers } from "@/renderers/layers";
import { Csv } from "@/services/io/csv";
import type { RulerTraitId } from "@/types/politics";
import type {
  DoctrineSlotId,
  HolySiteBonusKind,
  ReligionLexicon,
  ReligionTenetId,
  TheologyPillarId
} from "@/types/religions";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

type InspectorTab = "doctrines" | "theology" | "holySites" | "adherents";

const dialogId = "religionInspector";
const STYLE_ID = "religionInspectorStyles";

let activeReligionId = 1;
let activeTab: InspectorTab = "doctrines";

function ensureInspectorStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = /* css */ `
    #${dialogId} { width: 100%; max-width: 100%; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
    #${dialogId} .ri-body { overflow-y: auto; overflow-x: hidden; padding: 0.7em 0.9em; background: #faf7f2; box-sizing: border-box; min-width: 0; width: 100%; }
    #${dialogId} .ri-header { display: flex; align-items: center; justify-content: space-between; gap: 0.7em; flex-wrap: wrap; padding-bottom: 0.6em; border-bottom: 1px solid #e2d8ca; margin-bottom: 0.7em; }
    #${dialogId} .ri-title-wrap { display: flex; align-items: center; gap: 0.55em; flex-wrap: wrap; min-width: 0; }
    #${dialogId} .ri-swatch { display: inline-block; width: 13px; height: 13px; border-radius: 3px; border: 1px solid rgba(0,0,0,0.25); }
    #${dialogId} .ri-controls { display: flex; align-items: center; gap: 0.45em; flex-wrap: wrap; max-width: 100%; }
    #${dialogId} .ri-tabs { display: flex; gap: 0.35em; margin-bottom: 0.75em; flex-wrap: wrap; }
    #${dialogId} .ri-tab { padding: 0.35em 0.75em; border-radius: 5px; border: 1px solid #d7cbbd; background: #fffcf7; cursor: pointer; font-weight: 500; }
    #${dialogId} .ri-tab.active { background: #7e2d53; color: #fff; border-color: #7e2d53; }
    #${dialogId} .ri-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.55em; margin-bottom: 0.75em; }
    #${dialogId} .ri-card { background: #fffcf7; border: 1px solid #e5ddd0; border-radius: 6px; padding: 0.55em 0.7em; min-width: 0; box-sizing: border-box; }
    #${dialogId} .ri-card-label { font-size: 0.76em; text-transform: uppercase; letter-spacing: 0.04em; color: #756b60; margin-bottom: 0.2em; }
    #${dialogId} .ri-card-val { font-size: 1.05em; font-weight: 700; color: #2b2623; }
    #${dialogId} .ri-card-sub { font-size: 0.8em; color: #665d52; margin-top: 0.15em; }
    #${dialogId} .ri-panel { background: #fffcf7; border: 1px solid #e5ddd0; border-radius: 6px; padding: 0.65em 0.8em; margin-bottom: 0.75em; min-width: 0; max-width: 100%; box-sizing: border-box; }
    #${dialogId} .ri-panel h4 { margin: 0 0 0.45em; font-size: 0.94em; color: #3d342c; }
    #${dialogId} .ri-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.55em; }
    #${dialogId} .ri-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.55em; }
    #${dialogId} .ri-field { display: flex; flex-direction: column; gap: 0.2em; background: #f8f4ec; padding: 0.45em 0.55em; border-radius: 5px; border: 1px solid #ebe2d4; min-width: 0; max-width: 100%; box-sizing: border-box; }
    #${dialogId} .ri-field label { font-size: 0.8em; font-weight: 600; color: #4f463d; }
    #${dialogId} select, #${dialogId} .ri-field input, #${dialogId} #riFaithNameInput { height: auto; min-height: 2.15em; line-height: 1.3; font-size: 0.88em; padding: 0.25em 0.45em; border-radius: 4px; border: 1px solid #cfc4b6; background: #fff; box-sizing: border-box; max-width: 100%; }
    #${dialogId} .ri-field select, #${dialogId} .ri-field input { width: 100%; min-width: 0; }
    #${dialogId} .ri-name-row { display: flex; gap: 0.45em; flex-wrap: wrap; align-items: center; }
    #${dialogId} #riFaithNameInput { flex: 1 1 200px; min-width: 0; }
    #${dialogId} .ri-creed { font-style: italic; color: #3d342c; margin-bottom: 0.45em; line-height: 1.45; background: #f8f4ec; padding: 0.5em 0.65em; border-radius: 5px; border-left: 3px solid #7e2d53; white-space: normal; overflow-wrap: break-word; word-break: break-word; max-width: 100%; box-sizing: border-box; }
    #${dialogId} .ri-field-note { font-size: 0.76em; color: #6a6156; line-height: 1.3; overflow-wrap: break-word; }
    #${dialogId} .ri-trait-grid { display: flex; flex-wrap: wrap; gap: 0.35em; }
    #${dialogId} .ri-trait-btn { padding: 0.25em 0.55em; border-radius: 999px; border: 1px solid #d5cabd; background: #fff; cursor: pointer; font-size: 0.82em; }
    #${dialogId} .ri-trait-btn.virtue { background: #e8f5e9; border-color: #2e7d32; color: #1b5e20; font-weight: 600; }
    #${dialogId} .ri-trait-btn.sin { background: #fdecea; border-color: #c62828; color: #8e1818; font-weight: 600; }
    #${dialogId} .ri-table { width: 100%; border-collapse: collapse; font-size: 0.86em; }
    #${dialogId} .ri-table th, #${dialogId} .ri-table td { padding: 0.38em 0.45em; border-bottom: 1px solid #ebe3d7; text-align: left; }
    #${dialogId} .ri-table th { font-size: 0.78em; text-transform: uppercase; color: #6e6459; background: #f5efe6; }
    #${dialogId} .ri-badge { display: inline-block; padding: 0.12em 0.45em; border-radius: 4px; font-size: 0.76em; font-weight: 600; background: #eee7dc; color: #433a30; }
    #${dialogId} .ri-badge.pos { background: #e6f4ea; color: #1e6b34; }
    #${dialogId} .ri-badge.warn { background: #fef3c7; color: #92400e; }
    #${dialogId} .ri-badge.neg { background: #fee2e2; color: #991b1b; }
    #${dialogId} .ri-btn { padding: 0.25em 0.55em; border-radius: 4px; border: 1px solid #cfc4b6; background: #fffcf7; cursor: pointer; font-size: 0.82em; }
    #${dialogId} .ri-btn:hover { background: #f2ebe0; }
    #${dialogId} .ri-btn.primary { background: #7e2d53; color: #fff; border-color: #7e2d53; }
    #${dialogId} .ri-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  `;
  document.head.appendChild(style);
}

function getActiveReligions() {
  return (pack.religions ?? []).filter(r => r?.i && !r.removed);
}

function collectAdherentStats(religionId: number) {
  let rural = 0;
  let urban = 0;
  const cells = pack.cells;
  if (cells?.i?.length && cells.religion) {
    for (const c of cells.i) {
      if ((cells.religion[c] || 0) !== religionId) continue;
      rural += cells.pop?.[c] || 0;
      const bId = cells.burg?.[c];
      if (bId && pack.burgs?.[bId] && !pack.burgs[bId].removed) {
        urban += pack.burgs[bId].population || 0;
      }
    }
  }
  const adherents: { stateId: number; name: string; color: string; status: "official" | "secular" }[] = [];
  for (const st of pack.states ?? []) {
    if (!st?.i || st.removed) continue;
    const maj = getMajorityReligionId(st);
    const off = getOfficialReligionId(st);
    if (off === religionId) {
      adherents.push({ stateId: st.i, name: st.fullName || st.name, color: st.color || "#999", status: "official" });
    } else if (maj === religionId && isSecularState(st)) {
      adherents.push({ stateId: st.i, name: st.fullName || st.name, color: st.color || "#999", status: "secular" });
    }
  }
  return {
    population: getPeople(rural, urban),
    adherents
  };
}

function renderDoctrinesTab(religionId: number): string {
  const living = LivingReligions.ensureLiving(religionId);
  if (!living) return "";
  const doc = living.doctrines;

  const doctrineFields = DOCTRINE_SLOT_ORDER.map(slot => {
    const def = DOCTRINE_SLOT_DEFS[slot];
    const current = String(doc[slot]);
    const currentOpt = getDoctrineOption(slot, current);
    const opts = def.options
      .map(o => `<option value="${o.id}"${o.id === current ? " selected" : ""}>${escapeHtml(o.label())}</option>`)
      .join("");
    return `<div class="ri-field">
      <label>${escapeHtml(def.label())}</label>
      <select data-ri-doctrine="${slot}">${opts}</select>
      <div class="ri-field-note">${escapeHtml(currentOpt.description())}</div>
    </div>`;
  }).join("");

  const tenetSlots = [0, 1, 2]
    .map(slotIdx => {
      const currentTid = living.tenets[slotIdx] || "";
      const def = currentTid ? RELIGION_TENET_CATALOG[currentTid] : null;
      const options = RELIGION_TENET_IDS.map(tid => {
        const td = RELIGION_TENET_CATALOG[tid];
        return `<option value="${tid}"${tid === currentTid ? " selected" : ""}>${escapeHtml(td.label())}</option>`;
      }).join("");
      return `<div class="ri-field">
        <label>${t("Tenet #{{n}}", { n: slotIdx + 1 })}</label>
        <select data-ri-tenet="${slotIdx}">${options}</select>
        <div class="ri-field-note">${escapeHtml(def ? def.description() : t("Select a sacred tenet."))}</div>
      </div>`;
    })
    .join("");

  const traitButtons = ALL_RULER_TRAITS.map(tid => {
    const isVirtue = doc.virtues.includes(tid);
    const isSin = doc.sins.includes(tid);
    const cls = isVirtue ? "virtue" : isSin ? "sin" : "";
    const tag = isVirtue ? ` (${t("Virtue")})` : isSin ? ` (${t("Sin")})` : "";
    return `<button type="button" class="ri-trait-btn ${cls}" data-ri-trait="${tid}" data-tip="${t("Click to cycle: Neutral → Virtue → Sin → Neutral (max 3 each)")}">
      ${escapeHtml(RULER_TRAIT_META[tid].label())}${escapeHtml(tag)}
    </button>`;
  }).join("");

  return /* html */ `
    <div class="ri-panel">
      <h4>${t("Sacred Doctrines (8 Modular Pillars)")}</h4>
      <div class="ri-grid">${doctrineFields}</div>
    </div>
    <div class="ri-panel">
      <h4>${t("Three Sacred Tenets")}</h4>
      <div class="ri-grid">${tenetSlots}</div>
    </div>
    <div class="ri-panel">
      <h4>${t("Virtues & Sins (Ruler Legitimacy Resonance · Max 3 Each)")}</h4>
      <div class="ri-trait-grid">${traitButtons}</div>
    </div>
  `;
}

function renderHolySitesTab(religionId: number): string {
  const rel = getReligionById(religionId);
  const living = LivingReligions.ensureLiving(religionId);
  if (!rel || !living) return "";

  const rows = living.holySites
    .map(site => {
      const owner = site.stateId ? pack.states?.[site.stateId] : undefined;
      let statusBadge = `<span class="ri-badge">${t("Unclaimed")}</span>`;
      if (owner?.i && !owner.removed) {
        if (isSecularState(owner)) {
          statusBadge = `<span class="ri-badge warn">${t("Secular Steward (Open)")}</span>`;
        } else if (getOfficialReligionId(owner) === religionId) {
          statusBadge = `<span class="ri-badge pos">${t("Held by Faith")}</span>`;
        } else {
          statusBadge = `<span class="ri-badge neg">${t("Hostile Control")}</span>`;
        }
      }
      const boost = site.burgId ? getBurgPilgrimageBoost(site.burgId) : { demandMult: 1, marginBonus: 0, siteCount: 0 };
      const bonusDef = HOLY_SITE_BONUS_CATALOG[site.bonusKind];
      return `<tr>
        <td><b>${escapeHtml(site.name)}</b> ${site.primary ? `<span class="ri-badge pos">${t("Primary")}</span>` : ""}</td>
        <td><span class="ri-badge" data-tip="${escapeHtml(bonusDef.description())}">${escapeHtml(bonusDef.shortLabel())}</span></td>
        <td>${owner ? escapeHtml(owner.fullName || owner.name) : t("Neutral")} ${statusBadge}</td>
        <td>${boost.demandMult > 1 ? `+${rn((boost.demandMult - 1) * 100, 0)}% ${t("Demand")}` : "—"}</td>
        <td style="white-space:nowrap">
          <button type="button" class="ri-btn" data-ri-locate-cell="${site.cellId}">${t("Locate")}</button>
          ${!site.primary ? `<button type="button" class="ri-btn" data-ri-primary-site="${site.id}">${t("Primary")}</button>` : ""}
          ${living.holySites.length > 1 ? `<button type="button" class="ri-btn" data-ri-remove-site="${site.id}">${t("Remove")}</button>` : ""}
        </td>
      </tr>`;
    })
    .join("");

  const burgOptions = (pack.burgs ?? [])
    .filter(b => b?.i && !b.removed && !living.holySites.some(hs => hs.burgId === b.i))
    .slice(0, 60)
    .map(
      b =>
        `<option value="${b.i}">${escapeHtml(b.name || `#${b.i}`)} (${escapeHtml(pack.states?.[b.state ?? 0]?.name || t("Neutral"))})</option>`
    )
    .join("");

  const bonusOptions = Object.values(HOLY_SITE_BONUS_CATALOG)
    .map(b => `<option value="${b.id}">${escapeHtml(b.label())}</option>`)
    .join("");

  return /* html */ `
    <div class="ri-panel">
      <h4>${t("Sacred Holy Sites & Pilgrimage Sanctuaries")}</h4>
      <table class="ri-table">
        <thead><tr>
          <th>${t("Sanctuary")}</th>
          <th>${t("Blessing")}</th>
          <th>${t("Stewardship")}</th>
          <th>${t("Pilgrimage")}</th>
          <th>${t("Actions")}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    ${
      burgOptions && living.holySites.length < 6
        ? `<div class="ri-panel">
            <h4>${t("Designate New Holy Site")}</h4>
            <div style="display:flex;gap:0.5em;flex-wrap:wrap;align-items:center">
              <select id="riAddSiteBurg">${burgOptions}</select>
              <select id="riAddSiteBonus">${bonusOptions}</select>
              <button type="button" class="ri-btn primary" data-ri-add-site>${t("Add Holy Site")}</button>
            </div>
          </div>`
        : ""
    }
  `;
}

function renderAdherentsTab(religionId: number): string {
  const living = LivingReligions.ensureLiving(religionId);
  if (!living) return "";
  const stats = collectAdherentStats(religionId);
  const simCycle = pack.states?.[0]?.economy?.simCycle ?? pack.states?.[0]?.worldDiplomacy?.cycle ?? 0;

  const hof = living.headOfFaith;
  const hofHtml = hof
    ? `<div class="ri-cards">
        <div class="ri-card">
          <div class="ri-card-label">${escapeHtml(hof.title)}</div>
          <div class="ri-card-val">${escapeHtml(hof.name)}</div>
          <div class="ri-card-sub">${t("Age {{age}} · {{mode}}", {
            age: Math.floor(hof.age),
            mode: living.doctrines.headOfFaith === "temporal" ? t("Temporal Sovereign") : t("Spiritual Primate")
          })}</div>
        </div>
        <div class="ri-card">
          <div class="ri-card-label">${t("Sacred Seat")}</div>
          <div class="ri-card-val">${escapeHtml(hof.seatStateId ? pack.states?.[hof.seatStateId]?.name || t("Neutral") : t("Autonomous"))}</div>
          <div class="ri-card-sub">${hof.seatBurgId ? escapeHtml(pack.burgs?.[hof.seatBurgId]?.name || "") : t("Wandering See")}</div>
        </div>
      </div>`
    : `<div class="ri-card-sub">${t("Autonomous congregations with no central Head of Faith.")}</div>`;

  const activeExcomms = Object.entries(living.excommunicatedStates)
    .filter(([, exp]) => exp > simCycle)
    .map(([sIdStr]) => {
      const sId = Number(sIdStr);
      const st = pack.states?.[sId];
      return `<div style="display:flex;align-items:center;justify-content:space-between;gap:0.5em;padding:0.25em 0">
        <span><b>${escapeHtml(st?.fullName || st?.name || `#${sId}`)}</b> — ${t("Excommunicated")}</span>
        <button type="button" class="ri-btn" data-ri-lift-excomm="${sId}">${t("Lift Excommunication")}</button>
      </div>`;
    })
    .join("");

  const adherentRows = stats.adherents
    .map(
      a => `<tr>
        <td>
          <span class="ri-swatch" style="background:${escapeHtml(a.color)};vertical-align:middle;margin-right:4px"></span>
          <button type="button" class="ri-btn" data-ri-open-state="${a.stateId}">${escapeHtml(a.name)}</button>
        </td>
        <td>${
          a.status === "secular"
            ? `<span class="ri-badge warn">${t("Secular Majority (Disestablished)")}</span>`
            : `<span class="ri-badge pos">${t("Official State Faith")}</span>`
        }</td>
      </tr>`
    )
    .join("");

  const logRows = (living.log ?? [])
    .slice(0, 10)
    .map(
      e =>
        `<div style="font-size:0.82em;padding:0.2em 0;border-bottom:1px solid #f0e8dc"><b>#${e.cycle}</b> ${escapeHtml(e.summary)}</div>`
    )
    .join("");

  return /* html */ `
    <div class="ri-panel">
      <h4>${t("Head of Faith & Active Decrees")}</h4>
      ${hofHtml}
      ${activeExcomms ? `<div style="margin-top:0.5em;border-top:1px solid #ebe3d7;padding-top:0.45em">${activeExcomms}</div>` : ""}
    </div>
    <div class="ri-panel">
      <h4>${t("Adherent Realms ({{count}})", { count: stats.adherents.length })}</h4>
      ${
        adherentRows
          ? `<table class="ri-table"><thead><tr><th>${t("Realm")}</th><th>${t("Confessional Status")}</th></tr></thead><tbody>${adherentRows}</tbody></table>`
          : `<div class="ri-card-sub">${t("No organized states currently profess this faith as majority.")}</div>`
      }
    </div>
    <div class="ri-panel">
      <h4>${t("Sacred Chronicle")}</h4>
      ${logRows || `<div class="ri-card-sub">${t("No recent ecclesiastical decrees logged.")}</div>`}
    </div>
  `;
}

function renderTheologyTab(religionId: number): string {
  const rel = getReligionById(religionId);
  const living = LivingReligions.ensureLiving(religionId);
  if (!rel || !living) return "";
  const th = ensureReligionTheology(rel);
  const creedText = composeReligionCreed(rel);

  const pillarFields = THEOLOGY_PILLAR_ORDER.map(pillar => {
    const def = THEOLOGY_PILLAR_DEFS[pillar];
    const current = String(th[pillar]);
    const currentOpt = getTheologyOption(pillar, current);
    const opts = def.options
      .map(o => `<option value="${o.id}"${o.id === current ? " selected" : ""}>${escapeHtml(o.label())}</option>`)
      .join("");
    return `<div class="ri-field">
      <label>${escapeHtml(def.label())}</label>
      <select data-ri-theology="${pillar}">${opts}</select>
      <div class="ri-field-note">${escapeHtml(currentOpt.description())}</div>
    </div>`;
  }).join("");

  const lexiconFields: { key: keyof ReligionLexicon; label: string; value: string }[] = [
    { key: "scripture", label: t("Sacred Scripture / Oral Cycle"), value: th.lexicon.scripture },
    { key: "founder", label: t("Founding Prophet / Sage"), value: th.lexicon.founder },
    { key: "primateTitle", label: t("Primate Title"), value: th.lexicon.primateTitle },
    { key: "clergyTitle", label: t("Clergy Collective Title"), value: th.lexicon.clergyTitle },
    { key: "templeNoun", label: t("House of Worship"), value: th.lexicon.templeNoun },
    { key: "demonym", label: t("Adherent Demonym"), value: th.lexicon.demonym }
  ];

  const lexiconHtml = lexiconFields
    .map(
      f => `<div class="ri-field">
        <label>${escapeHtml(f.label)}</label>
        <input type="text" data-ri-lexicon="${f.key}" value="${escapeHtml(f.value)}" />
      </div>`
    )
    .join("");

  return /* html */ `
    <div class="ri-panel">
      <h4>${t("Faith Name & Identity")}</h4>
      <div class="ri-name-row">
        <input type="text" id="riFaithNameInput" value="${escapeHtml(rel.name)}" />
        <button type="button" class="ri-btn" data-ri-rename>${t("Apply Name")}</button>
        <button type="button" class="ri-btn primary" data-ri-regen-name data-tip="${t("Generate a fresh Hybrid Culture + Theology name from current doctrines, domain, and culture")}">${t("Regenerate Name from Theology")}</button>
        <button type="button" class="ri-btn" data-ri-regen-lexicon>${t("Regenerate Lexicon")}</button>
      </div>
    </div>
    <div class="ri-panel">
      <h4>${t("Sacred Creed")}</h4>
      <div class="ri-creed">${escapeHtml(creedText)}</div>
      <textarea id="riCustomCreed" rows="2" placeholder="${t("Optional custom Creed override (leave blank for live Procedural Creed)...")}" style="width:100%;box-sizing:border-box;padding:0.35em 0.45em;border-radius:4px;border:1px solid #cfc4b6;font-size:0.86em">${escapeHtml(th.customCreed || "")}</textarea>
      <div style="display:flex;gap:0.4em;margin-top:0.35em">
        <button type="button" class="ri-btn" data-ri-save-creed>${t("Save Custom Creed")}</button>
        ${th.customCreed ? `<button type="button" class="ri-btn" data-ri-clear-creed>${t("Reset to Auto Creed")}</button>` : ""}
      </div>
    </div>
    <div class="ri-panel">
      <h4>${t("Four Theological Pillars")}</h4>
      <div class="ri-grid-2">${pillarFields}</div>
    </div>
    <div class="ri-panel">
      <h4>${t("Scripture, Founder & Institutional Lexicon")}</h4>
      <div class="ri-grid-2">${lexiconHtml}</div>
    </div>
  `;
}

function renderInspector(): void {
  const rel = getReligionById(activeReligionId) ?? getActiveReligions()[0];
  if (!rel) return;
  activeReligionId = rel.i;

  const living = LivingReligions.ensureLiving(rel.i);
  if (!living) return;
  const stats = collectAdherentStats(rel.i);
  const siteSummary = getHolySiteOwnershipSummary(rel);
  const switcherOptions = getActiveReligions()
    .map(r => `<option value="${r.i}"${r.i === rel.i ? " selected" : ""}>${escapeHtml(r.name)}</option>`)
    .join("");

  const tabBody =
    activeTab === "doctrines"
      ? renderDoctrinesTab(rel.i)
      : activeTab === "theology"
        ? renderTheologyTab(rel.i)
        : activeTab === "holySites"
          ? renderHolySitesTab(rel.i)
          : renderAdherentsTab(rel.i);

  const html = /* html */ `<div class="ri-body">
    <div class="ri-header">
      <div class="ri-title-wrap">
        <span class="ri-swatch" style="background:${escapeHtml(rel.color)}"></span>
        <div>
          <div style="font-size:1.12em;font-weight:700">${escapeHtml(rel.name)}</div>
          <div style="font-size:0.82em;color:#665d52">${escapeHtml(rel.type)} · ${escapeHtml(rel.form)}${rel.deity ? ` · ${t("Deity")}: ${escapeHtml(rel.deity)}` : ""}</div>
        </div>
      </div>
      <div class="ri-controls">
        <select id="riSwitcher" aria-label="${t("Switch Religion")}">${switcherOptions}</select>
        <button type="button" class="ri-btn" data-ri-export-csv>${t("CSV")}</button>
      </div>
    </div>

    <div class="ri-cards">
      <div class="ri-card">
        <div class="ri-card-label">${t("Faith Fervor")}</div>
        <div class="ri-card-val">${living.fervor}%</div>
        <input type="range" min="0" max="100" value="${living.fervor}" id="riFervorSlider" style="width:100%" />
      </div>
      <div class="ri-card">
        <div class="ri-card-label">${t("Adherents & Realms")}</div>
        <div class="ri-card-val">${si(stats.population)}</div>
        <div class="ri-card-sub">${stats.adherents.length} ${t("realms")} · ${si(getArea(rel.area || 0))}${getAreaUnit()}</div>
      </div>
      <div class="ri-card">
        <div class="ri-card-label">${t("Holy Sites Controlled")}</div>
        <div class="ri-card-val">${siteSummary.heldByFaith} / ${siteSummary.total}</div>
        <div class="ri-card-sub">${siteSummary.heldBySecular ? `${siteSummary.heldBySecular} ${t("secular open")} · ` : ""}${siteSummary.heldByHostile} ${t("hostile")}</div>
      </div>
    </div>

    <div class="ri-tabs">
      <button type="button" class="ri-tab ${activeTab === "doctrines" ? "active" : ""}" data-ri-tab="doctrines">${t("Doctrines & Tenets")}</button>
      <button type="button" class="ri-tab ${activeTab === "theology" ? "active" : ""}" data-ri-tab="theology">${t("Theology & Naming")}</button>
      <button type="button" class="ri-tab ${activeTab === "holySites" ? "active" : ""}" data-ri-tab="holySites">${t("Holy Sites ({{n}})", { n: living.holySites.length })}</button>
      <button type="button" class="ri-tab ${activeTab === "adherents" ? "active" : ""}" data-ri-tab="adherents">${t("Spiritual Head & Realms")}</button>
    </div>

    ${tabBody}
  </div>`;

  const container = ensureEl(dialogId);
  container.innerHTML = html;
  bindInspectorEvents(rel.i);
  Dialog.update(dialogId, { title: `${t("Faith Inspector")}: ${rel.name}` });
}

function bindInspectorEvents(religionId: number): void {
  const root = findEl(dialogId);
  if (!root) return;

  root.querySelector("#riSwitcher")?.addEventListener("change", ev => {
    activeReligionId = Number((ev.target as HTMLSelectElement).value);
    renderInspector();
  });

  root.querySelector("#riFervorSlider")?.addEventListener("change", ev => {
    LivingReligions.setFervor(religionId, Number((ev.target as HTMLInputElement).value));
    renderInspector();
    refreshEditors();
  });

  root.querySelectorAll<HTMLElement>("[data-ri-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      activeTab = (btn.dataset.riTab as InspectorTab) || "doctrines";
      renderInspector();
    });
  });

  root.querySelectorAll<HTMLSelectElement>("[data-ri-doctrine]").forEach(sel => {
    sel.addEventListener("change", () => {
      const slot = sel.dataset.riDoctrine as DoctrineSlotId;
      const res = LivingReligions.setDoctrine(religionId, slot, sel.value);
      if (!res.ok) tip(res.reason || t("Unable to update doctrine"), false, "warn");
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelectorAll<HTMLSelectElement>("[data-ri-tenet]").forEach(sel => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.dataset.riTenet);
      const living = LivingReligions.ensureLiving(religionId);
      if (!living) return;
      const next = [...living.tenets] as ReligionTenetId[];
      next[idx] = sel.value as ReligionTenetId;
      const res = LivingReligions.setTenets(religionId, next);
      if (!res.ok) tip(res.reason || t("Incompatible tenet combination"), false, "warn");
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelectorAll<HTMLElement>("[data-ri-trait]").forEach(btn => {
    btn.addEventListener("click", () => {
      const tid = btn.dataset.riTrait as RulerTraitId;
      const living = LivingReligions.ensureLiving(religionId);
      if (!living) return;
      const virtues = [...living.doctrines.virtues];
      const sins = [...living.doctrines.sins];
      const vIdx = virtues.indexOf(tid);
      const sIdx = sins.indexOf(tid);
      if (vIdx !== -1) {
        virtues.splice(vIdx, 1);
        if (sins.length < 3) sins.push(tid);
      } else if (sIdx !== -1) {
        sins.splice(sIdx, 1);
      } else if (virtues.length < 3) {
        virtues.push(tid);
      } else if (sins.length < 3) {
        sins.push(tid);
      } else {
        tip(t("Maximum 3 Virtues and 3 Sins reached — click an active trait to clear it."), false, "warn");
        return;
      }
      LivingReligions.setVirtuesAndSins(religionId, virtues, sins);
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelectorAll<HTMLElement>("[data-ri-locate-cell]").forEach(btn => {
    btn.addEventListener("click", () => {
      const cellId = Number(btn.dataset.riLocateCell);
      const coords = pack.cells?.p?.[cellId];
      if (coords) zoomTo(coords[0], coords[1], 4, 1000);
    });
  });

  root.querySelectorAll<HTMLElement>("[data-ri-primary-site]").forEach(btn => {
    btn.addEventListener("click", () => {
      LivingReligions.setPrimaryHolySite(religionId, btn.dataset.riPrimarySite || "");
      renderInspector();
    });
  });

  root.querySelectorAll<HTMLElement>("[data-ri-remove-site]").forEach(btn => {
    btn.addEventListener("click", () => {
      const res = LivingReligions.removeHolySite(religionId, btn.dataset.riRemoveSite || "");
      if (!res.ok) tip(res.reason || t("Cannot remove site"), false, "warn");
      renderInspector();
    });
  });

  root.querySelector("[data-ri-add-site]")?.addEventListener("click", () => {
    const burgId = Number((root.querySelector("#riAddSiteBurg") as HTMLSelectElement | null)?.value || 0);
    const bonusKind = ((root.querySelector("#riAddSiteBonus") as HTMLSelectElement | null)?.value ||
      "pilgrimage") as HolySiteBonusKind;
    const res = LivingReligions.addHolySite(religionId, { burgId, bonusKind });
    if (!res.ok) tip(res.reason || t("Cannot add Holy Site"), false, "warn");
    renderInspector();
  });

  root.querySelectorAll<HTMLElement>("[data-ri-lift-excomm]").forEach(btn => {
    btn.addEventListener("click", () => {
      const sId = Number(btn.dataset.riLiftExcomm);
      LivingReligions.liftExcommunication(religionId, sId);
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelectorAll<HTMLElement>("[data-ri-open-state]").forEach(btn => {
    btn.addEventListener("click", () => {
      const sId = Number(btn.dataset.riOpenState);
      if (sId) void Controllers.StateOverview.open(sId);
    });
  });

  root.querySelectorAll<HTMLSelectElement>("[data-ri-theology]").forEach(sel => {
    sel.addEventListener("change", () => {
      const pillar = sel.dataset.riTheology as TheologyPillarId;
      const res = LivingReligions.setTheologyPillar(religionId, pillar, sel.value);
      if (!res.ok) tip(res.reason || t("Unable to update theology"), false, "warn");
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelectorAll<HTMLInputElement>("[data-ri-lexicon]").forEach(inp => {
    inp.addEventListener("change", () => {
      const field = inp.dataset.riLexicon as keyof ReligionLexicon;
      const res = LivingReligions.setLexiconField(religionId, field, inp.value);
      if (!res.ok) tip(res.reason || t("Invalid lexicon value"), false, "warn");
      renderInspector();
      refreshEditors();
    });
  });

  root.querySelector("[data-ri-rename]")?.addEventListener("click", () => {
    const val = (root.querySelector("#riFaithNameInput") as HTMLInputElement | null)?.value || "";
    const res = LivingReligions.renameReligion(religionId, val);
    if (!res.ok) tip(res.reason || t("Invalid name"), false, "warn");
    renderInspector();
    refreshEditors();
  });

  root.querySelector("[data-ri-regen-name]")?.addEventListener("click", () => {
    const res = LivingReligions.regenerateNameFromTheology(religionId);
    if (res.ok) tip(t("Faith renamed to {{name}}", { name: res.name || "" }), false, "success");
    renderInspector();
    refreshEditors();
  });

  root.querySelector("[data-ri-regen-lexicon]")?.addEventListener("click", () => {
    LivingReligions.regenerateLexicon(religionId);
    renderInspector();
    refreshEditors();
  });

  root.querySelector("[data-ri-save-creed]")?.addEventListener("click", () => {
    const val = (root.querySelector("#riCustomCreed") as HTMLTextAreaElement | null)?.value || "";
    LivingReligions.setCustomCreed(religionId, val);
    renderInspector();
    refreshEditors();
  });

  root.querySelector("[data-ri-clear-creed]")?.addEventListener("click", () => {
    LivingReligions.setCustomCreed(religionId, "");
    renderInspector();
    refreshEditors();
  });

  root.querySelector("[data-ri-export-csv]")?.addEventListener("click", () => {
    const rel = getReligionById(religionId);
    const living = rel?.living;
    if (!rel || !living) return;
    const th = ensureReligionTheology(rel);
    const rows: (string | number)[][] = [
      ["Name", rel.name],
      ["Type", rel.type],
      ["Form", rel.form],
      ["Deity", rel.deity || ""],
      ["Fervor", living.fervor],
      ...THEOLOGY_PILLAR_ORDER.map(p => [THEOLOGY_PILLAR_DEFS[p].label(), getTheologyOption(p, String(th[p])).label()]),
      ["Scripture", th.lexicon.scripture],
      ["Founder", th.lexicon.founder],
      ["Primate Title", th.lexicon.primateTitle],
      ["Clergy Title", th.lexicon.clergyTitle],
      ["House of Worship", th.lexicon.templeNoun],
      ["Demonym", th.lexicon.demonym],
      ["Creed", composeReligionCreed(rel)],
      ...DOCTRINE_SLOT_ORDER.map(slot => [
        DOCTRINE_SLOT_DEFS[slot].label(),
        getDoctrineOption(slot, String(living.doctrines[slot])).label()
      ]),
      ["Tenets", living.tenets.map(tid => RELIGION_TENET_CATALOG[tid].label()).join("; ")],
      ["Virtues", living.doctrines.virtues.map(id => RULER_TRAIT_META[id].label()).join("; ")],
      ["Sins", living.doctrines.sins.map(id => RULER_TRAIT_META[id].label()).join("; ")],
      ["Holy Sites", living.holySites.map(hs => `${hs.name} (${hs.bonusKind})`).join("; ")]
    ];
    Csv.download(`Religion ${rel.name}`, ["Attribute", "Value"], rows);
  });
}

function open(religionId?: number): void {
  LivingReligions.backfillDefaults(false);
  const all = getActiveReligions();
  if (!all.length) {
    tip(t("No active religions present on the map."), false, "warn");
    return;
  }
  activeReligionId = religionId && getReligionById(religionId) ? religionId : all[0].i;

  ensureInspectorStyles();
  if (!findEl(dialogId)) {
    ensureEl("dialogs").insertAdjacentHTML("beforeend", `<div id="${dialogId}" class="dialog stable"></div>`);
  }
  if (!Layers.isOn("religions")) Layers.show("religions");

  renderInspector();
  Dialog.open(dialogId, {
    title: `${t("Faith Inspector")}: ${getReligionById(activeReligionId)?.name || ""}`,
    width: "min(760px, calc(100vw - 24px))",
    maxHeight: Math.max(420, window.innerHeight - 36),
    resizable: true,
    rememberPosition: true
  });
}

export const ReligionInspector = {
  open,
  refresh: () => {
    if (findEl(dialogId)) renderInspector();
  }
};
