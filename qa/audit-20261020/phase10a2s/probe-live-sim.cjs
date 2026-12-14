#!/usr/bin/env node
// QA probe: does the people simulation keep running in Eagle stage?
// Reads only; no writes to any production state.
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
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#mc-canvas', { timeout: 20000 });
  await sleep(9000);

  // Enter Eagle via register row (verified path)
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
  await page.evaluate(() => document.querySelectorAll('.card-close').forEach(b => b.click()));
  await sleep(800);
  console.log('stage:', await page.evaluate(() => MC.stageState.current));

  const snap = () => page.evaluate(() => {
    const a = MC.people.state.agents;
    return {
      t: MC.people.state.time !== undefined ? MC.people.state.time : null,
      legs: a.map(x => x.leg),
      positions: a.slice(0, 12).map(x => +x.x.toFixed(2) + ',' + +x.z.toFixed(2)),
      walking: a.filter(x => x.state === 'WALKING').length,
      arrived: a.filter(x => x.state === 'ARRIVED').length,
    };
  });
  const s1 = await snap();
  await sleep(4000);
  const s2 = await snap();
  await sleep(4000);
  const s3 = await snap();
  console.log('t=', s1.t, 'legs hash', JSON.stringify(s1.legs).length, 'pos first3', s1.positions.slice(0, 3));
  console.log('t=', s2.t, 'legs hash', JSON.stringify(s2.legs).length, 'pos first3', s2.positions.slice(0, 3));
  console.log('t=', s3.t, 'legs hash', JSON.stringify(s3.legs).length, 'pos first3', s3.positions.slice(0, 3));
  console.log('walk/arrived', s1.walking, s2.walking, s3.walking, '/', s1.arrived, s2.arrived, s3.arrived);
  console.log('identical positions?', JSON.stringify(s1.positions) === JSON.stringify(s2.positions), JSON.stringify(s2.positions) === JSON.stringify(s3.positions));
  console.log('identical legs?', JSON.stringify(s1.legs) === JSON.stringify(s2.legs), JSON.stringify(s2.legs) === JSON.stringify(s3.legs));
  await browser.close();
})();
