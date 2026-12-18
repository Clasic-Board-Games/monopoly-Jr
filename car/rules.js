/*
 * Kingdom Keys: the rules, as one pure module.
 *
 * Like packages/rules in Skyline Syndicate (the Acquire repo), this file is the single referee:
 *  - the launcher's server runs it through ../server.js (CommonJS require), and
 *  - the browser loads it as a plain script for the stand-alone mockup (window.KingdomRules).
 * It never touches the DOM, sockets or storage. All randomness comes from the `random` argument.
 *
 * State is a plain JSON object, so the launcher can copy it, store it and send it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KingdomRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------------------------
  // The board: 32 spaces, 8 on a side, numbered clockwise from the Town Gate.
  // ---------------------------------------------------------------------------------------------

  /** Realms come in pairs. Owning both doubles the toll. */
  var REALMS = {
    crypt:   { name: 'Crypt Lands',    color: '#9a6b4f', price: 1, guardian: 'g-crypt' },
    frost:   { name: 'Frostpeak',      color: '#5fc8f0', price: 1, guardian: 'g-frost' },
    village: { name: 'Hero Village',   color: '#f472b6', price: 2, guardian: 'g-lore' },
    market:  { name: 'Market Square',  color: '#ff8a1f', price: 2, guardian: 'g-trade' },
    orc:     { name: 'Orc Lands',      color: '#ef4444', price: 3, guardian: 'g-orc' },
    desert:  { name: 'Sunscorch',      color: '#facc15', price: 3, guardian: 'g-desert' },
    haunted: { name: 'Haunted Wood',   color: '#22c55e', price: 4, guardian: 'g-haunt' },
    castle:  { name: 'Vladimir Peaks', color: '#6366f1', price: 5, guardian: 'g-castle' },
  };

  function claim(name, realm) { return { type: 'claim', name: name, realm: realm, price: REALMS[realm].price }; }

  var BOARD = [
    { type: 'gate', name: 'Town Gate', note: 'Collect 2 coins as you pass' },
    claim('The Old Crypt', 'crypt'),
    { type: 'quest', name: 'Quest Card' },
    claim('Bone Catacombs', 'crypt'),
    { type: 'stable', name: 'Pony Stable', note: 'Ride to the next stable' },
    claim('Frostpeak Pass', 'frost'),
    { type: 'potion', name: 'Potion Shop', note: 'Pay 2 coins into the Treasure Chest' },
    claim('Snowy Lodge', 'frost'),

    { type: 'cell', name: 'Dungeon Cell', note: 'Just peeking in' },
    claim("Fern's Pet Grove", 'village'),
    { type: 'puzzle', name: 'Puzzle Door', note: 'Solve it for 2 coins' },
    claim("Sage Mira's Library", 'village'),
    { type: 'stable', name: 'Boar Stable', note: 'Ride to the next stable' },
    claim("Bram's Trading Post", 'market'),
    { type: 'quest', name: 'Quest Card' },
    claim("Greta's Forge", 'market'),

    { type: 'chest', name: 'Treasure Chest', note: 'Take every coin inside' },
    claim('Raider Outpost', 'orc'),
    { type: 'quest', name: 'Quest Card' },
    claim('Orc War Camp', 'orc'),
    { type: 'stable', name: 'Stag Stable', note: 'Ride to the next stable' },
    claim('Sunscorch Dunes', 'desert'),
    { type: 'puzzle', name: 'Puzzle Door', note: 'Solve it for 2 coins' },
    claim('Desert Oasis', 'desert'),

    { type: 'trap', name: "Witch's Trap", note: 'Go to the Dungeon Cell' },
    claim('Whispering Manor', 'haunted'),
    { type: 'quest', name: 'Quest Card' },
    claim('Haunted Halls', 'haunted'),
    { type: 'stable', name: 'Unicorn Stable', note: 'Ride to the next stable' },
    claim("Grukk's Stronghold", 'castle'),
    { type: 'potion', name: 'Potion Shop', note: 'Pay 2 coins into the Treasure Chest' },
    claim('Castle Vladimir', 'castle'),
  ];
  var CELL = 8;
  var SIZE = BOARD.length;

  var HEROES = [
    { id: 'knight', name: 'Knight' }, { id: 'mage', name: 'Mage' }, { id: 'ranger', name: 'Ranger' },
    { id: 'rogue', name: 'Rogue' }, { id: 'paladin', name: 'Paladin' }, { id: 'druid', name: 'Druid' },
    { id: 'ninja', name: 'Ninja' }, { id: 'magical', name: 'Star Mage' },
  ];
  var BOT_NAMES = ['Captain Aria', 'Bram', 'Greta', 'Fern', 'Sage Mira'];

  // ---------------------------------------------------------------------------------------------
  // Quest cards
  // ---------------------------------------------------------------------------------------------

  var CARDS = [
    { id: 'gate', text: 'Captain Aria calls you home! Go to the Town Gate and collect 2 coins.' },
    { id: 'treasure', text: 'You found a treasure chest in the grass! Collect 2 coins.' },
    { id: 'pet', text: 'Your pet dug up a shiny coin. Collect 1 coin.' },
    { id: 'dragon', text: 'A sleepy dragon wants a toll. Put 1 coin in the Treasure Chest.' },
    { id: 'toCastle', text: 'A friendly bat flies you to Castle Vladimir!' },
    { id: 'toCrypt', text: 'Sneak back to The Old Crypt.' },
    { id: 'key', text: 'Escape Key! Keep it. Use it to leave the Dungeon Cell for free.' },
    { id: 'key', text: 'Escape Key! Keep it. Use it to leave the Dungeon Cell for free.' },
    { id: 'party', text: 'Guild party! Every hero gives you 1 coin.' },
    { id: 'share', text: 'Share your loot. Give every hero 1 coin.' },
    { id: 'back3', text: 'Oops, a trap door! Go back 3 spaces.' },
    { id: 'jail', text: 'The Witch caught you! Go straight to the Dungeon Cell.' },
    { id: 'speed', text: 'Speed potion! Zoom ahead 4 spaces.' },
    { id: 'stable', text: 'Whistle for your mount. Ride to the nearest stable.' },
    { id: 'banner', realm: 'orc', text: 'Plant your banner in the Orc Lands! Claim a free spot there for nothing. If both are taken, pay the toll.' },
    { id: 'banner', realm: 'desert', text: 'Plant your banner in Sunscorch! Claim a free spot there for nothing. If both are taken, pay the toll.' },
    { id: 'banner', realm: 'village', text: 'Plant your banner in Hero Village! Claim a free spot there for nothing. If both are taken, pay the toll.' },
    { id: 'banner', realm: 'frost', text: 'Plant your banner in Frostpeak! Claim a free spot there for nothing. If both are taken, pay the toll.' },
  ];

  // ---------------------------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------------------------

  var START_COINS = { 1: 20, 2: 20, 3: 18, 4: 16 };
  var PUZZLE_REWARD = 2;
  var GATE_REWARD = 2;
  /** Reward coins in the Royal Bank (gate, puzzles, cards). Claims are paid to the realm, not back into it. */
  var BANK_COINS = 30;

  function shuffle(list, random) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function cur(state) { return state.players[state.current]; }
  function byId(state, id) {
    for (var i = 0; i < state.players.length; i++) if (state.players[i].id === id) return state.players[i];
    return null;
  }
  function log(state, text, kind) {
    state.log.push({ n: ++state.logSeq, text: text, kind: kind || 'info' });
    if (state.log.length > 60) state.log.shift();
  }
  function event(state, e) {
    e.n = ++state.eventSeq;
    state.events.push(e);
    if (state.events.length > 40) state.events.shift();
  }

  function realmSpaces(realm) {
    var out = [];
    for (var i = 0; i < SIZE; i++) if (BOARD[i].realm === realm) out.push(i);
    return out;
  }

  /** Toll for a claim: its price, doubled when the owner holds both spaces of the realm. */
  function tollFor(state, index) {
    var sp = BOARD[index];
    var owner = state.owners[index];
    if (owner == null) return 0;
    var both = realmSpaces(sp.realm).every(function (i) { return state.owners[i] === owner; });
    return sp.price * (both ? 2 : 1);
  }

  function worth(state, p) {
    var total = 0;
    for (var k in state.owners) if (state.owners[k] === p.id) total += BOARD[k].price;
    return total;
  }

  /**
   * Move coins. `to` is a player id, 'chest' or 'bank'. Returns false when the payer is broke:
   * they hand over what they have and the game ends (the junior rule: first one out ends it).
   */
  function pay(state, p, to, amount, why, gift) {
    var paid = Math.min(p.coins, amount);
    p.coins -= paid;
    if (to === 'chest') state.chest += paid;
    else if (to !== 'bank') {
      var r = byId(state, to);
      r.coins += paid;
      if (!gift) r.stats.tollsCollected += paid;
    }
    if (paid > 0) event(state, { type: 'coins', player: p.id, delta: -paid, to: to });
    if (to !== 'bank' && to !== 'chest' && paid > 0) event(state, { type: 'coins', player: to, delta: paid });
    if (paid < amount) {
      log(state, p.name + ' ran out of coins' + (why ? ' paying for ' + why : '') + '!', 'bad');
      endGame(state, p.name + ' ran out of coins');
      return false;
    }
    return true;
  }

  /** Coins from the Royal Bank (or from the Treasure Chest when fromChest). An empty bank ends the game. */
  function gain(state, p, amount, fromChest) {
    if (!fromChest) {
      var paid = Math.min(state.bank, amount);
      state.bank -= paid;
      amount = paid;
    }
    if (amount > 0) {
      p.coins += amount;
      event(state, { type: 'coins', player: p.id, delta: amount });
    }
    if (!fromChest && state.bank <= 0 && state.phase !== 'over') {
      log(state, 'The Royal Bank is out of coins!', 'bad');
      endGame(state, 'The Royal Bank ran out of coins');
    }
  }

  function endGame(state, reason) {
    state.phase = 'over';
    state.endReason = reason;
    var ranked = state.players.slice().sort(function (a, b) {
      return (b.coins - a.coins) || (worth(state, b) - worth(state, a));
    });
    var place = 0, prev = null;
    ranked.forEach(function (p, i) {
      var key = p.coins + ':' + worth(state, p);
      if (key !== prev) place = i + 1;
      prev = key;
      p.place = place;
    });
    var winners = ranked.filter(function (p) { return p.place === 1; }).map(function (p) { return p.name; });
    state.winner = ranked[0].id;
    log(state, winners.join(' and ') + (winners.length > 1 ? ' tie for the win!' : ' wins with ' + ranked[0].coins + ' coins!'), 'win');
  }

  // ---------------------------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------------------------

  /**
   * players: [{ id, name, color?, hero?, bot? }] in seat order (bots may be added by options.bots).
   * options: { bots: 0-3, puzzle: 'easy'|'medium'|'hard'|'off', rounds: 0|10|15|20 }
   */
  function setup(args) {
    var random = args.random || Math.random;
    var options = args.options || {};
    var list = (args.players || []).map(function (p) { return Object.assign({}, p); });
    var wantBots = Math.max(0, Math.min(3, Number(options.bots) || 0));
    var b = 0;
    while (list.length < 4 && (wantBots > 0 || list.length < 2)) {
      list.push({ id: 'bot-' + (++b), name: BOT_NAMES[b - 1] + ' (bot)', bot: true });
      wantBots--;
    }
    if (list.length > 4) throw new Error('Kingdom Keys is for 2 to 4 heroes.');
    var taken = {};
    list.forEach(function (p) { if (p.hero) taken[p.hero] = true; });
    var start = START_COINS[list.length];
    var players = list.map(function (p, seat) {
      var hero = p.hero;
      if (!hero || !HEROES.some(function (h) { return h.id === hero; })) {
        hero = HEROES.filter(function (h) { return !taken[h.id]; })[0].id;
        taken[hero] = true;
      }
      return {
        id: p.id, name: String(p.name || 'Hero ' + (seat + 1)).slice(0, 24), color: p.color || null,
        hero: hero, bot: !!p.bot, seat: seat, coins: start, pos: 0, inCell: false, keys: 0, place: null,
        stats: { claims: 0, tollsCollected: 0, puzzlesSolved: 0, laps: 0 },
      };
    });
    var state = {
      game: 'kingdom-keys', schema: 1,
      options: {
        puzzle: ['easy', 'medium', 'hard', 'off'].indexOf(options.puzzle) >= 0 ? options.puzzle : 'easy',
        rounds: [0, 10, 15, 20].indexOf(Number(options.rounds)) >= 0 ? Number(options.rounds) : 0,
      },
      players: players, current: 0, round: 1, phase: 'roll',
      owners: {}, chest: 0, bank: BANK_COINS, deck: shuffle(CARDS.map(function (_, i) { return i; }), random), discard: [],
      lastRoll: null, lastCard: null, question: null, offer: null,
      log: [], logSeq: 0, events: [], eventSeq: 0, winner: null, endReason: null,
    };
    log(state, 'The quest begins! Everyone starts with ' + start + ' coins.', 'start');
    return state;
  }

  // ---------------------------------------------------------------------------------------------
  // Turn flow
  // ---------------------------------------------------------------------------------------------

  function moveTo(state, p, to, how) {
    var from = p.pos;
    var passed = to < from && how !== 'jail' && how !== 'back';
    p.pos = to;
    event(state, { type: 'move', player: p.id, from: from, to: to, how: how || 'walk' });
    if (passed) {
      p.stats.laps++;
      gain(state, p, GATE_REWARD);
      log(state, p.name + ' passed the Town Gate and collected ' + GATE_REWARD + ' coins.', 'good');
    }
  }

  function sendToCell(state, p) {
    moveTo(state, p, CELL, 'jail');
    p.inCell = true;
    log(state, p.name + ' is locked in the Dungeon Cell!', 'bad');
  }

  function makeQuestion(level, random) {
    var r = function (lo, hi) { return lo + Math.floor(random() * (hi - lo + 1)); };
    var a, b, op, ans;
    if (level === 'hard') { a = r(2, 9); b = r(2, 9); op = '×'; ans = a * b; }
    else if (level === 'medium' && random() < 0.5) { a = r(8, 20); b = r(1, a); op = '−'; ans = a - b; }
    else if (level === 'medium') { a = r(5, 15); b = r(3, 12); op = '+'; ans = a + b; }
    else { a = r(1, 9); b = r(1, 9); op = '+'; ans = a + b; }
    var set = {}; set[ans] = true;
    var choices = [ans];
    var tries = 0;
    while (choices.length < 4 && tries++ < 50) {
      var c = ans + r(-4, 4);
      if (c >= 0 && !set[c]) { set[c] = true; choices.push(c); }
    }
    return { text: a + ' ' + op + ' ' + b + ' = ?', choices: shuffle(choices, random), answer: ans };
  }

  /** Work out what happens on the space the current player is standing on. */
  function resolve(state, random, depth) {
    var p = cur(state);
    var sp = BOARD[p.pos];
    depth = depth || 0;
    if (state.phase === 'over') return;
    if (sp.type === 'claim') {
      var owner = state.owners[p.pos];
      if (owner == null) {
        if (p.coins >= sp.price) {
          state.offer = { player: p.id, space: p.pos, price: sp.price };
          state.phase = 'buy';
        } else {
          log(state, p.name + ' cannot afford ' + sp.name + ' yet.', 'info');
        }
      } else if (owner !== p.id) {
        var toll = tollFor(state, p.pos);
        var o = byId(state, owner);
        log(state, p.name + ' paid ' + o.name + ' a toll of ' + toll + ' at ' + sp.name + '.', 'pay');
        pay(state, p, owner, toll, 'a toll');
      }
    } else if (sp.type === 'quest') {
      drawCard(state, random, depth);
    } else if (sp.type === 'stable') {
      var next = (p.pos + 4) % SIZE;
      while (BOARD[next].type !== 'stable') next = (next + 1) % SIZE;
      log(state, p.name + ' rode from ' + sp.name + ' to ' + BOARD[next].name + '.', 'move');
      moveTo(state, p, next, 'ride');
    } else if (sp.type === 'potion') {
      log(state, p.name + ' bought a potion: 2 coins into the Treasure Chest.', 'pay');
      pay(state, p, 'chest', 2, 'a potion');
    } else if (sp.type === 'chest') {
      if (state.chest > 0) {
        log(state, p.name + ' opened the Treasure Chest and took ' + state.chest + ' coins!', 'good');
        var pot = state.chest;
        state.chest = 0;
        gain(state, p, pot, true);
      } else log(state, p.name + ' opened the Treasure Chest. It is empty!', 'info');
    } else if (sp.type === 'trap') {
      sendToCell(state, p);
    } else if (sp.type === 'puzzle' && state.options.puzzle !== 'off') {
      state.question = makeQuestion(state.options.puzzle, random);
      state.question.player = p.id;
      state.phase = 'question';
    }
  }

  function drawCard(state, random, depth) {
    var p = cur(state);
    if (!state.deck.length) { state.deck = shuffle(state.discard, random); state.discard = []; }
    var idx = state.deck.shift();
    var card = CARDS[idx];
    if (card.id !== 'key') state.discard.push(idx);
    state.lastCard = { index: idx, id: card.id, text: card.text, player: p.id, n: state.logSeq + 1 };
    log(state, p.name + ' drew a Quest Card: ' + card.text, 'card');
    event(state, { type: 'card', player: p.id, card: idx });
    var i, others;
    switch (card.id) {
      case 'gate': moveTo(state, p, 0, 'card'); gain(state, p, GATE_REWARD); break;
      case 'treasure': gain(state, p, 2); break;
      case 'pet': gain(state, p, 1); break;
      case 'dragon': pay(state, p, 'chest', 1, 'the dragon'); break;
      case 'toCastle': moveTo(state, p, SIZE - 1, 'card'); resolve(state, random, depth + 1); break;
      case 'toCrypt': moveTo(state, p, 1, 'card'); resolve(state, random, depth + 1); break;
      case 'key': p.keys++; break;
      case 'party':
        others = state.players.filter(function (o) { return o !== p; });
        for (i = 0; i < others.length && state.phase !== 'over'; i++) pay(state, others[i], p.id, 1, 'the party', true);
        break;
      case 'share':
        others = state.players.filter(function (o) { return o !== p; });
        for (i = 0; i < others.length && state.phase !== 'over'; i++) pay(state, p, others[i].id, 1, 'sharing loot', true);
        break;
      case 'back3': moveTo(state, p, (p.pos - 3 + SIZE) % SIZE, 'back'); resolve(state, random, depth + 1); break;
      case 'jail': sendToCell(state, p); break;
      case 'speed': moveTo(state, p, (p.pos + 4) % SIZE, 'card'); resolve(state, random, depth + 1); break;
      case 'stable':
        var n = p.pos;
        while (BOARD[n].type !== 'stable') n = (n + 1) % SIZE;
        moveTo(state, p, n, 'card');
        break;
      case 'banner':
        var spots = realmSpaces(card.realm);
        var free = spots.filter(function (s) { return state.owners[s] == null; });
        if (free.length) {
          moveTo(state, p, free[0], 'card');
          state.owners[free[0]] = p.id;
          p.stats.claims++;
          event(state, { type: 'claim', player: p.id, space: free[0] });
          log(state, p.name + ' planted a banner on ' + BOARD[free[0]].name + ' for free!', 'claim');
        } else {
          moveTo(state, p, spots[0], 'card');
          resolve(state, random, depth + 1);
        }
        break;
    }
  }

  function endTurn(state) {
    if (state.phase === 'over') return;
    state.question = null;
    state.offer = null;
    state.current = (state.current + 1) % state.players.length;
    if (state.current === 0) {
      state.round++;
      if (state.options.rounds && state.round > state.options.rounds) {
        endGame(state, 'All ' + state.options.rounds + ' rounds are done');
        return;
      }
    }
    state.phase = cur(state).inCell ? 'cell' : 'roll';
  }

  // ---------------------------------------------------------------------------------------------
  // Moves
  // ---------------------------------------------------------------------------------------------

  /** Whose turn it is (player id), or null when the game is over. */
  function turn(state) { return state.phase === 'over' ? null : cur(state).id; }

  /** What a player may do right now: a list of move types. */
  function legalMoves(state, playerId) {
    var out = ['hero'];
    if (turn(state) !== playerId) return out;
    if (state.phase === 'roll') out.push('roll');
    if (state.phase === 'cell') { out.push('payOut'); if (cur(state).keys > 0) out.push('useKey'); }
    if (state.phase === 'question') out.push('answer');
    if (state.phase === 'buy') { out.push('buy'); out.push('pass'); }
    return out;
  }

  /**
   * Apply one move. Throws an Error with a friendly message when it is not allowed.
   * Moves: { type: 'roll' } | { type: 'buy' } | { type: 'pass' } | { type: 'payOut' } | { type: 'useKey' } | { type: 'answer', choice }
   *        | { type: 'hero', hero }   (pick your hero; anyone, any time before the game ends)
   */
  function move(state, playerId, mv, ctx) {
    var random = (ctx && ctx.random) || Math.random;
    if (state.phase === 'over') throw new Error('The quest is over.');
    var type = mv && mv.type;
    if (type === 'hero') {
      var me = byId(state, playerId);
      if (!me) throw new Error('You are watching this game.');
      if (!HEROES.some(function (h) { return h.id === mv.hero; })) throw new Error('Pick one of the heroes.');
      if (state.players.some(function (o) { return o !== me && o.hero === mv.hero; })) throw new Error('Another player already picked that hero.');
      me.hero = mv.hero;
      return state;
    }
    if (turn(state) !== playerId) throw new Error('It is not your turn.');
    var p = cur(state);
    if (type === 'roll') {
      if (state.phase !== 'roll') throw new Error(state.phase === 'cell' ? 'Get out of the Dungeon Cell first.' : state.phase === 'buy' ? 'Choose to buy or pass first.' : 'Answer the puzzle first.');
      var n = 1 + Math.floor(random() * 6);
      state.lastRoll = { player: p.id, value: n, n: state.eventSeq + 1 };
      event(state, { type: 'roll', player: p.id, value: n });
      log(state, p.name + ' rolled a ' + n + '.', 'roll');
      moveTo(state, p, (p.pos + n) % SIZE, 'walk');
      resolve(state, random);
      if (state.phase === 'roll') endTurn(state);
      return state;
    }
    if (type === 'payOut' || type === 'useKey') {
      if (state.phase !== 'cell') throw new Error('You are not in the Dungeon Cell.');
      if (type === 'useKey') {
        if (p.keys < 1) throw new Error('You have no Escape Key.');
        p.keys--;
        state.discard.push(CARDS.findIndex(function (c) { return c.id === 'key'; }));
        log(state, p.name + ' used an Escape Key to leave the Dungeon Cell.', 'good');
      } else {
        log(state, p.name + ' paid 1 coin into the Treasure Chest to leave the Dungeon Cell.', 'pay');
        if (!pay(state, p, 'chest', 1, 'the Dungeon Cell')) return state;
      }
      p.inCell = false;
      state.phase = 'roll';
      return state;
    }
    if (type === 'buy' || type === 'pass') {
      if (state.phase !== 'buy' || !state.offer) throw new Error('There is nothing to buy right now.');
      var o = state.offer, spc = BOARD[o.space];
      if (type === 'buy') {
        if (p.coins < o.price) throw new Error('You do not have enough coins.');
        pay(state, p, 'bank', o.price, spc.name);
        state.owners[o.space] = p.id;
        p.stats.claims++;
        event(state, { type: 'claim', player: p.id, space: o.space });
        log(state, p.name + ' claimed ' + spc.name + ' for ' + o.price + (o.price === 1 ? ' coin.' : ' coins.'), 'claim');
      } else {
        log(state, p.name + ' passed on ' + spc.name + '.', 'info');
      }
      state.offer = null;
      state.phase = 'roll';
      endTurn(state);
      return state;
    }
    if (type === 'answer') {
      if (state.phase !== 'question' || !state.question) throw new Error('There is no puzzle to answer.');
      var q = state.question;
      var right = Number(mv.choice) === q.answer;
      if (right) {
        p.stats.puzzlesSolved++;
        gain(state, p, PUZZLE_REWARD);
        log(state, p.name + ' solved ' + q.text.replace('?', q.answer) + ' and earned ' + PUZZLE_REWARD + ' coins!', 'good');
      } else {
        log(state, p.name + ' guessed ' + mv.choice + '. The answer was ' + q.answer + '. The door stays shut.', 'info');
      }
      event(state, { type: 'answer', player: p.id, right: right, answer: q.answer });
      state.phase = 'roll';
      endTurn(state);
      return state;
    }
    throw new Error('Unknown move.');
  }

  /** True when the current player is a bot that should act. */
  function botToAct(state) { return state.phase !== 'over' && cur(state).bot; }

  /** One step for the bot whose turn it is. Bots solve 3 of 4 puzzles. */
  function botStep(state, ctx) {
    var random = (ctx && ctx.random) || Math.random;
    var p = cur(state);
    if (state.phase === 'cell') return move(state, p.id, { type: p.keys ? 'useKey' : 'payOut' }, ctx);
    if (state.phase === 'buy') {
      var reserve = 2;
      var pairOwned = realmSpaces(BOARD[state.offer.space].realm).some(function (i) { return state.owners[i] === p.id; });
      var buy = p.coins - state.offer.price >= reserve || pairOwned;
      return move(state, p.id, { type: buy ? 'buy' : 'pass' }, ctx);
    }
    if (state.phase === 'question') {
      var q = state.question;
      var wrong = q.choices.filter(function (c) { return c !== q.answer; });
      var choice = random() < 0.75 ? q.answer : wrong[Math.floor(random() * wrong.length)];
      return move(state, p.id, { type: 'answer', choice: choice }, ctx);
    }
    return move(state, p.id, { type: 'roll' }, ctx);
  }

  // ---------------------------------------------------------------------------------------------
  // Views and results
  // ---------------------------------------------------------------------------------------------

  /** Everything is public except the puzzle answer. */
  function view(state, playerId) {
    var v = JSON.parse(JSON.stringify(state));
    delete v.deck;
    delete v.discard;
    if (v.question) delete v.question.answer;
    v.turn = turn(state);
    v.you = playerId == null ? null : playerId;
    v.legal = playerId == null ? [] : legalMoves(state, playerId);
    v.tolls = {};
    for (var k in state.owners) v.tolls[k] = tollFor(state, Number(k));
    v.worth = {};
    state.players.forEach(function (p) { v.worth[p.id] = worth(state, p); });
    return v;
  }

  /** null while the game runs; afterwards the launcher's match result (bots are left out). */
  function result(state) {
    if (state.phase !== 'over') return null;
    var win = byId(state, state.winner);
    return {
      summary: { text: (win ? win.name : 'Someone') + ' won with ' + (win ? win.coins : 0) + ' coins. ' + state.endReason + '.' },
      players: state.players.filter(function (p) { return !p.bot; }).map(function (p) {
        return { id: p.id, place: p.place, stats: {
          finalCoins: p.coins, claims: p.stats.claims, tollsCollected: p.stats.tollsCollected,
          puzzlesSolved: p.stats.puzzlesSolved, laps: p.stats.laps,
        } };
      }),
    };
  }

  return {
    BOARD: BOARD, REALMS: REALMS, HEROES: HEROES, CARDS: CARDS, CELL: CELL,
    setup: setup, move: move, view: view, result: result, turn: turn,
    legalMoves: legalMoves, botToAct: botToAct, botStep: botStep, tollFor: tollFor,
  };
});
