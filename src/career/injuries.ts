// INJURIES (6 Oct, the user: "we purposely avoided injuries up until now, but I think it's a must - no need to build
// depth in many cases otherwise"). In the game (engine.js) a man may be hurt on any snap and leave it; here he is out
// for games after it: the more snaps he plays the likelier (a running back or a linebacker takes more hits than a quarterback, a kicker almost none), about
// two injuries a team a game, 25 or so a season. Most are a week; some two or three, some a month or
// more; about one in ten ends his season. An injured player is out of the line-up (simTeams.ts) and does not practise
// (weekly.ts) until he is healed; everyone is healed by the next season.
import type { BoxScore } from '../season/box';
import type { CareerSave, CareerPlayer } from './types';
import { eventRng } from './rng';

export interface Injury { readonly weeks: number; readonly kind: string; readonly since: number }
/** Weeks out that mean the rest of the season. */
export const SEASON_ENDING = 99;
// (who gets hurt is the game's: engine.js INJ_PER_SNAP, by snaps and position - about two a team a game, 25 or so a
// season, three of them season-ending, about what real Power Four injury reports carry)
// what it is and how long it keeps him out (games missed): most a week, some longer, one in ten the season
const KINDS: readonly (readonly [number, readonly string[], number, number])[] = [
  [0.50, ['ankle sprain', 'hamstring', 'bruised ribs', 'shoulder', 'concussion', 'hip pointer', 'back spasms'], 1, 1],
  [0.25, ['high ankle sprain', 'hamstring strain', 'knee sprain', 'turf toe', 'concussion'], 2, 3],
  [0.15, ['MCL sprain', 'broken hand', 'high ankle sprain', 'groin', 'shoulder sprain'], 4, 6],
  [0.10, ['torn ACL', 'broken leg', 'Achilles', 'torn labrum', 'Lisfranc'], SEASON_ENDING, SEASON_ENDING],
];
export const injuryOf = (p: Pick<CareerPlayer, 'injury'> | undefined): Injury | null => (p?.injury && p.injury.weeks > 0 ? p.injury : null);
export const injuryText = (i: Injury) => (i.weeks >= SEASON_ENDING ? `out for the season (${i.kind})` : `out ${i.weeks} week${i.weeks === 1 ? '' : 's'} (${i.kind})`);

/** The injuries out of one game: the men the engine had leave it hurt (box.injuries), and how long each is out. */
export function rollInjuries(save: CareerSave, gameId: string, box: BoxScore, ids: { home: Record<string, string>; away: Record<string, string> }): CareerSave {
  let players: CareerSave['players'] | null = null;
  for (const hurt of box.injuries ?? []) {
    const id = ids[hurt.side]?.[hurt.name], p = id ? save.players[id] : undefined;
    if (!p || injuryOf(p)) continue;
    const rng = eventRng(save.careerSeed, save.year, gameId, id!, 'injury');
    let roll = rng.next(), band = KINDS[0]!;
    for (const k of KINDS) { if (roll < k[0]) { band = k; break; } roll -= k[0]; }
    const kind = band[1][Math.floor(rng.next() * band[1].length)]!, weeks = band[2] === band[3] ? band[2] : band[2] + Math.floor(rng.next() * (band[3] - band[2] + 1));
    players ??= { ...save.players };
    players[id!] = { ...p, injury: { weeks, kind, since: save.season.week } };
  }
  return players ? { ...save, players } : save;
}
/** A week goes by: every injury older than this week is a week closer to healed. */
export function healWeek(save: CareerSave, week: number): CareerSave {
  let players: CareerSave['players'] | null = null;
  for (const p of Object.values(save.players)) {
    const i = injuryOf(p); if (!i || i.since >= week || i.weeks >= SEASON_ENDING) continue;
    players ??= { ...save.players };
    players[p.id] = { ...p, injury: i.weeks <= 1 ? null : { ...i, weeks: i.weeks - 1 } };
  }
  return players ? { ...save, players } : save;
}
/** The offseason: everybody is healed. */
export function healAll(players: CareerSave['players']): CareerSave['players'] {
  const out = { ...players };
  for (const p of Object.values(out)) if (p.injury) out[p.id] = { ...p, injury: null };
  return out;
}
