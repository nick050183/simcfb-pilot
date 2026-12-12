import type { CollegeProgram } from './data/programTypes';
import type { AffinityPersonality, RecruitOrigin } from './types';
import { deriveSeed } from './rng';
import { PROGRAM_ECONOMICS } from './data/programEconomics';

const BORDERS: Readonly<Record<string, readonly string[]>>={
 FL:['GA','AL'],TX:['OK','AR','LA'],GA:['FL','AL','TN','NC','SC'],CA:['OR','NV','AZ'],OH:['MI','IN','KY','WV','PA'],AL:['FL','GA','TN','MS'],NC:['VA','TN','GA','SC'],
 LA:['TX','AR','MS'],MS:['LA','AR','TN','AL'],VA:['NC','TN','KY','WV','MD','DC'],IL:['WI','IA','MO','KY','IN'],PA:['NY','NJ','DE','MD','WV','OH'],TN:['KY','VA','NC','GA','AL','MS','AR','MO'],
 AZ:['CA','NV','UT','CO'],MD:['VA','WV','PA','DE','DC'],MI:['OH','IN','WI'],IA:['MN','WI','IL','MO','NE','SD'],NJ:['NY','PA','DE'],SC:['NC','GA'],UT:['AZ','CO','WY','ID','NV'],
};
export function distanceMiles(lat1:number,lon1:number,lat2:number,lon2:number):number{const r=3959,dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180;const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;return 2*r*Math.asin(Math.sqrt(a));}
function geography(distance:number):number{return distance<=25?70:distance<=75?50:distance<=150?35:distance<=300?22:distance<=600?10:0;}
function temperature(personality:AffinityPersonality):number{return personality==='HOMEBODY'?12:personality==='BALANCED'?19:28;}

// (cloutOf: the programs' pull as it stands now - winning raises it; the catalog's is where the career started)
export function nativeAffinity(origin: Pick<RecruitOrigin,'homeState'|'homeLat'|'homeLon'>, personality:AffinityPersonality, programs:readonly CollegeProgram[], recruitSeed:number, cloutOf?:(id:string)=>number|undefined): Readonly<Record<string,number>> {
  const scored=programs.map(program=>{
    const distance=distanceMiles(origin.homeLat,origin.homeLon,program.location.latitude,program.location.longitude);
    const regional=program.state===origin.homeState?22:(BORDERS[origin.homeState]?.includes(program.state)?8:0);
    const jitter=(deriveSeed(recruitSeed,program.id,'affinity')%1601)/100-8;
    return {id:program.id,score:geography(distance)+regional+Math.max(0,(cloutOf?.(program.id)??PROGRAM_ECONOMICS[program.id]?.clout??70)-70)*.25+jitter};
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,12);
  const max=scored[0]?.score??0; const weights=scored.map(item=>({...item,weight:Math.exp((item.score-max)/temperature(personality))})); const total=weights.reduce((sum,item)=>sum+item.weight,0);
  let entries=weights.map(item=>({id:item.id,exact:item.weight/total*100,value:Math.floor(item.weight/total*100)})).filter(item=>item.exact>=.7);
  const base=entries.reduce((sum,item)=>sum+item.value,0); let remaining=100-base;
  entries=entries.sort((a,b)=>(b.exact-b.value)-(a.exact-a.value)||a.id.localeCompare(b.id));
  for(let i=0;i<remaining;i+=1) entries[i%entries.length]!.value+=1;
  return Object.fromEntries(entries.filter(item=>item.value>0).map(item=>[item.id,item.value]));
}
