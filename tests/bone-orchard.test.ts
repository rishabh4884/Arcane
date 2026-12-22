import * as THREE from 'three';
import { expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';

it('sets the pears beside both passes of the trail and releases all seven trunks on departure', () => {
  const particles=new ParticleSystem(1), obstacles:ForestEnvironment['obstacles']=[];
  const orchard=new Regions({obstacles} as ForestEnvironment,particles,particles);
  const stop=LEVELS.find(l=>regionFor(l).set==='orchard')!;
  orchard.placeLandmark('orchard',regionFor(stop).seed,landmarkMatrix(stop));
  orchard.setOnTrail(true);orchard.setOnTrail(true);orchard.group.updateMatrixWorld(true);
  expect(obstacles).toHaveLength(7);
  const wood=orchard.group.getObjectByName('The last pear and six little ribs') as THREE.Mesh;
  const p=new THREE.Vector3(),vertices=wood.geometry.attributes.position;
  for(const trunk of obstacles){
    const gap=Math.min(...banks.map(b=>Math.hypot(b.x-trunk.x,b.z-trunk.z)-Math.max(b.left,b.right)));
    expect(gap-trunk.radius).toBeGreaterThan(.6);
    let buried=false, above=false;
    for(let i=0;i<vertices.count;i++){
      p.fromBufferAttribute(vertices,i).applyMatrix4(wood.matrixWorld);
      if(Math.hypot(p.x-trunk.x,p.z-trunk.z)>trunk.radius*1.3)continue;
      const h=p.y-soilSurface(p.x,p.z);
      buried ||= h<-.03; above ||= h>trunk.height*.66;
    }
    expect(buried&&above).toBe(true);
  }
  orchard.setOnTrail(false);
  expect(obstacles).toHaveLength(0);
  orchard.clear();particles.dispose();
});
