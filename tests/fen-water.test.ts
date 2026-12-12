import { describe, expect, it } from 'vitest';
import { fenBeds } from '../src/world/fenBeds';
import { fenWater, reedFans } from '../src/world/fenWater';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';
import { terrainHeight } from '../src/world/spatial';

describe('the wet shoulders of the Mirefen',()=>{
  for(const bed of fenBeds){
    it(bed.name+' runs downhill through a real channel on the walking surface',()=>{
      let last=Infinity, shallow=Infinity, deep=0, difference=0;
      for(let s=1.5;s<bed.length-1.5;s+=.05){
        const p=bed.place(s,0);
        const terrain=terrainHeight(p.x,p.z);
        const depth=p.y-soilSurface(p.x,p.z);
        difference=Math.max(difference,Math.abs(p.y-terrain-depth));
        expect(p.y).toBeLessThan(last);
        last=p.y;
        shallow=Math.min(shallow,depth);
        deep=Math.max(deep,depth);
      }
      expect(shallow).toBeGreaterThan(.025);
      expect(deep).toBeGreaterThan(.14);
      expect(difference).toBeLessThan(.001);
    });
  }

  it('buries all four edges of each wet shelf and leaves the worn walk dry',()=>{
    const time={value:3};
    const water=fenWater(time,soilSurface);
    for(const mesh of water){
      const {position,mark,normal}=mesh.geometry.attributes;
      const bed=fenBeds.find(b=>b.name===mesh.name)!;
      let burial=Infinity,clearance=Infinity,pads=0,low=1;
      for(let i=0;i<position.count;i++){
        const s=mark.getX(i),bank=mark.getY(i);
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
        const height=y-soilSurface(x,z);
        if(s===0||s===bed.length||Math.abs(bank)>2.19)burial=Math.min(burial,-height);
        if(height<=0)continue;
        low=Math.min(low,normal.getY(i));
        if(mark.getZ(i)>1)pads++;
        for(const b of banks)if(Math.abs(x-b.x)<4&&Math.abs(z-b.z)<4)
          clearance=Math.min(clearance,Math.hypot(b.x-x,b.z-z)-Math.max(b.left,b.right));
      }
      expect(pads).toBeGreaterThan(24);
      expect(low).toBeGreaterThan(0);
      expect(burial).toBeGreaterThan(.04);
      expect(clearance).toBeGreaterThan(0);
      expect(mesh.material.uniforms.uTime).toBe(time);
      mesh.geometry.dispose();
    }
    water[0].material.dispose();
  });

  it('keeps the fork of the living mulberry dry and the reeds above their waterline',()=>{
    expect(soilSurface(27,-29)).toBeGreaterThan(fenBeds[0].place(5,0).y);
    for(const {x,y,z,height} of reedFans)expect(soilSurface(x,z)+height*.52).toBeGreaterThan(y);
  });
});
