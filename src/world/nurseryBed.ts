import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { rootShadow } from './pollard.ts';
import { tube, type V3 } from './rig/Body.ts';

/** Shared by the trail, the two shells in combat and the close-up of the clutch. */
export const clutchSeats = [[-3.65,-7.8],[-2.15,-8.6]] as const;

/** A little roof of folded beech leaves, stitched with the same silk as the
 * shell. Each petiole disappears into the bank. Where the wind has pulled
 * the front low we see the warm lining and the depth of the empty cup. */
export function nurseryBed(seats:readonly (readonly [number,number])[],soil:(x:number,z:number)=>number) {
  const paint=new Paint(), footprints:number[][]=[];
  for(const [index,[x,z]] of seats.entries()){
    const base=soil(x,z), phase=index*1.73, fan=index%2?1:-1;
    const polar=(angle:number,r:number,y:number):V3=>[x+Math.cos(angle)*r,y,z+Math.sin(angle)*r*.94];
    const border:number[]=[];
    for(let i=0;i<18;i++){
      const [px,,pz]=polar(i*Math.PI/9,.64+.036*Math.sin(phase+2.1*i),0);
      border.push(px,pz);
    }
    footprints.push(border);
    // Dense lining. Curl the lip up at the back, where the old leaves
    // are banked against the weather. The bowl remains after a loss.
    const lining:number[]=[], shade:number[]=[], windings:number[]=[];
    const pale=new THREE.Color('#ae8d7c');
    for(let ring=0;ring<=6;ring++)for(let i=0;i<40;i++){
      const a=i*Math.PI/20,t=ring/6;
      const h=base+.044+t**2*(.193-.079*Math.sin(a))+.018*t*Math.cos(7*a+phase);
      const [u,,v]=polar(a,.424*t,h);
      lining.push(u,Math.max(soil(u,v)+.014,h),v);
      pale.clone().multiplyScalar(.24+.34*t+.09*t*Math.sin(7*a+phase)).toArray(shade,shade.length);
      if(ring){
        const p=40*ring+i,q=40*ring+(i+1)%40;
        windings.push(p-40,q,p,q-40,q,p-40);
      }
    }
    const silk=new THREE.BufferGeometry();
    silk.setAttribute('position',new THREE.Float32BufferAttribute(lining,3));
    silk.setAttribute('color',new THREE.Float32BufferAttribute(shade,3));
    silk.setIndex(windings);silk.computeVertexNormals();
    paint.painted(silk);
    for(let k=0;k<4;k++){
      const path:V3[]=[];
      for(let j=0;j<=15;j++){
        const a=phase+k*1.8+j*.426;
        const [u,,v]=polar(a,.33+.049*k+.027*Math.sin(3*a+phase),0);
        const height=.06+.036*k+(.046+.024*k)*(1-Math.sin(a))+.014*Math.sin(4*a+k);
        path.push([u,Math.max(soil(u,v)+.018,base+height),v]);
      }
      paint.add(tube(path,[.037,.062,.049,.031],{radial:4,segments:20}),['#433130','#74504a','#896255','#977963'][k]);
    }
    for(let i=0;i<10;i++){
      const theta=i*.6283+phase+.09*Math.sin(i*3.4);
      const curl=.5-.5*Math.sin(theta), spread=.237+.051*Math.sin(i*4.23);
      const rise=.15+curl*(.35+.16*Math.cos(i*2.74+phase));
      const inside=i%3===1;
      const points:number[]=[], colors:number[]=[], faces:number[]=[], midrib:V3[]=[];
      const ochre=new THREE.Color(inside?'#9d7853':i%2?'#756349':'#6b6241');
      const rim=new THREE.Color(inside?'#cfac7a':'#b48e5a');
      for(let j=0;j<=12;j++){
        const t=j/12, a=theta+fan*(.34*t*t-.09);
        const fold=Math.sin(Math.PI*Math.pow(t,1.28));
        const w=.003+spread*Math.pow(Math.max(0,fold),.73);
        const r=.99-.87*t+.41*t*t+.112*Math.sin(i*3.8)*(1-t);
        const [u,,v]=polar(a,r,0);
        const h=Math.max(base+rise*t*t*(1.42-.42*t),soil(u,v)-.008)-.046*(1-t)**5;
        midrib.push([u,h+.004,v]);
        for(let c=0;c<=4;c++){
          const side=(c-2)/2, sweep=side*w;
          const edge=Math.abs(side);
          points.push(u-Math.sin(a)*sweep,h-.24*edge*w+.015*fold*side,v+Math.cos(a)*sweep);
          ochre.clone().lerp(rim,.29*t*t+(c===0?.29:0)).multiplyScalar((.36+.66*t)*(1+.18*side)).toArray(colors,colors.length);
          if(c && j){
            const k=j*5+c;
            faces.push(k-6,k-1,k,k-6,k,k-5);
          }
        }
      }
      const leaf=new THREE.BufferGeometry();
      leaf.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      leaf.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      leaf.setIndex(faces);leaf.computeVertexNormals();
      paint.painted(leaf);
      paint.add(tube(midrib,[.014,.009,.002],{segments:8,radial:3}),inside?'#ae9069':'#88724d');
    }
    // Three skewed turns of silk tighten over the overlapping scales.
    for(let j=0;j<3;j++){
      const stitches:V3[]=[];
      for(let k=0;k<=26;k++){
        const a=phase+1.6*j+k*.25;
        const [px,,pz]=polar(a,.58+.028*Math.sin(5*a)+.013*j,0);
        stitches.push([px,Math.max(soil(px,pz)+.009,base+.107+.058*(1-Math.sin(a))+.038*Math.sin(a*2+j*1.9)),pz]);
      }
      paint.add(tube(stitches,[.002,.009,.007,.001],{segments:28,radial:3}),j===0?'#b8ae94':'#837778');
    }
  }
  const group=new THREE.Group(),bed=paint.mesh('Folded leaves and spider silk');
  seats.forEach(([x,z],i)=>{
    const seat=new THREE.Object3D();
    seat.name='Silk hollow '+i;
    seat.position.set(x,soil(x,z),z);
    group.add(seat);
  });
  const material=bed.material as THREE.MeshStandardMaterial;
  material.side=THREE.DoubleSide;
  material.userData.paintedRim=.16;
  bed.receiveShadow=true;
  const pool=rootShadow(footprints,soil);
  pool.name='Shadow beneath the clutch';
  group.add(pool,bed);
  return group;
}
