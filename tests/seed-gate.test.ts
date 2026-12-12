import { afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { gateFootings, seedGate } from '../src/world/seedGate';
import { trailFrame, trailMask } from '../src/world/journeyFrame';
import { gateSite, soilSurface } from '../src/world/woodlandLayout';

describe('the Seed Gate',()=>{
  const mask=trailMask(),material=new THREE.MeshBasicMaterial();
  const gate=seedGate(material,mask),site=gateSite();
  gate.updateMatrixWorld(true);
  afterAll(()=>{mask.texture.dispose();material.dispose();gate.geometry.dispose();});
  const V=THREE.Vector3;
  const contact=(x:number,y:number,z:number,direction:THREE.Vector3,range:number)=>{
    const p=gate.localToWorld(new V(x,y,z));
    return new THREE.Raycaster(p,direction.transformDirection(gate.matrixWorld),0,range)
      .intersectObject(gate,false)[0];
  };

  it('spans the opening on both faces, leaving the walking line and arrival lane open',()=>{
    for(let i=-25;i<=25;i++){
      const a=i*Math.PI/50;
      const x=site.span*Math.sin(a),y=4.52+site.span*Math.cos(a)+.48*Math.cos(a)**8;
      for(const face of [-1,1]){
        const hit=contact(x,y,face*2,new V(0,0,-face),2);
        expect(hit,`missing block near ${x},${y}`).toBeDefined();
      }
    }
    for(const x of [-2.8,0,2.8])for(const y of [.25,1.5,3.8]){
      expect(contact(x,y,2,new V(0,0,-1),4)).toBeUndefined();
    }
    for(let i=0;i<=470;i++){
      const p=trailFrame(i/470);
      for(const pier of gateFootings())expect(Math.hypot(p.x-pier.x,p.z-pier.z)-pier.radius).toBeGreaterThan(12);
    }
  });

  it('seats both columns inside their ground shadows and encounter footprints',()=>{
    const {width,data}=mask.texture.image,unit=mask.span/width;
    const piers=gateFootings();
    for(const [i,side] of [-1,1].entries()){
      const pier=piers[i],x=side*site.span;
      const foot=contact(x,-1.4,0,new V(0,1,0),2).point;
      expect(foot.y).toBeLessThan(soilSurface(pier.x,pier.z)-.18);
      expect(Math.hypot(foot.x-pier.x,foot.z-pier.z)).toBeLessThan(.001);
      for(const y of [.21,.63,1.2,3.56]){
        const p=contact(x,y,2,new V(0,0,-1),2).point;
        expect(Math.hypot(p.x-pier.x,p.z-pier.z)).toBeLessThanOrEqual(pier.radius);
      }
      const pixel=(n:number)=>Math.floor(n/unit+width/2);
      expect(data[4*(pixel(pier.z)*width+pixel(pier.x))+3]).toBe(255);
    }
  });
});
