import { forestLayout, seededRandom } from './forestSites.ts';
import { treePlacements } from './woodlandLayout.ts';
import { lastGrove } from './lastGrove.ts';
import { stoneBeds } from './render/StoneBank.ts';
import { banks, turfBanks, turfRise } from './trailRelief.ts';
import { trailFrame, TRAIL_STATIONS } from './trailRoute.ts';
import type { FungalSite, Fungus } from './trailFungi.ts';

// The wood winds back through itself. A plant chosen for the inside of one
// bend can be in the middle of the next. Test both sides of every nearby
// tread and the actual spread of the trees instead of clipping to a camera.
function clearPockets(){
  const trunks=forestLayout();
  const stones=stoneBeds(trunks);
  const roots=[...treePlacements(trunks),...lastGrove()];
  return (x:number,z:number,r:number)=>{
    for(const b of banks){
      if(Math.abs(x-b.x)>2.6||Math.abs(z-b.z)>2.6)continue;
      const d2=(x-b.x)**2+(z-b.z)**2;
      if(d2<(.94*Math.max(b.left,b.right)+r)**2)return false;
    }
    for(const t of roots)if((x-t.x)**2+(z-t.z)**2<(t.scale*1.12+r)**2)return false;
    for(const b of stones)if((x-b.x)**2+(z-b.z)**2<(b.scale*.9+r)**2)return false;
    return true;
  };
}

/** A hart's-tongue nestles between roots. If its original angle puts
 * the fan out in the road, walk it around the same trunk to a clear
 * shoulder. Keep the litter and the plant together on that side. */
export function fernBank(allowed:(x:number,z:number)=>boolean){
  const clear=clearPockets();
  return (tree:{x:number,z:number,scale:number},bearing:number,span:number)=>{
    for(const radius of [span,1.67*tree.scale,2.18*tree.scale]){
      for(const turn of [0,.45,-.45,.83,-.83,1.31,-1.31,1.99,-1.99,2.66,-2.66,Math.PI]){
        const angle=bearing+turn,x=tree.x+radius*Math.cos(angle),z=tree.z+radius*Math.sin(angle);
        if(clear(x,z,.37)&&allowed(x,z))return {x,z,angle};
      }
    }
  };
}

/** Wood-rush takes hold in the gaps between the oak buttresses.
 * Bearings are in the local XZ section at the foot of the two models.
 * A positive Three.js yaw turns +X toward -Z. */
export function woodRushes(){
  const roots=[...treePlacements(),...lastGrove()];
  const gaps:Record<string,number[]>={
    oak_edge_a:[.86,1.80,2.82,3.84,4.81,6.08],
    oak_edge_b:[.78,2.06,3.37,4.48,5.87],
  };
  const clear=clearPockets(),plants=[];
  for(const tree of roots){
    const hollows=gaps[tree.kind];
    if(!hollows||Math.hypot(tree.x,tree.z)>54)continue;
    const random=seededRandom(Math.round(tree.x*3317+tree.z*9127)>>>0);
    const sides=[];
    for(const bearing of hollows){
      const a=bearing-tree.yaw, span=tree.scale*(1.37+.17*random());
      const x=tree.x+span*Math.cos(a), z=tree.z+span*Math.sin(a);
      if(!clear(x,z,.18))continue;
      // Prioritise the near shoulder while leaving open tongues of soil.
      let distance=7;
      for(const b of banks)distance=Math.min(distance,Math.hypot(x-b.x,z-b.z));
      if(distance>=7)continue;
      sides.push({x,z,a,score:distance+random()*1.4});
    }
    sides.sort((a,b)=>a.score-b.score);
    for(const [i,{x,z,a}] of sides.slice(0,random()<.38?2:1).entries()){
      const height=(i===0?.47:.26)*(.82+.37*random());
      plants.push({x,z,angle:a+(random()>.5?.70:-.70),height});
    }
  }
  // Water from the first hollow oak drains across the footway into
  // a second stand. Only a pair of young crowns grow on that low side.
  for(const tuft of [
    {x:-40.38,z:28.83,height:.45,angle:-.23},
    {x:-40.92,z:28.55,height:.24,angle:-1.03},
    // A low fan sweeps over the wet hollow below the watch. Its
    // younger shoots face uphill where the second shelf is breaking.
    {x:-13.30,z:3.22,height:.31,angle:-.17},
    {x:-8.86,z:-1.02,height:.42,angle:2.90},
    {x:-8.74,z:-.86,height:.21,angle:2.19},
    {x:-8.89,z:-1.51,height:.18,angle:-2.37},
    {x:-11.79,z:-1.90,height:.28,angle:.51},
    {x:-7.86,z:-3.30,height:.32,angle:1.54},
    {x:-7.47,z:-3.72,height:.13,angle:2.34},
  ]) if(clear(tuft.x,tuft.z,.18))plants.push(tuft);
  return plants;
}

/** Sweeps of bent grass share the crest of the raised soil. A few stay
 * upright and go to seed on the lee side. Leave breaks between patches. */
export function bentGrass(){
  const clear=clearPockets(),random=seededRandom(75321);
  const plants=[];
  for(const {x,z,c,s,radius,width} of turfBanks){
    const flow=.43+.33*Math.sin(.39*x-.25*z);
    for(let i=0;i<radius*11;i++){
      const u=random()*1.8-.9,v=(random()-.5)*1.16-.22*u*u;
      const along=u*radius,across=v*width;
      const px=x+along*c-across*s,pz=z+along*s+across*c;
      const h=turfRise(px,pz);
      if(h<.036||!clear(px,pz,.32))continue;
      const surge=.5+.5*Math.sin(along*2.7+.61*x+1.8*v);
      const height=(.12+.44*h)*(.58+.74*surge)*(.59+.84*random());
      plants.push({x:px,z:pz,height,angle:flow+.54*surge+.49*v+.46*random(),
        ears:v<-.09&&surge>.63&&random()<.43});
    }
  }
  return plants;
}

// World positions, bearing along the seam in the leaf mould, mature height,
// number of fruiting bodies. Group the high caps at a bend in the seam.
// Small new buttons trail away into cover instead of tracing the path.
type Drift=readonly [kind:Fungus,x:number,z:number,angle:number,height:number,count:number];
const drifts:Drift[]=[
  // Old roots and the gap under the glowworms.
  ['bonnet',5.8,35.9,.84,.22,9],['bonnet',4.6,35,-.7,.13,5],
  ['trumpet',-1.28,38.1,.21,.24,8],['bolete',-3.91,37.6,-.42,.16,4],
  ['bonnet',-7.46,31.9,1.4,.25,9],['bonnet',-9.46,30.4,-.32,.18,6],
  ['trumpet',-12.19,36.2,1.1,.28,10],['trumpet',-13.15,37.8,-.78,.17,4],
  // A broad fan of chestnuts to one side of the light. Keep the pool open.
  ['bolete',-17.55,29.2,-.7,.32,8],['bolete',-18.73,30.3,-.35,.17,5],
  ['bonnet',-15.46,25.82,.17,.26,9],['bonnet',-14.19,26.25,.52,.14,5],
  ['bolete',-20.36,25.63,-.23,.18,6],['bolete',-17.64,20.14,.98,.28,8],
  ['bolete',-16.39,19.1,1.76,.18,6],['bonnet',-25.57,19.4,-.58,.27,11],
  // The cold fire dies away. Broken trumpet rings flow round the storm oak.
  ['trumpet',-28.69,15.5,-.62,.17,7],['bonnet',-24.92,12.8,1.55,.18,5],
  ['bonnet',-19.1,12.8,.24,.23,9],['bonnet',-20.54,11.8,.77,.15,7],
  ['bolete',-26.38,7.5,-.83,.22,7],
  ['trumpet',-23.25,2.96,-.63,.33,12],['trumpet',-24.88,3.52,.14,.21,8],
  ['trumpet',-26.6,2.02,1.3,.16,5],['bonnet',-16.1,4.76,1.18,.23,7],
  // Let bare ground take over before the dark ribs of Antler Hall.
  ['bonnet',-24.98,-2.58,-.21,.18,6],['bolete',-21.5,-5.97,.87,.26,8],
  ['bolete',-25.55,-8.83,1.16,.26,7],['bolete',-27.05,-10.93,.12,.15,5],
  ['trumpet',-21.83,-10.95,-.41,.23,8],['bonnet',-18.87,-20.37,-.6,.22,8],
  ['bonnet',-17.67,-22.8,.2,.14,5],['trumpet',-14.83,-16.19,.25,.22,6],
  ['bolete',-7.4,-22.41,-.2,.23,7],['bolete',-5.55,-22.38,.1,.15,4],
  ['trumpet',-2.55,-16.98,.07,.17,6],['bonnet',3.08,-18.42,-.09,.18,8],
  ['bonnet',10.85,-25.93,1.38,.14,6],
];

export function fungalDrifts(ground:(x:number,z:number)=>number) {
  const clear=clearPockets(),occupied:{x:number;z:number;r:number}[]=[];
  return drifts.map(([kind,x,z,angle,high,count],i)=>{
    const random=seededRandom(1357+i*3359), along=Math.cos(angle),across=Math.sin(angle);
    const plants:FungalSite[]=[];
    const hem=kind==='bonnet'?.55:kind==='bolete'?.98:.9;
    for(let j=0;j<count;j++){
      const age=j===0?2:j<3?1:random()<.76?0:1;
      const height=high*(age===2?1:age===1?.60+.28*random():.26+.26*random());
      const width=height*(kind==='bonnet'?.57+.30*random():.75+.36*random());
      const r=width*hem;
      for(let attempt=0;attempt<13;attempt++){
        const t=(random()*2-1)*(j===0?.08:j<3?.44:1);
        const end=high*(kind==='bonnet'?3.12:4.23)*t;
        const bend=high*(t*t*1.47+random()*1.75-.9);
        const px=x+along*end-across*bend,pz=z+across*end+along*bend;
        if(!clear(px,pz,r))continue;
        if(occupied.some(o=>(px-o.x)**2+(pz-o.z)**2<((r+o.r)*.94)**2))continue;
        const turn=-angle-Math.atan2(bend,end)+random()*.58-.29;
        plants.push({kind,x:px,y:ground(px,pz),z:pz,turn,age,width,height});
        occupied.push({x:px,z:pz,r});
        break;
      }
    }
    return {plants,angle};
  }).filter(d=>d.plants.length>0);
}

/** Torn stands of old sedge. Cross the wind at the shoulder, lengthening
 * into broad leeward sweeps and falling nearly flat at the trampled edge. */
export function sedgeDrifts(){
  const clear=clearPockets(),random=seededRandom(45109);
  // Each start, signed offset, stem height and spread belongs to a sightline.
  const sweeps=[
    [33.86,3.6,.31,2.3],[34.28,-2.3,.32,1.5],[34.9,3.15,.46,2.1],
    [35.5,-3.65,.36,2.8],[36.04,2.65,.48,1.2],[36.42,-3.09,.61,2.6],
    [36.87,3.38,.35,1.8],[37.19,-2.63,.54,3.5],[37.96,4.33,.44,2.6],
    [38.31,-3.25,.49,2.8],[38.82,2.83,.37,1.6],[39.2,-2.94,.34,2.1],
    [39.69,3.63,.41,2.6],[40.34,-3.82,.31,3.1],[40.68,2.18,.25,1.8],
    [41.44,-3.01,.32,1.7],[41.85,3.64,.27,1.6],[42.28,3.26,.29,1.4],
    [42.79,-3.36,.39,2.05],[43.37,3.42,.32,1.8],[44.18,2.63,.28,2.68],
    [44.7,-3.25,.36,2.02],[45.22,2.71,.23,1.67],[45.71,-2.54,.27,2.51],
    [46.19,2.94,.3,1.63],[46.74,-3.43,.41,2.52],[47.27,3.19,.35,1.66],
    [47.63,-2.84,.25,1.86],
  ];
  const stands=[];
  for(const [station,offset,h,radius] of sweeps){
    const f=trailFrame((station-1)/(TRAIL_STATIONS-1));
    const cs=Math.cos(f.heading),sn=Math.sin(f.heading);
    const flow=.47+.55*Math.cos(f.x*.46+f.z*.27)+.19*random();
    for(let k=0;k<radius*6;k++){
      const u=random()*2-1, v=(random()-.5)*1.3;
      const bank=offset+v+.36*Math.sin(3.6*u+f.z*.6);
      const x=f.x+sn*u*radius+cs*bank,z=f.z-cs*u*radius+sn*bank;
      if(!clear(x,z,.22)||Math.hypot(x+12,z+11.3)<3.6)continue;
      const height=h*(1-u*u*.68)*(.57+.67*random());
      stands.push({x,z,height,angle:flow+.46*v+.29*u,ears:height>.25&&random()<.4});
    }
  }
  return stands;
}
