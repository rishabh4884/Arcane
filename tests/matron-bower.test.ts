import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mothBower } from '../src/world/bower';
import { mulberry } from '../src/world/rig/Body';
import { Shot } from '../src/cutscene/Cutscene';
import { SCRIPTS } from '../src/cutscene/scripts';
import type { Stage } from '../src/world/World';

describe('the Matron’s clearing', () => {
  it('fastens every swaying cocoon inside a solid mulberry limb', () => {
    const bower=mothBower((x,z)=>.08*x-.045*z,mulberry(10),true);
    const ties=bower.group.children.filter(o=>o.name==='Silk fastening');
    expect(ties).toHaveLength(26);
    const forks=bower.group.getObjectByName('Mulberry forks')!;
    const up=new THREE.Vector3(0,1,0);
    bower.group.updateMatrixWorld();
    const pods=ties.map(tie=>tie.getObjectByName('Mulberry silkworm')!);
    const rest=pods.map(p=>p.getWorldPosition(new THREE.Vector3()));
    const moved=ties.map(()=>0);
    for (const tie of ties) {
      const ray=new THREE.Raycaster(tie.position.clone().addScaledVector(up,.5),up.clone().negate(),0,.5);
      expect(ray.intersectObject(forks).length).toBeGreaterThan(0);
    }
    for(let i=1;i<=60;i++){
      bower.update(i/12);bower.group.updateMatrixWorld();
      for(let j=0;j<ties.length;j++){
        const p=pods[j].getWorldPosition(new THREE.Vector3());
        expect(p.distanceTo(ties[j].position)).toBeCloseTo(rest[j].distanceTo(ties[j].position),5);
        moved[j]=Math.max(moved[j],p.distanceTo(rest[j]));
      }
    }
    expect(Math.min(...moved)).toBeGreaterThan(.025);
  });

  it('leaves the Matron’s face and the light cage visible during her warning', () => {
    const camera=new THREE.PerspectiveCamera(50,16/9,.05,200);
    const scene=new THREE.Scene();scene.add(camera);
    const script=SCRIPTS.matron,shot=new Shot({scene,camera,particles:{emit:vi.fn()}} as unknown as Stage);
    script.build(shot);
    const project=(key:string,bone:string)=>shot.get(key).bones[bone].getWorldPosition(new THREE.Vector3()).project(camera);
    let extent=0,clearance=Infinity;
    for(let i=1;i<=18*24;i++){
      const t=shot.t=i/24;
      shot.camera_(script.camera,t);script.tick(shot,t,1/24);shot.update(1/24);
      if(t<8.7 || t>=17.8)continue;
      for(const bone of ['head','cage']){
        const p=project('matron',bone);
        extent=Math.max(extent,Math.abs(p.x),Math.abs(p.y));
        for(const key of ['m1','m2']){
          const q=project(key,'chest');
          clearance=Math.min(clearance,Math.hypot((p.x-q.x)*camera.aspect,p.y-q.y));
        }
      }
    }
    shot.dispose();
    expect(extent).toBeLessThan(.82);
    expect(clearance).toBeGreaterThan(.55);
  });
});
