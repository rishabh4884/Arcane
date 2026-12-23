import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { forestStands } from '../src/world/render/SilverBirch.ts';
import { crownSprays } from '../src/world/render/CrownSprays.ts';
import { treePlacements } from '../src/world/woodlandLayout.ts';

it('embeds the folded banks in their oak at every distance and leaves the wood below the bend fixed', async () => {
  const bytes = readFileSync('public/art/sets/edge/proxies.glb');
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
  const double = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const ray = new THREE.Raycaster(), v = new THREE.Vector3();
  const up = new THREE.Vector3(.234, 1, -.116).normalize();
  for (const kind of ['oak_edge_a', 'oak_edge_b']) {
    const keys = [kind, kind+'-lod1', kind+'-lod2'];
    const sources = keys.map(key => (scene.getObjectByName(key) as THREE.Mesh).geometry);
    const models = new Map(keys.map((key, i) => [key, sources[i].clone()]));
    const trees = treePlacements().filter(t => t.kind === kind);
    const owned: THREE.BufferGeometry[] = [];
    const stands = forestStands(kind, trees, models, owned);
    expect(stands).toHaveLength(kind === 'oak_edge_a' ? 2 : 1);
    expect(stands.flatMap(([list]) => list)).toHaveLength(trees.length);
    expect(new Set(stands.flatMap(([list]) => list))).toEqual(new Set(trees));
    for (const [, stand] of stands) {
      for (const [tier, key] of keys.entries()) {
        const g = stand.get(key)!;
        const p = g.getAttribute('position'), n = g.getAttribute('normal');
        const parent = sources[tier].getAttribute('position');
        const before = sources[tier].getIndex()!.count;
        const loaded = new THREE.Mesh(g, double);
        // Intersect the original bank in its final pose, excluding the new
        // fans themselves. Each pinned edge must lie inside the old volume.
        g.setDrawRange(0, before);
        let fixed = 0, free = 0, error = 0;
        const point = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          error = Math.max(error, Math.abs(1-v.fromBufferAttribute(n, i).length()));
          point.fromBufferAttribute(p, i);
          if (i < parent.count) {
            if (parent.getY(i) <= 1.22)
              error = Math.max(error, point.distanceTo(v.fromBufferAttribute(parent, i)));
            continue;
          }
          if (g.getAttribute('sprayFlex').getX(i) > 0) { free++; continue; }
          ray.set(point, up);
          expect(ray.intersectObject(loaded).length % 2, key+' anchor '+i).toBe(1);
          fixed++;
        }
        g.setDrawRange(0, Infinity);
        expect(fixed).toBeGreaterThan(0);
        expect(free).toBeGreaterThan(fixed);
        expect(error).toBeLessThan(.001);
        const crown = crownSprays(g, kind, tier, stand.get(kind)!);
        expect(crown.getAttribute('sprayFlex').count).toEqual(crown.getAttribute('position').count);
        if (tier === 2) expect(crown.getIndex()!.count - before).toBeLessThan(3*250);
        if (tier === 0) expect(crown.getIndex()!.count).toBeLessThan(3*27000);
        if (g.hasAttribute('barkPoint')) {
          expect(crown.getAttribute('barkPoint').count).toBe(crown.getAttribute('position').count);
          expect(g.getAttribute('barkPoint').array).toEqual(models.get(key)!.getAttribute('position').array);
        }
        if (g !== crown) crown.dispose();
      }
    }
    [...sources,...models.values(),...owned].forEach(g => g.dispose());
  }
  double.dispose();
});
