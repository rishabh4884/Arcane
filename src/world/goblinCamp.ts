import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { tube,type V3 } from './rig/Body.ts';

/** Stolen sailcloth pulled over a forked ridge. The ground function includes the
 * landmark's placement, so every leg and guy stake sits on its own patch of earth. */
export function patchedShelter(x:number,z:number,yaw:number,ground:(x:number,z:number)=>number,style:number) {
  const group=new THREE.Group(),wood=new Paint(),cs=Math.cos(yaw),sn=Math.sin(yaw);
  const width=style%2?1.65:2.12,height=style%2?1.93:2.46;
  const at=(u:number,h:number,v:number):V3=>[x+cs*u+sn*v,h,z-sn*u+cs*v];
  const floor=(u:number,v:number)=>{const [px,,pz]=at(u,0,v);return ground(px,pz);};
  const base=floor(0,0),h=base+height;
  const twig=(points:V3[],radii:number[],pigment:string)=>wood.add(tube(points,radii,{radial:7,segments:9}),pigment);
  for(const side of [-1,1]){
    const u=side*width;
    twig([at(u+.13,floor(u+.13,-.06)-.08,-.06),at(u,h-.38,0),at(u-.11*side,h+.14,-.05)],[.103,.076,.034],'#66523b');
    twig([at(u,h-.38,0),at(u+.14*side,h+.13,.03)],[.067,.025],'#745b40');
    for(let winding=0;winding<3;winding++)wood.add(new THREE.TorusGeometry(.093,.018,4,11)
      .rotateX(Math.PI*.5).translate(...at(u,h-.17+winding*.041,0)),'#a58b64');
  }
  twig([at(-width-.2,h+.02,0),at(0,h-.12,.03),at(width+.25,h+.03,0)],[.074,.06,.048],'#655137');

  const xyz:number[]=[],rgb:number[]=[],indices:number[]=[],flex:number[]=[];
  const roof=(u:number,t:number,side:number):V3=>{
    const centre=1-u*u,depth=side===1?(style%2?1.36:1.63):1.88;
    const edge=side===1?(style%2?.68:1.31):.26;
    const fold=Math.sin(4.8*u+.36*t+style)*.065*t+Math.sin(u*11-t*.85)*.027*t;
    return at(u*width,h-.13*centre+t*(base+edge-h)-.26*Math.sin(Math.PI*t)*centre-.16*centre*t+fold,
      side*(t*depth+.075*centre*Math.sin(Math.PI*t)));
  };
  const cloth=['#645646','#52645e','#9d7454','#756050','#76514a','#766947'][style%6];
  function panel(u0:number,u1:number,t0:number,t1:number,side:number,color:string,offset=0) {
    const cols=Math.ceil((u1-u0)*10),rows=Math.ceil((t1-t0)*9),first=xyz.length/3;
    const pigment=new THREE.Color(color),c=new THREE.Color();
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=u0+(u1-u0)*i/cols,t=t0+(t1-t0)*j/rows,p=roof(u,t,side);
      xyz.push(p[0],p[1]+offset,p[2]);
      // The ridge, corner ties and sewn patches constrain the moving hem.
      flex.push((1-u*u)*t*t);
      c.copy(pigment).multiplyScalar((.84+.13*Math.cos(u*10.2-t+style))*(1-.18*t));
      rgb.push(c.r,c.g,c.b);
      if(i&&j){const k=first+j*(cols+1)+i;indices.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);}
    }
  }
  for(const side of [-1,1]){
    panel(-1,1,0,1,side,cloth);
    panel(-1,-.91,.02,.99,side,'#8f775b',.009);
    panel(-.89,.99,.935,.992,side,'#55473b',.010);
    if(side===1){
      panel(-.46,.12,.43,.77,side,style%2?'#977858':'#5a6962',.018);
      for(let i=0;i<7;i++)panel(-.43+i*.08,-.40+i*.08,.445,.462,side,'#c0a885',.028);
    }
    for(const end of [-1,1]){
      const eye=roof(end,1,side),u=end*(width+.53),v=side*(side===1?2.12:2.31);
      const peg=at(u,floor(u,v)+.15,v);
      twig([at(u-.095*end,floor(u,v)-.075,v-.1*side),peg,at(u+.05*end,peg[1]+.09,v+.04*side)],[.067,.06,.038],'#795e44');
      twig([eye,[(eye[0]+peg[0])*.5,(eye[1]+peg[1])*.5-.04,(eye[2]+peg[2])*.5],peg],[.021,.019,.022],'#b09a73');
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));mesh.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  const awning=new THREE.Mesh(mesh,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:1}));
  awning.material.userData.paintedRim=.18;
  const bowl=new THREE.LatheGeometry([[.025,0],[.20,.012],[.32,.16],[.32,.19],[.28,.18],[.14,.052],[.02,.043]]
    .map(([a,b])=>new THREE.Vector2(a,b)),23);
  wood.add(bowl.translate(...at(-.48,floor(-.48,-.43),-.43)),'#9b7356');
  group.add(wood.mesh('Forks, lashings and an empty bowl'),awning);group.name='Patched shelter';
  const positions=mesh.getAttribute('position') as THREE.BufferAttribute;
  let last=-1;
  return {group,update(time:number){
    if(Math.abs(time-last)<1/24)return;
    last=time;
    for(let i=0;i<positions.count;i++){
      const k=i*3,wind=(.052*Math.sin(time*1.6-xyz[k]*1.2+style)+.019*Math.sin(time*2.4+xyz[k+2]*2))*flex[i];
      positions.setXYZ(i,xyz[k]+wind*.22*sn,xyz[k+1]+wind,xyz[k+2]+wind*.22*cs);
    }
    positions.needsUpdate=true;
  }};
}
