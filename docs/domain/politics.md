# Politics, States & Government (v0.3 Blueprint)

Design specification for the phased **v0.3.0 – v0.3.3 States, Politics & Government Update**. It couples political institutions, factions, rulers, and provincial unrest directly to the [economy simulation](economy.md) (`v0.2` social strata, taxes, doctrines, infrastructure, and multi-cycle shocks) and `v0.1` culture clades while preserving internal `.map` `v1.157.0` compatibility.

---

## Persisted Data & Compatibility (`state.politics`)

- **Per-State Storage:** Store political state under `state.politics` alongside `state.economy` on `State` ([states-generator.ts](../../src/model/political/states-generator.ts)), rather than breaking upstream `State` fields.
- **Map-Wide Political Root:** Store global simulation flags and world political event logs on `pack.states[0].politics` (mirroring how `pack.states[0].economy` stores `unions`, `simCycle`, `shocks`, and `shockLog`, preserved across `States.regenerate()` with locked-state ID remapping).
- **Upstream `state.form` Sync:** Any change to a state's modular Constitution automatically updates `state.form` (`Monarchy`, `Republic`, `Theocracy`, `Union`, `Anarchy`) and default `formName` rules so existing save tools, military `levies()`, and diplomacy code keep working.
- **Non-Destructive Backfill:** Loading a pre-`0.3` `.map` file runs an idempotent backfill that synthesizes `state.politics` from existing `state.form`, `state.formName`, cell development, culture/religion composition, and social strata without altering legacy terrain, borders, or economy figures.
- **Unified World Simulation Clock:** Advancing `+1 Mo`, `+1 Yr`, or `+5 Yr` executes **Economy + Politics** together inside one simulation pipeline (`Simulation.advanceCycle()` wrapping [simulation.ts](../../src/model/economy/simulation.ts)), keeping fiscal crises, staple affordability, elections, succession, unrest, and secessions coupled.

---

## Modular Constitution Builder (5 Pillars → Emergent Regimes)

Every state is governed by 5 independent constitutional modules that synthesize an **Emergent Regime** classification and drive fiscal, administrative, and legitimacy modifiers:

| Pillar | Modules | Procedural Generation Weighting | Primary Mechanical Effects |
| --- | --- | --- | --- |
| **Executive** | `Hereditary Monarch`, `Elective Monarch`, `Elected President / Consul`, `Collective Council / Directory`, `Supreme Cleric`, `Military Dictator`, `Tribal Chief / Khan` | Matched with `state.form` / `formName` and culture type (`Nomadic`/`Hunting` lean Tribal; high-dev Naval/Highland lean Republic/Monarchy) | Defines succession/election loop, ruler title, executive legitimacy formula, and emergency decree power |
| **Legislature** | `None (Autocratic Decree)`, `Advisory Estates / Diet`, `Oligarchic Senate`, `Parliamentary Chamber` (sovereign legislature), `Tribal Assembly` | High-dev states unlock `Oligarchic Senate` and `Parliamentary Chamber`; low-dev lean `None` or `Advisory Estates` | Enables/disables ideological **Political Parties**, parliamentary seat shares, and legislative approval checks on policy changes |
| **Judiciary** | `Ruler's Prerogative`, `Noble / Clerical Courts`, `Independent Judiciary` | Unlocked at higher state development (`Independent Judiciary` rare in low-dev feudal realms) | Reduces elite corruption & arbitrary confiscation risk (`Independent Judiciary`), or bolsters aristocratic/clerical clout |
| **Franchise / Suffrage** | `None (Autocratic)`, `Landed / Noble`, `Wealth / Burgher`, `Universal` | Scales monotonically with state average development and urbanization | Weights which strata vote or hold assembly seats (`Landed` → Nobility, `Wealth` → Merchants/Artisans, `Universal` → broad Artisans/Peasantry) |
| **State Structure** | `Unitary`, `Federal`, `Feudal / Decentralized`, `Confederation` | Larger sprawl / lower development lean `Feudal` or `Confederation`; compact/high-dev states favor `Unitary` or `Federal` | Trades central tax capture and uniform doctrine output (`Unitary`) for lower administrative sprawl cost and reduced provincial remoteness unrest (`Federal`/`Feudal`) |

### Emergent Regime Naming & Editing Modes
- **Regime Synthesis:** Constitutional combinations resolve automatically into ~15+ readable labels (e.g. *Absolute Monarchy*, *Constitutional Monarchy*, *Feudal Kingdom*, *Parliamentary Republic*, *Merchant Oligarchy*, *Federal Republic*, *Theocratic Autocracy*, *Clerical Republic*, *Military Stratocracy*, *Tribal Confederacy*).
- **`Reform` vs. `Instant Edit` Toggle:** Constitution editing in the UI exposes an explicit mode switch:
  - **`Reform` Mode (Simulation Default):** Constitutional edits pass through **What-If Reform Preview**, incur temporary `Legitimacy` and `Stability` transition penalties proportional to constitutional distance, and trigger immediate Estate/Party approval shifts.
  - **`Instant Edit` Mode (Worldbuilder Sandbox):** Applies constitutional modules immediately with zero transition penalty for creative scenario setup (only ongoing steady-state modifiers apply).

---

## Two-Layer Internal Politics (Economic Estates + Political Parties)

### Layer 1: Six Economic Estates (All States)
All states track 6 core Estates connected directly to `SocialStrata` ([social-strata.ts](../../src/model/economy/social-strata.ts)) and state fiscal policy:

1. **Nobility / Landowners** *(Elite income share, rural land share, Feudal/Monarchy/Landed Franchise bonuses)*
2. **Merchants / Industrialists** *(Merchant class income share, Customs/Trade openness, Banking Hub role, Wealth Franchise bonuses)*
3. **Clergy / Temple Hierarchy** *(Religious unity ratio, `court` / clergy spending allocation, Theocracy / Clerical Courts bonuses)*
4. **Officer Corps / Military** *(Active regiment count, `military` upkeep share, wartime posture, Military Dictatorship bonus)*
5. **Artisans & Urban Labor** *(Urban laborer real wage share, `craft` employment, Wealth/Universal Franchise bonuses)*
6. **Peasantry / Rural Commons** *(Rural peasantry population & income share, `Universal` Franchise / Tribal Assembly bonuses)*

- **Dynamic Clout (`%`, summing to `100%`):** Derived each update from the underlying social strata's GDP income share combined with constitutional multipliers, active Faction Privileges, and Cabinet representation.
- **Dynamic Approval (`0–100`):** Responds live to existing `v0.2` levers (`salesTax`, `pollTax`, `landTax`, `exportDuty`, `tariffs`, `doctrine`, `subsidies`, `mintingRate`/inflation, `stapleAffordability`, `military` & `court` upkeep) and constitutional settings. Very low approval from a high-clout Estate drags national **Legitimacy** and triggers political crisis pressure.
- **Faction Privileges / Charters:** Interactive charters (*Noble Tax Exemption*, *Merchant Guild Monopoly*, *Clerical Tithe & Courts*, *Free Peasant Commons*, *Officer Land Grants*, *Industrial Apprenticeships*) trading fiscal revenue or sector modifiers for persistent Clout & Approval bonuses.

### Layer 2: Named Ideological Political Parties (Elected Legislatures)
States whose **Legislature** is `Parliamentary Chamber`, `Oligarchic Senate`, or elected `Collective Council` dynamically materialize named ideological Political Parties shaped by Estate clout and Franchise rules:

- **Core Party Archetypes:** **Conservatives** *(Nobility + Clergy)*, **Liberals / Reformers** *(Urban Labor + Merchants + high-dev Intelligentsia)*, **Mercantilists / Guildists** *(Merchants + Artisans)*, **Militarists / Loyalists** *(Officer Corps + Expansionist Nobility)*, **Clericalists** *(Clergy + rural devout)*, and **Agrarian Populists** *(Peasantry + radicalized Labor under `Universal` suffrage)*.
- **Seat Allocation & Coalitions:** Elections/assemblies convert Franchise-weighted Estate clout into legislative seats, designate a **Ruling Coalition** vs. **Opposition**, and render seat distributions via a semicircular **SVG Parliament / Council Chamber** chart.

---

## Legitimacy & Administrative Capacity

- **Legitimacy (`0–100`):** Computed per state using regime-specific pillars:
  - *Monarchies:* Dynastic continuity / heir security, `court` funding, ruler prestige traits, wartime victories.
  - *Republics:* Ruling coalition seat share / electoral mandate, urban prosperity, low `corruption` and low `inflation`.
  - *Theocracies:* State-religion share of population and `court`/clerical provision.
  - *Stratocracies / Tribal:* Army strength relative to population, military upkeep, and martial ruler traits.
  - Feeds directly into `Stability` ([stability.ts](../../src/model/political/stability.ts)) as a new `legitimacy` component (`STABILITY_PARTS`).
- **Administrative Capacity vs. Empire Sprawl:**
  - **Capacity:** Driven by `court` spending (`StateOrders`), average cell `development`, paved roads & ports (`Infrastructure`), Chancellor competence, and `State Structure` cost curves.
  - **Sprawl:** Driven by province count, state population, and capital road/sea distance across provinces.
  - **Overextension:** When Sprawl exceeds Capacity, excess administrative load increases provincial `corruption` ([corruption.ts](../../src/model/economy/corruption.ts)) and `remoteness` penalties in `Stability`, curbing runaway empire expansion unless the state decentralizes or invests in bureaucracy and roads.

---

## Rulers, Shared Dynasties, Cabinet & Succession (`v0.3.1`)

- **Head of State & Shared Dynasties:** Procedural **Title** (`Emperor`, `King`, `Doge`, `Archon`, `Grand Vizier`, `Khan`, etc.), **Name** from the state's official culture namebase, **Age**, **2–3 Ruler Traits** (e.g. *Reformer*, *Mercantile*, *Pious*, *Miser*, *Martial*, *Corrupt*, *Popular*), and **Dynasty Name**. Shared dynasties across multiple states create visible dynastic ties for diplomacy (`v0.4`).
- **4-Slot Cabinet / Key Ministers:** `Chancellor / Prime Minister`, `Treasurer`, `Marshal`, and `High Cleric / Envoy`, drawn from Estates or ruling Coalition Parties. Appointing a minister from a faction grants that faction Approval & Clout while applying concrete state modifiers (e.g. Treasurer tax/inflation tuning, Marshal readiness, Chancellor admin capacity).
- **Succession & Term Cycles:** Driven by the Executive & Legislature modules — *Primogeniture*, *Elective Monarchy* (high-clout Nobility/Senate vote), *Seniority*, *Open/Steppe Succession*, or *Term-Limited Elections* (shifting ruling parties & preferred economic doctrines). Deaths without an adult heir or transitions below `< 35` Legitimacy trigger **Regencies** or **Succession Crises**.

---

## Provincial Unrest, Cultural Policy & Political Crises (`v0.3.2`)

- **Provincial Unrest & Separatism (`0–100`):** Computed per province from provincial `Stability`, `v0.1` culture-clade distance vs. official state culture, non-state religion mismatch, `remoteness`, `corruption`, and `stapleAffordability`, with human-readable root-cause tags.
- **Cultural Integration Policy & Simple Autonomy:**
  - *Pluralist / Tolerant* (minimizes diversity unrest; lowers Clergy approval).
  - *Kin-Preference* (uses `v0.1` `culture.origins` clades to welcome sister subcultures while penalizing/taxing non-kin minorities).
  - *Assimilationist* (slowly shifts minority cell culture over multi-year cycles at the cost of elevated short-term separatism).
  - *Province Status:* Lightweight **`Core` vs. `Autonomous`** toggle per province (lowering tax extraction in exchange for reduced separatism and sprawl), leaving deep provincial charters and legal codes to `v0.5`.
- **Multi-Cycle Political Crises & Opt-In Secessions:**
  - Crises roll and escalate during multi-cycle simulation: **Bread Riots / Jacquerie**, **Burgher / Guild Uprisings**, **Military Coups / Palace Revolutions**, **Constitutional Revolutions**, and **Breakaway States / Civil Wars**.
  - **`Allow Secessions` Toggle:** Enabled (`true`) by default in multi-cycle simulation so sustained `100%` provincial separatism spawns real **Breakaway States** on the map (adopting local culture & emblem); worldbuilders can toggle it **OFF** anytime to lock map borders while keeping non-territorial political crises active.

---

## UI, Political Map Lenses & Global Political Ledger (`v0.3.0` + `v0.3.3`)

- **`StateOverview` `Politics` Tab (8-Tab Dossier):** Inspect Constitution, Emergent Regime, Legitimacy, Administrative Capacity/Overextension, Estate Clout/Approval & Privileges, semicircular SVG Parliament/Council chart, Cultural Policy, Ruler/Cabinet (`v0.3.1`), and Provincial Unrest watchlist (`v0.3.2`), plus **What-If Reform Preview** delta badges (`Legitimacy`, `Stability`, `Corruption`, `Tax Yield`, `Faction Approval`) and full structured **CSV & State Report PDF** export ([state-overview.ts](../../src/controllers/political/state-overview.ts)).
- **`Global Political Ledger` Dialog:** Dedicated sibling to `Global Economic Ledger & Simulation`, sharing the unified `+1 Mo / +1 Yr / +5 Yr` clock and offering sortable rankings across **Regimes & Constitutions**, **Legitimacy & Admin Capacity**, **Dominant Factions & Coalitions**, **Dynasties**, **Active Political Crises / Unrest**, and **Political Trends** with direct CSV & Landscape PDF export.
- **4 Toggleable Political Map Lenses** (Floating Map HUD + `Layers` tab, stripped cleanly from `.map` saves in [save.ts](../../src/services/io/save.ts)):
  1. **Government Regime Lens** (states colored by regime family).
  2. **Stability & Unrest Heatmap** (province-level emerald → amber → crimson unrest & separatism).
  3. **Legitimacy & Administrative Control** (central authority vs. overextended/autonomous frontier control).
  4. **Dominant Political Faction** (map colored by each state's highest-clout Estate or ruling Party).

---

## Phased Delivery Roadmap

| Release | Target Deliverables |
| --- | --- |
| **`v0.3.0`** | Modular Constitution (5 pillars + emergent regime labels + `Reform`/`Instant Edit` toggle), Legitimacy & Administrative Capacity/Overextension wired into `Stability` & `Corruption`, Two-Layer Estates + Parliamentary Parties (with Privileges & SVG Parliament chart), `StateOverview` `Politics` tab (with What-If Reform Preview + CSV/PDF export), and legacy `.map` backfill |
| **`v0.3.1`** | Head of State, Heir/Term Counter, shared cross-state Dynasties, Ruler Traits, 4-slot Cabinet Ministers, Succession Rules, Term Elections, Regencies, and Succession Crises wired into the unified simulation clock |
| **`v0.3.2`** | Provincial Unrest & Separatism, Cultural Integration Policy (`Pluralist` / `Kin-Preference` / `Assimilationist`) + `Core`/`Autonomous` province toggle, Multi-Cycle Political Crises (riots, coups, revolutions), and opt-in Breakaway States / Secessions on the map |
| **`v0.3.3`** | 4 Political Map Lenses in Floating HUD & `Layers` tab (legend, tooltips, save stripping) + `Global Political Ledger` dialog (sortable tables, Dynasties, Crises, Trends, unified sim controls, CSV & Landscape PDF exports) |

---

## Deep Politics & Government Extensions

- **Regime-Specific Governance Mechanics ([regime-mechanics.ts](../../src/model/political/regime-mechanics.ts)):**
  - **Monarchies:** Continuous `Crown Authority` (`0–100%`) trading noble privilege/unrest against central taxes & admin reach, **Abdication**, **Heir Designation**, active **Regency Councils** pushing estate-backed laws, and **Dynastic Marriages** (`Diplomacy.arrangeDynasticMarriage`).
  - **Republics & Constitutional Monarchies:** Split **Head of State** from **Head of Government** (Prime Minister / Chancellor), parliamentary **Election Seat Swings**, **Snap Elections**, **Votes of No Confidence**, and **Emergency Powers** (which can slide into an Emergency Dictatorship during prolonged crises/wars).
  - **Theocracies:** `Religious Fervor`, selectable **Religious Decrees** (*Inquisition*, *Alms & Temple Granaries*, *Sacred Militancy*, *Ecumenical Synod*), **Clerical Conclaves**, and cross-border sectarian opinion drivers (`Sacred Solidarity` / `Sectarian Zeal`).
  - **Military Juntas:** `Officer Corps Cohesion`, `Civilian Transition Pressure`, selectable **Martial Decrees** (*Provincial Curfew*, *Emergency Conscription*, *War Requisitions*), **Rally Officers**, and **Transition to Civilian Rule**.
  - **Tribal / Nomadic Realms:** `Clan Confederation Loyalty`, **Grand Kurultai** assemblies, and a `0–100%` **Sedentarization** reform track culminating in settled Monarchy or Republic institutions.
- **Living Cabinet Cast, Lineage Chronicle & Character Actions ([leadership.ts](../../src/model/political/leadership.ts)):** Ministers carry `8` distinct traits, loyalty (`0–100%`), scandal risk, and resignations; states record `RulerChronicleEntry` histories with end causes (`natural`, `abdicated`, `voted_out`, `term_ended`, `deposed`, `lost_confidence`) and support **Dismiss**, **Purge**, **Disinherit Heir**, and **Promote Loyal Governor to Cabinet**.
- **24 Estate Privileges & Fundable State Institutions ([institutions.ts](../../src/model/political/institutions.ts)):** Expands Estate Privileges to `24` (`4` per estate, capped at `2` per estate and `6` realm-wide) and adds `5` treasury-fundable **State Institutions** (`Central Chancery`, `Independent Courts`, `Intelligence & Constabulary`, `Provincial Bureaucracy`, `Public Assembly Halls`) upgradable through Tiers `0–3`.
