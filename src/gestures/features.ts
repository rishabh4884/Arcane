import { LM, type Vec3 } from '../tracking/types.ts';
export const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
export type FingerName = typeof FINGERS[number];
export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const distance = (a: Vec3, b: Vec3) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
export const handScale = (p: readonly Vec3[]) => Math.max(distance(p[LM.WRIST], p[LM.MIDDLE_MCP]), 0.001);
/** Thumb lifted on screen and separated from the index barrel, independent of handedness. */
export function raisedThumb(p: readonly Vec3[], scale: number): boolean {
  const base = p[2], tip = p[LM.THUMB_TIP], index = p[LM.INDEX_MCP], end = p[LM.INDEX_TIP];
  const x = tip.x - base.x, y = tip.y - base.y, z = tip.z - base.z;
  const dx = end.x - index.x, dy = end.y - index.y, dz = end.z - index.z;
  const length = Math.hypot(x, y, z);
  return -y > 0.23 * scale && length > 0.48 * scale && distance(tip, end) > 0.45 * scale
    && (x * dx + y * dy + z * dz) < 0.72 * length * Math.hypot(dx, dy, dz);
}
export const palmCenter = (p: readonly Vec3[]): Vec3 => { const ids = [0,5,9,13,17]; return ids.reduce((a, i) => ({ x:a.x+p[i].x/ids.length, y:a.y+p[i].y/ids.length, z:a.z+p[i].z/ids.length }), {x:0,y:0,z:0}); };
/** Finger extension from joint bend, independent of finger length and hand orientation. */
export function fingerExtensions(p: readonly Vec3[]): Record<FingerName, number> {
  const bases: Record<FingerName, number> = { index: 5, middle: 9, ring: 13, pinky: 17 };
  const bent = Math.cos(80 * Math.PI / 180);
  const straight = Math.cos(25 * Math.PI / 180);
  const curlBent = Math.cos(110 * Math.PI / 180);
  const curlStraight = Math.cos(40 * Math.PI / 180);
  return Object.fromEntries(FINGERS.map((finger) => {
    const base = bases[finger];
    const bend = Math.min(
      jointAlignment(p[base], p[base + 1], p[base + 1], p[base + 2]),
      jointAlignment(p[base + 1], p[base + 2], p[base + 2], p[base + 3]),
    );
    // A flat hand can bend ~90 degrees at the wrist/knuckles while pressing down. Only
    // penalize fingers pointing back into the palm, not straight fingers held horizontally.
    const knuckle = jointAlignment(p[LM.WRIST], p[base], p[base], p[base + 1]);
    const knuckleBent = Math.cos(140 * Math.PI / 180);
    const knuckleStraight = Math.cos(95 * Math.PI / 180);
    // Two moderate bends add up: a finger folded halfway at both joints is curled, not raised
    // (a loose middle finger must not turn a point into V). The index is spared: aimed at the
    // screen it foreshortens, and its joints read more bent than they are.
    const curl = finger === 'index' ? 1 : jointAlignment(p[base], p[base + 1], p[base + 2], p[base + 3]);
    return [finger, Math.min(
      clamp01((bend - bent) / (straight - bent)),
      clamp01((knuckle - knuckleBent) / (knuckleStraight - knuckleBent)),
      clamp01((curl - curlBent) / (curlStraight - curlBent)),
    )];
  })) as Record<FingerName, number>;
}

/** Cosine between bones a→b and c→d; NaN when either has collapsed. */
function jointAlignment(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
  const length = distance(a, b) * distance(c, d);
  // Missing/collapsed joints are uncertain, not evidence that a finger is curled.
  if (!Number.isFinite(length) || length < 1e-10) return Number.NaN;
  return ((b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y) + (b.z - a.z) * (d.z - c.z)) / length;
}
/** Which way the hand points on screen (wrist → middle knuckle) as a unit 2D vector; +y is down. */
export const handDirection = (p: readonly Vec3[]) => { const x = p[LM.MIDDLE_MCP].x - p[LM.WRIST].x, y = p[LM.MIDDLE_MCP].y - p[LM.WRIST].y, n = Math.hypot(x, y) || 1; return { x: x / n, y: y / n }; };
