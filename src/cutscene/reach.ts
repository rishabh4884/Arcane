import * as THREE from 'three';
import type { Character } from '../world/rig/Character.ts';

/** Reach with a particular spot on the hand. Leave wrist rotation and finger acting intact. */
export function plantHand(figure:Character, side:'L'|'R', target:THREE.Vector3, pole:THREE.Vector3, weight:number, grip=new THREE.Vector3(),fromEvaluated=false) {
  const shoulder=figure.bones['shoulder'+side], elbow=figure.bones['elbow'+side], hand=figure.bones['hand'+side];
  // Between drawings the last contact correction is still on the skeleton. Begin
  // from the held drawing every time, or partial constraints creep at high fps.
  if(!fromEvaluated){figure.rig.restoreBone(shoulder.name);figure.rig.restoreBone(elbow.name);}
  if(weight<=0) return;
  placeLimb(shoulder,elbow,hand,target,pole,weight,grip);
}

/** Aim a two-joint limb at a contact, with the bend kept on the pole's side. The
 * contact can be offset from its end joint (a palm on bark, or a fang in a moving target). */
export function placeLimb(shoulder:THREE.Object3D,elbow:THREE.Object3D,hand:THREE.Object3D,
  target:THREE.Vector3,pole:THREE.Vector3,weight:number,grip:THREE.Vector3){
  const point=(joint:THREE.Object3D)=>joint.getWorldPosition(new THREE.Vector3());
  const start=point(shoulder), hinge=point(elbow), end=hand.localToWorld(grip.clone());
  const goal=end.clone().lerp(target,Math.min(weight,1));
  const direction=goal.clone().sub(start);
  const upper=start.distanceTo(hinge), lower=hinge.distanceTo(end);
  if(direction.lengthSq()<1e-10 || Math.min(upper,lower)<1e-5) return;
  const span=THREE.MathUtils.clamp(direction.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001);
  direction.normalize();
  const bend=pole.clone().sub(start);
  bend.addScaledVector(direction,-bend.dot(direction));
  if(bend.lengthSq()<1e-8) bend.copy(hinge).sub(start).addScaledVector(direction,-hinge.clone().sub(start).dot(direction));
  bend.normalize();
  const along=(upper*upper-lower*lower+span*span)/(2*span);
  const joint=start.clone().addScaledVector(direction,along).addScaledVector(bend,Math.sqrt(Math.max(0,upper*upper-along*along)));
  function aim(bone:THREE.Object3D,from:THREE.Vector3,to:THREE.Vector3) {
    const origin=point(bone);
    const swing=new THREE.Quaternion().setFromUnitVectors(from.sub(origin).normalize(),to.sub(origin).normalize());
    const parent=bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.premultiply(parent.clone().invert().multiply(swing).multiply(parent));
    bone.updateWorldMatrix(false,true);
  }
  aim(shoulder,hinge,joint);
  aim(elbow,hand.localToWorld(grip.clone()),start.clone().addScaledVector(direction,span));
}
