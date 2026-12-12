import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { LEVELS } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { EYE_HEIGHT, seededRandom, terrainHeight } from '../src/world/spatial.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class { update() {} reset() {} dispose() {} },
}));

it.each([
  { attacker: 'root', rank: 'wraith', depth: 13.95, count: 8, gap: .115 },
  { attacker: 'hollow', rank: 'hollow', depth: 3.35, count: 1, gap: 0 },
] as const)('lets a $attacker walk around the $rank line without walking through it', ({ attacker, rank, depth, count, gap }) => {
  const camera = new THREE.PerspectiveCamera(64, 16 / 9);
  camera.position.set(0, EYE_HEIGHT, 0);
  camera.updateMatrixWorld();
  const encounter = new Encounter(new THREE.Scene(), camera, [], () => null, {});
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(5372));
  try {
    encounter.startLevel({ ...LEVELS[46], waves: [[{ kind: rank, count }, { kind: attacker, count: 1 }]] });
    encounter.player.invulnerability = 100;
    const step = () => encounter.update(.05, false, false);
    for (let i = 0; i < 200 && encounter.targets().length < count + 1; i++) step();
    const actors = encounter.targets();
    const rear = actors.pop()!;
    const p = rear.figure.group.position;
    p.set(0, terrainHeight(0, -depth - 2.6), -depth - 2.6);
    actors.forEach((other, i) => {
      const angle = (i - (count - 1) / 2) * gap;
      const x = depth * Math.sin(angle), z = -depth * Math.cos(angle);
      other.figure.group.position.set(x, terrainHeight(x, z), z);
    });
    let clearance = Infinity, edge = 0;
    for (let i = 0; i < 1000 && rear.state.pose !== 'windup'; i++) {
      step();
      edge = Math.max(edge, Math.abs(p.clone().project(camera).x));
      for (const other of actors) {
        const q = other.figure.group.position;
        clearance = Math.min(clearance, Math.hypot(q.x - p.x, q.z - p.z) - other.spec.radius - rear.spec.radius);
      }
    }
    expect(rear.state.pose).toBe('windup');
    expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(rear.spec.range);
    expect(clearance).toBeGreaterThanOrEqual(0);
    expect(edge).toBeLessThan(1);
  } finally {
    random.mockRestore();
    encounter.dispose();
  }
});
