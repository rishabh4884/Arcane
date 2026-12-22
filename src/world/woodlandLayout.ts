import { stoneBankRise, turfRise } from './trailRelief.ts';
import { stoneSites, type RockPlacement } from './forestSites.ts';
import { openingBankWeight } from './openingBanks.ts';
import * as THREE from 'three';
import { forestLayout, pathX, seededRandom, terrainHeight, type TreeSite } from './spatial.ts';

/**
 * THE WOOD'S LAYOUT, AS DATA
 * ──────────────────────────
 * Where the ground lies and what it is painted with, and where every tree and stone stands. Pure
 * functions with no rendering, shared by the game (its proxies and collisions) and by the painted-set
 * pipeline (tools/dump-set.ts → art/sets/), so a painting composed in Blender lines up exactly with the
 * ground the creatures walk on and the trunks they pass behind.
 */

export const GROUND = { size: 220, seg: 220 };
/** The casting spot, and the distances at which trees lose detail. */
export const EYE = new THREE.Vector2(0, 17);
export const FULL = 30, MID = 58, SECTORS = 10;

const smooth = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);
const wave = (x: number, z: number, f: number) =>
  Math.sin(x * f + Math.sin(z * f * 0.7) * 1.3) * 0.5 + Math.sin(z * f * 1.3 + Math.sin(x * f * 0.6 + 2.0)) * 0.5;

export interface GroundData {
  /** (seg+1)² vertices, row-major from (−size/2, −size/2), x fastest. */
  positions: Float32Array;
  colors: Float32Array;
  index: Uint32Array;
}

export function groundData(sites: readonly TreeSite[] = forestLayout()): GroundData {
  const { size, seg } = GROUND;
  const n = seg + 1;
  const positions = new Float32Array(n * n * 3), colors = new Float32Array(n * n * 3);
  const humus = new THREE.Color('#1c2219'), litter = new THREE.Color('#4a3c2a'), soil = new THREE.Color('#5c4d3a');
  const moss = new THREE.Color('#2f3f22'), trampled = new THREE.Color('#463b2c'), grassy = new THREE.Color('#2c3a24');
  const c = new THREE.Color(), shaleSoil=new THREE.Color('#352a23');
  const rnd = seededRandom(771);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -size / 2 + (i / seg) * size, z = -size / 2 + (j / seg) * size;
    const k = j * n + i;
    // A little relief beyond the gameplay terrain: roots and hummocks near trees, never in the lanes.
    let near = 99;
    for (const s of sites) { const d = Math.hypot(x - s.x, z - s.z) / (s.scale * 2.2); if (d < near) near = d; }
    const bump = (1-openingBankWeight(x,z)) * Math.max(0, 1 - near) * 0.35 * (0.6 + 0.4 * wave(x, z, 1.9));
    positions.set([x, terrainHeight(x, z) + bump, z], k * 3);
    // Painted with intent: worn path, trampled clearing, litter under the canopy, moss at roots,
    // grassy patches in the open, dark humus where the wood closes in.
    const path = 1 - smooth(Math.abs(x - pathX(z)), 0.9, 2.6);
    const clearing = 1 - smooth(Math.hypot(x, z + 12), 8, 17);
    const edge = smooth(Math.hypot(x, z + 8), 22, 48);
    const patch = wave(x, z, 0.21) * 0.5 + 0.5;
    c.copy(grassy).lerp(litter, smooth(patch, 0.35, 0.75));
    c.lerp(humus, edge * 0.8);
    c.lerp(moss, Math.max(0, 1 - near * 0.9) * 0.85);
    c.lerp(trampled, clearing * 0.7);
    c.lerp(soil, path * .75 * smooth(Math.abs(z), 42, 50));
    // Cold leaf mould darkens the contact beneath the outward sweep of the roots.
    const rootPocket = (1-smooth(near,.28,1.16))*(.74+.26*wave(x,z,.94));
    c.lerp(humus,rootPocket*.62);
    c.lerp(shaleSoil,.89*smooth(stoneBankRise(x,z),.006,.095));
    const turf=turfRise(x,z);
    if(turf>0){
      c.lerp(humus,smooth(turf,0,.11)*.78);
      c.lerp(grassy,smooth(turf,.08,.32)*.85);
    }
    const v = (.85 + rnd()*.15)*(1-.27*rootPocket);
    colors.set([c.r * v, c.g * v, c.b * v], k * 3);
  }
  const index = new Uint32Array(seg * seg * 6);
  let o = 0;
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    index.set([a, d, b, b, d, e], o);
    o += 6;
  }
  return { positions, colors, index };
}

let soil:GroundData|undefined;
export const paintedGround=()=>soil??=groundData();

/** Sample the same two triangles per metre as the painted floor; near a rising
 * buttress this can differ from the navigation height by several inches. */
export function soilSurface(x:number,z:number):number {
  const {size,seg}=GROUND,ix=x+size*.5,iz=z+size*.5;
  if(ix<0||iz<0||ix>=seg||iz>=seg)return terrainHeight(x,z);
  const i=Math.floor(ix),j=Math.floor(iz),u=ix-i,v=iz-j;
  const pos=paintedGround().positions,stride=seg+1,k=(j*stride+i)*3+1;
  const a=pos[k],b=pos[k+3],d=pos[k+stride*3];
  return u+v<=1?a+u*(b-a)+v*(d-a):b*(1-v)+d*(1-u)+pos[k+(stride+1)*3]*(u+v-1);
}

const soilB=new THREE.Color(),soilC=new THREE.Color();

export function soilPaint(x:number,z:number,earth:THREE.Color) {
  const soilColors=paintedGround().colors;
  // Pick up pigment from the actual triangle under the sheath.
  const u=THREE.MathUtils.clamp(x+GROUND.size*.5,0,GROUND.seg-.00001);
  const v=THREE.MathUtils.clamp(z+GROUND.size*.5,0,GROUND.seg-.00001);
  const i=Math.floor(u),j=Math.floor(v),fx=u-i,fz=v-j,row=GROUND.seg+1;
  const at=(j*row+i)*3;
  if(fx+fz<=1)
    return earth.fromArray(soilColors,at).multiplyScalar(1-fx-fz)
      .add(soilB.fromArray(soilColors,at+3).multiplyScalar(fx))
      .add(soilC.fromArray(soilColors,at+row*3).multiplyScalar(fz));
  return earth.fromArray(soilColors,at+(row+1)*3).multiplyScalar(fx+fz-1)
    .add(soilB.fromArray(soilColors,at+3).multiplyScalar(1-fz))
    .add(soilC.fromArray(soilColors,at+row*3).multiplyScalar(1-fx));
}

export interface TreePlacement { kind: string; x: number; y: number; z: number; scale: number; yaw: number; lod: 0 | 1 | 2; sector: number }

export const TREE_KINDS = ['oak_edge_a', 'oak_edge_b', 'birch_edge_a', 'snag_edge_a'];

/**
 * Oaks hold the clearing, birches stand pale in groups along the edge where the moon finds them, a
 * few dead snags tell what the dark has done.
 */
export function treePlacements(sites: readonly TreeSite[] = forestLayout(), has: (kind: string) => boolean = () => true): TreePlacement[] {
  const rnd = seededRandom(4471);
  const out: TreePlacement[] = [];
  let snags = 0;
  for (const s of sites) {
    const d = Math.hypot(s.x - EYE.x, s.z - EYE.y);
    const lod: 0 | 1 | 2 = d < FULL ? 0 : d < MID ? 1 : 2;
    const r = Math.abs((Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453) % 1);
    const birchGroup = Math.sin(s.x * 0.09 + 1.3) * Math.cos(s.z * 0.07) > 0.55;
    let kind = birchGroup ? 'birch_edge_a' : r < 0.55 ? 'oak_edge_a' : 'oak_edge_b';
    if (lod < 2 && r > 0.93 && snags < 5) { kind = 'snag_edge_a'; snags++; }
    if (!has(kind)) kind = TREE_KINDS.find(has) ?? kind;
    const sector = Math.floor(((Math.atan2(s.x, s.z + 12) / (Math.PI * 2) + 1) % 1) * SECTORS);
    // At the opening bend the two storm oaks used to raise identical
    // limbs one above the other. Turn the rear arm across the clearing
    // and let the foreground hollow oak show its near root in profile.
    let yaw = rnd() * Math.PI * 2;
    if (Math.hypot(s.x+41.11,s.z-14.21)<.1) yaw = 4.40;
    if (Math.hypot(s.x+35.40,s.z-26.46)<.1) yaw = 2.18;
    // At the switchback before the bells the long toes of two hollow
    // oaks used to meet the player's line. Turn the forks up the bank.
    if (Math.hypot(s.x+18.45,s.z-10.26)<.1) yaw = 1.41;
    if (Math.hypot(s.x+13.87,s.z-4.04)<.1) yaw = 4.04;
    out.push({ kind, x: s.x, y: terrainHeight(s.x, s.z) - 0.05, z: s.z, scale: 0.8 + s.scale * 0.32 + (kind === 'birch_edge_a' ? -0.1 : 0), yaw, lod, sector });
  }
  return out;
}

export type { RockPlacement } from './forestSites.ts';

export function rockPlacements(sites: readonly TreeSite[] = forestLayout()): RockPlacement[] {
  return stoneSites(sites).map(rock => ({
    ...rock, y: terrainHeight(rock.x, rock.z) - .12 * rock.scale[0],
  }));
}

export interface GateSite { x: number; y: number; z: number; yaw: number; /** the piers stand this far either side of the centre */ span: number }

/**
 * The forgotten gate: a ruined arch standing over the path where it bends out of sight, the view's
 * destination. Creatures come from beyond it.
 */
export function gateSite(): GateSite {
  const z = -50, x = pathX(z);
  const slope = 6.5 * 0.059 * Math.cos((z + 12) * 0.059);
  return { x, y: terrainHeight(x, z) - 0.05, z, yaw: Math.atan2(slope, 1), span: 2.95 * 1.45 };
}

