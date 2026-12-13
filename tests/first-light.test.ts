import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { LEVELS } from '../src/game/campaign.ts';
import { nearbyScenery, sceneryDistance } from '../src/cutscene/scenerySightline.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { ArrivalSightline } from '../src/world/arrivalSightline.ts';
import { encounterMatrix, trailFrame } from '../src/world/journeyFrame.ts';
import { EYE_HEIGHT, forestLayout, intersectObstacle, intersectTerrain, seededRandom, terrainHeight } from '../src/world/spatial.ts';
import { soilSurface, treePlacements } from '../src/world/woodlandLayout.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class { update() {} reset() {} dispose() {} },
}));

it.each([16 / 9, 9 / 16])('keeps each goblin in view and targetable around the opening roots at aspect %s', async aspect => {
  const { x, z, heading } = trailFrame(0);
  const eye = new THREE.PerspectiveCamera(64, aspect);
  eye.position.set(x, terrainHeight(x, z) + EYE_HEIGHT, z);
  eye.lookAt(x + Math.sin(heading), eye.position.y, z - Math.cos(heading));
  eye.updateMatrixWorld();
  const bytes = readFileSync('public/art/sets/edge/proxies.glb');
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  const trees = new THREE.Group();
  for (const t of treePlacements()) {
    if (Math.hypot(t.x - x, t.z - z) > 28) continue;
    const tree = scene.getObjectByName(t.kind)!.clone();
    tree.position.set(t.x, t.y, t.z);
    tree.rotation.set(0, t.yaw, 0);
    tree.scale.setScalar(t.scale);
    trees.add(tree);
  }
  const roots = nearbyScenery([trees], eye.position, 28);
  const trunks = forestLayout().filter(t => Math.hypot(t.x - x, t.z - z) < 28)
    .map(t => ({ ...t, radius: t.scale * .66, height: t.scale * 12 }));
  const blocked = (ray: THREE.Ray, range: number) => {
    let distance = intersectTerrain(ray, range);
    for (const tree of trunks) distance = intersectObstacle(ray, tree, distance ?? range) ?? distance;
    return distance;
  };
  const sight = new ArrivalSightline(eye, () => [trees], trunks, blocked);
  const game = new Encounter(new THREE.Scene(), eye, trunks, blocked, {}, sight);
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(654613));
  try {
    game.startLevel(LEVELS[0], encounterMatrix(0), heading);
    const down = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const strikes: number[] = [];
    let clear = true, gap = Infinity, wood = 0, aimed = true, edge = 0;
    for (let frame = 0; frame < 660; frame++) {
      game.update(1 / 30, false, false);
      const pair = game.targets();
      if (pair.length < 2) continue;
      const heads = pair.map((foe, i) => {
        const p = foe.figure.group.position;
        const head = foe.figure.bones.head.getWorldPosition(new THREE.Vector3());
        if (frame % 3 === 0) {
          down.origin.set(p.x, soilSurface(p.x, p.z) + 1.6, p.z);
          wood = Math.max(wood, 1.6 - sceneryDistance(down, roots, 1.6));
          clear &&= sight.clear(head);
        }
        // A clear picture can still hide a target behind the nearer
        // goblin's aim-assist volume. Trace casts to each head and chest.
        for (const mark of [head, p.clone().setY(p.y + 1)]) {
          const ray = new THREE.Ray(eye.position, mark.clone().sub(eye.position).normalize());
          const own = game.intersectFoe(foe, ray, new THREE.Vector3());
          const other = game.intersectFoe(pair[1 - i], ray, new THREE.Vector3());
          aimed &&= own !== null && (other === null || own < other);
        }
        if (foe.state.pose === 'strike') strikes[i] ??= frame / 30;
        head.project(eye);
        edge = Math.max(edge, Math.abs(head.x));
        return head.x;
      });
      gap = Math.min(gap, heads[1] - heads[0]);
      if (strikes[0] && strikes[1]) break;
    }
    expect(wood).toBeLessThan(.08);
    expect(clear).toBe(true);
    expect(aimed).toBe(true);
    expect(edge).toBeLessThan(.97);
    expect(gap).toBeGreaterThan(.22);
    expect(strikes[0]).toBeGreaterThan(12);
    expect(strikes[1] - strikes[0]).toBeGreaterThan(2);
    expect(strikes[1] - strikes[0]).toBeLessThan(4);
  } finally {
    random.mockRestore();
    game.dispose();
  }
});
