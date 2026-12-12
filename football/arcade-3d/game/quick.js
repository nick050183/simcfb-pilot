// THE QUICK SIM (SimCFB, 5 Oct 2026): the season's background games. A full game on the simulation costs ~8 s; a week
// of college football is ~35 games. So the games the user does not play are run by the same engine and the same CPU
// coaches (downs, the clock, kicks, scoring, the box score, the play-by-play) with one change: each snap's outcome is
// DRAWN from what the real simulation did, not simulated. createGame(home, away, seed, { quick: FootballQuick }).
//
// The outcome bank (quick-bank.js, recorded by simcfb/tools/record-outcomes.cjs from hundreds of full CPU games on
// the real sim) holds every snap with its call, its ratings on the field (after parity), the down, the distance, the
// goal line, and what came of it. A quick snap takes the plays recorded in the same situation (the call's kind: run,
// quick, intermediate, deep or play-action pass, or a fake; the field zone; third and long or not), the ones whose
// rating edge is nearest this snap's, and draws one of them. Who caught it and who tackled him are kept by position
// and order (the second receiver, the strong safety), on this play's own line-up, so the names in the box score
// spread the way they do in real games. Kicks are drawn the same way (a punt's net from punts kicked from about the
// same spot); field goals and extra points make the coach's own odds (coach.js fgChance, the sim's kick).
//
// It never runs the simulation, so a quick game has no film: its film records carry quick: true.
(function (G) {
'use strict';
const WR_ORDER = ['X', 'Z', 'H', 'Y', 'A', 'W', 'S'];
// (6 Oct: the draw uses 0.95 of a snap's edge - at the whole edge the better team won close games more often than on the
// full engine, 69% to 64% at an OVR edge of 0-2, 81% to 77% at 3-5; tools/play/paired.cjs, the same 1,200 games on both)
const EDGE_K = G.QUICK_EDGE_K === undefined ? 0.95 : +G.QUICK_EDGE_K;
const NEAR = 120;                     // at least this many recorded snaps of the nearest rating edge to draw from
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ what a snap is like
const zoneOf = (goal) => (goal <= 5 ? 0 : goal <= 12 ? 1 : goal <= 25 ? 2 : 3);
function groupOf(play) {
  const base = play.replace(/-m$/, '');
  if (base.startsWith('k-')) return base.replace(/^k-/, '');          // fake_punt_run, fake_fg_pass, ...
  if (base.startsWith('r-')) return 'run';
  const c = (G.FootballCoach && G.FootballCoach.CONCEPT && G.FootballCoach.CONCEPT[base.slice(2)]) || {};
  return c.pa ? 'pa' : c.deep ? 'deep' : c.quick ? 'quick' : 'pass';
}
const isRun = (grp) => grp === 'run' || /_run$/.test(grp);
// the rating edge that moves a run (the back and his line against the front) or a throw (the passer, his receivers
// and his line against the coverage and the rush)
const edgeOf = (grp, R) => (isRun(grp) ? (R.rb + 2 * R.ol) / 3 - (2 * R.dl + R.lb) / 3 : (2 * R.qb + R.wr + R.ol) / 4 - (2 * R.db + R.dl + R.lb) / 4);
const longOf = (down, togo) => (down >= 3 && togo >= 7 ? 1 : 0);

// ------------------------------------------------------------------ the bank, indexed
let IX = null;
function index() {
  if (IX) return IX;
  const bank = G.QUICK_BANK;
  if (!bank) throw Error('quick sim: the outcome bank (quick-bank.js) is not loaded');
  // the packed bank (compact-bank.cjs): words as codes, yards and seconds in tenths, -9999 / -1 for none
  const D = bank.dicts, P = bank.snaps, n = P.g.length;
  const word = (d, v) => (v < 0 ? null : D[d][v]), ten = (v) => (v === -9999 ? null : v / 10);
  const S = {
    k: P.k.map((v) => word('kind', v)), y: P.y.map(ten), t: P.t.map(ten), w: P.w.map((v) => word('why', v)), gl: P.gl.map(ten),
    tr: P.tr.map((v) => word('role', v)), tk: P.tk.map((v) => word('role', v)), sk: P.sk.map((v) => word('role', v)), pk: P.pk.map((v) => word('role', v)),
    tn: P.tn.map((v) => (v < 0 ? null : v)), kn: P.kn.map((v) => (v < 0 ? null : v)), cx: P.cx.map(ten), cy: P.cy.map(ten), py: P.py.map(ten), ry: P.ry.map(ten), re: P.re.map((v) => word('re', v)),
  };
  const snaps = { full: new Map(), zone: new Map(), group: new Map() };
  const add = (m, key, e, i) => { let a = m.get(key); if (!a) m.set(key, (a = [])); a.push([e, i]); };
  for (let i = 0; i < n; i++) {
    const grp = D.group[P.g[i]], e = P.e[i] / 10, z = P.z[i], l = P.l[i];
    add(snaps.full, `${grp}|${z}|${l}`, e, i); add(snaps.zone, `${grp}|${z}`, e, i); add(snaps.group, grp, e, i);
  }
  // (by edge; snaps with the same edge - many, ratings are whole numbers - in a scrambled order, so a draw from part of
  // a group of equals is not always the same few games)
  const mix = (i) => Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  for (const m of Object.values(snaps)) for (const a of m.values()) a.sort((x, y) => x[0] - y[0] || mix(x[1]) - mix(y[1]));
  const K = {};
  for (const [f, col] of Object.entries(bank.kicks)) { const d = D['k_' + f]; K[f] = col.map((v) => (v === -9999 ? null : d ? (v < 0 ? null : d[v]) : v)); }
  const kicks = new Map();
  for (let i = 0; i < K.kd.length; i++) {
    const key = K.kd[i] === 'kickoff' ? `kickoff|${K.kk[i]}|${K.c[i]}|${K.fr[i]}` : `${K.kd[i]}|${K.c[i]}`;
    let a = kicks.get(key); if (!a) kicks.set(key, (a = [])); a.push(i);
  }
  IX = { S, K, snaps, kicks };
  return IX;
}
// one of the NEAR recorded snaps whose edge is nearest e (a sorted list of [edge, index])
function nearest(list, e, rng) {
  // all the snaps with this edge, widened evenly to the nearest edges until there are NEAR of them
  const bound = (v, upper) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (upper ? list[m][0] <= v : list[m][0] < v) lo = m + 1; else hi = m; } return lo; };
  let a = bound(e, false), b = bound(e, true);
  const want = Math.min(NEAR, list.length);
  while (b - a < want) {
    const left = a > 0 ? e - list[a - 1][0] : Infinity, right = b < list.length ? list[b][0] - e : Infinity;
    if (left <= right) { const v = list[a - 1][0]; a = bound(v, false); } else { const v = list[b][0]; b = bound(v, true); }
  }
  return list[a + Math.floor(rng() * (b - a))][1];
}

// ------------------------------------------------------------------ the line-up of a call (labels and roles only)
const LINEUPS = new Map();
function lineup(play, defense) {
  const key = play + '|' + defense;
  let L = LINEUPS.get(key);
  if (!L) {
    // (quick-lineups.js has every call's line-up, so a background game needs no world; without it, build one)
    const Q = G.QUICK_LINEUPS, o = Q && Q.off[play.replace(/-m$/, '')], d = Q && Q.def[defense];
    if (o && d) {
      L = { players: o.players.map(([label, role]) => ({ label, role, side: 'O' })).concat(d.players.map(([label, role]) => ({ label, role, side: 'D' }))),
        play: { name: o.name }, dcall: { name: d.name, front: d.front, formation: d.formation }, qb: o.qb ? { label: o.qb } : null, rb: o.rb ? { label: o.rb } : null };
    } else {
      const W = G.BetterOracle.createWorld(1, { goal: 50, play, defense });
      L = { players: W.players.map((p) => ({ label: p.label, role: p.role, side: p.side })), play: { name: W.play.name }, dcall: { name: W.dcall.name, front: W.dcall.front, formation: W.dcall.formation },
        qb: W.qb ? { label: W.qb.label } : null, rb: W.rb ? { label: W.rb.label } : null };
    }
    L.byRole = {};
    for (const side of ['O', 'D']) {
      const of = L.players.filter((p) => p.side === side);
      for (const role of new Set(of.map((p) => p.role))) {
        let list = of.filter((p) => p.role === role);
        if (role === 'WR') list = list.sort((a, b) => (WR_ORDER.indexOf(a.label) + 9) % 99 - (WR_ORDER.indexOf(b.label) + 9) % 99);
        L.byRole[side + role] = list;
      }
    }
    LINEUPS.set(key, L);
  }
  return L;
}
// the man of this role and order on this play (or the nearest thing to him)
function man(L, side, role, rank, rng) {
  const list = (role && L.byRole[side + role]) || null;
  if (list && list.length) return list[rank != null && rank < list.length ? rank : Math.floor(rng() * list.length)];
  // (7 Oct: when this line-up has no man in the recorded role, someone else catches it - but never the passer: the QB
  // was in the pick and caught his own throws, 5 receptions in a season for Duke's starter)
  const any = L.players.filter((p) => p.side === side && (side === 'D' || (p.role !== 'OL' && p.role !== 'QB')));
  return any[Math.floor(rng() * any.length)];
}

// ------------------------------------------------------------------ one snap
function snap(seed, o) {
  const { S } = index(), rng = makeRng(seed ^ 0x51ed270b);
  const grp = groupOf(o.play), z = zoneOf(o.goal), l = isRun(grp) ? 0 : longOf(o.down || 1, o.togo);
  const e = edgeOf(grp, o.ratings) * EDGE_K, X = IX.snaps;
  const list = (X.full.get(`${grp}|${z}|${l}`) || []).length >= 30 ? X.full.get(`${grp}|${z}|${l}`)
    : (X.zone.get(`${grp}|${z}`) || []).length >= 30 ? X.zone.get(`${grp}|${z}`) : X.group.get(grp) || X.group.get(isRun(grp) ? 'run' : 'pass');
  const i = nearest(list, e, rng), L = lineup(o.play, o.defense);
  const kind = S.k[i], recGoal = S.gl[i], goal = o.goal;
  let y = S.y[i], why = S.w[i];
  // the field: a gain past this goal line is a touchdown; a breakaway that scored from farther out scores from here
  if (why === 'touchdown' && kind !== 'int') { if (zoneOf(recGoal) === 3 || y >= goal - 0.5) y = goal; }
  if (kind !== 'int' && kind !== 'inc' && kind !== 'away' && y >= goal) { y = goal; why = 'touchdown'; }
  else if (why === 'touchdown') why = 'tackle';
  const tackler = S.tk[i] ? man(L, 'D', S.tk[i], S.kn[i], rng).label : null;
  const result = { yards: r1(y), why, tackler: why === 'touchdown' ? null : tackler, t: S.t[i] || 4 };
  let pass = null;
  if (kind !== 'run') {
    const target = S.tr[i] ? man(L, 'O', S.tr[i], S.tn[i], rng) : (kind === 'catch' || kind === 'inc' || kind === 'int' ? man(L, 'O', 'WR', null, rng) : null);
    pass = { throwT: kind === 'sack' || kind === 'scramble' ? -1 : 1, target: target ? { label: target.label, role: target.role } : null };
    if (kind === 'sack') { pass.sacked = true; pass.sacker = { label: man(L, 'D', S.sk[i] || 'DE', null, rng).label }; result.why = 'sack'; result.tackler = pass.sacker.label; }
    else if (kind === 'scramble') pass.tucked = true;
    else if (kind === 'catch') { pass.result = 'caught'; pass.catchAt = { x: S.cx[i] ?? 0, y: Math.min(S.cy[i] ?? y, why === 'touchdown' ? goal : goal - 0.5) }; }
    else if (kind === 'int') {
      pass.result = 'intercepted'; result.why = 'intercepted';
      const by = man(L, 'D', S.pk[i] || 'CB', null, rng); pass.byLabel = by.label; pass.picker = { label: by.label };
      pass.pickAt = { y: Math.min(S.py[i] ?? 10, goal + 9) }; pass.returnYards = S.ry[i] || 0; pass.returnEnd = S.re[i] || null;
    } else { pass.result = 'incomplete'; if (result.why !== 'out') result.why = 'incomplete'; if (kind === 'away') pass.away = true; }
  }
  return { players: L.players, play: L.play, dcall: L.dcall, qb: L.qb, rb: L.rb, result, pass, quick: true };
}

// ------------------------------------------------------------------ one kick
function kick(seed, o) {
  const { K } = index(), rng = makeRng(seed ^ 0x2c1b3c6d), C = G.FootballCoach;
  const pickFrom = (list, near) => {
    if (!list || !list.length) return null;
    if (!near) return list[Math.floor(rng() * list.length)];
    const sorted = list.slice().sort((a, b) => Math.abs(near(a)) - Math.abs(near(b)));
    const top = sorted.slice(0, Math.min(25, sorted.length));
    return top[Math.floor(rng() * top.length)];
  };
  let i, k, res;
  if (o.kind === 'kickoff') {
    i = pickFrom(IX.kicks.get(`kickoff|${o.kick}|${o.call}|${o.from}`) || IX.kicks.get(`kickoff|${o.kick}|${o.call}|35`) || IX.kicks.get(`kickoff|deep|return|35`));
    res = { ballOn: K.b[i], touchback: !!K.tb[i], td: !!K.td[i], safety: !!K.sf[i], possession: K.ps[i] };
  } else if (o.kind === 'punt') {
    i = pickFrom(IX.kicks.get(`punt|${o.call}`) || IX.kicks.get('punt|return'), (j) => K.gl[j] - o.goal);
    const shift = o.goal - K.gl[i];                                   // (the same punt, kicked from this spot)
    let b = K.b[i] != null ? K.b[i] + (K.ps[i] === 'kicking' ? -shift : shift) : null;
    let tb = !!K.tb[i];
    if (b != null && !tb && !K.bl[i] && K.ps[i] !== 'kicking' && b <= 0) { tb = true; b = 20; }
    if (tb) b = 20;
    res = { ballOn: b == null ? null : clamp(Math.round(b), 1, 99), touchback: tb, td: !!K.td[i], safety: !!K.sf[i], possession: K.ps[i] };
  } else {
    // a field goal or an extra point: blocked as often as recorded against this call, made at the coach's odds
    i = pickFrom(IX.kicks.get(`${o.kind}|${o.call}`) || IX.kicks.get(`${o.kind}|safe`) || IX.kicks.get(`${o.kind}|block`), o.kind === 'fg' ? (j) => K.gl[j] - o.goal : null);
    const dist = Math.round(o.goal + 17), chance = C.fgChance({ kicker: o.kicker }, dist);
    const blocked = !!K.bl[i], good = !blocked && rng() < chance;
    const shift = o.goal - (K.gl[i] ?? o.goal);
    res = { ballOn: blocked ? clamp(Math.round(K.b[i] != null ? K.b[i] + shift : o.goal + 7), 1, 99) : null, touchback: false, td: blocked && !!K.td[i], safety: false, possession: null };
    k = { outcome: good ? 'good' : blocked ? 'blocked' : 'miss', good, blocked, miss: !good && !blocked ? (rng() < 0.5 ? 'wide left' : rng() < 0.6 ? 'wide right' : 'short') : null, fgDist: o.kind === 'fg' ? dist : null, result: res };
    return { kick: k, result: { t: K.t[i] || 4 }, quick: true };
  }
  k = { outcome: K.o[i], gross: K.g[i], retYards: K.ry[i], retFrom: K.rf[i] ? 0 : undefined, good: !!K.ok[i], blocked: !!K.bl[i], miss: K.mi[i], fgDist: K.fd[i], result: res };
  return { kick: k, result: { t: K.t[i] || 4 }, quick: true };
}

G.FootballQuick = { snap, kick, index, groupOf, edgeOf, zoneOf, isRun, longOf };
if (typeof module !== 'undefined') module.exports = G.FootballQuick;
})(typeof window !== 'undefined' ? window : globalThis);
