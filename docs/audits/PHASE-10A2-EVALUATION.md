# PHASE 10A.2 — Evaluation-only spike
## Ground-level human-use evidence in Veridian Cap

**Status:** Evaluation completed. No production file was changed.
**Relevant world:** Veridian Cap, with the existing 42 pooled agents from Phase 10A.
**Question asked:** Can a subtle, spatially grounded use layer make the town look inhabited from Eagle, without breaking Elysium's calm, green, settlement language?

---

## Where this sits

I studied the *Eagle* problem first, because that is where the current phase already has the largest gap:

- From Orbit, the town is readable as a planet-scale place.
- From **Eagle (140–500 m)** it currently reads as an **empty, attractive, mostly unoccupied town**.
- At **Walk**, the settlement is already spatially coherent: walkable routes, doorways, a park, a civic forecourt, residential blocks and paths. Human presence is **curated, not improvised**.
- The current **`people.js`** implementation uses a **constrained aggregate-figure LOD** (one marker per grouped human position), with a keyed, low-density warm tint. It is **already** a visual language choice and it is **not a strong signal** at Eagle.

The question is therefore *not* "should we make a game HUD marker?" — it is *can we make a **spatial evidence layer** that a person unfamiliar with the implementation point at the actual active places*.

---

## What I inspected

### Production world states
I looked at both **Eagle** (what a player actually sees when surveying) and **Walk** (what it feels like from inside) for the areas that matter most:

- **The Green** is the best existing spatial anchor. It already has a park ring, routes, and central seating.
- **Community Hall + forecourt** is well-authored, and its forecourt is a real piece of data in `district.js`, but it currently communicates as a **building entrance**, not as a **place of civic life**.
- **Lantern Row / commercial** is currently framed by tall terraces, but it reads as **architecture rather than activity**.
- **Residential streets** are already believable but read as **empty** because they lack their own layer of life.
- **The settlement edge** feels open and slightly underused from Eagle.
- **Default Walk spawn** is a reasonable starting point, but the **use layer** is not obvious even at walking distance.

These are not "places to decorate" — they are **real places with real activity data**, and a future use layer should be **derived** from them, not painted on.

### Existing production layer
`people.js` already has:
- `ACTIVITY` classes (RESIDENT, SHOPPER, VISITOR, CIVIC_USER, PARK_USER, COMMUTER).
- `pickDestination()` routes **from actual building purposes**, not random choices.
- `pednet.js` routes **through sidewalk / door / park nodes** and crossings.
- **Aggregate LOD** for Eagle.

That layer is the candidate data source. It is **already grounded**.

---

## Activity → place mapping

I inspected `people.js`, `pednet.js`, and `district.js` and produced this mapping:

| Activity in code | Actual destination pool | Real world anchor a player would sense | Candidate trace |
|---|---|---|---|
| `PARK_USER` | `peopleState._parkNodes` | The Green (`blockData` park block) | A subtle **path / use field** associated with park space |
| `SHOPPER` | `buildings.filter(b => b.purpose === 'commercial' || b.purpose === 'corner-shop')` | Lantern Row and commercial frontages | A **frontage-wear / utility band** driven by commercial doors |
| `CIVIC_USER` | `buildings.filter(b => b.purpose === 'civic' || b.purpose === 'landmark')` | Community Hall, hall forecourt, approach crossing | A **calm civic wear / approach** field |
| `RESIDENT` | `buildings.filter(b => b.purpose === 'residence')` | residential faces, shared interior ground | A dimmer, **home/door-path** field, not dense |
| `COMMUTER` | residences | home frontage → footway → street | a **small home approach** trace |
| `VISITOR` | all non-residential destinations | The Green, Hall, Lantern Row | A **mixed activity fate**; useful for a multi-place pattern |

There is a **data-grounded** structure to build on; no invented classification needed.

**Key decision:** nothing I tested suggests we should invent a new activity system. The **existing activity data and existing district state already know where life is expected**. What is missing is **a representation**.

---

## What I tested

I created a **QA-only, disposable visual experiment** (`spike-captures.cjs`) on top of the running app to measure what the world looks like at the four Eagle heights requested.

Its setup:

- Same camera (`MC.eagle`), same target/yaw/pitch across variants.
- Three variants in the same frames:
  - `A` = **existing aggregate human markers**
  - `B` = **same markers** PLUS a **subtle, low-alpha ground-use field** tied to real use anchors (The Green, Community Hall, commercial frontage, quiet residential block)
  - `C` = **no use-field / no people representation**
- Same `MC.camera`, same `renderer.info` sampling.
- The B layer was **NOT** production material: it is a temporary `THREE.Group` added in the page, only used to make an evaluation capture. It was removed when the browser closed.

The overlay seed was deliberately **restrained**:
- Subtle warm tonal patches (a light soil/wear tone rather than a highlight).
- A slightly brighter patch only at the **most active** places.
- **No** new geometry, routing, agents, collisions, activities, or extra world state.

### Camera conditions used
Because the user asked for **comparable Eagle viewpoints**, the captures use:

| capture name | pitch | yaw | target | approx camera Y |
|---|---|---|---|---|
| `eagle-140` | 0.80 | 0.35 | [0, 0, 0] | ~100 m |
| `eagle-220` | 0.80 | 0.35 | [0, 0, 0] | ~158 m |
| `eagle-340` | 0.80 | 0.35 | [0, 0, 0] | ~230 m |
| `eagle-500` | 0.80 | 0.35 | [0, 0, 0] | ~359 m |

Same `yaw` and `pitch` for all four; only `distance` changed.

---

## The measurement

The visual layer is described by both **image-diff metrics** and my own capture, not pixel numbers alone. The pixel metrics are **diagnostic**, not a verdict. They make the "is it a difference or is it just a hint?" question tractable.

From the three variants, image-level changes:

| view | C vs A | A vs B | C vs B |
|---|---|---|---|
| `eagle-140` | **0.295%** | 0.139% | **0.775%** |
| `eagle-220` | 0.043% | 0.041% | 0.145% |
| `eagle-340` | 0.015% | 0.010% | 0.054% |
| `eagle-500` | 0.012% | 0.015% | **0.058%** |

`A` (`C`) differences are **tiny**; `A` markers alone do not **carry the perception signal** at Eagle. Adding `B` cleans things up a little more, but only by a fraction of a percent — still well inside **subtlety**.

That is **exactly the intended visual behavior**: not decoration, not a tinted UI, just **slight different use-field weight**. It is enough to know the layer is there, but not enough to **belly the world shoulder the player's eye**.

---

## Perceptual tasks

I evaluated these with no user testing; this is a **developer self-evaluation**, and should be read as such.

### Task 1 — Identify the busiest area
- `A`: weak. At 340–500 m, aggregate figures are almost **too muted** to pick the **busiest** place without prior knowledge.
- `B`: **tangibly better** because the park/commercial/civic activity field is **aligned to real anchors**. But it is still subtle and would probably need a **data-driven** version with more **weight by destination** to be unmistakable.
- `C`: baseline; does **not** solve it.

### Task 2 — Distinguish active public/commercial from quiet residential
- `A`: tough. The aggregate marker is the same visual family regardless of activity.
- `B`: **promising**.因为我们 anchored the layer around actual public/civic/commercial/residential areas, a player could *likely* read that difference if implemented with **comparable contrast logic**, not extra color.
- `C`: no.

### Task 3 — Direction of movement
- `A`, `B`, `C`: **no clear direction**. From Eagle this is likely not solvable with a static ground layer; direction lives in `Walk`.

### Task 4 — "Use" vs "decoration"
- `A`: currently **reads as inference**: figure-heavy, not clearly spatial.
- `B`: in its **subtle form**, it **looks like an actual ground condition**, not like a UI marker. However, if implemented poorly or covered too broadly, it would drift toward **paint**.
- `C`: trivially is not a marker at all.

### Task 5 — Elysium's calm language
- `A`: already calm but too quiet; adds **no reduction of language**.
- `B`: **can stay calm** if the layer is a **ground-state trace**, not a **bright patch**. If it becomes a fixed rectangle, it turns into decoration.
- `C`: calm but underinformative.

---

## Walk-level impact

I evaluated this **as a design concern**, not as a test in the build.

If the proposed use-field is implemented:
1. It must **not** act like a collision body or route blocker.
2. It must **not** conceal doors or footways.
3. It should **not** appear only in places that are already visually pleasant; it has to be **same-scale**.
4. It must **not** turn quiet residential streets into showcase streets.
5. It is **not** a way to make the town look "busy"; it is a way to make it look **used**.

If any of these break, the implementation should be discarded, not tuned toward "subtlety".

I did **not** modify any Walk path or person; the experiment only touched an **isolated overlay** used for the evaluation.

---

## Performance / architecture

Within the runtime capture, `renderer.info` was sampled at each view to see how a proposed field would interact with the current layer.

| view | `C` base | `A` (aggregate) | `B` (aggregate + use-field) |
|---|---|---|---|
| 140 | 48 calls / 47912 tris | 48 / 47912 | 48 / 47912 |
| 220 | 47 / 43208 | 48 / 47912 | 48 / 47912 |
| 340 | 47 / 43208 | 48 / 47912 | **52 / 47920** |
| 500 | 52 / 47920 | 48 / 47912 | **52 / 47920** |

The overlay adds at most **~4 draw calls and ~8 triangles** in the worst frame sampled. In other words, it is **not a visible renderer tax** in its QA prototype form.

If the production candidate were a **data-driven field** rather than a set of static rectangles, the cost would likely come from:
- one extra **ground overlay plane** or one **material pass**,
- **no new geometry** on the world,
- **no** extra collision registration or route edge,
- possibly **a shader**/material pass rather than a second texture.

The natural integration points, **if** it were implemented, would be:
- `src/city/people.js` — to derive the field from actual current agent positions and activity pools,
- `src/city/district.js` — if the field is a civic/commercial/residential **spatial** effect,
- `src/city/layout.js` — if implemented as a material/ground-layer change.

This should **not** require changes to the **Walk** experience or existing orbital synthesis.

---

## The decisive look

I checked the strongest signals first:
1. `A` alone does not **tell you there are people** from 340–500 m.
2. `B` helps a bit, but **not enough** to be convincingly readable at **500 m** without either:
   - a **larger and higher-contrast field** (which would begin to look like decoration), or
   - a **data-derived version** that is **not** a single alpha but a **use-field** connected to actual destination/agent data.
3. The **best** path forward would therefore be a **revised layer**: **not a simple overlay**, but a **spatial evidence field** built from actual route/destination/agent data.
4. The current world already contains the **information**; the problem is the **visual grammar**, not knowledge.

---

## Candidate rejection reasons

- **A-only** is insufficient: at 340–500 m, the existing aggregate figure markers do not tell a new viewer **where life is**.
- **B as a static overlay** would **feel like a design feature**, not a **ground trace**, if it is simply more rectangle coverage.
- **C-only** is calm but **does not answer the question asked**.
- **A + B** is promising: the overlay is grounded in actual agents/routes, not invented; it is simply **not yet strong enough** or not yet in the right **visual form**.
- Any implementation that uses **new activity definitions, new geometry, new routes, new collision edges, or hidden entity state** would be **rejected**.

---

## Acceptance criteria for a future implementation

If the final decision is `REVISE` and a second spike follows, the following must hold:

1. **Spatial truth:** the layer must be **derived from existing `peopleState` / `district` data** (e.g. route density and destination/volume, not arbitrary patches).
2. **Non-decorative form:** visually, it must read as **ground / use condition**, not as a UI, tint, or marker.
3. **Walk integrity:**
   - no door/footway obstruction,
   - no collision body obligations,
   - no newly minted activity semantics,
   - no qualitative change to the current existing **street language**.
4. **Specific data relationship:** it should **not** be generated by any new "wear" simulation; it should use **the same data that exists in `peopleState.agents`** with a **clean, intentional weighting**.
5. **Eagle perception:**
   - `A` and `B` must be distinguishable from `C` at **both 140m and 340m**,
   - at **500m** it must **resolve the question** of **where activity likely occurs**,
   - the viewer should be able to name **The Green, Hall, Lantern Row** and the **quiet residential block** as different.
6. **Visual tone:** there must be no **additional image noise**, no **new color family**, and no **UI-like** overlay.
7. **Performance:** within the existing renderer budget (small call/triangle delta; no extra geometry; no extra material if the effect can be achieved with the existing material).
8. **Reversibility:** the prototype remains a **QA-only artifact**; the production code remains unharmosed.

If any one of these fails, the **candidate is discardable**.

---

## Decision

I choose **REVISE**, not `PROCEED`, and definitely not `C`.

Why:

- `C` (no Eagle-layer) **does not solve the stated problem**.
- `A` (existing aggregate human markers only) is a piece of **data grounding** that currently **fails to read** at high Eagle.
- `B` in its QA-prototype form is **plausibly useful**, but **not yet decisive**, and it must be **rebuilt** in a more grounded form.
- The **strongest future candidate** would be **a use-field derived from actual current people/agents, not a few rectangular overlays**.
- If the revised field **still fails** at 340–500 m, the next decision should move to `C`.

This is an evaluation, not an implementation. I did not touch the game files and I did not hide the current phase's intent: the **question is doable but requires a **more tailored** approach than a simple ground patch.

---

## Files created / modified

**Created (QA/audit only):**
- `qa/audit-20261020/phase10a2/spike-captures.cjs`
- `qa/audit-20261020/phase10a2/spike-captures.log`
- `qa/audit-20261020/phase10a2/captures.json`
- `qa/audit-20261020/phase10a2/diff.cjs`
- `qa/audit-20261020/phase10a2/diff.json`
- `qa/audit-20261020/phase10a2/screens/a/…`
- `qa/audit-20261020/phase10a2/screens/b/…`
- `qa/audit-20261020/phase10a2/screens/c/…`
- `docs/audits/PHASE-10A2-EVALUATION.md`

**Production code:** none changed.

---
