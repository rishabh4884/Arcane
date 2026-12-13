import * as THREE from 'three';
import { DRAWN_LOOK } from '../world/authored.ts';
import { drawn } from '../world/render/DrawnProp.ts';
import type { Mood } from '../game/campaign.ts';
import { Character, type CharacterInput, type Design } from '../world/rig/Character.ts';
import type { CreaturePose } from '../world/rig/Rig.ts';
import { terrainHeight } from '../world/spatial.ts';
import { glowSprite, Trail } from '../world/vfx.ts';
import type { Stage, World } from '../world/World.ts';

/** `?nocutscenes` (or a benchmark run) skips every scene. */
const SKIP_ALL = typeof location !== 'undefined' && ((p) => p.has('nocutscenes') || p.has('bench'))(new URLSearchParams(location.search));

/**
 * CUTSCENES
 * ─────────
 * Every cutscene is a short film played in the living wood itself: the same rigged characters,
 * the same light and fog, a camera moving on keyframes, and words timed to the action. No video:
 * everything is built and animated in code. A scene plays through by itself; the option to move on
 * appears only when it has finished.
 */

export type V3 = readonly [number, number, number];
export interface Line { at: number; until: number; text: string; alternate?: (shot:Shot)=>string|undefined; speaker?: string; kind?: 'whisper' | 'voice' | 'caption' }
export type StorySound = 'vision' | 'bell' | 'cord' | 'strain' | 'speech' | 'laughter' | 'bone-creak' | 'wingbeat'
  | 'grael-bloom' | 'grael-gift' | 'unbinding' | 'first-bird' | 'bloomkin'
  | 'shell-tap' | 'shell-answer' | 'shell-falter' | 'rain-on-leaves' | 'widow-cry' | 'widow-pulse' | 'overtone';
export interface CameraKey { t: number; p: V3; l: V3; fov?: number; ease?: 'inOut' | 'linear' | 'out' | 'in' | 'cut' }
export interface Script {
  id: string;
  duration: number;
  mood: Mood;
  /** The place it is staged in (see world/regions.ts). */
  region?: string;
  memory?: boolean;
  fallenAt?:readonly [number,number];
  bodyYaw?:number;
  bodyScale?:number;
  sounds?: Array<{ at: number; kind: StorySound; when?: (shot:Shot)=>boolean }>;
  /** Mood to settle into while it plays (the ending turns to dawn). */
  toMood?: { mood: Mood; at: number; seconds: number };
  lines: Line[];
  title?: { at: number; until: number; name: string; subtitle: string };
  /** Fade from black at the start (default true) and to black at the end. */
  fadeIn?: number;
  fadeOut?: boolean;
  camera: CameraKey[];
  build(s: Shot): void;
  tick(s: Shot, t: number, dt: number): void;
}

interface ActorState { figure: Character; input: CharacterInput; hover: number }

const ease = (k: CameraKey['ease'], u: number): number =>
  k === 'cut' ? Number(u >= 1) : k === 'linear' ? u : k === 'out' ? 1 - (1 - u) ** 2 : k === 'in' ? u * u : u * u * (3 - 2 * u);

/** The stage for one cutscene: its actors, props, lights and camera. */
export class Shot {
  readonly root = new THREE.Group();
  readonly actors = new Map<string, ActorState>();
  readonly trails: Trail[] = [];
  afterPose?:()=>void;
  afterEntrance?:()=>void;
  entrance=1;
  returnToTrail=0;
  private tookBody=false;
  private readonly disposers: Array<() => void> = [];
  private readonly cues = new Set<string>();
  private readonly lookAt = new THREE.Vector3();
  t = 0;

  constructor(readonly stage: Stage) {
    this.root.name = 'Cutscene';
    stage.scene.add(this.root);
  }

  get camera(): THREE.PerspectiveCamera { return this.stage.camera; }

  ground(x: number, z: number): number { return this.stage.field?.ground(x,z) ?? terrainHeight(x,z); }
  at(x: number, z: number, lift = 0): THREE.Vector3 { return new THREE.Vector3(x, this.ground(x,z) + lift, z); }

  /** A prop contact in the coordinate system used by the actors in this shot. */
  landmark(name:string):THREE.Vector3|undefined {
    if(this.stage.field)return this.stage.field.landmark?.(name);
    let mark:THREE.Vector3|undefined;
    this.stage.scene.traverseVisible(node=>{
      if(!mark && node.name===name)mark=node.getWorldPosition(new THREE.Vector3());
    });
    return mark;
  }

  /** Place a character on the ground (or hovering) facing `yaw`. */
  actor(key: string, design: Design, x: number, z: number, yaw = 0, hover = 0, seed = Math.random()): Character {
    const survivor=!this.tookBody && this.stage.fall?.figure.design===design ? this.stage.fall.figure : undefined;
    const figure=survivor ?? new Character(design,seed);
    if(survivor){this.tookBody=true;this.stage.fall!.floor=this.ground(x,z);}
    figure.group.position.copy(this.at(x, z));
    figure.setYaw(yaw);
    return this.adopt(key,figure,hover);
  }

  adopt(key:string,figure:Character,hover=0):Character {
    this.root.add(figure.group);
    this.actors.set(key, {
      figure, hover,
      input: { pose: 'idle', progress: 0, attack: '', velocity: new THREE.Vector3(), faceYaw: figure.yaw, look: this.camera.position, groundY: figure.group.position.y },
    });
    return figure;
  }

  get(key: string): Character { return this.actors.get(key)!.figure; }

  /** Set what a character is doing this frame. */
  act(key: string, pose: CreaturePose, progress = 0, attack = ''): void {
    const a = this.actors.get(key);
    if (!a) return;
    a.input.pose = pose;
    a.input.progress = progress;
    a.input.attack = attack;
  }

  face(key: string, yaw: number | null): void { const a = this.actors.get(key); if (a) a.input.faceYaw = yaw; }
  look(key: string, at: THREE.Vector3): void { const a = this.actors.get(key); if (a) a.input.look = at; }
  hover(key: string, height: number): void { const a = this.actors.get(key); if (a) a.hover = height; }

  /** Walk (or glide) a character from one point to another between two times, facing its way. */
  travel(key: string, from: readonly [number, number], to: readonly [number, number], t0: number, t1: number, faceTravel = true): void {
    const a = this.actors.get(key);
    if (!a) return;
    const u = THREE.MathUtils.clamp((this.t - t0) / (t1 - t0), 0, 1);
    // Short acceleration and braking phases leave a long, even travelling stride.
    const ramp = 0.16;
    const distance = u < ramp ? u*u/(2*ramp) : u > 1-ramp ? 1-ramp-(1-u)**2/(2*ramp) : u-ramp/2;
    const fraction = distance/(1-ramp);
    const x = from[0] + (to[0] - from[0]) * fraction, z = from[1] + (to[1] - from[1]) * fraction;
    a.figure.group.position.set(x, this.ground(x,z), z);
    const moving = this.t > t0 && this.t < t1;
    const speed = Math.hypot(to[0] - from[0], to[1] - from[1]) / (t1 - t0);
    if (moving) {
      const rate = Math.min(1,u/ramp,(1-u)/ramp)/((t1-t0)*(1-ramp));
      a.input.velocity.set((to[0]-from[0])*rate,0,(to[1]-from[1])*rate);
      if (faceTravel && speed > 0.05) a.input.faceYaw = Math.atan2(to[0] - from[0], to[1] - from[1]);
      if (a.input.pose === 'idle') a.input.pose = 'walk';
    } else a.input.velocity.set(0, 0, 0);
  }

  /** A small drifting light with a tail. */
  lumen(color: THREE.ColorRepresentation, size = 0.35): { sprite: THREE.Sprite; trail: Trail; place(p: THREE.Vector3): void } {
    const sprite = glowSprite(color, size, undefined, 1);
    const trail = new Trail(color, size * 0.25, 0.6, 32, 1);
    this.root.add(sprite, trail.mesh);
    this.trails.push(trail);
    return { sprite, trail, place: (p) => { sprite.position.copy(p); trail.push(p); } };
  }

  add<T extends THREE.Object3D>(object: T): T { this.root.add(object); return DRAWN_LOOK ? drawn(object) : object; }
  onDispose(fn: () => void): void { this.disposers.push(fn); }
  cue(key: string, run: () => void): void {
    if (this.cues.has(key)) return;
    this.cues.add(key);
    run();
  }

  /** Interpolate the camera through its keys. */
  camera_(keys: readonly CameraKey[], t: number): void {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const a = keys[i], b = keys[Math.min(keys.length - 1, i + 1)];
    const u = b.t > a.t ? ease(b.ease, THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1)) : 1;
    const cam = this.camera;
    cam.position.set(a.p[0] + (b.p[0] - a.p[0]) * u, a.p[1] + (b.p[1] - a.p[1]) * u, a.p[2] + (b.p[2] - a.p[2]) * u);
    this.lookAt.set(a.l[0] + (b.l[0] - a.l[0]) * u, a.l[1] + (b.l[1] - a.l[1]) * u, a.l[2] + (b.l[2] - a.l[2]) * u);
    if(this.stage.field){
      this.stage.field.aim?.(cam.position,this.lookAt);
      // Hold the lens above uphill terrain without moving the action off its mark.
      cam.position.y=Math.max(cam.position.y,this.ground(cam.position.x,cam.position.z)+.43);
    }
    const fov = (a.fov ?? 50) + ((b.fov ?? a.fov ?? 50) - (a.fov ?? 50)) * u;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.lookAt(this.lookAt);
    cam.updateMatrixWorld(true);
    if(this.entrance<1 || this.returnToTrail>0)this.stage.fall?.mixCamera(cam,Math.min(this.entrance,1-this.returnToTrail));
  }

  update(dt: number): void {
    for (const a of this.actors.values()) {
      const p = a.figure.group.position;
      a.input.groundY = this.ground(p.x,p.z) + a.hover;
      const fall=this.stage.fall;
      if(fall?.figure===a.figure && this.entrance<1){
        const extra=a.input.extra;
        a.figure.update(dt,{...a.input,continuous:true,extra:anim=>{
          extra?.(anim);fall.act(anim,this.entrance);
        }});
      }else a.figure.update(dt,a.input);
      // The rig acts in the shot's frame. Mist and the edge of a dissolve
      // compare against world-space vertices once the field is placed back
      // on the trail. On a downhill kill that difference can cover a gnome.
      const worldY=this.stage.field?.worldY;
      if(worldY){
        const u=a.figure.u;
        u.uGroundY.value=worldY(a.input.groundY);
        u.uHeight.value=a.figure.design.height*a.figure.group.scale.y*(worldY(1)-worldY(0));
      }
      a.figure.lift.position.y += a.hover;
    }
    this.afterPose?.();
    this.afterPose=undefined;
    if(this.entrance<1)this.stage.fall?.mixPose(this.entrance);
    this.afterEntrance?.();
    this.afterEntrance=undefined;
    for (const t of this.trails) t.update(dt, this.camera.position);
  }

  settleOnTrail(skipped=false):void {
    const body=this.stage.fall?.figure, keep=this.stage.keep;
    if(!body || !keep || (body.fade>=.97 && !body.bellStaff && !body.club))return;
    if(skipped){
      if(!body.club?.settled)return;
      body.group.visible=false;
    }
    const remains=new THREE.Group(),figures:Character[]=[];
    this.stage.scene.add(remains);
    for(const [key,a] of this.actors){
      if(a.figure!==body && a.figure.kind!=='egg')continue;
      this.actors.delete(key);remains.attach(a.figure.group);figures.push(a.figure);
    }
    if(body.bellStaff)remains.attach(body.bellStaff.staff);
    if(body.club)remains.attach(body.club.root);
    keep(remains,()=>{for(const f of figures)f.dispose();remains.removeFromParent();});
  }

  dispose(): void {
    for (const fn of this.disposers) fn();
    for (const a of this.actors.values()) a.figure.dispose();
    for (const t of this.trails) t.dispose();
    this.root.traverse((o) => {
      // Figures share their baked bodies with the rest of the game; only props are freed here.
      if (o instanceof THREE.SkinnedMesh) return;
      if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
        if (!(o instanceof THREE.Sprite)) o.geometry?.dispose();
        const m = o.material as THREE.Material | THREE.Material[];
        (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      }
    });
    this.root.removeFromParent();
  }
}

/** Plays scripts over the world, with letterbox, words, titles and a Continue that waits for the end. */
export class CutscenePlayer {
  private readonly el = document.createElement('section');
  private readonly lines = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly fade = document.createElement('div');
  private readonly skip = document.createElement('button');
  private readonly progress = document.createElement('span');
  private playing = false;
  /** Ends the scene that is playing (Skip, Escape). */
  private finishNow: (() => void) | null = null;

  constructor(private readonly world: World, private readonly onUi?: (kind: 'select' | 'story') => void,
    private readonly onSound?: (kind: StorySound) => void) {
    this.el.className = 'cutscene';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'polite');
    const top = document.createElement('div'); top.className = 'cut-bar cut-bar--top';
    const bottom = document.createElement('div'); bottom.className = 'cut-bar cut-bar--bottom';
    this.lines.className = 'cut-lines';
    this.title.className = 'cut-title';
    this.fade.className = 'cut-fade';
    // Any scene can be skipped: a quiet button in the corner, or Escape.
    this.skip.className = 'cut-skip';
    this.skip.type = 'button';
    this.skip.textContent = 'Skip';
    this.skip.setAttribute('aria-label', 'Skip this scene (Esc)');
    this.skip.onclick = () => { this.onUi?.('select'); this.finishNow?.(); };
    this.progress.className = 'cut-progress';
    bottom.append(this.progress);
    this.el.append(top, bottom, this.lines, this.title, this.fade, this.skip);
    document.body.append(this.el);
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.repeat || !this.playing || !this.finishNow) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.finishNow();
    }, { capture: true });
  }

  get active(): boolean { return this.playing; }

  async play(script: Script, atEncounter = false): Promise<void> {
    if (this.playing) return Promise.resolve();
    // `?nocutscenes` (and benchmark runs) go straight from level to level.
    if (SKIP_ALL) return Promise.resolve();
    this.playing = true;
    if (script.memory) {
      document.body.classList.add('vision-onset');
      this.world.shake(0.65);
      this.onSound?.('vision');
      await new Promise<void>((resolve) => window.setTimeout(resolve, 950));
      document.body.classList.remove('vision-onset');
    }
    document.body.classList.add('is-cutscene');
    this.el.hidden = false;
    this.el.dataset.scene = script.id;
    this.lines.replaceChildren();
    this.title.replaceChildren();
    this.onUi?.('story');
    // The scene's own painted backgrounds start loading at once; the opening fade covers them.
    const stage = this.world.beginCinematic(atEncounter ? script.fallenAt : undefined,script.camera,script.bodyYaw,script.bodyScale);
    const backgrounds = stage.field ? Promise.resolve() : Promise.race([this.world.preparePaintedShots(script.id), new Promise<void>((r) => window.setTimeout(r, 4000))]);
    if(!stage.fall)stage.setMood(script.mood, 0.01);
    if(!stage.field) this.world.setRegion(script.region ?? 'edge');
    const shot = new Shot(stage);
    script.build(shot);
    const fadeIn = script.fadeIn ?? 1.4;
    let elapsed=0;
    let last = performance.now();
    let raf = 0;
    let shownLines = new Set<number>();
    let titleShown = false;
    return new Promise((resolve) => {
      let finished = false;
      const finish = (natural=false) => {
        if (finished) return;
        finished = true;
        this.finishNow = null;
        cancelAnimationFrame(raf);
        this.fade.style.opacity = natural && stage.fall?'0':'1';
        window.setTimeout(() => {
          shot.settleOnTrail(!natural);
          shot.dispose();
          this.world.releasePaintedShots();
          this.world.endCinematic();
          this.el.hidden = true;
          this.fade.style.opacity = '0';
          document.body.classList.remove('is-cutscene');
          this.playing = false;
          resolve();
        },natural && stage.fall?0:650);
      };
      this.finishNow = finish;
      const loop = () => {
        const now = performance.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        // After the end the scene keeps breathing (actors idle, camera holds) until you move on.
        elapsed+=dt;
        shot.entrance=stage.fall ? Math.min(1,elapsed/stage.fall.duration) : 1;
        shot.t=Math.min(Math.max(0,elapsed-(stage.fall?.duration??0)),script.duration+30);
        const t = Math.min(shot.t, script.duration);
        shot.returnToTrail=stage.fall?Math.min(1,Math.max(0,shot.t-script.duration)/1.45):0;
        stage.field?.begin();
        shot.camera_(script.camera, t);
        script.tick(shot, t, dt);
        shot.update(dt);
        stage.field?.finish();
        script.sounds?.forEach(({ at, kind, when }, i) => {
          if (t >= at) shot.cue(`sound-${i}`, () => {if(!when || when(shot))this.onSound?.(kind);});
        });
        if (script.toMood && t >= script.toMood.at && !shownLines.has(-1)) { shownLines.add(-1); stage.setMood(script.toMood.mood, script.toMood.seconds); }
        // Words.
        script.lines.forEach((line, i) => {
          if (t >= line.at && t < line.until && !shownLines.has(i)) {
            shownLines.add(i);
            if (line.kind === 'whisper') this.onSound?.('speech');
            const p = document.createElement('p');
            p.className = `cut-line cut-line--${line.kind ?? 'voice'}`;
            if (line.speaker) { const s = document.createElement('span'); s.className = 'cut-speaker'; s.textContent = line.speaker; p.append(s); }
            p.append(document.createTextNode(line.alternate?.(shot) ?? line.text));
            p.dataset.until = String(line.until);
            this.lines.replaceChildren(p);
          }
        });
        for (const p of Array.from(this.lines.children) as HTMLElement[]) if (t >= Number(p.dataset.until)) p.classList.add('leaving');
        if (script.title) {
          if (!titleShown && t >= script.title.at) {
            titleShown = true;
            const name = document.createElement('h2'); name.textContent = script.title.name;
            const sub = document.createElement('p'); sub.textContent = script.title.subtitle;
            this.title.replaceChildren(name, sub);
            this.title.classList.add('shown');
          }
          if (t >= script.title.until) this.title.classList.remove('shown');
        }
        const fadeOut = script.fadeOut ? Math.min(1, Math.max(0, (t - (script.duration - 1.2)) / 1.2)) : 0;
        this.fade.style.opacity = String(Math.max(stage.fall ? 0 : Math.max(0, 1 - t / fadeIn), fadeOut));
        this.progress.style.transform = `scaleX(${t / script.duration})`;
        if (shot.t >= script.duration + (stage.fall?1.45:0)) { finish(true); return; }
        raf = requestAnimationFrame(loop);
      };
      // Held in black until the scene's backgrounds are in.
      this.fade.style.opacity = stage.fall?'0':'1';
      void backgrounds.then(() => { if (finished) return; last = performance.now(); loop(); });
    });
  }
}
