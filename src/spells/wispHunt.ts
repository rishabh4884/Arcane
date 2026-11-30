import { Vector3 } from 'three';

export const WISP_COUNT = 4;
/** Each hunter follows one living body. A cast never lands twice on the same spirit. */
export interface WispQuarry {
  id: number;
  position(out: Vector3): boolean;
  hit(point: Vector3, voice: number): void;
}

export class WispHunt {
  private readonly used = new Set<number>();
  private readonly slots: { prey?: WispQuarry; last: Vector3 }[] = [];
  private readonly sample = new Vector3();

  constructor(private readonly quarry: readonly WispQuarry[], aim: Vector3, private readonly active: () => boolean) {
    for (let i = 0; i < WISP_COUNT; i++) {
      const prey = this.nearest(aim, Infinity);
      const last = aim.clone();
      if (prey) prey.position(last);
      this.slots.push({ prey, last });
    }
  }

  private nearest(from: Vector3, within: number): WispQuarry | undefined {
    let best: WispQuarry | undefined, d2 = within * within;
    for (const p of this.quarry) {
      if (this.used.has(p.id) || !p.position(this.sample)) continue;
      const d = from.distanceToSquared(this.sample);
      if (d < d2) { best = p; d2 = d; }
    }
    if (best) this.used.add(best.id);
    return best;
  }

  /** Read a fresh contact point. Only look for a replacement if this hunter lost its quarry. */
  seek(i: number, out: Vector3): number | null {
    const slot = this.slots[i];
    if (!this.active() || !slot.prey) return null;
    if (!slot.prey.position(out)) {
      slot.prey = this.nearest(slot.last, 12);
      if (!slot.prey || !slot.prey.position(out)) return null;
    }
    slot.last.copy(out);
    return slot.prey.id;
  }

  touch(i: number, id: number, point: Vector3): boolean {
    const slot = this.slots[i], p = slot.prey;
    if (!this.active() || !p || p.id !== id || !p.position(this.sample) || this.sample.distanceToSquared(point) > 0.18 ** 2) return false;
    slot.prey = undefined;
    p.hit(point, i);
    return true;
  }
}
