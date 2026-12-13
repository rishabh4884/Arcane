import * as THREE from 'three';
import type { Anim } from '../world/rig/Rig.ts';
import type { Character } from '../world/rig/Character.ts';

const smooth=THREE.MathUtils.smoothstep;

/** The evaluated combat drawing, carried into the first shot on the same skeleton. */
export class FallenPerformance {
  readonly duration:number;
  readonly eye=new THREE.Vector3();
  readonly look=new THREE.Quaternion();
  readonly lens:number;
  private readonly pose;
  readonly height:number;
  readonly hit:THREE.Vector3;
  floor=0;
  private readonly position;
  private readonly tilt;
  private readonly body=new THREE.Vector3();
  private readonly aim=new THREE.Quaternion();
  readonly brood:Character[]=[];
  private readonly toStage:THREE.Matrix4;

  constructor(readonly figure:Character,camera:THREE.PerspectiveCamera,frame:THREE.Matrix4,sceneScale:number){
    this.duration=({herald:2.55,matron:2.35,grael:2.15,stag:1.75,widow:1.65,fenwyrm:1.9,gorrik:1.55,king:1.85} as Record<string,number>)[figure.kind]??1.6;
    const inverse=this.toStage=frame.clone().invert();
    this.eye.copy(camera.position).applyMatrix4(inverse);
    this.look.setFromRotationMatrix(new THREE.Matrix4().extractRotation(frame)).invert().multiply(camera.quaternion);
    this.lens=camera.fov;
    this.hit=figure.group.position.clone().applyMatrix4(inverse);
    this.height=this.hit.y;
    this.position=figure.lift.position.clone();
    this.tilt=figure.lift.quaternion.clone();
    this.pose=Object.values(figure.bones).map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}));
    figure.group.scale.divideScalar(sceneScale);
  }

  /** The nest is anchored in the clearing even when she falls far from it. */
  carryBrood(figures:Character[]):void {
    for(const shell of figures){
      shell.group.removeFromParent();
      shell.group.applyMatrix4(this.toStage);
      shell.setYaw(Math.atan2(shell.group.matrix.elements[8],shell.group.matrix.elements[10]));
      this.brood.push(shell);
    }
  }

  mixCamera(cam:THREE.PerspectiveCamera,u:number):void {
    const move=smooth(u,.09,1);
    cam.position.lerpVectors(this.eye,this.body.copy(cam.position),move);
    cam.quaternion.slerpQuaternions(this.look,this.aim.copy(cam.quaternion),move);
    cam.fov=THREE.MathUtils.lerp(this.lens,cam.fov,move);
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
  }

  act({rig}:Anim,u:number):void {
    const brace=Math.sin(Math.PI*smooth(u,.02,.83)), give=Math.sin(Math.PI*smooth(u,.31,.99));
    switch(this.figure.kind){
      case 'gorrik':
        rig.rot('shoulderR',-.77*brace).rot('elbowR',-.58*brace).rot('spine',.27*give,0,-.19*brace)
          .rot('kneeL',.78*give).rot('head',-.23*brace);
        break;
      case 'matron':
        rig.rot('wingL',.34*brace,0,-.63*brace).rot('wingR',-.23*give,0,.84*give)
          .rot('chest',.24*give,-.19*brace).rotPair('shoulder',-.37*brace);
        break;
      case 'fenwyrm':
        rig.rot('neck',-.48*brace,.36*give).rot('head',.22*give,-.32*brace)
          .rot('spine',0,-.47*brace).rot('tail2',0,.51*give).rot('tail4',0,-.38*give);
        break;
      case 'grael':
        rig.rot('shoulderL',-.64*brace,0,.44*brace).rot('elbowL',-.47*give)
          .rot('chest',.27*give,.28*brace).rot('head',-.25*brace);
        break;
      case 'stag':
        rig.rot('fthighL',-.54*brace).rot('fkneeL',1.21*brace)
          .rot('fthighR',-.38*give).rot('fkneeR',1.06*give)
          .rot('neck',-.39*brace,0,-.25*give).rot('head',.26*give);
        break;
      case 'widow':
        rig.rot('shoulderR',-.49*brace,0,-.47*brace).rot('wristR',.37*give)
          .rot('head',-.21*brace,-.32*give).rotPair('fang',.29*brace);
        break;
      case 'herald':
        rig.rot('spine',.15*give).rot('chest',-.42*brace,-.13*give)
          .rot('shoulderL',-.65*give,0,.32*give).rot('elbowL',-.78*give).rot('neck',-.28*brace);
        break;
      case 'king':
        rig.rot('shoulderL',-.55*brace,.29*brace).rot('elbowL',-.75*brace)
          .rot('shoulderR',-.33*give,-.24*give).rot('elbowR',-.66*give).rot('head',.39*brace);
        break;
    }
  }

  mixPose(u:number):void {
    const f=this.figure;
    // Hips take the weight before the head and hanging fabric. A wing settles after the body lands.
    const fall=smooth(u,.12,.89);
    f.group.position.y=THREE.MathUtils.lerp(this.height,this.floor,fall);
    f.lift.position.lerpVectors(this.position,this.body.copy(f.lift.position),fall);
    f.lift.quaternion.slerpQuaternions(this.tilt,this.aim.copy(f.lift.quaternion),fall);
    for(const {b,p,q,s} of this.pose){
      const delay=b.name.startsWith('wing') || b.name.startsWith('tail') ? .20 :
        b.name==='head'||b.name==='neck'? .12 : .025;
      const t=smooth(u,delay,.78+delay);
      b.position.lerpVectors(p,this.body.copy(b.position),t);
      b.quaternion.slerpQuaternions(q,this.aim.copy(b.quaternion),t);
      b.scale.lerpVectors(s,this.body.copy(b.scale),t);
    }
    f.group.updateMatrixWorld(true);
  }
}
