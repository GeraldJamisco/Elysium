#!/usr/bin/env node
// ============================================================
// QA-only image comparison for the Phase 10A.2R prototype.
// Reports changed pixels per variant pair (A as the reference).
// Support metric only — pixel change is not proof of readability.
// ============================================================

const path = require('path');
const fs = require('fs');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, 'screens');
const VIEWS = ['eagle-140', 'eagle-220', 'eagle-340', 'eagle-500'];

function diff(aFile, bFile) {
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
      const x = (i / 4) % a.width, y = Math.floor(i / 4 / a.width);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const total = (a.width * a.height);
  return {
    changedPercent: +(100 * changed / total).toFixed(2),
    regionWidth: maxX - minX + 1,
    regionHeight: maxY - minY + 1,
  };
}

const out = {};
for (const v of VIEWS) {
  out[v] = {
    'a-vs-b': diff(path.join(ROOT, 'a', v + '.png'), path.join(ROOT, 'b', v + '.png')),
    'a-vs-c': diff(path.join(ROOT, 'a', v + '.png'), path.join(ROOT, 'c', v + '.png')),
    'b-vs-c': diff(path.join(ROOT, 'b', v + '.png'), path.join(ROOT, 'c', v + '.png')),
  };
}
fs.writeFileSync(path.join(__dirname, 'diff.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
