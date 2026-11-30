import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Shot } from '../src/cutscene/Cutscene.ts';
import { SCRIPTS } from '../src/cutscene/scripts.ts';
import type { Stage } from '../src/world/World.ts';

describe('the Herald’s last toll',()=>{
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
