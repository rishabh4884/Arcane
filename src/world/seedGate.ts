import * as THREE from 'three';
import { gateSite, soilSurface } from './woodlandLayout.ts';
import type { Obstacle } from './forestSites.ts';

type Mask = { texture: THREE.DataTexture; span: number };
type Point = [number,number,number];
type Section = [station:number,halfWidth:number,halfDepth:number,light:number];
type Loop = [x:number,z:number,light:number][];
const {sin,cos,PI}=Math;
const smooth=THREE.MathUtils.smoothstep;
const spring=4.52;

export function gateFootings():Obstacle[]{
  const g=gateSite();
  return [-1,1].map(side=>({
    x:g.x+cos(g.yaw)*g.span*side, z:g.z-sin(g.yaw)*g.span*side,
    radius:1.04, height:spring+1.2,
  }));
}

// Cross the broad face with very little change in value. Give the narrow
// fillet its own return into a dark groove, then pick out the worn corner.
const cheek:Loop=[
  [1,0,.68],[1,.62,.74],[.96,.82,.89],[.79,.98,1.19],[.67,1.01,1.12],
  [.57,.966,.54],[.48,.965,.80],[-.12,.97,1.02],[-.56,.97,.96],
  [-.73,1,1.13],[-.89,.95,1.08],[-1,.72,.76],
];
const hewn:Loop=[...cheek,...cheek.map(([u,v,l]):Point=>[-u,-v,l])];
const almond:Loop=Array.from({length:12},(_,i)=>{
  const a=i*PI/6;
  return [cos(a),sin(a),.6+.5*Math.abs(sin(a))+.2*cos(2*a+.84)];
});

/** The Seed Gate stands on the old straight road, beyond the thieves' camp.
 * The shallow carving on the two faces is the same bud seen from either road.
 * Work in the mason's frame. Each row runs around a section of an actual stone. */
export function seedGate(material:THREE.Material,mask:Mask) {
  const g=gateSite(), ca=cos(g.yaw), sa=sin(g.yaw);
  const xyz:number[]=[], rgb:number[]=[], faces:number[]=[];
  const floor=(x:number,z:number)=>soilSurface(g.x+x*ca+z*sa,g.z-x*sa+z*ca)-g.y;
  function carve(loop:Loop,rows:Section[],hue:string,
                 point:(s:number,u:number,v:number)=>Point,wear=0){
    const dye=new THREE.Color(hue);
    const n=loop.length, first=xyz.length/3;
    for(let j=0;j<rows.length;j++){
      const [s,w,d,light]=rows[j], base=xyz.length/3;
      for(let i=0;i<n;i++){
        const [u,v,l]=loop[i];
        const [x,y,z]=point(s,u*w,v*d);
        const p=sin(3.15*x+1.26*y+3*z)+.5*sin(y*3.17-1.45*x);
        const cut=wear*smooth(.68,1,Math.abs(u))*smooth(.08,.88,p);
        xyz.push(x-w*u*cut*.05,y,z-d*v*cut*.062);
        const lift=l*light*(1+wear*.129*p-.25*cut);
        rgb.push(dye.r*lift,dye.g*lift,dye.b*lift);
        const a=base+i,b=base+(i+1)%n;
        if(j)faces.push(a-n,a,b-n,b-n,a,b);
        if(i>0&&i<n-1){
          if(!j)faces.push(first,a,b);
          if(j===rows.length-1)faces.push(base,b,a);
        }
      }
    }
  }

  for(const side of [-1,1]){
    const x=g.span*side;
    const ground=floor(x,0);
    // Low steps spread into a shoe well below the sloping soil. Both
    // spring stones share one level even where the ground falls away.
    const pillar=(h:number,u:number,v:number):Point=>
      [x+u+side*.038*sin(h*1.74),h,v+.038*sin(1.12*h+side)];
    carve(hewn,[
      [ground-.63,1.04,.98,.28],[ground+.1,1.03,.97,.45],
      [ground+.36,.95,.90,.82],[ground+.41,.93,.89,.92],
      [ground+.62,.79,.77,1.36],[ground+.73,.77,.74,.76],[ground+.74,.73,.71,.53],
    ],'#665e51',pillar,1);
    const join=side<0?2.08:2.77;
    for(const [low,high] of [[ground+.70,join],[join,3.83]]){
      const w=low===join?.64:.70;
      carve(hewn,[
        [low,w-.055,.58,.47],[low+.052,w,.69,1],[low+.19,w-.014,.68,.98],
        [(low+high)*.5,.63,.671,1.11],[high-.18,.65,.682,.85],
        [high-.055,.66,.69,.79],[high,.59,.64,.49],
      ],low===join?'#797269':'#69695d',pillar,.85);
    }
    carve(hewn,[
      [3.8,.60,.63,.44],[3.9,.76,.73,.84],[3.99,.77,.74,1.16],
      [4.04,.69,.67,.59],[4.26,.91,.86,.73],[4.38,.94,.89,1.28],
      [spring,.85,.82,1.05],
    ],'#857866',pillar,.8);
    // A pair of leaves cut into the capital. Their curved ribs continue
    // down onto the pier, one of them broken before it reaches its mate.
    for(const face of [-1,1]){
      for(const flank of [-1,1]){
        const length=flank*side*face<0?1.08:1.65;
        carve(almond,[
          [0,.014,.025,.75],[.31,.064,.063,.93],[.58,.183,.12,.88],
          [.86,.238,.117,1.13],[1,.15,.106,.49],
        ],'#4c4a41',(s,u,v)=>pillar(3.82-(1-s)*length,
          u+flank*(.038+.25*s*s),face*.642+v));
        carve(almond,[
          [0,.01,.013,.54],[.34,.035,.035,.8],[.71,.061,.041,1.29],[1,.015,.026,.87],
        ],'#a08a64',(s,u,v)=>pillar(3.82-(1-s)*length*.69,
          u+flank*(.073+.219*s*s),face*(.703+.046*sin(s*2.42))+v));
      }
    }
    // The lower beds split along the joint. Several flakes still run
    // under the weight of the pier. Set each in its own patch of earth.
    for(const [offset,z,h,r] of [[.79,.43,.50,.53],[-.68,.71,.27,.43],[.74,-.76,.37,.38],
      [.99,.87,.15,.21],[-.85,-.64,.19,.36]]){
      const u=x+side*offset,bank=floor(u,z),fall=side*offset;
      carve(hewn,[[-.41,r,r*.81,.31],[0,r,r*.82,.67],[.62,r*.78,r*.69,.78],
        [.84,r*.73,r*.60,1.31],[1,r*.36,r*.26,.9]],'#5b5b46',
        (s,p,q)=>[u+p-s*fall*.17,bank+h*s-.23*fall*p,z+q-s*z*.20],.8);
    }
  }

  // Tapered voussoirs share radial joints. The outer lip sweeps up to
  // a small point above the seed, the intrados stays round underneath.
  const sweep=(a:number,u:number,v:number):Point=>{
    const r=g.span-u, crest=cos(a)**8;
    return [r*sin(a),spring+r*cos(a)+crest*(.48-.32*u),v];
  };
  const step=PI/13;
  for(let j=-6;j<=6;j++){
    const a=step*j,d=.68+.054*sin(j*2.43),w=.64+.052*cos(j*3.81);
    const key=j===0;
    carve(hewn,[
      [a-step*.504,w*.89,d*.90,.5],
      [a-step*.46,w,d,.94],
      [a-step*.21,w,d,1.02],
      [a,w,d,1.10],
      [a+step*.23,w,d,1.06],
      [a+step*.46,w,d,.96],
      [a+step*.504,w*.90,d*.91,.48],
    ],key?'#978568':j%3===1?'#676562':'#7a7369',
      (t,u,v)=>sweep(t,key?u*1.36-.06:u,key?v*1.32:v),key?.28:.89);
  }
  // A continuous lower moulding carries the eye through the joints. The
  // carved bud swells over the central block and is worn smooth on the tip.
  const bead:Section[]=Array.from({length:53},(_,i)=>[
    (i-26)*PI/52,.112,.59,.85+.21*cos(i*.49),
  ]);
  carve(hewn,bead,'#71624f',(a,u,v)=>sweep(a,u+.63,v),.2);
  const bud=spring+g.span+.48;
  for(const face of [-1,1]){
    const seed=(h:number,x:number,z:number):Point=>[x,bud+h,z+face*.91];
    carve(almond,[[-.68,.03,.06,.3],[-.46,.29,.17,.5],[-.16,.43,.2,.87],
      [.2,.35,.17,1],[.58,.16,.14,.89],[.89,.01,.048,.6]],'#453e37',seed);
    carve(almond,[[-.46,.04,.058,.55],[-.24,.23,.152,.86],[.01,.24,.16,1],
      [.25,.13,.13,1.29],[.53,.016,.041,1.38]],'#bb8945',
      (h,u,v)=>seed(h,u+.059*sin(4*h),v+face*.147));
  }

  // Small clumps follow the wetter shoulder. Draped fronds break up only
  // one edge of the arc at a time, leaving a clear view through the opening.
  for(const [axis,length,depth] of [[-.88,.59,.11],[-.32,.35,-.1],[1.21,.31,-.16]]){
    const rows:Section[]=[];
    for(let j=0;j<=28;j++){
      const u=j/14-1, swell=Math.sqrt(Math.max(.001,1-u*u))*(.94+.09*sin(j*.84)+.05*cos(j*1.66));
      rows.push([axis+length*u,.30*swell,.73*swell,.79+.23*swell]);
    }
    carve(almond,rows,'#55603a',(a,u,v)=>sweep(a,u-.59,v+depth),.7);
    for(const side of [-1,1]){
      for(let i=0;i<6;i++){
        const a=axis+length*.71*sin(3.82*i+.28*side);
        const [x,y]=sweep(a,-.49,0);
        const drop=(.86+.68*cos(2.22*i+axis*4))*(axis<-.6?1.36:.67);
        const trail=(t:number,u:number,v:number):Point=>[
          x+u+.14*sin(4.6*t+i),y+drop*t,side*(.43-.47*sin(t*2.01)+depth*side)+v,
        ];
        carve(almond,[[-1,.012,.014,.62],[-.73,.063,.045,.83],[-.41,.086,.074,.72],
          [-.24,.138,.12,1],[.06,.14,.17,.84]],'#485032',trail);
        for(let k=0;k<5;k++){
          const [px,py,pz]=trail(-.29-k*.153,0,0),s=k%2?1:-1;
          const size=.36*(1-.105*k);
          carve(almond,[[-1,.008,.009,.66],[-.53,size*.38,.032,.96],
            [-.24,size*.41,.049,1.18],[0,.018,.018,.92]],'#75794c',
            (t,u,v)=>[px+u-s*t*size*.72,py+size*t,pz+v-side*t*.142]);
        }
      }
    }
  }

  // Ground contact belongs to the same channel as roots, stone and lamps.
  const {data,width}=mask.texture.image,unit=mask.span/width;
  for(const {x,z} of gateFootings()){
    const col=Math.floor(x/unit+width/2),row=Math.floor(z/unit+width/2);
    const range=Math.ceil(1.93/unit);
    for(let j=row-range;j<=row+range;j++)for(let i=col-range;i<=col+range;i++){
      if(j<0||i<0||j>=width||i>=width)continue;
      const dx=(i+.5-width/2)*unit-x,dz=(j+.5-width/2)*unit-z;
      const u=Math.abs(dx*ca-dz*sa),v=Math.abs(dz*ca+dx*sa);
      const d=Math.hypot(Math.max(0,u-.78),Math.max(0,v-.76));
      const k=(j*width+i)*4+3;
      data[k]=Math.max(data[k],Math.round(255*(1-smooth(.15,.83,d))));
    }
  }
  mask.texture.needsUpdate=true;
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  mesh.name='Painted gate';
  mesh.rotation.y=g.yaw;
  mesh.position.set(g.x,g.y,g.z);
  return mesh;
}
