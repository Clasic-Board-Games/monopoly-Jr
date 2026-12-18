#!/usr/bin/env node
'use strict';
// Builds car/: Kingdom Keys for car screens (offline, pass-and-play on the family's car player).
// It is the same client as plugin/client, opened by the car player with its car SDK (/ui/car-sdk.js), which
// gives the players, saves every move and shows "It's Milo's turn!" between kids. The launcher fetches car/
// (car-games.json) and sends it to paired cars. Run after changing plugin/client:  npm run build:car
//   node tools/build-car.js [out-folder]       (test/car.test.js checks car/ is up to date)
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'car'));
const client = path.join(ROOT, 'plugin', 'client');

const CAR = {
  id: 'kingdom-keys',
  name: 'Kingdom Keys',
  blurb: 'Roll the die, claim realms and solve Puzzle Doors.',
  color: '#ffb341',
  icon: 'icon.svg',
  minPlayers: 2,
  maxPlayers: 4,
  bots: true,
  minutes: 25,
};

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const name of ['art', 'fonts', 'rules.js', 'game.js', 'style.css']) {
  fs.cpSync(path.join(client, name), path.join(out, name), { recursive: true });
}
fs.copyFileSync(path.join(ROOT, 'plugin', 'assets', 'icon.svg'), path.join(out, 'icon.svg'));
let html = fs.readFileSync(path.join(client, 'index.html'), 'utf8');
const sdk = '<script src="/sdk/launcher-sdk.js" onerror="this.remove()"></script>';
if (!html.includes(sdk)) throw new Error('index.html changed: update tools/build-car.js');
html = html
  .replace('<link rel="icon" href="../assets/icon.svg">', '<link rel="icon" href="icon.svg">')
  .replace(/  <!-- Inside the launcher[^\n]*\n/, '  <!-- Built by tools/build-car.js: the car player\'s SDK gives the players and saves every move. -->\n')
  .replace(sdk, '<script src="/ui/car-sdk.js"></script>')
  .replace('</head>', '  <style>body.car .board-wrap { margin-left: 4.4rem; }</style>\n</head>');
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.writeFileSync(path.join(out, 'car.json'), JSON.stringify(CAR, null, 2) + '\n');
console.log(`car build in ${path.relative(process.cwd(), out) || '.'}`);
