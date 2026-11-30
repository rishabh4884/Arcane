import { GESTURE_GROUPS, isDualGesture, type GestureDef } from '../config/gestures.ts';
import { SPELLS, type SpellDef } from '../config/spells.ts';
import type { EngineOutput } from '../gestures/GestureEngine.ts';
import { CAST_CAP, type SpellBook } from '../spells/SpellBook.ts';
import { HAND_CONNECTIONS } from '../tracking/types.ts';
import { el } from './dom.ts';
import { createGestureDiagram } from './gesture-diagram.ts';
import { button, conceal, noop, screen, type Ui } from './screens.ts';
import { createSpellIcon } from './spell-icons.ts';
import { drawPower } from '../spells/draw.ts';
import './grimoire.css';

/**
 * THE GRIMOIRE
 * ────────────
 * An open book: every spell down the left, one page on the right. A known spell's page shows its
 * movement performed by a drawn hand beside the caster's own (live from the camera)
 * and counts practice casts. A sealed page says which ruler holds it.
 * Practice never casts: the world ignores casts while a menu or pause is up.
 */

const NOTICE_MS = 1800;
const TRAIL_MS = 700;
const W = 480, H = 360;
/** How quickly the practice view follows the hands (per frame). */
const FOLLOW = 0.18;

const groups = [
  { label: 'First-night spells', spells: SPELLS.filter((s) => s.tier !== 'legend') },
  { label: 'Legendary spells', spells: SPELLS.filter((s) => s.tier === 'legend') },
];

// The contents follow two winding stems. Each fork ends at its spell's button.
const stemOffsets = [26, 18, 15, 21, 34, 43, 45, 39, 27, 17, 13];
function indexStem(length: number): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.classList.add('index-stem');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', `0 0 84 ${length * 40}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const path = document.createElementNS(ns, 'path');
  let d = `M ${stemOffsets[0]} 0`;
  for (let i = 0; i < length; i++) {
    const y = i * 40, x = stemOffsets[i % stemOffsets.length];
    const next = stemOffsets[(i + 1) % stemOffsets.length];
    d += ` Q ${x} ${y + 17} ${x} ${y + 20} Q ${x + 9} ${y + 20} ${x + 17} ${y + 10}`;
    d += ` M ${x} ${y + 20} Q ${x} ${y + 30} ${next} ${y + 40}`;
  }
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

type Point = { x: number; y: number; t: number };
/** What the practice canvas shows, in tracking space: a centre and the height it spans (4:3). */
type View = { x: number; y: number; span: number };

export class GrimoireScreen {
  readonly root = screen('grimoire', 'Grimoire');
  private readonly count = el('p', { class: 'grimoire-count' });
  private readonly index = el('nav', { class: 'grimoire-index', 'aria-label': 'Spells' });
  private readonly picker = el('select', { id: 'grimoire-picker', 'aria-controls': 'grimoire-page' });
  private readonly page = el('article', { class: 'grimoire-page', id: 'grimoire-page', 'aria-labelledby': 'grimoire-page-title' });
  private readonly entries = new Map<string, HTMLButtonElement>();
  private selected: SpellDef = SPELLS[0];

  // Practice: the caster's hands, the hold meter, and one status line that only speaks on change.
  private readonly canvas = el('canvas', { class: 'practice-hands', width: W, height: H });
  private readonly meter = el('div', { class: 'practice-meter', 'aria-hidden': 'true' }, el('span'));
  private readonly frame = el('div', { class: 'practice-frame' }, this.canvas, this.meter);
  private readonly status = el('p', { class: 'practice-status', 'aria-live': 'polite' });
  private readonly tally = el('p', { class: 'practice-tally' });
  private readonly trails = new Map<string, Point[]>();
  private view: View | null = null;
  private camera: string | null = 'Starting camera…';
  private framed = false;
  private notice: { text: string; until: number } | null = null;
  private outcome: { effect: string; until: number; success: boolean; power: number } | null = null;

  constructor(private readonly book: SpellBook, onBack: () => void, private readonly ui: Ui = noop) {
    this.root.append(
      el('header', { class: 'grimoire-header' },
        button('← Back', onBack, 'g-button g-button--quiet', ui, null),
        el('h2', {}, 'The Grimoire'),
        this.count),
      el('div', { class: 'grimoire-book' }, this.index,
        el('label', { class: 'grimoire-picker', for: 'grimoire-picker' }, 'Spell index', this.picker), this.page),
    );
    this.picker.addEventListener('change', () => {
      const spell = SPELLS.find((s) => s.id === this.picker.value);
      if (spell) this.select(spell);
    });
    this.index.addEventListener('keydown', (e) => this.step(e));
    book.onChange(() => { if (!this.root.hidden) this.render(); });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.root.hidden) { e.stopImmediatePropagation(); onBack(); } });
  }

  show(): void {
    this.framed = false;
    this.render();
    this.root.hidden = false;
    this.root.scrollTop = 0;
    const entry = this.picker.getClientRects().length ? this.picker : this.entries.get(this.selected.id);
    entry?.focus({ preventScroll: true });
    entry?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  hide(): void { conceal(this.root); }

  /** Why practice can't see hands yet (null once the camera is running). */
  setCamera(problem: string | null): void {
    this.camera = problem;
    if (!this.root.hidden && !this.framed) this.say(this.idle());
  }

  /** One frame from the gesture engine. Only the open page of a known spell listens. */
  listen(out: EngineOutput): void {
    if (this.root.hidden || !this.book.isKnown(this.selected.id)) return;
    const g = this.book.gestureFor(this.selected.id);
    if (!g) return;
    this.framed = true;
    const now = performance.now();
    this.draw(out, g, now);

    const progress = Math.max(0, ...[out.hold, out.bow, ...out.hands.map((h) => h.hold)].filter((h) => h?.gestureId === g.id).map((h) => h!.progress));
    this.meter.style.setProperty('--p', progress.toFixed(3));

    for (const f of out.fired) {
      if (f.gestureId === g.id) this.cast(now, f.detail);
      else {
        const other = this.book.gestures.find((x) => x.id === f.gestureId), spell = this.book.spellFor(f.gestureId);
        if (other && spell) this.notice = { text: `That was ${other.name}, which casts ${spell.name}.`, until: now + NOTICE_MS };
      }
    }
    if (this.notice && now > this.notice.until) this.notice = null;
    const hands = out.hands.filter((h) => h.landmarks).length, two = isDualGesture(g);
    const phase = (now % 4000) / 4000;
    const drill = this.selected.effect === 'frost' ? (phase < 0.5 ? 'The practice creature is preparing to lunge.' : 'Lunge! Interrupt it now.')
      : this.selected.effect === 'shield' ? (phase < 0.5 ? 'A practice blow is coming.' : 'The blow is here: raise your ward!') : null;
    this.say(this.notice?.text
      ?? (!hands ? (two ? 'Raise both hands where the camera can see them.' : 'Raise a hand where the camera can see it.')
        : two && hands < 2 ? 'This one takes both hands.'
          : progress > 0 ? 'Hold it…'
            : drill ? `${drill} ${g.hint}` : `Now: ${g.hint.charAt(0).toLowerCase()}${g.hint.slice(1)}`));
  }

  private cast(now: number, detail?: string): void {
    this.book.practise(this.selected.id);
    this.ui('ready');
    const n = this.book.practised(this.selected.id);
    this.notice = { text: n >= CAST_CAP ? 'Cast! You know this one by heart.' : 'Cast! Again.', until: now + NOTICE_MS };
    const phase = (now % 4000) / 4000;
    if (this.selected.effect === 'arrow' || this.selected.effect === 'frost' || this.selected.effect === 'shield') {
      this.outcome = { effect: this.selected.effect, until: now + NOTICE_MS, success: this.selected.effect === 'arrow' ? drawPower(detail) >= 0.9 : phase >= 0.5, power: drawPower(detail) };
    }
    if (this.selected.effect === 'arrow') this.notice.text = !detail?.includes('% draw') ? 'The practice arrow lands with a steady draw.' : drawPower(detail) >= 0.9 ? 'Full draw: the practice arrow lands deep.' : 'The arrow lands. Draw further for a stronger shot.';
    if (this.selected.effect === 'frost') this.notice.text = phase >= 0.5 ? 'The lunge stops in ice.' : 'Ice lands before the lunge. Try again as it lunges.';
    if (this.selected.effect === 'shield') this.notice.text = phase >= 0.5 ? 'The ward catches the practice blow.' : 'The ward rises early. Try again as the blow arrives.';
    this.renderTally();
    this.frame.classList.remove('is-cast');
    void this.frame.offsetWidth; // restart the CSS animation
    this.frame.classList.add('is-cast');
  }

  private say(text: string): void { if (this.status.textContent !== text) this.status.textContent = text; }

  private idle(): string { return this.camera ?? 'Raise a hand where the camera can see it.'; }

  /**
   * The caster's hands as a skeleton in the spell's colour. A held sign is framed close, so its
   * shape can be compared with the drawing; a movement shows the whole camera, with a fading trail.
   */
  private draw(out: EngineOutput, g: GestureDef, now: number): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const aspect = out.aspect || 4 / 3, whole: View = { x: aspect / 2, y: 0.5, span: Math.max(1, aspect * 0.75) };
    const moving = g.kind === 'swipe' || g.kind === 'circle' || g.kind === 'dual-motion' || g.kind === 'bow';
    const points = out.hands.flatMap((h) => h.landmarks ?? []);
    let target = whole;
    if (!moving && points.length) {
      const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      target = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, span: Math.min(whole.span, Math.max(0.3, (y1 - y0) * 1.5, (x1 - x0) * 1.5 * 0.75)) };
    }
    const v = this.view ??= target;
    v.x += (target.x - v.x) * FOLLOW; v.y += (target.y - v.y) * FOLLOW; v.span += (target.span - v.span) * FOLLOW;
    const px = (p: { x: number; y: number }) => [(p.x - v.x) / (v.span * 4 / 3) * W + W / 2, (p.y - v.y) / v.span * H + H / 2] as const;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const color = this.selected.color;

    // The fingertip (sigils) or palm (sweeps) leaves a fading trail for movements.
    for (const side of ['left', 'right']) {
      const lm = out.hands.find((h) => h.side === side)?.landmarks;
      const trail = (this.trails.get(side) ?? []).filter((p) => now - p.t < TRAIL_MS);
      if (lm && moving) trail.push({ ...lm[g.kind === 'circle' ? 8 : 9], t: now });
      this.trails.set(side, trail);
      ctx.strokeStyle = color;
      for (let i = 1; i < trail.length; i++) {
        const [x0, y0] = px(trail[i - 1]), [x1, y1] = px(trail[i]);
        ctx.globalAlpha = (1 - (now - trail[i].t) / TRAIL_MS) * 0.8;
        ctx.lineWidth = 3 + 6 * (i / trail.length);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    for (const hand of out.hands) {
      if (!hand.landmarks) continue;
      const lm = hand.landmarks;
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        const [x1, y1] = px(lm[a]), [x2, y2] = px(lm[b]);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
      ctx.fillStyle = '#f2ead8';
      for (const p of lm) { const [x, y] = px(p); ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill(); }
    }
    this.drawOutcome(ctx, now);
  }

  /** A small, repeatable illustration sits beside the hand rather than replacing gesture guidance. */
  private drawOutcome(ctx: CanvasRenderingContext2D, now: number): void {
    const effect = this.selected.effect;
    if (effect !== 'arrow' && effect !== 'frost' && effect !== 'shield') return;
    const outcome = this.outcome?.effect === effect && now < this.outcome.until ? this.outcome : null;
    const phase = (now % 4000) / 4000;
    ctx.save();
    ctx.translate(W - 114, 18);
    ctx.fillStyle = 'rgba(24, 30, 28, .8)';
    ctx.fillRect(0, 0, 100, 92);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#e8ddc5';
    ctx.fillStyle = '#e8ddc5';
    if (effect === 'arrow') {
      ctx.beginPath(); ctx.arc(70, 46, 21, 0, Math.PI * 2); ctx.arc(70, 46, 10, 0, Math.PI * 2); ctx.stroke();
      if (outcome) {
        const tip = 63 + outcome.power * 7;
        ctx.strokeStyle = '#f4c477';
        ctx.beginPath(); ctx.moveTo(tip - 40, 46); ctx.lineTo(tip, 46); ctx.lineTo(tip - 6, 42); ctx.moveTo(tip, 46); ctx.lineTo(tip - 6, 50); ctx.moveTo(tip - 34, 46); ctx.lineTo(tip - 40, 41); ctx.moveTo(tip - 34, 46); ctx.lineTo(tip - 40, 51); ctx.stroke();
      }
    } else if (effect === 'frost') {
      const arrested = !!outcome && outcome.success;
      const x = arrested ? 57 : 72 - (phase >= 0.5 ? (phase - 0.5) * 46 : 0);
      ctx.beginPath(); ctx.arc(x, 34, 9, 0, Math.PI * 2); ctx.moveTo(x, 43); ctx.lineTo(x - 8, 62); ctx.lineTo(x - 19, 69); ctx.moveTo(x - 8, 62); ctx.lineTo(x + 6, 70); ctx.moveTo(x - 3, 50); ctx.lineTo(x - 22, 47); ctx.stroke();
      if (outcome) {
        ctx.strokeStyle = '#9cdae7';
        ctx.beginPath(); ctx.moveTo(x - 24, 72); ctx.lineTo(x - 17, 47); ctx.lineTo(x - 8, 52); ctx.lineTo(x, 20); ctx.lineTo(x + 11, 45); ctx.lineTo(x + 17, 72); ctx.closePath(); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = '#e7c78c';
      ctx.beginPath(); ctx.arc(47, 46, 25, -Math.PI * 0.55, Math.PI * 0.55); ctx.stroke();
      const blow = outcome ? 68 : 91 - (phase >= 0.5 ? (phase - 0.5) * 42 : 0);
      ctx.strokeStyle = '#e8ddc5';
      ctx.beginPath(); ctx.moveTo(blow + 16, 36); ctx.lineTo(blow, 46); ctx.lineTo(blow + 16, 56); ctx.stroke();
      if (outcome && outcome.success) {
        ctx.strokeStyle = '#c8eef2';
        ctx.beginPath(); ctx.moveTo(69, 46); ctx.lineTo(60, 38); ctx.moveTo(69, 46); ctx.lineTo(59, 52); ctx.moveTo(69, 46); ctx.lineTo(72, 34); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Arrow keys walk the index; the page follows focus. */
  private step(e: KeyboardEvent): void {
    const order = SPELLS.map((s) => s.id), i = order.indexOf(this.selected.id);
    const next = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? i - 1
      : e.key === 'Home' ? 0 : e.key === 'End' ? order.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    this.select(SPELLS[Math.max(0, Math.min(order.length - 1, next))]);
    this.entries.get(this.selected.id)?.focus();
  }

  private select(spell: SpellDef): void {
    if (spell === this.selected) return;
    this.ui('hover');
    this.selected = spell;
    this.notice = null;
    this.outcome = null;
    this.trails.clear();
    this.view = null;
    this.canvas.getContext('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.render();
  }

  private render(): void {
    const known = SPELLS.filter((s) => this.book.isKnown(s.id)).length;
    this.count.textContent = `${known} of ${SPELLS.length} known`;
    this.renderIndex();
    this.renderPage();
  }

  private renderIndex(): void {
    const focused = this.index.contains(document.activeElement);
    this.picker.replaceChildren(...groups.map(({ label, spells }) => el('optgroup', { label },
      ...spells.map((s) => el('option', { value: s.id }, this.book.isKnown(s.id) ? s.name : `${s.name} · sealed`)))));
    this.picker.value = this.selected.id;
    this.entries.clear();
    this.index.replaceChildren(...groups.map(({ label, spells }) => el('section', { class: 'index-group' },
      el('h3', {}, label),
      el('div', { class: 'index-bough' }, indexStem(spells.length), el('ul', {}, ...spells.map((spell, i) => {
        const known = this.book.isKnown(spell.id), current = spell === this.selected;
        const b = el('button', {
          class: `index-entry${known ? '' : ' is-sealed'}`, type: 'button', tabindex: current ? 0 : -1, 'aria-label': known ? spell.name : `${spell.name}, sealed`,
          'aria-current': current ? 'true' : false, 'aria-controls': 'grimoire-page',
          onclick: () => this.select(spell),
        },
        el('span', { class: 'index-icon' }, createSpellIcon(spell.id)),
        el('span', { class: 'index-name' }, spell.name),
        known ? '' : el('span', { class: 'index-mark', 'aria-hidden': 'true' }, 'Sealed'));
        b.style.setProperty('--spell', spell.color);
        b.style.setProperty('--fork', `${stemOffsets[i % stemOffsets.length] + 17}px`);
        this.entries.set(spell.id, b);
        return el('li', {}, b);
      }))))));
    if (focused) this.entries.get(this.selected.id)?.focus({ preventScroll: true });
  }

  private renderPage(): void {
    const spell = this.selected, known = this.book.isKnown(spell.id);
    const g = this.book.gestureFor(spell.id);
    this.page.className = `grimoire-page${known ? '' : ' is-sealed'}`;
    this.page.style.setProperty('--spell', spell.color);
    this.page.scrollTop = 0;
    const head = el('header', { class: 'page-head' },
      el('div', {},
        el('h3', { id: 'grimoire-page-title' }, spell.name),
        known ? el('p', { class: 'page-lore' }, `“${spell.lore}”`) : el('p', { class: 'page-lore' }, 'Sealed')),
      el('div', { class: 'page-icon', 'aria-hidden': 'true' }, createSpellIcon(spell.id)));
    if (!known || !g) {
      this.page.replaceChildren(
        head,
        el('p', { class: 'page-seal' }, known ? 'No gesture is assigned to this spell.' : `Defeat the ruler at checkpoint ${spell.learnedAt} to learn this spell.`));
      return;
    }

    this.renderTally();
    this.status.textContent = this.idle();
    this.meter.hidden = !(g.kind === 'pose' || g.kind === 'dual-pose' || g.kind === 'dual-shape' || g.kind === 'bow');
    this.meter.style.setProperty('--p', '0');

    this.page.replaceChildren(
      el('div', { class: 'spell-reading' }, head,
        el('p', { class: 'page-effect' }, spell.effectText),
        el('ul', { class: 'page-facts' },
          el('li', {}, `Returns in ${spell.cooldown}s`),
          el('li', {}, isDualGesture(g) ? 'Both hands' : 'One hand')),
        el('section', { class: 'page-movement', 'aria-labelledby': 'page-move-title' },
          el('h4', { id: 'page-move-title' }, g.name),
          el('p', { class: 'movement-kind' }, GESTURE_GROUPS[g.group]),
          el('p', { class: 'page-hint' }, g.hint))),
      el('section', { class: 'casting-mirror', 'aria-label': 'Gesture practice' },
        el('figure', { class: 'page-diagram' }, createGestureDiagram(g), el('figcaption', {}, 'Gesture guide')),
        el('figure', { class: 'page-you' }, this.frame, el('figcaption', {}, 'Your hands')),
        el('div', { class: 'page-practice' }, this.status, this.tally)),
    );
  }

  private renderTally(): void {
    const n = Math.min(CAST_CAP, this.book.practised(this.selected.id));
    this.tally.replaceChildren(el('span', { class: 'tally-marks', 'aria-hidden': 'true' }, ...Array.from({ length: CAST_CAP }, (_, i) => el('i', { class: i < n ? 'is-done' : '' }))),
      n >= CAST_CAP ? 'Known by heart' : `Practised ${n} of ${CAST_CAP}`);
  }
}
