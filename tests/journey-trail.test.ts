import { describe, expect, it } from 'vitest';
import { LEVELS, trailPoint, TRAIL_SCALE } from '../src/game/campaign';
import { checkpointProgress, trailFrame } from '../src/world/journeyFrame';
import { forestLayout } from '../src/world/spatial';
import { stoneSites } from '../src/world/forestSites';
import { lanternSites } from '../src/world/LanternGrove';
import { treePlacements } from '../src/world/woodlandLayout';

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
  it('keeps the walk clear of trunks, stone shoulders and lamp posts between checkpoints',()=>{
    const obstacles=[
      ...forestLayout(),
      ...stoneSites().map(({x,z,scale})=>({x,z,radius:scale[0]})),
      ...lanternSites().map(({x,z})=>({x,z,radius:.15})),
    ];
    let gap=Infinity;
    const steps=100*(LEVELS.length-1);
    for(let i=0;i<=steps;i++){
      const {x,z}=trailFrame(i/steps);
      for(const foot of obstacles) gap=Math.min(gap,Math.hypot(x-foot.x,z-foot.z)-foot.radius);
    }
    expect(gap).toBeGreaterThan(1.1);
  });
  it.each([
    { reach: 'Bower', from: 10.75, to: 11.65, clearance: 2 },
    { reach: 'Deeps', from: 26.75, to: 29.25, clearance: 1 },
    { reach: 'Heartwood', from: 21.5, to: 22.6, clearance: 2 },
  ])('leaves an eye-level sightline around the $reach bend in both directions',({from,to,clearance})=>{
    const trees=treePlacements();
    let nearest=Infinity;
    for(let i=0;i<=125;i++){
      const {x,z,heading}=trailFrame(checkpointProgress(from+(to-from)*i/125));
      const forwardX=Math.sin(heading), forwardZ=-Math.cos(heading);
      for(const tree of trees){
        const dx=tree.x-x, dz=tree.z-z;
        // Four metres along the gaze in either direction, in local trunk units.
        const along=Math.max(-4,Math.min(4,dx*forwardX+dz*forwardZ));
        nearest=Math.min(nearest,Math.hypot(dx-along*forwardX,dz-along*forwardZ)/tree.scale);
      }
    }
    expect(nearest).toBeGreaterThan(clearance);
  });
});
