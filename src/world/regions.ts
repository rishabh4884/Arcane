import { cookyard, patchedShelter } from './goblinCamp.ts';
import { hearth } from './LanternLighting.ts';
import * as THREE from 'three';
import { DRAWN_LOOK, PAINTED_WORLD } from './authored.ts';
import { drownedChapel, heraldPerch, Paint } from './landmarkArt.ts';
import { drawn } from './render/DrawnProp.ts';
import { INK } from './render/InkPaint.ts';
import { MIST_TINT } from './LanternLighting.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { butterflies, flowerField, hangingLantern, lanternFlower, rootThrone } from '../cutscene/cast.ts';
import { LEVELS, type LevelDef, type Mood } from '../game/campaign.ts';
import type { ForestEnvironment } from './ForestEnvironment.ts';
import type { Particle, ParticleSystem } from './particles.ts';
import { ellipsoid, fbm3, lathe, mulberry, tube, type V3 } from './rig/Body.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { terrainHeight, type Obstacle } from './spatial.ts';
import { glowSprite } from './vfx.ts';

/**
 * REGIONS
 * ───────
 * The caster never walks, but the wood moves around them. Each chapter is its own place: the
 * mossy Hushed Edge, the drowned Mirefen with its black water and reeds, the Lantern Deeps under
 * arches of giant roots hung with lanterns and glowworms, and the ash-pale birches of the Unlit
 * Throne. Within a chapter the wood grows denser and darker level by level, and named levels carry
 * their own set pieces: a market, a war camp, a bower of cocoons, a drowned chapel, an orchard of
 * bone, webs, a field of bells, the throne itself.
 */

export type RegionKey = 'edge' | 'fen' | 'deeps' | 'throne' | 'dawn';
export type SetPiece =
  | 'stile' | 'market' | 'warcamp' | 'bower' | 'chapel' | 'coils' | 'heartwood' | 'gallery' | 'lanterns' | 'coldfire'
  | 'orchard' | 'antlerhall' | 'loom' | 'bellfields' | 'origin' | 'lastflower' | 'throne';

export interface RegionSpec { key: RegionKey; depth: number; set?: SetPiece; seed: number; route?: 'aisle' | 'grove' | 'canopy' }

const SETS: Partial<Record<number, SetPiece>> = {
  5: 'stile', 8: 'market', 9: 'warcamp', 10: 'bower', 15: 'chapel', 19: 'coils', 20: 'heartwood', 22: 'gallery',
  24: 'lanterns', 25: 'coldfire', 26: 'orchard', 29: 'antlerhall', 30: 'loom', 33: 'bellfields', 35: 'origin', 36: 'lastflower', 39: 'bellfields', 40: 'throne',
};
const CHAPTER_REGION: Record<number, RegionKey> = { 1: 'edge', 2: 'fen', 3: 'deeps', 4: 'throne' };

export function regionFor(level: LevelDef): RegionSpec {
  const last = LEVELS.find((candidate) => candidate.chapter === level.chapter && candidate.kind === 'final')!.index;
  const set = SETS[level.legacyId ?? 0];
  const route = !set && !level.trial && level.id > 1
    ? level.name === 'The Wood Without Sky' || level.index % 4 === 3 ? 'canopy'
      : level.index % 3 === 0 ? 'grove' : 'aisle'
    : undefined;
  return { key: CHAPTER_REGION[level.chapter], depth: (level.index - 1) / (last - 1), set, seed: level.id * 7919, route };
}

/** Regions for cutscenes and the menu, by name. */
export function namedRegion(name: string): RegionSpec {
  const sets: Record<string, RegionSpec> = {
    edge: { key: 'edge', depth: 0.2, seed: 11 }, bower: { key: 'edge', depth: 0.9, set: 'bower', seed: 10 },
    fen: { key: 'fen', depth: 0.4, seed: 14 }, heartwood: { key: 'fen', depth: 1, set: 'heartwood', seed: 20 },
    deeps: { key: 'deeps', depth: 0.3, seed: 21 }, loom: { key: 'deeps', depth: 1, set: 'loom', seed: 30 },
    origin: { key: 'throne', depth: 0.4, set: 'origin', seed: 35 }, throne: { key: 'throne', depth: 1, set: 'throne', seed: 40 },
    dawn: { key: 'dawn', depth: 0, seed: 41 },
    bellfields: { key: 'throne', depth: 0.63, set: 'bellfields', seed: 39 },
    bellrest: {key:'throne',depth:.64,seed:39},
    antlerhall: { key: 'deeps', depth: 0.85, set: 'antlerhall', seed: 29 },
    coils: { key: 'fen', depth: 0.9, set: 'coils', seed: 19 },
  };
  return sets[name] ?? sets.edge;
}

interface Look { trees: [number, number, number]; distant: string; ground: string; grass: [number, number, number]; grassHeight: number; light: Partial<Record<keyof typeof FIGURE_LIGHT, string>> }
const LOOKS: Record<RegionKey, Look> = {
  edge: { trees: [1, 1, 1], distant: '#bdcfc2', ground: '#ffffff', grass: [1, 1, 1], grassHeight: 1, light: { uSky: '#30444a', uGround: '#151c18', uFillColor: '#dcc6a2', uMoonColor: '#a9cadc', uRim: '#a6d6d6', uAir: '#26302f' } },
  fen: { trees: [0.72, 0.86, 0.7], distant: '#8ea489', ground: '#5d6e56', grass: [0.78, 1.0, 0.72], grassHeight: 0.1, light: { uSky: '#2c4436', uGround: '#111a12', uFillColor: '#cfd0a0', uMoonColor: '#a7d2b4', uRim: '#a6dcc0', uAir: '#22302a' } },
  deeps: { trees: [0.55, 0.6, 0.82], distant: '#5e6684', ground: '#5a5f78', grass: [0.55, 0.66, 0.95], grassHeight: 0, light: { uSky: '#262c46', uGround: '#0d0f18', uFillColor: '#c9b48e', uMoonColor: '#98a8e0', uRim: '#a4b4ff', uAir: '#1b1e2c' } },
  throne: { trees: [1.3, 1.3, 1.32], distant: '#c8c6c2', ground: '#b4aea6', grass: [0.82, 0.8, 0.72], grassHeight: 0.32, light: { uSky: '#3c3f44', uGround: '#18181a', uFillColor: '#d8d0c4', uMoonColor: '#c8d0dc', uRim: '#d8dde6', uAir: '#2a2a2e' } },
  dawn: { trees: [1.15, 1.2, 1.05], distant: '#d6e6c8', ground: '#e0ead0', grass: [1.15, 1.3, 0.9], grassHeight: 1, light: { uSky: '#8aa8a8', uGround: '#3a4a30', uFillColor: '#ffe6b8', uMoonColor: '#fff2d8', uRim: '#fff0c8', uAir: '#9ab8a4' } },
};

export const REGION_MOOD: Record<RegionKey, Mood> = { edge: 'edge', fen: 'fen', deeps: 'deeps', throne: 'throne', dawn: 'dawn' };

/* ─────────────────────────────── helpers ─────────────────────────────── */

const CENTRE = new THREE.Vector3(0, 0, -12);

/** Keep only position and normal so different builders can be merged into one draw. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  if (!g.getIndex()) { const n = g.attributes.position.count; g.setIndex(Array.from({ length: n }, (_, i) => i)); }
  return g;
}

function std(color: THREE.ColorRepresentation, o: { rough?: number; emissive?: THREE.ColorRepresentation; flat?: boolean; side?: THREE.Side } = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.92, metalness: 0, emissive: o.emissive ?? '#000000', flatShading: o.flat ?? false, side: o.side ?? THREE.FrontSide });
}

/** Carve noise relief into a prop (rock, bark) after it is built. */
function rough(g: THREE.BufferGeometry, amp: number, freq: number, stretch = 1): THREE.BufferGeometry {
  g.computeVertexNormals();
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = (fbm3(x * freq, y * freq * stretch, z * freq, 3) - 0.5) * 2 * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
}

/** A point in a ring around the clearing, clear of the caster and (for tall things) of the lanes. */
function ringPoint(rng: () => number, rMin: number, rMax: number, tall: boolean, ground = terrainHeight): THREE.Vector3 {
  for (let k = 0; k < 40; k++) {
    const a = rng() * Math.PI * 2, r = rMin + rng() * (rMax - rMin);
    const x = CENTRE.x + Math.cos(a) * r, z = CENTRE.z + Math.sin(a) * r;
    if (Math.hypot(x, z - 17) < 6) continue;
    if (tall && Math.abs(x) < 7 && z > -26 && z < 16) continue;
    return new THREE.Vector3(x, ground(x, z), z);
  }
  return new THREE.Vector3(18, ground(18, -12), -12);
}

/** Rows flanking the clearing on both sides, where tall props frame the fight without hiding it. */
function flankPoint(rng: () => number, near = 8, far = 17): THREE.Vector3 {
  const side = rng() < 0.5 ? -1 : 1;
  const x = side * (near + rng() * (far - near)), z = 12 - rng() * 44;
  return new THREE.Vector3(x, terrainHeight(x, z), z);
}

function placeInstances(mesh: THREE.InstancedMesh, points: THREE.Vector3[], rng: () => number, scale: [number, number], tilt = 0.15): void {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  points.forEach((p, i) => {
    e.set((rng() - 0.5) * tilt, rng() * Math.PI * 2, (rng() - 0.5) * tilt);
    s.setScalar(scale[0] + rng() * (scale[1] - scale[0]));
    mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
  });
  mesh.instanceMatrix.needsUpdate = true;
}

/* ─────────────────────────────── the region set ─────────────────────────────── */

/** The drawn figures' light in each region: lit, mid, shade, rim. */
export const INK_LIGHT: Record<RegionKey, [string, string, string, string]> = {
  edge: ['#f2dcc0', '#a9a6b2', '#4f5d7a', '#d6e6f2'],
  fen: ['#e6dcb4', '#a3a898', '#46584e', '#c8e6d4'],
  deeps: ['#c9b896', '#7c8296', '#2c3448', '#a4c8e0'],
  throne: ['#e6e0d8', '#a4a2aa', '#4a4a58', '#dce0ea'],
  dawn: ['#fff0d4', '#d2c6aa', '#7a8a7c', '#fff2c8'],
};

export function paintedAir(key: RegionKey): string {
  return key === 'edge' && PAINTED_WORLD ? '#3e5a56' : LOOKS[key].light.uAir!;
}

const MIST_TINTS: Record<RegionKey, string> = { edge: '#ffffff', fen: '#f2fff0', deeps: '#6f8a94', throne: '#e8e4f0', dawn: '#ffe6c4' };

export class Regions {
  private readonly routeObstacles: Obstacle[] = [];
  readonly group = new THREE.Group();
  private current = '';
  private borrowed?: Regions;
  private animated: Array<(t: number, dt: number) => void> = [];
  private time = 0;
  private nurserySilk?: { lattice:THREE.LineBasicMaterial; leads:THREE.LineBasicMaterial; remnants:THREE.LineBasicMaterial };

  setNurserySilk(offset:number):void {
    if(!this.nurserySilk)return;
    const distance=Math.abs(offset), fade=1-THREE.MathUtils.smoothstep(distance,1.04,1.49);
    this.nurserySilk.lattice.opacity=.37*(1-THREE.MathUtils.smoothstep(distance,.18,.84));
    this.nurserySilk.leads.opacity=.39*fade*(1-THREE.MathUtils.smoothstep(offset,.1,.74));
    this.nurserySilk.remnants.opacity=.32*fade*THREE.MathUtils.smoothstep(offset,-.72,-.12);
  }

  constructor(private readonly env: ForestEnvironment, private readonly particles: ParticleSystem, private readonly mist: ParticleSystem) {
    this.group.name = 'Region';
  }

  get key(): string { return this.current; }

  apply(spec: RegionSpec, prepared?: Regions): void {
    const id = `${spec.key}:${spec.set ?? ''}:${spec.seed}:${spec.route ?? ''}`;
    if (id === this.current && prepared === this.borrowed) return;
    this.clear();
    this.current = id;
    const look = LOOKS[spec.key];
    // Deeper into a chapter, the wood itself darkens a little.
    const darken = 1 - spec.depth * 0.18;
    this.env.setTint(new THREE.Color(...look.trees).multiplyScalar(darken), new THREE.Color(look.distant).multiplyScalar(darken), new THREE.Color(look.ground).multiplyScalar(darken), new THREE.Color(...look.grass).multiplyScalar(darken), look.grassHeight);
    for (const [k, c] of Object.entries(look.light)) (FIGURE_LIGHT as Record<string, { value: THREE.Color }>)[k].value.set(c);
    // In the painted Edge, figures sink into the painting's own air.
    if (PAINTED_WORLD && spec.key === 'edge') FIGURE_LIGHT.uAir.value.set('#3e5a56');
    if (PAINTED_WORLD) this.env.paintRegion(spec.key, darken);
    // The mist takes the region's air: near-black teal in the Deeps, warm and pale at dawn.
    MIST_TINT.value.set(MIST_TINTS[spec.key]);
    // Figures and props are drawn in the region's light.
    const ink = INK_LIGHT[spec.key];
    INK.uLitColor.value.set(ink[0]); INK.uMidColor.value.set(ink[1]); INK.uShadeColor.value.set(ink[2]); INK.uRimColor.value.set(ink[3]);
    INK.uDaylight.value = spec.key === 'dawn' ? 1 : 0;
    if (prepared) {
      this.borrowed = prepared;
      this.group.add(prepared.group);
    } else {
      this.buildDressing(spec);
    }
  }

  /** Build the fixed chapter scenery while the loading image is up. Lighting
   * belongs to the currently visible region and is only applied on entry. */
  buildDressing(spec: RegionSpec): void {
    const rng = mulberry(spec.seed);
    // Pure painted backdrops have their water, reeds and birches in the painting.
    // Named sets and cut-out mode still run the original seeded layout in full.
    const backdrop = PAINTED_WORLD && !spec.set && !spec.route;
    if (backdrop && spec.key === 'throne') this.ashFall();
    else if (backdrop && spec.key === 'fen') this.fenLights();
    else {
      const build = { edge: this.edge, fen: this.fen, deeps: this.deeps, throne: this.throne, dawn: this.dawn }[spec.key];
      build.call(this, rng, spec.depth);
      if (PAINTED_WORLD) this.dropProps();
    }
    if (spec.set) this.set(spec.set, rng);
    if (spec.route) this.trail(spec, spec.route, rng);
    if (DRAWN_LOOK) drawn(this.group);
  }

  placeLandmark(piece:SetPiece, seed:number, matrix:THREE.Matrix4):void {
    // Props are authored in clearing coordinates. Sample the terrain under
    // each final footprint, including the scale of pocket-sized landmarks.
    const m=matrix.elements;
    const ground=(x:number,z:number)=>(terrainHeight(m[0]*x+m[8]*z+m[12],m[2]*x+m[10]*z+m[14])-m[13])/m[5];
    this.set(piece,mulberry(seed),ground);
    if (DRAWN_LOOK) drawn(this.group);
    this.group.applyMatrix4(matrix);
  }

  update(dt: number): void {
    this.borrowed?.update(dt);
    this.time += dt;
    for (const fn of this.animated) fn(this.time, dt);
  }

  clear(): void {
    // Prepared chapters belong to the trail for the life of the world.
    this.borrowed?.group.removeFromParent();
    this.borrowed = undefined;
    for (const obstacle of this.routeObstacles) {
      const index = this.env.obstacles.indexOf(obstacle);
      if (index >= 0) this.env.obstacles.splice(index, 1);
    }
    this.routeObstacles.length = 0;
    this.animated = [];
    this.nurserySilk=undefined;
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        const m = o.material as THREE.Material | THREE.Material[];
        (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      } else if (o instanceof THREE.Sprite) o.material.dispose();
    });
    this.group.clear();
    this.current = '';
  }

  private add<T extends THREE.Object3D>(o: T): T { this.group.add(o); return o; }

  private trail(spec: RegionSpec, route: NonNullable<RegionSpec['route']>, rng: () => number): void {
    const trunks: THREE.BufferGeometry[] = [], crowns: THREE.BufferGeometry[] = [];
    const colors: Record<Exclude<RegionKey, 'dawn'>, [string, string]> = {
      edge: ['#594b38', '#495b38'], fen: ['#676956', '#3d5041'],
      deeps: ['#4b3937', '#3b4940'], throne: ['#868076', '#3f4443'],
    };
    const [bark, leaves] = colors[spec.key === 'dawn' ? 'edge' : spec.key];
    const closed = route === 'canopy';
    const count = closed ? 8 : route === 'grove' ? 6 : 4;
    for (let i = 0; i < count; i++) {
      const sign = i % 2 === 0 ? -1 : 1;
      const z = 12 - Math.floor(i / 2) * (closed ? 7.9 : 11.4) + (rng() - 0.5) * 4;
      const x = sign * ((closed ? 5.4 : route === 'grove' ? 8.7 : 11.5) + rng() * 2.7);
      const base = terrainHeight(x, z), height = 8 + rng() * 4.5, radius = 0.52 + rng() * 0.55;
      const lean = -sign * (closed ? 2.1 + rng() * 1.9 : (rng() - 0.3) * 1.9);
      const top: V3 = [x + lean, base + height, z - 1.2];
      trunks.push(rough(tube([[x, base - 0.18, z], [x + lean * 0.14, base + 2, z + 0.25], [x + lean * 0.53, base + height * 0.62, z], top], [radius * 1.42, radius, radius * 0.55, 0.075], { radial: 12, segments: 16 }), radius * 0.13, 1.35, 0.38));
      for (let j = 0; j < 4; j++) {
        const a = j * Math.PI * 0.5 + rng(), length = 1.25 + rng() * 1.4;
        const tx = x + Math.cos(a) * length, tz = z + Math.sin(a) * length;
        trunks.push(tube([[x, base + radius * 0.78, z], [(tx + x) * 0.5, base + radius * 0.28, (tz + z) * 0.5], [tx, terrainHeight(tx, tz) - 0.06, tz]], [radius * 0.42, radius * 0.24, 0.025], { radial: 7, segments: 8 }));
      }
      for (let j = 0; j < 3; j++) {
        const delta = (j - 0.9) * (closed ? 2.1 : 1.7);
        const from: V3 = [x + lean * 0.57, base + height * (0.63 + j * 0.07), z - j * 0.17];
        const end: V3 = [top[0] + delta, top[1] - 0.7 + rng() * 0.9, top[2] + (rng() - 0.5) * 3];
        trunks.push(tube([from, [(from[0] + end[0]) * 0.5, end[1] - 0.5, from[2]], end], [radius * 0.34, radius * 0.16, 0.032], { radial: 8, segments: 10 }));
        if (spec.key !== 'fen' || closed) {
          crowns.push(ellipsoid(end, [2.3 + rng(), 1.16 + rng() * 0.65, 2.3 + rng()], { widthSegments: 16, heightSegments: 11,
            deform: (d, p) => p.multiplyScalar(1 + 0.11 * Math.sin(d.x * 7.8 + i) * Math.cos(d.z * 6.5 + j) + 0.08 * Math.sin(d.y * 9.2 + i * 0.6)) }));
        }
      }
      const obstacle = { x, z, radius, height };
      this.routeObstacles.push(obstacle);
      this.env.obstacles.push(obstacle);
    }
    this.merged(trunks, std(bark));
    this.merged(crowns, std(leaves));
  }

  private dropProps(): void {
    for (const o of [...this.group.children]) {
      if (!(o instanceof THREE.Mesh)) continue;
      this.group.remove(o);
      o.geometry.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    }
  }

  private merged(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh | null {
    if (!parts.length) return null;
    const g = mergeGeometries(parts.map(plain), false);
    parts.forEach((p) => p.dispose());
    if (!g) return null;
    const mesh = new THREE.Mesh(g, material);
    return this.add(mesh);
  }

  /* ── shared props ── */

  private ferns(rng: () => number, count: number, color: string): void {
    const fronds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const g = ellipsoid([0, 0, 0.32], [0.08, 0.012, 0.34], { widthSegments: 8, heightSegments: 4, deform: (d, p) => { p.y += (p.z + 0.34) * (p.z + 0.34) * -0.9 + 0.25 * (p.z + 0.34); p.x *= 1 - Math.abs(d.z) * 0.5; } });
      g.rotateX(-0.5).rotateY(a);
      fronds.push(plain(g));
    }
    const geometry = mergeGeometries(fronds)!;
    const mesh = new THREE.InstancedMesh(geometry, std(color, { side: THREE.DoubleSide }), count);
    const pts = Array.from({ length: count }, (_, i) => i % 5 === 0
      ? new THREE.Vector3((rng() < 0.5 ? -1 : 1) * (4 + rng() * 6), 0, 9 + rng() * 6)
      : ringPoint(rng, 9, 30, false));
    pts.forEach((p) => { p.y = terrainHeight(p.x, p.z); });
    placeInstances(mesh, pts, rng, [0.9, 1.8]);
    this.add(mesh);
  }

  private boulders(rng: () => number, count: number, stone: string, moss: string): void {
    const rocks: THREE.BufferGeometry[] = [], caps: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const p = ringPoint(rng, 10, 32, false), s = 0.5 + rng() * 1.3;
      const r = rough(ellipsoid([0, s * 0.45, 0], [s, s * 0.7, s * 0.85], { widthSegments: 12, heightSegments: 8 }), s * 0.18, 1.6 / s);
      r.rotateY(rng() * 6).translate(p.x, p.y - s * 0.15, p.z);
      rocks.push(r);
      const c = rough(ellipsoid([0, s * 0.9, 0], [s * 0.85, s * 0.22, s * 0.7], { widthSegments: 10, heightSegments: 5 }), s * 0.08, 3 / s);
      c.translate(p.x, p.y - s * 0.15, p.z);
      caps.push(c);
    }
    this.merged(rocks, std(stone, { flat: true }));
    this.merged(caps, std(moss));
  }

  private mushrooms(rng: () => number, count: number, cap: string, glow: number): void {
    const stem = plain(new THREE.CylinderGeometry(0.03, 0.045, 0.22, 7).translate(0, 0.11, 0));
    const capG = plain(lathe([[0.005, 0.3], [0.09, 0.27], [0.13, 0.22], [0.12, 0.2]], { closeTop: true, closeBottom: true, segments: 10 }));
    const stems = new THREE.InstancedMesh(stem, std('#d8ccb0'), count);
    const caps = new THREE.InstancedMesh(capG, new THREE.MeshStandardMaterial({ color: cap, emissive: cap, emissiveIntensity: glow, roughness: 0.6 }), count);
    const pts: THREE.Vector3[] = [];
    while (pts.length < count) {
      const c = ringPoint(rng, 7, 26, false);
      for (let k = 0; k < 5 && pts.length < count; k++) { const p = c.clone().add(new THREE.Vector3((rng() - 0.5) * 1.6, 0, (rng() - 0.5) * 1.6)); p.y = terrainHeight(p.x, p.z); pts.push(p); }
    }
    const r2 = mulberry(Math.floor(rng() * 1e6));
    placeInstances(stems, pts, r2, [0.6, 1.6], 0.3);
    stems.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < count; i++) { const m = new THREE.Matrix4(); stems.getMatrixAt(i, m); caps.setMatrixAt(i, m); }
    caps.instanceMatrix.needsUpdate = true;
    this.add(stems); this.add(caps);
    if (glow > 0.3) for (let i = 0; i < count; i += 4) { const s = glowSprite(cap, 0.7, undefined, 0.35 * glow); s.position.copy(pts[i]).setY(pts[i].y + 0.3); this.add(s); }
  }

  private logs(rng: () => number, count: number): void {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const p = ringPoint(rng, 10, 26, false), a = rng() * Math.PI, len = 3 + rng() * 4;
      const dx = Math.cos(a) * len / 2, dz = Math.sin(a) * len / 2;
      parts.push(rough(tube([[p.x - dx, p.y + 0.25, p.z - dz], [p.x, p.y + 0.32, p.z], [p.x + dx, p.y + 0.22, p.z + dz]], [0.32, 0.36, 0.28], { radial: 10 }), 0.05, 2.2, 0.3));
    }
    this.merged(parts, std('#3b2e22'));
  }

  private emitter(rate: number, spawn: (rng: () => number) => void): void {
    const rng = mulberry(Math.floor(Math.random() * 1e9));
    let acc = 0;
    this.animated.push((_t, dt) => { acc += dt * rate; while (acc > 1) { acc -= 1; spawn(rng); } });
  }

  /* ── chapters ── */

  private edge(rng: () => number, depth: number): void {
    // The painted Edge has its ferns, stones, toadstools and fallen logs in the painting.
    if (!PAINTED_WORLD) {
      this.ferns(rng, Math.round(70 + depth * 70), '#2f4a2c');
      this.boulders(rng, Math.round(10 + depth * 8), '#5a5f58', '#45602f');
      this.mushrooms(rng, Math.round(20 + depth * 30), '#b8452e', 0.12);
      this.logs(rng, 3 + Math.round(depth * 3));
    }
    // Fireflies drift low over the grass.
    this.emitter(6, (r) => {
      const p = ringPoint(r, 2, 26, false);
      this.particles.emit({ x: p.x, y: p.y + 0.4 + r() * 1.6, z: p.z, vx: (r() - 0.5) * 0.3, vy: 0.05, vz: (r() - 0.5) * 0.3, color: new THREE.Color('#f7d27a'), size: 0.06, sizeEnd: 0.02, ttl: 3 + r() * 2, drag: 0.3, style: 'glow', fadeIn: 0.8 });
    });
  }

  private fen(rng: () => number, depth: number): void {
    // Black water lying over the low ground, the grass standing out of it.
    const geometry = new THREE.PlaneGeometry(90, 90, 90, 90).rotateX(-Math.PI / 2).translate(0, 0, -14);
    const p = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainHeight(p.getX(i), p.getZ(i)) + 0.07);
    const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 }, uDeep: { value: new THREE.Color('#06100c') }, uSky: { value: new THREE.Color('#7f9c90') }, uMoon: { value: new THREE.Vector3(-0.34, 0.5, -0.8).normalize() } },
      vertexShader: '#include <fog_pars_vertex>\nvarying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        uniform float uTime; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uMoon; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 q = vW.xz;
          // Wind ripples and slow rings from things moving under the surface.
          vec2 g = vec2(n(q * 1.3 + uTime * 0.25) - n(q * 1.3 - vec2(0.7, 0.0) + uTime * 0.25), n(q * 1.3 + vec2(0.0, 0.7) + uTime * 0.2) - n(q * 1.3 - vec2(0.0, 0.7) - uTime * 0.21));
          g += vec2(n(q * 6.0 - uTime), n(q * 6.0 + 3.0 + uTime)) * 0.25 - 0.125;
          vec3 N = normalize(vec3(g.x * 0.35, 1.0, g.y * 0.35));
          vec3 V = normalize(cameraPosition - vW);
          float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 col = mix(uDeep, uSky * 0.55, fres);
          col += vec3(0.75, 0.9, 1.0) * pow(max(dot(R, uMoon), 0.0), 180.0) * 1.6;
          col += vec3(0.6, 0.85, 0.7) * pow(max(dot(R, uMoon), 0.0), 18.0) * 0.08;
          // Patchy: open water, then reedy mud, then dry tussocks where the grass takes over.
          float marsh = smoothstep(0.22, 0.48, n(q * 0.12) * 0.7 + n(q * 0.5) * 0.3);
          float alpha = (0.55 + 0.4 * fres) * marsh;
          gl_FragColor = vec4(col, alpha);
          #include <fog_fragment>
        }`,
    }));
    water.renderOrder = 1;
    this.add(water);
    this.animated.push((t) => { (water.material as THREE.ShaderMaterial).uniforms.uTime.value = t; });
    // Reeds and bulrushes in clumps.
    const blades: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, r = 0.06;
      blades.push(plain(tube([[Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r * 2, 0.8, Math.sin(a) * r * 2], [Math.cos(a) * r * 3.5, 1.5 + (i % 3) * 0.25, Math.sin(a) * r * 3.5]], [0.016, 0.01, 0.002], { radial: 3, segments: 5, flatten: { axis: [Math.cos(a), 0, Math.sin(a)], amount: 0.7 } })));
    }
    blades.push(plain(ellipsoid([0.1, 1.45, 0], [0.035, 0.14, 0.035], { widthSegments: 6, heightSegments: 5 })));
    const reedGeo = mergeGeometries(blades)!;
    const reedCount = Math.round(140 + depth * 120);
    const reeds = new THREE.InstancedMesh(reedGeo, std('#4f5b34', { side: THREE.DoubleSide }), reedCount);
    const pts: THREE.Vector3[] = [];
    while (pts.length < reedCount) {
      const c = ringPoint(rng, 6, 32, false);
      for (let k = 0; k < 8 && pts.length < reedCount; k++) { const q = c.clone().add(new THREE.Vector3((rng() - 0.5) * 2.4, 0, (rng() - 0.5) * 2.4)); q.y = terrainHeight(q.x, q.z); pts.push(q); }
    }
    placeInstances(reeds, pts, rng, [0.7, 1.5], 0.25);
    this.add(reeds);
    // Drowned trees: bare, leaning, pale with old water.
    const trunks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10 + Math.round(depth * 8); i++) {
      const b = i % 2 === 0 ? flankPoint(rng, 8, 20) : ringPoint(rng, 14, 34, true), lean = (rng() - 0.5) * 2.5, hgt = 6 + rng() * 6;
      const top: V3 = [b.x + lean, b.y + hgt, b.z + (rng() - 0.5) * 2];
      trunks.push(rough(tube([[b.x, b.y - 0.3, b.z], [b.x + lean * 0.3, b.y + hgt * 0.4, b.z], top], [0.45, 0.3, 0.08], { radial: 9 }), 0.06, 1.4, 0.3));
      for (let k = 0; k < 4; k++) {
        const t = 0.45 + k * 0.13, a = rng() * Math.PI * 2, len = 1.2 + rng() * 2;
        const o: V3 = [b.x + lean * t, b.y + hgt * t, b.z];
        trunks.push(tube([o, [o[0] + Math.cos(a) * len * 0.6, o[1] + len * 0.35, o[2] + Math.sin(a) * len * 0.6], [o[0] + Math.cos(a) * len, o[1] + len * 0.2, o[2] + Math.sin(a) * len]], [0.1, 0.05, 0.01], { radial: 5 }));
      }
    }
    this.merged(trunks, std('#8a917f'));
    this.boulders(rng, 8, '#4c5048', '#3f5a30');
    this.fenLights();
  }

  private fenLights(): void {
    // Fen-lights: cold green motes that wander over the water.
    this.emitter(5, (r) => {
      const q = ringPoint(r, 4, 28, false);
      this.particles.emit({ x: q.x, y: q.y + 0.3 + r() * 1.2, z: q.z, vx: (r() - 0.5) * 0.5, vy: 0.04, vz: (r() - 0.5) * 0.5, color: new THREE.Color('#b8ff9a'), size: 0.08, sizeEnd: 0.03, ttl: 4, drag: 0.2, style: 'glow', fadeIn: 1 });
    });
    this.emitter(2.5, (r) => {
      const q = ringPoint(r, 4, 30, false);
      this.mist.emit({ x: q.x, y: q.y + 0.2, z: q.z, vx: 0.2, vy: 0.02, vz: 0, color: new THREE.Color('#4c5e54'), size: 3, sizeEnd: 6, alpha: 0.12, ttl: 7, drag: 0.1, style: 'mist', fadeIn: 2 });
    });
  }

  private deeps(rng: () => number, depth: number): void {
    // Arches of giant roots close over the clearing like the roof of a cave.
    const arches: THREE.BufferGeometry[] = [], curves: THREE.CatmullRomCurve3[] = [];
    const count = 5 + Math.round(depth * 6);
    for (let i = 0; i < count; i++) {
      const z = 10 - (i / Math.max(1, count - 1)) * 44 + (rng() - 0.5) * 3, span = 18 + rng() * 10, peak = 9 + rng() * 6;
      const sx = (rng() - 0.5) * 6;
      const a = new THREE.Vector3(-span + sx, terrainHeight(-span + sx, z) - 0.5, z + (rng() - 0.5) * 6);
      const b = new THREE.Vector3(span + sx, terrainHeight(span + sx, z) - 0.5, z + (rng() - 0.5) * 6);
      const pts = [a, a.clone().lerp(b, 0.15).setY(peak * 0.7), a.clone().lerp(b, 0.5).setY(peak + rng() * 2), a.clone().lerp(b, 0.85).setY(peak * 0.75), b];
      const curve = new THREE.CatmullRomCurve3(pts);
      curves.push(curve);
      const r0 = 0.6 + rng() * 0.5;
      arches.push(rough(tube(pts.map((p) => [p.x, p.y, p.z] as V3), [r0 * 1.4, r0, r0 * 0.75, r0, r0 * 1.4], { radial: 12, segments: 40 }), r0 * 0.18, 0.9, 0.3));
    }
    this.merged(arches, std('#2c2620'));
    // Glowworms hang from the roots' undersides: thousands of small cold lights.
    const worms = Math.round(500 + depth * 600);
    const positions = new Float32Array(worms * 3), phases = new Float32Array(worms);
    for (let i = 0; i < worms; i++) {
      const c = curves[i % curves.length].getPoint(0.1 + rng() * 0.8);
      positions.set([c.x + (rng() - 0.5) * 1.6, c.y - 0.6 - rng() * 2.2, c.z + (rng() - 0.5) * 1.6], i * 3);
      phases[i] = rng() * 10;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pg.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
    const glowworms = new THREE.Points(pg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
      vertexShader: 'attribute float phase; uniform float uTime; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = 0.45 + 0.55 * (sin(uTime * 1.3 + phase) * 0.5 + 0.5); gl_PointSize = clamp(90.0 / -mv.z, 1.5, 7.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(vec3(0.55, 0.95, 1.0), pow(1.0 - d, 2.0) * vA); }',
    }));
    this.add(glowworms);
    this.animated.push((t) => { (glowworms.material as THREE.ShaderMaterial).uniforms.uTime.value = t; });
    // Lanterns on long chains from the roots.
    for (let i = 0; i < 8 + Math.round(depth * 8); i++) {
      const c = curves[i % curves.length].getPoint(0.2 + rng() * 0.6);
      const l = hangingLantern(1.5 + rng() * 3);
      l.group.position.copy(c);
      l.set(0.55 + rng() * 0.35);
      this.add(l.group);
      const ph = rng() * 6;
      this.animated.push((t) => { l.pivot.rotation.z = Math.sin(t * 0.7 + ph) * 0.06; l.pivot.rotation.x = Math.cos(t * 0.5 + ph) * 0.05; });
    }
    this.mushrooms(rng, Math.round(40 + depth * 50), '#5fe8ff', 0.9);
    this.boulders(rng, 6, '#3c3f4a', '#2f3d4a');
    this.emitter(3, (r) => {
      const q = ringPoint(r, 3, 24, false);
      this.particles.emit({ x: q.x, y: q.y + 2 + r() * 6, z: q.z, vx: 0, vy: -0.15, vz: 0, color: new THREE.Color('#9fe8ff'), size: 0.04, sizeEnd: 0.01, ttl: 6, drag: 0.1, style: 'glow', fadeIn: 1 });
    });
  }

  private throne(rng: () => number, depth: number): void {
    // Ash-pale birches marked with black, standing close.
    const bark: THREE.BufferGeometry[] = [], marks: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26 + Math.round(depth * 12); i++) {
      const b = i % 3 === 0 ? ringPoint(rng, 14, 34, true) : flankPoint(rng, 7.5, 18), hgt = 11 + rng() * 8, lean = (rng() - 0.5) * 0.8;
      bark.push(tube([[b.x, b.y - 0.4, b.z], [b.x + lean * 0.5, b.y + hgt * 0.5, b.z], [b.x + lean, b.y + hgt, b.z]], [0.32, 0.24, 0.12], { radial: 10 }));
      for (let k = 0; k < 9; k++) {
        const t = rng(), a = rng() * Math.PI * 2, y = b.y + t * hgt * 0.9;
        const r = 0.32 - t * 0.18;
        marks.push(ellipsoid([b.x + lean * t + Math.cos(a) * r * 0.92, y, b.z + Math.sin(a) * r * 0.92], [0.08 + rng() * 0.1, 0.025 + rng() * 0.03, 0.06], { widthSegments: 6, heightSegments: 4, deform: (_d, p) => p.applyAxisAngle(new THREE.Vector3(0, 1, 0), -a) }));
      }
      for (let k = 0; k < 3; k++) {
        const t = 0.6 + k * 0.12, a = rng() * Math.PI * 2, len = 1 + rng() * 1.8;
        const o: V3 = [b.x + lean * t, b.y + hgt * t, b.z];
        bark.push(tube([o, [o[0] + Math.cos(a) * len, o[1] + len * 0.6, o[2] + Math.sin(a) * len]], [0.06, 0.008], { radial: 5 }));
      }
    }
    this.merged(bark, std('#f4f1ea', { emissive: '#4a4842' }));
    this.merged(marks, std('#1c1b1a'));
    // Standing stones, each carved with a crown that someone has scratched out.
    const stones: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5 + Math.round(depth * 4); i++) {
      const p = ringPoint(rng, 13, 28, true), h = 2.5 + rng() * 2;
      const g = rough(ellipsoid([0, h * 0.5, 0], [0.7, h * 0.55, 0.35], { widthSegments: 10, heightSegments: 10 }), 0.12, 1.4);
      g.rotateY(Math.atan2(-p.x, 17 - p.z)).translate(p.x, p.y - 0.2, p.z);
      stones.push(g);
    }
    this.merged(stones, std('#7d7b77', { flat: true }));
    this.ashFall();
  }

  private ashFall(): void {
    // Ash falls without end.
    this.emitter(40, (r) => {
      if (r() < INK.uDaylight.value) return;
      const x = (r() - 0.5) * 44, z = -26 + r() * 40;
      this.mist.emit({ x, y: terrainHeight(x, z) + 6 + r() * 6, z, vx: 0.25 + (r() - 0.5) * 0.2, vy: -0.4, vz: 0.05, color: new THREE.Color('#e2dfd8'), size: 0.16, sizeEnd: 0.12, alpha: 0.9, ttl: 16, drag: 0.04, style: 'mist' });
    });
  }

  private dawn(rng: () => number): void {
    this.ferns(rng, 80, '#4f7a3c');
    this.boulders(rng, 8, '#8a8f84', '#7fa04e');
    const field = flowerField(new THREE.Vector3(0, 0, -6), 26, 1100, terrainHeight);
    field.set(1);
    this.add(field.mesh);
    this.animated.push((t) => field.set(1, t));
    const flies = butterflies(30, new THREE.Vector3(0, terrainHeight(0, -6), -6), 10);
    this.add(flies.group);
    this.animated.push((t) => flies.update(t));
    for (let i = 0; i < 12; i++) {
      const f = lanternFlower(0.8 + rng() * 0.4);
      const p = ringPoint(rng, 6, 18, false);
      f.group.position.copy(p);
      f.set(1, 1);
      this.add(f.group);
      this.animated.push((t) => f.set(1, 1, t + i * 0.8));
    }
  }

  /* ── set pieces ── */

  private landmarkParticle(particle:Particle):void {
    const p=this.group.localToWorld(new THREE.Vector3(particle.x,particle.y,particle.z));
    this.particles.emit({...particle,x:p.x,y:p.y,z:p.z});
  }

  private set(piece: SetPiece, rng: () => number, ground = terrainHeight): void {
    const wood = std('#4a3826'), cloth = std('#6a3a34', { side: THREE.DoubleSide }), stone = std('#6e6b66', { flat: true });
    switch (piece) {
      case 'stile': {
        const parts: THREE.BufferGeometry[] = [];
        for (let x = -16; x <= 16; x += 2) {
          if (Math.abs(x) < 3) continue;
          const z = -20 + Math.sin(x * 0.3) * 1.5, y = ground(x, z);
          parts.push(tube([[x, y - 0.2, z], [x + 0.05, y + 1.2, z]], [0.07, 0.06], { radial: 6 }));
          parts.push(tube([[x, y + 0.9, z], [x + 2, ground(x + 2, z) + 0.95, -20 + Math.sin((x + 2) * 0.3) * 1.5]], [0.04, 0.04], { radial: 5 }));
          parts.push(tube([[x, y + 0.45, z], [x + 2, ground(x + 2, z) + 0.5, -20 + Math.sin((x + 2) * 0.3) * 1.5]], [0.035, 0.035], { radial: 5 }));
        }
        const y0 = ground(0, -20);
        for (const [h, w] of [[0.35, 0.8], [0.7, 0.8]]) parts.push(plain(new THREE.BoxGeometry(w * 2, 0.06, 0.4).translate(0, y0 + h, -20)));
        this.merged(parts, wood);
        break;
      }
      case 'market': {
        const sites=[[-11,-8,.50],[12,-6,-.62],[-13,-18,.94],[13,-19,-.87],[-6,-27,.20],[7,-28,-.18]];
        sites.forEach(([x,z,yaw],i)=>{
          const shelter=patchedShelter(x,z,yaw,ground,i);
          this.add(shelter.group);this.animated.push(shelter.update);
        });
        break;
      }
      case 'warcamp': {
        this.add(cookyard(ground,rng));
        [[-4.7,-23.4,.91],[4.65,-26.4,-1.04],[-2.4,-31.0,.20]].forEach(([x,z,yaw],i)=>{
          const shelter=patchedShelter(x,z,yaw,ground,i+1);
          this.add(shelter.group);this.animated.push(shelter.update);
        });
        // A bonfire throwing sparks.
        const fx = 0, fz = -22, fy = ground(fx, fz);
        const flames=new THREE.Group();
        for(let i=0;i<4;i++){
          const a=i*2.37,dx=Math.cos(a)*.28,dz=Math.sin(a)*.24;
          const f=new THREE.Mesh(tube([[dx,-.04,dz],[dx*.65,.20,dz*.48],[dx+.06,.40,dz-.04],[dx-.04,.53+i*.05,dz+.05]],
            [.12,.125,.064,.004],{segments:10,radial:7}),new THREE.MeshStandardMaterial({color:i%2?'#d97739':'#ac4623',emissive:i%2?'#ffbd69':'#ef742c',emissiveIntensity:.84,roughness:1}));
          flames.add(f);
        }
        flames.position.set(fx,fy+.20,fz);this.add(flames);
        const fire = glowSprite('#ff9a4a', 1.4, undefined, 0.25);
        fire.position.set(fx,fy+.45,fz);
        this.add(fire);
        const coal=new THREE.Vector3();
        this.animated.push(t=>{
          fire.getWorldPosition(coal);
          hearth.value.set(coal.x,coal.y,coal.z,1.54+.08*Math.sin(t*4.8)+.04*Math.sin(t*9.1));
        });
        this.animated.push((t) => { fire.material.opacity=.21+.036*Math.sin(t*8);flames.children.forEach((f,i)=>{f.scale.y=.86+.14*Math.sin(t*7+i);f.rotation.z=.08*Math.sin(t*4+i);}); });
        this.emitter(30, (r) => this.landmarkParticle({ x: fx + (r() - 0.5) * 0.8, y: fy + 0.4, z: fz + (r() - 0.5) * 0.8, vx: (r() - 0.5) * 0.6, vy: 1.6 + r() * 1.5, vz: (r() - 0.5) * 0.6, color: new THREE.Color(r() < 0.5 ? '#ff8a3d' : '#ffd08a'), size: 0.14, sizeEnd: 0.01, ttl: 1.2, drag: 0.6, gravity: -0.5, style: 'glow' }));
        break;
      }
      case 'loom': {
        this.webs(rng, 7, ground);
        break;
      }
      case 'bower': {
        // Six rooted nursery trees carry the silk. Every suspension point is sampled from its
        // visible bough; the anchor stays fixed while only the hanging thread and cocoon sway.
        const silk = new THREE.MeshBasicMaterial({ color: '#d8d2c4', transparent: true, opacity: 0.45 });
        const supports: THREE.CatmullRomCurve3[] = [];
        for (let k = 0; k < 6; k++) {
          const side = k % 2 ? -1 : 1, x = side * (11 + (k % 3) * 2), z = -7 - Math.floor(k / 2) * 10;
          const y = ground(x, z), h = 11 + (k % 3);
          const points: [number, number, number][] = [[x,y-0.2,z], [x+side*0.5,y+4,z-0.5], [x,y+h-2,z], [x-side*3,y+h,z+0.6], [x-side*7,y+h-0.5,z+1.5]];
          this.add(new THREE.Mesh(tube(points, [0.75,0.56,0.34,0.2,0.035], {radial:12,segments:48}), wood));
          for (let r = 0; r < 3; r++) {
            const a = r * Math.PI * 2 / 3;
            this.add(new THREE.Mesh(tube([[x,y+0.5,z],[x+Math.cos(a),y+0.08,z+Math.sin(a)],[x+Math.cos(a)*2.3,ground(x+Math.cos(a)*2.3,z+Math.sin(a)*2.3)-0.03,z+Math.sin(a)*2.3]], [0.35,0.2,0.02], {radial:8}), wood));
          }
          supports.push(new THREE.CatmullRomCurve3(points.map((p)=>new THREE.Vector3(...p)), false, 'centripetal'));
        }
        for (let i = 0; i < 26; i++) {
          const p = supports[i % supports.length].getPoint(0.57 + Math.floor(i / 6) * 0.095), hang = 2.5 + rng() * 3;
          const g = new THREE.Group();
          g.position.copy(p);
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, hang, 3).translate(0, -hang / 2, 0), silk));
          const c = new THREE.Mesh(plain(rough(ellipsoid([0, -hang - 0.5, 0], [0.28, 0.6, 0.28], { widthSegments: 10, heightSegments: 10 }), 0.05, 6, 0.4)), std('#c9c0ae'));
          g.add(c);
          this.add(g);
          const ph = rng() * 6;
          this.animated.push((t) => { g.rotation.z = Math.sin(t * 0.6 + ph) * 0.05; g.rotation.x = Math.cos(t * 0.45 + ph) * 0.04; });
        }
        {
          const pot = this.add(new THREE.Group());
          pot.position.set(-2.8,ground(-2.8,-8.5),-8.5);
          const shell = lathe([[0.46,0.13],[0.71,0.19],[0.84,0.46],[0.79,0.82],[0.68,0.91],[0.72,0.96],[0.67,0.97],[0.63,0.85]],{segments:40});
          pot.add(new THREE.Mesh(shell,std('#46352f',{side:THREE.DoubleSide})));
          for(const sign of [-1,1]){
            const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16,0.035,7,18),wood);
            handle.position.set(sign*0.77,0.72,0);pot.add(handle);
          }
          const broth = new THREE.Mesh(new THREE.CircleGeometry(0.677,40),std('#705739'));
          broth.rotation.x=-Math.PI/2;broth.position.y=0.84;pot.add(broth);
          const bowls = [[0.04,0.02],[0.12,0.04],[0.19,0.16],[0.17,0.17],[0.08,0.06]] as const;
          for(let i=0;i<4;i++){
            const bowl=new THREE.Mesh(lathe(bowls,{segments:20}),std('#997457',{side:THREE.DoubleSide}));
            bowl.position.set(-0.9+i*0.48,0,1.2+Math.sin(i)*0.14);pot.add(bowl);
          }
        }
        break;
      }
      case 'chapel': {
        const {masonry,rope}=drownedChapel(ground,rng);
        this.add(masonry);this.add(rope);
        this.animated.push(t=>{rope.rotation.z=.036*Math.sin(t*.83)+.009*Math.sin(t*1.75);});
        break;
      }
      case 'coils': {
        // A half-buried river skeleton. The vertebrae follow a bend in the old bed.
        // Paired ribs have eroded at different heights on the two banks.
        const ribs:THREE.BufferGeometry[]=[],joints:THREE.BufferGeometry[]=[],silt:THREE.BufferGeometry[]=[];
        for(let i=0;i<10;i++){
          const u=i/9,z=-30+i*2.05,cx=-.9+1.4*Math.sin(u*3.7);
          const breadth=2.35+Math.sin(u*Math.PI)*1.95;
          const y=ground(cx,z);
          joints.push(ellipsoid([cx,y+.12,z],[.56,.37,.8],{widthSegments:12,heightSegments:8}));
          joints.push(tube([[cx,y+.15,z],[cx+.12,y+.65,z-.22],[cx+.14,y+.78,z-.41]],[.19,.14,.055],{radial:7}));
          for(const side of [-1,1]){
            const lean=(rng()-.5)*.64, ex=cx+side*breadth, broken=rng()<.28;
            const h=(broken?.68:1.7)+rng()*.72;
            const bed=ground(ex,z);
            const base:V3=[cx+side*.32,y+.05,z];
            const foot:V3=[ex-.24*side,bed+.06,z+.45];
            ribs.push(tube([base,[cx+side*breadth*.66,y-.08,z+.45],foot,
              [ex+side*.11,bed+h*.64,z+lean],[ex-side*(broken?.12:.9),bed+h,z+lean-.34]],
              [.32,.25,.21,.15,broken?.09:.025],{radial:10,segments:24,flatten:{axis:[0,0,1],amount:.28}}));
            silt.push(ellipsoid([foot[0],bed-.02,foot[2]],[.61,.22,.74],{widthSegments:12,heightSegments:7}));
          }
        }
        this.merged(joints,std('#817a69'));this.merged(ribs,std('#a19981'));this.merged(silt,std('#555b46'));
        break;
      }
      case 'heartwood': {
        const roots: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2, r0 = 4, r1 = 16 + rng() * 6;
          const p0: V3 = [Math.cos(a) * r0, ground(Math.cos(a) * r0, -20 + Math.sin(a) * r0) - 0.5, -20 + Math.sin(a) * r0];
          // The front roots spread across the soil beneath Grael and the player's palm.
          // Farther back, lifted knees still break the skyline around the old heart.
          const px=Math.cos(a)*(r0+r1)*0.5, pz=-20+Math.sin(a)*(r0+r1)*0.5;
          const height = Math.sin(a)>0 ? 0.08+rng()*0.23 : 0.9+rng()*1.4;
          const p1: V3 = [px,ground(px,pz)+height,pz];
          const ex=Math.cos(a)*r1+Math.sin(a)*1.3, ez=-20+Math.sin(a)*r1;
          const p2: V3 = [ex,ground(ex,ez)-0.25,ez];
          roots.push(rough(tube([p0,p1,p2], [0.87,0.49,0.09], { radial: 12, segments: 24 }), 0.06, 1.2, 0.4));
          const tx=ex+Math.sin(a)*2.3,tz=ez-Math.cos(a)*2.3;
          roots.push(tube([p1,[(px+tx)*0.5,ground((px+tx)*0.5,(pz+tz)*0.5)+0.09,(pz+tz)*0.5],[tx,ground(tx,tz)-0.18,tz]], [0.24,0.13,0.02],{radial:8}));
        }
        this.merged(roots, std('#3a2c20'));
        const heart = glowSprite('#ffd27a', 7, undefined, 0.45);
        heart.position.set(0, ground(0, -20) + 0.6, -20);
        this.add(heart);
        this.animated.push((t) => { heart.material.opacity = 0.35 + Math.sin(t * 1.4) * 0.1; });
        break;
      }
      case 'gallery': {
        // Extra glowworms in a low cloud over the clearing.
        this.emitter(20, (r) => { const q = ringPoint(r, 0, 20, false, ground); this.landmarkParticle({ x: q.x, y: q.y + 3 + r() * 5, z: q.z, vx: 0, vy: 0.02, vz: 0, color: new THREE.Color('#9fe8ff'), size: 0.05, sizeEnd: 0.02, ttl: 5, drag: 0.1, style: 'glow', fadeIn: 1 }); });
        break;
      }
      case 'lanterns': {
        for (let i = 0; i < 26; i++) {
          const p = ringPoint(rng, 5, 22, false, ground);
          const l = hangingLantern(1 + rng() * 2.5);
          l.group.position.set(p.x, p.y + 6 + rng() * 4, p.z);
          l.set(0.5 + rng() * 0.4);
          this.add(l.group);
          const ph = rng() * 6;
          this.animated.push((t) => { l.pivot.rotation.z = Math.sin(t * 0.8 + ph) * 0.07; });
        }
        break;
      }
      case 'coldfire': {
        for (let i = 0; i < 9; i++) {
          const p = ringPoint(rng, 7, 20, false, ground);
          this.merged([rough(ellipsoid([p.x, p.y + 0.2, p.z], [0.6, 0.35, 0.5], { widthSegments: 10, heightSegments: 6 }), 0.08, 3)], std('#4a4e58', { flat: true }));
          const f = glowSprite('#8fdcff', 1.6, undefined, 0.6);
          f.position.set(p.x, p.y + 0.9, p.z);
          this.add(f);
          const ph = rng() * 6;
          this.animated.push((t) => { f.material.opacity = 0.45 + Math.sin(t * 9 + ph) * 0.12; f.scale.setScalar(1.4 + Math.sin(t * 6 + ph) * 0.15); });
          this.emitter(5, (r) => this.landmarkParticle({ x: p.x + (r() - 0.5) * 0.4, y: p.y + 0.5, z: p.z + (r() - 0.5) * 0.4, vx: 0, vy: 0.9 + r(), vz: 0, color: new THREE.Color('#bfeeff'), size: 0.12, sizeEnd: 0.01, ttl: 1, drag: 0.5, style: 'glow' }));
        }
        break;
      }
      case 'orchard': {
        const trees:THREE.BufferGeometry[]=[], relics:THREE.BufferGeometry[]=[];
        for(let i=0;i<7;i++){
          const side=i%2?1:-1,x=side*(8.2+rng()*2.1),z=1-Math.floor(i/2)*6.7+rng();
          const y=ground(x,z),h=2.65+rng()*.85;
          const crotch:V3=[x+.22,y+h*.72,z-.06];
          trees.push(tube([[x,y-.14,z],[x-.23,y+.85,z+.11],crotch,[x+.34,y+h,z-.28]],
            [.42,.29,.21,.105],{radial:8,segments:10,wobble:.18}));
          for(let k=0;k<3;k++){
            const a=i*.67+k*2.15,dx=Math.cos(a),dz=Math.sin(a),len=1.25+.65*rng();
            const elbow:V3=[crotch[0]+dx*.9,y+h-.29,crotch[2]+dz*.9];
            const tip:V3=[x+dx*len,y+h+.54+rng()*.66,z+dz*len];
            trees.push(tube([crotch,elbow,tip],[.17,.115,.027],{radial:6,segments:8,wobble:.14}),
              tube([elbow,[elbow[0]+dx*.27,y+h+.21,elbow[2]+dz*.42],[tip[0]+dz*.49,tip[1]-.08,tip[2]-dx*.49]],[.085,.058,.012],{radial:5,segments:6}));
            const ex=x+dx*1.22,ez=z+dz*1.22;
            trees.push(tube([[x,y+.39,z],[x+dx*.48,y+.13,z+dz*.48],[ex,ground(ex,ez)-.045,ez]],[.22,.13,.015],{radial:5,segments:6}));
          }
          // The keepers laid small ribs by the roots after the fruit failed.
          for(let k=0;k<4;k++){
            const bx=x-side*(.8+k*.22),bz=z+.4+.12*Math.sin(k);
            const by=ground(bx,bz);
            relics.push(tube([[bx,by+.035,bz],[bx+.067,by+.19,bz+.13],[bx+.053,by+.17,bz+.36],[bx+.022,ground(bx+.022,bz+.46)+.025,bz+.46]],[.044,.04,.027,.007],{radial:5,segments:6}));
          }
        }
        this.merged(trees,std('#61503d'));this.merged(relics,std('#a9a08a'));
        break;
      }
      case 'antlerhall': {
        const antlers: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 6; i++) {
          const z = 6 - i * 7;
          for (const s of [-1, 1]) {
            const y=ground(s*9,z), crown=y+5.8+i*.12;
            const beam:V3[]=[[s*9,y-.14,z],[s*8.68,y+2.3,z+.18],[s*7.3,y+3.95,z-.38],[s*5.92,crown-.68,z-.13],[s*(4.2+.45*Math.sin(i)),crown,z-.48]];
            antlers.push(tube(beam,[.36,.29,.22,.14,.023],{radial:7,segments:12,wobble:.12}));
            for(let k=1;k<=3;k++){
              const [x,b,z0]=beam[k];
              antlers.push(tube([[x,b,z0],[x+s*.13,b+.54,z0+.25],[x-s*.21,b+1.05+k*.12,z0+.45]], [.09+k*.015,.075,.01],{radial:5,segments:6}));
            }
          }
        }
        this.merged(antlers, std('#3a3128'));
        break;
      }
      case 'bellfields': {
        this.add(heraldPerch(ground));
        for (let i = 0; i < 16; i++) {
          const p = ringPoint(rng, 6, 24, false, ground), h = 2.2 + rng() * 1.2;
          this.merged([tube([[p.x, p.y - 0.2, p.z], [p.x, p.y + h, p.z]], [0.06, 0.05], { radial: 6 }), tube([[p.x, p.y + h, p.z], [p.x + 0.6, p.y + h, p.z]], [0.04], { radial: 5 })], wood);
          const bell = new THREE.Group();
          bell.position.set(p.x + 0.55, p.y + h - 0.02, p.z);
          bell.add(new THREE.Mesh(plain(lathe([[0.02, 0], [0.09, -0.05], [0.12, -0.2], [0.17, -0.35], [0.18, -0.37]], { closeTop: true, segments: 14 })), std('#8f7d50', { rough: 0.35 })));
          this.add(bell);
          const ph = rng() * 6;
          this.animated.push((t) => { bell.rotation.z = Math.sin(t * 1.1 + ph) * 0.08; });
        }
        break;
      }
      case 'origin': {
        const f = lanternFlower(0.9);
        f.group.position.copy(new THREE.Vector3(0, ground(0, 11), 11));
        f.set(0.4, 0.5);
        this.add(f.group);
        break;
      }
      case 'lastflower': {
        const f = lanternFlower(1);
        f.group.scale.setScalar(4);
        f.group.position.set(0, ground(0, -24), -24);
        f.set(1, 1);
        this.add(f.group);
        this.animated.push((t) => f.set(1, 0.8 + Math.sin(t * 1.5) * 0.2));
        break;
      }
      case 'throne': {
        const throne = rootThrone();
        throne.position.set(0, ground(0, -32), -32);
        throne.scale.setScalar(1.5);
        this.add(throne);
        break;
      }
    }
  }

  private webs(rng: () => number, count: number, ground: typeof terrainHeight): void {
    const wood=new Paint();
    const layer=()=>({xyz:[] as number[],flex:[] as number[],color:[] as number[]});
    const silk=[layer(),layer(),layer()];
    for(let w=0;w<count;w++){
      const c=ringPoint(rng,8,22,false,ground),r=1.6+rng()*1.65,cy=c.y+2.8+rng()*2.2;
      const bearing=Math.atan2(-c.x,17-c.z)+(rng()-.5)*1.7;
      const right=new THREE.Vector3(Math.cos(bearing),0,-Math.sin(bearing));
      const back=new THREE.Vector3(Math.sin(bearing),0,Math.cos(bearing));
      const point=(x:number,y:number,z:number)=>new THREE.Vector3(c.x,cy,c.z)
        .addScaledVector(right,r*x).addScaledVector(back,r*z).add(new THREE.Vector3(0,r*y,0));
      const span=[point(-1.23,.83,-.12),point(.91,.58,.16),point(.74,-.62,.54),point(-.93,-.79,-.21)];
      // The outer fork is a splintered stool. Its inward limb continues past
      // the fastening, leaving the load-bearing crotch visible behind the silk.
      for(const [j,lower] of [[0,3],[1,2]]){
        const side=j?1:-1,anchor=span[j],low=span[lower];
        const offset=(p:THREE.Vector3,x:number,y:number,z:number)=>
          p.clone().addScaledVector(right,x).addScaledVector(back,z).setY(p.y+y);
        const foot=offset(low,side*(.32+.19*Math.sin(w)),0,-.23);
        foot.y=ground(foot.x,foot.z)-.12;
        const knee=foot.clone().lerp(low,.34).addScaledVector(back,.18);
        const shoulder=offset(low.clone().lerp(anchor,.62),side*.32,0,-.16);
        const spur=offset(shoulder,side*.41,.57+.21*Math.cos(w+j),-.24);
        const toe=offset(anchor,-side*(j?.24:.33),j?.34:.08,.17);
        const girth=j?.21:.29;
        const branch=(points:THREE.Vector3[],radii:number[],tint:string)=>
          wood.add(tube(points.map(p=>[p.x,p.y,p.z] as V3),radii,
            {radial:7,segments:points.length*3,wobble:.12,seed:w*2+j}),tint);
        branch([foot,knee,low,shoulder,spur],[girth,girth*.83,.15,.12,.055],'#5e4b3f');
        branch([shoulder.clone().lerp(low,.13),shoulder,anchor,toe],[.13,.14,.065,.016],'#75604c');
        // A narrow peeled cheek runs round the fork into its supporting limb.
        const cheek=offset(low,.045*side,0,.112);
        branch([cheek,offset(shoulder,side*.028,-.07,.103),offset(anchor,0,-.024,.054)],
          [.022,.031,.009],'#967e61');
        if((j+w)%3===0){
          const bud=offset(anchor,side*.17,.39+.09*Math.sin(w),-.18);
          branch([offset(anchor,side*.085,-.07,0),anchor,bud],[.055,.038,.011],'#58473a');
        }
        const split=offset(spur,-side*.014,.065,.01);
        branch([spur,split],[.052,.029],'#b19770');
        for(const sign of [-1,1]){
          const end=offset(foot,sign*.51,0,.41*side);
          end.y=ground(end.x,end.z)-.04;
          branch([knee,offset(foot,sign*.15,.15,.08),end],[girth*.46,girth*.62,.019],'#5c5240');
        }
      }
      const dest=silk[w===0?1:w===1?2:0];
      type Knot={p:THREE.Vector3;flex:number};
      const knot=(p:THREE.Vector3,flex=0):Knot=>({p,flex});
      const write=(v:Knot,tint:number)=>{
        dest.xyz.push(v.p.x,v.p.y,v.p.z);dest.flex.push(v.flex);
        dest.color.push(.38*tint,.48*tint,.54*tint);
      };
      const curve=(a:Knot,b:Knot,sag:number,slack:number)=>{
        const segments=5;let previous=a;
        const tint=.63+.37*rng();
        for(let i=1;i<=segments;i++){
          const u=i/segments,bow=4*u*(1-u),p=a.p.clone().lerp(b.p,u);
          p.y-=sag*bow;p.addScaledVector(back,sag*.19*bow);
          const next=knot(p,a.flex*(1-u)+b.flex*u+slack*bow);
          write(previous,tint);write(next,tint);previous=next;
        }
      };
      const frame=span.map(p=>knot(p)),hub=knot(point(-.22+rng()*.34,-.13,.04),.23);
      const perimeter:Knot[]=[];
      for(let j=0;j<4;j++){
        const a=frame[j],b=frame[(j+1)%4],pieces=j%2?2:3;
        for(let k=0;k<pieces;k++){
          const t=k/pieces,bow=4*t*(1-t);
          const p=a.p.clone().lerp(b.p,t);p.y-=r*.15*bow;
          perimeter.push(knot(p,.19*bow));
        }
      }
      // Short strands spread the load across the bark. Their outside ends
      // stay planted, while the collector joins the first span of the frame.
      const bindings=()=>{
        for(let j=0;j<2;j++){
          const anchor=frame[j],edge=perimeter[j===0?1:2];
          const collector=knot(anchor.p.clone().lerp(edge.p,.24),edge.flex*.24);
          collector.p.y-=.034*r*4*.24*.76;
          const side=j?1:-1;
          for(const u of [-1,0,1]){
            const pin=anchor.p.clone().addScaledVector(right,u*.13*side).addScaledVector(back,.044);
            pin.y-=u*.067;
            write(knot(pin),1.38);write(collector,1.04);
          }
        }
      };
      if(w===0){curve(frame[0],frame[1],r*.21,.16);curve(frame[1],hub,r*.19,.32);continue;}
      if(w===1){
        for(const j of [0,1,3]){
          const end=knot(frame[j].p.clone().lerp(hub.p,.22+rng()*.22),.77);
          end.p.y-=r*(.25+rng()*.58);curve(frame[j],end,r*.07,.22);
        }
        continue;
      }
      perimeter.forEach((edge,i)=>{
        curve(edge,perimeter[(i+1)%perimeter.length],.034*r,.04);
        curve(hub,edge,.017*r,.04);
      });
      bindings();
      // Incomplete turns of a capture spiral. Endpoints share the radial's
      // flex and resting sag. The belly of a slack line has more freedom.
      const loops=4+Math.floor(rng()*3),n=perimeter.length;
      const onRay=(i:number,u:number)=>{
        const edge=perimeter[i%n],p=hub.p.clone().lerp(edge.p,u);
        const bow=4*u*(1-u);p.y-=.017*r*bow;
        return knot(p,hub.flex*(1-u)+edge.flex*u+.04*bow);
      };
      let last=onRay(0,.09);
      for(let j=1;j<loops*n;j++){
        const u=.09+.80*j/(loops*n)+.023*Math.sin(j*1.7);
        const next=onRay(j,u);
        if(!(u>.56&&j%n>1&&j%n<4)&&rng()>.045)
          curve(last,next,r*(.019+.053*u),.06+.12*u);
        last=next;
      }
    }
    const supports=wood.mesh('Split hazel carrying the nursery silk');
    (supports.material as THREE.MeshStandardMaterial).userData.paintedRim=.16;
    this.add(supports);
    const strands=silk.map((layer,i)=>{
      const geometry=new THREE.BufferGeometry(),positions=new THREE.Float32BufferAttribute(layer.xyz,3);
      geometry.setAttribute('position',positions);
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(layer.color,3));
      const material=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
      const lines=new THREE.LineSegments(geometry,material);lines.name=['Nursery webs','Approach silk','Torn silk'][i];this.add(lines);
      const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.animated.push(t=>{
        if(!material.opacity||reduced?.matches)return;
        for(let j=0;j<positions.count;j++){
          const k=j*3,x=layer.xyz[k],y=layer.xyz[k+1],z=layer.xyz[k+2],f=layer.flex[j];
          const gust=Math.sin(t*1.21-x*.36-z*.22)*.086+Math.sin(t*.61+y*.56)*.031;
          positions.setXYZ(j,x+gust*f,y+.28*gust*f,z+.83*gust*f);
        }
        positions.needsUpdate=true;
      });
      return material;
    });
    this.nurserySilk={lattice:strands[0],leads:strands[1],remnants:strands[2]};
    this.setNurserySilk(0);
  }
}
