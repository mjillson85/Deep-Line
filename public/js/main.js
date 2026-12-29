// Screens, cards and turn flow. The board draws the sea; the session decides what is true.
import { Board } from './board.js';
import { LocalSession, OnlineSession, store, PACE, SERVER } from './session.js';
import { PLAYER, CARD, TROUBLE } from './look.js';
import { sound } from './sound.js';
import { art } from './art.js';
import { captain, CAPTAINS } from './captains.js';
import { mapOf } from '../../shared/maps.js';
import { Game, guardCost, MEND, LEASES, LEASE, penalty, FLUSH, TRADE, QUIET_ROUNDS, gapFor, cableFor, DRAW, COLORS, SHIP, ROUTE_POINTS, LONGEST_BONUS, linePath, longestPath } from '../../shared/engine.js';
import { RACE, RACE_POINTS, CONTINENT } from '../../shared/continents.js';
import { QUICK } from '../../shared/quick.js';

let M, ROUTES, CONTRACTS, CITY; // the map in play
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const name = (id) => CITY[id].name, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const sym = (c) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${CARD[c].path}"/></svg>`;
const tint = (c) => `--b:${CARD[c].hex};--i:${CARD[c].ink}`;
const X = '<button class="x" data-do="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
const face = (c) => `${art(c)}<i class="suit">${sym(c)}</i>`; // a card: its picture, and its symbol in the corner
document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs id="mini"></defs></svg>');
// a contract's two ports on a thumbnail of the map
const mini = (id) => { const k = CONTRACTS[id], a = CITY[k.a], b = CITY[k.b], B = M.BOUNDS, w = B.x1 - B.x0, h = B.z1 - B.z0, u = w / 46, far = M.wrap && Math.abs(a.x - b.x) > w * .62; return `<svg class="mini${M.wrap ? '' : ' sq'}" viewBox="${B.x0} ${B.z0} ${w} ${h}" aria-hidden="true"><use href="#mini-${M.id}"/>${far ? '' : `<path d="M${a.x} ${a.z}Q${(a.x + b.x) / 2} ${Math.min(a.z, b.z) - Math.abs(a.x - b.x) * .16} ${b.x} ${b.z}" fill="none" stroke="#ff5a3c" stroke-width="${u * .7}" stroke-dasharray="${u * 1.3} ${u * .9}" stroke-linecap="round"/>`}${[a, b].map((c) => `<circle cx="${c.x}" cy="${c.z}" r="${u * 1.35}" fill="#ff5a3c" stroke="#fff" stroke-width="${u * .55}"/>`).join('')}</svg>`; };

const MOUSE = matchMedia('(pointer:fine)').matches, TAP = MOUSE ? 'Click' : 'Tap', tap = TAP.toLowerCase(), DESKTOP = window.deeplineApp || null; // the Windows app adds its own full screen and quit
let ses = null, v = null, seen = 0, arc = null, sheetKind = null, picks = new Set(), chat = [], unread = 0, sayTimer = 0, busySend = false, lastDraw = 0;
let board; try { board = new Board($('sea')); } catch (e) { $('start').innerHTML = '<p>This browser can\'t draw 3D, so the game can\'t start. Try Chrome, Edge or Safari, and check that hardware acceleration is turned on.</p>'; throw e; }
const cine = () => { board.cine = store.get('deepline.camera') !== 'off' && !matchMedia('(prefers-reduced-motion:reduce)').matches; }; cine();
function useMap(id) { if (M?.id === id) return; M = mapOf(id); ({ ROUTES, CONTRACTS, CITY } = M); if (!$(`mini-${id}`)) { const B = M.BOUNDS; $('mini').insertAdjacentHTML('beforeend', `<g id="mini-${id}"><rect x="${B.x0}" y="${B.z0}" width="${B.x1 - B.x0}" height="${B.z1 - B.z0}" fill="#1a5fae"/><path fill="#8dbb62" d="${M.LAND.map((p) => 'M' + p.join(' ') + 'z').join('')}"/></g>`); } board.load(id); fit(); }
window.deepline = { board, get view() { return v; }, get session() { return ses; } }; // handy in the console

/* ---------- small helpers ---------- */
function say(text, kind = '', ms = 3600) { const s = $('say'); s.textContent = text; s.className = 'show ' + kind; clearTimeout(sayTimer); sayTimer = setTimeout(() => { s.className = ''; }, ms); }
function sheet(kind, html, tall = false) { const s = $('sheet'), fresh = sheetKind !== kind; sheetKind = kind; s.className = tall ? 'tall' : ''; const y = s.scrollTop; s.innerHTML = html; s.hidden = false; s.scrollTop = fresh ? 0 : y; if (fresh) { s.focus({ preventScroll: true }); fit(); } }
function closeSheet() { board.spotlight(null); $('sheet').hidden = true; sheetKind = null; fit(); if (arc) { arc = null; marks(); } }
const wide = matchMedia('(min-width:820px) and (min-aspect-ratio:23/20)');
// Three layouts: stacked (phones), side (Atlantic on a PC) and pano (the world on a PC).
const short = matchMedia('(max-height:500px)'); // a phone on its side
const mode = () => (document.body.classList.contains('home') || !wide.matches ? '' : short.matches ? 'side' : M?.wrap ? 'pano' : 'side');
function fit() {
  const m = mode(), cl = document.body.classList, open = !$('sheet').hidden, css = $('sea').style; cl.toggle('side', m === 'side'); cl.toggle('pano', m === 'pano'); cl.toggle('open', !!m && open); // classes first: they change how big the panels are
  const below = m === 'pano' && !$('dock').hidden ? `${$('dock').offsetHeight + 28}px` : '14px'; css.setProperty('--below', below); $('sheet').style.setProperty('--below', below); css.setProperty('--right', m && open ? `${$('sheet').offsetWidth + 30}px` : m === 'side' ? `${($('dock').offsetWidth || 320) + 30}px` : '12px'); if (!m) { board.setInset(0, 0); return; }
  const left = $('top').offsetWidth + (m === 'pano' ? 18 : 24), sheetW = m === 'pano' && open ? $('sheet').offsetWidth + 20 : 0;
  if (m === 'pano') board.setInset(left, sheetW, 2, $('dock').hidden ? 0 : $('dock').offsetHeight + 12); else board.setInset(left, $('dock').offsetWidth + 24 || 344);
}
addEventListener('resize', () => requestAnimationFrame(fit)); wide.addEventListener('change', fit);
const covered = () => wide.matches ? 0 : Math.max(0, $('sea').getBoundingClientRect().bottom - $('sheet').getBoundingClientRect().top); // map hidden by the open sheet
const myTurn = () => v?.you && v.phase === 'play' && v.turn === v.you.seat && !v.you.offer;
const owned = () => new Set(v.you.contracts.map((c) => c.id));
// Closing a panel in the lobby always lands back on the room, never on a bare map.
function shut() { closeSheet(); if (ses?.online && ses.room && !ses.room.playing && !v) lobby(ses.room); }
async function send(a) { if (busySend) return; busySend = true; const err = await ses.send(a).finally(() => { busySend = false; }); if (err) say(err, 'bad'); return err; }

/* ---------- what everyone did ---------- */
const take = () => v?.draw || ses?.room?.settings.draw || DRAW; // cards on a drawing turn
let deeds = []; // one entry per turn: { p, turn, text, route }
function note1(e) {
  const p = e.p, last = deeds.at(-1), c = e.color ? `${/^[aeiou]/.test(CARD[e.color].name) ? 'an' : 'a'} ${CARD[e.color].name} card` : 'a mystery card';
  if (e.type === 'draw') { if (last?.draws < take() && last.p === p) { last.draws++; last.text = /^Took (a|two) mystery cards?$/.test(last.text) && !e.color ? `Took ${last.draws === 2 ? 'two' : 'three'} mystery cards` : `${last.text} and ${c}`; } else deeds.push({ p, draws: 1, text: `Took ${c}` }); }
  if (e.type === 'claim') { const r = ROUTES[e.route]; deeds.push({ p, route: r.id, text: `Laid ${name(r.a)} to ${name(r.b)}, +${ROUTE_POINTS[r.len]}` }); }
  if (e.type === 'keep' && v.phase !== 'setup' && last?.offer) { last.offer = false; last.text = `Kept ${plural(e.n, 'new contract')}`; }
  if (e.type === 'offer') deeds.push({ p, offer: true, text: 'Is choosing new contracts' });
  if (TELL[e.type]) deeds.push({ p: e.type === 'trouble' ? e.by : p, route: e.route, text: { trouble: `Sent ${TROUBLE[e.kind]?.a.toLowerCase()} after ${v.players[e.p].seat === v.you?.seat ? 'your' : v.players[e.p].name + "'s"} ${leg(e.route)}`, strike: `${TROUBLE[e.kind]?.a} ${TROUBLE[e.kind]?.hit} ${leg(e.route)}`, defend: `Protected ${leg(e.route)}`, repair: `Repaired ${leg(e.route)}` }[e.type], own: e.type === 'trouble' || e.type === 'strike' });
  if (e.type === 'pass') deeds.push({ p, text: 'Passed' });
  if (deeds.length > 60) deeds.shift();
}
const TELL = { trouble: 1, strike: 1, defend: 1, repair: 1 }, leg = (id) => `${name(ROUTES[id].a)} to ${name(ROUTES[id].b)}`;
const who = (seat) => (seat === v.you?.seat ? 'You' : esc(v.players[seat].name));
const entry = (h) => `<${h.route === undefined ? 'div' : `button data-goto="${h.route}"`} class="did" style="--c:${PLAYER[h.p]}"><b>${h.own ? `${h.p === v.you?.seat ? 'Your' : `${who(h.p)}'s`} cable` : who(h.p)}</b> ${h.text}</${h.route === undefined ? 'div' : 'button'}>`;
// everything since your own last turn
function sinceMine() { let i = deeds.length; const me = v.you?.seat; while (i > 0 && deeds[i - 1].p === me) i--; const end = i; while (i > 0 && deeds[i - 1].p !== me) i--; return deeds.slice(i, end); }
function historySheet() { sheet('history', `${X}<h2>What happened</h2><p>Newest first. ${TAP} a cable to see it.</p>${deeds.length ? deeds.slice().reverse().map(entry).join('') : '<p>Nobody has moved yet.</p>'}`); }
// a card slides from the table to whoever took it
function fly(from, e) {
  const to = e.p === v.you?.seat ? $('hand') : document.querySelectorAll('.plate')[e.p]; if (!from || !to || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const b = to.getBoundingClientRect(), d = document.createElement('div'); d.className = 'card flying' + (e.color ? '' : ' pile'); if (e.color) { d.style.cssText = tint(e.color); d.innerHTML = face(e.color); } else d.innerHTML = art('back');
  Object.assign(d.style, { left: from.left + 'px', top: from.top + 'px', width: Math.min(from.width, 130) + 'px', height: from.height + 'px' }); document.body.append(d);
  const ms = (PACE[store.get('deepline.pace')] || PACE.normal)[1] * .75;
  d.animate([{ transform: 'none' }, { transform: 'translateY(-14px) scale(1.12)', offset: .25 }, { transform: `translate(${b.left + b.width / 2 - from.left - from.width / 2}px,${b.top + b.height / 2 - from.top - from.height / 2}px) scale(.45)`, opacity: .5 }], { duration: Math.max(300, ms), easing: 'ease-in-out' }).onfinish = () => d.remove();
}

/* ---------- state in ---------- */
const noVid = new Set();
const hooks = {
  busy: () => board.busy,
  view(next) {
    const first = !v || next.events.length === 0 || (v.events.at(-1)?.seq || 0) > (next.events.at(-1)?.seq || 0), prev = v; useMap(next.map); v = next;
    const news = first && prev === null ? [] : v.events.filter((e) => e.seq > seen); seen = v.events.at(-1)?.seq || 0;
    board.sync(v.owner, news.filter((e) => e.type === 'claim').map((e) => e.route), v.players.map((p) => p.face ?? p.seat), v.you?.seat);
    { const hit = news.find((e) => e.type === 'strike'); board.setTrouble(v.trouble, v.cut, hit, !!hit && !!v.you && [hit.p, hit.by].includes(v.you.seat)); } board.setLeases(v.players.flatMap((p) => (p.leases || []).map((id) => [id, p.seat])));
    if (ses?.demo) return;
    if (first) deeds = []; (first ? v.events : news).forEach(note1);
    const takes = news.filter((e) => e.type === 'draw').map((e) => [document.querySelector(`[data-draw="${e.slot}"]`)?.getBoundingClientRect(), e]);
    const mineNow = v.phase === 'play' && v.you && v.turn === v.you.seat; if (mineNow && !first && !(prev.phase === 'play' && prev.turn === v.you.seat)) setTimeout(() => sound('turn'), 500);
    if (prev && !first && v.phase === 'play' && v.turnsLeft === null) for (const q of v.players) if (q.cables <= 7 && q.cables > 2 && prev.players[q.seat].cables > 7) setTimeout(() => say(`${q.seat === v.you?.seat ? 'You are' : q.name + ' is'} down to ${q.cables} cable. The end is close.`, 'bad', 5500), 2600);
    if (prev && prev.phase !== 'over' && v.phase !== 'over') endShow(); if (v.phase === 'over' && prev?.phase !== 'over' && !first) tally = v.players.map((p) => { const x = v.results.find((q) => q.seat === p.seat); return x.routes + (x.race || 0); });
    board.setScores(scores(), first); render(); news.forEach(tell); takes.forEach(([from, e]) => fly(from, e));
    if (prev?.you && v.you && v.phase !== 'over') for (const c of v.you.contracts) if (c.done && prev.you.contracts.some((o) => o.id === c.id && !o.done)) {
      const k = CONTRACTS[c.id]; say(`${name(k.a)} to ${name(k.b)} is live. Somebody over there just said hello.`, 'good', 5000); setTimeout(() => sound('live'), 1300);
      setTimeout(() => board.burst(linePath(v.you.linked, v.you.seat, k.a, k.b, ROUTES), PLAYER[v.you.seat]), 1700);
    }
    if (v.you?.offer) { if (sheetKind !== 'offer') { picks = new Set(); offerSheet(); } } else if (sheetKind === 'offer') closeSheet();
    if (['route', 'routes', 'aim'].includes(sheetKind)) closeSheet();
    if (v.you?.held && !prev?.you?.held) { closeSheet(); sound('shark'); routeSheet(v.trouble.route); }
    if (aiming() && !v.you?.held && !v.drawn && !(prev?.turn === v.turn && prev?.aim) && !sheetKind) { sound('shark'); aimSheet(); }
    coach();
    if (v.phase === 'over' && prev?.phase !== 'over') { const over = v; if (first) { board.home(); results(); } else setTimeout(() => { if (v === over) showdown(); }, 2200); }
  },
  room(r) {
    if (['chat', 'devices', 'settings', 'credits', 'menu', 'rules', 'player', 'history', 'leave'].includes(sheetKind)) { plates(); return; } // don't pull a panel out from under someone
    if (!r.playing && v?.phase !== 'over') lobby(r); else if (sheetKind === 'lobby') { if (r.playing) closeSheet(); else lobby(r); } plates(); },
  chat(l, reset) { if (reset) { chat = []; unread = 0; } chat.push(...l); if (chat.length > 100) chat = chat.slice(-100); const m = l.at(-1); if (!reset && m && sheetKind !== 'chat') say(m.system ? m.text : `${m.name}: ${m.text}`); if (!reset && m && !m.system && m.pid !== ses?.pid) { if (sheetKind !== 'chat') unread++; sound('tap'); } if (sheetKind === 'chat') chatSheet(); else chatBadge(); },
  faces, noVideo(pid) { const m = ses?.room?.members.find((k) => k.pid === pid); if (m && (m.media?.cam || ses.media.camOn) && !noVid.has(pid)) { noVid.add(pid); say(`Can't get video through to ${m.name}. The game still works. If one of you switches network, like a phone hotspot, it may connect.`, 'bad', 9000); } }, level(pid, l) { if (sheetKind === 'devices' && pid === ses?.pid) $('meter')?.firstElementChild.style.setProperty('width', `${Math.min(100, l * 130)}%`); document.querySelector(`.plate[data-pid="${CSS.escape(pid || '')}"]`)?.classList.toggle('talk', l > .15); },
  gone(t, keep) { ses?.close(); if (!keep && location.search) window.history.replaceState(null, '', location.pathname); toTitle(); say(t); $('start').insertAdjacentHTML('afterbegin', `<p role="alert">${esc(t)}</p>`); },
  lost() { say('Connection lost. Trying to get back in.', 'bad', 60000); }, back() { say('Back online.', 'good'); },
};
function tell(e) {
  const p = v.players[e.p], me = e.p === v.you?.seat;
  if (e.type === 'claim') { const r = ROUTES[e.route], ab = `${name(r.a)} to ${name(r.b)}`; sound('lay', { far: !me }); say(me ? `${ab}: +${ROUTE_POINTS[r.len]}. Cable's down, try not to trip over it.` : `${p.name} took ${ab}.`); }
  if (e.type === 'draw') sound('card', { far: !me }); if (e.type === 'offer') sound('paper', { far: !me });
  if (e.type === 'aiming' && !me) say(`${p.name} is in last place and gets to send trouble after somebody.`, '', 4500);
  if (e.type === 'trouble') { const t = TROUBLE[e.kind], from = e.by === v.you?.seat ? 'You' : v.players[e.by]?.name, it = t.a.toLowerCase(); sound(e.kind, { far: !me }); say(me ? `${from} sent ${it} after your ${leg(e.route)} cable. Protect it on your next turn, or mend it later.` : `${from} sent ${it} after ${p.name}'s ${leg(e.route)} cable.`, me ? 'bad' : e.by === v.you?.seat ? 'good' : '', 5500); }
  if (e.type === 'strike' && board.show) sound(e.kind, { far: !me });
  if (e.type === 'strike') setTimeout(() => { sound('cut', { far: !me }); say(`${TROUBLE[e.kind].a} ${TROUBLE[e.kind].hit} ${me ? 'your' : p.name + (p.name.endsWith('s') ? "'" : "'s")} ${leg(e.route)} cable.${me ? ' It carries nothing until you mend it.' : ''}`, me ? 'bad' : '', 5500); }, board.show ? board.show.hit * 1000 : 0);
  if (e.type === 'defend' || e.type === 'repair') sound(e.type === 'defend' ? 'guard' : 'mend', { far: !me });
  if (e.type === 'defend') say(`${me ? 'You' : p.name} drove off the ${TROUBLE[e.kind]?.name || 'trouble'}.`, me ? 'good' : ''); if (e.type === 'repair') say(`${me ? 'You' : p.name} mended ${leg(e.route)}.`, me ? 'good' : '');
  if (e.type === 'offer' && !me) say(`${p.name} is reading new contracts.`);
  if (e.type === 'flush') { sound('shuffle', { far: !me }); say(`${FLUSH === 3 ? 'Three' : FLUSH} of a color on the table, so all five cards were swapped.`); }
  if (e.type === 'trade') { sound('card', { far: !me }); if (!me) say(`${p.name} traded ${TRADE} ${CARD[e.color].name} for 1 ${CARD[e.want].name}.`); }
  if (e.type === 'lease') { sound('paper', { far: !me }); say(me ? `Leased: ${leg(e.route)} now counts for your contracts.` : `${p.name} leased ${e.from === v.you?.seat ? 'your' : `${v.players[e.from].name}'s`} ${leg(e.route)} cable.`, me ? 'good' : '', 4500); }
  if (e.type === 'race') { sound('guard', { far: !me }); say(`${me ? 'You' : p.name} linked ${RACE[v.map]} continents: +${e.pts}!`, me ? 'good' : 'bad', 5500); }
  if (e.type === 'final') say(`${me ? 'You are' : p.name + ' is'} nearly out of cable. One more turn each, then I'm going to bed.`, 'bad', 6000);
  if (e.type === 'start') sound('shuffle');
  if (e.type === 'start') say(me ? 'You go first.' : `${p.name} goes first.`);
}

/* ---------- the ending: contracts opened one at a time, last place first ---------- */
let tally = null, showTimer = 0, showOn = false;
const scores = () => tally || v.players.map((p) => p.score);
function showdown() {
  const R = v.results, steps = [], own = (seat) => (seat === v.you?.seat ? 'Your' : `${v.players[seat].name}${v.players[seat].name.endsWith('s') ? "'" : "'s"}`); closeSheet(); board.home(); showOn = true;
  for (const x of [...R].sort((a, b) => tally[a.seat] - tally[b.seat])) for (const c of [...x.contracts].sort((a, b) => CONTRACTS[a.id].pts - CONTRACTS[b.id].pts)) steps.push({ seat: x.seat, c });
  let crowned = false; const tour = (seat, sec) => board.sweep(longestPath(v.owner.map((o, i) => (v.cut?.[i] ? -1 : o)), seat, ROUTES), sec);
  const best = R.filter((x) => x.bonus), quick = steps.length > 14 ? 1250 : 1600;
  const card = (seat, title, line, pts) => { $('reveal').hidden = false; $('reveal').style.setProperty('--c', PLAYER[seat]); $('reveal').className = pts > 0 ? 'up' : pts < 0 ? 'down' : ''; $('reveal').innerHTML = `<i>${captain(v.players[seat].face ?? seat)}</i><p><small>${esc(title)}</small><b>${esc(line)}</b></p><strong>${pts > 0 ? '+' : pts < 0 ? '−' : ''}${Math.abs(pts)}</strong><button data-do="skip">Skip</button>`; };
  const add = (seat, n) => { tally = tally.map((t, i) => (i === seat ? t + n : t)); board.setScores(tally); plates(); };
  const next = () => {
    if (!showOn || v?.phase !== 'over') return;
    const s = steps.shift();
    if (s) { const k = CONTRACTS[s.c.id], pts = s.c.done ? k.pts : -penalty(k.pts); board.spotlight(s.seat); board.mark(new Set(), new Set(), [[k.a, k.b, s.c.done ? '#3fe0a6' : '#ff4d3d']]); card(s.seat, `${own(s.seat)} contract${s.c.done ? '' : ' was never connected'}`, `${name(k.a)} to ${name(k.b)}`, pts); add(s.seat, pts); sound(s.c.done ? 'live' : 'cut'); showTimer = setTimeout(next, quick); return; }
    const b = best.shift(); if (b) { board.mark(new Set(), new Set()); board.spotlight(b.seat); card(b.seat, `${own(b.seat)} longest line`, `${b.longest} sections without a break`, b.bonus); add(b.seat, b.bonus); sound('guard'); showTimer = setTimeout(next, tour(b.seat, 4.4) ? 4600 : 2400); return; }
    if (!crowned) { crowned = true; const w = R[0], tied = R.filter((x) => x.win).length > 1; if (!best.length && !R[0].bonus && !tied && tour(w.seat, 5)) { board.spotlight(w.seat); card(w.seat, 'The winner', w.seat === v.you?.seat ? 'You, with this network' : `${v.players[w.seat].name}, with this network`, 0); $('reveal').querySelector('strong').textContent = w.total; showTimer = setTimeout(next, 5200); return; } }
    endShow(); board.home(); results(); sound('win');
  };
  next();
}
function endShow() { clearTimeout(showTimer); if (!showOn && !tally) return; showOn = false; tally = null; $('reveal').hidden = true; board.spotlight(null); if (v) { board.setScores(scores()); marks(); plates(); } }
// Always in sight: when trouble comes next, and how far you are in the race to link continents.
function omen() {
  const el = $('omen'), live = v?.phase === 'play' && !ses?.demo; el.hidden = !live; if (!live) return; const goal = RACE[v.map], me = v.players[v.you?.seat], left = RACE_POINTS.length - (v.race || []).length, mine = (v.race || []).indexOf(v.you?.seat);
  const sea = !v.troubleOn ? '' : v.turnsLeft !== null ? 'Final round' : v.trouble ? `<em>${TROUBLE[v.trouble.kind].a} is coming</em>` : v.aim ? '<em>Trouble being sent</em>' : v.storm > 1 ? `Trouble in <b>${v.storm}</b> rounds` : '<em>Trouble next round</em>';
  el.innerHTML = `${sea ? `<span>${sea}</span>` : ''}${me ? `<span>${mine >= 0 ? `Continents <b>+${RACE_POINTS[mine]}</b>` : left ? `Continents <b>${Math.min(goal, me.lands?.length || 0)}/${goal}</b>` : 'Continents taken'}</span>` : ''}`;
}
function raceSheet() {
  const goal = RACE[v.map], all = [...new Set(Object.values(CONTINENT[v.map]))], race = v.race || [];
  sheet('race', `${X}<h2 style="padding-right:48px">Link ${goal === all.length ? `all ${goal}` : `${goal} of ${all.length}`} continents</h2><p>Join ports on ${goal} continents with one unbroken network. The first company to do it gets ${RACE_POINTS[0]} points, the second gets ${RACE_POINTS[1]}, right away.</p>${v.players.slice().sort((a, b) => (b.lands?.length || 0) - (a.lands?.length || 0)).map((p) => `<div class="score" style="--c:${PLAYER[p.seat]}"><b>${p.seat === v.you?.seat ? 'You' : esc(p.name)}</b><small>${(p.lands || []).join(', ') || 'Nothing linked yet'}</small><strong>${race.includes(p.seat) ? `+${RACE_POINTS[race.indexOf(p.seat)]}` : `${p.lands?.length || 0}/${goal}`}</strong></div>`).join('')}${v.troubleOn ? `<h3>Trouble at sea</h3><p>From round ${QUIET_ROUNDS + 1}, whoever is in last place sends trouble after a rival's cable every ${gapFor(v.players.length)} rounds. None is sent once the final round starts.</p>` : ''}`);
}

/* ---------- drawing the table ---------- */
function render() {
  document.body.className = ses?.online ? 'online' : ''; $('dock').hidden = false; plates(); marks(); omen(); fit();
  const last = !!v.you?.held, on = myTurn() && !last, d = v.drawn, y = v.you, st = $('status');
  $('market').className = on ? '' : 'wait'; $('draw').className = on ? 'on' : '';
  $('market').innerHTML = [0, 1, 2, 3, 4].map((i) => { const c = v.market[i]; return c ? `<button class="card" data-draw="${i}" style="${tint(c)}" aria-label="Take ${CARD[c].name}" ${on ? '' : 'disabled'}>${face(c)}</button>` : '<span></span>'; }).join('')
    + `<button class="card pile" data-draw="deck" ${on && v.deck ? '' : 'disabled'}>${art('back')}<b>Mystery<small>${v.deck} left</small></b></button>`
    + `<button class="card pile" data-do="offer" ${on && !d && v.contractsLeft ? '' : 'disabled'}>${art('post')}<b>Contracts<small>${v.contractsLeft} left</small></b></button>`;
  if (!y) { $('alerts').innerHTML = ''; st.textContent = 'You are watching this game.'; $('hand').innerHTML = ''; $('ownT').textContent = ''; $('drawT').textContent = 'Cards on the table'; $('lay').hidden = $('mine').hidden = true; fit(); return; }
  const old = $('hand').dataset, now = [...COLORS, SHIP];
  const held = now.reduce((t, c) => t + (y.hand[c] || 0), 0);
  $('drawT').innerHTML = !on ? 'Cards on the table' : d ? `Take <b>${take() - d > 1 ? take() - d + ' more' : 'one more'}</b>` : `Take cards <small>pick ${take()}</small>`; $('ownT').innerHTML = `Your hand <small>${plural(held, 'card')}</small>`;
  // Only what you hold, as little stacks: three reds are one red card with a 3 on it.
  $('hand').innerHTML = now.filter((c) => y.hand[c]).map((c) => { const n = y.hand[c], swap = c !== SHIP && n >= TRADE && on && !y.traded, tag = swap ? 'button' : 'div'; return `<${tag} ${swap ? `data-trade="${c}"` : 'role="img"'} class="chip ${swap ? 'swap' : ''} ${n > (old['c' + now.indexOf(c)] ?? n) ? 'bump' : ''}" data-n="${Math.min(n, 3)}" style="${tint(c)}" aria-label="You have ${n} ${CARD[c].name}${swap ? '. Trade 3' : ''}">${face(c)}${wild(c)}<b>${n}</b></${tag}>`; }).join('') || '<p>No cards yet. Take some from the table.</p>';
  now.forEach((c, i) => { old['c' + i] = y.hand[c] || 0; });
  const can = on && !d ? ready() : []; board.setReady(can);
  // Trouble that needs you, always in sight.
  const care = [...(v.trouble && looksAfter(v.trouble.route) ? [[v.trouble.route, 'Protect', TROUBLE[v.trouble.kind].path]] : []), ...ROUTES.filter((r) => v.cut[r.id] && looksAfter(r.id)).map((r) => [r.id, 'Mend', 'M5 3l7 6 7-6 2 2-6 7 6 7-2 2-7-6-7 6-2-2 6-7-6-7z'])];
  const aim = aiming(); board.aimAt(aim ? y.targets : []);
  $('alerts').innerHTML = v.phase === 'play' ? (aim ? `<button class="aim" data-do="aim"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TROUBLE.shark.path}"/></svg><b>You're last: send trouble</b></button>` : '') + care.map(([id, what, path]) => `<button data-goto="${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><b>${what}</b> ${leg(id)}</button>`).join('') : '';
  $('mine').hidden = !y.contracts.length; $('mine').innerHTML = `Contracts<br>${y.contracts.filter((c) => c.done).length} of ${y.contracts.length} done`;
  $('lay').hidden = !can.length; $('lay').innerHTML = `${plural(can.length, 'route')}<br>you can lay`;
  $('recap').innerHTML = `<h3>${on ? 'Since your last turn' : 'What happened'}</h3>${(on ? sinceMine() : deeds.slice(-5)).slice().reverse().map(entry).join('') || '<p>Nobody has moved yet.</p>'}<button data-do="history">Show everything</button>`;
  st.innerHTML = v.phase === 'over' ? '<button class="go" data-do="results">Final scores</button>' : y.offer ? `<i>Pick the contracts you want to keep</i>` : v.phase === 'setup' ? 'Waiting for the others to choose contracts' : last ? `<b>Protect ${leg(v.trouble.route)}, or let it go?</b><button class="go" data-goto="${v.trouble.route}">Protect</button><button class="alt" data-do="letgo">Let it go</button>` : !on ? doing() : y.mustPass ? '<button class="go" data-do="pass">No moves left: pass</button>'
    : d ? `<i>Take ${take() - d > 1 ? take() - d + ' more cards' : 'one more card'}</i>` : `<i>${v.turnsLeft !== null ? 'Your last turn!' : 'Your turn.'}</i> ${can.length ? `${TAP} a route or take a card` : 'Take a card'}`;
}
// Say what a rival is doing right now, or what they just did.
function doing() { const p = v.players[v.turn], h = deeds.at(-1); return `<span class="now" style="--c:${PLAYER[p.seat]}">${esc(p.name)}</span> ${h && h.p === p.seat && (v.drawn || h.offer) ? h.text.toLowerCase().replace(/^is /, 'is ') : 'is up'}`; }
function ready() { const y = v.you, me = v.players[y.seat]; return ROUTES.filter((r) => !Game.closed(r, v.owner, y.seat, v.players.length) && r.len <= me.cables && Game.payments(r, y.hand).length).map((r) => r.id); }
// One framed portrait per company: their camera if it's on, otherwise their captain.
const icon = { cam: '<svg viewBox="0 0 24 24"><path d="M3 7h12v11H3zM15 11l6-4v11l-6-4"/></svg>', mic: '<svg viewBox="0 0 24 24"><path d="M9 4h6v9H9zM5 11a7 7 0 0 0 14 0M12 18v3"/></svg>' };
let plateKey = '';
function people() { // who gets a portrait: the players, or whoever is seated while the room fills up
  if (v) return v.players.map((p) => ({ pid: p.id, seat: p.seat, name: p.name, face: p.face, me: p.seat === v.you?.seat, p }));
  return (ses?.room?.members || []).filter((m) => m.seated).slice(0, 5).map((m, i) => ({ pid: m.pid, seat: i, name: m.name, face: m.face, me: m.pid === ses.pid }));
}
// small signs on the player cards: a drum of cable (how much is left) and joined ports (longest line)
const SPOOL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h3v18H4zM17 3h3v18h-3zM8 6h8v2.6H8zM8 10.7h8v2.6H8zM8 15.4h8V18H8z"/></svg>', LINE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15.5a3 3 0 1 0 2.4 1.2l3-4a3 3 0 0 0 3.2 0l1.1-.1 2-2.900a3 3 0 1 0-1.900-1.300l-1.700 2.500a3 3 0 0 0-4.300 2.600 3 3 0 0 0 .3 1.300l-2.800 3.700A3 3 0 0 0 5 15.500z"/></svg>';
function plates() {
  if (ses?.demo) return; const list = people(), box = $('plates'), key = JSON.stringify([!!ses?.online, cams(), list.map((x) => [x.pid, x.me, x.face])]);
  document.body.classList.toggle('online', !!ses?.online);
  if (key !== plateKey) {
    box.style.setProperty('--n', list.length); box.classList.toggle('many', list.length > 3);
    plateKey = key; for (const f of ses?.media?.peers.values() || []) if (f.video) ses.media.videoHost.append(f.video);
    box.innerHTML = list.map((x) => `<div class="plate" data-pid="${esc(x.pid)}" style="--c:${PLAYER[x.seat]}"><button class="face" data-plate="${x.seat}" aria-label="About ${esc(x.name)}">${captain(x.face ?? x.seat)}</button>${x.me && cams() ? `<div class="mine"><button data-do="cam" aria-label="Camera">${icon.cam}</button><button data-do="mic" aria-label="Microphone">${icon.mic}</button></div>` : ''}<button class="tag" data-plate="${x.seat}"><strong></strong><b></b><span></span></button></div>`).join('');
  }
  for (const x of list) {
    const el = box.querySelector(`[data-pid="${CSS.escape(x.pid)}"]`), m = ses?.room?.members.find((k) => k.pid === x.pid), off = ses?.online && m && !m.connected, on = v?.phase === 'play' && v.turn === x.seat;
    el.classList.toggle('on', on); el.classList.toggle('off', !!off);
    el.querySelector('strong').textContent = x.p ? scores()[x.seat] : ''; el.querySelector('b').textContent = x.me ? 'You' : x.name; el.querySelector('span').innerHTML = off ? 'reconnecting' : x.p ? `<i class="n" title="Cable left">${SPOOL}${x.p.cables}<u>cable</u></i><i class="n" title="Longest line">${LINE}${x.p.line || 0}<u>line</u></i>` : 'ready'; el.querySelector('.tag').setAttribute('aria-label', `${x.me ? 'You' : x.name}${x.p ? `: ${plural(scores()[x.seat], 'point')}, ${x.p.cables} cable left, longest line ${x.p.line || 0}` : ''}`);
    const top = v ? Math.max(...v.players.map((q) => q.line || 0)) : 0; el.classList.toggle('longest', !!top && x.p?.line === top); el.classList.toggle('low', v?.phase === 'play' && x.p?.cables <= 7);
    if (on && box.scrollWidth > box.clientWidth + 4) box.scrollLeft = el.offsetLeft - box.offsetLeft - 40;
  }
  faces();
}
function faces() {
  const md = ses?.media; if (!md) return; avText();
  for (const el of document.querySelectorAll('.plate')) {
    const pid = el.dataset.pid, me = pid === ses.pid, slot = el.querySelector('.face'), m = ses.room?.members.find((k) => k.pid === pid); let vid = null;
    if (me) { if (md.camOn && ses.self) { vid = ses.selfVid ||= Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true, className: 'me' }); if (vid.srcObject !== ses.self) vid.srcObject = ses.self; } } else if (m?.media?.cam) vid = md.videoMap().get(pid) || null;
    if (vid && !me && !vid.videoWidth) { if (!vid.dataset.wait) { vid.dataset.wait = '1'; vid.addEventListener('resize', () => faces()); } vid = null; } // no picture has arrived yet: keep showing their captain, not a black box
    const had = slot.querySelector('video'); if (had && had !== vid) (had.className === 'me' ? had.remove() : md.videoHost.append(had));
    if (vid && vid.parentNode !== slot) { slot.append(vid); vid.play().catch(() => {}); }
    el.classList.toggle('live', !!vid); el.classList.toggle('hush', md.isMuted(pid));
    if (me) { el.querySelector('[data-do=cam]')?.classList.toggle('lit', md.camOn); el.querySelector('[data-do=mic]')?.classList.toggle('lit', md.micOn); }
  }
  for (const p of md.peers.values()) if (p.video && !p.video.isConnected) md.videoHost.append(p.video); // keep hearing people whose picture isn't shown
}
// Big labelled switches for the lobby, the menu and your own card. faces() keeps the words right.
const cams = () => !!ses?.online && !ses.room?.open; // open games with strangers have no cameras or mics
const avRow = () => !cams() ? '' : `<div class="row av"><button class="alt" data-do="cam">${icon.cam}<span></span></button><button class="alt" data-do="mic">${icon.mic}<span></span></button><button class="alt" data-do="devices"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"/></svg><span>Choose devices</span></button></div>`;
function avText() {
  const md = ses?.media; for (const b of document.querySelectorAll('.av [data-do=cam], .av [data-do=mic]')) { const cam = b.dataset.do === 'cam', on = cam ? md?.camOn : md?.micOn; b.classList.toggle('lit', !!on); b.lastElementChild.textContent = `${on ? 'Turn off' : 'Turn on'} ${cam ? 'camera' : 'mic'}`; }
}
// A camera that is on but sends only black (covered lens, wrong camera, another app holding it): say so instead of leaving a black box.
let darkFor = 0;
setInterval(() => {
  const md = ses?.media, vid = ses?.selfVid; if (!md?.camOn || !vid?.videoWidth || document.hidden) { darkFor = 0; if (!md?.camOn) dark(false); return; }
  const c = dark.cv ||= Object.assign(document.createElement('canvas'), { width: 16, height: 12 }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(vid, 0, 0, 16, 12); const d = g.getImageData(0, 0, 16, 12).data; let top = 0; for (let i = 0; i < d.length; i += 4) top = Math.max(top, d[i], d[i + 1], d[i + 2]);
  darkFor = top < 14 ? darkFor + 1 : 0; if (darkFor === 3) { dark(true); if (sheetKind !== 'devices') say('Your camera is only sending black. Check its cover, or open Camera and mic in the menu to pick another one.', 'bad', 9000); } else if (!darkFor) dark(false);
}, 1500);
function dark(on) { if (dark.on === on) return; dark.on = on; if (sheetKind === 'devices') devicesSheet(); }
// Pick a camera, microphone and speakers. Names only show once the browser has allowed them.
async function devicesSheet() {
  const md = ses?.media; if (!md) return; const list = await md.listDevices(), on = md.camOn && ses.self;
  const row = (kind, title, l) => (!l ? '' : `<label class="dev"><span>${title}</span><select data-dev="${kind}">${[{ id: '', label: 'Automatic' }, ...l].map((d) => `<option value="${esc(d.id)}" ${d.id === (md.devices[kind] || '') ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></label>`);
  sheet('devices', `${X}<h2 style="padding-right:48px">Camera and mic</h2><div id="preview">${on ? '' : `<p>${md.local ? 'Your camera is off.' : 'Turn on your camera to see yourself here.'}</p>`}</div>${dark.on ? '<p class="hint"><b>This camera is only sending black.</b> Check its cover, close other apps that use it, or pick another one below.</p>' : ''}<div id="meter" role="img" aria-label="Microphone level"><i></i></div><p class="tiny">${md.micOn ? 'Say something: the bar should move.' : 'Your mic is off.'}</p>${avRow().replace(/<button class="alt" data-do="devices">.*?<\/button>/, '')}
  ${list.labelled ? '' : '<p>Turn on your camera or mic and allow it in your browser. Then you can pick them by name.</p>'}${row('video', 'Camera', list.video)}${row('audio', 'Microphone', list.audio)}${list.output?.length ? row('output', 'Speakers', list.output) : ''}<p class="tiny">Your choices are remembered on this computer. Changing them never turns anything on.</p>`);
  if (on) { const p = Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true, srcObject: ses.self }); $('preview').append(p); p.play().catch(() => {}); } avText();
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (sheetKind === 'devices') devicesSheet(); });
async function pickDevice(kind, id) {
  try { await ses.media.setDevice(kind, id); store.set('deepline.' + kind, id || null); }
  catch (e) { say(e?.name === 'NotAllowedError' ? 'Your browser blocked that. Allow it for this site, then try again.' : 'That one didn\'t start. Another app may be using it, so I kept the one you had.', 'bad', 6500); }
  faces(); if (sheetKind === 'devices') devicesSheet();
}
async function media(kind) {
  const md = ses.media, cam = kind === 'cam';
  if (md.local && (cam ? md.local.getVideoTracks() : md.local.getAudioTracks()).length) { cam ? md.toggleCam() : md.toggleMic(); faces(); if (sheetKind === 'devices') devicesSheet(); return; }
  try { await md.start({ video: cam || md.camOn, audio: true }); if (cam && !md.camOn) say('No camera found, so just your voice is on.', 'bad'); }
  catch (e) { say(e?.name === 'NotAllowedError' ? 'Your browser blocked the camera or microphone. Allow it for this site, then try again.' : e?.message || 'Could not start the camera.', 'bad', 7000); }
  faces(); if (sheetKind === 'devices') devicesSheet();
}
function playerSheet(seat) {
  const x = people().find((k) => k.seat === seat); if (!x) return; const md = ses.media, m = ses.room?.members.find((k) => k.pid === x.pid);
  board.spotlight(v ? seat : null); sheet('player', `${X}<h2 style="padding-right:48px">${x.me ? 'You' : esc(x.name)}</h2>${x.p ? `<p>${plural(x.p.cards, 'card')} in hand, ${plural(x.p.contracts, 'contract')}, ${x.p.cables} cable left, ${plural(x.p.score, 'point')}.</p><p>${x.me ? 'Your ships have a bright edge. The map is showing only your network.' : 'The map is showing only their network.'}</p>` : ''}${md && x.me ? avRow() : ''}${cams() && !x.me && m && !m.bot ? `<div class="row"><button class="alt" data-block="muted" data-who="${esc(x.pid)}" data-seat="${seat}">${md.isMuted(x.pid) ? 'Unmute' : 'Mute'}</button><button class="alt" data-block="hidden" data-who="${esc(x.pid)}" data-seat="${seat}">${md.isHidden(x.pid) ? 'Show camera' : 'Hide camera'}</button></div><p>This only changes what you see and hear.</p>` : ''}`); avText();
}
function marks() {
  const open = new Set(), done = new Set(); if (!v?.you) { board.mark(open, done); return; }
  for (const c of v.you.contracts) { const k = CONTRACTS[c.id]; (c.done ? done : open).add(k.a).add(k.b); }
  board.mark(open, done, arc === null ? [] : [].concat(arc).map((id) => [CONTRACTS[id].a, CONTRACTS[id].b, pickHue(id)]));
}

const looksAfter = (id) => !!v.you && (v.owner[id] === v.you.seat || (v.players[v.you.seat].leases || []).includes(id)); // yours, or leased by you
/* ---------- sheets ---------- */
const ticket = (id, cls = '', attr = '', note = '') => { const k = CONTRACTS[id]; return `<button class="ticket has ${cls}" ${attr}>${mini(id)}<span>${name(k.a)} to ${name(k.b)}</span><small>${note}</small><b>${cls.includes('miss') ? `−${penalty(k.pts)}` : k.pts}</b></button>`; };
function gap(id) { // cable still needed, by the shortest open way
  const k = CONTRACTS[id], y = v.you, dist = { [k.a]: 0 }, q = new Set([k.a]);
  while (q.size) { const c = [...q].sort((a, b) => dist[a] - dist[b])[0]; q.delete(c); for (const r of ROUTES) if (r.a === c || r.b === c) { const mine = v.owner[r.id] === y.seat; if (!mine && Game.closed(r, v.owner, y.seat, v.players.length)) continue; const o = r.a === c ? r.b : r.a, n = dist[c] + (mine ? 0 : r.len); if (n < (dist[o] ?? 1e9)) { dist[o] = n; q.add(o); } } }
  return dist[k.b];
}
const note = (id) => { const g = gap(id); return g === undefined ? 'No way through any more' : g ? `At least ${g} more cable` : 'Connected'; };
// Each contract on offer has its own color, on its card and on the map.
const pickHue = (id) => ['#ff5a3c', '#ffd21f', '#ff7ad9'][v?.you?.offer?.indexOf(id) ?? -1];
function offerSheet() {
  const min = v.phase === 'setup' ? 2 : 1, o = v.you.offer;
  sheet('offer', `<h2>${v.phase === 'setup' ? 'Choose your contracts' : 'New contracts'}</h2><p>Keep at least ${min}. Connect both ports to earn the points, or lose half if you don't.</p>${o.map((id) => ticket(id, picks.has(id) ? 'sel' : '', `data-pick="${id}" aria-pressed="${picks.has(id)}" style="--pick:${pickHue(id)}"`, note(id))).join('')}<button class="go" data-do="keep" ${picks.size < Math.min(min, o.length) ? 'disabled' : ''}>${picks.size ? `Keep ${picks.size}` : `${TAP} the ones to keep`}</button>`);
}
function mineSheet() {
  const l = v.you.contracts.slice().sort((a, b) => a.done - b.done);
  sheet('mine', `${X}<h2>Your contracts</h2><p>${TAP} one to see it on the map.</p><p><b>${plural(LEASES - (v.players[v.you.seat].leases || []).length, 'lease')} left.</b> Way blocked? ${TAP} a rival's cable on the map to use it for your contracts.</p>${l.map((c) => ticket(c.id, c.done ? 'done' : '', `data-find="${c.id}"`, c.done ? 'Live' : note(c.id))).join('')}`);
}
// Whoever is last picks which rival's cable the trouble goes after.
const aiming = () => myTurn() && v.aim?.seat === v.you.seat && v.you.targets?.length > 0;
function aimSheet() {
  const by = {}; for (const id of v.you.targets) (by[v.owner[id]] ||= []).push(id);
  sheet('aim', `${X}<h2 style="padding-right:48px">Send trouble</h2><p>You're in last place, so you choose whose cable it goes after. They get one turn to protect it. This doesn't use up your turn.</p>${Object.keys(by).sort((a, b) => v.players[b].score - v.players[a].score).map((k) => `<h3 style="border-left:6px solid ${PLAYER[k]};padding-left:8px">${esc(v.players[k].name)} <small>${plural(v.players[k].score, 'point')}, longest line ${v.players[k].line}</small></h3>${by[k].map((i) => ROUTES[i]).sort((a, b) => b.len - a.len).slice(0, 4).map((q) => `<button class="ticket" data-goto="${q.id}"><span>${name(q.a)} to ${name(q.b)}</span><b>${q.len}</b></button>`).join('')}`).join('')}<p>Or ${tap} any marked cable on the map. If you don't choose, the sea picks one at random.</p>`, true);
}
const wild = (c) => (c === SHIP ? '<em class="wild">Wild</em>' : '');
function routeSheet(id) {
  const r = ROUTES[id], y = v.you, who = v.owner[id], me = y && v.players[y.seat];
  let body; const kind = r.color === '*' ? 'any one color' : CARD[r.color].name;
  if (who >= 0) {
    body = `<p>Owned by ${who === y?.seat ? 'you' : esc(v.players[who].name)}.</p>`; const cut = v.cut[id], risk = v.trouble?.route === id;
    if (cut) body += `<p><b>This cable is cut.</b> It keeps its route points, but it doesn't count for contracts or the longest line until it's mended.</p>`; else if (risk) body += `<p><b>${TROUBLE[v.trouble.kind].a} ${TROUBLE[v.trouble.kind].acts} this cable.</b> It strikes at the end of the round.</p>`;
    if (aiming() && y.targets.includes(id)) body += `<button class="go" data-aim="${id}" style="width:100%">Send trouble here</button>`;
    if ((cut || risk) && looksAfter(id)) {
      const opts = cut ? [...COLORS.filter((c) => (y.hand[c] || 0) >= MEND).map((c) => Array(MEND).fill(c)), ...(y.hand[SHIP] ? [[SHIP]] : [])] : [...COLORS.filter((c) => (y.hand[c] || 0) >= guardCost(r)).map((c) => Array(guardCost(r)).fill(c)), ...(y.hand[SHIP] ? [[SHIP]] : [])];
      body += !myTurn() ? '<p>You can deal with it on your turn. It won\'t use the turn up.</p>' : opts.length ? `<p>${cut ? `Mend it with 1 repair ship or ${MEND} matching cards.` : `Protect it with 1 repair ship or ${plural(guardCost(r), 'matching card')}.`} This doesn't use up your turn.</p>${opts.map((o) => `<button class="payment" data-care="${cut ? 'repair' : 'defend'}" data-route="${id}" data-color="${o[0]}">${o.map((c) => `<i style="${tint(c)}">${art(c)}${sym(c)}${wild(c)}</i>`).join('')}<span>${cut ? 'Mend' : 'Protect'}</span></button>`).join('')}` : `<p>${cut ? `You need 1 repair ship or ${MEND} matching cards to mend it.` : `You need 1 repair ship or ${plural(guardCost(r), 'matching card')} to protect it.`}</p>`;
      if (risk && y.held) body += '<p>This is your last chance. If you let it go, it gets cut.</p><button class="alt" data-do="letgo" style="width:100%">Let it go</button>';
    }
    if (y && who !== y.seat && v.phase === 'play') {
      const mineToo = (me.leases || []).includes(id), left = LEASES - (me.leases || []).length, can = COLORS.filter((c) => (y.hand[c] || 0) >= LEASE);
      body += mineToo ? '<p><b>You lease this cable.</b> It counts for your contracts, unless it gets cut. You can protect or mend it too.</p>' : !left ? '<p>You have used both your leases.</p>' : `<h3>Lease it</h3><p>Pay ${LEASE} matching cards and this cable counts for your contracts too, for the rest of the game. It doesn't use up your turn. You have ${plural(left, 'lease')} left.</p>${!myTurn() || y.held ? '<p><b>You can do this on your turn.</b></p>' : can.length ? can.map((c) => `<button class="payment" data-care="lease" data-route="${id}" data-color="${c}">${Array(LEASE).fill(c).map((q) => `<i style="${tint(q)}">${art(q)}${sym(q)}</i>`).join('')}<span>Lease</span></button>`).join('') : `<p><b>You need ${LEASE} cards of one color.</b></p>`}`;
    }
  }
  else {
    const shut = y && Game.closed(r, v.owner, y.seat, v.players.length), pays = y ? Game.payments(r, y.hand) : [];
    body = `<p>Needs ${plural(r.len, 'card')} of ${kind}. Worth ${plural(ROUTE_POINTS[r.len], 'point')}.</p>`;
    if (shut) body += `<p><b>${shut}.</b></p>`; else if (!y) body += '';
    else if (r.len > me.cables) body += '<p><b>You don\'t have enough cable left.</b></p>';
    else if (!pays.length) { const best = r.color === '*' ? Math.max(...COLORS.map((c) => y.hand[c] || 0)) : y.hand[r.color] || 0; body += `<p><b>You need ${plural(r.len - best - (y.hand[SHIP] || 0), 'more card')}.</b> Repair ships count as any color.</p>`; }
    else if (!myTurn() || v.drawn) body += '<p><b>You have the cards. Lay it at the start of your turn.</b></p>';
    else body += (pays.some((p) => p.ships) ? '<p><b>Repair ships are wild.</b> They count as any color.</p>' : '') + pays.map((p) => `<button class="payment" data-pay="${p.color}" data-route="${id}">${[...Array(p.cards).fill(p.color), ...Array(p.ships).fill(SHIP)].map((c) => `<i style="${tint(c)}">${art(c)}${sym(c)}${wild(c)}</i>`).join('')}<span>Lay cable</span></button>`).join('');
  }
  sheet('route', `${X}<h2 style="padding-right:48px">${name(r.a)} to ${name(r.b)}</h2>${body}`);
}
function tradeSheet(c) {
  sheet('trade', `${X}<h2 style="padding-right:48px">Trade ${TRADE} ${CARD[c].name} cards</h2><p>Pick the one card you want back. You can do this once a turn, and it doesn't use the turn up.</p><div id="swap">${COLORS.filter((q) => q !== c).map((q) => `<button class="card" data-want="${q}" data-from="${c}" style="${tint(q)}" aria-label="Get 1 ${CARD[q].name}" ${v.you.stock.includes(q) ? '' : 'disabled'}>${face(q)}</button>`).join('')}</div>`);
}
/* First-game tips: each shows once, at the start of your turn, when it matters. */
const TIPS = [
  ['cable', () => true, () => `<b>Your first turn.</b> Orange ports are on your contracts: join each pair with your own cable. Take ${take()} cards, or ${tap} a route on the map to see what it costs.`],
  ['trouble', () => v.trouble && looksAfter(v.trouble.route), () => `<b>${TROUBLE[v.trouble.kind].a} is after your cable.</b> ${TAP} the red button to protect it, or risk it. A cut cable doesn't count until you mend it.`],
  ['lease', () => v.you.contracts.some((c) => !c.done && gap(c.id) === undefined), () => `<b>One of your contracts is blocked.</b> ${TAP} a rival's cable in the way and lease it for ${LEASE} matching cards.`],
  ['swap', () => v.turnNo > v.players.length * 2 && COLORS.some((c) => v.you.hand[c] >= TRADE), () => `<b>Too many of one color?</b> ${TAP} a stack of ${TRADE} or more in your hand to trade ${TRADE} for 1 card you need.`],
  ['score', () => v.players.some((p) => p.score) && v.turnNo > v.players.length * 4, () => '<b>Watch the captains walk.</b> The border of the map is the score track. Contracts stay secret until the end, so the leader may be bluffing.'],
  ['race', () => v.turnNo > v.players.length * 6 && (v.race || []).length < RACE_POINTS.length, () => `<b>There's a race on.</b> The first company to link ${RACE[v.map]} continents in one network gets ${RACE_POINTS[0]} points. ${TAP} the counter at the top to see who's close.`],
];
let tipTurn = -1;
function coach() {
  const el = $('coach'); if (!myTurn() || v.drawn || sheetKind) { if (!myTurn()) el.hidden = true; return; } if (tipTurn === v.turnNo || store.get('deepline.tips') === 'off') return;
  const t = TIPS.find(([id, when]) => !store.get('deepline.tip.' + id) && when()); el.hidden = !t; if (!t) return; tipTurn = v.turnNo;
  el.innerHTML = `<p>${t[2]()}</p><div><button class="go" data-tip="${t[0]}">Got it</button><button data-tip="${t[0]}" data-off="1">No more tips</button></div>`;
}
function routesSheet() {
  const l = ready().map((id) => ROUTES[id]).sort((a, b) => b.len - a.len);
  sheet('routes', `${X}<h2>Routes you can lay now</h2>${l.map((r) => `<button class="ticket" data-goto="${r.id}"><span>${name(r.a)} to ${name(r.b)}</span><small>${r.len} ${r.color === '*' ? 'of any one color' : CARD[r.color].name}</small><b>${ROUTE_POINTS[r.len]}</b></button>`).join('')}`);
}
function results() {
  const mine = v.you && v.results.find((r) => r.seat === v.you.seat), top = v.players[v.results[0].seat], tied = v.results.filter((r) => r.win);
  sheet('results', `${X}<h2 style="padding-right:48px">${tied.length > 1 ? `${tied.map((r) => who(r.seat)).join(' and ')} share the win` : top.seat === v.you?.seat ? M.wrap ? 'You rule the seven seas' : 'You own the Atlantic' : `${esc(top.name)} wins`}</h2>${v.results.map((r) => `<div class="score" style="--c:${PLAYER[r.seat]}"><b>${r.seat === v.you?.seat ? 'You' : esc(v.players[r.seat].name)}</b><small>Cable ${r.routes}${r.race ? `, continents +${r.race}` : ''}, contracts +${r.won}${r.lost ? ` −${r.lost}` : ''}${r.bonus ? `, longest line +${r.bonus}` : ''}</small><strong>${r.total}</strong></div>`).join('')}
  ${mine ? `<h3>Your contracts</h3>${mine.contracts.map((c) => ticket(c.id, c.done ? 'done' : 'miss', `data-find="${c.id}"`, c.done ? 'Delivered' : 'Never connected')).join('')}` : ''}<div class="row"><button class="go" data-do="again">Play again</button><button class="alt" data-do="quit">Main menu</button></div>`, true);
}
const rules = () => `<ol><li><b>Goal:</b> the most points. You get them by laying cable and finishing contracts.</li>
<li><b>Start:</b> you get 6 cards and 3 contracts. Keep at least 2 contracts. The 2nd and 3rd players get 1 extra card, the 4th and 5th get 2.</li>
<li><b>On your turn, pick one:</b> take cards, lay a route, or take contracts.</li>
<li><b>Take cards:</b> take ${take()}, face-up or mystery, in any mix. If ${FLUSH} face-up cards share a color, all five are swapped for new ones. Repair ships are never face-up: they only come from the mystery pile.</li>
<li><b>Lay a route:</b> pay one card per section, all in the route's color. Grey routes take any one color. Repair ships are wild and count as any color. Ships in your color then stand on the route, and yours have a bright edge.</li>
<li><b>Route points:</b> ${ROUTE_POINTS.slice(1, 7).join(', ')} for lengths 1 to 6. The World map has one giant, Auckland to Cape Horn: 8 sections of any one color for ${ROUTE_POINTS[8]} points.</li>
<li><b>Side-by-side routes:</b> you can own only one of the pair. With 2 or 3 players, the other one closes.</li>
<li><b>Contracts:</b> join the two ports with your own cable to earn the number shown. If you never do, you lose half that number, rounded down. They count at the end.</li>
<li><b>Leases:</b> you have ${LEASES}. On your turn, pay ${LEASE} matching cards and one rival cable counts for your contracts too, until the end. It doesn't use up your turn, and it doesn't count for continents or the longest line. You can protect or mend a cable you lease.</li>
<li><b>Trade:</b> once a turn, swap ${TRADE} cards of one color for 1 of any other color. ${TAP} a stack in your hand. It doesn't use up your turn.</li>
<li><b>Take contracts:</b> draw 3 and keep at least 1. You can't give one back.</li>
<li><b>The end:</b> on the World map everyone starts with ${cableFor('world', 4)} cable, or ${cableFor('world', 5)} with 5 players. On the Atlantic it's ${cableFor('atlantic', 4)}. When someone has 2 or less left, every player gets one more turn, including them.</li>
<li><b>Continents:</b> the first company to join ${RACE.world} of the 6 continents in one unbroken network gets ${RACE_POINTS[0]} points on the spot, the second gets ${RACE_POINTS[1]}. On the Atlantic map it's all ${RACE.atlantic}.</li>
<li><b>Longest line:</b> the longest unbroken line earns ${LONGEST_BONUS} at the end. If it's a tie, everyone tied gets it.</li>
<li><b>Tied scores:</b> tied companies share the win.</li>
<li><b>Trouble at sea:</b> nothing happens until everyone has had ${QUIET_ROUNDS} turns. After that, about every ${gapFor(3)} rounds (${gapFor(2)} with 2 players), sharks, storms and anchors go after cables that are already laid, and whoever is in last place chooses which rival's cable (with 3 or more players, not the company that was hit last time). Nobody sends trouble twice in a row: the next lowest goes instead. If last place is shared, whoever of them plays later chooses. The owner gets a full round of warning. On your turn, protect the cable with a repair ship or matching cards: 1 for a cable of 1 or 2 sections, 2 for 3 or 4, and 3 for anything longer. You can do it before or after your move. Or take the risk and mend it later with a repair ship or ${MEND} matching cards. Neither uses up your turn. The same cable is never attacked twice. A cut cable doesn't count for contracts, continents or the longest line.</li>
<li><b>No move?</b> Pass. If everyone passes in a row, the game ends.</li></ol><p>${MOUSE ? 'Drag to move the map and scroll to zoom.' : 'Drag to move the map and pinch to zoom.'} Orange ports still need connecting.</p>`;
const range = (id, label, val) => `<label class="dev vol"><span>${label}</span><input type="range" min="0" max="100" step="5" value="${Math.round(val * 100)}" data-vol="${id}"></label>`;
async function setFull(on) {
  try { if (DESKTOP) await DESKTOP.setFull(on); else if (on) await document.documentElement.requestFullscreen(); else await document.exitFullscreen(); } catch { say("This page can't go full screen here. Try F11, or open the game in its own tab.", 'bad'); }
  fullIcon();
}
function fullIcon() { const b = $('full'), on = isFull(); b.title = on ? 'Leave full screen' : 'Full screen'; b.setAttribute('aria-label', b.title); b.querySelector('path').setAttribute('d', on ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'); }
const isFull = () => (DESKTOP ? DESKTOP.isFull() : !!document.fullscreenElement);
function settingsSheet() {
  const pick = (k, label, opts, on) => `<div class="opt"><span>${label}</span><div>${opts.map(([v2, t]) => `<button class="alt" data-set="${k}" data-val="${v2}" aria-pressed="${v2 === on}">${t}</button>`).join('')}</div></div>`;
  sheet('settings', `${X}<h2 style="padding-right:48px">Settings</h2>${range('fx', 'Sound effects', sound.on ? sound.vol : 0)}${range('sea', 'Ocean sound', sound.sea ? sound.seaVol : 0)}
  ${document.documentElement.requestFullscreen || DESKTOP ? pick('full', 'Display', [['0', 'Window'], ['1', 'Full screen']], isFull() ? '1' : '0') : ''}${pick('pace', 'Computer rivals', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], store.get('deepline.pace') || 'normal')}${pick('camera', 'Camera', [['1', 'Leans in'], ['0', 'Always flat']], store.get('deepline.camera') === 'off' ? '0' : '1')}${pick('tips', 'First-game tips', [['1', 'On'], ['0', 'Off']], store.get('deepline.tips') === 'off' ? '0' : '1')}
  <div class="row">${cams() ? '<button class="alt" data-do="devices">Camera and mic</button>' : ''}<button class="alt" data-do="credits">Credits</button></div>${MOUSE ? '<p class="tiny">Hold the right mouse button and drag up or down to tilt the board. Esc opens the menu or closes a panel. F11 switches full screen.</p>' : ''}`);
}
async function change(k, val) {
  if (k === 'full') await setFull(val === '1');
  if (k === 'pace') store.set('deepline.pace', val); if (k === 'camera') { store.set('deepline.camera', val === '1' ? null : 'off'); cine(); board.endShot(); } if (k === 'tips') { store.set('deepline.tips', val === '1' ? null : 'off'); if (val === '1') TIPS.forEach(([id]) => store.set('deepline.tip.' + id, null)); else $('coach').hidden = true; }
  if (sheetKind === 'settings') settingsSheet();
}
function creditsSheet() {
  sheet('credits', `${X}<h2>Credits</h2><p><b>Sharks &amp; Cables</b><br>Designed by Matt</p><p><b>Rooms, server and cameras</b><br>Adapted from vegas-poker by GuinnessStache (MIT License)</p><p><b>Art</b><br>Paintings made with Google Gemini. Shark modeled with TRELLIS. Code written with Claude.</p><p><b>Map data</b><br>Natural Earth and NOAA ETOPO1 (public domain)</p><p><b>Sounds</b><br>Kenney, OpenGameArt contributors and Wyzowl (CC0)</p><p><b>Fonts</b><br>Jost and Righteous (SIL Open Font License)</p><p><b>Built with</b><br>three.js and Socket.IO (MIT License)</p>`, true);
}
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return; if (sheetKind && !['offer', 'lobby'].includes(sheetKind)) shut(); else if (!sheetKind && ses && v && !document.body.classList.contains('home')) menuSheet();
});
if (DESKTOP) addEventListener('resize', () => setTimeout(() => { if (sheetKind === 'settings') settingsSheet(); }, 150));
document.addEventListener('fullscreenchange', () => { fullIcon(); if (sheetKind === 'settings') settingsSheet(); });
document.addEventListener('input', (e) => { const k = e.target.dataset?.vol; if (!k) return; const x = +e.target.value / 100; if (k === 'fx') sound.setVol(x); else sound.setSea(x); });
document.addEventListener('change', (e) => { if (e.target.dataset?.vol === 'fx') sound('card'); });
function menuSheet() { sheet('menu', `${X}<h2>Sharks &amp; Cables</h2>${ses.online ? avRow() : ''}<div class="row"><button class="alt" data-do="rules">How to play</button><button class="alt" data-do="history">What happened</button><button class="alt" data-do="settings">Settings</button>${ses.online ? '<button class="alt" data-do="chat">Chat</button>' : ''}<button class="alt" data-do="leave">${ses.online ? 'Leave room' : 'Main menu'}</button></div>${ses.online ? `<div class="row"><span class="code">${esc(ses.room.code)}</span><button class="alt" data-do="copy">Copy invite link</button></div>` : '<p>Your game is saved in this browser as you play.</p><p>Cameras and mics are for online rooms: go to the main menu and choose Play online.</p>'}`); avText(); }
function chatBadge() { const b = $('talk'); b.classList.toggle('new', unread > 0); b.querySelector('b').textContent = unread > 9 ? '9+' : unread || ''; b.setAttribute('aria-label', unread ? `Chat, ${unread} unread` : 'Chat'); }
function chatSheet() {
  const old = $('chatText')?.value || '', had = document.activeElement?.id === 'chatText'; unread = 0; chatBadge(); if (sheetKind !== 'chat') $('say').className = ''; const hue = (m) => { const q = v?.players.find((p) => p.id === m.pid); return q ? ` style="--c:${PLAYER[q.seat]}"` : ''; };
  sheet('chat', `${X}<h2>Chat</h2><div id="chatLog">${chat.map((m) => `<p>${m.system ? `<i>${esc(m.text)}</i>` : `<b${hue(m)}>${esc(m.name)}</b> ${esc(m.text)}`}</p>`).join('') || '<p><i>No messages yet.</i></p>'}</div><div id="quick">${QUICK.map((q, i) => `<button class="alt" data-quick="${i}">${q}</button>`).join('')}</div>${ses.room?.open ? '<p class="tiny">Open games only have these ready-made messages.</p>' : `<form id="chatForm"><input id="chatText" maxlength="240" placeholder="Say something" aria-label="Message" autocomplete="off"><button class="go">Send</button></form>`}`);
  if ($('chatText')) $('chatText').value = old; $('chatLog').scrollTop = 1e6; if (had) $('chatText')?.focus();
}
function lobby(r) {
  const host = r.hostPid === ses.pid, seats = r.members.filter((m) => m.seated);
  document.body.className = 'online'; $('dock').hidden = !v; useMap(r.settings.map); if (!v) { board.sync(ROUTES.map(() => -1)); board.setTrouble(null, []); } plates(); fit();
  sheet('lobby', `<h2>${r.open ? 'Open game' : 'Your room'}</h2>${r.open ? `<p>${seats.length > 4 ? 'The table is full.' : 'Anyone can join from the list of open games.'} Friends can use the code.</p>` : ''}<div class="row"><span class="code" style="user-select:text;-webkit-user-select:text">${esc(r.code)}</span><button class="alt" data-do="copy">Copy invite link</button></div>${avRow()}${r.members.filter((m) => m.seated).length === 2 ? '<p class="hint"><b>Just two of you?</b> Add a bot. Games are closer with three.</p>' : ''}${r.members.map((m) => `<div class="who">${esc(m.name)} <small>${[m.pid === ses.pid && 'you', m.pid === r.hostPid && 'host', m.bot && m.bot + ' bot', !m.connected && 'away', !m.seated && 'watching'].filter(Boolean).join(', ')}</small>${host && m.pid !== ses.pid ? `<button data-kick="${esc(m.pid)}" aria-label="Remove ${esc(m.name)}">Remove</button>` : ''}</div>`).join('')}
  ${host ? `<div class="opts">${radios('rmap', 'Map', [['world', 'World'], ['atlantic', 'Atlantic (quick)']], r.settings.map)}${radios('rtrouble', 'Trouble', [['1', 'On'], ['0', 'Off']], r.settings.trouble ? '1' : '0')}${radios('rdraw', 'Draw', [['3', '3 cards'], ['2', '2, slower']], r.settings.draw)}</div>` : `<p>${r.settings.map === 'world' ? 'World map' : 'Atlantic map'}, trouble at sea ${r.settings.trouble ? 'on' : 'off'}, take ${r.settings.draw} cards a turn.</p>`}
  ${host ? `<div class="row"><button class="alt" data-do="bot" ${seats.length > 4 ? 'disabled' : ''}>Add a bot</button><button class="go" data-do="begin" ${r.members.length < 2 ? 'disabled' : ''}>Start game</button></div>` : '<p>Waiting for the host to start.</p>'}<button class="alt" data-do="quit">Leave</button>`, true); avText();
}

/* ---------- title ---------- */
const myFace = () => +(store.get('deepline.face') ?? 1);
const facePick = () => `<p class="pick">Choose your captain: <b>${CAPTAINS[myFace()].name}</b></p><div class="faces" role="group" aria-label="Your captain">${CAPTAINS.map((c, i) => `<button data-face="${i}" aria-pressed="${i === myFace()}" aria-label="${c.name}">${captain(i)}</button>`).join('')}</div>`;
function radios(id, label, opts, val) { return `<fieldset><legend>${label}</legend>${opts.map(([k, t]) => `<label><input type="radio" name="${id}" id="${id}-${k}" value="${k}" ${String(val) === String(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`; }
function toTitle() {
  $('coach').hidden = true; tipTurn = -1; endShow(); ses?.close(); v = null; seen = 0; arc = null; plateKey = ''; closeSheet(); board.setScores([]); $('omen').hidden = true; $('dock').hidden = false; document.body.className = 'home'; useMap(store.get('deepline.map') || (wide.matches ? 'world' : 'atlantic')); board.setReady([]); board.mark(new Set(), new Set()); fit();
  const pick = store.get('deepline.map') || (wide.matches ? 'world' : 'atlantic');
  ses = new LocalSession({ rivals: 3, demo: true, map: pick }, hooks); ses.begin(); board.home();
  const old = LocalSession.saved(), code = window.io && new URLSearchParams(location.search).get('room');
  $('start').innerHTML = facePick() + (code ? `<input id="nick" maxlength="18" placeholder="Your name" aria-label="Your name" value="${esc(store.get('deepline.name') || '')}"><button class="go" data-do="join" data-code="${esc(code)}">Join room ${esc(code)}</button><button class="alt" data-do="solo">Play solo instead</button>`
    : `${old ? '<button class="go" data-do="resume">Continue your game</button>' : ''}${window.io ? '<button class="go" data-do="online">Play online</button>' : ''}${radios('map', 'Map', [['world', 'World'], ['atlantic', 'Atlantic (quick)']], pick)}${radios('rivals', 'Rivals', [[1, 1], [2, 2], [3, 3], [4, 4]], store.get('deepline.rivals') || 2)}${radios('level', 'Skill', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], store.get('deepline.level') || 'medium')}<div class="two"><button class="${old || window.io ? 'alt' : 'go'}" data-do="new">${old ? 'New game' : window.io ? 'Play solo' : 'Play'}</button><button class="alt" data-do="rules">How to play</button></div><div class="two"><button class="alt" data-do="settings">Settings</button>${DESKTOP ? '<button class="alt" data-do="exit">Quit</button>' : '<button class="alt" data-do="credits">Credits</button>'}</div>`);
}
function startLocal(o) { endShow(); $('omen').hidden = true; ses?.close(); v = null; seen = 0; closeSheet(); $('hand').removeAttribute('style'); useMap(o.resume ? o.resume.state.map : o.map); board.sync(ROUTES.map(() => -1)); $('dock').hidden = false; document.body.className = ''; ses = new LocalSession(o, hooks); requestAnimationFrame(() => board.home()); ses.begin(); }
async function goOnline(code, extra) {
  const nick = $('nick').value.trim(); if (!nick) { $('nick').focus(); return; } store.set('deepline.name', nick);
  ses?.close(); v = null; seen = 0; plateKey = ''; useMap('world'); board.sync(ROUTES.map(() => -1)); board.setTrouble(null, []); ses = new OnlineSession(hooks); const mine = ses, slow = setTimeout(() => { if (ses === mine) say('Connecting. If nobody has played for a while, the server takes up to a minute to wake up.', '', 60000); }, 2500);
  const err = await Promise.race([mine.enter(nick, code, myFace(), extra), new Promise((ok) => setTimeout(ok, 80000, 'Couldn\'t reach the server. Check your internet connection and try again. Solo games work without it.'))]); clearTimeout(slow); if (ses !== mine) return; say('', '', 1); if (err) hooks.gone(err); else window.history.replaceState(null, '', `?room=${ses.code}`); // so a reload can get straight back in
}
function onlineSheet() {
  sheet('online', `${X}<h2>Play online</h2><input id="nick" maxlength="18" placeholder="Your name" aria-label="Your name" value="${esc(store.get('deepline.name') || '')}">
  <h3>With friends</h3><button class="go" data-do="create">Make a private room</button><form class="row" id="joinForm"><input id="code" maxlength="5" placeholder="Room code" aria-label="Room code" autocapitalize="characters" autocomplete="off"><button class="alt">Join a room</button></form>
  <h3>With anyone</h3><div id="games" aria-live="polite"><p>Looking for open games...</p></div><button class="alt" data-do="open">Start an open game</button><p class="tiny">Open games have no cameras, mics or typed chat, just ready-made messages. Other players see your name.</p>`, true); findGames();
}
// The list of open games, refreshed for as long as the panel is up.
let finding = 0;
async function findGames() {
  const me = ++finding, live = () => me === finding && sheetKind === 'online' && $('games'); let shown = '';
  const slow = setTimeout(() => { if (live() && !shown) $('games').innerHTML = '<p>Waking up the server. This can take a minute if nobody has played for a while.</p>'; }, 4000);
  while (live()) {
    let html; try {
      const { games } = await (await fetch(`${SERVER}/api/games`, { cache: 'no-store' })).json();
      html = games.map((g) => `<div class="who game"><i>${captain(g.face)}</i><span>${esc(g.host)}'s game<small>${g.map === 'world' ? 'World map' : 'Atlantic map (quick)'}, ${g.seats} of ${g.max} seats taken</small></span><button data-do="hop" data-code="${esc(g.code)}" aria-label="Join ${esc(g.host)}'s game">Join</button></div>`).join('') || '<p>No open games right now. Start one and it shows up here for everyone.</p>';
    } catch { html = '<p>Can\'t reach the server right now. Trying again.</p>'; }
    if (!live()) break; if (html !== shown) { shown = html; $('games').innerHTML = html; } await new Promise((ok) => setTimeout(ok, 4000));
  }
  clearTimeout(slow);
}

/* ---------- input ---------- */
const val = (n, d) => document.querySelector(`input[name=${n}]:checked`)?.value || d;
const DO = {
  letgo: () => { closeSheet(); send({ type: 'done' }); },
  skip: () => { endShow(); board.home(); results(); sound('win'); }, race: () => raceSheet(),
  history: historySheet,
  aim: aimSheet, devices: () => devicesSheet(), cam: () => media('cam'), mic: () => media('mic'),
  close: shut,
  leave: () => { if (ses.online && v && v.phase !== 'over' && v.you) sheet('leave', `${X}<h2 style="padding-right:48px">Leave this game?</h2><p>A bot will run your company so the others can finish. You can come back and take over again with the same link or code.</p><div class="row"><button class="go" data-do="quit">Leave</button><button class="alt" data-do="close">Stay</button></div>`); else DO.quit(); }, offer: () => send({ type: 'offer' }), pass: () => send({ type: 'pass' }), results: () => { endShow(); results(); }, rules: () => sheet('rules', `${X}<h2>How to play</h2>${rules()}`, true), chat: () => (sheetKind === 'chat' ? closeSheet() : chatSheet()),
  keep: () => { arc = null; send({ type: 'keep', ids: [...picks] }).then((e) => e || board.home()); }, settings: () => settingsSheet(), credits: () => creditsSheet(), exit: () => DESKTOP?.quit(), quit: () => { if (location.search) window.history.replaceState(null, '', location.pathname); toTitle(); },
  resume: () => startLocal({ resume: LocalSession.saved() }), solo: () => { window.history.replaceState(null, '', location.pathname); toTitle(); },
  new: () => { const rivals = +val('rivals', 2), level = val('level', 'medium'); store.set('deepline.rivals', rivals); store.set('deepline.level', level); startLocal({ rivals, level, face: myFace(), map: M.id, trouble: M.id === 'world' }); },
  again: () => { if (ses.online) { closeSheet(); if (ses.room.hostPid === ses.pid) lobby(ses.room); else say('Waiting for the host to start another game.'); } else startLocal({ rivals: v.players.length - 1, level: ses.level, face: myFace(), map: v.map, trouble: v.troubleOn }); },
  online: onlineSheet, create: () => goOnline(), open: () => goOnline(undefined, { open: true, map: store.get('deepline.map') || 'world' }), hop: (b) => goOnline(b.dataset.code, { listed: true }), join: (b) => goOnline(b.dataset.code), bot: () => ses.ask('addBot', { level: 'medium' }).then((r) => r.ok || say(r.error, 'bad')), begin: () => ses.ask('start').then((r) => r.ok || say(r.error, 'bad')),
  copy: async (b) => { const u = `${SERVER || location.origin}/?room=${ses.room.code}`; try { await navigator.clipboard.writeText(u); b.textContent = 'Copied'; } catch { b.textContent = u; } },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.do) DO[d.do]?.(b);
  else if (d.aim) { closeSheet(); send({ type: 'aim', route: +d.aim }); }
  else if (d.draw) { const t = performance.now(); if (t - lastDraw < 450) return; lastDraw = t; send({ type: 'draw', slot: d.draw === 'deck' ? 'deck' : +d.draw }); } // a double-click must not take a second, unseen card
  else if (d.pick) { const id = +d.pick; sound('paper'); picks.has(id) ? picks.delete(id) : picks.add(id); arc = [...picks]; marks(); offerSheet(); if (arc.length) board.focus(arc.flatMap((i) => [CONTRACTS[i].a, CONTRACTS[i].b]), covered()); else board.home(); }
  else if (d.find) { const id = +d.find; closeSheet(); arc = [id]; marks(); board.focus([CONTRACTS[id].a, CONTRACTS[id].b]); }
  else if (d.goto) { const r = ROUTES[+d.goto]; routeSheet(r.id); board.focus([r.a, r.b], covered()); }
  else if (d.pay) { closeSheet(); send({ type: 'claim', route: +d.route, color: d.pay }); }
  else if (d.set) change(d.set, d.val);
  else if (d.trade) tradeSheet(d.trade);
  else if (d.want) { closeSheet(); send({ type: 'trade', color: d.from, want: d.want }); }
  else if (d.tip) { store.set('deepline.tip.' + d.tip, '1'); if (d.off) store.set('deepline.tips', 'off'); $('coach').hidden = true; }
  else if (d.quick) ses.ask('chat', { text: QUICK[+d.quick] });
  else if (d.care) { closeSheet(); send({ type: d.care, route: +d.route, color: d.color }); }
  else if (d.kick) ses.ask('kick', { pid: d.kick });
  else if (d.face) { store.set('deepline.face', d.face); sound('tap'); document.querySelectorAll('[data-face]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.face === d.face)); document.querySelectorAll('.pick b').forEach((x) => { x.textContent = CAPTAINS[+d.face].name; }); }
  else if (d.plate) playerSheet(+d.plate);
  else if (d.block) { const on = d.block === 'muted' ? ses.media.isMuted(d.who) : ses.media.isHidden(d.who); ses.media.setBlocked(d.who, { [d.block]: !on }); faces(); playerSheet(+d.seat); }
  else if (b.id === 'menu') menuSheet(); else if (b.id === 'full') setFull(!isFull()); else if (b.id === 'whole') board.home(false, true); else if (b.id === 'mine') mineSheet(); else if (b.id === 'lay') routesSheet();
});
document.addEventListener('change', (e) => {
  if (e.target.dataset?.dev) { pickDevice(e.target.dataset.dev, e.target.value); return; }
  const t = e.target; if (t.name === 'map') { store.set('deepline.map', t.value); const keep = [val('rivals'), val('level')]; store.set('deepline.rivals', keep[0]); store.set('deepline.level', keep[1]); toTitle(); }
  if (t.name === 'rmap') ses.ask('settings', { map: t.value }); if (t.name === 'rdraw') ses.ask('settings', { draw: +t.value }); if (t.name === 'rtrouble') ses.ask('settings', { trouble: t.value === '1' });
});
document.addEventListener('pointerdown', () => ses?.media?.unlockPlayback(), { passive: true });
document.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'joinForm') goOnline($('code').value.trim().toUpperCase()); if (e.target.id === 'chatForm') { const t = $('chatText').value.trim(); if (t) ses.ask('chat', { text: t }); $('chatText').value = ''; } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !['offer', 'lobby', null].includes(sheetKind)) shut(); });
// Rest the mouse on a portrait to pick that company's network out of the crowd.
$('plates').addEventListener('pointerover', (e) => { const q = e.target.closest('[data-plate]'); if (v && e.pointerType === 'mouse' && sheetKind !== 'player') board.spotlight(q ? +q.dataset.plate : null); });
$('plates').addEventListener('pointerleave', () => { if (sheetKind !== 'player') board.spotlight(null); });
board.onRoute = (id) => { if (!v || ses.demo || sheetKind === 'offer' || sheetKind === 'lobby') return; if (id === null) { closeSheet(); if (arc) { arc = null; marks(); } return; } routeSheet(id); };

/* ---------- turn clock, online only ---------- */
let warned = 0;
setInterval(() => {
  const c = $('clock'), left = ses?.online && ses.deadline && v && v.phase !== 'over' ? Math.max(0, Math.ceil((ses.deadline - Date.now()) / 1000)) : null; c.hidden = left === null; if (left === null) return;
  c.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; c.classList.toggle('hot', left <= 20);
  if (left <= 20 && warned !== ses.deadline && (myTurn() || v.you?.offer)) { warned = ses.deadline; sound('turn'); say('20 seconds left. After that the first mate moves for you.', 'bad', 6000); }
}, 500);

/* ---------- go ---------- */
// The board's labels are painted once, so the typeface has to be in first.
Promise.race([Promise.all([document.fonts.load('600 30px Jost'), document.fonts.load('400 84px Righteous')]), new Promise((r) => setTimeout(r, 1500))]).then(() => { board.relabel(); fit(); });
const boot = (d) => { toTitle(); if (d?.playing && LocalSession.saved()) DO.resume(); };
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ playing: !!ses && !ses.demo && !ses.online }));
hot?.ready ? hot.ready(boot) : boot(hot?.data);

$('full').hidden = !(DESKTOP || document.documentElement.requestFullscreen);
setInterval(() => { $('whole').hidden = !board.zoomed(); if (DESKTOP) fullIcon(); }, 250); // only offered when there is more map to see
