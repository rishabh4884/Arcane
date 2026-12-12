import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mothBower } from '../src/world/bower';
import { BOWER_LAMP, gladeLights, supperPot } from '../src/world/LanternLighting';
import { mulberry } from '../src/world/rig/Body';
import { Shot } from '../src/cutscene/Cutscene';
import { SCRIPTS } from '../src/cutscene/scripts';
import type { Stage } from '../src/world/World';

describe('the Matron’s clearing', () => {
  it('roots the six trunks and their contact shadows on a sloping bank',()=>{
    const ground=(x:number,z:number)=>.20*x-.13*z+.35*Math.sin(x+z);
    const bower=mothBower(ground,mulberry(10),true);
    const trees=bower.group.getObjectByName('Mulberry forks') as THREE.Mesh;
    const shadow=bower.group.getObjectByName('Mulberry earth') as THREE.Mesh;
    const pos=shadow.geometry.getAttribute('position');
    let error=0;
    for(let i=0;i<pos.count;i++){
      error=Math.max(error,Math.abs(pos.getY(i)-ground(pos.getX(i),pos.getZ(i))-.015));
    }
    expect(error).toBeLessThan(.00001);
    const p=trees.geometry.getAttribute('position');
    for(const {x,z} of bower.feet.slice(0,6)){
      const depths=[0,0,0,0];
      for(let i=0;i<p.count;i++){
        const u=p.getX(i),v=p.getZ(i);
        if(Math.hypot(u-x,v-z)>3.5)continue;
        const quadrant=Number(u>x)+2*Number(v>z);
        depths[quadrant]=Math.max(depths[quadrant],ground(u,v)-p.getY(i));
      }
      expect(Math.min(...depths)).toBeGreaterThan(.12);
    }
  });

  it('casts from the moving wick onto a pot that stays put on the bank',()=>{
    const bower=mothBower((x,z)=>.04*x-.09*z,mulberry(10),true);
    const mark=bower.group.getObjectByName('Supper lantern')!;
    const wick=mark.getObjectByName('Supper wick')!;
    const source=gladeLights.value[BOWER_LAMP];
    const oldLight=source.clone(),oldPot=supperPot.value.clone();
    try{
      bower.group.rotation.y=.73;
      bower.group.position.set(11.3,-1,-34);
      bower.group.scale.setScalar(.67);
      const pot=bower.feet[bower.feet.length-1];
      const centre=new THREE.Vector3(pot.x,.04*pot.x-.09*pot.z+.52,pot.z);
      bower.group.localToWorld(centre);
      bower.update(.16);
      const start=source.clone();
      bower.update(1.27);
      expect(Math.hypot(start.x-source.x,start.z-source.z)).toBeGreaterThan(.005);
      expect(source.w).toBeGreaterThan(0);
      expect(supperPot.value.toArray().slice(0,3)).toEqual(centre.toArray());
      expect(supperPot.value.w).toBeCloseTo(pot.radius*.67);
      expect(source.toArray().slice(0,3)).toEqual(wick.getWorldPosition(new THREE.Vector3()).toArray());
    }finally{
      source.copy(oldLight);
      supperPot.value.copy(oldPot);
    }
  });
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
