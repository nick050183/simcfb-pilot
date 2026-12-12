// One game on the 3D field. The engine (game/engine.js) runs downs, the clock, kicks and scoring and asks for the
// user's calls; how much of it is called and watched depends on the play mode:
//   call key / call all    the user calls the key snaps (or every snap); the coach calls the rest
//   watch key / watch all  the coaches call it; key situations and big plays (or every snap) play in 3D
//   sim                    straight to the final
// Snaps that are not shown go by in the ticker. The mode can be changed from the pause menu at any time.
// Simming, the plays come one at a time in the middle of the screen at the pace the user sets, and can be held. Any
// play of the game can be watched again from the play list (the Plays button, or the list while simming is held).
import { FullscreenButton } from '../ui/Install';
import { inGame } from '../ui/Update';
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { createField, setKits, type Field, type Football, type Game, type LogEntry, type Need, type Side } from '../football/runtime';
import { PLAY_MODES, clockText, downText, isBigOutcome, isKeySituation, other, quarterText, spotText, type PlayMode } from '../football/situation';
import { headline, mainEntry } from '../football/results';
import { Crest, isPhone, useOnBack } from '../ui/common';
import { openHelp } from '../ui/Help';
import type { GameConfig } from '../ui/QuickSetup';
import { Caller, type Decision } from './Caller';
import { Final, type Action } from './Final';
import { DriveChart, hudOf, type HudSnap } from './DriveChart';
import { makeBridge, markOf, type Bridge, type BridgeMark } from './bridge';
import './bridge.css';
import { boxScore } from '../season/box';
import { BoxView } from '../ui/BoxView';
import type { TeamData } from '../football/runtime';
import { reportError, track } from '../ui/stats';
import { notePlayed } from '../ui/feedbackInvite';

interface Banner { top: string; big: string; badge?: string; detail?: string; spot?: string; kind?: string }
interface Tick { n: number; text: string; big: boolean }
// simming: how long each play stays up (ms), and twice that for a score or a turnover
const SIM_PACE: [string, string, number][] = [['slow', 'Slow', 1600], ['normal', 'Normal', 800], ['fast', 'Fast', 250], ['instant', 'Instant', 0]];
type Ask = { need: Need; resolve: (d: Decision) => void };
// what the scorebug shows: frozen before a snap that is about to be shown, so the result is not given away
type Shown = Pick<Game['state'], 'score' | 'quarter' | 'clock' | 'down' | 'togo' | 'ballOn' | 'possession' | 'phase' | 'final'> & { timeouts: Record<Side, number>; kicking: Side | null; momentum: number };
const snapOf = (s: Game['state']): Shown => ({ score: { ...s.score }, quarter: s.quarter, clock: s.clock, down: s.down, togo: s.togo, ballOn: s.ballOn, possession: s.possession, phase: s.phase, final: s.final, timeouts: { ...s.timeouts }, kicking: (s as unknown as { kicking: Side | null }).kicking, momentum: (s as unknown as { momentum?: number }).momentum ?? 0 });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** onFinal: the game is over (once, before the final shows - the final waits for a promise it returns). actions: the final's buttons. onQuit: leave mid-game.
 *  kind: which part of the game it is, for the play stats (ui/stats.ts). */
let momentumSeq = 0;
export function GameScreen({ fb, cfg, onFinal, actions, onQuit, quitLabel = 'Quit', kind }: { fb: Football; cfg: GameConfig; onFinal?: (s: Game['state']) => void | Promise<unknown>; actions: Action[]; onQuit: () => void; quitLabel?: string; kind: 'quick' | 'career' | 'season' }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Field | null>(null);
  const game = useRef<Game | null>(null);
  const [, setTick] = useState(0);
  const redraw = () => setTick((t) => t + 1);
  const [mode, setModeState] = useState<PlayMode>(cfg.mode);
  const modeRef = useRef(mode);
  const setMode = (m: PlayMode) => { modeRef.current = m; setModeState(m); };
  const [loading, setLoading] = useState('Setting up the field');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [callbar, setCallbar] = useState<string | null>(null);
  const [ticker, setTicker] = useState<Tick[]>([]);
  const [simming, setSimming] = useState<number | null>(null);
  const [feed, setFeed] = useState<LogEntry[]>([]);
  // the drive chart and the feed's clock show the game as of the last play shown, never the live state a play ahead
  const [hud, setHud] = useState<HudSnap | null>(null);
  // (9 Oct, the owner: "it looks like they just teleport in time" - before the next key play, what happened since the last
  // one: the drives in between, the score and the clock, with the scorebug ticking over from where the last key play left it)
  const [bridge, setBridge] = useState<{ b: Bridge<Shown>; now: boolean } | null>(null);
  const bridgeMark = useRef<BridgeMark<Shown> | null>(null);
  const bridgeTap = useRef<(() => void) | null>(null);
  // (7 Oct, the phone tester: "Sim the game" - "Straight to the final score" - played the whole game out at Normal pace. A
  // game started in Sim starts at Instant; a pace picked during it is kept for the play-by-play modes as before)
  const [pace, setPaceState] = useState<string>(() => { if (cfg.mode === 'sim') return 'instant'; try { return localStorage.getItem('simcfb.simPace') || 'normal'; } catch { return 'normal'; } });
  const paceRef = useRef(pace);
  const setPace = (p: string) => { paceRef.current = p; setPaceState(p); try { localStorage.setItem('simcfb.simPace', p); } catch { /* no storage */ } };
  // held: the game waits (simming held, or the play list open); reviewing: a past play is on the field
  const [held, setHeld] = useState(false);
  const heldRef = useRef(false);
  const hold = (v: boolean) => { heldRef.current = v; setHeld(v); };
  const [plays, setPlays] = useState(false);
  const [stats, setStats] = useState(false);
  // (7 Oct, the second phone tester: Cam did nothing he could see while a call was up - its word went to the ticker,
  // which the caller hides. It says the camera's name under the buttons, over anything)
  const [camToast, setCamToast] = useState<string | null>(null);
  const camTimer = useRef(0);
  // (the momentum meter was explained only on a mouse's hover: a tap says what it is)
  const [momWhy, setMomWhy] = useState(false);
  useEffect(() => { if (!momWhy) return; const t = setTimeout(() => setMomWhy(false), 6000); return () => clearTimeout(t); }, [momWhy]);
  // (watching every play there was no quicker way than a Skip a snap: "Next key play" lets the snaps in between go by in
  // the feed, as Watch key shows them, until the next key situation or big play)
  // a play being shown in 3D, from its first banner to its result in the feed (the feed stays down all that time: between
  // the banner and the film, while the film loaded, it came up for a moment with the last play's clock)
  const [showing, setShowing] = useState(false);
  const [toKey, setToKeyState] = useState(false);
  const toKeyRef = useRef(false);
  const setToKey = (v: boolean) => { toKeyRef.current = v; setToKeyState(v); };
  useEffect(() => inGame(), []);   // (no new-release Reload over a live game - ui/Update.tsx)
  // (20 Oct: and a game played - the feedback invitation waits for one, ui/feedbackInvite.ts)
  useEffect(() => { track('game_started', { mode: cfg.mode, kind }); notePlayed(); }, []);
  // (the Plays and Stats panels hold the game, and give it back as it was: running, or held by the sim's Hold)
  const heldBefore = useRef(false);
  const openPanel = (open: (v: boolean) => void) => { if (!plays && !stats) heldBefore.current = heldRef.current; open(true); hold(true); };
  const closePanel = (close: (v: boolean) => void) => { close(false); hold(heldBefore.current); };
  const [reviewing, setReviewing] = useState(false);
  const lastMomentum = useRef(0);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [final, setFinal] = useState(false);
  const [filmOn, setFilmOn] = useState(false);
  const filmDone = useRef<(() => void) | null>(null);
  // a play watched again: the replay controls run its clock (play, pause, speed, scrub) and it stays up until Done
  const replayRun = useRef<ReplayRun | null>(null);
  const [replayUp, setReplayUp] = useState(false);
  const skip = useRef(false);
  const playStats = useRef(new Map<string, { n: number; yds: number }>());
  const USER = cfg.side;
  const S = game.current?.state;
  const frozen = useRef<Shown | null>(null);
  const H: Shown | undefined = frozen.current || (S && snapOf(S));

  // ------------------------------------------------------------ the field and the frame loop
  useEffect(() => {
    let raf = 0, last = 0, dead = false;
    const g: Game = fb.Engine.createGame(USER === 'home' ? cfg.mine : cfg.theirs, USER === 'home' ? cfg.theirs : cfg.mine, cfg.seed,
      { user: USER, quarter: 900, accel: 0, ...(cfg.prep ? { prep: cfg.prep } : {}), ...(cfg.style ? { style: { [USER]: cfg.style } } : {}), ...(cfg.venue || {}) });
    game.current = g; redraw();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - (last || now)) / 1000)); last = now;
      tick(dt);
    };
    // (tests drive frames by hand when the page is not being drawn: window.simcfbDebug.tick(dt))
    const debug = { tick: (dt: number) => tick(dt), game: () => game.current, field: () => field.current };
    (window as unknown as { simcfbDebug: unknown }).simcfbDebug = debug;
    const tick = (dt: number) => {
      const f = field.current; if (!f || pausedRef.current || lostRef.current) return;
      // (13 Oct: one throw in a frame never stops the game. Safari throws from the next shader it is asked to compile once the
      // WebGL context is lost, before the 'lost' event comes: that pauses the 3D view. Anything else is reported once, and if
      // it keeps on, the 3D view is paused the same way so the play on the field can end)
      try { frame(f, dt); frameErrors.current = 0; } catch (e) {
        if (f.lost || ++frameErrors.current >= 30) lose3d(f.lost ? 'lost' : 'errors');
        else if (frameErrors.current === 1) { console.error(e); reportError(e, 'frame'); }
      }
    };
    const frame = (f: Field, dt: number) => {
      if (filmDone.current) {
        // (a replay: its clock is the controls', and at the end it holds the last picture until Done)
        const rv = replayRun.current, fl = filmOf(f);
        if (rv && fl) {
          fl.rate = 0;
          if (rv.playing) { fl.t = Math.min(rv.end, fl.t + dt * rv.speed); if (fl.t >= rv.end - 1e-6) rv.playing = false; }
          f.frame(dt);
          return;
        }
        const r = f.frame(skip.current ? 0.5 : dt);
        if (r && (r.done || skip.current || r.post > (r.s?.outcome?.kind === 'TOUCHDOWN' ? 2.2 : 1.4))) { const d = filmDone.current; filmDone.current = null; d(); }
      } else if (f.snap || f.film) f.frame(dt);
    };
    (async () => {
      try {
        const f = await startField(canvas.current!);
        if (!f || dead) return;
        raf = requestAnimationFrame(loop);
        setLoading('');
        await run(g);
      } catch (e) { console.error(e); setLoading('The field did not load: ' + ((e as Error)?.message || e)); }
    })();
    return () => {
      dead = true; cancelAnimationFrame(raf); stopped.current = true; filmDone.current?.();
      // (13 Oct: the 3D view goes with the screen - its renderer, pictures and WebGL context - not when the page closes)
      dropField();
      const w = window as unknown as { simcfbDebug?: unknown };
      if (w.simcfbDebug === debug) delete w.simcfbDebug;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const stopped = useRef(false);

  // ------------------------------------------------------------ the 3D view lost, and built again
  // (a player report: "crashing at the end of the 1st quarter". A phone that runs short of graphics memory takes
  // the page's WebGL context away. The game goes on - the scorebug, the calls, the clock and the feed - and the field says
  // so, small, until a tap builds a new one on a new canvas, from the next play on)
  const [lost3d, setLost3d] = useState<'' | 'paused' | 'reloading'>('');
  const lostRef = useRef(false);
  const frameErrors = useRef(0);
  const [canvasGen, setCanvasGen] = useState(0);
  async function startField(cv: HTMLCanvasElement): Promise<Field | null> {
    const f = await createField(cv, isPhone());
    if (stopped.current) { f.dispose(); return null; }
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (field.current === f) lose3d('event'); });
    f.on = () => {};
    field.current = f;
    return f;
  }
  function dropField() {
    const f = field.current; field.current = null;
    try { f?.dispose(); } catch (e) { console.error(e); }
  }
  function lose3d(why: string) {
    if (lostRef.current) return;
    lostRef.current = true; frameErrors.current = 0; setLost3d('paused');
    track('field_lost', { why, kind });
    const d = filmDone.current; filmDone.current = null; d?.();          // (the play on the field ends here; the game goes on)
  }
  function reload3d() {
    if (!lostRef.current || lost3d === 'reloading') return;
    dropField(); setLost3d('reloading'); setCanvasGen((n) => n + 1);   // (a lost canvas cannot be drawn on again: a new one)
  }
  useEffect(() => {
    if (!canvasGen) return;
    (async () => {
      try {
        const f = await startField(canvas.current!);
        if (!f) return;
        lostRef.current = false; setLost3d('');
      } catch (e) { console.error(e); reportError(e, 'field-reload'); setLost3d('paused'); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasGen]);

  // ------------------------------------------------------------ the game, one decision at a time
  async function run(g: Game) {
    const s = g.state;
    while (!stopped.current) {
      while ((pausedRef.current || heldRef.current) && !stopped.current) await wait(120);
      redraw();
      const nd = g.need();
      if (nd.type === 'final') { setSimming(null); track('game_finished', { mode: modeRef.current, started_as: cfg.mode, kind, won: s.score[USER] > s.score[other(USER)] }); try { await onFinal?.(s); } catch (e) { console.error(e); } setFinal(true); return; }
      const m = modeRef.current, key = isKeySituation(s);
      // (the try after a touchdown is always the user's call when the user calls plays: kick it, or go for two)
      const usersCall = nd.type !== 'auto' && (m === 'callAll' || (m === 'callKey' && (key || nd.type === 'pat')));
      let input: Decision = {};
      // (the snaps since the last key play, summarised: Call key and Watch key, and Watch all while it skips to the next key play)
      const bridgeOn = (m === 'callKey' || m === 'watchKey' || (m === 'watchAll' && toKeyRef.current));
      const pre = bridgeOn ? makeBridge(s, bridgeMark.current, snapOf(s)) : null;
      if (usersCall) {
        if (pre) await showBridge(pre);
        if (stopped.current) return;
        input = await new Promise<Decision>((resolve) => setAsk({ need: nd, resolve }));
        setAsk(null);
        if (stopped.current) return;
        if (input.timeout) { if (g.timeout()) toastTick(`Timeout, ${s.teams[USER].abbr}. ${s.timeouts[USER]} left.`); continue; }
        if (input.toMode) { setMode(input.toMode); continue; }
        // (9 Oct, the owner: kneeled at the end of the half, could not just let the clock run, and they threw a TD - Run out the
        // clock plays the kneels and the clock itself, down after down, until the half or the game is over)
        if (input.runOut) {
          const at = s.log.length;
          frozen.current = snapOf(s);
          if (g.runOut()) {
            toastTick(`${s.teams[USER].abbr} run out the clock.`);
            await present(s.log.slice(at), key, true, null);
            bridgeMark.current = markOf(s, snapOf(s));
          }
          frozen.current = null;
          continue;
        }
      }
      const from = s.log.length;
      frozen.current = snapOf(s);
      g.step(input.input || {});
      const entries = s.log.slice(from);
      if (usersCall && input.playId) {
        const e = entries.find((x) => x.playKind && x.playKind !== 'kick');
        if (e) { const st = playStats.current.get(input.playId) || { n: 0, yds: 0 }; st.n++; st.yds += Math.round(e.yards || 0); playStats.current.set(input.playId, st); }
      }
      const wasShown = await present(entries, key, usersCall, pre);
      frozen.current = null;
      if (wasShown || usersCall) bridgeMark.current = markOf(s, snapOf(s));
    }
  }
  const lateGame = (s: Game['state']) => s.quarter >= 4 && s.clock <= 300;

  async function present(entries: LogEntry[], key: boolean, usersCall: boolean, pre: Bridge<Shown> | null): Promise<boolean> {
    const m = modeRef.current, s = game.current!.state;
    if (m === 'sim') {
      setSimming(Math.min(1, ((s.quarter - 1) * s.quarterLen + (s.quarterLen - s.clock)) / (4 * s.quarterLen)));
      await feedPlays(entries);
      return false;
    }
    setSimming(null);
    const filmE = entries.find((e) => e.film);
    const kick = filmE?.playKind === 'kick';
    const fgTry = kick && /Field goal/.test(filmE?.call || '');
    // (a punt is not a key play, even on the 4th down the user decided: it plays in 3D only when every snap does, or
    // when something happens on it - a block, a muff, a long return)
    const punt = kick && /punt/i.test(filmE?.call || '');
    const show = !!filmE && (m === 'callAll' || (m === 'watchAll' && !toKeyRef.current) || (!punt && (usersCall || (key && (!kick || fgTry)))) || isBigOutcome(entries));
    if (show && toKeyRef.current) setToKey(false);                  // (the key play is here: every snap again)
    if (!show) {
      // (the plays between the ones shown in 3D come up the way simming shows them: in the middle, one at a time, at the
      // pace the user set, and they can be held)
      await feedPlays(entries);
      return false;
    }
    if (pre && !usersCall) await showBridge(pre);
    setShowing(true);
    // before the snap: whose ball and the down and distance
    if (filmE.before && filmE.before.down) {
      const mine = filmE.team === USER;
      // (the scorebug's clock at the snap, as the banner says it: it showed 14:01 over "1st 13:37" - the run-off before it)
      if (frozen.current && filmE.before.q === frozen.current.quarter) frozen.current = { ...frozen.current, clock: filmE.before.clock };
      setBanner({ top: mine ? 'Your ball' : `${s.teams[filmE.team as Side]?.abbr} ball`, big: downText(filmE.before.down, filmE.before.togo!, filmE.before.ballOn!), detail: `${filmE.before.spot} · ${quarterText(filmE.before.q)} ${clockText(filmE.before.clock)}` });
      await wait(900); setBanner(null);
    }
    await playFilm(filmE);
    const main = mainEntry(entries)!;
    const h = headline(main);
    frozen.current = null;
    // (9 Oct: the film is the same simulation that decided the yards, but the 3D runner can finish a yard past, or well short of,
    // the official spot - he falls forward after the whistle, or is driven back after the furthest point he reached. So the
    // result says where the ball is spotted and what the down is: the spot is the truth, the film is the picture of it)
    const spotted = main.kind === 'play' && ['run', 'catch', 'scramble', 'sack', 'inc'].includes(main.playKind || '') && main.ctx?.down > 0
      ? `Ball spotted at ${spotText(s, main.ctx.pos, main.ctx.ballOn)} · ${downText(main.ctx.down, main.ctx.togo, main.ctx.ballOn)}` : undefined;
    setBanner({ top: main.team ? s.teams[main.team].abbr : '', big: h.big, badge: h.badge, detail: main.text, spot: spotted, kind: h.kind });
    await wait(h.kind === 'score' ? 2300 : 1700);
    setBanner(null);
    const shown = entries.filter(feedWorthy);
    for (const e of entries) momentumTick(e, false);
    setHud(hudOf(s));
    if (shown.length) setFeed((f) => [...shown.slice().reverse(), ...f].slice(0, 400));
    setShowing(false);
    return true;
  }
  // The bridge: the scorebug first as the last key play left it, then (a moment later) as the next one opens, with what
  // happened in between on the panel. Moves on by itself at the pace the user set, or on a tap.
  const BRIDGE_MS: Record<string, number> = { slow: 5400, normal: 3600, fast: 2200, instant: 1400 };
  async function showBridge(b: Bridge<Shown>) {
    const keep = frozen.current, now = keep || snapOf(game.current!.state);
    let tapped = false;
    const tapWait = (ms: number) => new Promise<void>((res) => { const t = window.setTimeout(res, ms); bridgeTap.current = () => { tapped = true; window.clearTimeout(t); res(); }; });
    const ms = (BRIDGE_MS[paceRef.current] ?? 3600) + 350 * Math.max(0, b.lines.length - 2);
    if (b.old) frozen.current = b.old;
    setBridge({ b, now: false });
    await tapWait(b.old ? Math.min(900, ms * 0.25) : 0);
    if (!tapped && !stopped.current) { frozen.current = now; setBridge({ b, now: true }); await tapWait(ms); }
    while ((pausedRef.current || heldRef.current) && !stopped.current) await wait(120);
    bridgeTap.current = null; frozen.current = keep; setBridge(null);
  }
  // plays into the feed in the middle, then wait as long as the pace says (a score or a turnover twice as long)
  async function feedPlays(entries: LogEntry[]) {
    const s = game.current!.state, shown = entries.filter(feedWorthy);
    for (const e of entries) momentumTick(e, false);
    const ms = SIM_PACE.find((p) => p[0] === paceRef.current)?.[2] ?? 800;
    // (7 Oct, the second phone tester: the scorebug said 2nd & 10 at 13:32 over a feed at 3rd & 12, 13:09 - the chart and
    // the feed's clock move on as the play is drawn, and the scorebug goes with them: one clock, one down on the screen)
    frozen.current = null;
    setHud(hudOf(s));
    if (!ms) { frozen.current = null; if (shown.length) setFeed((f) => [...shown.slice().reverse(), ...f].slice(0, 400)); if (s.log.length % 3 === 0) await wait(0); return; }
    if (!shown.length) { frozen.current = null; return; }
    // (the play runs on the chart, then the result is written: half a second, or half the pace if that is quicker)
    const draw = Math.min(450, ms * 0.5);
    await wait(draw);
    frozen.current = null;                                          // (the scoreboard catches up as the line is written)
    setFeed((f) => [...shown.slice().reverse(), ...f].slice(0, 400));
    await wait(Math.max(0, (shown.some((e) => e.kind === 'score' || e.kind === 'turnover') ? ms * 2 : ms) - draw));
  }
  async function playFilm(e: LogEntry, review = false) {
    const film = e.film; if (!field.current || !film || lostRef.current) return;
    let data;
    try {
      data = film.kick ? await fb.film.oracleKickData(film.seed, film.kick)
        : await fb.film.oracleData(film.seed, { play: film.play, defense: film.defense, ratings: film.ratings, tech: film.tech, commit: film.commit, spy: film.spy, backSpy: film.backSpy, scramble: film.scramble, line: film.line, goal: film.goal, togo: film.togo, down: film.down });
    } catch (err) { console.error(err); return; }
    // (the field may have been lost, or built again, while the film was made)
    const f = field.current;
    if (stopped.current || !f || lostRef.current) return;
    // the uniforms: the side with the ball (on a kick, the receiving side) and the other, home in colour, visitors in white
    const st = game.current!.state, pre = frozen.current || snapOf(st);
    // (a kick's film says which side kicked; older films go by the play's team, which is the returning side on a return TD)
    const kicking = (film as { kicking?: Side }).kicking;
    // (an older film has no `kicking`: a kickoff is logged under the receiving side, and so is a return or a blocked kick
    // taken back for a score; everything else under the kicking side)
    const logReceiver = film.kick?.kind === 'kickoff' || (e.kind === 'score' && /RETURN|BLOCKED/i.test(e.text || ''));
    const kicker = film.kick ? (kicking ?? (review ? (logReceiver && e.team ? other(e.team as Side) : (e.team as Side)) : film.kick.kind === 'kickoff' ? pre.kicking || pre.possession : pre.possession)) : null;
    const offSide: Side = kicker ? other(kicker) : review && e.team ? (e.team as Side) : pre.possession;
    const kitOf = (x: Side) => { const t = st.teams[x]; return { primary: t.colors.primary, secondary: t.colors.secondary, home: x === 'home', mark: t.school[0] }; };
    try { await setKits(kitOf(offSide), kitOf(other(offSide))); } catch (err) { console.error(err); }
    // the end zones: at home both are the home school's; at a neutral site each school has the end zone it defends, so
    // the team with the ball is coming from its own and going at the other's
    const ez = (x: Side) => { const t = st.teams[x]; return { name: t.school.toUpperCase(), primary: t.colors.primary, secondary: t.colors.secondary }; };
    const neutral = !!(cfg.venue as { neutral?: boolean } | undefined)?.neutral;
    try { f.setEndZones?.(neutral ? { ahead: ez(other(offSide)), behind: ez(offSide) } : { ahead: ez('home'), behind: ez('home') }); } catch (err) { console.error(err); }
    const off = e.team ? game.current!.state.teams[e.team].abbr : '';
    const [o, d] = (e.call || '').split(' vs ');
    setCallbar(film.kick ? `<b>${e.call || 'Special teams'}</b>` : `${off}: <b>${o || ''}</b>${d ? ` · defence: ${d}` : ''}`);
    skip.current = false; setFilmOn(true);
    f.playFilm(data);
    const fl = review ? filmOf(f) : null;
    if (fl) {
      // the timeline: the whole play, from the line-up to a few seconds after the whistle
      const whistle = REPLAY_PRE + (fl.data?.duration || 0);
      replayRun.current = { end: Math.max(0.5, Math.min(fl.replay.duration, whistle + (fl.data?.outcome?.kind === 'TOUCHDOWN' ? 3.4 : 2.6))), snap: REPLAY_PRE, whistle, playing: true, speed: loadPref('replaySpeed', 1, (v) => REPLAY_SPEEDS.includes(+v) ? +v : null), cam: loadPref('replayCam', 'game', (v) => REPLAY_CAMS.some((c) => c.id === v) ? v : null) };
      replayView(f, replayRun.current.cam);
      setReplayUp(true);
    }
    // (lost while the kits went on: the play is not drawn, and nothing would ever end it)
    if (!lostRef.current) await new Promise<void>((res) => { filmDone.current = res; });
    if (fl) { replayRun.current = null; camOf(f)?.view?.(null); setReplayUp(false); }
    setFilmOn(false); setCallbar(null);
  }
  function addTick(e: LogEntry, show = true) {
    if (!show || !e.text) return;
    if (['toss', 'decision'].includes(e.kind) && !/punt|field goal|go for/i.test(e.text)) return;
    setTicker((t) => [{ n: e.n, text: e.text, big: e.kind === 'score' || e.kind === 'turnover' }, ...t].slice(0, 8));
    momentumTick(e, true);
  }
  // the momentum meter has a voice: when it changes hands for real, say so (each line its own key: two in one millisecond
  // repeated a React key ~76 times a sim)
  function momentumTick(e: LogEntry, toTicker: boolean) {
    const m = (e as unknown as { momentum?: number }).momentum; if (m == null) return;
    const was = lastMomentum.current; lastMomentum.current = m;
    const st = game.current?.state; if (!st) return;
    if (Math.abs(m) >= 20 && (Math.sign(m) !== Math.sign(was) || Math.abs(was) < 20)) {
      const t = st.teams[m > 0 ? 'home' : 'away'].abbr, text = `Momentum: ${t}`;
      if (toTicker) toastTick(text); else setFeed((f) => [{ n: -(Date.now() * 100 + (momentumSeq = (momentumSeq + 1) % 100)), text, kind: 'momentum' } as unknown as LogEntry, ...f].slice(0, 400));
    }
  }
  const feedWorthy = (e: LogEntry) => !!e.text && !(['toss', 'decision'].includes(e.kind) && !/punt|field goal|go for/i.test(e.text));
  // watch a play again (from the play list): the field shows it, then the list comes back
  async function review(e: LogEntry, fromList = plays) {
    if (!e.film) return;
    const wasHeld = heldRef.current; hold(true);
    // (overnight 7 Oct: pressed while a play was still on the field, Replay did nothing - finish that one first)
    for (let i = 0; i < 5 && filmDone.current; i++) { const d = filmDone.current; filmDone.current = null; d(); await new Promise((r) => setTimeout(r, 60)); }
    setPlays(false); setReviewing(true);
    const shown = frozen.current; frozen.current = null;
    await playFilm(e, true);
    frozen.current = shown; setReviewing(false);
    if (fromList) setPlays(true); else hold(wasHeld);
  }
  const toastTick = (text: string) => setTicker((t) => [{ n: Date.now(), text, big: false }, ...t].slice(0, 8));
  const pause = (v: boolean) => { pausedRef.current = v; setPaused(v); };
  // (8 Oct, round-2 tester: Back left the page in the middle of a game - it pauses; Back again resumes, the Pause menu has Quit)
  useOnBack(() => { pause(true); return true; });
  // (8 Oct, round-4 tester: Esc did nothing in a live game - it opens the Pause menu. A popup's Esc closes the popup, the
  // replay's ends the replay - both say so with preventDefault - and the play list's Esc closes it)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || pausedRef.current || document.querySelector('.overlay, .final')) return;
      e.preventDefault();
      if (plays) closePanel(setPlays); else if (!final) pause(true);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  });

  // ------------------------------------------------------------ the picture
  const scorebug = S && H && (
    <div className={'scorebug' + (bridge?.now ? ' flash' : '')}>
      {(['away', 'home'] as Side[]).map((side, i) => {
        const t = S.teams[side];
        const tm = (
          <div className="tm" key={side + 'n'} style={{ background: `linear-gradient(${i ? 270 : 90}deg, color-mix(in srgb, ${t.colors.primary} 92%, #000), color-mix(in srgb, ${t.colors.primary} 45%, transparent))`, flexDirection: i ? 'row-reverse' : 'row' }}>
            <Crest team={t} size="sm" />
            <div className="nm" style={{ alignItems: i ? 'flex-end' : 'flex-start' }}>
              <span>{t.abbr}{side === USER ? <span className="dim you" style={{ fontWeight: 500, fontSize: 'max(.75rem, var(--fs-min))' }}> · you</span> : ''}</span>
              <span className="to">{[0, 1, 2].map((k) => <i key={k} className={k < H.timeouts[side] ? '' : 'u'} />)}</span>
            </div>
            {H.possession === side && H.phase === 'scrimmage' && !H.final && <span className="ball" />}
          </div>
        );
        const pts = <div className="pts" key={side + 'p'}>{H.score[side]}</div>;
        return i ? [pts, tm] : [tm, pts];
      }).flatMap((x, i) => (i === 0 ? [...x, <div className="clk" key="c">{H.final ? 'Final' : <>{quarterText(H.quarter)} <em>{H.quarter > 4 ? '' : clockText(H.clock)}</em></>}</div>] : x))}
      {H.phase === 'scrimmage' && !H.final && <div className="dd">{downText(H.down, H.togo, H.ballOn)} · {spotText(S, H.possession, H.ballOn)}</div>}
    </div>
  );
  const mom = H?.momentum ?? 0;   // (frozen with the scorebug: it moves when the play is over, not as it starts)
  const momLead: Side | null = Math.abs(mom) < 8 ? null : mom > 0 ? 'home' : 'away';
  const momentum = S && H && !final && !ask && (
    <div className={'momentum' + (momWhy ? ' open' : '')} role="button" title="Momentum: big plays, scores and stops swing it; it fades on its own" onClick={() => setMomWhy((v) => !v)}>
      <span className="ab">{S.teams.away.abbr}</span>
      <div className="track">
        <i className="mid" />
        <i className="fill" style={mom >= 0 ? { left: '50%', width: `${Math.min(50, mom / 2)}%`, background: S.teams.home.colors.primary } : { right: '50%', width: `${Math.min(50, -mom / 2)}%`, background: S.teams.away.colors.primary }} />
      </div>
      <span className="ab">{S.teams.home.abbr}</span>
      <span className="lbl">{momLead ? <>Momentum <b>{S.teams[momLead].abbr}</b></> : 'Momentum even'} <i className="q">?</i></span>
      {momWhy && <span className="why">The team with momentum plays a little better. Big plays, scores and stops swing it, and it fades on its own.</span>}
    </div>
  );
  const modeName = PLAY_MODES.find((m) => m.id === mode)!.name;
  const lastFilm = S ? [...S.log].reverse().find((e) => e.film) ?? null : null;
  // the feed in the middle: while simming, and between the plays shown in 3D (never over a call, a film or a banner)
  const feedUp = !final && !plays && !reviewing && !ask && !filmOn && !banner && !showing && !loading && !bridge && (simming !== null || (feed.length > 0 && mode !== 'callAll' && (mode !== 'watchAll' || toKey)));

  const playList = S && (
    <div className="playlist">
      {[...S.log].reverse().filter((e) => feedWorthy(e) && e.kind !== 'period').map((e) => (
        <div key={e.n} className={'pl' + (e.kind === 'score' || e.kind === 'turnover' ? ' big' : '')}>
          <span className="when">{quarterText(e.q)} {e.q <= 4 ? clockText(e.clock) : ''}</span>
          <span className="txt">{e.text}</span>
          {e.film ? <button className="btn mini wide-btn replay" onClick={() => review(e, true)}>▶ Replay</button> : <span />}
        </div>))}
    </div>
  );

  return (
    <div className="game">
      <canvas key={canvasGen} ref={canvas} className="field" style={lost3d ? { visibility: 'hidden' } : undefined} />
      <div className="hud">
        {lost3d && <button className="fieldlost" onClick={reload3d} disabled={lost3d === 'reloading'}>{lost3d === 'reloading' ? 'Reloading the 3D view…' : '3D view paused — tap to reload it'}</button>}
        {scorebug}
        {momentum}
        <div className="modechip"><span className="dim">Mode</span> {modeName}</div>
        <div className="hudbtns">
          {!replayUp && <button onClick={() => { if (!field.current) return; setCamToast('Camera: ' + field.current.camera.next()); clearTimeout(camTimer.current); camTimer.current = window.setTimeout(() => setCamToast(null), 1800); }}><span className="lg">Camera</span><span className="sm">Cam</span></button>}
          {/* (7 Oct, the owner: the replays and the stats at any point - calling plays too, where All plays was hidden and
              there was no way back to the play just run) */}
          {lastFilm && !reviewing && !filmOn && <button onClick={() => review(lastFilm, false)} title="Watch the last play again" aria-label="Watch the last play again">▶<span className="md"> Last</span><span className="lg"> play</span></button>}
          {!reviewing && <button onClick={() => openPanel(setPlays)} title="Every play of the game: watch any of them again"><span className="lg">All plays ▶</span><span className="sm">Plays</span></button>}
          {!reviewing && <button data-refocus="main" onClick={() => openPanel(setStats)}>Stats</button>}
          {/* (7 Oct, the desk tester: two "Menu"s - this one pauses, the career's leaves to the title) */}
          <FullscreenButton />
          <button data-refocus="main" onClick={() => pause(true)} aria-label="Pause">Pause</button>
        </div>
        {!ask && !final && !filmOn && !banner && ticker.length > 0 && !feedUp && (
          <div className="ticker">{ticker.slice(0, 6).map((t) => <div key={t.n + t.text}>{t.big ? <b>{t.text}</b> : t.text}</div>)}</div>
        )}
        {callbar && !replayUp && <div className="callbar" dangerouslySetInnerHTML={{ __html: callbar }} />}
        {camToast && !replayUp && <div className="camtoast">{camToast}</div>}
        {filmOn && !replayUp && (
          <div className="skiprow">
            {mode === 'watchAll' && !reviewing && <button className="btn" onClick={() => { setToKey(true); skip.current = true; }} title="Let the snaps in between go by in the feed, up to the next key situation or big play">Next key play</button>}
            <button className="btn skip" onClick={() => { skip.current = true; }}>Skip</button>
          </div>)}
        {replayUp && <ReplayControls field={field} run={replayRun} canvas={canvas} callbar={callbar} paused={paused}
          onClose={() => { const d = filmDone.current; filmDone.current = null; d?.(); }} />}
        {banner && (
          <div className={'banner ' + (banner.kind || '')}>
            {banner.top && <div className="top">{banner.top}</div>}
            <div className="big">{banner.big}</div>
            {banner.badge && <div className="pill green" style={{ display: 'inline-block', margin: '.1rem 0 .3rem' }}>{banner.badge}</div>}
            {banner.detail && <div className="detail">{banner.detail}</div>}
            {banner.spot && <div className="detail spot">{banner.spot}</div>}
          </div>
        )}
        {bridge && !plays && !reviewing && (
          <div className="panel bridge" role="button" aria-label="Continue" onClick={() => bridgeTap.current?.()}>
            <div className="bhead"><b>{bridge.b.title}</b><span className="dim">{bridge.b.from} → {bridge.b.to}</span></div>
            <div className="bscore"><b>{bridge.b.score}</b>{bridge.b.was && <span className="dim"> ({bridge.b.was})</span>}</div>
            {bridge.b.more > 0 && <div className="dim bmore">and {bridge.b.more} earlier drive{bridge.b.more === 1 ? '' : 's'}</div>}
            {bridge.b.lines.map((l, i) => <div key={i} className={'bline' + (l.kind ? ' ' + l.kind : '')}>{l.text}</div>)}
            {bridge.b.now && <div className="bnow"><span className="dim">Now</span> {bridge.b.now}</div>}
            <div className="bgo">Tap to continue</div>
          </div>
        )}
        {feedUp && (
          <div className="panel simfeed">
            <div className="head">
              <div><b>{simming !== null ? 'Simulating' : 'Between key plays'}</b> <span className="dim">{(() => { const c = hud ?? (S && hudOf(S)); return c ? `${quarterText(c.quarter)} ${c.quarter <= 4 ? clockText(c.clock) : ''}` : ''; })()}</span></div>
              <div className="seg">{SIM_PACE.map(([k, n]) => <button key={k} className={pace === k ? 'on' : ''} onClick={() => setPace(k)}>{n}</button>)}</div>
              <button className={'btn pausebtn' + (held ? ' primary' : '')} onClick={() => hold(!held)} aria-label={held ? 'Resume' : 'Pause'}>{held ? '▶ Resume' : '⏸ Pause'}</button>
            </div>
            {simming !== null && <div className="bar"><div style={{ width: `${Math.round(simming * 100)}%` }} /></div>}
            {S && <DriveChart s={S} hud={hud ?? hudOf(S)} neutral={!!(cfg.venue as { neutral?: boolean } | undefined)?.neutral} />}
            <div className="feed scroll">{feed.map((e, i) => (
              <div key={e.n + (e.text || '')} className={'fe' + (i === 0 ? ' now' : '') + (e.kind === 'score' || e.kind === 'turnover' ? ' big' : '') + ((e.kind as string) === 'momentum' ? ' mo' : '')}>
                {e.q ? <span className="when">{quarterText(e.q)} {e.q <= 4 ? clockText(e.clock) : ''}</span> : <span className="when" />}
                <span className="txt">{e.text}</span>
                {e.film ? <button className="btn mini wide-btn replay" onClick={() => review(e, false)} title="Pause and watch this play">▶ Replay</button> : <span />}
              </div>))}
            </div>
            <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginTop: '.4rem' }}>{held ? 'Paused. ' : ''}<b>▶ Replay</b> any play to watch it on the field; <b>All plays ▶</b> (top right) has every play of the game.</div>
          </div>
        )}
        {stats && S && (
          <div className="final" onClick={() => closePanel(setStats)}>
            <div onClick={(e) => e.stopPropagation()} style={{ height: '100%' }}>
              <BoxView box={boxScore('live', S.teams.home.id, S.teams.away.id, S, false)} home={S.teams.home as TeamData} away={S.teams.away as TeamData} user={USER}
                head={`${quarterText((H ?? S).quarter)} ${(H ?? S).quarter <= 4 ? clockText((H ?? S).clock) : ''}`}
                actions={<button className="btn primary wide" onClick={() => closePanel(setStats)}>Back to the game</button>} />
            </div>
          </div>
        )}
        {plays && S && (
          <div className="panel playsbox">
            <div className="head"><b>Every play</b><span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>▶ Replay any of them on the field</span>
              <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => closePanel(setPlays)}>{final ? 'Back to the final' : 'Back to the game'}</button></div>
            {playList}
          </div>
        )}
        {loading && <div className="panel simming"><div>{loading}…</div></div>}
      </div>
      {ask && S && (
        // (out of sight, not gone, while a replay or the play list is up: the call being made keeps its picks)
        <div style={{ display: reviewing || plays ? 'none' : undefined }}>
          <Caller fb={fb} g={game.current!} need={ask.need} user={USER} playStats={playStats.current}
            onDecide={(d) => ask.resolve(d)} />
        </div>
      )}
      {final && S && !reviewing && !plays && <Final s={S} user={USER} actions={actions} onReplay={(e) => review(e, false)} onAllPlays={() => openPanel(setPlays)} />}
      {paused && S && (
        <div className="overlay" onClick={() => pause(false)}>
          <div className="panel" onClick={(e) => e.stopPropagation()}>
            <h3 className="cap">Paused</h3>
            <button className="btn primary" onClick={() => pause(false)}>Resume</button>
            <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', marginTop: '.3rem' }}>How you play it</div>
            <div className="seg">{PLAY_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => { setMode(m.id); if (ask && m.id !== 'callAll' && m.id !== 'callKey') ask.resolve({}); }}>{m.short}</button>)}</div>
            <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', minHeight: '2.4em' }}>{PLAY_MODES.find((m) => m.id === mode)!.why}</div>
            {/* (8 Oct, round-2 tester: Cancel on "Leave this game?" closed the Pause menu and the game ran on - it stays paused;
                leaving takes the game away anyway) */}
            <button className="btn" onClick={() => openHelp('games')}>How to play</button>
            <button className="btn" onClick={() => onQuit()}>{quitLabel}</button>
          </div>
        </div>
      )}
    </div>
  );
}
export { other };

// ------------------------------------------------------------ the replay controls
// A play watched again stays on the field until Done: a timeline over the whole play (drag to any moment; the snap and
// the whistle are marked on it), play/pause, restart, a frame back or forward, the speed, and the camera: a few set
// angles (the field's own game cameras, game-camera.js, in a replay view that is never saved over the game camera), and
// any angle between them by dragging the field (wheel or pinch to zoom).
// Keys: space play/pause, left/right a frame (shift: ten), Home restart, Esc done.
interface ReplayRun { end: number; snap: number; whistle: number; playing: boolean; speed: number; cam: string }
interface FilmRun { t: number; rate: number; data?: { duration?: number; outcome?: { kind?: string } }; replay: { duration: number } }
interface ReplayCam {
  view?(v: { key?: string; reverse?: boolean } | null): void; orbit?(dyaw: number, dpitch: number): void; zoomBy?(f: number): void; reset?(): void;
  readonly replayView?: { yaw: number; pitch: number; zoom: number } | null;
}
const REPLAY_PRE = 1.15;            // (a film starts this long before the snap: live-field.js / motion.js)
const REPLAY_FRAME = 1 / 30;
const REPLAY_SPEEDS = [0.25, 0.5, 1, 2];
const SPEED_NAMES: Record<number, string> = { 0.25: '¼×', 0.5: '½×', 1: '1×', 2: '2×' };
const REPLAY_CAMS: { id: string; name: string; title: string; key?: string; reverse?: boolean }[] = [
  { id: 'game', name: 'Game', title: 'Your game camera (the Camera button)' },
  { id: 'side', name: 'Sideline', title: 'The TV camera, high on the sideline', key: 'broadcast' },
  { id: 'off', name: 'Behind O', title: 'From the end zone behind the offense', key: 'wide' },
  { id: 'def', name: 'Behind D', title: 'From behind the defense, looking at the quarterback', key: 'wide', reverse: true },
  { id: 'all22', name: 'All-22', title: 'High overhead: all 22 players', key: 'all22' },
  { id: 'ball', name: 'Follow ball', title: 'In close on the ball', key: 'zoom' },
];
const filmOf = (f: Field | null | undefined) => (f?.film as FilmRun | null | undefined) || null;
const camOf = (f: Field | null | undefined) => f?.camera as unknown as ReplayCam | undefined;
function replayView(f: Field | null, id: string) {
  const c = REPLAY_CAMS.find((x) => x.id === id) || REPLAY_CAMS[0];
  camOf(f)?.view?.({ key: c.key, reverse: c.reverse });
}
function loadPref<T>(k: string, d: T, ok: (v: string) => T | null): T {
  try { const v = localStorage.getItem('simcfb.' + k); const r = v == null ? null : ok(v); return r ?? d; } catch { return d; }
}
function savePref(k: string, v: string | number) { try { localStorage.setItem('simcfb.' + k, String(v)); } catch { /* no storage */ } }

function ReplayControls({ field, run, canvas, callbar, paused, onClose }: {
  field: MutableRefObject<Field | null>; run: MutableRefObject<ReplayRun | null>; canvas: RefObject<HTMLCanvasElement>;
  callbar: string | null; paused: boolean; onClose: () => void;
}) {
  const [, setN] = useState(0);
  const bump = () => setN((n) => n + 1);
  // (8 Oct, the owner: "on mobile ... should have option to hide the control panel - it takes up a large chunk of the screen".
  // Hidden, a small strip keeps play/pause, Controls and Done; the choice is remembered for the next replay)
  const [hidden, setHiddenState] = useState(() => loadPref('replayHidden', false, (v) => (v === '1' ? true : v === '0' ? false : null)));
  const setHidden = (h: boolean) => { setHiddenState(h); savePref('replayHidden', h ? '1' : '0'); };
  const shown = useRef({ t: -1, playing: false, moved: false });
  const scrubResume = useRef(false);
  // what the controls show follows the film (the game's frame loop runs it), redrawn only when something changed
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const r = run.current, fl = filmOf(field.current); if (!r || !fl) return;
      const v = camOf(field.current)?.replayView;
      const moved = !!v && (Math.abs(v.yaw) > 1e-3 || Math.abs(v.pitch) > 1e-3 || Math.abs(v.zoom - 1) > 1e-3);
      const t = Math.round(fl.t * 100) / 100, s = shown.current;
      if (t !== s.t || r.playing !== s.playing || moved !== s.moved) { shown.current = { t, playing: r.playing, moved }; bump(); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [field, run]);

  const seek = (t: number) => {
    const r = run.current, fl = filmOf(field.current); if (!r || !fl) return;
    fl.t = Math.max(0, Math.min(r.end, t));
    camOf(field.current)?.reset?.();            // (a cut: the picture is that moment, framed, at once)
  };
  const toggle = () => {
    const r = run.current, fl = filmOf(field.current); if (!r || !fl) return;
    if (r.playing) r.playing = false;
    else { if (fl.t >= r.end - 1e-3) seek(0); r.playing = true; }
    bump();
  };
  const restart = () => { const r = run.current; if (!r) return; seek(0); r.playing = true; bump(); };
  const step = (frames: number) => {
    const r = run.current, fl = filmOf(field.current); if (!r || !fl) return;
    r.playing = false; seek(fl.t + frames * REPLAY_FRAME); bump();
  };
  const setSpeed = (x: number) => { const r = run.current; if (!r) return; r.speed = x; savePref('replaySpeed', x); bump(); };
  const setCam = (id: string) => { const r = run.current; if (!r) return; r.cam = id; savePref('replayCam', id); replayView(field.current, id); bump(); };

  // the keys
  const keys = useRef({ toggle, restart, step, onClose });
  keys.current = { toggle, restart, step, onClose };
  useEffect(() => {
    if (paused) return;
    const down = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) k.toggle(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); k.step(e.shiftKey ? -10 : -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); k.step(e.shiftKey ? 10 : 1); }
      else if (e.key === 'Home') { e.preventDefault(); k.restart(); }
      else if (e.key === 'Escape') { e.preventDefault(); k.onClose(); }
    };
    // (a focused button would also take the space as a click, on its key-up)
    const up = (e: KeyboardEvent) => { if (e.key === ' ' || e.code === 'Space') e.preventDefault(); };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
  }, [paused]);

  // the camera by hand: drag the field to swing round the play, wheel or pinch to come in or go out
  useEffect(() => {
    const el = canvas.current; if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const gap = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    const downP = (e: PointerEvent) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = pts.size === 2 ? gap() : 0; };
    const moveP = (e: PointerEvent) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const cam = camOf(field.current);
      if (pts.size === 1) cam?.orbit?.(-(e.clientX - p.x) * 0.008, (e.clientY - p.y) * 0.005);
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) { const g = gap(); if (pinch > 0 && g > 0) cam?.zoomBy?.(pinch / g); pinch = g; }
    };
    const upP = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = pts.size === 2 ? gap() : 0; };
    const wheel = (e: WheelEvent) => { camOf(field.current)?.zoomBy?.(Math.exp(e.deltaY * 0.001)); };
    el.classList.add('replaying');
    el.addEventListener('pointerdown', downP); el.addEventListener('pointermove', moveP);
    el.addEventListener('pointerup', upP); el.addEventListener('pointercancel', upP);
    el.addEventListener('wheel', wheel, { passive: true });
    return () => {
      el.classList.remove('replaying');
      el.removeEventListener('pointerdown', downP); el.removeEventListener('pointermove', moveP);
      el.removeEventListener('pointerup', upP); el.removeEventListener('pointercancel', upP);
      el.removeEventListener('wheel', wheel);
    };
  }, [canvas, field]);

  const r = run.current, fl = filmOf(field.current);
  if (!r || !fl) return null;
  const t = Math.min(r.end, fl.t), at = (x: number) => `calc(var(--rp-thumb) / 2 + (100% - var(--rp-thumb)) * ${Math.max(0, Math.min(1, x / r.end))})`;
  const phase = t < r.snap ? 'Before the snap' : t <= r.whistle ? `+${(t - r.snap).toFixed(2)} s after the snap` : 'After the whistle';
  if (hidden) return (
    <div className="replaymini" onPointerDown={(e) => e.stopPropagation()}>
      <span className="rp-tag">Replay</span>
      <button className="rp-b rp-play" onClick={toggle} title="Play / pause (space)" aria-label={r.playing ? 'Pause' : 'Play'}>{r.playing ? '❚❚' : '▶'}</button>
      <button className="rp-b" onClick={() => setHidden(false)} title="Show the replay controls">Controls ▴</button>
      <button className="btn primary rp-done" onClick={onClose} title="Back to the game (Esc)">Done</button>
    </div>
  );
  return (
    <div className="replaydock" onPointerDown={(e) => e.stopPropagation()}>
      <div className="rp-top">
        <span className="rp-tag">Replay</span>
        {callbar && <span className="rp-call" dangerouslySetInnerHTML={{ __html: callbar }} />}
        <span className="rp-phase dim">{phase}</span>
        <button className="rp-b rp-hide" onClick={() => setHidden(true)} title="Hide the controls to see more of the field">Hide ▾</button>
      </div>
      <div className="rp-row">
        <button className="rp-b" onClick={restart} title="Restart (Home)" aria-label="Restart">⏮</button>
        <button className="rp-b" onClick={() => step(-1)} title="A frame back (left arrow; shift: ten)" aria-label="A frame back">‹</button>
        <button className="rp-b rp-play" onClick={toggle} title="Play / pause (space)" aria-label={r.playing ? 'Pause' : 'Play'}>{r.playing ? '❚❚' : '▶'}</button>
        <button className="rp-b" onClick={() => step(1)} title="A frame forward (right arrow; shift: ten)" aria-label="A frame forward">›</button>
        <span className="rp-time num">{t.toFixed(2)}</span>
        <div className="rp-track">
          <input type="range" min={0} max={r.end} step={0.01} value={t} aria-label="Timeline"
            onPointerDown={() => { const x = run.current; if (x) { scrubResume.current = x.playing; x.playing = false; } }}
            onPointerUp={() => { const x = run.current; if (x && scrubResume.current) { x.playing = true; scrubResume.current = false; bump(); } }}
            onPointerCancel={() => { scrubResume.current = false; }}
            onChange={(e) => { seek(+e.currentTarget.value); bump(); }} />
          {/* (7 Oct, the second phone tester: the two marks were never explained - they say what they are) */}
          <i className="rp-mark" style={{ left: at(r.snap) }} title="The snap"><b>Snap</b></i>
          <i className="rp-mark wh" style={{ left: at(r.whistle) }} title="The whistle"><b>Whistle</b></i>
        </div>
        <span className="rp-time num dim">{r.end.toFixed(2)} s</span>
      </div>
      <div className="rp-row">
        <div className="seg rp-seg" title="Speed">{REPLAY_SPEEDS.map((x) => <button key={x} className={r.speed === x ? 'on' : ''} onClick={() => setSpeed(x)}>{SPEED_NAMES[x]}</button>)}</div>
        <div className="seg rp-seg rp-cams">{REPLAY_CAMS.map((c) => <button key={c.id} className={r.cam === c.id ? 'on' : ''} title={c.title} onClick={() => setCam(c.id)}>{c.name}</button>)}</div>
        {shown.current.moved ? <button className="rp-b rp-reset" onClick={() => setCam(r.cam)} title="Back to the set angle">Reset view</button>
          : <span className="rp-hint dim"><span className="lg">Drag the field to turn the camera · wheel or pinch to zoom</span><span className="sm">Drag to turn · pinch to zoom</span></span>}
        <button className="btn primary rp-done" onClick={onClose} title="Back to the game (Esc)">Done</button>
      </div>
    </div>
  );
}
