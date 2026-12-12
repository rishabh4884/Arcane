import * as THREE from 'three';
import type { Character } from '../world/rig/Character.ts';
import { FallenPerformance } from './FallenPerformance.ts';
import { terrainHeight, intersectTerrain, intersectObstacle, type Obstacle } from '../world/spatial.ts';
import type { CameraKey } from './Cutscene.ts';
import { sceneryDistance, nearbyScenery } from './scenerySightline.ts';
import type { Stage } from '../world/World.ts';

/** Author shots in metres around the fallen creature, then render them in the live forest. */
export function fieldStage(base:Stage,focus:readonly [number,number],fallen:THREE.Vector3, shots:readonly CameraKey[], obstacles:readonly Obstacle[], landmarks:THREE.Object3D[],figure?:Character,bodyYaw=0,bodyScale=1):Stage {
  const set=new THREE.Scene(), eye=base.camera.clone(false);
  set.name='Encounter farewell'; set.matrixAutoUpdate=false;
  base.scene.add(set);set.add(eye);
  const scale=figure ? figure.group.scale.x/bodyScale : 1;
  const facing=figure ? figure.yaw-bodyYaw : Math.atan2(base.camera.position.x-fallen.x,base.camera.position.z-fallen.z);
  // Turn the shot around its subject when a trunk or story prop would hide the action.
  // The same orientation is used throughout the sequence, including its travelling shots.
  const focusY = terrainHeight(...focus), ground = terrainHeight(fallen.x, fallen.z);
  const reach = 3 + Math.max(0, ...shots.flatMap(k => [k.p, k.l].map(p =>
    Math.hypot(p[0] - focus[0], p[1] - focusY, p[2] - focus[1]))));
  const lensReach = figure ? Math.max(reach*scale,base.camera.position.distanceTo(fallen)+.5) : reach*scale;
  const solids = nearbyScenery(landmarks, fallen, lensReach);
  const localObstacles = obstacles.filter(o => Math.hypot(fallen.x-o.x, fallen.z-o.z) < reach*scale + o.radius);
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
  const ray = new THREE.Ray();
  const up = new THREE.Vector3(0,1,0), direction = new THREE.Vector3(), side = new THREE.Vector3();
  const anchor = new THREE.Vector3(focus[0],focusY,focus[1]), destination = new THREE.Vector3(fallen.x,ground,fallen.z);
  let yaw=facing, orbit=0, best=Infinity;
  // On a live handoff only the lens may move around the action. Turning the
  // stage itself would change the direction in which the struck body falls.
  const orbitLens=(lens:THREE.Vector3,aim:THREE.Vector3,angle:number)=>
    lens.sub(aim).applyAxisAngle(up,angle).add(aim);
  // Grael falls across the frame, with the alder as a backdrop. A clear ray to
  // his hips from behind hides the hand and sweeps the lens through his chest.
  // Keep the dolly on the player's side, probing the hand as well as the face.
  const rootwarden=figure?.kind==='grael';
  // A body as long as the river spirit can put its head almost at the edge
  // of the image. Protect both ends as the camera comes round to the hands.
  const longBody=figure?.kind==='fenwyrm';
  for (let turn=0; turn<24; turn++) {
    const offset = (turn%2 ? -1 : 1) * Math.ceil(turn/2) * Math.PI/12;
    if(rootwarden && Math.abs(offset)>Math.PI/4)break;
    const angle=figure?facing:facing+offset;
    const place = (p: THREE.Vector3) => p.clone().sub(anchor).multiplyScalar(scale).applyAxisAngle(up,angle).add(destination);
    let loss = Math.abs(offset)*(rootwarden ? 1.8 : .02);
    for (const sample of samples) {
      const lens = place(sample.eye), aim = place(sample.look);
      if(figure)orbitLens(lens,aim,offset);
      lens.y = Math.max(lens.y,terrainHeight(lens.x,lens.z)+.43*scale);
      if(figure && (sample===samples[0] || sample===samples[samples.length-1])){
        // The lens also has to travel here from the killing blow, and back
        // to the trail after the gift. A clear final frame can hide a cut
        // through a bough on the way in.
        const start=base.camera.position, length=lens.distanceTo(start);
        if(length>.01){
          ray.set(start,direction.subVectors(lens,start).normalize());
          if(sceneryDistance(ray,solids,length)<length || intersectTerrain(ray,length)!==null)loss+=12;
        }
      }
      side.subVectors(aim,lens).cross(up).normalize();
      const rangeToAim = lens.distanceTo(aim);
      // Protect the lower third as well. A root against the near plane can
      // cover both hands while leaving a clear ray to the actor's face.
      const probes = rootwarden ? [[0,0],[-1.65,.15],[-.8,-.38],[.55,-.45]] :
        [[0,0],[-.75,0],[.75,0],[-.22*rangeToAim,-.17*rangeToAim],[.22*rangeToAim,-.17*rangeToAim]];
      if(longBody)for(const sign of [-1,1]){
        probes.push([sign*.69*rangeToAim,0],[sign*.57*rangeToAim,.15*rangeToAim]);
      }
      // The tines rise into the arch as the spirit stands. Check the space
      // above both shoulders too, before choosing which side to film from.
      if(figure?.kind==='stag' && sample.look.y-focusY>2.5){
        for(const x of [-.31,-.16,0,.16,.31])probes.push([x*rangeToAim,.35*rangeToAim]);
      }
      for (const [margin, rise] of probes) {
        direction.copy(aim).addScaledVector(side,margin).sub(lens);
        direction.y += rise;
        const range = rise ? direction.length()*.72 : Math.max(0,direction.length()-.2);
        ray.set(lens,direction.normalize());
        let nearest = intersectTerrain(ray,range) ?? Infinity;
        for (const o of localObstacles) nearest = Math.min(nearest,intersectObstacle(ray,o,range) ?? Infinity);
        nearest = sceneryDistance(ray,solids,Math.min(range,nearest));
        if (nearest < range) loss += (margin === 0 ? 2 : 1) * (1 + (range-nearest)/Math.max(1,range));
      }
      if (loss >= best) break;
    }
    if (loss < best) { best=loss; yaw=angle; orbit=figure?offset:0; }
    if (best === 0) break;
  }
  const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
  const origin=new THREE.Vector3(focus[0],terrainHeight(...focus),focus[1]).multiplyScalar(scale).applyQuaternion(rotation);
  origin.negate().add(new THREE.Vector3(fallen.x,terrainHeight(fallen.x,fallen.z),fallen.z));
  const frame=new THREE.Matrix4().compose(origin,rotation,new THREE.Vector3(scale,scale,scale));
  const worldToStage=frame.clone().invert();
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
  return {...base,fall:figure?new FallenPerformance(figure,base.camera,frame,scale):undefined,scene:set,camera:eye,particles:emitters(base.particles),mist:emitters(base.mist),
    light:(p,...rest)=>base.light(place(p),...rest),
    illuminate:(slot,p,...rest)=>base.illuminate(slot,place(p),...rest),
    field:{
      worldY(y){return y*scale+origin.y;},
      aim(eye,look){if(orbit)orbitLens(eye,look,orbit);},
      landmark(name){
        let mark:THREE.Vector3|undefined;
        for(const group of landmarks)group.traverseVisible(node=>{
          if(!mark && node.name===name)mark=node.getWorldPosition(new THREE.Vector3()).applyMatrix4(worldToStage);
        });
        return mark;
      },
      ground(x,z){const p=place(new THREE.Vector3(x,0,z));return (terrainHeight(p.x,p.z)-origin.y)/scale;},
      begin(){set.matrix.identity();set.updateMatrixWorld(true);},
      finish(){
        set.matrix.copy(frame);set.updateMatrixWorld(true);
        eye.getWorldPosition(base.camera.position);base.camera.quaternion.copy(rotation).multiply(eye.quaternion);
        base.camera.fov=eye.fov;base.camera.updateProjectionMatrix();base.camera.updateMatrixWorld(true);
      },
      dispose(){set.removeFromParent();}
    }
  };
}
