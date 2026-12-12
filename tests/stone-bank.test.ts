import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { forestLayout, stoneSites } from '../src/world/forestSites';
import { trailMask } from '../src/world/journeyFrame';
import { stoneObstacles, stoneBanks, stoneBeds } from '../src/world/render/StoneBank';
import { soilSurface } from '../src/world/woodlandLayout';
import { intersectObstacle } from '../src/world/spatial';

describe('outcrops on the painted bank',()=>{
  const trees=forestLayout(), sites=stoneBeds(trees);

  it('buries the soles in the visible slope and keeps the ledges inside their route reservations',()=>{
    const mask=trailMask(), material=new THREE.MeshBasicMaterial();
    const banks=stoneBanks(trees,material,mask);
    const matrix=new THREE.Matrix4(), p=new THREE.Vector3(), base=new THREE.Vector3();
    let leastBurialRatio=Infinity,widest=0;
    for(const mesh of banks){
      const pos=mesh.geometry.getAttribute('position');
      for(let j=0;j<mesh.count;j++){
        mesh.getMatrixAt(j,matrix);
        base.setFromMatrixPosition(matrix);
        const scale=new THREE.Vector3().setFromMatrixScale(matrix).x;
        for(let i=0;i<pos.count;i++){
          p.fromBufferAttribute(pos,i).applyMatrix4(matrix);
          const soil=soilSurface(p.x,p.z);
          if(pos.getY(i)<0)leastBurialRatio=Math.min(leastBurialRatio,(soil-p.y)/scale);
          if(p.y>=soil)widest=Math.max(widest,Math.hypot(p.x-base.x,p.z-base.z)/scale);
        }
      }
    }
    expect(banks).toHaveLength(4);
    expect(leastBurialRatio).toBeGreaterThan(.10);
    expect(widest).toBeGreaterThan(.6);
    expect(widest).toBeLessThan(1);
    for(const mesh of banks){mesh.geometry.dispose();mesh.dispose();}
    mask.texture.dispose();
    material.dispose();
  });

  it('grounds each blocking stone in the contact map and leaves air over the summit clear',()=>{
    const mask=trailMask();
    const material=new THREE.MeshBasicMaterial();
    const banks=stoneBanks(trees,material,mask);
    const {width,data}=mask.texture.image;
    const at=(x:number)=>Math.floor((x/mask.span+.5)*width);
    expect(sites).toHaveLength(stoneSites(trees).length);
    const obstacles=stoneObstacles(trees);
    for(const [index,{x,y,z,height}] of sites.entries()){
      expect(data[4*(at(x)+width*at(z))+3]).toBeGreaterThan(128);
      const top=y+height;
      const obstacle=obstacles[index];
      const ray=new THREE.Ray(new THREE.Vector3(x-2,top+.01,z),new THREE.Vector3(1,0,0));
      expect(intersectObstacle(ray,obstacle,4)).toBeNull();
      ray.origin.y-=.02;
      expect(intersectObstacle(ray,obstacle,4)).not.toBeNull();
    }
    for(const mesh of banks){mesh.geometry.dispose();mesh.dispose();}
    mask.texture.dispose();
    material.dispose();
  });
});
