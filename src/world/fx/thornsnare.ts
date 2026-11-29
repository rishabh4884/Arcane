import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { animate, type SpellAnimation, type SpellContext } from '../effects.ts';
import { tube, type V3 } from '../rig/Body.ts';
import { terrainHeight } from '../spatial.ts';
import { clamp01, easeOutCubic, rng } from '../vfx.ts';
import { SNARE_RADIUS, SNARE_SECONDS, SNARE_SNAP, snareCinch, snareWrapTime, type SnareCatch } from '../../spells/snare.ts';

/**
 * Thornsnare in four beats: the soil splits in a ring of lit fissures; bramble vines lash up out of
 * it and coil around the quarry; they cinch and strain for as long as it is held; then they wither,
 * snap and draw back into the earth.
 */

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Draw just the fissures and their broken edges, leaving the painted soil visible between them. */
function soilMaterial(color: THREE.Color, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      uReveal: { value: 0 }, uGlow: { value: 1 }, uFade: { value: 1 }, uSeed: { value: seed },
      uSoil: { value: new THREE.Color('#21180f') }, uLip: { value: new THREE.Color('#5a4630') }, uSap: { value: color.clone() },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uReveal; uniform float uGlow; uniform float uFade; uniform float uSeed;
      uniform vec3 uSoil; uniform vec3 uLip; uniform vec3 uSap; varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p), a = atan(p.y, p.x);
        float edge = (0.8 + 0.1 * sin(a * 6.0 + uSeed) + 0.05 * sin(a * 13.0 - uSeed)) * uReveal;
        if (r > edge) discard;
        // Fissures run out from the centre and one ragged ring cracks across them.
        float bend = a * 4.0 + sin(r * 13.0 + uSeed) * 0.38 + sin(r * 33.0 - a * 3.0) * 0.16;
        float spoke = sin(bend);
        float span = smoothstep(0.05, 0.17, r) * (1.0 - smoothstep(edge - 0.12, edge, r));
        float crack = (1.0 - smoothstep(0.013, 0.064, abs(spoke))) * span;
        float cut = (1.0 - smoothstep(0.047, 0.25, abs(spoke))) * span;
        float lip = (1.0 - smoothstep(0.041, 0.099, abs(spoke - 0.085))) * span;
        vec3 col = mix(uSoil, uLip, lip * 0.78);
        col = mix(col, uSap * (0.42 + 0.72 * uGlow), min(1.0, crack * uGlow));
        float alpha = max(cut * 0.82, crack * 0.95) * uFade;
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
}

/** A low anchor catches the ankles. Uneven, round branches climb in both directions. */
function cageGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const growAlong = (part: THREE.BufferGeometry, path: V3[], start: number, span: number, bark: string) => {
    const grad = part.attributes.grad;
    const rgb = new Float32Array(grad.count * 3), spine = new Float32Array(grad.count * 3);
    const tint = new THREE.Color(bark);
    const axis = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
    const center = new THREE.Vector3();
    let last = -1;
    for (let i = 0; i < grad.count; i++) {
      const u = grad.getX(i), shade = 0.74 + 0.26 * u + 0.06 * Math.sin(i * 2.4);
      if (u !== last) { axis.getPointAt(u, center); last = u; }
      center.toArray(spine, i * 3);
      grad.setX(i, start + span * u);
      rgb.set([tint.r * shade, tint.g * shade, tint.b * shade], i * 3);
    }
    part.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    part.setAttribute('aSpine', new THREE.BufferAttribute(spine, 3));
    parts.push(part);
  };
  for (let i = 0; i < 5; i++) {
    const low = i < 2, start = i * 2.39, turn = (i % 2 ? -1 : 1) * (low ? 3.7 : 5.25 + i * 0.15);
    const delay = low ? i * 0.045 : 0.09 + (i - 2) * 0.055;
    const span = low ? 0.53 : 0.96 - delay;
    const path = (u: number): V3 => {
      const a = start + turn * u + Math.sin(u * 13 + i) * 0.11;
      const radius = 0.94 + (0.82 + (i % 3) * 0.14) * Math.exp(-u * 5.6) + 0.17 * Math.sin(u * 19 + i);
      const rise = (low ? 0.19 + i * 0.11 : 0.67 + (i - 2) * 0.15) * (1 - (1 - u) ** 1.65);
      const y = rise - 0.26 * (1 - u) ** 4 - 0.12 * u ** 8 + 0.10 * Math.sin(9 * u + i) * Math.sin(Math.PI * u);
      return [Math.cos(a) * radius, y, Math.sin(a) * radius * (i === 3 ? 1.18 : 1.02)];
    };
    const vine = Array.from({ length: 11 }, (_, k) => path(k / 10));
    growAlong(tube(vine, u => 0.015 + (low ? 0.132 : 0.17) * (1 - u) ** 0.71,
      { segments: 26, radial: 7, capStart: false, capEnd: false, wobble: 0.23, seed: i * 23 + 7 }), vine, delay, span, i % 2 ? '#7e593a' : '#9a6e4f');
    for (const u of [0.23, 0.43, 0.66, 0.84]) {
      const [x, y, z] = path(u);
      const thorn: V3[] = [[x, y, z], [x * 1.18, y + 0.09, z * 1.18], [x * 1.23, y + 0.23, z * 1.23]];
      growAlong(tube(thorn, [0.08, 0.046, 0.004], { segments: 4, radial: 4, capStart: false, capEnd: false }), thorn, delay + span * u, span * 0.075, '#524033');
    }
  }
  const geometry = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  return geometry;
}

/** Reveal along the bark grain; instancing keeps a whole pack to one vine submission. */
function vineMaterial(sap: THREE.Color): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  material.customProgramCacheKey = () => 'thornsnare-climbing-vines';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSap = { value: sap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float grad; attribute vec2 aWrap; attribute vec3 aSpine; varying vec3 vWrap; varying vec3 vBark;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWrap = vec3(grad, aWrap);
        vBark = position;
        float taper = mix(0.08, 1.0, smoothstep(0.0, 0.10, aWrap.x - grad));
        if (aWrap.x < 0.995) transformed = mix(aSpine, transformed, taper);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWrap; varying vec3 vBark; uniform vec3 uSap;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vWrap.x > vWrap.y) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = sin(vBark.x * 45.0 + vBark.z * 36.0 + vWrap.x * 27.0 + 1.3 * sin(vBark.y * 17.0));
        diffuseColor.rgb *= mix(0.44, 1.1, smoothstep(-0.96, -0.12, grain));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float tip = (1.0 - smoothstep(0.0, 0.058, vWrap.y - vWrap.x)) * vWrap.z;
        float moonEdge = max(0.0, dot(normal, normalize(vec3(-0.52, 0.72, 0.45))));
        totalEmissiveRadiance += diffuseColor.rgb * (0.11 + 0.62 * moonEdge * moonEdge) + uSap * tip * 0.32;`);
  };
  return material;
}

const DIRT = new THREE.Color('#8e7454'), DUST = new THREE.Color('#655642');
const UP = new THREE.Vector3(0, 1, 0);

/** Opaque clods rise just once at the tear; one little batch, no additional shadow pass. */
function brokenEarth(at: THREE.Vector3, random: () => number) {
  const count = 12;
  const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: '#a59068', roughness: 1, flatShading: true }), count);
  const clods = Array.from({ length: count }, (_, i) => {
    const a = i * 2.39996, r = 0.75 + random() * (SNARE_RADIUS - 0.72);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const pale = new THREE.Color('#88744f').lerp(new THREE.Color('#bea176'), random());
    mesh.setColorAt(i, pale);
    return { x, z, y: terrainHeight(at.x + x, at.z + z) - at.y, angle: a, size: 0.11 + random() * 0.24, lag: random() * 0.15 };
  });
  mesh.name = 'Thornsnare broken earth';
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.Object3D();
  return { mesh, update(since: number) {
    mesh.visible = since >= 0 && since < 1.15;
    if (!mesh.visible) return;
    const sink = easeOutCubic((since - 0.88) / 0.27);
    for (let i = 0; i < count; i++) {
      const c = clods[i];
      const rise = easeOutCubic((since - c.lag) / 0.19);
      pose.position.set(c.x, c.y + c.size * (rise * 0.64 - 0.72 - sink), c.z);
      pose.rotation.set(0.28 + rise * 0.63, c.angle, -0.35 * rise);
      pose.scale.set(c.size * 1.28, c.size * 0.65, c.size * 0.72);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  } };
}

export function thornsnare(target: THREE.Vector3, color: THREE.Color, ctx: SpellContext): SpellAnimation {
  const group = new THREE.Group();
  group.name = 'Thornsnare';
  const at = (ctx.targets?.[0] ?? target).clone();
  at.y = terrainHeight(at.x, at.z);
  group.position.copy(at);
  const seed = Math.floor(at.x * 131 + at.z * 71 + 7);
  const random = rng(seed);

  const soilGeo = new THREE.PlaneGeometry(SNARE_RADIUS * 2.48, SNARE_RADIUS * 2.48, 8, 8).rotateX(-Math.PI / 2);
  const p = soilGeo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, terrainHeight(at.x + p.getX(i), at.z + p.getZ(i)) - at.y + 0.032);
  const soil = new THREE.Mesh(soilGeo, soilMaterial(color, random() * 6.28));
  soil.renderOrder = 2;
  group.add(soil);
  const earth = brokenEarth(at, random);
  group.add(earth.mesh);

  const life = SNARE_SNAP + SNARE_SECONDS + 0.45;
  let clock = 0, built = false;
  const preview: SnareCatch = { foot: at, radius: 0.63, height: 2.1, remaining: () => Math.max(0, SNARE_SNAP + SNARE_SECONDS - clock) };
  const catches = ctx.snares ?? [preview];
  const cages: { target: SnareCatch; growFor: number; releasedAt?: number; releasedProgress: number }[] = [];
  let roots: THREE.InstancedMesh | undefined;
  let wrap: THREE.InstancedBufferAttribute | undefined;
  const pose = new THREE.Object3D(), dustPoint = new THREE.Vector3();
  return animate(group, life, (_t, age) => {
    clock = age;
    const since = age - SNARE_SNAP, m = soil.material.uniforms;
    m.uReveal.value = easeOutCubic(age / SNARE_SNAP);
    m.uGlow.value = since < 0 ? 0.18 + 0.6 * (age / SNARE_SNAP) : 0.08 + 1.25 * Math.exp(-since * 7);
    m.uFade.value = clamp01((0.85 - since) * 2.1);
    soil.visible = m.uFade.value > 0;
    if (since < 0) return;
    earth.update(since);
    if (!built) {
      built = true;
      if (catches.length) {
        const geometry = cageGeometry();
        wrap = new THREE.InstancedBufferAttribute(new Float32Array(catches.length * 2), 2).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('aWrap', wrap);
        roots = new THREE.InstancedMesh(geometry, vineMaterial(color), catches.length);
        roots.name = 'Thornsnare leg cages';
        roots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        roots.frustumCulled = false;
        group.add(roots);
        for (const target of catches) {
          cages.push({ target, growFor: snareWrapTime(target.height, target.radius), releasedProgress: 0 });
          ctx.particles?.burst(target.foot, 5, { direction: UP, spread: 0.8, speed: 2.1, radius: target.radius, size: 0.08, ttl: 0.53, color: DIRT, gravity: 9, style: 'spark' });
        }
      }
    }
    if (!roots || !wrap) return;
    let active = 0;
    for (let i = 0; i < cages.length; i++) {
      const cage = cages[i], body = cage.target;
      const progress = clamp01(since / cage.growFor);
      if (cage.releasedAt === undefined && body.remaining() <= 0) {
        cage.releasedAt = age;
        cage.releasedProgress = progress;
        dustPoint.copy(body.foot).y += 0.22;
        ctx.particles?.burst(dustPoint, 5, { speed: 1.6, radius: body.radius, size: 0.065, ttl: 0.39, color: DIRT, gravity: 7, style: 'spark' });
      }
      const release = cage.releasedAt === undefined ? 0 : clamp01((age - cage.releasedAt) / 0.24);
      if (release >= 1) continue;
      const winding = cage.releasedAt === undefined ? progress : cage.releasedProgress;
      const close = snareCinch(winding) * (1 - release);
      const width = Math.max(0.27, body.radius) * (1.34 - 0.33 * close + 0.14 * release);
      pose.position.copy(body.foot).sub(at);
      pose.rotation.y = i * 2.39;
      pose.scale.set(width, Math.min(3.5, body.height * 0.67) * (1 - 0.24 * release), width);
      pose.updateMatrix(); roots.setMatrixAt(active, pose.matrix);
      wrap.setXY(active++, (0.13 + 0.87 * winding) * (1 - easeOutCubic(release)), (1 - close) * (1 - release));
    }
    roots.count = active;
    roots.instanceMatrix.needsUpdate = active > 0;
    wrap.needsUpdate = active > 0;
  }, SNARE_SNAP, () => {
    ctx.mist?.burst(at, 6, { speed: 1.35, direction: UP, spread: 1.1, color: DUST, size: 0.62, sizeEnd: 1.7, alpha: 0.32, ttl: 0.75, drag: 1.5, style: 'mist' });
    ctx.light?.(at, color, 4.5, 0.26, 7);
    ctx.screen?.shake(0.13);
  }, () => { roots?.dispose(); earth.mesh.dispose(); });
}
