/** Metres from the caster to the actual strike, not the bolt's start or the aiming cursor. */
export function stormFeedback(distance: number) {
  const t = Math.max(0, Math.min(1, (distance - 5) / 35));
  const near = 1 - t * t * (3 - 2 * t);
  return {
    shake: 0.64 * near,
    flash: 0.035 + 0.40 * near,
    hudKick: 9 * Math.pow(near, 1.2),
    duration: 145 + 150 * near,
  };
}
