import * as THREE from 'three';
import type { Character } from '../world/rig/Character.ts';

// Solve in world space so a planted palm stays put as the spine twists above it.
export function plantHand(figure:Character,side:'L'|'R',target:THREE.Vector3,pole:THREE.Vector3,weight:number) {
  if(weight<=0) return;
  const bone=(joint:string)=>figure.bones[joint+side];
  const shoulder=bone('shoulder'),elbow=bone('elbow'),wrist=bone('wrist');
  const point=(joint:THREE.Object3D)=>joint.getWorldPosition(new THREE.Vector3());
  const aim=(joint:THREE.Object3D,child:THREE.Object3D,to:THREE.Vector3)=>{
    const origin=point(joint);
    const swing=new THREE.Quaternion().setFromUnitVectors(point(child).sub(origin).normalize(),to.clone().sub(origin).normalize());
    const parent=joint.parent!.getWorldQuaternion(new THREE.Quaternion());
    joint.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
    joint.updateWorldMatrix(false,true);
  };
  const start=point(shoulder), hinge=point(elbow), end=point(wrist);
  const socket=point(bone('hand'));
  const goal=end.clone().lerp(target.clone().sub(socket).add(end),weight);
  const direction=goal.clone().sub(start);
  const upper=start.distanceTo(hinge),lower=hinge.distanceTo(end);
  const span=THREE.MathUtils.clamp(direction.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001);
  direction.normalize();
  const bend=pole.clone().sub(start);
  bend.addScaledVector(direction,-bend.dot(direction)).normalize();
  const along=(upper*upper-lower*lower+span*span)/(2*span);
  const joint=start.clone().addScaledVector(direction,along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
  aim(shoulder,elbow,joint);
  aim(elbow,wrist,start.clone().addScaledVector(direction,span));
}
