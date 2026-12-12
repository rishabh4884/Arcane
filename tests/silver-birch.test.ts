import * as THREE from 'three';
import {readFileSync} from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {expect,it} from 'vitest';
import {treePlacements} from '../src/world/woodlandLayout.ts';
import {forestStands} from '../src/world/render/SilverBirch.ts';
import {crownSprays} from '../src/world/render/CrownSprays.ts';
import {TreeShelter} from '../src/world/render/TreeShelter.ts';

it('keeps each silver birch rooted at the same site through all three distances',async()=>{
  const bytes=readFileSync('public/art/sets/edge/proxies.glb');
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  const kind='birch_edge_a',keys=[kind,kind+'-lod1',kind+'-lod2'];
  const originals=keys.map(key=>(scene.getObjectByName(key) as THREE.Mesh).geometry);
  const models=new Map(keys.map((key,i)=>[key,originals[i].clone()]));
  const sites=treePlacements().filter(t=>t.kind===kind);
  const owned:THREE.BufferGeometry[]=[];
  const before=structuredClone(sites);
  const stands=forestStands(kind,sites,models,owned);
  expect(sites).toEqual(before);
  expect(stands).toHaveLength(2);
  expect(new Set(stands.flatMap(([list])=>list))).toEqual(new Set(sites));
  expect(stands[0][0].length+stands[1][0].length).toBe(sites.length);
  expect(owned).toHaveLength(3);
  const heights:number[]=[];
  for(const [,trees] of stands){
    const full=trees.get(kind)!;
    const shelter=new TreeShelter(full);
    heights.push(full.boundingBox!.max.y);
    for(const [tier,key] of keys.entries()){
      const g=trees.get(key)!;
      const p=g.getAttribute('position'),base=originals[tier].getAttribute('position');
      const n=g.getAttribute('normal'),color=g.getAttribute('color');
      const v=new THREE.Vector3();
      let footShift=0,normalError=0,leafFloor=Infinity;
      for(let i=0;i<p.count;i++){
        if(i<base.count&&base.getY(i)<=1.15)
          footShift=Math.max(footShift,v.fromBufferAttribute(base,i).distanceTo(new THREE.Vector3().fromBufferAttribute(p,i)));
        normalError=Math.max(normalError,Math.abs(1-v.fromBufferAttribute(n,i).length()));
        if(i>=base.count&&color.getW(i)>.9)leafFloor=Math.min(leafFloor,p.getY(i));
      }
      expect(footShift).toBe(0);
      expect(normalError).toBeLessThan(.001);
      expect(leafFloor).toBeGreaterThan(3);
      expect(leafFloor).toBeLessThan(6);
      const crown=crownSprays(g,kind,tier,full);
      shelter.shade(crown);
      expect(crown.getAttribute('sprayFlex').count).toBe(crown.getAttribute('position').count);
      expect(crown.getAttribute('woodShelter').count).toBe(crown.getAttribute('position').count);
      expect(Math.abs(g.boundingBox!.max.y-full.boundingBox!.max.y)).toBeLessThan(.35);
      if(crown!==g)crown.dispose();
      g.dispose();
    }
  }
  expect(Math.abs(heights[0]-heights[1])).toBeGreaterThan(.9);
  originals.forEach(g=>g.dispose());
});
