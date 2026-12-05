'use strict';
// Kingdom Keys as a Game Launcher plug-in (see Game-Launcher docs/GAME_PLUGINS.md).
// The rules live in client/rules.js so the browser mockup and the server run the same referee.
// The launcher has no bots of its own, so bot seats are played here, right after each human move.
const rules = require('./client/rules.js');

function runBots(state, random) {
  let guard = 0;
  while (rules.botToAct(state) && guard++ < 200) rules.botStep(state, { random });
  return state;
}

/** players: [{ id, name, color, seat }]. options: the lobby settings from manifest.json. */
function setup({ players, options, random }) {
  const state = rules.setup({ players, options, random });
  return runBots(state, random);
}

function move(state, playerId, mv, { random }) {
  rules.move(state, playerId, mv, { random });
  return runBots(state, random);
}

const view = (state, playerId) => rules.view(state, playerId);
const result = (state) => rules.result(state);
const turn = (state) => rules.turn(state);

module.exports = { setup, view, move, result, turn };
