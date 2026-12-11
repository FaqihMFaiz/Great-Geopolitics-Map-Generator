# Changelog

All notable changes in **Great Geopolitics Map Generator** (fork of [Baazgar's Fantasy Map Generator](https://github.com/barrulus/Fantasy-Map-Generator), which is a fork of [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator)) are documented here.

Saved `.map` files retain internal format compatibility with upstream `v1.157.0` and Baazgar's fork.

## [v0.6.0] — 2026-12-11 (Living Religions, Living Theology & Faith Naming, Secular States, Economy Optimizations & UI Polish)

![Faith Inspector — Modular Sacred Doctrines, Tenets, Theology & Holy Sites](docs/images/v0.6.0-faith-inspector.png)

### Added
- **Living Religions & Sacred Doctrines Engine (`LivingReligions`, `religion-modifiers.ts`, `religions.ts`, `docs/domain/cultures-and-religions.md`):** Turned faiths into active geopolitical actors with 7 modular **Sacred Doctrine** pillars (`pluralism`, `headOfFaith`, `clergyRole`, `economicEthic`, `militancy`, `gender`, `marriage`), **Virtues & Sins** ruler trait resonance (max 3 each), **3 Sacred Tenets** (`Communal Solidarity`, `Divine Coronation`, `Cloistered Monasticism`, etc.), named **Holy Sites** with pilgrimage market demand & margin boosts, `0–100%` **Faith Fervor**, Spiritual Primate & Temporal Head of Faith institutions, **Religious Blessings**, **Excommunications**, **Holy War** Casus Belli & confessional bloc/treaty opinion modifiers, tithe remittances (`titheSpent` → Sacred Seat treasury), **Heresy & Reformation** schisms, and full **Secular State Disestablishment** (`state_religion` neutrality & open Holy Site stewardship).
- **Living Theology, Procedural Creeds & Hybrid Faith Naming (`ensureReligionTheology`, `composeReligionCreed`):** Added 4 theological axes (**Cosmology**, **Soteriology & Path**, **Source of Authority**, **Sacred Domain**), culture-aware **Institutional Lexicon** (`scripture`, `founder`, `primateTitle`, `clergyTitle`, `templeNoun`, `demonym`), live/custom **Sacred Creeds**, and theology-driven **Hybrid Culture + Theology Faith Naming** with live **Faith Inspector** tabs (`Doctrines & Tenets`, `Theology & Naming`, `Holy Sites`, `Spiritual Head & Realms`), CSV exports, and cross-system integration across `ReligionsEditor`, `StateOverview`, `Politics`, `Diplomacy`, `Laws`, `Taxes`, `SocialStrata`, `Output`, `Production`, and State CSV/PDF reports.

### Improved
- **Economy Generation & Regeneration Performance Pass (`Production`, `Trade`, `TradeRoutes`, `Output`, `Infrastructure`):** Reused valid cached route matrices during `Production.regenerate({ reuseRoutes: true })`, precomputed per-state/province batch multipliers and market `Tools`/`Coal` bitflags inside `Output.getRural()` (verified bit-identical to `Output.ofCell()`), added `BurgDay.bestOutlets` caching keyed by good & market-liquidity revisions, hoisted inflation/state lookups inside `Trade.getOutlet()` and demand tables inside `Trade.spendRural()`, and added distance-bounded Dijkstra (`maxCost`) plus lazy flat coordinate arrays in `TradeRoutes`.
- **Compact Tabbed Map Lenses Sidebar (`layers-tab.ts`, `index.css`):** Consolidated the 4 stacked lens groups (`Economic`, `Political`, `Diplomatic`, `Governance`) into one compact tabbed **Map Lenses** panel (`Econ | Pol | Dip | Gov` with active-lens indicators) and added viewport-bounded scrolling in `#options > .tabcontent` so **View mode** and footer actions stay accessible on shorter displays.

### Fixed
- **Negative Craft GDP & Zero Artisan Income Under Market Glut (`production-generator.ts`, `trade.ts`):** Exposed `Trade.getSellableRoom()` and filtered saturated markets in `Trade.getOutlet()` so burgs cap manufacturing plans to actual sellable room instead of over-buying raw inputs; credited `Trade.keep` self-consumed craft (`keptValue`) and remaining inventory toward `burg.product`; and added a regression test in `economy-overhaul.test.ts`.
- **Faith Inspector UI Layout & Escaping (`religion-inspector.ts`, `religion-modifiers.ts`):** Fixed `<select>` dropdown height clipping, replaced `"fit-content"` dialog sizing with responsive `min(760px, calc(100vw - 24px))` + 2-column Theology grids so text wraps cleanly inside the modal, and fixed double-escaped `&amp;` entities inside procedural **Sacred Creeds**.

## [v0.5.3] — 2026-12-10 (Governance Lenses, Global Governance Ledger, Macro-Regions, Deep Politics, War/Coalition & Economy–Fiscal–Market Overhaul)

![Global Laws & Governance Ledger — Statutory Codes, Autonomy & Macro-Regions](docs/images/v0.5.3-global-governance-ledger.jpg)

### Added
- **4 Governance Map Lenses & Global Laws & Governance Ledger (`GovernanceLenses`, `GovernanceLedger`):** Added 4 toggleable overlays (**Legal Alignment**, **Provincial Autonomy**, **Macro-Regions & Governorships**, **Admin Reach & Overextension**) integrated into the Floating Map HUD, `Layers` panel, legend, cell tooltips, and `.map` save stripping, alongside the 4-tab **Global Laws & Governance Ledger** (**Legal Codes & Bills**, **Autonomy & Charters**, **Macro-Regions & Governors**, **Admin Reach & Integration**) with inline AI toggles, filters, CSV exports, and Landscape PDF reports.
- **Macro-Regions, Governors, Devolution & Subject Integration (`Regions`, `devolution.ts`):** Added configurable **Macro-Regions / Viceroyalties** grouping state provinces under named Governors (with traits, loyalty, cabinet promotion, and 5 regional directives), **Devolve into Subject** actions inside `StateOverview → Regions → Macro-Regions`, and multi-cycle **Subject Integration** progress inside `Diplomacy`.
- **Deep Politics & Government Overhaul (`regime-mechanics.ts`, `institutions.ts`, `leadership.ts`, `Politics`):** Added distinct mechanics for all 5 regime families (**Monarchies** with Crown Authority, Royal Marriages, Abdicate/Designate Heir & Regency Councils; **Republics & Constitutional Monarchies** splitting Head of State & Prime Minister/Chancellor with seat swings, Votes of No Confidence & Emergency Dictatorship; **Theocracies** with Orthodoxy/Fervor, Conclaves, Decrees/Inquisitions & sectarian influence; **Military Juntas** with Officer Corps Cohesion & Martial Decrees; **Tribal/Nomadic Realms** with Clan Loyalty, Kurultai challenges & Sedentarization); upgraded Cabinet Ministers with traits, loyalty, scandals, and character actions (`Dismiss`/`Purge`, `Disinherit Heir`, `Arrange Marriage`, `Promote Governor`); added multi-year **Ruler & PM Chronicle History**; expanded **Estate Privileges** to 24 total (4 per estate, capped at 2 per estate / 6 total); and added 5 treasury-funded **State Institutions** (`Central Chancery`, `Independent Courts`, `Intelligence & Secret Police`, `Provincial Bureaucracy`, `Public Assembly`).

### Improved
- **Deep Economy–Fiscal–Market Overhaul & Food Balance (`trade.ts`, `production-generator.ts`, `taxes.ts`, `state-orders.ts`, `simulation.ts`, `social-strata.ts`, `policy-preview.ts`):** Unified simulation timing with explicit `DAYS_PER_MONTH = 30` and `ANNUAL_GDP_DAYS = 360`; added cash-backed market `liquidity`, `2.2×` glut absorption caps (`GLUT_DEPTH_CAP`), calmer `PRICE_CURVE = 1.4` (`0.15×–3.5×` bounds), split perishable (`0.35`) vs. durable (`0.70`) stock carryover, and multi-commodity wholesale arbitrage (`redistributeCommoditySurpluses`); added persistent `burg.workingCapital` (poll-tax buffer + up to `+45%` craft boost) and smooth square-root workforce scaling past `MAX_WORKERS = 600`; added wage-driven internal rural↔urban migration (`applyInternalUrbanization`, `lastUrbanizationNet`); reconciled `StateOrders.getCollected()` and `Taxes.collect()` with `institutionSpent`, wartime-scaled `armyPayroll`, single-counted `seigniorage`, normalized peacetime budgets (`States.defineExpenses`), proactive AI fiscal autopilot (`adjustAiFiscalPolicy` respecting `state.lock`), ambient food rebalancing, and updated `StateBudgetEditor`, `StateOverview`, `EconomicLedger`, `SimulationOverview`, and `docs/domain/economy.md`.
- **War & Coalition Overhaul (`diplomacy.ts`, `states-generator.ts`):** Prevented runaway world-spanning wars and bloated coalitions by capping initial generated war allies (`MAX_INITIAL_WAR_ALLIES = 2`), switching war synchronization to bipartite connected components, scaling `Target Infamy` by geographic distance (`0` while `"Unknown"`), bounding coalitions by region, threat, member count (`MAX_COALITION_MEMBERS = 8`), and strength ratio (`COALITION_STRENGTH_CAP_MULT = 2.0`), adding `previewWarSides()`, excluding `trade_confederation` blocs from offensive war calls, and enforcing rational AI war-declaration strength checks.

### Fixed
- **Trade Route Cache Invalidation (`trade-routes.ts`):** Split the `TradeTraffic` cache fingerprint from end-of-run infrastructure spend (`getRouteFingerprint(false)`) to eliminate redundant shortest-path graph rebuilds during `Taxes.collect()`.

## [v0.5.1] — 2026-12-08 (Provincial Autonomy & Special Charters, Autonomous State Investments & Armament-Driven Military Recruitment)

![State Information Regions Tab — Provincial Status, Autonomy & Special Charters](docs/images/v0.5.1-autonomy-and-charters.jpg)

### Added
- **Multi-Tier Provincial Autonomy & Special Charters (`Autonomy`, `StateOverview`):** Replaced binary provincial autonomy with 5 status tiers (**Crown Core** capital lock `0%`, **Integrated Province** `8–40%`, **Free City / Urban Charter** `30–75%`, **Frontier March** `15–55%`, and **Autonomous Territory** `45–95%`) and 5 toggleable provincial charters (**Free Port**, **Tax Writ / Immunity**, **Local Diet**, **Martial Law**, and **Dev Grant**, up to `MAX_PROVINCE_CHARTERS = 2` per province), continuous autonomy targets with multi-cycle drift (`Autonomy.advanceCycle()`), `-20%` / `+20%` step adjustment controls (`Autonomy.adjustAutonomy()`) with separatism/turmoil trade-offs, full legacy `autonomousProvinces` backfill migration, a dedicated **Regions → Autonomy & Charters** subtab, a `Status & Autonomy` column on **Regions → General**, live status/autonomy pills inside the **Politics → Unrest** table, and **CSV** & Landscape **PDF Report** exports.
- **Autonomous Regional Prospecting & Goods Expansion in Simulation (`state-investment.ts`, `Goods`):** Added `advanceStateInvestments()` in `EconomySimulation.runDemographicsAndShocksPhase()` so solvent states above a liquidity reserve buffer autonomously spend `50` treasury reserves to prospect uncharted cells (`Goods.prospectProvince()`) or invest in provincial `industrialTier` upgrades (`getProvinceExpandCost()` with education & `Dev Grant` discounts, capped at Level 3), logging survey discoveries in the shock chronicle and optimizing `GoodsModule` with cached distribution evaluators and injectable deterministic `rng`.
- **Population & Armament-Driven Military Recruitment (`military-recruitment.ts`, `EconomySimulation`):** Added `advanceMilitaryRecruitment()` inside `EconomySimulation.runDiplomacyPhase()` so depleted or rebuilding states recruit regulars, artillery, and naval fleets toward population-scaled manpower ceilings (`popCap`, `military_service` law, `alert`, and wartime posture) based on consumed + domestic market-stocked war armaments (`EQUIPMENT`), falling back to peasant `levies` when war armaments are exhausted and enforcing fiscal-crisis/peacetime upkeep guardrails.
- **Software Development Document & Simulation Methodology (`docs/software-development-document.md`, `CONTRIBUTING.md`):** Documented the full FMG 2.0 layered architecture, discrete-time 5-phase simulation pipeline, deterministic RNG & invariant/soak testing methodology, and `docs/domain/laws-and-autonomy.md` `v0.5.1` specification.

### Improved
- **Cross-System Autonomy & Simulation Integration (`Politics`, `Unrest`, `Output`, `Production`, `Warfare`, UI Layers):** Weighted per-province Admin Capacity sprawl by provincial autonomy tiers (`sprawlWeight`), scaled central tax efficiency via `Autonomy.getStateSummary().taxRetentionMult`, fed provincial `ruralOutputMult`, `craftOutputMult`, `devRateMult`, and `defenseMod` (`Frontier March` + `Martial Law` occupation resistance) across economy and warfare engines, unified `Regions → Goods` UI costs with `state-investment.ts`, and wired live `"goods"` / `"military"` layer redraws and recruitment/investment toast counters across `SimulationOverview`, `EconomicLedger`, `DiplomacyLedger`, and `StateOverview`.

## [v0.5.0] — 2026-12-08 (Statutory Law Code, Legislative Bills & Deep Politics/Economy/Diplomacy Integration)

![State Information Laws Tab — 12-Category Statutory Code & Legislative Bills](docs/images/v0.5.0-statutory-laws-tab.jpg)

### Added
- **12-Category Statutory Law Code & Multi-Cycle Legislative Bills (`Laws`, `StateOverview`):** Added three statutory pillars (**Governance & Rights**, **Economy & Labor**, **Society & Order**) across 12 categories (`legal_system`, `bureaucracy`, `press_speech`, `citizenship`, `labor_land`, `taxation`, `welfare`, `migration`, `church_state`, `education`, `policing`, `military_service`) with bidirectional `citizenship` ↔ `culturalPolicy` synchronization, Estate-clout and parliamentary bill voting, `Compromise`, `Push Through`, and `Abandon` actions, 3-stall collapse, `Reform / Bill Mode` vs. `Instant Sandbox`, `Allow AI Law Reforms` toggle, a dedicated 9th **Laws** tab in `StateOverview`, and `Laws` **CSV** & **PDF** exports.
- **v0.5 Domain Blueprint (`docs/domain/laws-and-autonomy.md`):** Documented the full 4-phase **Laws, Regions & Autonomy** roadmap covering `v0.5.0` (Statutory Laws) through `v0.5.1`–`v0.5.3` (Provincial Autonomy Charters, Macro-Regions & Governors, Devolution, and Governance Map Lenses).
- **Deep Politics Integration:** Weighted elected bills (`parliamentary` / `oligarchic_senate`) 70/30 by ruling coalition vs. opposition seat share with snap-election risk (`nextElectionMonths <= 3`) when bypassing coalition majorities; wired Cabinet role competence bonuses (`chancellor`, `treasurer`, `marshal`, `envoy`), 10 Ruler trait synergies & soft blocks (`pious`, `just`, `ambitious`, `reformer`, etc.), Constitutional guardrails (`getLawConstitutionalFriction()`), Estate **Reform Demands** (`lawDemands`) with `policing`-scaled suppression and unrest drivers, Constitutional Crisis triggers on repeated forced passage or stalled radical bills, and **Statutory Laws** Legitimacy, Admin Cap, Corruption, and Estate clout attribution inside the **Politics** tab & exports.
- **Deep Economy Integration:** Wired `taxation` channel scaling (`feudal_dues`, `land_poll_code`, `customs_excise`, `progressive_income` wealth levy) and `poor_law_boards` / `temple_granaries` treasury transfers (`welfareSpent`) inside `Taxes.collect()`; tied `labor_land` (`serfdom`, `freeholders`, `wage_factory_act`), `progressive_income`, and `welfare` floors directly to Social Strata distribution, Gini inequality, and `stapleAffordability`; mitigated `harvestBlight` and `plagueStrike` economic shocks via `welfare` + `policing`; added cross-border migration & war-refugee brain-drain (`lastMigrationNet`) in `EconomySimulation`; applied `education` + `wage_factory_act` cost discounts to provincial `Expand` industrial upgrades; added Doctrine ↔ Law synergy/friction indicators; and unlocked commercial-law trade carriage bonuses across free-trade pacts & `trade_confederation` blocs.
- **Deep Diplomacy Integration:** Factored ideological distance (`getLawIdeologicalOpinion()`) into Power Bloc cohesion (`getPowerBlocIdeologyShift()`) and treaty acceptance alignment bonuses; added Overlord `citizenship` & statutory clash drivers to subject Liberty Desire alongside a **Press Law** subject action (`pressLawAlignment()`) and passive loyal-subject statute drift; added `-40%` Abolitionist/Ideological infamy scaling on `regime_change` wars and signature-law imposition (`forcedRegimeChange`) in peace treaties; and increased `core_exclusivity` tension & kin Great Power backing during `separatist_crisis` congresses.

## [v0.4.3] — 2026-12-07 (Diplomatic Map Lenses, Global Diplomacy Ledger, Unified Relations, Progress UI & Simulation Optimization)

![Diplomatic Map Lens — Active Wars, Occupied Provinces & Front Arcs](docs/images/v0.4.3-diplomatic-wars-lens.jpg)

### Added
- **4 Toggleable Diplomatic Map Lenses (`DiplomaticLenses`):** Added **Power Blocs & Spheres** (bloc membership choropleth, overlord/subject status, cohesion), **Great Powers, Infamy & Coalitions** (`0–100` infamy/coalition heatmap), **Active Wars & Fronts** (attacker/defender/occupied province fills + curved war-front arcs), and **Bilateral Opinion** (interactive focus-state selector) across the Floating Map HUD, `Layers` tab, interactive legend, hover tooltips, mutual choropleth exclusion, and `#diplomaticLensFill`/`#diplomaticLensFlows` stripping on `.map` saves.
- **Global Diplomacy Ledger & Recorded Conflict History (`DiplomacyLedger`, `Diplomacy`):** Added a 6-tab world diplomacy command center (**Great Powers**, **Power Blocs & Treaties**, **Subjects & Liberty**, **Wars & Conquests**, **Crises & Congresses**, **Chronicle & Trends**) with full **CSV** & Landscape **PDF Report** exports across all tabs/ledgers, persistent `warHistory` and `crisisHistory` records in both Global Diplomacy Ledger and State Overview, and **units + crewed personnel** war casualties (including naval clashes and per-unit casualty breakdowns in tooltips and exports).
- **Stage-by-Stage Map Generation & Simulation Progress UIs:** Replaced the static spinner on `#loading` with a live stage label, progress bar, and step checklist across all map sizes (`updateLoadingProgress()`, `Pipeline.run(..., onStep)`), and added `#simProgressOverlay` (`runSimulationWithProgress()`) streaming live simulation cycles and phases (`EconomySimulation.stepAsync()`) across Global Economic Ledger, Simulation Overview, Global Political Ledger, and Global Diplomacy Ledger.

### Improved
- **Unified Diplomacy Relations (`Diplomacy`, `DiplomacyEditor`, `StateOverview`):** Fixed `"Suzerain"` / `"Vassal"` matrix directionality for multi-subject overlordship, added smart generated-form/dynasty `SubjectTier` & `"Ally"` → alliance treaty backfilling inside slot caps, auto-joined loyal subjects to overlord `Hegemonic Sphere` blocs with rebellious-subject cohesion drag, enforced relation-tier & subject gating across treaties/blocs/wars (`Unknown`, `Rival`, `Suspicion`, `Friendly`, `Ally`), and added **Establish Contact**, automatic neighbor/trade contact discovery, opinion-driven stance drift (`advanceCycle()`), and `DiplomacyEditor` → `worldDiplomacy` sync.
- **Military, Warfare & Diplomacy Simulation Performance:** Added `WarTickContext` state/capital/province memoization in `warfare.ts`, precomputed unit filter sets, `orderIndex`, and `hasEnemy` feature-bucketed front deployment in `military-generator.ts`, and `Diplomacy.withBatchCache()` memoization across `advanceCycle()`, `evaluateCoalitions()`, `buildDiplomacyLedgerData()`, and `computeOpinionLens()`.

### Fixed
- **State Overview Diplomacy Scrolling & Ledger Rendering:** Fixed the Diplomacy tab bottom-section scroll viewport clipping inside `StateOverview` and fixed Global Diplomacy Ledger layout/container rendering.

## [v0.4.2] — 2026-12-03 (Hybrid Warfare, Peace Treaties, Great Power Crises & Simulation Performance Overhaul)

![State Information Diplomacy Tab — Active Wars & Peace Negotiation](docs/images/v0.4.2-active-wars-and-peace-negotiation.jpg)

### Added
- **Hybrid Warfare Engine & Peace Treaties (`Warfare`, `Diplomacy`):** Added 8 structured **Casus Belli** types (`Territorial Conquest`, `Core Reclamation`, `Trade Conflict`, `Succession War`, `Independence War`, `Coalition War`, `Regime Change`, `Humiliation`), active war tracking (`warscore`, occupied provinces, battle counts, and casualties), regiment marches & clashes pushing War Exhaustion into provincial unrest (`unrest.ts`), opt-in `Allow AI Wars` and `Allow Border Changes` rules, atomic province ceding (`transferProvinceOwnership`), and `Sign Peace` negotiation terms (`Victor's Terms`, `White Peace`, `War Reparations`, `Cede Occupied Provinces`, `Enforce Subjugation`).
- **Great Power Crises & Congresses:** Added international flashpoint crises (`Separatist Crisis`, `Succession Crisis`, `Border Flashpoint`, `Coalition Ultimatum`) with `0–100%` tension meters, Great Power backing/abstention (`Back Demand`, `Back Defender`), and `Compromise`, `Back Down`, or `Escalate War` resolution.
- **Diplomacy UI, Simulation Toggles & Reports:** Added **Active Wars & Peace Negotiation** and **Great Power Crises & Congresses** sections to [state-diplomacy-tab.ts](src/controllers/political/state-diplomacy-tab.ts), wired `Allow AI Wars` / `Allow Border Changes` checkboxes into the Diplomatic Action Desk, **Global Political Ledger**, and **Simulation Overview**, and extended Diplomacy **PDF** exports with Active Wars and Diplomatic Crises tables.

### Improved
- **Multi-Cycle Simulation Performance Overhaul:** Eliminated redundant mid-step cache invalidations in `EconomySimulation`, added route fingerprint caching & shared Dijkstra shortest-path trees across `TradeRoutes` / `TradeTraffic`, introduced single-pass world cell indexing (`WorldCellPoliticsIndex`) for `Politics` / `Unrest` and single-pass `Accounts.getTrade()`, and optimized hot loops in `Production`, `Output`, `Prosperity`, `SocialStrata`, and `EconomicShocks`.

## [v0.4.1] — 2026-12-03 (5-Tier Subjects, Liberty Desire, Royal Marriages, Power Blocs & Anti-Hegemonic Coalitions)

![State Information Diplomacy Tab — Power Blocs, Subjects & Liberty Desire](docs/images/v0.4.1-power-blocs-and-subjects.jpg)

### Added
- **5-Tier Subject System & Liberty Desire (`Diplomacy`):** Added **Tributary** (`8%`), **Vassal** (`12%` + war calls), **Protectorate** (`5%` + automatic Preferential Trade), **March** (tribute-exempt frontier bonus), and **Personal Union** (synced ruling house) tiers compatible with `"Vassal"` / `"Suzerain"` relations, itemized `0–100%` **Liberty Desire** breakdowns (`Rebellious >= 65%`), foreign **Support Independence** guarantees, cycle tribute remittances inside `EconomySimulation`, and release / independence war actions.
- **Royal Marriages & Succession Claims:** Added **Royal Marriage** treaties (`+18` opinion, `+10` trust) and **Claim Throne** maneuvers enabling monarchies with royal marriages, shared dynasties, or target succession crises to enforce Personal Unions.
- **Multilateral Power Blocs & Anti-Hegemonic Coalitions:** Added named **Power Blocs** (`Defensive League`, `Military Entente`, `Hegemonic Sphere`, `Trade Confederation`, and `Anti-Hegemonic Coalition`) with automatic Great Power bloc seeding, founding/joining/leaving/dissolving UI, dynamic coalition mobilization against `Infamy >= 45` realms (disbanding below `25`), and full locked-state preservation via `Diplomacy.remapAfterStateRegenerate()`.

### Improved
- **Horizontal Diplomacy KPI Strip & Reports:** Switched Diplomacy KPI cards to `.so-cards` / `.so-card-value` / `.so-card-note` for horizontal layout parity, added inline **Power Blocs** and **Subjects & Dynastic Claims** panels to [state-diplomacy-tab.ts](src/controllers/political/state-diplomacy-tab.ts), and extended Diplomacy **CSV** (`Subject Tier`, `Bloc`) and **PDF** (`Great Power & Bloc`, `Subjects & Vassals` table) exports.

## [v0.4] — 2026-12-03 (Diplomacy & International Relations + Market Scaling & Goods Production Overhaul)

![State Information Diplomacy Tab — Great Power Rank & Diplomatic Action Desk](docs/images/v0.4-diplomacy-and-action-desk.png)

### Added
- **Core Diplomacy & International Relations Engine (`Diplomacy`):** Added deterministic **Great Power Rankings** (`0–100` composite power score across GDP, army, population, stability/legitimacy proxy, and diplomatic projection), itemized **Bilateral Opinion & Trust** breakdowns (`-100..+100` incorporating diplomatic stance, treaties, customs unions/trade pacts, shared dynasties, cultural kinship, dominant faith, regime affinity, border friction, infamy, and common rivals), and 7 structured treaties (`Defensive Pact`, `Offensive Alliance`, `Non-Aggression Pact`, `Military Access`, `Guarantee Independence`, `War Reparations`, and `Formal Truce`) with **Simulation Mode** acceptance scoring, **Instant Sandbox** decrees, simulation-cycle infamy/war exhaustion decay & reparations transfers, and non-destructive `.map` backfill.
- **Upgraded `StateOverview` Diplomacy Tab & Reports:** Rebuilt **State Information → Diplomacy** ([state-diplomacy-tab.ts](src/controllers/political/state-diplomacy-tab.ts)) with KPI cards (**Great Power Rank**, **Diplomatic Slots**, **Infamy & Aggression**, **War Exhaustion**), an interactive **Diplomatic Action Desk**, **Active Treaties** management (`Break` actions), `Opinion` & `Treaties` columns, a **Recent Diplomatic Chronicle**, and expanded **CSV** / **PDF** reports.
- **Regional Market Scale & Resource Abundance Generation Controls:** Added **Market scale** (`0.5–2.5`) and **Resource abundance** (`0.5–3`) sliders in `Options` and inline numeric controls in **Economy Regeneration**, plus `Prospect` and `Expand` (`industrialTier` Lv.1–3, `+15%` extraction & manufacturing per tier) actions under **State Information → Regions → Goods**.

### Improved
- **Large-Map Market Scaling & International Spheres:** Prevented 1,000+ burg maps from collapsing into single-province markets via logarithmic high-burg dampening and a regional spacing floor (`getSpacing()`), replaced per-cell foreign state/island penalties with one-time border & maritime landing costs honoring customs unions and trade pacts, and added hub gravity plus road, river, and sea-route corridor discounts in [markets-generator.ts](src/model/economy/markets-generator.ts).
- **Goods Abundance, Geographic Spread & Industrial Capacity:** Scaled deposit counts with map size and capped consecutive vein clustering in [goods-generator.ts](src/model/economy/goods-generator.ts), added regional market center/capital development inheritance for mountain mines, introduced ambient coastal/river `Fish` and highland/mountain `Stone` output alongside higher `DEPOSIT_MAX_POPULATION` (`20`), `MAX_WORKERS` (`600`), and `MAX_DEPOSIT_VALUE` (`350`), and documented the architecture in [Diplomacy Blueprint](docs/domain/diplomacy.md).

## [v0.3.3] — 2026-12-03 (Political Map Lenses, Global Political Ledger & World Political Trends)

![Global Political Ledger — Regimes, Legitimacy, Dynasties & Crises](docs/images/v0.3.3-global-political-ledger.jpg)

### Added
- **4 Toggleable Political Map Lenses:** Added **Government Regimes** (`regime` family choropleth + ruler/constitution tooltips), **Stability & Unrest Heatmap** (province-level unrest & separatism with flashpoint counts), **Legitimacy & Control** (`By State` / `By Province` granularity showing frontier & autonomous softness), and **Dominant Factions** (`By Estate` / `By Party` modes) across the Floating Map HUD, `Layers` panel, interactive floating legend, cell hover tooltips, mutual choropleth exclusion with Economic Lenses, and clean `#politicalLensFill` stripping on `.map` saves.
- **Global Political Ledger Dialog:** Added a 6-tab world political dashboard (**Regimes & Legitimacy**, **Factions & Parliaments**, **Dynasties & Rulers** with multi-state shared house cards, **Crises & Unrest** with inline `Concede` and zoomable flashpoint `Suppress` controls, **Political Log**, and **Trends** with 4 world SVG sparklines) sharing the unified `+1 Mo / +1 Yr / +5 Yr / Reset / Auto-roll Shocks / Allow Secessions` simulation bar plus per-tab **CSV** and Landscape **PDF Report** exports.
- **World Political Trends History & Test Suite:** Recorded 24-cycle `worldHistory` snapshots on `pack.states[0].politics`, registered `openPoliticalLedger` across Tools tab, HUD, and Omnibar, and added unit tests in [political-lenses-data.test.ts](src/model/political/political-lenses-data.test.ts), [political-ledger.test.ts](src/controllers/political/political-ledger.test.ts), and [map-hud.test.ts](src/ui/map-hud.test.ts).

### Improved
- **Ledger Container Initialization:** Fixed `PoliticalLedger.open()` mounting `#politicalLedger` into `#dialogs` with responsive sizing and clean close lifecycle parity with `Global Economic Ledger`.

## [v0.3.2] — 2026-12-03 (Provincial Unrest, Cultural Policy, Political Crises, Opt-In Secessions & Economy–Politics Integration)

![Cultural Integration Policy & Provincial Unrest](docs/images/v0.3.2-cultural-policy-and-provincial-unrest.jpg)

### Added
- **Cultural Integration Policy & Provincial Unrest / Separatism:** Added 3 state-level policies (`Pluralist Tolerance`, `Kin-Preference` powered by `Cultures.getKinship` clades, and `Cultural Assimilation` with multi-year border cell conversion) plus a sortable per-province `0–100` Unrest & Separatism table inside `StateOverview` (`Politics` tab) with map zoom links, `Core` vs. `Autonomous` province charter toggles, and treasury-funded `Suppress` actions.
- **Multi-Cycle Political Crises & Opt-In Breakaway Secessions:** Added 4 multi-cycle crises (`Bread Riots & Jacquerie`, `Burgher & Guild Uprising`, `Military Coup`, and `Constitutional Revolution`) with `Concede & Stabilize` resolution, plus an opt-in `Allow Secessions` toggle (in Global Economic Ledger & Simulation Overview, default ON) that founds real breakaway states via `States.found()` and redraws active map layers when non-capital separatism hits `100%`.
- **Deep Economy–Politics–States Integration:** Extracted pure [political-modifiers.ts](src/model/political/political-modifiers.ts) to wire political `taxEfficiency` directly into `Taxes.collect()`, `courtCostMultiplier` into `StateOrders.getProvision()`, and `activeCrisis.outputPenalty` into rural & urban production (`Output` / `Production`); seeded breakaway states with majority-culture initial regimes, fiscal policies, and starting treasury reserves; synced manual `States.setForm()` edits to `state.politics`; added political borrowing-rate premiums and `"Political Crisis"` status in the Economic Ledger; added Estate Approval deltas and crisis-risk warnings to `StateBudgetEditor` What-If Policy Preview (with CSV/PDF exports); and applied `25%` shared-dynasty / `10%` same-regime tariff & export-duty discounts plus automatic dynastic preferential trade pacts.

### Improved
- **Upgraded Political Reports & Test Coverage:** Extended `Politics` **CSV** and Portrait **PDF** exports with Cultural Policy, Active Crisis, and the Provincial Unrest table, and added unit & cross-system test suites (`unrest.test.ts` and `integration.test.ts`).

## [v0.3.1] — 2026-12-03 (Rulers, Shared Dynasties, Cabinet Ministers & Succession)

![Head of State, Shared Dynasties, Succession & 4-Slot Cabinet Ministers](docs/images/v0.3.1-rulers-dynasties-and-cabinet.jpg)

### Added
- **Head of State, Ruler Traits & Shared Cross-State Dynasties:** Generated culture-named rulers, royal/civic titles, heirs, and 10 mechanical traits (`Reformer`, `Mercantile`, `Pious`, `Martial Commander`, `Austere Miser`, `Beloved Sovereign`, `Scholar-Administrator`, `Venal & Corrupt`, `Just Arbiter`, `Ambitious Autocrat`) with deterministic cross-state dynasty seeding across kin/allied realms (`Cultures.getKinship`) and clickable **Shared House** links in `StateOverview` (`Main` & `Politics` tabs).
- **4-Slot Cabinet & Estate Appointments:** Added **Chancellor**, **Grand Treasurer**, **Lord Marshal**, and **High Cleric / Envoy** cabinet offices with `1–5` star competence ratings and inline Estate selection — boosting each appointed Estate's Clout (`+4`) and Approval (`+6`) while scaling Administrative Capacity, Tax Efficiency, Corruption tendency, Military morale, and Remoteness friction.
- **Succession Laws, Term Elections, Regencies & Succession Crises:** Added 7 selectable succession/mandate laws (`Primogeniture`, `Elective Crown`, `House Seniority`, `Open / Steppe Succession`, `Term-Limited Elections`, `Sacred Conclave`, `Marshal Appointment`) wired into the unified multi-cycle simulation clock (`Politics.advanceCycle()`), simulating aging, minister retirement at 72, 4-year electoral terms, child regency councils (graduating at age 16), mortality transitions, succession crises, and per-state event logging.

### Improved
- **Political Reports & Backfill Migration:** Extended `Politics` **CSV** and Portrait **PDF** reports with Head of State, traits, dynasty ties, active succession crises, and the 4-slot Cabinet table, and extended `Politics.backfillDefaults()` to upgrade `v0.3.0` and legacy `.map` saves non-destructively.

## [v0.3] — 2026-12-02 (The States, Politics & Government Update)

![State Information Politics Tab — Modular Constitution, Estates & Legitimacy](docs/images/v0.3-politics-constitution-and-estates.jpg)

### Added
- **Modular Constitution Builder & Emergent Regimes:** Added 5 independent constitutional modules (`Executive`, `Legislature`, `Judiciary`, `Franchise`, and `State Structure`) synthesizing ~15+ emergent regimes (*Constitutional Monarchy*, *Royal Autocracy*, *Merchant Republic*, *Federal Parliamentary Republic*, *Theocratic Autocracy*, *Military Stratocracy*, *Tribal Confederacy*, etc.), syncing with upstream `state.form`, and offering both **Reform Mode** (legitimacy transition penalty decaying across simulated cycles) and **Instant Edit** worldbuilder sandbox mode.
- **Two-Layer Internal Politics (6 Economic Estates & Ideological Parties):** Connected 6 Economic Estates (`Nobility & Landowners`, `Merchants & Industrialists`, `Clergy & Temple Hierarchy`, `Officer Corps & Military`, `Artisans & Urban Labor`, and `Peasantry & Rural Commons`) directly to `v0.2` social strata income shares, taxes, tariffs, doctrines, inflation, and staple affordability with toggleable **Privilege Charters**; states with elected legislatures (`Parliamentary Chamber` / `Oligarchic Senate`) dynamically allocate 6 ideological Political Parties into a **100-seat semicircular SVG Parliament Hemicycle** with Ruling Coalition vs. Opposition breakdowns.
- **Legitimacy & Administrative Capacity / Overextension:** Added regime-specific `Legitimacy` (`0–100`) feeding into `Stability` (`StabilityOverview` & `StateOverview`), plus `Administrative Capacity vs. Empire Sprawl` driving overextension corruption and provincial remoteness multipliers.
- **New `Politics` Tab, What-If Reform Preview & Structured PDF/CSV Exports:** Expanded `StateOverview` into an 8-tab dossier featuring live What-If Reform Preview delta badges (`Legitimacy`, `Stability`, `Corruption`, `Tax Yield`, `Avg Approval`, `Admin Ratio`), direct **CSV** & Portrait **PDF** Political & Constitutional Reports, non-destructive `Politics.backfillDefaults()` migration for legacy `.map` loads, and the [Politics Blueprint](docs/domain/politics.md).

### Improved
- **Administrative Scaling & Politics UI Controls:** Calibrated sublinear population scaling in Empire Sprawl for multi-million-population empires, fixed `<select>` height padding so constitutional labels stay unclipped, and ensured Privilege Charter checkboxes remain cleanly visible across all UI themes.

## [v0.2.3] — 2026-12-02 (Economic Map Lenses, Global Economic Ledger, Policy Simulator & Realism Fixes)

![Economic Map Lens — GDP / Wealth per Capita Choropleth](docs/images/v0.2.3-gdp-per-capita-lens.jpg)

![Economic Map Lens — Trade Spheres & Dependency](docs/images/v0.2.3-trade-spheres-lens.jpg)

![Global Economic Ledger & Simulation — Economic Spheres & Banking Hubs](docs/images/v0.2.3-global-economic-ledger.jpg)

### Added
- **Economic Map Lenses (4 Toggleable Overlays):** Added **GDP / Wealth per Capita** (Province/State), composable **Directional Trade-Flow Arrows & Chokepoints** (curved arcs scaled by trade value and colored by top exported good), **Trade Spheres & Dependency** (Great Power trade and sovereign debt dominance), and **Price Stress & Shortages** (`All`, `Food`, `Fuel`, `Military`) overlays to the Floating Map HUD, Layers tab, interactive floating legend, and cell/vector map hover tooltips.
- **Global Economic Ledger & Unified Simulation Dialog:** Added a searchable, sortable **Global Economic Ledger & Simulation** dialog with 6 tabs (**States**, **Economic Spheres** with **Global Banking Hubs**, **Top 20 Burgs**, **Top 20 Markets**, **Shocks**, and **Trends**), integrated `+1 Mo` / `+1 Yr` / `+5 Yr` / `Reset` / `Auto-roll Shocks` controls, and direct **CSV** & Landscape **PDF Report** exports across all 6 tabs.
- **What-If Policy Preview with Stability & Exports:** Added live projected delta badges (`Treasury`, `Prosperity`, `Trade Balance`, `Inflation`, `Stability`) before committing tax, tariff, minting, subsidy, or doctrine edits inside `StateBudgetEditor`, plus **CSV** & Portrait **PDF** policy proposal exports.

### Improved
- **Demographic & Development Drift, Sovereign Debt Restructuring & Debt-Leverage Spheres:** Added multi-year prosperity/shock-driven population and cell development drift (naturally unlocking dormant `Saltpeter`/`Coal`/`Oil` deposits); wired Banking Hub foreign-debt leverage into `TradeDependency` and Economic Spheres; and added sticky foreign creditors, war debt repudiation, and sovereign debt restructuring (`-45%` principal haircut + decaying credit spread penalty) after prolonged defaults.

### Fixed
- **Save Serialization, State Regen, Mid-Run Spending, Inflation Math & Layout:** Stripped transient `#economicLensFill` and `#economicLensFlows` SVG overlays from `.map` saves; preserved State `0` unions, shocks, and simulation clock (with locked-state ID remapping) across `States.regenerate()`; included mid-run Land Tax, Transit Tolls, and Minting Seigniorage in `StateOrders` spending (with a `0.75×` `fiscalCrisis` austerity cap); fixed geometric inflation compounding inside EMA market prices; deflated `Price Stress` scarcity ratios against inflation; and ensured `tradeDependency` caches stay invalidation-safe across diplomacy edits.

## [v0.2.2] — 2026-12-02 (Multi-Cycle Simulation, World Shocks, State PDF Reports & Continents & Arcs Cultures)

![Treasury Reserves, Debt & Monetary Health Sparklines](docs/images/v0.2.2-treasury-reserves-and-sparklines.png)

![Multi-Cycle Economy Simulation & Global Banking Hubs](docs/images/v0.2.2-multi-cycle-simulation-and-banking-hubs.png)

### Added
- **Multi-Cycle Simulation, Treasury Reserves, Sovereign Debt & Banking Hubs:** Added optional time-stepped simulation (`Simulate Month`, `Simulate Year`, `Simulate 5 Years`) alongside instant 1-day recalculation, tracking cumulative `treasuryReserve`, sovereign `debt`, risk-scaled interest rates, domestic Merchant Guild / foreign **Global Banking Hub** credit (banking hubs earn lending interest income), **Fiscal Crisis / Default** austerity (military readiness cut & stability penalty), and rolling 24-cycle historical snapshots rendered as inline SVG sparklines (`GDP`, `Treasury Reserve`, `Trade Balance`, `Inflation`, `Prosperity`) in `StateOverview`.
- **Minting / Debasement & Monetary Inflation:** Added a **Minting / Debasement** control (`0%–50%`) in `StateBudgetEditor`, organic AI emergency minting for unpinned deficit states, and dynamic domestic **Inflation** (from minting, debt pressure, and price shocks) that erodes real wages, prosperity, and export competitiveness.
- **Economic Shocks & Dynamic World Events:** Added 6 world and regional shock types (`Harvest Blight`, `Bumper Harvest`, `Mineral Rush`, `Maritime Piracy` suppressed by patrolling naval regiments, `Trade Fair`, and `Plague / Guild Strike`) with `Auto-roll Shocks` enabled by default, manual trigger controls, world trend charts, and an event log inside the **Multi-Cycle Economy Simulation & World Shocks** dialog.
- **Structured Geopolitical State Report PDF Exports:** Rebuilt all 7 `StateOverview` PDF exports (`Main`, `Demographics`, `Economic`, `Geographical`, `Diplomacy`, `Military`, and `Regions` / `Burgs`) in `src/services/io/pdf.ts` (`buildReportPdf`) with state-accent mastheads, executive narrative summaries, KPI cards, proportional bars, vector sparklines, advisory callouts, and paginated multi-page tables.

### Improved
- **Persistent Stockpiles & Price Momentum:** Carried over damped market inventories (`STOCK_CARRYOVER_DAMPING = 0.25`) with EMA price smoothing (`PRICE_EMA_ALPHA = 0.55`) across cycles so wars, embargoes, and harvest shocks ripple across markets realistically.
- **`Continents & Arcs` Regional Culture Placement & Namebases:** Excluded Native American and Sub-Saharan cultures by default on `Continents & Arcs`, placed East Asian cultures on the Eastern Continent with Eastern Island priority for `Yamoto` and its subcultures, placed European cultures on the Western Continent, spawned `Slovan` (North) and Middle Eastern (South) cultures on both connected bridges and disconnected middle lands, and expanded the **Romian** (`Roman`) and **Shwazen** (`German`) namebases.

### Fixed
- **Simulation Carryover & Responsive Dialog UI:** Fixed carryover double-counting and rural income re-crediting in `trade.ts` so multi-year world GDP and prices remain stable without artificial deflation; fixed oversized max-content width, scrollbar placement, wrapped banking hub chips, and native visibility of the `Auto-roll Shocks` toggle in `SimulationOverview`.

## [v0.2.1] — 2026-12-02 (Production Methods, Social Strata & Tab Exports)

![Great Geopolitics Map Generator v0.2.1 — Social Strata, Staple Affordability & Tiered Production Methods](docs/images/v0.2.1-social-strata-and-production-methods.png)

- **Development-Tiered Production Methods & Industrialization Arc:** Added development-unlocked crafting methods across core industries (`Handloom` → `Watermill Loom` with river bonus → `Steam Textile Mill`, `Charcoal Forge` → `Blast Furnace` → `Industrial Arsenal`, etc.) plus agrarian farming tiers (`Subsistence`, `Iron Tools`, `Mechanized`, scaled when regional markets stock `Tools` or `Coal`), recorded per burg (`burg.methods`) and editable in `GoodEditor` and `ProductionChains`.
- **4-Class Social Strata & Calibrated Staple Affordability:** Modeled `Rural Peasantry`, `Urban Laborers & Artisans`, `Merchants & Burghers`, and `Elites & Nobility` across analytical demand curves (`STRATA_DEMAND_PROFILES`), class incomes, wages, weighted Gini inequality (`70%` class + `30%` burg wealth), and banking liquidity across State, Province, and Burg overviews; calibrated **Staple Affordability** using actual rural poll tax, market-door food pricing (market margin + sales tax averaged across stocked state markets), and subsistence-adjusted rural vs. cash urban wages, tied directly into **Stability** (`Inequality` above `0.35` Gini and `Affordability` below `70%`).
- **Resource Discovery Thresholds & Dormant Deposits:** Added development discovery gating for late-era minerals (`Saltpeter` at Dev `21+`, `Coal` at Dev `36+`, `Oil` at Dev `55+`) with dimmed dormant deposit icons on the Goods layer, explicit dormant tooltips, editor fields, and non-destructive `Goods.backfillDefaults()` migration on pre-0.2.1 `.map` loads.
- **Full-Tab State Overview CSV & PDF Exports:** Extended **CSV** and multi-page Landscape A4 **PDF Report** export to every tab of `StateOverview` (`Main`, `Demographics`, `Economic`, `Regions` including `Burgs` PDF, `Geographical`, `Diplomacy`, and `Military`).
- **Regeneration, Population Sync & Cache Fixes:** Fixed `Tools → Regenerate` for Military (`Military.regenerate(true)`), Economy, and Ice; unified live cell/burg population and crewed military counts across `MilitaryOverview` and `StateOverview`; and resolved cache invalidation bugs across diplomacy/war edits, trade pacts/tariffs/export duties, market relocation, route edits, and hover tooltips.

## [v0.2] — 2026-11-30 (The Economy Update)

![Great Geopolitics Map Generator v0.2 — Infrastructure Impact & Economic Doctrine Policy](docs/images/v0.2-infrastructure-and-economic-policy.jpg)

![Great Geopolitics Map Generator v0.2 — Trade Dependency, Economic Leverage & Controlled Chokepoints](docs/images/v0.2-trade-dependency-and-chokepoints.jpg)

- **Economic Doctrines & Expanded Fiscal Policy:** Added 5 selectable state economic doctrines (`Agrarian`, `Mercantilist`, `Free Trade`, `Guild`, and `Dirigiste`) with unique rural/craft output, import carriage, market fee, and subsidy efficacy modifiers; added procedural doctrine generation plus interactive **Land Tax**, **Export Duty**, and **Sector Subsidies** (`Rural`, `Craft`, `Trade`) in `StateBudgetEditor` and `StateOverview`.
- **Geopolitical Trade Diplomacy & Customs Unions:** Added **Customs Unions** (with shared external tariffs and zero intra-bloc tariffs/export duties), bilateral trade statuses (`Free Trade Agreement`, `Preferential`, `Embargo`, and `Sanctions`) enforced during trade routing and settlements, and configurable **Transit Tolls** collected when foreign trade traverses a state's territory.
- **Strategic Chokepoints & Global Trade Diplomacy Overview:** Added ranked **Strategic Chokepoints** (maritime straits, mountain passes, river crossings, port hubs, and border gates) with hub deduplication, map-locate zoom links, daily flow tracking, and toll revenue breakdown, plus a dedicated **Trade Diplomacy Overview (`Trade Blocs`)** dialog linked from `StateOverview`, `StateBudgetEditor`, `DiplomacyOverview`, and `EconomyOverview`.
- **Infrastructure Economic Transformation:** Funded state/provincial infrastructure (`StateOrders` & fiscal budget) now boosts **Rural Output** (`+14%` to `+20%` with paved-road/river connectivity), **Urban Craft Output** (`+16%` base scaled by civic plazas, ports, and fortifications vs. shanty drag), and trade logistics (**-30%** paved road cost, **-10%** trail cost, and **-40%** port loading switch cost), displayed in `StateOverview` and `StateBudgetEditor`.
- **Trade Dependency & Economic Leverage Index:** Added composite `0–100` Trade Dependency scoring (`Autarkic`, `Balanced`, `Exposed`, `Dependent`) across Trade/GDP openness, bilateral HHI partner concentration, and critical import reliance (`food`, `military`, `construction`, `utilities`), plus per-partner `Leverage Score` rankings in `StateOverview` and the new **Trade Dependency** tab in `TradeDiplomacyOverview`.
- **Dialog Minimize Fix:** Fixed `#stateOverview` and docked dialogs so clicking the collapse button in the titlebar reliably minimizes any dialog window cleanly.

## [v0.1.3a] — 2026-11-29 (New Logo, Imperial Parchment Splash & Roadmap)

- **Brand Emblem & App Icons:** Replaced upstream heightmap-crop icons with our bespoke **Burgundy & Gold Globe-Compass** vector emblem (`public/images/icons/logo.svg`) and regenerated all browser favicons (`16×16`, `32×32`), safe-zone Imperial Parchment maskable PWA icons (`128×128`–`512×512`), and Electron desktop icon (`build/icon.png`), plus updated `public/manifest.webmanifest`.
- **Imperial Parchment Loading Splash:** Replaced the original blue ocean/wind-rose splash screen in `src/index.html` with an **Imperial Parchment** radial vignette, paper grain, centered sepia rhumb lines, clean meridian globe-compass emblem with rotating astrolabe bezel, non-overlapping serif title stack, and burgundy-gold shimmer loading bar.
- **README & Roadmap:** Added the centered app icon banner and the full `v0.1`–`v0.9` geopolitical simulation roadmap (`Foundational` → `Economy` → `States & Politics` → `Religions` → `Geography` → `Banner & Flag` → `Diplomacy & IR` → `Laws, Regions & Autonomy` → `Modern Era`) to `README.md`.

## [v0.1.3] — 2026-11-29 (The UI Update)

![Great Geopolitics Map Generator v0.1.3 — Imperial Parchment UI & Floating Map HUD](docs/images/v0.1.3-parchment-ui-and-hud.jpg)

![Great Geopolitics Map Generator v0.1.3 — State Information Popup Charts & Sortable Tables](docs/images/v0.1.3-state-overview-charts.jpg)

- **Imperial Parchment Default & True UI Themes:** Added **Imperial Parchment** (new default), **Atlas Light**, and **Grand Strategy Dark** UI themes with modernized glass panels, refined typography, theme-aware options/dialog chrome, and tabular numerals.
- **Floating Geopolitical Map HUD:** Added a collapsible top pill bar (`#mapHud`) for quick layer toggling (`States`, `Provinces`, `Cultures`, `Religions`, `Markets`, `Military`), Omnibar `Search`, `Reset` zoom, and one-click UI theme switching.
- **Tactile Controls, Layers & Skeuomorphic Sliders:** Added subtle curved tactile buttons across dialogs, crisp outset (off) vs. high-contrast inset (on) toggles on **Layers** and **View mode** buttons, a clean borderless bottom quick-action strip (`New Map`, `Export`, `Save`, `Load`, `Zoom Out`, `Search`), engraved inset divider notches across all lists/tables, and skeuomorphic grooved/dimpled sliders (`input[type="range"]` and `<slider-input>`).
- **Elevated State Information Popup & Polished Editor Tables:** Added inline SVG donut charts (Cultures, Religions, Biomes, Force Composition), sortable table headers across every tab, Prev/Next/dropdown state navigation, dockable right-side inspector mode, high-contrast diplomatic relation badges (`Suzerain`, `Ally`, `Rival`, `Enemy`, etc.) and matrix legibility, plus sticky theme-aware Editor tables.

## [v0.1.2] — 2026-11-28

![Comprehensive State Information Popup](docs/images/v0.1.2-state-information-popup.jpg)

- **Comprehensive State Information Popup:** Added a scrollable, 7-tab `StateOverview` dialog (`Main`, `Demographics`, `Economic`, `Regions`, `Geographical`, `Diplomacy`, `Military`) opened by clicking any state territory on the map when the `States` layer is active or by clicking the new ledger icon (`icon-doc`) to the left of the state name in `States Editor`.
- **Main & Demographics Tabs:** Displays the state's coat of arms/flag, government form, clickable capital, total population, total area, majority & official culture, development, prosperity, stability, military strength, plus searchable breakdowns of all cultures and religions with population counts, shares, and prevailed province/region counts.
- **Economic & Policy View:** Revamped prosperity, GDP sector shares, wealth, treasury, economic policy & tax/budget breakdown (linked to `StateBudgetEditor`), detailed rural/crafted goods production, trade partners, and state-centered markets with live search filters.
- **Regions (Multi-Mode Provinces & Burgs):** Integrated `General`, `Economics`, `Goods`, and `Trade` province subtabs (with state-scoped CSV & PDF export) alongside a new searchable `Burgs` subtab detailing settlement tiers, features, markets, crafted industry, trade sales/purchases, and prosperity.
- **Geographical, Diplomacy & Military Tabs:** Added biome area/percentage breakdowns, coastline length & coastal cell/port counts, climate (avg/min/max temperature & precipitation), elevation (avg/low/high & relief share), traversing rivers, diplomatic relation filter pills & cultural kinship, and military unit composition & stationed regiments with search filters on all list views.

## [v0.1.1] — 2026-11-28

- **Governance & License:** Updated `LICENSE` (`Copyright (c) 2026 Faqih Muhammad Faiz` with upstream MIT attributions), `CODE_OF_CONDUCT.md`, and `CONTRIBUTING.md` for Great Geopolitics Map Generator while crediting Baazgar (`barrulus`) and Azgaar.
- **About & Update Dialogs:** Updated the in-game About tab, About popup, and Changelog/Release Notes popup for Great Geopolitics Map Generator; removed Azgaar Patreon links, supporters modal, share bar, and Support Ukraine banner; added a quick Changelog button in the About tab.
- **Automatic Update Changelog Popup:** Updated version tracking (`FORK_VERSION`) so the changelog popup always opens automatically whenever a new version (major, minor, or patch) launches.

## [v0.1] — 2026-11-27

![Cultures Editor with Parent Clades and Interactive Cultures Tree](docs/images/v0.1-cultures-tree-and-editor.jpg)

![Provinces Editor with Economics, Goods, Trade Views and Exports](docs/images/v0.1-provinces-editor-economics.jpg)

### What Changed from the Original Baazgar Fork

#### 1. Branding & Fork Identity
- Rebranded the application, window/splash titles, PWA manifest, JSON/PDF metadata, assistant context, About/Release Notes dialogs, and desktop updater to **Great Geopolitics Map Generator** (`v0.1` / package `0.1.0`), crediting both **Baazgar's Fantasy Map Generator** and **Azgaar's Fantasy Map Generator**.

#### 2. Heightmap Generation & `Continents & Arcs` Template
- Added a curved **Arc** heightmap primitive (`HeightmapGenerator.addArc()`) generating meandering island chains, varied island widths/lengths, asymmetric multi-lobe ridges, and coastal peninsula/bay spurs across 10K–100K+ cell densities.
- Added the built-in **`Continents & Arcs`** heightmap template featuring two linked landmasses (evoking Afro-Eurasia with a Mediterranean/Suez-style bottleneck), a Greek-like segmented southern peninsula, Scandinavian-like fjords, two large offshore island complexes, multiple randomized archipelagos, and coastal pits.
- Guaranteed placement and initial subculture branching for core Eurasian/East Asian/Mediterranean cultures (`Hantzu`, `Koryo`, `Yamoto`, `Romian`/`Roman`, `Angshire`, `Shwazen`/`Germanic`) alongside other generated cultures when using `Continents & Arcs`.

#### 3. Hierarchical Subcultures, Curated Presets & Hybrid (Creole) Cultures
- Enabled subcultures to spawn naturally by default (`subcultures: 8`) clustered inside parent kin territories before bordering foreign cultures.
- Added curated regional subculture presets in `src/data/subculture-presets.ts` (e.g., `Yamoto` → Kanto/Kansai/Tohoku/Kyushu/Ryukyu; `Hantzu` → Wu/Shu/Hakka/Min/Zhongyuan; `Guantzu` → Guangfu/Taishan/Teochew/Yuehai; `Elladan`, `Keltan`, `Norse`, `Shwazen`, `Angshire`, `Romian`, `Koryo`, and more) with automatic Markov name fallback for custom/fantasy cultures or after presets are exhausted.
- Expanded East Asian name bases (Japanese, Chinese, Cantonese) and regional `NAME_BASE_FAMILIES` groupings (`Romance`, `Germanic`, `Slavic`, `Celtic`, `Arabic/Berber`, `Turkic/Mongolic`, etc.) and fixed regional name bases missing cultural state titles.
- Added multi-depth 3rd-tier dialect branching (`maxDepth`), parent-core protection radius (`"Branch beside parent"` vs. `"Split parent into subcultures"`), borderland **Creole / Hybrid cultures** (`origins: [cultureA, cultureB]`) with blended colors and averaged traits, locked subculture origin remapping on `Cultures.regenerate()`, and grandparent origin promotion when removing a culture.

#### 4. Geopolitical & Kinship Mechanics
- **State Expansion:** shared clade/parent kinship affinity lowers expansion costs into kin-culture cells.
- **Cultural Friction & Diversity:** reduced instability/diversity penalties for related subcultures compared to unrelated foreign cultures.
- **Religions:** clade-aware religion expansion and linked folk traditions across kin cultures.
- **Diplomacy:** kinship relationship modifiers between states sharing cultural ancestry or clades.

#### 5. Cultures Map Rendering, Editor & Interactive Tree
- **Map Rendering:** distinct dashed/thinner internal borders between sibling/parent cultures vs. solid clade borders between unrelated clades, plus an **Individual Subcultures vs. Parent Clades** display toggle in Layers/Options.
- **Cultures Editor:** added **Parent** column with inline reparenting, **Tree View / Group by Parent** (`└─` indentation with rolled-up clade area and population totals), and a one-click **Branch subculture** row action.
- **Interactive Cultures Tree:** hovering a parent node highlights its entire clade on the map; added inline **Branch**, **Merge into parent**, and **Edit origins / Reparent** actions directly in the tree, plus a vertically scrollable `#hierarchyTree_scroll` viewport with pinned details footer.

#### 6. Provinces Editor Multi-Mode Views, Detailed Goods, CSV & PDF Reports
- **4 Viewing Modes:** added `General`, `Economics`, `Goods`, and `Trade` views in Provinces Editor backed by `setModeHiddenColumns()`.
- **Detailed Goods & Trade Accounting:** added `Accounts.getProvinceTrade(provinceId)` (exports, imports, trade balance, and top partner provinces excluding intra-province deals) and `Accounts.getProvinceGoods(provinceId)` (units, base value, and rural vs. crafted breakdown per good plus deposit cells).
- **Mode-Specific CSV Exports:** updated CSV export (`#provincesExport`) to output tailored columns and filenames per active view mode (`Provinces ...csv`, `Provinces <State> Economics ...csv`, `Provinces <State> Goods ...csv`, `Provinces <State> Trade ...csv`).
- **Zero-Dependency PDF Reports:** added `#provincesExportPdf` (`src/services/io/pdf.ts`) generating multi-page Landscape A4 PDF 1.4 reports for the selected state filter and active view mode.

#### 7. Performance & Smoothness
- Rendered only active mode cells per row in Provinces Editor, cached per-province goods summaries (`provinceGoodsCache`) and cached cell development averages (`developmentDirty`), debounced search (`120 ms`), and replaced per-row listeners with delegated handlers.
- Reused frozen `EMPTY_RURAL_OUTPUT` objects, streamed rural goods in `Accounts`, reused `addArc()` typed-array scratch buffers across all `Arc` template steps, maintained $O(1)$ eligible cell counts during subculture branching, added a 256-entry lookup table for PDF text widths, and enabled GPU compositing hints on `#hierarchyTree_viewbox`.
