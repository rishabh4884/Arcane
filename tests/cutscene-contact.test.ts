import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Character } from '../src/world/rig/Character.ts';
import { PALE_HERALD } from '../src/world/characters/bosses.ts';
import { SURFACES } from '../src/world/rig/Body.ts';
import { Shot } from '../src/cutscene/Cutscene.ts';
import { heraldPerch } from '../src/world/landmarkArt.ts';
import { heraldStaff } from '../src/world/characters/heraldStaff.ts';
import { heraldStar } from '../src/world/render/HeraldStars.ts';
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
    expect(brim-chin).toBeGreaterThan(.015);
    expect(brim-chin).toBeLessThan(.045);
    for(const [id,t] of [['herald-memory',10.5],['herald-fall',8.25]] as const){
      const shot=new Shot({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),mist:{emit:vi.fn()}} as unknown as Stage);
      const script=SCRIPTS[id];script.build(shot);shot.t=t;
      script.tick(shot,t,1/24);shot.update(1/24);
      expect(shot.get('herald').mesh.geometry).toBe(geometry);
      shot.dispose();
    }
    walker.dispose();
  });

  it('keeps the seated pelvis above its actual fork and the skirt over the free edge',()=>{
    const shot=new Shot({scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera()} as Stage);
    const script=SCRIPTS['herald-memory'];script.build(shot);
    const alder=heraldPerch((x,z)=>shot.ground(x,z));
    const origin=shot.at(-.65,-10,7.1);
    const surface=new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0)).intersectObject(alder)[0].point;
    const actor=shot.get('herald'),hip=new THREE.Vector3(),hem=new THREE.Vector3();
    for(let i=0;i<=15*24;i++){
      const t=i/24;shot.t=t;script.tick(shot,t,1/24);shot.update(1/24);
      if(t<8.5)continue;
      actor.bones.hips.getWorldPosition(hip);actor.bones.tail2.getWorldPosition(hem);
      expect(hip.y-surface.y).toBeGreaterThan(.20);
      expect(hip.y-surface.y).toBeLessThan(.32);
      expect(hem.z).toBeLessThan(surface.z-.45);
      expect(hem.y).toBeLessThan(surface.y);
    }
    shot.dispose();alder.geometry.dispose();(alder.material as THREE.Material).dispose();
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
  it('takes up the same cord and touches the casting only on the two walking tolls',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
    const shot=new Shot({scene,camera} as Stage),script=SCRIPTS['herald-memory'];
    script.build(shot);
    const gear=shot.get('herald').bellStaff!;
    const bell=gear.mount.getObjectByName('Cast bronze bell') as THREE.Mesh;
    const ball=gear.mount.getObjectByName('Clapper') as THREE.Mesh;
    const link=gear.mount.getObjectByName('Pull cord 1')!;
    const tri=new THREE.Triangle(),closest=new THREE.Vector3();
    const {index,attributes}=bell.geometry;
    for(const cue of script.sounds!){
      for(const offset of [-.25,-.09,0,.09,.28]){
        const t=cue.at+offset;
        shot.t=t;script.tick(shot,t,1/60);shot.update(1/60);
        const centre=bell.worldToLocal(ball.getWorldPosition(new THREE.Vector3()));
        let separation=Infinity;
        for(let i=0;i<index!.count;i+=3){
          const a=index!.array;
          tri.setFromAttributeAndIndices(attributes.position, a[i],a[i+1],a[i+2]);
          if(tri.getArea()>0) separation=Math.min(separation,tri.closestPointToPoint(centre,closest).distanceTo(centre)-.055);
        }
        if(offset===0)expect(Math.abs(separation)).toBeLessThan(.0001);
        else expect(separation).toBeGreaterThan(.002);
        const tied=ball.worldToLocal(link.localToWorld(new THREE.Vector3(0,.5,0)));
        expect(tied.length()).toBeLessThan(.055);
      }
    }
    shot.dispose();
  });

  it('lifts the ash from the fallen drawing once, then clears the stage',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
    const shot=new Shot({scene,camera} as Stage),script=SCRIPTS['herald-fall'];
    script.build(shot);
    const draw=(t:number)=>{
      shot.t=t;shot.camera_(script.camera,t);script.tick(shot,t,1/30);shot.update(1/30);
    };
    for(let i=0;i<315;i++)draw(i/30);
    expect(shot.root.getObjectByName('Ash from the fallen robe')).toBeUndefined();
    draw(10.5);
    const ash=shot.root.getObjectByName('Ash from the fallen robe') as THREE.Mesh;
    const skin=shot.get('herald').mesh;
    const positions=ash.geometry.attributes.position;
    for(let i=0;i<positions.count;i+=28){
      const p=new THREE.Vector3().fromBufferAttribute(positions,i);
      // Recover the sampled skin vertex from its rest coordinates.
      const rest=new THREE.Vector3().fromBufferAttribute(ash.geometry.attributes.rest,i);
      const points=skin.geometry.attributes.position;
      const q=new THREE.Vector3();
      let distance=Infinity;
      for(let n=0;n<points.count;n++)if(q.fromBufferAttribute(points,n).equals(rest)){
        distance=Math.min(distance,p.distanceTo(skin.getVertexPosition(n,q).applyMatrix4(skin.matrixWorld)));
      }
      expect(distance).toBeLessThan(.0001);
    }
    draw(12.8);draw(15);
    expect(ash.visible).toBe(false);
    expect(shot.root.children.filter(c=>c.name===ash.name)).toHaveLength(1);
    let disposed=false;
    ash.geometry.addEventListener('dispose',()=>{disposed=true;});
    shot.dispose();expect(disposed).toBe(true);
  });

  it('passes a single toll from the moving cord into the seven stars between the player’s hands',()=>{
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(54,16/9,.1,200);
    scene.add(camera);
    const illuminate=vi.fn();
    const shot=new Shot({scene,camera,illuminate} as unknown as Stage);
    const script=SCRIPTS['herald-fall'];
    script.build(shot);
    const voices=script.sounds!.filter(c=>c.kind==='bell'||c.kind==='overtone');
    expect(voices.map(c=>c.kind)).toEqual(['bell','overtone']);
    const staff=shot.get('herald').bellStaff!,hands=shot.get('hands').bones;
    const note=shot.root.getObjectByName('Resonance')!;
    const stars=Array.from({length:7},(_,i)=>shot.root.getObjectByName('Road star '+i) as THREE.Sprite);
    for(let i=0;i<=450;i++){
      const t=i/30;
      shot.t=t;shot.camera_(script.camera,t);script.tick(shot,t,1/30);shot.update(1/30);
      if(t<voices[0].at || t>14.4){
        expect(note.visible||stars.some(star=>star.visible)).toBe(false);
      }
      if(t>9.6 && t<10.14)expect(note.position.distanceTo(staff.knot.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.001);
      if(t<12.92 || t>13.2)continue;
      const pad=(side:string)=>hands['hand'+side].localToWorld(new THREE.Vector3(0,.106,.045));
      expect(note.position.distanceTo(pad('L').lerp(pad('R'),.5))).toBeLessThan(.001);
      const positions=stars.map(star=>star.position.clone().project(camera));
      expect(stars.every(star=>star.visible && star.material.opacity>.4)).toBe(true);
      expect(positions[0].x).toBeGreaterThan(pad('L').project(camera).x);
      expect(positions[6].x).toBeLessThan(pad('R').project(camera).x);
      const bend=heraldStar(3), up=new THREE.Vector3(0,1,0);
      const right=bend.clone().cross(up).normalize();
      up.crossVectors(right,bend);
      const width=positions[6].x-positions[0].x;
      const span=heraldStar(6).sub(heraldStar(0)).dot(right);
      for(const [j,p] of positions.entries()){
        expect((p.x-positions[3].x)/width).toBeCloseTo(heraldStar(j).dot(right)/span,2);
        expect((p.y-positions[3].y)/(camera.aspect*width)).toBeCloseTo(heraldStar(j).dot(up)/span,2);
      }
    }
    expect(illuminate.mock.calls.at(-1)?.[3]).toBe(0);
    shot.dispose();
    expect(camera.children).toHaveLength(0);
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
