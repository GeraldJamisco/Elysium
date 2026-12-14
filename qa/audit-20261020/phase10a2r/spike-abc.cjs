#!/usr/bin/env node
// ============================================================
// PHASE 10A.2R — data-driven activity-representation prototype.
//
// QA-only. Production source files are not touched.
// Everything lives under qa/audit-20261020/phase10a2r/.
//
// What this experiment does:
//   * drives the live app through the browser,
//   * enters Eagle,
//   * at 140 / 220 / 340 / 500 m, captures the same camera under
//     three representations:
//       A  = the existing aggregate human markers (production)
//       B  = a presence layer from the real current agents
//       C  = a destination/movement-weighted use field, also from
//            real current agents and real district purposes
//   * then compares them by image diff and by renderer statistics.
//
// The B and C layers are created only in the page and are disposed
// with the browser. There is no production field, no new agent, and
// no change to Walk, routing or any game rule.
// ============================================================

const path = require('path');
const fs = require('fs');

let puppet;
try { puppet = require('puppeteer-core'); } catch {}
if (!puppet) {
  try { puppet = require(path.join('C:', 'Users', 't', 'AppData', 'Local', 'Temp', 'qa-deps', 'node_modules', 'puppeteer-core')); } catch {}
}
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

// The four Eagle heights used for comparison. Same pitch/yaw/target for
// every variant at the same height, so the only thing that changes is
// the representation layer.
const VIEWS = [
  { name: 'eagle-140', dist: 140, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-220', dist: 220, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-340', dist: 340, pitch: 0.8, yaw: 0.35 },
  { name: 'eagle-500', dist: 500, pitch: 0.8, yaw: 0.35 },
];

(async () => {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  PHASE 10A.2R — data-driven activity prototype');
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
    let entered = false;
    for (let attempt = 0; attempt < 4 && !entered; attempt++) {
      // Click the Veridian Cap row in the Survey Register — same act as a
      // pin click per the app's own design note — then press GO.
      await page.evaluate(() => {
        const row = [...document.querySelectorAll('button, li, .reg-row, tr, a')]
          .find(el => el.textContent && el.textContent.trim().startsWith('Veridian Cap'));
        if (row) row.click();
      });
      await sleep(900);
      await page.evaluate(() =>
        document.querySelector('#nav-card.is-open .c-go:not(:disabled)')?.click());
      const t0 = Date.now();
      while (Date.now() - t0 < 12000) {
        const s = await page.evaluate(() => ({ s: MC.stageState.current, t: MC.stageState.transition }));
        if (s.s === 'eagle' && !s.t) { entered = true; break; }
        await sleep(250);
      }
      if (!entered) console.log('eagle entry attempt ' + attempt + ' failed, retrying…');
    }
    if (!entered) {
      // QA-only fallback: use the app's own public entry hook.
      console.log('falling back to MC.enterEagle()');
      await page.evaluate(() => { MC.enterEagle(); });
      await sleep(3000);
    }
    console.log('entered eagle:', entered,
      await page.evaluate(() => MC.stageState.current));
    await page.evaluate(() => document.querySelectorAll('.card-close').forEach(b => b.click()));
    await sleep(800);

    // ============================================================
    // Build the two non-production experiment layers from real data.
    //
    // B: presence layer.
    //     One small patch per agent, using agents' actual current x/z
    //     and their actual activity/state.  No invented destinations.
    //
    // C: use field.
    //     Built from:
    //       * current agent positions,
    //       * their actual route/destination,
    //       * and the *actual purpose* of the building the agent's
    //         current destination maps to. Public/civic/commercial
    //         destinations carry more visual weight than quiet
    //         residential ground.
    //
    // Both layers are subtle, deterministic and disposed with the page.
    // ============================================================
    await page.evaluate(() => {
      const T = window.MC.THREE;
      if (window.__p10a2rB) { window.MC.scene.remove(window.__p10a2rB); window.__p10a2rB = null; }
      if (window.__p10a2rC) { window.MC.scene.remove(window.__p10a2rC); window.__p10a2rC = null; }

      const st = window.MC.people.state;
      const net = st._net ? st._net : null;
      const agents = st.agents || [];

      // --- B: restrained presence field --------------------------------
      const matB = () => new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.10, depthWrite: false });
      const groupB = new T.Group();
      groupB.name = 'qa-10a2r-presence-field';

      const addPatchB = (x, z, w, d, alpha) => {
        const mesh = new T.Mesh(new T.PlaneGeometry(w, d), matB());
        mesh.material.opacity = Math.min(0.3, alpha);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, 0.033, z);
        mesh.renderOrder = 2;
        groupB.add(mesh);
      };

      agents.forEach(a => {
        // State weighting is data, not invention:
        //   WALKING -> strongest (real movement)
        //   ARRIVED / ACTIVE -> medium (a person is there)
        //   SPAWN / DEPARTING -> weakest (still a person, but less "use")
        const base = a.state === 'WALKING' ? 0.16
                   : (a.state === 'ARRIVED' || a.state === 'ACTIVE') ? 0.14
                   : 0.10;
        addPatchB(a.x, a.z, 12, 9, base);
      });

      window.MC.scene.add(groupB);
      groupB.visible = false;
      window.__p10a2rB = groupB;

      // --- C: destination/use-weighted field ---------------------------
      const matC = () => new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.16, depthWrite: false });
      const groupC = new T.Group();
      groupC.name = 'qa-10a2r-use-field';

      const addPatchC = (x, z, w, d, alpha) => {
        const mesh = new T.Mesh(new T.PlaneGeometry(w, d), matC());
        mesh.material.opacity = Math.min(0.35, alpha);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, 0.033, z);
        mesh.renderOrder = 2;
        groupC.add(mesh);
      };

      // This layer is intentionally sparse and purpose-driven. It is
      // not a heatmap and it is not a "generic activity" field.
      //
      // C has two ingredients, both from the live simulation snapshot:
      //   1. ROUTE RIBBONS — for every agent that currently has a route
      //      (WALKING), each consecutive node pair in that agent's
      //      a.route contributes one use count per pednet segment.
      //      A segment with n uses gets a thin warm ribbon whose alpha
      //      is 0.12 + 0.10 * uses, bounded at 0.5. Width is 2.4 m so a
      //      single crossing moment never widens a street.
      //   2. DESTINATION PATCHES — agents' real dest node indices are
      //      mapped back through _doorOf to their building's actual
      //      purpose. Public/civic/commercial destinations weigh more
      //      than residential ones, in proportion to how many agents
      //      are actually heading there. alpha = min(0.5, 0.10 * uses
      //      * purposeFactor), sized 18x14 m over the destination's
      //      doorway area.
      // Nothing outside the routes agents actually hold right now is
      // drawn; unused streets stay untouched.
      const ribbon = (x1, z1, x2, z2, alpha) => {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) return;
        const mesh = new T.Mesh(new T.PlaneGeometry(len, 2.4), matC());
        mesh.material.opacity = Math.min(0.5, alpha);
        mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
        mesh.position.set((x1 + x2) / 2, 0.035, (z1 + z2) / 2);
        mesh.renderOrder = 2;
        groupC.add(mesh);
      };

      const segUse = new Map();
      agents.forEach(a => {
        if (a.state !== 'WALKING' || !a.route || a.route.length < 2) return;
        for (let i = a.leg; i + 1 < a.route.length; i++) {
          const key = a.route[i] < a.route[i + 1]
            ? a.route[i] + ':' + a.route[i + 1]
            : a.route[i + 1] + ':' + a.route[i];
          segUse.set(key, (segUse.get(key) || 0) + 1);
        }
      });
      segUse.forEach((count, key) => {
        const [i, j] = key.split(':').map(Number);
        const n1 = net.nodes[i], n2 = net.nodes[j];
        if (!n1 || !n2) return;
        ribbon(n1.x, n1.z, n2.x, n2.z, 0.12 + 0.10 * count);
      });

      // destination -> purpose, via the real door mapping
      const nodeToPurpose = new Map();
      if (st._doorOf) {
        st._doorOf.forEach((nodeIdx, tag) => {
          const b = st._buildings.find(bb => bb.tag === tag);
          if (b) nodeToPurpose.set(nodeIdx, b.purpose);
        });
      }
      const purposeFactor = p => {
        switch (p) {
          case 'civic': case 'landmark': case 'commercial': case 'corner-shop':
          case 'hall': case 'market': case 'shop': case 'cafe':
            return 1.6;
          case 'residence':
            return 0.7;
          default:
            return 1.0;
        }
      };
      const destUse = new Map();
      agents.forEach(a => {
        if (typeof a.dest === 'number' && a.dest >= 0)
          destUse.set(a.dest, (destUse.get(a.dest) || 0) + 1);
      });
      destUse.forEach((count, i) => {
        const n = net.nodes[i];
        if (!n) return;
        const p = nodeToPurpose.get(i) || 'unknown';
        addPatchC(n.x, n.z, 18, 14,
          Math.min(0.5, 0.10 * count * purposeFactor(p)));
      });

      // Diagnostic counters, recorded by the capture harness.
      window.__p10a2rInfo = {
        routeSegments: segUse.size,
        destTargets: destUse.size,
        walkingWithRoute: agents.filter(a => a.state === 'WALKING' && a.route && a.route.length >= 2).length,
        agents: agents.length,
      };

      window.MC.scene.add(groupC);
      groupC.visible = false;
      window.__p10a2rC = groupC;

      // Utility toggles so the capture loop can switch variants cleanly.
      window.__p10a2rToggle = (variant, on) => {
        if (variant === 'b' && window.__p10a2rB) window.__p10a2rB.visible = !!on;
        if (variant === 'c' && window.__p10a2rC) window.__p10a2rC.visible = !!on;
      };
    });

    const results = [];
    for (const v of VIEWS) {
      // Camera setup: same for A, B, C at this height.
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
        return {
          stage: MC.stageState.current,
          camY: +MC.camera.position.y.toFixed(1),
          camera: MC.camera.position.toArray().map(x => +x.toFixed(2)),
          calls: r.calls,
          tris: r.triangles,
          bPatches: window.__p10a2rB ? window.__p10a2rB.children.length : 0,
          cPatches: window.__p10a2rC ? window.__p10a2rC.children.length : 0,
          walkingAgents: window.MC.people.state.agents.filter(a => a.state === 'WALKING').length,
          info: window.__p10a2rInfo || null,
          traceB: !!window.__p10a2rB?.visible,
          traceC: !!window.__p10a2rC?.visible,
          aggregateVisible: p.mesh.visible,
          byActivity: MC.people.summary().byActivity,
        };
      });

      // ---- A: existing aggregate human markers -------------------------
      await page.evaluate(() => {
        window.__p10a2rToggle('b', false);
        window.__p10a2rToggle('c', false);
        MC.people.state.enabled = true;
        MC.people.state.mesh.visible = true;
      });
      let m = await metricsFor();
      if (m.stage !== 'eagle') throw new Error('not in eagle stage; aborting before capture');
      await page.screenshot({ path: path.join(OUT, 'a', `${v.name}.png`) });
      results.push({ ...v, variant: 'A', ...m });

      // ---- B: restrained presence field ---------------------------------
      await page.evaluate(() => {
        window.__p10a2rToggle('b', true);
        MC.people.state.mesh.visible = false;
      });
      m = await metricsFor();
      if (m.stage !== 'eagle') throw new Error('not in eagle stage on B');
      await page.screenshot({ path: path.join(OUT, 'b', `${v.name}.png`) });
      results.push({ ...v, variant: 'B', ...m });

      // ---- C: destination/use-weighted field -----------------------------
      await page.evaluate(() => {
        window.__p10a2rToggle('b', false);
        window.__p10a2rToggle('c', true);
      });
      m = await metricsFor();
      if (m.stage !== 'eagle') throw new Error('not in eagle stage on C');
      await page.screenshot({ path: path.join(OUT, 'c', `${v.name}.png`) });
      results.push({ ...v, variant: 'C', ...m });

      // restore A for the next view
      await page.evaluate(() => {
        window.__p10a2rToggle('c', false);
        MC.people.state.mesh.visible = true;
      });
    }

    fs.writeFileSync(
      path.join(__dirname, 'captures.json'),
      JSON.stringify({ views: VIEWS, results, consoleErrors }, null, 2));
    console.log('records', results.length, 'consoleErrors', consoleErrors.length);
  } catch (e) {
    console.error('CRASH', e);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
