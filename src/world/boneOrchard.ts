import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { rootShadow } from './pollard.ts';
import { tube, type V3 } from './rig/Body.ts';

type Ground = (x:number,z:number)=>number;
type Ring = [number,number,number,number];
const {cos,sin,PI} = Math;
const {lerp,smoothstep} = THREE.MathUtils;

// The track hooks left here, then comes back on the far side of the old
// pears on the way to the bell fields. Leave a view between the two rows.
// x, z, direction along the espalier, age/size. The last living tree
// stands alone at the turn, with the little bones at its foot.
const pears = [
  [-5.4,.85,.39,1.19], [-11,-5.4,-.28,.89], [-16.5,-6.8,.19,.79],
  [-22.5,-8.95,2.93,1.07], [-2.6,-1.9,.93,.78], [-6.1,-9.6,-.11,1], [-.5,-6.4,1.61,.72],
];

export function boneOrchard(ground:Ground) {
  const wood=new Paint(), group=new THREE.Group(), prints:number[][]=[];
  const bark=new THREE.Color('#79604b'), ridge=new THREE.Color('#b99668'), soot=new THREE.Color('#393038');
  const lichen=new THREE.Color('#686237'), cut=new THREE.Color('#b18960'), tint=new THREE.Color();
  const feet:{x:number,z:number,radius:number,height:number}[]=[];

  // Pruning has left a heavy elbow beneath each thin fruiting spur. Roll
  // the grain over the elbow and into a lighter crescent on the old cut.
  function stem(rows:Ring[],phase:number,main=false,pruned=false){
    const path=new THREE.CatmullRomCurve3(rows.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
    const sides=main?28:11, steps=(rows.length-1)*(main?5:3);
    const frame=path.computeFrenetFrames(steps,false), toe:number[]=[];
    const xyz:number[]=[],rgb:number[]=[],faces:number[]=[];
    const p=new THREE.Vector3(), d=new THREE.Vector3();
    for(let j=0;j<=steps;j++){
      const t=j/steps, centre=path.getPointAt(t);
      // Rows carry the actual graft widths. Interpolate against the curve
      // parameter, not against the distance travelled between control points.
      const v=path.getUtoTmapping(t,0)*(rows.length-1),i=Math.min(rows.length-2,Math.floor(v));
      const radius=lerp(rows[i][3],rows[i+1][3],v-i);
      const root=main?1-smoothstep(v,.1,2.3):0;
      for(let k=0;k<sides;k++){
        const a=2*PI*k/sides,b=a+.26*sin(4*t+phase);
        const flute=cos(3*a+phase)+.39*sin(5*a-.73*phase+2.7*t);
        const raised=smoothstep(flute,.32,1.2), fissure=smoothstep(-flute,.68,1.28);
        const foot=root*root*raised*(1.12+.47*cos(2*a));
        const scar=main?Math.hypot((v-2.5)/.52,3.4*sin((b-phase*.4-.27*v)*.5)):2;
        const lip=1-smoothstep(Math.abs(scar-1),.03,.34),hollow=1-smoothstep(scar,.48,1);
        d.copy(frame.normals[j]).multiplyScalar(cos(b)).addScaledVector(frame.binormals[j],sin(b)*.9);
        p.copy(centre).addScaledVector(d,radius*(1+.12*flute-.097*fissure+.13*lip-.21*hollow)+foot);
        if(root>0)p.y=lerp(p.y,ground(p.x,p.z)+centre.y-rows[0][1]-.29+.019*raised,root);
        if(j===3)toe.unshift(p.x,p.z);
        xyz.push(p.x,p.y,p.z);
        tint.copy(bark).lerp(ridge,.57*raised+.38*lip).lerp(soot,.77*fissure).lerp(soot,.67*hollow);
        tint.lerp(lichen,root*(.35+.34*raised)).multiplyScalar((1-root*.51)*(.76+.21*d.y+.09*sin(b+phase)));
        if(pruned && j===steps)tint.lerp(cut,.88);
        tint.toArray(rgb,rgb.length);
        if(j){
          const m=j*sides+k,n=j*sides+(k+1)%sides;
          faces.push(m-sides,n-sides,m,n-sides,n,m);
        }
      }
    }
    const top=steps*sides;
    for(let i=1;i<sides-1;i++)faces.push(top,top+i,top+i+1);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(faces);g.computeVertexNormals();wood.painted(g);
    if(main)prints.push(toe);
    return path;
  }

  // A few folded leaves, most already gone to russet. A short stalk
  // carries the sole remaining pear, its broad end hanging plumb.
  function cluster(start:THREE.Vector3,phase:number,fruit=false,fallen=false){
    const xyz:number[]=[],rgb:number[]=[],faces:number[]=[];
    for(let i=0;i<8;i++){
      const a=phase+2.4*i,len=.54+.28*sin(i+phase),width=.27*len,first=xyz.length/3;
      for(let row=0;row<=5;row++){
        const u=row/5,bow=sin(PI*u),along=len*u;
        for(let side=-1;side<=1;side++){
          const across=side*width*bow+.05*u*u;
          const px=start.x+cos(a)*along-sin(a)*across,pz=start.z+sin(a)*along+cos(a)*across;
          const lift=fallen?ground(px,pz)-.045+.15*bow+.055*cos(a)*u:
            start.y+.34*len*bow+(.4*cos(a+phase)-.22)*u;
          xyz.push(px,lift-.067*bow*Math.abs(side),pz);
          tint.copy(lichen).lerp(ridge,.4+.4*sin(i+phase)).multiplyScalar((.39+.64*u)*(1+.22*side)*(fallen?.55:1));
          tint.toArray(rgb,rgb.length);
          if(row && side>-1){
            const k=first+3*row+side+1;
            faces.push(k-4,k-3,k-1,k-1,k-3,k);
          }
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    g.setIndex(faces);g.computeVertexNormals();wood.painted(g);
    if(fruit){
      const {x,y,z}=start;
      wood.add(tube([[x,y,z],[x+.04,y-.11,z],[x+.02,y-.25,z+.02]],[.025,.016,.022],{radial:3,segments:3}),'#725338');
      const pear=new THREE.LatheGeometry([[0,-.70],[.11,-.71],[.186,-.63],[.19,-.53],[.123,-.4],[.084,-.27],[.041,-.23],[0,-.238]]
        .map(([r,h])=>new THREE.Vector2(r,h)),14);
      wood.add(pear.translate(x+.02,y,z+.02),'#c38844');
    }
  }

  for(const [i,[x,z,a,s]] of pears.entries()){
    const y=ground(x,z),bend=sin(i*1.73+.1),lean=.1+.24*cos(i*3.1);
    const wind=[-.11,.17,-.35,.15,-.29,-.12,.32][i];
    const point=(u:number,h:number,v:number,r:number):Ring=>
      [x+s*((u+wind*Math.max(0,h-.7))*cos(a)-v*sin(a)),y+h*s,
        z+s*((u+wind*Math.max(0,h-.7))*sin(a)+v*cos(a)),r*s];
    const trunk=[point(0,-.29,0,.73),point(0,.16,0,.57),point(.1,.96,.13,.42),
      point(lean,1.75,.14,.39),point(-.07,2.55,.22*bend,.32),point(-.51,2.92,.28*bend,.36)];
    if(i===2||i===4){
      stem([...trunk.slice(0,4),point(-.15,2.1,0,.32),point(-.26,2.22,.04,.28)],i,true,true);
      stem([trunk[2],point(.6,1.31,.21,.156),point(1.06,1.61,.44,.074)],i+.3,false,true);
      feet.push({x,z,radius:.58*s,height:2.25*s});
      continue;
    }
    const stock=stem([...trunk,point(-1.46,3.14+.28*bend,.31,.21),
      point(-1.95,3.5+.29*bend,.16,.12),point(-2.22,4.15+.5*bend,.06,.026)],i,true);
    feet.push({x,z,radius:.69*s,height:3.2*s});
    const leader=stock.getPoint(.47);
    const reach=i===1?.38:i===5?.6:1;
    const far=stem([[leader.x,leader.y,leader.z,.25*s],point(.29,3.12,-.15,.27),
      point(.75,3.98,-.37,.25),point(.75+.83*reach,4.17+.57*bend,-.3,.158),
      point(.75+1.67*reach,4.07+.56*bend,-.06,.086),point(.75+2.19*reach,4.4+.66*bend,-.32,.024)],i+.8);
    const spur=far.getPoint(.4);
    stem([[spur.x,spur.y,spur.z,.144*s],point(.65,4.43,-.7,.109),point(.42,4.76,-.81,.086)],i+2,false,true);
    const knee=stock.getPoint(.76);
    stem([[knee.x,knee.y,knee.z,.136*s],point(-1.45,3.55+.28*bend,.47,.082),
      point(-1.22,4.18+.31*bend,.58,.023)],i+.4);
    if(i%2===0){
      const b=stock.getPoint(.61);
      const cane=stem([[b.x,b.y,b.z,.21*s],point(-.69,3.47,-.71,.14),
        point(-.36,4.32,-1.08,.072),point(-.62,4.85+.26*lean,-1.41,.016)],i+.38);
      cluster(cane.getPoint(1),i+.3);
    }
    if(i===0||i===3)cluster(stock.getPoint(.97),i+2);
    if(i===0){
      cluster(stock.getPoint(.84),.81);
      cluster(far.getPoint(.66),4.2);
      cluster(far.getPoint(1),1.7);
      cluster(new THREE.Vector3(x-.33,0,z+1.11),1.9,false,true);
      cluster(new THREE.Vector3(x+1.16,0,z+.38),5.1,false,true);
    }else if(i===1||i===3){
      cluster(new THREE.Vector3(x+.63,0,z+.8),i*2.3,false,true);
    }
    if(i!==5)cluster(far.getPoint(.86),i,i===0);
  }

  const [x,z,a]=pears[0];
  for(let i=0;i<6;i++){
    // Smaller ribs nest in the curve of the first. Earth darkens both
    // ends, with the ridge of the arch worn to a narrow strip of ivory.
    const s=[.93,1,.87,.83,.75,.58][i],u=[-.98,-.57,-.29,.11,.44,.82][i];
    const v=1.44+.22*sin(i*1.35);
    const bone=(du:number,dv:number,h:number):V3=>{
      const px=x+cos(a)*(u+du)-sin(a)*(v+dv),pz=z+sin(a)*(u+du)+cos(a)*(v+dv);
      return [px,ground(px,pz)+h,pz];
    };
    const lean=.12*sin(i*2.39);
    const rib=tube([bone(0,0,.018),bone(.01,.09,.134*s),bone(.04+lean*.56,.45*s,.19*s),
      bone(.02+lean,.87*s,.125*s),bone(-.06+lean,1.07*s,-.036)],[.105,.068,.062,.044,.027],
      {radial:5,segments:7,flatten:{axis:[cos(a),0,sin(a)],amount:.21}});
    const p=rib.attributes.position,n=rib.attributes.normal;
    const rgb=new Float32Array(3*p.count), shade=new THREE.Color('#544539'), ivory=new THREE.Color('#d4be93');
    for(let j=0;j<p.count;j++){
      const h=p.getY(j)-ground(p.getX(j),p.getZ(j));
      tint.copy(shade).lerp(ivory,smoothstep(h,.01,.15)*(.72+.26*n.getY(j))).toArray(rgb,j*3);
    }
    rib.setAttribute('color',new THREE.BufferAttribute(rgb,3));rib.deleteAttribute('grad');rib.deleteAttribute('uv');
    wood.painted(rib);
  }
  const mesh=wood.mesh('The last pear and six little ribs');
  mesh.castShadow=true;
  const material=mesh.material as THREE.Material;
  material.side=THREE.DoubleSide;material.userData.livingWood=true;material.userData.paintedRim=.048;
  group.add(mesh,rootShadow(prints,ground));
  return {group,feet};
}
