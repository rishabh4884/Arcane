import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { patchedShelter } from '../src/world/goblinCamp';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { rootShadow, roundFootprint } from '../src/world/pollard';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';

describe('the camp on the switchback',()=>{
  const ground=(x:number,z:number)=>.11*x-.14*z;
  it('keeps shared seams sewn and the ridge and corner ties still in a gust',()=>{
    const shelter=patchedShelter(0,0,.7,ground,1,true);
    const awning=shelter.group.getObjectByName('Sailcloth, patches and rolled hems') as THREE.Mesh;
    const pos=awning.geometry.attributes.position;
    const reference=pos.clone(),pairs=new Map<string,number>();
    const a=new THREE.Vector3(),b=new THREE.Vector3();
    let joined=0,free=0,fixed=0,opening=0;
    shelter.update(1.3);
    for(let i=0;i<pos.count;i++){
      a.fromBufferAttribute(reference,i);
      const key=a.toArray().join('/');
      const first=pairs.get(key);
      if(first!==undefined){
        joined++;
        opening=Math.max(opening,a.fromBufferAttribute(pos,i).distanceTo(b.fromBufferAttribute(pos,first)));
      }else pairs.set(key,i);
      const shift=a.fromBufferAttribute(reference,i).distanceTo(b.fromBufferAttribute(pos,i));
      if(shift>.01)free++;
      const along=a.x*Math.cos(.7)-a.z*Math.sin(.7),across=a.x*Math.sin(.7)+a.z*Math.cos(.7);
      if(Math.abs(across)<.0001 || (Math.abs(Math.abs(along)-1.5)<.0001 && Math.abs(across)>1.3)){
        fixed++;expect(shift).toBeLessThan(.002);
      }
    }
    expect(fixed).toBeGreaterThan(50);
    expect(joined).toBeGreaterThan(40);
    expect(opening).toBe(0);
    expect(free).toBeGreaterThan(40);
  });

  it('fills the middle of contact shadows for pots without making a hole at the centre',()=>{
    const mesh=rootShadow([],ground,[roundFootprint(-1,2,.4,.64)]);
    const ray=new THREE.Raycaster(new THREE.Vector3(-.984,1,2.016),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(mesh)[0];
    expect(hit.point.y).toBeCloseTo(ground(hit.point.x,hit.point.z)+.015);
    const wash=mesh.geometry.attributes.wash;
    for(const v of [hit.face!.a,hit.face!.b,hit.face!.c])expect(wash.getX(v)).toBeCloseTo(.64);
    mesh.geometry.dispose();mesh.material.dispose();
  });

  it.each(['market','warcamp'])('keeps the %s guy ropes, pegs and fencing off all legs of the trail',piece=>{
    const particles=new ParticleSystem(1),obstacles:ForestEnvironment['obstacles']=[];
    const camp=new Regions({obstacles} as ForestEnvironment,particles,particles);
    const stop=LEVELS.find(l=>regionFor(l).set===piece)!;
    const matrix=landmarkMatrix(stop);
    camp.placeLandmark(regionFor(stop).set!,regionFor(stop).seed,matrix);
    camp.group.updateMatrixWorld(true);
    const p=new THREE.Vector3(),origin=new THREE.Vector3().setFromMatrixPosition(matrix);
    const nearby=banks.filter(b=>Math.hypot(b.x-origin.x,b.z-origin.z)<20);
    let gap=Infinity;
    camp.group.traverse(o=>{
      if(!(o instanceof THREE.Mesh)||!o.geometry.attributes.position) return;
      const positions=o.geometry.attributes.position;
      for(let i=0;i<positions.count;i++){
        p.fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld);
        for(const b of nearby){
          const dx=p.x-b.x,dz=p.z-b.z;
          if(Math.abs(dx)<2.5 && Math.abs(dz)<2.5)gap=Math.min(gap,Math.hypot(dx,dz)-Math.max(b.left,b.right));
        }
      }
    });
    expect(gap).toBeGreaterThan(.04);
    camp.clear();particles.dispose();
  });
});
