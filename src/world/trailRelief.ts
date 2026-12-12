import { openingBankWeight } from './openingBanks.ts';
import { trailFrame } from './trailRoute.ts';

// One survey for both the silhouette of the bank and the dry edge of its paint.
// Keep metres of actual travel, including on the hand-routed bends.
export const banks = (() => {
  const rows: {x:number,z:number,length:number,left:number,right:number}[] = [];
  let length = 0;
  for (let i = 0; i <= 960; i++) {
    const { x, z } = trailFrame(i / 960);
    const last = rows.at(-1);
    if (last) length += Math.hypot(x - last.x, z - last.z);
    const left = 1.36 + .37*Math.sin(length*.52) + .18*Math.sin(length*1.17+.6);
    const right = 1.24 + .31*Math.sin(length*.34+1.8) + .21*Math.cos(length*.92);
    rows.push({ x, z, length, left, right });
  }
  return rows;
})();

/** Visit a ribbon at the requested sampling pitch. Grid centres can be at
 * integer metres (terrain vertices) or half texels (the painted footprint). */
export function surveyBanks(size:number, pitch:number, origin:number, reach:number,
  sample:(index:number,x:number,z:number,distance:number,width:number,along:number,side:number)=>void) {
  const pixel=(v:number)=>Math.max(0, Math.min(size-1, Math.floor((v-origin)/pitch)));
  for (let i=1; i<banks.length; i++) {
    const a=banks[i-1], b=banks[i];
    const dx=b.x-a.x, dz=b.z-a.z, length=b.length-a.length;
    if (length<.0001) continue;
    const pad=Math.max(a.left,a.right,b.left,b.right)*reach+pitch;
    const endX=pixel(Math.max(a.x,b.x)+pad), endZ=pixel(Math.max(a.z,b.z)+pad);
    for (let j=pixel(Math.min(a.z,b.z)-pad); j<=endZ; j++) {
      for (let k=pixel(Math.min(a.x,b.x)-pad); k<=endX; k++) {
        const x=k*pitch+origin, z=j*pitch+origin, wx=x-a.x, wz=z-a.z;
        const t=Math.min(1,Math.max(0,(wx*dx+wz*dz)/(length*length)));
        const side=wz*dx-wx*dz<0?-1:1;
        const width=side<0?a.left+t*(b.left-a.left):a.right+t*(b.right-a.right);
        const distance=Math.hypot(wx-t*dx,wz-t*dz);
        if (distance<=width*reach) sample(j*size+k,x,z,distance,width,a.length+length*t,side);
      }
    }
  }
}

// Cross-section of a sunken lane. The outside bank swells beyond the
// compressed shoulder and eases back to the original hillside. Suppress
// double cuts where distant legs of the journey draw alongside one another.
const span=121, half=(span-1)/2;
const relief=new Float32Array(span*span);
const nearest=new Float32Array(span*span).fill(Infinity);
const fall=(x:number)=>Math.max(0,1-x*x)**2;
surveyBanks(span,1,-half,2.2,(index,x,z,distance,width,along,side)=>{
  if (nearest[index]<=distance) return;
  nearest[index]=distance;
  const cross=distance/width;
  const load=.5+.5*Math.sin(along*.19+side*1.3+Math.sin(along*.43));
  const depth=.078+.035*Math.sin(along*.31);
  const shoulder=(.035+.16*load)*fall((cross-1.32)/.88);
  // Leave the ceremonial floor and the separately sculpted oak pass intact.
  const weight=(1-openingBankWeight(x,z))*Math.min(1,Math.max(0,(Math.hypot(x,z+12)-9)/4));
  relief[index]=weight*(shoulder-depth*fall(cross/1.24));
});

/** Same diagonals as the visible mesh, including under feet and spell hits. */
export function trailRelief(x:number,z:number) {
  const u=x+half, v=z+half;
  if (u<0 || v<0 || u>=span-1 || v>=span-1) return 0;
  const ix=Math.floor(u), iz=Math.floor(v), i=iz*span+ix;
  const a=relief[i], b=relief[i+1], c=relief[i+span];
  const fx=u-ix, fz=v-iz;
  return fx+fz<=1?a+fx*(b-a)+fz*(c-a):b*(1-fz)+c*(1-fx)+relief[i+span+1]*(fx+fz-1);
}
