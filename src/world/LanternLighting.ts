import * as THREE from 'three';

/** One world-space light field, shared by soil, illustrated trees, grass and fog. */
export const LANTERN_COUNT = 6;
export type LanternUniform = { value: THREE.Vector4[] };

// w carries the intensity; an unused light is all zeroes. All six slots are stable GPU uniforms.
export function createLanternUniform(): LanternUniform {
  return { value: Array.from({ length: LANTERN_COUNT }, () => new THREE.Vector4()) };
}

export const groveLamps=createLanternUniform();

/**
 * Four short-lived world lights (travelling magic and impact flashes) that every illustrated surface,
 * grass blade, fog bank and creature responds to. Most of the forest is unlit artwork, so real
 * three.js lights cannot brighten it; this shared uniform can.
 *   uSpellLights[i]: xyz position, w intensity   uSpellColors[i]: rgb colour, w radius
 */
export const SPELL_LIGHT_COUNT = 4;
/** Centre and strength of the visible goblin hearth. It stays independent of cast slots. */
export const hearth={value:new THREE.Vector4(0,0,0,0)};
// Three copper lanterns and two low blue fires in the Deeps, then the
// Matron's supper lamp and the last flower. Each follows a visible source.
export const BOWER_LAMP = 5;
export const FLOWER_LAMP = 6;
/** World centre and breadth of the belly of the cauldron below this lamp. */
export const supperPot = {value:new THREE.Vector4()};
const gladeCount = FLOWER_LAMP + 1;
export const gladeLights={value:Array.from({length:gladeCount},()=>new THREE.Vector4(0,0,0,0))};
export const SPELL_LIGHTS = {
  uGladeLights:gladeLights,
  uHearth:hearth,
  uSpellLights: { value: Array.from({ length: SPELL_LIGHT_COUNT }, () => new THREE.Vector4()) },
  uSpellColors: { value: Array.from({ length: SPELL_LIGHT_COUNT }, () => new THREE.Vector4(1, 1, 1, 1)) },
};

export const SPELL_LIGHT_GLSL = `
  uniform vec4 uSpellLights[${SPELL_LIGHT_COUNT}];
  uniform vec4 uSpellColors[${SPELL_LIGHT_COUNT}];
  uniform vec4 uGladeLights[${gladeCount}];
  vec3 spellIllumination(vec3 surface,vec3 normal) {
    vec3 light = vec3(0.0);
    for (int i = 0; i < ${SPELL_LIGHT_COUNT}; i++) {
      vec4 l = uSpellLights[i];
      if (l.w <= 0.0) continue;
      vec3 toward = l.xyz - surface;
      float d = length(toward);
      float reach = 1.0 - smoothstep(0.0, max(uSpellColors[i].w, 0.001), d);
      float facing = dot(normal, toward)/max(d,.001);
      float turn = dot(normal,normal)<.001 ? 1. : mix(.18,1.,smoothstep(-.24,.74,facing));
      light += uSpellColors[i].rgb * reach * reach * l.w * turn;
    }
    for(int i=0;i<${gladeCount};i++){
      vec4 lamp=uGladeLights[i];
      if(lamp.w<=0.)continue;
      vec3 delta=surface-lamp.xyz;
      float d2=dot(delta,delta);
      bool copper=i<3||i==${BOWER_LAMP};
      bool pollen=i==${FLOWER_LAMP};
      float falloff=max(0.,1.-d2/(pollen?7.5:copper?14.:5.2));
      float hood=copper?1.-smoothstep(.08,.75,delta.y):1.;
      float facing=dot(normal,-delta)*inversesqrt(max(.001,d2));
      float plane=mix(.15,1.,smoothstep(-.42,.72,facing));
      vec3 pigment=pollen?vec3(1.26,.68,.24):copper?vec3(1.48,.65,.20):vec3(.17,.64,.79);
      light+=pigment*falloff*falloff*hood*plane*lamp.w;
    }
    return light;
  }
  vec3 spellIllumination(vec3 surface){return spellIllumination(surface,vec3(0.));}
`;

/** Attach the shared spell-light uniforms to a compiled shader. */
export function bindSpellLights(uniforms: Record<string, THREE.IUniform>): void {
  uniforms.uGladeLights = gladeLights;
  uniforms.uHearth = hearth;
  uniforms.uSpellLights = SPELL_LIGHTS.uSpellLights;
  uniforms.uSpellColors = SPELL_LIGHTS.uSpellColors;
}

export const LANTERN_GLSL = SPELL_LIGHT_GLSL + `
  uniform vec4 uLanterns[6];
  uniform vec4 uHearth;
  float lanternIllumination(vec3 surface, vec3 normal) {
    float amount = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 lamp = uLanterns[i];
      vec3 fromLamp = surface - lamp.xyz;
      float d=length(fromLamp);
      float reach = 1.0 - smoothstep(.76, 7.25, d);
      float facing = dot(normal, -fromLamp)/max(d,.001);
      float turn = dot(normal,normal)<.001 ? 1. : mix(.11,1.,smoothstep(-.29,.82,facing));
      // The metal hood casts the upper half of the lantern into shadow.
      float hood = 1.0 - smoothstep(-0.2, 1.5, fromLamp.y);
      amount += reach * reach * hood * lamp.w * turn;
    }
    if(uHearth.w>0.){
      vec3 toFire=uHearth.xyz-surface;
      float d=length(toFire), reach=1.-smoothstep(.7,9.,d);
      float facing=dot(normal,toFire/max(.001,d));
      float plane=mix(.23,1.,smoothstep(-.32,.64,facing));
      amount+=uHearth.w*reach*reach*plane;
    }
    return min(amount, 1.4);
  }
  float lanternIllumination(vec3 surface){
    return lanternIllumination(surface,vec3(0.));
  }
`;

/** Compose with existing geometry/wind shader patches; shade the *actual* world position. */
export function illuminateIllustration(material: THREE.MeshBasicMaterial, lanterns: LanternUniform, ambient = 0.34): void {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uLanterns = lanterns;
    bindSpellLights(shader.uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLanternWorld;');
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 lampVertex = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lampVertex = instanceMatrix * lampVertex;
      #endif
      vLanternWorld = (modelMatrix * lampVertex).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLanternWorld;\n${LANTERN_GLSL}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float lamplight = lanternIllumination(vLanternWorld);
      diffuseColor.rgb *= vec3(${ambient.toFixed(3)}, ${(ambient * 1.10).toFixed(3)}, ${(ambient * 1.11).toFixed(3)})
                        + lamplight * vec3(0.83, 0.55, 0.22)
                        + spellIllumination(vLanternWorld);`);
  };
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${key()}-lantern-lit-v2-${ambient}`;
}

/** The colour of the wood's mist and fog in the current region (set when the region changes). */
export const MIST_TINT = { value: new THREE.Color(1, 1, 1) };

