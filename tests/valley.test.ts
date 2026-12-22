import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ArtResources } from '../src/world/storybook';
import { woodedHorizon } from '../src/world/render/WoodedHorizon';
import { WORLD_RADIUS, terrainHeight } from '../src/world/spatial';
import { moonShadowWash } from '../src/world/render/MoonShadow';
import { woodlandMoon } from '../src/world/render/CanopyLight';
import { heraldStar } from '../src/world/render/HeraldStars';

it('closes the skyline through a full turn and leaves the Crooked Road and crescent above the ridge',()=>{
  const resources=new ArtResources();
  try{
    const hills=woodedHorizon(resources);
    const eye=new THREE.Vector3(0,1.85,0);
    const ray=new THREE.Raycaster();
    for(let i=0;i<32;i++){
      const bearing=Math.PI*2*i/32;
      ray.set(eye,new THREE.Vector3(Math.sin(bearing),0,-Math.cos(bearing)));
      expect(ray.intersectObject(hills,false).length).toBeGreaterThan(0);
    }
    const branch=new THREE.Vector3(-.64,7.44+terrainHeight(-.64,-7.33),-7.33);
    for(const direction of [woodlandMoon,...Array.from({length:7},(_,i)=>heraldStar(i))]){
      ray.set(branch,direction);
      expect(ray.intersectObject(hills,false)).toHaveLength(0);
    }
  }finally{resources.dispose();}
});

it('keeps the valley stands beyond every encounter, on two separate banks',()=>{
  const resources=new ArtResources();
  try{
    const {geometry}=woodedHorizon(resources);
    const p=geometry.getAttribute('position'),tone=geometry.getAttribute('wash');
    const bands=[[],[]] as number[][];
    for(let i=0;i<p.count;i++){
      const row=-tone.getX(i)-2;
      if(row!==0&&row!==1)continue;
      bands[row].push(Math.hypot(p.getX(i),p.getZ(i)));
    }
    for(const band of bands){
      expect(band.length).toBeGreaterThan(0);
      expect(Math.min(...band)).toBeGreaterThan(WORLD_RADIUS);
    }
    const mean=(a:number[])=>a.reduce((sum,d)=>sum+d,0)/a.length;
    expect(mean(bands[1])-mean(bands[0])).toBeGreaterThan(8);
    expect(resources.geometries.size).toBe(1);
    expect(resources.materials.size).toBe(1);
  }finally{resources.dispose();}
});

it('can only remove light from a shadowed patch, preserving its opacity',()=>{
  const wash=moonShadowWash();
  expect(wash.blending).toBe(THREE.CustomBlending);
  expect(wash.blendSrc).toBe(THREE.ZeroFactor);
  expect(wash.blendDst).toBe(THREE.OneMinusSrcColorFactor);
  expect(wash.blendSrcAlpha).toBe(THREE.ZeroFactor);
  expect(wash.blendDstAlpha).toBe(THREE.OneFactor);
  wash.dispose();
});
