// THE BRIDGE between key plays (9 Oct, the owner: "it looks like they just teleport in time"). In Call key / Watch key the
// snaps between the plays shown on the field are simmed, and the feed that shows them lives only as long as the pace waits
// for each line (a quarter second on Fast, nothing on Instant) and is gone the moment the next key play is up - so the
// scorebug, the clock and the ball were somewhere else when the next call came. This summarises what happened since the last
// key play, drive by drive, for GameScreen to show before the next one.
import type { Game, Side } from '../football/runtime';
import { clockText, downText, quarterText, spotText } from '../football/situation';

type State = Game['state'];

/** The game as of the end of the last key play shown. */
export interface BridgeMark<T> {
  n: number; drives: number; drive: unknown; dPlays: number; dYards: number;
  score: Record<Side, number>; quarter: number; clock: number; snap: T;
  /** Taken between a touchdown and its try (the score then is not one that stood). */
  pat?: boolean;
}
export interface BridgeLine { text: string; kind: 'score' | 'turnover' | ''; team: Side }
export interface Bridge<T> {
  lines: BridgeLine[]; more: number; old: T | null;
  title: string; score: string; was: string; from: string; to: string; now: string; secs: number;
}
/** The situation the next key play opens on. */
export interface BridgeNow { quarter: number; clock: number; score: Record<Side, number>; down: number; togo: number; ballOn: number; possession: Side; phase: string }

export const markOf = <T,>(s: State, snap: T): BridgeMark<T> => ({
  n: s.log.length, drives: s.drives.length, drive: s.drive, dPlays: s.drive?.plays ?? 0, dYards: s.drive?.yards ?? 0,
  score: { ...s.score }, quarter: s.quarter, clock: s.clock, snap, pat: s.phase === 'pat',
});

type Kind = BridgeLine['kind'];
/** The engine's drive results, in words. */
const RESULT: Record<string, [string, Kind]> = {
  TD: ['touchdown', 'score'], FG: ['field goal', 'score'], Safety: ['safety', 'score'], Score: ['score', 'score'],
  'Kick return TD': ['kickoff returned for a touchdown', 'score'], 'Punt return TD': ['punt returned for a touchdown', 'score'], 'INT (pick-six)': ['pick-six', 'score'],
  INT: ['interception', 'turnover'], Fumble: ['fumble', 'turnover'], Downs: ['turned it over on downs', 'turnover'],
  'Missed FG': ['missed field goal', 'turnover'], 'Blocked punt': ['blocked punt', 'turnover'], 'Blocked FG': ['blocked field goal', 'turnover'],
  Punt: ['punt', ''], 'End of half': ['end of the half', ''], 'End of game': ['end of the game', ''],
};

/** Seconds of game clock from one moment to another. */
function elapsed(len: number, q1: number, c1: number, q2: number, c2: number) {
  if (q2 < q1) return 0;
  return q1 === q2 ? Math.max(0, c1 - c2) : Math.max(0, c1 + (q2 - q1 - 1) * len + (len - c2));
}
const mmss = (sec: number) => clockText(Math.round(sec));
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** What happened since `mark`, or null when no snap has been played since (nothing to bridge). */
export function makeBridge<T>(s: State, mark: BridgeMark<T> | null, now: BridgeNow): Bridge<T> | null {
  const m = mark;
  const snaps = s.log.slice(m?.n ?? 0).filter((e) => e.playKind).length;
  if (!snaps) return null;
  const T = s.teams, len = s.quarterLen || 900;
  const q0 = m?.quarter ?? 1, c0 = m?.clock ?? len;
  const all: any[] = [...s.drives]; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (s.drive && !all.includes(s.drive)) all.push(s.drive);
  const at = m ? all.indexOf(m.drive) : -1;
  const startAt = !m ? 0 : at >= 0 ? at : m.drives;
  const rows: { team: Side; plays: number; yards: number; t: number; result: string | null; open: boolean }[] = [];
  for (let i = startAt; i < all.length; i++) {
    const d = all[i], same = !!m && d === m.drive, open = d === s.drive;
    const plays = d.plays - (same ? m!.dPlays : 0), yards = d.yards - (same ? m!.dYards : 0);
    const res = RESULT[d.result as string];
    if (plays <= 0 && !(res && res[1] === 'score')) continue;
    const [fq, fc] = same ? [q0, c0] : [d.q as number, d.clock as number];
    const endQ = open || d.endQ == null ? now.quarter : (d.endQ as number), endC = open || d.endClock == null ? now.clock : (d.endClock as number);
    rows.push({ team: d.team, plays, yards, t: elapsed(len, fq, fc, endQ, endC), result: d.result ?? null, open });
  }
  const lines: BridgeLine[] = rows.map((r) => {
    const abbr = T[r.team].abbr, res = r.result ? RESULT[r.result] ?? ([r.result.toLowerCase(), ''] as [string, Kind]) : null;
    if (r.plays <= 0) return { text: `${abbr}: ${res?.[0] ?? 'score'}`, kind: res?.[1] ?? '', team: r.team };
    const y = Math.round(r.yards), core = `${abbr}: ${plural(r.plays, 'play')}, ${y} yd${y === 1 ? '' : 's'}, ${mmss(r.t)}`;
    if (r.open && !r.result) return { text: `${core} so far`, kind: '', team: r.team };
    return { text: `${core} - ${res ? res[0][0]!.toUpperCase() + res[0].slice(1) : 'drive over'}`, kind: res?.[1] ?? '', team: r.team };
  });
  const keep = lines.slice(-4);
  const changed = (m?.score.home ?? 0) !== now.score.home || (m?.score.away ?? 0) !== now.score.away;
  const place = (q: number, c: number) => `${quarterText(q)}${q <= 4 ? ' ' + clockText(c) : ''}`;
  return {
    lines: keep, more: lines.length - keep.length, old: m?.snap ?? null,
    title: m ? 'Since the last key play' : 'Since the kickoff', score: `${T.away.abbr} ${now.score.away} - ${T.home.abbr} ${now.score.home}`, was: changed ? `was ${m?.score.away ?? 0}-${m?.score.home ?? 0}${m?.pat ? ' before the try' : ''}` : '',   // (9 Oct, the final tester: "(was 0-6)", a score that never stood)
    from: place(q0, c0), to: place(now.quarter, now.clock),
    now: now.phase === 'scrimmage' ? `${T[now.possession].abbr} ball · ${downText(now.down, now.togo, now.ballOn)} at ${spotText(s, now.possession, now.ballOn)}` : '',
    secs: elapsed(len, q0, c0, now.quarter, now.clock),
  };
}
