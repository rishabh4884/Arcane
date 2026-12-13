import * as THREE from 'three';
import { placeLimb, plantHand } from '../../cutscene/reach.ts';
import { bump, smooth, type Anim, type CreaturePose } from '../rig/Rig.ts';
import type { Character } from '../rig/Character.ts';

/** Coil, throw the forelegs forward and drop between them. A short hop
 * stays down at eye level. From across the clearing she can really sail. */
export function widowSpring(a:Anim):void {
  const {rig:r,pose,progress:t}=a;
  const near=1-smooth(4.72,8.45,a.lookRange??9);
  const tell=pose==='windup', fly=pose==='strike';
  const flare=tell ? bump(.03,.68,t) : 0;
  const coil=tell ? smooth(.24,.81,t) : fly ? 1-smooth(0,.28,t) : 0;
  const air=fly ? bump(0,.78,t)*(1-near) : 0;
  const pour=fly ? smooth(.14,.64,t) : tell ? 0 : 1-smooth(.04,.4,t);
  const fold=fly ? bump(.56,1,t) : 0;
  const lift=fly ? bump(.05,.72,t) : 0;
  const take=near*pour;
  const watch=pose==='recover' ? near*smooth(.04,.4,t) : 0;
  const brace=pose==='recover'?bump(0,.14,t)*near:0;
  r.pos('hips',.09*fold, .18*flare-.69*coil+.84*air-.57*pour-.55*take-1.05*watch-.04*fold,
    -.29*coil+.15*lift-.21*fold-.25*watch-.15*take)
    .rot('abd',.24*coil-.18*lift+.22*pour)
    .rot('spine',-.17*flare+.23*coil+.25*air+.21*pour+.69*take+.79*watch+.12*brace,0,-.14*fold-.11*take+.1*brace)
    .rot('chest',.08*coil+.13*lift+.46*take+.39*watch,0,.18*fold)
    .rot('neck',-.19*coil-.13*pour-.33*take-.36*watch)
    .rot('head',.18*flare-.20*air-.93*take-.85*watch,.09*fold-.14*brace,.19*watch-.15*brace)
    .rotPair('fang',-.27*lift-.22*pour,0,.54*lift+.21*pour)
    .rotPair('palp',-.55*lift-.31*pour,0,.41*pour);
  for (const side of ['L','R'] as const) {
    const sign=side==='L'?1:-1;
    const rake=fly ? bump(.28+.09*sign,.96,t) : 0;
    r.rot('shoulder'+side,.31*coil-.52*lift+.32*pour-.61*rake,0,sign*(.41*flare+.47*lift+.18*pour+.22*watch))
      .rot('elbow'+side,-.75*coil-.52*lift-.33*rake)
      .rot('wrist'+side,.44*lift-.59*rake+.24*take,0,sign*.14*pour);
    for(let i=0;i<3;i++) r.rot('claw'+i+side,.61*lift-.35*rake,0,(i-1)*sign*.23*lift);
  }
}

/** Each pair leaves the soil and takes the load in turn. Solve the long
 * tibiae from the actual slope, independently of the thorax's follow-through. */
export function braceWidow(body:Character,pose:CreaturePose,t:number,ground:(x:number,z:number)=>number):void{
  const {bones,group}=body;
  const weight=pose==='windup' ? smooth(0,.21,t) : 1;
  const close=pose==='strike'?smooth(.26,.8,t):pose==='recover'?1-smooth(.02,.39,t):0;
  const catchUp=pose==='recover'?smooth(0,.092,t):0;
  const planted=pose==='strike'?smooth(.59,.97,t):pose==='recover'?1-smooth(.17,.58,t):0;
  const toe=new THREE.Vector3(),pole=new THREE.Vector3(),hook=new THREE.Vector3();
  for(const side of ['L','R'] as const){
    const sign=side==='L'?1:-1;
    // One high hook and one low catch. Guide the palms in towards the
    // centre of the lunge while the elbows stay outside the veil.
    if(close>0){
      const high=side==='L';
      const sweep=high?catchUp:1-catchUp;
      group.localToWorld(toe.set(sign*(.86-.43*sweep),1.68-.55*sweep,1.83+.09*sweep));
      group.localToWorld(pole.set(sign*1.45,high?2.27:1.1,.98));
      plantHand(body,side,toe,pole,close,hook.set(.04*sign,-.11,.04));
    }
    for(let k=1;k<=4;k++){
      const id=k+side, fan=2.5-k;
      const delay=.036*(k-1)+(sign<0?.028:0);
      const front=k===1;
      const reach=pose==='strike' ? bump(.05+delay,.9+delay,t) : 0;
      const lift=pose==='windup' && front ? bump(.03,.82,t) : 0;
      const height=front ? 1.42*lift+1.57*reach : reach*(.92-.11*k);
      const x=sign*(2.9+.29*Math.abs(fan)-(front?1.75:.42)*reach-.78*lift-(front?1.42*planted:0));
      const z=fan*1.38-.38+lift*.42+reach*(front?1.32:fan*.38)-(front?.78*planted:0);
      group.localToWorld(toe.set(x,0,z));
      toe.y=ground(toe.x,toe.z)+.007+height;
      group.localToWorld(pole.set(x*.72,3.68,z*.57));
      placeLimb(bones['leg'+id],bones['knee'+id],bones['foot'+id],toe,pole,weight,hook.set(.06*sign,-.05,.08));
    }
  }
}
