// SimCFB: driving a career through time. The career's rules are the August career's (season.ts, practice.ts,
// progression.ts, recruiting.ts ...); this is the clock: a week of the season (practice, the games, the next week)
// and each step of the offseason, in the order the August Career screen ran them. Games are run outside (the page:
// the user's on the simulation, the rest on the quick sim in a worker; tests: the quick sim in node), handed in as a
// runner that takes matchups and returns box scores.
import type { BoxScore } from '../season/box';
import { createAiPortalOffers, createAiRecruitOffers } from './cpu/rosterAi';
import { runWeek } from './weekly';
import { beginNextOffseason, finalizeRosters, openSpringPortal, resolveRetention } from './progression';
import { portalRound } from './portal';
import { resolveSigningDay } from './recruiting';
import { advanceCompletedWeek, gamePhaseAllowed, recordGameBox } from './season';
import { acceptOocOffer, annualRivalsOf, oocOffers, oocSelectionLimit } from './schedulingMarket';
import { schedulePattern } from './schedule';
import { GUESTS } from './guests';
import { withNews } from './news';
import { logClass, logSeasonEnd } from './yearLog';
import { healWeek, rollInjuries } from './injuries';
import { simMatchup, type Prep, type SimTeam } from './simTeams';
import { hireCoach } from './state';
import { coachMarketScore, coachSalary, ensureCheapCoaches } from './coachMarket';
import type { CareerSave, SeasonGame } from './types';

/** The game's setting for the engine: a neutral site (title games, the playoff quarterfinals, semifinals and final), and who is in the Top 10. */
export interface Venue { neutral?: boolean; homeTop10?: boolean; awayTop10?: boolean; style?: { home: object; away: object } }
export interface GameJob { game: SeasonGame; home: SimTeam; away: SimTeam; prep: { home: Prep; away: Prep }; ids: { home: Record<string, string>; away: Record<string, string> }; venue: Venue }
/** Runs games and returns their box scores (box.id = game id), in any order. */
export type GameRunner = (jobs: GameJob[], onBox?: (box: BoxScore) => void) => Promise<BoxScore[]>;

/** Where a game has no home field: the neutral games of the regular season, the conference championships, and the
 *  playoff from the quarterfinals on (the twelve-team bracket marks those games neutral itself). The first round is on
 *  the higher seed's campus - and so were an old save's eight-team quarterfinals, which carry no neutral mark. */
export const isNeutralSite = (game: SeasonGame): boolean => !!game.neutral || game.gameType === 'CONFERENCE_CHAMPIONSHIP' || game.gameType === 'PLAYOFF_SEMIFINAL' || game.gameType === 'NATIONAL_CHAMPIONSHIP';
export const weekGames = (save: CareerSave, week = save.season.week) => save.season.schedule.filter((g) => g.week === week);
export const userGameThisWeek = (save: CareerSave) => weekGames(save).find((g) => g.homeTeamId === save.userTeamId || g.awayTeamId === save.userTeamId) ?? null;
export function jobFor(save: CareerSave, game: SeasonGame): GameJob {
  const m = simMatchup(save, game.homeTeamId, game.awayTeamId);
  const rows = save.season.rankings[save.season.rankings.length - 1]?.rows ?? [], top10 = (id: string) => (rows.find((r) => r.teamId === id)?.rank ?? 99) <= 10;
  const neutral = isNeutralSite(game);
  return { game, home: m.home.team, away: m.away.team, prep: m.prep, ids: m.ids, venue: { neutral, homeTop10: top10(game.homeTeamId), awayTop10: top10(game.awayTeamId), style: { home: save.programs[game.homeTeamId]?.strategy ?? {}, away: save.programs[game.awayTeamId]?.strategy ?? {} } } };
}
/** This week's practice, if it has not been run (the user's plan, or the staff's own choice). */
export function practiceIfNeeded(save: CareerSave): CareerSave {
  if ((save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF') && !save.practice.resolvedThisWeek) return runWeek(save);
  return save;
}
/** Puts a box score into the season (its job knows the name -> id maps). */
export function commitBox(save: CareerSave, job: GameJob, box: BoxScore): CareerSave {
  // (and who came out of it hurt)
  return rollInjuries(recordGameBox(save, job.game.id, box, job.ids), job.game.id, box, job.ids);
}
/** Plays every unresolved game of this week (except the ones in `skip`), commits them, and advances the week. */
export async function finishWeek(save: CareerSave, run: GameRunner, onBox?: (box: BoxScore, save: CareerSave) => void): Promise<CareerSave> {
  if (!gamePhaseAllowed(save)) throw new Error(`Not a game week (${save.phase})`);
  let s = practiceIfNeeded(save);
  const jobs = weekGames(s).filter((g) => !g.result).map((g) => jobFor(s, g));
  const byId = new Map(jobs.map((j) => [j.game.id, j]));
  const boxes = await run(jobs, (b) => { const j = byId.get(b.id); if (j) { s = commitBox(s, j, b); onBox?.(b, s); } });
  for (const b of boxes) { const j = byId.get(b.id); if (j && !s.season.schedule.find((g) => g.id === b.id)?.result) s = commitBox(s, j, b); }
  // (the week is over: the injuries from before it heal a week)
  return withNews(save, healWeek(advanceCompletedWeek(s), s.season.week));
}

// ------------------------------------------------------------------ the offseason, one step at a time
export const OFFSEASON_PHASES = ['SCHEDULE_SELECTION', 'RETENTION', 'PORTAL', 'HIGH_SCHOOL_RECRUITING', 'ROSTER_FINALIZATION', 'SPRING', 'SUMMER', 'PRESEASON'] as const;
/** Fills any empty staff seat with the best coach the budget allows (the August screen required a full staff). */
export function fillStaff(save: CareerSave): CareerSave {
  let s = save;
  for (const role of ['HC', 'OC', 'DC'] as const) {
    if (s.programs[s.userTeamId]!.staff[role]) continue;
    s = ensureCheapCoaches(s);
    // (the best coach for this seat - by the role's own price score - not by reputation: a defensive coach went to the OC seat)
    const pool = s.unemployedCoaches.filter((c) => role === 'HC' || c.backgroundRole === role || c.backgroundRole === (role === 'OC' ? 'OFFENSIVE' : 'DEFENSIVE')).sort((a, b) => coachMarketScore(role, b.ratings) - coachMarketScore(role, a.ratings));
    let hired = false;
    for (const c of pool) { try { s = hireCoach(s, c.id, role); hired = true; break; } catch { /* over budget: the next one */ } }
    // (nothing fits what is left: the cheapest coach for the job anyway - a seat is never left empty)
    if (!hired) { const cheapest = pool.slice().sort((a, b) => coachSalary(role, a.ratings) - coachSalary(role, b.ratings))[0]; if (cheapest) s = hireCoach(s, cheapest.id, role, true); }
  }
  return s;
}
/** The next offseason step with the staff's defaults: what "Continue" does when the user has nothing left to decide. */
/** The next offseason step (with the news of what it did: commitments, signings, the portal). */
export function offseasonStep(save: CareerSave): CareerSave { return withNews(save, offseasonStep0(save)); }
/** OFFSEASON DEVELOPMENT (6 Oct, the user: "get rid of spring practice... they develop all the time; one offseason
 *  report"): spring practice, summer workouts and preseason camp in one go - every week run by the staff's plan (or the
 *  user's standing one) - and a report of what each of the user's players became. */
export function runOffseasonDevelopment(save: CareerSave): CareerSave {
  const user = save.userTeamId, before = new Map(save.programs[user]!.roster.map((id) => [id, save.players[id]!.overall]));
  let s = save, guard = 0;
  while (['SPRING', 'SUMMER', 'PRESEASON'].includes(s.phase) && guard++ < 40) s = offseasonStep(s);
  const rows = s.programs[user]!.roster.map((id) => s.players[id]!).filter((p) => p && before.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, pos: p.position, cls: p.class, before: before.get(p.id)!, after: p.overall }));
  return { ...s, offseasonReport: { year: s.year, rows } };
}
function offseasonStep0(save: CareerSave): CareerSave {
  const s = fillStaff(save);
  switch (s.phase) {
    case 'SCHEDULE_SELECTION': {
      let n = s;
      // (the user's open dates the user left open: the staff fills them the way the program schedules - its real mix of
      // Power Four, Group of Five and FCS games - with the games it likes best of each kind, at home)
      const pattern = schedulePattern(n)[n.userTeamId]!, rivals = annualRivalsOf(n.userTeamId);
      const kindOf = (id: string) => (n.programs[id] ? 'p4' : GUESTS.get(id)?.subdivision === 'FCS' ? 'fcs' : 'fbs');
      for (let i = 0; i < 12; i++) {
        const offers = oocOffers(n), picked = n.season.nextSeasonOocSelections;
        if (picked.length >= oocSelectionLimit(n) || !offers.length) break;
        const have = { p4: 0, fbs: 0, fcs: 0 } as Record<string, number>;
        for (const id of [...rivals, ...picked]) have[kindOf(id)]++;
        const want = (['p4', 'fbs', 'fcs'] as const).find((k) => have[k]! < (pattern as unknown as Record<string, number>)[k]!) ?? 'fbs';
        const pick = offers.find((o) => kindOf(o.opponentId) === want) ?? offers[0]!;
        try { n = acceptOocOffer(n, pick.opponentId, pick.venue); } catch { break; }
      }
      return beginNextOffseason(logSeasonEnd(n));   // (8 Oct: the final ranking, for History - yearLog.ts)
    }
    case 'RETENTION': return resolveRetention(s);
    // (one round of bidding a step: every program makes or raises its offers, then the players with a clear best take it)
    case 'PORTAL': return portalRound(createAiPortalOffers(s));
    case 'HIGH_SCHOOL_RECRUITING': {
      const r = resolveSigningDay(createAiRecruitOffers(s), s.recruits.some((x) => x.signingStatus === 'SIGNED') ? 'LATE' : 'EARLY').save;
      // (after the late signing day the spring portal window opens)
      return r.phase === 'ROSTER_FINALIZATION' ? openSpringPortal(logClass(r)) : r;   // (and the class, for History)
    }
    case 'ROSTER_FINALIZATION': return finalizeRosters(s);
    case 'SPRING': case 'SUMMER': case 'PRESEASON': return runWeek(s);
    default: return s;
  }
}
export const isOffseason = (save: CareerSave) => (OFFSEASON_PHASES as readonly string[]).includes(save.phase);
