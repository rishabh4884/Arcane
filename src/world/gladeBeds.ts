import * as THREE from 'three';
import { seededRandom } from './forestSites.ts';

/** The paths before the present-day trail was cut. The old clearing is
 * seen from both ends and from above. Keep the ground low at the playing
 * marks. A bed rises in the lee of a lamp, or follows a break in the clay. */
const banks = [
  // Tuck and the small lantern at the brow of the hill.
  [-1.4,13.78,-.62,1.05,.48,.24],[-.64,12.08,-1.18,.78,.32,.23],
  [2.26,12.31,.32,.83,.28,.20],[2.04,12.67,.76,.31,.18,.10],
  [2.81,13.04,.65,1.24,.42,.35],[-2.28,10.31,-.56,2.1,.66,.36],
  [1.19,10.35,-.28,1.53,.42,.17],[3.42,8.34,1.4,1.92,.51,.35],
  [-4.89,6.32,-1.54,3.0,1.06,.44],[-4.47,1.02,-.22,1.97,.69,.41],
  // Low folds across the near rise. Leave the clearing open for the
  // lantern, the bowls and the return of the light.
  [4.42,.47,-1.1,2.48,.67,.33],[2.02,-2.33,.7,1.95,.40,.24],
  [-3.95,-4.23,.18,2.1,.45,.27],[-1.58,-6.98,-.76,1.19,.43,.27],
  [4.92,-8.86,-.42,1.38,.47,.24],[3.98,-7.11,.68,.72,.32,.13],
  [-3.39,-9.16,-.31,1.14,.32,.16],[.03,-7.85,-.53,.53,.25,.12],
  [-5.34,-12.44,-1.27,2.31,.67,.32],[5.27,-12.36,.25,2.42,.76,.33],
  [2.62,-15.92,1.43,.92,.29,.32],[-1.7,-14.98,.1,1.68,.6,.19],
  // Flank the opening below the far arch.
  [-3.53,-18.92,.64,3.32,.88,.47],[5.09,-19.06,-1.45,3.32,.86,.49],
  [2.76,-23.43,-.31,2.14,.65,.30],[-4.68,-25.12,1.39,3.2,.66,.47],
  [7.33,-4.18,.11,3.08,.61,.53],[-7.52,-6.41,.12,2.37,.76,.49],
  [-9.52,-14.71,.86,3.41,1.06,.44],[8.26,-16.84,1.6,3.33,.94,.48],
] as const;

export function gladeShoots(){
  const random=seededRandom(90761);
  const out=[];
  for(const [cx,cz,angle,l,w,rise] of banks){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let i=0;i<l*17;i++){
      const t=random()*1.92-.96, u=random()*2-1;
      const v=u*(1-t*t)+.48*t*t;
      const x=cx+t*l*c-v*w*s,z=cz+t*l*s+v*w*c;
      const height=rise*(.51+.65*random())*(1-.42*t*t-.25*u*u);
      out.push({x,z,height,angle:angle+.56*t+.33*u,seed:random(),tall:rise>.22&&i%7===1});
    }
  }
  return out;
}

export const gladeBounds=new THREE.Vector4(-32,-40,64,64);
export function gladePaint(){
  const canvas=document.createElement('canvas');
  const n=canvas.width=canvas.height=1536;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#000';c.fillRect(0,0,n,n);
  const step=n/gladeBounds.z;
  c.setTransform(step,0,0,step,-gladeBounds.x*step,-gladeBounds.y*step);
  c.globalCompositeOperation='lighter';
  const roll=seededRandom(61427);
  function patch(x:number,z:number,a:number,l:number,w:number,light:string){
    c.save();c.translate(x,z);c.rotate(a);c.scale(l,w);
    const ink=c.createRadialGradient(.04,0,.07,0,0,1);
    ink.addColorStop(0,light);ink.addColorStop(1,'#000');c.fillStyle=ink;
    c.fillRect(-1,-1,2,2);c.restore();
  }
  // The long, swept curve to the gate was trodden before the trees closed in.
  for(let i=-32;i<=18;i+=.91){
    const x=1.22*Math.sin(.34*i)+.51*Math.cos(.68*i);
    patch(x,i,Math.PI/2-.36*Math.cos(.34*i),1.68,1.61+.47*Math.cos(.55*i),'rgb(65,0,0)');
  }
  patch(1.06,-8.53,-.14,4.22,2.22,'rgb(88,3,0)');
  patch(-.61,-12.04,.19,5.72,2.77,'rgb(79,9,0)');
  patch(.75,12.31,-.42,1.12,.74,'rgb(47,4,0)');
  for(const [x,z,a,l,w] of banks){
    patch(x,z,a,1.66*l,2.61*w,'rgb(0,24,146)');
    patch(x,z,a,1.14*l,1.24*w,'rgb(0,49,64)');
  }
  for(const p of gladeShoots()){
    patch(p.x,p.z,p.angle,.065+.94*p.height,.055+.48*p.height,'rgb(0,108,20)');
  }
  // The inside of a flattened patch holds a dark underside. Save one
  // sharp dragged tip per group. The others disappear into the wash.
  for(let i=0;i<246;i++){
    const x=13*(roll()-.5),z=roll()*43-27;
    c.save();c.translate(x,z);c.rotate(.38*Math.sin(z)+.52*(roll()-.5));
    c.scale(.46+roll()*1.1,.24+roll()*.58);
    for(let k=0;k<3;k++){
      c.save();
      if(k)c.translate(roll()-.51,(k===1?1:-1)*roll()*.72);
      c.scale(k===0?1:.32+.26*roll(),k===0?1:.50);
      const pigment=c.createLinearGradient(-.73,0,.77,0);
      pigment.addColorStop(0,'#000');pigment.addColorStop(.43,'rgb(90,0,0)');pigment.addColorStop(1,'#000');
      c.fillStyle=pigment;c.beginPath();c.moveTo(-.76,.18);
      c.quadraticCurveTo(-.37,.01,.14,-.18);c.lineTo(.07,-.09);
      c.quadraticCurveTo(.31,-.16,.76,-.12);c.lineTo(.44,0);
      c.quadraticCurveTo(.04,-.01,-.76,.18);c.fill();
      c.fillStyle='rgb(0,58,0)';c.beginPath();c.moveTo(-.22,.14);
      c.quadraticCurveTo(.008,.06,.44,0);c.lineTo(.28,.085);c.fill();
      c.restore();
    }
    c.restore();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.name='The small trails in the old clearing';
  texture.anisotropy=4;texture.flipY=false;
  return texture;
}
