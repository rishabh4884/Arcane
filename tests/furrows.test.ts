import { describe, expect, it } from 'vitest';
import { Furrows } from '../src/world/furrows.ts';

const tick = (soil: Furrows, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) soil.update(1 / 60);
};
const charred = (soil: Furrows) => [...soil.patches.values()].filter(p => p.charred);

describe('campaign ground memory', () => {
  it('merges repeated passes independent of frame rate, including after a save/load', () => {
    const soil = new Furrows();
    const stroke = (f: Furrows) => f.stroke(-18, 23, 0.6, -0.8);
    const pass = stroke(soil);
    for (let i = 1; i <= 50; i++) pass(i);
    const snapshot = soil.snapshot(), after = new Furrows(JSON.parse(JSON.stringify(snapshot)));
    stroke(after)(50);
    expect(snapshot.patches.length).toBeGreaterThan(20);
    expect(after.revision).toBe(0);
    expect(after.snapshot()).toEqual(snapshot);
  });

  it('burns along connected cuts and through a junction, never across a gap', () => {
    const soil = new Furrows();
    soil.stroke(0, 0, 1, 0)(21); soil.stroke(9, 0, 0, 1)(9); soil.stroke(0, -4.5, 1, 0)(21);
    expect(soil.ignite(2, -11)).toBe(false);
    expect(soil.ignite(0, 0)).toBe(true);
    expect(charred(soil)).toHaveLength(1);
    tick(soil, 6);
    expect(charred(soil).some(p => p.z >= 8)).toBe(true);
    expect([...soil.patches.values()].every(p => p.charred === (p.z > -2))).toBe(true);
    expect(soil.ignite(0, 0)).toBe(false);
  });

  it('quenches the live fire, saves the burn line, and leaves unburnt ground beyond the ice', () => {
    const soil = new Furrows(); soil.stroke(0, 0, 1, 0)(30);
    soil.ignite(0, 0); tick(soil, 0.46);
    expect(charred(soil).length).toBeGreaterThan(1);
    expect(soil.freeze(6, 0)).toBeGreaterThan(0);
    expect(soil.ignite(7, 0)).toBe(false);
    for (const id of soil.ice.keys()) expect(soil.burning.has(id)).toBe(false);
    const saved = soil.snapshot();
    const revisit = new Furrows(saved);
    expect(revisit.ice.size + revisit.burning.size).toBe(0);
    expect(revisit.snapshot()).toEqual(saved);
    tick(soil, 5.2);
    expect(soil.ice.size).toBe(0);
    expect(soil.snapshot()).toEqual(saved);
    expect(soil.ignite(16, 0)).toBe(true);
    tick(soil, 5);
    expect(charred(soil).length).toBe(soil.patches.size);
  });
});
