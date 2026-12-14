#!/usr/bin/env node
// ============================================================
// search-enter.cjs — regression test for the Eagle search Enter conflict.
//
// The failure this guards against:
//   Enter in the search field committed the place and then the same
//   keydown reached the global stage handler after the field blurred,
//   descending into Walk instead of remaining in Eagle.
//
// The test drives the real UI: register -> Eagle, Find a Place,
// keyboard submit, result click, and explicit F descent.  It also
// exercises all four Veridian Cap places.
//
// Prerequisite: dev server on http://localhost:5173/
//
//   node qa/search-enter.cjs
// ============================================================

const path = require('path');
const fs = require('fs');

let puppet;
try { puppet = require('puppeteer-core'); } catch {}
if (!puppet) {
  try { puppet = require(path.join(process.env.TEMP || '/tmp', 'node_modules', 'puppeteer-core')); } catch {}
}
if (!puppet) {
  console.error('puppeteer-core not found');
  process.exit(1);
}

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(p => { try { fs.accessSync(p); return true; } catch { return false; } });
if (!chromePath) {
  console.error('Chrome not found');
  process.exit(1);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PLACES = {
  hall: { name: 'Community Hall', arrive: [-22.25, -8.55] },
  green: { name: 'The Green', arrive: [0, 11.5] },
  lantern: { name: 'Lantern Row', arrive: [23.2, -12] },
  reach: { name: 'The Reach Road', arrive: [84, -5.25] },
};

let passed = true;
let step = 0;
function check(name, condition, detail) {
  step++;
  const ok = typeof condition === 'function' ? condition() : condition;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  [${step}] ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) passed = false;
  return ok;
}

async function state(page) {
  return page.evaluate(() => ({
    stage: MC.stageState?.current,
    transition: !!MC.stageState?.transition,
    target: [MC.eagle.target.x, MC.eagle.target.z],
    pos: [MC.camera.position.x, MC.camera.position.z],
    searchOpen: document.querySelector('#nav-search')?.classList.contains('is-open') || false,
    toast: document.getElementById('toast')?.textContent || '',
    toastShown: document.getElementById('toast')?.classList.contains('show') || false,
    results: [...document.querySelectorAll('.ns-item .ns-text b')].map(n => n.textContent.trim()),
  }));
}

async function waitFor(fn, label, timeout = 20000) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    last = await fn();
    if (last) return last;
    await sleep(150);
  }
  throw new Error(`timeout waiting for ${label}`);
}

async function ensureEagle(page) {
  let s = await state(page);
  if (s.stage === 'walk') {
    await page.keyboard.press('Escape');
    await waitFor(async () => {
      const q = await state(page);
      return q.stage === 'eagle' && !q.transition;
    }, 'Walk -> Eagle');
  } else if (s.stage === 'orbit') {
    await page.evaluate(() => {
      document.querySelector('.reg-site[data-id="veridian-cap"]')?.click();
    });
    await waitFor(async () => !!(await page.$('#nav-card.is-open .c-go:not(:disabled)')), 'site card');
    await page.click('#nav-card.is-open .c-go:not(:disabled)');
    await waitFor(async () => {
      const q = await state(page);
      return q.stage === 'eagle' && !q.transition;
    }, 'Orbit -> Eagle');
  }
  s = await state(page);
  if (s.stage !== 'eagle') throw new Error(`not in Eagle (stage=${s.stage})`);
  if (s.searchOpen) {
    await page.keyboard.press('Escape');
    await waitFor(async () => !(await state(page)).searchOpen, 'search close');
  }
}

async function resetTarget(page) {
  await page.evaluate(() => {
    MC.eagle.target.set(0, 0, 0);
    MC.applyEagleCam();
  });
}

async function openQuery(page, query) {
  await page.click('#ns-toggle');
  await waitFor(async () => (await state(page)).searchOpen, 'search open');
  await page.click('#ns-input');
  await page.keyboard.type(query, { delay: 10 });
  await waitFor(async () => (await state(page)).results.length > 0, 'search results');
  return (await state(page)).results;
}

async function waitTargetTowardHall(page, start, timeout = 15000) {
  const hall = PLACES.hall.arrive;
  const d0 = Math.hypot(start[0] - hall[0], start[1] - hall[1]);
  const t0 = Date.now();
  let last = start;
  while (Date.now() - t0 < timeout) {
    await sleep(200);
    last = (await state(page)).target;
    const d = Math.hypot(last[0] - hall[0], last[1] - hall[1]);
    if (d < d0 - 0.05) return { target: last, before: d0, after: d };
  }
  return { target: last, before: d0, after: Math.hypot(last[0] - hall[0], last[1] - hall[1]) };
}

async function descendWithF(page) {
  await page.keyboard.press('f');
  await waitFor(async () => (await state(page)).stage === 'walk', 'Eagle -> Walk');
  await sleep(250);
}

async function returnToEagle(page) {
  await page.keyboard.press('Escape');
  await waitFor(async () => {
    const s = await state(page);
    return s.stage === 'eagle' && !s.transition;
  }, 'Walk -> Eagle');
}

async function assertArrival(page, placeKey) {
  const p = PLACES[placeKey];
  const s = await state(page);
  const d = Math.hypot(s.pos[0] - p.arrive[0], s.pos[1] - p.arrive[1]);
  return check(`${p.name} arrival position`, s.stage === 'walk' && d < 0.75,
    `pos=${s.pos.map(v => +v.toFixed(2)).join(',')} d=${d.toFixed(2)}m`);
}

async function testHallEnter(page, errors) {
  await ensureEagle(page);
  await resetTarget(page);
  const results = await openQuery(page, 'hall');
  check('Hall query returns Community Hall', results.includes('Community Hall'), results.join(' | '));
  const before = await state(page);
  await page.keyboard.press('Enter');
  await sleep(250);
  const s = await state(page);

  check('Enter leaves the stage in Eagle', s.stage === 'eagle', `stage=${s.stage}`);
  check('Enter closes the search panel', !s.searchOpen);
  check('Enter selects Community Hall and shows arrival instruction',
    /Community Hall/.test(s.toast) && /press F to arrive/i.test(s.toast), `toast="${s.toast}"`);
  check('No automatic descent after Enter', s.stage === 'eagle', `stage=${s.stage}`);

  const moved = await waitTargetTowardHall(page, before.target);
  check('Survey target eases toward Community Hall',
    moved.after < moved.before - 0.05,
    `target=${moved.target.map(v => +v.toFixed(2)).join(',')} distance ${moved.before.toFixed(1)} -> ${moved.after.toFixed(1)}`);

  await descendWithF(page);
  await assertArrival(page, 'hall');
  await returnToEagle(page);
}

async function testHallClick(page) {
  await ensureEagle(page);
  await resetTarget(page);
  const results = await openQuery(page, 'hall');
  check('Hall click path finds Community Hall', results.includes('Community Hall'), results.join(' | '));
  const before = await state(page);
  await page.click('.ns-item');
  await sleep(250);
  const s = await state(page);

  check('Clicking a result leaves the stage in Eagle', s.stage === 'eagle', `stage=${s.stage}`);
  check('Clicking a result closes the search panel', !s.searchOpen);
  check('Clicking a result selects Community Hall and shows arrival instruction',
    /Community Hall/.test(s.toast) && /press F to arrive/i.test(s.toast), `toast="${s.toast}"`);

  const moved = await waitTargetTowardHall(page, before.target);
  check('Click path eases the survey target toward Community Hall',
    moved.after < moved.before - 0.05,
    `target=${moved.target.map(v => +v.toFixed(2)).join(',')} distance ${moved.before.toFixed(1)} -> ${moved.after.toFixed(1)}`);

  await descendWithF(page);
  await assertArrival(page, 'hall');
  await returnToEagle(page);
}

async function testPlaceEnter(page, key, query) {
  const place = PLACES[key];
  await ensureEagle(page);
  await resetTarget(page);
  const results = await openQuery(page, query);
  check(`${place.name} query returns the place`, results.includes(place.name), results.join(' | '));
  await page.keyboard.press('Enter');
  await sleep(250);
  const s = await state(page);
  check(`${place.name} Enter remains in Eagle`, s.stage === 'eagle', `stage=${s.stage}`);
  check(`${place.name} arrival instruction`, /press F to arrive/i.test(s.toast), `toast="${s.toast}"`);
  await descendWithF(page);
  await assertArrival(page, key);
  await returnToEagle(page);
}

async function testGlobalEnterStillDescends(page) {
  await ensureEagle(page);
  const before = await state(page);
  check('Global Enter starts from Eagle outside search', before.stage === 'eagle' && !before.searchOpen,
    `stage=${before.stage} searchOpen=${before.searchOpen}`);
  await page.keyboard.press('Enter');
  await waitFor(async () => (await state(page)).stage === 'walk', 'global Enter -> Walk');
  const after = await state(page);
  check('Enter outside search still descends to Walk', after.stage === 'walk', `stage=${after.stage}`);
  await returnToEagle(page);
}

(async () => {
  console.log('\n═══════════════════════════════════════════════');
  console.log('  ELYSIUM — SEARCH ENTER-KEY REGRESSION');
  console.log('═══════════════════════════════════════════════\n');

  const browser = await puppet.launch({
    executablePath: chromePath,
    headless: 'new',
    protocolTimeout: 600000,
    args: ['--no-sandbox', '--disable-setuid-sandbox',
      '--use-gl=angle', '--use-angle=swiftshader',
      '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--enable-webgl'],
  });

  const page = (await browser.pages())[0];
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  try {
    await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForSelector('#mc-canvas', { timeout: 20000 });
    await sleep(9000);

    await testHallEnter(page, errors);
    await testHallClick(page);
    await testPlaceEnter(page, 'green', 'green');
    await testPlaceEnter(page, 'lantern', 'lantern');
    await testPlaceEnter(page, 'reach', 'reach');
    await testGlobalEnterStillDescends(page);

    check('No new console errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    passed = false;
    console.error('\nCRASH:', e.stack || e.message);
  } finally {
    await browser.close();
  }

  console.log(`\nSEARCH_ENTER_EXIT=${passed ? 0 : 1}`);
  process.exitCode = passed ? 0 : 1;
})().catch(e => {
  console.error('CRASH', e);
  process.exit(1);
});
