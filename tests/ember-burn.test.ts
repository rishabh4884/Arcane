import { describe, expect, it } from 'vitest';
import { CreatureState } from '../src/world/EncounterState.ts';

describe('Ember Lash', () => {
  it.each([24, 60])('burns exactly four times without restarting the wind-up at %i fps', fps => {
    const foe = new CreatureState('root');
    foe.hit('fire');
    expect(foe.pose).toBe('stagger');
    expect(foe.force(foe.attack.id)).toBe(true);
    const beats: number[] = [];
    for (let i = 0; i < 5 * fps; i++) {
      if (foe.tickBurn(1 / fps)) beats.push(i + 1);
    }
    expect(beats).toEqual([fps, fps * 2, fps * 3, fps * 4]);
    expect(foe.pose).toBe('windup');
  });

  it('a second lash refreshes a single burn', () => {
    const foe = new CreatureState('root');
    foe.hit('fire');
    expect(foe.tickBurn(2.6)).toBe(12);
    foe.hit('fire');
    expect(foe.tickBurn(0.5)).toBe(0);
    expect(foe.tickBurn(4)).toBe(24);
    expect(foe.tickBurn(1)).toBe(0);
  });

  it('stops on death and never ignites an egg', () => {
    const foe = new CreatureState('mossling');
    foe.hit('fire', foe.health - 3);
    expect(foe.tickBurn(1)).toBe(3);
    expect(foe.pose).toBe('dead');
    expect(foe.tickBurn(1)).toBe(0);
    const egg = new CreatureState('egg');
    egg.hit('fire', 1);
    expect(egg.tickBurn(4)).toBe(0);
    expect(egg.health).toBe(egg.maxHealth - 1);
  });
});
