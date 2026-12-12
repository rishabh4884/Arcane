import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { trailMask } from '../src/world/journeyFrame';
import { lanternSites } from '../src/world/LanternGrove';
import { trailLamps } from '../src/world/trailLamps';
import { terrainHeight } from '../src/world/spatial';
import { soilSurface } from '../src/world/woodlandLayout';

describe('the hazel lanterns',()=>{
  const mask=trailMask();
  const shell=new THREE.MeshBasicMaterial(), panes=new THREE.MeshBasicMaterial();
  const lamps=trailLamps(shell,panes,mask);
  const meshes=lamps.children as THREE.Mesh[];
  const frame=meshes.find(m=>m.material===shell)!;
  const glass=meshes.find(m=>m.material===panes)!;
  lamps.updateMatrixWorld(true);

  afterAll(()=>{
    for(const mesh of meshes)mesh.geometry.dispose();
    shell.dispose();
    panes.dispose();
    mask.texture.dispose();
  });

  it('places the light inside bowed glass with the hood above and the oil cup below',()=>{
    expect(meshes).toHaveLength(2);
    for(const {x,z,scale,arm,lampHeight} of lanternSites()){
      const wick=new THREE.Vector3(x+arm*scale,terrainHeight(x,z)+lampHeight*scale,z);
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6;
        const direction=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
        const eye=wick.clone().addScaledVector(direction,scale);
        const hit=new THREE.Raycaster(eye,direction.negate(),0,scale).intersectObject(glass)[0];
        expect(hit?.point.distanceTo(wick)/scale).toBeGreaterThan(.23);
        expect(hit.point.distanceTo(wick)/scale).toBeLessThan(.29);
      }
      for(const side of [-1,1]){
        const eye=wick.clone().addScaledVector(new THREE.Vector3(0,side,0),scale);
        eye.x+=.13*scale;
        const hit=new THREE.Raycaster(eye,new THREE.Vector3(0,-side,0),0,scale).intersectObject(frame)[0];
        expect(Math.abs(hit?.point.y-wick.y)/scale).toBeGreaterThan(.30);
      }
    }
  });

  it('plants each heel under the visible soil and stamps its contact into the shared trail',()=>{
    const {width,data}=mask.texture.image;
    const texel=(x:number)=>Math.floor((x/mask.span+.5)*width);
    const pos=frame.geometry.getAttribute('position');
    for(const {x,z,scale} of lanternSites()){
      let low=Infinity, high=-Infinity;
      for(let i=0;i<pos.count;i++){
        const u=pos.getX(i), v=pos.getZ(i);
        if(Math.hypot(u-x,v-z)>.35*scale)continue;
        const level=(pos.getY(i)-soilSurface(u,v))/scale;
        low=Math.min(low,level);
        high=Math.max(high,level);
      }
      expect(low).toBeLessThan(-.2);
      expect(high).toBeGreaterThan(4);
      expect(data[4*(texel(x)+width*texel(z))+3]).toBeGreaterThan(150);
    }
  });
});
