/** Gesture detail is absent for remapped gestures and previews. */
export function drawPower(detail?: string): number {
  const value = detail?.match(/(\d+)% draw/)?.[1];
  return value === undefined ? 0.65 : Math.max(0, Math.min(1, Number(value) / 100));
}
