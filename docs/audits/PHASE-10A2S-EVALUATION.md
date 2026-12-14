# PHASE 10A.2S — TEMPORAL ACTIVITY ACCUMULATION EVALUATION

**Date:** 2026-10-21
**Scope:** Evaluation prototype only. **No production source, world, geometry, roads, buildings, pednet, agents, LOD or activity code was modified.**
**Recommendation: PROCEED TO A BOUNDED IMPLEMENTATION** (bounded engine-side accumulator; conditions in §8)

---

## 1. Prototype design and evidence sources

Authoritative source remains the live `MC.people.state` instance. Phase 10A.2R's report and
prototype were re-read first; no proxy was invented for any event.

The QA poller (page-side `setInterval`, 250 ms) observes **only**:

| Evidence | Observable used | Honest caveats |
| --- | --- | --- |
| **Movement (traversal)** | An agent's route **leg index advancing** (`a.leg > prevLeg`); one increment per crossing, per segment, over the observed leg delta. Never inferred from a whole planned route. | An agent standing still (dwell) contributes nothing; segment counts include several segments in one bound if the poll catches a jump — bounded by `STRENGTH_CAP = 8`. |
| **Destination use (arrival)** | Agent state **transitioning** into `ARRIVED`/`ACTIVE` while holding a dest node, counted once per transition, at that node, weighted by the building's real `purpose` (via `_doorOf` → `_buildings`). | Arrival events are **sparse** (~0.7/min population-wide in this run) because agents dwell long; short decay windows would be nearly blind without the occupancy term below. |
| **Destination occupancy** | Agents **currently** `ARRIVED`/`ACTIVE` at their dest node, counted each build, capped at 3. This is observed presence at destinations (continuation of the 10A.2R presence concept), used only in the destination layer, weighted 0.7× for `residence`. | Occupancy and arrival accumulation overlap conceptually; the report keeps them as separate terms of one bounded value rather than pretending they are independent. |

Nothing from unchanged states is counted (`skipsNoChange` tracked: ~22 200 unchanged agent-observations out of ~30 800 — the poller demonstrably skips idle agents; route re-assignments: 118, counted separately and never double-counted).

Two decay windows ran simultaneously on the identical observation stream:

- **D-S (short):** time constant **15 s** — near steady state by ~60 s.
- **D-L (long):** time constant **75 s** — still filling at capture time; recorded as such.

Both are exponential decay maps identical in mechanism, seeded with no prior history; bounded; entries below 0.01 dropped.

**Current vs historical activity** is represented structurally: each ribbon's alpha = base from accumulated (fading) traversal strength `min(0.34, 0.07 + 0.09·strength)` plus a small **current bonus (0.08)** applied only to segments an agent is walking *right now*. Appropriately labelled — walking routes are observed present motion, not planned future movement.

## 2. Capture conditions and accumulation windows

- Identical, stage-verified Eagle viewpoints: `pitch 0.8, yaw 0.35`, verified `stage === 'eagle'` per capture. Center target (0, 0) for the four mandated heights; secondary targets at 140 and 340 m carry the remaining mandated areas (Hall forecourt −36,−8; residential south 19,−58; edge 64,64).
- SwiftShader environment (~20 fps); accumulation time is real elapsed page time and the sim steps continuously in Eagle (verified by a two-probe run in `probe-live-sim.cjs`/`probe-raf.cjs`: agents move; rAF ~20 fps).
- **A simulated "warmed-up" comparison was avoided**: D-S captures at accumulator age **61–73 s**; D-L and C-warm at **171–185 s**. C (cold) was captured at T0 (age 0), and C-warm was captured again in the D-L batch so the warm-vs-cold difference is explicit, not silently mixed.
- Actual observed volume before captures: **1 859 traversals + 129 arrival transitions** over 185 s; short window reached steady state (sum ≈ 129 ≈ rate × τ); long window sum 650, still rising.

## 3. Variants and comparison structure

- **A** — production aggregate markers (baseline, untouched).
- **C** — single-snapshot route+destination field from currently-held routes (rebuilt at T0 as in 10A.2R; and again as C-warm later).
- **D-S / D-L** — bounded, time-decayed accumulators of *observed* movement + destination use (short/long windows).

Views: full-settlement center at 140/220/340/500 m; Hall, residential, edge at 140 and 340 m. 38 captures total; all in `qa/audit-20261020/phase10a2s/screens/{a,c,cwarm,ds,dl}/`.

Pixel diffs (supporting diagnostics only — `diff.json`):

| View | A vs D-S | A vs D-L | A vs C (cold) | A vs C-warm |
| --- | --- | --- | --- | --- |
| 140 center | 1.16 % | 2.62 % | 1.86 % | 2.08 % |
| 220 center | 0.49 % | 1.02 % | 0.72 % | 0.81 % |
| 340 center | 0.39 % | 0.61 % | 0.33 % | 0.53 % |
| 500 center | 0.28 % | 0.38 % | 0.18 % | 0.34 % |
| 140 hall | 2.70 % | 4.77 % | — | — |
| 140 residential | 1.63 % | 2.49 % | — | — |
| 140 edge | 0.28 % | 0.50 % | — | — |
| 340 hall / residential / edge | 0.50 / 0.32 / 0.13 % | 0.72 / 0.51 / 0.23 % | — | — |

## 4. What the images actually show (perceptual findings)

**Main center/gallery examples** (`screens/dl/eagle-140-{hall}.png`, `eagle-340.png`, `eagle-500.png`):

- **140 m (D-L):** movement is readable as *corridors*, not blobs — the north–south avenue carries a continuous warm run into the green; streets converging on the green are connected by fading traces; destination patches sit at the green ring and the crosswalks.
- **Hall view (140 m):** the strongest image of the set — converging paths and the Hall forecourt read without HUD help. A viewer, looking only at the images, can point at the busy area and trace where traffic comes from.
- **220 m:** busy-vs-quiet still works; corridor-vs-destination mixture begins to blur.
- **340 m:** the avenue reads clearly; the destination patches read as one warm concentration around the center. Still occupied-looking in the gallery view; not fine-grained (which the brief permits: high Eagle carries **structure**, not detail).
- **500 m:** what survives is structure — the town's spine corridor and its central mass. Distinguishable from A at the same height.
- **Quiet areas hold:** in the residential and edge views, un-visited streets carry **nothing**; no proximity bleed from the busy green. The 0.7× residential weight also keeps a resident's walk dimmer than civic/commercial traffic at the same distance.
- **Current vs fading:** in D-L, currently-walked segments are slightly stronger than their decayed neighbours. Honest assessment: subtle at 140 m, effectively not separable at 220 m+.
- **Rejection risks:** no variant needed heatmap brightness (maximum observed alpha ≈ 0.34 ribbons / 0.28 destinations on real evidence only), no invented traffic, no clutter beyond ground tint. No floating icons or silhouettes anywhere.

**Blinded inspection:** a shuffled set (`blind/{W,X,Y,Z}-…`, key in `blind/key.json`) was produced. **Caveat:** variants had been inspected under real names earlier in the session, so this was internal, only partially blind developer evaluation — not external user testing, and recorded as such.

## 5. Performance and stability

Measured from `renderer.info` per capture (`captures.json`; SwiftShader wall-clock not treated as GPU performance):

| | A (140) | D-S (140) | D-L (140) |
| --- | --- | --- | --- |
| draw calls | 117 | 328 | 612 |
| triangles | 1 103 916 | 1 176 951 | 1 177 519 |
| added meshes | — | ~202 | ~270 (232 ribbons + ~38 dest patches) |

- **Prototype cost is dominated by per-mesh materials** (one `MeshBasicMaterial` per ribbon/patch, rebuilt per capture). A production layer would use the same pattern `people.js` already uses — a single instanced mesh with per-instance alpha — which would collapse call count near 1–3 and memory to shared buffers. Bounded field size (~200–250 evidence elements, cap 8) keeps this plausible.
- **Update cost:** poller = 4 Hz × 42 agents of leg/state reads plus decay over ≤ ~250 map entries per window — trivially small; no per-frame allocations in the render loop. The QA build step (rebuild geometry at capture time) was one-off and is not representative of a live materialization strategy.
- Render cost of the field itself is roughly linear in *observed* events, not in simulated population: busier towns, not bigger maps, drive cost.
- **Stability:** 0 console/page errors across the whole run; agent count stable (42), walkers 31–42, no runaway population, no route/collision changes. Evaluation harness restores `mesh.visible` and deletes all groups before exit.

## 6. Walk-level impact

None. The observatory only reads `peopleState`; it writes nothing to agents, routes, dwell, failures, crossings or collisions. The only production state touched is `peopleState.mesh.visible`, as the A variant's definition, always restored between variants. Individual humans in Walk behave exactly as before; no duplicate population layers exist in any capture (`aggMarkerVisible: false` is recorded whenever a field variant is on screen, and A restores it).

## 7. The seven acceptance criteria from Phase 10A.2R (preserved verbatim, evaluated as written)

1. **Data** — *in-engine accumulator with documented add/decay rules, bounded maximum intensity, and deterministic seed behaviour; unit-tested.* → Prototype satisfies the model; an in-engine version does not exist yet (this is what a bounded implementation would build). The bound (cap 8), decay constants and drop-below-0.01 rule are documented here as the model to carry over.
2. **Perception threshold** — *first-time viewer ≥ 4/5 busy/quiet from 340–500 m.* → **Not yet met at 340–500 m for fine-grained activity.** The brief's own standard makes this acceptable *if* high Eagle communicates structure while medium Eagle carries the signal — which this prototype does (140–220 m is decisive; 340–500 m is corridor/structure-level). The threshold test needs real first-time viewers and remains an implementation-phase duty, not something this evaluation can grant itself.
3. **Honesty** — *field absent where no recent activity.* → Verified mechanism: only traversed segments and transitioned/occupied destinations ever draw; no proximity bleed; quiet areas stay quiet in the images.
4. **Visual language** → single warm tint, grounded ribbons ≤ 0.34 alpha, no glow/heatmap/icon/clutter.
5. **Cost** — *≤ 10 calls, ≤ 20 000 tris via instanced/shared geometry.* → **Prototype fails as-built** (612 calls at D-L/140). The path to compliance is explicit (one instanced mesh, per-instance alpha; the field is bounded at ≤ ~250 instances), but the prototype, as a disposable layer, used the cheapest correct code, not the production architecture.
6. **Walk isolation** → no simulation changes; the only production write was visibility of the marker layer during variant definition, restored every time. A Walk regression harness remains part of the later implementation phase.
7. **No production coupling in prototype form** → all QA, all files under `qa/audit-20261020/phase10a2s/`; nothing permanent; no database/settings writes.

## 8. Recommendation: PROCEED TO A BOUNDED IMPLEMENTATION

Justification, in order of weight:

- The 10A.2R blocker — *single-frame signal too small to be readable* — is resolved by real, observed, time-decayed evidence at every tested altitude **within the brief's own honesty limits** (no boost beyond observed evidence was required).
- The representation separates **movement corridors** (ribbons) from **destination concentrations** (patches) and communicates both from actual events.
- Sim places with no observed use remain visually quiet — verified in the residential and edge target views.
- Walk is provably unaffected by construction (read-only observation + visibility toggles).

The conditions attached (none of which weaken R's criteria):

1. The engine-side accumulator must be the bounded, decayed *event* model from §1 (traversal + arrival + occupancy terms kept distinguishable; cap enforced; no per-agent third-party state).
2. Rendering must be one instanced/shared-geometry path inside budget (R §10.5) — the prototype's per-mesh code does not ship.
3. The 4/5 first-time-viewer threshold must be tested for real at acceptance time, including the quiet-area check and the "absent where unused" spot check.
4. Representation may keep the *current* bonus term, but production must not treat occupancy and arrival evidence as independent quantities (documented overlap in §1).

If those conditions are not accepted, the fallback is REVISE on the destination-evidence term specifically (arrival events are too sparse to carry short windows without occupancy).

## 9. Known limitations and reproducibility

- **SwiftShader timing:** all wall-clock accumulation was real time at ~20 fps; renderer.info totals, not frame times, carry the cost evidence.
- **Decay numbers** (15 s / 75 s) were chosen to represent short-term vs recent persistence, not tuned against player judgement; a production window choice remains open.
- **D-L was still filling** at capture time (τ=75 s vs 185 s age): long-window visibility may still grow slightly; the recorded numbers are the evidence actually observed.
- **Idle-heavy data:** ~72 % of agent observations were unchanged states (734 ticks × 42 agents ≈ 30 828 observations, of which 22 200 were skipped as unchanged — walkers dwell and spawn-wait); the accumulator correctly records nothing for them, which is why 1 859 traversals is the honest total.
- **Partial internal blind only** (variants previously seen by the same evaluator); no external user testing was conducted or claimed.
- **One survey yaw only** for the height sweep (0.35); area views used direct `e.target` sets beyond the survey clamp, recorded as QA-only camera manipulation.
- **Reproducibility:** `qa/audit-20261020/phase10a2s/spike-temporal.cjs` re-runs the whole timeline (T0 → +60 s → +170 s) from a fresh page; poller ages are stored per capture in `captures.json`. Two known screen-ordering knobs: D-S batch runs strictly after the T0 batch finishes, and `performance.now()` gates all waits (a first run exposed and fixed a skipped-wait bug; the delivered run has correct 61 s / 171–185 s ages).

## 10. Evidence inventory (every file created)

- `qa/audit-20261020/phase10a2s/probe-live-sim.cjs` — verified sim frozen/unfrozen states and stage entry (first run; a second probe verified throttling artifact, see `probe-raf.cjs`).
- `qa/audit-20261020/phase10a2s/probe-raf.cjs` — verified rAF rate, sim stepping, absence of throttling with `bringToFront`.
- `qa/audit-20261020/phase10a2s/spike-temporal.cjs` — the full temporal accumulation harness (A, C, C-warm, D-S, D-L captures + shutdown).
- `qa/audit-20261020/phase10a2s/diff.cjs` — QA-only pixel difference metric.
- `qa/audit-20261020/phase10a2s/captures.json` — per-capture metrics + accumulator ages.
- `qa/audit-20261020/phase10a2s/diff.json` — changed-pixel percentages.
- `qa/audit-20261020/phase10a2s/screens/{a,c,cwarm,ds,dl}/*.png` — 38 captures.
- `qa/audit-20261020/phase10a2s/blind/{W,X,Y,Z}-eagle-*.png` + `blind/key.json` — internal, partially-blind inspection set.
- `docs/audits/PHASE-10A2S-EVALUATION.md` — this report.

No file under `src/` was created or modified. The previously approved search fix is untouched. All prototype layers exist only in the page and were removed when the browser closed.
