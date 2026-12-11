import * as THREE from 'three';

/** Sections through a unit sphere. The vertex shader turns them perpendicular
 * to the view *after* the volume has been stretched into a bank or a shaft.
 * Each section then intersects trunks, feet and soil at its own scene depth. */
export function airSections(count: number): THREE.InstancedBufferGeometry {
  const vertices: number[] = [], indices: number[] = [];
  const sides = 14;
  for (let i = 0; i < count; ++i) {
    const z = (i + .5) * 2 / count - 1;
    const radius = Math.sqrt(1 - z * z), centre = vertices.length / 3;
    vertices.push(0, 0, z);
    for (let j = 0; j < sides; ++j) {
      const angle = 2 * Math.PI * j / sides;
      vertices.push(radius * Math.cos(angle), radius * Math.sin(angle), z);
      indices.push(centre, centre + 1 + j, centre + 1 + (j + 1) % sides);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.instanceCount = 1;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  return geometry;
}

export const AIR_SECTION_GLSL = `
  vec3 airSection(vec3 p, vec3 depthAxis) {
    vec3 towardEye = normalize(depthAxis);
    vec3 guide = abs(towardEye.y) < .8 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
    vec3 across = normalize(cross(guide,towardEye));
    return across*p.x + cross(towardEye,across)*p.y + towardEye*p.z;
  }`;
