// Large motion beats shared by generic athletes. No paired clip or live root motion.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x);};
export const ACTIONS={
 clamp:{lean:.40,sink:.09,stage:.25,arm:'cover',leg:'compact'},
 cinch:{lean:.72,sink:.24,stage:.15,arm:'waist',leg:'knee-fold'},
 post:{lean:.28,sink:.04,stage:.34,arm:'one-post',leg:'split'},
 squeeze:{lean:.53,sink:.16,stage:.20,arm:'forearm',leg:'stagger'},
 regrip:{lean:.44,sink:.10,stage:.28,arm:'repost',leg:'offset'},
 hammer:{lean:.88,sink:.29,stage:.45,arm:'forearm',leg:'knee-fold'},
 shove:{lean:.32,sink:.03,stage:.38,arm:'high-low',leg:'heel-fold'},
 press:{lean:.67,sink:.18,stage:.27,arm:'repost',leg:'split'},
 chase:{lean:.80,sink:.09,stage:.40,arm:'one-post',leg:'long-trail'},
 stumble:{lean:.48,sink:.13,stage:.14,arm:'one-post',leg:'cross-step'},
 snap:{lean:.95,sink:.28,stage:.13,arm:'cross',leg:'knee-fold'},
 pull:{lean:.35,sink:.23,stage:.20,arm:'waist',leg:'trail'},
 peel:{lean:.60,sink:.08,stage:.30,arm:'cross',leg:'offset'},
 wheel:{lean:.52,sink:.12,stage:.28,arm:'forearm',leg:'cross-step'},
 roll:{lean:.82,sink:.25,stage:.54,arm:'cover',leg:'scissor'},
 chop:{lean:1.03,sink:.33,stage:.37,arm:'waist',leg:'compact'},
 ankle:{lean:1.12,sink:.27,stage:.56,arm:'one-post',leg:'long-trail'},
 scoop:{lean:.96,sink:.32,stage:.18,arm:'waist',leg:'knee-fold'},
 launch:{lean:.18,sink:-.04,stage:.20,arm:'high-low',leg:'trail'},
 glance:{lean:.55,sink:.05,stage:.53,arm:'cross',leg:'scissor'}
};
// action / pad level / committed pivot / time of the support beat / base width /
// follow-through. These are authored choices; they are not random perturbations.
const legacy={
 wrap:[
 ['clamp',.91,.05,.30,.26,'follow','Square rib clamp; tall base and both forearms tight'],
 ['cinch',.69,.02,.42,.24,'follow','Deep waist cinch; hips sink before the squeeze'],
 ['post',.86,.48,.24,.38,'post','One extended arm, outside leg posted wide'],
 ['squeeze',.90,-.18,.34,.30,'kneel','Split stance; short chest squeeze and recovery knee'],
 ['wheel',.82,.65,.40,.31,'follow','Shoulder leads into a rib clamp and half-step wheel'],
 ['chop',.57,.06,.46,.21,'kneel','Thigh-height clamp; very low pads and narrow base'],
 ['pull',.76,-.30,.44,.24,'follow','Rear belt-line lock; sit hips back under tension'],
 ['press',.87,.22,.26,.34,'post','One high palm and one low arm; hold a wide base'],
 ['scoop',.65,-.16,.48,.22,'kneel','Dip under the arms, then rise into the squeeze'],
 ['regrip',.96,-.38,.35,.28,'follow','Open one elbow, replace the hand, then drive']],
 pop:[
 ['shove',.94,.04,.25,.32,'brace','Square chest recoil; both feet spread on separation'],
 ['glance',.85,.62,.32,.24,'post','Single shoulder turns the ribs; defender stays tall'],
 ['launch',.92,-.22,.20,.22,'brace','Dip then rise through pads; trailing foot lifts'],
 ['chop',.62,.08,.42,.25,'kneel','Low pad hit; knees buckle before the torso follows'],
 ['post',.91,-.38,.30,.40,'post','Braced chest strike; wide planted outside leg'],
 ['peel',.84,.90,.36,.28,'brace','Cross-body recoil; free arm sweeps across the chest'],
 ['chase',.84,.18,.23,.24,'follow','Long-stride shoulder strike and forward follow-through'],
 ['stumble',.88,-.58,.49,.29,'kneel','First a recovery step, then the heel folds underneath'],
 ['hammer',.73,.34,.28,.25,'brace','Compact short-lever hit; abrupt shoulder buckle'],
 ['roll',.75,-.85,.44,.33,'post','Rib glance tips onto one hip; hitter runs past']],
 push:[
 ['hammer',.77,.04,.34,.32,'kneel','Two palms press down; both knees fold together'],
 ['peel',.83,.67,.39,.26,'follow','Near shoulder folds first; free arm reaches to turf'],
 ['post',.92,-.42,.48,.40,'post','One stiff post holds; runner tips over the planted heel'],
 ['chase',.66,.09,.30,.25,'follow','Low pads drive through; long trailing leg and prone finish'],
 ['wheel',.88,1.08,.44,.34,'post','One arm steers across the body into an outside hip landing'],
 ['press',.80,-.20,.37,.38,'brace','Forearm presses chest; blocker holds a wide square base'],
 ['stumble',.87,.36,.52,.30,'follow','Catch balance with a short step, then fold forward'],
 ['cinch',.68,-.82,.53,.36,'kneel','Hip-line pressure sinks one side to a knee'],
 ['glance',.91,.85,.25,.29,'post','Quick shoulder check; separate immediately to the side'],
 ['regrip',.82,-.12,.46,.27,'follow','Two successive palm extensions finish the drive']],
 drag:[
 ['chase',.83,.05,.38,.24,'follow','Trailing waist clamp stretches both bodies forward'],
 ['cinch',.62,.64,.48,.23,'kneel','Near hip is pulled low; runner folds over one knee'],
 ['pull',.88,-.28,.43,.32,'follow','Rib grip loads backward before the feet give way'],
 ['peel',.84,1.00,.39,.35,'post','One arm pulls across ribs; defender posts the other arm'],
 ['chop',.55,.14,.47,.20,'kneel','Trailing grip slips down to the thighs; low collapse'],
 ['wheel',.76,-1.00,.52,.29,'follow','Waist tension winds up, then unwinds onto the outside hip'],
 ['chase',.79,.53,.28,.38,'follow','Long side reach; runner stretches a free hand ahead'],
 ['stumble',.91,-.52,.51,.34,'kneel','Runner takes a saving step before the body pull wins'],
 ['regrip',.73,.38,.44,.25,'follow','Trailing hand changes level, then pulls the belt line'],
 ['squeeze',.68,-.10,.32,.21,'kneel','Close chest-to-back squeeze; compact knees finish low']],
 turn:[
 ['post',.88,.95,.31,.41,'post','Plant wide, turn the shoulders, stay standing over the fall'],
 ['hammer',.71,-.58,.43,.26,'kneel','Quarter turn stops at a knee-first downward fold'],
 ['wheel',.87,1.24,.48,.30,'follow','Rib clamp carries a broad wheel through the landing'],
 ['cinch',.56,-.28,.34,.22,'kneel','Hip contact collapses the near leg with very little spin'],
 ['chase',.82,.16,.26,.37,'follow','Diagonal drive through; both bodies extend instead of spinning'],
 ['squeeze',.67,-.88,.55,.21,'kneel','Low squeeze holds briefly, then pivots around a compact base'],
 ['peel',.92,1.05,.36,.40,'post','Outside arm sweeps across; defender releases upright'],
 ['stumble',.84,-.48,.53,.34,'brace','Two-stage balance loss: save the step, then turn down'],
 ['roll',.63,.74,.41,.25,'follow','Low shoulder rolls through contact into a side landing'],
 ['wheel',.78,-1.18,.28,.38,'kneel','Cross-step changes support early; fast turn and kneeling finish']]
};
export function legacyMotion(family,index){return motionFrom(legacy[family][index]);}
export function motionFrom(row){const [action,level,pivot,split,width,follow,cue]=row;return Object.freeze({action,level,pivot,split,width,follow,cue});}
export function contactBeat(profile){return ACTIONS[profile.motion?.action]||ACTIONS.clamp;}
export function contactPivot(profile,owner=true){return (profile.motion?.pivot??profile.turn)*(owner?1:.55);}
export function engageMotion(base,profile,{age=0,owner=false,side=1}={}){
 const m=profile.motion,a=contactBeat(profile);if(!m)return base;
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]}},w=ease(age/.22);
 if(owner){
  if(profile.family==='wrap'){
   const shapes=[[.99,.18,0,[-.30,.34,-.20]],[.70,.73,.03,[-.42,.20,-.30]],[.90,.43,-.24,[-.54,.41,-.04]],[.77,-.06,.10,[-.20,.24,.10]],[.83,.57,.26,[-.10,.38,-.14]],[.66,.95,0,[-.40,.56,-.20]],[.94,.76,.06,[-.42,.36,-.32]],[.98,.12,.28,[-.16,.35,.25]],[1.01,-.12,-.13,[-.46,.20,.10]],[.80,.46,-.25,[-.38,.52,-.11]]];
   const [hip,lean,roll,hand]=shapes[profile.index];p.hip[2]+=(hip-p.hip[2])*w*.8;p.lean+=(lean-p.lean)*w*.85;p.roll+=roll*w;p.head[0]+=(Math.max(0,lean)*.55-p.head[0])*w;
   p.hands.L=p.hands.L.map((v,k)=>v+(hand[k]-v)*w);p.twist+=m.pivot*.28*w;
  }else{p.lean+=((['shove','launch','pull'].includes(m.action)?-.18:a.lean*.62)-p.lean)*w*.5;p.hip[2]-=Math.max(0,a.sink)*.40*w;p.roll+=side*m.pivot*.16*w;}
  return p;
 }
 p.hip[2]+=(m.level-p.hip[2])*w;p.lean+=(a.lean-p.lean)*w;p.twist+=m.pivot*.34*w;p.roll+=side*(m.action==='glance'?.16:.035)*w;
 p.head[0]=p.head[0]*(1-w)+a.lean*.62*w;
 const push=['shove','press','hammer','post'].includes(m.action),pull=['pull','peel','snap'].includes(m.action),cycle=m.action==='regrip'?Math.sin(Math.PI*clamp((age-.25)/.35)):0;
 for(const [s,sign]of [['L',-1],['R',1]]){
  const asymmetric=s==='L'&&(m.action==='post'||m.action==='peel'||m.action==='ankle');
  const h=push?-.06: m.level<.65?-.52:-.28;
  const target=[sign*(asymmetric?.48:push?.30:.23),push?.53:pull?.22:.43,h+(s==='L'&&m.action==='press'?.25:0)];
  target[1]-=s==='L'?cycle*.22:0;p.hands[s]=p.hands[s].map((v,k)=>v+(target[k]-v)*w);p.elbows[s]=[sign*.90,push?.15:-.12,-.22];
 }
 return p;
}
// A support beat separates load, loss of balance and ground contact. The middle
// pose is a knee buckle, high recoil, long reach or pivot depending on the action.
// firstBeat: the least time in seconds the first beat (into the middle pose) may take. The whole fall keeps its
// length and the second beat gives up the difference (motion.js works it out from how far the body travels).
export function contactSequence(base,rest,profile,{age=0,owner=false,side=1,brace=false,blend,firstBeat=0}){
 if(!profile?.motion)return blend(base,rest,ease(age/(profile?.duration||.4)));
 const m=profile.motion,a=contactBeat(profile),duration=brace?Math.max(.42,profile.duration):profile.duration,u=clamp(age/duration),split=Math.max(m.split,Math.min(.70,firstBeat/duration));
 base={...base,body:{...base.body,center:false,centerBlend:base.body.center?1:0}};
 rest={...rest,body:{...rest.body,center:false,centerBlend:rest.body.center?1:0}};
 const key=blend(base,rest,brace?.40:a.stage);
 key.hip[2]=owner?Math.max(.37,base.hip[2]-a.sink*1.45):m.level;
 key.lean=owner?(m.action==='launch'||m.action==='shove'?-.22:m.action==='pull'?-.12:a.lean*.66):a.lean;
 key.twist+=m.pivot*(owner?.35:.20);key.roll+=side*(m.action==='glance'||m.action==='peel'?.22:.06);
 key.head[0]=Math.max(.05,key.lean*.50);
 if(owner){
  key.hands.L=m.action==='snap'||m.action==='hammer'?[-.35,.52,-.48]:m.action==='stumble'?[-.50,.50,-.12]:m.action==='launch'?[-.45,.28,.18]:[-.37,.46,-.30];key.ball='tuckR';
 }else{
  const push=['shove','press','post','hammer'].includes(m.action),h=m.level<.66?-.53:push?.02:-.23;
  key.hands={L:[-m.width,push?.56:.24,h],R:[m.width,push?.53:.27,h-.07]};
 }
 const lead=side>0?'L':'R',back=lead==='L'?'R':'L';
 key.feet[lead]=[lead==='L'?-m.width:m.width,m.action==='stumble'?.44:.22,.07];
 key.feet[back]=[back==='L'?-m.width:m.width,m.action==='chase'||m.action==='ankle'?-.55:-.26,m.action==='launch'?.30:.10];
 if(m.action==='chop'||m.action==='cinch'||m.action==='snap'||m.action==='scoop'){key.hip[2]=Math.min(key.hip[2],.58);key.knees={...key.knees,[back]:[0,.3,-1]};}
 const p=u<split?blend(base,key,ease(u/split)):blend(key,rest,ease((u-split)/(1-split)));
 if(owner)p.ball='tuckR';return p;
}
