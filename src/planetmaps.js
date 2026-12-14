import * as THREE from 'three';
import {
  toVec, sampleAll, SETTLEMENT, settlementDistanceDeg, roadDistanceDeg,
} from './world.js';

// ============================================================
// AMARINE — SURFACE MAPS (Phase 5A / 5B)
//
// Builds three equirectangular maps from the geography model:
//
//   albedo   surface colour
//   data     R = water mask, G = night lights, B = ice/snow
//
// PERFORMANCE
// The geography field costs roughly 200 noise lookups per sample.
// Evaluating it per texel of a 1024x1024 map takes over six
// seconds, which is not something to spend at page load.  So the
// field is evaluated on a COARSE grid and bilinearly upsampled,
// with a cheap high-frequency term added back before the
// land/sea threshold so coastlines stay crisp at output
// resolution rather than turning to fudge.
//
// This is the right trade at orbit distance: the planet subtends
// roughly 500 px, so the map only needs about one texel per
// pixel, and the large forms — which is what the eye reads from
// space — come entirely from the coarse field.
// ============================================================

const OUT_W = 2048, OUT_H = 1024;    // output map resolution (sharper continents)
const FIELD_W = 400, FIELD_H = 200;  // geography evaluation grid

// ---- Palette ----
// Amarine is Earth-like: deep blue oceans, latitude-banded land biomes —
// vivid tropics at the equator, arid sand through the subtropics, temperate
// greens in the mid-latitudes, dark boreal and tundra toward the poles, and
// ice at the caps. The spread by latitude and moisture is what makes a world
// read as a real planet from orbit rather than one flat painted ball.
const COL = {
  // Ocean — deep, saturated Earth blue, lightening over the shelves.
  oceanDeep:   [10, 34, 74],
  oceanMid:    [16, 58, 108],
  oceanShelf:  [26, 98, 146],
  shallows:    [58, 150, 170],
  strand:      [222, 208, 170],   // beach sand
  // Land biomes, wet → dry and warm → cold. Natural greens — true green
  // rather than luminous yellow-green — with the arid bands kept muted so the
  // land reads believable, not acidic.
  tropical:    [38, 96, 50],      // rainforest, deep natural green
  tropicalLt:  [74, 128, 64],
  temperate:   [70, 112, 66],     // temperate forest / meadow
  grass:       [104, 138, 78],    // open grassland
  savanna:     [146, 144, 96],    // dry savanna (muted, not luminous)
  desertSand:  [196, 172, 124],   // sand sea
  desertDeep:  [172, 134, 90],    // ochre rock desert
  steppe:      [134, 142, 100],
  boreal:      [50, 84, 60],       // dark boreal forest
  tundra:      [126, 130, 112],    // cold scrub
  upland:      [120, 110, 90],
  rock:        [112, 100, 86],
  scree:       [150, 143, 130],
  snow:        [238, 242, 244],
  ice:         [230, 238, 242],
  cultivated:  [150, 160, 96],
  township:    [170, 162, 142],
};

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// Cheap hash noise for the detail term added on upsample.
function h2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let xf = x - xi, yf = y - yi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return (a * (1 - xf) + b * xf) * (1 - yf) + (c * (1 - xf) + d * xf) * yf;
}

function fbm2(x, y, oct = 3) {
  let v = 0, amp = 1, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { v += amp * vnoise2(x * f, y * f); n += amp; amp *= 0.5; f *= 2.13; }
  return v / n * 2 - 1;
}

/** Bilinear sample of a coarse field, wrapping in longitude. */
function bilerp(field, w, h, u, v) {
  const fx = u * w - 0.5, fy = v * h - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const xa = ((x0 % w) + w) % w, xb = ((x0 + 1) % w + w) % w;
  const ya = Math.max(0, Math.min(h - 1, y0)), yb = Math.max(0, Math.min(h - 1, y0 + 1));
  const p00 = field[ya * w + xa], p10 = field[ya * w + xb];
  const p01 = field[yb * w + xa], p11 = field[yb * w + xb];
  return (p00 * (1 - tx) + p10 * tx) * (1 - ty) + (p01 * (1 - tx) + p11 * tx) * ty;
}

let _cache = null;

/**
 * Build (and cache) Amarine's surface maps.
 * @returns {{albedo: THREE.CanvasTexture, data: THREE.CanvasTexture, stats: object}}
 */
export function planetMaps() {
  if (_cache) return _cache;
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---- 1. Geography on the coarse grid ----
  const N = FIELD_W * FIELD_H;
  const fElev = new Float32Array(N);
  const fMoist = new Float32Array(N);
  const fMass = new Float32Array(N);
  for (let y = 0; y < FIELD_H; y++) {
    const lat = 90 - (y + 0.5) / FIELD_H * 180;
    for (let x = 0; x < FIELD_W; x++) {
      const lon = -180 + (x + 0.5) / FIELD_W * 360;
      const s = sampleAll(toVec(lat, lon));
      const i = y * FIELD_W + x;
      fElev[i] = s.elev; fMoist[i] = s.moist; fMass[i] = s.mass;
    }
  }

  // ---- 2. Compose the output maps ----
  const albCanvas = document.createElement('canvas');
  albCanvas.width = OUT_W; albCanvas.height = OUT_H;
  const albCtx = albCanvas.getContext('2d');
  const albImg = albCtx.createImageData(OUT_W, OUT_H);
  const A = albImg.data;

  const datCanvas = document.createElement('canvas');
  datCanvas.width = OUT_W; datCanvas.height = OUT_H;
  const datCtx = datCanvas.getContext('2d');
  const datImg = datCtx.createImageData(OUT_W, OUT_H);
  const D = datImg.data;

  // Land elevation per output texel, for the relief normal map built below.
  const elevBuf = new Float32Array(OUT_W * OUT_H);

  let landTexels = 0, weighted = 0, landWeighted = 0;

  for (let y = 0; y < OUT_H; y++) {
    const v = (y + 0.5) / OUT_H;
    const lat = 90 - v * 180;
    const latAbs = Math.abs(lat);
    const cosLat = Math.cos(lat * Math.PI / 180);

    for (let x = 0; x < OUT_W; x++) {
      const u = (x + 0.5) / OUT_W;
      const lon = -180 + u * 360;
      const i = (y * OUT_W + x) * 4;

      // Coarse field, plus a high-frequency term that re-roughens the
      // coastline at output resolution. Without it, upsampling turns
      // every shore into a soft gradient.
      const nx = x * 0.055, ny = y * 0.055;
      const detail = fbm2(nx, ny, 3) * 0.035 * (0.35 + 0.65 * cosLat);
      let elev = bilerp(fElev, FIELD_W, FIELD_H, u, v) + detail;
      const moist = bilerp(fMoist, FIELD_W, FIELD_H, u, v) + fbm2(nx * 0.5 + 40, ny * 0.5, 2) * 0.10;
      const mass = bilerp(fMass, FIELD_W, FIELD_H, u, v);

      // Ice caps, with a noisy edge so the boundary is not a latitude line.
      const iceEdge = 68 + fbm2(nx * 0.35, ny * 0.35 + 80, 2) * 9;
      const ice = Math.max(0, Math.min(1, (latAbs - iceEdge) / 7));

      let col;
      let water = 0;
      let snow = 0;
      let elevH = 0;   // land height for the relief map (0 over water)

      if (elev <= 0) {
        water = 1;
        // Depth is read from the CONTINENTAL MASS, not from the noisy
        // elevation: that is what gives every coast a clean shelf
        // instead of a scatter of random light patches mid-ocean.
        const byMass = Math.max(0, Math.min(1, mass / 0.34));
        const byDepth = Math.max(0, Math.min(1, (elev + 0.24) / 0.24));
        const shelf = Math.max(byMass, byDepth);
        const near = Math.max(0, Math.min(1, (elev + 0.07) / 0.07));
        col = mix(COL.oceanDeep, COL.oceanMid, Math.max(Math.min(1, mass / 0.12), byDepth * 0.9));
        col = mix(col, COL.oceanShelf, shelf * shelf * 0.80);
        col = mix(col, COL.shallows, shelf * near * near * 0.78);
      } else {
        // ---- Land: latitude + moisture biomes ----
        elevH = elev;
        const m = Math.max(0, Math.min(1, moist));

        // Climate proxies. `warm` peaks at the equator; `subtrop` peaks in the
        // two subtropical high belts (~27°) where Earth's great deserts sit;
        // `arid` is dryness, amplified under those highs.
        const warm   = Math.max(0, Math.min(1, (1 - latAbs / 62)));
        const subtrop = Math.exp(-Math.pow((latAbs - 27) / 11, 2));
        const arid   = Math.max(0, Math.min(1, (1 - m) * (0.45 + 0.95 * subtrop)));
        const tropWet = Math.max(0, Math.min(1, (1 - latAbs / 24))) * Math.max(0, Math.min(1, (m - 0.42) * 2.2));
        const cold   = Math.max(0, Math.min(1, (latAbs - 44) / 22));

        // Base vegetation by moisture, warm-biased.
        let g = mix(COL.steppe, COL.grass, Math.min(1, m * 1.5));
        g = mix(g, COL.temperate, Math.max(0, Math.min(1, (m - 0.4) * 1.9)));

        // Wet tropics: vivid green near the equator.
        let trop = mix(COL.tropicalLt, COL.tropical, 0.55);
        g = mix(g, trop, tropWet * 0.9);

        // Drylands: savanna → sand → ochre as aridity climbs.
        g = mix(g, COL.savanna, Math.min(1, arid * 1.2) * 0.7);
        g = mix(g, COL.desertSand, Math.max(0, Math.min(1, (arid - 0.45) / 0.35)));
        g = mix(g, COL.desertDeep, Math.max(0, Math.min(1, (arid - 0.72) / 0.28)) * 0.7);

        // Cold forests and tundra toward the poles.
        g = mix(g, COL.boreal, cold * Math.min(1, m * 1.4) * 0.7);
        g = mix(g, COL.tundra, Math.max(0, Math.min(1, (latAbs - 54) / 12)) * 0.75);

        // Strand: a narrow warm fringe at the waterline.
        const strand = Math.max(0, 1 - elev / 0.028);
        g = mix(g, COL.strand, strand * 0.72);

        // Relief: vegetation gives way to upland, rock, then scree.
        g = mix(g, COL.upland, Math.max(0, Math.min(1, (elev - 0.24) / 0.13)));
        g = mix(g, COL.rock, Math.max(0, Math.min(1, (elev - 0.37) / 0.13)));
        g = mix(g, COL.scree, Math.max(0, Math.min(1, (elev - 0.50) / 0.12)));

        // Snowline drops toward the poles.
        const snowAt = 0.62 - Math.max(0, (latAbs - 30)) * 0.0060;
        snow = Math.max(0, Math.min(1, (elev - snowAt) / 0.13));
        g = mix(g, COL.snow, snow);

        // Fine intra-biome tonal break-up so no biome is a flat fill.
        const mott = 0.90 + 0.20 * (fbm2(nx * 1.7 + 13, ny * 1.7, 3) * 0.5 + 0.5);
        g = [g[0] * mott, g[1] * mott, g[2] * mott];

        col = g;
        landTexels++;
      }

      col = mix(col, COL.ice, ice);
      if (ice > 0.5) water = 0;
      snow = Math.max(snow, ice);

      // ---- Settlement region (Phase 5B) ----
      // Only Veridian Cap is inhabited, so this treatment appears exactly
      // once on the whole planet. That scarcity is what makes it read as
      // a place rather than as texture.
      let lights = 0;
      if (elev > 0 && ice < 0.5) {
        const p = toVec(lat, lon);
        const dist = settlementDistanceDeg(p);
        const wobble = 1 + fbm2(nx * 0.9 + 61, ny * 0.9, 3) * 0.42;
        const reach = SETTLEMENT.cultivatedDeg * wobble;
        if (dist < reach) {
          // Worked land: more uniform and a touch warmer than wild ground.
          const t = 1 - dist / reach;
          const edge = t * t * (3 - 2 * t);
          const grain = 0.62 + 0.38 * (fbm2(nx * 2.4 + 7, ny * 2.4, 3) * 0.5 + 0.5);
          col = mix(col, COL.cultivated, edge * 0.58 * grain);
        }
        if (dist < SETTLEMENT.coreDeg) {
          // The built-up area itself.
          const t = 1 - dist / SETTLEMENT.coreDeg;
          col = mix(col, COL.township, Math.min(1, t * 1.6) * 0.85);
        }
        // Night lights: a compact cluster, plus a thread along the road
        // out of town. Restraint matters here — a sprawl of light would
        // contradict a settlement the player walks across in a minute.
        const core = Math.exp(-(dist * dist) / (2 * 0.95 * 0.95));
        const halo = Math.exp(-(dist * dist) / (2 * 2.6 * 2.6)) * 0.30;
        const rd = roadDistanceDeg(p);
        const road = rd < 0.9 ? Math.exp(-(rd * rd) / 0.32) * 0.34
                                 * Math.max(0, 1 - dist / SETTLEMENT.roadDeg) : 0;
        lights = Math.min(1, core + halo + road);
      }

      A[i] = col[0]; A[i + 1] = col[1]; A[i + 2] = col[2]; A[i + 3] = 255;
      D[i] = Math.round(water * 255);
      D[i + 1] = Math.round(lights * 255);
      D[i + 2] = Math.round(Math.min(1, snow) * 255);
      D[i + 3] = 255;
      elevBuf[y * OUT_W + x] = elevH;

      weighted += cosLat;
      if (elev > 0) landWeighted += cosLat;
    }
  }

  albCtx.putImageData(albImg, 0, 0);
  datCtx.putImageData(datImg, 0, 0);

  // ---- Relief normal map ----
  // Tangent-space normal from the land-height gradient, so mountain ranges and
  // continental relief catch the sun and throw shadow as the planet turns —
  // the cue that most separates a real planet from a painted ball. Longitude
  // wraps; the gradient is scaled by 1/cos(lat) so relief doesn't smear toward
  // the poles.
  const nrmCanvas = document.createElement('canvas');
  nrmCanvas.width = OUT_W; nrmCanvas.height = OUT_H;
  const nrmCtx = nrmCanvas.getContext('2d');
  const nrmImg = nrmCtx.createImageData(OUT_W, OUT_H);
  const Nb = nrmImg.data;
  const STRENGTH = 2.6;
  for (let y = 0; y < OUT_H; y++) {
    const lat = 90 - (y + 0.5) / OUT_H * 180;
    const invCos = 1 / Math.max(0.25, Math.cos(lat * Math.PI / 180));
    const yn = Math.max(0, y - 1), ys = Math.min(OUT_H - 1, y + 1);
    for (let x = 0; x < OUT_W; x++) {
      const xw = (x - 1 + OUT_W) % OUT_W, xe = (x + 1) % OUT_W;
      const hL = elevBuf[y * OUT_W + xw], hR = elevBuf[y * OUT_W + xe];
      const hU = elevBuf[yn * OUT_W + x], hD = elevBuf[ys * OUT_W + x];
      // Gradient; only land carries relief (ocean height is 0 → flat normal).
      const gx = (hR - hL) * STRENGTH * invCos;
      const gy = (hD - hU) * STRENGTH;
      // Normal = normalize(-gx, -gy, 1)
      let nxv = -gx, nyv = -gy, nzv = 1;
      const len = Math.sqrt(nxv * nxv + nyv * nyv + nzv * nzv) || 1;
      nxv /= len; nyv /= len; nzv /= len;
      const i = (y * OUT_W + x) * 4;
      Nb[i]     = Math.round((nxv * 0.5 + 0.5) * 255);
      Nb[i + 1] = Math.round((nyv * 0.5 + 0.5) * 255);
      Nb[i + 2] = Math.round((nzv * 0.5 + 0.5) * 255);
      Nb[i + 3] = 255;
    }
  }
  nrmCtx.putImageData(nrmImg, 0, 0);

  const albedo = new THREE.CanvasTexture(albCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.anisotropy = 8;

  const data = new THREE.CanvasTexture(datCanvas);
  data.colorSpace = THREE.NoColorSpace;   // mask data, never colour-managed
  data.wrapS = THREE.RepeatWrapping;

  const normal = new THREE.CanvasTexture(nrmCanvas);
  normal.colorSpace = THREE.NoColorSpace;
  normal.wrapS = THREE.RepeatWrapping;
  normal.anisotropy = 4;

  const t1 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  _cache = {
    albedo, data, normal,
    stats: {
      ms: Math.round(t1 - t0),
      landPercent: +(landWeighted / weighted * 100).toFixed(1),
      landTexels,
      settlement: { lat: +SETTLEMENT.lat.toFixed(2), lon: +SETTLEMENT.lon.toFixed(2) },
    },
  };
  return _cache;
}
