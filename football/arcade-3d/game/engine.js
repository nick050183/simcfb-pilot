// THE GAME: a full college game around the simulation. Downs, distance, the clock (four 15-minute quarters, the
// last-two-minutes rules), scoring, conversions, kickoffs, punts, field goals, timeouts and college overtime.
// Every snap from scrimmage (and every two-point try) is one B.simulate call, and every kick one B.simulateKick call
// (3 Oct): kickoffs, punts, field goals and extra points against the receiving team's call; fakes are snaps. The CPU
// coaches (coach.js) make every call the user does not.
// Runs in node (require) and the browser (sets globalThis.FootballGame). Needs globalThis.BetterOracle loaded first.
//
// PLAYING AS A COACH: createGame(home, away, seed, { user: 'home' | 'away' }). Then `need()` says what that coach must
// decide next ('offense', 'defense', 'pat', 'kickoff'; 'auto' when the CPU has it; 'final'), and `step(input)` plays it:
//   offense: { offense: { action: 'play' | 'punt' | 'fg' | 'kneel' | 'spike' | 'fake_punt' | 'fake_fg', play: 'r-c2b_iso-m',
//              fake: 'run' | 'pass' }, tempo: 'hurry' | 'milk', scramble: 'low' | 'normal' | 'frequent' }
//   defense: { defense: { defense: 'nickel_cover_3', tech: 'normal', commit: 'normal', line: 'pinch', spy: 'mike' } }
//   pat:     { conversion: 'kick' | 'two', play }        kickoff: { kick: 'deep' | 'squib' | 'onside' }
//   kickreturn (the other team kicks off): { kickReturn: 'return' | 'hands' }
//   stdef (the other team lines up to punt or kick a field goal; need().kind): { st: 'return' | 'block' | 'safe' }
// Leave a part out (or pass nothing) and the CPU coach decides it. `timeout()` stops the clock for the user's team
// between snaps. If the clock runs out before the snap, `state.consumed` is false and the same decision is asked again.
// PLAYING THE SNAPS YOURSELF (5 Oct, the phone game, play-game.html): createGame(..., { user, live: true, quarter: 300 }).
// The user's own snaps from scrimmage are not simulated here: the step that reaches one sets it up (the user's call,
// the CPU defence's call, the ratings, the seed) and stops; need() is then { type: 'live', setup } and the page plays
// it with a thumb on the stick (sim.js THE HUMAN), then hands the finished world to finishLive(W), which carries on
// exactly as a simulated snap would (the box score, the clock, downs). `quarter` is the length of a quarter, seconds.
// PRACTICE (5 Oct, SimCFB's career): opts.prep adds what practice bought (see snap()).
// QUICK GAMES (5 Oct, SimCFB's season): createGame(..., { quick: FootballQuick }) (quick.js) draws each snap's and each
// kick's outcome from the recorded outcomes of the real simulation instead of simulating it; everything else (the
// coaches, the rules, the clock, the box score) is the same. A quick game's film records carry quick: true (no film).
(function (G) {
const other = (t) => (t === 'home' ? 'away' : 'home');
const FRONT_KEY = { 'Goal Line 6-2': 'goal_line', 'Bear 46': 'bear_46', '4-4 Stack': 'four_four', '4-3': 'four_three', '3-4': 'three_four', 'Nickel Bear': 'nickel_bear', 'Nickel': 'nickel', 'Dime': 'dime' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Math.round(v * 10) / 10;
const C = () => G.FootballCoach;
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (rng) => { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// placeholders until the simulation does them: fumbles (on a tackle) and how often one is lost
const DEFAULTS = { fumbles: true, fumbleRate: 0.010, sackFumbleRate: 0.05, rbShare: 0.3, parity: 0.75 };
// THE PHONE GAME'S SETTINGS (5 Oct, after Madden). DIFFICULTY: rating points the CPU defence plays below itself against
// the user's offence (opts.difficulty). Measured, 200 mixed games a level, 5-minute quarters and the 12-second clock,
// the CPU standing in for the user: 0 -> 21.5 points a game to the CPU's 21.6 (51% won), 6 -> 26.2 (61%),
// 12 -> 29.9 (69%), 18 -> 35.0 (78%), 25 -> 38.9 (87%). A person plays differently, hence the choice.
// ACCEL: the accelerated clock's most seconds between snaps (opts.accel; 0 = the real clock). With 5-minute quarters
// it made 21.8 points a team a game against 14.3 on the real clock (20 s: 17.1, 15: 19.6, 10: 23.3, 8: 27.2;
// 15-minute quarters on the real clock: 40.2).
const DIFFICULTY = [
  { id: 'rookie', name: 'Rookie', points: 24, why: 'Their defence is a step slow everywhere. Big plays come often.' },
  { id: 'pro', name: 'Pro', points: 12, why: 'A beatable defence. You should win most games.' },
  { id: 'allpro', name: 'All-Pro', points: 6, why: 'A good defence. Mistakes get punished.' },
  { id: 'legend', name: 'Legend', points: 0, why: 'Their full defence, as good as it plays the CPU.' },
];
const ACCEL = 12;
// PARITY (5 Oct): how much of the gap between two teams' ratings reaches the field (opts.parity, 1 = all of it). Every
// group rating of a scrimmage snap moves toward PARITY_MID, the 67 teams' median in every group, keeping the order:
// at 0.5 a 94 plays as an 88 and a 72 as a 77. The user's call: moderate parity, because the momentum meter will make
// the swings and the upsets.
// The quarterback keeps a quarter of what the others give up (at 0.4 he plays 0.55 of his gap): the user wants an
// elite QB able to carry a team (keeping half had the better team winning 75%, not 69%).
// (5 Oct: 0.35, was 0.4 - with fewer runs going the distance, fewer swings: 0.4 had the better team winning 79%, 0.35
// has it 68%, the median margin 14.)
// (6 Oct, SimCFB's career, 0.35 -> 0.75 - the user: "less parity... I'll beat Texas one week then lose to Kentucky the
// next. If we're going to obsess with building a roster it can't be totally random come game day." At 0.35 only a
// third of a roster gap reached the field while the week's practice focus and momentum were added in full, so the
// focus outweighed the whole gap between an elite roster and a middling one; the titles went to Utah, UCLA and Indiana
// as often as to Georgia. Measured on the league over four seasons (tools/play/league.ts): the favourite by 3-6 team
// OVR won 68% -> 81% at 1.0, 6-10 81% -> 93%, and the champions were the #2-#4 rosters, not #14 and #19; 0.75 sits
// between, with FOCUS_UP halved.)
const PARITY_MID = 82;
// (6 Oct: parity is for Power Four teams playing each other. A unit below PARITY_LOW - a Group of Five or FCS team, the
// worst of the Power Four - keeps PARITY_BELOW of every point it is below that, so Florida against Campbell (units of
// 83-94 against 66-76) is not squeezed into a six-point game: Campbell won 2.5% of them (0.3% now), 6.5% against a run-heavy,
// blitz-everything plan; the market had Florida at 99%+.)
const PARITY_LOW = 76, PARITY_BELOW = globalThis.PARITY_BELOW === undefined ? 0.85 : +globalThis.PARITY_BELOW;
// HOME FIELD, MOMENTUM AND THE GAME PLAN (5 Oct, SimCFB). Three things the ratings on the field carry beyond the rosters:
// - HOME FIELD: the home team plays HOME_EDGE rating points better in every unit (opts.neutral: no home team).
// - MOMENTUM (s.momentum, -100 away .. +100 home): every snap, each side plays up to MOM_MAX points better or worse.
//   It starts with the crowd (MOM_CROWD; MOM_UPSET more when a top-10 team visits a home team outside the top 10,
//   opts.awayTop10 and not opts.homeTop10), moves on what happens (scores, turnovers, stops, big plays, sacks, third
//   and fourth downs), and is built to SWING, not to stick: it fades every snap (MOM_DECAY), a gain for the side that
//   already has it shrinks as it nears the top, a gain against the run of play counts MOM_SWING times more, two
//   scores in a row are worth extra even from behind, and halftime halves it. (The user: "if momentum is too sticky,
//   whoever captures it just wins"; a big play, or two quick scores, has to be able to swing it.)
// - THE GAME PLAN (opts.prep = { home, away } each { focus: { qb, rb, wr, ol, dl, lb, db }, intensity }): 21 points
//   a week over the seven units, 3 each is even. Every point above 3 is FOCUS_K * intensity rating points better for
//   that unit for this game, every point below 3 that much worse: hyper-focus one unit and the rest pay for it.
// (6 Oct: the week's focus is worth more where it is put than it costs where it is taken from - FOCUS_UP a point above
// three, FOCUS_DOWN a point below - so a staff that drills one matchup all week wins it; and the coach calling the game
// knows what was drilled (s.prepFx, coach.js): a team that practised the run all week leans on the run)
// (6 Oct: halved, 4.0 / 1.1 -> 2.0 / 0.55 - the focus is a game plan's edge, not a better roster; see PARITY)
const FOCUS_UP = globalThis.FOCUS_UP === undefined ? 2.0 : +globalThis.FOCUS_UP, FOCUS_DOWN = globalThis.FOCUS_DOWN === undefined ? 0.55 : +globalThis.FOCUS_DOWN;
// (each point on the same unit is worth a little less: FOCUS_EXP - nine on the secondary is not three times three)
const FOCUS_EXP = globalThis.FOCUS_EXP === undefined ? 0.7 : +globalThis.FOCUS_EXP;
// (9 Oct, the owner: "more prep never makes a unit worse" - All in doubled what a unit given 1 point lost, QB read -3.1 to
// -6.2. Game prep and the head coach grow only the gains above three; a point below three costs FOCUS_DOWN flat. SimCFB's
// career/weekly.ts focusEffect is the same rule, for the numbers the screens show.)
const focusFx = (pts, intensity) => { const d = (pts ?? 3) - 3; return d > 0 ? FOCUS_UP * Math.pow(d, FOCUS_EXP) * (intensity ?? 1) : d * FOCUS_DOWN; };
// INJURIES IN THE GAME (6 Oct, SimCFB): every man on the field for a snap may come out of it hurt - INJ_PER_SNAP, by his
// position (backs and linebackers take the most hits, a kicker almost none), about two a team a game. He finishes the
// play, is out for the rest of the game (the next man on the depth chart plays, and the unit is weaker for it), and the
// play-by-play says so. s.injuries lists them for the box score; how long he is out is the career's (injuries.ts).
// Its own dice (injRng), so the plays are the same plays with or without it. opts.injuries === false turns it off.
const INJ_PER_SNAP = globalThis.INJ_PER_SNAP === undefined ? 0.0012 : +globalThis.INJ_PER_SNAP;
const INJ_POS = { QB: 0.8, RB: 1.45, FB: 1.2, WR: 1.05, TE: 1.15, OT: 0.95, OG: 0.95, C: 0.9, DT: 1.0, EDGE: 1.05, LB: 1.25, CB: 1.0, S: 1.05, K: 0.1, P: 0.1, LS: 0.1 };
const HOME_EDGE = 0.75, MOM_MAX = 2.5, MOM_CROWD = 10, MOM_UPSET = 18, MOM_DECAY = 0.93, MOM_SWING = 1.35, FOCUS_K = globalThis.FOCUS_K === undefined ? 1.1 : +globalThis.FOCUS_K;
// THE BACK SPY (5 Oct, the user: "if you constantly throw to the RB they will eventually blanket him"). The CPU defence
// keeps a book on each offence's throws this game; after BACK_SPY_AFTER throws, when more than BACK_SPY_FROM of them
// have gone to the back, it puts a backer on him (sim.js THE BACK SPY) on a share of snaps that grows with the habit:
// a quarter of throws to him 15%, a third 40%, half or more BACK_SPY_MAX.
const BACK_SPY_AFTER = 6, BACK_SPY_FROM = 0.2, BACK_SPY_K = 3, BACK_SPY_MAX = 0.8;
// FATIGUE AND THE DEPTH CHART (6 Oct, SimCFB; the user: "depth is a huge part of college football"). Only for a team
// that brings its depth chart (team.depth = { QB: [[name, overall], ...], RB, WR, TE, OT, OG, C, DT, EDGE, LB, CB, S },
// best first, as the coach set it; team.spread = sim rating points per overall point, team.raw = the starters' average
// overall in each group, which team.ratings was made from). Every player has an energy of 100. A snap on the field
// costs DRAIN[pos]; a snap on the sideline (his unit off the field, or him resting) gives back REST, a quarter break
// QUARTER_REST, halftime HALF_REST. A tired player plays worse (TIRED_COST overall points for every point below 100),
// and when he drops under SUB_OUT[pos] his backup comes in until he is back to SUB_IN - unless the backup is more than
// KEEP_GAP overall points worse, then he plays on to SUB_OUT - KEEP_GAP. Each snap a unit plays as the players on
// the field: (their average overall, tired, - the starters' fresh average) * spread, on top of the unit's rating.
// So a team with a real second string loses little late in the game, and a thin one wears down. Quarterbacks do not
// rotate. The names in the box score are the men on the field.
const SLOTS = { qb: { QB: 1 }, rb: { RB: 1 }, wr: { WR: 3, TE: 1 }, ol: { OT: 2, OG: 2, C: 1 }, dl: { DT: 2, EDGE: 2 }, lb: { LB: 3 }, db: { CB: 3, S: 2 } };
const DRAIN = { QB: 0.4, RB: 4.0, WR: 2.2, TE: 1.8, OT: 1.0, OG: 1.0, C: 0.9, DT: 4.4, EDGE: 4.0, LB: 2.0, CB: 1.6, S: 1.3 };
const SUB_OUT = { QB: 0, RB: 84, WR: 82, TE: 78, OT: 60, OG: 60, C: 60, DT: 85, EDGE: 84, LB: 76, CB: 74, S: 72 };
const REST = 2.6, QUARTER_REST = 8, HALF_REST = 30, SUB_IN = 95, TIRED_COST = 0.15, KEEP_GAP = 12;
// THE ROTATION (6 Oct, second pass; the user: "the rotations are not happening at all... our linebackers play every snap
// of every game... depth has to matter... managed the same way it's managed in real life"). Who is on the field is the
// staff's plan, the way college staffs run it, not who has run out of breath:
// - PERSONNEL. The formation decides the offence's skill players (two backs and a tight end in the I, two tight ends in
//   12, three wide in 11, four wide, empty), the front the defence's (base: three backers and two corners; nickel: two
//   backers and a third corner; dime: one backer and four corners; heavy fronts a fourth backer for a safety).
// - THE PLAN. Each position has its planned share of the snaps by depth order (ROT_PLAN): the line of scrimmage rotates
//   in waves (two deep at tackle and end), the backs share, the third and fourth receivers and the second tight end
//   have their packages, the offensive line and the quarterback do not come off. A man comes in when he is owed snaps.
// - DEPTH. A backup a lot worse than the man ahead of him is trusted with fewer of them (ROT_TRUST): a thin team's
//   starters carry more snaps, tire, and play worse late (TIRED_COST); a deep one rotates and stays fresh.
// - KEY SNAPS. Third and fourth down, the red zone, a close fourth quarter: the starters are on the field.
// - LEGS. A man under ROT_FLOOR energy is not sent back in until he has his breath (unless there is nobody else).
const ROT_PLAN = {
  QB: [1, 0.02], RB: [0.6, 0.32, 0.08], WR: [0.9, 0.86, 0.72, 0.32, 0.14, 0.06], TE: [0.72, 0.4, 0.1],
  OT: [0.97, 0.97, 0.04, 0.02], OG: [0.97, 0.97, 0.04, 0.02], C: [0.98, 0.02],
  DT: [0.62, 0.56, 0.42, 0.3, 0.1], EDGE: [0.66, 0.6, 0.42, 0.26, 0.06],
  LB: [0.94, 0.86, 0.62, 0.22, 0.08, 0.04], CB: [0.96, 0.92, 0.66, 0.24, 0.06, 0.02], S: [0.95, 0.9, 0.18, 0.06],
};
const ROT_TRUST = globalThis.ROT_TRUST === undefined ? 1 : +globalThis.ROT_TRUST, ROT_GAP = 6, ROT_GAP_SPAN = 16, ROT_FLOOR = 62;
const OFF_PERSONNEL = {          // (QB, RB, TE, WR; the line is always five)
  c2b: { QB: 1, RB: 1, TE: 1, WR: 2 }, c2t: { QB: 1, RB: 1, TE: 2, WR: 2 }, c3d: { QB: 1, RB: 1, TE: 1, WR: 3 }, c3t: { QB: 1, RB: 1, TE: 1, WR: 3 },
  c4w: { QB: 1, RB: 1, TE: 0, WR: 4 }, c5w: { QB: 1, RB: 0, TE: 0, WR: 5 }, chv: { QB: 1, RB: 1, TE: 2, WR: 1 },
};
const DEF_PERSONNEL = {
  base: { DT: 2, EDGE: 2, LB: 3, CB: 2, S: 2 }, nickel: { DT: 2, EDGE: 2, LB: 2, CB: 3, S: 2 }, dime: { DT: 2, EDGE: 2, LB: 1, CB: 4, S: 2 },
  heavy: { DT: 2, EDGE: 2, LB: 4, CB: 2, S: 1 },
};
const frontGroup = (f) => (f === 'nickel' || f === 'nickel_bear' ? 'nickel' : f === 'dime' ? 'dime' : f === 'four_four' || f === 'bear_46' || f === 'goal_line' ? 'heavy' : 'base');
const UNIT_OF = { QB: 'qb', RB: 'rb', WR: 'wr', TE: 'wr', OT: 'ol', OG: 'ol', C: 'ol', DT: 'dl', EDGE: 'dl', LB: 'lb', CB: 'db', S: 'db' };
// (an average team's rotation costs each unit this much on an average snap - backups and tired legs - and the sim was
// tuned on fresh starters; adding it back keeps the league's scoring where it was, so only a team deeper or thinner
// than the average gains or loses: s.fatigueSeen holds the uncentred average, for measuring)
const FATIGUE_K = globalThis.FATIGUE_K === undefined ? 3 : +globalThis.FATIGUE_K;
// (7 Oct: the offence's units re-measured with its term restored - 120 full games, tools/play/fatiguemean.ts. The defence's
// measured dl 6.85 lb 1.71 db 2.58, but centring them there made every defence ~3 points better than the one the league's
// scoring was tuned against: they stay where they were, so only depth moves the defence, not the fix)
const FATIGUE_MEAN = { qb: 1.55, rb: 4.15, wr: 3.75, ol: 1.68, dl: 5.6, lb: 0.5, db: 1.7 };

function teamStats() {
  return { points: 0, firstDowns: 0, plays: 0, totalYds: 0, rushAtt: 0, rushYds: 0, rushTD: 0, passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, intThrown: 0,
    sacked: 0, sackYds: 0, fumbles: 0, fumblesLost: 0, turnovers: 0, thirdAtt: 0, thirdConv: 0, fourthAtt: 0, fourthConv: 0, redZone: 0, redZoneTD: 0,
    punts: 0, puntYds: 0, fgAtt: 0, fgMade: 0, fgLong: 0, xpAtt: 0, xpMade: 0, twoAtt: 0, twoMade: 0, timeouts: 0, top: 0, drives: 0, kneels: 0, spikes: 0,
    defTD: 0, safeties: 0, bigPlays: 0, onsideAtt: 0, onsideRec: 0, kickRetTD: 0, puntRetTD: 0 };
}
function playerLine(pos) { return { pos, snaps: 0, cmp: 0, att: 0, pyds: 0, ptd: 0, int: 0, sk: 0, car: 0, ryds: 0, rtd: 0, rlong: 0, tgt: 0, rec: 0, recyds: 0, rectd: 0, reclong: 0, tkl: 0, sacks: 0, ints: 0, fum: 0 }; }

function prepFxOf(p) { const out = { qb: 0, rb: 0, wr: 0, ol: 0, dl: 0, lb: 0, db: 0 }; if (p && p.focus) for (const k of Object.keys(out)) out[k] = focusFx(p.focus[k], p.intensity); return out; }
function freshLegs(team) {
  if (!team || !team.depth) return null;
  const legs = {};
  for (const [pos, list] of Object.entries(team.depth)) if (DRAIN[pos] != null) for (const [name] of list) legs[name] = legs[name] || { pos, e: 100, out: false, snaps: 0 };
  return legs;
}
function createGame(home, away, seed, options) {
  const opts = Object.assign({}, DEFAULTS, options || {});
  const USER = opts.user === 'home' || opts.user === 'away' ? opts.user : null;
  let input = {};
  const rng = makeRng(seed ^ 0x9e3779b9), injRng = makeRng(seed ^ 0x5bd1e995);
  const s = {
    seed, teams: { home, away }, quarter: 1, clock: opts.quarter || 900, quarterLen: opts.quarter || 900, score: { home: 0, away: 0 }, timeouts: { home: 3, away: 3 },
    possession: 'home', ballOn: 25, down: 1, togo: 10, phase: 'kickoff', kicking: null, patTeam: null, clockRunning: false,
    openingReceiver: null, ot: null, final: false, lastTimeout: {}, user: USER, consumed: true, log: [], drives: [], drive: null, snaps: 0,
    stats: { home: teamStats(), away: teamStats() }, players: { home: {}, away: {} }, quarterScores: { home: [0, 0, 0, 0], away: [0, 0, 0, 0] },
    momentum: opts.neutral ? 0 : MOM_CROWD + (opts.awayTop10 && !opts.homeTop10 ? MOM_UPSET : 0), lastScorer: null,
    fatigue: { home: freshLegs(home), away: freshLegs(away) }, onField: { home: null, away: null }, fatigueSeen: {}, injuries: [], injQueue: [],
    style: opts.style || {},
    prepFx: { home: prepFxOf(opts.prep && opts.prep.home), away: prepFxOf(opts.prep && opts.prep.away) },                                          // the head coaches' settings (coach.js THE HEAD COACH'S SETTINGS)
  };
  // the coin toss: the winner defers, so it kicks off now and receives the second half
  const winner = rng() < 0.5 ? 'home' : 'away';
  s.kicking = winner; s.openingReceiver = other(winner);
  note(s, null, `${s.teams[winner].abbr} wins the toss and defers. ${s.teams[other(winner)].abbr} will receive.`, 'toss');

  // ---------------------------------------------------------------- bookkeeping
  function note(st, team, text, kind, extra) {
    const pos = st.possession, m = pos ? st.score[pos] - st.score[other(pos)] : 0;
    const ctx = { pos, down: st.down, togo: st.togo, ballOn: st.ballOn, m, to: { ...st.timeouts }, run: st.clockRunning };
    const entry = Object.assign({ n: st.log.length, q: st.quarter, clock: Math.max(0, Math.round(st.clock)), team, text, kind, score: { ...st.score }, ctx }, extra || {});
    st.log.push(entry);
    momentumFrom(entry);
    entry.momentum = Math.round(st.momentum);
  }
  // ---------------------------------------------------------------- momentum
  // a swing toward `team` of `amount` points (before the shaping that keeps it from sticking)
  function swing(team, amount) {
    if (!team || !amount) return;
    const toward = team === 'home' ? s.momentum : -s.momentum;            // how much `team` has it already (-100..100)
    let a = amount;
    if (toward > 0) a *= Math.pow(1 - toward / 100, 1.3);                 // (the more it has, the less one more thing adds)
    else a *= MOM_SWING;                                                  // (against the run of play: it swings)
    // the scoreboard: a team behind feeds on anything good (comeback), a team far ahead gets less from piling on
    const lead = s.score[team] - s.score[other(team)];
    if (lead <= -8) a *= 1.3; else if (lead >= 17) a *= 0.55; else if (lead >= 9) a *= 0.8;
    s.momentum = clamp(s.momentum + (team === 'home' ? a : -a), -100, 100);
  }
  function momentumFrom(e) {
    const t = e.text || '', team = e.team, them = team ? other(team) : null;
    if (e.kind === 'score') {
      const big = /TOUCHDOWN/.test(t) && /INTERCEPTED|FUMBLE|RETURNS|BLOCKED/.test(t);
      swing(team, big ? 34 : /TOUCHDOWN/.test(t) ? 22 : /SAFETY/.test(t) ? 22 : 8);
      if (s.lastScorer === team) swing(team, 12);                         // (two in a row: the run is on, even from behind)
      s.lastScorer = team;
    } else if (e.kind === 'pat') { if (/Two-point try is GOOD/.test(t)) swing(team, 5); }
    else if (e.kind === 'turnover') {
      if (/MUFFED/.test(t)) swing(team, 26);                              // (the kicking team fell on it)
      else if (/Turnover on downs/.test(t)) swing(them, 18);
      else swing(them, /BLOCKED/.test(t) ? 26 : 28);
    } else if (e.kind === 'fg-miss') swing(them, /BLOCKED/.test(t) ? 24 : 10);
    else if (e.kind === 'punt') swing(them, 5);                           // (a stop: the defence forced a punt)
    else if (e.playKind && e.before) {
      const y = e.yards || 0;
      if (e.playKind === 'sack') swing(them, 6);
      else if (y >= 40) swing(team, 16);
      else if (y >= 20) swing(team, 10);
      if (/First down/.test(t) && e.before.down === 3) swing(team, 5);
      if (/First down/.test(t) && e.before.down === 4) swing(team, 9);
    }
  }
  function addPoints(team, pts) {
    s.score[team] += pts; s.stats[team].points += pts;
    const q = Math.min(s.quarter, 5) - 1; if (q < 4) s.quarterScores[team][q] += pts; else s.quarterScores[team][4] = (s.quarterScores[team][4] || 0) + pts;
  }
  const P = (team, name, pos) => (s.players[team][name] = s.players[team][name] || playerLine(pos));
  const spotText = (team, ballOn) => { const b = Math.round(ballOn); return b === 50 ? '50' : b < 50 ? `${s.teams[team].abbr} ${Math.max(1, b)}` : `${s.teams[other(team)].abbr} ${Math.max(1, 100 - b)}`; };
  const downText = () => { const d = ['1st', '2nd', '3rd', '4th'][s.down - 1]; const g = s.ballOn + s.togo >= 99.95; return `${d} & ${g ? 'Goal' : Math.max(1, Math.round(s.togo))}`; };
  const lateHalf = () => (s.quarter === 2 || s.quarter === 4) && s.clock <= 120;
  function startDrive(team, ballOn, how) {
    endDrive(null);
    s.drive = { team, q: s.quarter, clock: s.clock, start: ballOn, plays: 0, yards: 0, result: null, how, redZone: false };
    s.stats[team].drives++;
  }
  function endDrive(result) {
    if (!s.drive) return;
    if (!s.drive.result) s.drive.result = result || 'End';
    s.drive.end = s.ballOn; s.drive.endQ = s.quarter; s.drive.endClock = s.clock;
    s.drives.push(s.drive); s.drive = null;
  }
  function backBook(team) { s.backBook = s.backBook || {}; return (s.backBook[team] = s.backBook[team] || { pass: 0, back: 0 }); }
  function useClock(sec) {
    if (s.ot) return;
    const used = Math.min(sec, Math.max(0, s.clock));
    s.clock -= sec; if (s.clock < 0) s.clock = 0;
    if (s.possession) s.stats[s.possession].top += used;
  }
  function takeTimeout(team, why) {
    s.lastTimeout[team] = s.clock;
    s.timeouts[team]--; s.stats[team].timeouts++; s.clockRunning = false;
    note(s, team, `Timeout ${s.teams[team].abbr} (${s.timeouts[team]} left)${why ? ' — ' + why : ''}.`, 'timeout');
  }
  // the ball goes to the other team at their own `ballOn`
  function turnover(newTeam, ballOn, result) {
    if (s.drive) s.drive.result = result;
    if (s.ot) { otPossessionOver(); return; }
    s.possession = newTeam; s.ballOn = clamp(ballOn, 1, 99); s.down = 1; s.togo = Math.min(10, 100 - s.ballOn); s.phase = 'scrimmage';
    startDrive(newTeam, s.ballOn, result);
  }

  // ---------------------------------------------------------------- periods
  function endPeriod(byRunoff) {
    const q = s.quarter;
    s.expiredByRunoff = !!byRunoff;
    if (q === 1 || q === 3) {
      s.quarter++; s.clock = s.quarterLen; s.clockRunning = false; restAll(QUARTER_REST);
      note(s, null, `End of the ${q === 1 ? '1st' : '3rd'} quarter. ${scoreLine()}`, 'period');
    } else if (q === 2) {
      endDrive('End of half');
      note(s, null, `Halftime. ${scoreLine()}`, 'period', { byRunoff: !!byRunoff });
      s.quarter = 3; s.clock = s.quarterLen; s.clockRunning = false; s.timeouts = { home: 3, away: 3 }; s.lastTimeout = {};
      s.momentum *= 0.5;                                             // (halftime: both teams regroup)
      restAll(HALF_REST);
      s.phase = 'kickoff'; s.kicking = s.openingReceiver;            // the team that received first kicks the second half
    } else if (q === 4) {
      endDrive('End of game');
      if (s.score.home === s.score.away) startOT(byRunoff);
      else finish(byRunoff);
    }
  }
  function scoreLine() { return `${s.teams.away.abbr} ${s.score.away}, ${s.teams.home.abbr} ${s.score.home}`; }
  function finish(byRunoff) {
    s.final = true; s.phase = 'final'; endDrive('End of game');
    const w = s.score.home > s.score.away ? 'home' : 'away';
    note(s, null, `FINAL${s.ot ? ' (' + (s.ot.period > 1 ? s.ot.period : '') + 'OT)' : ''}: ${s.teams[w].name} win, ${Math.max(s.score.home, s.score.away)}-${Math.min(s.score.home, s.score.away)}.`, 'final', { winner: w, byRunoff: !!byRunoff });
  }

  // ---------------------------------------------------------------- overtime (college rules)
  function startOT(byRunoff) {
    s.quarter = 5; s.clock = 0; s.clockRunning = false;
    const winner = rng() < 0.5 ? 'home' : 'away';             // the toss winner goes on defence first
    s.ot = { period: 1, order: [other(winner), winner], idx: 0, shootout: false, start: { ...s.score } };
    note(s, null, `Tied at the end of regulation. Overtime: ${s.teams[winner].abbr} wins the toss and will play defence first.`, 'period', { byRunoff: !!byRunoff });
    startOTPossession();
  }
  function startOTPossession() {
    const team = s.ot.order[s.ot.idx];
    s.possession = team;
    if (s.ot.shootout) { s.phase = 'pat'; s.patTeam = team; s.ot.forceTwo = true; startDrive(team, 97, 'OT two-point play'); return; }
    s.ballOn = 75; s.down = 1; s.togo = 10; s.phase = 'scrimmage';
    startDrive(team, 75, `OT ${s.ot.period}`);
  }
  function otPossessionOver() {
    endDrive(null);
    if (s.final) return;
    const o = s.ot;
    if (o.idx === 0) { o.idx = 1; startOTPossession(); return; }
    if (s.score.home !== s.score.away) { finish(); return; }
    o.period++; o.idx = 0; o.shootout = o.period >= 3; o.order = [o.order[1], o.order[0]];
    s.quarter = 4 + o.period;
    note(s, null, `Still tied. Overtime period ${o.period}${o.shootout ? ' (alternating two-point plays)' : ''}.`, 'period');
    startOTPossession();
  }
  // the second team in an overtime period wins the moment it goes ahead
  function otWalkOff() {
    if (!s.ot || s.ot.idx !== 1) return false;
    const t = s.ot.order[1];
    if (s.score[t] > s.score[other(t)]) { if (s.drive) s.drive.result = s.drive.result || 'Score'; finish(); return true; }
    return false;
  }

  // ---------------------------------------------------------------- the kicking game, through the simulation
  // Every kick is one B.simulateKick call (3 Oct): the kickoff (deep, squib, onside), the punt, the field goal and the
  // extra point, each against the receiving team's call (return, hands team, block, safe). The result says whose ball it
  // is and where, and the points. A fake punt or field goal is a snap (the k-fake_* plays against the st_* calls).
  const KICK_CALL = { return: 'return', hands: 'hands team', block: 'block', safe: 'safe' };
  // (kicking: the side that kicks it - the film says so, so a replay dresses the right team: a return touchdown is
  // the returning team's line in the play-by-play, and the replay used to put each team in the other's colours)
  function runKick(kopts, kicking) {
    const B = G.BetterOracle, seed = Math.floor(rng() * 4294967296) >>> 0;
    const W = opts.quick ? opts.quick.kick(seed, kopts) : B.simulateKick(seed, kopts);
    return { W, K: W.kick, res: W.kick.result, film: { seed, kick: kopts, kicking, ...(opts.quick ? { quick: true } : {}) } };
  }
  const kickers = (team) => { const t = s.teams[team]; return { kicker: { power: t.kicker.power, accuracy: t.kicker.accuracy }, punter: { power: t.punter.power, accuracy: t.punter.accuracy } }; };
  const kickRatings = (K, R) => ({ kick: { ...s.teams[K].ratings }, ret: { ...s.teams[R].ratings } });
  // who returns it: the team's third receiver or second back (a starter is not on the kick return team)
  // (round-2 tester 9: a man hurt for the game came back to return kicks - 12% of games; the first healthy one now)
  const returnerOf = (team) => { const p = s.teams[team].players, L = (s.fatigue && s.fatigue[team]) || {}, ok = (x) => x && !(L[x[0]] && L[x[0]].hurt);
    const pick = [p.WR && p.WR[2], p.RB && p.RB[1], p.WR && p.WR[0], p.RB && p.RB[0], ...(p.WR || []), ...(p.RB || []), ...(p.CB || [])].find(ok) || (p.WR && p.WR[2]) || p.RB[0]; return pick[0]; };
  const kickSecs = (W) => Math.max(3, Math.round((W.result ? W.result.t : 5) + 0.5));
  function kickoff(freeKick) {
    const K = s.kicking, Rt = other(K), kt = s.teams[K], rt = s.teams[Rt];
    s.possession = K;
    let style = K === USER && input.kick ? input.kick : C().kickStyle(s, K, rng);
    if (freeKick && style === 'onside') style = 'deep';
    let call = Rt === USER && input.kickReturn ? input.kickReturn : C().kickReturnCall(s, Rt);
    // (10 Oct: a surprise onside kick against the return team was recovered ~48% on the sim; the front men read one in
    // four in time and play it like the hands team, ~40%. Drawn only for an onside kick, so other kickoffs keep their dice.)
    if (style === 'onside' && call === 'return' && !(Rt === USER && input.kickReturn) && rng() < 0.25) call = 'hands';
    const kopts = { kind: 'kickoff', kick: style, call, from: freeKick ? 20 : 35, ...kickers(K), ratings: kickRatings(K, Rt) };
    const { W, K: k, res, film } = runKick(kopts, K);
    const before = { q: s.quarter, clock: Math.round(s.clock), desc: freeKick ? 'Free kick' : 'Kickoff', spot: spotText(K, freeKick ? 20 : 35) };
    const ret = k.ret ? returnerOf(Rt) : null, how = style === 'onside' ? 'onside kick' : style === 'squib' ? 'squib kick' : freeKick ? 'free kick' : 'kicks off';
    const extra = { film, call: `${freeKick ? 'Free kick' : 'Kickoff'} (${style}) vs ${KICK_CALL[call]}`, playKind: 'kick', before, sheet: 'special teams' };
    if (style === 'onside') s.stats[K].onsideAtt++;
    useClock(k.retFrom !== undefined ? kickSecs(W) : 3);
    if (res.td) {
      addPoints(Rt, 6); s.stats[Rt].kickRetTD++;
      note(s, Rt, `${kt.abbr} ${how}... ${ret} RETURNS IT ALL THE WAY! Touchdown, ${rt.abbr}. ${scoreLine()}`, 'score', extra);
      startDrive(Rt, 0, 'Kickoff'); s.drive.result = 'Kick return TD';
      s.possession = Rt; s.phase = 'pat'; s.patTeam = Rt; s.clockRunning = false; return;
    }
    if (res.safety) {
      addPoints(K, 2); s.stats[K].safeties++;
      note(s, K, `${kt.abbr} ${how}, ${ret} is brought down in his own end zone. SAFETY! ${scoreLine()}`, 'score', extra);
      s.phase = 'freekick'; s.kicking = Rt; s.clockRunning = false; return;
    }
    let text;
    if (res.possession === 'kicking') {
      s.stats[K].onsideRec++;
      text = `${kt.abbr} ${how}... RECOVERED by ${kt.abbr} at the ${spotText(K, res.ballOn)}!`;
      note(s, K, text, 'kickoff', extra);
      s.possession = K; s.ballOn = res.ballOn; s.down = 1; s.togo = Math.min(10, 100 - res.ballOn); s.phase = 'scrimmage'; s.clockRunning = false;
      startDrive(K, res.ballOn, style === 'onside' ? 'Onside kick' : 'Kickoff');
      return;
    }
    const ballOn = res.ballOn;
    if (res.touchback) text = `${kt.abbr} ${how}${k.gross ? ' ' + Math.round(k.gross) + ' yards' : ''}. Touchback, ${rt.abbr} ball at the ${ballOn}.`;
    else if (k.outcome === 'out of bounds') text = `${kt.abbr} ${how} out of bounds. ${rt.abbr} ball at the ${spotText(Rt, ballOn)}.`;
    else if (style === 'onside') text = `${kt.abbr} onside kick, recovered by ${rt.abbr} at the ${spotText(Rt, ballOn)}.`;
    else text = `${kt.abbr} ${how}, ${ret || rt.abbr} returns it ${Math.round(k.retYards || 0)} yards to the ${spotText(Rt, ballOn)}.`;
    note(s, Rt, text, 'kickoff', extra);
    s.possession = Rt; s.ballOn = ballOn; s.down = 1; s.togo = Math.min(10, 100 - ballOn); s.phase = 'scrimmage';
    s.clockRunning = k.retFrom !== undefined && !res.touchback && !lateHalf();
    startDrive(Rt, ballOn, style === 'onside' ? 'Onside kick' : 'Kickoff');
  }
  function punt() {
    const K = s.possession, Rt = other(K), kt = s.teams[K], rt = s.teams[Rt], st = s.stats[K];
    const call = Rt === USER && input.st ? input.st : C().stCall(s, 'punt', rng);
    const kopts = { kind: 'punt', call, goal: r1(100 - s.ballOn), ...kickers(K), ratings: kickRatings(K, Rt) };
    const { W, K: k, res, film } = runKick(kopts, K);
    const before = { q: s.quarter, clock: Math.round(s.clock), down: s.down, togo: s.togo, ballOn: s.ballOn, desc: downText(), spot: spotText(K, s.ballOn) };
    const extra = { film, call: `Punt vs ${KICK_CALL[call]}`, playKind: 'kick', before, sheet: 'special teams' };
    const ret = returnerOf(Rt), pn = kt.punter.name, gross = k.gross ? Math.round(k.gross) : 0;
    st.punts++;
    useClock(kickSecs(W));
    if (k.blocked) {
      const by = rt.abbr;
      if (res.td) { addPoints(Rt, 6); s.stats[Rt].defTD++; note(s, Rt, `${pn}'s punt is BLOCKED... and ${by} returns it for a TOUCHDOWN! ${scoreLine()}`, 'score', extra); if (s.drive) s.drive.result = 'Blocked punt TD'; endDrive(null); s.possession = Rt; s.phase = 'pat'; s.patTeam = Rt; s.clockRunning = false; return; }
      if (res.safety) { addPoints(Rt, 2); s.stats[Rt].safeties++; note(s, Rt, `${pn}'s punt is BLOCKED out of the end zone. SAFETY! ${scoreLine()}`, 'score', extra); if (s.drive) s.drive.result = 'Safety'; endDrive(null); s.phase = 'freekick'; s.kicking = K; s.clockRunning = false; return; }
      note(s, K, `${pn}'s punt is BLOCKED! ${by} takes over at the ${spotText(Rt, res.ballOn)}.`, 'turnover', extra);
      s.clockRunning = false; turnover(Rt, res.ballOn, 'Blocked punt'); return;
    }
    st.puntYds += gross;
    if (res.td) {
      addPoints(Rt, 6); s.stats[Rt].puntRetTD++;
      note(s, Rt, `${pn} punts ${gross} yards... ${ret} RETURNS IT FOR A TOUCHDOWN! ${scoreLine()}`, 'score', extra);
      if (s.drive) s.drive.result = 'Punt'; endDrive(null); startDrive(Rt, 0, 'Punt'); s.drive.result = 'Punt return TD';
      s.possession = Rt; s.phase = 'pat'; s.patTeam = Rt; s.clockRunning = false; return;
    }
    if (res.possession === 'kicking') {
      // a muffed punt the cover team falls on: theirs again, first down
      note(s, K, `${pn} punts ${gross} yards... MUFFED by ${ret}, recovered by ${kt.abbr} at the ${spotText(K, res.ballOn)}!`, 'turnover', extra);
      s.ballOn = res.ballOn; s.down = 1; s.togo = Math.min(10, 100 - res.ballOn); s.clockRunning = false; return;
    }
    let text;
    if (res.touchback) text = `${pn} punts ${gross} yards into the end zone. Touchback.`;
    else if (k.outcome === 'fair catch') text = `${pn} punts ${gross} yards, fair catch by ${ret} at the ${spotText(Rt, res.ballOn)}.`;
    else if (k.outcome === 'downed') text = `${pn} punts ${gross} yards, downed at the ${spotText(Rt, res.ballOn)}.`;
    else if (k.outcome === 'out of bounds') text = `${pn} punts ${gross} yards, out of bounds at the ${spotText(Rt, res.ballOn)}.`;
    else text = `${pn} punts ${gross} yards, ${ret} returns it ${Math.round(k.retYards || 0)} yards to the ${spotText(Rt, res.ballOn)}.`;
    note(s, K, text, 'punt', extra);
    s.clockRunning = k.outcome === 'return' && !lateHalf();
    turnover(Rt, res.ballOn, 'Punt');
  }
  function fieldGoal(why) {
    const K = s.possession, Rt = other(K), kt = s.teams[K], rt = s.teams[Rt], st = s.stats[K];
    const call = Rt === USER && input.st ? input.st : C().stCall(s, 'fg', rng);
    const kopts = { kind: 'fg', call, goal: r1(100 - s.ballOn), ...kickers(K), ratings: kickRatings(K, Rt) };
    const { W, K: k, res, film } = runKick(kopts, K);
    const dist = k.fgDist || C().fgDistance(s), chance = C().fgChance(kt, dist);
    const before = { q: s.quarter, clock: Math.round(s.clock), down: s.down, togo: s.togo, ballOn: s.ballOn, desc: downText(), spot: spotText(K, s.ballOn) };
    const extra = { film, call: `Field goal (${dist} yd) vs ${KICK_CALL[call]}`, playKind: 'kick', before, sheet: 'special teams', fg: dist, chance: Math.round(chance * 100) };
    st.fgAtt++;
    useClock(kickSecs(W));
    const kp = P(K, kt.kicker.name, 'K'); kp.fga = (kp.fga || 0) + 1;
    if (k.blocked) {
      if (res.td) { addPoints(Rt, 6); s.stats[Rt].defTD++; note(s, Rt, `${kt.kicker.name}'s ${dist}-yard field goal is BLOCKED... and ${rt.abbr} returns it for a TOUCHDOWN! ${scoreLine()}`, 'score', extra); if (s.drive) s.drive.result = 'Blocked FG TD'; endDrive(null); if (s.ot) { finish(); return; } s.possession = Rt; s.phase = 'pat'; s.patTeam = Rt; s.clockRunning = false; return; }
      note(s, K, `${kt.kicker.name}'s ${dist}-yard field goal is BLOCKED! ${rt.abbr} ball at the ${spotText(Rt, res.ballOn)}.`, 'fg-miss', extra);
      s.clockRunning = false; turnover(Rt, res.ballOn, 'Blocked FG'); return;
    }
    if (k.good) {
      st.fgMade++; st.fgLong = Math.max(st.fgLong, dist); kp.fgm = (kp.fgm || 0) + 1; kp.fglong = Math.max(kp.fglong || 0, dist);
      addPoints(K, 3); if (s.drive) s.drive.result = 'FG';
      note(s, K, `${kt.kicker.name} ${dist}-yard field goal is GOOD${why ? ' (' + why + ')' : ''}. ${scoreLine()}`, 'score', extra);
      if (s.ot) { if (!otWalkOff()) otPossessionOver(); return; }
      s.phase = 'kickoff'; s.kicking = K; s.clockRunning = false; endDrive('FG');
    } else {
      note(s, K, `${kt.kicker.name} ${dist}-yard field goal is NO GOOD${k.miss ? ' (' + k.miss + ')' : ''}${why ? ' (' + why + ')' : ''}.`, 'fg-miss', extra);
      s.clockRunning = false;
      turnover(Rt, res.ballOn || Math.max(20, 100 - (s.ballOn - 7)), 'Missed FG');
    }
  }
  function conversion() {
    const T = s.patTeam, tt = s.teams[T], st = s.stats[T];
    s.possession = T;
    const forced = !!(s.ot && (s.ot.forceTwo || s.ot.period >= 2));
    const two = forced || (T === USER && input.conversion ? input.conversion === 'two' : C().goForTwo(s, T));
    if (!two) {
      st.xpAtt++;
      const kp = P(T, tt.kicker.name, 'K'); kp.xpa = (kp.xpa || 0) + 1;
      const D = other(T), call = C().stCall(s, 'pat', rng);
      const { k, film } = (() => { const r = runKick({ kind: 'pat', call, goal: 3, ...kickers(T), ratings: kickRatings(T, D) }, T); return { k: r.K, film: r.film }; })();
      const extra = { film, call: `Extra point vs ${KICK_CALL[call]}`, playKind: 'kick', sheet: 'special teams' };
      if (k.good) { st.xpMade++; kp.xpm = (kp.xpm || 0) + 1; addPoints(T, 1); note(s, T, `Extra point is good. ${scoreLine()}`, 'pat', extra); }
      else note(s, T, `Extra point is ${k.blocked ? 'BLOCKED' : 'NO GOOD' + (k.miss ? ' (' + k.miss + ')' : '')}.`, 'pat', extra);
    } else {
      st.twoAtt++;
      const save = { ballOn: s.ballOn, down: s.down, togo: s.togo };
      s.ballOn = 97; s.down = 1; s.togo = 3;
      const res = snap({ twoPoint: true, call: T === USER && input.play ? userCall(input.play) : null });
      s.ballOn = save.ballOn; s.down = save.down; s.togo = save.togo;
      // (7 Oct, the owner: the conversion read "... for 3 yards. TOUCHDOWN" - two points, not a touchdown)
      if (res.td) { st.twoMade++; addPoints(T, 2); note(s, T, `Two-point try is GOOD: ${res.text.replace(/\s*TOUCHDOWN!?/gi, '').replace(/[\s.!,]+$/, '')}. ${scoreLine()}`, 'pat', res.extra); }
      else note(s, T, `Two-point try fails: ${res.text}`, 'pat', res.extra);
    }
    s.patTeam = null; s.ot && (s.ot.forceTwo = false);
    if (s.ot) { if (!otWalkOff()) otPossessionOver(); return; }
    s.phase = 'kickoff'; s.kicking = T; s.clockRunning = false;
  }

  // ---------------------------------------------------------------- one snap from scrimmage, through the simulation
  // Returns what happened (for two-point tries); for real downs it also moves the game on.
  function snap(flags) {
    const B = G.BetterOracle, off = s.possession, def = other(off), ot = s.teams[off], dt = s.teams[def];
    s.momentum *= MOM_DECAY;
    // (the offence called its play first; when the user is on defence it was called before the user saw the formation)
    const pend = s.pendingOC && s.pendingOC.key === pendKey() && !flags.twoPoint ? s.pendingOC.oc : null;
    const oc = flags.call || pend || C().offenseCall(s, rng);
    s.pendingOC = null;
    // (7 Oct: the user's own coach milks the clock and runs it in garbage time too, on the snaps he calls - a play the user
    // calls is played as called. The user's team was left out entirely: Florida up 57-7 kept throwing in the fourth)
    if (!flags.call && C().milking(s)) { oc.play = (rng() < 0.5 ? 'r-c2b_iso' : 'r-c2t_inside_zone') + (rng() < 0.5 ? '-m' : ''); oc.pass = false; oc.sheet = 'milk the clock'; }
    // (garbage time: the side well ahead runs it - most snaps with the backups in, every snap in a rout)
    else if (!flags.call && oc.pass && s.score[off] > s.score[other(off)]) { const gl = C().garbage(s, off); if (gl === 2 || (gl === 1 && injRng() < 0.85)) { oc.play = (injRng() < 0.5 ? 'r-c2b_iso' : 'r-c2t_inside_zone') + (injRng() < 0.5 ? '-m' : ''); oc.pass = false; oc.sheet = 'garbage time: run it'; } }
    const dc = flags.defenseCall ? flags.defenseCall : def === USER && input.defense && input.defense.defense ? Object.assign({ tech: 'normal', commit: 'normal', line: 'normal', spy: 'none' }, input.defense) : C().defenseCall(s, oc.play, rng);
    // DIFFICULTY (5 Oct, Madden's): the CPU defence plays a number of rating points below itself against the user's
    // offence (opts.difficulty, see DIFFICULTY). Slower to read and react, looser in coverage, surer to miss a tackle:
    // the ratings' own effects, so it still looks like football. The user's defence and CPU-v-CPU games are untouched.
    const dOff = off === USER ? Math.max(0, +opts.difficulty || 0) : 0, dr = (v) => Math.max(40, v - dOff);
    const pk = Number.isFinite(+opts.parity) ? Math.max(0, Math.min(1, +opts.parity)) : 1, par = (v, k = pk) => Math.round(v >= PARITY_LOW ? PARITY_MID + (v - PARITY_MID) * k : PARITY_MID + (PARITY_LOW - PARITY_MID) * k - (PARITY_LOW - v) * PARITY_BELOW);
    const front = dc.front || FRONT_KEY[(B.DEFENSES[dc.defense] || {}).front] || 'nickel';
    // (7 Oct, round-2 tester 9: Object.assign laid the defence's zeros over the offence's qb/rb/wr/ol, so an offence never
    // paid for its backups or tired legs - a leader kept scoring after a 35-point lead with the second string in. Each side's
    // own units now)
    const Fo = substitute(off, OFF_PERSONNEL[oc.play.slice(2, 5)] || OFF_PERSONNEL.c3d, ['OT', 'OG', 'C']), Fd = substitute(def, DEF_PERSONNEL[frontGroup(front)]);
    const F = { qb: Fo.qb, rb: Fo.rb, wr: Fo.wr, ol: Fo.ol, dl: Fd.dl, lb: Fd.lb, db: Fd.db };
    const ratings = { qb: par(ot.ratings.qb, pk + (1 - pk) * 0.25), rb: par(ot.ratings.rb), wr: par(ot.ratings.wr), ol: par(ot.ratings.ol), dl: dr(par(dt.ratings.dl)), lb: dr(par(dt.ratings.lb)), db: dr(par(dt.ratings.db)) };
    // (who is on the field, and his legs, count in full - parity evens out the rosters, not the depth chart on the day)
    for (const k of Object.keys(ratings)) ratings[k] = clamp(ratings[k] + F[k] * FATIGUE_K, 40, 99);
    // HOME FIELD, MOMENTUM, THE GAME PLAN (see HOME_EDGE): rating points on top of the rosters, for this snap
    {
      const add = (keys, n) => { if (n) for (const k of keys) ratings[k] = clamp(ratings[k] + n, 40, 99); };
      const O = ['qb', 'rb', 'wr', 'ol'], D = ['dl', 'lb', 'db'];
      if (!opts.neutral) { if (off === 'home') add(O, HOME_EDGE); else add(D, HOME_EDGE); }
      // (a rout: the side well ahead calls it vanilla and stops trying - garbage time, coach.js)
      if (s.score[off] > s.score[other(off)] && C().garbage(s, off) === 2) add(O, -4);
      const mom = (s.momentum / 100) * MOM_MAX * (opts.momentum ?? 1);    // (home-positive; opts.momentum 0 turns it off, for measuring)
      add(O, off === 'home' ? mom : -mom); add(D, def === 'home' ? mom : -mom);
      const plan = (side, keys) => {
        const p = opts.prep && opts.prep[side]; if (!p) return;
        if (p.focus) for (const k of keys) add([k], focusFx(p.focus[k], p.intensity));
        if (p.motivation) add(keys, p.motivation);
      };
      plan(off, O); plan(def, D);
    }
    // the book each side keeps on the other: formations and run/pass, fronts and coverages
    if (!flags.fake) {
      const dinfo = B.DEFENSES[dc.defense] || {};
      C().scoutOf(s, off).off.push({ form: oc.play.slice(2, 5), pass: oc.play.startsWith('p-'), down: s.down, togo: s.togo, play: oc.play.replace(/-m$/, '') });
      C().scoutOf(s, def).def.push({ concept: dc.concept || dinfo.coverage || 'cover_3', front: dc.front || FRONT_KEY[dinfo.front] || 'nickel' });
    }
    const bk = backBook(off), bshare = bk.pass >= BACK_SPY_AFTER ? bk.back / bk.pass : 0;
    const backSpy = def !== USER && !flags.fake && bshare > BACK_SPY_FROM && rng() < Math.min(BACK_SPY_MAX, (bshare - BACK_SPY_FROM) * BACK_SPY_K);
    if (backSpy) dc.why = (dc.why ? dc.why + '; ' : '') + 'a backer on the back: they keep throwing to him';
    const seed = Math.floor(rng() * 4294967296) >>> 0;
    const goal = r1(100 - s.ballOn), togo = r1(Math.min(s.togo, goal));
    // (the down, too: the sim's carrier plays to the sticks by it - a yard short on 4th down he turns up for it -
    // SIM-TO-GAME.md section 1; the film passes it to the replay the same way)
    const simOpts = { play: oc.play, defense: dc.defense, goal, togo, down: s.down, ratings, tech: dc.tech, commit: dc.commit, line: dc.line, spy: dc.spy, scramble: oc.scramble, ...(backSpy ? { backSpy: true } : {}) };
    // (the user plays this one: stop here and wait for the world he played, finishLive)
    if (opts.live && off === USER && !flags.twoPoint && !flags.fake) { s.awaitLive = { flags, oc, dc, seed, simOpts, down: s.down }; return { deferred: true }; }
    return resolveSnap({ flags, oc, dc, seed, simOpts }, opts.quick ? opts.quick.snap(seed, simOpts) : B.simulate(seed, simOpts));
  }
  function resolveSnap({ flags, oc, dc, seed, simOpts }, W) {
    const B = G.BetterOracle, off = s.possession, def = other(off), ot = s.teams[off], dt = s.teams[def];
    const goal = simOpts.goal;
    const r = W.result, Pz = W.pass;
    const film = { seed, ...simOpts, down: s.down, ...(W.quick ? { quick: true } : {}) };
    // who was who (the sim's position labels -> this roster's names)
    const names = castNames(W, ot, dt);
    // (a fake: the man throwing or running it is the punter or the holder, the kicker is the kicker)
    // (the sim calls whoever takes the snap 'QB' and the runner 'RB': on a fake the passer is the punter or holder; on a
    // fake field goal run the holder carries it)
    if (flags.fake) { names.set('QB', [ot.punter.name, 'P']); if (flags.fake === 'fg' && !oc.pass) names.set('RB', [ot.punter.name, 'P']); }
    const nm = (label) => (names.get(label) || [label, '?']);
    let kind;
    if (!Pz) kind = 'run';
    else if (Pz.sacked || r.why === 'sack') kind = 'sack';
    else if (Pz.throwT >= 0 && Pz.result === 'caught') kind = 'catch';
    else if (Pz.result === 'intercepted' || r.why === 'intercepted') kind = 'int';
    else if (Pz.tucked || (Pz.throwT < 0 && r.why !== 'incomplete')) kind = 'scramble';
    else kind = 'inc';
    // THE OFFICIALS: a catch made outside the sidelines or past the end line is incomplete (the sim sometimes allows
    // one); a catch made in bounds in the end zone is a touchdown on the spot
    let ruled = null, td = r.why === 'touchdown' && kind !== 'int';
    if (kind === 'catch' && Pz.catchAt) {
      const ca = Pz.catchAt;
      if (Math.abs(ca.x) > 26.65 || ca.y > goal + 10) { kind = 'inc'; td = false; ruled = 'out'; }
      else if (ca.y >= goal) td = true;
    }
    let yards = kind === 'inc' || kind === 'int' ? 0 : r1(r.yards);
    if (td) yards = r1(100 - s.ballOn);
    else yards = Math.min(yards, r1(99.9 - s.ballOn));
    const out = r.why === 'out';
    const playName = W.play.name, defName = W.dcall.name + ' (' + (W.dcall.front || W.dcall.formation || '') + ')';
    const qbN = nm(W.qb ? W.qb.label : 'QB')[0];
    const carrier = W.rb ? nm(W.rb.label) : nm('RB');
    const tackler = r.tackler ? nm(r.tackler)[0] : null;
    const tgt = Pz && Pz.target ? nm(Pz.target.label) : null;
    if (Pz && Pz.target && !Pz.away && !Pz.dump && !flags.twoPoint && !flags.fake) { const bk = backBook(off); bk.pass++; if (Pz.target.role === 'RB' || Pz.target.role === 'FB') bk.back++; }
    // (9 Oct, the final tester: a sack's loss and the yard line after it disagreed - the spot is shown rounded, and the yards
    // were rounded apart from it. The words count the yards between the two spots as shown; the stats keep the real yards)
    const moved = (y) => Math.round(r1(s.ballOn + y)) - Math.round(s.ballOn);
    const yd = (y) => { const n = Math.max(td ? 1 : 0, Math.abs(moved(y))); return `${n} yard${n === 1 ? '' : 's'}`; };
    let text;
    if (kind === 'run') text = `${carrier[0]} ${moved(yards) < 0 && !td ? 'loses ' + yd(yards) : 'runs for ' + (moved(yards) === 0 && !td ? 'no gain' : yd(yards))}`;
    else if (kind === 'scramble') text = `${qbN} scrambles${moved(yards) < 0 && !td ? ', loses ' + yd(yards) : ' for ' + (moved(yards) === 0 && !td ? 'no gain' : yd(yards))}`;
    else if (kind === 'sack') text = `${qbN} SACKED by ${nm(Pz.sacker ? Pz.sacker.label : r.tackler || '')[0]} ${moved(yards) < 0 ? 'for a loss of ' + yd(yards) : 'for no gain'}`;
    else if (kind === 'catch') text = `${qbN} pass complete to ${tgt[0]} for ${moved(yards) === 0 && !td ? 'no gain' : moved(yards) < 0 && !td ? `a loss of ${yd(yards)}` : yd(yards)}`;   // (a completion behind the line read as a gain)
    else if (kind === 'int') text = `${qbN} pass INTERCEPTED by ${nm(Pz.byLabel || (Pz.picker && Pz.picker.label) || '')[0]}`;
    else if (ruled === 'out') text = `${qbN} pass to ${tgt[0]} ruled incomplete: caught out of bounds`;
    else text = Pz && (Pz.away || Pz.dump) ? `${qbN} throws it away` : `${qbN} pass incomplete${tgt ? ' intended for ' + tgt[0] : ''}`;
    if (out && !td && kind !== 'inc') text += ', out of bounds';
    else if (tackler && (kind === 'run' || kind === 'catch' || kind === 'scramble') && !td) text += ` (${tackler})`;
    if (td) text += '. TOUCHDOWN';
    const extra = { why: oc.why || null, dwhy: dc.why || null, form: oc.play.slice(2, 5), cov: dc.concept || (B.DEFENSES[dc.defense] || {}).coverage || null, front: dc.front || FRONT_KEY[(B.DEFENSES[dc.defense] || {}).front] || null, film, call: flags.fake ? `${flags.fake === 'punt' ? 'Fake punt' : 'Fake field goal'} (${oc.pass ? 'pass' : 'run'}) vs ${W.dcall.name}` : `${playName} vs ${defName}`, sheet: oc.sheet, situation: oc.situation, t: r.t };
    if (flags.twoPoint) return { td, text: `${text}.`, extra };

    // ---- the box score
    const so = s.stats[off], sd = s.stats[def], third = s.down === 3, fourth = s.down === 4;
    so.plays++; s.snaps++;
    if (s.drive) { s.drive.plays++; if (s.ballOn >= 80 && !s.drive.redZone) { s.drive.redZone = true; so.redZone++; } }
    if (third) so.thirdAtt++; if (fourth) so.fourthAtt++;
    const QB = P(off, qbN, 'QB');
    if (kind === 'run' || kind === 'scramble') {
      const c = kind === 'run' ? P(off, carrier[0], carrier[1]) : QB;
      so.rushAtt++; so.rushYds += yards; c.car++; c.ryds += yards; c.rlong = Math.max(c.rlong, Math.round(yards)); if (td) { so.rushTD++; c.rtd++; }
    } else if (kind === 'sack') { so.sacked++; so.sackYds += -yards; QB.sk++; so.rushYds += 0; const sk = nm(Pz.sacker ? Pz.sacker.label : r.tackler || ''); P(def, sk[0], sk[1]).sacks++; }
    else {
      so.passAtt++; QB.att++;
      if (tgt) { const rc = P(off, tgt[0], tgt[1]); rc.tgt++; if (kind === 'catch') { rc.rec++; rc.recyds += yards; rc.reclong = Math.max(rc.reclong, Math.round(yards)); if (td) rc.rectd++; } }
      if (kind === 'catch') { so.passCmp++; so.passYds += yards; QB.cmp++; QB.pyds += yards; if (td) { so.passTD++; QB.ptd++; } }
      if (kind === 'int') { so.intThrown++; so.turnovers++; QB.int++; const pk = nm(Pz.byLabel || ''); P(def, pk[0], pk[1]).ints++; }
    }
    if (kind !== 'int') so.totalYds += yards;
    if (yards >= 20 && kind !== 'sack') so.bigPlays++;
    if (tackler && kind !== 'sack' && kind !== 'int' && kind !== 'inc' && !td) { const tk = nm(r.tackler); P(def, tk[0], tk[1]).tkl++; }
    if (s.drive) s.drive.yards += kind === 'int' ? 0 : yards;
    const secs = Math.max(3, Math.round(r.t + 1));
    const before = { q: s.quarter, clock: Math.round(s.clock), down: s.down, togo: s.togo, ballOn: s.ballOn, desc: downText(), spot: spotText(off, s.ballOn) };
    useClock(secs);
    const entry = (t, k, x) => note(s, off, t, k, Object.assign({ before, yards, playKind: kind, ...extra }, x || {}));

    // ---- what it means
    if (kind === 'int') {
      const pick = Pz.pickAt ? Pz.pickAt.y : 0, endY = pick - (Pz.returnYards || 0);
      let newBall = 100 - (s.ballOn + endY);
      if (Pz.returnEnd === 'touchdown' || newBall >= 100) {
        addPoints(def, 6); sd.defTD++;
        entry(`${text}, returned for a TOUCHDOWN! ${scoreLine()}`, 'score');
        if (s.drive) s.drive.result = 'INT (pick-six)';
        if (s.ot) { finish(); return; }
        endDrive(null); s.possession = def; s.phase = 'pat'; s.patTeam = def; s.clockRunning = false; return;
      }
      let where;
      if (newBall <= 0) { newBall = 20; where = 'touchback'; } else where = `returned ${Math.round(Pz.returnYards || 0)} yards to the ${spotText(def, newBall)}`;
      entry(`${text}, ${where}.`, 'turnover');
      s.clockRunning = !lateHalf();
      turnover(def, newBall, 'INT');
      return;
    }
    const spot = s.ballOn + yards;
    if (td || spot >= 100) {
      addPoints(off, 6); if (s.drive) s.drive.result = 'TD';
      if (s.drive && s.drive.redZone) so.redZoneTD++;
      if (third) so.thirdConv++; if (fourth) so.fourthConv++;
      so.firstDowns++;
      entry(`${text}! ${scoreLine()}`, 'score');
      if (s.ot && otWalkOff()) return;
      s.phase = 'pat'; s.patTeam = off; s.clockRunning = false;
      return;
    }
    if (spot <= 0) {
      addPoints(def, 2); sd.safeties++; if (s.drive) s.drive.result = 'Safety';
      entry(`${text}, tackled in the end zone. SAFETY! ${scoreLine()}`, 'score');
      if (s.ot) { finish(); return; }
      endDrive(null); s.phase = 'freekick'; s.kicking = off; s.clockRunning = false; return;
    }
    // a fumble on the tackle (the game's dice, not the simulation's)
    if (opts.fumbles && !out && (kind === 'run' || kind === 'catch' || kind === 'scramble' || kind === 'sack') && rng() < (kind === 'sack' ? opts.sackFumbleRate : opts.fumbleRate)) {
      const who = kind === 'catch' ? tgt : kind === 'run' ? carrier : [qbN, 'QB'];
      so.fumbles++; P(off, who[0], who[1]).fum++;
      if (rng() < 0.5) {
        so.fumblesLost++; so.turnovers++;
        entry(`${text}. FUMBLE! Recovered by ${s.teams[def].abbr}.`, 'turnover', { fumble: true });
        s.clockRunning = !lateHalf();
        turnover(def, 100 - spot, 'Fumble');
        return;
      }
      text += '. Fumble, recovered by the offence';
    }
    s.ballOn = r1(spot);
    if (yards >= s.togo - 1e-6) {
      so.firstDowns++; if (third) so.thirdConv++; if (fourth) so.fourthConv++;
      s.down = 1; s.togo = Math.min(10, r1(100 - s.ballOn));
      entry(text + '. First down.', 'play');
    } else if (s.down === 4) {
      entry(text + '. Turnover on downs.', 'turnover');
      s.clockRunning = !lateHalf();
      turnover(def, 100 - s.ballOn, 'Downs');
      return;
    } else {
      s.down++; s.togo = r1(s.togo - yards);
      entry(text + '.', 'play');
    }
    s.clockRunning = !(kind === 'inc' || (out && lateHalf()));
  }

  // ---------------------------------------------------------------- one decision: the next thing that happens
  function userCall(play) { return { play, pass: play.startsWith('p-'), sheet: 'your call', situation: C().situation(s), scramble: input.scramble || 'normal' }; }
  // A FAKE PUNT OR FIELD GOAL: a snap from the kicking unit's formation (k-fake_*) against the defence's special-teams
  // call (st_*). Against a return or a block it has a decent chance; against a safe call it rarely works.
  function fakeKick(kind, how) {
    const off = s.possession, def = other(off);
    const call = def === USER && input.st ? input.st : C().stCall(s, kind, rng);
    const defense = 'st_' + kind + '_' + (kind === 'fg' && call === 'return' ? 'block' : call);
    const play = 'k-fake_' + kind + '_' + (how === 'pass' ? 'pass' : 'run') + (rng() < 0.5 ? '-m' : '');
    snap({ call: { play, pass: how === 'pass', sheet: kind === 'punt' ? 'fake punt' : 'fake field goal', situation: C().situation(s), scramble: 'low' },
      defenseCall: { defense, tech: 'normal', commit: 'normal', line: 'normal', spy: 'none' }, fake: kind });
  }
  // the offence's call is made before the defence's: when the user is on defence, the CPU offence commits to its play
  // here and the user sees its personnel and formation (need().form), as a defensive coordinator would
  const pendKey = () => `${s.log.length}|${s.possession}|${s.down}|${s.ballOn}|${s.togo}`;
  function pendingOffense() {
    if (!s.pendingOC || s.pendingOC.key !== pendKey()) s.pendingOC = { key: pendKey(), oc: C().offenseCall(s, makeRng((s.seed ^ Math.imul(s.log.length + 1, 2654435761)) >>> 0)) };
    return s.pendingOC.oc;
  }
  // what the user's coach has to decide now
  function need() {
    if (s.awaitLive) return { type: 'live', setup: { seed: s.awaitLive.seed, ...s.awaitLive.simOpts, down: s.awaitLive.down }, call: s.awaitLive.oc, defense: s.awaitLive.dc };
    if (s.final) return { type: 'final' };
    if (!USER) return { type: 'auto' };
    if (s.phase === 'kickoff') return s.kicking === USER ? { type: 'kickoff' } : { type: 'kickreturn' };
    if (s.phase === 'freekick') return { type: 'auto' };
    if (s.phase === 'pat') return s.patTeam === USER ? { type: 'pat', forced: !!(s.ot && (s.ot.forceTwo || s.ot.period >= 2)) } : { type: 'auto' };
    if (s.possession !== USER) {
      // the other team's kicking unit comes out: the user calls the return or the block (a fake is the CPU's secret)
      const d = C().snapDecision(s);
      if (d.action === 'punt' || d.action === 'fg') return { type: 'stdef', kind: d.action };
    }
    if (s.possession === USER) return { type: 'offense' };
    const oc = pendingOffense();
    return { type: 'defense', form: oc.play.slice(2, 5), formName: C().FORM_NAMES[oc.play.slice(2, 5)], play: oc.play };
  }
  // RUN OUT THE CLOCK (9 Oct, the owner: kneeled at the end of the half, could not just let it run, and they threw a TD): the
  // user's team milks the clock and kneels, snap after snap, until the half or the game is over - no play to call. Only when
  // C().runOutPlan(s) says the downs left can burn it (so the other side never gets a snap).
  function userRunOut() {
    if (!USER || s.final || s.ot || s.phase !== 'scrimmage' || s.possession !== USER || s.awaitLive || !C().runOutPlan(s).ok) return false;
    const q = s.quarter; let guard = 0;
    while (!s.final && s.quarter === q && s.possession === USER && s.phase === 'scrimmage' && guard++ < 8) step({ offense: { action: 'kneel', why: 'running out the clock' }, tempo: 'milk' });
    return true;
  }
  function userTimeout() {
    if (!USER || s.final || s.ot || s.phase !== 'scrimmage' || s.timeouts[USER] <= 0) return false;
    takeTimeout(USER, 'your call');
    return true;
  }
  function step(given) {
    input = given || {};
    s.consumed = true;
    if (s.final) return false;
    if (s.phase === 'kickoff' || s.phase === 'freekick') { const fk = s.phase === 'freekick'; s.phase = 'scrimmage'; kickoff(fk); return afterAction(); }
    if (s.phase === 'pat') { conversion(); return afterAction(); }
    const off = s.possession, userOff = off === USER;
    // (6 Oct: the user's own timeouts are the coach's too when the user is not calling this snap - watching, simming,
    // or a snap the coach calls. Before, they were only ever the user's to take: Florida, in field-goal range with three
    // left, watched the clock run out on the half)
    const userCalling = !!(input.offense || input.defense || input.timeout);
    // between snaps: the timeouts, then the clock runs until the snap
    if (!s.ot && s.clockRunning) {
      const t = C().timeoutCall(s);
      if (t && (t !== USER || !userCalling)) takeTimeout(t, t === s.possession ? 'saving time' : 'needs the ball back');
    }
    if (!s.ot && s.clockRunning) {
      let ro = C().runoff(s, rng);
      if (userOff && input.tempo === 'hurry') ro = 8 + Math.floor(rng() * 9);
      else if (userOff && input.tempo === 'milk') ro = 36 + Math.floor(rng() * 5);
      if (!userOff && C().milking(s)) ro = s.timeouts[off] > 0 ? Math.min(40, Math.max(0, s.clock - 5)) : Math.min(40, Math.max(0, s.clock - 18));
      else if ((userOff ? input.tempo === 'hurry' : C().hurrying(s)) && s.clock > 3) ro = Math.min(ro, Math.max(1, Math.floor(s.clock - 2)));
      // THE ACCELERATED CLOCK (5 Oct, Madden's, for short quarters): between snaps the clock runs at most opts.accel
      // seconds, so a 5-minute quarter holds enough drives. Not in the last two minutes of a half: there the real clock
      // and the clock management (kneels, milking it, the two-minute drill) play out as before.
      if (opts.accel && !lateHalf()) ro = Math.min(ro, opts.accel);
      useClock(ro);
      if (s.clock <= 0) { s.consumed = false; endPeriod(true); return !s.final; }
      if ((!userOff || !userCalling) && C().milking(s) && s.clock <= 8 && s.timeouts[off] > 0) takeTimeout(off, 'sets up the kick');
    }
    const d = userOff && input.offense && input.offense.action ? { action: input.offense.action, why: input.offense.why || 'your call' } : C().snapDecision(s);
    if (!userOff && (d.action === 'punt' || d.action === 'fg')) { const f = C().fakeCall(s, d.action, rng); if (f) { d.action = d.action === 'punt' ? 'fake_punt' : 'fake_fg'; d.fake = f; } }
    if (d.action === 'kneel') {
      const before = { q: s.quarter, clock: Math.round(s.clock), down: s.down, togo: s.togo, ballOn: s.ballOn, desc: downText(), spot: spotText(off, s.ballOn) };
      s.stats[off].kneels++; s.stats[off].plays++; s.stats[off].rushAtt++; s.stats[off].rushYds -= 1; s.stats[off].totalYds -= 1;
      useClock(2); s.ballOn = Math.max(1, s.ballOn - 1); s.togo += 1; s.clockRunning = true;
      note(s, off, `${s.teams[off].abbr} kneels (${d.why}).`, 'kneel', { before });
      if (s.down === 4) { s.clockRunning = !lateHalf(); turnover(other(off), 100 - s.ballOn, 'Downs'); } else s.down++;
    } else if (d.action === 'spike') {
      const before = { q: s.quarter, clock: Math.round(s.clock), down: s.down, togo: s.togo, ballOn: s.ballOn, desc: downText(), spot: spotText(off, s.ballOn) };
      s.stats[off].spikes++; s.stats[off].plays++; s.stats[off].passAtt++;
      useClock(1); s.clockRunning = false;
      note(s, off, `${s.teams[off].abbr} spikes the ball to stop the clock.`, 'spike', { before });
      if (s.down === 4) turnover(other(off), 100 - s.ballOn, 'Downs'); else s.down++;
    } else if (d.action === 'fake_punt' || d.action === 'fake_fg') {
      note(s, off, `${downText()} at the ${spotText(off, s.ballOn)}: lines up to ${d.action === 'fake_punt' ? 'punt' : 'kick the field goal'}...`, 'decision');
      fakeKick(d.action === 'fake_punt' ? 'punt' : 'fg', d.fake || (input.offense && input.offense.fake) || 'run');
    } else if (d.action === 'punt') {
      note(s, off, `${downText()} at the ${spotText(off, s.ballOn)}: punt (${d.why}).`, 'decision');
      punt();
    } else if (d.action === 'fg') {
      note(s, off, `${downText()} at the ${spotText(off, s.ballOn)}: field goal try (${d.why}).`, 'decision');
      fieldGoal(d.why === 'your call' ? '' : d.why);
    } else {
      if (s.down === 4) note(s, off, `${downText()} at the ${spotText(off, s.ballOn)}: going for it (${d.why}).`, 'decision');
      const res = snap({ call: userOff && input.offense && input.offense.play ? userCall(input.offense.play) : null });
      if (res && res.deferred) return true;                  // (the user is playing it: finishLive)
    }
    return afterAction();
  }
  // the snap the user has just played, as the simulation's world; the game carries on from it
  function finishLive(W) {
    const ctx = s.awaitLive; if (!ctx) return false;
    s.awaitLive = null;
    resolveSnap(ctx, W);
    return afterAction();
  }
  function afterAction() {
    for (const [side, name, pos] of s.injQueue.splice(0)) note(s, side, `${s.teams[side].abbr} ${pos} ${name} is hurt on the play and will not return.`, 'injury', { injured: name });
    if (!s.final && !s.ot && s.clock <= 0 && s.phase !== 'pat') endPeriod();
    return !s.final;
  }
  // ---------------------------------------------------------------- fatigue and substitutions (see SLOTS)
  function restAll(n) {
    for (const side of ['home', 'away']) for (const p of Object.values(s.fatigue[side] || {})) { p.e = Math.min(100, p.e + n); if (p.out && p.e >= SUB_IN) p.out = false; }
  }
  // this snap's lineup for one side's units: who plays, the unit rating change, the legs spent and rested
  function substitute(side, personnel, line) {
    const F = { qb: 0, rb: 0, wr: 0, ol: 0, dl: 0, lb: 0, db: 0 }, team = s.teams[side], legs = s.fatigue[side];
    if (!legs || !team.depth) return F;
    const need = Object.assign({}, personnel);
    if (line) for (const pos of line) need[pos] = pos === 'C' ? 1 : 2;
    const margin = s.score[s.possession] - s.score[other(s.possession)];
    const key = s.down >= 3 || s.ballOn >= 90 || !!s.ot || (s.quarter === 4 && s.clock <= 300 && Math.abs(margin) <= 8);
    const field = new Set(), lists = {}, onBy = {};
    for (const [pos, n] of Object.entries(need)) {
      const all = team.depth[pos] || [], healthy = all.filter(([nm]) => !(legs[nm] && legs[nm].hurt)), depth = healthy.length ? healthy : all;
      if (!depth.length) { lists[pos] = []; continue; }
      // the plan for this position, trusted less the further a man falls below the starters (ROT_TRUST)
      const plan = ROT_PLAN[pos] || [1], top = depth.slice(0, Math.max(1, n)).reduce((a, x) => a + x[1], 0) / Math.max(1, Math.min(n, depth.length));
      const w = depth.map(([, ovr], i) => { const gap = top - ovr; return (plan[i] ?? 0.01) * (i >= n && gap > ROT_GAP ? Math.max(0.15, 1 - ROT_TRUST * (gap - ROT_GAP) / ROT_GAP_SPAN) : 1); });
      const ws = w.reduce((a, b) => a + b, 0) || 1;
      // each snap a man is owed his share of the n places; the ones owed most go on (the starters on a key snap)
      depth.forEach(([nm], i) => { const L = legs[nm]; L.credit = (L.credit || 0) + n * w[i] / ws; });
      // (garbage time: the starters sit - and in a rout the second string too - so the backups get the snaps)
      const gl = C().garbage(s, side), sitOut = gl === 2 ? 2 * n : gl === 1 ? n : 0;
      const pri = (nm, i) => legs[nm].credit + (key && !gl && i < n ? 1.5 : 0) - (legs[nm].e < ROT_FLOOR ? 5 : 0) - (i < Math.min(sitOut, depth.length - n) ? 1e6 : 0);   // (7 Oct: it was 6, and a benched starter is owed ~1 more snap of credit for every snap he sits, so he was back after six - the starting QB threw TDs at 64-7 in the fourth. Sat out means out while it stays a rout. And with a short depth chart as many sit as can, leaving the deepest n on: round-2 tester 9 - in a rout the guard switched benching off, so the line and the safeties played more than in a big lead)
      const pick = depth.map((x, i) => [x, pri(x[0], i), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, n).map((q) => q[0]);
      for (const x of pick) { legs[x[0]].credit -= 1; field.add(x[0]); legs[x[0]].snaps++; P(side, x[0], pos).snaps++; (onBy[UNIT_OF[pos]] = onBy[UNIT_OF[pos]] || []).push(x[1] - TIRED_COST * (100 - legs[x[0]].e)); }
      // (the snap's hits: a man hurt on it finishes the play and is out after it)
      if (opts.injuries !== false) for (const x of pick) if (!legs[x[0]].hurt && injRng() < INJ_PER_SNAP * (INJ_POS[pos] ?? 1)) { legs[x[0]].hurt = true; s.injuries.push({ side, name: x[0], pos, q: s.quarter, clock: Math.round(s.clock) }); s.injQueue.push([side, x[0], pos]); }
      // (in depth order, so the sim's labels go to the starters first: the X receiver is the best one on the field)
      const ordered = depth.filter((x) => pick.includes(x));
      lists[pos] = ordered.concat(depth.filter((x) => !pick.includes(x)));
    }
    for (const [g, on] of Object.entries(onBy)) {
      if (!on.length || !team.raw || team.raw[g] == null) continue;
      F[g] = (on.reduce((a, b) => a + b, 0) / on.length - team.raw[g]) * (team.spread || 1.5) + FATIGUE_MEAN[g];
      const m = s.fatigueSeen[g] || (s.fatigueSeen[g] = [0, 0]); m[0] += F[g] - FATIGUE_MEAN[g]; m[1]++;
    }
    // legs: the men on the field spend, everybody else on this side gets a breather
    for (const [name, p] of Object.entries(legs)) {
      if (field.has(name)) p.e = Math.max(0, p.e - DRAIN[p.pos]);
      else p.e = Math.min(100, p.e + REST);
    }
    s.onField[side] = lists;
    return F;
  }
  // the sim's labels for this snap's players, as names from the two rosters
  let rbTurn = false;
  function castNames(W, ot, dt) {
    const map = new Map(), offSide = ot === s.teams.home ? 'home' : 'away', defSide = other(offSide);
    const o = s.onField[offSide] ? Object.assign({}, ot.players, s.onField[offSide]) : ot.players;
    const d = s.onField[defSide] ? Object.assign({}, dt.players, s.onField[defSide]) : dt.players;
    rbTurn = !s.onField[offSide] && rng() < opts.rbShare;
    const rb = (rbTurn && o.RB[1]) || o.RB[0];
    const WR_ORDER = ['X', 'Z', 'H', 'Y', 'A', 'W', 'S'];
    const wrs = W.players.filter((p) => p.side === 'O' && p.role === 'WR').sort((a, b) => (WR_ORDER.indexOf(a.label) + 9) % 99 - (WR_ORDER.indexOf(b.label) + 9) % 99);
    const tes = W.players.filter((p) => p.side === 'O' && p.role === 'TE');
    const group = (side, roles) => W.players.filter((p) => p.side === side && roles.includes(p.role));
    for (const p of W.players) {
      if (p.side === 'O') {
        if (p.role === 'QB') map.set(p.label, [o.QB[0][0], 'QB']);
        else if (p.role === 'RB') map.set(p.label, [rb[0], 'RB']);
        else if (p.role === 'FB') map.set(p.label, [(o.FB[0] || o.RB[2] || o.RB[0])[0], 'FB']);
      }
    }
    wrs.forEach((p, i) => map.set(p.label, [(o.WR[i] || o.WR[o.WR.length - 1])[0], 'WR']));
    tes.forEach((p, i) => map.set(p.label, [(o.TE[i] || o.TE[0])[0], 'TE']));
    const assign = (list, roster, pos) => list.forEach((p, i) => map.set(p.label, [(roster[i] || roster[roster.length - 1])[0], pos]));
    assign(group('D', ['DE']), d.EDGE, 'EDGE');
    assign(group('D', ['DT']), d.DT, 'DT');
    assign(group('D', ['LB']), d.LB.concat(d.EDGE.slice(2)), 'LB');
    assign(group('D', ['CB']), d.CB, 'CB');
    assign(group('D', ['S']), d.S, 'S');
    return map;
  }
  function run(maxSteps = 2000) { let n = 0; while (step() && n++ < maxSteps); if (!s.final) throw Error('game did not finish'); return s; }
  return { state: s, step, run, need, timeout: userTimeout, runOut: userRunOut, finishLive };
}

// ------------------------------------------------------------------ one finished game, as a compact record
function summarize(s) {
  const players = {};
  for (const side of ['home', 'away']) players[side] = Object.entries(s.players[side]).map(([name, l]) => ({ name, ...l }));
  return {
    seed: s.seed, home: s.teams.home.id, away: s.teams.away.id, score: { ...s.score }, ot: s.ot ? s.ot.period : 0, quarterScores: s.quarterScores,
    stats: s.stats, players, drives: s.drives.map((d) => ({ team: d.team, q: d.q, clock: Math.round(d.clock), start: Math.round(d.start), plays: d.plays, yards: Math.round(d.yards), result: d.result, how: d.how })),
    snaps: s.snaps,
  };
}

G.FootballGame = { createGame, summarize, makeRng, DIFFICULTY, ACCEL, HOME_EDGE, MOM_MAX, FOCUS_UP, FOCUS_DOWN };
if (typeof module !== 'undefined') module.exports = G.FootballGame;
})(typeof window !== 'undefined' ? window : globalThis);
