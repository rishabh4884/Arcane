import { lastGrove } from '../src/world/lastGrove';
import { describe, expect, it } from 'vitest';
import { forestLayout } from '../src/world/forestSites';
import { stoneBeds } from '../src/world/render/StoneBank';
import { fungalShade, fungusVertices, plantFungus } from '../src/world/trailFungi';
import { banks,turfRise } from '../src/world/trailRelief';
import { bentGrass, fernBank, fungalDrifts, sedgeDrifts, woodRushes } from '../src/world/understoryDrifts';
import { soilSurface, treePlacements } from '../src/world/woodlandLayout';

type Site = { x:number; z:number };
const gap = (a:Site,b:Site) => Math.hypot(a.x-b.x,a.z-b.z);

describe('mushroom colonies and sedge stands',()=>{
  const colonies = fungalDrifts(soilSurface);
  const fruit = colonies.flatMap(drift=>drift.plants);
  const sedges = sedgeDrifts();
  const oats=bentGrass();
  const rushes=woodRushes();

  it('turns a fern out of the approach to the bells without leaving its own oak',()=>{
    const oak=treePlacements().find(t=>gap(t,{x:-13.87,z:4.04})<.1)!;
    const original={x:-11.36,z:4.48};
    const bearing=Math.atan2(original.z-oak.z,original.x-oak.x);
    const radius=gap(oak,original);
    expect(banks.some(b=>gap(b,original)<.5)).toBe(true);
    const nestle=fernBank(()=>true);
    const moved=nestle(oak,bearing,radius)!;
    expect(gap(oak,moved)).toBeCloseTo(radius);
    expect(banks.every(b=>gap(b,moved)>.94*Math.max(b.left,b.right)+.37)).toBe(true);
    expect(nestle(oak,moved.angle,radius)).toEqual(moved);
    expect(fernBank(()=>false)(oak,bearing,radius)).toBeUndefined();
  });

  it('carries the meadow on raised earth and leaves every stretch of tread at its original height',()=>{
    expect(oats.some(p=>p.ears)).toBe(true);
    for(const p of oats)expect(turfRise(p.x,p.z)).toBeGreaterThan(.035);
    for(const b of banks)expect(turfRise(b.x,b.z)).toBe(0);
  });

  it('keeps the same growth on the return walk and leaves every bend clear',()=>{
    expect(colonies).toEqual(fungalDrifts(soilSurface));
    expect(sedges).toEqual(sedgeDrifts());
    expect(rushes).toEqual(woodRushes());
    expect(rushes.some(p=>gap(p,{x:-35.58,z:28.47})<.2)).toBe(true);
    expect(new Set(fruit.map(p=>p.kind))).toEqual(new Set(['bonnet','bolete','trumpet']));
    expect(sedges.some(p=>p.ears)).toBe(true);
    const trees=forestLayout(), roots=[...treePlacements(trees),...lastGrove()], stones=stoneBeds(trees);
    for(const p of [...sedges,...fruit,...oats,...rushes]){
      // Measure all nearby legs of the walk, especially the one behind the plant.
      expect(banks.every(b=>gap(p,b)>.9*Math.max(b.left,b.right))).toBe(true);
      expect(roots.every(t=>gap(p,t)>t.scale)).toBe(true);
      expect(stones.every(s=>gap(p,s)>.9*s.scale)).toBe(true);
    }
  });

  it('buries the foot of each sculpt and leaves room for the mature, leaning caps',()=>{
    const caps:(Site & {radius:number})[]=[];
    for(const p of fruit){
      const xyz:number[]=[];
      plantFungus(p,xyz,[],[],[],new Float32Array(fungusVertices(p)));
      const foot=xyz[1];
      let left=Infinity,right=-Infinity,back=Infinity,front=-Infinity;
      for(let i=0;i<xyz.length;i+=3){
        const x=xyz[i], y=xyz[i+1], z=xyz[i+2];
        if(y===foot) expect(y).toBeLessThan(soilSurface(x,z)-.05*p.height);
        left=Math.min(left,x);right=Math.max(right,x);
        back=Math.min(back,z);front=Math.max(front,z);
      }
      // Use the actual spread, including the tilt and chipped edges. A cap
      // may overlap another at its rim, while both crowns should remain clear.
      const cap={x:(left+right)/2,z:(back+front)/2,radius:(right-left+front-back)/4};
      expect(caps.every(other=>gap(cap,other)>.8*(cap.radius+other.radius))).toBe(true);
      expect(banks.every(b=>gap(cap,b)>cap.radius+.9*Math.max(b.left,b.right))).toBe(true);
      caps.push(cap);
    }
  });

  it('seats the stem and the end of its cast shadow on the same sloped terrain',()=>{
    const shade=fungalShade(fruit,soilSurface);
    try {
      const vertices=shade.geometry.getAttribute('position');
      let low=Infinity,high=-Infinity;
      for(let i=0;i<vertices.count;i++){
        const lift=vertices.getY(i)-soilSurface(vertices.getX(i),vertices.getZ(i));
        low=Math.min(low,lift);high=Math.max(high,lift);
      }
      expect(low).toBeGreaterThan(0);
      expect(high).toBeLessThan(.01);
    } finally {
      shade.geometry.dispose();
      shade.material.dispose();
    }
  });
});
