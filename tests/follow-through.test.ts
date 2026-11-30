import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING } from '../src/config/tuning.ts';
import { GestureEngine } from '../src/gestures/GestureEngine.ts';
import { HandsEngine } from '../src/gestures/HandsEngine.ts';
import type { HandFrame, HandSide, Vec3 } from '../src/tracking/types.ts';
import { ASPECT, liveGestures, makeDuoDriver, makeHand, PALM, POSES, rotateHand, type Extended } from './helpers/synth.ts';

const DT = 1000 / 30;

/** One hand through a GestureEngine with the default bindings. */
function single() {
  const engine = new GestureEngine(liveGestures(), DEFAULT_TUNING);
  let now = 1000;
  const fired: string[] = [];
  const step = (x: number, y: number, ext: Extended) => {
    now += DT;
    fired.push(...engine.process({ time: now, landmarks: makeHand(x, y, ext), aspect: ASPECT, confidence: 1 }, now).fired.map((f) => f.gestureId));
  };
  /** Still for `frames`, then `strokes` frames moving by (dx, dy) each. */
  const run = (x: number, y: number, ext: Extended, frames: number, strokes = 0, dx = 0, dy = 0) => {
    for (let i = 0; i < frames; i++) step(x, y, ext);
    for (let i = 1; i <= strokes; i++) step(x + dx * i, y + dy * i, ext);
    return fired;
  };
  return { run, fired };
}

/** Two hands through HandsEngine; a null hand is out of frame. */
function pair() {
  const engine = new HandsEngine(liveGestures(), DEFAULT_TUNING);
  let now = 1000;
  const fired: string[] = [];
  const step = (left: Vec3[] | null, right: Vec3[] | null) => {
    now += DT;
    const frames: HandFrame[] = [];
    const add = (landmarks: Vec3[] | null, side: HandSide) => {
      if (landmarks) frames.push({ time: now, landmarks, aspect: ASPECT, confidence: 1, side });
    };
    add(left, 'left');
    add(right, 'right');
    return engine.process(frames, now).fired.map((f) => { fired.push(f.gestureId); return f.gestureId; });
  };
  return { step, fired };
}

/** A sideways pointing hand, thumb tucked or raised (the Ember Lash sign). */
function gun(x: number, y: number, up: boolean): Vec3[] {
  const points = rotateHand(makeHand(x, y, POSES.point), 90);
  const base = points[2];
  points[4] = { x: base.x + PALM * 0.08, y: base.y - PALM * (up ? 0.62 : 0.08), z: base.z };
  return points;
}

function pinched(x: number, y: number, gap = 0): Vec3[] {
  const points = makeHand(x, y, POSES.point);
  points[4] = { x: points[8].x + gap, y: points[8].y, z: points[8].z };
  return points;
}

describe('follow-through after a cast', () => {
  it('keeps the aiming hand quiet after the bow until it shows another shape', () => {
    const p = pair();
    for (let i = 0; i < 15; i++) p.step(makeHand(0.42, 0.55, POSES.point), pinched(0.55, 0.55));
    p.step(makeHand(0.42, 0.55, POSES.point), pinched(0.75, 0.55));
    for (let i = 0; i < 12; i++) p.step(makeHand(0.42, 0.55, POSES.point), makeHand(0.75, 0.55, POSES.point));
    expect(p.fired).toEqual(['bowdraw']);

    // Lower the aiming hand, still pointing: no Stormstrike.
    for (let i = 1; i <= 8; i++) p.step(makeHand(0.42, 0.55 + i * 0.04, POSES.point), null);
    for (let i = 0; i < 20; i++) p.step(makeHand(0.42, 0.87, POSES.point), null);
    // Thumb up on the same point: still spent, no Ember Lash.
    for (let i = 0; i < 30; i++) p.step(gun(0.42, 0.7, true), null);
    expect(p.fired).toEqual(['bowdraw']);

    // A different shape, then the sign again, re-arms it.
    for (let i = 0; i < 10; i++) p.step(makeHand(0.42, 0.7, POSES.fist), null);
    for (let i = 0; i < 30; i++) p.step(gun(0.42, 0.7, true), null);
    expect(p.fired).toEqual(['bowdraw', 'finger-gun']);
  });

  it('does not strike when Frostbind relaxes into a point as the hand drops', () => {
    const s = single();
    s.run(0.6, 0.4, POSES.victory, 40);
    expect(s.fired).toEqual(['victory']);
    s.run(0.6, 0.4, POSES.point, 0, 6, 0, 0.04);
    s.run(0.6, 0.64, POSES.point, 10);
    expect(s.fired).toEqual(['victory']);
    // Settled into a point, a deliberate flick strikes.
    s.run(0.6, 0.64, POSES.point, 0, 4, 0, 0.03);
    s.run(0.6, 0.76, POSES.point, 10);
    expect(s.fired).toEqual(['victory', 'impale']);
  });

  it('does not bury after Aegis when the open hand is lowered', () => {
    const s = single();
    s.run(0.6, 0.35, POSES.open, 45, 6, 0, 0.055);
    expect(s.fired).toEqual(['aegis']);
    // The same sweep from a fresh hand is Thornsnare.
    expect(single().run(0.6, 0.35, POSES.open, 8, 6, 0, 0.055)).toEqual(['bury']);
  });

  it('does not bury after Eclipse when both open hands are lowered', () => {
    const d = makeDuoDriver(liveGestures([['spell-1', 'eclipse']]));
    d.hold({ x: 0.4, y: 0.35, ext: POSES.open }, { x: 1.0, y: 0.35, ext: POSES.open }, 1500);
    expect(d.log).toEqual(['eclipse@both']);
    for (let i = 1; i <= 6; i++) d.step({ x: 0.4, y: 0.35 + i * 0.055, ext: POSES.open }, { x: 1.0, y: 0.35 + i * 0.055, ext: POSES.open });
    expect(d.log).toEqual(['eclipse@both']);
  });

  it('does not bury on the way back down after Rise, but Rise repeats', () => {
    const back = single();
    back.run(0.6, 0.7, POSES.open, 8, 6, 0, -0.055);
    // Past the engine's 500 ms cooldown, so only the return guard can stop it.
    back.run(0.6, 0.37, POSES.open, 18, 6, 0, 0.055);
    back.run(0.6, 0.7, POSES.open, 10);
    expect(back.fired).toEqual(['rise']);

    const again = single();
    again.run(0.6, 0.85, POSES.open, 8, 5, 0, -0.055);
    again.run(0.6, 0.575, POSES.open, 20, 5, 0, -0.055);
    expect(again.fired).toEqual(['rise', 'rise']);
  });

  it('does not cast Blackthorn Wake from a fist closing as the hand drops', () => {
    const s = single();
    s.run(0.6, 0.2, POSES.open, 4, 2, 0, 0.015);
    s.run(0.6, 0.23, POSES.fist, 0, 30, 0, 0.015);
    expect(s.fired).toEqual([]);
    expect(single().run(0.6, 0.5, POSES.fist, 30)).toEqual(['fist']);
  });

  it('does not strike from the aiming hand as it settles before the pinch closes', () => {
    const near = pair();
    const dip = (draw: Vec3[] | null) => {
      for (let i = 0; i < 12; i++) near.step(makeHand(0.42, 0.4, POSES.point), draw);
      for (let i = 1; i <= 6; i++) near.step(makeHand(0.42, 0.4 + i * 0.05, POSES.point), draw);
      for (let i = 0; i < 12; i++) near.step(makeHand(0.42, 0.7, POSES.point), draw);
    };
    dip(pinched(0.72, 0.55, PALM * 0.9));
    expect(near.fired).toEqual([]);

    const alone = pair();
    for (let i = 0; i < 12; i++) alone.step(makeHand(0.42, 0.4, POSES.point), null);
    for (let i = 1; i <= 6; i++) alone.step(makeHand(0.42, 0.4 + i * 0.05, POSES.point), null);
    for (let i = 0; i < 12; i++) alone.step(makeHand(0.42, 0.7, POSES.point), null);
    expect(alone.fired).toEqual(['impale']);
  });
});
