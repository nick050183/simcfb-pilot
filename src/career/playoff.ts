/**
 * The postseason, as something you can look at.
 *
 * Career plays the twelve-team College Football Playoff — `season.ts` selects
 * the field (the four conference champions plus the eight best-ranked others),
 * seeds it straight off the week-15 poll, gives seeds 1-4 a first-round bye,
 * appends each round to the canonical schedule, and records the champion in
 * `history.champions`. Saves whose playoff began under the old eight-team
 * format finish it that way, and this reads both.
 *
 * This reassembles the bracket from the schedule Career already owns (and the
 * field it stored when it selected it): nothing here decides anything. It reads.
 */

import type { CareerSave, SeasonGame, TeamId } from './types';

export type PlayoffRoundId = 'FIRST_ROUND' | 'QUARTERFINAL' | 'SEMIFINAL' | 'CHAMPIONSHIP';

export interface PlayoffSeed {
  readonly teamId: TeamId;
  /** 1-12 (1-8 for an old eight-team playoff), from the poll that selected the field. */
  readonly seed: number;
}

export interface PlayoffGameView {
  readonly game: SeasonGame;
  readonly round: PlayoffRoundId;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  /** Null for a team whose seed cannot be recovered, which should not happen. */
  readonly homeSeed: number | null;
  readonly awaySeed: number | null;
  readonly winnerId: TeamId | null;
  readonly played: boolean;
  /** Played at a neutral bowl site (quarterfinals on); the first round is on the higher seed's campus. */
  readonly neutral: boolean;
}

export interface PlayoffRound {
  readonly id: PlayoffRoundId;
  readonly label: string;
  readonly week: number;
  readonly games: readonly PlayoffGameView[];
}

export interface PlayoffBracket {
  readonly year: number;
  /** 12, or 8 for a playoff that began under the old format. */
  readonly size: number;
  /** The selected teams, best seed first. */
  readonly field: readonly PlayoffSeed[];
  /** Seeds 1-4, who skip the first round (empty for an eight-team playoff). */
  readonly byes: readonly PlayoffSeed[];
  readonly rounds: readonly PlayoffRound[];
  readonly conferenceChampionships: readonly PlayoffGameView[];
  readonly champion: TeamId | null;
  readonly runnerUp: TeamId | null;
  /** True once the national championship has a result. */
  readonly complete: boolean;
  /** The games that have not been played yet, in bracket order. */
  readonly upcoming: readonly PlayoffGameView[];
}

const ROUNDS: readonly {
  readonly id: PlayoffRoundId;
  readonly label: string;
  readonly gameType: NonNullable<SeasonGame['gameType']>;
}[] = [
  { id: 'FIRST_ROUND', label: 'First round', gameType: 'PLAYOFF_FIRST_ROUND' },
  { id: 'QUARTERFINAL', label: 'Quarterfinals', gameType: 'PLAYOFF_QUARTERFINAL' },
  { id: 'SEMIFINAL', label: 'Semifinals', gameType: 'PLAYOFF_SEMIFINAL' },
  { id: 'CHAMPIONSHIP', label: 'National Championship', gameType: 'NATIONAL_CHAMPIONSHIP' },
];
/** The week each round is played: 16-19 for twelve teams; 16-18 (no first round) for an old eight-team playoff. */
const ROUND_WEEK: Readonly<Record<PlayoffRoundId, number>> = { FIRST_ROUND: 16, QUARTERFINAL: 17, SEMIFINAL: 18, CHAMPIONSHIP: 19 };

/**
 * Every game of one season, wherever it currently lives.
 *
 * A completed season moves into `archivedGames`, so a bracket that read only
 * `season.schedule` would lose every past year. Season games carry their year
 * in their id.
 */
function gamesForYear(save: CareerSave, year: number): readonly SeasonGame[] {
  const prefix = `${year}-`;
  return [...save.archivedGames, ...save.season.schedule].filter((game) =>
    game.id.startsWith(prefix));
}

/**
 * Which seed each team holds.
 *
 * The twelve-team field is stored in seed order when it is selected, and every
 * twelve-team playoff game carries both seeds, so a past year's bracket can be
 * rebuilt from its games alone. An old eight-team playoff stored neither: its
 * seeds come back from the week-15 poll (the poll was the selection there).
 */
function seedField(save: CareerSave, year: number, games: readonly SeasonGame[]): PlayoffSeed[] {
  if (save.season.year === year && save.season.playoffField) {
    return save.season.playoffField.map((teamId, index) => ({ teamId, seed: index + 1 }));
  }
  const fromGames = new Map<TeamId, number>();
  for (const game of games) {
    if (game.homeSeed !== undefined) fromGames.set(game.homeTeamId, game.homeSeed);
    if (game.awaySeed !== undefined) fromGames.set(game.awayTeamId, game.awaySeed);
  }
  if (fromGames.size > 0) {
    return [...fromGames].map(([teamId, seed]) => ({ teamId, seed })).sort((a, b) => a.seed - b.seed);
  }
  const teams = new Set<TeamId>(games
    .filter((game) => game.gameType === 'PLAYOFF_QUARTERFINAL')
    .flatMap((game) => [game.homeTeamId, game.awayTeamId]));
  const snapshot = save.season.year === year
    ? save.season.rankings.find((item) => item.week === 15) ?? save.season.rankings.at(-1)
    : undefined;
  const ordered = (snapshot?.rows ?? [])
    .filter((row) => teams.has(row.teamId))
    .map((row) => row.teamId);
  // Anybody the poll cannot place still belongs in the field; they go after the
  // teams it can, in a stable order.
  const rest = [...teams].filter((teamId) => !ordered.includes(teamId)).sort();
  return [...ordered, ...rest].map((teamId, index) => ({ teamId, seed: index + 1 }));
}

function viewFor(
  game: SeasonGame,
  round: PlayoffRoundId,
  seeds: ReadonlyMap<TeamId, number>,
): PlayoffGameView {
  return {
    game,
    round,
    homeTeamId: game.homeTeamId,
    awayTeamId: game.awayTeamId,
    homeSeed: game.homeSeed ?? seeds.get(game.homeTeamId) ?? null,
    awaySeed: game.awaySeed ?? seeds.get(game.awayTeamId) ?? null,
    winnerId: game.result?.winnerId ?? null,
    played: game.result !== null,
    neutral: !!game.neutral || game.gameType === 'CONFERENCE_CHAMPIONSHIP' || game.gameType === 'PLAYOFF_SEMIFINAL' || game.gameType === 'NATIONAL_CHAMPIONSHIP',
  };
}

/** The bracket line a seed sits on (the bye team it meets in the quarterfinals), for reading the bracket top to bottom. */
const BRACKET_ORDER = [1, 4, 2, 3];
const lineOf = (seed: number | null): number => seed === null ? 99 : seed <= 4 ? seed : seed <= 8 ? 9 - seed : seed - 8;

/**
 * The bracket for one season, or null before a field has been selected.
 *
 * `year` defaults to the season in progress; pass an earlier one to inspect a
 * finished playoff out of the archive.
 */
export function playoffBracket(save: CareerSave, year = save.season.year): PlayoffBracket | null {
  const games = gamesForYear(save, year);
  const playoffGames = games.filter((game) => game.gameType === 'PLAYOFF_FIRST_ROUND' || game.gameType === 'PLAYOFF_QUARTERFINAL');
  if (playoffGames.length === 0) return null;
  const twelve = games.some((game) => game.gameType === 'PLAYOFF_FIRST_ROUND');

  const field = seedField(save, year, games);
  const seeds = new Map(field.map((entry) => [entry.teamId, entry.seed]));

  const rounds: PlayoffRound[] = ROUNDS.map((round) => ({
    id: round.id,
    label: round.label,
    week: twelve ? ROUND_WEEK[round.id] : ROUND_WEEK[round.id] - 1,
    games: games
      .filter((game) => game.gameType === round.gameType)
      .map((game) => viewFor(game, round.id, seeds))
      // In bracket order (the 1 seed's line, the 4's, the 2's, the 3's), so the bracket reads down the page.
      .sort((a, b) => {
        const la = Math.min(lineOf(a.homeSeed), lineOf(a.awaySeed)), lb = Math.min(lineOf(b.homeSeed), lineOf(b.awaySeed));
        return BRACKET_ORDER.indexOf(la) - BRACKET_ORDER.indexOf(lb) || (a.homeSeed ?? 99) - (b.homeSeed ?? 99) || a.game.id.localeCompare(b.game.id);
      }),
  })).filter((round) => round.games.length > 0);

  const title = rounds.find((round) => round.id === 'CHAMPIONSHIP')?.games[0];
  const champion = title?.winnerId ?? null;
  const runnerUp = champion === null || title === undefined
    ? null
    : title.homeTeamId === champion ? title.awayTeamId : title.homeTeamId;

  return {
    year,
    size: twelve ? 12 : 8,
    field,
    byes: twelve ? field.filter((entry) => entry.seed <= 4) : [],
    rounds,
    conferenceChampionships: games
      .filter((game) => game.gameType === 'CONFERENCE_CHAMPIONSHIP')
      .map((game) => viewFor(game, 'QUARTERFINAL', seeds))
      .sort((a, b) => a.game.id.localeCompare(b.game.id)),
    champion,
    runnerUp,
    complete: champion !== null,
    upcoming: rounds.flatMap((round) => round.games).filter((view) => !view.played),
  };
}

/** Every season with a playoff on record, most recent first. */
export function playoffYears(save: CareerSave): readonly number[] {
  const years = new Set<number>();
  for (const game of [...save.archivedGames, ...save.season.schedule]) {
    if (game.gameType !== 'PLAYOFF_FIRST_ROUND' && game.gameType !== 'PLAYOFF_QUARTERFINAL') continue;
    const year = Number(game.id.split('-')[0]);
    if (Number.isFinite(year)) years.add(year);
  }
  return [...years].sort((a, b) => b - a);
}
