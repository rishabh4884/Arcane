/** Sparse, world-space ground memory. Each occupied patch stores one real point on the ridge
 * and links only to patches the ridge actually joined. Parallel scars don't ignite by proximity. */
export const PATCH = 1.5;
const SIDE = 192, HALF = SIDE / 2;
const DIRECTIONS = [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]] as const;
export const FURROW_KEY = 'arcane.hushwood.furrows.v1';
export interface SoilPatch { id: number; x: number; z: number; angle: number; links: number; charred: boolean }
export interface SoilSave { v: 1; patches: number[] }

function key(x: number, z: number): number {
  return x >= -HALF && x < HALF && z >= -HALF && z < HALF ? (z + HALF) * SIDE + x + HALF : -1;
}
const quant = (v: number) => Math.max(0, Math.min(15, Math.round(v * 16 + 8)));
const fine = (base: number, offset: number) => (base + (offset - 8) / 16) * PATCH;
const TAU = 2 * Math.PI;

export class Furrows {
  readonly patches = new Map<number, SoilPatch>();
  readonly burning = new Map<number, number>();
  readonly ice = new Map<number, number>();
  readonly changed = new Set<number>();
  revision = 0;
  private frontier = new Set<number>();
  private beat = 0;

  constructor(saved?: unknown) {
    const data = saved as Partial<SoilSave> | null;
    if (data?.v !== 1 || !Array.isArray(data.patches)) return;
    const packed = data.patches;
    for (let i = 0; i + 1 < Math.min(packed.length, SIDE * SIDE * 2); i += 2) {
      const id = packed[i], bits = packed[i + 1];
      if (!Number.isInteger(id) || id < 0 || id >= SIDE * SIDE || !Number.isInteger(bits) || bits < 0 || bits >= 1 << 23) continue;
      this.patches.set(id, { id, x: fine(id % SIDE - HALF, bits & 15), z: fine(Math.floor(id / SIDE) - HALF, (bits >> 4) & 15),
        angle: ((bits >> 8) & 63) * TAU / 64, links: (bits >> 14) & 255, charred: !!(bits & (1 << 22)) });
      this.changed.add(id);
    }
  }

  snapshot(): SoilSave {
    const patches: number[] = [];
    for (const p of this.patches.values()) {
      const ix = p.id % SIDE - HALF, iz = Math.floor(p.id / SIDE) - HALF;
      patches.push(p.id, quant(p.x / PATCH - ix) | quant(p.z / PATCH - iz) << 4 | (Math.round(p.angle * 64 / TAU) & 63) << 8 | p.links << 14 | Number(p.charred) << 22);
    }
    return { v: 1, patches };
  }

  /** A stroke samples by distance (not frames), so fast devices leave exactly the same trail. */
  stroke(x: number, z: number, dx: number, dz: number) {
    let next = 0, previous: SoilPatch | undefined;
    const angle = (Math.round(Math.atan2(dx, dz) * 64 / TAU) & 63) * TAU / 64;
    return (front: number) => {
      while (next <= front) {
        const px = x + dx * next, pz = z + dz * next;
        next += PATCH / 3;
        const ix = Math.round(px / PATCH), iz = Math.round(pz / PATCH), id = key(ix, iz);
        if (id < 0) { previous = undefined; continue; }
        if (previous?.id === id) continue;
        let p = this.patches.get(id);
        if (!p) {
          p = { id, x: fine(ix, quant(px / PATCH - ix)), z: fine(iz, quant(pz / PATCH - iz)), angle, links: 0, charred: false };
          this.patches.set(id, p); this.changed.add(id); this.revision++;
        }
        if (previous) {
          const sx = ix - (previous.id % SIDE - HALF), sz = iz - (Math.floor(previous.id / SIDE) - HALF);
          const dir = DIRECTIONS.findIndex(([a,b]) => a === sx && b === sz);
          if (dir >= 0 && !(previous.links & (1 << dir))) {
            previous.links |= 1 << dir; p.links |= 1 << ((dir + 4) % 8); this.revision++;
          }
        }
        previous = p;
      }
    };
  }

  private around(x: number, z: number, radius: number, f: (p: SoilPatch, distance: number) => void) {
    for (let iz = Math.floor((z-radius)/PATCH)-1; iz <= Math.ceil((z+radius)/PATCH)+1; iz++) {
      for (let ix = Math.floor((x-radius)/PATCH)-1; ix <= Math.ceil((x+radius)/PATCH)+1; ix++) {
        const p = this.patches.get(key(ix, iz));
        if (!p) continue;
        const d = Math.hypot(p.x-x, p.z-z);
        if (d <= radius) f(p, d);
      }
    }
  }

  private burn(p: SoilPatch): boolean {
    if (p.charred || this.ice.has(p.id)) return false;
    p.charred = true; this.revision++; this.changed.add(p.id); this.burning.set(p.id, 1.2);
    const x = p.id % SIDE - HALF, z = Math.floor(p.id / SIDE) - HALF;
    DIRECTIONS.forEach(([dx,dz], i) => {
      if (p.links & (1 << i)) {
        const n = this.patches.get(key(x+dx,z+dz));
        if (n && !n.charred && !this.ice.has(n.id)) this.frontier.add(n.id);
      }
    });
    return true;
  }

  ignite(x: number, z: number): boolean {
    let nearest: SoilPatch | undefined, best = Infinity;
    this.around(x, z, 1.75, (p, d) => { if (d < best) { best = d; nearest = p; } });
    return !!nearest && this.burn(nearest);
  }

  freeze(x: number, z: number): number {
    let count = 0;
    this.around(x, z, 3.4, p => {
      this.frontier.delete(p.id); this.burning.delete(p.id); this.ice.set(p.id, 5); this.changed.add(p.id); count++;
    });
    return count;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    for (const [id,t] of this.ice) {
      if (t <= dt) { this.ice.delete(id); this.changed.add(id); } else this.ice.set(id, t-dt);
    }
    for (const [id,t] of this.burning) {
      if (t <= dt) this.burning.delete(id); else this.burning.set(id,t-dt);
    }
    if (!this.frontier.size) { this.beat = 0; return; }
    this.beat += dt;
    if (this.beat < 0.15) return;
    this.beat %= 0.15;
    // Snapshot before expanding so a flame never consumes its entire line on the first frame.
    const next = Array.from(this.frontier).slice(0, 12);
    for (const id of next) { this.frontier.delete(id); const p = this.patches.get(id); if (p) this.burn(p); }
  }

  cool(): void {
    for (const id of this.ice.keys()) this.changed.add(id);
    this.ice.clear(); this.burning.clear(); this.frontier.clear(); this.beat = 0;
  }
}
