#!/usr/bin/env node
// ============================================================
// QA-only image comparison for the Phase 10A.2 measurement pass.
// This reports `changed` pixels only; it is a tuning aid, not a
// replacement for the perceptual judgement in the report.
// ============================================================

const path = require('path');
const fs = require('fs');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, 'screens');
const VIEWS = ['eagle-140', 'eagle-220', 'eagle-340', 'eagle-500'];

function analyse(aFile, bFile) {
  const a = PNG.sync.read(fs.readFileSync(aFile));
  const b = PNG.sync.read(fs.readFileSync(bFile));
  let changed = 0;
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let i = 0; i < a.data.length; i += 4) {
    const d =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 16) {
      changed++;
      const x = (i / 4) % a.width, y = Math.floor((i / 4) / a.width);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return { changed, pct: (changed * 100 / (a.width * a.height)).toFixed(3) + '%', bbox: [minX, minY, maxX, maxY] };
}

const rows = [];
for (const v of VIEWS) {
  rows.push({
    view: v,
    'C vs A': analyse(path.join(ROOT, 'c', `${v}.png`), path.join(ROOT, 'a', `${v}.png`)),
    'A vs B': analyse(path.join(ROOT, 'a', `${v}.png`), path.join(ROOT, 'b', `${v}.png`)),
    'C vs B': analyse(path.join(ROOT, 'c', `${v}.png`), path.join(ROOT, 'b', `${v}.png`)),
  });
}
fs.writeFileSync(path.join(__dirname, 'diff.json'), JSON.stringify(rows, null, 2));
console.table(rows.map(r => ({
  view: r.view,
  'C vs A': r['C vs A'].pct,
  'A vs B': r['A vs B'].pct,
  'C vs B': r['C vs B'].pct,
})));
