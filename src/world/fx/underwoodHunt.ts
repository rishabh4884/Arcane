import * as THREE from 'three';
import { placeLimb, plantHand } from '../../cutscene/reach.ts';
import { MOON_DIRECTION } from '../Atmosphere.ts';
import { CERBERUS } from '../characters/cerberus.ts';
import { Character } from '../rig/Character.ts';
import { terrainHeight } from '../spatial.ts';
import type { Quarry } from './forestSecrets.ts';

const smooth=THREE.MathUtils.smoothstep,clamp=THREE.MathUtils.clamp;
const ground=(p:THREE.Vector3)=>terrainHeight(p.x,p.z);
const up=new THREE.Vector3(0,1,0),still=new THREE.Vector3();
const huntAt=5.05, stride=1.08, shuts=.68;
const calls=['Ash','Coal','Cinder'] as const;
const beat=(p:number,a:number,b:number,c:number,d:number)=>smooth(p,a,b)*(1-smooth(p,c,d));

export class UnderwoodHunt {
  readonly root=new THREE.Group();
  readonly hound=new Character(CERBERUS,.41);
  private readonly bank:THREE.Vector3;
  private readonly bearing:number;
  private readonly paws:{side:'L'|'R';target:THREE.Vector3}[];
  private readonly from=new THREE.Vector3();
  private readonly landing=new THREE.Vector3();
  private readonly contact=new THREE.Vector3();
  private readonly mouth=new THREE.Vector3();
  private readonly heading=new THREE.Vector3();
  private segment=-1;
  private taken=0;
  private clock=0;
  private finished=false;
  private hasHowled=false;
  private turnFrom=0;

  constructor(private site:THREE.Vector3,eye:THREE.Vector3,private prey:Quarry[],
    private voice:(s:'howl'|'snap'|'scrabble')=>void){
    this.root.name='Cerberus at the breach';this.root.add(this.hound.group);
    const gapZ=Math.sign(eye.z-site.z)||1;
    this.heading.copy(eye).sub(site).setY(0).normalize();
    this.heading.x+=this.heading.x<0?-1.00:1.00;
    this.heading.z=gapZ*Math.max(.67,Math.abs(this.heading.z));
    this.heading.normalize();
    this.bearing=Math.atan2(this.heading.x,this.heading.z);
    this.root.rotation.order='YXZ';
    this.bank=site.clone().addScaledVector(this.heading,.90);
    this.bank.z=site.z+gapZ*3.12;this.bank.y=ground(this.bank);
    this.paws=(['L','R'] as const).map(side=>{
      const x=side==='L'?.53:-.53;
      const target=new THREE.Vector3(x,.2,.66).applyAxisAngle(up,this.bearing).add(this.bank);
      target.z=site.z+gapZ*(2.05+(side==='L'?.21:0));
      target.y=ground(target)+.20;
      return {side,target};
    });
    this.root.visible=false;
  }

  update(age:number){
    if(this.finished)return;
    // Evaluate the physical contacts even when a backgrounded tab delivers a long interval.
    const end=Math.min(age,huntAt+stride*(this.prey.length+1));
    while(this.clock<end-1e-7){
      const dt=Math.min(end-this.clock,.04);
      const last=this.clock;this.clock+=dt;
      if(last<1.96 && this.clock>=1.96)this.voice('scrabble');
      if(!this.hasHowled && this.clock>=3.29){this.voice('howl');this.hasHowled=true;}
      this.pose(dt);
    }
    if(age>=huntAt+stride*(this.prey.length+1)){
      this.root.visible=false;this.prey=[];this.finished=true;
    }
  }

  private pose(dt:number){
    const t=this.clock;
    if(t<.64)return;
    this.root.visible=true;
    const before=t<huntAt,run=Math.max(0,(t-huntAt)/stride),index=Math.floor(run),p=run-index;
    const diving=!before && index>=this.prey.length;
    const lift=smooth(t,.66,1.55),haul=smooth(t,1.50,2.65),step=smooth(t,2.28,2.96);
    const howl=beat(t,3.04,3.50,4.28,4.86);
    const gather=before?beat(t,4.60,4.95,5.06,5.25):1-smooth(p,0,.22);
    const air=before?0:Math.sin(Math.PI*smooth(p,.13,.75));
    const thrust=before||diving?0:beat(p,.38,.59,.71,.90);
    const bite=before||diving?0:beat(p,.28,.56,.635,shuts);
    const drive=before?0:beat(p,.095,.25,.32,.54);
    const rebound=before?0:beat(p,.70,.80,.84,1);
    const hunter=calls[index%3];
    const muzzle=this.hound.bones['jaw'+hunter];
    const lag=THREE.MathUtils.damp;

    if(before){
      this.root.position.copy(this.site).lerp(this.bank,.16*lift+.52*haul+.32*step);
      this.root.position.y=ground(this.root.position)-3.65+2.18*lift+1.27*haul+.20*step;
      this.root.rotation.set(-.60*lift*(1-haul)+.12*gather,this.bearing,.11*Math.sin(Math.PI*haul));
    }else{
      if(this.segment!==index){
        this.from.copy(this.segment<0?this.bank:this.landing);
        this.turnFrom=this.root.rotation.y;this.segment=index;
      }
      const victim=this.prey[index];
      if(!victim){
        this.landing.copy(this.site);
      }else if(this.taken<=index){
        this.contact.copy(victim.position());this.contact.y+=1.10;victim.bitePoint?.(this.contact);
        this.heading.copy(this.contact).sub(this.from).setY(0);
        if(this.heading.lengthSq()<.001)this.heading.set(Math.sin(this.turnFrom),0,Math.cos(this.turnFrom));
        this.heading.normalize();
        this.landing.copy(this.contact).addScaledVector(this.heading,-1.42);
        this.landing.y=ground(this.landing);
      }
      const destinationYaw=Math.atan2(this.landing.x-this.from.x,this.landing.z-this.from.z);
      const turn=Math.atan2(Math.sin(destinationYaw-this.turnFrom),Math.cos(destinationYaw-this.turnFrom));
      this.root.rotation.y=this.turnFrom+turn*smooth(p,0,.43);
      const travel=smooth(p,.11,.72);
      this.root.position.lerpVectors(this.from,this.landing,travel);
      this.root.position.y+=air*Math.min(1.75,.43+this.from.distanceTo(this.landing)*.105);
      this.root.rotation.x=diving?-.21*air+1.02*smooth(p,.40,.88):.17*gather-.27*air+.34*thrust;
      this.root.rotation.z=lag(this.root.rotation.z,.13*Math.sin(turn)*air,13,dt);
      if(diving){
        // Clear the far lip first, then fold lengthwise into the open seam. Across its
        // short axis the snouts would disappear into solid earth before the hips arrived.
        const inside=smooth(p,.27,.68),along=this.from.x<this.site.x?1:-1;
        this.root.position.x-=along*1.17*inside*(1-smooth(p,.63,.95));
        const face=this.root.rotation.y,exit=along*Math.PI*.5;
        this.root.rotation.y=face+inside*Math.atan2(Math.sin(exit-face),Math.cos(exit-face));
        this.root.position.y-=smooth(p,.61,1)*4.35;
      }
    }
    this.hound.update(dt,{pose:'idle',continuous:true,progress:0,look:this.contact,velocity:still,faceYaw:null,
      groundY:ground(this.root.position),extra:({rig})=>{
        rig.pos('hips',0,-.25*gather-.11*thrust-.10*rebound,0).rot('hips',.24*gather-.18*drive+.10*rebound);
        rig.rot('spine',-.13*haul*(1-step)-.24*air+.21*gather-.08*drive+.12*rebound,.10*Math.sin(t*3)*air);
        rig.rot('chest',.23*thrust-.18*howl-.10*haul*(1-step)+.17*rebound);
        rig.scl('chest',.032*beat(t,2.87,3.27,3.36,3.84)-.02*rebound,.018*howl,0);
        for(const [i,id] of calls.entries()){
          const s=i-1,listen=.42*Math.sin(t*1.88+1.4*i),reach=thrust*(id===hunter?1:.26);
          const sing=id==='Coal'?beat(t,3.02,3.48,4.45,4.87):
            id==='Ash'?beat(t,3.23,3.55,3.87,4.22):beat(t,3.46,3.88,4.25,4.69);
          const headAngle=s*.43,upward=sing*(id==='Ash'?.56:id==='Cinder'?.76:1.16);
          const moon=Math.atan2(MOON_DIRECTION.x,MOON_DIRECTION.z)-this.bearing;
          const listenUp=beat(t,.88+i*.17,1.26+i*.24,1.64+i*.15,2.03+i*.14);
          const breath=beat(t,2.80+i*.12,3.15+i*.13,3.23+i*.13,3.51+i*.10);
          rig.scl('neck'+id,.047*breath,.012*breath,.025*breath);
          rig.rot('neck'+id,-.15*listenUp+.10*breath-.35*upward+.52*reach+.12*gather,
            s*.10+listen*.19+sing*clamp(Math.atan2(Math.sin(moon),Math.cos(moon)),-.68,.68)-reach*s*.52,s*.08*sing);
          rig.rot('skull'+id,-.54*upward+.18*reach,.18*listen*(1-reach)+s*.17*sing,.085*Math.sin(t*2+i));
          const opening=.055+sing*(.49+.065*Math.cos(t*6+i))+(id===hunter?.81:.15)*bite;
          rig.rot('jaw'+id,opening*Math.cos(headAngle),0,-opening*Math.sin(headAngle));
          for(const side of ['L','R']){
            rig.rot('ear'+id+side,-.15+.24*listen-.48*gather-.46*thrust,0,(side==='L'?1:-1)*(.12+.13*sing));
          }
        }
        for(const [i,side] of (['L','R'] as const).entries()){
          const reach=beat(t,1.04+i*.19,1.44+i*.23,1.94+i*.15,2.59+i*.12);
          rig.rot('blade'+side,-.26*reach+.21*thrust).rot('shoulder'+side,-.86*reach-.82*air+.47*gather);
          rig.rot('elbow'+side,.93*air+.48*gather+.27*reach).rot('hand'+side,-.38*air);
          const kick=beat(t,1.54+i*.28,1.94+i*.20,2.23+i*.18,2.76+i*.14);
          const extension=before?0:beat(p,.11+i*.045,.23+i*.035,.31+i*.03,.51+i*.02);
          rig.rot('thigh'+side,-.66*gather+.59*air+.50*extension-.57*kick).rot('knee'+side,.81*gather-.73*air-.32*extension+.61*kick);
          rig.pos('blade'+side,0,.058*reach-.055*rebound,-.10*reach+.05*drive);
          rig.rot('hock'+side,-.35*gather+.38*air-.32*kick).rot('foot'+side,.31*kick);
        }
        for(let i=0;i<4;i++)rig.rot('tail'+i,-.11*air+.16*thrust,.12*Math.sin(t*2.9-i*.56)-.16*howl);
      }});
    if(before && t<2.82){
      this.paws.forEach(({side,target},i)=>{
        const grip=beat(t,1.08+.19*i,1.52+.21*i,2.38+.11*i,2.71+.10*i);
        if(grip<=0)return;
        const pole=this.root.localToWorld(new THREE.Vector3(side==='L'?.68:-.68,.75,-1.20));
        plantHand(this.hound,side,target,pole,grip);
        const hand=this.hound.bones['hand'+side],parentQ=hand.parent!.getWorldQuaternion(new THREE.Quaternion());
        hand.quaternion.slerp(parentQ.invert().multiply(new THREE.Quaternion().setFromAxisAngle(up,this.bearing)),grip);
      });
    }
    if(before && t>2.61){
      // When the last hind paw is over the rim, the four pads own the ground while the
      // ribs fill and the spines extend. The pelvis can gather without lifting every foot.
      const weight=smooth(t,2.61,3.04);
      for(const side of ['L','R']){
        const sign=side==='L'?1:-1;
        for(const front of [true,false]){
          const first=front?'shoulder':'thigh',second=front?'elbow':'knee',end=front?'hand':'foot';
          const pad=new THREE.Vector3(sign*(front?.53:.48),0,front?.66:-1.20).applyAxisAngle(up,this.bearing).add(this.bank);
          pad.y=ground(pad)+(front?.208:.153);
          const pole=this.root.localToWorld(new THREE.Vector3(sign*.66,.89,front?-.50:-.15));
          placeLimb(this.hound.bones[first+side],this.hound.bones[second+side],this.hound.bones[end+side],pad,pole,weight,still);
        }
      }
    }
    if(!before && !diving){
      // Use the moving corner of the selected mouth. A short correction at contact accounts for
      // an off-axis head, the height of a flying quarry, and a victim still scrambling away.
      const aim=beat(p,.48,.64,.70,.92);
      if(aim>0){
        muzzle.localToWorld(this.mouth.set(0,.04,.50));
        const correction=this.mouth.subVectors(this.contact,this.mouth);
        this.root.position.x+=correction.x*aim;this.root.position.z+=correction.z*aim;
        this.root.position.y=Math.max(ground(this.root.position),this.root.position.y+correction.y*aim);
        // On a small goblin the neck and lower back do the remaining work. Never sink
        // the supporting feet into the ground to pull a high skull down to the victim.
        const pole=this.root.localToWorld(new THREE.Vector3(hunter==='Ash'?-.70:.70,3.1,1.05));
        placeLimb(this.hound.bones['neck'+hunter],this.hound.bones['skull'+hunter],muzzle,
          this.contact,pole,aim,new THREE.Vector3(0,.04,.50));
      }
      if(this.taken===index && p>=shuts){
        this.prey[index].take();this.prey[index].release?.();this.taken++;this.voice('snap');
      }
    }
  }
  dispose(){for(const q of this.prey)q.release?.();this.prey=[];this.hound.dispose();this.root.removeFromParent();}
}
