import { Vector3 } from 'three';

export const WAKE_SPEED = 34, WAKE_REACH = 50, WAKE_WIDTH = 1.4;
export const WAKE_HEAVE = 0.12, WAKE_TEETH = 0.18;
export const WAKE_LOFT = 0.46;
export type WakeBeat = 'heave' | 'travel' | 'hit';
export interface WakeDriver {
  ground?(front: number): void;
  sweep(near: number, far: number, contact: (foot: Vector3) => void): void;
  sound(beat: WakeBeat, point: Vector3): void;
}

/** A moving strip of ground, not the whole furrow left behind it. No hit list is made at cast time. */
export class WakeStrip {
  private readonly dir: Vector3;
  private readonly struck = new Set<number>();
  constructor(private readonly from: Vector3, to: Vector3) {
    this.dir = to.clone().sub(from).setY(0).normalize();
  }
  catches(id: number, p: Vector3, radius: number, near: number, far: number): boolean {
    if (far <= near || this.dir.lengthSq() < 0.5 || this.struck.has(id)) return false;
    const x = p.x - this.from.x, z = p.z - this.from.z;
    const along = x * this.dir.x + z * this.dir.z;
    if (along < 0 || along - radius > far || along + radius < near || Math.abs(x * this.dir.z - z * this.dir.x) > WAKE_WIDTH + radius) return false;
    this.struck.add(id);
    return true;
  }
}

export function wakeLift(remaining: number, height: number, boss: boolean): number {
  const t = Math.max(0, Math.min(1, remaining / WAKE_LOFT));
  return 4 * t * (1 - t) * Math.min(0.82, Math.max(0.32, height * 0.35)) * (boss ? 0.2 : 1);
}
