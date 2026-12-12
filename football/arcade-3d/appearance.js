export const buildFor=id=>/^(C|LG|RG|LT|RT|DT|NT|DE)(_|$)/.test(id)?'lineman':/^(QB|WR|CB|DB|SS|FS|S)(_|$)/.test(id)?'lean':'medium';
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
// What a player chooses to wear. Stable per player; never changes the play.
function gearFor(role,line,lean,h){
 const a=(h>>>3)%100,b=(h>>>9)%100,c=(h>>>15)%100,d=(h>>>21)%100,skill=/^(WR|CB|DB|S|SS|FS|RB)$/.test(role);
 return {
  visor:skill&&a<22,                                   // a tinted visor, skill players only
  towel:role==='QB'||role==='C'||(skill&&b<34),        // a towel in the belt
  sleeves:line?(a<70?0:2):a<52?0:a<70?2:a<86?1:3,      // 0 bare arms, 1 full sleeves, 2 forearm sleeves, 3 undershirt sleeves
  sleeveColour:b%3,                                    // black, white or team colour
  gloves:role==='QB'?0:line?1+(c%2):1+(c%3),           // 0 bare hands, then black, white or team colour
  socks:d<64?0:d<82?1:2,                               // 0 team over white, 1 all white, 2 all team colour
  cleats:c<58?0:1                                      // black or white
 };
}
// Small, repeatable differences belong to the athlete, not the animation frame.
export function appearanceFor(actor){
 const role=actor.id.split('_')[0],build=buildFor(actor.id),h=hash((actor.kitTeam??actor.team)+':'+actor.id);
 const variation=((h%1001)/1000-.5)*2,girth=1+variation*.035;
 const line=build==='lineman',lean=build==='lean';
 const inches={C:74,LG:76,RG:75,LT:77,RT:77,DT:74,NT:73,DE:76,TE:76,RB:70,FB:72,QB:75,WR:73,CB:71,DB:71,S:72,SS:72,FS:72,MIKE:73,WILL:73,SAM:74}[role]??73;
 const heightInches=inches+variation*.9;
 return {build,team:actor.team,role,heightInches,height:heightInches/73/(line?.99:lean?1.03:1),
  chest:(line?1.23:lean?.93:role==='TE'?1.04:1.075)*girth,
  depth:(line?1.20:lean?.94:role==='RB'?1.045:1.065)*girth,
  waist:(line?1.17:lean?.92:1.025)*girth,
  waistDepth:(line?1.19:lean?.92:1.04)*girth,
  arm:(line?1.14:lean?.91:role==='RB'?1.08:1.035)*girth,
  thigh:(line?1.15:lean?.93:role==='RB'?1.11:1.045)*girth,
  calf:(line?1.10:lean?.94:1.02)*girth,
  hand:line?1.025:lean?.97:1,foot:line?1.04:lean?.97:1,
  neckLift:line?.072:lean?.092:.085,skin:h%4,
  // the pro athlete: its own neck fit, and small stable differences in what each man wears
  neck:line?1.14:lean?.94:1,gear:gearFor(role,line,lean,h)};
}

// The pro athlete is built to real proportions, so its fit is its own (the first athlete's numbers above are kept
// for the 'classic' look). Chest width is not listed: the pads are fitted to the player's actual shoulder joints.
export function proLook(p){
 const line=p.build==='lineman',lean=p.build==='lean',r=p.role,back=r==='RB'||r==='FB',lb=/^(MIKE|WILL|SAM)$/.test(r),g=p.chest/(line?1.23:lean?.93:r==='TE'?1.04:1.075);
 return {...p,
  chest:1,depth:(line?1.16:lean?.93:back?1.03:1)*g,
  waist:(line?1.20:lean?.93:1)*g,waistDepth:(line?1.14:lean?.93:1)*g,belly:line?1.26:1,
  arm:(line?1.17:lean?.90:back?1.06:lb?1.05:1)*g,thigh:(line?1.16:lean?.93:back?1.08:lb?1.04:1)*g,calf:(line?1.12:lean?.93:1)*g,
  neck:line?1.16:lean?.93:1,hand:line?1.04:lean?.97:1,foot:line?1.04:lean?.97:1,neckLift:.045};
}
