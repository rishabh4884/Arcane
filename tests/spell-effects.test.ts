import { describe, expect, it, vi } from 'vitest';
import { SPELLS } from '../src/config/spells.ts';
import { createSpellAnimation } from '../src/world/effects.ts';
import * as THREE from 'three';

describe('spell visuals', () => {
  // The stag bakes its sculpted body on first use; other spells keep the usual timeout.
  for (const { name, effect } of SPELLS) it(`${name} has an animated, disposable effect`, () => {
    const animation = createSpellAnimation(
      effect,
      new THREE.Vector3(0, 1, 5),
      new THREE.Vector3(0, 1, -9),
      new THREE.Color('#8adfff'),
      'left',
    );
    // Mend and Sunflare use screen overlays and world lighting.
    if (effect !== 'healing' && effect !== 'flare') expect(animation.group.children.length).toBeGreaterThan(0);
    const impact = vi.fn();
    animation.setImpactCallback(impact);
    expect(animation.update(0.08)).toBe(true);
    for (let i = 0; i < 100 && impact.mock.calls.length === 0; i++) animation.update(0.05);
    expect(impact).toHaveBeenCalledTimes(1);
    expect(animation.update(12)).toBe(false);
    expect(impact).toHaveBeenCalledTimes(1);
    animation.dispose();
  }, effect === 'stag' ? 30_000 : 5_000);

  it('releases Sunflare as one screen wash with world light on the impact beat', () => {
    const sunflare = vi.fn(), flash = vi.fn(), light = vi.fn();
    const animation = createSpellAnimation('flare', new THREE.Vector3(), new THREE.Vector3(),
      new THREE.Color('#fff0a8'), 'left', {
        screen: { sunflare, flash, shake: vi.fn() },
        light,
        groundY: 0,
        cameraQuaternion: new THREE.Quaternion(),
      });

    animation.update(0.24);
    expect(sunflare).not.toHaveBeenCalled();
    animation.update(0.02);
    animation.update(0.7);
    expect(sunflare).toHaveBeenCalledTimes(1);
    expect(light).toHaveBeenCalledTimes(1);
    expect(flash).not.toHaveBeenCalled();
    expect(animation.group.children).toHaveLength(0);
    animation.dispose();
  });
});
