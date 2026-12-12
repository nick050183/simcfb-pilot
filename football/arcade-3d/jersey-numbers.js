// Original block numerals. Paths are shared by color and material masks.
// Explicit cap height avoids platform font differences and compensates for the
// torso UV's 3.19:1 pixel aspect (a square texture pixel is not square on the shirt).
const glyphs={
 '0':'M10 0H50L60 10V90L50 100H10L0 90V10Z M18 18V82H42V18Z',
 '1':'M17 0H39V82H53V100H7V82H21V23H9V12Z',
 '2':'M10 0H50L60 10V44L18 79V82H60V100H0V70L42 35V18H18V31H0V10Z',
 '3':'M0 0H50L60 10V42L51 50L60 58V90L50 100H0V82H42V59H16V41H42V18H0Z',
 '4':'M0 0H18V41H40V0H58V100H40V59H0Z',
 '5':'M0 0H60V18H18V40H50L60 50V90L50 100H0V82H42V58H0Z',
 '6':'M10 0H60V18H18V40H50L60 50V90L50 100H10L0 90V10Z M18 58V82H42V58Z',
 '7':'M0 0H60V20L30 100H10L41 18H0Z',
 '8':'M10 0H50L60 10V40L51 50L60 60V90L50 100H10L0 90V60L9 50L0 40V10Z M18 18V40H42V18Z M18 60V82H42V60Z',
 '9':'M10 0H50L60 10V90L50 100H0V82H42V60H10L0 50V10Z M18 18V42H42V18Z'
};
const paths=new Map();
export function drawJerseyNumber(ctx,number,cx,top,width,height,{fill,outline,trim}={}){
 const digits=String(number),gap=9,total=digits.length*60+(digits.length-1)*gap;
 // Single digits keep the same individual size as a digit in a two-digit number.
 const scale=width/129;
 ctx.save();ctx.translate(cx-total*scale/2,top);ctx.scale(scale,height/100);
 ctx.lineJoin='miter';ctx.miterLimit=2;
 for(const digit of digits){
  if(!paths.has(digit))paths.set(digit,new Path2D(glyphs[digit]||glyphs['0']));
  const p=paths.get(digit);
  if(outline){ctx.strokeStyle=outline;ctx.lineWidth=4;ctx.stroke(p);}
  if(trim){ctx.strokeStyle=trim;ctx.lineWidth=1.7;ctx.stroke(p);}
  ctx.fillStyle=fill;ctx.fill(p,'evenodd');ctx.translate(60+gap,0);
 }
 ctx.restore();
}
