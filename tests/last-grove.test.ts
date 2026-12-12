import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { GroveFootings, lastGrove, lowBoughs } from '../src/world/lastGrove';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';
import { branchPlan, skySpan } from '../src/world/render/CanopyLight';
import { TreeShelter } from '../src/world/render/TreeShelter';
import { trailFrame } from '../src/world/trailRoute';

describe('The Wood Without Sky',()=>{
  it('returns the empty stage to a memory without removing unrelated obstacles',()=>{
    const footings=new GroveFootings(),rock={x:3,z:5,radius:1,height:2},obstacles=[rock];
    for(let i=0;i<3;i++){
      footings.show(obstacles,true);
      footings.show(obstacles,true);
      expect(obstacles).toHaveLength(1+lastGrove().length);
      expect(obstacles.slice(1)).toMatchObject(lastGrove().map(({x,z})=>({x,z,detour:true})));
      footings.show(obstacles,false);
      expect(obstacles).toEqual([rock]);
    }
  });

  it('keeps the camera corridor clear beneath the actual arch at all three distances',async()=>{
    const bytes=readFileSync('public/art/sets/edge/proxies.glb');
    const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
    const cover=branchPlan(), trees=lastGrove();
    const {width,data}=cover.image;
    for(const kind of new Set(trees.map(tree=>tree.kind))){
      const sites=trees.filter(t=>t.kind===kind);
      for(const suffix of ['','-lod1','-lod2']){
        const model=scene.getObjectByName(kind+suffix) as THREE.Mesh;
        const g=lowBoughs(model.geometry,kind);
        if(!suffix)new TreeShelter(g).stampSky(sites,cover,skySpan,1);
        const pos=g.getAttribute('position'),normal=g.getAttribute('normal');
        const p=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
        for(const tree of sites){
          const close=banks.filter(b=>Math.hypot(b.x-tree.x,b.z-tree.z)<11);
          let narrow=Infinity;
          for(let i=0;i<pos.count;i++){
            p.fromBufferAttribute(pos,i).multiplyScalar(tree.scale).applyAxisAngle(axis,tree.yaw);
            if(p.y>4.5||p.y<-.1)continue;
            const x=p.x+tree.x,z=p.z+tree.z;
            const height=tree.y+p.y-soilSurface(x,z);
            if(height<.1||height>2.45)continue;
            for(const b of close)narrow=Math.min(narrow,(x-b.x)**2+(z-b.z)**2);
          }
          expect(Math.sqrt(narrow),kind+suffix+' at '+tree.x).toBeGreaterThan(1.3);
        }
        expect(normal.array.every(Number.isFinite)).toBe(true);
        g.dispose();model.geometry.dispose();
      }
    }
    // The green channel holds the new canopy. Red is reserved for the
    // earlier forest and must remain untouched when a vision takes over.
    let under=0;
    for(let j=0;j<60;j++){
      const p=trailFrame((43.75+j/60)/47);
      const pixel=(x:number)=>Math.floor((x/skySpan+.5)*width);
      const i=4*(pixel(p.x)+pixel(p.z)*width);
      expect(data[i]).toBe(0);
      if(data[i+1]>50)under++;
    }
    expect(under).toBeGreaterThan(30);
    cover.dispose();
  });
});
