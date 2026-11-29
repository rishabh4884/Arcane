import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { SNARE_SNAP, type SnareCatch } from '../src/spells/snare.ts';
import { stormFeedback } from '../src/spells/stormFeedback.ts';
import { CreatureState } from '../src/world/EncounterState.ts';
import { createSpellAnimation } from '../src/world/effects.ts';
import { terrainHeight } from '../src/world/spatial.ts';

const origin = new THREE.Vector3(0, 1.5, 2);
const mark = new THREE.Vector3(0, 1, -12);
const cameraQuaternion = new THREE.Quaternion();

describe('Thornsnare', () => {
  it.each(['root', 'gorrik'] as const)('blocks the %s attack until its own hold expires', (kind) => {
    const foe = new CreatureState(kind);
    const attack = foe.attack.id;
    expect(foe.force(attack)).toBe(true);
    foe.hit('roots');
    expect(foe.pose).toBe('recover');
    expect(foe.mobile).toBe(false);
    expect(foe.force(attack)).toBe(false);
    const seconds = kind === 'root' ? 4 : 1.25;
    for (let i = 0; i < seconds * 20 - 1; i++) expect(foe.update(0.0625, 4, true, true, 0.05)).toBe(false);
    expect(foe.mobile).toBe(false);
    expect(foe.update(0.0625, 4, true, true, 0.05)).toBe(false);
    expect(foe.mobile).toBe(true);
    expect(foe.force(attack)).toBe(true);
  });

  it('opens at the actual catches and drops one cage without releasing the other', () => {
    const snares: SnareCatch[] = [];
    const fx = createSpellAnimation('roots', origin, mark.clone(), new THREE.Color('#9fd36b'), undefined, { groundY: 0, cameraQuaternion, snares });
    let left = 1, right = 4;
    const points = [new THREE.Vector3(-1, 0, -12), new THREE.Vector3(1, 0, -12)];
    fx.setImpactCallback(() => {
      snares.push({ foot: points[0], radius: 0.5, height: 1.8, remaining: () => left }, { foot: points[1], radius: 0.7, height: 3.1, remaining: () => right });
    });
    fx.update(SNARE_SNAP - 0.01);
    expect(fx.group.getObjectByName('Thornsnare leg cages')).toBeUndefined();
    fx.update(0.18);
    const cages = fx.group.getObjectByName('Thornsnare leg cages') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    expect(cages.count).toBe(2);
    const wrap = cages.geometry.getAttribute('aWrap');
    const firstGrowth = wrap.getX(0);
    expect(firstGrowth).toBeGreaterThan(wrap.getX(1));
    expect(firstGrowth).toBeLessThan(0.5);
    cages.getMatrixAt(0, matrix);
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).add(fx.group.position).distanceTo(points[0])).toBeLessThan(0.001);
    const looseRadius = new THREE.Vector3().setFromMatrixScale(matrix).x;
    fx.update(0.48);
    cages.getMatrixAt(0, matrix);
    expect(wrap.getX(0)).toBeGreaterThan(firstGrowth);
    expect(new THREE.Vector3().setFromMatrixScale(matrix).x).toBeLessThan(looseRadius);
    left = 0;
    fx.update(0.05);
    fx.update(0.25);
    expect(cages.count).toBe(1);
    right = 0;
    fx.update(0.05);
    fx.update(0.25);
    expect(cages.count).toBe(0);
    fx.dispose();
  });
});

describe('Stormstrike', () => {
  it('scales the screen shock down with the distance to the impact', () => {
    const near = stormFeedback(3), mid = stormFeedback(17), far = stormFeedback(42);
    for (const effect of ['shake', 'hudKick', 'flash'] as const) {
      expect(near[effect]).toBeGreaterThan(mid[effect]);
      expect(mid[effect]).toBeGreaterThan(far[effect]);
    }
    expect(far.shake).toBe(0);
    expect(far.hudKick).toBe(0);
  });

  it('puts the crack and the ground arcs beneath the target at the actual impact beat', () => {
    const at = mark.clone(), moving = mark.clone();
    const screen = { flash: vi.fn(), shake: vi.fn(), storm: vi.fn() };
    const fx = createSpellAnimation('lightning', origin, at, new THREE.Color('#9fe6ff'), undefined, { groundY: 0, cameraQuaternion, screen, stormContact: out => { out.copy(moving); } });
    const onImpact = vi.fn();
    fx.setImpactCallback(onImpact);
    fx.update(0.13);
    expect(onImpact).not.toHaveBeenCalled();
    moving.set(1, 3.4, -13);
    fx.update(0.03);
    const arcs = fx.group.getObjectByName('Stormstrike ground arcs')!;
    expect(onImpact).toHaveBeenCalledTimes(1);
    expect(screen.storm).toHaveBeenCalledExactlyOnceWith(moving, expect.any(THREE.Color));
    expect(screen.flash).not.toHaveBeenCalled();
    expect(screen.shake).not.toHaveBeenCalled();
    expect(fx.group.position.distanceTo(moving)).toBeLessThan(0.001);
    const foot = arcs.getWorldPosition(new THREE.Vector3());
    expect(foot.x).toBeCloseTo(moving.x);
    expect(foot.y).toBeCloseTo(terrainHeight(foot.x, foot.z) + 0.155);
    moving.x += 4;
    fx.update(0.30);
    expect(arcs.visible).toBe(false);
    expect(fx.group.position.x).toBe(1);
    expect(onImpact).toHaveBeenCalledTimes(1);
    fx.dispose();
  });
});
