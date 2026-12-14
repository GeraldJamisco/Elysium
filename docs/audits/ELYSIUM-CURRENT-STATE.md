# Elysium — Current State Audit

**Date:** 20 October 2026  
**Repository:** `C:\xampp\htdocs\Elysium`  
**Audited revision:** `a94a608` (`First commit of this big project`), working tree clean before this audit's evidence files were added.  
**Audit type:** read-only product, visual and QA audit. No source, configuration, dependency, geometry, diagnostic, test or acceptance-criteria change was made.  
**Running build:** `npm run dev`, `http://localhost:5173/`  
**Primary evidence:** `qa/audit-20261020/`

---

## Scope and method

The audit checked the experience as it actually runs, not merely whether code exists:

- Orbit → Eagle → Walk, including real DOM clicks and keyboard events.
- Orbit survey register, site card, Eagle HUD, search, arrival and Walk.
- Community Hall interior entry through the real `E` interaction.
- Human presence at street level and from Eagle at several camera heights.
- Existing QA suites, run without weakening any assertion.
- Render counts, scene statistics, road graph, pedestrian graph, junction classifications and collision data through the app's own `window.MC` diagnostics.

Two measurement environments were used:

1. **Headless Chrome with SwiftShader**, the environment most of the existing QA scripts use. Reliable for state and scene data; unreliable for wall-clock movement and frame rate.
2. **Headed Chrome with the machine's GPU**, used for screenshots and a separate visibility A/B test. The audit browser reported `ANGLE (Intel, Intel(R) UHD Graphics, Direct3D11)`.

Visual judgements are deliberately separated from implementation claims. A feature existing and a feature being legible are not the same result.

---

## A. Status

### Executive summary

The current build is a functioning three-stage experience, not a mock-up:

- **Amarine** renders as an orbital planet with a survey register.
- **Veridian Cap** is the single settled site and can be entered.
- The stage loop **Orbit → Eagle → Walk → Eagle → Orbit** works, including transition locking and the F/Enter/Esc keys.
- The built town has a classified road network, five junction classes, signals, roundabouts, pedestrian crossings, a park, a stadium reservation, interiors and 42 routed agents with six activities.
- Search and arrival work for four authored places, including The Reach Road from Walk.
- The Community Hall can be entered, has interior collision, and can be exited.

The historical claims are **mostly accurate but not exactly current**:

| Claim | Current result |
|---|---|
| Amarine planet | **Verified** |
| Veridian Cap is the first settlement | **Verified** in the running world and site register |
| Orbit → Eagle → Walk | **Verified** |
| Place discovery and search/navigation | **Verified**; the Enter-key conflict was fixed and regression-tested in the post-fix addendum |
| Spatial grammar and regional zones | **Verified** structurally; seven zone labels sampled |
| Classified connected road network | **Verified at the 900 m audit scope**: 410/410 nodes, one component |
| Signals / roundabouts / crossings | **Verified**: 9 signal-controlled, 2 roundabouts, 63 crossing-controlled junctions |
| Stadium reservation clear | **Verified structurally**: zero authored or procedural building bodies inside it |
| 42 agents, cap 80 | **Verified**: population 42, test cap 80 |
| Six activities | **Verified**: VISITOR, COMMUTER, RESIDENT, CIVIC_USER, PARK_USER, SHOPPER |
| Phase 10A.1 aggregated representations | **Implemented and running**, but **Eagle readability remains unresolved visually** |
| Proposed Phase 10A.2 Ground-Level Activity Traces | **Not implemented**; no trace code found |
| Acceptance 65/65 | **Not reproduced.** Current exact result: **64/65** |
| Connectivity 410/410, one component | **Verified** at the documented scope |
| Walkability 18/18 | **Verified** |
| No unexplained road terminals | **Verified** by `street-terminals.cjs` |
| No console errors | **Verified**: no page errors; one Three.js shader precision warning |
| Human simulation zero violations over 180 s | **Verified** |

### The two headline corrections

1. **Acceptance is 64/65, not 65/65.** The single failure is check `[51]`, a fixed-4-second Walk movement test under SwiftShader. It is a harness/timing false negative, not a world movement defect. The exact log is preserved.
2. **Eagle readability is still unresolved.** The 10A.1 aggregate markers exist and switch correctly, but their visible footprint is only about **0.017–0.025% of a 1280×800 frame** at 170–254 m camera height. They are not readable as people or as meaningful groups at normal Eagle altitudes. This is a presentation gap, not a simulation failure.

---

## B. Evidence

### B1. Architecture and dependencies

The project is a vanilla ES-module Three.js application built with Vite. There is no UI framework and no application test runner in `package.json`.

**Runtime dependencies**

| Dependency | Version | Role |
|---|---|---|
| `three` | `^0.186.0` | Rendering, geometry, instancing, controls |
| `pngjs` | `^7.0.0` | Pixel work / QA support |
| `vite` | `^8.3.0` (dev) | Dev server and production build |

**Main module structure**

| Area | Files | Responsibility |
|---|---|---|
| Boot / orchestration | `src/main.js`, `src/scene.js`, `src/cameraControls.js`, `src/config.js` | Renderer, stage state machine, input, HUD, search wiring, interiors, diagnostics |
| Planet / survey | `src/globe.js`, `src/world.js`, `src/nav/places.js`, `src/nav/survey.js`, `src/nav/search.js`, `src/nav/locator.js` | Amarine, site register, four Veridian Cap places, search, arrival |
| Settlement field | `src/procedural/settlement.js`, `src/zones.js`, `src/chunk.js`, `src/world.js` | 52 settlements, seven zone labels, chunked procedural surroundings |
| Authored town | `src/city/layout.js`, `src/city/district.js`, `src/city/architecture.js` | Blocks, buildings, park, civic buildings, stadium reservation |
| Movement / collisions | `src/collision.js`, `src/city/pednet.js`, `src/city/interiors.js` | Body registry, pedestrian network, interior bodies and entry |
| Junctions / roads | `src/city/junctions.js`, `src/procedural/roads.js` | Road classes, junction classes, controls |
| People | `src/city/people.js` | 42 agents, six activities, routes, individual/aggregate rendering |

`main.js` exposes `window.MC` diagnostics. This is how the audit could read live scene state without touching project code.

**Build result:** `npm run build` succeeded in 2.48 s, transforming 47 modules. Output was 965.10 kB JS (267.30 kB gzip). Vite warned that the chunk exceeds 500 kB. The build is functional; the warning is a load-time risk, not a blocker.

**Important repository-state note:** the README is a high-level design document, not a current-state description. It still uses the older names **Orin Hollow** and **Meridian Cut**, while the running world uses **Amarine** and **Veridian Cap**. `package.json` is likewise named `meridian-cut`. Do not treat those names as evidence that the running world is wrong.

### B2. Phase-by-phase verification

| Phase / claim | Verdict | Evidence |
|---|---|---|
| Planet Amarine in Orbit | **PASS** | Orbit screenshot; acceptance check `[2]` finds the planet in its expected 55–65% viewport range at distance 137; HUD reads `AMARINE · ORBITAL SURVEY` |
| Survey register 10 sites / 1 settled | **PASS** | Orbit register shows ten sites and one settled entry; Veridian Cap card is the only enterable one |
| Site card and commit-to-enter | **PASS** | Real `.reg-site[data-id="veridian-cap"]` click → `.c-go` click → Eagle |
| Orbit → Eagle transition and lock | **PASS** | Acceptance checks `[7]–[13]`; transition clears |
| Eagle controls | **PASS** | Acceptance checks `[12]–[16]`: drag orbit, zoom, WASD/arrow pan |
| Eagle HUD | **PASS** | `VERIDIAN CAP · SETTLEMENT SURVEY`; F/Enter/Esc instructions present |
| Search / four places | **PASS with defect** | “hall” → Community Hall; Walk “reach” → The Reach Road; arrival coordinates are real. Enter-key path has an input conflict (D1) |
| Eagle → Walk | **PASS** | Arrival at `[-22.25, 2.05, -8.55]` for the Hall; spawn at `[-22, 2.05, -30.75]` |
| Walk → interior | **PASS** | Real `E` entry sets `ws.interiorId = 'lounge'`; camera at `[-40.5, 2.05, -8.55]`; interiors visible |
| Interior collision | **PASS** | Acceptance checks `[53]–[58]`: 23 interior bodies, 1,814 exterior bodies, wall blocks, filters isolate interior bodies, exit clears filter |
| Walk → Eagle → Orbit | **PASS** | Acceptance checks `[59]–[64]`: Esc after interior returns Eagle, then Orbit; no wedged transition |
| 52 settlements | **PASS** | Live settlement catalogue returned 52 entries |
| Seven regional zone labels | **PASS** | Sampled 41×41 grid over 4 km: agricultural, hinterland, industrial, rural-settled, suburban, urban-core, urban-edge |
| Road graph at 900 m | **PASS** | 515 segments, 410 nodes, 410/410 reachable, one component, 0 unreachable edges |
| Road classification | **PASS** | 16 authored, 49 regional, 28 collector, 188 arterial, 234 street segments |
| Junction classification | **PASS** | 125 junctions: 51 LOCAL, 45 MAJOR, 14 REGIONAL, 10 STRATEGIC, 5 NEIGHBOURHOOD |
| Junction control | **PASS** | 63 CROSSING, 51 NONE, 9 SIGNAL, 2 ROUNDABOUT |
| Stadium reservation | **PASS structurally** | Reservation bounds `x 106.48–222.45, z 124.84–222.23`; zero building bodies inside; access point lies in the reservation |
| Walkability | **PASS** | 7 routes, 18/18 legs reachable, worst detour 1.67 |
| Street terminals | **PASS** | 40 terminals, 0 UNEXPLAINED, 0 SHOULD_CONNECT, 0 ending at a building |
| Human presence, 180 s | **PASS** | 42 agents; 0 route failures, reroutes, stuck agents, in-building agents, carriageway walkers or out-of-town agents |
| Phase 10A.1 aggregation | **IMPLEMENTED / VISUAL FAIL** | 12–13 groups at 42 active agents in Eagle; 42/42 individual figures in Walk; markers are not legible at normal Eagle heights |
| Production build | **PASS with warning** | 47 modules, 965.10 kB JS, chunk-size warning |

### B3. Test commands and actual results

The project's QA scripts expect a server on port 5173 and `puppeteer-core`. `puppeteer-core` is **not** a project dependency; for this audit it was installed outside the repository at `%TEMP%\qa-deps` and exposed with `NODE_PATH`. This kept the repository untouched.

| Command | Actual result | Log |
|---|---|---|
| `node mc-acceptance.cjs` | **64 PASS / 1 FAIL** | `qa/audit-20261020/acceptance.log` |
| `node qa/road-audit.cjs` | **PASS**, exit 0; 410/410 nodes, one component | `qa/audit-20261020/road-audit.log` |
| `node qa/walkability.cjs` | **PASS**, exit 0; 18/18 legs, worst ratio 1.67 | `qa/audit-20261020/walkability.log` |
| `node qa/street-terminals.cjs 900` | **PASS**, exit 0; 40 terminals, 0 unexplained | `qa/audit-20261020/street-terminals.log` |
| `node qa/human-presence.cjs 180` | **PASS**, exit 0; 42 agents, zero violations | `qa/audit-20261020/human-presence.log` |
| `node qa/perf.cjs` | Completed; **SwiftShader**, 3.1–3.8 s/frame | `qa/audit-20261020/perf.log` |
| `npm run build` | **PASS**; 47 modules, 965.10 kB JS | `qa/audit-20261020/build.log` |

#### Acceptance failure in detail

```
FAIL  [51] Walk moves player from spawn position — pos=-22,2,-30.9
```

The check is:

```js
check('Walk moves player from spawn position',
  posAfterWalk && (posAfterWalk[0] !== -22 || Math.abs(posAfterWalk[2] - (-30.8)) > 0.3),
  `pos=${posAfterWalk ? posAfterWalk.join(',') : 'null'}`);
```

It holds forward for a **fixed 4,000 ms wall-clock**, then requires a **0.3 m** change. Under SwiftShader the page renders at roughly 1 frame per second; the walk update clamps `dt` to 0.05 s, so four seconds of wall time produce only a few simulation steps. The player moved 0.1 m, below the threshold. Earlier movement checks in the same run passed, and check `[52]` confirms the position is finite. This is a **test-environment timing defect**, not evidence that walk movement is broken.

No assertion was changed. The exact failure is retained so the historical 65/65 claim can be corrected or the test can later be made frame-based.

#### Console state

- **No page errors and no uncaught exceptions** in the acceptance, human-presence or headed capture runs.
- One Three.js warning is present:
  `THREE.WebGLProgram: Program Info Log: ... warning X4122: ... cannot be represented accurately in double precision`.
- The current build does **not** show the older `THREE.Material: parameter 'color' has value of undefined` warnings found in `dev-server.log`.
- The capture script records `consoleWarnings: 0` because its filter only catches `type === 'warning'`; the live console type was `warn`. The warning is real, but it is a shader precision warning, not a page error.

### B4. Visual findings

Screenshots are in `qa/audit-20261020/screens/`; visibility A/B captures are in `qa/audit-20261020/visibility/`.

#### Orbit

![Orbit](../../qa/audit-20261020/screens/01-orbit.png)

The opening view reads correctly: a lit planet against a star field, land and water, the orbital survey register, and markers. The survey register is the strongest presentation surface in the build. The planet is relatively small but framed deliberately, and it is clear that Veridian Cap is the settled site.

#### Eagle

![Eagle at 300 m](../../qa/audit-20261020/screens/02-eagle-300.png)

At 300 m the town is legible as a town: park, roofs, streets, the civic block and the road leaving east. It is not a convincing *living* town at this height. The 10A.1 aggregate markers are present in the statistics but not identifiable in the image.

The same is true at the 220 m and 500 m captures. At 140 m the town reads better, but people are still not a clear layer.

The A/B visibility experiment quantified this. With the people mesh visible and then hidden, the difference in a 1280×800 frame was:

| Camera height | Mode | Groups drawn | Changed pixels | Share of frame | Changed px per group |
|---:|---|---:|---:|---:|---:|
| 107.0 m | individual | 42 agents | 91 | 0.009% | — |
| 169.6 m | aggregate | 15 | 255 | 0.025% | 17.0 |
| 204.5 m | aggregate | 12 | 232 | 0.023% | 19.3 |
| 244.0 m | aggregate | 11 | 213 | 0.021% | 19.4 |
| 253.6 m | aggregate | 8 | 178 | 0.017% | 22.2 |

The files named `alt-340` and `alt-500` in that experiment were set by eyepiece distance; the table reports the measured camera height, not the filename label. The conclusion does not depend on the label: at every tested Eagle height the whole visible population changes only **0.017–0.025%** of the frame, and each group contributes a handful of changed pixels. Visual inspection confirms the markers disappear into roofs, streets and the park.

This is the unresolved objective. The aggregate representation is technically present and correctly switches at the AGG_ON/AGG_OFF thresholds, but it does not yet satisfy “readable human presence from Eagle.”

#### Walk

![Walk at the Hall](../../qa/audit-20261020/screens/04-walk-hall.png)

Street level is the strongest visual layer. The Hall frontage, paving, lamps, benches, planting and skyline are coherent. At the Hall, three figures were visible; on The Green, figures were visible when nearby; at the default spawn, the street could read empty because 42 agents are distributed over the town.

The simulation and the visual experience are not the same thing. The human-presence test proves agents are routed and lawful; it does not prove the player sees people often enough for the town to feel inhabited. The current result is “present but sparse,” not “absent.”

#### Interior

![Community Hall interior](../../qa/audit-20261020/screens/05-interior.png)

The Hall interior is fully modeled, with furniture, glazing, lighting and a readable room boundary. Entry and exit work. It is a real interior, not a painted backdrop. No agents were inside during the audit; the human-presence test also reports zero in-building agents.

#### Search

![Search result for the Hall](../../qa/audit-20261020/screens/03-search-hall.png)

The search panel is readable, returns a single well-described result for “hall,” and the click path works. Search is not decorative: the Hall arrival coordinate is real and puts the player at the west frontage. The Enter-key path has a genuine input conflict (D1).

#### Stadium reservation

The reservation is structurally clear: no authored buildings and no procedural building bodies inside its bounds, and its access point is inside the reservation. It was **not** visually inspected from a dedicated camera position in this audit; the check is data-level.

---

## C. Defects and unresolved quality risks

### D1 — Search Enter descends immediately instead of easing the Eagle survey

**Severity:** Medium  
**Status:** Genuine, reproducible  
**Evidence:** `qa/audit-20261020/search-enter-test.json`; live DOM test; source review.

Reproduction:

1. Enter Eagle at Veridian Cap.
2. Open **Find a Place**.
3. Type `hall`.
4. Press **Enter**.

Observed: the first sample 200 ms later is already `walk`, and the camera is at the Hall arrival point `[-22.25, 2.05, -8.55]`.

Expected by design: the search should commit the place, keep the player in Eagle, ease the survey target toward the Hall, and show “Community Hall · press F to arrive.” The search module itself documents that it “never owns a stage transition.”

Mechanism:

- `src/nav/search.js` `onKey()` handles Enter with `preventDefault()` and `commit()`, but does **not** call `stopPropagation()`; the Escape branch does.
- `commit()` calls `setOpen(false)`, which synchronously blurs the search input.
- The same keydown then reaches the `window` listener in `src/main.js`. `isTyping()` is already false because the input was blurred, so the global Enter path calls `onDescend()`.
- Because `goToPlace()` set `pendingArrival`, the player is placed directly at the Hall.

Clicking the same result instead of pressing Enter keeps the stage in Eagle and starts the target ease. Under the harness's low frame rate the ease advanced only 0.4 m in 2.4 s; that slowness is a measurement artifact, not the bug. An earlier capture recorded `targetAfter [0,0,0]`; that was this same Enter event ordering, not evidence that search failed to set a target.

This is a small, well-localized input bug. It should not be fixed as part of this audit, and it should be covered by a regression test when fixed.

**Post-fix status (20 October 2026):** Fixed in a follow-up defect task. The original failure and the corrected run are retained in the post-fix addendum below.

### D2 — Eagle human presence is not visually legible

**Severity:** High for the Phase 10A objective  
**Status:** Unresolved objective, not a simulation defect  
**Evidence:** `02-eagle-140/220/300/500.png`, `visibility.json`, `visibility/*.png`.

The 10A.1 representation switches correctly, preserves group positions and keeps all 42 agents alive. The failure is perceptual: 8–15 groups occupy 178–255 pixels in a 1280×800 frame, and those pixels do not read as people, density or activity. At 300–500 m the town reads as architecture with no human layer.

Do not treat the existence of aggregate draw calls, or a 64/65 acceptance run, as visual acceptance. The acceptance suite does not encode Eagle readability.

### D3 — Acceptance 65/65 is not reproducible in the audit environment

**Severity:** Low (QA), but it invalidates a historical claim  
**Status:** Confirmed measurement artifact in check `[51]`  
**Evidence:** `acceptance.log`.

The fixed 4-second wall-clock movement check fails under SwiftShader because the simulation only advances a few clamped steps. The correct statement today is **64/65**, with the failure explained. The assertion should not be weakened to hide it; a frame-based or simulation-time wait is the appropriate future fix.

### D4 — QA scopes and counts are not fully reconciled

**Severity:** Low  
**Status:** Evidence hygiene issue  
**Evidence:** `road-audit.log` and `street-terminals.log`.

- `road-audit.cjs` reports **410 graph nodes** and **38 stubs**.
- `street-terminals.cjs` reports **416 graph nodes** and **40 terminals**.

Both pass within their own definitions, and neither result contradicts the main connectivity or terminal claims. But the two scripts do not describe exactly the same graph, so their counts should not be quoted interchangeably. The capture script also under-reports warnings as described above. These are tooling-quality issues, not world defects.

### D5 — Documentation and project metadata are stale

**Severity:** Low  
**Status:** Confirmed  
**Evidence:** `README.md`, `package.json`.

The README still describes **Orin Hollow** and **Meridian Cut** as the planet and first settlement. The running world uses **Amarine** and **Veridian Cap**. `package.json` is still named `meridian-cut`. The README also describes a broader product vision that is not all implemented. It is useful as design intent, but it is not a reliable current-state document.

### D6 — Residual street-network quality items

**Severity:** Low  
**Status:** Observed, not a claim violation  
**Evidence:** `road-audit.log`, `street-terminals.log`.

- 38 road-graph stubs exist, but all 40 logical terminal ends are classified with a spatial reason: 0 unexplained, 0 should-connect, 0 ending at a building.
- 13 non-regional road segments are marked “barren” by the road audit (no parcel served). That may be legitimate edge/access road, but it deserves a design review before the road network is called finished.
- 2 terminals lack a pedestrian exit; 1 terminal lies inside a protected space. These are small walkability/edge-treatment items, not failures of the 18/18 route test.

### D7 — Build size and performance headroom are unproven

**Severity:** Low–Medium  
**Status:** Open performance risk  
**Evidence:** `build.log`, `perf.log`, `perf-live.json`.

The production JS bundle is 965.10 kB (267.30 kB gzip), and Vite warns about the 500 kB chunk threshold. The render budget is about 1.1 M triangles in Eagle and 1.1 M in Walk. The machine's integrated GPU sample was around 18–19 fps at 1280×800, but the measurement environment was not controlled enough to call that a definitive product frame rate. The project has no agreed frame-time budget or automated performance assertion.

---

## D. Performance baseline

### Valid render-budget baseline

These counts are stable and useful. They were captured at **1600×900** in headed Chrome through the app's own renderer statistics.

| View | Draw calls | Triangles | Meshes | Collision bodies | Chunks |
|---|---:|---:|---:|---:|---:|
| Orbit | 48 | 47,912 | 288 | 1,399 | 177 |
| Eagle, 300 m distance | 69 | 1,118,311 | 647 | 1,837 | 449 |
| Eagle, 220 m distance | 80 | 1,113,986 | 696 | 1,837 | 491 |
| Eagle, 140 m distance | 118 | 1,109,576 | 696 | 1,837 | 491 |
| Eagle, 500 m distance | 134 | 1,210,303 | 695 | 2,214 | 488 |
| Walk, Hall | 152 | 1,078,920 | 548 | 2,214 | 375 |
| Interior | 161 | 1,098,773 | 551 | 2,214 | 375 |
| Walk, The Green | 165 | 1,087,739 | 500 | 2,214 | 341 |
| Walk, spawn | 166 | 1,088,203 | 504 | 2,214 | 342 |

The town is roughly **1.1 M triangles** in Eagle and Walk. That is a real rendering budget, and the draw-call count is modest for a scene of this density.

### Frame-time evidence, correctly labelled

`qa/perf.cjs` runs under **headless SwiftShader**:

| View | Calls | Triangles | ms/frame |
|---|---:|---:|---:|
| Eagle district plan | 145 | 1,130,565 | 3,822.9 |
| Eagle district centre | 74 | 1,106,174 | 3,165.8 |
| Eagle Hall and park | 98 | 1,099,891 | 3,429.3 |

These are **software-renderer measurements**, useful only to prove the script and scene run. They must not be quoted as game performance.

A separate headed 1280×800 sample produced 53.5, 55.3 and 54.2 ms/frame (about 18–19 fps) at three Eagle views, with 67–98 draw calls and 1.10–1.11 M triangles. That is a more realistic signal, but it was a single uncontrolled run and may include window/compositor throttling. It is **not** enough to declare a 60 fps target passed or failed.

**Bottom line:** the project has a valid render-budget baseline and **no valid, controlled wall-clock FPS baseline**. Performance is an open risk, not a proven defect.

---

## E. Phase status and unresolved objectives

### Current phase

The code is **post-Phase 10A.1 and pre-Phase 10A.2**. The evidence for this is:

- The aggregation code and comments in `src/city/people.js` are Phase 10A.1.
- Prior evidence exists under `qa/phase10a1c/`.
- No Phase 10A.2 code, trace layer or evaluation exists in `src/`.
- The current git history has no phase commits beyond the initial import.

The core world systems are present: planet, settlement, roads, junctions, collisions, pedestrian network, interiors, people and stage loop. The remaining gap is **presentation of human activity from Eagle**, not missing geometry or missing simulation.

### Unresolved objectives

1. **Make human presence readable from Eagle.** 10A.1's aggregate markers are implemented but not perceptually sufficient. This is the next product problem.
2. **Resolve the search Enter conflict.** Small input bug; independent of the world.
3. **Correct the acceptance record.** Current truth is 64/65 with a timing explanation, not 65/65.
4. **Reconcile QA scopes and documentation.** The road/terminal scripts and README/package metadata should describe the current Amarine/Veridian Cap world.

### What should not be inferred

- 64/65 does not mean the world is broken.
- 410/410 does not mean every road is useful; 13 barren segments and 2 pedestrian-exit gaps remain.
- 42 agents does not mean the town feels inhabited; visual density is a separate result.
- Phase 10A.1 being implemented does not mean Eagle readability is solved.

---

## F. Recommendation: evaluate Phase 10A.2 before implementing it

**Recommended next task:** a **Phase 10A.2 evaluation spike for Ground-Level Activity Traces**, with no world modification and no production implementation until the evaluation is approved.

The evaluation should answer one question: *can a player, from Eagle, perceive where people are and what they are doing without losing the world's restraint?*

Suggested evaluation plan:

1. **Define the visual task.** At 140, 220, 340 and 500 m, can a player locate the busiest place, distinguish a busy street from a quiet one, and see direction/flow? Use a short timed task, not only screenshots.
2. **Use real agent data.** Traces must derive from the 42 live agents and their routes, not decorative loops or invented pedestrians. The current `people.js` data already supports this.
3. **A/B against the current aggregate layer.** Capture the same fixed viewpoints with and without traces, and report changed-pixel footprint, contrast against roofs/green, occlusion and legibility. The current A/B method in `qa/audit-20261020/visibility.cjs` is a reusable starting point.
4. **Protect Walk.** Traces must not replace or obscure individual figures at street level. Check the Hall, The Green, Lantern Row and spawn.
5. **Measure cost.** Record draw calls, triangles and frame time at 42 agents, with traces on and off. Do not accept a visual improvement that silently breaks the current budget.
6. **Regress the existing systems.** Re-run acceptance, road, walkability, terminals and human-presence tests; verify search and interiors; confirm no new console errors.
7. **Make visual acceptance explicit.** A phase should not be called complete because an aggregate buffer exists. Define the minimum legibility result before implementation.

Do **not** start Phase 10A.2 implementation from this report alone. The recommendation is to evaluate the concept and its acceptance criteria first.

---

## G. Files changed

### Project source

**None.** No file under `src/`, `public/`, `index.html`, `vite.config.js`, `package.json` or the existing QA/acceptance scripts was edited.

### Added audit evidence (untracked)

- `docs/audits/ELYSIUM-CURRENT-STATE.md` — this report.
- `qa/audit-20261020/acceptance.log`
- `qa/audit-20261020/road-audit.log`
- `qa/audit-20261020/walkability.log`
- `qa/audit-20261020/street-terminals.log`
- `qa/audit-20261020/human-presence.log`
- `qa/audit-20261020/perf.log`
- `qa/audit-20261020/perf-live.json`, `perf-live.log`
- `qa/audit-20261020/build.log`
- `qa/audit-20261020/search-enter-test.json`
- `qa/audit-20261020/capture.cjs`, `live-audit.json`, `capture.log`
- `qa/audit-20261020/screens/01-orbit.png` … `08-walk-spawn.png`
- `qa/audit-20261020/visibility.cjs`, `visibility.json`, `visibility.log`
- `qa/audit-20261020/visibility/*.png`
- `qa/audit-20261020/perf-live.cjs`

### Generated, ignored output

- `dist/` was rebuilt by `npm run build`. It is gitignored.

`git status` before the report was written showed only `?? qa/audit-20261020/`; the tree was otherwise clean.

---

## H. Confidence and unverified items

### Confidence

| Finding | Confidence | Reason |
|---|---|---|
| App boots and stage loop works | **High** | Multiple real DOM/keyboard runs and acceptance checks |
| 410/410 road connectivity at 900 m | **High** | Reproduced exact script, one component |
| 18/18 walkability | **High** | Reproduced exact script |
| 0 unexplained terminals | **High** | Reproduced exact script |
| 42 agents, six activities, zero 180 s violations | **High** | Reproduced exact script, live diagnostics |
| Stadium reservation has no buildings | **High** | Authored and procedural body query |
| Acceptance is 64/65, not 65/65 | **High** | Exact log and known timing cause |
| Search Enter descends immediately | **High** | Reproduced with DOM/key events; source mechanism confirmed |
| Eagle aggregate markers are not legible | **High** for the tested views | Pixel A/B plus visual inspection |
| Search Enter is unintended | **Medium–High** | Contradicts the search module's own “never owns a stage transition” contract |
| Headed 18–19 fps is representative | **Low–Medium** | Single uncontrolled run; possible throttling |
| All 52 settlements are visually acceptable | **Low** | Only Veridian Cap was entered and inspected |

### Unverified or out of scope

- Dedicated visual inspection of the **stadium reservation** from a close Eagle camera.
- Visual quality of the other **51 settlements**; only the catalogue count and the Veridian Cap world were inspected.
- Human simulation beyond **180 s**; no long-duration soak.
- Controlled frame-time testing on representative target hardware, multiple GPUs and different viewport sizes.
- Mobile, touch, accessibility, gamepad, audio and save/load behavior.
- A historical fresh run that reproduces **65/65**; the current audit could not.
- Whether any physical-keyboard difference exists beyond the DOM/`page.keyboard` path used here. The event propagation mechanism is source-level and should behave the same.
- Visual acceptance of Phase 10A.2 traces, because that phase has not been implemented.

---

## Post-fix addendum — search Enter conflict

**Status:** Fixed and regression-tested on 20 October 2026.

**Root cause confirmed:** the search field's `keydown` listener handles Enter, calls `preventDefault()`, and commits the result. `commit()` closes the panel and synchronously blurs the input. The same `keydown` then bubbles to the global `window` listener; `isTyping()` is now false because the input is no longer focused, so the global Enter branch descends from Eagle. Because `goToPlace()` had already set `pendingArrival`, the player is placed directly at the place instead of remaining in the survey.

**Fix:** in `src/nav/search.js`, the Enter branch now calls `e.stopPropagation()` before `commit(cursor)`, matching the existing Escape branch. This prevents the committed search key from reaching the global stage handler. Clicking a result is unchanged, and F/Enter outside the search field still descend normally.

**Regression test:** `qa/search-enter.cjs` passed **28/28 checks** with `SEARCH_ENTER_EXIT=0`:

- Hall via keyboard: stage remains Eagle, search closes, arrival instruction shows, target eases toward the Hall, no automatic descent.
- Hall via result click: same behavior, including target easing.
- The Green, Lantern Row and The Reach Road: search and explicit-F arrival all work.
- Enter outside search still descends to Walk.
- No new console errors.

Evidence: `qa/audit-20261020/search-enter-before.log` (pre-fix failures), `qa/audit-20261020/search-enter-fixed2.log` (post-fix pass), and `qa/audit-20261020/search-enter-fixed.log` (an earlier post-fix run that covered the first 25 checks before the log was interrupted).

**Acceptance:** the post-fix exact `mc-acceptance.cjs` run passed **65/65** with console errors `NONE` (`qa/audit-20261020/acceptance-after-search-fix.log`). This does not retire the check-51 timing issue: the audit run failed the same check at `pos=-22,2,-30.9`, while this run passed at `pos=-22,2,-31.1`, barely over the unchanged 0.3 m threshold after the unchanged fixed 4-second wait. The result is still environment-sensitive under SwiftShader.

**Build:** `npm run build` passed; 47 modules, 965.12 kB JS, same chunk-size warning.

**Scope:** no world geometry, roads, intersections, buildings, interiors, pedestrian graph, agents, human LOD, activity traces, camera-stage architecture or acceptance thresholds were changed.

---

## Evidence index

| Evidence | Location |
|---|---|
| Orbit, Eagle, Walk, Hall, interior screenshots | `qa/audit-20261020/screens/` |
| Live scene metrics, agent list, search state | `qa/audit-20261020/live-audit.json` |
| Acceptance run (64/65) | `qa/audit-20261020/acceptance.log` |
| Road graph | `qa/audit-20261020/road-audit.log` |
| Walkability | `qa/audit-20261020/walkability.log` |
| Street terminals | `qa/audit-20261020/street-terminals.log` |
| 180 s human presence | `qa/audit-20261020/human-presence.log` |
| SwiftShader performance | `qa/audit-20261020/perf.log` |
| Headed performance sample | `qa/audit-20261020/perf-live.json` |
| Eagle marker visibility A/B | `qa/audit-20261020/visibility.json`, `visibility/` |
| Search Enter defect | `qa/audit-20261020/search-enter-test.json` |
| Search Enter regression, pre-fix / post-fix | `qa/audit-20261020/search-enter-before.log`, `search-enter-fixed2.log` |
| Post-fix acceptance | `qa/audit-20261020/acceptance-after-search-fix.log` |
| Post-fix build | `qa/audit-20261020/build-after-search-fix.log` |
| Production build | `qa/audit-20261020/build.log` |

---

## Final A–H checklist

| Required section | Result |
|---|---|
| **A. Status** | Functioning three-stage experience; audit run **64/65**, post-fix run **65/65** but check 51 remains timing-sensitive; Eagle readability unresolved |
| **B. Evidence** | Architecture, phase verification, exact test commands/results and visual captures above |
| **C. Defects** | D1 search Enter (fixed and regression-tested); D2 Eagle readability; D3 acceptance timing; D4 QA scope drift; D5 stale docs; D6 residual street items; D7 performance headroom |
| **D. Performance** | Valid render budget: 47.9 k tris Orbit, ~1.1 M tris Eagle/Walk; no valid controlled FPS baseline |
| **E. Phase status** | Post-10A.1, pre-10A.2; core world complete; human legibility is the unresolved objective |
| **F. Recommendation** | Evaluate Phase 10A.2 Ground-Level Activity Traces; do not implement yet |
| **G. Files changed** | No project source changed; audit evidence and this report added; `dist/` rebuilt and ignored |
| **H. Confidence** | High on runtime counts and reproductions; medium–low on visual/perf generalizations and distant settlements |

**Audit stops here. No world modification was made. Explicit approval is required before any Phase 10A.2 implementation.**
