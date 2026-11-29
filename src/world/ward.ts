import * as THREE from 'three';

/** One planted disc. Rendering and collision use the same centre, normal and radius. */
export const WARD_RADIUS = 1.75;
export interface Ward {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  contact: THREE.Vector3;
  strikes: number;
}

export function crossWard(ward: Ward, from: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3): boolean {
  const start = out.subVectors(from, ward.center).dot(ward.normal);
  const end = out.subVectors(to, ward.center).dot(ward.normal);
  if (start < 0 || end > 0 || start <= end) return false;
  out.lerpVectors(from, to, start / (start - end));
  return out.distanceToSquared(ward.center) <= WARD_RADIUS * WARD_RADIUS;
}
