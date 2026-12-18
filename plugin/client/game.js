/*
 * Kingdom Keys client. Draws the board from a view (rules.view) and sends moves.
 *
 * Three ways to run:
 *  - Launcher: inside the Game Launcher frame. The launcher's server runs ../server.js; we get views through
 *    Launcher.connect() and send moves with game.move().
 *  - Stand-alone mockup: opened directly. We run rules.js here, hot-seat, with bots taking their turns.
 *  - Car screen (car/, built by tools/build-car.js): hot-seat like the mockup, but the players come from the car
 *    (window.BackseatGames), every move is saved there, and "It's Milo's turn!" covers the screen between kids.
 */
(function () {
  'use strict';
  var R = window.KingdomRules;
  var $ = function (id) { return document.getElementById(id); };
  var PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  var SEAT_COLORS = ['#ffb341', '#38bdf8', '#e879f9', '#4ade80'];
  var ICONS = { quest: '📜', stable: '🐴', potion: '🧪', puzzle: '🧩' };
  var CORNER_ART = { gate: 'c-helper', cell: 'c-cell', chest: 'c-robot', trap: 'c-witch' };
  var art = function (name) { return 'art/' + name + '.webp'; };
  var heroArt = function (hero) { return art('hero-' + hero); };

  var mode = null;          // 'launcher' | 'local'
  var launcher = null;      // Launcher SDK handle
  var ctxPlayers = {};      // launcher colors by player id
  var local = null;         // { state, seats }
  var view = null;          // what we draw
  var seenEvent = 0, seenLog = 0, seenCard = 0;
  var busy = false, pending = null;
  var car = null;           // car screen: { sdk, covered, finished }

  // -------------------------------------------------------------------------------------------
  // Board geometry: index -> grid cell. 0 is bottom-right, then clockwise.
  // -------------------------------------------------------------------------------------------
  function cellFor(i) {
    if (i === 0) return { r: 9, c: 9, side: 'corner' };
    if (i < 8) return { r: 9, c: 9 - i, side: 'bottom' };
    if (i === 8) return { r: 9, c: 1, side: 'corner' };
    if (i < 16) return { r: 9 - (i - 8), c: 1, side: 'left' };
    if (i === 16) return { r: 1, c: 1, side: 'corner' };
    if (i < 24) return { r: 1, c: 1 + (i - 16), side: 'top' };
    if (i === 24) return { r: 1, c: 9, side: 'corner' };
    return { r: 1 + (i - 24), c: 9, side: 'right' };
  }

  function buildBoard() {
    var board = $('board');
    R.BOARD.forEach(function (sp, i) {
      var g = cellFor(i);
      var el = document.createElement('div');
      el.className = 'space ' + sp.type + ' side-' + g.side + (g.side === 'corner' ? ' corner' : '');
      el.id = 'sp' + i;
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.style.gridRow = g.r; el.style.gridColumn = g.c;
      var html = '';
      if (sp.type === 'claim') {
        var realm = R.REALMS[sp.realm];
        el.style.setProperty('--c', realm.color);
        html = '<img class="gd" alt="" src="' + art(realm.guardian) + '"><div class="band"></div><div class="nm">' + sp.name + '</div><div class="pr">' + sp.price + '🪙</div>';
      } else if (CORNER_ART[sp.type]) {
        html = '<div class="ic"><img alt="" src="' + art(CORNER_ART[sp.type]) + '"></div><div class="nm">' + sp.name + '</div>';
      } else {
        html = '<div class="ic">' + (ICONS[sp.type] || '') + '</div><div class="nm">' + sp.name + '</div>';
      }
      el.innerHTML = html;
      el.title = sp.name + (sp.note ? ': ' + sp.note : sp.type === 'claim' ? ' (' + R.REALMS[sp.realm].name + ', ' + sp.price + ' coin' + (sp.price > 1 ? 's' : '') + ')' : '');
      board.appendChild(el);
    });
    var die = $('die');
    for (var k = 0; k < 9; k++) die.appendChild(document.createElement('i'));
    showDie(1);
  }

  function showDie(n) {
    var pips = $('die').children;
    for (var k = 0; k < 9; k++) pips[k].style.visibility = PIPS[n].indexOf(k) >= 0 ? 'visible' : 'hidden';
  }

  function spaceCenter(i) {
    var el = $('sp' + i), wrap = $('tokens').getBoundingClientRect(), r = el.getBoundingClientRect();
    return { x: r.left - wrap.left + r.width / 2, y: r.top - wrap.top + r.height / 2 };
  }

  // -------------------------------------------------------------------------------------------
  // Helpers about players
  // -------------------------------------------------------------------------------------------
  function colorOf(p) {
    if (ctxPlayers[p.id] && ctxPlayers[p.id].color) return ctxPlayers[p.id].color;
    return p.color || SEAT_COLORS[p.seat % SEAT_COLORS.length];
  }
  function pById(id) { return view.players.filter(function (p) { return p.id === id; })[0]; }
  function current() { return view.players[view.current]; }
  /** Can the person at this screen act for the current player? */
  function canAct() {
    if (!view || view.phase === 'over' || busy) return false;
    var c = current();
    if (mode === 'local') return !c.bot;
    return view.turn != null && view.turn === view.you;
  }

  // -------------------------------------------------------------------------------------------
  // Tokens and animation
  // -------------------------------------------------------------------------------------------
  var tokenPos = {};   // player id -> space index currently drawn

  function placeToken(p, idx, cls) {
    var el = $('tok-' + p.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'token';
      el.id = 'tok-' + p.id;
      $('tokens').appendChild(el);
    }
    el.style.setProperty('--pc', colorOf(p));
    el.style.backgroundImage = 'url(' + heroArt(p.hero) + ')';
    el.title = p.name;
    var c = spaceCenter(idx);
    var here = view.players.filter(function (o) { return (tokenPos[o.id] != null ? tokenPos[o.id] : o.pos) === idx; });
    var k = here.indexOf(p), n = here.length;
    var off = n > 1 ? (k - (n - 1) / 2) * ($('tokens').clientWidth * 0.028) : 0;
    el.classList.remove('hop', 'slow');
    if (cls) { void el.offsetWidth; el.classList.add(cls); }
    el.style.left = (c.x + off) + 'px';
    el.style.top = (c.y + (n > 2 ? (k % 2 ? 6 : -6) : 0)) + 'px';
    el.classList.toggle('turn', view.phase !== 'over' && view.turn === p.id);
  }

  function placeAll() {
    view.players.forEach(function (p) { if (tokenPos[p.id] == null) tokenPos[p.id] = p.pos; });
    view.players.forEach(function (p) { placeToken(p, tokenPos[p.id]); });
  }

  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function animateMove(e) {
    var p = pById(e.player);
    if (!p) return;
    if (e.how === 'walk') {
      var i = e.from;
      while (i !== e.to) {
        i = (i + 1) % R.BOARD.length;
        tokenPos[p.id] = i;
        placeToken(p, i, 'hop');
        await wait(170);
      }
    } else {
      tokenPos[p.id] = e.to;
      placeToken(p, e.to, 'slow');
      await wait(520);
    }
    view.players.forEach(function (o) { if (o !== p) placeToken(o, tokenPos[o.id]); });
  }

  async function animateRoll(e) {
    var die = $('die');
    die.classList.remove('rolling'); void die.offsetWidth; die.classList.add('rolling');
    for (var k = 0; k < 6; k++) { showDie(1 + Math.floor(Math.random() * 6)); await wait(80); }
    showDie(e.value);
    await wait(220);
  }

  function floatCoins(e) {
    var card = $('pc-' + e.player);
    if (!card || !e.delta) return;
    var f = document.createElement('div');
    f.className = 'float ' + (e.delta > 0 ? 'plus' : 'minus');
    f.textContent = (e.delta > 0 ? '+' : '') + e.delta + '🪙';
    card.appendChild(f);
    setTimeout(function () { f.remove(); }, 1500);
  }

  async function playEvents(events) {
    for (var k = 0; k < events.length; k++) {
      var e = events[k];
      if (e.type === 'roll') await animateRoll(e);
      else if (e.type === 'move') await animateMove(e);
      else if (e.type === 'coins') { floatCoins(e); await wait(60); }
      else if (e.type === 'claim') {
        var el = $('sp' + e.space), p = pById(e.player);
        if (p) el.style.setProperty('--owner', colorOf(p));
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        await wait(250);
      }
    }
  }

  // -------------------------------------------------------------------------------------------
  // Drawing
  // -------------------------------------------------------------------------------------------
  function drawSpaces() {
    R.BOARD.forEach(function (sp, i) {
      $('sp' + i).classList.toggle('offer', view.phase === 'buy' && !!view.offer && view.offer.space === i);
      if (sp.type !== 'claim') return;
      var el = $('sp' + i), owner = view.owners[i];
      el.classList.toggle('owned', owner != null);
      var flag = el.querySelector('.flag'), toll = el.querySelector('.toll');
      if (owner == null) { if (flag) flag.remove(); if (toll) toll.remove(); return; }
      var p = pById(owner);
      el.style.setProperty('--owner', colorOf(p));
      if (!flag) { flag = document.createElement('div'); flag.className = 'flag'; el.appendChild(flag); }
      flag.style.backgroundImage = 'url(' + heroArt(p.hero) + ')';
      flag.title = 'Owned by ' + p.name;
      if (!toll) { toll = document.createElement('div'); toll.className = 'toll'; el.appendChild(toll); }
      toll.textContent = 'toll ' + view.tolls[i];
    });
  }

  function drawPlayers() {
    var html = view.players.map(function (p) {
      var chips = [];
      Object.keys(view.owners).forEach(function (k) {
        if (view.owners[k] !== p.id) return;
        var sp = R.BOARD[k];
        chips.push('<span class="chip" style="--c:' + R.REALMS[sp.realm].color + '">' + sp.name + '</span>');
      });
      var tags = [];
      if (p.bot) tags.push('bot');
      if (p.inCell) tags.push('in the Dungeon Cell');
      if (p.keys) tags.push(p.keys + ' Escape Key' + (p.keys > 1 ? 's' : ''));
      if (view.you === p.id && mode === 'launcher') tags.push('you');
      var canPick = mode === 'launcher' && view.you === p.id && view.phase !== 'over';
      return '<div class="pcard' + (view.phase !== 'over' && view.turn === p.id ? ' turn' : '') + '" id="pc-' + p.id + '" style="--pc:' + colorOf(p) + '">' +
        '<div class="av"><img alt="" src="' + heroArt(p.hero) + '"></div>' +
        '<div><div class="nm">' + esc(p.name) + '</div><div class="meta">' + (tags.join(' · ') || heroName(p.hero)) +
          (canPick ? ' <button class="hero-btn" data-act="pickHero">change hero</button>' : '') + '</div></div>' +
        '<div class="coins">' + p.coins + '🪙<small>realms worth ' + (view.worth[p.id] || 0) + '</small></div>' +
        (chips.length ? '<div class="chips">' + chips.join('') + '</div>' : '') +
        '</div>';
    }).join('');
    $('players').innerHTML = html;
  }

  function drawLog() {
    var box = $('log');
    view.log.forEach(function (l) {
      if (l.n <= seenLog) return;
      var d = document.createElement('div');
      d.className = l.kind;
      d.textContent = l.text;
      box.appendChild(d);
      seenLog = l.n;
    });
    while (box.children.length > 80) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  function drawCenter() {
    $('chest').textContent = view.chest;
    $('bank').textContent = view.bank;
    $('round').textContent = view.round + (view.options.rounds ? ' / ' + view.options.rounds : '');
    if (view.lastRoll) showDie(view.lastRoll.value);
    var c = current(), status = '', actions = '';
    if (view.phase === 'over') {
      var w = pById(view.winner);
      status = '<b>' + esc(w.name) + '</b> wins the kingdom! ' + esc(view.endReason) + '.';
      actions = car ? '' : '<button class="btn" data-act="showEnd">See the winners</button>';
    } else if (canAct()) {
      var who = mode === 'local' && humans() > 1 ? '<b>' + esc(c.name) + '</b>, your turn' : 'Your turn';
      if (view.phase === 'roll') { status = who + '. Roll the die!'; actions = '<button class="btn" data-act="roll">Roll 🎲</button>'; }
      else if (view.phase === 'cell') {
        status = who + '. You are in the Dungeon Cell.';
        actions = '<button class="btn small" data-act="payOut">Pay 1 coin</button>' + (c.keys ? '<button class="btn alt small" data-act="useKey">Use Escape Key</button>' : '');
      } else if (view.phase === 'buy' && view.offer) {
        var sp = R.BOARD[view.offer.space];
        status = who + '. Buy <b>' + esc(sp.name) + '</b> for ' + view.offer.price + ' coin' + (view.offer.price > 1 ? 's' : '') + '?' +
          (R.BOARD.some(function (o, i) { return o.realm === sp.realm && view.owners[i] === c.id; }) ? ' You own the other one, so tolls would double!' : '');
        actions = '<button class="btn" data-act="buy">Buy for ' + view.offer.price + '🪙</button><button class="btn alt" data-act="pass">Pass</button>';
      } else if (view.phase === 'question') { status = who + '. Solve the Puzzle Door!'; actions = '<button class="btn" data-act="openQuestion">Open the puzzle</button>'; }
    } else {
      status = '<b>' + esc(c.name) + '</b> ' + (c.name === 'You' ? 'are' : 'is') + ' taking a turn…';
    }
    $('status').innerHTML = status;
    $('actions').innerHTML = actions;
  }

  function drawTools() {
    $('tools').innerHTML = mode === 'local' && !car
      ? '<button class="ghost" data-act="newGame">New game</button><button class="ghost" data-act="rules">How to play</button>'
      : '<button class="ghost" data-act="rules">How to play</button>';
  }

  function drawAll() {
    drawSpaces(); drawPlayers(); drawLog(); drawCenter(); placeAll();
    if (view.phase === 'question' && canAct() && $('modal').classList.contains('hidden')) openQuestion();
  }

  // -------------------------------------------------------------------------------------------
  // Modals
  // -------------------------------------------------------------------------------------------
  function modal(html) { var m = $('modal'); m.innerHTML = '<div class="sheet">' + html + '</div>'; m.classList.remove('hidden'); }
  function closeModal() { $('modal').classList.add('hidden'); $('modal').innerHTML = ''; }

  function openQuestion() {
    var q = view.question;
    if (!q) return;
    modal('<img class="art" alt="" src="' + art('g-lore') + '"><h2>Puzzle Door</h2><p>The Lorekeeper asks:</p><div class="q">' + esc(q.text) + '</div>' +
      '<div class="choices">' + q.choices.map(function (c) { return '<button data-act="answer" data-v="' + c + '">' + c + '</button>'; }).join('') + '</div>');
  }

  function showCard(card) {
    var p = pById(card.player);
    return new Promise(function (resolve) {
      modal('<img class="art" alt="" src="' + art('c-captain') + '"><h2>Quest Card</h2><p>' + esc(p ? p.name + ': ' : '') + esc(card.text) + '</p><button class="btn" data-act="closeCard">OK!</button>');
      var done = function () { closeModal(); resolve(); };
      pendingClose = done;
      if (p && p.bot) setTimeout(function () { if (pendingClose === done) { pendingClose = null; done(); } }, 2200);
    });
  }
  var pendingClose = null;

  // Car screen: save after every move, cover the screen when a different kid is up, send the result at the end.
  async function carTurn() {
    var st = local.state, c = st.players[st.current];
    if (st.phase === 'over') {
      if (car.finished) return false;
      car.finished = true;
      car.sdk.save(st, 'Game over');
      var w = st.players.filter(function (p) { return p.id === st.winner; })[0] || { name: 'Someone', coins: 0 };
      setTimeout(function () {
        car.sdk.finish({
          places: st.players.map(function (p) { return p.place || st.players.length; }),
          stats: st.players.map(function (p) { return { finalCoins: p.coins, claims: p.stats.claims, puzzlesSolved: p.stats.puzzlesSolved, laps: p.stats.laps }; }),
          endReason: w.name + ' won with ' + w.coins + ' coins. ' + st.endReason + '.',
          rounds: st.round,
        });
      }, 1400);
      return true;
    }
    car.sdk.save(st, c.name + '’s turn · round ' + st.round);
    if (!c.bot && car.covered !== c.id) {
      car.covered = c.id;
      busy = true;
      await car.sdk.cover(c.seat, c.name + ' is up. Only ' + c.name + ' taps the button.');
      busy = false;
      drawAll();
    }
    return false;
  }

  function showEnd() {
    if (car) return;   // the car player shows who won
    var ranked = view.players.slice().sort(function (a, b) { return a.place - b.place; });
    var order = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
    var h = { 1: 110, 2: 80, 3: 56 };
    modal('<h2>The kingdom has a champion!</h2><p>' + esc(view.endReason) + '.</p><div class="podium">' + order.map(function (p) {
      return '<div><img alt="" src="' + heroArt(p.hero) + '"><div style="font-family:Lilita One;color:' + colorOf(p) + '">' + esc(p.name) + '</div><div>' + p.coins + '🪙</div>' +
        '<div class="step" style="--pc:' + colorOf(p) + ';height:' + (h[p.place] || 40) + 'px">' + p.place + '</div></div>';
    }).join('') + '</div>' + (mode === 'local' ? '<button class="btn" data-act="newGame">Play again</button> ' : '') + '<button class="ghost" data-act="close">Look at the board</button>');
  }

  function showRules() {
    modal('<h2>How to play</h2><div style="text-align:left;font-size:15px;line-height:1.5">' +
      '<p>🎲 Roll one die and walk your hero around the kingdom.</p>' +
      '<p>🏰 <b>Free realm?</b> Choose to buy it or pass. <b>Someone else\'s?</b> Pay them the toll. Own both spaces of a color and the toll doubles!</p>' +
      '<p>🚪 Pass the <b>Town Gate</b> for 2 coins. 🧩 <b>Puzzle Doors</b> pay 2 coins for a right answer.</p>' +
      '<p>🧪 <b>Potion Shops</b> and the <b>Dungeon Cell</b> put coins in the <b>Treasure Chest</b>. Land on it to take them all.</p>' +
      '<p>🐴 <b>Stables</b> let you ride to the next stable. 📜 <b>Quest Cards</b> can help or trick you.</p>' +
      '<p>🧙 The <b>Witch\'s Trap</b> sends you to the Dungeon Cell. Pay 1 coin or use an Escape Key to get out.</p>' +
      '<p>🏆 When a hero runs out of coins, or the Royal Bank is empty, the richest hero wins.</p></div>' +
      '<button class="btn" data-act="close">Let\'s go!</button>');
  }

  function showHeroPicker() {
    var me = pById(view.you);
    modal('<h2>Choose your hero</h2><div class="choices" style="grid-template-columns:repeat(4,1fr)">' + R.HEROES.map(function (h) {
      var taken = view.players.some(function (p) { return p !== me && p.hero === h.id; });
      return '<button data-act="setHero" data-v="' + h.id + '"' + (taken ? ' disabled' : '') + ' style="padding:4px;font-size:13px;font-family:Nunito"><img alt="" style="width:100%" src="' + heroArt(h.id) + '">' + h.name + '</button>';
    }).join('') + '</div>');
  }

  // -------------------------------------------------------------------------------------------
  // State updates (both modes)
  // -------------------------------------------------------------------------------------------
  async function update(v) {
    if (busy) { pending = v; return; }
    busy = true;
    var first = !view;
    view = v;
    drawPlayers(); drawTools();
    var fresh = v.events.filter(function (e) { return e.n > seenEvent; });
    if (first) fresh = [];
    if (v.events.length) seenEvent = v.events[v.events.length - 1].n;
    drawCenter();
    await playEvents(fresh);
    if (v.lastCard && v.lastCard.n > seenCard) {
      var showIt = !first;
      seenCard = v.lastCard.n;
      if (showIt) await showCard(v.lastCard);
    }
    busy = false;
    view.players.forEach(function (p) { tokenPos[p.id] = p.pos; });
    drawAll();
    if (pending) { var nx = pending; pending = null; update(nx); return; }
    if (car && await carTurn()) return;
    if (mode === 'local') scheduleBot();
    if (view.phase === 'over' && fresh.length) setTimeout(showEnd, 600);
  }

  function send(mv) {
    if (mode === 'launcher') {
      launcher.move(mv).catch(function () {});
      return;
    }
    try {
      R.move(local.state, current().id, mv, { random: Math.random });
    } catch (err) { toast(err.message); return; }
    update(R.view(local.state, null));
  }

  var botTimer = null;
  function scheduleBot() {
    clearTimeout(botTimer);
    if (!local || !R.botToAct(local.state)) return;
    botTimer = setTimeout(function () {
      if (busy || !R.botToAct(local.state)) return;
      R.botStep(local.state, { random: Math.random });
      update(R.view(local.state, null));
    }, 750);
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2600);
  }

  // -------------------------------------------------------------------------------------------
  // Clicks
  // -------------------------------------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    if (act === 'roll' || act === 'payOut' || act === 'useKey' || act === 'buy' || act === 'pass') { if (canAct()) send({ type: act }); }
    else if (act === 'openQuestion') openQuestion();
    else if (act === 'answer') { closeModal(); send({ type: 'answer', choice: Number(v) }); }
    else if (act === 'closeCard') { if (pendingClose) { var f = pendingClose; pendingClose = null; f(); } }
    else if (act === 'close') closeModal();
    else if (act === 'showEnd') showEnd();
    else if (act === 'rules') showRules();
    else if (act === 'pickHero') showHeroPicker();
    else if (act === 'setHero') { closeModal(); send({ type: 'hero', hero: v }); }
    else if (act === 'newGame') { closeModal(); if (!car) showSetup(); }
  });
  // Tap or click a space to see what it is (the only way to read names on a small board).
  document.addEventListener('click', function (ev) {
    var sp = ev.target.closest('.space');
    if (!sp || !view || busy || !$('modal').classList.contains('hidden')) return;
    showSpace(Number(sp.id.slice(2)));
  });
  document.addEventListener('keydown', function (ev) {
    var sp = ev.target.closest && ev.target.closest('.space');
    if (sp && (ev.key === 'Enter' || ev.key === ' ') && view) { ev.preventDefault(); showSpace(Number(sp.id.slice(2))); }
  });
  function showSpace(i) {
    var sp = R.BOARD[i], rows = [];
    if (sp.type === 'claim') {
      var realm = R.REALMS[sp.realm], owner = view.owners[i] != null ? pById(view.owners[i]) : null;
      rows.push(['Realm', '<span class="chip" style="--c:' + realm.color + '">' + esc(realm.name) + '</span>']);
      rows.push(['Price', sp.price + '🪙']);
      rows.push(['Owner', owner ? esc(owner.name) : 'Nobody yet']);
      rows.push(['Toll', owner ? view.tolls[i] + '🪙' + (view.tolls[i] > sp.price ? ' (pair owned, doubled)' : '') : sp.price + '🪙, or ' + sp.price * 2 + '🪙 with the pair']);
      var pair = R.BOARD.map(function (o, k) { return o.realm === sp.realm && k !== i ? o.name : null; }).filter(Boolean)[0];
      rows.push(['Pair', esc(pair)]);
    }
    var pic = sp.type === 'claim' ? art(R.REALMS[sp.realm].guardian) : CORNER_ART[sp.type] ? art(CORNER_ART[sp.type]) : null;
    modal((pic ? '<img class="art" alt="" src="' + pic + '">' : '<div style="font-size:56px;margin-top:-10px">' + (ICONS[sp.type] || '') + '</div>') +
      '<h2>' + esc(sp.name) + '</h2>' + (sp.note ? '<p>' + esc(sp.note) + '.</p>' : '') +
      rows.map(function (r) { return '<div class="info-row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') +
      '<div style="margin-top:16px"><button class="btn small" data-act="close">OK</button></div>');
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === ' ' || ev.key === 'Enter') {
      var btn = document.querySelector('#actions .btn');
      if (btn && $('modal').classList.contains('hidden') && document.activeElement === document.body) { ev.preventDefault(); btn.click(); }
    }
  });
  function fitBoard() {
    var w = document.querySelector('.board-wrap').clientWidth;
    document.querySelector('.board-wrap').classList.toggle('compact', w > 0 && w < 600);
    if (view) placeAll();
  }
  window.addEventListener('resize', fitBoard);
  window.addEventListener('orientationchange', function () { setTimeout(fitBoard, 200); });

  // -------------------------------------------------------------------------------------------
  // Stand-alone setup screen
  // -------------------------------------------------------------------------------------------
  var seats = [
    { on: true, bot: false, name: 'You', hero: 'knight' },
    { on: true, bot: true, name: 'Captain Aria', hero: 'mage' },
    { on: true, bot: true, name: 'Bram', hero: 'ranger' },
    { on: false, bot: true, name: 'Greta', hero: 'rogue' },
  ];
  function humans() { return local ? local.state.players.filter(function (p) { return !p.bot; }).length : 0; }
  function heroName(id) { var h = R.HEROES.filter(function (x) { return x.id === id; })[0]; return h ? h.name : id; }

  function drawSeats() {
    $('seats').innerHTML = seats.map(function (s, i) {
      return '<div class="seat' + (s.on ? '' : ' off') + '"><span class="swatch" style="background:' + SEAT_COLORS[i] + '"></span>' +
        '<div class="portrait"><img alt="" src="' + heroArt(s.hero) + '"></div>' +
        '<input data-seat="' + i + '" value="' + esc(s.name) + '" maxlength="24" aria-label="Player ' + (i + 1) + ' name">' +
        '<div class="row">' +
        (i === 0 ? '' : '<button data-seatact="toggle" data-seat="' + i + '" class="' + (s.on ? '' : 'on') + '">' + (s.on ? 'Remove' : 'Add hero') + '</button>') +
        '<button data-seatact="human" data-seat="' + i + '" class="' + (!s.bot ? 'on' : '') + '">Person</button>' +
        '<button data-seatact="bot" data-seat="' + i + '" class="' + (s.bot ? 'on' : '') + '">Bot</button></div>' +
        '<div class="hero-strip">' + R.HEROES.map(function (h) {
          var taken = seats.some(function (o, j) { return j !== i && o.on && o.hero === h.id; });
          return '<button title="' + h.name + '" data-seatact="hero" data-seat="' + i + '" data-v="' + h.id + '" class="' + (s.hero === h.id ? 'on' : '') + (taken ? ' taken' : '') + '"><img alt="' + h.name + '" src="' + heroArt(h.id) + '"></button>';
        }).join('') + '</div></div>';
    }).join('');
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-seatact]');
    if (!b) return;
    var s = seats[Number(b.getAttribute('data-seat'))], a = b.getAttribute('data-seatact');
    if (a === 'toggle') s.on = !s.on;
    if (a === 'human') s.bot = false;
    if (a === 'bot') s.bot = true;
    if (a === 'hero') {
      var v = b.getAttribute('data-v');
      var other = seats.filter(function (o) { return o !== s && o.on && o.hero === v; })[0];
      if (other) other.hero = s.hero;
      s.hero = v;
    }
    drawSeats();
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.hasAttribute('data-seat')) seats[Number(ev.target.getAttribute('data-seat'))].name = ev.target.value;
  });

  function showSetup() {
    clearTimeout(botTimer);
    local = null; view = null; seenEvent = 0; seenLog = 0; seenCard = 0; tokenPos = {};
    $('log').innerHTML = ''; $('tokens').innerHTML = '';
    $('table').classList.add('hidden');
    $('setup').classList.remove('hidden');
    drawSeats();
  }

  $('startBtn').addEventListener('click', function () {
    var players = [];
    seats.forEach(function (s, i) {
      if (!s.on) return;
      players.push({ id: 'seat' + i, name: (s.name || 'Hero ' + (i + 1)) + (s.bot ? ' (bot)' : ''), hero: s.hero, bot: s.bot, color: SEAT_COLORS[i] });
    });
    if (players.length < 2) { toast('Add at least one more hero.'); return; }
    local = { state: R.setup({ players: players, options: { puzzle: $('optPuzzle').value, rounds: Number($('optRounds').value) }, random: Math.random }) };
    $('setup').classList.add('hidden');
    $('table').classList.remove('hidden');
    fitBoard();
    update(R.view(local.state, null));
  });

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // -------------------------------------------------------------------------------------------
  // Start
  // -------------------------------------------------------------------------------------------
  buildBoard();
  if (window.Launcher && window.parent !== window) {
    mode = 'launcher';
    $('table').classList.remove('hidden');
    fitBoard();
    launcher = window.Launcher.connect({
      onState: function (v, ctx) {
        ctxPlayers = {};
        (ctx.players || []).forEach(function (p) { ctxPlayers[p.id] = p; });
        update(v);
      },
      onError: function (msg) { toast(msg); },
    });
  } else if (window.BackseatGames) {
    startCar();
  } else {
    mode = 'local';
    showSetup();
  }

  async function startCar() {
    mode = 'local';
    var sdk = window.BackseatGames;
    var g = await sdk.start();
    car = { sdk: sdk, covered: null, finished: false };
    if (g.state && g.state.players) {
      local = { state: g.state };
    } else {
      var players = g.seats.map(function (s) {
        return { id: 'seat' + s.seat, name: s.name, color: s.color, bot: !!s.bot };
      });
      var o = g.options || {};
      local = { state: R.setup({ players: players, options: { puzzle: o.puzzle || 'easy', rounds: o.rounds != null ? Number(o.rounds) : 10 }, random: Math.random }) };
    }
    document.body.classList.add('car');
    $('table').classList.remove('hidden');
    fitBoard();
    update(R.view(local.state, null));
  }
})();
