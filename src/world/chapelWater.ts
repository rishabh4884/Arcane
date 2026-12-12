import * as THREE from 'three';
import { CANOPY_LIGHT_GLSL, canopyLight } from './render/CanopyLight.ts';
import { LANTERN_GLSL, SPELL_LIGHTS, groveLamps } from './LanternLighting.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { fracture, fractureMask } from './fx/fracture.ts';

/** Still, dark water. Intersect a reflected sight line with the actual arch
 * plane so the opening, its crosspiece and the hanging rope travel correctly
 * as the viewer passes. No extra scene render or screen-space reflection. */
export function vesperPool(ground:(x:number,z:number)=>number,clock:{value:number}) {
  const basin=new THREE.PlaneGeometry(7.6,7.3,48,48);
  basin.rotateX(-Math.PI/2).translate(0,0,2.5);
  const p=basin.attributes.position, depth=new Float32Array(p.count);
  for(let i=0;i<p.count;i++) depth[i]=-ground(p.getX(i),p.getZ(i));
  basin.setAttribute('depth',new THREE.BufferAttribute(depth,1));
  const ink=new THREE.ShaderMaterial({
    uniforms:{...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,uAir:FIGURE_LIGHT.uAir,
      uFracture:fracture,uTime:clock},
    vertexShader:`
      attribute float depth;
      varying float deep;
      varying vec3 eye,world;
      varying vec2 shore;
      void main(){
        deep=depth;
        world=(modelMatrix*vec4(position,1.)).xyz;
        eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        shore=position.xz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      uniform vec3 uAir;
      uniform float uTime;
      varying float deep;
      varying vec3 eye,world;
      varying vec2 shore;
      ${CANOPY_LIGHT_GLSL}
      ${LANTERN_GLSL}
      ${fractureMask}
      void main(){
        if(insideFracture(world.xz)) discard;
        vec2 p=shore;
        float t=uTime;
        // Shallow arcs arriving from the lowest, dripping stone.
        float d=length(p-vec2(-1.78,.94));
        float phase=fract(t*.29-d*.43);
        float wake=(1.-smoothstep(0.,.09,abs(phase-.50)))*(1.-smoothstep(.16,1.8,d));
        float line=p.y*13.+.67*sin(p.x*3.-t*.66)+.77*sin(p.x*5.+p.y*4.+t*.84);
        float wave=sin(line+t*.80)+.34*sin(line*1.83-t*.94)+.5*wake;
        vec3 ray=normalize(vec3(p.x-eye.x,eye.y,p.y-eye.z));
        float skimming=1.-abs(ray.y);
        float moon=moonThroughWood(world+vec3(0.,.04,0.));
        vec3 ink=mix(vec3(.004,.010,.012),vec3(.018,.036,.049),skimming);
        float open=smoothstep(-.62,.37,sin(p.x*1.63+p.y*.56+wave*.13));
        ink*=.61+.39*open;
        if(p.y*ray.z<-.0001){
          vec2 meet=vec2(p.x,0.)-ray.xy*p.y/ray.z;
          meet+=vec2(.049,.096)*wave;
          float x=abs(meet.x),y=meet.y;
          float turn=length(vec2(x+.76,max(y-3.38,0.)));
          float stone=smoothstep(2.36,2.48,turn)*(1.-smoothstep(3.41,3.58,turn));
          float rail=(1.-smoothstep(.14,.24,abs(y-3.57)))*(1.-smoothstep(2.,2.4,x));
          float u=clamp((3.28-y)/2.56,0.,1.);
          float lean=sin(t*1.24)*(.052+.024*cos(.39*t))+.018*u*sin(t*2.48-2.3*u);
          float cord=.13+.08*u*u+2.56*u*lean;
          float pull=(1.-smoothstep(.018,.075,abs(meet.x-cord)))*step(.68,y)*step(y,3.55);
          float brokenWall=step(2.4,x)*(1.-smoothstep(4.52,4.75,x));
          brokenWall*=1.-smoothstep(-.12,.11,y-max(.4,(4.53-x)*(meet.x<0.?1.48:.87)));
          float silhouette=max(max(rail,pull),max(brokenWall,stone));
          ink+=vec3(.019,.033,.042)*(1.-smoothstep(1.3,1.8,x))*smoothstep(.3,3.9,y);
          ink=mix(ink,vec3(.005,.010,.013),silhouette*.85);
        }
        float lip=1.-smoothstep(.012,.16,deep);
        ink*=mix(.59,1.03,moon)*(1.-.64*lip);
        float stroke=smoothstep(.93,1.24,wave)*smoothstep(.71,.96,open)*smoothstep(.06,.86,sin(p.y*3.17+1.5*sin(p.x*2.7)))*smoothstep(.02,.33,deep);
        ink+=vec3(.057,.092,.107)*(stroke*.63+wake*.44)*(.4+.6*moon);
        ink+=vec3(.027,.051,.047)*smoothstep(.15,.60,wave)*lip*open*moon;
        ink+=.19*spellIllumination(world,vec3(0.,1.,0.));
        ink+=vec3(.085,.036,.013)*lanternIllumination(world,vec3(0.,1.,0.));
        float air=1.-exp(-max(length(cameraPosition-world)-8.,0.)/47.);
        gl_FragColor=vec4(mix(ink,uAir,air),1.);
        #include <colorspace_fragment>
      }`
  });
  const water=new THREE.Mesh(basin,ink);
  water.name='Still water under the missing bell';
  return water;
}
