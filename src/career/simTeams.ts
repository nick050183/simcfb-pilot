// SimCFB: a career program as the game engine's team. The depth chart is the coach's order at each position where he
// set one (program.depthChart), otherwise the players by overall (the best play); the sim's seven rating groups are their starters' average overall, stretched around the group's median
// at the start of the career exactly as game/build-teams.js does for the game's own teams (a median unit plays as an
// 82), so the simulation sees the same scale it was tuned on. Also: the names the box score will use, mapped back to
// player ids, and what practice bought for this game (PLAY_FOCUS familiarity on a play, MOTIVATE for this opponent),
// as rating points the engine adds when that play is called or for the whole game (engine opts.prep).
import { PROGRAMS, PROGRAM_ABBR, UNIT_MEDIANS } from './data/programCatalog';
import { PROGRAM_ECONOMICS } from './data/programEconomics';
import type { CareerPlayer, CareerSave } from './types';
import { guestSimSide } from './guests';
import { effectivePlanPoints, motivatorMultiplier } from './weekly';

export type Group = 'qb' | 'rb' | 'wr' | 'ol' | 'dl' | 'lb' | 'db';
const GROUPS: Record<Group, Record<string, number>> = { qb: { QB: 1 }, rb: { RB: 1 }, wr: { WR: 3, TE: 1 }, ol: { OT: 2, OG: 2, C: 1 }, dl: { DT: 2, EDGE: 2 }, lb: { LB: 3 }, db: { CB: 3, S: 2 } };
const KEEP: Record<string, number> = { QB: 2, RB: 3, FB: 1, WR: 5, TE: 2, DT: 4, EDGE: 3, LB: 4, CB: 4, S: 3, K: 1, P: 1 };
// how deep the engine's depth chart goes at each position (who can come in when a starter tires, engine.js SLOTS)
const BENCH: Record<string, number> = { QB: 3, RB: 4, WR: 6, TE: 3, OT: 4, OG: 4, C: 2, DT: 5, EDGE: 5, LB: 6, CB: 6, S: 4 };
const CENTER = 82, SPREAD = 1.5;
const toSim = (g: Group, ovr: number) => Math.round(Math.max(55, Math.min(99, CENTER + (ovr - (UNIT_MEDIANS[g] ?? 82)) * SPREAD)));
/** GENERATIONAL PLAYERS (7 Oct, the owner: "Cam Newton dragged a decent Auburn team to the title - our 99s are rare but not
 *  really that powerful"): the scale capped a quarterback's unit at 99 from about a 95 overall, so a 97 or a 99 played like a
 *  95. Above 92 overall a quarterback or running back counts every point twice, past the cap (GEN_CAP). */
const GEN_FROM = 92, GEN_K = 1, GEN_CAP = Number((globalThis as { SIMCFB_GEN_CAP?: number }).SIMCFB_GEN_CAP ?? 112);
const toSimStar = (g: Group, ovr: number) => (g === 'qb' || g === 'rb') && ovr > GEN_FROM
  ? Math.round(Math.min(GEN_CAP, CENTER + (ovr + (ovr - GEN_FROM) * GEN_K - (UNIT_MEDIANS[g] ?? 82)) * SPREAD)) : toSim(g, ovr);

export interface SimTeam {
  id: string; school: string; name: string; nickname: string; abbr: string; conference: string; tier: string;
  colors: { primary: string; secondary: string; accent?: string }; ovr: number; raw: Record<Group, number>; ratings: Record<Group, number>;
  kicker: { name: string; ovr: number; power: number; accuracy: number }; punter: { name: string; ovr: number; power: number; accuracy: number };
  players: Record<string, [string, number][]>;
  /** The depth chart the engine subs from (fatigue): each position's players in order, as [name, overall]. */
  depth: Record<string, [string, number][]>; spread: number;
}
export interface Prep { focus?: Record<string, number>; intensity?: number }
export interface SimSide { team: SimTeam; ids: Record<string, string>; prep: Prep }

const byOverall = (a: { overall: number; depthIndex: number; id: string }, b: { overall: number; depthIndex: number; id: string }) => b.overall - a.overall || a.depthIndex - b.depthIndex || a.id.localeCompare(b.id);
/** Players at a position in depth-chart order: the coach's order first (those still here), then the rest by overall. */
export function orderDepth<P extends { id: string; overall: number; depthIndex: number }>(players: readonly P[], order?: readonly string[]): P[] {
  const auto = players.slice().sort(byOverall);
  if (!order?.length) return auto;
  const rank = new Map(order.map((id, i) => [id, i]));
  const set = auto.filter((p) => rank.has(p.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  // (overnight 7 Oct: the coach's order outlived the offseason and every newcomer went to the back - an 81 QB third, an 87
  // DT fourth. The order stands among the players in it; a newcomer goes in ahead of the first one he is better than)
  const out = set.slice();
  for (const p of auto.filter((x) => !rank.has(x.id))) { const i = out.findIndex((x) => x.overall < p.overall); if (i < 0) out.push(p); else out.splice(i, 0, p); }
  return out;
}
/** A program's players at a position, in depth-chart order. */
export function depthChart(save: CareerSave, teamId: string, position: string): CareerPlayer[] {
  const program = save.programs[teamId]!;
  return orderDepth(program.roster.map((id) => save.players[id]!).filter((p) => p && p.position === position), program.depthChart?.[position]);
}
/** The user's order at a position (null: back to best first). */
export function setDepthChart(save: CareerSave, position: string, ids: string[] | null): CareerSave {
  const program = save.programs[save.userTeamId]!;
  const chart = { ...(program.depthChart ?? {}) };
  if (ids) chart[position] = ids; else delete chart[position];
  return { ...save, programs: { ...save.programs, [program.id]: { ...program, depthChart: chart } } };
}

interface TeamMeta { id: string; sourceSchool: string; displayName: string; nickname: string; conference: string; colors: SimTeam['colors']; clout: number; abbr?: string }
type RosterPlayer = Pick<CareerPlayer, 'id' | 'name' | 'position' | 'overall' | 'depthIndex' | 'ratings'>;
/** The engine's team from a program and its players (best first at each position). */
export function buildSimTeam(meta: TeamMeta, roster: readonly RosterPlayer[], chart?: Partial<Record<string, string[]>>): { team: SimTeam; ids: Record<string, string> } {
  const teamId = meta.id;
  const depth = (pos: string) => orderDepth(roster.filter((p) => p.position === pos), chart?.[pos]);
  const raw = {} as Record<Group, number>, ratings = {} as Record<Group, number>;
  for (const [g, need] of Object.entries(GROUPS) as [Group, Record<string, number>][]) {
    const o: number[] = [];
    for (const [pos, n] of Object.entries(need)) for (const p of depth(pos).slice(0, n)) o.push(p.overall);
    raw[g] = o.length ? Math.round((o.reduce((a, b) => a + b, 0) / o.length) * 10) / 10 : 50;
    ratings[g] = toSimStar(g, raw[g]);
  }
  // the names the engine and the box score use (unique on the team), and who they are
  const ids: Record<string, string> = {}, nameOf = new Map<string, string>();
  const named = (p: RosterPlayer) => {
    if (nameOf.has(p.id)) return nameOf.get(p.id)!;
    let name = p.name, k = 2;
    while (ids[name] && ids[name] !== p.id) name = `${p.name} ${k++}`;
    ids[name] = p.id; nameOf.set(p.id, name);
    return name;
  };
  const players: Record<string, [string, number][]> = {};
  for (const [pos, n] of Object.entries(KEEP)) players[pos] = depth(pos).slice(0, n).map((p) => [named(p), p.overall]);
  if (!players.RB.length) players.RB = players.QB.slice(0, 1);
  const deep: Record<string, [string, number][]> = {};
  for (const [pos, n] of Object.entries(BENCH)) deep[pos] = depth(pos).slice(0, n).map((p) => [named(p), p.overall]);
  if (!deep.RB.length) deep.RB = deep.QB.slice(0, 1);
  const k = depth('K')[0] ?? depth('P')[0], pu = depth('P')[0] ?? k;
  const vals = Object.values(ratings);
  const team: SimTeam = {
    id: teamId, school: meta.sourceSchool, name: meta.displayName, nickname: meta.nickname, abbr: meta.abbr ?? PROGRAM_ABBR[teamId] ?? meta.sourceSchool.slice(0, 4).toUpperCase(),
    conference: meta.conference, tier: meta.clout >= 90 ? 'ELITE' : meta.clout >= 75 ? 'STRONG' : 'SOLID', colors: { ...meta.colors },
    ovr: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), raw, ratings,
    kicker: k ? { name: named(k), ovr: k.overall, power: k.ratings.KST, accuracy: k.ratings.KAC } : { name: 'Kicker', ovr: 60, power: 60, accuracy: 60 },
    punter: pu ? { name: named(pu), ovr: pu.overall, power: pu.ratings.PST, accuracy: pu.ratings.PAC } : { name: 'Punter', ovr: 60, power: 60, accuracy: 60 },
    players, depth: deep, spread: SPREAD,
  };
  return { team, ids };
}
/** Every program at the start of a career, as the engine's teams (for picking a school). */
export function catalogTeams(): SimTeam[] {
  return PROGRAMS.map((p) => buildSimTeam({ ...p, clout: PROGRAM_ECONOMICS[p.id]?.clout ?? 70 }, p.roster).team);
}

/** A STARVED UNIT PAYS (7 Oct, testers 1 and 2): putting 0 into four units cost each only 1.65 rating points, so one plan
 *  (QB 9, OL 6, WR 6, the rest 0) beat every other against anyone - weekly.ts effectivePlanPoints. */
const starved = (focus: Record<string, number>): Record<string, number> => { const k = (globalThis as { SIMCFB_PLAN_DOWN?: number }).SIMCFB_PLAN_DOWN; return Object.fromEntries(Object.entries(focus).map(([u, v]) => [u, k === undefined ? effectivePlanPoints(v) : v < 3 ? 3 - (3 - v) * k : v])); };
export function simTeam(save: CareerSave, teamId: string, opponentId?: string): SimSide {
  if (!save.programs[teamId]) return driftedGuest(save, teamId);   // (a school outside the Power Four: guests.ts)
  const program = save.programs[teamId]!;
  // (the hurt sit out; a position short of the men the game needs on the field borrows from a related one - out of
  // position, and worse at it)
  const all = program.roster.map((id) => save.players[id]!).filter(Boolean);
  const roster = fillOutOfPosition(all.filter((p) => !(p.injury && p.injury.weeks > 0)));
  const { team, ids } = buildSimTeam(program, roster, program.depthChart);
  // this week's game plan (weekly.ts): the focus points and how much they count; none outside a game week
  const gp = program.preparation.gamePlan;
  void opponentId;
  return { team, ids, prep: gp ? { focus: starved(gp.focus), intensity: Math.round(gp.intensity * motivatorMultiplier(program.staff.HC?.ratings.motivator) * 100) / 100 } : {} };
}
/** Both sides of a game, ready for createGame(home, away, seed, { prep }). */
export function simMatchup(save: CareerSave, homeId: string, awayId: string) {
  const home = simTeam(save, homeId, awayId), away = simTeam(save, awayId, homeId);
  return { home, away, prep: { home: home.prep, away: away.prep }, ids: { home: home.ids, away: away.ids } };
}

/**
 * OUT OF POSITION (6 Oct, the user: "if you're down to one running back... once you get to the season you're going to
 * have to start playing people out of position at RB if he gets hurt"). Each position needs so many healthy men for the
 * game's personnel; short of them, the best of a related position that has men to spare plays there - the closest fit 8
 * points worse at it, anyone else 14. (He moves for the game; his own position keeps what it can spare.)
 */
const ON_FIELD: Readonly<Record<string, number>> = { QB: 1, RB: 2, FB: 1, WR: 4, TE: 2, OT: 2, OG: 2, C: 1, DT: 2, EDGE: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1, LS: 1 };
const FILL: Readonly<Record<string, readonly string[]>> = {
  QB: ['WR', 'RB', 'S'], RB: ['FB', 'WR', 'S', 'CB', 'LB'], FB: ['RB', 'TE', 'LB'], WR: ['TE', 'RB', 'CB', 'S'], TE: ['FB', 'OT', 'WR', 'LB'],
  OT: ['OG', 'C', 'DT'], OG: ['OT', 'C', 'DT'], C: ['OG', 'OT'], DT: ['EDGE', 'OG', 'OT', 'LB'], EDGE: ['DT', 'LB'], LB: ['S', 'EDGE', 'DT'],
  CB: ['S', 'WR'], S: ['CB', 'LB'], K: ['P'], P: ['K'], LS: ['C', 'TE', 'OG'],
};
export function fillOutOfPosition<P extends { id: string; position: string; overall: number }>(players: readonly P[]): P[] {
  const out = players.slice(); const count = (pos: string) => out.filter((p) => p.position === pos).length;
  for (const [pos, need] of Object.entries(ON_FIELD)) {
    let guard = 0;
    while (count(pos) < need && guard++ < need) {
      let best: { i: number; ovr: number } | null = null;
      (FILL[pos] ?? []).forEach((from, k) => {
        if (count(from) <= (ON_FIELD[from] ?? 1)) return;   // (a position gives only the men it can spare)
        out.forEach((p, i) => { if (p.position !== from) return; const ovr = p.overall - (k === 0 ? 8 : 14); if (!best || ovr > best.ovr) best = { i, ovr }; });
      });
      if (!best) break;
      const b = best as { i: number; ovr: number };
      out[b.i] = { ...out[b.i]!, position: pos, overall: Math.max(30, b.ovr) } as P;
    }
  }
  return out;
}

/** THE GUESTS KEEP PACE (round-2 tester 9): a Group of Five or FCS roster is fixed while the Power Four's talent rises (team
 *  ratings +5 in four years), so their upsets fell from 17% to 2% and FCS shutouts reached 40%. Each unit moves with the
 *  Power Four's average for it since the career began. */
const START = new Map<string, number>(); let driftKey = '', drift: Record<string, number> = {};
function leagueDrift(save: CareerSave): Record<string, number> {
  const key = `${save.careerId}|${save.year}`; if (key === driftKey) return drift;
  const avg = (teams: SimTeam[]) => { const out: Record<string, number> = {}; for (const g of Object.keys(GROUPS)) out[g] = teams.reduce((a, t) => a + t.ratings[g as Group], 0) / Math.max(1, teams.length); return out; };
  if (!START.size) for (const [g, v] of Object.entries(avg(catalogTeams()))) START.set(g, v);
  const now = avg(Object.keys(save.programs).map((id) => buildSimTeam(save.programs[id]!, save.programs[id]!.roster.map((pid) => save.players[pid]!).filter(Boolean), save.programs[id]!.depthChart).team));
  drift = Object.fromEntries(Object.entries(now).map(([g, v]) => [g, Math.round(v - (START.get(g) ?? v))])); driftKey = key;
  return drift;
}
function driftedGuest(save: CareerSave, teamId: string): SimSide {
  const side = guestSimSide(teamId), d = leagueDrift(save);
  if (!Object.values(d).some((v) => v)) return side;
  const ratings = Object.fromEntries(Object.entries(side.team.ratings).map(([g, v]) => [g, Math.max(40, Math.min(99, v + (d[g] ?? 0)))])) as Record<Group, number>;
  const vals = Object.values(ratings);
  return { ...side, team: { ...side.team, ratings, ovr: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) } };
}
