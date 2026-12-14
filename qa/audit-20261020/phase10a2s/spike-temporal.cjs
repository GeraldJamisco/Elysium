#!/usr/bin/env node
// ============================================================
// PHASE 10A.2S — temporal activity accumulation prototype.
//
// QA-only. No production source changes; the accumulator lives in the
// page and is disposed with the browser.
//
// Observed events (nothing invented, nothing planned-route inferred):
//   * TRAVERSAL: an agent's route leg index ADVANCES. One increment per
//     segment actually crossed, up to the observed leg delta.
//   * ARRIVAL: an agent's state TRANSITIONS to ARRIVED/ACTIVE at its
//     current dest node. Counted once per agent per transition.
//   * No event is counted from an unchanged state: unchanged ticks are
//     skipped by construction (a leg that has not moved counts nothing,
//     an agent that did not transition counts nothing).
//
// Two decay windows run simultaneously on the same observations:
//   D-S (short): time constant 15 s  — "just now" activity
//   D-L (long) : time constant 75 s  — "recent" activity
// Values are bounded at STRENGTH_CAP; decayed entries below 0.01 drop.
//
// Timeline: A and C-cold at T0; D-S captures once the short window is
// near steady state; D-L and C-warm captures near the long window's
// steady state. Accumulator ages are recorded per capture.
// ============================================================

const path = require('path');
const fs = require('fs');

let puppet;
try { puppet = require('puppeteer-core'); } catch {}
if (!puppet) {
  try { puppet = require(path.join('C:', 'Users', 't', 'AppData', 'Local', 'Temp', 'qa-deps', 'node_modules', 'puppeteer-core')); } catch {}
}
if (!puppet) { console.error('puppeteer-core not found'); process.exit(1); }

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
if (!chromePath) { console.error('Chrome not found'); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, 'screens');
for (const d of ['a', 'c', 'ds', 'dl', 'cwarm']) fs.mkdirSync(path.join(OUT, d), { recursive: true });

const VIEWS = [
  { name: 'eagle-140', dist: 140, pitch: 0.8, yaw: 0.35, tx: 0, tz: 0 },
  { name: 'eagle-220', dist: 220, pitch: 0.8, yaw: 0.35, tx: 0, tz: 0 },
  { name: 'eagle-340', dist: 340, pitch: 0.8, yaw: 0.35, tx: 0, tz: 0 },
  { name: 'eagle-500', dist: 500, pitch: 0.8, yaw: 0.35, tx: 0, tz: 0 },
];

// Secondary viewpoints for 140 and 340 only, so three medium views carry
// the areas the brief lists while the four heights stay single-framed.
const TARGETS = [
  { tag: 'hall', x: -36, z: -8, why: 'Community Hall forecourt' },
  { tag: 'residential', x: 19, z: -58, why: 'residential block south' },
  { tag: 'edge', x: 64, z: 64, why: 'settlement edge' },
];

(async () => {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  PHASE 10A.2S — temporal accumulation captures');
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

  const results = [];
  const accLog = [];

  try {
    await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForSelector('#mc-canvas', { timeout: 20000 });
    await page.bringToFront();
    await sleep(9000);

    // --- Enter Eagle via the register row (verified path) -------------
    for (let attempt = 0; attempt < 4; attempt++) {
      await page.evaluate(() => {
        const row = [...document.querySelectorAll('button, li, .reg-row, tr, a')]
          .find(el => el.textContent && el.textContent.trim().startsWith('Veridian Cap'));
        if (row) row.click();
      });
      await sleep(900);
      await page.evaluate(() =>
        document.querySelector('#nav-card.is-open .c-go:not(:disabled)')?.click());
      const t0 = Date.now();
      let ok = false;
      while (Date.now() - t0 < 12000) {
        const s = await page.evaluate(() => ({ s: MC.stageState.current, t: MC.stageState.transition }));
        if (s.s === 'eagle' && !s.t) { ok = true; break; }
        await sleep(250);
      }
      if (ok) break;
      console.log('eagle entry attempt ' + attempt + ' failed, retrying…');
    }
    await page.evaluate(() => document.querySelectorAll('.card-close').forEach(b => b.click()));
    await sleep(800);
    console.log('stage:', await page.evaluate(() => MC.stageState.current));

    // --- QA-only observation accumulator ------------------------------
    await page.evaluate(() => {
      const st = window.MC.people.state;
      const T = window.MC.THREE;
      if (window.__qaPoll) clearInterval(window.__qaPoll);
      if (window.__qaRibbons) { for (const g of window.__qaRibbons) window.MC.scene.remove(g); }
      if (window.__qaDestGroups) { for (const g of window.__qaDestGroups) window.MC.scene.remove(g); }

      const STRENGTH_CAP = 8;
      const TAU = { short: 15, long: 75 };

      const mkAcc = tau => ({
        tau,
        seg: new Map(),
        dest: new Map(),
        traversals: 0,
        arrivals: 0,
        age: 0,
      });

      const acc = {
        started: performance.now(),
        last: performance.now(),
        ticks: 0,
        skipsNoChange: 0,
        routeReassigns: 0,
        short: mkAcc(TAU.short),
        long: mkAcc(TAU.long),
        agent: new Map(),
      };
      window.__qaAcc = acc;

      const sv = a => (a.route && a.route[a.leg + 1] !== undefined
        ? (a.route[a.leg] < a.route[a.leg + 1] ? a.route[a.leg] + ':' + a.route[a.leg + 1]
                                               : a.route[a.leg + 1] + ':' + a.route[a.leg])
        : null);

      const decay = (m, dt, tau) => {
        const f = Math.exp(-dt / tau);
        for (const [k, v] of m) {
          const nv = v * f;
          if (nv < 0.01) m.delete(k); else m.set(k, nv);
        }
      };

      window.__qaPoll = setInterval(() => {
        const now = performance.now();
        const dt = Math.min(2, (now - acc.last) / 1000);
        if (dt <= 0) return;
        acc.last = now;
        acc.ticks++;
        acc.short.age += dt;
        acc.long.age += dt;

        for (const a of st.agents) {
          const prev = acc.agent.get(a.id);
          if (!prev) {
            acc.agent.set(a.id, { leg: a.leg, state: a.state, dest: a.dest, seg: sv(a) });
            continue;
          }
          // Traversal evidence ONLY on leg advance.
          if (a.leg > prev.leg && a.route && a.route.length > 1) {
            for (let i = prev.leg; i < Math.min(a.leg, a.route.length - 1); i++) {
              const key = a.route[i] < a.route[i + 1]
                ? a.route[i] + ':' + a.route[i + 1] : a.route[i + 1] + ':' + a.route[i];
              acc.short.seg.set(key, Math.min(STRENGTH_CAP, (acc.short.seg.get(key) || 0) + 1));
              acc.long.seg.set(key, Math.min(STRENGTH_CAP, (acc.long.seg.get(key) || 0) + 1));
              acc.short.traversals++;
              acc.long.traversals++;
            }
          } else if (a.leg === prev.leg && a.state === 'WALKING') {
            acc.skipsNoChange++;
          }
          if (a.leg < prev.leg) acc.routeReassigns++;

          // Arrival evidence ONLY on state transition into ARRIVED/ACTIVE.
          const arrivalNow = a.state === 'ARRIVED' || a.state === 'ACTIVE';
          const wasThere = prev.state === 'ARRIVED' || prev.state === 'ACTIVE';
          if (arrivalNow && !wasThere && typeof a.dest === 'number' && a.dest >= 0) {
            acc.short.dest.set(a.dest, Math.min(STRENGTH_CAP, (acc.short.dest.get(a.dest) || 0) + 1));
            acc.long.dest.set(a.dest, Math.min(STRENGTH_CAP, (acc.long.dest.get(a.dest) || 0) + 1));
            acc.short.arrivals++;
            acc.long.arrivals++;
          }
          acc.agent.set(a.id, { leg: a.leg, state: a.state, dest: a.dest, seg: sv(a) });
        }
        decay(acc.short.seg, dt, TAU.short);
        decay(acc.short.dest, dt, TAU.short);
        decay(acc.long.seg, dt, TAU.long);
        decay(acc.long.dest, dt, TAU.long);
      }, 250);

      // --- Builders -----------------------------------------------------
      // Movement ribbons (from accumulated strengths, bounded alpha) with a
      // small CURRENT bonus for segments the agent is walking right NOW —
      // this is the visible difference between current and fading history.
      const buildRibbons = which => {
        const A = acc[which];
        const segUse = new Map();
        for (const [k, v] of A.seg) segUse.set(k, v);
        // current legs, straight from today's live routes
        for (const a of st.agents) {
          const k = (() => {
            if (a.state !== 'WALKING' || !a.route) return null;
            const i = a.leg; const j = i + 1;
            if (a.route[j] === undefined) return null;
            return a.route[i] < a.route[j] ? a.route[i] + ':' + a.route[j] : a.route[j] + ':' + a.route[i];
          })();
          if (k && segUse.has(k)) segUse.set(k, { v: segUse.get(k), cur: 0.08 });
        }

        const group = new T.Group();
        group.name = 'qa-10a2s-movement-' + which;
        const mk = () => new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.3, depthWrite: false });
        let count = 0;
        for (const [k, entry] of segUse) {
          const v = typeof entry === 'number' ? entry : entry.v;
          const bonus = typeof entry === 'number' ? 0 : entry.cur;
          const [i, j] = k.split(':').map(Number);
          const n1 = st._net.nodes[i], n2 = st._net.nodes[j];
          if (!n1 || !n2) continue;
          const dx = n2.x - n1.x, dz = n2.z - n1.z;
          const len = Math.hypot(dx, dz);
          if (len < 0.5) continue;
          const alpha = Math.min(0.34, 0.07 + 0.09 * v + bonus);
          if (alpha < 0.05) continue;
          const mesh = new T.Mesh(new T.PlaneGeometry(len, 2.6), mk());
          mesh.material.opacity = alpha;
          mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
          mesh.position.set((n1.x + n2.x) / 2, 0.035, (n1.z + n2.z) / 2);
          mesh.renderOrder = 2;
          group.add(mesh);
          count++;
        }
        group.userData.count = count;
        return group;
      };

      // Destination patches — accumulations at nodes agents actually
      // arrived at, weighted by that building's real purpose.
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
      const buildDests = which => {
        const A = acc[which];
        // Current occupancy: agents actually at their destination right
        // now (ARRIVED/ACTIVE). Observed, bounded, adds to the
        // arrival-event strength so short windows are not blind.
        const occupancy = new Map();
        for (const a of st.agents) {
          const here = a.state === 'ARRIVED' || a.state === 'ACTIVE';
          if (here && typeof a.dest === 'number' && a.dest >= 0)
            occupancy.set(a.dest, (occupancy.get(a.dest) || 0) + 1);
        }
        const group = new T.Group();
        group.name = 'qa-10a2s-destinations-' + which;
        let count = 0;
        const nodeSet = new Set([...A.dest.keys(), ...occupancy.keys()]);
        for (const nodeIdx of nodeSet) {
          const n = st._net.nodes[nodeIdx];
          if (!n) continue;
          const p = nodeToPurpose.get(nodeIdx) || 'unknown';
          const v = A.dest.get(nodeIdx) || 0;
          const occ = Math.min(3, occupancy.get(nodeIdx) || 0);
          const alpha = Math.min(0.28, 0.10 * v * purposeFactor(p) + 0.06 * occ);
          if (alpha < 0.05) continue;
          const mesh = new T.Mesh(new T.PlaneGeometry(18, 14),
            new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: alpha, depthWrite: false }));
          mesh.rotation.x = -Math.PI / 2;
          mesh.position.set(n.x, 0.033, n.z);
          mesh.renderOrder = 2;
          group.add(mesh);
          count++;
        }
        group.userData.count = count;
        return group;
      };

      // Exposed to the harness: rebuild fresh from current accumulators.
      window.__qaAccBuild = which => {
        if (window.__qaRibbons?.[which]) window.MC.scene.remove(window.__qaRibbons[which]);
        if (window.__qaDestGroups?.[which]) window.MC.scene.remove(window.__qaDestGroups[which]);
        window.__qaRibbons = window.__qaRibbons || {};
        window.__qaDestGroups = window.__qaDestGroups || {};
        window.__qaRibbons[which] = buildRibbons(which);
        window.__qaDestGroups[which] = buildDests(which);
        window.MC.scene.add(window.__qaRibbons[which]);
        window.MC.scene.add(window.__qaDestGroups[which]);
        window.__qaRibbons[which].visible = false;
        window.__qaDestGroups[which].visible = false;
      };
      window.__qaAccToggle = (which, on) => {
        window.__qaRibbons[which].visible = !!on;
        window.__qaDestGroups[which].visible = !!on;
      };
      window.__qaAccNote = () => {
        const e = Date.now();
        const snap = which => {
          const A = acc[which];
          return {
            ageSec: +(A.age).toFixed(1),
            segCount: A.seg.size,
            destCount: A.dest.size,
            traversals: A.traversals,
            arrivals: A.arrivals,
            sumSegStrength: +[...A.seg.values()].reduce((s, v) => s + v, 0).toFixed(2),
          };
        };
        return {
          msSinceStart: +acc.short.age.toFixed(1),
          ticks: acc.ticks,
          skipsNoChange: acc.skipsNoChange,
          routeReassigns: acc.routeReassigns,
          short: snap('short'),
          long: snap('long'),
          agents: st.agents.length,
          walking: st.agents.filter(a => a.state === 'WALKING').length,
          failures: st.stats.failed !== undefined ? st.stats.failed : null,
        };
      };
    });

    // Camera helper
    const setCam = v => page.evaluate(v => {
      const e = MC.eagle;
      e.target.set(v.tx, 0, v.tz);
      e.distance = v.dist;
      e.pitch = v.pitch;
      e.yaw = v.yaw;
      MC.applyEagleCam();
    }, v);

    const metricsFor = async (v, capName) => page.evaluate(({ v, capName }) => {
      const r = MC.renderer.info.render;
      const which = window.__qaWhich;
      const note = which ? window.__qaAccNote() : null;
      const rib = which ? window.__qaRibbons[which] : null;
      const dst = which ? window.__qaDestGroups[which] : null;
      return {
        cap: capName,
        extra: v.tx !== 0 || v.tz !== 0 ? true : false,
        stage: MC.stageState.current,
        camY: +MC.camera.position.y.toFixed(1),
        target: [v.tx, v.tz],
        dist: v.dist,
        calls: r.calls, tris: r.triangles,
        aggMarkerVisible: MC.people.state.mesh.visible,
        ribbons: rib ? rib.userData.count : 0,
        destPatches: dst ? dst.userData.count : 0,
        acc: note,
      };
    }, { v, capName });

    const shot = async (dir, v, suffix) => {
      const file = suffix ? `${v.name}-${suffix}.png` : `${v.name}.png`;
      await page.screenshot({ path: path.join(OUT, dir, file) });
      return file;
    };

    // ---------- T0: A and C-cold at all heights -----------------------
    for (const v of VIEWS) {
      await setCam(v);
      // A: production aggregate markers only
      await page.evaluate(() => { MC.people.state.mesh.visible = true; if (window.__qaWhich) window.__qaAccToggle(window.__qaWhich, false); window.__qaWhich = null; });
      await shot('a', v);
      results.push(await metricsFor(v, v.name));

      // C: single-snapshot route+dest field (rebuilt fresh each capture
      // from the CURRENT held routes, exactly as in Phase 10A.2R)
      await page.evaluate(() => {
        // Rebuild a temporary C layer from held routes (same logic as R).
        const T = window.MC.THREE;
        const st = window.MC.people.state;
        if (window.__qaC) window.MC.scene.remove(window.__qaC);
        const group = new T.Group();
        group.name = 'qa-10a2s-c-snapshot';
        const mat = () => new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.2, depthWrite: false });
        const segUse = new Map();
        for (const a of st.agents) {
          if (a.state !== 'WALKING' || !a.route || a.route.length < 2) continue;
          for (let i = a.leg; i + 1 < a.route.length; i++) {
            const key = a.route[i] < a.route[i + 1] ? a.route[i] + ':' + a.route[i + 1] : a.route[i + 1] + ':' + a.route[i];
            segUse.set(key, (segUse.get(key) || 0) + 1);
          }
        }
        for (const [k, cnt] of segUse) {
          const [i, j] = k.split(':').map(Number);
          const n1 = st._net.nodes[i], n2 = st._net.nodes[j];
          if (!n1 || !n2) continue;
          const dx = n2.x - n1.x, dz = n2.z - n1.z, len = Math.hypot(dx, dz);
          if (len < 0.5) continue;
          const mesh = new T.Mesh(new T.PlaneGeometry(len, 2.4), mat());
          mesh.material.opacity = Math.min(0.5, 0.12 + 0.10 * cnt);
          mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
          mesh.position.set((n1.x + n2.x) / 2, 0.035, (n1.z + n2.z) / 2);
          mesh.renderOrder = 2;
          group.add(mesh);
        }
        const nodeToPurpose = new Map();
        if (st._doorOf) st._doorOf.forEach((nodeIdx, tag) => {
          const b = st._buildings.find(bb => bb.tag === tag);
          if (b) nodeToPurpose.set(nodeIdx, b.purpose);
        });
        const destUse = new Map();
        for (const a of st.agents) if (typeof a.dest === 'number' && a.dest >= 0)
          destUse.set(a.dest, (destUse.get(a.dest) || 0) + 1);
        const pf = p => (['civic','landmark','commercial','corner-shop','hall','market','shop','cafe'].includes(p) ? 1.6 : p === 'residence' ? 0.7 : 1.0);
        for (const [i, c] of destUse) {
          const n = st._net.nodes[i];
          if (!n) continue;
          const p = nodeToPurpose.get(i) || 'unknown';
          const alpha = Math.min(0.5, 0.10 * c * pf(p));
          const mesh = new T.Mesh(new T.PlaneGeometry(18, 14), mat());
          mesh.material.opacity = alpha;
          mesh.rotation.x = -Math.PI / 2;
          mesh.position.set(n.x, 0.033, n.z);
          mesh.renderOrder = 2;
          group.add(mesh);
        }
        window.__qaC = group;
        window.MC.scene.add(group);
        group.visible = true;
        MC.people.state.mesh.visible = false;
      });
      await page.evaluate(() => { window.__qaWhich = null; });
      await shot('c', v);
      results.push(await metricsFor(v, v.name + '-C'));
      // Restore
      await page.evaluate(() => { if (window.__qaC) window.__qaC.visible = false; MC.people.state.mesh.visible = true; });
    }

    // Secondary areas, A only (time-invariant baseline)
    for (const tgt of TARGETS) {
      for (const h of [140, 340]) {
        const v = { name: `eagle-${h}-${tgt.tag}`, dist: h, pitch: 0.8, yaw: 0.35, tx: tgt.x, tz: tgt.z };
        await setCam(v);
        await page.evaluate(() => { if (window.__qaC) window.__qaC.visible = false; if (window.__qaWhich) window.__qaAccToggle(window.__qaWhich, false); window.__qaWhich = null; MC.people.state.mesh.visible = true; });
        await shot('a', v);
        results.push(await metricsFor(v, v.name));
      }
    }

    // reset camera to center before waiting
    await setCam(VIEWS[0]);

    // ---------- Reload ack, monitor until short window is warm ---------
    const SHORT_WAIT =  60 * 1000;
    const LONG_WAIT = 170 * 1000;

    const waitAmbient = async until => {
      while (!(await until())) await sleep(500);
    };
    const ageMs = () => page.evaluate(() => performance.now() - window.__qaAcc.started);

    await waitAmbient(async () => (await ageMs()) >= SHORT_WAIT);

    // ---------- D-S captures (center + areas) --------------------------
    for (const v of VIEWS) {
      await setCam(v);
      await page.evaluate(() => {
        window.__qaAccBuild('short');
        window.__qaWhich = 'short';
        window.__qaAccToggle('short', true);
        if (window.__qaC) window.__qaC.visible = false;
        MC.people.state.mesh.visible = false;
      });
      await shot('ds', v);
      results.push(await metricsFor(v, v.name + '-DS'));
      await page.evaluate(() => { window.__qaAccToggle('short', false); });
    }
    for (const tgt of TARGETS) {
      for (const h of [140, 340]) {
        const v = { name: `eagle-${h}-${tgt.tag}`, dist: h, pitch: 0.8, yaw: 0.35, tx: tgt.x, tz: tgt.z };
        await setCam(v);
        await page.evaluate(() => {
          window.__qaAccBuild('short');
          window.__qaWhich = 'short';
          window.__qaAccToggle('short', true);
          if (window.__qaC) window.__qaC.visible = false;
          MC.people.state.mesh.visible = false;
        });
        await shot('ds', v);
        results.push(await metricsFor(v, v.name + '-DS'));
      }
    }
    await setCam(VIEWS[0]);

    await waitAmbient(async () => (await ageMs()) >= LONG_WAIT);

    // ---------- D-L captures (center + areas) + C-warm -----------------
    for (const v of VIEWS) {
      await setCam(v);
      await page.evaluate(() => {
        window.__qaAccBuild('long');
        window.__qaWhich = 'long';
        window.__qaAccToggle('long', true);
        if (window.__qaC) window.__qaC.visible = false;
        MC.people.state.mesh.visible = false;
      });
      await shot('dl', v);
      results.push(await metricsFor(v, v.name + '-DL'));
      await page.evaluate(() => { window.__qaAccToggle('long', false); });

      // C-warm: same C definition, captured later, to expose the
      // warm-vs-cold difference explicitly.
      if (v.tx === 0 && v.tz === 0) {
        await page.evaluate(() => {
          // rebuild C group exactly like the T0 builder
          const T = window.MC.THREE;
          const st = window.MC.people.state;
          if (window.__qaC) window.MC.scene.remove(window.__qaC);
          const group = new T.Group();
          group.name = 'qa-10a2s-c-warm';
          const mat = () => new T.MeshBasicMaterial({ color: 0xb08968, transparent: true, opacity: 0.2, depthWrite: false });
          const segUse = new Map();
          for (const a of st.agents) {
            if (a.state !== 'WALKING' || !a.route || a.route.length < 2) continue;
            for (let i = a.leg; i + 1 < a.route.length; i++) {
              const key = a.route[i] < a.route[i + 1] ? a.route[i] + ':' + a.route[i + 1] : a.route[i + 1] + ':' + a.route[i];
              segUse.set(key, (segUse.get(key) || 0) + 1);
            }
          }
          for (const [k, cnt] of segUse) {
            const [i, j] = k.split(':').map(Number);
            const n1 = st._net.nodes[i], n2 = st._net.nodes[j];
            if (!n1 || !n2) continue;
            const dx = n2.x - n1.x, dz = n2.z - n1.z, len = Math.hypot(dx, dz);
            if (len < 0.5) continue;
            const mesh = new T.Mesh(new T.PlaneGeometry(len, 2.4), mat());
            mesh.material.opacity = Math.min(0.5, 0.12 + 0.10 * cnt);
            mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(dz, dx));
            mesh.position.set((n1.x + n2.x) / 2, 0.035, (n1.z + n2.z) / 2);
            mesh.renderOrder = 2;
            group.add(mesh);
          }
          const nodeToPurpose = new Map();
          if (st._doorOf) st._doorOf.forEach((nodeIdx, tag) => {
            const b = st._buildings.find(bb => bb.tag === tag);
            if (b) nodeToPurpose.set(nodeIdx, b.purpose);
          });
          const destUse = new Map();
          for (const a of st.agents) if (typeof a.dest === 'number' && a.dest >= 0)
            destUse.set(a.dest, (destUse.get(a.dest) || 0) + 1);
          const pf = p => (['civic','landmark','commercial','corner-shop','hall','market','shop','cafe'].includes(p) ? 1.6 : p === 'residence' ? 0.7 : 1.0);
          for (const [i, c] of destUse) {
            const n = st._net.nodes[i];
            if (!n) continue;
            const p = nodeToPurpose.get(i) || 'unknown';
            const alpha = Math.min(0.5, 0.10 * c * pf(p));
            const mesh = new T.Mesh(new T.PlaneGeometry(18, 14), mat());
            mesh.material.opacity = alpha;
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(n.x, 0.033, n.z);
            mesh.renderOrder = 2;
            group.add(mesh);
          }
          window.__qaC = group;
          window.MC.scene.add(group);
          group.visible = true;
          MC.people.state.mesh.visible = false;
        });
        await shot('cwarm', v);
        results.push(await metricsFor(v, v.name + '-CWARM'));
        await page.evaluate(() => { if (window.__qaC) window.__qaC.visible = false; });
      }
    }
    for (const tgt of TARGETS) {
      for (const h of [140, 340]) {
        const v = { name: `eagle-${h}-${tgt.tag}`, dist: h, pitch: 0.8, yaw: 0.35, tx: tgt.x, tz: tgt.z };
        await setCam(v);
        await page.evaluate(() => {
          window.__qaAccBuild('long');
          window.__qaWhich = 'long';
          window.__qaAccToggle('long', true);
          if (window.__qaC) window.__qaC.visible = false;
          MC.people.state.mesh.visible = false;
        });
        await shot('dl', v);
        results.push(await metricsFor(v, v.name + '-DL'));
      }
    }

    // Final accumulator note and restore
    await page.evaluate(() => {
      if (window.__qaC) window.MC.scene.remove(window.__qaC);
      if (window.__qaRibbons) for (const k of Object.keys(window.__qaRibbons)) window.MC.scene.remove(window.__qaRibbons[k]);
      if (window.__qaDestGroups) for (const k of Object.keys(window.__qaDestGroups)) window.MC.scene.remove(window.__qaDestGroups[k]);
      MC.people.state.mesh.visible = true;
    });
    accLog.push(await page.evaluate(() => window.__qaAccNote()));

    fs.writeFileSync(path.join(__dirname, 'captures.json'),
      JSON.stringify({ views: VIEWS, targets: TARGETS, results, accLog, consoleErrors }, null, 2));
    console.log('records', results.length, 'accLog', JSON.stringify(accLog), 'consoleErrors', consoleErrors.length);
  } catch (e) {
    console.error('CRASH', e);
    console.log('accLog', JSON.stringify(accLog));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

