import * as THREE from 'three';
import { model } from '../render/models.ts';
import { inkMapsFrom, inkPaintMaterial } from '../render/InkPaint.ts';
import { figureUniforms } from '../render/StylizedMaterial.ts';
import { drawn } from '../render/DrawnProp.ts';
import { DRAWN_LOOK } from '../authored.ts';
import { tube } from '../rig/Body.ts';
import type { Anim } from '../rig/Rig.ts';

type Ground=(x:number,z:number)=>number;
const zAxis=new THREE.Vector3(0,0,1);
const hinge=new THREE.Vector3(0,.36,.93).normalize();

export function gripBrambleClub({rig}:Anim,pressure:number):void {
  rig.rot('thumbGripR',pressure*.46,-pressure*.32,pressure*.22);
  for(let i=0;i<4;i++){
    const base=pressure*(.72+.06*i),tip=pressure*1.18;
    rig.rot('grip'+i+'R',0,hinge.y*base,hinge.z*base)
      .rot('curl'+i+'R',0,hinge.y*tip,hinge.z*tip);
  }
}

/** The root is at the grip; +Z runs from the butt to the heavy burl. */
export class BrambleClub {
  readonly root=new THREE.Group();
  private readonly head=new THREE.Vector3();
  private readonly heel=new THREE.Vector3();
  private readonly previousHead=new THREE.Vector3();
  private readonly previousHeel=new THREE.Vector3();
  private readonly velocity=new THREE.Vector3();
  private readonly along=new THREE.Vector3();
  private readonly rotation=new THREE.Quaternion();
  private readonly initialAxis=new THREE.Vector3();
  private ground?:Ground;
  private field?:THREE.Object3D;
  private age=0;
  private length=0;
  private remainder=0;
  private readonly give: Array<{bone:THREE.Bone;start:THREE.Quaternion;end:THREE.Quaternion}>=[];
  private readonly supports=new THREE.Vector3();
  private scale=1;
  private hit=false;
  private readonly openPose: Array<{bone:THREE.Bone;start:THREE.Quaternion}>=[];
  private readonly ownedGeometry:THREE.BufferGeometry[]=[];
  private mistFloor?:{value:number};
  private readonly materials=new Set<THREE.Material>();
  settled=false;

  constructor(bones:Record<string,THREE.Bone>,authored:boolean){
    this.root.name='Gorrik’s bramble club';
    const source=authored ? model('gorrik').gltf.scene.getObjectByName('BrambleClub') as THREE.Mesh|undefined : undefined;
    if(source){
      const maps=inkMapsFrom(source.material as THREE.Material,model('gorrik').fx);
      const pigment=figureUniforms(new THREE.Color('#ffb066'));
      pigment.uMist.value=.16;
      this.mistFloor=pigment.uGroundY;
      const paint=DRAWN_LOOK ? inkPaintMaterial(maps,pigment) : (source.material as THREE.Material).clone();
      this.root.add(new THREE.Mesh(source.geometry,paint));
      this.root.position.set(.063,-.085,.04);
    } else {
      const bark=new THREE.MeshStandardMaterial({color:'#443426',roughness:1});
      this.root.add(new THREE.Mesh(tube([[0,0,-.20],[.003,0,.09],[-.02,.01,.57],[.015,0,1.10],[0,.03,1.29]],
        [.042,.033,.065,.15,.105],{radial:12,segments:26,wobble:.15}),bark));
      for(let i=0;i<7;i++){
        const a=i*2.4,z=.58+.097*i,dx=Math.cos(a),dy=Math.sin(a);
        this.root.add(new THREE.Mesh(tube([[.06*dx,.06*dy,z],[.16*dx,.16*dy,z-.033],[.19*dx,.19*dy,z-.075]],
          [.028,.014,.002],{radial:6}),bark));
      }
      if(DRAWN_LOOK)drawn(this.root);
      this.root.position.set(.042,-.075,.03);
      this.root.scale.setScalar(.86);
    }
    this.root.rotation.x=-.35;
    bones.handR.add(this.root);
    this.root.traverse(o=>{
      if(o instanceof THREE.Mesh){
        o.castShadow=true; o.receiveShadow=true;
        if(!source)this.ownedGeometry.push(o.geometry);
        for(const m of [o.material].flat())this.materials.add(m);
      }
    });
    for(const [name,x,y,z] of [['elbowR',.32,0,-.05],['shoulderR',.16,-.04,-.06],['spine',.12,-.11,0],['head',.19,.08,0]] as const){
      const bone=bones[name];
      this.give.push({bone,start:new THREE.Quaternion(),end:new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z))});
    }
    if(bones.thumbGripR)this.openPose.push({bone:bones.thumbGripR,start:new THREE.Quaternion()});
    for(let i=0;i<4;i++)for(const key of ['grip','curl']){
      const bone=bones[key+i+'R'];
      if(bone)this.openPose.push({bone,start:new THREE.Quaternion()});
    }
  }

  setGround(y:number):void{
    if(this.mistFloor)this.mistFloor.value=y-.16;
  }

  get falling():boolean {return !!this.field && !this.settled;}
  release(field:THREE.Object3D,ground:Ground):void {
    if(this.field)return;
    this.field=field;this.ground=ground;
    for(const control of [...this.openPose,...this.give])control.start.copy(control.bone.quaternion);
    for(const {start,end} of this.give)end.premultiply(start);
  }

  /** Two contact points let the head strike first and the handle tip over after it. */
  update(dt:number,openHand:boolean):boolean {
    if(!this.falling||dt<=0)return false;
    this.age+=dt;
    if(openHand){
      const u=THREE.MathUtils.smoothstep(this.age,0,.28);
      for(const {bone,start,end} of this.give)bone.quaternion.copy(start).slerp(end,THREE.MathUtils.smoothstep(this.age,0,.74));
      this.openPose.forEach(({bone,start})=>bone.quaternion.copy(start).slerp(identity,u));
    }
    if(this.age<.12)return false;
    if(!this.length){
      this.root.visible=true;
      this.field!.attach(this.root);
      this.scale=this.root.scale.x;this.root.getWorldQuaternion(this.rotation);
      this.initialAxis.copy(zAxis).applyQuaternion(this.rotation);
      this.head.set(0,0,1.20);this.root.localToWorld(this.head);
      this.heel.set(0,0,-.18);this.root.localToWorld(this.heel);
      this.length=this.head.distanceTo(this.heel);
      this.previousHead.copy(this.head).addScaledVector(this.initialAxis,-.009);
      this.previousHeel.copy(this.heel).addScaledVector(this.initialAxis,-.004);
      const roll=this.along.set(1,0,0).applyQuaternion(this.rotation);
      this.previousHead.addScaledVector(roll,-.004);
      this.previousHeel.addScaledVector(roll,.003);
    }
    const wasHit=this.hit,step=1/120;
    this.remainder+=dt;
    while(this.remainder+1e-10>=step && !this.settled){
      this.remainder-=step;
      this.integrate(this.head,this.previousHead,step);
      this.integrate(this.heel,this.previousHeel,step);
      for(let pass=0;pass<4;pass++){
        this.along.subVectors(this.head,this.heel);
        const d=Math.max(.001,this.along.length());
        this.along.multiplyScalar((this.length-d)/d);
        this.head.addScaledVector(this.along,.22);this.heel.addScaledVector(this.along,-.78);
        const headTouch=this.contact(this.head,this.previousHead,.156*this.scale);
        const buttTouch=this.contact(this.heel,this.previousHeel,.045*this.scale);
        this.hit ||= headTouch || buttTouch;
        if(headTouch&&buttTouch&&this.age>1.05)this.settled=true;
      }
    }
    this.along.subVectors(this.head,this.heel).normalize();
    this.root.quaternion.setFromUnitVectors(this.initialAxis,this.along).multiply(this.rotation);
    this.root.position.copy(this.heel).addScaledVector(this.along,.18*this.scale);
    this.setGround(this.ground!(this.root.position.x,this.root.position.z));
    if(this.age>4 && this.hit)this.settled=true;
    if(this.settled){
      // Settle on the lowest painted thorn or burl, including the cross-slope under it.
      let gap=Infinity;
      this.root.updateWorldMatrix(true,true);
      this.root.traverse(mesh=>{
        if(!(mesh instanceof THREE.Mesh))return;
        const points=mesh.geometry.getAttribute('position');
        for(let i=0;i<points.count;i++){
          const p=this.supports.fromBufferAttribute(points,i).applyMatrix4(mesh.matrixWorld);
          gap=Math.min(gap,p.y-this.ground!(p.x,p.z));
        }
      });
      if(Number.isFinite(gap))this.root.position.y-=gap;
    }
    return !wasHit&&this.hit;
  }

  private integrate(p:THREE.Vector3,old:THREE.Vector3,dt:number):void{
    this.velocity.subVectors(p,old).multiplyScalar(.998);
    old.copy(p);p.add(this.velocity);p.y-=9.81*dt*dt;
  }
  private contact(p:THREE.Vector3,old:THREE.Vector3,radius:number):boolean{
    const h=this.ground!(p.x,p.z)+radius;
    if(p.y>h)return false;
    p.y=h;
    old.x=THREE.MathUtils.lerp(p.x,old.x,.72);old.z=THREE.MathUtils.lerp(p.z,old.z,.72);
    old.y=h-Math.max(0,old.y-h)*.20;
    return true;
  }
  dispose():void{
    this.root.removeFromParent();
    for(const g of this.ownedGeometry)g.dispose();
    for(const m of this.materials)m.dispose();
  }
}

const identity=new THREE.Quaternion();
