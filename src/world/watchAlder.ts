import * as THREE from 'three';
import type { Paint } from './landmarkArt.ts';
import type { V3 } from './rig/Body.ts';

type Ground = (x:number,z:number)=>number;
type Station = [...V3, number];
const { sin, cos, exp, PI } = Math;
const { lerp, smoothstep } = THREE.MathUtils;
const V = THREE.Vector3;
const swell = (x:number) => exp(-x*x);
const arc = (a:number) => 2*sin(a*.5);

// A single skin runs up the bole and around the saddle, like the web
// between finger and thumb. Cut a window in the stem and turn its edge
// into the first complete ring of the arm. There is no buried tube.
const stemSides=72, lo=31, hi=43, fromI=19, toI=37, saddleRow=12;
const armSides=2*(toI-fromI+hi-lo);
function fork(stem:THREE.BufferGeometry,arm:THREE.BufferGeometry){
  const stemSize=stem.getAttribute('position').count;
  const xyz=[...stem.getAttribute('position').array,...arm.getAttribute('position').array];
  const cols=[...stem.getAttribute('color').array,...arm.getAttribute('color').array];
  const faces=Array.from(stem.getIndex()!.array);
  for(const i of arm.getIndex()!.array)faces.push(stemSize+i);
  const point=(i:number)=>new V().fromArray(xyz,3*i);
  const paint=(i:number)=>new THREE.Color().fromArray(cols,3*i);
  const bole=(i:number,j:number)=>i+j*stemSides;
  const seat=(i:number)=>stemSize+saddleRow*armSides+i%armSides;

  // Ease the square corners into an oval, pulling a little of the
  // surrounding bark towards the fork. Keep the trunk's flutes intact.
  const pos=stem.getAttribute('position');
  for(let j=lo-3;j<=hi+3;j++)for(let i=fromI-6;i<=toI+6;i++){
    const u=(2*i-fromI-toI)/(toI-fromI),v=(2*j-lo-hi)/(hi-lo);
    const weight=1-smoothstep(Math.max(Math.abs(u),Math.abs(v)),1,1.59);
    const a=i-1.95*u*v*v*weight, b=j-1.38*v*u*u*weight;
    const x=Math.floor(a),y=Math.floor(b);
    const sample=(s:number,t:number)=>new V().fromBufferAttribute(pos,bole(s,t));
    const line=(t:number)=>sample(x,t).lerp(sample(x+1,t),a-x);
    line(y).lerp(line(y+1),b-y).toArray(xyz,bole(i,j)*3);
  }
  const edge:number[]=[];
  for(let i=fromI;i<toI;i++)edge.push(bole(i,lo));
  for(let j=lo;j<hi;j++)edge.push(bole(toI,j));
  for(let i=toI;i>fromI;i--)edge.push(bole(i,hi));
  for(let j=hi;j>lo;j--)edge.push(bole(fromI,j));

  const shadow=new THREE.Color('#241c24'), gold=new THREE.Color('#996443');
  const fresh=new THREE.Color('#a97549');
  const rings=12;
  const sweep:number[][]=[edge,...Array.from({length:rings},()=>[] as number[])];
  const hub=point(bole((fromI+toI)/2,(lo+hi)/2));
  const centre=new V();
  for(let i=0;i<armSides;i++)centre.add(point(seat(i)));
  centre.divideScalar(armSides);
  for(const [i,idx] of edge.entries()){
    // The bottom of the branch takes the load. The upper surface curls
    // back into a narrow crotch before rising again towards the seat.
    const end=seat(i+(toI-fromI)/2);
    sweep[rings].push(end);
    const a=point(idx),b=point(end);
    const entry=point(end+armSides).sub(b).normalize();
    const outward=b.clone().sub(centre).normalize();
    const distance=a.distanceTo(b);
    const upper=smoothstep(outward.y,.13,.83), keel=smoothstep(-outward.y,.12,.8);
    const ca=a.clone().lerp(hub,.24+.20*upper+.18*keel);
    const cb=b.clone().addScaledVector(entry,-distance*(.31+.14*keel));
    const curve=new THREE.CubicBezierCurve3(a,ca,cb,b);
    const from=paint(idx),to=paint(end);
    for(let j=1;j<rings;j++){
      const t=j/rings,w=sin(PI*t);
      const lip=swell((outward.y-.56+.39*t)/.27)*w*w;
      const throat=swell((t-.43)/.19)*upper*w;
      // A short split where the weight of the bough pulled on the scar.
      // Its shaded lip and the sliver of exposed wood follow the same
      // turn of the grain as the relief, fading before the saddle.
      const grain=arc(2*PI*i/armSides+.59-.68*t+.058*sin(PI*2*t));
      const crease=swell(grain/(.064+.092*t))*w*w;
      const peel=swell((grain-.18)/(.125-.074*t))*swell((t-.46)/.23)*w;
      const bulge=w*w*(.043+.031*keel)+.047*lip-.064*throat-.021*crease+.019*peel;
      const p=curve.getPoint(t).addScaledVector(outward,bulge);
      sweep[j].push(xyz.length/3);
      p.toArray(xyz,xyz.length);
      from.clone().lerp(to,t).lerp(gold,.17*lip).lerp(shadow,.76*throat+.24*w*keel)
        .lerp(shadow,.63*crease).lerp(fresh,.34*peel)
        .multiplyScalar(1-.36*throat).toArray(cols,cols.length);
    }
  }
  for(let j=1;j<=rings;j++)for(let i=0;i<armSides;i++){
    const next=(i+1)%armSides;
    const a=sweep[j-1][i],b=sweep[j-1][next],c=sweep[j][i],d=sweep[j][next];
    faces.push(a,c,d,d,b,a);
  }
  return sculpt(xyz,cols,faces);
}

function sculpt(xyz:number[], colours:number[], faces:number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

// Each fan grows out of the lip of the same old lightning strike. The
// margin rolls under itself. Only that turn gets the thin cream wash.
function shelf(paint:Paint, foot:THREE.Vector3, bearing:number, size:number, tilt:number) {
  const xyz:number[]=[], col:number[]=[], faces:number[]=[];
  const fan=18;
  const layers:[number,number,string][]=[
    [0,.10,'#624331'],[.49,.24,'#966344'],[.81,.14,'#b3814c'],
    [.92,.095,'#99613e'],[1,.065,'#e3bd80'],[1,.009,'#c8a76d'],
    [.91,-.093,'#926749'],[.47,-.235,'#6a4737'],[0,-.32,'#412d2a'],
  ];
  for(const [k,[r,h,pigment]] of layers.entries()) {
    const tint = new THREE.Color(pigment);
    for(let i=0;i<=fan;i++) {
      const a=2*i/fan-1, wave=.05*sin(12*a+size*40)+.055*cos(6*a);
      const d=r*(1+wave-.21*a*a);
      const u=size*(.12+.96*d)*a, v=size*(d*(1-.63*a*a)-.34);
      xyz.push(foot.x+cos(bearing)*v-sin(bearing)*u, foot.y+size*(h+r*(wave+.12*a*a))+tilt*u,
        foot.z+sin(bearing)*v+cos(bearing)*u);
      tint.clone().multiplyScalar(.76+.23*r+.7*wave).toArray(col,col.length);
      if(i && k) {
        const j=xyz.length/3-1, b=j-fan-1;
        faces.push(b-1,b,j, b-1,j,j-1);
      }
    }
  }
  // Close the two scalloped side profiles back into the bark.
  for(const side of [0,fan]){
    for(let j=1;j<layers.length-1;j++){
      const p=side+j*(fan+1);
      if(side)faces.push(side,p,p+fan+1);
      else faces.push(side,p+fan+1,p);
    }
  }
  paint.painted(sculpt(xyz,col,faces));
}

/** The same alder carries the living Herald in two different parts of
 * the wood. Its roots drape onto each bank, the seat stays in actor space. */
export function watchAlder(paint:Paint, ground:Ground, datum:number, prints:number[][]) {
  const bark=new THREE.Color('#483633'), ash=new THREE.Color('#6f5442'), amber=new THREE.Color('#ad7750');
  const valley=new THREE.Color('#271f25'), worn=new THREE.Color('#997752'), foot=new THREE.Color('#41432e');
  const tint=new THREE.Color();
  // Root bearing, length, angular breadth and amount of curl with height.
  // The inside of the long left heel shelters the fruiting shelf.
  const heels=[[.22,1.29,.36,-.29],[1.14,.85,.30,.29],[2.28,1.49,.31,-.51],
    [3.03,.64,.25,.26],[4.36,.84,.34,-.36],[5.49,1.04,.26,.53]];
  function branch(rows:Station[],kind:'bole'|'seat'|'spur') {
    const trunk=kind==='bole', seat=kind==='seat';
    const sides=trunk?stemSides:seat?armSides:14;
    const path=new THREE.CatmullRomCurve3(rows.map(([x,y,z])=>new V(x,y+datum,z)));
    const points:number[]=[],colours:number[]=[],indices:number[]=[],print:number[]=[];
    const steps=(rows.length-1)*5;
    const right=new V(1,0,0),back=new V(0,0,1),up=new V(0,1,0);
    const q=new THREE.Quaternion(),p=new V(),out=new V();
    for(let j=0;j<=steps;j++){
      const t=j/steps, v=t*(rows.length-1), k=Math.min(Math.floor(v),rows.length-2);
      const centre=path.getPoint(t), h=centre.y-datum;
      const radius=lerp(rows[k][3],rows[k+1][3],v-k);
      const tangent=path.getTangent(t);
      if(trunk) tangent.lerp(new V(0,1,0),1-smoothstep(h,.35,2.6)).normalize();
      q.setFromUnitVectors(up,tangent);
      right.applyQuaternion(q);back.applyQuaternion(q);up.copy(tangent);
      const low=trunk?1-smoothstep(h,.05,2.48):0;
      const turn=trunk?.32*sin(.88*h)+.046*h:.24*sin(5*t);
      for(let i=0;i<sides;i++){
        const a=2*PI*i/sides;
        let root=0, pocket=0, peak=0;
        if(low>0) for(const [b,length,w,sweep] of heels){
          const d=arc(a-b-sweep*smoothstep(h,.01,2.18))/w;
          const ridge=swell(d);
          peak+=ridge;root+=ridge*length;
          pocket+=swell((Math.abs(d)-1.23)*2.34);
        }
        // The trunk turns towards the crook. A dark sliver of cambium
        // widens under the rolled edge of the scar, then dies in the fork.
        const theta=a+turn*(1-low);
        const split=arc(theta-1.86-.29*sin(h*.79)-.32*smoothstep(h,4,6.2));
        const width=.13+.28*swell((h-2.73)/1.05)+.16*swell((h-6.82)/1.53);
        const scar=trunk?smoothstep(h,1.19,2.08)*(1-smoothstep(h,5.72,6.42-split*.27)):0;
        const cut=scar*(1-smoothstep(Math.abs(split)/width,.57,1.06));
        const roll=scar*swell((Math.abs(split)/width-1.08)/.275);
        const ridge=cos(3*a+.54*turn)+.51*sin(5*a+turn+.24*h);
        const lip=smoothstep(ridge,.56,1.43), seam=swell((ridge+1.07)/.26);
        // A ridge peels off the main stem under the laden bough. The
        // growth rings split around its elbow and rejoin above the fork.
        const shoulder=arc(theta-2.37+.43*sin(.90*h))*1.66;
        const ring=Math.hypot(shoulder,(h-5.89)/.96);
        const raised=trunk?swell((ring-1.04)/.22):0;
        const notch=trunk?swell((ring-.79)/.13):0;
        const flare=low*(root*(.12+.62*exp(-2.85*Math.max(0,h))+.31*swell((h-.12)/.165))+.055*peak);
        const r=radius*(1+(trunk?.084:.056)*ridge+.16*raised+.16*roll-.17*cut-.053*seam)+flare;
        out.copy(right).multiplyScalar(cos(theta)).addScaledVector(back,sin(theta));
        p.copy(centre).addScaledVector(out,r);
        if(low>0){
          const lift=.084*root*swell((h-.35)/.26)-.093*pocket*swell(h/.22);
          p.y=lerp(ground(p.x,p.z)+h+lift,p.y,smoothstep(h,.41,2.48));
        }
        if(trunk && j===5)print.push(p.x,p.z);
        if(seat) {
          // The folded skirt rests on the worn, nearly level saddle. Draw
          // out the keel below the knee instead of flattening the entire arm.
          const top=.21/radius;
          const flat=lerp(.91,top,swell((v-3)/.65));
          p.y=centre.y+out.y*radius*(out.y>0?flat:1.07+.06*ridge);
        }
        points.push(p.x,p.y,p.z);
        // Warm, broken strokes along a twist and two short cold planes on
        // the back of the tree. The widths change with the turn of the wood.
        const edge=cos(a*3.0+.86*turn-.72)+.22*sin(h*2.48+a);
        const light=smoothstep(edge,.84,1.01)*swell((h-3.68)/2.99);
        const sap=smoothstep(edge,.57,.75)*(1-smoothstep(edge,.78,.94));
        const tip=trunk?smoothstep(h,6.58,7.48):t;
        const seamLight=sin(a*4+1.63*turn-.26*h);
        const flake=smoothstep(seamLight,.61,.92)*smoothstep(cos(h*3.41+a),-.54,.51);
        const collar=seat?.45*swell((v-2.37)/.95)*smoothstep(-out.y,.1,.72):0;
        const wear=seat?smoothstep(out.y,.60,.97)*(.22+.34*swell((v-3)/.72)):0;
        tint.copy(bark).lerp(ash,.15+.48*lip)
          .lerp(valley,.36*seam+.28*smoothstep(-ridge,.24,1.45))
          .lerp(amber,.70*roll+.28*lip+.28*raised).lerp(valley,cut*.77+collar+.18*notch)
          .lerp(worn,seat?wear:.12*t*t)
          .lerp(amber,.22*light+.08*sap+.11*flake*tip)
          .lerp(valley,.35*smoothstep(-edge,.56,.84)+.35*notch)
          .lerp(foot,low*(.32+.28*peak+.14*ridge))
          .multiplyScalar((1-low*(.61-.24*peak+.20*pocket))*(1-.22*seam-.23*cut));
        tint.toArray(colours,colours.length);
        if(j && !(trunk && j>lo && j<=hi && i>=fromI && i<toI) && !(seat && j<=saddleRow)){
          const p=j*sides+i,n=j*sides+(i+1)%sides;
          indices.push(p-sides,p,n,n,n-sides,p-sides);
        }
      }
    }
    // Cap the wind-shorn twigs. No hollow ends in an upward view.
    const tip=steps*sides;
    for(let i=1;i<sides-1;i++)indices.push(tip,tip+i+1,tip+i);
    if(trunk) {
      prints.push(print);
      // Select points on actual rings of bark. The three overlapping
      // shelves nest below the tall scar and a young pair grows across it.
      for(const [j,i,size,tilt] of [[18,21,.32,.12],[17,16,.25,-.14],[19,24,.22,.06],
        [23,18,.19,-.24],[24,16,.135,.15],[13,29,.19,-.12],[12,30,.13,-.19]]){
        const p=new V().fromArray(points,3*(sides*j+i));
        const c=path.getPoint(j/steps);
        shelf(paint,p,Math.atan2(p.z-c.z,p.x-c.x),size,tilt);
      }
    }
    const wood=sculpt(points,colours,indices);
    // Lay broken wedges of colour along particular flutes. The angle is
    // measured around the branch and width in rings of the sculpt. Pick up
    // the light on one side only, then leave the grain quiet to the next turn.
    function stroke(colour:string, stops:Station[]) {
      const target=new THREE.Color(colour), rgb=wood.getAttribute('color');
      for(let n=1;n<stops.length;n++){
        const [j0,a0,w0,k0]=stops[n-1], [j1,a1,w1,k1]=stops[n];
        for(let j=j0;j<j1;j++){
          const u=(j-j0)/(j1-j0), a=lerp(a0,a1,u), w=lerp(w0,w1,u);
          for(let i=Math.ceil(a-w);i<=Math.floor(a+w);i++){
            const idx=j*sides+(i+sides)%sides;
            const load=lerp(k0,k1,u)*smoothstep(w-Math.abs(a-i),0,1.06);
            tint.fromBufferAttribute(rgb,idx).lerp(target,load);
            rgb.setXYZ(idx,tint.r,tint.g,tint.b);
          }
        }
      }
    }
    if(trunk){
      stroke('#b28657',[[11,24,0,0],[16,21,1.5,.41],[19,21,1,.51],[21,20,0,0]]);
      stroke('#bd955f',[[21,16,0,0],[23,17,1.5,.52],[26,18,1.1,.35],[29,19,0,0]]);
      stroke('#211c25',[[13,28,0,0],[23,26,2,.74],[29,27,3,.66],[34,28,2,.82],[39,31,0,0]]);
      stroke('#916342',[[26,19,0,0],[30,22,2.6,.49],[33,22,2,.4],[37,27,1,.65],[39,28,0,0]]);
      stroke('#b1946e',[[37,16,0,0],[42,13,2,.26],[44,12,1,.35],[47,11,0,0]]);
      stroke('#33262a',[[41,22,0,0],[46,24,3,.71],[55,22,1.7,.57],[61,23,0,0]]);
      stroke('#665232',[[4,15,0,0],[7,15,3,.51],[13,16,0,0]]);
    }else if(seat){
      stroke('#261e27',[[10,16,0,0],[12,18,2.6,.61],[15,20,2.9,.77],[22,22,0,0]]);
      stroke('#866041',[[11,23,0,0],[13,24,1.9,.37],[16,26,0,0]]);
      stroke('#745440',[[11,7,0,0],[14,8,2.3,.39],[17,10,1.3,.26],[20,12,0,0]]);
    }
    return wood;
  }
  const stem=branch([[1.51,-.31,-11,.87],[1.51,.015,-11,.87],[1.5,.34,-11.03,.79],
    [1.36,.93,-11.09,.68],[1.22,1.84,-11.16,.59],[.89,3.31,-11.21,.5],
    [.96,4.73,-11.09,.54],[.92,5.55,-11,.58],[.91,6.23,-11.15,.46],
    [.79,7.14,-11.63,.34],[.9,8.44,-12.32,.28],[1.70,9.33,-12.56,.19],
    [2.74,10.01,-12.69,.107],[3.21,10.69,-12.56,.012]],'bole');
  const arm=branch([[1.01,4.64,-11.09,.23],[.83,5.51,-10.83,.452],[.27,6.14,-10.51,.397],
    [-.65,6.45,-10,.29],[-1.73,6.55,-10.13,.204],[-2.69,6.74,-10.42,.122],
    [-3.44,7.23,-10.33,.021]],'seat');
  paint.painted(fork(stem,arm));
  stem.dispose();arm.dispose();
  const spur=(rows:Station[])=>paint.painted(branch(rows,'spur'));
  spur([[.85,7.44,-11.9,.149],[1.22,8.15,-12.17,.16],[2.03,8.47,-12.16,.103],
    [2.54,8.92,-12.13,.042],[2.58,9.17,-12.16,.009]]);
  spur([[1.89,8.43,-12.18,.095],[2.65,8.58,-12.02,.047],[3.12,8.86,-12.08,.011]]);
  spur([[-1.52,6.5,-10.11,.154],[-1.95,6.91,-10.32,.121],[-2.26,7.55,-10.67,.065],
    [-2.81,7.83,-10.87,.009]]);
  spur([[-2.18,7.42,-10.61,.063],[-2.22,7.83,-10.69,.034],[-2.1,8.07,-10.78,.006]]);
}
