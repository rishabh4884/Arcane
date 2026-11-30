import { describe, expect, it, vi } from 'vitest';
import { Color, Quaternion, Sprite, Vector3 } from 'three';
import { WispHunt } from '../src/spells/wispHunt.ts';
import { createSpellAnimation } from '../src/world/effects.ts';

function spirit(id: number, x: number) {
  const at = new Vector3(x, 2.1, -11);
  return { id, at, alive: true, position(out: Vector3) { out.copy(at); return this.alive; }, hit: vi.fn() };
}
const aim = new Vector3(0, 2.1, -11);
function cast(hunt: WispHunt) {
  return createSpellAnimation('wisps', new Vector3(), aim, new Color('#9ff0d4'), undefined, {
    cameraPosition: new Vector3(0, 2, 6), cameraQuaternion: new Quaternion(), groundY: 0, wispHunt: hunt,
  });
}

describe('Wisp Swarm', () => {
  it('lands on a sidestepping spirit when the visible head reaches its new position', () => {
    const foe = spirit(5, 0), fx = cast(new WispHunt([foe], aim, () => true));
    const impact = vi.fn(); fx.setImpactCallback(impact);
    const head = fx.group.getObjectByName('Hunting wisp 1') as Sprite;
    for (let i = 0; i < 20; i++) fx.update(0.025);
    expect(foe.hit).not.toHaveBeenCalled();
    foe.at.x += 5.8;
    for (let i = 0; i < 120; i++) { foe.at.x += 0.015; fx.update(0.025); if (foe.hit.mock.calls.length) break; }
    expect(foe.hit).toHaveBeenCalledTimes(1);
    expect(head.position.distanceTo(foe.at)).toBeLessThanOrEqual(0.18);
    expect(head.visible).toBe(false);
    expect(impact).toHaveBeenCalledTimes(1);
    fx.dispose();
  });

  it('can peel toward an unclaimed neighbour without doubling up or hitting a lost target', () => {
    const bodies = [0, 1, 2, 3, 4].map((x, i) => spirit(i, x));
    let valid = true;
    const hunt = new WispHunt(bodies, aim, () => valid), out = new Vector3();
    expect([0, 1, 2, 3].map(i => hunt.seek(i, out))).toEqual([0, 1, 2, 3]);
    bodies[0].alive = false;
    expect(hunt.seek(0, out)).toBe(4);
    expect(hunt.touch(0, 0, bodies[0].at)).toBe(false);
    expect(hunt.touch(0, 4, bodies[0].at)).toBe(false);
    expect(hunt.touch(0, 4, bodies[4].at)).toBe(true);
    expect(hunt.touch(0, 4, bodies[4].at)).toBe(false);
    valid = false;
    expect(hunt.seek(1, out)).toBeNull();
    expect(hunt.touch(1, 1, bodies[1].at)).toBe(false);
  });

  it('returns to the canopy without an impact cue when no quarry survives', () => {
    const foe = spirit(0, 0);
    const fx = cast(new WispHunt([foe], aim, () => true)), impact = vi.fn();
    fx.setImpactCallback(impact);
    for (let i = 0; i < 24; i++) fx.update(1 / 40);
    foe.alive = false;
    for (let i = 0; i < 170; i++) fx.update(1 / 40);
    expect(foe.hit).not.toHaveBeenCalled();
    expect(impact).not.toHaveBeenCalled();
    const heads = fx.group.children.filter(o => o instanceof Sprite);
    expect(heads).toHaveLength(4);
    expect(heads.every(o => !o.visible)).toBe(true);
    fx.dispose();
  });
});
