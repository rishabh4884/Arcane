import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import { chapelFootings, chapelWater } from '../src/world/chapelBank';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';
import { terrainHeight } from '../src/world/spatial';

const stop = LEVELS.find(level => regionFor(level).set === 'chapel')!;
const frame = landmarkMatrix(stop);

function placeChapel() {
  // Keep an unrelated obstacle in the live encounter list during cleanup.
  const tree = { x: 1, z: 1, radius: 1, height: 9 };
  const obstacles = [tree];
  const particles = new ParticleSystem(1);
  const chapel = new Regions({ obstacles } as ForestEnvironment, particles, particles);
  chapel.placeLandmark('chapel', regionFor(stop).seed, frame);
  chapel.group.updateMatrixWorld(true);
  particles.dispose();
  return { chapel, obstacles, tree };
}

describe('the Drowned Chapel on the Mirefen bend', () => {
  it('sinks the entire perimeter of the water plane into the bank and leaves a real pool', () => {
    const { chapel } = placeChapel();
    const water = chapel.group.getObjectByName('Still water under the missing bell') as THREE.Mesh;
    const { position, depth, uv } = water.geometry.attributes;
    const p = new THREE.Vector3();
    let deepest = 0, bank = Infinity, error = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(water.matrixWorld);
      const measured = p.y - soilSurface(p.x, p.z);
      deepest = Math.max(deepest, measured);
      error = Math.max(error, Math.abs(p.y - chapelWater),
        Math.abs(measured - depth.getX(i) * water.matrixWorld.elements[5]));
      if ([uv.getX(i), uv.getY(i)].some(v => v === 0 || v === 1)) bank = Math.min(bank, -measured);
    }
    chapel.clear();
    expect(error).toBeLessThan(.001);
    expect(bank).toBeGreaterThan(0);
    expect(deepest).toBeGreaterThan(.25);
  });

  it('anchors every obstacle in actual masonry while leaving an opening through the arch', () => {
    const { chapel } = placeChapel();
    const stone = chapel.group.getObjectByName('Lily door and the flooded steps')!;
    for (const { x, z, height } of chapelFootings(frame)) {
      const ground = soilSurface(x, z);
      const below = new THREE.Raycaster(new THREE.Vector3(x, ground - 2, z), new THREE.Vector3(0, 1, 0));
      const above = new THREE.Raycaster(new THREE.Vector3(x, ground + 8, z), new THREE.Vector3(0, -1, 0));
      expect(below.intersectObject(stone)[0]?.point.y).toBeLessThan(ground);
      const top = above.intersectObject(stone)[0]?.point.y;
      expect(top).toBeGreaterThan(ground);
      expect(Math.abs(top - terrainHeight(x,z) - height)).toBeLessThan(.1);
    }
    const eye = new THREE.Vector3(0, 2, 2).applyMatrix4(frame);
    const through = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -1).transformDirection(frame));
    expect(through.intersectObject(stone)).toHaveLength(0);
    chapel.clear();
  });

  it('keeps both sides of the worn trail and the central doorway clear of collision', () => {
    // The trail doubles back, so the closest pass may be on a different leg.
    const centre = new THREE.Vector3().setFromMatrixPosition(frame);
    let margin = Infinity;
    for (const stone of chapelFootings(frame)) {
      expect(Math.hypot(centre.x - stone.x, centre.z - stone.z) - stone.radius).toBeGreaterThan(.8);
      for (const { x, z, left, right } of banks) {
        margin = Math.min(margin, Math.hypot(x - stone.x, z - stone.z) - stone.radius - Math.max(left, right));
      }
    }
    expect(margin).toBeGreaterThan(0);
  });

  it('registers the piers once per visit and releases them when hidden or cleared', () => {
    const { chapel, obstacles, tree } = placeChapel();
    const footings = chapelFootings(frame);
    expect(footings.length).toBeGreaterThanOrEqual(2);
    for (const visible of [false, true, true, false, false, true]) {
      chapel.setOnTrail(visible);
      expect(chapel.group.visible).toBe(visible);
      expect(obstacles).toEqual(visible ? [tree, ...footings] : [tree]);
    }
    chapel.clear();
    expect(obstacles).toEqual([tree]);
  });
});
