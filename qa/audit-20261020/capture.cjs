#!/usr/bin/env node
// Audit-only capture harness. Read-only: it drives the running app through
// its public DOM and window.MC hooks, and writes evidence into qa/audit-20261020.
// Not part of the game; no project source is modified.

const path = require('path');
const fs = require('fs');
let puppet;
try { puppet = require(path.join(process.env.TEMP || '/tmp', 'node_modules', 'puppeteer-core')); } catch {}
if (!puppet) { try { puppet = require('puppeteer-core'); } catch {} }
if (!puppet) { console.error('puppeteer-core not found'); process.exit(1); }

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
if (!chromePath) { console.error('Chrome not found'); process.exit(1); }

const OUT = path.join(__dirname, 'screens');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = { console: [], views: [], search: {}, walk: {}, interior: {}, people: null, errors: [] };

(async () => {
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
  const pages = await browser.pages();
  const page = pages[0];
  page.on('console', m => results.console.push({ type: m.type(), text: m.text() }));
  page.on('pageerror', e => results.errors.push(String(e)));

  const stage = () => page.evaluate(() => ({
    stage: window.MC?.stageState?.current,
    transition: window.MC?.stageState?.transition,
    ws: window.MC?.ws?.active,
    interior: window.MC?.ws?.interiorId || null,
  }));
  const waitFor = async (fn, ms = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await fn()) return true;
      await sleep(200);
    }
    return false;
  };
  const shot = async name => {
    await sleep(500);
    await page.screenshot({ path: path.join(OUT, name) });
    console.log('shot', name);
  };
  const metrics = async name => {
    const m = await page.evaluate(() => {
      const M = window.MC;
      const info = M.renderer.info.render;
      const p = M.people.summary();
      let meshes = 0, visibleMeshes = 0;
      M.scene.traverse(o => { if (o.isMesh) { meshes++; if (o.visible) visibleMeshes++; } });
      return {
        stage: M.stageState.current,
        camera: M.camera.position.toArray().map(v => +v.toFixed(2)),
        eagle: { target: M.eagle.target.toArray().map(v => +v.toFixed(2)), dist: +M.eagle.distance.toFixed(1), pitch: +M.eagle.pitch.toFixed(3), yaw: +M.eagle.yaw.toFixed(3) },
        calls: info.calls, tris: info.triangles,
        meshes, visibleMeshes,
        bodies: M.collisionRegistry.getBodies().length,
        bodyTypes: M.collisionRegistry.getBodies().reduce((a, b) => (a[b.type] = (a[b.type] || 0) + 1, a), {}),
        people: { population: p.population, active: p.active, drawn: p.drawn, clusters: M.people.state.stats.clusters, mode: M.people.state.stats.mode, byActivity: p.byActivity, byState: p.byState },
        chunks: M.procWorld && M.procWorld.chunks ? M.procWorld.chunks.size : (M.procWorld && M.procWorld.stats ? M.procWorld.stats : null),
      };
    });
    m.name = name;
    results.views.push(m);
    return m;
  };
  const setEagle = async (v) => {
    await page.evaluate(v => {
      const e = window.MC.eagle;
      e.target.x = v.tx || 0; e.target.z = v.tz || 0; e.target.y = 0;
      e.distance = v.dist; e.pitch = v.pitch; e.yaw = v.yaw;
      window.MC.applyEagleCam();
    }, v);
    await sleep(1800);
  };

  console.log('Loading');
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#mc-canvas', { timeout: 20000 });
  await sleep(9000);
  results.orbit = await metrics('orbit');
  await shot('01-orbit.png');

  // Real navigation: pin -> site card -> commit.
  let entered = false;
  for (let attempt = 0; attempt < 25 && !entered; attempt++) {
    const pin = await page.evaluate(() => window.MC.getPinScreen('Veridian Cap'));
    if (pin && pin.visible) {
      await page.mouse.click(pin.x, pin.y);
      await sleep(600);
      const go = await page.$('#nav-card.is-open .c-go:not(:disabled)');
      if (go) {
        await go.click();
        entered = true;
      }
    } else {
      await page.mouse.move(800, 340); await page.mouse.down();
      await page.mouse.move(420, 340, { steps: 20 }); await page.mouse.up();
      await sleep(400);
    }
  }
  results.navigation = { entered };
  await waitFor(async () => { const s = await stage(); return s.stage === 'eagle' && !s.transition; }, 30000);
  results.navigation.after = await stage();

  await page.evaluate(() => {
    document.querySelectorAll('.card-close').forEach(b => b.click());
    const r = document.getElementById('nav-reg-toggle');
    if (r && r.getAttribute('aria-expanded') === 'true') r.click();
  });
  await sleep(800);

  const EAGLE_VIEWS = [
    { name: 'eagle-300', dist: 300, pitch: 1.44, yaw: 0.35 },
    { name: 'eagle-220', dist: 220, pitch: 1.02, yaw: 0.65 },
    { name: 'eagle-140', dist: 140, pitch: 0.80, yaw: 0.35 },
    { name: 'eagle-500', dist: 500, pitch: 1.10, yaw: 0.45 },
  ];
  for (const v of EAGLE_VIEWS) {
    await setEagle(v);
    await metrics(v.name);
    await shot(`02-${v.name}.png`);
  }

  // Search from Eagle, then arrive at the named place.
  await page.click('#ns-toggle');
  await sleep(300);
  await page.evaluate(() => {
    const i = document.querySelector('#ns-input');
    i.value = 'hall'; i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(400);
  results.search.eagle = await page.evaluate(() => ({
    open: !!document.querySelector('#nav-search.is-open'),
    query: document.querySelector('#ns-input')?.value,
    results: [...document.querySelectorAll('.ns-item')].map(li => li.innerText.replace(/\s+/g, ' ').trim()),
  }));
  await shot('03-search-hall.png');
  await page.keyboard.press('Enter');
  await sleep(1800);
  results.search.eagle.targetAfter = await page.evaluate(() => window.MC.eagle.target.toArray().map(v => +v.toFixed(2)));
  await page.keyboard.press('f');
  await waitFor(async () => (await stage()).stage === 'walk', 20000);
  await sleep(1000);
  results.walk.afterSearch = await page.evaluate(() => ({
    stage: window.MC.stageState.current,
    pos: window.MC.camera.position.toArray().map(v => +v.toFixed(2)),
    interior: window.MC.ws.interiorId || null,
  }));
  await metrics('walk-hall');
  await shot('04-walk-hall.png');

  // Interior entry through the real E interaction.
  await page.evaluate(() => {
    const h = window.MC.hallDef;
    window.MC.camera.position.set(h.entrance.x, 2.05, h.entrance.z);
    window.MC.camera.quaternion.setFromEuler(new window.MC.THREE.Euler(0, Math.PI / 2, 0, 'YXZ'));
  });
  await sleep(400);
  await page.keyboard.press('e');
  await sleep(1200);
  results.interior = await page.evaluate(() => ({
    interiorId: window.MC.ws.interiorId || null,
    interiorsVisible: !!window.MC.scene.getObjectByName('interiors')?.visible,
    pos: window.MC.camera.position.toArray().map(v => +v.toFixed(2)),
    hallPanes: window.MC.hallPanes,
  }));
  await metrics('interior');
  await shot('05-interior.png');

  // Exit, then stand on The Green for a human-scale view.
  await page.evaluate(() => {
    const h = window.MC.hallDef;
    window.MC.camera.position.set(h.exitDoor.x, 2.05, h.exitDoor.z);
  });
  await sleep(300);
  await page.keyboard.press('e');
  await sleep(600);
  await page.evaluate(() => {
    window.MC.camera.position.set(0, 2.05, 11.5);
    window.MC.camera.quaternion.setFromEuler(new window.MC.THREE.Euler(0, 0, 0, 'YXZ'));
  });
  await sleep(1200);
  results.walk.green = await page.evaluate(() => ({
    pos: window.MC.camera.position.toArray().map(v => +v.toFixed(2)),
    stage: window.MC.stageState.current,
    people: window.MC.people.summary(),
  }));
  await metrics('walk-green');
  await shot('06-walk-green.png');

  // Walk search panel, showing the waypoint interaction without teleporting.
  await page.click('#ns-toggle');
  await sleep(300);
  await page.evaluate(() => {
    const i = document.querySelector('#ns-input');
    i.value = 'reach'; i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(400);
  results.search.walk = await page.evaluate(() => ({
    open: !!document.querySelector('#nav-search.is-open'),
    results: [...document.querySelectorAll('.ns-item')].map(li => li.innerText.replace(/\s+/g, ' ').trim()),
  }));
  await shot('07-search-walk.png');
  await page.keyboard.press('Escape');
  await sleep(300);

  // Human-scale street view at the authored spawn.
  await page.evaluate(() => {
    window.MC.camera.position.set(-22, 2.05, -30.75);
    window.MC.camera.quaternion.setFromEuler(new window.MC.THREE.Euler(0, 0, 0, 'YXZ'));
  });
  await sleep(1200);
  await metrics('walk-spawn');
  await shot('08-walk-spawn.png');

  results.people = await page.evaluate(() => window.MC.people.summary());
  results.consoleWarnings = results.console.filter(m => m.type === 'warning').slice(0, 20);
  results.consoleErrors = results.console.filter(m => m.type === 'error').slice(0, 20);

  fs.writeFileSync(path.join(__dirname, 'live-audit.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify({
    navigation: results.navigation,
    search: results.search,
    walk: results.walk.afterSearch,
    interior: results.interior,
    views: results.views.map(v => ({ name: v.name, calls: v.calls, tris: v.tris, mode: v.people.mode, drawn: v.people.drawn, clusters: v.people.clusters })),
    consoleErrors: results.consoleErrors.length,
    consoleWarnings: results.consoleWarnings.length,
  }, null, 2));

  await browser.close();
})().catch(async e => {
  console.error('CRASH', e);
  try { fs.writeFileSync(path.join(__dirname, 'capture-crash.txt'), String(e.stack || e)); } catch {}
  process.exit(1);
});
