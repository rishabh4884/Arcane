import * as THREE from 'three';
import {expect,it} from 'vitest';
import {lastFlower} from '../src/world/lastFlower';
import {flowerBankZ} from '../src/world/journeyFrame';
import {FLOWER_LAMP,gladeLights} from '../src/world/LanternLighting';

it('keeps the winter leaves on a sloping bank while the light follows the bowed flower',()=>{
  const soil=(x:number,z:number)=>.14*x-.17*z;
  const {group,update}=lastFlower(soil,true);
  const lamp=gladeLights.value[FLOWER_LAMP],saved=lamp.clone();
  const bell=group.getObjectByName('Lantern-flower corolla')!;
  const bed=group.getObjectByName('Winter rosette')!;
  expect(group.position.y).toBeCloseTo(soil(0,flowerBankZ));
  group.position.add(new THREE.Vector3(-20,3,8));
  group.rotation.y=1.3;group.scale.multiplyScalar(.42);
  group.updateMatrixWorld();
  const planted=bed.matrixWorld.clone();
  try{
    const path=new THREE.Box3();
    for(let i=0;i<300;i++){
      update(i/24);
      group.updateMatrixWorld();
      expect(bed.matrixWorld.equals(planted)).toBe(true);
      const pollen=bell.localToWorld(new THREE.Vector3(0,-.091,0));
      expect(lamp.toArray().slice(0,3)).toEqual(pollen.toArray());
      expect(lamp.w).toBeGreaterThan(.6);
      path.expandByPoint(pollen);
    }
    expect(path.getSize(new THREE.Vector3()).length()).toBeGreaterThan(.04);
    const light=lamp.clone();
    lastFlower(soil,false).update(1);
    expect(light.equals(lamp)).toBe(true);
  }finally{lamp.copy(saved);}
});
