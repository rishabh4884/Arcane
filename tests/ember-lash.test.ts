import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createSpellAnimation, type SpellContext } from '../src/world/effects.ts';

const hand = new THREE.Vector3(0, 1.7, -1.3);
const hit = new THREE.Vector3(0, 1.7, -12);
const camera = new THREE.PerspectiveCamera(64, 16 / 9);
camera.position.y = 1.7;
camera.updateMatrixWorld();

function cast(lash: NonNullable<SpellContext['lash']>) {
  return createSpellAnimation('fire', hand, hit.clone(), new THREE.Color('#ff8a3d'), undefined, {
    groundY: 0, cameraPosition: camera.position, cameraQuaternion: camera.quaternion, lash,
  });
}

describe('Ember Lash animation', () => {
  it('uncoils visibly even when hand and target line up on screen', () => {
    const fx = cast({ surface: 'body' });
    fx.update(0.09);
    const ribbon = fx.group.getObjectByName('Ember Lash ribbon') as THREE.Mesh;
    const vertices = ribbon.geometry.getAttribute('position');
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    let widest = 0;
    for (let i = 0; i < vertices.count; i += 2) {
      a.fromBufferAttribute(vertices, i).add(b.fromBufferAttribute(vertices, i + 1)).multiplyScalar(0.5).project(camera);
      widest = Math.max(widest, Math.abs(a.x));
    }
    expect(widest).toBeGreaterThan(0.15);
    fx.dispose();
  });

  it('snaps once at the moving contact and recoils without leaving ground fire', () => {
    const contact = hit.clone();
    const fx = cast({ surface: 'body', contact: { point: out => out.copy(contact) } });
    const impact = vi.fn();
    fx.setImpactCallback(impact);
    fx.update(0.13);
    expect(impact).not.toHaveBeenCalled();
    contact.x = 0.5;
    fx.update(0.03);
    const snap = fx.group.getObjectByName('Ember Lash snap')!;
    expect(snap.visible).toBe(true);
    expect(snap.position.distanceTo(contact)).toBeLessThan(0.045);
    expect(fx.group.getObjectByName('Ember Lash ground scorch')).toBeUndefined();
    fx.update(0.25);
    expect(fx.group.getObjectByName('Ember Lash ribbon')!.visible).toBe(false);
    expect(impact).toHaveBeenCalledTimes(1);
    fx.dispose();
  });

  it.each(['ground', 'solid', 'air'] as const)('only paints a ground scorch on terrain (surface: %s)', surface => {
    const fx = cast({ surface });
    fx.update(0.22);
    expect(fx.group.getObjectByName('Ember Lash ground scorch')?.visible ?? false).toBe(surface === 'ground');
    fx.dispose();
  });
});
