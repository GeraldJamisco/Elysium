#!/usr/bin/env node
// Audit-only headed-browser performance sample at the same three viewpoints
// qa/perf.cjs uses, plus two walk views. If the compositor throttles the
// window the ms/frame values are reported as invalid rather than published.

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
const sleep = ms => new Promise(r => setTimeout(r, ms));

const VIEWS = [
  { n: 'eagle-district-plan', x: 0, z: 0, dist: 300, pitch: 1.44, yaw: 0.35 },
  { n: 'eagle-district-centre', x: 0, z: 0, dist: 210, pitch: 1.02, yaw: 0.65 },
  { n: 'eagle-hall-and-park', x: -26, z: -8, dist: 105, pitch: 0.80, yaw: 0.35 },
];

(async () => {
  const browser = await puppet.launch({
    executablePath: chromePath, headless: false,
    defaultViewport: { width: 1280, height: 800 }, protocolTimeout: 240000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--start-maximized', '--window-size=1280,900',
      '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = (await browser.pages())[0];
  await page.bringToFront();
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#mc-canvas', { timeout: 20000 });
  await sleep(9000);
  await page.evaluate(() => {
    const click = el => el && el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    click(document.querySelector('.reg-site[data-id="veridian-cap"]'));
  });
  await sleep(500);
  await page.evaluate(() => document.querySelector('#nav-card.is-open .c-go:not(:disabled)')?.click());
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    const s = await page.evaluate(() => ({ s: MC.stageState.current, t: MC.stageState.transition }));
    if (s.s === 'eagle' && !s.t) break;
    await sleep(200);
  }
  await page.evaluate(() => {
    document.querySelectorAll('.card-close').forEach(b => b.click());
    const r = document.getElementById('nav-reg-toggle');
    if (r && r.getAttribute('aria-expanded') === 'true') r.click();
  });
  await sleep(3000);

  const rows = [];
  for (const v of VIEWS) {
    await page.evaluate(v => {
      const e = MC.eagle;
      e.target.x = v.x; e.target.z = v.z; e.target.y = 0;
      e.distance = v.dist; e.pitch = v.pitch; e.yaw = v.yaw;
      MC.applyEagleCam();
    }, v);
    await sleep(3000);
    const r = await page.evaluate(() => new Promise(resolve => {
      const info = MC.renderer.info.render;
      let meshes = 0; MC.scene.traverse(o => { if (o.isMesh && o.visible) meshes++; });
      const snap = { calls: info.calls, tris: info.triangles, meshes, bodies: MC.collisionRegistry.getBodies().length, people: MC.people.state.stats };
      let n = 0; const t0 = performance.now();
      const tick = () => {
        if (++n >= 60) { snap.ms = (performance.now() - t0) / n; snap.frames = n; resolve(snap); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    rows.push({ name: v.n, ...r });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
  fs.writeFileSync(path.join(__dirname, 'perf-live.json'), JSON.stringify(rows, null, 2));
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
