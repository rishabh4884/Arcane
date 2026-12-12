import * as THREE from 'three';
import type { Character } from '../world/rig/Character.ts';
import type { Shot } from './Cutscene.ts';
import { PAINTED_WORLD } from '../world/authored.ts';
import { soilSurface } from '../world/woodlandLayout.ts';
import { SURFACES } from '../world/rig/Body.ts';

/** Seated cloth hangs from the knees, then gathers on the ground. A single
 * blend of the thigh and shin rotations lifts the front and sinks the sides.
 * Solve only the loose hem in its evaluated pose, carrying the sewn gold edge
 * with it. This also gives the ink and shadow passes the same silhouette. */
export function seatRobe(shot:Shot, king:Character) {
  const mesh=king.mesh, source=mesh.geometry, copy=source.clone();
  const skins=king.lift.children.filter((o):o is THREE.SkinnedMesh=>
    o instanceof THREE.SkinnedMesh && o.geometry===source);
  for(const skin of skins)skin.geometry=copy;
  shot.onDispose(()=>{
    for(const skin of skins)skin.geometry=source;
    copy.dispose();
  });

  const rest=source.getAttribute('position'),surf=source.getAttribute('aSurf');
  const joints=source.getAttribute('skinIndex'),weights=source.getAttribute('skinWeight');
  const position=copy.getAttribute('position') as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  const rows:{i:number,pleat:number,fold:number}[]=[];
  for(let i=0;i<rest.count;i++){
    const height=rest.getY(i),surface=surf.getX(i);
    if(height>=1.92 || (surface!==SURFACES.fabric && surface!==SURFACES.thread))continue;
    const pleat=.5+.5*Math.sin(9*Math.atan2(rest.getX(i),rest.getZ(i))+.28);
    rows.push({i,pleat,fold:1-THREE.MathUtils.smoothstep(height,.17,1.92)});
  }
  const skinMatrix=new THREE.Matrix4(), p=new THREE.Vector3();
  let active=true;
  return (drape:number)=>{
    if(!active||!rows.length)return;
    king.group.updateWorldMatrix(true,true);
    const skeleton=mesh.skeleton;
    skeleton.update();
    const bones=skeleton.boneMatrices;
    for(const {i,pleat,fold} of rows){
      p.fromBufferAttribute(rest,i);
      const height=p.y;
      if(drape>0){
        // The figure is bound at the origin. The weighted transforms take
        // this point straight into the coordinates of this clearing.
        const m=skinMatrix.elements;
        m.fill(0);
        for(let k=0;k<4;k++){
          const weight=weights.getComponent(i,k);
          if(!weight)continue;
          const offset=joints.getComponent(i,k)*16;
          for(let j=0;j<16;j++)m[j]+=weight*bones[offset+j];
        }
        p.applyMatrix4(skinMatrix);
        const floor=PAINTED_WORLD?soilSurface(p.x,p.z):shot.ground(p.x,p.z);
        const low=.014+.51*Math.max(0,height)+.026*pleat;
        const target=Math.max(floor+.009,THREE.MathUtils.lerp(p.y,floor+low,fold));
        const excess=Math.max(0,target-p.y);
        p.y+=(target-p.y)*drape;
        const spread=excess*fold*(.24+.29*pleat)*drape;
        p.x+=spread*rest.getX(i)*.52;
        p.z+=spread*rest.getZ(i)*.53;
        p.applyMatrix4(skinMatrix.invert());
      }
      position.setXYZ(i,p.x,p.y,p.z);
    }
    position.clearUpdateRanges();
    position.addUpdateRange(rows[0].i*3,(rows[rows.length-1].i-rows[0].i+1)*3);
    position.needsUpdate=true;
    if(drape<=0)active=false;
  };
}
