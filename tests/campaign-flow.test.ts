import * as THREE from 'three';
import { checkpointProgress, encounterMatrix, flowerBank, trailFrame } from '../src/world/journeyFrame.ts';
import { seededRandom, terrainHeight } from '../src/world/spatial.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../src/game/campaign.ts';
import { Progress } from '../src/game/Progress.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { SPELL_DAMAGE } from '../src/world/EncounterState.ts';
import { GameEvents, type GameEvent } from '../src/world/events.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class {
    hit() {}
    update() {}
    reset() {}
    dispose() {}
  },
}));

afterEach(() => vi.unstubAllGlobals());

describe('expanded campaign progression', () => {
  it('restores the same completed encounters and spells from a forty-level save', () => {
    const legacy = { completed: { 9: { time: 32, damageTaken: 0, stars: 3 }, 39: { time: 51, damageTaken: 14, stars: 2 } },
      learned: ['spell-13', 'spell-19'], last: 39 };
    const records = new Map([['arcane.journey.v1', JSON.stringify(legacy)]]);
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => records.get(key), setItem: (key: string, value: string) => records.set(key, value) } });
    const progress = new Progress();
    expect(progress.record(10)).toEqual(legacy.completed[9]);
    expect(progress.record(43)).toEqual(legacy.completed[39]);
    expect(progress.record(39)).toBeUndefined();
    expect(progress.lastPlayed).toBe(43);
    expect(progress.learned).toEqual(legacy.learned);
    progress.setLast(44);
    expect(new Progress().lastPlayed).toBe(44);
  });

  it('holds the Widow encounter in dialogue until her threat, then permits combat and victory', () => {
    const camera = new THREE.PerspectiveCamera(64, 16 / 9);
    camera.position.set(0, 1.85, 17);
    camera.lookAt(0, 1.2, -12);
    camera.updateMatrixWorld();
    const events = new GameEvents();
    const log: GameEvent[] = [];
    events.on((event) => log.push(event));
    const encounter = new Encounter(new THREE.Scene(), camera, [], () => null, { events });
    const advance = (frames: number) => { for (let i = 0; i < frames; i++) encounter.update(0.05, false, false); };
    try {
      encounter.startLevel(LEVELS.find((level) => level.boss === 'widow')!);
      advance(88);
      expect(encounter.snapshot().mode).toBe('boss-intro');
      expect(encounter.snapshot().boss).toBeNull();
      expect(encounter.cast('arrow')).toBe(false);
      expect(log.some((event) => event.type === 'boss-dialogue')).toBe(true);
      expect(log.some((event) => event.type === 'enemy-windup')).toBe(false);
      advance(600);
      expect(encounter.snapshot().mode).toBe('boss');
      expect(encounter.snapshot().boss?.health).toBeGreaterThan(0);
      expect(log.some((event) => event.type === 'boss-dialogue' && event.tense)).toBe(true);
      expect(encounter.cast('arrow')).toBe(true);
      expect(encounter.skipCurrentWave()).toBe(true);
      advance(54);
      expect(encounter.snapshot().mode).toBe('won');
    } finally {
      encounter.dispose();
    }
  });
});

it('brings a Hollow past the last flower on the trail side and back into striking range',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(64,16/9);
  const level=LEVELS[39],progress=checkpointProgress(level.id),{x,z,heading}=trailFrame(progress);
  camera.position.set(x,terrainHeight(x,z)+1.85,z);
  camera.lookAt(x+Math.sin(heading),camera.position.y,z-Math.cos(heading));
  camera.updateMatrixWorld();
  const foot={x:flowerBank.x,z:flowerBank.z,height:0,radius:.84,detour:true};
  const encounter=new Encounter(scene,camera,[foot],()=>null,{});
  const random=vi.spyOn(Math,'random').mockImplementation(seededRandom(5451));
  try{
    encounter.startLevel({...level,waves:[[{kind:'hollow',count:1}]]},encounterMatrix(progress),heading);
    for(let i=0;i<160&&!encounter.targets().length;i++)encounter.update(.05,false,false);
    const p=encounter.targets()[0].figure.group.position;
    p.set(-5.2,terrainHeight(-5.2,24.2),24.2);
    let min=Infinity,side=0;
    for(let i=0;i<440;i++){
      encounter.update(.05,false,false);
      const dx=p.x-foot.x,dz=p.z-foot.z;
      const d=Math.hypot(dx,dz);
      if(d<min){min=d;side=dx*Math.cos(heading)+dz*Math.sin(heading);}
      if(Math.hypot(p.x-x,p.z-z)<=3.4)break;
    }
    expect(min).toBeGreaterThan(1.3);
    expect(side).toBeGreaterThan(1);
    expect(Math.hypot(p.x-x,p.z-z)).toBeLessThanOrEqual(3.4);
  }finally{random.mockRestore();encounter.dispose();}
});

it.each([1,1.18])('keeps a %s scale Antlered Hollow in the shot and the skull target on its lowered head', scale => {
  const camera = new THREE.PerspectiveCamera(64,16/9);
  camera.position.set(0,1.85,0);
  camera.rotation.x = -.06;
  camera.updateMatrixWorld();
  const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null,{});
  const random = vi.spyOn(Math,'random').mockImplementation(seededRandom(5461));
  try {
    encounter.startLevel({...LEVELS[0],waves:[[{kind:'hollow',count:1}]]});
    const step = () => encounter.update(1/30,false,false);
    for (let i=0;i<300 && !encounter.targets().length;i++) step();
    const a = encounter.targets()[0], {bones,group} = a.figure;
    group.scale.setScalar(scale);
    group.position.set(0,terrainHeight(0,-5.2),-5.2);
    a.figure.setYaw(0);
    const joint = (key:string) => bones[key].getWorldPosition(new THREE.Vector3());
    let tellFrames = 0, high = 0, far = 0, startX = 0;
    for(let frame=0;frame<540;frame++){
      step();
      if(a.state.pose==='windup'){
        tellFrames++;
        for(const key of ['eyes','handL','handR']){
          const ndc=joint(key).project(camera);
          high=Math.max(high,Math.abs(ndc.y));
          far=Math.max(far,Math.abs(ndc.x));
        }
        if(a.state.progress>.7 && a.state.progress<.85) startX=joint('handR').project(camera).x;
      }
      if(a.state.pose==='strike')break;
    }
    expect(tellFrames).toBeGreaterThanOrEqual(83);
    expect(high).toBeLessThan(.95);
    expect(far).toBeLessThan(.94);
    expect(encounter.player.health).toBeLessThan(100);
    expect(joint('handR').project(camera).x).toBeGreaterThan(startX+.1);
    const eyes=joint('eyes');
    const ray=new THREE.Ray(camera.position,eyes.clone().sub(camera.position).normalize());
    expect(encounter.intersectFoe(a,ray,new THREE.Vector3())).not.toBeNull();
    const point=encounter.bodyPoint(a,ray,new THREE.Vector3());
    expect(Math.abs(point.y-joint('head').y)).toBeLessThan(.15);
    const health=a.state.health;
    encounter.impact(a,'arrow',point)();
    expect(health-a.state.health).toBe(Math.round(SPELL_DAMAGE.arrow!*1.6));
  } finally {
    random.mockRestore();
    encounter.dispose();
  }
});
