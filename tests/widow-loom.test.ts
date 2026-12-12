import * as THREE from 'three';
import {expect,it} from 'vitest';
import {Regions} from '../src/world/regions';
import {ParticleSystem} from '../src/world/particles';
import type {ForestEnvironment} from '../src/world/ForestEnvironment';
import {widowLoom} from '../src/world/widowLoom';
import {mulberry} from '../src/world/rig/Body';

it('holds silk lashings in the hazel as torn ends blow free',()=>{
  const {lattice,leads,remnants,supports}=widowLoom((x,z)=>.09*x+.12*z,mulberry(33*7919),7);
  const wood=supports.geometry.getAttribute('position');
  for(const lines of [lattice,leads,remnants]){
    const {position,flex}=lines.geometry.attributes;
    const fixed=new Set<string>();
    let loose=false;
    for(let i=0;i<position.count;i++){
      if(flex.getX(i)>1)loose=true;
      if(flex.getX(i)!==0)continue;
      const point=new THREE.Vector3().fromBufferAttribute(position,i);
      const key=point.toArray().join(',');
      if(fixed.has(key))continue;
      fixed.add(key);
      let distance=Infinity;
      const sample=new THREE.Vector3();
      for(let j=0;j<wood.count;j++)distance=Math.min(distance,sample.fromBufferAttribute(wood,j).distanceTo(point));
      expect(distance).toBeLessThan(.4);
    }
    expect(fixed.size).toBeGreaterThanOrEqual(lines===lattice?20:2);
    expect(loose).toBe(true);
  }
});

it('keeps the catch in the nursery, with leads on the approach and torn strands on departure',()=>{
  const particles=new ParticleSystem(1);
  const obstacles: ForestEnvironment['obstacles']=[];
  const site=new Regions({obstacles} as ForestEnvironment,particles,particles);
  site.placeLandmark('loom',33*7919,new THREE.Matrix4());
  const layers=['Nursery webs','Approach silk','Torn silk'].map(name=>
    (site.group.getObjectByName(name) as THREE.LineSegments<THREE.BufferGeometry,THREE.LineBasicMaterial>).material);
  for(const offset of [-2,-1,0,1,2,1,0,-1,-2]){
    site.setNurserySilk(offset);
    expect(layers.map(m=>m.opacity>0)).toEqual([offset===0,offset===0||offset===-1,offset===0||offset===1]);
  }
  site.clear();
  particles.dispose();
});
