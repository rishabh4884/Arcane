import type { AudioEngine } from '../audio/AudioEngine.ts';
import type { EngineOutput } from '../gestures/GestureEngine.ts';
import { SCRIPTS } from '../cutscene/scripts.ts';
import { CutscenePlayer } from '../cutscene/Cutscene.ts';
import type { SpellBook } from '../spells/SpellBook.ts';
import type { SettingsPanel } from '../ui/SettingsPanel.ts';
import { GrimoireScreen } from '../ui/grimoire.ts';
import { GameHud, JourneyScreen, LoadingScreen, MenuScreen, PauseScreen, ResultScreen, type Ui } from '../ui/screens.ts';
import type { World } from '../world/World.ts';
import { chapterOf, levelById, LEVELS, trialLevel, type LevelDef } from './campaign.ts';
import { CREATURE_SPECS, type CreatureKind } from '../world/EncounterState.ts';
import { Progress } from './Progress.ts';

type State = 'loading' | 'menu' | 'journey' | 'grimoire' | 'cutscene' | 'level' | 'paused' | 'result' | 'explore';

export interface GameDeps {
  world: World;
  audio: AudioEngine;
  book: SpellBook;
  settings: SettingsPanel;
  hudRoot: HTMLElement;
  /** Opens the camera and starts hand tracking. */
  startCamera(): Promise<void>;
}

/**
 * THE GAME
 * ────────
 * The flow from the loading screen to the freed wood: menus, the Journey, cutscenes before and
 * after levels, the level itself (waves, bosses, banners), pause, results, learning legendary
 * spells, and the ending that turns the Hushwood bright again.
 */
export class Game {
  readonly progress = new Progress();
  private state: State = 'loading';
  private readonly loading: LoadingScreen;
  private readonly menu: MenuScreen;
  private readonly journey: JourneyScreen;
  private readonly grimoire: GrimoireScreen;
  private readonly pause: PauseScreen;
  private readonly result: ResultScreen;
  private readonly hud: GameHud;
  private readonly cutscenes: CutscenePlayer;
  private readonly walkKeys = new Set<string>();
  private trailProgress = 0;
  private trailYaw = 0;
  private readonly walkStatus = document.createElement('div');
  private level: LevelDef | null = null;
  private grimoireReturn: State = 'menu';
  private cameraState = 'Camera not started';
  private last = performance.now();
  private resolved = false;
  private run = 0;
  private cheatCode = '';

  constructor(private readonly deps: GameDeps) {
    const ui: Ui = (kind) => deps.audio.ui(kind);
    deps.book.setLearned(this.progress.learned);
    this.loading = new LoadingScreen(() => this.enter(), ui);
    this.menu = new MenuScreen({
      onContinue: () => this.playLevel(this.progress.frontier),
      onNew: () => this.playLevel(LEVELS[0]),
      onJourney: () => this.openJourney(),
      onGrimoire: () => this.openGrimoire('menu'),
      onSettings: () => deps.settings.toggle(true),
      onReset: () => { this.progress.reset(); deps.world.resetGroundMemory(); deps.book.setLearned([]); this.toMenu(); },
    }, ui);
    this.journey = new JourneyScreen((level) => { this.journey.hide(); this.playLevel(level); }, () => { ui('back'); this.toMenu(); }, ui);
    this.grimoire = new GrimoireScreen(deps.book, () => { ui('back'); this.closeGrimoire(); }, ui);
    this.pause = new PauseScreen({
      onResume: () => this.resume(),
      onRestart: () => { this.resume(); if (this.level) this.startLevel(this.level); },
      onGrimoire: () => { this.pause.hide(); this.openGrimoire('paused'); },
      onSettings: () => deps.settings.toggle(true),
      onLeave: () => { this.resume(); this.leaveLevel(); this.openJourney(); },
    }, ui);
    this.result = new ResultScreen(ui);
    this.hud = new GameHud(deps.hudRoot, () => this.pauseGame());
    this.cutscenes = new CutscenePlayer(deps.world, ui, (kind) => deps.audio.storySound(kind));
    this.walkStatus.className = 'walk-status';
    this.walkStatus.hidden = true;
    deps.hudRoot.append(this.walkStatus);
    window.addEventListener('keyup', e => this.walkKeys.delete(e.code));
    window.addEventListener('blur', () => this.walkKeys.clear());
    this.setBody('loading');
    deps.world.setAmbient(true);
    deps.world.setMood(this.progress.freed ? 'dawn' : 'edge', 0.01);
    deps.world.events.on((e) => this.onEvent(e));
    window.addEventListener('keydown', (e) => {
      if (this.state === 'explore' && deps.settings.isClosed) {
        if (e.key === 'Escape') { this.toMenu(); return; }
        if (['KeyW','KeyS','KeyA','KeyD'].includes(e.code)) { this.walkKeys.add(e.code); e.preventDefault(); return; }
      }
      if (this.tryCheat(e)) return;
      if (e.key !== 'Escape' || e.repeat) return;
      if (document.querySelector<HTMLElement>('#spellbook')?.hidden === false) return;
      if (this.state === 'level') this.pauseGame();
      else if (this.state === 'paused') { ui('back'); this.resume(); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'level' && !(window as unknown as { __arcaneStay?: boolean }).__arcaneStay) this.pauseGame(); });
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.state === 'explore' && deps.settings.isClosed && !document.hidden) this.walkFrame(dt);
      if (this.state === 'level' || this.state === 'paused') this.hud.update(deps.world.snapshot(), this.state === 'paused' ? 0 : dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Keyboard-only development shortcuts, without player-facing combat controls. */
  private tryCheat(event: KeyboardEvent): boolean {
    if (this.state !== 'level' || !this.deps.settings.isClosed || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return false;
    if (event.key.length !== 1) return false;
    this.cheatCode = (this.cheatCode + event.key.toLowerCase()).slice(-7);
    const secret = (['rishabh','darshil'] as const).find(code=>this.cheatCode.endsWith(code));
    if (secret) {
      this.cheatCode = '';
      if (!this.deps.world.awakenSecret(secret)) return false;
      event.preventDefault(); return true;
    }
    const wave = this.cheatCode.endsWith('hush'), level = this.cheatCode.endsWith('wood');
    if (!wave && !level) return false;
    this.cheatCode = '';
    if (!(wave ? this.deps.world.skipCurrentWave() : this.deps.world.skipLevel())) return false;
    event.preventDefault();
    if (wave) this.hud.show('The hush answers', 'The foe falls', 1.6);
    return true;
  }

  /** Warm the wood up behind the loading screen: shaders, every creature, the hand model. */
  async boot(warm: (step: (fraction: number, label: string) => void) => Promise<void>): Promise<void> {
    try {
      await warm((f, label) => this.loading.setProgress(f, label));
    } catch (error) {
      console.warn('[arcane] warm-up step failed', error);
    }
    this.loading.ready();
  }

  private async enter(): Promise<void> {
    this.deps.audio.unlock();
    this.loading.hide();
    this.cameraState = 'Starting camera…';
    this.toMenu();
    try {
      await this.deps.startCamera();
      this.cameraState = 'Camera ready';
      this.grimoire.setCamera(null);
    } catch (error) {
      console.warn('[arcane] camera failed', error);
      this.cameraState = 'Camera unavailable: allow camera access to cast';
      this.grimoire.setCamera(this.cameraState);
    }
    if (this.state === 'menu') this.menu.show(this.progress, this.cameraState);
  }

  /** Every frame from the gesture engine, for screens that watch the hands (the Grimoire's practice). */
  observe(out: EngineOutput): void { this.grimoire.listen(out); }

  private setBody(state: State): void {
    this.state = state;
    this.walkStatus.hidden = state !== 'explore';
    this.walkKeys.clear();
    const c = document.body.classList;
    c.toggle('is-intro', state === 'loading');
    c.toggle('is-menu', state === 'menu' || state === 'journey' || state === 'grimoire' || state === 'result');
    c.toggle('is-paused', state === 'paused');
    c.toggle('is-playing', state === 'level' || state === 'paused');
  }

  private hideScreens(): void {
    this.menu.hide(); this.journey.hide(); this.grimoire.hide(); this.pause.hide(); this.result.hide();
  }

  private toMenu(): void {
    this.hideScreens();
    this.hud.hide();
    this.deps.world.stopLevel();
    this.deps.world.setAmbient(true);
    this.deps.world.setMood(this.progress.freed ? 'dawn' : 'edge', 2.5);
    this.deps.world.setRegion(this.progress.freed ? 'dawn' : 'edge');
    this.setBody('menu');
    this.menu.show(this.progress, this.cameraState);
  }

  private openJourney(admin = false): void {
    this.hideScreens();
    this.hud.hide();
    this.deps.world.setAmbient(true);
    this.setBody('journey');
    this.journey.show(this.progress, admin);
  }

  private openGrimoire(from: State): void {
    this.grimoireReturn = from;
    this.hideScreens();
    this.setBody(from === 'paused' ? 'paused' : 'grimoire');
    this.grimoire.show();
  }

  private closeGrimoire(): void {
    this.grimoire.hide();
    if (this.grimoireReturn === 'paused') this.pause.show(this.level ?? undefined);
    else this.toMenu();
  }

  /** Play a level, with its opening cutscene when it has one. */
  private async playLevel(level: LevelDef): Promise<void> {
    this.hideScreens();
    this.hud.hide();
    const opening = [...(level.visions ?? []), ...(level.before ? [level.before] : [])];
    if (opening.length) {
      this.setBody('cutscene');
      this.deps.world.stopLevel();
      for (const scene of opening) {
        await this.cutscenes.play(SCRIPTS[scene]);
        this.progress.markSeen(scene);
      }
    }
    this.startLevel(level);
  }

  adminMap(): void {
    if (this.cutscenes.active) return;
    this.leaveLevel();
    this.openJourney(true);
  }

  walkTrail(): void {
    if (this.cutscenes.active) return;
    this.leaveLevel(); this.hideScreens();
    this.setBody('explore');
    this.deps.world.setAmbient(false);
    this.trailProgress = 0; this.trailYaw = 0;
    this.walkFrame(0);
  }

  private walkFrame(dt: number): void {
    const axis = (a: string,b: string) => Number(this.walkKeys.has(a)) - Number(this.walkKeys.has(b));
    this.trailProgress = Math.max(0, Math.min(1, this.trailProgress + axis('KeyW','KeyS') * dt / 115));
    this.trailYaw += axis('KeyD','KeyA') * dt * 1.5;
    const level = LEVELS[Math.round(this.trailProgress * (LEVELS.length - 1))];
    this.deps.world.exploreTrail(this.trailProgress, this.trailYaw, level);
    const hint = level.name + ' · W/S walk · A/D turn · Esc leaves';
    if (this.walkStatus.textContent !== hint) this.walkStatus.textContent = hint;
  }

  /** Admin character trial: one creature alone, nothing saved. */
  trial(kind: CreatureKind): void {
    this.deps.settings.toggle(false);
    this.hideScreens();
    this.hud.hide();
    this.startLevel(trialLevel(kind));
  }

  private startLevel(level: LevelDef): void {
    this.run++;
    this.level = level;
    this.resolved = false;
    this.hideScreens();
    if (!level.trial) this.progress.setLast(level.id);
    this.deps.world.startLevel(level, chapterOf(level).mood);
    this.setBody('level');
    this.hud.start(level, (id) => this.deps.world.forceAttack(id), kind => this.trial(kind));
  }

  private leaveLevel(): void {
    this.deps.world.stopLevel();
    this.hud.hide();
    this.run++;
    this.level = null;
  }

  private pauseGame(): void {
    if (this.state !== 'level') return;
    this.setBody('paused');
    this.pause.show(this.level ?? undefined);
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.pause.hide();
    this.grimoire.hide();
    this.setBody('level');
  }

  private onEvent(e: Parameters<Parameters<World['events']['on']>[0]>[0]): void {
    if (this.state !== 'level' && this.state !== 'paused') return;
    switch (e.type) {
      case 'wave':
        this.hud.show(`Wave ${e.index + 1}`, e.index + 1 === e.total ? 'The last of them' : `of ${e.total}`, 2);
        if (e.index > 0) this.hud.hideTip();
        break;
      case 'wave-clear':
        this.hud.show('The wood stills', 'for a breath…', 2.2);
        break;
      case 'goblin-call':
        this.hud.speak('Bramble Goblin', e.text, 2.4);
        break;
      case 'boss-memory':
        void this.bossMemory(e.scene);
        break;
      case 'boss-dialogue':
        this.hud.hideTip();
        this.hud.speak(e.speaker, e.text);
        break;
      case 'boss':
        // The health bar carries the introduction. Leave the first tell clear.
        if (e.phase > 0) this.hud.show(e.phase === 1 ? `${e.name} grows angry` : `${e.name} is desperate`, e.phase === 1 ? 'Its court answers' : 'Hold on', 2.4);
        this.hud.hideTip();
        break;
      case 'darkness':
        this.hud.show('The light is being eaten', 'Cast light — Sunflare, Stormstrike — to break it', 2.8);
        break;
      case 'encounter':
        if (e.mode === 'won') void this.won();
        else if (e.mode === 'lost') this.lost();
        break;
    }
  }

  private async bossMemory(scene: string): Promise<void> {
    const run = this.run;
    this.hud.hide();
    this.setBody('cutscene');
    await this.cutscenes.play(SCRIPTS[scene]);
    if (this.run !== run) return;
    this.progress.markSeen(scene);
    this.setBody('level');
    this.hud.root.hidden = false;
  }

  private async won(): Promise<void> {
    if (this.resolved || !this.level) return;
    this.resolved = true;
    const level = this.level;
    const run = this.run;
    const stats = this.deps.world.snapshot().stats;
    // A field farewell takes the living rig before the encounter can clear it.
    const scene=level.after ? SCRIPTS[level.after] : undefined;
    if(scene?.fallenAt && !level.trial){
      this.hud.hide();
      this.setBody('cutscene');
      await this.cutscenes.play(scene,true);
      if(this.run!==run)return;
      this.progress.markSeen(scene.id);
      this.deps.world.stopLevel();
      this.setBody('level');
      this.hud.root.hidden=false;
    }
    this.hud.show(level.trial ? 'Trial complete' : 'Checkpoint reached', level.trial ? CREATURE_SPECS[level.boss!].name : level.whisper, 3.4);
    let remaining = 3400;
    let last = performance.now();
    while (remaining > 0 && this.run === run) {
      await wait(100);
      const now = performance.now();
      if (this.state === 'level' && !document.hidden) remaining -= now - last;
      last = now;
    }
    if (this.run !== run) return;
    if (level.trial) { this.toMenu(); return; }
    this.progress.complete(level, stats.time, stats.damageTaken);
    this.deps.book.setLearned(this.progress.learned);
    this.hud.hide();
    this.deps.world.stopLevel();
    if (scene && !scene.fallenAt) {
      this.setBody('cutscene');
      await this.cutscenes.play(scene);
      if (this.run !== run) return;
      this.progress.markSeen(scene.id);
    }
    const next = levelById(level.id + 1);
    if (!next) { this.toMenu(); return; }
    this.setBody('level');
    await this.deps.world.followRoad(next,()=>this.run===run,()=>this.state!=='level'||document.hidden);
    if(this.run===run) await this.playLevel(next);
  }

  private lost(): void {
    if (this.resolved || !this.level) return;
    this.resolved = true;
    const level = this.level;
    window.setTimeout(() => {
      this.hud.hide();
      this.deps.world.stopLevel();
      this.deps.world.setAmbient(true);
      this.setBody('result');
      this.result.defeat(level, { retry: () => this.startLevel(level), journey: () => this.openJourney() });
    }, 2200);
  }

  /** Development hooks. */
  debug() {
    return {
      /** Leave the loading screen as the Enter button does (opens the camera). */
      enter: () => this.enter(),
      play: (id: number) => {
        const level = levelById(id);
        if (!level) return;
        if (this.state === 'loading') this.loading.hide();
        this.startLevel(level);
      },
      scene: async (id: string) => { const s = SCRIPTS[id]; if (s) { this.hideScreens(); this.setBody('cutscene'); await this.cutscenes.play(s); this.toMenu(); } },
      win: () => { this.progress.complete(this.level!, 10, 0); },
      unlockAll: () => { for (const l of LEVELS) this.progress.complete(l, 60, 0); this.deps.book.setLearned(this.progress.learned); this.toMenu(); },
    };
  }
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
