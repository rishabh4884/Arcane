import * as THREE from 'three';
import { terrainHeight, intersectTerrain, intersectObstacle, type Obstacle } from '../world/spatial.ts';
import type { CameraKey } from './Cutscene.ts';
import type { Stage } from '../world/World.ts';

// Extract only the opaque scenery in reach of the camera move. Instanced tree
// roots and leaning boughs can fill a shot well outside the movement collider.
function nearbyScenery(groups: readonly THREE.Object3D[], centre: THREE.Vector3, reach: number) {
  const solids: THREE.Mesh[] = [];
  const area = new THREE.Sphere(centre, reach);
  const matrix = new THREE.Matrix4(), bounds = new THREE.Box3();
  const add = (source: THREE.Mesh, placement: THREE.Matrix4) => {
    if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
    bounds.copy(source.geometry.boundingBox!).applyMatrix4(placement);
    if (!bounds.intersectsSphere(area)) return;
    const proxy = new THREE.Mesh(source.geometry, source.material);
    proxy.matrixWorld.copy(placement);
    solids.push(proxy);
  };
  for (const group of groups) {
    group.updateWorldMatrix(true, true);
    group.traverseVisible(object => {
      if (!(object instanceof THREE.Mesh) || /ground/i.test(object.name)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.every(m => m.transparent && !m.depthWrite)) return;
      if (object instanceof THREE.InstancedMesh) {
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, matrix);
          add(object, matrix.premultiply(object.matrixWorld));
        }
      } else add(object, object.matrixWorld);
    });
  }
  return solids;
}

/** Author shots in metres around the fallen creature, then render them in the live forest. */
export function fieldStage(base:Stage,focus:readonly [number,number],fallen:THREE.Vector3, shots:readonly CameraKey[], obstacles:readonly Obstacle[], landmarks:THREE.Object3D[]):Stage {
  const set=new THREE.Scene(), eye=base.camera.clone(false);
  set.name='Encounter farewell'; set.matrixAutoUpdate=false;
  base.scene.add(set);set.add(eye);
  const facing=Math.atan2(base.camera.position.x-fallen.x,base.camera.position.z-fallen.z);
  // Turn the shot around its subject when a trunk or story prop would hide the action.
  // The same orientation is used throughout the sequence, including its travelling shots.
  const focusY = terrainHeight(...focus), ground = terrainHeight(fallen.x, fallen.z);
  const reach = 3 + Math.max(0, ...shots.flatMap(k => [k.p, k.l].map(p =>
    Math.hypot(p[0] - focus[0], p[1] - focusY, p[2] - focus[1]))));
  const solids = nearbyScenery(landmarks, fallen, reach);
  const localObstacles = obstacles.filter(o => Math.hypot(fallen.x-o.x, fallen.z-o.z) < reach + o.radius);
  const samples: Array<{ eye: THREE.Vector3; look: THREE.Vector3 }> = [];
  shots.forEach((key, i) => {
    const next = shots[i+1] ?? key;
    const segments = i+1 === shots.length ? 1 : Math.max(2, Math.ceil(Math.max(
      Math.hypot(...key.p.map((v,j) => v-next.p[j])),
      Math.hypot(...key.l.map((v,j) => v-next.l[j]))) / 2));
    for (let j=0; j<segments; j++) samples.push({
      eye: new THREE.Vector3(...key.p).lerp(new THREE.Vector3(...next.p), j/segments),
      look: new THREE.Vector3(...key.l).lerp(new THREE.Vector3(...next.l), j/segments)
    });
  });
  const ray = new THREE.Raycaster(), hits: THREE.Intersection[] = [];
  const up = new THREE.Vector3(0,1,0), direction = new THREE.Vector3(), side = new THREE.Vector3();
  const anchor = new THREE.Vector3(focus[0],focusY,focus[1]), destination = new THREE.Vector3(fallen.x,ground,fallen.z);
  let yaw = facing, best = Infinity;
  for (let turn=0; turn<24; turn++) {
    const offset = (turn%2 ? -1 : 1) * Math.ceil(turn/2) * Math.PI/12;
    const angle = facing + offset;
    const place = (p: THREE.Vector3) => p.clone().sub(anchor).applyAxisAngle(up,angle).add(destination);
    let loss = Math.abs(offset)*.02;
    for (const sample of samples) {
      const lens = place(sample.eye), aim = place(sample.look);
      lens.y = Math.max(lens.y,terrainHeight(lens.x,lens.z)+.43);
      side.subVectors(aim,lens).cross(up).normalize();
      const rangeToAim = lens.distanceTo(aim);
      // Protect the lower third as well. A root against the near plane can
      // cover both hands while leaving a clear ray to the actor's face.
      const probes = [[0,0],[-.75,0],[.75,0],[-.22*rangeToAim,-.17*rangeToAim],[.22*rangeToAim,-.17*rangeToAim]];
      for (const [margin, rise] of probes) {
        direction.copy(aim).addScaledVector(side,margin).sub(lens);
        direction.y += rise;
        const range = rise ? direction.length()*.72 : Math.max(0,direction.length()-.2);
        ray.set(lens,direction.normalize()); ray.far = range;
        hits.length = 0;
        let nearest = intersectTerrain(ray.ray,range) ?? Infinity;
        for (const o of localObstacles) nearest = Math.min(nearest,intersectObstacle(ray.ray,o,range) ?? Infinity);
        ray.intersectObjects(solids,false,hits);
        nearest = Math.min(nearest,hits[0]?.distance ?? Infinity);
        if (nearest <= range) loss += (margin === 0 ? 2 : 1) * (1 + (range-nearest)/Math.max(1,range));
      }
      if (loss >= best) break;
    }
    if (loss < best) { best=loss; yaw=angle; }
    if (best === 0) break;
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
