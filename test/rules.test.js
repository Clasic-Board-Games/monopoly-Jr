'use strict';
const test = require('node:test');
const assert = require('node:assert');
const rules = require('../plugin/client/rules.js');
const plugin = require('../plugin/server.js');

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

test('board has 32 spaces and 8 realm pairs', () => {
  assert.strictEqual(rules.BOARD.length, 32);
  const counts = {};
  rules.BOARD.filter((s) => s.type === 'claim').forEach((s) => { counts[s.realm] = (counts[s.realm] || 0) + 1; });
  assert.deepStrictEqual(Object.values(counts), [2, 2, 2, 2, 2, 2, 2, 2]);
});

test('setup fills bots and deals start coins', () => {
  const s = rules.setup({ players: [{ id: 'a', name: 'Ana' }], options: { bots: 2 }, random: seeded(1) });
  assert.strictEqual(s.players.length, 3);
  assert.ok(s.players.every((p) => p.coins === 18));
  assert.strictEqual(new Set(s.players.map((p) => p.hero)).size, 3);
});

test('double toll applies to a full realm', () => {
  const s = rules.setup({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], random: seeded(2) });
  s.owners[1] = 'a'; s.owners[3] = 'a';
  assert.strictEqual(rules.tollFor(s, 1), 2);
  delete s.owners[3];
  assert.strictEqual(rules.tollFor(s, 1), 1);
});

test('only the current player may roll', () => {
  const s = rules.setup({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], random: seeded(3) });
  assert.throws(() => rules.move(s, 'b', { type: 'roll' }, { random: seeded(4) }), /not your turn/);
});

test('landing on a free realm offers buy or pass', () => {
  const s = rules.setup({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], random: seeded(6) });
  const roll1 = () => 0; // die shows 1: The Old Crypt
  rules.move(s, 'a', { type: 'roll' }, { random: roll1 });
  assert.strictEqual(s.phase, 'buy');
  assert.deepStrictEqual(rules.legalMoves(s, 'a').filter((m) => m !== 'hero'), ['buy', 'pass']);
  assert.throws(() => rules.move(s, 'a', { type: 'roll' }, { random: roll1 }), /buy or pass/);
  rules.move(s, 'a', { type: 'pass' }, { random: roll1 });
  assert.strictEqual(s.owners[1], undefined);
  assert.strictEqual(s.players[0].coins, 20);
  rules.move(s, 'b', { type: 'roll' }, { random: roll1 });
  rules.move(s, 'b', { type: 'buy' }, { random: roll1 });
  assert.strictEqual(s.owners[1], 'b');
  assert.strictEqual(s.players[1].coins, 19);
  assert.strictEqual(rules.turn(s), 'a');
});

test('view hides the puzzle answer', () => {
  const s = rules.setup({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], random: seeded(5) });
  s.question = { text: '1 + 1 = ?', choices: [2, 3, 4, 5], answer: 2, player: 'a' };
  s.phase = 'question';
  assert.strictEqual(rules.view(s, 'b').question.answer, undefined);
});

test('many full bot games finish with a valid result', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const random = seeded(seed);
    const n = 2 + (seed % 3);
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, bot: true }));
    const s = rules.setup({ players, options: { puzzle: ['easy', 'medium', 'hard', 'off'][seed % 4], rounds: seed % 5 === 0 ? 10 : 0 }, random });
    let steps = 0;
    while (rules.botToAct(s) && steps++ < 5000) rules.botStep(s, { random });
    assert.strictEqual(s.phase, 'over', 'seed ' + seed + ' did not finish');
    const total = s.players.reduce((t, p) => t + p.coins, 0);
    assert.ok(s.players.every((p) => p.coins >= 0));
    assert.ok(total >= 0);
    const owned = Object.keys(s.owners).length;
    assert.ok(owned <= 16);
    const r = rules.result(s);
    assert.ok(r.players.length === 0); // all bots: nobody to rank
  }
});

test('launcher plug-in: human vs bots plays to the end', () => {
  const random = seeded(42);
  let state = plugin.setup({ players: [{ id: 7, name: 'Mom', color: '#f00', seat: 0 }], options: { bots: 2, puzzle: 'easy', rounds: 0 }, random });
  let guard = 0;
  while (plugin.result(state) === null && guard++ < 2000) {
    assert.strictEqual(plugin.turn(state), 7);
    const v = plugin.view(state, 7);
    let mv = { type: 'roll' };
    if (v.phase === 'cell') mv = { type: v.legal.includes('useKey') ? 'useKey' : 'payOut' };
    if (v.phase === 'question') mv = { type: 'answer', choice: v.question.choices[0] };
    if (v.phase === 'buy') mv = { type: guard % 3 ? 'buy' : 'pass' };
    state = plugin.move(JSON.parse(JSON.stringify(state)), 7, mv, { random });
  }
  const r = plugin.result(state);
  assert.ok(r, 'game ended');
  assert.strictEqual(r.players.length, 1);
  assert.strictEqual(r.players[0].id, 7);
  assert.ok(r.players[0].place >= 1);
  assert.ok(typeof r.summary.text === 'string');
});
