import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Character } from '../src/world/rig/Character.ts';
import { PALE_HERALD } from '../src/world/characters/bosses.ts';
import { SURFACES } from '../src/world/rig/Body.ts';
import { Shot } from '../src/cutscene/Cutscene.ts';
import { heraldStaff } from '../src/world/characters/heraldStaff.ts';
import { SCRIPTS } from '../src/cutscene/scripts.ts';
import type { Stage } from '../src/world/World.ts';

describe('the Herald’s last toll',()=>{
  it('keeps the Herald faceless under the cap in both story shots',()=>{
    const walker=new Character(PALE_HERALD),geometry=walker.mesh.geometry;
    const {aSurf,position,skinIndex}=geometry.attributes;
    const head=walker.mesh.skeleton.bones.indexOf(walker.bones.head);
    let chin=Infinity,brim=Infinity,emissive=false;
    for(let i=0;i<position.count;i++){
      if(aSurf.getX(i)===SURFACES.glow)emissive=true;
      if(skinIndex.getX(i)!==head)continue;
      if(aSurf.getX(i)===SURFACES.dark)chin=Math.min(chin,position.getY(i));
      if(aSurf.getX(i)===SURFACES.cloth)brim=Math.min(brim,position.getY(i));
    }
    expect(emissive).toBe(false);
    expect(brim-chin).toBeGreaterThan(.05);
    expect(brim-chin).toBeLessThan(.10);
    for(const [id,t] of [['herald-memory',10.5],['herald-fall',8.25]] as const){
      const shot=new Shot({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),mist:{emit:vi.fn()}} as unknown as Stage);
      const script=SCRIPTS[id];script.build(shot);shot.t=t;
      script.tick(shot,t,1/24);shot.update(1/24);
      expect(shot.get('herald').mesh.geometry).toBe(geometry);
      shot.dispose();
    }
    walker.dispose();
  });

  it('lets the suspended bell hang under a tilted moving crook',()=>{
    const hand=new THREE.Group(),gear=heraldStaff(false),down=new THREE.Vector3(0,-1,0);
    hand.add(gear.staff);
    for(const tilt of [.9,-1.15]){
      hand.rotation.set(.6,1.4,tilt);
      for(let frame=0;frame<90;frame++)gear.carry(1/60,frame/60,0);
      const bellDown=down.clone().applyQuaternion(gear.mount.getWorldQuaternion(new THREE.Quaternion()));
      expect(bellDown.angleTo(down)).toBeLessThan(.09);
    }
    gear.dispose();
  });
  it.each([24,60])('keeps the brace planted and the grasp on the moving cord at %i fps',fps=>{
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(54,1.7,.1,200);
    scene.add(camera);
    const stage={scene,camera,mist:{emit:vi.fn()}} as unknown as Stage;
    const script=SCRIPTS['herald-fall'], shot=new Shot(stage);
    script.build(shot);
    const herald=shot.get('herald');
    const knot=shot.root.getObjectByName('Herald cord knot')!;
    const head=new THREE.Vector3(), hips=new THREE.Vector3(), brace=new THREE.Vector3();
    let lowestHead=Infinity, highestHead=-Infinity, hipStart=0, beforePull=0, afterPull=0, maxGap=0;
    for(let i=0;i<=Math.ceil(fps*10.5);i++){
      const t=i/fps; shot.t=t;
      shot.camera_(script.camera,t);script.tick(shot,t,1/fps);shot.update(1/fps);
      herald.bones.handL.getWorldPosition(brace);
      expect(brace.distanceTo(shot.at(.57,-6.85,.085))).toBeLessThan(.012);
      herald.bones.head.getWorldPosition(head);herald.bones.hips.getWorldPosition(hips);
      if(!i) {hipStart=hips.y;expect(knot.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(head.z);}
      lowestHead=Math.min(lowestHead,head.y);highestHead=Math.max(highestHead,head.y);
      expect(Math.abs(hips.y-hipStart)).toBeLessThan(.065);
      if(t>=8.1 && t<=8.55){
        const grip=herald.bones.handR.localToWorld(new THREE.Vector3(0,-.07,.02));
        maxGap=Math.max(maxGap,grip.distanceTo(knot.getWorldPosition(new THREE.Vector3())));
      }
      if(i===Math.round(fps*7.85)) beforePull=knot.getWorldPosition(new THREE.Vector3()).y;
      if(i===Math.round(fps*8.25)) afterPull=knot.getWorldPosition(new THREE.Vector3()).y;
    }
    expect(maxGap).toBeLessThan(.012);
    expect(beforePull-afterPull).toBeGreaterThan(.24);
    expect(highestHead-lowestHead).toBeGreaterThan(.6);
    shot.dispose();
  });
});
