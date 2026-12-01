import * as THREE from 'three';
import { WARDEN, lanternFlower } from './cast.ts';
import { type Script,type V3 } from './Cutscene.ts';
import { plantHand } from './reach.ts';
import { terrainHeight } from '../world/spatial.ts';
import { tube } from '../world/rig/Body.ts';
import { bump,smooth } from '../world/rig/Rig.ts';

const frame=(x:number,y:number,z:number):V3=>[x,terrainHeight(x,z)+y,z];
const pegX=-.84,pegZ=-5.55;
const pegHeight=terrainHeight(0,-6)+2.63;
const rest=new THREE.Vector3(pegX,pegHeight,pegZ);
const hanging=new THREE.Quaternion().setFromEuler(new THREE.Euler(.11,-.18,-.10));
const inspecting=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.63,-.86,.18,'YXZ'));
const palm=new THREE.Vector3(0,-.15,.045);

/** The right hand unhooks the mask. The left steadies its opposite temple
 * only after the mask comes within reach. Both release after the rim seats. */
export const wandererArrival:Script={
  id:'name',region:'edge',duration:25,mood:'dawn',memory:true,
  camera:[
    {t:0,p:frame(2.4,1.75,-.6),l:frame(-2,2.65,-7.4),fov:49},
    {t:5.4,p:frame(1.5,2.6,-2.9),l:frame(-.16,3.72,-6),fov:44},
    {t:7,p:frame(.69,4.30,-3.73),l:frame(0,4.30,-5.90),fov:35,ease:'cut'},
    {t:10,p:frame(.70,3.72,-3.48),l:frame(-.34,3.62,-5.75),fov:37},
    {t:12.6,p:frame(.76,3.17,-3.54),l:frame(-.40,3.31,-5.57),fov:40},
    {t:16.1,p:frame(.80,3.66,-3.38),l:frame(-.05,3.83,-5.60),fov:39},
    {t:20.3,p:frame(1.23,4.22,-3.49),l:frame(0,4.23,-5.82),fov:36},
    {t:25,p:frame(1.68,3.93,-2.95),l:frame(.09,4.13,-5.85),fov:42},
  ],
  lines:[
    {at:.9,until:4.9,text:'When he first came over the ridge, he had seeds in his pocket and a hole in one boot.',kind:'caption'},
    {at:5.5,until:9.3,speaker:'The Wanderer',text:'Morning. Is this where I leave my name?'},
    {at:10.1,until:14.9,text:'Someone had hung an alder face at the crossing. The leather was soft where other hands had lifted it.',kind:'caption'},
    {at:16.0,until:19.3,speaker:'The Wanderer',text:'All right, then. How do I look?'},
    {at:21.1,until:24.6,text:'He stayed for supper. Years later, the children still called him the Wanderer.',kind:'caption'},
  ],
  build(s){
    const man=s.actor('warden',WARDEN,-2.7,-7.8,.58,0,.4);
    man.group.scale.setScalar(.55);
    // His first borrowed face hangs from a worn peg in the crossing marker.
    const post=new THREE.Group(),foot=s.ground(pegX,pegZ-.55);
    const beam=(pts:V3[],r:number[],color:string)=>post.add(new THREE.Mesh(tube(pts,r,{radial:14,segments:22}),
      new THREE.MeshStandardMaterial({color,roughness:1})));
    beam([[pegX-.08,foot-.14,pegZ-.59],[pegX-.06,foot+.61,pegZ-.58],[pegX,pegHeight-.43,pegZ-.54],[pegX+.05,pegHeight+.22,pegZ-.51]],
      [.21,.19,.16,.132],'#705840');
    beam([[pegX-.02,pegHeight-.07,pegZ-.55],[pegX-.006,pegHeight+.045,pegZ-.37],[pegX+.015,pegHeight+.12,pegZ-.29]],
      [.078,.059,.038],'#8e7051');
    s.add(post);
    for(const [dx,dz,size] of [[-.21,-.18,.31],[.19,-.31,.25],[-.30,.15,.21]]){
      const flower=lanternFlower(size);flower.group.position.copy(s.at(pegX+dx,pegZ-.52+dz));s.add(flower.group);
    }
  },
  tick(s,t){
    const figure=s.get('warden'),lift=smooth(10.9,13.1,t),wear=smooth(17.7,20.3,t);
    s.act('warden','idle');
    s.travel('warden',[-2.7,-7.8],[0,-6],0,5.35,false);
    s.face('warden',.34-.61*smooth(5.9,9.8,t)+.39*smooth(19.7,22.4,t));
    const dip=bump(7.6,14.5,t),measure=bump(12.6,18.9,t);
    s.look('warden',s.at(pegX+lift*.68,pegZ+.4,2.60+lift*.94+wear*1.0));
    const speaking=bump(5.5,9.2,t)+bump(16,19.1,t);
    const reach=smooth(8.65,10.7,t)*(1-smooth(20.6,22.4,t));
    const steady=smooth(12.6,14.6,t)*(1-smooth(18.45,19.65,t));
    s.actors.get('warden')!.input.extra=({rig})=>{
      rig.pos('hips',-.18*dip,-.34*dip,.09*dip).rot('spine',.19*dip,-.12*dip,-.16*dip)
        .rotPair('thigh',-.24*dip).rotPair('knee',.43*dip)
        .rot('neck',.21*dip+.13*measure).rot('head',.12*measure,.12*measure,-.10*measure)
        .pos('smile',0,.009+.008*speaking*Math.sin(t*9),.003).scl('smile',.08*speaking,.12*speaking,0)
        .pos('browL',0,.025*measure,0).rot('browL',0,0,.10*measure)
        .rot('wristR',-.31*reach,.30*reach,.26*reach)
        .rot('wristL',-.43*steady,-.23*steady,-.22*steady);
      for(const side of ['R','L'] as const){
        const grasp=side==='R'?smooth(10.15,10.9,t)*reach:smooth(14.2,15,t)*steady;
        for(let i=0;i<5;i++)rig.rot('digit'+i+side,.035*grasp,0,(side==='R'?1:-1)*(i===4?-.46:.53)*grasp)
          .rot('tip'+i+side,0,0,(side==='R'?1:-1)*.62*grasp);
      }
    };
    s.afterPose=()=>{
      const mask=figure.bones.alderMask;
      figure.rig.restoreBone('alderMask');
      const seat=mask.getWorldPosition(new THREE.Vector3()), worn=mask.getWorldQuaternion(new THREE.Quaternion());
      const up=smooth(10.9,11.64,t),draw=smooth(11.29,13.68,t);
      const held=s.at(-.10,-5.15,3.66+.11*measure);
      const pos=rest.clone().lerp(held,draw);pos.y+=.21*up*(1-draw);
      // Bring it up clear of the nose first, then take the slack out of the tie.
      pos.lerp(seat,wear);pos.z+=.18*Math.sin(wear*Math.PI);
      const q=hanging.clone().slerp(inspecting,smooth(11.65,15.36,t)).slerp(worn,wear);
      const head=figure.bones.head;
      mask.position.copy(head.worldToLocal(pos.clone()));
      mask.quaternion.copy(head.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
      mask.updateWorldMatrix(false,true);
      for(const side of ['R','L'] as const){
        const sign=side==='R'?-1:1, target=mask.localToWorld(new THREE.Vector3(sign*.365,.04,-.060));
        const pole=s.at(sign*1.65,-5.71,3.04);
        plantHand(figure,side,target,pole,side==='R'?reach:steady,palm);
      }
      s.stage.illuminate(0,s.at(-1.15,-4.28,4.8),new THREE.Color('#ffe2af'),.78,6.6);
    };
  }
};
