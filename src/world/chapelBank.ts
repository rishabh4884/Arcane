import * as THREE from 'three';

// The near bank is inside the elbow of the Mirefen road. The dead ash
// stands downstream of the west wall, outside the spring of the arch.
export const chapelWater = 2.285;
export const chapelFrame = new THREE.Matrix4().makeRotationY(2.43)
  .scale(new THREE.Vector3(.79,.79,.79)).setPosition(32.28,chapelWater,10.34);
const local=chapelFrame.clone().invert();

/** Keep the tread's bulrush fans off the steps and out of the reflection.
 * Let the seed fall in the wet earth beside either end of the wall. */
export function chapelVerge(x:number,z:number) {
  const m=local.elements;
  const u=m[0]*x+m[8]*z+m[12], v=m[2]*x+m[10]*z+m[14];
  if (Math.abs(u)>5.25 || v< -1.56 || v>5.56 || (v>1.5 && Math.abs(u)>3.24)) return;
  const l=(u<0?-1:1)*(4.07+.36*Math.cos(v));
  const point=new THREE.Vector3(l,0,1.84+.38*Math.sin(u)+.44*Math.max(0,v)).applyMatrix4(chapelFrame);
  return point;
}

/** Cut a shallow backwater into the same one-metre grid the caster and
 * creatures walk on. Keep the high point of the bank above the black water. */
function bed(x:number,z:number) {
  const u=x-34.03, v=z-8.88;
  const a=(.76*u+.65*v+.23*Math.sin(1.3*v))/2.9;
  const b=(.76*v-.65*u+.20*Math.sin(u))/3.36;
  const r=Math.hypot(a,b);
  const cut=Math.max(0,1-r*r);
  const lip=Math.max(0,1-((r-1.11)/.38)**2);
  return -.52*cut*cut+.095*lip*lip;
}
const x0=28, z0=3, n=13;
const heights=Float32Array.from({length:n*n},(_,i)=>bed(x0+i%n,z0+Math.floor(i/n)));

export function chapelRelief(x:number,z:number):number {
  if (x<x0 || x>=x0+n-1 || z<z0 || z>=z0+n-1) return 0;
  const ix=Math.floor(x), iz=Math.floor(z), u=x-ix, v=z-iz;
  const k=(iz-z0)*n+ix-x0, a=heights[k], b=heights[k+1], c=heights[k+n];
  return u+v<=1?a+(b-a)*u+(c-a)*v:b*(1-v)+c*(1-u)+heights[k+n+1]*(u+v-1);
}

// The lower edges of the two piers and their broken returns. The archway
// remains open. Keep the collision layout paired with the standing stones.
export function chapelFootings(matrix:THREE.Matrix4) {
  return [[-2.13,0,.75,5.33],[2.13,0,.75,5.18],[-3.25,-.05,.64,2.4],
    [3.19,-.06,.62,1.32],[-4.21,-.10,.55,.75],[4.12,-.13,.56,.40]]
    .map(([x,z,radius,height])=>{
      const p=new THREE.Vector3(x,0,z).applyMatrix4(matrix);
      return {x:p.x,z:p.z,radius:radius*matrix.elements[5],height:height*matrix.elements[5],detour:true};
    });
}
