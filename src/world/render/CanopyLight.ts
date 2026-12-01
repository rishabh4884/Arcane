import * as THREE from 'three';

/** The same moon that appears through the crown casts through its actual openings. */
export const woodlandMoon=new THREE.Vector3(-.34,.33,-.88).normalize();
export const canopyLight={
  uCanopy:{value:null as THREE.Texture|null},
  uCanopyVP:{value:new THREE.Matrix4()},
  uHasCanopy:{value:0},
};
/** Flex the lowest roots along the local hillside, leaving the trunk vertical. */
export const seatRootsGLSL=`
  float seatRoots(vec3 planted,vec3 origin,vec3 model,vec2 grade){
    float toe=(1.-smoothstep(.09,1.24,model.y))*smoothstep(.34,1.36,length(model.xz));
    return toe*dot(planted.xz-origin.xz,grade);
  }`;
const size=1536;
export const CANOPY_LIGHT_GLSL=`
  uniform sampler2D uCanopy;
  uniform mat4 uCanopyVP;
  uniform float uHasCanopy;
  float moonThroughWood(vec3 world) {
    if(uHasCanopy<.5)return 1.;
    vec3 p=(uCanopyVP*vec4(world,1.)).xyz*.5+.5;
    if(any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
    vec2 pixel=p.xy*1536.-.5,part=fract(pixel);
    float open=0.;
    for(int i=0;i<4;i++){
      vec2 corner=vec2(i%2,i/2);
      vec2 weight=mix(1.-part,part,corner);
      vec2 rg=texture2D(uCanopy,(floor(pixel)+corner+.5)/1536.).rg;
      float depth=rg.x+rg.y/255.;
      open+=weight.x*weight.y*smoothstep(p.z-.0025,p.z-.0006,depth);
    }
    return smoothstep(.04,.96,open);
  }
`;

/** The planted forest is static. Draw its light map once rather than paying for the
 * entire grove in the combat shadow pass. The second pass is reserved for moving bodies. */
export function paintCanopyLight(renderer:THREE.WebGLRenderer,grove:THREE.Group) {
  const stage=new THREE.Scene(),camera=new THREE.OrthographicCamera(-96,96,86,-86,1,360);
  const target=new THREE.Vector3(0,4,-9);
  camera.position.copy(target).addScaledVector(woodlandMoon,174);camera.lookAt(target);camera.updateMatrixWorld();
  const ink=new THREE.ShaderMaterial({side:THREE.DoubleSide,
    vertexShader:`attribute vec2 rootGrade;
      ${seatRootsGLSL}
      void main(){vec4 p=vec4(position,1.);
      #ifdef USE_INSTANCING
        p=instanceMatrix*p;
        p.y+=seatRoots(p.xyz,instanceMatrix[3].xyz,position,rootGrade);
      #endif
      gl_Position=projectionMatrix*modelViewMatrix*p;}`,
    fragmentShader:`void main(){float d=gl_FragCoord.z*255.;gl_FragColor=vec4(floor(d)/255.,fract(d),0.,1.);}`});
  Object.assign(ink.defaultAttributeValues,{rootGrade:[0,0]});
  const atlas=new THREE.WebGLRenderTarget(size,size,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  const old=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
  const xr=renderer.xr.enabled;
  stage.background=new THREE.Color(0xffffff);stage.overrideMaterial=ink;
  const floor=grove.getObjectByName('Painted ground')!;
  const visible=floor.visible;
  try {
    stage.add(grove);floor.visible=false;
    renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(atlas);renderer.clear();renderer.render(stage,camera);
    canopyLight.uCanopyVP.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    canopyLight.uCanopy.value=atlas.texture;canopyLight.uHasCanopy.value=1;
  } finally {
    stage.remove(grove);floor.visible=visible;
    renderer.setRenderTarget(old);renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadows;ink.dispose();
  }
  return ()=>{
    if(canopyLight.uCanopy.value===atlas.texture){canopyLight.uCanopy.value=null;canopyLight.uHasCanopy.value=0;}
    atlas.dispose();
  };
}
