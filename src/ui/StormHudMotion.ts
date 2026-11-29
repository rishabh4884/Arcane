const SVG = 'http://www.w3.org/2000/svg';
const SHUTTER_MS = 19;
const TAPS = [0.34, 0.68, 1] as const;
let nextFilter = 0;

/** One narrow shutter: average earlier positions of the HUD instead of softening it in every direction. */
export class StormHudMotion {
  private hud?: HTMLElement;
  private frame = 0;
  private filter?: SVGSVGElement;
  private filterId = '';
  private taps: SVGFEOffsetElement[] = [];
  private smeared = false;

  constructor(private readonly host: HTMLElement) {}

  play(x: number, y: number, kick: number, duration: number, calm: MediaQueryList): void {
    this.stop();
    if (kick < 0.45 || calm.matches || document.hidden) return;
    const hud = document.getElementById('hud');
    if (!hud) return;
    this.hud = hud;
    this.prepareFilter();
    hud.classList.add('storm-rattle');
    const dx = 50 - x, dy = (50 - y) * 0.7;
    const length = Math.hypot(dx, dy);
    const axisX = length > 4 ? dx / length : 0.85;
    const axisY = length > 4 ? dy / length : 0.53;
    const sample = (ms: number) => {
      const t = Math.max(0, ms);
      const envelope = kick * Math.exp(-t / 84) * Math.max(0, Math.min(1, (duration - t) / 62));
      const along = Math.sin(t * 2 * Math.PI / 91) * envelope;
      const cross = Math.sin(t * 2 * Math.PI / 57) * envelope * 0.24;
      return { x: along * axisX - cross * axisY, y: along * axisY + cross * axisX };
    };
    const start = performance.now();
    const draw = (now: number) => {
      const age = now - start;
      if (age >= duration || calm.matches || document.hidden) { this.stop(); return; }
      const current = sample(age);
      hud.style.setProperty('--storm-travel', `${current.x.toFixed(2)}px ${current.y.toFixed(2)}px`);
      const offsets = TAPS.map(tap => {
        const previous = sample(age - tap * SHUTTER_MS);
        return { x: previous.x - current.x, y: previous.y - current.y };
      });
      const smear = offsets.some(offset => Math.hypot(offset.x, offset.y) >= 0.36);
      if (smear) for (const [i, offset] of offsets.entries()) {
        this.taps[i].setAttribute('dx', offset.x.toFixed(2));
        this.taps[i].setAttribute('dy', offset.y.toFixed(2));
      }
      if (smear !== this.smeared) {
        this.smeared = smear;
        if (smear) hud.style.setProperty('--storm-streak', `url(#${this.filterId})`);
        else hud.style.removeProperty('--storm-streak');
      }
      this.frame = requestAnimationFrame(draw);
    };
    draw(start);
  }

  stop(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.hud?.classList.remove('storm-rattle');
    this.hud?.style.removeProperty('--storm-travel');
    this.hud?.style.removeProperty('--storm-streak');
    this.hud = undefined;
    this.smeared = false;
  }

  private prepareFilter(): void {
    if (this.filter) return;
    this.filterId = `storm-shutter-${++nextFilter}`;
    const svg = this.filter = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.setAttribute('focusable', 'false');
    svg.style.position = 'absolute';
    const filter = document.createElementNS(SVG, 'filter');
    filter.id = this.filterId;
    filter.setAttribute('x', '-40%'); filter.setAttribute('y', '-80%');
    filter.setAttribute('width', '180%'); filter.setAttribute('height', '260%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const weights = [0.27, 0.18, 0.10];
    this.taps = TAPS.map((_, i) => {
      const tap = document.createElementNS(SVG, 'feOffset');
      tap.setAttribute('in', 'SourceGraphic');
      tap.setAttribute('result', `tap${i}`);
      const sum = document.createElementNS(SVG, 'feComposite');
      sum.setAttribute('in', i === 0 ? 'SourceGraphic' : `sum${i - 1}`);
      sum.setAttribute('in2', `tap${i}`);
      sum.setAttribute('operator', 'arithmetic');
      sum.setAttribute('k2', i === 0 ? '0.45' : '1');
      sum.setAttribute('k3', String(weights[i]));
      sum.setAttribute('result', `sum${i}`);
      filter.append(tap, sum);
      return tap;
    });
    svg.append(filter);
    this.host.append(svg);
  }
}
