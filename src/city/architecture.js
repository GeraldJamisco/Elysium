import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ============================================================
// VERIDIAN CAP — ARCHITECTURAL SYSTEM (Phase 5A/5B)
//
// One language, four families.  Every building in the settlement
// is assembled from the same parts in the same order:
//
//     PLINTH  — the ground floor, expressed in a cooler cast
//               stone, always taller than the floors above it.
//     BODY    — repeating floors on a fixed structural bay.
//               Piers run full height and project; window bays
//               sit recessed between them.  The recess is real
//               geometry, not a painted rectangle, so it casts
//               its own reveal shadow at every hour.
//     CROWN   — a parapet, cornice or setback that stops the
//               building against the sky.
//
// The families differ in bay width, floor height, window
// proportion, crown and entrance treatment — never in grammar.
// That is what keeps sixty buildings reading as one town.
//
// PERFORMANCE MODEL
// Nothing here creates a mesh.  Every part is pushed into a
// shared accumulator as a transformed geometry with its colour
// baked into vertex colours.  At the end of worldbuilding the
// whole settlement is merged into FOUR meshes — opaque, glass,
// metal, glow — so the entire built environment costs four draw
// calls and four shadow draw calls, whatever the detail level.
// ============================================================

// ---- Procedural surface detail ----
// The whole settlement draws in four meshes with no texture coordinates, so
// it cannot carry image maps.  Instead the opaque material is given a cheap
// world-space value-noise in its shader: it breaks the flat "clay" look that
// a single matte albedo always has, by mottling the colour (weathering and
// soiling), varying the roughness (wet/dry, worn/clean), and lifting a faint
// bump off the surface so raking light has something to catch.  All of it is
// arithmetic on the fragment's world position — no texture fetch — so it is
// nearly free even under software GL.
export function installSurfaceDetail(mat, opt = {}) {
  const amt = opt.amount ?? 1.0;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: amt };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; uniform float uDetail;
        float h21(vec2 p){ p=fract(p*vec2(127.31,311.7)); p+=dot(p,p+34.21); return fract(p.x*p.y); }
        float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
          float a=h21(i),b=h21(i+vec2(1,0)),c=h21(i+vec2(0,1)),d=h21(i+vec2(1,1));
          return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
        float fbm(vec2 p){ return 0.6*vn(p)+0.3*vn(p*2.03+7.1)+0.15*vn(p*4.11+19.3); }`)
      // Colour mottle: a two-scale weathering field on the world XZ plane plus a
      // faint vertical streak, so walls soil and fade rather than reading as one
      // plastic tone.  Kept subtle — a multiply around 1.0.
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float weather = fbm(vWPos.xz * 0.55);
          float fine    = vn(vWPos.xz * 2.7 + vWPos.y * 0.6);
          float streak  = vn(vec2(vWPos.x*3.1 + vWPos.z*3.1, vWPos.y*0.22));
          float m = 1.0 + uDetail * ((weather-0.5)*0.17 + (fine-0.5)*0.09 - streak*0.05);
          diffuseColor.rgb *= clamp(m, 0.78, 1.12);
        }`)
      // Roughness break-up: micro variation so highlights aren't a uniform sheen.
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + uDetail*(fbm(vWPos.xz*1.6)-0.5)*0.28, 0.32, 1.0);`)
      // Faint procedural bump: perturb the shading normal by the gradient of the
      // noise, using screen-space derivatives of world position.  Amplitude is
      // small — this is grain and trowel texture, not stucco relief.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(vWPos), dpy = dFdy(vWPos);
          float e = 0.06;
          float n0 = fbm(vWPos.xz*1.9);
          float nx = fbm((vWPos.xz+vec2(e,0.0))*1.9) - n0;
          float nz = fbm((vWPos.xz+vec2(0.0,e))*1.9) - n0;
          vec3 bump = normalize(cross(dpy,dpx));
          normal = normalize(normal - uDetail*0.5*(nx*normalize(dpx)+nz*normalize(dpy)));
        }`);
  };
  mat.customProgramCacheKey = () => 'surfaceDetail' + amt.toFixed(2);
  return mat;
}

// ---- Shared materials (the complete architectural palette) ----
export const ARCH_MAT = {
  opaque: installSurfaceDetail(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.9,
  }), { amount: 1.0 }),
  glass: new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.08, metalness: 0.30,
    envMapIntensity: 2.6,
  }),
  metal: new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.36, metalness: 0.78,
    envMapIntensity: 1.5,
  }),
  foliage: new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, metalness: 0,
  }),
  // Lit glazing and lamp lenses. Kept dim by day — an emissive panel bright
  // enough to read at night looks like painted card at four in the afternoon.
  glow: new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.28, metalness: 0.1,
    emissive: 0xffcf8e, emissiveIntensity: 0.16,
  }),
};

// ---- Accumulator ----
const buckets = { opaque: [], glass: [], metal: [], foliage: [], glow: [] };
const _c = new THREE.Color();

/**
 * Push one part into the town-wide geometry accumulator.
 *
 * @param {THREE.BufferGeometry} geo  a fresh geometry (consumed, not cloned)
 * @param {string} bucket  'opaque' | 'glass' | 'metal' | 'foliage' | 'glow'
 * @param {number|string} color  base colour
 * @param {object} [opt]
 *   opt.ao      multiply colour by this (use < 1 inside recesses)
 *   opt.jitter  per-part tonal jitter amount (breaks up flat material)
 *   opt.grade   true to darken toward the ground (cheap ambient occlusion)
 *   opt.gradeY  [y0, y1] explicit range for that darkening — used by
 *               planting, where the shading runs across the canopy itself
 *   opt.at      [x, y, z] translation applied after any local transform
 */
export function part(geo, bucket, color, opt = {}) {
  const { ao = 1, jitter = 0, grade = false, gradeY, at } = opt;
  // mergeGeometries refuses a mix of indexed and non-indexed inputs, and the
  // kit draws on both (BoxGeometry is indexed, IcosahedronGeometry is not).
  // Everything is flattened to non-indexed on the way in, which also makes
  // the per-face tonal jitter below behave consistently.
  if (geo.index) {
    const flat = geo.toNonIndexed();
    geo.dispose();
    geo = flat;
  }
  if (at) geo.translate(at[0], at[1], at[2]);

  _c.set(color);
  const j = jitter ? 1 + (Math.random() - 0.5) * 2 * jitter : 1;
  const r = _c.r * ao * j, g = _c.g * ao * j, b = _c.b * ao * j;

  const pos = geo.attributes.position;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // Cheap grounding: parts fade slightly darker as they approach grade,
    // which reads as contact shading where walls meet the pavement.
    let k = 1;
    if (grade || gradeY) {
      const [y0, y1] = gradeY || [0, 4.5];
      const y = pos.getY(i);
      // Floor lifted from 0.74 to 0.82: contact shading still reads, but
      // undersides (and foliage) no longer crush to an excessively dark base.
      k = 0.82 + 0.18 * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    }
    col[i * 3] = r * k; col[i * 3 + 1] = g * k; col[i * 3 + 2] = b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  buckets[bucket].push(geo);
  return geo;
}

/** Axis-aligned box part, sized and centred in world space. */
export function slab(bucket, color, w, h, d, x, y, z, opt = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  return part(g, bucket, color, { ...opt, at: [x, y, z] });
}

/**
 * Merge every accumulated part into four meshes and add them to `parent`.
 * Call once, after all buildings are generated.
 */
export function finalizeArchitecture(parent) {
  const made = [];
  for (const key of Object.keys(buckets)) {
    const list = buckets[key];
    if (!list.length) continue;
    const merged = mergeGeometries(list, false);
    list.forEach(g => g.dispose());
    buckets[key] = [];
    if (!merged) { console.warn('architecture: merge failed for', key); continue; }
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, ARCH_MAT[key]);
    mesh.name = `arch-${key}`;
    mesh.castShadow = key !== 'glow';
    mesh.receiveShadow = true;
    // The settlement is small and always largely on screen; skipping the
    // per-frame cull test on four large static meshes is the cheaper side.
    mesh.frustumCulled = false;
    parent.add(mesh);
    made.push(mesh);
  }
  return made;
}
