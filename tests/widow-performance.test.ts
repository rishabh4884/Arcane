import * as THREE from 'three';
import {expect, it, vi} from 'vitest';
import {LEVELS} from '../src/game/campaign.ts';
import {Encounter} from '../src/world/Encounter.ts';
import {checkpointProgress, encounterMatrix, trailFrame} from '../src/world/journeyFrame.ts';
import {Shot} from '../src/cutscene/Cutscene.ts';
import {SCRIPTS} from '../src/cutscene/scripts.ts';
import {fieldStage} from '../src/cutscene/fieldStage.ts';
import {terrainHeight} from '../src/world/spatial.ts';
import {nurseryBed} from '../src/world/nurseryBed.ts';
import {disposeGroup} from '../src/world/vfx.ts';
import type {Character} from '../src/world/rig/Character.ts';
import type {Stage} from '../src/world/World.ts';

vi.mock('../src/ui/EnemyIndicators.ts',()=>({EnemyIndicators:class {update(){} hit(){} reset(){} dispose(){}}}));

it.each(['tide','meteor','hound','level'] as const)('leaves living shells nested through %s and keeps the place of the fatal blow',finish=>{
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(64,16/9);
  const level=LEVELS.find(l=>l.boss==='widow')!;
  const station=checkpointProgress(level.id), {x,z,heading}=trailFrame(station);
  camera.position.set(x,terrainHeight(x,z)+1.85,z);
  camera.lookAt(x+Math.sin(heading),camera.position.y,z-Math.cos(heading));
  camera.updateMatrixWorld();
  const fight=new Encounter(scene,camera,[],()=>null);
  fight.startLevel(level,encounterMatrix(station),heading);
  try{
    const frame=()=>fight.update(1/30,false,false);
    for(let i=0;i<1000&&fight.snapshot().mode!=='boss';i++)frame();
    const eggs=fight.targets().filter(f=>f.kind==='egg');
    expect(eggs).toHaveLength(2);
    const before=eggs.map(f=>f.figure.group.position.clone());
    const mother=fight.targets().find(f=>f.kind==='widow')!;
    const p=mother.figure.group.position;
    if(finish==='tide'){
      fight.resolve('tide',new THREE.Ray(camera.position,camera.getWorldDirection(new THREE.Vector3())),mother,p);
      let furthest=0;
      const start=p.clone(),last=start.clone();
      for(let i=0;i<87;i++){
        frame();
        expect(p.distanceTo(last)).toBeLessThan(.52);
        furthest=Math.max(furthest,start.distanceTo(p));last.copy(p);
      }
      expect(furthest).toBeGreaterThan(3.6);
      expect(eggs.map(e=>e.state.health)).toEqual([4,4]);
      const impact=p.clone();
      mother.state.health=1;
      fight.impact(mother,'tide',impact)();
      expect(p.distanceTo(impact)).toBeLessThan(.001);
    }else if(finish==='level')fight.skipLevel();
    else{
      const quarry=fight.secretQuarry(finish==='hound');
      expect(quarry).toHaveLength(1);
      quarry[0].take();
    }
    frame();
    const brood:Character[]=[];
    const body=fight.takeFallenBoss(brood)!;
    expect(body).toBe(mother.figure);
    expect(brood).toHaveLength(2);
    brood.forEach((egg,i)=>{
      expect(egg).toBe(eggs[i].figure);
      expect(egg.group.position.distanceTo(before[i])).toBeLessThan(.001);
      egg.dispose();
    });
    body.dispose();
  }finally{fight.dispose();}
});

it.each([0,1,2])('stages the Widow in the nursery and keeps the clutch after %i losses',lost=>{
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(64,16/9);
  const level=LEVELS.find(l=>l.boss==='widow')!;
  const station=checkpointProgress(level.id), {x,z,heading}=trailFrame(station);
  camera.position.set(x,terrainHeight(x,z)+1.85,z);
  camera.lookAt(x+Math.sin(heading),camera.position.y,z-Math.cos(heading));
  camera.updateMatrixWorld();
  const fight=new Encounter(scene,camera,[],()=>null,{});
  fight.startLevel(level,encounterMatrix(station),heading);
  const sample=new THREE.Vector3();
  const passes:number[]=[];
  for(let i=0;i<600&&fight.snapshot().mode!=='boss';i++){
    fight.update(.05,false,false);
    if(i%10)continue;
    const mother=fight.targets().find(f=>f.kind==='widow');
    if(!mother)continue;
    mother.figure.bones.head.getWorldPosition(sample).project(camera);
    expect(Math.abs(sample.x)).toBeLessThan(.85);
    expect(Math.abs(sample.y)).toBeLessThan(.9);
    expect(sample.z).toBeLessThan(1);
    passes.push(sample.x);
  }
  expect(passes.length).toBeGreaterThan(20);
  expect(passes[0]).toBeGreaterThan(.24);
  expect(passes.at(-1)).toBeLessThan(0);
  const mother=fight.targets().find(f=>f.kind==='widow')!;
  const eggs=fight.targets().filter(f=>f.kind==='egg');
  const before=eggs.map(f=>f.figure.group.position.clone());
  for(const egg of eggs.slice(0,lost))for(let j=0;j<5;j++)fight.impact(egg,'arrow',egg.figure.group.position.clone())();
  if(lost===0)fight.skipCurrentWave();
  else fight.impact(mother,'arrow',mother.figure.group.position.clone(),10000)();
  fight.update(.05,false,false);
  expect(fight.snapshot().mode).toBe('won');
  const brood:Character[]=[];
  const body=fight.takeFallenBoss(brood)!;
  expect(brood).toHaveLength(2-lost);
  const script=SCRIPTS['widow-gift'];
  const bed=nurseryBed(before.map(p=>[p.x,p.z] as const),terrainHeight);
  scene.add(bed);
  const stage=fieldStage({scene,camera,illuminate:vi.fn()} as unknown as Stage,script.fallenAt!,body.group.position.clone(),script.camera,[],[bed],body);
  stage.fall!.carryBrood(brood);
  fight.stop();
  const shot=new Shot(stage);
  script.build(shot);
  const taps=script.sounds!.filter(c=>c.kind.startsWith('shell-') && c.when!(shot));
  expect(taps.map(c=>c.kind)).toEqual(['shell-tap','shell-answer'].slice(lost));
  expect(!!script.lines[0].alternate!(shot)).toBe(lost>0);
  for(let i=0;i<165;i++){
    const t=shot.t=Math.max(0,i/30-stage.fall!.duration);
    shot.entrance=Math.min(1,i/30/stage.fall!.duration);
    stage.field!.begin();shot.camera_(script.camera,t);script.tick(shot,t,1/30);shot.update(1/30);stage.field!.finish();
    if(t>=1 && t<3.9)before.forEach((p,k)=>{
      const mark=sample.copy(p).add(new THREE.Vector3(0,.55,0)).project(camera);
      expect(Math.abs(mark.x)).toBeLessThan(.77);
      expect(Math.abs(mark.y)).toBeLessThan(.53);
      expect(Math.sign(mark.x)).toBe(k?1:-1);
      if(k>=lost && Math.abs(t-(k?2.04:1.3))<.022)expect(eggs[k].figure.u.uFlash.value).toBeGreaterThan(.1);
    });
    if(i%10)continue;
    brood.forEach((egg,k)=>{
      expect(shot.get('brood-'+k)).toBe(eggs[lost+k].figure);
      expect(egg.group.getWorldPosition(sample).distanceTo(before[lost+k])).toBeLessThan(.001);
    });
    if(shot.entrance<1)continue;
    for(const side of ['L','R'])for(let k=1;k<=4;k++){
      const toe=body.bones['foot'+k+side].localToWorld(sample.set(side==='L'?.06:-.06,-.05,.08));
      expect(Math.abs(toe.y-terrainHeight(toe.x,toe.z))).toBeLessThan(.035);
    }
  }
  shot.dispose();stage.field!.dispose();fight.dispose();disposeGroup(bed);
});

it('holds the tapping shell in both claws, loses it, then folds over the empty cup',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(51,16/9);
  const script=SCRIPTS['widow-memory'];
  const shot=new Shot({scene,camera,illuminate:vi.fn()} as unknown as Stage);
  script.build(shot);
  const mother=shot.get('widow'),egg=shot.get('egg');
  const rain=shot.root.getObjectByName('Rain across the cradle') as THREE.Mesh<THREE.BufferGeometry,THREE.Material>;
  const disposeRain=vi.spyOn(rain.material,'dispose');
  const taps=script.sounds!.filter(c=>c.kind.startsWith('shell-')).map(c=>Math.round(c.at*30));
  const pulses:number[]=[];
  let beforeLoss=0,worstFoot=0;
  try{
    for(let i=0;i<=script.duration*30;i++){
      const t=shot.t=i/30;
      shot.camera_(script.camera,t);script.tick(shot,t,1/30);shot.update(1/30);
      if(taps.includes(i))pulses.push(egg.u.uFlash.value);
      if(t<=3.58)continue;
      for(const side of ['L','R']){
        const sign=side==='L'?1:-1;
        for(let k=1;k<=4;k++){
          const foot=mother.bones['foot'+k+side].localToWorld(new THREE.Vector3(.06*sign,-.05,.08));
          worstFoot=Math.max(worstFoot,Math.abs(foot.y-shot.ground(foot.x,foot.z)));
        }
        if(t>=5.91&&t<=7.26||side==='L'&&t<4.87){
          const claw=mother.bones['claw1'+side];
          const tip=egg.bones.shell.worldToLocal(claw.localToWorld(new THREE.Vector3(.02*sign,-.245,.10)));
          // Match the egg's tapered ellipsoid, independent of the animated rock.
          const y=(tip.y-.55)/.55, taper=1-.20*y;
          const surface=Math.hypot(tip.x/(.42*taper),tip.z/(.39*taper),y);
          expect(surface).toBeCloseTo(1,1);
        }
      }
      const head=mother.bones.head.getWorldPosition(new THREE.Vector3());
      if(i===222)beforeLoss=head.y;
      if(t>11)expect(beforeLoss-head.y).toBeGreaterThan(.32);
    }
    expect(worstFoot).toBeLessThan(.035);
    expect(pulses).toHaveLength(3);
    expect(pulses[2]).toBeLessThan(pulses[1]);
    expect(egg.group.visible).toBe(false);
  }finally{shot.dispose();}
  expect(disposeRain).toHaveBeenCalledOnce();
  expect(shot.root.parent).toBeNull();
});
