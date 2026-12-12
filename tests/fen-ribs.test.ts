import * as THREE from 'three';
import { expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign';
import { fenRibs } from '../src/world/fenRibs';
import type { ForestEnvironment } from '../src/world/ForestEnvironment';
import { landmarkMatrix } from '../src/world/journeyFrame';
import { ParticleSystem } from '../src/world/particles';
import { regionFor, Regions } from '../src/world/regions';
import { banks } from '../src/world/trailRelief';
import { soilSurface } from '../src/world/woodlandLayout';
import { terrainHeight } from '../src/world/spatial';

it('keeps raised ribs and steering off both passes of the worn trail', () => {
  const stop = LEVELS.find(level => regionFor(level).set === 'coils')!;
  const particles = new ParticleSystem(1);
  const obstacles:{x:number,z:number,radius:number,height:number}[]=[];
  const coils = new Regions({ obstacles } as ForestEnvironment, particles, particles);
  coils.placeLandmark('coils',regionFor(stop).seed,landmarkMatrix(stop));
  coils.setOnTrail(true);
  coils.group.updateMatrixWorld(true);
  const mesh = coils.group.children[0] as THREE.Mesh;
  let gap=Infinity;
  expect(obstacles.length).toBeGreaterThan(3);
  for (const foot of obstacles) {
    for (const {x,z,left,right} of banks) {
      gap = Math.min(gap,Math.hypot(foot.x-x,foot.z-z)-foot.radius-Math.max(left,right));
    }
    const floor = soilSurface(foot.x,foot.z);
    const ray = new THREE.Raycaster(new THREE.Vector3(foot.x,floor+4,foot.z),new THREE.Vector3(0,-1,0));
    expect(ray.intersectObject(mesh)[0]?.point.y).toBeGreaterThan(floor+.08);
  }
  expect(gap).toBeGreaterThan(0);
  coils.setOnTrail(false);
  expect(obstacles).toHaveLength(0);
  coils.clear();
});

it('sculpts a single grounded, finite batch on memory and sloping terrain', () => {
  for(const ground of [terrainHeight,(x:number,z:number)=>.22*x+.37*z]){
    const { mesh }=fenRibs(ground);
    const {position, normal, color}=mesh.geometry.attributes;
    for (const attribute of [position, normal, color]) {
      expect(attribute.array.every(Number.isFinite)).toBe(true);
    }
    const depths = Array.from({length:position.count},(_,i)=>position.getY(i)-ground(position.getX(i),position.getZ(i)));
    expect(Math.min(...depths)).toBeLessThan(-.15);
    expect(Math.max(...depths)).toBeGreaterThan(2.9);
  }
});
