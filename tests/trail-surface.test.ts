import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import { clayBeds, clayBounds } from '../src/world/footwayPaint';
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
});
