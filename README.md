<p align="center">
  <img src="public/images/icons/icon_x512.png" alt="Great Geopolitics Map Generator" width="180" />
</p>

# Great Geopolitics Map Generator (`v0.6.0`)

**Great Geopolitics Map Generator** is a geopolitical worldbuilding fork of [Baazgar's Fantasy Map Generator](https://github.com/barrulus/Fantasy-Map-Generator), which itself is a fork of [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator).

While keeping `.map` save/load compatibility with upstream `v1.157.0` and Baazgar's fork's large-scale simulation architecture, **v0.6.0 Living Religions & Theology Update (`v0.6.0`)** launches the `v0.6` **Religions & Cultures** milestone with the **Living Religions Engine** (7 modular Sacred Doctrines, Virtues & Sins ruler resonance, 3 Sacred Tenets, Holy Sites with pilgrimage boosts, Faith Fervor, Spiritual & Temporal Heads of Faith, Blessings/Excommunications, Holy Wars, Sacred Seat tithes, and **Secular State Disestablishment**), **Living Theology & Hybrid Faith Naming** (Cosmology, Soteriology, Authority, Sacred Domain, Institutional Lexicon, Procedural Creeds & the 4-tab **Faith Inspector**), an **Economy Generation & Regeneration Performance Pass** (route cache reuse, precomputed rural batches, cached outlet room & bounded Dijkstra), **Negative Craft GDP / Market Glut Fixes**, and **Faith Inspector & Compact Tabbed Map Lenses UI Polish** — building atop **v0.5** (`Laws, Regions & Autonomy`), **v0.4** (`Diplomacy`), **v0.3** (`Politics & Government`), and **v0.2** (`Economy & Industrialization`).

## Roadmap

Great Geopolitics Map Generator follows a phased geopolitical simulation roadmap:

| Version | Milestone | Focus |
| --- | --- | --- |
| **v0.1** | **Foundational Update** | UI overhaul (Imperial Parchment default, Light & Dark themes, HUD, State Overview), performance optimizations, Cultures & Subcultures (clades, presets, hybrids, kinship), New Logo & Imperial Parchment loading splash, and fork identity |
| **v0.2 – v0.2.3** | **Economy & Industrialization Update** | Economic Map Lenses, Global Economic Ledger & What-If Policy Preview; Multi-Cycle Simulation, Treasury Reserves, Sovereign Debt, Banking Hubs, Minting/Inflation & World Shocks; Structured State Report PDFs & `Continents & Arcs` culture rules; Economic Doctrines, Customs Unions & Chokepoints; Development-Tiered Production Methods & 4-Class Social Strata |
| **v0.3 – v0.3.3** | **States, Politics & Government Update** | 5-pillar Modular Constitution & Emergent Regimes; Heads of State, Shared Dynasties, 4-Slot Cabinet Ministers, Elections, Regencies & Succession Crises; 6 Strata-Linked Estates & Parliamentary Parties (100-seat SVG Hemicycle); Cultural Policy, Provincial Unrest/Separatism, Political Crises, Opt-In Secessions & Deep Economy–Politics Integration; 4 Political Map Lenses, Global Political Ledger & Trends |
| **v0.4 – v0.4.3** | **Diplomacy and International Relations** | 4 Diplomatic Map Lenses & 6-tab Global Diplomacy Ledger; Hybrid Warfare, Units & Personnel Casualties, War/Crisis History & Great Power Congresses; Unified Relations (`Suzerain`/`Vassal` multi-subject tiers, `Ally` treaty sync, relation gating, contact discovery & stance drift); Great Power Rankings, Bilateral Opinion & Trust, 8 Treaties, Power Blocs & Coalitions; Stage-by-Stage Loading, Live Simulation Progress UI, and Military/Diplomacy/Economy Simulation Performance; Market Scaling & Goods Production Overhaul |
| **v0.5.0 – v0.5.3** | **Laws, Regions and Autonomy Update** | 12-Category Statutory Law Code & Legislative Bills (`v0.5.0`); Multi-Tier Provincial Autonomy, Special Charters, Autonomous State Investments & Armament-Driven Recruitment (`v0.5.1`); Macro-Regions, Governors, Devolution, Subject Integration, 4 Governance Map Lenses, Global Laws & Governance Ledger, Deep Politics Overhaul (5 Regimes, 24 Privileges, 5 Institutions, Ruler Chronicle), Deep Economy–Fiscal–Market Overhaul & War/Coalition Rebalance (`v0.5.3`) |
| **v0.6.0** *(Current)* | **Religions and Cultures Update** | **Living Religions Engine** (7 Sacred Doctrines, Virtues/Sins, 3 Tenets, Holy Sites, Fervor, Heads of Faith, Excommunications, Holy Wars, Secular Disestablishment), **Living Theology & Hybrid Faith Naming** (4 Theological Pillars, Institutional Lexicon, Procedural Creeds & 4-tab Faith Inspector), **Economy Performance Pass & Craft GDP Glut Fixes**, and **Compact Tabbed Map Lenses Sidebar** *(upcoming `v0.6.x`: deeper cultural identity drift, syncretism & clade/linguistic simulation)* |
| **v0.7** | **Geography Update** | Terrain generation refinements, climate/biome depth, strategic chokepoints, and worldbuilding tools |
| **v0.8** | **Banner and Flag Update** | Enhanced heraldry, national banners, state flags, and historical vexillology |
| **v0.9** | **Modern Era Update** | Industrialization, modern borders, ideologies, demographic shifts, and contemporary geopolitics |

## What's New in v0.6.0 — Living Religions, Living Theology, Secular States & Economy Optimizations

![Faith Inspector — Modular Sacred Doctrines, Tenets, Theology & Holy Sites](docs/images/v0.6.0-faith-inspector.png)

- **Living Religions & Sacred Doctrines (`LivingReligions`, `religion-modifiers.ts`, `docs/domain/cultures-and-religions.md`):** Turns every world faith into a systemic geopolitical force with 7 modular **Sacred Doctrine** pillars (`pluralism`, `headOfFaith`, `clergyRole`, `economicEthic`, `militancy`, `gender`, `marriage`), **Virtues & Sins** ruler trait resonance (max 3 each), **3 Sacred Tenets**, **Holy Sites** boosting pilgrimage demand & margins, `0–100%` **Faith Fervor**, Spiritual & Temporal Heads of Faith, Blessings, Excommunications, **Holy War** Casus Belli, Sacred Seat tithe remittances, schisms/reformations, and full **Secular State Disestablishment** (religious neutrality & open Holy Site stewardship).
- **Living Theology, Procedural Creeds & Hybrid Faith Naming (`ensureReligionTheology`, `composeReligionCreed`, `Faith Inspector`):** Adds 4 theological axes (**Cosmology**, **Soteriology & Path**, **Source of Authority**, **Sacred Domain**), culture-aware **Institutional Lexicons**, live/editable **Sacred Creeds**, theology-driven **Hybrid Culture + Theology Faith Naming**, a 4-tab **Faith Inspector** with CSV exports, and full integration across `ReligionsEditor`, `StateOverview`, `Politics`, `Diplomacy`, `Laws`, `Taxes`, `SocialStrata`, `Output`, `Production`, and State reports.
- **Economy Generation & Regeneration Performance Pass (`Production`, `Trade`, `TradeRoutes`, `Output`, `Infrastructure`):** Reuses cached route matrices during `Production.regenerate()`, precomputes state/province rural batch multipliers and market `Tools`/`Coal` flags inside `Output.getRural()`, caches `BurgDay.bestOutlets` by good & market-liquidity revisions, hoists `Trade.getOutlet()` & `spendRural()` tables, and adds distance-bounded Dijkstra (`maxCost`) plus lazy flat graph coordinates in `TradeRoutes`.
- **Negative Craft GDP Fix & UI Refinements (`production-generator.ts`, `trade.ts`, `religion-inspector.ts`, `layers-tab.ts`, `index.css`):** Caps manufacturing plans to `Trade.getSellableRoom()` and counts self-consumed craft (`keptValue`) & remaining inventory toward `burg.product` (preventing zero Artisan income on glutted markets); fixes Faith Inspector `<select>` descender clipping, Theology tab width overflow, and creed `&amp;` escaping; and compacts the left `Layers` panel into a single tabbed **Map Lenses** switcher (`Econ | Pol | Dip | Gov`) with scrollable tab content.

## What's New in v0.5.3 — Governance Lenses & Ledger, Macro-Regions, Deep Politics, War/Coalition & Economy Overhaul

![Global Laws & Governance Ledger — Statutory Codes, Autonomy & Macro-Regions](docs/images/v0.5.3-global-governance-ledger.jpg)

- **4 Governance Map Lenses & Global Laws & Governance Ledger (`GovernanceLenses`, `GovernanceLedger`):** Adds **Legal Alignment**, **Provincial Autonomy**, **Macro-Regions & Governorships**, and **Admin Reach & Overextension** lenses across the HUD, `Layers`, legend, tooltips, and save stripping, plus a 4-tab **Global Laws & Governance Ledger** (**Legal Codes & Bills**, **Autonomy & Charters**, **Macro-Regions & Governors**, **Admin Reach & Integration**) with CSV & Landscape PDF reports.
- **Macro-Regions, Governors, Devolution & Subject Integration (`Regions`, `devolution.ts`):** Groups provinces into configurable **Macro-Regions / Viceroyalties** with 5 regional directives, named Governors (traits, loyalty, cabinet promotion), **Devolve into Subject** creation, and multi-cycle diplomatic **Subject Integration**.
- **Deep Politics & Government Overhaul (`regime-mechanics.ts`, `institutions.ts`, `leadership.ts`):** Gives **Monarchies**, **Republics / Constitutional Monarchies**, **Theocracies**, **Military Juntas**, and **Tribal Realms** distinct internal mechanics; upgrades Ministers with traits, loyalty, scandals, and character actions (`Dismiss`/`Purge`/`Disinherit`); records **Ruler & PM Chronicle History**; expands **Estate Privileges** to 24 (max 2 per estate, 6 total); and adds 5 fundable **State Institutions**.
- **Deep Economy–Fiscal–Market Overhaul (`trade.ts`, `production-generator.ts`, `taxes.ts`, `simulation.ts`):** Unifies calendar scaling (`DAYS_PER_MONTH = 30`, `ANNUAL_GDP_DAYS = 360`), adds cash-backed market `liquidity` with `2.2×` glut caps, calmer `PRICE_CURVE = 1.4` (`0.15×–3.5×`), perishable vs. durable stock carryover (`0.35`/`0.70`), multi-commodity wholesale arbitrage, persistent `burg.workingCapital`, smooth workforce scaling past `MAX_WORKERS`, wage-driven rural↔urban migration, reconciled `institutionSpent` + wartime `armyPayroll` + single-counted `seigniorage`, proactive AI fiscal autopilot (respecting `state.lock`), food stress rebalancing, and reconciled UI ledgers & What-If previews.
- **War & Coalition Overhaul (`diplomacy.ts`, `states-generator.ts`):** Caps initial generated war allies (`MAX_INITIAL_WAR_ALLIES = 2`), uses connected-component war backfilling, scales `Target Infamy` by distance (`0` while `"Unknown"`), bounds coalitions by region and strength (`MAX_COALITION_MEMBERS = 8`, `2.0×` strength cap), adds `previewWarSides()`, and stops `trade_confederation` blocs from pulling peaceful members into offensive wars.

## What's New in v0.5.1 — Provincial Autonomy & Charters, Autonomous Investments & Military Recruitment

![State Information Regions Tab — Provincial Status, Autonomy & Special Charters](docs/images/v0.5.1-autonomy-and-charters.jpg)

- **Multi-Tier Provincial Autonomy & Special Charters (`Autonomy`, `StateOverview`):** Introduces 5 provincial statuses (**Crown Core**, **Integrated Province**, **Free City**, **Frontier March**, **Autonomous Territory**) and 5 charters (**Free Port**, **Tax Writ**, **Local Diet**, **Martial Law**, **Dev Grant**, max 2 per province) with dynamic `0–100%` autonomy drift, `-20%` / `+20%` adjustment steps, legacy `autonomousProvinces` backfill, a dedicated **Regions → Autonomy & Charters** subtab, status pills inside **Politics → Unrest**, and CSV / Landscape PDF exports.
- **Cross-System Autonomy Integration (`Politics`, `Unrest`, `Output`, `Production`, `Warfare`):** Scales Admin Capacity sprawl weights, central tax retention, rural & craft extraction multipliers, development speed, `Dev Grant` industry expansion discounts, and `Frontier March` / `Martial Law` occupation defense resistance.
- **Autonomous Regional Prospecting & Goods Expansion (`state-investment.ts`):** Solvent states autonomously prospect uncharted cells for mineral/resource deposits (`Goods.prospectProvince`) and invest in provincial `industrialTier` upgrades (Lv.1–3) during multi-cycle simulation runs, logging discoveries to the shock chronicle.
- **Population & Armament-Driven Military Recruitment (`military-recruitment.ts`):** Depleted and wartime states raise or reinforce regiments and coastal fleets toward population-scaled caps based on `military_service` laws and consumed + market-stocked war armaments (`Arms`, `Artillery`, `Boats`, etc.), falling back to peasant `levies` when war supplies run low.
- **Software Development Document & Methodology:** Adds [`docs/software-development-document.md`](docs/software-development-document.md) and **Simulation Development Methodology** guidelines in [`CONTRIBUTING.md`](CONTRIBUTING.md).

## What's New in v0.5.0 — Statutory Law Code, Legislative Bills & Deep Cross-System Integration

![State Information Laws Tab — 12-Category Statutory Code & Legislative Bills](docs/images/v0.5.0-statutory-laws-tab.jpg)

- **12-Category Statutory Law Code & Legislative Bills (`Laws`, `StateOverview`):** Configures three pillars (**Governance & Rights**, **Economy & Labor**, **Society & Order**) across 12 statutes (`legal_system`, `bureaucracy`, `press_speech`, `citizenship`, `labor_land`, `taxation`, `welfare`, `migration`, `church_state`, `education`, `policing`, `military_service`), bidirectional `citizenship` ↔ `culturalPolicy` sync, Estate-clout & parliamentary voting, `Compromise` / `Push Through` / `Abandon` actions, 3-stall collapse, `Reform / Bill Mode` vs. `Instant Sandbox`, `Allow AI Law Reforms`, a dedicated 9th **Laws** tab, and **CSV** / **PDF** reports.
- **Deep Politics Integration:** Blends elected Parliament coalition seats (70/30) with snap-election risk when bypassing ruling coalitions; factors Cabinet competence, 10 Ruler trait synergies/blocks, and Constitutional guardrails into bills; spawns Estate **Reform Demands** with `policing`-scaled suppression & unrest penalties; triggers Constitutional Crises on repeated forced passage; and attributes Statutory Laws inside **Politics** breakdowns & exports.
- **Deep Economy Integration:** Scales per-channel tax yields & progressive levies (`Taxes`), redistributes rural rent & factory shares (`SocialStrata`), guarantees `welfare` affordability floors & treasury transfers (`welfareSpent`), dampens blight/strike shocks, drives cross-border migration & war-refugee brain-drain (`lastMigrationNet`), discounts provincial `Expand` costs via `education`, displays Doctrine ↔ Law alignments, and accelerates `trade_confederation` / FTA commerce.
- **Deep Diplomacy Integration:** Ties bilateral ideological proximity to Power Bloc cohesion, treaty alignment bonuses, subject Liberty Desire, Overlord **Press Law** subject harmonization & passive drift, Abolitionist `-40%` infamy `regime_change` wars, `forcedRegimeChange` peace statute imposition, and `separatist_crisis` pressure against `core_exclusivity`.

## What's New in v0.4.3 — Diplomatic Map Lenses, Global Diplomacy Ledger, Unified Relations & Progress UI

![Diplomatic Map Lens — Active Wars, Occupied Provinces & Front Arcs](docs/images/v0.4.3-diplomatic-wars-lens.jpg)

- **4 Toggleable Diplomatic Map Lenses (`DiplomaticLenses`):** Toggle **Power Blocs & Spheres**, **Great Powers, Infamy & Coalitions**, **Active Wars & Fronts** (occupation fills & curved war-front arcs), and **Bilateral Opinion** (focus-realm selector) across the Floating Map HUD, `Layers` panel, interactive legend, hover tooltips, mutual choropleth exclusion, and `.map` save cleanup.
- **Global Diplomacy Ledger, Conflict History & Unit/Personnel Casualties:** Adds the 6-tab **Global Diplomacy Ledger** (**Great Powers**, **Power Blocs & Treaties**, **Subjects & Liberty**, **Wars & Conquests**, **Crises & Congresses**, **Chronicle & Trends**) with full **CSV** & Landscape **PDF** exports across all ledgers, persistent **War & Conquest History** and **Great Power Congress & Crisis History** records, **units + crewed personnel casualties** (with naval clashes & per-unit breakdowns), and fixed **State Overview → Diplomacy** bottom scroll clipping.
- **Unified Diplomacy Relations (`Diplomacy`, `DiplomacyEditor`):** Fixes `"Suzerain"` / `"Vassal"` directionality for multi-subject overlordship, backfills `SubjectTier` & `"Ally"` alliance treaties cleanly inside slot caps, auto-joins non-tributary subjects to overlord `Hegemonic Sphere` blocs, gates treaties/blocs/wars by relation tier (`Unknown`, `Rival`, `Suspicion`, `Friendly`, `Ally`), adds **Establish Contact**, automatic neighbor/trade contact discovery, opinion-driven stance drift (`advanceCycle()`), and `DiplomacyEditor` → `worldDiplomacy` sync.
- **Stage-by-Stage Loading, Live Simulation Progress & Engine Speedups:** Replaces the static spinner with a step-by-step map generation screen across all map sizes, adds `#simProgressOverlay` cycle & phase streaming (`EconomySimulation.stepAsync()`) across all 4 simulation dialogs, and speeds up warfare/military front deployment (`WarTickContext`, feature-bucketed front lines) and diplomacy ticks (`Diplomacy.withBatchCache()`).

## What's New in v0.4.2 — Hybrid Warfare, Peace Treaties, Great Power Crises & Simulation Performance

![State Information Diplomacy Tab — Active Wars & Peace Negotiation](docs/images/v0.4.2-active-wars-and-peace-negotiation.jpg)

- **Hybrid Warfare Engine & Peace Treaties (`Warfare`, `Diplomacy`):** Adds 8 **Casus Belli** justifications, structured active war trackers (`warscore`, occupied provinces, battles, casualties), regiment marches & clashes pushing `War Exhaustion` into provincial unrest, opt-in `Allow AI Wars` / `Allow Border Changes` rules, and atomic province ceding & truce settlement via `Sign Peace`.
- **Great Power Crises & Congresses:** Adds flashpoint crises (`Separatist Crisis`, `Succession Crisis`, `Border Flashpoint`, `Coalition Ultimatum`) with automatic Great Power siding, escalating `0–100%` tension bars, and `Compromise`, `Back Down`, or `Escalate War` resolution.
- **Simulation Performance Overhaul:** Eliminates mid-step cache invalidations in `EconomySimulation`, caches shortest-path trees & trade routes across `TradeRoutes`/`TradeTraffic`, adds single-pass `WorldCellPoliticsIndex` & `Accounts.getTrade()`, and optimizes hot loops across production, prosperity, strata, and shocks.

## What's New in v0.4.1 — 5-Tier Subjects, Royal Marriages, Power Blocs & Coalitions

![State Information Diplomacy Tab — Power Blocs, Subjects & Liberty Desire](docs/images/v0.4.1-power-blocs-and-subjects.jpg)

- **5-Tier Subjects & Liberty Desire:** Supports **Tributaries**, **Vassals**, **Protectorates** (auto Preferential Trade), **Marches** (tribute-exempt frontier bonus), and **Personal Unions** (synced house dynasty) with itemized `0–100%` Liberty Desire drivers, **Support Independence** guarantees, cycle tribute remittances, and inline tier/release controls.
- **Royal Marriages & Succession Claims:** Adds **Royal Marriage** treaties and **Claim Throne** actions between monarchies, opening paths to enforce Personal Unions during target succession crises.
- **Power Blocs & Anti-Hegemonic Coalitions:** Adds **Defensive Leagues**, **Military Ententes**, **Hegemonic Spheres**, **Trade Confederations**, and **Anti-Hegemonic Coalitions** (auto-assembling at `Infamy >= 45`), locked-state `States.regenerate()` preservation, horizontal `.so-cards` Diplomacy KPI layout, and extended Diplomacy CSV/PDF exports.

## What's New in v0.4 — Diplomacy & International Relations + Market & Goods Overhaul

![State Information Diplomacy Tab — Great Power Rank & Diplomatic Action Desk](docs/images/v0.4-diplomacy-and-action-desk.png)

- **Core Diplomacy Engine & 7 Treaty Types:** Computes cached **Great Power Rankings** (`0–100` composite score), itemized **Bilateral Opinion & Trust** breakdowns across diplomatic stance, treaties, customs unions/trade pacts, shared dynasties, cultural kinship, faith, regime affinity, border friction, infamy, and common rivals, and supports **Defensive Pacts**, **Offensive Alliances**, **Non-Aggression Pacts**, **Military Access**, **Guarantee Independence**, **War Reparations**, and **Formal Truces** with infamy decay, war exhaustion, and reparations transfers inside `EconomySimulation`.
- **Interactive Diplomatic Action Desk & Upgraded Reports:** Rebuilds **State Information → Diplomacy** with Great Power / Diplomatic Slots / Infamy / War Exhaustion KPIs, `Simulation Mode` vs. `Instant Sandbox` decree toggle, live AI acceptance previews, **Active Treaties** management, `Opinion` & `Treaties` columns, a **Recent Diplomatic Chronicle**, and expanded **CSV** & **PDF** exports.
- **Large-Map Market Scaling & International Spheres:** Adds logarithmic high-burg spacing dampening, a `Market scale` generation/regeneration control, one-time diplomatic border & maritime landing fees (`0` in Customs Unions, discounted for Allies/Free Trade), hub gravity, and road/river/sea-route expansion discounts so 1,000+ burg maps form true multi-province & international markets.
- **Goods Production & Provincial Investments:** Scales deposit counts by map size & `Resource abundance` while capping vein clustering, lets mountain deposits inherit regional market center/capital development, adds ambient coastal/river `Fish` & highland `Stone`, raises `DEPOSIT_MAX_POPULATION` (`20`) and `MAX_WORKERS` (`600`), and adds **Prospect** & **Expand** (`industrialTier` Lv.1–3) buttons on **State Information → Regions → Goods**.

## What's New in v0.3.3 — Political Map Lenses, Global Political Ledger & Trends

![Global Political Ledger — Regimes, Legitimacy, Dynasties & Crises](docs/images/v0.3.3-global-political-ledger.jpg)

- **4 Political Map Lenses:** Toggle **Government Regimes**, **Stability & Unrest Heatmap**, **Legitimacy & Control** (`By State` / `By Province`), and **Dominant Factions** (`By Estate` / `By Party`) from the Floating HUD or **Layers** tab with interactive legends, cell hover tooltips, mutual choropleth exclusion alongside Economic Lenses, and clean save stripping.
- **Global Political Ledger Dialog:** 6-tab world political center (**Regimes & Legitimacy**, **Factions & Parliaments**, **Dynasties & Rulers** with shared-house groupings, **Crises & Unrest** with inline `Concede` and map-zoom `Suppress` actions, **Political Log**, and **Trends** with 4 world SVG sparklines), unified `+1 Mo / +1 Yr / +5 Yr / Reset / Auto-roll Shocks / Allow Secessions` controls, and direct **CSV** & Landscape **PDF** exports.

## What's New in v0.3.2 — Provincial Unrest, Cultural Policy, Crises & Economy Integration

![Cultural Integration Policy & Provincial Unrest](docs/images/v0.3.2-cultural-policy-and-provincial-unrest.jpg)

- **Cultural Integration Policy & Provincial Unrest:** Choose `Pluralist Tolerance`, `Kin-Preference` (powered by `Cultures.getKinship` clades), or `Cultural Assimilation` (gradual cell conversion), inspect per-province `0–100` Unrest & Separatism in **State Information** (`Politics` tab), toggle `Core` vs. `Autonomous` province charters, or fund `Suppress` pacification.
- **Political Crises & Opt-In Secessions:** Simulates `Bread Riots & Jacquerie`, `Burgher & Guild Uprising`, `Military Coup`, and `Constitutional Revolution` with `Concede & Stabilize`, plus an opt-in `Allow Secessions` toggle (in Global Economic Ledger & Simulation Overview) spawning breakaway states on the map at `100%` separatism.
- **Deep Economy–Politics–States Feedback Loops:** Applies political tax efficiency to `Taxes.collect()`, court multipliers to `StateOrders`, and crisis penalties to `Output` & `Production`; initializes breakaway state finances & reserves; syncs `States.setForm()` edits to constitutions; prices political risk into borrowing rates & Economic Ledger status; previews Estate & crisis reactions in `StateBudgetEditor`; and grants `25%` dynastic / `10%` regime-family tariff & export-duty discounts.

## What's New in v0.3.1 — Rulers, Shared Dynasties, Cabinet & Succession

![Head of State, Shared Dynasties, Succession & 4-Slot Cabinet Ministers](docs/images/v0.3.1-rulers-dynasties-and-cabinet.jpg)

- **Head of State, Ruler Traits & Shared Dynasties:** Procedurally generates culture-named rulers, titles, heirs, and 10 mechanical traits (`Reformer`, `Mercantile`, `Pious`, `Martial Commander`, `Austere Miser`, etc.), plus deterministic shared houses across kin and allied realms with clickable **Shared House** navigation in **State Information**.
- **4-Slot Cabinet & Estate Appointments:** Appoint Ministers across **Chancellor**, **Grand Treasurer**, **Lord Marshal**, and **High Cleric / Envoy** (`1–5` star competence) from any Estate to boost their Clout (`+4`) & Approval (`+6`) while scaling Admin Capacity, Tax Efficiency, Corruption, Military morale, and Remoteness friction.
- **Succession Laws, Term Elections, Regencies & Crises:** Seven selectable succession/mandate laws (`Primogeniture`, `Elective Crown`, `House Seniority`, `Open / Steppe Succession`, `Term-Limited Elections`, `Sacred Conclave`, `Marshal Appointment`) tick forward inside the unified multi-cycle clock, driving aging, electoral handovers, regency councils, succession crises, and expanded Political CSV/PDF reports.

## What's New in v0.3 — The States, Politics & Government Update

![State Information Politics Tab — Modular Constitution, Estates & Legitimacy](docs/images/v0.3-politics-constitution-and-estates.jpg)

- **Modular Constitution Builder & Emergent Regimes:** Configure 5 independent pillars (`Executive`, `Legislature`, `Judiciary`, `Franchise`, `State Structure`) to synthesize ~15+ regimes (*Constitutional Monarchy*, *Royal Autocracy*, *Merchant Republic*, *Federal Parliamentary Republic*, *Theocratic Autocracy*, *Military Stratocracy*, *Tribal Confederacy*), synced automatically to `state.form` with both **Reform Mode** (decaying legitimacy turmoil) and **Instant Edit** worldbuilder sandbox modes.
- **Two-Layer Internal Politics (6 Estates & Ideological Parties):** Connects 6 Estates (*Nobility & Landowners*, *Merchants & Industrialists*, *Clergy*, *Officer Corps*, *Artisans & Urban Labor*, *Peasantry & Rural Commons*) to `v0.2` social strata, taxes, doctrines, inflation, and staple affordability with toggleable **Privilege Charters**; states with elected chambers populate 6 Political Parties in a **100-seat semicircular SVG Parliament Hemicycle** with Ruling Coalition vs. Opposition breakdowns.
- **Legitimacy & Administrative Capacity / Overextension:** Regime-tailored **Legitimacy (`0–100`)** feeds directly into **Stability**, while **Administrative Capacity vs. Empire Sprawl** scales overextension corruption and provincial remoteness unrest.
- **New `Politics` Tab, What-If Reform Preview & Reports:** Expands **State Information** to an 8-tab dossier featuring live What-If delta badges (`Legitimacy`, `Stability`, `Corruption`, `Tax Yield`, `Avg Approval`, `Admin Ratio`), direct **CSV** & Portrait **PDF** Political & Constitutional Reports, and non-destructive `.map` backfill.

## What's New in v0.2.3 — Economic Map Lenses, Global Ledger & Policy Simulator

![Economic Map Lens — GDP / Wealth per Capita Choropleth](docs/images/v0.2.3-gdp-per-capita-lens.jpg)

![Economic Map Lens — Trade Spheres & Dependency](docs/images/v0.2.3-trade-spheres-lens.jpg)

![Global Economic Ledger & Simulation — Economic Spheres & Banking Hubs](docs/images/v0.2.3-global-economic-ledger.jpg)

- **Economic Map Lenses (4 Toggleable Overlays):** Toggle **GDP / Capita** (Province/State), composable **Directional Trade-Flow Arrows & Chokepoints** (curved arcs scaled by value and colored by top exported good), **Trade Spheres & Dependency** (Great Power trade & sovereign debt dominance), and **Price Stress & Shortages** (`All` / `Food` / `Fuel` / `Military`) directly from the Floating Map HUD or **Layers** tab with an interactive legend and cell/vector map tooltips.
- **Global Economic Ledger & Unified Simulation UI:** Searchable, sortable global rankings across **States**, **Economic Spheres & Global Banking Hubs**, **Top 20 Burgs**, **Top 20 Markets**, **World Shocks**, and **World Trends** with integrated `+1 Mo` / `+1 Yr` / `+5 Yr` / `Reset` / `Auto-roll Shocks` simulation controls and direct **CSV** & Landscape **PDF Report** exports.
- **What-If Policy Preview with Stability & Exports:** Live `Treasury`, `Prosperity`, `Trade Balance`, `Inflation`, and `Stability` delta badges before committing tax, tariff, minting, subsidy, or doctrine edits in `StateBudgetEditor`, plus **CSV** and Portrait **PDF** proposal exports.
- **Demographic Drift, Debt Restructuring & Correctness Fixes:** Added multi-year demographic/development drift (naturally unlocking dormant deposits), sticky foreign creditors with war debt repudiation, sovereign debt restructuring relief (`-45%` principal haircut + credit penalty), and Banking Hub debt leverage in `TradeDependency`; stripped transient lens SVG layers from `.map` saves; preserved State `0` roots across regeneration; added mid-run taxes/tolls/minting to `StateOrders`; and fixed EMA inflation compounding and deflated `Price Stress` scarcity ratios.

## What's New in v0.2.2 — Multi-Cycle Simulation, World Shocks & State PDF Reports

![Treasury Reserves, Debt & Monetary Health Sparklines](docs/images/v0.2.2-treasury-reserves-and-sparklines.png)

![Multi-Cycle Economy Simulation & Global Banking Hubs](docs/images/v0.2.2-multi-cycle-simulation-and-banking-hubs.png)

- **Multi-Cycle Simulation, Treasury Reserves, Debt & Banking Hubs:** Optional time-stepped simulation (`Simulate Month`, `Simulate Year`, `Simulate 5 Years`) alongside instant 1-day recalculation, tracking `treasuryReserve`, sovereign `debt`, risk-scaled interest rates, emergent **Global Banking Hubs** earning lending interest, **Fiscal Crisis / Default** austerity, and 24-cycle SVG sparklines (`GDP`, `Treasury Reserve`, `Trade Balance`, `Inflation`, `Prosperity`) inside **State Information**.
- **Persistent Stockpiles, Minting & Inflation:** Damped market inventory carryover (`25%`) and EMA price smoothing (`α = 0.55`) without deflation artifacts, paired with a **Minting / Debasement** lever (`0%–50%`) in `StateBudgetEditor`, organic AI deficit minting, and dynamic domestic **Inflation** affecting real wages, prosperity, and exports.
- **Economic Shocks & Dynamic World Events:** Six procedural/manual shock events (`Harvest Blight`, `Bumper Harvest`, `Mineral Rush`, `Maritime Piracy` countered by naval patrols, `Trade Fair`, `Plague / Guild Strike`) with `Auto-roll Shocks` enabled by default and global trend charts in **Multi-Cycle Economy Simulation & World Shocks**.
- **Structured Geopolitical State Report PDFs:** Every **State Information** tab (`Main`, `Demographics`, `Economic`, `Geographical`, `Diplomacy`, `Military`, `Regions` / `Burgs`) exports as a multi-page publication-style State Report with state-accent mastheads, executive narratives, KPI cards, proportional bars, vector sparklines, callouts, and paginated tables.
- **`Continents & Arcs` Cultural Rules & Expanded Namebases:** Excludes Native American and Sub-Saharan cultures by default on `Continents & Arcs`, places East Asian cultures on the Eastern Continent (prioritizing Eastern Islands for `Yamoto` and subcultures), places European cultures on the Western Continent, spawns `Slovan` (North) and Middle Eastern (South) cultures across middle lands and bridges, and expands the **Romian** and **Shwazen** namebases.

## What's New in v0.2.1 — Production Methods, Social Strata & Tab Exports

![Great Geopolitics Map Generator v0.2.1 — Social Strata, Staple Affordability & Tiered Production Methods](docs/images/v0.2.1-social-strata-and-production-methods.png)

- **Development-Tiered Production Methods & Agrarian Tiers:** Core manufactured goods unlock higher-efficiency methods as burgs develop (e.g., `Handloom` → `Watermill Loom` with river bonus → `Steam Textile Mill`), while rural farming scales across `Subsistence`, `Iron Tools`, and `Mechanized` tiers when regional markets stock `Tools` or `Coal`.
- **4-Class Social Strata & Calibrated Staple Affordability:** Analytical tracking of `Rural Peasantry`, `Urban Laborers & Artisans`, `Merchants & Burghers`, and `Elites & Nobility` across demand profiles, incomes, Gini inequality, banking liquidity, and calibrated staple food affordability (accounting for rural subsistence retention, actual rural poll tax, market margins, sales tax, and multi-market stocked pricing), integrated directly into **Stability**.
- **Resource Discovery Thresholds & Dormant Deposits:** Late-era minerals (`Saltpeter` 21+, `Coal` 36+, `Oil` 55+) stay dormant below development thresholds with dimmed map markers and explicit hover tooltips, backfilled non-destructively on legacy saves.
- **Full-Tab State Overview CSV & PDF Exports:** Every tab of `StateOverview` (`Main`, `Demographics`, `Economic`, `Regions` including `Burgs` PDF, `Geographical`, `Diplomacy`, and `Military`) exports directly to CSV and formatted Landscape A4 PDF reports.
- **Regeneration, Sync & Cache Fixes:** Fixed `Tools → Regenerate` for Military, Economy, and Ice, unified live population and crewed military counts across `MilitaryOverview` and `StateOverview`, and fixed stale cache invalidation across diplomacy, trade pacts/tariffs, markets, routes, and hover tooltips.

## What's New in v0.2 — The Economy Update

![Great Geopolitics Map Generator v0.2 — Infrastructure Impact & Economic Doctrine Policy](docs/images/v0.2-infrastructure-and-economic-policy.jpg)

![Great Geopolitics Map Generator v0.2 — Trade Dependency, Economic Leverage & Controlled Chokepoints](docs/images/v0.2-trade-dependency-and-chokepoints.jpg)

- **Economic Doctrines & Expanded Fiscal Policy:** Five distinct economic doctrines (`Agrarian`, `Mercantilist`, `Free Trade`, `Guild`, and `Dirigiste`), plus interactive **Land Tax**, **Export Duty**, and **Sector Subsidies** (`Rural`, `Craft`, `Trade`) integrated directly into `StateBudgetEditor`, `StateOverview`, production, and trade.
- **Geopolitical Trade Diplomacy & Customs Unions:** Form multi-state **Customs Unions** with shared external tariffs, bilateral **Free Trade** / **Preferential** agreements or **Embargoes** / **Sanctions**, and **Transit Tolls** on cross-border corridors in the dedicated **Trade Diplomacy Overview (`Trade Blocs`)** dialog.
- **Strategic Chokepoints:** Automatic detection and global ranking of high-volume **Maritime Straits**, **Mountain Passes**, **River Crossings**, **Port Hubs**, and **Border Gates** with map zoom links and daily toll revenue tracking.
- **Infrastructure Economic Transformation:** Funded state and provincial infrastructure actively scales rural output (`+14%`–`+20%` with road/river access), urban craft output (`+16%` base + civic plaza/port/citadel synergy), and trade route logistics (`-30%` paved road cost, `-10%` trail cost, `-40%` port loading cost).
- **Trade Dependency & Economic Leverage Index:** Evaluates every state (`0–100`: `Autarkic`, `Balanced`, `Exposed`, `Dependent`) by Trade/GDP exposure, HHI partner concentration, and critical commodity imports with per-partner `Leverage Score` breakdowns, plus fixed State Overview dialog minimization.

## What's New in v0.1.3 / v0.1.3a — The UI & Identity Update

![Great Geopolitics Map Generator v0.1.3 — Imperial Parchment UI & Floating Map HUD](docs/images/v0.1.3-parchment-ui-and-hud.jpg)

![Great Geopolitics Map Generator v0.1.3 — State Information Popup Charts & Sortable Tables](docs/images/v0.1.3-state-overview-charts.jpg)

- **New Burgundy & Gold Emblem & Parchment Loading Splash (`v0.1.3a`):** Replaced upstream heightmap favicons and blue compass splash with our bespoke **Burgundy & Gold Globe-Compass** (`logo.svg`, favicons, maskable PWA icons, Electron icon) and an **Imperial Parchment** loading screen with radiating sepia rhumb lines and a clean meridian globe.
- **Imperial Parchment Default & True UI Themes:** Added **Imperial Parchment** (new default), **Atlas Light**, and **Grand Strategy Dark** themes with modernized frosted panels, consistent spacing, and tabular numerals.
- **Floating Geopolitical Map HUD:** Collapsible quick-navigation top bar for instant layer toggles (`States`, `Provinces`, `Cultures`, `Religions`, `Markets`, `Military`), Omnibar `Search`, `Reset` zoom, and live theme switching.
- **Tactile Controls & Skeuomorphic Sliders:** Clear outset (off) vs. high-contrast inset (on) toggles on Layers & View Mode controls, subtle tactile dialog buttons, engraved inset divider notches across all lists/tables, and sculpted skeuomorphic sliders.
- **Elevated State Information Popup & Polished Tables:** Inline SVG donut charts, clickable sortable table headers across every tab, Prev/Next/dropdown state switching, right-side dockable inspector mode, high-contrast diplomatic relation badges, and sticky theme-aware Editor tables.

## What's New in v0.1.2

![Comprehensive State Information Popup](docs/images/v0.1.2-state-information-popup.jpg)

### Comprehensive State Information Popup
- **Click-to-inspect anywhere**: click any state territory on the map (when the `States` layer is active) or the new ledger icon to the left of the state name in **States Editor**.
- **Seven-tab geopolitical dossier** with scrollable tables and live search/filter bars:
  - **Main**: flag/coat of arms, state name, government form, capital, population, area, majority/official culture, majority religion, development, prosperity, stability, and military summary.
  - **Demographics**: searchable culture and religion breakdowns showing population counts, shares, and prevailed province counts.
  - **Economic**: revamped prosperity/living bars, GDP sectors, economic policy & budget breakdown, detailed rural/crafted goods production, trade partners, and local markets.
  - **Regions**: multi-mode provinces (`General`, `Economics`, `Goods`, `Trade`) with direct CSV/PDF export plus a searchable `Burgs` breakdown of industry, production, local markets, and trade volume.
  - **Geographical**: biome area and percentage breakdown, coastline length, temperature/precipitation climate stats, average/min/max elevation, and rivers crossing the state.
  - **Diplomacy**: filterable diplomatic relations, cultural kinship tiers, and comparative stats.
  - **Military**: unit composition breakdown and stationed regiments with locate/edit actions.

## What's New in v0.1 / v0.1.1

### Connected Continental Geography & Varied Archipelagos
- **`Arc` heightmap primitive** (`HeightmapGenerator.addArc()`): generates curved island chains, coastal meanders, asymmetric multi-lobe mountain ridges, and peninsula/bay spurs cleanly from 10k to 100k+ cells.
- **`Continents & Arcs` template**: builds two connected landmasses separated by sea gulfs and land chokepoints, flanked by a Greek-like peninsula, Scandinavian-like fjords, major offshore islands, and randomized pelagic archipelagos.
- **Guaranteed regional cores**: `Continents & Arcs` always includes Chinese (`Hantzu`), Korean (`Koryo`), Japanese (`Yamoto`), Romian (`Romian`), English (`Angshire`), and Germanic (`Shwazen`) cultures and subcultures alongside the rest of the generated world.

### Subcultures, Clades & Creole Hybrids
- **Natural subculture branching by default**: subcultures spawn beside sibling/parent kin territories before bordering unrelated cultures, with a configurable parent-core protection radius (`Branch beside parent` vs. `Split parent into subcultures`) and optional 3rd-tier dialects.
- **Curated presets + Markov fallback**: recognizable regional subcultures (`Yamoto` → Kanto, Kansai, Tohoku, Kyushu, Ryukyu; `Hantzu` → Wu, Shu, Hakka, Min, Zhongyuan; `Guantzu`, `Elladan`, `Keltan`, `Norse`, `Shwazen`, `Angshire`, `Romian`, `Koryo`, and more), with procedural Markov naming once presets are exhausted or for custom cultures.
- **Borderland hybrid cultures**: optional creole/hybrid cultures (`origins: [cultureA, cultureB]`) along high-contact frontiers with blended colors and averaged traits.
- **Expanded regional name bases**: broader Japanese, Chinese, Cantonese, Romance, Germanic, Slavic, Celtic, Arabic/Berber, and Turkic/Mongolic dialect groupings.

### Geopolitical Kinship Mechanics
- **State expansion affinity**: lower expansion costs when expanding across kin/sibling culture provinces.
- **Cultural friction**: reduced unrest and diversity penalties among related cultures compared to unrelated foreign populations.
- **Clade-aware religions & diplomacy**: folk traditions and religion expansion respect cultural lineages, and states sharing cultural kinship receive diplomatic modifiers.

### Cultures Editor, Clade Borders & Interactive Tree
- **Distinct borders & layer mode**: thinner dashed internal borders between kin cultures, bold solid borders between unrelated clades, and a toggle between **Individual Subcultures** and **Group by Parent Clade**.
- **Cultures Editor hierarchy tools**: inline **Parent** reparenting selector, **Tree view / Group by parent** (`└─` indentation with rolled-up clade area and population), and one-click **Branch** row actions.
- **Interactive Cultures Tree**: vertically scrollable tree viewport (`#hierarchyTree_scroll`), map clade highlighting on hover, and inline **Branch**, **Merge into parent**, and **Reparent** actions.

### Provinces Editor Views, Detailed Goods & Exports
- **Four viewing modes**: switch cleanly between **General**, **Economics**, **Goods**, and **Trade**.
- **Detailed production & trade accounting**: tracks per-province GDP, per-capita wealth, rural vs. craft output, trade margin, itemized taxes, corruption, stability, per-good unit/value split (`Rural goods` vs. `Crafted goods` + resource deposits), exports, imports, net balance, and trade partners.
- **Mode-aware CSV & PDF export**:
  - **CSV Export** outputs dedicated columns and filenames tailored to whichever mode (`General`, `Economics`, `Goods`, `Trade`) is currently active (`General` stays round-trip compatible with CSV import).
  - **PDF Report Export** builds multi-page Landscape A4 PDF 1.4 reports for the selected state(s) and active view mode with zero external runtime dependencies.

See [CHANGELOG.md](CHANGELOG.md) for the complete v0.1 changelog from Baazgar's fork.

## Inherited from Baazgar's Fork & Azgaar Upstream
- **Large-scale generation (up to 500K cells)** with scaled heightmap power tables and priority-flood depression filling.
- **Seven-tier hierarchical settlements** (capitals → large ports → regional centres → market towns → large/small villages → hamlets) and multiple burgs per cell (including skyburgs).
- **WebGL GPU burg renderer** and quadtree hit-testing for smooth panning/zooming at tens of thousands of burgs.
- **Gravity maritime & hub-spoke trade routes**, globe seam wrapping across the antimeridian, and **settlemaker** burg previews with smooth zoom.
- **Paginated & customizable editors**, GeoJSON exports, JSON save/load, and map restoration/repair utilities.

Upstream documentation remains useful for core mechanics: [Azgaar FMG Wiki](https://github.com/Azgaar/Fantasy-Map-Generator/wiki) · [Data Model](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Data-model).

## Getting Started & Development

Requirements: **Node.js >= 24** (`npm` or Nix flake).

```sh
npm install       # install dependencies
npm run dev       # start Vite dev server (opens local web app)
npm run build     # type-check + production bundle (output in dist/)
npm test          # run Vitest unit tests
npm run lint      # run Biome formatter/linter
```

To also run the Electron desktop wrapper locally:

```sh
npm run electron
```

### Architecture
- `src/model/` — procedural generators (heightmap, cultures/subcultures, states, religions, economy, goods, trade)
- `src/controllers/` — editor & UI dialog controllers (`CulturesEditor`, `ProvincesEditor`, `HierarchyTree`)
- `src/services/` — IO (`.map`, CSV, JSON, SVG, zero-dependency PDF), versioning, release notes, and preview integrations
- `src/renderers/` — SVG & WebGL map layer renderers
- `docs/` — architecture documentation, wiki changelog, and release images

## Credits & Lineage
- **Upstream Creator:** [Azgaar](https://github.com/Azgaar/Fantasy-Map-Generator) — original Fantasy Map Generator, core procedural engine, UI, and documentation.
- **Parent Fork:** [Baazgar (`barrulus`)](https://github.com/barrulus/Fantasy-Map-Generator) — 500K cell scaling, hierarchical settlements, WebGL burgs, maritime/air routes, skyburgs, settlemaker integration, and TypeScript modularization.
- **This Fork (`v0.4.3`):** [Great Geopolitics Map Generator](https://github.com/FaqihMFaiz/Fantasy-Map-Generator) — maintained by Faqih Muhammad Faiz; Burgundy & Gold Globe-Compass brand identity & Imperial Parchment loading splash, Parchment/Dark/Light UI themes, floating map HUD, State Information Popup with charts and docking, geopolitical subculture clades & kinship systems, `Continents & Arcs` geography, provincial economics/goods/trade intelligence, Constitutional Politics & Global Ledgers, Hybrid Warfare & Unified Diplomacy Engine with Diplomatic Map Lenses, mode-specific CSV & PDF exports, and simulation/pipeline optimizations.

Licensed under the [MIT License](LICENSE).
