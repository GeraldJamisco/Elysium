#!/usr/bin/env node
// QA-only image comparison for Phase 10A.2S (A as reference).
const path = require('path');
const fs = require('fs');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, 'screens');
const CENTER = ['eagle-140', 'eagle-220', 'eagle-340', 'eagle-500'];
const AREAS = ['eagle-140-hall', 'eagle-340-hall', 'eagle-140-residential', 'eagle-340-residential', 'eagle-140-edge', 'eagle-340-edge'];
const ALL = [...CENTER, ...AREAS];

function diff(aFile, bFile) {
  const a = PNG.sync.read(fs.readFileSync(aFile));
  const b = PNG.sync.read(fs.readFileSync(bFile));
  let changed = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 16) changed++;
  }
  return +(100 * changed / (a.width * a.height)).toFixed(2);
}

const out = {};
for (const v of ALL) {
  const row = {};
  for (const variant of ['ds', 'dl', 'c', 'cwarm']) {
    const f = path.join(ROOT, variant, v + '.png');
    if (fs.existsSync(f)) {
      row[variant] = diff(path.join(ROOT, 'a', v + '.png'), f);
    }
  }
  out[v] = row;
}
fs.writeFileSync(path.join(__dirname, 'diff.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
