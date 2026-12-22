import { woodlandWindGLSL } from './woodlandWind.ts';
import * as THREE from 'three';

/** The same moon that appears through the crown casts through its actual openings. */
export const woodlandMoon=new THREE.Vector3(-.34,.33,-.88).normalize();
export const canopyLight={
  uCanopy:{value:null as THREE.Texture|null},
  uBranches:{value:null as THREE.Texture|null},
  uPresentWood:{value:0},
  uCanopyVP:{value:new THREE.Matrix4()},
  uHasCanopy:{value:0},
};
export const skySpan=160;
export function branchPlan(){
  const side=512;
  const texture=new THREE.DataTexture(new Uint8Array(side*side*4),side,side);
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  return texture;
}
/** At the flared base, a bending root follows the actual triangle under it.
 * One tangent plane can hang the tapered end in mid-air on convex banks. */
export const seatRootsGLSL=`
  uniform sampler2D uSoilHeights;
  float soilTriangle(vec2 planted) {
    ivec2 last=textureSize(uSoilHeights,0)-1;
    vec2 grid=clamp(planted+vec2(last)*.5,vec2(0.),vec2(last));
    ivec2 cell=min(ivec2(floor(grid)),last-1);
    vec2 uv=grid-vec2(cell);
    float b=texelFetch(uSoilHeights,cell+ivec2(1,0),0).r;
    float c=texelFetch(uSoilHeights,cell+ivec2(0,1),0).r;
    if(uv.x+uv.y<=1.) {
      float a=texelFetch(uSoilHeights,cell,0).r;
      return a+(b-a)*uv.x+(c-a)*uv.y;
    }
    float d=texelFetch(uSoilHeights,cell+ivec2(1),0).r;
    return b*(1.-uv.y)+c*(1.-uv.x)+d*(uv.x+uv.y-1.);
  }
  float seatRoots(vec2 planted,vec3 model,float baseSoil) {
    float toe=(1.-smoothstep(.34,1.35,model.y))*smoothstep(.34,1.24,length(model.xz));
    if(toe<=0.)return 0.;
    return toe*(soilTriangle(planted)-baseSoil);
  }`;
const size=1536;
export const CANOPY_LIGHT_GLSL=`
  uniform sampler2D uCanopy;
  uniform sampler2D uBranches;
  uniform float uPresentWood;
  uniform mat4 uCanopyVP;
  uniform float uHasCanopy;
  // Sky fill comes from a broad opening overhead, even when a low moon
  // is behind a trunk. Avoid stamping a second hard leaf shadow below it.
  vec2 branchUV(vec3 p){return p.xz/${skySpan.toFixed(1)}+.5;}
  float boughCover(vec3 p){
    if(uHasCanopy<.5)return 0.;
    vec2 uv=branchUV(p);
    vec2 a=textureLod(uBranches,uv,1.9).rg;
    vec2 b=textureLod(uBranches,uv,3.75).rg;
    vec2 cover=mix(a,b,.46);
    float canopy=1.-(1.-cover.x)*(1.-uPresentWood*cover.y);
    return smoothstep(.13,.93,canopy)*(1.-smoothstep(3.2,8.2,p.y));
  }
  vec3 skyUnderBoughs(vec3 p,float moon,float strength){
    return mix(vec3(1.),vec3(.38,.46,.57),boughCover(p)*strength*(1.-.84*moon));
  }
  vec2 shadeLayers(vec3 world) {
    if(uHasCanopy<.5)return vec2(0.);
    vec3 p=(uCanopyVP*vec4(world,1.)).xyz*.5+.5;
    if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return vec2(0.);
    vec2 pixel=p.xy*1536.-.5,part=fract(pixel);
    vec2 blocked=vec2(0.);
    for(int i=0;i<4;i++){
      vec2 corner=vec2(i%2,i/2);
      vec2 weight=mix(1.-part,part,corner);
      vec2 rg=texture2D(uCanopy,(floor(pixel)+corner+.5)/1536.).rg;
      float depth=rg.x+rg.y/255.;
      float shade=weight.x*weight.y*(1.-smoothstep(p.z-.0025,p.z-.0006,depth));
      blocked+=shade*vec2(1.,smoothstep(.020,.049,p.z-depth));
    }
    return blocked;
  }
  float moonThroughWood(vec3 world){
    return 1.-smoothstep(.04,.96,shadeLayers(world).x);
  }
`;

/** The planted forest is static. Draw its light map once rather than paying for the
 * entire grove in the combat shadow pass. The second pass is reserved for moving bodies. */
export function paintCanopyLight(renderer:THREE.WebGLRenderer,grove:THREE.Group,soilHeights:THREE.Texture,
    young:THREE.Group,branches:THREE.DataTexture) {
  const stage=new THREE.Scene(),camera=new THREE.OrthographicCamera(-96,96,86,-86,1,360);
  const target=new THREE.Vector3(0,4,-9);
  camera.position.copy(target).addScaledVector(woodlandMoon,174);camera.lookAt(target);camera.updateMatrixWorld();
  const ink=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{uSoilHeights:{value:soilHeights}},
    vertexShader:`attribute float baseSoil;
      ${seatRootsGLSL}
      void main(){vec4 p=vec4(position,1.);
      #ifdef USE_INSTANCING
        p=instanceMatrix*p;
        if(baseSoil>-1000.) p.y+=seatRoots(p.xz,position,baseSoil);
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`void main(){float d=gl_FragCoord.z*255.;gl_FragColor=vec4(floor(d)/255.,fract(d),0.,1.);}`});
  Object.assign(ink.defaultAttributeValues,{baseSoil:[-1000]});
  // Retain only the two depth bytes. Switching between the old clearing
  // and today's arch of branches must not redraw a forest during a cut.
  const atlas=new THREE.WebGLRenderTarget(size,size,{format:THREE.RGFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  const trail=atlas.clone();
  function showTrail(on:boolean){
    young.visible=on;
    canopyLight.uPresentWood.value=on?1:0;
    canopyLight.uCanopy.value=on?trail.texture:atlas.texture;
  }
  const old=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
  const xr=renderer.xr.enabled;
  stage.background=new THREE.Color(0xffffff);stage.overrideMaterial=ink;
  const floor=grove.getObjectByName('Painted ground')!;
  const visible=floor.visible;
  try {
    stage.add(grove);floor.visible=false;
    renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
    for(const output of [trail,atlas]){
      young.visible=output===trail;
      renderer.setRenderTarget(output);renderer.clear();renderer.render(stage,camera);
    }
    canopyLight.uCanopyVP.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    canopyLight.uBranches.value=branches;canopyLight.uHasCanopy.value=1;
    showTrail(false);
  } catch(error) {
    trail.dispose();atlas.dispose();
    throw error;
  } finally {
    stage.remove(grove);floor.visible=visible;
    renderer.setRenderTarget(old);renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadows;ink.dispose();
  }
  return {showTrail,dispose(){
    if(canopyLight.uBranches.value===branches){
      canopyLight.uCanopy.value=null;canopyLight.uBranches.value=null;
      canopyLight.uHasCanopy.value=0;canopyLight.uPresentWood.value=0;
    }
    trail.dispose();atlas.dispose();
  }};
}

/** Only the shadow of high, flexible boughs moves. Compare the second depth
 * sample along the wind at the height of the blocker. The near part of
 * the shadow stays anchored to the foot of the trunk or boulder. */
export const BANK_LIGHT_GLSL = `
  ${woodlandWindGLSL}
  float bankMoon(vec3 site,float seconds) {
    vec2 shadow=shadeLayers(site);
    vec2 gap=site.xz-cameraPosition.xz;
    float near=1.-smoothstep(225.,676.,dot(gap,gap));
    float gust=woodlandWind(site.xz+vec2(-6.3,-16.2),seconds-.27)*near;
    if(gust>.01){
      float moving=shadeLayers(site-vec3(.093,0.,.056)*gust).y;
      shadow.x+=.86*(moving-shadow.y);
    }
    return 1.-smoothstep(.03,.97,shadow.x);
  }
`;
