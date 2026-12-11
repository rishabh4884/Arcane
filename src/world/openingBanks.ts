/** The first descending footway passes between two banks held by oak roots.
 * Each bank has a long tail of soil behind it and a shorter, steeper cut
 * towards the tread. Heights are in metres. */
const banks = [
  { x: -35.0, z: 27.6, drift: .29, bow: -.80, length: 6.6, west: 2.1, east: 4.8, rise: .67 },
  { x: -42.2, z: 20.2, drift: -.18, bow: .72, length: 6.5, west: 3.9, east: 2.9, rise: .63 },
  { x: -41.3, z: 14.4, drift: -.26, bow: .48, length: 4.3, west: 3.0, east: 2.15, rise: .47 },
  { x: -36.9, z: 25.2, drift: .12, bow: -.34, length: 3.7, west: 1.12, east: 1.6, rise: -.14 },
  { x: -34.7, z: 10.8, drift: .36, bow: .55, length: 5.7, west: 2.1, east: 3.7, rise: .27 },
] as const;

function profile(x: number, z: number): number {
  let height = 0;
  for (const bank of banks) {
    const t = (z - bank.z) / bank.length;
    if (Math.abs(t) >= 1) continue;
    const offset = x - bank.x - bank.drift * (z - bank.z) - bank.bow * t * t;
    const u = offset / (offset < 0 ? bank.west : bank.east);
    const support = 1 - t * t - u * u;
    if (support > 0) height += bank.rise * support * support;
  }
  return height;
}

// The visual ground uses these diagonals at one-metre spacing. Sampling that
// same small piece of terrain keeps feet, spell contact and grass on the sculpt.
const left = -49, back = 4, width = 23, depth = 33;
const samples = new Float32Array(width * depth);
for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++)
  samples[z * width + x] = profile(left + x, back + z);

/** Crossfade out the generic painted root hummock where the earth has already
 * been raised in the physical landscape. The endpoints meet the old hillside. */
export function openingBankWeight(x: number, z: number): number {
  const margin = Math.min(x - left, left + width - 1 - x, z - back, back + depth - 1 - z);
  const t = Math.min(1, Math.max(0, margin / 2));
  return t * t * (3 - 2 * t);
}

export function openingBankHeight(x: number, z: number): number {
  x -= left;
  z -= back;
  if (x < 0 || z < 0 || x >= width - 1 || z >= depth - 1) return 0;
  const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz;
  const i = iz * width + ix, a = samples[i], b = samples[i + 1], c = samples[i + width];
  return u + v <= 1 ? a + u * (b - a) + v * (c - a)
    : b * (1 - v) + c * (1 - u) + samples[i + width + 1] * (u + v - 1);
}
