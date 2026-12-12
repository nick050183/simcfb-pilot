// A finished game as a compact record: the box score every game of the season keeps (the user's and the background
// ones alike). Built from the engine's state; what the final screen, the week's scores and the season's leaders read.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { GameState, Side } from '../football/runtime';

export interface PlayerLine {
  pos: string; snaps?: number; cmp: number; att: number; pyds: number; ptd: number; int: number; sk: number;
  car: number; ryds: number; rtd: number; rlong: number; tgt: number; rec: number; recyds: number; rectd: number; reclong: number;
  tkl: number; sacks: number; ints: number; fum: number; fgm?: number; fga?: number; xpm?: number; xpa?: number; fglong?: number;
}
export interface ScoringPlay { q: number; clock: number; team: Side; text: string; score: Record<Side, number> }
export interface BoxScore {
  id: string; home: string; away: string; score: Record<Side, number>; ot: boolean; quick: boolean;
  quarters: Record<Side, number[]>;
  stats: Record<Side, Record<string, number>>;
  players: Record<Side, Record<string, PlayerLine>>;
  scoring: ScoringPlay[];
  /** Who was hurt in the game and did not return (engine.js s.injuries). */
  injuries?: { side: Side; name: string; pos: string }[];
}
const TEAM_KEYS = ['points', 'firstDowns', 'plays', 'totalYds', 'rushAtt', 'rushYds', 'rushTD', 'passAtt', 'passCmp', 'passYds', 'passTD', 'intThrown', 'sacked', 'sackYds',
  'fumbles', 'fumblesLost', 'turnovers', 'thirdAtt', 'thirdConv', 'fourthAtt', 'fourthConv', 'redZone', 'redZoneTD', 'punts', 'puntYds', 'fgAtt', 'fgMade', 'fgLong',
  'xpAtt', 'xpMade', 'twoAtt', 'twoMade', 'top', 'drives', 'defTD', 'safeties', 'bigPlays', 'kickRetTD', 'puntRetTD'];

/** The log entries that make the scoring list, in order: every score, and (9 Oct, the final tester: a 49-47 game in the
 *  third overtime ended its Scoring at "OT 47-47 field goal") a two-point play of the overtime shootout, which is a try
 *  with no touchdown before it. Final.tsx finds each line's replay by the same list. */
export function scoringEntries(log: GameState['log']): number[] {
  const tied = new Set<number>(), out: number[] = [];
  log.forEach((e, i) => {
    if (e.kind === 'score') { out.push(i); if (/TOUCHDOWN/.test(e.text)) { const j = log.slice(i + 1, i + 3).findIndex((x) => x.kind === 'pat'); if (j >= 0) tied.add(i + 1 + j); } }
    else if (e.kind === 'pat' && !tied.has(i) && /Two-point try is GOOD/.test(e.text)) out.push(i);
  });
  return out;
}
export function boxScore(id: string, homeId: string, awayId: string, s: GameState, quick: boolean): BoxScore {
  const sides: Side[] = ['home', 'away'];
  const stats = {} as BoxScore['stats'], players = {} as BoxScore['players'];
  for (const x of sides) {
    stats[x] = {};
    for (const k of TEAM_KEYS) stats[x][k] = Math.round((s.stats[x] as any)[k] || 0);
    players[x] = {};
    for (const [name, p] of Object.entries(s.players[x] || {}) as [string, any][]) {
      const line: any = {};
      let any = false;
      for (const [k, v] of Object.entries(p as Record<string, unknown>)) { if (k === 'pos') continue; const n = Math.round(Number(v) || 0); if (n) { line[k] = n; any = true; } }
      if (any) players[x][name] = { pos: p.pos, ...line };
    }
  }
  return {
    id, home: homeId, away: awayId, score: { ...s.score }, ot: s.quarter > 4, quick,
    injuries: ((s as unknown as { injuries?: { side: Side; name: string; pos: string }[] }).injuries ?? []).map((x) => ({ side: x.side, name: x.name, pos: x.pos })),
    quarters: { home: s.quarterScores.home.map((v) => v || 0), away: s.quarterScores.away.map((v) => v || 0) },
    stats, players,
    // (7 Oct, the owner: a touchdown read 6-0 and the next score 13-0, as if the kick was missed and then appeared: the try
    // after it - the extra point or the two-point try - goes on the touchdown's line, with the score after it)
    scoring: scoringEntries(s.log).map((i) => {
      const e = s.log[i]!;
      if (e.kind === 'pat') return { q: e.q, clock: e.clock, team: (e.team || 'home') as Side, text: e.text.replace('Two-point try is GOOD', 'Overtime two-point play is GOOD'), score: { ...e.score } };
      const next = /TOUCHDOWN/.test(e.text) ? s.log.slice(i + 1, i + 3).find((x) => x.kind === 'pat') : undefined;
      const noScore = (t: string) => t.replace(/\s*[A-Z&]{2,5} \d+, [A-Z&]{2,5} \d+\.?\s*$/, '').replace(/\.\s*$/, '');
      return { q: e.q, clock: e.clock, team: (e.team || 'home') as Side, text: next ? `${noScore(e.text)}! (${noScore(next.text)})`.replace('!!', '!') : e.text, score: { ...(next ? next.score : e.score) } };
    }),
  };
}
export const line = (p: Partial<PlayerLine>, k: keyof PlayerLine) => (p[k] as number) || 0;
