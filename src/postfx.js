import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// ============================================================
// ELYSIUM — POST-PROCESSING  (realism pass A)
//
// The world's geometry and lighting are already good; what the
// raw render lacks is the depth cues the eye reads as "real":
//
//   AO     ground-truth ambient occlusion — contact shadow where
//          wall meets pavement, under eaves, inside foliage, in
//          every reveal.  This is what stops objects floating.
//   BLOOM  a restrained glow on true highlights only (the sun
//          glint, lit glazing, the beacon) — never a haze.
//   GRADE  a calm, slightly warm filmic grade with a soft
//          vignette — the "late afternoon, unwind" register.
//   SMAA   clean edges without the shimmer FXAA leaves on the
//          fine mullions and railings.
//
// Pipeline (all linear until OutputPass):
//   Render → GTAO → Bloom → Grade → SMAA → Output(ACES + sRGB)
//
// Everything is live-tunable through window.FX for calibration;
// FX.apply() pushes the numbers into the passes without a reload.
// ============================================================

export const fx = {
  composer: null,
  passes: {},
  enabled: true,
  params: {
    ao:   { enabled: true, radius: 2.6, distanceExponent: 1.0, thickness: 1.2,
            scale: 1.0, samples: 12, intensity: 0.92, screenSpaceRadius: false },
    bloom:{ enabled: true, strength: 0.26, radius: 0.5, threshold: 0.92 },
    // Clean, atmospheric, only faintly cinematic. Warmth lives in the light and
    // the materials, NOT in a tint over the whole frame — so the grade is close
    // to neutral: a hair of warmth, gentle contrast and saturation, shadows
    // lifted so they stay defined without crushing, and a soft vignette.
    grade:{ enabled: true, warmth: 0.012, contrast: 1.04, saturation: 1.055,
            lift: 0.015, vignette: 0.15, vignetteSoft: 0.62 },
  },
};

// ---- Calm filmic grade + vignette (operates in linear, pre-tonemap) ----
const GradeShader = {
  uniforms: {
    tDiffuse:   { value: null },
    uWarmth:    { value: 0.045 },
    uContrast:  { value: 1.055 },
    uSaturation:{ value: 1.10 },
    uLift:      { value: 0.008 },
    uVignette:  { value: 0.26 },
    uVigSoft:   { value: 0.55 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */`
    varying vec2 vUv;
    uniform sampler2D tDiffuse;
    uniform float uWarmth, uContrast, uSaturation, uLift, uVignette, uVigSoft;
    void main(){
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = max(src.rgb, 0.0);

      // Lift shadows a hair so nothing crushes to dead black.
      c += uLift;

      // Warmth: push toward amber in the lows, cool the highs a touch.
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c.r += uWarmth * (1.0 - luma);
      c.b -= uWarmth * 0.6 * (1.0 - luma);

      // Contrast about mid-grey (linear pivot).
      c = (c - 0.18) * uContrast + 0.18;

      // Saturation.
      float l2 = dot(max(c,0.0), vec3(0.2126,0.7152,0.0722));
      c = mix(vec3(l2), c, uSaturation);

      // Soft vignette — a gentle fall toward the corners, never a frame.
      // d is 0 at centre, ~1 at the corners; the darkening ramps in only
      // past uVigSoft and tops out at uVignette, so corners dim by at most
      // that fraction rather than crushing to black.
      vec2 q = vUv - 0.5;
      float d = length(q) * 1.414;
      float vig = 1.0 - uVignette * smoothstep(uVigSoft, 1.0, d);
      c *= vig;

      gl_FragColor = vec4(max(c, 0.0), src.a);
    }
  `,
};

export function initPostFX(renderer, scene, camera) {
  const w = window.innerWidth, h = window.innerHeight;
  const size = new THREE.Vector2(w, h);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(w, h);

  const render = new RenderPass(scene, camera);

  const gtao = new GTAOPass(scene, camera, w, h);
  gtao.output = GTAOPass.OUTPUT.Default;
  applyAO(gtao);

  const bloom = new UnrealBloomPass(size, fx.params.bloom.strength,
    fx.params.bloom.radius, fx.params.bloom.threshold);

  const grade = new ShaderPass(GradeShader);
  applyGrade(grade);

  const smaa = new SMAAPass(w, h);
  const output = new OutputPass();

  composer.addPass(render);
  composer.addPass(gtao);
  composer.addPass(bloom);
  composer.addPass(grade);
  composer.addPass(smaa);
  composer.addPass(output);

  fx.composer = composer;
  fx.passes = { render, gtao, bloom, grade, smaa, output };
  fx._scene = scene; fx._camera = camera; fx._renderer = renderer;

  window.addEventListener('resize', () => resizePostFX());

  // Live tuning hook — change window.FX.params.* then call window.FX.apply().
  window.FX = {
    params: fx.params,
    apply: () => { applyAO(gtao); applyGrade(grade); applyBloom(bloom); },
    set enabled(v){ fx.enabled = v; },
    get enabled(){ return fx.enabled; },
    aoOnly: () => { gtao.output = GTAOPass.OUTPUT.Denoise; },
    aoDefault: () => { gtao.output = GTAOPass.OUTPUT.Default; },
  };

  return composer;
}

function applyAO(gtao) {
  const p = fx.params.ao;
  gtao.enabled = p.enabled;
  if (gtao.updateGtaoMaterial) {
    gtao.updateGtaoMaterial({
      radius: p.radius,
      distanceExponent: p.distanceExponent,
      thickness: p.thickness,
      scale: p.scale,
      samples: p.samples,
      screenSpaceRadius: p.screenSpaceRadius,
    });
  }
  // Intensity lives on the composite material in GTAOPass.
  if (gtao.gtaoMaterial) gtao.gtaoMaterial.needsUpdate = true;
  if (gtao.setGBufferParams) { /* noop guard across versions */ }
  gtao.blendIntensity = p.intensity;
}

function applyBloom(bloom) {
  const p = fx.params.bloom;
  bloom.enabled = p.enabled;
  bloom.strength = p.strength;
  bloom.radius = p.radius;
  bloom.threshold = p.threshold;
}

function applyGrade(grade) {
  const p = fx.params.grade;
  grade.enabled = p.enabled;
  const u = grade.uniforms;
  u.uWarmth.value = p.warmth;
  u.uContrast.value = p.contrast;
  u.uSaturation.value = p.saturation;
  u.uLift.value = p.lift;
  u.uVignette.value = p.vignette;
  u.uVigSoft.value = p.vignetteSoft;
}

export function resizePostFX() {
  if (!fx.composer) return;
  const w = window.innerWidth, h = window.innerHeight;
  fx.composer.setSize(w, h);
  if (fx.passes.gtao && fx.passes.gtao.setSize) fx.passes.gtao.setSize(w, h);
  if (fx.passes.bloom && fx.passes.bloom.setSize) fx.passes.bloom.setSize(w, h);
  if (fx.passes.smaa && fx.passes.smaa.setSize) fx.passes.smaa.setSize(w, h);
}

// ---- Per-stage colour identity ----
// Elysium is not one universal warm grade. Each stage carries its own look:
//   orbit    neutral — deep black space, natural planet, clean blue rim.
//            No warmth tint (that is what reddened the black background),
//            no vignette, barely any contrast.
//   surface  the clean, slightly-cinematic daylight grade.
// Interiors get their warmth from their own lights, not from this grade.
export const GRADE = {
  surface: { warmth: 0.012, contrast: 1.04, saturation: 1.055, lift: 0.015, vignette: 0.15, vignetteSoft: 0.62 },
  orbit:   { warmth: 0.0,   contrast: 1.02, saturation: 1.02,  lift: 0.0,   vignette: 0.0,  vignetteSoft: 0.7 },
};
function applyGradePreset(name) {
  if (!GRADE[name]) return;
  Object.assign(fx.params.grade, GRADE[name]);
  if (fx.passes.grade) applyGrade(fx.passes.grade);
}

// AO and bloom earn their keep on the ground and from Eagle; in orbit the
// planet carries its own look, so AO is off and the grade goes neutral so
// space stays black.
export function setPostStage(stage) {
  if (!fx.passes.gtao) return;
  if (stage === 'orbit') {
    fx.passes.gtao.enabled = false;
    fx.passes.bloom.strength = Math.min(0.30, fx.params.bloom.strength + 0.04); // restrained limb glow
    applyGradePreset('orbit');
  } else {
    fx.passes.gtao.enabled = fx.params.ao.enabled;
    fx.passes.bloom.strength = fx.params.bloom.strength;
    applyGradePreset('surface');
  }
}

// ---- Quality presets ----
// Ambient occlusion and bloom are the costly passes; on integrated graphics
// they can halve the frame rate. These presets trade them off so the walk
// stays smooth, switchable live (see the Q key in main.js).
export const QUALITY = {
  high:   { ao: true,  aoSamples: 16, aoRadius: 2.6, bloom: true,  bloomStrength: 0.26 },
  medium: { ao: true,  aoSamples: 8,  aoRadius: 2.2, bloom: true,  bloomStrength: 0.23 },
  low:    { ao: false, aoSamples: 8,  aoRadius: 2.2, bloom: true,  bloomStrength: 0.20 },
  potato: { ao: false, aoSamples: 8,  aoRadius: 2.2, bloom: false, bloomStrength: 0.0 },
};
export const QUALITY_ORDER = ['high', 'medium', 'low', 'potato'];
fx.quality = 'medium';

export function setQuality(level) {
  const q = QUALITY[level];
  if (!q || !fx.passes.gtao) return fx.quality;
  fx.quality = level;
  fx.params.ao.enabled = q.ao;
  fx.params.ao.samples = q.aoSamples;
  fx.params.ao.radius = q.aoRadius;
  fx.params.bloom.enabled = q.bloom;
  fx.params.bloom.strength = q.bloomStrength;
  applyAO(fx.passes.gtao);
  applyBloom(fx.passes.bloom);
  // The stage logic re-reads these on the next scenery change; keep bloom's
  // non-orbit baseline in sync too.
  return level;
}

export function renderPostFX() {
  if (fx.enabled && fx.composer) fx.composer.render();
  else if (fx._renderer) fx._renderer.render(fx._scene, fx._camera);
}
