import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { trialLevel } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { GameEvents, type GameEvent } from '../src/world/events.ts';
import { traceArc, warningArc, warningPath, disposeWarning, type Warning } from '../src/world/fx/attackWarning.ts';
import { soilSurface } from '../src/world/woodlandLayout.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class { update() {} reset() {} dispose() {} },
}));

function checkSlope(mesh: Warning) {
  const { position } = mesh.geometry.attributes;
  let low = Infinity, high = -Infinity, gap = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    low = Math.min(low,y);
    high = Math.max(high,y);
    gap = Math.max(gap, Math.abs(y - soilSurface(position.getX(i),position.getZ(i)) - .021));
  }
  expect(high-low).toBeGreaterThan(.12);
  expect(gap).toBeLessThan(.00001);
}

describe('painted ground warnings', () => {
  it.each([['grael','roots','root'],['king','hands','hand']] as const)(
    'times the last %s earth break to the contact frame and cleans up the soil',
    (kind,attack,growth) => {
      const camera = new THREE.PerspectiveCamera(64,16/9);
      camera.position.set(0,1.85,17);
      camera.updateMatrixWorld();
      const events = new GameEvents();
      const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null,{events});
      let frame=0;
      const log: {frame:number, event:GameEvent}[] = [];
      events.on(event=>log.push({frame,event}));
      const advance = (count:number) => {
        for (let i=0; i<count; i++) {frame++; encounter.update(1/30,false,false);}
      };
      try {
        encounter.startLevel(trialLevel(kind));
        advance(270);
        const baseline = encounter.group.children.length;
        expect(encounter.forceAttack(attack)).toBe(true);
        advance(160);
        const sounds = log.filter(({event})=>event.type==='earth-break' && event.growth===growth);
        const hurt = log.filter(({event})=>event.type==='player-hurt');
        expect(sounds).toHaveLength(2);
        expect(hurt).toHaveLength(1);
        expect(sounds[0].frame).toBeLessThan(hurt[0].frame);
        expect(sounds[1].frame).toBe(hurt[0].frame);
        expect(encounter.group.children).toHaveLength(baseline);
      } finally { encounter.dispose(); }
    },
  );

  it('fits every stroke to the bank and keeps the outer edge on the intended radius', () => {
    const arc = warningArc('#ffd07f');
    const centre = new THREE.Vector3(-37.25, 5, 29.78);
    for (const radius of [1.75, 2.55, 4]) {
      traceArc(arc, centre, radius, .9, .7);
      checkSlope(arc);
      const {position, uv} = arc.geometry.attributes;
      for (let i=0; i<position.count; i++) {
        if (uv.getY(i) !== 1) continue;
        expect(Math.hypot(position.getX(i) - centre.x, position.getZ(i) - centre.z)).toBeCloseTo(radius, 4);
      }
    }
    disposeWarning(arc);
    const path = warningPath(centre, new THREE.Vector3(-38.2, 0, 13.16), 1.44, new THREE.Color(), 'spikes');
    checkSlope(path);
    disposeWarning(path);
  });

  it('shows the full reach of the club from the first tell through a slowed backswing', () => {
    const camera = new THREE.PerspectiveCamera(64,16/9);
    camera.position.set(0,1.85,17);
    camera.updateMatrixWorld();
    const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null);
    const advance = (n:number) => { for (let i=0; i<n; i++) encounter.update(.05,false,false); };
    try {
      encounter.startLevel(trialLevel('gorrik'));
      advance(186);
      expect(encounter.forceAttack('club')).toBe(true);
      const { state, figure } = encounter.targets()[0];
      state.slow = 4;
      for (const frames of [1,18,20]) {
        advance(frames);
        const arc = encounter.group.getObjectByName('Attack reach') as Warning;
        expect(arc.visible).toBe(true);
        expect(state.pose).toBe('windup');
        expect(arc.material.uniforms.uProgress.value).toBeCloseTo(state.progress);
        const {position} = arc.geometry.attributes;
        const {x,z} = figure.group.position;
        expect(Math.hypot(position.getX(0)-x, position.getZ(0)-z)).toBeCloseTo(4,4);
      }
    } finally { encounter.dispose(); }
  });

  it('keeps a slowed rush on the body clock, then removes the lane on interruption', () => {
    const camera = new THREE.PerspectiveCamera(64, 16/9);
    camera.position.set(0,1.85,17);
    camera.updateMatrixWorld();
    const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null);
    const advance = (n:number) => { for (let i=0; i<n; i++) encounter.update(.05,false,false); };
    try {
      encounter.startLevel(trialLevel('gorrik'));
      advance(186);
      expect(encounter.forceAttack('rush')).toBe(true);
      const { state } = encounter.targets()[0];
      state.slow = 4;
      advance(30);
      expect(state.pose).toBe('windup');
      const lane = encounter.group.getObjectByName('Charge path') as Warning;
      expect(lane.material.uniforms.uProgress.value).toBeCloseTo(state.progress);
      camera.position.x += .65;
      camera.updateMatrixWorld();
      advance(1);
      const {position,uv} = lane.geometry.attributes;
      const end = new THREE.Box3();
      for(let i=0; i<position.count; i++) {
        if (uv.getX(i)===1) end.expandByPoint(new THREE.Vector3().fromBufferAttribute(position,i));
      }
      const target = end.getCenter(new THREE.Vector3());
      expect(target.x).toBeCloseTo(camera.position.x,5);
      expect(target.z).toBeCloseTo(camera.position.z,5);
      const span = end.getSize(new THREE.Vector3());
      expect(Math.hypot(span.x,span.z)/2).toBeCloseTo(state.spec.radius+1.5,5);
      const disposed = vi.spyOn(lane.geometry,'dispose');
      expect(state.interrupt()).toBe(true);
      advance(1);
      expect(lane.parent).toBeNull();
      expect(disposed).toHaveBeenCalledOnce();
    } finally { encounter.dispose(); }
  });
});
