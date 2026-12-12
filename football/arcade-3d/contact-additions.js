import {ACTIONS,motionFrom} from './contact-motions.js';
// Fifty additional authored contacts. Names describe animation variants, not
// fifty new coaching techniques. Heights and leverage remain football scale.
// (The shoestring's split was 0.24: its ankle action puts the runner more than half way to the turf in that first
// beat, and 0.24 of 0.42 s dropped his head 1.1 m in a tenth of a second. A man tripped at the ankles topples; the
// pitch now takes 0.45 of the fall, the whole fall still 0.42 s. 4 Oct.)
const rows=`
long-arm-shove|Long-arm shove|push|front|shove|0.94|0.05|0.24|0.43|post|0.43|Full arm extension sends runner back; defender remains tall
near-pad-jab|Near-pad jab|push|side|post|0.91|0.44|0.22|0.28|post|0.35|Quick single palm at near pad; free arm stays tucked
cross-chest-shunt|Cross-chest shunt|push|side|press|0.86|-0.84|0.37|0.37|brace|0.46|Palms travel across the chest; runner is shunted sideways
belt-line-press|Belt-line press|push|front|cinch|0.55|0.12|0.51|0.36|kneel|0.52|Very low two-hand pressure; runner folds over belt line
back-pad-send|Back-pad send|push|rear|chase|0.90|0.08|0.28|0.30|post|0.40|Two hands at back pads; runner pitches forward and separates
outside-hip-bump|Outside-hip bump|push|side|glance|0.72|0.38|0.28|0.42|post|0.37|Hip-level bump leaves the hitter upright and wide
brake-and-shove|Brake and shove|push|front|stumble|0.95|-0.27|0.55|0.42|brace|0.59|Set the brakes before extending; runner catches a step then drops
downward-pad-press|Downward pad press|push|any|hammer|0.63|0.31|0.44|0.29|kneel|0.47|High hands press down as defender sinks into a knee
repost-and-send|Repost and send|push|side|regrip|0.87|-0.61|0.49|0.35|post|0.56|First palm checks the runner; second extension sends him away
chest-drive-release|Chest drive release|push|front|press|0.76|0.00|0.32|0.25|follow|0.49|Compact shoulder drive ends with hands opening off the chest
pad-clamp-snap|Pad clamp snap-down|throw|front|snap|0.80|0.09|0.44|0.29|kneel|0.52|Clamp below pads, pull sharply down, catch body on one knee
rib-pull-across|Rib pull across|throw|side|peel|0.86|1.16|0.39|0.39|post|0.51|Ribs pulled across defender; outside arm posts while runner drops
waist-draw-down|Waist draw-down|throw|front|pull|0.66|-0.10|0.54|0.23|kneel|0.58|Sink hips and draw waist inward; compact knee-first collapse
under-arm-lever|Under-arm lever-down|throw|side|scoop|0.61|0.73|0.47|0.30|kneel|0.55|Low under-arm clamp changes level before tipping the runner
rear-jersey-pull|Rear jersey pull-down|throw|rear|pull|0.94|-0.23|0.41|0.36|post|0.47|Back-of-jersey tension checks the runner; defender posts upright
shoulder-peel-down|Shoulder peel-down|throw|side|peel|0.93|-1.07|0.28|0.27|follow|0.46|Near shoulder peels away before hips rotate through
clamp-knee-drop|Clamp and knee drop|throw|any|cinch|0.51|0.33|0.53|0.28|kneel|0.57|Deep torso clamp; tackler drops to knee before runner folds
far-rib-draw|Far-rib draw-over|throw|side|wheel|0.81|1.30|0.52|0.35|follow|0.60|Long wrap draws far ribs across a broad pivoting base
short-arm-snap|Short-arm snap-down|throw|front|snap|0.90|-0.36|0.26|0.23|post|0.39|Compact downward forearm snap; defender stays almost upright
waist-side-cast|Waist side-cast|throw|side|pull|0.73|-0.96|0.45|0.43|brace|0.54|Pull waist sideways from a wide brace; runner lands beside the base
chest-pull-fold|Chest pull and fold|throw|front|squeeze|0.78|0.22|0.50|0.38|follow|0.56|Squeeze chest first, draw inward, then fold over bent knees
trailing-arm-peel|Trailing arm peel|throw|rear|peel|0.88|0.58|0.31|0.32|post|0.48|One trailing arm turns the ribs; other hand catches the defender
low-rib-return|Low-rib return|throw|side|cinch|0.58|-0.62|0.37|0.39|kneel|0.50|Low rib pull reverses the lean before an outside knee lands
body-lock-turn-down|Body lock turn-down|throw|side|clamp|0.85|1.06|0.56|0.22|follow|0.61|Hold a tight body lock, turn late, finish alongside
high-clamp-crumple|High clamp crumple|throw|front|hammer|0.89|-0.14|0.35|0.35|kneel|0.45|Arms below shoulders pull downward into a short crumple
wrap-draw-spiral|Wrap draw spiral|throw|side|roll|0.68|-1.22|0.43|0.31|follow|0.59|Low wrap twists progressively into a rolling side landing
one-post-jersey-pull|One-post jersey pull|throw|side|post|0.96|0.71|0.48|0.44|post|0.55|One hand draws jersey across, the other arm holds a long post
rear-waist-fold-down|Rear waist fold-down|throw|rear|snap|0.69|0.18|0.39|0.25|kneel|0.51|Rear waist clamp folds runner forward with a short downward pull
inside-rib-steer|Inside-rib steer-down|throw|side|press|0.79|-0.77|0.32|0.33|brace|0.49|One palm presses, other arm pulls; shoulders lead a diagonal fold
regrip-pull-down|Regrip pull-down|throw|any|regrip|0.75|0.49|0.55|0.29|follow|0.60|Change grip from ribs to waist, then pull runner toward the turf
thigh-and-drive|Thigh and drive|low|front|chop|0.49|0.02|0.36|0.27|follow|0.47|Shoulder at thighs; active low drive removes the running base
thigh-and-roll|Thigh and roll|low|side|roll|0.53|1.04|0.48|0.24|follow|0.59|Clamp both thighs and roll through onto the outside shoulder
near-leg-clamp|Near-leg clamp|low|side|cinch|0.43|-0.45|0.42|0.32|kneel|0.51|Near leg is gathered while the far leg takes a last saving step
double-leg-gather|Double-leg gather|low|front|scoop|0.46|0.10|0.53|0.20|kneel|0.57|Both thighs gathered tightly; runner tips over a narrowed base
shoe-string-reach|Shoestring reach|low|rear|ankle|0.55|0.06|0.45|0.37|follow|0.42|Outstretched hand reaches ankle; runner pitches long and forward
trailing-calf-clamp|Trailing calf clamp|low|rear|chase|0.45|-0.31|0.46|0.24|follow|0.55|Low trailing clamp catches a calf; runner extends the free leg
cross-thigh-clamp|Cross-thigh clamp|low|side|chop|0.50|0.62|0.32|0.40|kneel|0.48|Cross-body thigh contact buckles one knee across the other
low-outside-roll|Low outside roll|low|side|roll|0.42|-1.12|0.38|0.30|follow|0.56|Lower outside clamp continues into a long side roll
knee-line-squeeze|Knee-line squeeze|low|any|squeeze|0.40|0.29|0.55|0.22|kneel|0.60|Narrow squeeze below thighs; runner sinks before tipping
ankle-tap-stumble|Ankle tap stumble|low|rear|stumble|0.54|-0.16|0.59|0.43|follow|0.63|Diving ankle reach; runner takes a failed recovery step then falls
back-waist-stretch|Back-waist stretch|drag|rear|chase|0.69|0.05|0.29|0.35|follow|0.53|Rear waist grip stretches the runner into a long prone landing
one-knee-anchor|One-knee anchor|drag|side|pull|0.49|0.43|0.52|0.40|kneel|0.58|Defender anchors on one knee while the runner is drawn past
jersey-check-trail|Jersey check trail|drag|rear|post|0.94|-0.37|0.33|0.43|post|0.48|Long jersey check holds the top while the feet keep travelling
running-rib-hang|Running rib hang|drag|side|squeeze|0.87|0.85|0.46|0.23|follow|0.57|Close rib squeeze rides the stride and rolls down together
waist-slide-to-thigh|Waist slide to thigh|drag|rear|scoop|0.50|0.21|0.56|0.28|kneel|0.61|Grip slides lower as runner stretches, ending at the thighs
chest-stop-pop|Chest stop pop|pop|front|hammer|0.89|0.10|0.22|0.38|brace|0.29|Abrupt chest stop folds the runner while defender holds the line
side-skim-pop|Side skim pop|pop|side|glance|0.95|1.08|0.27|0.42|post|0.34|Thin shoulder contact sends runner sideways; hitter stays tall
low-rise-pop|Low rise pop|pop|front|launch|0.61|-0.18|0.41|0.28|kneel|0.36|Low coil rises through pads before the defender catches a knee
trailing-pad-bump|Trailing pad bump|pop|rear|shove|0.91|0.32|0.30|0.24|post|0.33|Short back-pad bump sends runner forward without a grip
oblique-pad-burst|Oblique pad burst|pop|any|peel|0.76|-0.73|0.35|0.33|brace|0.37|Diagonal pad contact opens the shoulders and breaks the stride
`.trim().split('\n');
const counts={pop:10,push:10,drag:10,throw:0,low:0};
export const CONTACT_ADDITIONS=rows.map(line=>{
 const [id,label,family,approach,action,level,pivot,split,width,follow,duration,cue]=line.split('|'),a=ACTIONS[action];
 const motion=motionFrom([action,+level,+pivot,+split,+width,follow,cue]);
 const motif={clamp:'compress',cinch:'sink',post:'brace',squeeze:'compress',regrip:'hook',hammer:'hinge',shove:'recoil',press:'drive',chase:'drive',stumble:'brace',snap:'hinge',pull:'recoil',peel:'hook',wheel:'turn',roll:'turn',chop:'sink',ankle:'hinge',scoop:'sink',launch:'uncoil',glance:'turn'}[action];
 return Object.freeze({id,label,family,approach,motif,arms:a.arm,legs:a.leg,duration:+duration,load:1,turn:+pivot*.25,follow,index:counts[family]++,motion,cue,added:true});
});
