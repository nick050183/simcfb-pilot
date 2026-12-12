// THE COACHES: what the CPU calls on every snap, and when it kicks, goes for it, takes a timeout, kneels or spikes.
// A stop-gap port of the old coordinator (src/cpu/ingame/gamePlans.ts and autoPlay.ts) onto the new simulation's 46
// plays and 40 defensive calls. It only reads what a coach on the sideline could see: score, clock, down, distance,
// field position, the offence's personnel, the two rosters' ratings and how the game has gone so far.
// Runs in node (require) and the browser (sets globalThis.FootballCoach).
(function (G) {
const other = (t) => (t === 'home' ? 'away' : 'home');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ the clock and the score, as a coach reads them
const inOT = (s) => s.quarter > 4;
const gameLeft = (s) => (inOT(s) ? 0 : (4 - s.quarter) * (s.quarterLen || 900) + s.clock);
const marginFor = (s, team = s.possession) => s.score[team] - s.score[other(team)];
// SHORT QUARTERS (5 Oct, the phone game): "five minutes left" means a quarter of the game in a 15-minute quarter and
// the whole fourth in a 5-minute one. The last two minutes of a half are the real clock in every game (and the
// accelerated clock stops there, engine.js), so a horizon is kept to 2:00 and only the part above it shrinks with the
// quarter: at 5-minute quarters 5:00 is 3:00 and 8:00 is 4:00. At 15 minutes nothing changes.
const late = (s, sec) => (sec <= 120 ? sec : 120 + (sec - 120) * clamp((s.quarterLen || 900) / 900, 0.1, 1));
const scoresBehind = (m) => (m >= 0 ? 0 : Math.ceil(-m / 8));
// the last two minutes of a half, when the clock rules change and the two-minute drill starts
const lateHalf = (s) => (s.quarter === 2 || s.quarter === 4) && s.clock <= 120;
// roughly what one scoring drive costs when the clock is being stopped
const SECONDS_PER_SCORE = 50;
function mustScoreNow(s, team = s.possession) {
  if (inOT(s)) return false;
  const m = marginFor(s, team);
  return m < 0 && gameLeft(s) <= scoresBehind(m) * SECONDS_PER_SCORE;
}
// DESPERATION (4 Oct): behind by two scores or more with about the time two quick drives and an onside kick take
// (150 s a score), or behind by anything with time for one drive. It is a throw nearly every snap.
const DESPERATE_PER_SCORE = 150;
function desperate(s, team = s.possession) {
  if (inOT(s)) return false;
  const m = marginFor(s, team), n = scoresBehind(m), left = gameLeft(s);
  return m < 0 && (left <= n * SECONDS_PER_SCORE || (n >= 2 && left <= n * DESPERATE_PER_SCORE));
}
// the offence is trying to score before the clock runs out (and plays fast): in the 4th, behind by one score from 5:00,
// two from 8:00, three or more from 12:00 (5 Oct; the three-score line was 8:00)
const HURRY_PER_SCORE = [0, 300, 480, 720];
// BEHIND IN THE 4TH (5 Oct, the user: "even with 6 minutes left only an idiot would actively run the ball... you can run
// a little bit but if you're running a lot you're killing your own clock"). Before the hurry-up starts, a team behind
// still leans to the pass: from 6:00 a score behind, 12:00 two, the whole quarter three; at least 65% / 75% / 80%
// throws, whatever the run has been doing.
const TRAILING_PER_SCORE = [0, 360, 720, 900], TRAILING_FLOOR = [0, 0.65, 0.75, 0.8];
function hurrying(s) {
  if (inOT(s)) return false;
  const m = marginFor(s);
  if (s.quarter === 2 && s.clock <= 120) return s.ballOn >= 20 || s.clock > 75;
  // (down four scores in the fourth the game is over: no hurry-up - it only gave both sides more possessions in a rout)
  if (s.quarter === 4) return (m < 0 && m > -28 && s.clock <= late(s, HURRY_PER_SCORE[Math.min(3, scoresBehind(m))])) || (m === 0 && s.clock <= 120 && s.ballOn >= 35);
  return false;
}
// the offence is ahead late and wants the clock to run
// GARBAGE TIME (6 Oct, the user: "Alabama could drop 100 on some FCS team but they'll put their 2nd or 3rd string in and
// generally stop trying"; Arkansas 100, North Alabama 7). How far a side is from the game still being a game: 0 a game;
// 1 a big lead (24+ in the second half, 31+ from the second quarter, 42+ any time) or a hopeless deficit (down 28+ in the
// fourth) - the backups play; 2 a rout (35+ in the second half, 28+ in the fourth) - the third string. The side ahead also runs the
// ball and the clock (engine.js), and stops throwing deep.
function garbage(s, side) {
  if (inOT(s)) return 0;
  const m = s.score[side] - s.score[other(side)], q = s.quarter;
  // (6 Oct, the user: "Florida put in their 2nd team at the beginning of Q3 against Campbell - it was 45-3 or something.
  // At some point the game is over and there's no sense in getting your players hurt": a man is hurt only on the snaps he
  // plays, engine.js INJ_PER_SNAP, so sitting him is how he stays healthy)
  if ((q >= 3 && m >= 35) || (q === 4 && m >= 28)) return 2;
  if ((q >= 3 && m >= 24) || (q >= 2 && m >= 31) || m >= 42 || (q === 4 && m <= -28)) return 1;
  return 0;
}
const bleeding = (s) => !inOT(s) && ((s.quarter === 4 && marginFor(s) > 0 && s.clock <= late(s, 330)) || garbage(s, s.possession) > 0 && marginFor(s) > 0);

// ------------------------------------------------------------------ kicking
// the make chance the simulation's own kick has (sim.js FG_SIG, FG_RANGE): the kick's spread is the kicker's accuracy
// (about 4 degrees at 75), how far it carries is his leg (55 yd at 75); straight enough to go between the uprights
// (18.5 ft) and long enough to get there. (3 Oct: it was a hand-fitted curve; now the coach sees the kick he gets.)
const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const fgSig = (k) => clamp(4.0 - 0.085 * (k.accuracy - 75), 1.6, 7) * Math.PI / 180, fgRange = (k) => 55 + 0.4 * (k.power - 75);
function fgChance(team, dist) {
  const k = team.kicker, straight = erf(Math.atan(3.08 / dist) / (fgSig(k) * Math.SQRT2)), long = 0.5 * (1 + erf((fgRange(k) - dist) / (2.2 * Math.SQRT2)));
  return clamp(straight * long * 0.985, 0.01, 0.995);          // (and a kick is blocked now and then)
}
const fgDistance = (s) => Math.round(100 - s.ballOn + 17);
const fgMax = (team) => fgRange(team.kicker) + 1;
const inRange = (s, team, min = 0.45) => fgDistance(s) <= fgMax(team) + (min < 0.3 ? 5 : 0) && fgChance(team, fgDistance(s)) >= min;

// ------------------------------------------------------------------ the play sheets (sim play ids; any can be flipped)
const R = (ids) => ids.map((i) => 'r-' + i), P = (ids) => ids.map((i) => 'p-' + i);
const SHEETS = {
  balancedRuns: R(['c2t_inside_zone', 'c2t_outside_zone', 'c2t_counter', 'c2t_toss', 'c2b_iso', 'c2b_power', 'c2b_counter', 'c2b_outside_zone', 'c2b_toss_sweep', 'c2b_trap', 'c3d_inside_zone', 'c3d_counter']),
  spreadRuns: R(['c3d_inside_zone', 'c3d_counter', 'c3t_inside_zone', 'c4w_inside_zone', 'c4w_counter']),
  powerRuns: R(['c2t_inside_zone', 'c2t_outside_zone', 'c2t_counter', 'c2t_toss', 'c2t_split_zone', 'c2b_iso', 'c2b_power', 'c2b_counter', 'c2b_outside_zone', 'c2b_toss_sweep', 'c2b_lead_weak', 'c2b_trap']),
  // short yardage: downhill runs between the tackles out of heavy and I-formation sets
  shortYardageRuns: R(['chv_iso', 'chv_power', 'chv_inside_zone', 'c2b_iso', 'c2b_power', 'c2t_inside_zone']),
  goalLineRuns: R(['chv_iso', 'chv_power', 'chv_inside_zone', 'chv_counter', 'chv_iso_weak', 'c2b_iso', 'c2b_power']),
  // late and ahead: keep it on the ground and in bounds
  clockRuns: R(['c2b_iso', 'c2b_power', 'c2t_inside_zone', 'c2b_trap', 'chv_inside_zone', 'c3d_inside_zone']),
  shortPasses: P(['c3d_stick', 'c3d_mesh', 'c4w_stick', 'c4w_slant_flat', 'c4w_mesh', 'c5w_spacing', 'c5w_slant_flat', 'c5w_mesh']),
  balancedPasses: P(['c3d_stick', 'c3d_smash', 'c3d_mesh', 'c3t_flood', 'c3t_dagger', 'c2t_dig_post', 'c4w_smash', 'c4w_dagger', 'c4w_stick']),
  spreadPasses: P(['c3d_smash', 'c3t_flood', 'c3t_dagger', 'c4w_stick', 'c4w_slant_flat', 'c4w_smash', 'c4w_mesh', 'c4w_dagger', 'c5w_spacing', 'c5w_mesh']),
  playAction: P(['c2t_pa_boot', 'c2b_pa_boot', 'c2b_pa_deep_cross', 'c2t_dig_post']),
  deepPasses: P(['c3d_four_verticals', 'c3t_verticals', 'c4w_four_verticals', 'c5w_verticals', 'c2t_twin_seams', 'c2b_pa_deep_cross']),
  redZonePasses: P(['c3d_stick', 'c4w_slant_flat', 'c5w_slant_flat', 'c3t_flood', 'c3d_smash', 'c2t_pa_boot', 'c4w_smash']),
  goalLinePasses: P(['chv_pa_boot', 'c2t_pa_boot', 'c4w_slant_flat', 'c3d_stick', 'c5w_slant_flat']),
  twoMinutePasses: P(['c3d_smash', 'c4w_smash', 'c3t_flood', 'c4w_slant_flat', 'c3d_stick', 'c4w_dagger', 'c5w_spacing', 'c3t_dagger']),
  hailMary: P(['c5w_verticals', 'c4w_four_verticals', 'c3t_verticals']),
};

// THE HEAD COACH'S SETTINGS (6 Oct, SimCFB; the user: "the user should be able to change whether they want a pass heavy,
// moderate, run heavy offense... how often to blitz, which package they prefer... how often to go for 4th down").
// s.style = { home, away } (createGame opts.style), each { offense, deep, coverage, blitz, fourth }; missing = normal.
//   offense   heavyRun | run | balanced | pass | heavyPass   moves every ordinary call 16 / 8 points toward the run or pass
//   deep      safe | normal | aggressive                     the share of shots down the field
//   coverage  balanced | man | zone | twoHigh | singleHigh   the coverage family it leans to
//   blitz     never | rarely | normal | often | allOut       how often it sends more than four
//   fourth    safe | normal | aggressive | always            how often it goes for it on fourth down
// The clock modes (the two-minute drill, desperation, bleeding the clock) still decide when the game demands it.
const OFFENSE_LEAN = { heavyRun: -0.16, run: -0.08, balanced: 0, pass: 0.08, heavyPass: 0.16 };
const DEEP_LEAN = { safe: 0.5, normal: 1, aggressive: 1.6 };
// how much of the run/pass lean a situation takes (6 Oct, the user: "even if it's run heavy you're still going to pass
// on 3rd and 12... super run heavy doesn't mean you don't pass when there is no other way or time is running out")
const LEAN_BY_SIT = { first_and_10: 1, early_short: 1, early_medium: 1, early_long: 0.6, third_short: 0.8, third_medium: 0.35, third_long: 0.1, goal_to_go: 1, catch_all: 1, trailing: 0.15, four_minute: 0.3 };
const DEEP_W = { safe: 0.4, normal: 1, aggressive: 2.2 };
const DEEP_BASE = globalThis.DEEP_BASE === undefined ? 0.55 : +globalThis.DEEP_BASE;
const PREP_LEAN = globalThis.PREP_LEAN === undefined ? 0.014 : +globalThis.PREP_LEAN;   // pass rate a rating point of drilled pass-over-run edge is worth
const BLITZ_K = { never: 0, rarely: 0.45, normal: 1, often: 1.8, allOut: 2.8 };
const FOURTH = { safe: 0.6, normal: 1, aggressive: 1.5, always: 2.2 };
// coverage family weights (man, Cover 2, Cover 3, Cover 4): how a preference leans the mix
const COVER_LEAN = { balanced: [1, 1, 1, 1], man: [2.2, 0.7, 0.8, 0.7], zone: [0.35, 1.25, 1.3, 1.25], twoHigh: [0.7, 1.9, 0.6, 1.9], singleHigh: [1.4, 0.45, 2.0, 0.45] };
const styleFor = (s, side) => (s.style && s.style[side]) || {};

// a team's offensive identity from its roster: a QB and receivers better than its back and line throw more
function styleOf(team) {
  const r = team.ratings, edge = (r.qb + r.wr) / 2 - (r.rb + r.ol) / 2;
  return { edge, kind: edge >= 4 ? 'spread' : edge <= -4 ? 'power' : 'balanced', passAdj: clamp(edge * 0.008, -0.08, 0.08) };
}
// the defence's base front against two-back sets, fixed per team (a 4-3 or a 3-4 staff)
const baseFront = (team) => ([...team.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 3 === 0 ? 'three_four' : 'four_three');

// ------------------------------------------------------------------ the situation (ported from coachingSituation)
// The clock modes come first. 'desperation' (pass only, above); 'hurry_up' is the TWO-MINUTE DRILL: the end of the
// first half, or behind late with time to spare (a score behind in the last five minutes, two or more in the last eight
// until desperation takes over), when a run is a waste of the clock: a draw now and then, a sneak on 3rd and a yard.
function situation(s) {
  if (desperate(s)) return 'desperation';
  if (!inOT(s)) {
    const m = marginFor(s), left = gameLeft(s);
    if (s.quarter === 2 && s.clock <= 120 && hurrying(s)) return 'hurry_up';
    if ((left <= late(s, 300) && m < 0) || (s.quarter === 4 && m < 0 && hurrying(s))) return 'hurry_up';
    if ((left <= late(s, 480) && m >= 9) || (left <= late(s, 300) && m > 0)) return 'four_minute';
    if (s.quarter === 4 && m < 0 && s.clock <= late(s, TRAILING_PER_SCORE[Math.min(3, scoresBehind(m))])) return 'trailing';
  }
  if (s.ballOn + s.togo >= 100) return 'goal_to_go';
  if (s.down === 1 && s.togo >= 8 && s.togo <= 12) return 'first_and_10';
  if (s.down >= 3) return s.togo <= 2.5 ? 'third_short' : s.togo <= 7 ? 'third_medium' : 'third_long';
  if (s.down === 2) return s.togo <= 3 ? 'early_short' : s.togo <= 7 ? 'early_medium' : 'early_long';
  return 'catch_all';
}
// (5 Oct: early downs a few points nearer the run - the run is worth as much as the throw now, and college teams run
// about half their snaps; first and 10 0.47 -> 0.43, 2nd and medium 0.49 -> 0.45, 2nd and long 0.66 -> 0.62)
const TENDENCY = {
  first_and_10: [0.43, 0.2], early_short: [0.36, 0.12], early_medium: [0.45, 0.16], early_long: [0.62, 0.16],
  third_short: [0.42, 0.06], third_medium: [0.8, 0.1], third_long: [0.93, 0.18], goal_to_go: [0.45, 0],
  four_minute: [0.2, 0.02], hurry_up: [0.87, 0.2], desperation: [0.97, 0.45], catch_all: [0.45, 0.16], trailing: [0.7, 0.2],
};

function pick(rng, list) { return list[Math.floor(rng() * list.length)]; }
function withFlip(rng, id) { return rng() < 0.5 ? id + '-m' : id; }
// ------------------------------------------------------------------ the offensive call (4 Oct: a coordinator's call)
// A coordinator decides run or pass for the situation, then the personnel and formation that go with it, then the play
// in it. The formation is all the defence gets to see, and it says a lot: nobody runs power from five wide, and a
// heavy goal-line set is a run four times in five. The play is chosen for the down and distance (past the sticks on 3rd
// and long, the quick game on 3rd and medium, a shot on 1st down or 2nd and short), for what the defence has been
// calling this game (each pass concept has the coverages it beats), and for the talent on the field.
// Sources for the rates: college run/pass by down (3rd and 5+ is a throw ~94% of the time; 2nd and 10 favours the
// pass), college coverage usage (Cover 3 ~25-35%, Cover 1 ~10-30%, Cover 4 ~15-20%, Cover 2 ~10-20%), the standard
// coverage beaters (Smash, Four Verticals, Dagger, Dig-Post v Cover 2; Flood, Stick, Seams v Cover 3; Mesh, Slant-Flat,
// crossers v man; the quick game v the blitz).
const FORM_NAMES = { chv: 'goal-line heavy (23 personnel)', c2b: 'the I (21 personnel)', c2t: 'two tight ends (12 personnel)', c3d: 'three wide (11 personnel)', c3t: 'trips (11 personnel)', c4w: 'four wide (10 personnel)', c5w: 'five wide, empty backfield' };
const formOf = (id) => id.slice(2, 5);
// what a pass concept beats, how deep it throws, and whether it is quick, a shot, or play action
const CONCEPT = {
  c2t_pa_boot: { beats: ['cover_3', 'cover_4'], depth: 7, pa: 1 }, c2t_dig_post: { beats: ['cover_2', 'cover_4', 'man'], depth: 14 }, c2t_twin_seams: { beats: ['cover_2', 'cover_3'], depth: 20, deep: 1 },
  c2b_pa_boot: { beats: ['cover_3', 'cover_4'], depth: 7, pa: 1 }, c2b_pa_deep_cross: { beats: ['man', 'cover_3'], depth: 16, deep: 1, pa: 1 },
  c3d_stick: { beats: ['cover_3', 'cover_4', 'blitz'], depth: 6, quick: 1 }, c3d_smash: { beats: ['cover_2', 'cover_4'], depth: 11 }, c3d_mesh: { beats: ['man', 'blitz', 'cover_3'], depth: 5, quick: 1 },
  c3d_four_verticals: { beats: ['cover_3', 'cover_2'], depth: 20, deep: 1 }, c3t_flood: { beats: ['cover_3', 'cover_4'], depth: 12 }, c3t_dagger: { beats: ['cover_3', 'cover_2'], depth: 14 },
  c3t_verticals: { beats: ['cover_2', 'cover_3'], depth: 22, deep: 1 }, c4w_four_verticals: { beats: ['cover_3', 'cover_2'], depth: 20, deep: 1 }, c4w_stick: { beats: ['cover_3', 'cover_4', 'blitz'], depth: 6, quick: 1 },
  c4w_slant_flat: { beats: ['cover_3', 'man', 'blitz'], depth: 5, quick: 1 }, c4w_smash: { beats: ['cover_2', 'cover_4'], depth: 11 }, c4w_mesh: { beats: ['man', 'blitz', 'cover_3'], depth: 5, quick: 1 },
  c4w_dagger: { beats: ['cover_3', 'cover_2'], depth: 14 }, c5w_spacing: { beats: ['cover_3', 'cover_4', 'blitz'], depth: 6, quick: 1 }, c5w_slant_flat: { beats: ['man', 'blitz'], depth: 5, quick: 1 },
  c5w_mesh: { beats: ['man', 'blitz'], depth: 6, quick: 1 }, c5w_verticals: { beats: ['cover_3', 'cover_2'], depth: 22, deep: 1 }, chv_pa_boot: { beats: ['cover_3', 'man'], depth: 6, pa: 1 },
};
const COV_NAME = { man: 'man', cover_2: 'Cover 2', cover_3: 'Cover 3', cover_4: 'Cover 4', blitz: 'the blitz' };
let PLAYLIST = null;
function playList() {
  if (PLAYLIST) return PLAYLIST;
  const B = G.BetterOracle; PLAYLIST = { run: {}, pass: {} };
  for (const id of Object.keys(B.PLAYS)) { if (!/^[rp]-/.test(id) || id.endsWith('-m')) continue; const k = id[0] === 'r' ? 'run' : 'pass', f = formOf(id); (PLAYLIST[k][f] = PLAYLIST[k][f] || []).push(id); }
  return PLAYLIST;
}
function wpick(rng, items) { const t = items.reduce((a, [, w]) => a + Math.max(0, w), 0); let r = rng() * t; for (const [v, w] of items) { r -= Math.max(0, w); if (r <= 0) return v; } return items[items.length - 1][0]; }
// what the other side has been doing this game (the engine keeps the book: s.scout)
function scoutOf(s, team) { s.scout = s.scout || {}; return (s.scout[team] = s.scout[team] || { off: [], def: [] }); }
// THE COUNTER TO WHAT THEY KEEP CALLING (10 Oct, the night tester: Outside Zone called on every snap went 9.1 yards a
// carry and won 86% of games, against 57% for the coach's own mix; the defence never changed how it played it. Its run
// sell-out shoots the inside gaps, which a wide run goes around; spreading the line to set the edge takes an outside run
// from 11 yards a carry to 5 on the sim.) A coordinator who sees the same play again and again from a set calls the
// answer to it: how much one play has been the offence's game from this formation (the play in full, its family -
// outside runs, inside runs, shots, the quick game, play action - in part), from half its calls on, more sure the more
// times he has seen it. Mixing it up beats him: the answer to an outside run is a poor call against an inside one.
const KEY_FROM = 0.5, KEY_FULL = 0.9, KEY_REPS = 12, KEY_FAMILY = 0.6;
const COUNTER = {
  'run-out': { line: 'spread', commit: 'normal', why: 'set the edge: they keep running wide' },
  'run-in': { line: 'pinch', commit: 'run', why: 'pinch and sell out: they keep running inside' },
  deep: { tech: 'cushion', commit: 'pass', cover: ['cover_4', 'man', 'cover_2'], why: 'two deep and stay on top: they keep throwing deep' },
  quick: { tech: 'press', why: 'press the quick game they keep calling' },
  pa: { commit: 'pass', why: 'no biting on the play action they keep calling' },
  stretch: { commit: 'run', why: 'sell out for the run: they keep running the stretch' },
};
// (10 Oct, before release: an answer must not help the play it answers. Against the same normal calls on the sim, 300
// snaps each: the spread line took Stretch Weak from 3.0 to 6.9 a carry (calling it on every snap won 70% of games);
// a run sell-out on a normal line holds it to 2.4. The spread line took Toss from two tight ends 4.7 -> 6.6, and every
// run answer helped it; press took Stick 3.8 -> 5.9, and cushion or a pass sell-out helped it too. Those two get no
// answer: the defence plays them as it would anyway.)
const ANSWER_FOR = { c2b_stretch_weak: 'stretch', c2t_toss: 'none', c3d_stick: 'none' };
function playFamily(id) {
  const b = id.replace(/-m$/, '');
  if (ANSWER_FOR[b.slice(2)]) return ANSWER_FOR[b.slice(2)];
  if (b.startsWith('r-')) return /outside_zone|toss|stretch|sweep/.test(b) ? 'run-out' : 'run-in';
  const c = CONCEPT[b.slice(2)] || {};
  return c.deep ? 'deep' : c.quick ? 'quick' : c.pa ? 'pa' : 'pass';
}
// the chance he calls the answer, and to what (null when nothing stands out)
function tendencyOf(s, team, form) {
  const book = scoutOf(s, team).off.filter((x) => x.form === form && x.play);
  if (book.length < 6) return null;
  const n = {}; for (const x of book) n[x.play] = (n[x.play] || 0) + 1;
  const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0], fam = playFamily(top);
  if (!COUNTER[fam]) return null;
  const kin = book.filter((x) => x.play !== top && playFamily(x.play) === fam).length;
  const seen = n[top] + KEY_FAMILY * kin, share = seen / book.length;
  const p = clamp((share - KEY_FROM) / (KEY_FULL - KEY_FROM), 0, 1) * clamp(seen / KEY_REPS, 0, 1);
  return p > 0 ? { fam, p } : null;
}
function coverageMix(s, defTeam) {
  const d = scoutOf(s, defTeam).def.slice(-30), n = d.length, mix = { man: 0, cover_2: 0, cover_3: 0, cover_4: 0, blitz: 0 };
  for (const x of d) mix[x.concept] = (mix[x.concept] || 0) + 1;
  // (shrunk toward a typical defence until there are enough snaps to believe it)
  const prior = { man: 0.2, cover_2: 0.15, cover_3: 0.3, cover_4: 0.18, blitz: 0.17 }, k = 8;
  for (const c of Object.keys(mix)) mix[c] = (mix[c] + prior[c] * k) / (n + k);
  return mix;
}
function boxMix(s, defTeam) { const d = scoutOf(s, defTeam).def.slice(-20); if (d.length < 5) return 0; return d.filter((x) => x.front === 'dime' || x.front === 'nickel').length / d.length - d.filter((x) => /bear|four_four|goal_line/.test(x.front)).length / d.length; }
function offenseCall(s, rng) {
  const offSide = s.possession, defSide = other(offSide), off = s.teams[offSide], def = s.teams[defSide], st = styleOf(off), sit = situation(s), stats = s.stats[offSide];
  let [passRate, deepShare] = TENDENCY[sit];
  const why = [], clockMode = sit === 'hurry_up' || sit === 'desperation';
  // (in a clock mode none of what follows moves the call off a throw: the clock decides, 4 Oct. A team 14 down with three
  // minutes left was still running because the run had gone well and the box was light.)
  const coachStyle = styleFor(s, offSide);
  if (!clockMode) {
    // (the lean is a taste, not a rule: full on early downs, a little on 3rd and long or behind late - a run-first team
    // still throws on 3rd and 12 - and none in the clock modes, which never get here)
    passRate += st.passAdj + (OFFENSE_LEAN[coachStyle.offense] || 0) * (LEAN_BY_SIT[sit] ?? 1);
    if (coachStyle.offense && coachStyle.offense !== 'balanced') why.push({ heavyRun: 'a run-first coach', run: 'leans on the run', pass: 'leans on the pass', heavyPass: 'an air raid coach' }[coachStyle.offense]);
    // how it has gone: lean on what works (shrunk toward normal until there are enough snaps to believe it)
    const ypc = (Math.min(stats.rushYds, stats.rushAtt * 12) + 4.5 * 12) / (stats.rushAtt + 12);
    const ypa = (Math.min(stats.passYds, stats.passAtt * 20) + 6.5 * 18) / (stats.passAtt + 18);
    const lean = clamp(((ypa - 6.5) * 3 - (ypc - 4.5) * 4) / 100, -0.1, 0.1);
    passRate += lean;
    if (lean >= 0.05) why.push('the passing game is working'); else if (lean <= -0.05) why.push('the run is working');
    // the matchups up front and outside, and the box the defence keeps showing
    // (with the week's practice in it: what this team drilled, and what the other one did - s.prepFx, engine.js)
    const fo = (s.prepFx && s.prepFx[offSide]) || {}, fd = (s.prepFx && s.prepFx[defSide]) || {}, r = (t, f, k) => t.ratings[k] + (f[k] || 0);
    const lineEdge = r(off, fo, 'ol') - (r(def, fd, 'dl') + r(def, fd, 'lb')) / 2, airEdge = (r(off, fo, 'qb') + r(off, fo, 'wr')) / 2 - r(def, fd, 'db');
    // a run game or a passing game drilled all week is leaned on (the practice is a plan, the call follows it)
    const drilled = ((fo.qb || 0) + (fo.wr || 0)) / 2 - ((fo.rb || 0) + (fo.ol || 0)) / 2;
    passRate += clamp(drilled * PREP_LEAN, -0.16, 0.16);
    passRate += clamp((airEdge - lineEdge) * 0.004, -0.06, 0.06);
    const box = boxMix(s, defSide);
    if (s.down <= 2) { passRate -= box * 0.08; if (box > 0.4) why.push('light boxes: run at them'); else if (box < -0.4) why.push('eight in the box: throw it'); }
  }
  deepShare *= DEEP_LEAN[coachStyle.deep] || 1;
  if (sit === 'trailing') { const f = TRAILING_FLOOR[Math.min(3, scoresBehind(marginFor(s)))]; if (passRate < f) passRate = f; why.push('behind late: throw it'); }
  const short = s.togo <= 1.5, goalLine = s.ballOn >= 97, longYd = s.togo >= 7;
  // fourth or third and a yard: line up heavy and run it up the middle (in a clock mode a sneak or a dive, sometimes)
  if (s.down >= 3 && short) passRate = sit === 'desperation' ? 0.75 : sit === 'hurry_up' ? 0.5 : s.down === 4 ? 0.12 : 0.22;
  // fourth and more than a couple, behind late: it has to be a throw
  if (s.down === 4 && !short && s.togo > 2.5 && clockMode) passRate = Math.max(passRate, 0.95);
  if (clockMode) why.push(sit === 'desperation' ? 'DESPERATION: pass only' : 'TWO-MINUTE DRILL: no time for runs');
  const backedUp = s.ballOn <= 8 && !clockMode;
  if (backedUp) { passRate = Math.min(passRate, 0.3); deepShare = 0; why.push('backed up: keep it safe'); }
  const noClockStops = clockMode && s.timeouts[offSide] === 0 && lateHalf(s) && !(short && s.down >= 3);
  if (bleeding(s) && s.clock <= late(s, 150)) passRate = s.down === 3 && s.togo >= 7 ? 0.15 : 0.04;
  const lastSnap = !inOT(s) && (s.quarter === 2 || (s.quarter === 4 && marginFor(s) <= 0)) && s.clock <= 8;
  passRate = noClockStops ? 1 : clamp(passRate, 0.03, 0.98);
  const pass = lastSnap ? true : rng() < passRate;
  const L = playList();
  // ---- the personnel and the formation, for a run or for a throw
  const style = st.kind, heavy = (short && s.down >= 2) || goalLine || (s.ballOn + s.togo >= 100 && s.togo <= 3);
  let fw;
  if (!pass) {
    if (heavy) fw = { chv: goalLine ? 5 : 3, c2b: 3, c2t: 2, c3d: style === 'spread' || clockMode ? 1.5 : 0.3 };
    else if (clockMode) fw = { c3d: 3, c4w: 3, c3t: 2 };
    else if (sit === 'four_minute') fw = { c2b: 3, c2t: 3, chv: 1, c3d: 1 };
    else fw = style === 'power' ? { c2b: 4, c2t: 3, chv: 0.5, c3d: 1.5, c4w: 0.3 } : style === 'spread' ? { c3d: 4, c3t: 2, c4w: 3, c2t: 1 } : { c2b: 2, c2t: 3, c3d: 3, c3t: 1, c4w: 1 };
  } else if (lastSnap && s.ballOn >= 45) fw = { c5w: 3, c4w: 2, c3t: 1 };
  else if (heavy) fw = { chv: goalLine ? 3 : 1, c2t: 2, c2b: 1.5, c3d: 1.5, c4w: 1 };
  else if (clockMode || (s.down >= 3 && longYd)) fw = { c4w: 3, c5w: 2, c3t: 2, c3d: 2, c2t: 0.3 };
  else if (sit === 'four_minute') fw = { c2b: 2, c2t: 3, c3d: 1 };
  else fw = style === 'power' ? { c2t: 2.5, c2b: 1.5, c3d: 3, c3t: 1.5, c4w: 1.2, c5w: 0.2 } : style === 'spread' ? { c3d: 2, c3t: 2, c4w: 3.5, c5w: 1.2, c2t: 0.5 } : { c2t: 1.5, c2b: 0.8, c3d: 3, c3t: 2, c4w: 2.5, c5w: 0.6 };
  const kind = pass ? 'pass' : 'run';
  const forms = Object.entries(fw).filter(([f]) => L[kind][f] && L[kind][f].length);
  const form = wpick(rng, forms.length ? forms : Object.keys(L[kind]).map((f) => [f, 1]));
  // ---- the play in it
  let play, sheet;
  if (!pass) {
    const list = L.run[form];
    play = wpick(rng, list.map((id) => { const sc = G.BetterOracle.PLAYS[id].src.scheme; let w = 1;
      if (style === 'power' && (sc === 'gap' || sc === 'iso')) w *= 1.5; if (style === 'spread' && sc === 'zone') w *= 1.4;
      if (heavy && (sc === 'iso' || sc === 'gap' || sc === 'zone')) w *= 1.5; if (heavy && sc === 'wide_zone') w *= 0.4;
      return [id, w]; }));
    sheet = heavy ? 'short yardage' : sit === 'four_minute' ? 'clock runs' : clockMode ? 'a run to keep them honest' : 'runs';
    why.unshift(heavy ? 'short yardage: downhill run' : sit === 'four_minute' ? 'ahead late: keep the clock running' : clockMode ? 'a run against a soft, deep defence' : 'run');
  } else {
    const mix = coverageMix(s, defSide), seen = scoutOf(s, defSide).def.length;
    const top = Object.entries(mix).sort((a, b) => b[1] - a[1])[0];
    const qbE = (off.ratings.qb + off.ratings.wr) / 2 - def.ratings.db, pro = off.ratings.ol - def.ratings.dl;
    const items = L.pass[form].map((id) => {
      const c = CONCEPT[id.slice(2)] || { beats: [], depth: 8 }; let w = 1;
      if (s.down >= 3 || (s.down === 4)) w *= c.depth >= s.togo ? 1.6 : s.togo - c.depth > 4 ? 0.35 : 0.8;          // past the sticks
      if (s.down >= 3 && s.togo <= 6 && c.quick) w *= 1.4;                                                              // the quick game on 3rd and medium
      if (c.deep) w *= (s.down === 1 || (s.down === 2 && s.togo <= 3) ? 1.5 : 1) * (deepShare > 0 ? 1 + deepShare : 0.7) * (s.ballOn >= 80 ? 0.5 : 1) * (backedUp ? 0.2 : 1);
      if (c.deep) w *= DEEP_W[coachStyle.deep] || 1;                                                                   // the head coach's taste for shots
      // (6 Oct: the vertical concepts were 22% of all dropbacks, the most-called passes in the game, and the source of
      // nearly half the 20+ catches; a college offence takes its shots a good deal less often. DEEP_BASE.)
      if (c.deep) w *= DEEP_BASE;
      if (c.pa) w *= s.down <= 2 && !longYd ? 1.5 : s.down >= 3 && longYd ? 0.3 : 1;                                    // a run fake only sells when a run is on
      if (seen >= 4) w *= 1 + 1.5 * c.beats.reduce((a, b) => a + (mix[b] || 0), 0);                                  // what beats what they keep calling
      if (c.deep) w *= clamp(1 + qbE * 0.03, 0.6, 1.5);                                                                 // a quarterback and receivers who can win deep
      if (c.quick) w *= clamp(1 - pro * 0.03, 0.7, 1.5);                                                               // a line that cannot hold up: get it out
      return [id, w];
    });
    play = wpick(rng, items);
    const c = CONCEPT[play.slice(2)] || { beats: [] };
    sheet = c.deep ? 'shot' : c.quick ? 'quick game' : c.pa ? 'play action' : 'pass';
    why.unshift(lastSnap ? 'last snap: throw it to the end zone' : s.down >= 3 && longYd ? (c.depth >= s.togo ? 'past the sticks' : 'underneath, to run after the catch') : s.down >= 3 ? (c.quick ? 'the quick game to move the sticks' : 'a throw for the first down') : c.deep ? 'a shot down the field' : c.pa ? 'play action off the run' : 'pass');
    if (seen >= 4 && top[1] >= 0.3 && c.beats.includes(top[0])) why.push(`beats the ${COV_NAME[top[0]]} they keep calling`);
  }
  return { play: withFlip(rng, play), pass, sheet, situation: sit, scramble: 'normal', form, why: `${FORM_NAMES[form]}: ${why.join('; ')}` };
}

// ------------------------------------------------------------------ the defensive call (4 Oct: a coordinator's call)
// It sees the offence's personnel and formation, not the play. The personnel picks the defence's personnel (heavy
// against heavy, nickel against three wide, dime against four and five); the down, distance and field pick the
// coverage family (single high to put eight in the box on early downs; two deep to keep it in front on long ones; man
// and pressure on 3rd and medium, short yardage and in the red zone); the talent shades it (man with corners better
// than their receivers, pressure on a weak quarterback or behind a weak line, four rushing with a dominant front); and
// so does what the offence has done (the run it keeps running from a set, the throw that keeps working).
const CONCEPTS = ['man', 'cover_2', 'cover_3', 'cover_4', 'blitz'];
// typical coverage mix by situation: man, Cover 2, Cover 3, Cover 4, blitz
const COVER_MIX = {
  early: [20, 12, 35, 18, 15], second_long: [16, 20, 28, 24, 12], third_short: [36, 4, 26, 4, 30], third_medium: [32, 12, 18, 13, 25],
  third_long: [14, 24, 26, 28, 8], red_zone: [34, 13, 20, 10, 23], goal_line: [40, 5, 25, 0, 30], two_minute: [12, 30, 24, 30, 4],
};
function defenseCall(s, offPlay, rng) {
  const defSide = other(s.possession), defTeam = s.teams[defSide], offTeam = s.teams[s.possession], form = formOf(offPlay), sit = situation(s);
  const dm = -marginFor(s), short = s.togo <= 2, long = s.togo >= 7 && s.down >= 3, why = [];
  const prevent = !inOT(s) && s.quarter === 4 && dm > 0 && (mustScoreNow(s) || (s.clock <= 120 && dm >= 4));
  const book = scoutOf(s, s.possession).off.filter((x) => x.form === form).slice(-12);
  const formRunRate = book.length >= 4 ? book.filter((x) => !x.pass).length / book.length : null;
  // ---- the personnel against their personnel
  let front;
  if (form === 'chv') front = s.ballOn >= 90 || short ? 'goal_line' : rng() < 0.5 ? 'bear_46' : 'four_four';
  else if (form === 'c2b') front = s.ballOn >= 97 ? 'goal_line' : short ? (rng() < 0.5 ? 'four_four' : 'bear_46') : long ? 'nickel' : baseFront(defTeam);
  else if (form === 'c2t') front = s.ballOn >= 97 ? 'goal_line' : short || rng() < 0.25 ? 'four_four' : long ? 'nickel' : baseFront(defTeam);
  else if (form === 'c3d' || form === 'c3t') front = long || prevent ? 'dime' : short && rng() < 0.4 ? 'nickel_bear' : 'nickel';
  else if (form === 'c4w') front = (s.togo >= 6 && s.down >= 3) || prevent ? 'dime' : 'nickel';
  else front = 'dime';
  // ---- the coverage family for the situation
  const key = prevent || sit === 'hurry_up' || sit === 'desperation' ? 'two_minute' : s.ballOn >= 95 ? 'goal_line' : s.ballOn >= 80 ? 'red_zone'
    : s.down >= 3 ? (short ? 'third_short' : s.togo <= 6 ? 'third_medium' : 'third_long') : s.down === 2 && s.togo >= 8 ? 'second_long' : 'early';
  const w = COVER_MIX[key].slice();
  why.push({ early: 'early down', second_long: '2nd and long', third_short: 'short yardage', third_medium: '3rd and medium', third_long: '3rd and long', red_zone: 'red zone', goal_line: 'goal line', two_minute: prevent ? 'prevent' : 'two-minute' }[key]);
  // the personnel: empty means five blockers (bring one more than they can block); heavy sets mean the run
  if (form === 'c5w') { w[4] += 12; w[0] += 5; why.push('empty set: bring pressure'); }
  else if ((form === 'chv' || form === 'c2b') && !long) { w[2] += 8; w[0] += 5; w[1] -= 5; w[3] -= 5; why.push('heavy set: eight in the box'); }
  // the talent
  const coverEdge = defTeam.ratings.db - offTeam.ratings.wr, rushEdge = defTeam.ratings.dl - offTeam.ratings.ol, qb = offTeam.ratings.qb;
  if (coverEdge >= 5) { w[0] += 8; why.push('corners better than their receivers: man'); } else if (coverEdge <= -5) { w[0] -= 8; w[2] += 4; w[3] += 4; why.push('their receivers are better: zone'); }
  if (rushEdge >= 6) { w[4] -= 6; why.push('the four up front can get home'); } else if (rushEdge <= -6) { w[4] += 6; why.push('pressure to help a weaker front'); }
  if (qb <= 75) { w[4] += 6; w[0] += 3; why.push('a weak quarterback: pressure him'); } else if (qb >= 90) { w[4] -= 6; w[3] += 4; why.push('an elite quarterback: do not blitz him'); }
  // what the offence has done
  const o = s.stats[s.possession], n = o.rushAtt + o.passAtt;
  if (n >= 10 && o.rushYds / Math.max(1, o.rushAtt) >= 5.5) { w[2] += 6; w[4] += 4; w[1] -= 4; w[3] -= 4; why.push('they are running on us: single high'); }
  if (n >= 10 && o.passYds / Math.max(1, o.passAtt) >= 8.5) { w[3] += 5; w[1] += 3; w[4] -= 3; why.push('they are throwing on us: two deep'); }
  // the head coach's settings: the coverage family he likes and how often he sends pressure
  const dStyle = styleFor(s, defSide), lean = COVER_LEAN[dStyle.coverage] || COVER_LEAN.balanced;
  for (let i = 0; i < 4; i++) w[i] = Math.max(0, w[i]) * lean[i];
  w[4] = Math.max(0, w[4]) * (BLITZ_K[dStyle.blitz] ?? 1);
  if (dStyle.blitz && dStyle.blitz !== 'normal') why.push({ never: 'never blitzes', rarely: 'rarely blitzes', often: 'loves to blitz', allOut: 'pressure on every down' }[dStyle.blitz]);
  if (prevent) { w[3] += 25; w[2] += 10; w[4] = 0; w[0] = Math.max(0, w[0] - 15); }
  let concept = CONCEPTS[wpick(rng, w.map((v, i) => [i, Math.max(0, v)]))];
  const idOf = (cn) => {
    const x = front === 'goal_line' ? (cn === 'man' ? 'cover_man' : cn === 'blitz' ? 'blitz' : 'goal_line_' + cn) : front === 'dime' ? (cn === 'man' ? 'dime_man' : cn === 'blitz' ? 'dime_blitz' : cn) : front + '_' + cn;
    return G.BetterOracle.DEFENSES[x] ? x : front === 'dime' ? 'cover_3' : front + '_cover_3';
  };
  let id = idOf(concept);
  // how the call is played
  let tech = 'normal', commit = 'normal';
  if (prevent || (long && s.togo >= 12)) tech = rng() < 0.6 ? 'cushion' : 'normal';
  else if ((short && s.down >= 3) || s.ballOn >= 95 || (concept === 'man' && coverEdge >= 5)) tech = rng() < 0.4 ? 'press' : 'normal';
  if (prevent) commit = 'pass';
  else if (s.down >= 3 && s.togo <= 1.5 && (form === 'chv' || form === 'c2b' || form === 'c2t')) commit = rng() < 0.5 ? 'run' : 'normal';
  else if (formRunRate !== null && formRunRate >= 0.75 && s.down <= 2 && rng() < 0.5) { commit = 'run'; why.push('they run from this set: sell out for it'); }
  else if (formRunRate !== null && formRunRate <= 0.15 && s.down >= 2 && rng() < 0.4) { commit = 'pass'; why.push('they only throw from this set'); }
  else if (s.down >= 3 && s.togo >= 15) commit = rng() < 0.4 ? 'pass' : 'normal';
  let line = 'normal';
  if (s.togo <= 1.5 && s.down >= 3) line = rng() < 0.35 ? 'pinch' : 'normal';
  else if (long && !prevent) line = rng() < 0.25 ? 'spread' : 'normal';
  // the answer to the play they keep calling (drawn only when one stands out, so other games keep their dice)
  const tk = !prevent && tendencyOf(s, s.possession, form);
  if (tk && rng() < tk.p) {
    const c = COUNTER[tk.fam]; tech = c.tech || tech; commit = c.commit || commit; line = c.line || line; why.push(c.why);
    if (c.cover && !c.cover.includes(concept)) { concept = c.cover[0]; id = idOf(concept); }
  }
  const d = G.BetterOracle.DEFENSES[id];
  return { defense: id, tech, commit, line, spy: 'none', concept, front, why: `vs ${FORM_NAMES[form]}: ${d ? d.name : id} (${why.join('; ')})` };
}

// ------------------------------------------------------------------ fourth down, end of half, kneels and spikes
// What to do with this snap: {action:'play'} | 'punt' | 'fg' | 'kneel' | 'spike', with the reason (for the log)
function snapDecision(s) {
  const off = s.teams[s.possession], m = marginFor(s), dist = fgDistance(s), chance = fgChance(off, dist);
  if (inOT(s)) return otDecision(s, off, m, chance);
  const oppTO = s.timeouts[other(s.possession)];
  // the victory formation: ahead, and the kneels can run out the clock even if the defence uses every timeout
  const kneelWindow = Math.max(6, (4 - s.down) * 40 - oppTO * 40 + 2);
  // (9 Oct, the owner: "the coach suggested kneel on 4th down at the end of the game. But that gives the enemy the ball" -
  // on fourth down a kneel is the turnover: only when its two seconds run the period out)
  const kneelEnds = s.down < 4 || s.clock <= 2;
  if (s.quarter === 4 && m > 0 && s.clock <= kneelWindow && kneelEnds) return { action: 'kneel', why: 'victory formation' };
  // two scores up, a few seconds for the other side cannot hurt: kneel even if their timeouts leave them a snap
  if (s.quarter === 4 && m >= 9 && s.clock <= (5 - s.down) * 40 && kneelEnds) return { action: 'kneel', why: 'victory formation' };
  if (s.quarter === 4 && m === 0 && s.clock <= 20 && s.ballOn < 40 && kneelEnds) return { action: 'kneel', why: 'happy to take it to overtime' };   // (on fourth down: punt it)
  // end of the first half with no real chance to score (roughly a yard a second is all a drive can make now)
  // (not on fourth down with time on the clock: that kneel hands the other side the ball - punt it)
  if (s.quarter === 2 && s.clock <= 30 && kneelEnds && s.ballOn + s.clock * 1.1 < 62 && !inRange(s, off, 0.2)) return { action: 'kneel', why: 'run out the half' };
  // the last seconds of a half: kick it if there is no time for anything else
  const needFG = s.quarter === 2 || (s.quarter === 4 && m <= 0 && m >= -3);
  // (a dozen seconds and the clock stopped, in range: kick it - another snap risks the clock and the kick both)
  if (needFG && s.clock <= 12 && inRange(s, off, 0.15)) return { action: 'fg', why: 'last chance before the clock runs out' };
  // out of timeouts, the clock running, in range: get the kicking team on
  if (needFG && s.clockRunning && s.timeouts[s.possession] === 0 && s.clock <= 22 && inRange(s, off, 0.35)) return { action: 'fg', why: 'no timeouts left' };
  // the clock running, no timeouts and time for one more play: stop it (the ball is spiked on first or second down)
  if (s.clockRunning && s.timeouts[s.possession] === 0 && s.down <= 2 && s.clock <= 30 && s.clock > 8 && hurrying(s)) return { action: 'spike', why: 'stop the clock' };
  if (s.down < 4) return { action: 'play' };
  return fourthDown(s, off, m, dist, chance);
}

function fourthDown(s, off, m, dist, chance) {
  const togo = s.togo, ball = s.ballOn, left = gameLeft(s), goalToGo = ball + togo >= 100;
  const canFG = inRange(s, off, 0.5), longFG = inRange(s, off, 0.3);
  const aggr = FOURTH[styleFor(s, s.possession).fourth] || 1;
  // (6 Oct, the user: "teams kicking field goals when they are down like 21 points in the late 3rd quarter shouldn't
  // happen". Three points do not change how many scores a team needs that far behind: from the second half, three scores
  // down (or two in the fourth), it goes for it unless it is fourth and a mile.)
  if (!inOT(s) && m < 0 && s.quarter >= 3 && canFG) {
    const need = -m, scores = scoresBehind(m);
    const hopeless = scores >= 2 && scoresBehind(m + 3) === scores;   // (three points leave it as many scores behind)
    if (hopeless && (togo <= 8 * aggr || s.quarter === 4)) return { action: 'play', why: `down ${need}: three points do not help` };
  }
  // late and behind: the game decides it, not the chart
  if (s.quarter === 4 && m < 0) {
    const need = -m;
    if (need <= 3 && longFG && (s.clock <= 120 || togo > 3)) return { action: 'fg', why: need === 3 ? 'kick to tie' : 'kick to take the lead' };
    if (s.clock <= late(s, 150)) return { action: 'play', why: 'out of time: has to go for it' };
    if (need > 8 && s.clock <= late(s, 480)) {
      if (canFG && togo > 3 && s.clock > late(s, 240)) return { action: 'fg', why: 'take the points, two scores down' };
      return { action: 'play', why: 'two scores down: has to go' };
    }
    if (s.clock <= late(s, 300) && (togo <= 5 || ball >= 50)) return { action: 'play', why: 'trailing late' };
  }
  // ahead late: keep the points coming, don't hand them a short field
  if (s.quarter === 4 && m > 0 && left <= late(s, 300)) {
    if (canFG) return { action: 'fg', why: 'to add to the lead' };
    if (togo <= 1 && ball >= 55) return { action: 'play', why: 'a yard to end it' };
    return { action: 'punt', why: 'pin them deep' };
  }
  // the chart (modern, a little aggressive)
  // (a = the coach's aggression: "safe" goes for it on a little over half of these, "always" well past them)
  const a = aggr, own = (y) => 100 - (100 - y) * Math.min(1.6, a);   // (an aggressive coach goes for it from further back)
  if (goalToGo && togo <= 2 * a) return { action: 'play', why: 'fourth and goal from the ' + Math.ceil(100 - ball) };
  if (togo <= 1 * a && ball >= own(40) - (a > 1 ? 15 : 0)) return { action: 'play', why: 'fourth and a yard' };
  if (togo <= 2.5 * a && ball >= own(50)) return { action: 'play', why: 'fourth and short past midfield' };
  if (togo <= 4 * a && ball >= 58 && ball < 80 && !(canFG && chance >= 0.8 + (a - 1) * 0.15)) return { action: 'play', why: 'fourth and short in no man’s land' };
  if (togo <= 6 * a && ball >= 60 && ball < 68 && !canFG) return { action: 'play', why: 'too far to kick, too close to punt' };
  if (a >= 2 && togo <= 5 && ball >= 45) return { action: 'play', why: 'this coach always goes for it' };
  if (canFG) return { action: 'fg', why: 'within the kicker\'s range' };   // (9 Oct, the final tester: "(in range)" read oddly)
  return { action: 'punt', why: ball >= 58 ? 'pin them deep' : 'punt it away' };
}

// overtime: no clock; the second team knows what it needs
function otDecision(s, off, m, chance) {
  if (s.down < 4) return { action: 'play' };
  const second = s.ot && s.ot.idx === 1, canFG = inRange(s, off, 0.45);
  if (s.ot && s.ot.shootout) return { action: 'play' };
  if (second) {
    if (m < -3) return { action: 'play', why: 'needs a touchdown' };
    if (m < 0) return canFG && s.togo > 1 ? { action: 'fg', why: 'kick to tie' } : { action: 'play', why: 'trailing in overtime' };
    if (m === 0) return canFG ? { action: 'fg', why: 'kick to win' } : { action: 'play', why: 'tied in overtime' };
  }
  if (s.togo <= 1 && s.ballOn >= 85) return { action: 'play', why: 'fourth and a yard' };
  return canFG ? { action: 'fg', why: 'take the points' } : { action: 'play', why: 'out of range' };
}

// ------------------------------------------------------------------ timeouts (between plays, while the clock runs)
// Who wants it stopped. The offence, to have time to score at the end of a half (and, at the end of the game, only if it
// still needs points). The defence, only when it is behind late and needs the ball back.
function timeoutCall(s) {
  if (!s.clockRunning || inOT(s) || (s.quarter !== 2 && s.quarter !== 4)) return null;
  if (snapDecision(s).action === 'kneel') return null;                     // nobody stops the clock for a kneel
  const off = s.possession, def = other(off), m = marginFor(s);
  const offTeam = s.teams[off];
  // the offence spends them as the clock gets short, one at a time (not two inside fifteen seconds), and keeps the
  // last one for the end unless the clock is nearly gone
  const left = s.timeouts[off], spaced = s.lastTimeout[off] === undefined || s.lastTimeout[off] - s.clock >= 15 || s.clock <= 20;
  const window = 30 + 15 * left;
  if (left > 0 && spaced && s.clock <= window) {
    if (s.quarter === 2 && hurrying(s) && s.ballOn >= 35) return off;
    if (s.quarter === 4 && (m < 0 || (m === 0 && s.ballOn >= 40))) {
      // a field goal wins or ties it and he is already in range: let the clock run, take the timeout at the end
      if (m >= -3 && inRange(s, offTeam, 0.7) && s.clock > 12) return null;
      return off;
    }
  }
  // two scores down with four minutes left, the offence starts spending them early
  if (left > 0 && s.quarter === 4 && scoresBehind(m) >= 2 && s.clock <= late(s, 240) && s.clock > window && spaced && left === 3) return off;
  // (three scores down with two minutes left there is no getting the ball back often enough to matter)
  if (s.timeouts[def] > 0 && s.quarter === 4 && m > 0 && s.clock <= late(s, 180) && scoresBehind(-m) <= 2 && !snapWouldKneel(s)) return def;
  return null;
}
function snapWouldKneel(s) {
  const kneelWindow = Math.max(6, (4 - s.down) * 40 - s.timeouts[other(s.possession)] * 40 + 2);
  return s.clock <= kneelWindow && (s.down < 4 || s.clock <= 2);
}

// ------------------------------------------------------------------ running out the clock (9 Oct, the owner)
// Can the team with the ball end the half or the game without the other side getting a snap? The worst case, play by
// play: the clock runs 36 seconds before each snap (a milked snap is 36-40), a kneel is 2 seconds and starts the clock, a
// fourth-down snap that finds the clock at 0 never happens - the period is over. In the fourth quarter, the side that is
// behind spends its timeouts (timeoutCall): each one stops a run-off, so each costs one.
function runOutPlan(s) {
  const fmt = (c) => `${Math.floor(c / 60)}:${String(Math.round(c) % 60).padStart(2, '0')}`;
  if (s.final || inOT(s) || s.phase !== 'scrimmage') return { ok: false, why: 'Not in overtime' };
  if (s.quarter !== 2 && s.quarter !== 4) return { ok: false, why: 'Only in the 2nd or 4th quarter' };
  const off = s.possession, def = other(off), m = marginFor(s);
  if (s.quarter === 4 && m < 0) return { ok: false, why: 'You trail: that loses the game' };
  const sim = (to) => {
    let t = s.clock, run = !!s.clockRunning;
    if (t <= 0) return true;
    for (let d = s.down; d <= 4; d++) {
      if (run) { if (to > 0) { to--; run = false; } else { t -= 36; if (t <= 0) return true; } }
      if (d === 4) break;
      t -= 2; run = true; if (t <= 0) return true;
    }
    return false;
  };
  const defTO = s.quarter === 4 && m > 0 ? s.timeouts[def] : 0;
  if (sim(defTO)) return { ok: true, why: '' };
  if (defTO > 0 && sim(0)) return { ok: false, why: `Their ${defTO === 1 ? 'timeout' : defTO + ' timeouts'} can stop the clock: they would get a snap` };
  return { ok: false, why: `Not enough downs to run out ${fmt(s.clock)}` };
}

// ------------------------------------------------------------------ the seconds between snaps while the clock runs
function runoff(s, rng) {
  if (hurrying(s)) return 8 + Math.floor(rng() * 9);
  if (bleeding(s)) return 36 + Math.floor(rng() * 5);
  return 20 + Math.floor(rng() * 11);
}
// milking it for a winning (or tying) kick: let the clock run down, keep a timeout for the end
function milking(s) {
  if (inOT(s) || s.quarter !== 4 || !s.clockRunning) return false;
  const m = marginFor(s);
  return m <= 0 && m >= -3 && s.clock <= 60 && inRange(s, s.teams[s.possession], 0.7);
}

// ------------------------------------------------------------------ kicks and conversions
function goForTwo(s, team) {
  if (s.ot) return s.ot.period >= 2;
  const m = s.score[team] - s.score[other(team)];
  // (6 Oct, the user: "I was down 14-12; in some situations it makes sense to go for 2". Two behind after the touchdown,
  // the two points tie it: from the second half that is the chart's call, not only in the fourth)
  if (s.quarter === 3 && m === -2) return true;
  if (s.quarter !== 4) return false;
  return [-2, -5, -10, -16, 1, 5].includes(m) && !(m === 1 && s.clock > late(s, 600)) && !(m === 5 && s.clock > late(s, 600));
}
function onside(s, kicking) {
  if (inOT(s) || s.quarter !== 4) return false;
  const m = s.score[kicking] - s.score[other(kicking)];
  if (m >= 0) return false;
  return (s.clock <= 120 && s.timeouts[kicking] < 2) || (s.clock <= late(s, 180) && scoresBehind(m) >= 2) || (s.clock <= 60);
}

// ------------------------------------------------------------------ special teams (3 Oct: the sim's kicking game)
// the kickoff: deep; an onside kick when it has to be (and now and then as a surprise); a squib late in a half
function kickStyle(s, kicking, rng) {
  if (onside(s, kicking)) return 'onside';
  // (7 Oct, the desk tester: the opening kickoff of Ohio State - Northwestern, 0-0 at 15:00, was an onside kick. The surprise
  // is never in the first quarter; the draw is still made, so the rest of a game's dice hardly move)
  // (9 Oct, the final tester: an onside kick leading 28-10 to open the second half - the surprise is for a side that is not ahead)
  if (!inOT(s) && rng() < 0.012 && s.quarter > 1 && s.score[kicking] <= s.score[other(kicking)]) return 'onside';
  const late = (s.quarter === 2 || s.quarter === 4) && s.clock <= 90;
  if (late && rng() < 0.4) return 'squib';
  return rng() < 0.03 ? 'squib' : 'deep';
}
// the receiving team: the hands team when an onside kick is coming
// (10 Oct, the night tester: the user's onside kicks were recovered 374 of 762 times, because the return team only
// looked for one when the CPU's own chart would kick it. College: an expected onside kick is recovered ~10-15%, a
// surprise 30-60%, and it stops being a surprise once a team has done it. So an onside kick is expected - the hands
// team is out - when the kicking team is behind late in the fourth, or has already kicked one this game.)
function onsideExpected(s, kicking) {
  if (inOT(s)) return false;
  if (onside(s, kicking) || (s.stats && s.stats[kicking] && s.stats[kicking].onsideAtt > 0)) return true;
  return s.quarter === 4 && s.score[kicking] < s.score[other(kicking)] && s.clock <= late(s, 300);
}
function kickReturnCall(s, receiving) { return onsideExpected(s, other(receiving)) ? 'hands' : 'return'; }
// the defence against a punt, a field goal or an extra point: a return (punts), a block, or safe when a fake is on
// (4th and short near midfield; a field goal on 4th and a yard or two)
function stCall(s, kind, rng) {
  const short = s.togo <= 4, mid = s.ballOn >= 35 && s.ballOn <= 68;
  if (kind === 'punt') {
    if (short && mid && rng() < 0.45) return 'safe';
    if (rng() < (s.ballOn <= 25 ? 0.18 : 0.06)) return 'block';
    return 'return';
  }
  if (kind === 'pat') return rng() < 0.2 ? 'block' : 'safe';
  if (s.togo <= 3 && rng() < 0.45) return 'safe';
  return rng() < 0.6 ? 'block' : 'safe';
}
// the CPU's fakes: rare, on 4th and short where a first down is worth the risk ('run' | 'pass' | null)
function fakeCall(s, kind, rng) {
  if (inOT(s) || s.togo > (kind === 'punt' ? 5 : 3)) return null;
  if (kind === 'punt' && !(s.ballOn >= 30 && s.ballOn <= 62)) return null;
  if (rng() >= (kind === 'punt' ? 0.05 : 0.035)) return null;
  return s.togo <= 2 && rng() < 0.6 ? 'run' : 'pass';
}

G.FootballCoach = { garbage, SHEETS, situation, desperate, offenseCall, defenseCall, snapDecision, runOutPlan, timeoutCall, runoff, milking, goForTwo, onside, onsideExpected, tendencyOf, playFamily, fgChance, fgDistance, styleOf, hurrying, bleeding, mustScoreNow, gameLeft, marginFor, inRange, kickStyle, kickReturnCall, stCall, fakeCall, scoutOf, CONCEPT, FORM_NAMES };
if (typeof module !== 'undefined') module.exports = G.FootballCoach;
})(typeof window !== 'undefined' ? window : globalThis);
