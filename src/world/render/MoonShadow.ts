import * as THREE from 'three';
import { groveLamps, LANTERN_GLSL, SPELL_LIGHTS } from '../LanternLighting.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './CanopyLight.ts';

/** The dynamic map contains bodies, poles and other direct moon occluders.
 * Remove their share of the moon from the colour already on the ground.
 * A fixed shadow pigment lit up dark patches of earth like blue ribbons.
 * Preserve the target's alpha and never add colour, even over black. */
export function moonShadowWash() {
  const material = new THREE.ShadowMaterial({
    opacity: .54, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    fog: false, toneMapped: false,
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, canopyLight, SPELL_LIGHTS, {uLanterns:groveLamps});
    // The receiver's one metre grid is fine enough for these broad changes in
    // fill. Keep the actual contact and moving shadow edges at pixel resolution.
    shader.vertexShader = `
      varying float vMoonShare;
      ${CANOPY_LIGHT_GLSL}
      ${LANTERN_GLSL}
    ` + shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec3 site = (modelMatrix * vec4(transformed,1.)).xyz;
      vec3 flash = spellIllumination(site,normal);
      float pool = lanternIllumination(site,normal) + dot(flash,vec3(.28,.58,.14));
      float key = moonThroughWood(site+vec3(0.,.06,0.));
      float air = smoothstep(13.,48.,length(cameraPosition-site));
      vMoonShare = mix(.30,1.,key)*(1.-.74*air)/(1.+pool*5.5);
    `);
    shader.fragmentShader = 'varying float vMoonShare;\n' +
      shader.fragmentShader.replace('#include <fog_fragment>', `
        // A little more cool sky survives in the shadow than warm light.
        gl_FragColor = vec4(vec3(1.,.93,.76)*gl_FragColor.a*vMoonShare,0.);
      `);
  };
  return material;
}
