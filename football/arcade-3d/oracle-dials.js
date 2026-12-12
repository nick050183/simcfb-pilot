// THE DIALS (4 Oct): the simulation's tuning knobs that are football, not logic - how long a block holds, how sure a
// tackler is, how much of a window a quarterback sees - with what each one does in plain words. The sim reads every
// knob once, when it loads, from globalThis (sim.js RG/MG/QBG/MG0). This module is imported before oracle-sim.js
// everywhere the sim runs in the browser (the viewer, Coach Mode, Watch a Game, the CPU-vs-CPU page and its workers),
// and it sets the dials the user saved on dials.html (localStorage 'oracle.dials'; a worker gets them in its address,
// ?dials=...). A dial left at its default is not set at all. Node tools set the same knobs as environment variables.
// `def` is the sim's own default, `lo`/`hi` the slider's range. `more` means a bigger number helps the offence.
export const DIAL_GROUPS = [
  ['run', 'Running game and run blocking'],
  ['rush', 'Pass rush and protection'],
  ['qb', 'The quarterback\'s decisions'],
  ['air', 'The ball in the air and the catch'],
  ['cover', 'Coverage'],
  ['tackle', 'Tackling and the open field'],
  ['st', 'Special teams'],
  ['human', 'Playing it yourself (play.html, the phone game)'],
];
export const DIALS = [
  // ---- running game
  { key: 'RUN_SHED', g: 'run', name: 'Run blocks: how fast defenders get off them', def: 0.75, lo: 0.2, hi: 1.6, step: 0.05, more: 'down', desc: 'Lower and the line holds its run blocks longer, so holes stay open.' },
  { key: 'SNAP_WIN', g: 'run', name: 'Linemen winning at the snap on runs', def: 0.20, lo: 0, hi: 0.25, step: 0.01, more: 'down', desc: 'The chance each defensive lineman beats his block at the snap on a run and goes after the back in the backfield (more for a better lineman against a worse blocker). Higher and more runs are stopped for no gain or a loss.' },
  { key: 'OL_FIT', g: 'run', name: 'Line reaching the linebackers', def: 0.25, lo: 0, hi: 0.8, step: 0.05, more: 'up', desc: 'How much a better line wins its blocks on linebackers at the second level. (Only matters when the line and the backers are rated differently.)' },
  { key: 'CLIMB_REACH', g: 'run', name: 'How far a lineman reaches a linebacker (yd)', def: 2.2, lo: 1.0, hi: 2.6, step: 0.1, more: 'up', desc: 'The reach of a lineman climbing to block a backer. Higher and more backers get blocked.' },
  { key: 'MEET_FILL', g: 'run', name: 'Safeties filling against the run', def: 0.26, lo: 0.3, hi: 1.0, step: 0.05, more: 'down', desc: 'How hard a safety comes down to meet a run from depth (a share of his top speed). Higher and runs are cut off sooner.' },
  { key: 'SQUEEZE', g: 'run', name: 'Unblocked linemen squeezing the hole (yd)', def: 0.4, lo: 0.1, hi: 1.2, step: 0.05, more: 'up', desc: 'How far an unblocked lineman stays in the backfield before closing down. Higher and he is easier to kick out.' },
  { key: 'STALK_NOW', g: 'run', name: 'Receiver blocks: when a DB throws them off (yd)', def: 3.0, lo: 1.0, hi: 6.0, step: 0.25, more: 'down', desc: 'How close the runner gets before a defensive back comes off a receiver\'s block. Lower and receivers block longer.' },
  { key: 'SO_RUSH', g: 'rush', name: 'A sell-out\'s effect on the pass rush (s)', def: 0.18, lo: 0, hi: 0.5, step: 0.02, more: 'up', desc: 'Selling out slows (for the run) or speeds (for the pass) the rush by this much.' },
  // ---- pass rush and protection
  { key: 'RUSH_TAU', g: 'rush', name: 'Pass rush: time to beat a block (s)', def: 4.0, lo: 2.5, hi: 8, step: 0.1, more: 'up', desc: 'How long a pass rusher needs, on average, to beat his blocker. Higher and the quarterback has more time.' },
  { key: 'RUSH_T0', g: 'rush', name: 'Pass rush: the earliest a rusher can win (s)', def: 0.2, lo: 0, hi: 1.2, step: 0.05, more: 'up', desc: 'Nobody beats his block before this.' },
  { key: 'SACK_ODDS', g: 'rush', name: 'A free rusher bringing the QB down', def: 0.88, lo: 0.4, hi: 1, step: 0.02, more: 'down', desc: 'The chance a rusher who reaches the quarterback gets the sack (before the QB\'s escape).' },
  { key: 'POCKET_SACK', g: 'rush', name: 'Sacks by a blocked rusher pushed into the QB', def: 0.3, lo: 0, hi: 0.7, step: 0.05, more: 'down', desc: 'The chance a rusher walked back into the quarterback\'s lap makes the sack anyway.' },
  { key: 'BACK_HOLD', g: 'rush', name: 'A back\'s pickup of a free rusher (s)', def: 0.6, lo: 0.2, hi: 1.6, step: 0.05, more: 'up', desc: 'How long a running back holds up a rusher who has beaten his blocker.' },
  // ---- the quarterback
  { key: 'QB_ARR_W0', g: 'qb', name: 'How much of the real window a standard QB sees', def: 0.4, lo: 0, hi: 1, step: 0.05, more: 'up', desc: '0: he judges every throw on the worst case (every defender sprinting to the spot), so he throws short. 1: he sees exactly where everyone will be.' },
  { key: 'QB_ARR_WK', g: 'qb', name: 'How much more a better reader sees', def: 0.5, lo: 0, hi: 1.5, step: 0.05, more: 'up', desc: 'Added to the window above for each step of reading above standard (an elite QB reads about 0.35 better).' },
  { key: 'QB_FORCE', g: 'qb', name: 'A weak QB forcing throws (yd)', def: 1.2, lo: 0, hi: 3, step: 0.1, more: 'down', desc: 'How much bigger a below-standard quarterback thinks the window is. More picks from weak QBs.' },
  { key: 'QB_PC', g: 'qb', name: 'Lowest catch chance he will throw at', def: 0.45, lo: 0.25, hi: 0.75, step: 0.01, more: 'down', desc: 'Below this the quarterback will not throw it (it comes down a little late in the play).' },
  { key: 'QB_OKV', g: 'qb', name: 'What a throw must be worth to take it (yd)', def: 4.5, lo: 2, hi: 9, step: 0.25, more: 'down', desc: 'After reading a concept he throws a man worth this much (catch chance times yards). Lower and he takes more throws, sooner.' },
  { key: 'QB_TAKE', g: 'qb', name: 'What a throw must be worth to take it at once (yd)', def: 7.5, lo: 4, hi: 14, step: 0.25, more: 'down', desc: 'A throw worth this much he takes the moment he sees it.' },
  { key: 'QB_OUTLET', g: 'qb', name: 'Checking it down to the back (yd)', def: 4.5, lo: 1, hi: 8, step: 0.25, more: 'none', desc: 'What a throw to the back must be worth after the reads. Higher and he throws to the back less (and holds it more).' },
  { key: 'SCR_OUTLET_BAR', g: 'qb', name: 'On the run: how open the back must be (yd)', def: 2.5, lo: 0, hi: 6, step: 0.25, more: 'none', desc: 'Out of the pocket he dumps it to the back beside him only when the back is this much more open than anyone else needs to be.' },
  { key: 'SCR_DOWNFIELD', g: 'qb', name: 'On the run: looking downfield', def: 0, lo: 0, hi: 0.4, step: 0.02, more: 'none', desc: 'Out of the pocket, each yard downfield a throw goes adds this much to it, so he looks for a man past the line before the back.' },
  { key: 'SCR_OUTLET_PEN', g: 'qb', name: 'On the run: dislike of the dump-off (yd)', def: 0, lo: 0, hi: 4, step: 0.25, more: 'none', desc: 'Out of the pocket, a throw to the back counts this much less when he picks between open men.' },
  { key: 'QB_STICKS', g: 'qb', name: 'Value of a throw past the line to gain (yd)', def: 2.0, lo: 0, hi: 8, step: 0.25, more: 'none', desc: 'Extra worth of a throw that reaches the first down.' },
  { key: 'QB_INT_COST', g: 'qb', name: 'How much he fears an interception (yd)', def: 25, lo: 5, hi: 60, step: 1, more: 'none', desc: 'An interception costs this much in his head. Lower and he throws into tighter windows.' },
  // ---- the ball in the air and the catch
  { key: 'AIR_SEE', g: 'air', name: 'Zone defenders breaking on the throw (s)', def: 0.33, lo: 0.1, hi: 0.7, step: 0.01, more: 'up', desc: 'How long a zone defender watching the QB takes to break once the ball is out.' },
  { key: 'BREAK_A', g: 'air', name: 'Defenders\' burst when they break on the ball', def: 8.25, lo: 5, hi: 12, step: 0.25, more: 'down', desc: 'Their acceleration (yd/s²) once they break. Lower and they close less ground while the ball is in the air.' },
  { key: 'TRACK_K', g: 'air', name: 'Defenders finding where the ball comes down', def: 0.55, lo: 0.1, hi: 1.2, step: 0.05, more: 'up', desc: 'How much of the flight it takes a defender to read the landing spot (they start from where the route was going).' },
  { key: 'CATCH_SLOPE', g: 'air', name: 'How fast catch chance rises with room (yd)', def: 0.65, lo: 0.35, hi: 1.2, step: 0.05, more: 'none', desc: 'Lower and a yard of room means more (open men catch it surely, covered men rarely); higher and every ball is more of a coin flip.' },
  { key: 'CATCH_BASE', g: 'air', name: 'Hands: catch chance at the worst hands', def: 0.8, lo: 0.6, hi: 0.95, step: 0.01, more: 'up', desc: 'A catch is this sure for the worst hands, up to 98% for the best.' },
  { key: 'CONTEST', g: 'air', name: 'Better cover men getting a hand in', def: 0.9, lo: 0, hi: 1.6, step: 0.05, more: 'down', desc: 'How much more a good cover man at the catch knocks the ball away than a poor one. (Only matters when the cover men are rated differently.)' },
  { key: 'PICK_ROLL', g: 'air', name: 'Interceptions on contested balls', def: 0.15, lo: 0.04, hi: 0.4, step: 0.01, more: 'down', desc: 'How often a ball that is not caught with a defender on it is picked off.' },
  { key: 'THROW_SPRAY', g: 'air', name: 'How far off target throws land (yd)', def: 3.2, lo: 1.5, hi: 5, step: 0.1, more: 'down', desc: 'The spread of a throw\'s miss (a better arm is tighter).' },
  { key: 'HIT_K', g: 'air', name: 'Big hits at the catch knocking it loose', def: 0.55, lo: 0, hi: 1, step: 0.05, more: 'down', desc: 'How often a defender arriving with the ball knocks it out.' },
  // ---- coverage
  { key: 'LAPSE_P0', g: 'cover', name: 'Coverage lapses (base)', def: 0.4, lo: 0, hi: 0.6, step: 0.02, more: 'up', desc: 'The chance a defender is a beat late or bites on a fake, before his coverage rating takes some away.' },
  { key: 'LAPSE_P1', g: 'cover', name: 'How much a good cover man avoids lapses', def: 0.38, lo: 0, hi: 0.6, step: 0.02, more: 'down', desc: 'Subtracted from the base for the best cover men.' },
  { key: 'PRESS_BEAT', g: 'cover', name: 'A pressing corner beaten at the line (s)', def: 0.32, lo: 0.05, hi: 0.8, step: 0.01, more: 'up', desc: 'How long a corner who loses the jam is left flat-footed.' },
  { key: 'MAN_SEE', g: 'cover', name: 'Man defenders reading the break (s)', def: 0.4, lo: 0.1, hi: 0.9, step: 0.02, more: 'up', desc: 'How late a man defender is to his receiver\'s cut (a better route runner makes it later).' },
  { key: 'ROUTE_PACE', g: 'cover', name: 'Receivers\' route speed', def: 0.97, lo: 0.85, hi: 1, step: 0.01, more: 'up', desc: 'How fast receivers run their routes, as a share of their top speed.' },
  // ---- tackling and the open field
  { key: 'PILE_LEGS', g: 'tackle', name: 'Runners pushing a pile', def: 5, lo: 0, hi: 8, step: 0.25, more: 'up', desc: 'How hard a runner keeps driving his legs with two or more tacklers on him, before he goes down (shared out by the weight on him). Higher and piles move forward for more yards after contact.' },
  { key: 'COLL_EVEN', g: 'tackle', name: 'Runners driving through a head-on tackler', def: 0.1, lo: 0, hi: 1, step: 0.05, more: 'up', desc: 'How much leg drive a runner keeps when the tackler meets him head-on with more momentum. Higher and runners fall forward for extra yards even when they lose the collision.' },
  { key: 'TK_MISS', g: 'tackle', name: 'Missed tackles in the open field', def: 0.7, lo: 0.3, hi: 1.8, step: 0.05, more: 'up', desc: 'How often a free tackler misses (1 is the base rate). Higher and more long runs and catch-and-runs.' },
  { key: 'TK_LAT', g: 'tackle', name: 'Runners going across a tackler\'s face', def: 0.26, lo: 0, hi: 0.5, step: 0.01, more: 'up', desc: 'How much a runner moving across the tackler makes him miss.' },
  { key: 'BRK_STUN_T', g: 'tackle', name: 'Stumble after breaking a tackle (s)', def: 0.3, lo: 0, hi: 0.8, step: 0.05, more: 'down', desc: 'How long a runner who breaks a tackle is slowed down. Lower and he is away cleanly.' },
  { key: 'WRAP_LEGS', g: 'tackle', name: 'Leg drive of a back held by one man', def: 3.6, lo: 1, hi: 6, step: 0.1, more: 'up', desc: 'How hard a back keeps driving once wrapped up.' },
  // ---- playing it yourself (5 Oct)
  { key: 'CLOSE_R', g: 'tackle', name: 'Pursuit: how close before a man goes flat out for the ball (yd)', def: 8, lo: 0, hi: 14, step: 0.5, more: 'down', desc: 'Inside this a free defender who has read the run runs at full speed to the earliest spot he can reach on the ball. Outside it he weighs his zone and his landmark.' },
  { key: 'FLOW', g: 'tackle', name: 'Backers flow with a ball running across the field (0 off, 1 on)', def: 1, lo: 0, hi: 1, step: 1, more: 'down', desc: 'The scrape: a free backer in front of a wide run runs with it, a step inside and a couple of yards up the field.' },
  { key: 'TURN_UP', g: 'tackle', name: 'Pursuers expect a wide runner to turn up (0 off, 1 on)', def: 1, lo: 0, hi: 1, step: 1, more: 'down', desc: 'Where defenders think a runner going sideways will be: his path bending up the field (on) or straight on (off).' },
  { key: 'HUMAN_JOG', g: 'human', name: 'Jog speed (share of top speed)', def: 0.64, lo: 0.4, hi: 0.9, step: 0.02, more: 'none', desc: 'How fast your man goes on the inner ring of the stick.' },
  { key: 'HUMAN_JOG_A', g: 'human', name: 'Quickness at a jog', def: 1.6, lo: 1, hi: 2.5, step: 0.05, more: 'up', desc: 'How much quicker on his feet he is when jogging (cutting, waiting for a hole).' },
  { key: 'HUMAN_LANE', g: 'human', name: 'Blockers follow your stick (0: the play as called)', def: 0, lo: 0, hi: 1, step: 0.1, more: 'up', desc: 'At 1 the blockers lead wherever you steer, as if they read your mind (reversing field gained 14 yd a carry). At 0 they block the play as it was drawn.' },
  { key: 'MV_STOP_T', g: 'human', name: 'STOP: how long the plant takes (s)', def: 0.22, lo: 0.1, hi: 0.5, step: 0.01, more: 'down', desc: 'The time he spends stopping before the quick first steps out of it.' },
  { key: 'MV_BURST_A', g: 'human', name: 'STOP: burst out of the plant', def: 1.8, lo: 1, hi: 3, step: 0.1, more: 'up', desc: 'His acceleration out of a stop, times his normal.' },
  { key: 'MV_SPIN_P', g: 'human', name: 'SPIN: odds the first tackler still gets him', def: 0.5, lo: 0.1, hi: 1, step: 0.05, more: 'down', desc: 'The first man to get his hands on him in a spin tackles him at this share of his usual odds.' },
  { key: 'MV_SPIN_WRAP', g: 'human', name: 'SPIN: breaking out of a single tackle', def: 0.4, lo: 0, hi: 1, step: 0.05, more: 'up', desc: 'The chance a spin breaks a wrap by a single tackler.' },
  { key: 'H_BREAK', g: 'human', name: 'Held by one man: breaking free (a second)', def: 0.12, lo: 0, hi: 0.6, step: 0.01, more: 'up', desc: 'While one tackler holds you, your chance each second to break away (more against a light man or a poor tackler, more while you drive your legs).' },
  { key: 'H_DRIVE', g: 'human', name: 'Held: what driving your legs adds', def: 0.6, lo: 0, hi: 1.5, step: 0.05, more: 'up', desc: 'Holding the sprint ring while held raises the chance to break free by this share, and keeps you up longer.' },
  { key: 'TK_DOWN_T', g: 'human', name: 'Held: how long one man takes to bring you down (s)', def: 0.55, lo: 0.2, hi: 1.5, step: 0.05, more: 'up', desc: 'On average, once he has held you a moment. Two or more men bring you down in a third of a second.' },
  { key: 'MV_FOOL', g: 'human', name: 'How often a man closing fast bites on STOP or SPIN', def: 0.8, lo: 0, hi: 1, step: 0.05, more: 'up', desc: 'For a defender coming at full speed; one coming under control, or a sure tackler, bites less.' },
  // ---- special teams
  { key: 'FG_SIG', g: 'st', name: 'Field goal spread at 75 accuracy (degrees)', def: 4.0, lo: 2, hi: 7, step: 0.1, more: 'down', desc: 'How wide an average kicker sprays it. Lower and more kicks are good.' },
  { key: 'FG_RANGE', g: 'st', name: 'Field goal range at 75 leg (yd)', def: 55, lo: 45, hi: 65, step: 0.5, more: 'up', desc: 'How far an average leg carries it.' },
  { key: 'KO_DEEP', g: 'st', name: 'Kickoff distance (yd)', def: 67, lo: 55, hi: 75, step: 0.5, more: 'none', desc: 'An average deep kickoff. Longer means more touchbacks.' },
  { key: 'PUNT_GROSS', g: 'st', name: 'Punt distance (yd)', def: 42.5, lo: 35, hi: 50, step: 0.5, more: 'none', desc: 'An average punt.' },
  { key: 'FAIR_R', g: 'st', name: 'Fair catch: how close the coverage (yd)', def: 4.1, lo: 2, hi: 7, step: 0.1, more: 'none', desc: 'A returner calls for the fair catch with a cover man this close as it comes down.' },
  { key: 'KICK_SHED', g: 'st', name: 'Kickoff return blocks: how fast they are shed', def: 0.8, lo: 0.3, hi: 2, step: 0.05, more: 'down', desc: 'Lower and kickoff returns go further.' },
  { key: 'KICK_SHED_P', g: 'st', name: 'Punt return blocks: how fast they are shed', def: 1.8, lo: 0.5, hi: 3, step: 0.05, more: 'down', desc: 'Lower and punt returns go further.' },
  { key: 'KB_ODDS', g: 'st', name: 'Punt blocks', def: 0.33, lo: 0, hi: 0.8, step: 0.01, more: 'down', desc: 'How often a rusher at the punter blocks it.' },
  { key: 'KB_FG', g: 'st', name: 'Field goal blocks', def: 0.17, lo: 0, hi: 0.5, step: 0.01, more: 'down', desc: 'How often a rusher who gets in blocks a field goal.' },
  { key: 'ST_SAFE_BLOCK', g: 'st', name: 'Fakes against a safe call: their blockers', def: 0.5, lo: 0.3, hi: 1, step: 0.05, more: 'up', desc: 'How well a fake\'s blockers block when the defence stayed in its safe call (1 = as well as on a normal snap). Lower and fakes almost never work against safe.' },
  { key: 'ONSIDE_HANDS', g: 'st', name: 'Onside kicks against the hands team', def: 0.22, lo: 0.05, hi: 1, step: 0.01, more: 'none', desc: 'The kicking team\'s chance on a contested onside ball against a hands team (1 = even).' },
];
const KEY = 'oracle.dials';
// a page reads them from storage; a worker (no storage) from its own address; Node (tests, tools) never gets any
export function savedDials() {
  if (typeof location === 'undefined') return {};
  try {
    const q = new URLSearchParams(location.search || '').get('dials');
    if (q) return JSON.parse(q) || {};
  } catch { /* nothing in the address */ }
  try {
    if (typeof document !== 'undefined') { const j = localStorage.getItem(KEY); if (j) return JSON.parse(j) || {}; }
  } catch { /* no storage */ }
  return {};
}
// the saved dials as a ?dials= address part, for a worker
export const dialsQuery = (d = savedDials()) => (Object.keys(d).length ? 'dials=' + encodeURIComponent(JSON.stringify(d)) : '');
export function saveDials(d) {
  const keep = {};
  for (const x of DIALS) if (d[x.key] !== undefined && Math.abs(+d[x.key] - x.def) > 1e-9) keep[x.key] = +d[x.key];
  try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch { /* no storage */ }
  return keep;
}
// set the saved dials before the sim loads (only the ones that differ from the default)
export function applyDials(d = savedDials()) {
  for (const x of DIALS) if (d[x.key] !== undefined && Number.isFinite(+d[x.key])) globalThis[x.key] = +d[x.key];
  return d;
}
export const dialsChanged = (d = savedDials()) => Object.keys(d).length;
applyDials();
