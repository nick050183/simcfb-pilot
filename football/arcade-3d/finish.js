// Terminal interpretation belongs to presentation; never add a simulator event.
export function resolveFinish(data){
 const last=data.frames.at(-1),dead=data.events.findLast(e=>e.type==='DEAD_BALL');
 const tackle=data.events.findLast(e=>e.type==='TACKLED'||e.type==='SACK');
 const qb=data.events.findLast(e=>e.type==='QB_FINISH'&&e.tick>=last.tick-2);
 if(qb&&qb.tick>=(tackle?.tick??-1)&&dead?.reason==='tackled'&&qb.finish==='slide')
  return {...qb,type:'QB_SLIDE',participants:[]};
 if(tackle)return tackle;
 // Old saved films lack finish metadata: the dead-ball reason still owns the result.
 // (a `settled` frame's owner is the viewer's, motion.js settleCatch: the simulator ended the play before he had it)
 if(dead?.reason==='tackled'&&last.owner>=0&&!last.settled){
  const actor=last.owner,participants=last.contacts.filter(([a,b,k])=>k===1&&(a===actor||b===actor)).map(([a,b])=>a===actor?b:a);
  return {...dead,type:qb?.finish==='dive'?'QB_DIVE':'TACKLED',actor,participants};
 }
 return undefined;
}
