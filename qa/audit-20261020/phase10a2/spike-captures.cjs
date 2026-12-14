#!/usr/bin/env node
// ============================================================
// PHASE 10A.2 evaluation capture harness.
//
// What this does:
//   * drives the live app through its public DOM,
//   * takes comparable Eagle captures at 140 / 220 / 340 / 500 m,
//   * and, for three representations, records what the SAME scene looks
//     like from the same camera:
//        A  = existing aggregate human markers only
//        B  = same markers PLUS an isolated ground-level use-field
//             experiment created in QA only (no production code touched)
//        C  = no people / no use-field, to see the town as it already
//             communicates otherwise
//
// Nothing here changes the world, the agents, the locality data, or the
// game files.  The QA-only experiment is created through public hooks
// (MC.scene + MC.camera) and is thrown away when the browser closes.
// ============================================================

const path = require('path');
const fs = require('fs');

let puppet;
try { puppet = require('puppeteer-core'); } catch {}
if (!puppet) {
  try { puppet = require(path.join(process.env.TEMP || '/tmp', 'node_modules', 'puppeteer-core')); } catch {}
}
if (!puppet) { console.error('puppeteer-core not found'); process.exit(1); }

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
if (!chromePath) { console.error('Chrome not found'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, 'screens');
fs.mkdirSync(path.join(OUT, 'a'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'b'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'c'), { recursive: true });

const VIEWS = [
  { name: 'eagle-140', dist: 140, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-220', dist: 220, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-340', dist: 340, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-500', dist: 500, pitch: 0.8, yaw: 0.35 },
];

(async () => {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  PHASE 10A.2 — Eagle-side evaluation captures');
  console.log('═══════════════════════════════════════════════\n');

  const browser = await puppet.launch({
    executablePath: chromePath,
    headless: false,
    defaultViewport: { width: 1600, height: 900 },
    protocolTimeout: 240000,
    args: [
      '--no-sandbox', '--disable-setuid-sandbox',
      '--start-maximized', '--window-size=1600,1000',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion',
      '--ignore-gpu-blocklist', '--enable-webgl',
    ],
  });

  const page = (await browser.pages())[0];
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push('pageerror: ' + e));

  try {
    await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForSelector('#mc-canvas', { timeout: 20000 });
    await sleep(9000);

    // Orbit -> Eagle, then close the site card so the survey is clean.
    const pin = await page.evaluate(() => MC.getPinScreen('Veridian Cap'));
    if (pin && pin.visible) {
      await page.mouse.click(pin.x, pin.y);
      await sleep(600);
      await page.evaluate(() => document.querySelector('#nav-card.is-open .c-go:not(:disabled)')?.click());
    }
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      const s = await page.evaluate(() => ({ s: MC.stageState.current, t: MC.stageState.transition }));
      if (s.s === 'eagle' && !s.t) break;
      await sleep(200);
    }
    await page.evaluate(() => document.querySelectorAll('.card-close').forEach(b => b.click()));
    await sleep(800);

    // Establish a deterministic QA-only use-field experiment on the ground.
    // It does **not** touch production code, collision bodies, or pedestrian
    // routing. It is a temporary visual layer that is disposed with the browser.
    await page.evaluate(() => {
      const T = window.MC.THREE;
      if (window.__p10a2Trace) { window.MC.scene.remove(window.__p10a2Trace); window.__p10a2Trace = null; }

      const group = new T.Group();
      group.name = 'qa-10a2-use-field';
      group.visible = false;
      // Warm-tan ground wear.  It is deliberately low-contrast; the goal is
      // to see whether the presence of activity is readable from Eagle,
      // not to paint the town.
      const mat = new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.13, depthWrite: false });

      const mkPatch = (x, z, w, d, alpha) => {
        const mesh = new T.Mesh(new T.PlaneGeometry(w, d), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, 0.032, z);
        mesh.renderOrder = 2;
        group.add(mesh);
      };

      // From the activity data that already exists:
      //   PARK_USER  -> The Green
      //   CIVIC_USER -> Community Hall / forecourt
      //   SHOPPER    -> Lantern Row / commercial frontage
      //   RESIDENT   -> the quieter south-street block (intentionally quieter)
      mkPatch(0, 0, 48, 34, 0.13);
      mkPatch(-32, -8, 28, 17, 0.10);
      mkPatch(24, -6, 26, 15, 0.10);
      mkPatch(-18, -30, 26, 15, 0.04);

      window.MC.scene.add(group);
      window.__p10a2Trace = group;
      window.__p10a2Toggle = v => { if (window.__p10a2Trace) window.__p10a2Trace.visible = !!v; };
    });

    const results = [];
    for (const v of VIEWS) {
      // 1) Camera setup.  The same camera is used for A, B and C at this
      //    altitude, so the only thing that changes is the representation.
      await page.evaluate(v => {
        const e = MC.eagle;
        e.target.set(0, 0, 0);
        e.distance = v.dist;
        e.pitch = v.pitch;
        e.yaw = v.yaw;
        MC.applyEagleCam();
      }, v);

      const metricsFor = async () => await page.evaluate(() => {
        const r = MC.renderer.info.render;
        const p = MC.people.state;
        const s = MC.people.summary();
        return {
          camY: +MC.camera.position.y.toFixed(1),
          camera: MC.camera.position.toArray().map(x => +x.toFixed(2)),
          calls: r.calls,
          tris: r.triangles,
          mode: p.stats.mode,
          drawn: p.stats.drawn,
          clusters: p.stats.clusters,
          byActivity: s.byActivity,
          traceGroup: !!window.__p10a2Trace?.visible,
          peopleVisible: p.mesh.visible,
        };
      });

      // ---- C: no people representation ---------------------------------
      await page.evaluate(() => {
        if (window.__p10a2Trace) window.__p10a2Trace.visible = false;
        MC.people.state.mesh.visible = false;
        MC.people.state.enabled = false;
      });
      let m = await metricsFor();
      await page.screenshot({ path: path.join(OUT, 'c', `${v.name}.png`) });
      results.push({ ...v, variant: 'C', ...m });

      // ---- A: existing aggregate human markers -------------------------
      await page.evaluate(() => {
        if (window.__p10a2Trace) window.__p10a2Trace.visible = false;
        MC.people.state.mesh.visible = true;
        MC.people.state.enabled = true;
      });
      m = await metricsFor();
      await page.screenshot({ path: path.join(OUT, 'a', `${v.name}.png`) });
      results.push({ ...v, variant: 'A', ...m });

      // ---- B: existing markers PLUS the use-field experiment -----------
      await page.evaluate(() => {
        if (window.__p10a2Trace) window.__p10a2Trace.visible = true;
        MC.people.state.mesh.visible = true;
        MC.people.state.enabled = true;
      });
      m = await metricsFor();
      await page.screenshot({ path: path.join(OUT, 'b', `${v.name}.png`) });
      results.push({ ...v, variant: 'B', ...m });
    }

    // ---- A small runtime cost footprint, so we can talk about renderer
    //      impact in the evaluation report, not just a visual guess.
    const baselineCost = await page.evaluate(() => {
      const r = MC.renderer.info.render;
      return { calls: r.calls, tris: r.triangles };
    });

    fs.writeFileSync(
      path.join(__dirname, 'captures.json'),
      JSON.stringify({ views: VIEWS, results, consoleErrors, baselineCost }, null, 2));
    console.log('records', results.length, 'consoleErrors', consoleErrors.length);
    console.log(`baseline cost calls=${baselineCost.calls} tris=${baselineCost.tris}`);
  } catch (e) {
    console.error('CRASH', e);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
