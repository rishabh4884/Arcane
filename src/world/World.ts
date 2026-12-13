import { soilSurface } from './woodlandLayout.ts';
import { MOON_DIRECTION } from './Atmosphere.ts';
import * as THREE from 'three';
import { drawPower } from '../spells/draw.ts';
import type { SpellDef } from '../config/spells.ts';
import type { HandSide } from '../tracking/types.ts';
import { ScreenFX } from '../ui/ScreenFX.ts';
import { Encounter, type Foe } from './Encounter.ts';
import { createArrowMesh, createSpellAnimation, disposeArrowGeometry, type SpellAnimation } from './effects.ts';
import { fracture } from './fx/fracture.ts';
import { prepareMeteorStone } from './fx/crystalMeteor.ts';
import { ForestSecret } from './fx/forestSecrets.ts';
import { GameEvents } from './events.ts';
import { ParticleSystem } from './particles.ts';
import { PostFX } from './PostFX.ts';
import { AUTHORED_WORLD, ForestEnvironment, PAINTED_WORLD } from './ForestEnvironment.ts';
import { DRAWN_LOOK } from './authored.ts';
import { WOODLAND_MODELS } from './Woodland.ts';
import { INK } from './render/InkPaint.ts';
import { tagSpellLight } from './render/CelLightPass.ts';
import { preloadModels } from './render/models.ts';
import { QualityGovernor, ladderFor, rungFor, startingRung, type GraphicsMode, type QualityLevel } from './Quality.ts';
import { GpuTimer } from './render/GpuTimer.ts';
import { loadJSON, saveJSON } from '../storage.ts';
import { CasterView, worldInputBlocked } from './CasterView.ts';
import { SPELL_RANGE, chooseRayTarget, screenPointAtDepth, terrainHeight } from './spatial.ts';
import { disposeGroup, type ScreenFeedback } from './vfx.ts';
import { gladeLights,hearth,SPELL_LIGHT_COUNT } from './LanternLighting.ts';
import { moonShadowWash } from './render/MoonShadow.ts';
import type { CameraKey } from '../cutscene/Cutscene.ts';
import { ArrivalSightline } from './arrivalSightline.ts';
import { nearbyScenery, sceneryDistance } from '../cutscene/scenerySightline.ts';
import { fieldStage } from '../cutscene/fieldStage.ts';
import { trailPlants } from './trailPlants.ts';
import { checkpointProgress, encounterMatrix, landmarkMatrix, trailFrame, trailTread } from './journeyFrame.ts';
import { LEVELS, chapterOf, type LevelDef, type Mood } from '../game/campaign.ts';
import type { EncounterSnapshot } from './Encounter.ts';
import { lerpMood, MOODS, moodState, type MoodState } from './moods.ts';
import { namedRegion, regionFor, Regions, INK_LIGHT, paintedAir } from './regions.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import type { ParticleSystem as Particles } from './particles.ts';
import { DESIGNS } from './characters/index.ts';
import { prepareBodies } from './rig/bakery.ts';
import { publishPaintedLights, spellFlashLevel, type PaintedLight } from './SpellLight.ts';
import { Character } from './rig/Character.ts';
import { emberContact } from './rig/emberBrand.ts';
import type { SnareCatch } from '../spells/snare.ts';
import { stormFeedback } from '../spells/stormFeedback.ts';
import { Furrows, FURROW_KEY } from './furrows.ts';
import { FurrowView } from './fx/furrowView.ts';
import { wakeWind } from './fx/wakeWind.ts';
import { CursorGlide } from './cursorGlide.ts';
import { SPELLS } from '../config/spells.ts';

/**
 * The moon behind the wood casts every creature's shadow long across the ground toward the caster.
 * A shadow-only light (it adds no light of its own) renders a map of the figures, and a catcher
 * following the terrain just above the soil shows the shadow and nothing else.
 */
function createMoonShadows(): THREE.Object3D[] {
  const target = new THREE.Object3D();
  target.position.set(0, 0, -10);
  // In the authored world the moon is the real key light behind the treeline; the painted world kept
  // it as a shadow-only light over a catcher.
  const moon = new THREE.DirectionalLight('#c3d6e6', AUTHORED_WORLD ? 2.4 : 0);
  moon.position.copy(target.position).addScaledVector(MOON_DIRECTION, 60);
  moon.target = target;
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const cam = moon.shadow.camera as THREE.OrthographicCamera;
  cam.left = -40; cam.right = 40; cam.top = 40; cam.bottom = -40; cam.near = 5; cam.far = 140;
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.03;
  moon.shadow.radius = 4;
  const cols = 168, rows = 168;
  const geometry = new THREE.PlaneGeometry(cols, rows, cols, rows).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, (PAINTED_WORLD?soilSurface:terrainHeight)(p.getX(i),p.getZ(i))+.012);
  geometry.computeVertexNormals();
  const catcher = new THREE.Mesh(geometry, moonShadowWash());
  catcher.receiveShadow = true;
  catcher.renderOrder = 1;
  catcher.name = 'Moon shadow catcher';
  return AUTHORED_WORLD ? [target, moon] : [target, moon, catcher];
}

/** What a cutscene may use while it holds the camera. */
export interface Stage {
  keep?(group:THREE.Group,dispose:()=>void):void;
  fall?: import('../cutscene/FallenPerformance.ts').FallenPerformance;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  particles: Pick<Particles,'emit'|'burst'>;
  mist: Pick<Particles,'emit'|'burst'>;
  field?: {
    ground(x:number,z:number):number;
    worldY?(stageY:number):number;
    landmark?(name:string):THREE.Vector3|undefined;
    aim?(eye:THREE.Vector3,look:THREE.Vector3):void;
    begin():void;finish():void;dispose():void;
  };
  light(position: THREE.Vector3, color: THREE.Color, intensity: number, duration: number, distance?: number): void;
  illuminate(slot: number, position: THREE.Vector3, color: THREE.Color, level: number, radius: number): void;
  shake(amount: number): void;
  flash(color: string, strength: number): void;
  setMood(mood: Mood, seconds?: number): void;
}

interface Wisp {
  side: HandSide;
  /** A deliberately quiet aim marker, one per detected hand. */
  marker: THREE.Group;
  opacity: number;
  color: THREE.Color;
  ring: THREE.ShaderMaterial;
  /** Seconds this marker stays hidden (the hand is the bow's drawing hand). */
  hiddenFor: number;
  cursor: { x: number; y: number } | null;
  charge: number;
  chargeColor: THREE.Color;
  /** Resting colour; the left wisp is a touch cooler so the two hands read apart. */
  baseTint: THREE.Color;
  target: THREE.Vector3;
  /** Carries the marker on between tracking results (see CursorGlide). */
  glide: CursorGlide;
}

interface StuckArrow {
  root: THREE.Group;
  fades: Array<{ material: THREE.Material; base: number }>;
  owner: Foe | null;
  age: number;
  life: number;
}

interface PooledLight { light: THREE.PointLight; paint: PaintedLight; age: number; duration: number; peak: number }

const CURSOR_DEPTH = 7;
const GRAPHICS_KEY = 'arcane.graphics.v1';
const DEVICE_QUALITY_KEY = 'arcane.quality.v1';
const GRAPHICS_MODES: readonly GraphicsMode[] = ['auto', 'high', 'balanced', 'low'];
const SIDES: HandSide[] = ['left', 'right'];
const LEFT_TINT = '#b9dcff';
const RIGHT_TINT = '#d9ccff';
const ASH_TINT = new THREE.Color('#777872');
const LIGHT_POOL = 3;
const MAX_STUCK_ARROWS = 24;
const MARKER_OPACITY = 1;

/** A stationary gesture-controlled clearing with living scenery and approaching spirits. */
export class World {
  /** Presentation hooks: audio and UI listen here. */
  readonly events = new GameEvents();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(64, 1, 0.15, 240);
  private readonly environment: ForestEnvironment;
  private readonly controls: CasterView;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** The screen's own density, and the quality ladder it allows (see Quality.ts). */
  private readonly deviceRatio = window.devicePixelRatio || 1;
  private readonly ladder = customLevel() ?? ladderFor(this.deviceRatio);
  private readonly governor: QualityGovernor;
  private readonly gpuTimer: GpuTimer;
  private graphics: GraphicsMode = 'auto';
  /** Identifies this device and screen for the remembered quality level. */
  private deviceKey = '';
  private savedRung = -1;
  private qualityCheck = 0;
  /** Smoothed frames per second, for the debug view. */
  private fpsAverage = 60;
  /** True while the loading screen compiles and builds: those frames say nothing about play. */
  private warming = false;
  private readonly moonKey:THREE.DirectionalLight;
  private moonCatcher: THREE.Object3D | null = null;
  private readonly postAllowed = new URLSearchParams(window.location.search).get('post') !== '0';
  private readonly particles: ParticleSystem;
  private readonly mist: ParticleSystem;
  private campaignSoil = new Furrows(loadJSON(FURROW_KEY));
  private soil = this.campaignSoil;
  private readonly scarView: FurrowView;
  private soilEpoch = 0;
  private savedSoilRevision = 0;
  private saveSoilAfter = 0;
  private readonly flushSoil = () => {
    if (this.campaignSoil.revision === this.savedSoilRevision) return;
    saveJSON(FURROW_KEY, this.campaignSoil.snapshot());
    this.savedSoilRevision = this.campaignSoil.revision;
  };
  private readonly hiddenSoil = () => { if (document.hidden) this.flushSoil(); };
  private readonly post: PostFX;
  private readonly screenFx: ScreenFX;
  private readonly feedback: ScreenFeedback;
  private readonly lights: PooledLight[] = [];
  private readonly wisps: Record<HandSide, Wisp>;
  private readonly spellAnimations: SpellAnimation[] = [];
  private readonly stuckArrows: StuckArrow[] = [];
  private readonly worldLights = Array.from({ length: SPELL_LIGHT_COUNT }, () => ({ position: new THREE.Vector3(), color: new THREE.Color(), level: 0, radius: 10 }));
  private readonly paintSources: PaintedLight[] = [...this.worldLights];
  private readonly container: HTMLElement;
  private readonly clock = new THREE.Clock();
  private readonly scratch = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly glidePoint = { x: 0, y: 0 };
  private readonly basePosition = new THREE.Vector3();
  private readonly baseQuaternion = new THREE.Quaternion();
  private readonly shakeEuler = new THREE.Euler();
  private readonly paintGrade = { tint: new THREE.Vector3(1, 1, 1), lift: new THREE.Vector3() };
  private readonly shakeQuaternion = new THREE.Quaternion();

  private idleTime = 0;
  private trauma = 0;
  private groundKickAge = 1;
  private groundKick = 0;
  private raf = 0;
  private running = false;
  private disposed = false;
  private readonly encounter: Encounter;
  /** The place the wood has become around the caster. */
  private readonly regions: Regions;
  /**
   * The hush: every so often the whole wood holds its breath. Wind, grass, fog and fireflies run
   * down almost to nothing, the crickets stop, every spirit freezes and stares, and the frame dims.
   * 0 = the wood moving, 1 = utterly still.
   */
  private hush = 0;
  private breath = 0;
  private hushClock = 0;
  private hushAt = 28 + Math.random() * 14;
  private hushEnds = -1;
  /** A cutscene holds the camera. */
  cinematic: Stage | null = null;
  /** The menu: the camera drifts slowly through the wood. */
  private ambient = false;
  private ambientTime = 0;
  private readonly moodFrom: MoodState = moodState(MOODS.edge);
  private readonly moodTo: MoodState = moodState(MOODS.edge);
  private readonly moodNow: MoodState = moodState(MOODS.edge);
  private readonly inkUniforms = [INK.uLitColor, INK.uMidColor, INK.uShadeColor, INK.uRimColor, FIGURE_LIGHT.uAir];
  private readonly inkFrom = this.inkUniforms.map((u) => u.value.clone());
  private readonly inkTo = this.inkUniforms.map((u) => u.value.clone());
  private daylightFrom = 0;
  private daylightTo = 0;
  private moodT = 1;
  private moodSeconds = 1;
  private darkLevel = 0;
  /** Seconds of hit-stop left: time nearly halts for a beat when a heavy blow lands. */
  private hitStop = 0;
  private wardHand?: HandSide;
  private readonly guideRay = new THREE.Ray();
  /** Each spell's floating name, drawn once (a blurred canvas and a 1 MB upload) and reused. */
  /** Shader programs already held for the life of the game (see pinPrograms). */
  private readonly pinned = new WeakSet<object>();
  private pinnedCount = 0;
  /** One material per custom shader, kept so three.js keeps that shader's id (see pinPrograms). */
  private readonly keptMaterials: THREE.Material[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    // The canvas's own multisampling is wasted when the post stack draws the frame (it anti-aliases
    // with SMAA and the canvas only receives a full-screen quad); it stays for `?post=0`.
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.postAllowed, powerPreference: 'high-performance' });
    this.gpuTimer = new GpuTimer(this.renderer.getContext());
    this.graphics = readGraphicsMode();
    this.deviceKey = deviceKey(this.renderer);
    this.savedRung = loadJSON<Record<string, number>>(DEVICE_QUALITY_KEY)?.[this.deviceKey] ?? -1;
    const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
    const auto = this.savedRung >= 0 ? this.savedRung : startingRung(this.ladder, phone);
    this.governor = new QualityGovernor(this.ladder, rungFor(this.graphics, this.ladder, auto), this.graphics !== 'auto');
    // `?rung=N` holds one rung of the ladder (benchmarks and comparisons).
    const forcedRung = new URLSearchParams(window.location.search).get('rung');
    if (forcedRung !== null && Number.isFinite(Number(forcedRung))) { this.governor.set(Number(forcedRung)); this.governor.fixed = true; }
    const pixelRatio = this.governor.level.ratio;
    this.renderer.setPixelRatio(pixelRatio);
    // Checking every compiled shader for errors forces each compile to finish synchronously (and
    // stalls the frame on browsers with slow shader compilers). Development keeps the checks.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.setClearColor('#83bdb5');
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // The illustrated world is authored untonemapped; the post grade rolls off only the highlights.
    this.renderer.toneMapping = THREE.NoToneMapping;
    // Scene shadows are painted into the artwork; no mesh casts a real-time shadow.
    // Real-time shadows only for what moves: creatures cast onto a catcher laid over the ground.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.screenFx = new ScreenFX(container);
    this.feedback = this.screenFx.feedback((amount) => this.shake(amount));
    this.feedback.storm = (position, color) => {
      const shock = stormFeedback(position.distanceTo(this.camera.position));
      const { x, y } = this.scratch.copy(position).project(this.camera);
      this.shake(shock.shake);
      this.screenFx.storm(THREE.MathUtils.clamp(50 + x * 50, 0, 100), THREE.MathUtils.clamp(50 - y * 50, 0, 100), color, shock);
    };
    this.environment = new ForestEnvironment(this.scene,this.renderer);
    this.controls = new CasterView(this.camera, this.renderer.domElement);

    this.particles = new ParticleSystem(5000, pixelRatio);
    this.mist = new ParticleSystem(1500, pixelRatio, THREE.NormalBlending);
    this.scarView = new FurrowView(this.particles, this.mist);
    this.scarView.group.visible = false;
    this.scene.add(this.scarView.group);
    window.addEventListener('pagehide', this.flushSoil);
    document.addEventListener('visibilitychange', this.hiddenSoil);
    this.scene.add(this.particles.points, this.mist.points);
    const moon = createMoonShadows();
    this.moonKey=moon.find((o):o is THREE.DirectionalLight=>o instanceof THREE.DirectionalLight)!;
    this.moonCatcher = moon.find((o) => o.name === 'Moon shadow catcher') ?? null;
    this.scene.add(...moon);
    this.regions = new Regions(this.environment, this.particles, this.mist);
    this.understory=trailPlants(this.environment.time,this.environment.sward);
    this.scene.add(this.regions.group,this.tread,this.understory);
    // A fixed pool of spell lights: adding or removing lights would recompile every lit shader.
    for (let i = 0; i < LIGHT_POOL; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 10, 2);
      this.scene.add(light);
      const paint = { position: light.position, color: light.color, level: 0, radius: 10 };
      this.lights.push({ light, paint, age: 1, duration: 1, peak: 0 });
      this.paintSources.push(paint);
    }

    this.arrivals=new ArrivalSightline(this.camera,()=>this.solidScenery(),this.environment.obstacles,(ray,range)=>this.environment.intersect(ray,range));
    this.encounter = new Encounter(this.scene, this.camera, this.environment.obstacles,
      (ray, range) => this.environment.intersect(ray, range),
      { particles: this.particles, mist: this.mist, events: this.events },this.arrivals);
    this.renderer.domElement.dataset.world = 'ready';
    // The near frame rides with the eye.
    this.scene.add(this.camera);

    const params = new URLSearchParams(window.location.search);
    this.post = new PostFX(this.renderer, this.scene, this.camera, params.get('post') !== '0', AUTHORED_WORLD || PAINTED_WORLD, DRAWN_LOOK);
    INK.uPaintedAir.value = PAINTED_WORLD ? 1 : 0;
    this.applyQuality();

    this.wisps = {
      left: this.makeWisp('left'),
      right: this.makeWisp('right'),
    };

    this.events.on((event) => {
      if(event.type==='boss-memory' && event.scene==='herald-memory') this.watchSilent=true;
      if (event.type === 'player-hurt') {
        this.screenFx.hurt(Math.min(1, event.amount / 25));
        this.shake(0.45);
      } else if (event.type === 'player-blocked') {
        this.screenFx.edge('#c6d9ff', 0.35);
        this.shake(0.18);
      } else if (event.type === 'blackthorn' && event.kick > 0 && !this.reducedMotion.matches) {
        this.groundKickAge = 0;
        this.groundKick = event.kick;
        this.shake(0.34 * event.kick);
      } else if (event.type === 'ward-impact') {
        const force = Math.min(1, event.absorbed / 25);
        this.hitStop = Math.max(this.hitStop, 0.035 + 0.035 * force);
        this.shake(0.10 + 0.17 * force);
        this.flashLight(event.position, new THREE.Color('#e8c789'), 6, 0.2, 6);
      } else if ((event.type === 'projectile' || event.type === 'projectile-contact') && event.style === 'ember') {
        this.flashLight(event.position, new THREE.Color('#ffab59'), event.type === 'projectile' ? 4 : 6, 0.3, 4.5);
      } else if (event.type === 'ice-contact') {
        const heavy = event.beat === 'shatter' || event.arrested;
        this.hitStop = Math.max(this.hitStop, heavy ? 0.085 : 0.04);
        this.shake(heavy ? 0.22 : 0.10);
        if (event.beat === 'shatter') this.particles.burst(event.position, 32, { speed: 5.4, color: new THREE.Color('#d2eced'), size: 0.11, ttl: 0.55, gravity: 9, style: 'spark' });
      } else if (event.type === 'enemy-hit' && ((event.amount ?? 0) >= 45 || event.critical)) {
        this.hitStop = Math.max(this.hitStop, event.critical ? 0.07 : 0.05);
        if (event.effect !== 'lightning') this.shake(event.critical ? 0.12 : 0.08);
      } else if (event.type === 'enemy-death') {
        if(event.boss && this.roadLevel) this.fallen=event.position.clone();
        this.hitStop = Math.max(this.hitStop, event.boss ? 0.35 : 0.06);
        if(!(event.boss && this.roadLevel?.after))this.releaseSpirit(event.position, event.height);
      } else if (event.type === 'screech' && event.source === 'widow') {
        // Her cry is felt as much as heard: the view shudders and blanches at the edges.
        this.screenFx.edge('#d8434f', 0.18 * event.strength);
        this.shake(0.35 * event.strength);
      } else if (event.type === 'boss-dialogue' && event.tense && !this.reducedMotion.matches) {
        this.shake(0.075);
      } else if (event.type === 'egg-break') {
        this.screenFx.edge('#d8434f', 0.2 + event.anger * 0.3);
        this.shake(0.2 + event.anger * 0.3);
      } else if (event.type === 'wave-clear' && !this.encounter.currentLevel?.trial) {
        const hop = (event.index + (this.encounter.currentLevel?.id ?? 0)) % 3 === 0;
        this.controls.advance(0, hop ? 2.05 : 2.65, hop);
        this.roadGoal=Math.min(this.roadEnd,this.roadGoal+0.17/(LEVELS.length-1));
      } else if (event.type === 'encounter' && event.mode === 'active') {
        this.clearStuckArrows();
      }
    });

    window.addEventListener('resize', this.resize);
    this.resize();
  }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.clock.start();
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const elapsed = this.clock.getDelta();
      this.steerQuality(elapsed);
      // Bounded substeps preserve seconds of gameplay at variable render rates.
      // Hit-stop slows the world, not the render: the camera and its breath keep moving.
      const slow = this.hitStop > 0 ? 0.12 : 1;
      this.hitStop = Math.max(0, this.hitStop - elapsed);
      const time = Math.min(elapsed, 0.15) * slow;
      const steps = Math.max(1, Math.ceil(time / 0.05));
      for (let i = 0; i < steps; i++) this.frame(time / steps, i === steps - 1, Math.min(elapsed, 0.15));
    };
    loop();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pagehide', this.flushSoil);
    document.removeEventListener('visibilitychange', this.hiddenSoil);
    this.flushSoil(); this.scarView.dispose(); this.soilEpoch++;
    wakeWind.value.set(0,0,0,0);
    this.secrets.forEach(s => s.dispose());
    this.meteorStone?.dispose();
    this.regions.clear();
    for(const chapter of this.chapterScenery.values()) chapter.clear();
    for(const landmark of this.landmarks.values()) landmark.clear();
    disposeGroup(this.understory);
    this.tread.geometry.dispose(); this.tread.material.dispose();
    this.controls.dispose();
    this.remains?.dispose();
    this.encounter.dispose();
    this.environment.dispose();
    for (const side of SIDES) {
      this.wisps[side].marker.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
      this.wisps[side].ring.dispose();
      this.scene.remove(this.wisps[side].marker);
    }
    this.clearStuckArrows();
    this.particles.dispose();
    this.mist.dispose();
    for (const pooled of this.lights) pooled.light.dispose();
    for (const animation of this.spellAnimations) {
      this.scene.remove(animation.group);
      animation.dispose();
    }
    this.spellAnimations.length = 0;
    disposeArrowGeometry();
    this.post.dispose();
    this.gpuTimer.dispose();
    this.screenFx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Palm positions on screen (0..1). Missing sides fade out in place so the marker never jumps. */
  setCursors(cursors: Partial<Record<HandSide, { x: number; y: number } | null>>): void {
    const now = performance.now();
    for (const side of SIDES) {
      this.wisps[side].cursor = cursors[side] ?? null;
      this.wisps[side].glide.push(cursors[side] ?? null, now);
    }
  }

  /** Sample on the tracking clock; the encounter advances the actual bodies on its own clock. */
  guideSpells(frost: { side: HandSide; progress: number } | undefined, palms: readonly HandSide[]): void {
    const player = this.encounter.player;
    if (!frost && !(this.wardHand && player.shield > 0)) return;
    if (!this.encounter.active || !player.alive || this.cinematic || worldInputBlocked()) return;
    if (this.wardHand && player.shield > 0 && palms.includes(this.wardHand)) this.encounter.aimWard(this.handRay(this.wardHand));
    if (frost && player.cooldowns.frost <= 0 && this.wisps[frost.side].cursor) {
      this.encounter.gatherFrost(this.handRay(frost.side), frost.progress);
    }
  }

  private handRay(side: HandSide): THREE.Ray {
    return this.guideRay.set(this.camera.position, this.castOrigin(side).sub(this.camera.position).normalize());
  }

  /**
   * Hide one hand's marker while both hands make a single spell (the bow's drawing hand): the
   * aiming hand keeps its marker, so there is exactly one cursor for one spell.
   */
  hideMarker(side: HandSide): void {
    this.wisps[side].hiddenFor = 0.35;
  }

  /** 0..1 build-up while a hand shape is being held; tints the matching marker. */
  setCharge(progress: number, color?: string, side?: HandSide | 'both'): void {
    for (const s of SIDES) this.wisps[s].charge = 0;
    const targets: HandSide[] = side === 'left' || side === 'right' ? [side] : SIDES;
    for (const s of targets) {
      this.wisps[s].charge = progress;
      if (color) this.wisps[s].chargeColor.set(color);
    }
  }

  /** Charge each hand separately (one or two tracked hands can hold different signs at once). */
  setCharges(charges: Partial<Record<HandSide, { progress: number; color?: string } | null>>): void {
    for (const s of SIDES) {
      const c = charges[s];
      this.wisps[s].charge = c?.progress ?? 0;
      if (c?.color) this.wisps[s].chargeColor.set(c.color);
    }
  }

  /* ─────────────────────────────── game flow ─────────────────────────────── */

  /**
   * Behind the loading screen: compile the wood's shaders and build every creature once, so the
   * first wave does not hitch while the GPU learns them.
   */
  async warmup(step: (fraction: number, label: string) => void): Promise<void> {
    this.warming = true;
    try { await this.warmupSteps(step); } finally { this.warming = false; this.governor.reset(1.5); }
  }

  private async warmupSteps(step: (fraction: number, label: string) => void): Promise<void> {
    // A frame, or a moment if the tab is in the background (where frames stop): loading must not stall.
    const frame = () => new Promise<void>((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); window.setTimeout(go, 60); });
    step(0.08, 'Painting the wood…');
    await frame();
    this.renderer.compile(this.scene, this.camera);
    // Sculpt, drape and bake every body in worker threads (or load them from the last visit).
    await prepareBodies((f, label) => step(0.1 + f * 0.5, label));
    if (AUTHORED_WORLD) {
      await preloadModels(WOODLAND_MODELS, (f) => step(0.6 + f * 0.05, 'Growing the wood…'));
      this.environment.populate();
    }
    const kinds = Object.keys(DESIGNS) as Array<keyof typeof DESIGNS>;
    const figures: Character[] = [];
    for (let i = 0; i < kinds.length; i++) {
      step(0.6 + (i / kinds.length) * 0.1, `Waking ${DESIGNS[kinds[i]].name}…`);
      const c = new Character(DESIGNS[kinds[i]]);
      c.group.position.set(0, -50, -20);
      this.scene.add(c.group);
      figures.push(c);
      await frame();
    }
    this.renderer.compile(this.scene, this.camera);
    this.pinPrograms();
    for (const c of figures) c.dispose();
    await this.rehearseSpells((f) => step(0.7 + f * 0.045, 'Rehearsing the old spells…'), frame);
    if(this.disposed)return;
    this.meteorStone ??= prepareMeteorStone();
    await frame();
    // Yield between landmarks so the loading illustration can keep drawing.
    for(const stop of LEVELS) {
      if(this.disposed) return;
      if(!this.chapterScenery.has(stop.chapter)) {
        this.prepareChapter(stop);
        await frame();
      }
    }
    for(const [i,site] of this.landmarkSites.entries()){
      if(this.disposed) return;
      step(.745+.015*(i+1)/this.landmarkSites.length,'Painting the trail…');
      this.placeTrailLandmark(site);
      await frame();
    }
  }

  /**
   * Keep every shader program the game has compiled for as long as the game runs. three.js frees a
   * program when the last material using it is disposed, and every spell and creature disposes its
   * materials when it ends, so the same spell compiled its shaders again on the next cast: a visible
   * stall each time, up to a second on browsers whose shader compiler is slow (Chrome on Windows,
   * most phones). Holding one reference to each program turns every later cast into a cache hit.
   *
   * A custom shader also needs one of its materials kept: three.js names a shader's source by an id
   * that it forgets when the last material using that source is disposed, and a new id means a new
   * program however identical the source. One kept material per shader keeps the id, and the program.
   */
  private pinPrograms(): void {
    const programs = this.renderer.info.programs;
    if (!programs || programs.length === this.pinnedCount) return;
    const fresh = new Set<object>();
    for (const program of programs) {
      if (this.pinned.has(program)) continue;
      // A safety cap: a shader generated differently on every use must not grow the cache forever.
      if (this.pinnedCount >= 600) break;
      this.pinned.add(program);
      (program as unknown as { usedTimes: number }).usedTimes++;
      this.pinnedCount++;
      fresh.add(program);
    }
    if (!fresh.size) return;
    // The programs were used this frame, so their materials are in the scene now.
    this.scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!material || !fresh.size) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (!(m as THREE.ShaderMaterial).isShaderMaterial) continue;
        const program = (this.renderer.properties.get(m) as { currentProgram?: object }).currentProgram;
        if (!program || !fresh.delete(program)) continue;
        // Its owner may dispose it as usual; three.js keeps it, and with it the shader's id.
        m.dispose = () => undefined;
        this.keptMaterials.push(m);
      }
    });
  }

  /**
   * Behind the loading screen, play every spell once, out of sight, through the whole drawing
   * pipeline (cel light included), so no spell compiles a shader the first time it is cast in a fight.
   */
  private async rehearseSpells(step: (fraction: number) => void, frame: () => Promise<void>): Promise<void> {
    const effects = [...new Set(SPELLS.map((s) => s.effect))];
    const quiet: ScreenFeedback = { flash: () => undefined, shake: () => undefined };
    this.camera.updateMatrixWorld(true);
    const origin = this.castOrigin().clone();
    const target = new THREE.Vector3();
    screenPointAtDepth(this.camera, 0.5, 0.62, 12, target);
    target.y = terrainHeight(target.x, target.z);
    const cameraTarget = target.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const lightningStart = new THREE.Vector3();
    screenPointAtDepth(this.camera, 0.5, 0.015, Math.max(0.5, -cameraTarget.z), lightningStart);
    const rehearsal: SpellAnimation[] = [];
    const extras: THREE.Object3D[] = [];
    try {
      for (const effect of effects) {
        const spell = SPELLS.find((s) => s.effect === effect)!;
        const color = new THREE.Color(spell.color);
        const animation = createSpellAnimation(effect, origin, target.clone(), color, effect === 'arrow' ? '90% draw' : 'left', {
          groundY: target.y, cameraQuaternion: this.camera.quaternion, cameraPosition: this.camera.position,
          lightningStart: effect === 'lightning' ? lightningStart : undefined,
          depth: Math.max(0.5, -cameraTarget.z), hand: 'right', fov: this.camera.fov, particles: this.particles, mist: this.mist,
          screen: quiet, light: () => undefined, illuminate: () => undefined,
        });
        this.scene.add(animation.group);
        rehearsal.push(animation);
      }
      // What a cast leaves behind: an arrow standing in its target and the spell's name.
      const { root } = createArrowMesh(new THREE.Color('#ff6f3c'));
      root.position.copy(target);
      extras.push(root);
      this.scene.add(root);
      // Step every spell through its life, compiling whatever each new beat brings and drawing a
      // frame now and then so the passes that only run while spell light is in the air warm up too.
      const steps = 16;
      for (let i = 0; i < steps; i++) {
        for (const animation of rehearsal) animation.update(0.22);
        let light = 0;
        if (DRAWN_LOOK) for (const animation of rehearsal) light += tagSpellLight(animation.group);
        this.scene.updateMatrixWorld(true);
        if (typeof this.renderer.compileAsync === 'function') await this.renderer.compileAsync(this.scene, this.camera);
        else this.renderer.compile(this.scene, this.camera);
        if (i % 4 === 0 || i === steps - 1) {
          this.post.setSpellLight(light > 0);
          this.post.render(0, this.scene, this.camera);
        }
        this.pinPrograms();
        step((i + 1) / steps);
        await frame();
      }
    } catch (error) {
      console.warn('[arcane] spell rehearsal skipped', error);
    } finally {
      for (const animation of rehearsal) { this.scene.remove(animation.group); animation.dispose(); }
      for (const object of extras) { object.removeFromParent(); disposeGroup(object); }
      this.particles.clear();
      this.mist.clear();
    }
  }

  startLevel(level: LevelDef, mood: Mood): void {
    this.finishSoilSession();
    this.endCinematic();
    this.selectSoil(level.trial ? new Furrows() : this.campaignSoil);
    this.ambient = false;
    this.controls.reset();
    this.clearStuckArrows();
    this.setMood(mood, 1.5);
    if (level.trial) {
      this.hideJourney(); this.regions.apply(regionFor(level));
      this.encounter.startLevel(level); return;
    }
    if(this.remains?.id===level.id){this.remains.dispose();this.remains=undefined;}
    const progress=checkpointProgress(level.id);
    this.fallen=undefined;
    this.watchSilent=false;
    this.roadNow=this.roadGoal=progress;
    this.roadEnd=Math.min(1,progress+0.65/(LEVELS.length-1));
    this.stageRoad(level,progress);
    this.arrivals.invalidate();
    const frame=trailFrame(progress);
    this.controls.anchor(frame.x,frame.z,frame.heading);
    this.controls.update(0,[],true,0);
    const stone = level.boss === 'grael'
      ? this.landmarks.get(level.id)?.group.getObjectByName('Stone saddle')?.getWorldPosition(new THREE.Vector3())
      : undefined;
    this.encounter.startLevel(level,encounterMatrix(progress),frame.heading,stone);
  }

  stopLevel(): void { this.finishSoilSession(); this.encounter.stop(); this.clearStuckArrows(); }

  private finishSoilSession(): void {
    this.flushSoil(); this.soil.cool(); this.soilEpoch++;
    wakeWind.value.set(0,0,0,0);
  }

  private selectSoil(next: Furrows): void {
    if (this.soil === next) return;
    this.scarView.clear(); this.soil = next;
    for (const id of next.patches.keys()) next.changed.add(id);
  }

  resetGroundMemory(): void {
    this.soilEpoch++;
    this.campaignSoil = new Furrows(); this.selectSoil(this.campaignSoil);
    this.savedSoilRevision = -1; this.flushSoil();
  }

  private wakeGround(lane: { from: THREE.Vector3; to: THREE.Vector3 }) {
    const epoch = this.soilEpoch, soil = this.soil;
    const dir = lane.to.clone().sub(lane.from).setY(0).normalize();
    const carve = soil.stroke(lane.from.x, lane.from.z, dir.x, dir.z);
    const trunks = this.environment.obstacles.flatMap(tree => {
      if (tree.height < 7 || tree.radius > 3.5) return [];
      const x = tree.x-lane.from.x, z = tree.z-lane.from.z;
      const along = x*dir.x + z*dir.z;
      return along>=0 && along<=50 && Math.abs(x*dir.z-z*dir.x)<tree.radius+3 ? [{tree,along}] : [];
    }).sort((a,b)=>a.along-b.along);
    let nextTree=0;
    return (front: number) => {
      if (this.soilEpoch !== epoch || this.cinematic || !this.encounter.currentLevel) return;
      carve(front);
      if (!this.reducedMotion.matches) {
        wakeWind.value.set(lane.from.x+dir.x*front,lane.from.z+dir.z*front,dir.x,dir.z);
        while (nextTree<trunks.length && trunks[nextTree].along<=front) this.scarView.shed(trunks[nextTree++].tree);
      }
    };
  }

  private meteorStone?:ReturnType<typeof prepareMeteorStone>;
  private readonly secrets = new Map<'rishabh'|'darshil', ForestSecret>();
  private immunity = 0;

  private readonly arrivals:ArrivalSightline;

  private solidScenery():THREE.Object3D[] {
    const scenery:THREE.Object3D[] = [...this.landmarks.values()].filter(l => l.group.visible).map(l => l.group);
    if (this.environment.solidSet) scenery.push(this.environment.solidSet);
    return scenery;
  }

  awakenSecret(kind: 'rishabh'|'darshil'): boolean {
    const mode = this.encounter.snapshot().mode;
    if (mode !== 'wave' && mode !== 'boss') return false;
    const clearGround:THREE.Vector3[]=[];
    // Pick a patch the player can see beside the trees, including on inside bends.
    const forward=this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const sight=new THREE.Ray(this.camera.position.clone(),new THREE.Vector3());
    let site=this.camera.position.clone(),best=-Infinity;
    const other = this.secrets.get(kind === 'darshil' ? 'rishabh' : 'darshil');
    const solids = nearbyScenery(this.solidScenery(),this.camera.position,28);
    const otherDirection = other?.site.clone().sub(this.camera.position).setY(0).normalize();
    const distances = kind === 'darshil' ? [10.5,8.5,7,13.5,6.0] : [12,9,6];
    if (other) distances.push(16,20,25);
    for(const distance of distances){
      for(const angle of [0,-0.22,0.22,-0.38,0.38,-.56,.56]){
        const candidate=forward.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle).multiplyScalar(distance).add(this.camera.position);
        candidate.y=terrainHeight(candidate.x,candidate.z);
        sight.direction.copy(candidate).sub(sight.origin);sight.direction.y+=0.8;
        const length=sight.direction.length();sight.direction.normalize();
        const visible = sceneryDistance(sight,solids,this.environment.intersect(sight,length) ?? length);
        const head=candidate.clone(); head.y+=kind==='darshil'?3.2:1.8;
        sight.direction.copy(head).sub(sight.origin);
        const headRange=sight.direction.length(); sight.direction.normalize();
        const faceVisible=sceneryDistance(sight,solids,headRange);
        const separation=otherDirection ? Math.acos(THREE.MathUtils.clamp(otherDirection.dot(candidate.clone().sub(sight.origin).setY(0).normalize()),-1,1)) : 1;
        const clearance=Math.min(4,...this.environment.obstacles.map(o=>Math.hypot(candidate.x-o.x,candidate.z-o.z)-o.radius));
        // The crevice runs along world X. Keep its full lip and the meteor's
        // crystal skirt clear of one another, in either invocation order.
        const gap = other ? Math.hypot(Math.max(0,Math.abs(candidate.x-other.site.x)-8),
          Math.max(0,Math.abs(candidate.z-other.site.z)-2)) : Infinity;
        const overlap = Math.max(0,2.8-gap);
        const score=(visible>=length-.05?10:visible/length)+(faceVisible>=headRange-.05?9:0)+clearance-overlap*80-Math.max(0,.42-separation)*24-Math.abs(angle)*5-Math.abs(distance-(kind==='darshil'?10.5:12))*.2;
        if(kind==='darshil' && visible>=length-.05 && faceVisible>=headRange-.05 && clearance>1.15
          && (!other || other.site.distanceTo(candidate)>3.3))clearGround.push(candidate);
        if(score>best){best=score;site=candidate;}
      }
    }
    if (kind === 'rishabh') this.immunity = 180;
    this.secrets.get(kind)?.dispose();
    const banks=clearGround.filter(p=>Math.abs(p.z-site.z)>2.25 || Math.abs(p.x-site.x)>8.5);
    const targets=this.encounter.secretQuarry(kind==='darshil',banks,site);
    const secret = new ForestSecret(kind,site,targets,{
      eye:this.camera.position.clone(),obstacles:this.environment.obstacles,mist:this.mist, particles:this.particles, shake:n=>this.shake(n),
      light:(p,c,n,t,r)=>this.flashLight(p,c,n,t,r),
      sound:voice=>this.events.emit({type:'forest-voice',voice}),
    },kind==='rishabh'?(this.meteorStone ??= prepareMeteorStone()):undefined);
    this.secrets.set(kind,secret); this.scene.add(secret.group);
    return true;
  }

  private setTrailVisible(visible:boolean) {
    this.environment.setTrailVisible(visible);
    this.understory.visible=visible;
    this.tread.visible=visible&&!this.environment.hasPaintedGround;
  }
  private readonly tread=trailTread();
  private readonly understory: ReturnType<typeof trailPlants>;
  private roadNow=0;
  private roadGoal=0;
  private roadEnd=0;
  private roadLevel?:LevelDef;
  private fallen?:THREE.Vector3;
  private remains?:{id:number;group:THREE.Group;dispose:()=>void};
  private landmarks=new Map<number,Regions>();

  private hideJourney():void {
    if(this.remains)this.remains.group.visible=false;
    this.roadLevel=undefined; this.setTrailVisible(false);
    this.watchSilent=false;
    for(const landmark of this.landmarks.values()) landmark.setOnTrail(false);
  }

  private stageRoad(level:LevelDef,progress:number):void {
    this.selectSoil(this.campaignSoil);
    this.regions.apply(this.chapterSpec(level),this.prepareChapter(level));
    if(this.roadLevel?.chapter!==level.chapter) this.setMood(chapterOf(level).mood,1.6);
    this.roadLevel=level; this.setTrailVisible(true);
    this.refreshLandmarks(progress,true);
  }

  private chapterScenery=new Map<number,Regions>();

  private chapterSpec(level:LevelDef){
    return {key:regionFor(level).key,depth:.45,seed:level.chapter*7919};
  }

  private prepareChapter(level:LevelDef):Regions {
    let scenery=this.chapterScenery.get(level.chapter);
    if(!scenery){
      scenery=new Regions(this.environment,this.particles,this.mist);
      scenery.buildDressing(this.chapterSpec(level));
      this.chapterScenery.set(level.chapter,scenery);
    }
    return scenery;
  }

  private readonly landmarkSites=LEVELS.flatMap(stop=>{
    const key=regionFor(stop).set;
    if(!key)return [];
    const matrix=landmarkMatrix(stop);
    const centre=new THREE.Vector3(0,0,key==='chapel'?0:key==='throne'?-22:-12).applyMatrix4(matrix);
    return [{stop,key,matrix,centre}];
  });
  private placeTrailLandmark(site:(typeof this.landmarkSites)[number]):Regions {
    let landmark=this.landmarks.get(site.stop.id);
    if(!landmark){
      landmark=new Regions(this.environment,this.particles,this.mist);
      landmark.placeLandmark(site.key,site.stop.id*7919,site.matrix);
      landmark.setOnTrail(false);
      this.landmarks.set(site.stop.id,landmark);
    }
    return landmark;
  }

  private landmarkProgress=-1;
  private watchSilent=false;
  private lastBell=-Infinity;
  private readonly bellOffset=new THREE.Vector3();
  private readonly roadBell=(hook:THREE.Vector3,size:number,speed:number)=>{
    // Leave a little silence between gusts. The crook has the wood
    // to itself from the first memory through the last pull and departure.
    const t=this.environment.time.value;
    if(t-this.lastBell<4.6)return;
    const offset=this.bellOffset.subVectors(hook,this.camera.position);
    const distance=offset.length();
    const strength=speed*(1-THREE.MathUtils.smoothstep(distance,9,32));
    if(strength<.16)return;
    const pan=offset.applyQuaternion(this.camera.quaternion.clone().invert()).x/Math.max(.1,distance);
    this.lastBell=t;
    this.events.emit({type:'wayside-bell',pan,size,strength});
  };

  private refreshLandmarks(progress:number,force=false):void {
    if(!force && Math.abs(progress-this.landmarkProgress)<.00055)return;
    this.landmarkProgress=progress;
    const camera=trailFrame(progress), checkpoint=1+progress*(LEVELS.length-1);
    if(this.remains)this.remains.group.visible=Math.abs(checkpoint-this.remains.id)<2.2;
    for(const site of this.landmarkSites){
      const {stop,key,centre}=site;
      const along=Math.abs(checkpoint-stop.id);
      const localSilk=key==='loom';
      // These story locations share a hillside with later turns of the route.
      // Distance across the valley is not distance walked to the nursery or bone beds.
      const alongLimit=localSilk?1.5:['orchard','coils','antlerhall','bower','bellmeadow','bellfields'].includes(key)?2.65:3.8;
      // The sunken threshold belongs to the terrain. Both arms of the
      // switchback see the same stonework across the water.
      const distance=Math.hypot(centre.x-camera.x,centre.z-camera.z);
      const near=key==='chapel' ? distance<41 : along<alongLimit && distance<(localSilk?46:30);
      const landmark=near?this.placeTrailLandmark(site):this.landmarks.get(stop.id);
      if(landmark){
        if(landmark.group.visible!==near)this.arrivals.invalidate();
        landmark.setOnTrail(near);
        if(near && !landmark.group.parent)this.scene.add(landmark.group);
        else if(!near)landmark.group.removeFromParent();
        if(localSilk && near)landmark.setNurserySilk(checkpoint-stop.id);
      }
    }
  }

  exploreTrail(progress:number,yaw:number,level:LevelDef):void {
    if(this.roadLevel!==level) this.stageRoad(level,progress);
    else this.refreshLandmarks(progress);
    const frame=trailFrame(progress);
    const p=this.camera.position;
    p.set(frame.x,terrainHeight(frame.x,frame.z)+1.85,frame.z);
    p.y+=this.secrets.get('darshil')?.crossingHeight(p) ?? 0;
    this.camera.lookAt(p.x+Math.sin(frame.heading+yaw)*12,p.y-0.25,p.z-Math.cos(frame.heading+yaw)*12);
    this.camera.updateMatrixWorld(true);
  }

  async followRoad(next:LevelDef,active:()=>boolean,paused:()=>boolean):Promise<void> {
    const from=this.roadNow,to=checkpointProgress(next.id);
    let t=0,last=performance.now();
    while(t<1 && active()){
      const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
      if(!active()) return;
      if(!paused()) {
        t=Math.min(1,t+Math.min(0.1,(now-last)/1000)/3.6);
        this.roadNow=THREE.MathUtils.lerp(from,to,t*t*(3-2*t));
        const level=LEVELS[Math.round(this.roadNow*(LEVELS.length-1))];
        this.exploreTrail(this.roadNow,0,level);
      }
      last=now;
    }
  }

  snapshot(): EncounterSnapshot { return this.encounter.snapshot(); }

  /** Resolve the encounter currently on the field through its usual defeat flow. */
  skipCurrentWave(): boolean { return this.encounter.skipCurrentWave(); }

  /** Character trials: have the lone creature start one of its attacks. */
  forceAttack(id: string): boolean { return this.encounter.forceAttack(id); }

  /** Finish the level through the usual victory flow. */
  skipLevel(): boolean { return this.encounter.skipLevel(); }

  /** Stage a named region (menus, cutscenes). */
  setRegion(name: string): void { this.regions.apply(namedRegion(name)); }

  /** The menu's slow drift through the wood. */
  setAmbient(on: boolean): void {
    this.ambient = on;
    if (on) {
      this.remains?.dispose();this.remains=undefined;
      this.immunity=0; this.hideJourney();
      this.secrets.forEach(s=>s.dispose()); this.secrets.clear();
    }
    if (!on) this.controls.reset();
  }

  setMood(mood: Mood, seconds = 2): void {
    const colors = [...INK_LIGHT[mood], paintedAir(mood)];
    this.inkUniforms.forEach((u, i) => { this.inkFrom[i].copy(u.value); this.inkTo[i].set(colors[i]); });
    this.daylightFrom = INK.uDaylight.value;
    this.daylightTo = mood === 'dawn' ? 1 : 0;
    this.moodFrom.fog.copy(this.moodNow.fog); this.moodFrom.sky.copy(this.moodNow.sky); this.moodFrom.density = this.moodNow.density;
    this.moodFrom.tint.copy(this.moodNow.tint); this.moodFrom.lift.copy(this.moodNow.lift); this.moodFrom.saturation = this.moodNow.saturation;
    this.moodFrom.exposure = this.moodNow.exposure; this.moodFrom.vignette = this.moodNow.vignette;
    const to = moodState(MOODS[mood]);
    Object.assign(this.moodTo, to);
    this.moodT = 0;
    this.moodSeconds = Math.max(0.01, seconds);
  }

  /** The stage without taking the camera (development inspection). */
  stage(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } { return { scene: this.scene, camera: this.camera }; }

  /** Hand the camera and the stage to a cutscene. */
  private cinematicCamera?: {position: THREE.Vector3; rotation: THREE.Quaternion; fov: number};
  beginCinematic(focus?:readonly [number,number],shots:readonly CameraKey[]=[],bodyYaw=0,bodyScale=1): Stage {
    const onTrail=focus && this.roadLevel && this.fallen;
    this.cinematicCamera = {position:this.camera.position.clone(), rotation:this.camera.quaternion.clone(), fov:this.camera.fov};
    if(!onTrail){
      if(this.remains)this.remains.group.visible=false;
      this.setTrailVisible(false);
      for(const landmark of this.landmarks.values()) landmark.setOnTrail(false);
    }
    this.encounter.group.visible = false;
    this.ambient = false;
    const stage: Stage = {
      scene: this.scene, camera: this.camera, particles: this.particles, mist: this.mist,
      keep:(group,dispose)=>{
        this.remains?.dispose();
        this.scene.attach(group);
        this.remains={id:this.roadLevel!.id,group,dispose};
      },
      light: (p, c, i, d, r) => this.flashLight(p, c, i, d, r),
      illuminate: (slot, position, color, level, radius) => {
        const light = this.worldLights[slot];
        if (!light) return;
        light.position.copy(position); light.color.copy(color); light.level = Math.max(0, level); light.radius = radius;
      },
      shake: (amount) => this.shake(amount),
      flash: (color, strength) => this.feedback.flash(color, strength),
      setMood: (mood, seconds) => this.setMood(mood, seconds),
    };
    if (onTrail) {
      const brood:Character[]=[];
      const figure=this.encounter.takeFallenBoss(brood);
      this.cinematic = fieldStage(stage,focus!,onTrail,shots,this.environment.obstacles,this.solidScenery(),figure,bodyYaw,bodyScale);
      this.cinematic.fall?.carryBrood(brood);
      if(figure)this.stopLevel();
    } else this.cinematic = stage;
    return this.cinematic;
  }

  endCinematic(): void {
    if (!this.cinematic) return;
    this.cinematic.field?.dispose();
    this.cinematic = null;
    if(this.roadLevel) this.stageRoad(this.roadLevel,this.roadNow);
    this.encounter.group.visible = true;
    const saved = this.cinematicCamera;
    if (saved) {
      this.camera.position.copy(saved.position);
      this.camera.quaternion.copy(saved.rotation);
      this.camera.fov = saved.fov;
      this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
      this.cinematicCamera = undefined;
    }
  }

  /** Remaining per-spell recovery (seconds) and its full length, for the HUD. */
  cooldowns(): Record<string, { remaining: number; total: number }> {
    return this.encounter.cooldowns();
  }

  /** A spell is released by a tracked hand; no movement or number-key controls. */
  cast(spell: SpellDef, from?: HandSide | 'both', detail?: string): boolean {
    if (this.disposed || worldInputBlocked() || this.cinematic) return false;
    const pan = this.panFor(from);
    if (!this.encounter.cast(spell.effect)) {
      this.events.emit({ type: 'cast-refused', effect: spell.effect, pan });
      return false;
    }
    this.camera.updateMatrixWorld(true);
    const color = new THREE.Color(spell.color);
    const origin = this.castOrigin(from).clone();
    const aim = new THREE.Ray(this.camera.position.clone(), origin.clone().sub(this.camera.position).normalize());
    if (spell.effect === 'arrow') origin.sub(this.camera.position).multiplyScalar(0.24).add(this.camera.position);
    const ward = spell.effect === 'shield' ? this.encounter.raiseWard(aim) : undefined;
    const blocker = ward ? null : this.environment.intersect(aim, SPELL_RANGE);
    const selected = ward ? { point: ward.center.clone(), foe: null } : this.selectSpellTarget(aim, blocker);
    const target = selected.point;
    let foe = selected.foe;
    if (spell.effect === 'lightning' && !foe) {
      // Lightning falls down a column: aiming at or above a creature strikes the one below.
      const ndc = origin.clone().project(this.camera);
      const column = this.encounter.columnTarget(ndc.x, ndc.y);
      if (column) { foe = column.foe; target.copy(column.point); }
    }
    const contact = spell.effect === 'fire' && foe ? emberContact(foe.figure.mesh, aim, blocker ?? SPELL_RANGE) : null;
    if (spell.effect === 'fire') {
      // Launch at the tracked cursor, close to the camera rather than at its world-space depth.
      origin.sub(this.camera.position).multiplyScalar(0.18).add(this.camera.position);
      if (contact) contact.point(target);
      else if (foe) { foe = null; aim.at(blocker ?? SPELL_RANGE, target); }
    }
    if ((spell.effect === 'arrow' || spell.effect === 'frost') && foe) this.encounter.bodyPoint(foe, aim, target);
    if (ward) this.wardHand = from === 'left' || from === 'right' ? from : undefined;
    if (ward) origin.copy(ward.center);
    const plan = this.encounter.resolve(spell.effect, aim, foe, target);
    const effectTarget = spell.effect === 'summon' ? origin : spell.effect === 'roots' ? (plan.points[0] ?? target) : target;
    const groundY = terrainHeight(effectTarget.x, effectTarget.z);
    const terrainImpact = !foe && blocker !== null && Math.abs(effectTarget.y - groundY) < 0.15;
    const epoch = this.soilEpoch;
    const targetNdc = effectTarget.clone().project(this.camera);
    const cameraTarget = effectTarget.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const lightningStart = new THREE.Vector3();
    const snares: SnareCatch[] | undefined = spell.effect === 'roots' ? [] : undefined;
    const snareHit = snares ? this.encounter.snareImpact(effectTarget, snares) : undefined;
    const stormFoe = spell.effect === 'lightning' ? foe : null;
    const stormOffset = stormFoe ? target.clone().sub(this.encounter.centre(stormFoe, new THREE.Vector3())) : undefined;
    if (spell.effect === 'lightning' && -cameraTarget.z > 0) {
      screenPointAtDepth(this.camera, THREE.MathUtils.clamp((targetNdc.x + 1) * 0.5, 0.01, 0.99), 0.015, -cameraTarget.z, lightningStart);
    }
    const animation = createSpellAnimation(spell.effect, origin, effectTarget, color, detail, {
      groundY,
      cameraQuaternion: this.camera.quaternion,
      cameraPosition: this.camera.position,
      lightningStart: spell.effect === 'lightning' ? lightningStart : undefined,
      stormContact: stormFoe && stormOffset ? (out) => { this.encounter.centre(stormFoe, out).add(stormOffset); } : undefined,
      snares,
      depth: Math.max(0.5, -cameraTarget.z),
      hand: from,
      fov: this.camera.fov,
      targets: plan.points,
      wispHunt: spell.effect === 'wisps' ? this.encounter.wispHunt(target) : undefined,
      wake: spell.effect === 'blade' && plan.lane ? { ...this.encounter.blackthorn(plan.lane), ground: this.wakeGround(plan.lane) } : undefined,
      delays: plan.delays,
      lane: plan.lane,
      ward,
      wardStrength: ward ? () => this.encounter.wardStrength(ward) : undefined,
      particles: this.particles,
      mist: this.mist,
      screen: this.feedback,
      light: (position, lightColor, intensity, duration, distance) => this.flashLight(position, lightColor, intensity, duration, distance),
      illuminate: (slot, position, lightColor, level, radius) => {
        const light = this.worldLights[slot];
        if (!light) return;
        light.position.copy(position);
        light.color.copy(lightColor);
        light.level = Math.max(0, level);
        light.radius = radius;
      },
      onStick: spell.effect === 'arrow' ? (point, tip, scale) => this.stickArrow(point, tip, scale, color, foe) : undefined,
      lash: spell.effect === 'fire' ? {
        surface: foe ? 'body' : blocker === null ? 'air' : Math.abs(effectTarget.y - groundY) < 0.15 ? 'ground' : 'solid',
        contact: contact ?? undefined,
      } : undefined,
    });
    if (spell.effect === 'summon') this.encounter.summon(origin, target, foe);
    const impactPan = THREE.MathUtils.clamp(targetNdc.x, -1, 1);
    const power = drawPower(detail);
    const announceImpact = () => {
      if (epoch === this.soilEpoch && terrainImpact && !this.cinematic) {
        if (spell.effect === 'fire' && this.soil.ignite(effectTarget.x, effectTarget.z)) this.events.emit({ type: 'furrow', beat: 'ignite', pan: impactPan });
        if (spell.effect === 'frost' && this.soil.freeze(effectTarget.x, effectTarget.z)) this.events.emit({ type: 'furrow', beat: 'freeze', pan: impactPan });
      }
      this.events.emit({ type: 'spell-impact', effect: spell.effect, position: effectTarget.clone(), pan: impactPan, power });
    };
    const single = spell.effect === 'arrow' || spell.effect === 'lightning' || spell.effect === 'frost' || spell.effect === 'fire';
    if (snareHit) {
      animation.setImpactCallback(() => { snareHit(); announceImpact(); });
    } else if (foe && spell.effect === 'frost') {
      // The completed sign is the clamp. Don't let a lunging creature hit the player during
      // the extra 120 ms the decorative ice takes to grow from the ground.
      this.encounter.impact(foe, spell.effect, target.clone())();
      animation.setImpactCallback(announceImpact);
    } else if (foe && single) {
      const hit = this.encounter.impact(foe, spell.effect, stormFoe ? target : target.clone(), power, contact ?? undefined);
      animation.setImpactCallback(() => { announceImpact(); hit(); });
    } else if (spell.effect !== 'wisps' && spell.effect !== 'blade') {
      animation.setImpactCallback(announceImpact);
    }
    this.scene.add(animation.group);
    this.spellAnimations.push(animation);
    this.events.emit({ type: 'cast', effect: spell.effect, position: origin.clone(), pan, detail });
    return true;
  }

  /** Load a cutscene's painted backgrounds (the shots painted for its camera keys). */
  preparePaintedShots(script: string): Promise<void> { return this.environment.prepareShots(script); }
  releasePaintedShots(): void { this.environment.releaseShots(); }

  /** Development: play a spell's effect at a point, outside any encounter (to judge the drawing of it). */
  previewEffect(effect: SpellDef['effect'], target: THREE.Vector3, color = '#ff8a3d', from: HandSide = 'right'): void {
    this.camera.updateMatrixWorld(true);
    const origin = this.castOrigin(from).clone();
    const cameraTarget = target.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const animation = createSpellAnimation(effect, origin, target.clone(), new THREE.Color(color), undefined, {
      groundY: terrainHeight(target.x, target.z), cameraQuaternion: this.camera.quaternion, cameraPosition: this.camera.position,
      depth: Math.max(0.5, -cameraTarget.z), hand: from, fov: this.camera.fov, particles: this.particles, mist: this.mist,
      screen: this.feedback, light: (position, c, intensity, duration, distance) => this.flashLight(position, c, intensity, duration, distance),
      illuminate: (slot, position, c, level, radius) => {
        const light = this.worldLights[slot];
        if (light) { light.position.copy(position); light.color.copy(c); light.level = level; light.radius = radius; }
      },
    });
    this.scene.add(animation.group);
    this.spellAnimations.push(animation);
  }

  /* ─────────────────────────────── quality ─────────────────────────────── */

  /** The player's graphics choice: 'auto' adapts to the device; the others hold a fixed level. */
  get graphicsMode(): GraphicsMode { return this.graphics; }

  setGraphics(mode: GraphicsMode): void {
    if (!GRAPHICS_MODES.includes(mode)) return;
    this.graphics = mode;
    saveJSON(GRAPHICS_KEY, mode);
    const auto = this.savedRung >= 0 ? this.savedRung : this.governor.index;
    this.governor.fixed = mode !== 'auto';
    this.governor.set(rungFor(mode, this.ladder, auto));
    this.applyQuality();
  }

  /**
   * The camera is tracking hands. Where its model runs on the GPU, it runs there every camera frame,
   * so the renderer keeps more of each frame free for it (see QualityGovernor.gpuShare); where it
   * runs on the CPU, the game may use the GPU as if the camera were off.
   */
  setCameraActive(active: boolean, modelOnGpu = true): void {
    this.governor.gpuShare = active && modelOnGpu ? 0.6 : 0.85;
  }

  /** What the renderer is drawing at, for the debug view and benchmarks. */
  quality(): { rung: number; rungs: number; mode: GraphicsMode; gpuMs: number | null; gpuTimer: boolean; fps: number } & QualityLevel {
    return { rung: this.governor.index, rungs: this.ladder.length, mode: this.graphics, gpuMs: this.gpuTimer.ms, gpuTimer: this.gpuTimer.available, fps: this.fpsAverage, ...this.governor.level };
  }

  /** One frame of the quality governor: measure, maybe change level, remember a settled level. */
  private steerQuality(elapsed: number): void {
    const gpuMs = this.gpuTimer.poll();
    if (elapsed > 0 && elapsed < 1) this.fpsAverage += (1 / elapsed - this.fpsAverage) * 0.05;
    if (this.warming || document.hidden) { this.governor.reset(0.5); return; }
    if (this.governor.sample(elapsed, gpuMs) !== null) this.applyQuality();
    // A level held for a while is this device's level: start there next time.
    this.qualityCheck += elapsed;
    if (this.qualityCheck > 2 && this.graphics === 'auto') {
      this.qualityCheck = 0;
      if (this.governor.held > 8 && this.governor.index !== this.savedRung) {
        this.savedRung = this.governor.index;
        const saved = loadJSON<Record<string, number>>(DEVICE_QUALITY_KEY) ?? {};
        saved[this.deviceKey] = this.savedRung;
        saveJSON(DEVICE_QUALITY_KEY, saved);
      }
    }
  }

  private applyQuality(): void {
    const level = this.governor.level;
    if (Math.abs(this.renderer.getPixelRatio() - level.ratio) > 1e-3) {
      this.renderer.setPixelRatio(level.ratio);
      this.resize();
    }
    if (this.moonCatcher) {
      // The catcher is the only surface that shows the moon's shadows here: hiding it and no longer
      // drawing the map removes their whole cost. Switching shadow maps off outright would change
      // every material's shader and recompile the scene, a stall of up to half a second.
      this.renderer.shadowMap.autoUpdate = level.shadows;
      this.moonCatcher.visible = level.shadows;
    } else {
      this.renderer.shadowMap.enabled = level.shadows;
    }
    this.post.setFeatures({ smaa: level.smaa, ink: level.ink });
    this.post.setEnabled(level.post && this.postAllowed);
  }

  /** Add camera trauma (0..1); shake falls off quadratically and decays in about half a second. */
  shake(amount: number): void {
    if (this.reducedMotion.matches) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /* ─────────────────────────────── internals ─────────────────────────────── */

  /** Leave the arrow embedded where it hit: in a spirit's body (moving with it) or in the world. */
  private stickArrow(point: THREE.Vector3, tip: THREE.Vector3, scale: number, color: THREE.Color, enemy: Foe | null): void {
    const { root, halo } = createArrowMesh(color);
    root.scale.setScalar(scale);
    root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip);
    // Bury the head: the tip goes in, the shaft and fletching stand out toward the caster.
    root.position.copy(point).addScaledVector(tip, 0.14 * scale);
    halo.scale.multiplyScalar(0.7);
    this.scene.add(root);
    root.updateMatrixWorld(true);
    const owner = enemy && this.encounter.hasFoe(enemy) && this.encounter.attachToFoe(enemy, root) ? enemy : null;
    const fades: StuckArrow['fades'] = [];
    root.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
        const material = object.material as THREE.Material;
        fades.push({ material, base: material.opacity });
      }
    });
    this.stuckArrows.push({ root, fades, owner, age: 0, life: owner ? 14 : 7 });
    while (this.stuckArrows.length > MAX_STUCK_ARROWS) this.removeStuckArrow(0);
  }

  private updateStuckArrows(dt: number): void {
    for (let i = this.stuckArrows.length - 1; i >= 0; i--) {
      const arrow = this.stuckArrows[i];
      arrow.age += dt;
      const dissolve = arrow.owner ? this.encounter.foeFade(arrow.owner) : 0;
      // Bright on impact, settling to a quiet ember glow, then fading out (or with the spirit).
      const glow = 0.45 + 0.55 * Math.exp(-arrow.age * 1.6);
      const fade = Math.min(1, (arrow.life - arrow.age) / 1.2) * (1 - dissolve);
      if (fade <= 0) { this.removeStuckArrow(i); continue; }
      // Only the light dims to an ember; wood, steel and feathers stay solid until the arrow fades.
      for (const { material, base } of arrow.fades) material.opacity = base * (material.blending === THREE.AdditiveBlending || material instanceof THREE.SpriteMaterial ? glow : 1) * fade;
    }
  }

  private removeStuckArrow(index: number): void {
    const [arrow] = this.stuckArrows.splice(index, 1);
    arrow.root.removeFromParent();
    disposeGroup(arrow.root);
  }

  private clearStuckArrows(): void {
    while (this.stuckArrows.length) this.removeStuckArrow(this.stuckArrows.length - 1);
  }

  private flashLight(position: THREE.Vector3, color: THREE.Color, intensity: number, duration: number, distance = 10): void {
    // Reuse the dimmest (or oldest) pooled light.
    let pick = this.lights[0];
    for (const pooled of this.lights) {
      const level = pooled.age >= pooled.duration ? -1 : pooled.peak * (1 - pooled.age / pooled.duration);
      const pickLevel = pick.age >= pick.duration ? -1 : pick.peak * (1 - pick.age / pick.duration);
      if (level < pickLevel) pick = pooled;
    }
    pick.light.position.copy(position);
    pick.light.color.copy(color);
    pick.light.distance = distance;
    pick.paint.radius = distance;
    pick.peak = intensity;
    pick.age = 0;
    pick.duration = Math.max(0.05, duration);
  }

  private releaseSpirit(position: THREE.Vector3, height: number): void {
    const color = new THREE.Color('#bfe6d8');
    const ember = new THREE.Color('#f0c27a');
    const center = position.clone().setY(position.y + height * 0.5);
    this.particles.burst(center, 46, { speed: 1.1, direction: new THREE.Vector3(0, 1, 0), spread: 1.6, radius: height * 0.3, color, size: 0.14, sizeEnd: 0.02, ttl: 2.4, gravity: -0.9, drag: 0.7, style: 'glow', fadeIn: 0.2 });
    this.particles.burst(center, 20, { speed: 0.7, radius: height * 0.35, color: ember, size: 0.08, ttl: 1.8, gravity: -0.5, drag: 0.5, style: 'spark' });
    this.mist.burst(position.clone().setY(position.y + 0.4), 10, { speed: 0.9, color: new THREE.Color('#5f6e69'), size: 1.4, sizeEnd: 3, alpha: 0.3, ttl: 2.2, drag: 1.2, gravity: -0.2, style: 'mist' });
    this.flashLight(center, color, 6, 1.2, 9);
  }

  private makeWisp(side: HandSide): Wisp {
    const tint = side === 'left' ? LEFT_TINT : RIGHT_TINT;
    const marker = new THREE.Group();
    // A small, quiet marker: a fine ring and a soft centre dot. The ring's arc fills while a sign
    // charges, so the hold timer lives where the hand is without cluttering the view.
    const ring = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      uniforms: { uProgress: { value: 0 }, uOpacity: { value: 0 }, uBase: { value: new THREE.Color(tint) }, uCharge: { value: new THREE.Color('#ffffff') } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float uProgress; uniform float uOpacity; uniform vec3 uBase; uniform vec3 uCharge; varying vec2 vUv;
        void main(){
          vec2 p = vUv * 2.0 - 1.0; float r = length(p);
          float angle = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
          float d = abs(r - 0.62);
          float ring = 1.0 - smoothstep(0.03, 0.055, d);
          float dotCore = 1.0 - smoothstep(0.09, 0.15, r);
          // A soft dark outline keeps the marker legible over bright fog, sky and spells.
          float outline = (1.0 - smoothstep(0.06, 0.12, d)) + (1.0 - smoothstep(0.13, 0.22, r));
          float charging = step(0.001, uProgress);
          float arc = (1.0 - smoothstep(0.045, 0.075, d)) * step(angle, uProgress) * charging;
          vec3 light = mix(uBase, uCharge, max(arc, charging * 0.35));
          float lit = clamp(ring * 0.9 + dotCore + arc, 0.0, 1.0);
          float alpha = clamp(lit + outline * 0.45, 0.0, 1.0) * uOpacity;
          vec3 c = mix(vec3(0.02, 0.03, 0.03), light * (1.0 + arc * 0.4), lit / max(lit + outline * 0.45, 0.001));
          gl_FragColor = vec4(c, alpha);
        }`,
    });
    const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), ring);
    ringMesh.renderOrder = 9;
    marker.add(ringMesh);
    marker.scale.setScalar(0.62);
    this.scene.add(marker);
    return {
      side,
      marker,
      opacity: 0,
      color: new THREE.Color(tint),
      ring,
      hiddenFor: 0,
      cursor: null,
      charge: 0,
      chargeColor: new THREE.Color('#ffffff'),
      baseTint: new THREE.Color(tint),
      target: new THREE.Vector3(),
      glide: new CursorGlide(),
    };
  }

  private panFor(from?: HandSide | 'both'): number {
    const cursor = from === 'left' ? this.wisps.left.cursor : from === 'right' ? this.wisps.right.cursor : null;
    return cursor ? THREE.MathUtils.clamp(cursor.x * 2 - 1, -1, 1) : 0;
  }

  private castOrigin(from?: HandSide | 'both'): THREE.Vector3 {
    const l = this.wisps.left;
    const r = this.wisps.right;
    // Aim from the newest tracked cursor, not the decorative marker easing toward it.
    // Fast strikes otherwise land behind the hand by one or more animation frames.
    if (from === 'left' && l.cursor) return this.cursorToWorld(l.cursor, this.mid);
    if (from === 'right' && r.cursor) return this.cursorToWorld(r.cursor, this.mid);
    if (from === 'both' && l.cursor && r.cursor) {
      this.cursorToWorld(l.cursor, this.mid);
      this.cursorToWorld(r.cursor, this.scratch);
      return this.mid.add(this.scratch).multiplyScalar(0.5);
    }
    if (from && l.cursor) return this.cursorToWorld(l.cursor, this.mid);
    if (from && r.cursor) return this.cursorToWorld(r.cursor, this.mid);
    // No hand (or a numeric demo): always use the present camera, never a stale cursor.
    screenPointAtDepth(this.camera, 0.5, 0.5, 2, this.mid);
    return this.mid;
  }

  private selectSpellTarget(ray: THREE.Ray, blocker: number | null): { point: THREE.Vector3; foe: Foe | null } {
    const chosen = chooseRayTarget(ray, SPELL_RANGE, blocker, this.encounter.targets(),
      (foe, aim, point) => this.encounter.intersectFoe(foe, aim, point));
    return { point: chosen.point, foe: chosen.enemy };
  }

  private cursorToWorld(c: { x: number; y: number }, out: THREE.Vector3): THREE.Vector3 {
    screenPointAtDepth(this.camera, c.x, c.y, CURSOR_DEPTH, out);
    return out;
  }

  private updateHush(dt: number): void {
    this.hushClock += dt;
    if (this.hushEnds < 0 && this.hushClock > this.hushAt && !this.reducedMotion.matches) {
      const duration = 2.6 + Math.random() * 1.6;
      this.hushEnds = this.hushClock + duration;
      this.events.emit({ type: 'hush', duration });
      this.encounter.hush(duration);
    }
    const holding = this.hushEnds > 0 && this.hushClock < this.hushEnds;
    if (this.hushEnds > 0 && !holding) { this.hushEnds = -1; this.hushAt = this.hushClock + 40 + Math.random() * 35; }
    // It falls still quickly and breathes again slowly.
    this.hush += ((holding ? 1 : 0) - this.hush) * (1 - Math.exp(-dt * (holding ? 2.2 : 0.9)));
    this.post.setHush(this.hush);
  }

  private drawingClock = 0;

  private frame(dt: number, render = true, renderDt = dt): void {
    this.idleTime += dt;
    // Effects advance on twos; the characters' stable outline pressure must not be re-seeded.
    this.drawingClock += renderDt;
    INK.uDrawing.value = Math.floor(this.drawingClock * 12);
    const paused = worldInputBlocked() && !this.cinematic;
    this.updateMood(dt);
    const moonTarget=this.moonKey.target.position;
    if(Math.hypot(this.camera.position.x-moonTarget.x,this.camera.position.z-moonTarget.z)>15){
      moonTarget.set(Math.round(this.camera.position.x/4)*4,0,Math.round(this.camera.position.z/4)*4);
      this.moonKey.position.copy(moonTarget).addScaledVector(MOON_DIRECTION,60);
    }
    if (this.ambient && !this.cinematic) this.driftCamera(dt);
    if (!paused && !this.cinematic && !this.ambient && this.encounter.active && !this.encounter.currentLevel?.trial) {
      this.roadNow=THREE.MathUtils.damp(this.roadNow,this.roadGoal,1.6,dt);
      this.refreshLandmarks(this.roadNow);
      const frame=trailFrame(this.roadNow);
      this.controls.anchor(frame.x,frame.z,frame.heading);
      const bearing = this.encounter.flankBearing();
      this.controls.lookAside(bearing ?? 0);
      this.controls.update(dt, this.environment.obstacles, this.reducedMotion.matches, this.encounter.groundThreat() - this.encounter.treetopGaze * 2);
    }
    this.updateHush(paused ? 0 : dt);
    // In a hush the wood slows almost to a stop rather than freezing: the stillness feels held.
    const stillness = 1 - this.hush * 0.93;
    if(this.tread.visible&&this.environment.hasPaintedGround)this.tread.visible=false;
    this.environment.update(dt * stillness, this.camera, this.reducedMotion.matches);
    hearth.value.w=0;
    for(const lamp of gladeLights.value)lamp.w=0;
    this.regions.update(dt * stillness);
    for(const [id,landmark] of this.landmarks){
      if(!landmark.group.visible)continue;
      const listen=!this.ambient && !paused && !this.cinematic && !this.watchSilent
        && this.roadLevel && this.roadLevel.id<=id && this.hush<.05;
      landmark.update(dt*stillness,listen?this.roadBell:undefined);
    }
    fracture.value.z=0;
    const field = !this.ambient && !this.cinematic && !!this.encounter.currentLevel;
    for (const secret of this.secrets.values()) {
      secret.setVisible((!this.cinematic || !!this.cinematic.field) && !this.ambient && (!!this.roadLevel || field));
      if (field && !paused) secret.update(dt);
      if(secret.group.visible && secret.kind==='darshil') fracture.value.set(secret.site.x,secret.site.z,secret.aperture);
    }
    if (field && !paused) {
      this.immunity = Math.max(0,this.immunity-dt);
      this.encounter.player.invulnerability = Math.max(this.encounter.player.invulnerability,this.immunity);
      const crack = this.secrets.get('darshil');
      if (crack && this.encounter.active && !this.encounter.currentLevel?.trial) this.camera.position.y += crack.crossingHeight(this.camera.position);
    }
    this.encounter.update(dt, paused || !!this.cinematic, this.reducedMotion.matches);
    const simulationDt = paused ? 0 : dt;
    wakeWind.value.set(0,0,0,0);
    // Impact slow-motion belongs to combat. Hand feedback follows the camera clock,
    // once per displayed frame even if the simulation needed several substeps.
    if (render) for (const side of SIDES) { if (this.cinematic || this.ambient) this.wisps[side].cursor = null; this.updateWisp(this.wisps[side], renderDt); }

    for (let i = this.spellAnimations.length - 1; i >= 0; i--) {
      const animation = this.spellAnimations[i];
      if (animation.update(simulationDt)) continue;
      this.scene.remove(animation.group);
      animation.dispose();
      this.spellAnimations.splice(i, 1);
    }

    this.scarView.group.visible = !this.cinematic && !this.ambient && (!!this.roadLevel || field);
    if (this.scarView.group.visible) {
      this.soil.update(simulationDt);
      const glow = this.scarView.update(this.soil, simulationDt, this.reducedMotion.matches, this.camera.position);
      const lamp = this.worldLights[2];
      if (lamp && glow > lamp.level) {
        lamp.position.copy(this.scarView.firelight); lamp.color.set('#ff962d'); lamp.level = glow; lamp.radius = 6;
      }
      this.saveSoilAfter -= simulationDt;
      if (this.soil === this.campaignSoil && this.soil.revision !== this.savedSoilRevision && this.saveSoilAfter <= 0) {
        this.flushSoil(); this.saveSoilAfter = 1.8;
      }
    }

    for (const pooled of this.lights) {
      pooled.age += dt;
      pooled.light.intensity = spellFlashLevel(pooled.age, pooled.duration, pooled.peak);
      // Custom ink/paint shaders do not consume THREE.PointLight. The same flash must also enter
      // their shared field; previously only lightning's explicit illuminate callback reached them.
      pooled.paint.level = pooled.light.intensity * 0.12 * (this.reducedMotion.matches ? 0.65 : 1);
    }
    publishPaintedLights(this.paintSources);
    for (const light of this.worldLights) { light.level *= Math.exp(-dt * 30); if (light.level < 0.005) light.level = 0; }

    this.particles.update(simulationDt || dt * 0.25);
    this.mist.update(simulationDt || dt * 0.25);
    this.updateStuckArrows(simulationDt);
    const p = this.encounter.player;
    this.screenFx.setLife(this.encounter.currentLevel ? p.health / p.maxHealth : 1);
    this.screenFx.setWard(this.encounter.currentLevel && p.alive && p.regen > 0 ? 0.35 : 0, '#9fd36b');
    if (render) this.render(renderDt);
  }

  private updateMood(dt: number): void {
    this.moodT = Math.min(1, this.moodT + dt / this.moodSeconds);
    const t = this.moodT * this.moodT * (3 - 2 * this.moodT);
    const m = lerpMood(this.moodNow, this.moodFrom, this.moodTo, t);
    this.inkUniforms.forEach((u, i) => u.value.copy(this.inkFrom[i]).lerp(this.inkTo[i], t));
    INK.uDaylight.value = THREE.MathUtils.lerp(this.daylightFrom, this.daylightTo, t);
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (fog) { fog.color.copy(m.fog); fog.density = m.density; }
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(m.sky);
    this.renderer.setClearColor(m.sky);
    if (PAINTED_WORLD) {
      // The painting already carries its region's light: the grade only leans the way the mood does.
      const k = 0.35;
      this.paintGrade.tint.set(1 + (m.tint.x - 1) * k, 1 + (m.tint.y - 1) * k, 1 + (m.tint.z - 1) * k);
      this.paintGrade.lift.copy(m.lift).multiplyScalar(k);
      this.post.setGrade(this.paintGrade.tint, this.paintGrade.lift, 1 + (m.saturation - 1) * k, 1 + (m.exposure - 1) * k, m.vignette);
    } else {
      this.post.setGrade(m.tint, m.lift, m.saturation, m.exposure, m.vignette);
    }
    const dark = this.encounter.player.darkness > 0 && this.encounter.active ? 1 : 0;
    this.darkLevel += (dark - this.darkLevel) * Math.min(1, dt * (dark ? 1.2 : 2.5));
    this.post.setDark(this.darkLevel);
  }

  /** Slow, wandering look through the wood behind the menus. */
  private driftCamera(dt: number): void {
    this.ambientTime += dt;
    const t = this.ambientTime;
    // A painted set holds true near the spot it was painted from: there the look drifts less.
    const roam = PAINTED_WORLD ? 0.3 : 1;
    this.camera.position.set(Math.sin(t * 0.05) * 3.5 * roam, 0, 17 + Math.sin(t * 0.031) * 2 * roam);
    this.camera.position.y = terrainHeight(this.camera.position.x, this.camera.position.z) + 1.85 + Math.sin(t * 0.07) * 0.25 * roam;
    this.camera.lookAt(Math.sin(t * 0.04 + 1) * 8 * roam, (PAINTED_WORLD ? 1.4 : 2.2) + Math.sin(t * 0.05) * 0.6 * roam, -12);
    this.camera.updateMatrixWorld(true);
  }

  private render(dt: number): void {
    // Shake and breath are applied only for the draw, so aiming and targeting always use the
    // steady view.
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const k = this.trauma * this.trauma;
    const time = this.clock.elapsedTime * 38;
    // The view breathes: a slow rise and fall and the faintest drift, as if someone were standing
    // here holding it. In a hush it holds its breath with the wood.
    const calm = this.reducedMotion.matches ? 0 : 1 - this.hush * 0.85;
    this.breath += dt * calm;
    const inhale = Math.sin(this.breath * 0.42) * calm;
    this.basePosition.copy(this.camera.position);
    this.baseQuaternion.copy(this.camera.quaternion);
    this.groundKickAge = Math.min(1, this.groundKickAge + dt);
    const kt = this.groundKickAge / 0.24;
    const jolt = kt < 1 && calm ? this.groundKick * Math.sin(Math.PI * 1.55 * kt) * (1 - kt) ** 2 : 0;
    this.shakeEuler.set(
      Math.sin(time * 1.1) * 0.016 * k + jolt * 0.023 + inhale * 0.0035 + Math.sin(this.breath * 0.17) * 0.002 * calm,
      Math.sin(time * 0.9 + 1.7) * 0.02 * k + Math.sin(this.breath * 0.13 + 1.1) * 0.003 * calm,
      Math.sin(time * 1.3 + 3.1) * 0.012 * k + Math.sin(this.breath * 0.21 + 2.3) * 0.0015 * calm,
    );
    this.camera.quaternion.multiply(this.shakeQuaternion.setFromEuler(this.shakeEuler));
    this.camera.position.y += jolt * 0.135 + Math.sin(time * 1.7 + 0.4) * 0.03 * k + inhale * 0.012;
    this.camera.updateMatrixWorld(true);
    // Spells' additive light is drawn as cel light (see render/CelLightPass.ts).
    let spellLight = 0;
    if (DRAWN_LOOK) for (const a of this.spellAnimations) spellLight += tagSpellLight(a.group);
    this.post.setSpellLight(spellLight > 0);
    this.gpuTimer.begin();
    this.post.render(dt, this.scene, this.camera);
    this.gpuTimer.end();
    this.pinPrograms();
    this.camera.position.copy(this.basePosition);
    this.camera.quaternion.copy(this.baseQuaternion);
    this.camera.updateMatrixWorld(true);
  }


  /**
   * One marker per hand. A tracked hand pulls its marker to the palm. When a hand drops out (or
   * both hands are busy drawing the bow), its marker fades in place rather than drifting or jumping.
   */
  private updateWisp(w: Wisp, dt: number): void {
    const has = w.cursor !== null;
    // Between tracking results the marker carries on at the hand's own speed, so it moves on every
    // drawn frame rather than at the tracker's pace (12-30 results a second, by device).
    const shown = has ? w.glide.at(performance.now(), this.glidePoint) ?? w.cursor : null;
    if (shown) this.cursorToWorld(shown, w.target);
    // LandmarkSmoother already filters the camera signal. Keep only a short render-side easing that
    // softens each result's correction without stacking another long lag.
    w.marker.position.lerp(w.target, 1 - Math.exp(-dt * (has ? 32 : 2)));
    w.marker.quaternion.copy(this.camera.quaternion);
    w.marker.scale.setScalar(0.6 + w.charge * 0.12);
    w.hiddenFor = Math.max(0, w.hiddenFor - dt);
    const goal = has && w.hiddenFor <= 0 ? MARKER_OPACITY : 0;
    w.opacity += (goal - w.opacity) * (1 - Math.exp(-dt * (goal === 0 ? 14 : 6)));
    w.color.copy(w.baseTint).lerp(w.chargeColor, w.charge);
    const p = this.encounter.player;
    const life = this.encounter.currentLevel ? THREE.MathUtils.clamp(p.health / p.maxHealth, 0, 1) : 1;
    w.ring.uniforms.uBase.value.copy(w.baseTint).lerp(ASH_TINT, (1 - life) * 0.5);
    w.ring.uniforms.uOpacity.value = w.opacity;
    w.ring.uniforms.uProgress.value = w.charge;
    w.ring.uniforms.uCharge.value.copy(w.chargeColor);
    w.marker.visible = w.opacity > 0.01;
  }

  private resize = (): void => {
    // A new size changes what a frame costs: the governor starts its window again.
    this.governor?.reset();
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const ratio = this.renderer.getPixelRatio();
    INK.uResolution.value.set(w * ratio, h * ratio);
    this.post?.setSize(w, h, ratio);
    this.particles.setProjection(h, this.camera.fov, ratio);
    this.mist.setProjection(h, this.camera.fov, ratio);
  };
}

/**
 * `?q=ratio,shadows,smaa,ink,post` (for example `?q=1,0,1,1,1`) holds one exact level: for isolating
 * what each trade costs on a device. Only the URL can set it; it is never remembered.
 */
function customLevel(): QualityLevel[] | null {
  const q = new URLSearchParams(window.location.search).get('q');
  if (!q) return null;
  const [ratio, shadows, smaa, ink, post] = q.split(',').map(Number);
  if (!Number.isFinite(ratio) || ratio <= 0) return null;
  const on = (v: number | undefined) => v === undefined || Number.isNaN(v) ? true : v !== 0;
  return [{ ratio: Math.min(3, ratio), shadows: on(shadows), smaa: on(smaa), ink: on(ink), post: on(post) }];
}

function readGraphicsMode(): GraphicsMode {
  const forced = new URLSearchParams(window.location.search).get('quality');
  const value = forced ?? loadJSON<string>(GRAPHICS_KEY);
  return GRAPHICS_MODES.includes(value as GraphicsMode) ? value as GraphicsMode : 'auto';
}

/** The GPU and screen this is: a remembered quality level belongs to that pairing. */
function deviceKey(renderer: THREE.WebGLRenderer): string {
  let gpu = 'unknown';
  try {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch { /* some browsers hide the GPU; the screen alone still keys the level */ }
  return `${gpu}|${screen.width}x${screen.height}@${window.devicePixelRatio || 1}`;
}
