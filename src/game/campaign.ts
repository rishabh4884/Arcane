import { CubicBezierCurve, CurvePath, Vector2 } from 'three';
import { forestLayout } from '../world/spatial.ts';
import { rockPlacements } from '../world/woodlandLayout.ts';
import { CREATURE_SPECS, NO_SCALING, type CreatureKind, type Scaling } from '../world/EncounterState.ts';

/**
 * THE JOURNEY
 * ───────────
 * Forty-eight levels across four reaches. Each reach has its own inhabitants, a wandering
 * guardian and a final boss. The Bellfields give way to a deeper stretch of forest after the Herald.
 */

export type Mood = 'edge' | 'fen' | 'deeps' | 'throne' | 'dawn';

export interface ChapterDef {
  id: number;
  numeral: string;
  name: string;
  subtitle: string;
  mood: Mood;
  blurb: string;
}

export const CHAPTERS: readonly ChapterDef[] = [
  { id: 1, numeral: 'I', name: 'The Hushed Edge', subtitle: 'Where you woke', mood: 'edge',
    blurb: 'Hungry bramble thieves haunt the paths to an abandoned market. Beyond it, the Matron guards the last sheltered lights.' },
  { id: 2, numeral: 'II', name: 'The Mirefen', subtitle: 'Where the river drowned', mood: 'fen',
    blurb: 'The river drowned its own road. Fenwyrm keeps its last current, and Grael tends the roots that once held its banks.' },
  { id: 3, numeral: 'III', name: 'The Lantern Deeps', subtitle: 'Where the lost are kept', mood: 'deeps',
    blurb: 'Cold orchard paths give way to a nursery in the old roots. Silk is the only shelter from the storms.' },
  { id: 4, numeral: 'IV', name: 'The Unlit Throne', subtitle: 'Where the light went', mood: 'throne',
    blurb: 'The Herald walks the birch line, ringing for an exit. Beyond him, the forest folds inward around a light that never rests.' },
];

export type WaveGroup = { kind: CreatureKind; count: number; from?: 'front' | 'left' | 'right' };
export type LevelKind = 'normal' | 'sub' | 'final';

export interface LevelDef {
  id: number;
  chapter: number;
  /** Position within the chapter. */
  index: number;
  /** Stable identity for encounters retained from the original forty-level campaign. */
  legacyId?: number;
  name: string;
  kind: LevelKind;
  waves: WaveGroup[][];
  /** Sub-boss or final boss of this level. */
  boss?: CreatureKind;
  scaling: Scaling;
  /** Cutscene played before the level starts. */
  before?: string;
  /** Memories encountered before the present-day opening. */
  visions?: readonly string[];
  bossVision?: string;
  /** Cutscene played after the level is won. */
  after?: string;
  /** A line the wood leaves you with when the level is won. */
  whisper: string;
  /** Legendary spell learned on victory. */
  reward?: string;
  /** A hint shown before the first wave (early levels teach). */
  tip?: string;
  /** An admin character trial: one creature alone, nothing saved. */
  trial?: boolean;
}

const NAMES: readonly string[] = [
  'First Light', 'The Watching Ferns', 'Lanterns in the Mist', 'Rootfall Hollow', 'The Crooked Stile',
  'Bramble Run', 'Where the Path Forgets', 'The Empty Market', "Gorrik's Crossing", "The Matron's Bower",
  'Sunken Steps', 'The Weeping Reeds', 'Thornback Wallow', 'Graves of the Lantern-Flowers', 'The Drowned Chapel',
  'Fenlight', "Where Frogs Don't Sing", 'The Long Causeway', 'Coils of the Fen', "The Rootwarden's Heart",
  'Down the Old Roots', 'The Glowworm Gallery', 'Moth-Wing Hollow', 'The Hanging Lanterns', 'Cold Fire Glade',
  'The Bone Orchard', 'The Wind Harps', "The Warden's Footsteps", 'Antler Hall', "The Widow's Loom",
  'The Silent Rise', 'Ashen Birches', 'The Bellfields', 'Crownless Wood', 'Where You Began',
  'The Last Lantern-Flower', 'The Hush Unending', 'Steps of Night', "The Herald's Toll", 'The Unlit Throne',
];

const WHISPERS: readonly string[] = [
  'Somewhere far off, a bell rang once. Nothing answered it.',
  'The ferns lean toward you when you are not looking.',
  'The wraiths carry lanterns. None of them are lit by their own fire.',
  'Under the moss, the stones are carved with little suns.',
  'A gnome hat, small and red, hangs on a nail. It is still warm.',
  'The goblins fight like they are guarding something. Or someone.',
  'You found footprints of your own, going the other way.',
  'Every stall in the market sold lanterns. Every one is empty.',
  'Gorrik wore his crown like it was heavy. It was not his.',
  'The freed lights flew deeper into the wood, as if they knew the way home.',
  'The water is warm. Something below it breathes.',
  'The reeds weep for the river. It was clear, once.',
  'Thornbacks were gentle, the gnomes say. Before.',
  'Every lantern-flower here has closed. One of them twitched when you passed.',
  'The chapel bell is gone. Only the rope remains, swaying.',
  'Fenlight is not a light. It is the memory of one.',
  'No frogs. No crickets. Only you, and the drip of the trees.',
  'At the end of the causeway, a stone throne. Too small for a king.',
  'The Fenwyrm curled around nothing, as if it had lost what it guarded.',
  'Where the Star-Heart fell, a ring of grass turned green for a heartbeat.',
  'The roots here are older than the hills. They remember the Warden.',
  'The glowworms dimmed when you came near. Then, slowly, they shone back.',
  'Moth wings, everywhere. The Matron had many children.',
  'Some lanterns here hang empty. Some hold a light that flinches.',
  'Cold fire does not burn. It forgets you.',
  'Under the last pear tree someone has laid the little bones in a row.',
  'Air slips through split stems. Each one gives back a different note.',
  'The Warden walked this way, carrying something too bright to look at.',
  'The stag ran free at last, though it had nowhere left to go.',
  'The silk at your wrist tugs once. Two small hearts are still beating.',
  'Up here the air rings, like a bell that never stops.',
  'The birches are white with ash. Something burned, long ago, without flame.',
  'Bells in the grass. Each one rang once and fell silent.',
  'A crown was carved on every tree. Then scratched out.',
  'You know this place. You have always known it.',
  'One lantern-flower is still open. It leans toward your hands.',
  'The Hush is loudest here. You can hear it thinking.',
  'Each step down is a step back in time.',
  'The Herald fell, and the ringing stopped. The silence after it is yours.',
  'Light. Everywhere. The Hushwood remembers its colours.',
];

/** Story beats after levels (cutscene ids), and pre-boss cutscenes. */
const AFTER: Record<number, string> = {
  7: 'tuck', 9: 'gorrik-fall', 10: 'matron-fall', 14: 'flowers', 19: 'fenwyrm-fall', 20: 'grael-gift',
  21: 'name', 29: 'stag-fall', 30: 'widow-gift', 35: 'kindler', 39: 'herald-fall', 40: 'ending',
};
const BEFORE: Record<number, string> = { 1: 'intro', 10: 'matron', 40: 'king' };
const VISIONS: Partial<Record<number, readonly string[]>> = {
  9: ['empty-bowls'], 20: ['grael-memory'], 28: ['keepers-memory'], 30: ['widow-memory'], 40: ['gathering', 'light-hunger'],
};

const INSERTS: Partial<Record<number, readonly { name: string; whisper: string }[]>> = {
  8: [{ name: 'The Stolen Larder', whisper: 'A thief left its share of bread in the brambles for another.' }],
  18: [{ name: 'Underwater Mile', whisper: 'Beneath the reeds, the road still points downstream.' }],
  27: [{ name: 'The Stormbreak', whisper: 'The old windthrow took the storm broadside. New shoots rise in its lee.' }],
  37: [{ name: 'Where the Bell Echoes', whisper: 'Each echo comes from a place you already walked through.' }],
  40: [
    { name: 'The Ash Path', whisper: 'The bell stayed behind. Here, the only sound ahead was your own footfall.' },
    { name: 'The Wood Without Sky', whisper: 'The canopy closed over the path so tightly that you walked by touch.' },
    { name: 'The First Ring', whisper: 'The trees twisted toward the old warmth, even after it turned cold.' },
    { name: 'The Last Approach', whisper: 'Something ahead breathed in, and the light in your hands leaned toward it.' },
  ],
};

const BOSSES: Record<number, CreatureKind> = {
  9: 'gorrik', 10: 'matron', 19: 'fenwyrm', 20: 'grael', 29: 'stag', 30: 'widow', 39: 'herald', 40: 'king',
};
const REWARDS: Record<number, string> = {
  9: 'spell-13', 10: 'spell-14', 19: 'spell-15', 20: 'spell-16', 29: 'spell-17', 30: 'spell-18', 39: 'spell-19',
};

const TIPS: Record<number, string> = {
  1: 'Aim with your hand. Draw the Arcane Bow: point with one hand, pinch with the other, pull back and release.',
  2: 'Watch for the wind-up: a spirit that coils is about to strike. Frostbind (✌️ held) breaks it.',
  3: 'Lantern Wraiths throw embers from afar. Raise Aegis (🖐️ held still) before one reaches you.',
  4: 'Hurt? Draw a circle with a pointing finger to Mend.',
  5: 'Point and hold steady for Ember Lash. Press an open hand down for Thornsnare.',
  6: 'Hold a closed fist toward your target. Blackthorn Wake drives a hedge of thorns through the lane.',
  7: 'Hold horns (🤘) for a Wisp Swarm, or a trident (three fingers) for Sunflare to stun everything in sight.',
};

/** Threat cost of each kind when filling a wave's budget. */
const COST: Partial<Record<CreatureKind, number>> = { goblin: 1, mossling: 0.55, wraith: 1.5, thornback: 2, moth: 1.5, root: 2.5, hollow: 3.2 };

function pool(chapter: number, index: number): Array<[CreatureKind, number]> {
  if (chapter === 1 && index <= 2) return [['goblin', 1]];
  if (chapter === 1) return [['goblin', 5], ['wraith', index >= 3 ? 1.4 : 0], ['root', index >= 5 ? 0.9 : 0]];
  if (chapter === 2) return [['mossling', 5], ['root', 1.8], ['thornback', index >= 3 ? 2.5 : 0], ['wraith', index >= 5 ? 1 : 0]];
  if (chapter === 3) return [['moth', 5], ['wraith', 2], ['hollow', index >= 4 ? 2.3 : 0], ['root', 1], ['mossling', 1]];
  return [['hollow', 3.5], ['wraith', 4], ['root', 2.2], ['moth', index >= 9 ? 1.5 : 0]];
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
}

function waves(level: number, chapter: number, index: number): WaveGroup[][] {
  if (level === 1) return [[{ kind: 'goblin', count: 2 }], [{ kind: 'goblin', count: 3 }], [{ kind: 'goblin', count: 4 }]];
  if (level === 2) return [[{ kind: 'goblin', count: 3 }], [{ kind: 'goblin', count: 4 }], [{ kind: 'goblin', count: 3 }, { kind: 'goblin', count: 2, from: 'left' }]];
  const random = seeded(level * 7919);
  const out: WaveGroup[][] = [];
  const kinds = pool(chapter, index).filter(([, w]) => w > 0);
  const totalWeight = kinds.reduce((s, [, w]) => s + w, 0);
  for (let w = 0; w < 3; w++) {
    let budget = 4.2 + level * 0.39 + w * 2.6;
    const counts = new Map<CreatureKind, number>();
    let bodies = 0;
    const cap = 7 + Math.floor(level / 5) + w;
    for (let guard = 0; budget > 0.5 && bodies < cap && guard < 60; guard++) {
      let pick = random() * totalWeight;
      let kind = kinds[0][0];
      for (const [k, weight] of kinds) { pick -= weight; if (pick <= 0) { kind = k; break; } }
      const cost = COST[kind] ?? 1;
      if (cost > budget + 0.4) continue;
      const n = kind === 'mossling' ? 2 : 1;
      counts.set(kind, (counts.get(kind) ?? 0) + n);
      budget -= cost * n;
      bodies += n;
    }
    const groups: WaveGroup[] = [];
    let i = 0;
    for (const [kind, count] of counts) {
      // From the fourth level on, some of each wave come in from the sides of the clearing.
      const from = level >= 4 && i % 3 === 2 ? (random() < 0.5 ? 'left' : 'right') : 'front';
      groups.push({ kind, count, from });
      i++;
    }
    out.push(groups);
  }
  // Waves always grow: order them by how much they threaten.
  const threat = (w: WaveGroup[]) => w.reduce((s, g) => s + g.count * CREATURE_SPECS[g.kind].health, 0);
  return out.sort((a, b) => threat(a) - threat(b));
}

function buildJourney(): LevelDef[] {
  const levels: LevelDef[] = [];
  const chapterCounts = [0, 0, 0, 0];
  NAMES.forEach((name, i) => {
    const legacyId = i + 1;
    const chapter = Math.ceil(legacyId / 10);
    const boss = BOSSES[legacyId];
    const kind: LevelKind = boss ? (CREATURE_SPECS[boss].rank === 'final' ? 'final' : 'sub') : 'normal';
    const next = (name: string, whisper: string, levelKind: LevelKind): LevelDef => {
      const id = levels.length + 1;
      const index = ++chapterCounts[chapter - 1];
      const depth = (id - 1) * 39 / 47;
      return {
        id, chapter, index, name, kind: levelKind, whisper,
        waves: levelKind === 'final' ? [] : waves(id, chapter, index),
        scaling: { health: 1 + depth * 0.03, damage: 1 + depth * 0.018, speed: 1 + depth * 0.004 },
      };
    };
    for (const insert of INSERTS[legacyId] ?? []) levels.push(next(insert.name, insert.whisper, 'normal'));
    const level = next(name, WHISPERS[i], kind);
    if (boss === 'herald') level.waves = [[{ kind: 'wraith', count: 1 }, { kind: 'hollow', count: 1 }]];
    levels.push({ ...level, legacyId, boss, bossVision: boss === 'herald' ? 'herald-memory' : undefined, before: BEFORE[legacyId], visions: VISIONS[legacyId], after: AFTER[legacyId], reward: REWARDS[legacyId], tip: TIPS[legacyId] });
  });
  return levels;
}

export const LEVELS: readonly LevelDef[] = buildJourney();

/** A throwaway level for fighting one creature alone, on the region of the level it belongs to. */
export function trialLevel(kind: CreatureKind): LevelDef {
  const home = LEVELS.find((l) => l.boss === kind) ?? LEVELS.find((l) => l.waves.some((w) => w.some((g) => g.kind === kind))) ?? LEVELS[0];
  return { ...home, name: `Trial · ${CREATURE_SPECS[kind].name}`, waves: [], boss: kind, scaling: NO_SCALING, before: undefined, bossVision: undefined, visions: undefined, after: undefined, reward: undefined, tip: undefined, trial: true };
}

export const levelById = (id: number): LevelDef | undefined => LEVELS.find((l) => l.id === id);
export const chapterOf = (level: LevelDef): ChapterDef => CHAPTERS[level.chapter - 1];

// The map and both first-person modes use the same measured footpath.
export const TRAIL_SCALE = 0.92;
// The outer trail skirts the market ridge, crosses the fen and doubles back inside
// the birches. Arc-length sampling keeps checkpoints apart on long, straight reaches.
const trailBends = [[11,87],[7,68],[13,54],[10,39],[19,19],[37,13],[55,16],[76,9],[90,24],[87,44],[93,62],[79,82],[63,89],[38,85],[25,73],[29,60],[23,46],[31,30],[48,29],[64,24],[76,37],[72,53],[77,65],[63,73],[45,69],[38,57],[41,43],[55,39],[64,49],[58,59],[50,54]];
const trailSamples: Array<[number,number,number]> = [];
const samplesPerBend = 16;
let trailLength = 0;
for(let i=0;i<trailBends.length-1;i++){
  const a=trailBends[Math.max(0,i-1)], b=trailBends[i], c=trailBends[i+1], d=trailBends[Math.min(i+2,trailBends.length-1)];
  for(let j=0;j<=samplesPerBend;j++){
    if(i && !j) continue;
    const t=j/samplesPerBend;
    const at=(k:number)=>0.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t);
    const x=at(0), z=at(1), last=trailSamples.at(-1);
    if(last) trailLength+=Math.hypot(x-last[0],z-last[1]);
    trailSamples.push([x,z,trailLength]);
  }
}
// Relax the sampled centreline around the same trunks, stones and pond used by collision.
const trees = forestLayout();
const blockers = [...trees, ...rockPlacements(trees).map(r => ({x:r.x,z:r.z,radius:r.scale[0]})),
  {x:25,z:-15,radius:8}];
const original = trailSamples.map(([x,z]) => [x,z]);
for (let pass=0; pass<90; pass++) {
  for (let i=0; i<trailSamples.length; i++) {
    const point=trailSamples[i], left=trailSamples[Math.max(0,i-1)], right=trailSamples[Math.min(i+1,trailSamples.length-1)];
    for (const axis of [0,1]) point[axis] += ((left[axis]+right[axis])*0.5-point[axis])*0.52+(original[i][axis]-point[axis])*0.027;
    for (const o of blockers) {
      const dx=(point[0]-50)*TRAIL_SCALE-o.x, dz=(point[1]-50)*TRAIL_SCALE-o.z;
      const d=Math.hypot(dx,dz), gap=o.radius+1.45-d;
      if (gap>0 && d>0) { point[0]+=dx/d*gap/TRAIL_SCALE; point[1]+=dz/d*gap/TRAIL_SCALE; }
    }
  }
}
trailLength=0;
for (let i=0;i<trailSamples.length;i++) {
  const p=trailSamples[i], prev=trailSamples[Math.max(0,i-1)];
  p[2]=trailLength+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);
}
// In the Deeps a boulder sits inside a pair of flared oaks. The walk
// takes its outside shoulder, then opens east of the second oak. Pin the
// ends to existing stations so the longer bend stays inside this reach.
function layDeepsBend() {
  const first=14*samplesPerBend, last=16*samplesPerBend;
  const worldPoint=(i:number)=>new Vector2(
    (trailSamples[i][0]-50)*TRAIL_SCALE,(trailSamples[i][1]-50)*TRAIL_SCALE);
  const a=worldPoint(first), b=worldPoint(last);
  const approach=a.clone().sub(worldPoint(first-1)).normalize();
  const departure=worldPoint(last+1).sub(b).normalize();
  const shoulder=new Vector2(-26.55,11.5), opening=new Vector2(-20.05,1.4);
  const line=new CurvePath<Vector2>();
  line.add(new CubicBezierCurve(a,a.clone().addScaledVector(approach,3.2),new Vector2(-26.55,14.5),shoulder));
  line.add(new CubicBezierCurve(shoulder,new Vector2(-26.55,8.3),new Vector2(-20.05,6.2),opening));
  line.add(new CubicBezierCurve(opening,new Vector2(-20.05,-1.0),b.clone().addScaledVector(departure,-2.5),b));
  const start=trailSamples[first][2], span=trailSamples[last][2]-start;
  const steps=Math.ceil(line.getLength()/.30);
  const tread:Array<[number,number,number]>=[];
  for(let i=1;i<steps;i++){
    const t=i/steps, p=line.getPoint(t);
    tread.push([50+p.x/TRAIL_SCALE,50+p.y/TRAIL_SCALE,start+t*span]);
  }
  trailSamples.splice(first+1,last-first-1,...tread);
}
layDeepsBend();

export function trailPoint(progress:number):[number,number] {
  const distance=Math.max(0,Math.min(1,progress))*trailLength;
  let lo=0,hi=trailSamples.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(trailSamples[mid][2]<distance)lo=mid;else hi=mid;}
  const a=trailSamples[lo],b=trailSamples[hi],u=(distance-a[2])/(b[2]-a[2]);
  return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
}
