import * as T from './vendor/three.module.min.js';
// One shared, filtered reflection environment. Broad sky and stadium-light shapes
// give painted shells a moving highlight without adding passes or per-player lights.
export function playerEnvironment(renderer){
 const room=new T.Scene();room.background=new T.Color(.26,.31,.36);
 const card=(w,h,pos,color,power=1)=>{
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(power),side:T.DoubleSide}));
  mesh.position.set(...pos);mesh.lookAt(0,0,0);room.add(mesh);
 };
 card(22,20,[0,15,0],'#e3f0ff',1.2);
 card(9,5,[-11,8,9],'#fff4e3',3.0);
 card(12,3,[10,6,-9],'#dcecff',2.0);
 card(70,70,[0,-12,0],'#61764f',.55);
 const pmrem=new T.PMREMGenerator(renderer),target=pmrem.fromScene(room,.045,.1,100);
 room.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});pmrem.dispose();
 return target; // owned for the lifetime of this renderer
}
