# Software Development Document (SDD)

**Great Geopolitics Map Generator**

---

## 1. Document Control & Project Overview

| Field | Value |
| --- | --- |
| **Product Name** | Great Geopolitics Map Generator |
| **Package Identifier** | `great-geopolitics-map-generator` |
| **Active Baseline** | `0.5.1` (with active `0.5.x` geopolitical simulation extensions) |
| **Maintainer & Author** | Faqih Muhammad Faiz ([`FaqihMFaiz/Fantasy-Map-Generator`](https://github.com/FaqihMFaiz/Fantasy-Map-Generator)) |
| **Lineage** | Azgaar's Fantasy Map Generator → Baazgar's Fantasy Map Generator → Great Geopolitics Map Generator |
| **License** | MIT |
| **Save Compatibility** | `.map` `v1.157.0` JSON serialization and forward migration via [`auto-update.ts`](../src/services/io/auto-update.ts) |

### 1.1 Purpose & Scope
Great Geopolitics Map Generator (GGMG) is a client-side procedural worldbuilding and grand-strategy geopolitical simulation web and desktop application built for writers, tabletop game masters, cartographers, and simulation designers. Beyond static fantasy cartography, GGMG models dynamic trade markets, regional production, banking/credit cycles, taxation, social strata, constitutional politics, statutory laws, provincial autonomy/charters, multi-tier diplomacy, power blocs, military recruitment, and warfare.

This Software Development Document (SDD) defines the software engineering methodology, layered architecture, data model contracts, discrete-time simulation pipeline, testing/invariant standards, and release workflow for developing and maintaining GGMG.

---

## 2. Software Development Methodology & Lifecycle

Because Economic, Political, Statutory Law, Provincial Autonomy, Diplomatic, and Military subsystems form tight emergent feedback loops, GGMG uses **Iterative Vertical-Slice Development** combined with **Data-Driven, Invariant-Tested Simulation Engineering**:

1. **Iterative Vertical Slices & Risk-Driven Spikes:**
   - Features are shipped as complete domain milestones (e.g., Economy → Politics & Succession → Diplomacy & Blocs → Wars → Statutory Laws → Provincial Autonomy → Autonomous State Investments & Mobilization) spanning `src/types/`, `src/data/`, `src/model/`, `simulation.ts`, `src/controllers/`, and Vitest suites.
   - Mathematically risky mechanics (route graphs, debt restructuring, cross-border migration, front occupation, AI treaties) are prototyped headlessly in Vitest before UI investment.
2. **Data-Driven Design:**
   - Static rules, modifiers, doctrines, law catalogs, provincial statuses, and charters live as declarative data in `src/data/` and remain separate from evaluation engines in `src/model/`.
   - UI previews (`PolicyPreview`, `ReformPreview`, expansion cost tooltips) and simulation ticks consume the exact same model helper functions so previews cannot drift from runtime mechanics.
3. **Layered, Leaf-Safe Dependency Architecture:**
   - Cross-cutting modifiers (e.g., `law-modifiers.ts`, `political-modifiers.ts`, `autonomy.ts`) act as pure, DOM-free leaf modules so Politics, Economy, Diplomacy, and Warfare can query them without circular runtime imports.
4. **Deterministic Discrete-Time Execution:**
   - Randomized mechanics accept an explicit `rng: () => number` parameter so synchronous (`step()`) and asynchronous progress-reporting (`stepAsync()`) runs produce reproducible trajectories for any seed.
5. **Invariant, Soak & Telemetry-Driven Balancing:**
   - Multi-cycle headless simulation benchmarks verify numerical boundedness, cache invalidation, absence of `NaN`/`Infinity`, absence of permanent debt/mobilization deadlocks, and bounded wall-clock budgets. Balance curves are tuned using multi-seed ledger snapshots and CSV exports.

For contributor onboarding and the step-by-step feature checklist, see [`CONTRIBUTING.md`](../CONTRIBUTING.md#L39-L55).

---

## 3. Technology Stack & Platform Targets

| Category | Technologies & Tools |
| --- | --- |
| **Language & Runtime** | TypeScript (`^5.9.3`), Node.js (`>=24.0.0`) |
| **Bundling & Dev Server** | Vite (`^8.3.5`) with Rolldown (`~1.2.16`), HTML entrypoint [`src/index.html`](../src/index.html) |
| **Rendering & Math** | D3 (`^7.9.0`), Three.js (`^0.186.1`) + `three-subdivide`, Delaunator (`^5.1.0`), Polylabel (`^2.1.0`), Lineclip (`^2.0.0`), FlatQueue (`^3.0.0`), Alea PRNG (`^1.0.1`) |
| **Validation, UI & Export** | Zod (`^4.6.7`), Quill (`^2.0.3`), Driver.js (`^1.10.2`), JSZip (`^3.10.2`), custom CSV/PDF report exporters |
| **Desktop & Offline Targets** | Electron (`^43.8.3`, `electron-builder`, `electron-updater`) in [`electron/`](../electron), PWA Service Worker precache via [`scripts/pwa-precache.mjs`](../scripts/pwa-precache.mjs) |
| **Linting & Formatting** | Biome (`^2.6.2`) configured by [`biome.json`](../biome.json) (120-char width, double quotes, semicolons, no trailing commas) |
| **Testing & Benchmarks** | Vitest (`^5.0.5` + `jsdom` + `@vitest/browser-playwright`), Playwright (`^1.64.1`), Node built-in script tests |
| **Localization & Hooks** | Custom `t(...)` extractor ([`scripts/extract-strings.mjs`](../scripts/extract-strings.mjs)), locale linter ([`scripts/lint-locales.mjs`](../scripts/lint-locales.mjs)), `simple-git-hooks` pre-commit automation |

---

## 4. System Architecture

GGMG follows the **FMG 2.0 modularization model** (documented further in [`docs/architecture/architecture.md`](./architecture/architecture.md) and [`CONTEXT.md`](../CONTEXT.md)), separating serializable world state from pure generators/simulations, user-facing controllers, and stateless renderers.

### 4.1 Layered Dependency Architecture

```mermaid
flowchart TD
  App["App Shell & Composition Root (src/app/)"] --> Controllers["Controllers & Editors (src/controllers/)"]
  App --> Services["Services & Persistence (src/services/)"]
  Controllers --> Model["Domain Engines (src/model/)"]
  Controllers --> Renderers["SVG & 3D Renderers (src/renderers/)"]
  Controllers --> UI["Shared UI Toolkit & Dialogs (src/ui/)"]
  Renderers --> State["World State Globals (pack, grid, options, styles)"]
  Services --> State
  Model --> Leaf["Leaf Evaluators (autonomy, law-modifiers, political-modifiers)"]
  Model --> State
  Leaf --> Data["Declarative Catalogs (src/data/)"]
  Data --> Types["Shared Type Contracts (src/types/)"]
  Leaf --> Types
  Model --> Types
  Utils["Pure Utilities (src/utils/)"] --> Types
```

### 4.2 Architectural Constraints & Layering Rules
1. **Strict Separation of Concerns:** Modules in `src/model/` MUST NEVER directly query or mutate DOM/SVG nodes.
2. **One-Way Dependency Flow:** `src/types/` and `src/utils/` sit at the foundation; `src/data/` depends only on types/i18n; leaf evaluators remain free of runtime cycles with major engines (`politics.ts`, `diplomacy.ts`, `taxes.ts`, `simulation.ts`).
3. **Explicit Cache Invalidation:** Structural mutations call `Pack.markChanged()`, `Goods.sync()`, `Markets.sync()`, `Politics.clearCache()`, or `invalidateWorldCellPoliticsIndex()` as appropriate.
4. **Module Import Rules:** Prefer `@/*` path aliases (`src/*`) across domain boundaries and relative imports for sibling modules; no barrel exports under `src/utils/`.
5. **Serializable World State:** Every persistent world attribute lives under `pack`, `grid`, `options`, or `styles` so `.map` save/load round-trips remain lossless.
6. **Migration Isolation:** Upgrading legacy `.map` structures happens in [`src/services/io/auto-update.ts`](../src/services/io/auto-update.ts) or dedicated explicit `backfillState`/`backfillDefaults` routines at lifecycle boundaries rather than scattering legacy fallbacks across hot rendering loops.

### 4.3 Repository Structure Map

| Directory | Responsibility |
| --- | --- |
| [`src/types/`](../src/types) | Pure TypeScript domain types (`economy.ts`, `politics.ts`, `laws.ts`, `autonomy.ts`, `diplomacy.ts`, `military.ts`, etc.) |
| [`src/data/`](../src/data) | Static declarative catalogs (goods, doctrines, constitution pillars, statutory laws, provincial statuses/charters, treaty/bloc catalogs) |
| [`src/model/`](../src/model) | Procedural world generators (`graph/`, `physical/`, `society/`, `political/`, `economy/`) and simulation engines |
| [`src/controllers/`](../src/controllers) | UI dialogs, global ledgers, `StateOverview`, inspectors, and editors wired to user events |
| [`src/renderers/`](../src/renderers) | Stateless SVG map layers and thematic overlay lenses (`EconomicLenses`, `PoliticalLenses`, `DiplomaticLenses`, `3d-renderer`) |
| [`src/ui/`](../src/ui) | Dialog framework, tooltips, confirmation modals, simulation progress bars |
| [`src/services/`](../src/services) | Map `.map` I/O, JSON/GeoJSON/CSV/PDF exporters, `auto-update.ts`, versioning |
| [`src/app/`](../src/app) | Application boot, `generate()` lifecycle ([`lifecycle.ts`](../src/app/lifecycle.ts)), hotkeys, and `window.FMG` console API ([`fmg.ts`](../src/app/fmg.ts)) |
| [`src/locales/`](../src/locales) | Generated English string table (`en.json`) and community translation bundles |
| [`scripts/`](../scripts) | Build, asset stamping, version sync, string extraction, benchmark, and economy-tuning CLI tools |
| [`tests/e2e/`](../tests/e2e) | Playwright end-to-end browser verification suites |

---

## 5. World Data Model & Serialization

GGMG stores active world state in two primary ambient globals alongside configuration objects (see [`docs/architecture/data-model.md`](./architecture/data-model.md)):

- **`grid` (`GridGraph`):** Raw Voronoi lattice, temperature, precipitation, and elevation grids used during terrain generation.
- **`pack` (`PackGraph`):** Repacked computational graph holding:
  - **Cells (`pack.cells`):** Typed parallel arrays (`i`, `h`, `c`, `p`, `f`, `biome`, `pop`, `development`, `state`, `province`, `culture`, `religion`, `burg`, `good`, `market`, `routes`, `haven`).
  - **Settlements & Regions:** `pack.burgs` (urban centers, ports, production maps), `pack.provinces` (including `industrialTier`, `status`, `autonomy`, `charters`), `pack.states`, `pack.cultures`, `pack.religions`.
  - **Economic Ledger Graph:** `pack.markets` (regional price/stock dictionaries), `pack.deals` (bilateral production/demand/order transaction tuples), and `state.economy` (doctrines, tax/tariff policies, treasury reserve, debt, credit history, inflation, shock state/chronicles on `pack.states[0].economy`).
  - **Governance & Politics (`state.politics`):** Constitution pillars (`executive`, `legislature`, `judiciary`, `franchise`, `structure`), estates/factions, parliament seat distribution, ruling coalition, ruler/heir/dynasty, cabinet ministers, succession laws, active crises, reform demands, cultural policy, and `laws` (`StateLawCode` + active legislative bill state on [`laws.ts`](../src/model/political/laws.ts)).
  - **Diplomacy & Warfare (`pack.states[0].worldDiplomacy`, `state.diplomacyMeta`, `state.military`):** Relations matrix (`state.diplomacy`), bilateral treaties, power blocs, active wars, warscore/casualty chronicles, subject tiers (`tributary`, `vassal`, `protectorate`, `march`, `personal_union`), and `Regiment` records (`cell`, `x`/`y`, `bx`/`by`, `u`, `a`, `n`).

> [!IMPORTANT]
> Any new field added to `State`, `Province`, `Burg`, or `pack.states[0]` MUST be JSON-serializable (`number`, `string`, `boolean`, plain objects/arrays) and initialized safely via backfill defaults or `.map` migration logic so existing saves load cleanly.

---

## 6. Procedural Generation & Multi-Cycle Simulation Pipelines

### 6.1 Initial World Generation Pipeline
Initial generation and selective heightmap erase-regeneration are declaratively ordered in [`src/model/generation-pipeline.ts`](../src/model/generation-pipeline.ts) and executed by the generic runner in [`src/model/pipeline.ts`](../src/model/pipeline.ts):
1. Voronoi graph, coastlines, heightmap, climate (temperature & precipitation), rivers, biomes.
2. Cultures, religions, burgs, states, provinces, road/sea routes, and military forces.
3. Economy backfill: deposits (`Goods`), regional markets (`Markets`), initial cell development (`Development`), production (`Production`), taxation (`Taxes`), political constitutions & estates (`Politics`), statutory laws (`Laws`), provincial autonomy (`Autonomy`), and diplomatic relations/blocs (`Diplomacy`).

### 6.2 Discrete-Time Multi-Cycle Simulation Pipeline
Time progression is orchestrated by [`EconomySimulation`](../src/model/economy/simulation.ts) (`step()` and `stepAsync()` across 1-month, 1-year, or 5-year increments). Each cycle runs five strictly ordered phases:

```mermaid
flowchart LR
  P1["1. Economy Phase: Production, Market Trade & Taxes"] --> P2["2. Fiscal Phase: Borrowing, Debt, Inflation & History"]
  P2 --> P3["3. Demographics Phase: Shocks, Growth, Migration, Development & State Investments"]
  P3 --> P4["4. Politics Phase: Autonomy Drift, Laws, Estates, Crises & Secessions"]
  P4 --> P5["5. Diplomacy Phase: Treaties, Blocs, Wars & Military Recruitment"]
  P5 --> P6["UI & Layer Sync: Render Active Layers, Lenses & Ledgers"]
```

#### Phase Responsibilities & Module Ownership

| Phase | Core Modules | Key Operations & Outputs |
| --- | --- | --- |
| **1. Economy** | `Production`, `Taxes`, `TradeRoutes`, `Accounts` | Resets transient deals, simulates rural extraction and urban manufacturing/craft goods, resolves trade routes and domestic/foreign market clearing, collects poll/sales/land/export/transit taxes. |
| **2. Fiscal** | `EconomySimulation`, `EconomicShocks`, `Stability` | Evaluates sovereign borrowing rates (`computeBorrowingRate`), interest transfers to domestic liquidity or foreign banking hubs, automatic/manual coin minting, debt restructuring/austerity, repudiation on war, inflation decay, and rolling 24-cycle snapshots. |
| **3. Demographics & Shocks** | `EconomicShocks`, `EconomySimulation`, `state-investment.ts`, `Goods`, `Output` | Applies active shock impacts, computes population growth, cross-border/war migration flows, and infrastructure-driven cell development (unlocking threshold deposits). Calls `advanceStateInvestments()` so solvent states autonomously prospect deposits and upgrade `prov.industrialTier`, then ticks/rolls world shocks. |
| **4. Politics & Autonomy** | `Politics`, `Laws`, `Autonomy`, `Unrest` | Advances statutory legislative bills, steps provincial autonomy toward dynamic status targets (`crown_core` .. `autonomous_territory` + charters), adjusts ruler tenure/cabinet/coalitions/crises, and resolves provincial unrest or breakaway secessions. |
| **5. Diplomacy & Military** | `Diplomacy`, `Warfare`, `military-recruitment.ts`, `Military` | Ticks treaty expirations, power bloc cohesion, reparations/tributes, AI war declarations and front clashes/occupations (`advanceRegimentsAndClashes`, `advanceFrontOccupation`), then runs `advanceMilitaryRecruitment()` to reinforce depleted armies or raise new regiments/fleets based on population caps and war armaments. |

### 6.3 Cross-System Coupling Summary

- **Laws → Politics, Economy & Diplomacy:** Statutory laws ([`laws.ts`](../src/model/political/laws.ts), [`law-modifiers.ts`](../src/model/political/law-modifiers.ts)) modify parliamentary coalitions, estate clout/approval, constitutional friction, tax channel ceilings, social strata Gini/affordability, industry expansion discounts, migration pull/push, shock mitigation, power bloc ideological cohesion, subject law alignment, and peace regime-change terms.
- **Autonomy & Charters → Admin, Taxes, Output & Defense:** Provincial tiers and charters ([`autonomy.ts`](../src/model/political/autonomy.ts)) adjust admin sprawl burden, central tax retention, rural/craft output, development growth, expansion cost (`getProvinceExpandCost`), separatism/unrest, and front occupation resistance.
- **Armaments & Population → Military Strength:** Military readiness depends both on population ceilings and on consumed/market-stocked war goods (`Arms`, `Artillery`, `Boats`, `Horses`, etc.) with fallback to peasant `levies` when war stocks run dry.

---

## 7. UI, Map Lenses, Reporting & Localization

### 7.1 Dialogs, Overviews & Global Ledgers
- **State Dossier (`StateOverview`):** [`src/controllers/political/state-overview.ts`](../src/controllers/political/state-overview.ts) exposes tabbed per-state management (`Main`, `Demographics`, `Economic`, `Politics`, `Laws`, `Regions` with `General`/`Autonomy & Charters`/`Economics`/`Goods`/`Trade`/`Burgs`, `Geographical`, `Diplomacy`, `Military`), dockable right-side inspector mode, live simulation step triggers, and printable CSV/PDF reports via [`state-overview-export.ts`](../src/controllers/political/state-overview-export.ts).
- **World Ledgers:** Global comparative tables and history sparklines in `EconomicLedger`, `PoliticalLedger`, `DiplomacyLedger`, and `EconomySimulationOverview`.
- **Dialog Memory Hygiene:** Per project convention, closing any dialog releases cached entity references and computed tables while persisting only lightweight user preferences (filters, sort state, dock mode).

### 7.2 Thematic Map Lenses & Layers
Map overlays in `src/renderers/` visualize simulation telemetry directly on Voronoi polygons:
- **Economy Lenses:** GDP per capita, Trade Spheres, Chokepoints, Price Stress.
- **Politics Lenses:** Regime Family, Legitimacy, Admin Burden, Provincial Unrest.
- **Diplomacy Lenses:** Diplomatic Relations, Great Power Blocs, Active Wars & Occupied Territories.

### 7.3 Localization (`i18n`) Pipeline
All user-facing UI strings and domain labels MUST be wrapped in literal `t("...")` or `t("{{var}} ...", { var })` calls (never dynamic expressions inside `t()`). Run:
```sh
node scripts/extract-strings.mjs
node scripts/extract-strings.mjs --check
```
before finalizing changes so [`src/locales/en.json`](../src/locales/en.json) stays synchronized.

---

## 8. Testing Strategy, Invariants & Performance Engineering

### 8.1 Testing Pyramid

| Tier | Runner & Location | Purpose |
| --- | --- | --- |
| **Domain Unit Tests** | Vitest (`src/model/**/*.test.ts`) | Verify pure math, state transitions, edge guards, deterministic RNG trajectories, law/autonomy/investment/recruitment rules. |
| **Controller DOM Tests** | Vitest + `jsdom` (`src/controllers/**/*.test.ts`) | Verify interactive UI rendering, filter/sort/subtab actions, dialog dock/minimize lifecycle, and CSV/PDF export payloads. |
| **Performance & Cache Tests** | Vitest ([`simulation-perf.test.ts`](../src/model/economy/simulation-perf.test.ts)) | Verify `TradeRoutes` graph reuse, `WorldCellPoliticsIndex` invalidation, `step()` vs `stepAsync()` parity, and 5-year multi-state runtime budget. |
| **Real-Map Scenario Suites** | `npm run test:scenarios` (`*.scenarios.test.ts`) | End-to-end invariant checks on generated world seeds. |
| **Live Browser Verification** | `npm run dev` + `window.FMG` / Browser Pane | Manual interactive smoke check of map generation, dialogs, and canvas layers. |
| **CI E2E** | Playwright (`tests/e2e/`, CI only) | Automated browser workflows executed on pull requests (avoid triggering unrequested locally due to resource load). |

### 8.2 Simulation Invariants Checklist
Every simulation modification must preserve these invariants:
- **Numerical Integrity:** Zero `NaN` or `Infinity` values across prices, reserves, debt, inflation, unrest, troop points, or cell populations.
- **Bounded Ranges:** `industrialTier` ∈ `[0, 3]`, `autonomy` within `[floor, cap]` for its `ProvinceStatusId`, provincial `charters.length <= 2`, `inflation` ∈ `[0, 1]`, capital province locked at `crown_core` (`0%`).
- **Deterministic Parity:** Given identical initial state and fixed `rng`, `EconomySimulation.step(k)` and `stepAsync(k)` yield identical numerical outputs.
- **Deadlock Recovery:** Sovereign debt traps trigger restructuring above ceiling thresholds, and depleted wartime states with exhausted armaments fall back cleanly to population levies without halting simulation progress.

### 8.3 Performance Guardrails
- Pre-index cells in a single `O(cells)` pass per tick (e.g., `advanceStateInvestments`, `WorldCellPoliticsIndex`) rather than nested per-state or per-province full-grid scans.
- Cache compiled dynamic evaluators (such as `GoodsModule.distFnCache` for `good.distribution` expressions).
- Fast-path return early when no state meets preconditions (e.g., all states lack surplus reserves or simulation inputs are mocked without grids).

---

## 9. Build, Release & Maintenance Workflow

### 9.1 Developer Commands

| Command | Action |
| --- | --- |
| `npm run dev` | Start Vite hot-reload dev server (`http://localhost:5173/Fantasy-Map-Generator/`) |
| `npm run lint` | Run Biome formatter & linter (`biome check --write`) |
| `npm test` | Run Vitest unit & jsdom suites |
| `npm run test:scenarios` | Run slow real-map scenario test suites |
| `node scripts/extract-strings.mjs --check` | Verify i18n string table is up to date |
| `npm run build` | Type-check (`tsc`), bundle production build (`vite build`), and generate PWA precache (`dist/sw.js`) |
| `npm run electron` | Launch Electron desktop build locally |

### 9.2 Pre-Commit & Release Discipline
- `simple-git-hooks` automatically runs `npm run lint`, version sync (`scripts/sync-version.js --stage`), and asset stamping (`scripts/stamp-assets.js --stage`) on commit.
- User-facing milestones update [`CHANGELOG.md`](../CHANGELOG.md) and [`docs/wiki/Changelog.md`](./wiki/Changelog.md) with feature summaries and release screenshots.
- Future architectural work continues migrating remaining ambient globals (`pack`, `grid`, `options`) toward explicit typed dependency injection as outlined in [`docs/architecture/future-data-model.md`](./architecture/future-data-model.md).
