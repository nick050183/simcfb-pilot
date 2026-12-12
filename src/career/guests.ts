// SimCFB: the teams outside the Power Four that the 68 programs play (Group of Five and FCS: guests.json, built by
// tools/build-guests.cjs from the V7 rosters). They are opponents only - nobody coaches them, recruits for them or
// ranks them, and their rosters stay as they are - so they live outside save.programs. The engine plays them like any
// team (the same unit scale), and the schedule, the polls and the screens ask here for what they need.
import guestsJson from './data/guests.json';
import { buildSimTeam, type SimSide } from './simTeams';
import type { CareerSave } from './types';

export interface GuestPlayer { id: string; name: string; position: string; overall: number; depthIndex: number; ratings: Record<string, number> }
export interface GuestTeam {
  id: string; sourceSchool: string; abbr: string; subdivision: 'FBS' | 'FCS'; conference: string; city: string; state: string;
  colors: { primary: string; secondary: string }; tier: string; roster: GuestPlayer[];
}
export const GUESTS: ReadonlyMap<string, GuestTeam> = new Map((guestsJson as { teams: GuestTeam[] }).teams.map((t) => [t.id, t]));
export const isGuest = (id: string) => GUESTS.has(id);
/** How a guest's brand rates next to a program's clout (what a game against them pays, how the polls see them). */
export const guestClout = (g: GuestTeam) => (g.subdivision === 'FCS' ? 18 : g.tier === 'STRONG' ? 48 : 38);

// THE GROUP OF FIVE'S STRENGTH (6 Oct): a guest's units come from its own roster on the Power Four's stretched scale
// (simTeams toSim: 1.5x around the Power Four median), which puts a Group of Five team about 13 points of every unit below
// a Power Four one; it won 2.7% of its games against them, by an average of 42 points. In real life the Group of Five
// takes about one in six (the Mountain West went 3-17 against the Power Four in 2024) and the FCS about none. The FBS
// guests play G5_LIFT points better in every unit: the Power Four wins about 84% of those games (FCS games unchanged,
// about 98%).
export const G5_LIFT = 5;
const sides = new Map<string, SimSide>();
/** A guest as the engine's team (cached: their rosters do not change). */
export function guestSimSide(id: string): SimSide {
  let side = sides.get(id);
  if (!side) {
    const g = GUESTS.get(id); if (!g) throw new Error(`Unknown team ${id}`);
    const { team, ids } = buildSimTeam({ id, sourceSchool: g.sourceSchool, displayName: g.sourceSchool, nickname: '', conference: g.subdivision, colors: g.colors, clout: guestClout(g), abbr: g.abbr }, g.roster as never);
    if (g.subdivision === 'FBS') {
      for (const k of Object.keys(team.ratings) as (keyof typeof team.ratings)[]) team.ratings[k] = Math.min(99, team.ratings[k] + G5_LIFT);
      const v = Object.values(team.ratings); team.ovr = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
    }
    side = { team, ids, prep: {} };
    sides.set(id, side);
  }
  return side;
}
/** A guest's strength on the polls' 1-99 roster scale (rosterPower: the best 22 players' average overall, mostly). */
export function guestPower(id: string): number {
  const g = GUESTS.get(id)!;
  const o = g.roster.map((p) => p.overall).sort((a, b) => b - a), top = o.slice(0, 22), rest = o.slice(22);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  // (a Group of Five team plays G5_LIFT better on the stretched unit scale: that over 1.5 on this one)
  return Math.round(avg(top) * 0.8 + (rest.length ? avg(rest) : avg(top) - 6) * 0.2 + (g.subdivision === 'FBS' ? G5_LIFT / 1.5 : 0));
}

/** Who a team id is, for the screens: a program or a guest. */
export interface TeamLook { id: string; school: string; abbr: string; colors: { primary: string; secondary: string; accent?: string }; conference: string; guest: boolean }
export function teamLook(save: CareerSave, id: string): TeamLook {
  const p = save.programs[id];
  if (p) return { id, school: p.sourceSchool, abbr: (p as unknown as { abbr?: string }).abbr ?? p.sourceSchool.slice(0, 4).toUpperCase(), colors: p.colors, conference: p.conference, guest: false };
  const g = GUESTS.get(id);
  if (g) return { id, school: g.sourceSchool, abbr: g.abbr, colors: g.colors, conference: g.subdivision === 'FCS' ? 'FCS' : g.conference.replace(/ Conference$/, ''), guest: true };
  return { id, school: id, abbr: id.slice(0, 4).toUpperCase(), colors: { primary: '#334155', secondary: '#CBD5E1' }, conference: '', guest: true };
}
