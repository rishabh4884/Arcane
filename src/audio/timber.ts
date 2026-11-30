/** A short, inharmonic timber break: the initial split, its splinters, and the hollow trunk
 * ringing below them. Built once on audio unlock, not during a cast. */
export function timberBreak(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate, length = Math.ceil(0.43 * rate);
  const buffer = ctx.createBuffer(1, length, rate), samples = buffer.getChannelData(0);
  let seed = 7321, smooth = 0, peak = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grit = seed / 2147483648 - 1;
    smooth += (grit - smooth) * (1 - Math.exp(-11000 / rate));
    let split = 0;
    for (const [start, weight] of BREAKS) if (t >= start) split += weight * Math.exp(-(t - start) * 76);
    const ring = Math.sin(2 * Math.PI * 192 * t) * Math.exp(-12 * t) * 0.52
      + Math.sin(2 * Math.PI * 487 * t) * Math.exp(-19 * t) * 0.32
      + Math.sin(2 * Math.PI * 1037 * t) * Math.exp(-29 * t) * 0.21;
    const sample = Math.tanh(ring + (smooth * 1.3 + (grit - smooth) * 0.36) * split)
      * Math.min(1, i / (rate * 0.0015), (length - i) / (rate * 0.012));
    samples[i] = sample; peak = Math.max(peak, Math.abs(sample));
  }
  for (let i = 0; i < length; i++) samples[i] *= 0.94 / peak;
  return buffer;
}
const BREAKS = [[0, 1.35], [0.018, 0.81], [0.047, 0.59], [0.082, 0.34], [0.128, 0.23]] as const;
