// SCHEDULING: next season's non-conference games, chosen after the season (the SCHEDULE_SELECTION phase). The
// conference sets its own games and the annual rivals are on every year; the user fills the open dates (schedule.ts
// openOocDates) with any school outside the conference - Power Four, Group of Five or FCS - at home, away, or at a
// neutral site. Each choice is a trade:
//   MONEY      what the game adds to next year's NIL budget: a big name is a big gate and a television window; a small
//              school is a cheque you write. An away game is a guarantee paid to you, a neutral-site kickoff the
//              biggest of all (season.ts oocPayout).
//   THE PLAYOFF what a win does for the playoff case: beating a good team lifts the strength of schedule the poll reads
//              (rankingMetrics); beating an FCS team does almost nothing.
//   THE RISK   the chance of losing it - higher away and at a neutral site than at home.
// Dates left open are filled by the staff (run.ts offseasonStep) with the games it likes best.
import { scoreActions, type DecisionRule } from './shared/decision/engine';
import { oocPayout, projectedPower, type OocVenue } from './season';
import { GUESTS, guestClout, guestPower } from './guests';
import { ANNUAL_RIVALS, openOocDates } from './schedule';
import { seasonClout } from './progression';
import type { CareerSave, TeamId } from './types';

export interface OocOffer {
  readonly opponentId: string;
  /** Power Four, Group of Five or FCS. */
  readonly kind: 'P4' | 'FBS' | 'FCS';
  readonly difficulty: number;
  /** The venues it can be played at (a small school only comes to you). */
  readonly venues: readonly OocVenue[];
  /** What the game adds to next season's budget, by venue. */
  readonly payouts: Readonly<Partial<Record<OocVenue, number>>>;
  /** The user's chance of winning it, by venue. */
  readonly wins: Readonly<Partial<Record<OocVenue, number>>>;
  /** What a win does for the playoff case, 0 (nothing) to 5. */
  readonly playoffValue: number;
  /** Where it finished last season (null: unranked or not a Power Four team). */
  readonly lastRank: number | null;
  readonly aiScore: number;
  // (the staff's pick: its venue and the numbers there)
  readonly venue: OocVenue; readonly payout: number; readonly winProbability: number;
  readonly risk: 'LOWER' | 'MODERATE' | 'HIGH' | 'VERY HIGH';
}

/** What a game against a school outside the Power Four is worth (the gate less its guarantee: not much). */
export function guestPayout(opponentId: string, venue: OocVenue = 'HOME'): number { const g = GUESTS.get(opponentId); if (!g) return 0; return oocPayout(Math.max(1, guestPower(opponentId) - 25), guestClout(g), venue); }
const difficultyOf = (save: CareerSave, id: string): number => (save.programs[id] ? projectedPower(save, id, save.season.previousFinalRanking[id] ?? null) : Math.max(1, guestPower(id) - 25));
const cloutOf = (save: CareerSave, id: string): number => save.programs[id]?.clout ?? guestClout(GUESTS.get(id)!);
/** What one opponent is worth to this program at a venue. */
export function oocOfferPayout(save: CareerSave, opponentId: string, venue: OocVenue): number {
  if (GUESTS.has(opponentId)) return guestPayout(opponentId, venue);
  const opponent = save.programs[opponentId]; if (!opponent) throw new Error(`Unknown program ${opponentId}`);
  return oocPayout(difficultyOf(save, opponentId), opponent.clout, venue);
}
interface Context { readonly save: CareerSave; readonly opponentId: string; readonly difficulty: number; readonly payout: number; readonly winProbability: number }
const RULES: readonly DecisionRule<Context, string>[] = [
  { id: 'payout-need', applies: () => true, adjustments: (c) => [{ action: c.opponentId, delta: (c.payout / 100_000) * (1 - cloutOf(c.save, c.opponentId) / 140), reason: 'payout relative to resources' }] },
  { id: 'competitive-fit', applies: () => true, adjustments: (c) => [{ action: c.opponentId, delta: 20 - Math.abs(c.winProbability - 0.58) * 35, reason: 'competitive schedule fit' }] },
];
/** The program's annual non-conference rivals: they are on the schedule every year, not picked. */
export const annualRivalsOf = (id: string): string[] => ANNUAL_RIVALS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
/** The user's open non-conference dates next year (twelve less the conference games and the annual rivals). */
export function oocSelectionLimit(save: CareerSave): number { return openOocDates(save); }
const venueOf = (save: CareerSave, id: string): OocVenue => save.season.nextSeasonOocVenues?.[id] ?? 'HOME';

/** Every school the user could schedule, with what each would pay and risk at each venue. */
export function oocOffers(save: CareerSave): readonly OocOffer[] {
  const user = save.programs[save.userTeamId]!, userPower = projectedPower(save, user.id, save.season.previousFinalRanking[user.id] ?? null);
  const taken = new Set([...annualRivalsOf(user.id), ...save.season.nextSeasonOocSelections, user.id]);
  const programs = Object.values(save.programs).filter((c) => !taken.has(c.id) && (c.conference !== user.conference || user.conference === 'Independent')).map((c) => c.id);
  const guests = [...GUESTS.values()].filter((g) => !taken.has(g.id)).map((g) => g.id);
  const last = save.season.rankings[save.season.rankings.length - 1]?.rows ?? [];
  return [...programs, ...guests].map((id): OocOffer => {
    const p4 = !!save.programs[id], difficulty = difficultyOf(save, id);
    // (who will play where - 6 Oct: every program agreed to anything, Alabama, Georgia and Texas at neutral sites with Wake
    // Forest in one year. A program comes to your place only if your pull is within ten of its own (a home-and-home a big
    // brand would sign); neutral-site games are between established programs (72+) within fifteen of each other; and
    // anybody will have you at its place, paying the visitor's guarantee. A school outside the Power Four only comes to you.)
    const mine = user.clout, theirs = p4 ? save.programs[id]!.clout : 0;
    const venues: OocVenue[] = !p4 ? ['HOME'] : (['AWAY', ...(mine >= theirs - 10 ? ['HOME'] : []), ...(mine >= 72 && theirs >= 72 && Math.abs(mine - theirs) <= 15 ? ['NEUTRAL'] : [])] as OocVenue[]);
    // (the home field is worth about four points of win chance either way)
    const base = p4 ? 1 / (1 + Math.exp(-(userPower - difficulty) / 10)) : Math.min(0.99, 1 / (1 + Math.exp(-(userPower - guestPower(id)) / 4)));
    const wins = Object.fromEntries(venues.map((v) => [v, Math.max(0.01, Math.min(0.99, base + (v === 'HOME' ? 0.04 : v === 'AWAY' ? -0.04 : 0)))]));
    const payouts = Object.fromEntries(venues.map((v) => [v, oocOfferPayout(save, id, v)]));
    const playoffValue = !p4 ? (GUESTS.get(id)!.subdivision === 'FCS' ? 0 : difficulty >= 55 ? 2 : 1) : difficulty >= 85 ? 5 : difficulty >= 79 ? 4 : difficulty >= 72 ? 3 : 2;
    const venue: OocVenue = venues.includes('HOME') ? 'HOME' : venues[0]!, winProbability = wins[venue]!, payout = payouts[venue]!;
    const scored = scoreActions({ save, opponentId: id, difficulty, payout, winProbability }, [id], () => 50, RULES)[0]!;
    const kind = p4 ? 'P4' : GUESTS.get(id)!.subdivision;
    return { opponentId: id, kind, difficulty, venues, payouts, wins, playoffValue, lastRank: last.find((r) => r.teamId === id)?.rank ?? null, aiScore: scored.finalScore,
      venue, payout, winProbability, risk: winProbability < 0.35 ? 'VERY HIGH' : winProbability < 0.55 ? 'HIGH' : winProbability < 0.8 ? 'MODERATE' : 'LOWER' };
  }).sort((a, b) => b.aiScore - a.aiScore || a.opponentId.localeCompare(b.opponentId));
}
/** What next season's non-conference games add to the budget: the rivals at home, the picks at their venues. */
function scheduleBonus(save: CareerSave, picks: readonly TeamId[], venues: Readonly<Record<TeamId, OocVenue>>): number {
  return annualRivalsOf(save.userTeamId).reduce((sum, id) => sum + oocOfferPayout(save, id, 'HOME'), 0) + picks.reduce((sum, id) => sum + oocOfferPayout(save, id, venues[id] ?? 'HOME'), 0);
}
/** Where an annual rival is played next year, as the schedule will have it (schedule.ts): Notre Dame-Navy at a neutral
 *  site, a small school at your place, and otherwise the home side swaps from this year's game. */
function rivalVenue(save: CareerSave, id: TeamId): OocVenue {
  const user = save.userTeamId;
  if (id === 'navy' || user === 'navy') return 'NEUTRAL';
  if (!save.programs[id]) return 'HOME';
  const last = save.season.schedule.find((g) => (!g.gameType || g.gameType === 'REGULAR') && ((g.homeTeamId === user && g.awayTeamId === id) || (g.homeTeamId === id && g.awayTeamId === user)));
  return last?.homeTeamId === user ? 'AWAY' : 'HOME';
}
/** WHAT NEXT SEASON'S GAMES SO FAR WILL PAY into next year's budget, game by game: the annual rivals and the picks. (10 Oct,
 *  overnight testers: this screen promised +$4.05M and $3.85M landed, 5-8% high in every run. The new year prices each
 *  game - progression.ts beginNextOffseason - on the opponent as it stands then: its pull moved by the season just
 *  played, its seniors gone, this season's final poll as its last rank; and a rival where the game is played. The screen
 *  priced today's standing, every rival at home.) */
export function landedGamePayouts(save: CareerSave): Record<TeamId, number> {
  const moved = seasonClout(save), rows = save.season.rankings.at(-1)?.rows ?? [];
  const next: CareerSave = { ...save, programs: Object.fromEntries(Object.entries(save.programs).map(([id, p]) => [id, { ...p, clout: moved[id]!.clout, roster: p.roster.filter((pid) => save.players[pid]?.class !== 'SR') }])) };
  const pay = (id: TeamId, venue: OocVenue) => (next.programs[id] ? oocPayout(projectedPower(next, id, rows.find((r) => r.teamId === id)?.rank ?? null), next.programs[id]!.clout, venue) : guestPayout(id, venue));
  const out: Record<TeamId, number> = {};
  for (const id of annualRivalsOf(save.userTeamId)) out[id] = pay(id, rivalVenue(save, id));
  for (const id of save.season.nextSeasonOocSelections) out[id] = pay(id, GUESTS.has(id) ? 'HOME' : venueOf(save, id));
  return out;
}
/** What next season's games so far pay into next year's budget (landedGamePayouts, together). (9 Oct, the final tester:
 *  Scheduling showed Georgia +$32.1M with nothing picked - the program's whole bonus for this year, bowl and boosters in
 *  it, until the first pick replaced it.) */
export const scheduledGamesMoney = (save: CareerSave): number => Object.values(landedGamePayouts(save)).reduce((sum, v) => sum + v, 0);
function withPicks(save: CareerSave, picks: TeamId[], venues: Record<TeamId, OocVenue>): CareerSave {
  const program = save.programs[save.userTeamId]!;
  return { ...save, programs: { ...save.programs, [program.id]: { ...program, scheduleRevenueBonus: scheduleBonus(save, picks, venues) } }, season: { ...save.season, nextSeasonOocSelections: picks, nextSeasonOocVenues: venues } };
}
/** Put a game on next season's schedule (at home unless another venue is chosen; a small school only comes to you). */
export function acceptOocOffer(save: CareerSave, opponentId: string, venue: OocVenue = 'HOME'): CareerSave {
  if (save.phase !== 'SCHEDULE_SELECTION') throw new Error('Non-conference games are scheduled after the season');
  if (save.season.nextSeasonOocSelections.length >= oocSelectionLimit(save)) throw new Error('All your open dates are filled');
  const offer = oocOffers(save).find((o) => o.opponentId === opponentId); if (!offer) throw new Error('That school cannot be scheduled');
  if (!offer.venues.includes(venue)) throw new Error(venue === 'HOME' ? 'They will not come to you: their pull is too far above yours' : venue === 'NEUTRAL' ? 'Neutral-site games are between established programs of about the same standing' : 'That game cannot be played there');
  const v = venue;
  return withPicks(save, [...save.season.nextSeasonOocSelections, opponentId], { ...(save.season.nextSeasonOocVenues ?? {}), [opponentId]: v });
}
/** Take a game off next season's schedule. */
export function removeOocSelection(save: CareerSave, opponentId: string): CareerSave {
  const venues = { ...(save.season.nextSeasonOocVenues ?? {}) }; delete venues[opponentId];
  return withPicks(save, save.season.nextSeasonOocSelections.filter((x) => x !== opponentId), venues);
}
/** The venue a picked game is played at. */
export const pickedVenue = venueOf;
