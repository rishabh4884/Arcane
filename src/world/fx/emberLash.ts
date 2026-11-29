import * as THREE from 'three';
import { animate, type SpellAnimation, type SpellContext } from '../effects.ts';
import { terrainHeight } from '../spatial.ts';
import { clamp01, easeOutCubic } from '../vfx.ts';
import { INK } from '../render/InkPaint.ts';

/** An inked ribbon with a travelling loop. Fire and smoke rise from the contact, not radially. */

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Shared: noise, the drawing counter and the ink-and-paint banding of a shape field s (> 0 inside). */
const DRAWN = /* glsl */`
  uniform float uTime;
  uniform float uLine;
  uniform vec2 uResolution;
  float fh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
  // The drawing number: a new drawing twelve times a second.
  float drawingOf(float rate) { return floor(uTime * rate); }
  vec2 drawingSeed(float d) { return vec2(fh(vec2(d, 1.37)), fh(vec2(d, 7.91))) * 37.0; }
  // Colours are designed in sRGB, as paint is mixed; the frame is composed in linear light.
  vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
  vec4 inkFire(float s) {
    float px = max(fwidth(s), 1e-5);
    float dpx = s / px;
    float line = uLine * max(uResolution.y / 1080.0, 0.6);
    float outer = clamp(dpx + 0.5, 0.0, 1.0);
    float ink = outer * (1.0 - clamp(dpx - line + 0.5, 0.0, 1.0));
    float mid = smoothstep(0.24 - px, 0.24 + px, s);
    float core = smoothstep(0.56 - px, 0.56 + px, s);
    vec3 col = srgb(vec3(0.74, 0.16, 0.05));
    col = mix(col, srgb(vec3(0.99, 0.5, 0.12)), mid);
    col = mix(col, srgb(vec3(1.0, 0.88, 0.52)), core);
    col = mix(col, srgb(vec3(0.24, 0.05, 0.02)), ink);
    return vec4(col, outer);
  }`;

/** The lash: a camera-facing ribbon; uv.x runs hand → tip, uv.y across. */
function whipMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { uTime: { value: 0 }, uLine: { value: 1.8 }, uResolution: INK.uResolution, uBurn: { value: 0 }, uTension: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uBurn; uniform float uTension;
      varying vec2 vUv;
      ${DRAWN}
      void main() {
        vec2 sd = drawingSeed(drawingOf(12.0));
        float x = vUv.x;
        float y = vUv.y * 2.0 - 1.0;
        float grain = fn(vec2(x * 12.0, 3.0) + sd);
        float k = x * 13.0 - uTime * 17.0 + grain * 0.65;
        float tuft = (1.0 - fract(k)) * smoothstep(0.0, 0.16, fract(k));
        float edge = 0.50 + 0.22 * grain + tuft * 0.33 * step(0.0, y);
        float s = 1.0 - abs(y + (grain - 0.5) * 0.26) / edge;
        // Strongest at the moving bend, thinning to a fine point rather than a round bolt head.
        s *= 0.80 + 0.40 * smoothstep(0.52, 0.93, x);
        s -= 0.9 * smoothstep(0.94, 1.0, x);
        s -= uBurn * (0.64 + 0.37 * grain + 0.42 * smoothstep(0.1, 0.9, x));
        vec4 c = inkFire(s);
        if (c.a < 0.01) discard;
        c.rgb += srgb(vec3(1.0, 0.68, 0.27)) * (0.22 + 0.38 * uTension) * smoothstep(0.52, 0.91, s);
        gl_FragColor = c;
        #include <colorspace_fragment>
      }`,
  });
}

/** A tongue of flame standing up: a teardrop splitting into licks at the top, tossing off flame bits. */
function tongueMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uLine: { value: 2.4 }, uResolution: INK.uResolution, uLife: { value: 0 }, uSeed: { value: seed } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uLife; uniform float uSeed;
      varying vec2 vUv;
      ${DRAWN}
      void main() {
        float d = drawingOf(12.0);
        vec2 sd = drawingSeed(d + uSeed * 13.0);
        float y = vUv.y;
        float x = vUv.x - 0.5;
        // Leaning and redrawn: each drawing bends the tongue a little differently.
        float bend = (fn(vec2(y * 2.5, uSeed * 7.0) + sd) - 0.5) * 0.42 * y;
        float w = 0.44 * pow(max(1.0 - y, 0.0), 0.85) * (0.5 + 0.5 * smoothstep(0.0, 0.22, y));
        float s = (w - abs(x - bend)) / 0.44;
        // The top splits into licks.
        float split = fn(vec2(x * 7.0 + uSeed, y * 2.2) + sd);
        s -= smoothstep(0.42, 0.95, y) * split * 0.42;
        // Flame bits tossed off the top, climbing and shrinking from drawing to drawing.
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          float ph = fract(d * 0.19 + fi * 0.5 + uSeed);
          vec2 c = vec2(bend + (fh(vec2(fi, uSeed + floor(d * 0.19 + fi * 0.5))) - 0.5) * 0.3, 0.72 + ph * 0.26);
          float r = 0.075 * (1.0 - ph);
          vec2 q = vUv - vec2(0.5, 0.0) - c; q.y *= 0.7;
          s = max(s, (r - length(q)) / 0.12 * step(0.01, r));
        }
        // Life: the tongue swells up, then burns down to nothing.
        s = s * (0.45 + 0.55 * uLife) - (1.0 - uLife) * 0.5;
        vec4 col = inkFire(s);
        if (col.a < 0.01) discard;
        gl_FragColor = col;
        #include <colorspace_fragment>
      }`,
  });
}

/** A small, long snap drawn across the direction of the tip. */
function burstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uLine: { value: 2.6 }, uResolution: INK.uResolution, uLife: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uLife;
      varying vec2 vUv;
      ${DRAWN}
      void main() {
        float d = drawingOf(24.0);
        vec2 sd = drawingSeed(d);
        vec2 p = (vUv - 0.5) * 2.0;
        float a = atan(p.y, p.x);
        float r = length(p);
        float spikes = 6.0;
        float k = a / 6.28318 * spikes + sd.x;
        float t = abs(fract(k) - 0.5) * 2.0;
        float reach = mix(0.95, 0.42, t) * (0.75 + 0.35 * fh(vec2(floor(k), sd.y)));
        float s = (reach * uLife - r) / 0.6;
        vec4 col = inkFire(s * 1.3);
        if (col.a < 0.01) discard;
        gl_FragColor = col;
        #include <colorspace_fragment>
      }`,
  });
}

/** The scorch: a hard-edged char with an ink rim, embers winking in it while it is hot. */
function scorchMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4,
    uniforms: { uTime: { value: 0 }, uLine: { value: 2 }, uResolution: INK.uResolution, uHeat: { value: 0 }, uSpread: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform float uHeat; uniform float uSpread; uniform float uOpacity;
      varying vec2 vUv;
      ${DRAWN}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float edge = (0.55 + 0.35 * fn(p * 2.6 + 4.0) + 0.12 * fn(p * 7.0)) * uSpread;
        float s = (edge - r) / 0.4;
        float px = max(fwidth(s), 1e-5);
        float body = clamp(s / px + 0.5, 0.0, 1.0);
        if (body < 0.01) discard;
        float rim = body * (1.0 - clamp(s / px - uLine * max(uResolution.y / 1080.0, 0.6) + 0.5, 0.0, 1.0));
        vec3 col = mix(srgb(vec3(0.06, 0.045, 0.035)), srgb(vec3(0.02, 0.015, 0.012)), rim);
        // Embers: hard little coals that wink on and off from drawing to drawing as the char cools.
        float d = drawingOf(8.0);
        vec2 cell = floor(vUv * 26.0);
        float coal = step(0.9 - uHeat * 0.12, fh(cell + d * 0.013)) * step(length(fract(vUv * 26.0) - 0.5), 0.28) * step(0.25, s);
        col = mix(col, mix(srgb(vec3(0.85, 0.25, 0.05)), srgb(vec3(1.0, 0.7, 0.3)), fh(cell)), coal * uHeat);
        gl_FragColor = vec4(col, body * uOpacity * 0.86);
        #include <colorspace_fragment>
      }`,
  });
}

function below(ctx: SpellContext, depth: number, side: number): THREE.Vector3 {
  const cam = ctx.cameraPosition ?? new THREE.Vector3(0, 1.8, 10);
  const half = Math.tan(THREE.MathUtils.degToRad((ctx.fov ?? 64) / 2)) * depth;
  return cam.clone().add(new THREE.Vector3(side * half * 0.45, -half * 0.9, -depth).applyQuaternion(ctx.cameraQuaternion));
}

const SEGMENTS = 48;
const LOAD = 0.032, RECOIL = 0.25;
const HOT = new THREE.Color('#ffc077'), COAL = new THREE.Color('#ff732b'), ASH = new THREE.Color('#8b7668');
const UP = new THREE.Vector3(0, 1, 0);

export function emberLash(origin: THREE.Vector3, target: THREE.Vector3, _color: THREE.Color, ctx: SpellContext): SpellAnimation {
  const group = new THREE.Group();
  const handSide = ctx.hand === 'left' ? -1 : 1;
  const hand = ctx.lash || !ctx.cameraPosition ? origin.clone() : below(ctx, 1.15, handSide);
  const eye = ctx.cameraPosition?.clone() ?? new THREE.Vector3(0, 1.8, 10);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ctx.cameraQuaternion);
  const up = UP.clone().applyQuaternion(ctx.cameraQuaternion);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.cameraQuaternion);
  const fov = Math.tan(THREE.MathUtils.degToRad((ctx.fov ?? 64) / 2));
  const toTip = target.clone().sub(eye);
  const depth = ctx.depth ?? Math.max(1, toTip.dot(forward));
  const rayX = toTip.dot(right) / (depth * fov), rayY = toTip.dot(up) / (depth * fov);
  const side = rayX * handSide > 0.44 ? -handSide : handSide;
  const lift = rayY > 0.48 ? -1 : 1;
  const surface = ctx.lash?.surface ?? 'ground';
  const grounded = surface === 'ground', solid = surface !== 'air';
  const strike = LOAD + THREE.MathUtils.clamp(hand.distanceTo(target) / 180, 0.119, 0.184);
  const total = strike + (grounded ? 1.85 : solid ? 0.62 : RECOIL);
  const impactSize = THREE.MathUtils.clamp(depth * 0.065, 0.42, 1.9);
  const centers = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3());
  const positions = new Float32Array((SEGMENTS + 1) * 2 * 3);
  const uvs = new Float32Array((SEGMENTS + 1) * 2 * 2);
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    uvs.set([i / SEGMENTS, 0, i / SEGMENTS, 1], i * 4);
    if (i < SEGMENTS) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  const vertices = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const whipMat = whipMaterial();
  const whip = new THREE.Mesh(geometry, whipMat);
  whip.name = 'Ember Lash ribbon';
  whip.frustumCulled = false;
  whip.renderOrder = 8;
  group.add(whip);

  const burstMat = burstMaterial();
  const burst = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), burstMat);
  burst.name = 'Ember Lash snap';
  burst.visible = false;
  burst.renderOrder = 11;
  group.add(burst);

  const flames = Array.from({ length: grounded ? 3 : solid ? 1 : 0 }, (_, i) => {
    const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), tongueMaterial(0.19 + i * 0.37));
    flame.name = 'Ember Lash contact flame';
    flame.visible = false;
    flame.renderOrder = 10;
    if (grounded) {
      const angle = (i / 3) * Math.PI * 2;
      flame.position.set(target.x + Math.cos(angle) * 0.32, 0, target.z + Math.sin(angle) * 0.32);
      flame.position.y = terrainHeight(flame.position.x, flame.position.z) + 0.025;
    }
    group.add(flame);
    return flame;
  });
  const scorch = grounded ? new THREE.Mesh(new THREE.PlaneGeometry(2.25, 2.25).rotateX(-Math.PI / 2), scorchMaterial()) : null;
  if (scorch) {
    scorch.name = 'Ember Lash ground scorch';
    scorch.position.set(target.x, ctx.groundY + 0.035, target.z);
    scorch.visible = false;
    group.add(scorch);
  }

  const toEye = new THREE.Vector3(), tangent = new THREE.Vector3(), normal = new THREE.Vector3();
  const sparkAt = new THREE.Vector3(), sparkDir = new THREE.Vector3();
  let snapAngle = 0, drawing = -1, smoked = false;
  const contactPoint = () => {
    ctx.lash?.contact?.point(target);
    toEye.copy(ctx.cameraPosition ?? eye).sub(target).normalize();
    // Keep the short flash/lick in front of the surface; the actual brand stays on the skin.
    sparkAt.copy(target).addScaledVector(toEye, 0.04);
    return sparkAt;
  };
  const drawRibbon = (age: number) => {
    const travel = clamp01((age - LOAD) / (strike - LOAD));
    const recoil = clamp01((age - strike) / RECOIL);
    const reach = 0.09 + 0.91 * Math.pow(travel, 1.45) - 0.65 * easeOutCubic(recoil);
    const gate = Math.sin(travel * Math.PI);
    const coil = (0.40 + 0.60 * easeOutCubic(travel)) * (1 - 0.67 * recoil);
    const tension = clamp01((travel - 0.72) / 0.28);
    const tipX = 0.37 * gate + 0.09 * (1 - travel) - 0.19 * Math.sin(recoil * Math.PI);
    const tipY = 0.22 * gate + 0.11 * (1 - travel) + 0.14 * Math.sin(recoil * Math.PI);
    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS;
      const p = centers[i].lerpVectors(hand, target, u * reach);
      // In view-sized units so the loop is legible even when hand and target are on the same ray.
      const scale = Math.max(0.16, normal.subVectors(p, eye).dot(forward)) * fov;
      const bend = Math.sin(u * Math.PI) * coil * (1 - tension * (0.12 + u * 0.42));
      const phase = (1.09 * u - 0.74 * travel - 0.53 * recoil) * Math.PI * 2;
      p.addScaledVector(right, side * scale * (bend * (0.21 + 0.31 * Math.cos(phase)) + u * u * tipX));
      p.addScaledVector(up, lift * scale * (bend * (0.12 + 0.25 * Math.sin(phase)) + u * u * tipY));
    }
    for (let i = 0; i <= SEGMENTS; i++) {
      const p = centers[i], u = i / SEGMENTS;
      tangent.subVectors(centers[Math.min(i + 1, SEGMENTS)], centers[Math.max(i - 1, 0)]);
      toEye.subVectors(ctx.cameraPosition ?? eye, p);
      normal.crossVectors(tangent, toEye);
      if (normal.lengthSq() < 1e-10) normal.copy(right);
      const scale = Math.max(0.16, -toEye.dot(forward)) * fov;
      const width = scale * (0.022 + 0.033 * Math.sin(u * Math.PI)) * (1 - 0.67 * u) * (1 - 0.28 * recoil);
      normal.normalize().multiplyScalar(width);
      vertices.setXYZ(i * 2, p.x + normal.x, p.y + normal.y, p.z + normal.z);
      vertices.setXYZ(i * 2 + 1, p.x - normal.x, p.y - normal.y, p.z - normal.z);
    }
    vertices.needsUpdate = true;
    whipMat.uniforms.uTime.value = age;
    whipMat.uniforms.uBurn.value = recoil;
    whipMat.uniforms.uTension.value = tension * (1 - recoil);
  };
  drawRibbon(0);

  return animate(group, total, (_t, age) => {
    if (age >= total) return;
    const since = age - strike;
    contactPoint();
    whip.visible = since < RECOIL;
    if (whip.visible) {
      drawRibbon(age);
      const next = Math.floor(age * 12);
      if (next !== drawing && age > LOAD && since < 0.16) {
        drawing = next;
        const bend = centers[Math.round(SEGMENTS * (0.36 + 0.35 * clamp01(age / strike)))];
        ctx.particles?.emit({ x: bend.x, y: bend.y, z: bend.z, vx: right.x * side * 0.35, vy: 0.8, vz: right.z * side * 0.35, color: COAL, size: impactSize * 0.05, ttl: 0.31, gravity: -0.6, style: 'spark' });
      }
      if (since < 0) ctx.illuminate?.(2, centers[Math.round(SEGMENTS * 0.88)], COAL, 0.5, 5);
    }
    if (since < 0) return;

    burst.visible = since < 0.105;
    if (burst.visible) {
      const t = since / 0.105, size = impactSize * (solid ? 1 : 0.55) * (0.80 + 0.55 * easeOutCubic(t));
      burst.position.copy(sparkAt);
      burst.quaternion.copy(ctx.cameraQuaternion);
      burst.rotateZ(snapAngle);
      burst.scale.set(size * 1.30, size * 0.76, 1);
      burstMat.uniforms.uTime.value = since;
      burstMat.uniforms.uLife.value = 1.10 - 0.57 * t;
    }
    for (let i = 0; i < flames.length; i++) {
      const flame = flames[i], t = since - 0.032 * i, life = grounded ? 0.95 : 0.44;
      flame.visible = t >= 0 && t < life;
      if (!flame.visible) continue;
      if (!grounded) flame.position.copy(sparkAt);
      const heat = Math.min(1, 0.57 + t / 0.12) * clamp01(1 - (t - 0.06) / (life - 0.06));
      flame.quaternion.copy(ctx.cameraQuaternion);
      flame.scale.set(impactSize * (0.9 + i * 0.12), impactSize * (0.95 + i * 0.19) * (0.75 + 0.85 * heat), 1);
      flame.material.uniforms.uTime.value = since;
      flame.material.uniforms.uLife.value = heat;
    }
    if (scorch) {
      scorch.visible = true;
      scorch.material.uniforms.uTime.value = since;
      scorch.material.uniforms.uSpread.value = 0.57 + 0.43 * easeOutCubic(since / 0.27);
      scorch.material.uniforms.uHeat.value = clamp01(1 - since / 1.19);
      scorch.material.uniforms.uOpacity.value = clamp01((total - age) / 0.40);
    }
    if (solid && !smoked && since >= 0.12) {
      smoked = true;
      ctx.mist?.burst(sparkAt, grounded ? 4 : 2, { direction: UP, spread: 0.35, speed: 0.68, radius: impactSize * 0.19, color: ASH, size: 0.30 * impactSize, sizeEnd: impactSize, alpha: 0.34, ttl: 0.66, style: 'mist' });
    }
    if (solid && since < 0.5) ctx.illuminate?.(2, sparkAt, HOT, Math.exp(-since * 8) * 1.15, 7);
  }, strike, () => {
    contactPoint();
    drawRibbon(strike);
    tangent.subVectors(centers[SEGMENTS], centers[SEGMENTS - 2]).normalize();
    snapAngle = Math.atan2(tangent.dot(up), tangent.dot(right));
    sparkDir.copy(tangent).multiplyScalar(0.55).addScaledVector(UP, 0.72).addScaledVector(toEye.copy(eye).sub(target).normalize(), 0.6).normalize();
    ctx.particles?.burst(sparkAt, solid ? 9 : 3, { direction: sparkDir, spread: 0.44, speed: 3.4, color: HOT, size: impactSize * 0.10, ttl: 0.33, drag: 2, gravity: 2.5, style: 'spark' });
    if (solid) {
      ctx.light?.(sparkAt, HOT, 8.5, 0.24, 8);
      ctx.screen?.shake(0.14);
    }
  });
}
