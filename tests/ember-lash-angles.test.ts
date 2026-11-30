import { Euler, MathUtils, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { HandSide } from '../src/tracking/types.ts';
import { makeDuoDriver, makeHand, PALM, POSES, rotateHand } from './helpers/synth.ts';

const rad = MathUtils.degToRad;
const knuckle = { index: 5, middle: 9, ring: 13, pinky: 17 };
type Angles = {
  thumb?: number; // From a straight index toward screen-up, before rotating the whole hand.
  roll?: number; pitch?: number; yaw?: number;
  bend?: { finger: keyof typeof knuckle; pip: number; dip: number }; // 0° = straight joint.
};

function sign(side: HandSide, { thumb = 90, roll = 0, pitch = 0, yaw = 0, bend }: Angles) {
  const x = 0.65, y = 0.5;
  const lm = rotateHand(makeHand(x, y, POSES.point), 90); // Index along +x; screen-up is −y.
  for (const [joint, length] of [[3, 0.32], [4, 0.62]]) {
    lm[joint] = { x: lm[2].x + PALM * length * Math.cos(rad(thumb)),
      y: lm[2].y - PALM * length * Math.sin(rad(thumb)), z: lm[2].z };
  }
  if (bend) {
    const base = knuckle[bend.finger];
    // Keep the bone lengths; bend the middle and tip joints independently into depth.
    [0, bend.pip, bend.pip + bend.dip].forEach((angle, i) => {
      const p = lm[base + i], length = PALM * [0.4, 0.22, 0.18][i];
      lm[base + i + 1] = { x: p.x + length * Math.cos(rad(angle)), y: p.y, z: p.z + length * Math.sin(rad(angle)) };
    });
  }
  const rotation = new Euler(rad(pitch), rad(yaw), rad(roll));
  const points = lm.map(p => {
    const v = new Vector3(p.x - x, p.y - y, p.z).applyEuler(rotation);
    return { x: x + (side === 'left' ? -v.x : v.x), y: y + v.y, z: v.z };
  });
  return { x, y, ext: POSES.point, lm: points };
}

function replay(side: HandSide) {
  const driver = makeDuoDriver(); // 30 FPS, default live spell bindings, including competing signs.
  return (angles: Angles, frames = 45) => {
    const hand = sign(side, angles);
    for (let i = 0; i < frames; i++) driver.step(side === 'left' ? hand : null, side === 'right' ? hand : null);
    return driver.log;
  };
}

describe.each(['left', 'right'] as const)('Ember Lash angles (%s hand)', side => {
  const lash = `finger-gun@${side}`;

  it.each([
    [0, false], [30, false], [40, false], [45, true], [60, true], [90, true], [-60, false],
  ] as const)('thumb at %i° to a horizontal index: casts = %s', (thumb, casts) => {
    expect(replay(side)({ thumb })).toEqual(casts ? [lash] : []);
  });

  it.each([
    ['roll', 60, true], ['roll', 75, false], ['pitch', 60, true], ['pitch', 75, false],
    ['yaw', 45, true], ['yaw', 80, true],
  ] as const)('%s by ±%i° with thumb held perpendicular: casts = %s', (axis, degrees, casts) => {
    for (const angle of [-degrees, degrees]) {
      expect(replay(side)({ [axis]: angle }), `${axis} ${angle}°`).toEqual(casts ? [lash] : []);
    }
  });

  it.each([[0, 0, true], [35, 0, true], [0, 35, true], [60, 0, false], [0, 60, false]] as const)(
    'index middle joint at %i°, tip joint at %i°: casts = %s', (pip, dip, casts) => {
      const log = replay(side)({ bend: { finger: 'index', pip, dip } });
      if (casts) expect(log).toEqual([lash]);
      else expect(log).not.toContain(lash); // A fully curled hand can qualify for a different spell.
    },
  );

  it.each(['middle', 'ring', 'pinky'] as const)('stretching the %s changes a point into a different sign', finger => {
    for (const [angle, casts] of [[60, true], [45, true], [20, false], [0, false]] as const) {
      const log = replay(side)({ bend: { finger, pip: angle, dip: angle } });
      if (casts) expect(log, `${angle}° at both joints`).toEqual([lash]);
      else expect(log, `${angle}° at both joints`).not.toContain(lash);
    }
  });

  it('casts once through angle jitter and a second time after deliberately lowering the thumb', () => {
    const hold = replay(side);
    for (let i = 0; i < 45; i++) hold({ thumb: i % 2 ? 50 : 55 }, 1);
    expect(hold({ thumb: 50 }, 1)).toEqual([lash]);
    expect(hold({ thumb: 10 })).toEqual([lash]);
    expect(hold({ thumb: 55 })).toEqual([lash, lash]);
  });

  it('ignores a one-frame raised thumb but accepts a sustained raise afterward', () => {
    const hold = replay(side);
    hold({ thumb: 10 });
    hold({ thumb: 50 }, 1);
    expect(hold({ thumb: 10 })).toEqual([]);
    expect(hold({ thumb: 50 })).toEqual([lash]);
  });

  it.each([45, 50])('a one-frame thumb dip after a %i° cast does not rearm the sign', thumb => {
    const hold = replay(side);
    expect(hold({ thumb })).toEqual([lash]);
    hold({ thumb: 10 }, 1);
    expect(hold({ thumb })).toEqual([lash]);
  });
});
