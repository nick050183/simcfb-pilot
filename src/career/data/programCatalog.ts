// SimCFB: the 68 Power Four programs come from programs.json (simcfb/tools/build-programs.cjs): identity and
// staffs from the 2026 coaches file, rosters from the reviewed V7 rosters. Everything below is the August catalog.
import programsJson from './programs.json';
import type {
  CoachRole,
  CollegeProgram,
  ProgramCoach,
  ProgramColors,
  ProgramConference,
  ProgramLocation,
  ProgramPlayer,
} from './programTypes';

interface RosterTeamJson {
  readonly id: string;
  readonly sourceSchool: string;
  readonly displayName: string;
  readonly nickname: string;
  readonly conference: ProgramConference;
  readonly city: string;
  readonly state: string;
  readonly colors: ProgramColors;
  readonly roster: readonly ProgramPlayer[];
}

interface CoachTeamJson extends Omit<RosterTeamJson, 'roster'> {
  readonly coaches: readonly ProgramCoach[];
}

interface RosterFileJson { readonly teams: readonly RosterTeamJson[] }
interface CoachFileJson { readonly teams: readonly CoachTeamJson[] }

/** Static campus coordinates: no geocoder, network call, or user location is involved. */
const LOCATIONS: Readonly<Record<string, ProgramLocation>> = {
  'boston-college': { latitude: 42.3355, longitude: -71.1685 }, california: { latitude: 37.8719, longitude: -122.2585 },
  clemson: { latitude: 34.6834, longitude: -82.8374 }, duke: { latitude: 36.0014, longitude: -78.9382 },
  'florida-state': { latitude: 30.4383, longitude: -84.2807 }, 'georgia-tech': { latitude: 33.7756, longitude: -84.3963 },
  louisville: { latitude: 38.2158, longitude: -85.7585 }, miami: { latitude: 25.7215, longitude: -80.2684 },
  'north-carolina': { latitude: 35.9049, longitude: -79.0469 }, 'nc-state': { latitude: 35.7847, longitude: -78.6821 },
  pittsburgh: { latitude: 40.4444, longitude: -79.9608 }, smu: { latitude: 32.8426, longitude: -96.7849 },
  stanford: { latitude: 37.4275, longitude: -122.1697 }, syracuse: { latitude: 43.0392, longitude: -76.1351 },
  virginia: { latitude: 38.0336, longitude: -78.5080 }, 'virginia-tech': { latitude: 37.2296, longitude: -80.4139 },
  'wake-forest': { latitude: 36.1355, longitude: -80.2792 }, illinois: { latitude: 40.1020, longitude: -88.2272 },
  indiana: { latitude: 39.1688, longitude: -86.5186 }, iowa: { latitude: 41.6611, longitude: -91.5302 },
  maryland: { latitude: 38.9869, longitude: -76.9426 }, michigan: { latitude: 42.2780, longitude: -83.7382 },
  'michigan-state': { latitude: 42.7018, longitude: -84.4822 }, minnesota: { latitude: 44.9778, longitude: -93.2650 },
  nebraska: { latitude: 40.8136, longitude: -96.7026 }, northwestern: { latitude: 42.0565, longitude: -87.6753 },
  'ohio-state': { latitude: 40.0067, longitude: -83.0305 }, 'penn-state': { latitude: 40.7982, longitude: -77.8599 },
  purdue: { latitude: 40.4259, longitude: -86.9081 }, rutgers: { latitude: 40.5008, longitude: -74.4474 },
  oregon: { latitude: 44.0448, longitude: -123.0726 }, ucla: { latitude: 34.0689, longitude: -118.4452 },
  usc: { latitude: 34.0224, longitude: -118.2851 }, washington: { latitude: 47.6553, longitude: -122.3035 },
  wisconsin: { latitude: 43.0766, longitude: -89.4125 }, arizona: { latitude: 32.2319, longitude: -110.9501 },
  'arizona-state': { latitude: 33.4242, longitude: -111.9281 }, baylor: { latitude: 31.5489, longitude: -97.1131 },
  byu: { latitude: 40.2518, longitude: -111.6493 }, ucf: { latitude: 28.6024, longitude: -81.2001 },
  cincinnati: { latitude: 39.1329, longitude: -84.5150 }, colorado: { latitude: 40.0076, longitude: -105.2659 },
  houston: { latitude: 29.7199, longitude: -95.3422 }, 'iowa-state': { latitude: 42.0266, longitude: -93.6465 },
  kansas: { latitude: 38.9543, longitude: -95.2558 }, 'kansas-state': { latitude: 39.1974, longitude: -96.5847 },
  'oklahoma-state': { latitude: 36.1156, longitude: -97.0584 }, tcu: { latitude: 32.7096, longitude: -97.3628 },
  'texas-tech': { latitude: 33.5843, longitude: -101.8782 }, utah: { latitude: 40.7649, longitude: -111.8421 },
  'west-virginia': { latitude: 39.6480, longitude: -79.9697 }, alabama: { latitude: 33.2098, longitude: -87.5692 },
  arkansas: { latitude: 36.0687, longitude: -94.1749 }, auburn: { latitude: 32.5934, longitude: -85.4952 },
  florida: { latitude: 29.6516, longitude: -82.3248 }, georgia: { latitude: 33.9519, longitude: -83.3576 },
  kentucky: { latitude: 38.0307, longitude: -84.5040 }, lsu: { latitude: 30.4133, longitude: -91.1800 },
  mississippi: { latitude: 34.3665, longitude: -89.5192 }, 'mississippi-state': { latitude: 33.4552, longitude: -88.7944 },
  missouri: { latitude: 38.9517, longitude: -92.3341 }, oklahoma: { latitude: 35.2226, longitude: -97.4395 },
  'south-carolina': { latitude: 34.0007, longitude: -81.0348 }, tennessee: { latitude: 35.9544, longitude: -83.9295 },
  texas: { latitude: 30.2849, longitude: -97.7341 }, 'texas-am': { latitude: 30.6187, longitude: -96.3365 },
  vanderbilt: { latitude: 36.1447, longitude: -86.8027 }, 'notre-dame': { latitude: 41.7056, longitude: -86.2353 },
};

function parse<T>(raw: string, label: string): T {
  try { return JSON.parse(raw) as T; }
  catch (error) { throw new Error(`Invalid ${label} JSON: ${String(error)}`); }
}

function coachRecord(team: CoachTeamJson): Readonly<Record<CoachRole, ProgramCoach>> {
  const result = Object.fromEntries(team.coaches.map((coach) => [coach.role, coach])) as Partial<Record<CoachRole, ProgramCoach>>;
  for (const role of ['HC', 'OC', 'DC'] as const) {
    if (result[role] === undefined) throw new Error(`${team.id} has no ${role}`);
  }
  return result as Readonly<Record<CoachRole, ProgramCoach>>;
}

export function buildProgramCatalog(
  rosterFiles: readonly RosterFileJson[],
  coachFile: CoachFileJson,
): readonly CollegeProgram[] {
  const rosters = rosterFiles.flatMap((file) => file.teams);
  const rosterById = new Map<string, RosterTeamJson>();
  for (const team of rosters) {
    if (rosterById.has(team.id)) throw new Error(`Duplicate roster program ID: ${team.id}`);
    if (team.roster.length !== 105) throw new Error(`${team.id} has ${team.roster.length} players; expected 105`);
    rosterById.set(team.id, team);
  }
  const coachIds = new Set<string>();
  const programs = coachFile.teams.map((team): CollegeProgram => {
    if (coachIds.has(team.id)) throw new Error(`Duplicate program ID: ${team.id}`);
    coachIds.add(team.id);
    const roster = rosterById.get(team.id);
    if (roster === undefined) throw new Error(`Program ${team.id} has no roster`);
    const location = LOCATIONS[team.id];
    if (location === undefined) throw new Error(`Program ${team.id} has no map location`);
    rosterById.delete(team.id);
    return { ...team, roster: roster.roster, location, coaches: coachRecord(team) };
  });
  const orphan = rosterById.keys().next().value as string | undefined;
  if (orphan !== undefined) throw new Error(`Roster ${orphan} has no program`);
  return programs.sort((a, b) => a.displayName.localeCompare(b.displayName));
}

interface ProgramsFile { readonly medians: Readonly<Record<string, number>>; readonly teams: readonly (CoachTeamJson & { readonly abbr: string; readonly roster: readonly ProgramPlayer[] })[] }
const FILE = programsJson as unknown as ProgramsFile;
/** Canonical runtime catalog: the 68 programs, each with its full 105-man roster and its staff. */
export const PROGRAMS = buildProgramCatalog([{ teams: FILE.teams }], { teams: FILE.teams });
export const PROGRAM_BY_ID = new Map(PROGRAMS.map((program) => [program.id, program]));
/** Each program's short name (UGA, OSU, ND). */
export const PROGRAM_ABBR: Readonly<Record<string, string>> = Object.fromEntries(FILE.teams.map((t) => [t.id, t.abbr]));
/** The sim's unit scale: each rating group's median starters' overall at the start of the career (see build-programs.cjs). */
export const UNIT_MEDIANS: Readonly<Record<string, number>> = FILE.medians;
export const PROGRAM_CATALOG_ISSUES: readonly string[] = [];
