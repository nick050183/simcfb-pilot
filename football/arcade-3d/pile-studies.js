// Small repeatable inputs for the production pile presentation. No private rig.
const clamp=v=>Math.max(0,Math.min(1,v)),ease=v=>{v=clamp(v);return v*v*(3-2*v);};
export const PILE_STUDIES=[['3-hold','Three players · held upright'],['5-drive','Five players · forward drive'],['8-wheel','Eight players · side pressure'],['11-collapse','Eleven players · crush & collapse'],['5-release','Five players · runner escapes']];
export function pileStudy(kind='5-drive',seed=10){
 const count=Number(kind.split('-')[0]),release=kind.endsWith('release'),hold=kind.endsWith('hold'),wheel=kind.endsWith('wheel');
 if(!PILE_STUDIES.some(([id])=>id===kind))throw Error('Unknown pile study');
 const hz=60,duration=release?5.0:4.4;
 const slots=[['RB','offense',0,0,1.22],['MIKE','defense',-.40,.67,1.22],['WILL','defense',.43,.66,1.43],['FB','offense',-.44,-.70,1.80],['TE_R','offense',.43,-.77,2.05],['SAM','defense',-.96,.16,2.25],['DT_L','defense',.93,.33,2.45],['S','defense',.12,1.30,2.60],['LG','offense',-.99,-.64,2.75],['RG','offense',.99,-.71,2.91],['C','offense',-.10,-1.44,3.03]].slice(0,count);
 const actors=slots.map(s=>({id:s[0],team:s[1]})),events=[];
 const position=(t,i)=>{
  const s=slots[i],on=s[4],before=Math.max(0,on-t),u=clamp((t-1.2)/3),theta=wheel?u*.45:0;
  const drive=hold?.06:wheel?.24:.48,flow=Math.max(0,t-1.22)*drive;
  const side=s[1]==='defense'?1:-1;
  let x=s[2]*Math.cos(theta)-s[3]*Math.sin(theta),y=s[2]*Math.sin(theta)+s[3]*Math.cos(theta)+flow;
  x+=Math.sign(s[2])*before*.38;y+=side*before*(i===0?2.4:1.8);
  if(release&&t>3.20){const age=t-3.20;if(i===0){x+=ease(age/.48)*.85;y+=age*4.1;}else {x+=Math.sign(s[2])*.24*ease(age/.35);y+=.08*ease(age/.35);}}
  return [x,y];
 };
 const frames=[];
 for(let tick=0;tick<=duration*hz;tick++){
  const t=tick/hz,players=slots.map((s,i)=>{const p=position(t,i),prev=position(Math.max(0,t-1/hz),i);return [...p,(p[0]-prev[0])*hz,(p[1]-prev[1])*hz,0,0,1,0,0,0];});
  const contacts=[];
  if(!release||t<3.2)for(let i=1;i<slots.length;i++){
   if(t<slots[i][4])continue;
   if([1,2,5,6].includes(i))contacts.push([i,0,1]);
   else if(i===3)contacts.push([3,1,0]);else if(i===4)contacts.push([4,2,0]);
   else contacts.push([i,i===7?1:i===8?3:i===9?4:3,0]);
  }
  frames.push({tick,owner:0,flight:false,ball:[...players[0].slice(0,2),1],players,contacts});
 }
 for(const i of [1,2,5,6].filter(i=>i<count))events.push({tick:Math.round(slots[i][4]*hz),type:'WRAP',actor:i,target:0,participants:[]});
 if(release)for(const i of [1,2])events.push({tick:192,type:'BROKEN_TACKLE',actor:i,target:0,participants:[],wasWrapped:true});
 else if(!hold)events.push({tick:duration*hz,type:'TACKLED',actor:0,target:-1,participants:[1,2,5,6].filter(i=>i<count)});
 return {id:'pile:'+kind,title:PILE_STUDIES.find(([id])=>id===kind)[1],actors,frames,events,outcome:{kind:'DEAD_BALL',yards:0},seed,appearanceSeed:seed,hz,duration,goalLine:15,originX:26.665,intents:['RUN'],playType:'run',practice:true};
}
