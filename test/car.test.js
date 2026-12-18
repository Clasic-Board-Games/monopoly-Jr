'use strict';
// The car build (car/) is plugin/client plus the car player's SDK: it must be rebuilt when the client changes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function files(dir, rel = '') {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? files(dir, r) : [r];
  }).sort();
}

test('car/ is up to date (npm run build:car)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-car-'));
  execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-car.js'), tmp]);
  const want = files(tmp);
  assert.deepEqual(files(path.join(ROOT, 'car')), want);
  for (const f of want) assert.ok(fs.readFileSync(path.join(tmp, f)).equals(fs.readFileSync(path.join(ROOT, 'car', f))), `car/${f} is out of date`);
  const car = JSON.parse(fs.readFileSync(path.join(ROOT, 'car', 'car.json'), 'utf8'));
  assert.equal(car.id, 'kingdom-keys');
  assert.match(fs.readFileSync(path.join(ROOT, 'car', 'index.html'), 'utf8'), /\/ui\/car-sdk\.js/);
});
