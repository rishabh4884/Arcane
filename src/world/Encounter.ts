import * as THREE from 'three';
import type { SpellEffect } from '../config/spells.ts';
import { WispHunt } from '../spells/wispHunt.ts';
import { WAKE_REACH, WAKE_LOFT, WakeStrip, wakeLift, type WakeDriver } from '../spells/blackthorn.ts';
import type { LevelDef, WaveGroup } from '../game/campaign.ts';
import { actBossDialogue, BOSS_DIALOGUE } from '../game/bossDialogue.ts';
import { plantHand } from '../cutscene/reach.ts';
import type { ArrivalSightline } from './arrivalSightline.ts';
import { soilSurface } from './woodlandLayout.ts';
import { clutchSeats } from './nurseryBed.ts';
import { DRAWN_LOOK, PAINTED_WORLD } from './authored.ts';
import { drawn } from './render/DrawnProp.ts';
import { heraldSeatHeight, sitOnAlder } from './characters/heraldSeat.ts';
import { braceWidow } from './characters/widowSpring.ts';
import { DESIGNS } from './characters/index.ts';
import { COOLDOWNS, CREATURE_SPECS, CreatureState, PlayerState, SPELL_DAMAGE, type AttackSpec, type CreatureKind, type CreatureSpec } from './EncounterState.ts';
import type { GameEvents } from './events.ts';
import { GnomeSummons } from './GnomeSummons.ts';
import type { ParticleSystem } from './particles.ts';
import { Character, type CharacterInput } from './rig/Character.ts';
import { aimAssistRadius, EYE_HEIGHT, moveOnGround, SPAWN, SPELL_RANGE, terrainHeight, type Obstacle } from './spatial.ts';
import { disposeGroup, Trail } from './vfx.ts';
import type { EmberContact } from './rig/emberBrand.ts';
import { BOSS_SNARE_SECONDS, SNARE_RADIUS, SNARE_SECONDS, snareCinch, snareWrapTime, type SnareCatch } from '../spells/snare.ts';
import { EnemyIndicators } from '../ui/EnemyIndicators.ts';
import { createCreatureProjectile, animateCreatureProjectile, type ProjectileStyle } from './fx/creatureProjectiles.ts';
import { disposeWarning, traceArc, tracePath, warningArc, warningPath, type Warning } from './fx/attackWarning.ts';
import { waveFront, advanceWave, groundGrowth, liftGrowth, brokenEarth, earthHeight, type WaveSurface } from './fx/groundAttacks.ts';
import { crossWard, WARD_RADIUS, type Ward } from './ward.ts';

/**
 * THE ENCOUNTER
 * ─────────────
 * Runs a level: its waves, the creatures in them and how they move and fight, the sub-boss that
 * comes alone after the last wave, a final boss's phases, every projectile and ground hazard, and
 * what each spell does when it lands. Gameplay is the same with or without presentation hooks.
 */

/** A creature in the fight. Spells and the world target these. */
export interface Foe {
  readonly id: number;
  readonly kind: CreatureKind;
  readonly spec: CreatureSpec;
  readonly figure: Character;
  readonly state: CreatureState;
  readonly boss: boolean;
}

interface Actor extends Foe {
  firstLight?: 'scout' | 'runner';
  velocity: THREE.Vector3;
  phase: number;
  strafe: number;
  strafeTimer: number;
  coverCheck:number;
  inClear:boolean;
  opening?:THREE.Vector3;
  lastPose: string;
  spikeTarget?: THREE.Vector3;
  warning: Warning;
  /** A charge or dive in progress. */
  rush: { dir: THREE.Vector3; speed: number; hit: boolean; remainder?: number } | null;
  /** Strike age at the first foot plant. A short spring settles early. */
  pounceLanded?:number;
  /** Current hover height for fliers. */
  altitude: number;
  ember?: EmberContact;
  bossPhase: number;
  haste: number;
  blink: { age: number; to: THREE.Vector3; moved: boolean } | null;
  removeAt: number;
  elder: boolean;
  /** Thrown back by a scream: slides away from the caster, slowing. */
  knock: { dir: THREE.Vector3; speed: number } | {dir: THREE.Vector3; surge: number} | null;
  stormDrop: number;
  wakeTime: number;
  wakeHeight: number;
  dazzled: number;
  fleeing?:{to:THREE.Vector3;breach:THREE.Vector3};
  /** 0..1 lasting rage (the Widow, for every egg of hers broken). */
  anger: number;
}

interface Projectile {
  group: THREE.Object3D;
  velocity: THREE.Vector3;
  mode: 'straight' | 'arc' | 'seek' | 'fall';
  speed: number;
  damage: number;
  age: number;
  delay: number;
  ttl: number;
  style: ProjectileStyle;
  color: THREE.Color;
  trail: Trail | null;
  source: Actor | null;
  fang?: 'fangL' | 'fangR';
  reflected: boolean;
  target?: THREE.Vector3;
}

type HazardKind = 'shockwave' | 'spikes' | 'telegraph' | 'star-mark' | 'gust';
interface Hazard {
  kind: HazardKind;
  object: THREE.Object3D;
  age: number;
  life: number;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  reach: number;
  speed: number;
  damage: number;
  hit: boolean;
  color: THREE.Color;
  spikes?: THREE.Mesh[];
  soil?: ReturnType<typeof brokenEarth>;
  surface?: WaveSurface;
  source: Actor | null;
}

interface QueuedHit { foe: Actor; effect: SpellEffect; at: number; point: THREE.Vector3; amount?: number; generation: number }

export type EncounterMode = 'idle' | 'intro' | 'wave' | 'breather' | 'boss-intro' | 'boss' | 'won' | 'lost';

export interface EncounterSnapshot {
  mode: EncounterMode;
  wave: number;
  waves: number;
  alive: number;
  boss: { name: string; title: string; health: number; max: number; phase: number } | null;
  player: PlayerState;
  stats: LevelStats;
}

export interface LevelStats { time: number; damageTaken: number; casts: number; released: number; hits: number }

/** Optional presentation hooks; gameplay is identical without them. */
export interface EncounterFx { particles?: ParticleSystem; mist?: ParticleSystem; events?: GameEvents }

const PLAYER_GROUND = new THREE.Vector3();
const MELEE_EXTENSION = .4;
const STAR_REACH = 2.2;
const SPIKE_HALF_WIDTH = .72;
const RUSH_CONTACT = 1.5;
const rushSpeed = (a: Actor) => a.state.attack.type === 'dive' ? 11 : a.boss ? 13 : 10;

/** A long charge closes distance even when its last stride falls short.
 * Haste shortens the strike. Frost slows both the body and its clock. */
function chargeEnd(a: Actor, out: THREE.Vector3): THREE.Vector3 {
  const start = a.figure.group.position;
  const reach = rushSpeed(a) * a.state.strikeTime / a.haste + a.spec.radius + RUSH_CONTACT;
  const gap = Math.hypot(PLAYER_GROUND.x-start.x,PLAYER_GROUND.z-start.z);
  if (gap <= reach) return out.copy(PLAYER_GROUND);
  return out.lerpVectors(start, PLAYER_GROUND, reach / gap);
}

const wash = (t:number) => 4*t*t*(6-8*t+3*t*t);
const COAL = new THREE.Color('#ff9c43'), ASH = new THREE.Color('#8c8271');
const UP = new THREE.Vector3(0, 1, 0);

/** Lateral marks in metres at First Light. The scout cuts across the left
 * bank below the middle oak. His companion slips between the boles, ducks
 * inside the near root and turns out on the right. Follow distance, so a
 * hit or snare can interrupt either route. */
function firstLightBearing(role: NonNullable<Actor['firstLight']>, distance: number, camera: THREE.PerspectiveCamera): number {
  const ease = THREE.MathUtils.smoothstep;
  const bank = role === 'scout'
    ? -1 - .91 * ease(distance, 1.9, 4.3) - 2.63 * ease(distance, 6, 13.5) - 1.84 * ease(distance, 13.5, 19)
    : .9 - .51 * ease(distance, 1.9, 3.75) - .89 * ease(distance, 4.1, 5.55) + 2.38 * ease(distance, 5.7, 10.4)
      + 2.66 * ease(distance, 12.5, 20.1) + .22 * ease(distance, 20, 23);
  // Leave room for the head to swing left during the rake, even in a
  // narrow view. At greater range the full width of the bank is usable.
  const width = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const room = role === 'scout' ? .83 - .54 * (1 - ease(distance, 2.1, 4.6)) * (1 - ease(camera.aspect, .55, 1.2)) : .91;
  const limit = Math.min(.45, Math.sin(Math.atan(width * room)));
  return Math.asin(THREE.MathUtils.clamp(bank / Math.max(2.1, distance), -limit, limit));
}
const COLORS: Record<ProjectileStyle, string> = {
  ember: '#ffb066', bile: '#91b9a4', venom: '#c097aa', boulder: '#7c766a', lantern: '#ffc36a', moth: '#c9a8ff', pale: '#cfe6ff', cold: '#8fdcff', star: '#b59cff', wisp: '#9ff0d4',
};
const BOSS_COLOR: Partial<Record<CreatureKind, string>> = {
  gorrik: '#ffb066', fenwyrm: '#a8e05a', stag: '#8fdcff', herald: '#cfe6ff', matron: '#c9a8ff', grael: '#ffd27a', widow: '#d8434f', king: '#9a7cff',
};
/** The court a final boss calls at each phase. */
const COURT: Partial<Record<CreatureKind, WaveGroup[][]>> = {
  matron: [[{ kind: 'goblin', count: 3 }, { kind: 'wraith', count: 1 }], [{ kind: 'goblin', count: 3 }, { kind: 'wraith', count: 2, from: 'left' }]],
  grael: [[{ kind: 'mossling', count: 6 }, { kind: 'root', count: 1 }], [{ kind: 'thornback', count: 2 }, { kind: 'mossling', count: 4, from: 'right' }]],
  widow: [[{ kind: 'moth', count: 3 }, { kind: 'wraith', count: 2 }], [{ kind: 'moth', count: 3, from: 'left' }, { kind: 'hollow', count: 1 }]],
  king: [[{ kind: 'hollow', count: 1 }, { kind: 'wraith', count: 3 }, { kind: 'moth', count: 3, from: 'left' }], [{ kind: 'moth', count: 3 }, { kind: 'hollow', count: 2, from: 'right' }, { kind: 'root', count: 1 }]],
};

export class Encounter {
  readonly player = new PlayerState();
  readonly group = new THREE.Group();
  private readonly actors: Actor[] = [];
  private readonly projectiles: Projectile[] = [];
  private readonly hazards: Hazard[] = [];
  private readonly queued: QueuedHit[] = [];
  private readonly depthOrder: { figure: THREE.Object3D; distance: number }[] = [];
  private readonly indicators = new EnemyIndicators();
  private readonly summons: GnomeSummons;
  private readonly ray = new THREE.Ray();
  private ward?: Ward;
  private readonly wardRest = new THREE.Vector3();
  private readonly wardFacing = new THREE.Vector3();
  private wardYield = 0;
  private lastSnareRelease = -Infinity;
  private lastSnareCinch = -Infinity;
  private gathering?: { foe: Foe; pressure: number; until: number };
  private readonly scratch = new THREE.Vector3();
  private readonly scratch2 = new THREE.Vector3();
  private readonly hitBox = new THREE.Box3();
  private readonly viewPoint = new THREE.Vector3();
  private readonly skull = new THREE.Vector3();
  private readonly viewForward = new THREE.Vector3();
  private readonly growthModels = new Map<'hand'|'root', THREE.BufferGeometry>();
  private readonly projectileModels = new Map<string, THREE.Group>();
  private readonly shared: THREE.Material[] = [];
  private level: LevelDef | null = null;
  private mode: EncounterMode = 'idle';
  private modeTime = 0;
  private waveIndex = -1;
  private time = 0;
  private generation = 0;
  private nextId = 0;
  private boss: Actor | null = null;
  private flankSeen = false;
  private flankTarget?: Actor;
  private dialogueIndex = -1;
  private dialogueUntil = 0;
  private pendingSpawns: Array<{ at: number; kind: CreatureKind; from: WaveGroup['from']; slot: number; boss?: boolean }> = [];
  private stats: LevelStats = { time: 0, damageTaken: 0, casts: 0, released: 0, hits: 0 };
  private disposed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly obstacles: readonly Obstacle[],
    private readonly intersectEnvironment: (ray: THREE.Ray, range: number) => number | null,
    private readonly fx: EncounterFx = {},
    private readonly sight?:ArrivalSightline,
  ) {
    this.group.name = 'Creatures of the Hushwood';
    scene.add(this.group);
    this.summons = new GnomeSummons(this.obstacles, this.intersectEnvironment, (id, point) => this.summonHit(id, point), fx.particles, fx.mist);
    this.group.add(this.summons.group);
  }

  /* ─────────────────────────────── level flow ─────────────────────────────── */

  get currentLevel(): LevelDef | null { return this.level; }
  get active(): boolean { return this.mode !== 'idle' && this.mode !== 'won' && this.mode !== 'lost'; }

  /** Eggs take real spell hits, but are neither quarry nor part of the wave. */
  private isBrood(a:Actor):boolean {
    return a.kind==='egg' && this.level?.boss==='widow' && !this.level.trial;
  }

  secretQuarry(frighten:boolean, banks:THREE.Vector3[]=[], breach?:THREE.Vector3) {
    if (this.mode !== 'wave' && this.mode !== 'boss') return [];
    const places=banks.slice();
    return this.actors.filter(a => a.state.alive && !this.isBrood(a) && this.inView(a)).map(a => {
      let refuge:Actor['fleeing'];
      if (frighten) {
        a.dazzled = 1.1;a.rush = null;a.blink = null;a.knock=null;
        if(breach){
          // Bolting creatures choose separate patches of open ground. Lame and rooted
          // creatures still have a reaction when they cannot physically run.
          const p=a.figure.group.position;
          places.sort((l,r)=>l.distanceTo(p)-r.distanceTo(p));
          const to=places.shift()??p.clone();
          refuge={to,breach};a.fleeing=refuge;
        }
      }
      return {
        position: () => a.figure.group.position,
        bitePoint: (out:THREE.Vector3) => this.centre(a,out),
        release:()=>{if(a.fleeing===refuge)a.fleeing=undefined;},
        take: () => {
          if (!a.state.alive || !this.actors.includes(a)) return;
          a.fleeing=undefined;
          a.state.hit('quake', Number.MAX_SAFE_INTEGER);
          this.release(a);
        },
      };
    });
  }

  /** Character trials: have the lone creature start a named attack now. */
  forceAttack(id: string): boolean {
    const a = this.boss;
    if (!a || !a.state.alive || a.figure.fade > 0.25) return false;
    a.rush = null; a.blink = null; a.knock = null;
    return a.state.force(id);
  }

  /**
   * Development cheat support. Resolves the fight currently on the field through the ordinary
   * death path, so the normal wave clear, boss, reward, and cutscene flow remains in charge.
   */
  skipCurrentWave(): boolean {
    if (this.mode !== 'wave' && this.mode !== 'boss-intro' && this.mode !== 'boss') return false;
    this.dialogueUntil = 0;

    // Bring in every creature already promised by this fight so the player sees a full fall,
    // rather than silently deleting enemies that were still walking out of the wood.
    const queued = this.pendingSpawns.splice(0).sort((a, b) => a.at - b.at);
    for (const spawn of queued) this.spawn(spawn.kind, spawn.from, spawn.slot, spawn.boss);

    for (const actor of this.actors) {
      // The passive clutch goes into the farewell exactly as the fight left it.
      if (!actor.state.alive || this.isBrood(actor)) continue;
      actor.state.hit('quake', Number.MAX_SAFE_INTEGER);
      this.release(actor);
    }
    return true;
  }

  /** Finish the current level through the ordinary victory and progression flow. */
  skipLevel(): boolean {
    if (!this.active) return false;
    this.pendingSpawns.length = 0;
    for (const actor of this.actors) {
      if (!actor.state.alive || this.isBrood(actor)) continue;
      actor.state.hit('quake', Number.MAX_SAFE_INTEGER);
      this.release(actor);
    }
    if(!this.boss?.figure.club?.falling)this.win();
    return true;
  }

  private readonly placement=new THREE.Matrix4();
  private bearingStone?: THREE.Vector3;
  private heading=0;
  startLevel(level: LevelDef, placement?:THREE.Matrix4, heading=0, bearingStone?:THREE.Vector3): void {
    this.placement.identity(); if(placement) this.placement.copy(placement); this.heading=heading;
    if (this.disposed) return;
    this.stop();
    this.level = level;
    this.bearingStone = bearingStone;
    this.player.reset();
    this.generation++;
    this.time = 0;
    this.stats = { time: 0, damageTaken: 0, casts: 0, released: 0, hits: 0 };
    this.setMode('intro');
    this.fx.events?.emit({ type: 'encounter', mode: 'active' });
    if (bearingStone && level.boss === 'grael' && !level.trial && !level.waves.length) this.beginBoss();
  }

  private get storyBody():Actor|null {
    return this.level?.after && !this.level.trial && this.boss && !this.boss.state.alive ? this.boss : null;
  }

  /** The film assumes ownership. Encounter cleanup still owns every other actor and attack. */
  takeFallenBoss(brood?:Character[]):Character|undefined {
    const a=this.storyBody;
    if(!a || a.figure.club?.falling)return;
    for(let i=this.actors.length-1;i>=0;i--){
      const actor=this.actors[i];
      if(actor!==a){
        if(!brood || a.kind!=='widow' || actor.kind!=='egg' || !actor.state.alive)continue;
        brood.unshift(actor.figure);
      }
      this.actors.splice(i,1);
      disposeWarning(actor.warning);
    }
    this.boss=null;
    return a.figure;
  }

  /** Clear the field (leaving a level, returning to the menu). */
  stop(): void {
    this.bearingStone = undefined;
    this.ward = undefined;
    this.lastSnareRelease = -Infinity;
    this.lastSnareCinch = -Infinity;
    this.gathering = undefined;
    for (const a of this.actors) { a.figure.dispose(); disposeWarning(a.warning); }
    this.actors.length = 0;
    this.clearProjectiles();
    this.clearHazards();
    this.queued.length = 0;
    this.pendingSpawns.length = 0;
    this.summons.clear();
    this.indicators.reset();
    this.boss = null;
    this.waveIndex = -1;
    this.mode = 'idle';
    this.level = null;
  }

  snapshot(): EncounterSnapshot {
    const b = this.mode === 'boss-intro' && !this.level?.trial ? null : this.boss;
    return {
      mode: this.mode, wave: Math.max(0, this.waveIndex + 1), waves: this.level?.waves.length ?? 0,
      alive: this.actors.filter((a) => a.state.alive && a.kind !== 'egg').length + this.pendingSpawns.length,
      boss: b ? { name: b.spec.name, title: b.spec.title ?? '', health: b.state.health, max: b.state.maxHealth, phase: b.bossPhase } : null,
      player: this.player, stats: { ...this.stats },
    };
  }

  private setMode(mode: EncounterMode): void {
    this.mode = mode;
    this.modeTime = 0;
  }

  private beginWave(index: number): void {
    const level = this.level!;
    this.waveIndex = index;
    this.flankSeen = false;
    this.flankTarget = undefined;
    this.setMode('wave');
    const groups = level.waves[index];
    let slot = 0, at = this.time + 0.2;
    for (const group of groups) {
      for (let i = 0; i < group.count; i++) {
        this.pendingSpawns.push({ at, kind: group.kind, from: group.from ?? 'front', slot: slot++ });
        at += group.kind === 'mossling' ? 0.18 : 0.45;
      }
    }
    this.fx.events?.emit({ type: 'wave', index, total: level.waves.length });
  }

  /** One motivated look per wave, before an approaching flanker is in attack range. */
  get treetopGaze(): number {
    if (this.boss?.kind !== 'herald' || this.level?.trial || this.mode !== 'boss-intro') return 0;
    return THREE.MathUtils.smoothstep(this.modeTime,0,3.6) * (1-THREE.MathUtils.smoothstep(this.modeTime,5.4,6.7));
  }

  flankBearing(): number | null {
    if (this.mode !== 'wave' || (this.flankSeen && !this.flankTarget?.state.alive)) return null;
    let best: Actor | undefined;
    let nearest = 36;
    for (const a of this.actors) {
      if (!a.state.alive || a.figure.fade > 0.42) continue;
      const p = a.figure.group.position;
      const dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z;
      const distance = Math.hypot(dx, dz);
      if (a === this.flankTarget) continue;
      if (distance < 9 || a.state.pose === 'windup' || a.state.pose === 'strike') {
        this.flankTarget = undefined;
        return null;
      }
      const raw = Math.atan2(dx, -dz)-this.heading;
      const angle = Math.atan2(Math.sin(raw),Math.cos(raw));
      if (Math.abs(angle) > 0.47 && distance < nearest) { best = a; nearest = distance; }
    }
    this.flankTarget ??= best;
    if (!this.flankTarget) return null;
    this.flankSeen = true;
    const target = this.flankTarget.figure.group.position;
    const raw=Math.atan2(target.x - this.camera.position.x, this.camera.position.z - target.z)-this.heading;
    return Math.atan2(Math.sin(raw),Math.cos(raw));
  }

  /** Tilt toward low threats before they pass under the edge of the frame. */
  groundThreat(): number {
    if (this.mode !== 'wave' && this.mode !== 'boss') return 0;
    let dip = 0;
    for (const a of this.actors) {
      if (!a.state.alive || a.spec.height > 1.8 || a.altitude > 0.85 || a.kind === 'egg') continue;
      const p = a.figure.group.position;
      const x = p.x - this.camera.position.x, z = p.z - this.camera.position.z;
      if (x * this.viewForward.x + z * this.viewForward.z < 0) continue;
      const distance = Math.hypot(x, z);
      dip = Math.max(dip, THREE.MathUtils.clamp((5.5 - distance) / 3.5, 0, 1));
    }
    return dip;
  }

  private beginBoss(): void {
    const level = this.level!;
    this.setMode('boss-intro');
    this.dialogueIndex = -1;
    this.dialogueUntil = 0;
    this.clearProjectiles();
    this.clearHazards();
    this.queued.length = 0;
    this.summons.clear();
    if (level.bossVision && !level.trial) this.fx.events?.emit({type:'boss-memory', scene:level.bossVision});
    if (this.bearingStone && level.boss === 'grael') {
      // He tends it from the near bank, turned across the path. Putting his
      // feet on the far side would carry his shins and shoulders through the
      // alder on the first step or on an immediate killing blow.
      const stone = this.bearingStone;
      const yaw = Math.atan2(this.camera.position.x - stone.x, this.camera.position.z - stone.z);
      const feet = new THREE.Vector3(-2.13, 0, 1.05).applyAxisAngle(UP, yaw).add(stone);
      if (this.obstacles.some(o => Math.hypot(feet.x-o.x, feet.z-o.z) < o.radius + CREATURE_SPECS.grael.radius)) {
        this.bearingStone = undefined;
      } else {
        feet.y = terrainHeight(feet.x,feet.z);
        this.spawn('grael','front',0,true,feet).figure.setYaw(yaw+.89);
      }
    }
    if (!this.boss) this.pendingSpawns.push({ at: this.time + (level.bossVision ? 0 : level.kind === 'final' ? 0.6 : 2.4), kind: level.boss!, from: 'front', slot: 0, boss: true });
    // The two surviving eggs sit sheltered under opposite sides of the old root.
    if (level.boss === 'widow' && !level.trial) {
      for (const [i, [x,z]] of clutchSeats.entries()) {
        const at = new THREE.Vector3(x, 0, z).applyMatrix4(this.placement);
        moveOnGround(at, 0, 0, this.obstacles);
        at.y -= EYE_HEIGHT;
        this.spawn('egg', 'front', 900 + i, false, at);
      }
    }
  }

  private updateFlow(dt: number): void {
    const level = this.level;
    if (!level) return;
    this.modeTime += dt;
    // Spawns are spread over time so a wave walks out of the wood instead of appearing at once.
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      const s = this.pendingSpawns[i];
      if (this.time >= s.at) { this.pendingSpawns.splice(i, 1); this.spawn(s.kind, s.from, s.slot, s.boss); }
    }
    const living = this.actors.some((a) => a.state.alive && a.kind !== 'egg') || this.pendingSpawns.length > 0;
    switch (this.mode) {
      case 'intro':
        if (this.modeTime > 2.6) { if (level.waves.length) this.beginWave(0); else this.beginBoss(); }
        break;
      case 'wave':
        if (!living && this.modeTime > 1) {
          if (this.waveIndex + 1 < level.waves.length) { this.setMode('breather'); this.fx.events?.emit({ type: 'wave-clear', index: this.waveIndex }); }
          else if (level.boss) this.beginBoss();
          else this.win();
        }
        break;
      case 'breather':
        if (this.modeTime > 3.4) this.beginWave(this.waveIndex + 1);
        break;
      case 'boss-intro':
        if(this.storyBody && !living){if(!this.storyBody.figure.club?.falling)this.win();break;}
        if (this.boss && this.modeTime > (level.boss === 'herald' && !level.trial ? 7.2 : 1)) this.updateBossIntroduction(this.boss);
        break;
      case 'boss':
        if (this.boss && !this.boss.state.alive && !this.boss.figure.club?.falling && (this.storyBody || this.boss.state.progress >= 0.6) && !living) this.win();
        break;
    }
  }

  private updateBossIntroduction(actor: Actor): void {
    if (this.modeTime < this.dialogueUntil) return;
    const line = actor.state.alive && !this.level?.trial ? BOSS_DIALOGUE[actor.kind]?.[++this.dialogueIndex] : undefined;
    if (line) {
      this.dialogueUntil = this.modeTime + line.seconds;
      this.fx.events?.emit({
        type: 'boss-dialogue', kind: actor.kind, speaker: actor.spec.name, text: line.text,
        pan: this.pan(actor.figure.group.position), tense: line.turn ?? false,
      });
      return;
    }
    this.setMode('boss');
    if (actor.state.alive) this.fx.events?.emit({ type: 'boss', kind: actor.kind, phase: 0, name: actor.spec.name, title: actor.spec.title ?? '' });
  }

  private win(): void {
    this.setMode('won');
    this.clearProjectiles();
    this.clearHazards();
    this.summons.clear();
    this.fx.events?.emit({ type: 'encounter', mode: 'won' });
  }

  private lose(): void {
    this.setMode('lost');
    this.clearProjectiles();
    this.summons.clear();
    this.fx.events?.emit({ type: 'encounter', mode: 'lost' });
  }

  /* ─────────────────────────────── spawning ─────────────────────────────── */

  private spawnPoint(from: WaveGroup['from'], slot: number, radius: number, boss: boolean): THREE.Vector3 {
    const r = mulberry(this.generation * 977 + slot * 131 + this.waveIndex * 17);
    let x: number, z: number;
    if (boss && this.level?.trial) {
      const spec = CREATURE_SPECS[this.level.boss!];
      x = SPAWN.x;
      z = SPAWN.z - (2.5 + spec.height * 1.2 + (spec.hover ?? 0));
    }
    else if (boss && this.level?.boss === 'widow') { x = 4.65; z = -3.6; }
    else if (boss) { x = (r() - 0.5) * 4; z = -24 - r() * 4; }
    else if (from === 'left' || from === 'right') { x = (from === 'left' ? -1 : 1) * (22 + r() * 5); z = -10 + r() * 16; }
    else { x = (r() - 0.5) * 30; z = -18 - r() * 18; }
    const p = new THREE.Vector3(x, 0, z).applyMatrix4(this.placement);
    moveOnGround(p, 0, 0, this.obstacles);
    for (const o of this.obstacles) {
      const d = Math.hypot(p.x - o.x, p.z - o.z), min = o.radius + radius + 0.6;
      if (d < min) { p.x = o.x + (p.x - o.x) / Math.max(d, 1e-3) * min; p.z = o.z + (p.z - o.z) / Math.max(d, 1e-3) * min; }
    }
    p.y = terrainHeight(p.x, p.z);
    return p;
  }

  private spawn(kind: CreatureKind, from: WaveGroup['from'], slot: number, boss = false, at?: THREE.Vector3): Actor {
    const spec = CREATURE_SPECS[kind];
    const level = this.level;
    const base = level?.scaling ?? { health: 1, damage: 1, speed: 1 };
    // From the Mirefen on, a wave may carry an elder: bigger, tougher, eyes burning.
    const elder = !boss && kind !== 'egg' && spec.rank === 'normal' && (level?.id ?? 0) >= 11 && Math.random() < 0.12 + (level?.chapter ?? 1) * 0.02;
    const scaling = kind === 'egg' ? { health: 1, damage: 1, speed: 1 } : elder ? { health: base.health * 1.9, damage: base.damage * 1.3, speed: base.speed * 1.05 } : base;
    const figure = new Character(DESIGNS[kind], Math.random());
    if (elder) { figure.group.scale.setScalar(1.18); figure.overrides.eyes = 2.4; }
    const firstLight = level?.id === 1 && !level.trial && this.waveIndex === 0 && kind === 'goblin' && !at && slot < 2
      ? (slot === 0 ? 'scout' : 'runner') : undefined;
    let position: THREE.Vector3;
    if (firstLight) {
      const reach = firstLight === 'scout' ? 21.85 : 22.7;
      const yaw = this.heading + firstLightBearing(firstLight, reach, this.camera);
      const eye = this.camera.position;
      position = new THREE.Vector3(eye.x + reach * Math.sin(yaw), 0, eye.z - reach * Math.cos(yaw));
      position.y = terrainHeight(position.x, position.z);
    } else position = at?.clone() ?? this.spawnPoint(from, slot, spec.radius, boss);
    if (kind === 'herald' && boss && !level?.trial) position.set(-0.66, 0, -10).applyMatrix4(this.placement);
    if(this.sight && !at && !level?.trial && !(boss && (kind==='herald' || kind==='widow'))){
      position=this.sight.arrival(position,this.heading,spec.height*figure.group.scale.y,spec.radius,spec.hover??0,boss,this.actors);
    }
    figure.group.position.copy(position);
    figure.setYaw(Math.atan2(this.camera.position.x - position.x, this.camera.position.z - position.z));
    const tending = kind === 'grael' && !!this.bearingStone;
    figure.awaken(tending ? .001 : kind === 'herald' && !level?.trial ? 0.12 : boss ? 2.6 : 1.4);
    this.group.add(figure.group);
    const warning = warningArc(BOSS_COLOR[kind] ?? '#dfb47f');
    this.group.add(warning);
    const actor: Actor = {
      id: this.nextId++, kind, spec, figure, state: new CreatureState(kind, scaling, this.nextId * 7919 + this.generation), boss: spec.rank !== 'normal',
      firstLight, velocity: new THREE.Vector3(), phase: Math.random() * 10, strafe: Math.random() < 0.5 ? -1 : 1, strafeTimer: 1 + Math.random() * 2,
      coverCheck:0,inClear:true,lastPose: 'idle', warning, rush: null, altitude: spec.hover ?? 0, bossPhase: 0, haste: 1, blink: null, removeAt: -1,
      elder, knock: null, anger: 0, stormDrop: 0, wakeTime: 0, wakeHeight: 0, dazzled: 0,
    };
    if ((boss && level?.trial) || kind === 'egg') actor.state.passive = true;
    this.actors.push(actor);
    if (kind === 'goblin' && !level?.trial && slot === 0 && this.waveIndex % 2 === 0) {
      const calls = ['Food! Quick, before it gets away!', 'Save some for me.', 'Can you smell bread? I swear I can.'];
      this.fx.events?.emit({ type: 'goblin-call', text: calls[((level?.id ?? 0) + this.waveIndex) % calls.length], pan: this.pan(position) });
    }
    if (boss) {
      this.boss = actor;
      if (level?.trial || !BOSS_DIALOGUE[kind]) this.fx.events?.emit({ type: 'boss-arrive', kind, position: position.clone(), pan: this.pan(position) });
    }
    if (!tending) this.fx.mist?.burst(position.clone().setY(position.y + 0.3), boss ? 26 : 8, { speed: boss ? 2.4 : 1.2, color: new THREE.Color('#4f5c56'), size: boss ? 2.4 : 1.1, sizeEnd: boss ? 5 : 2.4, alpha: 0.35, ttl: 2, drag: 1.4, style: 'mist' });
    return actor;
  }

  /* ─────────────────────────────── player ─────────────────────────────── */

  private damage(amount: number, source?: string, position?: THREE.Vector3, guarded = true): number {
    if (!this.active) return 0;
    const shield = this.player.shield;
    const health = this.player.health;
    const result = this.player.damage(Math.round(amount), guarded);
    if (result === 'ignored') return 0;
    const absorbed = shield - this.player.shield;
    if (absorbed && this.ward) this.wardImpact(this.ward, position ?? this.ward.center, absorbed);
    if (result === 'hurt') {
      const lost = health - this.player.health;
      this.stats.damageTaken += lost;
      this.fx.events?.emit({ type: 'player-hurt', amount: lost, source });
    } else if (!absorbed) this.fx.events?.emit({ type: 'player-blocked' });
    if (!this.player.alive) { if (this.level?.trial) this.player.health = 1; else this.lose(); }
    return absorbed;
  }

  raiseWard(aim: THREE.Ray): Ward {
    const center = aim.at(3.0, new THREE.Vector3());
    this.wardRest.copy(center); this.wardFacing.copy(aim.direction); this.wardYield = 0;
    const ward = this.ward = { center, normal: aim.direction.clone(), contact: center.clone(), strikes: 0 };
    // Driving the ward forward catches a foe in the space it actually sweeps. Bosses give less ground.
    for (const a of this.actors) {
      if (!a.state.alive || a.kind === 'egg' || a.figure.fade > 0.6) continue;
      const p = this.centre(a, new THREE.Vector3());
      const along = this.scratch.subVectors(p, aim.origin).dot(aim.direction);
      if (along <= 0 || along > 3 + a.spec.radius || aim.distanceToPoint(p) > WARD_RADIUS + a.spec.radius || !this.lineOfSight(a)) continue;
      this.recoil(a, a.boss ? 4 : 13);
      this.wardImpact(ward, p, 0);
    }
    return ward;
  }

  aimWard(aim: THREE.Ray): void {
    if (!this.ward || this.player.shield <= 0) return;
    aim.at(3, this.wardRest); this.wardFacing.copy(aim.direction);
  }

  gatherFrost(ray: THREE.Ray, pressure: number): void {
    // Broad phase first: a sign pointing into empty sky should never march the terrain or test trees.
    let nearest = SPELL_RANGE, foe: Actor | undefined;
    for (const actor of this.actors) {
      if (!actor.state.alive || actor.figure.fade >= 0.6) continue;
      const hit = this.intersectFoe(actor, ray, this.scratch);
      if (hit !== null && hit < nearest) { nearest = hit; foe = actor; }
    }
    const block = foe && foe.kind !== 'egg' ? this.intersectEnvironment(ray, nearest) : null;
    if (!foe || foe.kind === 'egg' || (block !== null && block <= nearest)) { this.gathering = undefined; return; }
    // Short lease: a lost tracking result cannot leave a creature permanently slowed.
    this.gathering ??= { foe, pressure, until: 0 };
    this.gathering.foe = foe; this.gathering.pressure = pressure; this.gathering.until = this.time + 0.105;
  }

  private recoil(a: Actor, speed: number): void {
    if (a.state.freeze > 0) return;
    a.blink = null; a.rush = null;
    a.state.stunFor(speed > 10 ? 0.85 : 0.45);
    a.knock = { dir: a.figure.group.position.clone().sub(this.camera.position).setY(0).normalize(), speed };
  }

  private wardImpact(ward: Ward, point: THREE.Vector3, absorbed: number): void {
    ward.contact.copy(point); ward.strikes++;
    this.wardYield = Math.min(0.48, this.wardYield + absorbed * 0.019);
    this.fx.events?.emit({ type: 'ward-impact', position: point.clone(), remaining: this.player.shield / 45, absorbed, pan: this.pan(point) });
  }

  wardStrength(ward: Ward): number { return this.active && this.player.alive && this.ward === ward ? this.player.shield / 45 : 0; }

  /** The wood holds its breath: every spirit that is only watching or prowling stops and stares. */
  hush(seconds: number): void { for (const a of this.actors) if (a.state.alive) a.figure.still(seconds); }

  cast(effect: SpellEffect): boolean {
    if (!this.player.alive || !this.active || (this.mode === 'boss-intro' && !this.level?.trial)) return false;
    if (!this.player.cast(effect)) return false;
    this.stats.casts++;
    if (effect === 'bloom') for (const a of this.actors) a.state.rootFor(2.5);
    return true;
  }

  cooldowns(): Record<string, { remaining: number; total: number }> {
    const out: Record<string, { remaining: number; total: number }> = {};
    for (const effect of Object.keys(COOLDOWNS) as SpellEffect[]) out[effect] = { remaining: this.player.cooldowns[effect], total: COOLDOWNS[effect] };
    return out;
  }

  summon(spawn: THREE.Vector3, focus: THREE.Vector3, foe: Foe | null): void {
    const ground = spawn.clone();
    ground.y = terrainHeight(ground.x, ground.z);
    this.summons.summon(ground, focus, foe?.id ?? null);
  }

  private summonHit(id: number, point: THREE.Vector3): void {
    const actor = this.actors.find((a) => a.id === id);
    if (actor) this.hitFoe(actor, 'summon', point);
  }

  /* ─────────────────────────────── targeting ─────────────────────────────── */

  targets(): Foe[] { return this.actors.filter((a) => a.state.alive && a.figure.fade < 0.6); }

  /** The Antlered Hollow gathers over a metre of cloth under its ribs.
   * Anchor precise hits to the visible skull, including on the larger elders. */
  private skullY(a: Actor): number {
    return a.figure.bones.head.getWorldPosition(this.skull).y;
  }
  hasFoe(foe: Foe): boolean { return this.actors.includes(foe as Actor); }

  intersectFoe(foe: Foe, ray: THREE.Ray, point: THREE.Vector3): number | null {
    const a = foe as Actor;
    if (!a.state.alive) return null;
    const p = a.figure.group.position;
    const padding = aimAssistRadius(p.distanceTo(ray.origin));
    const base = p.y + a.wakeHeight + (a.spec.hover ? a.altitude - 0.2 : 0.1);
    const h = a.spec.hover ? a.spec.height + 0.4 : a.spec.height;
    this.hitBox.min.set(p.x - a.spec.radius - padding, base - padding, p.z - a.spec.radius - padding);
    const top = a.kind === 'hollow' ? this.skullY(a) + 1.2 * a.figure.group.scale.y : base + h;
    this.hitBox.max.set(p.x + a.spec.radius + padding, top + padding, p.z + a.spec.radius + padding);
    const hit = ray.intersectBox(this.hitBox, point);
    if (hit && a.firstLight) {
      // The two padded boxes overlap on narrow screens. Give a direct aim
      // at a visible head or chest priority over empty space in the other
      // box. A shot meeting both bodies still hits the nearer creature.
      const partner = this.actors.find(b => b !== a && b.firstLight && b.inClear && b.state.alive && b.figure.fade < .6);
      if (partner) {
        const coreDistance = (b: Actor) => ray.distanceSqToSegment(this.centre(b, this.scratch2), b.figure.bones.head.getWorldPosition(this.skull));
        if (coreDistance(a) > .28 ** 2 && coreDistance(partner) < .2 ** 2) return null;
      }
    }
    return hit ? hit.distanceTo(ray.origin) : null;
  }

  /** Where a ray meets a creature's actual body, clamped inside its silhouette. */
  bodyPoint(foe: Foe, ray: THREE.Ray, out: THREE.Vector3): THREE.Vector3 {
    const a = foe as Actor;
    const p = a.figure.group.position;
    // Her mask pitches more than a metre in front of the body plane on
    // landing. A precise shot should stay on the visible face as she bows.
    if(a.kind==='widow'){
      const face=a.figure.bones.head.getWorldPosition(this.skull);
      if(ray.distanceSqToPoint(face)<.29**2)return ray.closestPointToPoint(face,out);
    }
    const normal = this.scratch.set(this.camera.position.x - p.x, 0, this.camera.position.z - p.z);
    if (normal.lengthSq() < 1e-6) normal.set(0, 0, 1);
    normal.normalize();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, p);
    const centre = this.centre(a, new THREE.Vector3());
    if (!ray.intersectPlane(plane, out)) out.copy(centre);
    const side = new THREE.Vector3(normal.z, 0, -normal.x);
    const lateral = THREE.MathUtils.clamp(out.clone().sub(p).dot(side), -a.spec.radius * 0.7, a.spec.radius * 0.7);
    const base = p.y + a.wakeHeight + (a.spec.hover ? a.altitude : 0);
    const top = a.kind === 'hollow' ? this.skullY(a) + .06 : base + a.spec.height * .8;
    const y = THREE.MathUtils.clamp(out.y, base + a.spec.height * .3, top);
    return out.copy(p).addScaledVector(side, lateral).setY(y).addScaledVector(normal, a.spec.radius * 0.4);
  }

  /** Middle of a creature's body in the world. */
  centre(foe: Foe, out: THREE.Vector3): THREE.Vector3 {
    const a = foe as Actor;
    const p = a.figure.group.position;
    return out.set(p.x, p.y + a.wakeHeight + (a.spec.hover ? a.altitude : 0) + a.spec.height * 0.55, p.z);
  }

  /** Skyfall's column: the nearest living creature beneath (or at) the aim point on screen. */
  columnTarget(ndcX: number, ndcY: number): { foe: Foe; point: THREE.Vector3 } | null {
    let best: { foe: Actor; score: number } | null = null;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    for (const a of this.actors) {
      if (!a.state.alive) continue;
      const p = a.figure.group.position;
      const view = p.clone().applyMatrix4(this.camera.matrixWorldInverse);
      if (view.z > -1) continue;
      const base = p.clone().project(this.camera);
      if (base.x < -1.2 || base.x > 1.2) continue;
      const edge = p.clone().addScaledVector(right, a.spec.radius * 1.6).project(this.camera);
      const tolerance = Math.max(Math.abs(edge.x - base.x), 0.07);
      const dx = Math.abs(ndcX - base.x);
      if (dx > tolerance || ndcY < base.y - 0.06) continue;
      const score = dx / tolerance + (-view.z) * 0.004;
      if (!best || score < best.score) best = { foe: a, score };
    }
    return best ? { foe: best.foe, point: this.centre(best.foe, new THREE.Vector3()) } : null;
  }

  attachToFoe(foe: Foe, object: THREE.Object3D): boolean {
    const a = foe as Actor;
    if (!this.actors.includes(a) || a.figure.fade >= 1) return false;
    a.figure.core.updateWorldMatrix(true, false);
    a.figure.core.attach(object);
    return true;
  }

  foeFade(foe: Foe): number { return this.actors.includes(foe as Actor) ? (foe as Actor).figure.fade : 1; }

  /** Creatures along a line from the caster (lane spells), with the distance along it. */
  private lane(from: THREE.Vector3, dir: THREE.Vector3, width: number, range = 55): Array<{ foe: Actor; along: number }> {
    const flat = dir.clone().setY(0).normalize();
    const out: Array<{ foe: Actor; along: number }> = [];
    for (const a of this.actors) {
      if (!a.state.alive) continue;
      const p = a.figure.group.position;
      const rx = p.x - from.x, rz = p.z - from.z;
      const along = rx * flat.x + rz * flat.z;
      if (along < 0 || along > range) continue;
      const lateral = Math.abs(rx * flat.z - rz * flat.x);
      if (lateral <= width + a.spec.radius) out.push({ foe: a, along });
    }
    return out.sort((a, b) => a.along - b.along);
  }

  /** Creatures the caster can see (in front, in range). */
  private visible(range = 48): Actor[] {
    const forward = this.camera.getWorldDirection(this.scratch2).setY(0).normalize();
    return this.actors.filter((a) => {
      if (!a.state.alive || a.figure.fade > 0.6) return false;
      const p = a.figure.group.position;
      const dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z;
      const d = Math.hypot(dx, dz);
      return d < range && (dx * forward.x + dz * forward.z) / Math.max(d, 1e-3) > 0.2;
    });
  }

  /**
   * Resolve a spell that lands on many creatures or a place. Hits are queued on the game clock with
   * the delays the visuals use, and the returned points tell the effect where to draw.
   */
  resolve(effect: SpellEffect, aim: THREE.Ray, aimFoe: Foe | null, aimPoint: THREE.Vector3): { points: THREE.Vector3[]; delays: number[]; lane?: { from: THREE.Vector3; to: THREE.Vector3 } } {
    const points: THREE.Vector3[] = [], delays: number[] = [];
    const queue = (foe: Actor, delay: number, amount?: number, as: SpellEffect = effect) => {
      const point = this.centre(foe, new THREE.Vector3());
      points.push(point.clone());
      delays.push(delay);
      this.queued.push({ foe, effect: as, at: this.time + delay, point, amount, generation: this.generation });
    };
    const ground = this.camera.position.clone().setY(terrainHeight(this.camera.position.x, this.camera.position.z));
    const dir = aim.direction.clone();
    switch (effect) {
      case 'roots': {
        const at = aimFoe ? (aimFoe as Actor).figure.group.position.clone() : aimPoint.clone().setY(terrainHeight(aimPoint.x, aimPoint.z));
        if (aimFoe) at.y = terrainHeight(at.x, at.z);
        points.push(at);
        return { points, delays };
      }
      case 'blade': {
        dir.y = 0;
        if (dir.lengthSq() < 0.0001) this.camera.getWorldDirection(dir).setY(0);
        if (dir.lengthSq() < 0.0001) dir.set(0, 0, -1);
        return { points, delays, lane: { from: ground, to: ground.clone().addScaledVector(dir.normalize(), WAKE_REACH) } };
      }
      case 'quake': case 'stag': {
        const width = effect === 'quake' ? 2.0 : 2.4;
        const speed = effect === 'quake' ? 22 : 18;
        for (const { foe, along } of this.lane(ground, dir, width)) queue(foe, 0.18 + along / speed);
        const to = ground.clone().addScaledVector(dir.clone().setY(0).normalize(), 50);
        return { points, delays, lane: { from: ground, to } };
      }
      case 'flare': for (const a of this.visible()) if (this.inView(a) && this.lineOfSight(a)) queue(a, 0.25); return { points, delays };
      case 'tide': {
        // The serpent swims for the main quarry (the aimed one, else the greatest, else the nearest);
        // when it breaks there, the wave rolls out over the rest. The main target is always first.
        const seen = this.visible(60);
        const cam = this.camera.position;
        const main = (aimFoe && seen.includes(aimFoe as Actor) ? aimFoe as Actor : null)
          ?? seen.slice().sort((a, b) => Number(b.boss) - Number(a.boss) || b.spec.height - a.spec.height || a.figure.group.position.distanceTo(cam) - b.figure.group.position.distanceTo(cam))[0];
        if (!main) return { points, delays };
        const crash = 0.75 + main.figure.group.position.distanceTo(cam) / 16;
        queue(main, crash);
        for (const a of seen) if (a !== main) queue(a, crash + 0.15 + a.figure.group.position.distanceTo(main.figure.group.position) / 18);
        return { points, delays };
      }
      case 'screech': {
        // The scream rolls out from the caster: nearer things are thrown first.
        for (const a of this.visible(18)) queue(a, 0.22 + a.figure.group.position.distanceTo(this.camera.position) * 0.02);
        const at = this.camera.position.clone();
        this.fx.events?.emit({ type: 'screech', position: at, pan: 0, strength: 1, source: 'caster' });
        return { points, delays };
      }
      case 'stillness': for (const a of this.actors) if (a.state.alive) { a.state.stunFor(6); a.figure.still(a.boss ? 3 : 6); } return { points, delays };
      default: return { points, delays };
    }
  }

  blackthorn(lane: { from: THREE.Vector3; to: THREE.Vector3 }): WakeDriver {
    const generation = this.generation, wave = this.waveIndex;
    const live = () => !this.disposed && this.active && this.player.alive && generation === this.generation && wave === this.waveIndex
      && (this.mode !== 'boss-intro' || !!this.level?.trial);
    const strip = new WakeStrip(lane.from, lane.to);
    let lastCrack = -Infinity, kickedOnHit = false;
    return {
      sweep: (near, far, contact) => {
        if (!live()) return;
        for (const a of this.actors) {
          if (!a.state.alive || a.figure.fade >= 0.6) continue;
          const p = a.figure.group.position;
          if (!strip.catches(a.id, p, a.spec.radius * a.figure.group.scale.x, near, far)) continue;
          this.hitFoe(a, 'blade', this.centre(a, new THREE.Vector3()));
          contact(p);
        }
      },
      sound: (beat, p) => {
        if (!live()) return;
        const distance = p.distanceTo(this.camera.position);
        // A pack on one ridge makes one heavier-sounding contact, not several stacked transients.
        if (beat === 'hit' && this.time - lastCrack < 0.045) return;
        if (beat === 'hit') lastCrack = this.time;
        const kick = beat === 'heave' ? 1 : beat === 'hit' && !kickedOnHit ? 0.52 * Math.max(0, 1 - distance / 17) : 0;
        if (beat === 'hit' && kick > 0) kickedOnHit = true;
        const pan = beat === 'heave' ? 0 : this.pan(p);
        this.fx.events?.emit({ type: 'blackthorn', beat, pan, distance, kick });
      },
    };
  }

  wispHunt(aim: THREE.Vector3): WispHunt {
    const generation = this.generation, wave = this.waveIndex;
    return new WispHunt(this.visible().map(a => ({
      id: a.id,
      position: (out: THREE.Vector3) => {
        if (!a.state.alive || a.figure.fade >= 0.6) return false;
        this.centre(a, out);
        return true;
      },
      hit: (point: THREE.Vector3, voice: number) => {
        const pan = this.pan(point);
        this.hitFoe(a, 'wisps', point);
        this.fx.events?.emit({ type: 'wisp-touch', position: point.clone(), pan, voice });
      },
    })), aim, () => !this.disposed && this.active && this.generation === generation && this.waveIndex === wave && (this.mode !== 'boss-intro' || !!this.level?.trial));
  }

  /** The disturbed soil is a tell, not a lock-on. Check who is still inside when it snaps. */
  snareImpact(at: THREE.Vector3, catches: SnareCatch[]): () => void {
    const generation = this.generation;
    return () => {
      if (generation !== this.generation) return;
      for (const a of this.actors) {
        if (!a.state.alive || a.figure.fade >= 0.6) continue;
        const p = a.figure.group.position, radius = a.spec.radius * a.figure.group.scale.x;
        if (Math.hypot(p.x - at.x, p.z - at.z) > SNARE_RADIUS + radius) continue;
        this.hitFoe(a, 'roots', this.centre(a, new THREE.Vector3()));
        if (a.state.snare > 0) catches.push({ foot: p.clone().setY(terrainHeight(p.x, p.z)), radius, height: a.spec.height * a.figure.group.scale.y,
          remaining: () => this.active && this.generation === generation && a.state.alive ? a.state.snare : 0 });
      }
    };
  }

  /** A single-target spell reaches its creature. */
  impact(foe: Foe, effect: SpellEffect, point: THREE.Vector3, power = 1, contact?: EmberContact): () => void {
    const generation = this.generation;
    return () => { if (generation === this.generation) this.hitFoe(foe as Actor, effect, contact?.point(point) ?? point, undefined, power, contact); };
  }

  private hitFoe(a: Actor, effect: SpellEffect, point: THREE.Vector3, amount?: number, power = 1, contact?: EmberContact): void {
    if (this.disposed || !a.state.alive || !this.active || (this.mode === 'boss-intro' && !this.level?.trial)) return;
    const before = a.state.health;
    let base = amount ?? SPELL_DAMAGE[effect] ?? 0;
    if (effect === 'arrow') base = Math.max(1, Math.round(base * (0.5 + 0.5 * power)));
    // An egg counts blows, not their weight: any five break it, a burn's ticks do not.
    if (a.kind === 'egg') { if (amount !== undefined || !base) return; base = 1; }
    // A precise shot to the head or upper body strikes deeper.
    const aimed = effect === 'arrow' || effect === 'lightning' || effect === 'fire' || effect === 'frost';
    const bodyBase = a.figure.group.position.y + a.wakeHeight + (a.spec.hover ? a.altitude : 0);
    const highHit = a.kind === 'hollow' ? this.skullY(a) - .30 * a.figure.group.scale.y
      : bodyBase + a.spec.height * a.figure.group.scale.y * .74;
    const onMask = aimed && a.kind==='widow' && point.distanceToSquared(a.figure.bones.head.getWorldPosition(this.skull))<.3**2;
    const critical = aimed && a.kind !== 'egg' && amount === undefined && (point.y > highHit || onMask);
    if (critical) base = Math.round(base * 1.6);
    const shatter = a.kind !== 'egg' && effect === 'arrow' && power >= 0.8 && a.state.freeze > 0;
    const arrest = effect === 'frost' && a.kind !== 'egg' && (a.rush !== null || a.state.pose === 'windup');
    if (shatter) { a.state.shatter(); base += 24; }
    if (!a.state.hit(effect, base)) {
      if (effect === 'flare' || effect === 'stillness') a.state.stunFor(1.8);
      return;
    }
    this.stats.hits++;
    if (shatter || (effect === 'frost' && a.kind !== 'egg' && a.state.alive)) {
      this.fx.events?.emit({ type: 'ice-contact', beat: shatter ? 'shatter' : 'bind', arrested: arrest && (a.state.freeze > 0 || a.state.pose === 'recover'), position: point.clone(), pan: this.pan(point) });
      if (shatter && a.state.alive) this.recoil(a, 12);
    }
    if (effect === 'fire' && contact && a.kind !== 'egg') {
      a.ember = contact;
      const marks = a.figure.u.uBrand.value, p = contact.rest;
      marks[2].copy(marks[1]); marks[1].copy(marks[0]);
      marks[0].set(p.x, p.y, p.z, THREE.MathUtils.clamp(a.spec.height * 0.12, 0.14, 0.55));
      a.figure.u.uBrandHeat.value = 1;
    }
    if (effect === 'quake') a.state.rootFor(1.2);
    if (effect === 'flare' || effect === 'quake') a.state.stunFor(effect === 'flare' ? 1.8 : 1);
    if (a.state.alive && a.kind !== 'egg') {
      if (effect==='tide' && !a.state.snare) {
        const dir=a.figure.group.position.clone().sub(this.camera.position).setY(0).normalize();
        a.rush=null;
        a.blink=null;
        a.knock={dir,surge:0};
      }
      if (effect === 'arrow' && power >= 0.85 && !a.boss && !shatter) this.recoil(a, 5.5 * power);
      if (effect === 'blade' && !a.state.freeze && !a.state.snare) {
        a.wakeTime = WAKE_LOFT;
        if (!a.boss) { a.rush = null; a.blink = null; a.knock = null; }
      }
      if (effect === 'frost' && a.state.freeze > 0) {
        a.rush = null;
        a.blink = null;
        a.knock = null;
      }
      if (effect === 'roots') {
        a.rush = null;
        a.blink = null;
        a.knock = null;
      }
      if (effect === 'lightning' && a.state.freeze <= 0) {
        a.stormDrop = 0.56;
        if (!a.boss) { a.rush = null; a.blink = null; a.knock = null; }
      }
      if (effect === 'flare') {
        a.dazzled = a.boss ? 0.9 : 1.8;
        a.rush = null;
        a.blink = null;
      }
    }
    if (effect === 'screech' && a.state.alive && a.kind !== 'egg') {
      a.state.interrupt();
      a.state.stunFor(a.boss ? 0.8 : 1.6);
      const p = a.figure.group.position;
      const dir = new THREE.Vector3(p.x - this.camera.position.x, 0, p.z - this.camera.position.z).normalize();
      // Speed decays at 4/s, so the slide covers speed / 4 metres.
      a.blink = null;
      a.rush = null;
      a.knock = { dir, speed: a.boss ? 12 : 29 };
    }
    a.figure.hit(Math.min(2, a.kind === 'egg' ? 0.6 : base / 40));
    if (effect === 'frost' || effect === 'lightning') a.figure.u.uFlashColor.value.set('#bfe3ff');
    else if (effect === 'fire') a.figure.u.uFlashColor.value.set('#ffb066');
    else a.figure.u.uFlashColor.value.set('#fff2d8');
    const top = a.figure.group.position.clone();
    const hitY = a.kind === 'hollow' ? highHit : top.y + a.spec.height * .75 + (a.spec.hover ? a.altitude : 0);
    this.indicators.hit(a.id, this.centre(a, new THREE.Vector3()).setY(hitY), before - a.state.health, critical ? 'critical' : effect);
    if (a.state.alive) this.fx.events?.emit({ type: 'enemy-hit', kind: a.kind, position: top, pan: this.pan(top), effect, amount: before - a.state.health, critical });
    else this.release(a);
    if (a.kind === 'egg' && !a.state.alive) this.broodLost(a);
    if (effect === 'frost') this.fx.particles?.burst(point, 18, { speed: 2.4, color: new THREE.Color('#cfe8ff'), size: 0.06, ttl: 0.8, gravity: 4, drag: 1.2, style: 'spark' });
    this.checkPhase(a);
  }

  /** An egg split open: the Widow grows angrier, faster, and screams at once. */
  private broodLost(egg: Actor): void {
    const p = egg.figure.group.position;
    const widow = this.boss?.kind === 'widow' && this.boss.state.alive ? this.boss : null;
    if (widow) {
      widow.anger = Math.min(1, widow.anger + 0.2);
      widow.haste = this.haste(widow);
      widow.state.force('screech');
    }
    this.fx.events?.emit({ type: 'egg-break', position: p.clone(), pan: this.pan(p), anger: widow?.anger ?? 0 });
    this.fx.particles?.burst(p.clone().setY(p.y + 0.5), 26, { speed: 2.6, color: new THREE.Color('#d9d2a8'), size: 0.09, sizeEnd: 0.02, ttl: 1.1, gravity: 6, drag: 1.4, style: 'spark' });
    this.fx.particles?.burst(p.clone().setY(p.y + 0.3), 14, { speed: 1.4, color: new THREE.Color('#9fb86a'), size: 0.16, sizeEnd: 0.04, ttl: 1.6, gravity: 3, drag: 2, style: 'glow' });
  }

  /** A boss's speed: quicker each phase, and quicker still with rage. */
  private haste(a: Actor): number { return 1 + a.bossPhase * 0.14 + a.anger * 0.5; }

  private release(a: Actor): void {
    a.knock=null;
    a.figure.club?.release(this.scene,PAINTED_WORLD?soilSurface:terrainHeight);
    this.stats.released++;
    a.warning.visible = false;
    a.rush = null;
    this.fx.events?.emit({ type: 'enemy-death', kind: a.kind, position: a.figure.group.position.clone(), pan: this.pan(a.figure.group.position), height: a.spec.height, boss: a.boss });
    if (a.boss) {
      // A boss's fall clears its court and every attack still in the air.
      this.clearProjectiles();
      this.clearHazards();
      for (const other of this.actors) if (other !== a && other.state.alive && other.kind !== 'egg') { other.state.hit('quake', 99999); this.fx.events?.emit({ type: 'enemy-death', kind: other.kind, position: other.figure.group.position.clone(), pan: this.pan(other.figure.group.position), height: other.spec.height }); }
      this.pendingSpawns.length = 0;
    }
  }

  private checkPhase(a: Actor): void {
    if (!a.boss || !a.state.alive) return;
    const fraction = a.state.health / a.state.maxHealth;
    const phase = fraction < 0.34 ? 2 : fraction < 0.67 ? 1 : 0;
    if (phase <= a.bossPhase) return;
    a.bossPhase = phase;
    a.haste = this.haste(a);
    this.fx.events?.emit({ type: 'boss', kind: a.kind, phase, name: a.spec.name, title: a.spec.title ?? '' });
    const court = COURT[a.kind]?.[phase - 1];
    if (court && a.spec.rank === 'final') {
      let slot = 0, at = this.time + 1.2;
      for (const g of court) for (let i = 0; i < g.count; i++) { this.pendingSpawns.push({ at, kind: g.kind, from: g.from ?? 'front', slot: 100 + phase * 20 + slot++ }); at += 0.4; }
    }
  }

  /* ─────────────────────────────── the frame ─────────────────────────────── */

  update(dt: number, paused: boolean, reducedMotion: boolean): void {
    if (paused || this.disposed) { this.updateIndicators(0, true, reducedMotion); return; }
    dt = Math.min(dt, 0.05);
    this.time += dt;
    if (this.active) this.stats.time += dt;
    this.player.update(dt);
    if (this.ward && this.player.shield > 0) {
      const follow = 1 - Math.exp(-15 * dt);
      this.wardYield *= Math.exp(-7 * dt);
      this.ward.normal.lerp(this.wardFacing, follow).normalize();
      this.ward.center.lerp(this.scratch.copy(this.wardRest).addScaledVector(this.ward.normal, -this.wardYield), follow);
    }
    if (this.gathering && (this.time >= this.gathering.until || this.player.cooldowns.frost > 0)) this.gathering = undefined;
    if (this.player.darkness > 0 && this.active) {
      // The King's darkness drains the caster slowly until it lifts or light breaks it.
      this.player.health = Math.max(1, this.player.health - 2.2 * dt);
    }
    const fallen=this.storyBody?.figure;
    fallen?.holdFall(dt);
    const club=this.boss?.figure.club;
    if(club?.update(dt,!!this.storyBody))this.fx.events?.emit({type:'club-ground',pan:this.pan(club.root.position)});
    this.updateFlow(dt);
    this.camera.getWorldDirection(this.viewForward).setY(0).normalize();
    const fighting = this.active && this.player.alive && (this.mode !== 'boss-intro' || !!this.level?.trial);
    PLAYER_GROUND.copy(this.camera.position).setY(terrainHeight(this.camera.position.x, this.camera.position.z));
    for (const a of this.actors) if(a!==this.storyBody)this.updateActor(a, dt, fighting, reducedMotion);
    // Spells queued on the game clock.
    for (let i = this.queued.length - 1; i >= 0; i--) {
      const q = this.queued[i];
      if (!q) continue;
      if (q.generation !== this.generation) { this.queued.splice(i, 1); continue; }
      if (this.time >= q.at) { this.queued.splice(i, 1); this.hitFoe(q.foe, q.effect, q.point, q.amount); }
    }
    // Remove creatures that have finished dissolving.
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (a!==this.storyBody && !a.figure.club?.falling && !a.state.alive && a.state.progress >= 1) {
        if (a.removeAt < 0) a.removeAt = this.time + 0.3;
        else if (this.time > a.removeAt) { a.figure.dispose(); disposeWarning(a.warning); this.actors.splice(i, 1); }
      }
    }
    this.sortDepth();
    this.summons.update(dt, fighting, this.camera.position,
      this.actors.map((a) => ({ id: a.id, position: a.figure.group.position, height: a.spec.height, alive: a.state.alive })), reducedMotion);
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updateIndicators(dt, false, reducedMotion);
  }

  private updateActor(a: Actor, dt: number, fighting: boolean, reducedMotion: boolean): void {
    const p = a.figure.group.position;
    const spec = a.spec;
    const previousX = p.x, previousZ = p.z;
    let dx = this.camera.position.x - p.x, dz = this.camera.position.z - p.z;
    const distance = Math.hypot(dx, dz) || 0.001;
    dx /= distance; dz /= distance;
    const emerging = a.figure.fade > 0.25 && a.state.alive;
    a.stormDrop = Math.max(0, a.stormDrop - dt);
    a.wakeTime = Math.max(0, a.wakeTime - dt);
    a.wakeHeight = a.wakeTime ? wakeLift(a.wakeTime, spec.height, a.boss) : 0;
    a.dazzled = Math.max(0, a.dazzled - dt);
    if(a.fleeing)fighting=false;
    const los = this.lineOfSight(a);
    const inView = this.inView(a);
    const frozen = a.state.freeze > 0;
    const slowed = a.state.slow > 0;
    const pressure = fighting && a.state.alive && !frozen && this.gathering?.foe === a ? this.gathering.pressure : 0;
    const motionDt = dt * (1 - pressure * (a.boss ? 0.25 : 0.72));
    const previousSnare = a.state.snare;
    // A stagger can also end in recovery. Never carry a cancelled charge
    // through the stagger and spend its remaining strides all at once.
    if (a.rush && (a.state.pose !== 'strike' || !a.state.mobile)) a.rush = null;
    const rushAge = a.rush ? a.state.age : 0;
    const alreadyDown = a.pounceLanded !== undefined;
    const strike = !emerging && a.state.update(motionDt * a.haste, inView ? distance : Infinity, los, fighting || !a.state.alive, dt);
    const bound = a.state.snare > 0;
    if (previousSnare > 0 && !bound && a.state.alive && inView && this.time - this.lastSnareRelease >= 0.12) {
      this.lastSnareRelease = this.time;
      this.fx.events?.emit({ type: 'snare-release', pan: this.pan(p) });
    }
    const wrapTime = bound ? snareWrapTime(spec.height * a.figure.group.scale.y, spec.radius * a.figure.group.scale.x) : 1;
    const hold = a.boss ? BOSS_SNARE_SECONDS : SNARE_SECONDS;
    const wrap = bound ? (hold - a.state.snare) / wrapTime : 0;
    const pressureBeat = 0.83;
    if (bound && inView && wrap >= pressureBeat && (hold - previousSnare) / wrapTime < pressureBeat && this.time - this.lastSnareCinch > 0.14) {
      this.lastSnareCinch = this.time;
      this.fx.events?.emit({ type: 'snare-cinch', pan: this.pan(p), large: wrapTime > 0.75 });
    }
    if (a.state.alive && ((frozen && a.state.freeze <= 0) || (slowed && a.state.slow <= 0))) {
      const point = this.centre(a, new THREE.Vector3());
      this.fx.events?.emit({ type: 'frost-thaw', position: point, pan: this.pan(point) });
      this.fx.particles?.burst(point, 24, { speed: 2.6, color: new THREE.Color('#d8f5ff'), size: 0.08, ttl: 0.7, gravity: 8, drag: 0.6, style: 'spark' });
    }
    if (a.state.pose !== a.lastPose) {
      if (a.state.pose === 'windup') this.windup(a);
      a.lastPose = a.state.pose;
    }
    if (a.ember) a.figure.u.uBrandHeat.value = Math.max(a.state.burn > 0 ? 0.23 : 0, a.figure.u.uBrandHeat.value - dt * 2.6);
    const scorch = fighting ? a.state.tickBurn(dt) : 0;
    if (scorch > 0) {
      const at = a.ember?.point(this.scratch2) ?? this.centre(a, this.scratch2);
      a.figure.u.uBrandHeat.value = 1;
      this.indicators.hit(a.id, at, scorch, 'fire');
      const last = a.state.burn === 0;
      if (inView && a.ember && !reducedMotion) {
        if (last) this.fx.mist?.emit({ x: at.x, y: at.y, z: at.z, vx: 0, vy: 0.65, vz: 0, size: 0.14, sizeEnd: 0.45, ttl: 0.58, color: ASH, alpha: 0.38, style: 'mist' });
        else this.fx.particles?.burst(at, 2, { speed: 0.85, direction: UP, spread: 0.6, size: 0.055, ttl: 0.3, color: COAL, style: 'spark' });
      }
      this.fx.events?.emit({ type: 'ember-pulse', pan: this.pan(at), last });
      if (a.state.alive) this.checkPhase(a); else this.release(a);
    }
    if (strike && fighting && inView && a.state.alive) this.strike(a, distance, los);
    // Movement.
    a.velocity.set(0, 0, 0);
    let faceYaw: number | null = Math.atan2(dx, dz);
    const speaking = a === this.boss && a.state.alive && this.mode === 'boss-intro' && !this.level?.trial;
    const line = speaking ? BOSS_DIALOGUE[a.kind]?.[this.dialogueIndex] : undefined;
    const lineProgress = line ? 1 - (this.dialogueUntil - this.modeTime) / line.seconds : 0;
    const stone = speaking && a.kind === 'grael' ? this.bearingStone : undefined;
    const release = this.dialogueIndex < 1 ? 0 : this.dialogueIndex > 1 ? 1 : THREE.MathUtils.smoothstep(lineProgress, .47, .90);
    if (stone && !release) faceYaw = null;
    const nursery = speaking && a.kind === 'widow' && this.dialogueIndex < 3;
    if (nursery && this.dialogueIndex < 2) {
      // Cross the opening in two phrases. Arrive at the near shell, listen,
      // then place the front feet between the clutch and the stranger.
      const step = this.dialogueIndex < 0 ? 0 : this.dialogueIndex === 0 ?
        .83 * THREE.MathUtils.smoothstep(lineProgress, 0, .95) :
        .83 + .17 * THREE.MathUtils.smoothstep(lineProgress, .04, .38);
      const mark = this.scratch.set(4.65 - 6.19 * step, 0, -3.6 - 1.55 * step + .51 * Math.sin(step * Math.PI)).applyMatrix4(this.placement);
      moveOnGround(p, mark.x - p.x, mark.z - p.z, this.obstacles);
      p.y -= EYE_HEIGHT;
      const turn = THREE.MathUtils.smoothstep(step,.52,1);
      faceYaw = -this.heading - Math.PI * .5 * (1-turn) + .15 * turn;
    }
    if (bound) { a.knock = null; a.blink = null; a.rush = null; faceYaw = null; }
    if (a.knock) this.updateKnock(a, dt);
    if(a.fleeing && a.state.alive){
      const to=a.fleeing.to,dist=Math.hypot(to.x-p.x,to.z-p.z);
      if(a.state.mobile && !emerging && a.spec.speed>0 && dist>.28){
        const speed=Math.min(dist/Math.max(.001,dt),1.85+spec.speed*1.70);
        a.velocity.set((to.x-p.x)/dist*speed,0,(to.z-p.z)/dist*speed);
        moveOnGround(p,a.velocity.x*dt,a.velocity.z*dt,this.obstacles);p.y-=EYE_HEIGHT;
        faceYaw=Math.atan2(a.velocity.x,a.velocity.z);
      }else faceYaw=Math.atan2(a.fleeing.breach.x-p.x,a.fleeing.breach.z-p.z);
    }else if (a.blink) this.updateBlink(a, dt);
    else if (a.knock) faceYaw = null;
    else if (a.rush && (a.state.pose === 'strike' || a.state.pose === 'recover')) {
      if (fighting && inView && a.state.mobile) this.updateRush(a, rushAge, distance);
      else a.rush = null;
    }
    else if (fighting && a.state.alive && a.state.mobile && a.state.pose === 'walk' && !emerging && !this.level?.trial) {
      this.steer(a, distance, dx, dz, motionDt, inView,los);
      const speed = Math.hypot(a.velocity.x, a.velocity.z);
      // At a distance, a creature faces where it is going, so its flanking and side-stepping read
      // as movement across the wood; close in, it squares up to the caster and steps sideways.
      const engage = a.boss || spec.role === 'ranged' ? 99 : spec.role === 'flyer' ? 6 : 9;
      if (speed > 0.2 && a.firstLight) {
        // Turn through the run, then square up to the caster as the claw rises.
        const run = THREE.MathUtils.smoothstep(distance, 2.3, 8.5);
        faceYaw = Math.atan2(THREE.MathUtils.lerp(dx, a.velocity.x / speed, run), THREE.MathUtils.lerp(dz, a.velocity.z / speed, run));
      } else if (speed > 0.2 && distance > engage) faceYaw = Math.atan2(a.velocity.x, a.velocity.z);
    } else if (!a.state.alive) faceYaw = null;
    if (a.state.pose === 'recover' && a.rush) a.rush = null;
    // Fliers rise and fall; a dive brings them down to the caster.
    if (spec.hover) {
      if (bound) a.altitude = Math.max(0, a.altitude - dt * (4 + 11 * Math.min(1, wrap) + spec.hover));
      else if (a.state.freeze <= 0) {
        const want = a.state.pose === 'windup' ? spec.hover + 0.9 : a.state.pose === 'strike' && a.rush ? 0.8 : spec.hover + Math.sin(this.time * 0.9 + a.phase) * 0.5;
        a.altitude += (want - a.altitude) * Math.min(1, dt * (a.state.pose === 'strike' ? 5 : 1.5));
        if (!a.state.alive) a.altitude = Math.max(0.2, a.altitude - dt * 1.5);
        else if (a.stormDrop > 0 && !a.boss) a.altitude = Math.max(0, a.altitude - dt * (7 + spec.hover * 2));
      }
    }
    const descending = speaking && a.kind === 'herald' && this.modeTime < 7.2;
    const drop = THREE.MathUtils.clamp((this.modeTime - 5.4) / 1.02, 0, 1);
    if (descending) {
      p.set(-0.66,0,-9.85 + drop * 3.05).applyMatrix4(this.placement);
      p.y = THREE.MathUtils.lerp(p.y,terrainHeight(p.x,p.z),drop) + heraldSeatHeight(a.figure.group.scale.y) * (1 - drop * drop) + Math.sin(Math.PI * drop) * 0.64;
      a.altitude = 0;
    }
    const pin = Math.min(1, wrap * 3.8);
    const crush = snareCinch(wrap) * (a.boss ? 0.50 : 1);
    const struggle = reducedMotion ? 0 : pin * (1 - crush * 0.73) * Math.sin((this.time + a.phase) * 7.5);
    const buckle = a.stormDrop > 0 ? Math.min(1, (0.56 - a.stormDrop) * 16, a.stormDrop * 3.7) * (a.boss ? 0.23 : 1) : 0;
    const search = a.dazzled > 0 ? Math.sin((1.8 - a.dazzled) * 6) * Math.min(1, a.dazzled * 4) : 0;
    if (motionDt > 0 && !a.blink && !descending && (nursery || a.velocity.lengthSq() > 0)) {
      a.velocity.set((p.x - previousX) / motionDt, 0, (p.z - previousZ) / motionDt);
    }
    const entering = nursery && a.velocity.lengthSq()>.006;
    let pose: CharacterInput['pose'] = entering ? 'walk' : a.state.alive && (a.dazzled > 0 || (bound && !frozen)) ? 'idle' : a.state.pose;
    if(a.fleeing && a.state.alive && !frozen)pose=a.velocity.lengthSq()>.03?'walk':'idle';
    let progress = a.state.progress;
    // Match the airborne drawing to the stride that actually reaches the
    // caster. A short pounce has already landed at the old animation's apex.
    const spring = a.kind==='widow' && a.state.attack.id==='pounce' &&
      (pose==='windup'||pose==='strike'||pose==='recover');
    const guarding = a.kind==='widow' && fighting && !bound && !a.fleeing && !a.dazzled &&
      (pose==='idle'||pose==='walk') && a.velocity.lengthSq()<.01 && distance<6.8;
    if(spring && a.pounceLanded!==undefined && pose!=='windup'){
      const extra=a.state.strikeTime-a.pounceLanded;
      progress=pose==='strike' ? (a.state.age-a.pounceLanded)/(extra+a.state.attack.recovery)
        : (extra+a.state.age)/(extra+a.state.attack.recovery);
      pose='recover';
    } else if(spring && pose==='strike'){
      const stride=rushSpeed(a)*a.state.strikeTime/a.haste;
      const remaining=Math.max(0,Math.hypot(p.x-this.camera.position.x,p.z-this.camera.position.z)-spec.radius-RUSH_CONTACT);
      const travelled=stride*progress;
      progress=remaining<=1e-8 ? 1 : travelled/Math.min(stride,travelled+remaining);
    }
    // Swing into the last part of the tell. The encounter still resolves its
    // damage at the original instant, with its live range and ward checks.
    if (a.state.attack.type === 'melee') {
      const lead = 0.14, contact = 0.34;
      if (pose === 'windup') {
        const remaining = (1 - progress) * a.state.attack.windup;
        if (remaining < lead) {
          pose = 'strike';
          progress = contact * (1 - remaining / lead);
        }
      } else if (pose === 'strike') progress = contact + (1 - contact) * progress;
    }
    a.figure.update(motionDt, {
      pose, progress, attack: a.state.attack.id, velocity: a.velocity, faceYaw,
      look: stone ? this.scratch.copy(stone).lerp(this.camera.position, release) :
        nursery ? this.scratch.set(-2.15, 1, -8.6).applyMatrix4(this.placement).lerp(this.camera.position,
          this.dialogueIndex === 2 ? 1 : this.dialogueIndex === 1 ? THREE.MathUtils.smoothstep(lineProgress,.69,.93) : 0) : this.camera.position,
      groundY: p.y + (spec.hover ? a.altitude : 0), reducedMotion, anger: a.anger,
      continuous: descending || spring || guarding,
      extra: descending ? anim => {
        const rig=anim.rig;
        const crouch = drop === 0 ? 1 : Math.max(0,1-drop*3);
        const settle = Math.sin(Math.PI * THREE.MathUtils.clamp((this.modeTime - 6.42)/0.76,0,1));
        sitOnAlder(anim,crouch);
        rig.pos('hips',0,-0.32*settle,0).rot('lap',-.65*Math.sin(Math.PI*drop))
          .rot('tail1',0.62*drop*(1-drop)).rot('tail2',-0.49*settle).rot('spine',0.4*settle)
          .rotPair('shoulder',-0.24,0,Math.sin(Math.PI*drop)*0.92).rot('head',0.28*settle);
      } : line || stone ? (pose) => actBossDialogue(a.kind, this.dialogueIndex, lineProgress, pose)
        : a.state.alive && (pin > 0 || buckle > 0) ? ({rig}) => {
          rig.pos('hips', 0, -spec.height * (buckle * 0.12 + pin * 0.022 + crush * 0.074), 0)
            .rotPair('knee', buckle * 0.66 + pin * 0.12 + crush * 0.35).rotPair('thigh', -buckle * 0.38 - pin * 0.07 - crush * 0.19)
            .rot('spine', 0.26 * buckle + 0.12 * pin + crush * 0.24, struggle * 0.20, struggle * 0.16)
            .rot('chest', 0.31 * buckle + 0.18 * crush, -struggle * 0.20)
            .scl('chest', -crush * 0.07, -crush * 0.035, -crush * 0.055)
            .rot('head', 0.21 * buckle + 0.09 * pin + 0.15 * crush)
            .rotPair('shoulder', -0.25 * buckle + struggle * 0.22 + 0.25 * crush, 0, 0.30 * pin - 0.34 * crush);
        }
        : guarding ? ({rig})=>{
          const lean=1-THREE.MathUtils.smoothstep(distance,3.8,6.8);
          rig.pos('hips',0,-1.05*lean,-.25*lean).rot('spine',.79*lean)
            .rot('chest',.39*lean).rot('neck',-.36*lean).rot('head',-.85*lean);
        }
        : search && a.state.alive ? (pose) => pose.rig.rot('head', -0.18, search * 0.72, search * 0.19)
          .rot('neck', 0, search * 0.19).rot('spine', -0.11, search * 0.18).rotPair('shoulder', -0.31, 0, 0.3) : undefined,
    });
    if (pressure > 0) a.figure.u.uFrost.value = Math.max(a.figure.u.uFrost.value, pressure * 0.72);
    // Bosses keep their moving rig; the existing crystalline body shader marks the slow instead.
    if (a.state.alive && a.state.slow > 0) a.figure.u.uFrost.value = Math.max(a.figure.u.uFrost.value, 0.65);
    a.figure.lift.rotation.x = spec.hover ? (pin * 0.20 + buckle * 0.15) : 0;
    if (a.wakeHeight) { a.figure.lift.position.y += a.wakeHeight; a.figure.lift.rotation.x -= 0.24 * a.wakeHeight; }
    if (a.state.alive && !spec.hover) a.figure.lift.position.y -= buckle * Math.min(0.18, spec.height * 0.05);
    if (spec.hover) a.figure.lift.position.y += a.altitude;
    if(a.kind==='widow')a.figure.seatContact(soilSurface);
    if ((spring||guarding) && !bound && !frozen && !a.wakeHeight){
      braceWidow(a.figure,pose,progress,soilSurface);
      if(!alreadyDown && a.pounceLanded!==undefined)this.landWidow(a);
    }
    if (stone && release < 1) {
      // The elbow takes the lean independently of the hand. Release pressure
      // through the wrist as he raises his eyes to the warmth in the palms.
      const pole = a.figure.group.localToWorld(this.scratch.set(3.18, 2.8, .35));
      plantHand(a.figure,'L',stone,pole,1-release,this.scratch2.set(0,-.55,.22));
    }
    if (a.blink) a.figure.u.uDissolve.value = a.blink.age < 0.45 ? a.blink.age / 0.45 : Math.max(0, 1 - (a.blink.age - 0.45) / 0.45);
    // Wind-up warning on the ground.
    a.warning.visible = fighting && a.state.pose === 'windup' && (a.state.attack.type === 'melee' || a.state.attack.type === 'charge' || a.state.attack.type === 'dive');
    if (a.warning.visible) {
      const size = a.state.attack.type === 'melee' ? a.state.attack.range[1] + MELEE_EXTENSION : Math.max(1, spec.radius * 2);
      const t = a.state.progress;
      traceArc(a.warning, p, size, t, .42 + t * .38);
    }
  }

  private inView(a: Actor): boolean {
    if (this.level?.trial) return true;
    const view = this.centre(a, this.viewPoint).applyMatrix4(this.camera.matrixWorldInverse);
    const halfHeight = -view.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    return view.z < -0.5 && Math.abs(view.x) < halfHeight * this.camera.aspect * 0.96 + a.spec.radius * 0.35
      && Math.abs(view.y) < halfHeight + 0.38 * a.spec.height;
  }

  private lineOfSight(a: Actor): boolean {
    const from = this.centre(a, this.scratch2);
    if(this.sight && this.level && !this.level.trial){
      if(this.time>=a.coverCheck){
        a.coverCheck=this.time+.21+.012*(a.id%7);
        a.inClear=this.sight.clear(from);
        if(a.inClear)a.opening=undefined;
      }
      return a.inClear;
    }
    this.scratch.copy(this.camera.position).sub(from);
    const distance = this.scratch.length();
    this.ray.set(from, this.scratch.normalize());
    const block = this.intersectEnvironment(this.ray, distance);
    return block === null || block >= distance - 0.25;
  }

  /** Movement intent for one creature by its role. */
  private steer(a: Actor, distance: number, dx: number, dz: number, dt: number, inView: boolean,clear:boolean): void {
    const spec = a.spec, p = a.figure.group.position;
    a.strafeTimer -= dt;
    if (a.strafeTimer <= 0) { a.strafe = -a.strafe; a.strafeTimer = 1.4 + Math.random() * 2.4; }
    let forward = 1, lateral = 0;
    const sideX = -dz, sideZ = dx;
    switch (spec.role) {
      case 'melee':
        if (a.firstLight) {
          // Aim one stride ahead. Leave collision, visibility and the
          // decision to strike to the normal encounter.
          const ahead = Math.max(0, distance - .65);
          const turn = Math.atan2(-dx, dz) - this.heading - firstLightBearing(a.firstLight, ahead, this.camera);
          lateral = THREE.MathUtils.clamp(ahead * Math.sin(turn) / (distance - ahead * Math.cos(turn)), -.85, .85);
          if (a.firstLight === 'runner') {
            // Check the stride at the root's lip before the final rush.
            forward -= .54 * THREE.MathUtils.smoothstep(distance, 2.2, 3) * (1 - THREE.MathUtils.smoothstep(distance, 3.6, 4.6));
            lateral *= forward;
          }
          break;
        }
        lateral = distance < 16 && distance > spec.range + 0.6 ? a.strafe * (a.kind === 'goblin' ? 0.85 : 0.35) : Math.sin(this.time * 0.6 + a.phase) * 0.25;
        break;
      case 'swarm':
        lateral = Math.sin(this.time * 2.2 + a.phase) * 0.9;
        break;
      case 'ranged':
        forward = distance > 13 ? 1 : distance < 8 ? -0.7 : 0;
        lateral = a.strafe * (distance < 15 ? 1 : 0.3);
        break;
      case 'charger':
        forward = distance > 12 ? 1 : 0.15;
        lateral = distance < 18 ? a.strafe * 0.9 : 0.2 * Math.sin(this.time + a.phase);
        break;
      case 'flyer':
        forward = distance > 7 ? 1 : 0.2;
        lateral = Math.sin(this.time * 0.8 + a.phase) * 1.6;
        break;
      case 'boss': {
        const melee = spec.attacks.some((x) => x.type === 'melee');
        const prefer = melee ? 4.5 : 12;
        forward = distance > prefer + 6 ? 1 : distance < prefer - 1 ? -0.4 : 0.15;
        lateral = a.strafe * 0.55;
        break;
      }
    }
    // A line of stationary casters can form a wall on their firing radius.
    // Walk around the whole rank to a free bearing, instead of repeatedly
    // reversing between two adjacent shoulders. Keep the escape in view.
    if (spec.role === 'melee' && clear && inView && distance > spec.range) {
      const front = this.viewForward;
      const centre = Math.atan2(dx * front.z - dz * front.x, -dx * front.x - dz * front.z);
      const limit = Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect) * .91;
      const stop = spec.range - .05;
      // Expand only the connected interval covering the direct approach.
      // Repeat for shoulders encountered out of order in the actor list.
      let left = 0, right = 0;
      for (let pass = 0; pass < this.actors.length; pass++) {
        const before = right - left;
        for (const other of this.actors) {
          if (other === a || !other.state.alive || other.state.pose === 'walk' || other.altitude > spec.height) continue;
          // These two already have separate attack marks. Avoiding the whole
          // angular span here sends the runner straight into the oak.
          if (a.firstLight && other.firstLight) continue;
          const q = other.figure.group.position;
          const x = q.x - this.camera.position.x, z = q.z - this.camera.position.z;
          const reach = Math.hypot(x, z);
          const width = spec.radius + other.spec.radius + .34;
          if (reach < .01 || reach >= distance || distance - reach > width + 1.25 || reach + width <= stop) continue;
          const angle = Math.atan2(dx * z - dz * x, -dx * x - dz * z);
          // A moth hovering beside the caster only blocks the part of
          // its footprint that actually overlaps the melee approach.
          const span = reach * reach > width * width + stop * stop ? Math.asin(width / reach)
            : Math.acos(THREE.MathUtils.clamp((stop * stop + reach * reach - width * width) / (2 * reach * stop), -1, 1));
          if (angle + span < left || angle - span > right) continue;
          left = Math.min(left, angle - span);
          right = Math.max(right, angle + span);
        }
        if (before === right - left) break;
      }
      if (right > left) {
        const leftOpen = left >= centre - limit, rightOpen = right <= centre + limit;
        if (leftOpen || rightOpen) {
          lateral = leftOpen && (!rightOpen || -left < right) ? -1 : 1;
        } else {
          // With a full front row, hold in sight until a place opens.
          lateral = THREE.MathUtils.clamp(centre * 3, -1, 1);
        }
        forward = .22;
      }
    }
    let vx = dx * forward + sideX * lateral, vz = dz * forward + sideZ * lateral;
    if(!clear && this.sight && !this.level?.trial && distance<22){
      if(!a.opening || a.opening.distanceToSquared(p)<1){
        const mark=this.camera.position.clone().addScaledVector(this.viewForward,9);
        a.opening=this.sight.arrival(mark,this.heading,spec.height,spec.radius,spec.hover??0,true,[]);
      }
      vx=a.opening.x-p.x;vz=a.opening.z-p.z;
      const toOpening=Math.hypot(vx,vz)||1;vx/=toOpening;vz/=toOpening;
    }else if (!inView) {
      // Route around the caster, toward a point ahead of the camera. Ranged foes also rejoin
      // the view instead of hovering just outside it at their preferred throwing distance.
      vx = dx * distance + this.viewForward.x * 8;
      vz = dz * distance + this.viewForward.z * 8;
      const route = Math.hypot(vx, vz) || 1;
      vx /= route; vz /= route;
    }
    for (const o of this.obstacles) {
      // The turn by the oak fits one runner. Its usual wide steering margin
      // would push him back against his partner's shoulder. Keep the full
      // collision footprint and the regular detour around fallen objects.
      const margin = a.firstLight && !o.detour ? .42 : 1.6;
      const ox = p.x - o.x, oz = p.z - o.z, d = Math.hypot(ox, oz), safe = o.radius + spec.radius + margin;
      if(o.detour && d>.01 && d<safe+3.2){
        // On the far face, steering straight at the caster can balance the
        // radial repulsion forever. Walk the nearer flank to its tangent.
        const cross=dx*oz-dz*ox, radius=o.radius+spec.radius+.35;
        if(dx*ox+dz*oz<.1 && Math.abs(cross)<radius){
          let side=Math.abs(cross)>.06?Math.sign(cross):(Math.sin(a.phase)>0?1:-1);
          if(o.height===0){
            // On the last bend, going round the field side of the flower
            // takes a melee attacker outside the player's view. Prefer the
            // inside tangent. Keep the choice stable through camera turns.
            const x=o.x-this.camera.position.x,z=o.z-this.camera.position.z;
            const depth=x*Math.sin(this.heading)-z*Math.cos(this.heading);
            const bank=x*Math.cos(this.heading)+z*Math.sin(this.heading);
            if(depth>0&&depth<8&&Math.abs(bank)>radius)side=Math.sign(bank);
          }
          const outward=THREE.MathUtils.clamp((radius+.45-d)*1.6,-.42,1);
          vx=side*oz/d+outward*ox/d;
          vz=-side*ox/d+outward*oz/d;
          continue;
        }
      }
      if (d < safe && d > 0.01) { const w = (safe - d) / safe * 2.4; vx += ox / d * w; vz += oz / d * w; const s = Math.sin(a.phase) > 0 ? 1 : -1; vx += -oz / d * w * 0.6 * s; vz += ox / d * w * 0.6 * s; }
    }
    for (const other of this.actors) {
      if (other === a || !other.state.alive) continue;
      const shoulder = a.firstLight && other.firstLight ? .7 * THREE.MathUtils.smoothstep(this.camera.aspect, .56, 1.2) : .7;
      const q = other.figure.group.position, ox = p.x - q.x, oz = p.z - q.z, d = Math.hypot(ox, oz), safe = spec.radius + other.spec.radius + shoulder;
      if (d < safe && d > 0.01) { vx += ox / d * (safe - d) * 1.5; vz += oz / d * (safe - d) * 1.5; }
    }
    // Never walk into the caster.
    if (distance < spec.radius + 1.4) { vx -= dx * 1.5; vz -= dz * 1.5; }
    const length = Math.hypot(vx, vz);
    if (length < 0.05) return;
    const speed = spec.speed * (this.level?.scaling.speed ?? 1) * a.haste * (a.state.slow > 0 ? 0.5 : 1) * Math.min(1, length);
    a.velocity.set(vx / length * speed, 0, vz / length * speed);
    moveOnGround(p, a.velocity.x * dt, a.velocity.z * dt, this.obstacles);
    p.y -= EYE_HEIGHT;
  }

  /** The tell: sound, and for ground attacks a mark that shows where it will land. */
  private windup(a: Actor): void {
    a.pounceLanded=undefined;
    const attack = a.state.attack;
    const p = a.figure.group.position;
    this.fx.events?.emit({ type: 'enemy-windup', kind: a.kind, position: p.clone(), pan: this.pan(p), attack: attack.type, boss: a.boss });
    if (attack.type === 'spikes' || attack.type === 'charge') {
      const to = attack.type === 'spikes' ? PLAYER_GROUND.clone() : chargeEnd(a, new THREE.Vector3());
      if (attack.type === 'spikes') a.spikeTarget = to;
      const width = attack.type === 'spikes' ? SPIKE_HALF_WIDTH * 2 : (a.spec.radius + RUSH_CONTACT)*2;
      const color = new THREE.Color(BOSS_COLOR[a.kind] ?? '#ff8a5a');
      const mesh = warningPath(p, to, width, color, attack.type);
      if (attack.type === 'charge') mesh.material.uniforms.uTracks.value = a.spec.radius*1.6/width;
      this.group.add(mesh);
      this.hazards.push({ kind: 'telegraph', object: mesh, age: 0, life: attack.windup, origin: p.clone(), dir: to.clone().sub(p), reach: p.distanceTo(to), speed: 0, damage: 0, hit: true, color, source: a });
    }
  }

  private strike(a: Actor, distance: number, los: boolean): void {
    const attack = a.state.attack;
    const p = a.figure.group.position;
    const damage = a.state.damage;
    const color = new THREE.Color(BOSS_COLOR[a.kind] ?? COLORS.ember);
    this.fx.events?.emit({ type: 'enemy-strike', kind: a.kind, position: p.clone(), pan: this.pan(p), attack: attack.type, attackId: attack.id, boss: a.boss });
    const from = a.figure.castPoint(new THREE.Vector3());
    switch (attack.type) {
      case 'melee': {
        const facing = this.scratch.set(Math.sin(a.figure.yaw), 0, Math.cos(a.figure.yaw));
        const toward = this.scratch2.set(this.camera.position.x - p.x, 0, this.camera.position.z - p.z).normalize();
        if (distance <= attack.range[1] + MELEE_EXTENSION && los && facing.dot(toward) > 0.4 && this.damage(damage, a.kind, p) > 0) this.recoil(a, a.boss ? 3 : 9);
        if (a.boss) this.groundBurst(p.clone().addScaledVector(facing, a.spec.radius + 1), color, 0.8);
        break;
      }
      case 'bolt': this.fire(a, 'ember', from, damage, 'straight', 3.6); break;
      case 'volley': {
        const style: ProjectileStyle = a.kind === 'widow' ? 'venom' : a.kind === 'herald' ? 'pale' : 'bile';
        const n = attack.count ?? 3;
        for (let i = 0; i < n; i++) this.fire(a, style, from, damage, 'straight', 5 + i * 0.3, (i - (n - 1) / 2) * 0.16, i * 0.12);
        break;
      }
      case 'lob': {
        const n = attack.count ?? 1;
        for (let i = 0; i < n; i++) this.fire(a, a.kind === 'grael' ? 'boulder' : 'bile', from, damage, 'arc', 1.3 + i * 0.25, (i - (n - 1) / 2) * 0.5, i * 0.2);
        break;
      }
      case 'swarm': {
        const n = attack.count ?? 4;
        const style: ProjectileStyle = a.kind === 'stag' ? 'cold' : 'moth';
        for (let i = 0; i < n; i++) this.fire(a, style, from, damage, 'seek', 4.2, (i - (n - 1) / 2) * 0.5, i * 0.15);
        break;
      }
      case 'charge': case 'dive': {
        const dir = this.scratch.set(this.camera.position.x - p.x, 0, this.camera.position.z - p.z).normalize().clone();
        a.rush = { dir, speed: rushSpeed(a), hit: false };
        break;
      }
      case 'shockwave': case 'toll': this.shockwave(a, damage, attack.type === 'toll' ? 14 : 10, color, attack.type === 'toll'); break;
      case 'spikes': this.spikes(a, damage, color); break;
      case 'gust': {
        this.fx.events?.emit({ type: 'gust', position: p.clone(), color: color.getHexString() });
        for (let i = 0; i < 30; i++) {
          const o = from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, 0));
          const v = this.camera.position.clone().sub(o).normalize().multiplyScalar(9 + Math.random() * 4);
          this.fx.mist?.emit({ x: o.x, y: o.y, z: o.z, vx: v.x, vy: v.y, vz: v.z, color: new THREE.Color('#8a8070'), size: 0.8, sizeEnd: 2.6, alpha: 0.3, ttl: 1.8, drag: 0.4, style: 'mist' });
        }
        this.queueDamage(distance / 12, damage, p);
        break;
      }
      case 'stars': {
        const n = attack.count ?? 6;
        for (let i = 0; i < n; i++) {
          const aimed = i < 2;
          const to = PLAYER_GROUND.clone().add(aimed ? new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, -0.5) : new THREE.Vector3((Math.random() - 0.5) * 14, 0, -3 - Math.random() * 14));
          to.y = terrainHeight(to.x, to.z);
          this.fallingStar(a, to, aimed ? damage : 0, i * 0.28, color);
        }
        break;
      }
      case 'screech': {
        // A cry with no blow in it: the wood shakes and the caster flinches, nothing more.
        const cry = a.figure.castPoint(new THREE.Vector3());
        this.fx.events?.emit({ type: 'screech', position: cry, pan: this.pan(p), strength: 0.45 + a.anger * 0.25, source: 'widow' });
        this.fx.mist?.burst(p.clone().setY(p.y + 0.4), 14, { speed: 3.2, color: new THREE.Color('#4f5c56'), size: 1.2, sizeEnd: 3.4, alpha: 0.3, ttl: 1.4, drag: 1.6, style: 'mist' });
        break;
      }
      case 'darkness':
        this.player.darkness = 9;
        this.fx.events?.emit({ type: 'darkness', seconds: 9 });
        break;
      case 'summon': {
        const s = attack.summon!;
        for (let i = 0; i < s.count; i++) {
          const offset = new THREE.Vector3((i - (s.count - 1) / 2) * 2.2, 0, 1.5 + Math.random());
          const at = p.clone().add(offset.applyAxisAngle(UP, a.figure.yaw));
          moveOnGround(at, 0, 0, this.obstacles);
          at.y = terrainHeight(at.x, at.z);
          const minion = this.spawn(s.kind, 'front', 200 + i, false, at);
          minion.figure.awaken(1.1);
        }
        break;
      }
      case 'blink': {
        const r = Math.random();
        const to = new THREE.Vector3((r - 0.5) * 20, 0, -8 - Math.random() * 14).applyMatrix4(this.placement);
        moveOnGround(to, 0, 0, this.obstacles);
        to.y = terrainHeight(to.x, to.z);
        a.blink = { age: 0, to, moved: false };
        break;
      }
    }
  }

  private updateKnock(a: Actor, dt: number): void {
    const k = a.knock!;
    const p = a.figure.group.position;
    if ('surge' in k) {
      // Four metres in clear water. Build pressure, then spill out more
      // slowly. Follow the bank every frame instead of jumping over roots.
      const next=Math.min(1,k.surge+dt/(a.boss?.65:.53));
      const step=wash(next)-wash(k.surge);
      moveOnGround(p,k.dir.x*step,k.dir.z*step,this.obstacles);
      p.y-=EYE_HEIGHT;
      a.velocity.copy(k.dir).multiplyScalar(dt>0?step/dt:0);
      k.surge=next;
      if(next===1)a.knock=null;
      return;
    }
    moveOnGround(p, k.dir.x * k.speed * dt, k.dir.z * k.speed * dt, this.obstacles);
    p.y -= EYE_HEIGHT;
    a.velocity.copy(k.dir).multiplyScalar(k.speed);
    k.speed *= Math.exp(-4 * dt);
    if (k.speed < 0.5 || !a.state.alive) a.knock = null;
  }

  private updateRush(a: Actor, previousAge: number, distance: number): void {
    const r = a.rush!;
    const p = a.figure.group.position;
    // The release starts at age zero. Entering recovery resets the pose
    // clock, so finish only the fraction of the last stride still owed.
    const elapsed = a.state.pose === 'strike' ? a.state.age : a.state.strikeTime;
    const dt = Math.max(0, elapsed - previousAge) / a.haste;
    const step = Math.min(r.speed * dt, Math.max(0, distance - a.spec.radius - .9));
    a.velocity.copy(r.dir).multiplyScalar(r.speed);
    const front = this.centre(a, this.scratch).addScaledVector(r.dir, a.spec.radius);
    if (step > 0) {
      moveOnGround(p, r.dir.x * step, r.dir.z * step, this.obstacles);
      p.y -= EYE_HEIGHT;
    }
    // Sweep only the distance the body actually travelled around the roots.
    if (!r.hit && r.remainder === undefined && this.ward && this.player.shield > 0 && this.player.veil <= 0) {
      const next = this.centre(a, this.scratch2).addScaledVector(r.dir, a.spec.radius);
      if (crossWard(this.ward, front, next, this.viewPoint)) {
        const absorbed = this.player.absorb(a.state.damage);
        this.wardImpact(this.ward, this.viewPoint, absorbed);
        if (absorbed >= a.state.damage) {
          p.copy(this.viewPoint).addScaledVector(r.dir, -a.spec.radius);
          p.y = terrainHeight(p.x,p.z);
          this.recoil(a, a.boss ? 5 : 16);
          return;
        }
        r.remainder = a.state.damage - absorbed;
      }
    }
    const gap = Math.hypot(p.x-this.camera.position.x,p.z-this.camera.position.z);
    // Summing substeps can leave contact at the exact limit a few ulps short.
    if (!r.hit && gap <= a.spec.radius + RUSH_CONTACT + 1e-8 && this.inView(a)) {
      r.hit = true;
      if (this.damage(r.remainder ?? a.state.damage, a.kind, p) > 0) this.recoil(a, a.boss ? 5 : 16);
      if(a.kind!=='widow')this.groundBurst(p.clone(), new THREE.Color(BOSS_COLOR[a.kind] ?? '#c9b48a'), a.boss ? 1 : 0.5);
    }
    if(a.kind==='widow'){
      if ((r.hit || a.state.pose==='recover') && a.pounceLanded===undefined) a.pounceLanded=elapsed;
      return;
    }
    if (Math.random() < dt * 30) this.fx.mist?.emit({ x: p.x, y: p.y + 0.2, z: p.z, vx: 0, vy: 0.4, vz: 0, color: new THREE.Color('#5d5448'), size: 0.6, sizeEnd: 1.4, alpha: 0.3, ttl: 0.8, drag: 2, style: 'mist' });
  }

  private landWidow(a:Actor):void{
    // Rake up earth at each loaded foot. The abdomen never hits the mud.
    for(const side of ['L','R']){
      const foot=a.figure.bones['foot1'+side].localToWorld(new THREE.Vector3(side==='L'?.06:-.06,-.05,.08));
      this.fx.mist?.burst(foot,5,{speed:1.48,direction:UP,spread:2.5,color:new THREE.Color('#71624f'),
        size:.25,sizeEnd:1.1,alpha:.34,ttl:.54,drag:2.4,style:'mist'});
      this.fx.particles?.burst(foot,8,{speed:2.2,direction:UP,spread:1.7,color:new THREE.Color('#a68a6a'),
        size:.036,ttl:.49,gravity:10,drag:1.4,style:'spark'});
    }
    const p=a.figure.group.position;
    const near=Math.hypot(p.x-this.camera.position.x,p.z-this.camera.position.z)<4;
    this.fx.events?.emit({type:'widow-landing',pan:this.pan(p),near});
    this.fx.events?.emit({type:'quake',position:p.clone(),amount:near?.7:.23});
  }

  private updateBlink(a: Actor, dt: number): void {
    const b = a.blink!;
    b.age += dt;
    const p = a.figure.group.position;
    if (!b.moved && b.age > 0.45) {
      this.fx.particles?.burst(this.centre(a, new THREE.Vector3()), 30, { speed: 2, color: new THREE.Color(BOSS_COLOR[a.kind] ?? '#ffffff'), size: 0.1, ttl: 0.8, drag: 1.5, style: 'glow' });
      p.copy(b.to);
      b.moved = true;
      this.fx.particles?.burst(this.centre(a, new THREE.Vector3()), 30, { speed: 2, color: new THREE.Color(BOSS_COLOR[a.kind] ?? '#ffffff'), size: 0.1, ttl: 0.8, drag: 1.5, style: 'glow' });
    }
    if (b.age > 0.95) a.blink = null;
  }

  /* ─────────────────────────────── projectiles ─────────────────────────────── */

  private material(m: THREE.Material): THREE.Material { this.shared.push(m); return m; }

  private projectileMesh(style: ProjectileStyle, color: THREE.Color): THREE.Object3D {
    const key = style + color.getHexString();
    let model = this.projectileModels.get(key);
    if (!model) {
      model = createCreatureProjectile(style, color);
      this.projectileModels.set(key, model);
    }
    return model.clone();
  }

  private fire(a: Actor | null, style: ProjectileStyle, from: THREE.Vector3, damage: number, mode: Projectile['mode'], speed: number, spread = 0, delay = 0): void {
    const color = new THREE.Color(COLORS[style]);
    const group = this.projectileMesh(style, color);
    group.position.copy(from);
    group.visible = delay <= 0;
    this.group.add(group);
    const side = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).setY(0).normalize();
    const target = this.camera.position.clone().addScaledVector(side, spread * 2.2);
    target.y -= 0.25;
    const fang = style === 'venom' ? (Math.round(delay / 0.12) % 2 ? 'fangR' : 'fangL') : undefined;
    if (a && fang) a.figure.bones[fang].localToWorld(group.position.set(0, -.14, .13));
    const velocity = new THREE.Vector3();
    if (mode === 'arc') {
      const time = speed;
      velocity.copy(target).sub(from).multiplyScalar(1 / time);
      velocity.y += 0.5 * 9.8 * time;
    } else {
      velocity.copy(target).sub(group.position).normalize().multiplyScalar(speed);
      if (mode === 'seek') { velocity.addScaledVector(side, spread * 4); velocity.y += 2 + Math.random() * 2; }
    }
    // Water pulls into a short wake, silk pays out a fine thread and the hot wick sheds cinders.
    let trail: Trail | null = null;
    if (style === 'venom') trail = new Trail('#d6c8ce', 0.027, 0.42, 20, 0.12);
    else if (style === 'bile') trail = new Trail(color, 0.09, 0.16, 14, 0.18);
    else if (style !== 'boulder' && style !== 'ember') trail = new Trail(color, 0.14, 0.45, 30, 0.8);
    if (trail) this.group.add(trail.mesh);
    this.projectiles.push({ group, velocity, mode, speed, damage, age: 0, delay, ttl: mode === 'arc' ? speed + 2 : 9, style, color, trail, source: a, fang, reflected: false, target });
    if (delay <= 0) this.fx.events?.emit({ type: 'projectile', position: group.position.clone(), pan: this.pan(group.position), style });
  }

  private fallingStar(a: Actor, to: THREE.Vector3, damage: number, delay: number, color: THREE.Color): void {
    const from = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 22, -6));
    const group = this.projectileMesh('star', color);
    group.position.copy(from);
    group.visible = false;
    this.group.add(group);
    const trail = new Trail(color, 0.35, 0.9, 30, 0.8);
    this.group.add(trail.mesh);
    const time = 1.3;
    const velocity = to.clone().sub(from).multiplyScalar(1 / time);
    this.projectiles.push({ group, velocity, mode: 'fall', speed: time, damage, age: 0, delay, ttl: time + delay + 0.2, style: 'star', color, trail, source: a, reflected: false, target: to.clone() });
    this.mark(to, damage > 0 ? STAR_REACH : 1.5, time + delay, color);
  }

  private updateProjectiles(dt: number): void {
    const eye = this.camera.position;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      // A hit can end the fight and clear every projectile mid-loop.
      const pr = this.projectiles[i];
      if (!pr) continue;
      if (pr.delay > 0) {
        pr.delay -= dt;
        if (pr.delay > 0) continue;
        if (pr.source && pr.fang && pr.target) {
          pr.source.figure.bones[pr.fang].localToWorld(pr.group.position.set(0, -.14, .13));
          pr.velocity.copy(pr.target).sub(pr.group.position).normalize().multiplyScalar(pr.speed);
        }
        pr.group.visible = true;
        this.fx.events?.emit({ type: 'projectile', position: pr.group.position.clone(), pan: this.pan(pr.group.position), style: pr.style });
      }
      pr.age += dt;
      const p = pr.group.position;
      const from = p.clone();
      if (pr.mode === 'arc') pr.velocity.y -= 9.8 * dt;
      if (pr.mode === 'seek' && !pr.reflected) {
        // Homing: curve toward the caster, tightening over time.
        const want = this.scratch.copy(eye).add(new THREE.Vector3(0, -0.3, 0)).sub(p).normalize().multiplyScalar(pr.speed * (1 + pr.age * 0.3));
        pr.velocity.lerp(want, Math.min(1, dt * (1.2 + pr.age * 1.5)));
      }
      p.addScaledVector(pr.velocity, dt);
      pr.group.lookAt(this.scratch.copy(p).add(pr.velocity));
      animateCreatureProjectile(pr.group, pr.style, pr.age);
      if (pr.trail) { pr.trail.push(p); pr.trail.update(dt, eye); }
      if (pr.style === 'ember') {
        if (Math.random() < dt * 19) this.fx.particles?.burst(p, 2, {speed:0.65, size:0.052, sizeEnd:0.008, color:COAL, gravity:2, ttl:0.36, style:'spark'});
      } else if (pr.style === 'bile') {
        if (Math.random() < dt * 14) this.fx.particles?.emit({x:p.x,y:p.y,z:p.z,vx:0,vy:.12,vz:0,color:pr.color,size:.085,sizeEnd:.03,alpha:.65,ttl:.32,gravity:5,style:'mist'});
      } else if (pr.style !== 'venom' && pr.style !== 'boulder' && Math.random() < dt * 30) {
        this.fx.particles?.emit({x:p.x,y:p.y,z:p.z,vx:(Math.random()-.5)*.4,vy:.3,vz:(Math.random()-.5)*.4,color:pr.color,size:.07,sizeEnd:.01,ttl:.5,drag:1,gravity:-.4,style:'glow'});
      }
      // Moonveil turns projectiles back on their makers.
      const near = p.distanceTo(eye);
      if (!pr.reflected && this.player.veil > 0 && near < 3.2 && pr.mode !== 'fall') {
        pr.reflected = true;
        pr.mode = 'straight';
        const back = pr.source && pr.source.state.alive ? this.centre(pr.source, new THREE.Vector3()) : p.clone().add(pr.velocity.clone().negate().multiplyScalar(10));
        pr.velocity.copy(back.sub(p).normalize().multiplyScalar(14));
        this.fx.events?.emit({ type: 'projectile-return', position: p.clone(), pan: this.pan(p) });
        this.fx.particles?.burst(p, 12, { speed: 1.5, color: new THREE.Color('#e5c8ff'), size: 0.08, ttl: 0.5, style: 'spark' });
      }
      let done = pr.age > pr.ttl;
      if (!done && this.ward && this.player.shield > 0 && this.player.veil <= 0 && !pr.reflected && pr.damage > 0 && crossWard(this.ward, from, p, this.viewPoint)) {
        const contact = this.viewPoint.clone();
        this.ray.set(from, this.scratch.copy(contact).sub(from).normalize());
        if (this.intersectEnvironment(this.ray, contact.distanceTo(from)) === null) {
          const absorbed = this.player.absorb(pr.damage);
          pr.damage -= absorbed;
          this.wardImpact(this.ward, contact, absorbed);
          if (pr.damage <= 0) { this.projectileContact(pr, contact); this.removeProjectile(i); continue; }
        }
      }
      if (pr.reflected && pr.source && pr.source.state.alive && p.distanceTo(this.centre(pr.source, this.scratch)) < pr.source.spec.radius + 0.8) {
        this.projectileContact(pr, p);
        this.hitFoe(pr.source, 'blade', p.clone(), 25);
        done = true;
      }
      // A bolt that missed the disc (or punched through it) has a clear path to the caster.
      if (!pr.reflected && pr.mode !== 'fall' && near < (pr.style === 'boulder' ? 1.3 : 0.8)) { this.projectileContact(pr, p); this.damage(pr.damage, 'projectile', from, false); done = true; }
      if (pr.mode === 'fall' && pr.target && p.y <= pr.target.y + 0.2) {
        this.groundBurst(pr.target.clone(), pr.color, 0.9);
        if (pr.damage > 0 && pr.target.distanceTo(PLAYER_GROUND) < STAR_REACH) this.damage(pr.damage, 'star', p);
        done = true;
      }
      if (!done && pr.mode !== 'fall') {
        this.ray.set(from, this.scratch.copy(p).sub(from).normalize());
        const block = this.intersectEnvironment(this.ray, from.distanceTo(p));
        if (block !== null || p.y < terrainHeight(p.x, p.z) - 0.1) {
          if (block !== null) this.ray.at(block, p);
          this.projectileContact(pr, p);
          done = true;
        }
      }
      if (done && this.projectiles[i] === pr) this.removeProjectile(i);
    }
  }

  private projectileContact(pr: Projectile, point: THREE.Vector3): void {
    if (pr.style === 'bile') {
      this.fx.mist?.burst(point, 8, {speed:1.8, size:.19, sizeEnd:.12, alpha:.55, ttl:.35, gravity:6, color:pr.color, style:'mist'});
    } else if (pr.style === 'venom') {
      this.fx.mist?.burst(point, 5, {speed:1, size:.14, sizeEnd:.05, alpha:.65, ttl:.23, gravity:4, color:pr.color, style:'mist'});
    } else {
      this.fx.particles?.burst(point, 12, {speed:2.2, color:pr.color, size:.07, ttl:.45, gravity:4, drag:1.2, style:'spark'});
    }
    if (pr.style === 'bile' || pr.style === 'venom' || pr.style === 'ember') {
      this.fx.events?.emit({type:'projectile-contact', style:pr.style, position:point.clone(), pan:this.pan(point)});
    }
  }

  private removeProjectile(i: number): void {
    const pr = this.projectiles[i];
    if (!pr) return;
    pr.group.removeFromParent();
    pr.trail?.dispose();
    this.projectiles.splice(i, 1);
  }

  private clearProjectiles(): void { while (this.projectiles.length) this.removeProjectile(this.projectiles.length - 1); }

  /* ─────────────────────────────── ground hazards ─────────────────────────────── */

  private mark(at: THREE.Vector3, radius: number, life: number, color: THREE.Color): void {
    const mesh = warningArc(color);
    this.group.add(mesh);
    this.hazards.push({ kind: 'star-mark', object: mesh, age: 0, life, origin: at, dir: new THREE.Vector3(), reach: radius, speed: 0, damage: 0, hit: true, color, source: null });
  }

  private shockwave(a: Actor, damage: number, speed: number, color: THREE.Color, toll: boolean): void {
    const at = a.figure.group.position.clone();
    const surface: WaveSurface = toll ? 'toll' : a.kind === 'stag' ? 'frost' : a.kind === 'grael' ? 'roots' : a.kind === 'king' ? 'shadow' : 'loam';
    const mesh = waveFront(surface);
    advanceWave(mesh,at,0.06,surface);
    this.group.add(mesh);
    const reach = Math.hypot(this.camera.position.x - at.x, this.camera.position.z - at.z) + 4;
    this.hazards.push({ kind: 'shockwave', surface, object: mesh, age: 0, life: reach / speed, origin: at, dir: new THREE.Vector3(), reach, speed, damage, hit: false, color, source: a });
    if (surface === 'loam' || surface === 'roots') this.groundBurst(at, color, 1.2);
    if (toll) this.fx.events?.emit({ type: 'toll', position: at });
  }

  private spikes(a: Actor, damage: number, color: THREE.Color): void {
    const from = a.figure.group.position.clone();
    const to = a.spikeTarget ?? PLAYER_GROUND;
    a.spikeTarget = undefined;
    const dir = to.clone().sub(from).setY(0);
    const reach = dir.length();
    dir.normalize();
    const holder = new THREE.Group();
    const dark = a.kind === 'king';
    const style = dark ? 'hand' : 'root';
    let geometry = this.growthModels.get(style);
    if (!geometry) {
      geometry = groundGrowth(dark);
      this.growthModels.set(style, geometry);
    }
    const material = new THREE.MeshStandardMaterial({
      vertexColors:true, roughness:1,
    });
    material.userData.paintedRim = dark ? .088 : .047;
    material.userData.livingWood = !dark;
    const spikes: THREE.Mesh[] = [];
    const count = Math.max(1, Math.ceil(reach / 1.1));
    for (let i = 0; i < count; i++) {
      const s = new THREE.Mesh(geometry, material);
      const along = (i + 1) * reach / count;
      const lateral = (i%2 ? -1 : 1) * (.29 + Math.random()*.14);
      const at = from.clone().addScaledVector(dir,along);
      at.x += dir.z*lateral;
      at.z -= dir.x*lateral;
      at.y = earthHeight(at.x,at.z);
      // Leave the caster room to see the next tell as the last crook
      // comes up beside their knees, inside the near camera.
      const size = (.95+Math.random()*.25) * (.75+.25*THREE.MathUtils.smoothstep(reach-along,0,1.85));
      s.scale.set((i%2 ? 1 : -1)*size,size,size);
      s.rotation.order = 'YXZ';
      s.rotation.y = Math.atan2(dir.x,dir.z) - lateral*.92 + (Math.random()-.5)*.26;
      s.position.copy(at);
      s.userData.base = at.y;
      s.userData.along = along;
      s.visible = false;
      holder.add(s);
      spikes.push(s);
    }
    const soil = brokenEarth(spikes,dark);
    holder.add(soil);
    this.group.add(DRAWN_LOOK ? drawn(holder) : holder);
    this.hazards.push({ kind: 'spikes', object: holder, age: 0, life: reach / 11 + 1.4, origin: from, dir, reach, speed: 11, damage, hit: false, color, spikes, soil, source: a });
  }

  private queueDamage(delay: number, damage: number, origin: THREE.Vector3): void {
    this.hazards.push({ kind: 'gust', object: new THREE.Object3D(), age: 0, life: delay, origin: origin.clone(), dir: new THREE.Vector3(), reach: 0, speed: 0, damage, hit: false, color: new THREE.Color(), source: null });
  }

  private groundBurst(at: THREE.Vector3, color: THREE.Color, force: number): void {
    const ground = at.clone().setY(earthHeight(at.x, at.z) + 0.1);
    this.fx.mist?.burst(ground, Math.round(10 * force), { speed: 2.4 * force, direction: UP, spread: 2.4, color: new THREE.Color('#5d5448'), size: 1.2 * force, sizeEnd: 2.6 * force, alpha: 0.35, ttl: 1.2, drag: 1.8, style: 'mist' });
    this.fx.particles?.burst(ground, Math.round(18 * force), { speed: 4 * force, direction: UP, spread: 1.4, color: new THREE.Color('#8a7a64'), size: 0.06, ttl: 0.8, gravity: 9, drag: 0.6, style: 'spark' });
    this.fx.particles?.burst(ground, Math.round(10 * force), { speed: 2 * force, color, size: 0.12, sizeEnd: 0.01, ttl: 0.6, drag: 2, style: 'glow' });
    this.fx.events?.emit({ type: 'quake', position: ground, amount: force });
  }

  private updateHazards(dt: number): void {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (!h) continue;
      h.age += dt;
      const t = h.age / h.life;
      if (h.kind === 'telegraph') {
        // A slow, stagger or frost interrupt changes the time left to the blow.
        if (!this.active || h.source?.state.pose !== 'windup' || h.source.fleeing) {
          this.disposeHazard(h);
          this.hazards.splice(i, 1);
          continue;
        }
        const progress = h.source.state.progress;
        const path = h.object as Warning;
        const { uniforms } = path.material;
        const from = h.source.figure.group.position;
        const to = h.source.state.attack.type === 'spikes' ? h.source.spikeTarget ?? PLAYER_GROUND : chargeEnd(h.source, this.scratch);
        if (Math.hypot(h.origin.x-from.x,h.origin.z-from.z) > .005 ||
            Math.hypot(h.origin.x+h.dir.x-to.x,h.origin.z+h.dir.z-to.z) > .005) {
          tracePath(path,from,to);
          h.origin.copy(from);
          h.dir.subVectors(to,from);
        }
        uniforms.uAlpha.value = THREE.MathUtils.smoothstep(progress, 0, .26) * (.5 + .33*progress);
        uniforms.uProgress.value = progress;
        continue;
      } else if (h.kind === 'gust') {
        if (!h.hit && t >= 1) { h.hit = true; this.damage(h.damage, 'gust', h.origin); }
      } else if (h.kind === 'star-mark') {
        const alpha = Math.min(1, t * 2) * .9 * (.78 + .22 * Math.sin(h.age * 18));
        traceArc(h.object as Warning, h.origin, h.reach * (1.4 - Math.min(1,t) * .4), t, alpha);
      } else if (h.kind === 'shockwave') {
        const radius = h.age * h.speed;
        const front = h.object as THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>;
        advanceWave(front, h.origin, radius, h.surface!);
        front.material.opacity = .88 * (1 - THREE.MathUtils.smoothstep(t,.82,1));
        const d = Math.hypot(this.camera.position.x - h.origin.x, this.camera.position.z - h.origin.z);
        if (Math.random() < dt * 40) {
          const a = Math.random() * Math.PI * 2;
          const q = h.origin.clone().add(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
          q.y = earthHeight(q.x, q.z) + 0.1;
          if (h.surface === 'frost') {
            this.fx.particles?.burst(q,3,{speed:1.1,direction:UP,spread:1.6,color:h.color,size:.07,sizeEnd:.015,ttl:.7,gravity:1.7,style:'spark'});
          } else if (h.surface !== 'toll') {
            const shade = h.surface === 'shadow' ? '#352c45' : '#60523e';
            this.fx.mist?.emit({x:q.x,y:q.y,z:q.z,vx:Math.cos(a)*2,vy:.8,vz:Math.sin(a)*2,color:new THREE.Color(shade),size:.7,sizeEnd:1.6,alpha:.3,ttl:.9,drag:2,style:'mist'});
          }
        }
        if (!h.hit && radius >= d) { h.hit = true; this.damage(h.damage, 'shockwave', h.origin); }
      } else if (h.kind === 'spikes') {
        const front = h.age * h.speed;
        const retract = THREE.MathUtils.smoothstep(h.age, h.life-.62, h.life);
        h.soil!.material.uniforms.uFront.value = front;
        h.soil!.material.uniforms.uSink.value = retract;
        const shoots = h.spikes!;
        const hand = h.source?.kind === 'king';
        for (let j=0; j<shoots.length; j++) {
          const s = shoots[j], phase = front - s.userData.along;
          liftGrowth(s, phase, retract, hand);
          // Answer the release at the middle of a long rake, then at the
          // player's feet. Cross the mark once even on a slow frame.
          const near = j === shoots.length-1;
          if (s.visible && phase >= 0 && phase < h.speed*dt && (near || (shoots.length>=5 && j===Math.floor(shoots.length*.45)))) {
            this.fx.events?.emit({type:'earth-break',growth:hand?'hand':'root',near,
              pan:near ? 0 : this.pan(s.position)});
          }
        }
        if (!h.hit) {
          const x = this.camera.position.x-h.origin.x, z = this.camera.position.z-h.origin.z;
          const along = x*h.dir.x+z*h.dir.z, across = x*h.dir.z-z*h.dir.x;
          if (along >= -.45 && along <= h.reach+.65 && Math.abs(across) <= SPIKE_HALF_WIDTH &&
              front >= along && front-h.speed*dt < along+.45) {
            h.hit = true;
            this.damage(h.damage,'spikes',h.origin);
          }
        }
      }
      if (h.age >= h.life + (h.kind === 'spikes' ? 0 : 0.05)) {
        this.disposeHazard(h);
        this.hazards.splice(i, 1);
      }
    }
  }

  private clearHazards(): void {
    for (const hazard of this.hazards) this.disposeHazard(hazard);
    this.hazards.length = 0;
  }

  private disposeHazard(hazard: Hazard): void {
    hazard.object.removeFromParent();
    // All the shoots in a wave share their material and their two posed targets.
    const materials = new Set<THREE.Material>();
    hazard.object.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      if (object.geometry !== this.growthModels.get('hand') && object.geometry !== this.growthModels.get('root')) object.geometry.dispose();
      materials.add(object.material);
    });
    for (const material of materials) material.dispose();
  }

  /* ─────────────────────────────── presentation helpers ─────────────────────────────── */

  private sortDepth(): void {
    this.depthOrder.length = 0;
    for (const a of this.actors) this.depthOrder.push({ figure: a.figure.mesh, distance: a.figure.group.position.distanceToSquared(this.camera.position) });
    for (const figure of this.summons.figures()) this.depthOrder.push({ figure, distance: figure.getWorldPosition(this.scratch).distanceToSquared(this.camera.position) });
    this.depthOrder.sort((x, y) => y.distance - x.distance);
    this.depthOrder.forEach((entry, i) => { entry.figure.renderOrder = -200 + i; });
  }

  private updateIndicators(dt: number, paused: boolean, reducedMotion: boolean): void {
    const enemies = this.actors.filter(a => !a.boss && (this.mode !== 'boss-intro' || a.kind !== 'egg')).map(a => {
      const head = a.kind === 'goblin' ? a.figure.bones.head : undefined;
      const face = a.figure.bones.head?.getWorldPosition(new THREE.Vector3());
      // Both goblin sculpts put the crown 21 cm above the head pivot. The
      // joint carries it forward as he cranes his neck or ducks to strike.
      const crown = head
        ? head.localToWorld(new THREE.Vector3(0, .21, .04))
        : a.figure.group.position.clone();
      if (a.kind === 'wraith' && face) {
        // The raised hood and the drifting neck both clear the nominal
        // standing height at the top of a cast. Follow the same motion.
        crown.copy(face);
        crown.y += .54 * a.figure.group.scale.y;
      } else if (a.kind === 'hollow' && face) {
        // From below, the tips pass above the screen. Set the name in
        // the open space between the tines as the skull descends.
        crown.copy(face);
        const room = THREE.MathUtils.smoothstep(crown.distanceTo(this.camera.position), 4.2, 8);
        crown.y += (.35 + room * 1.15) * a.figure.group.scale.y;
      } else if (!head) crown.y += a.spec.height * a.figure.group.scale.y + (a.spec.hover ? a.altitude : 0) + .16;
      return { id: a.id, crown, face, elder: a.elder, name: a.elder ? `Elder ${a.spec.name.replace(/^The /, '')}` : a.spec.name,
        radius: a.spec.radius * a.figure.group.scale.x, covered: !a.inClear,
        health: a.state.health, maximum: a.state.maxHealth, state: a.state.pose, progress: a.state.progress };
    });
    this.indicators.update(dt, this.camera, enemies, paused, reducedMotion);
  }

  private pan(position: THREE.Vector3): number { return THREE.MathUtils.clamp(this.scratch.copy(position).project(this.camera).x, -1, 1); }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.summons.dispose();
    this.indicators.dispose();
    for (const model of this.projectileModels.values()) disposeGroup(model);
    this.projectileModels.clear();
    for (const geometry of this.growthModels.values()) geometry.dispose();
    for (const m of this.shared) m.dispose();
    this.scene.remove(this.group);
  }
}

/** Kept for callers that only need the attack's type. */
export type { AttackSpec };

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
