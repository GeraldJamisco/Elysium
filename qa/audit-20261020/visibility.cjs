#!/usr/bin/env node
// Audit-only visibility experiment for Phase 10A.1 aggregate markers.
// Captures the same Eagle view with and without the people mesh, then measures
// the exact pixels contributed by the representation. No project source is touched.

const path = require('path');
const fs = require('fs');
const { PNG } = require('pngjs');
let puppet;
try { puppet = require(path.join(process.env.TEMP || '/tmp', 'node_modules', 'puppeteer-core')); } catch {}
if (!puppet) { try { puppet = require('puppeteer-core'); } catch {} }
if (!puppet) { console.error('puppeteer-core not found'); process.exit(1); }

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = path.join(__dirname, 'visibility');
fs.mkdirSync(OUT, { recursive: true });

const VIEWS = [
  { name: 'alt-090-individual', dist: 140, pitch: 0.87, expect: 'individual' },
  { name: 'alt-140-aggregate', dist: 220, pitch: 0.88, expect: 'aggregate' },
  { name: 'alt-220-aggregate', dist: 300, pitch: 0.75, expect: 'aggregate' },
  { name: 'alt-340-aggregate', dist: 420, pitch: 0.62, expect: 'aggregate' },
  { name: 'alt-500-aggregate', dist: 560, pitch: 0.47, expect: 'aggregate' },
];

function analyse(aFile, bFile) {
  const a = PNG.sync.read(fs.readFileSync(aFile));
  const b = PNG.sync.read(fs.readFileSync(bFile));
  const n = Math.min(a.data.length, b.data.length);
  let changed = 0, warm = 0;
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let i = 0; i < n; i += 4) {
    const dr = Math.abs(a.data[i] - b.data[i]);
    const dg = Math.abs(a.data[i + 1] - b.data[i + 1]);
    const db = Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (dr + dg + db > 24) {
      changed++;
      const x = (i / 4) % a.width, y = Math.floor((i / 4) / a.width);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (a.data[i] > a.data[i + 1] * 1.08 && a.data[i] > a.data[i + 2] * 1.25) warm++;
    }
  }
  return {
    width: a.width, height: a.height, changed, warm,
    bbox: changed ? { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 } : null,
  };
}

(async () => {
  const browser = await puppet.launch({
    executablePath: chromePath, headless: false,
    defaultViewport: { width: 1280, height: 800 }, protocolTimeout: 240000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--start-maximized', '--window-size=1280,900',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = (await browser.pages())[0];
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
  await page.evaluate(() => document.querySelectorAll('.card-close').forEach(b => b.click()));
  await sleep(800);

  const results = [];
  for (const v of VIEWS) {
    await page.evaluate(v => {
      const e = MC.eagle;
      e.target.set(0, 0, 0); e.distance = v.dist; e.pitch = v.pitch; e.yaw = 0.55;
      MC.applyEagleCam();
    }, v);
    await sleep(2500);

    const stats = await page.evaluate(() => {
      MC.people.state.enabled = false; // freeze matrices so both frames show the same people
      return {
        mode: MC.people.state.stats.mode,
        drawn: MC.people.state.stats.drawn,
        clusters: MC.people.state.stats.clusters,
        camY: +MC.camera.position.y.toFixed(1),
        cam: MC.camera.position.toArray().map(v => +v.toFixed(1)),
        peopleVisible: MC.people.state.mesh.visible,
      };
    });
    const withFile = path.join(OUT, v.name + '-with.png');
    const withoutFile = path.join(OUT, v.name + '-without.png');
    await sleep(1200);
    await page.screenshot({ path: withFile });
    await page.evaluate(() => { MC.people.state.mesh.visible = false; });
    await sleep(1200);
    await page.screenshot({ path: withoutFile });
    await page.evaluate(() => { MC.people.state.mesh.visible = true; MC.people.state.enabled = true; });

    const diff = analyse(withFile, withoutFile);
    results.push({ ...v, ...stats, ...diff });
    console.log(JSON.stringify(results[results.length - 1]));
  }

  fs.writeFileSync(path.join(__dirname, 'visibility.json'), JSON.stringify(results, null, 2));
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(1); });
