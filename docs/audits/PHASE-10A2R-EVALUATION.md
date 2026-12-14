# PHASE 10A.2R — DATA-DRIVEN ACTIVITY REPRESENTATION EVALUATION

**Date:** 2026-10-20
**Scope:** Evaluation prototype only. **No production source, world, geometry, roads, buildings, pednet, agents, LOD or activity code was modified.**
**Decision: REVISE THE REPRESENTATION**

---

## 1. Verified data sources

All inspected live, in-page, via `MC.people.state` (the running instance —
not a re-imported module, which the Phase 9C note warns against).

| Evidence | Verified fields | Reliability |
| --- | --- | --- |
| Current agent positions | `peopleState.agents[].x, .z` | Directly live every frame. Verified `walkingAgents = 42` of `agents = 48` at snapshot. |
| Activity types | `agents[].activity` (`RESIDENT, SHOPPER, PARK_USER, CIVIC_USER, VISITOR, COMMUTER`) | Grounded: drawn from the real `MIX` in `people.js` init. Counts at snapshot: RESIDENT 14, COMMUTER 6, SHOPPER 6, PARK_USER 6, CIVIC_USER 5, VISITOR 5. |
| Agent activity state | `agents[].state` (`SPAWN / WALKING / ARRIVED / ...`), `agents[].leg, .t` | Live. 42 agents WALKING with `route.length ≥ 2` at snapshot. |
| Actual destinations | `agents[].dest` (pednet node index) + `peopleState._doorOf` (tag → node) + `peopleState._buildings` (tag → `.purpose`) | Verified: 27 distinct destination targets at snapshot. Purpose values observed include `residence` and commercial/civic classes. |
| Pedestrian routes | `agents[].route` (array of node indices into `peopleState._net.nodes`) + `net.nodes[i].x/.z` | Verified: 195 distinct route segments in use at one snapshot, from 42 walking agents. |
| Meaningful public/civic/commercial/residential spaces | `peopleState._buildings[].purpose` | Grounded in `district.js` author buildings; park boundary exists at `MC.world.parkBounds`. **Limitation:** aggregate "commercial" identity comes from building `purpose` strings only; there is no per-route or per-node use history in the current data model. |

Fields **not** used because they are not what their names suggest: none
encountered, but no field was assumed without reading its producer in
`people.js` / `pednet.js`.

---

## 2. Concepts — presence, movement, destination use

- **Presence** (variant B): where agents are *right now* on the ground.
- **Movement** (variant C, part 1): which pednet segments agents are *actually traversing* at snapshot, extracted from `a.route` consecutive-node pairs. No segment is drawn unless at least one current agent holds it.
- **Destination use** (variant C, part 2): which *building purposes* current agents are actually travelling to, via `a.dest` → `_doorOf` → `_buildings.purpose`.

The three are kept separate in the model; only C combines movement with destination weighting, and the reason is stated per-term (§3).

## 3. Exact weighting / aggregation

**A — current aggregate human markers:** the production `peopleState.mesh`, unchanged. No new weighting.

**B — presence field:** one soft `PlaneGeometry` patch (12 × 9 m) per agent at `a.x, a.z`, warm `0xb08968`, alpha from the agent's **real state**:

```
WALKING:               0.16
ARRIVED / ACTIVE:      0.14
other (SPAWN, ...):    0.10
```

No spatial smoothing, no neighbourhood bleed-in: only patches at genuine agent positions.

**C — route-and-destination field:**

1. **Route ribbons.** For every agent with `state === 'WALKING' && route.length ≥ 2`, consecutive pairs `(route[i], route[i+1])` from `i = a.leg` accumulate use counts per undirected pednet segment. Each used segment gets a grounded 2.4 m-wide ribbon spanning exactly `n[i] → n[j]`, alpha `min(0.5, 0.12 + 0.10 × count)`. Unused streets draw nothing.
2. **Destination patches.** `a.dest` node indices are aggregated; each destination node gets an 18 × 14 m patch, alpha `min(0.5, 0.10 × count × purposeFactor(purpose))`, where `purposeFactor = 1.6` for civic/landmark/commercial/corner-shop, `0.7` for `residence`, else `1.0`.

All weights are deterministic functions of the live snapshot; no random, no invented agents, no movement changes. Quiet residential ground receives 0.7× weight *for its real traffic only* — it is never widened by proximity to popular destinations, because patches sit only at destinations agents actually hold and on segments agents actually walk.

Snapshot evidence: 195 route segments, 27 destination targets, 48 agents.

## 4. A/B/C captures at 140 / 220 / 340 / 500 m

Same camera for all variants at each height (`pitch 0.8, yaw 0.35, target 0,0,0`, verified Eagle stage). Files relative to repo root; diff metrics in `qa/audit-20261020/phase10a2r/diff.json`.

| Height | A | B | C |
| --- | --- | --- | --- |
| 140 m | ![A140](../../qa/audit-20261020/phase10a2r/screens/a/eagle-140.png) | ![B140](../../qa/audit-20261020/phase10a2r/screens/b/eagle-140.png) | ![C140](../../qa/audit-20261020/phase10a2r/screens/c/eagle-140.png) |
| 220 m | ![A220](../../qa/audit-20261020/phase10a2r/screens/a/eagle-220.png) | ![B220](../../qa/audit-20261020/phase10a2r/screens/b/eagle-220.png) | ![C220](../../qa/audit-20261020/phase10a2r/screens/c/eagle-220.png) |
| 340 m | ![A340](../../qa/audit-20261020/phase10a2r/screens/a/eagle-340.png) | ![B340](../../qa/audit-20261020/phase10a2r/screens/b/eagle-340.png) | ![C340](../../qa/audit-20261020/phase10a2r/screens/c/eagle-340.png) |
| 500 m | ![A500](../../qa/audit-20261020/phase10a2r/screens/a/eagle-500.png) | ![B500](../../qa/audit-20261020/phase10a2r/screens/b/eagle-500.png) | ![C500](../../qa/audit-20261020/phase10a2r/screens/c/eagle-500.png) |

Changed-pixel percentages (threshold d > 16, RGB-sum):

| Height | A vs B | A vs C | B vs C |
| --- | --- | --- | --- |
| 140 | 0.27 % | 1.86 % | 1.84 % |
| 220 | 0.12 % | 0.72 % | 0.69 % |
| 340 | 0.08 % | 0.33 % | 0.30 % |
| 500 | 0.07 % | 0.18 % | 0.14 % |

One tuning iteration was performed (alphas raised from an initial too-invisible variant) and is recorded; nothing above was boosted past the point of remaining a low-contrast ground tint rather than a heatmap.

## 5. Busy-versus-quiet recognition

**Blinded evaluation:** a shuffled set was produced (`blind/{X,Y,Z}-eagle-*.png`, key in `blind/key.json`). **Honest caveat:** I had already inspected the variants under their real names during earlier image passes inside this session, so the blind pass was only partially blind. No claim of external user testing is made — this is developer evaluation only.

Findings:

- **Busy area:** at 140 m, only C shows a slightly warmer concentration around the central green and connecting streets. At 220 m this is marginal. At 340 m and 500 m none of A, B or C can be told apart by eye from the settlement itself.
- **Quiet area:** C's 0.7× residential damping does keep outward residential streets cooler than the green at 140–220 m, but the difference is subtle and would not be reliable for a player.
- **Direction of movement:** the C ribbons sit on segments agents actually use, so their orientation is real; however at 2.4 m width and ≤ 0.5 alpha, *which direction* anyone is moving is **not** readable at any tested height.
- **A (status quo):** aggregate markers alone are effectively invisible from 220 m up — consistent with the Phase 10A.2 finding.

Pixel diffs support but do not prove the above: C changes only 0.18–1.86 % of pixels and those changes are at the low-contrast edge of visibility, which is exactly why the visual statements above are weak everywhere above 220 m.

## 6. Walk-level impact

- **None on simulation.** The prototype only reads `peopleState`; it never writes agent positions, routes, dwell, failures, crossings, collisions, population or buildings. No pednet mutation.
- The aggregate marker mesh was hidden **only while a B or C capture was on screen**, as part of the variant definition, and restored (`mesh.visible = true`) between variants. The prototype never duplicated the population layer during any capture, and `MC.people.state.enabled` remained on throughout.
- Walk rendering is untouched: the instanced population mesh, its materials and its update loop were never modified.

## 7. Performance comparison

From `captures.json` (renderer.info per capture; SwiftShader wall-clock is deliberately **not** reported as GPU performance):

| Height | A calls | B calls | C calls | A tris | B tris | C tris |
| --- | --- | --- | --- | --- | --- | --- |
| 140 | 117 | 158 | 158 | 1 103 916 | 1 099 296* | 1 099 296* |
| 220 | 185 | 206 | 206 | 1 099 350 | 1 164 100 | 1 164 100 |
| 340 | 233 | 224 | 265 | 1 164 154 | 1 305 643 | 1 301 023 |
| 500 | 224 | 257 | 325 | 1 305 643 | 1 326 204 | 1 321 638 |

\* Tri totals vary slightly between captures because the scene's own LOD/visibility shifts between frames; the B/C delta is the added patch quads (B 42 patches, C 222 meshes total at the recorded snapshot).

- **Mesh overhead:** B = 42 meshes (one per agent), C = ~222 meshes (ribbons + destination patches). Each mesh currently carries its own material — acceptable for a disposable prototype, **not** acceptable for production, which would need `InstancedMesh` plus a per-instance alpha (texture or attribute).
- **Update cost:** zero per-frame update in this prototype (static snapshot; layer built once, only visibility toggled). A production version driven by live route accumulation would add work per route change; not measured here.
- **Memory:** one `PlaneGeometry` per patch (B and C draw no shared geometry here, only per-patch planes). Also a production-concern, same answer as above.

## 8. Known limitations and unsupported claims

- **Single-snapshot signal is too weak above ~220 m.** With 42–48 currently-active agents and one frame's routes, only 195 segments carry any evidence. Boosting alpha further to force 340–500 m visibility would push toward the heatmap look the brief forbids. This is a *data density* limitation, not a tuning accident.
- **No temporal persistence exists in the current data model.** There is no route-use history, no accumulated wear, no per-day aggregate. C therefore can only speak to *this instant*, and its warm pattern is faint by construction.
- **Blinding was partial.** Because variants were inspected under real names before the shuffle, the blind pass cannot be counted as a clean blind test. This is recorded, not smoothed over.
- **Direction of movement is not conveyed.** The design deliberately avoided arrows/icons; nothing in the results changes that.
- **No external user testing occurred.** All perceptual statements are developer evaluation.
- **Not measured:** real GPU performance, long-run update cost of a live-updating version, multi-viewpoint coverage (all captures use one survey viewpoint per height — the town is fully in view from 340–500, but the 140 m framing is one corner, not all six listed areas).

## 9. Recommended representation

**None, yet, at production quality — the correct next representation (and the one REVISE points to) is C with temporal accumulation.**

C is the right *model*: it never draws where no agent walks, keeps residential ground quieter through its real destination weights, and is fully deterministic. But one frame's traffic can never make a settlement readable from 500 m without misrepresenting intensity. The honest fix is not stronger alpha — it is **a bounded, decayed accumulation of route and destination use over simulation time** (for example, each walked segment increments a counter and all counters decay slowly, so the field reflects *recent* activity, is stable over tens of seconds, and cannot brighten places the simulation has not actually populated). That accumulator does not exist today and must be added to the data model before any Eagle-level representation can honestly work.

Presence-only blobs (B) are the weaker idea and are not recommended to proceed on their own; they add cost without carrying meaning that A lacks.

## 10. Acceptance criteria for a later production implementation

1. **Data:** an in-engine route/destination accumulator with documented add/decay rules, bounded maximum intensity, and deterministic seed behaviour; unit-tested so the field provably tracks real agents and cannot exceed its bounds.
2. **Perception threshold:** from 340 m and 500 m, a first-time viewer (not the developer) can point at the busy area (central green / commercial) and a quiet area (outer residential) correctly, without any HUD hint — target ≥ 4/5 correct on a small panel of viewers.
3. **Honesty:** the field is absent (or near-invisible) wherever the simulation has no recent activity; spot-check with a QA hook that zeroes an agent's traffic and observes the corresponding patch fade.
4. **Visual language:** warm, low-contrast ground tint consistent with Elysium's palette; no glowing gradients, icons, silhouettes or arbitrary patches.
5. **Cost:** ≤ 10 draw calls and ≤ 20 000 added triangles for the whole layer via instanced/shared geometry, measured by `renderer.info`; no per-frame allocation in the steady state.
6. **Walk isolation:** Walk shows individual humans exactly as today; toggling the Eagle layer on/off changes nothing else in `renderer.info` for Walk, verified by a regression harness comparable to `qa/search-enter.cjs`.
7. **No production coupling in prototype form:** until accepted, any further experiments stay under `qa/audit-20261020/`.

---

## Evidence inventory (every file created by this phase)

- `qa/audit-20261020/phase10a2r/spike-abc.cjs` — QA-only A/B/C capture harness (Eagle entry verified by stage guard before every screenshot).
- `qa/audit-20261020/phase10a2r/diff.cjs` — QA-only image-diff support metric.
- `qa/audit-20261020/phase10a2r/captures.json` — live per-variant metrics + snapshot counters.
- `qa/audit-20261020/phase10a2r/diff.json` — changed-pixel percentages.
- `qa/audit-20261020/phase10a2r/screens/{a,b,c}/eagle-{140,220,340,500}.png` — the 12 captures.
- `qa/audit-20261020/phase10a2r/blind/{X,Y,Z}-eagle-*.png` + `blind/key.json` — partially-blind inspection set.
- `docs/audits/PHASE-10A2R-EVALUATION.md` — this report.

No file under `src/` was created or modified. The prototype layers exist only inside the page's scene and were removed when the browser closed.
