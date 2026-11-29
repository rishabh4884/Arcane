import { describe, expect, it } from 'vitest';
import { LEVELS, trailPoint, TRAIL_SCALE } from '../src/game/campaign';
import { checkpointProgress, trailFrame } from '../src/world/journeyFrame';
import { forestLayout } from '../src/world/spatial';

describe('the mapped forest trail',()=>{
  it('places every campaign anchor on its mapped walkthrough position',()=>{
    for(const level of LEVELS){
      const progress=checkpointProgress(level.id);
      const [x,z]=trailPoint(progress), frame=trailFrame(progress);
      expect(frame.x).toBeCloseTo((x-50)*TRAIL_SCALE);
      expect(frame.z).toBeCloseTo((z-50)*TRAIL_SCALE);
      expect(Number.isFinite(frame.heading)).toBe(true);
    }
  });
  it('keeps the walking camera clear of tree trunks between checkpoints',()=>{
    const trees=forestLayout();
    let gap=Infinity;
    for(let i=0;i<=2000;i++){
      const {x,z}=trailFrame(i/2000);
      for(const tree of trees) gap=Math.min(gap,Math.hypot(x-tree.x,z-tree.z)-tree.radius);
    }
    expect(gap).toBeGreaterThan(0.42);
  });
});
