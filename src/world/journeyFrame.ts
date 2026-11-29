import { fracture, fractureMask } from './fx/fracture.ts';
import * as THREE from 'three';
import { LEVELS, trailPoint, TRAIL_SCALE } from '../game/campaign.ts';
import { terrainHeight } from './spatial.ts';

export const checkpointProgress = (id:number) => (id-1)/(LEVELS.length-1);

export function trailFrame(progress:number) {
  const [mx,mz]=trailPoint(progress);
  const [ax,az]=trailPoint(progress-0.002), [bx,bz]=trailPoint(progress+0.002);
  const x=(mx-50)*TRAIL_SCALE, z=(mz-50)*TRAIL_SCALE;
  return {x,z,heading:Math.atan2(bx-ax,az-bz)};
}

export function encounterMatrix(progress:number) {
  const frame=trailFrame(progress);
  const m=new THREE.Matrix4().makeRotationY(-frame.heading);
  const origin=new THREE.Vector3(0,0,-5).applyMatrix4(m);
  origin.x+=frame.x; origin.z+=frame.z;
  const perch=new THREE.Vector3(-0.66,0,-10).applyMatrix4(m).add(origin);
  origin.y=terrainHeight(perch.x,perch.z);
  return m.setPosition(origin);
}

// A single terrain-following strip. Its feathered shoulders let moss and the painted
// forest floor show through, including where the path narrows between two trunks.
export function trailTread() {
  const xyz:number[]=[], uv:number[]=[], indices:number[]=[];
  const rows=960;
  for(let i=0;i<=rows;i++){
    const frame=trailFrame(i/rows);
    for(const side of [-1,1]){
      const width=1.18+0.19*Math.sin(i*0.17+side)+0.08*Math.sin(i*0.72+side);
      const x=frame.x+side*width*Math.cos(frame.heading);
      const z=frame.z+side*width*Math.sin(frame.heading);
      xyz.push(x,terrainHeight(x,z)+0.052,z);
      uv.push((side+1)/2,i/rows);
    }
    if(i) { const j=i*2; indices.push(j-2,j-1,j,j,j-1,j+1); }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const material=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, fog:true,
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uFracture:fracture},
    vertexShader:`varying vec2 vUv;varying vec2 soil;
    #include <fog_pars_vertex>
    void main(){vUv=uv;soil=position.xz;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
    }`,
    fragmentShader:`${fractureMask}
    varying vec2 vUv;varying vec2 soil;
    #include <fog_pars_fragment>
    void main(){
      if(insideFracture(soil)) discard;
      float grain=.5+.5*sin(soil.x*1.8+sin(soil.y*2.1))*cos(soil.y*1.6);
      float shoulder=abs(vUv.x*2.-1.);
      float alpha=1.-smoothstep(.28,1.,shoulder+.12*sin(soil.y*3.+soil.x));
      gl_FragColor=vec4(mix(vec3(.063,.052,.039),vec3(.12,.096,.062),grain),alpha*.65);
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='The worn footpath';mesh.visible=false;
  return mesh;
}
