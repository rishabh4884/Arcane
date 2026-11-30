import { describe, expect, it, vi } from 'vitest';
import { Color, Quaternion, Vector3 } from 'three';
import { WAKE_HEAVE, WAKE_TEETH, WAKE_LOFT, WAKE_REACH, WakeStrip, wakeLift, type WakeBeat } from '../src/spells/blackthorn.ts';
import { createSpellAnimation } from '../src/world/effects.ts';

describe('Blackthorn Wake', () => {
  it.each([24, 60])('hits the spirit stepping in, lets the other dodge, and cracks on contact at %i fps', fps => {
    // Oblique world-space lane, as on a turned campaign trail.
    const from = new Vector3(28, 0, 15), dir = new Vector3(-0.8, 0, -0.6), to = from.clone().addScaledVector(dir, WAKE_REACH);
    const side = new Vector3(-dir.z, 0, dir.x), strip = new WakeStrip(from, to);
    const first = from.clone().addScaledVector(dir, 14), crossing = first.clone().addScaledVector(side, 5);
    const signals: { beat: WakeBeat; d: number }[] = [], hits: number[] = [];
    const fx = createSpellAnimation('blade', from, to, new Color('#c8b879'), undefined, {
      groundY: 0, cameraQuaternion: new Quaternion(), lane: { from, to },
      wake: {
        sweep(near, far, contact) {
          for (const [id, p] of [first, crossing].entries()) {
            if (strip.catches(id, p, 0.48, near, far)) { hits.push(id); contact(p); }
          }
        },
        sound: (beat, p) => signals.push({ beat, d: (p.x - from.x) * dir.x + (p.z - from.z) * dir.z }),
      },
    });
    const impact = vi.fn(); fx.setImpactCallback(impact);
    fx.update(0); fx.update(WAKE_HEAVE - 0.001);
    expect(signals).toEqual([]);
    fx.update(WAKE_TEETH - WAKE_HEAVE);
    expect(signals.map(s => s.beat)).toEqual(['heave']);
    for (let i = 0; i < fps * 3; i++) {
      if (i === Math.floor(fps * 0.16)) { first.addScaledVector(side, 5); crossing.addScaledVector(side, -5); }
      if (i === fps) first.addScaledVector(side, -5); // walking back onto old thorns is safe
      fx.update(1 / fps);
    }
    expect(hits).toEqual([1]);
    const cracks = signals.filter(s => s.beat === 'hit');
    expect(cracks).toHaveLength(1); expect(cracks[0].d).toBeCloseTo(14);
    const creaks = signals.filter(s => s.beat === 'travel').map(s => s.d);
    expect(creaks).toHaveLength(5); expect(creaks).toEqual([...creaks].sort((a, b) => a - b));
    expect(impact).toHaveBeenCalledTimes(1);
    fx.dispose();
  });

  it('a clean miss still tears the ground and makes no hit sound', () => {
    const beats: WakeBeat[] = [];
    const f = createSpellAnimation('blade', new Vector3(), new Vector3(0, 0, -20), new Color('#c8b879'), undefined, {
      cameraQuaternion: new Quaternion(), groundY: 0, wake: { sweep() {}, sound(beat) { beats.push(beat); } },
    });
    for (let i=0; i<85; i++) f.update(1/30);
    expect(beats[0]).toBe('heave'); expect(beats).toContain('travel'); expect(beats).not.toContain('hit');
    f.dispose();
  });

  it('lifts a smaller victim and returns its hitbox to the ground', () => {
    expect(wakeLift(WAKE_LOFT, 1.8, false)).toBe(0);
    expect(wakeLift(WAKE_LOFT / 2, 1.8, false)).toBeGreaterThan(0.5);
    expect(wakeLift(WAKE_LOFT / 2, 3, true)).toBeLessThan(0.2);
    expect(wakeLift(0, 1.8, false)).toBe(0);
  });
});
