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
    // Two tension folds run back from the corner eyelets. Across the
    // centre the broader belly hangs below the ridge rope.
    const pleat=u*2.9+side*.38*t+style*.71;
    const fold=(.090*Math.cos(pleat*2.1-t*.91)+.028*Math.sin(u*11-t*.85))*t
      +.072*Math.sin(Math.PI*t)*Math.cos(pleat*1.8);
    const droop=(style%2?.26:.39)*Math.sin(Math.PI*t)*centre;
    return at(u*width,h-.13*centre+t*(base+edge-h)-droop-.16*centre*t+fold,
      side*(t*depth+.075*centre*Math.sin(Math.PI*t)));
  };
  const seamSign=style%2?1:-1;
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
      if(style%3===0)panel(.19,.94,.07,.89,side,'#80604b',.013);
      const seam=.36*seamSign;
      panel(seam,seam+.023,.035,.929,side,'#a68d68',.018);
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
  return {group,radius:width,height,update(time:number){
    if(Math.abs(time-last)<1/24)return;
    last=time;
    for(let i=0;i<positions.count;i++){
      const k=i*3,wind=(.052*Math.sin(time*1.6-xyz[k]*1.2+style)+.019*Math.sin(time*2.4+xyz[k+2]*2))*flex[i];
      positions.setXYZ(i,xyz[k]+wind*.22*sn,xyz[k+1]+wind,xyz[k+2]+wind*.22*cs);
    }
    positions.needsUpdate=true;
  }};
}

/** A poor camp winds pliant hazel through rough stakes. An opening at the
 * hearth lets people pass firewood from the rear shelter without climbing it. */
export function cookyard(ground:(x:number,z:number)=>number,random:()=>number) {
  const paint=new Paint();
  const wood=(points:V3[],radii:number[],tint:string)=>
    paint.add(tube(points,radii,{segments:Math.max(8,points.length*3),radial:8}),tint);
  for(const [cx,cz,bearing,length,count] of [
    [-8.45,-27,-.42,5.2,7],[-3.0,-33,.23,5.6,6],[4.1,-30.5,.51,5.1,6],[8.69,-25,1.44,4.7,5],
  ]){
    const sideX=Math.cos(bearing),sideZ=Math.sin(bearing);
    const seats:V3[]=[];
    for(let i=0;i<count;i++){
      const u=(i/(count-1)-.5)*length,x=cx+u*sideX,z=cz+u*sideZ;
      const y=ground(x,z),lean=(random()-.5)*.25,height=.94+.32*random();
      seats.push([x,y,z]);
      wood([[x,y-.09,z],[x+.04,y+.54,z],[x+lean,y+height,z+.06]],
        [.061,.060,.032],i%3?'#5b4632':'#786044');
    }
    for(let row=0;row<4;row++){
      const switches=seats.map(([x,y,z],i):V3=>{
        const dir=(i+row)%2?1:-1;
        return [x-dir*sideZ*.094,y+.20+row*.155+.04*Math.sin(i*1.7+row),z+dir*sideX*.094];
      });
      wood(switches,switches.map((_,i)=>.040-i*.003),row%2?'#776047':'#65543b');
    }
  }
  // The banked coals sit between heat-cracked stones. Leave one side open for a cook.
  const x=0,z=-22;
  for(let i=0;i<8;i++){
    const a=-.28+i*.73,rx=x+Math.cos(a)*1.03,rz=z+Math.sin(a)*.82,y=ground(rx,rz);
    const stone=new THREE.SphereGeometry(1,11,7);
    const pos=stone.getAttribute('position');
    for(let k=0;k<pos.count;k++){
      const sx=pos.getX(k),sy=pos.getY(k),sz=pos.getZ(k);
      const cap=Math.min(sy,.67+.14*sx-.09*sz);
      pos.setXYZ(k,sx*(.27+.048*Math.cos(a))+.068*cap,cap*.24,sz*.21);
    }
    stone.computeVertexNormals();stone.rotateY(-a).translate(rx,y+.055,rz);
    paint.add(stone,i%2?'#736756':'#675748');
  }
  const py=ground(1.46,z+.25);
  const crock=new THREE.LatheGeometry([[.025,.02],[.22,.02],[.38,.19],[.39,.34],[.36,.43],[.38,.46],[.32,.46],[.30,.40],[.26,.20],[.12,.10],[.02,.10]]
    .map(([r,h])=>new THREE.Vector2(r,h)),30);
  paint.add(crock.translate(1.46,py,z+.25),'#975f42');
  wood([[1.19,py+.46,z+.10],[1.42,py+.40,z+.25],[1.69,py+.48,z+.43],[1.96,py+.57,z+.60]],
    [.059,.048,.038,.046],'#ad8859');
  // The cook feeds the long pieces through the opening in the stone ring.
  // Their far ends rest on soil while the inner ends bridge the banked coals.
  for(const [ax,az,bx,bz,rise,radius] of [
    [-.82,-.40,.57,-.18,.13,.13],[-.91,.36,.55,.28,.11,.115],
    [-.46,-.51,.20,.58,.27,.095],[-.14,.76,.40,-.38,.26,.082],
  ]){
    const start:V3=[ax,ground(ax,z+az)+radius*.64,z+az];
    const end:V3=[bx,ground(bx,z+bz)+rise,z+bz];
    const middle:V3=[(ax+bx)*.5,(start[1]+end[1])*.5+.025,z+(az+bz)*.5];
    wood([start,middle,end],[radius,radius*.88,radius*.66],'#563f30');
    wood([middle,end],[radius*.91,radius*.69],'#382d29');
  }
  const mesh=paint.mesh('Woven windbreaks and the cook’s hearth');
  (mesh.material as THREE.MeshStandardMaterial).userData.paintedRim=.14;
  return mesh;
}
