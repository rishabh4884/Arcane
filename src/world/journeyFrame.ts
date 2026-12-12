import { chapelFootings, chapelFrame } from './chapelBank.ts';
import { surveyBanks } from './trailRelief.ts';
import { fracture, fractureMask } from './fx/fracture.ts';
import * as THREE from 'three';
import { LEVELS, type LevelDef } from '../game/campaign.ts';
import { trailFrame } from './trailRoute.ts';
import { terrainHeight } from './spatial.ts';

export { trailFrame };

export const checkpointProgress = (id:number) => (id-1)/(LEVELS.length-1);

export function encounterMatrix(progress:number) {
  const frame=trailFrame(progress);
  const m=new THREE.Matrix4().makeRotationY(-frame.heading);
  const origin=new THREE.Vector3(0,0,-5).applyMatrix4(m);
  origin.x+=frame.x; origin.z+=frame.z;
  const perch=new THREE.Vector3(-0.66,0,-10).applyMatrix4(m).add(origin);
  origin.y=terrainHeight(perch.x,perch.z);
  return m.setPosition(origin);
}

/** The same planted transform locates a landmark, the wear on its floor,
 * and the vegetation growing up to its walls. */
export function landmarkMatrix(stop:LevelDef):THREE.Matrix4 {
  const progress=checkpointProgress(stop.id),matrix=encounterMatrix(progress);
  if(stop.legacyId===15) return chapelFrame.clone();
  if(stop.boss==='herald')return matrix;
  const frame=trailFrame(progress), scale=stop.kind==='final'?.67:.42;
  matrix.scale(new THREE.Vector3(scale,scale,scale));
  const centre=new THREE.Vector3(0,0,-12).applyMatrix4(matrix);
  matrix.elements[13]=terrainHeight(centre.x,centre.z);
  // The far side of the cookyard backs onto the later Widow switchback.
  // Shift the entire clearing, including its fire, wear mask and tents.
  const bank = stop.boss === 'gorrik' ? 1.09 : 3.8;
  matrix.elements[12]+=Math.cos(frame.heading)*bank;
  matrix.elements[14]+=Math.sin(frame.heading)*bank;
  return matrix;
}

const camp=LEVELS.find(stop=>stop.boss==='gorrik')!;
const yard=landmarkMatrix(camp);
export const cookingFire=new THREE.Vector3(0,0,-22).applyMatrix4(yard);
const yardX=new THREE.Vector3().setFromMatrixColumn(yard,0).normalize();
const yardZ=new THREE.Vector3().setFromMatrixColumn(yard,2).normalize();

export const flowerBankZ=-24;
export const flowerBank=new THREE.Vector3(0,0,flowerBankZ)
  .applyMatrix4(landmarkMatrix(LEVELS.find(stop=>stop.legacyId===36)!));

/** An uneven apron of trampled earth between the fire, shelters and entrance.
 * Values below one are inside. All overlapping turns share this footprint. */
export function yardRadius(x:number,z:number):number{
  const dx=x-cookingFire.x,dz=z-cookingFire.z;
  const u=dx*yardX.x+dz*yardX.z,v=dx*yardZ.x+dz*yardZ.z;
  return Math.hypot((u+.21*Math.sin(v*1.35))/3.65,(v-.32)/(v>0?3.35:2.64));
}

/** Packed paint masks for worn earth, damp silt, the cooking yard and root contact.
 * They stay on the same ground as the walk, including crossings between trail legs. */
export function trailMask() {
  const size=768,span=160,unit=span/size;
  const data=new Uint8Array(size*size*4);
  surveyBanks(size,unit,unit*(.5-size*.5),1.25,(index,x,z,distance,width)=>{
    const wear=Math.max(0,1-distance/width);
    const offset=4*index;
    if (Math.round(wear*255)<=data[offset]) return;
    data[offset]=Math.round(wear*255);
    // Small concave hollows hold the last moisture. On a long slope
    // only the downhill edge stays dark. No continuous reflective stripe.
    const d=.68, y=terrainHeight(x,z);
    const a=terrainHeight(x-d,z),b=terrainHeight(x+d,z);
    const c=terrainHeight(x,z-d),e=terrainHeight(x,z+d);
    const basin=a+b+c+e-4*y, grade=Math.hypot(a-b,c-e);
    const damp=THREE.MathUtils.smoothstep(.55+basin*3.1-grade*2.3,.12,.89);
    data[offset+1]=Math.round(255*damp*THREE.MathUtils.smoothstep(wear,0,.58));
  });
  const midX=Math.round(cookingFire.x/unit+size*.5),midZ=Math.round(cookingFire.z/unit+size*.5);
  const margin=Math.ceil(5/unit);
  for(let z=Math.max(0,midZ-margin);z<=Math.min(size-1,midZ+margin);z++){
    for(let x=Math.max(0,midX-margin);x<=Math.min(size-1,midX+margin);x++){
      const wx=(x+.5-size*.5)*unit,wz=(z+.5-size*.5)*unit;
      data[4*(z*size+x)+2]=Math.round(255*(1-THREE.MathUtils.smoothstep(yardRadius(wx,wz),.62,1.13)));
    }
  }
  // Contact spreads from the buttress into the wet bank even under a
  // closed canopy, where the directional cast shadow disappears.
  for(const foot of chapelFootings(chapelFrame)){
    const cx=foot.x/unit+size*.5-.5,cz=foot.z/unit+size*.5-.5;
    const extent=(foot.radius+.57)/unit;
    for(let z=Math.ceil(cz-extent);z<=cz+extent;z++)for(let x=Math.ceil(cx-extent);x<=cx+extent;x++){
      const edge=Math.hypot(x-cx,z-cz)*unit-foot.radius;
      const k=4*(z*size+x)+3;
      data[k]=Math.max(data[k],Math.round(226*(1-THREE.MathUtils.smoothstep(edge,-.16,.57))));
    }
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {texture,span};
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
    float seed(vec2 cell){return fract(sin(dot(cell,vec2(47.51,89.17)))*9467.35);}
    float wash(vec2 p){
      vec2 c=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(seed(c),seed(c+vec2(1,0)),f.x),mix(seed(c+vec2(0,1)),seed(c+1.),f.x),f.y);
    }
    void main(){
      if(insideFracture(soil)) discard;
      float earth=wash(soil*.9), damp=wash(soil*.26+3.7);
      float fen=smoothstep(.18,.26,vUv.y)*(1.-smoothstep(.42,.52,vUv.y));
      float ash=smoothstep(.7,.86,vUv.y);
      vec3 humus=mix(vec3(.074,.052,.034),vec3(.052,.060,.046),fen);
      humus=mix(humus,vec3(.091,.078,.066),ash);
      vec3 color=humus*mix(.72,1.52,earth)*(1.-.25*damp);
      // A few pressed willow leaves or chips of shale. Each has a crease,
      // a lit lip and a tapered point. Their marks stay pinned to the soil.
      vec2 chips=soil*3.3,cell=floor(chips);
      float choice=seed(cell+4.), turn=seed(cell+8.)*6.28;
      vec2 q=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*(fract(chips)-.5);
      float shape=abs(q.x)+abs(q.y)*mix(1.7,3.,choice);
      float aa=max(.012,fwidth(shape));
      float leaf=(1.-smoothstep(.29-aa,.29+aa,shape))*smoothstep(.53,.78,choice+damp*.12)
        *(1.-smoothstep(.12,.40,length(fwidth(chips))));
      vec3 chip=mix(vec3(.12,.080,.044),vec3(.14,.13,.107),ash+.14*fen);
      color=mix(color,chip*mix(.68,1.12,smoothstep(-aa,aa,q.y)),leaf);
      float shoulder=abs(vUv.x*2.-1.)+(earth-.5)*.39+(wash(soil*3.)-.5)*.17;
      float alpha=(1.-smoothstep(.56,1.,shoulder))*(.61+.18*earth);
      gl_FragColor=vec4(color,alpha);
      #include <fog_fragment>
      #include <colorspace_fragment>
    }`
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='The worn footpath';mesh.visible=false;
  return mesh;
}
