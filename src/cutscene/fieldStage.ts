import * as THREE from 'three';
import { terrainHeight, intersectObstacle, type Obstacle } from '../world/spatial.ts';
import type { CameraKey } from './Cutscene.ts';
import type { Stage } from '../world/World.ts';

/** Author shots in metres around the fallen creature, then render them in the live forest. */
export function fieldStage(base:Stage,focus:readonly [number,number],fallen:THREE.Vector3, shots:readonly CameraKey[], obstacles:readonly Obstacle[], landmarks:THREE.Object3D[]):Stage {
  const set=new THREE.Scene(), eye=base.camera.clone(false);
  set.name='Encounter farewell'; set.matrixAutoUpdate=false;
  base.scene.add(set);set.add(eye);
  const facing=Math.atan2(base.camera.position.x-fallen.x,base.camera.position.z-fallen.z);
  // Turn the shot around its subject when a trunk or story prop would hide the action.
  // The same orientation is used throughout the sequence, including its travelling shots.
  const aim=new THREE.Vector3(fallen.x,terrainHeight(fallen.x,fallen.z)+1.05,fallen.z);
  const ray=new THREE.Raycaster();
  const solidProps: THREE.Mesh[] = [];
  for (const group of landmarks) {
    group.updateWorldMatrix(true, true);
    group.traverseVisible(object => {
      if (object instanceof THREE.Mesh) solidProps.push(object);
    });
  }
  const focusY=terrainHeight(...focus);
  let yaw=facing,best=-Infinity;
  for(const offset of [0,-.38,.38,-.8,.8,-1.35,1.35,-2.1,2.1,Math.PI]){
    const angle=facing+offset, sin=Math.sin(angle),cos=Math.cos(angle);
    let score=-Math.abs(offset)*.22;
    for(const {p} of shots){
      const dx=p[0]-focus[0], dz=p[2]-focus[1];
      const x=fallen.x+dx*cos+dz*sin,z=fallen.z-dx*sin+dz*cos;
      const eye=new THREE.Vector3(x,Math.max(terrainHeight(x,z)+.45,aim.y-1.05+p[1]-focusY),z);
      const dir=aim.clone().sub(eye),range=dir.length();ray.set(eye,dir.normalize());ray.far=range;
      if(obstacles.some(o=>intersectObstacle(ray.ray,o,range)!==null)) score-=8;
      if(ray.intersectObjects(solidProps,false).some(hit=>hit.distance<range-.52))score-=5;
      const clearance=Math.min(2,...obstacles.map(o=>Math.hypot(x-o.x,z-o.z)-o.radius));
      score+=Math.min(1,clearance);
    }
    if(score>best){best=score;yaw=angle;}
  }
  const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
  const origin=new THREE.Vector3(focus[0],terrainHeight(...focus),focus[1]).applyQuaternion(rotation);
  origin.negate().add(new THREE.Vector3(fallen.x,terrainHeight(fallen.x,fallen.z),fallen.z));
  const frame=new THREE.Matrix4().compose(origin,rotation,new THREE.Vector3(1,1,1));
  const place=(p:THREE.Vector3)=>p.clone().applyMatrix4(frame);
  const emitters=(system:Stage['particles']):Stage['particles']=>({
    emit(p){
      const at=place(new THREE.Vector3(p.x,p.y,p.z));
      const v=new THREE.Vector3(p.vx,p.vy,p.vz).applyQuaternion(rotation);
      system.emit({...p,x:at.x,y:at.y,z:at.z,vx:v.x,vy:v.y,vz:v.z});
    },
    burst(at,count,options){
      system.burst(place(at),count,{...options,direction:options.direction?.clone().applyQuaternion(rotation)});
    }
  });
  return {...base,scene:set,camera:eye,particles:emitters(base.particles),mist:emitters(base.mist),
    light:(p,...rest)=>base.light(place(p),...rest),
    illuminate:(slot,p,...rest)=>base.illuminate(slot,place(p),...rest),
    field:{
      ground(x,z){const p=place(new THREE.Vector3(x,0,z));return terrainHeight(p.x,p.z)-origin.y;},
      begin(){set.matrix.identity();set.updateMatrixWorld(true);},
      finish(){
        set.matrix.copy(frame);set.updateMatrixWorld(true);
        eye.getWorldPosition(base.camera.position);eye.getWorldQuaternion(base.camera.quaternion);
        base.camera.fov=eye.fov;base.camera.updateProjectionMatrix();base.camera.updateMatrixWorld(true);
      },
      dispose(){set.removeFromParent();}
    }
  };
}
