import {CANOPY_LIGHT_GLSL,canopyLight,woodlandMoon} from './render/CanopyLight.ts';
import { airSections, AIR_SECTION_GLSL } from './render/AirVolume.ts';
import { INK } from './render/InkPaint.ts';
import * as THREE from 'three';
import { AUTHORED_WORLD, PAINTED_WORLD } from './authored.ts';
import { LANTERN_GLSL, SPELL_LIGHTS, type LanternUniform, MIST_TINT } from './LanternLighting.ts';
import { SPAWN, seededRandom, terrainHeight } from './spatial.ts';

/** Where the moon hangs: up and to the left of the casting view, above the canopy gap. */
export const MOON_DIRECTION = woodlandMoon;

const NOISE_GLSL = `
  float aHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float aNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), f.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float aFbm(vec2 p){ float n = 0.0, a = 0.55; for (int i = 0; i < 3; i++) { n += aNoise(p) * a; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; } return n; }
`;

/**
 * Low mist that creeps over the forest floor around the casting ground and the spirits' feet.
 * Several terrain-following layers, each flowing at its own speed with domain-warped noise.
 */
export class GroundMist {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(lanterns: LanternUniform, time: { value: number }, motion: { value: number }) {
    this.group.name = 'Creeping ground mist';
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: time, uMotion: motion, uLanterns: lanterns, uMistTint: MIST_TINT, ...SPELL_LIGHTS },
      vertexShader: `
        uniform float uTime; uniform float uMotion; attribute float aLayer;
        varying vec3 vWorld; varying float vDepth; varying float vLayer;
        void main(){
          vec3 p = position;
          p.y += sin(p.x * 0.12 + uTime * 0.4 + aLayer * 2.0) * 0.12 * uMotion;
          vec4 world = modelMatrix * vec4(p, 1.0);
          vWorld = world.xyz; vLayer = aLayer;
          vec4 mv = viewMatrix * world; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uMistTint; varying vec3 vWorld; varying float vDepth; varying float vLayer;
        ${LANTERN_GLSL}
        ${NOISE_GLSL}
        void main(){
          // Fade at the camera (no fog in the player's face) and far away (the fog banks take over).
          // Evaluated first so the noise below is skipped wherever the mist is invisible anyway.
          float near = smoothstep(2.5, 9.0, vDepth);
          float far = 1.0 - smoothstep(38.0, 62.0, vDepth);
          if (near * far < 0.01) discard;
          float speed = 0.09 + vLayer * 0.05;
          vec2 wind = vec2(uTime * speed, uTime * speed * 0.35);
          vec2 p = vWorld.xz * (0.11 - vLayer * 0.025) - wind;
          vec2 warp = vec2(aNoise(p * 0.8 + uTime * 0.03), aNoise(p * 0.8 + 5.2 - uTime * 0.025)) - 0.5;
          float mist = smoothstep(0.32, 0.85, aFbm(p + warp * 1.8));
          // At grazing angles the broad banks carry the mist. A horizontal
          // sheet viewed edge-on would otherwise draw a ruled horizon.
          vec3 view=normalize(cameraPosition-vWorld);
          float skim=smoothstep(.018,.15,abs(view.y));
          float boundary=1.-smoothstep(56.,75.,max(abs(vWorld.x),abs(vWorld.z)));
          float alpha = mist * near * far * skim * boundary * (0.18 - vLayer * 0.046);
          if (alpha < 0.004) discard;
          float lamp = lanternIllumination(vWorld);
          vec3 c = mix(vec3(0.17, 0.23, 0.24), vec3(0.3, 0.37, 0.4), mist * 0.6) * uMistTint + vec3(0.48, 0.27, 0.1) * lamp * 0.8 + spellIllumination(vWorld) * 0.3;
          gl_FragColor = vec4(c, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const layers = [0.18, 0.55, 1.05];
    layers.forEach((offset, layer) => {
      const geometry = new THREE.PlaneGeometry(152, 152, 60, 60);
      geometry.rotateX(-Math.PI / 2);

      const p = geometry.getAttribute('position');
      const layerAttr = new Float32Array(p.count).fill(layer);
      for (let i = 0; i < p.count; i++) p.setY(i, terrainHeight(p.getX(i), p.getZ(i)) + offset);
      geometry.setAttribute('aLayer', new THREE.BufferAttribute(layerAttr, 1));
      geometry.computeBoundingSphere();
      this.geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.renderOrder = 1;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    });
  }

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.material.dispose();
    this.group.removeFromParent();
  }
}

/**
 * A handful of soft fog wisps drifting through the middle distance in front of the player.
 * They move visibly, so the air itself feels alive, but stay faint enough never to hide a target.
 */
export class FogWisps {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(time: { value: number }, motion: { value: number }) {
    const random = seededRandom(0x51f7);
    const count = 18;
    const origins = new Float32Array(count * 4);
    const sizes = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const z = SPAWN.z - 6 - random() * 30;
      const x = (random() - 0.5) * 40;
      origins.set([x, terrainHeight(x, z) + 0.8 + random() * 2.6, z, random() * 100], i * 4);
      sizes.set([5 + random() * 8, 1.6 + random() * 2.2], i * 2);
    }
    const source = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(source.index);
    geometry.setAttribute('position', source.getAttribute('position'));
    geometry.setAttribute('uv', source.getAttribute('uv'));
    geometry.setAttribute('wOrigin', new THREE.InstancedBufferAttribute(origins, 4));
    geometry.setAttribute('wSize', new THREE.InstancedBufferAttribute(sizes, 2));
    geometry.instanceCount = count;
    source.dispose();
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: time, uMotion: motion },
      vertexShader: `
        attribute vec4 wOrigin; attribute vec2 wSize; uniform float uTime; uniform float uMotion;
        varying vec2 vUv; varying float vSeed; varying float vDepth; varying float vFade;
        void main(){
          vUv = uv; vSeed = wOrigin.w;
          vec3 center = wOrigin.xyz;
          // Each wisp crosses the clearing on the wind and wraps around, rising and sinking as it goes.
          float travel = mod(center.x + uTime * (0.35 + fract(vSeed) * 0.4) * uMotion + 24.0, 48.0) - 24.0;
          center.x = travel;
          center.y += sin(uTime * 0.2 + vSeed) * 0.35 * uMotion;
          vec4 mv = viewMatrix * vec4(center, 1.0);
          mv.xy += position.xy * wSize;
          vDepth = -mv.z;
          // Fade in and out at the ends of the loop so the wrap is invisible.
          vFade = (1.0 - smoothstep(17.0, 24.0, abs(travel)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vDepth; varying float vFade;
        ${NOISE_GLSL}
        void main(){
          vec2 p = vUv * 2.0 - 1.0;
          float body = 1.0 - smoothstep(0.2, 1.0, length(p * vec2(1.0, 1.6)));
          float wisp = smoothstep(0.35, 0.8, aFbm(vUv * vec2(3.0, 1.6) + vec2(uTime * 0.05, fract(vSeed) * 9.0)));
          float alpha = body * wisp * 0.11 * smoothstep(3.0, 8.0, vDepth) * vFade;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(vec3(0.33, 0.4, 0.43), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.group.removeFromParent();
  }
}

/** Shafts of moonlight slanting down through the canopy into the clearing, slowly shimmering. */
export class MoonShafts {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry = airSections(12);

  constructor(time: { value: number }, motion: { value: number }) {
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...canopyLight, uTime: time, uMotion: motion, uDaylight: INK.uDaylight, uSeed: { value: 0 }, uBody:{value:1} },
      vertexShader: `
        varying vec3 local; varying vec3 world; varying vec3 eye; varying float spacing;
        ${AIR_SECTION_GLSL}
        void main(){
          vec3 axis=vec3(modelViewMatrix[0].z,modelViewMatrix[1].z,modelViewMatrix[2].z);
          local=airSection(position,axis);
          world=(modelMatrix*vec4(local,1.)).xyz;
          eye=(viewMatrix*vec4(world,1.)).xyz;
          spacing=length(axis)*2./12.;
          gl_Position=projectionMatrix*vec4(eye,1.);
        }`,
      fragmentShader: `
        uniform float uTime; uniform float uMotion; uniform float uSeed; uniform float uBody; uniform float uDaylight;
        varying vec3 local; varying vec3 world; varying vec3 eye; varying float spacing;
        ${CANOPY_LIGHT_GLSL}
        ${NOISE_GLSL}
        void main(){
          float distanceToEye=length(eye);
          vec2 across=local.xz;
          float envelope=1.-smoothstep(.22,.97,dot(local,local));
          envelope*=smoothstep(.9,3.3,distanceToEye)*(1.-smoothstep(22.,37.,distanceToEye));
          if(envelope<.009)discard;
          float opening=moonThroughWood(world);
          if(opening<.01)discard;
          // Two neighbouring cuts in the same bank of air. The strength
          // follows forest shadow at every section. Faint dust moves through
          // that light without dragging its boundary away from the branches.
          float tick=uTime*uMotion;
          float sweep=across.x-.32*across.y;
          float window=1.-smoothstep(.07,.37,abs(sweep+.13));
          float sliver=1.-smoothstep(.022,.104,abs(sweep-.38));
          float veil=aNoise(across*2.7+vec2(.05*local.y+.04*tick,uSeed));
          float dust=aNoise(world.xz*.49+vec2(.033*tick,uSeed+world.y*.31));
          float air=(.13+.68*window+.33*sliver)*(.42+.68*veil+.24*dust);
          // Face a shaft end-on and the eye sees it through a longer
          // column. Limit glare there so a threat can enter it in silhouette.
          float travel=spacing*distanceToEye/max(.1,-eye.z);
          float density=.020*uBody*air*envelope*opening;
          float alpha=1.-exp(-density*min(travel,1.4));
          vec3 scatter=mix(vec3(.234,.37,.512),vec3(.84,.65,.37),uDaylight);
          gl_FragColor=vec4(scatter,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const random = seededRandom(0x700d);
    // Surveyed patches of exposed ground in the moon depth pass. Each
    // ellipsoid starts below the floor and leans up toward the same moon
    // as the shadow map. Keep long, quiet sections between misty openings.
    // x, z, half-width, strength, extent along the incoming light
    const sites = PAINTED_WORLD ? [
      [-36.60,21.58,2.55,.92,23],[-29.43,-25.22,2.22,.84,17],
      [-9.84,-35.99,1.51,.62,16],[26.02,-35.57,2.38,.95,20],
      [34.18,3.15,2.47,.82,20],[28.38,22.97,1.80,.94,17],
      [11.21,38.55,2.82,.71,24],[1.48,36.44,2.13,1.16,18],
      [-20.56,-18.75,2.19,.74,24],[9.26,-20.12,2.34,.75,22],
      [18.85,-4.48,2.43,.91,19],[10.84,21.04,2.73,.76,23],
      [-12.74,15.25,1.82,.93,18],[-7.69,-2.04,1.93,.68,19],
      [3.22,-8.73,2.55,.78,20],[4.17,7.69,2.62,.70,21],
    ] : AUTHORED_WORLD ? [[2.5,-11],[-4,-19],[-32,25],[22,-34],[-17,42],[27,9]]
      : [[-7,-6],[2.5,-10],[9,-17],[-3,-20],[-12,-25]];
    this.group.name='Moonlight through the wood';
    for (const [x,z,radius=1.05+random()*1.55,body=.29,height=22+random()*8] of sites) {
      const material = this.material.clone();
      Object.assign(material.uniforms,canopyLight);
      material.uniforms.uTime = time;
      material.uniforms.uMotion = motion;
      material.uniforms.uDaylight = INK.uDaylight;
      material.uniforms.uSeed.value = random() * 50;
      const shaft = new THREE.Mesh(this.geometry, material);
      material.uniforms.uBody.value=body;
      shaft.scale.set(radius,height*.5,radius*.71);
      shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),MOON_DIRECTION);
      shaft.position.set(x,terrainHeight(x,z)-(PAINTED_WORLD?1.64:.35),z).addScaledVector(MOON_DIRECTION,height*.5);
      shaft.renderOrder = 4;
      this.group.add(shaft);
    }
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); });
    this.material.dispose();
    this.geometry.dispose();
    this.group.removeFromParent();
  }
}

/**
 * Pairs of eyes in the dark between distant trees. Each pair opens for a few seconds, blinks,
 * and is gone again: entirely shader-timed, nothing on the CPU.
 */
export class Watchers {
  readonly group = new THREE.Group();
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(time: { value: number }) {
    const random = seededRandom(0xe7e5);
    const pairs = 16;
    const positions: number[] = [];
    const seeds: number[] = [];
    const tints: number[] = [];
    const palette = [[1, 0.62, 0.25], [0.85, 1, 0.45], [1, 0.32, 0.22], [0.6, 0.95, 1]];
    for (let i = 0; i < pairs; i++) {
      const angle = -Math.PI / 2 + (random() - 0.5) * Math.PI * 1.25;
      const radius = 30 + random() * 26;
      const x = SPAWN.x + Math.cos(angle) * radius;
      const z = SPAWN.z + Math.sin(angle) * radius;
      const y = terrainHeight(x, z) + 1.1 + random() * 1.8;
      const gap = 0.16 + random() * 0.1;
      const seed = random() * 100;
      const tint = palette[Math.floor(random() * palette.length)];
      for (const side of [-1, 1]) {
        positions.push(x + side * gap, y, z);
        seeds.push(seed);
        tints.push(...tint);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('aTint', new THREE.Float32BufferAttribute(tints, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: time },
      vertexShader: `
        attribute float aSeed; attribute vec3 aTint; uniform float uTime;
        varying float vAlpha; varying vec3 vTint;
        void main(){
          vTint = aTint;
          float period = 18.0 + fract(aSeed * 7.13) * 22.0;
          float phase = fract((uTime + aSeed * 13.0) / period);
          float open = smoothstep(0.0, 0.04, phase) * (1.0 - smoothstep(0.24, 0.3, phase));
          float blinkAt = fract(aSeed * 3.7) * 0.18 + 0.04;
          float blink = smoothstep(0.0, 0.006, abs(phase - blinkAt));
          vAlpha = open * blink;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(150.0 / -mv.z, 2.0, 6.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha; varying vec3 vTint;
        void main(){
          vec2 p = gl_PointCoord - 0.5; p.y *= 1.9;
          float d = length(p) * 2.0;
          if (d > 1.0 || vAlpha < 0.01) discard;
          gl_FragColor = vec4(vTint * 1.4, exp(-d * d * 5.0) * vAlpha * 0.85);
        }`,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.group.add(this.points);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.group.removeFromParent();
  }
}
