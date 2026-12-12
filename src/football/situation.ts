// Words and rules about the game situation: the clock, down and distance, the spot, and which snaps are KEY PLAYS.
import type { GameState, LogEntry, Side } from './runtime';

export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
export const clockText = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.round(Math.max(0, s)) % 60).padStart(2, '0')}`;
export const quarterText = (q: number) => (q > 4 ? (q === 5 ? 'OT' : `${q - 4}OT`) : ['1st', '2nd', '3rd', '4th'][q - 1]);
export const ordinal = (d: number) => ['1st', '2nd', '3rd', '4th'][d - 1] || `${d}th`;
export function downText(down: number, togo: number, ballOn: number) {
  return `${ordinal(down)} & ${ballOn + togo >= 99.95 ? 'Goal' : Math.max(1, Math.round(togo))}`;
}
export function spotText(s: GameState, team: Side, ballOn: number) {
  const b = Math.round(ballOn);
  if (b === 50) return 'the 50';
  return b < 50 ? `${s.teams[team].abbr} ${Math.max(1, b)}` : `${s.teams[other(team)].abbr} ${Math.max(1, 100 - b)}`;
}

/** The five ways to play a game. */
export type PlayMode = 'callKey' | 'callAll' | 'watchKey' | 'watchAll' | 'sim';
/** (7 Oct, the phone tester: on a phone the modes were never explained - `tip` is the line a short screen has room for;
 *  and nothing said Watch key is the quicker way to watch) */
export const PLAY_MODES: { id: PlayMode; short: string; name: string; why: string; tip: string }[] = [
  // (8 Oct, round-4 tester: how long a game takes was never said - roughly, from the testers' clocks. Round 5 timed whole
  // games at Normal pace, nothing skipped: Watch key 13 min, Watch all 25, Call key 53 with 73 calls - each call plays out
  // on the field - and Call all about 3 minutes a game minute. The lines said 10, 20+, 10-15 and 30+)
  { id: 'callKey', short: 'Call key', name: 'Call key plays', why: 'You call 3rd and 4th downs, goal to go and the late game, and each call plays out on the field. The coach calls the rest. About 45-60 minutes; Fast between plays, Skip, or Sim from the Pause menu makes it quicker.', tip: 'You call the big downs; the coach the rest. 45-60 min.' },
  { id: 'callAll', short: 'Call all', name: 'Call every play', why: 'You call every snap on both sides of the ball, and every snap plays out on the field. Two to three hours for a whole game; switch to Call key or Sim from the Pause menu to finish sooner.', tip: 'You call every snap, on both sides. 2-3 hours.' },
  { id: 'watchKey', short: 'Watch key', name: 'Watch key plays', why: 'The coaches call it. You see the big moments and the big plays. About 15 minutes; Fast or Instant between them makes it quicker.', tip: 'The coaches call it; you see the big moments. ~15 min.' },
  { id: 'watchAll', short: 'Watch all', name: 'Watch every play', why: 'The coaches call it. Every snap plays out on the field (Watch key is the quicker way to watch; Next key play jumps ahead). 25 minutes or more.', tip: 'Every snap on the field. 25+ min.' },
  { id: 'sim', short: 'Sim', name: 'Sim the game', why: 'Straight to the final score and the box score. About 10 seconds.', tip: 'Straight to the final score. ~10 s.' },
];
export const userCalls = (m: PlayMode) => m === 'callKey' || m === 'callAll';

/** A key situation, judged before the snap: 3rd and 4th down, goal to go, the last two minutes of a half, a close
 *  fourth quarter, overtime. */
export function isKeySituation(s: GameState): boolean {
  if (s.ot || s.quarter > 4) return true;
  if (s.phase !== 'scrimmage') return false;
  if (s.down >= 3) return true;
  if (s.ballOn + s.togo >= 99.95) return true;
  if ((s.quarter === 2 || s.quarter === 4) && s.clock <= 120) return true;
  if (s.quarter === 4 && s.clock <= 300 && Math.abs(s.score.home - s.score.away) <= 8) return true;
  return false;
}
/** A big play, judged after it: a score, a turnover, a gain of 20 or more, a blocked or missed kick. */
export function isBigOutcome(entries: LogEntry[]): boolean {
  return entries.some((e) => e.kind === 'score' || e.kind === 'turnover' || (e.yards ?? 0) >= 20 || /block|safety|muff|onside/i.test(e.text));
}
