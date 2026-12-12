import * as THREE from 'three';
import { stoneSites, type TreeSite, type Obstacle } from '../forestSites.ts';
import { terrainHeight } from '../spatial.ts';
import { soilSurface } from '../woodlandLayout.ts';
import { stoneBankRise } from '../trailRelief.ts';
import { TreeShelter } from './TreeShelter.ts';

/** One outcrop surfacing in several places. Plan drawings go around the
 * foot of each stone. Each pair gives its x and z.
 * The high point is pulled back from the broken face towards the bank. */
const profiles = [
  { height:.72, crest:[.21,-.19], dip:.23, split:4.94, moss:.10,
    plan:[[.88,-.17],[.69,.31],[.26,.53],[.05,.49],[-.44,.57],[-.82,.29],[-.94,.05],
      [-.70,-.40],[-.41,-.48],[.29,-.60],[.76,-.48]] },
  { height:.61, crest:[-.36,.12], dip:-.25, split:2.42, moss:-.13,
    plan:[[.95,.08],[.82,.33],[-.01,.61],[-.35,.64],[-.71,.43],[-.74,.04],[-.62,-.35],
      [-.22,-.55],[.28,-.54],[.47,-.29],[.78,-.27]] },
  { height:.70, crest:[-.08,-.23], dip:.08, split:3.91, moss:.12,
    plan:[[.73,-.28],[.67,.19],[.32,.57],[-.38,.63],[-.68,.23],[-.72,-.18],
      [-.31,-.63],[.19,-.68],[.39,-.59]] },
  { height:.55, crest:[.26,.13], dip:.18, split:5.48, moss:-.23,
    plan:[[.83,-.02],[.64,.37],[.15,.61],[-.45,.53],[-.88,.18],[-.73,-.37],
      [-.46,-.50],[-.34,-.42],[.52,-.57]] },
];

export function stoneBeds(trees:readonly TreeSite[]) {
  const sites=stoneSites(trees);
  return sites.map(({x,z,rotation,scale:[scale,rise]},i)=>{
    // Adjoining fractures remember the dip of the parent rock.
    const first=sites.find(s=>Math.hypot(x-s.x,z-s.z)<2.6)!;
    const yaw=first.rotation[1]+.08*Math.sin(rotation[1]);
    const kind=scale>1.1 ? (i%3===1?0:2) : (i%2?1:3);
    const y=soilSurface(x,z)-.67*stoneBankRise(x,z)-(scale<.9 ? .12 : .082)*scale;
    const height=rise*profiles[kind].height;
    return {x,y,z,scale,yaw,kind,height};
  });
}

// The drawing is seated on the mesh. Collision cylinders start on the
// continuous navigation surface, which can be lower under a rising root.
export function stoneObstacles(trees:readonly TreeSite[]):Obstacle[] {
  return stoneBeds(trees).map(({x,y,z,scale,height})=>({
    x,z,radius:.7*scale,height:y+height-terrainHeight(x,z),
  }));
}

const dark=new THREE.Color('#262325'), stone=new THREE.Color('#565157');
const shale=new THREE.Color('#605346'), scar=new THREE.Color('#85715b');
const velvet=new THREE.Color('#3d4631'), fern=new THREE.Color('#6c713e');
const smooth=THREE.MathUtils.smoothstep;

/** A worn lip rolls over a recessed, iron-stained fault. It thins to
 * nothing on the back. Broad planes run uphill through the crown. */
function bankSculpt(kind:number) {
  const {plan,crest:[cx,cz],split,dip,moss}=profiles[kind];
  const points=plan.map(([x,z])=>new THREE.Vector3(x,0,z));
  const curve=new THREE.CatmullRomCurve3(points,true);
  const sides=plan.length*4;
  const positions:number[]=[], colors:number[]=[], indices:number[]=[];
  const rolls=Array.from({length:sides},(_,i)=>{
    const t=i/sides, k=t*plan.length;
    // Keep the break of the chisel in the contour between rounded corners.
    const p=points[Math.floor(k)].clone().lerp(points[(Math.floor(k)+1)%plan.length],k%1)
      .lerp(curve.getPoint(t),.31);
    const a=t*Math.PI*2, run=a-split;
    const fold=Math.cos(run)*.6+.27*Math.sin(3*run+.7)+.13*Math.sin(7*run);
    const width=smooth(fold,.28,.68);
    const dipLine=dip*p.x-.1*p.z+.042*Math.sin(a*4+split);
    const fault=.12*width*Math.sin(6*a+split);
    const shoulder=.64+dipLine*.64;
    const seam=THREE.MathUtils.clamp(.32+.78*dipLine+.046*fold+fault,.16,shoulder-.155);
    const edge=.027*width;
    // Heights are normalized to the high point. The sole is buried even
    // where a downhill stone projects beyond the main bank.
    return {p,a,fold,width,rows:[
      [1.02,-.63], [1,.007], [.92,seam-.084], [.88,seam-.036],
      [.88-edge,seam], [.865+edge,seam+.033], [.846+edge,seam+.071],
      [.77+.05*fold,shoulder-.064], [.706+.05*fold,shoulder],
      [.56,shoulder+.084], [.31,.904+.21*dipLine],
    ]};
  });
  const levels=rolls[0].rows.length;
  for(let row=0;row<levels;row++){
    for(let i=0;i<sides;i++){
      const {p,a,fold,width,rows}=rolls[i];
      const [radius,h]=rows[row];
      const rake=.066*Math.sin(3*a+split)+.033*Math.sin(7*a);
      const projection=radius+rake*smooth(h,.1,.6)*(1-smooth(h,.67,1));
      const x=cx+(p.x-cx)*projection, z=cz+(p.z-cz)*projection;
      positions.push(x,h,z);
      const face=.5+.32*Math.sin(a+split)+.18*Math.sin(4*a+h*2);
      const value=stone.clone().lerp(shale,face);
      const lifted=smooth(h,.13,.85);
      value.multiplyScalar(.78+.28*lifted+.19*fold);
      if(row===4)value.multiplyScalar(1-.72*width);
      if(row===5||row===8)value.lerp(scar,.68*width*(row===5?.84:1));
      // Moss creeps up the sheltered end in broad tongues. Leave at least
      // one exposed cheek and the mineral break visible under the eave.
      const patch=moss-.31*z+.42*x+.10*Math.sin(5*a+split)+.09*Math.cos(8*a+h);
      const cover=smooth(patch,.13,.24)*smooth(h+patch*.49,.64,.73);
      value.lerp(velvet.clone().lerp(fern,lifted*.54+.24*fold),cover);
      value.lerp(dark,1-smooth(h,.01,.25));
      colors.push(value.r,value.g,value.b);
      if(row){
        const lo=(row-1)*sides+i, next=(row-1)*sides+(i+1)%sides;
        indices.push(lo,lo+sides,next, next,lo+sides,next+sides);
      }
    }
  }
  const cap=positions.length/3, rim=cap-sides;
  positions.push(cx,1,cz, 0,-.64,0);
  colors.push(...stone.toArray(),...dark.toArray());
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides;
    indices.push(cap,rim+j,rim+i, cap+1,i,j);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function stoneBanks(trees:readonly TreeSite[], material:THREE.Material, mask:{texture:THREE.DataTexture;span:number}){
  const boulders=stoneBeds(trees);
  const sites=[...boulders];
  // A few splinters broken off along the grain, nearly lost in the turf.
  // These lie below ankle height. Keep the full silhouettes for the outcrops.
  for (const stone of boulders) {
    if(stone.scale<.95)continue;
    const {yaw,scale}=stone;
    const side=stone.kind===0?-1:1;
    for(const [u,v,size,turn] of [[-.58,.47,.37,.06],[-.19,.71,.20,-.17],[-.46,.83,.13,.32]]){
      const x=stone.x+scale*(u*Math.cos(yaw)+v*side*Math.sin(yaw));
      const z=stone.z+scale*(v*side*Math.cos(yaw)-u*Math.sin(yaw));
      const height=size*scale*.52;
      sites.push({x,z,y:soilSurface(x,z)-.41*height,scale:size*scale,
        yaw:yaw+turn,kind:size>.3?1:3,height});
    }
  }
  const placement=new THREE.Object3D();
  return profiles.map((_,kind)=>{
    const list=sites.filter(s=>s.kind===kind);
    const sculpt=bankSculpt(kind);
    new TreeShelter(sculpt).stampRoots(list,mask.texture,mask.span);
    const mesh=new THREE.InstancedMesh(sculpt,material,list.length);
    mesh.name='Painted stones';
    list.forEach(({x,y,z,scale,yaw,height},i)=>{
      placement.position.set(x,y,z);
      placement.scale.set(scale,height,scale);
      placement.rotation.y=yaw;
      placement.updateMatrix();
      mesh.setMatrixAt(i,placement.matrix);
    });
    mesh.computeBoundingSphere();
    return mesh;
  });
}
