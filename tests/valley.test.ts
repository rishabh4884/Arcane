import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ArtResources } from '../src/world/storybook';
import { woodedHorizon } from '../src/world/render/WoodedHorizon';
import { WORLD_RADIUS } from '../src/world/spatial';
import { moonShadowWash } from '../src/world/render/MoonShadow';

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
