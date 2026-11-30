import * as THREE from 'three';
import { describe,expect,it,vi } from 'vitest';
import { LEVELS,trialLevel } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import type { Stage } from '../src/world/World.ts';
import { fieldStage } from '../src/cutscene/fieldStage.ts';
import { Shot } from '../src/cutscene/Cutscene.ts';
import { SCRIPTS } from '../src/cutscene/scripts.ts';
import { terrainHeight } from '../src/world/spatial.ts';

vi.mock('../src/ui/EnemyIndicators.ts',()=>({EnemyIndicators:class {update(){} reset(){} dispose(){}}}));

describe('a story body on the combat field',()=>{
  it('keeps the evaluated Herald, his scale, wrist, carried staff and incoming lens through the handoff',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(64,1.6,.1,220);
    camera.position.set(3,2,11);camera.lookAt(1,1,-8);camera.updateMatrixWorld(true);
    const level=LEVELS.find(l=>l.boss==='herald')!,enc=new Encounter(scene,camera,[],()=>null,{});
    enc.startLevel({...level,waves:[],bossVision:undefined});
    for(let i=0;i<240;i++)enc.update(.05,false,false);
    expect(enc.skipCurrentWave()).toBe(true);
    enc.update(.05,false,false);
    const figure=enc.takeFallenBoss()!;
    expect(figure.kind).toBe('herald');
    expect(enc.takeFallenBoss()).toBeUndefined();
    const p=figure.group.position.set(5.2,terrainHeight(5.2,-4.3),-4.3);
    figure.setYaw(-1.1);figure.group.updateWorldMatrix(true,true);
    const world=(o:THREE.Object3D)=>o.getWorldPosition(new THREE.Vector3());
    const wrist=world(figure.bones.handR), staff=figure.bellStaff!.staff, foot=world(staff), eye=camera.position.clone();
    const script=SCRIPTS['herald-fall'];
    const base={scene,camera,mist:{emit:vi.fn()},particles:{emit:vi.fn()}} as unknown as Stage;
    const stage=fieldStage(base,script.fallenAt!,p.clone(),script.camera,[],[],figure,script.bodyYaw,script.bodyScale);
    const shot=new Shot(stage);script.build(shot);shot.entrance=0;
    expect(shot.get('herald')).toBe(figure);
    expect(shot.root.getObjectByName('The Herald’s bell staff')).toBe(staff);
    stage.field!.begin();shot.camera_(script.camera,0);script.tick(shot,0,0);shot.update(0);stage.field!.finish();
    expect(eye.distanceTo(camera.position)).toBeLessThan(.0001);
    expect(world(staff).distanceTo(foot)).toBeLessThan(.001);
    expect(world(figure.bones.handR).distanceTo(wrist)).toBeLessThan(.015);
    expect(figure.group.getWorldScale(new THREE.Vector3()).y).toBeCloseTo(1);
    enc.stop();expect(figure.group.parent).toBe(shot.root);
    shot.dispose();stage.field!.dispose();enc.dispose();
  });

  it('lets a trial clear its own body when the simulation changes',()=>{
    const enc=new Encounter(new THREE.Scene(),new THREE.PerspectiveCamera(),[],()=>null,{});
    enc.startLevel(trialLevel('herald'));
    for(let i=0;i<120;i++)enc.update(.05,false,false);
    enc.skipCurrentWave();
    expect(enc.takeFallenBoss()).toBeUndefined();
    enc.stop();expect(enc.snapshot().boss).toBeNull();enc.dispose();
  });
});
