import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {expect,it} from 'vitest';
import {crownSprays} from '../src/world/render/CrownSprays.ts';
import {meadowCrown,meadowOaks} from '../src/world/render/MeadowOaks.ts';
import {banks} from '../src/world/trailRelief.ts';
import {soilSurface,treePlacements} from '../src/world/woodlandLayout.ts';

it('selects only the four leaders and three storm oaks around the meadow',()=>{
  const all=treePlacements(),{open,sheltered}=meadowOaks(all);
  expect(open.map(t=>t.kind).sort()).toEqual([...Array(4).fill('oak_edge_a'),...Array(3).fill('oak_edge_b')]);
  expect(open.length+sheltered.length).toBe(all.length);
  expect(new Set([...open,...sheltered])).toEqual(new Set(all));
});

it('turns the two exposed roots away from the walking line on the way to the bells',async()=>{
  const bytes=readFileSync('public/art/sets/edge/proxies.glb');
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const axis=new THREE.Vector3(0,1,0),point=new THREE.Vector3();
  for(const [x,z] of [[-18.45,10.26],[-13.87,4.04]]){
    const tree=treePlacements().find(t=>Math.hypot(t.x-x,t.z-z)<.1)!;
    const path=banks.filter(b=>Math.hypot(b.x-x,b.z-z)<6);
    for(const suffix of ['','-lod1','-lod2']){
      const geometry=(scene.getObjectByName(tree.kind+suffix) as THREE.Mesh).geometry;
      const pos=geometry.getAttribute('position');
      let nearest=Infinity;
      for(let i=0;i<pos.count;i++){
        if(pos.getY(i)<=.08||pos.getY(i)>1.5)continue;
        point.fromBufferAttribute(pos,i).multiplyScalar(tree.scale).applyAxisAngle(axis,tree.yaw);
        for(const step of path)nearest=Math.min(nearest,Math.hypot(tree.x+point.x-step.x,tree.z+point.z-step.z));
      }
      expect(nearest).toBeGreaterThan(.39);
      geometry.dispose();
    }
  }
});

it('keeps painted roots planted and lifts the swept arm above the approaching Hollows at every distance',async()=>{
  const bytes=readFileSync('public/art/sets/edge/proxies.glb');
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const {open}=meadowOaks(treePlacements());
  const point=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
  for(const kind of new Set(open.map(tree=>tree.kind))){
    const model=(suffix:string)=>(scene.getObjectByName(kind+suffix) as THREE.Mesh).geometry;
    const full=model('');
    const sites=open.filter(t=>t.kind===kind);
    const tall=kind==='oak_edge_a';
    let height=0;
    for(const [tier,key] of ['','-lod1','-lod2'].entries()){
      const original=crownSprays(model(key),kind,tier,full);
      original.computeBoundingBox();
      const old=original.boundingBox!.getSize(new THREE.Vector3());
      const g=meadowCrown(original,kind),size=g.boundingBox!.getSize(new THREE.Vector3());
      if(!tier)height=size.y;
      expect(Math.abs(size.y-height)).toBeLessThan(.2);
      expect((size.y-old.y)*(tall?1:-1)).toBeGreaterThan(.8);
      expect((size.x-old.x)*(tall?-1:1)).toBeGreaterThan(.8);
      const p=g.getAttribute('position'),n=g.getAttribute('normal'),base=g.getAttribute('barkPoint');
      expect(base.array).toEqual(original.getAttribute('position').array);
      expect(p.array.every(Number.isFinite)).toBe(true);
      let error=0,heel=0,arm=Infinity;
      for(let i=0;i<p.count;i++){
        error=Math.max(error,Math.abs(point.fromBufferAttribute(n,i).length()-1));
        if(base.getY(i)<=1.87)heel=Math.max(heel,
          point.fromBufferAttribute(p,i).sub(new THREE.Vector3().fromBufferAttribute(base,i)).length());
        if(!tall&&p.getX(i)>3.8)arm=Math.min(arm,p.getY(i));
      }
      expect(error).toBeLessThan(.001);
      expect(heel).toBe(0);
      // Before lifting the crook this was 2.97, crossing the second
      // mask's sightline at the flower. The shortest tree is 1.25x.
      if(!tall)expect(arm).toBeGreaterThan(4.6);
      for(const tree of sites){
        const close=banks.filter(b=>Math.hypot(b.x-tree.x,b.z-tree.z)<15);
        let gap=Infinity;
        for(let i=0;i<p.count;i++){
          if(base.getY(i)<=1.87)continue;
          point.fromBufferAttribute(p,i).multiplyScalar(tree.scale).applyAxisAngle(axis,tree.yaw);
          const x=point.x+tree.x,z=point.z+tree.z;
          if(point.y+tree.y-soilSurface(x,z)>2.5)continue;
          for(const b of close)gap=Math.min(gap,(b.x-x)**2+(b.z-z)**2);
        }
        expect(Math.sqrt(gap),kind+key+' at '+tree.x).toBeGreaterThan(1.3);
      }
      g.dispose();
      original.dispose();
    }
  }
});
