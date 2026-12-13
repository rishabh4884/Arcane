import * as THREE from 'three';
import { heraldStar } from '../world/render/HeraldStars.ts';
import { smooth } from '../world/rig/Rig.ts';
import { flareTexture, glowSprite } from '../world/vfx.ts';
import type { Shot } from './Cutscene.ts';

/** When the note reaches the Kindler it opens into the very same bend
 * of seven lights that the Herald traced on the high branch. */
export function lastOvertone(s:Shot){
  const {staff,knot}=s.get('herald').bellStaff!;
  const cord=Array.from({length:15},(_,i)=>staff.getObjectByName('Pull cord '+(i+1))!);
  const hands=s.actors.get('hands')!;
  hands.input.continuous=true;
  const silver=new THREE.Color('#bcd8ef');
  const note=glowSprite(silver,.25,undefined,0);
  note.name='Resonance';
  s.root.add(note);
  const centre=heraldStar(3);
  const right=new THREE.Vector3().crossVectors(centre,new THREE.Vector3(0,1,0)).normalize();
  const up=new THREE.Vector3().crossVectors(right,centre);
  const stars=Array.from({length:7},(_,i)=>{
    const star=glowSprite(i===4?'#ffd799':silver,.02,i===3?flareTexture():undefined,0);
    if(i===3)star.material.rotation=.24;
    const core=glowSprite(i===4?'#ffebba':'#ecf7ff',.38,undefined,0);
    star.add(core);
    star.name='Road star '+i;
    s.root.add(star);
    const d=heraldStar(i);
    const offset=new THREE.Vector3(d.dot(right),d.dot(up),.32*(1-d.dot(centre))).multiplyScalar(.47);
    return {star,offset,core};
  });
  function receive(t:number){
    const raised=smooth(10.48,11.86,t),lower=smooth(13.85,14.98,t);
    s.act('hands','strike',raised*(1-lower));
    hands.input.extra=({rig})=>{
      for(const side of ['R','L']){
        const sign=side==='R'?1:-1;
        const lag=side==='R'?0:.17;
        const cup=smooth(10.81+lag,11.94+lag,t), close=smooth(13.25+lag,14.09+lag,t);
        const tremor=.015*Math.sin((t-lag)*17)*Math.exp(-Math.max(0,t-11.89)*2)*cup;
        rig.pos('elbow'+side,sign*(.015*cup+.034*close),.065*cup-lag*.13+.009*close,0)
          .rot('wrist'+side,-.14*cup,sign*((.89+lag)*cup+.18*close),sign*(.23*cup+tremor))
          .rot('t1'+side,.10*cup,.04,sign*.12*close).rot('t2'+side,.3*close);
        ['p','r','m','i'].forEach((finger,i)=>{
          const fold=(.34-.065*i)*cup+.54*smooth(13.15+.09*i+lag,13.83+.09*i+lag,t);
          rig.rot(finger+'1'+side,.69*fold+tremor).rot(finger+'2'+side,fold).rot(finger+'3'+side,.68*fold);
        });
      }
    };
  }
  function shine(t:number){
    const lit=t>=8.25 && t<14.36;
    note.visible=lit;
    for(const {star} of stars)star.visible=lit && t>11.54;
    if(!lit)return;
    // Run down the moving links, wait for his hand to open, then
    // catch the resonance in the gap between the two palms.
    const link=cord.length*smooth(8.25,9.55,t);
    const i=Math.min(cord.length-1,Math.floor(link));
    const start=link<cord.length ? cord[i].localToWorld(new THREE.Vector3(0,.5-(link-i),0))
      : knot.getWorldPosition(new THREE.Vector3());
    const travel=smooth(10.14,11.9,t),hold=smooth(11.58,12.59,t),rest=smooth(13.21,14.28,t);
    // Let the lights float between the fingers, above the crossing
    // thumbs. They sink into the palms as the last fingers curl.
    const pad=(side:string)=>hands.figure.bones['hand'+side].localToWorld(new THREE.Vector3(0,.106-.064*rest,.045));
    const catchPoint=pad('R').lerp(pad('L'),.5);
    const pulse=Math.sin(t*17)*Math.exp(-Math.abs(t-11.8)*2.7);
    note.position.copy(start).lerp(catchPoint,travel);
    note.position.y+=.21*Math.sin(Math.PI*travel)+.005*pulse;
    note.scale.setScalar(.231-.136*travel+.012*pulse);
    note.material.opacity=smooth(8.25,8.46,t)*(.88-.63*hold+.09*pulse)*(1-rest);
    const tilt=s.camera.getWorldQuaternion(new THREE.Quaternion());
    for(const [j,{star,offset,core}] of stars.entries()){
      const reach=smooth(11.54+Math.abs(3-j)*.13,12.52+Math.abs(3-j)*.13,t);
      star.position.copy(offset).applyQuaternion(tilt).multiplyScalar(reach*(1-rest)).add(note.position);
      star.scale.setScalar(j===3?.043:j===4?.027:j===5?.013:.020);
      star.material.opacity=reach*(1-rest)*(j===3?.90:.54+.10*Math.cos(t*3.4+j));
      core.material.opacity=reach*(1-rest)*.93;
    }
    s.stage.illuminate?.(0,note.position,silver,(.28+.32*travel+.12*pulse)*(1-rest),.92-.64*travel);
  }
  return {receive,shine};
}
