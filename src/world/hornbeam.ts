import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { rootShadow } from './pollard.ts';

type Soil=(x:number,z:number)=>number;
type Profile=[number,number,number,number];
const {sin,cos,PI}=Math;
const {smoothstep,lerp}=THREE.MathUtils;
const V=THREE.Vector3;

/**
 * A stag path in coppiced hornbeam. Pairs of old stools have been trained
 * inward, leaving a nave where the stag can turn. A young shoot takes up
 * the sweep of the next old tree. The cut sides have gone silvery with age.
 */
export function antlerWalk(ground:Soil) {
  const wood=new Paint(),group=new THREE.Group();
  const prints:number[][]=[],feet:{x:number,z:number,radius:number,height:number}[]=[];
  const base=new THREE.Color('#60483c'),crease=new THREE.Color('#382d2d'),buff=new THREE.Color('#956745');
  const cut=new THREE.Color('#c4a575'),mould=new THREE.Color('#484936');
  const paint=new THREE.Color();
  const curve=(rows:Profile[])=>new THREE.CatmullRomCurve3(rows.map(([x,y,z])=>new V(x,y,z)));
  function limb(rows:Profile[],phase:number,trunk=false){
    const path=curve(rows),sides=trunk?30:11,steps=(rows.length-1)*(trunk?4:3);
    const xyz:number[]=[],tints:number[]=[],index:number[]=[],toe:number[]=[];
    const right=new V(1,0,0),up=new V(0,1,0),back=new V(0,0,1),rot=new THREE.Quaternion();
    const p=new V();
    for(let j=0;j<=steps;j++){
      const t=j/steps, centre=path.getPoint(t), tangent=path.getTangent(t);
      const v=t*(rows.length-1),k=Math.min(rows.length-2,Math.floor(v));
      const radius=lerp(rows[k][3],rows[k+1][3],v-k);
      // The first root rings follow the bank. Parallel transport then
      // carries the same flutes up through the shoulder of the crook.
      const shoe=trunk?1-smoothstep(v,.1,2.6):0;
      tangent.lerp(new V(0,1,0),shoe).normalize();
      rot.setFromUnitVectors(up,tangent);
      right.applyQuaternion(rot);back.applyQuaternion(rot);up.copy(tangent);
      for(let i=0;i<sides;i++){
        const a=i*2*PI/sides;
        const b=a+.25*sin(t*5+phase)+.18*t;
        const fold=cos(3*a-phase)+.51*sin(5*a+3.4*t+phase);
        const crest=smoothstep(fold,.2,1.4);
        const heel=shoe*(.23+.96*crest)*(.86+.22*sin(2*a+phase));
        // Browsing stags have peeled the bark in the direction of travel.
        // Follow the changing grain. The cut fades before the next rise.
        const flay=a+.24*sin(phase+v*1.9)+v*.28;
        const rubbed=trunk?smoothstep(v,1.66,2.63)*(1-smoothstep(v,3.15,4.36)):0;
        const plane=cos(flay*2+phase);
        const rub=rubbed*smoothstep(plane,.69,.89);
        const edge=rubbed*(1-smoothstep(Math.abs(plane-.73),.09,.23));
        const cleft=smoothstep(-fold,.87,1.38)*(1-smoothstep(t,.48,.92));
        const r=radius*(1+.097*fold-.09*rub+.06*edge-.084*cleft)+heel;
        p.copy(centre).addScaledVector(right,r*cos(b)).addScaledVector(back,r*sin(b)*.91);
        if(shoe>0)p.y+=shoe*(ground(p.x,p.z)-ground(rows[0][0],rows[0][2])+.11*crest);
        if(j===2)toe.push(p.x,p.z);
        xyz.push(p.x,p.y,p.z);
        paint.copy(base).lerp(buff,.23+.41*crest);
        paint.lerp(crease,.59*smoothstep(-fold,.39,1.21));
        // A scarf of rubbed sapwood turns up the inner face, breaking
        // into two short marks below the last fork. The tines age to ivory.
        const lip=cos(2*a+phase+.84*sin(t*7));
        const glint=smoothstep(lip,.86,.98)*smoothstep(t,.26,.63);
        const tip=smoothstep(t,trunk?.78:.53,.99);
        paint.lerp(cut,.46*glint*(1-tip)+.69*tip);
        paint.lerp(buff,rub*.74).lerp(cut,edge*.64).multiplyScalar(1-.32*cleft);
        paint.lerp(mould,shoe*(.29+.53*crest));
        paint.multiplyScalar((.84+.14*cos(a+phase))*(1-.41*shoe)*(trunk?1:.73+.34*smoothstep(t,.09,.57)));
        paint.toArray(tints,tints.length);
        if(j){
          const h=j*sides+i,next=j*sides+(i+1)%sides;
          index.push(h-sides,h,next-sides,next-sides,h,next);
        }
      }
    }
    const top=steps*sides;
    for(let i=1;i<sides-1;i++)index.push(top,top+i+1,top+i);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    g.setIndex(index);g.computeVertexNormals();wood.painted(g);
    if(trunk)prints.push(toe);
    return path;
  }

  // A few red-gold leaves persist in the lee of the root. Fold each along
  // its midrib with its own tip already settling back into the litter.
  const newGrowth=(x:number,z:number,phase:number,s:number)=>{
    const px=x-s*.56,pz=z+1.21*sin(phase)+.43;
    const y=ground(px,pz)-.052;
    const shade=new THREE.Color('#353628'),sap=new THREE.Color('#777541');
    const xyz:number[]=[],tints:number[]=[],indices:number[]=[];
    for(let j=0;j<12;j++){
      const a=j*2.37+phase,lean=.43+.25*sin(j*1.3);
      const length=.71+.41*cos(a+phase)+.22*sin(phase+.47*j);
      const width=.15+.071*cos(j*3.1+.67);
      const height=.43+.36*cos(a*3+phase)+.41*lean;
      const base=xyz.length/3;
      for(let row=0;row<=6;row++){
        const t=row/6,bend=t*t*(2.22-1.22*t);
        for(const rib of [-1,0,1]){
          const reach=length*(.32*t+.68*bend);
          const out=width*rib*sin(PI*t**1.25)*(1-.13*(row%2))+.26*t*t*cos(a);
          const u=px+cos(a)*reach-sin(a)*out,v=pz+sin(a)*reach+cos(a)*out;
          const lift=height*(1.62*t-lean*bend*t)-.66*t**4;
          xyz.push(u,Math.max(ground(u,v)-.051+.07*t,y+lift-width*.38*Math.abs(rib)*sin(PI*t)),v);
          paint.copy(shade).lerp(j===0||j===5?buff:sap,t*.76);
          paint.multiplyScalar((.43+.66*t)*(1-.25*rib));paint.toArray(tints,tints.length);
          if(row&&rib>-1){
            const b=base+row*3+rib+1;
            indices.push(b-4,b-3,b-1,b-1,b-3,b);
          }
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    g.setIndex(indices);g.computeVertexNormals();wood.painted(g);
  };
  for(const [i,z0] of [6.4,.95,-4.45,-11.78,-17.72].entries()){
    for(const s of [-1,1]){
      const phase=1.8*i+1.3*s, young=(i===1&&s>0)||(i===3&&s<0);
      const x=s*(9.15+.68*cos(phase)),z=z0+.55*s*sin(i+1);
      const scale=young?.59:1+.103*sin(phase);
      const y=ground(x,z),h=(young?6.42:7.29)+.59*cos(phase*.63);
      const lean=.76*sin(i*2+s), rise=.42*cos(i*2.6+s), elbow=.59*sin(i*.78+1.2*s);
      // One broad curve carries the whole silhouette. Leave the lower
      // turn free of competing shoots and cluster the forks at its shoulder.
      const pt=(reach:number,lift:number,depth:number,r:number):Profile=>
        [x-s*reach*scale,y+lift,z+depth,r*scale];
      const stem=limb([
        pt(0,-.32,0,.92),pt(0,.18,0,.79),pt(-.21,.95,lean*.15,.61),
        pt(-.47,h*.32,lean*.4,.54),pt(.18,h*.56,lean*.67,.453),
        pt(1.57+elbow,h*.76,lean-.27,.382),pt(3.47+elbow,h*.897+rise,lean-.44,.28),
        pt(5.02+.53*elbow,h*.924+rise,lean-.08,.191),pt(6.46+.35*elbow,h+.25+rise,lean+.38,.119),
        pt(6.82+elbow,h+.96+rise*2,lean+.51,.029)
      ],phase,true);
      feet.push({x,z,radius:.93*scale,height:h*.67});
      const tine=(u:number,reach:number,lift:number,depth:number,r:number)=>{
        const start=stem.getPoint(u),hook=.23+.21*sin(phase+u*6);
        const at=(a:number,b:number,c:number,d:number):Profile=>[
          start.x+s*a,start.y+b*lift,start.z+c*depth,d*r*scale];
        limb([at(0,0,0,1.23),at(hook,.21,.21,1),at(reach,.63,.78,.65),
          at(reach-.23,.91,.94,.35),at(reach-.49,1,1,.089)],phase+u*3);
      };
      tine(.492,.93+.49*cos(phase),1.96+.25*sin(phase),s*.94,.291);
      if(!young || i===1)tine(.67,.11+.47*sin(i),1.77+.52*cos(phase),-s*.86,.207);
      if(i!==0||s>0)newGrowth(x,z,phase,s);
      if(!young&&i!==2)tine(.807,.23,1.48+.38*cos(phase),s*.47,.155);
      if((i+s)%3===0 || i===0){
        // A live side shoot springs from the same rootstock and turns
        // away from the walk, leaving the central passage untouched.
        limb([pt(-.17,.31,0,.46),pt(-.64,1.03,.55,.31),pt(-1.68,1.64,1,.23),
          pt(-2.14,2.68,1.18,.11),pt(-1.88,3.37,1.1,.025)],phase+.48);
      }
    }
  }
  const mesh=wood.mesh('A hall grown from pollarded hornbeam');
  const mat=mesh.material as THREE.Material;
  mat.side=THREE.DoubleSide;mat.userData.paintedRim=.042;mat.userData.livingWood=true;
  mesh.castShadow=true;group.add(mesh,rootShadow(prints,ground));
  return {group,feet};
}
