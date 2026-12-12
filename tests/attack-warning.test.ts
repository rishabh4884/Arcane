import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { trialLevel } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { traceArc, warningArc, warningPath, disposeWarning, type Warning } from '../src/world/fx/attackWarning.ts';
import { soilSurface } from '../src/world/woodlandLayout.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class { update() {} reset() {} dispose() {} },
}));

function checkSlope(mesh: Warning) {
  const { position } = mesh.geometry.attributes;
  let low = Infinity, high = -Infinity, gap = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    low = Math.min(low,y);
    high = Math.max(high,y);
    gap = Math.max(gap, Math.abs(y - soilSurface(position.getX(i),position.getZ(i)) - .021));
  }
  expect(high-low).toBeGreaterThan(.12);
  expect(gap).toBeLessThan(.00001);
}

describe('painted ground warnings', () => {
  it('fits every stroke to the bank and keeps the outer edge on the intended radius', () => {
    const arc = warningArc('#ffd07f');
    const centre = new THREE.Vector3(-37.25, 5, 29.78);
    for (const radius of [1.75, 2.55, 4]) {
      traceArc(arc, centre, radius, .9, .7);
      checkSlope(arc);
      const {position, uv} = arc.geometry.attributes;
      for (let i=0; i<position.count; i++) {
        if (uv.getY(i) !== 1) continue;
        expect(Math.hypot(position.getX(i) - centre.x, position.getZ(i) - centre.z)).toBeCloseTo(radius, 4);
      }
    }
    disposeWarning(arc);
    const path = warningPath(centre, new THREE.Vector3(-38.2, 0, 13.16), 1.44, new THREE.Color(), 'spikes');
    checkSlope(path);
    disposeWarning(path);
  });

  it('keeps a slowed rush on the body clock, then removes the lane on interruption', () => {
    const camera = new THREE.PerspectiveCamera(64, 16/9);
    camera.position.set(0,1.85,17);
    camera.updateMatrixWorld();
    const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null);
    const advance = (n:number) => { for (let i=0; i<n; i++) encounter.update(.05,false,false); };
    try {
      encounter.startLevel(trialLevel('gorrik'));
      advance(186);
      expect(encounter.forceAttack('rush')).toBe(true);
      const { state } = encounter.targets()[0];
      state.slow = 4;
      advance(30);
      expect(state.pose).toBe('windup');
      const lane = encounter.group.getObjectByName('Charge path') as Warning;
      expect(lane.material.uniforms.uProgress.value).toBeCloseTo(state.progress);
      const disposed = vi.spyOn(lane.geometry,'dispose');
      expect(state.interrupt()).toBe(true);
      advance(1);
      expect(lane.parent).toBeNull();
      expect(disposed).toHaveBeenCalledOnce();
    } finally { encounter.dispose(); }
  });
});
