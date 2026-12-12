import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fracture } from '../src/world/fx/fracture.ts';
import { brokenEarth, earthHeight, groundGrowth, liftGrowth } from '../src/world/fx/groundAttacks.ts';
import { drawn } from '../src/world/render/DrawnProp.ts';

describe.each([true,false])('growth in the earth (hand = %s)', hand => {
  it('keeps the two curl poses, normals and paint on the same surface', () => {
    const geometry = groundGrowth(hand);
    const mesh = drawn(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({vertexColors:true})));
    const { position } = geometry.attributes;
    for (const key of ['position','normal'] as const) {
      const poses = geometry.morphAttributes[key]!;
      expect(poses).toHaveLength(2);
      for (const pose of poses) {
        expect(pose.count).toBe(position.count);
        expect(pose.array.every(Number.isFinite)).toBe(true);
      }
    }
    mesh.userData.base = 2;
    liftGrowth(mesh,-2,0,hand);
    expect(mesh.visible).toBe(false);
    liftGrowth(mesh,1.6,0,hand);
    expect(mesh.visible).toBe(true);
    expect(mesh.morphTargetInfluences![0]).toBeGreaterThan(.5);
    liftGrowth(mesh,4,0,hand);
    expect(mesh.morphTargetInfluences![1]).toBeCloseTo(1);
    liftGrowth(mesh,8,0,hand);
    expect(mesh.morphTargetInfluences![1]).toBeLessThan(.5);
    liftGrowth(mesh,14,0,hand);
    expect(mesh.visible).toBe(false);
    geometry.dispose();mesh.material.dispose();
  });

  it('breaks the actual hill and leaves the open fissure free of floating growth', () => {
    const mesh = new THREE.Mesh(groundGrowth(hand),new THREE.MeshBasicMaterial());
    mesh.position.set(-37,0,29);
    mesh.userData.base = earthHeight(-37,29);
    mesh.userData.along = 4;
    const earth = brokenEarth([mesh],hand);
    const { position } = earth.geometry.attributes;
    let worst = 0;
    for (let i=0; i<position.count; i++) {
      const height = earthHeight(position.getX(i), position.getZ(i));
      worst = Math.max(worst,Math.abs(position.getY(i)-height-.016));
    }
    expect(worst).toBeLessThan(.00001);
    expect(earth.material.uniforms.uFracture).toBe(fracture);
    const saved = fracture.value.clone();
    try {
      fracture.value.set(-37,29,1);
      liftGrowth(mesh,3,0,hand);
      expect(mesh.visible).toBe(false);
      fracture.value.z = 0;
      liftGrowth(mesh,3,0,hand);
      expect(mesh.visible).toBe(true);
    } finally {
      fracture.value.copy(saved);
      mesh.geometry.dispose();mesh.material.dispose();
      earth.geometry.dispose();earth.material.dispose();
    }
  });
});
