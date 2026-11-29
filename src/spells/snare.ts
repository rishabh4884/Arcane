import type { Vector3 } from 'three';

export const SNARE_RADIUS = 2.6;
export const SNARE_SNAP = 0.32;
export const SNARE_SECONDS = 4;
export const BOSS_SNARE_SECONDS = 1.25;

/** Big bodies take longer to wrap, but even a boss gets a visible moment of compression. */
export function snareWrapTime(height: number, radius: number): number {
  return Math.min(0.98, Math.max(0.46, 0.40 + height * 0.091 + radius * 0.10));
}

export function snareCinch(progress: number): number {
  const t = Math.max(0, Math.min(1, (progress - 0.57) / 0.43));
  return t * t * (3 - 2 * t);
}

export interface SnareCatch {
  foot: Vector3;
  radius: number;
  height: number;
  remaining(): number;
}
