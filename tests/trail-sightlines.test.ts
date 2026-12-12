import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS, trialLevel } from '../src/game/campaign';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';
import { SPAWN, intersectObstacle, terrainHeight } from '../src/world/spatial';
import { soilSurface } from '../src/world/woodlandLayout';

// Overlap the walking volumes along the entire tread, including later bends
// that double back near the same landmark. Allow ground detail and high arches.
const walk = banks.map(({ x, z }, i) => {
  const y = soilSurface(x, z);
  const box = new THREE.Box3(new THREE.Vector3(x - 1, y + .1, z - 1), new THREE.Vector3(x + 1, y + 2, z + 1));
  return { box, station: 1 + i / (banks.length - 1) * (LEVELS.length - 1) };
});

function firstObstruction(mesh: THREE.Mesh, samples = walk) {
  const bounds = new THREE.Box3().setFromObject(mesh);
  const nearby = samples.filter(({ box }) => box.intersectsBox(bounds));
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

it.each(['hollow', 'widow'] as const)('frames the %s trial without planting a support in front of the actor', kind => {
  const particles = new ParticleSystem(1);
  const obstacles: ForestEnvironment['obstacles'] = [];
  const site = new Regions({ obstacles } as ForestEnvironment, particles, particles);
  const box = new THREE.Box3(
    new THREE.Vector3(SPAWN.x - 2.6, -5, SPAWN.z - 10),
    new THREE.Vector3(SPAWN.x + 2.6, 10, SPAWN.z),
  );
  try {
    site.buildDressing(regionFor(trialLevel(kind)));
    site.group.updateMatrixWorld(true);
    const support = site.group.getObjectByName(kind === 'hollow' ? 'Bound hazel lantern forks' : 'Split hazel carrying the nursery silk');
    expect(support).toBeInstanceOf(THREE.Mesh);
    expect(firstObstruction(support as THREE.Mesh, [{ box, station: 0 }])).toBeUndefined();
  } finally {
    site.clear();
    particles.dispose();
  }
});

describe('walking through planted landmarks', () => {
  it.each(['stile', 'market', 'warcamp', 'bower', 'coils', 'loom', 'antlerhall', 'bellmeadow', 'bellfields', 'lastflower'] as const)('keeps the lane through %s clear', piece => {
    const stop = LEVELS.find(level => regionFor(level).set === piece)!;
    const particles = new ParticleSystem(1);
    const obstacles: ForestEnvironment['obstacles'] = [];
    const site = new Regions({ obstacles } as ForestEnvironment, particles, particles);
    try {
      site.placeLandmark(piece, stop.id*7919, landmarkMatrix(stop));
      site.group.updateMatrixWorld(true);
      let meshes = 0;
      site.group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        meshes++;
        const station = firstObstruction(object);
        expect(station, `${object.name || piece} crosses the walking lane at ${station}`).toBeUndefined();
      });
      expect(meshes).toBeGreaterThan(0);
      if (piece === 'bellfields') expect(site.group.getObjectsByProperty('name', 'Watch bell')).toHaveLength(16);
      const counts: Partial<Record<typeof piece, number>> = { market:6, warcamp:4, bower:7, lastflower:1 };
      const count = counts[piece];
      if (count) {
        site.setOnTrail(true);
        site.setOnTrail(true);
        expect(obstacles).toHaveLength(count);
        for (const foot of obstacles) {
          expect(foot.detour).toBe(true);
          if(piece==='lastflower'){
            const from=new THREE.Vector3(foot.x,terrainHeight(foot.x,foot.z)+3,foot.z);
            const ray=new THREE.Ray(from,new THREE.Vector3(0,-1,0));
            expect(intersectObstacle(ray,foot,5)).toBeNull();
          }
          const gap = Math.min(...banks.map(({x,z}) => Math.hypot(x-foot.x,z-foot.z) - foot.radius));
          expect(gap).toBeGreaterThan(1);
        }
        site.setOnTrail(false);
        expect(obstacles).toHaveLength(0);
        site.setOnTrail(true);
      }
    } finally {
      site.clear();
      particles.dispose();
    }
    expect(obstacles).toHaveLength(0);
  });
});
