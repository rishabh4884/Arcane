// Plan view only. The path bends around these footprints before the tread
// cuts into the hillside. Vertical placement follows the finished terrain.
export const SPAWN = { x: 0, z: 17 };
export const GUARDIAN = { x: 0, z: -12 };
export interface Obstacle { x: number; z: number; radius: number; height: number; detour?: boolean }
export interface TreeSite extends Obstacle { scale: number; phase: number; tier: number }

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function pathX(z: number): number {
  return Math.sin((z + 12) * 0.059) * 6.5;
}

export function forestLayout(): TreeSite[] {
  const random = seededRandom(0xa7ca9e);
  const sites: TreeSite[] = [];
  // A few deliberate foreground silhouettes frame the first view without closing it.
  const add = (x: number, z: number, scale: number) => {
    sites.push({ x, z, scale, radius: scale * 0.68, height: scale * 14, phase: random() * 6.28, tier: Math.hypot(x, z) > 50 ? 2 : 0 });
  };
  add(-10, 10, 1.6); add(12, 6, 1.8); add(-16, -8, 1.85); add(19, -17, 1.6);
  for (let i = 0; i < 1400 && sites.length < 195; i++) {
    const x = (random() - 0.5) * 188;
    const z = (random() - 0.5) * 188;
    const distance = Math.hypot(x, z);
    if (distance > 95 || distance < 14 || Math.hypot(x, z + 12) < 16) continue;
    if (Math.abs(x - pathX(z)) < 4.5 || Math.hypot(x - 25, z + 13) < 12) continue;
    if (Math.hypot(x + 25, z + 30) < 8 || Math.hypot(x - SPAWN.x, z - SPAWN.z) < 6) continue;
    const scale = 0.85 + random() * 1.25;
    if (sites.some((site) => Math.hypot(site.x - x, site.z - z) < 4 + scale)) continue;
    add(x, z, scale);
  }
  return sites;
}

export interface RockPlacement { x: number; y: number; z: number; scale: [number, number, number]; rotation: [number, number, number] }

/** Stones gather: a few clusters near trees and at the clearing's edge, none in the lanes. */
export function stoneSites(sites: readonly TreeSite[] = forestLayout()): Omit<RockPlacement,'y'>[] {
  const rnd = seededRandom(9932);
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < 400 && spots.length < 26; i++) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * 50;
    const x = Math.sin(a) * r, z = Math.cos(a) * r - 10;
    if (Math.abs(x - pathX(z)) < 4 || Math.hypot(x, z + 12) < 11 || Math.hypot(x, z - 17) < 7) continue;
    if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < s.scale * 1.6)) continue;
    const cluster = rnd() < 0.6 ? 1 + Math.floor(rnd() * 3) : 1;
    for (let k = 0; k < cluster; k++) spots.push([x + (rnd() - 0.5) * 2.4, z + (rnd() - 0.5) * 2.4, 0.5 + rnd() * (k ? 0.5 : 1.1)]);
  }
  return spots.map(([x, z, s]) => ({
    x, z,
    rotation: [(rnd() - 0.5) * 0.2, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.2] as [number, number, number],
    scale: [s, s * (0.8 + rnd() * 0.4), s] as [number, number, number],
  }));
}
