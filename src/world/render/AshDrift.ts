import * as THREE from 'three';
import { groveLamps, LANTERN_GLSL, SPELL_LIGHTS } from '../LanternLighting.ts';
import { seededRandom } from '../spatial.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './CanopyLight.ts';
import { INK } from './InkPaint.ts';
import { woodlandWindGLSL } from './woodlandWind.ts';

/**
 * Ash on the last road. Tiny folded flakes turn between a cool face and
 * a dark back, brightening in shafts of moonlight and below lantern hoods.
 * The field repeats beyond the visible air, so an upturned camera crosses
 * the same drifting ash that was in front of us on the ground.
 */
export function ashDrift(time:THREE.IUniform<number>) {
  const random=seededRandom(0xb311f1e1);
  const points:number[]=[], turns:number[]=[];
  for(let i=0;i<840;i++){
    points.push(random()*54,random()*16,random()*54);
    turns.push(random()*Math.PI*2,.74+random()*.57, .032+.072*random()**2);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('turn',new THREE.Float32BufferAttribute(turns,3));
  const mat=new THREE.ShaderMaterial({
    depthWrite:false, transparent:true,
    uniforms:{uTime:time,uDaylight:INK.uDaylight,uLanterns:groveLamps,
      uProjection:{value:500}, ...canopyLight,...SPELL_LIGHTS},
    vertexShader:`
      uniform float uTime, uDaylight, uProjection;
      attribute vec3 turn;
      varying vec3 pigment;
      varying float opacity;
      varying vec2 tilt;
      ${woodlandWindGLSL}
      ${CANOPY_LIGHT_GLSL}
      ${LANTERN_GLSL}
      void main(){
        float t=uTime*turn.y;
        vec3 p=position;
        p.y=mod(p.y-.44*t,16.)-2.;
        // Wrap only in the extinct part of the silhouette. Wind and
        // parallax are in world space, independent of camera rotation.
        p.xz=mod(p.xz+vec2(.27,.14)*t-cameraPosition.xz+27.,54.)-27.+cameraPosition.xz;
        float air=woodlandWind(p.xz,uTime);
        float roll=turn.x+t*1.83+.84*air;
        float fold=sin(roll);
        p.xz+=vec2(.14*cos(roll)+.63*air,.28*fold+.19*air);
        p.y+=.095*fold+.14*air;
        vec4 view=viewMatrix*vec4(p,1.);
        float depth=-view.z;
        float reach=length(p-cameraPosition);
        float side=turn.z*uProjection/max(depth,.1);
        gl_PointSize=clamp(side,2.0,9.0);
        gl_Position=projectionMatrix*view;
        float fade=smoothstep(2.4,5.4,depth)*(1.-smoothstep(13.,25.6,reach));
        fade*=smoothstep(-1.9,.6,p.y)*(1.-smoothstep(11.,13.5,p.y));
        opacity=fade*(1.-uDaylight)*smoothstep(.53,1.85,side);
        tilt=vec2(cos(roll*.7),sin(roll*.7));
        pigment=vec3(0.);
        if(opacity>.004){
          float moon=moonThroughWood(p);
          float lamp=lanternIllumination(p);
          float facing=.5+.5*fold;
          pigment=mix(vec3(.046,.043,.051),vec3(.33,.315,.275),facing);
          pigment+=vec3(.22,.27,.36)*moon*facing+vec3(.78,.43,.16)*lamp+.3*spellIllumination(p);
          opacity*=.16+.22*facing+.13*moon+.11*lamp;
        }
      }`,
    fragmentShader:`
      varying vec3 pigment;
      varying float opacity;
      varying vec2 tilt;
      void main(){
        if(opacity<.004)discard;
        vec2 p=gl_PointCoord*2.-1.;
        vec2 q=vec2(dot(tilt,p),dot(vec2(-tilt.y,tilt.x),p));
        // One bent shape, cool on the folded edge. Never an emissive star.
        float edge=abs(q.x)*.92+abs(q.y+.18*abs(q.x))*1.42;
        float alpha=1.-smoothstep(.53,1.03,edge);
        gl_FragColor=vec4(pigment*(.81+.28*smoothstep(-.17,.06,q.y)),opacity*alpha);
        #include <colorspace_fragment>
      }`,
  });
  const flakes=new THREE.Points(g,mat), viewport=new THREE.Vector2();
  flakes.name='Folded ash on the last road';
  flakes.frustumCulled=false;
  flakes.renderOrder=3;
  flakes.onBeforeRender=(renderer,_scene,camera)=>{
    mat.uniforms.uProjection.value=renderer.getDrawingBufferSize(viewport).y*camera.projectionMatrix.elements[5]*.5;
  };
  return flakes;
}
