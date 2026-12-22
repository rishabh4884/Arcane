import * as THREE from 'three';
import { soilPaint, soilSurface } from './woodlandLayout.ts';
import { seededRandom } from './forestSites.ts';
import { banks } from './trailRelief.ts';
import { yardRadius } from './journeyFrame.ts';
import { chapelVerge } from './chapelBank.ts';

/** A buckled edge where the turf has been sheared away by passing feet.
 * X runs along the tear, Z from the bare clay up to the moss. Each end
 * turns down into the hill. Mesh, grass roots and the ink under it share
 * this section, including on the inside of a bend. */
export interface Lip {
  x:number; z:number; a:number; length:number; depth:number; bend:number;
  height:number; split:number; seed:number; kind:'oak'|'water'|'shade'|'oats';
}
export function vergePoint(l:Lip,t:number,v:number) {
  const body=Math.max(0,1-t*t);
  const long=l.length*(t+v*.085*body);
  const sweep=l.bend*(t*t-.35)+.22*Math.sin(4*t+l.seed)+.068*Math.sin(10*t-l.seed);
  const notch=Math.max(0,1-Math.abs(t-l.split)*5);
  const across=l.depth*(sweep+(.23+.77*body)*v+.19*notch*(1-v));
  const c=Math.cos(l.a),s=Math.sin(l.a);
  return {x:l.x+c*long-s*across,z:l.z+s*long+c*across,full:body*(1-.64*notch)*(.76+.28*Math.cos(6*t+l.seed)+.09*Math.sin(12*t))};
}
function free(x:number,z:number) {
  if(yardRadius(x,z)<1.06||chapelVerge(x,z))return false;
  for(const q of banks)if(Math.abs(q.x-x)<.88&&Math.abs(q.z-z)<.88
    &&(x-q.x)**2+(z-q.z)**2<.88**2)return false;
  return true;
}
export function vergeLips(){
  const roll=seededRandom(81398),lips:Lip[]=[];
  for(const side of [-1,1]){
    let next=roll()*1.7;
    for(let i=1;i<banks.length-1;i++){
      const b=banks[i];
      if(b.length<next)continue;
      const delta=banks[i+1],before=banks[i-1];
      const tangent=Math.atan2(delta.z-before.z,delta.x-before.x)+(side===-1?Math.PI:0);
      const station=1+47*i/(banks.length-1);
      const kind=station<11?'oak':station<22.4?'water':station<35?'shade':'oats';
      // Tail off into open intervals. In the fen, the outside lip
      // has slumped into broad shelves carrying long plumes of sedge.
      const fen=kind==='water',floor=kind==='shade';
      const bed=Math.max(.86,(side===-1?b.left:b.right)*(.61+.77*roll()));
      const length=.48+roll()**1.5*(fen?1.42:1.02);
      next=b.length+length*(.71+roll())+roll()**2*(floor?4.8:2.2);
      const l:Lip={x:b.x-Math.sin(tangent)*bed,z:b.z+Math.cos(tangent)*bed,
        a:tangent+(roll()-.5)*1.27,length,depth:(.34+.55*roll())*(fen?1.3:1),bend:roll()-.5,
        height:.037+roll()*(floor?.047:.079),split:roll()-.5,seed:roll()*6.28,kind};
      if([-.93,-.45,0,.45,.93].every(t=>{
        const p=vergePoint(l,t,0);return free(p.x,p.z);
      }))lips.push(l);
    }
  }
  return lips;
}

/** Draw pressure, not footprints. The deepest scuffs cluster where a foot
 * slides sideways on a bend. On straight ground the stroke is flatter
 * and its colour disappears as the earth gives way to turf. */
export function paintTrack(c:CanvasRenderingContext2D) {
  const random=seededRandom(112767);
  let next=0;
  for(let i=3;i<banks.length-3;i++){
    const b=banks[i];
    if(b.length<next)continue;
    const a=banks[i-3],d=banks[i+3], dir=Math.atan2(d.z-a.z,d.x-a.x);
    const turn=Math.sin(dir-Math.atan2(b.z-a.z,b.x-a.x));
    const side=random()>.5?1:-1;
    const w=(side<0?b.left:b.right)*side;
    const reach=w*(.2+.62*random())+turn*.48;
    next=b.length+.32+random()**2*1.61;
    c.save();
    c.translate(b.x,b.z);c.rotate(dir);c.translate(0,reach);
    c.rotate(side*(random()*.99-.48)+turn*1.71);
    c.scale(.58+random()*.88,side*(.28+random()*.38));
    const age=.63+.37*random();
    for(let j=0, count=1+Math.trunc(random()*3);j<count;j++){
      c.save();c.translate(j?random()*.78-.46:0,j?random()*1.31-.4:0);
      if(j)c.scale(.19+.35*random(),.28+.29*random());
      const shadow=c.createLinearGradient(-.66,0,.68,0);
      shadow.addColorStop(0,'#000');shadow.addColorStop(.45,'rgb(0,84,0)');shadow.addColorStop(1,'#000');
      c.globalAlpha=age;c.fillStyle=shadow;c.beginPath();c.moveTo(-.68,.13);
      c.quadraticCurveTo(-.04,-.21,.67,-.1);c.lineTo(.33,.04);
      c.quadraticCurveTo(-.09,-.037,-.68,.13);c.fill();
      const clay=c.createLinearGradient(-.5,-.21,.17,.47);
      clay.addColorStop(0,'#000');clay.addColorStop(.33,'rgb(82,0,0)');clay.addColorStop(1,'#000');
      c.fillStyle=clay;c.beginPath();c.moveTo(-.58,.12);
      c.lineTo(-.14,.015);c.lineTo(-.19,.085);c.quadraticCurveTo(.02,-.02,.41,.016);
      c.quadraticCurveTo(.31,.058,.24,.18);c.lineTo(.03,.17);c.lineTo(-.12,.31);
      c.quadraticCurveTo(-.25,.15,-.58,.12);c.fill();
      c.restore();
    }
    c.restore();
  }
  for(const l of vergeLips()){
    c.beginPath();
    for(const side of [1,-1])for(let j=0;j<=16;j++){
      const t=(j/8-1)*side;
      const p=vergePoint(l,t,side>0?-.22*(1-t*t):.87*(1-t*t));
      c.lineTo(p.x,p.z);
    }
    c.closePath();c.fillStyle='rgb(0,91,0)';c.fill();
  }
}

const section=[
  // distance into turf, elevation, value
  [-.16,-.023,.25],[.015,.21,.31],[.11,.81,.54],[.18,.95,.94],
  [.34,1,.70],[.6,.68,.48],[.9,.12,.57],[1.08,-.024,.74],
] as const;

export function turfSection(l:Lip,t:number,column:number) {
  const [v,h,value]=section[column],p=vergePoint(l,t,v);
  const lift=h<0?h:l.height*h*p.full-.012*(1-p.full);
  return {...p,lift,value};
}
export const turfStride=section.length;

const steps=(l:Lip)=>Math.ceil(l.length*9)+6;

/** Interpolate the two actual points on the mesh row supporting a fan.
 * A plant springing from a folded crest mustn't leave its footing. */
export function plantedOnTurf(l:Lip,t:number,column:number){
  const n=steps(l),u=THREE.MathUtils.clamp(t*.5+.5,0,1)*n;
  const i=Math.min(n-1,Math.floor(u)),f=u-i;
  const a=turfSection(l,2*i/n-1,column),b=turfSection(l,2*(i+1)/n-1,column);
  const x=a.x*(1-f)+b.x*f,z=a.z*(1-f)+b.z*f;
  const y=(soilSurface(a.x,a.z)+a.lift)*(1-f)+(soilSurface(b.x,b.z)+b.lift)*f;
  return {x,z,y:Math.max(soilSurface(x,z),y)};
}

/** These small breaks in the silhouette are part of the earth. Carry
 * the ground's palette, shadow, wear painting and light over the fold. */
export function turfGeometry() {
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[],crease:number[]=[];
  const pigment=new THREE.Color();
  for(const lip of vergeLips()){
    const n=steps(lip);
    for(let j=0;j<=n;j++){
      const t=j*2/n-1;
      for(let k=0;k<turfStride;k++){
        const p=turfSection(lip,t,k),i=vertices.length/3,prev=i-turfStride;
        vertices.push(p.x,soilSurface(p.x,p.z)+p.lift,p.z);
        soilPaint(p.x,p.z,pigment).toArray(colors,colors.length);
        const exposed=1-THREE.MathUtils.smoothstep(k+.59*Math.sin(4*t+lip.seed),2,4.5);
        const weight=Math.sqrt(p.full);
        crease.push((p.value-.55)*weight,exposed*weight);
        if(j&&k)indices.push(prev-1,prev,i-1,i-1,prev,i);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('bankFold',new THREE.Float32BufferAttribute(crease,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
