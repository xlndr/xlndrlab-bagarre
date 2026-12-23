/* Bagarre xlndr : 4 joueur·ses max, pair-à-pair (PeerJS). L'hôte simule, les autres envoient leurs touches. */
(function () {
'use strict';
var W = 800, H = 450, COLORS = ['#ff595e', '#4cc9f0', '#ffca3a', '#8ac926'];
var PF = [ // plateformes (on atterrit dessus par le haut)
  { x: 180, y: 340, w: 440 }, { x: 230, y: 235, w: 120 }, { x: 450, y: 235, w: 120 }
];
var $ = function (id) { return document.getElementById(id); };
var isHost = false, peer = null, conns = {}, mySlot = 0, myName = '', code = '';
var lastSnap = 0, lobbyList = [], running = false, snap = null, winner = -1, players = [];
var tries = 0, keys = { l: 0, r: 0, j: 0, a: 0 }, lastSent = '';

function setMsg(t) { $('msg').textContent = t || ''; }
function link() { return location.origin + location.pathname + '?r=' + code; }
function rid() { var s = '', a = 'abcdefghjkmnpqrstuvwxyz23456789'; var u = crypto.getRandomValues(new Uint8Array(8)); for (var i = 0; i < 8; i++) s += a[u[i] % a.length]; return s; }

/* ---------- Réseau ---------- */
function newPeer(id, cb) {
  var o = { debug: 0 }, m = /[?&]srv=(localhost|127\.0\.0\.1):(\d+)/.exec(location.search);   // test local seulement
  if (m) { o.host = m[1]; o.port = +m[2]; o.path = '/'; o.secure = false; }
  var n = window.BAGARRE_NET || {};
  if (!m && n.host) { o.host = n.host; o.port = n.port; o.path = n.path; o.secure = n.secure; if (n.key) o.key = n.key; }
  var go = function (ice) { if (ice) o.config = { iceServers: ice }; cb(new Peer(id, o)); };
  if (!m && n.host && n.credUrl && n.turn) {   // identifiants TURN valables 1 h, jamais écrits dans l'app
    var ac = new AbortController(), tm = setTimeout(function () { ac.abort(); }, 4000), stun = [{ urls: 'stun:' + n.turn.replace(/^turn:/, '').split('?')[0] }];
    fetch(n.credUrl, { cache: 'no-store', signal: ac.signal }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (c) {
      clearTimeout(tm); go(stun.concat([{ urls: n.turn, username: c.username, credential: c.credential }]));
    }).catch(function () { clearTimeout(tm); go(stun); });
  } else go(n.host ? [] : null);   // serveur à nous sans TURN : aucune liste publique tierce
}
function createRoom() {
  myName = $('name').value.trim() || 'Joueur 1';
  code = rid(); isHost = true; mySlot = 0;
  lobbyList = [{ slot: 0, name: myName, bot: false }];
  setMsg('Création de la partie…');
  newPeer('xlbag-' + code, function (p) { peer = p; wireHost(); });
}
function wireHost() {
  peer.on('open', function () { showRoom(); setMsg(''); });
  peer.on('error', function (e) { if (e.type === 'unavailable-id' && ++tries < 5) { peer.destroy(); createRoom(); } else setMsg('Réseau : ' + e.type); });
  peer.on('connection', function (c) {
    c.on('data', function (m) { onHostMsg(c, m); });
    c.on('close', function () { dropConn(c); });
    c.on('error', function () { dropConn(c); });
  });
}

function onHostMsg(c, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'join') {
    if (c._slot != null) return;
    if (running) { c.send({ t: 'full', why: 'Partie déjà lancée' }); return; }
    var slot = -1;
    for (var i = 1; i < 4; i++) if (!conns[i] && !lobbyList.some(function (p) { return p.slot === i && !p.bot; })) { slot = i; break; }
    if (slot < 0) { c.send({ t: 'full', why: 'Partie pleine (4 max)' }); return; }
    c._slot = slot; conns[slot] = c;
    lobbyList = lobbyList.filter(function (p) { return p.slot !== slot; });
    lobbyList.push({ slot: slot, name: (typeof m.name === 'string' && m.name.trim() ? m.name : 'Joueur ' + (slot + 1)).slice(0, 10), bot: false });
    c.send({ t: 'hello', slot: slot });
    bcastLobby();
  } else if (m.t === 'in' && c._slot != null && players[c._slot]) {
    players[c._slot].in = { l: m.l ? 1 : 0, r: m.r ? 1 : 0, j: m.j ? 1 : 0, a: m.a ? 1 : 0 };
  }
}
function dropConn(c) {
  var s = c._slot; if (s == null) return;
  delete conns[s];
  if (running && players[s]) { players[s].stocks = 0; players[s].dead = true; }
  lobbyList = lobbyList.filter(function (p) { return p.slot !== s; });
  bcastLobby();
}
function bcast(m) { for (var k in conns) try { conns[k].send(m); } catch (e) { } }
function bcastLobby() { renderLobby(); bcast({ t: 'lobby', players: lobbyList }); }

function joinRoom(c0) {
  myName = $('name').value.trim() || 'Joueur';
  code = c0; isHost = false;
  setMsg('Connexion à la partie…');
  newPeer(undefined, function (p) { peer = p; wireClient(c0); });
}
function wireClient(c0) {
  peer.on('error', function (e) { setMsg(e.type === 'peer-unavailable' ? 'Partie introuvable (lien périmé ?)' : 'Réseau : ' + e.type); showHome(); });
  peer.on('open', function () {
    var c = peer.connect('xlbag-' + c0, { reliable: true });
    var to = setTimeout(function () { if (!conns.h) { setMsg('Impossible de se connecter (réseau trop strict ?)'); showHome(); } }, 15000);
    c.on('open', function () { conns.h = c; clearTimeout(to); c.send({ t: 'join', name: myName }); });
    c.on('data', onClientMsg);
    c.on('close', function () { setMsg('L\'hôte est parti.'); stopGame(); showHome(); });
  });
}
function onClientMsg(m) {
  if (m.t === 'hello') { mySlot = m.slot; showRoom(); setMsg(''); }
  else if (m.t === 'full') { setMsg(m.why); showHome(); }
  else if (m.t === 'lobby' && Array.isArray(m.players)) { lobbyList = m.players.slice(0, 4).map(function (p) { return { slot: p.slot | 0, name: String(p.name).slice(0, 10), bot: !!p.bot }; }); renderLobby(); }
  else if (m.t === 'start') { startGame(); }
  else if (m.t === 's' && Array.isArray(m.p) && m.p.length <= 4) { lastSnap = Date.now(); while (players.length < m.p.length) players.push({}); applySnap(m); }
  else if (m.t === 'end') { winner = m.w; }
}
function sendInput() {
  var s = keys.l + ',' + keys.r + ',' + keys.j + ',' + keys.a; if (s === lastSent) return; lastSent = s;
  if (isHost) { if (players[0]) players[0].in = { l: keys.l, r: keys.r, j: keys.j, a: keys.a }; }
  else if (conns.h) conns.h.send({ t: 'in', l: keys.l, r: keys.r, j: keys.j, a: keys.a });
}

/* ---------- Lobby ---------- */
function showHome() { $('home').style.display = ''; $('room').style.display = 'none'; }
function showRoom() {
  $('home').style.display = 'none'; $('room').style.display = '';
  $('link').textContent = isHost ? link() : 'Tu as rejoint la partie ' + code;
  $('start').style.display = $('bots').parentNode.style.display = isHost ? '' : 'none';
  $('share').style.display = isHost ? '' : 'none';
  renderLobby();
}
function renderLobby() {
  var el = $('slots'); el.textContent = '';
  for (var i = 0; i < 4; i++) {
    var p = lobbyList.filter(function (q) { return q.slot === i; })[0];
    var d = document.createElement('div'); d.className = 'slot' + (p ? '' : ' vide'); d.style.setProperty('--c', COLORS[i]);
    d.textContent = p ? p.name + (i === mySlot ? ' (toi)' : '') : 'libre'; el.appendChild(d);
  }
  $('start').disabled = isHost && lobbyList.length < 2 && !$('bots').checked;
}
function esc(s) { return String(s).replace(/[<>&"]/g, ''); }

/* ---------- Simulation (hôte) ---------- */
function mk(slot, name, bot) {
  return { slot: slot, name: name, bot: bot, x: 0, y: 0, vx: 0, vy: 0, face: 1, dmg: 0, stocks: 3, atk: 0, stun: 0, inv: 0, jumps: 2, ground: false,
    in: { l: 0, r: 0, j: 0, a: 0 }, pj: 0, pa: 0, hit: {}, dead: false, rs: 0 };
}
function spawn(p) {
  var sx = [260, 540, 330, 470][p.slot];
  p.x = sx; p.y = 100; p.vx = p.vy = 0; p.dmg = 0; p.inv = 120; p.stun = 0; p.atk = 0; p.jumps = 2;
}
function hostStart() {
  players = [];
  var bots = $('bots').checked;
  for (var i = 0; i < 4; i++) {
    var l = lobbyList.filter(function (q) { return q.slot === i; })[0];
    if (l) players.push(mk(i, l.name, false));
    else if (bots) players.push(mk(i, 'Bot ' + (i + 1), true));
    else { var d = mk(i, '-', false); d.dead = true; d.stocks = 0; players.push(d); }
    if (!players[i].dead) spawn(players[i]);
  }
  bcast({ t: 'start' }); winner = -1; startGame();
}
function botThink(p) {
  var best = null, bd = 1e9;
  players.forEach(function (q) { if (q !== p && !q.dead) { var d = Math.abs(q.x - p.x) + Math.abs(q.y - p.y); if (d < bd) { bd = d; best = q; } } });
  var i = { l: 0, r: 0, j: 0, a: 0 };
  var offStage = p.x < 180 || p.x > 620 || p.y > 360;
  var tx = offStage ? 400 : (best ? best.x : 400);
  if (tx < p.x - 20) i.l = 1; else if (tx > p.x + 20) i.r = 1;
  if (offStage && p.vy > 0 && (p.jumps > 0) && (p.rs++ % 20 === 0)) i.j = 1;
  else if (best && best.y < p.y - 40 && Math.random() < 0.04) i.j = 1;
  if (best && Math.abs(best.x - p.x) < 55 && Math.abs(best.y - p.y) < 40 && Math.random() < 0.15) { i.a = 1; p.face = best.x >= p.x ? 1 : -1; }
  p.in = i;
}
function step() {
  players.forEach(function (p) {
    if (p.dead) return;
    if (p.bot) botThink(p);
    var i = p.in;
    if (p.stun > 0) p.stun--;
    else {
      var acc = p.ground ? 0.8 : 0.45;
      if (i.l) { p.vx -= acc; p.face = -1; } if (i.r) { p.vx += acc; p.face = 1; }
      if (!i.l && !i.r) p.vx *= p.ground ? 0.75 : 0.97;
      var m = 4.2; if (p.vx > m && p.stun <= 0) p.vx = Math.max(m, p.vx - 0.3); if (p.vx < -m) p.vx = Math.min(-m, p.vx + 0.3);
      if (i.j && !p.pj && p.jumps > 0) { p.vy = p.jumps === 2 ? -11 : -9.5; p.jumps--; p.ground = false; }
      if (i.a && !p.pa && p.atk <= 0) { p.atk = 22; p.hit = {}; }
    }
    p.pj = i.j; p.pa = i.a;
    p.vy = Math.min(p.vy + 0.55, 13);
    var oy = p.y; p.x += p.vx; p.y += p.vy; p.ground = false;
    if (p.vy >= 0) PF.forEach(function (f) {
      if (p.x > f.x - 8 && p.x < f.x + f.w + 8 && oy <= f.y + 1 && p.y >= f.y) { p.y = f.y; p.vy = 0; p.ground = true; p.jumps = 2; }
    });
    if (p.atk > 0) {
      p.atk--;
      if (p.atk <= 16 && p.atk >= 8) players.forEach(function (q) {
        if (q === p || q.dead || q.inv > 0 || p.hit[q.slot]) return;
        var dx = (q.x - p.x) * p.face, dy = (q.y - 20) - (p.y - 24);
        if (dx > -4 && dx < 46 && Math.abs(dy) < 30) {
          p.hit[q.slot] = 1; q.dmg += 8;
          var k = 5 + q.dmg * 0.09;
          q.vx = p.face * k; q.vy = -4 - q.dmg * 0.03; q.stun = 14; q.ground = false; q.atk = 0;
        }
      });
    }
    if (p.inv > 0) p.inv--;
    if (p.x < -120 || p.x > W + 120 || p.y > H + 120 || p.y < -260) {
      p.stocks--;
      if (p.stocks <= 0) { p.dead = true; p.x = -999; } else spawn(p);
    }
  });
  var alive = players.filter(function (p) { return !p.dead; });
  if (winner < 0 && alive.length <= 1 && players.length) { winner = alive.length ? alive[0].slot : 9; bcast({ t: 'end', w: winner }); }
}
function snapshot() {
  return { t: 's', w: winner, p: players.map(function (p) { return [Math.round(p.x), Math.round(p.y), p.face, p.dmg, p.stocks, p.atk, p.inv, p.stun, p.name, p.vx > 0.5 ? 1 : p.vx < -0.5 ? -1 : 0, p.ground ? 1 : 0]; }) };
}
function applySnap(m) {
  winner = m.w;
  m.p.forEach(function (a, i) {
    var p = players[i];
    if (p.x == null || Math.abs(p.x - a[0]) > 120 || Math.abs(p.y - a[1]) > 120) { p.x = a[0]; p.y = a[1]; }
    p.tx = a[0]; p.ty = a[1]; p.face = a[2]; p.dmg = a[3]; p.stocks = a[4]; p.atk = a[5]; p.inv = a[6]; p.stun = a[7]; p.name = String(a[8]).slice(0, 10); p.mv = a[9]; p.ground = a[10]; p.slot = i; p.dead = a[4] <= 0;
  });
}

/* ---------- Rendu ---------- */
var cv = $('c'), cx = cv.getContext('2d'), t0 = 0, fr = 0;
function line(x1, y1, x2, y2) { cx.beginPath(); cx.moveTo(x1, y1); cx.lineTo(x2, y2); cx.stroke(); }
function drawFighter(p, f) {
  if (p.dead) return;
  if (p.inv > 0 && (f >> 2) % 2) return;
  var c = COLORS[p.slot], x = p.x, y = p.y, d = p.face, moving = p.ground && (p.mv || Math.abs(p.vx || 0) > 0.8);
  var sw = moving ? Math.sin(f * 0.5) * 8 : 0, air = !p.ground;
  cx.strokeStyle = c; cx.fillStyle = c; cx.lineWidth = 5; cx.lineCap = 'round';
  line(x, y - 20, x, y - 38);                                 // tronc
  cx.beginPath(); cx.arc(x, y - 46, 8, 0, 7); cx.stroke();   // tête
  line(x, y - 20, x - 8 - sw, y - (air ? 8 : 0)); line(x, y - 20, x + 8 + sw, y - (air ? 12 : 0)); // jambes
  if (p.atk > 0) { var e = p.atk > 12 ? (22 - p.atk) / 10 : p.atk / 12; line(x, y - 34, x + d * (12 + 26 * Math.min(1, e)), y - 34); cx.fillRect(x + d * (12 + 26 * Math.min(1, e)) - 3, y - 37, 7, 7); }
  else line(x, y - 34, x + d * 10, y - 26 + sw / 3);
  line(x, y - 34, x - d * 10, y - 26 - sw / 3);
  cx.fillStyle = '#fff'; cx.fillRect(x + d * 3 - 1, y - 48, 3, 3);   // œil
}
function draw() {
  fr++;
  cx.setTransform(0.5, 0, 0, 0.5, 0, 0);
  cx.fillStyle = '#101a30'; cx.fillRect(0, 0, W, H);
  cx.fillStyle = '#1b2a4d'; for (var i = 0; i < 6; i++) cx.fillRect(i * 150 + 20, 120 + (i % 3) * 40, 60, 200);   // décor
  PF.forEach(function (f, i) { cx.fillStyle = i ? '#7a5c3a' : '#5b8c3a'; cx.fillRect(f.x, f.y, f.w, i ? 12 : 26); cx.fillStyle = '#00000044'; cx.fillRect(f.x, f.y + (i ? 8 : 20), f.w, 6); });
  players.forEach(function (p) {
    if (!isHost && p.tx != null) { p.x += (p.tx - p.x) * 0.5; p.y += (p.ty - p.y) * 0.5; }
    drawFighter(p, fr);
    if (!p.dead && p.name && p.x != null) { cx.fillStyle = COLORS[p.slot]; cx.font = 'bold 16px system-ui'; cx.textAlign = 'center'; cx.fillText(p.name + (p.slot === mySlot ? ' ▼' : ''), Math.max(30, Math.min(W - 30, p.x)), Math.max(14, p.y - 66)); }
  });
  players.forEach(function (p, i) {
    var x = 100 + i * 200; cx.textAlign = 'center';
    cx.fillStyle = '#00000066'; cx.fillRect(x - 70, H - 64, 140, 58);
    cx.fillStyle = COLORS[i]; cx.font = 'bold 26px system-ui'; cx.fillText(p.dead && !p.name ? '' : Math.round(p.dmg || 0) + '%', x, H - 14);
    cx.font = '14px system-ui'; cx.fillText('♥'.repeat(Math.max(0, p.stocks || 0)), x, H - 46);
  });
  if (winner >= 0) {
    cx.fillStyle = '#000a'; cx.fillRect(0, 150, W, 150); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.font = 'bold 40px system-ui';
    var w = players[winner]; cx.fillText(w ? w.name + ' gagne !' : 'Égalité', W / 2, 220);
    cx.font = '20px system-ui'; cx.fillText(isHost ? 'Touche l\'écran pour rejouer' : 'En attente de l\'hôte…', W / 2, 262);
  }
}
var acc = 0, last = 0, sn = 0;
function loop(t) {
  if (!running) return; requestAnimationFrame(loop);
  var dt = Math.min(100, t - (last || t)); last = t;
  if (isHost) {
    var n = 0; acc += dt; while (acc >= 16.67) { acc -= 16.67; if (winner < 0) step(); n++; }
    if (n) { sn++; if (sn % 2 === 0 || winner >= 0) bcast(snapshot()); }
  }
  draw();
}
function startGame() {
  var was = running; running = true; winner = -1; last = 0; acc = 0;
  if (!isHost) players = [];
  $('lobby').style.display = 'none'; $('game').style.display = 'block';
  $('pad').style.display = matchMedia('(pointer:coarse),(hover:none)').matches ? 'block' : 'none';
  try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () { }); } catch (e) { }
  if (!was) requestAnimationFrame(loop);
}
function stopGame() { running = false; players = []; keys = { l: 0, r: 0, j: 0, a: 0 }; conns = {}; try { peer && peer.destroy(); } catch (e) { } peer = null; $('lobby').style.display = ''; $('game').style.display = 'none'; }

/* ---------- Commandes ---------- */
var KM = { ArrowLeft: 'l', a: 'l', q: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'j', w: 'j', z: 'j', ' ': 'j', j: 'a', f: 'a', x: 'a', Enter: 'a' };
addEventListener('keydown', function (e) { var k = KM[e.key]; if (k) { keys[k] = 1; sendInput(); e.preventDefault(); } });
addEventListener('keyup', function (e) { var k = KM[e.key]; if (k) { keys[k] = 0; sendInput(); } });
[['bL', 'l'], ['bR', 'r'], ['bJ', 'j'], ['bA', 'a']].forEach(function (b) {
  var el = $(b[0]);
  el.addEventListener('pointerdown', function (e) { e.preventDefault(); el.setPointerCapture(e.pointerId); keys[b[1]] = 1; sendInput(); });
  ['pointerup', 'pointercancel'].forEach(function (n) { el.addEventListener(n, function () { keys[b[1]] = 0; sendInput(); }); });
});
$('game').addEventListener('pointerdown', function (e) { if (e.target.closest('#pad')) return; if (winner >= 0 && isHost) hostStart(); });
$('create').onclick = createRoom;
$('start').onclick = hostStart;
$('bots').onchange = renderLobby;
$('share').onclick = function () {
  var t = 'Viens te bagarrer avec moi !';
  if (navigator.share) navigator.share({ title: 'Bagarre xlndr', text: t, url: link() }).catch(function () { });
  else if (navigator.clipboard) navigator.clipboard.writeText(link()).then(function () { setMsg('Lien copié'); });
};
addEventListener('blur', function () { keys = { l: 0, r: 0, j: 0, a: 0 }; sendInput(); });
document.addEventListener('visibilitychange', function () { if (document.hidden) { keys = { l: 0, r: 0, j: 0, a: 0 }; sendInput(); } });
setInterval(function () { if (running && !isHost && lastSnap && Date.now() - lastSnap > 6000) { setMsg('Connexion perdue.'); stopGame(); showHome(); } }, 2000);
setInterval(function () { if (running) { lastSent = ''; sendInput(); } }, 500);   // renvoi régulier des touches

var q = /[?&]r=([a-z0-9]+)/.exec(location.search);
if (q) { $('create').textContent = 'Rejoindre la partie'; $('create').onclick = function () { joinRoom(q[1]); }; $('home').querySelector('p').textContent = 'Tu es invité·e à une partie. Choisis ton pseudo.'; }
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () { });
window.__bag = { get players() { return players; }, get winner() { return winner; } };
})();
