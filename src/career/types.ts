import type { CoachRatings, CoachRole, CollegeProgram, ProgramColors, SourcePlayerRatings, SourcePosition } from './data/programTypes';
import type { PlayerGameStats, TeamGameStats } from './gameTypes';
import type { BoxScore } from '../season/box';

export type TeamId = string;
export type CareerPhase = 'SPRING' | 'SUMMER' | 'PRESEASON' | 'REGULAR_SEASON' | 'CONFERENCE_CHAMPIONSHIPS' | 'PLAYOFF' | 'SCHEDULE_SELECTION' | 'RETENTION' | 'PORTAL' | 'HIGH_SCHOOL_RECRUITING' | 'ROSTER_FINALIZATION';
export type CareerClass = 'FR' | 'SO' | 'JR' | 'SR';
export type OfferKind = 'PORTAL' | 'RECRUIT' | 'COACH';
export type AffinityPersonality = 'HOMEBODY' | 'BALANCED' | 'NATIONAL';
export type PracticePhase = 'SPRING' | 'SUMMER' | 'PRESEASON' | 'REGULAR_SEASON';
export type PracticeSide = 'offense' | 'defense';
export type PracticePreset = 'BALANCED' | 'DEVELOPMENT' | 'TACTICAL' | 'PHYSICAL' | 'RECRUITING' | 'OPPONENT_PREP' | 'CUSTOM';

export type PracticeAction =
  | { readonly kind: 'ABILITY'; readonly side: PracticeSide }
  /** @deprecated save-compatible alias; new plans emit ABILITY. */
  | { readonly kind: 'SKILL'; readonly side: PracticeSide }
  | { readonly kind: 'AWARENESS'; readonly side: PracticeSide }
  | { readonly kind: 'PHYSICAL'; readonly side: PracticeSide }
  | { readonly kind: 'PLAY_FOCUS'; readonly side: PracticeSide; readonly playId: string }
  | { readonly kind: 'RECRUIT' }
  | { readonly kind: 'MOTIVATE'; readonly opponentTeamId: TeamId };

export interface PracticeTokenAssignment { readonly coachRole: CoachRole; readonly tokenIndex: number; readonly action: PracticeAction }
export interface PracticePlan { readonly preset: PracticePreset; readonly assignments: readonly PracticeTokenAssignment[] }
export interface PlayerPracticeChange { readonly playerId: string; readonly changedRatings: Readonly<Partial<Record<keyof SourcePlayerRatings, readonly [number,number]>>>; readonly progressEarned: Readonly<Partial<Record<keyof SourcePlayerRatings,number>>>; readonly overallBefore: number; readonly overallAfter: number; readonly marketValueBefore: number; readonly marketValueAfter: number; readonly outlookDirection: -2|-1|0|1|2; readonly event: 'BREAKTHROUGH'|'STRONG'|'STEADY'|'FLAT'|'SETBACK' }
export interface PracticeRecruitingChange { readonly recruitId:string;readonly relationshipBefore:number;readonly relationshipAfter:number;readonly interestBefore:number;readonly interestAfter:number }
export interface PracticeWeekResult { readonly year: number; readonly phase: PracticePhase; readonly week: number; readonly teamId: TeamId; readonly playerChanges: readonly PlayerPracticeChange[]; readonly recruitingEffort: number; readonly recruitingChanges?:readonly PracticeRecruitingChange[]; readonly motivationAdded: number; readonly focusedPlays: readonly string[] }
export interface TeamPreparation {
  /** Persistent board. A zero remains present until explicitly removed. */
  playFamiliarity: Record<string,number>;
  motivationByOpponent: Record<TeamId,number>;
  recruitingEffort: number;
  recruitingEffortBySide: Record<PracticeSide,number>;
  /** SimCFB: this week's game plan (focus points per unit and how much they count), set by the weekly plan. */
  gamePlan?: { focus: Record<'qb'|'rb'|'wr'|'ol'|'dl'|'lb'|'db', number>; intensity: number } | null;
}
export interface PracticeCalendar {
  phase: PracticePhase;
  week: number;
  resolvedThisWeek: boolean;
  /** The season week this week's practice was run for (a postseason week's practice is its own). */
  seasonWeekDone?: number;
  activePlan: PracticePlan | null;
  repeatPlan: PracticePlan | null;
  repeatWeeksRemaining: number | null;
  lastResults: readonly PracticeWeekResult[];
  /** SimCFB: the user's standing weekly plan (weekly.ts); kept until changed. */
  /** The staff plans the user's week too (AUTO MANAGE): the same plan every other program makes (weekly.ts aiWeeklyPlan). */
  autoPlan?: boolean;
  weeklyPlan?: import('./weekly').WeeklyPlan | null;
  /** A change the user made to this week's plan under Auto manage: his for that week only (weekly.ts setWeekPlan). */
  override?: { at: string; plan: import('./weekly').WeeklyPlan };
}

export interface CareerCoach {
  readonly id: string;
  readonly name: string;
  readonly backgroundRole: CoachRole | 'OFFENSIVE' | 'DEFENSIVE';
  role: CoachRole | null;
  readonly ratings: CoachRatings;
  salary: number;
  askingSalary: number;
  /** Employment and affinity metadata used by the Career coach market. */
  currentTeamId: TeamId | null;
  reputation: number;
  almaMaterTeamId: TeamId | null;
  preferredTeamIds: readonly TeamId[];
  homeState: string | null;
  contractStartYear: number;
  contractEndYear: number;
  /** The CPU schools that fired him and when, the last three offseasons only (10 Oct: one fired a coach and hired him back the same offseason). */
  firedBy?: readonly { readonly teamId: TeamId; readonly year: number }[];
}

export interface RecruitOrigin {
  readonly highSchoolId: string;
  readonly homeCity: string;
  readonly homeState: string;
  readonly homeLat: number;
  readonly homeLon: number;
  readonly nativeAffinityByTeam: Readonly<Record<TeamId, number>>;
}

export interface CareerPlayer {
  readonly id: string;
  teamId: TeamId | null;
  readonly name: string;
  readonly position: SourcePosition;
  class: CareerClass;
  readonly recruitingStars: number;
  ratings: SourcePlayerRatings;
  readonly weight: number;
  overall: number;
  salary: number;
  marketValue: number;
  requestedSalary: number;
  developmentOutlook: number;
  trainingProgress: Partial<Record<keyof SourcePlayerRatings,number>>;
  developmentMomentum: number;
  trajectoryMarketPremium: number;
  readonly originalProgramId: TeamId | null;
  readonly origin: RecruitOrigin | null;
  portalStatus: 'NONE' | 'ENTERED' | 'SIGNED';
  readonly depthIndex: number;
  readonly archetype: string;
  /** Out hurt (injuries.ts): games he will miss, what it is, the week it happened. */
  injury?: import('./injuries').Injury | null;
}

export interface CareerProgramState {
  readonly id: TeamId;
  readonly sourceSchool: string;
  readonly displayName: string;
  readonly nickname: string;
  readonly conference: CollegeProgram['conference'];
  readonly city: string;
  readonly state: string;
  readonly colors: ProgramColors;
  readonly location: CollegeProgram['location'];
  readonly basePersonnelBudget: number;
  scheduleRevenueBonus: number;
  annualBudget: number;
  /** The coach's own order at a position (player ids, first = starter); positions not set, and players not in the
   *  list (new arrivals), go by overall. Only the user's program sets one; the CPU plays its best. */
  depthChart?: Partial<Record<string, string[]>>;
  /** The head coach's settings (strategy.ts): run or pass, deep shots, coverage, blitz, fourth down. */
  strategy?: { offense?: string; deep?: string; coverage?: string; blitz?: string; fourth?: string };
  clout: number;
  staff: Partial<Record<CoachRole, CareerCoach>>;
  /** The pay still owed this budget year to coaches fired in the season (a buyout); cleared when the year turns. */
  deadMoney?: number;
  /** What last season's bowl or playoff run added to this year's budget (postseason.ts). */
  postseasonPay?: number;
  /** The career's starting donor (state.ts createCareer): this much a year into the budget through that season. */
  donor?: { pay: number; through: number };
  donorPay?: number;
  /** The boosters (boosters.ts): their mood (-0.2..0.25 of the base budget), this year's money, and why. */
  boosterMood?: number;
  boosterPay?: number;
  boosterWhy?: readonly string[];
  roster: string[];
  preparation: TeamPreparation;
}

export interface SeasonGameResult {
  readonly homeScore: number;
  readonly awayScore: number;
  readonly winnerId: TeamId;
  readonly teamStats: Readonly<Record<TeamId, TeamSeasonGameStats>>;
  readonly archiveId: string;
  readonly quickSim: boolean;
  readonly pointsByQuarter: Readonly<Record<TeamId, readonly number[]>>;
}

export interface TeamSeasonGameStats {
  readonly plays: number;
  readonly totalYards: number;
  readonly rushingYards: number;
  readonly passingYards: number;
  readonly turnovers: number;
  readonly firstDowns: number;
  readonly sacks: number;
}

export interface CareerPlayerSeasonStats extends PlayerGameStats { readonly games: number }
export interface CareerTeamSeasonStats extends TeamGameStats { readonly games: number; readonly wins: number; readonly losses: number; readonly pointsFor: number; readonly pointsAgainst: number }
export interface CareerSeasonStats {
  readonly committedResultIds: readonly string[];
  readonly teams: Readonly<Record<TeamId,CareerTeamSeasonStats>>;
  readonly players: Readonly<Record<string,CareerPlayerSeasonStats>>;
}
export interface CareerGameArchive {
  readonly schemaVersion: 2;
  readonly archiveId: string;
  readonly resultId: string;
  readonly careerId: string;
  readonly season: number;
  readonly gameId: string;
  readonly week: number;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly quickSim: boolean;
  /** SimCFB: the whole box score (players by name, scoring plays with times). */
  readonly box: BoxScore;
}

export interface SeasonGame {
  readonly id: string;
  readonly week: number;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly conferenceGame: boolean;
  readonly protectedRivalry: boolean;
  readonly seed: number;
  readonly gameType?: 'REGULAR' | 'CONFERENCE_CHAMPIONSHIP' | 'PLAYOFF_FIRST_ROUND' | 'PLAYOFF_QUARTERFINAL' | 'PLAYOFF_SEMIFINAL' | 'NATIONAL_CHAMPIONSHIP' | 'BOWL';
  /** A bowl's name (the bowls, and the playoff's New Year's games). */
  readonly bowl?: string;
  /** What a bowl pays each team into next year's budget (the winner a little more: postseason.ts). */
  readonly purse?: number;
  /** Played at a neutral site (Texas-Oklahoma in Dallas, the kickoff games): no home field. */
  readonly neutral?: boolean;
  /** Playoff games (the twelve-team field): each side's seed, 1-12. Missing on older saves and on every other game. */
  readonly homeSeed?: number;
  readonly awaySeed?: number;
  result: SeasonGameResult | null;
}

export interface StandingRow {
  readonly teamId: TeamId;
  readonly wins: number;
  readonly losses: number;
  readonly conferenceWins: number;
  readonly conferenceLosses: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
}

export interface RankingRow {
  readonly teamId: TeamId;
  readonly rank: number;
  readonly previousRank: number | null;
  readonly score: number;
  readonly wins: number;
  readonly losses: number;
}

export interface RankingSnapshot {
  readonly week: number;
  readonly rows: readonly RankingRow[];
  /** Every program's poll score that week (the Top 25 is rows): the next week's poll starts from it. */
  readonly all?: Readonly<Record<TeamId, number>>;
}

export interface CareerSeason {
  readonly year: number;
  week: number;
  schedule: SeasonGame[];
  standings: StandingRow[];
  rankings: RankingSnapshot[];
  readonly accEightGameTeamId: TeamId;
  previousFinalRanking: Record<TeamId, number | null>;
  /** Last season's final poll (after the title game), with records - what the offseason shows. */
  previousFinalPoll?: readonly RankingRow[];
  scheduleHistory: Readonly<Record<TeamId, readonly TeamId[]>>;
  nextSeasonOocSelections: TeamId[];
  /** Where each picked game is played (HOME when missing). */
  nextSeasonOocVenues?: Record<TeamId, 'HOME' | 'AWAY' | 'NEUTRAL'>;
  /** The twelve-team playoff field in seed order (index 0 = the 1 seed), set when the field is selected. Missing on
   *  older saves, whose playoff began as eight teams. */
  playoffField?: readonly TeamId[];
  stats: CareerSeasonStats;
}

export interface Recruit {
  readonly id: string;
  readonly name: string;
  readonly position: SourcePosition;
  readonly stars: number;
  readonly ratings: SourcePlayerRatings;
  readonly overall: number;
  readonly weight: number;
  readonly archetype: string;
  readonly initialDevelopmentOutlook: number;
  readonly highSchoolId: string;
  readonly homeCity: string;
  readonly homeState: string;
  readonly homeLat: number;
  readonly homeLon: number;
  readonly nativeAffinityByTeam: Readonly<Record<TeamId, number>>;
  readonly personality: AffinityPersonality;
  readonly askingSalary: number;
  /** Programs actively recruiting this player without necessarily reserving NIL. */
  readonly targetedTeamIds?:readonly TeamId[];
  /** Persistent relationship work and penalties, by program (-80 to 100). */
  readonly relationshipByTeam?:Readonly<Record<TeamId,number>>;
  committedTeamId: TeamId | null;
  /** Internal security may exceed 100; it is not a displayed probability. */
  commitmentStrength: number;
  interest: readonly RecruitInterest[];
  signingStatus: 'UNSIGNED' | 'SIGNED';
  signedTeamId: TeamId | null;
  /** SimCFB: the program he is ready to commit to but which cannot fit his NIL in its budget right now. */
  waitingOn?: TeamId | null;
}

export interface RecruitInterest {
  readonly teamId: TeamId;
  readonly utility: number;
  readonly probability: number;
  readonly nilOffer: number;
  readonly recruitingEffort: number;
}

export interface PortalPlayer {
  readonly playerId: string;
  readonly previousTeamId: TeamId;
  readonly askingSalary: number;
}

export interface CareerOffer {
  readonly id: string;
  readonly teamId: TeamId;
  readonly targetId: string;
  readonly kind: OfferKind;
  /** Required for coach offers; absent for player offers. */
  readonly coachRole?: CoachRole;
  amount: number;
  status: 'ACTIVE' | 'WON' | 'LOST' | 'WITHDRAWN';
  /** (8 Oct) A staff withdrew it because the bidding passed what it can afford - the News says so for the user's staff. */
  readonly note?: 'priced-out';
}

export interface CoachInterestEvaluation {
  readonly coachId: string;
  readonly currentTeamId: TeamId | null;
  readonly offeringTeamId: TeamId;
  readonly role: CoachRole;
  readonly offeredSalary: number;
  readonly score: number;
  readonly acceptanceProbability: number;
  readonly reasons: readonly string[];
}

export interface CareerHistory {
  readonly events: string[];
  readonly champions: readonly { readonly year:number;readonly teamId:TeamId;readonly runnerUpTeamId:TeamId;readonly score:string }[];
  /** Every Heisman vote (heisman.ts), oldest first. */
  readonly heismans?: readonly import('./heisman').HeismanVote[];
}

export interface CareerSave {
  readonly version: number;
  readonly careerId: string;
  readonly careerSeed: number;
  year: number;
  phase: CareerPhase;
  readonly userTeamId: TeamId;
  programs: Record<TeamId, CareerProgramState>;
  players: Record<string, CareerPlayer>;
  recruits: Recruit[];
  portal: PortalPlayer[];
  unemployedCoaches: CareerCoach[];
  offers: CareerOffer[];
  history: CareerHistory;
  season: CareerSeason;
  /** Compact completed-game summaries from prior seasons; detailed data stays in the archive store. */
  archivedGames: readonly SeasonGame[];
  practice: PracticeCalendar;
  /** SimCFB: the user's staff recruits (high school and portal) as every CPU program does, until the user turns it off. */
  staffRecruits?: boolean;
  /** What the user did himself on the recruiting board (an offer, a target: 'keep'; a withdrawal, a removal: 'skip'), by
   *  recruit or transfer id: Auto manage never changes these (cpu/rosterAi.ts). */
  myPicks?: Record<string, 'keep' | 'skip'>;
  /** The transfer portal's bidding round under way (portal.ts PORTAL_ROUNDS), while the PORTAL phase lasts. */
  portalRound?: number;
  /** Which portal window is open: the winter one after retention, or the spring one after signing day (portal.ts). */
  portalWindow?: 'WINTER' | 'SPRING';
  /** THE NIL MARKET'S PRICE LEVEL (marketValue.ts marketIndex): every market value and asking price is the rating's
   *  price times this, reset each offseason so the league's rosters cost about what its programs can pay. */
  marketIndex?: number;
  /** The user's players' NIL when retention opened (to undo a raise: Roster's "Don't raise" and "Reset"). */
  retentionBase?: Record<string, number>;
  /** Each position's price against the rest (marketValue.ts updatePositionPrices): set by what the portal paid for it. */
  positionIndex?: Record<string, number>;
  /** This portal's signings so far (position, what he was paid, his market value), for the position prices. */
  portalLog?: { position: string; paid: number; value: number }[];
  /** What happened in recruiting and the portal (news.ts), newest first. */
  news?: import('./news').NewsItem[];
  /** The newest news item when the user last opened Recruiting's News (news.ts newsKey): what came after it is unread. */
  newsSeen?: string;
  /** The offseason's development, for the user's report (run.ts runOffseasonDevelopment). */
  offseasonReport?: { year: number; rows: { id: string; name: string; pos: string; cls: string; before: number; after: number }[] };
  /** The user's years, by year (yearLog.ts): written when each season closes and each class signs. */
  yearLog?: Record<number, YearLine>;
}

/** (8 Oct) What History needs of a year that the save does not otherwise keep (yearLog.ts): the user's final ranking
 *  (null: not ranked) and his recruiting class's rank (null: no commits), size and average stars. */
export interface YearLine { finalRank?: number | null; classRank?: number | null; classCommits?: number; classStars?: number }

export interface SeasonSummary {
  readonly wins: number;
  readonly losses: number;
  readonly conferenceFinish?: number;
  readonly playoffResult?: string;
  readonly championship: boolean;
}

export interface BudgetSummary {
  readonly annualBudget: number;
  readonly coachPayroll: number;
  readonly playerPayroll: number;
  readonly reserved: number;
  readonly available: number;
  /** What next year's budget has left for new players: this year's budget less the coaches, the players who are
   *  staying (not the seniors, in the season) and every commitment and standing offer. Recruiting spends this. */
  readonly nextYear: number;
  /** The NIL of recruits committed and not yet signed (paid from next year's money while the season is on). */
  readonly committed: number;
  /** Open portal bids (free while they stand; paid when a player picks you). */
  readonly portalOut: number;
}
