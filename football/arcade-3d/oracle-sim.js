/* better-oracle: one play (singleback inside zone right) vs one defence (dime Cover 2).
 * Every player is authored, none is learned. The two sides look at many options each
 * tenth of a second and pick one, but they commit, so they do not flicker.
 *
 * Runs in node and in a browser. Units: yards, seconds. x across (right is +), y downfield (+).
 */
(function (G) {
'use strict';

const DT = 0.05;
const SIDE = 26.6;
// STAYING IN BOUNDS (7 Oct, the owner: "running out of bounds like that is kind of stupid - they need to start playing the
// scramble drill or something"): 12.7% of pass plays had a receiver past the sideline, up to 9 yd past it - a crosser's path
// ran on across the field and out the far side, a corner kept going past the end line. A route's points are set at least
// OOB_PAD inside the lines, and a man within OOB_TURN of one still heading out turns along it: up the sideline, or, at the end
// line, he settles and works back toward the middle, to where the ball can find him. FIELD_END is the end line of this play.
let FIELD_END = 109, BOUNDS_ON = true;   // (BOUNDS_ON: scrimmage plays only - round-2 tester 9: kicks ran under the last snap's end line and their results depended on the play before)
const OOB_PAD = 1.2, OOB_TURN = 1.5;
const inBoundsPts = (pts) => {
  const out = [];
  for (const [x, y] of pts) { const q = [clamp(x, -(SIDE - OOB_PAD), SIDE - OOB_PAD), Math.min(y, FIELD_END - OOB_PAD)]; const l = out[out.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.3) out.push(q); }
  if (out.length < 2) out.push([out[0][0], out[0][1] + 0.5]);
  return out;
};
// (he turns when the line is closer than he can stop from his speed now: cvx, cvy his velocity, amax how hard he can brake)
function boundWant(x, y, v, speed, cvx = 0, cvy = 0, amax = 6) {
  if (!BOUNDS_ON) return v;
  let [vx, vy] = v; const out = Math.sign(x) || 1, stop = (u) => OOB_TURN + Math.max(0, u) * Math.max(0, u) / (2 * Math.max(1, amax));
  if (SIDE - Math.abs(x) < stop(cvx * out) && vx * out > 0) { vx = -out * 0.15 * speed; if (FIELD_END - y > stop(cvy)) vy = Math.max(vy, 0.75 * speed); }
  if (FIELD_END - y < stop(cvy) && vy > 0) { vy = 0; vx = Math.abs(x) > 4 ? -Math.sign(x) * 0.5 * speed : 0; }
  return [vx, vy];
}
const TAU = 0.22;            // softness of "who gets there first"
const HORIZON = 0.55;        // how far ahead a defender's option is judged

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = (a, b) => Math.sqrt(a * a + b * b);
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1);
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- bodies
const BODY = {
  QB: { vmax: 6.6, amax: +(G.QB_AMAX || 6.0), mass: 1.0, r: 0.42, tack: 0.5 },          // (quick off his spot: he has to escape a rush)
  RB: { vmax: 8.7, amax: 8.2, mass: 0.95, r: 0.42, tack: 0.5 },
  OL: { vmax: 5.5, amax: 5.2, mass: 1.4, r: 0.52, tack: 0.5 },
  FB: { vmax: 7.8, amax: 7.4, mass: 1.2, r: 0.46, tack: 0.5 },
  TE: { vmax: 7.4, amax: 5.6, mass: 1.15, r: 0.46, tack: 0.6 },
  WR: { vmax: +(G.WR_VMAX || 9.35), amax: +(G.WR_AMAX || 7.4), mass: 0.72, r: 0.40, tack: 0.5 },      // (2 Oct: 9.2 and 7.2, slower and less quick than a corner: a receiver could never gain a step on a man mirroring him. As fast and as quick now; 9.45 and 7.6 made press help the quick game)
  DE: { vmax: 7.0, amax: 6.0, mass: 1.35, r: 0.50, tack: 0.88 },
  DT: { vmax: 6.3, amax: 5.4, mass: 1.45, r: 0.52, tack: 0.90 },
  LB: { vmax: 8.2, amax: 6.6, mass: 1.15, r: 0.44, tack: 1.0 },
  CB: { vmax: 9.3, amax: 7.4, mass: 0.74, r: 0.40, tack: 0.86 },
  NB: { vmax: 8.9, amax: 7.1, mass: 0.78, r: 0.40, tack: 0.88 },
  S: { vmax: 8.9, amax: 7.0, mass: 0.82, r: 0.41, tack: 0.94 },
};


// ---------------------------------------------------------------- the playbook
// Everything is written for a play to the RIGHT; a left play is the mirror image (x flipped, L and R names swapped).
const OROLE = { QB: 'QB', RB: 'RB', FB: 'FB', LT: 'OL', LG: 'OL', C: 'OL', RG: 'OL', RT: 'OL', TE: 'TE', Z: 'WR', SL: 'WR', X: 'WR' };
const DROLE = { LDE: 'DE', LDT: 'DT', RDT: 'DT', RDE: 'DE', MIKE: 'LB', LLB: 'LB', RLB: 'LB', NB: 'NB', DM: 'NB', RCB: 'CB', LCB: 'CB', RS: 'S', LS: 'S' };
const SWAP = { LT: 'RT', RT: 'LT', LG: 'RG', RG: 'LG', LDE: 'RDE', RDE: 'LDE', LDT: 'RDT', RDT: 'LDT', RCB: 'LCB', LCB: 'RCB', RS: 'LS', LS: 'RS', LLB: 'RLB', RLB: 'LLB' };
const OL5 = [['LT', -3.6, -0.7], ['LG', -1.8, -0.7], ['C', 0, -0.7], ['RG', 1.8, -0.7], ['RT', 3.6, -0.7]];
const FORMS = {
  single: [['QB', 0, -1.0], ['RB', 0.1, -5.0], ...OL5, ['TE', 5.4, -0.7], ['Z', 18.5, -0.7], ['SL', 11.0, -1.9], ['X', -17.0, -0.7]],
  iform: [['QB', 0, -1.0], ['RB', 0, -6.0], ['FB', 0, -3.6], ...OL5, ['TE', 5.4, -0.7], ['Z', 18.5, -0.7], ['X', -17.0, -0.7]],
  gun: [['QB', 0, -4.5], ['RB', 1.9, -4.5], ...OL5, ['TE', 5.4, -0.7], ['Z', 18.5, -0.7], ['SL', 11.0, -1.9], ['X', -17.0, -0.7]],
};
// aim: the called track. mesh: where the back takes the ball. hand: 'hand' or 'pitch'. hold: seconds the back waits.
// delay: seconds the defence is fooled (a draw looks like a pass). pulls: linemen who leave the line, then block `then`.
// targets: the man a blocker is told to get (a soft instruction, not a leash).
const BASE_PLAYS = {
  'iz-r': { name: 'Inside Zone', form: 'single', aim: { x: 2.9, y: 1.0 }, hand: 'hand' },
  'oz-r': { name: 'Outside Zone', form: 'single', aim: { x: 7.5, y: 0.8 }, mesh: { x: 1.2, y: -2.6 }, hand: 'hand' },
  'pwr-r': { name: 'Power', form: 'iform', aim: { x: 4.3, y: 1.2 }, hand: 'hand', qbTo: [0.4, -2.4],
    pulls: [{ who: 'LG', wps: [[-0.6, -1.7], [2.4, -1.0], [5.0, 0.2]], then: 'RDE' }], targets: { FB: 'MIKE', TE: 'RDT', RT: 'RDT', C: 'LDT' } },
  'ctr-r': { name: 'Counter', form: 'single', aim: { x: 3.6, y: 1.0 }, mesh: { x: -1.4, y: -2.8 }, hand: 'hand', qbTo: [-0.6, -2.4],
    pulls: [{ who: 'LG', wps: [[-0.2, -1.6], [2.8, -0.8], [4.4, 0.6]], then: 'RDE' }], targets: { RT: 'RDT', C: 'LDT', LT: 'LDE' } },
  'iso': { name: 'Iso', form: 'iform', aim: { x: 1.4, y: 1.0 }, hand: 'hand', qbTo: [0.3, -2.4], targets: { FB: 'MIKE' } },
  'dive': { name: 'Dive', form: 'single', aim: { x: 1.3, y: 0.8 }, mesh: { x: 0.8, y: -2.2 }, hand: 'hand', qbTo: [0.3, -2.0], hoT: 0.25, rbY: -4.0 },
  'toss-r': { name: 'Toss Sweep', form: 'single', aim: { x: 9.5, y: 1.5 }, mesh: { x: 4.6, y: -3.4 }, hand: 'pitch', pitchT: 0.42, qbTo: [1.2, -1.7],
    pulls: [{ who: 'LG', wps: [[-0.4, -1.7], [4.4, -1.2], [8.6, 0.6]], then: 'NB' }], targets: { TE: 'RDE', RT: 'RDT' } },
  'draw': { name: 'Draw', form: 'gun', aim: { x: 2.3, y: 1.0 }, mesh: { x: 1.0, y: -4.4 }, hand: 'hand', hold: 0.6, qbTo: null, delay: 0.3 },
};
const PLAYS = {};
for (const [id, pl] of Object.entries(BASE_PLAYS)) {
  PLAYS[id] = { id, flip: false, ...pl };
  if (id !== 'toss-r' && id !== 'draw' && id !== 'iso' && id !== 'dive' && id !== 'ctr-r') PLAYS[id.replace(/-r$/, '-l')] = { id: id.replace(/-r$/, '-l'), flip: true, ...pl, name: pl.name + ' (left)' };
}
PLAYS['iz-l'].name = 'Inside Zone (left)';
PLAYS['ctr-l'] = { id: 'ctr-l', flip: true, ...BASE_PLAYS['ctr-r'], name: 'Counter (left)' };
PLAYS['iz-r'].name = 'Inside Zone (right)';

// The defence: the neural trainer's seven calls (read-lab man.py), in its 4-3 personnel: four down linemen and seven
// coverage men (two corners, two safeties, three linebackers). Where each man lines up and his job; the zone calls then
// line up and drop on the coverage lab's recorded tracks, the man calls by the trainer's man rules (setupDefense).
//   zone  Cover 2 / Cover 3 play the coverage lab's zone (covtracks.js)
//   man   Cover 1 (a free safety deep, a robber), Cover 1 blitz (the robber rushes), Cover 0 (the free safety takes the
//         weak backer's man, that backer and the robber rush: nobody deep)
//   box   short yardage / sell out: Cover 3's zone with the strong safety in the box (short yardage walks the backers up);
//         everyone but the corners and the deep safety reads run first
const FRONT43 = { LDE: [-4.6, 0.9, 'pen'], LDT: [-0.8, 0.9, 'pen'], RDT: [2.8, 0.9, 'pen'], RDE: [6.3, 0.9, 'pen'] };
const D43 = (olb, cb, s) => ({ ...FRONT43, LLB: [-3.4, 4.5, olb], MIKE: [0.5, 4.5, 'lb'], RLB: [3.4, 4.5, olb], LCB: [-18.4, 6.0, cb], RCB: [18.4, 6.0, cb], LS: [-10.2, 13.2, s], RS: [10.2, 13.2, s] });
const DEFENSES = {
  c2: { name: 'Cover 2', zone: 'c2', align: D43('hook', 'flat', 'half') },
  c3: { name: 'Cover 3', zone: 'c3', align: D43('flat3', 'third', 'mid') },
  c1: { name: 'Cover 1 (man)', man: 'c1', align: D43('lb', 'man', 'mid') },
  c1b: { name: 'Cover 1 blitz', man: 'c1b', align: D43('lb', 'man', 'mid') },
  c0: { name: 'Cover 0 (blitz)', man: 'c0', align: D43('lb', 'man', 'mid') },
  sy: { name: 'Short yardage', zone: 'c3', box: 'sy', align: D43('flat3', 'third', 'mid') },
  so: { name: 'Sell out', zone: 'c3', box: 'so', align: D43('flat3', 'third', 'mid') },
};

// ---------------------------------------------------------------- world
// ================================================================ RATINGS
// Each position group has its own rating: quarterback, running backs, receivers (wide receivers and tight ends),
// offensive line, defensive line, linebackers, secondary. A rating is a tier (mediocre 62, standard 75, SEC starter
// 87, elite 99) or a number, and it moves only what that position is made of: an elite defensive end is strong, sheds
// blocks, gets to the QB and tackles; he does not get a receiver's speed or hands. STANDARD is the sim as it was tuned
// (the old values were drawn afresh every play around the same middles; a rated group varies far less play to play).
const PLANT0 = globalThis.PLANT0 === undefined ? 1.25 : +globalThis.PLANT0, PLANT1 = globalThis.PLANT1 === undefined ? 1.5 : +globalThis.PLANT1;
const LAPSE = globalThis.LAPSE === undefined ? 1 : +globalThis.LAPSE, LAPSE_P0 = globalThis.LAPSE_P0 === undefined ? 0.4 : +globalThis.LAPSE_P0, LAPSE_P1 = globalThis.LAPSE_P1 === undefined ? 0.38 : +globalThis.LAPSE_P1;
// ================================================================ THE RUSH: every rusher has his own clock
// The first rush gave one rusher, on a third of the dropbacks, a win somewhere between 0.6 and 1.6 s; on the other two
// thirds nobody ever won, the line stood where it had met, and the QB had the ball as long as he liked. A real pocket
// is four fights that somebody wins sooner or later, and a wall that is being walked back into the QB's lap:
//   HIS CLOCK   each rusher beats his blocker at a time of his own (a few by 2 s, one in eight by 2.5 s, a third by
//               3.5 s for an even matchup; four of them together put the QB under pressure on 40% of his dropbacks by
//               2.5 s and 80% by 3.5 s). Sooner for an end than a tackle, for a better line against a worse one, and
//               with more rushers than the protection wanted; later against a double team (he has to split it) and
//               after a run fake.
//   THE PUSH    while he is blocked he drives his man back (POCKET_PUSH, building from 0.8 s to 2 s): the pocket gets
//               shallower every second, and a QB who holds it has a tackle at his feet.
//   THE QB      feels a blocked man driven to within POCKET_FEEL of him as he feels a free one (he has to move or get
//               rid of it), throws hurried with one that close, and can be dragged down by one who gets a hand on him.
// RUSH_EACH=0 gives the single win back.
const RUSH_EACH = globalThis.RUSH_EACH === undefined ? 1 : +globalThis.RUSH_EACH;
const TE_HANDS = globalThis.TE_HANDS === undefined ? 0.16 : +globalThis.TE_HANDS;
const RG = (k, d) => (globalThis[k] === undefined ? d : +globalThis[k]);
const RUSH_T0 = RG('RUSH_T0', 0.2), RUSH_TAU = RG('RUSH_TAU', 4.0), RUSH_K = RG('RUSH_K', 2.4), RUSH_EDGE = RG('RUSH_EDGE', 0.35);
const RUSH_DOUBLE = RG('RUSH_DOUBLE', 0.7), POCKET_PUSH = RG('POCKET_PUSH', 1.2), POCKET_FEEL = RG('POCKET_FEEL', 2.0), POCKET_SACK = RG('POCKET_SACK', 0.3), POCKET_T0 = RG('POCKET_T0', 0.3), POCKET_T1 = RG('POCKET_T1', 1.2);
function rushClock(W, d, R) {
  const P = W.pass, edge = P.rushEdge || 0, extra = Math.max(0, P.rushExtra || 0);
  const role = d.role === 'DE' ? 0.9 : d.role === 'DT' ? 1.1 : 0.95;                      // (an end has the short corner; a blitzer who is picked up is one more fight)
  const tau = RUSH_TAU * role * clamp(1 - RUSH_EDGE * edge, 0.45, 1.6) * Math.max(0.7, 1 - 0.05 * extra);
  let t = RUSH_T0 + tau * Math.pow(-Math.log(1 - Math.min(R(), 0.9999)), 1 / RUSH_K);
  if (W.playAction && W.commit !== 'pass') {
    t += PA_HOLD;
    // (a bootleg is built on the end to that side chasing the run fake: most of the time he does, and the QB is
    // outside him; when he stays home the QB has him in his face)
    // (the end who does NOT chase it is not fooled and is not held up by a blocker who has gone the other way with
    // the fake: he is waiting where the QB comes out, BOOT_HOME_T. He used to wait on the same slow clock as
    // everyone else, so nobody was ever near a QB on a bootleg: 2-5% sacks against 11-24% on a dropback.)
    if (P.boot && d.role === 'DE' && W.qb && W.qb.drop) { const bx = W.qb.drop.pts[W.qb.drop.pts.length - 1][0]; if (Math.sign(d.x0) === Math.sign(bx)) { if (R() < BOOT_CRASH) { t += 1.2; d.crash = true; } else if (BOOT_HOME_T) { t = Math.min(t, BOOT_HOME_T); d.bootHome = true; } } }
  }
  if (W.commit === 'pass') t = Math.max(0.5, t - SO_RUSH); else if (W.commit === 'run') t += SO_RUSH;
  return t;
}
const BOOT_HOME_T = RG('BOOT_HOME_T', 1.3);
const RUSH_EXTRA = globalThis.RUSH_EXTRA === undefined ? 0.25 : globalThis.RUSH_EXTRA, PA_LB = globalThis.PA_LB === undefined ? 0.42 : +globalThis.PA_LB, PA_HOLD = globalThis.PA_HOLD === undefined ? 0.8 : globalThis.PA_HOLD, BOOT_CRASH = globalThis.BOOT_CRASH === undefined ? 0.7 : +globalThis.BOOT_CRASH, PA_BITE = globalThis.PA_BITE === undefined ? 1.0 : globalThis.PA_BITE, PA_HIT = globalThis.PA_HIT === undefined ? 0.7 : globalThis.PA_HIT, PA_TURN = globalThis.PA_TURN === undefined ? 0.95 : globalThis.PA_TURN;
const RATING_TIERS = [['mediocre', 'Mediocre', 62], ['standard', 'Standard', 75], ['starter', 'SEC starter', 87], ['elite', 'Elite', 99]];
const RATING_GROUPS = [
  { id: 'qb', side: 'O', name: 'Quarterback', keys: ['Arm strength', 'Accuracy', 'Reading the defence', 'Seeing the blitz', 'Anticipation'] },
  { id: 'rb', side: 'O', name: 'Running backs', keys: ['Speed', 'Quickness', 'Power through tackles', 'Elusiveness', 'Vision'] },
  { id: 'wr', side: 'O', name: 'Receivers', keys: ['Speed', 'Quickness out of breaks', 'Hands', 'Strength off the press', 'Tight end blocking'] },
  { id: 'ol', side: 'O', name: 'Offensive line', keys: ['Strength (run blocking)', 'Pass protection', 'Holding blocks', 'Getting to linebackers'] },
  { id: 'dl', side: 'D', name: 'Defensive line', keys: ['Strength', 'Shedding blocks', 'Pass rush', 'Tackling'] },
  { id: 'lb', side: 'D', name: 'Linebackers', keys: ['Pursuit speed', 'Tackling', 'Reading the play', 'Coverage'] },
  { id: 'db', side: 'D', name: 'Secondary', keys: ['Speed', 'Breaking on the ball', 'Ball skills', 'Press', 'Tackling'] },
];
function ratingsOf(r) {
  r = r || {};
  const num = (v, d) => { if (typeof v === 'number' && isFinite(v)) return clamp(v, 40, 99); const t = RATING_TIERS.find((q) => q[0] === v); return t ? t[2] : d; };
  const o = num(r.offense, 75), dd = num(r.defense, 75), out = {};
  for (const g of RATING_GROUPS) out[g.id] = num(r[g.id], g.side === 'O' ? o : dd);
  return out;
}
// a rating as a sim value: `std` at 75, `elite` at 99, the same slope below
const rt = (r, std, elite) => std + (elite - std) * (r - 75) / 24;
// (and one with its own slope below standard: `med` at 62)
const rt3 = (r, med, std, elite) => (r < 75 ? std + (med - std) * (75 - r) / 13 : std + (elite - std) * (r - 75) / 24);
// HOW MUCH A TIER IS WORTH. The ratings sweep (ratings-sweep.js) walked every group up its tiers and found the
// passing game swinging far too hard on the offence's ratings (a QB alone took a pass play from 0.8 yd to 6.9), a
// linebacker's rating doing almost nothing against the run, and a defensive line that cost little when it was poor
// and was unblockable when it was elite. `ablate.js` (one attribute at a time) said where it came from:
//   QB        three physical attributes did all of it: arm (+1.25 yd a play at elite), ball placement (+1.17),
//             accuracy (+0.99). They are narrower now (QB_ARM_E, QB_PLACE_E, ACC_BASE/ACC_SLOPE), a standard passer
//             is on target more than he was, and a weak arm can still throw a bullet (BULLET_ARM was a wall at 0.45).
//             Reading the defence was worth nothing or less: see READ_FAIR.
//   receivers "hands" was worth +1.9: not from drops but from being a man who goes up and gets it over a defender,
//             which switched on at hands 0.75 (standard below, SEC starter above). It is a ramp now (MOSS_*), the
//             room a good pair of hands is worth in traffic is halved (TRAFFIC), and the range is narrower.
//   backers   the rating never touched blocks: every tier was blocked as often, for as long, and shed as few. They
//             have a grade now, like the line (LB_GRADE_E), and tackling skill works on what makes a tackle miss (the
//             angle, the juke) instead of on odds that were already at their ceiling (wrapSk).
//   the line  grade has its own slope on each side of standard (DL_GRADE_M, DL_GRADE_E): less at the top, more at
//             the bottom; and a lineman being driven off the ball frees his second blocker for the backer at once
//             (COMBO_DRIVEN), so a poor line is no longer bailed out by backers nobody has blocked.
// The aim: one tier of QB is about a fifth to a quarter of the passing game, one tier of receivers about 15%.
const QB_ARM_E = RG('QB_ARM_E', 0.72), QB_PLACE_E = RG('QB_PLACE_E', 0.65), QB_JUDGE_E = RG('QB_JUDGE_E', 0.22), QB_ANTICIP_E = RG('QB_ANTICIP_E', 0.25), QB_LOW = RG('QB_LOW', 1.0);
// (QB_LOW scales how fast a QB's physical tools fall off below standard; 1 is the same slope as above it)
const rtl = (r, std, elite) => (r < 75 ? std + QB_LOW * (elite - std) * (r - 75) / 24 : rt(r, std, elite));
const WR_HANDS_M = RG('WR_HANDS_M', 0.515), WR_HANDS_E = RG('WR_HANDS_E', 0.80), WR_CRAFT_E = RG('WR_CRAFT_E', 0.72), WR_SPEED_E = RG('WR_SPEED_E', 1.025), WR_QUICK_E = RG('WR_QUICK_E', 1.06);      // (speed and quickness were +1.8% and +4% at elite)
const LB_GRADE_E = RG('LB_GRADE_E', 1.30), LB_WRAP = RG('LB_WRAP', 1), DL_GRADE_M = RG('DL_GRADE_M', 0.82), DL_GRADE_E = RG('DL_GRADE_E', 1.20);
function applyRatings(W, R) {
  const T = W.rt = ratingsOf(W.opts.ratings), J = (a) => (R() * 2 - 1) * a, P = W.pass;
  // ---- quarterback: his arm, his accuracy, his reads (never his legs)
  if (P) {
    P.arm = clamp(rtl(T.qb, 0.60, QB_ARM_E) + J(0.06), 0.1, 1); P.acc = clamp(rtl(T.qb, 0.65, 1.0) + J(0.06), 0.1, 1);
    P.read = clamp(rt(T.qb, 0.60, 0.95), 0.1, 1); P.hotSkill = clamp(rt(T.qb, 0.75, 0.98), 0.2, 1);
    P.eyeAmp = clamp(rt(T.qb, 1.0, 0.45), 0.3, 1.8); P.anticip = clamp(rt(T.qb, 0.25, QB_ANTICIP_E), 0.05, 0.5); P.judge = clamp(rt(T.qb, 0.34, QB_JUDGE_E), 0.15, 0.5);
    P.bar = QB_OPEN + rt(T.qb, 0.6, -0.4) + J(0.5);      // (only the old first-open QB reads this; the draw stays so every play keeps its dice)
    P.place = clamp(rtl(T.qb, 0.5, QB_PLACE_E), -0.3, 1.2);
    P.vision = clamp(rt(T.qb, 0.5, 1.0), 0, 1);                                   // (where he can put it: see placeSpots)
    P.feel = clamp(rt(T.qb, 0.24, 0.14), 0.1, 0.4); P.poise = clamp(rt(T.qb, 0.55, 0.85), 0.2, 0.95);      // how long before he feels a rusher who has just come free            // ball placement: he throws a covered man open, away from the defender
  }
  for (const p of W.off) {
    if (p.role === 'RB' || p.role === 'FB') {            // backs: speed, quickness, hands a little
      p.vmax *= rt(T.rb, 1, 1.04); p.amax *= rt(T.rb, 1, 1.10); if (p.hands !== undefined) p.hands = clamp(rt(T.rb, 0.60, 0.82) + J(0.12), 0.2, 1);
      p.craft = clamp(rt(T.rb, 0.36, 0.62), 0, 1);
    } else if (p.role === 'WR' || p.role === 'TE') {     // receivers: speed, quickness, hands
      // (a tight end is a blocker who catches: his hands are a clear step below a receiver's)
      p.vmax *= rt(T.wr, 1, WR_SPEED_E); p.amax *= rt(T.wr, 1, WR_QUICK_E); if (p.hands !== undefined) p.hands = clamp(rt3(T.wr, WR_HANDS_M, 0.65, WR_HANDS_E) - (p.role === 'TE' ? TE_HANDS : 0) + J(0.10), 0.2, 1);
      p.str = clamp(rt(T.wr, 0.5, 0.9) + (p.role === 'TE' ? 0.1 : 0) + J(0.12), 0, 1);          // strength off the line: how fast he gets off a press
      p.craft = clamp(rt(T.wr, 0.50, WR_CRAFT_E) - (p.role === 'TE' ? 0.10 : 0), 0, 1);                // how well he hides and sells his route
    }
  }
  // the back as a runner: power through a tackle, the juke, how fast he sees the hole
  W.tune.power = clamp(rt(T.rb, 1.05, 1.65) + J(0.25), 0.4, 2.0); W.tune.juke = clamp(rt(T.rb, 0.85, 1.55) + J(0.30), 0.2, 2.0);
  W.tune.lag = Math.round(clamp(rt(T.rb, 2.0, 1.0) + J(0.7), 1, 3));
  // ---- the blocks: every blocker's strength (a back's and a receiver's block follow their own groups, at half weight)
  for (const b of W.blockers) {
    const g = b.role === 'OL' ? T.ol : b.role === 'TE' ? (T.wr + 75) / 2 : b.role === 'WR' ? (T.wr + 75) / 2 : (T.rb + 75) / 2;
    b.grade = clamp(rt(g, 0.97, 1.27) + J(0.15), 0.5, 1.6);
  }
  // ---- defence
  for (const d of W.defs) {
    if (isDL(d)) {                                       // strength, shedding, tackling; a step of speed
      d.grade = clamp(rt3(T.dl, DL_GRADE_M, 1.035, DL_GRADE_E) + J(0.16), 0.5, 1.7); d.tack *= rt(T.dl, 1, 1.07); d.vmax *= rt(T.dl, 1, 1.015);
    } else if (d.role === 'LB') {                        // pursuit, tackling, the read, coverage
      d.vmax *= rt(T.lb, 1, 1.035); d.amax *= rt(T.lb, 1, 1.06); d.tack *= rt(T.lb, 1, 1.07); d.r0 += rt(T.lb, 0, -0.10);
      d.grade = rt(T.lb, 1, LB_GRADE_E); d.wrapSk = LB_WRAP * rt(T.lb, 0, 1);      // taking on and shedding a block; breaking down for the tackle
      d.cov = rt(T.lb, 1, 0.75); d.ball = rt(T.lb, 1, 1.4); d.pressSk = clamp(rt(T.lb, 0.38, 0.65) + J(0.10), 0, 1);
      d.cvr = clamp(rt(T.lb, 0.42, 0.90), 0, 1); d.plant = PLANT0 + PLANT1 * d.cvr; d.hitP = rt(T.lb, 1, 1.2);
    } else {                                             // corners and safeties: speed, the break on the ball, ball skills
      d.vmax *= rt(T.db, 1, 1.035); d.amax *= rt(T.db, 1, 1.08); d.tack *= rt(T.db, 1, 1.06);
      d.cov = rt(T.db, 1, 0.70); d.ball = rt(T.db, 1, 1.6); d.pressSk = clamp(rt(T.db, 0.5, 0.85) + J(0.10), 0, 1);
      d.cvr = clamp(rt(T.db, 0.50, 0.96), 0, 1); d.plant = PLANT0 + PLANT1 * d.cvr; d.hitP = rt(T.db, 1, 1.35);
    }
  }
  // pass rush against pass protection: how often a rusher wins his block this dropback, and how soon
  if (P) {
    // (and numbers: every rusher past four is another one-on-one somebody can lose, sooner)
    const edge = (T.dl - T.ol) / 24, extra = W.defs.filter(isRusher).length - 4;
    P.win = R() < clamp(SCR_WIN * (1 + 0.6 * edge) * (1 + RUSH_EXTRA * extra), 0.05, 0.9); P.broken = R() < clamp(SCR_SHARE * (1 + 0.8 * edge), 0, 0.3);
    if (P.broken) P.win = true;
    const lo = SCR_WIN_FROM, hi = Math.max(SCR_WIN_FROM + 0.3, SCR_WIN_TO - 0.25 * clamp(edge, -1, 1) - 0.12 * Math.max(0, extra));
    P.winAt = P.broken ? lo + R() * ((lo + hi) / 2 - lo) : lo + R() * (hi - lo);
    // (a run fake holds the rush: the front plays the run first, so its wins come later and a little less often.
    // Without this a tackle who won at 0.8 s met the QB two yards behind the line in the middle of his fake.)
    if (W.playAction) { const lost = R() < 0.2; if (W.commit !== 'pass') { P.winAt += PA_HOLD; if (P.win && !P.broken && lost) P.win = false; } }
    // (sold out for the pass the rush comes at the snap; sold out for the run the line plays the run first)
    if (W.commit === 'pass') P.winAt = Math.max(0.5, P.winAt - SO_RUSH); else if (W.commit === 'run') P.winAt += SO_RUSH;
    if (RUSH_EACH) {
      // EVERY RUSHER HAS HIS OWN CLOCK (see rushClock). The old single win, when there was one, is the first of them.
      P.rushEdge = edge; P.rushExtra = extra;
      const brokenAt = P.broken ? P.winAt : null;
      const rs = W.defs.filter(isRusher);
      for (const d of rs) d.winT = rushClock(W, d, R);
      if (brokenAt !== null && rs.length) rs[Math.floor(R() * rs.length)].winT = brokenAt;
      P.winAt = rs.length ? Math.min(...rs.map((d) => d.winT)) : 99; P.win = P.winAt < 3.2;
    }
  }
  // ---- LAPSES. Coverage this good needs a way to fail: on any snap each coverage man may have a bad one. He is late
  // (eyes in the backfield: his drop and his break on the ball start late) or he bites (he plays what he sees, not
  // what the route is going to be, and overruns the break). How often is his coverage rating: an elite man about one
  // snap in thirty, a standard one about one in five, a poor one nearly one in three. (Their own random stream.)
  const R2 = mulberry32((((W.seed * 7919 + 101) ^ (W.mix || 0)) ^ 0x9e3779b9) >>> 0);       // (the play's own stream is left as it was)
  for (const d of W.defs) {
    if (isDL(d) || d.cvr === undefined) continue;
    const a = R2(), b = R2(), c = R2();
    d.lean = R2();                                         // (a deep-half safety: how far he squeezes the inside vertical this snap)
    if (LAPSE && a < clamp(LAPSE_P0 - LAPSE_P1 * d.cvr, 0.02, 0.5)) d.lapse = b < 0.5 ? { k: 'late', by: 0.6 + 0.6 * c } : { k: 'bite', by: 0.35 + 0.35 * c };
  }
}

// ================================================================ HOW THE CALL IS PLAYED: two settings on any call
// Chosen with the defensive call, independent of each other (press and sell out the run is a combination):
//   TECHNIQUE  normal    as the call lines up
//              press     every corner lines up on a receiver at the line and jams him (zone corners too: they jam,
//                        then get to their zone). The quick throw and the timing are taken away; a corner who loses
//                        at the line is behind his man with the deep ball open over him
//              cushion   corners and safeties line up deeper and stay on top with more room: the deep ball is very
//                        hard, and everything short in front of them is conceded (nobody drives on it)
//   COMMITMENT normal    read, then react
//              run       sell out for the run: backers and box safeties walk up and shoot their gaps at the snap. A
//                        run meets them in the backfield; on a pass they are at the line when they find out, and
//                        late into their coverage (later still on play action)
//              pass      sell out for the pass: they drop at the snap, never bite on play action, and the rush comes
//                        at once. On a run nobody comes downhill until the back has the ball
const TECHS = [['normal', 'Normal'], ['press', 'Press'], ['cushion', 'Cushion']];
// QB SPY (a third setting on any call): one defender gives up his rush or his coverage and watches the QB. He sits a
// few yards past the line in front of him, slides with him, and goes the moment the QB leaves the pocket. Who it is
// is chosen with the call: a linebacker (the cost is a man out of the coverage) or an end (the cost is a rusher).
// A front that has no such man gives the job to the nearest thing it has (a Dime has one backer: he is the Mike, the
// Will and the Sam).
const SPIES = [['none', 'No spy'], ['mike', 'Mike'], ['will', 'Will'], ['sam', 'Sam'], ['de_l', 'Left end'], ['de_r', 'Right end']];
// HOW THE QB USES HIS LEGS (a setting on the offence):
//   low       a pocket passer. He leaves only when a rusher makes him, looks to throw, and with nothing there he
//             throws it away. He runs only when the field in front of him is empty.
//   normal    he leaves under pressure, or when everyone is covered and he is out of reads, keeps his eyes down the
//             field, and takes the run when it is plainly there: he looks at the ground in front of him the way a
//             back does (runner vision) and goes when it is worth a first-down's worth of grass.
//   frequent  a runner who can throw. He gets through one read, and if the ground is there he is gone; he holds the
//             ball less, feels the rush sooner, and once he is out he would rather run than throw to a covered man.
//             He is also the fastest of the three (speed below): the setting is the player as well as the habit.
// speed (yd/s), feel (x the distance at which a rusher moves him), leave (0 duress only, 1 also when all are covered,
// 2 also early), pocketRun/pocketRunT (the gain past the line he needs to run from the pocket, and not before this),
// runGain (the gain he needs once he is out; his eye is cautious by about three yards, it gives every defender
// the perfect angle, so -0.5 is a run that gains three or four), runOpen (a receiver this open is thrown to instead), away (s outside
// the tackles with nothing before he throws it away), hold (s before he gives up on the pocket), elude (how often
// a rusher who has a hand on him comes away with nothing: he ducks under it, spins out, and is gone), dump (the
// pocket passer: how often, with a man he can see about to have him, he gets it out at a receiver's feet).
const SCRAMBLES = [['low', 'Low'], ['normal', 'Normal'], ['frequent', 'Frequent']];
const SCR_STYLE = {
  low: { speed: 6.6, amax: 6.0, feel: 1.0, leave: 0, pocketRun: 99, pocketRunT: 99, runGain: 2.0, runOpen: 0.5, away: 0.4, hold: 3.5, elude: 0.2, dump: 0.75 },
  normal: { speed: 7.1, amax: 6.6, feel: 1.0, leave: 1, pocketRun: 0.5, pocketRunT: 2.2, runGain: -1.0, runOpen: 2.0, away: 1.2, hold: 3.5, elude: 0.45 },
  frequent: { speed: 8.0, amax: 7.4, feel: 1.25, leave: 2, pocketRun: -0.5, pocketRunT: 1.5, runGain: -1.5, runOpen: 3.5, away: 2.0, hold: 2.6, elude: 0.62 },
};
const COMMITS = [['normal', 'Normal'], ['run', 'Sell out: run'], ['pass', 'Sell out: pass']];
// THE DEFENSIVE LINE (another setting on any call): how the men on the line of scrimmage line up.
//   normal   as the call lines up
//   spread   the ends widen LINE_SPREAD_E yards and the tackles LINE_SPREAD_T: the edge is set wider than the play
//            is drawn to block it, so a run to the outside is strung out. There is more grass between them, so a
//            run up the middle has a bigger hole.
//   pinch    everybody tightens down (LINE_PINCH_E, LINE_PINCH_T) and slants to the inside at the snap
//            (LINE_SLANT): the inside gaps are full of bodies, and the edge is short, so the ball gets outside.
// The offence sees it: the blocks are handed out after the front has lined up, so the line blocks the men where they
// are. What it cannot do is move its own men: a tackle still has to get to an end who is a yard wider than he was.
const LINES = [['normal', 'Normal'], ['spread', 'Spread'], ['pinch', 'Pinch']];
const LINE_SPREAD_E = MG0('LINE_SPREAD_E', 1.2), LINE_SPREAD_T = MG0('LINE_SPREAD_T', 0.6), LINE_PINCH_E = MG0('LINE_PINCH_E', 0.9), LINE_PINCH_T = MG0('LINE_PINCH_T', 0.6), LINE_SLANT = MG0('LINE_SLANT', 0.6), LINE_ANCHOR = MG0('LINE_ANCHOR', 0.5);
const CUSH_CB = MG0('CUSH_CB', 2.5), CUSH_S = MG0('CUSH_S', 2.0), CUSH_TOP = MG0('CUSH_TOP', 1.6), CUSH_UNDER = MG0('CUSH_UNDER', 2.0);
const SO_KEEP = MG0('SO_KEEP', 1), SO_RUN_UP = MG0('SO_RUN_UP', 0),      // (SO_RUN_UP 1.8 until 3 Oct night: walking the backers up put them in the blockers' way, and a sell-out gave up more on the ground; they read the run at the snap and shoot from their depth now)
 SO_RUN_LATE = MG0('SO_RUN_LATE', 0.12), SO_PASS_WAIT = MG0('SO_PASS_WAIT', 0), SO_RUSH = MG0('SO_RUSH', 0.18), SO_SHOOT = MG0('SO_SHOOT', 0.8), SO_DEPTH = MG0('SO_DEPTH', 1.0), SO_PLUG = MG0('SO_PLUG', 1.4), SO_RUN_PA = MG0('SO_RUN_PA', 0.3);
function MG0(k, d) { return globalThis[k] === undefined ? d : +globalThis[k]; }
// the men a sell-out moves: backers and the safeties who are not a deep zone (not a corner, not a lineman, not a rusher)
function boxMan(d) { return !isDL(d) && d.role !== 'CB' && !(d.role === 'S' && (d.deep || d.free || d.y0 > 9.5)) && d.job !== 'blitz' && d.job !== 'pen'; }
function techAlign(W) {
  const place = (d, x, y) => { d.x += x - d.x0; d.y += y - d.y0; d.x0 = x; d.y0 = y; d.tx = d.x; d.ty = d.y; if (d.trk) { const t0 = trackAt(d, 0); d.aoff = { x: x - t0.x, y: y - t0.y }; } };
  if (W.line !== 'normal') {
    // (the men on the line: the down linemen and any backer walked up beside them. The ones over the guards and the
    // centre are "tackles", the ones outside them "ends"; a nose over the ball stays where he is.)
    for (const d of W.defs) {
      if (!(isDL(d) || ((d.job === 'blitz' || d.job === 'pen') && d.y0 < 2.5))) continue;
      const a = Math.abs(d.x0), sg = Math.sign(d.x0) || 1, end = d.role === 'DE' || a > 3.2;
      if (a < 0.4) continue;
      const to = W.line === 'spread' ? a + (end ? LINE_SPREAD_E : LINE_SPREAD_T) : Math.max(end ? 1.6 : 0.5, a - (end ? LINE_PINCH_E : LINE_PINCH_T));
      place(d, sg * to, d.y0);
      if (d.gapX !== undefined) d.gapX = clamp(d.x0, -3.5, 3.5);
    }
  }
  if (W.tech === 'press') {
    const taken = new Set(W.defs.filter((d) => d.press).map((d) => d.press.m || d.manP));
    for (const d of W.defs.filter((q) => q.role === 'CB' && !q.press && q.job !== 'man' && q.job !== 'blitz' && q.job !== 'pen').sort((a, b) => Math.abs(b.x0) - Math.abs(a.x0))) {
      const m = W.off.filter((q) => (q.role === 'WR' || q.role === 'TE') && q.y0 >= -1.6 && !taken.has(q) && Math.abs(q.x0 - d.x0) < 5.5).sort((a, b) => Math.abs(a.x0 - d.x0) - Math.abs(b.x0 - d.x0))[0];
      if (!m) continue;
      taken.add(m);
      const inside = -Math.sign(m.x0 || 1);
      place(d, m.x0 + inside * 0.4, m.y0 + 1.1);
      d.press = { st: 'set', inside, m, zone: true };
    }
  }
  if (W.tech === 'cushion') {
    for (const d of W.defs) {
      if (isDL(d) || d.role === 'LB' || d.job === 'blitz' || d.job === 'pen') continue;
      d.cush = 1;
      if (d.y0 < 16) place(d, d.x0, d.y0 + (d.role === 'CB' ? CUSH_CB : CUSH_S));
    }
  }
  if (W.commit === 'run') {
    // each of them has a gap to shoot: the nearest one nobody else has (A, B, C, D on his side of the ball)
    const gaps = [-4.2, -3.0, -1.8, -0.6, 0.6, 1.8, 3.0, 4.2], used = new Set();
    // (SO_KEEP, 3 Oct night: a sell-out keeps a man back to fill - the deepest of them comes downhill reading, he does
    // not shoot a gap - and a call that is already sending blitzers does not shoot any more men. With every backer in
    // the line, against a blitz or a goal-line or Bear front, nobody was left behind it: a run that got through went
    // the distance, and selling out gave up more on the ground than playing it straight on 16 of 42 calls.)
    const box = W.defs.filter(boxMan).sort((a, b) => a.y0 - b.y0), blitzing = SO_KEEP && W.defs.some((d) => d.job === 'blitz');
    const keep = SO_KEEP && box.length ? box[box.length - 1] : null;
    for (const d of box) {
      if (d.y0 > 3.2) place(d, d.x0, Math.max(3.2, d.y0 - SO_RUN_UP));
      if (d === keep || blitzing) continue;
      const g = gaps.filter((x) => !used.has(x)).sort((a, b) => Math.abs(a - d.x0) - Math.abs(b - d.x0))[0];
      if (g !== undefined && Math.abs(g - d.x0) < 5) { used.add(g); d.shootX = g; }
    }
  }
}

function createWorld(seed, opts) {
  opts = opts || {};
  // every play and call gets its own afternoon from a seed (before, seed 1 drew the same pressure and breakdown for every play)
  let mix = 2166136261; for (const ch of String(opts.play || '') + '|' + String(opts.defense || '')) mix = Math.imul(mix ^ ch.charCodeAt(0), 16777619) >>> 0;
  const R = mulberry32(((seed * 9973 + 17) ^ mix) >>> 0);
  const J = (a) => (R() * 2 - 1) * a;
  const W = {
    seed, R, t: 0, tick: 0, players: [], engs: [], events: [], frames: [], dbg: [], hist: [],
    phase: 'pre', handoffT: -1, dead: false, deadT: 0, result: null,
    lane: { theta: 0.42, th1: 0.42, s1: 0, th2: 0.42, since: 0, locked: 0, pts: null }, laneFan: null, cache: null, cutCount: 0,
    opts, mix,
  };
  W.tech = TECHS.some((q) => q[0] === opts.tech) ? opts.tech : 'normal';
  W.commit = COMMITS.some((q) => q[0] === opts.commit) ? opts.commit : 'normal';
  W.line = LINES.some((q) => q[0] === opts.line) ? opts.line : 'normal';
  W.scr = SCR_STYLE[opts.scramble] ? opts.scramble : 'normal'; W.scrS = Object.assign({}, SCR_STYLE[W.scr]);
  for (const k of Object.keys(W.scrS)) { const g = globalThis['SCR_' + W.scr.toUpperCase() + '_' + k.toUpperCase()]; if (g !== undefined) W.scrS[k] = +g; }      // (for the tools)
  W.spyCall = SPIES.some((q) => q[0] === opts.spy) ? opts.spy : 'none';
  W.backSpyCall = !!opts.backSpy;
  function add(side, role, label, x, y, extra) {
    const b = BODY[role];
    const p = Object.assign({
      id: W.players.length, side, role, label, x: x + J(0.12), y: y + J(0.12), vx: 0, vy: 0,
      fx: 0, fy: side === 'O' ? 1 : -1, vmax: b.vmax * (1 + J(0.02)), amax: b.amax, mass: b.mass,
      r: b.r, tack: b.tack, engs: [], wantV: [0, 0], stun: 0, stunF: 1, tkCool: 0, diveT: 0, assign: -1,
      plan: null, planT: 0, cRun: 0, r0: J(0.06), x0: x, y0: y, tx: x, ty: y, engA: 0, down: false,
    }, extra || {});
    W.players.push(p);
    return p;
  }
  const play = PLAYS[opts.play || 'iz-r'] || PLAYS['iz-r'], dcall = DEFENSES[opts.defense || 'c2'] || DEFENSES.c2;
  FIELD_END = (opts.goal || 99) + 10; BOUNDS_ON = true;
  const fl = play.flip ? -1 : 1, nm = (l) => (play.flip && SWAP[l] ? SWAP[l] : l);
  W.play = play; W.dcall = dcall; W.fl = fl;
  W.aim = { x: play.aim.x * fl, y: play.aim.y };
  W.targets = {}; for (const [k, v] of Object.entries(play.targets || {})) W.targets[nm(k)] = nm(v);
  // offence
  if (play.pass) buildPassPlay(W, play, add, J, R, fl);
  else if (play.run) buildRunPlay(W, play, add, J, fl);
  else for (const [label, x, y] of FORMS[play.form]) {
    const p = add('O', OROLE[label], nm(label), x * fl, (label === 'RB' && play.rbY !== undefined ? play.rbY : y) + (label === 'RB' ? J(0.3) : 0));
    if (label === 'QB') W.qb = p; if (label === 'RB') W.rb = p; if (label === 'FB') W.fb = p;
  }
  // defence: one of the game's defensive plays (lined up and moved by the coverage lab's recording) or a trainer call
  const labL = dcall.lab ? labLook(W) : null;
  if (labL) buildLabDefense(W, labL, add);
  else for (const [label, [x, y, job, ex]] of Object.entries(dcall.align || DEFENSES.c2.align)) {
    const p = add('D', DROLE[label], nm(label), x * fl, y + (y > 3 ? J(y > 10 ? 0.6 : 0.3) : 0), { job, ex: ex || null });
    if (ex && ex.gap !== undefined) p.gapX = ex.gap * fl;
  }
  W.off = W.players.filter((p) => p.side === 'O');
  W.defs = W.players.filter((p) => p.side === 'D');
  W.dl = W.defs.filter((p) => p.role === 'DE' || p.role === 'DT');
  W.blockers = W.off.filter((p) => p !== W.qb && p !== W.rb);
  if (play.pass) W.blockers = W.off.filter((p) => p !== W.qb && (p.role === 'OL' || p.pjob !== 'ROUTE'));
  for (const pl of play.pulls || []) {
    const b = W.off.find((q) => q.label === nm(pl.who));
    if (b) b.pull = { wps: pl.wps.map(([x, y]) => [x * fl, y]), i: 0 };
  }
  if (play.pass) pocketSetup(W);
  if (play.src && !labL) alignFront(W);
  if (labL) setupLabDefense(W); else setupDefense(W);
  shortFieldAlign(W);
  if (dcall.st) stDefense(W);                              // (a special-teams call: see FAKES)
  if (play.fake) W.isFake = true;
  techAlign(W);
  // the receiver blocks the man who is covering him
  for (const d of W.defs) if (d.manP && d.manP.role === 'WR' && W.targets[d.manP.label] === undefined) W.targets[d.manP.label] = d.label;
  W.ball = { x: W.qb.x, y: W.qb.y, carrier: W.qb.id };
  for (const d of W.defs) d.r0 = J(0.11);
  for (const d of W.defs) d.gambleOdds = 0.03 + R() * 0.12;            // how often this man jumps a route instead of playing his zone
  // every run is a different afternoon: a patient or bouncy back, blockers who win or lose their man
  const U = (a, b) => a + R() * (b - a);
  W.tune = Object.assign({ prior: U(1.0, 2.6), press: U(4.4, 6.6), margin: U(0.5, 0.9), juke: U(0.3, 1.4), power: U(0.6, 1.5), lag: 1 + Math.floor(R() * 3) }, opts.tune || {});
  for (const b of W.blockers) b.grade = U(0.72, 1.22);
  if (play.run) runAssign(W);
  // the end man on the line of scrimmage on each side owns the edge
  for (const sd of [-1, 1]) {
    const wide = Math.max(...W.off.filter((q) => q.role === 'OL' || (q.role === 'TE' && q.y0 > -1.6 && Math.abs(q.x0) < 8)).map((q) => q.x0 * sd)) + 4.5;
    const e = W.defs.filter((d) => (isDL(d) || (d.role === 'LB' && d.y0 < 3.4)) && d.x0 * sd > 0.5 && d.x0 * sd < wide).sort((a, b) => b.x0 * sd - a.x0 * sd)[0];
    if (e) e.edge = sd;
    // and behind him the force man: the nearest second-level defender outside the box on that side (an outside
    // backer, a rolled-up safety, a slot corner, a Cover 2 corner). A corner locked on a wide receiver is not one.
    // Somebody always has it: with nobody out there, the play-side backer or slot man scrapes over the top to it (in
    // man too: the run is his first job), and failing him the safety on that side comes down.
    const lockedWide = (d) => d.role === 'CB' && d.job === 'man' && Math.abs(d.x0) > wide + 6;
    const near = (list) => list.sort((a, b) => hyp(a.x0 * sd - (wide + 1), a.y0 - 3) - hyp(b.x0 * sd - (wide + 1), b.y0 - 3))[0];
    const cand = W.defs.filter((d) => d !== e && !isDL(d) && !d.edge && !lockedWide(d) && d.job !== 'blitz');
    const f = near(cand.filter((d) => d.x0 * sd > wide - 3.5 && d.y0 < 7.5)) || near(cand.filter((d) => d.x0 * sd > 0.5 && d.y0 < 7.5))
      || near(cand.filter((d) => d.x0 * sd > -2 && d.y0 < 15));
    if (f) { f.edge = sd; f.force = true; }
  }
  W.boxHalf = Math.max(...W.off.filter((q) => q.role === 'OL').map((q) => Math.abs(q.x0)), 2.4) + 0.5;     // the tackle box
  for (const d of W.dl) d.grade = U(0.75, 1.32);
  applyRatings(W, R);
  if (W.isFake) fakePersonnel(W);
  if (play.pass) { W.qb.vmax *= W.scrS.speed / BODY.QB.vmax; W.qb.amax = Math.max(W.qb.amax, W.scrS.amax); }      // (his legs: the scramble setting)
  if (opts.tune) Object.assign(W.tune, opts.tune);
  if (opts.tweak) opts.tweak(W);      // (ablate.js: one attribute changed before the snap)
  if (play.pass && QB_REAL) qbPreSnap(W);
  return W;
}

function snap(W) {
  const a = new Float32Array(W.players.length * 4);
  for (const p of W.players) { const i = p.id * 4; a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.vx; a[i + 3] = p.vy; }
  W.hist.push(a);
}
function seen(W, p, lag) {
  const h = W.hist[Math.max(0, W.hist.length - 1 - lag)]; const i = p.id * 4;
  return { x: h[i], y: h[i + 1], vx: h[i + 2], vy: h[i + 3] };
}

// ---------------------------------------------------------------- the running back
const LANES = []; for (let a = -82.5; a <= 82.5; a += 7.5) LANES.push(a * Math.PI / 180);
const BENDS1 = [-85, -70, -50, -30, 30, 50, 70, 85].map((a) => a * Math.PI / 180);
const BENDS2 = [-25, 0, 25].map((a) => a * Math.PI / 180);
const RET_REACH = MG0('RET_REACH', 32), RET_CUTS = [2, 4, 6, 9, 13];

function laneAim(W) {
  const rb = W.rb;
  if (W.phase === 'run' && W.lane.pts) {
    const p = W.lane.pts[Math.min(6, W.lane.pts.length - 1)];
    return { x: p[0], y: p[1] };
  }
  return { x: W.aim.x, y: W.aim.y + 1.0 };
}

// how long a defender is out of the play: blocked, or about to be
function blockDelay(W, d) {
  if (d.engs.length) return 1.3 + (d.engs.length > 1 ? 0.6 : 0);
  for (const b of W.blockers) {
    if (b.assign === d.id && !b.engs.length) {
      const dd = hyp(b.x - d.x, b.y - d.y);
      if (dd < 3.2) return 0.75;
    }
  }
  return 0;
}

// Walk one path (run th1 for s1 yards, plant, then run th2) and ask at every yard: could anyone get there first?
function pathEval(ctx, th1, s1, th2) {
  const { me, spd, hx, hy, ds, mates } = ctx;
  let x = me.x, y = me.y, th = th1, surv = 1, ey = 0, bent = false, pS = me.y >= ctx.sticks ? 1 : 0;
  const dx0 = Math.sin(th1), dy0 = Math.cos(th1);
  const ang = Math.acos(clamp(hx * dx0 + hy * dy0, -1, 1));
  let tbase = (spd > 1.5 ? (ang / Math.PI) * 0.55 * clamp(spd / 8.5, 0, 1) : 0)
    + Math.max(0, (8.0 - Math.max(0, me.vx * dx0 + me.vy * dy0)) / 7.5) * 0.5;
  const pts = [[x, y]];
  for (let s = 1; s <= (ctx.reach || 20); s++) {
    if (!bent && s1 > 0 && s > s1) { bent = true; th = th2; tbase += 0.10 + 0.30 * (Math.abs(th2 - th1) / Math.PI); }
    x += Math.sin(th); y += Math.cos(th);
    if (Math.abs(x) > 25.6) break;
    pts.push([x, y]);
    const tR = tbase + s / (ctx.v || 8.1);
    let risk = 0;
    for (const o of ds) {
      const d = o.d;
      const pxj = o.s.x + o.s.vx * 0.2, pyj = o.s.y + o.s.vy * 0.2;
      const dj = hyp(pxj - x, pyj - y);
      let tj = 0.1 + Math.max(0, dj - 0.75) / (d.vmax * 0.97) + o.dl;
      const sj = hyp(o.s.vx, o.s.vy);
      if (sj > 1.5) { const c = ((x - pxj) * o.s.vx + (y - pyj) * o.s.vy) / (Math.max(dj, 0.1) * sj); tj += 0.3 * (1 - c) * 0.5 * (sj / d.vmax); }
      let rj = (1 / (1 + Math.exp(-(tR - tj + 0.05) / 0.12))) * d.tack;
      if (d.engs.length) rj = dj < 1.9 ? 0.5 * d.tack * (1 - Math.max(0, dj - 1.2) / 0.7) : 0;     // a blocked man can still grab an arm
      if (rj > risk) risk = rj;
    }
    for (const m of mates) if (s > 0.8 && hyp(m.x - x, m.y - y) < m.r + 0.45) { risk = Math.max(risk, 0.9); }   // teammates are walls too
    surv *= Math.pow(1 - Math.min(risk, 0.995), 0.8);
    ey += surv * Math.cos(th);
    if (!pS && y >= ctx.sticks) pS = surv;                  // (his chance of still being up when he crosses the line to gain)
    if (surv < 0.02) break;
  }
  return { th1, s1, th2, ey, surv, pts, pS };
}

function evalPaths(W) {
  const rb = W.rb, L = W.lane;
  const me = seen(W, rb, 0);
  const spd = hyp(me.vx, me.vy);
  const ctx = {
    me, spd, hx: spd > 1.5 ? me.vx / spd : 0, hy: spd > 1.5 ? me.vy / spd : 1,
    ds: W.defs.map((d) => ({ d, s: seen(W, d, W.tune.lag), dl: blockDelay(W, d) })),      // what the back sees: a tenth of a second ago
    v: rb === W.qb ? rb.vmax * 0.97 : 0,                    // (a QB is not as fast as a back: he does not judge the ground as if he were)
    mates: W.off.filter((p) => p !== rb && p !== W.qb).map((p) => ({ x: p.x + p.vx * 0.3, y: p.y + p.vy * 0.3, r: p.r })),
    sticks: STICKS ? Math.min(W.opts.togo || 10, W.opts.goal || 99) : 99,
  };
  const out = [];
  for (const th of LANES) out.push(pathEval(ctx, th, 0, th));
  // (a kick returner has the whole field: he can run at the sideline for ten or fifteen yards and then turn up it.
  // With the back's short cuts and 20-yd look he only ever saw the middle, and ran into the coverage converging on it
  // while the sideline was empty - the user: "he runs like an idiot in the middle". RET_REACH, RET_CUTS.)
  if (W.kick) ctx.reach = RET_REACH;
  for (const a of BENDS1) for (const s1 of (W.kick ? RET_CUTS : [2, 4, 6])) for (const b of BENDS2) out.push(pathEval(ctx, a, s1, b));
  // the path he is on now, carried forward
  const cur = pathEval(ctx, L.th1, L.s1, L.th2); cur.isCur = true;
  out.push(cur);
  return { out, cur };
}

// A juke is one committed motion: plant, sell the fake, step the other way, explode.
function maybeJuke(W) {
  const rb = W.rb, t = W.t, L = W.lane;
  if (t < (L.jukeCool || 0) || rb.stun > 0 || rb.y < -0.5 || t - W.handoffT < 0.3) return;
  const sp = hyp(rb.vx, rb.vy); if (sp < 3) return;
  const hx = rb.vx / sp, hy = rb.vy / sp, nx = hy, ny = -hx;     // n is to his right
  const fooled = [];
  for (const d of W.defs) {
    if (d.engs.length || d.down || d.cRun < 0.5) continue;
    const rx = d.x - rb.x, ry = d.y - rb.y, dist = hyp(rx, ry);
    if (dist < 1.5 || dist > 3.8 || (rx * hx + ry * hy) / dist < 0.72) continue;
    fooled.push(d);
  }
  if (!fooled.length) return;
  let best = null, bestC = 0;
  for (const s of [-1, 1]) {
    const px = rb.x + s * nx * 2.6 + hx * 1.2, py = rb.y + s * ny * 2.6 + hy * 1.2;
    if (Math.abs(px) > 24.5) continue;
    let c = 9;
    for (const d of W.defs) if (!fooled.includes(d)) c = Math.min(c, hyp(d.x + d.vx * 0.3 - px, d.y + d.vy * 0.3 - py));
    for (const m of W.off) if (m !== rb && m !== W.qb) c = Math.min(c, hyp(m.x - px, m.y - py) + 0.6);
    for (const d of fooled) c = Math.min(c, hyp(d.x - px, d.y - py) - 0.4);
    if (c > bestC) { bestC = c; best = s; }
  }
  if (best === null || bestC < 1.7) return;
  if (W.R() > 0.6 * W.tune.juke) return;
  const tgt = fooled.reduce((a, d) => (hyp(d.x - rb.x, d.y - rb.y) < hyp(a.x - rb.x, a.y - rb.y) ? d : a));
  L.juke = { t0: t, hx, hy, nx, ny, s: best, target: tgt, fooled: new Set(fooled.map((d) => d.id)) };
  L.jukeCool = t + 1.3;
  W.events.push({ t, kind: 'juke', who: 'RB', target: tgt.label, until: t + 0.7, fake: -best });
}

const STICKS = RG('STICKS', 1), STICKS_W = [RG('STICKS_W1', 1.5), RG('STICKS_W2', 1.5), RG('STICKS_W3', 6), RG('STICKS_W4', 12)], STICKS_NEAR = RG('STICKS_NEAR', 6);
// what making the line to gain is worth to the carrier, in yards; nothing once he is past it or far short of it
function sticksWorth(W, rb) {
  if (!STICKS) return 0;
  const line = Math.min(W.opts.togo || 10, W.opts.goal || 99), need = line - rb.y;
  if (need <= 0 || need > STICKS_NEAR) return 0;
  const down = W.opts.down >= 1 && W.opts.down <= 4 ? W.opts.down : 2;
  return STICKS_W[down - 1] * (line >= (W.opts.goal || 99) ? 1.5 : 1);      // (the goal line is the best line to gain of all)
}
function rbRun(W) {
  const rb = W.rb, t = W.t, L = W.lane;
  if (L.juke) {
    const j = L.juke, age = t - j.t0, V = rb.vmax;
    if (age < 0.7) {
      let vx, vy;
      if (age < 0.2) { vx = j.hx * V * 0.6; vy = j.hy * V * 0.6; }
      else if (age < 0.4) { vx = j.hx * V * 0.45 - j.s * j.nx * 3.4; vy = j.hy * V * 0.45 - j.s * j.ny * 3.4; }
      else { const c = Math.cos(0.95), sn = Math.sin(0.95); vx = V * (c * j.hx + sn * j.s * j.nx); vy = V * (c * j.hy + sn * j.s * j.ny); }
      rb.wantV = [vx, vy];
      return;
    }
    const th = Math.atan2(rb.vx, rb.vy);
    L.th1 = L.th2 = th; L.s1 = 0; L.since = t; L.locked = t + 0.3; L.ey0 = 0; L.pts = null; L.juke = null;
  }
  if (W.tick % 2 === 0) {
    const { out, cur } = evalPaths(W);
    W.laneFan = out.slice(0, LANES.length);
    const toAim = Math.atan2(W.aim.x - rb.x, Math.max(W.aim.y - rb.y, 0.5));
    // on a gap or iso play he follows his pullers and lead through the called hole before he reads; zone backs read it
    let pri = rb === W.qb ? 0 : (1.0 - ramp(rb.y, -1.0, 3.5)) * (W.play.src ? ({ gap: 2.2, iso: 1.6 }[W.play.src.scheme] || 1) : 1);      // (a scrambling QB has no called hole)
    // THE BOUNCE (2 Oct). He follows his blockers through the called hole, and the called track was worth up to five
    // or six yards to him whatever was in it. When the end squeezes down into it and the fullback pins him there, the
    // hole has moved outside the pin: the back used to run into the pile (on Power the end was the first man to him on
    // three runs in four). The called track is worth its bonus only while it is open: the best path through it
    // (within BOUNCE_W of it) has to promise BOUNCE_EY yards to keep all of it.
    if (BOUNCE && pri > 0) {
      let callEy = 0; for (const f of out) if (Math.abs(f.th1 - toAim) < BOUNCE_W && f.ey > callEy) callEy = f.ey;
      pri *= clamp(callEy / BOUNCE_EY, BOUNCE_MIN, 1);
    }
    for (const f of out) f.score = f.ey + W.tune.prior * pri * Math.exp(-Math.pow((f.th1 - toAim) / 0.30, 2));   // the called track
    cur.score = cur.ey + W.tune.prior * pri * Math.exp(-Math.pow((cur.th1 - toAim) / 0.30, 2));
    // PLAY TO THE STICKS (3 Oct): short of the line to gain, the first down is worth yards to him - a lot on 4th down,
    // more than the angle for a big play on 3rd - so he turns up and gets it before he hunts for more
    const stk = sticksWorth(W, rb);
    if (stk > 0) { for (const f of out) f.score += stk * f.pS; cur.score += stk * cur.pS; }
    let best = null, bestS = -1e9;
    for (const f of out) {
      if (f.isCur) continue;
      // changing your mind costs, more so for a big change of first step
      const turn = Math.abs(f.th1 - cur.th1);
      const adj = f.score - 0.6 * turn - 0.3;
      f.adj = adj;
      if (adj > bestS) { bestS = adj; best = f; }
    }
    const since = t - L.since;
    const collapsed = cur.ey < 0.45 * (L.ey0 || 6) || cur.ey < 1.6;
    // stopped behind the pile: a real back never stands still; he bounces or cuts back at once
    L.stuck = hyp(rb.vx, rb.vy) < 2.5 && t - W.handoffT > 0.35 ? (L.stuck || 0) + 2 * DT : 0;
    const stuck = L.stuck > 0.2;
    if (stuck) { best = null; bestS = -1e9; for (const f of out) if (!f.isCur && f.ey - 0.25 * Math.abs(f.th1 - cur.th1) > bestS) { bestS = f.ey - 0.25 * Math.abs(f.th1 - cur.th1); best = f; } }
    const margin = stuck ? -1e9 : collapsed ? 0.25 : W.tune.margin;
    const minDwell = stuck ? 0 : collapsed ? 0.12 : 0.30;
    if (best && bestS > cur.score + margin && since >= minDwell && (L.locked <= t || stuck)) {
      if (stuck) L.stuck = 0;
      const change = Math.abs(best.th1 - cur.th1);
      if (change > 0.45) { W.cutCount++; W.events.push({ t, kind: 'cut', deg: Math.round(change * 57.3) * Math.sign(best.th1 - cur.th1) }); }
      L.th1 = best.th1; L.s1 = best.s1; L.th2 = best.th2; L.since = t; L.ey0 = best.ey; L.pts = best.pts;
      if (change > 0.6) L.locked = t + 0.35;           // a real cut is a plant and go, not a wobble
    } else { L.pts = cur.pts; if (!L.ey0) L.ey0 = cur.ey; }
    L.ey = cur.ey;
    maybeJuke(W);
    let bm = 0; for (const f of out) if (f.ey > bm) bm = f.ey;
    L.best = bm;
  }
  // speed: press the line until the hole shows, then go
  const open = clamp(((L.best || 4) - 3) / 7, 0, 1);
  let vdes = rb.vmax;
  if (rb.y < 1.2 && (rb.y > -2.2 || !W.play.src)) vdes = W.tune.press + (rb.vmax - W.tune.press) * open;   // (deep in the backfield he gets there first)
  else if (rb.y <= -2.2) vdes = Math.max(W.tune.press, 7.4);
  else if ((L.best || 4) < 2.2 && rb.y < 4.5) vdes = 6.2 + 1.0 * open;
  if (rb === W.qb) vdes = rb.vmax;                         // (he has decided to run: he runs. He used to creep up behind his own line like a back pressing a hole)
  const th = L.s1 > 0 ? L.th1 : L.th2;
  L.theta = th;
  const dx = Math.sin(th), dy = Math.cos(th);
  // (THE COUNTER: HE TIMES HIS RUN TO THE WRAPPER. He does not wait for him - a back standing in the backfield is
  // run down by whoever the pullers left - he paces himself so that he reaches the hole just after the wrapper has
  // turned up into it. Never slower than CTR_PACE_MIN, and only on the way to the line.)
  // (POWER too, 2 Oct: the guard pulls and wraps for the backer the same way, and the back was at the hole before him and
  // before the fullback's kick-out: the end the fullback was meant for touched him first on 75% of runs, a yard deep)
  if ((W.counter || (GAP_PACE && W.wrapPlay)) && CTR_FOLLOW && rb !== W.qb && rb.y < -0.8 && t - W.handoffT < CTR_FOLLOW_T) {
    const wr = W.off.find((b) => b.pull && b.pull.kind === 'wrap');
    if (wr && !wr.down && !wr.engs.length && wr.pull.i < wr.pull.wps.length && wr.y < 0.2) {
      // how long until the wrapper is through the line, and how long the back needs at full speed
      let rem = 0, px = wr.x, py = wr.y;
      for (let k = wr.pull.i; k < wr.pull.wps.length; k++) { const [wx, wy] = wr.pull.wps[k]; rem += hyp(wx - px, Math.min(wy, 0.5) - py); px = wx; py = Math.min(wy, 0.5); if (wy > 0) break; }
      const etaW = rem / Math.max(hyp(wr.vx, wr.vy), 4.5), dBack = hyp(px - rb.x, 0.3 - rb.y);
      vdes = Math.min(vdes, Math.max(CTR_PACE_MIN, dBack / (etaW + CTR_GAP)));
    }
  }
  rb.wantV = [dx * vdes, dy * vdes];
  if (L.s1 > 0) { L.s1 -= hyp(rb.vx, rb.vy) * DT; if (L.s1 <= 0) { L.s1 = 0; L.th1 = L.th2; } }
}

function rbPre(W) {
  if (W.play.src) return rbPreSrc(W);
  const rb = W.rb, qb = W.qb, P = W.play, t = W.t, fl = W.fl;
  const tx = P.mesh ? P.mesh.x * fl : qb.x + 0.75 * fl, ty = P.mesh ? P.mesh.y : qb.y - 0.4;
  const dx = tx - rb.x, dy = ty - rb.y, dd = hyp(dx, dy);
  const sp = P.hold && t < P.hold ? 0 : Math.min(8.0, 3.0 + dd * 4.0);
  rb.wantV = [dx / Math.max(dd, 1e-6) * sp, dy / Math.max(dd, 1e-6) * sp];
  const start = () => {
    W.phase = 'run'; W.handoffT = W.t; W.ball.carrier = rb.id;
    W.events.push({ t: W.t, kind: 'handoff' });
    const th = Math.atan2(W.aim.x - rb.x, Math.max(W.aim.y - rb.y, 0.5));
    W.lane = { theta: th, th1: th, s1: 0, th2: th, since: W.t, ey0: 0, locked: W.t + 0.2, pts: null };
  };
  if (P.hand === 'pitch') {
    if (!W.pitch && t >= P.pitchT) { W.pitch = { t0: t }; W.ball.carrier = -1; W.events.push({ t, kind: 'pitch' }); }
    if (W.pitch && t >= W.pitch.t0 + 0.4) start();
    return;
  }
  if (t >= (P.hold || 0) && dd < 1.15 && t >= (P.hoT || 0.35)) start();
}

// ---------------------------------------------------------------- the blockers
function laneSide(d, L) {
  const off = L.x - d.x;
  if (Math.abs(off) < 0.8) return L.x >= 1.5 ? 1 : L.x <= -1.5 ? -1 : 1;
  return off > 0 ? 1 : -1;
}
// On a play-set run the hole's side of a defender is where the back will cross his depth (before the hand-off: the
// called hole), held unless it clearly changes, so a kick-out drives the end out and a down block drives the tackle in.
function holeSide(W, d) {
  let x;
  if (W.phase === 'run' && W.lane.pts && W.rb) {
    const rb = W.rb;
    if (d.y <= rb.y + 0.3) x = rb.x;
    else { x = W.lane.pts[W.lane.pts.length - 1][0]; for (const q of W.lane.pts) if (q[1] >= d.y) { x = q[0]; break; } }
  } else x = W.aim.x;
  const off = x - d.x;
  if (!d.hSide || Math.abs(off) > 0.8) d.hSide = off >= 0 ? 1 : -1;
  return d.hSide;
}
function blockSpot(d, L, W) {
  const side = W && W.play.src && W.play.run ? holeSide(W, d) : laneSide(d, L);
  return { x: d.x + d.vx * 0.22 + side * 0.85, y: d.y + d.vy * 0.22 - 0.45, side };
}
function blockCost(W, b, d, L, t) {
  if (d.down) return 99;
  const sp = blockSpot(d, L, W);
  const dist = hyp(sp.x - b.x, sp.y - b.y);
  const tt = dist / (b.vmax * 0.85);
  let pref = 0;
  const dlm = d.role === 'DE' || d.role === 'DT' || d.job === 'blitz';
  if (b.role === 'OL') {
    if (dlm) pref = 0; else if (d.role === 'LB') pref = t < 0.6 ? 0.9 : 0.2; else pref = t < 1.0 ? 2.4 : 1.0;
    if (Math.abs(d.x - b.x) > 6) pref += 1.6;
    if (d.y < b.y - 0.5) pref += 3;
  } else if (b.role === 'FB') {
    if (d.role === 'LB') pref = -0.6; else if (dlm) pref = 1.0; else pref = 0.7;
    if (Math.abs(d.x - b.x) > 8) pref += 1.5;
  } else if (b.role === 'TE') {
    if (d.role === 'DE') pref = 0; else if (d.role === 'LB') pref = 0.5; else if (dlm) pref = 0.6; else pref = 1.2;
    if (Math.abs(d.x - b.x) > 8) pref += 1.6;
  } else {
    if (d.role === 'CB' || d.role === 'NB') pref = 0; else if (d.role === 'S') pref = t < 1.2 ? 2.0 : 0.6; else pref = 3.5;
    if (Math.abs(d.x - b.x) > 9) pref += 2.5;
    if (t < 0.7 && (d.role === 'NB' || d.role === 'S') && Math.abs(d.x - b.x) > 3) pref += 1.0;
  }
  const thr = Math.exp(-hyp(d.x - L.x, d.y - L.y) / 5.5);
  return tt + pref - 1.1 * thr + (b.assign === d.id ? -0.35 : 0) - (W.targets[b.label] === d.label ? 3.0 : 0);
}

function assignBlocks(W) {
  const L = laneAim(W), t = W.t;
  const free = W.blockers.filter((b) => !b.engs.length && !(b.pull && b.pull.i < b.pull.wps.length));
  const pairs = [];
  for (const b of free) for (const d of W.defs) {
    if (d.engs.length >= 2) continue;
    const c = blockCost(W, b, d, L, t);
    if (c < 6) pairs.push({ b, d, c });
  }
  pairs.sort((a, z) => a.c - z.c);
  const taken = new Set(), load = new Map();
  for (const d of W.defs) load.set(d.id, d.engs.length);
  for (const b of free) b.assign = -1;
  for (const pr of pairs) {
    if (taken.has(pr.b.id)) continue;
    const ld = load.get(pr.d.id);
    if (ld >= 1) continue;
    pr.b.assign = pr.d.id; taken.add(pr.b.id); load.set(pr.d.id, ld + 1);
  }
  // a double team peels one man off to the linebacker once the lineman is under control
  for (const d of W.defs) {
    if (d.engs.length !== 2) continue;
    const e0 = d.engs[0], e1 = d.engs[1];
    if (t - Math.max(e0.t0, e1.t0) < 0.30) continue;
    const lb = W.defs.find((q) => q.role === 'LB' && !q.down && !q.engs.length && !W.blockers.some((b) => b.assign === q.id));
    if (!lb) continue;
    const pick = Math.abs(e0.b.x - lb.x) < Math.abs(e1.b.x - lb.x) ? e0 : e1;
    releaseEng(W, pick, false);
    pick.b.assign = lb.id; pick.b.stun = 0.15; pick.b.stunF = 0.9;
    break;
  }
}

function blockerMove(W, b) {
  if (b.engs.length) return;
  const L = laneAim(W);
  if (b.pull && b.pull.i < b.pull.wps.length) {          // a puller runs his path first, then looks for his man
    const [wx, wy] = b.pull.wps[b.pull.i], dx = wx - b.x, dy = wy - b.y, dd = hyp(dx, dy);
    if (dd < 0.9) { b.pull.i++; if (b.pull.i >= b.pull.wps.length) b.assign = -1; }
    // his man shows (the end has come upfield to him): leave the path and hit him
    const m = b.rj && b.rj.d;
    if (m && b.pull.i >= 1 && hyp(m.x - b.x, m.y - b.y) < PULL_SEE && !m.down) { b.pull.i = b.pull.wps.length; b.assign = m.id; return; }
    const sc = b.vmax * 1.12;
    b.wantV = [dx / Math.max(dd, 1e-6) * sc, dy / Math.max(dd, 1e-6) * sc];
    return;
  }
  const d = b.assign >= 0 ? W.players[b.assign] : null;
  // A LEAD BLOCKER BLOCKS A MAN, NOT A SPOT. The fullback on Power (and the H-back on split zone, the fill on
  // counter) ran his drawn path to where the end lined up and looked for him only inside 2.5 yd. An end who
  // squeezed down with the down block was two yards inside that path: the fullback ran past him, and the end,
  // unblocked at the point of attack, was the first man to touch the back on 60-87% of those runs. He now goes
  // to his man as soon as he can see him (LEAD_SEE), wherever the man has gone.
  if (b.lead && b.lead.i < b.lead.pts.length && !(d && !d.down && hyp(d.x - b.x, d.y - b.y) < LEAD_SEE)) {
    b.wantV = followPath(b, b.lead, b.vmax * 0.95, false);
    if (hyp(b.lead.pts[b.lead.pts.length - 1][0] - b.x, b.lead.pts[b.lead.pts.length - 1][1] - b.y) < 0.8) b.lead.i = b.lead.pts.length;
    return;
  }
  if (d) {
    let sp = blockSpot(d, L, W);
    // THE SECOND MAN OF A DOUBLE TEAM COMES FROM HIS OWN SIDE. He used to run to the same spot as the first
    // blocker (the hole side of the defender), where the first blocker already stood: he could not get within
    // reach, never touched the man (on Power one double team in eleven had its second blocker on anybody by
    // 1.3 s), and stood in the hole in front of his own back. He goes to the defender's near shoulder.
    if (COMBO_SIDE && b.rj && b.rj.kind === 'combo' && d.engs.length === 1 && d.engs[0].b !== b) sp = { x: d.x + (Math.sign(b.x - d.x) || 1) * 0.7, y: d.y - 0.3, side: sp.side };
    // a lead blocker or a puller who is on his man hits him (his near shoulder on the hole's side), not a spot beside him
    const hitter = b.rj && (b.rj.kind === 'lead' || b.rj.kind === 'kick' || b.rj.kind === 'wrap');
    if (hitter && hyp(d.x - b.x, d.y - b.y) < 2.2) sp = { x: d.x + d.vx * 0.15 + sp.side * 0.45, y: d.y + d.vy * 0.15 - 0.25, side: sp.side };
    const dx = sp.x - b.x, dy = sp.y - b.y, dd = hyp(dx, dy);
    const sc = Math.min(b.vmax * 0.95, 1.2 + dd * 6);
    b.wantV = [dx / Math.max(dd, 1e-6) * sc, dy / Math.max(dd, 1e-6) * sc];
    b.tx = sp.x; b.ty = sp.y;
  } else {
    // nobody to block: lead through the hole
    const rb = W.rb;
    const tx = b.role === 'WR' ? b.x : (b.x + L.x) * 0.5, ty = Math.max(b.y + 1.5, rb.y + 3);
    const dx = tx - b.x, dy = ty - b.y, dd = hyp(dx, dy);
    const sc = Math.min(b.vmax * 0.6, dd * 2);
    b.wantV = [dx / Math.max(dd, 1e-6) * sc, dy / Math.max(dd, 1e-6) * sc];
  }
}

// A RECEIVER'S BLOCK DOWN THE FIELD. A receiver can get in a defensive back's way; he cannot hold him. With four
// receivers out against a base defence every defensive back had a receiver locked on him for two or three seconds,
// nine yards down the field, so a back who got three yards past the line had nobody left to beat: inside zone from
// the spread gained another 15-20 yd every time it got that far, and half its 10-yard runs were touchdowns.
//   - STALK_BALL: once the runner is past the line and coming at him the defensive back throws the receiver off
//     (up to that many times quicker with the ball within STALK_NEAR yards, nothing extra beyond STALK_R)
//   - STALK_NOW: with the runner within that many yards he comes off the block at once: nobody stays on a
//     receiver while the ball goes past his shoulder.
//   - LAST_FREE: the deepest defensive back still standing is the last man. He keeps the blocker off him with his
//     hands and stays square to the ball: a receiver does not get hold of him at all.
const STALK_CATCH = RG('STALK_CATCH', 0.6), LAST_NEAR = RG('LAST_NEAR', 10), STALK_NOW = RG('STALK_NOW', 3.0), STALK_BALL = RG('STALK_BALL', 4), STALK_R = RG('STALK_R', 14), STALK_NEAR = RG('STALK_NEAR', 5), LAST_FREE = RG('LAST_FREE', 1);
function lastMan(W) {
  if (W.lastManT === W.t) return W.lastMan;
  // (the deepest one in front of the ball: a corner out by the sideline is not the last man on a run up the middle.
  // Against a blitz with nobody deep it was the one safety behind the rush, and a slot receiver cracked him.)
  let best = null, any = null; const rb = W.rb;
  for (const d of W.defs) {
    if (d.down || !(d.role === 'S' || d.role === 'CB')) continue;
    if (!any || d.y > any.y) any = d;
    if (LAST_NEAR && rb && Math.abs(d.x - rb.x) < LAST_NEAR && d.y > rb.y + 1 && (!best || d.y > best.y)) best = d;
  }
  best = best || any;
  W.lastManT = W.t; W.lastMan = best;
  return best;
}
function releaseEng(W, e, shed) {
  (W.engLog = W.engLog || []).push({ d: e.d.role, b: e.b.role, dur: W.t - e.t0, shed });
  const i = W.engs.indexOf(e); if (i >= 0) W.engs.splice(i, 1);
  e.b.engs = e.b.engs.filter((x) => x !== e);
  e.d.engs = e.d.engs.filter((x) => x !== e);
  e.b.engA = 0; e.d.engA = 0;
  if (shed) {
    e.d.stun = 0.25; e.d.stunF = 0.75; e.b.stun = 0.55; e.b.stunF = 0.5; e.b.assign = -1; const pp = W.play.pass && (W.phase === 'pre' || W.phase === 'air');
    e.d.noEng = pp ? 0.35 : 0.9; e.b.noEng = pp ? 0.35 : 0.9; (e.b.memo = e.b.memo || {})[e.d.id] = W.t + (pp ? 0.5 : 2.0);
    W.events.push({ t: W.t, kind: 'shed', who: e.d.label, by: e.b.label });
  }
}

function engagements(W) {
  const L = laneAim(W), dt = DT;
  // contact: a free blocker meets a defender
  for (const b of W.blockers) {
    if (b.engs.length || b.stun > 0.3 || b.noEng > 0 || (b.pull && b.pull.i < b.pull.wps.length)) continue;
    if (W.play.pass && W.phase !== 'run' && W.phase !== 'dead' && released(W, b)) continue;
    let best = null, bd = W.play.run ? 9 : 1.05;          // (on a play-set run the reach below decides)
    for (const d of W.defs) {
      // (a rusher who has just beaten his man cannot be blocked again for a while - except by a back who comes to
      // pick him up: BACK_PICK)
      if (d.down || d.engs.length >= 2 || (d.noEng > 0 && !(BACK_PICK && b.pickT !== undefined && b.assign === d.id && d.wonAt !== undefined && W.phase === 'pre'))) continue;
      if (d.engs.some((e) => e.b === b)) continue;
      if (b.memo && b.memo[d.id] > W.t) continue;
      if (LAST_FREE && b.role === 'WR' && W.phase === 'run' && d === lastMan(W)) continue;
      const dd = hyp(d.x - b.x, d.y - b.y);
      const want = b.assign === d.id;
      if (W.play.pass && (W.phase === 'pre' || W.phase === 'air') && !want && (d.engs.length || dd > 0.8)) continue;
      if (W.play.run && !want && (d.engs.length || dd > 0.8 || W.blockers.some((o) => o !== b && o.assign === d.id))) continue;
      let reach = want ? (W.play.run ? (b.rj && (b.rj.kind === 'lead' || b.rj.kind === 'kick' || b.rj.kind === 'wrap' || (COMBO_SIDE && b.rj.kind === 'combo')) ? 1.6 : b.rj && (b.rj.kind === 'climb' || b.rj.kind === 'work') && !isDL(d) ? CLIMB_REACH : 1.35) : 1.1) : 0.9;
      if (OL_FIT && want && W.play.run && b.role === 'OL' && !isDL(d)) reach *= clamp(1 + OL_FIT * ((b.grade || 0.97) - 0.97) / 0.30, 0.8, 1.35);
      if (dd < reach && dd < bd) { bd = dd; best = d; }
    }
    if (best) {
      const e = { b, d: best, t0: W.t };
      best.everBlocked = true;
      // a back picking up a man who has already won: he buys a moment, then the rusher gets off him again
      if (best.wonAt !== undefined && W.play.pass && W.phase === 'pre' && b.role !== 'OL') best.pickupT = W.t + BACK_HOLD * (0.5 + W.R()) * (isDL(best) ? 1 : 2);   // (a blitzing backer or DB is his size)
      b.engs.push(e); best.engs.push(e); W.engs.push(e); b.assign = best.id;
    }
  }
  // physics of each engaged defender (one or two blockers)
  for (const d of W.defs) {
    if (!d.engs.length) continue;
    const sp = blockSpot(d, L, W);
    const n = d.engs.length;
    let drive = 0;
    for (const e of d.engs) drive += clamp(1.3 + 2.0 * (e.b.mass * (e.b.grade || 1) - d.mass * (d.grade || 1)), -0.2, 2.6) * (e.b.stun > 0 ? 0.4 : 1);
    const pro = W.play.pass && (W.phase === 'pre' || W.phase === 'air');
    // (a pinched lineman is low and already in his gap: he is harder to move out of it)
    if (W.line === 'pinch' && W.play.run && d.role === 'DT') drive *= LINE_ANCHOR;
    let ux = -sp.side * 0.85, uy = 0.35;
    if (pro) { ux = d.x - W.qb.x; uy = d.y - W.qb.y; drive = drive * 0.35; }       // pass pro: absorb and push him away from the QB
    const ul = Math.max(hyp(ux, uy), 0.1);
    const wl = hyp(d.wantV[0], d.wantV[1]);
    // (the pass rush drives the pocket back: harder the longer the ball is held)
    const thrust = 1.0 * (d.mass / 1.3) * (d.edging ? EDGE_THRUST : 1) * (pro && RUSH_EACH && isRusher(d) ? 1 + POCKET_PUSH * ramp(W.t - (W.playAction && W.commit !== 'pass' ? PA_HOLD : 0), POCKET_T0, POCKET_T1) * (d.grade || 1) : 1);      // (a run fake holds the push as it holds the rush)
    if (d.edging && ux * d.edge < 0) ux *= EDGE_ANCHOR;
    const wx = wl > 0.1 ? d.wantV[0] / wl : 0, wy = wl > 0.1 ? d.wantV[1] / wl : 0;
    d.wantV = [ux / ul * drive + wx * thrust, uy / ul * drive + wy * thrust];
    if (pro && W.pocket && isRusher(d) && W.t >= W.pocket.t0) d.wantV = pocketSink(W, d);      // the pocket: he is being walked back, he does not get round
    d.engA = 11;
    for (const e of d.engs) {
      const b = e.b;
      let bx = d.x + (b === d.engs[0].b ? sp.x - d.x : (sp.x - d.x) * 0.6 - sp.side * 0.6);
      let by = d.y + (sp.y - d.y);
      if (pro) { bx = d.x - ux / ul * 0.9 + (b === d.engs[0].b ? 0 : 0.6); by = d.y - uy / ul * 0.9; }
      const ex = bx - b.x, ey = by - b.y;
      b.wantV = [d.wantV[0] + clamp(ex * 6, -3, 3), d.wantV[1] + clamp(ey * 6, -3, 3)];
      b.engA = 11;
    }
  }
  // shedding: the defender gets free at a rate that depends on strength and on how well he was sealed
  for (const e of W.engs.slice()) {
    const d = e.d, b = e.b;
    // (the ball is right on him: a defensive back does not stay on a receiver's block while the runner goes by)
    // (6 Oct: after a catch, a receiver blocking a defensive back holds him STALK_CATCH s at most - he is in his way, not
    // holding him. The corner-route man stood the deep corner up for two seconds while a hitch went 24 yd up the sideline.)
    if (STALK_CATCH && (b.role === 'WR' || b.role === 'TE') && W.phase === 'run' && W.play.pass && (d.role === 'CB' || d.role === 'S') && W.t - e.t0 >= STALK_CATCH) { releaseEng(W, e, true); continue; }
    if (STALK_NOW && b.role === 'WR' && W.phase === 'run' && W.rb && W.rb.y > -0.5 && !isDL(d) && W.t - e.t0 >= 0.15 && hyp(W.rb.x - d.x, W.rb.y - d.y) < STALK_NOW) { releaseEng(W, e, true); continue; }
    if (SNAP_WIN && W.play.run && isDL(d)) {
      if (d.snapWin === undefined) {
        const p = SNAP_WIN * clamp(Math.pow((d.grade || 1) / (b.grade || 1), SNAP_GRADE), 0.4, 2.5) * (d.engs.length > 1 ? 0.3 : 1) * (W.commit === 'run' ? 1.5 : 1);
        d.snapWin = W.R() < p ? W.t + SNAP_T0 + W.R() * (SNAP_T1 - SNAP_T0) : 0;
      }
      if (d.snapWin && W.t >= d.snapWin) { const ne = W.events.length; for (const q of d.engs.slice()) releaseEng(W, q, true); for (let k = ne; k < W.events.length; k++) if (W.events[k].kind === 'shed') W.events[k].snap = true; d.snapWin = 0; d.penetrated = W.t; d.stun = 0; d.huntUntil = W.t + PEN_T; W.events.push({ t: W.t, kind: 'penetrates', who: d.label }); continue; }
    }
    if (W.t - e.t0 < 0.35) continue;
    const toLx = L.x - d.x, toLy = L.y - d.y, tl = Math.max(hyp(toLx, toLy), 0.1);
    const bx = b.x - d.x, by = b.y - d.y, bl = Math.max(hyp(bx, by), 0.1);
    const q = clamp((bx * toLx + by * toLy) / (bl * tl), -1, 1);       // 1 = blocker between him and the hole
    const fight = d.role === 'DE' || d.role === 'DT' ? 1.0 : d.role === 'LB' ? 1.5 : 1.35;
    let rate = (W.play.pass && (W.phase === 'pre' || W.phase === 'air') ? 0.6 : 0.45) * fight * ((d.mass * (d.grade || 1)) / (b.mass * (b.grade || 1))) * (1.6 - 0.9 * (q * 0.5 + 0.5));
    if (d.engs.length > 1) rate *= 0.3;
    if (SHED_FAR < 1 && W.play.run && W.rb && b.role !== 'WR') rate *= SHED_FAR + (1 - SHED_FAR) * (W.phase === 'run' ? clamp((SHED_R - hyp(W.rb.x - d.x, W.rb.y - d.y)) / (SHED_R - SHED_NEAR), 0, 1) : 0);
    if (b.role === 'WR') rate *= W.play.pass ? 1.6 : 1.0;          // a receiver's downfield block on a defensive back does not hold long
    if (STALK_BALL && b.role === 'WR' && W.phase === 'run' && W.rb && W.rb.y > -0.5 && !isDL(d)) rate *= 1 + STALK_BALL * clamp((STALK_R - hyp(W.rb.x - d.x, W.rb.y - d.y)) / (STALK_R - STALK_NEAR), 0, 1);
    if (LAST_FREE && b.role === 'WR' && W.phase === 'run' && d === lastMan(W)) rate = 99;
    if (W.pass && W.pass.scramble && (W.phase === 'pre' || (W.pass.tucked && W.rb === W.qb)) && isDL(d)) rate *= d.role === 'DE' && Math.sign(W.qb.x) === Math.sign(d.x0) ? 3.0 : 1.6;   // the QB is getting out: get off the block
    if (d.job === 'man' && d.manP === b) rate *= 0.5;           // a receiver sticks to the man who is on him
    // (the ball on his free shoulder: come off and make the play. But a man who has been KICKED OUT has the blocker
    // between him and the ball: his free shoulder is the far one. He used to come off a kick-out as fast as off a
    // reach block, so a counter that took a second to get there met the end it had already blocked.)
    if (d.edging && W.rb && hyp(W.rb.x - d.x, W.rb.y - d.y) < 3.0 && !(KICK_HOLDS && sealedFrom(b, d, W.rb))) rate *= 3.0;
    // (the run has gone by him in the open field: nobody holds a man who turns to chase. On a run that went the distance
    // five defenders were still in their blocks 12 yd behind it, 3 Oct)
    if (OPEN_RUN && W.play.run && W.phase === 'run' && W.rb && W.rb.y > OPEN_RUN && W.rb.y - d.y > OPEN_PAST) rate = Math.max(rate, OPEN_SHED);
    if (W.play.kick) rate *= W.kick.kind === 'punt' ? KICK_SHED_P : KICK_SHED;      // (a block on a return is a shield, not a drive block)
    if (W.play.run) rate *= RUN_SHED;                              // (how long a run block holds: see RUN_SHED)
    if (W.R() < rate * dt) releaseEng(W, e, true);
  }
}

// ---------------------------------------------------------------- the defence
// What a job means: where he drops to before he knows, where he goes once he knows, and how fast he reads.
function readConf(W, d) {
  if (d.cRunForce) return 1;
  const t = W.t - d.r0 - ((W.play.delay || 0) + (W.counter ? CTR_HOLD : 0)) * (d.job === 'pen' ? 0.5 : d.job === 'blitz' ? 0 : 1) + (W.readKnow || 0);
  if (W.commit === 'run' && boxMan(d)) return ramp(t, 0.0, 0.22);                                    // sold out for the run: he is coming at the snap
  if (W.commit === 'pass' && !isDL(d)) return W.handoffT < 0 ? 0 : ramp(W.t - W.handoffT - d.r0, SO_PASS_WAIT, SO_PASS_WAIT + 0.4);   // sold out for the pass: nobody comes down until the back has it
  if (W.dcall.box && d.role !== 'CB' && !(d.role === 'S' && d.deep)) return ramp(t, 0.05, 0.35);   // short yardage / sell out: run first
  if (d.role === 'LB' && d.job !== 'man') return ramp(t, 0.20, 0.60);
  switch (d.job) {
    case 'pen': return ramp(t, 0.10, 0.40);
    case 'blitz': return ramp(t, 0.08, 0.50);
    case 'lb': return ramp(t, 0.20, 0.60);
    // (a man playing off and inside on a blitz is looking through his receiver into the backfield: he sees the
    // hand-off about as soon as a zone man does. A man in press, or trailing, has his eyes on the receiver.)
    case 'man': {
      if (d.noHelp && OFF_READ) return ramp(t, OFF_READ, OFF_READ + 0.45);
      // HIS MAN TELLS HIM. A defender in man is looking at one player, and on a run that player gives it away at
      // once: a back takes the ball, a tight end or a receiver comes off the line to block him. He used to need
      // 0.7-1.3 s whoever his man was (a backer in man knew it was a run at 1.14 s; in zone at 0.52 s), so against
      // every man call the back was at the line before the second level had moved: 4.8-5.5 yd a carry against
      // 3.0-3.5 behind a zone. MAN_KEY=0 is the old read.
      if (!MAN_KEY) return ramp(t, 0.70, 1.30);
      const m = d.manP;
      if (m && (m.role === 'RB' || m.role === 'FB')) return ramp(t, 0.20, 0.60);          // the man with the ball is his man
      return d.role === 'LB' ? ramp(t, 0.28, 0.70) : ramp(t, MAN_KEY, MAN_KEY + 0.5);     // a block in his face
    }
    case 'hook': case 'flat3': return ramp(t, 0.34, 0.84);
    case 'robber': return ramp(t, 0.50, 1.05);
    case 'flat': return ramp(t, 0.40, 0.90);
    case 'third': return ramp(t, 0.46, 0.98);
    default: return ramp(t, 0.38, 0.90);          // the deep halves and the middle
  }
}
function shellSpot(W, d) {
  const t = W.t;
  if (d.trk) return clampZ(d, trackAt(d, t));
  switch (d.job) {
    case 'pen': return { x: W.line === 'pinch' ? d.x0 - Math.sign(d.x0) * Math.min(LINE_SLANT, Math.abs(d.x0)) : W.line === 'spread' && d.role === 'DE' ? d.x0 : d.x0 * 0.92, y: d.y0 - (W.play.src && W.play.run ? 1.2 : 1.8) };
    case 'lb': return { x: d.x0 * 0.8, y: d.y0 - (t < 0.4 ? 0 : 0.6) };
    case 'hook': return { x: d.x0 * 0.85, y: 7.6 };
    case 'flat3': return { x: d.x0 * 1.1, y: 5.4 };
    case 'flat': return { x: d.x0 - Math.sign(d.x0) * 1.3, y: 5.6 };
    case 'third': return { x: d.x0 * 0.85, y: 14.5 };
    case 'mid': return { x: 0, y: 14.6 };
    case 'robber': return { x: d.x0 * 0.9, y: d.y0 - 0.4 };
    case 'blitz': return { x: d.gapX, y: -1.6 };
    case 'man': { const r = d.manP; return { x: r.x - Math.sign(r.x || 1) * 0.4, y: r.y + d.ex.off }; }
    default: return { x: Math.sign(d.x0) * 9.6, y: 14.6 };
  }
}
// where a defender wants to be once he knows it is a run: the job of his position, measured from the ball
function supportSpot(d, rr) {
  const side = d.x >= rr.x ? 1 : -1;
  switch (d.job) {
    case 'pen': return { x: rr.x + side * 0.8, y: rr.y + 0.6 };
    case 'blitz': return { x: rr.x + side * 0.6, y: rr.y + 0.4 };
    case 'lb': return { x: rr.x + side * 1.0, y: rr.y + 2.2 };
    case 'hook': case 'flat3': return { x: rr.x + side * 3.0, y: rr.y + 3.6 };
    case 'robber': return { x: rr.x + side * 2.0, y: rr.y + 2.8 };
    case 'third': return { x: rr.x + side * 4.6, y: Math.max(rr.y + 6.0, 7.5) };
    case 'mid': return { x: rr.x * 0.7, y: Math.max(rr.y + 6.5, 8.0) };
    case 'flat': return { x: rr.x + side * 5.2, y: Math.max(rr.y + 2.6, 4.0) };          // the edge: stay outside the ball
    case 'man': return d.role === 'CB' ? { x: rr.x + side * 5.2, y: Math.max(rr.y + 2.6, 4.0) } : d.role === 'LB' ? { x: rr.x + side * 1.0, y: rr.y + 2.2 } : { x: rr.x + side * 3.0, y: rr.y + 3.6 };
    default: return { x: rr.x + side * 3.6, y: Math.max(rr.y + 4.0, 6.0) };     // the alley, over the top
  }
}
function landmark(W, d) {
  const pre = shellSpot(W, d);
  if (d.cRun <= 0 || !W.cache || !W.cache.rr) return pre;
  const post = supportSpot(d, W.cache.rr), k = d.cRun;
  return { x: pre.x + (post.x - pre.x) * k, y: pre.y + (post.y - pre.y) * k };
}

// (TURN UP, 5 Oct: a runner going sideways or back has to turn up the field; the defence knows it. Where he will
// be was his velocity carried on in a straight line, so a back bouncing wide was chased to the sideline and a back
// reversing field was chased backwards, and when he turned up every pursuer was level with him or behind: steered
// by a person who simply ran wide, a run gained 12 yd a carry against 6 for the AI back, and reversing field 14.
// Now his heading turns up the field as time goes on, TU_T seconds to come most of the way round, quicker as the
// sideline closes in, so the pursuers take the angle that cuts off the corner. Integrated by Simpson's rule.)
const TURN_UP = RG('TURN_UP', 1), TU_T = RG('TU_T', 0.8), TU_SIDE = RG('TU_SIDE', 10), TU_FROM_Y = RG('TU_FROM_Y', -0.5), TU_FROM_X = RG('TU_FROM_X', 6);
function predictRunner(rr, tau) {
  const sp = hyp(rr.vx, rr.vy);
  if (sp > 1.5) {
    const v = Math.min(sp + 0.8, 8.6), th0 = Math.atan2(rr.vx, rr.vy);
    // (behind the line between the tackles he is running the play, not bouncing it: no turn up there)
    if (!TURN_UP || !rr.up || Math.abs(th0) < 0.15 || (rr.y < TU_FROM_Y && Math.abs(rr.x) < TU_FROM_X)) { const k = v / sp; return { x: rr.x + rr.vx * k * tau, y: rr.y + rr.vy * k * tau }; }
    const room = th0 > 0 ? SIDE - rr.x : rr.x + SIDE, T = TU_T * clamp(room / TU_SIDE, 0.35, 1);
    const th = (t) => th0 * Math.exp(-t / T), a = th(tau / 2), b = th(tau);
    return { x: rr.x + v * tau / 6 * (Math.sin(th0) + 4 * Math.sin(a) + Math.sin(b)), y: rr.y + v * tau / 6 * (Math.cos(th0) + 4 * Math.cos(a) + Math.cos(b)) };
  }
  return { x: rr.x + rr.vx * tau, y: rr.y + rr.vy * tau };
}

// the point a defender is heading for if he keeps his current plan
function planPoint(W, d, plan, rr) {
  const q = planPoint0(W, d, plan, rr);
  q.x = clamp(q.x, -25.3, 25.3);
  return q;
}
function planPoint0(W, d, plan, rr) {
  switch (plan.k) {
    case 'rel': {
      const p = predictRunner(rr, plan.tau);
      const sp = hyp(rr.vx, rr.vy);
      const ux = sp > 1 ? rr.vx / sp : 0, uy = sp > 1 ? rr.vy / sp : 1;
      return { x: p.x - uy * plan.off, y: p.y + ux * plan.off };
    }
    case 'icpt': {                     // the earliest point on the back's path he can reach, shaded inside or outside
      let q = predictRunner(rr, 2.0);
      for (let tau = 0.2; tau <= 3.0; tau += 0.1) {
        const pp = predictRunner(rr, tau);
        if (hyp(pp.x - d.x, pp.y - d.y) <= d.vmax * 0.97 * Math.max(tau - 0.15, 0.05)) { q = pp; break; }
      }
      const sp = hyp(rr.vx, rr.vy);
      const ux = sp > 1 ? rr.vx / sp : 0, uy = sp > 1 ? rr.vy / sp : 1;
      return { x: q.x - uy * plan.off, y: q.y + ux * plan.off };
    }
    case 'dir': return { x: d.x + Math.sin(plan.a) * plan.dist, y: d.y + Math.cos(plan.a) * plan.dist };
    case 'lm': return landmark(W, d);
    default: return { x: d.x, y: d.y };
  }
}

function endpoint(d, tx, ty, H) {
  const dx = tx - d.x, dy = ty - d.y, dd = hyp(dx, dy);
  const sp = hyp(d.vx, d.vy);
  let step = Math.min(dd, d.vmax * H * 0.85);
  if (sp > 1 && dd > 0.2) {
    const c = (dx * d.vx + dy * d.vy) / (dd * sp);
    step *= 1 - 0.35 * (1 - c) * 0.5 * (sp / d.vmax);
  }
  const k = dd > 1e-6 ? step / dd : 0;
  return { x: d.x + d.vx * 0.10 + dx * k, y: d.y + d.vy * 0.10 + dy * k };
}

const MAXC = 200;
function buildCache(W) {
  const C = W.cache || (W.cache = {
    cx: new Float32Array(MAXC), cy: new Float32Array(MAXC), val: new Float32Array(MAXC), tR: new Float32Array(MAXC),
    S: new Float32Array(MAXC), E: W.defs.map(() => new Float32Array(MAXC)), own: new Float32Array(MAXC), n: 0,
    end: W.defs.map(() => ({ x: 0, y: 0 })),
  });
  const rb = W.rb;
  const s = seen(W, rb, 2);
  const rr = { x: s.x + s.vx * 0.08, y: s.y + s.vy * 0.08, vx: s.vx, vy: s.vy, up: W.phase === 'run' && rb.side === 'O' };
  C.rr = rr;
  const H = HORIZON;
  const sp = hyp(rr.vx, rr.vy);
  const pH = { x: rr.x + rr.vx * Math.min(1, (sp > 8.6 ? 8.6 / sp : 1)) * H, y: rr.y + rr.vy * Math.min(1, (sp > 8.6 ? 8.6 / sp : 1)) * H };
  C.pH = pH;
  const ux = sp > 1.5 ? rr.vx / sp : 0, uy = sp > 1.5 ? rr.vy / sp : 1;
  const x0 = Math.round(rr.x / 2) * 2, y0 = Math.round(rr.y / 2) * 2;
  let n = 0;
  for (let j = 0; j < 10; j++) for (let i = 0; i < 15; i++) {
    const cx = x0 + (i - 7) * 2, cy = y0 + j * 2 - (j === 0 ? 0 : 0);
    if (Math.abs(cx) > 25 || cy < rr.y - 1 || cy > 60) continue;
    C.cx[n] = cx; C.cy[n] = cy; n++;
  }
  C.n = n;
  for (let c = 0; c < n; c++) {
    const cx = C.cx[c], cy = C.cy[c];
    const dxs = cx - pH.x, dys = cy - pH.y;
    const dist = hyp(dxs, dys);
    const cosA = sp > 1.5 ? (ux * (cx - rr.x) + uy * (cy - rr.y)) / Math.max(hyp(cx - rr.x, cy - rr.y), 0.1) : 1;
    C.tR[c] = H + dist / 8.3 + 0.4 * (1 - cosA) * 0.5 * (sp / 8.5);
    const local = 5 * Math.exp(-(dist * dist) / (2 * 2.0 * 2.0));
    C.val[c] = Math.max(0, Math.min(cy, 26) + 1.5) + local;
  }
  C.S.fill(0, 0, n);
  for (let j = 0; j < W.defs.length; j++) {
    const d = W.defs[j];
    let tp;
    if (d.plan) tp = planPoint(W, d, d.plan, rr); else tp = { x: d.x, y: d.y };
    const ep = d.engs.length ? { x: d.x + d.vx * 0.1, y: d.y + d.vy * 0.1 } : endpoint(d, tp.x, tp.y, H);
    C.end[j] = ep;
    const dl = blockDelay(W, d), inv = 1 / (d.vmax * 0.95), E = C.E[j];
    for (let c = 0; c < n; c++) {
      const td = H + hyp(C.cx[c] - ep.x, C.cy[c] - ep.y) * inv + 0.06 + dl;
      const e = Math.exp(-td / TAU);
      E[c] = e; C.S[c] += e;
    }
  }
  for (let c = 0; c < n; c++) {
    const tsoft = -TAU * Math.log(Math.max(C.S[c], 1e-12));
    C.own[c] = 1 / (1 + Math.exp(-(tsoft - C.tR[c] - 0.10) / 0.25));
  }
}

function terrScore(W, C, j, px, py) {
  const d = W.defs[j], inv = 1 / (d.vmax * 0.95), E = C.E[j];
  let sum = 0;
  for (let c = 0; c < C.n; c++) {
    const td = HORIZON + hyp(C.cx[c] - px, C.cy[c] - py) * inv + 0.06;
    const Sm = Math.max(C.S[c] - E[c], 0) + Math.exp(-td / TAU);
    const tsoft = -TAU * Math.log(Math.max(Sm, 1e-12));
    sum += C.val[c] / (1 + Math.exp(-(tsoft - C.tR[c] - 0.10) / 0.25));
  }
  return sum / 14;
}

// how close he would come to the back if he ran at full speed straight for this point while the back keeps going
function missDistance(d, tx, ty, rr) {
  const dx = tx - d.x, dy = ty - d.y, dd = hyp(dx, dy);
  if (dd < 0.05) return hyp(rr.x - d.x, rr.y - d.y);
  const ux = dx / dd, uy = dy / dd;
  let best = 99;
  for (let tau = 0.25; tau <= 2.5; tau += 0.25) {
    const run = Math.min(dd, d.vmax * 0.92 * Math.max(tau - 0.12, 0));
    const p = predictRunner(rr, tau);
    const m = hyp(d.x + ux * run - p.x, d.y + uy * run - p.y);
    if (m < best) best = m;
  }
  return best;
}

function pathPenalty(W, d, px, py) {
  let pen = 0;
  const sx = px - d.x, sy = py - d.y, sl = hyp(sx, sy);
  if (sl < 0.5) return 0;
  for (const b of W.blockers) {
    if (b.engs.length) continue;
    const bx = b.x - d.x, by = b.y - d.y;
    const along = (bx * sx + by * sy) / sl;
    if (along < 0.5 || along > sl + 1.0) continue;
    const off = Math.abs(bx * sy - by * sx) / sl;
    if (off < 1.4) pen += 1.2 * (1 - off / 1.4);
  }
  return pen;
}

function decide(W, d, C) {
  const j = W.defs.indexOf(d);
  const rr = C.rr, cRun = d.cRun;
  const cands = [];
  const taus = [0.3, 0.7, 1.2, 1.8], offs = [-2.0, -1.0, -0.4, 0.4, 1.0, 2.0];
  for (const tau of taus) for (const off of offs) cands.push({ k: 'rel', tau, off });
  for (const off of [-1.4, -0.6, 0, 0.6, 1.4]) cands.push({ k: 'icpt', off });
  for (let a = 0; a < 8; a++) cands.push({ k: 'dir', a: a * Math.PI / 4, dist: 3.5 });
  cands.push({ k: 'lm' }); cands.push({ k: 'hold' });
  const lm = landmark(W, d);
  // in the open field after a catch there is no gap to fit: pursue (less space denial, more closing on him)
  // (and on a run once the back is OPEN_RUN yd past the line, 3 Oct: only a catch used to count, so 12 yd downfield on a
  // run the free men still weighed their zone and their landmark and a quarter of them stood still; they ran 4.4 yd/s
  // behind a back running 8.5, and a run past 20 yd went the distance 63% of the time against 21% for a catch)
  const open = W.play.pass || (OPEN_RUN && rr.y > OPEN_RUN) ? 1 : 0;
  const wT = (0.30 + 0.70 * cRun) * (open ? 0.45 : 1), wP = 1.2 * cRun;
  const wM = 3.0 * cRun * (1 - ramp(hyp(rr.x - d.x, rr.y - d.y), open ? 18 : 10, open ? 30 : 18)) * (open ? 2 : 1);
  const drr = hyp(rr.x - d.x, rr.y - d.y);
  const wS = 1.3 * (1 - cRun) + 0.55 * cRun * ramp(drr, 2.5, 7);
  const close = predictRunner(rr, HORIZON + 0.25);
  const heading = hyp(d.vx, d.vy) > 1 ? Math.atan2(d.vx, d.vy) : null;
  // a man in front of the ball meets it: aiming where the back will be later turns him around to run with him
  const rsp = hyp(rr.vx, rr.vy), rux = rsp > 2 ? rr.vx / rsp : 0, ruy = rsp > 2 ? rr.vy / rsp : 0;
  const ahead = (d.x - rr.x) * rux + (d.y - rr.y) * ruy, aside = Math.abs((d.x - rr.x) * ruy - (d.y - rr.y) * rux);
  // (in the box on a run the line of scrimmage already does that; the rule is for the open field)
  const wMeet = cRun > 0.5 && ahead > 1.0 && aside < ahead * 1.2 && drr < 14 && (open || rr.y > 1) ? (open ? 2.2 : 1.0) * cRun * (1 - ramp(drr, 9, 14)) : 0;
  function score(c) {
    const p = planPoint(W, d, c, rr);
    const ep = endpoint(d, p.x, p.y, HORIZON);
    let cost = wT * terrScore(W, C, j, ep.x, ep.y);
    if (wMeet) cost += wMeet * Math.max(0, (ep.x - d.x) * rux + (ep.y - d.y) * ruy);
    cost += wP * hyp(ep.x - close.x, ep.y - close.y) / d.vmax;
    cost += wM * missDistance(d, p.x, p.y, rr);
    cost += wS * hyp(ep.x - lm.x, ep.y - lm.y);
    cost += pathPenalty(W, d, ep.x, ep.y) * (open ? 0.3 : 1);
    if (open && c.k === 'hold') cost += 3;                 // in the open field nobody stands and waits
    return { cost, p, ep };
  }
  let best = null, bc = 1e9;
  for (const c of cands) {
    const r = score(c);
    if (r.cost < bc) { bc = r.cost; best = c; }
  }
  const cur = d.plan;
  if (!cur) { d.plan = best; d.planT = W.t; return; }
  const cs = score(cur).cost;
  // changing plans costs, more for a turn-around; emergencies allow it sooner
  const pb = planPoint(W, d, best, rr), pc = planPoint(W, d, cur, rr);
  const ang = Math.abs(Math.atan2(pb.x - d.x, pb.y - d.y) - Math.atan2(pc.x - d.x, pc.y - d.y));
  const turn = Math.min(ang > Math.PI ? 2 * Math.PI - ang : ang, Math.PI) / Math.PI;
  const margin = 0.6 + 1.4 * turn;
  const dwell = W.t - d.planT;
  const emergency = cs - bc > 4 * margin;
  if (best !== cur && cs - bc > margin && (dwell >= 0.45 || emergency)) { d.plan = best; d.planT = W.t; W.switches = (W.switches || 0) + 1; }
}

function defenderMove(W, d, C) {
  const rr = C.rr;
  const plan = d.plan || { k: 'hold' };
  const p = planPoint(W, d, plan, rr);
  // a down lineman on a play-set run plays the line of scrimmage: he squeezes along it (his own depth, 1-2 yd in the
  // backfield) instead of chasing the back deep behind it, until the back comes close enough to take on
  if (W.play.src && W.play.run && isDL(d) && hyp(rr.x - d.x, rr.y - d.y) > 2.6) {
    if (d.depthCap === undefined) d.depthCap = -DL_DEPTH0 - W.R() * DL_DEPTH1;
    // (SQUEEZE: a lineman nobody has blocked knows a block is coming: the man over him went down inside, so somebody
    // is pulling. He closes down the line where he is, he does not run up the field into the kick-out's lap.)
    const cap = SQUEEZE && !d.everBlocked ? Math.max(d.depthCap, -SQUEEZE) : d.depthCap;
    if (p.y < cap) { p.y = cap; }
  }
  // smooth the aim point a little so a moving anchor does not tug sideways
  d.tx += (p.x - d.tx) * 0.5; d.ty += (p.y - d.ty) * 0.5;
  const dx = d.tx - d.x, dy = d.ty - d.y, dd = hyp(dx, dy);
  let sp = d.vmax;
  const dr = hyp(rr.x - d.x, rr.y - d.y);
  if (d.cRun < 0.9) sp *= d.job === 'pen' || d.job === 'blitz' ? 0.95 : d.job === 'man' ? 0.85 + 0.15 * d.cRun : 0.66 + 0.34 * d.cRun;   // backpedal in the shell
  const closing = (rr.x - d.x) * -rr.vx + (rr.y - d.y) * -rr.vy;      // > 0: the back is running at him
  const bd = W.play.pass ? 2.0 : 3.4;
  if (dr < bd && d.cRun > 0.5 && closing > 0) sp = Math.min(sp, d.vmax * (0.66 + 0.34 * ramp(dr, 1.0, bd)));  // break down to tackle
  sp *= clamp(dd / (d.vmax * 0.30), 0.0, 1.0) * 0.7 + 0.3 * (dd > 0.6 ? 1 : 0);
  let ux = dd > 0.05 ? dx / dd : 0, uy = dd > 0.05 ? dy / dd : 0;
  // side by side with the ball at his speed: shadowing him never closes the gap, so squeeze in on him
  const rs = hyp(rr.vx, rr.vy);
  if (d.cRun > 0.5 && rs > 5 && (W.play.pass || rr.y > 6) && dr > 1.2 && dr < 5 && dd > 0.05) {
    const along = ((d.x - rr.x) * rr.vx + (d.y - rr.y) * rr.vy) / rs;
    const par = (ux * rr.vx + uy * rr.vy) / rs;
    if (Math.abs(along) < 2.5 && par > 0.8) {
      const q = predictRunner(rr, 0.3), qx = q.x - d.x, qy = q.y - d.y, ql = Math.max(hyp(qx, qy), 0.1);
      const k = 0.6 * (1 - ramp(dr, 3.5, 5));
      ux = ux * (1 - k) + qx / ql * k; uy = uy * (1 - k) + qy / ql * k;
      const ul = Math.max(hyp(ux, uy), 1e-6); ux /= ul; uy /= ul; sp = d.vmax;
    }
  }
  // THE EDGE. The end man on the line, when the ball comes his way behind the line, does not chase it: he gets to a
  // spot outside it and a step into the backfield, so the back has to cut up inside (where the help is) or bow deep.
  d.edging = edgeOn(W, d, rr);
  if (d.edging && dr > EDGE_TAKE) {
    const s = d.edge;
    // (THE FORCE MAN SLOW-PLAYS IT while the ball is still between the tackles: he widens with it two yards off
    // the line and comes up to the line only once it is outside the tackle. A shotgun back crosses the QB's face
    // before he turns up, and that sideways step sent the play-side backer down to the line four yards outside an
    // inside run, every time: the back cut up inside him and he was behind the play. FORCE_HOLD=0 is the old rule.)
    // (he widens AHEAD of the ball - a back is faster than an end, so an end who waits to see him go by is beaten -
    // and never gives back width he has; the end is a step into the backfield, the force man at the line outside him)
    const q = predictRunner(rr, EDGE_LEAD);
    const ex = Math.max(q.x * s + EDGE_OUT + (d.force ? 0.6 : 0), d.x * s - (d.force ? 2.5 : 0), (d.force ? -99 : d.x0 * s + 1.0)) * s, ey = d.force ? clamp(rr.y + 2.2, FORCE_HOLD && rr.x * s < W.boxHalf - 0.3 ? FORCE_HOLD : 0.2, Math.max(2.2, rr.y + 1.5)) : clamp(rr.y + 1.0, -2.2, -0.4);
    const mx = ex - d.x, my = ey - d.y, ml = hyp(mx, my);
    d.tx = ex; d.ty = ey; d.meet = false; d.edgeT = W.t + 0.7;
    const v = Math.min(d.vmax, 1.0 + ml * 5);
    d.wantV = ml > 0.05 ? [mx / ml * v, my / ml * v] : [0, 0];
    return;
  }
  // The ball has turned up inside him (or come within reach): the edge is set, now he closes the hole from the
  // outside in, straight at the ball. An end who keeps widening while the back cuts up a yard away is not playing it.
  if (d.edge && d.edgeT > W.t && W.play.run && dr < EDGE_SQUEEZE && dr > 0.8 && !W.wrap) {
    const q = predictRunner(rr, clamp(dr / (d.vmax + 3), 0.1, 0.45)), mx = q.x - d.x, my = q.y - d.y, ml = Math.max(hyp(mx, my), 0.05);
    d.tx = q.x; d.ty = q.y; d.meet = false; d.edgeT = W.t + 0.3;
    d.wantV = [mx / ml * d.vmax, my / ml * d.vmax];
    return;
  }
  // ALLEY (5 Oct). The ball is running wide to his side: the corner on that side comes up OUTSIDE it, to a spot a yard
  // outside its path and a few yards in front of it, and turns it back inside to the pursuit (the force from the
  // secondary). He used to keep his deep landmark until the ball was 10-18 yd away and then arrive from the inside.
  if (ALLEY && W.play.run && d.cRun > 0.5 && (d.role === 'CB' || d.role === 'NB') && !d.engs.length && rr.y < ALLEY_Y) {
    const s = Math.sign(rr.vx), wide = Math.abs(rr.x) > 4 || Math.abs(rr.vx) > 4;
    if (wide && Math.abs(rr.vx) > 2.5 && Math.sign(d.x - rr.x) === s && Math.abs(d.x - rr.x) < 15 && dr > 1.8) {
      const q = predictRunner(rr, clamp(dr / (d.vmax + 4), 0.2, 1.0));
      const tx = clamp(q.x + s * ALLEY_OUT, -25.5, 25.5), ty = Math.max(q.y + 1.5, Math.min(d.y, q.y + 4)), mx = tx - d.x, my = ty - d.y, ml = Math.max(hyp(mx, my), 0.05);
      const v = dr < bd ? d.vmax * (0.7 + 0.3 * ramp(dr, 1.0, bd)) : d.vmax;
      d.tx = tx; d.ty = ty; d.meet = false; d.wantV = [mx / ml * v, my / ml * v];
      return;
    }
  }
  // FLOW (5 Oct). A ball running across the field near the line: a free backer or safety in front of it runs with it,
  // a step inside it and FLOW_DEPTH up the field from it (the scrape), so that wherever it turns up he is in front of
  // it. (Without it, a person who simply ran wide found 0.6 free defenders outside him when he turned the corner on
  // the runs he took ten yards or more, and gained 10 a carry to the AI back's 6: the backers fitted the gap the play
  // was drawn to, the safety waited where he expected to meet him, and nobody went with the ball.)
  if (FLOW && d.cRun > 0.5 && (d.role === 'LB' || d.role === 'NB' || (FLOW > 1 && d.role === 'S')) && Math.abs(rr.vx) > FLOW_V && Math.abs(rr.vx) > rr.vy && rr.y < FLOW_Y && d.y > rr.y + 0.5 && dr < 16 && dr > 2.5) {
    const s = Math.sign(rr.vx), q = predictRunner(rr, FLOW_LEAD), behindBall = (q.x - d.x) * s;
    if (behindBall > -1.5) {
      const tx = q.x - s * 0.8, ty = clamp(d.y, rr.y + FLOW_DEPTH, rr.y + FLOW_DEPTH + 3), mx = tx - d.x, my = ty - d.y, ml = Math.max(hyp(mx, my), 0.05);
      const v = d.vmax * clamp(ml / 1.5, 0.4, 1);
      d.tx = tx; d.ty = ty; d.meet = false; d.wantV = [mx / ml * v, my / ml * v];
      return;
    }
  }
  // THE MEET RULE. A defender who has the ball in front of him and can get across to its path before it arrives
  // squares up and drives at it. He never backs off or runs along with it: that is only for a man the ball is
  // gaining ground on (level with him or past him, or too far to the side to cut off), who takes a pursuit angle.
  if (d.cRun > 0.5 && rs > 2) {
    const rux = rr.vx / rs, ruy = rr.vy / rs;
    const ahead = (d.x - rr.x) * rux + (d.y - rr.y) * ruy, aside = Math.abs((d.x - rr.x) * ruy - (d.y - rr.y) * rux);
    const tBall = ahead / Math.min(rs + 0.8, 8.6), tHim = aside / (d.vmax * 0.9);
    // (in the box on a run the fits do the job from depth, so there the rule is only for a man right on top of the ball)
    // (a safety or corner coming up in run support is never part of the fits: he meets the ball from depth at once)
    const far = W.play.pass || rr.y > MEET_PAST || d.role === 'S' || d.role === 'CB' || d.role === 'NB' ? MEET_FAR : MEET_BOX;
    const can = ahead > (d.meet ? 0.2 : 0.6) && dr < (d.meet ? far + 2 : far) && tHim < tBall + (d.meet ? 0.35 : 0.1);
    d.meet = can;
    if (can && far === MEET_BOX && MEET_BOX_HOLD) {
      // at the line he holds his ground and takes the ball on there: no step back, no wild charge out of his fit
      const back = ux * rux + uy * ruy;
      if (back > 0) { ux -= back * rux; uy -= back * ruy; sp *= Math.max(hyp(ux, uy), 0.25); const l2 = Math.max(hyp(ux, uy), 1e-6); ux /= l2; uy /= l2; }
    } else if (can) {
      // aim where the two of them come together, he running in and the ball running on
      const tm = clamp(dr / (Math.min(rs + 0.8, 8.6) + d.vmax * 0.9), 0.1, 1.0);
      const q = predictRunner(rr, tm);
      let mx = q.x - d.x, my = q.y - d.y, ml = Math.max(hyp(mx, my), 0.05);
      mx /= ml; my /= ml;
      const back = mx * rux + my * ruy;                    // never a step away from the ball
      if (back > 0) { mx -= back * rux; my -= back * ruy; const l2 = hyp(mx, my); if (l2 > 0.05) { mx /= l2; my /= l2; } else { mx = -rux; my = -ruy; } }
      ux = mx; uy = my;
      // come downhill under control from depth, then break down and drive through him
      // (he gathers himself a few yards out, then goes through the ball: a man who stays gathered gets run around)
      // (while the ball is still behind the line a deep man fills under control: he does not know the hole yet)
      sp = d.vmax * (dr > MEET_DRIVE ? (W.play.pass || rr.y > MEET_PAST ? 0.82 : MEET_FILL) : dr > MEET_GO && dr < bd ? 0.8 : 1);
      d.tx = q.x; d.ty = q.y;
      d.wantV = [ux * sp, uy * sp];
      return;
    }
  } else d.meet = false;
  // CLOSE PURSUIT (5 Oct): a free man who has read the run and is within CLOSE_R yd of the ball goes and gets him, flat
  // out, at the earliest spot on the ball's path he can reach. (His plan weighs territory and his landmark; at a
  // couple of yards that let a safety beside a back bouncing wide drift at 2 yd/s while the back ran past him: steered
  // by a person who simply ran wide, runs gained 12 yd a carry against man coverage, where his help is the only man.)
  // (not at the line between the tackles: there the fits play the run, and a man who leaves his gap is a sold-out front)
  if (CLOSE_R && d.cRun > 0.5 && rs > 1.5 && dr < CLOSE_R && dr > 0.4 && !d.engs.length && (rr.y > CLOSE_FROM_Y || Math.abs(rr.x) > CLOSE_FROM_X)) {
    let q = null;
    for (let tau = 0.1; tau <= 1.6; tau += 0.1) { const pp = predictRunner(rr, tau); if (hyp(pp.x - d.x, pp.y - d.y) <= d.vmax * 0.95 * tau) { q = pp; break; } }
    if (!q) q = predictRunner(rr, 0.6);
    const mx = q.x - d.x, my = q.y - d.y, ml = Math.max(hyp(mx, my), 0.05);
    let v = d.vmax;
    if (dr < bd && closing > 0) v = Math.min(v, d.vmax * (0.66 + 0.34 * ramp(dr, 1.0, bd)));      // (still breaks down to tackle a man coming at him)
    d.tx = q.x; d.ty = q.y; d.wantV = [mx / ml * v, my / ml * v];
    return;
  }
  d.wantV = dd > 0.05 ? [ux * sp, uy * sp] : [0, 0];
}
const CLOSE_R = RG('CLOSE_R', 8.0), CLOSE_FROM_Y = RG('CLOSE_FROM_Y', 1.0), CLOSE_FROM_X = RG('CLOSE_FROM_X', 5.5), FLOW = RG('FLOW', 1), FLOW_V = RG('FLOW_V', 3.5), FLOW_Y = RG('FLOW_Y', 3.0), FLOW_DEPTH = RG('FLOW_DEPTH', 2.5), FLOW_LEAD = RG('FLOW_LEAD', 0.5), ALLEY = RG('ALLEY', 0), ALLEY_Y = RG('ALLEY_Y', 6), ALLEY_OUT = RG('ALLEY_OUT', 1.0);
// AROUND THE PILE (AVOID, 3 Oct). A free defender ran straight at where he wanted to be, through whatever was in the
// way. On the gun counter against 4-4 man the SAM, reading run, wanted the back at full speed for a second and a half
// and moved at 0-2 yd/s, wedged between the double team on the tackle and his own backer in a block: the hole was his
// and he never got round to it. When he is STUCK (going under half the speed he wants for AVOID_STUCK s) he looks
// AVOID_LOOK yd along his way, and with a pile there (anyone in a block) he takes the smallest turn that has a clear
// lane. (Steering round every body, or every team-mate, made the defence worse at the line: runs +0.5 yd a carry.)
const AVOID = RG('AVOID', 1), AVOID_LOOK = RG('AVOID_LOOK', 2.2), AVOID_W = RG('AVOID_W', 0.85), AVOID_STUCK = RG('AVOID_STUCK', 0.2);
const AVOID_TURNS = [0.44, -0.44, 0.87, -0.87, 1.31, -1.31];
// FOLLOW THE GUARD (COUNTER_KEY, 3 Oct): the answer to the counter, for the plays in COUNTER_KEY_PLAYS only. The gun
// counter gained 5.9 a carry with a 3.5 median, two yards clear of every other run, and against a blitz or a man call
// 13-17: the backers read run late or not at all and the hole the pullers made was nobody's. A backer who sees the
// guard pull goes with him: from CK_T s, until the back is through the line or close, every free backer who is not
// rushing runs to the hole (the side he is on fills it, the far one scrapes over the top), round any pile.
const COUNTER_KEY = RG('COUNTER_KEY', 1), CK_T = RG('CK_T', 0.5), CK_DEPTH = RG('CK_DEPTH', 1.6);
const COUNTER_KEY_PLAYS = ['c3d_counter'];
function counterKey(W, d, C) {
  if (d.role !== 'LB' || d.engs.length || d.down || isRusher(d) || W.t < CK_T) return;
  const rb = W.rb, rr = C.rr;
  if (!rb || rb.y > 0.5 || hyp(rr.x - d.x, rr.y - d.y) < 3.0) return;
  const wr = W.off.find((b) => b.pull && b.pull.kind === 'wrap');
  if (!wr || (hyp(wr.vx, wr.vy) < 1.5 && W.t < 0.8)) return;                // (he has to see the guard go)
  const tx = W.aim.x + Math.sign(d.x - W.aim.x || 1) * 0.6, ty = Math.max(CK_DEPTH, Math.min(d.y, 3.5));
  const dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.1), sp = d.vmax * clamp(dl / 1.0, 0.3, 1);
  d.wantV = [dx / dl * sp, dy / dl * sp]; d.tx = tx; d.ty = ty;
}
function avoidBodies(W, d) {
  if (d.engs.length || d.down) return;
  const [wx, wy] = d.wantV, sp = hyp(wx, wy);
  if (sp < 1.5) return;
  // (stuck: he has wanted to go and has not gone)
  if (hyp(d.vx, d.vy) < 0.5 * sp) d.stuckT = (d.stuckT || 0) + DT; else if (!d.goingRound) d.stuckT = 0;
  if (d.stuckT < AVOID_STUCK) return;
  const car = W.carrier || W.rb;
  if (car && hyp(car.x - d.x, car.y - d.y) < 2.0) return;             // (at the ball he goes through it: that is a tackle)
  const clear = (ux, uy) => {
    for (const p of W.players) {
      if (p === d || p === car || p.down) continue;
      // (a pile is a body in a block. A free blocker coming at him is not: he takes him on.)
      if (!p.engs.length) continue;
      const rx = p.x - d.x, ry = p.y - d.y, al = rx * ux + ry * uy;
      if (al < 0.2 || al > AVOID_LOOK) continue;
      if (Math.abs(ux * ry - uy * rx) < AVOID_W) return false;
    }
    return true;
  };
  const ux = wx / sp, uy = wy / sp;
  d.goingRound = false;
  if (clear(ux, uy)) { d.stuckT = 0; return; }
  for (const a of AVOID_TURNS) {
    const c = Math.cos(a), s = Math.sin(a), vx = ux * c - uy * s, vy = ux * s + uy * c;
    if (clear(vx, vy)) { d.wantV = [vx * sp, vy * sp]; d.avoided = (d.avoided || 0) + 1; d.goingRound = true; return; }
  }
}
const EDGE_ON = globalThis.EDGE_ON === undefined ? 1 : globalThis.EDGE_ON, EDGE_PAST = RG('EDGE_PAST', 4.5);
const OFF_READ = globalThis.OFF_READ === undefined ? 0.3 : +globalThis.OFF_READ;
const MAN_KEY = globalThis.MAN_KEY === undefined ? 0.40 : +globalThis.MAN_KEY;
const FORCE_HOLD = globalThis.FORCE_HOLD === undefined ? 2.2 : +globalThis.FORCE_HOLD;
const EDGE_THRUST = globalThis.EDGE_W || 2.2;   // how hard a blocked edge man fights outward (1 = as hard as any blocked man fights)
const EDGE_OUT = 1.3;        // a free edge man keeps this far outside the ball
const EDGE_SQUEEZE = 5.0;     // inside this an edge man whose ball has cut up goes and gets it
const EDGE_LEAD = globalThis.EDGE_LEAD || 0.7;       // how far ahead of the ball (s) he widens
const EDGE_ANCHOR = globalThis.EDGE_ANCHOR === undefined ? 0.3 : globalThis.EDGE_ANCHOR;   // how much of a block's push to the inside still moves a man who is setting the edge
const EDGE_TAKE = globalThis.EDGE_TAKE || 3.2;       // inside this he takes the ball on
function edgeOn(W, d, rr) {
  // (EDGE_PAST, 5 Oct: the force man keeps the ball inside him while it is still running across the field, not only
  // until it crosses the line: a runner steered wide went outside him a yard past the line and nobody else was there)
  const across = EDGE_PAST && d.force && Math.abs(rr.vx) > 1.5 * Math.max(rr.vy, 0) && rr.y < EDGE_PAST;
  if (!EDGE_ON || !d.edge || !W.play.run || (d.cRun < 0.5 && W.t < (d.force && !W.pitch ? 9 : 0.55)) || (rr.y > (d.force ? 2.0 : 1.0) && !across)) return false;
  const s = d.edge, flow = rr.vx * s, rel = (rr.x - d.x) * s;      // rel > 0: the ball is already outside him
  return flow > (d.edging ? 1.2 : 2.5) && rel > (d.force ? -15 : -8) && rel < 2.5;
}
const MEET_PAST = 2.0;       // a run is 'past the line' from here
const OPEN_RUN = RG('OPEN_RUN', 5.0), AFTER_CATCH = RG('AFTER_CATCH', 1), CATCH_REACT = RG('CATCH_REACT', 0.2);   // a run this far past the line is open field: every free man pursues (0: off)
const OPEN_PAST = RG('OPEN_PAST', 2.0), OPEN_SHED = RG('OPEN_SHED', 2.5), OPEN_SQ = RG('OPEN_SQ', 1);   // a blocked man the ball is this far past comes off his block at this rate (/s)
const MEET_BOX = globalThis.MEET_BOX || 2.6;        // before that, only a free man this close takes the ball on
const MEET_BOX_HOLD = globalThis.MEET_BOX_HOLD === undefined ? 0 : globalThis.MEET_BOX_HOLD;
const MEET_GO = globalThis.MEET_GO || 2.2;         // from here in he drives through the ball
const MEET_FILL = globalThis.MEET_FILL || 0.26;     // (0.7 for a day, 3 Oct, for gun inside zone against 4-3 Cover 2 (a median of 9.9); back to 0.55 the same night: safeties made a third of all run tackles and almost no run got past 4 yd)
const MEET_FAR = 13;         // how far in front of the ball a defender starts coming down to meet it
const MEET_DRIVE = 6.5;      // inside this he is at full speed

function defenseThink(W) {
  const C = (buildCache(W), W.cache);
  for (let i = 0; i < W.defs.length; i++) {
    const d = W.defs[i];
    d.cRun = readConf(W, d);
    if (W.dead) {
      const rb = W.rb, dr = hyp(rb.x - d.x, rb.y - d.y);
      d.wantV = W.result.why === 'tackle' && dr < 6 && dr > 0.9 ? [(rb.x - d.x) / dr * 6, (rb.y - d.y) / dr * 6] : [0, 0];
      continue;
    }
    if (d.stHold && !d.engs.length && stHolding(W, d)) continue;
    if (W.hmove && W.hmove.fooled.has(d.id) && !d.engs.length) { defenderMove(W, d, C); if (humanFooled(W, d)) continue; continue; }
    const jk = W.lane.juke;
    if (jk && jk.fooled.has(d.id) && !d.engs.length) {
      const age = W.t - jk.t0;
      defenderMove(W, d, C);
      if (age > 0.16 && age < 0.55) { d.wantV = [d.wantV[0] - jk.s * jk.nx * 5.0, d.wantV[1] - jk.s * jk.ny * 5.0]; }       // bites on the fake
      if (age >= 0.40 && age < 1.0) { d.stun = Math.max(d.stun, 0.1); d.stunF = 0.5; }                                       // and has to recover
      continue;
    }
    if (W.wrap && W.wrap.list.includes(d)) {
      const rb = W.rb, dx = rb.x - d.x, dy = rb.y - d.y, dr = Math.max(hyp(dx, dy), 0.1);
      d.wantV = [rb.vx + dx / dr * 2.5, rb.vy + dy / dr * 2.5]; d.engA = 14; d.plan = null;
      continue;
    }
    if (d.engs.length) {
      // fight the block: lean toward the ball
      const p = predictRunner(C.rr, 0.8);
      const dx = p.x - d.x, dy = p.y - d.y, dd = Math.max(hyp(dx, dy), 0.1);
      d.wantV = [dx / dd, dy / dd];
      d.edging = edgeOn(W, d, C.rr);
      if (d.edging) { d.wantV = [d.edge * 0.92, -0.39]; d.edgeT = W.t + 0.5; }        // keep the outside shoulder free and string the play out
      d.plan = null;
      continue;
    }
    // SOLD OUT FOR THE RUN: he comes downhill into his gap at the snap, then plays the ball from the line of scrimmage.
    // (Sending him on through into the backfield ran him out of more plays than it made.)
    if (W.commit === 'run' && d.shootX !== undefined && W.t < SO_SHOOT && d.y > SO_DEPTH + 0.8 && !W.wrap) {
      const dx = d.shootX - d.x, dy = SO_DEPTH - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; d.tx = d.shootX; d.ty = SO_DEPTH; d.plan = null;
      continue;
    }
    if (d.huntUntil > W.t && !W.wrap) {
      // (a lineman who won at the snap cuts the back off: he aims where the back will be when he gets there, not at him)
      const rb = W.rb, lead = d.penetrated !== undefined ? clamp(hyp(rb.x - d.x, rb.y - d.y) / Math.max(d.vmax * 0.8, 1), 0.15, 0.6) : 0.15;
      const dx = rb.x + rb.vx * lead - d.x, dy = rb.y + rb.vy * lead - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; d.tx = rb.x; d.ty = rb.y; d.plan = null;
      continue;
    }
    // Real players break off a plan at once when the play changes under them: the back is gripped, or they have run past him
    const rr = C.rr, sd = hyp(d.vx, d.vy), dr = hyp(rr.x - d.x, rr.y - d.y);
    const overrun = d.cRun > 0.5 && sd > 2 && dr < 9 && ((rr.x - d.x) * d.vx + (rr.y - d.y) * d.vy) / (sd * Math.max(dr, 0.1)) < 0.2;
    // (OPEN FIELD PURSUIT, 3 Oct: a run OPEN_RUN yd downfield that has gone past a man is a race; he takes the earliest
    // angle he can and runs it flat out. Weighing plans, a man the ball had passed stood still one time in six.)
    const passed = OPEN_RUN && W.play.run && rr.y > OPEN_RUN && hyp(rr.vx, rr.vy) > 2 && ((d.x - rr.x) * rr.vx + (d.y - rr.y) * rr.vy) / hyp(rr.vx, rr.vy) < 1.0;
    // (AFTER THE CATCH, 6 Oct: the same race for a man with a caught ball. The open-field rule was for runs only, so after
    // a catch the coverage went back to weighing run fits: the deep corner, eight yards ahead of a hitch caught on the
    // sideline, drifted at walking pace while the receiver ran 24 yd up the white line - the user's "wide open on the
    // sidelines". After a beat to see it (CATCH_REACT), every free man takes the earliest angle he can.)
    const caught = AFTER_CATCH && W.play.pass && W.pass && W.pass.result === 'caught' && W.t - (W.pass.arriveT || 0) >= CATCH_REACT;
    if (W.wrap) { d.plan = { k: 'rel', tau: 0.12, off: 0 }; d.planT = W.t; }
    else if (passed || (caught && dr > 1.2)) { d.plan = { k: 'icpt', off: 0 }; d.planT = W.t; }
    else if (overrun) { d.planT = -9; decide(W, d, C); }
    else if (!d.plan || ((W.tick + i) & 1) === 0) decide(W, d, C);
    defenderMove(W, d, C);
    if (COUNTER_KEY && W.ckey && !W.wrap) counterKey(W, d, C);
    if (AVOID && !W.wrap) avoidBodies(W, d);
  }
  if (W.tick % 2 === 0) {
    const cells = [];
    for (let c = 0; c < C.n; c++) cells.push(C.cx[c], C.cy[c], Math.round(C.own[c] * 100) / 100);
    W.dbg.push({ t: W.t, cells });
  }
}

// ---------------------------------------------------------------- physics
function integrate(W) {
  const cover = W.play.pass && (W.phase === 'pre' || W.phase === 'air');
  // (the short field, see END_SQ_PAD: how deep a defender has any reason to be while the ball is held)
  const endY = (W.opts.goal || 99) + 10, shortField = cover && W.phase === 'pre' && endY - END_SQ_PAD < END_SQ_OPEN && !W.pass?.scramble;
  let deepCap = 99;
  if (shortField) { let deepR = 0; for (const m of W.off) if (m !== W.qb && m.role !== 'OL' && released(W, m)) deepR = Math.max(deepR, m.y); deepCap = Math.min(endY - 1, (deepR + END_SQ_TOP + endY) / 2); }
  for (const p of W.players) {
    let [wx, wy] = p.wantV;
    if (shortField && p.side === 'D' && p.y > 0 && wy > 0) { const cap = Math.min(endY - 1, Math.max(deepCap, p.y0 || 0)); if (p.y >= cap - 0.5) wy = Math.min(wy, (cap - p.y) * 2); }   // (never shallower than he lined up)
    // (the lines, for everyone not carrying the ball - see STAYING IN BOUNDS: he turns along a line he cannot stop short
    // of. It held only a route's end line, a yard out and only until the throw: 12.7% of pass plays had a receiver out)
    if (W.phase !== 'ret' && p !== W.qb && !(W.rb === p && W.phase === 'run') && (p.side === 'O' || cover)) [wx, wy] = boundWant(p.x, p.y, [wx, wy], Math.max(hyp(wx, wy), 0.1), p.vx, p.vy, p.amax);
    const cap = p.vmax * (p.stun > 0 ? p.stunF : 1);
    const wl = hyp(wx, wy); if (wl > cap) { wx *= cap / wl; wy *= cap / wl; }
    let dvx = wx - p.vx, dvy = wy - p.vy;
    const dl = hyp(dvx, dvy);
    let am = (p.engA > 0 ? p.engA : p.driveUntil > W.t ? Math.max(p.amax, BREAK_A) : p.amax) * (p.stun > 0 ? 0.8 : 1);      // (driveUntil: a defender breaking on a ball he watched leave the QB's hand)
    // (stopping is quicker than starting. A coverage man in his backpedal plants and drives: how sharply is his
    // coverage rating. At 1.25 for everyone a corner bailing at 6 yd/s needed a second and a half to come back down
    // to a hitch thrown in front of him.)
    if (dvx * p.vx + dvy * p.vy < 0) am *= cover && p.plant ? p.plant : 1.25;
    const lim = am * DT;
    if (dl > lim) { dvx *= lim / dl; dvy *= lim / dl; }
    p.vx += dvx; p.vy += dvy;
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (p.side === 'D' && Math.abs(p.x) > 26.0) { p.x = Math.sign(p.x) * 26.0; if (p.vx * p.x > 0) p.vx = 0; }
    const sp = hyp(p.vx, p.vy);
    if (sp > 1.2) { const k = 0.35; p.fx += (p.vx / sp - p.fx) * k; p.fy += (p.vy / sp - p.fy) * k; const fl = hyp(p.fx, p.fy); p.fx /= fl; p.fy /= fl; }
    if (p.stun > 0) p.stun -= DT;
    if (p.tkCool > 0) p.tkCool -= DT;
    if (p.noEng > 0) p.noEng -= DT;
  }
}

function collisions(W) {
  const P = W.players;
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const min = a.r + b.r;
    if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
    const dd = hyp(dx, dy);
    if (dd >= min || dd < 1e-6) continue;
    // a puller or lead blocker slips past his own backs at the mesh (they time it so; bumping would stop the play)
    // a rusher who has won his block is past the blockers: nobody walls him off for a moment (the trainer's ring_free)
    const fresh = (q) => q.wonAt !== undefined && W.t - q.wonAt < 1.5;
    if (W.pass && (fresh(a) || fresh(b)) && a.side !== b.side && a !== W.qb && b !== W.qb) continue;
    // (and a lineman who won at the snap on a run is past his man: THE SNAP WIN. Pressed against the blocker he had just
    // beaten he went nowhere, 1-2 yd/s, wanting 6.4.)
    const pen = (q) => q.penetrated !== undefined && W.t - q.penetrated < PEN_FREE;
    if (W.play.run && (pen(a) || pen(b)) && a.side !== b.side && a !== W.rb && b !== W.rb) continue;
    const onPath = (q) => (q.pull && q.pull.i < q.pull.wps.length) || (q.lead && q.lead.i < q.lead.pts.length) || (q.pull && W.t < 1.6);
    if (W.play.run && W.phase !== 'dead' && a.side === 'O' && b.side === 'O' && (onPath(a) || onPath(b)) && (a === W.rb || b === W.rb || a === W.qb || b === W.qb)) continue;
    const engaged = a.engs.some((e) => e.b === b || e.d === b);
    const ov = (min - dd) * (engaged ? 0.6 : 0.5);
    const nx = dx / dd, ny = dy / dd;
    const wa = b.mass / (a.mass + b.mass), wb = a.mass / (a.mass + b.mass);
    a.x -= nx * ov * 2 * wa * 0.5; a.y -= ny * ov * 2 * wa * 0.5;
    b.x += nx * ov * 2 * wb * 0.5; b.y += ny * ov * 2 * wb * 0.5;
    if (!engaged) {
      const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
      if (va - vb > 0) { const k = 0.5 * (va - vb); a.vx -= nx * k * wa; a.vy -= ny * k * wa; b.vx += nx * k * wb; b.vy += ny * k * wb; }
    }
  }
}

const WRAP_LEGS = globalThis.WRAP_LEGS === undefined ? 3.6 : globalThis.WRAP_LEGS;      // leg drive of a back held by one man (x his power, 0.6-1.5)
const TK_CHASE = globalThis.TK_CHASE === undefined ? 0.95 : globalThis.TK_CHASE;
const WRAP_V = globalThis.WRAP_V || 5.2, WRAP_DEC = globalThis.WRAP_DEC || 4.0;     // a wrapped-up back still falls forward: his speed, and how fast it dies
const H_BREAK = RG('H_BREAK', 0.12), H_DRIVE = RG('H_DRIVE', 0.6), TK_DOWN_T = RG('TK_DOWN_T', 0.55);
const WRAP_HOLD_R = RG('WRAP_HOLD_R', 2.6), TK_BRING_T = RG('TK_BRING_T', 0.35), TK_BRING_V = RG('TK_BRING_V', 2.0);
// THE COLLISION (5 Oct, "the runs are too sure"). A back held by one man drove his legs forward at 2-5 yd/s for half a
// second whatever the meeting had been: a backer meeting him head-on in the backfield still gave up a yard or two, and
// 56% of all carries ended 1-3 yd, 6% for nothing or a loss (college ~30% and ~17%). Who wins the meeting now decides
// it: the runner's momentum up the field against the tackler's coming down it, at the grab, from -1 (the tackler's) to
// 1 (the runner's). The leg drive is the runner's share of it (none at -COLL_EVEN and below); a tackler who wins by
// more than COLL_BACK drives him back COLL_PUSH yd/s and has him down after COLL_DOWN_T s. Runs only.
const DIVE_CLOSE = RG('DIVE_CLOSE', -0.3);
const COLL_CARRY = RG('COLL_CARRY', 1.0), RUN_MORE = RG('RUN_MORE', 6), ARM_BREAK = RG('ARM_BREAK', 0), ARM_WIN = RG('ARM_WIN', 0.4), ARM_T = RG('ARM_T', 0.35);
// THE PILE (5 Oct, yards after contact: a back made a median 0.9 yd after the first grab, college backs
// about 2; 83% of runs ended under two or more men, and the second man's arrival was the end of it, the pile stopping
// dead). PILE_LEGS: his leg drive under two or more, divided by the weight on him, for PILE_T s, cut by each man who
// arrives downhill (his momentum against PILE_HIT); the bring-down waits while the pile still moves (faster than
// PILE_STOP up the field). A man joins the wrap within PILE_JOIN yd of him. (The fall forward after the whistle is
// already the sim's: simulate() spots him 0.9 s later where he lies, or at his furthest point if he was driven back.)
const PILE_LEGS = RG('PILE_LEGS', 5), PILE_T = RG('PILE_T', 0.8), PILE_HIT = RG('PILE_HIT', 6), PILE_STOP = RG('PILE_STOP', 0.4), PILE_JOIN = RG('PILE_JOIN', 1.1);
const COLL = RG('COLL', 1), COLL_EVEN = RG('COLL_EVEN', 0.1), COLL_BACK = RG('COLL_BACK', 0.25), COLL_PUSH = RG('COLL_PUSH', 2.4), COLL_DOWN_T = RG('COLL_DOWN_T', 0.3);
function startWrap(W, d, dive) {
  let win = 1, push = null, vPair;
  if (COLL && W.play.run && W.rb) {
    const rb = W.rb, pr = rb.mass * Math.max(0, rb.vy), pt = d.mass * Math.max(0, -d.vy) * (dive ? 0.5 : 1);
    win = (pr - pt) / Math.max(pr + pt, 1.5);
    const sd = hyp(d.vx, d.vy); push = sd > 0.5 ? [d.vx / sd, d.vy / sd] : [0, -1];
    vPair = (pr - pt) / (rb.mass + d.mass);         // (the two of them go on together with what is left of the momentum)
  }
  W.wrap = { t0: W.t, list: [d], dive: !!dive, win, push, vPair, pile: push ? clamp((win + COLL_EVEN) / (1 + COLL_EVEN), 0, 1) : 1 };
  W.events.push({ t: W.t, kind: 'wrap', who: d.label });
}
// The first man to get hold of the back rarely ends it alone: he drags, others arrive, the pile builds, then he is down.
function updateWrap(W) {
  const rb = W.rb, w = W.wrap, age = W.t - w.t0;
  for (const d of W.defs) {
    if (w.list.includes(d) || d.down || d.tkCool > 0) continue;
    if (hyp(d.x - rb.x, d.y - rb.y) < PILE_JOIN) {
      w.list.push(d); W.events.push({ t: W.t, kind: 'joins', who: d.label });
      if (w.pile !== undefined) w.pile *= clamp(1 - d.mass * Math.max(0, -d.vy) / PILE_HIT, 0, 1);     // (THE PILE: a man arriving downhill stops it)
    }
  }
  // (THE BRING-DOWN, 5 Oct. A man who has come off him, further than WRAP_HOLD_R (the reach of a man laid out at his legs, as the bodies show it), has let go; with nobody left on him he
  // is free. And a tackle takes time: the play used to end the instant a second man arrived, 0.05 s into the first
  // man's grab with the back still running at 5 yd/s, and after 0.95 s of one man hanging on even if he had fallen
  // away: a fifth of all tackles ended with the runner still going at full speed, 3% with nobody within a yard and
  // a half of him. Enough weight now brings him down once he has been held TK_BRING_T s, or at once if he is
  // already slow; one man still does it in 0.95 s if he holds on.)
  for (const d of w.list.slice()) if (hyp(d.x - rb.x, d.y - rb.y) > WRAP_HOLD_R) { w.list.splice(w.list.indexOf(d), 1); d.tkCool = 0.6; d.stun = Math.max(d.stun, 0.4); d.stunF = 0.5; W.events.push({ t: W.t, kind: 'broken', who: d.label, wrapped: true, slipped: true }); }
  if (!w.list.length) { W.wrap = null; rb.stun = 0.15; rb.stunF = 0.8; return; }
  const mass = w.list.reduce((a, d) => a + d.mass * (d.engs.length ? 0.5 : 1), 0) + (w.dive ? 0.25 : 0);
  // (THE STRUGGLE, 5 Oct: a runner on the stick. One man on him did not decide it fairly: the play was as good as over at
  // the first touch, the stick went dead and 0.95 s later the whistle blew with him on his feet. Now while one man holds
  // him he keeps the stick and fights: each moment the tackler may bring him down (TK_DOWN_T s on average once he has
  // held him 0.3 s; longer while he drives his legs, holding the sprint ring) and he may break away (H_BREAK a second,
  // times his power; more against a light man or a poor tackler, more while he drives). Two or more men bring him
  // down as before; a spin out of it is THE MOVES.)
  if (W.human && humanPlayer(W) === rb && w.list.length === 1 && mass < 1.9) {
    const d = w.list[0], H = W.human, drive = H.sprint && hyp(H.x, H.y) > 0.5 ? 1 : 0, wsk = d.wrapSk || 0;
    const hb = H_BREAK * W.tune.power * clamp(1.15 - 0.45 * wsk, 0.6, 1.3) * (d.mass < 1 ? 1.4 : d.mass > 1.3 ? 0.75 : 1) * (1 + H_DRIVE * drive) * (W.play.pass ? 0.75 : 1);
    if (age > 0.12 && W.R() < 1 - Math.exp(-hb * DT)) {
      W.wrap = null; d.tkCool = 1.0; d.stun = 0.6; d.stunF = 0.4; rb.stun = 0.25; rb.stunF = 0.8;
      W.events.push({ t: W.t, kind: 'broken', who: d.label, wrapped: true, struggle: true });
      return;
    }
    const down = TK_DOWN_T * (1 + 0.45 * drive) * (hyp(rb.vx, rb.vy) > 4 ? 1.2 : 1) / clamp(0.8 + 0.3 * wsk, 0.8, 1.2);
    if ((age > 0.3 && W.R() < 1 - Math.exp(-DT / down)) || age > 2.2) endPlay(W, 'tackle', d);
    return;
  }
  // THE ARM TACKLE (5 Oct): a lone tackler the runner beat in the meeting - side-on, flat-footed, reaching - often has
  // only an arm on him, and backs break those. Held by one man in his first ARM_T s, a runner who won the meeting by
  // more than ARM_WIN breaks free at a rate that grows with how far he won it, his power, a lighter or a poorer
  // tackler. (Only a defensive back could be run through before: the first tackle was the last, backs made 1.9 yd
  // after the first contact against ~3 in college, and a tenth of runs got 10 yd past the line against ~a fifth.)
  if (ARM_BREAK > 0 && W.play.run && w.push && w.list.length === 1 && w.win > ARM_WIN && age > 0.08 && age < ARM_T) {
    const d = w.list[0], k = ARM_BREAK * (w.win - ARM_WIN) / (1 - ARM_WIN) * W.tune.power * (d.mass < 1 ? 1.2 : d.mass > 1.3 ? 0.6 : 1) * clamp(1.15 - 0.45 * (d.wrapSk || 0), 0.6, 1.3);
    if (W.R() < 1 - Math.exp(-k * DT)) {
      W.wrap = null; d.tkCool = 1.0; d.stun = 0.6; d.stunF = 0.4; rb.stun = 0.25; rb.stunF = 0.8;
      W.events.push({ t: W.t, kind: 'broken', who: d.label, wrapped: true, arm: true });
      return;
    }
  }
  if (w.list.length === 1 && w.list[0].mass < 1.0 && age > 0.12 && W.R() < (W.play.pass ? 0.18 : 0.30) * DT * W.tune.power) {      // run through a lone light tackler
    const d = w.list[0]; W.wrap = null;
    d.tkCool = 1.0; d.stun = 0.6; d.stunF = 0.4; rb.stun = 0.3; rb.stunF = 0.75;
    W.events.push({ t: W.t, kind: 'broken', who: d.label, wrapped: true });
    return;
  }
  const pileOn = W.play.run && PILE_LEGS > 0 && w.list.length > 1 && age < PILE_T && (w.pile || 0) > 0.05 && rb.vy > PILE_STOP;
  if ((mass >= 1.9 && ((age >= TK_BRING_T && !pileOn) || (!pileOn && hyp(rb.vx, rb.vy) < TK_BRING_V))) || age > 0.95 || (w.push && w.win < -COLL_BACK && age >= COLL_DOWN_T)) endPlay(W, 'tackle', w.list[0]);
}
const TK_LAT = MG0('TK_LAT', 0.26), TK_MISS = MG0('TK_MISS', 0.7);
const SIDE_PUSH = MG0('SIDE_PUSH', 1.6);      // (0.6 for a day, 3 Oct; back to 1 the same night - see THE RUN GAME, README)
function tackles(W) {
  if (W.phase !== 'run' || W.dead) return;
  const rb = W.rb;
  if (Math.abs(rb.x) > SIDE) { endPlay(W, 'out', null); return; }
  if (rb.y > (W.opts.goal || 59)) { endPlay(W, 'touchdown', null); return; }
  // (6 Oct: a man caught from behind on the sideline is driven out of bounds; he used to drag the tackler ten yards up
  // the white line, the hitch against Cover 3 going for 28 when the corner had him at 18. SIDE_PUSH)
  if (W.wrap && Math.abs(rb.x) > SIDE - SIDE_PUSH && W.t - W.wrap.t0 >= 0.25) { endPlay(W, 'out', null); return; }
  if (W.wrap) { updateWrap(W); return; }
  const near = [];
  for (const d of W.defs) {
    if (d.down || d.tkCool > 0) continue;
    const dd = hyp(d.x - rb.x, d.y - rb.y);
    if (dd < 1.35 || (W.play.pass && dd < 1.65 && hyp(d.vx, d.vy) > 6)) near.push(d);          // a pursuer at speed reaches for a drag-down
  }
  // a chaser who cannot quite get there dives for the legs: low odds, and he is on the ground if he misses
  for (const d of W.defs) {
    if (d.down || d.tkCool > 0 || d.engs.length || near.includes(d)) continue;
    const dd = hyp(d.x - rb.x, d.y - rb.y), sd = hyp(d.vx, d.vy);
    if (dd > 2.3 || sd < 6.0 || W.t < d.diveT) continue;
    if ((rb.x - d.x) * d.vx + (rb.y - d.y) * d.vy <= 0) continue;
    // a dive is the last resort: only when the runner is pulling away from him (else he keeps running and tackles)
    const ux = (rb.x - d.x) / dd, uy = (rb.y - d.y) / dd, closing = (d.vx - rb.vx) * ux + (d.vy - rb.vy) * uy;
    // (5 Oct, THE THIRD LEVEL: on a run he dived whenever he was closing by less than 0.8 yd/s - running level with the
    // back too - and the open-field runs were chains of dives: half a dive a run past 8 yd, three in four of them
    // missed. He now keeps running unless the back is pulling away from him, as on a pass: DIVE_CLOSE.)
    if (closing > (W.play.pass ? -0.3 : DIVE_CLOSE)) continue;
    d.diveT = W.t + 0.9;
    const behind = (rb.x - d.x) * rb.vx + (rb.y - d.y) * rb.vy > 0;
    if (W.R() < (behind ? 0.16 : 0.30) * d.tack) { startWrap(W, d, true); return; }
    d.stun = 0.9; d.stunF = 0.15; d.tkCool = 0.9;
    W.events.push({ t: W.t, kind: 'broken', who: d.label, dive: true });
  }
  for (const d of near) {
    const dx = rb.x - d.x, dy = rb.y - d.y, dd = Math.max(hyp(dx, dy), 0.1);
    const rs = Math.max(hyp(rb.vx, rb.vy), 0.1);
    let lat = Math.abs(rb.vx * (dy / dd) - rb.vy * (dx / dd)) / rs;
    if ((W.play.pass || (OPEN_SQ && rb.y > OPEN_RUN)) && (rb.vx * -dx + rb.vy * -dy) > 0) lat *= 0.4;               // squared up in front of him: the angle matters less       // how far sideways of the tackler he is moving
    // (and on a run in the open field, OPEN_SQ 3 Oct: only a catch counted, so the safety meeting a back head-on 8 yd
    // downfield missed a quarter of his tries and a corner a third; the long runs were the last man missing)
    const behind = (rb.x - d.x) * rb.vx + (rb.y - d.y) * rb.vy > 0;           // chasing from behind: an arm tackle at best
    const wsk = d.wrapSk || 0;                             // (a good tackler breaks down and takes the angle away; a poor one lunges)
    let p = 0.97 * d.tack * (1 - TK_LAT * clamp(1 - 0.5 * wsk, 0.4, 1.4) * lat) - (rs > 8 ? 0.03 : 0) + 0.06 * (near.length - 1);
    if (behind) p *= 0.88;
    if (behind && W.play.run && rb.y > 8 && TK_CHASE) p = Math.max(p, TK_CHASE * d.tack);        // run down from behind in the open field: he gets dragged down
    if (dd > 0.95) p *= 0.92;
    if (rb.stun > 0) p += 0.08;
    p = clamp(p, 0.3, 0.98);
    // (TK_MISS, 3 Oct: a free man in reach of the back missed 30-40% of his tries, about twice what football sees, and
    // the long runs were chains of misses: five to seven of them on a 50-yard run. A free tackler misses this share of
    // what he used to. The juke and a man who is being blocked are as they were.)
    if (!d.engs.length) p = 1 - (1 - p) * TK_MISS;
    // a man who is being blocked can only reach out an arm as the back brushes past him (the play-set runs: a kick-out
    // or trap target is engaged right beside the hole, and a free tackle roll there made the blocked man the tackler)
    if (d.engs.length) p = W.play.src ? (dd < 1.0 ? ((d.edging || d.edgeT > W.t) && !(KICK_HOLDS && d.engs.some((e) => sealedFrom(e.b, d, rb))) ? 0.4 : 0.12) * armOdds(d) : 0) : Math.max(p * 0.3, 0.3);
    if (W.play.pass) p = clamp(p * 1.1 + 0.08, 0.55, 0.98);          // an open-field tackle on a receiver: the defender is squared up more often than on a back in traffic
    const jk = W.lane.juke;
    if (jk && jk.fooled.has(d.id) && W.t - jk.t0 > 0.12) p *= clamp(0.4 + 0.3 * wsk, 0.2, 0.75);
    if (W.hmove && W.hmove.kind !== 'dive') p = humanMoveOdds(W, d, p);
    // (a safety who has come through him at speed levels him: he is down where he is hit, not wrapped and dragged)
    if (W.R() < p) {
      if (d.huntUntil > W.t && W.pass && hyp(d.vx - rb.vx, d.vy - rb.vy) > 4.5) { rb.vx *= 0.3; rb.vy *= 0.3; W.pass.leveled = true; W.pass.hitBy = d.label; W.events.push({ t: W.t, kind: 'hit', who: d.label, on: rb.label, speed: Math.round(hyp(d.vx - rb.vx, d.vy - rb.vy) * 10) / 10, after: true }); endPlay(W, 'tackle', d); return; }
      startWrap(W, d); return;
    }
    if (jk && jk.fooled.has(d.id)) { d.stun = 0.5; d.stunF = 0.5; }
    if (W.hmove && (W.hmove.fooled.has(d.id) || W.hmove.spunOff === d)) { d.stun = 0.65; d.stunF = 0.4; d.tkCool = 0.7; }
    const grab = W.play.pass && behind; d.tkCool = grab ? 0.3 : 0.45; d.stun = grab ? 0.12 : 0.35; d.stunF = 0.5; rb.stun = d.engs.length ? 0.25 : BRK_STUN_T; rb.stunF = d.engs.length ? 0.85 : BRK_STUN_F;      // (a blocked man's arm is a brush, not a hit)
    W.events.push({ t: W.t, kind: 'broken', who: d.label });
  }
}

function endPlay(W, why, d) {
  // a QB who tucked it and was brought down before he crossed the line was sacked
  if (why === 'tackle' && W.pass && W.pass.tucked && W.rb === W.qb && Math.max(W.qb.y, W.maxY === undefined ? -9 : W.maxY) < -0.3) { why = 'sack'; W.pass.sacked = true; W.pass.sacker = d; }
  W.dead = true; W.deadT = W.t; W.phase = 'dead';
  W.result = { switches: W.switches || 0, why, tackler: d ? d.label : null, tacklerRole: d ? d.role : null, yards: W.rb.y, t: W.t, cuts: W.cutCount, x: W.rb.x };
  W.result.finishers = W.wrap ? W.wrap.list.map((q) => q.label) : d ? [d.label] : [];
  W.events.push({ t: W.t, kind: why, who: d ? d.label : null });
  for (const e of W.engs.slice()) releaseEng(W, e, false);
  for (const p of W.players) p.wantV = [0, 0];
  if (why === 'tackle') { W.rb.engA = 16; if (d) d.engA = 12; }        // a tackled back falls forward a yard or so and is down
}

// ---------------------------------------------------------------- one tick
function offenseThink(W) {
  const t = W.t;
  const qb = W.qb;
  if (W.dead) { for (const p of W.off) p.wantV = [0, 0]; return; }
  if (W.phase === 'pre' && W.play.src) rbPre(W);
  else if (W.phase === 'pre') {
    const to = W.play.qbTo === undefined ? [0.25, -2.6] : W.play.qbTo;
    if (to) {
      const tx = to[0] * W.fl, ty = to[1], dx = tx - qb.x, dy = ty - qb.y, dd = hyp(dx, dy);
      qb.wantV = dd > 0.1 ? [dx / dd * 3.6, dy / dd * 3.6] : [0, 0];
    } else qb.wantV = [0, 0];
    rbPre(W);
  } else {
    qb.wantV = W.play.src ? (W.t - W.handoffT < 1.2 ? [-(Math.sign(W.aim.x) || 1) * 2.4, -0.3] : [0, 0]) : [-1.6, -0.8];   // the fake away
    if (W.wrap) {
      const w = W.wrap, age = t - w.t0, sp = hyp(W.rb.vx, W.rb.vy), msum = w.list.reduce((q, d) => q + d.mass, 0);
      let cap = Math.max(0.4, Math.min(sp, (W.play.pass ? 5.2 : WRAP_V) * Math.pow(1.0 / msum, 1.3)) - (W.play.pass ? 4.0 : WRAP_DEC) * age);
      if (w.vPair !== undefined) cap = Math.min(cap, Math.max(0.4, w.vPair * COLL_CARRY - WRAP_DEC * age));     // (THE COLLISION: what the meeting left him)
      W.rb.wantV = sp > 0.3 ? [W.rb.vx / sp * cap, W.rb.vy / sp * cap] : [0, cap];
      // a back with one man on him keeps his legs driving and falls forward - as far as he won the meeting
      if (W.play.run && w.push && w.win < -COLL_BACK && age < 0.4) {
        const k = COLL_PUSH * Math.min(1, -w.win); W.rb.wantV = [w.push[0] * k, w.push[1] * k]; W.rb.engA = 12;
      } else if (W.play.run && WRAP_LEGS > 0 && w.list.length === 1 && age < 0.5) {
        const share = w.push ? clamp((w.win + COLL_EVEN) / (1 + COLL_EVEN), 0, 1) : 1;
        const k = Math.max(cap, WRAP_LEGS * W.tune.power * share), lx = W.rb.wantV[0] * 0.5, ly = Math.abs(W.rb.wantV[1]) * 0.5 + cap * 0.5, ll = Math.max(hyp(lx, ly), 0.1);
        W.rb.wantV = [lx / ll * k, ly / ll * k]; W.rb.engA = 12;
      } else if (W.play.run && PILE_LEGS > 0 && w.list.length > 1 && age < PILE_T && (w.pile || 0) > 0.05) {
        // THE PILE (5 Oct): with two or more on him he still drives his legs for a moment, less the more weight there is
        const k = Math.max(cap, PILE_LEGS * W.tune.power * w.pile / Math.max(1, msum)), lx = W.rb.wantV[0] * 0.3, ll = Math.max(hyp(lx, k), 0.1);
        W.rb.wantV = [lx / ll * k, k * k / ll]; W.rb.engA = 12;
      }
    } else if (W.human) humanLane(W);
    else rbRun(W);
  }
  if (W.tick % 3 === 0) { if (W.play.src) runBlocks(W); else assignBlocks(W); }
  for (const b of W.blockers) blockerMove(W, b);
  if (W.phase === 'pre' && W.pitch) { const k = Math.min(1, (t - W.pitch.t0) / 0.4); W.ball.x = qb.x + (W.rb.x - qb.x) * k; W.ball.y = qb.y + (W.rb.y - qb.y) * k; }
  else if (W.phase === 'pre' && W.play.src && W.play.src.exchange === 'direct') { const k = Math.min(1, W.t / 0.3); W.ball.x = W.rb.x * k; W.ball.y = -0.3 + (W.rb.y + 0.3) * k; }
  else { W.ball.x = W.phase === 'pre' ? qb.x + 0.3 : W.rb.x; W.ball.y = W.phase === 'pre' ? qb.y - 0.2 : W.rb.y; }
}

function passStep(W) {
  const P = W.pass;
  // (when each defender came free past the line: the QB does not feel him the instant it happens)
  if (W.phase === 'pre') for (const d of W.defs) { if (!d.engs.length && !d.down && d.y <= 0.5) { if (d.freeAt === undefined) d.freeAt = W.t; } else d.freeAt = undefined; }
  if (RUSH_EACH && W.phase === 'pre') {
    for (const d of W.defs) {
      if (!isRusher(d) || d.down) continue;
      if (d.winT === undefined) d.winT = Math.max(W.t + 0.4, rushClock(W, d, W.R));      // (a man who joined the rush late: a green dog)
      if (d.pickupT !== undefined && W.t >= d.pickupT) {
        if (d.engs.length) { for (const e of d.engs.slice()) releaseEng(W, e, true); d.noEng = 0.8; if (RUSH_BURST) { const dx = W.qb.x - d.x, dy = W.qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1), v = d.vmax * RUSH_BURST * 0.7; d.stun = 0; d.vx = dx / dl * v; d.vy = dy / dl * v; } }
        d.pickupT = undefined;
      }
      if (d.wonAt !== undefined || W.t < d.winT) continue;
      if (!d.engs.length) { d.wonAt = W.t; continue; }                                 // nobody on him: he was never blocked
      // two men on him: he has to split it, and that takes longer
      if (d.engs.length > 1 && !d.splitTry) { d.splitTry = true; d.winT = W.t + RUSH_DOUBLE * (0.6 + 0.8 * W.R()); continue; }
      for (const e of d.engs.slice()) releaseEng(W, e, true);
      d.noEng = 2.0; d.wonAt = W.t; if (!P.won) { P.won = d; P.winAt = W.t; }
      W.events.push({ t: W.t, kind: 'pressure', who: d.label });
      if (RUSH_BURST) { const dx = W.qb.x - d.x, dy = W.qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1), v = d.vmax * RUSH_BURST; d.stun = 0; d.vx = dx / dl * v; d.vy = dy / dl * v; }
    }
  }
  if (!RUSH_EACH && W.phase === 'pre' && P.win && !P.won && W.t >= P.winAt) {
    const rs = W.defs.filter((d) => isRusher(d) && !d.down);
    const d = rs[Math.floor(W.R() * rs.length)];
    if (d) {
      for (const e of d.engs.slice()) releaseEng(W, e, true); d.noEng = 2.0; P.won = d; d.wonAt = W.t; W.events.push({ t: W.t, kind: 'pressure', who: d.label });
      // He has beaten his man: he comes off the block running, not from a standstill a yard past the line (a rusher who
      // won at 1.0 s used to need another 1.3 s to cover six yards, and the ball was long gone).
      if (RUSH_BURST) { const dx = W.qb.x - d.x, dy = W.qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1), v = d.vmax * RUSH_BURST; d.stun = 0; d.vx = dx / dl * v; d.vy = dy / dl * v; }
    }
  }
  if (W.phase === 'pre') {
    if (W.tick % 3 === 0) passProtect(W);
    if (BACK_PICK) backPickup(W);
    for (const p of W.off) if (p !== W.qb) {
      if (released(W, p) && p.relT === undefined) p.relT = W.t;          // when he got out on his route
      if (released(W, p) && p.engs.length) for (const e of p.engs.slice()) releaseEng(W, e, false);
      passBlockerMove(W, p);
    }
    if (W.human) humanQB(W); else qbThink(W);
    if (W.phase === 'pre') coverThink(W);
  }
  if (W.phase === 'air') {
    for (const p of W.off) if (p !== W.qb && !released(W, p)) passBlockerMove(W, p);
    airThink(W);
  }
}
function step(W) {
  snap(W);
  if (W.phase === 'run' && (W.maxY === undefined || W.rb.y > W.maxY)) W.maxY = W.rb.y;
  if (W.play.pass && (W.phase === 'pre' || W.phase === 'air')) passStep(W);
  else if (W.phase === 'ret') returnThink(W);
  else { offenseThink(W); defenseThink(W); }
  if (W.phase !== 'ret') engagements(W);
  if (W.human) humanMove(W);
  if (W.dead && W.result && W.result.dive) for (const p of W.players) if (p !== W.rb) p.wantV = [0, 0];
  integrate(W);
  if (W.human && W.human.boosted) { W.human.boosted.amax = W.human.amax0; W.human.boosted = null; }
  collisions(W);
  if (W.play.pass && W.phase === 'pre') passTackles(W); else if (W.phase === 'ret') returnTackles(W); else tackles(W);
  W.t += DT; W.tick++;
  record(W);
}

function record(W) {
  const n = W.players.length;
  const f = new Float32Array(n * 6 + 4);
  for (const p of W.players) {
    const i = p.id * 6;
    f[i] = p.x; f[i + 1] = p.y; f[i + 2] = p.vx; f[i + 3] = p.vy;
    f[i + 4] = p.side === 'D' ? p.tx : 0; f[i + 5] = p.side === 'D' ? p.ty : 0;
  }
  f[n * 6] = W.ball.x; f[n * 6 + 1] = W.ball.y; f[n * 6 + 2] = W.lane.theta; f[n * 6 + 3] = W.phase === 'run' ? 1 : 0;
  W.frames.push(f);
  W.frameEngs = W.frameEngs || [];
  // (a receiver and the man pressing him are in contact while the jam lasts)
  W.frameEngs.push(W.engs.map((e) => [e.b.id, e.d.id]).concat(W.play.pass && W.phase === 'pre' ? W.off.filter((m) => m.pressBy && m.jamUntil > W.t).map((m) => [m.id, m.pressBy.id]) : []));
  W.frameOwner = W.frameOwner || [];
  W.frameOwner.push(W.phase === 'pre' ? (W.pitch ? 1 : 0) : W.phase === 'air' ? 1 : (W.pass && W.pass.result && W.pass.result !== 'caught' && !(W.pass.result === 'intercepted' && W.ret) ? 3 : 2));
  W.frameCarrier = W.frameCarrier || [];
  W.frameCarrier.push(W.rb ? W.rb.id : -1);
  W.frameWraps = W.frameWraps || [];
  if (W.wrap) W.frameWraps.push(W.wrap.list.map((d) => d.id));
  else if (W.dead && W.result && W.result.why === 'tackle') W.frameWraps.push(W.defs.filter((d) => hyp(d.x - W.rb.x, d.y - W.rb.y) < 2.6).map((d) => d.id));
  else W.frameWraps.push([]);
  W.frameFan = W.frameFan || [];
  W.frameFan.push(W.laneFan ? W.laneFan.map((l) => Math.round(l.ey * 10) / 10) : null);
  W.framePath = W.framePath || [];
  W.framePath.push(W.lane.pts ? W.lane.pts.slice(0, 14).map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]) : null);
}

function simulate(seed, opts) {
  const W = createWorld(seed, opts);
  record(W);
  const maxT = 9.0;
  const hook = opts && opts.onStep;                          // (the sweep samples the play as it goes)
  // (an interception return gets the time to finish, and so does a runner still loose in the open field: a 75-yd run
  // takes 9-10 s, and the 9 s limit stopped breakaways short of the end zone as "play stopped", 5 Oct)
  const loose = () => W.phase === 'run' && !W.wrap && W.rb && W.rb.y > 5 && hyp(W.rb.vx, W.rb.vy) > 3;
  while (W.t < (W.phase === 'ret' ? maxT + RET_MAX : loose() ? maxT + RUN_MORE : maxT)) {
    step(W);
    if (hook) hook(W);
    if (W.dead && W.t - W.deadT > 0.9) break;
  }
  if (!W.result) endPlay(W, 'time', null);
  if (W.pass && ['incomplete', 'intercepted'].includes(W.result.why)) W.result.yards = 0;
  else W.result.yards = W.result.why === 'tackle' ? Math.max(W.rb.y, W.maxY || -9) : W.rb.y;
  W.result.x = W.rb.x;
  if (W.pass) W.result.pass = { thrown: W.pass.throwT >= 0 && !W.pass.away, result: W.pass.result || (W.pass.sacked ? 'sack' : W.pass.tucked ? 'run' : null), throwType: W.pass.kind >= 0 ? THROWS[W.pass.kind] : null, catchType: W.pass.catchName || null, target: W.pass.target ? W.pass.target.label : null, airYards: W.pass.land && W.pass.target ? Math.round(W.pass.land.y * 10) / 10 : null, throwT: W.pass.throwT, sep: W.pass.sep };      // forward progress
  return W;
}

// ================================================================ THE GAME'S RUN PLAYS
// The game's 23 run plays (runplays.js, from the curated play set): formation, the back's path to the mesh, the point of
// attack, pulls (kick or wrap), lead blocks and the toss. Who blocks whom is decided at the snap from where the defence
// lines up, by the play's scheme (zone, wide zone, gap, iso), so every down lineman has a man:
//   zone/iso   each blocker takes the down lineman head-up or in his play-side gap; an uncovered man doubles the next man
//              over and climbs to a linebacker; wide zone reaches (a wider play-side window)
//   gap        the play side blocks down (head-up or the inside gap), the centre blocks back, pullers kick out the end
//              man or wrap for the linebacker, the trap guard kicks the first down lineman past the centre
//   leads      the fullback's (or tight end's) job from the play: kick out the end, the backside end, the force man, a backer
//   everybody  whoever is still left over is taken by the nearest free blocker (a cutoff); receivers stalk the man on them
const RUN_PLAYS = G.ORACLE_RUN_PLAYS || ((typeof module !== 'undefined' && typeof require === 'function') ? require('./runplays.js') : []);
for (const rp of RUN_PLAYS) {
  const base = { run: true, src: rp, form: 'run', aim: { x: rp.poa[0], y: rp.poa[1] }, mesh: { x: rp.mesh[0], y: rp.mesh[1] }, hand: rp.exchange === 'toss' ? 'pitch' : 'hand' };
  PLAYS['r-' + rp.id] = { id: 'r-' + rp.id, name: rp.name + ' (' + rp.formation + ')', flip: false, ...base };
  PLAYS['r-' + rp.id + '-m'] = { id: 'r-' + rp.id + '-m', name: rp.name + ' (' + rp.formation + ', flipped)', flip: true, ...base };
}
// A MISSED TACKLE COSTS THE RUNNER SOMETHING. He kept 85% of his speed for a quarter second, so one miss by the last
// man was a touchdown: nobody behind him could make up the ground. That is where the long runs from the shotgun
// came from (5-11 yd gained after a miss, against 2-3 under centre where the next man is beside him). He stumbles
// for longer now (BRK_STUN_T at BRK_STUN_F of his speed): the pursuit gets a second chance.
const BRK_STUN_T = RG('BRK_STUN_T', 0.3), BRK_STUN_F = RG('BRK_STUN_F', 0.7);
const DL_DEPTH0 = RG('DL_DEPTH0', 1.0), DL_DEPTH1 = RG('DL_DEPTH1', 1.2), SQUEEZE = RG('SQUEEZE', 0.4);
const KICK_HOLDS = RG('KICK_HOLDS', 1);
// is the blocker between this defender and the man with the ball?
function sealedFrom(b, d, rb) { const bx = b.x - d.x, by = b.y - d.y, rx = rb.x - d.x, ry = rb.y - d.y; return (bx * rx + by * ry) / Math.max(hyp(bx, by) * hyp(rx, ry), 1e-6) > 0.4; }
const COMBO_SIDE = RG('COMBO_SIDE', 1), HIT_FREE = RG('HIT_FREE', 1);
const COMBO_DRIVEN = RG('COMBO_DRIVEN', 1.0), LEAD_SEE = RG('LEAD_SEE', 5.0);
// WHAT A BETTER LINE BUYS (olwhy.js). A line's rating touched one thing: its strength in a block it already had. That
// part works (a standard line moves a blocked lineman 0.56 yd by the time the back reaches the line and an elite one
// 0.99; short runs stopped by a man who got off his block fall from 23% of runs to 11%). What it did not touch:
//   OL_FIT      getting to a backer was rating-blind. At every tier half a lineman was on a backer when the back
//               reached the line, 1.3 backers stood free in front of him, and 0.9 linemen were on their way to a
//               backer three yards off. So the better the line, the more of its short runs ended on a man nobody
//               had blocked (20% of runs standard, 24% elite), and an elite line was stuffed as often as a standard
//               one. A lineman's rating is now also how far off he can get his hands on a man in space (a defensive
//               lineman across from him at the snap is the same for everybody).
//   ARM_GRADE   a defender who is being blocked can reach out an arm at the back as he goes by: 12% (40% for an edge
//               man), whoever was blocking him. It is now worth his strength against the strength of the men on
//               him. (Small: those arms bring the back down one time in twenty-five.)
// (Tried and removed: sending the lineman to where the backer will be instead of where he is. It cost every tier
// 0.2 yd a carry: the backer is reacting to the back, and a lineman who runs at his next step is wrong by the time
// he gets there.)
// THE IDLE LINEMEN (olidle.js). When the back reached the line 2.1 of the five linemen were blocking nobody:
//   1.2  had LOST their block. A block was lost at the same rate anywhere on the field from a third of a second
//        after contact: 1.9 a run, a quarter of them before the hand-off, two in three with the ball more than four
//        yards away. A defender gets off a block to make a play, when the ball comes to him. SHED_FAR: with the ball
//        not yet handed off, or SHED_R yards away, he gets off at that share of the rate; all of it inside SHED_NEAR.
//   0.5  had LEFT A DOUBLE TEAM to go and get a backer, most of them three yards from him and slower than he is.
//        One second into the play every double team broke up whatever the backer was doing (COMBO_CLOCK): now the
//        second man stays on it until the backer comes to him or the lineman has been driven off the ball.
//        And a lineman going for a man in space had a shorter reach (1.35 yd) than a fullback or a puller doing the
//        same thing (1.6): he could run beside a backer for a second, a yard and a half off, and never get him.
//        CLIMB_REACH is the same 1.6.
//   0.5  never had a man: pullers still on their way (the counter's wrapper), a second man who never got to his
//        double team. Not changed here.
// After: 1.56 idle, 0.69 linemen on a backer or a defensive back (0.60), 1.4 blocks lost a run (12% before the
// hand-off), and 3.47 yd a carry against 2.86 (a long run counted as 15), stuffed 12% against 15%.
// (4 Oct, THE DIALS: ten defaults moved together for +1.7 yd a snap with everyone standard - RUN_SHED 0.8->0.65,
// CLIMB_REACH 1.6->2.0, MEET_FILL 0.55->0.48, TK_MISS 1->1.25, TK_LAT 0.22->0.26, BRK_STUN_T 0.35->0.3, QB_ARR_W0
// 0.25->0.4, AIR_SEE 0.28->0.34, BREAK_A 8.5->8, RUSH_TAU 4.5->4. See README, THE DIALS.)
// (5 Oct, closer to college: five of them about halfway back - RUN_SHED 0.75, CLIMB_REACH 1.8, TK_MISS 1.12,
// AIR_SEE 0.31, BREAK_A 8.25 - with the game's parity 0.5: 15-minute games score ~32 a team, not 39. README.)
// (5 Oct, the runs too sure: THE SNAP WIN and THE COLLISION took runs for nothing or a loss from 6% to 14%, and three
// dials gave the yards back at the second level - CLIMB_REACH 1.8 -> 2.0, MEET_FILL 0.48 -> 0.42, TK_MISS 1.12 -> 1.25:
// 5.1 a carry and 32 points a team as before. README, THE RUNS TOO SURE.)
// (5 Oct, yards after contact: THE PILE and a joining distance of 1.1 yd, with SNAP_WIN 0.14, CLIMB_REACH 2.2,
// MEET_FILL 0.36 and TK_MISS 0.85 - fewer runs bunched at 1-3 yd, fewer breakaways, the same 5.3 a carry. README.)
// (5 Oct, the second level: safeties made half the first contacts 2-5 yd past the line; MEET_FILL 0.26 holds them back
// while the ball is behind it, SNAP_WIN 0.20 and COLL_EVEN 0.1 bring stuffs to 18%, TK_MISS 0.7, AIR_SEE 0.33 keep the
// run and the pass even. README, THE SECOND LEVEL.)
const RUN_SHED = RG('RUN_SHED', 0.75), SHED_FAR = RG('SHED_FAR', 0.3), SHED_R = RG('SHED_R', 6.0), SHED_NEAR = RG('SHED_NEAR', 2.5), COMBO_CLOCK = RG('COMBO_CLOCK', 0), CLIMB_REACH = RG('CLIMB_REACH', 2.2);
// THE SNAP WIN (5 Oct, "the runs are too sure"). A run block could not be lost in its first 0.35 s, and before the
// hand-off only at SHED_FAR of the rate, so a defensive lineman never beat his man at the snap and met the back in the
// backfield: a fifth of carries were first wrapped behind the line (college ~40%), and runs ended for nothing or a loss
// 6-8% of the time (college ~17%). Each down lineman on a run now has one chance at the snap, SNAP_WIN times his
// rating against his blocker's (to the SNAP_GRADE power), 0.3 of it against a double team, half again against a run
// sell-out; if he wins he is off the block between SNAP_T0 and SNAP_T1 s, with the ball still in the backfield, and
// goes straight for the back for PEN_T s (the hunt: no squeezing along the line, no breaking down).
const SNAP_WIN = RG('SNAP_WIN', 0.20), SNAP_GRADE = RG('SNAP_GRADE', 2), SNAP_T0 = RG('SNAP_T0', 0.25), SNAP_T1 = RG('SNAP_T1', 0.5), PEN_T = RG('PEN_T', 0.9), PEN_FREE = RG('PEN_FREE', 0.5);
const ARM_GRADE = RG('ARM_GRADE', 1.5), ARM_EVEN = RG('ARM_EVEN', 1.05), OL_FIT = RG('OL_FIT', 0.25);
function armOdds(d) {
  if (!ARM_GRADE) return 1;
  let bm = 0; for (const e of d.engs) bm += e.b.mass * (e.b.grade || 1) * (e.b.role === 'OL' ? 1 : 0.8);
  return Math.pow(clamp(d.mass * (d.grade || 1) / Math.max(bm, 0.3) / ARM_EVEN, 0.35, 1.5), ARM_GRADE);
}
// COUNTER. Why it works on a field and did not here. On a field the tailback is seven yards deep, takes one step the
// wrong way, and gets the ball about five yards deep a full second after the snap: by then the guard has kicked out
// the end (about 1.0-1.1 s) and the tackle is turning up into the hole (about 1.5 s), and the back hits it behind
// him at 1.9-2.0 s. Nobody is "vacated": the centre blocks back on the tackle the pulling guard left, the fullback
// or the tight end takes the backside end, the play side blocks down with the angle, and the backers have taken a
// step with the back's jab. The pullers are not fast. The back is late and deep, on purpose.
// Here the back was drawn 4.8-6.5 yd deep and took the ball 2.4-3.5 yd deep at 0.74-1.0 s. He was at the line at
// 1.5-1.8 s; the wrapper turned up at 1.85-2.0 s and was BEHIND him on 95-99% of under-centre counters; from the
// heavy set the ball was in his hands before the kick-out had landed, so the end it was meant for hit him first.
//   CTR_MESH    under centre with a fullback to fill behind the pullers, he takes the ball this deep (the back,
//               his path and the hand-off move back together, and the QB gets to him: arm's length, not two yards)
//   CTR_HOLD    the backers and the line read it this much later: his first step is the other way
//   CTR_PULL    a puller on a counter runs a flatter path (this deep): the wrapper is in the hole a quarter second sooner
//   CTR_FOLLOW  he paces his run so that he reaches the hole just behind the wrapper (CTR_GAP), never slower than
//               CTR_PACE_MIN. He does NOT wait: a back standing in the backfield is run down by whoever is free
//   SQUEEZE     a lineman nobody has blocked closes down the line; he does not run up the field at the mesh
//   KICK_HOLDS  a man who has been kicked out has the blocker between him and the ball: he does not come off it
//               as if the ball were on his free shoulder
// From the shotgun the hand-off stays where it is drawn: with no fullback the backside end is nobody's, and a later
// back is his.
// THE PLAYS THE DEFENCE KNOWS (10 Oct, the day SimCFB goes public. The owner: "if there is one particular busted play
// it's fine to give defense a slight nudge against it. But i dont want massive rebalancing.") Outside Zone and Toss
// Sweep from the I formation went 7.2-8.3 yd a carry against the CPU's normal calls (12 against its 4-3 Cover 3), when
// the other runs went 2.4-6.8 and the same plays from two tight ends 5-6. The fullback arcs to the force man and blocks
// him, the force man (rightly) keeps the ball inside him, and the back cuts up between him and the end into an alley
// the backers have not reached yet: one carry in nine went for 20+. So on these two plays only (and their mirrors) every
// defender reads the run KNOWN_READ s sooner, as a defence does a play it has seen on film all week: the backers and the
// safety get to the alley in time. Same calls on the sim: 7.2 -> 4.2 and 6.7 -> 4.4 a carry, the 20+ runs 11% -> 5%; in
// games, where these plays gain more, 400 CPU games 7.4 -> 5.1 and 7.5 -> 5.9, 300 coach-called games 9.6 -> 6.1 and
// 8.2 -> 5.4 - near the top of the other runs' range (CPU 2.2-6.5, coach-called 2.8-8.2). Nothing else moves.
const KNOWN_READ = { c2b_outside_zone: RG('KNOWN_READ', 0.25), c2b_toss_sweep: RG('KNOWN_READ', 0.25) };
const CTR_MESH = RG('CTR_MESH', 4.4), CTR_HOLD = RG('CTR_HOLD', 0.25), CTR_FOLLOW = RG('CTR_FOLLOW', 1), CTR_PULL = RG('CTR_PULL', 1.1), CTR_FOLLOW_T = RG('CTR_FOLLOW_T', 1.2), CTR_PACE_MIN = RG('CTR_PACE_MIN', 4.5), CTR_GAP = RG('CTR_GAP', 0.15);
const GAP_PACE = RG('GAP_PACE', 1), GAP_DEEP = RG('GAP_DEEP', 1), BOUNCE = RG('BOUNCE', 1), BOUNCE_W = RG('BOUNCE_W', 0.35), BOUNCE_EY = RG('BOUNCE_EY', 3.0), BOUNCE_MIN = RG('BOUNCE_MIN', 0.4);
const isCounter = (src) => src.players.some((q) => q.pull && q.pull.kind === 'kick') && src.players.some((q) => q.pull && q.pull.kind === 'wrap');
const PULL_SPEED = +(G.PULL_SPEED || 6.4), PULL_ACCEL = +(G.PULL_ACCEL || 7.5), PULL_DEPTH = +(G.PULL_DEPTH || 1.7), PULL_SEE = +(G.PULL_SEE || 3.5);
const roleOf = (pos) => (pos === 'OL' ? 'OL' : pos === 'QB' ? 'QB' : pos === 'RB' ? 'RB' : pos === 'FB' ? 'FB' : pos === 'TE' ? 'TE' : 'WR');
const isDL = (d) => d.role === 'DE' || d.role === 'DT';

function buildRunPlay(W, play, add, J, fl) {
  const src = play.src, F = ([x, y]) => [x * fl, y];
  for (const q of src.players) {
    const label = q.pos === 'OL' ? (play.flip && SWAP[q.label] ? SWAP[q.label] : q.label) : q.pos === 'QB' ? 'QB' : q.pos === 'RB' ? 'RB' : q.label;
    const p = add('O', roleOf(q.pos), label, q.x * fl, q.y + (q.pos === 'RB' ? J(0.2) : 0));
    p.pid = q.id; p.elig = ['WR', 'TE', 'FB', 'RB'].includes(roleOf(q.pos));
    // a pulling lineman: quick off the ball and fast along a tight path (no deeper than 1.7 yd), so the hole is there in time
    const pd = CTR_PULL && isCounter(src) ? CTR_PULL : PULL_DEPTH;
    if (q.pull) { p.pull = { wps: q.pull.pts.slice(1).map(F).map(([x, y], k, a) => [x, k < a.length - 1 ? Math.max(y, -pd) : y]), i: 0, kind: q.pull.kind }; p.vmax = Math.max(p.vmax, PULL_SPEED); p.amax = Math.max(p.amax, PULL_ACCEL); }
    if (q.lead) p.lead = { pts: q.lead.pts.map(F), i: 1, kind: q.lead.kind };
    if (q.toss) p.toss = { pts: q.toss.map(F), i: 1 };
    if (q.pos === 'QB') W.qb = p; if (q.pos === 'RB') W.rb = p; if (q.pos === 'FB') W.fb = p;
  }
  W.rb.path = { pts: src.path.slice(0, src.meshIdx + 1).map(F), i: 1 };
  W.mesh = { x: src.mesh[0] * fl, y: src.mesh[1] };
  // THE COUNTER (a kick-out puller and a wrapper): see COUNTER below. The back and the hand-off are moved back so he
  // takes the ball CTR_MESH yards deep, whatever depth the formation drew him at.
  W.counter = isCounter(src);
  W.readKnow = KNOWN_READ[src.id] || 0;
  W.ckey = W.counter && COUNTER_KEY_PLAYS.includes(src.id);
  W.wrapPlay = src.players.some((q) => q.pull && q.pull.kind === 'wrap');
  const filled = src.players.some((q) => q.lead) && W.qb.y0 > -3;      // (under centre, with a man to fill behind the pullers)
  // (and POWER from under centre, 2 Oct: the same pullers' clock and the same back taking it three yards deep at 0.8 s,
  // meeting the end in the backfield before the fullback got to him)
  W.counterDeep = (W.counter || (GAP_DEEP && W.wrapPlay)) && CTR_MESH > 0 && filled;
  if (W.counterDeep) {
    const back = Math.max(0, CTR_MESH + src.mesh[1]);        // (mesh[1] is negative: how much deeper it has to be)
    if (back > 0) { const rb = W.rb; rb.y -= back; rb.y0 -= back; rb.ty = rb.y; for (const q of W.rb.path.pts) q[1] -= back; W.mesh.y -= back; }
  }
}

// the front lines up on the formation: the ends a yard outside the last man on the line, the 3-technique tackle on the
// strong side (the tight end's), the 1-technique shaded on the centre to the weak side, the backer shaded strong
function alignFront(W) {
  const line = W.off.filter((p) => p.role === 'OL' || (p.role === 'TE' && p.y0 > -1.6 && Math.abs(p.x0) < 7));
  const ol = W.off.filter((p) => p.role === 'OL').sort((a, b) => a.x0 - b.x0);
  if (ol.length !== 5) return;
  const end = (s) => (s > 0 ? Math.max(...line.map((p) => p.x0)) : Math.min(...line.map((p) => p.x0)));
  const te = (s) => line.filter((p) => p.role === 'TE' && Math.sign(p.x0) === s).length;
  const strong = te(1) > te(-1) ? 1 : te(-1) > te(1) ? -1 : (W.fl || 1);
  W.strong = strong;
  const set = (d, x, y) => { const jx = d.x - d.x0, jy = d.y - d.y0; d.x0 = x; d.y0 = y; d.x = x + jx; d.y = y + jy; };
  for (const d of W.dl) {
    const s = Math.sign(d.x0) || 1;
    if (d.role === 'DE') set(d, end(s) + s * 1.0, 0.9);
    else set(d, s === strong ? ol[s > 0 ? 3 : 1].x0 + s * 1.0 : ol[2].x0 + s * 0.8, 0.9);
  }
}

function runAssign(W) {
  const src = W.play.src, s = Math.sign(W.aim.x) || 1, rel = (p) => p.x * s, t0 = W.t;
  const taken = new Map();
  const take = (b, d, kind, extra) => { b.rj = Object.assign({ kind, d }, extra || {}); if (d) taken.set(d.id, (taken.get(d.id) || 0) + 1); };
  for (const b of W.blockers) b.rj = null;
  // the men on the line: the down linemen, and any linebacker or back who rushes from the line (a 3-4 outside backer)
  const onLine = (d) => isDL(d) || ((d.job === 'blitz' || d.job === 'pen') && d.y0 < 2.5);
  const dl = W.defs.filter(onLine);
  const line = W.off.filter((p) => (p.role === 'OL' || p.role === 'TE') && p.y0 > -1.6 && Math.abs(p.x0) < 8 && !p.pull && !p.lead).sort((a, b) => rel(b) - rel(a));
  const all = W.off.filter((p) => p.role === 'OL' || (p.role === 'TE' && p.y0 > -1.6 && Math.abs(p.x0) < 8));
  const psX = Math.max(...all.map(rel));
  const edge = Math.max(...all.map((p) => Math.abs(p.x0)));
  const box = W.defs.filter((d) => !onLine(d) && ((d.y0 < 7.5 && Math.abs(d.x0) < edge + 2.5) || d.job === 'blitz'));
  const hole = { x: W.aim.x, y: 3 };
  const byHole = (a, b) => hyp(a.x - hole.x, a.y - hole.y) - hyp(b.x - hole.x, b.y - hole.y);
  const backer = () => box.filter((d) => !taken.has(d.id)).sort(byHole)[0] || null;
  const force = () => W.defs.filter((d) => !isDL(d) && !taken.has(d.id) && rel(d) > psX - 1 && d.y0 < 9)
    .sort((a, b) => hyp(a.x - s * (psX + 3), a.y - 3) - hyp(b.x - s * (psX + 3), b.y - 3))[0] || null;
  const C = W.off.find((p) => p.label === 'C');
  const trapMan = () => dl.filter((d) => !taken.has(d.id) && rel(d) - rel(C) > 0.2).sort((a, b) => rel(a) - rel(b))[0] || null;
  // pullers and lead blockers first: their men are named by the play
  const specials = W.off.filter((p) => p.pull || p.lead).sort((a, b) => (a.pull && a.pull.kind === 'kick' ? 0 : a.lead && /kick/.test(a.lead.kind) ? 0 : 1) - (b.pull && b.pull.kind === 'kick' ? 0 : b.lead && /kick/.test(b.lead.kind) ? 0 : 1));
  // (the man of the right kind nearest where the play draws his path to end: the designer's intent)
  for (const b of specials) {
    const k = b.pull ? b.pull.kind : b.lead.kind;
    const pts = b.pull ? b.pull.wps : b.lead.pts, e = pts[pts.length - 1];
    const near = (list) => list.filter((d) => !taken.has(d.id)).sort((a, z) => hyp(a.x - e[0], a.y - e[1]) - hyp(z.x - e[0], z.y - e[1]))[0] || null;
    let d = null, kind = b.pull ? (k === 'kick' ? 'kick' : 'wrap') : 'lead';
    if (b.pull && k === 'kick') d = /trap/i.test(src.name) ? trapMan() : near(dl.filter((q) => q.role === 'DE')) || force();
    // (a wrapper is going for a backer: a blitzing backer is one too, 3 Oct. Blitzers count as men on the line here, so
    // on the counter against the 3-4 blitz the wrapper went to a safety five yards deep and the blitzer came free.)
    else if (b.pull) d = near(BLITZ_PICK ? box.concat(dl.filter((q) => !isDL(q))) : box) || force();
    else if (/kick out|\bend\b/.test(k) && !/force|edge/.test(k)) d = near(dl.filter((q) => q.role === 'DE')) || force();
    else if (/force|edge/.test(k)) d = force();
    else d = near(box) || force();
    take(b, d, kind);
  }
  // the line, play side first
  const sch = src.scheme;
  const win = sch === 'gap' ? [-1.9, 0.45] : sch === 'wide_zone' ? [-0.5, 2.0] : sch === 'iso' ? [-0.9, 0.9] : [-0.55, 1.3];
  const aim = sch === 'gap' ? -0.4 : sch === 'iso' ? 0 : 0.3;
  // (the best fits first: a man head-up or in the right gap goes to that blocker, not to whoever looked first)
  const special = new Set([...taken.keys()]);
  const fits = [];
  for (const b of line) for (const d of dl) {
    if (taken.has(d.id)) continue;
    const r = rel(d) - rel(b);
    if (r >= win[0] && r <= win[1]) fits.push({ b, d, c: Math.abs(r - aim) });
  }
  fits.sort((a, z) => a.c - z.c);
  for (const f of fits) if (!f.b.rj && !taken.has(f.d.id)) take(f.b, f.d, sch === 'gap' ? 'down' : 'base');
  // every down lineman within reach gets a man: whoever is left goes to the nearest blocker without one (a cutoff, a
  // block back), the man nearest the hole first. A backside end out of everyone's reach is left, as the real play does.
  for (const d of dl.slice().sort((a, z) => Math.abs(a.x - W.aim.x) - Math.abs(z.x - W.aim.x))) if (!taken.has(d.id)) {
    const b = line.filter((q) => !q.rj && Math.abs(q.x - d.x) < 3.6).sort((a, z) => Math.abs(a.x - d.x) - Math.abs(z.x - d.x))[0];
    if (b) take(b, d, 'cutoff');
  }
  // nobody crosses a team-mate's face: two linemen whose men are in the opposite order trade men (when that is shorter)
  for (let pass = 0; pass < 3; pass++) for (const b1 of line) for (const b2 of line) {
    const j1 = b1.rj, j2 = b2.rj;
    const onL = (q) => (BLITZ_PICK ? onLine(q) : isDL(q));      // (a blitzer on the line too, 3 Oct)
    if (b1 === b2 || !j1 || !j2 || !j1.d || !j2.d || !onL(j1.d) || !onL(j2.d) || j1.d === j2.d) continue;
    if (b1.x < b2.x && j1.d.x > j2.d.x + 0.3 && Math.abs(b1.x - j2.d.x) + Math.abs(b2.x - j1.d.x) < Math.abs(b1.x - j1.d.x) + Math.abs(b2.x - j2.d.x)) { const d = j1.d; j1.d = j2.d; j2.d = d; }
  }
  // uncovered linemen: double the man next to them, then climb to a backer (the play-side man takes the play-side backer)
  for (const b of line) {
    if (b.rj) continue;
    const lb = box.filter((d) => !taken.has(d.id) && Math.abs(d.x - b.x) < 5).sort((a, z) => Math.abs(a.x - (b.x + s)) - Math.abs(z.x - (b.x + s)))[0] || null;
    const mate = dl.filter((d) => (taken.get(d.id) || 0) === 1 && !special.has(d.id) && Math.abs(d.x - b.x) < 2.3).sort((a, z) => Math.abs(a.x - b.x) - Math.abs(z.x - b.x))[0];
    if (mate) take(b, mate, 'combo', { climb: lb });
    else if (lb) take(b, lb, 'climb');
    if (lb) taken.set(lb.id, (taken.get(lb.id) || 0) + 1);
  }
  // receivers stalk the man over them
  for (const w of W.off.filter((p) => p.role === 'WR')) {
    const d = W.defs.filter((q) => !isDL(q) && q.role !== 'LB' && !taken.has(q.id) && hyp(q.x - w.x, q.y - w.y) < 12).sort((a, z) => hyp(a.x - w.x, a.y - w.y) - hyp(z.x - w.x, z.y - w.y))[0];
    if (d) take(w, d, 'stalk');
  }
  W.runPlan = W.blockers.filter((b) => b.rj).map((b) => ({ b: b.label, kind: b.rj.kind, d: b.rj.d ? b.rj.d.label : null, climb: b.rj.climb ? b.rj.climb.label : null }));
  W.runPlanT = t0;
}

// every few ticks: keep each blocker on his man; a combo climbs when the backer comes; a man who lost his block finds work
// THE BLITZER IS WHOEVER'S GAP HE COMES THROUGH (BLITZ_PICK, 3 Oct). A blitzing backer is handed out at the snap by
// where he stands, like a lineman; then he shoots a gap, and the man who had him may be two team-mates away. On
// inside zone against the nickel blitz the backside tackle had the middle backer, who came through the other A gap
// and met the back at the hand-off: stuffed three runs in four. Until the ball is past the line, a blitzer who is
// nearer another lineman (by BLITZ_PICK_R) is that lineman's: a free one, or the spare man of a double team.
const NO_CROSS = RG('NO_CROSS', 1);
const BLITZ_PICK = RG('BLITZ_PICK', 1), BLITZ_PICK_R = RG('BLITZ_PICK_R', 1.0), BLITZ_PICK_T = RG('BLITZ_PICK_T', 1.4), BLITZ_TRADE_R = RG('BLITZ_TRADE_R', 1.8), BLITZ_TRADE_GAIN = RG('BLITZ_TRADE_GAIN', 0.5);
function blitzPick(W) {
  const t = W.t;
  if (!BLITZ_PICK || t > BLITZ_PICK_T || (W.rb && W.rb.y > 0.5)) return;
  const onPath = (b) => (b.pull && b.pull.i < b.pull.wps.length) || (b.lead && b.lead.i < b.lead.pts.length);
  const line = W.blockers.filter((b) => (b.role === 'OL' || b.role === 'TE') && b.rj && !onPath(b) && !b.stun);
  for (const q of W.defs) {
    if (isDL(q) || !isRusher(q) || q.down || q.engs.length || q.y > 3.0) continue;
    const owner = W.blockers.find((b) => b.assign === q.id || (b.rj && b.rj.d === q));
    const ownD = owner ? hyp(owner.x - q.x, owner.y - q.y) : 99;
    // (who could take him: free of a man, or the second man on a double team)
    let best = null, bd = ownD - BLITZ_PICK_R;
    for (const c of line) {
      if (c === owner) continue;
      const spare = c.engs.length === 1 && c.engs[0].d.engs.length >= 2;
      const idle = !c.engs.length && (!c.rj.d || c.rj.d.down || c.rj.d.engs.some((e) => e.b !== c));
      if (!spare && !idle) continue;
      const dd = hyp(c.x - q.x, c.y - q.y);
      if (dd < bd && dd < 3.5) { bd = dd; best = c; }
    }
    // (or a TRADE: the man who had him is right beside the lineman a nearer team-mate is blocking; he takes that man
    // over and the team-mate comes off to the blitzer, as a zone pair does with a stacked backer)
    let trade = null;
    // (he is out of reach of the man who has him - usually with a team-mate's body between them - and a team-mate is
    // clearly nearer)
    if (!best && owner && !owner.engs.length && owner.rj && ownD > 1.4 && t > 0.25) {
      for (const c of line) {
        if (c === owner || c.engs.length !== 1) continue;
        const p = c.engs[0].d;
        if (p.engs.length !== 1 || !isDL(p)) continue;
        const dc = hyp(c.x - q.x, c.y - q.y), dp = hyp(owner.x - p.x, owner.y - p.y);
        if (dc < ownD - BLITZ_TRADE_GAIN && dc < 2.5 && dp < BLITZ_TRADE_R && (!trade || dc < trade.dc)) trade = { c, p, dc };
      }
    }
    if (!best && !trade) continue;
    if (trade) {
      best = trade.c; releaseEng(W, best.engs[0], false);
      owner.rj = Object.assign({}, owner.rj, { kind: 'base', d: trade.p, climb: null }); owner.assign = trade.p.id;
    } else if (best.engs.length) releaseEng(W, best.engs[0], false);
    best.rj = Object.assign({}, best.rj, { kind: 'base', d: q, climb: null }); best.assign = q.id;
    if (!trade && owner && owner.rj) { owner.rj.kind = 'work'; owner.rj.d = null; owner.assign = -1; }
    W.events.push({ t, kind: 'pickup', who: best.label, on: q.label, trade: trade ? owner.label + '>' + trade.p.label : null });
  }
}
function runBlocks(W) {
  const t = W.t, L = laneAim(W);
  blitzPick(W);
  for (const b of W.blockers) {
    const j = b.rj;
    if (b.pull && b.pull.i < b.pull.wps.length) continue;
    if (j && j.kind === 'combo') {
      const lb = j.climb;
      const lbNear = lb && !lb.down && Math.abs(lb.x - b.x) < 3.5 && lb.y - b.y < 4.5;
      // (the double team has won: the lineman is a yard off the ball and going backwards. One man can finish it;
      // the other goes and gets the backer now, while he is still reading.)
      const driven = COMBO_DRIVEN && j.d && !j.d.down && j.d.y - j.d.y0 > COMBO_DRIVEN && lb && !lb.down && !lb.engs.length;
      if ((COMBO_CLOCK && t > COMBO_CLOCK) || (t > 0.45 && (lbNear || driven))) {
        if (b.engs.length) releaseEng(W, b.engs[0], false);
        if (lb && !lb.down && !lb.engs.length) { j.kind = 'climb'; j.d = lb; } else j.kind = 'base';
        j.climb = null;
      }
    }
    if (b.engs.length) continue;
    const d = j && j.d;
    // (A PULLER OR A LEAD TAKES THE FIRST FREE MAN AT THE HOLE. His man by name may already be blocked: the end he
    // was to kick out has been taken by the tackle's down block. He used to run on and double that end, four
    // yards outside, while the backer filled the hole untouched. A man somebody else has is not his any more.)
    const hitter = HIT_FREE && j && (j.kind === 'lead' || j.kind === 'kick' || j.kind === 'wrap');
    const gone = !d || d.down || (b.memo && b.memo[d.id] > t) || (d.engs.length >= 2 && !d.engs.some((e) => e.b === b)) || (hitter && d.engs.length >= 1 && !d.engs.some((e) => e.b === b));
    if (!gone) { b.assign = d.id; continue; }
    // find work: the nearest free man threatening the hole whom nobody else has
    let best = null, bc = 5;
    // (NO CROSSING, 3 Oct: a lineman who has been shed does not go across a team-mate's face for new work. On the
    // weak-side stretch the tackle and guard were both shed at once and each went for the other's man, crossing)
    const across = (q) => NO_CROSS && (b.role === 'OL' || b.role === 'TE') && W.blockers.some((o) => o !== b && (o.role === 'OL' || o.role === 'TE') && Math.abs(o.y - b.y) < 1.5 && (o.x - b.x) * (q.x - o.x) > 0 && Math.abs(o.x - b.x) > 0.6 && Math.abs(q.x - o.x) > 0.3);
    for (const q of W.defs) {
      if (q.down || q.engs.length || (b.memo && b.memo[q.id] > t) || W.blockers.some((o) => o !== b && o.assign === q.id) || across(q)) continue;
      const c = blockCost(W, b, q, L, t);
      if (c < bc) { bc = c; best = q; }
    }
    b.assign = best ? best.id : -1;
    if (j && best) { j.d = best; j.kind = 'work'; }
  }
}

function rbPreSrc(W) {
  const rb = W.rb, qb = W.qb, P = W.play, t = W.t, src = P.src, s = Math.sign(W.aim.x) || 1;
  // a direct snap (a fake punt or field goal): the ball goes straight to him and he goes
  if (src.exchange === 'direct') { qb.wantV = [0, 0]; const dx = W.aim.x - rb.x, dy = W.aim.y - rb.y, dl = Math.max(hyp(dx, dy), 0.1); rb.wantV = [dx / dl * rb.vmax * 0.7, dy / dl * rb.vmax * 0.7]; if (t >= 0.32) runStart(W); return; }
  // the QB: to the mesh (hand) or along his toss path, then the pitch
  if (P.hand === 'pitch') {
    if (qb.toss.i < qb.toss.pts.length) { qb.wantV = followPath(qb, qb.toss, 4.0, true); if (hyp(qb.toss.pts[qb.toss.pts.length - 1][0] - qb.x, qb.toss.pts[qb.toss.pts.length - 1][1] - qb.y) < 0.4) qb.toss.i = qb.toss.pts.length; }
    else qb.wantV = [0, 0];
    if (!W.pitch && t >= 0.3) { W.pitch = { t0: t }; W.ball.carrier = -1; W.events.push({ t, kind: 'pitch' }); }
  } else {
    const side = Math.sign(qb.x0 - W.mesh.x) || -s;
    const tx = W.mesh.x + side * 0.75, ty = W.mesh.y + 0.35, dx = tx - qb.x, dy = ty - qb.y, dd = hyp(dx, dy);
    // (a deep counter: he opens away and gets back to the mesh, quicker than he walks to an ordinary hand-off)
    const qv = W.counterDeep ? 5.6 : 4.2;
    qb.wantV = dd > 0.1 ? [dx / dd * Math.min(qv, dd * 6), dy / dd * Math.min(qv, dd * 6)] : [0, 0];
  }
  // the back: along his path to the mesh (the counter's jab is in the path), then through the mesh toward the hole
  const pth = rb.path;
  let tx, ty;
  let cap = 6.6, rem = 0;
  if (pth.i < pth.pts.length) {
    [tx, ty] = pth.pts[pth.i];
    // a waypoint where the path doubles back (the counter's jab) is one short step, not a run past it
    const nx = pth.pts[pth.i + 1], px = pth.pts[pth.i - 1];
    if (nx && px) { const ax = tx - px[0], ay = ty - px[1], bx = nx[0] - tx, by = nx[1] - ty; if ((ax * bx + ay * by) / Math.max(hyp(ax, ay) * hyp(bx, by), 1e-6) < 0.3) cap = 3.0; }
    if (hyp(tx - rb.x, ty - rb.y) < (cap < 4 ? 0.8 : 0.55)) pth.i++;
    for (let k = pth.i; k < pth.pts.length - 1; k++) rem += hyp(pth.pts[k + 1][0] - pth.pts[k][0], pth.pts[k + 1][1] - pth.pts[k][1]);
  } else { tx = W.aim.x; ty = W.aim.y; }
  const dx = tx - rb.x, dy = ty - rb.y, dd = Math.max(hyp(dx, dy), 1e-6);
  const sp = pth.i < pth.pts.length ? Math.min(cap, 3.0 + (dd + rem) * 4) : 6.2;        // at speed through the mesh, not stopping at each point
  rb.wantV = [dx / dd * sp, dy / dd * sp];
  if (P.hand === 'pitch') { if (W.pitch && t >= W.pitch.t0 + 0.4) runStart(W); return; }
  const atMesh = hyp(W.mesh.x - rb.x, W.mesh.y - rb.y) < 1.0 || pth.i >= pth.pts.length;
  // (the ball changes hands at arm's length: on the deep counter the back waits a step for the QB to get there.
  // He used to take it from a QB two yards away.)
  const qbThere = !W.counterDeep || hyp(qb.x - rb.x, qb.y - rb.y) < 1.15;
  if (atMesh && !qbThere && t <= 1.8) rb.wantV = [rb.wantV[0] * 0.3, rb.wantV[1] * 0.3];
  if ((atMesh && qbThere && t >= 0.3 + src.meshDelay * 0.6) || t > 1.8) runStart(W);
}
function runStart(W) {
  const rb = W.rb;
  W.phase = 'run'; W.handoffT = W.t; W.ball.carrier = rb.id;
  W.events.push({ t: W.t, kind: 'handoff' });
  const th = Math.atan2(W.aim.x - rb.x, Math.max(W.aim.y - rb.y, 0.5));
  W.lane = { theta: th, th1: th, s1: 0, th2: th, since: W.t, ey0: 0, locked: W.t + 0.2, pts: null };
}

// ================================================================ THE PASSING GAME
// The game's 23 pass plays (passplays.js, built from the curated play set) against the same four calls.
// The QB is authored the way the neural trainer's QB is (drill-lab passing.py + the zone lab's defaults):
//   first look 0.8 s (+0.6 on play action), 0.35 s a read in the play's own progression, then the most open man;
//   "open" is judged AT THE CATCH POINT (where his route will have him when the ball lands) against defenders who
//   react in 0.4 s and then sprint; he throws at -2 yd (a defender only just gets there), a deep ball (18+) needs 0;
//   the shot: a deep man a yard past every defender near him; at 3.5 s the deepest man at least even, else away.
//   Four throws (normal, lofted, bullet, back shoulder) picked per man by what leaves him most open; QB arm and
//   accuracy and each receiver's hands are drawn per play.
// Coverage: zone defenders drop to their call's landmarks and solve who owns which receiver every 0.1 s (an
// underneath man carries a vertical to his depth, a deep man stays over the top of the deepest threat), eyes on the
// QB; now and then one gambles and blankets a receiver instead. Man defenders stay on top of their man; the safeties
// stay zoned (the middle safety caps the deepest route, the robber sits in the hole).
const PASS_PLAYS = G.ORACLE_PASS_PLAYS || ((typeof module !== 'undefined' && typeof require === 'function') ? require('./passplays.js') : []);
for (const pp of PASS_PLAYS) {
  PLAYS['p-' + pp.id] = { id: 'p-' + pp.id, name: pp.name + ' (' + pp.formation + ')', pass: true, src: pp, flip: false, aim: { x: 0, y: 5 }, form: 'pass' };
  PLAYS['p-' + pp.id + '-m'] = { id: 'p-' + pp.id + '-m', name: pp.name + ' (' + pp.formation + ', flipped)', pass: true, src: pp, flip: true, aim: { x: 0, y: 5 }, form: 'pass' };
}
// ================================================================ FAKES (3 Oct)
// A fake punt or field goal is an ordinary snap: the kicking unit's formation (k-fake_* plays) against a special-teams
// call (st_* defences). Against a punt return the front six turn back to set up the return as the ball is snapped and
// the hold-up man is alone in the middle; against a block call everybody is going for the kicker; against a safe call
// a regular defence is on the field (and a returner deep on a punt), and a fake rarely works.
const PUNT_LINE = [['LT', -2.6], ['LG', -1.3], ['C', 0], ['RG', 1.3], ['RT', 2.6]].map(([l, x]) => ({ id: l, label: l, pos: 'OL', x, y: -0.5 }));
const FG_LINE = [['LT', -2.4], ['LG', -1.2], ['C', 0], ['RG', 1.2], ['RT', 2.4]].map(([l, x]) => ({ id: l, label: l, pos: 'OL', x, y: -0.5 }));
const withJob = (list, job) => list.map((q) => Object.assign({}, q, { job }));
const FAKE_PLAYS = [
  { id: 'fake_punt_run', kind: 'run', number: 'K-1', name: 'Fake punt: up-back run', formation: 'Punt', scheme: 'zone', exchange: 'direct', mesh: [0, -5], poa: [3.4, 1.0], meshIdx: 0, meshDelay: 0, path: [[0, -5]],
    players: [...withJob(PUNT_LINE, 'BLOCK_DOWN'), { id: 'TE_L', label: 'LW', pos: 'TE', x: -3.6, y: -1.4, job: 'BLOCK_DOWN' }, { id: 'TE_R', label: 'RW', pos: 'TE', x: 3.6, y: -1.4, job: 'BLOCK_DOWN' },
      { id: 'WR', label: 'G1', pos: 'WR', x: -20.5, y: -0.5, job: 'STALK' }, { id: 'WR2', label: 'G2', pos: 'WR', x: 20.5, y: -0.5, job: 'STALK' },
      { id: 'RB', label: 'PP', pos: 'RB', x: 0, y: -5, job: 'CARRY' }, { id: 'QB', label: 'P', pos: 'QB', x: 0, y: -14, job: 'HANDOFF' }] },
  { id: 'fake_punt_pass', kind: 'pass', number: 'K-2', name: 'Fake punt: punter pass', formation: 'Punt', playAction: false, progression: ['TE_R', 'WR2', 'TE_L', 'WR'],
    players: [...withJob(PUNT_LINE, 'PROTECT'),
      { id: 'TE_L', label: 'LW', pos: 'TE', x: -3.6, y: -1.4, job: 'ROUTE', route: { name: 'seam', pts: [[-3.6, -1.4], [-4.4, 4], [-5.0, 18]], window: [1.6, 2.6], finish: 'continue' } },
      { id: 'TE_R', label: 'RW', pos: 'TE', x: 3.6, y: -1.4, job: 'ROUTE', route: { name: 'flat', pts: [[3.6, -1.4], [5.0, 1.0], [10.0, 3.0], [15.0, 4.0]], window: [1.3, 2.4], finish: 'continue' } },
      { id: 'WR', label: 'G1', pos: 'WR', x: -20.5, y: -0.5, job: 'ROUTE', route: { name: 'go', pts: [[-20.5, -0.5], [-20.0, 8], [-19.0, 32]], window: [2.0, 3.0], finish: 'continue' } },
      { id: 'WR2', label: 'G2', pos: 'WR', x: 20.5, y: -0.5, job: 'ROUTE', route: { name: 'comeback', pts: [[20.5, -0.5], [20.5, 13], [18.8, 10.5]], window: [1.8, 2.8], finish: 'stop' } },
      { id: 'RB', label: 'PP', pos: 'RB', x: 0, y: -5, job: 'PROTECT' }, { id: 'QB', label: 'P', pos: 'QB', x: 0, y: -14, job: 'DROPBACK', drop: [[0, -14], [0, -14.4]], dropPoint: [0, -14.4] }] },
  { id: 'fake_fg_run', kind: 'run', number: 'K-3', name: 'Fake field goal: holder run', formation: 'Field goal', scheme: 'gap', exchange: 'direct', mesh: [0, -7], poa: [-4.0, 1.0], meshIdx: 0, meshDelay: 0, path: [[0, -7]],
    players: [...withJob(FG_LINE, 'BLOCK_DOWN'), { id: 'TE_L', label: 'TE1', pos: 'TE', x: -3.6, y: -0.5, job: 'BLOCK_DOWN' }, { id: 'TE_R', label: 'TE2', pos: 'TE', x: 3.6, y: -0.5, job: 'BLOCK_DOWN' },
      { id: 'WL', label: 'W1', pos: 'TE', x: -4.6, y: -1.5, job: 'BLOCK_DOWN' }, { id: 'WR_W', label: 'W2', pos: 'TE', x: 4.6, y: -1.5, job: 'BLOCK_DOWN' },
      { id: 'RB', label: 'H', pos: 'RB', x: 0, y: -7, job: 'CARRY' }, { id: 'QB', label: 'K', pos: 'QB', x: -1.9, y: -9.6, job: 'HANDOFF' }] },
  { id: 'fake_fg_pass', kind: 'pass', number: 'K-4', name: 'Fake field goal: holder rolls and throws', formation: 'Field goal', playAction: false, progression: ['WR_W', 'TE_R', 'TE_L'],
    players: [...withJob(FG_LINE, 'PROTECT'),
      { id: 'TE_L', label: 'TE1', pos: 'TE', x: -3.6, y: -0.5, job: 'ROUTE', route: { name: 'drag', pts: [[-3.6, -0.5], [-2.0, 3.0], [7.0, 4.5], [16.0, 5.0]], window: [1.8, 2.8], finish: 'continue' } },
      { id: 'TE_R', label: 'TE2', pos: 'TE', x: 3.6, y: -0.5, job: 'ROUTE', route: { name: 'corner', pts: [[3.6, -0.5], [4.4, 6.0], [11.0, 13.0]], window: [1.8, 2.8], finish: 'continue' } },
      { id: 'WL', label: 'W1', pos: 'TE', x: -4.6, y: -1.5, job: 'PROTECT' },
      { id: 'WR_W', label: 'W2', pos: 'TE', x: 4.6, y: -1.5, job: 'ROUTE', route: { name: 'flat', pts: [[4.6, -1.5], [7.0, 1.0], [12.0, 2.5], [16.0, 3.0]], window: [1.3, 2.4], finish: 'continue' } },
      { id: 'RB', label: 'K', pos: 'RB', x: -1.9, y: -9.6, job: 'PROTECT' },
      { id: 'QB', label: 'H', pos: 'QB', x: 0, y: -7, job: 'DROPBACK', drop: [[0, -7], [2.0, -7.6], [6.0, -7.0]], dropPoint: [6.0, -7.0], rollout: true }] },
];
for (const fp of FAKE_PLAYS) for (const flip of [false, true]) {
  const id = 'k-' + fp.id + (flip ? '-m' : ''), nm = fp.name + ' (' + fp.formation + (flip ? ', flipped' : '') + ')';
  PLAYS[id] = fp.kind === 'run' ? { id, name: nm, flip, run: true, src: fp, form: 'run', aim: { x: fp.poa[0], y: fp.poa[1] }, mesh: { x: fp.mesh[0], y: fp.mesh[1] }, hand: 'hand', fake: true }
    : { id, name: nm, flip, pass: true, src: fp, form: 'pass', aim: { x: 0, y: 5 }, fake: true };
}
// the special-teams calls (kept out of the game's defence list: `trainer`)
const ST_CALLS = [['st_punt_return', 'Punt return'], ['st_punt_block', 'Punt block'], ['st_punt_safe', 'Punt safe'], ['st_fg_block', 'Field goal block'], ['st_fg_safe', 'Field goal safe']];
for (const [id, name] of ST_CALLS) DEFENSES[id] = { name, man: 'c1', align: D43('lb', 'man', 'mid'), st: id.slice(3), trainer: true };
// how long a man on a return or block call is doing his special-teams job before he sees it is a fake
const ST_PEEL = RG('ST_PEEL', 0.8), ST_HUNT = RG('ST_HUNT', 1.1), ST_FG_HUNT = RG('ST_FG_HUNT', 1.2);
function stDefense(W) {
  const st = W.dcall.st, R = W.R;
  const by = (f) => W.defs.filter(f).sort((a, b) => a.x0 - b.x0);
  const dl = by(isDL), lbs = by((d) => d.role === 'LB'), cbs = by((d) => d.role === 'CB'), ss = by((d) => d.role === 'S');
  const set = (d, x, y, job, hold) => { if (!d) return; d.x0 = x; d.y0 = y; d.x = x + (R() * 2 - 1) * 0.15; d.y = y + (R() * 2 - 1) * 0.15; d.tx = x; d.ty = y; d.job = job; d.trk = null; d.free = job === 'mid'; d.deep = job === 'mid'; d.manP = job === 'man' ? d.manP : null; d.stHold = hold || null; if (job === 'blitz') d.gapX = x; };
  const wide = by((p) => p.side === 'O' && p.role === 'WR'), wl = W.off.filter((p) => p.role !== 'OL' && p.role !== 'QB' && p.role !== 'RB').sort((a, b) => a.x0 - b.x0);
  const onWide = () => cbs.forEach((d, i) => { const m = (wide.length ? wide : wl)[i ? (wide.length ? wide : wl).length - 1 : 0]; if (m) { d.manP = m; set(d, m.x0 - Math.sign(m.x0) * 0.6, 1.2, 'man'); d.ex = { off: 1.0 }; } });
  if (st === 'punt_return') {
    // the front six: at the line, then they turn and run back to set the return
    [...dl, lbs[0], lbs[2]].sort((a, b) => a.x0 - b.x0).forEach((d, i) => { const x = [-6.4, -4.4, -1.5, 1.5, 4.4, 6.4][i]; set(d, x, 1.0, 'robber', { x: x * 1.5, y: 10, until: ST_PEEL }); });
    set(lbs[1], 0, 7, 'robber');                       // the hold-up man
    onWide();                                          // the jammers on the gunners
    set(ss[0], 0, 20, 'mid'); set(ss[1], 0, 40, 'mid'); ss[1].stRet = true;
  } else if (st === 'punt_block') {
    const s = R() < 0.5 ? -1 : 1, xs = [-5.8, -3.8, -2.0, -0.6, 0.8, 2.2, 3.9, 5.6].map((x) => x + s * 0.8);
    [...dl, ...lbs, ss[0]].sort((a, b) => a.x0 - b.x0).forEach((d, i) => set(d, xs[i], Math.abs(xs[i]) > 4 ? 1.3 : 1.0, 'blitz', { x: 0, y: -12.5, until: ST_HUNT }));
    onWide();
    set(ss[1], 0, 38, 'mid'); ss[1].stRet = true;
  } else if (st === 'punt_safe') {
    // a regular defence; the robber is the returner
    const r = W.defs.find((d) => d.job === 'robber' && d.role === 'S') || ss[1];
    set(r, 0, 40, 'mid'); r.stRet = true;
  } else if (st === 'fg_block') {
    const s = R() < 0.5 ? -1 : 1, xs = [-6.4, -4.9, -3.5, -2.2, -0.6, 0.6, 2.2, 3.5, 4.9, 6.4].map((x) => x + s * 0.5);
    const rush = [...dl, ...lbs, ss[0], cbs[0]].sort((a, b) => a.x0 - b.x0);
    rush.forEach((d, i) => set(d, xs[i + (s > 0 ? 1 : 0)], 1.0, 'blitz', { x: 0, y: -6.2, until: ST_FG_HUNT }));
    set(cbs[1], 0, 6, 'robber'); set(ss[1], 0, 11, 'mid');
  }
  else if (st === 'fg_safe') {
    // the regular man call, the corners squatting outside the wings: nobody gets the flat
    cbs.forEach((d, i) => { const m = wl[i ? wl.length - 1 : 0]; if (m) { d.manP = m; set(d, m.x0 + Math.sign(m.x0) * 1.0, 2.0, 'man'); d.ex = { off: 1.0 }; } });
    // and two deep, a half each, over the ends' corner routes; whoever they had is the backers' now
    ss.forEach((d, i) => { const m = d.manP; set(d, i ? 7 : -7, 11, 'mid'); if (m) { const lb = lbs.find((q) => q.job !== 'man') || lbs[1]; if (lb) { lb.manP = m; set(lb, m.x0 - Math.sign(m.x0) * 0.8, 3.5, 'man'); lb.ex = { off: 1.0 }; } } });
  }
  W.spy = null;
}
// THE FAKE'S PEOPLE: the man with the ball is a punter, an up-back or a holder, and the men blocking for him are the
// kicking unit, not the offence; and a safe call is a defence that is watching for exactly this
// (ST_SAFE_BLOCK 0.8 -> 0.6 on 4 Oct: with the dials' surer runs a run fake beat the safe call a quarter of the time)
const FAKE_RUN_V = RG('FAKE_RUN_V', 0.93), FAKE_ARM = RG('FAKE_ARM', 0.65), FAKE_BLOCK = RG('FAKE_BLOCK', 0.9), ST_ALERT = RG('ST_ALERT', 0.5), ST_COV = RG('ST_COV', 0.75), ST_SAFE_BLOCK = RG('ST_SAFE_BLOCK', 0.5), ST_CVR = RG('ST_CVR', 0.9);
function fakePersonnel(W) {
  if (W.play.run) W.rb.vmax *= FAKE_RUN_V;
  if (W.pass) { W.pass.acc *= FAKE_ARM; W.pass.arm *= FAKE_ARM; W.pass.read *= FAKE_ARM; W.pass.place = (W.pass.place || 0) * FAKE_ARM; }
  for (const b of W.blockers) b.grade = (b.grade || 1) * FAKE_BLOCK;
  // (a safe call is watching for the fake: nobody loses his man, and they see the break and the ball as an elite unit does)
  // (and the kicking unit's blockers are up against the defence's real front, not rushers: they lose more)
  if (W.dcall.st === 'punt_safe' || W.dcall.st === 'fg_safe') for (const b of W.blockers) b.grade *= ST_SAFE_BLOCK;
  if (W.dcall.st === 'punt_safe' || W.dcall.st === 'fg_safe') for (const d of W.defs) { d.r0 -= ST_ALERT; d.lapse = null; d.cov = Math.min(d.cov || 1, ST_COV); d.cvr = Math.max(d.cvr || 0.42, ST_CVR); }
}
// a special-teams man still doing his kicking-game job: going where it sends him, unless the ball is on top of him
function stHolding(W, d) {
  const h = d.stHold;
  if (!h || W.t >= h.until) return false;
  const c = W.rb, near = c && W.phase === 'run' && hyp(c.x - d.x, c.y - d.y) < (d.job === 'blitz' ? 0.6 : 2.0);      // (a man crashing on the kicker only gets the runner he runs into)
  if (near) return false;
  const dx = h.x - d.x, dy = h.y - d.y, dl = Math.max(hyp(dx, dy), 0.1), sp = d.vmax * Math.min(1, dl / 1.5);
  d.wantV = [dx / dl * sp, dy / dl * sp]; d.tx = h.x; d.ty = h.y; d.plan = null;
  return true;
}
const MAN_READ = +((typeof process !== 'undefined' && process.env && process.env.MAN_READ) || 0.3);   // how much a man defender reads the route (hips) vs just following the man
const QB_FIRST = 0.8, QB_SCAN = 0.35, QB_OPEN = -2, QB_DEEP_OPEN = 0, QB_DEEP_FROM = 18, QB_HOLD = 3.5, QB_REACT = 0.4;
const QB_URGE = +(G.QB_URGE || 2.0), QB_URGE_FROM = 2.0;          // yd a second off his bar once he is past 2 s
const QB_PRESSURE = 3.6, QB_RANGE = 50, PA_DELAY = 0.6, SHOT_WIDTH = 12, SHOT_PAST = 1, SHOT_DEPTH = 15;
const THROWS = ['normal', 'lofted', 'bullet', 'back shoulder'];
const THROW_PEN = [0, 0.2, 1.5, 0.4], THROW_ERR = [1.0, 1.15, 0.9, 1.2], DROP = [0.04, 0.03, 0.12, 0.06], PICK = [1.0, 1.3, 0.7, 1.0];
const BULLET_ARM = RG('BULLET_ARM', 0.30), MOSS_HANDS = 0.75, MOSS_FROM = RG('MOSS_FROM', 0.65), MOSS_SCORE = RG('MOSS_SCORE', 1.0), MOSS_CATCH = RG('MOSS_CATCH', 0.10), CATCH_R = 1.5, DIVE_R = 3.0, PICK_ROLL = globalThis.PICK_ROLL === undefined ? 0.15 : +globalThis.PICK_ROLL;
const mossK = (h) => clamp(((h === undefined ? 0.65 : h) - MOSS_FROM) / 0.30, 0, 1);      // how much of a go-up-and-get-it receiver he is
// (A STRONG ARM, 3 Oct: arm ratings run 0.54-0.72, so a 45 yd ball hung 3.0 s for everyone and every defender in
// range was there when it came down. Above a standard arm the ball is flatter and quicker: an elite arm's 45 yd ball
// comes down in about 2.4 s; a standard or weaker one is as it was.)
const LOFT_V = RG('LOFT_V', 1), LOFT_ARC = RG('LOFT_ARC', 0.3), LOFT_ARM = RG('LOFT_ARM', 18), NORMAL_ARM = RG('NORMAL_ARM', 5), ARM_FROM = RG('ARM_FROM', 0.65);
const throwSpeed = (k, a) => [15 + 5 * a + NORMAL_ARM * Math.max(0, a - ARM_FROM), (14 + 4 * a + LOFT_ARM * Math.max(0, a - ARM_FROM)) * LOFT_V, 21 + 7 * a, 15 + 5 * a + NORMAL_ARM * Math.max(0, a - ARM_FROM)][k];      // (the lofted ball is quicker than the trainer's 11 + 2a: at that pace a go route could never be caught up with)
const throwMax = (k, a) => (k === 2 && a < BULLET_ARM ? 0 : [22 + 18 * a, 30 + 30 * a, 10 + 25 * a, 22 + 18 * a][k]);      // (a normal ball was 18 + 14a: a seam at 26 yd was out of an average arm's reach, so it could only be lofted into the safety)
const throwTime = (k, dist, a) => dist / throwSpeed(k, a) + (k === 1 ? LOFT_ARC : 0);

// ---------------------------------------------------------------- building the pass play
function buildPassPlay(W, play, add, J, R, fl) {
  const src = play.src;
  W.pass = { throwT: -1, arriveT: -1, target: null, kind: -1, land: null, from: null, result: null, looks: [], scramble: false, scrambleT: -1, tucked: false, sacked: false, reads: [] };
  const U = (a, b) => a + R() * (b - a);
  W.pass.acc = U(0.3, 1.0); W.pass.arm = U(0.2, 1.0);
  W.pass.bar = QB_OPEN + U(-0.4, 1.6);                      // how tight a window he is willing to throw into today
  W.pass.flip = R() < 0.45;                               // he reads the other side first (the coverage told him to)
  W.pass.eyeSeed = Math.floor(R() * 1e9);
  // how he reads (see THE QB'S READ): his picture before the snap, seeing the blitz, how wrong his eyes are, how early
  // he throws a route open, how long he needs to judge a concept
  W.pass.read = 0.6; W.pass.hotSkill = 0.75; W.pass.eyeAmp = 1; W.pass.anticip = 0.25; W.pass.judge = 0.3;
  // the pressure (the trainer's scramble.py): on some dropbacks one rusher beats his block at a moment in the window; on a
  // few the play breaks down early and the QB looks to run. His legs are his speed.
  W.pass.win = R() < SCR_WIN; W.pass.broken = R() < SCR_SHARE;
  W.pass.winAt = W.pass.broken ? U(SCR_WIN_FROM, (SCR_WIN_FROM + SCR_WIN_TO) / 2) : U(SCR_WIN_FROM, SCR_WIN_TO);
  if (W.pass.broken) W.pass.win = true;
  W.pass.qbSpeed = U(QB_SPEED[0], QB_SPEED[1]);
  W.playAction = src.playAction;
  for (const q of src.players) {
    const role = q.pos === 'OL' ? 'OL' : q.pos === 'QB' ? 'QB' : q.pos === 'RB' ? 'RB' : q.pos === 'FB' ? 'FB' : q.pos === 'TE' ? 'TE' : 'WR';
    const label = q.pos === 'OL' ? (play.flip && SWAP[q.label] ? SWAP[q.label] : q.label) : q.pos === 'QB' ? 'QB' : q.pos === 'RB' ? 'RB' : q.label;
    const p = add('O', role, label, q.x * fl, q.y);
    p.pid = q.id; p.pjob = q.job; p.releaseAt = q.releaseAt;
    if (q.route) p.route = { name: q.route.name, pts: inBoundsPts(q.route.pts.map(([x, y]) => [x * fl, y])), finish: q.route.finish, i: 1, window: q.route.window };
    if (q.fake) p.fake = { pts: q.fake.map(([x, y]) => [x * fl, y]), i: 1 };
    if (q.pos === 'QB') { W.pass.boot = !!q.rollout; p.vmax = W.pass.qbSpeed; W.qb = p; p.drop = { pts: (q.drop || [[q.x, q.y], q.dropPoint || [q.x, q.y - 2]]).map(([x, y]) => [x * fl, y]), i: 1 }; }
    if (q.pos === 'RB') W.rb = p;
    p.hands = U(0.3, 1.0);
  }
  if (!W.rb) W.rb = W.qb;                                   // five wide: nobody in the backfield; the QB is the only back
  W.progression = src.progression;
  // a verticals call (four or more men running deep): the QB will put it up for a man in single coverage
  W.letFly = LETFLY && src.players.filter((q) => q.route && q.route.pts && q.route.pts[q.route.pts.length - 1][1] >= 17).length >= 4;
  W.noOutlet = src.players.filter((q) => q.route && q.route.pts).every((q) => q.route.pts[q.route.pts.length - 1][1] >= 17);
}

// ---------------------------------------------------------------- the calls: zone tracks, man rules
const COV_TRACKS = G.ORACLE_COV_TRACKS || ((typeof module !== 'undefined' && typeof require === 'function') ? require('./covtracks.js') : {});
const COVER_ORDER = ['CB_L', 'S_L', 'LB_L', 'LB_M', 'LB_R', 'S_R', 'CB_R'];
// the seven coverage men by where they stand (a flipped call swaps the names, not the jobs)
function coverSlots(W) {
  const by = (role) => W.defs.filter((d) => d.role === role).sort((a, b) => a.x0 - b.x0);
  const cb = by('CB'), sf = by('S'), lb = by('LB');
  return { CB_L: cb[0], S_L: sf[0], LB_L: lb[0], LB_M: lb[1], LB_R: lb[2], S_R: sf[1], CB_R: cb[1] };
}
// the recorded look: a pass play's own; a run borrows the pass look of its formation (the zone drop is the formation's)
function lookTrack(W, call) {
  const src = W.play.src;
  if (!src) return null;
  let num = src.number;
  if (!W.play.pass) { const pp = PASS_PLAYS.find((q) => q.formation === src.formation); if (!pp) return null; num = pp.number; }
  const look = COV_TRACKS[num + (W.play.flip ? 'm' : '')];
  return look ? look[call] || null : null;
}
function trackAt(d, t) {
  const k = d.trk, n = k.n || 7, f = clamp(t / 0.1, 0, 50), i = Math.min(Math.floor(f), 49), u = f - i, a = (i * n + k.j) * 2, b = ((i + 1) * n + k.j) * 2;
  return { x: k.p[a] + (k.p[b] - k.p[a]) * u, y: k.p[a + 1] + (k.p[b + 1] - k.p[a + 1]) * u };
}
function ownAt(W, d, t) {
  const pid = d.trk.o[Math.min(Math.round(t / 0.1), 50) * (d.trk.n || 7) + d.trk.j];
  return pid ? W.off.find((p) => p.pid === pid && released(W, p)) || null : null;
}
// ---------------------------------------------------------------- the game's defensive playbook
// The 40 defensive plays of the game (8 fronts: goal line 6-2, 4-4 stack, Bear 46, 4-3, 3-4, nickel Bear, nickel, dime;
// each with man, Cover 2, Cover 3, Cover 4 and a blitz), recorded from the coverage lab against every pass look
// (gen-tracks.py, build-tracks.js): who is on the field, where each man lines up, who rushes, and how every coverage man
// moves (zone and man) until the throw. A run play borrows the pass look of its formation, as the trainer's calls do.
const IS_NODE = typeof module !== 'undefined' && typeof require === 'function';
const DEF_PLAYS = G.ORACLE_DEF_PLAYS || (IS_NODE ? (() => { try { return require('./tracks/index.js'); } catch (e) { return []; } })() : []);
// (the trainer's hand-built 4-3 calls came first and are not part of the oracle any more: the game's own defensive
// plays are. They stay here only as fixtures for the tests that were written on them; `gameDefenseIds` leaves them
// out, and the viewer, the sweep and the measuring tools all go through it. An old link to one opens the game's
// 4-3 call of the same coverage: OLD_CALLS.)
for (const k of ['c2', 'c3', 'c1', 'c1b', 'c0', 'sy', 'so']) { DEFENSES[k].front = 'Trainer 4-3'; DEFENSES[k].trainer = true; }
const OLD_CALLS = { c2: 'four_three_cover_2', c3: 'four_three_cover_3', c1: 'four_three_man', c1b: 'four_three_blitz', c0: 'four_three_blitz', sy: 'four_four_cover_3', so: 'four_four_cover_3' };
const gameDefenseIds = () => Object.keys(DEFENSES).filter((k) => !DEFENSES[k].trainer);
for (const q of DEF_PLAYS) DEFENSES[q.id] = { name: q.name, front: q.formation, lab: q.id, coverage: q.coverage, align: null };
function labTracks(shell) {
  let S = G.ORACLE_TRACKS && G.ORACLE_TRACKS[shell];
  if (!S && IS_NODE) { try { S = require('./tracks/' + shell + '.js'); } catch (e) { S = null; } }
  return S || null;
}
function labLook(W) {
  const S = labTracks(W.dcall.lab), src = W.play.src;
  if (!S || !src) return null;
  let num = src.number;
  if (!W.play.pass) { const pp = PASS_PLAYS.find((q) => q.formation === src.formation); if (!pp) return null; num = pp.number; }
  return S.looks[num + (W.play.flip ? 'm' : '')] || null;
}
const labRole = (s) => (/^DE/.test(s) ? 'DE' : /^(DT|NT)/.test(s) ? 'DT' : /^(CB|NB|DB)/.test(s) ? 'CB' : /^(S|FS|SS)(_|\d|$)/.test(s) ? 'S' : 'LB');
function buildLabDefense(W, L, add) {
  for (const [id, , x, y] of L.non) {
    const role = labRole(id), dl = role === 'DE' || role === 'DT';
    const d = add('D', role, id, x, y, { job: dl ? 'pen' : 'blitz', ex: null });
    if (!dl) d.gapX = clamp(x, -3, 3);
  }
  for (const [id, pos, kind, role, deep, target, p, o] of L.defs) {
    const job = kind === 'man' ? 'man' : kind === 'spy' ? 'lb' : deep ? ({ deep_third: 'third', deep_middle: 'mid' }[role] || 'half') : (/flat/.test(role) ? 'flat3' : 'hook');
    const d = add('D', labRole(pos || id), id, p[0], p[1], { job, ex: kind === 'man' ? { off: 1.2 } : null });
    // zone men move on the lab's track; a man defender lines up where the lab puts him on the man the lab gives him, then
    // plays the trainer's man rule (the lab's man tracks know every route in advance and shadow it perfectly)
    if (kind !== 'man') d.trk = { p, o, j: 0, n: 1 };
    d.deep = !!deep; d.labKind = kind; d.manTarget = target; d.labRole = role;
    if (kind === 'spy') d.spyAlways = true;
  }
}
function setupLabDefense(W) {
  for (const d of W.defs) {
    if (d.labKind !== 'man') continue;
    d.manP = W.off.find((q) => q.pid === d.manTarget) || null;
    if (!d.manP) { d.job = 'robber'; d.ex = null; }
  }
  if (SAFETY_LAST) safetiesLast(W);
  callSpy(W); backSpy(W);
  coverDown(W); blitzCreep(W); setPress(W);
  W.defStrong = 1;
  zoneBoxes(W);
  W.spy = pickSpy(W);
}
// THE LAST MAN. The coverage lab's man calls lock the safeties on slot men, tight ends and backs and leave a
// linebacker or two in a short zone, so nobody is deep and one missed step is a touchdown. A safety is the last man:
//   - a safety dropping to a short zone in a man call plays deep and free instead;
//   - a safety in man hands his man to a linebacker (or corner) who was only dropping to a short zone, when there is
//     one, and plays deep and free: one free safety is Cover 1, two split the field in halves;
//   - with nobody to hand him to (a blitz, Cover 0, the goal line) he keeps his man and plays him from on top.
const SAFETY_LAST = globalThis.SAFETY_LAST === undefined ? 1 : globalThis.SAFETY_LAST;
// STAYING ON TOP. How deep a man has to be to stay C yards over a receiver who is coming at him: the cushion, plus the
// ground he is going to lose while he gets up to the receiver's speed, and nothing extra once he is running with him.
// (Two earlier rules looked a fixed time ahead: 0.4 s let a seam run by a flat-footed safety; 0.9 s kept him ten
// yards over the route, and the seam was thrown in front of him all day.)
const ZONE_HOLD = globalThis.ZONE_HOLD === undefined ? 1 : globalThis.ZONE_HOLD, FREE_MID = globalThis.FREE_MID === undefined ? 1 : globalThis.FREE_MID;
const HALVES_INSIDE = globalThis.HALVES_INSIDE === undefined ? 1 : +globalThis.HALVES_INSIDE;
const TOP_ZONE = globalThis.TOP_ZONE || 2.5, TOP_MAN = globalThis.TOP_MAN || 2.5, TOP_FREE = globalThis.TOP_FREE || 4.0, TOP_SLOW = globalThis.TOP_SLOW || 2.0;
function onTop(d, m, C) {
  const close = Math.max(0, m.vy - Math.max(d.vy, 0));
  return m.y + C + close * close / (2 * d.amax * 0.85) + Math.max(m.vy, 0) * 0.15;
}
function safetiesLast(W) {
  if (W.dcall.coverage && W.dcall.coverage !== 'man' && !W.defs.some((d) => d.role === 'S' && d.job === 'man')) return;
  const place = (d, x, y) => { d.x += x - d.x0; d.y += y - d.y0; d.x0 = x; d.y0 = y; d.tx = d.x; d.ty = d.y; };
  const freed = [];
  const free = (d) => { d.job = 'mid'; d.free = true; d.deep = true; d.trk = null; d.manP = null; d.labKind = 'free'; d.ex = null; d.spyAlways = false; freed.push(d); };
  const isMan = W.defs.some((d) => d.job === 'man' && d.manP);
  if (!isMan) return;
  for (const d of W.defs) if (d.role === 'S' && d.trk && !d.deep && d.job !== 'blitz') free(d);
  const droppers = () => W.defs.filter((d) => d.role !== 'S' && !isDL(d) && d.trk && !d.deep && d.job !== 'blitz' && d.job !== 'pen' && !d.spyAlways && !freed.includes(d));
  const safMan = W.defs.filter((d) => d.role === 'S' && d.job === 'man' && d.manP);
  // the easiest hand-overs first: the dropper already nearest the safety's man
  const pairs = [];
  for (const sf of safMan) for (const q of droppers()) pairs.push({ sf, q, c: hyp(q.x0 - sf.manP.x0, q.y0 - sf.manP.y0) + (sf.manP.role === 'WR' && q.role === 'LB' ? 2 : 0) });
  pairs.sort((a, b) => a.c - b.c);
  const used = new Set();
  for (const pr of pairs) {
    if (used.has(pr.sf) || used.has(pr.q)) continue;
    used.add(pr.sf); used.add(pr.q);
    const m = pr.sf.manP, q = pr.q, inside = Math.sign(-m.x0) || 1;
    q.job = 'man'; q.manP = m; q.trk = null; q.zbox = null; q.labKind = 'man'; q.ex = { off: 1.2 };
    place(q, m.x0 + inside * 1.0, m.role === 'RB' || m.y0 < -3 ? Math.max(q.y0, 4.0) : clamp(q.y0, 3.5, 5.5));
    free(pr.sf);
  }
  // the free men line up deep: one in the middle of the field, two on the halves
  freed.sort((a, b) => a.x0 - b.x0);
  if (freed.length === 1) { freed[0].freeSide = 0; place(freed[0], clamp(freed[0].x0 * 0.4, -5, 5), 12.5); }
  else freed.forEach((d, i) => { d.freeSide = i < freed.length / 2 ? -1 : 1; place(d, d.freeSide * 9.5, 13); });
}
// ---------------------------------------------------------------- the call's zones (what Cover 2 / 3 / 4 look like)
// The coverage lab's tracks react to the routes, and left alone they can drift out of the shell (a Cover 2 corner
// running to 18 yd, a Cover 3 middle safety sitting at 9). Each zone man gets the zone his call gives him - deep halves,
// thirds or quarters by how many are deep; under them the outside men take the flats (curl-flat behind three or four
// deep), the middle man the middle hole, the rest the hooks - and everything he does (the lab's track, his sense, his
// alignment) stays inside it. A deep man also stays over the top of the deepest man in his zone.
const ZHALF = 26.65;
function zoneBoxes(W) {
  const zm = W.defs.filter((d) => d.trk && d.job !== 'man' && d.job !== 'blitz' && !d.spyAlways);
  if (!zm.length) return;
  let deep = W.dcall.lab ? zm.filter((d) => d.deep) : zm.slice().sort((a, b) => trackAt(b, 1.2).y - trackAt(a, 1.2).y).slice(0, W.dcall.zone === 'c2' ? 2 : 3);
  deep = deep.slice().sort((a, b) => a.x0 - b.x0);
  const nd = deep.length, cuts = nd === 2 ? [-ZHALF, 0, ZHALF] : nd === 3 ? [-ZHALF, -8.9, 8.9, ZHALF] : [-ZHALF, -13.3, 0, 13.3, ZHALF];
  deep.forEach((d, i) => {
    const one = nd === 1 || nd > 4;
    d.zbox = { k: one ? 'deep middle' : nd === 2 ? 'deep half' : nd === 3 ? 'deep third' : 'deep quarter',
      x0: one ? -12 : cuts[i] - 1.5, x1: one ? 12 : cuts[i + 1] + 1.5, y0: nd >= 3 && (i === 0 || i === nd - 1) ? 7.5 : nd >= 4 ? 9 : 11, y1: 50 };   // (corners bail from 7-8)
    d.deep = true;
  });
  const under = zm.filter((d) => !deep.includes(d)).sort((a, b) => a.x0 - b.x0), nu = under.length;
  under.forEach((d, i) => {
    d.deep = false;
    const sd = i === 0 ? -1 : i === nu - 1 ? 1 : Math.sign(d.x0) || 1, outside = (i === 0 || i === nu - 1) && nu >= 3;
    const role = d.labRole || '';
    if (/curl_flat|flat/.test(role) || (!/hook/.test(role) && outside)) {
      d.zbox = nd === 2 ? { k: 'flat', x0: sd < 0 ? -ZHALF : 8, x1: sd < 0 ? -8 : ZHALF, y0: -1, y1: 12 }
        : { k: 'curl-flat', x0: sd < 0 ? -ZHALF : 4, x1: sd < 0 ? -4 : ZHALF, y0: -1, y1: 13 };
    } else if (nu % 2 === 1 && i === (nu - 1) / 2) d.zbox = { k: 'middle hole', x0: -6, x1: 6, y0: 2, y1: nd === 2 ? 16 : 13 };
    else d.zbox = { k: 'hook', x0: sd < 0 ? -13 : -1, x1: sd < 0 ? 1 : 13, y0: 2, y1: 13 };
  });
  for (const d of zm) { const a = clampZ(d, { x: d.x0, y: d.y0 }); d.x += a.x - d.x0; d.y += a.y - d.y0; d.x0 = a.x; d.y0 = a.y; d.tx = a.x; d.ty = a.y; }
  alignZone(W, zm);
}
// ================================================================ WHERE A ZONE DEFENCE LINES UP
// The coverage lab's recording starts every man where the lab stood him, and outside its own dime personnel that is
// not where a defence lines up: in Cover 3 the curl-flat men stood on the wide receivers under the corners with nobody
// near the slots, corners sat ten yards off, and with one safety on the field a linebacker played a deep half while a
// corner played a hook. Two repairs, both before the snap; the lab's reactions to the routes are kept.
//   WHO  a deep zone goes to a defensive back before a linebacker, and on one side the corner has the flat and the
//        backer the hook, not the other way round (the two men trade zones and recordings);
//   WHERE each man lines up by his zone and the formation in front of him:
//        deep third / quarter outside   over the widest receiver, 7.5 yd off
//        deep middle                    12.5 yd over the ball, a step to the passing strength
//        deep half                      12.5 yd, two yards outside the hash
//        deep quarter inside            10.5 yd over the second receiver (or the hash)
//        flat (Cover 2 corner)          on the widest receiver, 5 yd off, outside shade
//        curl-flat                      over the slot at 5 yd; no slot: two yards outside the tight end, or apexed
//                                       between the end of the line and the wide receiver; nobody out there: a step
//                                       outside the end of the line
//        hook                           4.8 yd, stacked behind the line toward his side (shaded out to a slot)
//        middle hole                    5 yd over the ball
// After the snap each man works from where he lined up into the lab's recording over the first second and a half.
const ZONE_ALIGN = globalThis.ZONE_ALIGN === undefined ? 1 : globalThis.ZONE_ALIGN, ALIGN_HOLD = 0.25, ALIGN_MERGE = 1.6;
const LB_DEEP_TRADE = RG('LB_DEEP_TRADE', 1);
function alignZone(W, zm) {
  if (!ZONE_ALIGN || !zm.length) return;
  const isDB = (d) => d.role === 'S' || d.role === 'CB' || d.role === 'NB';
  const side = (d) => (d.zbox.x0 + d.zbox.x1 < -0.5 ? -1 : d.zbox.x0 + d.zbox.x1 > 0.5 ? 1 : 0);
  const trade = (a, b) => { for (const k of ['trk', 'zbox', 'deep', 'job', 'labRole']) { const v = a[k]; a[k] = b[k]; b[k] = v; } };
  // ---- who
  // (the corner and the flat first: a corner on his receiver is the picture everyone expects; then the deep zones)
  for (const s of [-1, 1]) {
    const cb = zm.find((q) => q.role === 'CB' && !q.deep && /hook|middle/.test(q.zbox.k) && q.x0 * s > 0);
    const lb = zm.find((q) => !isDB(q) && !q.deep && /flat/.test(q.zbox.k) && side(q) === s);
    if (cb && lb) trade(cb, lb);
  }
  for (const d of zm.filter((q) => q.deep && !isDB(q))) {
    const pool = zm.filter((q) => !q.deep && isDB(q) && !/flat/.test(q.zbox.k));
    let pick = pool.sort((a, b) => (a.role === 'S' ? 0 : 1) - (b.role === 'S' ? 0 : 1) || Math.abs(a.x0 - d.x0) - Math.abs(b.x0 - d.x0))[0];
    // (with one safety, Cover 2 and Cover 4 have both corners in the flats and nobody else: the backer kept his deep half
    // or quarter, 4-4 and Bear 46, 3 Oct. The corner on his side takes it, the backer the flat: Cover 2 invert.)
    if (!pick && LB_DEEP_TRADE) pick = zm.filter((q) => !q.deep && q.role === 'CB' && /flat/.test(q.zbox.k) && Math.sign(q.x0) === (side(d) || Math.sign(d.x0)))[0];
    if (pick) trade(d, pick);
  }
  // ---- where
  const qb = W.qb;
  const onLine = W.off.filter((p) => p !== qb && p.role !== 'OL' && p.y0 > -2.5);
  const lineEnd = (s) => Math.max(...W.off.filter((p) => p.role === 'OL' || (p.role === 'TE' && p.y0 > -1.6 && Math.abs(p.x0) < 7)).map((p) => p.x0 * s), 2.4);
  const recs = (s) => onLine.filter((p) => p.x0 * s > 1.5).sort((a, b) => b.x0 * s - a.x0 * s);       // widest first
  const strong = recs(1).length > recs(-1).length ? 1 : recs(-1).length > recs(1).length ? -1 : 0;
  const deep = zm.filter((d) => d.deep).sort((a, b) => (a.zbox.x0 + a.zbox.x1) - (b.zbox.x0 + b.zbox.x1)), nd = deep.length;
  const spot = new Map();
  deep.forEach((d, i) => {
    const s = side(d) || (i < nd / 2 ? -1 : 1), R = recs(s), end = lineEnd(s);
    const k = d.zbox.k, outer = nd >= 3 && (i === 0 || i === nd - 1);
    if (k === 'deep middle' || (k === 'deep third' && !outer)) spot.set(d, [strong * 1.0, 12.5]);
    else if (k === 'deep half') spot.set(d, [s * 9.0, 12.5]);
    else if (outer) spot.set(d, [R.length && R[0].x0 * s >= 8 ? clamp(R[0].x0, -19.5, 19.5) : s * (end + 6), 7.5]);
    else { const two = R[1] || (R[0] && R[0].x0 * s < 8 ? R[0] : null); spot.set(d, [s * clamp(two ? two.x0 * s : 6.5, 4, 9), 10.5]); }
  });
  const under = zm.filter((d) => !d.deep);
  for (const d of under) {
    const k = d.zbox.k, s = side(d) || Math.sign(d.x0) || 1, R = recs(s), end = lineEnd(s);
    const wide = R[0] && R[0].x0 * s >= 8 ? R[0] : null, two = wide ? R[1] : R[0];
    if (k === 'middle hole') spot.set(d, [0, 5.0]);
    else if (k === 'flat') spot.set(d, wide ? [clamp(wide.x0 + s * 0.7, -21, 21), 5.0] : [s * (end + 3.0), 4.0]);
    else if (k === 'curl-flat') {
      if (two && two.x0 * s > end + 2.5) spot.set(d, [two.x0 - s * 0.5, 5.0]);                       // over the slot
      else if (two) spot.set(d, [two.x0 + s * 2.0, 4.5]);                                           // outside the tight end
      else if (wide) spot.set(d, [s * Math.min(end + (wide.x0 * s - end) * 0.45, end + 6), 4.5]);   // the apex
      else spot.set(d, [s * (end + 2.5), 4.0]);                                                     // nobody out there: the overhang
    } else {                                                                                        // hook
      // (out toward a slot only when nobody else has him: with a curl-flat man over the slot the hook stays home)
      const helped = under.some((q) => q !== d && /flat/.test(q.zbox.k) && side(q) === s && q.role !== 'CB');
      const slot = !helped && two && two.x0 * s > end + 2.5 ? two : null;
      spot.set(d, [s * (slot ? clamp(slot.x0 * s - 3.0, 2.8, 6.5) : 3.0), 4.8]);
    }
  }
  // two men on the same spot (two hooks to one side): the second steps inside
  const used = [];
  for (const d of under) { const p = spot.get(d); while (used.some((q) => Math.abs(q[0] - p[0]) < 2.2 && Math.abs(q[1] - p[1]) < 1.5)) p[0] -= (Math.sign(p[0]) || 1) * 2.4; used.push(p); }
  for (const d of zm) {
    const p = spot.get(d); if (!p) continue;
    const a = clampZ(d, { x: p[0], y: p[1] }), t0 = trackAt(d, 0);
    d.x += a.x - d.x0; d.y += a.y - d.y0; d.x0 = a.x; d.y0 = a.y; d.tx = a.x; d.ty = a.y;
    d.aoff = { x: a.x - t0.x, y: a.y - t0.y };
  }
}

function clampZ(d, q, pad) {
  const b = d.zbox; if (!b) return endSquash(d.endY, q);
  const m = pad || 0;
  return endSquash(d.endY, { x: clamp(q.x, b.x0 - m, b.x1 + m), y: clamp(q.y, b.y0 - m, b.y1 + m) });
}
// THE SHORT FIELD (6 Oct, the user: "players are unaware of the end zone. The safeties don't shorten the field when they
// are inside the end zone, so they end up hanging out at the edge pointlessly. The CBs do it to some degree too").
// Every depth the coverage asks for was an open-field depth: at the 8 a deep safety still lined up 13 yd off and
// backpedalled to the end line. Near the goal line the depths are squeezed into what is left of the field: anything
// past END_SQ_FROM of the room (to END_SQ_PAD short of the end line) is pressed toward it ever more tightly, so a deep
// landmark lands a few yards deep in the end zone and nothing is ever past the end line. From midfield the room is
// more than END_SQ_OPEN and nothing changes. And while the ball is held, no defender backs up past half way between END_SQ_TOP
// yd over the deepest receiver and the end line (integrate): the receivers cannot get behind him past it.
const END_SQ_PAD = MG0('END_SQ_PAD', 2), END_SQ_FROM = MG0('END_SQ_FROM', 0.4), END_SQ_OPEN = MG0('END_SQ_OPEN', 40), END_SQ_TOP = MG0('END_SQ_TOP', 3);
function endSquashY(endY, y) {
  if (!(endY > 0)) return y;
  const room = endY - END_SQ_PAD;
  if (room >= END_SQ_OPEN) return y;
  const a = END_SQ_FROM * room;
  return y <= a ? y : a + (room - a) * (1 - Math.exp(-(y - a) / (room - a)));
}
function endSquash(endY, q) { if (!(endY > 0) || q.y <= 0) return q; const y = endSquashY(endY, q.y); return y === q.y ? q : { x: q.x, y }; }
// where a zone man goes on his track, kept in his zone; a deep man over the top of the deepest receiver in it
function zoneSpot(W, d, t) {
  let tr = trackAt(d, t);
  // (from where he lined up into the lab's recording over the first second and a half)
  if (d.aoff) { const k = 1 - ramp(t, ALIGN_HOLD, ALIGN_MERGE); if (k > 0) tr = { x: tr.x + d.aoff.x * k, y: tr.y + d.aoff.y * k }; }
  let q = clampZ(d, tr);
  if (d.deep && d.zbox) {
    let top = -9;
    // (he gives ground early: a man coming at him at full speed is where he will be in a second, not where he is)
    const dh = deepHalf(d);
    for (const m of W.off) if (m !== W.qb && released(W, m) && m.x > d.zbox.x0 - 1 && m.x < d.zbox.x1 + 1) top = Math.max(top, onTop(d, m, TOP_ZONE + (d.cush ? CUSH_TOP : 0) + (dh ? dhTop(d, m) : deepGap(d, m))));
    if (dh) top = Math.max(top, dhBail(W, d, t));          // (the deep half bails: see DH)
    if (top > q.y) q = { x: q.x, y: top };
  }
  return q;
}
const DEEP_AHEAD = globalThis.DEEP_AHEAD || 0.9;
const SPY_LATE = 2.6, SPY_DEPTH = RG('SPY_DEPTH', 3.0), SPY_GO = RG('SPY_GO', 0.5);
// THE CALLED SPY: who it is, and what he gives up. He keeps his alignment (an end stands up a yard and a half off
// the ball; a backer walked out over a receiver comes back inside the tackles), has no man and no zone, and does not
// rush. The call makes up for him as it makes up for anyone else: `coverDown` gives his man to somebody.
function callSpy(W) {
  const k = W.spyCall;
  if (!k || k === 'none') return;
  const lbs = W.defs.filter((d) => d.role === 'LB').sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0));
  const lab = (re) => W.defs.find((d) => re.test(d.label)) || null;
  let d = null;
  if (k === 'de_l') d = lab(/^DE_L/) || W.defs.filter((q) => q.role === 'DE').sort((a, b) => a.x0 - b.x0)[0];
  else if (k === 'de_r') d = lab(/^DE_R/) || W.defs.filter((q) => q.role === 'DE').sort((a, b) => b.x0 - a.x0)[0];
  else if (k === 'mike') d = lab(/^MIKE/) || lbs[0];
  else if (k === 'will') d = lab(/^WILL/) || lab(/^OLB_R/) || lbs[1] || lbs[0];
  else if (k === 'sam') d = lab(/^SAM/) || lab(/^OLB_L/) || lbs[lbs.length - 1];
  if (!d) return;
  const place = (q, x, y) => { q.x += x - q.x0; q.y += y - q.y0; q.x0 = x; q.y0 = y; q.tx = q.x; q.ty = q.y; };
  d.spyWas = d.job; W.spyLeft = d.job === 'man' ? d.manP : null; d.job = 'lb'; d.spyAlways = true; d.spyCalled = true;
  d.manP = null; d.trk = null; d.zbox = null; d.free = false; d.deep = false; d.gapX = undefined; d.ex = null; d.labKind = 'spy';
  if (isDL(d)) place(d, d.x0, Math.max(d.y0, 1.6));
  else place(d, clamp(d.x0, -5, 5), Math.max(d.y0, 3.6));
  W.spyWho = d.label;
}
// THE BACK SPY (5 Oct, the game's book: "if you constantly throw to the RB they will eventually blanket him"). On the
// call (opts.backSpy) the backer nearest the back takes him man to man whatever the coverage: he carries him out of the
// backfield, and if the back stays in to block he rushes (GREEN DOG, as any man defender does). His zone is left open,
// which is the price: the middle is softer for everyone else.
function backSpy(W) {
  if (!W.backSpyCall) return;
  const back = W.off.filter((m) => (m.role === 'RB' || m.role === 'FB') && m.y0 < -2).sort((a, b) => (a.role === 'RB' ? 0 : 1) - (b.role === 'RB' ? 0 : 1))[0];
  if (!back || W.defs.some((d) => d.job === 'man' && d.manP === back)) return;
  const pick = W.defs.filter((d) => d.role === 'LB' && d.job !== 'blitz' && d.job !== 'man' && d.job !== 'pen' && !d.spyCalled)
    .sort((a, b) => Math.abs(a.x0 - back.x0) - Math.abs(b.x0 - back.x0))[0];
  if (!pick) return;
  pick.job = 'man'; pick.manP = back; pick.trk = null; pick.zbox = null; pick.free = false; pick.deep = false; pick.labKind = 'man';
  pick.ex = { off: 1.2 }; pick.gapX = undefined; pick.spyAlways = false; pick.backSpy = true;
  W.backSpyWho = pick.label;
}
function pickSpy(W) {
  const lab = W.defs.find((d) => d.spyAlways);
  if (lab) return lab;
  if (W.dcall.zone || (W.dcall.lab && W.dcall.coverage !== 'man')) {      // a zone call: the middle backer spies
    const lb = W.defs.filter((d) => d.role === 'LB' && d.job !== 'blitz' && d.job !== 'pen').sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[0];
    if (lb) return lb;
  }
  const rob = W.defs.filter((d) => d.job === 'robber' && d.role !== 'CB').sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[0];
  if (rob) return rob;
  return W.defs.filter((d) => d.role === 'LB').sort((a, b) => Math.abs(a.x0) - Math.abs(b.x0))[0] || null;
}
// ================================================================ COVER DOWN, GREEN DOG, PRESS
// COVER DOWN. A man or blitz call accounts for every eligible receiver before anyone rushes: the first rule of
// pressure. When the offence lines up with more receivers than the call has men for, the nearest defender who was only
// robbing or dropping short takes the uncovered man; failing that the nearest blitzer who is not a down lineman gives
// up his rush and covers him; and last a free safety comes down (that is Cover 0). The cost of a blitz against a
// spread formation is paid in rushers, never in a receiver nobody has. A back is the last man covered: with nobody
// left for him he is left to whoever sees him come out.
const COVER_DOWN = globalThis.COVER_DOWN === undefined ? 1 : globalThis.COVER_DOWN;
function isBlitzCall(W) { const dc = W.dcall; return dc.man === 'c0' || dc.man === 'c1b' || dc.coverage === 'blitz' || /blitz/i.test(dc.name || ''); }
function coverDown(W) {
  W.blitzCall = isBlitzCall(W);
  if (!COVER_DOWN) return;
  if (!W.defs.some((d) => d.job === 'man' && d.manP) || W.defs.some((d) => d.trk && d.deep)) return;      // a zone call covers grass
  const place = (d, x, y) => { d.x += x - d.x0; d.y += y - d.y0; d.x0 = x; d.y0 = y; d.tx = d.x; d.ty = d.y; };
  const isBack = (m) => (m.role === 'RB' || m.role === 'FB') && m.y0 < -2;
  const need = W.off.filter((m) => m !== W.qb && m.role !== 'OL' && !W.defs.some((d) => d.manP === m && d.job === 'man'))
    .sort((a, b) => (isBack(a) ? 1 : 0) - (isBack(b) ? 1 : 0) || Math.abs(b.x0) - Math.abs(a.x0));
  for (const m of need) {
    const rank = (d) => (d.free ? 2 : d.job === 'blitz' ? 1 : 0);
    const pool = W.defs.filter((d) => !isDL(d) && d.job !== 'man' && d.job !== 'pen' && !d.spyCalled && !(d.free && isBack(m) && m !== W.spyLeft));
    const pick = pool.sort((a, b) => rank(a) - rank(b) || hyp(a.x0 - m.x0, a.y0 - m.y0) - hyp(b.x0 - m.x0, b.y0 - m.y0))[0];
    if (!pick) break;
    const was = pick.job;
    pick.job = 'man'; pick.manP = m; pick.trk = null; pick.zbox = null; pick.free = false; pick.deep = false; pick.labKind = 'man'; pick.ex = { off: 1.2 }; pick.gapX = undefined; pick.spyAlways = false;
    pick.coverDown = was;
    const inside = -Math.sign(m.x0 || 1);
    if (isBack(m)) place(pick, clamp(m.x0 + (Math.sign(pick.x0 - m.x0) || 1) * 2.0, -6, 6), 4.5);
    else place(pick, m.x0 + inside * 1.0, pick.role === 'LB' ? 4.5 : 5.5);
    (W.coverDowns = W.coverDowns || []).push({ who: pick.label, on: m.label, was });
  }
}
// GREEN DOG. A man defender whose man stays in to block has nobody to cover: he adds himself to the rush. This is how
// a blitz keeps its numbers against a heavy protection and loses them against a spread one.
const GREEN_DOG = globalThis.GREEN_DOG === undefined ? 1 : globalThis.GREEN_DOG, GREEN_DOG_T = 0.9;
function greenDog(W, d) {
  const m = d.manP;
  if (!GREEN_DOG || d.job !== 'man' || !m || W.t < GREEN_DOG_T || d.role === 'CB' || d.free) return false;
  if (released(W, m) || m.pjob === 'ROUTE' || m.role === 'QB') return false;
  if (!(m.pjob === 'PROTECT' || m.pjob === 'FAKE_THEN_PROTECT' || (m.pjob === 'CHECK_RELEASE' && (m.stayIn || W.t >= (m.releaseAt || 0.6) + 0.5)))) return false;
  d.job = 'blitz'; d.gapX = clamp(d.x, -3.5, 3.5); d.greenDog = true; d.manP = null;
  W.events.push({ t: W.t, kind: 'green-dog', who: d.label });
  return true;
}
// PRESS. A man defender lined up on a receiver at the line of scrimmage jams him as he comes off the ball. Every
// receiver gets off the press; how long it takes is his strength off the line against the defender's press, and luck:
//   a clean release   he is by him at once, and the defender is left a step behind him, chasing;
//   slowed            a quarter to half a second, the defender on his hip or just behind as he gets going;
//   jammed            held up for a half second to a second and more: the route's timing is gone.
// So pressing takes the quick throw away and buys the rush time, and it costs the cushion: a defender who loses at the
// line is trailing a man with nobody over the top. Blitz calls press (there is no time and no help anyway), and so does
// any man call whose defenders line up at the line (Dime Press Man).
const PRESS = globalThis.PRESS === undefined ? 1 : globalThis.PRESS;
const PRESS_BEAT = globalThis.PRESS_BEAT || 0.32;      // s a defender beaten clean is left flat-footed (a third of it when he only slowed him)
const PRESS_REACH = 1.5, PRESS_NOISE = globalThis.PRESS_NOISE || 0.9, PRESS_SLOW = 0.15, PRESS_UNTIL = 1.6;
// THE FIGHT. The first press was a dice roll at first touch: one time in six the receiver was by him untouched, half
// the time he was held for a quarter second, and it looked like nobody pressed at all. A press is a fight that both
// men are in for a while: the defender mirrors him off the ball (he does not let him run by: PRESS_MIRROR), gets his
// hands on him, and they work against each other for PRESS_MIN to well over a second while the receiver fights to
// one side and up the field and the defender rides him. How it ends is his strength off the line against the press:
//   the receiver wins   he comes off clean and the defender is a step behind him (PRESS_BEAT)
//   even                he gets off with the defender on his hip, in phase
//   the defender wins   he is held up longest and comes off with the defender on top of him
// While it lasts the two are in contact (the film shows them engaged).
const TOP_NOHELP = MG0('TOP_NOHELP', 3.0), BLITZ_OFF = MG0('BLITZ_OFF', 1), BLITZ_OFF_CB = MG0('BLITZ_OFF_CB', 5.5), BLITZ_OFF_S = MG0('BLITZ_OFF_S', 6.5), BLITZ_OFF_IN = MG0('BLITZ_OFF_IN', 4.5);
const MAN_ALONE = MG0('MAN_ALONE', 1), MAN_ALONE_CB = MG0('MAN_ALONE_CB', 3.5), MAN_ALONE_IN = MG0('MAN_ALONE_IN', 3.5), MAN_ALONE_TOP = MG0('MAN_ALONE_TOP', 1.0), MAN_ALONE_WIDE = MG0('MAN_ALONE_WIDE', 9), MAN_ALONE_GOAL = MG0('MAN_ALONE_GOAL', 10);
const MAN_BACK_OFF = MG0('MAN_BACK_OFF', 1);
const PRESS_MIN = MG0('PRESS_MIN', 0.35), PRESS_MIRROR = MG0('PRESS_MIRROR', 0.95), PRESS_FIGHT_V = MG0('PRESS_FIGHT_V', 0.3);
function setPress(W) {
  if (!PRESS) return;
  const place = (d, x, y) => { d.x += x - d.x0; d.y += y - d.y0; d.x0 = x; d.y0 = y; d.tx = d.x; d.ty = d.y; };
  for (const d of W.defs) {
    const m = d.manP;
    if (d.job !== 'man' || !m || isDL(d)) continue;
    // (the man on a back in a blitz call waits at linebacker depth over him, he does not stand in the line)
    if (W.blitzCall && W.tech !== 'press' && BLITZ_OFF && m.y0 < -1.6 && d.y0 < 4.0) { place(d, clamp(m.x0, -6, 6), m.y0 < -4.2 ? 4.8 : 4.0); continue; }
    // (and in any man call, press or not, 3 Oct: nobody presses a back three to seven yards behind the line. The lab's
    // alignment stood the man on a fullback ON the line over him - in the A gap, an eighth man up front against the run)
    if (MAN_BACK_OFF && m.y0 < -1.6 && d.y0 < 2.5) { place(d, clamp(m.x0, -6, 6), m.y0 < -4.2 ? 4.8 : 4.0); continue; }
    if (!(m.role === 'WR' || m.role === 'TE') || m.y0 < -1.6) continue;              // receivers on or near the line, not backs
    const atLine = d.y0 - m.y0 <= 1.6;
    const inside = -Math.sign(m.x0 || 1);
    // A BLITZ IS NOT ELEVEN MEN ON THE LINE. Every man defender of a blitz call used to press: with six rushing that
    // put ten or eleven defenders within a yard of the ball, safeties nose to nose with slot receivers and nobody
    // behind any of them, so one lost jam was a man running free. With no help behind him a man defender plays OFF
    // and INSIDE: far enough that nobody runs by him at the snap, between his man and the QB, where the quick throw
    // a blitz forces is the one he can drive on. The men who are coming are the ones who walk up. (Call Press with
    // the blitz and they all come up and jam, as before.)
    if (W.blitzCall && W.tech !== 'press' && BLITZ_OFF) {
      const off = m.role === 'TE' || Math.abs(m.x0) < 6 ? BLITZ_OFF_IN : d.role === 'CB' ? BLITZ_OFF_CB : BLITZ_OFF_S;
      if (W.tech !== 'cushion' || d.y0 < m.y0 + off) place(d, m.x0 + inside * 1.0, Math.max(d.y0, m.y0 + off));
      d.noHelp = true;                                     // (and he stays over the top of him: there is nobody behind)
      continue;
    }
    // A MAN DEFENDER IS UP OR HE IS OFF. Most man calls lined their corners up two yards off the receiver: too far
    // to get a hand on him, too close to turn and run with him. On anything vertical the receiver was past him by
    // 1.3 s (the corner was BEHIND his man on 86% of the deep balls thrown at him), and with one safety or none
    // there was nobody behind that. With two safeties over the top that alignment is trail technique and it is
    // fine. With nobody deep on his side (no free safety at all; or one, in the middle, and his man is out wide)
    // he plays OFF and stays on top (MAN_ALONE_TOP), and drives on what is thrown in front of him. Backed up near
    // his own goal line there is no room to be off: there he comes up and jams. (Call Press and he jams anywhere.)
    // (How far off: 3.5 yd and a yard over the top gives up what 5 yd and two yards over does, 3.7 yd a pass play
    // against 5.0 as drawn, and his man is not standing in three yards of grass on every snap.)
    if (MAN_ALONE && !W.blitzCall && !atLine && W.tech !== 'press') {
      const nFree = W.defs.filter((q) => q.free).length;
      if (nFree === 0 || (nFree === 1 && Math.abs(m.x0) >= MAN_ALONE_WIDE)) {
        if ((W.opts.goal || 59) < MAN_ALONE_GOAL) { if (W.tech !== 'cushion') { place(d, m.x0 + inside * 0.4, m.y0 + 1.1); d.press = { st: 'set', inside }; } continue; }
        const off = d.role === 'CB' && Math.abs(m.x0) >= MAN_ALONE_WIDE ? MAN_ALONE_CB : MAN_ALONE_IN;
        if (d.y0 < m.y0 + off) place(d, m.x0 + inside * 1.0, m.y0 + off);
        d.noHelp = true; d.topC = MAN_ALONE_TOP;
        continue;
      }
    }
    if (!(W.blitzCall || atLine || W.tech === 'press') || W.tech === 'cushion') continue;
    place(d, m.x0 + inside * 0.4, m.y0 + 1.1);
    d.press = { st: 'set', inside };
  }
}
function pressThink(W, d) {
  const pr = d.press, m = pr.m || d.manP, t = W.t;
  const dx = m.x - d.x, dy = m.y - d.y, dd = hyp(dx, dy);
  if (pr.st === 'set') {
    // mirror him: stay square in front, give no ground, and go with his release (he does not get to run by)
    const tx = m.x + pr.inside * 0.3 + m.vx * 0.22, ty = Math.max(m.y + 0.85, d.y0 - 0.5), ex = tx - d.x, ey = ty - d.y, el = Math.max(hyp(ex, ey), 0.05);
    const sp = Math.min(d.vmax * PRESS_MIRROR, el * 8);
    d.engA = 12;
    d.wantV = [ex / el * sp, ey / el * sp]; d.tx = tx; d.ty = ty; d.eyes = 'man';
    if (dd < PRESS_REACH && m.y < d.y + 0.6 && t > 0.1) {
      // the jam: his strength off the line against the press, and the day. Whoever wins it, it is a fight first.
      const x = (m.str === undefined ? 0.5 : m.str) - (d.pressSk === undefined ? 0.5 : d.pressSk) + (W.R() - 0.5) * PRESS_NOISE;
      let result, hold, stun;
      if (x > 0.30) { result = 'clean'; hold = PRESS_MIN + 0.15 * W.R(); stun = PRESS_BEAT; }
      else if (x > -0.15) { result = 'slowed'; hold = PRESS_MIN + 0.15 + 0.3 * W.R(); stun = PRESS_BEAT * 0.25; }
      else { result = 'jammed'; hold = Math.min(1.4, PRESS_MIN + 0.4 + 0.45 * W.R() + 0.6 * (-0.15 - x)); stun = 0; }
      pr.side = Math.sign(m.vx) || (W.R() < 0.5 ? -1 : 1);                     // the way the receiver works to get off him
      pr.st = 'jam'; pr.until = t + hold; pr.stun = stun; pr.result = result;
      m.jamUntil = t + hold; m.jammedBy = d.label;
      W.events.push({ t, kind: 'press', who: d.label, on: m.label, result, hold: Math.round(hold * 100) / 100 });
    } else if (t > PRESS_UNTIL || m.y > d.y + 0.6) { pr.st = 'done'; if (m.y > d.y + 0.6) { d.stun = Math.max(d.stun, 0.15); d.stunF = 0.5; } }
    return true;
  }
  if (pr.st === 'jam') {
    // hands on him: he stays square in front and rides him as he works to one side and up the field
    const tx = m.x + pr.inside * 0.15, ty = m.y + 0.75, ex = tx - d.x, ey = ty - d.y, el = Math.max(hyp(ex, ey), 0.05);
    d.wantV = [m.vx + ex / el * Math.min(d.vmax * 0.6, el * 7), m.vy + ey / el * Math.min(d.vmax * 0.6, el * 7)]; d.tx = tx; d.ty = ty; d.eyes = 'man'; d.engA = 12;
    m.pressBy = d; m.pressSide = pr.side;
    if (t >= pr.until) {
      pr.st = 'done'; m.pressBy = null; d.engA = 0;
      if (pr.stun > 0) { d.stun = Math.max(d.stun, pr.stun); d.stunF = 0.35; }
      // (the defender who won it comes off on top of him; even, he is on his hip)
      if (pr.result === 'jammed') { d.vx = m.vx; d.vy = Math.max(m.vy, 2.5); }
    }
    return true;
  }
  return false;
}

// A blitzer does not start flat-footed four yards off the ball: he creeps up and times the snap.
const BLITZ_DEPTH = globalThis.BLITZ_DEPTH || 2.2, BLITZ_START = globalThis.BLITZ_START === undefined ? 3.5 : globalThis.BLITZ_START;
function blitzCreep(W) {
  for (const d of W.defs) {
    if (d.job !== 'blitz' || isDL(d)) continue;
    if (d.y0 > BLITZ_DEPTH) { d.y += BLITZ_DEPTH - d.y0; d.y0 = BLITZ_DEPTH; d.ty = d.y; }
    d.vx = 0; d.vy = -BLITZ_START;
  }
}
function setupDefense(W) {
  setupDefense0(W);
  callSpy(W); backSpy(W);
  coverDown(W); blitzCreep(W); setPress(W);
  W.spy = pickSpy(W);
}
// (the short field: where the end line is, and the alignment squeezed into the room in front of it, either set-up)
function shortFieldAlign(W) {
  const endY = (W.opts.goal || 99) + 10;
  for (const d of W.defs) {
    d.endY = endY;
    const y0 = endSquashY(endY, d.y0);
    if (y0 !== d.y0) { const dy = y0 - d.y0; d.y0 = y0; d.y += dy; d.ty += dy; if (d.aoff) d.aoff.y += dy; }
  }
}
function setupDefense0(W) {
  const dc = W.dcall, C = coverSlots(W), J = (a) => (W.R() * 2 - 1) * a;
  const set = (d, x, y) => { d.x0 = x; d.y0 = y; d.x = x + J(0.15); d.y = y + J(0.15); d.tx = x; d.ty = y; };
  const elig = W.off.filter((p) => p.role !== 'OL' && p.role !== 'QB');
  const back = W.off.find((p) => p.role === 'RB') || null;
  const others = elig.filter((p) => p !== back);
  const left = others.filter((p) => p.x0 < 0).sort((a, b) => a.x0 - b.x0), right = others.filter((p) => p.x0 >= 0).sort((a, b) => b.x0 - a.x0);
  const s = right.length >= left.length ? 1 : -1;                    // the strength: the side with more receivers
  W.defStrong = s;
  const ss = s > 0 ? C.S_R : C.S_L, fs = s > 0 ? C.S_L : C.S_R, slb = s > 0 ? C.LB_R : C.LB_L, wlb = s > 0 ? C.LB_L : C.LB_R;
  if (dc.zone) {
    const trk = lookTrack(W, dc.zone);
    COVER_ORDER.forEach((n, j) => {
      const d = C[n]; if (!d) return;
      if (trk) { d.trk = { p: trk.p, o: trk.o, j }; const a = trackAt(d, 0); set(d, a.x, a.y); }
    });
    // Cover 3's deep middle: the safety whose track goes deepest
    if (dc.zone === 'c3') {
      const depth = (q) => (q.trk ? trackAt(q, 2).y : q === fs ? 1 : 0);
      const deepS = depth(C.S_L) >= depth(C.S_R) ? C.S_L : C.S_R;
      for (const q of [C.S_L, C.S_R]) { q.job = q === deepS ? 'mid' : 'robber'; q.deep = q === deepS; }
    } else for (const q of [C.S_L, C.S_R]) q.deep = true;
    for (const q of [C.CB_L, C.CB_R]) q.deep = dc.zone === 'c3';
    if (dc.box) {                                                    // the strong safety in the box; short yardage walks the backers up
      set(ss, s * 3.0, 5.0); ss.trk = null; ss.job = 'lb'; ss.deep = false;
      if (dc.box === 'sy') for (const q of [C.LB_L, C.LB_M, C.LB_R]) if (q) set(q, q.x0, Math.min(q.y0, 3.0));
    }
    zoneBoxes(W);
    return;
  }
  // man (read-lab man.py _assign_one): the corners take each side's widest man; the strong #2 goes to the strong safety if
  // he is split 5+ yd, else the strong backer; a strong #3 to that backer (else the Mike); the weak #2 to the weak backer;
  // the back to the Mike (else whoever is free); the weak safety is the free safety; anyone left is the robber
  const free = new Set([C.CB_L, C.CB_R, ss, slb, wlb, C.LB_M]), role = new Map();
  const give = (d, m) => { if (!d || !m) return; d.manP = m; role.set(d, 'man'); free.delete(d); };
  const strong = s > 0 ? right : left, weak = s > 0 ? left : right;
  if (left.length) give(C.CB_L, left[0]);
  if (right.length) give(C.CB_R, right[0]);
  if (strong.length > 1) give(Math.abs(strong[1].x0) > 5 ? ss : slb, strong[1]);
  if (strong.length > 2) give(free.has(slb) ? slb : free.has(ss) ? ss : C.LB_M, strong[2]);
  if (weak.length > 1) give(wlb, weak[1]);
  if (weak.length > 2) give(free.has(C.LB_M) ? C.LB_M : ss, weak[2]);
  if (back) for (const d of [C.LB_M, slb, wlb, ss]) if (free.has(d)) { give(d, back); break; }
  role.set(fs, 'free');
  for (const d of Object.values(C)) if (d && !role.has(d)) role.set(d, 'robber');
  // the blitzes: Cover 1 blitz sends the robber; Cover 0 also gives the free safety the weak backer's man and sends that backer
  if (dc.man === 'c1b' || dc.man === 'c0') for (const [d, r] of role) if (r === 'robber') role.set(d, 'blitz');
  if (dc.man === 'c0') {
    const lb = role.get(wlb) === 'man' ? wlb : C.LB_M;
    if (role.get(lb) === 'man') { fs.manP = lb.manP; role.set(fs, 'man'); lb.manP = null; role.set(lb, 'blitz'); }
  }
  // where they line up (man.py alignment, with THE EDGE IN MAN): inside his man 6 off (a backer 4.5); a man within 8 yd of
  // the ball, a yard outside him; the back's man in the box on his side; the free safety 13 over the ball; the robber 8
  // deep on his side; a blitzer 2.5 off the ball over his gap at 4.5
  const sideOf = (d) => (d === C.LB_M ? 0 : d.x0 < 0 ? -1 : 1);
  for (const [d, r] of role) {
    d.job = r === 'man' ? 'man' : r === 'free' ? 'mid' : r === 'blitz' ? 'blitz' : 'robber';
    d.free = r === 'free'; d.deep = r === 'free';
    const lb = d.role === 'LB';
    if (r === 'man') {
      const m = d.manP, inside = -Math.sign(m.x0 || 1);
      d.ex = { off: 1.2 };
      if (m === back) set(d, 2.5 * sideOf(d), 4.5);
      else if (Math.abs(m.x0) < 8) set(d, m.x0 - inside * 1.0, lb ? 4.5 : 5.0);
      else set(d, m.x0 + inside * 1.0, lb ? 4.5 : 6.0);
    } else if (r === 'free') set(d, 0, 13);
    else if (r === 'blitz') { set(d, sideOf(d) * 2.5, 4.5); d.gapX = sideOf(d) * 2.5; }
    else set(d, 2.5 * sideOf(d), 8);
  }
}

// ---------------------------------------------------------------- routes, protection, the QB
// Following a drawn path. With `brake` (a receiver on his route) he runs it the way a body can: he sinks his hips
// before a break, getting down to the speed he can carry through that corner in the room he has (a hitch is nearly a
// stop, a slant barely slows him), and he comes to rest at the end of a route that stops. Without it (blockers, the
// QB's drop) the older rule stays: a short plant just before a sharp corner.
// The first receivers ran every stem flat out to the break point: on a hitch or a stick they went two or three yards
// past it, and the ball, thrown to where the route breaks, came down behind them.
const ROUTE_BRAKE = globalThis.ROUTE_BRAKE === undefined ? 1.15 : globalThis.ROUTE_BRAKE;
// ROUTE RUNNING (2 Oct). A receiver's rating did not change how often he got open: at 1.6 s half of all receivers on a
// route had 2.5 yd of room, mediocre, standard or elite alike (wrcheck.js). Every receiver slowed into every cut the
// same way (to 59% of his speed for a square break), and the man on him was the same beat late. A route runner hides
// the break, and his craft (how well he hides and sells his route) now does three things:
//   ROUTE_CUT   he carries more of his speed through a cut (elite: about a fifth more on a square break)
//   ROUTE_SINK  he gears down later and harder, so the slow-down that tells the defender is shorter
//   ROUTE_K     how late the man on him is to the break: his craft against the defender's coverage counts this many
//               times what it did (at even the same beat late as before)
const ROUTE_CUT = MG0('ROUTE_CUT', 0), ROUTE_SINK = MG0('ROUTE_SINK', 0), ROUTE_K = MG0('ROUTE_K', 1);
// (and he ran his route at 93% of his speed while the man on him sprinted: ROUTE_PACE)
const ROUTE_PACE = MG0('ROUTE_PACE', 0.97);
// ---- 1. READING THE MAN ON HIM. The routes were fixed lines, and nearly every cut went back toward the QB, into
// the leverage of a defender playing over the top: at every rating the man covering him was CLOSER 0.4 s after the
// cut than at it (brkcheck.js). A receiver reads the man on him as he comes to his break:
//   MAN    a cut to the side the man is already on is a cut into him: he breaks the other way (the rest of the
//          route mirrored about the break: a dig becomes an out, an out a dig, a corner a post)
//   ZONE   a route that ends sitting down settles in the biggest hole he can reach (ROUTE_SIT yd either way, a yard
//          shallower), not on the drawn spot
// How often he gets it right is his craft (ROUTE_READ0 + ROUTE_READ1 x craft); the QB sees the route he runs, as the
// two of them would on the same page. ROUTE_READ=0 is the drawn routes.
const ROUTE_READ = MG0('ROUTE_READ', 1), ROUTE_READ0 = MG0('ROUTE_READ0', 0.25), ROUTE_READ1 = MG0('ROUTE_READ1', 0.95), ROUTE_READ_R = MG0('ROUTE_READ_R', 2.2), ROUTE_SIT = MG0('ROUTE_SIT', 2.5), ROUTE_LEV = MG0('ROUTE_LEV', 0.4);
function routeRead(W, m) {
  const R = m.route;
  if (!ROUTE_READ || !R || R.name === 'scramble' || W.pass.scramble || !R.pts || R.i < 1 || R.i >= R.pts.length) return;
  const pts = R.pts, i = R.i, wp = pts[i];
  if (hyp(wp[0] - m.x, wp[1] - m.y) > ROUTE_READ_R) return;
  R.read = R.read || {};
  if (R.read[i]) return;
  R.read[i] = 1;
  // (how often he reads it right: a hash of the play, the man and the cut, so a play replays the same)
  let h = ((W.seed * 2654435761) ^ Math.imul(m.id + 11, 40503) ^ Math.imul(i + 3, 2246822519)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  if ((h & 0xffff) / 65535 > clamp(ROUTE_READ0 + ROUTE_READ1 * craftOf(m), 0, 0.97)) return;
  const d = W.defs.find((q) => q.job === 'man' && q.manP === m && !q.down);
  const last = i === pts.length - 1;
  if (d && !last) {
    // the cut: in from the stem to here, out from here to the next point
    const a = pts[i - 1], b = pts[i + 1], ux = wp[0] - a[0], uy = wp[1] - a[1], vx = b[0] - wp[0], vy = b[1] - wp[1];
    const ul = Math.max(hyp(ux, uy), 0.1), vl = Math.max(hyp(vx, vy), 0.1);
    if ((ux * vx + uy * vy) / (ul * vl) >= BRK_COS || Math.abs(vx / vl) < 0.35) return;      // (not a cut; or one straight up or back down the field)
    const side = Math.sign(vx), lev = (d.x - m.x) * side;
    if (lev < ROUTE_LEV) return;                                                          // (he is not on that side: run it as drawn)
    // mirror the rest of the route about the break, inside the field
    for (let k = i + 1; k < pts.length; k++) pts[k] = [clamp(2 * wp[0] - pts[k][0], -SIDE + 1, SIDE - 1), pts[k][1]];
    m.optBreak = (m.optBreak || 0) + 1; W.events.push({ t: W.t, kind: 'route-read', who: m.label, how: 'away from ' + d.label });
    return;
  }
  if (!d && last && R.finish === 'terminal') {
    // sit down in the hole: the spot within reach with the most room from every defender, where they will be
    let best = null, bs = -1;
    for (let dx = -ROUTE_SIT; dx <= ROUTE_SIT + 1e-6; dx += ROUTE_SIT / 2) for (const dy of [0, -1]) {
      const x = clamp(wp[0] + dx, -SIDE + 1, SIDE - 1), y = wp[1] + dy;
      let room = 99; for (const q of W.defs) if (!q.down && !isRusher(q)) room = Math.min(room, hyp(q.x + q.vx * 0.5 - x, q.y + q.vy * 0.5 - y));
      const sc = room - 0.15 * Math.abs(dx);
      if (sc > bs) { bs = sc; best = [x, y]; }
    }
    if (best && (best[0] !== wp[0] || best[1] !== wp[1])) { pts[i] = best; m.optBreak = (m.optBreak || 0) + 1; W.events.push({ t: W.t, kind: 'route-read', who: m.label, how: 'sat down in the hole' }); }
  }
}
const craftOf = (p) => (p.craft === undefined ? 0.5 : p.craft);
const routeKeep = (p) => 1 + ROUTE_CUT * (craftOf(p) - 0.5);
const routeBrake = (p) => (ROUTE_BRAKE ? p.amax * ROUTE_BRAKE * Math.max(0.5, 1 + ROUTE_SINK * (craftOf(p) - 0.5)) : 0);
function pathWant(x, y, pts, i, speed, finishStop, brake, keep) {
  let [wx, wy] = pts[Math.min(i, pts.length - 1)];
  let dx = wx - x, dy = wy - y, dd = hyp(dx, dy);
  while (dd < 0.6 && i < pts.length - 1) { i++; [wx, wy] = pts[i]; dx = wx - x; dy = wy - y; dd = hyp(dx, dy); }
  if (i >= pts.length - 1 && dd < 0.6) {
    if (finishStop) return { v: [0, 0], i };
    const a = pts[pts.length - 2], b = pts[pts.length - 1], l = Math.max(hyp(b[0] - a[0], b[1] - a[1]), 0.1);
    return { v: [(b[0] - a[0]) / l * speed, (b[1] - a[1]) / l * speed], i };
  }
  let sp = speed;
  if (brake) {
    let vc = null;                                         // what he can carry through the corner ahead
    if (i < pts.length - 1) {
      const [nx, ny] = pts[i + 1], ax = nx - wx, ay = ny - wy, al = Math.max(hyp(ax, ay), 0.1);
      const cos = (dx * ax + dy * ay) / (Math.max(dd, 0.1) * al);
      if (cos < 0.85) vc = Math.min(speed, speed * clamp(0.18 + 0.82 * (cos + 1) / 2, 0.18, 1) * (keep || 1));
    } else if (finishStop) vc = 0.6;
    if (vc !== null) sp = Math.min(sp, Math.sqrt(vc * vc + 2 * brake * Math.max(dd - 0.5, 0)));
  } else {
    // plant before a sharp break
    if (i < pts.length - 1 && dd < 1.4) {
      const [nx, ny] = pts[i + 1], ax = nx - wx, ay = ny - wy, al = Math.max(hyp(ax, ay), 0.1);
      const cos = (dx * ax + dy * ay) / (Math.max(dd, 0.1) * al);
      if (cos < 0.3) sp = speed * (0.55 + 0.45 * clamp(dd / 1.4, 0, 1));
    }
    if (finishStop && i >= pts.length - 1) sp = Math.min(sp, 1.5 + dd * 3);
  }
  return { v: [dx / Math.max(dd, 1e-6) * sp, dy / Math.max(dd, 1e-6) * sp], i };
}
function followPath(p, path, speed, finishStop, brake, keep) {
  const r = pathWant(p.x, p.y, path.pts, path.i, speed, finishStop, brake, keep);
  path.i = r.i;
  return boundWant(p.x, p.y, r.v, speed, p.vx, p.vy, p.amax);
}
// where his route puts him tau seconds from now: the same running, stepped forward (so the QB and the coverage see the
// slow-down into a break and the burst out of it, not a man who turns on a dime)
function routeAhead(p, tau) {
  if (!p.route) return { x: p.x + p.vx * tau, y: p.y + p.vy * tau };
  const pts = p.route.pts, term = p.route.finish === 'terminal', sp = p.vmax * ROUTE_PACE, brake = routeBrake(p), keep = routeKeep(p);
  let x = p.x, y = p.y, vx = p.vx, vy = p.vy, i = p.route.i;
  for (let t = 0; t < tau - 1e-6; t += 0.1) {
    const h = Math.min(0.1, tau - t), r = pathWant(x, y, pts, i, sp, term, brake, keep), bv = boundWant(x, y, r.v, sp, vx, vy, p.amax);
    i = r.i;
    let dvx = bv[0] - vx, dvy = bv[1] - vy;
    const dl = hyp(dvx, dvy), lim = p.amax * (dvx * vx + dvy * vy < 0 ? 1.25 : 1) * h;
    if (dl > lim) { dvx *= lim / dl; dvy *= lim / dl; }
    vx += dvx; vy += dvy; x += vx * h; y += vy * h;
  }
  return { x, y };
}
function isRusher(d) { return d.job === 'pen' || d.job === 'blitz'; }
const released = (W, p) => p.route && (p.pjob === 'ROUTE' || (p.pjob === 'CHECK_RELEASE' && !p.stayIn && W.t >= (p.releaseAt || 0.6)));

// ================================================================ THE POCKET
// On a dropback the line does not fire out and hold the rush at the line of scrimmage, as it does for a run. A man who
// pushes a pass rusher gives him an edge to get round. So the line GIVES GROUND on purpose, in a cup round the spot the
// QB is dropping to: the tackles kick back deepest and widest, the guards and the centre set shallower, and each lets
// his man come to him there. Then he sinks, slowly: the rusher is being walked toward the QB the whole time, the ends
// round the outside of the cup (ridden past the QB's depth), the tackles straight up the middle into his lap. It is
// very hard to get round a man who is doing that, and the price is that the rusher is never far from the QB:
//   - a rusher who beats his man (rushClock) is two or three yards from the QB when he does it, not six. The sack is
//     a third of a second away, and the QB needs a moment to feel a man who has only just come free (`P.feel`);
//   - how fast the pocket sinks is the strength of the rusher against his blocker (SINK): a mediocre line against an
//     elite front has the pocket in the QB's lap inside two seconds, an elite line holds it for four.
// WHEN THERE IS NO POCKET: a called rollout or bootleg (the line blocks the run fake and the QB leaves), and the first
// beat of a play-action dropback (run blocks until the fake is over, then they set). There the older rule stays: the
// blocker meets his man at the line and is driven back (POCKET_PUSH). POCKET=0 gives that rule back everywhere.
const POCKET = globalThis.POCKET === undefined ? 1 : +globalThis.POCKET, QB_FEEL = globalThis.QB_FEEL === undefined ? 0.7 : +globalThis.QB_FEEL;
const SINK_I = RG('SINK_I', 1.6), SINK_E = RG('SINK_E', 2.4), SINK_POW = RG('SINK_POW', 1.2), POCKET_MIN = RG('POCKET_MIN', 1.7), POCKET_EDGE_W = RG('POCKET_EDGE_W', 2.4);
const SET_T = RG('SET_T', 0.7), SET_I = RG('SET_I', 0.36), SET_E = RG('SET_E', 0.5), RUSH_GETOFF = RG('RUSH_GETOFF', 1.0);
function pocketSetup(W) {
  const P = W.pass, qb = W.qb;
  W.pocket = null;
  // (the get-off: a down lineman is coming off the ball at the snap, not starting from rest a yard away)
  if (RUSH_GETOFF) for (const d of W.players) if (d.side === 'D' && (d.role === 'DE' || d.role === 'DT') && d.job === 'pen') { d.vx = 0; d.vy = -RUSH_GETOFF; }
  if (!POCKET || !P || P.boot || !qb.drop) return;
  const last = qb.drop.pts[qb.drop.pts.length - 1], depth = Math.abs(last[1]);
  const ol = W.off.filter((b) => b.role === 'OL').sort((a, z) => a.x0 - z.x0);
  if (ol.length < 3) return;
  for (const b of ol) b.pocketEdge = b === ol[0] || b === ol[ol.length - 1];
  W.pocket = { q: { x: last[0], y: last[1] }, t0: W.playAction ? 0.75 : 0, depI: clamp(SET_I * depth, 1.2, 2.8), depE: clamp(SET_E * depth, 1.6, 3.9) };
}
// where the QB will be throwing from: where he is, or the bottom of his drop while he is still getting there
function pocketSpot(W) { const qb = W.qb, K = W.pocket; return { x: qb.x, y: Math.min(qb.y, K.q.y) }; }
// an engaged rusher in the pocket: walked toward the QB (an end round the outside), never round his man
function pocketSink(W, d) {
  const K = W.pocket, T = pocketSpot(W);
  const edge = d.role === 'DE' || Math.abs(d.x0) > 3.4, side = Math.sign(d.x - T.x) || Math.sign(d.x0) || 1;
  const tx = edge ? T.x + side * POCKET_EDGE_W : T.x, ty = edge ? T.y - 0.3 : T.y, dx = tx - d.x, dy = ty - d.y, L = Math.max(hyp(dx, dy), 0.05);
  let bm = 0; for (const e of d.engs) bm += e.b.mass * (e.b.grade || 1) * (e.b.role === 'OL' ? 1 : 0.8) * (e.b.stun > 0 ? 0.5 : 1);
  const ratio = clamp(d.mass * (d.grade || 1) / Math.max(bm, 0.3) * (d.engs.length > 1 ? 1.25 : 1), 0.35, 2.4);
  const v = (edge ? SINK_E : SINK_I) * Math.pow(ratio, SINK_POW) * ramp(W.t - K.t0, 0.1, 0.5) * (L <= (edge ? 0.8 : POCKET_MIN) ? 0 : 1);
  d.pocketEdge = edge;
  return [dx / L * v, dy / L * v];
}
// THE BACK FINDS THE MAN (BACK_PICK, 4 Oct). A back in protection blocked somebody on 22% of pass plays, and on 56% of
// sacks he was free within 3 yd of the man who made it: a rusher who beat his block was nobody's for 1.5 s (so that
// pressure could happen at all), and the back stood on his spot while he ran past. Now a back (or tight end) still in
// protection and not blocking takes the most dangerous free man coming at the QB - a blitzer, or a lineman who has
// just beaten his block - if he can get between him and the QB in time; he meets him a step in front of the QB.
const BACK_PICK = RG('BACK_PICK', 1), BACK_SET = RG('BACK_SET', 1), BACK_SIDE = RG('BACK_SIDE', 1.6), BACK_HOLD = RG('BACK_HOLD', 0.6);
function backPickup(W) {
  const qb = W.qb;
  const backs = W.off.filter((p) => p !== qb && p.role !== 'OL' && !p.engs.length && !released(W, p) && (p.pjob === 'PROTECT' || p.pjob === 'CHECK_RELEASE' || (p.pjob === 'FAKE_THEN_PROTECT' && W.t > 0.9)));
  if (!backs.length) return;
  if (W.t < 0.3) return;
  // free = a man who has beaten his block (the line's protection drops him for 1.5 s), or a rusher nobody else has; a
  // rusher a lineman is still sliding to is not free
  const free = W.defs.filter((d) => !d.down && !d.engs.length && d.y < 3.5 && ((d.wonAt !== undefined && W.t - d.wonAt < 1.5) || (isRusher(d) && !W.off.some((b) => b.assign === d.id && !backs.includes(b)))));
  if (!free.length) return;
  // most dangerous first: soonest to the QB
  const eta = (d) => Math.max(0, hyp(d.x - qb.x, d.y - qb.y) - 1.0) / Math.max(4, d.vmax * 0.9);
  free.sort((a, z) => eta(a) - eta(z));
  const taken = new Set(backs.filter((b) => b.assign >= 0 && W.players[b.assign] && !W.players[b.assign].engs.length).map((b) => b.assign));
  for (const d of free) {
    if (taken.has(d.id)) continue;
    // where he meets him: on the rusher's line to the QB, a step and a half in front of the QB
    const dx = qb.x - d.x, dy = qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1), mx = qb.x - dx / dl * 1.5, my = qb.y - dy / dl * 1.5;
    let best = null, bt = 99;
    for (const b of backs) {
      if (b.assign >= 0 && taken.has(b.assign) && b.assign !== d.id) continue;
      const tb = hyp(mx - b.x, my - b.y) / Math.max(4, b.vmax * 0.85), td = Math.max(0, hyp(mx - d.x, my - d.y)) / Math.max(4, d.vmax * 0.9);
      // a back on a check-release is only pulled back in for a man who is about to get there
      // (keeping him in for any loose rusher took the QB's outlet away: sacks 6.5 -> 10%), so only for a man who has
      // just beaten his block and is about to get there
      if (b.pjob === 'CHECK_RELEASE' && !b.stayIn && (BACK_PICK === 2 || d.wonAt === undefined || eta(d) > 1.1)) continue;
      if (tb < td + 0.25 && tb < bt) { bt = tb; best = b; }
    }
    if (!best) continue;
    best.assign = d.id; best.stayIn = true; best.pickT = W.t; taken.add(d.id);
    backs.splice(backs.indexOf(best), 1);
    if (!backs.length) break;
  }
}
function passProtect(W) {
  const qb = W.qb;
  const rushers = W.defs.filter((d) => isRusher(d) && !d.down && !(d.wonAt !== undefined && W.t - d.wonAt < 1.5));
  const pro = W.off.filter((p) => p !== qb && !released(W, p) && (p.pjob === 'PROTECT' || p.pjob === 'CHECK_RELEASE' || p.pjob === 'FAKE_THEN_PROTECT' || p.role === 'OL'));
  for (const b of pro) if (!b.engs.length) b.assign = -1;
  const used = new Set(), load = new Map();
  for (const b of pro) if (b.engs.length) { used.add(b.id); load.set(b.engs[0].d.id, (load.get(b.engs[0].d.id) || 0) + 1); }
  // the line blocks the rushers in order, left to right (no crossing): the window of linemen that fits them best
  const ol = pro.filter((b) => b.role === 'OL').sort((a, z) => a.x - z.x), rs = rushers.slice().sort((a, z) => a.x - z.x);
  // the tackles take the edge rushers, the inside rushers go to the nearest inside men in order; the spare (usually the
  // centre) helps where he is needed. Nobody crosses another blocker's face.
  const pairs = [];
  if (ol.length >= 2 && rs.length >= 2) {
    pairs.push({ b: ol[0], d: rs[0], c: -10 }, { b: ol[ol.length - 1], d: rs[rs.length - 1], c: -10 });
    const inO = ol.slice(1, -1), inR = rs.slice(1, -1);
    let off = 0, bestC = 1e9;
    for (let o = 0; o + inR.length <= inO.length; o++) { let c = 0; for (let i = 0; i < inR.length; i++) c += Math.abs(inO[o + i].x - inR[i].x); if (c < bestC) { bestC = c; off = o; } }
    if (inR.length <= inO.length) inR.forEach((d, i) => pairs.push({ b: inO[off + i], d, c: -10 }));
  }
  for (const b of pro) for (const d of rushers) pairs.push({ b, d, c: Math.abs(d.x - b.x) + 0.4 * Math.abs(d.y - b.y) + (b.role === 'OL' ? 0 : 0.8) });
  pairs.sort((a, z) => a.c - z.c);
  for (const pr of pairs) {
    if (used.has(pr.b.id) || (load.get(pr.d.id) || 0) >= 1) continue;
    pr.b.assign = pr.d.id; pr.b.passMan = pr.d.id; used.add(pr.b.id); load.set(pr.d.id, 1);
  }
  // a free rusher is picked up first: the second man of a double team peels off to him, or the back stays in
  for (const d of rushers) {
    if (d.engs.length || pro.some((b) => b.assign === d.id)) continue;
    const helper = pro.filter((b) => b.engs.length && b.engs[0].d.engs.length > 1).sort((a, z) => hyp(a.x - d.x, a.y - d.y) - hyp(z.x - d.x, z.y - d.y))[0];
    if (helper) { releaseEng(W, helper.engs[0], false); helper.assign = d.id; helper.passMan = d.id; used.add(helper.id); load.set(d.id, 1); continue; }
    const back = pro.find((b) => b.pjob === 'CHECK_RELEASE' && !b.engs.length && (b.assign < 0 || W.players[b.assign].engs.length));
    if (back) { back.stayIn = true; back.assign = d.id; used.add(back.id); load.set(d.id, 1); }
  }
  // (THE BACK WHO HAS A MAN BLOCKS HIM. He used to stay in only when a rusher was left over after everyone was given
  // a man; when the man left over was given to HIM, nothing kept him in, and at his release time he ran his route and
  // the blitzer came in free: mesh against a six-man blitz was sacked a quarter of the time.)
  for (const b of pro) if (b.pjob === 'CHECK_RELEASE' && !b.stayIn && b.assign >= 0) { const d = W.players[b.assign]; if (d && isRusher(d) && !d.down && !(d.wonAt !== undefined && W.t - d.wonAt < 1.5)) b.stayIn = true; }
  // spare linemen help the nearest man, a double team
  for (const pr of pairs) { if (used.has(pr.b.id) || (load.get(pr.d.id) || 0) >= 2 || pr.b.role !== 'OL' || pr.c > 4) continue; pr.b.assign = pr.d.id; used.add(pr.b.id); load.set(pr.d.id, 2); }
}
function passBlockerMove(W, b) {
  if (b.engs.length) return;
  const qb = W.qb;
  if (b.fake && b.fake.i < b.fake.pts.length && W.t < 0.9) { b.wantV = followPath(b, b.fake, b.vmax * 0.8, true); return; }
  if (released(W, b)) { routeRead(W, b); b.wantV = followPath(b, b.route, b.vmax * ROUTE_PACE, b.route.finish === 'terminal', routeBrake(b), routeKeep(b)); if (b.jamUntil > W.t) { const k = b.vmax * PRESS_FIGHT_V, sd = b.pressSide || 1, w = Math.sin((W.t - (b.jamUntil - 1)) * 9); b.wantV = [sd * k * (0.7 + 0.5 * w), k * 0.55]; b.engA = 12; } else if (b.engA === 12 && !b.engs.length) b.engA = 0; return; }
  const d = b.assign >= 0 ? W.players[b.assign] : null;
  let tx, ty;
  const K = W.pocket;
  if (K && b.role === 'OL' && W.t >= K.t0) {
    // HIS SET: back to his spot in the cup (a tackle deepest and a little wider), square to his man, and let him come
    const k = ramp(W.t - K.t0, 0.05, SET_T), T = pocketSpot(W);
    let lx = b.x0 * (1 + (b.pocketEdge ? 0.14 : 0.02) * k), ly = Math.max(b.y0 - (b.pocketEdge ? K.depE : K.depI) * k, T.y + 2.0);
    if (d) {
      if (d.y <= ly + 0.9) { const dx = T.x - d.x, dy = T.y - d.y, dl = Math.max(hyp(dx, dy), 0.1); lx = d.x + dx / dl * 0.95; ly = d.y + dy / dl * 0.95; }      // he is here: get in front of him
      else { const u = clamp((d.y - ly) / Math.max(d.y - T.y, 0.5), 0, 1); lx += clamp(d.x + (T.x - d.x) * u - lx, -1.8, 1.8); }                            // on his line to the QB
    }
    tx = lx; ty = ly;
  }
  else if (d) { const dx = qb.x - d.x, dy = qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1); tx = d.x + dx / dl * 0.95; ty = d.y + dy / dl * 0.95; }
  else if (BACK_SET && b.role !== 'OL') {
    // (BACK_SET, 4 Oct: a back with nobody to block set up on his own spot a yard off the line - for a back behind the
    // QB, right where the QB was dropping to. He sets beside him, his eyes up, and gets there round the QB, not
    // through him.)
    const side = Math.sign(b.x0 - qb.x0) || (b.id % 2 ? 1 : -1), K = W.pocket, q = K ? { x: K.q.x, y: K.q.y } : { x: qb.x, y: qb.y };
    tx = q.x + side * BACK_SIDE; ty = q.y + 0.7;
    if (Math.abs(b.x - qb.x) < 1.2 && Math.abs(b.y - qb.y) < 2.5 && (tx - b.x) * (qb.x - b.x) >= 0 && Math.abs(tx - b.x) > 0.5) ty = b.y;      // (beside him first)
  }
  else { tx = b.x0 * 0.9; ty = Math.min(b.y0 - 1.2, qb.y + 2.5); }                // set and wait inside, a yard off the line
  const dx = tx - b.x, dy = ty - b.y, dd = hyp(dx, dy), sc = Math.min(b.vmax, 1.0 + dd * 5);
  b.wantV = dd > 0.05 ? [dx / dd * sc, dy / dd * sc] : [0, 0];
}

// how open a man would be for each throw, judged where the ball would come down
// WHERE HE PUTS IT. Every throw used to go to exactly where the route would have the receiver when it arrived: the
// four throws differed only in how fast the ball got there, and "ball placement" was a number added to the receiver's
// room at the catch. A QB beats tight coverage by putting the ball where only his man can get it: in front of him,
// behind him (the back shoulder), to the side away from the man on him. So for each throw he weighs spots around the
// receiver (PLACE_STEP apart), any the receiver can still get to while the ball is in the air (he has PLACE_REACT to
// see where it is going, then his quickness: half his acceleration times the time squared), and takes the one the
// defenders are worst placed for, less PLACE_PEN a yard for asking his man to come off his path. How many spots he
// sees is his rating (P.vision): a poor QB leads him or throws behind him; a standard one also inside or outside;
// a good one all round, two steps off; an elite one three.
const PLACE_PICK = RG('PLACE_PICK', 1), PLACE_STEP = RG('PLACE_STEP', 0.8), PLACE_REACT = RG('PLACE_REACT', 0.15), PLACE_PEN = RG('PLACE_PEN', 0.25), PLACE_MAX = RG('PLACE_MAX', 3.0), PLACE_AHEAD = RG('PLACE_AHEAD', 1);
function placeSpots(W, p, aim, t) {
  const P = W.pass, qb = W.qb, out = [{ x: aim.x, y: aim.y, d: 0, n: 'on him' }];
  const v = P.vision === undefined ? 0.5 : P.vision;
  if (!PLACE_PICK || v < 0.2) return out;
  // HIS WAY when the ball gets there, not now: a slant thrown off the stem is led along the slant, not up the field
  // (a man standing still: toward the QB is "in front of him")
  const a2 = routeAhead(p, t + 0.15), sp = hyp(a2.x - aim.x, a2.y - aim.y) / 0.15;
  let ux, uy; if (sp > 0.8) { ux = (a2.x - aim.x) / (sp * 0.15); uy = (a2.y - aim.y) / (sp * 0.15); } else { const dx = qb.x - aim.x, dy = qb.y - aim.y, dl = Math.max(hyp(dx, dy), 0.1); ux = dx / dl; uy = dy / dl; }
  // (how far he can get from where his route has him: sideways, his quickness; stopping short, his braking, which is
  // quicker; and AHEAD only by the speed he has left, gained at his acceleration: a man flat out cannot be led further)
  const tau = Math.max(0, t - PLACE_REACT), acc = Math.min(PLACE_MAX, 0.5 * p.amax * tau * tau), dv = Math.max(0, p.vmax * 0.97 - sp);
  const ahead = PLACE_AHEAD * Math.min(acc, dv * tau - (dv < p.amax * tau ? dv * dv / (2 * p.amax) : 0.5 * p.amax * tau * tau)), back = Math.min(PLACE_MAX, acc * 1.25);
  if (acc < PLACE_STEP * 0.9) return out;
  const out_ = Math.sign(aim.x || 1), side = (-uy * out_ >= 0 ? 1 : -1);      // (which perpendicular points to the sideline)
  const dirs = [[ux, uy, 'lead'], [-ux, -uy, 'back shoulder']];
  if (v >= 0.4) dirs.push([-uy * side, ux * side, 'outside'], [uy * side, -ux * side, 'inside']);
  if (v >= 0.75) { const r = Math.SQRT1_2; dirs.push([(ux - uy * side) * r, (uy + ux * side) * r, 'lead outside'], [(ux + uy * side) * r, (uy - ux * side) * r, 'lead inside'], [(-ux - uy * side) * r, (-uy + ux * side) * r, 'back outside'], [(-ux + uy * side) * r, (-uy - ux * side) * r, 'back inside']); }
  const steps = v >= 0.95 ? [1, 2, 3] : v >= 0.75 ? [1, 2] : [1];
  for (const [dx, dy, n] of dirs) for (const k of steps) {
    const d = PLACE_STEP * k, f = d * (dx * ux + dy * uy), l = Math.sqrt(Math.max(0, d * d - f * f));
    if (f > ahead + 1e-6 || -f > back + 1e-6 || l > acc + 1e-6) break;
    const x = clamp(aim.x + dx * d, -SIDE + 0.5, SIDE - 0.5), y = aim.y + dy * d;
    out.push({ x, y, d, n });
  }
  return out;
}
// WHERE THE MEN WILL BE WHEN IT GETS THERE (QB_ARRIVE, 3 Oct). His room used to be a worst case: every defender
// sprinting straight at where the ball comes down, at top speed, from 0.4 s after it leaves. That case grows with the
// time the ball is in the air, so every ball down the field looked 4-6 yd covered and what he thought of it had
// nothing to do with what happened: thrown for real from every moment of every pass play (6,054 throws), deep balls he
// rated 3% were caught 41% and ones he rated 83% were caught 29%; his room and the real gap at the catch correlated
// 0.15. Now each man moves the way the air phase moves him (airThink): he keeps doing what he was doing until he sees
// the ball (watching the QB 0.25 s, a set safety half that, a man with his back turned 0.6, all by his coverage
// rating), then turns, stops if he was going the other way, and accelerates (BREAK_A for a man who was watching) up
// to his speed. The room is how many yards short of the spot he still is when the ball comes down (negative: he is
// there first), as before.
const QB_ARRIVE = RG('QB_ARRIVE', 1), QB_ARRIVE_Y = RG('QB_ARRIVE_Y', 10), QB_ARR_W0 = RG('QB_ARR_W0', 0.4), QB_ARR_WK = RG('QB_ARR_WK', 0.5), QB_ARR_MIN = RG('QB_ARR_MIN', 0.1), QB_PLACE_ARR = RG('QB_PLACE_ARR', 1);      // (off: see the README, 3 Oct - on, he throws deep twice as often and the deep ball is still a coin flip)
function arriveSep(d, c, t) {
  if (d.engs.length) return hyp(c.x - d.x, c.y - d.y) - d.vmax * Math.max(0, t - 0.8) + 1.0;      // (off his block first)
  const watching = d.eyes === 'qb' && !isRusher(d);
  const react = Math.min(t, (watching ? AIR_SEE * (d.cov || 1) * (d.sitting ? SIT_BREAK : 1) : (d.eyes === 'man' ? (d.topSees ? MAN_TOP_REACT : 0.6) : isRusher(d) ? 0.3 : 0.2) * (d.cov || 1) * (d.sitting ? SIT_BREAK : 1)) + (d.lapse ? d.lapse.by * 0.5 : 0));
  // (until then he carries on)
  const px = d.x + d.vx * react, py = d.y + d.vy * react;
  let D = hyp(c.x - px, c.y - py);
  const ux = D > 0.05 ? (c.x - px) / D : 0, uy = D > 0.05 ? (c.y - py) / D : 0;
  let v0 = d.vx * ux + d.vy * uy, T = 0;
  const a = watching ? Math.max(d.amax, BREAK_A) : d.amax;
  if (v0 < 0) { const st = -v0 / (d.amax * 1.25); T += st; D += v0 * v0 / (2 * d.amax * 1.25); v0 = 0; }      // (he has to stop first)
  v0 = Math.min(v0, d.vmax);
  const tA = (d.vmax - v0) / a, dA = v0 * tA + 0.5 * a * tA * tA;
  T += D <= dA ? (-v0 + Math.sqrt(v0 * v0 + 2 * a * D)) / a : tA + (D - dA) / d.vmax;
  return (react + T - t) * d.vmax;
}
function throwMenu(W, p) {
  const qb = W.qb, P = W.pass, arrW = QB_ARRIVE * clamp(QB_ARR_W0 + QB_ARR_WK * ((P.read === undefined ? 0.6 : P.read) - 0.6), QB_ARR_MIN, 1);
  if (p.jamUntil > W.t) return null;                        // a man still tied up at the line is no throw
  let best = null;
  for (let k = 0; k < 4; k++) {
    let t = 0.8, aim = routeAhead(p, t);
    for (let it = 0; it < 3; it++) { t = throwTime(k, hyp(aim.x - qb.x, aim.y - qb.y), P.arm); aim = routeAhead(p, t); }
    if (k === 3) {                                         // back shoulder: short of him, toward his sideline, deep routes only
      if (aim.y < 15) continue;
      const ux = aim.x - p.x, uy = aim.y - p.y, ul = Math.max(hyp(ux, uy), 0.1);
      aim = { x: aim.x - ux / ul * 2.5 + Math.sign(p.x || 1) * 1.0, y: aim.y - uy / ul * 2.5 };
      t = throwTime(k, hyp(aim.x - qb.x, aim.y - qb.y), P.arm);
    }
    const run = Math.max(0, t - QB_REACT);
    // (the back shoulder is already a spot of its own; every other throw can go to any spot he sees)
    for (const c of k === 3 ? [{ x: aim.x, y: aim.y, d: 0, n: 'back shoulder' }] : placeSpots(W, p, aim, t)) {
      const dist = hyp(c.x - qb.x, c.y - qb.y);
      if (dist > throwMax(k, P.arm) || dist > QB_RANGE) continue;
      if (CATCH_OOB && c.y > (W.opts.goal || 59) + 10 - END_IN) continue;      // (past the end line is out of bounds too)
      let sep = 1e6, sep2 = 1e6, nearD = null, arr = 1e6;
      for (const d of W.defs) {
        if (d.down) continue;
        const mx = d.x + d.vx * 0.3, my = d.y + d.vy * 0.3;              // where his momentum commits him (MOMENTUM)
        // (a deep safety who is set and watching him breaks on the ball as it leaves his hand: the QB who can read
        // knows that man gets there sooner than one who has to find the ball)
        // (and so does any man in coverage who is square to him, watching: he will be moving as the ball leaves)
        const rd = QB_KNOWS && ((d.role === 'S' && (d.sitting || d.deep || d.free)) || (QB_SEES_EYES && d.eyes === 'qb' && !isRusher(d) && !d.engs.length)) ? Math.max(0, t - (QB_REACT + (0.15 - QB_REACT) * (READ_FAIR ? 0.6 : P.read))) : run;
        // (SEEING THE WINDOW, 3 Oct night: how much of where the men will really be when it gets there he sees, rather
        // than the worst case, is his read - a standard passer a third of it, an elite one nearly all)
        let s = hyp(c.x - mx, c.y - my) - d.vmax * rd - (d.engs.length ? -3 : 0);
        if (QB_ARRIVE && c.y >= QB_ARRIVE_Y) s += arrW * (arriveSep(d, c, t) - s);      // (the worst case is only far wrong down the field: it grows with the time in the air)
        if (s < sep) { sep2 = sep; sep = s; nearD = d; } else if (s < sep2) sep2 = s;
        if (QB_PLACE_ARR && !d.down && !isRusher(d)) arr = Math.min(arr, arriveSep(d, c, t));
      }
      // (THROWING HIM OPEN, 3 Oct: WHERE he puts it, among the spots he sees, is chosen by who will really get there first
      // - his man or theirs - as much as his vision lets him see it (an elite passer all of it); whether to throw at all
      // is still judged on the cautious room. Choosing the spot on the worst case put the ball where everyone was.)
      const wv = QB_PLACE_ARR * clamp(((P.vision === undefined ? 0.5 : P.vision) - 0.3) / 0.7, 0, 1), pick = arr < 1e5 ? sep + wv * (Math.min(arr, sep + 6) - sep) : sep;
      let score = pick - THROW_PEN[k] - (k === 2 ? 1.5 * (1 - p.hands) : 0) + (k === 1 && sep < 1 ? MOSS_SCORE * mossK(p.hands) : 0) - PLACE_PEN * c.d;
      if (k !== 1 && laneBlocked(W, qb, c, t)) score -= 4;                 // a man in the lane would get a hand on it: loft it
      // (the spot is chosen on `pick`; the throw is then judged, everywhere else, on the cautious room: score)
      if (!best || score > best.cmp) best = { k, aim: { x: c.x, y: c.y }, t, sep, score: score - pick + sep, cmp: score, dist, near: nearD, help: sep2 < 1.5, spot: c.n };      // (who will be there, and whether a second man will)
    }
  }
  return best;
}
// LET HIM MAKE A PLAY. A lofted ball for a man running deep with one defender on him and nobody over the top: he is
// not open, but it is his ball or nobody's. Returns the throw, or null if there is a second man there or he is blanketed.
const LETFLY = globalThis.LETFLY === undefined ? 1 : globalThis.LETFLY;
const LETFLY_T = globalThis.LETFLY_T || 1.65;       // not before this: he looks for an open man first
const LETFLY_SEP = globalThis.LETFLY_SEP || -6;     // the one defender may be this much better placed than the receiver (over the top of him)
const LETFLY_MIN = 1.3, LETFLY_RUSH = 3.4, LETFLY_MOOD = globalThis.LETFLY_MOOD === undefined ? 0.25 : globalThis.LETFLY_MOOD, LETFLY_EVEN = -3.0;
const LETFLY_LATE = globalThis.LETFLY_LATE || -7.5, LETFLY_LATE_ALL = -10;     // (with every man deep and no outlet he has to be bolder)
const LETFLY_DEPTH = 13;                           // the ball comes down at least this far downfield
const LETFLY_HELP = globalThis.LETFLY_HELP === undefined ? 0 : globalThis.LETFLY_HELP;                             // a second defender within this of the ball's landing: no
// THE DEEP BALL TO A COVERED MAN IS A DECISION, NOT A TIMER. (2 Oct) It used to go up whenever a verticals call had
// nobody open and he was through his reads (1.65 s), or simply "in the mood" on a quarter of dropbacks: a patch from
// the days when a QB with nothing open could only stand there and be sacked. A better QB got through his reads sooner
// and was sacked less, so he reached that rule most: an elite QB threw two and a half times the jump balls a standard
// one did, one in eight was picked, and they were two thirds of his interceptions. Now:
//   THE SHOT         in a clean pocket it is a throw like any other: what he thinks the chance of a catch is, times
//                    the yards, less what he thinks the chance of a pick is, times what a pick costs (SHOT_INT_COST).
//                    It goes when that is worth a throw (QB_OKV) and the catch is likely enough (SHOT_PC). A step on
//                    the corner, great hands, a poor cover man and no safety make it worth it; even with a man on
//                    him and a standard receiver it is not.
//   DESPERATION      a free rusher about to have him: the same sum against the sack he is about to take (SHOT_SACK)
//                    instead of against a good throw. That is the only time a smart QB heaves it.
//   THE MISTAKE      how well he sees the help is his read. A poor reader sometimes does not see the safety over
//                    the top or the second man coming (SHOT_BLIND), and misjudges the chance. Those are the dumb
//                    throws, and the better the QB the fewer he makes.
const SHOT_INT_COST = RG('SHOT_INT_COST', 45), SHOT_PC = RG('SHOT_PC', 0.25), SHOT_SACK = RG('SHOT_SACK', -7), SHOT_BLIND = RG('SHOT_BLIND', 0.6), SHOT_NOISE = RG('SHOT_NOISE', 0.25), SHOT_DESP_PC = RG('SHOT_DESP_PC', 0.12);
function shotBlind(W, p) {
  const P = W.pass; let h = ((P.eyeSeed || 1) ^ Math.imul(p.id + 7, 40503)) >>> 0; h = Math.imul(h ^ (h >>> 13), 2246822519) >>> 0;
  const u = (h & 0xffff) / 65535, u2 = ((h >>> 16) & 0xffff) / 65535;
  return { blind: u < SHOT_BLIND * clamp(0.95 - P.read, 0, 1), noise: (u2 - 0.5) * SHOT_NOISE * clamp(1 - P.read, 0, 1) };
}
function jumpBall(W, p, floor, rushed) {
  const qb = W.qb, P = W.pass;
  const why = (r) => { if (W.jdbg) W.jdbg[r] = (W.jdbg[r] || 0) + 1; return null; };
  const eye = QB_KNOWS && P.read !== undefined ? shotBlind(W, p) : { blind: false, noise: 0 };
  if (!p.route || p.vy < 3.5) return why('not running deep');
  let best = null, miss = 'out of range';
  // on a line into the window in front of the deep man, or lofted over the top: whichever leaves his one defender worst placed
  for (const k of [0, 1]) {
    let t = 1.2, aim = routeAhead(p, t);
    for (let it = 0; it < 3; it++) { t = throwTime(k, hyp(aim.x - qb.x, aim.y - qb.y), P.arm); aim = routeAhead(p, t); }
    // (put it to his outside, away from the middle of the field where the help is)
    // (and never past the end line: in the red zone it is a fade to the back of the end zone)
    aim = { x: clamp(aim.x + Math.sign(aim.x || 1) * 1.0, -24.5, 24.5), y: CATCH_OOB ? Math.min(aim.y, (W.opts.goal || 59) + 10 - END_IN) : aim.y };
    const dist = hyp(aim.x - qb.x, aim.y - qb.y);
    if (aim.y < LETFLY_DEPTH) { miss = 'too short'; continue; }
    if (dist > throwMax(k, P.arm) || dist > QB_RANGE) continue;
    const run = Math.max(0, t - QB_REACT);
    let s1 = 1e6, s2 = 1e6, d1 = null;
    for (const d of W.defs) {
      if (d.down) continue;
      const s = hyp(aim.x - (d.x + d.vx * 0.3), aim.y - (d.y + d.vy * 0.3)) - d.vmax * run - (d.engs.length ? -3 : 0);
      if (s < s1) { s2 = s1; s1 = s; d1 = d; } else if (s < s2) s2 = s;
    }
    // ("his ball or nobody's" means the one defender is the man running with him. A safety sitting over the top with
    // his eyes on the QB gets there first and facing the ball: that is a pick, not a jump ball.)
    if (QB_KNOWS && !eye.blind && d1 && (d1.free || d1.deep) && d1.y > p.y + 1.5 && s1 < 0.5) { miss = 'a safety is sitting on it'; continue; }
    // (with the rush on him he will give a covered man the chance; into two defenders, never)
    if (s1 < floor) { miss = 'blanketed'; continue; }
    if (!eye.blind && s2 < (rushed ? LETFLY_HELP - 1.5 : LETFLY_HELP + 1.0)) { miss = 'second man there'; continue; }      // (a second man who gets there within a yard of the ball is double coverage)
    if (k === 0 && laneBlocked(W, qb, aim, t)) { miss = 'lane blocked'; continue; }
    // (and it has to be worth putting up: his own chance of coming down with it, against the man who is on him.
    // A rusher in his face used to be reason enough to heave it at a blanketed receiver: a quarter of them were picked.)
    const est = clamp(0.19 + 0.25 * (p.hands - 0.5) + 0.07 * clamp(s1, -2, 2), 0.07, 0.42) * (d1 && d1.cov ? clamp(1 - CONTEST * (1 - d1.cov), 0.5, 1.1) : 1);
    if (QB_KNOWS && est < JUMP_MIN) { miss = 'not worth it'; continue; }
    // WHAT IT IS WORTH TO HIM: the catch he thinks is there, for the yards, against the pick he thinks is there
    // (the man on the receiver is the one who picks it: more often the closer he will be and the better his hands)
    const pc = clamp(est + eye.noise, 0.03, 0.6), read = P.read === undefined ? 0.6 : P.read;
    const there = clamp(1 - (s1 - 1) / 1.5, 0, 1), ballSk = 1 + read * ((d1 && d1.ball ? d1.ball : 1) - 1);
    const pint = (1 - pc) * PICK_ROLL * PICK[k] * 1.4 * ballSk * there;
    const gain = aim.y + 1, v = pc * (gain + (gain >= (W.opts.togo || 10) ? QB_STICKS : 0)) - pint * SHOT_INT_COST;
    // (of the men he could put it up for, he likes the one whose help is farthest away: the side the safety has left)
    const o = { k, aim, t, sep: s1, score: s1 + 3 * (p.hands - 0.5) + (QB_KNOWS ? JUMP_HELP * W.pass.read * clamp(s2, -2, 6) : 0), dist, jump: true, pc, pint, gain, v, blind: eye.blind };
    if (!best || (QB_KNOWS ? o.v > best.v : o.score > best.score)) best = o;
  }
  return best ? (why('ok'), best) : why(miss);
}
// A defender standing under the flight of the ball can only get a hand on it where it is low enough: near the QB (a
// rusher with his arms up) or on a ball thrown on a line. A 20 yd throw is 3-4 yd up as it passes a backer at 5 yd:
// the first rule here called every man near the line of flight a tip, so the QB would not throw a wide-open seam
// behind a linebacker.
const LANE_REACH = 3.0;       // yd: how high a jumping defender gets a hand
function laneBlocked(W, from, aim, T) {
  const sx = aim.x - from.x, sy = aim.y - from.y, L2 = Math.max(sx * sx + sy * sy, 1e-6);
  const apex = T ? 10.73 * T * T / 8 : 0;                   // how far the ball climbs above the straight line (gravity, yd)
  for (const d of W.defs) {
    const rx = d.x - from.x, ry = d.y - from.y, f = (rx * sx + ry * sy) / L2;
    if (f < 0.15 || f > 0.75) continue;
    if (hyp(rx - f * sx, ry - f * sy) >= 1.0) continue;
    if (T && 2.1 - 0.7 * f + 4 * f * (1 - f) * apex > LANE_REACH) continue;      // it goes over him
    return d;
  }
  return null;
}

// ================================================================ THE QB'S READ
// The first QB here threw to the first man on the play's list who was "open enough" when a fixed clock put his eyes on
// him (0.8 s, then every 0.35 s), and never looked back. On Mesh that meant looking at both crossers before they had
// broken, skipping them, and landing on the back as his window opened: 62-69% of the throws. A real QB:
//   BEFORE THE SNAP  he reads the look (how many are deep, who is lined up on whom, how many are coming) and decides
//                    which concept to work first, and whether he is hot;
//   A CONCEPT        two routes on one side are one read (a high-low on the defender between them): he judges them
//                    together and throws off that defender;
//   TIMING           his eyes stay on a concept until its routes have broken (the play set's throw windows, less his
//                    anticipation), then he judges it for a beat and takes it or moves on;
//   REWARD           he weighs a throw by what it is worth: the chance it is caught x what it gains (the sticks count
//                    extra), less the risk of a pick. A tighter throw for 15 beats an easy one for 3;
//   COMING BACK      through his reads, he comes back to whoever has come open since;
//   THE OUTLET       the back is the last resort: after the real reads are covered, or with the rush on him;
//   HOT              more rushers than blockers: the ball comes out now, to the quick route.
// QB_REAL=0 gives the old first-open QB back, for comparison.
const QB_REAL = globalThis.QB_REAL === undefined ? 1 : globalThis.QB_REAL;
const QBG = (k, d) => (globalThis[k] === undefined ? d : +globalThis[k]);
const QB_TRUST = QBG('QB_TRUST', 1.5);          // yd: he knows a defender never closes as fast as the worst case says
const QB_TAKE = QBG('QB_TAKE', 7.5);            // a throw worth this much he takes the moment he sees it
const QB_OKV = QBG('QB_OKV', 4.5);              // worth this much he takes once he has seen the whole concept
const QB_PC = QBG('QB_PC', 0.45);               // he does not throw a ball he thinks is less likely than this to be caught
const QB_YAC_K = QBG('QB_YAC_K', 1), SCR_OUTLET_BAR = QBG('SCR_OUTLET_BAR', 2.5), SCR_DOWNFIELD = QBG('SCR_DOWNFIELD', 0), SCR_OUTLET_PEN = QBG('SCR_OUTLET_PEN', 0), QB_OUTLET = QBG('QB_OUTLET', 4.5), QB_OUTLET_PC = QBG('QB_OUTLET_PC', 0.6);
// (4 Oct: QB_OUTLET 2.5 -> 4.5 and SCR_OUTLET_BAR 0 -> 2.5. A fifth of the game's throws went to the backs, college is
// 12-15%: most were the scrambling QB dumping it to the back beside him. Now 15% in games, 10% on the grid.)
const QB_STICKS = QBG('QB_STICKS', 2.0), QB_INT_COST = QBG('QB_INT_COST', 25);
const QB_JUMP_LATE = QBG('QB_JUMP_LATE', 0);     // 1: on a verticals call he must be through his reads before he puts it up (he then dumps it to the back instead)
const JUDGE_SETTLE = QBG('JUDGE_SETTLE', 0.34), QB_SEES_EYES = QBG('QB_SEES_EYES', 1), READ_FAIR = QBG('READ_FAIR', 1);
const JUMP_MIN = QBG('JUMP_MIN', 0.16), VERT_BAIL = QBG('VERT_BAIL', 0.2), JUMP_HELP = QBG('JUMP_HELP', 0.8), QB_MATCHUP = QBG('QB_MATCHUP', 4.0), QB_LOOK_NOISE = QBG('QB_LOOK_NOISE', 0.5), QB_REORDER = QBG('QB_REORDER', 1.0), QB_TAKE_PC = QBG('QB_TAKE_PC', 0.72), QB_KNOWS = QBG('QB_KNOWS', 1);
const QB_HOT_FROM = 0.7, QB_HOT_DEPTH = 12, QB_PRESS_OUT = QBG('QB_PRESS_OUT', 5.0);
const QB_BLITZ_QUICK = QBG('QB_BLITZ_QUICK', 2.5);
const VERT_READ = QBG('VERT_READ', 1), VERT_READ_Y = QBG('VERT_READ_Y', 15), VERT_READ_T = QBG('VERT_READ_T', 3), VERT_READ_PRE = QBG('VERT_READ_PRE', 1.0);
const POCKET_AWAY = QBG('POCKET_AWAY', 1), POCKET_AWAY_T = QBG('POCKET_AWAY_T', 2.6), POCKET_AWAY_R = QBG('POCKET_AWAY_R', 3.0);
function qbPreSnap(W) {
  const P = W.pass, qb = W.qb, R = W.R;
  const recs = W.off.filter((p) => p.route && p !== qb);
  let order = (W.progression || []).map((pid) => recs.find((m) => m.pid === pid)).filter(Boolean);
  for (const m of recs) if (!order.includes(m)) order.push(m);
  const endY = (m) => m.route.pts[m.route.pts.length - 1][1];
  // the outlet: a back who checks for a blitzer before he goes out, or a back listed last. A back whose route is part
  // of the concept (the flat on Stick, a swing drawn first) is a real read.
  const outlets = order.filter((m, i) => m.pjob === 'CHECK_RELEASE' || ((m.role === 'RB' || m.role === 'FB') && i === order.length - 1 && i > 0));
  // the concepts: reads next to each other on the list, on the same side and close together, are one look
  const looks = [];
  for (const m of order.filter((q) => !outlets.includes(q))) {
    const L = looks[looks.length - 1];
    if (L && L.men.length < 2 && Math.sign(L.men[0].x0) === Math.sign(m.x0) && Math.abs(L.men[0].x0 - m.x0) < 14) L.men.push(m);
    else looks.push({ men: [m] });
  }
  // what the defence shows him
  const cover = W.defs.filter((d) => !isDL(d));
  const deep = cover.filter((d) => d.y0 >= 9.5);
  const onLine = W.defs.filter((d) => d.y0 < 2.6 && Math.abs(d.x0) < 9).length;
  const blockers = W.off.filter((p) => p !== qb && !(p.route && p.pjob === 'ROUTE')).length;
  P.pre = { deep: deep.length, onLine, blockers, blitzLook: onLine > blockers };
  const miss = (1 - P.read) * 3.0;              // how wrong his picture can be
  for (const L of looks) {
    let s = 0;
    for (const m of L.men) {
      const sd = Math.sign(m.x0) || 1, depth = endY(m);
      let near = null, nd = 99; for (const d of cover) { const dd = hyp(d.x0 - m.x0, d.y0 - m.y0); if (dd < nd) { nd = dd; near = d; } }
      const cushion = near ? near.y0 - m.y0 : 9, over = deep.filter((d) => d.x0 * sd > -4).length;
      if (depth <= 9 && cushion >= 6) s += 1.5;                           // a short route into a soft corner
      // BEAT THE BLITZ. He saw it coming (P.pre.blitzLook was worked out here and never used): as many men on the
      // line as he has to block them, so the ball has to come out. The quick routes first, and the long ones are no
      // longer "nobody over the top" but "no time to get there". (Mesh against a blitz worked the 25 yd corner route
      // first and was sacked a quarter of the time.)
      const blitz = QB_BLITZ_QUICK && onLine >= blockers;      // (as many as he has to block them: every man has one, and one missed pickup is a free rusher)
      if (blitz && depth <= 7) s += QB_BLITZ_QUICK;
      if (depth >= 15) s += blitz ? -QB_BLITZ_QUICK * 0.5 : over === 0 ? 2.0 : over >= 2 ? -1.0 : 0;      // a deep route with nobody (or two men) over the top
      if (near && near.role === 'LB' && m.role === 'WR') s += 1.0;        // a backer lined up on a receiver
      if (nd > 7) s += 1.0;                                               // nobody lined up on him at all
      // THE MATCHUP: he knows the players. A receiver who is better than the man lined up on him is where he wants
      // to go; a receiver on an elite cover man is not, even when that man is a linebacker. (How well he knows it
      // is his read.)
      if (near && QB_MATCHUP) s += QB_MATCHUP * P.read * ((m.craft === undefined ? 0.5 : m.craft) - (near.cvr === undefined ? 0.5 : near.cvr));
    }
    const sd = Math.sign(L.men[0].x0) || 1;
    if (recs.filter((m) => m.x0 * sd > 1).length > cover.filter((d) => d.x0 * sd > 1 && d.y0 < 9).length) s += 1.5;   // numbers to that side
    L.pre = s / L.men.length + (R() * 2 - 1) * Math.max(miss, QB_LOOK_NOISE);      // (and no two snaps look quite the same to him)
  }
  // he works the best look first when it is clearly better than the one the play starts with
  let bi = 0; for (let i = 1; i < looks.length; i++) if (looks[i].pre > looks[bi].pre) bi = i;
  if (bi > 0 && looks[bi].pre - looks[0].pre >= QB_REORDER) { const L = looks.splice(bi, 1)[0]; looks.unshift(L); P.audible = true; }
  P.looks = looks; P.outlets = outlets; P.li = 0; P.lookT = null;
}
// what a throw is worth to him
const QB_DEEP_ALL = QBG('QB_DEEP_ALL', 0), DESP_POISE = QBG('DESP_POISE', 1);
const QB_FORCE = QBG('QB_FORCE', 1.2), QB_PICK_DEEP = QBG('QB_PICK_DEEP', 0.06), QB_RISK_RAW = QBG('QB_RISK_RAW', 1), QB_DEEP_DISC = QBG('QB_DEEP_DISC', 0.35), QB_DEEP_SEE = QBG('QB_DEEP_SEE', 2.5), QB_DEEP_FROM_Y = QBG('QB_DEEP_FROM_Y', 12);
function qbValue(W, m, o) {
  // (A POOR PASSER FORCES IT, 3 Oct night: he thinks the window is bigger than it is - where a weak QB's interceptions
  // come from. He used to be the most careful man on the field, throwing short and never picked.)
  const force = QB_FORCE * clamp((0.6 - (W.pass.read === undefined ? 0.6 : W.pass.read)) / 0.2, 0, 1.5);
  const see = o.score + QB_TRUST + PLACE * (W.pass.place || 0) + force;
  let pc = 0.92 / (1 + Math.exp(-see / 0.9)) * clamp(0.82 + 0.28 * (m.hands === undefined ? 0.65 : m.hands), 0.8, 1.08);      // (he knows whose hands he is throwing to)
  if (o.aim.y > QB_DEEP_FROM_Y && see < QB_DEEP_SEE) pc *= 1 - QB_DEEP_DISC * clamp((o.aim.y - QB_DEEP_FROM_Y) / 8, 0, 1);       // a tight deep window
  // (and every ball down the field is a contest more often than it looks from the pocket, 3 Oct: on the deep balls he
  // threw he thought 52% and they were caught 29%. A better reader is fooled less.)
  if (QB_DEEP_ALL && o.aim.y > QB_DEEP_FROM_Y) pc *= 1 - QB_DEEP_ALL * (1.4 - (W.pass.read === undefined ? 0.6 : W.pass.read)) * clamp((o.aim.y - QB_DEEP_FROM_Y) / 10, 0, 1);
  // WHO IS ON HIM. A man who will be at the catch is going to fight for it (a rake, a hit, a hand in), and a good
  // cover man wins more of those. He used to judge a receiver with an elite defender on his hip exactly as he
  // judged one with a poor defender there: he thought 90% and got 50%.
  // (READ_FAIR, 2 Oct: every QB allows for a man at the catch by the same amount; what his READ adds is knowing
  // WHICH man: an elite cover man is worse news than that, a poor one better. It used to scale the whole discount,
  // so the better he read the less he thought of every throw: he held the ball and was sacked more, and a QB who
  // read badly gained more yards than one who read well.)
  if (QB_KNOWS && o.near && o.sep < 2.5) {
    const c = clamp(1 - o.sep / 2.5, 0.35, 1), k = (READ_FAIR ? 0.6 : W.pass.read) * c, who = CONTEST * (1 - (o.near.cov || 1));
    pc *= 1 - k * 0.12 - W.pass.read * c * (READ_FAIR ? clamp(who, -0.25, 1) : Math.max(0, who)); if (o.help) pc *= 1 - 0.3 * k;
    pc = clamp(pc, 0, 0.97);
  }
  // (what he expects after the catch: QB_YAC_K of the old guess, 4 Oct - a wide-open check-down looked like six yards
  // and gained three, so the back in the flat got a quarter of the throws)
  const yac = (clamp(o.sep + QB_TRUST, 0, 6) * 0.6 + (hyp(m.vx, m.vy) > 4 ? 1.5 : 0.5)) * QB_YAC_K;
  const gain = Math.max(o.aim.y, -1) + yac;
  // (THE PICK. It was judged on the room he trusts himself to have, his trust and his placement included, so a ball
  // into a window that was tight but not shut looked to carry no risk at all. A pick is made on the room there IS.)
  let risk = clamp(0.6 - (QB_RISK_RAW ? o.sep : see) * 0.3, 0, 1) * 0.10 * (1 - pc);
  // (A BALL DOWN THE FIELD IS PICKED MORE THAN IT LOOKS, 3 Oct night: 4-5% even with a yard of room, against the 1-2% he
  // allowed for. A good reader knows it - his read - and it is what keeps an elite passer's interceptions down while he
  // throws further than anyone.)
  if (QB_PICK_DEEP && o.aim.y > 10) risk += QB_PICK_DEEP * clamp((o.aim.y - 10) / 15, 0, 1) * clamp(1 - o.sep / 4, 0.25, 1.5) * clamp(((W.pass.read === undefined ? 0.6 : W.pass.read) - 0.4) / 0.55, 0, 1);
  return { pc, gain, v: pc * (gain + (gain >= (W.opts.togo || 10) ? QB_STICKS : 0)) - risk * QB_INT_COST };
}
function qbThink(W) {
  if (!QB_REAL || !W.pass.looks) return qbThinkFirstOpen(W);
  const qb = W.qb, P = W.pass, t = W.t;
  qbFeet(W);
  if (P.scramble && !P.tucked && P.drillT !== undefined && t - P.drillT >= DRILL_EVERY) drillSpots(W);
  W.ball.x = qb.x + 0.3; W.ball.y = qb.y - 0.1;            // the ball in his hand follows him
  const pa = W.playAction ? PA_DELAY : 0;
  const first = QB_FIRST + pa + (P.broken ? SCR_BROKEN_HOLD : 0);
  // HOT: he counts them as they come. More rushers than blockers (and he sees it): the ball comes out now.
  if (P.hot === undefined && t >= 0.35) {
    const rush = W.defs.filter((d) => isRusher(d) && !d.down).length;
    const pro = W.off.filter((p) => p !== qb && !released(W, p) && (p.role === 'OL' || p.pjob === 'PROTECT' || p.pjob === 'CHECK_RELEASE' || p.pjob === 'FAKE_THEN_PROTECT')).length;
    P.hot = rush > pro && W.R() < P.hotSkill;
    if (P.hot) W.events.push({ t, kind: 'hot' });
  }
  if (t < Math.min(first, P.hot ? QB_HOT_FROM + pa : 99) && !(P.scramble && t > QB_FIRST)) return;
  // on the move he sees the side he is running to; the far side only with a laboured look back across
  const far = (p) => P.scramble && P.mode === 'roll' && (p.x - qb.x) * P.side < -SCR_SEE_BACK;
  const men = W.off.filter((p) => released(W, p) && p !== qb && (!far(p) || t - P.scrambleT > SCR_LOOK_BACK));
  const menu = new Map(men.map((m) => [m, throwMenu(W, m)]));
  // his eyes: he misjudges each man a little, the same way all play
  const eyes = (m) => { let h = (P.eyeSeed ^ Math.imul(m.id + 1, 2654435761)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return ((h & 0xffff) / 65535 - 0.5) * 3.4 * P.eyeAmp; };
  for (const [m, o] of menu) if (o) { o.score += eyes(m) * (far(m) ? 3 : 1); if (far(m)) { o.score -= SCR_FAR_PEN; o.far = true; } }
  const val = new Map(); for (const [m, o] of menu) if (o) val.set(m, qbValue(W, m, o));
  // (a play-action play's windows are already drawn after the fake: counting the fake again made him wait 0.6 s too long)
  const inWindow = (m) => !m.route || !m.route.window || (t >= m.route.window[0] - P.anticip);
  const ready = (m) => { const o = menu.get(m); return o && o.dist >= 5 && t - (m.relT === undefined ? t : m.relT) >= 0.5 && (hyp(m.vx, m.vy) > 2.5 || m.y > -0.5); };
  const live = (m) => menu.get(m) && inWindow(m) && ready(m);
  const byValue = (a, b) => val.get(b).v - val.get(a).v;
  const look = (m) => { P.lookingAt = m; if (P.reads[P.reads.length - 1] !== m.label) P.reads.push(m.label); };
  // the clock in his head: past 2 s he asks for less
  const late = P.scramble ? 0 : Math.max(0, t - QB_URGE_FROM - pa);
  const take = QB_TAKE - 1.5 * late, okv = Math.max(1.5, QB_OKV - QB_URGE * late), pcMin = Math.max(0.3, QB_PC - 0.07 * late);
  let target = null;
  // THE RUN. He takes off when the ground in front of him is worth it (`qbRunLook`: how far past the line he expects
  // to get, judged the way a back judges a hole) and nobody is open enough to be the better play. Out of the pocket
  // that is his scramble setting's `runGain`; from inside it (a parted rush and every defender's back turned) it is
  // `pocketRun`, and not before he has been through what the setting asks him to read.
  // (He used to tuck it the moment no defender could beat him to the line of scrimmage on paper, seven yards deep
  // with the rush in front of him: he ran into his own pocket, was "sacked" as a runner, and every receiver had
  // turned into a blocker the moment he tucked it. That was nine sacks in ten after a flush.)
  const S = W.scrS;
  let look0 = null;
  if (RUNQ && qb.y < -0.5) {
    const moving = P.scramble && t - P.scrambleT > 0.25;
    const pocket = !P.scramble && S.pocketRun < 50 && t >= S.pocketRunT + pa && (S.leave === 2 ? P.li >= 1 : P.li >= P.looks.length);
    if (moving || pocket) {
      if (P.lookT2 === undefined || t - P.lookT2 >= 0.1) { P.lookT2 = t; P.runLook = qbRunLook(W); }
      look0 = P.runLook;
      const clearly = men.some((m) => menu.get(m) && ready(m) && menu.get(m).sep >= S.runOpen);
      if (look0 && look0.gain >= (moving ? S.runGain : S.pocketRun) && !clearly) return tuck(W, look0);
    }
  }
  // HOT: the quick route with room, as soon as its man has his head round
  if (P.hot && !P.scramble && t >= QB_HOT_FROM + pa) {
    const quick = men.filter((m) => { const o = menu.get(m); return o && o.dist >= 4 && o.aim.y <= QB_HOT_DEPTH && t - (m.relT === undefined ? t : m.relT) >= 0.3 && val.get(m).pc >= 0.5; }).sort(byValue)[0];
    if (quick) { target = quick; P.hotThrow = true; look(quick); }
  }
  if (t < first && !target && !(P.scramble && t > QB_FIRST)) return;
  // the shot: a deep man a yard past every defender near him across the field (anyone sees that)
  if (!target) for (const m of men) {
    const o = menu.get(m); if (!o || !inWindow(m) || o.aim.y < SHOT_DEPTH || m.vy < 4) continue;
    let top = -99; for (const d of W.defs) if (Math.abs(d.x - m.x) < SHOT_WIDTH) top = Math.max(top, d.y);
    if (m.y > top + SHOT_PAST && (!target || o.aim.y > menu.get(target).aim.y)) target = m;
  }
  const isOutlet = (m) => P.outlets.includes(m);
  const good = (m, bar) => live(m) && val.get(m).pc >= (isOutlet(m) ? QB_OUTLET_PC : pcMin) && val.get(m).v >= bar;
  // READING THE SAFETIES (VERT_READ, 3 Oct). On a verticals call the read is not a list: it is where the safeties go,
  // and every vertical is in it. He used to work the routes in the order drawn and got to the outside go routes at
  // 2.4-2.8 s, after the safety had closed the hole his drop was timed for (open by 5-6 yd at 2.0 s): Cover 2 beat
  // four verticals. Now on every beat of his read he looks at all of them, and an open one is the throw.
  if (!target && !P.scramble && VERT_READ && W.letFly && t >= first && (P.vT === undefined || t - P.vT >= P.judge * 0.7)) {
    P.vT = t;
    const deepRt = (m) => m.route && m.route.pts && m.route.pts[m.route.pts.length - 1][1] >= VERT_READ_Y && !isOutlet(m);
    // (at the top of his drop, when every vertical can be read: a seam's window opens before the go routes', and taking
    // the first one that looked good threw the slot on an elite backer ahead of the outside men on mediocre corners)
    const all = men.filter(deepRt), win = (m) => (m.route.window ? m.route.window[0] : 0) - P.anticip, topT = Math.max(0, ...all.map(win));
    // (mode 3: as soon as it is there, but only a man he liked before the snap - his matchups: a look within
    // VERT_READ_PRE of the best one. Any vertical that came open first threw the slot on an elite backer 29 times in 49.)
    const bestPre = Math.max(...P.looks.map((L) => L.pre)), liked = (m) => P.looks.some((L) => L.men.includes(m) && L.pre >= bestPre - VERT_READ_PRE);
    const ok = (m) => (VERT_READ_T === 1 ? t >= topT : VERT_READ_T === 2 ? t >= win(m) + P.judge : VERT_READ_T === 3 ? liked(m) : true) && good(m, okv);
    const best = all.filter(ok).sort(byValue)[0];
    if (best) { target = best; look(best); P.vertRead = true; }
  }
  if (!target && P.scramble) {
    // off schedule: the best man he can see who is really open
    // (flushed, he needs a beat to get his eyes up; and a man is no throw before his own route would have been: the
    // scramble drill wiped the windows, so he used to throw to a receiver two yards off the line at 0.8 s)
    // (and he lets the scramble drill work: for the first moment only a man who is plainly open, then a man who is
    // open; with a rusher about to have him, anyone who is at least even)
    let hot = 99; for (const d of W.defs) if (!d.engs.length && !d.down && d.y < 1) hot = Math.min(hot, hyp(d.x - qb.x, d.y - qb.y));
    const need = P.broken ? SCR_BROKEN_OPEN : hot < 2.6 ? SCR_TUCK_OPEN : t - P.scrambleT < SCR_PATIENCE ? SCR_EARLY_OPEN : SCR_LATE_OPEN;
    // (the back beside him has to be really open to be worth it: he is a yard past the line at best - SCR_OUTLET_BAR)
    const open = (m) => live(m) && t - P.scrambleT >= SCR_RESET && (!m.wasWindow || t >= m.wasWindow[0] - P.anticip - 0.3) && menu.get(m).score >= need + (P.outlets.includes(m) ? SCR_OUTLET_BAR : 0);
    // (on the move the most open man, not the biggest play - but a man up the field before the back beside him:
    // SCR_DOWNFIELD, 4 Oct. The back was a third of the throws off a scramble.)
    const up = (m) => menu.get(m).score + SCR_DOWNFIELD * clamp(menu.get(m).aim.y, -2, 15) - (P.outlets.includes(m) ? SCR_OUTLET_PEN : 0);
    const best = men.filter(open).sort((a, b) => up(b) - up(a))[0];
    if (best) { target = best; look(best); }
  } else if (!target) {
    // the rush is on him: whatever is there now, the outlet first among equals
    // (a man who is through: in the backfield, close, coming at him, and nobody in front of him)
    let rush = 99;
    for (const d of W.defs) {
      if (d.engs.length || d.down || d.y > -0.5) continue;
      if (QB_FEEL && d.freeAt !== undefined && t - d.freeAt < (P.feel || 0.22) * QB_FEEL) continue;
      const dx = qb.x - d.x, dy = qb.y - d.y, dd = Math.max(hyp(dx, dy), 0.1);
      if ((d.vx * dx + d.vy * dy) / dd < 2.5 || W.blockers.some((b) => b.assign === d.id && !b.engs.length && hyp(b.x - d.x, b.y - d.y) < (W.pocket ? 2.6 : 2.0))) continue;
      rush = Math.min(rush, dd);
    }
    if (rush < QB_PRESS_OUT && t > 0.9) {
      const best = men.filter((m) => good(m, isOutlet(m) ? QB_OUTLET - 1 : okv - 1.5)).sort(byValue)[0];
      if (best) { target = best; look(best); P.pressThrow = true; }
    }
  }
  // NOTHING THERE AND THE POCKET CLOSING (POCKET_AWAY, 3 Oct). Through his reads, late, with a rusher about to be on
  // him: he puts it at a receiver's feet, as often as his poise lets him, rather than taking the sack. (He threw it
  // away only from outside the tackles, or at the instant of contact with a man he had watched come free: play-action
  // deep cross against Cover 3, three receivers against eight, was sacked 39 times in 80 and thrown away 9.)
  // (and on the move inside the tackles, where it may not go out of bounds: at a receiver's feet just the same)
  if (!target && !P.tucked && POCKET_AWAY && !P.awayTried && (P.scramble || P.li >= P.looks.length) && t >= POCKET_AWAY_T + pa && !(P.scramble && Math.abs(qb.x) > W.boxHalf)) {
    let near = 99; for (const d of W.defs) if (isRusher(d) && !d.down) near = Math.min(near, hyp(d.x - qb.x, d.y - qb.y));
    if (near < POCKET_AWAY_R) { P.awayTried = true; if (W.R() < (P.poise === undefined ? 0.55 : P.poise) && dumpIt(W)) return; }
  }
  if (!target && !P.scramble) {
    if (P.li < P.looks.length) {
      // THE CONCEPT in front of him: he stays on it until its routes have broken, judges it, and takes it or moves on
      const L = P.looks[P.li], mem = L.men.filter((m) => men.includes(m));
      if (P.lookT === null) P.lookT = t;
      look(mem[0] || L.men[0]);
      const seen = Math.max(P.lookT, ...L.men.map((m) => (m.route && m.route.window ? m.route.window[0] : 0) - P.anticip)) + P.judge;
      const best = mem.filter((m) => good(m, 0)).sort(byValue)[0];
      if (W.qdbg) W.qdbg.push({ t, li: P.li, seen, take, okv, pcMin, men: mem.map((m) => ({ l: m.label, live: live(m), inW: inWindow(m), ready: ready(m), o: menu.get(m) ? { k: menu.get(m).k, score: menu.get(m).score, sep: menu.get(m).sep, ay: menu.get(m).aim.y, dist: menu.get(m).dist } : null, v: val.get(m) || null })) });
      if (best && val.get(best).v >= take && val.get(best).pc >= QB_TAKE_PC) { target = best; look(best); }              // it is clearly there
      else if (t >= seen) {
        // (A QUICK MIND LEAVES A DEAD READ SOONER; IT DOES NOT SETTLE SOONER. A throw that is only good enough gets
        // the time any QB would give it to become a good one, JUDGE_SETTLE. Deciding faster used to mean taking the
        // first adequate throw earlier, so the quicker he thought the shorter he threw.)
        if (best && val.get(best).v >= okv) { if (t >= seen - P.judge + Math.max(P.judge, JUDGE_SETTLE)) { target = best; look(best); } }             // the better half of the read
        else { P.li++; P.lookT = t; }                                                  // covered: next
      }
    } else {
      // THROUGH HIS READS: he comes back to whoever has come open since (a beat for each look), the outlet last
      if (P.backT === undefined || t - P.backT >= P.judge * 0.7) {
        P.backT = t;
        const best = men.filter((m) => good(m, isOutlet(m) ? QB_OUTLET : okv)).sort(byValue)[0];
        if (best) { target = best; look(best); }
      }
    }
  }
  // THE DEEP BALL TO A COVERED MAN (see `jumpBall`): a shot he has weighed, or desperation. Never a timer.
  if (!target && qb.y < 0 && t >= LETFLY_MIN + pa) {
    // a free rusher about to have him (in the pocket or on the move): the next thing that happens is a sack
    let rush = 99; for (const d of W.defs) if (!d.engs.length && !d.down && d.y < 1 && (isRusher(d) || P.scramble)) rush = Math.min(rush, hyp(d.x - qb.x, d.y - qb.y));
    const desperate = rush < LETFLY_RUSH;
    // (on a verticals call, through his looks: first any man who is simply open and worth a throw now, the outlet apart)
    const late = W.letFly && t >= LETFLY_T + pa;
    const open = late && !P.scramble ? men.filter((m) => !isOutlet(m) && good(m, okv)).sort(byValue)[0] : null;
    if (open) { target = open; look(open); P.cameBack = true; }
    else {
      // what else he could do with it: outside the tackles he can throw it away. In the pocket it is the sack, unless
      // he gets it out at a receiver's feet, and how often he manages that is his poise: a cool QB is weighing the
      // heave against an incompletion, a rattled one against a seven-yard loss.
      // (COOL HEAD, 3 Oct: his poise counts twice - he sees the sack coming AND he knows a ball at a receiver's feet is
      // just an incompletion. These heaves were 3.6% of all throws, caught 14% and picked 14%: the throws into traffic.)
      const po = P.poise === undefined ? 0.55 : P.poise, alt = desperate ? (Math.abs(qb.x) > W.boxHalf ? 0 : SHOT_SACK * (1 - po) * (DESP_POISE ? (1 - po) / 0.45 : 1)) : null;
      const inLook = (m) => P.li >= P.looks.length || (P.looks[P.li] && P.looks[P.li].men.includes(m));
      let jump = null;
      for (const m of men) {
        if (far(m) || (!desperate && (P.scramble || !inLook(m)))) continue;
        const o = jumpBall(W, m, desperate ? -99 : (W.noOutlet ? LETFLY_LATE_ALL : LETFLY_LATE), desperate);
        if (!o) continue;
        const go = desperate ? o.pc >= SHOT_DESP_PC && o.v > alt : o.pc >= SHOT_PC && o.v >= QB_OKV;
        if (go && (!jump || o.v > jump.o.v)) jump = { m, o };
      }
      if (jump) { target = jump.m; menu.set(target, jump.o); look(target); P.desperate = desperate; P.shotBlind = !!jump.o.blind; }
      // EVERYONE IS COVERED on a verticals call and there is no shot worth taking: he does not stand there and take
      // the sack. He leaves the pocket (against man coverage every defender has his back to him), and the receivers
      // come back to him.
      else if (QB_KNOWS && S.leave >= 1 && late && !P.scramble && t >= LETFLY_T + pa + VERT_BAIL) P.forceScramble = true;      // (a pocket passer stays)
    }
  }
  // out of time: he gives up on the pocket (a runner sooner). He does not heave it at the deepest man because the
  // clock in his head ran out.
  if (!target && !P.scramble && t >= Math.min(QB_HOLD, S.hold) + pa && (S.leave >= 1 || t >= QB_HOLD + pa)) P.forceScramble = true;
  // NOTHING TO THROW, OUT OF THE POCKET. He is at the line: he runs. He is outside the tackles with a man on him, at
  // the sideline, or has been out there long enough for his setting (`away`): he throws it away. Still inside the
  // tackles, where he may not, he keeps escaping; and when he has been loose a while with nothing coming open he
  // takes what the ground gives him rather than a sack.
  if (!target && P.scramble) {
    if (qb.y >= -0.5) return tuck(W, look0);
    let nd0 = 99; for (const d of W.defs) if (!d.engs.length && !d.down) nd0 = Math.min(nd0, hyp(d.x - qb.x, d.y - qb.y));
    const out = Math.abs(qb.x) > W.boxHalf, since = t - P.scrambleT;
    if (out && (nd0 < SCR_AWAY_PRESS || SIDE - Math.abs(qb.x) < SCR_AWAY_ROOM || since > S.away + 0.3)) {
      // (a runner with a yard or two there would sooner take it than throw it into the seats)
      if (RUNQ && look0 && S.leave === 2 && look0.gain >= 0.5) return tuck(W, look0);
      return throwAway(W);
    }
    if (RUNQ && !out && since > S.away + 0.6 && look0 && look0.gain >= 0) return tuck(W, look0);
    // (a man about to have him and somewhere to go: he goes. Any yard is better than the sack. Not a pocket passer.)
    if (RUNQ && S.leave >= 1 && nd0 < SCR_BAIL_R && look0 && look0.ey >= SCR_BAIL_EY) return tuck(W, look0);
  }
  if (target && qb.y < 0) { P.readN = P.reads.length; P.wasOutlet = isOutlet(target); launch(W, target, menu.get(target)); }
}
// RUNNER VISION. What a QB sees when he thinks about running: every way he could go (straight, and one cut), walked a
// yard at a time against every defender who could get there first, the same reading of the ground a back makes at
// the line (`pathEval`). A blocked man is no threat until he is off his block; a man in coverage has to see him
// tuck it and come out of his drop (RUNQ_REACT); a man running with a receiver has his back to the QB and is a
// half second later still (RUNQ_MAN). The rushers and a spy are coming now. What comes back is how far past the line of scrimmage he expects to be
// brought down (`gain`), and the path to it.
const SCR_BAIL_R = QBG('SCR_BAIL_R', 2.4), SCR_BAIL_EY = QBG('SCR_BAIL_EY', 3.0);
const RUNQ = QBG('RUNQ', 1), RUNQ_MAN = QBG('RUNQ_MAN', 0.5), RUNQ_REACT = QBG('RUNQ_REACT', 0.5);
function qbRunLook(W) {
  const qb = W.qb, me = seen(W, qb, 0), spd = hyp(me.vx, me.vy);
  const ctx = {
    me, spd, hx: spd > 1.5 ? me.vx / spd : 0, hy: spd > 1.5 ? me.vy / spd : 1, v: qb.vmax * 0.97,
    ds: W.defs.filter((d) => !d.down).map((d) => ({ d, s: seen(W, d, 1), dl: blockDelay(W, d) + (d.engs.length || isRusher(d) || (d === W.spy && d.spyAlways) ? 0 : RUNQ_REACT + (d.eyes === 'man' ? RUNQ_MAN : 0)) })),
    mates: W.off.filter((p) => p !== qb && !released(W, p)).map((p) => ({ x: p.x + p.vx * 0.3, y: p.y + p.vy * 0.3, r: p.r })),
  };
  let best = null;
  for (const th of LANES) { const f = pathEval(ctx, th, 0, th); if (!best || f.ey > best.ey) best = f; }
  for (const a of BENDS1) for (const s1 of [3, 6]) for (const b of BENDS2) { const f = pathEval(ctx, a, s1, b); if (f.ey > best.ey + 0.5) best = f; }
  if (W.rdbg) W.rdbg = { lanes: LANES.map((th) => { const f = pathEval(ctx, th, 0, th); return { deg: Math.round(th * 57.3), ey: f.ey, surv: f.surv, n: f.pts.length }; }), ctx };
  return { gain: qb.y + best.ey, ey: best.ey, f: best };
}

function qbThinkFirstOpen(W) {
  const qb = W.qb, P = W.pass, t = W.t;
  qbFeet(W);
  // the ball in his hand follows him
  W.ball.x = qb.x + 0.3; W.ball.y = qb.y - 0.1;
  // the read
  const first = QB_FIRST + (W.playAction ? PA_DELAY : 0) + (P.broken ? SCR_BROKEN_HOLD : 0);
  if (t < first && !(P.scramble && t > QB_FIRST)) return;
  // on the move he sees the side he is running to; the far side only with a laboured look back across: not before he
  // has been running a while, badly misjudged, and only a man who is clearly open there is worth it
  const far = (p) => P.scramble && P.mode === 'roll' && (p.x - qb.x) * P.side < -SCR_SEE_BACK;
  const men = W.off.filter((p) => released(W, p) && p !== qb && (!far(p) || t - P.scrambleT > SCR_LOOK_BACK));
  const byPid = (pid) => men.find((m) => m.pid === pid);
  const order = W.progression.map(byPid).filter(Boolean);
  for (const m of men) if (!order.includes(m)) order.push(m);
  if (P.flip && order.length > 2) order.push(order.shift());           // this time the primary is his second look
  const menu = new Map(men.map((m) => [m, throwMenu(W, m)]));
  // his eyes: he misjudges each man a little, the same way all play (the trainer's qb_eyes)
  const eyes = (m) => { let h = (P.eyeSeed ^ Math.imul(m.id + 1, 2654435761)) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return ((h & 0xffff) / 65535 - 0.5) * 3.4; };
  for (const [m, o] of menu) if (o) { o.score += eyes(m) * (far(m) ? 3 : 1); if (far(m)) { o.score -= SCR_FAR_PEN; o.far = true; } }
  // the clock in his head: past 2 s he gets less picky (a real QB has the ball out by ~2.5-3 s)
  const urge = P.scramble ? 0 : QB_URGE * Math.max(0, t - QB_URGE_FROM - (W.playAction ? PA_DELAY : 0));   // (on the move he can run instead)
  const bar = (m) => { const o = menu.get(m); return (o && o.aim.y >= QB_DEEP_FROM ? QB_DEEP_OPEN : (P.scramble ? (P.broken ? SCR_BROKEN_OPEN : SCR_TUCK_OPEN) : P.bar)) - urge; };
  // a route is not a throw before it has developed: its throw window (from the play set), opened a tenth early for anticipation
  const inWindow = (m) => !m.route || !m.route.window || (t - (W.playAction ? PA_DELAY : 0) >= m.route.window[0] - 0.35);
  // a man is a target once he is really out on his route: 5+ yd from the QB, half a second into it, and moving (or settled
  // past the line) - never a back still standing next to him in the backfield
  const ready = (m) => { const o = menu.get(m); return o && o.dist >= 5 && t - (m.relT === undefined ? t : m.relT) >= 0.5 && (hyp(m.vx, m.vy) > 2.5 || m.y > -0.5); };
  const ok = (m) => { const o = menu.get(m); return o && inWindow(m) && ready(m) && o.score >= bar(m); };
  let target = null;
  // on the move with a clear road past the line and nobody clearly open: he takes off (a fast QB sooner)
  if (P.scramble && t - P.scrambleT > 0.25 && qb.y < -0.5) {
    const clearly = men.some((m) => menu.get(m) && ready(m) && menu.get(m).sep >= SCR_RUN_OPEN);
    const road = [0, 0.4, -0.4, 0.8, -0.8].some((a) => beatsToLine(W, qb, a) > SCR_RUN_ROAD);
    if (road && !clearly) return tuck(W);
  }
  // the shot: a deep man a yard past every defender near him across the field
  for (const m of men) {
    const o = menu.get(m); if (!o || !inWindow(m) || o.aim.y < SHOT_DEPTH || m.vy < 4) continue;
    let top = -99; for (const d of W.defs) if (Math.abs(d.x - m.x) < SHOT_WIDTH) top = Math.max(top, d.y);
    if (m.y > top + SHOT_PAST && (!target || o.aim.y > menu.get(target).aim.y)) target = m;
  }
  if (!target) {
    const k = Math.floor((t - first) / QB_SCAN);
    if (P.scramble) { const best = men.filter(ok).sort((a, b) => menu.get(b).score - menu.get(a).score)[0]; if (best) target = best; }
    else if (k < order.length) { const m = order[k]; P.lookingAt = m; if (P.reads[P.reads.length - 1] !== m.label) P.reads.push(m.label); if (ok(m)) target = m; }
    else { const best = men.filter((m) => ok(m) && menu.get(m).aim.y > 0.1).sort((a, b) => menu.get(b).score - menu.get(a).score)[0] || men.filter(ok).sort((a, b) => menu.get(b).score - menu.get(a).score)[0]; if (best) target = best; }
  }
  // on a verticals call, with nobody open and the routes down the field: put it up for the best one-on-one
  let jump = null;
  // (when he has to: the rush is on him, he is on the move, or he has been through his reads. And on about half his
  // dropbacks he is in the mood for the shot: then he takes it as soon as he looks at a deep man who has his defender beaten or even)
  if (!target && W.letFly && qb.y < 0 && t >= LETFLY_MIN + (W.playAction ? PA_DELAY : 0)) {
    let rush = 99; for (const d of W.defs) if (isRusher(d) && !d.engs.length && !d.down) rush = Math.min(rush, hyp(d.x - qb.x, d.y - qb.y));
    const must = t >= LETFLY_T + (W.playAction ? PA_DELAY : 0) || P.scramble || rush < LETFLY_RUSH;
    const mood = ((P.eyeSeed >>> 5) & 0xff) / 255 < LETFLY_MOOD;
    for (const m of men) {
      if (far(m)) continue;
      // (how covered a man he will still throw to: any single coverage with the rush on him, a man with the defender
      // well over the top once his looks are used up, only a near-even matchup when it is just his mood)
      const o = jumpBall(W, m, rush < LETFLY_RUSH ? -99 : must ? (W.noOutlet ? LETFLY_LATE_ALL : LETFLY_LATE) : LETFLY_SEP);
      if (!o || (!must && !(mood && o.sep >= LETFLY_EVEN))) continue;
      if (!jump || o.score > jump.o.score) jump = { m, o };
    }
    if (jump) { target = jump.m; menu.set(target, jump.o); }
  }
  if (!target && t >= QB_HOLD + (W.playAction ? PA_DELAY : 0)) {
    const even = men.filter((m) => menu.get(m) && inWindow(m) && ready(m) && menu.get(m).sep >= 0).sort((a, b) => menu.get(b).aim.y - menu.get(a).aim.y)[0];
    if (even) target = even; else if (!P.scramble) P.forceScramble = true;
  }
  // THE TUCK: scrambling, nobody open, a lane upfield (straight or 30 degrees) clear by 2 yd over 5, and he has waited
  // long enough (a fast QB less), or he reaches the line: he tucks it and runs
  if (!target && P.scramble) {
    // outside the box with a man about to hit him: away it goes (before he would tuck it into the tackle)
    let nd0 = 99; for (const d of W.defs) if (!d.engs.length && !d.down) nd0 = Math.min(nd0, hyp(d.x - qb.x, d.y - qb.y));
    if (Math.abs(qb.x) > W.boxHalf && nd0 < SCR_AWAY_PRESS && qb.y < -0.5) return throwAway(W);
    const legs = clamp((qb.vmax - QB_SPEED[0]) / (QB_SPEED[1] - QB_SPEED[0]), 0, 1);
    const wait = P.broken ? SCR_TUCK_WAIT_FAST : SCR_TUCK_WAIT_SLOW - (SCR_TUCK_WAIT_SLOW - SCR_TUCK_WAIT_FAST) * legs;
    const heads = [0, 0.52, -0.52, 1.05, -1.05];
    // a lane he can get past the line of scrimmage on before anyone cuts him off (not just a few clear yards in the backfield)
    const lane = heads.some((a) => clearAlong(W, qb, Math.sin(a), Math.cos(a), P.broken ? 3.0 : SCR_TUCK_REACH) >= (P.broken ? 1.2 : SCR_TUCK_CLEAR) && beatsToLine(W, qb, a) > 0.2);
    const open = men.some((m) => menu.get(m) && menu.get(m).sep >= (P.broken ? SCR_BROKEN_OPEN : SCR_TUCK_OPEN));
    if ((t - P.scrambleT >= wait && lane && !open && nd0 > 1.6) || qb.y >= -0.5) return tuck(W);       // (not with a man about to hit him: he keeps escaping)
    if (Math.abs(qb.x) > W.boxHalf) {
      let nd = 99; for (const d of W.defs) if (!d.engs.length && !d.down) nd = Math.min(nd, hyp(d.x - qb.x, d.y - qb.y));
      if (nd < SCR_AWAY_PRESS || SIDE - Math.abs(qb.x) < SCR_AWAY_ROOM || t - P.scrambleT > SCR_AWAY_TIME) return throwAway(W);
    }
  }
  if (target && qb.y < 0) launch(W, target, menu.get(target));
}

// ---------------------------------------------------------------- the scramble (the trainer's scramble.py)
const QB_SPEED = [6.4, 8.0];
const SCR_WIN = +(G.SCR_WIN || 0.35), SCR_WIN_FROM = 0.6, SCR_WIN_TO = 1.6, SCR_SHARE = 0.04, SCR_BROKEN_HOLD = 1.2, SCR_BROKEN_OPEN = globalThis.SCR_BROKEN_OPEN === undefined ? 1.5 : +globalThis.SCR_BROKEN_OPEN;
const SCR_FEEL = 3.5, SCR_SLIDE_SPEED = 2.0, SCR_SLIDE_MAX = 2.5, SCR_STEP_UP_EDGE = 1.0, SCR_STEP_UP_CLEAR = 2.0, SCR_STEP_UP_REACH = 4.0, SCR_CLIMB_TO = -2.0;
const SCR_ROLL_PACE = 0.85, SCR_SIDELINE_ROOM = 7.0, SCR_DODGE = 1.8, SCR_SEE_BACK = 3.0, SCR_MOVE_ERR = 1.3, SCR_ACROSS_ERR = 1.6, SCR_OFFHAND_ERR = 0.6;
const SCR_RUN_OPEN = 2.0, SCR_RUN_ROAD = +(G.SCR_RUN_ROAD || -0.1);           // a QB runs when he beats everyone to the line by this much
const SCR_BLIND_FEEL = +(G.SCR_BLIND_FEEL || 1.8), SCR_VIEW_COS = +(G.SCR_VIEW_COS || -0.25);   // (he feels a man within ~105 deg of his eyes)
const SCR_LOOK_BACK = 0.7, SCR_FAR_PEN = 1.5, SCR_FAR_ERR = 1.35, SCR_FEEL_FAR = +(G.SCR_FEEL_FAR || 3.6), SACK_REACH = +(G.SACK_REACH || 1.9);            // the far side on the move: a late look, a worse read, a worse ball
const SCR_AWAY_PRESS = globalThis.SCR_AWAY_PRESS === undefined ? 3.0 : +globalThis.SCR_AWAY_PRESS, SCR_AWAY_ROOM = 3.5, SCR_AWAY_TIME = globalThis.SCR_AWAY_TIME === undefined ? 0.6 : +globalThis.SCR_AWAY_TIME;        // outside the box he throws it away: a man on him, no room, or too long
const SCR_TUCK_CLEAR = 2.0, SCR_TUCK_REACH = 5.0, SCR_TUCK_OPEN = globalThis.SCR_TUCK_OPEN === undefined ? 0.0 : +globalThis.SCR_TUCK_OPEN, SCR_TUCK_WAIT_FAST = 0.3, SCR_TUCK_WAIT_SLOW = globalThis.SCR_TUCK_WAIT_SLOW === undefined ? 0.7 : +globalThis.SCR_TUCK_WAIT_SLOW, SCR_DEEP_Y = 12;
// how much time he has in hand running a heading until a yard past the line: the smallest (a defender's arrival - his)
function beatsToLine(W, qb, a) {
  const hx = Math.sin(a), hy = Math.cos(a), V = qb.vmax * 0.95;
  if (hy < 0.3) return -9;
  const kEnd = Math.max(0.2, (1 - qb.y) / (hy * V));
  let margin = 9;
  for (let k = 0.2; k <= kEnd + 1e-6; k += 0.2) {
    const px = qb.x + hx * V * k, py = qb.y + hy * V * k;
    for (const d of W.defs) {
      if (d.down) continue;
      const react = d.engs.length ? 0.8 : d.eyes === 'man' || (d.deep && d.y > 10) ? 0.55 : 0.15;   // (a blocked man has to get off his block first)     // (a man running with a receiver has his back to the QB)
      margin = Math.min(margin, react + Math.max(0, hyp(d.x - px, d.y - py) - 1.0) / (d.vmax * 0.95) - k);
    }
  }
  return margin;
}
// how far the nearest defender is from the first `reach` yd of a heading from a point
function clearAlong(W, from, hx, hy, reach) {
  let m = 1e6;
  for (const d of W.defs) { if (d.down) continue; const rx = d.x - from.x, ry = d.y - from.y, a = clamp(rx * hx + ry * hy, 0, reach); m = Math.min(m, hyp(rx - a * hx, ry - a * hy)); }
  return m;
}
// what the QB feels: a rusher in front of or beside where his eyes are (his read, else downfield), or one right on him;
// a man coming from his blind side he does not feel until he is there - that is where sacks come from
function qbSees(W, d) {
  const qb = W.qb, look = W.pass.lookingAt, dx = d.x - qb.x, dy = d.y - qb.y, dd = Math.max(hyp(dx, dy), 0.1);
  if (dd < SCR_BLIND_FEEL || W.pass.scramble) return true;
  let vx = 0, vy = 1;
  if (look) { const lx = look.x - qb.x, ly = look.y - qb.y, ll = Math.max(hyp(lx, ly), 0.1); vx = lx / ll; vy = ly / ll; }
  return (dx * vx + dy * vy) / dd > SCR_VIEW_COS;
}
const QB_DROP_A = globalThis.QB_DROP_A === undefined ? 10 : +globalThis.QB_DROP_A, SCR_EASY = QBG('SCR_EASY', 6.0);
const BOOT_FLUSH = globalThis.BOOT_FLUSH || 3.0, BOOT_ERR = 0.35, SCR_RESET = 0.15, MOVE_CAP = 2.6;
function qbFeet(W) {
  const qb = W.qb, P = W.pass, t = W.t;
  let near = null, nd = 99;                                // the nearest free man past the line that he feels
  // (a rusher coming at a blocker who is set in front of him is not a free man: the pocket is doing its job)
  const pickedUp = (d) => W.pocket && d.wonAt === undefined && W.blockers.some((b) => b.assign === d.id && !b.engs.length && hyp(b.x - d.x, b.y - d.y) < 2.6 && hyp(b.x - qb.x, b.y - qb.y) < hyp(d.x - qb.x, d.y - qb.y));
  const fresh = (d) => pickedUp(d) || (QB_FEEL && d.freeAt !== undefined && t - d.freeAt < (P.feel || 0.22) * QB_FEEL);      // (just come free: he has not felt him yet)
  const biting = (d) => fresh(d) || (d.biteT !== undefined && t - d.biteT < 0.2);      // (a man going for the faking back: the QB has his back to it)
  for (const d of W.defs) { if (d.engs.length || d.down || d.y > 0.5 || biting(d) || !qbSees(W, d)) continue; const dd = hyp(d.x - qb.x, d.y - qb.y); if (dd < nd) { nd = dd; near = d; } }
  // (the pocket in his lap: a blocked rusher driven to within POCKET_FEEL of him is pressure too)
  if (RUSH_EACH) for (const d of W.defs) { if (!d.engs.length || d.down || !isRusher(d)) continue; const dd = hyp(d.x - qb.x, d.y - qb.y); if (dd < POCKET_FEEL && dd + (QB_PRESSURE - POCKET_FEEL) < nd) { nd = dd + (QB_PRESSURE - POCKET_FEEL); near = d; } }
  // ESCAPE: the pocket breaks. Step up when the pressure is off the edge and the middle is clear, else roll away from it
  let closing = false;
  for (const d of W.defs) {
    if (d.engs.length || d.down || d.y > 0.5 || biting(d) || !qbSees(W, d)) continue;
    const dx = qb.x - d.x, dy = qb.y - d.y, dd = Math.max(hyp(dx, dy), 0.1);
    if (dd < SCR_FEEL_FAR && (d.vx * dx + d.vy * dy) / dd > 3.0) closing = true;
  }
  // A BOOTLEG is a called rollout: he fakes, turns his back and runs his path to the edge. That is not a broken
  // pocket. While he is on that path only a man actually on him (inside BOOT_FLUSH) makes it one.
  qb.engA = 0;
  const booting = P.boot && qb.drop.i < qb.drop.pts.length;
  // (During a run fake his back is to the line: he feels nothing until he has turned round, PA_TURN. And under centre
  // he is within three yards of the line the whole time, so on a bootleg a lineman still standing on the line is not
  // a man on him: it takes one who is through. He used to give the play up at 0.65 s against any heavy front.)
  const feelR = QB_PRESSURE * (W.scrS ? W.scrS.feel : 1);
  if (!P.scramble && !W.human && ((near && (booting ? (nd < 1.6 || (nd < BOOT_FLUSH && near.y < -0.6 && !near.engs.length && (near.wonAt !== undefined || !near.everBlocked))) : (nd < feelR || closing)) && t > (W.playAction ? PA_TURN : 0.6)) || P.forceScramble)) {
    P.scramble = true; P.scrambleT = t; P.forced = !(near && (nd < feelR || closing));      // (forced: nobody made him, nobody was open)
    if (near && nd < QB_PRESSURE) {
      const dx = qb.x - near.x;
      P.mode = Math.abs(dx) > SCR_STEP_UP_EDGE && clearAlong(W, qb, 0, 1, SCR_STEP_UP_REACH) >= SCR_STEP_UP_CLEAR ? 'up' : 'roll';
      P.side = Math.abs(dx) < 0.5 ? 1 : Math.sign(dx);
    } else {
      const room = (s) => clearAlong(W, qb, s * 0.995, 0.1, 6) + 0.15 * (s > 0 ? SIDE - qb.x : qb.x + SIDE);
      P.mode = 'roll'; P.side = room(1) >= room(-1) ? 1 : -1;
    }
    W.events.push({ t, kind: 'scramble', mode: P.mode, side: P.side });
    scrambleDrill(W);
  }
  if (P.scramble && !P.tucked) {
    // THE ESCAPE: he looks at the ways out (from climbing straight up to drifting a little back, either side) and takes
    // the one nobody can cut off soonest, liking the ones that get him outside the box, and commits to it for a moment
    if (!P.esc || t - P.esc.t > 0.35) {
      let best = null, bs = -1e9;
      for (const deg of [-110, -80, -55, -30, 0, 30, 55, 80, 110]) {
        const a = deg * Math.PI / 180, hx = Math.sin(a), hy = Math.cos(a), V = qb.vmax * 0.95;
        let margin = 9;
        for (const k of [0.3, 0.6, 0.9, 1.2]) {
          const px = qb.x + hx * V * k, py = qb.y + hy * V * k;
          if (Math.abs(px) > SIDE - 1) { margin = Math.min(margin, -1); continue; }
          for (const d of W.defs) {
            if (d.down || (d.engs.length && hyp(d.x - qb.x, d.y - qb.y) > 2.5)) continue;
            const arr = 0.15 + Math.max(0, hyp(d.x + d.vx * 0.15 - px, d.y + d.vy * 0.15 - py) - 1.0) / (d.vmax * 0.95);
            margin = Math.min(margin, arr - k);
          }
        }
        const out = Math.abs(qb.x + hx * 4) > W.boxHalf ? 0.25 : 0, up = py0(hy);
        const sc = margin + out + up + (P.esc && Math.abs(deg - P.esc.deg) < 30 ? 0.1 : 0);
        if (sc > bs) { bs = sc; best = { deg, hx, hy }; }
      }
      P.esc = { t, deg: best.deg, hx: best.hx, hy: best.hy };
      if (Math.abs(best.hx) > 0.3) P.side = Math.sign(best.hx);
      P.mode = Math.abs(best.deg) < 20 ? 'up' : 'roll';
    }
    function py0(hy) { return hy > 0.5 && qb.y > -2 ? -0.3 : hy < -0.2 ? -0.2 : 0; }     // (not up into the line; not back)
    const room = P.side > 0 ? SIDE - qb.x : qb.x + SIDE;
    let hx = P.esc.hx, hy = P.esc.hy;
    if (room < SCR_SIDELINE_ROOM && Math.sign(hx) === P.side) { hx = 0.3 * P.side; hy = 1; }       // the sideline: turn up it
    // (he is a passer until he tucks it: he does not run up to the line, and with nobody near him he does not sprint
    // either. He drifts, buying time for the men working back to him.)
    if (hy > 0 && qb.y > -1.8) hy = 0;
    let free = 99; for (const d of W.defs) if (!d.engs.length && !d.down) free = Math.min(free, hyp(d.x - qb.x, d.y - qb.y));
    const pace = 0.95 * (free > SCR_EASY ? 0.55 + 0.45 * clamp((SCR_EASY + 3 - free) / 3, 0, 1) : 1);
    const hl = Math.max(hyp(hx, hy), 0.05);
    qb.wantV = [hx / hl * qb.vmax * pace, hy / hl * qb.vmax * pace];
    if (t - P.scrambleT < QB_BURST_T) qb.engA = QB_BURST_A;          // (the first step out of the pocket is the quickest thing he does)
    return;
  }
  if (P.scramble) {
    const s = P.side, sp = qb.vmax;
    let v;
    if (P.mode === 'up' && qb.y >= SCR_CLIMB_TO && t - P.scrambleT > 0.8) P.mode = 'roll';
    if (P.mode === 'up') v = [0, qb.y < SCR_CLIMB_TO ? 0.6 * sp : 0];
    else {
      const room = s > 0 ? SIDE - qb.x : qb.x + SIDE;
      const h = room > SCR_SIDELINE_ROOM ? [s, 0.1] : [0.3 * s, 1], hl = hyp(h[0], h[1]);
      v = [h[0] / hl * SCR_ROLL_PACE * sp, h[1] / hl * SCR_ROLL_PACE * sp];
    }
    // a man right in front of him: he dodges away from him (never far backwards)
    if (near && nd < SCR_DODGE && (near.x - qb.x) * v[0] + (near.y - qb.y) * v[1] > 0) {
      const ax = qb.x - near.x, ay = Math.max(qb.y - near.y, -0.3), al = Math.max(hyp(ax, ay), 0.1);
      v = [ax / al * sp * 0.9, ay / al * sp * 0.9];
    }
    qb.wantV = v;
    return;
  }
  // (his drop is footwork he has done ten thousand times: he gets through it, and through the turn out of a fake,
  // far quicker than he changes direction when he is improvising. At his scrambling quickness a bootleg QB was
  // still standing at the mesh at 1.5 s.)
  if (qb.drop.i < qb.drop.pts.length) { qb.wantV = followPath(qb, qb.drop, 6.2, true); qb.engA = QB_DROP_A; return; }
  // POCKET: a rusher he feels makes him slide away, up or sideways, never back, a couple of yards at most
  if (!P.set) P.set = { x: qb.x, y: qb.y };
  if (near && nd < SCR_FEEL && hyp(qb.x - P.set.x, qb.y - P.set.y) < SCR_SLIDE_MAX) {
    let ax = qb.x - near.x, ay = Math.max(qb.y - near.y, 0);
    if (hyp(ax, ay) < 0.2) { ax = qb.x >= near.x ? 1 : -1; ay = 0; }
    const al = hyp(ax, ay);
    qb.wantV = [ax / al * SCR_SLIDE_SPEED, ay / al * SCR_SLIDE_SPEED];
  } else {
    // POCKET PRESENCE: nobody is free, but the pocket is closing: he climbs away from an end coming round, and slides
    // off a tackle being walked into him, a step at a time, staying inside the cup
    qb.wantV = [0, 0];
    if (QB_PRESENCE && hyp(qb.x - P.set.x, qb.y - P.set.y) < SCR_SLIDE_MAX) {
      let cl = null, cd = QB_PRESENCE;
      for (const d of W.defs) { if (!d.engs.length || !isRusher(d) || d.down) continue; const dd = hyp(d.x - qb.x, d.y - qb.y); if (dd < cd) { cd = dd; cl = d; } }
      if (cl) { let ax = qb.x - cl.x, ay = cl.pocketEdge ? 1 : Math.max(qb.y - cl.y, 0); if (cl.pocketEdge) ax *= 0.3; const al = Math.max(hyp(ax, ay), 0.1); qb.wantV = [ax / al * SCR_SLIDE_SPEED * 0.8, ay / al * SCR_SLIDE_SPEED * 0.8]; }
    }
  }
}
// THE SCRAMBLE DRILL. When the QB leaves the pocket the called routes are over and every receiver plays by the same
// few rules, the ones every team teaches, so that he always has a man at each depth on the side he is moving to:
//   1. GO WITH HIM. Everyone works to the side he is rolling to. If he turns back the other way, so do they.
//   2. DEEP STAYS DEEP. The deepest man on his side keeps going, toward that corner: he takes the top off it.
//      (`deep`). The deepest man on the far side comes across the field deep, to his side's hash (`post`).
//   3. LONG COMES BACK. A man 7 yards or more down the field on his side comes back toward the QB and the
//      sideline: the easiest throw there is on the run (`comeback`).
//   4. SHORT GOES LONG. The second short man on his side turns up the field (`up`): nobody waits beside a team-mate.
//   5. THE FLAT RUNS WITH HIM. The short man nearest his sideline runs with him toward it, a few yards past the
//      line and in front of him, where he can flip it without stopping (`flat`). A back who is out does the same
//      a yard past the line (`leak`).
//   6. THE FAR SIDE CROSSES. Everyone else on the side he is leaving comes across the field after him, one
//      deeper, one shallower (`cross`).
//   7. FIND GRASS, AND STAY OUT OF EACH OTHER'S. Within his rule each man goes to the emptiest ground he can reach
//      that the QB can see, five yards from any other receiver's, and keeps adjusting until the ball is thrown.
// Nobody blocks while he is still a passer. They block when he tucks it and runs.
// (Before: one set of points drawn at the moment he left, a stop at the end of them, and a QB who tucked the ball
// three tenths of a second later, which made blockers of them all.)
const DRILL_EVERY = QBG('DRILL_EVERY', 0.3), DRILL_SPACE = QBG('DRILL_SPACE', 5.0);
function scrambleDrill(W) {
  const qb = W.qb, P = W.pass, s = P.side || 1;
  const men = W.off.filter((p) => p !== qb && released(W, p));
  const on = (p) => (p.x - qb.x) * s > -3;
  const isBack = (p) => (p.role === 'RB' || p.role === 'FB') && p.y < 1.5;
  for (const p of men) { p.drill = null; if (p.route && p.route.window && !p.wasWindow) p.wasWindow = p.route.window; }
  men.filter((p) => on(p) && p.y >= SCR_DEEP_Y).sort((a, b) => b.y - a.y).forEach((p, i) => { p.drill = i === 0 ? 'deep' : 'comeback'; });
  men.filter((p) => !on(p) && p.y >= SCR_DEEP_Y).sort((a, b) => b.y - a.y).forEach((p, i) => { p.drill = i === 0 ? 'post' : 'cross'; p.drillY = 14; });
  for (const p of men) if (!p.drill && isBack(p)) p.drill = 'leak';
  const side = (a, b) => (b.x - a.x) * s;                    // nearest his sideline first
  men.filter((p) => !p.drill && on(p) && p.y >= 7).sort(side).forEach((p, i) => { p.drill = i === 0 ? 'comeback' : 'up'; });
  men.filter((p) => !p.drill && on(p)).sort(side).forEach((p, i) => { p.drill = i === 0 ? 'flat' : 'up'; });
  // (somebody on his side always goes long)
  const mine = men.filter(on);
  if (mine.length > 1 && !mine.some((p) => p.drill === 'deep' || p.drill === 'up')) mine.filter((p) => p.drill !== 'leak').sort((a, b) => b.y - a.y)[0].drill = 'up';
  men.filter((p) => !p.drill).sort((a, b) => b.y - a.y).forEach((p, i) => { p.drill = 'cross'; p.drillY = i === 0 ? 11 : 6; });
  P.drillSide = s;
  drillSpots(W);
}
function drillSpots(W) {
  const qb = W.qb, P = W.pass, s = P.side || 1, t = W.t;
  if (P.drillSide !== s) return scrambleDrill(W);            // he has turned back: everyone works back with him
  P.drillT = t;
  const cl = (x) => clamp(x, -SIDE + 2.5, SIDE - 2.5);
  const order = { deep: 0, post: 1, comeback: 2, cross: 3, up: 4, flat: 5, leak: 6 }, spots = [];
  const men = W.off.filter((p) => p !== qb && p.drill && released(W, p)).sort((a, b) => order[a.drill] - order[b.drill]);
  for (const p of men) {
    const u = (p.x - qb.x) * s;                              // how far ahead of him, toward the side he is going
    let nx, ny, cont = false;
    switch (p.drill) {
      case 'deep': nx = cl(p.x + s * 5); ny = Math.max(p.y + 9, 20); cont = true; break;
      case 'post': nx = cl(qb.x + s * 6); ny = Math.max(p.y + 9, 20); cont = true; break;
      case 'up': nx = cl(p.x + s * 1.5); ny = p.y + 10; cont = true; break;
      case 'comeback': nx = cl(qb.x + s * clamp(u + 3, 6, 19)); ny = clamp(p.y - 4, 8, 14); break;
      case 'flat': nx = cl(qb.x + s * clamp(u + 4, 8, 17)); ny = clamp(p.y, 3, 6); break;
      case 'leak': nx = cl(qb.x + s * clamp(u + 4, 5, 10)); ny = 1.5; break;
      default: nx = cl(qb.x + s * Math.min(u + 8, 7)); ny = clamp(p.y, (p.drillY || 8) - 2, (p.drillY || 8) + 3);
    }
    // the emptiest ground near it that he can get to and the QB can see
    let bx = nx, by = ny, bs = -1e9;
    for (const ox of cont ? [-3, 0, 3] : [-4, -2, 0, 2, 4]) for (const oy of cont || p.drill === 'leak' ? [0] : [-2.5, 0, 2.5]) {
      const cx = cl(nx + ox), cy = Math.max(ny + oy, p.drill === 'leak' ? 1 : 2.5);
      let room = 7;
      for (const d of W.defs) if (!d.down) room = Math.min(room, hyp(d.x + d.vx * 0.4 - cx, d.y + d.vy * 0.4 - cy));
      let sc = room - 0.12 * hyp(ox, oy) - 0.06 * hyp(cx - p.x, cy - p.y);
      if ((cx - qb.x) * s < -4) sc -= 1.5;                   // behind him: he would have to throw back across his body
      for (const q of spots) if (hyp(q.x - cx, q.y - cy) < DRILL_SPACE) sc -= 2.5;
      if (p.drillAt && hyp(p.drillAt.x - cx, p.drillAt.y - cy) < 1.5) sc += 0.6;      // (he does not dither between two spots)
      if (sc > bs) { bs = sc; bx = cx; by = cy; }
    }
    spots.push({ x: bx, y: by });
    if (p.drillAt && hyp(p.drillAt.x - bx, p.drillAt.y - by) < 1.0 && p.route && p.route.name === 'scramble') continue;
    p.drillAt = { x: bx, y: by };
    const pts = [[p.x, p.y], [bx, by]];
    if (cont) pts.push([cl(bx + s * 2), by + 14]);
    p.route = { name: 'scramble', pts: inBoundsPts(pts), finish: cont ? 'continue' : 'terminal', i: 1, window: null };
  }
}

const RUSH_HURRY = globalThis.RUSH_HURRY || 3.0, RUSH_ERR = globalThis.RUSH_ERR === undefined ? 1.0 : globalThis.RUSH_ERR;
// HOW FAR OFF A THROW CAN BE. The spray was so small (a third of a yard at 15 yards for an average passer) that every
// ball was on the man, and the only way a pass fell was a drop or a hand in. THROW_SPRAY widens it, and accuracy
// counts for more of it (ACC_SLOPE): an elite arm misses about half as far as an average one.
// READ_BALL: the receiver runs to where the ball was meant to go until he can read its flight (that share of the way
// there), and only then adjusts to where it is really coming down. So a ball two yards off is a diving try or out of
// reach, and it is the passer's accuracy that decides how often.
// (ACC_SLOPE 0.7 -> 2.0, floor 0.45 -> 0.35, 3 Oct: an elite arm missed a deep ball by 2.0 yd, an average one 2.5)
const ACC_FLOOR = RG('ACC_FLOOR', 0.35), SAFE_MISS = RG('SAFE_MISS', 1);
const THROW_SPRAY = globalThis.THROW_SPRAY || 3.2, ACC_SLOPE = globalThis.ACC_SLOPE || 2.0, ACC_BASE = globalThis.ACC_BASE || 1.05, READ_BALL = globalThis.READ_BALL === undefined ? 0.5 : globalThis.READ_BALL;
function launch(W, p, o) {
  const P = W.pass, qb = W.qb;
  if (globalThis.QB_NOTHROW) return;                       // (pocket.js: he holds the ball, to time the rush)
  // (for the sweep) who had him when the ball went: his man defender, else the zone man who owned him, and the nearest man
  const own = W.defs.find((d) => d.manP === p && d.job === 'man') || W.defs.find((d) => d.owns === p) || null;
  let near = null, nd = 99; for (const d of W.defs) { const dd = hyp(d.x - p.x, d.y - p.y); if (dd < nd) { nd = dd; near = d; } }
  P.cover = own ? own.label : null; P.coverJob = own ? (own.zbox ? own.zbox.k : own.job) : null; P.nearAtThrow = nd; P.nearLabel = near ? near.label : null;
  // the spray: accuracy, distance, the throw, and being on the move
  let move = 1;
  if (P.scramble) {                                        // on the move: his speed, throwing back across his body, rolling left
    const f = clamp(hyp(qb.vx, qb.vy) / qb.vmax, 0, 1), lat = clamp(qb.vx / qb.vmax, -1, 1), toward = Math.sign(o.aim.x - qb.x);
    move = 1 + SCR_MOVE_ERR * f + SCR_ACROSS_ERR * Math.max(0, -Math.sign(lat) * toward) * Math.abs(lat) + SCR_OFFHAND_ERR * Math.max(0, -lat);
  }
  else if (P.boot) move = 1 + BOOT_ERR * clamp(hyp(qb.vx, qb.vy) / qb.vmax, 0, 1);      // a called rollout: he is throwing on the run by design
  if (o.far) move *= SCR_FAR_ERR;
  // a man about to hit him: the ball comes out hurried
  let hurry = 99; for (const d of W.defs) if (!d.engs.length && !d.down) hurry = Math.min(hurry, hyp(d.x - qb.x, d.y - qb.y));
  if (RUSH_EACH) for (const d of W.defs) if (d.engs.length && isRusher(d) && !d.down) hurry = Math.min(hurry, hyp(d.x - qb.x, d.y - qb.y) + 1.2);      // (a blocked man at his feet)
  if (hurry < RUSH_HURRY) { move *= 1 + RUSH_ERR * (1 - hurry / RUSH_HURRY); P.hurried = true; }
  // (an accurate passer loses less of it on the move: 60% of the penalty for an elite arm, all of it for a poor one)
  move = Math.min(MOVE_CAP, 1 + (move - 1) * clamp(1.4 - 0.8 * P.acc, 0.55, 1.1));
  const sigma = (0.25 + 0.022 * o.dist) * Math.max(ACC_FLOOR, ACC_BASE + ACC_SLOPE * (0.65 - P.acc)) * THROW_SPRAY * THROW_ERR[o.k] * move;
  let gx = (W.R() + W.R() + W.R() - 1.5) * 0.9, gy = (W.R() + W.R() + W.R() - 1.5) * 0.9;
  // (THE SAFE SIDE, 3 Oct: a good passer who misses, misses where only his man can get it - away from the defender
  // nearest the spot, not into him. The part of the miss toward that man shrinks with his accuracy.)
  if (SAFE_MISS) {
    let nd = null, best = 99; for (const d of W.defs) { if (d.down || isRusher(d)) continue; const dd = hyp(d.x + d.vx * o.t * 0.5 - o.aim.x, d.y + d.vy * o.t * 0.5 - o.aim.y); if (dd < best) { best = dd; nd = d; } }
    if (nd && best < 6) {
      const nx = nd.x + nd.vx * o.t * 0.5 - o.aim.x, ny = nd.y + nd.vy * o.t * 0.5 - o.aim.y, nl = Math.max(hyp(nx, ny), 0.1), ux = nx / nl, uy = ny / nl;
      const toward = gx * ux + gy * uy, q = SAFE_MISS * clamp((P.acc - 0.4) / 0.6, 0, 1);
      if (toward > 0) { gx -= ux * toward * (1 + q); gy -= uy * toward * (1 + q); }      // (toward him: folded back to his side, all the way for the best)
      else { gx -= ux * toward * q * 0; }
    }
  }
  P.land = { x: o.aim.x + gx * sigma, y: o.aim.y + gy * sigma }; P.aim = { x: o.aim.x, y: o.aim.y };
  P.from = { x: qb.x, y: qb.y }; P.target = p; P.kind = o.k; P.throwT = W.t; P.arriveT = W.t + o.t; P.sep = o.sep; P.jump = !!o.jump; P.spot = o.jump ? 'up for grabs' : o.spot || 'on him'; P.need = { v0: hyp(p.vx, p.vy), vreq: hyp(o.aim.x - p.x, o.aim.y - p.y) / Math.max(o.t, 0.05), vmax: p.vmax, t: o.t };      // (for the tools: what the spot asked of his legs)
  P.pcSeen = o.jump ? (o.pc === undefined ? null : o.pc) : qbValue(W, p, o).pc;       // (what he thought the chances were: for calibration)
  const tipper = o.k !== 1 ? laneBlocked(W, qb, P.land, o.t) : null;
  if (tipper && W.R() < (isRusher(tipper) ? 0.1 : 0.4)) { P.tip = tipper; P.arriveT = W.t + 0.25; P.land = { x: tipper.x, y: tipper.y }; }
  W.phase = 'air'; W.ball.carrier = -1;
  W.events.push({ t: W.t, kind: 'throw', who: p.label, throwType: THROWS[o.k], depth: Math.round(o.aim.y * 10) / 10, sep: Math.round(o.sep * 10) / 10 });
}
function throwAway(W) {
  const qb = W.qb, P = W.pass;
  if (globalThis.QB_NOTHROW) return;
  P.land = { x: Math.sign(qb.x || 1) * 28, y: Math.max(qb.y + 8, 3) }; P.from = { x: qb.x, y: qb.y };
  P.target = null; P.kind = 0; P.throwT = W.t; P.arriveT = W.t + hyp(P.land.x - qb.x, P.land.y - qb.y) / 18; P.away = true;
  W.phase = 'air'; W.ball.carrier = -1;
  W.events.push({ t: W.t, kind: 'throwaway' });
}
// GETTING RID OF IT. A rusher he has watched come free all the way (an unblocked blitzer, not a man who has just
// beaten his block) does not always get the sack: with the man on him the QB throws it at the feet of the nearest
// receiver. An incompletion, not a throw-away: he is still in the pocket. How often is his poise.
const ELUDE_MOVING = RG('ELUDE_MOVING', 0.75), ELUDE_BLIND = RG('ELUDE_BLIND', 0.25), SCR_PATIENCE = RG('SCR_PATIENCE', 0.7), SCR_EARLY_OPEN = RG('SCR_EARLY_OPEN', 1.5), SCR_LATE_OPEN = RG('SCR_LATE_OPEN', 0.4);
const QB_BURST_A = RG('QB_BURST_A', 10), QB_BURST_T = RG('QB_BURST_T', 0.7), QB_ELUDE = RG('QB_ELUDE', 0.3), QB_PRESENCE = RG('QB_PRESENCE', 3.4);
const DUMP = globalThis.DUMP === undefined ? 1 : +globalThis.DUMP, DUMP_SEEN = RG('DUMP_SEEN', 0.45), DUMP_RUN = RG('DUMP_RUN', 0.5);      // (and once he has been out of the pocket half a second he has seen whoever is chasing him)
function dumpIt(W) {
  const qb = W.qb, P = W.pass;
  if (globalThis.QB_NOTHROW) return false;
  const m = W.off.filter((q) => q !== qb && released(W, q) && q.y > qb.y + 1 && hyp(q.x - qb.x, q.y - qb.y) < 25).sort((a, b) => hyp(a.x - qb.x, a.y - qb.y) - hyp(b.x - qb.x, b.y - qb.y))[0];
  if (!m) return false;
  const dx = m.x - qb.x, dy = m.y - qb.y, dl = Math.max(hyp(dx, dy), 0.1);
  P.land = { x: m.x - dx / dl * 1.3, y: m.y - dy / dl * 1.3 }; P.aim = { x: P.land.x, y: P.land.y }; P.from = { x: qb.x, y: qb.y };
  P.target = m; P.kind = 0; P.throwT = W.t; P.arriveT = W.t + Math.max(0.25, dl / 20); P.dump = true; P.sep = 0; P.jump = false;
  W.phase = 'air'; W.ball.carrier = -1;
  W.events.push({ t: W.t, kind: 'throw', who: m.label, throwType: 'dump', depth: Math.round(P.land.y * 10) / 10, sep: 0 });
  return true;
}
function tuck(W, look) {
  const P = W.pass; P.tucked = true; P.tuckT = W.t; P.tuckGain = look ? look.gain : null;
  W.rb = W.qb; W.phase = 'run'; W.handoffT = W.t; W.maxY = W.qb.y; W.ball.carrier = W.qb.id;
  // (he goes where he saw the room, not straight up the field into whatever is there)
  const f = look && look.f, th = f ? f.th1 : 0;
  W.lane = { theta: th, th1: th, s1: f ? f.s1 : 0, th2: f ? f.th2 : th, since: W.t, ey0: f ? f.ey : 0, locked: W.t + 0.3, pts: f ? f.pts : null };
  W.aim = { x: W.qb.x + Math.sin(th) * 6, y: W.qb.y + Math.cos(th) * 6 };
  W.blockers = W.off.filter((p) => p !== W.qb);
  W.events.push({ t: W.t, kind: 'tuck' });
}

// ---------------------------------------------------------------- coverage
// each zone job: a landmark, its depth limit for an underneath man, how far across it reaches, and whether it is deep
function zoneOf(d) {
  const s = Math.sign(d.x0) || 1;
  switch (d.job) {
    case 'flat': return { x: s * Math.max(Math.abs(d.x0) - 5, 10), y: 6, cap: 12, w: 8 };
    case 'hook': return { x: s * 6.5, y: 9, cap: 13, w: 6 };
    case 'lb': return { x: 0, y: 9, cap: 14, w: 5 };
    case 'flat3': return { x: s * 12, y: 6, cap: 13, w: 7 };            // the curl-flat man carries a seam up to 13
    case 'robber': return { x: s * 3, y: 10, cap: 14, w: 6 };
    case 'half': return { x: s * 10.5, y: 17, deep: true, w: 13 };
    case 'third': return { x: s * 16, y: 16, deep: true, w: 9 };
    case 'mid': return { x: 0, y: 16, deep: true, w: 10 };
    default: return null;
  }
}
// WHO THE RUN FAKE FOOLS. It is aimed at the men who play the run: a linebacker bites for most of half a second, a
// safety in the box a little less, a deep safety barely, a corner not at all (he is reading his receiver, and the
// receiver is running a route); a man defender has his eyes on his man. A better cover man bites less. (Everyone used
// to lose the same half second, corners and deep safeties included: two men were open on every play-action snap.)
function paBite(d) {
  const base = d.role === 'CB' ? 0.04 : d.job === 'man' ? 0.18 : d.role === 'LB' ? PA_LB : (d.deep || d.free || d.y0 > 9.5) ? 0.12 : 0.34;
  return base * clamp(1.5 - (d.cvr === undefined ? 0.5 : d.cvr), 0.5, 1.3);
}
function passRead(W, d) {
  // (a man defender whose man is out on a route from the snap goes with him at once: his eyes are on his man, and a
  // fake by somebody else is not his business. Only the man on the back who is faking steps up with him.)
  const late = d.lapse && d.lapse.k === 'late' ? d.lapse.by * (d.job === 'man' && d.manP && MAN_MIRROR ? MAN_LATE : 1) : 0;
  if (d.job === 'man' && d.manP && W.commit !== 'run' && !d.manP.fake && d.manP.pjob === 'ROUTE') return ramp(W.t - d.r0 - late, 0.06, 0.28);
  // pass first for the secondary; play action pulls the backers and safeties a step toward the line
  let t = W.t - d.r0 - late;
  if (W.commit === 'pass') t += 0.08;                                     // sold out for the pass: he is dropping at the snap, and no fake moves him
  else { t -= W.playAction ? paBite(d) : 0; if (W.commit === 'run' && boxMan(d)) t -= SO_RUN_LATE + (W.playAction ? SO_RUN_PA : 0); }
  const q = MATCH && d.cvr !== undefined ? 1.25 - 0.5 * d.cvr : 1;          // (a better cover man reads it sooner)
  return d.role === 'LB' ? ramp(t, 0.25 * q, 0.6 * q) : ramp(t, 0.15 * q, 0.45 * q);
}
// who owns which receiver: underneath and deep men solved separately; each man and each receiver at most once a layer
function solveOwnership(W) {
  const men = W.off.filter((p) => released(W, p));
  const zones = W.defs.filter((d) => zoneOf(d) && !d.gamble && !d.trk);
  for (const d of zones) d.owns = null;
  for (const deep of [false, true]) {
    const pairs = [];
    for (const d of zones) {
      const z = zoneOf(d); if (!!z.deep !== deep) continue;
      for (const m of men) {
        const px = m.x + m.vx * 0.5, py = m.y + m.vy * 0.5;
        if (deep ? py < 9 : py > z.cap + 3) continue;
        const across = Math.abs(px - z.x);
        if (across > z.w + (deep ? 2 : 1)) continue;
        const threat = deep ? -0.25 * py : 0;                             // deep men care most about the deepest
        pairs.push({ d, m, c: hyp(px - d.x, py - d.y) * 0.5 + across * 0.6 + threat - (d.ownsLast === m.id ? 1.2 : 0) });
      }
    }
    pairs.sort((a, z) => a.c - z.c);
    const dUsed = new Set(), mUsed = new Set();
    for (const pr of pairs) { if (dUsed.has(pr.d.id) || mUsed.has(pr.m.id)) continue; pr.d.owns = pr.m; dUsed.add(pr.d.id); mUsed.add(pr.m.id); }
  }
  for (const d of zones) d.ownsLast = d.owns ? d.owns.id : -1;
}
function coverTarget(W, d) {
  const qb = W.qb, t = W.t;
  if (d.gamble) {                                          // he has jumped this man: blanket him, a step over and inside
    const m = d.gamble, ah = routeAhead(m, 0.3), px = ah.x * 0.6 + (m.x + m.vx * 0.3) * 0.4, py = ah.y * 0.6 + (m.y + m.vy * 0.3) * 0.4, inside = -Math.sign(m.x || 1);
    return { x: px + inside * 0.6, y: py + 0.6, sp: 1, eyes: 'man' };
  }
  if (d.job === 'man' && d.manP) {
    // the trainer's man (man.py man_target): while his man goes upfield, 1.5 yd deeper than where he will be in 0.5 s and a
    // yard inside (he bails at speed, over the top); when he breaks, to his hip half a yard over, 0.3 s ahead; never
    // downhill toward a man still short of him in his stem
    const m = d.manP, inside = Math.sign(qb.x - m.x) || 1;
    if (!released(W, m) && m.pjob !== 'ROUTE') return { x: m.x, y: Math.max(m.y + 4, 3), sp: 0.6, eyes: 'man' };   // his man stays in: sit on him
    if (MAN_MIRROR && MATCH) {
      const sn = manSees(W, d, m), vertical = sn.vy > MAN_VERT;
      let x = sn.x + inside * (vertical ? MAN_IN : 0.6), y = sn.y + 0.4;
      if (vertical) {
        // (how far over the top: nobody behind a safety; a backer cannot trail a faster man; no help; a cushion call)
        let C = 0;
        if (d.role === 'S' && SAFETY_LAST) C = TOP_MAN;
        // (a backer on a faster man plays him from on top: he cannot trail him. Unless there is a safety over the top
        // of that man: two deep, or one in the middle and his man inside. Then he plays him tight and underneath,
        // and the deep ball is the safety's.)
        else if (SAFETY_LAST && d.vmax < m.vmax * 0.93 + 0.3 && !(SLOW_HELP && helpOver(W, m))) C = TOP_SLOW;
        if (d.noHelp && TOP_NOHELP) C = Math.max(C, d.topC || TOP_NOHELP);
        if (d.cush) C = Math.max(C, TOP_MAN + CUSH_TOP);
        const close = Math.max(0, sn.vy - Math.max(d.vy, 0));
        y = C ? onTop(d, sn, C) : sn.y + MAN_OVER + close * close / (2 * d.amax * 0.85);
      } else if (d.cush) y = Math.max(y, onTop(d, sn, TOP_MAN + CUSH_TOP));
      // (a back still behind the line: he comes down to meet him, not into the backfield after him)
      if (sn.y < 1.0) y = Math.max(y, Math.min(d.y, 2.5));
      // (a man playing from on top has his man in front of him and the QB beyond him: his eyes are on his man's hips,
      // but he sees the ball come out sooner than a man running beside or behind his receiver, who has his back to
      // it. Not as soon as a zone man who is staring at the QB: MAN_TOP_REACT.)
      d.topSees = !!(MAN_EYES && !d.cush && d.y > m.y + MAN_EYES && (d.noHelp || d.role === 'S' || d.vmax < m.vmax * 0.93 + 0.3));
      return { x, y, sp: 1, eyes: 'man', v: [sn.vx, sn.vy], wait: (vertical || t < 0.8) && sn.y < d.y };
    }
    // (how much of the route he sees coming is his coverage against the receiver's craft: `seeAhead`. A man who only
    // plays what he sees is a step past every break.)
    const a5 = MATCH ? seeAhead(d, m, 0.5) : { x: m.x + m.vx * 0.5, y: m.y + m.vy * 0.5 }, a3 = MATCH ? seeAhead(d, m, 0.3) : { x: m.x + m.vx * 0.3, y: m.y + m.vy * 0.3 };
    const vertical = MATCH ? (a5.y - m.y) / 0.5 > 1.0 && m.vy > 0.3 : m.vy > 1.0;
    let x = vertical ? a5.x + inside : a3.x + inside;
    let y = vertical ? a5.y + 1.5 : a3.y + 0.5;
    // (a safety has nobody behind him: he gives ground a second ahead of his man and stays 3 yd over him)
    if (d.role === 'S' && vertical && SAFETY_LAST) y = Math.max(y, onTop(d, m, TOP_MAN));
    // (a backer on a man who is faster than he is cannot trail him: he plays him from on top as well)
    else if (vertical && SAFETY_LAST && d.vmax < m.vmax * 0.93 + 0.3) y = Math.max(y, onTop(d, m, TOP_SLOW));
    if (d.noHelp && vertical && TOP_NOHELP) y = Math.max(y, onTop(d, m, TOP_NOHELP));
    if (m.y < d.y && (vertical || t < 0.8)) y = Math.max(y, d.y);
    if (d.cush) y = Math.max(y, onTop(d, m, TOP_MAN + CUSH_TOP));          // off and over him: nothing gets behind, the short ball is his
    return { x, y, sp: 1, eyes: 'man' };
  }
  const z = zoneOf(d);
  if (!z) return null;
  const s = Math.sign(d.x0) || 1;
  // the man-free middle safety: at least 14 deep and 6 past the deepest route
  if (d.free) {                                             // the free safety caps the deepest route: 6 yd deeper, 60% of the way to him
    const fs = d.freeSide || 0;                             // (two free safeties: each has his half)
    let deepest = null; for (const m of W.off) if (released(W, m) && m.y > 0 && (!fs || m.x * fs > -3) && (!deepest || m.y + m.vy * 0.3 > deepest.y + deepest.vy * 0.3)) deepest = m;
    let dx = fs ? clamp(deepest ? deepest.x * 0.75 + fs * 2 : fs * 9.5, fs < 0 ? -20 : 1, fs < 0 ? -1 : 20) : (deepest ? clamp(deepest.x * 0.6, -10, 10) : 0);
    if (FREE_MID) {
      // He plays between the deep threats, not on one of them: the middle of the men running deep in his part of the
      // field (a lone free safety between the hashes, a halves safety between his seam and his sideline). Shading
      // all the way to one seam had him sprinting sideways when the ball went to the other.
      const deepMen = W.off.filter((m) => m !== qb && released(W, m) && m.vy > 2.5 && m.y > 2 && (!fs || m.x * fs > -3));
      if (deepMen.length) {
        const mid = deepMen.reduce((a, m) => a + m.x, 0) / deepMen.length;
        dx = fs ? clamp(mid, fs < 0 ? -16 : 2, fs < 0 ? -2 : 16) : clamp(mid, -5, 5);
        // TWO DEEP: THE INSIDE VERTICAL FIRST. With the corners in man on the outside receivers, the man running up the
        // middle of the field has nobody over him but the two safeties, and a linebacker cannot run with him. Each
        // safety plays between the two innermost men running deep in his half, shaded to the inner one (where he will
        // be in half a second: a bender is coming inside). Averaging in the wide receivers' go routes pulled both
        // safeties out to the numbers and left the middle of the field to a slot receiver on a linebacker every snap.
        // He cannot have all of them (three verticals in one half is one too many), so he has to choose, and he does
        // not choose the same way every snap (`d.lean`, drawn for the play): some snaps he sits on the inside man, some
        // he stays over the top of the wide receiver, most he is somewhere between. The QB has to find out which.
        if (fs && HALVES_INSIDE) {
          const ins = deepMen.map((m) => m.x + m.vx * 0.5).sort((p, q) => Math.abs(p) - Math.abs(q));
          const k = d.lean === undefined ? 0.5 : d.lean;
          let x = ins.length > 1 ? 0.6 * ins[0] + 0.4 * ins[1] : ins[0];
          // (leverage on all of them, shaded in or out a little by the snap)
          if (LEVERAGE && deepMen.length > 1) { const top = Math.max(...deepMen.map((m) => m.y)) + 4; x = deepLeverage(W, d, deepMen.map((m) => ({ x: m.x + m.vx * 1.2, y: m.y + m.vy * 1.2 })), fs < 0 ? -22 : 1, fs < 0 ? -1 : 22, Math.max(d.y, top)) - fs * (k - 0.5) * 4; dx = clamp(x, fs < 0 ? -16 : 1.5, fs < 0 ? -1.5 : 16); }
          else dx = clamp(mid + (x - mid) * k, fs < 0 ? -16 : 1.5, fs < 0 ? -1.5 : 16);
        }
      } else dx = fs ? fs * 9.5 : 0;
    }
    const dy = Math.max(13, deepest ? onTop(d, deepest, TOP_FREE + (d.cush ? CUSH_TOP : 0)) : 0);
    return { x: dx, y: dy, sp: 1, eyes: 'qb' };
  }
  const m = d.owns;
  if (!m && W.pass.scramble && t - W.pass.scrambleT > 0.15) {
    if (d.role === 'LB' || d.job === 'hook' || d.job === 'lb') return { x: qb.x, y: Math.max(qb.y + 5, 3), sp: 0.8, eyes: 'qb' };
    return { x: d.x, y: d.y, sp: 0.3, eyes: 'qb' };
  }
  if (!m) {
    // nobody in his zone: sit at the landmark, shaded to where the QB is looking
    let lx = z.x, ly = z.y;
    const look = W.pass.lookingAt;
    if (look) { lx += clamp(look.x - lx, -3, 3) * 0.4; }
    if (z.deep) { let top = 0; for (const q of W.off) if (released(W, q) && Math.abs(q.x - z.x) < z.w + 3) top = Math.max(top, q.y); ly = Math.max(ly, top + 3); }
    return { x: lx, y: ly, sp: 0.85, eyes: 'qb' };
  }
  const px = m.x + m.vx * 0.4, py = m.y + m.vy * 0.4, inside = Math.sign(qb.x - m.x) || -s;
  if (z.deep) return { x: clamp(px + inside * 1.0, z.x - z.w, z.x + z.w), y: Math.max(onTop(d, m, TOP_ZONE), z.y - 5), sp: 0.95, eyes: 'qb' };   // over the top
  // underneath: under and inside him, no deeper than his depth limit (then the deep man has him)
  // (a man still running upfield toward him is met at depth, not gone down to: a robber who stepped down under a
  // seam at 3 yd was run by and spent the play chasing it)
  let uy = Math.min(py - 0.8, z.cap);
  if (ZONE_HOLD && m.vy > 2.5 && m.y < d.y) uy = Math.max(uy, Math.min(d.y, z.y));
  return { x: px + inside * 1.0, y: uy, sp: 0.9, eyes: 'qb' };
}
// ---------------------------------------------------------------- coverage sense: never leave a man with room
// The back's "who gets there first", turned around. Where could the QB complete a ball right now? For every man on a
// route: where his route puts him 0.5, 0.9 and 1.3 s from now (the catch points), and whether any defender could get
// there in time (a quarter second to react, then full speed). A point nobody can contest is ROOM; a deeper point, and the
// man the QB is looking at, count for more. Each coverage man weighs a few places to be: his assignment (the coverage
// lab's spot, or his man's), and closing spots on the men near him (under and inside in zone; on the hip and over the top
// in man), by the room the whole defence would give up if he went there, plus what it costs to leave his assignment
// (a deep man most of all). He commits like every other defender: a better spot has to be clearly better to move him.
const CS_TAUS = [0.5, 0.9, 1.3, 1.8], CS_REACT = +(G.CS_REACT || 0.4), CS_REACH = 1.0, CS_SOFT = 0.22, CS_STEP = 0.4, CS_W = +(G.CS_W || 2.5);   // (the QB's own read: 0.4 s to react)
const CS_DISC = { zone: 0.22, deep: 0.55, man: 0.3 }, CS_MARGIN = 0.25, CS_DWELL = 0.3, CS_SHORT = +(G.CS_SHORT || 1.6);
function senseBase(W, d, t) {
  if (d.trk && !(W.pass.scramble && t - W.pass.scrambleT > 0.15)) return zoneSpot(W, d, t + CS_STEP);
  const g = coverTarget(W, d);
  return g ? { x: g.x, y: g.y } : { x: d.x, y: d.y };
}
function coverSense(W) {
  const t = W.t, P = W.pass, qb = W.qb;
  if (t < 0.45) return;
  const recs = [];
  for (const m of W.off) {
    if (m === qb || !released(W, m)) continue;
    const pts = CS_TAUS.map((tau) => routeAhead(m, tau));
    recs.push({ m, pts, w: (P.lookingAt === m ? 1.5 : 1) * (W.pass.scramble && P.side && (m.x - qb.x) * P.side < -3 ? 0.5 : 1) });
  }
  if (!recs.length) return;
  const cov = W.defs.filter((d) => !d.down && !d.engs.length && !isRusher(d) && !(d.job === 'blitz'));
  const pos = new Map(cov.map((d) => [d, { x: d.x + d.vx * 0.3, y: d.y + d.vy * 0.3 }]));
  const room = () => {
    let sum = 0;
    for (const r of recs) {
      let worst = 0;
      for (let k = 0; k < CS_TAUS.length; k++) {
        const pt = r.pts[k], tau = CS_TAUS[k];
        let margin = -9;
        for (const d of cov) { const q = pos.get(d), a = CS_REACT + Math.max(0, hyp(q.x - pt.x, q.y - pt.y) - CS_REACH) / (d.vmax * 0.95); margin = Math.max(margin, tau - a); }
        const open = 1 / (1 + Math.exp(margin / CS_SOFT));
        worst = Math.max(worst, open * (CS_SHORT + 0.08 * Math.max(0, pt.y)));          // (a short completion is a completion too)
      }
      sum += r.w * worst;
    }
    return CS_W * sum;
  };
  for (const d of cov) {
    // (a man defender keeps the trainer's man rule, which already stays on him: closing on his hip only gave up deep balls)
    if (passRead(W, d) < 0.9 || d === W.spy || d.job === 'man' || d.free) { d.cs = null; continue; }      // (a free safety does not come down for a short man)
    const base = senseBase(W, d, t), man = d.job === 'man' && d.manP, deep = !man && (d.deep || d.y > 11);
    const disc = man ? CS_DISC.man : deep ? CS_DISC.deep : CS_DISC.zone;
    const cands = [{ k: 'base', c: base }];
    for (const r of recs) {
      if (man && r.m !== d.manP) continue;
      if (!man && hyp(r.m.x - d.x, r.m.y - d.y) > 12) continue;
      const inside = Math.sign(qb.x - r.m.x) || 1;
      for (const k of [0, 1]) {
        const pt = r.pts[k];
        // man: he only closes (to the hip) when his man has real room on a route that stays short (he reads it, as the
        // trainer's man reads hips); otherwise the trainer's man rule (on top while he goes vertical, on the hip at the break)
        if (man) { if (routeAhead(r.m, 3.0).y < 12 && hyp(r.m.x - d.x, r.m.y - d.y) > 3.5) cands.push({ k: 'hip', c: { x: pt.x + inside * 0.6, y: pt.y + 0.4 } }); }
        else if (deep) cands.push({ k: 'over', c: { x: pt.x + inside * 0.5, y: Math.max(pt.y + 2.0, base.y - 1) } });
        else {
          // under and inside him. But a man still running up the field at him is met at depth and carried, not gone
          // down to: a hook defender who stepped down to a seam at 2 yd was run by and never got back under it.
          // (and nobody leaves his drop for a back who is still behind the line: he rallies to that ball once it is thrown)
          if (ZONE_HOLD && pt.y < 1.0 && !(d.zbox && /flat/.test(d.zbox.k)) && d.job !== 'flat' && d.job !== 'flat3') continue;
          const stem = ZONE_HOLD && r.m.vy > 2.5 && r.m.y < d.y + 1;
          cands.push({ k: 'under', c: { x: pt.x + inside * 0.8, y: stem ? Math.max(pt.y - 0.9, d.y, base.y) : pt.y - 0.9 } });
        }
      }
    }
    const here = pos.get(d);
    const score = (c) => {
      const dx = c.x - d.x, dy = c.y - d.y, dl = hyp(dx, dy), go = Math.min(dl, d.vmax * CS_STEP * 0.9);
      pos.set(d, dl > 0.01 ? { x: d.x + dx / dl * go, y: d.y + dy / dl * go } : { x: d.x, y: d.y });
      let sc = room() + disc * hyp(c.x - base.x, c.y - base.y);
      if (deep && c.y < base.y - 3) sc += 0.6 * (base.y - 3 - c.y);          // a deep man does not come up under a route
      pos.set(d, here);
      return sc;
    };
    for (const cd of cands) cd.c = clampZ(d, cd.c, 1.5);                  // (closing stays in his zone)
    let best = null, bs = 1e9;
    for (const cd of cands) { const sc = score(cd.c); if (sc < bs) { bs = sc; best = cd; } }
    const cur = d.cs;
    if (cur && cur.k !== 'base') {                         // keep his spot (refreshed on the same man) unless something is clearly better
      const same = cands.filter((cd) => cd.k === cur.k).sort((a, b) => hyp(a.c.x - cur.c.x, a.c.y - cur.c.y) - hyp(b.c.x - cur.c.x, b.c.y - cur.c.y))[0];
      const cs = same ? score(same.c) : 1e9;
      if (same && (bs > cs - CS_MARGIN || t - cur.t < CS_DWELL)) { d.cs = { k: cur.k, c: same.c, t: cur.t }; continue; }
    } else if (cur && best.k !== 'base' && t - cur.t < CS_DWELL) continue;
    if (!cur || best.k !== cur.k) d.cs = { k: best.k, c: best.c, t };
    else d.cs = { k: best.k, c: best.c, t: cur.t };
  }
}
// ================================================================ MATCH: shutting a receiver down inside the call
// The call keeps its shape (Cover 2 is still two deep and five under, each man in his zone), and inside it every
// coverage man plays the receiver who is in his zone instead of the grass:
//   WHO      the routes are shared out among the zone men every tenth of a second, underneath men and deep men
//            separately (a receiver can have a man under him and a man over him), nearest first, and a man keeps the
//            receiver he has unless another is clearly his;
//   UNDER    an underneath man plays in the throwing lane: a yard toward the QB from where the ball would be caught,
//            a step inside. A receiver still coming up the field at him is met at depth, not gone down to;
//   OVER     a deep man stays on top of the deepest route in his zone, between two of them when he has two, and when
//            the route in front of him breaks off with nothing left behind it he drives on it;
//   SPARE    an underneath man with nobody in his zone gets under the nearest route in reach (the bracket);
//   HOW WELL his coverage rating: how tightly he leaves his landmark for the man (`tight`), how far out of his zone he
//            will carry him, and above all how much of the route he sees coming (`seeAhead`: his rating against the
//            receiver's craft). An elite man is at the break when the receiver gets there; a poor one plays what he
//            sees and is a step late to all of it. A lapse (applyRatings) is the same man on a bad snap.
// MATCH=0 gives the older rule back (coverSense: each man weighs leaving his spot against the room the defence gives).
const MATCH = globalThis.MATCH === undefined ? 1 : +globalThis.MATCH;
const MG = (k, d) => (globalThis[k] === undefined ? d : +globalThis[k]);
const MATCH_TAU = MG('MATCH_TAU', 0.7), MATCH_T0 = MG('MATCH_T0', 0.05), MATCH_T1 = MG('MATCH_T1', 0.97), MATCH_ANT = MG('MATCH_ANT', 1.1);
const MATCH_PAD = MG('MATCH_PAD', 4.0), MATCH_UNDER = MG('MATCH_UNDER', 1.0), MATCH_TOP0 = MG('MATCH_TOP0', 3.2), MATCH_TOP1 = MG('MATCH_TOP1', 1.3);
const DRIVE_TIGHT = MG('DRIVE_TIGHT', 0.9), FLAT_SQUAT = MG('FLAT_SQUAT', 0.85), MATCH_SMART = MG('MATCH_SMART', 0.6);
const MATCH_DRIVE = MG('MATCH_DRIVE', 1), MATCH_SPARE = MG('MATCH_SPARE', 1), MATCH_PLASTER = MG('MATCH_PLASTER', 1), MATCH_FF = MG('MATCH_FF', 1), CONTEST = MG('CONTEST', 0.9);
function anticipate(d, m) {
  if (d.lapse && d.lapse.k === 'bite') return 0;
  return clamp(0.5 + MATCH_ANT * ROUTE_K * ((d.cvr === undefined ? 0.5 : d.cvr) - (m.craft === undefined ? 0.5 : m.craft)), 0, 1);
}
// LEVERAGE ON ALL OF THEM. A deep man with more than one receiver running deep in his zone does not go to one of
// them, and he does not split the difference between the two widest: he gets depth and stays where he can still get
// to every one of them by the time a ball thrown now would arrive. A ball to the sideline is in the air longest, so
// he can afford to be farthest from that one; the man up the middle of the field is the shortest throw, so he stays
// close to him. For a deep-half safety against three verticals that spot is his own landmark near the hash, getting
// deeper: he backpedals, square to the QB, with all three in front of him, and breaks on the throw.
// (Before, he played between the two deepest routes, which were the two widest: both safeties ran out to the numbers
// and the middle of the field was empty.)
const LEVERAGE = globalThis.LEVERAGE === undefined ? 1 : +globalThis.LEVERAGE, LEV_BALL = MG('LEV_BALL', 19), LEV_REACT = MG('LEV_REACT', 0.25);
function deepLeverage(W, d, pts, x0, x1, y) {
  const qb = W.qb, lo = Math.max(x0, -SIDE + 2), hi = Math.min(x1, SIDE - 2);
  let best = (lo + hi) / 2, bs = 1e9;
  for (let x = lo; x <= hi + 1e-6; x += 0.5) {
    let worst = -1e9;
    for (const c of pts) {
      const T = hyp(c.x - qb.x, c.y - qb.y) / LEV_BALL + 0.2;                   // how long a ball thrown now is in the air
      worst = Math.max(worst, hyp(x - c.x, Math.max(y, c.y) - c.y) - d.vmax * 0.9 * Math.max(0, T - LEV_REACT));
    }
    // (ties go to where he already is: he does not wander)
    const sc = worst + 0.02 * Math.abs(x - d.x);
    if (sc < bs) { bs = sc; best = x; }
  }
  return best;
}
// THE BREAK. When a receiver cuts, the man on him is a beat behind: he has to see it and turn his hips. How long is
// the receiver's craft against the defender's coverage (BRK seconds at even; nothing for an elite man on an average
// receiver; most of a half second for an average man on an elite one). For that beat he plays the route as it was.
const BRK = MG('BRK', 0.4), BRK_COS = 0.6;
// MAN TO MAN: HE RUNS WITH HIS MAN. What was wrong (manwhy.js, mangap.js): a man defender ran flat out at a point half
// a second ahead of his receiver and a yard and a half past it, and slowed down only when he got within a stride of
// that point. He never matched the receiver's speed. So when the receiver throttled down for a hitch, a curl, an out
// or a comeback the corner was still sprinting up the field: he ended four yards past the break and needed a second
// to come back (half of all corner-covered breaks were 3+ yd open 0.6 s later). And a "late" lapse froze a man
// defender for 0.6-1.2 s with his man running by him: a zone man who is that late is shallow in his drop, a man
// defender who is that late has lost his man by eight yards.
//   MAN_MIRROR  he plays the receiver he SEES: the way his man was heading MAN_SEE seconds ago (his coverage against
//               the receiver's craft: next to nothing for an elite man on an average receiver, 0.2 s at even, 0.4 s
//               for an average man on an elite one), at no less than the speed he had then. He goes at THAT
//               velocity, plus whatever closes him to his spot (MAN_TC). On a straight stem he loses nothing; at a
//               cut or a throttle-down he is that much late, and no more.
//   MAN_OVER    his spot while his man runs up the field: this far over him, a step inside. A safety, a backer on a
//               faster man, a man with no help behind him and a cushion call stay farther over the top, as before.
//   MAN_LATE    how much of a "late" lapse a man defender has (a false step, eyes in the backfield for a beat)
//   MAN_BITE    how much of a "bite" lapse is added to what he sees late
const MAN_MIRROR = MG('MAN_MIRROR', 1), MAN_SEE = MG('MAN_SEE', 0.4), MAN_SEE_MIN = MG('MAN_SEE_MIN', 0.05), MAN_BITE = MG('MAN_BITE', 0.5), MAN_LATE = MG('MAN_LATE', 0.35);
const MAN_EYES = MG('MAN_EYES', 1.0), MAN_TOP_REACT = MG('MAN_TOP_REACT', 0.35);
const MAN_OVER = MG('MAN_OVER', 0.8), MAN_IN = MG('MAN_IN', 0.8), MAN_TC = MG('MAN_TC', 0.4), MAN_VERT = MG('MAN_VERT', 1.5);
const SLOW_HELP = MG('SLOW_HELP', 1);
function helpOver(W, m) {
  if (W.helpN === undefined) W.helpN = W.defs.filter((q) => q.free).length;
  return W.helpN >= 2 || (W.helpN === 1 && Math.abs(m.x0) < MAN_ALONE_WIDE);
}
function manSees(W, d, m) {
  if (m.seenT !== W.t) { (m.seen = m.seen || []).push({ t: W.t, x: m.x, y: m.y, vx: m.vx, vy: m.vy }); if (m.seen.length > 32) m.seen.shift(); m.seenT = W.t; }
  const lag = Math.max(MAN_SEE_MIN, MAN_SEE * clamp(0.5 + ROUTE_K * ((m.craft === undefined ? 0.5 : m.craft) - (d.cvr === undefined ? 0.5 : d.cvr)), 0, 1.6)) + (d.lapse && d.lapse.k === 'bite' ? d.lapse.by * MAN_BITE : 0);
  let q = m.seen[0]; for (const h of m.seen) { if (h.t <= W.t - lag + 1e-6) q = h; else break; }
  // (what he is late to is a CHANGE: a cut, or his man throttling down. A man running straight and getting faster is
  // seen as he is. So: the heading he had then; at least the speed he had then; at least as far along it as he has
  // really gone. Carrying him on at the speed of half a second ago had an off corner watching a receiver come off
  // the ball "slowly" and standing there until he was run by.)
  const dt = W.t - q.t, v0 = hyp(q.vx, q.vy);
  if (v0 < 0.5 || dt <= 0) return { x: m.x, y: m.y, vx: m.vx, vy: m.vy };
  const ux = q.vx / v0, uy = q.vy / v0, far = Math.max(hyp(m.x - q.x, m.y - q.y), v0 * dt), v = Math.max(v0, hyp(m.vx, m.vy));
  return { x: q.x + ux * far, y: q.y + uy * far, vx: ux * v, vy: uy * v };
}
// (toward his spot, at his man's speed: `g.v`. A man still coming up the field at him is waited for, not gone down to.)
function manMove(d, g) {
  const dx = g.x - d.x, dy = g.y - d.y, dd = hyp(dx, dy);
  d.tx = g.x; d.ty = g.y;
  if (!g.v) { const sp = d.vmax * g.sp * clamp(dd / 1.2, 0, 1); d.wantV = dd > 0.05 ? [dx / dd * sp, dy / dd * sp] : [0, 0]; return; }
  let vx = g.v[0] + dx / MAN_TC, vy = g.v[1] + dy / MAN_TC;
  if (g.wait && vy < 0) vy = 0;
  const vl = hyp(vx, vy), cap = d.vmax * g.sp; if (vl > cap) { vx *= cap / vl; vy *= cap / vl; }
  d.wantV = [vx, vy];
}
function noteBreaks(W) {
  for (const m of W.off) {
    if (!m.route) continue;
    m.now = W.t;
    const i = m.route.i, pts = m.route.pts;
    if (m._ri === undefined) m._ri = i;
    if (i === m._ri) continue;
    if (i >= 2 && i < pts.length) {
      const a = pts[i - 2], b = pts[i - 1], c = pts[i], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], ul = Math.max(hyp(ux, uy), 0.1), vl = Math.max(hyp(vx, vy), 0.1);
      if ((ux * vx + uy * vy) / (ul * vl) < BRK_COS) { m.brkT = W.t; m.brkP = { x: m.x, y: m.y }; m.brkV = { x: ux / ul * m.vmax * 0.6, y: uy / ul * m.vmax * 0.6 }; }
    }
    m._ri = i;
  }
}
// where he expects the receiver to be tau seconds from now: between "carrying on as he is" and where the route goes
// A ZONE MAN'S EYES. A man in zone is watching the QB. He sees the receivers in front of him, in a cone that is wider
// the better a cover man he is (ZONE_FOV0 + ZONE_FOV1 x his rating, degrees each side of the QB), and he feels anyone
// within ZONE_FEEL yards. A receiver he cannot see he plays from where he last saw him, carried on the way he was
// going, until he comes back into view. (He used to know where every receiver was at every moment, the seam behind
// a hook defender included: the user's "the coverage can see where they are at all times".)
const ZONE_EYES = MG('ZONE_EYES', 1), ZONE_FOV0 = MG('ZONE_FOV0', 60), ZONE_FOV1 = MG('ZONE_FOV1', 40), ZONE_FEEL = MG('ZONE_FEEL', 2.5), ZONE_MEMO = MG('ZONE_MEMO', 1.2);
function zoneView(W, d, m) {
  if (!ZONE_EYES || !W || d.job === 'man' || !W.qb) return null;
  const mem = d.mem || (d.mem = new Map()), last = mem.get(m.id), t = W.t;
  let sees = !last || hyp(m.x - d.x, m.y - d.y) < ZONE_FEEL;
  if (!sees) {
    const qx = W.qb.x - d.x, qy = W.qb.y - d.y, rx = m.x - d.x, ry = m.y - d.y, ql = Math.max(hyp(qx, qy), 0.1), rl = Math.max(hyp(rx, ry), 0.1);
    const fov = (ZONE_FOV0 + ZONE_FOV1 * (d.cvr === undefined ? 0.5 : d.cvr)) * Math.PI / 180;
    sees = (qx * rx + qy * ry) / (ql * rl) >= Math.cos(fov);
  }
  if (sees) { if (!last || last.t !== t) mem.set(m.id, { t, x: m.x, y: m.y, vx: m.vx, vy: m.vy }); return null; }
  const dt = Math.min(t - last.t, ZONE_MEMO);
  return { x: last.x + last.vx * dt, y: last.y + last.vy * dt, vx: last.vx, vy: last.vy };
}
function seeAhead(d, m, tau, W) {
  // (a man he cannot see: where he last saw him, carried on; no route read, no break to react to)
  const blind = zoneView(W, d, m);
  if (blind) return { x: blind.x + blind.vx * tau, y: blind.y + blind.vy * tau };
  if (BRK && m.brkT !== undefined) {
    const lag = BRK * clamp(0.5 + ROUTE_K * ((m.craft === undefined ? 0.5 : m.craft) - (d.cvr === undefined ? 0.5 : d.cvr)), 0, 1.6) + (d.lapse && d.lapse.k === 'bite' ? d.lapse.by : 0), dt = m.now - m.brkT;
    if (dt < lag) return { x: m.brkP.x + m.brkV.x * (dt + tau) * 0.6, y: m.brkP.y + m.brkV.y * (dt + tau) * 0.6 };
  }
  const bite = d.lapse && d.lapse.k === 'bite' ? d.lapse.by : 0;
  const e = { x: m.x + m.vx * (tau + bite), y: m.y + m.vy * (tau + bite) }, a = anticipate(d, m);
  if (a <= 0 || !m.route) return e;
  const r = routeAhead(m, tau);
  return { x: e.x + (r.x - e.x) * a, y: e.y + (r.y - e.y) * a };
}
// THE DEEP HALF (7 Oct, the owner: "a ton of passing touchdowns I see are blown Cover 2 coverages where the safety fails
// to take the guy going on a go route over the top ... 2-3 blown coverages like this per game"). Cover 2 gave up the
// most yards a throw of any call (9.5 a throw from midfield, 3.8% of snaps a 30+ yd catch on a vertical, 2.5% caught
// with the receiver behind the deep man; Cover 3 8.1, 3.7%, 1.4%). Three things put the deep-half man under the go
// route instead of over it (simcfb/tools/play/cover2: measure.ts, trace.ts):
//   HE SAT AT 12   he lined up 12.5 deep and stood there, square, until a receiver was about to eat his cushion: a go
//                  route was 10 yd down the field at the throw and the safety 13 (a 2-3 yd cushion on a faster man,
//                  and the ball hangs for 2.5 s). A deep-half man bails as soon as a man releases up the field in
//                  his half (DH_GO yd/s): he backpedals, square to the QB, to DH_BAIL yd (DH_BAIL_V yd/s), then sits;
//   SHORT ROUTES   a slant or a stick stem coming up the middle counted as a "vertical" in his half (anything that
//                  would be 9.5 yd deep in 1.2 s), so with a go outside and a slant inside the leverage rule put him
//                  between them, 11 yd inside the go: only a man heading past DH_THREAT yd (the underneath men's
//                  ceiling) is his now;
//   ON HIS MAN     over a single vertical he stood on the receiver's x, half a yard inside: a post broke in behind him
//                  as he ran to the sideline. He keeps inside leverage (DH_IN yd), DH_TOP yd more cushion than the
//                  other deep zones, and more again on a receiver faster than he is (DH_SLOW s of the gap in speed).
// With two verticals in his half (a seam and a go) he plays the outside one (or one DH_DEEPER yd deeper than it),
// shaded DH_MIX of the way to the leverage spot between them (three: leverage on all, as before); on DH_SQUEEZE of snaps (`d.lean`, drawn for the play) he
// cheats to the inside man instead, and the hole shot over the corner is there for a QB who sees it. What is left of
// the bust is the man who starts his bail late (a "late" lapse, a run fake: DH_PA x his play-action bite).
// After (4 seeds x 3 spots x 46 plays x 8 Cover 2 calls): Cover 2 8.4 -> 7.9 yd a throw, 30+ yd verticals 2.4% -> 0.1%,
// caught behind the deep man 2.1% -> 0.2%; its weakness is the seam, the smash corner and the dig in front of him.
// DH=0 gives the old deep half back.
const DH = MG('DH', 1), DH_BAIL = MG('DH_BAIL', 15), DH_BAIL_V = MG('DH_BAIL_V', 3.5), DH_THREAT = MG('DH_THREAT', 13), DH_TOP = MG('DH_TOP', 1.5);
const DH_SLOW = MG('DH_SLOW', 2.0), DH_IN = MG('DH_IN', 1.5), DH_DEEPER = MG('DH_DEEPER', 4), DH_MIX = MG('DH_MIX', 0.5), DH_SQUEEZE = MG('DH_SQUEEZE', 0.2), DH_PA = MG('DH_PA', 3);
const DH_SHORT = MG('DH_SHORT', 20), DH_GO = MG('DH_GO', 4.5);
function deepHalf(d) { return !!(DH && d.zbox && d.zbox.k === 'deep half'); }
// (near the goal line the end line is his help: the inside leverage and the extra cushion fade out as the field gets
// short, from DH_SHORT + 20 yd of room to DH_SHORT, and he plays both verticals again. With them at the 18 the seams and
// the smash corner were open behind him: red-zone touchdowns against Cover 2 went from 9.8% of throws to 12.3%)
function dhOpen(d) { return d.endY > 0 ? clamp((d.endY - END_SQ_PAD - DH_SHORT) / 20, 0, 1) : 1; }
function dhTop(d, m) { return dhOpen(d) * (DH_TOP + DH_SLOW * Math.max(0, m.vmax - d.vmax)); }
// (the other deep zones - the middle, the thirds, the quarters - take the same extra cushion on a receiver faster than
// they are, DZ_SLOW s of the gap in speed: with the deep half fixed, Cover 3 gave up most of the long touchdowns, and a
// QB with fast receivers threw for 500 against every shell, not just two-deep. Fades out near the goal line as above.
// Full engine, 155 games (simcfb/tools/play/passbal.ts): 0 -> 1.5 took long TD passes 1.44 -> 1.04 a game and 500-yard
// passers 5.5% -> 3.2% of team-games, points 37.4 -> 36.0 a team)
const DZ_SLOW = MG('DZ_SLOW', 1.5);
function deepGap(d, m) { return DZ_SLOW && d.zbox && /^deep/.test(d.zbox.k) && !deepHalf(d) ? dhOpen(d) * DZ_SLOW * Math.max(0, m.vmax - d.vmax) : 0; }
// (how deep his bail has him by now: from where he lined up, never past the short field near the goal line. A man with
// his eyes in the backfield this snap - a "late" lapse - or reading a run fake starts it late: the busts that are left)
function dhBail(W, d, t) {
  // (he bails once a man in his half has released up the field at him; against nothing but short routes he stays set
  // where he lined up, reading the QB, as before)
  if (!d.dhGo) { if (W.off.some((m) => m !== W.qb && released(W, m) && m.vy > DH_GO && m.y > 0.5 && m.y < d.y && m.x > d.zbox.x0 - 2 && m.x < d.zbox.x1 + 2)) d.dhGo = t; else return d.y0; }
  const late = (d.lapse && d.lapse.k === 'late' ? d.lapse.by : 0) + (W.playAction && W.commit !== 'pass' ? DH_PA * paBite(d) : 0);
  const y = Math.max(d.y0, Math.min(DH_BAIL, d.y0 + DH_BAIL_V * Math.max(0, t - 0.1 - late)));
  return d.endY > 0 ? Math.min(y, endSquashY(d.endY, y)) : y;
}
function matchCover(W) {
  const t = W.t, P = W.pass, qb = W.qb;
  for (const d of W.defs) if (d.cs && d.cs.k !== 'match') d.cs = null;
  if (t < 0.45) return;
  const scr = P.scramble && t - P.scrambleT > 0.15;
  const recs = W.off.filter((m) => m !== qb && released(W, m));
  const zs = [];
  for (const d of W.defs) {
    const ok = !d.down && !d.engs.length && !isRusher(d) && d.job !== 'man' && !d.free && !d.gamble && !(d === W.spy && (d.spyAlways || scr)) && (d.trk || zoneOf(d)) && passRead(W, d) >= 0.9;
    if (!ok) { d.cs = null; continue; }
    const z = zoneOf(d) || {}, deep = !!(d.deep || z.deep), cvr = d.cvr === undefined ? 0.5 : d.cvr;
    const box = d.zbox || { x0: (z.x || 0) - (z.w || 8), x1: (z.x || 0) + (z.w || 8), y0: deep ? 9 : -1, y1: deep ? 50 : (z.cap || 13) };
    zs.push({ d, deep, cvr, box, base: senseBase(W, d, t), pad: 2 + MATCH_PAD * cvr, flat: !!(d.zbox ? /flat/.test(d.zbox.k) : /flat/.test(d.job)), m: null, spot: null });
  }
  if (!zs.length || !recs.length) { for (const q of zs) q.d.cs = null; return; }
  const underSpot = (q, m, back) => {
    const pt = seeAhead(q.d, m, MATCH_TAU, W), ux = qb.x - pt.x, uy = qb.y - pt.y, ul = Math.max(hyp(ux, uy), 0.1), inside = Math.sign(qb.x - pt.x) || 1;
    const sp = { x: pt.x + ux / ul * (MATCH_UNDER + back) + inside * 0.3, y: Math.min(pt.y + uy / ul * (MATCH_UNDER + back), q.box.y1) };
    // (a man still coming up the field at him is met at depth)
    if (ZONE_HOLD && (pt.y - m.y) / MATCH_TAU > 2.5 && m.y < q.d.y - 0.5) sp.y = Math.max(sp.y, Math.min(q.d.y, q.base.y));
    return { pt, sp };
  };
  // ---- the deep men: on top of the deep routes in their zone
  for (const q of zs) {
    if (!q.deep) continue;
    const th = [];
    for (const m of recs) {
      const pt = seeAhead(q.d, m, MATCH_TAU, W), far = seeAhead(q.d, m, 1.2, W);
      if (pt.x < q.box.x0 - 2 || pt.x > q.box.x1 + 2) continue;
      th.push({ m, pt, far, deepThreat: far.y >= 9.5 || m.y >= 8, vert: (far.y - m.y) / 1.2 > 2.5 });
    }
    const C = MATCH_TOP0 - MATCH_TOP1 * q.cvr + (q.d.cush ? CUSH_TOP : 0);
    let verts = th.filter((o) => o.deepThreat && o.vert).sort((a, b) => b.far.y - a.far.y);
    if (deepHalf(q.d)) {
      // (a route that is not going past the underneath men is theirs: a slant or a stick stem was a "vertical" and
      // pulled the safety off the go route outside him)
      const dv = verts = verts.filter((o) => o.far.y >= DH_THREAT || o.m.y >= DH_THREAT - 2);
      if (dv.length) {
        const s = Math.sign(q.box.x0 + q.box.x1) || 1, open = dhOpen(q.d), inL = DH_IN * open;
        let y = Math.max(dhBail(W, q.d, t), 0); for (const o of dv) y = Math.max(y, onTop(q.d, o.m, C + dhTop(q.d, o.m)));
        // the outside vertical first; a man more than DH_DEEPER yd deeper than him (a post, a seam past him) instead
        const wide = dv.slice().sort((a, b) => b.pt.x * s - a.pt.x * s)[0], prim = dv[0].far.y > wide.far.y + DH_DEEPER ? dv[0] : wide;
        const inX = (o) => clamp(o.pt.x + (Math.sign(qb.x - o.pt.x) || -s) * inL, q.box.x0, q.box.x1);
        let x = inX(prim);
        if (dv.length > 1 && LEVERAGE) {
          const lev = deepLeverage(W, q.d, dv.map((o) => o.far), q.box.x0, q.box.x1, y);
          // (the snap he squeezes the inside man; three verticals in his half, one too many, he keeps leverage on all of
          // them from near his landmark; and near the goal line, where the corner sinks under the fade with the end line
          // behind him, the seam is the safety's: there he plays both, as before)
          const all = (q.d.lean === undefined ? 0.5 : q.d.lean) < DH_SQUEEZE || dv.length >= 3;
          x = all ? lev : x + (lev - x) * (1 - (1 - DH_MIX) * open);
        }
        q.m = prim.m; q.spot = { x, y }; q.tight = 1;
        continue;
      }
    }
    if (verts.length) {
      // on top of the deepest; with two men running deep in his zone he plays between them
      const a = verts[0], b = verts[1];
      let y = onTop(q.d, a.m, C + deepGap(q.d, a.m)); for (const o of verts) y = Math.max(y, onTop(q.d, o.m, C + deepGap(q.d, o.m)));
      // (one man running deep: on top of him. More than one: where he has leverage on all of them)
      const x = !b ? a.pt.x + (Math.sign(qb.x - a.pt.x) || 1) * 0.5 : LEVERAGE ? deepLeverage(W, q.d, verts.map((o) => o.far), q.box.x0, q.box.x1, y) : (a.pt.x + b.pt.x) / 2;
      q.m = a.m; q.spot = { x, y }; q.tight = 1;
    } else if (MATCH_DRIVE && !q.d.cush && t >= (q.d.role === 'CB' ? 1.0 : 1.5) - 0.6 * q.cvr) {
      // nothing left running deep at him: the route that has broken off in front of him is his, and he drives on it
      // (once the routes have declared; a corner comes all the way down to a hitch, a safety stays the last man)
      const floor = q.box.y0 - (q.d.role === 'CB' ? 6 : 2.5) - clamp((t - 1.6) * 4, 0, 4) * q.cvr;
      const front = th.filter((o) => o.pt.y >= floor - 2.5).sort((a, b) => hyp(a.pt.x - q.d.x, a.pt.y - q.d.y) - hyp(b.pt.x - q.d.x, b.pt.y - q.d.y))[0];
      if (front) { q.m = front.m; q.spot = { x: front.pt.x + (Math.sign(qb.x - front.pt.x) || 1) * 0.4, y: Math.max(front.pt.y + 2.6 - 1.8 * q.cvr, floor) }; q.tight = Math.max(DRIVE_TIGHT, clamp(MATCH_T0 + MATCH_T1 * q.cvr, 0, 1)); q.drive = true; q.floor = floor; }      // (once he has decided to come down he comes: his rating is in how soon he decides)
    }
  }
  // ---- the underneath men: one each, nearest first
  const pairs = [];
  for (const q of zs) {
    if (q.deep) continue;
    for (const m of recs) {
      const { pt, sp } = underSpot(q, m, 0);
      if (pt.y > q.box.y1 + 2) continue;
      if (pt.y < 0.5 && !q.flat) continue;                                  // (nobody but the flat man leaves his drop for a back behind the line)
      if (pt.x < q.box.x0 - q.pad || pt.x > q.box.x1 + q.pad) continue;
      const outside = Math.max(0, q.box.x0 - pt.x, pt.x - q.box.x1);
      pairs.push({ q, m, sp, c: hyp(sp.x - q.d.x, sp.y - q.d.y) + 0.5 * hyp(sp.x - q.base.x, sp.y - q.base.y) + outside - (q.d.cs && q.d.cs.m === m ? 1.5 : 0) });
    }
  }
  pairs.sort((a, b) => a.c - b.c);
  const dU = new Set(), mU = new Set();
  for (const pr of pairs) {
    if (dU.has(pr.q) || mU.has(pr.m)) continue;
    dU.add(pr.q); mU.add(pr.m); pr.q.m = pr.m; pr.q.spot = pr.sp; pr.q.tight = clamp(MATCH_T0 + MATCH_T1 * pr.q.cvr, 0, 1);
    // (a flat defender squats on a route into his flat: that is the one thing every flat defender does)
    if (pr.q.flat && pr.sp.y < 5.5) pr.q.tight = Math.max(pr.q.tight, FLAT_SQUAT);
  }
  // ---- a spare underneath man gets under the nearest route in reach: the bracket
  // (the bracket and the plaster below are what a well-coached man does: an average one plays his own receiver)
  if (MATCH_SPARE) for (const q of zs) {
    if (q.deep || q.m || q.cvr < MATCH_SMART) continue;
    let best = null, bc = 1e9;
    for (const m of recs) {
      const { pt, sp } = underSpot(q, m, 2.0);
      if (pt.y < 2 || pt.y > q.box.y1 + 6 || pt.x < q.box.x0 - q.pad || pt.x > q.box.x1 + q.pad) continue;
      const c = hyp(sp.x - q.base.x, sp.y - q.base.y); if (c < bc) { bc = c; best = { m, sp }; }
    }
    if (best) { q.m = best.m; q.spot = best.sp; q.tight = 0.6 * clamp(MATCH_T0 + MATCH_T1 * q.cvr, 0, 1); q.spare = true; }
  }
  // ---- PLASTER. A receiver nobody is on (more routes than men in that part of the field) gets the nearest man who
  // has nothing to do: a spare underneath man first, then a deep man with nobody running deep at him.
  if (MATCH_PLASTER) {
    const taken = new Set(zs.filter((q) => q.m && !q.spare && (!q.deep || q.drive)).map((q) => q.m));
    for (const m of recs) {
      if (taken.has(m)) continue;
      let best = null, bc = 1e9;
      for (const q of zs) {
        if (q.cvr < MATCH_SMART) continue;
        if (q.m && !q.spare && !(q.deep && q.drive && !taken.has(q.m))) continue;          // (a man who has someone keeps him)
        if (q.deep && !q.drive && q.m) continue;                                          // (on top of a deep route)
        if (q.deep && (q.d.cush || t < (q.d.role === 'CB' ? 1.0 : 1.5) - 0.6 * q.cvr)) continue;
        const pt = seeAhead(q.d, m, MATCH_TAU, W);
        if (pt.y < 0.5 && !q.flat) continue;
        if (hyp(pt.x - q.d.x, pt.y - q.d.y) > 6 + 8 * q.cvr) continue;
        const c = hyp(pt.x - q.d.x, pt.y - q.d.y) + (q.deep ? 3 : 0);
        if (c < bc) { bc = c; best = q; }
      }
      if (!best) continue;
      const q = best;
      if (q.deep) { const pt = seeAhead(q.d, m, MATCH_TAU, W), floor = q.box.y0 - (q.d.role === 'CB' ? 6 : 2.5) - clamp((t - 1.6) * 4, 0, 4) * q.cvr; q.spot = { x: pt.x + (Math.sign(qb.x - pt.x) || 1) * 0.4, y: Math.max(pt.y + 2.6 - 1.8 * q.cvr, floor) }; q.drive = true; q.floor = floor; }
      else q.spot = underSpot(q, m, 0).sp;
      q.m = m; q.spare = false; q.plaster = true; q.tight = clamp(MATCH_T0 + MATCH_T1 * q.cvr, 0, 1); taken.add(m);
    }
  }
  for (const q of zs) {
    const d = q.d;
    if (!q.m) { d.cs = null; continue; }
    let c = { x: q.base.x + (q.spot.x - q.base.x) * q.tight, y: q.base.y + (q.spot.y - q.base.y) * q.tight };
    if (d.cush && !q.deep) c.y += CUSH_UNDER;
    if (d.zbox) { const b = d.zbox, py = 1.5 + 3 * q.cvr; if (q.plaster) q.pad += 6 * q.cvr; c = { x: clamp(c.x, b.x0 - q.pad, b.x1 + q.pad), y: clamp(c.y, q.drive ? q.floor : b.y0 - (q.deep ? 1.5 : py), b.y1 + py) }; }
    c.x = clamp(c.x, -SIDE + 0.5, SIDE - 0.5);
    // (he runs with his man: the spot moves as the receiver will, and he moves with it instead of chasing it)
    const a0 = seeAhead(d, q.m, MATCH_TAU, W), a1 = seeAhead(d, q.m, MATCH_TAU + 0.15, W), k = MATCH_FF * q.tight * (q.spare ? 0.5 : 1);
    d.cs = { k: 'match', c, t: d.cs && d.cs.m === q.m ? d.cs.t : t, m: q.m, spare: !!q.spare, deep: q.deep, v: [(a1.x - a0.x) / 0.15 * k, q.deep && !q.drive ? 0 : (a1.y - a0.y) / 0.15 * k] };
  }
}
// THE SAFETY'S STANCE. A deep safety is not a man running with a receiver. Until somebody threatens to get behind
// him he is set: square to the QB, feet under him, sliding a step at a time to stay between the threats, reading
// the QB's eyes. From there he breaks on the ball the moment it leaves (he is the quickest man on the field to it:
// SIT_BREAK), and he is coming downhill at the catch. He turns and runs only when his rule asks him for depth he
// does not have (a vertical is eating his cushion), or when he has decided to drive on a route in front of him.
const DEEP_GAMBLE = MG('DEEP_GAMBLE', 1);
const SIT = globalThis.SIT === undefined ? 1 : +globalThis.SIT, SIT_GO = MG('SIT_GO', 0.6), SIT_DEAD = MG('SIT_DEAD', 1.5), SIT_V = MG('SIT_V', 3.0), SIT_BREAK = MG('SIT_BREAK', 0.5), SIT_WIDE = MG('SIT_WIDE', 13), SIT_TOP = MG('SIT_TOP', 2.0);
const HUNT_R = MG('HUNT_R', 7), HUNT_T = MG('HUNT_T', 0.9);
function safetySit(W, d) {
  d.sitting = false;
  if (!SIT || d.role !== 'S' || !(d.deep || d.free) || W.pass.scramble || W.t < 0.3) return;
  const dx = d.tx - d.x, dy = d.ty - d.y;
  // is anybody eating his cushion? (a receiver in his part of the field he would have to turn and run with)
  let top = -99;
  const dh = deepHalf(d);
  for (const m of W.off) if (m !== W.qb && released(W, m) && Math.abs(m.x - d.x) < SIT_WIDE) top = Math.max(top, onTop(d, m, SIT_TOP + (dh ? dhTop(d, m) : deepGap(d, m))));
  if (top > d.y + SIT_GO) return;                           // yes: turn and run (his rule has the depth)
  if (dy < -2.5 && d.cs && d.cs.deep) return;               // he has decided to drive on a route in front of him
  // no: he holds his depth and slides to stay between the threats, square to the QB
  d.sitting = true;
  d.wantV = Math.abs(dx) < SIT_DEAD ? [0, 0] : [Math.sign(dx) * Math.min(SIT_V, Math.abs(dx) * 2.5), 0];
  d.ty = d.y;
  // (a deep-half man is still in his bail: square to the QB, backpedalling to his depth - see DH)
  if (dh) { const by = dhBail(W, d, W.t); if (d.y < by - 0.3) { d.wantV[1] = Math.min(DH_BAIL_V, (by - d.y) * 2.5); d.ty = by; } }
}
function coverThink(W) {
  const t = W.t, qb = W.qb, P = W.pass;
  noteBreaks(W);
  if (W.tick % 2 === 0 && !(P.scramble && t - P.scrambleT > 0.15)) solveOwnership(W);      // (once he breaks the pocket each man sticks to his)
  if (W.tick % 2 === 0) (MATCH ? matchCover : coverSense)(W);
  for (const d of W.defs) {
    d.cRun = 0;
    if (d.engs.length) { const dx = qb.x - d.x, dy = qb.y - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl, dy / dl]; continue; }
    if (d.stHold && stHolding(W, d)) continue;
    // the spy: once the QB breaks the pocket (or from the snap, when his job is to spy) he mirrors him 4 yd off, then attacks
    // (and when the QB is still holding it late with the routes gone deep, the spy comes off them to rat on the QB)
    const late = t > SPY_LATE && !P.scramble && (!d.owns || d.owns.y > 12) && !(d.manP && d.manP.y < 10);
    if (d === W.spy && (d.spyAlways ? t > 0.3 : (P.scramble && t - P.scrambleT > 0.15) || late)) {
      // (a CALLED spy does not rush a QB who is standing in the pocket: he waits SPY_DEPTH past the line, square to him,
      // and comes when the QB has left it: outside the tackles, up at the line, or loose for more than a moment)
      const dq = hyp(qb.x - d.x, qb.y - d.y);
      const loose = P.scramble && (Math.abs(qb.x) > W.boxHalf - 0.5 || qb.y > -3.0 || t - P.scrambleT > SPY_GO);
      const near = d.spyCalled ? loose || dq < 3.0 || qb.y > -1 : dq < 3.5 || qb.y > -1;
      const tx = near ? qb.x + qb.vx * 0.4 : clamp(qb.x + qb.vx * 0.5, -14, 14), ty = near ? qb.y + qb.vy * 0.3 : d.spyCalled ? SPY_DEPTH : Math.max(qb.y + 4.0, 1.5), dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      const sp = d.vmax * clamp(dl / 1.0, 0.3, 1);
      d.wantV = [dx / dl * sp, dy / dl * sp]; d.tx = tx; d.ty = ty; d.eyes = 'qb';
      continue;
    }
    greenDog(W, d);
    if (isRusher(d)) {                                     // rush: at the QB, the ends keep outside of him; a blitzer through his gap first
      const out = d.role === 'DE' ? Math.sign(d.x0) * 1.2 : 0;
      let tx = qb.x + out, ty = qb.y;
      if (d.job === 'blitz' && d.y > 0.5) { tx = clamp(d.x, -3, 3); ty = -0.5; }
      // THE RUN FAKE TAKES A BLITZER TOO: a linebacker or safety coming on a play-action snap sees a hand-off, and the
      // man with the ball is who he is sent to hit. He goes for the back until the fake is over and he has seen the
      // ball is not there (PA_BITE, later for a slow reader), then turns for the QB. (He used to run straight past the
      // back to a QB with his back turned: sacks at 0.7 s on one play-action snap in five.)
      if (W.playAction && W.commit !== 'pass' && !P.scramble && !d.bitHit && t < PA_BITE + (d.r0 || 0)) {
        const fk = W.off.find((b) => b.fake);
        // he gets there: he has hit a man without the ball, and it takes him a moment to come off it
        if (fk && hyp(fk.x - d.x, fk.y - d.y) < 1.2) { d.bitHit = true; d.stun = PA_HIT; d.stunF = 0.2; d.biteT = t + PA_HIT; fk.stun = Math.max(fk.stun || 0, 0.4); fk.stunF = 0.4; W.events.push({ t, kind: 'bit', who: d.label }); }
        else if (fk) { const dx = fk.x + fk.vx * 0.2 - d.x, dy = fk.y + fk.vy * 0.2 - d.y, dl = Math.max(hyp(dx, dy), 0.1), sp = d.vmax * clamp(dl / 1.2, 0.35, 1); d.wantV = [dx / dl * sp, dy / dl * sp]; d.tx = fk.x; d.ty = fk.y; d.biteT = t; continue; }
      }
      // CONTAIN: the QB escapes toward an end: he keeps outside and a little upfield of him (the edge), closing as he
      // comes, so the QB is turned back inside; the backside end chases where he is going
      if (P.scramble && d.role === 'DE') {
        const side = Math.sign(d.x0) || 1, dq = hyp(qb.x - d.x, qb.y - d.y);
        if (Math.sign(qb.x - (d.x0 - side * 2)) === side || P.side === side) {
          const k = clamp((dq - 1.5) / 4, 0, 1);
          tx = qb.x + qb.vx * 0.3 + side * 1.6 * k; ty = qb.y + qb.vy * 0.3 + 1.0 * k;
        } else { tx = qb.x + qb.vx * 0.5; ty = qb.y + qb.vy * 0.5; }
      }
      // (a free rusher takes an angle on a QB who is moving: chasing where he is now is chasing his back)
      if (RUSH_LEAD && !(P.scramble && d.role === 'DE')) { const k = clamp(hyp(qb.x - d.x, qb.y - d.y) / (d.vmax + 2), 0, RUSH_LEAD); tx += qb.vx * k; ty += qb.vy * k; }
      const dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; d.tx = tx; d.ty = ty; continue;
    }
    if (d.press && d.press.st !== 'done' && (d.press.m || (d.job === 'man' && d.manP)) && pressThink(W, d)) continue;
    const read = passRead(W, d);
    // SOLD OUT FOR THE RUN is not a blitz: he steps down into his gap, and the moment he sees the back is not getting
    // the ball he turns and runs to his coverage. He is a couple of yards shallow and a beat late, not gone.
    if (W.commit === 'run' && read < 0.5 && boxMan(d) && !P.scramble) {
      const tx = clamp(d.x0 * 0.9, -7, 7), ty = Math.max(1.4, d.y0 - SO_PLUG), dx = tx - d.x, dy = ty - d.y, dd = hyp(dx, dy), sp = d.vmax * 0.7 * clamp(dd / 1.0, 0, 1);
      d.wantV = dd > 0.05 ? [dx / dd * sp, dy / dd * sp] : [0, 0]; d.tx = tx; d.ty = ty; d.eyes = 'qb'; d.cs = null;
      continue;
    }
    // the gamble: now and then a zone man jumps a receiver who comes near him instead of playing his zone
    if (!d.gamble && d.owns && read > 0.9 && t < 2.8 && !d.gambled) {
      const m = d.owns;
      // (DEEP_GAMBLE, 3 Oct: a deep zone man jumped a go route coming straight at him - 88% of deep gambles were on a
      // man running vertically, and a ball thrown to him gained 24 yd. He jumps a route that has broken in front of
      // him, never a man still running past him: that is the one man he must stay over.)
      const runningDeep = DEEP_GAMBLE && d.deep && (m.vy > 3.0 || m.y > d.y - 2);
      if (hyp(m.x - d.x, m.y - d.y) < 5 && !runningDeep) { d.gambled = true; if (W.R() < d.gambleOdds) { d.gamble = m; W.events.push({ t, kind: 'jump', who: d.label, on: m.label }); } }
    }
    if (d.cs && d.cs.k !== 'base' && !d.gamble) {
      const c = d.cs.c, dx = c.x - d.x, dy = c.y - d.y, dd = hyp(dx, dy), sp = d.vmax * clamp(dd / 1.0, 0.25, 1);
      d.wantV = dd > 0.05 ? [dx / dd * sp, dy / dd * sp] : [0, 0]; d.tx = c.x; d.ty = c.y; d.eyes = d.job === 'man' ? 'man' : 'qb';
      if (d.cs.v) { let vx = dx / 0.35 + d.cs.v[0], vy = dy / 0.35 + d.cs.v[1]; const vl = hyp(vx, vy); if (vl > d.vmax) { vx *= d.vmax / vl; vy *= d.vmax / vl; } d.wantV = [vx, vy]; }
      safetySit(W, d);
      if (d.cs.m) d.owns = d.cs.m; else if (d.trk) d.owns = ownAt(W, d, t);
      continue;
    }
    if (d.trk && !d.gamble && !(P.scramble && t - P.scrambleT > 0.15)) {
      const a = zoneSpot(W, d, t), b = zoneSpot(W, d, t + 0.1);
      let vx = (b.x - a.x) / 0.1 + (a.x - d.x) * 3, vy = (b.y - a.y) / 0.1 + (a.y - d.y) * 3;
      const vl = hyp(vx, vy); if (vl > d.vmax) { vx *= d.vmax / vl; vy *= d.vmax / vl; }
      d.wantV = [vx, vy]; d.tx = b.x; d.ty = b.y; d.eyes = 'qb'; d.owns = ownAt(W, d, t);
      safetySit(W, d);
      continue;
    }
    let g = coverTarget(W, d);
    if (!g) g = { x: d.x0, y: d.y0, sp: 0.5, eyes: 'qb' };
    // before the read: a pass-first drop that starts from his alignment (a backer on play action steps up first)
    if (read < 1) {
      // (a man defender starts from where he IS: one who has pressed, or is late, must not run back to his alignment)
      const man = d.job === 'man' && d.manP;
      const sx = man ? d.x : d.x0, sy = man ? d.y : d.y0 - (W.playAction && W.commit !== 'pass' && t < 0.9 && (d.role === 'LB' || (d.role === 'S' && !d.deep && !d.free && d.y0 <= 9.5)) ? 1.2 : 0);
      g = { x: sx + (g.x - sx) * read, y: sy + (g.y - sy) * read, sp: g.sp, eyes: g.eyes, v: g.v ? [g.v[0] * read, g.v[1] * read] : undefined, wait: g.wait };
    }
    d.eyes = g.eyes;
    manMove(d, g);
    safetySit(W, d);
  }
}
// the ball is in the air: each defender sees it after his eyes let him, then goes to where it will land
const AIR_PLAY = globalThis.AIR_PLAY === undefined ? 1 : globalThis.AIR_PLAY, AIR_EARLY = 0.2;
// HE WAS WATCHING IT LEAVE THE QB'S HAND. A defender who is square to the QB when the ball comes out is the one man
// on the field who sees the throw start. He used to stand a fifth of a second (half a second if he had a lapse drawn
// for the play), then lean into a run at walking-pace acceleration toward a point three yards PAST the catch, in
// the direction the receiver was going: on film he watched the ball leave, turned, and jogged along beside the
// receiver while it was caught in front of him. Now:
//   AIR_SEE    he is moving almost as the ball leaves (a better cover man sooner, a set safety sooner still, and a
//              lapse drawn for the play does not make a man blind to a ball he is looking at)
//   BREAK_A    he plants and drives: for BREAK_T seconds he accelerates like a man who has been waiting to go
//   AIR_AT     he goes to where the ball comes down, to get a hand on it or to arrive on the receiver as it does;
//              he leads the receiver past the spot only by as much as he is going to be late
// (2 Oct, later: AIR_SEE was 0.12 s and BREAK_A 11. Switched off, that one rule took 10-15 yd completions from 37% to
// 52%: a defender reading the QB was quicker than any real one, and the intermediate ball is thrown right where the
// hook, curl and safety men read him. Now a standard man is moving 0.25 s after the ball leaves, an elite one about
// 0.17 s, a poor one about 0.3 s (his coverage rating, d.cov); and the drive after it is quick, not superhuman.
// The QB already reckoned on about 0.25 s for a man who is watching him.)
const RALLY = MG('RALLY', 1), RALLY_LATE = MG('RALLY_LATE', 0.4), RALLY_REACT = MG('RALLY_REACT', 0.35), RALLY_SIDE = MG('RALLY_SIDE', 10);
const AIR_SEE = MG('AIR_SEE', 0.33), BREAK_A = MG('BREAK_A', 8.25), BREAK_T = MG('BREAK_T', 0.6), AIR_AT = MG('AIR_AT', 1);
// (AIR_ARR: how long before the ball a man who can beat it there aims to arrive. At 0.12 s a corner running stride for
// stride with a go route throttled down to 5.5-6.5 yd/s to arrive WITH the ball, gave up the step he had, and it was a
// coin flip at the catch: deep balls were caught 30-50% however well covered.)
const AIR_ARR = MG('AIR_ARR', 0.12), CATCH_OOB = MG('CATCH_OOB', 1), END_IN = MG('END_IN', 0.8), BEATEN = MG('BEATEN', 1), BEATEN_YD = MG('BEATEN_YD', 1.0), BEATEN_T = MG('BEATEN_T', 0.35), BEATEN_FLIGHT = MG('BEATEN_FLIGHT', 1.0), BEATEN_DEPTH = MG('BEATEN_DEPTH', 12), POS = MG('POS', 1), POS_R = MG('POS_R', 1.2), POS_T = MG('POS_T', 0.3), POS_ADV = MG('POS_ADV', 1.5);
const CATCH_SECURE = globalThis.CATCH_SECURE === undefined ? 0.2 : globalThis.CATCH_SECURE;
const CATCH_SLOPE = globalThis.CATCH_SLOPE === undefined ? 0.65 : +globalThis.CATCH_SLOPE;
const PLACE = globalThis.PLACE === undefined ? 1.0 : +globalThis.PLACE, TRAFFIC = globalThis.TRAFFIC === undefined ? 0.4 : +globalThis.TRAFFIC;
const CATCH_BASE = globalThis.CATCH_BASE || 0.80, CATCH_OPEN = globalThis.CATCH_OPEN === undefined ? 1.0 : globalThis.CATCH_OPEN;
const CATCH_BLOCK_WAIT = globalThis.CATCH_BLOCK_WAIT === undefined ? 0.7 : globalThis.CATCH_BLOCK_WAIT;
// TRACKING THE BALL (TRACK, 3 Oct). Every defender knew exactly where the ball would come down the moment he saw it
// thrown and ran straight there, so on a deep ball every man in range arrived and even a receiver who had beaten his
// man clean was in traffic at the catch (open at the catch: 23-49% of deep balls). A defender reads the throw from the
// receiver: his first guess is where the man's route takes him when the ball gets there - not the lead, not the back
// shoulder, not the miss - and he finds the real spot over the first TRACK_K of the flight, more slowly the further
// he is from it (TRACK_FAR); a man far from the ball also starts later (AIR_FAR). The receiver already found it only
// at READ_BALL of the flight. So a ball put where only the receiver can get it is a step on the defender.
const EYE_HOLD = MG('EYE_HOLD', 0.08), EYE_EVEN = MG('EYE_EVEN', 0.25);
const TRACK = MG('TRACK', 1), TRACK_K = MG('TRACK_K', 0.55), TRACK_FAR = MG('TRACK_FAR', 0.5), AIR_FAR = MG('AIR_FAR', 0.3);
function airThink(W) {
  const P = W.pass, t = W.t, H = P.hold;
  if (H) P.land = { x: P.target.x, y: P.target.y };          // (the ball is on him: everyone converges on the man)
  if (TRACK && P.target && P.routeAt !== P.throwT) { P.routeAt = P.throwT; P.routeSpot = routeAhead(P.target, Math.max(P.arriveT - P.throwT, 0.05)); }
  const flight = Math.max(P.arriveT - P.throwT, 0.05);
  // HIS EYES (EYE_HOLD, 3 Oct): a man reading the QB reads his eyes. A QB who looks him off and comes back late (his
  // read: the eye discipline of a good passer) has him a beat late on the ball; one who stares his man down has him
  // leaning there already. Up to EYE_HOLD s, nothing at EYE_EVEN (about a standard QB).
  const eyeSkill = clamp(((P.read === undefined ? 0.6 : P.read) - 0.5) / 0.45, 0, 1);
  for (const d of W.defs) {
    if (d.engs.length) continue;
    if (H && d === H.hitter) { const m = P.target, dx = m.x + m.vx * 0.1 - d.x, dy = m.y + m.vy * 0.1 - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; d.tx = m.x; d.ty = m.y; continue; }
    const tr = P.target;
    const watching = AIR_SEE && d.eyes === 'qb' && !isRusher(d);
    const react = (watching ? AIR_SEE * (d.cov || 1) * (d.sitting ? SIT_BREAK : 1) : (d.eyes === 'man' ? (d.topSees ? MAN_TOP_REACT : 0.6) : isRusher(d) ? 0.3 : 0.2) * (d.cov || 1) * (d.sitting ? SIT_BREAK : 1) + (d.lapse ? d.lapse.by * 0.5 : 0))          // (a better cover man sees it sooner)
      + (EYE_HOLD && watching ? EYE_HOLD * (eyeSkill - EYE_EVEN) : 0);
    // (BEATEN, 3 Oct: a man the receiver is already past when the ball leaves - the receiver between him and where it
    // comes down, and him a yard or more further from it - has his back to it: he finds it late, over his shoulder, and
    // then he can only run after the man. He used to break on the ball like everyone else and cut under it to the spot,
    // so a man beaten clean at the throw was on him at the catch: open at the throw meant little.)
    if (BEATEN && tr && d.beatenAt !== P.throwT) {
      d.beatenAt = P.throwT;
      const rx = tr.x - d.x, ry = tr.y - d.y, lx = P.land.x - d.x, ly = P.land.y - d.y;
      // (a ball he has to find over his shoulder: one that hangs and comes down down the field. On a slant a trailing
      // corner is still right there: applied to every throw, it turned short catches into long runs.)
      d.beaten = !isRusher(d) && P.arriveT - P.throwT >= BEATEN_FLIGHT && P.land.y >= BEATEN_DEPTH && rx * lx + ry * ly > 0 && hyp(lx, ly) > hyp(P.land.x - tr.x, P.land.y - tr.y) + BEATEN_YD;
    }
    const beaten = BEATEN && d.beaten && d.beatenAt === P.throwT;
    if (t - P.throwT < react + (beaten ? BEATEN_T : 0) + (TRACK && !H ? AIR_FAR * clamp((hyp(P.land.x - d.x, P.land.y - d.y) - 10) / 15, 0, 1) : 0)) {
      // HE HAS NOT SEEN IT YET: he keeps playing his man, or settles on his spot. (He used to carry on at whatever
      // velocity he had when the ball left: a corner jogging back to his spot ran nine yards into the backfield.)
      if (d.job === 'man' && d.manP && !isRusher(d)) { const g = coverTarget(W, d); if (g) manMove(d, g); }
      else if (!isRusher(d)) { const dx = d.tx - d.x, dy = d.ty - d.y, dd = hyp(dx, dy), sp = Math.min(hyp(d.wantV[0], d.wantV[1]), d.vmax * clamp(dd / 1.2, 0, 1)); d.wantV = dd > 0.05 ? [dx / dd * sp, dy / dd * sp] : [0, 0]; }
      continue;
    }
    const left = Math.max(P.arriveT - t, 0.05);
    const dReal = hyp(P.land.x - d.x, P.land.y - d.y);
    // (where he thinks it is coming down)
    let G = P.land;
    if (TRACK && !H && P.routeSpot) {
      const far = clamp(dReal / 20, 0, 1), k = clamp((t - P.throwT - react) / (flight * TRACK_K * (1 + TRACK_FAR * far)), 0, 1);
      G = { x: P.routeSpot.x + (P.land.x - P.routeSpot.x) * k, y: P.routeSpot.y + (P.land.y - P.routeSpot.y) * k };
    }
    const d0 = hyp(G.x - d.x, G.y - d.y);
    if (dReal < POS_R) { if (d.setFor !== P.throwT) { d.setFor = P.throwT; d.setT = t; } } else if (d.setFor === P.throwT) d.setFor = -1;      // (when he got set on the spot)
    if (beaten) { const dx = tr.x + tr.vx * 0.15 - d.x, dy = tr.y + tr.vy * 0.15 - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; d.tx = tr.x; d.ty = tr.y; continue; }
    if (watching && d.broke === undefined) { d.broke = t; if (d0 < 14) d.driveUntil = t + BREAK_T; }
    if (AIR_PLAY && d0 < d.vmax * 0.9 * (left - AIR_EARLY)) {
      // HE WILL BE THERE BEFORE THE BALL: he goes to where it comes down and plays it there, timing his arrival and
      // drifting with the receiver once he is on the spot. (He used to run on through at full speed to a point past
      // it, so a safety who beat the ball there by half a second was four yards beyond it when it arrived.)
      const dx = G.x - d.x, dy = G.y - d.y;
      if (d0 < 0.7) d.wantV = tr ? (PLAY_BALL ? [tr.vx * 0.35 + (tr.x - d.x) * 1.5, tr.vy * 0.35 + (tr.y - d.y) * 1.5] : [tr.vx * 0.35, tr.vy * 0.35]) : [0, 0];      // (on the spot: he crowds the receiver's hands, he does not stand off)
      else { const sp = clamp(d0 / Math.max(left - AIR_ARR, 0.08), d.vmax * 0.5, d.vmax); d.wantV = [dx / d0 * sp, dy / d0 * sp]; }
      d.tx = G.x; d.ty = G.y;
      continue;
    }
    // late or just in time: break on the ball at full speed, to where the receiver will be as it arrives (a step past the spot)
    const lead = tr ? (AIR_AT ? clamp(d0 / d.vmax - left, 0, 0.3) : 0.3) : 0;
    let L = { x: G.x + (tr ? tr.vx * lead : 0), y: G.y + (tr ? tr.vy * lead : 0) };
    // THE RALLY (6 Oct). A man who will not get there until well after the ball does is not playing the catch, he is
    // playing the run after it: he takes the angle to where he can meet the receiver turning up the field from the
    // catch, not to the spot he will have left. (Everyone ran at the spot of a hitch on the sideline and then chased it
    // up the white line from behind: 20 yd after the catch on the user's "wide open on the sidelines".)
    if (RALLY && tr && !H && d0 / d.vmax > left + RALLY_LATE && G.y > -2 && Math.abs(G.x) > SIDE - RALLY_SIDE) {   // (by the sideline, where up the field is the only way he can go)
      const up = Math.min(tr.vmax || 8, 8.5) * 0.92, side = 1;
      for (let tau = left + 0.2; tau <= left + 3; tau += 0.1) {
        const run = Math.max(0, tau - left - 0.25) * up;
        const q = { x: G.x * (side ? 1 : 1), y: G.y + run };
        if (hyp(q.x - d.x, q.y - d.y) <= d.vmax * 0.95 * (tau - RALLY_REACT)) { L = q; break; }
      }
    }
    const dx = L.x - d.x, dy = L.y - d.y, dd = hyp(dx, dy);
    let sp = dd > 1.2 ? d.vmax : d.vmax * 0.6;
    // THE HIT. He cannot beat the ball there, but he can be there as it arrives: a safety (a backer, sometimes a
    // corner) does not pull up beside the receiver, he runs through him at the catch.
    if (HIT && tr && HIT_ROLE[d.role] && (dd - 1.0) / d.vmax <= left + HIT_WIN * HIT_REACH[d.role]) { sp = d.vmax; d.hitRun = t; }
    // (and nobody slows down to run alongside: a man near the receiver closes all the way onto his hands)
    if (PLAY_BALL && tr && !isRusher(d)) { sp = d.vmax; if (dd < 0.6) { d.wantV = [tr.vx + dx * 4, tr.vy + dy * 4]; d.tx = L.x; d.ty = L.y; continue; } }
    d.wantV = dd > 0.1 ? [dx / dd * sp, dy / dd * sp] : [0, 0]; d.tx = L.x; d.ty = L.y;
  }
  const r = P.target;
  if (r && H) r.wantV = [r.vx * 0.9, r.vy * 0.9];          // (the ball in his hands, putting it away)
  else if (r) {                                                 // the target comes back to it or runs under it
    const seen = !P.aim || P.tip || t - P.throwT >= READ_BALL * (P.arriveT - P.throwT);
    const L = seen ? P.land : P.aim, dx = L.x - r.x, dy = L.y - r.y, dd = hyp(dx, dy), left = Math.max(P.arriveT - t, 0.05);
    const sp = Math.min(r.vmax, dd / left + 0.5);
    r.wantV = dd > 0.1 ? [dx / dd * sp, dy / dd * sp] : [0, 0];
  }
  for (const p of W.off) if (p !== r && p !== W.qb && released(W, p)) p.wantV = followPath(p, p.route, p.vmax * 0.8, p.route.finish === 'terminal', routeBrake(p), routeKeep(p));
  W.qb.wantV = [0, 0];
  const k = clamp((t - P.throwT) / Math.max(P.arriveT - P.throwT, 0.05), 0, 1);
  W.ball.x = P.from.x + (P.land.x - P.from.x) * k; W.ball.y = P.from.y + (P.land.y - P.from.y) * k;
  if (H) { W.ball.x = r.x; W.ball.y = r.y; if (hyp(H.hitter.x - r.x, H.hitter.y - r.y) < 1.15 || t >= P.arriveT) settleCatch(W); return; }
  if (t >= P.arriveT) settleCatch(W);
}
// where the ball comes down: a catch, a drop, a break-up or a pick, by the trainer's contest curve
// THE INTERCEPTION. The defender has the ball: he catches it where it came down and runs it back the other way until
// someone on the offence gets him down, he steps out, or he scores. The offence's play is worth 0 either way; the
// return is in result.returnYards. (Before, the play simply stopped with the ball hanging beside him.)
const INT_RETURN = globalThis.INT_RETURN === undefined ? 1 : globalThis.INT_RETURN, RET_MAX = 13;
// THE HIT AT THE CATCH. A defender arriving at speed as the ball does (within HIT_WIN seconds of it, closing on the
// receiver at HIT_SPEED or more, so not a man trailing him) hits him as he catches it:
//   the ball comes out     often for a safety, less for a backer, least for a corner; harder hits and worse hands more
//   or he holds on         and is down where he caught it (no run after the catch)
//   or the hit misses      the defender is on the ground and the receiver is running: the price of going for it
// (HIT_K: a safety arriving with the ball knocked it out 62% of the time, a backer 34%, a corner 22%; second only to the
// watchers in what it cost the 10-15 yd ball. About a third for a safety now.)
const HIT = globalThis.HIT === undefined ? 1 : +globalThis.HIT, HIT_WIN = MG('HIT_WIN', 0.30), HIT_SPEED = MG('HIT_SPEED', 4.0), HIT_STICK = MG('HIT_STICK', 0.78), HIT_K = MG('HIT_K', 0.55);
const CATCH_EDGE = MG('CATCH_EDGE', 0.5);
const PLAY_BALL = globalThis.PLAY_BALL === undefined ? 1 : +globalThis.PLAY_BALL, LUNGE = MG('LUNGE', 0.45), RAKE = MG('RAKE', 0.2), RAKE_R = MG('RAKE_R', 1.5), WRAP = MG('WRAP', 0.45);
const HIT_ROLE = { S: 0.62, LB: 0.34, CB: 0.22 }, HIT_REACH = { S: 2.0, LB: 1.0, CB: 0.85 }, HIT_MIN = { S: 3.0, LB: 4.0, CB: 4.0 };      // (a safety has the longest run at him)
const RET_TACK = { WR: 0.5, TE: 0.65, RB: 0.68, FB: 0.72, QB: 0.45, OL: 0.75 }, RET_GRACE = 0.7;      // (nobody tackles him in the moment he catches it)
function startReturn(W, d) {
  const P = W.pass;
  // (a pick made out of bounds - over the sideline or past the end line - is an incomplete pass)
  if (CATCH_OOB && (Math.abs(d.x) > SIDE || d.y > (W.opts.goal || 59) + 10)) return passDone(W, 'incomplete', { missKind: 'out' });
  P.result = 'intercepted'; P.picker = d; P.byLabel = d.label; P.pickT = W.t; P.pickAt = { x: d.x, y: d.y };
  W.events.push({ t: W.t, kind: 'intercepted', who: d.label });
  if (!INT_RETURN) { endPlay(W, 'intercepted', null); W.result.yards = 0; return; }
  for (const e of W.engs.slice()) releaseEng(W, e, false);
  W.phase = 'ret'; W.rb = d; W.ball.carrier = d.id; W.ret = { t0: W.t, d, head: null, headT: -9 };
  d.plan = null; d.stun = 0;
}
function returnThink(W) {
  const R = W.ret, r = R.d, t = W.t;
  const chase = W.off.filter((p) => !p.down).map((p) => ({ p, dd: hyp(p.x - r.x, p.y - r.y) })).sort((a, b) => a.dd - b.dd);
  // he looks at the ways back up the field (toward the other goal line) and takes the one nobody can cut off soonest
  if (!R.head || t - R.headT > 0.3) {
    let best = null, bs = -1e9;
    for (const deg of [-75, -50, -25, 0, 25, 50, 75]) {
      const a = deg * Math.PI / 180, hx = Math.sin(a), hy = -Math.cos(a);
      let m = 9;
      for (const k of [0.4, 0.8, 1.2]) {
        const px = r.x + hx * r.vmax * k, py = r.y + hy * r.vmax * k;
        if (Math.abs(px) > SIDE - 1) { m = Math.min(m, -0.6); continue; }
        for (const c of chase.slice(0, 7)) m = Math.min(m, Math.max(0, hyp(c.p.x + c.p.vx * 0.15 - px, c.p.y + c.p.vy * 0.15 - py) - 1.0) / (c.p.vmax * 0.95) - k);
      }
      const sc = m + 0.3 * Math.cos(a) + (R.head && Math.abs(deg - R.head.deg) < 30 ? 0.12 : 0);
      if (sc > bs) { bs = sc; best = { deg, hx, hy }; }
    }
    R.head = best; R.headT = t;
  }
  const v = r.vmax * 0.9;                                   // (the ball in his hands, a step slower)
  r.wantV = [R.head.hx * v, R.head.hy * v];
  // the offence turns into tacklers: the nearest take an angle on him, the rest trail the play
  chase.forEach((c, i) => {
    const p = c.p, k = i < 6 ? clamp(c.dd / (p.vmax + 2), 0.1, 0.8) : 0, tx = r.x + r.vx * k, ty = r.y + r.vy * k, dx = tx - p.x, dy = ty - p.y, dl = Math.max(hyp(dx, dy), 0.1);
    const sp = (i < 6 ? 1 : 0.55) * p.vmax * (t - R.t0 < 0.5 ? 0.35 : 1);        // (a moment to see that it is the other team's ball)
    p.wantV = [dx / dl * sp, dy / dl * sp];
  });
  // his team-mates turn and run with him
  for (const d of W.defs) if (d !== r) { const dx = r.x + R.head.hx * 4 - d.x, dy = r.y + R.head.hy * 4 - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl * d.vmax * 0.7, dy / dl * d.vmax * 0.7]; }
  W.ball.x = r.x; W.ball.y = r.y;
}
function returnTackles(W) {
  const R = W.ret, r = R.d, P = W.pass;
  const finish = (how, who) => {
    endPlay(W, 'intercepted', who || null);
    P.returnYards = Math.round((P.pickAt.y - r.y) * 10) / 10; P.returnEnd = how; P.returnTackler = who ? who.label : null;
    W.result.yards = 0; W.result.returnYards = P.returnYards; W.result.returnEnd = how;
    W.events.push({ t: W.t, kind: 'return-' + how, who: who ? who.label : r.label, yards: P.returnYards });
  };
  if (Math.abs(r.x) > SIDE) return finish('out', null);
  if (r.y < -(100 - (W.opts.goal || 59))) return finish('touchdown', null);          // the offence's own goal line
  if (W.t - R.t0 > RET_MAX) return finish('down', null);
  if (W.t - R.t0 < RET_GRACE) return;
  for (const p of W.off) {
    if (p.down || p.tkCool > 0) continue;
    const dd = hyp(p.x - r.x, p.y - r.y);
    if (dd > 1.3) continue;
    if (W.R() < (RET_TACK[p.role] || 0.6)) return finish('tackle', p);
    p.tkCool = 0.6; p.stun = 0.4; p.stunF = 0.4; r.stun = 0.2; r.stunF = 0.85;
    W.events.push({ t: W.t, kind: 'return-miss', who: p.label });
  }
}
// how a pass that is not caught ends
function passDone(W, why, extra) { const P = W.pass; P.result = why; Object.assign(P, extra || {}); W.events.push({ t: W.t, kind: why, ...(extra && extra.byLabel ? { who: extra.byLabel } : {}) }); endPlay(W, why, null); W.result.yards = 0; }
// THE HOSPITAL BALL. A catch with a defender bearing down is not over when the ball touches his hands: he has it for
// a moment, and then the man arrives. While it lasts (`P.hold`) the ball is on the receiver, he is putting it away,
// and the hitter runs straight through him. Then: the ball is beaten out (caught first, incomplete), or he holds on
// and is flattened where he stands, or the hit glances off and he is away.
const HIT_HOLD = globalThis.HIT_HOLD === undefined ? 1 : +globalThis.HIT_HOLD, HIT_STICK_S = MG('HIT_STICK_S', 0.92), HIT_LOOSE = MG('HIT_LOOSE', 0.6);
function resolveHold(W) {
  const P = W.pass, r = P.target, H = P.hold, d = H.hitter;
  P.hold = null; P.heldFrom = H.t0; P.heldFor = W.t - H.t0; P.arriveT = W.t;
  let stuck = null;
  const dx = r.x - d.x, dy = r.y - d.y, dl = Math.max(hyp(dx, dy), 0.1);
  if (dl < 1.5 && !d.down && !d.engs.length) {
    const close = Math.max(((d.vx - r.vx) * dx + (d.vy - r.vy) * dy) / dl, H.hc * 0.6);
    const pj = clamp(HIT_K * HIT_ROLE[d.role] * clamp(close / 7, 0.6, 1.25) * (1.35 - 0.7 * r.hands) * (d.hitP || 1) * (1 - 0.45 * clamp(P.heldFor / HIT_LOOSE, 0, 1)), 0, 0.85);
    const out = W.R() < pj;
    P.hitBy = d.label; P.hitSpeed = close;
    W.events.push({ t: W.t, kind: 'hit', who: d.label, on: r.label, speed: Math.round(close * 10) / 10, held: Math.round(P.heldFor * 100) / 100 });
    W.events.push({ t: W.t, kind: 'play-on-ball', who: d.label, on: r.label, how: 'hit', won: out });
    if (out) return passDone(W, 'incomplete', { breaker: d, byLabel: d.label, missKind: 'hit', caughtFirst: true });
    if (W.R() < (d.role === 'S' ? HIT_STICK_S : HIT_STICK)) { stuck = d; P.leveled = true; }
    else { d.stun = 0.8; d.stunF = 0.25; d.tkCool = 0.9; W.events.push({ t: W.t, kind: 'broken', who: d.label, hit: true }); }
  }
  completeCatch(W, r, H.dr, H.sep, stuck);
}
// (both used to start short: securing the catch from 6 yd, full at 14; the tight window from 12 yd. They are for the
// ball down the field: securing it from 12 yd, full at 20; the tight window from 15 yd, full at 23.)
const CATCH_TIGHT = MG('CATCH_TIGHT', 0.45), CATCH_TIGHT_FROM = MG('CATCH_TIGHT_FROM', 15), CATCH_TWO = MG('CATCH_TWO', 0.65), CATCH_SECURE_FROM = MG('CATCH_SECURE_FROM', 12);
function settleCatch(W) {
  const P = W.pass, L = P.land, r = P.target;
  if (P.hold) return resolveHold(W);
  const done = (why, extra) => passDone(W, why, extra);
  if (P.away) return done('incomplete', { away: true });
  if (P.dump) return done('incomplete', { missKind: 'dump' });
  if (P.tip) return done('incomplete', { tipped: true, breaker: P.tip, byLabel: P.tip.label, missKind: 'batted' });
  if (!r) return done('incomplete');
  const dr = hyp(r.x - L.x, r.y - L.y);
  // A catch is not made in an instant: a defender who is a step away and coming hard gets there while the ball is
  // being secured. Each man counts from where he will be in CATCH_SECURE seconds if that is nearer (a man trailing
  // at the receiver's own speed gains nothing by it; a safety breaking downhill on a seam does).
  // (Down the field only, growing from 6 to 14 yd: a short catch is tucked away before anyone arrives.)
  const cs = CATCH_SECURE * clamp((L.y - CATCH_SECURE_FROM) / 8, 0, 1);
  const defs = W.defs.map((d) => ({ d, dd: Math.min(hyp(d.x - L.x, d.y - L.y), cs ? hyp(d.x + d.vx * cs - L.x - (r ? r.vx * cs : 0), d.y + d.vy * cs - L.y - (r ? r.vy * cs : 0)) : 99) })).filter((o) => !o.d.engs.length).sort((a, b) => a.dd - b.dd);
  // (THE LUNGE: a man coming at the ball goes for it: he reaches, dives, goes up. He counts as nearer than he stands)
  if (PLAY_BALL) { for (const o of defs) { const d = o.d, dl = Math.max(hyp(L.x - d.x, L.y - d.y), 0.1), c = (d.vx * (L.x - d.x) + d.vy * (L.y - d.y)) / dl; o.raw = o.dd; if (!isRusher(d)) o.dd = Math.max(0, o.dd - LUNGE * clamp(c / 6, 0, 1) * (d.ball ? Math.sqrt(d.ball) : 1)); } defs.sort((a, b) => a.dd - b.dd); }
  const d1 = defs[0], d2 = defs[1];
  P.dr = dr;
  if (dr > DIVE_R) {                                      // nowhere near him
    if (d1 && d1.dd < 1.2 && W.R() < PICK_ROLL * 0.6) return startReturn(W, d1.d);
    return done('incomplete', { overthrow: true, missKind: 'overthrow' });
  }
  // (a well-placed ball is away from the defender: an accurate passer makes a covered man a yard more open than he is)
  // (and a receiver with great hands plays bigger than the room he has: he wins the ball in traffic)
  // (POSITION, 3 Oct: a man who has been set on the spot since before the ball came down has his body where the ball is
  // going: he plays it as if he were POS_ADV yd nearer. With only the distances at the instant it arrived, a man who had
  // stood there a second lost it half the time to a receiver arriving with the ball, so being covered meant little.)
  const posAdv = POS && d1 && d1.d.setFor === P.throwT && W.t - d1.d.setT >= POS_T ? POS_ADV : 0;
  const sep = (d1 ? d1.dd : 99) - dr - posAdv + PLACE * (P.place || 0) * (dr <= CATCH_R ? 1 : 0) + TRAFFIC * clamp((r.hands - 0.65) / 0.32, -0.6, 1);
  P.posAdv = posAdv;
  P.dr = dr; P.dsep = sep; P.d1 = d1 ? d1.d.label : null; P.dnear = d1 ? (d1.raw === undefined ? d1.dd : d1.raw) : 99;
  // (6 Oct, the user: "a large % of passes are incomplete". 58% complete, college ~62%: a defender within reach broke up
  // 17% of all throws, college ~9%. CATCH_EDGE: the man the ball is thrown to is the one who knows where it is going -
  // he wins an even ball a little more often than the man reacting to him.)
  let p = 1 / (1 + Math.exp(-(sep + CATCH_EDGE) / CATCH_SLOPE));          // 1 yd clear ~ 82%, 2 yd ~ 96%, even 50% (before the edge)
  // his hands, in traffic: they count in full with a man within a yard of him and not at all with nobody inside three.
  // (They used to be charged on every ball, on top of the drop roll below: one wide-open throw in eight fell untouched.)
  p = 1 - (1 - p * (CATCH_BASE + (0.98 - CATCH_BASE) * r.hands)) * clamp(1 - (sep - CATCH_OPEN) / 2, 0, 1);
  if (P.kind === 1 && sep < 0.5) p = Math.min(0.95, p + MOSS_CATCH * mossK(r.hands));   // a Moss: he goes over the man
  if (L.y > CATCH_TIGHT_FROM && sep < 1.5) p *= 1 - CATCH_TIGHT * clamp((L.y - CATCH_TIGHT_FROM) / 8, 0, 1);                  // a tight deep window
  if (d2 && d2.dd < dr + 1.5) p *= 1 - CATCH_TWO * clamp(1 - (d2.dd - dr) / 1.5, 0, 1);         // a second man at the ball
  // a jump ball is thrown where only the receiver can high-point it: his hands and his position against the one man
  // on him decide it, the deep-window squeeze above does not apply, and a miss is far more often batted than picked
  if (P.jump) { p = clamp(0.19 + 0.25 * (r.hands - 0.5) + 0.07 * clamp(sep, -2, 2), 0.07, 0.42); if (d2 && d2.dd < dr + 1.5) p *= 1 - 0.5 * clamp(1 - (d2.dd - dr) / 1.5, 0, 1); }
  if (d1 && d1.dd < dr + 2 && d1.d.cov) p *= clamp(1 - CONTEST * (1 - d1.d.cov), 0.5, 1.1);          // the man on him: a better cover man gets a hand in more often
  if (dr > CATCH_R) p *= 0.55;                             // a diving catch
  const caught = W.R() < p;
  if (!caught) {
    if (d1 && d1.dd < 1.6 && W.R() < PICK_ROLL * PICK[P.kind] * (1 - p) * (P.jump ? 1.4 : 1) * (d1.d.ball || 1)) return startReturn(W, d1.d);
    // why it fell: a man got a hand in, it was in his hands and he dropped it, or he dived and it was past him
    const brk = d1 && d1.dd < 1.8 ? d1.d : null;
    // (what he did: went up with him for a high ball, or raked at it)
    if (brk) W.events.push({ t: W.t, kind: 'play-on-ball', who: brk.label, on: r.label, how: P.kind === 1 || P.jump || L.y > 15 ? 'jump' : 'swipe', won: true });
    return done('incomplete', { breaker: brk, byLabel: brk ? brk.label : null, missKind: brk ? 'breakup' : dr <= CATCH_R ? 'drop' : 'layout', playHow: brk ? (P.kind === 1 || P.jump || L.y > 15 ? 'jump' : 'swipe') : null });
  }
  if (W.R() < DROP[P.kind] * (1.5 - r.hands)) return done('incomplete', { drop: true, missKind: 'drop' });
  let stuck = null;
  if (HIT && dr <= CATCH_R) {
    let hitter = null, ht = 1e9, hc = 0;
    for (const d of W.defs) {
      if (d.engs.length || d.down || !HIT_ROLE[d.role] || isRusher(d)) continue;
      const dx = r.x - d.x, dy = r.y - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      const close = ((d.vx - r.vx) * dx + (d.vy - r.vy) * dy) / dl;
      if (close < HIT_MIN[d.role]) continue;
      const tau = Math.max(0, dl - 1.0) / close;
      if (tau <= HIT_WIN * HIT_REACH[d.role] && tau < ht) { ht = tau; hitter = d; hc = close; }
    }
    // THE RAKE AND THE WRAP. A man who is on the receiver as he catches it (not arriving at speed: running with him,
    // or on his back) does not escort him: he rakes at the ball while it is being put away, and failing that he has
    // him by the body. The ball comes out (a better pair of hands holds on more), or the receiver is down where he
    // caught it, or he tears loose with the man hanging off him for a moment.
    if (!hitter && PLAY_BALL) {
      let near = null, nd = RAKE_R;
      for (const d of W.defs) { if (d.engs.length || d.down || !HIT_ROLE[d.role] || isRusher(d)) continue; const dl = hyp(r.x - d.x, r.y - d.y); if (dl < nd) { nd = dl; near = d; } }
      if (near) {
        const pr = clamp(RAKE * (1 - 0.5 * nd / RAKE_R) * Math.sqrt(near.ball || 1) * (1.35 - 0.7 * r.hands), 0, 0.5);
        const out = W.R() < pr;
        W.events.push({ t: W.t, kind: 'play-on-ball', who: near.label, on: r.label, how: 'rake', won: out });
        if (out) return done('incomplete', { breaker: near, byLabel: near.label, missKind: 'breakup', playHow: 'rake' });
        P.rakedBy = near.label;
        if (W.R() < WRAP * (near.tack || 0.9) * (1 - 0.35 * nd / RAKE_R)) { stuck = near; P.hitBy = near.label; P.wrapped = true; }
        else { near.stun = Math.max(near.stun || 0, 0.25); near.stunF = 0.6; }
      }
    }
    // (he is not there yet: the receiver has the ball for the moment it takes him to arrive)
    if (hitter && HIT_HOLD && ht > 0.08) {
      P.hold = { hitter, t0: W.t, dr, sep, hc }; P.arriveT = W.t + ht + 0.2;
      W.events.push({ t: W.t, kind: 'hands-on', who: r.label });
      return;
    }
    if (hitter) {
      const pj = clamp(HIT_K * HIT_ROLE[hitter.role] * clamp(hc / 7, 0.6, 1.25) * (1.35 - 0.7 * r.hands) * (hitter.hitP || 1) * (1 - 0.4 * ht / (HIT_WIN * HIT_REACH[hitter.role])), 0, 0.85);
      P.hitBy = hitter.label; P.hitSpeed = hc;
      W.events.push({ t: W.t, kind: 'hit', who: hitter.label, on: r.label, speed: Math.round(hc * 10) / 10 });
      W.events.push({ t: W.t, kind: 'play-on-ball', who: hitter.label, on: r.label, how: 'hit', won: false });
      if (W.R() < pj) return done('incomplete', { breaker: hitter, byLabel: hitter.label, missKind: 'hit' });
      if (W.R() < HIT_STICK) stuck = hitter;
      else { hitter.stun = 0.8; hitter.stunF = 0.25; hitter.tkCool = 0.9; W.events.push({ t: W.t, kind: 'broken', who: hitter.label, hit: true }); }
    }
  }
  completeCatch(W, r, dr, sep, stuck);
}
function completeCatch(W, r, dr, sep, stuck) {
  const P = W.pass;
  // (OUT OF BOUNDS, 3 Oct: a receiver past the sideline caught the ball and the play went on - 2.1% of catches, 9.7 yd
  // each - while the defender was held at the line. No feet in, no catch.)
  if (CATCH_OOB && (Math.abs(r.x) > SIDE || r.y > (W.opts.goal || 59) + 10)) return passDone(W, 'incomplete', { missKind: 'out' });
  // the catch: he is the ball carrier now, the rest of the offence blocks for him
  P.result = 'caught'; P.catchName = dr > CATCH_R ? 'diving' : P.kind === 3 ? 'back shoulder' : (P.kind === 1 && sep < 0.5 && mossK(r.hands) >= 0.5) ? 'moss' : hyp(r.vx, r.vy) > 5 ? 'leading' : 'normal';
  P.catchT = W.t; P.catchAt = { x: r.x, y: r.y };
  W.events.push({ t: W.t, kind: 'catch', who: r.label, catchType: P.catchName });
  if (P.catchName === 'diving') { endPlay(W, 'tackle', null); W.result.yards = r.y; W.rb = r; return; }
  if (stuck) { W.rb = r; W.maxY = r.y; W.ball.carrier = r.id; P.stuck = true; r.vx *= 0.4; r.vy *= 0.4; endPlay(W, 'tackle', stuck); W.result.yards = r.y; return; }      // held on, and down where he caught it
  W.rb = r; W.phase = 'run'; W.handoffT = W.t; W.maxY = r.y; W.ball.carrier = r.id;
  r.vmax *= 0.89;                                          // carrying the ball, he is a step slower
  const th = Math.atan2(r.vx, Math.max(r.vy, 0.5));
  W.lane = { theta: th, th1: th, s1: 0, th2: th, since: W.t, ey0: 0, locked: W.t + 0.3, pts: null };
  // (short of the sticks when it matters he knows where the line is as he catches it: he picks his way then, instead of
  // carrying on across the field for a third of a second first)
  const stk = sticksWorth(W, r);
  if (stk > 0) {
    let best = null, bs = -1e9;
    for (const f of evalPaths(W).out) { const s = f.ey + stk * f.pS - 0.4 * Math.abs(f.th1 - th); if (s > bs) { bs = s; best = f; } }
    if (best) W.lane = { theta: best.th1, th1: best.th1, s1: best.s1, th2: best.th2, since: W.t, ey0: best.ey, locked: W.t + 0.15, pts: best.pts };
  }
  W.aim = { x: r.x, y: r.y + 6 };
  W.blockers = W.off.filter((p) => p !== r && p !== W.qb);
  // (the other receivers were running routes with their backs to the ball: it is a moment before they turn and block.
  // They used to lock on at the instant of the catch, so a safety standing beside a receiver was blocked out of the play.)
  for (const b of W.blockers) { b.assign = -1; if (!b.engs.length) b.noEng = Math.max(b.noEng || 0, CATCH_BLOCK_WAIT); }
  for (const d of W.defs) { d.plan = null; d.gamble = null; d.cRunForce = 1; }
  // A SAFETY IN RANGE DOES NOT RUN ALONGSIDE: for the next moment he goes straight at the man with the ball
  if (HIT) for (const d of W.defs) if (d.role === 'S' && !d.down && !d.engs.length && !(d.stun > 0) && hyp(d.x - r.x, d.y - r.y) < HUNT_R) d.huntUntil = W.t + HUNT_T;
}
const RUSH_BURST = globalThis.RUSH_BURST === undefined ? 0.7 : globalThis.RUSH_BURST;
const SACK_ODDS = globalThis.SACK_ODDS || 0.88, RUSH_LEAD = globalThis.RUSH_LEAD === undefined ? 0.45 : globalThis.RUSH_LEAD;
function passTackles(W) {
  // a free rusher who gets to the QB with the ball sacks him
  if (W.phase !== 'pre' || W.dead) return;
  const qb = W.qb;
  for (const d of W.defs) {
    // (a blocked rusher who has been driven into him gets a hand on him now and then)
    if (RUSH_EACH && d.engs.length && isRusher(d) && !d.down && !(d.tkCool > 0) && hyp(d.x - qb.x, d.y - qb.y) < 1.15) {
      if (W.R() < POCKET_SACK) { W.pass.sackBlocker = d.engs[0].b.label; W.pass.sackerFree = false; W.rb = qb; W.pass.sacked = true; W.pass.sacker = d; W.pass.pocketSack = true; W.events.push({ t: W.t, kind: 'sack', who: d.label }); endPlay(W, 'sack', d); W.result.yards = qb.y; return; }
      d.tkCool = 0.4;
    }
    if (d.engs.length || d.down || d.tkCool > 0) continue;
    if (d.biteT !== undefined && W.t - d.biteT < 0.2) continue;          // (he is hitting the back he thinks has the ball)
    if (hyp(d.x - qb.x, d.y - qb.y) < (hyp(d.vx, d.vy) > 5 ? SACK_REACH : 1.1)) {     // (a rusher at speed reaches out for him)
      // (THE POCKET PASSER gets rid of it. His setting says he leaves only when he is made to and then throws it
      // away, but he was sacked on 46% of the times he left and got rid of it on 17%: he is too slow to get outside
      // the tackles, where a throw-away is allowed, and from inside them he dumped it only against a man he had
      // watched come free for half a second. With a man he can see about to have him he puts it at a receiver's
      // feet, `dump` of the time.)
      const sure = W.scrS.dump && W.pass.scramble && qbSees(W, d);
      if (DUMP && !W.pass.dumpTried && (sure || (d.freeAt !== undefined && W.t - d.freeAt >= DUMP_SEEN && qbSees(W, d) && (!d.everBlocked || (W.pass.scramble && W.t - W.pass.scrambleT >= DUMP_RUN))))) { W.pass.dumpTried = true; if (W.R() < Math.max(W.pass.poise || 0.55, sure ? W.scrS.dump : 0) && dumpIt(W)) return; }
      // (a rusher he has seen coming he can make miss: more often the better his legs)
      // (how often is his scramble setting: all of it against a man he has watched come, most of it once he is already
      // moving away from the rush, a quarter of it against a man he never felt)
      const seenIt = QB_ELUDE && d.freeAt !== undefined && W.t - d.freeAt >= 0.45 && qbSees(W, d);
      const elude = QB_ELUDE ? W.scrS.elude * (seenIt ? 1 : W.pass.scramble && qbSees(W, d) ? ELUDE_MOVING : ELUDE_BLIND) : 0;
      if (W.R() < SACK_ODDS * (1 - elude)) { const bl = W.off.find((b) => b.passMan === d.id); W.pass.sackBlocker = bl ? bl.label : null; W.pass.sackerFree = !d.everBlocked; W.rb = qb; W.pass.sacked = true; W.pass.sacker = d; W.events.push({ t: W.t, kind: 'sack', who: d.label }); endPlay(W, 'sack', d); W.result.yards = qb.y; return; }
      d.tkCool = 0.6; d.stun = 0.45; d.stunF = 0.4; W.pass.eluded = (W.pass.eluded || 0) + 1; W.events.push({ t: W.t, kind: 'broken', who: d.label, qb: true });
    }
  }
}

// ================================================================ THE KICKING GAME (3 Oct)
// Kickoffs (deep, squib, onside), punts and field goals, played out like a snap: the snap and the rush, the ball in the
// air, the coverage running down its lanes, the return team setting its blocks, the returner reading the field, the
// tackle. B.simulateKick(seed, opts) plays one; fakes are ordinary snaps (k-fake_* plays against the st_* calls, below).
// The kick world is drawn from the RECEIVING team's side: they are side 'O' and run up the field (+y); y = 0 is their
// own goal line and y = 100 the far one. The kicking team is side 'D'. (The film's 'offense' is the receiving team.)
//   opts.kind     'kickoff' | 'punt' | 'fg' | 'pat'
//   opts.kick     kickoff: 'deep' | 'squib' | 'onside'
//   opts.call     the receiving team's call: kickoff 'return' | 'hands'; punt 'return' | 'block' | 'safe'; fg/pat 'block' | 'safe'
//   opts.goal     punt/fg/pat: yards from the line of scrimmage to the goal line the kicking team is going for (as a snap)
//   opts.from     kickoff: the kicking team's yard line (35)
//   opts.kicker / opts.punter  { power, accuracy } (0-100)
//   opts.ratings  { kick: <the kicking team's unit ratings>, ret: <the receiving team's> } (qb rb wr ol dl lb db, numbers)
//   opts.returner the returner's rating (default: the receiving team's backs)
// W.kick.result: { possession: 'receiving' | 'kicking', ballOn (that team's own yard line), points: { kicking, receiving },
//   touchback, safety, td } and W.kick.outcome, the story: 'touchback' 'return' 'fair catch' 'downed' 'out of bounds'
//   'muffed' 'blocked' 'onside recovered' 'onside lost' 'good' 'no good'.
const PUNT_GROSS = RG('PUNT_GROSS', 42.5), KICK_SHED = RG('KICK_SHED', 0.8), KICK_SHED_P = RG('KICK_SHED_P', 1.8);
const KICK_TYPES = { kickoff: [['deep', 'Deep kick'], ['squib', 'Squib kick'], ['onside', 'Onside kick']], punt: [['punt', 'Punt']], fg: [['kick', 'Field goal']], pat: [['kick', 'Extra point']] };
const KICK_CALLS = { kickoff: [['return', 'Return'], ['hands', 'Hands team']], punt: [['return', 'Punt return'], ['block', 'Punt block'], ['safe', 'Punt safe']], fg: [['block', 'Field goal block'], ['safe', 'Field goal safe']], pat: [['block', 'Block'], ['safe', 'Safe']] };
const ONSIDE_HANDS = RG('ONSIDE_HANDS', 0.22), ONSIDE_F = RG('ONSIDE_F', 1.1), ONSIDE_LATE = RG('ONSIDE_LATE', 0.4), KO_DEEP = RG('KO_DEEP', 67), KO_TB = RG('KO_TB', 25), PUNT_TB = RG('PUNT_TB', 20), KO_OOB = RG('KO_OOB', 35), KICK_G = 10.7;
// the rush on a punt or a kick: how long a protector holds his man, and how close a man has to be to the ball to get a hand on it
// (6 Oct, the user: "way too many kicks blocked": 5% of field goals and extra points against a block call, 3% of all
// field goals; college blocks about 1.5% of field goals and under 1% of extra points. KB_FG 0.17 -> 0.07, FG_TIP 0.009 -> 0.004.)
const FG_ANGLE = RG('FG_ANGLE', 32), FG_REACH = RG('FG_REACH', 2.8), KB_FG = RG('KB_FG', 0.07), FG_TIP = RG('FG_TIP', 0.004);
const KB_HOLD0 = RG('KB_HOLD0', 1.2), KB_HOLD1 = RG('KB_HOLD1', 2.8), KB_REACH = RG('KB_REACH', 1.25), KB_ODDS = RG('KB_ODDS', 0.33);
// the returner: how near the first cover man may be when the punt comes down before he calls a fair catch
const FAIR_R = RG('FAIR_R', 4.1), MUFF = RG('MUFF', 0.012), KNEEL_DEEP = RG('KNEEL_DEEP', 3.0);
// the field goal: spread of the kick (degrees) at a 75 accuracy, and how far a 75 leg carries it
const FG_SIG = RG('FG_SIG', 4.0), FG_SIG_K = RG('FG_SIG_K', 0.085), FG_RANGE = RG('FG_RANGE', 55), FG_RANGE_K = RG('FG_RANGE_K', 0.4);
const TK_APPROACH = RG('TK_APPROACH', 0.8), LANE_KEEP = RG('LANE_KEEP', 0.55), PUNT_LANES = RG('PUNT_LANES', 13), AVOID_BLK = RG('AVOID_BLK', 1.0), AVOID_BLK_R = RG('AVOID_BLK_R', 2.0), RET_SET = RG('RET_SET', 16), RET_SET_P = RG('RET_SET_P', 6);
const kRate = (v, d) => (typeof v === 'number' && isFinite(v) ? clamp(v, 30, 99) : d);

function createKickWorld(seed, opts) {
  opts = opts || {};
  BOUNDS_ON = false;   // (a kick plays as it did before the in-bounds rule, whatever was played before it)
  const kind = KICK_CALLS[opts.kind] ? opts.kind : 'punt';
  const call = (KICK_CALLS[kind].find((q) => q[0] === opts.call) || KICK_CALLS[kind][0])[0];
  const style = kind === 'kickoff' ? (KICK_TYPES.kickoff.find((q) => q[0] === opts.kick) || KICK_TYPES.kickoff[0])[0] : KICK_TYPES[kind][0][0];
  let mix = 2166136261; for (const ch of 'kick|' + kind + '|' + style + '|' + call) mix = Math.imul(mix ^ ch.charCodeAt(0), 16777619) >>> 0;
  const R = mulberry32(((seed * 9973 + 17) ^ mix) >>> 0), J = (a) => (R() * 2 - 1) * a, U = (a, b) => a + R() * (b - a);
  const L = kind === 'kickoff' ? 100 - clamp(opts.from || 35, 1, 60) : kind === 'pat' ? clamp(opts.goal || 3, 1, 20) : clamp(opts.goal || 60, 1, 99);
  const W = {
    seed, R, t: 0, tick: 0, players: [], engs: [], events: [], frames: [], dbg: [], hist: [],
    phase: 'pre', handoffT: -1, dead: false, deadT: 0, result: null,
    lane: { theta: 0, th1: 0, s1: 0, th2: 0, since: 0, locked: 0, pts: null }, laneFan: null, cache: null, cutCount: 0,
    opts: Object.assign({}, opts, { goal: 100 }), mix, frameBallZ: [],
    play: { id: 'kick-' + kind, name: KICK_TYPES[kind][0][1], kick: true }, fl: 1, tech: 'normal', commit: 'normal', line: 'normal', targets: {}, aim: { x: 0, y: L },
  };
  const T = { kick: ratingsOf(opts.ratings && opts.ratings.kick), ret: ratingsOf(opts.ratings && opts.ratings.ret) };
  const kicker = { power: kRate(opts.kicker && opts.kicker.power, 75), accuracy: kRate(opts.kicker && opts.kicker.accuracy, 75) };
  const punter = { power: kRate(opts.punter && opts.punter.power, 75), accuracy: kRate(opts.punter && opts.punter.accuracy, 75) };
  W.kick = { kind, style, call, L, kRat: kicker, pRat: punter, z: 0, events: [], outcome: null, result: null };
  W.tune = { prior: 0, press: 6, margin: U(0.5, 0.9), juke: 1, power: 1, lag: 1 + Math.floor(R() * 3) };
  function add(side, role, label, x, y, extra) {
    const b = BODY[role];
    const p = Object.assign({
      id: W.players.length, side, role, label, x: x + J(0.15), y: y + J(0.15), vx: 0, vy: 0,
      fx: 0, fy: side === 'O' ? 1 : -1, vmax: b.vmax * (1 + J(0.02)), amax: b.amax, mass: b.mass,
      r: b.r, tack: b.tack, engs: [], wantV: [0, 0], stun: 0, stunF: 1, tkCool: 0, diveT: 0, assign: -1,
      plan: null, planT: 0, cRun: 1, r0: 0, x0: x, y0: y, tx: x, ty: y, engA: 0, down: false,
    }, extra || {});
    W.players.push(p);
    return p;
  }
  // a special-teams man's speed, tackling and blocking come from his own team's unit ratings
  const rate = (p, TT) => {
    const g = p.role === 'RB' ? TT.rb : p.role === 'WR' ? TT.wr : p.role === 'CB' || p.role === 'S' ? TT.db : TT.lb;
    p.vmax *= rt(g, 1, 1.035); p.amax *= rt(g, 1, 1.06); p.tack *= rt(g, 1, 1.07); p.wrapSk = rt(g, 0, 1);
    p.grade = clamp(rt(g, 1.0, 1.25) + J(0.12), 0.6, 1.6); p.hands = clamp(rt(g, 0.7, 0.9) + J(0.08), 0.3, 1);
  };
  const K = (role, label, x, y, ex) => { const p = add('D', role, label, x, y, ex); rate(p, T.kick); return p; };
  const O = (role, label, x, y, ex) => { const p = add('O', role, label, x, y, ex); rate(p, T.ret); return p; };
  const spec = (role, label, x, y) => { const p = add('D', 'QB', label, x, y, { spec: role }); p.tack = 0.42; p.vmax = 6.8; return p; };
  if (kind === 'kickoff') {
    // the kicking team: the kicker seven yards back, five men either side a few yards behind the ball (an onside kick
    // bunches them to one side)
    const s = R() < 0.5 ? -1 : 1; W.kick.side = s;
    W.kick.kicker = spec('K', 'K', -s * 1.5, L + 7);
    const xs = style === 'onside' ? [-21, -14, -7, -3, 2, 5, 8, 11, 14, 17].map((x) => x * s) : [-22, -17, -12, -7, -3, 3, 7, 12, 17, 22];
    const roles = ['CB', 'S', 'LB', 'LB', 'S', 'S', 'LB', 'LB', 'S', 'CB'], names = ['L5', 'L4', 'L3', 'L2', 'L1', 'R1', 'R2', 'R3', 'R4', 'R5'];
    xs.forEach((x, i) => { const p = K(roles[i], names[i], x, L + 5.5, { lane: x }); if (i === 0 || i === 9) p.contain = true; });
    // the receiving team: the front five at 12, four in the middle, an up back and the returner
    const hands = call === 'hands';
    const front = hands ? [[-16, 12], [-10, 11.5], [-5, 11.5], [0, 11.5], [5, 11.5], [10, 11.5], [16, 12]] : [[-18, 12], [-9, 12], [0, 12], [9, 12], [18, 12]];
    const froles = hands ? ['WR', 'RB', 'WR', 'TE', 'WR', 'RB', 'WR'] : ['TE', 'LB', 'LB', 'LB', 'TE'];
    front.forEach(([x, dy], i) => O(froles[i], 'F' + (i + 1), x, L - dy));
    const mid = hands ? [[-7, 22], [7, 22]] : [[-12, 27], [-4, 28], [4, 28], [12, 27]];
    mid.forEach(([x, dy], i) => O(hands ? 'RB' : ['FB', 'LB', 'TE', 'FB'][i], 'M' + (i + 1), x, L - dy));
    W.kick.up = O(hands ? 'WR' : 'RB', 'U', hands ? 0 : 8, hands ? L - 35 : 13);
    W.kick.ret = O('RB', 'KR', 0, hands ? L - 50 : 3);
  } else if (kind === 'punt') {
    // the shield punt: five interior men, three protectors five yards back, two gunners split wide, the punter at 14
    const ln = [['OL', 'LS', 0, 0.6], ['TE', 'LG', -1.3, 0.6], ['TE', 'RG', 1.3, 0.6], ['LB', 'LT', -2.6, 0.7], ['LB', 'RT', 2.6, 0.7]];
    for (const [r, l, x, y] of ln) K(r, l, x, L + y, { prot: true });
    for (const [r, l, x] of [['FB', 'PP1', -1.6], ['LB', 'PP2', 0], ['FB', 'PP3', 1.6]]) K(r, l, x, L + 5 + (x ? 0 : 0.5), { prot: true, shield: true });
    for (const s of [-1, 1]) { const g = K('CB', s < 0 ? 'G1' : 'G2', s * 20.5, L + 0.6, { gunner: true, lane: s * 14 }); g.contain = true; }
    W.kick.kicker = spec('P', 'P', 0, L + 14);
    // the receiving team by its call
    const prR = clamp(L + 14 - 41 - 0.35 * (punter.power - 75), 6, 70);
    if (call === 'safe') {
      for (const [x, l] of [[-4.5, 'DE1'], [-1.5, 'DT1'], [1.5, 'DT2'], [4.5, 'DE2']]) O('LB', l, x, L - 1.0, { rush: 'contain' });
      for (const [x, l] of [[-4, 'LB1'], [0, 'LB2'], [4, 'LB3']]) O('LB', l, x, L - 4.5, { hold: true });
      for (const s of [-1, 1]) O('CB', s < 0 ? 'CB1' : 'CB2', s * 19.5, L - 5, { jam: s });
      O('S', 'S1', 0, L - 12, { hold: true });
    } else if (call === 'block') {
      // eight at the line, overloaded to one side, a jammer on each gunner, the returner
      const s = R() < 0.5 ? -1 : 1; W.kick.side = s;
      [-5.8, -3.8, -2.0, -0.6, 0.8, 2.2, 3.9, 5.6].map((x) => x + s * 0.8).forEach((x, i) => O(i % 3 === 1 ? 'S' : 'LB', 'R' + (i + 1), x, L - (Math.abs(x) > 4 ? 1.3 : 1.0), { rush: 'block' }));
      for (const s2 of [-1, 1]) O('CB', s2 < 0 ? 'J1' : 'J2', s2 * 20.0, L - 1.0, { jam: s2 });
    } else {
      // return: six at the line who rush to make him punt it, then peel back and block; a jammer on each gunner; a
      // man in the middle and one up for the short punt
      [-5.0, -3.0, -1.0, 1.0, 3.0, 5.0].forEach((x, i) => O(i === 0 || i === 5 ? 'S' : 'LB', 'R' + (i + 1), x, L - 1.0, { rush: 'return' }));
      for (const s of [-1, 1]) O('CB', s < 0 ? 'J1' : 'J2', s * 20.0, L - 1.0, { jam: s });
      O('LB', 'H', 0, L - 8, { hold: true });
    }
    W.kick.ret = O('RB', 'PR', 0, prR);
    if (call !== 'block') W.kick.up = call === 'return' ? O('S', 'U', 0, clamp(prR + 14, prR, L - 10)) : null;
  } else {
    // field goal and extra point: seven on the line, two wings, the holder at 7 and the kicker behind him
    for (const [l, x] of [['LT', -2.4], ['LG', -1.2], ['LS', 0], ['RG', 1.2], ['RT', 2.4]]) K('OL', l, x, L + 0.5, { prot: true });
    for (const s of [-1, 1]) { K('TE', s < 0 ? 'TE1' : 'TE2', s * 3.6, L + 0.6, { prot: true }); K('TE', s < 0 ? 'W1' : 'W2', s * 4.6, L + 1.6, { prot: true, wing: s }); }
    W.kick.holder = spec('H', 'H', 0, L + 7);
    W.kick.kicker = spec('K', 'K', -1.9, L + 9.6);
    if (call === 'block') {
      const s = R() < 0.5 ? -1 : 1; W.kick.side = s;
      [-6.4, -4.9, -3.5, -2.2, -0.6, 0.6, 2.2, 3.5, 4.9, 6.4].map((x) => x + s * 0.5).forEach((x, i) => O(i === 0 || i === 9 ? 'S' : 'LB', 'R' + (i + 1), x, L - 1.0, { rush: 'block' }));
      O('S', 'S1', 0, Math.max(L - 12, -8), { hold: true });
    } else {
      [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4].forEach((x, i) => O('LB', 'R' + (i + 1), x, L - 1.0, { rush: 'safe' }));
      for (const [x, l] of [[-3.2, 'LB1'], [3.2, 'LB2']]) O('LB', l, x, L - 5, { hold: true });
      for (const s of [-1, 1]) O('CB', s < 0 ? 'CB1' : 'CB2', s * 7.5, L - 4, { hold: true });
    }
  }
  W.off = W.players.filter((p) => p.side === 'O'); W.defs = W.players.filter((p) => p.side === 'D');
  W.blockers = [];
  W.rb = W.kick.ret || W.off[0];
  W.qb = null;
  // the returner: his speed, his moves, how well he catches; and the return the team has called (middle, or a wall to one side)
  const rr = kRate(opts.returner, T.ret.rb);
  for (const p of [W.kick.ret, W.kick.up]) if (p) { p.vmax *= rt(rr, 1, 1.04) / rt(T.ret.rb, 1, 1.035); p.amax *= rt(rr, 1, 1.10); p.hands = clamp(rt(rr, 0.82, 0.96) + J(0.05), 0.5, 1); }
  W.tune.power = clamp(rt(rr, 1.05, 1.65) + J(0.25), 0.4, 2.0); W.tune.juke = clamp(rt(rr, 0.85, 1.55) + J(0.30), 0.2, 2.0); W.tune.lag = Math.round(clamp(rt(rr, 2.0, 1.0) + J(0.7), 1, 3));
  W.kick.retRating = rr;
  W.kick.scheme = R() < 0.4 ? 0 : R() < 0.5 ? -1 : 1;           // the called return: up the middle, or a wall down one sideline
  // the coverage: everybody has his lane; the end men keep contain (the ball inside them); the kicker and one more stay back
  const cov = W.defs.filter((d) => !d.spec);
  for (const d of cov) { if (d.lane === undefined) d.lane = d.x0 * (kind === 'punt' && !d.gunner ? 2.6 : 1); d.lev = 0; }
  // (a punt team's men inside the gunners take lanes spread across the field, in the order they lined up: their spots on
  // the line, times 2.6, put all eight inside 7 yd of the middle, and they arrived as one clump. PUNT_LANES.)
  if (kind === 'punt') { const inner = cov.filter((d) => !d.gunner && d.label !== 'PP2' && d !== W.kick.kicker).sort((a, b) => a.x0 - b.x0 || a.id.localeCompare(b.id)); inner.forEach((d, i) => { d.lane = inner.length > 1 ? -PUNT_LANES + (2 * PUNT_LANES * i) / (inner.length - 1) : 0; }); }
  if (cov.length) {
    const byX = cov.slice().sort((a, b) => a.x0 - b.x0);
    if (kind === 'punt') { const pp = cov.find((d) => d.label === 'PP2'); if (pp) pp.safety = true; }
    for (const d of byX) d.lev = 0;
    const ends = [byX[0], byX[byX.length - 1]]; for (const [i, d] of ends.entries()) { d.contain = true; d.lev = i ? 1 : -1; }
    for (const d of byX) if (!d.contain) d.lev = d.lane < 0 ? 1 : -1;      // (the inside men keep the ball on their outside shoulder: squeeze it)
  }
  if (W.kick.kicker) W.kick.kicker.safety = true;
  W.ball = { x: 0, y: L, carrier: -1 };
  // the kicking team's timing: the snap, when the kick goes
  if (kind === 'kickoff') { W.kick.tK = 1.15 + J(0.05); W.kick.tS = 0; }
  else if (kind === 'punt') { W.kick.tS = 0.75 + J(0.04); W.kick.tK = W.kick.tS + clamp(1.28 - 0.003 * (punter.accuracy - 75), 1.12, 1.42) + J(0.06); W.kick.spot = { x: 0, y: L + 13 }; }
  else { W.kick.tS = 0.38 + J(0.03); W.kick.tK = W.kick.tS + 0.9 + J(0.05); W.kick.spot = { x: 0, y: L + 7 }; }
  // who protects whom: each man up front takes the rusher nearest his gap, the shield the rest
  if (kind !== 'kickoff') {
    const rushers = W.off.filter((p) => p.rush), prot = W.defs.filter((d) => d.prot).sort((a, b) => (a.shield ? 1 : 0) - (b.shield ? 1 : 0));
    const taken = new Set();
    for (const d of prot) {
      let best = null, bc = 1e9;
      for (const r of rushers) { if (taken.has(r)) continue; const c = Math.abs(r.x0 - d.x0) + (d.shield ? 1.5 : 0); if (c < bc && (c < 3.2 || d.shield)) { bc = c; best = r; } }
      if (best) { taken.add(best); d.protMan = best; }
    }
    // how long each protector holds his man: a block call's rushers come hard, his strength against theirs
    for (const d of prot) if (d.protMan) { const r = d.protMan; d.holdFor = U(KB_HOLD0, KB_HOLD1) * clamp(d.grade / r.grade, 0.6, 1.6) * (r.rush === 'block' ? 0.75 : r.rush === 'return' ? 1.3 : 1.6); }
  }
  for (const p of W.off) if (p.jam) { const g = W.defs.find((d) => d.gunner && Math.sign(d.x0) === p.jam); if (g) { p.assign = g.id; W.blockers.push(p); } }
  return W;
}

// ---- the ball: where it is, and how high, from the snap to the end
function kickBallAt(W, t) {
  const K = W.kick, F = K.fly;
  if (!F) return null;
  const s = clamp((t - F.t0) / F.T, 0, 1);
  return { x: F.x0 + (F.x1 - F.x0) * s, y: F.y0 + (F.y1 - F.y0) * s, z: F.z0 + (F.z1 - F.z0) * s + 4 * F.H * s * (1 - s), s };
}
function kickLaunch(W) {
  const K = W.kick, R = W.R, U = (a, b) => a + R() * (b - a), N = (sd) => sd * Math.sqrt(-2 * Math.log(Math.max(R(), 1e-9))) * Math.cos(2 * Math.PI * R());
  const L = K.L;
  if (K.kind === 'kickoff') {
    const P = K.kRat.power, A = K.kRat.accuracy;
    if (K.style === 'onside') {
      const s = K.side, pop = R() < 0.35;
      const dist = U(10.5, 14), lx = s * U(4, 10);
      K.pop = pop;
      K.fly = { t0: W.t, T: pop ? 1.15 : 0.55, x0: 0, y0: L, z0: 0.1, x1: lx * (pop ? 1 : 0.45), y1: L - (pop ? dist : 4.5), z1: 0, H: pop ? 3.8 : 0.45 };
      // (along the ground it dribbles: it has to go ten yards, and it slows to a stop somewhere past that)
      const rl = Math.max(dist - 4.5, 2), ux = lx * 0.55, uy = -rl, ul = Math.max(hyp(ux, uy), 0.1), v0 = rl * ONSIDE_F;
      K.roll = pop ? null : { vx: ux / ul * v0, vy: uy / ul * v0, vz: 0.6, f: ONSIDE_F };
    } else if (K.style === 'squib') {
      const lx = U(-12, 12), dist = U(24, 32) + 0.05 * (P - 75);
      K.fly = { t0: W.t, T: dist / 24, x0: 0, y0: L, z0: 0.2, x1: lx, y1: L - dist, z1: 0, H: 1.6 };
      K.roll = { vx: lx / dist * 9, vy: -9 + N(1), hop: 1 };
    } else {
      const gross = clamp(KO_DEEP + 0.3 * (P - 75) + N(4), 45, 78), hang = clamp(3.65 + 0.012 * (P - 75) + N(0.2), 3.0, 4.5);
      const aim = (R() < 0.5 ? -1 : 1) * U(0, 14), lx = aim + N(2.5 + (99 - A) * 0.06);
      K.fly = { t0: W.t, T: hang, x0: 0, y0: L, z0: 0.1, x1: lx, y1: L - gross, z1: 0.6, H: KICK_G * hang * hang / 8 };
      K.gross = gross;
    }
  } else if (K.kind === 'punt') {
    const P = K.pRat.power, A = K.pRat.accuracy, from = L + 13;
    let gross = clamp(PUNT_GROSS + 0.35 * (P - 75) + N(4.5), 26, 66), hang = clamp(4.15 + 0.012 * (P - 75) + N(0.25), 3.3, 5.0);
    // inside the other team's 45 he pins them: a high, shorter punt aimed to come down inside the 10
    if (L <= 52) { const want = from - U(6, 11); if (want < gross) { gross = want + N(2.5); hang = clamp(4.3 + N(0.2), 3.6, 5.0); K.pin = true; } }
    if (R() < 0.02 + 0.002 * Math.max(0, 80 - A)) { gross *= U(0.45, 0.7); hang = U(2.6, 3.3); K.shank = true; }
    const side = R() < 0.5 ? -1 : 1, aim = K.pin ? side * U(6, 16) : side * U(2, 12), lx = aim + N(3 + (99 - A) * 0.08);
    K.fly = { t0: W.t, T: hang, x0: 0, y0: from, z0: 1.0, x1: lx, y1: from - gross, z1: 0.8, H: KICK_G * hang * hang / 8 - 0.3 };
    K.gross = gross;
  } else {
    const P = K.kRat.power, A = K.kRat.accuracy, from = L + 7, D = L + 17;
    const sig = clamp(FG_SIG - FG_SIG_K * (A - 75), 1.6, 7) * Math.PI / 180, range = FG_RANGE + FG_RANGE_K * (P - 75) + N(2.2);
    const err = N(sig), lat = Math.tan(err) * D, carry = range;
    K.fgDist = Math.round(D); K.fgRange = range; K.fgLat = lat;
    K.good = Math.abs(lat) < 3.08 && carry >= D;
    K.miss = K.good ? null : carry < D ? 'short' : lat < 0 ? 'wide left' : 'wide right';
    const end = carry < D ? carry : D + 8;
    const T = end / 24 + 0.35;
    K.fly = { t0: W.t, T, x0: 0, y0: from, z0: 0.3, x1: lat * end / D, y1: from - end, z1: carry < D ? 0 : 1.5, H: carry < D ? 7.5 : 9 + 0.1 * Math.max(0, 40 - D) };
  }
  K.tLand = K.fly.t0 + K.fly.T; K.land = { x: K.fly.x1, y: K.fly.y1 };
  W.phase = 'air'; W.aim = { x: K.land.x, y: K.land.y };
  W.events.push({ t: W.t, kind: 'kick', style: K.style, gross: K.gross ? Math.round(K.gross * 10) / 10 : undefined });
}

// ---- before the kick: the snap, the rush and the protection, the kicker's approach, the kickoff's run-up
function kickPre(W) {
  const K = W.kick, t = W.t, L = K.L;
  if (K.kind === 'kickoff') {
    const k = K.kicker, dx = 0 - k.x, dy = L + 0.3 - k.y, dd = hyp(dx, dy), v = dd / Math.max(K.tK - t, 0.15);
    k.wantV = dd > 0.1 ? [dx / dd * Math.min(v, 7), dy / dd * Math.min(v, 7)] : [0, 0];
    for (const d of W.defs) if (d !== k) {
      const go = t > K.tK - 0.95;
      const dy2 = (L + 0.5) - d.y, v2 = go ? Math.min(d.vmax * 0.85, Math.max(0, -dy2) / Math.max(K.tK - t, 0.1)) : 0;
      d.wantV = [0, -v2];
    }
    for (const p of W.off) p.wantV = [0, 0];
    W.ball = { x: 0, y: L, carrier: -1 }; K.z = 0.2;
    if (t >= K.tK) kickLaunch(W);
    return;
  }
  // the snap
  const catcher = K.kind === 'punt' ? K.kicker : K.holder;
  if (t < K.tS) { const s = t / K.tS; W.ball = { x: catcher.x * s, y: L + (catcher.y - L) * s, carrier: -1 }; K.z = 0.5 + 0.3 * Math.sin(s * Math.PI); }
  else { W.ball = { x: catcher.x, y: catcher.y - 0.4, carrier: catcher.id }; K.z = 0.8; }
  const bp = { x: K.spot.x, y: K.spot.y - (K.kind === 'punt' ? 1.0 : 1.2) };      // where a rusher gets a hand on the ball
  // the punter takes a step and a half forward; the kicker steps into it
  if (K.kind === 'punt') { const k = K.kicker; k.wantV = t > K.tS ? [0, -1.6] : [0, 0]; }
  // (6 Oct: paced to be at the ball as it is kicked - two and a half steps from TK_APPROACH s out. At a flat 4 yd/s from
  // 0.55 s out he was still 1.7 yd behind it when it went, kicking it from a distance in the film)
  else { const k = K.kicker; const dx = K.spot.x - 0.45 - k.x, dy = K.spot.y + 0.45 - k.y, dd = hyp(dx, dy), v = Math.min(6.5, dd / Math.max(K.tK - t, 0.08)); k.wantV = t > K.tK - TK_APPROACH && dd > 0.08 ? [dx / dd * v, dy / dd * v] : [0, 0]; if (t > K.tK - TK_APPROACH) k.engA = 14; K.holder.wantV = [0, 0]; }
  // the rushers: to the ball, unless a protector has hold of them
  for (const r of W.off) {
    if (r.rush) {
      const held = r.heldBy && !(r.freeAt <= t);
      const goal = r.rush === 'contain' || r.rush === 'safe' ? { x: r.x0 * 1.1, y: L + 2.5 } : bp;
      const dx = goal.x - r.x, dy = goal.y - r.y, dd = Math.max(hyp(dx, dy), 0.1);
      // (a return call's rushers make him punt it, then turn back to block: they peel off at about 0.6 s)
      if (r.rush === 'return' && t > 0.6) { r.peel = true; r.wantV = [0, -r.vmax * 0.75]; continue; }
      const v = held ? 1.2 : r.vmax * (r.rush === 'block' ? 1 : 0.85);
      r.wantV = [dx / dd * v, dy / dd * v];
    } else if (r.hold) r.wantV = [0, 0];
  }
  // the protectors: meet their man and hold him; the shield fills the middle
  for (const d of W.defs) {
    if (!d.prot) continue;
    const r = d.protMan;
    if (r && !(r.freeAt <= t)) {
      const dd = hyp(r.x - d.x, r.y - d.y);
      if (dd < 1.0 && !r.heldBy) { r.heldBy = d; r.freeAt = t + d.holdFor; }
      const tx = r.x + (bp.x - r.x) * 0.25, ty = r.y + 0.9, dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.1);
      d.wantV = r.heldBy === d ? [r.vx + dx * 3, r.vy + dy * 3] : [dx / dl * d.vmax, dy / dl * d.vmax];
      d.engA = r.heldBy === d ? 11 : 0;
    } else {
      // nobody (left) to block: step to the ball side of the nearest free rusher
      const free = W.off.filter((q) => q.rush && (!q.heldBy || q.freeAt <= t)).sort((a, b) => hyp(a.x - bp.x, a.y - bp.y) - hyp(b.x - bp.x, b.y - bp.y))[0];
      if (free && d.shield && hyp(free.x - d.x, free.y - d.y) < 4) { const tx = (free.x + bp.x) / 2, ty = (free.y + bp.y) / 2, dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl * d.vmax, dy / dl * d.vmax]; if (dl < 1.0 && !free.heldBy2) { free.heldBy2 = d; free.heldBy = d; free.freeAt = t + 0.5 * (d.holdFor || 1.2); } }
      else d.wantV = [0, 0];
    }
  }
  // the gunners go at the snap; their jammers fight them (the blocks are the ordinary engagements)
  for (const d of W.defs) if (d.gunner && !d.engs.length) { const dx = d.lane * 0.3 + d.x0 * 0.7 - d.x, dl = 1; void dl; d.wantV = [clamp(dx, -2, 2), -d.vmax]; }
  for (const p of W.off) if (p.jam && !p.engs.length) { const g = W.players[p.assign]; if (g) { const dx = g.x - p.x, dy = g.y - 0.6 - p.y, dl = Math.max(hyp(dx, dy), 0.1); p.wantV = [dx / dl * p.vmax, dy / dl * p.vmax]; } }
  // the returner waits where it will come down
  if (K.ret) K.ret.wantV = [0, 0];
  if (t >= K.tK) {
    // THE BLOCK: a man at the ball as it leaves the foot gets a hand on it
    let best = null, bd = 9;
    for (const r of W.off) if (r.rush && !(r.heldBy && !(r.freeAt <= t))) { const dd = hyp(r.x - bp.x, r.y - bp.y); if (dd < bd) { bd = dd; best = r; } }
    if (K.kind === 'punt') { if (best && bd < KB_REACH && W.R() < KB_ODDS * clamp((KB_REACH - bd) / KB_REACH * 1.6, 0, 1)) return kickBlocked(W, best); }
    else {
      // a field goal goes up at about a third of a right angle: it is blocked by a man who has got far enough in, near
      // enough the line of the kick, to reach it as it goes over him (a low kick, from a less accurate kicker, sooner)
      const ang = (FG_ANGLE + 3 * (W.R() * 2 - 1) - 0.08 * (75 - K.kRat.accuracy)) * Math.PI / 180, tn = Math.tan(ang);
      // (and now and then one at the line gets a hand up into a low one)
      if (W.R() < FG_TIP * clamp(1 + (75 - K.kRat.accuracy) / 40, 0.5, 1.6)) { const r = W.off.filter((q) => q.rush).sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0]; if (r) return kickBlocked(W, r); }
      for (const r of W.off) {
        if (!r.rush || (r.heldBy && !(r.freeAt <= t) && r.y < L + 0.3)) continue;
        const s2 = Math.max(0.3, K.spot.y - r.y), lat = Math.abs(r.x - K.spot.x), zb = s2 * tn, reach = FG_REACH + 0.25 * (r.grade - 1);
        if (W.R() < KB_FG * clamp((reach - zb) / 0.8 + 0.3, 0, 1) * clamp(1 - (lat - 0.8) / 2.4, 0, 1)) return kickBlocked(W, r);      // (laid out, he reaches a couple of yards sideways)
      }
    }
    for (const r of W.off) { r.heldBy = null; r.freeAt = 0; }
    for (const p of W.players) p.engA = 0;
    kickLaunch(W);
    // the cover team goes; a return call's rushers turn back to block
    for (const r of W.off) if (r.rush || r.hold) { r.peel = true; }
  }
}
function kickBlocked(W, r) {
  const K = W.kick, R = W.R;
  K.blocked = true; K.blockedBy = r.label; K.outcome = 'blocked';
  for (const p of W.players) { p.engA = 0; p.heldBy = null; }
  W.events.push({ t: W.t, kind: 'blocked', who: r.label });
  // the ball comes off his hands behind the line, bouncing
  const a = (R() * 2 - 1) * 1.2, sp = 2.5 + R() * 5;
  K.fly = null; K.loose = { x: K.spot.x, y: K.spot.y - 0.8, z: 1.2, vx: Math.sin(a) * sp, vy: Math.cos(a) * sp * 0.8, vz: 3 + R() * 3, t0: W.t, live: true };
  W.phase = 'loose';
}

// ---- the coverage: down the lanes, then the leverage and the pursuit
function coverKick(W, d) {
  const K = W.kick, t = W.t;
  if (d.engs.length) { const q = W.phase === 'run' ? predictRunner(W.rb, 0.5) : K.loose || K.land || W.ball; const dx = q.x - d.x, dy = q.y - d.y, dl = Math.max(hyp(dx, dy), 0.1); d.wantV = [dx / dl, dy / dl]; return; }
  if (W.wrap && W.wrap.list.includes(d)) { const rb = W.rb, dx = rb.x - d.x, dy = rb.y - d.y, dr = Math.max(hyp(dx, dy), 0.1); d.wantV = [rb.vx + dx / dr * 2.5, rb.vy + dy / dr * 2.5]; d.engA = 14; return; }
  let tx, ty, sp = d.vmax;
  if (W.phase === 'run') {
    const rb = W.rb, dr = hyp(rb.x - d.x, rb.y - d.y);
    // where he can meet him first (the returner running on as he is)
    let q = null;
    for (let tau = 0.15; tau <= 2.4; tau += 0.15) { const p = predictRunner(rb, tau); p.x = clamp(p.x, -SIDE + 0.5, SIDE - 0.5); if (Math.max(0, hyp(p.x - d.x, p.y - d.y) - 1.0) / (d.vmax * 0.95) <= tau) { q = p; break; } }
    if (!q) q = predictRunner(rb, 0.8);
    // his leverage: the end men keep the ball inside them, the inside men squeeze it to the help; it fades as he closes
    const lk = clamp((dr - 2) / 6, 0, 1);
    tx = q.x + d.lev * 1.4 * lk; ty = q.y;
    if (d.safety) {
      // the last man: he does not fly at it. He takes an angle that keeps him between the ball and the goal line,
      // and he comes up only once the ball is through the coverage
      const behind = W.defs.filter((o) => !o.safety && !o.down && o.y > rb.y - 1.5 && hyp(o.x - rb.x, o.y - rb.y) < 6).length === 0;
      const p = predictRunner(rb, 1.0);
      tx = (p.x + rb.x) / 2; ty = Math.max(rb.y + (behind ? 2 : 7), Math.min(d.y, p.y + 3));
      if (dr < 6) { tx = q.x; ty = q.y; }
      sp = d.vmax * (dr > 8 ? 0.8 : 1);
    }
    if (dr < 2.6) { tx = rb.x + rb.vx * 0.15; ty = rb.y + rb.vy * 0.15; sp = d.vmax * 0.85; }          // break down and take him
  } else {
    // the ball is in the air: down his lane, squeezing to where it will come down, gathered a few yards short of the man
    const land = K.loose ? { x: K.loose.x, y: K.loose.y } : K.land, tl = Math.max((K.tLand || t) - t, 0);
    const k = clamp(1 - tl / 3.0, 0, 1);
    // (LANE_KEEP, 6 Oct, the user: "on every return there is a ton of room to the right or left because the coverage
    // bunches in the middle". Every cover man squeezed to the landing spot; a coverage team keeps its lanes and closes
    // as a cup, still spread when it gets there, so the edges are filled and the middle is not ten men deep.)
    const cx = d.contain ? land.x + d.lev * 7 : d.lane * (1 - (1 - LANE_KEEP) * k) + land.x * 0.75 * k;
    const cushion = d.safety ? 16 : d.contain ? 5 : (K.kind === 'punt' ? 4.5 : 1.2) + 2.5 * clamp(tl / 1.5, 0, 1);
    tx = d.gunner && !K.loose ? land.x + Math.sign(d.x0) * 0.6 : cx; ty = Math.max(land.y + cushion, d.gunner ? land.y + 0.8 : -99);
    // (a gunner times it to arrive as the ball does: he is the reason a returner calls for the fair catch)
    if (K.loose) { tx = K.loose.x + (d.contain ? d.lev * 3 : 0); ty = K.loose.y + (K.kind === 'punt' ? 0 : 1.5); }
    if (d.safety) { tx = land.x * 0.5; ty = land.y + 16; sp = d.vmax * 0.8; }
    const dd = hyp(tx - d.x, ty - d.y);
    if (dd < 4) sp = Math.min(sp, d.vmax * (0.6 + 0.1 * dd));
  }
  // a blocker coming at him: he works around him to his leverage side instead of running into him
  for (const b of W.blockers) {
    if (b.assign !== d.id || b.engs.length) continue;
    const bx = b.x - d.x, by = b.y - d.y, bl = hyp(bx, by);
    if (bl > AVOID_BLK_R || bl < 0.3) continue;
    const ux = tx - d.x, uy = ty - d.y, ul = Math.max(hyp(ux, uy), 0.1);
    if ((bx * ux + by * uy) / (bl * ul) < 0.6) continue;
    const side = d.lev || (bx * uy - by * ux > 0 ? -1 : 1);
    tx += side * AVOID_BLK; break;
  }
  const dx = tx - d.x, dy = ty - d.y, dl = Math.max(hyp(dx, dy), 0.05);
  d.wantV = dl > 0.15 ? [dx / dl * sp, dy / dl * sp] : [0, 0]; d.tx = tx; d.ty = ty;
  avoidBodies(W, d);
}

// ---- the return team: set up while it is in the air, then each man takes the most dangerous cover man he can get to
function retAssign(W) {
  const rb = W.rb, q = predictRunner(rb, 0.6), K = W.kick;
  const free = W.blockers.filter((b) => !b.engs.length && !b.down && b !== rb);
  for (const b of free) b.assign = -1;
  const load = new Map(); for (const d of W.defs) load.set(d.id, d.engs.length);
  // how soon each man can be on the returner: the soonest first
  const ds = W.defs.filter((d) => !d.down && !d.engs.length).map((d) => ({ d, eta: Math.max(0, hyp(d.x - q.x, d.y - q.y) - 1.0) / (d.vmax * 0.95) })).sort((a, b) => a.eta - b.eta);
  for (const { d, eta } of ds) {
    if ((load.get(d.id) || 0) >= 1) continue;
    // the spot that blocks him: a yard from him on his way to the ball
    const ux = q.x - d.x, uy = q.y - d.y, ul = Math.max(hyp(ux, uy), 0.1), sx = d.x + ux / ul * 1.0, sy = d.y + uy / ul * 1.0;
    let best = null, bt = 1e9;
    for (const b of free) {
      if (b.assign >= 0) continue;
      const tb = hyp(sx - b.x, sy - b.y) / (b.vmax * 0.92);
      // (a man behind the ball cannot get back in front of a cover man who is closing on it)
      if (tb > eta + 0.35 || tb >= bt) continue;
      best = b; bt = tb;
    }
    if (best) { best.assign = d.id; load.set(d.id, 1); }
  }
  void K;
}
function retBlockerMove(W, b) {
  if (b.engs.length) return;
  const K = W.kick, rb = W.rb;
  const d = b.assign >= 0 ? W.players[b.assign] : null;
  if (d && !d.down) {
    const q = W.phase === 'run' ? predictRunner(rb, 0.4) : K.land;
    const ux = q.x - d.x, uy = q.y - d.y, ul = Math.max(hyp(ux, uy), 0.1);
    let sx = d.x + d.vx * 0.2 + ux / ul * 0.9, sy = d.y + d.vy * 0.2 + uy / ul * 0.9;
    // (in the air he does not run up the field at his man: he sets up on the man's line to the ball, RET_SET yd in front
    // of the catch, and takes him on there, about when the ball comes down)
    const set = K.kind === 'punt' ? RET_SET_P : RET_SET;
    if (W.phase === 'air' && ul > set + 1) { sx = q.x - ux / ul * set; sy = q.y - uy / ul * set; }
    const dx = sx - b.x, dy = sy - b.y, dd = Math.max(hyp(dx, dy), 1e-6), sc = Math.min(b.vmax * 0.95, 1.2 + dd * 6);
    b.wantV = [dx / dd * sc, dy / dd * sc]; b.tx = sx; b.ty = sy;
    return;
  }
  // nobody to block yet: get to the spot the return is built from (in front of the catch: a wall down one side, or the middle)
  const land = K.loose ? { x: K.loose.x, y: K.loose.y } : K.land;
  const s = K.scheme, base = W.phase === 'run' ? { x: rb.x, y: rb.y } : land;
  const i = W.blockers.indexOf(b), n = Math.max(W.blockers.length, 1);
  const tx = s ? clamp(s * (SIDE - 9) + (i % 2) * -s * 3, -SIDE + 2, SIDE - 2) : base.x + ((i % 5) - 2) * 3.5;
  const ty = base.y + 8 + (s ? (i / n) * 18 : 4 + Math.floor(i / 5) * 4);
  const dx = tx - b.x, dy = ty - b.y, dd = Math.max(hyp(dx, dy), 1e-6), sc = Math.min(b.vmax * 0.85, dd * 2.5);
  b.wantV = [dx / dd * sc, dy / dd * sc];
}

// ---- the returner: under the ball, the decision (catch it, fair catch, let it go, take a knee), then the run
function returnerAir(W) {
  const K = W.kick, r = K.ret, t = W.t;
  if (!r || K.decided === 'bounce') { if (r) { const dx = K.land.x + 5 * (K.land.x < 0 ? 1 : -1) - r.x, dy = Math.max(K.land.y + 4, 10) - r.y, dd = Math.max(hyp(dx, dy), 0.1); r.wantV = dd > 0.3 ? [dx / dd * r.vmax * 0.7, dy / dd * r.vmax * 0.7] : [0, 0]; } return; }
  // (he judges where it will come down; a poor returner drifts a little)
  // (he gets under it a couple of yards deep and comes forward onto it: he catches it moving, not standing)
  const tl = Math.max(K.tLand - t, 0.05), back = K.decided === 'fair' ? 0.3 : tl > 0.6 ? 2.2 : 0.2;
  const dx = K.land.x - r.x, dy = Math.max(K.land.y - back, -9.5) - r.y, dd = hyp(dx, dy);
  const v = tl > 0.6 ? Math.min(r.vmax, dd / (tl - 0.5) * 1.3 + 0.3) : Math.min(r.vmax, dd / tl + 2.5);
  r.wantV = dd > 0.2 || tl <= 0.6 ? [dx / Math.max(dd, 0.1) * v, dy / Math.max(dd, 0.1) * v] : [0, 0];
  // a punt he cannot get to, or one coming down inside his 10 that would take him back: he lets it go
  if (K.kind === 'punt' && !K.decided && tl < 1.2) {
    if (dd / tl > r.vmax * 0.95 || K.land.y < 9 || Math.abs(K.land.x) > SIDE - 1.5) K.decided = 'bounce';
  }
  if (K.decided === 'bounce') { W.events.push({ t, kind: 'let-it-go', who: r.label }); return; }
  // the fair catch: the first cover man will be on him as it comes down
  if (K.kind === 'punt' && !K.decided && tl < 0.45) {
    const near = W.defs.filter((d) => !d.engs.length && !d.down).map((d) => hyp(d.x + d.vx * tl - K.land.x, d.y + d.vy * tl - K.land.y)).sort((a, b) => a - b)[0] || 99;
    const brave = clamp((K.retRating - 75) / 24, -0.6, 1);
    K.decided = near < FAIR_R - 2.0 * brave + (W.R() * 2 - 1) * 1.2 ? 'fair' : 'catch';
    if (K.decided === 'fair') W.events.push({ t, kind: 'fair-catch-signal', who: r.label });
  }
}
function kickCatch(W) {
  const K = W.kick, r = K.ret, R = W.R;
  const at = { x: K.land.x, y: K.land.y };
  if (at.y <= -10) { K.outcome = 'touchback'; return kickDead(W, 'touchback', null, at.y); }       // (out of the back of the end zone)
  if (!r || hyp(r.x - at.x, r.y - at.y) > 1.6 || K.decided === 'bounce') { kickLoose(W, at, K.fly); return; }
  // the muff: more often with a man on him, less for good hands
  const near = Math.min(...W.defs.map((d) => hyp(d.x - r.x, d.y - r.y)));
  const muff = MUFF * (near < 2.5 ? 3 : 1) * clamp(1.6 - r.hands, 0.5, 1.2) * (K.kind === 'kickoff' ? 0.5 : 1);
  if (R() < muff) { K.muffed = true; K.outcome = 'muffed'; W.events.push({ t: W.t, kind: 'muff', who: r.label }); kickLoose(W, { x: r.x, y: r.y }, null, true); K.loose.vx = (R() * 2 - 1) * 3; K.loose.vy = (R() * 2 - 1) * 3; K.loose.vz = 2; return; }
  K.catchAt = { x: r.x, y: r.y }; K.caughtBy = r.label;
  W.ball = { x: r.x, y: r.y, carrier: r.id };                  // (in his hands now)
  W.events.push({ t: W.t, kind: 'kick-catch', who: r.label });
  if (K.decided === 'fair') { K.outcome = 'fair catch'; W.rb = r; return kickDead(W, 'fair catch', null, r.y); }
  // a kickoff caught deep in his end zone: he takes a knee (a good returner takes it out from a little deeper)
  if (K.kind === 'kickoff' && r.y < 0) {
    const deep = KNEEL_DEEP + 2.0 * clamp((K.retRating - 75) / 24, -0.5, 1) - (K.call === 'hands' ? 3 : 0);
    if (-r.y > deep) { K.outcome = 'touchback'; W.rb = r; W.events.push({ t: W.t, kind: 'kneel', who: r.label }); return kickDead(W, 'touchback', null, r.y); }
  }
  startKickReturn(W, r);
}
function startKickReturn(W, r) {
  const K = W.kick;
  W.rb = r; W.phase = 'run'; W.handoffT = W.t; W.ball.carrier = r.id; W.maxY = r.y; K.retFrom = r.y;
  r.vmax *= 0.94;
  const th = Math.atan2(K.scheme * 0.6, 1);
  W.lane = { theta: th, th1: th, s1: 0, th2: th, since: W.t, ey0: 0, locked: W.t + 0.25, pts: null };
  // (after a blocked kick it is a scramble for the ball: nobody is set up to block for the man who picks it up)
  W.blockers = K.blocked ? [] : W.off.filter((p) => p !== r);
  for (const e of W.engs.slice()) if (K.blocked) releaseEng(W, e, false);
  retAssign(W);
}
// the returner's run: the back's own way of reading the field (every lane, every defender, the blocks), with the
// called return worth a little early on, and no line of scrimmage to press
function kickRunner(W) {
  const rb = W.rb, t = W.t, L = W.lane;
  if (W.wrap) {
    const w = W.wrap, age = t - w.t0, sp = hyp(rb.vx, rb.vy), msum = w.list.reduce((q, d) => q + d.mass, 0), cap = Math.max(0.4, Math.min(sp, WRAP_V * Math.pow(1.0 / msum, 1.3)) - WRAP_DEC * age);
    rb.wantV = sp > 0.3 ? [rb.vx / sp * cap, rb.vy / sp * cap] : [0, cap];
    return;
  }
  if (L.juke) {
    const j = L.juke, age = t - j.t0, V = rb.vmax;
    if (age < 0.7) {
      let vx, vy;
      if (age < 0.2) { vx = j.hx * V * 0.6; vy = j.hy * V * 0.6; }
      else if (age < 0.4) { vx = j.hx * V * 0.45 - j.s * j.nx * 3.4; vy = j.hy * V * 0.45 - j.s * j.ny * 3.4; }
      else { const c = Math.cos(0.95), sn = Math.sin(0.95); vx = V * (c * j.hx + sn * j.s * j.nx); vy = V * (c * j.hy + sn * j.s * j.ny); }
      rb.wantV = [vx, vy];
      return;
    }
    const th = Math.atan2(rb.vx, rb.vy);
    L.th1 = L.th2 = th; L.s1 = 0; L.since = t; L.locked = t + 0.3; L.ey0 = 0; L.pts = null; L.juke = null;
  }
  if (W.tick % 2 === 0) {
    const { out, cur } = evalPaths(W);
    W.laneFan = out.slice(0, LANES.length);
    const early = clamp(1 - (t - W.handoffT) / 1.6, 0, 1), callTh = Math.atan2(W.kick.scheme * 0.7, 1);
    const prior = (f) => 1.2 * early * Math.exp(-Math.pow((f.th1 - callTh) / 0.45, 2));
    for (const f of out) f.score = f.ey + prior(f);
    cur.score = cur.ey + prior(cur);
    let best = null, bestS = -1e9;
    for (const f of out) { if (f.isCur) continue; const adj = f.score - 0.6 * Math.abs(f.th1 - cur.th1) - 0.3; if (adj > bestS) { bestS = adj; best = f; } }
    const since = t - L.since, collapsed = cur.ey < 0.45 * (L.ey0 || 6) || cur.ey < 1.6;
    L.stuck = hyp(rb.vx, rb.vy) < 2.5 && t - W.handoffT > 0.35 ? (L.stuck || 0) + 2 * DT : 0;
    const stuck = L.stuck > 0.2;
    const margin = stuck ? -1e9 : collapsed ? 0.25 : W.tune.margin, minDwell = stuck ? 0 : collapsed ? 0.12 : 0.30;
    if (best && bestS > cur.score + margin && since >= minDwell && (L.locked <= t || stuck)) {
      if (stuck) L.stuck = 0;
      const change = Math.abs(best.th1 - cur.th1);
      if (change > 0.45) { W.cutCount++; W.events.push({ t, kind: 'cut', deg: Math.round(change * 57.3) * Math.sign(best.th1 - cur.th1) }); }
      L.th1 = best.th1; L.s1 = best.s1; L.th2 = best.th2; L.since = t; L.ey0 = best.ey; L.pts = best.pts;
      if (change > 0.6) L.locked = t + 0.35;
    } else { L.pts = cur.pts; if (!L.ey0) L.ey0 = cur.ey; }
    L.ey = cur.ey;
    maybeJuke(W);
  }
  const th = L.s1 > 0 ? L.th1 : L.th2;
  L.theta = th;
  rb.wantV = [Math.sin(th) * rb.vmax, Math.cos(th) * rb.vmax];
  if (L.s1 > 0) { L.s1 -= hyp(rb.vx, rb.vy) * DT; if (L.s1 <= 0) { L.s1 = 0; L.th1 = L.th2; } }
}

// ---- a ball on the ground: it bounces and rolls; the cover team downs a punt, anybody can fall on a free kick
function kickLoose(W, at, fly, live) {
  const K = W.kick, R = W.R;
  const vx = fly ? (fly.x1 - fly.x0) / fly.T * 0.35 : 0, vy = fly ? (fly.y1 - fly.y0) / fly.T * 0.35 : 0;
  K.loose = K.roll && !K.loose ? { x: at.x, y: at.y, z: 0.3, vx: K.roll.vx, vy: K.roll.vy, vz: K.roll.vz === undefined ? 2.5 : K.roll.vz, f: K.roll.f, t0: W.t, live: true } : { x: at.x, y: at.y, z: 0.3, vx: vx + (R() * 2 - 1) * 2.5, vy: vy * (0.5 + R()) + (R() < 0.25 ? 4 : 0), vz: 3 + R() * 2, t0: W.t, live: !!live || K.kind === 'kickoff' };
  K.fly = null; W.phase = 'loose';
  if (!K.outcome) K.outcome = K.kind === 'punt' ? 'downed' : null;
}
function looseStep(W) {
  const K = W.kick, b = K.loose, R = W.R;
  b.vz -= KICK_G * DT; b.z += b.vz * DT; b.x += b.vx * DT; b.y += b.vy * DT;
  if (b.z <= 0) { b.z = 0; if (b.vz < -1.2) { b.vz = -b.vz * (0.35 + 0.25 * R()); b.vx += (R() * 2 - 1) * (b.f ? 0.8 : 2.2); b.vy += (R() * 2 - 1) * (b.f ? 0.6 : 1.6); } else b.vz = 0; const f = Math.max(0, 1 - (b.f || 1.6) * DT); b.vx *= f; b.vy *= f; }
  W.ball = { x: b.x, y: b.y, carrier: -1 }; K.z = b.z;
  const slow = hyp(b.vx, b.vy) < 1.0 && b.z < 0.2;
  // out of bounds; into the end zone
  if (Math.abs(b.x) > SIDE) { K.outcome = K.blocked ? 'blocked' : 'out of bounds'; return kickDead(W, 'out', null, b.y, Math.abs(b.y - K.L) < 11 && K.kind === 'kickoff' ? 'onside out' : null); }
  if (b.y < 0 && !K.blocked) { K.outcome = 'touchback'; return kickDead(W, 'touchback', null, b.y); }
  if (K.blocked && b.y > 110) { K.outcome = 'blocked'; K.recovered = 'kicking'; return kickDead(W, 'safety', null, b.y); }
  // who gets to it
  const kicked10 = K.kind !== 'kickoff' || K.L - b.y >= 10;
  let bestO = null, bo = 9, bestD = null, bd = 9;
  for (const p of W.off) { const dd = hyp(p.x - b.x, p.y - b.y); if (dd < bo) { bo = dd; bestO = p; } }
  for (const d of W.defs) { const dd = hyp(d.x - b.x, d.y - b.y); if (dd < bd) { bd = dd; bestD = d; } }
  const loose = K.kind === 'kickoff' || K.muffed || K.blocked;
  // the cover team on a punt that nobody touched: the first man to it downs it (they let it roll toward the goal line)
  if (!loose && bestD && bd < 0.9 && (slow || b.y < 4 || W.t - b.t0 > 2.2)) { K.outcome = 'downed'; return kickDead(W, 'downed', bestD, b.y); }
  if (!loose && slow && W.t - b.t0 > 3.0) { K.outcome = 'downed'; return kickDead(W, 'downed', null, b.y); }
  // a free ball: whoever is on it when it is low enough to grab, the cover team only past ten yards on a kickoff
  if (loose && b.z < 1.1) {
    const cand = [];
    if (bestO && bo < 0.9) cand.push(bestO);
    if (bestD && bd < 0.9 && kicked10) cand.push(bestD);
    if (cand.length) {
      const crowd = (p) => W.players.filter((q) => q.side !== p.side && hyp(q.x - b.x, q.y - b.y) < 1.8).length;
      const w = cand.map((p) => (p.hands || 0.6) * (1.2 - 0.25 * crowd(p)) * (p.side === 'D' ? (K.pop ? 1.4 : 1) * (K.call === 'hands' ? ONSIDE_HANDS : 1) : 1));
      const tot = w.reduce((a, x) => a + x, 0), grab = R() < 0.55;          // (it squirts loose as often as not)
      if (grab) {
        let pick = cand[0]; if (cand.length > 1 && R() * tot > w[0]) pick = cand[1];
        W.ball = { x: pick.x, y: pick.y, carrier: pick.id };
        if (pick.side === 'D') { K.outcome = K.style === 'onside' ? 'onside recovered' : K.muffed ? 'muffed' : 'recovered by the kicking team'; K.recovered = 'kicking'; W.rb = pick; return kickDead(W, 'recovered', pick, b.y); }
        // the receiving team has it: an onside kick is fallen on; anything else is picked up and run
        K.recovered = 'receiving';
        if (K.style === 'onside') { K.outcome = 'onside lost'; W.rb = pick; return kickDead(W, 'recovered', pick, b.y); }
        if (!K.outcome || K.outcome === 'downed') K.outcome = K.blocked ? 'blocked' : 'return';
        K.catchAt = { x: b.x, y: b.y }; K.caughtBy = pick.label; K.ret = pick;
        return startKickReturn(W, pick);
      }
      b.vx += (R() * 2 - 1) * 3; b.vy += (R() * 2 - 1) * 3; b.vz = 1.5;
    }
  }
  if (loose && W.t - b.t0 > 6) { K.outcome = K.outcome || 'downed'; return kickDead(W, 'downed', null, b.y); }
}
function looseThink(W) {
  const K = W.kick, b = K.loose;
  const loose = K.kind === 'kickoff' || K.muffed || K.blocked;
  for (const p of W.players) {
    if (p.engs.length) continue;
    let go = false;
    if (loose) go = hyp(p.x - b.x, p.y - b.y) < (K.style === 'onside' || K.blocked ? 25 : 16) || p === K.ret;
    else if (p.side === 'D') go = !p.safety;
    if (!go) { if (p.side === 'O' && !loose) { const dx = p.x - b.x, dy = p.y - b.y, dl = Math.max(hyp(dx, dy), 0.1); p.wantV = dl < 3 ? [dx / dl * 3, dy / dl * 3] : [0, 0]; } else if (p.side === 'D') coverKick(W, p); else p.wantV = [0, 0]; continue; }
    const tx = b.x + b.vx * 0.3, ty = b.y + b.vy * 0.3, dx = tx - p.x, dy = ty - p.y, dl = Math.max(hyp(dx, dy), 0.05);
    const sp = p.side === 'D' && !loose ? Math.min(p.vmax, 1 + dl * 3) : p.vmax;
    p.wantV = [dx / dl * sp, dy / dl * sp];
  }
}

// ---- the end of it: where the ball is, whose it is, and the points
function kickDead(W, why, d, y, note) {
  if (W.dead) return;
  const K = W.kick;
  endPlay(W, why, d || null);
  W.result.yards = y;
  K.endY = y; K.why = why; if (note) K.note = note;
  void note;
}
function finishKick(W) {
  const K = W.kick, res = { possession: 'receiving', ballOn: 25, points: { kicking: 0, receiving: 0 }, touchback: false, safety: false, td: false };
  const why = W.result ? W.result.why : 'time';
  const y = W.result && W.result.why === 'tackle' ? Math.max(W.rb.y, W.maxY === undefined ? -99 : W.maxY) : (K.endY !== undefined ? K.endY : W.rb.y);
  if (K.kind === 'fg' || K.kind === 'pat') {
    if (!K.blocked) {
      K.outcome = K.good ? 'good' : 'no good';
      if (K.good) { res.points.kicking = K.kind === 'pat' ? 1 : 3; res.possession = null; res.ballOn = null; }
      else { res.possession = K.kind === 'pat' ? null : 'receiving'; res.ballOn = K.kind === 'pat' ? null : Math.max(20, Math.round(K.L + 7)); }
      K.result = res; return res;
    }
  }
  if (why === 'safety' || (K.blocked && K.recovered === 'kicking' && y > 100)) { res.safety = true; res.points.receiving = 2; res.possession = 'kicking-free-kick'; res.ballOn = null; K.outcome = 'blocked'; K.note = 'blocked into the end zone: a safety'; }
  else if (why === 'touchdown') { res.td = true; res.points.receiving = 6; res.ballOn = null; K.outcome = K.blocked ? 'blocked' : K.outcome || 'return'; }
  else if (why === 'touchback') { res.touchback = true; res.ballOn = K.kind === 'kickoff' ? KO_TB : PUNT_TB; K.outcome = 'touchback'; }
  // (a blocked kick the kicking team falls on behind the line: it is still a kick on fourth down, the other team's ball)
  else if (K.recovered === 'kicking' && K.blocked) { res.ballOn = clamp(Math.round(y), 1, 99); K.note = 'blocked, recovered by the kicking team: turned over at the spot'; }
  else if (K.recovered === 'kicking') { res.possession = 'kicking'; res.ballOn = clamp(Math.round(100 - y), 1, 99); }
  else if (why === 'out' && K.kind === 'kickoff' && !K.retFrom && K.retFrom !== 0 && K.style !== 'onside') { res.ballOn = KO_OOB; K.outcome = 'out of bounds'; }
  else if (y <= 0 && K.retFrom !== undefined) {
    // down in his own end zone: a touchback if he never brought it out, else a safety
    if (K.retFrom <= 0 && (W.maxY === undefined || W.maxY <= 0)) { res.touchback = true; res.ballOn = K.kind === 'kickoff' ? KO_TB : PUNT_TB; K.outcome = 'touchback'; }
    else { res.safety = true; res.points.kicking = 2; res.ballOn = null; K.outcome = 'safety'; }
  } else res.ballOn = clamp(Math.round(y), 1, 99);
  if (K.retFrom !== undefined && !res.touchback) { K.retYards = Math.round((Math.min(y, 100) - K.retFrom) * 10) / 10; if (!K.outcome || K.outcome === 'downed') K.outcome = 'return'; }
  if (K.kind === 'punt' && K.gross !== undefined) K.net = Math.round((K.L - (res.ballOn !== null && res.possession === 'receiving' ? res.ballOn : res.touchback ? PUNT_TB : 0)) * 10) / 10;
  K.result = res;
  return res;
}

function kickStep(W) {
  snap(W);
  const K = W.kick;
  if (W.phase === 'run' && (W.maxY === undefined || W.rb.y > W.maxY)) W.maxY = W.rb.y;
  if (W.dead) { for (const p of W.players) p.wantV = [0, 0]; }
  else if (W.phase === 'pre') kickPre(W);
  else if (W.phase === 'air') {
    const b = kickBallAt(W, W.t);
    W.ball = { x: b.x, y: b.y, carrier: -1 }; K.z = b.z;
    for (const d of W.defs) if (!d.spec || d.safety) coverKick(W, d); else d.wantV = [0, 0];
    if (K.kind === 'fg' || K.kind === 'pat') for (const p of W.players) p.wantV = [p.vx * 0.5, p.vy * 0.5];
    else if (K.style === 'onside') {
      // an onside kick: everybody near it goes for the ball as it is kicked (a return team that was not expecting it
      // turns a beat late; the hands team was waiting for it)
      const late = K.call === 'hands' ? 0.05 : ONSIDE_LATE, at = K.roll ? { x: K.land.x + K.roll.vx / K.roll.f * 0.8, y: K.land.y + K.roll.vy / K.roll.f * 0.8 } : K.land;
      for (const p of W.players) {
        if (hyp(p.x - at.x, p.y - at.y) > 25 || (p.side === 'O' && W.t - K.tK < late) || p.spec) { if (p.side === 'O' && W.t - K.tK < late) p.wantV = [0, -2]; continue; }
        const b = W.ball, tx = (at.x + b.x) / 2, ty = (at.y + b.y) / 2, dx = tx - p.x, dy = ty - p.y, dl = Math.max(hyp(dx, dy), 0.05);
        p.wantV = [dx / dl * p.vmax, dy / dl * p.vmax];
      }
    } else {
      if (W.tick % 3 === 0) { const rr = W.rb; W.rb = { x: K.land.x, y: K.land.y, vx: 0, vy: 0 }; W.blockers = W.off.filter((p) => p !== K.ret && (K.kind === 'kickoff' || p.jam || (K.call === 'return' && (p.peel || !p.rush)))); retAssign(W); W.rb = rr; }
      for (const b2 of W.blockers) retBlockerMove(W, b2);
      for (const p of W.off) if (!W.blockers.includes(p) && p !== K.ret) p.wantV = [0, 0];
      returnerAir(W);
    }
    if (W.t >= K.tLand) {
      if (K.kind === 'fg' || K.kind === 'pat') { W.events.push({ t: W.t, kind: K.good ? 'fg-good' : 'fg-miss', why: K.miss }); kickDead(W, K.good ? 'good' : 'no good', null, K.L); }
      else if (K.style === 'onside' || K.style === 'squib') kickLoose(W, K.land, K.fly, true);
      else kickCatch(W);
    }
  } else if (W.phase === 'loose') {
    looseThink(W);
    if (W.tick % 3 === 0 && K.kind !== 'fg' && K.kind !== 'pat') { W.blockers = W.off.filter((p) => p !== K.ret && hyp(p.x - K.loose.x, p.y - K.loose.y) > 3); }
    looseStep(W);
  } else if (W.phase === 'run') {
    kickRunner(W);
    if (W.tick % 3 === 0) retAssign(W);
    for (const b of W.blockers) retBlockerMove(W, b);
    if (K.blocked) for (const p of W.off) if (p !== W.rb) { const dx = W.rb.x - p.x, dy = W.rb.y + 3 - p.y, dl = Math.max(hyp(dx, dy), 0.1); p.wantV = [dx / dl * p.vmax * 0.8, dy / dl * p.vmax * 0.8]; }
    for (const d of W.defs) coverKick(W, d);
    // (a cover man the return has gone past comes off his block and chases)
    for (const e of W.engs.slice()) if (W.rb.y - e.d.y > 2.5 && W.R() < 3.0 * DT) releaseEng(W, e, true);
    W.ball = { x: W.rb.x, y: W.rb.y, carrier: W.rb.id }; K.z = 1.0;
  }
  if (W.phase === 'run' || W.phase === 'air' || W.phase === 'loose' || (W.phase === 'pre' && K.kind === 'punt')) engagements(W);
  integrate(W);
  collisions(W);
  if (W.phase === 'run' && !W.dead) tackles(W);
  W.t += DT; W.tick++;
  record(W); W.frameBallZ.push(Math.round((K.z || 0) * 100) / 100); W.frameHolder.push(W.ball.carrier >= 0 ? W.ball.carrier : -1);
}
function simulateKick(seed, opts) {
  const W = createKickWorld(seed, opts);
  record(W); W.frameBallZ.push(0); W.frameHolder = [-1];      // (who has the ball, frame by frame: -1 in the air or loose)
  const hook = opts && opts.onStep;
  while (W.t < 16) {
    kickStep(W);
    if (hook) hook(W);
    if (W.dead && W.t - W.deadT > 0.9) break;
  }
  if (!W.result) { endPlay(W, 'time', null); W.result.yards = W.rb.y; }
  finishKick(W);
  return W;
}


// (_launch, _qbValue: for tools - the throw he would make to a man now, and what he thinks of it)
// ================================================================ THE HUMAN (5 Oct 2026)
// One offensive player steered from a phone (play.html), everyone else as always. W.human is the stick, set by the page
// before each step: { x, y } (a direction in field yards, length 0-1), sprint (the outer ring), throwTo (a receiver's
// label, once). Nothing here runs unless W.human exists, so the game, the sweeps and the tests never see it.
//   On a pass play, before the throw: the QB. No stick: he takes his drop and stands in the pocket. Jog: he moves in
//   the pocket. Sprint: he is SCRAMBLING (faster, wilder throws, the far side of the field harder to hit; the
//   coverage plays the scramble drill). A tapped receiver gets the ball, the throw built as the QB's own would be.
//   Past the line or at the sideline he tucks it and is a runner.
//   On a run play the QB hands off as drawn; from the handoff (or the catch, or the tuck) the stick steers whoever has
//   the ball. Jog: two-thirds speed and quicker on his feet, to wait for a hole or cut. Sprint: everything he has.
//   No stick: he keeps going the way he is running, at a jog.
const HUMAN_JOG = RG('HUMAN_JOG', 0.64), HUMAN_JOG_A = RG('HUMAN_JOG_A', 1.6), HUMAN_DEAD = 0.15;
function humanPlayer(W) {
  if (W.dead || !W.human) return null;
  if (W.phase === 'run' && W.rb && W.rb.side === 'O') return W.rb;
  if (W.phase === 'pre' && W.play.pass) return W.qb;
  return null;
}
// THE MOVES (5 Oct): three buttons for the ball carrier (H.move = 'stop' | 'spin' | 'dive', taken once).
//   STOP: he plants, everything into stopping for MV_STOP_T, and the first steps out of it are quick (MV_BURST_T at
//     MV_BURST_A times his acceleration) whichever way the stick points: the way to change direction sharply. A
//     defender closing on him fast in front of him overruns it (he carries on past, then has to recover); one who
//     comes under control, slower or a sure tackler, is not fooled and has a man standing still to tackle.
//   SPIN: MV_SPIN_T, at MV_SPIN_V of his speed. A man close in front who sees it coming may bite on it; the first
//     man to get his hands on him in it tackles him at MV_SPIN_P of his odds (spun off if he misses); a second man
//     arriving tackles him as usual. Spinning in the arms of one man (a wrap) breaks it MV_SPIN_WRAP of the time.
//   DIVE: he goes down forward, about two yards in the air in MV_DIVE_T; the ball is down where he lands. A man on
//     him in the air (closer than 1.1 yd) ends it where he is.
// The defenders see each move only as the simulation always lets them see the runner (the 0.1 s lag), so the move
// works on the men already committed at speed and not on the ones who have time to see it.
const MV_STOP_T = RG('MV_STOP_T', 0.22), MV_BURST_T = RG('MV_BURST_T', 0.35), MV_BURST_A = RG('MV_BURST_A', 1.8), MV_COOL = RG('MV_COOL', 0.8);
const MV_SPIN_T = RG('MV_SPIN_T', 0.5), MV_SPIN_V = RG('MV_SPIN_V', 0.75), MV_SPIN_P = RG('MV_SPIN_P', 0.5), MV_SPIN_WRAP = RG('MV_SPIN_WRAP', 0.4), MV_DIVE_T = RG('MV_DIVE_T', 0.35);
const MV_FOOL = RG('MV_FOOL', 0.8), MV_FOOL_CLOSE = RG('MV_FOOL_CLOSE', 4.5);
function humanStartMove(W, p, kind) {
  const H = W.human, t = W.t, sp = hyp(p.vx, p.vy);
  if (t < (H.moveCool || 0)) return;
  const hx = sp > 0.5 ? p.vx / sp : 0, hy = sp > 0.5 ? p.vy / sp : 1;
  if (kind === 'spin' && W.wrap) {                             // spinning out of the arms of one man
    if (W.wrap.list.length !== 1) return;
    const d = W.wrap.list[0];
    H.moveCool = t + MV_COOL;
    W.events.push({ t, kind: 'juke', human: true, move: 'spin', who: p.label, target: d.label, until: t + MV_SPIN_T, fake: 1 });
    if (W.R() < MV_SPIN_WRAP * W.tune.power * (d.mass > 1.05 ? 0.6 : 1) * clamp(1.2 - 0.4 * (d.wrapSk || 0), 0.6, 1.2)) {
      W.wrap = null; d.tkCool = 1.0; d.stun = 0.7; d.stunF = 0.35; p.stun = 0.2; p.stunF = 0.8;
      W.events.push({ t, kind: 'broken', who: d.label, wrapped: true, spin: true });
      W.hmove = { kind: 'spin', t0: t, hx, hy, fooled: new Set(), until: t + MV_SPIN_T };
    }
    return;
  }
  if (W.wrap) return;
  H.moveCool = t + MV_COOL + (kind === 'stop' ? MV_STOP_T : 0);
  const m = { kind, t0: t, hx, hy, fooled: new Set(), y0: p.y };
  // who bites: men in front of him, close, coming at him fast
  let near = null, nd = 99;
  for (const d of W.defs) {
    if (d.engs.length || d.down || d.stun > 0) continue;
    const rx = p.x - d.x, ry = p.y - d.y, dist = hyp(rx, ry);
    if (dist < nd) { nd = dist; near = d; }
    if (kind === 'dive' || dist > (kind === 'spin' ? 2.8 : MV_FOOL_CLOSE) || dist < 0.6) continue;
    const closing = (d.vx * rx + d.vy * ry) / dist - (p.vx * rx + p.vy * ry) / dist;          // how fast the gap is shutting
    if (closing < (kind === 'spin' ? 2.5 : 4.5)) continue;                                   // (under control: he sees it)
    const odds = MV_FOOL * clamp((closing - 3.5) / 4, 0.3, 1) * clamp(1.15 - 0.45 * (d.wrapSk || 0), 0.35, 1.15);
    if (W.R() < odds) m.fooled.add(d.id);
  }
  m.until = t + (kind === 'stop' ? MV_STOP_T + MV_BURST_T : kind === 'spin' ? MV_SPIN_T : MV_DIVE_T);
  W.hmove = m;
  if (kind === 'dive') { W.events.push({ t, kind: 'dive', human: true, who: p.label, until: t + MV_DIVE_T }); return; }
  W.events.push({ t, kind: 'juke', human: true, move: kind === 'stop' ? 'stutter' : 'spin', who: p.label, target: near ? near.label : null, until: m.until + 0.1, fake: (W.R() < 0.5 ? 1 : -1) });
}
// the move in progress: true when it decides where he goes this step
function humanMoveStep(W, p) {
  const m = W.hmove, H = W.human, age = W.t - m.t0;
  if (W.t >= m.until) { if (m.kind === 'dive') { endPlay(W, 'tackle', null); W.result.dive = true; } W.hmove = null; return false; }
  if (m.kind === 'stop') {
    if (age < MV_STOP_T) { p.wantV = [0, 0]; p.engA = Math.max(p.amax * 1.9, 14); return true; }
    if (hyp(H.x, H.y) >= HUMAN_DEAD) { H.amax0 = p.amax; H.boosted = p; p.amax *= MV_BURST_A; }      // out of the plant: the quick first steps
    return false;
  }
  if (m.kind === 'spin') {
    let dx = H.x, dy = H.y; if (hyp(dx, dy) < HUMAN_DEAD) { dx = m.hx; dy = m.hy; }
    const l = Math.max(hyp(dx, dy), 0.01), v = p.vmax * MV_SPIN_V;
    p.wantV = [dx / l * v, dy / l * v]; return true;
  }
  if (m.kind === 'dive') {
    const v = Math.max(hyp(p.vx, p.vy), 6.3);
    p.wantV = [m.hx * v, m.hy * v]; p.engA = 30;
    for (const d of W.defs) if (!d.down && !d.engs.length && hyp(d.x - p.x, d.y - p.y) < 1.1) { endPlay(W, 'tackle', d); W.result.dive = true; W.hmove = null; return true; }
    return true;
  }
  return false;
}
// a defender who bit on the move: the stop he overruns, the spin he lunges at
function humanFooled(W, d) {
  const m = W.hmove, age = W.t - m.t0, sp = hyp(d.vx, d.vy);
  if (m.kind === 'stop' && age < 0.35 && sp > 0.5) { d.wantV = [d.vx / sp * Math.max(sp, d.vmax * 0.85), d.vy / sp * Math.max(sp, d.vmax * 0.85)]; return true; }
  if (m.kind === 'spin' && age < 0.3) { const rb = W.rb; d.wantV = [(rb.x + m.hx - d.x) * 4, (rb.y + m.hy - d.y) * 4]; return true; }
  if (age < (m.kind === 'stop' ? 0.75 : 0.65)) { d.stun = Math.max(d.stun, 0.1); d.stunF = 0.45; }
  return false;
}
// the tackle odds of a man reaching him during a move
function humanMoveOdds(W, d, p) {
  const m = W.hmove, age = W.t - m.t0;
  if (m.fooled.has(d.id) && age > 0.08) p *= clamp(0.4 + 0.3 * (d.wrapSk || 0), 0.2, 0.75);
  if (m.kind === 'spin' && !m.contact) { m.contact = d.id; p *= MV_SPIN_P / clamp(0.8 + 0.3 * (d.wrapSk || 0), 0.8, 1.3); m.spunOff = d; }
  return p;
}
function humanMove(W) {
  const p = humanPlayer(W), H = W.human;
  if (p && H.move) { const k = H.move; H.move = null; if (W.phase === 'run' && p === W.rb) humanStartMove(W, p, k); }
  if (W.hmove && (!p || p !== W.rb || W.phase !== 'run')) W.hmove = null;
  if (!p) return;
  if (W.wrap && p === W.rb) {                                  // (held: the wrap sets how fast; the stick, which way he falls)
    const m = hyp(H.x, H.y), sp = hyp(p.wantV[0], p.wantV[1]);
    if (m >= HUMAN_DEAD && sp > 0.05) {
      let dx = p.wantV[0] / sp * 0.4 + H.x / m * 0.6, dy = p.wantV[1] / sp * 0.4 + H.y / m * 0.6; const dl = Math.max(hyp(dx, dy), 0.01);
      const k = sp * (H.sprint ? 1.15 : 1); p.wantV = [dx / dl * k, dy / dl * k];
    }
    return;
  }
  if (W.hmove && humanMoveStep(W, p)) return;
  const m = Math.min(1, hyp(H.x, H.y));
  if (m < HUMAN_DEAD) {
    if (p === W.qb && W.phase === 'pre') return;              // (his drop, or standing in the pocket: humanQB)
    const sp = hyp(p.vx, p.vy), k = HUMAN_JOG * p.vmax;
    p.wantV = sp > 0.5 ? [p.vx / sp * k, p.vy / sp * k] : [0, k];
    return;
  }
  const ux = H.x / hyp(H.x, H.y), uy = H.y / hyp(H.x, H.y), v = p.vmax * (H.sprint ? 1 : HUMAN_JOG * Math.max(0.35, m));
  p.wantV = [ux * v, uy * v];
  if (!H.sprint) { H.amax0 = p.amax; H.boosted = p; p.amax *= HUMAN_JOG_A; }
}
// the blockers block for the way the human is going: a lane straight along his stick (or his run)
// HUMAN_LANE: 1, the blockers lead along the stick every step (as if they read his mind); below 1, that much of the
// way between the stick and the play as it was drawn (the called hole, then straight up the field)
const HUMAN_LANE = RG('HUMAN_LANE', 0);
function humanLane(W) {
  const rb = W.rb, H = W.human;
  let dx = H.x, dy = H.y;
  if (hyp(dx, dy) < HUMAN_DEAD) { dx = rb.vx; dy = rb.vy; }
  if (HUMAN_LANE < 1) {
    if (!W.humanAim) W.humanAim = { x: W.aim.x, y: Math.max(W.aim.y, 1.5) };
    const a = W.humanAim, ax = rb.y < a.y - 0.5 ? a.x - rb.x : 0, ay = rb.y < a.y - 0.5 ? a.y - rb.y : 1, al = Math.max(hyp(ax, ay), 0.1), sl = Math.max(hyp(dx, dy), 0.1);
    dx = dx / sl * HUMAN_LANE + ax / al * (1 - HUMAN_LANE); dy = dy / sl * HUMAN_LANE + ay / al * (1 - HUMAN_LANE);
  }
  if (hyp(dx, dy) < 0.1) { dx = 0; dy = 1; }
  const l = hyp(dx, dy), ux = dx / l, uy = dy / l, th = Math.atan2(ux, uy), pts = [];
  for (let i = 1; i <= 20; i++) pts.push([rb.x + ux * i, rb.y + uy * i]);
  W.lane = Object.assign(W.lane || {}, { theta: th, th1: th, th2: th, s1: 0, pts, since: W.lane && W.lane.since || W.t, locked: W.t });
  if (HUMAN_LANE >= 1) W.aim = { x: rb.x + ux * 6, y: rb.y + uy * 6 };
  W.lane.juke = null;
}
function humanQB(W) {
  const qb = W.qb, P = W.pass, H = W.human, t = W.t;
  P.dumpTried = true;                                         // (the AI's dump-off under a sack: not his call now)
  qb.engA = 0;
  W.ball.x = qb.x + 0.3; W.ball.y = qb.y - 0.1;
  if (P.scramble && P.drillT !== undefined && t - P.drillT >= DRILL_EVERY) drillSpots(W);
  if (H.throwTo) {
    const m = W.off.find((q) => q.label === H.throwTo); H.throwTo = null;
    if (m && m !== qb && qb.y < 0 && released(W, m)) {
      const o = throwMenu(W, m) || humanAim(W, m);
      if (o) { if (P.scramble) o.far = (m.x - qb.x) * (P.side || 1) < -3; launch(W, m, o); return; }
    }
  }
  const mag = hyp(H.x, H.y);
  if (mag < HUMAN_DEAD) {
    // (thumb off the stick: his own feet. The drop, then the pocket: a step away from a man coming free, up in the
    // pocket away from an end coming round; he never leaves it on his own. Standing like a statue he was sacked on
    // a third of the snaps held to 2.4 s, against 4% for the QB's own feet.)
    if (!P.scramble) qbFeet(W); else qb.wantV = [qb.vx * 0.85, qb.vy * 0.85];
  } else if (H.sprint && !P.scramble) {
    P.scramble = true; P.scrambleT = t; P.forced = false; P.mode = 'roll'; P.side = Math.sign(H.x) || 1;
    W.events.push({ t, kind: 'scramble', mode: P.mode, side: P.side, human: true });
    scrambleDrill(W);
  } else if (P.scramble && Math.abs(H.x) > 0.3 && Math.sign(H.x) !== P.side) P.side = Math.sign(H.x);      // (drillSpots re-runs the drill for the other side)
  if (P.scramble && t - P.scrambleT < QB_BURST_T) qb.engA = QB_BURST_A;
  if (qb.y >= -0.2 || Math.abs(qb.x) > SIDE - 0.4) tuck(W);
}
// a throw to a man the QB's own menu has no spot for (still tied up, out of range): at him, where he will be
function humanAim(W, m) {
  const qb = W.qb, P = W.pass;
  let dist = hyp(m.x - qb.x, m.y - qb.y), tt = throwTime(0, dist, P.arm), aim = routeAhead(m, tt);
  dist = Math.min(hyp(aim.x - qb.x, aim.y - qb.y), throwMax(1, P.arm)); tt = throwTime(0, dist, P.arm); aim = routeAhead(m, tt);
  let near = null, nd = 99; for (const d of W.defs) { const dd = hyp(d.x - aim.x, d.y - aim.y); if (dd < nd) { nd = dd; near = d; } }
  return { aim, t: tt, k: 0, dist, sep: Math.min(nd, 6), score: 0, near, help: false, far: false, spot: 'on him' };
}
// what the page draws over the field: whom the human has, and for each receiver whether he can be thrown to now
function humanView(W) {
  const p = humanPlayer(W), P = W.pass, qb = W.qb, can = !!(W.play.pass && W.phase === 'pre' && qb.y < 0);
  const receivers = W.off.filter((m) => m !== qb && m.route).map((m) => {
    let nd = 99; for (const d of W.defs) if (!d.down) nd = Math.min(nd, hyp(d.x - m.x, d.y - m.y));
    return { label: m.label, role: m.role, id: m.id, x: m.x, y: m.y, live: can && released(W, m), open: nd, far: !!(P && P.scramble && (m.x - qb.x) * (P.side || 1) < -3) };
  });
  return { player: p ? p.id : -1, label: p ? p.label : null, phase: W.phase, scramble: !!(P && P.scramble), canThrow: can, receivers };
}
// a play stepped by hand ends the way simulate ends one
function liveFinish(W) {
  if (!W.result) endPlay(W, 'time', null);
  if (W.pass && ['incomplete', 'intercepted'].includes(W.result.why)) W.result.yards = 0;
  else W.result.yards = W.result.why === 'tackle' ? Math.max(W.rb.y, W.maxY || -9) : W.rb.y;
  W.result.x = W.rb.x;
  return W.result;
}
function liveWorld(seed, opts) { const W = createWorld(seed, opts); record(W); W.human = { x: 0, y: 0, sprint: false, throwTo: null }; return W; }

G.BetterOracle = { liveWorld, liveFinish, humanView, _qbRunLook: (W) => qbRunLook(W), _throwMenu: (W, p) => throwMenu(W, p), _qbValue: (W, p, o) => qbValue(W, p, o), _launch: (W, p, o) => { o = o || throwMenu(W, p); if (!o) return null; launch(W, p, o); return o; }, _jumpBall: (W, p, floor) => { W.jdbg = {}; const o = jumpBall(W, p, floor === undefined ? LETFLY_LATE_ALL : floor, false); const why = Object.keys(W.jdbg)[0]; W.jdbg = null; return o || { no: why }; }, _beatsToLine: (W, a) => beatsToLine(W, W.qb, a), _zoneOf: (d) => zoneOf(d), RUN_PLAYS, PASS_PLAYS, PLAYS, DEFENSES, RATING_TIERS, RATING_GROUPS, TECHS, COMMITS, LINES, SPIES, SCRAMBLES, SCR_STYLE, OLD_CALLS, gameDefenseIds, ratingsOf, simulate, createWorld, step, DT, SIDE, LANES, simulateKick, createKickWorld, kickStep, KICK_TYPES, KICK_CALLS };
if (typeof module !== 'undefined') module.exports = G.BetterOracle;
})(typeof window !== 'undefined' ? window : globalThis);
