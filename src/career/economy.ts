import type { CareerOffer, CareerProgramState, CareerSave, BudgetSummary } from './types';

export function activeReservations(offers: readonly CareerOffer[], teamId: string): number {
  return offers.filter((offer)=>offer.teamId===teamId&&offer.status==='ACTIVE').reduce((sum,offer)=>sum+offer.amount,0);
}
// SimCFB (5 Oct): an offer to a high-school recruit is free; his NIL is reserved only once he COMMITS to you (and is
// payroll once he signs). Portal and coach offers still reserve their money while they stand.
// (6 Oct: a commitment made in the season is paid from NEXT year's money - his NIL starts when he enrolls, when this
// year's seniors are gone - so in the season it comes out of `nextYear`, not out of this year's `available`. From the
// new year's offseason on, this year is next year and both count it.)
const IN_SEASON = new Set(['REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF', 'SCHEDULE_SELECTION']);
/** NEXT YEAR'S MONEY, AS FAR AS THE SEASON KNOWS IT: the career's donor (state.ts) pays a set sum through a set season, so
 *  while he still pays next year his money is certain and counts in full; the rest is about half of this year's money
 *  beyond the base, bowls, boosters and the donor left out. (10 Oct, overnight testers: a donor-start Kansas State showed
 *  $13.1M of room in week 7 against $29.2M real - the first year's donor money sits in the budget but not in the bonus
 *  (createCareer), and from the new year on progression.ts puts it in the bonus, so only half of it counted - and the staff
 *  stopped recruiting.) */
function nextYearMoney(save: Partial<Pick<CareerSave,'year'>>, program: CareerProgramState): { donor: number; extra: number } {
  const donor=save.year!==undefined&&program.donor&&save.year+1<=program.donor.through?program.donor.pay:0;
  // (the bonus holds this year's donor money only once the new year set it, with the boosters' money: boosterPay is set then)
  const donorNow=program.boosterPay===undefined?0:program.donorPay??0;
  return { donor,extra:((program.scheduleRevenueBonus??0)-(program.boosterPay??0)-(program.postseasonPay??0)-donorNow)*.5 };
}
export function budgetSummary(save: Pick<CareerSave,'players'|'offers'>&Partial<Pick<CareerSave,'recruits'|'phase'|'year'>>, program: CareerProgramState): BudgetSummary {
  const coachPayroll=Object.values(program.staff).reduce((sum,coach)=>sum+(coach?.salary??0),0)+(program.deadMoney??0);
  let playerPayroll=0,seniors=0;for(const id of program.roster){const p=save.players[id];if(!p)continue;playerPayroll+=p.salary;if(p.class==='SR')seniors+=p.salary;}
  const committedIds=new Set((save.recruits??[]).filter(r=>r.committedTeamId===program.id&&r.signingStatus!=='SIGNED').map(r=>r.id));
  let committed=0,other=0,portalOut=0;
  for(const offer of save.offers){if(offer.teamId!==program.id||offer.status!=='ACTIVE')continue;if(offer.kind==='PORTAL'){portalOut+=offer.amount;continue;}if(offer.kind==='RECRUIT'){if(committedIds.has(offer.targetId))committed+=offer.amount;}else other+=offer.kind==='COACH'&&offer.coachRole?Math.max(0,offer.amount-(program.staff[offer.coachRole]?.salary??0)):offer.amount;}
  const season=!!save.phase&&IN_SEASON.has(save.phase);
  const reserved=other+(season?0:committed),next=season?nextYearMoney(save,program):null;
  return { annualBudget:program.annualBudget,coachPayroll,playerPayroll,reserved,available:program.annualBudget-coachPayroll-playerPayroll-reserved,
    // (next year's budget is not known in the season - its scheduling money is not set - so count half of this year's;
    // the donor's in full while he pays next year)
    nextYear:(next?program.basePersonnelBudget+next.donor+next.extra:program.annualBudget)-(coachPayroll-(program.deadMoney??0))-(playerPayroll-(season?seniors:0))-other-committed,committed,portalOut };/* (a buyout is this year's only: round-2 tester 8) */
}
/** Next year's room line by line (9 Oct, the owner: "Not quite sure how it is even calculated"): budget + donor + extra
 *  - coaches - players - committed - coachOffers = budgetSummary's nextYear. In the season `budget` is the program's base,
 *  `donor` the donor's pay while he pays next year (`donorThrough` his last season) and `extra` half of this year's money
 *  beyond the base, bowls, boosters and the donor left out; from the offseason on `budget` is this year's. */
export interface RoomBreakdown { readonly season: boolean; readonly budget: number; readonly donor: number; readonly donorThrough: number | null; readonly extra: number; readonly coaches: number; readonly players: number; readonly seniors: number; readonly committed: number; readonly coachOffers: number; readonly nextYear: number }
export function roomBreakdown(save: Parameters<typeof budgetSummary>[0], program: CareerProgramState): RoomBreakdown {
  const b=budgetSummary(save,program),season=!!save.phase&&IN_SEASON.has(save.phase);
  let seniors=0;if(season)for(const id of program.roster){const p=save.players[id];if(p?.class==='SR')seniors+=p.salary;}
  const next=season?nextYearMoney(save,program):{donor:0,extra:0};
  return { season,budget:season?program.basePersonnelBudget:program.annualBudget,donor:next.donor,donorThrough:next.donor?program.donor!.through:null,extra:next.extra,
    coaches:b.coachPayroll-(program.deadMoney??0),players:b.playerPayroll-seniors,seniors,committed:b.committed,coachOffers:b.reserved-(season?0:b.committed),nextYear:b.nextYear };
}
/** All of a program's open portal bids together may come to this many times the money it has available. */
export const PORTAL_BID_CAP = 1.5;
/** What a CPU program keeps back in the portal, as a share of its budget (6 Oct): with free bids it spent down to 2% and
 *  the transfers it signed kept their pay, so the next year it had nothing for raises - its underpaid players left and
 *  nobody could afford them (1,500 walk-ons by the second year). With this cushion it keeps about what it used to. */
export const CPU_PORTAL_CUSHION = 0.06;
export const cpuPortalReserve = (program: CareerProgramState): number => Math.round(program.annualBudget * CPU_PORTAL_CUSHION);
export function reserveOffer(save: CareerSave, offer: Omit<CareerOffer,'id'|'status'>): CareerSave {
  if (!Number.isFinite(offer.amount)||offer.amount<0) throw new Error('Offer amount must be non-negative');
  // (overnight 7 Oct: a portal bid was accepted for a player not in the portal)
  if (offer.kind==='PORTAL'&&!(save.portal??[]).some((e)=>e.playerId===offer.targetId)) throw new Error('That player is not in the transfer portal');
  const program=save.programs[offer.teamId]; if(program===undefined) throw new Error(`Unknown program ${offer.teamId}`);
  const existing=save.offers.find((item)=>item.teamId===offer.teamId&&item.targetId===offer.targetId&&item.kind===offer.kind&&item.status==='ACTIVE');
  // (overnight 7 Oct: offer 10x the ask, wait for the commitment, then cut it - four committed 5-stars signed for $0. A
  // recruit who committed to the user did so at that price: it can be raised, not cut)
  if (offer.kind==='RECRUIT'&&existing&&offer.teamId===save.userTeamId&&offer.amount<existing.amount&&(save.recruits??[]).some((r)=>r.id===offer.targetId&&r.committedTeamId===offer.teamId)) throw new Error(`He committed to you at $${Math.round(existing.amount/1e4)/100}M: you can raise his offer, not cut it`);
  // (a recruiting offer is free to make, but not beyond the whole year's budget. A portal bid is free too (6 Oct, the
  // user: "when I bid on a player I lose that NIL but I may not win") - his money is taken when he picks you - but all
  // of a program's open bids together may come to at most PORTAL_BID_CAP times what it has available. Anything else
  // must fit what is left.)
  if(offer.kind==='PORTAL'){const b=budgetSummary(save,program),out=b.portalOut-(existing?.amount??0);
    if(out+offer.amount>Math.max(0,b.available)*PORTAL_BID_CAP)throw new Error(`Your open portal bids would come to more than ${PORTAL_BID_CAP}x the $${Math.round(Math.max(0,b.available)/1e5)/10}M you have available`);}
  else{const available=offer.kind==='RECRUIT'?program.annualBudget:budgetSummary(save,program).available+(existing?.amount??0);
  if(offer.amount>available) throw new Error(offer.kind==='RECRUIT'?'That offer is more than your whole budget for the year':`${program.displayName} cannot reserve an offer above its available budget`);}
  const offers=save.offers.filter((item)=>item!==existing);
  offers.push({...offer,id:`${offer.kind.toLowerCase()}-${offer.teamId}-${offer.targetId}`,status:'ACTIVE'});
  return {...save,offers};
}
export function releaseOffer(save: CareerSave, offerId: string, status: 'LOST'|'WITHDRAWN'): CareerSave { return {...save,offers:save.offers.map((offer)=>offer.id===offerId?{...offer,status}:offer)}; }

