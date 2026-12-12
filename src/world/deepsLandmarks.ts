import * as THREE from 'three';
import { hangingLantern } from '../cutscene/cast.ts';
import { gladeLights } from './LanternLighting.ts';
import { Paint } from './landmarkArt.ts';
import { tube, type V3 } from './rig/Body.ts';

type Ground=(x:number,z:number)=>number;
type Motion=(time:number)=>void;
const position=new THREE.Vector3();

function spill(slot:number,source:THREE.Object3D,strength:number){
  source.getWorldPosition(position);
  gladeLights.value[slot].set(position.x,position.y,position.z,strength);
}

/** Shoulder stations in the landmark's planted frame. The outstretched fork and the
 * empty cage are part of the same shelter; open tread passes between the stations. */
export function lanternWalk(group:THREE.Group,ground:Ground,animate:(motion:Motion)=>void,trial=false) {
  const timber=new Paint();
  const posts=[
    {x:4.22,z:26.65,turn:2.87,h:5.55,slot:0},
    trial ? {x:-5.3,z:8.1,turn:.28,h:4.9,slot:1} : {x:-.15,z:10.37,turn:3.48,h:6.25,slot:1},
    {x:-20.86,z:-2.39,turn:.3,h:4.9,slot:2}, {x:5.75,z:-5.35,turn:3.05,h:4.25,slot:-1},
  ];
  posts.forEach(({x,z,turn,h,slot},i)=>{
    const foot=ground(x,z),cs=Math.cos(turn),sn=Math.sin(turn);
    const at=(u:number,y:number,v:number):V3=>[x+cs*u-sn*v,foot+y,z+sn*u+cs*v];
    const limb=(p:V3[],r:number[],pigment:string)=>{
      timber.add(tube(p,r,{segments:p.length*3,radial:9,wobble:.07}),pigment);
    };
    const tip=at(1.66,h,.09);
    limb([at(0,-.23,0),at(.07,.44,-.06),at(-.18,h*.47,.09),at(-.05,h*.76,0),
      at(-.28,h*.94,-.15),at(-.63,h+.32,-.17)],[.36,.31,.214,.21,.145,.094],'#634c39');
    limb([at(-.10,h*.53,.04),at(.08,h*.72,.04),at(.52,h*.88,.11),at(1.16,h-.18,.15),tip,
      at(1.84,h+.09,.12)],[.185,.21,.158,.108,.089,.045],'#715640');
    limb([at(-.08,h*.61,-.13),at(.18,h*.77,-.10),at(.68,h*.89,0),at(1.18,h-.24,.075)],
      [.043,.059,.036,.012],'#a07e50');
    // Three tight willow turns bind a split just below the fork.
    for(let k=0;k<3;k++){
      const y=h*.64+k*.093;
      const g=new THREE.TorusGeometry(.216,.032,5,13).rotateX(Math.PI/2+.09).rotateZ(-.07);
      timber.add(g.translate(...at(-.09,y,.03)),k===1?'#927344':'#b09763');
    }
    for(let k=0;k<3;k++){
      const a=turn+2.17*k,dx=Math.cos(a),dz=Math.sin(a),reach=k===1?1.06:.77;
      const ex=x+reach*dx,ez=z+reach*dz;
      limb([[x+.05*dx,foot+.46,z+.05*dz],[x+.32*dx,foot+.14,z+.32*dz],
        [ex,ground(ex,ez)-.09,ez]],[.16,.143,.037],'#514833');
    }
    const lamp=hangingLantern(.36+.08*(i%3));
    lamp.group.position.set(...tip);lamp.group.scale.setScalar(2.1+i%2*.16);
    lamp.group.name=slot<0?'An empty trail lantern':'A captive lantern';group.add(lamp.group);
    lamp.set(slot<0?0:.84);
    animate(t=>{
      const swing=Math.sin(t*.72+i*2.4)*(.45+.55*Math.pow(.5+.5*Math.sin(t*.33+i),3));
      lamp.pivot.rotation.z=.046*swing;lamp.pivot.rotation.x=.016*Math.sin(t*.54+i);
      if(slot<0)return;
      const breath=.83+.08*Math.sin(t*1.75+i)-.21*Math.pow(.5+.5*Math.sin(t*.79+i*2.7),12);
      lamp.set(breath);spill(slot,lamp.flame,breath*.67);
    });
  });
  const postsMesh=timber.mesh('Bound hazel lantern forks');
  (postsMesh.material as THREE.Material).userData.paintedRim=.11;group.add(postsMesh);
}

/** Cold fire rises out of the split grain of two old nurse logs. A section is
 * open along its top, exposing the darker inner wood and the edge of the split. */
export function coldFireGlade(group:THREE.Group,ground:Ground,animate:(motion:Motion)=>void) {
  const wood=new Paint();
  const beds=[{x:3.06,z:26.89,turn:-.82,len:4.9,r:.76},{x:-8.72,z:-10.86,turn:1.11,len:6.2,r:.94}];
  beds.forEach(({x,z,turn,len,r},i)=>{
    const cs=Math.cos(turn),sn=Math.sin(turn);
    // The butt sheared diagonally; a few long fibres survived on its upper lip.
    // At the other end the bole narrows and disappears into the bank.
    const point=(t:number,a:number,layer=1):V3=>{
      const fracture=.58*Math.cos(a+.51)+.23*Math.sin(3*a-.8)+.21*Math.cos(5*a+.6);
      const u=(t-.5)*len+layer*fracture*((1-t)**3+.32*t**3);
      const radius=r*(1.08-.58*t+.085*Math.sin(t*4.5+i));
      const furrow=1+.095*Math.cos(a*5+t*2)+.044*Math.sin(a*3-t*4);
      const cross=radius*layer*furrow,v=cross*Math.cos(a)+.37*Math.sin(t*3.65+.31*i);
      const cx=x+cs*u,cz=z+sn*u;
      return [cx-sn*v,ground(cx,cz)+radius*(.34-.24*t)+cross*Math.sin(a),cz+cs*v];
    };
    const angle=(t:number,k:number)=>2.12+.16*Math.sin(t*6+i)+k*(5.16+.18*Math.sin(t*7.4));
    const pos:number[]=[],col:number[]=[],idx:number[]=[];
    const pigment=new THREE.Color(),bark=new THREE.Color('#514437'),ridge=new THREE.Color('#806749');
    const heart=new THREE.Color('#9c7651'),char=new THREE.Color('#423a34');
    const put=(p:V3,c:THREE.Color)=>{pos.push(...p);col.push(c.r,c.g,c.b);};
    // Each ribbon shares normals along the bole. Split faces keep their own crease.
    const strip=(rows:number,cols:number,vertex:(t:number,k:number)=>void,reverse=false)=>{
      const start=pos.length/3;
      for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++)vertex(j/rows,k/cols);
      for(let j=0;j<rows;j++)for(let k=0;k<cols;k++){
        const a=start+j*(cols+1)+k,b=a+cols+1;
        if(reverse)idx.push(a,a+1,b,b,a+1,b+1);else idx.push(a,b,a+1,b,b+1,a+1);
      }
    };
    strip(16,32,(t,k)=>{
      const a=angle(t,k),grain=.5+.5*Math.sin(a*4.2+1.4*t+.44*Math.sin(a+t*7));
      put(point(t,a),pigment.copy(bark).lerp(ridge,.48*grain*grain));
    });
    for(const edge of [0,1]){
      strip(16,4,(t,k)=>{
        const a=angle(t,edge)+(edge?1:-1)*.20*k;
        put(point(t,a,1-k),pigment.copy(heart).lerp(char,.16+.84*k));
      },edge===1);
    }
    for(const end of [0,1]){
      strip(4,32,(t,k)=>{
        const a=angle(end,k),layer=t;
        const p=point(end,a,layer);
        put(p,pigment.copy(char).lerp(heart,.34+.36*t+.13*Math.sin(t*13)));
      },end===0);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
    const stem=new THREE.Mesh(g,new THREE.MeshStandardMaterial({roughness:1,vertexColors:true,side:THREE.DoubleSide}));
    stem.material.userData.paintedRim=.055;
    stem.name='Lightning-split nurse wood';group.add(stem);
    // A sawn tube has a circular silhouette. A fallen alder still carries its
    // branch heels: one long broken spur and a shorter peg on the far side.
    for(const [t,a,reach] of [[.27,2.65,1.18],[.72,.52,.71]]){
      const base=point(t,a,.80),heel=point(t+.04,a,1.04),tip:V3=[
        heel[0]+cs*.42-sn*Math.cos(a)*reach,heel[1]+reach*.36,heel[2]+sn*.42+cs*Math.cos(a)*reach];
      const mid:V3=[(heel[0]+tip[0])*.5,(heel[1]+tip[1])*.5+.09,(heel[2]+tip[2])*.5];
      wood.add(tube([base,heel,mid,tip],[.31,.30,.18,.094],{radial:9,segments:10,wobble:.13}), '#68513b');
      wood.add(tube([mid,tip],[.095,.074],{radial:7,segments:3}), '#a18359');
    }
    for(const [t,a] of [[.05,2.7],[.31,.57],[.57,2.85]]){
      const edge=[point(t,a,1.006),point(t+.11,a-.11,1.017),point(t+.24,a-.18,1.02),point(t+.32,a-.32,1.01)];
      wood.add(tube(edge,[.018,.042,.058,.009],{radial:6,segments:12}), '#766248');
    }
    // Each tongue narrows and twists from a common ember bed; its base is pinned.
    const flames=new THREE.Group(); group.add(flames);
    for(let k=0;k<7;k++){
      const t=.09+.12*k+.024*Math.sin(k*3), base=point(t,angle(t,k%3===0?0:1),.85),h=(.52+.69*Math.sin(t*Math.PI))*(.69+.32*Math.sin(k*3.7+i));
      const pivot=new THREE.Group();pivot.position.set(base[0],base[1]-.032*r,base[2]);flames.add(pivot);
      for(let core=0;core<2;core++){
        const geo=tube([[0,-.11,0],[.06,.21*h,.025],[-.10,.51*h,.06],[.04,.77*h,.08],[.19,h,.005]],
          [.074,.125,.106,.052,.003],{segments:14,radial:7,flatten:{axis:[0,0,1],amount:.52}});
        geo.scale(core?.52:1,core?.64:1,core?.72:1);geo.rotateY(k*.8+i);if(core)geo.translate(.041,.008,.03);
        const pigment=core?'#b8eadb':k%3?'#558a9b':'#659ba3';
        const material=new THREE.MeshStandardMaterial({color:pigment,emissive:pigment,emissiveIntensity:core?.52:.15,roughness:1});
        material.userData.paintedRim=.09;
        pivot.add(new THREE.Mesh(geo,material));
      }
      animate(time=>{
        const phase=time*1.93+i*.8-k*.61;
        pivot.rotation.z=.15*Math.sin(phase)+.047*Math.sin(phase*2.1);
        pivot.rotation.x=.069*Math.sin(phase*.84);
        pivot.scale.y=.89+.11*Math.sin(phase+.6);
        if(k===3)spill(3+i,pivot,.69+.09*Math.sin(phase));
      });
    }
  });
  const heels=wood.mesh('Rolled bark and broken branch heels');
  (heels.material as THREE.Material).userData.paintedRim=.08;group.add(heels);
}
