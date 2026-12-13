import * as THREE from 'three';
import type { Character } from '../world/rig/Character.ts';
import { smooth } from '../world/rig/Rig.ts';
import type { Shot } from './Cutscene.ts';
import { plantHand } from './reach.ts';

const palm=new THREE.Vector3(0,-.07,.02);
const upright=new THREE.Quaternion();

/** Snapshot the moving crook before the combat hand lets it go. Work in
 * shot space, after the last drawing and the new collapse have been mixed. */
export function takeCrook(s:Shot,figure:Character){
  const gear=figure.bellStaff!;
  const {staff,knot,mount,tongue}=gear;
  const {handR,elbowR,shoulderR}=figure.bones;
  // The combat chest scales slightly with a breath. Re-express the tip
  // in the rigid frame after detaching it from that changing hierarchy.
  const tip=knot.getWorldPosition(new THREE.Vector3());
  s.root.attach(staff);
  const from=staff.position.clone(), rotation=staff.quaternion.clone();
  const bellFrame=mount.getWorldQuaternion(new THREE.Quaternion());
  const knotStart=mount.worldToLocal(tip), angle=tongue.rotation.z, slack=gear.sway;
  const planted=s.at(-1.14,-6);
  const grip=staff.worldToLocal(handR.localToWorld(palm.clone())).multiply(staff.scale);
  const initialLift=s.stage.fall ? s.stage.fall.height-s.ground(s.stage.fall.hit.x,s.stage.fall.hit.z) : 0;
  if(!s.stage.fall)staff.scale.setScalar(1);
  function stand(){
    staff.position.copy(planted);
    staff.quaternion.identity();
  }
  if(!s.stage.fall)stand();
  else gear.cord(knotStart,1,slack);
  function stagger(u:number){
    if(u===0)return;
    const p=figure.group.position;
    p.y=s.ground(p.x,p.z)+initialLift*(1-smooth(0,.50,u));
    const drive=smooth(.08,.70,u);
    const slip=smooth(.70,.88,u);
    staff.position.lerpVectors(from,planted,drive);
    staff.position.y+=.26*Math.sin(Math.PI*drive);
    staff.quaternion.slerpQuaternions(rotation,upright,drive);
    const shoulder=shoulderR.getWorldPosition(new THREE.Vector3());
    const elbow=elbowR.getWorldPosition(new THREE.Vector3());
    const hand=handR.localToWorld(palm.clone());
    const hold=grip.clone();
    hold.y-=.21*slip;
    const arm=shoulder.distanceTo(elbow)+elbow.distanceTo(hand)-.012;
    // Swing the high end back towards the shoulder. The triangle
    // shoulder / ferrule / grip determines the smallest possible lean.
    const toward=shoulder.clone().sub(staff.position);
    const lever=hold.applyQuaternion(staff.quaternion);
    const d=toward.length(), h=lever.length();
    const limit=Math.acos(THREE.MathUtils.clamp((d*d+h*h-arm*arm)/Math.max(.001,2*d*h),-1,1));
    const swing=lever.angleTo(toward);
    const lean=Math.min(.97,Math.max(0,swing-limit))*(1-slip);
    if(lean>0){
      const axis=lever.clone().cross(toward).normalize();
      const tilt=new THREE.Quaternion().setFromAxisAngle(axis,lean);
      staff.quaternion.premultiply(tilt);
      lever.applyQuaternion(tilt);
    }
    const target=lever.add(staff.position);
    const pole=elbow.lerp(s.at(-1.14,-8.32,.91),smooth(.02,.36,u));
    if(u<.88){
      plantHand(figure,'R',target,pole,1-slip,palm,true);
      // While the foot is airborne a fully extended arm dictates where
      // the wood can go. After contact the foot becomes the fixed pivot.
      if(u<.70)staff.position.add(handR.localToWorld(hand.copy(palm)).sub(target));
    }
    // The casting hangs under the crook. The tongue and slack arrive
    // late, rebound once, then come to rest without a second note.
    const beat=Math.max(0,u-.70);
    const shock=Math.sin(beat*33)*Math.exp(-beat*13)*(1-smooth(.88,1,u));
    mount.quaternion.copy(staff.quaternion).invert().multiply(bellFrame.clone().slerp(upright,drive));
    mount.rotation.z+=.084*shock;
    tongue.rotation.z=angle*(1-drive)-.15*shock;
    const free=smooth(.03,.93,u);
    const end=knotStart.clone().lerp(new THREE.Vector3(-.06,-1.87,.12),free);
    end.z-=.17*Math.sin(Math.PI*free);
    end.x+=.13*shock;
    knot.rotation.z=.25*free;
    gear.cord(end,1,slack*(1-free)-.11*shock);
  }
  return {gear,planted,stand,stagger};
}
