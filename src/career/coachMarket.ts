import type { CoachRatings, CoachRole } from './data/programTypes';
import type { CareerCoach } from './types';
import { eventRng, integer, pick } from './rng';
import { FIRST_NAMES, LAST_NAMES } from './names';

// (6 Oct: the low ends - a weak head coach for $0.5-1.6M, a weak coordinator for $0.2-0.5M, like a Group of Five staff -
// so a program short of money can always fill a seat; the prices from 50 / 65 up are unchanged)
const HC_POINTS: readonly (readonly [number,number])[] = [[25,400_000],[35,800_000],[45,1_600_000],[50,3_000_000],[60,4_000_000],[70,5_200_000],[80,7_000_000],[90,9_800_000],[95,11_500_000],[99,13_500_000]];
const COORD_POINTS: readonly (readonly [number,number])[] = [[35,150_000],[45,250_000],[55,400_000],[65,600_000],[70,800_000],[75,1_000_000],[80,1_300_000],[85,1_700_000],[90,2_200_000],[95,3_000_000],[99,3_750_000]];

function salaryAt(score: number, points: readonly (readonly [number,number])[]): number {
  if (score <= points[0]![0]) return points[0]![1];
  for (let i=1;i<points.length;i+=1) { const a=points[i-1]!; const b=points[i]!; if(score<=b[0]) return Math.round((a[1]+(score-a[0])/(b[0]-a[0])*(b[1]-a[1]))/50_000)*50_000; }
  return points[points.length-1]![1];
}

export function coachMarketScore(role: CoachRole, ratings: CoachRatings): number {
  if (role === 'HC') return ratings.motivator*.45 + ratings.recruiter*.25 + ratings.offenseDeveloper*.15 + ratings.defenseDeveloper*.15;
  return (role === 'OC' ? ratings.offenseDeveloper : ratings.defenseDeveloper)*.75 + ratings.recruiter*.15 + ratings.motivator*.10;
}
export function coachSalary(role: CoachRole, ratings: CoachRatings): number { return salaryAt(coachMarketScore(role, ratings), role === 'HC' ? HC_POINTS : COORD_POINTS); }

const FIRST = FIRST_NAMES;
const LAST = LAST_NAMES;

/** CHEAP COACHES ALWAYS ON THE MARKET (6 Oct, the user: "there needs to be some cheap scrubs... we don't want a whole
 *  dynasty to crash because of some stupid nonsense"): at least four coaches out of work for each job at a low price
 *  (head coach up to $1.6M, coordinator up to $450K), weak ones, topped up whenever there are fewer. */
export const CHEAP: Readonly<Record<CoachRole, number>> = { HC: 1_600_000, OC: 450_000, DC: 450_000 };
/** (round-2 tester 8: the id came from the pool's size and could repeat a coach already hired - a clone on the user's staff
 *  and in the pool at once) */
function uniqueCoachId(save: { programs?: Record<string, { staff: Partial<Record<CoachRole, { id: string }>> }> }, pool: readonly CareerCoach[], base: string): string {
  const taken = new Set(pool.map((c) => c.id)); for (const p of Object.values(save.programs ?? {})) for (const c of Object.values(p.staff)) if (c) taken.add(c.id);
  let id = base, k = 2; while (taken.has(id)) id = `${base}-${k++}`; return id;
}
export function ensureCheapCoaches<S extends { careerSeed: number; year: number; unemployedCoaches: CareerCoach[]; programs?: Record<string, { staff: Partial<Record<CoachRole, { id: string }>> }> }>(save: S): S {
  let pool = save.unemployedCoaches, added = 0;
  for (const role of ['HC', 'OC', 'DC'] as const) {
    const have = pool.filter((c) => (role === 'HC' || c.backgroundRole === role || c.backgroundRole === (role === 'OC' ? 'OFFENSIVE' : 'DEFENSIVE')) && coachSalary(role, c.ratings) <= CHEAP[role]).length;
    for (let i = have; i < 4; i++) {
      const rng = eventRng(save.careerSeed, save.year, role, 'cheap-coach', i, pool.length);
      const ratings: CoachRatings = role === 'HC' ? { motivator: integer(rng, 28, 48), recruiter: integer(rng, 28, 50), offenseDeveloper: integer(rng, 35, 60), defenseDeveloper: integer(rng, 35, 60) }
        : role === 'OC' ? { offenseDeveloper: integer(rng, 42, 60), defenseDeveloper: integer(rng, 30, 50), recruiter: integer(rng, 28, 55), motivator: integer(rng, 28, 55) }
        : { offenseDeveloper: integer(rng, 30, 50), defenseDeveloper: integer(rng, 42, 60), recruiter: integer(rng, 28, 55), motivator: integer(rng, 28, 55) };
      const askingSalary = coachSalary(role, ratings);
      pool = [...pool, { id: uniqueCoachId(save, pool, `coach-cheap-${save.year}-${role}-${i}`), name: `${pick(rng, FIRST)} ${pick(rng, LAST)}`, backgroundRole: role === 'HC' ? 'HC' : role === 'OC' ? 'OFFENSIVE' : 'DEFENSIVE', role: null, ratings, salary: 0, askingSalary, currentTeamId: null, reputation: Math.round(coachMarketScore(role, ratings)), almaMaterTeamId: null, preferredTeamIds: [], homeState: null, contractStartYear: 0, contractEndYear: 0 }];
      added++;
    }
  }
  return added ? { ...save, unemployedCoaches: pool } : save;
}

export function generateCoachPool(seed: number): CareerCoach[] {
  return Array.from({length:120},(_,index) => {
    const rng=eventRng(seed,'coach-pool',index); const group=index<30?'HC':index<75?'OFFENSIVE':'DEFENSIVE';
    const ratings: CoachRatings = group==='HC' ? { motivator:integer(rng,50,94),recruiter:integer(rng,40,94),offenseDeveloper:integer(rng,45,90),defenseDeveloper:integer(rng,45,90) }
      : group==='OFFENSIVE' ? { offenseDeveloper:integer(rng,65,97),defenseDeveloper:integer(rng,35,60),recruiter:integer(rng,35,92),motivator:integer(rng,40,88) }
      : { offenseDeveloper:integer(rng,35,60),defenseDeveloper:integer(rng,65,97),recruiter:integer(rng,35,92),motivator:integer(rng,40,88) };
    const role: CoachRole=group==='HC'?'HC':group==='OFFENSIVE'?'OC':'DC';
    const askingSalary=coachSalary(role,ratings);
    return { id:`coach-free-${index+1}`,name:`${pick(rng,FIRST)} ${pick(rng,LAST)}`,backgroundRole:group,role:null,ratings,salary:0,askingSalary,currentTeamId:null,reputation:Math.round(coachMarketScore(role,ratings)),almaMaterTeamId:null,preferredTeamIds:[],homeState:null,contractStartYear:0,contractEndYear:0 };
  });
}

