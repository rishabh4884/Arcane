import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { trialLevel } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import { GameEvents, type GameEvent } from '../src/world/events.ts';
import { traceArc, warningArc, warningPath, disposeWarning, type Warning } from '../src/world/fx/attackWarning.ts';
import { soilSurface } from '../src/world/woodlandLayout.ts';
import { terrainHeight } from '../src/world/spatial.ts';

vi.mock('../src/ui/EnemyIndicators.ts', () => ({
  EnemyIndicators: class { update() {} hit() {} reset() {} dispose() {} },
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

describe('the last stride of a charge', () => {
  function runUp(kind: 'widow'|'gorrik'|'stag'|'thornback', gap: number, campaign = false) {
    const camera = new THREE.PerspectiveCamera(64,16/9);
    camera.position.set(0,1.85,17);
    camera.updateMatrixWorld();
    const events = new GameEvents();
    const encounter = new Encounter(new THREE.Scene(),camera,[],()=>null,{events});
    const level = trialLevel(kind);
    if (campaign) level.trial = false;
    encounter.startLevel(level);
    for (let i=0; i<800 && (i<186 || encounter.snapshot().mode!=='boss'); i++) encounter.update(.05,false,false);
    const actor = encounter.targets().find(foe=>foe.kind===kind)!;
    const p = actor.figure.group.position;
    p.set(0,terrainHeight(0,17-gap),17-gap);
    const hits: number[] = [];
    const distance = () => Math.hypot(camera.position.x-p.x,camera.position.z-p.z);
    events.on(e=>{if(e.type==='player-hurt')hits.push(distance());});
    const step = (dt:number) => encounter.update(dt,false,false);
    return {camera,encounter,actor,p,distance,hits,step,events};
  }

  it.each([6,8,12,17.7,20])('lands from %f metres with the mask in frame and the claw sound on the plant',gap=>{
    const {camera,encounter,actor,hits,step,events}=runUp('widow',gap);
    camera.position.y+=terrainHeight(camera.position.x,camera.position.z);
    camera.updateMatrixWorld();
    const feet:number[]=[],beats:number[]=[],hurt:number[]=[];
    let frame=0;
    const lastHand=new THREE.Vector3();
    events.on(event=>{
      if(event.type==='player-hurt')hurt.push(frame);
      if(event.type==='widow-landing')beats.push(frame);
    });
    try{
      expect(encounter.forceAttack('pounce')).toBe(true);
      const f=actor.figure;
      for(;frame<30*5.3;frame++){
        step(1/30);
        if(!beats.length)continue;
        if(beats[0]===frame){
          for(const side of ['L','R'])for(let k=1;k<=4;k++){
            const foot=f.bones['foot'+k+side].localToWorld(new THREE.Vector3(.06*(side==='L'?1:-1),-.05,.08));
            feet.push(Math.abs(foot.y-soilSurface(foot.x,foot.z)));
          }
        }
        const head=f.bones.head.getWorldPosition(new THREE.Vector3());
        const hand=f.bones.handL.getWorldPosition(new THREE.Vector3());
        if(frame>30*4.4 && gap<=17.7)expect(hand.distanceTo(lastHand)).toBeLessThan(.11);
        lastHand.copy(hand);
        const aim=new THREE.Ray(camera.position,head.clone().sub(camera.position).normalize());
        expect(encounter.bodyPoint(actor,aim,new THREE.Vector3()).distanceTo(head)).toBeLessThan(.005);
        expect(Math.abs(head.project(camera).y)).toBeLessThan(.82);
      }
      expect(beats).toHaveLength(1);
      if(gap<=17.7)expect(hurt).toEqual(beats);
      else expect(hits).toHaveLength(0);
      expect(Math.max(...feet)).toBeLessThan(.035);
    }finally{encounter.dispose();}
  });

  it.each([20,24,30,60])('includes the very end of the painted lane at %i fps', fps=>{
    for (const gap of [17.7,17.7001]) {
      const {encounter,step,hits} = runUp('widow',gap);
      try {
        expect(encounter.forceAttack('pounce')).toBe(true);
        for(let i=0;i<fps*3;i++)step(1/fps);
        expect(hits).toHaveLength(gap===17.7 ? 1 : 0);
      } finally { encounter.dispose(); }
    }
  });

  it.each([20,24,30,60])('applies the pounce once, on entering reach at %i fps', fps => {
    const {encounter,actor,hits,distance,step} = runUp('widow',17.5);
    try {
      expect(encounter.forceAttack('pounce')).toBe(true);
      for(let i=0;i<fps*3;i++){
        step(1/fps);
        expect(hits).toHaveLength(distance()<=actor.spec.radius+1.5 ? 1 : 0);
      }
      expect(hits).toHaveLength(1);
      expect(encounter.player.health).toBe(100-actor.state.damage);
    } finally { encounter.dispose(); }
  });

  it.each([
    ['thornback','gore',10,1], ['stag','charge',13,1],
    ['widow','pounce',13,1], ['gorrik','rush',13,1.14],
  ] as const)('limits %s’s warning and travel to the same range, including a partial final frame', (kind,attack,speed,haste) => {
    const {encounter,actor,hits,step,p} = runUp(kind,20);
    try {
      if (haste>1) {
        actor.state.health=actor.state.maxHealth*.6;
        encounter.impact(actor,'arrow',p.clone())();
      }
      expect(encounter.forceAttack(attack)).toBe(true);
      const travel = speed*actor.state.strikeTime/haste;
      const start = p.clone();
      step(1/24);
      const lane = encounter.group.getObjectByName('Charge path') as Warning;
      const z = lane.geometry.attributes.position;
      expect(Math.max(...Array.from({length:z.count},(_,i)=>z.getZ(i)))-start.z)
        .toBeCloseTo(travel+actor.spec.radius+1.5,4);
      for(let i=0; i<96; i++) step(1/24);
      expect(p.z-start.z).toBeCloseTo(travel,5);
      expect(hits).toEqual([]);
    } finally { encounter.dispose(); }
  });

  it('allows a ward to stop a rushing body before it reaches the player', () => {
    const {camera,encounter,actor,hits,step,distance} = runUp('stag',12);
    try {
      expect(encounter.forceAttack('charge')).toBe(true);
      expect(encounter.cast('shield')).toBe(true);
      const ward=encounter.raiseWard(new THREE.Ray(camera.position.clone(),new THREE.Vector3(0,0,-1)));
      for(let i=0;i<90;i++)step(1/30);
      expect(ward.strikes).toBe(1);
      expect(encounter.player.shield).toBe(45-actor.state.damage);
      expect(distance()).toBeGreaterThan(actor.spec.radius+1.5);
      expect(hits).toEqual([]);
    } finally { encounter.dispose(); }
  });

  it('does not finish a cancelled charge when the stagger ends', () => {
    const {encounter,actor,hits,step,distance,p} = runUp('thornback',9);
    try {
      expect(encounter.forceAttack('gore')).toBe(true);
      for(let i=0;i<59;i++)step(1/30);
      expect(actor.state.pose).toBe('strike');
      const before=distance();
      encounter.impact(actor,'summon',p.clone())();
      expect(actor.state.pose).toBe('stagger');
      for(let i=0;i<36;i++)step(1/30);
      expect(actor.state.pose).toBe('recover');
      expect(distance()).toBeCloseTo(before);
      expect(hits).toEqual([]);
    } finally { encounter.dispose(); }
  });

  it('uses the same distance through a thaw and an uneven frame cadence', () => {
    const {encounter,actor,hits,step,distance} = runUp('widow',19);
    try {
      expect(encounter.forceAttack('pounce')).toBe(true);
      actor.state.slow=3.16;
      const cadence=[.041,.008,.05,.026,.016];
      for(let i=0;i<170;i++)step(cadence[i%cadence.length]);
      expect(actor.state.pose).toBe('recover');
      expect(distance()).toBeCloseTo(19-13*1.1,5);
      expect(hits).toEqual([]);
    } finally { encounter.dispose(); }
  });

  it('loses the charge when the campaign camera turns away mid-stride', () => {
    const {camera,encounter,actor,hits,step,distance} = runUp('widow',11,true);
    try {
      expect(encounter.forceAttack('pounce')).toBe(true);
      for(let i=0;i<51;i++)step(1/30);
      expect(actor.state.pose).toBe('strike');
      const before=distance();
      expect(before).toBeLessThan(11);
      camera.rotateY(Math.PI);camera.updateMatrixWorld();
      step(1/30);
      camera.rotateY(Math.PI);camera.updateMatrixWorld();
      for(let i=0;i<34;i++)step(1/30);
      expect(distance()).toBeCloseTo(before);
      expect(hits).toEqual([]);
    } finally { encounter.dispose(); }
  });
});
