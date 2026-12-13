import * as THREE from 'three';
import { INK_NOISE } from '../world/render/InkPaint.ts';
import { woodlandWindGLSL } from '../world/render/woodlandWind.ts';
import { seededRandom } from '../world/spatial.ts';
import type { Character } from '../world/rig/Character.ts';

/** Once the sleeve settles, take one drawing from the actual fallen
 * skin. A scrap leaves that fold when its ink burns away. The travelling
 * shot and the off-centre combat version use the same local coordinates. */
export function heraldAsh(actor:Character) {
  const {mesh,u}=actor;
  mesh.updateWorldMatrix(true,true);
  const rng=seededRandom(77531);
  const surface=mesh.geometry.attributes.position;
  const point=new THREE.Vector3();
  const points:number[]=[],rest:number[]=[],corners:number[]=[],faces:number[]=[];
  // Four edges and a crooked central fold. The vanishing point of the
  // fold is slightly beyond the long tip, so one face stays in shade.
  const shape=[[-.85,0],[.04,.52],[1.23,.09],[-.19,-.37]];
  for(let i=0;i<248;i++){
    const n=Math.floor(surface.count*(i+rng())/248);
    mesh.getVertexPosition(n,point).applyMatrix4(mesh.matrixWorld);
    const start=points.length/3;
    const phase=rng()*6.28, span=.007+.023*rng()**2;
    for(const [x,y] of shape){
      points.push(point.x,point.y,point.z);
      rest.push(surface.getX(n),surface.getY(n),surface.getZ(n));
      corners.push(x,y,phase,span);
    }
    faces.push(start,start+1,start+2,start+2,start+3,start);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('rest',new THREE.Float32BufferAttribute(rest,3));
  geometry.setAttribute('fold',new THREE.Float32BufferAttribute(corners,4));
  geometry.setIndex(faces);
  const time={value:0};
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{time,uHeight:u.uHeight,uGroundY:u.uGroundY},
    vertexShader:`
      uniform float time,uHeight,uGroundY;
      attribute vec3 rest;
      attribute vec4 fold;
      varying vec4 paint;
      ${INK_NOISE}
      ${woodlandWindGLSL}
      void main(){
        vec3 base=(modelMatrix*vec4(position,1.)).xyz;
        // Invert the smoothstep used for the actor's dissolve. Evaluate
        // the same edge as the robe, including its height on a slope.
        float h=clamp((base.y-uGroundY)/max(uHeight,.1),0.,1.);
        float edge=(.55*(1.-h)+.45*ipFbm(rest*8.)+.04)/1.08;
        float birth=9.1+5.3*(.5-sin(asin(clamp(1.-2.*edge,-1.,1.))/3.));
        float age=max(0.,time-birth);
        float f=fold.z;
        float drift=woodlandWind(base.xz,time);
        float rise=age*(.39+.18*sin(f*2.)+.21*drift);
        float life=age/(1.09+.34*cos(f*3.));
        float fade=smoothstep(0.,.085,age)*(1.-smoothstep(.31,1.,life))*(1.-smoothstep(14.,14.95,time));
        float roll=f+age*(4.+2.*cos(2.*f));
        vec3 p=base+vec3(.22+.46*drift,1.,.17+.29*drift)*rise;
        p+=vec3(.13*sin(roll),.037*cos(roll),.11*cos(roll-.3))*min(1.,age*3.);
        vec3 along=vec3(cos(roll),sin(roll),.27*cos(f));
        vec3 across=vec3(-along.y,along.x,.6*sin(roll));
        p+=fold.w*(along*fold.x+across*fold.y+vec3(0.,0.,abs(fold.y)*.54));
        float turn=.51+.33*cos(roll)+.31*fold.y;
        vec3 tint=mix(vec3(.079,.063,.072),vec3(.45,.49,.59),turn);
        paint=vec4(mix(tint,vec3(.92,.84,.62),.51*(1.-smoothstep(0.,.27,age))),fade*.87);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 paint;
      void main(){
        gl_FragColor=paint;
        #include <colorspace_fragment>
      }`,
  });
  const ash=new THREE.Mesh(geometry,material);
  ash.name='Ash from the fallen robe';
  ash.frustumCulled=false;
  return {ash,time};
}
