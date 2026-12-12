import * as T from './vendor/three.module.min.js';

// A few grass divots, not an explosion. Derived entirely from contact time, so
// pause, replay and reverse scrubbing produce exactly the same particles.
export function createImpactEffects(scene){
 const grass=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshLambertMaterial({color:'#b5c079'}),96);
 const dust=new T.InstancedMesh(new T.CircleGeometry(1,12),new T.MeshBasicMaterial({color:'#c4b68d',transparent:true,opacity:.13,depthWrite:false,side:T.DoubleSide}),12);
 grass.frustumCulled=dust.frustumCulled=false;grass.count=dust.count=0;
 scene.add(grass,dust);const o=new T.Object3D();
 const random=(i,k)=>{const n=Math.sin(i*127.1+k*311.7)*43758.5453;return n-Math.floor(n);};
 return {update(state,enabled=true){
  let a=0,b=0;
  if(enabled)for(const h of state.impacts){
   if(!h.flair||h.age<0||h.age>.56)continue;
   const age=h.age,fade=1-Math.min(1,age/.56);
   for(let n=0;n<12&&a<96;n++){
    const id=h.tick+h.a*73+h.b*17+n*23,angle=random(id,1)*Math.PI*2,speed=.7+random(id,2)*1.7;
    const y=.035+(.9+random(id,3)*1.25)*age-4.8*age*age;
    if(y<.02)continue;
    o.position.set(h.x+Math.cos(angle)*speed*age,y,-h.y+Math.sin(angle)*speed*age);
    o.rotation.set(age*9+angle,angle*2,age*7);o.scale.set(.035*fade,.025*fade,(.07+random(id,4)*.08)*fade);o.updateMatrix();grass.setMatrixAt(a++,o.matrix);
   }
   if(b<12){o.position.set(h.x,.034,-h.y);o.rotation.set(-Math.PI/2,0,0);o.scale.setScalar((.25+age*1.4)*fade);o.updateMatrix();dust.setMatrixAt(b++,o.matrix);}
  }
  grass.count=a;dust.count=b;grass.instanceMatrix.needsUpdate=true;dust.instanceMatrix.needsUpdate=true;
 }};
}
