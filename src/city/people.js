// ============================================================
// HUMAN PRESENCE — Phase 10A
//
// Veridian Cap is a town nobody has ever been seen in.  Every phase so
// far has built the reasons for people — doors that face streets,
// crossings where roads meet, a green with benches round a basin — and
// the place has never had one person in it.
//
// This is a presence layer, not a simulation.  It sits BESIDE the world
// rather than inside it: people read the district model, the road graph
// and the pedestrian network, and nothing in those layers knows people
// exist.  Deleting this file returns the town to Phase 9C exactly.
//
// What a person is:
//
//   an origin, a destination, a route, an activity, a lifecycle state
//
// and nothing else.  No needs, no personality, no dialogue, no economy.
// Those are later phases and most of them are traps.
//
// LIFECYCLE
//   SPAWN -> WALKING -> ARRIVED -> ACTIVE -> DEPARTING -> DESPAWN
//
// Agents are POOLED: the array is allocated once and reused, so the
// population is bounded by construction and there is no path by which it
// can grow.  An agent that cannot route does not teleport and does not
// wander; it is marked failed, recorded for QA, and given another
// destination.
// ============================================================

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRNG } from '../procedural/seed.js';
import { district } from './district.js';
import { collisionRegistry } from './collision.js';
import { buildPedNet, pedNet } from './pednet.js';
import { INTERIOR_TAGS } from './interiors.js';

export const ACTIVITY = {
  RESIDENT:   'RESIDENT',
  SHOPPER:    'SHOPPER',
  VISITOR:    'VISITOR',
  CIVIC_USER: 'CIVIC_USER',
  PARK_USER:  'PARK_USER',
  COMMUTER:   'COMMUTER',
};

export const STATE = {
  SPAWN: 'SPAWN', WALKING: 'WALKING', ARRIVED: 'ARRIVED',
  ACTIVE: 'ACTIVE', INSIDE: 'INSIDE', DEPARTING: 'DEPARTING', DESPAWN: 'DESPAWN',
};

const POPULATION = 42;            // dozens, as briefed — not hundreds
const WALK_SPEED = 1.35;          // m/s, a person's pace
const ACCEL = 2.4;
const ARRIVE_R = 1.6;
const SIM_RADIUS = 420;           // beyond this an agent is not stepped
const DRAW_RADIUS = 340;

// ---- Eagle readability (Phase 10A.1) --------------------------------
//
// A person is 1.79 m tall.  Measured against the real Eagle camera at
// 1280x800, the projected height is:
//
//   eagle 140 (cam y 105)   6.9 px    readable
//   eagle 220 (cam y 165)   4.5 px    marginal
//   eagle 340 (cam y 255)   2.9 px    sub-perceptual
//   eagle 500 (cam y 376)   2.0 px    and 25 of 42 culled
//   eagle 700 (cam y 526)   1.4 px    and ALL 42 culled by DRAW_RADIUS
//
// So from altitude the town read as empty for two separate reasons: the
// figures were too small to see, and past 340 m they were not drawn.
//
// Above a threshold the same instanced mesh stops drawing one instance
// per PERSON and starts drawing one per GROUP of people — at a scale
// that holds a readable size on screen.  The groups are the agents'
// own positions bucketed together, so the pattern on screen is where
// people actually are: dense at the green and the shops, thin on a
// residential street, nothing at the edge.  Nothing decorative is added
// and no agent is moved.
const AGG_ON = 120;               // camera altitude: start aggregating
const AGG_OFF = 98;               // ...and stop.  Hysteresis, so a camera
                                  // drifting across the line cannot flicker.
const AGG_BUCKET = 15;            // metres: how close is "together"
// Aggregate markers need CONTRAST, not just pixels.  At 7-10 px the first
// version was the right size and still invisible: muted grey-brown
// figures the same tone as the buildings and the same size as the street
// furniture.  A warm, slightly lighter tone separates from both the cool
// roofs and the green, without leaving the world's palette — the town
// already carries terracotta, so warmth belongs here.
const AGG_TINT = new THREE.Color(0xd8a56a);
const AGG_DRAW_RADIUS = 1400;     // clusters stay visible far beyond DRAW_RADIUS

export const peopleState = {
  agents: [],
  mesh: null,
  enabled: true,
  stats: { active: 0, drawn: 0, routeFailures: 0, stuck: 0, reroutes: 0 },
};

// ---- Figure ---------------------------------------------------------
//
// One shared low-poly figure, instanced.  It has to read as a person at
// walking distance and as activity from altitude, and it must not look
// like a placeholder capsule — so it carries the one silhouette cue that
// survives at any size: shoulders wider than the head, legs apart.
const HIP_Y = 0.80, SHO_Y = 1.56;   // joint heights the limbs rotate about

// Vertex regions, so one instanced mesh can carry skin, hair and clothing that
// recolour per person: 0 top (shirt/jacket), 1 skin, 2 hair, 3 trousers, 4 boots.
const RG = { TOP: 0, SKIN: 1, HAIR: 2, BOT: 3, BOOT: 4 };

/**
 * Tag a part's vertices for the vertex-shader gait AND for per-person colour:
 *   aPivot/aSwing/aBob  the gait (joint, contralateral swing weight, bob)
 *   aRegion             which palette recolours this part
 */
function tagPart(geo, pivot, swing, region) {
  // Attribute locations are scarce (instanceMatrix alone takes 4), so the
  // per-vertex gait is packed into one vec3: aGait = (swing, bob, region).
  const n = geo.attributes.position.count, pos = geo.attributes.position;
  const piv = new Float32Array(n * 3), gait = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    piv[i * 3] = pivot[0]; piv[i * 3 + 1] = pivot[1]; piv[i * 3 + 2] = pivot[2];
    gait[i * 3] = swing;
    gait[i * 3 + 1] = Math.min(1, Math.max(0, pos.getY(i) / 1.5));
    gait[i * 3 + 2] = region;
  }
  geo.setAttribute('aPivot', new THREE.BufferAttribute(piv, 3));
  geo.setAttribute('aGait', new THREE.BufferAttribute(gait, 3));
  return geo;
}

function figureGeometry() {
  const parts = [];
  // Torso + simple chest taper = shirt/jacket (TOP).
  parts.push(tagPart(new THREE.CylinderGeometry(0.17, 0.16, 0.52, 8).translate(0, 1.30, 0), [0, 0, 0], 0, RG.TOP));
  // Hips/waist = trousers (BOT).
  parts.push(tagPart(new THREE.CylinderGeometry(0.16, 0.19, 0.30, 8).translate(0, 0.92, 0), [0, 0, 0], 0, RG.BOT));
  // Neck + head = skin.
  parts.push(tagPart(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 6).translate(0, 1.60, 0), [0, 0, 0], 0, RG.SKIN));
  parts.push(tagPart(new THREE.SphereGeometry(0.115, 9, 7).translate(0, 1.72, 0), [0, 0, 0], 0, RG.SKIN));
  // Hair cap — a flattened dome over the crown and back of the head.
  const hair = new THREE.SphereGeometry(0.122, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.62);
  hair.scale(1.0, 0.95, 1.06); hair.translate(0, 1.735, -0.008);
  parts.push(tagPart(hair, [0, 0, 0], 0, RG.HAIR));
  // Arms = sleeves (TOP); pivot at the shoulder, contralateral to same-side leg.
  for (const s of [-1, 1]) {
    parts.push(tagPart(new THREE.CylinderGeometry(0.052, 0.045, 0.60, 6).translate(s * 0.205, 1.26, 0.01),
                       [s * 0.205, SHO_Y, 0], s * -0.55, RG.TOP));
  }
  // Legs = trousers (BOT); pivot at the hip; right (+x) swings +, left (-x) -.
  for (const s of [-1, 1]) {
    parts.push(tagPart(new THREE.CylinderGeometry(0.07, 0.058, 0.74, 6).translate(s * 0.095, 0.47, 0),
                       [s * 0.095, HIP_Y, 0], s * 1.0, RG.BOT));
    // Boot — swings with the leg.
    parts.push(tagPart(new THREE.BoxGeometry(0.1, 0.1, 0.22).translate(s * 0.095, 0.05, 0.03),
                       [s * 0.095, HIP_Y, 0], s * 1.0, RG.BOOT));
  }
  const out = mergeGeometries(parts, false);
  parts.forEach(g => g.dispose());
  out.computeVertexNormals();
  out.computeBoundingSphere();
  out.boundingSphere.radius *= 1.3;   // room for swing + bob so culling is safe
  return out;
}

// ---- Identity palettes ------------------------------------------------
// Believable range, kept in Elysium's muted register — individual people, not
// a crowd of primary colours.
const SKIN_COL = [0xf1c9a5, 0xe6b48c, 0xd29a6e, 0xb77f52, 0x9a633c, 0x7a4a2c, 0x5e3a22, 0xead0b4];
const HAIR_COL = [0x1d150f, 0x2e2018, 0x4a3324, 0x6b4a2e, 0x8a6a3e, 0xb49566, 0x8d8d8d, 0xcfc8ba, 0x3a2a1e];
const TOP_COL  = [0x8a9199, 0x9a8f7a, 0x6f8f72, 0x8a6a66, 0xb3ab93, 0x5f6f85, 0xa9774f, 0xdfe0d8, 0x707682, 0x567a6a, 0xb5543f, 0x4a5d7a];
const BOT_COL  = [0x44506a, 0x3a4256, 0x6a6052, 0x55585e, 0x7a6a52, 0x44444a, 0x5a4636, 0x3f4a44];
const BOOT_COL = [0x4a3828, 0x3a2e22, 0x5a4a3a, 0x2e2e2e, 0x6a5a48, 0x4a4a52];

// ---- Procedural gait + per-person colour ------------------------------
// The whole population animates AND recolours in ONE draw call. Per-vertex
// tags choose the gait and the region; per-instance values choose the phase,
// the pace (aMove, written each frame), a gait amplitude jitter, and the five
// palette colours. uAgg/uAggTint collapse everyone to the Eagle cluster tint.
function makeGaitUniforms() {
  return {
    uTime:    { value: 0 },
    uStride:  { value: 6.6 },    // gait cadence (rad/s)
    uSwing:   { value: 0.5 },    // max limb swing (rad) at full pace
    uBob:     { value: 0.035 },  // vertical step bob (m)
    uIdle:    { value: 0.012 },  // standing breathe (m)
    uAgg:     { value: 0 },      // 1 in Eagle aggregate mode
    uAggTint: { value: new THREE.Color(0xd8a56a) },
  };
}
// Packed attributes: aGait = (swing, bob, region) per vertex; aDyn =
// (phase, gaitAmp, move) per instance (move written each frame); aSit =
// 0 standing → 1 seated (legs fold forward, body lowers to the bench).
const GAIT_ATTRS = `
  attribute vec3 aPivot; attribute vec3 aGait; attribute vec3 aDyn; attribute float aSit;
  uniform float uTime, uStride, uSwing, uBob, uIdle;`;
const GAIT_BODY = `#include <begin_vertex>
  {
    float ph = uTime * uStride + aDyn.x;
    float mv = clamp(aDyn.z, 0.0, 1.0);
    float legMask = step(0.8, abs(aGait.x));               // 1 for legs/boots
    float sw = sin(ph) * aGait.x * mv * uSwing * aDyn.y    // walk swing
             + aSit * legMask * 1.4;                        // seated: legs fold forward
    vec3 rp = transformed - aPivot;
    float cs = cos(sw), sn = sin(sw);
    rp = vec3(rp.x, cs * rp.y - sn * rp.z, sn * rp.y + cs * rp.z);
    transformed = rp + aPivot;
    float bob  = sin(ph * 2.0) * uBob * mv * aGait.y;
    float idle = sin(uTime * 1.6 + aDyn.x) * uIdle * (1.0 - mv) * aGait.y;
    transformed.y += bob + idle - aSit * 0.33;             // lower onto the seat
  }`;

// Lit material: gait + per-region recolour.
function makeFigureMaterial(U) {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        ${GAIT_ATTRS}
        attribute vec3 aSkin; attribute vec3 aHair; attribute vec3 aTop; attribute vec3 aBottom; attribute vec3 aBoot;
        uniform float uAgg; uniform vec3 uAggTint;
        varying vec3 vBaseCol;`)
      .replace('#include <begin_vertex>', `${GAIT_BODY}
        float rg = aGait.z;
        vec3 pick = aTop;
        if (rg > 3.5) pick = aBoot;
        else if (rg > 2.5) pick = aBottom;
        else if (rg > 1.5) pick = aHair;
        else if (rg > 0.5) pick = aSkin;
        vBaseCol = mix(pick, uAggTint, uAgg);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vBaseCol;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vBaseCol;');
  };
  mat.customProgramCacheKey = () => 'elysium-figure';
  return mat;
}
// Shadow-depth material: gait only, so the cast shadow walks with the figure.
function makeFigureDepthMaterial(U) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${GAIT_ATTRS}`)
      .replace('#include <begin_vertex>', GAIT_BODY);
  };
  mat.customProgramCacheKey = () => 'elysium-figure-depth';
  return mat;
}

// ---- Destinations ---------------------------------------------------

function destinationsFor(activity, buildings) {
  switch (activity) {
    case ACTIVITY.SHOPPER:
      return buildings.filter(b => b.purpose === 'commercial' || b.purpose === 'corner-shop');
    case ACTIVITY.CIVIC_USER:
      return buildings.filter(b => b.purpose === 'civic' || b.purpose === 'landmark');
    case ACTIVITY.RESIDENT:
    case ACTIVITY.COMMUTER:
      return buildings.filter(b => b.purpose === 'residence');
    case ACTIVITY.VISITOR:
      return buildings.filter(b => b.purpose !== 'residence');
    default:
      return buildings;
  }
}

/**
 * The activity a person is engaged in at a given world time.
 *
 * Deliberately trivial for now, and deliberately SHAPED for later: the
 * signature is the interface the brief asked for, so a day/night pass can
 * make activity depend on the hour without any caller changing.
 */
export function activityFor(person, worldTime) {
  return person.activity;
}

// ---- Build ----------------------------------------------------------

export function buildPeople(scene, junctions, seed = 0x10A) {
  const net = buildPedNet(junctions);
  const rng = createRNG(seed);

  const buildings = district.buildings.filter(b => b.entrance);
  const doorNodes = [];
  for (let i = 0; i < net.nodes.length; i++) {
    if (net.nodes[i].kind === 'door') doorNodes.push(i);
  }
  const parkNodes = [];
  for (let i = 0; i < net.nodes.length; i++) {
    if (net.nodes[i].kind === 'park') parkNodes.push(i);
  }

  const doorOf = new Map();
  for (const i of doorNodes) {
    const r = net.nodes[i].ref;
    if (r && r.tag) doorOf.set(r.tag, i);
  }

  const MIX = [
    ACTIVITY.RESIDENT, ACTIVITY.RESIDENT, ACTIVITY.SHOPPER, ACTIVITY.SHOPPER,
    ACTIVITY.PARK_USER, ACTIVITY.CIVIC_USER, ACTIVITY.VISITOR, ACTIVITY.COMMUTER,
  ];

  const agents = [];
  for (let i = 0; i < POPULATION; i++) {
    const activity = rng.pick(MIX);
    const homes = buildings.filter(b => b.purpose === 'residence');
    const home = homes.length ? rng.pick(homes) : buildings[0];
    const originNode = doorOf.get(home.tag);
    const a = {
      id: 'P' + String(i + 1).padStart(3, '0'),
      activity,
      state: STATE.SPAWN,
      homeTag: home ? home.tag : null,
      origin: originNode !== undefined ? originNode : -1,
      dest: -1,
      route: null, leg: 0, t: 0,
      x: 0, z: 0, yaw: 0, speed: 0,
      dwell: 0,
      // ---- Identity: build, colouring, gait character ----
      skin: rng.pick(SKIN_COL), hair: rng.pick(HAIR_COL),
      top: rng.pick(TOP_COL), bottom: rng.pick(BOT_COL), boot: rng.pick(BOOT_COL),
      scaleH: 0.9 + rng.next() * 0.2,     // height 0.90–1.10
      scaleW: 0.92 + rng.next() * 0.18,   // build  0.92–1.10
      gaitAmp: 0.82 + rng.next() * 0.4,   // stride character 0.82–1.22
      sit: 0, seated: false, rest: null,  // dwell: sitting on a bench
      // Groups: a person may walk with the one before them.  Small and
      // occasional — 1s, 2s, the odd 3 — never a crowd.
      group: rng.next() < 0.28 ? (i > 0 ? agents[i - 1].id : null) : null,
      failures: 0,
    };
    if (a.origin >= 0) {
      a.x = net.nodes[a.origin].x;
      a.z = net.nodes[a.origin].z;
    }
    agents.push(a);
  }

  peopleState.agents = agents;
  peopleState._net = net;
  peopleState._doorNodes = doorNodes;
  peopleState._parkNodes = parkNodes;
  peopleState._buildings = buildings;
  peopleState._doorOf = doorOf;
  peopleState._rng = rng;

  // ---- Rendering: one instanced mesh for the whole population --------
  const geo = figureGeometry();

  // Per-instance inputs. aDyn packs (phase, gaitAmp, move) — move is written
  // each frame. The five identity colours are static vec3 attributes.
  const dyn = new Float32Array(POPULATION * 3);
  const cSkin = new Float32Array(POPULATION * 3), cHair = new Float32Array(POPULATION * 3);
  const cTop = new Float32Array(POPULATION * 3), cBot = new Float32Array(POPULATION * 3), cBoot = new Float32Array(POPULATION * 3);
  const tmp = new THREE.Color();
  const put = (arr, i, hex) => { tmp.setHex(hex); arr[i * 3] = tmp.r; arr[i * 3 + 1] = tmp.g; arr[i * 3 + 2] = tmp.b; };
  for (let i = 0; i < POPULATION; i++) {
    const a = agents[i];
    dyn[i * 3] = rng.next() * Math.PI * 2; dyn[i * 3 + 1] = a.gaitAmp; dyn[i * 3 + 2] = 0;
    put(cSkin, i, a.skin); put(cHair, i, a.hair); put(cTop, i, a.top); put(cBot, i, a.bottom); put(cBoot, i, a.boot);
  }
  const dynAttr = new THREE.InstancedBufferAttribute(dyn, 3);
  dynAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aDyn', dynAttr);
  geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(cSkin, 3));
  geo.setAttribute('aHair', new THREE.InstancedBufferAttribute(cHair, 3));
  geo.setAttribute('aTop', new THREE.InstancedBufferAttribute(cTop, 3));
  geo.setAttribute('aBottom', new THREE.InstancedBufferAttribute(cBot, 3));
  geo.setAttribute('aBoot', new THREE.InstancedBufferAttribute(cBoot, 3));
  const sitArr = new Float32Array(POPULATION);
  const sitAttr = new THREE.InstancedBufferAttribute(sitArr, 1);
  sitAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aSit', sitAttr);

  // Shared gait uniforms drive BOTH the lit material and the shadow-depth
  // material, so the cast shadow walks with the figure.
  const gaitU = makeGaitUniforms();
  const mat = makeFigureMaterial(gaitU);
  const depthMat = makeFigureDepthMaterial(gaitU);

  const mesh = new THREE.InstancedMesh(geo, mat, POPULATION);
  mesh.name = 'people';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  // A cast shadow is what roots a figure to the pavement.
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.customDepthMaterial = depthMat;   // animated shadow
  scene.add(mesh);
  peopleState.mesh = mesh;
  peopleState._gaitU = gaitU;
  peopleState._moveAttr = dynAttr;   // move fraction lives in aDyn.z (stride 3, +2)
  peopleState._sitAttr = sitAttr;

  // Rest spots: the benches and plaza seat-blocks already placed in the green
  // (read from their collision bodies). People sit facing the centre, so the
  // green reads as somewhere people linger, not just pass through.
  peopleState._rest = collisionRegistry.getBodies()
    .filter(b => b.type === 'bench' || b.type === 'seat')
    .map(b => {
      const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
      return { x, z, yaw: Math.atan2(-x, -z), taken: false };   // face the green's centre
    });

  for (const a of agents) assignDestination(a);
  return peopleState;
}

// ---- Routing --------------------------------------------------------

function pickDestination(a) {
  const net = peopleState._net;
  const rng = peopleState._rng;
  if (a.activity === ACTIVITY.PARK_USER) {
    a.destTag = null;
    const p = peopleState._parkNodes;
    return p.length ? rng.pick(p) : -1;
  }
  const pool = destinationsFor(a.activity, peopleState._buildings);
  if (!pool.length) return -1;
  const b = rng.pick(pool);
  const n = peopleState._doorOf.get(b.tag);
  // Remember which building this heads to, so an arrival at an enterable one
  // (café, bookstore, hall, tower) can step inside rather than loiter at the kerb.
  a.destTag = b.tag;
  return n === undefined ? -1 : n;
}

/**
 * Give an agent somewhere to be, and a way to get there.
 *
 * Every route has a fallback.  A destination that cannot be reached is
 * not walked to in a straight line and is not silently retried forever:
 * it is counted, and another destination is chosen.  After a few
 * failures the agent goes home, which is always reachable because that
 * is where it started.
 */
function assignDestination(a) {
  const net = peopleState._net;
  // Start from where the agent actually IS, not from where its previous
  // route was supposed to end.  A re-route mid-walk took the old
  // destination as the origin, so the new route began somewhere the agent
  // was not — and it then walked straight there across whatever lay
  // between.  Eighteen agents were off their own route because of this.
  const here = net.nearest(a.x, a.z, ['sidewalk', 'door', 'park']);
  for (let attempt = 0; attempt < 4; attempt++) {
    const dest = pickDestination(a);
    if (dest < 0 || dest === here) continue;
    const r = net.route(here, dest);
    if (r && r.length > 1) {
      a.route = r; a.leg = 0; a.t = 0; a.dest = dest;
      a.state = STATE.WALKING;
      return true;
    }
    a.failures++;
    peopleState.stats.routeFailures++;
  }
  // Fallback: go home.  Never teleport, never push through geometry.
  const home = peopleState._doorOf.get(a.homeTag);
  if (home !== undefined && home !== here) {
    const r = net.route(here, home);
    if (r && r.length > 1) {
      a.route = r; a.leg = 0; a.t = 0; a.dest = home;
      a.destTag = a.homeTag;        // heading home, not to the failed pick
      a.state = STATE.WALKING;
      peopleState.stats.reroutes++;
      return true;
    }
  }
  a.state = STATE.ACTIVE;
  a.dwell = 6 + peopleState._rng.next() * 10;
  return false;
}

// ---- Update ---------------------------------------------------------

// Scratch objects, allocated once.  Composing a matrix per agent per
// frame with fresh Vector3s made forty-two allocations a frame for no
// reason; at this size that is pure garbage.
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _scl = new THREE.Vector3(1, 1, 1);
const _pos = new THREE.Vector3();
const _scl2 = new THREE.Vector3(1, 1, 1);
const _hidden = new THREE.Vector3(0, -900, 0);
let _frame = 0;
let _aggregating = false;         // sticky between thresholds
const _buckets = new Map();

/**
 * Advance every agent: movement, routing, lifecycle.
 *
 * Deliberately separate from drawing.  Both representations call this and
 * nothing else touches agent state, so switching LOD cannot change where
 * anybody walks — which is the one thing a readability change must never
 * do.
 */
function stepAgents(dt, camPos, st, net) {
  let active = 0, stuck = 0;
  for (let i = 0; i < st.agents.length; i++) {
    const a = st.agents[i];
    if (Math.hypot(a.x - camPos.x, a.z - camPos.z) > SIM_RADIUS) continue;
    active++;

    if (a.state === STATE.SPAWN) a.state = STATE.WALKING;

    if (a.state === STATE.WALKING && a.route) {
      const target = net.nodes[a.route[Math.min(a.leg + 1, a.route.length - 1)]];
      const vx = target.x - a.x, vz = target.z - a.z;
      const d = Math.hypot(vx, vz);
      if (d < ARRIVE_R) {
        a.leg++;
        if (a.leg >= a.route.length - 1) { a.state = STATE.ARRIVED; a.speed = 0; }
      } else {
        a.speed = Math.min(WALK_SPEED, a.speed + ACCEL * dt);
        const ux = vx / d, uz = vz / d;
        const step = a.speed * dt;

        // Collision as a SAFETY NET, not a per-frame tax.  The pedestrian
        // network is built on pavements, doorsteps and park ground, so a
        // route is walkable by construction and this almost never changes
        // the outcome.  Running it for every agent every frame tested 42
        // agents against ~1800 bodies and cost 36 ms a frame on its own.
        if (((_frame + i) & 7) === 0) {
          const res = collisionRegistry.preventTunneling(
            a.x, a.z, ux * step * 8, uz * step * 8, 0.32, b => b.type !== 'interior');
          const moved = Math.hypot(res.x - a.x, res.z - a.z);
          if (moved < step * 8 * 0.2) {
            a.stuckFor = (a.stuckFor || 0) + dt * 8;
            if (a.stuckFor > 1.5) { stuck++; a.stuckFor = 0; assignDestination(a); }
          } else { a.stuckFor = 0; a.x = res.x; a.z = res.z; }
        } else {
          a.x += ux * step; a.z += uz * step;
        }
        // Ease the facing toward the direction of travel instead of snapping,
        // so a person rounds a corner rather than pivoting on the spot.
        const ty = Math.atan2(ux, uz);
        let dy = ty - a.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        a.yaw += dy * Math.min(1, dt * 9);
      }
    } else if (a.state === STATE.ARRIVED) {
      // Arrived at an ENTERABLE building (café, bookstore, hall, tower): step
      // inside — a short pause on the threshold, then out of sight for a
      // bounded dwell, then back out at the door to head somewhere new. This
      // is what makes the doors read as used rather than decorative.
      if (a.destTag && INTERIOR_TAGS.has(a.destTag)) {
        a.state = STATE.INSIDE;
        a.speed = 0;
        a.doorPause = 0.7 + st._rng.next() * 0.9;
        a.dwell = 14 + st._rng.next() * 26;
        a.inside = false;
      } else {
        a.state = STATE.ACTIVE;
        a.dwell = 5 + st._rng.next() * 14;
        // Park-users and visitors may find a seat near where they arrived, so
        // the green reads as a place people linger rather than pass through.
        if (!a.rest && (a.activity === ACTIVITY.PARK_USER || a.activity === ACTIVITY.VISITOR) && st._rng.next() < 0.6) {
          let best = null, bd = 16 * 16;
          for (const r of st._rest) {
            if (r.taken) continue;
            const d = (r.x - a.x) ** 2 + (r.z - a.z) ** 2;
            if (d < bd) { bd = d; best = r; }
          }
          if (best) { best.taken = true; a.rest = best; a.seated = false; a.dwell = 12 + st._rng.next() * 18; }
        }
      }
    } else if (a.state === STATE.INSIDE) {
      // Phase 1: stand at the door a beat. Phase 2: hidden inside, dwelling.
      a.speed = 0;
      if (a.doorPause > 0) {
        a.doorPause -= dt;
        if (a.doorPause <= 0) a.inside = true;        // crossed the threshold
      } else {
        a.dwell -= dt;
        if (a.dwell <= 0) { a.inside = false; a.state = STATE.DEPARTING; }
      }
    } else if (a.state === STATE.ACTIVE) {
      if (a.rest && !a.seated) {
        // Walk the last few metres onto the seat, then sit.
        const vx = a.rest.x - a.x, vz = a.rest.z - a.z, d = Math.hypot(vx, vz);
        if (d < 0.35) {
          a.seated = true; a.x = a.rest.x; a.z = a.rest.z; a.speed = 0; a.yaw = a.rest.yaw;
        } else {
          a.speed = Math.min(WALK_SPEED * 0.7, a.speed + ACCEL * dt);
          const s = a.speed * dt; a.x += (vx / d) * s; a.z += (vz / d) * s;
          const ty = Math.atan2(vx, vz); let dy = ty - a.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
          a.yaw += dy * Math.min(1, dt * 9);
        }
      } else {
        a.speed = 0;
      }
      a.dwell -= dt;
      if (a.dwell <= 0) a.state = STATE.DEPARTING;
    } else if (a.state === STATE.DEPARTING) {
      if (a.rest) { a.rest.taken = false; a.rest = null; }
      a.seated = false;
      a.origin = a.dest;
      assignDestination(a);
    }
  }
  st.stats.active = active;
  st.stats.stuck = stuck;
}

export function updatePeople(dt, camPos) {
  const st = peopleState;
  if (!st.enabled || !st.mesh || !st.agents.length) return;
  const net = st._net;
  const m = _m, q = _q, up = _up, scl = _scl, hidden = _hidden;
  _frame++;
  // Advance the shared gait clock (drives the limb swing + body bob).
  if (st._gaitU) st._gaitU.uTime.value += dt;

  // Which representation?  Decided from camera ALTITUDE, once per frame,
  // for the whole population — never per agent, so an individual and the
  // group containing it can never be drawn at the same time.
  if (_aggregating) { if (camPos.y < AGG_OFF) _aggregating = false; }
  else { if (camPos.y > AGG_ON) _aggregating = true; }
  st.stats.mode = _aggregating ? 'aggregate' : 'individual';

  // The simulation runs identically either way.
  stepAgents(dt, camPos, st, net);

  let drawn = 0;

  // ---- Aggregate: one instance per GROUP of people -------------------
  if (_aggregating) {
    _buckets.clear();
    for (const a of st.agents) {
      if (Math.hypot(a.x - camPos.x, a.z - camPos.z) > AGG_DRAW_RADIUS) continue;
      const k = Math.round(a.x / AGG_BUCKET) + ':' + Math.round(a.z / AGG_BUCKET);
      let b = _buckets.get(k);
      if (!b) { b = { x: 0, z: 0, n: 0 }; _buckets.set(k, b); }
      b.x += a.x; b.z += a.z; b.n++;
    }
    // Scale to hold a readable size on screen, with a little more weight
    // for a group than for one person.
    // Target ~15 px rather than ~8.  At 7-10 px, correctly tinted and
    // correctly placed, the markers were still findable only if you knew
    // to look — measured, then checked against the render.  Above 120 m
    // nothing else in frame is at human scale either, so an enlarged
    // silhouette reads as "people here" rather than misstating a size the
    // viewer can compare against anything.
    const base = Math.max(2.5, Math.min(10.0, camPos.y / 52));
    let i = 0;
    for (const b of _buckets.values()) {
      if (i >= st.agents.length) break;
      const k = base * (1 + 0.16 * Math.min(6, b.n - 1));
      _pos.set(b.x / b.n, 0, b.z / b.n);
      q.setFromAxisAngle(up, 0);
      _scl2.set(k, k, k);
      m.compose(_pos, q, _scl2);
      st.mesh.setMatrixAt(i, m);
      i++; drawn++;
    }
    for (; i < st.agents.length; i++) { m.compose(hidden, q, scl); st.mesh.setMatrixAt(i, m); }

    // Collapse everyone to the Eagle cluster tint via the shader uniform —
    // no per-instance colour buffer to rewrite.
    st._gaitU.uAgg.value = 1;
    // Per-agent placement flags are stale now; clear them so the switch
    // back to individuals rewrites every matrix rather than trusting a
    // cached "already placed".
    for (const a of st.agents) { a._placed = false; a._hidden = false; }
    // Aggregate clusters are static markers, not walkers — freeze the gait.
    if (st._moveAttr) {
      const d = st._moveAttr.array;
      for (let k = 0; k < st.agents.length; k++) d[k * 3 + 2] = 0;   // freeze gait (keep phase/amp)
      st._moveAttr.needsUpdate = true;
    }
    if (st._sitAttr) { st._sitAttr.array.fill(0); st._sitAttr.needsUpdate = true; }   // clusters stand
    st.mesh.instanceMatrix.needsUpdate = true;
    st.stats.drawn = drawn;
    st.stats.clusters = _buckets.size;
    return;
  }

  // ---- Individual: one instance per person ---------------------------
  st.stats.clusters = 0;
  st._gaitU.uAgg.value = 0;               // per-person colours, not the tint
  for (let i = 0; i < st.agents.length; i++) {
    const a = st.agents[i];
    const far = Math.hypot(a.x - camPos.x, a.z - camPos.z);
    if (far < DRAW_RADIUS && !a.inside) {
      q.setFromAxisAngle(up, a.yaw);
      _pos.set(a.x, 0, a.z);
      _scl2.set(a.scaleW, a.scaleH, a.scaleW);   // per-person build + height
      m.compose(_pos, q, _scl2);
      st.mesh.setMatrixAt(i, m);
      // Drive this agent's gait by its actual pace (0 standing → 1 at speed).
      if (st._moveAttr) st._moveAttr.array[i * 3 + 2] = Math.min(1, a.speed / WALK_SPEED);
      // Ease the seated pose in/out.
      a.sit += ((a.seated ? 1 : 0) - a.sit) * Math.min(1, dt * 4);
      if (st._sitAttr) st._sitAttr.array[i] = a.sit;
      a._placed = true; a._hidden = false;
      drawn++;
    } else if (!a._hidden) {
      m.compose(hidden, q, scl);
      st.mesh.setMatrixAt(i, m);
      if (st._moveAttr) st._moveAttr.array[i * 3 + 2] = 0;
      a._hidden = true; a._placed = false;
    }
  }
  st.mesh.instanceMatrix.needsUpdate = true;
  if (st._moveAttr) st._moveAttr.needsUpdate = true;
  if (st._sitAttr) st._sitAttr.needsUpdate = true;
  st.stats.drawn = drawn;
}

/** Diagnostic snapshot for qa/human-presence.cjs. */
export function peopleSummary() {
  const st = peopleState;
  const byActivity = {}, byState = {};
  for (const a of st.agents) {
    byActivity[a.activity] = (byActivity[a.activity] || 0) + 1;
    byState[a.state] = (byState[a.state] || 0) + 1;
  }
  return {
    population: st.agents.length,
    active: st.stats.active,
    drawn: st.stats.drawn,
    routeFailures: st.stats.routeFailures,
    reroutes: st.stats.reroutes,
    stuck: st.stats.stuck,
    byActivity, byState,
    net: st._net ? st._net.stats : null,
    agents: st.agents.map(a => ({
      id: a.id, activity: a.activity, state: a.state,
      x: +a.x.toFixed(2), z: +a.z.toFixed(2),
      origin: a.origin, dest: a.dest,
      routeLen: a.route ? a.route.length : 0,
      failures: a.failures,
    })),
  };
}
