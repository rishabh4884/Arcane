import { CubicBezierCurve, CurvePath, Vector2 } from 'three';
import { forestLayout, stoneSites } from './forestSites.ts';

// The map and both first-person modes use the same measured footpath.
export const TRAIL_STATIONS = 48;
export const TRAIL_SCALE = 0.92;
// The outer trail skirts the market ridge, crosses the fen and doubles back inside
// the birches. Arc-length sampling keeps checkpoints apart on long, straight reaches.
const trailBends = [[11,87],[7,68],[13,54],[10,39],[19,19],[37,13],[55,16],[76,9],[90,24],[87,44],[93,62],[79,82],[63,89],[38,85],[25,73],[29,60],[23,46],[31,30],[48,29],[64,24],[76,37],[72,53],[77,65],[63,73],[45,69],[38,57],[41,43],[55,39],[64,49],[58,59],[50,54]];
const trailSamples: Array<[number,number,number]> = [];
const samplesPerBend = 16;
let trailLength = 0;
for(let i=0;i<trailBends.length-1;i++){
  const a=trailBends[Math.max(0,i-1)], b=trailBends[i], c=trailBends[i+1], d=trailBends[Math.min(i+2,trailBends.length-1)];
  for(let j=0;j<=samplesPerBend;j++){
    if(i && !j) continue;
    const t=j/samplesPerBend;
    const at=(k:number)=>0.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t);
    const x=at(0), z=at(1), last=trailSamples.at(-1);
    if(last) trailLength+=Math.hypot(x-last[0],z-last[1]);
    trailSamples.push([x,z,trailLength]);
  }
}
// Relax the sampled centreline around the same trunks, stones and pond used by collision.
const trees = forestLayout();
const blockers = [...trees, ...stoneSites(trees).map(r => ({x:r.x,z:r.z,radius:r.scale[0]})),
  {x:25,z:-15,radius:8}];
const original = trailSamples.map(([x,z]) => [x,z]);
for (let pass=0; pass<90; pass++) {
  for (let i=0; i<trailSamples.length; i++) {
    const point=trailSamples[i], left=trailSamples[Math.max(0,i-1)], right=trailSamples[Math.min(i+1,trailSamples.length-1)];
    for (const axis of [0,1]) point[axis] += ((left[axis]+right[axis])*0.5-point[axis])*0.52+(original[i][axis]-point[axis])*0.027;
    for (const o of blockers) {
      const dx=(point[0]-50)*TRAIL_SCALE-o.x, dz=(point[1]-50)*TRAIL_SCALE-o.z;
      const d=Math.hypot(dx,dz), gap=o.radius+1.45-d;
      if (gap>0 && d>0) { point[0]+=dx/d*gap/TRAIL_SCALE; point[1]+=dz/d*gap/TRAIL_SCALE; }
    }
  }
}
trailLength=0;
for (let i=0;i<trailSamples.length;i++) {
  const p=trailSamples[i], prev=trailSamples[Math.max(0,i-1)];
  p[2]=trailLength+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);
}
// Tie authored bends to the existing stations and approach tangents. Changing
// a few metres of tread mustn't move the next village around the map.
function layBend(first:number,last:number,draw:(a:Vector2,b:Vector2,approach:Vector2,departure:Vector2)=>CurvePath<Vector2>) {
  const worldPoint=(i:number)=>new Vector2(
    (trailSamples[i][0]-50)*TRAIL_SCALE,(trailSamples[i][1]-50)*TRAIL_SCALE);
  const a=worldPoint(first), b=worldPoint(last);
  const approach=a.clone().sub(worldPoint(first-1)).normalize();
  const departure=worldPoint(last+1).sub(b).normalize();
  const line=draw(a,b,approach,departure);
  const start=trailSamples[first][2], span=trailSamples[last][2]-start;
  const steps=Math.ceil(line.getLength()/.30);
  const tread:Array<[number,number,number]>=[];
  for(let i=1;i<steps;i++){
    const t=i/steps, p=line.getPoint(t);
    tread.push([50+p.x/TRAIL_SCALE,50+p.y/TRAIL_SCALE,start+t*span]);
  }
  trailSamples.splice(first+1,last-first-1,...tread);
}
layBend(14*samplesPerBend,16*samplesPerBend,(a,b,approach,departure)=>{
  const shoulder=new Vector2(-26.55,11.5), opening=new Vector2(-20.05,1.4);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,3.2),new Vector2(-26.55,14.5),shoulder));
  line.add(new CubicBezierCurve(shoulder,new Vector2(-26.55,8.3),new Vector2(-20.05,6.2),opening));
  line.add(new CubicBezierCurve(opening,new Vector2(-20.05,-1.0),b.clone().addScaledVector(departure,-2.5),b));
  return line;
});

const stationAt=(id:number)=>trailSamples.findIndex(point=>point[2]>=trailLength*(id-1)/(TRAIL_STATIONS-1));
// Walk the cool side of the mulberry hollow. From the upper lip the fork
// frames the Matron on the right without hiding her hands or the pot.
layBend(stationAt(10.16),stationAt(12.1),(a,b,approach,departure)=>{
  const hollow=new Vector2(8.84,-35.48);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,2.25),new Vector2(6.12,-34.9),hollow));
  line.add(new CubicBezierCurve(hollow,new Vector2(11.56,-36.06),b.clone().addScaledVector(departure,-2.62),b));
  return line;
});

// Walk around the southern dripline of the two Heartwood oaks. Threading
// between their buttresses put Grael's silhouette behind the nearer trunk.
layBend(stationAt(21.04),stationAt(23.62),(a,b,approach,departure)=>{
  const opening=new Vector2(12.5,40.9);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,3.2),new Vector2(16.5,40.9),opening));
  line.add(new CubicBezierCurve(opening,new Vector2(6.0,40.9),b.clone().addScaledVector(departure,-3.2),b));
  return line;
});

// The three moss stones pinch the line against the old oak. Turn at the
// upper bank, pass the cluster on the west and come back between the boles.
layBend(stationAt(40.06),stationAt(42.76),(a,b,approach,departure)=>{
  const bank=new Vector2(-15.92,12.15);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,8.7),new Vector2(-15.92,17.19),bank));
  line.add(new CubicBezierCurve(bank,new Vector2(-15.92,7.85),b.clone().addScaledVector(departure,-5.76),b));
  return line;
});

// Leave the Herald's perch on its old bearing. On the return to the middle
// of the wood, walk along the lit lip of the hollow below the copper lamp.
layBend(stationAt(43.35),stationAt(45.33),(a,b,approach,departure)=>{
  const edge=new Vector2(-3.35,-6.17);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,3.13),new Vector2(-6.4,-5.43),edge));
  line.add(new CubicBezierCurve(edge,new Vector2(-.30,-6.91),b.clone().addScaledVector(departure,-3.78),b));
  return line;
});

export function trailPoint(progress:number):[number,number] {
  const distance=Math.max(0,Math.min(1,progress))*trailLength;
  let lo=0,hi=trailSamples.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(trailSamples[mid][2]<distance)lo=mid;else hi=mid;}
  const a=trailSamples[lo],b=trailSamples[hi],u=(distance-a[2])/(b[2]-a[2]);
  return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
}

export function trailFrame(progress:number) {
  const [mx,mz]=trailPoint(progress);
  const [ax,az]=trailPoint(progress-0.002), [bx,bz]=trailPoint(progress+0.002);
  const x=(mx-50)*TRAIL_SCALE, z=(mz-50)*TRAIL_SCALE;
  return {x,z,heading:Math.atan2(bx-ax,az-bz)};
}
