// ============================================================
// PHASE 6 — BUILDING INTERIOR FOUNDATION
//
// Defines the first enterable interior in Veridian Cap: a warm
// community hall inside the civic corner building at b@-44.5,-8.5
// (SE corner of block (0,1), east entrance facing the central park).
// The interior is built once at world-build time and toggled via
// visible = false when the player is outside.
//
// The interior keeps its OWN geometry accumulator so the whole
// group can be shown/hidden as one unit, lights included.
// Collision bodies carry type='interior'; the walk controller's
// bodyFilter picks them up inside and drops them outside.
// ============================================================

import * as THREE from 'three';
import { scene } from '../scene.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { collisionRegistry } from './collision.js';
import { installSurfaceDetail } from './architecture.js';

// ---- Interior-specific materials ----
const MAT = {
  // Same cheap world-space grain the exterior walls carry, at a lighter
  // amount: plaster and stone read as surfaces, not as flat fills, once the
  // interior AO gives them somewhere to sit.
  opaque: installSurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.02 }), { amount: 0.55 }),
  metal:  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.7 }),
  glass:  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.2, envMapIntensity: 1.5 }),
  // The lit face of a fitting. Emissive so a lamp reads as the source of its
  // own pool of light rather than as a pale disc that happens to be bright.
  glow:   new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.5, metalness: 0,
    emissive: 0xffd9a0, emissiveIntensity: 0.9,
  }),
  // Cool daylight — a shop window reads as bright day outside, not a warm
  // lamp. The glow bucket's emissive is fixed amber, so the frontage glazing
  // needs its own self-lit material in a daylight tone.
  win:    new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.6, metalness: 0,
    emissive: 0xeef4f8, emissiveIntensity: 0.9,
  }),
  // Lettered surfaces — book spines, shelf tickets, section signs. One canvas
  // atlas, so a whole library of titled books costs a single extra draw call.
  // vertexColors still multiplies the map, so geometry can tint its own patch.
  label:  new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.74, metalness: 0.0,
  }),
};

const WALL_THICK = 0.15;
// The room's floor datum.
//
// The building's exterior plinth is 0.42 m tall and runs right under this
// room, so a floor whose surface sat at 0.40 was buried 20 mm beneath it and
// the timber never rendered — the pale stone of the plinth showed instead.
// Everything in the room is keyed to this value, so raising it lifts the
// floor clear and carries the furniture with it.
const FLOOR_Y = 0.42;
// The storey the exterior actually has. FAMILY.civic in facades.js gives this
// building a 5.1 m ground floor on a 3.9 m bay with 0.62 m piers; the room
// inside is set out from the same numbers so the two agree.
const CEIL_Y = 4.95;
const CIVIC_PIER = 0.62;
const BAYS = 3;
const PLAYER_HEIGHT = 2.05;

// ============================================================
// PALETTE
//
// Four material families, each with its own value range: plaster (walls),
// stone (base, columns, trim), timber (floor, furniture) and the hall's
// green accent. Keeping them apart in value is what stops an interior
// collapsing into one beige field under ambient light.
// ============================================================

const PALETTE = {
  // Plaster
  wall:       0xd9d4c4,
  wallPanel:  0xe7e2d2,
  wallSunk:   0xbcb7a4,
  frieze:     0xe8e3d4,
  // Stone
  base:       0x9aa09a,
  baseCap:    0xb9beb6,
  dado:       0xc6c2b2,
  cornice:    0xeeeade,
  trim:       0xece7d9,
  trimHi:     0xf6f2e6,
  pilaster:   0xeae5d7,
  reveal:     0xc2beae,
  column:     0xe6e1d3,
  colBase:    0xb6bbb2,
  colFlute:   0xd2cec0,
  sill:       0xe9e4d6,
  apron:      0xcdc8b8,
  thresh:     0x8f9490,
  // Ceiling
  ceil:       0xe4dfd0,
  coffer:     0xd8d3c4,
  beam:       0xc3bfae,
  beamLt:     0xdcd7c8,
  // Floor
  floor:      0x8a6a42,
  floorLine:  0x775431,
  floorBorder:0x6d5133,
  runner:     0x3c5a40,
  runnerEdge: 0x4c6c4d,
  mat:        0x3f5c45,
  matEdge:    0x6a8468,
  // Timber
  timber:     0xa07f56,
  timberLt:   0xba9668,
  timberDk:   0x7d6142,
  // Casework
  case_:      0x9c7d55,
  caseDark:   0x6f5739,
  caseSunk:   0x8a6c49,
  counterTop: 0xd6cdb8,
  cork:       0x8a7350,
  platRiser:  0x84683f,
  platDeck:   0xb59468,
  platNose:   0xcaa87a,
  // Accent
  accent:     0x3f7050,
  accentDark: 0x2f5a3f,
  // Fittings
  frame:      0x9aa1a0,
  shade:      0xf0ead8,
  lamp:       0xffe6bc,
  glass:      0x7fa3b2,
  // Planting
  pot:        0xb8b0a0,
  potDark:    0x8b8478,
  soil:       0x4a3e2e,
  leaf:       0x5f9048,
  leafDk:     0x497339,
  // Paper
  note1: 0xeee8d6, note2: 0xdce6cc, note3: 0xece0c6, note4: 0xe2e8dc,
  book1: 0x8a6a4a, book2: 0x5d5344, book3: 0xa8875f,
  book4: 0x4f6b4a, book5: 0x94704e, book6: 0x6b6152,
};

// ============================================================
// INTERIOR DEFINITION
// ============================================================

export const LOUNGE_INTERIOR = {
  id: 'lounge',
  name: 'Community Hall',
  buildingTag: 'b@-44.5,-8.5',

  // Building bounds (civic corner building, SE corner of block (0,1),
  // east entrance facing the central park).  Runtime collision data:
  //   body x[-51.6,-37.3] z[-15.5,-1.6], plinth east gap z[-9.1,-7.9]
  bounds: {
    minX: -51.6, maxX: -37.3,
    minZ: -15.5, maxZ: -1.6,
    cx: -44.45, cz: -8.55,
    w: 14.31, d: 13.91,
  },

  entry: { x: -40.5, z: -8.55, y: PLAYER_HEIGHT },
  exit: { x: -36.3, z: -8.55, y: PLAYER_HEIGHT },
  exitDoor: { x: -37.45, z: -8.55 },
  entrance: { x: -36.3, z: -8.55 },
};

// ============================================================
// LOCAL GEOMETRY ACCUMULATOR (separate from town-wide buckets)
// ============================================================

const buckets = { opaque: [], metal: [], glass: [], glow: [], win: [], label: [] };
const _c = new THREE.Color();

function ipart(geo, bucket, color, opt = {}) {
  const { ao = 1, jitter = 0, at } = opt;
  if (geo.index) { const f = geo.toNonIndexed(); geo.dispose(); geo = f; }
  if (at) geo.translate(at[0], at[1], at[2]);
  _c.set(color);
  const j = jitter ? 1 + (Math.random() - 0.5) * 2 * jitter : 1;
  const r = _c.r * ao * j, g = _c.g * ao * j, b = _c.b * ao * j;
  const pos = geo.attributes.position;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  buckets[bucket].push(geo);
  return geo;
}

function islab(bucket, color, w, h, d, x, y, z, opt = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  return ipart(g, bucket, color, { ...opt, at: [x, y, z] });
}

function mergeBuckets(group) {
  for (const key of Object.keys(buckets)) {
    const list = buckets[key];
    if (!list.length) continue;
    const merged = mergeGeometries(list, false);
    list.forEach(g => g.dispose());
    buckets[key] = [];
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, MAT[key]);
    mesh.name = `interior-${key}`;
    mesh.castShadow = key !== 'glow' && key !== 'win';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
}

// ============================================================
// REGISTRY  (A2)
//
// Interiors are no longer one hard-coded hall. Every enterable room is a def
// registered here, keyed by id and by the building tag it lives in. Each def
// owns its OWN group (built once, hidden), so the enter/exit logic just shows
// the one you walked into. Collision bodies all carry type='interior' and the
// rooms sit at different world positions, so being "inside" filters to
// interior bodies without them ever overlapping between rooms.
// ============================================================

export const INTERIORS = {};          // id -> def
export const INTERIOR_TAGS = new Set();  // building tags that host an interior

function registerInterior(def) {
  INTERIORS[def.id] = def;
  if (def.buildingTag) INTERIOR_TAGS.add(def.buildingTag);
}

export function getInteriorDefs() { return Object.values(INTERIORS); }

/** Nearest registered interior whose outside `entrance` is within maxD2. */
export function nearestEntrance(x, z, maxD2) {
  let best = null;
  for (const def of Object.values(INTERIORS)) {
    const dx = x - def.entrance.x, dz = z - def.entrance.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < maxD2 && (!best || d2 < best.d2)) best = { def, d2 };
  }
  return best;
}

// ============================================================
// STATE
// ============================================================

let currentId = null;
let _renderer = null;
let _sceneRef = null;

export function setInteriorContext(renderer, sceneRef) {
  _renderer = renderer;
  _sceneRef = sceneRef;
}

export function getInteriorGroup() {
  const def = currentId && INTERIORS[currentId];
  return def ? def._group : null;
}

// ============================================================
// BUILD
// ============================================================

export function buildInteriors() {
  // Register every room, then build each into its own hidden group.
  registerInterior(LOUNGE_INTERIOR);
  for (const def of CAFE_INTERIORS) registerInterior(def);
  for (const def of SHOP_INTERIORS) registerInterior(def);
  for (const def of TOWER_INTERIORS) registerInterior(def);

  for (const def of Object.values(INTERIORS)) {
    // Reset the shared accumulator for this room.
    for (const k of Object.keys(buckets)) buckets[k] = [];
    const group = new THREE.Group();
    group.name = 'interior-' + def.id;
    def._group = group;

    def.build(def);                 // fills `buckets` and def._solids
    def.lights(def, group);         // room's own lights
    if (def.collision) def.collision(def);   // bespoke (e.g. multi-floor tower)
    else registerShellCollision(def);        // 4 walls + the builder's solids
    mergeBuckets(group);

    group.visible = false;
    scene.add(group);
  }
  return INTERIORS;
}

// Attach the hall's builder + lights to its def so the loop can drive it the
// same way as every other room.
LOUNGE_INTERIOR.build  = () => buildLounge();
LOUNGE_INTERIOR.lights = (def, group) => buildInteriorLights(group);
LOUNGE_INTERIOR.windowCapture = true;   // the hall shows the live view out

/**
 * Interior lighting, in a deliberate hierarchy.
 *
 *   1. DAYLIGHT is the loudest thing in the room and it comes from the east
 *      windows, so the frontage end is bright and the platform end is not.
 *   2. AMBIENT and bounce fill the rest, kept low enough that the falloff
 *      from window to back wall is actually visible.
 *   3. FIXTURES are local: two pendants over the seating, each a small warm
 *      pool with its own emissive shade.
 *
 * The previous version inverted this — a heavy ambient plus a heavy
 * hemisphere flattened everything to one beige value, and the windows might
 * as well not have been there. Six lights total, which is what the room can
 * afford in a forward renderer.
 */
function buildInteriorLights(interiorGroup) {
  if (!interiorGroup) return;
  const B = LOUNGE_INTERIOR.bounds;

  // 1. Daylight through the frontage.
  const day = new THREE.DirectionalLight(0xe8f0f4, 0.95);
  day.name = 'int-day';
  day.position.set(B.maxX + 16, 7.5, B.cz + 5);
  day.target.position.set(B.minX + 3, 0.6, B.cz - 1);
  interiorGroup.add(day);
  interiorGroup.add(day.target);

  // Spill at each window, so the light has a source you can point at.
  for (const dz of [-4.53, 4.53]) {
    const spill = new THREE.PointLight(0xdcebf2, 0.80, 10, 2);
    spill.name = 'int-spill';
    spill.position.set(B.maxX - 1.5, 2.5, B.cz + dz);
    interiorGroup.add(spill);
  }

  // 2. Fill, kept modest so the room keeps its gradient. Comfortably warm but
  // eased back from the earlier orange so it reads as a lamplit hall, not a
  // sodium-lit one.
  const ambient = new THREE.AmbientLight(0xe9e6db, 0.28);
  ambient.name = 'int-ambient';
  interiorGroup.add(ambient);

  const bounce = new THREE.HemisphereLight(0xf3efe4, 0xa39a86, 1.16);
  bounce.name = 'int-bounce';
  bounce.position.set(B.cx, CEIL_Y, B.cz);
  interiorGroup.add(bounce);

  // A low raking light down the length of the room. Without it the side
  // walls have no directional component at all, and mouldings with no
  // grazing light on them are mouldings you cannot see.
  const rake = new THREE.DirectionalLight(0xf2ece0, 0.42);
  rake.name = 'int-rake';
  rake.position.set(B.maxX + 4, 3.2, B.cz + 16);
  rake.target.position.set(B.minX, 1.6, B.cz - 4);
  interiorGroup.add(rake);
  interiorGroup.add(rake.target);

  // 3. Fixtures — warm, but less orange than before.
  for (const dx of [0.9, -6.6]) {
    const pend = new THREE.PointLight(0xffddb4, 1.42, 9.5, 2);
    pend.name = 'int-pendant';
    pend.position.set(B.cx + dx, CEIL_Y - 1.75, B.cz);
    interiorGroup.add(pend);
  }
}

function buildLounge() {
  const def = LOUNGE_INTERIOR;
  const B = def.bounds;
  const cx = B.cx, cz = B.cz;

  // ---- Shell, set out from the SAME numbers as the exterior ----
  //
  // The building outside is a `civic` family block: 5.1 m ground storey on a
  // 3.9 m structural bay with 0.62 m piers (see facades.js FAMILY.civic).
  // Every rhythm in this room is taken from those figures — the bay lines
  // the beams sit on, the pilasters on the walls, the window centres — so
  // the structure a player sees inside is the structure they saw outside.
  const innerX0 = B.minX + WALL_THICK;
  const innerX1 = B.maxX - WALL_THICK;
  const innerZ0 = B.minZ + WALL_THICK;
  const innerZ1 = B.maxZ - WALL_THICK;
  const iw = innerX1 - innerX0;
  const id_ = innerZ1 - innerZ0;
  const bayW = id_ / BAYS;

  // Bay LINES — the two interior structural lines. Beams sit on them,
  // columns stand under them, pilasters answer them on the walls.
  const bayLines = [innerZ0 + bayW, innerZ0 + 2 * bayW];

  const solids = [];
  const solid = (mnx, mxx, mnz, mxz, tag) => solids.push({ mnx, mxx, mnz, mxz, tag });
  def._solids = solids;

  const P = PALETTE;

  // ---- Floor ----
  // A boarded field with a plain border, and a runner down the aisle. The
  // border stops the boards dying into the skirting, and the runner is what
  // tells a player where to walk before anyone explains it.
  islab('opaque', P.floor, iw, 0.10, id_, cx, FLOOR_Y, cz, { jitter: 0.01 });
  for (let z = innerZ0 + 0.5; z < innerZ1 - 0.2; z += 0.62) {
    islab('opaque', P.floorLine, iw - 1.6, 0.012, 0.03, cx, FLOOR_Y + 0.056, z, { jitter: 0.04 });
  }
  // Border band
  for (const e of [-1, 1]) {
    islab('opaque', P.floorBorder, iw, 0.014, 0.55, cx, FLOOR_Y + 0.057, cz + e * (id_ / 2 - 0.28));
    islab('opaque', P.floorBorder, 0.55, 0.014, id_, cx + e * (iw / 2 - 0.28), FLOOR_Y + 0.057, cz);
  }
  // Aisle runner, from the threshold to the platform step
  islab('opaque', P.runner, iw - 4.6, 0.018, 1.5, cx - 0.4, FLOOR_Y + 0.062, cz, { jitter: 0.015 });
  islab('opaque', P.runnerEdge, iw - 4.6, 0.02, 0.08, cx - 0.4, FLOOR_Y + 0.064, cz - 0.75);
  islab('opaque', P.runnerEdge, iw - 4.6, 0.02, 0.08, cx - 0.4, FLOOR_Y + 0.064, cz + 0.75);

  // ---- Ceiling: coffers between transverse beams ----
  islab('opaque', P.ceil, iw, 0.12, id_, cx, CEIL_Y, cz, { jitter: 0.01 });
  const beamDrop = 0.34, beamW = 0.42;
  for (const bz of bayLines) {
    islab('opaque', P.beam, iw, beamDrop, beamW, cx, CEIL_Y - beamDrop / 2 - 0.06, bz, { jitter: 0.015 });
    islab('opaque', P.beamLt, iw, 0.06, beamW + 0.14, cx, CEIL_Y - beamDrop - 0.03, bz);
  }
  // Longitudinal ribs, shallower than the beams they cross.
  for (const rx of [cx - 3.7, cx + 3.7]) {
    islab('opaque', P.beam, 0.30, 0.22, id_, rx, CEIL_Y - 0.17, cz, { jitter: 0.015 });
  }
  // Recessed coffer panels, one per compartment.
  const zEdges = [innerZ0, bayLines[0], bayLines[1], innerZ1];
  for (let i = 0; i < 3; i++) {
    const z0 = zEdges[i] + (i === 0 ? 0.3 : beamW / 2 + 0.12);
    const z1 = zEdges[i + 1] - (i === 2 ? 0.3 : beamW / 2 + 0.12);
    for (const [xa, xb] of [[innerX0 + 0.35, cx - 3.85], [cx - 3.55, cx + 3.55], [cx + 3.85, innerX1 - 0.35]]) {
      islab('opaque', P.coffer, xb - xa, 0.05, z1 - z0, (xa + xb) / 2, CEIL_Y - 0.10, (z0 + z1) / 2,
            { jitter: 0.02, ao: 0.93 });
    }
  }

  // ---- Walls: base, panelled field, frieze, cornice ----
  dressWall('x', innerZ0, +1, innerX0, innerX1, bayLines, P);
  dressWall('x', innerZ1, -1, innerX0, innerX1, bayLines, P);
  dressWall('z', innerX0, +1, innerZ0, innerZ1, bayLines, P);

  // ---- East wall: the park frontage ----
  const eastSlab = (z0, z1, y0, y1, col) => {
    if (z1 - z0 < 0.01 || y1 - y0 < 0.01) return;
    islab('opaque', col || P.wall, WALL_THICK, y1 - y0, z1 - z0,
          innerX1, (y0 + y1) / 2, (z0 + z1) / 2, { jitter: 0.012 });
  };

  const openW = bayW - CIVIC_PIER;
  const sillY = FLOOR_Y + 0.62;
  const headY = CEIL_Y - 0.92;
  const doorBay = Math.floor(BAYS / 2);
  const DH = 1.55;
  const doorZ0 = cz - DH, doorZ1 = cz + DH;
  const doorTop = FLOOR_Y + 2.75;

  const openings = [];
  let cursorZ = innerZ0;
  for (let i = 0; i < BAYS; i++) {
    const bz = innerZ0 + (i + 0.5) * bayW;
    const z0 = bz - openW / 2, z1 = bz + openW / 2;
    eastSlab(cursorZ, z0, 0, CEIL_Y);
    if (i === doorBay) {
      eastSlab(z0, doorZ0, 0, CEIL_Y);
      eastSlab(doorZ0, doorZ1, doorTop, CEIL_Y);
      eastSlab(doorZ1, z1, 0, CEIL_Y);
    } else {
      eastSlab(z0, z1, 0, sillY);
      eastSlab(z0, z1, headY, CEIL_Y);
      openings.push({ z0, z1, bz });
    }
    cursorZ = z1;
  }
  eastSlab(cursorZ, innerZ1, 0, CEIL_Y);
  // East wall base and frieze, matching the other three.
  islab('opaque', P.base, WALL_THICK + 0.10, 0.26, id_, innerX1 - 0.05, FLOOR_Y + 0.18, cz);
  islab('opaque', P.baseCap, WALL_THICK + 0.14, 0.05, id_, innerX1 - 0.07, FLOOR_Y + 0.33, cz);
  islab('opaque', P.frieze, WALL_THICK + 0.08, 0.20, id_, innerX1 - 0.04, CEIL_Y - 0.62, cz);
  islab('opaque', P.cornice, WALL_THICK + 0.16, 0.13, id_, innerX1 - 0.08, CEIL_Y - 0.42, cz);
  // Pilasters between the openings, answering the exterior piers.
  for (let i = 0; i <= BAYS; i++) {
    const bz = innerZ0 + i * bayW;
    const w = (i === 0 || i === BAYS) ? 0.5 : CIVIC_PIER;
    islab('opaque', P.pilaster, 0.22, CEIL_Y - 0.62 - FLOOR_Y, w, innerX1 - 0.18,
          FLOOR_Y + (CEIL_Y - 0.62 - FLOOR_Y) / 2, bz, { jitter: 0.015 });
    islab('opaque', P.trim, 0.30, 0.12, w + 0.16, innerX1 - 0.22, CEIL_Y - 0.68, bz);
  }

  // ---- Structure: four columns on the bay lines, flanking the seating ----
  //
  // They stand where the beams above them land, clear of the platform and
  // clear of the benches. A column that meets nothing overhead is a post;
  // these carry the transverse beams, which is what makes the room read as
  // built rather than decorated.
  const colX = [cx - 2.75, cx + 3.6];
  for (const px of colX) {
    for (const bz of bayLines) {
      buildColumn(px, bz, P);
      solid(px - 0.31, px + 0.31, bz - 0.31, bz + 0.31, 'hall-column');
    }
  }

  // ---- Windows ----
  def._panes = [];
  for (const o of openings) buildWindow(o, innerX1, sillY, headY, P, def);

  // ---- Doorway, seen from inside ----
  buildDoorway(innerX1, cz, DH, doorTop, P);

  // ---- Pendants ----
  for (const [lx, lz] of [[cx + 0.9, cz], [innerX0 + 2.9, cz]]) buildPendant(lx, lz, P);

  // ---- Programme ----
  buildHallFurniture(cx, cz, innerX0, innerX1, innerZ0, innerZ1, bayLines, P, solid);
}

// ============================================================
// WALL DRESSING
// ============================================================

/**
 * Give a wall architectural depth.
 *
 * A wall in a civic room is not one surface: it is a base that takes wear, a
 * panelled field at body height, a frieze above door height and a cornice
 * where it meets the ceiling. Built as one flat plane, four metres of
 * unbroken colour reads as a backdrop and no amount of lighting fixes it.
 *
 * DEPTHS ARE MEASURED FROM THE WALL'S INNER FACE, not from its centre line.
 * Measured from the centre, every moulding thinner than the wall ends up
 * buried inside it — which is exactly what happened here first time round,
 * and why three of these walls stayed perfectly flat.
 *
 * Panels are a raised surround with a darker field inside rather than a cut
 * recess: on a solid wall that reads the same way and costs four thin strips
 * instead of a hole.
 *
 * @param {'x'|'z'} runAxis  the axis the wall runs along
 * @param {number} fixed     the wall plane's coordinate on the other axis
 * @param {number} inward    +1 or -1, the direction into the room
 */
function dressWall(runAxis, fixed, inward, from, to, bayLines, P) {
  const alongX = runAxis === 'x';
  const len = to - from;
  const mid = (from + to) / 2;
  const face = fixed + inward * WALL_THICK;   // the inner face of the wall

  // Field
  if (alongX) islab('opaque', P.wall, len, CEIL_Y, WALL_THICK, mid, CEIL_Y / 2, fixed + inward * WALL_THICK / 2, { jitter: 0.012 });
  else        islab('opaque', P.wall, WALL_THICK, CEIL_Y, len, fixed + inward * WALL_THICK / 2, CEIL_Y / 2, mid, { jitter: 0.012 });

  /** Place a moulding projecting `proj` into the room from the inner face. */
  const put = (col, u, y, proj, su, sh, opt) => {
    const sd = proj + 0.05;                    // a little embedded in the wall
    const at = face + inward * (proj - sd / 2 + 0.025);
    if (alongX) islab('opaque', col, su, sh, sd, u, y, at, opt);
    else        islab('opaque', col, sd, sh, su, at, y, u, opt);
  };

  // Base, cap, dado, frieze, cornice
  put(P.base,    mid, FLOOR_Y + 0.19, 0.105, len, 0.30);
  put(P.baseCap, mid, FLOOR_Y + 0.37, 0.145, len, 0.07);
  put(P.dado,    mid, FLOOR_Y + 1.04, 0.115, len, 0.10);
  put(P.frieze,  mid, CEIL_Y - 0.60,  0.085, len, 0.24);
  put(P.cornice, mid, CEIL_Y - 0.40,  0.185, len, 0.17);

  // Pilasters on the structural lines, plus one at each end. The long walls
  // get the same count as the frontage so all four read to one rhythm.
  const lines = alongX
    ? [from + 0.34, from + (len * 1) / 3, from + (len * 2) / 3, to - 0.34]
    : [from + 0.34, ...bayLines, to - 0.34];
  for (const u of lines) {
    put(P.pilaster, u, FLOOR_Y + (CEIL_Y - 0.60 - FLOOR_Y) / 2, 0.175, 0.54, CEIL_Y - 0.60 - FLOOR_Y, { jitter: 0.015 });
    put(P.trim,     u, CEIL_Y - 0.70, 0.225, 0.70, 0.14);          // capital
    put(P.trim,     u, FLOOR_Y + 0.44, 0.225, 0.68, 0.11);         // plinth block
  }

  // Panelled field between the pilasters.
  //
  // Each bay is subdivided into panels of roughly 1.8 m. Left as one panel
  // per bay they came out over six metres wide, which from anywhere in the
  // room means looking at the middle of a single flat field with its frame
  // somewhere off to the sides — indistinguishable from an undressed wall.
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i] + 0.34, b = lines[i + 1] - 0.34;
    const span = b - a;
    if (span < 0.7) continue;
    const n = Math.max(1, Math.round(span / 1.8));
    const pw = span / n;
    for (let k = 0; k < n; k++) {
      const u = a + (k + 0.5) * pw;
      const w = pw - 0.16;
      if (w < 0.4) continue;
      panel(put, P, u, FLOOR_Y + 1.18, CEIL_Y - 0.80, w);   // above the dado
      panel(put, P, u, FLOOR_Y + 0.52, FLOOR_Y + 0.94, w);  // below it
      // A slim muntin between panels, so the divisions read as joinery.
      if (k < n - 1) {
        put(P.wallPanel, a + (k + 1) * pw, FLOOR_Y + 1.18 + (CEIL_Y - 0.80 - FLOOR_Y - 1.18) / 2,
            0.115, 0.10, CEIL_Y - 0.80 - FLOOR_Y - 1.18);
      }
    }
  }
}

/** A raised surround with a darker field inside it. */
function panel(put, P, u, y0, y1, w) {
  const h = y1 - y0, yc = (y0 + y1) / 2;
  const t = 0.09;
  put(P.wallSunk, u, yc, 0.030, w, h, { ao: 0.84, jitter: 0.02 });   // sunk field
  put(P.wallPanel, u, y1 - t / 2, 0.115, w, t);                      // head
  put(P.wallPanel, u, y0 + t / 2, 0.115, w, t);                      // foot
  put(P.wallPanel, u - w / 2 + t / 2, yc, 0.115, t, h);              // left stile
  put(P.wallPanel, u + w / 2 - t / 2, yc, 0.115, t, h);              // right stile
}

/** A column: base, shaft with a slight taper expressed as a band, capital. */
function buildColumn(x, z, P) {
  const shaftH = CEIL_Y - 0.62 - FLOOR_Y;
  islab('opaque', P.colBase, 0.62, 0.10, 0.62, x, FLOOR_Y + 0.10, z);
  islab('opaque', P.colBase, 0.54, 0.16, 0.54, x, FLOOR_Y + 0.23, z);
  islab('opaque', P.column, 0.44, shaftH - 0.6, 0.44, x, FLOOR_Y + 0.31 + (shaftH - 0.6) / 2, z,
        { jitter: 0.015 });
  // Shallow flutes: two strips per face, enough to catch a highlight.
  for (const e of [-1, 1]) {
    islab('opaque', P.colFlute, 0.06, shaftH - 0.9, 0.46, x + e * 0.12, FLOOR_Y + 0.42 + (shaftH - 0.9) / 2, z, { ao: 0.9 });
    islab('opaque', P.colFlute, 0.46, shaftH - 0.9, 0.06, x, FLOOR_Y + 0.42 + (shaftH - 0.9) / 2, z + e * 0.12, { ao: 0.9 });
  }
  // Capital
  islab('opaque', P.colBase, 0.54, 0.12, 0.54, x, FLOOR_Y + shaftH - 0.20, z);
  islab('opaque', P.trim, 0.66, 0.12, 0.66, x, FLOOR_Y + shaftH - 0.08, z);
}

/**
 * A window: splayed reveal, sill with a nosing, apron, architrave, and a
 * frame divided by one mullion and one transom.
 */
function buildWindow(o, wallX, sillY, headY, P, def) {
  const w = o.z1 - o.z0;
  const h = headY - sillY;
  const cz = o.bz;

  // Reveal — the thickness of the wall, seen edge-on through the opening.
  for (const e of [-1, 1]) {
    islab('opaque', P.reveal, WALL_THICK * 0.96, h, 0.10,
          wallX - 0.004, (sillY + headY) / 2, cz + e * (w / 2 - 0.05), { ao: 0.82 });
  }
  islab('opaque', P.reveal, WALL_THICK * 0.96, 0.10, w, wallX - 0.004, headY - 0.05, cz, { ao: 0.74 });

  // Architrave around the opening, on the room face.
  islab('opaque', P.trim, 0.13, h + 0.44, 0.17, wallX - 0.10, (sillY + headY) / 2 + 0.1, cz - w / 2 - 0.08);
  islab('opaque', P.trim, 0.13, h + 0.44, 0.17, wallX - 0.10, (sillY + headY) / 2 + 0.1, cz + w / 2 + 0.08);
  islab('opaque', P.trim, 0.14, 0.17, w + 0.5, wallX - 0.11, headY + 0.20, cz);
  islab('opaque', P.trimHi, 0.17, 0.07, w + 0.62, wallX - 0.13, headY + 0.32, cz);

  // Sill: a board with a nosing, and an apron under it.
  islab('opaque', P.sill, 0.40, 0.08, w + 0.30, wallX - 0.19, sillY - 0.02, cz);
  islab('opaque', P.trimHi, 0.46, 0.04, w + 0.38, wallX - 0.22, sillY - 0.08, cz);
  islab('opaque', P.apron, 0.10, 0.22, w - 0.10, wallX - 0.10, sillY - 0.22, cz, { jitter: 0.02 });

  // Frame: jambs, head, transom and a single mullion.
  const fx = wallX - 0.085;
  islab('metal', P.frame, 0.07, h, 0.09, fx, (sillY + headY) / 2, cz - w / 2 + 0.05);
  islab('metal', P.frame, 0.07, h, 0.09, fx, (sillY + headY) / 2, cz + w / 2 - 0.05);
  islab('metal', P.frame, 0.07, 0.09, w, fx, headY - 0.05, cz);
  islab('metal', P.frame, 0.07, 0.09, w, fx, sillY + 0.05, cz);
  islab('metal', P.frame, 0.065, h, 0.075, fx, (sillY + headY) / 2, cz);      // mullion
  islab('metal', P.frame, 0.065, 0.075, w, fx, sillY + h * 0.62, cz);          // transom

  def._panes.push({ z0: o.z0, z1: o.z1, y0: sillY, y1: headY, cz });
}

/**
 * The doorway from inside.
 *
 * No leaf here: the door itself belongs to the exterior entrance, whose
 * recess is hollow for this building, so one door serves both sides. What
 * the room owns is the opening — its reveal, architrave, entablature and
 * the fanlight over it.
 */
function buildDoorway(wallX, cz, DH, doorTop, P) {
  const h = doorTop - FLOOR_Y;
  for (const e of [-1, 1]) {
    islab('opaque', P.reveal, WALL_THICK * 0.96, h + 0.55, 0.13,
          wallX - 0.004, FLOOR_Y + (h + 0.55) / 2, cz + e * (DH - 0.065), { ao: 0.8 });
    // Architrave
    islab('opaque', P.trim, 0.15, h + 0.78, 0.20, wallX - 0.11, FLOOR_Y + (h + 0.78) / 2, cz + e * (DH + 0.14));
    islab('opaque', P.trimHi, 0.19, h + 0.78, 0.07, wallX - 0.14, FLOOR_Y + (h + 0.78) / 2, cz + e * (DH + 0.26));
  }
  islab('opaque', P.reveal, WALL_THICK * 0.96, 0.13, DH * 2, wallX - 0.004, doorTop + 0.49, cz, { ao: 0.72 });

  // Entablature over the door: a lintel, a frieze band and a cornice shelf.
  islab('opaque', P.trim, 0.15, 0.20, DH * 2 + 0.55, wallX - 0.11, doorTop + 0.72, cz);
  islab('opaque', P.frieze, 0.13, 0.22, DH * 2 + 0.40, wallX - 0.10, doorTop + 0.93, cz);
  islab('opaque', P.trimHi, 0.20, 0.09, DH * 2 + 0.70, wallX - 0.14, doorTop + 1.08, cz);

  // Fanlight, divided by three slim bars.
  islab('glass', P.glass, 0.05, 0.40, DH * 2 - 0.10, wallX - 0.115, doorTop + 0.26, cz, { jitter: 0.03 });
  islab('metal', P.frame, 0.065, 0.06, DH * 2 - 0.10, wallX - 0.135, doorTop + 0.06, cz);
  islab('metal', P.frame, 0.065, 0.06, DH * 2 - 0.10, wallX - 0.135, doorTop + 0.46, cz);
  for (const e of [-1, 0, 1]) {
    islab('metal', P.frame, 0.06, 0.40, 0.055, wallX - 0.135, doorTop + 0.26, cz + e * 0.72);
  }

  // Threshold and mat: the outside step repeated inside.
  islab('opaque', P.thresh, 0.42, 0.04, DH * 2 + 0.2, wallX - 0.24, FLOOR_Y + 0.072, cz);
  islab('opaque', P.mat, 1.7, 0.03, DH * 2 - 0.5, wallX - 1.25, FLOOR_Y + 0.066, cz, { jitter: 0.02 });
  islab('opaque', P.matEdge, 1.82, 0.02, DH * 2 - 0.36, wallX - 1.25, FLOOR_Y + 0.058, cz);
}

/** Pendant: rod, canopy, shade, and a lit disc inside it. */
function buildPendant(x, z, P) {
  const dropTo = CEIL_Y - 1.42;
  islab('opaque', P.trim, 0.26, 0.07, 0.26, x, CEIL_Y - 0.13, z);
  islab('metal', P.frame, 0.045, CEIL_Y - 0.16 - dropTo, 0.045, x, (CEIL_Y - 0.16 + dropTo) / 2, z);
  const cone = new THREE.ConeGeometry(0.52, 0.40, 12);
  cone.rotateX(Math.PI);
  cone.translate(x, dropTo + 0.20, z);
  ipart(cone, 'opaque', P.shade, { jitter: 0.015 });
  const rim = new THREE.CylinderGeometry(0.53, 0.53, 0.05, 12);
  rim.translate(x, dropTo + 0.02, z);
  ipart(rim, 'metal', P.frame);
  islab('glow', P.lamp, 0.40, 0.05, 0.40, x, dropTo + 0.06, z);
}

/**
 * The room's contents.
 *
 * Every piece is the one that was already here — platform, lectern, benches,
 * counter, noticeboard, shelves, planting — rebuilt with the parts that make
 * furniture read as furniture: legs rather than end slabs, aprons under
 * seats, nosings on edges, plinths under casework. The layout is unchanged,
 * because the layout was already saying the right thing.
 */
function buildHallFurniture(cx, cz, x0, x1, z0, z1, bayLines, P, solid) {
  // ---- Platform at the closed end ----
  const platX = x0 + 2.4, platH = 0.42;
  const platHW = 1.5, platHD = 3.6;
  const platY = FLOOR_Y + 0.05;
  // Riser, recessed under an overhanging deck, so the deck reads as a lid.
  islab('opaque', P.platRiser, platHW * 2 - 0.16, platH, platHD * 2 - 0.16,
        platX, platY + platH / 2, cz, { jitter: 0.015 });
  islab('opaque', P.platDeck, platHW * 2, 0.09, platHD * 2, platX, platY + platH + 0.045, cz,
        { jitter: 0.015 });
  islab('opaque', P.platNose, platHW * 2 + 0.06, 0.04, platHD * 2 + 0.06, platX, platY + platH - 0.005, cz);
  // A single step up at the front, on the aisle.
  islab('opaque', P.platRiser, 0.42, platH / 2, 1.7, platX + platHW + 0.21, platY + platH / 4, cz);
  islab('opaque', P.platDeck, 0.48, 0.07, 1.76, platX + platHW + 0.21, platY + platH / 2 + 0.035, cz);
  solid(platX - platHW, platX + platHW + 0.45, cz - platHD, cz + platHD, 'hall-platform');

  // Panelled back wall behind the platform, in the hall's accent.
  islab('opaque', P.accentDark, 0.12, 2.6, platHD * 2, x0 + 0.30, FLOOR_Y + 1.75, cz, { jitter: 0.02 });
  for (let i = -1; i <= 1; i++) {
    islab('opaque', P.accent, 0.07, 2.1, 1.7, x0 + 0.37, FLOOR_Y + 1.75, cz + i * 2.0, { jitter: 0.03 });
    islab('opaque', P.trim, 0.09, 0.07, 1.86, x0 + 0.39, FLOOR_Y + 2.84, cz + i * 2.0);
    islab('opaque', P.trim, 0.09, 0.07, 1.86, x0 + 0.39, FLOOR_Y + 0.66, cz + i * 2.0);
  }

  // ---- Lectern ----
  const lx = platX + 0.85, lz = cz - 1.9, lTop = platY + platH + 0.09;
  islab('opaque', P.timberDk, 0.46, 0.08, 0.38, lx, lTop + 0.04, lz);            // foot
  islab('opaque', P.timber, 0.20, 0.86, 0.18, lx, lTop + 0.51, lz);              // shaft
  islab('opaque', P.timberDk, 0.34, 0.07, 0.30, lx, lTop + 0.97, lz);            // collar
  const desk = new THREE.BoxGeometry(0.50, 0.06, 0.40);
  desk.rotateZ(-0.22);
  desk.translate(lx, lTop + 1.10, lz);
  ipart(desk, 'opaque', P.timberLt, { jitter: 0.02 });
  islab('opaque', P.timberDk, 0.52, 0.04, 0.05, lx + 0.02, lTop + 1.04, lz + 0.19);  // book stop
  solid(lx - 0.3, lx + 0.3, lz - 0.28, lz + 0.28, 'hall-lectern');

  // ---- Benches: four rows either side of the aisle ----
  for (let r = 0; r < 4; r++) {
    const bx = platX + 2.9 + r * 1.42;
    for (const s of [-1, 1]) {
      buildBench(bx, cz + s * 1.95, P);
      solid(bx - 0.30, bx + 0.30, cz + s * 1.95 - 1.68, cz + s * 1.95 + 1.68, 'hall-bench-' + r + s);
    }
  }

  // ---- Counter beside the door ----
  const coX = x1 - 2.4, coZ = cz - 4.5, coH = 1.06, coL = 3.0;
  islab('opaque', P.caseDark, 0.72, 0.12, coL - 0.14, coX, FLOOR_Y + 0.11, coZ);          // plinth
  islab('opaque', P.case_, 0.80, coH - 0.22, coL, coX, FLOOR_Y + 0.17 + (coH - 0.22) / 2, coZ,
        { jitter: 0.015 });
  // Two recessed panels on the public face.
  for (const e of [-1, 1]) {
    islab('opaque', P.caseSunk, 0.05, coH - 0.52, coL / 2 - 0.34, coX + 0.40,
          FLOOR_Y + 0.17 + (coH - 0.22) / 2, coZ + e * coL / 4, { ao: 0.9 });
  }
  islab('opaque', P.counterTop, 0.94, 0.07, coL + 0.14, coX, FLOOR_Y + coH, coZ);         // top
  islab('opaque', P.trimHi, 0.98, 0.03, coL + 0.18, coX, FLOOR_Y + coH - 0.045, coZ);     // nosing
  // Return end, so it reads as built-in rather than a free block.
  islab('opaque', P.case_, 0.80, coH - 0.22, 0.8, coX - 0.75, FLOOR_Y + 0.17 + (coH - 0.22) / 2, coZ + coL / 2 - 0.4,
        { jitter: 0.015 });
  islab('opaque', P.counterTop, 0.94, 0.07, 0.94, coX - 0.75, FLOOR_Y + coH, coZ + coL / 2 - 0.4);
  solid(coX - 1.18, coX + 0.5, coZ - coL / 2, coZ + coL / 2, 'hall-counter');

  // ---- Noticeboard ----
  const nbX = cx + 0.6, nbY = FLOOR_Y + 1.95;
  islab('opaque', P.timberDk, 3.6, 1.66, 0.09, nbX, nbY, z0 + 0.13);
  islab('opaque', P.cork, 3.3, 1.36, 0.04, nbX, nbY, z0 + 0.185, { jitter: 0.02 });
  islab('opaque', P.trim, 3.72, 0.08, 0.14, nbX, nbY + 0.87, z0 + 0.14);
  const notes = [P.note1, P.note2, P.note3, P.note4];
  for (let i = 0; i < 10; i++) {
    const nx = nbX + ((i % 5) - 2) * 0.62 + (Math.random() - 0.5) * 0.1;
    const ny = nbY - 0.34 + Math.floor(i / 5) * 0.62 + (Math.random() - 0.5) * 0.07;
    islab('opaque', notes[i % notes.length], 0.36, 0.28, 0.015, nx, ny, z0 + 0.21, { jitter: 0.03 });
    islab('metal', P.frame, 0.03, 0.03, 0.02, nx, ny + 0.15, z0 + 0.225);
  }

  // ---- Reading shelves ----
  const shZ = z1 - 0.32;
  islab('opaque', P.caseDark, 4.3, 0.12, 0.38, cx - 1.0, FLOOR_Y + 0.11, shZ);
  islab('opaque', P.case_, 4.3, 2.16, 0.34, cx - 1.0, FLOOR_Y + 1.25, shZ, { jitter: 0.015 });
  islab('opaque', P.caseSunk, 4.0, 1.9, 0.06, cx - 1.0, FLOOR_Y + 1.25, shZ - 0.16, { ao: 0.85 });
  const bookClr = [P.book1, P.book2, P.book3, P.book4, P.book5, P.book6];
  for (let s = 0; s < 3; s++) {
    const sy = FLOOR_Y + 0.55 + s * 0.58;
    islab('opaque', P.timberLt, 4.0, 0.05, 0.30, cx - 1.0, sy, shZ - 0.03);
    for (let i = 0; i < 15; i++) {
      islab('opaque', bookClr[(i * 2 + s) % bookClr.length],
            0.07 + Math.random() * 0.05, 0.23 + Math.random() * 0.13, 0.20,
            cx - 2.85 + i * 0.26 + Math.random() * 0.04, sy + 0.17, shZ - 0.05, { jitter: 0.05 });
    }
  }
  // End stiles, so the case has sides.
  for (const e of [-1, 1]) {
    islab('opaque', P.case_, 0.12, 2.16, 0.36, cx - 1.0 + e * 2.15, FLOOR_Y + 1.25, shZ);
  }
  islab('opaque', P.trim, 4.46, 0.08, 0.44, cx - 1.0, FLOOR_Y + 2.37, shZ);
  solid(cx - 3.25, cx + 1.25, shZ - 0.38, shZ + 0.24, 'hall-shelves');

  // ---- Planting ----
  for (const [px, pz] of [[x1 - 1.6, z1 - 1.7], [x1 - 1.6, z0 + 1.7], [x0 + 1.5, z1 - 1.8]]) {
    islab('opaque', P.potDark, 0.60, 0.10, 0.60, px, FLOOR_Y + 0.10, pz);
    islab('opaque', P.pot, 0.68, 0.46, 0.68, px, FLOOR_Y + 0.33, pz, { jitter: 0.02 });
    islab('opaque', P.trimHi, 0.76, 0.06, 0.76, px, FLOOR_Y + 0.59, pz);
    islab('opaque', P.soil, 0.60, 0.05, 0.60, px, FLOOR_Y + 0.60, pz);
    for (let i = 0; i < 4; i++) {
      const g = new THREE.IcosahedronGeometry(0.26 + Math.random() * 0.13, 1);
      g.scale(1, 1.4, 1);
      g.translate(px + (Math.random() - 0.5) * 0.34, FLOOR_Y + 0.92 + Math.random() * 0.4,
                  pz + (Math.random() - 0.5) * 0.34);
      ipart(g, 'opaque', i % 2 ? P.leaf : P.leafDk, { jitter: 0.07 });
    }
    solid(px - 0.42, px + 0.42, pz - 0.42, pz + 0.42, 'hall-planter');
  }
}

/**
 * A bench: four legs, an apron, a seat with a nosing, and a slatted back.
 *
 * The old version was a slab on two end blocks, which is why the seating read
 * as blocking-out. The parts below are the minimum that makes a bench a
 * bench — you can see under it, and the back is boards rather than a panel.
 */
function buildBench(x, z, P) {
  const seatY = FLOOR_Y + 0.46;
  const L = 3.25, W = 0.50;
  // Legs
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) {
      islab('opaque', P.timberDk, 0.08, seatY - FLOOR_Y - 0.04, 0.08,
            x + f * (W / 2 - 0.08), FLOOR_Y + (seatY - FLOOR_Y) / 2, z + e * (L / 2 - 0.22));
    }
  }
  // Apron rails
  for (const f of [-1, 1]) {
    islab('opaque', P.timberDk, 0.05, 0.09, L - 0.36, x + f * (W / 2 - 0.08), seatY - 0.13, z);
  }
  // Seat: two boards with a gap, and a nosing along the front.
  islab('opaque', P.timber, W * 0.46, 0.055, L, x - W * 0.26, seatY, z, { jitter: 0.02 });
  islab('opaque', P.timber, W * 0.46, 0.055, L, x + W * 0.26, seatY, z, { jitter: 0.02 });
  // Nosing on the FRONT edge — the west side, facing the platform.
  islab('opaque', P.timberLt, 0.05, 0.035, L + 0.04, x - W / 2 + 0.01, seatY + 0.012, z);

  // Back: two rails on short posts, on the EAST side of the seat.
  //
  // A bench's back is behind the sitter, so putting it on the west put the
  // whole congregation with their backs to the platform and their faces to
  // the door. The platform is at the west end of the hall; the backs belong
  // at the east end, and everything in the room — aisle, seating, lectern —
  // then points the same way.
  const backX = x + W / 2 - 0.07;
  for (const e of [-1, 0, 1]) {
    islab('opaque', P.timberDk, 0.07, 0.56, 0.07, backX, seatY + 0.30, z + e * (L / 2 - 0.30));
  }
  islab('opaque', P.timber, 0.05, 0.15, L - 0.06, backX, seatY + 0.26, z, { jitter: 0.02 });
  islab('opaque', P.timber, 0.05, 0.13, L - 0.06, backX, seatY + 0.50, z, { jitter: 0.02 });
  islab('opaque', P.timberLt, 0.06, 0.05, L, backX, seatY + 0.59, z);
}

/**
 * Collision for the room.
 *
 * The four walls stay SOLID across their full span, exactly as before: the
 * exterior shell is filtered out while the player is inside, so an opening
 * left in an interior wall would let them walk out through the building.
 * Leaving is the E key at the door, not a gap in the geometry.
 */
function registerShellCollision(def) {
  const B = def.room || def.bounds;
  const innerX0 = B.minX + WALL_THICK;
  const innerX1 = B.maxX - WALL_THICK;
  const innerZ0 = B.minZ + WALL_THICK;
  const innerZ1 = B.maxZ - WALL_THICK;
  const id = def.id;

  // The four walls stay SOLID across their full span: the exterior shell is
  // filtered out while inside, so an opening in an interior wall would let the
  // player walk out through the building. Leaving is the E key at the door.
  registerBody(innerX0 - WALL_THICK, innerX0 + WALL_THICK, innerZ0, innerZ1, id + '-wall-west');
  registerBody(innerX0, innerX1, innerZ1 - WALL_THICK, innerZ1 + WALL_THICK, id + '-wall-north');
  registerBody(innerX0, innerX1, innerZ0 - WALL_THICK, innerZ0 + WALL_THICK, id + '-wall-south');
  registerBody(innerX1 - WALL_THICK, innerX1 + WALL_THICK, innerZ0, innerZ1, id + '-wall-east');

  // Everything else is registered from the list the builder filled in as it
  // placed the geometry — each body corresponds to a thing actually built.
  for (const s of (def._solids || [])) {
    registerBody(s.mnx, s.mxx, s.mnz, s.mxz, s.tag);
  }
}

function registerBody(minX, maxX, minZ, maxZ, tag, floor, yBase, yTop) {
  collisionRegistry.registerBody({
    minX, maxX, minY: yBase ?? 0, maxY: yTop ?? 4.5, minZ, maxZ,
    type: 'interior', tag,
    floor: floor,   // undefined for single-storey rooms (= ground level)
  });
}

// ============================================================
// ENTER / EXIT
// ============================================================

export function enterInterior(id) {
  const def = INTERIORS[id];
  if (!def || !def._group) return null;
  def._group.visible = true;
  currentId = id;
  if (def.windowCapture) captureWindowView(def);
  return { ...def.entry };
}

export function exitInterior() {
  const def = currentId && INTERIORS[currentId];
  if (!def || !def._group) return null;
  def._group.visible = false;
  if (def.windowCapture) {
    disposeWindowMeshes(def);
    if (def._renderTarget) { def._renderTarget.dispose(); def._renderTarget = null; }
  }
  currentId = null;
  return { ...def.exit };
}

/**
 * Fill the windows with the view out of them.
 *
 * The previous version built its camera at
 *   position(_winX, _winCY, _winX + 0.5)
 * using the wall's X coordinate as a Z coordinate, so it stood roughly 30 m
 * south of the building and looked at nothing. That is why the window read
 * as a blank grey panel rather than as a window.
 *
 * One wide render is taken from the wall looking out across the park and the
 * panes each show their own slice of it. Three panes on one wall all face
 * the same way, so slicing a single frame is both cheaper than three renders
 * and very close to correct.
 */
function captureWindowView(def) {
  if (!def._panes || !def._panes.length || !_renderer || !_sceneRef) return;
  if (def.windowAxis === 'z') return captureFrontageView(def);
  const interiorGroup = def._group;

  const W = 1024, H = 512;
  const target = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  target.texture.colorSpace = _renderer.outputColorSpace;

  const B = def.bounds;
  const eyeY = FLOOR_Y + 1.7;
  // Far enough out to clear the building's own frontage. The civic
  // colonnade's columns project about 0.9 m and the entrance canopy 1.7 m,
  // so a camera set just outside the wall face ends up INSIDE a column and
  // renders the inside of a box — a flat grey panel, which is precisely what
  // the windows were showing.
  const camX = B.maxX + 3.4;
  const hFov = 96;                      // wide enough to cover all three bays

  const cam = new THREE.PerspectiveCamera(60, W / H, 0.2, 1200);
  // Vertical fov from the horizontal one, so the slice maths below is honest.
  cam.fov = 2 * Math.atan(Math.tan(hFov * Math.PI / 360) / cam.aspect) * 180 / Math.PI;
  cam.position.set(camX, eyeY, B.cz);
  // Aim below the horizon. A window at eye height mostly shows ground, road
  // and planting; pointed level, the frame fills with sky and every pane
  // reads as a flat pale panel — which is what these were doing.
  cam.lookAt(camX + 10, eyeY - 2.6, B.cz);
  cam.updateProjectionMatrix();

  const wasVisible = interiorGroup.visible;
  interiorGroup.visible = false;
  const prev = _renderer.getRenderTarget();
  _renderer.setRenderTarget(target);
  _renderer.render(_sceneRef, cam);
  _renderer.setRenderTarget(prev);
  interiorGroup.visible = wasVisible;

  // Map each pane to its own slice of the wide frame.
  //
  // The previous mapping divided a metre offset by a tangent as though it
  // were already a ratio, which sent every pane's UVs off the end of the
  // texture; clamped, they all collapsed to a single column and the windows
  // rendered as one smeared colour. Panes are now spread across the frame in
  // proportion to where they sit along the wall, which is what the single
  // wide capture is for.
  const zs = def._panes.map(q => q.cz);
  const zMin = Math.min(...zs), zMax = Math.max(...zs);
  const half = Math.max(1e-3, (zMax - zMin) / 2 + 2.2);
  const SPREAD = 0.78;
  const uOf = z => 0.5 + ((z - (zMin + zMax) / 2) / half) * 0.5 * SPREAD;

  disposeWindowMeshes(def);
  def._renderTarget = target;
  def._windowMeshes = [];

  for (const pane of def._panes) {
    const w = pane.z1 - pane.z0;
    const h = pane.y1 - pane.y0;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.rotateY(-Math.PI / 2);          // face into the room
    const uv = geo.attributes.uv;
    const uA = Math.max(0, Math.min(1, uOf(pane.z0)));
    const uB = Math.max(0, Math.min(1, uOf(pane.z1)));
    for (let i = 0; i < uv.count; i++) {
      // Squeeze the pane's UVs into its own slice of the wide frame.
      uv.setX(i, uA + uv.getX(i) * (uB - uA));
      // Span from the near footway at the sill up to the trees and the park
      // at the head. Sat lower in the frame the panes showed nothing but
      // empty carriageway, which is a correct view of the road and a useless
      // thing to put in a window.
      uv.setY(i, 0.22 + uv.getY(i) * 0.74);
    }
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: target.texture }));
    mesh.position.set(B.maxX - WALL_THICK - 0.14, (pane.y0 + pane.y1) / 2, pane.cz);
    mesh.name = 'hall-window';
    interiorGroup.add(mesh);
    def._windowMeshes.push(mesh);
  }
}

/**
 * The same idea as the hall's windows, for a shopfront.
 *
 * A shop's glazing faces +Z, so the capture is taken from just outside the
 * frontage looking out across the footway, and the panes take their slices
 * across X rather than Z. Mind the handedness: a camera looking toward +Z has
 * world -X on its right, so the leftmost column of the frame is the EAST end
 * of the wall and each pane's UVs run accordingly — get that backwards and
 * the street outside appears mirrored, which reads as wrong long before
 * anyone works out why.
 */
function captureFrontageView(def) {
  const interiorGroup = def._group;
  const B = def.bounds, R = def.room;
  const W = 1024, H = 512;
  const target = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  target.texture.colorSpace = _renderer.outputColorSpace;

  const eyeY = SHOP_FLOOR_Y + 1.62;
  // Clear of the building's own frontage and awning, but still close enough
  // that the view is this shop's stretch of street and not the next block's.
  const camZ = B.maxZ + 3.0;
  const hFov = 94;

  const cam = new THREE.PerspectiveCamera(60, W / H, 0.2, 1200);
  cam.fov = 2 * Math.atan(Math.tan(hFov * Math.PI / 360) / cam.aspect) * 180 / Math.PI;
  cam.position.set(B.cx, eyeY, camZ);
  // Only slightly below level: a café window wants the trees and the far side
  // of the street in it, not a frame full of carriageway.
  cam.lookAt(B.cx, eyeY - 1.5, camZ + 10);
  cam.updateProjectionMatrix();

  const wasVisible = interiorGroup.visible;
  interiorGroup.visible = false;
  const prev = _renderer.getRenderTarget();
  _renderer.setRenderTarget(target);
  _renderer.render(_sceneRef, cam);
  _renderer.setRenderTarget(prev);
  interiorGroup.visible = wasVisible;

  const xs = def._panes.map(q => q.cx);
  const xMid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const half = Math.max(1e-3, (Math.max(...xs) - Math.min(...xs)) / 2 + 2.4);
  const SPREAD = 0.80;
  // u = 0 is the frame's left edge, which is +X in the world.
  const uOf = x => 0.5 - ((x - xMid) / half) * 0.5 * SPREAD;

  disposeWindowMeshes(def);
  def._renderTarget = target;
  def._windowMeshes = [];

  const innerFace = R.maxZ - WALL_THICK * 2;
  for (const pane of def._panes) {
    const w = pane.x1 - pane.x0, h = pane.y1 - pane.y0;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.rotateY(Math.PI);               // face into the room (-Z)
    // After that turn the pane's local +X is world -X, so uv.x = 0 sits at
    // the pane's EAST edge.
    const uA = uOf(pane.x1), uB = uOf(pane.x0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, Math.max(0, Math.min(1, uA + uv.getX(i) * (uB - uA))));
      const a = pane.v0 ?? 0.16, b = pane.v1 ?? 0.92;
      uv.setY(i, a + uv.getY(i) * (b - a));
    }
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: target.texture }));
    mesh.position.set(pane.cx, (pane.y0 + pane.y1) / 2, innerFace - 0.012);
    mesh.name = 'shop-window';
    interiorGroup.add(mesh);
    def._windowMeshes.push(mesh);
  }
}

function disposeWindowMeshes(def) {
  for (const m of (def._windowMeshes || [])) {
    if (m.parent) m.parent.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }
  def._windowMeshes = [];
}

/**
 * The book on the shelf you are standing at and looking toward, if any.
 * Facing matters: a shelf behind you is not one you are reading.
 */
export function bookNear(x, z, fx, fz, maxD = 1.25) {
  const def = currentId && INTERIORS[currentId];
  if (!def || !def._books || !def._books.length) return null;
  let best = null, bestD = maxD * maxD;
  for (const b of def._books) {
    const dx = b.x - x, dz = b.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= bestD || d2 < 1e-4) continue;
    const inv = 1 / Math.sqrt(d2);
    if ((dx * inv) * fx + (dz * inv) * fz < 0.45) continue;   // behind you
    bestD = d2; best = b;
  }
  if (!best) return null;
  const [title, author] = BOOK_TITLES[best.i % BOOK_TITLES.length];
  return { title, author, y: best.y };
}

export function getCurrentInterior() {
  return (currentId && INTERIORS[currentId]) || null;
}

// ============================================================
// A2 — WALK-IN SHOP INTERIORS  (café, bookstore)
//
// A parametric room that fills a commercial unit: boarded floor, a simple
// beamed ceiling with two warm pendants, three dressed solid walls and a
// north FRONTAGE of two lit display windows flanking the hollow entrance
// door. A `fitout` furnishes it. Front is +Z, to match the host buildings'
// north entrance. Built with the same `islab`/`ipart` accumulator as the
// hall, so it merges into the same four draw calls.
// ============================================================

// The finished floor of a shop.
//
// The host building lays a structural slab whose top is at y = 0.50, so a
// finished floor at 0.42 put its surface 30 mm UNDER the building and the
// timber never showed — the pale slab did, which is why these rooms looked
// like they were floored in stone. Raised to sit on top of it, with margin.
const SHOP_FLOOR_Y = 0.48;

// ---- Palettes --------------------------------------------------------------
const CAFE_P = {
  wall: 0xe7e0cb, wallSunk: 0xd6cdb6, base: 0x6b5842, cornice: 0xefe8d7,
  reveal: 0xcfc7b0, frame: 0x3a3a38,
  ceil: 0xece6d6, beam: 0xb6a079,
  floor: 0xc0996d, floorLine: 0xa17c54,
  counter: 0x53402f, counterTop: 0x33403a, counterToe: 0x3e3023,
  shelfBack: 0x47382a, caseGlass: 0xaec6cc,
  seat: 0xb98a5c, tableTop: 0x7d5a3c, metal: 0x2b2a28,
  accent: 0x6f9460, accentDk: 0x50704a,
  lamp: 0xffe3bc, glass: 0xa9c6cf,
  jar1: 0xcaa06a, jar2: 0x8a5a3a, jar3: 0xe0c090, jar4: 0x9a6a4a,
  pot: 0xb6ad9b, potDk: 0x8a8274, soil: 0x4a3e2e, leaf: 0x5f9048, leafDk: 0x497339,
  light: {
    day: 0xfaeeda, dayI: 0.80, spill: 0xf6e8cc, spillI: 0.50,
    amb: 0xf2e6cf, ambI: 0.38, sky: 0xfbf3e4, ground: 0xa58a62, bounceI: 0.88,
    lampI: 1.45, pendants: [-1.0, 2.6],
  },
};
const BOOK_P = {
  wall: 0xe5dec8, wallSunk: 0xd4ccb4, base: 0x5f4a36, cornice: 0xece5d4,
  reveal: 0xcdc5ae, frame: 0x6a523a,
  ceil: 0xe8e2d2, beam: 0xaf9670,
  floor: 0xa07c52, floorLine: 0x846743,
  counter: 0x6e5438, counterTop: 0x8a6a46, counterToe: 0x4f3d28,
  shelf: 0x7c6143, shelfBack: 0x5e4733, shelfLt: 0xb49468,
  feature: 0x3a4f5e, seat: 0x7a5236, tableTop: 0x8a6a46, metal: 0x4a3a29,
  accent: 0x5f7390, lamp: 0xffe3bc, glass: 0xa9c6cf,
  pot: 0xb6ad9b, potDk: 0x8a8274, soil: 0x4a3e2e, leaf: 0x5f9048, leafDk: 0x497339,
  light: {
    day: 0xf6eedd, dayI: 0.72, spill: 0xf2e6d0, spillI: 0.46,
    amb: 0xeee2ca, ambI: 0.46, sky: 0xf8f1e2, ground: 0x9c8158, bounceI: 0.98,
    lampI: 1.75, pendants: [-2.2, 1.0, 3.4],
  },
};
// A spread of spine colours for shelved books.
const SPINES = [0x8a6a4a, 0x5d5344, 0xa8875f, 0x4f6b4a, 0x94704e, 0x6b6152,
                0x7a5a6a, 0x4a6a8a, 0xb0794a, 0x567a5a, 0x8a4a3a, 0x9a8a4a];

// ============================================================
// LETTERED SURFACES — the book atlas
//
// A library whose books are coloured blocks reads as scenery. A library whose
// books have TITLES reads as a place someone keeps. So every spine that faces
// an aisle at reading height carries real lettering, drawn once into a single
// 2048 atlas and sampled per-face, which keeps the whole library inside one
// extra draw call.
//
// Atlas layout:
//   y    0..1536   48 spine cells, 16 across x 3 down, each 128 x 512
//   y 1536..2048   8 plates, 4 across x 2 down, each 512 x 256
//                  plates 0..5 = section signs, 6 = reading-room board,
//                  7 = a grid of 32 flat swatches for the non-spine faces
// ============================================================

const ATLAS = 2048;
const SPINE_W = 128, SPINE_H = 512, SPINE_COLS = 16, SPINE_ROWS = 3;
const SPINE_N = SPINE_COLS * SPINE_ROWS;
const PLATE_W = 512, PLATE_H = 256, PLATE_COLS = 4, PLATE_Y0 = SPINE_H * SPINE_ROWS;

// Invented titles. A real shelf is mostly quiet literary and field writing with
// the odd atlas — and a few here lean, lightly, on what Elysium is about.
const BOOK_TITLES = [
  ['The Long Quiet', 'E. MARROW'],          ['Salt and Lantern', 'J. OKELLO'],
  ['Fieldnotes on Weather', 'A. VANE'],     ["The Cartographer's Wife", 'N. ADUKE'],
  ['Orbits of Small Things', 'R. CASTELLAN'], ['A Grammar of Rivers', 'T. LINDQVIST'],
  ['The Hollow Season', 'M. OYELARAN'],     ['Letters Never Sent', 'P. GRIEVE'],
  ['On Walking Slowly', 'D. ACHTERBERG'],   ['The Blue Hour', 'S. TAMM'],
  ['Houses of the Interior', 'K. MBEKI'],   ['Nine Ways to Leave', 'F. RUIZ'],
  ['The Patient Light', 'H. VARGA'],        ['Glass, Iron, Air', 'L. FENN'],
  ['A Catalogue of Doors', 'C. NABWIRE'],   ['The Second Harvest', 'O. BRANDT'],
  ['What the Tide Keeps', 'I. SERRANO'],    ['Meridian Notes', 'THE SURVEY'],
  ['Thin Places', 'G. HALLORAN'],           ['The Orchard Papers', 'Y. SATO'],
  ['Ordinary Machines', 'B. KOWALSKI'],     ['The Keeping of Bees', 'R. ANAND'],
  ['Distance and Its Uses', 'V. LYKKE'],    ['A Short History of Rain', 'W. DUBE'],
  ["The Lamplighter's Year", 'E. ROSSO'],   ['Signal and Hearth', 'N. PETROV'],
  ['The Quiet Engine', 'A. BERHANE'],       ['Roads Without Names', 'J. IMANI'],
  ['The Winter Atlas', 'M. SORENSEN'],      ['Everything Stays', 'L. MARCHETTI'],
  ['The Found Hours', 'T. NAKAMURA'],       ['Stone, Then Water', 'P. ODUYA'],
  ['A Theory of Doorways', 'R. FALK'],      ['The Travelling Light', 'S. MWANGI'],
  ['Notes from the Hollow', 'D. KEANE'],    ['The Borrowed Coast', 'A. LINDSTROM'],
  ['Small Gods of Weather', 'C. MUTESI'],   ['The Unsent Archive', 'H. BRECHT'],
  ['Paper Boats', 'Y. CHEN'],               ['The Long Way Round', 'E. DONOGHUE'],
  ['Hands and Other Tools', 'M. FARAJ'],    ['The Evening Register', 'J. SALTER'],
  ['A Book of Returns', 'N. HADDAD'],       ['The Slow Garden', 'I. PETROVA'],
  ['Across the Meridian', 'L. OKONKWO'],    ['The Weight of Light', 'R. SHAH'],
  ['Mornings in Elsewhere', 'B. AALTO'],    ['The Last Good Map', 'T. FERREIRA'],
];

// Cloth, ink and foil for a spine. Kept in Elysium's register: bindery colours,
// nothing primary.
const SPINE_PAL = [
  { bg: '#7d4a3a', ink: '#f3e6cf', foil: '#d8b36a' },
  { bg: '#3f5a4a', ink: '#eef0e2', foil: '#c9b67a' },
  { bg: '#2f4356', ink: '#e8eef4', foil: '#b7c6d4' },
  { bg: '#6b5a3a', ink: '#f6efdc', foil: '#e0c88a' },
  { bg: '#58324a', ink: '#f2e4ea', foil: '#cfa9bc' },
  { bg: '#8a6a3e', ink: '#fbf3df', foil: '#f0d9a0' },
  { bg: '#39403a', ink: '#e6e8e0', foil: '#a8b49a' },
  { bg: '#7a3730', ink: '#f6e3d6', foil: '#e2b48e' },
  { bg: '#46506b', ink: '#e9ecf6', foil: '#bcc4e0' },
  { bg: '#5e5141', ink: '#f2ebdb', foil: '#cdb68c' },
  { bg: '#334d4a', ink: '#e4efed', foil: '#a7c8c2' },
  { bg: '#6a4258', ink: '#f3e6ee', foil: '#d2a9c2' },
];

const SECTIONS = ['FICTION', 'POETRY', 'HISTORY', 'VOYAGES', 'NATURE', 'MEMOIR'];

let _atlasTex = null;

function _cvs(w, h) { const e = document.createElement('canvas'); e.width = w; e.height = h; return e; }

/** Largest font size at which `text` fits `maxW`, within [min,max]. */
function _fitFont(c, text, maxW, weight, family, max, min) {
  for (let s = max; s > min; s -= 1) {
    c.font = `${weight} ${s}px ${family}`;
    if (c.measureText(text).width <= maxW) return s;
  }
  c.font = `${weight} ${min}px ${family}`;
  return min;
}

function _drawSpine(c, i) {
  const col = i % SPINE_COLS, row = (i / SPINE_COLS) | 0;
  const x0 = col * SPINE_W, y0 = row * SPINE_H;
  const [title, author] = BOOK_TITLES[i % BOOK_TITLES.length];
  const P = SPINE_PAL[i % SPINE_PAL.length];

  c.save();
  c.beginPath(); c.rect(x0, y0, SPINE_W, SPINE_H); c.clip();
  // Cloth, with a little shading across the round of the spine.
  const g = c.createLinearGradient(x0, 0, x0 + SPINE_W, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(0.22, 'rgba(0,0,0,0)');
  g.addColorStop(0.78, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = P.bg; c.fillRect(x0, y0, SPINE_W, SPINE_H);
  c.fillStyle = g; c.fillRect(x0, y0, SPINE_W, SPINE_H);
  // Head and tail bands.
  c.fillStyle = 'rgba(0,0,0,0.22)';
  c.fillRect(x0, y0 + 26, SPINE_W, 7); c.fillRect(x0, y0 + SPINE_H - 86, SPINE_W, 7);
  c.fillStyle = P.foil;
  c.fillRect(x0 + 14, y0 + 40, SPINE_W - 28, 3);
  c.fillRect(x0 + 14, y0 + SPINE_H - 78, SPINE_W - 28, 3);

  // Title, reading bottom-to-top the way a shelved spine does.
  c.translate(x0 + SPINE_W / 2, y0 + SPINE_H / 2);
  c.rotate(-Math.PI / 2);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const avail = SPINE_H - 150;
  let words = title.split(' '), lines = [title];
  c.font = `600 40px Georgia, serif`;
  if (c.measureText(title).width > avail && words.length > 1) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  const fs = Math.min(...lines.map(l => _fitFont(c, l, avail, 600, 'Georgia, serif', 42, 17)));
  c.font = `600 ${fs}px Georgia, serif`;
  c.fillStyle = P.ink;
  const off = lines.length > 1 ? fs * 0.62 : 0;
  lines.forEach((l, k) => c.fillText(l, 0, -6 - off + k * fs * 1.24));
  // Author at the tail.
  const afs = _fitFont(c, author, SPINE_H * 0.4, '500', 'Arial, sans-serif', 22, 11);
  c.font = `500 ${afs}px Arial, sans-serif`;
  c.fillStyle = P.foil;
  c.fillText(author, -(SPINE_H / 2) + 62, -4);
  c.restore();
}

function _drawPlate(c, p, draw) {
  const col = p % PLATE_COLS, row = (p / PLATE_COLS) | 0;
  const x0 = col * PLATE_W, y0 = PLATE_Y0 + row * PLATE_H;
  c.save(); c.beginPath(); c.rect(x0, y0, PLATE_W, PLATE_H); c.clip();
  c.translate(x0, y0); draw(c); c.restore();
}

function _sectionPlate(c, name) {
  const g = c.createLinearGradient(0, 0, 0, PLATE_H);
  g.addColorStop(0, '#2f3a42'); g.addColorStop(1, '#1e262c');
  c.fillStyle = g; c.fillRect(0, 0, PLATE_W, PLATE_H);
  c.strokeStyle = '#c9a24a'; c.lineWidth = 5;
  c.strokeRect(16, 16, PLATE_W - 32, PLATE_H - 32);
  c.fillStyle = '#f3ead3'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const fs = _fitFont(c, name, PLATE_W - 90, 700, 'Georgia, serif', 96, 36);
  c.font = `700 ${fs}px Georgia, serif`;
  c.fillText(name, PLATE_W / 2, PLATE_H / 2 - 12);
  c.fillStyle = '#c9a24a'; c.font = '600 26px Arial, sans-serif';
  c.fillText('MERIDIAN BOOKS', PLATE_W / 2, PLATE_H - 54);
}

function bookAtlas() {
  if (_atlasTex) return _atlasTex;
  const el = _cvs(ATLAS, ATLAS), c = el.getContext('2d');
  c.fillStyle = '#6a5a44'; c.fillRect(0, 0, ATLAS, ATLAS);
  for (let i = 0; i < SPINE_N; i++) _drawSpine(c, i);
  SECTIONS.forEach((s, i) => _drawPlate(c, i, cc => _sectionPlate(cc, s)));
  _drawPlate(c, 6, cc => {
    const g = cc.createLinearGradient(0, 0, 0, PLATE_H);
    g.addColorStop(0, '#2f3a42'); g.addColorStop(1, '#1e262c');
    cc.fillStyle = g; cc.fillRect(0, 0, PLATE_W, PLATE_H);
    cc.strokeStyle = '#c9a24a'; cc.lineWidth = 5; cc.strokeRect(16, 16, PLATE_W - 32, PLATE_H - 32);
    cc.fillStyle = '#f3ead3'; cc.textAlign = 'center'; cc.textBaseline = 'middle';
    cc.font = '700 60px Georgia, serif';
    cc.fillText('READING ROOM', PLATE_W / 2, PLATE_H / 2 - 22);
    cc.fillStyle = '#c9a24a'; cc.font = '500 28px Georgia, serif';
    cc.fillText('please leave books on the table', PLATE_W / 2, PLATE_H / 2 + 46);
  });
  // Swatch grid: flat colours for the faces of a book that are not its spine.
  _drawPlate(c, 7, cc => {
    for (let k = 0; k < 32; k++) {
      const sc = k % 8, sr = (k / 8) | 0;
      const P = SPINE_PAL[k % SPINE_PAL.length];
      cc.fillStyle = k < SPINE_PAL.length * 2 && k >= SPINE_PAL.length ? '#e8dfc8' : P.bg;
      cc.fillRect(sc * 64, sr * 64, 64, 64);
    }
  });

  const tex = new THREE.CanvasTexture(el);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  MAT.label.map = tex;
  MAT.label.needsUpdate = true;
  _atlasTex = tex;
  return tex;
}

// ---- Atlas regions, in UV space (canvas y is down, texture v is up) --------
function spineRegion(i) {
  const k = ((i % SPINE_N) + SPINE_N) % SPINE_N;
  const col = k % SPINE_COLS, row = (k / SPINE_COLS) | 0;
  const x0 = col * SPINE_W, y0 = row * SPINE_H;
  return [x0 / ATLAS, 1 - (y0 + SPINE_H) / ATLAS, (x0 + SPINE_W) / ATLAS, 1 - y0 / ATLAS];
}
function plateRegion(p) {
  const col = p % PLATE_COLS, row = (p / PLATE_COLS) | 0;
  const x0 = col * PLATE_W, y0 = PLATE_Y0 + row * PLATE_H;
  return [x0 / ATLAS, 1 - (y0 + PLATE_H) / ATLAS, (x0 + PLATE_W) / ATLAS, 1 - y0 / ATLAS];
}
/** A single flat colour from the swatch grid, as a degenerate UV point. */
function swatchUV(k) {
  const i = ((k % 32) + 32) % 32;
  const col = PLATE_COLS - 1, row = 1;
  const bx = col * PLATE_W, by = PLATE_Y0 + row * PLATE_H;
  const x = bx + (i % 8) * 64 + 32, y = by + ((i / 8) | 0) * 64 + 32;
  return [x / ATLAS, 1 - y / ATLAS];
}

// BoxGeometry lays its UVs out four per face in the order +X -X +Y -Y +Z -Z,
// with the corners running (0,1) (1,1) (0,0) (1,0).
const FACE_IX = { px: 0, nx: 1, py: 2, ny: 3, pz: 4, nz: 5 };

/**
 * A box whose chosen face samples a rectangle of the atlas and whose other
 * five faces sample one flat swatch.
 *
 * No per-face mirroring is applied, and that is deliberate: BoxGeometry
 * already lays each face's u axis along that face's own left-to-right as seen
 * from outside the box (it flips the geometry direction, not the UVs). An
 * extra flip here is what wrote every spine backwards.
 */
function atlasBox(w, h, d, x, y, z, face, region, swatch, opt = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const [su, sv] = swatchUV(swatch);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, su, sv);
  const fi = FACE_IX[face];
  const [u0, v0, u1, v1] = region;
  // corner order within a face: (0,1) (1,1) (0,0) (1,0)
  const corners = [[u0, v1], [u1, v1], [u0, v0], [u1, v0]];
  for (let k = 0; k < 4; k++) uv.setXY(fi * 4 + k, corners[k][0], corners[k][1]);
  g.translate(x, y, z);
  return ipart(g, 'label', opt.tint ?? 0xffffff, { jitter: opt.jitter ?? 0, ao: opt.ao ?? 1 });
}

/** A flat lettered panel (section sign, notice board) facing `face`. */
function atlasPanel(w, h, x, y, z, face, plate, opt = {}) {
  return atlasBox(w, h, opt.thick ?? 0.05, x, y, z, face, plateRegion(plate), 16, opt);
}

// ---- Shell -----------------------------------------------------------------
function dressShopWall(axis, fixed, inward, from, to, F_Y, CEIL, P) {
  const alongX = axis === 'x';
  const len = to - from, mid = (from + to) / 2;
  const H = CEIL - F_Y, yc = (F_Y + CEIL) / 2;
  const faceCtr = fixed + inward * WALL_THICK / 2;
  if (alongX) islab('opaque', P.wall, len, H, WALL_THICK, mid, yc, faceCtr, { jitter: 0.012 });
  else        islab('opaque', P.wall, WALL_THICK, H, len, faceCtr, yc, mid, { jitter: 0.012 });

  const face = fixed + inward * WALL_THICK;
  const put = (col, u, y, proj, su, sh, opt) => {
    const sd = proj + 0.05;
    const at = face + inward * (proj - sd / 2 + 0.02);
    if (alongX) islab('opaque', col, su, sh, sd, u, y, at, opt);
    else        islab('opaque', col, sd, sh, su, at, y, u, opt);
  };
  put(P.base,    mid, F_Y + 0.17, 0.09, len, 0.30);
  put(P.cornice, mid, CEIL - 0.16, 0.12, len, 0.18);
  put(P.wallSunk, mid, F_Y + 1.06, 0.035, len, 0.05, { ao: 0.9 });
}

function buildShopWindow(P, xa, xb, sillY, headY, zc, innerFace) {
  const w = xb - xa, h = headY - sillY, xcc = (xa + xb) / 2;
  islab('win', 0xeef4f8, w - 0.12, h - 0.10, 0.05, xcc, (sillY + headY) / 2, zc, { jitter: 0.02 });
  for (const e of [-1, 1])
    islab('opaque', P.reveal, 0.10, h, WALL_THICK * 0.9, xcc + e * (w / 2 - 0.05), (sillY + headY) / 2, zc, { ao: 0.82 });
  islab('opaque', P.reveal, w, 0.10, WALL_THICK * 0.9, xcc, headY - 0.05, zc, { ao: 0.78 });
  islab('opaque', P.cornice, w + 0.24, 0.08, 0.26, xcc, sillY - 0.03, innerFace - 0.11);
  const fz = innerFace - 0.02;
  islab('metal', P.frame, 0.07, h, 0.08, xcc - w / 2 + 0.05, (sillY + headY) / 2, fz);
  islab('metal', P.frame, 0.07, h, 0.08, xcc + w / 2 - 0.05, (sillY + headY) / 2, fz);
  islab('metal', P.frame, w, 0.07, 0.08, xcc, headY - 0.04, fz);
  islab('metal', P.frame, w, 0.07, 0.08, xcc, sillY + 0.04, fz);
  islab('metal', P.frame, 0.06, h, 0.07, xcc, (sillY + headY) / 2, fz);
  islab('metal', P.frame, w, 0.06, 0.07, xcc, sillY + h * 0.6, fz);
}

/** A glazed entrance door with a pull handle, set in the frontage. */
function buildShopDoor(def, P, xa, xb, F_Y, doorTop, zc, innerFace) {
  const w = xb - xa, xcc = (xa + xb) / 2;
  const JAMB = 0.11;
  const h = doorTop - F_Y;
  // Jambs and head reveal.
  for (const e of [-1, 1])
    islab('opaque', P.reveal, JAMB, h, WALL_THICK * 0.9, xcc + e * (w / 2 - JAMB / 2), F_Y + h / 2, zc, { ao: 0.84 });
  islab('opaque', P.reveal, w, 0.10, WALL_THICK * 0.9, xcc, doorTop - 0.05, zc, { ao: 0.80 });

  // The leaf: glazed, so it shows the street like the windows either side.
  const gx0 = xa + JAMB + 0.05, gx1 = xb - JAMB - 0.05;
  const gy0 = F_Y + 0.16, gy1 = doorTop - 0.14;
  islab('win', 0xeef4f8, gx1 - gx0, gy1 - gy0, 0.04, (gx0 + gx1) / 2, (gy0 + gy1) / 2, zc, { jitter: 0.01 });
  def._panes.push({ x0: gx0, x1: gx1, cx: (gx0 + gx1) / 2, y0: gy0, y1: gy1,
                    v0: 0.05, v1: 0.86 });

  // Frame, mid rail, kick plate, and a vertical pull on the opening leaf.
  const fz = innerFace - 0.02;
  const mid = xcc;
  for (const ex of [gx0 + 0.035, mid - 0.035, mid + 0.035, gx1 - 0.035])
    islab('metal', P.frame, 0.07, gy1 - gy0, 0.07, ex, (gy0 + gy1) / 2, fz);
  islab('metal', P.frame, gx1 - gx0, 0.08, 0.08, xcc, gy1 - 0.04, fz);
  islab('metal', P.frame, gx1 - gx0, 0.08, 0.08, xcc, gy0 + 0.04, fz);
  islab('metal', P.frame, gx1 - gx0, 0.07, 0.07, xcc, F_Y + 1.02, fz);
  islab('opaque', P.base, gx1 - gx0, 0.26, 0.05, xcc, F_Y + 0.29, fz);
  for (const s of [-1, 1]) {
    const hx = mid + s * 0.22;
    islab('metal', 0xb9b2a4, 0.045, 0.78, 0.045, hx, F_Y + 1.28, fz - 0.07);
    for (const hy of [F_Y + 0.92, F_Y + 1.64])
      islab('metal', 0xb9b2a4, 0.045, 0.045, 0.1, hx, hy, fz - 0.04);
  }
}

function buildFrontage(def, P, CEIL, F_Y, x0, x1, wallZ) {
  const cx = def.bounds.cx;
  def._panes = [];
  const sillY = F_Y + 0.55, headY = CEIL - 0.75;
  const doorHalf = 1.05, doorTop = F_Y + 2.55;
  const dL = cx - doorHalf, dR = cx + doorHalf;
  const zc = wallZ - WALL_THICK / 2;
  const innerFace = wallZ - WALL_THICK;
  const seg = (xa, xb, y0, y1) => {
    if (xb - xa < 0.01 || y1 - y0 < 0.01) return;
    islab('opaque', P.wall, xb - xa, y1 - y0, WALL_THICK, (xa + xb) / 2, (y0 + y1) / 2, zc, { jitter: 0.012 });
  };
  const winHalfW = Math.min(1.45, Math.max(0.8, (dL - x0) * 0.42));
  const w1 = (x0 + dL) / 2, w2 = (dR + x1) / 2;
  const stops = [
    [w1 - winHalfW, 'solid'], [w1 + winHalfW, 'win'],
    [dL, 'solid'], [dR, 'door'],
    [w2 - winHalfW, 'solid'], [w2 + winHalfW, 'win'],
    [x1, 'solid'],
  ];
  let cursor = x0;
  for (const [edge, kind] of stops) {
    if (kind === 'solid') seg(cursor, edge, F_Y, CEIL);
    else if (kind === 'win') {
      seg(cursor, edge, F_Y, sillY);
      seg(cursor, edge, headY, CEIL);
      buildShopWindow(P, cursor, edge, sillY, headY, zc, innerFace);
      def._panes.push({ x0: cursor, x1: edge, cx: (cursor + edge) / 2, y0: sillY, y1: headY,
                        v0: 0.17, v1: 0.93 });
    } else {
      // The entrance. This used to be left hollow for the facade to fill, but
      // the facade sits a metre further out, so from inside the opening framed
      // the back of the shopfront rather than a door. The room now carries its
      // own glazed door, which is also what lets you see the street from the
      // one place you most want to: standing at it, about to leave.
      seg(cursor, edge, doorTop, CEIL);
      buildShopDoor(def, P, cursor, edge, F_Y, doorTop, zc, innerFace);
    }
    cursor = edge;
  }
  // Base + cornice across the whole inner frontage face.
  islab('opaque', P.base, x1 - x0, 0.30, 0.09, (x0 + x1) / 2, F_Y + 0.17, innerFace - 0.065);
  islab('opaque', P.cornice, x1 - x0, 0.18, 0.12, (x0 + x1) / 2, CEIL - 0.16, innerFace - 0.08);
}

function buildShopShell(def, P, CEIL, floorCol) {
  const B = def.room, F_Y = SHOP_FLOOR_Y, cx = B.cx, cz = B.cz;
  const innerX0 = B.minX + WALL_THICK, innerX1 = B.maxX - WALL_THICK;
  const innerZ0 = B.minZ + WALL_THICK, innerZ1 = B.maxZ - WALL_THICK;
  const iw = innerX1 - innerX0, id_ = innerZ1 - innerZ0;

  islab('opaque', floorCol, iw, 0.10, id_, cx, F_Y, cz, { jitter: 0.01 });
  for (let x = innerX0 + 0.5; x < innerX1 - 0.2; x += 0.55)
    islab('opaque', P.floorLine, 0.03, 0.012, id_ - 0.8, x, F_Y + 0.056, cz, { jitter: 0.05 });

  islab('opaque', P.ceil, iw, 0.12, id_, cx, CEIL, cz, { jitter: 0.01 });
  for (const bz of [cz - id_ / 4, cz + id_ / 4]) {
    islab('opaque', P.beam, iw, 0.26, 0.32, cx, CEIL - 0.19, bz, { jitter: 0.015 });
    islab('opaque', P.ceil, iw, 0.05, 0.44, cx, CEIL - 0.05, bz);
  }

  dressShopWall('z', innerX0, +1, innerZ0, innerZ1, F_Y, CEIL, P);
  dressShopWall('z', innerX1, -1, innerZ0, innerZ1, F_Y, CEIL, P);
  dressShopWall('x', innerZ0, +1, innerX0, innerX1, F_Y, CEIL, P);
  buildFrontage(def, P, CEIL, F_Y, innerX0, innerX1, innerZ1);

  return { innerX0, innerX1, innerZ0, innerZ1, cx, cz, F_Y, CEIL };
}

// ---- Shared fittings -------------------------------------------------------
function potPlant(x, z, P, solid, oy = 0) {
  const F = SHOP_FLOOR_Y + oy;
  islab('opaque', P.potDk, 0.46, 0.10, 0.46, x, F + 0.10, z);
  islab('opaque', P.pot, 0.52, 0.42, 0.52, x, F + 0.31, z, { jitter: 0.02 });
  islab('opaque', P.soil, 0.44, 0.05, 0.44, x, F + 0.52, z);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.IcosahedronGeometry(0.22 + Math.random() * 0.12, 1);
    g.scale(1, 1.4, 1);
    g.translate(x + (Math.random() - 0.5) * 0.3, F + 0.82 + Math.random() * 0.34, z + (Math.random() - 0.5) * 0.3);
    ipart(g, 'opaque', i % 2 ? P.leaf : P.leafDk, { jitter: 0.07 });
  }
  if (solid) solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 'shop-plant');
}

function cafeChair(x, z, faceZ, P, oy = 0) {
  const F = SHOP_FLOOR_Y + oy, sY = F + 0.45, w = 0.44, d = 0.44;
  for (const ex of [-1, 1]) for (const ez of [-1, 1])
    islab('metal', P.metal, 0.045, sY - F, 0.045, x + ex * (w / 2 - 0.05), F + (sY - F) / 2, z + ez * (d / 2 - 0.05));
  islab('opaque', P.seat, w, 0.055, d, x, sY, z, { jitter: 0.02 });
  const bz = z + faceZ * (d / 2 - 0.03);
  islab('opaque', P.seat, w, 0.46, 0.05, x, sY + 0.26, bz, { jitter: 0.02 });
  for (const ex of [-1, 1]) islab('metal', P.metal, 0.045, 0.46, 0.045, x + ex * (w / 2 - 0.05), sY + 0.23, bz);
}

function cafeTable(x, z, P, solid, oy = 0) {
  const F = SHOP_FLOOR_Y + oy, tY = F + 0.73;
  islab('metal', P.metal, 0.46, 0.04, 0.46, x, F + 0.03, z);
  islab('metal', P.metal, 0.08, tY - F, 0.08, x, F + (tY - F) / 2, z);
  const top = new THREE.CylinderGeometry(0.46, 0.46, 0.06, 20);
  top.translate(x, tY, z);
  ipart(top, 'opaque', P.tableTop, { jitter: 0.015 });
  if (solid) solid(x - 0.46, x + 0.46, z - 0.46, z + 0.46, 'cafe-table');
}

function tallShelf(x0, x1, z, faceZ, P, solid, CEIL) {
  // A bookcase against a wall. faceZ: which way the open face points (+1/-1).
  const F = SHOP_FLOOR_Y, top = Math.min(CEIL - 0.5, F + 2.5);
  const depth = 0.34, zc = z + faceZ * depth / 2;
  const len = x1 - x0;
  islab('opaque', P.shelfBack, len, top - F, 0.08, (x0 + x1) / 2, (F + top) / 2, z, { jitter: 0.01 });
  for (const ex of [x0, x1]) islab('opaque', P.shelf, 0.08, top - F, depth, ex, (F + top) / 2, zc);
  islab('opaque', P.shelf, len, 0.08, depth, (x0 + x1) / 2, top, zc);
  islab('opaque', P.shelf, len, 0.10, depth, (x0 + x1) / 2, F + 0.08, zc);
  const shelves = 4;
  for (let s = 1; s <= shelves; s++) {
    const sy = F + 0.15 + s * (top - F - 0.3) / (shelves + 1);
    islab('opaque', P.shelfLt || P.shelf, len - 0.14, 0.04, depth - 0.04, (x0 + x1) / 2, sy, zc);
    // books on the shelf below
    let bx = x0 + 0.14;
    while (bx < x1 - 0.16) {
      const bw = 0.06 + Math.random() * 0.06;
      const bh = 0.2 + Math.random() * 0.14;
      islab('opaque', SPINES[Math.floor(Math.random() * SPINES.length)],
            bw, bh, depth - 0.1, bx + bw / 2, sy + 0.04 + bh / 2, z + faceZ * (depth / 2 - 0.02), { jitter: 0.05 });
      bx += bw + 0.015;
    }
  }
  if (solid) solid(Math.min(x0, x1) - 0.05, Math.max(x0, x1) + 0.05,
                   z - depth / 2 - 0.05, z + depth / 2 + 0.05, 'shelf');
}

function counterUnit(cx, z, len, faceZ, P, solid, oy = 0) {
  const F = SHOP_FLOOR_Y + oy, H = F + 1.06, x0 = cx - len / 2, x1 = cx + len / 2;
  islab('opaque', P.counterToe, len - 0.1, 0.12, 0.66, cx, F + 0.11, z);
  islab('opaque', P.counter, len, H - F - 0.22, 0.74, cx, F + 0.17 + (H - F - 0.22) / 2, z, { jitter: 0.015 });
  // recessed public-face panels
  for (const e of [-1, 1])
    islab('opaque', P.shelfBack, len / 2 - 0.3, H - F - 0.5, 0.04, cx + e * len / 4, F + 0.17 + (H - F - 0.22) / 2, z + faceZ * 0.37, { ao: 0.9 });
  islab('opaque', P.counterTop, len + 0.12, 0.07, 0.86, cx, H, z);
  islab('opaque', P.counterTop, len + 0.16, 0.03, 0.9, cx, H - 0.045, z, { jitter: 0.01 });
  if (solid) solid(x0 - 0.1, x1 + 0.1, z - 0.45, z + 0.45, 'shop-counter');
  return { x0, x1, H };
}

// ---- Posed geometry + people ----------------------------------------------
/** Build a part in local space, turn it to `yaw`, then set it down at x,z. */
function iposed(geo, bucket, color, x, y, z, yaw, opt = {}) {
  if (yaw) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return ipart(geo, bucket, color, opt);
}

const STAFF_SKIN = [0xf1c9a5, 0xd29a6e, 0xb77f52, 0x9a633c, 0x7a4a2c];
const STAFF_HAIR = [0x1d150f, 0x2e2018, 0x4a3324, 0x6b4a2e, 0x3a2a1e];

/**
 * A person standing at close range.
 *
 * The street crowd is instanced and tuned to read at thirty metres; a greeter
 * is met at two, so this one is built into the room's own buckets with round
 * limbs, a real neck and shoulders that slope. Deliberately faceless — at this
 * distance a painted-on face is what tips a figure into the uncanny, while a
 * posture that is simply *attending to you* does not.
 */
function standingFigure(x, z, yaw, pal, opt = {}) {
  const F = (opt.floorY ?? SHOP_FLOOR_Y) + 0.05;
  const skin = pal.skin, hair = pal.hair, top = pal.top, bot = pal.bot;
  const cyl = (rt, rb, h, lx, y, lz, col, bucket = 'opaque', o = {}) =>
    iposed(new THREE.CylinderGeometry(rt, rb, h, 10).translate(lx, 0, lz), bucket, col, x, F + y, z, yaw, o);
  const sph = (r, sx, sy, sz, lx, y, lz, col, o = {}) => {
    const g = new THREE.SphereGeometry(r, 12, 9); g.scale(sx, sy, sz); g.translate(lx, 0, lz);
    return iposed(g, 'opaque', col, x, F + y, z, yaw, o);
  };
  // Legs and shoes.
  for (const s of [-1, 1]) {
    cyl(0.072, 0.062, 0.80, s * 0.105, 0.40, 0, bot);
    iposed(new THREE.BoxGeometry(0.11, 0.08, 0.25).translate(s * 0.105, 0, 0.03),
           'opaque', pal.shoe ?? 0x3a2e22, x, F + 0.04, z, yaw);
  }
  // Hips, torso, shoulders.
  cyl(0.175, 0.20, 0.30, 0, 0.93, 0, bot);
  cyl(0.185, 0.175, 0.56, 0, 1.36, 0, top);
  sph(0.195, 1.12, 0.5, 0.82, 0, 1.60, 0, top);
  // Arms, hanging with a slight natural flare, forearms turned a little in.
  for (const s of [-1, 1]) {
    const up = new THREE.CylinderGeometry(0.055, 0.048, 0.30, 8);
    up.rotateZ(s * 0.13); up.translate(s * 0.215, 1.44, 0);
    iposed(up, 'opaque', top, x, F, z, yaw);
    const lo = new THREE.CylinderGeometry(0.048, 0.042, 0.32, 8);
    lo.rotateZ(s * 0.05); lo.rotateX(-0.22); lo.translate(s * 0.245, 1.13, 0.04);
    iposed(lo, 'opaque', opt.sleeves === false ? skin : top, x, F, z, yaw);
    sph(0.052, 1, 1.15, 1, s * 0.255, 0.96, 0.08, skin);
  }
  // Neck and head.
  cyl(0.053, 0.058, 0.09, 0, 1.70, 0, skin);
  sph(0.118, 1, 1.08, 1.02, 0, 1.815, 0, skin);
  // Hair sits back off the brow. A cap centred on the crown covers the face
  // as completely as the back of the head, and a figure you cannot tell the
  // front of reads as someone standing with their back to you — not what you
  // want from the person who is there to welcome visitors.
  const cap = new THREE.SphereGeometry(0.126, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  cap.scale(1.0, 0.98, 1.1); cap.translate(0, -0.004, -0.028);
  iposed(cap, 'opaque', hair, x, F + 1.832, z, yaw);
  const nape = new THREE.SphereGeometry(0.113, 10, 7, 0, Math.PI * 2, Math.PI * 0.30, Math.PI * 0.34);
  nape.scale(1.0, 1.0, 0.92); nape.translate(0, 0, -0.055);
  iposed(nape, 'opaque', hair, x, F + 1.815, z, yaw);
  // Apron or lanyard, so staff read as staff at a glance.
  if (opt.apron) {
    iposed(new THREE.BoxGeometry(0.33, 0.62, 0.07).translate(0, 0, 0.145),
           'opaque', opt.apron, x, F + 1.09, z, yaw, { jitter: 0.02 });
    iposed(new THREE.BoxGeometry(0.30, 0.26, 0.06).translate(0, 0, 0.15),
           'opaque', opt.apron, x, F + 1.50, z, yaw, { jitter: 0.02 });
  }
  if (opt.solid) opt.solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3, opt.tag || 'person');
}

function staffPalette(i, top, apron) {
  return {
    skin: STAFF_SKIN[i % STAFF_SKIN.length],
    hair: STAFF_HAIR[(i * 3 + 1) % STAFF_HAIR.length],
    top, bot: [0x44506a, 0x3a4256, 0x5a4636, 0x44444a][i % 4],
    shoe: 0x3a2e22, apron,
  };
}

// ---- Softer café furniture --------------------------------------------------
/** A bentwood bistro chair: tapered legs, a rounded pad, a slatted back. */
function bistroChair(x, z, yaw, P, oy = 0) {
  const F = SHOP_FLOOR_Y + oy, sY = F + 0.44, w = 0.42, d = 0.42;
  const leg = (lx, lz) => iposed(new THREE.CylinderGeometry(0.019, 0.026, sY - F, 7).translate(lx, 0, lz),
                                 'metal', P.metal, x, F + (sY - F) / 2, z, yaw);
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) leg(ex * (w / 2 - 0.045), ez * (d / 2 - 0.045));
  // Seat: two plates, the upper inset, which reads as a rounded pad.
  iposed(new THREE.BoxGeometry(w - 0.04, 0.035, d - 0.04), 'opaque', P.seat, x, sY, z, yaw, { jitter: 0.02 });
  iposed(new THREE.BoxGeometry(w, 0.03, d), 'opaque', P.seat, x, sY - 0.032, z, yaw, { jitter: 0.03 });
  // Back: two uprights, raked, with three slats.
  const bz = d / 2 - 0.05;
  for (const ex of [-1, 1]) {
    const u = new THREE.CylinderGeometry(0.019, 0.022, 0.50, 7);
    u.rotateX(0.10); u.translate(ex * (w / 2 - 0.055), 0.25, bz);
    iposed(u, 'metal', P.metal, x, sY, z, yaw);
  }
  for (let k = 0; k < 3; k++) {
    const sy = sY + 0.20 + k * 0.125;
    iposed(new THREE.BoxGeometry(w - 0.10, 0.055, 0.028).translate(0, 0, bz + (sy - sY) * 0.10),
           'opaque', P.seat, x, sy, z, yaw, { jitter: 0.02 });
  }
}

/** A counter stool for the window bar. */
function barStool(x, z, yaw, P) {
  const F = SHOP_FLOOR_Y, sY = F + 0.70;
  for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.017, 0.024, sY - F, 7);
    g.translate(ex * 0.15, 0, ez * 0.15);
    iposed(g, 'metal', P.metal, x, F + (sY - F) / 2, z, yaw);
  }
  iposed(new THREE.BoxGeometry(0.33, 0.028, 0.33), 'metal', P.metal, x, F + 0.22, z, yaw);
  const pad = new THREE.CylinderGeometry(0.19, 0.185, 0.07, 16);
  iposed(pad, 'opaque', P.seat, x, sY, z, yaw, { jitter: 0.03 });
  const rim = new THREE.CylinderGeometry(0.195, 0.19, 0.02, 16);
  iposed(rim, 'metal', P.metal, x, sY - 0.045, z, yaw);
}

/** A padded bench along a wall. faceZ is the side people sit on. */
function banquette(x0, x1, z, faceZ, P, solid) {
  const F = SHOP_FLOOR_Y, len = x1 - x0, cxm = (x0 + x1) / 2, d = 0.58;
  const zc = z + faceZ * d / 2;
  islab('opaque', P.counterToe, len, 0.34, d - 0.06, cxm, F + 0.17, zc);
  islab('opaque', P.seat, len, 0.10, d, cxm, F + 0.40, zc, { jitter: 0.02 });
  // Buttoned back, in panels, so a four-metre bench is not one long slab.
  const panels = Math.max(2, Math.round(len / 0.95));
  for (let i = 0; i < panels; i++) {
    const pw = len / panels - 0.04;
    const px = x0 + len * (i + 0.5) / panels;
    islab('opaque', P.seat, pw, 0.56, 0.11, px, F + 0.74, z + faceZ * 0.055, { jitter: 0.035 });
  }
  islab('opaque', P.counter, len, 0.06, 0.16, cxm, F + 1.05, z + faceZ * 0.08);
  if (solid) solid(x0, x1, Math.min(z, zc) - 0.05, Math.max(z, zc) + 0.05, 'banquette');
}

/** Counter-height shelf against the glazing, with stools under it. */
function windowBar(x0, x1, z, P, solid, nStools = 3) {
  const F = SHOP_FLOOR_Y, H = F + 1.04, len = x1 - x0, cxm = (x0 + x1) / 2;
  islab('opaque', P.counterTop, len, 0.06, 0.42, cxm, H, z, { jitter: 0.01 });
  islab('opaque', P.counter, len, 0.04, 0.46, cxm, H - 0.045, z, { jitter: 0.02 });
  for (const ex of [x0 + 0.25, x1 - 0.25]) {
    islab('metal', P.metal, 0.06, H - F - 0.06, 0.06, ex, F + (H - F) / 2, z + 0.1);
    islab('metal', P.metal, 0.22, 0.03, 0.30, ex, F + 0.02, z + 0.1);
  }
  for (let i = 0; i < nStools; i++)
    barStool(x0 + len * (i + 0.5) / nStools, z - 0.52, Math.PI, P);
  if (solid) solid(x0, x1, z - 0.26, z + 0.26, 'window-bar');
}

/** Things left on a table — this is what tells you people were just here. */
function tableTop(x, z, P, kind, seed = 0) {
  const F = SHOP_FLOOR_Y, y = F + 0.76;
  const r = (n) => ((Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  if (kind === 'cups') {
    for (let i = 0; i < 2; i++) {
      const ox = (i ? 0.16 : -0.17) + (r(i) - 0.5) * 0.08, oz = (r(i + 7) - 0.5) * 0.22;
      const sau = new THREE.CylinderGeometry(0.075, 0.07, 0.012, 14);
      iposed(sau, 'opaque', 0xeee8dc, x + ox, y + 0.01, z + oz, 0);
      const cup = new THREE.CylinderGeometry(0.042, 0.034, 0.072, 14);
      iposed(cup, 'opaque', 0xf2ece0, x + ox, y + 0.05, z + oz, 0);
      iposed(new THREE.TorusGeometry(0.022, 0.007, 6, 10).rotateY(Math.PI / 2),
             'opaque', 0xf2ece0, x + ox + 0.05, y + 0.05, z + oz, 0);
    }
  } else if (kind === 'book') {
    islab('opaque', SPINES[(seed * 3) % SPINES.length], 0.22, 0.035, 0.30, x - 0.05, y + 0.02, z, { jitter: 0.03 });
    islab('opaque', 0xf0e9d8, 0.20, 0.022, 0.28, x - 0.05, y + 0.05, z);
    const mug = new THREE.CylinderGeometry(0.044, 0.038, 0.095, 14);
    iposed(mug, 'opaque', P.jar1 ?? 0xcaa06a, x + 0.22, y + 0.06, z + 0.09, 0);
  } else if (kind === 'laptop') {
    islab('metal', 0x8e9298, 0.32, 0.016, 0.23, x, y + 0.01, z + 0.04);
    const lid = new THREE.BoxGeometry(0.32, 0.21, 0.014);
    lid.rotateX(-0.30); lid.translate(x, y + 0.11, z - 0.09);
    ipart(lid, 'metal', 0x8e9298);
    // Not an emitter: a screen lit to glow-bucket strength in a daylit room
    // reads as a lightbox on the table rather than as a laptop.
    const scr = new THREE.BoxGeometry(0.29, 0.185, 0.004);
    scr.rotateX(-0.30); scr.translate(x, y + 0.112, z - 0.082);
    ipart(scr, 'opaque', 0x8fa3ad, { jitter: 0.03 });
  } else if (kind === 'vase') {
    const v = new THREE.CylinderGeometry(0.035, 0.05, 0.14, 12);
    iposed(v, 'opaque', P.glass ?? 0xa9c6cf, x, y + 0.08, z, 0);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.IcosahedronGeometry(0.035 + r(i) * 0.02, 0);
      g.translate(x + (r(i) - 0.5) * 0.09, y + 0.20 + r(i + 3) * 0.05, z + (r(i + 5) - 0.5) * 0.08);
      ipart(g, 'opaque', i === 1 ? 0xd98f7a : (P.leaf ?? 0x5f9048), { jitter: 0.06 });
    }
  }
}

/** The long shared table a café puts in the middle of its floor. */
function communalTable(x, z, len, P, solid) {
  const F = SHOP_FLOOR_Y, tY = F + 0.74, d = 0.98;
  islab('opaque', P.tableTop, len, 0.07, d, x, tY, z, { jitter: 0.015 });
  islab('opaque', P.counter, len - 0.3, 0.09, d - 0.26, x, tY - 0.08, z, { jitter: 0.02 });
  for (const ex of [-1, 1]) {
    const lx = x + ex * (len / 2 - 0.34);
    islab('opaque', P.counter, 0.10, tY - F - 0.1, 0.62, lx, F + (tY - F) / 2, z);
    islab('opaque', P.counter, 0.16, 0.07, 0.76, lx, F + 0.04, z);
  }
  islab('opaque', P.counter, len - 0.9, 0.08, 0.1, x, F + 0.30, z);
  const n = Math.max(2, Math.round(len / 0.78));
  for (let i = 0; i < n; i++) {
    const cxx = x - len / 2 + len * (i + 0.5) / n;
    bistroChair(cxx, z - 0.86, 0, P);
    bistroChair(cxx, z + 0.86, Math.PI, P);
  }
  for (let i = 0; i < 3; i++) tableTop(x - len / 3 + i * len / 3, z, P, ['cups', 'laptop', 'vase'][i], 9 + i);
  if (solid) solid(x - len / 2 - 0.1, x + len / 2 + 0.1, z - 1.05, z + 1.05, 'communal-table');
}

/** A table with chairs around it, and something on it. */
function cafeSetting(x, z, seats, P, solid, kind, seed) {
  cafeTable(x, z, P, null);
  const ring = seats === 4 ? [[0, -0.76, 0], [0, 0.76, Math.PI], [-0.78, 0, Math.PI / 2], [0.78, 0, -Math.PI / 2]]
                           : [[0, -0.76, 0], [0, 0.76, Math.PI]];
  for (const [dx, dz, yaw] of ring) bistroChair(x + dx, z + dz, yaw, P);
  if (kind) tableTop(x, z, P, kind, seed);
  // One body around the whole setting. Registering each chair separately is
  // what makes furniture feel like a snagging hazard rather than a place to
  // walk around, and the aisles here are wide enough to afford it.
  const hx = seats === 4 ? 0.86 : 0.62;
  if (solid) solid(x - hx, x + hx, z - 0.86, z + 0.86, 'cafe-setting');
}

// ---- Café fitout -----------------------------------------------------------
function buildCafe(def) {
  def._solids = [];
  const solid = (a, b, c, d, t) => def._solids.push({ mnx: a, mxx: b, mnz: c, mxz: d, tag: t });
  const P = CAFE_P, CEIL = 4.25;
  const S = buildShopShell(def, P, CEIL, P.floor);
  const F = SHOP_FLOOR_Y, cx = S.cx, cz = S.cz;
  const frontFace = def.room.maxZ - WALL_THICK * 2;

  // ---- Service, along the back wall, pushed west so the whole east half of
  // the room is seating and the queue never crosses it.
  const coX = cx - 2.5, coZ = S.innerZ0 + 1.5;
  const co = counterUnit(coX, coZ, 4.2, +1, P, solid);
  islab('metal', 0x9a9690, 0.70, 0.42, 0.44, co.x0 + 0.95, co.H + 0.21, coZ, { jitter: 0.02 });
  islab('metal', 0x6e6a66, 0.12, 0.26, 0.12, co.x0 + 0.95, co.H + 0.55, coZ);
  islab('glow', P.lamp, 0.12, 0.08, 0.10, co.x0 + 0.95, co.H + 0.12, coZ + 0.20);
  // Grinder, till, a stack of cups.
  islab('metal', 0x8e8a84, 0.22, 0.46, 0.22, co.x0 + 1.55, co.H + 0.23, coZ - 0.04);
  islab('opaque', 0x2e2b27, 0.30, 0.26, 0.30, co.x1 - 0.45, co.H + 0.13, coZ, { jitter: 0.02 });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.CylinderGeometry(0.045, 0.036, 0.085, 12);
    iposed(g, 'opaque', 0xf2ece0, co.x0 + 2.25 + (i % 2) * 0.12, co.H + 0.045 + ((i / 2) | 0) * 0.082, coZ - 0.18, 0);
  }
  // Pastry case.
  const pcX = co.x1 - 1.25;
  islab('opaque', P.counter, 1.12, 0.07, 0.56, pcX, co.H + 0.04, coZ);
  for (let i = 0; i < 4; i++)
    islab('opaque', [0xd9a96a, 0xc98a52, 0xe7c489, 0xb97a46][i], 0.17, 0.08, 0.17,
          pcX - 0.40 + i * 0.26, co.H + 0.11, coZ, { jitter: 0.05 });
  // A vitrine, not a block of colour: posts, a thin top, and glazing you can
  // see the pastries through.
  for (const ex of [-1, 1]) for (const ez of [-1, 1])
    islab('metal', P.frame, 0.035, 0.34, 0.035, pcX + ex * 0.54, co.H + 0.25, coZ + ez * 0.26);
  islab('glass', P.caseGlass, 1.08, 0.30, 0.02, pcX, co.H + 0.25, coZ + 0.27, { jitter: 0.02 });
  islab('glass', P.caseGlass, 1.08, 0.30, 0.02, pcX, co.H + 0.25, coZ - 0.27, { jitter: 0.02 });
  islab('metal', P.frame, 1.14, 0.035, 0.58, pcX, co.H + 0.42, coZ);

  // Back shelving with cups and jars.
  islab('opaque', P.shelfBack, co.x1 - co.x0, 1.5, 0.12, coX, F + 2.05, S.innerZ0 + 0.14, { jitter: 0.01 });
  for (let s = 0; s < 2; s++) {
    const sy = F + 1.62 + s * 0.54;
    islab('opaque', P.counter, co.x1 - co.x0 - 0.2, 0.05, 0.26, coX, sy, S.innerZ0 + 0.26);
    for (let i = 0; i < 9; i++) {
      const jx = co.x0 + 0.3 + i * (co.x1 - co.x0 - 0.6) / 8;
      const jc = [P.jar1, P.jar2, P.jar3, P.jar4][i % 4];
      islab('opaque', jc, 0.12, 0.17, 0.12, jx, sy + 0.11, S.innerZ0 + 0.28, { jitter: 0.06 });
    }
  }
  // Menu board.
  islab('opaque', 0x2c2a26, 2.6, 0.92, 0.06, coX, F + 3.15, S.innerZ0 + 0.10);
  for (let i = 0; i < 3; i++)
    islab('glow', P.lamp, 1.9 - i * 0.2, 0.035, 0.02, coX, F + 3.4 - i * 0.26, S.innerZ0 + 0.14);

  // Milk and sugar, at the end of the counter where you collect a cup.
  const stX = cx + 0.15;
  islab('opaque', P.counter, 0.72, 0.92, 0.5, stX, F + 0.46, S.innerZ0 + 0.52, { jitter: 0.02 });
  islab('opaque', P.counterTop, 0.78, 0.06, 0.56, stX, F + 0.95, S.innerZ0 + 0.52);
  for (let i = 0; i < 3; i++)
    islab('opaque', [0xe8e2d4, 0xcaa06a, 0x8a5a3a][i], 0.10, 0.12, 0.10,
          stX - 0.22 + i * 0.22, F + 1.04, S.innerZ0 + 0.50, { jitter: 0.05 });
  solid(stX - 0.4, stX + 0.4, S.innerZ0 + 0.25, S.innerZ0 + 0.8, 'milk-station');

  // ---- Banquette down the east half of the back wall, with its own tables.
  const bqX0 = cx + 0.85, bqX1 = S.innerX1 - 0.25;
  banquette(bqX0, bqX1, S.innerZ0 + WALL_THICK / 2, +1, P, solid);
  const bqN = 3;
  for (let i = 0; i < bqN; i++) {
    const tx = bqX0 + (bqX1 - bqX0) * (i + 0.5) / bqN;
    const tz = S.innerZ0 + 1.15;
    cafeTable(tx, tz, P, null);
    bistroChair(tx, tz + 0.80, Math.PI, P);
    tableTop(tx, tz, P, ['cups', 'book', 'vase'][i], i + 1);
    solid(tx - 0.62, tx + 0.62, tz - 0.5, tz + 0.95, 'banquette-table');
  }

  // ---- The floor of the room. The centre is left as circulation on purpose:
  // the walk from the door to the counter should never thread between chairs.
  cafeSetting(S.innerX0 + 1.35, cz - 1.15, 4, P, solid, 'laptop', 2);
  cafeSetting(S.innerX1 - 1.35, cz - 1.15, 4, P, solid, 'cups', 3);
  cafeSetting(S.innerX0 + 1.35, cz + 1.65, 2, P, solid, 'book', 4);
  cafeSetting(S.innerX1 - 1.35, cz + 1.65, 2, P, solid, 'vase', 5);
  // The middle of the room is the communal table — the piece that makes a
  // café look occupied rather than laid out, and the one most rooms this size
  // actually have. Aisles stay clear on both sides of it.
  communalTable(cx, cz + 0.25, 2.9, P, solid);

  // ---- Window bars. Now that the glazing shows the street, these are the
  // best seats in the room — which is exactly why cafés put them there.
  const dL = cx - 1.05, dR = cx + 1.05;
  const winHalf = Math.min(1.45, Math.max(0.8, (dL - S.innerX0) * 0.42));
  const barZ = frontFace - 0.26;
  for (const wc of [(S.innerX0 + dL) / 2, (dR + S.innerX1) / 2])
    windowBar(wc - winHalf + 0.1, wc + winHalf - 0.1, barZ, P, solid, 3);

  // ---- Greenery, art and the rest of the dressing.
  potPlant(S.innerX1 - 0.75, cz + 3.5, P, solid);
  potPlant(S.innerX0 + 0.75, cz + 3.5, P, solid);
  potPlant(S.innerX1 - 0.8, cz - 2.9, P, solid);
  // Framed prints on the two blank side walls.
  for (const [wx, inward] of [[S.innerX0 + 0.04, +1], [S.innerX1 - 0.04, -1]]) {
    for (let i = 0; i < 2; i++) {
      const fz = cz - 1.2 + i * 2.0;
      islab('opaque', 0x4a3a2c, 0.05, 0.74, 0.58, wx + inward * 0.03, F + 1.95, fz);
      islab('opaque', [0xcfc0a4, 0xb9c6c2][i], 0.02, 0.62, 0.46, wx + inward * 0.06, F + 1.95, fz, { jitter: 0.04 });
    }
  }
  // Accent stripe behind the service area.
  islab('opaque', P.accent, co.x1 - co.x0 + 0.6, 0.14, 0.03, coX, F + 1.22, S.innerZ0 + WALL_THICK / 2 + 0.03);

  // ---- People. A barista working the machine, and a host who turns toward
  // the door — the first thing a visitor should meet is someone expecting them.
  standingFigure(coX + 0.55, S.innerZ0 + 0.72, 0,
                 staffPalette(0, 0xdfe0d8, 0x4f5f52), { apron: 0x4f5f52 });
  const hostX = cx + 1.75, hostZ = frontFace - 2.25;
  standingFigure(hostX, hostZ, Math.atan2(cx - hostX, frontFace - hostZ),
                 staffPalette(3, 0x8a6a66, 0x5a4636), { apron: 0x5a4636, solid, tag: 'cafe-host' });

  for (const [lx, lz] of [[cx - 2.6, cz - 1.0], [cx + 2.6, cz - 1.0], [cx, cz + 2.6]])
    buildShopPendant(lx, lz, CEIL, P);
}

// ============================================================
// SHELVING
//
// The old stacks ran ACROSS the room, wall to wall, which left no way in: you
// could see the books and never stand among them. Real stacks run away from
// you, so that walking the length of one is how you browse it. These do, and
// the aisles between them are sized for a person (1.3 m clear), with a cross
// aisle at the back so you can come up the next one instead of reversing out.
// ============================================================

const SHELF_D = 0.30;          // carcass depth
const SHELF_TOP = 2.42;        // above the floor
const BOOK_D = 0.21;

/**
 * One run of shelving.
 *   axis 'x' runs along X at z = fixed;  axis 'z' runs along Z at x = fixed.
 *   face +1 opens toward +Z (axis x) or +X (axis z); -1 the other way.
 * Books at reading height carry real titles from the atlas; the top and
 * bottom shelves are plain blocks, which is both cheaper and true — you
 * cannot read the top shelf of a library either.
 */
function bookcase(o) {
  const { axis, a0, a1, fixed, face, P, solid, section, def } = o;
  const F = SHOP_FLOOR_Y, top = F + SHELF_TOP, len = a1 - a0, uc = (a0 + a1) / 2;
  const alongX = axis === 'x';
  // (u, v) -> world, where v is depth measured out from the back panel.
  const put = (bucket, col, u, y, v, ulen, h, vlen, opt) => alongX
    ? islab(bucket, col, ulen, h, vlen, u, y, fixed + face * v, opt)
    : islab(bucket, col, vlen, h, ulen, fixed + face * v, y, u, opt);

  put('opaque', P.shelfBack, uc, (F + top) / 2, 0.03, len, top - F, 0.06, { jitter: 0.01, ao: 0.86 });
  for (const e of [a0, a1]) put('opaque', P.shelf, e, (F + top) / 2, SHELF_D / 2, 0.07, top - F, SHELF_D);
  put('opaque', P.shelf, uc, top + 0.05, SHELF_D / 2 + 0.02, len + 0.1, 0.1, SHELF_D + 0.06);
  put('opaque', P.counterTop, uc, top + 0.14, SHELF_D / 2 + 0.03, len + 0.14, 0.07, SHELF_D + 0.1);
  put('opaque', P.shelf, uc, F + 0.09, SHELF_D / 2, len, 0.12, SHELF_D);
  put('opaque', P.counterToe, uc, F + 0.02, SHELF_D / 2 - 0.04, len - 0.04, 0.05, SHELF_D - 0.08, { ao: 0.8 });

  const levels = 5;
  for (let s = 0; s < levels; s++) {
    const sy = F + 0.17 + s * (SHELF_TOP - 0.34) / levels;
    put('opaque', P.shelfLt || P.shelf, uc, sy, SHELF_D / 2, len - 0.14, 0.035, SHELF_D - 0.02);
    // The shelf's own shadow line, which is what gives a stack depth.
    put('opaque', P.shelfBack, uc, sy + 0.015, 0.07, len - 0.14, 0.05, 0.03, { ao: 0.6 });

    const readable = sy > F + 0.55 && sy < F + 1.95;
    const faceName = alongX ? (face > 0 ? 'pz' : 'nz') : (face > 0 ? 'px' : 'nx');
    const vBook = SHELF_D - BOOK_D / 2 - 0.045;
    let u = a0 + 0.12;
    let n = 0;
    while (u < a1 - 0.16) {
      // A shelf is not evenly packed; a gap now and then is what stops a run
      // of books reading as a striped board.
      if (n > 3 && Math.random() < 0.055) { u += 0.07 + Math.random() * 0.08; n = 0; continue; }
      const bw = 0.042 + Math.random() * 0.055;
      const bh = 0.21 + Math.random() * 0.115;
      const bu = u + bw / 2;
      if (readable) {
        const idx = Math.floor(Math.random() * SPINE_N);
        const wd = alongX ? bw : BOOK_D, dp = alongX ? BOOK_D : bw;
        const wx = alongX ? bu : fixed + face * vBook;
        const wz = alongX ? fixed + face * vBook : bu;
        atlasBox(wd, bh, dp, wx, sy + 0.018 + bh / 2, wz, faceName,
                 spineRegion(idx), idx % SPINE_PAL.length, { jitter: 0.045 });
        // Keep a sample, so that standing in front of a shelf and pressing E
        // takes down a book that is actually there rather than a random one.
        if (def && (n % 4 === 0)) {
          (def._books || (def._books = [])).push({ x: wx, y: sy, z: wz, i: idx });
        }
      } else {
        put('opaque', SPINES[Math.floor(Math.random() * SPINES.length)],
            bu, sy + 0.018 + bh / 2, vBook, bw, bh, BOOK_D, { jitter: 0.06 });
      }
      u += bw + 0.008; n++;
    }
  }

  // Aisle-end sign, so a stack announces itself before you reach it.
  if (section != null) {
    const sy = F + SHELF_TOP + 0.30;
    if (alongX) atlasPanel(0.78, 0.33, uc, sy, fixed + face * (SHELF_D + 0.02),
                           face > 0 ? 'pz' : 'nz', section);
    else atlasPanel(0.78, 0.33, fixed, sy, a1 + 0.04, 'pz', section);
  }
  if (solid) {
    const lo = Math.min(fixed, fixed + face * (SHELF_D + 0.04));
    const hi = Math.max(fixed, fixed + face * (SHELF_D + 0.04));
    if (alongX) solid(a0 - 0.06, a1 + 0.06, lo, hi, 'shelf');
    else solid(lo, hi, a0 - 0.06, a1 + 0.06, 'shelf');
  }
}

/** A double-sided free-standing stack running north-south. */
function stack(x, z0, z1, P, solid, sectionW, sectionE, def) {
  bookcase({ axis: 'z', a0: z0, a1: z1, fixed: x - 0.03, face: -1, P, solid: null, section: sectionW, def });
  bookcase({ axis: 'z', a0: z0, a1: z1, fixed: x + 0.03, face: +1, P, solid: null, section: sectionE, def });
  // End panels, so the stack reads as one piece of furniture.
  const F = SHOP_FLOOR_Y, top = F + SHELF_TOP;
  for (const e of [z0, z1])
    islab('opaque', P.shelf, SHELF_D * 2 + 0.06, top - F, 0.08, x, (F + top) / 2, e);
  if (solid) solid(x - SHELF_D - 0.08, x + SHELF_D + 0.08, z0 - 0.08, z1 + 0.08, 'stack');
}

/** A reading table with a shaded lamp at each end. */
function readingTable(x, z, w, d, P, solid, chairs = 4) {
  const F = SHOP_FLOOR_Y, tY = F + 0.75;
  islab('opaque', P.tableTop, w, 0.07, d, x, tY, z, { jitter: 0.015 });
  islab('opaque', P.counter, w - 0.22, 0.06, d - 0.2, x, tY - 0.07, z);
  for (const ex of [-1, 1]) for (const ez of [-1, 1])
    islab('opaque', P.counter, 0.09, tY - F - 0.07, 0.09,
          x + ex * (w / 2 - 0.16), F + (tY - F) / 2, z + ez * (d / 2 - 0.14));
  // Lamps: brass stem, green shade, warm face. The signature of a reading room.
  for (const ex of (w > 1.5 ? [-1, 1] : [0])) {
    const lx = x + ex * (w / 2 - 0.35);
    islab('metal', 0x9a7c42, 0.12, 0.025, 0.12, lx, tY + 0.05, z);
    islab('metal', 0x9a7c42, 0.03, 0.30, 0.03, lx, tY + 0.20, z);
    const sh = new THREE.CylinderGeometry(0.055, 0.14, 0.13, 14, 1, true);
    sh.translate(lx, tY + 0.40, z);
    ipart(sh, 'opaque', 0x2f5744, { jitter: 0.02 });
    islab('glow', 0xffe3bc, 0.2, 0.03, 0.2, lx, tY + 0.345, z);
  }
  const perSide = Math.max(1, Math.round(chairs / 2));
  for (let i = 0; i < perSide; i++) {
    const cxx = x - w / 2 + w * (i + 0.5) / perSide;
    bistroChair(cxx, z - d / 2 - 0.32, 0, P);
    bistroChair(cxx, z + d / 2 + 0.32, Math.PI, P);
  }
  if (solid) solid(x - w / 2 - 0.2, x + w / 2 + 0.2, z - d / 2 - 0.62, z + d / 2 + 0.62, 'reading-table');
}

// ---- Bookstore fitout ------------------------------------------------------
function buildBookstore(def) {
  def._solids = [];
  def._books = [];
  const solid = (a, b, c, d, t) => def._solids.push({ mnx: a, mxx: b, mnz: c, mxz: d, tag: t });
  const P = BOOK_P, CEIL = 4.25;
  bookAtlas();                       // lettering must exist before the merge
  const S = buildShopShell(def, P, CEIL, P.floor);
  const F = SHOP_FLOOR_Y, cx = S.cx, cz = S.cz;
  const frontFace = def.room.maxZ - WALL_THICK * 2;

  // Deep feature colour behind the back-wall shelving.
  islab('opaque', P.feature, S.innerX1 - S.innerX0 - 0.2, CEIL - F - 0.4, 0.03,
        cx, (F + CEIL) / 2, S.innerZ0 + WALL_THICK / 2 + 0.03, { jitter: 0.02 });

  // ---- The plan.
  //   back wall shelving, a cross aisle in front of it, two double-sided
  //   stacks running north-south, wall runs down both flanks, and the front
  //   third kept open for the desk and the reading room.
  const stackZ0 = S.innerZ0 + 1.35;          // cross aisle behind
  const stackZ1 = cz + 1.25;                 // open floor in front
  const stackA = cx - 1.05, stackB = cx + 1.05;

  bookcase({ axis: 'x', a0: S.innerX0 + 0.15, a1: S.innerX1 - 0.15, fixed: S.innerZ0 + 0.02,
             face: +1, P, solid, section: 2, def });
  bookcase({ axis: 'z', a0: S.innerZ0 + 0.5, a1: cz + 0.9, fixed: S.innerX0 + 0.02,
             face: +1, P, solid, section: 4, def });
  bookcase({ axis: 'z', a0: S.innerZ0 + 0.5, a1: cz + 0.9, fixed: S.innerX1 - 0.02,
             face: -1, P, solid, section: 3, def });
  stack(stackA, stackZ0, stackZ1, P, solid, 0, 1, def);
  stack(stackB, stackZ0, stackZ1, P, solid, 5, 0, def);

  // A rolling ladder on the east run — pure library, and it tells you the
  // shelves go higher than you can reach, which is the point of them.
  {
    const lx = S.innerX1 - 0.46, lz = cz - 0.2;
    islab('metal', 0x8a7446, 0.06, 0.06, (cz + 0.9) - (S.innerZ0 + 0.5), lx + 0.08, F + SHELF_TOP + 0.02, (S.innerZ0 + 0.5 + cz + 0.9) / 2);
    for (const e of [-1, 1]) {
      const r = new THREE.CylinderGeometry(0.028, 0.028, 2.45, 8);
      r.rotateX(0.16); r.translate(lx, F + 1.24, lz + e * 0.21);
      ipart(r, 'opaque', P.counterTop, { jitter: 0.02 });
    }
    for (let i = 0; i < 6; i++)
      islab('opaque', P.counter, 0.07, 0.035, 0.42, lx + 0.03 - i * 0.012, F + 0.30 + i * 0.36, lz, { jitter: 0.02 });
    solid(lx - 0.2, lx + 0.2, lz - 0.3, lz + 0.3, 'ladder');
  }

  // ---- Reception, right where you come in, with the librarian behind it.
  const deskX = cx + 2.55, deskZ = frontFace - 2.15;
  const dk = counterUnit(deskX, deskZ, 2.5, +1, P, solid);
  islab('opaque', P.counterTop, 2.66, 0.05, 0.3, deskX, dk.H + 0.06, deskZ + 0.3);
  // Date stamp, a card tray, and a small stack waiting to be shelved.
  islab('metal', 0x6e6a62, 0.1, 0.12, 0.1, dk.x0 + 0.42, dk.H + 0.09, deskZ - 0.08);
  islab('opaque', P.counter, 0.4, 0.09, 0.26, dk.x1 - 0.5, dk.H + 0.07, deskZ - 0.05, { jitter: 0.02 });
  for (let i = 0; i < 4; i++)
    islab('opaque', SPINES[(i * 5) % SPINES.length], 0.26, 0.045, 0.34,
          dk.x0 + 0.95, dk.H + 0.05 + i * 0.05, deskZ - 0.02, { jitter: 0.04 });
  atlasPanel(1.0, 0.42, deskX, F + 2.5, deskZ - 0.1, 'pz', 6);
  standingFigure(deskX - 0.3, deskZ - 0.72, 0,
                 staffPalette(2, 0x6f8f72, 0x3f4a5a), { apron: 0x3f4a5a });

  // A returns trolley parked beside the desk.
  {
    const tx = deskX - 1.95, tz = deskZ - 0.15;
    islab('opaque', P.counter, 0.84, 0.06, 0.44, tx, F + 0.72, tz);
    islab('opaque', P.counter, 0.84, 0.06, 0.44, tx, F + 0.38, tz);
    for (const ex of [-1, 1])
      islab('opaque', P.shelf, 0.07, 0.78, 0.44, tx + ex * 0.42, F + 0.4, tz);
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const w = new THREE.CylinderGeometry(0.055, 0.055, 0.03, 10); w.rotateZ(Math.PI / 2);
      w.translate(tx + ex * 0.34, F + 0.055, tz + ez * 0.17);
      ipart(w, 'metal', 0x2e2b27);
    }
    for (let i = 0; i < 7; i++)
      islab('opaque', SPINES[(i * 3) % SPINES.length], 0.05, 0.26, 0.3,
            tx - 0.3 + i * 0.075, F + 0.91, tz, { jitter: 0.05 });
    solid(tx - 0.5, tx + 0.5, tz - 0.3, tz + 0.3, 'trolley');
  }

  // ---- The reading room: a long table under the west window, and a pair of
  // chairs by the glazing where the light is.
  readingTable(S.innerX0 + 1.55, frontFace - 2.3, 1.95, 0.95, P, solid, 4);

  // Face-out display of new titles, angled to the door.
  {
    const dx = cx - 0.15, dz = frontFace - 1.0;
    islab('opaque', P.counter, 1.5, 0.07, 0.6, dx, F + 0.80, dz, { jitter: 0.015 });
    for (const ex of [-1, 1])
      islab('opaque', P.counter, 0.09, 0.78, 0.09, dx + ex * 0.62, F + 0.42, dz);
    islab('opaque', P.shelf, 1.46, 0.05, 0.3, dx, F + 0.45, dz);
    // Laid out flat in low stacks, which is what a table of new titles looks
    // like — and keeps the spines readable rather than showing covers the
    // atlas has no art for.
    for (let i = 0; i < 4; i++) {
      const bx = dx - 0.54 + i * 0.36;
      const h = 2 + ((i * 3) % 3);
      for (let s = 0; s < h; s++) {
        const idx = (i * 7 + s * 5 + 3) % SPINE_N;
        atlasBox(0.23, 0.042, 0.30, bx, F + 0.86 + s * 0.044, dz, 'pz',
                 spineRegion(idx), idx % SPINE_PAL.length, { jitter: 0.03 });
      }
    }
    // One stood up at the back of the table, spine out, as a marker.
    const mk = 11;
    atlasBox(0.045, 0.30, 0.22, dx + 0.52, F + 0.99, dz - 0.14, 'pz',
             spineRegion(mk), mk % SPINE_PAL.length);
    islab('opaque', P.shelf, 0.18, 0.2, 0.03, dx + 0.52, F + 0.94, dz - 0.19);
    solid(dx - 0.8, dx + 0.8, dz - 0.4, dz + 0.4, 'display');
  }

  // Greenery and a clock, because a library has both.
  potPlant(S.innerX1 - 0.7, frontFace - 1.1, P, solid);
  islab('opaque', 0x3a2e22, 0.46, 0.46, 0.05, cx, F + 3.05, S.innerZ0 + WALL_THICK / 2 + 0.04);
  islab('opaque', 0xf0e9d8, 0.38, 0.38, 0.02, cx, F + 3.05, S.innerZ0 + WALL_THICK / 2 + 0.07);

  for (const [lx, lz] of [[cx, cz - 2.4], [cx, cz + 0.2], [cx - 2.4, frontFace - 2.2], [cx + 2.4, frontFace - 2.2]])
    buildShopPendant(lx, lz, CEIL, P);
}

function buildShopPendant(x, z, CEIL, P) {
  const dropTo = CEIL - 1.25;
  islab('opaque', P.metal, 0.18, 0.05, 0.18, x, CEIL - 0.1, z);
  islab('metal', P.metal, 0.035, CEIL - 0.13 - dropTo, 0.035, x, (CEIL - 0.13 + dropTo) / 2, z);
  const cone = new THREE.ConeGeometry(0.34, 0.3, 14);
  cone.rotateX(Math.PI);
  cone.translate(x, dropTo + 0.15, z);
  ipart(cone, 'opaque', P.metal, { jitter: 0.01 });
  islab('glow', P.lamp, 0.26, 0.05, 0.26, x, dropTo + 0.04, z);
}

// ---- Shop lights -----------------------------------------------------------
function shopLights(def, group, P, CEIL) {
  const B = def.room, F = SHOP_FLOOR_Y;
  // Daylight arriving through a shopfront has already bounced off a warm
  // timber floor by the time it reaches the back wall. Lighting it with raw
  // sky blue is what made the café read as a cold room with warm furniture in
  // it — the furniture was never the problem. Each room carries its own tints.
  const L = P.light;
  const day = new THREE.DirectionalLight(L.day, L.dayI);
  day.position.set(B.cx, 6.5, B.maxZ + 14);
  day.target.position.set(B.cx, 0.6, B.cz - 2);
  group.add(day); group.add(day.target);

  // The pool of light just inside the glass, where the room is brightest.
  const spill = new THREE.PointLight(L.spill, L.spillI, 13, 2);
  spill.position.set(B.cx, 2.2, B.maxZ - 1.5);
  group.add(spill);

  group.add(new THREE.AmbientLight(L.amb, L.ambI));
  const bounce = new THREE.HemisphereLight(L.sky, L.ground, L.bounceI);
  bounce.position.set(B.cx, CEIL, B.cz);
  group.add(bounce);

  for (const dz of (L.pendants || [-1.6, 1.9])) {
    const p = new THREE.PointLight(P.lamp, L.lampI, 9.5, 2);
    p.position.set(B.cx + (L.pendantX || 0), CEIL - 1.15, B.cz + dz);
    group.add(p);
  }
}

// ---- Defs ------------------------------------------------------------------
// How far the host building's own shell reaches in from its footprint.
//
// These rooms were being set out at the building's FULL footprint, so the
// shell's piers (0.75 m), flank walls (0.38 m) and shopfront glazing (0.93 m)
// all stood inside the finished room — which is why the café read as a cold
// grey-green box with warm furniture in it. You were not looking at a cold
// palette, you were looking at the building's structure from the inside. The
// room is now set out INSIDE the shell, with margin.
const SHELL = { side: 0.85, back: 0.85, front: 1.05 };

function makeShopDef(id, name, tag, cx, cz, w, d, build, lightsP) {
  const minX = cx - w / 2, maxX = cx + w / 2, minZ = cz - d / 2, maxZ = cz + d / 2;
  // The finished room, clear of the structure.
  const room = {
    minX: minX + SHELL.side, maxX: maxX - SHELL.side,
    minZ: minZ + SHELL.back, maxZ: maxZ - SHELL.front,
    cx, cz,
  };
  room.w = room.maxX - room.minX; room.d = room.maxZ - room.minZ;
  const def = {
    id, name, buildingTag: tag,
    bounds: { minX, maxX, minZ, maxZ, cx, cz, w, d },
    room,
    door: { x: cx, z: room.maxZ },
    entry:    { x: cx, z: room.maxZ - 2.6, y: PLAYER_HEIGHT },
    entrance: { x: cx, z: maxZ + 1.3 },
    exit:     { x: cx, z: maxZ + 1.3, y: PLAYER_HEIGHT },
    exitDoor: { x: cx, z: room.maxZ - 0.9 },
    // The frontage glazing shows the live street rather than a lit panel.
    windowCapture: true,
    windowAxis: 'z',
    _solids: [],
  };
  def.build = () => build(def);
  def.lights = (d2, group) => shopLights(d2, group, lightsP, 4.25);
  return def;
}

const CAFE_INTERIORS = [
  makeShopDef('cafe-1', 'The Hollow Bean', 'b@-12.1,-40.9',
              -12.14, -40.86, 11.42, 10.72, buildCafe, CAFE_P),
];
const SHOP_INTERIORS = [
  makeShopDef('book-1', 'Meridian Books', 'b@12.3,-40.7',
              12.27, -40.73, 10.31, 10.46, buildBookstore, BOOK_P),
];

// ============================================================
// A3 — VERTICALITY: a three-storey landmark with an elevator
//
// The tower stacks three dressed floors (lobby, gallery, sky lounge) in one
// commercial landmark. Collision is 2D, so each floor's bodies carry a
// `floor` index and the walk controller filters to the storey the player is
// on; the elevator changes `ws.floor`/`ws.floorY` and the eye height follows.
// Frontage is -Z (south), to match the host building's south entrance.
// ============================================================

const TOWER_FH = 3.7;     // floor-to-floor
const TOWER_FLOORS = 3;
const TOWER_RH = 3.1;     // clear room height per storey

const TOWER_P = {
  wall: 0xe9e3d5, wallDk: 0xd2cab7, base: 0x595248, cornice: 0xefe9db,
  reveal: 0xcfc7b2, frame: 0x7a7f84,
  ceil: 0xece6d8, beam: 0xbcb2a0,
  floor: 0xd0c7b3, floorLine: 0xbaB09a, stone: 0xdcd4c2,
  metal: 0x898f95, elevFrame: 0x63686e, elevDoor: 0xacb3b9, elevTrim: 0x474c52,
  wood: 0x8a6a46, woodLt: 0xb0895c,
  counter: 0x5f4a34, counterTop: 0x33403a, counterToe: 0x3e3023, shelfBack: 0x47382a,
  sofa: 0x55606a, cushion: 0xc7a079, arm: 0x4a545d,
  plinth: 0xe4ddcd, plinthTop: 0xf2ecdd, art: 0xb0894a, artDk: 0x6a7a8a,
  accent: 0x3f6f78, lamp: 0xffe3bc, glass: 0xa9c6cf,
  stair: 0xcbc2af, stairTrim: 0x8a6a46, rail: 0x6a6f74,
  pot: 0xb6ad9b, potDk: 0x8a8274, soil: 0x4a3e2e, leaf: 0x5f9048, leafDk: 0x497339,
  bar: 0x4a3a2a, barTop: 0x2f3a34,
};
function towerFloorShell(def, P, f, solid) {
  const B = def.bounds, oy = f * TOWER_FH;
  const iX0 = B.minX + WALL_THICK, iX1 = B.maxX - WALL_THICK;
  const iZ0 = B.minZ + WALL_THICK, iZ1 = B.maxZ - WALL_THICK;
  const iw = iX1 - iX0, id_ = iZ1 - iZ0, cx = B.cx, cz = B.cz;
  const fB = SHOP_FLOOR_Y + oy;            // walking surface
  const CEIL = fB + TOWER_RH;              // this storey's ceiling
  const isTop = f === TOWER_FLOORS - 1;

  // Floor slab (also the storey-below's ceiling for f>0; harmless overlap).
  islab('opaque', f === 0 ? P.floor : P.stone, iw, 0.12, id_, cx, fB - 0.06, cz, { jitter: 0.01 });
  if (f === 0) for (let x = iX0 + 0.6; x < iX1 - 0.3; x += 0.9)
    islab('opaque', P.floorLine, 0.02, 0.012, id_ - 0.8, x, fB + 0.002, cz);

  // Ceiling (every floor gets one; the top floor's reads as the roof soffit).
  islab('opaque', P.ceil, iw, 0.12, id_, cx, CEIL, cz, { jitter: 0.01 });
  for (const bz of [cz - id_ / 4, cz + id_ / 4])
    islab('opaque', P.beam, iw, 0.22, 0.3, cx, CEIL - 0.16, bz, { jitter: 0.015 });

  // Three solid walls (east, west, north); south is the glazed frontage.
  const dressY = (axis, fixed, inward, from, to) => {
    const alongX = axis === 'x', len = to - from, mid = (from + to) / 2;
    const yc = (fB + CEIL) / 2, H = CEIL - fB, faceCtr = fixed + inward * WALL_THICK / 2;
    if (alongX) islab('opaque', P.wall, len, H, WALL_THICK, mid, yc, faceCtr, { jitter: 0.012 });
    else        islab('opaque', P.wall, WALL_THICK, H, len, faceCtr, yc, mid, { jitter: 0.012 });
    const face = fixed + inward * WALL_THICK;
    const put = (col, u, y, proj, su, sh) => {
      const sd = proj + 0.05, at = face + inward * (proj - sd / 2 + 0.02);
      if (alongX) islab('opaque', col, su, sh, sd, u, y, at);
      else        islab('opaque', col, sd, sh, su, at, y, u);
    };
    put(P.base, mid, fB + 0.15, 0.08, len, 0.26);
    put(P.cornice, mid, CEIL - 0.14, 0.11, len, 0.16);
  };
  dressY('z', iX0, +1, iZ0, iZ1);
  dressY('z', iX1, -1, iZ0, iZ1);
  dressY('x', iZ1, -1, iX0, iX1);

  // South frontage: windows flanking the door bay. Ground floor leaves the
  // door hollow; upper floors glaze the whole run (a window where the door is).
  const zc = iZ0 + WALL_THICK / 2, innerFace = iZ0 + WALL_THICK;
  const sillY = fB + 0.5, headY = CEIL - 0.55;
  const doorHalf = 1.05, doorTop = fB + 2.4, dL = cx - doorHalf, dR = cx + doorHalf;
  const seg = (xa, xb, y0, y1) => {
    if (xb - xa < 0.01 || y1 - y0 < 0.01) return;
    islab('opaque', P.wall, xb - xa, y1 - y0, WALL_THICK, (xa + xb) / 2, (y0 + y1) / 2, zc, { jitter: 0.012 });
  };
  const winAt = (xa, xb) => {
    const w = xb - xa, xcc = (xa + xb) / 2, h = headY - sillY;
    islab('win', 0xeef4f8, w - 0.14, h - 0.1, 0.05, xcc, (sillY + headY) / 2, zc, { jitter: 0.02 });
    for (const e of [-1, 1]) islab('opaque', P.reveal, 0.1, h, WALL_THICK * 0.9, xcc + e * (w / 2 - 0.05), (sillY + headY) / 2, zc, { ao: 0.82 });
    const fz = innerFace - 0.02;
    for (const e of [-1, 1]) islab('metal', P.frame, 0.07, h, 0.08, xcc + e * (w / 2 - 0.05), (sillY + headY) / 2, fz);
    islab('metal', P.frame, w, 0.07, 0.08, xcc, headY - 0.04, fz);
    islab('metal', P.frame, w, 0.07, 0.08, xcc, sillY + 0.04, fz);
    const mull = Math.max(1, Math.round(w / 1.3));
    for (let m = 1; m < mull; m++) islab('metal', P.frame, 0.06, h, 0.07, xa + m * w / mull, (sillY + headY) / 2, fz);
    islab('opaque', P.cornice, w + 0.2, 0.07, 0.24, xcc, sillY - 0.03, innerFace - 0.1);
  };
  if (f === 0) {
    const hw = Math.min(1.5, (dL - iX0) * 0.55);
    const w1 = (iX0 + dL) / 2, w2 = (dR + iX1) / 2;
    const stops = [[w1 - hw, 'solid'], [w1 + hw, 'win'], [dL, 'solid'], [dR, 'door'], [w2 - hw, 'solid'], [w2 + hw, 'win'], [iX1, 'solid']];
    let cur = iX0;
    for (const [edge, kind] of stops) {
      if (kind === 'solid') seg(cur, edge, fB, CEIL);
      else if (kind === 'win') { seg(cur, edge, fB, sillY); seg(cur, edge, headY, CEIL); winAt(cur, edge); }
      else seg(cur, edge, doorTop, CEIL);
      cur = edge;
    }
  } else {
    // A near-continuous glazed frontage: two broad windows with a pier between.
    const pier = 0.5, span = (iw - pier) / 2;
    seg(iX0, iX0 + 0.25, fB, CEIL); seg(iX1 - 0.25, iX1, fB, CEIL);
    seg(cx - pier / 2, cx + pier / 2, fB, CEIL);
    seg(iX0, iX1, fB, sillY); seg(iX0, iX1, headY, CEIL);
    winAt(iX0 + 0.25, cx - pier / 2);
    winAt(cx + pier / 2, iX1 - 0.25);
  }
  // Frontage base + cornice across the inner face.
  islab('opaque', P.base, iw, 0.26, 0.08, cx, fB + 0.15, innerFace - 0.06);
  islab('opaque', P.cornice, iw, 0.16, 0.11, cx, CEIL - 0.14, innerFace - 0.07);

  return { iX0, iX1, iZ0, iZ1, cx, cz, fB, CEIL, oy };
}

function elevatorBank(x, z, faceZ, oy, P) {
  const F = SHOP_FLOOR_Y + oy;
  for (const ex of [-1.0, 1.0]) {
    islab('opaque', P.elevFrame, 1.8, 2.55, 0.22, x + ex, F + 1.28, z, { jitter: 0.01 });
    islab('metal', P.elevDoor, 1.42, 2.2, 0.08, x + ex, F + 1.1, z + faceZ * 0.1, { jitter: 0.015 });
    islab('metal', P.elevTrim, 0.05, 2.2, 0.1, x + ex, F + 1.1, z + faceZ * 0.12);
    islab('metal', P.elevTrim, 1.5, 0.1, 0.12, x + ex, F + 2.28, z + faceZ * 0.12);
    // call button + floor indicator glow
    islab('glow', P.lamp, 0.09, 0.14, 0.04, x + ex + 0.86, F + 1.25, z + faceZ * 0.13);
  }
  // A shared stone surround.
  islab('opaque', P.stone, 4.3, 0.2, 0.26, x, F + 2.5, z + faceZ * 0.06);
}

function stairFlight(x, z0, oy, P, solid) {
  const F = SHOP_FLOOR_Y + oy, steps = 11, rise = TOWER_FH / steps, run = 0.3, wdt = 1.5;
  for (let i = 0; i < steps; i++)
    islab('opaque', P.stair, wdt, rise + 0.06, run + 0.02, x, F + i * rise + rise / 2, z0 + i * run, { jitter: 0.01 });
  // stringer + rail on the open side
  islab('opaque', P.stairTrim, 0.1, 0.9, steps * run, x - wdt / 2 + 0.05, F + TOWER_FH / 2, z0 + steps * run / 2);
  for (let i = 0; i <= 3; i++)
    islab('metal', P.rail, 0.05, 0.9, 0.05, x - wdt / 2 + 0.05, F + 0.45 + i * (TOWER_FH / 3), z0 + i * steps * run / 3);
  islab('metal', P.rail, 0.06, 0.06, steps * run + 0.1, x - wdt / 2 + 0.05, F + TOWER_FH - 0.1, z0 + steps * run / 2);
  if (solid) solid(x - wdt / 2, x + wdt / 2, z0 - 0.1, z0 + steps * run + 0.1, 'tower-stair');
}

function plinth(x, z, oy, P, solid) {
  const F = SHOP_FLOOR_Y + oy;
  islab('opaque', P.plinth, 0.62, 1.05, 0.62, x, F + 0.52, z, { jitter: 0.01 });
  islab('opaque', P.plinthTop, 0.68, 0.06, 0.68, x, F + 1.08, z);
  const g = new THREE.IcosahedronGeometry(0.2, 1);
  g.scale(1, 1.3, 1); g.translate(x, F + 1.32, z);
  ipart(g, 'metal', Math.random() < 0.5 ? P.art : P.artDk);
  if (solid) solid(x - 0.34, x + 0.34, z - 0.34, z + 0.34, 'plinth');
}

function wallArt(x, z, oy, faceZ, P) {
  const F = SHOP_FLOOR_Y + oy;
  islab('opaque', P.wood, 1.3, 0.95, 0.06, x, F + 1.7, z, { jitter: 0.01 });
  islab('opaque', Math.random() < 0.5 ? P.accent : P.artDk, 1.1, 0.75, 0.03, x, F + 1.7, z + faceZ * 0.03, { jitter: 0.05 });
}

function sofa(x, z, w, faceZ, oy, P, solid) {
  const F = SHOP_FLOOR_Y + oy, sY = F + 0.4;
  islab('opaque', P.sofa, w, 0.38, 0.82, x, F + 0.19, z, { jitter: 0.02 });
  islab('opaque', P.cushion, w - 0.26, 0.15, 0.62, x, sY + 0.08, z + faceZ * 0.06, { jitter: 0.03 });
  islab('opaque', P.sofa, w, 0.52, 0.17, x, sY + 0.26, z - faceZ * 0.32, { jitter: 0.02 });
  for (const e of [-1, 1]) islab('opaque', P.arm, 0.17, 0.46, 0.82, x + e * (w / 2 - 0.08), sY + 0.03, z);
  if (solid) solid(x - w / 2, x + w / 2, z - 0.42, z + 0.42, 'sofa');
}

function buildTower(def) {
  def._solids = [];
  let curFloor = 0;
  const solid = (a, b, c, d, t) => def._solids.push({ mnx: a, mxx: b, mnz: c, mxz: d, tag: t, floor: curFloor });
  const P = TOWER_P;

  for (let f = 0; f < TOWER_FLOORS; f++) {
    curFloor = f;
    const S = towerFloorShell(def, P, f, solid);
    const { iX0, iX1, iZ0, iZ1, cx, cz, oy } = S;
    // Elevator bank on the north (back) wall, doors facing into the room (-Z).
    const elevZ = iZ1 - 0.22;
    elevatorBank(cx, elevZ, -1, oy, P);
    solid(cx - 2.1, cx + 2.1, elevZ - 0.2, iZ1, 'tower-elev-' + f);

    if (f === 0) {
      // LOBBY — reception desk, a seating cluster, a grand stair, plants.
      counterUnit(iX0 + 2.4, cz + 0.4, 2.8, +1, P, solid, oy);
      // logo panel behind reception
      islab('opaque', P.accent, 2.4, 1.0, 0.04, iX0 + 2.4, SHOP_FLOOR_Y + oy + 1.9, iZ0 + WALL_THICK / 2 + 0.03);
      sofa(cx + 2.6, cz + 1.4, 1.9, -1, oy, P, solid);
      cafeTable(cx + 2.6, cz + 0.2, P, solid, oy);
      cafeChair(cx + 1.6, cz + 0.2, +1, P, oy);
      stairFlight(iX1 - 1.3, iZ0 + 1.2, oy, P, solid);
      potPlant(iX0 + 1.0, iZ0 + 1.2, P, solid, oy);
      potPlant(iX1 - 1.0, iZ1 - 1.4, P, solid, oy);
    } else if (f === 1) {
      // GALLERY — display plinths down the middle, art on the walls, a bench.
      for (const px of [cx - 2.6, cx, cx + 2.6]) plinth(px, cz - 0.6, oy, P, solid);
      for (const ax of [iX0 + 2.0, iX0 + 4.4]) wallArt(ax, iZ1 - WALL_THICK - 0.04, oy, -1, P);
      wallArt(iX1 - 2.4, iZ1 - WALL_THICK - 0.04, oy, -1, P);
      // a backless bench
      islab('opaque', P.wood, 2.4, 0.45, 0.5, cx, SHOP_FLOOR_Y + oy + 0.22, cz + 1.7, { jitter: 0.02 });
      solid(cx - 1.2, cx + 1.2, cz + 1.45, cz + 1.95, 'bench');
      potPlant(iX0 + 1.0, iZ0 + 1.3, P, solid, oy);
    } else {
      // SKY LOUNGE — lounge seating toward the view, a small bar, plants.
      sofa(cx - 2.2, cz - 0.4, 2.0, -1, oy, P, solid);
      sofa(cx + 2.2, cz - 0.4, 2.0, -1, oy, P, solid);
      cafeTable(cx - 2.2, cz + 1.0, P, solid, oy);
      cafeTable(cx + 2.2, cz + 1.0, P, solid, oy);
      // bar along the back-left
      const bx = iX0 + 2.0;
      islab('opaque', P.bar, 3.0, 1.1, 0.7, bx, SHOP_FLOOR_Y + oy + 0.55, iZ1 - 1.1, { jitter: 0.015 });
      islab('opaque', P.barTop, 3.2, 0.08, 0.84, bx, SHOP_FLOOR_Y + oy + 1.12, iZ1 - 1.1);
      for (let i = 0; i < 4; i++) islab('opaque', [P.art, P.accent, P.cushion, P.woodLt][i], 0.12, 0.2, 0.12, bx - 1.1 + i * 0.7, SHOP_FLOOR_Y + oy + 1.26, iZ1 - 1.1, { jitter: 0.05 });
      solid(bx - 1.5, bx + 1.5, iZ1 - 1.5, iZ1 - 0.6, 'bar');
      potPlant(iX1 - 1.1, iZ1 - 1.3, P, solid, oy);
    }
    // Two pendants per floor.
    for (const dz of [-1.4, 1.6]) buildShopPendant(cx, cz + dz + (SHOP_FLOOR_Y + 0) * 0 + oy * 0, (SHOP_FLOOR_Y + oy) + TOWER_RH, P);
  }
}

function buildTowerLights(def, group) {
  const B = def.bounds;
  // One warm ambient + hemisphere for the whole shaft.
  group.add(new THREE.AmbientLight(0xeae4d6, 0.36));
  const bounce = new THREE.HemisphereLight(0xf4f0e6, 0x9a8f7a, 0.8);
  bounce.position.set(B.cx, TOWER_FH * TOWER_FLOORS, B.cz);
  group.add(bounce);
  // Per-floor daylight from the south frontage + a warm fill point.
  for (let f = 0; f < TOWER_FLOORS; f++) {
    const oy = f * TOWER_FH;
    const day = new THREE.DirectionalLight(0xeaf2f6, 0.6);
    day.position.set(B.cx, SHOP_FLOOR_Y + oy + 2.2, B.minZ - 10);
    day.target.position.set(B.cx, SHOP_FLOOR_Y + oy + 1.0, B.cz + 2);
    group.add(day); group.add(day.target);
    const fill = new THREE.PointLight(0xffe0ba, 0.9, 11, 2);
    fill.position.set(B.cx, SHOP_FLOOR_Y + oy + TOWER_RH - 0.6, B.cz);
    group.add(fill);
  }
}

function registerTowerCollision(def) {
  const B = def.bounds;
  const iX0 = B.minX + WALL_THICK, iX1 = B.maxX - WALL_THICK;
  const iZ0 = B.minZ + WALL_THICK, iZ1 = B.maxZ - WALL_THICK;
  for (let f = 0; f < TOWER_FLOORS; f++) {
    const yB = f * TOWER_FH, yT = yB + TOWER_FH;
    registerBody(iX0 - WALL_THICK, iX0 + WALL_THICK, iZ0, iZ1, `tower-w-${f}`, f, yB, yT);
    registerBody(iX1 - WALL_THICK, iX1 + WALL_THICK, iZ0, iZ1, `tower-e-${f}`, f, yB, yT);
    registerBody(iX0, iX1, iZ1 - WALL_THICK, iZ1 + WALL_THICK, `tower-n-${f}`, f, yB, yT);
    registerBody(iX0, iX1, iZ0 - WALL_THICK, iZ0 + WALL_THICK, `tower-s-${f}`, f, yB, yT);
  }
  for (const s of (def._solids || [])) {
    const yB = (s.floor || 0) * TOWER_FH;
    registerBody(s.mnx, s.mxx, s.mnz, s.mxz, s.tag, s.floor, yB, yB + TOWER_FH);
  }
}

const TOWER_INTERIORS = [(() => {
  const cx = 42.59, cz = -10.41, w = 13.41, d = 10.18;
  const minX = cx - w / 2, maxX = cx + w / 2, minZ = cz - d / 2, maxZ = cz + d / 2;
  const def = {
    id: 'tower-1', name: 'Meridian Spire', buildingTag: 'b@42.6,-10.4',
    bounds: { minX, maxX, minZ, maxZ, cx, cz, w, d },
    // Frontage/door on the SOUTH (−Z) wall.
    entry:    { x: cx, z: minZ + 2.8, y: PLAYER_HEIGHT },
    entrance: { x: cx, z: minZ - 1.3 },
    exit:     { x: cx, z: minZ - 1.3, y: PLAYER_HEIGHT },
    exitDoor: { x: cx, z: minZ + 0.35 },
    windowCapture: false,
    floors: TOWER_FLOORS, floorH: TOWER_FH,
    // Elevator interaction point (back wall centre) + where each ride lands.
    elevator: { x: cx, z: (maxZ - WALL_THICK) - 1.1, exitX: cx, exitZ: (maxZ - WALL_THICK) - 1.6 },
    _solids: [],
  };
  def.build = () => buildTower(def);
  def.lights = (d2, group) => buildTowerLights(d2, group);
  def.collision = (d2) => registerTowerCollision(d2);
  return def;
})()];

// Populate the host-tag set at MODULE LOAD, so buildings.js — which runs
// before buildInteriors() — can leave every interior's entrance open.
for (const def of [LOUNGE_INTERIOR, ...CAFE_INTERIORS, ...SHOP_INTERIORS, ...TOWER_INTERIORS])
  if (def.buildingTag) INTERIOR_TAGS.add(def.buildingTag);