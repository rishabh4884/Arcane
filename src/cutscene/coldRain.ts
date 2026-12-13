import * as THREE from 'three';
import { mulberry } from '../world/rig/Body.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from '../world/render/CanopyLight.ts';
import { smooth } from '../world/rig/Rig.ts';
import type { Shot } from './Cutscene.ts';

/** The storm is seen from a few feet above a shallow rut. Little slivers
 * of open sky and of the shell are broken up in the mud below the nest. */
function rainPool(shot: Shot, time: THREE.IUniform<number>, heat: THREE.IUniform<number>) {
  const pigment:number[]=[],positions:number[]=[],faces:number[]=[];
  for(const [x,z,w,d,phase] of [[-.78,-6.46,.85,.19,1.2],[.58,-6.30,.64,.125,5.1],
    [-1.38,-7.04,.49,.152,3.6],[-.24,-6.08,.38,.056,4.8],[.03,-6.58,.49,.13,2.1],
    [-2.27,-8.15,1.69,.35,.54],[-.97,-6.00,.32,.059,1.6],[2.04,-6.17,.83,.32,3.3]]) {
    const start=positions.length/3;
    for(let i=0;i<=42;i++){
      const t=(i/42)*2-1,pu=x+w*t;
      const ripple=Math.sin(10*t+phase)+.32*Math.sin(19*t+phase);
      const breadth=d*Math.sqrt(1-t*t)*(.84+.24*ripple);
      for(let j=0;j<=4;j++){
        const v=j/2-1;
        const pv=z+breadth*v+(Math.sin(t*5+phase)+.21*ripple)*d*.37-.041*t;
        positions.push(pu,shot.ground(pu,pv)+.012,pv);
        pigment.push(t,v,phase);
        const k=start+5*i+j;
        if(i&&j)faces.push(k-6,k-5,k,k-6,k,k-1);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('paint',new THREE.Float32BufferAttribute(pigment,3));
  g.setIndex(faces);
  const pool=new THREE.Mesh(g,new THREE.ShaderMaterial({
    uniforms:{time,heat},depthWrite:false,transparent:true,side:THREE.DoubleSide,
    vertexShader:`attribute vec3 paint; varying vec3 vPaint, vP;
      void main(){vP=position;vPaint=paint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time,heat; varying vec3 vPaint,vP;
      void main(){
        float v=vPaint.y;
        float ripple=sin(v*7.+vPaint.z+time*2.+vPaint.x*3.)+.35*sin(v*17.-time*3.7);
        float streak=vP.x+.092*ripple;
        float open=smoothstep(.34,.76,sin(streak*6.3+vP.z*2.1));
        float rim=smoothstep(.78,.89,v)*(1.-smoothstep(.93,1.,v));
        float sheen=open*(.56+.36*ripple);
        vec3 paint=mix(vec3(.008,.012,.018),vec3(.066,.11,.16),sheen+rim*.45);
        vec2 eye=(vP-cameraPosition).xz;
        float blue=length(eye);
        float gleam=abs(vP.x+sin(time*3.+v*6.)*.031-.25*eye.x/max(blue,.01));
        float warm=(1.-smoothstep(.09,.59,gleam))*heat;
        paint+=vec3(.19,.078,.026)*warm*(.6+.32*ripple);
        gl_FragColor=vec4(paint,.74*(1.-smoothstep(.88,1.,abs(vPaint.x))));
        #include <colorspace_fragment>
      }`,
  }));
  pool.name='Rain caught in the tread';
  shot.root.add(pool);
}

/** One cycle per drop, from the downslope gust to the little broken
 * ring it leaves on landing. The quiet space beneath her is sheltered. */
export function coldRain(shot:Shot) {
  const time={value:0},heat={value:0},shelter={value:0},force={value:0};
  rainPool(shot,time,heat);
  const calm=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const seed=mulberry(8134);
  const positions:number[]=[], marks:number[]=[], index:number[]=[];
  for(let i=0;i<(calm?380:1520);i++) {
    const foreground=i<185;
    const x=(seed()-.56)*(foreground?5:23), z=foreground?-8.8+seed()*3.7:-4.7-seed()*14;
    const y=shot.ground(x,z)+.017;
    const phase=seed(), length=.11+.22*seed(), strength=.2+.8*seed()**2;
    const start=positions.length/3;
    for(let j=0;j<4;j++){
      positions.push(x,y,z);
      marks.push(j,phase,length,strength);
    }
    index.push(start,start+1,start+2,start+2,start+1,start+3);
    if(!foreground || Math.hypot(x,z+7.35)<.92)continue;
    for(let j=0;j<10;j++){
      const k=positions.length/3;
      positions.push(x,y,z,x,y,z);
      marks.push(4+2*j,phase,length,strength,5+2*j,phase,length,strength);
      if(j)index.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('mark',new THREE.Float32BufferAttribute(marks,4));
  geo.setIndex(index);
  const rain=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{time,heat,shelter,force,...canopyLight},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`
      attribute vec4 mark;
      uniform float time,heat,shelter,force;
      varying float value;
      varying vec3 pigment;
      ${CANOPY_LIGHT_GLSL}
      void main() {
        vec3 p=position;
        float t=fract(time*(.88+mark.z)+mark.y), edge=mod(mark.x,2.);
        float wind=.26+.41*force+.037*sin(mark.y*7.+time*1.4);
        float wet=smoothstep(.12,.38,mark.w+.19*force);
        float dim=1.-shelter*(1.-smoothstep(.6,1.75,length(vec2(p.x-.31,p.z+7.5))));
        float struck=mark.x>=4.?1.:0.;
        if(struck<.5) {
          float u=step(2.,mark.x);
          float h=(.76-t)*9.8+u*mark.z;
          p += vec3(wind,1.,-.12)*max(0.,h);
          p.x+=(edge-.5)*(.012-.009*u)*(.6+mark.w);
          wet*=smoothstep(0.,.09,h)*(1.-smoothstep(5.5,7.4,h))*(1.-.7*u);
        }else{
          float k=clamp((t-.76)/.24,0.,1.);
          float theta=floor((mark.x-4.)*.5)*.47+mark.y*8.;
          p.xz+=vec2(cos(theta),sin(theta))*(k*.144+edge*.008);
          p.y+=sin(k*3.14)*.009;
          wet*=sin(k*3.14159)*(.93-.57*k);
        }
        vec3 w=(modelMatrix*vec4(p,1.)).xyz;
        float dist=distance(cameraPosition,w);
        float moon=moonThroughWood(w);
        value=wet*mark.w*(.35+.32*moon)*(.58+.42*force)*dim*smoothstep(.82,2.2,dist);
        float warmth=(1.-smoothstep(.25,2.1,distance(p,vec3(0.,.52,-7.35))))*heat;
        pigment=mix(vec3(.30,.42,.57),vec3(.81,.43,.18),warmth);
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`varying float value;varying vec3 pigment;
      void main(){
        gl_FragColor=vec4(pigment,value);
        #include <colorspace_fragment>
      }`
  }));
  rain.name='Rain across the cradle';
  rain.frustumCulled=false;
  rain.renderOrder=4;
  shot.root.add(rain);
  return (t:number,cover:number,light:number)=>{
    force.value=smooth(.75,2.78,t)*(1-smooth(3.4,5.58,t))+.88*smooth(4.72,5.28,t)*(1-smooth(5.51,8.9,t));
    shelter.value=cover;
    heat.value=light;
    time.value=t*(calm?.57:1);
  };
}
