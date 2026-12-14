import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene } from '../scene.js';
import { district, reserveGround } from './district.js';
import { TOWN } from '../config.js';
import { collisionRegistry } from './collision.js';

// ============================================================
// ELYSIUM — SIGNAGE & WAYFINDING
//
// Findability is Elysium's product, not decoration: a sender gives an address
// ("Meridian Cut, Door 3") and the world must let the recipient CONFIRM they
// have arrived. So every enterable place carries three diegetic things —
//
//   FASCIA   the place's name across the frontage, lit, read head-on.
//   BLADE    a sign projecting from the wall with the place's EMBLEM, read
//            down the street at an angle before you can read any text.
//   PLAQUE   a door address — "MERIDIAN CUT · Door 3" — the literal key a
//            message will reference.
//
// No minimap, no HUD pins: orientation lives in the world as craft. Signs are
// their own small textured meshes (a handful of extra draw calls), self-lit
// via an emissive map so they read in daylight and at dusk alike.
// ============================================================

// Door addresses are deliberate, memorable numbers — the thing a sender says.
const SIGNS = [
  { tag: 'b@12.3,-40.7',  name: 'Meridian Books',  short: 'BOOKS', glyph: 'book',  door: 3, ink: '#f3ead3', accent: '#c9a24a', signY: 4.15, board: '#2c3a46' },
  { tag: 'b@-12.1,-40.9', name: 'The Hollow Bean',  short: 'CAFÉ',  glyph: 'cup',   door: 5, ink: '#fbf2dd', accent: '#d7a85a', signY: 4.15, board: '#55402e' },
  { tag: 'b@-44.5,-8.5',  name: 'Community Hall',   short: 'HALL',  glyph: 'civic', door: 1, ink: '#f5efe0', accent: '#b7913f', signY: 4.35, board: '#3b4a3f' },
  { tag: 'b@42.6,-10.4',  name: 'Meridian Spire',   short: 'SPIRE', glyph: 'tower', door: 7, ink: '#eef2f6', accent: '#9fb2bf', signY: 4.55, board: '#2f3b44' },
];
const SETTLEMENT = 'Meridian Cut';

// ---- Emblems (drawn, so they render anywhere) ------------------------------
function glyphBook(c, x, y, s, col) {
  c.save(); c.translate(x, y); c.lineWidth = s * 0.05; c.strokeStyle = col; c.fillStyle = col;
  // two covers meeting at a spine, pages fanned
  c.beginPath();
  c.moveTo(-s * 0.9, -s * 0.55); c.lineTo(-0.06 * s, -s * 0.7); c.lineTo(-0.06 * s, s * 0.6); c.lineTo(-s * 0.9, s * 0.45); c.closePath();
  c.moveTo(s * 0.9, -s * 0.55); c.lineTo(0.06 * s, -s * 0.7); c.lineTo(0.06 * s, s * 0.6); c.lineTo(s * 0.9, s * 0.45); c.closePath();
  c.stroke();
  c.globalAlpha = 0.35;
  for (let i = 1; i <= 3; i++) { c.beginPath(); c.moveTo(-s * (0.78 - i * 0.16), -s * (0.45 - i * 0.03)); c.lineTo(-s * 0.14, -s * (0.52 - i * 0.03)); c.stroke(); c.beginPath(); c.moveTo(s * (0.78 - i * 0.16), -s * (0.45 - i * 0.03)); c.lineTo(s * 0.14, -s * (0.52 - i * 0.03)); c.stroke(); }
  c.restore();
}
function glyphCup(c, x, y, s, col) {
  c.save(); c.translate(x, y); c.lineWidth = s * 0.06; c.strokeStyle = col; c.fillStyle = col;
  // steam
  c.globalAlpha = 0.5;
  for (const sx of [-s * 0.3, 0, s * 0.3]) { c.beginPath(); c.moveTo(sx, -s * 0.5); c.bezierCurveTo(sx + s * 0.18, -s * 0.7, sx - s * 0.18, -s * 0.85, sx, -s * 1.05); c.stroke(); }
  c.globalAlpha = 1;
  // cup body
  c.beginPath(); c.moveTo(-s * 0.55, -s * 0.2); c.lineTo(s * 0.5, -s * 0.2); c.lineTo(s * 0.34, s * 0.55); c.lineTo(-s * 0.39, s * 0.55); c.closePath(); c.stroke();
  // handle
  c.beginPath(); c.arc(s * 0.6, s * 0.1, s * 0.26, -Math.PI * 0.6, Math.PI * 0.6); c.stroke();
  // saucer
  c.beginPath(); c.ellipse(0, s * 0.72, s * 0.7, s * 0.14, 0, 0, Math.PI * 2); c.stroke();
  c.restore();
}
function glyphCivic(c, x, y, s, col) {
  c.save(); c.translate(x, y); c.lineWidth = s * 0.05; c.strokeStyle = col; c.fillStyle = col;
  // pediment
  c.beginPath(); c.moveTo(-s * 0.95, -s * 0.3); c.lineTo(0, -s * 0.75); c.lineTo(s * 0.95, -s * 0.3); c.closePath(); c.stroke();
  // architrave
  c.strokeRect(-s * 0.85, -s * 0.28, s * 1.7, s * 0.14);
  // columns
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * s * 0.34, -s * 0.1); c.lineTo(i * s * 0.34, s * 0.6); c.stroke(); }
  // base
  c.strokeRect(-s * 0.9, s * 0.6, s * 1.8, s * 0.12);
  c.restore();
}
function glyphTower(c, x, y, s, col) {
  c.save(); c.translate(x, y); c.lineWidth = s * 0.055; c.strokeStyle = col; c.fillStyle = col;
  // tapered tower with setbacks
  c.beginPath(); c.moveTo(-s * 0.4, s * 0.8); c.lineTo(-s * 0.3, -s * 0.2); c.lineTo(-s * 0.18, -s * 0.55); c.lineTo(s * 0.18, -s * 0.55); c.lineTo(s * 0.3, -s * 0.2); c.lineTo(s * 0.4, s * 0.8); c.closePath(); c.stroke();
  // mast + light
  c.beginPath(); c.moveTo(0, -s * 0.55); c.lineTo(0, -s * 0.9); c.stroke();
  c.beginPath(); c.arc(0, -s * 0.98, s * 0.09, 0, Math.PI * 2); c.fill();
  // window rows
  c.globalAlpha = 0.4;
  for (let r = 0; r < 4; r++) { const yy = -s * 0.1 + r * s * 0.22, w = s * (0.22 + r * 0.03); c.beginPath(); c.moveTo(-w, yy); c.lineTo(w, yy); c.stroke(); }
  c.restore();
}
const GLYPHS = { book: glyphBook, cup: glyphCup, civic: glyphCivic, tower: glyphTower };

// ---- Canvas helpers --------------------------------------------------------
function cv(w, h) { const el = document.createElement('canvas'); el.width = w; el.height = h; return el; }
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function fasciaCanvas(s) {
  const W = 1024, H = 216, el = cv(W, H), c = el.getContext('2d');
  // painted board
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, shade(s.board, 12)); g.addColorStop(1, shade(s.board, -14));
  c.fillStyle = g; roundRect(c, 6, 6, W - 12, H - 12, 16); c.fill();
  // inner keyline
  c.strokeStyle = s.accent; c.lineWidth = 3; roundRect(c, 20, 20, W - 40, H - 40, 10); c.stroke();
  // emblem at left
  c.save(); c.translate(120, H / 2); GLYPHS[s.glyph](c, 0, 0, 62, s.accent); c.restore();
  // name
  c.fillStyle = s.ink; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `600 ${H * 0.42}px Georgia, 'Times New Roman', serif`;
  c.fillText(s.name, (W + 150) / 2, H / 2 + 4);
  return el;
}
function bladeCanvas(s) {
  const W = 300, H = 380, el = cv(W, H), c = el.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, shade(s.board, 14)); g.addColorStop(1, shade(s.board, -16));
  c.fillStyle = g; roundRect(c, 8, 8, W - 16, H - 16, 18); c.fill();
  c.strokeStyle = s.accent; c.lineWidth = 4; roundRect(c, 22, 22, W - 44, H - 44, 12); c.stroke();
  c.save(); c.translate(W / 2, H * 0.40); GLYPHS[s.glyph](c, 0, 0, 92, s.ink); c.restore();
  c.fillStyle = s.accent; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${W * 0.17}px Arial, sans-serif`;
  c.fillText(s.short, W / 2, H * 0.80);
  return el;
}
function plaqueCanvas(s) {
  const W = 512, H = 236, el = cv(W, H), c = el.getContext('2d');
  // brushed metal
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d7d2c6'); g.addColorStop(0.5, '#c3bdae'); g.addColorStop(1, '#aaa394');
  c.fillStyle = g; roundRect(c, 4, 4, W - 8, H - 8, 14); c.fill();
  c.strokeStyle = '#8c846f'; c.lineWidth = 3; roundRect(c, 16, 16, W - 32, H - 32, 8); c.stroke();
  c.fillStyle = '#4a4436'; c.textAlign = 'center';
  c.font = `600 ${H * 0.16}px Arial, sans-serif`; c.textBaseline = 'top';
  c.fillText(SETTLEMENT.toUpperCase(), W / 2, 34); c.save();
  c.strokeStyle = '#8c846f'; c.lineWidth = 2; c.beginPath(); c.moveTo(W * 0.3, 78); c.lineTo(W * 0.7, 78); c.stroke(); c.restore();
  c.fillStyle = '#2f2a20'; c.font = `700 ${H * 0.30}px Georgia, serif`; c.textBaseline = 'middle';
  c.fillText('Door ' + s.door, W / 2, H * 0.56);
  c.fillStyle = '#5a5241'; c.font = `500 ${H * 0.12}px Georgia, serif`; c.textBaseline = 'bottom';
  c.fillText(s.name, W / 2, H - 26);
  return el;
}

function shade(hex, amt) {
  const h = hex.replace('#', '').slice(0, 6);
  let r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  r = Math.max(0, Math.min(255, r + amt)); g = Math.max(0, Math.min(255, g + amt)); b = Math.max(0, Math.min(255, b + amt));
  return `rgb(${r},${g},${b})`;
}

function signPlane(canvas, w, h, { emissive = 0.6, double = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8; tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive,
    roughness: 0.55, metalness: 0.0, side: double ? THREE.DoubleSide : THREE.FrontSide, transparent: true,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

// ---- Build -----------------------------------------------------------------
export function buildSignage() {
  const group = new THREE.Group();
  group.name = 'signage';
  const byTag = new Map((district.buildings || []).map(b => [b.tag, b]));
  const placed = [];

  for (const s of SIGNS) {
    const b = byTag.get(s.tag);
    if (!b) continue;
    const e = b.entrance;
    placed.push({ s, x: e.x, z: e.z });
    const n = new THREE.Vector2(e.dx, e.dz).normalize();   // outward normal
    const t = new THREE.Vector2(-n.y, n.x);                 // along the facade
    const half = Math.abs(n.x) > Math.abs(n.y) ? b.w / 2 : b.d / 2;
    // façade surface point at the door's lateral position
    const fx = Math.abs(n.x) > Math.abs(n.y) ? b.cx + n.x * half : e.x;
    const fz = Math.abs(n.x) > Math.abs(n.y) ? e.z : b.cz + n.y * half;
    const faceRot = Math.atan2(n.x, n.y);
    const bladeRot = Math.atan2(t.x, t.y);

    // FASCIA — name across the frontage.
    {
      const m = signPlane(fasciaCanvas(s), 3.9, 0.82, { emissive: 0.62 });
      m.position.set(fx + n.x * 0.1, s.signY, fz + n.y * 0.1);
      m.rotation.y = faceRot;
      // dark reveal board just behind for depth
      const back = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.0, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.8 }));
      back.position.set(fx + n.x * 0.04, s.signY, fz + n.y * 0.04); back.rotation.y = faceRot;
      group.add(back, m);
    }

    // BLADE — emblem projecting into the street past the awning, double-sided.
    {
      const proj = 1.35, by = s.signY - 0.15;
      const m = signPlane(bladeCanvas(s), 0.9, 1.12, { emissive: 0.72, double: true });
      m.position.set(fx + n.x * proj, by, fz + n.y * proj);
      m.rotation.y = bladeRot;
      // bracket arm + top bar
      const arm = new THREE.Mesh(new THREE.BoxGeometry(proj + 0.1, 0.06, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x3a3a3a, metalness: 0.6, roughness: 0.5 }));
      arm.position.set(fx + n.x * (proj / 2), by + 0.63, fz + n.y * (proj / 2)); arm.rotation.y = faceRot;
      group.add(arm, m);
    }

    // PLAQUE — the door address, at eye level on the pier beside the door,
    // kept at the front plane so the recessed shopfront doesn't hide it.
    {
      const off = 1.45;
      const m = signPlane(plaqueCanvas(s), 0.72, 0.33, { emissive: 0.4 });
      m.position.set(fx + n.x * 0.14 + t.x * off, 1.72, fz + n.y * 0.14 + t.y * off);
      m.rotation.y = faceRot;
      group.add(m);
    }
  }

  buildWayfinding(group, placed);

  scene.add(group);
  return group;
}


// ============================================================
// STREET WAYFINDING — fingerposts, street-name plates, and the
// settlement directory. This is the spatial address system made
// visible at street level: the same "Meridian Cut · Door N" a sender
// speaks is what the street points you toward. No minimap, no HUD —
// orientation stays in the world.
//
// Draw-call budget: every plank, plate and pole of a fingerpost is
// baked into ONE canvas atlas and merged into ONE mesh (1 draw call
// per post); the directory billboard is likewise 1.
// ============================================================

function normAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

const M = (rotY, x, y, z) => new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z);

function mapUV(geo, u0, v0, u1, v1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  return geo;
}
function plankPlane(w, h, region, m) {
  const g = new THREE.PlaneGeometry(w, h);
  mapUV(g, region[0], region[1], region[2], region[3]);
  g.applyMatrix4(m);
  return g;
}
/** Box with every face sampling the flat center of a swatch region. */
function swatchBox(w, h, d, region, m) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const cu = (region[0] + region[2]) / 2, cvv = (region[1] + region[3]) / 2;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, cu, cvv);
  g.applyMatrix4(m);
  return g;
}
function steelSwatch(c, x0, y0) {
  const g = c.createLinearGradient(0, y0, 0, y0 + 64);
  g.addColorStop(0, '#4a4f54'); g.addColorStop(1, '#2b2f33');
  c.fillStyle = g; c.fillRect(x0, y0, 128, 64);
}
function signMaterial(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8; tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.48,
    roughness: 0.6, metalness: 0.12, alphaTest: 0.35,
  });
}

// ---- Fingerpost canvases ---------------------------------------------------
/** Pointed plank, 1024x128 strip at (x0,y0). Shape mirrors for the back face;
 *  text is laid out per-side so it is never mirror-written. */
function drawPlank(c, x0, y0, a, tipLeft) {
  const s = a.s;
  c.save(); c.translate(x0, y0);
  if (tipLeft) { c.translate(1024, 0); c.scale(-1, 1); }
  c.beginPath();
  c.moveTo(26, 10); c.lineTo(872, 10); c.lineTo(1008, 64); c.lineTo(872, 118); c.lineTo(26, 118);
  c.arcTo(8, 118, 8, 100, 16); c.lineTo(8, 28); c.arcTo(8, 10, 26, 10, 16);
  c.closePath();
  const g = c.createLinearGradient(0, 10, 0, 118);
  g.addColorStop(0, shade(s.board, 14)); g.addColorStop(1, shade(s.board, -16));
  c.fillStyle = g; c.fill();
  c.strokeStyle = s.accent; c.lineWidth = 3;
  c.beginPath();
  c.moveTo(34, 22); c.lineTo(860, 22); c.lineTo(978, 64); c.lineTo(860, 106); c.lineTo(34, 106);
  c.lineTo(22, 94); c.lineTo(22, 34); c.closePath(); c.stroke();
  c.restore();
  c.save(); c.translate(x0, y0);
  const gx = tipLeft ? 952 : 72;
  GLYPHS[s.glyph](c, gx, 64, 28, s.accent);
  c.textBaseline = 'middle';
  c.fillStyle = s.ink;
  c.font = "600 48px Georgia, 'Times New Roman', serif";
  c.textAlign = tipLeft ? 'right' : 'left';
  c.fillText(s.name, tipLeft ? 898 : 126, 62);
  c.fillStyle = s.accent;
  c.font = '700 34px Arial, sans-serif';
  c.textAlign = tipLeft ? 'left' : 'right';
  c.fillText('DOOR ' + s.door + ' · ' + a.dist + 'm', tipLeft ? 132 : 892, 64);
  c.restore();
}
function drawStreetPlate(c, x0, y0, name) {
  const g = c.createLinearGradient(0, y0, 0, y0 + 96);
  g.addColorStop(0, '#30403a'); g.addColorStop(1, '#1f2b27');
  c.fillStyle = g; roundRect(c, x0 + 4, y0 + 4, 504, 88, 10); c.fill();
  c.strokeStyle = '#c9b57a'; c.lineWidth = 2.5; roundRect(c, x0 + 12, y0 + 12, 488, 72, 6); c.stroke();
  c.fillStyle = '#f0ead6'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '600 44px Arial, sans-serif';
  c.fillText(name.toUpperCase(), x0 + 256, y0 + 51);
}

// ---- Fingerpost ------------------------------------------------------------
function buildFingerpost(group, px, pz, streets, dests) {
  // If the corner already holds a lamp or bench, slide to the nearest clear spot.
  const cand = [[0, 0], [0.9, 0], [0, 0.9], [-0.9, 0], [0, -0.9], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9]];
  for (const [ox, oz] of cand) {
    if (collisionRegistry.query(px + ox, pz + oz, 0.55).length === 0) { px += ox; pz += oz; break; }
  }

  const arms = dests
    .map(d => ({
      s: d.s,
      dist: Math.max(5, Math.round(Math.hypot(d.x - px, d.z - pz) / 5) * 5),
      theta: Math.atan2(d.x - px, d.z - pz),
    }))
    .sort((a, b) => b.dist - a.dist);   // farthest on top

  const W = 1024, H = 1280;
  const atlas = cv(W, H), c = atlas.getContext('2d');
  arms.forEach((a, i) => {
    drawPlank(c, 0, i * 256, a, false);
    drawPlank(c, 0, i * 256 + 128, a, true);
  });
  drawStreetPlate(c, 0, 1024, streets[0]);
  drawStreetPlate(c, 512, 1024, streets[1]);
  steelSwatch(c, 0, 1128);
  const R = (x0, y0, x1, y1) => [x0 / W, 1 - y1 / H, x1 / W, 1 - y0 / H];

  const geos = [];
  geos.push(swatchBox(0.13, 3.6, 0.13, R(8, 1136, 120, 1184), M(0, px, 1.8, pz)));

  const LEN = 1.75, HGT = 0.22, GAP = 0.10, OFF = 0.012;
  arms.forEach((a, i) => {
    const y = 2.12 + i * 0.3;
    const rot = a.theta - Math.PI / 2;            // local +X points at the destination
    const cx2 = px + Math.sin(a.theta) * (GAP + LEN / 2);
    const cz2 = pz + Math.cos(a.theta) * (GAP + LEN / 2);
    const nx = Math.sin(rot), nz = Math.cos(rot);
    geos.push(plankPlane(LEN, HGT, R(0, i * 256, 1024, i * 256 + 128), M(rot, cx2 + nx * OFF, y, cz2 + nz * OFF)));
    geos.push(plankPlane(LEN, HGT, R(0, i * 256 + 128, 1024, i * 256 + 256), M(rot + Math.PI, cx2 - nx * OFF, y, cz2 - nz * OFF)));
  });

  // Street-name plates at the top: NS street plate runs along Z, EW along X.
  [{ name: streets[0], rot: Math.PI / 2, y: 3.2 }, { name: streets[1], rot: 0, y: 3.42 }].forEach((p2, j) => {
    const reg = R(j * 512, 1024, j * 512 + 512, 1120);
    const nx = Math.sin(p2.rot), nz = Math.cos(p2.rot);
    geos.push(plankPlane(1.06, 0.2, reg, M(p2.rot, px + nx * 0.085, p2.y, pz + nz * 0.085)));
    geos.push(plankPlane(1.06, 0.2, reg, M(p2.rot + Math.PI, px - nx * 0.085, p2.y, pz - nz * 0.085)));
  });

  const mesh = new THREE.Mesh(mergeGeometries(geos, false), signMaterial(atlas));
  mesh.name = 'fingerpost';
  group.add(mesh);

  collisionRegistry.registerBody({
    minX: px - 0.18, maxX: px + 0.18, minY: 0, maxY: 3.6,
    minZ: pz - 0.18, maxZ: pz + 0.18,
    type: 'sign', tag: `fingerpost@${px.toFixed(1)},${pz.toFixed(1)}`,
  });
  reserveGround(px, pz, 1.0);
}

// ---- Settlement directory board --------------------------------------------
function buildDirectory(group, bx, bz, facing, here, dests) {
  const W = 1024, H = 1024;
  const atlas = cv(W, H), c = atlas.getContext('2d');

  // Front panel art (0..560)
  const pg = c.createLinearGradient(0, 0, 0, 560);
  pg.addColorStop(0, shade('#2c3a46', 10)); pg.addColorStop(1, shade('#2c3a46', -14));
  c.fillStyle = pg; roundRect(c, 4, 4, 1016, 552, 18); c.fill();
  c.strokeStyle = '#c9a24a'; c.lineWidth = 4; roundRect(c, 18, 18, 988, 524, 12); c.stroke();
  c.fillStyle = '#f3ead3'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = "700 72px Georgia, 'Times New Roman', serif";
  c.fillText('MERIDIAN CUT', 512, 78);
  c.fillStyle = '#c9a24a'; c.font = '600 25px Arial, sans-serif';
  c.fillText('·  S E T T L E M E N T   D I R E C T O R Y  ·', 512, 130);
  c.strokeStyle = 'rgba(201,162,74,0.55)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(80, 158); c.lineTo(944, 158); c.stroke();

  const rows = dests.slice().sort((a, b) => a.s.door - b.s.door);
  rows.forEach((d, i) => {
    const y = 200 + i * 78;
    if (i % 2 === 0) { c.fillStyle = 'rgba(255,255,255,0.045)'; roundRect(c, 44, y - 32, 936, 64, 8); c.fill(); }
    // Bearing ring: arrow "up" = walking forward past the board.
    const delta = normAngle(Math.atan2(d.x - bx, d.z - bz) - facing - Math.PI);
    c.save(); c.translate(104, y);
    c.strokeStyle = '#c9a24a'; c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, 25, 0, Math.PI * 2); c.stroke();
    c.rotate(delta);
    c.fillStyle = '#f3ead3';
    c.beginPath(); c.moveTo(0, -16); c.lineTo(9.5, 8); c.lineTo(0, 2.5); c.lineTo(-9.5, 8); c.closePath(); c.fill();
    c.restore();
    GLYPHS[d.s.glyph](c, 192, y, 24, '#c9a24a');
    c.fillStyle = '#f3ead3'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.font = "600 42px Georgia, 'Times New Roman', serif";
    c.fillText(d.s.name, 248, y + 2);
    c.textAlign = 'right'; c.fillStyle = '#c9a24a'; c.font = '700 34px Arial, sans-serif';
    c.fillText('DOOR ' + d.s.door, 952, y + 2);
  });
  c.textAlign = 'center'; c.fillStyle = 'rgba(243,234,211,0.8)'; c.font = '500 24px Arial, sans-serif';
  c.fillText('YOU ARE HERE  —  ' + here.toUpperCase(), 512, 516);

  // Back art (564..876): quiet board, settlement wordmark.
  const bg = c.createLinearGradient(0, 564, 0, 876);
  bg.addColorStop(0, shade('#24303a', 8)); bg.addColorStop(1, shade('#24303a', -10));
  c.fillStyle = bg; roundRect(c, 4, 564, 1016, 312, 14); c.fill();
  c.strokeStyle = 'rgba(201,162,74,0.6)'; c.lineWidth = 3; roundRect(c, 20, 580, 984, 280, 10); c.stroke();
  c.fillStyle = 'rgba(243,234,211,0.85)'; c.font = "700 64px Georgia, 'Times New Roman', serif";
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('MERIDIAN CUT', 512, 700);
  c.fillStyle = 'rgba(201,162,74,0.8)'; c.font = '600 24px Arial, sans-serif';
  c.fillText('O R I N   H O L L O W', 512, 762);
  steelSwatch(c, 0, 900);

  const R = (x0, y0, x1, y1) => [x0 / W, 1 - y1 / H, x1 / W, 1 - y0 / H];
  const place = (lx, ly, lz, extraRot = 0) =>
    new THREE.Matrix4().makeTranslation(bx, 0, bz)
      .multiply(new THREE.Matrix4().makeRotationY(facing))
      .multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz))
      .multiply(new THREE.Matrix4().makeRotationY(extraRot));

  const swatch = R(8, 908, 120, 956);
  const geos = [];
  geos.push(swatchBox(4.24, 2.34, 0.06, swatch, place(0, 2.15, 0)));             // steel rim core
  geos.push(plankPlane(4.2, 2.3, R(0, 0, 1024, 560), place(0, 2.15, 0.035)));    // front
  geos.push(plankPlane(4.2, 2.3, R(0, 564, 1024, 876), place(0, 2.15, -0.035, Math.PI))); // back
  geos.push(swatchBox(0.16, 2.35, 0.12, swatch, place(-1.72, 1.18, -0.09)));     // legs
  geos.push(swatchBox(0.16, 2.35, 0.12, swatch, place(1.72, 1.18, -0.09)));
  geos.push(swatchBox(4.36, 0.1, 0.14, swatch, place(0, 3.36, -0.03)));          // cap bar

  const mesh = new THREE.Mesh(mergeGeometries(geos, false), signMaterial(atlas));
  mesh.name = 'settlement-directory';
  group.add(mesh);

  const tx = Math.cos(facing), tz = -Math.sin(facing);
  const nx = Math.sin(facing), nz = Math.cos(facing);
  const hx = 2.12 * Math.abs(tx) + 0.2 * Math.abs(nx);
  const hz = 2.12 * Math.abs(tz) + 0.2 * Math.abs(nz);
  collisionRegistry.registerBody({
    minX: bx - hx, maxX: bx + hx, minY: 0, maxY: 3.45,
    minZ: bz - hz, maxZ: bz + hz,
    type: 'sign', tag: `directory@${bx.toFixed(1)},${bz.toFixed(1)}`,
  });
  reserveGround(bx, bz, 2.6);
}

// ---- Placement ---------------------------------------------------------------
function buildWayfinding(group, placed) {
  if (!placed.length) return;
  const { blocksX, blocksZ, blockW, blockD, roadW, sidewalkW } = TOWN;
  const edgeW = roadW + sidewalkW * 2;
  const totalX = blocksX * blockW + (blocksX - 1) * edgeW;
  const totalZ = blocksZ * blockD + (blocksZ - 1) * edgeW;
  const nsX = [], ewZ = [];
  for (let x = 0; x < blocksX - 1; x++) nsX.push(-totalX / 2 + (x + 1) * blockW + x * edgeW + roadW / 2 + sidewalkW);
  for (let z = 0; z < blocksZ - 1; z++) ewZ.push(-totalZ / 2 + (z + 1) * blockD + z * edgeW + roadW / 2 + sidewalkW);
  const NS_NAMES = ['Fernway', 'Lantern Row'];
  const EW_NAMES = ['Cinder Walk', 'Harvest Walk'];
  const corner = roadW / 2 + sidewalkW / 2;   // center of the corner sidewalk patch

  // Fingerposts on the two Cinder Walk intersections: one on the arrival
  // corner by the walk spawn, one across town covering the far pair.
  buildFingerpost(group, nsX[0] + corner, ewZ[0] + corner, [NS_NAMES[0], EW_NAMES[0]], placed);
  buildFingerpost(group, nsX[1] - corner, ewZ[0] + corner, [NS_NAMES[1], EW_NAMES[0]], placed);

  // Settlement directory on the corner lawn diagonally across from the
  // arrival corner, angled to face the intersection and the spawn.
  const bx = nsX[0] - (roadW / 2 + sidewalkW + 2.2);
  const bz = ewZ[0] - (roadW / 2 + sidewalkW + 2.2);
  const facing = Math.atan2(nsX[0] - bx, ewZ[0] - bz);
  buildDirectory(group, bx, bz, facing, NS_NAMES[0] + ' × ' + EW_NAMES[0], placed);
}

