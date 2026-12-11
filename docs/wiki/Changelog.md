**[0.6.0](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.6.0) - 2026-12-11**:

![Faith Inspector — Modular Sacred Doctrines, Tenets, Theology & Holy Sites](../images/v0.6.0-faith-inspector.png)

- Living Religions Engine (`LivingReligions`, `religion-modifiers.ts`, `docs/domain/cultures-and-religions.md`): transformed faiths into dynamic geopolitical actors with 7 **Sacred Doctrine** pillars (`pluralism`, `headOfFaith`, `clergyRole`, `economicEthic`, `militancy`, `gender`, `marriage`), **Virtues & Sins** ruler trait resonance (max 3 each), **3 Sacred Tenets**, **Holy Sites** boosting pilgrimage demand & margins, `0–100%` **Faith Fervor**, Spiritual/Temporal Heads of Faith, Blessings, Excommunications, **Holy War** CBs, Sacred Seat tithe remittances, schism/reformation events, and full **Secular State Disestablishment**
- Living Theology, Procedural Creeds & Hybrid Faith Naming (`ensureReligionTheology`, `composeReligionCreed`): added 4 theological pillars (**Cosmology**, **Soteriology**, **Source of Authority**, **Sacred Domain**), procedural **Institutional Lexicon** titles/scriptures, editable **Sacred Creeds**, theology-driven **Hybrid Culture + Theology Faith Naming**, a 4-tab **Faith Inspector** dialog (`Doctrines & Tenets`, `Theology & Naming`, `Holy Sites`, `Spiritual Head & Realms`) with CSV exports, and full integration across `ReligionsEditor`, `StateOverview`, `Politics`, `Diplomacy`, `Laws`, `Taxes`, `SocialStrata`, `Output`, `Production`, and State reports
- Economy Generation & Regeneration Performance Pass (`Production`, `Trade`, `TradeRoutes`, `Output`, `Infrastructure`): enabled `reuseRoutes: true` in `Production.regenerate()`, added batch-precomputed state/province multipliers and market tool flags in `Output.getRural()` (matching `Output.ofCell()` identically), cached `BurgDay.bestOutlets` with per-market liquidity revisions, hoisted `Trade.getOutlet()` & `spendRural()` hot-loop tables, and added distance-bounded Dijkstra (`maxCost`) plus lazy flat coordinate arrays in `TradeRoutes`
- Negative Craft GDP Fix & Compact Sidebar/Inspector UI (`production-generator.ts`, `trade.ts`, `religion-inspector.ts`, `layers-tab.ts`, `index.css`): capped manufacturing plans to `Trade.getSellableRoom()`, credited self-consumed craft (`keptValue`) and inventory toward `burg.product` to eliminate zero Urban Artisan income under market gluts, fixed Faith Inspector `<select>` descender clipping, Theology tab width overflow, and creed `&amp;` escaping, and consolidated the left sidebar's 4 lens grids into one compact tabbed **Map Lenses** switcher (`Econ | Pol | Dip | Gov`) with scrollable tab content

**[0.5.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.5.3) - 2026-12-10**:

![Global Laws & Governance Ledger — Statutory Codes, Autonomy & Macro-Regions](../images/v0.5.3-global-governance-ledger.jpg)

- Governance Map Lenses & Global Laws & Governance Ledger (`GovernanceLenses`, `GovernanceLedger`): added 4 toggleable Governance overlays (**Legal Alignment**, **Provincial Autonomy**, **Macro-Regions & Governorships**, and **Admin Reach & Overextension**) across the Floating HUD, `Layers` tab, legend, tooltips, and `.map` save cleanup, plus the 4-tab **Global Laws & Governance Ledger** (**Legal Codes & Bills**, **Autonomy & Charters**, **Macro-Regions & Governors**, **Admin Reach & Integration**) with live simulation bar, CSV exports, and Landscape PDF reports
- Macro-Regions, Governors, Devolution & Subject Integration (`Regions`, `devolution.ts`): grouped provinces into configurable **Macro-Regions / Viceroyalties** with 5 regional directives, named Governors featuring traits, loyalty, and cabinet promotion, multi-cycle autonomy/admin modifiers, **Devolve into Subject** realm creation, and timed diplomatic **Subject Integration**
- Deep Politics & Government Overhaul (`regime-mechanics.ts`, `institutions.ts`, `leadership.ts`, `Politics`): gave every regime family distinct gameplay mechanics (Monarchy Crown Authority, Royal Marriages, heirs/abdication & regencies; Republic/Constitutional Head of State vs. Prime Minister/Chancellor, electoral swings & Emergency Dictatorship; Theocracy Religious Fervor, Conclaves & Inquisitions; Military Junta Officer Corps Cohesion & Martial Decrees; Tribal Confederation loyalty, Kurultai succession & Sedentarization), upgraded Cabinet Ministers with traits, loyalty, scandals & actions (`Dismiss`/`Purge`/`Disinherit`), recorded Ruler & PM Chronicle history, expanded Estate Privileges to 24 total (max 2/estate, 6 total), and added 5 treasury-funded **State Institutions**
- Deep Economy–Fiscal–Market Overhaul & Food Stress Rebalance (`trade.ts`, `production-generator.ts`, `taxes.ts`, `state-orders.ts`, `simulation.ts`, `social-strata.ts`, `policy-preview.ts`): standardized 1-day rates against coherent `30d`/`360d` calendar units (`DAYS_PER_MONTH`, `ANNUAL_GDP_DAYS`), added cash-backed market `liquidity`, `2.2×` glut absorption caps, calmer `PRICE_CURVE = 1.4` (`0.15×–3.5×` bounds), perishable vs. durable stock carryover (`0.35`/`0.70`), multi-commodity wholesale arbitrage, persistent `burg.workingCapital`, smooth workforce scaling above `MAX_WORKERS`, wage-driven internal rural↔urban migration, reconciled `institutionSpent` + wartime `armyPayroll` + single-counted `seigniorage`, proactive AI fiscal autopilot (respecting `state.lock`), ambient food rebalancing, and reconciled UI ledgers & What-If previews
- War & Coalition Overhaul (`diplomacy.ts`, `states-generator.ts`): capped initial generated war allies (`MAX_INITIAL_WAR_ALLIES = 2`), switched bipartite war backfilling to connected components, scaled `Target Infamy` by geographic distance (`0` while `"Unknown"`), bounded regional coalitions (`MAX_COALITION_MEMBERS = 8`, `COALITION_STRENGTH_CAP_MULT = 2.0`), added `previewWarSides()`, excluded `trade_confederation` from automatic offensive war calls, and added rational AI war strength/cost evaluation

**[0.5.1](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.5.1) - 2026-12-08**:

![State Information Regions Tab — Provincial Status, Autonomy & Special Charters](../images/v0.5.1-autonomy-and-charters.jpg)

- Multi-Tier Provincial Autonomy & Special Charters (`Autonomy`, `StateOverview`): replaced binary provincial autonomy with 5 status tiers (**Crown Core**, **Integrated Province**, **Free City / Urban Charter**, **Frontier March**, **Autonomous Territory**) and 5 special charters (**Free Port**, **Tax Writ**, **Local Diet**, **Martial Law**, **Dev Grant**, max 2 per province) featuring dynamic `0–100%` autonomy drift, `-20%` / `+20%` step controls, legacy `autonomousProvinces` backfill, a dedicated **Regions → Autonomy & Charters** subtab, **Regions → General** status column, **Politics → Unrest** status pills, and **CSV** & Landscape **PDF Report** exports
- Cross-System Autonomy Integration: wired provincial sprawl weights into Admin Capacity (`Politics`), tax retention multipliers into `Taxes` efficiency, rural/craft output and cell development multipliers into `Output` / `Production` / `EconomySimulation`, `Dev Grant` expansion discounts, and `Frontier March` / `Martial Law` occupation resistance into `Warfare`
- Autonomous Regional Prospecting & Goods Expansion (`state-investment.ts`, `Goods`): lets solvent states autonomously spend treasury reserves during simulation to survey uncharted deposits and upgrade provincial `industrialTier` (Lv.1–3), using cached distribution evaluators and deterministic `rng`
- Dynamic Military Recruitment (`military-recruitment.ts`): lets depleted or wartime states reinforce regiments and raise new land units or coastal fleets during simulation based on population manpower caps, `military_service` laws, and consumed + market-stocked war armaments (`Arms`, `Artillery`, `Boats`, etc.), with peasant `levies` fallback and live `military` layer redraws
- Architecture & Engineering Docs: added the project-wide [Software Development Document](../software-development-document.md) and **Simulation Development Methodology** section in [CONTRIBUTING.md](../../CONTRIBUTING.md)

**[0.5.0](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.5.0) - 2026-12-08**:

![State Information Laws Tab — 12-Category Statutory Code & Legislative Bills](../images/v0.5.0-statutory-laws-tab.jpg)

- 12-Category Statutory Law Code & Multi-Cycle Legislative Bills: added 3 pillars (**Governance & Rights**, **Economy & Labor**, **Society & Order**) across 12 categories (`legal_system`, `bureaucracy`, `press_speech`, `citizenship`, `labor_land`, `taxation`, `welfare`, `migration`, `church_state`, `education`, `policing`, `military_service`) with bidirectional `citizenship` ↔ `culturalPolicy` sync, Estate & parliamentary bill voting, `Compromise` / `Push Through` / `Abandon` actions, 3-stall collapse, `Reform / Bill Mode` vs. `Instant Sandbox`, `Allow AI Law Reforms`, a dedicated 9th **Laws** tab in **State Information**, and **CSV** & **PDF Report** exports (plus `docs/domain/laws-and-autonomy.md` specification for `v0.5.0`–`v0.5.3`)
- Deep Politics Integration: blended seat-weighted Parliament coalition voting (70/30) with snap-election risk when bypassing coalitions, Cabinet competence bonuses (`chancellor`, `treasurer`, `marshal`, `envoy`), Ruler trait synergies & soft blocks, Constitutional guardrails, Estate **Reform Demands** with `policing`-scaled suppression & unrest drivers, Constitutional Crisis triggers on repeated forced passage, and **Statutory Laws** attribution inside the **Politics** tab & exports
- Deep Economy Integration: tied `taxation` statutes to per-channel multipliers & graduated wealth levies, `welfare` statutes to treasury poor relief transfers (`welfareSpent`) & `stapleAffordability` floors, `labor_land` & `taxation` to Social Strata Gini inequality, `welfare` + `policing` to blight/strike shock mitigation, `migration` + `citizenship` to cross-border migration & war-refugee development flow (`lastMigrationNet`), `education` to provincial `Expand` discounts, **Economic Doctrine Alignment** synergies/warnings, and commercial law bonuses on trade pacts & `trade_confederation` blocs
- Deep Diplomacy Integration: tied bilateral law ideology (`getLawIdeologicalOpinion()`) to Power Bloc cohesion, treaty alignment bonuses, and `-40%` Abolitionist/Ideological `regime_change` war infamy; connected Overlord `citizenship` laws to subject Liberty Desire with **Press Law** subject harmonization & passive subject drift; expanded `forcedRegimeChange` peace terms to impose signature victor statutes; and intensified `separatist_crisis` tension & kin Great Power backing against `core_exclusivity`

**[0.4.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.4.3) - 2026-12-07**:

![Diplomatic Map Lens — Active Wars, Occupied Provinces & Front Arcs](../images/v0.4.3-diplomatic-wars-lens.jpg)

- Diplomatic Map Lenses: added 4 toggleable lenses (**Power Blocs & Spheres**, **Great Powers, Infamy & Coalitions**, **Active Wars & Fronts** with war-front arcs & occupation fills, and **Bilateral Opinion** with focus-realm selector) integrated into the Floating Map HUD, `Layers` panel, legend, tooltips, and `.map` save cleanup
- Global Diplomacy Ledger, History & Unit/Personnel Casualties: added the 6-tab **Global Diplomacy Ledger** with full **CSV** & Landscape **PDF Report** exports across ledgers, persistent **War & Conquest History** and **Great Power Congress & Crisis History** records, **units + crewed personnel** casualty tracking (with naval clashes & per-unit breakdowns), and fixed **State Overview → Diplomacy** bottom scroll clipping
- Unified Diplomacy Relations & Editor Sync: fixed `"Suzerain"` / `"Vassal"` directionality for multi-subject overlordship, added smart `SubjectTier` & formal `"Ally"` treaty backfilling, synced non-tributary subjects into overlord `Hegemonic Sphere` blocs with liberty-desire cohesion drag, enforced relation-tier gating (`Unknown`, `Rival`, `Suspicion`, `Friendly`, `Ally`), and added **Establish Contact**, opinion-driven stance drift, and `DiplomacyEditor` → `worldDiplomacy` sync
- Stage-by-Stage Loading, Live Simulation Overlay & Performance: added step-by-step map generation progress across all map sizes, live cycle/phase `#simProgressOverlay` progress (`stepAsync()`) across all 4 simulation UIs, `WarTickContext` & feature-bucketed front deployment in `warfare.ts` / `military-generator.ts`, and `Diplomacy.withBatchCache()` memoization

**[0.4.2](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.4.2) - 2026-12-03**:

![State Information Diplomacy Tab — Active Wars & Peace Negotiation](../images/v0.4.2-active-wars-and-peace-negotiation.jpg)

- Hybrid Warfare Engine & Peace Treaties: added 8 `Casus Belli` war justifications, structured active war trackers (`warscore`, occupied provinces, battle counts, and casualties), regiment marches & skirmishes with `War Exhaustion` driving provincial unrest, opt-in `Allow AI Wars` & `Allow Border Changes` rules, and atomic province ceding & truce settlement via `Sign Peace` (`Victor's Terms`, `White Peace`, `War Reparations`, `Cede Occupied Provinces`, `Enforce Subjugation`)
- Great Power Crises & International Congresses: added flashpoint crises (`Separatist Crisis`, `Succession Crisis`, `Border Flashpoint`, `Coalition Ultimatum`) with automatic Great Power siding, escalating `0–100%` tension bars, and `Compromise`, `Back Down`, or `Escalate War` congress resolution
- Upgraded Diplomacy Tab, Simulation Toggles & Reports: added **Active Wars & Peace Negotiation** and **Great Power Crises & Congresses** panels inside **State Information → Diplomacy**, exposed `Allow AI Wars` and `Allow Border Changes` toggles across the Diplomatic Action Desk, **Global Political Ledger**, and **Simulation Overview**, and extended Diplomacy **PDF** exports with Active Wars and Diplomatic Crises tables
- Multi-Cycle Simulation Performance Overhaul: eliminated redundant mid-step cache invalidations inside `EconomySimulation`, added route fingerprint caching & shared Dijkstra shortest-path trees across `TradeRoutes` and `TradeTraffic`, introduced single-pass cell indexing for `Politics`/`Unrest` and single-pass `Accounts.getTrade()`, and optimized hot loops across `Production`, `Output`, `Prosperity`, `SocialStrata`, and `EconomicShocks`

**[0.4.1](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.4.1) - 2026-12-03**:

![State Information Diplomacy Tab — Power Blocs, Subjects & Liberty Desire](../images/v0.4.1-power-blocs-and-subjects.jpg)

- 5-Tier Subject System & Liberty Desire: added **Tributary**, **Vassal**, **Protectorate** (auto preferential trade), **March** (tribute-exempt frontier bonus), and **Personal Union** (shared dynasty sync) subject tiers synced cleanly with upstream `"Vassal"` / `"Suzerain"` relations, itemized `0–100%` **Liberty Desire** breakdowns (`Rebellious >= 65%`), foreign **Support Independence** actions, overlord tribute transfers inside `EconomySimulation`, and release/independence wars
- Royal Marriages & Dynastic Succession Claims: added **Royal Marriage** treaties (`+18` opinion, `+10` trust) and **Claim Throne** actions uniting monarchies when shared houses or active succession crises open the door to an enforced Personal Union
- Multilateral Power Blocs & Anti-Hegemonic Coalitions: seeded Great Power defensive/hegemonic/commercial blocs (`Defensive League`, `Military Entente`, `Hegemonic Sphere`, `Trade Confederation`, `Anti-Hegemonic Coalition`), added founding/joining/leaving/dissolving controls, automatic coalition mobilization against `Infamy >= 45` realms, and `States.regenerate()` remapping for locked-state treaties & blocs
- Horizontal Diplomacy KPI Strip & Extended Exports: fixed Diplomacy KPI cards into horizontal `.so-cards` styling, added interactive **Power Blocs** and **Subjects & Dynastic Claims** panels inside **State Information → Diplomacy**, and extended Diplomacy **CSV** (`Subject Tier`, `Bloc`) and **PDF** (`Great Power & Bloc`, `Subjects & Vassals` table) reports

**[0.4](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.4) - 2026-12-03**:

![State Information Diplomacy Tab — Great Power Rank & Diplomatic Action Desk](../images/v0.4-diplomacy-and-action-desk.png)

- Diplomacy & International Relations Engine: added deterministic **Great Power Rankings** (`0–100` composite power score and top Great Power status), an itemized **Bilateral Opinion & Trust** breakdown (`-100..+100` across stance, treaties, customs unions/trade pacts, shared dynasties, cultural kinship, faith, regime affinity, border friction, infamy, and common rivals), 7 structured treaty types (**Defensive Pact**, **Offensive Alliance**, **Non-Aggression Pact**, **Military Access**, **Guarantee Independence**, **War Reparations**, **Formal Truce**), **Simulation Mode** vs. **Instant Sandbox** treaty signing, simulation-tick infamy/war exhaustion decay & reparations transfers, and non-destructive `.map` backfill
- Upgraded State Diplomacy Tab & Exports: rebuilt **State Information → Diplomacy** with KPI cards (**Great Power Rank**, **Diplomatic Slots**, **Infamy & Aggression**, **War Exhaustion**), an interactive **Diplomatic Action Desk** showing live AI acceptance drivers, an **Active Treaties** register with `Break` actions, `Opinion` & `Treaties` columns, a **Recent Diplomatic Chronicle**, and expanded **CSV** / **PDF** reports
- Market Scaling & International Trade Spheres: replaced raw `burgs^-0.6` market shrinkage with logarithmic high-burg dampening, a regional spacing floor, and a configurable **Market scale** slider (Options & Economy Regeneration) so 1,000+ burg maps keep true multi-province & international markets; changed cross-border & sea-landing tariffs to one-time crossing penalties (`0` inside Customs Unions, low for Allies/Free Trade, blocked on Enemies/Sanctions); and added hub gravity plus road, river, and sea-route corridor discounts
- Goods Production Overhaul & Provincial Investments: scaled deposits with map size & a **Resource abundance** slider while capping vein cluster streaks across regions, let mountain/frontier mines inherit regional market center & capital development, added ambient coastal/river **Fish** and highland/mountain **Stone**, raised `DEPOSIT_MAX_POPULATION` (`20`), `MAX_WORKERS` (`600`), and `MAX_DEPOSIT_VALUE` (`350`), and added **Prospect** & **Expand** (`industrialTier` Lv.1–3, `+15%` per tier) buttons under **State Information → Regions → Goods**

**[0.3.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.3.3) - 2026-12-03**:

![Global Political Ledger — Regimes, Legitimacy, Dynasties & Crises](../images/v0.3.3-global-political-ledger.jpg)

- 4 Toggleable Political Map Lenses: added **Government Regimes**, **Stability & Unrest Heatmap**, **Legitimacy & Control** (`By State` / `By Province`), and **Dominant Factions** (`By Estate` / `By Party`) to the Floating Map HUD, **Layers** panel, interactive legend, and map hover tooltips, with mutual choropleth exclusion alongside Economic Lenses and clean `#politicalLensFill` stripping on `.map` saves
- Global Political Ledger Dialog: added a searchable, sortable 6-tab world governance command center (**Regimes & Legitimacy**, **Factions & Parliaments**, **Dynasties & Rulers** with multi-state shared house groupings, **Crises & Unrest** with inline `Concede` and map-zoom `Suppress` actions, **Political Log**, and **Trends** with 4 SVG sparklines), unified `+1 Mo / +1 Yr / +5 Yr / Reset / Auto-roll Shocks / Allow Secessions` controls, and direct **CSV** & Landscape **PDF Report** exports
- World Political Trends & Polish: recorded 24-cycle `worldHistory` metrics inside `Politics.advanceCycle()`, registered `Global Political Ledger` across Tools, HUD, and Omnibar, ensured clean `#dialogs` container mounting in `PoliticalLedger.open()`, and added test suites across `political-lenses-data`, `political-ledger`, and `map-hud`

**[0.3.2](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.3.2) - 2026-12-03**:

![Cultural Integration Policy & Provincial Unrest](../images/v0.3.2-cultural-policy-and-provincial-unrest.jpg)

- Cultural Integration Policy & Provincial Unrest / Separatism: added `Pluralist Tolerance`, `Kin-Preference` (`Cultures.getKinship` clades), and `Cultural Assimilation` (with slow cell culture conversion), plus a sortable per-province `0–100` Unrest & Separatism table in **State Information** (`Politics` tab) featuring map zoom links, `Core` / `Autonomous` charter toggles, and `Suppress` actions
- Multi-Cycle Political Crises & Opt-In Breakaway Secessions: added `Bread Riots & Jacquerie`, `Burgher & Guild Uprising`, `Military Coup`, and `Constitutional Revolution` with `Concede & Stabilize`, alongside an opt-in `Allow Secessions` toggle (in Global Economic Ledger & Simulation Overview) founding breakaway states via `States.found()` with live map redraws at `100%` separatism
- Economy–Politics–States Integration: wired `taxEfficiency` into `Taxes.collect()`, `courtCostMultiplier` into `StateOrders.getProvision()`, `activeCrisis.outputPenalty` into rural/urban `Output` & `Production`, breakaway fiscal/reserve initialization, `States.setForm()` → constitution sync, political borrowing-rate spreads & Economic Ledger `"Political Crisis"` status, Estate & crisis warnings in `StateBudgetEditor` Policy Preview, and `25%` shared-dynasty / `10%` same-regime tariff & export-duty discounts
- Reports & Verification: extended `Politics` **CSV** and Portrait **PDF** exports with Cultural Policy, Active Crisis, and Provincial Unrest tables, backed by `unrest.test.ts` and `integration.test.ts`

**[0.3.1](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.3.1) - 2026-12-03**:

![Head of State, Shared Dynasties, Succession & 4-Slot Cabinet Ministers](../images/v0.3.1-rulers-dynasties-and-cabinet.jpg)

- Head of State, Ruler Traits & Shared Cross-State Dynasties: generated culture-named rulers, titles, heirs, and 10 mechanical traits (`Reformer`, `Mercantile`, `Pious`, `Martial Commander`, `Austere Miser`, `Beloved Sovereign`, `Scholar-Administrator`, `Venal & Corrupt`, `Just Arbiter`, `Ambitious Autocrat`) with cross-state dynasty seeding across kin/allied realms (`Cultures.getKinship`) and clickable **Shared House** links in **State Information** (`Main` & `Politics` tabs)
- 4-Slot Cabinet & Estate Appointments: added **Chancellor**, **Grand Treasurer**, **Lord Marshal**, and **High Cleric / Envoy** offices with `1–5` star competence ratings and inline Estate appointment dropdowns — boosting each appointed Estate's Clout (`+4`) & Approval (`+6`) while scaling Administrative Capacity, Tax Efficiency, Corruption, Military approval, and Remoteness friction
- Succession Laws, Term Elections, Regencies & Succession Crises: added 7 selectable succession/mandate laws (`Primogeniture`, `Elective Crown`, `House Seniority`, `Open / Steppe Succession`, `Term-Limited Elections`, `Sacred Conclave`, `Marshal Appointment`) wired into the unified multi-cycle simulation clock (`Politics.advanceCycle()`), driving ruler/heir aging, minister retirement, 4-year electoral cycles, child regency councils (graduating at age 16), mortality successions, succession crises, and a per-state political event log
- Upgraded Reports & Non-Destructive Backfill: extended `Politics` **CSV** and Portrait **PDF** reports with Head of State, traits, dynasty ties, succession law, active crises, and the 4-slot Cabinet table, and updated `Politics.backfillDefaults()` to upgrade `v0.3.0` and pre-`0.3` `.map` saves cleanly

**[0.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.3) - 2026-12-02**:

![State Information Politics Tab — Modular Constitution, Estates & Legitimacy](../images/v0.3-politics-constitution-and-estates.jpg)

- Modular Constitution Builder & Emergent Regimes: added 5 independent constitutional pillars (`Executive`, `Legislature`, `Judiciary`, `Franchise`, and `State Structure`) that synthesize ~15+ emergent regimes (*Constitutional Monarchy*, *Royal Autocracy*, *Merchant Republic*, *Federal Parliamentary Republic*, *Theocratic Autocracy*, *Military Stratocracy*, *Tribal Confederacy*, etc.), sync automatically with `state.form`, and support both **Reform Mode** (transition turmoil that decays over simulated months) and **Instant Edit** worldbuilder mode
- Two-Layer Internal Politics (6 Economic Estates & Ideological Parties): linked 6 Estates (**Nobility & Landowners**, **Merchants & Industrialists**, **Clergy & Temple Hierarchy**, **Officer Corps & Military**, **Artisans & Urban Labor**, and **Peasantry & Rural Commons**) directly to `v0.2` social strata, taxes, economic doctrines, inflation, and staple affordability with toggleable **Privilege Charters**; states with elected legislatures (`Parliamentary Chamber` or `Oligarchic Senate`) assemble 6 ideological Political Parties into a 100-seat semicircular **SVG Parliament Hemicycle** with Ruling Coalition vs. Opposition breakdowns
- Legitimacy & Administrative Capacity / Overextension: added regime-specific **Legitimacy** (`0–100`) wired directly into `Stability` (`StabilityOverview` & `StateOverview`), and **Administrative Capacity vs. Empire Sprawl** driving overextension corruption and remoteness scaling
- New `Politics` Tab in `StateOverview`, What-If Reform Preview & Exports: upgraded **State Information** to an 8-tab dossier featuring live What-If delta badges (`Legitimacy`, `Stability`, `Corruption`, `Tax Yield`, `Avg Approval`, `Admin Ratio`), direct **CSV** and structured **Political & Constitutional Report PDF** exports, and non-destructive `Politics.backfillDefaults()` migration for pre-`0.3` `.map` saves

**[0.2.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.2.3) - 2026-12-02**:

![Economic Map Lens — GDP / Wealth per Capita Choropleth](../images/v0.2.3-gdp-per-capita-lens.jpg)

![Economic Map Lens — Trade Spheres & Dependency](../images/v0.2.3-trade-spheres-lens.jpg)

![Global Economic Ledger & Simulation — Economic Spheres & Banking Hubs](../images/v0.2.3-global-economic-ledger.jpg)

- Economic Map Lenses (4 Toggleable Overlays): added **GDP / Wealth per Capita** (Province/State), composable **Directional Trade-Flow Arrows & Chokepoints** (curved arcs scaled by value and colored by top exported good), **Trade Spheres & Dependency** (Great Power trade & sovereign debt dominance), and **Price Stress & Shortages** (`All` / `Food` / `Fuel` / `Military`) overlays to the Floating Map HUD, **Layers** panel, interactive floating legend, and cell/vector map tooltips
- Global Economic Ledger & Unified Simulation Dialog: added a searchable, sortable **Global Economic Ledger & Simulation** dialog with 6 tabs (**States**, **Economic Spheres** with **Global Banking Hubs**, **Top 20 Burgs**, **Top 20 Markets**, **Shocks**, and **Trends**), integrated `+1 Mo` / `+1 Yr` / `+5 Yr` / `Reset` / `Auto-roll Shocks` controls, and direct **CSV** & Landscape **PDF Report** exports across all tabs
- What-If Policy Preview & Exports: added live projected delta badges (`Treasury`, `Prosperity`, `Trade Balance`, `Inflation`, `Stability`) before committing tax, tariff, minting, subsidy, or doctrine edits in `StateBudgetEditor`, plus **CSV** & Portrait **PDF** policy proposal exports
- Demographic & Development Drift, Sovereign Debt Restructuring & Debt-Leverage Spheres: added multi-year prosperity/shock-driven cell development and population growth (naturally unlocking dormant `Saltpeter`/`Coal`/`Oil` deposits), sticky foreign creditors with war debt repudiation, automatic sovereign debt restructuring (`-45%` principal haircut + decaying credit spread penalty) after prolonged default, and Banking Hub foreign-debt leverage inside `TradeDependency` and Economic Spheres
- Economy Correctness & Save Fixes: stripped transient `#economicLensFill` and `#economicLensFlows` layers from `.map` saves, preserved State `0` unions/shocks/sim clock with locked-state ID remapping across `States.regenerate()`, included mid-run Land Tax, Transit Tolls, and Minting Seigniorage in `StateOrders` spending (with a `0.75×` `fiscalCrisis` cap), fixed geometric inflation compounding in EMA market prices, and deflated `Price Stress` ratios against inflation

**[0.2.2](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.2.2) - 2026-12-02**:

![Treasury Reserves, Debt & Monetary Health Sparklines](../images/v0.2.2-treasury-reserves-and-sparklines.png)

![Multi-Cycle Economy Simulation & Global Banking Hubs](../images/v0.2.2-multi-cycle-simulation-and-banking-hubs.png)

- Multi-Cycle Simulation, Treasury Reserves, Sovereign Debt & Banking Hubs: added optional time-stepped simulation (`Simulate Month`, `Simulate Year`, `Simulate 5 Years`) alongside instant 1-day recalculation, tracking cumulative `treasuryReserve`, sovereign `debt`, risk-scaled interest rates, domestic/foreign lending from emergent **Global Banking Hubs**, **Fiscal Crisis / Default** austerity penalties (military readiness & stability), and last-24-cycle historical snapshots with inline SVG sparklines (`GDP`, `Treasury Reserve`, `Trade Balance`, `Inflation`, `Prosperity`) inside each state's **State Information** panel
- Persistent Stockpiles, Price Momentum & Monetary Inflation: carried over damped market inventories (`25%`) with EMA price smoothing (`α = 0.55`, fixed carryover double-counting so multi-year GDP/prices stay stable), added a **Minting / Debasement** lever in the **State Budget Editor** (`0%–50%`), organic AI emergency minting for sustained deficit states, and dynamic domestic **Inflation** that erodes real wages, prosperity, and export competitiveness
- Economic Shocks & Dynamic World Events: added 6 regional/global shock types (`Harvest Blight`, `Bumper Harvest`, `Mineral Rush`, `Maritime Piracy` suppressed by naval regiments, `Trade Fair`, and `Plague / Guild Strike`) with `Auto-roll Shocks` enabled by default, manual shock triggers, and event history in the redesigned responsive **Multi-Cycle Economy Simulation & World Shocks** dialog
- Structured State Report PDF Exports: upgraded all 7 **State Information** PDF exports (`Main`, `Demographics`, `Economic`, `Geographical`, `Diplomacy`, `Military`, and `Regions` / `Burgs`) from plain data tables into publication-style State Reports with state-color mastheads, executive summaries, KPI cards, proportional bars, vector sparklines, callouts, and paginated tables
- `Continents & Arcs` Cultural Geography & Expanded Namebases: excluded Native American and Sub-Saharan cultures by default on the `Continents & Arcs` template, assigned East Asian cultures to the Eastern Continent with Eastern Island priority for `Yamoto` and its subcultures, placed European cultures on the Western Continent, spawned `Slovan` (North) and Middle Eastern (South) cultures on middle lands (both bridges and disconnected islands), and substantially expanded the **Romian** (`Roman`) and **Shwazen** (`German`) namebases

**[0.2.1](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.2.1) - 2026-12-02**:

![Great Geopolitics Map Generator v0.2.1 — Social Strata, Staple Affordability & Tiered Production Methods](../images/v0.2.1-social-strata-and-production-methods.png)

- Development-Tiered Production Methods & Industrialization Arc: added development-unlocked crafting tiers across core industries (`Handloom` → `Watermill Loom` with river bonus → `Steam Textile Mill`, `Charcoal Forge` → `Blast Furnace` → `Industrial Arsenal`, etc.) and agrarian farming tiers (`Subsistence`, `Iron Tools`, `Mechanized`, boosted when markets stock `Tools` or `Coal`)
- 4-Class Social Strata & Calibrated Staple Affordability: modeled `Rural Peasantry`, `Urban Laborers & Artisans`, `Merchants & Burghers`, and `Elites & Nobility` across demand profiles, wages, Gini inequality, and banking liquidity; calibrated staple affordability with subsistence-adjusted rural vs. cash urban food burden, actual rural poll tax, market-door pricing (`margin` + `salesTax`), stocked-food & multi-market averaging, and Stability penalties below `70%` affordability and above `0.35` Gini
- Resource Discovery Thresholds & Dormant Deposits: gated late-era minerals (`Saltpeter` at Dev `21+`, `Coal` at Dev `36+`, `Oil` at Dev `55+`) with dimmed map markers, explicit dormant deposit hover tooltips, editor controls, and non-destructive backfill when loading pre-0.2.1 saves
- Full-Tab State Overview CSV & PDF Exports: added direct CSV and multi-page Landscape A4 PDF export across all 7 State Information tabs (`Main`, `Demographics`, `Economic`, `Regions` including `Burgs` PDF, `Geographical`, `Diplomacy`, and `Military`)
- Regeneration, Population Sync & Cache Fixes: fixed `Tools → Regenerate` behavior for Military, Economy, and Ice; unified live state population and crewed military totals between Military Overview and State Overview; fixed cache invalidation across diplomacy/war edits, trade pacts/tariffs/export duties, market relocation, route edits, and hover tooltips

**[0.2](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.2) - 2026-11-30**:

![Great Geopolitics Map Generator v0.2 — Infrastructure Impact & Economic Doctrine Policy](../images/v0.2-infrastructure-and-economic-policy.jpg)
![Great Geopolitics Map Generator v0.2 — Trade Dependency, Economic Leverage & Controlled Chokepoints](../images/v0.2-trade-dependency-and-chokepoints.jpg)

- The Economy Update — Economic Doctrines & Expanded Fiscal Policy: added 5 state doctrines (`Agrarian`, `Mercantilist`, `Free Trade`, `Guild`, and `Dirigiste`) plus interactive **Land Tax**, **Export Duty**, and **Sector Subsidies** (`Rural`, `Craft`, `Trade`) in `StateBudgetEditor`
- Geopolitical Trade Diplomacy & Customs Unions: create **Customs Unions** with common external tariffs, sign bilateral **Free Trade** / **Preferential** pacts, impose **Embargoes** / **Sanctions**, and levy **Transit Tolls** in the new `Trade Blocs` overview dialog
- Strategic Chokepoints: automatically identify and rank high-traffic maritime straits, mountain passes, river crossings, port hubs, and border gates with map locate buttons and toll revenue accounting
- Infrastructure Economic Transformation: funded infrastructure boosts rural produce (`+14%`–`+20%` with road/river connectivity), urban craft output (`+16%` + civic plaza/port/citadel synergy), and cuts road/trail carriage and port loading costs
- Trade Dependency & Economic Leverage Index: score each state (`0–100`, `Autarkic` to `Dependent`) by Trade/GDP exposure, partner concentration, and critical food/military/construction/utility imports with partner `Leverage Score` rankings
- UI Fix: fixed State Information popup and docked dialogs so they collapse cleanly when minimized

**[0.1.3a](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.1.3a) - 2026-11-29**:

- Brand Emblem & App Icons: replaced upstream heightmap icons with the **Burgundy & Gold Globe-Compass** emblem (`logo.svg`) across browser favicons, maskable PWA icons, and the Electron desktop icon
- Imperial Parchment Loading Splash: replaced the upstream blue compass splash screen with a warm **Imperial Parchment** vignette, centered sepia rhumb lines, rotating astrolabe meridian globe emblem, and burgundy-gold loading bar
- Roadmap & README Refresh: featured the new app emblem and full `v0.1`–`v0.9` geopolitical simulation roadmap in `README.md`

**[0.1.3](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.1.3) - 2026-11-29**:

![Great Geopolitics Map Generator v0.1.3 — Imperial Parchment Theme & Floating Map HUD](../images/v0.1.3-parchment-ui-and-hud.jpg)
![Great Geopolitics Map Generator v0.1.3 — State Information Popup Charts & Sortable Tables](../images/v0.1.3-state-overview-charts.jpg)

- The UI Update — Imperial Parchment Default & UI Themes: added **Imperial Parchment** (new default), **Atlas Light**, and **Grand Strategy Dark** themes with modernized glass panels, refined typography, and tabular numerals
- Floating Geopolitical Map HUD: added a collapsible top pill toolbar with quick layer toggles (`States`, `Provinces`, `Cultures`, `Religions`, `Markets`, `Military`), Omnibar `Search`, `Reset` zoom, and one-click theme cycling
- Tactile Controls, Layers & Skeuomorphic Sliders: added subtle curved tactile buttons, clear outset (off) vs. high-contrast inset (on) Layers & View Mode toggles, clean bottom action strip, engraved inset divider notches across lists/tables, and skeuomorphic grooved/dimpled sliders
- Elevated State Information Popup & Editor Tables: added zero-dependency SVG donut charts (Cultures, Religions, Biomes, Force Composition), clickable sortable headers across all tables, Prev/Next/dropdown state switching, dockable right-side inspector mode, readable high-contrast relation badges (`Suzerain`, `Ally`, `Rival`, `Enemy`), and sticky theme-aware Editor tables

**[0.1.2](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.1.2) - 2026-11-28**:

![Great Geopolitics Map Generator v0.1.2 — State Information Popup](../images/v0.1.2-state-information-popup.jpg)

- State Information Popup: click any state on the map (with the States layer enabled) or the new ledger icon in States Editor to inspect a scrollable 7-tab state dossier
- Main & Demographics: view coat of arms/flag, government form, population, area, majority culture & religion, and searchable culture/religion breakdowns with prevailed region counts
- Economic & Regions: revamped economy & policy view (prosperity, goods, trade, markets, taxes & budget), multi-mode Province subtabs (`General`, `Economics`, `Goods`, `Trade`) with CSV/PDF export, plus a new `Burgs` industry and trade view
- Geographical, Diplomacy & Military: inspect biomes (area/%), coastline length, climate, elevation, rivers, diplomatic relations with kinship & filter pills, and unit composition/stationed regiments — all with search bars

**[0.1.1](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.1.1) - 2026-11-28**:

- Governance & License: updated `LICENSE` (2026 Faqih Muhammad Faiz), `CODE_OF_CONDUCT.md`, and `CONTRIBUTING.md` for Great Geopolitics Map Generator with lineage credits to Baazgar and Azgaar
- About & Update Dialogs: refreshed About tab, About popup, and Release Notes popup for this fork (removed upstream Patreon/Ukraine/share widgets and added an About tab Changelog button)
- Update Popup: changelog popup now opens automatically on every new major, minor, or patch update launch

**[0.1.0](https://github.com/FaqihMFaiz/Fantasy-Map-Generator/releases/tag/v0.1.0) - 2026-11-27**:

![Great Geopolitics Map Generator v0.1 — Cultures Editor & Interactive Cultures Tree](../images/v0.1-cultures-tree-and-editor.jpg)
![Great Geopolitics Map Generator v0.1 — Provinces Editor Economics View](../images/v0.1-provinces-editor-economics.jpg)

- Rebranded project to **Great Geopolitics Map Generator** v0.1 (fork of [Baazgar's Fantasy Map Generator](https://github.com/barrulus/Fantasy-Map-Generator), forked from [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator)) while preserving `.map` v1.157.0 compatibility
- Added the curved `Arc` heightmap primitive and new `Continents & Arcs` template (Afro-Eurasian land bridge, Greek-like peninsula, Scandinavian-like fjords, varied random islands, and guaranteed core Eurasian/East Asian/Mediterranean cultures with subcultures)
- Added procedural & curated subculture branching, 3rd-tier dialects, parent-core protection, borderland Creole hybrids, regional name-base families (including expanded Japanese, Chinese, Cantonese, and regional families), and fixed regional state titles
- Enabled kin-clustered subculture spawning by default, locked origin remapping on regenerate, and child promotion to grandparent on culture removal
- Added clade-aware geopolitical mechanics across state expansion affinity, reduced kinship cultural diversity penalties, clade-aware religion expansion & folk traditions, and diplomacy kinship modifiers
- Upgraded Cultures rendering (dashed kin borders vs. solid clade borders and Individual vs. Clade view mode), Cultures Editor (Parent selector, Tree view with rolled-up clade stats, inline Branch action), and interactive Cultures Tree (clade hover highlights, Branch/Merge/Reparent actions, and vertical scroll viewport)
- Upgraded Provinces Editor with `General`, `Economics`, `Goods`, and `Trade` views, detailed rural vs. crafted goods accounting, inter-province trade accounting, mode-specific CSV downloads, and multi-page PDF report export
- Optimized Provinces Editor rendering/sorting/search, rural goods streaming, heightmap `addArc` scratch buffers, subculture eligibility tracking, PDF generation, and Culture Tree scrolling

## Bazgaars upstream sync — 2026-11-10

- Updated to upstream v1.157.0 and its latest fixes, including the economy and development rework.
- Preserved fork skyburgs, air travel, settlement tiers, trade routes, previews and map controls. Multiple skyburgs can still share a cell with a ground settlement.
- Retired megalopolis composite icons, labels and pooled economies; each burg remains independent.

_The current stable version is available [here](https://azgaar.github.io/Fantasy-Map-Generator)._

Notable user-facing changes to the project should be documented in this file. The purpose of a changelog entry is to document only the noteworthy difference and communicate it clearly to end users. Keep the updates very short (oneliners) and simple.

Compatible `.gz` and `.map` files from `v0.70.0` onward are checked and auto-updated when loaded. Maps older than `v0.70.0` are considered ancient and require the matching old Generator version. To use an old version click on a link to download an archive. Unzip all files and [run the Tool locally](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Run-FMG-locally).

For older maps use the [old version](https://azgaar.github.io/Fantasy-Map-Generator-old).

Check out [Dev board](https://github.com/users/Azgaar/projects/3/views/1?sumFields=&hideItemsCount=true) to see what is planned.

# Current version

Current version of the Fantasy Map Generator is the latest `master` branch. You can download it here: https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/heads/master.zip. Also see [the wiki](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Q&A#can-i-use-the-generator-offline).

**[1.157.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.157.0) - 2026-11-09**:

- Development: technology level of every cell
- Zones and markers driven by the economy
- Economy: prices follow demand and supply
- Economy: most developed burgs trade first
- Economy: prosperity of burgs, provinces and states
- Economy: state budgets, corruption and stability
- Economy: state and province overview
- Economy: army strength depends on upkeep
- Goods: your goods carry over to new maps
- Trade: traffic sublayer
- Military: regiments moved to frontlines
- Rivers: tributaries bend gently into the downstream flow
- River style groups: regular, frozen, dry, lava and custom
- Emblems: Armoria pictures in older maps become COAs where possible
- The tour button on the map is removed: start the tour from the update window or the About tab
- Update window: the latest releases info; F1 opens it again
- Image Converter: fit, zoom and move the image before converting it
- Measurers, regiment controls and editing handles keep their size on zoom
- Heightmap: contours are spaced in round height units
- Heightmap: elevation labels
- Trade animation follows edited and custom routes
- Hovering a cut value shows its text in the tooltip
- Editors: cut too long column names
- Options: the interface size slider no longer jumps while dragged
- Military units: the limit picker stays on screen with long lists

# Releases

**[1.156.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.156.0) - 2026-10-25**:

- Migration: folders are reworked
- Migration: libraries are loaded from NPM
- Migration: jQuery is no longer used
- Loading draws the map from its data; the stored SVG is read only to update older maps
- Legend boxes are saved as map data

**[1.155.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.155.0) - 2026-10-23**:

- Interface translation: 29 languages besides English
- The Google Translate widget removed
- Map context menu
- Options: Advanced options dialog
- Advanced options: configurable map lattice
- Trade tariffs and embargoes
- View-only mode for saved maps
- Free-text tags for states and other entities
- CSV upload for most entities
- Color picker rework
- Regenerate provinces for selected states
- Heightmap Risk mode: map restoration algorithm rework
- Rivers: lock a river to keep it through regeneration
- Submap and Transform fixes,
- Save to machine creates a new file each time
- Population layer: Shading land by population density by _[inviktos](https://github.com/inviktos)_
- Altitude legend: heightmap colors by _[Avengium](https://github.com/Avengium)_
- Rulers style: line and dash colors and a toggle to hide the measured values by _[Avengium](https://github.com/Avengium)_
- Confirmations: Enter to confirm; Shift+Click on the button to act immediately without the confirmation dialog
- Labels style: underlined parameter in label style editor
- Cells layer: optionally render cell indexes with their own style (color, halo, font, size, shift, clip), and show cell/grid IDs in map tooltip
- Travel Builder: directional arrow markers on journey paths and per-segment notes editable in Notes Editor
- Paint editor: lock elements from being painted over
- Military forces: hide/show individual regiments and toggle to show regiment names below units
- Population layer: adjustable 3D bar height multiplier
- Journey arrows and per-segment notes
- Enter or Shift+Click to delete
- Underlined labels
- Cell id display

**[1.154.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.154.0) - 2026-10-05**:

- Azgaar Assistant can read map data and propose changes when your own AI key is provided
- Icons: unified icon picker and uploader for goods, markers, regiments, burgs and emblems
- Style: the Style tab is reworked
- Atlas preset reworked
- Relief: any icon can be a relief icon
- Relief: new relief icons pack
- Biome editor: editable relief icon pools
- Emblems: live updates on edit in Armoria
- Saving: choose the map file destination by _[spencerpruitt](https://github.com/spencerpruitt)_
- States Editor: merged states can be kept as provinces by _[barrulus](https://github.com/barrulus)_
- Diplomacy Overview: set relations on map click by _[WebHead89](https://github.com/WebHead89)_

**[1.153.0](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.153.0) - 2026-09-16**:

- Omnibar: global map search, press Space to open [1.153.0]
- Style presets: Ink, Cinderwood and Frostbite [1.153.0]
- Heightmap: hachures alongside contour lines [1.153.0]
- Ocean: coastal waves and coastal bands [1.153.0]
- Lakes: shore ripples [1.153.0]
- Labels: font weight, font style and text transform settings [1.153.0]
- Burg icons: Illustrated set; port icons pick a symbol [1.153.0]
- Performance: a preset on the Options tab and a settings dialog [1.153.0]
- Geographical Features Overview [1.153.0]
- Coastline Editor: customizable per feature [1.153.0]
- Wrap Tool: reshape cells with a brush [1.153.0]
- Dialogs: titlebar button to restore the default position, columns and sorting [1.153.0]
- Coastlines: local roughness instead of global [1.153.0]
- Heightmap Editor: "Show drainage" overlay [1.153.0]
- Features: generated names for islands and oceans; lake subtype and rendering group are independent
- Relief icons: Illustrated set; new Cinzel, Iceberg and Snowburst One fonts
- Overview tables: cascading sorting keeps earlier column sorts as tie-breakers
- Production: manufacturing chains use available stock before budgeting workers for missing ingredients
- Burg icons and anchors: restore missing style groups so edited sizes survive saving and loading
- Diplomacy: regenerating relations no longer fails when a state has been removed
- Legends: empty legends no longer redraw as an "undefined" row
- Fog of war: the cover spans the full map, including areas outside the viewport
- Memory: closing editors releases their listeners, detached elements and retained map references

**[1.152.1](https://github.com/Azgaar/Fantasy-Map-Generator/releases/tag/v1.152.1) - 2026-09-11**:

- Legend boxes for States, Cultures, Religions, Biomes and Zones can be shown at the same time by _[esullivan9](https://github.com/esullivan9)_
- Diplomacy: click states on the map to select relation targets
- States and Provinces: state creation and province recolouring refresh
- Goods editor: Show all respects the tag filter across pages

**[1.152.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.152.0.zip)**:

- Options full rework [1.152.0]
- Map name and era moved to the Set Lore dialog [1.152.0]
- Notes rework: notes as entities param [1.152.0]
- Preserve dialog positions between sessions [1.152.0]
- Ability to override a burg's treasury [1.152.0]
- Goods: moved to viewport renderer [1.152.0]
- Burg icons: moved to viewport renderer [1.152.0]
- Markers and markets: moved to viewport renderer [1.152.0]
- Rivers and Routes: moved to viewport renderer [1.152.0]
- Heightmap: option to render contour lines [1.152.0]
- Notes Editor: TinyMCE replaced with Quill 2 by _[barrulus](https://github.com/barrulus)_ [1.152.0]

**[1.150.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.150.0.zip) - 2026-09-05**:

- Journey Editor and new Journeys layer [1.150.0]
- Styles migration from DOM to global store by _[barrulus](https://github.com/barrulus)_ [1.150.0]
- Desktop App fixes [1.150.0]

**[1.149.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.149.0.zip) - 2026-08-27**:

- Desktop App support [1.149.0]
- SVG export fixes by _[barrulus](https://github.com/barrulus)_ [1.149.0]
- URL params to open specific layers or preset by _[AlistairHeus](https://github.com/AlistairHeus)_ [1.149.0]
- Generation Pipeline by _[StempunkDev](https://github.com/StempunkDev)_ [1.149.0]
- Emblems rendering optimization [1.148.0]
- Dialogs state preserved between sessions [1.148.0]
- Paint Area dialogs rework [1.147.0]
- Coastline Editor: manually moved vertices are preserved [1.146.0]
- Layers: unified registry, layer state saved with the map [1.144.0]
- Configurable table columns in the overview editors by _[barrulus](https://github.com/barrulus)_ [1.143.0]
- Relief icons: improved performance [1.142.0]
- Burg Editor: zoom and pan in the preview by _[barrulus](https://github.com/barrulus)_ [1.141.0]

**[1.140](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.140.zip) - 2026-06-12**:

- Label update [1.140.0]
- Overview editors: pagination for large datasets by _[barrulus](https://github.com/barrulus)_ [1.139.12]
- Reload prompt when the Generator is updated mid-session by _[barrulus](https://github.com/barrulus)_ [1.139.10]
- Party location marker with travel range rings by _[msuyar](https://github.com/msuyar)_ [1.139.7]
- Markers Overview: filter by state, culture and type by _[msuyar](https://github.com/msuyar)_ [1.139.4]
- Measurers Editor [1.138.0]
- Economy charts [1.125.0]

**[1.124](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.124.zip) - 2026-06-17**:

- Economy [1.124.0]

**[1.123](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.123.zip) - 2026-06-12**:

- Eroded Terrain and Satellite Texture [1.123.0]
- Adding UI Tour feature by _[JoeMcMahon87](https://github.com/JoeMcMahon87)_ [1.122.0]
- Province merging in the Provinces Editor [1.122.9]
- Elevation profile improvement [1.119.0]

**[1.119](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.119.zip) - 2026-04-27**:

- Jagged coastlines [1.118.0]
- Minimap [1.117.0]
- Heightmap “Fill” brush [1.116.0]
- Undo functionality to some Editors [1.116.0]
- Lakes layer: toggle and reorder lakes independently [1.114.6]
- Ice Layer Data Model by _[StempunkDev](https://github.com/StempunkDev)_
- Dropbox authentication fix
- Refactor: modules migrations by _[SheepFromHeaven](https://github.com/SheepFromHeaven)_

**[1.110](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.110.zip) - 2026-01-22**:

- Overview dialogs search
- Codebase migration to Vite by _[SheepFromHeaven](https://github.com/SheepFromHeaven)_

From now on the tool CANNOT be run without the build step and uses Typescript for some files.

**[1.109](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.109.zip) - 2026-01-09**:

- Burg Groups configuration and related logic [1.109.0]
- Significantly reduce amount of ocean ice generated [1.108.3]
- Ability to set custom image as Marker or Regiment icon (started by _[Issac411](https://github.com/Issac411)_) [1.107.00]
- Submap and Transform tools rework [1.106.00]
- AI Assistant Bot [1.105.00]
- Layers rendering major refactoring [1.104.00]
- Cell info: Geozone by _[Avengium](https://github.com/Avengium)_ [1.103.00]
- Grid overlay: new types by _[Avengium](https://github.com/Avengium)_ [1.102.00]
- Style: ability to set letter spacing by _[oriolowsky](https://github.com/oriolowsky)_ [1.101.00]
- Zones refactoring and data collection [1.100.00]
- AI text generation for notes [1.99.06]
- `slider-input` web component [1.99.05]
- New style preset - Dark Seas by _[deuzeksmckinna](https://github.com/deuzeksmckinna)_ [1.99.03]

**[1.99](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.99.zip) - 2024-08-15**:

- New routes generation algorithm [1.99.00]
- Routes overview tool [1.99.00]
- Configurable longitude [1.98.01]
- Auto-apply changes checkbox for World Configurator [1.98.00]
- Renamed windrose element [1.98.00]
- Village map preview [1.97.00]
- Ocean heightmap rendering [1.96.00]
- Scale bar styling [1.96.00]
- Vignette layer [1.95.00]
- Fit loaded maps to the current canvas size [1.94.00]
- Ability to define custom heightmap color scheme [1.93.12]
- Random encounter markers - integration with [Deorum](https://deorum.vercel.app) [1.93.04]
- Auto-load of the last saved map is back to optional [1.93.00]
- Save files compression (file extension is changed to `.gz`) by _[yldrefruz](https://github.com/yldrefruz)_ [1.93.00]
  <br>-> Rolled back in [1.93.02] due to the time the compression takes on big maps and limited browser support
- State Labels placement 'raycasting' algorithm [1.92.00]
- Emblems data model change and positioning fixes [1.91.00]
- Texture format change from base64 to url [1.90.02]

**[1.9](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.9.zip) - 2023-08-06**:

- North and South Poles temperature can be set independently by _[StempunkDev](https://github.com/StempunkDev)_
- More than 70 new heraldic charges by _[Blipz](https://github.com/Blipz)_
- Multi-color heraldic charges support by _[Blipz](https://github.com/Blipz)_
- New 3D scene options and improvements by _[yldrefruz](https://github.com/yldrefruz)_
- Type selection for marker placement by _[elad-haviv](https://github.com/elad-haviv)_
- Autosave [1.89.29]
- Google translation support
- Religions can be edited and redrawn like cultures
- Lock states, provinces, cultures, and religions from regeneration by _[Minivera](https://github.com/Minivera)_ [1.89.00]
- Heightmap brushes: linear edit option [1.88.00]
- Simplify style on 'optimizeSpeed' rendering [1.87.15]
- Levantine names base and culture changes [1.87.14]
- Data charts screen [1.87.00]
- Hierarchy tree UX improvement [1.86.06]
- Multi-parental cultures and religions hierarchy trees [1.86.00]
- Load from cloud: change format and order in dropdown [1.85.00]
- Adjective generation rules improvement [1.84.12]
- Heightmap selection screen [1.84.0]
- Dialogs optimization for mobile [1.84.0]
- New heightmap template - Fractious [1.83.0]
- Template Editor - mask and invert steps [1.83.0]
- Cultures editor - load script dynamically [1.82.2]
- States editor - load script dynamically [1.82.0]
- PWA Installation [1.81.1]
- 14 new fonts [1.81.0]
- Caching [1.81.0]

**[1.8](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.8.zip) - 2022-04-26**:

- Submap tool by _Goteguru_ [1.732]
- Resample tool by _Goteguru_ [1.732]
- Pre-defined heightmaps [1.732]
- Advanced notes editor [1.731]
- Zones editor: filter by type by _Avengium_ and _Azgaar_ [1.73]
- Color picker: new hatches by _Avengium_ and _evolvedexperiment_ [1.73]
- New style preset: Atlas by _LordGnome_ [1.722]
- New style preset: Cyberpunk by _Terraria Eyeball with Salt in it_ [1.721]
- Disallow local usage without server [1.721]
- Burg temperature graph by _Kerravitarr_ [1.72]
- 4 new textures [1.71]
- Province capture logic rework [1.71]
- Button to release all provinces [1.71]
- Limit military units by biome, state, culture and religion [1.71]

**[1.7](https://github.com/Azgaar/Fantasy-Map-Generator/archive/refs/tags/v1.7.zip) - 2021-10-06**:

- New marker types
- New markers editor
- Markers overview screen
- Markers regeneration menu
- Burg editor update
- Theme color option
- Add font dialog
- Save to Dropbox via SDK

**[1.66](https://github.com/Azgaar/Fantasy-Map-Generator/archive/fe330ede3a27a2792766e7b53b0f5b72a8211b74.zip) - 2021-09-01**:

- Save and load .map files to Dropbox
- Ability to add control points on river edit
- New heightmap template: Taklamakan
- Option to not scale labels on zoom

**[1.65](https://github.com/Azgaar/Fantasy-Map-Generator/archive/ad1a8cf17edc89ffce45e7e8ff654520140edfb8.zip) - 2021-07-28**:

- Refactoring river rendering
- River data is now stored in object, not svg
- Keep river course on edit
- Ability to add river selecting its cells

**[1.64](https://github.com/Azgaar/Fantasy-Map-Generator/archive/6405b442a545fb47ca343772cf8bf1159781eb3d.zip) - 2021-07-10**:

- 3d labels in 3d view
- Refactoring states rendering
- State halo styling
- New styles: Light and Watercolor

**[1.63](https://github.com/Azgaar/Fantasy-Map-Generator/archive/05700cc338b43d575cdfa03dc368722918c7e89f.zip) - 2021-07-1**:

- Ability to style label shadow
- Save map as tiles

**[1.62](https://github.com/Azgaar/Fantasy-Map-Generator/archive/820cb22463b454882877f26a3b8a2a05eaac1aa5.zip) - 2021-06-09**:

- Rivers generation refactoring
- Lake handling for river generation change
- Creating lakes in deep depression areas
- Options to control lakes generation in Heightmap Edit

**[1.61](https://github.com/Azgaar/Fantasy-Map-Generator/archive/354830d4ec054122e262a13c0c8b5db59f0bffd7.zip) - 2021-03-06**:

- Ability to lock burgs from regeneration
- Polyline ruler
- Route ruler
- New ocean pattern: Kiwiroo

**[1.6](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.6.zip) - 2021-03-02**:

- River overview and River editor rework
- River generation code refactoring
- Rivers flux calculation
- Lake editor rework
- Lake type defined dynamically based on river system
- Lake flux, inlets and outlet tracked properly
- Lake evaporation calculated using simplified Penman formula: evaporation depends on surface, temperature and elevation
- Lake outlet rendered with starting width depending on flux
- Lake name generation

**[1.5](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.5.zip) - 2021-02-23**:

- State, province and burg Emblems generation
- Emblem editor integrated with Armoria
- Burg editor screen update
- Speak name functionality

**[1.4](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.4.zip) - 2020-06-21**:

- Battle simulation
- Ice layer and ice editor
- Route Elevation profile
- Image Converter enhancement
- Name generator improvement
- Fogging style change
- Improved integration with MFCG
- New lake style: Dry lake
- Bug fixes

**[1.3](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.3.zip) - 2020-04-01**:

- Military Forces generation
- Military Forces Overview
- Military Units Editor
- Regiments Editor
- Bug fixes

**[1.2](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.2.zip) - 2019-10-23**:

- 3d scene
- Globe view
- Save as JPEG
- Physical layer preset
- Diplomacy Editor enhancements
- Rivers Overview
- Bug fixes

**[1.1](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.1.zip) - 2019-09-28**:

- Color picker enhancement
- Religions Editor enhancement
- Map loading from URL
- Map quick save and quick load
- Data export in geojson format
- Error handling
- Religions tree
- Provinces, states and burgs graphs
- Culture presets
- Lake Editor
- Coastline Editor
- New Lake groups (types)

**[1.0](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v1.0.zip) - 2019-08-31**:

- Provinces and Provinces Editor
- Religions Layer and Religions Editor
- Full state names (state types)
- Multi-lined labels
- State relations (diplomacy)
- Custom layers (zones)
- Places of interest (auto-added markers)
- New color picker and hatching fill
- Legend boxes
- World Configurator presets
- Improved state labels placement
- Relief icons sets
- Fogging
- Custom layer presets
- Custom biomes
- State, province and burg COAs

**[0.9b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.9b.zip) - 2019-06-09**:

- Relief icons by Arzak Rubin
- Ability to re-generate Burgs
- Ability to re-generate States

**[0.8b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.8b.zip) - 2019-04-21**:

- 0.7a changes moved to production
- Bug fixes
- UI improvement

**[0.7a](https://github.com/Azgaar/Fantasy-Map-Generator-alpha/archive/v0.7-alpha.zip) - 2019-04-14**:

- World size and climate configuration
- Biomes layer and biomes editor
- Temperature and precipitation layers
- Reworked population model (now depends on biome)
- New states and cultures spread algorithm
- 15 new cultures
- Texture layer and ability to link a custom texture
- Seed history (to open previously generated maps)
- Optimization (faster generation and smoother edit experience)
- UI and usability changes
- Reworked hotkeys

**[0.61b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/707913f630a79a37e6f2a0c86cf311e929055bdb.zip) - 2018-11-18**:

- New Relief Icons editor
- Updated Relief Icons
- UI controls for Relief icons density and size
- 2 new cultures
- Remove selected element on "Delete" key press
- Changed cultures editor behavior
- Bug fixes

**[0.60b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.60-beta.zip) - 2018-09-23**:

- Map Markers
- Legend Editor (text notes)
- Curved Labels
- User-friendly overlay size display (e.g. "50 mi", not just "10")
- Bug fixes

**[0.59b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.59-beta.zip) - 2018-08-28**:

- Random seed support
- New heightmap templates
- Integration with Medieval Fantasy City Generator
- Relocate Burg option
- Dialogs style changes, optional transparency
- Ability to toggle Label groups separately
- Bug fixes

**[0.58b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.58-beta.zip) - 2018-07-28**:

- Cultures editor
- Namesbase editor
- Reworked lakes
- Options preservation
- New filters
- Non-island maps (wip)
- Bug fixes

**[0.57b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.57-beta.zip) - 2018-06-17**:

- Unified burg editor
- Relief icons editor
- New Options
- Bug fixes

**[0.56b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.56-beta.zip) - 2018-05-06**:

- Performance improvement
- Route editor
- Countries and River editors fixes
- Map saving and loading fixes
- New loading screen

**[0.55b](https://github.com/Azgaar/Fantasy-Map-Generator/archive/v0.55-beta.zip) - 2018-03-30**:

- Demo version is moved to azgaar.github.io
- Default map resolution is set to full-screen
- 'About' tab in Options with project description and links
- 'Share' buttons in 'About' tab
- 'The version is obsolete' message to display on gist version

**[0.54b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/70ab7efaa966b91670d218cc3659c865ff900bbc) - 2018-03-30**:

- Countries editor
- Burgs editor
- Scale editor
- Scale bar (depends on set scales, auto-rounded and auto-sized)
- Overlays: hex grid, square grid, wind rose
- Change population calculation logic
- Remember editors position
- River rendering method is simplified, now it works much faster

**[0.53b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/f217163cee6b662eddc20b7bab75296587008723) - 2018-03-07**:

- 'Graph size' option is usable now
- 'Add River' button (click to auto-add a new River)
- 'Paint Brushes' window is re-worked, Undo-Redo buttons added
- 'Perspective view' for Heightmap (looks weak, should I try real 3D?)
- Heightmap Templates improvement
- River Editor improvement
- 'Print Map' button
- Active zooming (resclale labels on zooming)
- Options randomization
- New modal windows
- Web-safe fonts added to default fonts list
- Save/load buttons are moved to option footer

**[0.52b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/187961af7c4373567cbb726436281a2bf12393dd) - 2018-02-26**:

- Image to Heightmap Converter
- Roll back to Heightmap option
- Rescale Dialog for Heightmap customization (draft)
- Edges connection bug fix (can still rarely occur)
- Version control for updates and save/load function
- Save/load function support for Firefox (direct Chrome dependency is removed)
- Downloaded .png resolution is increased from 960x540 to 1920x1080

**[0.51b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/77a6076e5a7c6788bc66b5b8f8d0e664a888b782) - 2018-02-10** ([offline version](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Working-offline) is [here](https://yadi.sk/d/utFHCBE33SJCzF)) - Style Editor update:

- Stroke-width, stroke-dasharray, stroke-linecap for routes/borders
- Size for burgs/labels
- Color for cultures
- Color scheme for heightmap
- SVG filters

**[0.50b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/9ceb5b2d3adc820b02831bdb3e35b3231650e0aa) - 2018-02-06**:

- Heightmap templates
- Template Editor
- New CSS filters
- UI improvements
- Polygonal rivers
- River Editor

**[0.49b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/be7a5f7647421256b302444b264ca618cc4c8b00) - 2018-01-10**:

- Ocean layers selection

**[0.43b](http://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/be7a5f7647421256b302444b264ca618cc4c8b00) - 2018-01-03**:

- Save map
- Load map
- Graph size option

**[0.1b](https://bl.ocks.org/Azgaar/b845ce22ea68090d43a4ecfb914f51bd/581c7172035ed41f0bcf2403943e6a1852683c6d) - 2017-03-20**:

- First published version
