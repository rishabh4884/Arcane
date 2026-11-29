import * as THREE from 'three';

/** The impact is a point on a triangle, so both the flash and the burn can follow a moving limb. */
export interface EmberContact {
  rest: THREE.Vector3;
  point(out: THREE.Vector3): THREE.Vector3;
}

export function emberContact(mesh: THREE.SkinnedMesh, ray: THREE.Ray, limit: number): EmberContact | null {
  const pos = mesh.geometry.getAttribute('position');
  if (!pos.count) return null;
  mesh.updateWorldMatrix(true, true);
  // Only on release. A full raycast skins every triangle; the goblin alone has 130k vertices.
  // Scout consecutive face blocks, refine the four closest patches, and use a real surface
  // vertex for aim-assisted near misses. The ribbon and paint use the same returned contact.
  const indices = mesh.geometry.index, faces = Math.floor((indices?.count ?? pos.count) / 3);
  const id = (i: number) => indices ? indices.getX(i) : i;
  const world = (i: number, out: THREE.Vector3) => mesh.getVertexPosition(i, out).applyMatrix4(mesh.matrixWorld);
  const v = new THREE.Vector3();
  const step = Math.max(1, Math.ceil(faces / 640));
  const patches: { start: number; score: number }[] = [];
  let nearest = -1, best = Infinity;
  for (let start = 0; start < faces; start += step) {
    const n = id(3 * Math.min(faces - 1, start + (step >> 1)));
    world(n, v);
    const depth = ray.direction.dot(v) - ray.direction.dot(ray.origin);
    const score = ray.distanceSqToPoint(v) + depth * 0.002;
    if (depth >= 0 && depth <= limit && score < best) { best = score; nearest = n; }
    if (step === 1 || (patches.length === 4 && patches[3].score <= score)) continue;
    const at = patches.findIndex(p => p.score > score);
    patches.splice(at < 0 ? patches.length : at, 0, { start, score });
    if (patches.length > 4) patches.pop();
  }
  let a = nearest, b = nearest, c = nearest, distance = limit;
  const weights = new THREE.Vector3(1, 0, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const refine = (start: number, end: number) => {
    for (let f = start; f < end; f++) {
      const ia = id(3*f), ib = id(3*f+1), ic = id(3*f+2);
      if (!ray.intersectTriangle(world(ia, va), world(ib, vb), world(ic, vc), false, v)) continue;
      const d = ray.origin.distanceTo(v);
      if (d > distance) continue;
      distance = d; a = ia; b = ib; c = ic;
      THREE.Triangle.getBarycoord(v, va, vb, vc, weights);
    }
  };
  if (step === 1) refine(0, faces);
  else for (const p of patches) {
    const mid = p.start + (step >> 1);
    refine(Math.max(p.start, mid - 48), Math.min(faces, p.start + step, mid + 49));
  }
  if (a < 0) return null;
  const { x, y, z } = weights;
  const rest = new THREE.Vector3().fromBufferAttribute(pos, a).multiplyScalar(x)
    .addScaledVector(v.fromBufferAttribute(pos, b), y).addScaledVector(v.fromBufferAttribute(pos, c), z);
  return { rest, point(out) {
    mesh.getVertexPosition(a, out).multiplyScalar(x);
    if (y) out.addScaledVector(mesh.getVertexPosition(b, v), y);
    if (z) out.addScaledVector(mesh.getVertexPosition(c, v), z);
    return out.applyMatrix4(mesh.matrixWorld);
  } };
}

export const brandUniforms = () => ({ uBrand: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uBrandHeat: { value: 0 } });

/** Rest-space paint shares the figure's existing draw. Only the newest brand carries the active burn. */
export const BRAND_GLSL = /* glsl */`
  uniform vec4 uBrand[3]; uniform float uBrandHeat;
  vec3 brandPaint(vec3 color, vec3 rest) {
    if (uBrand[0].w <= 0.0) return color;
    for (int i = 2; i >= 0; --i) {
      float radius = uBrand[i].w;
      vec3 p = rest - uBrand[i].xyz;
      if (radius <= 0.0 || dot(p,p) > radius * radius) continue;
      p /= radius;
      float grain = sin(p.x*17.0 + p.z*9.0) * sin(p.y*14.0 - p.z*13.0);
      float d = length(p) + grain*0.095;
      float mark = 1.0 - smoothstep(0.72, 0.94, d);
      float fissure = 1.0 - smoothstep(0.06, 0.23, abs(sin(p.y*9.0 + p.x*3.0 + grain*1.7)));
      float heat = i == 0 ? uBrandHeat : 0.0;
      color = mix(color, color * 0.16 + vec3(0.025,0.009,0.004), mark);
      color += vec3(1.55,0.31,0.035) * heat * mark * (fissure + smoothstep(0.5,0.76,d)*0.8);
    }
    return color;
  }`;
