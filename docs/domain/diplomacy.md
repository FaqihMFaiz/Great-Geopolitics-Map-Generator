# Diplomacy & International Relations (v0.4 Blueprint)

Design specification for the phased **v0.4.0 – v0.4.3 Diplomacy & International Relations Update**. It transforms upstream string-based diplomacy into a living geopolitical system directly coupled to [economy simulation](economy.md) (`v0.2` trade spheres, chokepoints, customs unions, and sovereign debt), [politics & government](politics.md) (`v0.3` regimes, legitimacy, shared dynasties, estates, and provincial unrest), `v0.1` culture clades, and `Military` regiments while preserving internal `.map` `v1.157.0` compatibility.

---

## Persisted Data & `.map` Compatibility

- **Preserve Upstream Diplomacy Matrix:** Keep `pack.states[i].diplomacy` (`string[]` relation tags: `Ally`, `Friendly`, `Neutral`, `Suspicion`, `Enemy`, `Unknown`, `Rival`, `Vassal`, `Suzerain`) and `pack.states[0].diplomacy` (`string[][]` World Chronicle) 100% compatible with `.map` `v1.157.0` and upstream editors.
- **Map-Wide Diplomacy Store (`pack.states[0].worldDiplomacy`):** Store bilateral `treaties`, named multilateral `blocs`, `wars`, active diplomatic `crises` / congresses, pairwise `trust` & opinion modifiers, diplomacy event `log`, multi-cycle `worldHistory`, edit mode (`Simulation` vs. `Instant Sandbox`), and autonomous AI toggles (`allowAiWars`, `allowBorderChanges`). Survives `States.regenerate()` with locked-state ID remapping cleanly.
- **Per-State Metadata (`state.diplomacyMeta`):** Store per-state `infamy`, `warExhaustion`, `greatPowerRank`, `subjectType`, `libertyDesire`, `tributeRate`, `blocId`, and `claimedSuccessionTargets`.
- **Non-Destructive Backfill:** Loading any pre-`0.4` `.map` synthesizes initial opinions, treaties, subject tiers (`Vassal` -> default Vassal or Personal Union when dynasties match), and initial Great Power rankings from existing `state.diplomacy`, `state.politics`, `state.economy`, and `Cultures.getKinship` without altering borders or terrain.
- **Unified World Simulation Clock & Opt-In Toggles:** Advances alongside `EconomySimulation` + `Politics` (`+1 Mo`, `+1 Yr`, `+5 Yr`, `Reset`), exposing global checkboxes:
  - **`Allow AI Wars`** (`true` by default): enables/freezes autonomous AI war declarations and bloc escalations.
  - **`Allow Border Changes`** (`true` by default): enables/freezes territorial province cessions at peace (paralleling `Allow Secessions` in `v0.3.2`).

---

## Bilateral Opinion, Trust & Great Power Rankings (`v0.4.0`)

### Transparent Opinion (`-100` to `+100`) & Trust (`-50` to `+50`)
Every living pair of states computes an inspectable opinion score built from live cross-system drivers:
- **Culture & Faith Alignment:** `Cultures.getKinship` tier (`+15` same culture, `+8` parent/child/sibling, `+4` same clade, `-6` unrelated under nationalist/kin regimes) and shared state religion (`+10` / `-8`).
- **Dynastic & Constitutional Ties:** Shared `v0.3.1` ruling dynasty (`+22` with clickable tie-in), matching `v0.3.0` regime family (`+10`), or ideological clash (e.g., Monarchies vs. Revolutionary Republics `-15`, Stratocracies `-8`).
- **Geopolitical & Economic Friction:** Direct shared border (`-5`), disputed strategic `Chokepoint` (`-12`), active `Trade Pact` / Customs Union (`+12`), Foreign Debt creditor leverage, War Debt Repudiation (`-35`), `Sanctions` / Embargo (`-25`).
- **Behavioral Trust & Threat:** Historical betrayal/broken pact decay, distance-scaled active Infamy penalty against high-threat conquerors (`0` to `-40` for neighbors, scaled down with reach, `0` while `"Unknown"`), and shared allies / common rivals (`+10`).

### Great Power Rankings (`Top 5–8`)
Every living realm is scored each update on a composite Great Power index combining **GDP** (`Accounts.ofState`), **Nominal Military Power** (`Military`), **Population**, **Banking Hub Liquidity**, **Political Legitimacy**, and **Subject Contributions**:
- Designates Great Powers (`1–8`, scaled by total living states) with bonus diplomatic capacity, Power Bloc leadership eligibility, War Intervention rights, and mandatory invitation seats in **Great Power Congresses**.

---

## Structured Bilateral Treaties & Edit Modes (`v0.4.0`)

| Treaty Kind | Mechanics & Cross-System Coupling |
| --- | --- |
| **Defensive Pact / Offensive Alliance** | Joins war calls automatically (`Defensive` against aggressors; `Offensive` on both); grants trade carriage bonus and opinion boost. |
| **Non-Aggression Pact** | Blocks war declaration while active (`1–10y`); breaking incurs heavy Infamy & Trust shock across all third parties. |
| **Military Access** | Allows army movement through ally/neutral provinces during active wars. |
| **Guarantee of Independence** | Great Power vows to defend a smaller realm; attacking a guaranteed target automatically draws the Guarantor into war. |
| **Tribute / War Reparations** | Automated monthly treasury transfer routed through simulation (`treasury` / `treasuryReserve`) for a fixed term. |
| **Peace Truce** | Timed post-war cooldown preventing immediate re-declaration (`2–10y`). |

### `Simulation Mode` vs. `Instant Sandbox` Toggle
Mirrors `v0.3.0` Politics inside **`StateOverview` → `Diplomacy`** and action popovers:
- **`Simulation Mode` (Default):** Displays an explicit **AI Acceptance Score** (`Accept` vs. `Refuse` with itemized drivers such as `+18 Trade Ties`, `+12 Royal Match`, `-25 High Infamy`, `-14 Regime Clash`) gating treaties, alliances, subject offers, and peace terms.
- **`Instant Sandbox` (Worldbuilder):** Enacts or revokes any bilateral relation, treaty, bloc, subject tier, royal marriage, war, or peace deal immediately with zero AI refusal.

---

## 5-Tier Subjects, Dynastic Politics & Power Blocs (`v0.4.1`)

### Multi-Tiered Subject / Vassalage System
Replaces the single upstream `Vassal`/`Suzerain` behavior with 5 distinct tiers (while staying synced with upstream `"Vassal"` / `"Suzerain"` labels in `state.diplomacy`):

1. **Tributary:** Pays fixed treasury tribute (`%` of collected tax); retains full diplomatic and border freedom; does not auto-join suzerain wars.
2. **Vassal / Feudatory:** Pays moderate tribute and auto-joins suzerain offensive & defensive wars; limited independent diplomacy.
3. **Protectorate / Client State:** Suzerain guarantees borders and receives automatic preferential trade access/tariffs; low tribute; subject keeps internal autonomy.
4. **March / Frontier State:** Zero tribute owed; gains boosted military upkeep & defensive combat effectiveness while defending the suzerain's border.
5. **Personal Union:** Two Monarchies sharing a ruling dynasty/monarch (`v0.3.1`); tightest integration, zero tribute drain, but breaks or sparks a Succession War if the monarch dies with weak legitimacy or opposing claims.

- **Liberty Desire (`0–100%`):** Driven by subject vs. overlord relative military & GDP, overlord Administrative Overextension (`v0.3.0`), tribute burden, cultural/religious mismatch, and foreign rivals actively **Supporting Independence** (`Liberty Desire >= 65%` unlocks independence wars or peaceful concession).

### Royal Marriages & Succession Claims
- Formalizes diplomatic marriages to forge or reinforce `v0.3.1` shared dynasties (`Politics`), boosting bilateral Trust & Opinion and granting eligible **Succession Claims** when an allied/kin throne enters a Succession Crisis.

### Multilateral Power Blocs & Infamy / Anti-Hegemonic Coalitions
- **Named Power Blocs:** Leagues, Ententes, Trade Confederations, and Hegemonic Spheres (auto-generated alongside regional alliances/suzerains and editable by the player), uniting defense treaties (except Trade Confederations), optional `Customs Union` trade links, and ideological cohesion.
- **Infamy / Aggressive Expansion (`0–100+`):** Breaking treaties, seizing provinces, or force-vassalizing realms builds Infamy (decays faster at peace). Passing threat thresholds (`>= 45`) triggers known, threatened regional neighbors & rival Great Powers (excluding `"Unknown"` realms and subjects, capped at 8 members or `2×` target strength) to assemble an **Anti-Hegemonic Coalition** bloc to contain the aggressor.

---

## Hybrid War Engine, Peace Treaties & Great Power Congresses (`v0.4.2`)

### Active War Tracker
Named wars (`Second Valoric Succession War`, `Northern Trade War`, `Border Reclamation`, `Independence War`, `Coalition War`) track **Casus Belli**, **War Leaders**, **Attacker/Defender Coalitions** (grouped into shared multi-side conflicts on backfill rather than separate pairwise duels, with selective AI call-to-arms and strength-checked AI war declarations), **Duration**, **Warscore (`-100%` to `+100%`)**, and per-state **War Exhaustion (`0–100`)** feeding directly into `v0.3.2` Provincial Unrest, Estate Approval, and `EconomySimulation` deficits/inflation.

### Hybrid Strategic + Regiment Map Simulation
Combines fast multi-cycle macro economics with real map presence using existing `Military` regiments ([military-generator.ts](../../src/model/political/military-generator.ts)) and [battle-screen.ts](../../src/controllers/political/military/battle-screen.ts):
1. **Macro Front Drivers:** Army upkeep (`StateOrders`), manpower reserves, allied strength, naval/chokepoint blockades (`TradeDependency`), fiscal solvency, and War Exhaustion drive baseline war momentum each cycle.
2. **Regiment Maneuvers, Clashes & Occupation:** During active war cycles, participating states deploy land/naval regiments forward from their home bases (`bx, by`) along border/target province cells (`x, y`), resolving automated field clashes (producing real regiment casualties & replenishment costs compatible with manual `BattleScreen` battles) and marking enemy provinces as **Occupied** (rendered visibly on the map and restored home `bx, by` cleanly when peace is signed).

### Peace Negotiation Table & Opt-In Territorial Changes
- Supports **White Peace**, **War Reparations** (timed treasury drain), **Forced Vassalization / Subject Transfer**, **Liberation** (releasing a conquered province or breakaway realm), **Forced Regime Change** (imposing victor's constitution family), **Forced Trade Pact / Sanctions Lift**, **Humiliate Rival**, and **Territorial Province Cessions** (`Claims` / `Occupied` provinces transferred when global **`Allow Border Changes`** is ON).
- AI belligerents evaluate war exhaustion, treasury bankruptcy, and warscore to sign peace autonomously across simulated months/years, or the user can broker/dictate terms in the **Peace Negotiation** UI.

### Great Power Diplomatic Crises & Congresses
- High-tension flashpoints (sustained `75%+` provincial separatism backed by a rival, disputed strategic chokepoints, or disputed `v0.3.1` monarch succession crises) trigger a multi-power **Diplomatic Crisis / Congress** instead of an immediate isolated war.
- Great Powers take sides (`Back Demand` vs. `Back Defender` vs. `Abstain`) with escalating tension: either the weaker bloc yields (**Compromise Peace**: liberate state, grant Autonomous charter, cede province, or install claimant) or tension crosses `100%` into a **Great Power War**.

---

## Map Lenses, HUD Domain Switcher & Global Diplomacy Ledger (`v0.4.3`)

- **4 Diplomatic Map Lenses** (mutually exclusive with Economic & Political choropleths via shared active-lens coordination, clickable cell tooltips, floating legend, `Layers` tab controls, and clean `#diplomaticLensFill` / `#diplomaticLensFlows` `.map` save stripping):
  1. **Power Blocs & Spheres** (multilateral coalition & Great Power patronage shading).
  2. **Great Powers & Infamy / Threat** (Great Power rank cores + aggressive expansion heatmap).
  3. **Active Wars & Occupation Fronts** (belligerent alliances, occupied provinces, and diplomatic flashpoints).
  4. **Diplomatic Stance & Opinion** (selected-state `-100..+100` opinion choropleth with treaty status overlays).
- **Floating Map HUD Refactor (Clean Domain Switcher):** Upgrades the single HUD bar so Quick Layers remain pinned alongside a compact **`Econ | Pol | Diplo` Lens Domain Switcher** (displaying 4 active-domain lens buttons at a time without toolbar bloat) plus quick buttons for all 3 Global Ledgers (**Econ**, **Politics**, **Diplomacy**), while keeping all 12+ lenses accessible inside the `Layers` panel.
- **`Global Diplomacy Ledger` Dialog:** 6-tab world diplomatic center mirroring Economic & Political Ledgers (**Great Powers**, **Power Blocs & Treaties**, **Subjects & Liberty Desire**, **Active Wars & Truces**, **Diplomatic Crises & Congresses**, **Chronicle & Trends**) with unified `+1 Mo / +1 Yr / +5 Yr / Reset / Auto-roll Shocks / Allow Secessions / Allow AI Wars / Allow Border Changes` controls and **CSV** & Landscape **PDF Report** exports.

---

## Phased Delivery Roadmap (`v0.4.0 – v0.4.3`)

| Release | Target Deliverables |
| --- | --- |
| **`v0.4.0`** | Bilateral Opinion (`-100..+100`) & Trust Drivers, Great Power Rankings, Structured Bilateral Treaties (`Alliance`, `Defensive Pact`, `Non-Aggression`, `Guarantee`, `Military Access`, `Tribute`, `Truce`), upgraded `StateOverview` Diplomacy Action Desk (`Simulation Mode` vs. `Instant Sandbox`) + CSV/PDF report, and legacy backfill |
| **`v0.4.1`** | Full 5-Tier Subject System (`Tributary`, `Vassal`, `Protectorate`, `March`, `Personal Union`), Treasury Tributes & Liberty Desire (`Support Independence`), Royal Marriages & Succession Claims, Multilateral Power Blocs, Infamy/Threat, and Anti-Hegemonic Coalitions |
| **`v0.4.2`** | Active War Tracker (Casus Belli, Warscore, War Exhaustion linked to `Economy` & `Unrest`), Hybrid Macro + Regiment Map Simulation (front advances, field clashes, province occupation synced with `BattleScreen`), Peace Negotiation Table (with opt-in `Allow Border Changes`), and Great Power Diplomatic Crises / Congresses |
| **`v0.4.3`** | 4 Diplomatic Map Lenses (`Layers` + interactive legends + hover tooltips + save stripping), Floating Map HUD `Econ \| Pol \| Diplo` Domain Switcher, and 6-tab `Global Diplomacy Ledger` dialog with unified sim controls, trends & CSV/Landscape PDF exports |
