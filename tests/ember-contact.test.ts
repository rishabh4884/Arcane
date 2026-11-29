import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { emberContact } from '../src/world/rig/emberBrand.ts';
import { GestureEngine } from '../src/gestures/GestureEngine.ts';
import { DEFAULT_TUNING } from '../src/config/tuning.ts';
import { makeHand, POSES, ASPECT, PALM, rotateHand, liveGestures } from './helpers/synth.ts';

describe('Ember Lash contact', () => {
  it.each(['left', 'right'] as const)('requires the raised thumb, latches and rearms (%s)', side => {
    const engine = new GestureEngine(liveGestures(), DEFAULT_TUNING);
    let now = 1000;
    function hold(up: boolean) {
      const points = rotateHand(makeHand(0.52, 0.5, POSES.point), 90);
      const base = points[2];
      points[4] = { x: base.x + PALM * 0.08, y: base.y - PALM * (up ? 0.62 : 0.08), z: base.z };
      if (side === 'left') for (const p of points) p.x = 1.04 - p.x;
      const casts: string[] = [];
      for (let i = 0; i < 60; i++) {
        now += 33;
        casts.push(...engine.process({ time: now, side, aspect: ASPECT, landmarks: points, confidence: 1 }, now).fired.map(f => f.gestureId));
      }
      return casts;
    }
    expect(hold(false)).not.toContain('finger-gun');
    expect(hold(true)).toEqual(['finger-gun']);
    expect(hold(true)).toEqual([]);
    hold(false);
    expect(hold(true)).toEqual(['finger-gun']);
  });

  it('keeps an off-centre burn on the same piece of animated skin', () => {
    const g = new THREE.PlaneGeometry(2, 2), n = g.attributes.position.count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => i % 4 ? 0 : 1), 4));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
    const bone = new THREE.Bone(); mesh.add(bone); mesh.bind(new THREE.Skeleton([bone]));
    const ray = new THREE.Ray(new THREE.Vector3(0.41, -0.33, 3), new THREE.Vector3(0, 0, -1));
    expect(emberContact(mesh, ray, 2)).toBeNull();
    const mark = emberContact(mesh, ray, 5)!;
    expect(mark.rest.distanceTo(new THREE.Vector3(0.41, -0.33, 0))).toBeLessThan(1e-5);
    bone.position.y = 0.8; mesh.updateMatrixWorld(true);
    expect(mark.point(new THREE.Vector3()).distanceTo(new THREE.Vector3(0.41, 0.47, 0))).toBeLessThan(1e-5);
  });
});
