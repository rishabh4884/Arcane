import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import { clayBeds, clayBounds } from '../src/world/footwayPaint';
import { brokenClay, caughtLeaves, shelfRise } from '../src/world/clayShelves';
import { trailMask } from '../src/world/journeyFrame';
import { trailRelief, banks } from '../src/world/trailRelief';
import { TRAIL_STATIONS, trailFrame } from '../src/world/trailRoute';

describe('bank, tread and damp clay',()=>{
  it('uses one walk for the paint, the height field and every checkpoint',()=>{
    expect(LEVELS).toHaveLength(TRAIL_STATIONS);
    const {texture,span}=trailMask();
    const {width,data}=texture.image;
    const texel=(w:number)=>Math.floor((.5+w/span)*width);
    let cut=0;
    for (const {x,z} of banks) {
      const i=(texel(x)+texel(z)*width)*4;
      expect(data[i]).toBeGreaterThan(180);
      if (trailRelief(x,z)<-.02) cut++;
    }
    expect(cut).toBeGreaterThan(banks.length*.6);
    texture.dispose();
  });
  it('keeps the physical lane continuous across triangle and checkpoint boundaries',()=>{
    let last=0, step=0;
    for (let i=0;i<=10000;i++) {
      const {x,z}=trailFrame(i/10000);
      const height=trailRelief(x,z);
      if (i) step=Math.max(step,Math.abs(height-last));
      last=height;
    }
    expect(step).toBeLessThan(.024);
    expect(trailRelief(0,-12)).toBe(0);
    expect(trailRelief(-37,26)).toBe(0);
  });
  it('keeps wet marks in the atlas and away from a repeated bright stripe',()=>{
    const beds=clayBeds();
    expect(beds).toEqual(clayBeds());
    const wet=beds.filter(b=>b[6]>.30);
    expect(wet.length).toBeGreaterThan(12);
    expect(wet.length).toBeLessThan(beds.length/3);
    for(const [x,z] of beds) {
      expect(Math.abs(x)).toBeLessThan(clayBounds.z/2-1);
      expect(Math.abs(z)).toBeLessThan(clayBounds.w/2-1);
    }
  });
  it('raises the two banks at the last flower without a step on the worn tread',()=>{
    expect(shelfRise(11,20)).toBeGreaterThan(.05);
    expect(shelfRise(8,22)).toBeGreaterThan(.06);
    for(let z=14;z<=25;z++)for(let x=-8;x<=19;x++){
      const onPath=banks.some(b=>(x-b.x)**2+(z-b.z)**2<.58**2);
      const rise=shelfRise(x,z);
      expect(rise).toBeGreaterThanOrEqual(0);
      expect(rise).toBeLessThan(onPath?.03:.08);
    }
    for(const [x,z,,span] of caughtLeaves){
      // Measure to the line, including the crossing between samples.
      let gap=Infinity;
      for(let i=1;i<banks.length;i++){
        const a=banks[i-1],b=banks[i],dx=b.x-a.x,dz=b.z-a.z;
        const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz)));
        gap=Math.min(gap,Math.hypot(x-a.x-t*dx,z-a.z-t*dz));
      }
      expect(gap-span*1.05).toBeGreaterThan(.2);
    }
  });
  it('bends the clay lips into both shoulders of the bell road and buries their edges',()=>{
    expect(shelfRise(-9,-1)).toBeGreaterThan(.05);
    expect(shelfRise(-11,-2)).toBeGreaterThan(.03);
    for(const {x,z} of banks.slice(844,878))expect(shelfRise(x,z)).toBe(0);
    let vertex=0, lip=0, highest=0;
    brokenClay(trailRelief,()=>{vertex=0;lip++;},(x,y,z,value,join,stride)=>{
      const height=y-trailRelief(x,z);
      const column=vertex%stride;
      expect(join).toBe(column>0 && vertex>=stride);
      if(column===0||column===stride-1)expect(height).toBeLessThan(0);
      expect(value).toBeGreaterThan(0);
      highest=Math.max(highest,height);
      vertex++;
    });
    expect(lip).toBeGreaterThan(10);
    expect(highest).toBeGreaterThan(.015);
    expect(highest).toBeLessThan(.04);
  });
});
