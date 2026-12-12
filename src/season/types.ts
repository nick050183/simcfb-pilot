import type { PlayMode } from '../football/situation';
import type { Side } from '../football/runtime';
import type { ScheduledGame } from './schedule';

export type GameKind = 'REGULAR' | 'CONF_CHAMP' | 'QUARTERFINAL' | 'SEMIFINAL' | 'FINAL';
export type Phase = 'REGULAR' | 'CONF_CHAMP' | 'PLAYOFF' | 'DONE';
export interface Result { home: number; away: number; winner: string; ot: boolean }
export interface SeasonGame extends ScheduledGame { kind: GameKind; result: Result | null; userPlayed?: boolean }
export interface RankRow { team: string; rank: number; prev: number | null; w: number; l: number; score: number }
export interface Ranking { week: number; rows: RankRow[] }
/** Running season totals: each team's and each player's (by team and name). */
export interface SeasonLine { pos: string; g: number; s: Record<string, number> }
export interface TeamSeason { g: number; stats: Record<string, number>; players: Record<string, SeasonLine> }
export interface Settings { quarter: number; mode: PlayMode }
export interface Season {
  version: 1; slot: string; year: number; seed: number; user: string; created: number; saved: number;
  week: number; phase: Phase; games: SeasonGame[]; rankings: Ranking[]; totals: Record<string, TeamSeason>;
  settings: Settings; champion: string | null; confChamps: Record<string, string>;
}
export const WEEK_LABEL = (w: number) => (w <= 14 ? `Week ${w}` : w === 15 ? 'Championship week' : w === 16 ? 'Playoff quarterfinals' : w === 17 ? 'Playoff semifinals' : 'National championship');
export type { Side };
