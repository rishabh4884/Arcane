import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { SCRIPTS } from '../src/cutscene/scripts';
import { Shot } from '../src/cutscene/Cutscene';
import { rootThrone } from '../src/cutscene/rootThrone';
import type { Stage } from '../src/world/World';
import { soilSurface } from '../src/world/woodlandLayout';
import { SURFACES } from '../src/world/rig/Body';

it('holds the palms against the roots, clears the seat and keeps the offer in frame',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(44,16/9,.1,300);
  const shake=vi.fn();
  const shot=new Shot({scene,camera,illuminate:vi.fn(),shake} as unknown as Stage);
  const script=SCRIPTS.king,seat=rootThrone();
  seat.position.copy(shot.at(0,-17));seat.scale.setScalar(1.15);scene.add(seat);
  script.build(shot);
  const king=shot.get('king'),geometry=king.mesh.geometry;
  const pos=geometry.getAttribute('position'),surf=geometry.getAttribute('aSurf');
  const v=new THREE.Vector3(),down=new THREE.Vector3(0,-1,0);
  const point=(name:string)=>king.bones[name].getWorldPosition(new THREE.Vector3());
  let low=Infinity, contactError=0, maxReach=0;
  try{
    expect(scene.getObjectsByProperty('name','The traveller’s empty seat')).toHaveLength(1);
    for(let k=0;k<=31*12;k++){
      const t=k/12;
      shot.t=t;
      shot.camera_(script.camera,t);
      script.tick(shot,t,1/12);shot.update(1/12);
      scene.updateMatrixWorld(true);
      if(t<10 && k%6===0){
        for(const side of ['L','R']){
          const hand=point('hand'+side);
          const hit=new THREE.Raycaster(hand.clone().addScaledVector(down,-1),down).intersectObject(seat)[0];
          expect(hit).toBeDefined();
          contactError=Math.max(contactError,Math.abs(hand.y-hit.point.y));
        }
      }
      if(t<=15.6 && k%12===0){
        let ground=Infinity;
        for(let i=0;i<pos.count;i++){
          if(pos.getY(i)>2 || surf.getX(i)<SURFACES.fabric)continue;
          v.fromBufferAttribute(pos,i);king.mesh.applyBoneTransform(i,v);king.mesh.localToWorld(v);
          ground=Math.min(ground,v.y-soilSurface(v.x,v.z));
        }
        expect(ground).toBeLessThan(.08);
        low=Math.min(low,ground);
      }
      if(t>17)expect(point('hips').z).toBeGreaterThan(-14.2);
      if(t>24 && t<28.4){
        for(const name of ['handR','tip2R','head']){
          v.copy(point(name)).project(camera);
          maxReach=Math.max(maxReach,Math.abs(v.x),Math.abs(v.y));
        }
      }
    }
    expect(low).toBeGreaterThan(-.025);
    expect(contactError).toBeLessThan(.18);
    expect(maxReach).toBeLessThan(.94);
    expect(shake).toHaveBeenCalledTimes(1);
  }finally{
    shot.dispose();
    expect(king.mesh.geometry).not.toBe(geometry);
    seat.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();o.material.dispose();}});
  }
},16000);
