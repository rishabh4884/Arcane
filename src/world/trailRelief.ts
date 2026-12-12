import { cutFenBeds } from './fenBeds.ts';
import { shelfRise } from './clayShelves.ts';
import { stoneSites } from './forestSites.ts';
import { openingBankWeight } from './openingBanks.ts';
import { trailFrame, TRAIL_STATIONS } from './trailRoute.ts';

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

// Soil gathers along the bedding planes. A group of ledges raises one
// bank. Take the deepest deposit at each point so overlapping stones never
// build little cones, and let the worn lane cut back through it.
const scree=new Float32Array(span*span);
for(const {x,z,scale,rotation} of stoneSites()){
  const s=scale[0], reach=2.46*s, c=Math.cos(rotation[1]),d=Math.sin(rotation[1]);
  for(let j=Math.max(1,Math.ceil(z+half-reach));j<=Math.min(span-2,z+half+reach);j++){
    for(let i=Math.max(1,Math.ceil(x+half-reach));i<=Math.min(span-2,x+half+reach);i++){
      const dx=i-half-x,dz=j-half-z,k=j*span+i;
      const along=(c*dx-d*dz)/s,across=(d*dx+c*dz)/s;
      const weight=fall((along+.22)/2.18)*fall((across+.16)/1.65);
      const margin=Math.min(1,Math.max(0,nearest[k]-1));
      scree[k]=Math.max(scree[k],weight*margin*.133*s);
    }
  }
}
for(let k=0;k<relief.length;k++)relief[k]+=scree[k];

// Old turf banks run obliquely across the open ground. The player walks
// through breaks in the crests. Each ridge has a windward and a lee slope.
// Station, side, half length and width, skew from the path, rise in metres.
export const turfBanks=[
  [38.36,-3.7,4.1,1.8,.63,.28],[38.12,3.48,3.1,1.9,-.31,.28],
  [38.99,-5.7,5.3,2.25,-.46,.48],[39.36,-2.98,3.87,1.48,-.41,.30],
  [39.68,-6.4,4.76,2.03,.62,.47],[39.82,3.12,4.12,1.56,.22,.32],
  [40.21,-3.94,3.65,1.85,.48,.30],[40.52,5.6,5.7,2.17,-.54,.51],
  [40.71,2.59,2.93,1.42,.31,.19],[40.93,-4.46,3.56,2.19,-.27,.38],
  [47.24,2.85,2.74,1.42,.42,.16],[47.59,-3.66,3.69,1.72,.32,.28],
  [47.88,2.75,2.77,1.55,-.38,.18],
].map(([station,side,radius,width,skew,rise])=>{
  const f=trailFrame((station-1)/(TRAIL_STATIONS-1));
  const x=f.x+side*Math.cos(f.heading),z=f.z+side*Math.sin(f.heading);
  const a=f.heading-Math.PI*.5+skew;
  return {x,z,radius,width,rise,c:Math.cos(a),s:Math.sin(a)};
});
const turf=new Float32Array(span*span);
for(const {x,z,c,s,radius,width,rise} of turfBanks){
  for(let j=0;j<span;j++)for(let i=0;i<span;i++){
    const dx=i-half-x,dz=j-half-z,k=j*span+i;
    const long=(c*dx+s*dz)/radius;
    if(Math.abs(long)>1||nearest[k]<1.46)continue;
    const cross=(c*dz-s*dx)/width+.32*long*long;
    const fullness=fall(long)*fall(cross);
    const shoulder=Math.min(1,(nearest[k]-1.46)*.92);
    turf[k]=Math.max(turf[k],rise*fullness*shoulder);
  }
}
for(let k=0;k<relief.length;k++){
  relief[k]+=turf[k]+shelfRise(k%span-half,Math.floor(k/span)-half);
}
cutFenBeds((x,z,height)=>{
  const k=(z+half)*span+x+half;
  relief[k]+=height*Math.min(1,Math.max(0,nearest[k]-1.7));
});

/** Same diagonals as the visible mesh, including under feet and spell hits. */
function sample(field:Float32Array,x:number,z:number) {
  const u=x+half, v=z+half;
  if (u<0 || v<0 || u>=span-1 || v>=span-1) return 0;
  const ix=Math.floor(u), iz=Math.floor(v), i=iz*span+ix;
  const a=field[i], b=field[i+1], c=field[i+span];
  const fx=u-ix, fz=v-iz;
  return fx+fz<=1?a+fx*(b-a)+fz*(c-a):b*(1-fz)+c*(1-fx)+field[i+span+1]*(fx+fz-1);
}

export const trailRelief=(x:number,z:number)=>sample(relief,x,z);
export const stoneBankRise=(x:number,z:number)=>sample(scree,x,z);
export const turfRise=(x:number,z:number)=>sample(turf,x,z);
