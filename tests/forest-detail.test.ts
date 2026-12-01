import * as THREE from 'three';
import {it,expect} from 'vitest';
import {ForestTreeDetail} from '../src/world/render/ForestTreeDetail.ts';
import {soilSurface,type TreePlacement} from '../src/world/woodlandLayout.ts';

it('brings the full tree to the returning lens without duplicating or moving a planted tree',()=>{
  const group=new THREE.Group(),g=new THREE.BoxGeometry(),m=new THREE.MeshBasicMaterial();
  const trees:TreePlacement[]=[0,80].map(x=>({x,y:0,z:17,yaw:.41,kind:'oak',scale:1,lod:0,sector:0}));
  const detail=new ForestTreeDetail(group,[g,g,g],m,trees);
  const tiers=group.children as THREE.InstancedMesh[];
  const transform=new THREE.Matrix4();
  for(const [x,near] of [[0,0],[80,80],[100,80],[0,0]]){
    detail.update(x,17);
    expect(tiers.reduce((n,t)=>n+t.count,0)).toBe(2);
    expect(tiers[0].count).toBe(1);
    tiers[0].getMatrixAt(0,transform);
    expect(transform.elements[12]).toBe(near);
    expect(transform.elements[14]).toBe(17);
    for(const tier of tiers)for(let i=0;i<tier.count;i++){
      tier.getMatrixAt(i,transform);
      const x=transform.elements[12];
      const grade=tier.geometry.getAttribute('rootGrade');
      expect(grade.getX(i)).toBeCloseTo((soilSurface(x+1.6,17)-soilSurface(x-1.6,17))/3.2,6);
      expect(grade.getY(i)).toBeCloseTo((soilSurface(x,18.6)-soilSurface(x,15.4))/3.2,6);
    }
  }
  detail.dispose();g.dispose();m.dispose();
});
