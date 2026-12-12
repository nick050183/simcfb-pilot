// SimCFB: a game's stats in the career's own shape (the August career's PlayerGameStats / TeamGameStats, which the
// season totals, the leaders and practice read), made from a SimCFB box score. The game engine names players; the
// career knows them by id, so a box score comes with each side's name -> player id map (simTeams.ts makes it).
import type { BoxScore } from '../season/box';

export interface PlayerGameStats {
  readonly playerId: string;
  /** Snaps on the field from scrimmage (the engine's depth chart: who was on for each play). */
  snaps: number;
  passAttempts: number; completions: number; passingYards: number; passingTouchdowns: number; interceptionsThrown: number;
  rushingAttempts: number; rushingYards: number; rushingTouchdowns: number;
  targets: number; receptions: number; receivingYards: number; receivingTouchdowns: number;
  tackles: number; sacks: number; interceptions: number; forcedFumbles: number;
  fieldGoalsAttempted: number; fieldGoalsMade: number; extraPointsAttempted: number; extraPointsMade: number;
  punts: number; puntYards: number; kickReturns: number; kickReturnYards: number; puntReturns: number; puntReturnYards: number;
}
export interface TeamGameStats {
  offensivePlays: number; firstDowns: number; totalYards: number; rushingAttempts: number; rushingYards: number; rushingTouchdowns: number;
  passAttempts: number; completions: number; passingYards: number; passingTouchdowns: number; interceptionsThrown: number; sacksAllowed: number;
  turnovers: number; defensiveSacks: number; takeaways: number; safeties: number; safetiesAllowed: number; punts: number; puntYards: number;
  fieldGoalsAttempted: number; fieldGoalsMade: number; kickReturns: number; kickReturnYards: number; puntReturns: number; puntReturnYards: number;
}
export type SideIds = Readonly<Record<'home' | 'away', Readonly<Record<string, string>>>>;

const zeroPlayer = (playerId: string): PlayerGameStats => ({ playerId, snaps: 0, passAttempts: 0, completions: 0, passingYards: 0, passingTouchdowns: 0, interceptionsThrown: 0,
  rushingAttempts: 0, rushingYards: 0, rushingTouchdowns: 0, targets: 0, receptions: 0, receivingYards: 0, receivingTouchdowns: 0, tackles: 0, sacks: 0, interceptions: 0,
  forcedFumbles: 0, fieldGoalsAttempted: 0, fieldGoalsMade: 0, extraPointsAttempted: 0, extraPointsMade: 0, punts: 0, puntYards: 0, kickReturns: 0, kickReturnYards: 0, puntReturns: 0, puntReturnYards: 0 });

/** The box score's teams and players, as the career keeps them. Players the map does not know are left out. */
export function careerStatsFromBox(box: BoxScore, ids: SideIds) {
  const team = (x: 'home' | 'away'): TeamGameStats => {
    const s = box.stats[x], o = box.stats[x === 'home' ? 'away' : 'home'], n = (v?: number) => v || 0;
    return { offensivePlays: n(s.plays), firstDowns: n(s.firstDowns), totalYards: n(s.totalYds), rushingAttempts: n(s.rushAtt), rushingYards: n(s.rushYds), rushingTouchdowns: n(s.rushTD),
      passAttempts: n(s.passAtt), completions: n(s.passCmp), passingYards: n(s.passYds), passingTouchdowns: n(s.passTD), interceptionsThrown: n(s.intThrown), sacksAllowed: n(s.sacked),
      turnovers: n(s.turnovers), defensiveSacks: n(o.sacked), takeaways: n(o.turnovers), safeties: n(s.safeties), safetiesAllowed: n(o.safeties), punts: n(s.punts), puntYards: n(s.puntYds),
      fieldGoalsAttempted: n(s.fgAtt), fieldGoalsMade: n(s.fgMade), kickReturns: 0, kickReturnYards: 0, puntReturns: 0, puntReturnYards: 0 };
  };
  const players = (x: 'home' | 'away') => {
    const out: Record<string, PlayerGameStats> = {};
    for (const [name, p] of Object.entries(box.players[x] || {})) {
      const id = ids[x][name]; if (!id) continue;
      const n = (v?: number) => v || 0;
      out[id] = { ...zeroPlayer(id), snaps: n((p as { snaps?: number }).snaps), passAttempts: n(p.att), completions: n(p.cmp), passingYards: n(p.pyds), passingTouchdowns: n(p.ptd), interceptionsThrown: n(p.int),
        rushingAttempts: n(p.car), rushingYards: n(p.ryds), rushingTouchdowns: n(p.rtd), targets: n(p.tgt), receptions: n(p.rec), receivingYards: n(p.recyds), receivingTouchdowns: n(p.rectd),
        tackles: n(p.tkl), sacks: n(p.sacks), interceptions: n(p.ints), fieldGoalsAttempted: n(p.fga), fieldGoalsMade: n(p.fgm), extraPointsAttempted: n(p.xpa), extraPointsMade: n(p.xpm) };
    }
    return out;
  };
  return { teams: { home: team('home'), away: team('away') }, players: { home: players('home'), away: players('away') } };
}
