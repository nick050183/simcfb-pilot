import {contactProfile} from './contact-vocabulary.js';
const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x);};
// Small authored inputs, clearly labelled as studies. All bodies are drawn by
// the same contact selection/blending code used in production replay.
export function contactStudy(id,seed=1){
 const profile=contactProfile(id);if(!profile)throw Error('Unknown contact study');
 const wrap=profile.family==='wrap',pop=profile.family==='pop',hz=60,on=1.05,m=profile.motion;
 const hold=wrap?1.55:pop?.34:profile.family==='throw'?.48+m.split*.32:profile.family==='drag'?.54+m.split*.26:.30+m.split*.35;
 const duration=Math.round((on+hold)*hz)/hz;
 const approach=profile.approach==='any'?(profile.index%2?'side':'front'):profile.approach;
 const normal=approach==='side'?[-1,0]:approach==='rear'?[0,1]:[0,-1],offset=normal.map(v=>-v*.80);
 const runnerSpeed=pop?4.4:approach==='rear'?2.8:2.1,closing=pop?9.4:4.2;
 const run=[0,runnerSpeed],def=[run[0]+normal[0]*closing,run[1]+normal[1]*closing];
 const force=m.action==='chase'?1.15:m.action==='shove'?.92:m.action==='stumble'?.32:.60;
 const drive=[normal[0]*force,normal[1]*force+(approach==='rear'?.55:.15)];
 const point=(t,i)=>{
  const at=i?offset:[0,0],v=i?def:run;
  if(t<on)return at.map((x,k)=>x+v[k]*(t-on));
  const u=t-on;
  if(pop){const hit=ease(u/.36);return at.map((x,k)=>x+normal[k]*(i?.12:.64)*hit);}
  const turn=ease(u/hold)*m.pivot*(profile.family==='turn'||profile.family==='throw'?.40:.12),cx=offset[0]*.5,cy=offset[1]*.5;
  const px=at[0]-cx,py=at[1]-cy;
  return [cx+px*Math.cos(turn)-py*Math.sin(turn)+drive[0]*u,cy+px*Math.sin(turn)+py*Math.cos(turn)+drive[1]*u];
 };
 const frames=[];
 for(let tick=0;tick<=Math.round(duration*hz);tick++){
  const t=tick/hz,contact=t>=on&&(!pop||t<on+2/hz),players=[0,1].map(i=>{const p=point(t,i),q=point(Math.min(duration,t+1/hz),i);return [...p,(q[0]-p[0])*hz,(q[1]-p[1])*hz,0,-1,1,contact?3:0,0,0];});
  frames.push({tick,owner:0,flight:false,ball:[...players[0].slice(0,2),1],players,contacts:contact?[[1,0,pop?2:1]]:[]});
 }
 const events=[{tick:Math.round(on*hz),type:'FIRST_CONTACT',actor:1,target:0,participants:[]}];
 if(!wrap)events.push({tick:Math.round(duration*hz),type:'TACKLED',actor:0,target:-1,participants:[1]});
 return {id:'contact:'+id,title:profile.label,contactVariant:id,actors:[{id:'RB',team:'offense'},{id:'MIKE',team:'defense'}],frames,events,outcome:{kind:'DEAD_BALL',yards:0},seed,appearanceSeed:seed,hz,duration,goalLine:15,originX:26.665,intents:['RUN'],playType:'run',practice:true};
}
