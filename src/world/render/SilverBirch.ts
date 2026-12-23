import type {TreePlacement} from '../woodlandLayout.ts';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {bendCrook, carryOakFans, crookOak} from './OakFans.ts';

type Point = [number, number, number];
const {smoothstep}=THREE.MathUtils;

/** The silver birch bows towards the opening, then reaches back into the
 * wind. Preserve the dark shoe, root contact and the first metre of bark. */
function sweep(x:number,y:number,z:number,leaning:boolean) {
  const arch=smoothstep(y,1.15,5.45),returning=smoothstep(y,4.68,9.7);
  const spread=smoothstep(y,6.4,9.6);
  if(leaning)return new THREE.Vector3(
    x*(1+.15*spread)-.37*arch-.41*returning,
    y-.093*Math.max(y-2,0),
    z*(1+.23*spread)+.56*arch+.84*returning,
  );
  return new THREE.Vector3(
    x*(1+.48*spread)+.69*arch-1.14*returning,
    y-.225*Math.max(y-2,0),
    z*(1+.31*spread)-.29*arch+.91*returning,
  );
}

function shapeLeader(g:THREE.BufferGeometry,leaning:boolean) {
  const p=g.getAttribute('position'), n=g.getAttribute('normal'), c=g.getAttribute('color');
  const normal=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(y<=1.15)continue;
    const bent=sweep(x,y,z,leaning);
    // Bend the painted panels with the wood without faceting the exported normals.
    const dy=sweep(x,y+.001,z,leaning).sub(sweep(x,y-.001,z,leaning)).multiplyScalar(500);
    const spread=smoothstep(y,6.4,9.6);
    const nx=n.getX(i)/(1+(leaning?.15:.48)*spread),nz=n.getZ(i)/(1+(leaning?.23:.31)*spread);
    normal.set(nx,(n.getY(i)-nx*dy.x-nz*dy.z)/dy.y,nz).normalize();
    p.setXYZ(i,bent.x,bent.y,bent.z);
    n.setXYZ(i,normal.x,normal.y,normal.z);
    // Leave a pale, peeled face; the backs of the forks go violet-grey
    // and the fine branches disappear into the green of the upper sail.
    if(c.getW(i)<.5){
      const shade=.23*smoothstep(y,1.15,3.4)+.58*smoothstep(y,4.1,8.8);
      const fold=smoothstep(-normal.x+.39*normal.z,.16,.68)*smoothstep(y,1.15,2.6);
      // Two dark, arcing axils, following the raised shoulder into the branch.
      const scar=(height:number,side:number)=>{
        const below=y-height-.62*side*x;
        return (1-smoothstep(Math.abs(below),.017,.15))*smoothstep(side*normal.x,-.21,.53);
      };
      const axil=leaning?scar(4.63,1):scar(3.76,-1)+scar(5.46,1);
      const value=(1-shade)*(1-.51*axil);
      c.setXYZ(i,c.getX(i)*value*(1-.37*fold),c.getY(i)*value*(1-.30*fold),c.getZ(i)*value*(1-.09*fold));
    }
  }
}

/** A long low arm, a shorter windward counterweight and a narrow window of
 * sky between them. The main junctions are identical on every distance mesh. */
function lowerFans(g:THREE.BufferGeometry,tier:number,leaning:boolean) {
  const points:number[]=[],colors:number[]=[],indices:number[]=[];
  // Loft closed rings. A single tip at either end avoids pinched poles.
  function loft(steps:number,sides:number,at:(t:number,a:number)=>[THREE.Vector3,THREE.Color],leaf=false) {
    let last=0;
    for(let i=0;i<=steps;i++){
      const first=points.length/3;
      for(let j=0;j<(i===0||i===steps?1:sides);j++){
        const [p,c]=at(i/steps,2*Math.PI*j/sides);
        points.push(p.x,p.y,p.z);
        colors.push(c.r,c.g,c.b,leaf?1:0);
      }
      if(i>0)for(let j=0;j<sides;j++){
        const k=(j+1)%sides;
        if(i===1)indices.push(last,first+k,first+j);
        else if(i===steps)indices.push(last+j,last+k,first);
        else indices.push(last+j,last+k,first+j,last+k,first+k,first+j);
      }
      last=first;
    }
  }
  function arm(path:THREE.Vector3[],radius:number){
    const curve=new THREE.CatmullRomCurve3(path);
    const silver=new THREE.Color('#b9ad94'),tip=new THREE.Color('#554f44');
    const steps=(path.length-1)*[3,2,1][tier];
    loft(steps,[9,6,4][tier],(t,a)=>{
      const direction=curve.getTangent(t);
      const edge=new THREE.Vector3().crossVectors(direction,new THREE.Vector3(0,0,1)).normalize();
      const side=new THREE.Vector3().crossVectors(direction,edge);
      const normal=edge.multiplyScalar(Math.cos(a)).addScaledVector(side,Math.sin(a));
      const r=radius*(1-.86*t+.36*Math.exp(-((t-.18)**2)/.012));
      const paint=silver.clone().lerp(tip,smoothstep(t,.07,.8)).multiplyScalar(.64+.32*normal.y);
      return [curve.getPoint(t).addScaledVector(normal,t===0||t===1?0:r),paint];
    });
  }
  // Each fan spreads above the fork and rolls down and out at its free edge.
  // CrownSprays can grow the smaller pendant leaves from any of these lobes.
  function fan(origin:THREE.Vector3,yaw:number,length:number,width:number,height:number,fall:number) {
    const sky=new THREE.Color('#6c793e'),shade=new THREE.Color('#313f2d');
    loft([9,6,4][tier],[14,9,6][tier],(t,a)=>{
      const s=Math.sin(Math.PI*t);
      const curl=1+.084*Math.sin(3*a+4*t+yaw)+.091*Math.sin(5*a-3*t);
      const fingers=.54*Math.sin(3*a+1.3*yaw)+.46*Math.sin(6*a-2*t);
      const x=length*(2*t-1+fingers*s*.13);
      const z=width*s**.68*Math.sin(a)*curl;
      const y=height*s**.76*Math.cos(a)*curl+height*.29*s-fall*t**3-.19*z*z
        +height*s*(.27*fingers-.26*Math.sin(a)**2);
      const p=new THREE.Vector3(x*Math.cos(yaw)-z*Math.sin(yaw),y,x*Math.sin(yaw)+z*Math.cos(yaw));
      return [p.add(origin),shade.clone().lerp(sky,smoothstep(y/height+.5*t,-.44,1.24))];
    },true);
    // A pair of scalloped locks tips over the rim of the long boughs.
    // Keep the underside broken when seen against the sky from below.
    if(length<.91)return;
    for(const side of [-1,1]){
      const angle=yaw+side*.84;
      const start=origin.clone().add(new THREE.Vector3(.48*width*Math.cos(angle),0,.48*width*Math.sin(angle)));
      const drop=height*(side<0?1.48:1.96);
      loft([6,4,3][tier],[7,5,4][tier],(t,a)=>{
        const s=Math.sin(Math.PI*t);
        const radius=width*(.62-.48*t)*s**.62;
        const x=width*(.63*t+.25*s)+radius*Math.cos(a);
        const z=.72*radius*Math.sin(a);
        const y=-drop*t**1.42+.25*radius*Math.cos(a);
        const p=new THREE.Vector3(x*Math.cos(angle)-z*Math.sin(angle),y,x*Math.sin(angle)+z*Math.cos(angle));
        return [p.add(start),shade.clone().lerp(sky,.37+.26*Math.cos(a)-.1*t)];
      },true);
    }
  }
  const at=(p:Point)=>sweep(...p,leaning);
  if(leaning){
    // The windward trees have lost the low arm. An airy double fork rises
    // into the opening on one side of the spine.
    const fork=at([.62,5.56,.39]),tip=at([1.8,6.47,1.07]),side=at([1.66,6.52,-.27]);
    arm([at([-.046,4.18,.09]),at([.24,5.10,.23]),fork,at([1.41,5.9,.79]),tip],.128);
    arm([fork,at([1.26,6.12,.13]),side],.078);
    fan(tip,1.18,1.23,.82,.64,1.12);
    fan(side,-.48,.96,.81,.69,.77);
    fan(tip.clone().add(new THREE.Vector3(.32,.33,-.09)),.19,.77,.57,.48,.56);
  }else{
    const elbow=at([-.61,4.91,.34]),high=at([.83,6.86,-.39]);
    const lowTip=at([-1.94,5.62,.53]),lowSide=at([-1.22,5.82,1.34]);
    const highTip=at([1.79,7.48,-.61]),highSide=at([1.09,7.51,-1.36]);
    arm([at([-.04,3.35,.07]),at([-.28,4.22,.16]),elbow,at([-1.34,5.24,.41]),lowTip],.117);
    arm([elbow,at([-.92,5.35,.7]),lowSide],.069);
    arm([at([-.03,4.98,.09]),at([.28,5.86,-.09]),high,at([1.39,7.35,-.48]),highTip],.131);
    arm([high,at([1.02,7.29,-.89]),highSide],.067);
    fan(lowTip,2.98,.99,.66,.44,.68);
    fan(lowSide,2.14,.89,.59,.5,.48);
    fan(highTip,.25,1.29,.88,.65,.85);
    fan(highSide,-1.22,1.07,.71,.52,.57);
    fan(lowTip.clone().add(new THREE.Vector3(-.25,.19,-.26)),3.84,.81,.44,.47,.61);
    fan(highTip.clone().add(new THREE.Vector3(.43,.18,.26)),.82,.86,.55,.44,.55);
  }

  const fans=new THREE.BufferGeometry();
  fans.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  const source=g.getAttribute('color');
  const color=new THREE.BufferAttribute(new (source.array.constructor as Uint16ArrayConstructor)(colors.length),4,source.normalized);
  for(let i=0;i<colors.length;i+=4)color.setXYZW(i/4,colors[i],colors[i+1],colors[i+2],colors[i+3]);
  fans.setAttribute('color',color);
  fans.setIndex(indices);
  fans.computeVertexNormals();
  const merged=mergeGeometries([g,fans]);
  if(merged)g.copy(merged);
  fans.dispose();
  merged?.dispose();
}

/** Keep adjacent silver trees from repeating the same silhouette. They
 * share a material and bark atlas. Work once per form, never per instance. */
export function forestStands(kind:string,trees:TreePlacement[],models:Map<string,THREE.BufferGeometry>,
  owned:THREE.BufferGeometry[]):[TreePlacement[],Map<string,THREE.BufferGeometry>][] {
  if(kind==='oak_edge_a'||kind==='oak_edge_b'){
    const crooked=kind==='oak_edge_a'?trees.filter(crookOak):[];
    const alternate=new Map<string,THREE.BufferGeometry>();
    for(const [tier,key] of [kind,kind+'-lod1',kind+'-lod2'].entries()){
      const source=models.get(key);
      if(!source)continue;
      carryOakFans(source,kind,tier);
      if(crooked.length){
        const copy=bendCrook(source);
        alternate.set(key,copy);
        owned.push(copy);
      }
    }
    if(crooked.length){
      const straight=trees.filter(t=>!crookOak(t));
      return straight.length?[[straight,models],[crooked,alternate]]:[[crooked,alternate]];
    }
  }
  if(kind!=='birch_edge_a')return [[trees,models]];
  const young:TreePlacement[]=[],mature:TreePlacement[]=[];
  for(const tree of trees){
    // A neighbour below the same crown tends to reach further for light.
    const nearest=(stand:TreePlacement[])=>stand.reduce((d,t)=>Math.min(d,(tree.x-t.x)**2+(tree.z-t.z)**2),Infinity);
    (nearest(mature)>nearest(young)?mature:young).push(tree);
  }
  const leaning=new Map<string,THREE.BufferGeometry>();
  for(const [tier,key] of [kind,kind+'-lod1',kind+'-lod2'].entries()){
    const source=models.get(key);
    if(!source)continue;
    function grow(g:THREE.BufferGeometry,windward:boolean){
      shapeLeader(g,windward);
      lowerFans(g,tier,windward);
      g.computeBoundingBox();
      g.computeBoundingSphere();
    }
    if(young.length){
      const copy=source.clone();
      leaning.set(key,copy);
      owned.push(copy);
      grow(copy,true);
    }
    if(mature.length)grow(source,false);
  }
  const stands:[TreePlacement[],Map<string,THREE.BufferGeometry>][]=[];
  if(mature.length)stands.push([mature,models]);
  if(young.length)stands.push([young,leaning]);
  return stands;
}
