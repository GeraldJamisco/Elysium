#!/usr/bin/env node
// QA probe 2: is the app's rAF loop running in Eagle, and do agents step?
const path = require('path');
const fs = require('fs');
let puppet;
try { puppet = require('puppeteer-core'); } catch {}
if (!puppet) {
  try { puppet = require(path.join('C:', 'Users', 't', 'AppData', 'Local', 'Temp', 'qa-deps', 'node_modules', 'puppeteer-core')); } catch {}
}
if (!puppet) { console.error('no puppeteer-core'); process.exit(1); }
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppet.launch({
    executablePath: CHROME, headless: false,
    defaultViewport: { width: 1600, height: 900 },
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--start-maximized',
      '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = (await browser.pages())[0];
  // keep the page active (CDP "bring to front")
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.bringToFront();
  await page.waitForSelector('#mc-canvas', { timeout: 20000 });
  await sleep(9000);

  await page.evaluate(() => {
    const row = [...document.querySelectorAll('button, li, .reg-row, tr, a')]
      .find(el => el.textContent && el.textContent.trim().startsWith('Veridian Cap'));
    if (row) row.click();
  });
  await sleep(900);
  await page.evaluate(() => document.querySelector('#nav-card.is-open .c-go:not(:disabled)')?.click());
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    const s = await page.evaluate(() => ({ s: MC.stageState.current, t: MC.stageState.transition }));
    if (s.s === 'eagle' && !s.t) break;
    await sleep(250);
  }
  console.log('stage:', await page.evaluate(() => MC.stageState.current));

  // Install an rAF counter that cannot touch production state.
  await page.evaluate(() => {
    window.__qaFrames = 0;
    const tick = () => { window.__qaFrames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const vis = await page.evaluate(() => ({ h: document.hidden, v: document.visibilityState, f: document.hasFocus() }));
  console.log('visibility:', JSON.stringify(vis));
  await sleep(2000);
  const f1 = await page.evaluate(() => window.__qaFrames);
  await sleep(2000);
  const f2 = await page.evaluate(() => window.__qaFrames);
  console.log('frames/s ~', (f2 - f1) / 2);

  // Sample an agent over rAF time
  const p1 = await page.evaluate(() => MC.people.state.agents[0].x.toFixed(3));
  await sleep(3000);
  const p2 = await page.evaluate(() => MC.people.state.agents[0].x.toFixed(3));
  console.log('agent0 x:', p1, '->', p2, p1 === p2 ? 'FROZEN' : 'moving');

  // Does calling update manually run the stage?  QA-only probe (no state write beyond a step)
  const manual = await page.evaluate(() => {
    const a = MC.people.state.agents[0];
    const x0 = a.x;
    MC.people.update(0.1, MC.camera.position);
    const st = MC.people.state;
    return { x0: +x0.toFixed(3), x1: +a.x.toFixed(3), mode: st.stats.mode };
  });
  console.log('manual update:', JSON.stringify(manual));
  await browser.close();
})();
