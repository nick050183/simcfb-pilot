// SimCFB: the regular season's schedule.
// - 2026 is the real one (data/schedule2026.json, tools/build-schedule.cjs): every program's twelve games, the real
//   weeks (real week 0 is the game's week 1, rivalry weekend is week 14), home and away, the neutral sites.
// - Every year after is made to the same pattern as the real one: each program plays as many conference games as it
//   did in 2026 (nine; eight for five ACC teams) with its conference's protected rivalries every year, keeps its
//   annual non-conference rivals (Florida-Florida State, Georgia-Georgia Tech, Clemson-South Carolina,
//   Kentucky-Louisville, Iowa-Iowa State, Notre Dame-USC/Navy/Stanford) on rivalry weekend, and fills its other
//   non-conference dates the way it did in 2026: so many Power Four opponents, so many Group of Five, so many FCS,
//   early in the season, the small schools coming to the big one. A pair that met last year swaps home and away.
//   The user's own non-conference picks (the scheduling phase) take the user's open dates.
import schedule2026 from './data/schedule2026.json';
import { GUESTS, isGuest } from './guests';
import { deriveSeed } from './rng';
import { createRng } from './shared/rng';
import type { CareerSave, SeasonGame, TeamId } from './types';

export const WEEKS = 14;
interface RealGame { w: number; h: string; a: string; n?: number; c: number; site?: string }
const REAL = (schedule2026 as { games: RealGame[] }).games;
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** The week each pair played in 2026. */
const REAL_WEEK = new Map(REAL.map((g) => [key(g.h, g.a), g.w]));

/** Annual games between a program and a school outside its conference: they are played every year, last weekend. */
export const ANNUAL_RIVALS: readonly (readonly [TeamId, TeamId])[] = ([
  ['florida', 'florida-state'], ['georgia', 'georgia-tech'], ['clemson', 'south-carolina'], ['kentucky', 'louisville'], ['iowa', 'iowa-state'],
  ['notre-dame', 'usc'], ['notre-dame', 'navy'], ['notre-dame', 'stanford'],
] as const).filter(([a, b]) => REAL.some((g) => key(g.h, g.a) === key(a, b)));
/** Conference rivalries played every year (the protected pairs). */
export const CONFERENCE_RIVALS: readonly (readonly [TeamId, TeamId])[] = [
  ['alabama', 'auburn'], ['alabama', 'tennessee'], ['alabama', 'lsu'], ['auburn', 'georgia'], ['georgia', 'florida'], ['mississippi', 'mississippi-state'], ['texas', 'texas-am'], ['oklahoma', 'texas'],
  ['tennessee', 'vanderbilt'], ['arkansas', 'lsu'], ['missouri', 'arkansas'], ['kentucky', 'tennessee'], ['south-carolina', 'kentucky'], ['lsu', 'texas-am'],
  ['michigan', 'ohio-state'], ['michigan', 'michigan-state'], ['minnesota', 'wisconsin'], ['iowa', 'minnesota'], ['iowa', 'nebraska'], ['indiana', 'purdue'],
  ['illinois', 'northwestern'], ['washington', 'oregon'], ['usc', 'ucla'], ['penn-state', 'ohio-state'], ['maryland', 'rutgers'],
  ['florida-state', 'miami'], ['virginia', 'virginia-tech'], ['north-carolina', 'nc-state'], ['duke', 'north-carolina'], ['clemson', 'florida-state'], ['california', 'stanford'],
  ['byu', 'utah'], ['arizona', 'arizona-state'], ['kansas', 'kansas-state'], ['baylor', 'tcu'], ['texas-tech', 'tcu'], ['oklahoma-state', 'kansas-state'], ['west-virginia', 'cincinnati'],
];
/** Pairs that play at a neutral site every year (Texas-Oklahoma in Dallas, Georgia-Florida). */
const NEUTRAL_PAIRS = new Set([key('texas', 'oklahoma'), key('georgia', 'florida')]);

export interface Pattern { conf: number; p4: number; fbs: number; fcs: number }
/** Each program's 2026 shape: conference games, and its non-conference games by who they were against. */
export function schedulePattern(save: CareerSave): Record<TeamId, Pattern> {
  const out: Record<TeamId, Pattern> = {};
  for (const id of Object.keys(save.programs)) out[id] = { conf: 0, p4: 0, fbs: 0, fcs: 0 };
  for (const g of REAL) for (const [me, them] of [[g.h, g.a], [g.a, g.h]] as const) {
    const p = out[me]; if (!p) continue;
    if (g.c) p.conf++;
    else if (save.programs[them]) p.p4++;
    else if (GUESTS.get(them)?.subdivision === 'FCS') p.fcs++;
    else p.fbs++;
  }
  return out;
}
/** The user's non-conference dates they choose next year (the rest are annual rivals). */
export function openOocDates(save: CareerSave, teamId = save.userTeamId): number {
  const p = schedulePattern(save)[teamId]!;
  return 12 - p.conf - ANNUAL_RIVALS.filter(([a, b]) => (a === teamId || b === teamId) && save.programs[a] && (save.programs[b] || isGuest(b))).length;
}

const gameOf = (save: CareerSave, year: number, week: number, home: string, away: string, conferenceGame: boolean, protectedRivalry: boolean, neutral: boolean): SeasonGame =>
  ({ id: `${year}-${week}-${home}-${away}`, week, homeTeamId: home, awayTeamId: away, conferenceGame, protectedRivalry, seed: deriveSeed(save.careerSeed, year, week, home, away, 'season-game'), gameType: 'REGULAR', result: null, ...(neutral ? { neutral: true } : {}) });

const isRival = (a: string, b: string) => [...ANNUAL_RIVALS, ...CONFERENCE_RIVALS].some(([x, y]) => key(x, y) === key(a, b));
/** The real 2026 schedule. */
export function realSchedule(save: CareerSave, year: number): SeasonGame[] {
  return REAL.filter((g) => save.programs[g.h] || save.programs[g.a]).map((g) => gameOf(save, year, g.w, g.h, g.a, !!g.c, isRival(g.h, g.a), !!g.n));
}
/** Where a neutral-site game of the real 2026 season was played (8 Oct, round-2 tester: Kansas-Arizona State, a Big 12
 *  game, read only "Neutral site" - it is in London). The data's site, shortened to the stadium and city; null when the
 *  data has none (a later year's schedule, a conference championship). */
export function realSite(game: SeasonGame): string | null {
  if (!game.id.startsWith(`${(schedule2026 as { year: number }).year}-`)) return null;
  const g = REAL.find((x) => x.w === game.week && x.h === game.homeTeamId && x.a === game.awayTeamId);
  return g?.n && g.site ? g.site.split(', ').slice(0, 2).join(', ') : null;
}

interface Edge { a: string; b: string; conf: boolean; rival: boolean; kind: 'conf' | 'p4' | 'guest' | 'annual'; home?: string; neutral?: boolean }

/** A schedule for a year after 2026, to the real pattern (see the top). */
export function patternSchedule(save: CareerSave, year: number): SeasonGame[] {
  const rng = createRng(deriveSeed(save.careerSeed, year, 'pattern-schedule'));
  const rand = () => rng.next();
  const ids = Object.keys(save.programs).sort(), conf = (id: string) => save.programs[id]?.conference ?? '';
  const pattern = schedulePattern(save);
  const user = save.userTeamId, picks = save.season?.nextSeasonOocSelections ?? [], pickVenue = save.season?.nextSeasonOocVenues ?? {};
  const edges: Edge[] = [], has = new Set<string>();
  const add = (e: Edge) => { has.add(key(e.a, e.b)); edges.push(e); };
  const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };

  // 1. conference games: each program its 2026 count, the protected rivalries first
  for (const c of ['SEC', 'Big Ten', 'ACC', 'Big 12']) {
    const members = ids.filter((id) => conf(id) === c);
    for (let attempt = 0; attempt < 400; attempt++) {
      const left: Record<string, number> = Object.fromEntries(members.map((id) => [id, pattern[id]!.conf]));
      const made: Edge[] = [], used = new Set<string>();
      for (const [a, b] of CONFERENCE_RIVALS) if (left[a]! > 0 && left[b]! > 0 && conf(a) === c && conf(b) === c) { made.push({ a, b, conf: true, rival: true, kind: 'conf' }); used.add(key(a, b)); left[a]!--; left[b]!--; }
      let ok = true;
      while (ok && members.some((id) => left[id]! > 0)) {
        const a = members.filter((id) => left[id]! > 0).sort((x, y) => left[y]! - left[x]! || rand() - 0.5)[0]!;
        const opts = shuffle(members.filter((b) => b !== a && left[b]! > 0 && !used.has(key(a, b)))).sort((x, y) => left[y]! - left[x]!);
        const b = opts[0]; if (!b) { ok = false; break; }
        made.push({ a, b, conf: true, rival: false, kind: 'conf' }); used.add(key(a, b)); left[a]!--; left[b]!--;
      }
      if (ok) { made.forEach(add); break; }
      if (attempt === 399) throw new Error(`Could not make the ${c} schedule`);
    }
  }
  // 2. the annual non-conference rivals
  const ooc: Record<string, Pattern> = Object.fromEntries(ids.map((id) => [id, { ...pattern[id]! }]));
  for (const [a, b] of ANNUAL_RIVALS) {
    if (!save.programs[a]) continue;
    add({ a, b, conf: false, rival: true, kind: 'annual', ...(isGuest(b) ? { home: undefined } : {}) });
    if (save.programs[b]) { ooc[a]!.p4--; ooc[b]!.p4--; } else ooc[a]![GUESTS.get(b)?.subdivision === 'FCS' ? 'fcs' : 'fbs']--;
  }
  // 3. the user's picks take the user's open dates; the rest of the user's dates keep the user's pattern
  const mine = ooc[user]!;
  const guestPicks: string[] = [];
  picks.forEach((opp, i) => {
    if (has.has(key(user, opp))) return;
    const v = isGuest(opp) ? 'HOME' : pickVenue[opp] ?? 'HOME', home = v === 'AWAY' ? opp : user;
    void i;
    if (save.programs[opp]) {
      add({ a: user, b: opp, conf: false, rival: false, kind: 'p4', home, neutral: v === 'NEUTRAL' });
      mine.p4--; const them = ooc[opp]!;
      if (them.p4 > 0) them.p4--; else if (them.fcs > 0) them.fcs--; else them.fbs--;
    } else { guestPicks.push(opp); add({ a: user, b: opp, conf: false, rival: false, kind: 'guest', home: user }); if (GUESTS.get(opp)?.subdivision === 'FCS') mine.fcs--; else mine.fbs--; }
  });
  // (more picks of one kind than the pattern had: the other kinds give up the dates)
  for (const k of ['p4', 'fbs', 'fcs'] as const) while (mine[k] < 0) { mine[k]++; const give = (['fcs', 'fbs', 'p4'] as const).find((x) => x !== k && mine[x] > 0); if (give) mine[give]--; }
  // 4. the other Power Four non-conference games: paired across conferences
  for (let attempt = 0; ; attempt++) {
    const left: Record<string, number> = Object.fromEntries(ids.map((id) => [id, Math.max(0, ooc[id]!.p4)]));
    const total = Object.values(left).reduce((a, b) => a + b, 0);
    if (total % 2) { const odd = ids.filter((id) => id !== user && left[id]! > 0); const t = odd[Math.floor(rand() * odd.length)]!; left[t]!--; ooc[t]!.p4--; ooc[t]!.fbs++; }
    const made: Edge[] = [], used = new Set(has);
    let ok = true;
    while (ok && ids.some((id) => left[id]! > 0)) {
      const a = ids.filter((id) => left[id]! > 0).sort((x, y) => left[y]! - left[x]! || rand() - 0.5)[0]!;
      const b = shuffle(ids.filter((x) => x !== a && left[x]! > 0 && !used.has(key(a, x)) && (conf(x) !== conf(a) || conf(a) === 'Independent')))[0];
      if (!b) { ok = false; break; }
      made.push({ a, b, conf: false, rival: false, kind: 'p4' }); used.add(key(a, b)); left[a]!--; left[b]!--;
    }
    if (ok) { made.forEach(add); break; }
    if (attempt > 200) {   // (a last unmatched pair: it plays a Group of Five school instead)
      for (const id of ids) if (left[id]! > 0) { ooc[id]!.fbs += left[id]!; ooc[id]!.p4 -= left[id]!; }
      made.forEach(add); break;
    }
  }
  // 5. the Group of Five and FCS schools: the nearer the likelier, no school more than three times a year
  const guestUse = new Map<string, number>(guestPicks.map((g) => [g, 1]));
  for (const id of shuffle(ids.slice())) {
    for (const sub of ['FBS', 'FCS'] as const) {
      const n = Math.max(0, sub === 'FCS' ? ooc[id]!.fcs : ooc[id]!.fbs);
      for (let k = 0; k < n; k++) {
        const state = save.programs[id]!.state;
        const pool = [...GUESTS.values()].filter((g) => g.subdivision === sub && !has.has(key(id, g.id)) && (guestUse.get(g.id) ?? 0) < 3);
        const weight = (g: (typeof pool)[number]) => (g.state === state ? 5 : 1) / (1 + (guestUse.get(g.id) ?? 0));
        let r = rand() * pool.reduce((a, g) => a + weight(g), 0), pick = pool[0]!;
        for (const g of pool) { r -= weight(g); if (r <= 0) { pick = g; break; } }
        guestUse.set(pick.id, (guestUse.get(pick.id) ?? 0) + 1);
        add({ a: id, b: pick.id, conf: false, rival: false, kind: 'guest', home: id });
      }
    }
  }
  // 6. the weeks: rivalry weekend last, non-conference games early, conference games from late September
  const pref = (e: Edge): number[] => {
    const all = Array.from({ length: WEEKS }, (_, i) => i + 1);
    const jitter = new Map(all.map((w) => [w, rand()]));
    const cost = (w: number) => e.kind === 'annual' ? (w === WEEKS ? 0 : w === WEEKS - 1 ? 1 : 5 + w / 100)
      : e.rival && e.conf ? (w >= 9 ? 0.5 : 2) + jitter.get(w)!
        : e.kind === 'conf' ? (w >= 4 ? 1 : 3) + jitter.get(w)!
          : e.kind === 'guest' && GUESTS.get(e.b)?.subdivision === 'FCS' ? (w <= 3 ? 0.5 : w === 11 || w === 12 ? 1.2 : 3) + jitter.get(w)!
            : (w <= 4 ? 0.5 : 2.5) + jitter.get(w)!;
    const was = REAL_WEEK.get(key(e.a, e.b));
    return all.sort((x, y) => cost(x) - (x === was ? 0.6 : 0) - (cost(y) - (y === was ? 0.6 : 0)));
  };
  const order = edges.map(pref);
  const weeks = Array<number>(edges.length).fill(0), busy = new Map<string, Set<number>>();
  const taken = (id: string) => busy.get(id) ?? new Set<number>();
  const remaining = new Set(edges.map((_, i) => i));
  // (the rivalries keep their real weekend: the Cocktail Party, the Red River game, rivalry weekend)
  edges.forEach((e, i) => {
    const w = REAL_WEEK.get(key(e.a, e.b));
    if (!e.rival || !w || taken(e.a).has(w) || taken(e.b).has(w)) return;
    weeks[i] = w; remaining.delete(i);
    const a = taken(e.a), b = taken(e.b); a.add(w); b.add(w); busy.set(e.a, a); busy.set(e.b, b);
  });
  let steps = 0;
  const place = (): boolean => {
    if (!remaining.size) return true;
    if (++steps > 400000) return false;
    let pick = -1, opts: number[] = [];
    for (const i of remaining) {
      const e = edges[i]!, a = taken(e.a), b = taken(e.b);
      const o = order[i]!.filter((w) => !a.has(w) && !b.has(w));
      if (pick < 0 || o.length < opts.length) { pick = i; opts = o; if (!o.length) break; }
    }
    if (!opts.length) return false;
    const e = edges[pick]!; remaining.delete(pick);
    for (const w of opts) {
      weeks[pick] = w;
      const a = taken(e.a), b = taken(e.b); a.add(w); b.add(w); busy.set(e.a, a); busy.set(e.b, b);
      if (place()) return true;
      a.delete(w); b.delete(w);
    }
    remaining.add(pick); return false;
  };
  if (!place()) throw new Error(`Could not fit the ${year} games into ${WEEKS} weeks`);
  // 7. home and away: small schools visit; a pair that met last year swaps; otherwise the program with fewer home games
  const last = new Map<string, SeasonGame>();
  for (const g of save.season?.schedule ?? []) if (!g.gameType || g.gameType === 'REGULAR') last.set(key(g.homeTeamId, g.awayTeamId), g);
  const homes = new Map<string, number>();
  const games: SeasonGame[] = [];
  const idx = edges.map((_, i) => i).sort((x, y) => Number(!!edges[y]!.home) - Number(!!edges[x]!.home) || Number(last.has(key(edges[y]!.a, edges[y]!.b))) - Number(last.has(key(edges[x]!.a, edges[x]!.b))) || rand() - 0.5);
  for (const i of idx) {
    const e = edges[i]!, prev = last.get(key(e.a, e.b));
    let home = e.home ?? (isGuest(e.b) ? e.a : isGuest(e.a) ? e.b : undefined);
    if (!home && prev) home = prev.homeTeamId === e.a ? e.b : e.a;
    if (!home) home = (homes.get(e.a) ?? 0) <= (homes.get(e.b) ?? 0) ? e.a : e.b;
    const away = home === e.a ? e.b : e.a;
    homes.set(home, (homes.get(home) ?? 0) + 1);
    const neutral = !!e.neutral || NEUTRAL_PAIRS.has(key(e.a, e.b)) || (e.kind === 'annual' && (e.a === 'navy' || e.b === 'navy'));
    games.push(gameOf(save, year, weeks[i]!, home, away, e.conf, e.rival, neutral));
  }
  return games;
}

/** The regular season for a year: the real one in 2026, the pattern after. */
export function regularSeason(save: CareerSave, year: number): SeasonGame[] {
  return (year === 2026 ? realSchedule(save, year) : patternSchedule(save, year)).sort((a, b) => a.week - b.week || a.id.localeCompare(b.id));
}
