import {lastGrove} from '../src/world/lastGrove';
import {expect,it} from 'vitest';
import {landmarkMatrix} from '../src/world/journeyFrame';
import {LEVELS} from '../src/game/campaign';
import {regionFor,Regions} from '../src/world/regions';
import {ParticleSystem} from '../src/world/particles';
import type {ForestEnvironment} from '../src/world/ForestEnvironment';
import {treePlacements} from '../src/world/woodlandLayout';

it('keeps each hornbeam distinct from older woodland and retires its obstacle with the hall',()=>{
  const particles=new ParticleSystem(1);
  const obstacles:ForestEnvironment['obstacles']=[];
  const hall=new Regions({obstacles} as ForestEnvironment,particles,particles);
  const stop=LEVELS.find(l=>regionFor(l).set==='antlerhall')!;
  const matrix=landmarkMatrix(stop);
  hall.placeLandmark('antlerhall',regionFor(stop).seed,matrix);
  hall.setOnTrail(true);
  hall.setOnTrail(true);
  const trees=[...treePlacements(),...lastGrove()];
  expect(obstacles).toHaveLength(10);
  for(const o of obstacles) {
    const gap=Math.min(...trees.map(t=>Math.hypot(t.x-o.x,t.z-o.z)-o.radius-t.scale));
    expect(gap).toBeGreaterThan(.12);
  }
  hall.setOnTrail(false);
  expect(obstacles).toHaveLength(0);
  hall.clear();particles.dispose();
});
