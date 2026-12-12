import type { Obstacle } from './forestSites.ts';
import * as THREE from 'three';
import { soilSurface, type TreePlacement } from './woodlandLayout.ts';

// The inner spiral crosses the empty stage used for visions of the old wood.
// Plant the present-day pairings across the bend, leaving the white birch and
// lamp in an open pocket. The storm oaks carry their long arm towards local +X.
export function lastGrove():TreePlacement[] {
  const tree=(kind:string,x:number,z:number,yaw:number,scale:number):TreePlacement=>
    ({kind,x,y:soilSurface(x,z)-.055,z,yaw,scale,lod:0,sector:0});
  return [
    tree('oak_edge_a',3.54,-13.08,-1.21,1.19),
    tree('oak_edge_b',4.46,-4.68,.98,1.04),
    // Layer the lower fork over the bank. Its roots still frame the
    // approach from the Loom without dividing the charge at the last bend.
    tree('oak_edge_b',11.38,-12.60,-2.29,1.19),
    tree('oak_edge_a',7.67,-1.53,.98,1.12),
    tree('oak_edge_a',15.28,-5.18,-2.82,1.01),
    tree('oak_edge_b',-.89,-14.96,-.62,.96),
    tree('oak_edge_a',6.81,-16.87,1.57,1.10),
    tree('birch_edge_a',8.68,-15.87,.37,.86),
    tree('oak_edge_b',3.79,.11,.36,.92),
  ];
}

/** The wind has trained these oaks into a low ceiling. Spread their upper
 * fans, bow the heavy arm, and turn the last twigs back towards the opening.
 * Keep the entire foot and wound in their original painted sections. */
export function lowBoughs(source:THREE.BufferGeometry,kind:string) {
  const g=source.clone();
  if(!kind.startsWith('oak'))return g;
  const point=g.getAttribute('position'),normal=g.getAttribute('normal');
  const v=new THREE.Vector3();
  const leaning=kind==='oak_edge_b';
  const spread=leaning?.24:.18;
  const drop=leaning?.166:.087;
  for(let i=0;i<point.count;i++){
    const x=point.getX(i), y=point.getY(i), z=point.getZ(i);
    if(y<=2.25)continue;
    const t=THREE.MathUtils.clamp((y-2.25)/3.9,0,1);
    const a=t*t*(3-2*t), da=6*t*(1-t)/3.9;
    const sx=1+spread*a,sz=1+.16*a;
    // A heavier sweep over the path. A thinner, level fork behind it.
    const arm=leaning?Math.max(0,x-.72):Math.abs(x);
    const sag=.81*arm*arm/(6+arm*arm);
    point.setXYZ(i,x*sx,y-drop*(y-2.25)-sag*a,z*sz);
    // Inverse transpose of the bend, retaining the original smooth normals.
    const slope=9.72*Math.sign(x)*arm/(6+arm*arm)**2;
    const ny=(normal.getY(i)-da*(x*spread*normal.getX(i)/sx+z*.16*normal.getZ(i)/sz))/
      (1-drop-da*sag+da*x*spread*slope*a/sx);
    v.set((normal.getX(i)+slope*a*ny)/sx,ny,normal.getZ(i)/sz).normalize();
    normal.setXYZ(i,v.x,v.y,v.z);
  }
  g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}

/** Only the visible trees should block an approach, even when a memory
 * interrupts the walk. Keep the shared array used by the encounter intact. */
export class GroveFootings {
  private readonly trunks:Obstacle[]=lastGrove().map(({x,z,scale})=>
    ({x,z,radius:.82*scale,height:12*scale,detour:true}));
  private present=false;
  show(obstacles:Obstacle[],on:boolean) {
    if(on===this.present)return;
    this.present=on;
    if(on)obstacles.push(...this.trunks);
    else for(const trunk of this.trunks){
      const index=obstacles.indexOf(trunk);
      if(index>=0)obstacles.splice(index,1);
    }
  }
}
