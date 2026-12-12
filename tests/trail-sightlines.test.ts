import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';

// Overlap the walking volumes along the entire tread, including later bends
// that double back near the same landmark. Allow ground detail and high arches.
const walk = banks.map(({ x, z }, i) => {
  const y = soilSurface(x, z);
  const box = new THREE.Box3(new THREE.Vector3(x - 1, y + .1, z - 1), new THREE.Vector3(x + 1, y + 2, z + 1));
  return { box, station: 1 + i / (banks.length - 1) * (LEVELS.length - 1) };
});

function firstObstruction(mesh: THREE.Mesh) {
  const bounds = new THREE.Box3().setFromObject(mesh);
  const nearby = walk.filter(({ box }) => box.intersectsBox(bounds));
  if (!nearby.length) return;

  // Check actual triangles. A shelter can put a rope across the trail with
  // both of its stakes clear, and an arch can safely span the entire lane.
  const { index, attributes: { position } } = mesh.geometry;
  const triangle = new THREE.Triangle();
  const corners = [triangle.a, triangle.b, triangle.c];
  const vertex = (v: THREE.Vector3, i: number) =>
    v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    vertex(triangle.a, i);
    vertex(triangle.b, i + 1);
    vertex(triangle.c, i + 2);
    bounds.setFromPoints(corners);
    for (const { box, station } of nearby) {
      if (box.intersectsBox(bounds) && box.intersectsTriangle(triangle)) return station.toFixed(2);
    }
  }
}

describe('walking through planted landmarks', () => {
  it.each(['stile', 'market', 'antlerhall', 'bellmeadow'] as const)('keeps the lane through %s clear', piece => {
    const stop = LEVELS.find(level => regionFor(level).set === piece)!;
    const particles = new ParticleSystem(1);
    const obstacles: ForestEnvironment['obstacles'] = [];
    const site = new Regions({ obstacles } as ForestEnvironment, particles, particles);
    try {
      site.placeLandmark(piece, regionFor(stop).seed, landmarkMatrix(stop));
      site.group.updateMatrixWorld(true);
      let meshes = 0;
      site.group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        meshes++;
        const station = firstObstruction(object);
        expect(station, `${object.name || piece} crosses the walking lane at ${station}`).toBeUndefined();
      });
      expect(meshes).toBeGreaterThan(0);
    } finally {
      site.clear();
      particles.dispose();
    }
  });
});
