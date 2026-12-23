import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Paint } from '../src/world/landmarkArt.ts';
import { watchAlder } from '../src/world/watchAlder.ts';

it('carries the Herald’s seat on the same unbroken skin as the trunk',()=>{
  // Inspect the topology before Paint flattens the geometry for batching.
  const parts:THREE.BufferGeometry[]=[];
  const paint=new Paint();
  paint.painted=g=>{parts.push(g);};
  watchAlder(paint,()=>0,0,[]);
  try{
    const stem=parts.find(g=>{
      g.computeBoundingBox();
      return g.boundingBox!.min.y<0 && g.boundingBox!.max.y>7;
    })!;
    const p=stem.getAttribute('position');
    const indices=stem.getIndex()!.array;
    const edges=new Set<number>();
    let saddle=false;
    for(let i=0;i<indices.length;i+=3){
      for(let j=0;j<3;j++){
        const a=indices[i+j],b=indices[i+(j+1)%3];
        if(Math.abs(p.getX(a)+.65)<.15 && p.getY(a)>6.6)saddle=true;
        // Oppositely wound neighbours share the exact same vertices.
        if(!edges.delete(b*p.count+a))edges.add(a*p.count+b);
      }
    }
    expect(saddle).toBe(true);
    // Only the underside buried in the ground may be open.
    for(const key of edges){
      expect(p.getY(Math.floor(key/p.count))).toBeLessThan(0);
      expect(p.getY(key%p.count)).toBeLessThan(0);
    }
  }finally{parts.forEach(g=>g.dispose());}
});
