import { expect, it } from 'vitest';
import { plantedOnTurf, turfGeometry, turfSection, turfStride, vergeLips } from '../src/world/trailCut';
import { soilSurface } from '../src/world/woodlandLayout';
import { banks } from '../src/world/trailRelief';

it('buries the turf on its long seams and tips and keeps every planted fan on the bank',()=>{
  const lips=vergeLips();
  expect(lips).toEqual(vergeLips());
  expect(new Set(lips.map(l=>l.kind)).size).toBe(4);
  const mesh=turfGeometry();
  expect(mesh.attributes.bankFold.count).toBe(mesh.attributes.position.count);
  expect(mesh.attributes.normal.array.every(Number.isFinite)).toBe(true);
  let margin=Infinity,maxLift=0,minFooting=Infinity;
  for(const l of lips){
    for(let i=0;i<=12;i++){
      const t=i/6-1;
      const a=turfSection(l,t,0),b=turfSection(l,t,turfStride-1);
      if(a.lift>=0||b.lift>=0)throw Error('Unburied long seam');
      if(i===0||i===12)expect(turfSection(l,t,3).lift).toBeLessThan(0);
      const plant=plantedOnTurf(l,t,4),lift=plant.y-soilSurface(plant.x,plant.z);
      minFooting=Math.min(minFooting,lift);
      maxLift=Math.max(maxLift,lift);
      for(const q of banks)if(Math.abs(q.z-plant.z)<1)margin=Math.min(margin,Math.hypot(q.z-plant.z,q.x-plant.x));
    }
  }
  expect(margin).toBeGreaterThan(.59);
  expect(minFooting).toBeGreaterThanOrEqual(0);
  expect(maxLift).toBeGreaterThan(.072);
  expect(maxLift).toBeLessThan(.16);
  mesh.dispose();
});
