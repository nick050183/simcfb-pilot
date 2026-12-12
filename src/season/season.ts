// One season: the schedule, the results, the standings, the Top 25 each week, the conference championships and the
// eight-team playoff (the August career's rules, src/career/season.ts), and every team's and player's season totals.
import type { TeamData } from '../football/runtime';
import { CONFERENCES, REGULAR_SEASON_WEEKS, buildSchedule, deriveSeed } from './schedule';
import type { BoxScore, PlayerLine } from './box';
import { CLOUT } from './clout';
import type { GameKind, Ranking, RankRow, Season, SeasonGame, Settings, TeamSeason } from './types';

export function createSeason(teams: readonly TeamData[], user: string, settings: Settings, seed = (Math.random() * 4e9) >>> 0, year = 2026): Season {
  const games: SeasonGame[] = buildSchedule(teams.map((t) => ({ id: t.id, conference: t.conference })), seed, year).map((g) => ({ ...g, kind: 'REGULAR', result: null }));
  const totals: Record<string, TeamSeason> = {};
  for (const t of teams) totals[t.id] = { g: 0, stats: {}, players: {} };
  const s: Season = { version: 1, slot: 'season-1', year, seed, user, created: Date.now(), saved: Date.now(), week: 1, phase: 'REGULAR', games, rankings: [], totals, settings, champion: null, confChamps: {} };
  s.rankings.push(rank(s, teams, 0));
  return s;
}

// ------------------------------------------------------------------ standings
export interface Standing { team: string; w: number; l: number; cw: number; cl: number; pf: number; pa: number }
export function standings(s: Season, teams: readonly TeamData[]): Standing[] {
  const rows = new Map(teams.map((t) => [t.id, { team: t.id, w: 0, l: 0, cw: 0, cl: 0, pf: 0, pa: 0 }]));
  for (const g of s.games) {
    if (!g.result || g.kind !== 'REGULAR') continue;
    const h = rows.get(g.home)!, a = rows.get(g.away)!;
    h.pf += g.result.home; h.pa += g.result.away; a.pf += g.result.away; a.pa += g.result.home;
    const win = g.result.winner === g.home ? h : a, lose = win === h ? a : h;
    win.w++; lose.l++; if (g.conference) { win.cw++; lose.cl++; }
  }
  return [...rows.values()].sort((a, b) => b.cw / Math.max(1, b.cw + b.cl) - a.cw / Math.max(1, a.cw + a.cl) || b.cw - a.cw || b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa) || a.team.localeCompare(b.team));
}
export function record(s: Season, team: string) {
  let w = 0, l = 0, cw = 0, cl = 0;
  for (const g of s.games) {
    if (!g.result || (g.home !== team && g.away !== team)) continue;
    const won = g.result.winner === team;
    if (won) w++; else l++;
    if (g.conference && g.kind === 'REGULAR') { if (won) cw++; else cl++; }
  }
  return { w, l, cw, cl };
}

// ------------------------------------------------------------------ the Top 25 (the August career's formula)
const boundedMargin = (m: number) => 12 * Math.tanh(Math.abs(m) / 20);
export function rank(s: Season, teams: readonly TeamData[], week: number): Ranking {
  const done = s.games.filter((g) => g.result && g.week <= week);
  const rec = new Map(teams.map((t) => [t.id, { w: 0, l: 0 }]));
  for (const g of done) { const win = g.result!.winner, lose = win === g.home ? g.away : g.home; rec.get(win)!.w++; rec.get(lose)!.l++; }
  const power = (id: string) => teams.find((t) => t.id === id)!.ovr;
  const clout = (id: string) => CLOUT[id] ?? 70;
  // before a game is played: how good the roster is and how big the program is
  const pre = new Map(teams.map((t) => [t.id, (Math.min(99, 50 + (t.ovr - 75) * 2.2)) * 0.56 + clout(t.id) * 0.44]));
  const quality = (id: string) => { const r = rec.get(id)!, n = r.w + r.l, ev = n ? (r.w / n) * 100 : 50, wt = Math.min(0.55, (n / 12) * 0.55); return pre.get(id)! * (1 - wt) + ev * wt; };
  const prior = s.rankings[s.rankings.length - 1];
  const rows = teams.map((t) => {
    const r = rec.get(t.id)!, games = done.filter((g) => g.home === t.id || g.away === t.id);
    let resume = 0, sos = 0;
    for (const g of games) {
      const opp = g.home === t.id ? g.away : g.home, q = quality(opp); sos += q;
      const pf = g.home === t.id ? g.result!.home : g.result!.away, pa = g.home === t.id ? g.result!.away : g.result!.home;
      const won = g.result!.winner === t.id, m = boundedMargin(pf - pa);
      resume += won ? 48 + q * 0.42 + m : 18 + q * 0.38 - m * 0.45;
    }
    const n = games.length, winPct = n ? r.w / n : 0.5;
    // (a team that has not played yet has no evidence: judged by its preseason standing, not as a .500 team)
    const ev = !n ? pre.get(t.id)! : winPct * 100 * 0.55 + resume / n * 0.25 + sos / n * 0.12 + Math.min(99, 50 + (power(t.id) - 75) * 2.2) * 0.08;
    const repW = Math.max(0.07, 0.78 * Math.exp(-n / 3.8));
    return { team: t.id, score: pre.get(t.id)! * repW + ev * (1 - repW), w: r.w, l: r.l };
  }).sort((a, b) => b.score - a.score || b.w - a.w || a.l - b.l || a.team.localeCompare(b.team));
  return { week, rows: rows.map((r, i): RankRow => ({ ...r, rank: i + 1, prev: prior?.rows.find((p) => p.team === r.team)?.rank ?? null })) };
}
export const top25 = (r: Ranking | undefined) => (r ? r.rows.slice(0, 25) : []);
export const rankOf = (s: Season, team: string) => { const r = s.rankings[s.rankings.length - 1]?.rows.find((x) => x.team === team); return r && r.rank <= 25 ? r.rank : null; };

// ------------------------------------------------------------------ results
const LINE_KEYS: (keyof PlayerLine)[] = ['cmp', 'att', 'pyds', 'ptd', 'int', 'sk', 'car', 'ryds', 'rtd', 'tgt', 'rec', 'recyds', 'rectd', 'tkl', 'sacks', 'ints', 'fum', 'fgm', 'fga', 'xpm', 'xpa'];
/** Puts a finished game into the season: the result and everyone's season totals. */
export function recordResult(s: Season, game: SeasonGame, box: BoxScore, userPlayed: boolean) {
  const winner = box.score.home > box.score.away ? game.home : game.away;
  game.result = { home: box.score.home, away: box.score.away, winner, ot: box.ot };
  if (userPlayed) game.userPlayed = true;
  for (const side of ['home', 'away'] as const) {
    const id = side === 'home' ? game.home : game.away, T = s.totals[id] || (s.totals[id] = { g: 0, stats: {}, players: {} });
    T.g++;
    for (const [k, v] of Object.entries(box.stats[side])) T.stats[k] = (T.stats[k] || 0) + v;
    T.stats.pointsAllowed = (T.stats.pointsAllowed || 0) + box.score[side === 'home' ? 'away' : 'home'];
    for (const [name, p] of Object.entries(box.players[side])) {
      const P = T.players[name] || (T.players[name] = { pos: p.pos, g: 0, s: {} });
      P.g++;
      for (const k of LINE_KEYS) { const v = (p[k] as number) || 0; if (v) P.s[k] = (P.s[k] || 0) + v; }
      for (const k of ['rlong', 'reclong'] as const) if ((p[k] || 0) > (P.s[k] || 0)) P.s[k] = p[k] || 0;
    }
  }
}

// ------------------------------------------------------------------ the calendar
export const weekGames = (s: Season, week = s.week) => s.games.filter((g) => g.week === week);
export const userGame = (s: Season, week = s.week) => weekGames(s, week).find((g) => g.home === s.user || g.away === s.user) || null;
export const weekDone = (s: Season) => weekGames(s).every((g) => g.result);

function postGame(s: Season, week: number, home: string, away: string, kind: GameKind, conference = false): SeasonGame {
  return { id: `${s.year}-${week}-${kind}-${home}-${away}`, week, home, away, conference, rivalry: false, seed: deriveSeed(s.seed, s.year, week, home, away, kind), kind, result: null };
}
/** After every game of the week has a result: the new Top 25, then the next week (or the next round). */
export function advanceWeek(s: Season, teams: readonly TeamData[]) {
  const week = s.week;
  s.rankings.push(rank(s, teams, week));
  if (week < REGULAR_SEASON_WEEKS) { s.week++; return; }
  if (week === REGULAR_SEASON_WEEKS) {
    // championship week: the top two of each conference's standings
    const st = standings(s, teams);
    for (const c of CONFERENCES) {
      const rows = st.filter((r) => teams.find((t) => t.id === r.team)!.conference === c);
      if (rows.length >= 2) s.games.push(postGame(s, 15, rows[0].team, rows[1].team, 'CONF_CHAMP', true));
    }
    s.week = 15; s.phase = 'CONF_CHAMP'; return;
  }
  if (week === 15) {
    for (const g of weekGames(s, 15)) if (g.result) s.confChamps[teams.find((t) => t.id === g.home)!.conference] = g.result.winner;
    const eight = s.rankings[s.rankings.length - 1].rows.slice(0, 8).map((r) => r.team);
    for (const [a, b] of [[0, 7], [3, 4], [1, 6], [2, 5]]) s.games.push(postGame(s, 16, eight[a], eight[b], 'QUARTERFINAL'));
    s.week = 16; s.phase = 'PLAYOFF'; return;
  }
  const won = weekGames(s, week).map((g) => g.result!.winner);
  if (week === 16) { s.games.push(postGame(s, 17, won[0], won[1], 'SEMIFINAL'), postGame(s, 17, won[2], won[3], 'SEMIFINAL')); s.week = 17; return; }
  if (week === 17) { s.games.push(postGame(s, 18, won[0], won[1], 'FINAL')); s.week = 18; return; }
  s.champion = won[0]; s.phase = 'DONE'; s.week = 19;
  // the final poll: the playoff decides the top - the champion, the runner-up, the semifinal and quarterfinal losers
  // (each group in poll order) - and everyone else follows in poll order
  const poll = s.rankings[s.rankings.length - 1], order = poll.rows.map((r) => r.team);
  const loserOf = (g: SeasonGame) => (g.result!.winner === g.home ? g.away : g.home);
  const byPoll = (ids: string[]) => ids.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const head = [s.champion, loserOf(weekGames(s, 18)[0]), ...byPoll(weekGames(s, 17).map(loserOf)), ...byPoll(weekGames(s, 16).map(loserOf))];
  const rows = [...head, ...order.filter((t) => !head.includes(t))].map((t) => poll.rows.find((r) => r.team === t)!);
  poll.rows = rows.map((r, i) => ({ ...r, rank: i + 1 }));
}
/** The seed a playoff team has (1-8), for the bracket. */
export function playoffSeed(s: Season, team: string) {
  const r = s.rankings.find((x) => x.week === 15);
  const i = r ? r.rows.slice(0, 8).findIndex((x) => x.team === team) : -1;
  return i < 0 ? null : i + 1;
}
