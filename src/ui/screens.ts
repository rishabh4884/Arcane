import { SPELLS } from '../config/spells.ts';
import { CHAPTERS, LEVELS, trailPoint, type LevelDef } from '../game/campaign.ts';
import type { Progress } from '../game/Progress.ts';
import { CREATURE_SPECS, type CreatureKind } from '../world/EncounterState.ts';
import type { EncounterSnapshot } from '../world/Encounter.ts';
import { el } from './dom.ts';
import './game.css';

/**
 * THE GAME'S SCREENS
 * ──────────────────
 * Loading, the main menu, the Journey (every level on four winding paths), level cards, pause,
 * victory and defeat, and the in-level HUD. Plain DOM over the living 3D wood. The Grimoire is in
 * grimoire.ts.
 */

export type Ui = (kind: 'hover' | 'select' | 'back' | 'unlock' | 'story' | 'ready') => void;
export const noop: Ui = () => undefined;

export function button(label: string, onClick: () => void, cls = 'g-button', ui: Ui = noop, sound: 'select' | 'back' | null = 'select'): HTMLButtonElement {
  const b = el('button', { class: cls, type: 'button' }, label);
  b.addEventListener('click', () => { if (sound) ui(sound); onClick(); });
  b.addEventListener('pointerenter', () => ui('hover'));
  b.addEventListener('focus', () => { if (b.matches(':focus-visible')) ui('hover'); });
  return b;
}

export function screen(id: string, label: string): HTMLElement {
  const s = el('section', { class: `g-screen g-screen--${id}`, id: `screen-${id}`, 'aria-label': label, hidden: true });
  document.body.append(s);
  return s;
}

export function conceal(node: HTMLElement): void {
  if (node.contains(document.activeElement) && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  node.hidden = true;
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ═════════════════════════════════ LOADING ═════════════════════════════════ */

export class LoadingScreen {
  readonly root = screen('loading', 'Loading');
  private readonly bar = el('span', { class: 'load-fill' });
  private readonly label = el('p', { class: 'load-label' }, 'Waking the wood…');
  private readonly enter: HTMLButtonElement;
  private readonly motes: HTMLCanvasElement = el('canvas', { class: 'load-motes', 'aria-hidden': 'true' });
  private raf = 0;

  constructor(onEnter: () => void, ui: Ui = noop) {
    const title = el('h1', { class: 'load-title' });
    for (const [i, ch] of [...'Arcane'].entries()) title.append(el('span', { style: { animationDelay: `${0.25 + i * 0.12}s` } }, ch));
    this.enter = button('Enter the Hushwood', onEnter, 'g-button g-button--primary load-enter', ui);
    this.enter.hidden = true;
    this.root.append(
      // The title card sits on the painted Edge, as a series opens on its first background.
      el('div', { class: 'load-painting', 'aria-hidden': 'true', style: { backgroundImage: `url(${import.meta.env.BASE_URL}art/sets/edge/paint.webp)` } }),
      this.motes,
      el('div', { class: 'load-bars', 'aria-hidden': 'true' }),
      el('div', { class: 'load-center' },
        title,
        el('div', { class: 'load-meter', role: 'progressbar', 'aria-label': 'Loading' }, this.bar),
        this.label,
        this.enter,
      ),
      el('p', { class: 'load-warning' }, 'Photosensitivity warning. Contains bright flashes and sudden camera movement.'),
    );
    this.root.hidden = false;
    this.drawMotes();
  }

  setProgress(fraction: number, label: string): void {
    this.bar.style.transform = `scaleX(${Math.max(0.02, Math.min(1, fraction))})`;
    this.label.textContent = label;
  }

  ready(): void {
    this.setProgress(1, 'The wood is listening.');
    this.enter.hidden = false;
    this.enter.focus({ preventScroll: true });
  }

  hide(): void {
    if (this.root.contains(document.activeElement) && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.root.classList.add('leaving');
    window.setTimeout(() => { conceal(this.root); cancelAnimationFrame(this.raf); }, 900);
  }

  /** Drifting embers behind the title. */
  private drawMotes(): void {
    const c = this.motes, g = c.getContext('2d');
    if (!g || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const motes = Array.from({ length: 42 }, () => ({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.3, s: 0.01 + Math.random() * 0.022, p: Math.random() * 6 }));
    const frame = (time: number) => {
      // Resizing a canvas reallocates it; only do so when the screen actually changed size.
      const w = Math.round(c.clientWidth * devicePixelRatio), h = Math.round(c.clientHeight * devicePixelRatio);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.clearRect(0, 0, w, h);
      for (const m of motes) {
        m.y -= m.s * 0.01;
        if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
        const x = (m.x + Math.sin(time * 0.0004 + m.p) * 0.02) * w, y = m.y * h;
        const a = 0.25 + 0.5 * (Math.sin(time * 0.002 + m.p) * 0.5 + 0.5);
        const grad = g.createRadialGradient(x, y, 0, x, y, m.r * 6 * devicePixelRatio);
        grad.addColorStop(0, `rgba(255,214,150,${a})`);
        grad.addColorStop(1, 'rgba(255,214,150,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(x, y, m.r * 6 * devicePixelRatio, 0, Math.PI * 2); g.fill();
      }
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
}

/* ═════════════════════════════════ MAIN MENU ═════════════════════════════════ */

export interface MenuActions { onContinue(): void; onNew(): void; onJourney(): void; onGrimoire(): void; onSettings(): void; onReset(): void }

export class MenuScreen {
  readonly root = screen('menu', 'Main menu');
  private readonly cont = el('div', { class: 'menu-actions' });
  private readonly status = el('p', { class: 'menu-status' });
  private readonly freedNote = el('p', { class: 'menu-freed', hidden: true }, 'The Hushwood is free. Its lights are home.');

  constructor(private readonly actions: MenuActions, private readonly ui: Ui = noop) {
    const credits = el('dialog', { class: 'credits', 'aria-label': 'Developers' });
    credits.append(el('h2', {}, 'Developers'), ...['Rishabh Patel', 'Darshil Patel'].map(name =>
      el('p', {}, el('span', { class: 'credits-portrait', 'aria-hidden': 'true' }), name)),
      button('Close', () => credits.close(), 'g-button g-button--quiet', ui));
    this.root.append(
      el('div', { class: 'menu-panel' },
        el('p', { class: 'menu-eyebrow' }, 'The Hushwood'),
        el('h1', { class: 'menu-title' }, 'Arcane'),
        el('p', { class: 'menu-tag' }, 'Something took the light. Take it back.'),
        this.freedNote,
        this.cont,
        this.status,
        button('Developers', () => credits.showModal(), 'g-button g-button--quiet', ui),
        credits,
      ),
      el('p', { class: 'menu-foot' }, 'Esc pauses · M mutes'),
      el('p', { class: 'menu-privacy' }, 'Played with your hands through your webcam. Nothing is recorded or sent anywhere.'),
    );
  }

  show(progress: Progress, camera: string): void {
    const frontier = progress.frontier;
    this.cont.replaceChildren();
    if (progress.started) {
      const label = progress.freed ? 'Return to the wood' : `Continue — ${frontier.id}. ${frontier.name}`;
      this.cont.append(button(label, this.actions.onContinue, 'g-button g-button--primary', this.ui));
    } else {
      this.cont.append(button('Begin the Journey', this.actions.onNew, 'g-button g-button--primary', this.ui));
    }
    this.cont.append(
      button('Journey', this.actions.onJourney, 'g-button', this.ui),
      button('Grimoire', this.actions.onGrimoire, 'g-button', this.ui),
      button('Settings', this.actions.onSettings, 'g-button', this.ui),
    );
    if (progress.started) {
      const reset = button('Forget the journey', () => { if (window.confirm('Start over? Your progress and learned spells will be forgotten.')) this.actions.onReset(); }, 'g-button g-button--quiet', this.ui);
      this.cont.append(reset);
    }
    this.freedNote.hidden = !progress.freed;
    this.status.textContent = `${progress.completedCount} of ${LEVELS.length} checkpoints · ${camera}`;
    this.root.hidden = false;
    this.root.classList.remove('leaving');
  }

  hide(): void { conceal(this.root); }
}

/* ═════════════════════════════════ JOURNEY ═════════════════════════════════ */

const KIND_LABEL: Record<LevelDef['kind'], string> = { normal: 'Three waves', sub: 'Three waves, then a sub-boss', final: 'Final boss' };

export class JourneyScreen {
  readonly root = screen('journey', 'The Journey');
  private readonly track = el('div', { class: 'journey-track' });
  private readonly card = el('aside', { class: 'level-card', hidden: true, role: 'dialog', 'aria-labelledby': 'level-card-title' });
  private opener: HTMLElement | null = null;

  constructor(private readonly onBegin: (level: LevelDef) => void, private readonly onBack: () => void, private readonly ui: Ui = noop) {
    this.root.append(
      el('header', { class: 'g-header' },
        button('← Back', onBack, 'g-button g-button--quiet', ui, null),
        el('div', {}, el('p', { class: 'g-eyebrow' }, 'Forty-eight checkpoints · four reaches'), el('h2', {}, 'The Journey')),
      ),
      this.track,
      this.card,
    );
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.root.hidden) { e.stopImmediatePropagation(); if (!this.card.hidden) { this.ui('back'); this.closeCard(); } else onBack(); } });
  }

  show(progress: Progress, admin = false): void {
    this.track.replaceChildren();
    const map = el('div', { class: 'woodland-map' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('class', 'chapter-line');
    // Equal arc-length intervals leave each marker room even near the heart.
    const trail = document.createElementNS(svg.namespaceURI, 'path');
    trail.setAttribute('d', Array.from({ length: 385 }, (_, i) => (i ? 'L' : 'M') + trailPoint(i / 384).join(' ')).join(' '));
    svg.append(trail);
    map.append(svg);
    LEVELS.forEach((level, index) => {
      const unlocked = admin || progress.isUnlocked(level.id);
      const [x, y] = trailPoint(index / (LEVELS.length - 1));
      const node = el('button', {
        class: `level-node level-node--${level.kind}${progress.isComplete(level.id) ? ' is-done' : ''}${unlocked ? '' : ' is-locked'}${progress.frontier.id === level.id ? ' is-next' : ''}`,
        type: 'button', disabled: !unlocked, title: level.name,
        'aria-label': `Checkpoint ${level.id}, ${level.name}${unlocked ? '' : ', locked'}`,
        style: { left: x + '%', top: y + '%' },
        onclick: () => { this.ui('select'); if (admin) this.onBegin(level); else this.openCard(level, progress); },
      }, el('span', { class: 'node-num' }, String(level.id)));
      map.append(node);
    });
    this.track.append(map);
    this.card.hidden = true; this.opener = null;
    this.root.hidden = false;
    const next = this.track.querySelector<HTMLElement>('.is-next');
    next?.scrollIntoView({ block: 'center' });
    next?.focus({ preventScroll: true });
  }

  private closeCard(): void {
    conceal(this.card); this.opener?.focus({ preventScroll: true }); this.opener = null;
  }

  private openCard(level: LevelDef, progress: Progress): void {
    if (this.card.hidden) this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const chapter = CHAPTERS[level.chapter - 1];
    const kinds = new Set<CreatureKind>();
    for (const wave of level.waves) for (const g of wave) kinds.add(g.kind);
    const reward = level.reward ? SPELLS.find((s) => s.id === level.reward) : undefined;
    const record = progress.record(level.id);
    this.card.replaceChildren(
      el('p', { class: 'g-eyebrow' }, `${chapter.numeral} · ${chapter.name} · Checkpoint ${level.id}`),
      el('h3', { id: 'level-card-title' }, level.name),
      el('p', { class: 'card-kind' }, KIND_LABEL[level.kind]),
      level.boss ? el('p', { class: 'card-boss' }, `${CREATURE_SPECS[level.boss].name} — ${CREATURE_SPECS[level.boss].title ?? ''}`) : '',
      kinds.size ? el('ul', { class: 'card-foes' }, ...[...kinds].map((k) => el('li', {}, CREATURE_SPECS[k].name))) : '',
      reward ? el('p', { class: 'card-reward' }, 'Surrenders a legendary spell: ', el('strong', {}, reward.name)) : '',
      record ? el('p', { class: 'card-record' }, `Best: ${fmtTime(record.time)} · ${'★'.repeat(record.stars)}`) : '',
      el('div', { class: 'card-actions' },
        button('Close', () => this.closeCard(), 'g-button g-button--quiet', this.ui, 'back'),
        button(record ? 'Play again' : 'Begin', () => this.onBegin(level), 'g-button g-button--primary', this.ui)),
    );
    this.card.hidden = false;
    this.card.querySelector<HTMLButtonElement>('.g-button--primary')?.focus({ preventScroll: true });
  }

  hide(): void { conceal(this.root); conceal(this.card); }
}

/* ═════════════════════════════════ PAUSE ═════════════════════════════════ */

export interface PauseActions { onResume(): void; onRestart(): void; onGrimoire(): void; onSettings(): void; onLeave(): void }

export class PauseScreen {
  readonly root = screen('pause', 'Paused');
  private readonly eyebrow = el('p', { class: 'g-eyebrow' }, 'The wood waits');
  constructor(actions: PauseActions, ui: Ui = noop) {
    this.root.append(el('div', { class: 'pause-panel' },
      this.eyebrow,
      el('h2', {}, 'Paused'),
      button('Resume', actions.onResume, 'g-button g-button--primary', ui, 'back'),
      button('Restart level', actions.onRestart, 'g-button', ui),
      button('Grimoire', actions.onGrimoire, 'g-button', ui),
      button('Settings', actions.onSettings, 'g-button', ui),
      button('Leave to the Journey', actions.onLeave, 'g-button g-button--quiet', ui, 'back')));
  }
  show(level?: LevelDef): void {
    this.eyebrow.textContent = level ? `${CHAPTERS[level.chapter - 1].numeral} · ${CHAPTERS[level.chapter - 1].name} · Checkpoint ${level.id}` : 'The wood waits';
    this.root.hidden = false; this.root.querySelector<HTMLButtonElement>('.g-button--primary')?.focus({ preventScroll: true });
  }
  hide(): void { conceal(this.root); }
}

/* ═════════════════════════════════ RESULTS ═════════════════════════════════ */

export class ResultScreen {
  readonly root = screen('result', 'Result');
  constructor(private readonly ui: Ui = noop) {}

  defeat(level: LevelDef, actions: { retry: () => void; journey: () => void }): void {
    this.root.replaceChildren(el('div', { class: 'result-panel result-panel--lost' },
      el('p', { class: 'g-eyebrow' }, `Level ${level.id} · ${level.name}`),
      el('h2', { class: 'result-title' }, 'The wood claims you'),
      el('p', { class: 'result-whisper' }, 'Rest. The wood forgets quickly. So can you.'),
      el('div', { class: 'result-actions' },
        button('Journey', actions.journey, 'g-button g-button--quiet', this.ui),
        button('Try again', actions.retry, 'g-button g-button--primary', this.ui))));
    this.root.hidden = false;
    this.root.querySelector<HTMLButtonElement>('.g-button--primary')?.focus({ preventScroll: true });
  }

  hide(): void { conceal(this.root); }
}

/* ═════════════════════════════════ IN-LEVEL HUD ═════════════════════════════════ */

export class GameHud {
  readonly root = el('section', { class: 'game-hud', hidden: true, 'aria-label': 'Level' });
  private readonly health = el('div', { class: 'hud-vital', role: 'meter', 'aria-label': 'Vitality', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  private readonly healthFill = el('span', { class: 'hud-vital-fill' });
  private readonly healthGhost = el('span', { class: 'hud-vital-ghost' });
  private readonly waves = el('div', { class: 'hud-waves' });
  private readonly boss = el('div', { class: 'hud-boss', hidden: true });
  private readonly bossName = el('p', { class: 'hud-boss-name', 'aria-live': 'polite' });
  private readonly bossFill = el('span', { class: 'hud-boss-fill' });
  private readonly bossGhost = el('span', { class: 'hud-boss-ghost' });
  private readonly banner = el('div', { class: 'hud-banner', 'aria-live': 'polite' });
  private speechTime = 0;
  private readonly dialogue = el('div', { class: 'hud-dialogue', role: 'status', hidden: true });
  private readonly tip = el('p', { class: 'hud-tip' });
  /** Character trial only: one button per attack of the creature on the field. */
  private readonly trial = el('div', { class: 'hud-trial', hidden: true });
  private ghost = 100;
  private bossGhostValue = 1;
  private bannerTimer = 0;
  private tipTimer = 0;
  private healthValue = -1;
  private waveKey = '';
  private bossKey = '';

  constructor(parent: HTMLElement, onPause: () => void) {
    const pause = el('button', { class: 'hud-pause', type: 'button', 'aria-label': 'Pause (Esc)' }, el('span'), el('span'));
    pause.addEventListener('click', onPause);
    this.health.append(this.healthGhost, this.healthFill);
    this.boss.append(this.bossName, el('span', { class: 'hud-boss-track' }, this.bossGhost, this.bossFill, el('i', { style: { left: '33%' } }), el('i', { style: { left: '67%' } })));
    this.root.append(el('div', { class: 'hud-top' }, this.health, this.waves, pause), this.boss, this.banner, this.tip, this.trial, this.dialogue);
    parent.append(this.root);
  }

  start(level: LevelDef, onAttack?: (id: string) => void, switchTrial?: (kind: CreatureKind) => void): void {
    const chapter = CHAPTERS[level.chapter - 1];
    this.boss.hidden = true;
    this.dialogue.hidden = true;
    this.ghost = 100;
    this.healthValue = -1;
    this.tipTimer = 10.6;
    this.waveKey = '';
    this.bossKey = '';
    this.bossGhostValue = 1;
    this.tip.textContent = level.tip ?? '';
    this.tip.hidden = !level.tip;
    this.trial.hidden = !level.trial;
    this.trial.replaceChildren(...(level.trial && level.boss ? CREATURE_SPECS[level.boss].attacks.map((a) => button(a.id[0].toUpperCase() + a.id.slice(1), () => onAttack?.(a.id))) : []));
    if (level.trial && switchTrial) {
      const select = el('select', {'aria-label': 'Switch trial creature'}, ...Object.entries(CREATURE_SPECS)
        .map(([id, spec]) => el('option', {value: id, selected: id === level.boss}, spec.name)));
      select.onchange = () => switchTrial(select.value as CreatureKind);
      this.trial.prepend(select);
    }
    this.root.hidden = false;
    this.banner.classList.remove('shown');
    this.bannerTimer = 0;
    // Give a named opening scene room to settle back onto the playable bank.
    if (!(level.before && level.boss && !level.trial)) {
      this.show(level.name, `${chapter.numeral} · Checkpoint ${level.id}`, 2.6);
    }
  }

  hide(): void { conceal(this.root); }

  speak(speaker: string, text: string, seconds = 0): void {
    this.banner.classList.remove('shown');
    this.speechTime = seconds;
    this.dialogue.replaceChildren(el('span', {}, speaker), el('p', {}, text));
    this.dialogue.hidden = false;
  }

  /** A large centred line that fades: wave calls, boss names, the end of a fight. */
  show(text: string, sub = '', seconds = 2.4): void {
    this.banner.replaceChildren(el('h2', {}, text), sub ? el('p', {}, sub) : '');
    this.banner.classList.remove('shown');
    void this.banner.offsetWidth;
    this.banner.classList.add('shown');
    this.bannerTimer = seconds;
  }

  update(s: EncounterSnapshot, dt: number): void {
    this.speechTime = Math.max(0, this.speechTime - dt);
    if (s.mode !== 'boss-intro' && !this.speechTime) this.dialogue.hidden = true;
    this.bannerTimer -= dt;
    if (this.bannerTimer <= 0) this.banner.classList.remove('shown');
    const hp = Math.max(0, s.player.health);
    this.ghost += (hp - this.ghost) * Math.min(1, dt * 1.5);
    if (this.ghost < hp) this.ghost = hp;
    this.healthFill.style.transform = `scaleX(${hp / 100})`;
    this.healthGhost.style.transform = `scaleX(${this.ghost / 100})`;
    const value = Math.ceil(hp);
    if (value !== this.healthValue) {
      this.healthValue = value;
      this.health.setAttribute('aria-valuenow', String(value));
    }
    this.health.dataset.low = String(hp < 30);
    this.tipTimer -= dt;
    if (this.tipTimer <= 0) this.tip.hidden = true;
    this.root.dataset.dark = String(s.player.darkness > 0);
    const waveKey = `${s.waves}:${s.wave}:${s.mode}:${s.alive}`;
    if (waveKey !== this.waveKey) {
      this.waveKey = waveKey;
      this.waves.setAttribute('aria-label', s.waves > 0 ? `Wave ${Math.max(1, s.wave)} of ${s.waves}` : '');
      const dots = Array.from({ length: s.waves }, (_, i) => el('i', { class: i < s.wave - (s.mode === 'wave' ? 1 : 0) || s.mode === 'boss' || s.mode === 'boss-intro' || s.mode === 'won' ? 'done' : i === s.wave - 1 ? 'now' : '' }));
      this.waves.replaceChildren(el('span', { class: 'hud-wave-dots', 'aria-hidden': 'true' }, ...dots), el('span', { class: 'hud-left-count' }, s.mode === 'wave' ? `${s.alive} remain` : ''));
    }
    if (s.boss) {
      this.boss.hidden = false;
      const f = Math.max(0, s.boss.health / s.boss.max);
      this.bossGhostValue += (f - this.bossGhostValue) * Math.min(1, dt * 1.2);
      if (this.bossGhostValue < f) this.bossGhostValue = f;
      this.bossFill.style.transform = `scaleX(${f})`;
      this.bossGhost.style.transform = `scaleX(${this.bossGhostValue})`;
      if (s.boss.name !== this.bossKey) {
        this.bossKey = s.boss.name;
        this.bossName.replaceChildren(el('strong', {}, s.boss.name));
        if (s.boss.title) this.bossName.append(el('span', {}, s.boss.title));
      }
    } else this.boss.hidden = true;
  }

  hideTip(): void { this.tip.hidden = true; }
}
