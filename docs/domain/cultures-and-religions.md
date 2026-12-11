# Cultures & Living Religions Architecture (`v0.6`)

> Living faiths with CK3-style doctrines, sacred tenets, Holy Sites, Spiritual Heads, secular separation mechanics, and multi-system Economy / Politics / Diplomacy coupling.

## Overview

Version `0.6.0` introduces **Living Religions** while preserving full backward compatibility with `.map` `v1.157.0` saves. Every religion's dynamic data lives on an optional `religion.living` object (`LivingReligionData`), deterministically seeded during religion generation or on demand via `LivingReligions.backfillDefaults()`.

Key source modules:
- **Types & Catalog:** [religions.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/types/religions.ts), [data/religions.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/data/religions.ts)
- **Pure Modifiers & Backfill:** [religion-modifiers.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/model/society/religion-modifiers.ts)
- **Engine & Simulation:** [living-religions.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/model/society/living-religions.ts)
- **UI Controllers:** [religion-inspector.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/controllers/society/religion-inspector.ts), [religions-editor.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/controllers/society/religions-editor.ts), [state-overview.ts](file:///d:/Project/map-generator/Fantasy-Map-Generator/src/controllers/political/state-overview.ts)

---

## 1. CK3-Style Doctrine Matrix & Tenets

Each `LivingReligionData` contains:
- **7 Structural Doctrines:**
  - `pluralism`: `"fundamentalist"` | `"righteous"` | `"pluralist"`
  - `headOfFaith`: `"none"` | `"spiritual"` | `"temporal"`
  - `clericalAppointment`: `"theocratic"` | `"temporal_revocable"` | `"congregational"`
  - `gender`: `"male_dominated"` | `"equal"` | `"female_dominated"`
  - `marriage`: `"monogamous"` | `"polygamous"` | `"concubinage"`
  - `economicEthic`: `"charity_alms"` | `"merchant_guild"` | `"monastic_scholarship"` | `"tithe_estates"`
  - `militancy`: `"pacifist"` | `"defensive"` | `"sanctioned_holy_war"`
- **Virtues & Sins (8th slot):** Up to **3 Virtues** and **3 disjoint Sins** chosen from the existing 10 `RulerTraitId`s (`pious`, `just`, `mercantile`, `martial`, `scholarly`, `popular`, `reformer`, `miser`, `ambitious`, `corrupt`).
- **3 Sacred Tenets:** Chosen from 16 tenets (e.g., `sacred_pilgrimages`, `armed_pilgrimages`, `monasticism`, `syncretic_folk`, `divine_right`, `merchant_sanctuaries`, `crusading_orders`, `scholarly_scripture`) with mutual incompatibility and pacifist guards.

---

## 1B. Living Theology, Institutional Lexicon & Hybrid Naming

- **Four Theological Pillars (`religion.living.theology`):**
  - `cosmology` (`creator_covenant`, `cosmic_dualism`, `pantheon_domains`, `world_soul`, `cyclical_cosmos`, `natural_law`)
  - `soteriology` (`faith_grace`, `righteous_works`, `enlightenment_release`, `ancestral_continuity`, `heroic_apotheosis`, `civic_harmony`)
  - `authority` (`revealed_scripture`, `living_prophets`, `sacred_tradition`, `philosophical_canon`, `ancestral_oral`)
  - `domain` (`sun_radiance`, `law_scales`, `hearth_harvest`, `sea_storm`, `stars_fate`, `flame_forge`, `shadow_mystery`, `mountain_stone`), seeded automatically from origin cell coastal/elevation geography and deity motif.
- **Editable Lexicon & Naming:** Generates `scripture`, `founder`, `primateTitle`, `clergyTitle`, `templeNoun`, and `demonym`. Newly generated worlds invoke `backfillLivingReligions(true, { applyTheologyNames: true })` for Hybrid Culture + Theology naming while preserving saved map names on reload unless manually regenerated in `ReligionInspector`.
- **Procedural Creed & Mechanical Couplings:**
  - `composeReligionCreed(religion)` dynamically synthesizes a readable Creed (with optional `customCreed` override).
  - **Theological Kinship & Heresy Schism (`getInterfaithOpinion`):** Shared Cosmology softens religious divide (`+4`), while a `fundamentalist` parent vs. its `Heresy` child triggers a `Heresy Schism` (`-5`) hostility driver.
  - **Cosmology-Aware Secularization Friction:** `natural_law` / `civic_harmony` soften Clergy backlash under `secular_separation`, while `creator_covenant` + `revealed_scripture` sharpen it.

---

## 2. Holy Sites, Pilgrimages & Spiritual Heads

- **Holy Sites (`HolySite[]`):** `Organized` faiths seed `3–5` sanctuaries (`1–2` for `Folk`/`Cult`/`Heresy`), anchored on `religion.center` and prominent co-religionist burgs. Each carries a bonus kind (`pilgrimage`, `fervor`, `scholarship`, `legitimacy`, `defense`).
- **Pilgrimage Economics:** Markets and burgs hosting Holy Sites gain pilgrimage demand multipliers (`getBurgPilgrimageBoost`) and trade margin depth (`getMarketPilgrimageBoost`) scaled by faith `fervor` (`0–100`) and pilgrimage tenets.
- **Spiritual Head:** Seated at the primary Holy Site (or bound to a Temporal Head realm's ruler when `headOfFaith === "temporal"`), with named prelate/primate succession on aging (`72–86+`) and active powers: **Coronation Blessing** (`+8` Legitimacy), **Excommunication** (`-14` Legitimacy & `-18` co-religionist opinion), and **Sacred War**.

---

## 3. Secular States (`laws.church_state === "secular_separation"`)

When a realm passes **Secular Separation**:
1. **No Official State Religion:** `getOfficialReligionId(state)` returns `null` while `getMajorityReligionId(state)` continues reporting popular faith composition for Demographics.
2. **Spiritual Head Immunity & Action Locks:** Secular sovereigns are immune to Excommunication and cannot seek Coronation Blessings, petition Excommunications, or declare Sacred Wars (`holy_war` / `reclaim_holy_site`).
3. **Fiscal & Economic Separation:** Clerical tithe outflow is `0` (`state.economy.titheSpent = 0`). State-level religious doctrine bonuses do not apply; society-level popular faith economic/development ethics apply at `50%` grassroots weight.
4. **Open Holy Site Stewardship:** Secular stewards welcome pilgrims freely (preserving Holy Site market commerce and incurring only `-2` fervor tension instead of hostile `-9` occupation drain). Only `fundamentalist` neighbors at `Fervor >= 75` can press `reclaim_holy_site` against a secular steward.
5. **Politics & Minority Unrest:** Minority religious unrest in provinces drops by `-80%` (`unrestMinorityMult = 0.2`), Virtue/Sin Legitimacy swings are `0` on the crown, and conservative Clergy estates push back (`-12` approval) if the majority population belongs to a `fundamentalist` or `theocratic` faith.
6. **Diplomacy:** Secular realms avoid normal religious-divide penalties (and gain `+4 Secular Accord` with one another), while Theocracies and `fundamentalist` states apply `-9` to `-15` *Secularist State* / *Impious Holy Site Stewardship* penalties.

---

## 4. Roadmap (`v0.6.1–v0.6.3`)

- **`v0.6.1` Dynamic Faith Lifecycle:** Missionary cell conversion waves, Organic Schisms & Heresies, Ecumenical Councils, and Secularization / Reform movements.
- **`v0.6.2` Living Cultures:** Cultural Ethos & 3 Traditions, Cultural Prestige, Kinship/Language affinity effects, and Cultural Divergence/Hybridization (Ethnogenesis).
- **`v0.6.3` Society Lenses & Global Ledger:** Holy Sites / Fervor / Secularization map lenses and a Global Cultures & Religions Ledger dialog.
