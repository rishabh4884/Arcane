import * as THREE from 'three';
import { describe,expect,it,vi } from 'vitest';
import { LEVELS,trialLevel } from '../src/game/campaign.ts';
import { Encounter } from '../src/world/Encounter.ts';
import type { Stage } from '../src/world/World.ts';
import { fieldStage } from '../src/cutscene/fieldStage.ts';
import { Shot } from '../src/cutscene/Cutscene.ts';
import { SCRIPTS } from '../src/cutscene/scripts.ts';
import { GameEvents } from '../src/world/events.ts';
import { soilSurface } from '../src/world/woodlandLayout.ts';
import { terrainHeight } from '../src/world/spatial.ts';
import { Character } from '../src/world/rig/Character.ts';
import { HOLLOW_STAG, PALE_HERALD } from '../src/world/characters/bosses.ts';

vi.mock('../src/ui/EnemyIndicators.ts',()=>({EnemyIndicators:class {update(){} hit(){} reset(){} dispose(){}}}));

describe('a story body on the combat field',()=>{
  it('moves the lens around a fork between the trail and the first shot and clears it on the return',()=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(64,1.6);
    camera.position.set(0,2,8);camera.lookAt(0,1,-12);
    const start=camera.position.clone(),figure=new Character(HOLLOW_STAG,.5);
    const mark=figure.group.position.set(0,terrainHeight(0,-12),-12);
    const fork=new THREE.Mesh(new THREE.BoxGeometry(.64,6,.7), new THREE.MeshBasicMaterial());
    fork.position.set(0,2,4);scene.add(fork);
    const keys=[0,1].map(t=>({t,p:[0,2,-7+t] as [number,number,number],l:[0,1,-12] as [number,number,number]}));
    const stage=fieldStage({scene,camera} as Stage,[0,-12],mark,keys,[],[fork],figure);
    const shot=new Shot(stage),bounds=new THREE.Box3().setFromObject(fork);
    for(let i=0;i<=80;i++){
      shot.entrance=Math.min(i/40,1);shot.returnToTrail=Math.max(0,(i-40)/40);
      stage.field!.begin();shot.camera_(keys,i<40?0:1);stage.field!.finish();
      expect(bounds.containsPoint(camera.position)).toBe(false);
      if(i===0 || i===80)expect(camera.position.distanceTo(start)).toBeLessThan(1e-6);
    }
    shot.dispose();stage.field!.dispose();figure.dispose();fork.geometry.dispose();fork.material.dispose();
  });

  it.each([0,-14])('holds the same crook through a step clear of a root at x = %i',x=>{
    const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(61,16/9,.1,160);
    camera.position.set(0,1.84,5);camera.lookAt(0,1,-9);camera.updateMatrixWorld(true);
    const script=SCRIPTS['herald-fall'];
    const figure=new Character(PALE_HERALD,.53);
    figure.group.position.set(x,terrainHeight(x,-11),-11);
    figure.setYaw(script.bodyYaw!);
    const root=new THREE.Mesh(new THREE.BoxGeometry(1.3,.46,.71),new THREE.MeshBasicMaterial());
    root.position.set(x-.43,terrainHeight(x,-9.3)+.12,-9.3);
    scene.add(root,figure.group);
    const {staff,tongue,knot}=figure.bellStaff!;
    for(let i=0;i<40;i++)figure.update(1/24,{pose:'idle',progress:0,velocity:new THREE.Vector3(),
      faceYaw:null,look:camera.position,groundY:figure.group.position.y,continuous:true});
    const mark=figure.group.position.clone(),start=staff.getWorldPosition(new THREE.Vector3());
    const tip=knot.getWorldPosition(new THREE.Vector3()),swing=tongue.rotation.z;
    const palm=()=>figure.bones.handR.localToWorld(new THREE.Vector3(0,-.07,.02));
    const grip=staff.worldToLocal(palm());
    const base={scene,camera,mist:{emit:vi.fn()},particles:{emit:vi.fn()}} as unknown as Stage;
    const stage=fieldStage(base,script.fallenAt!,mark,script.camera,[],[root],figure,script.bodyYaw,script.bodyScale);
    const shot=new Shot(stage);
    script.build(shot);
    let last=mark.x,foot:THREE.Vector3|undefined;
    for(let k=0;k<=60;k++){
      shot.entrance=k/60;
      stage.field!.begin();shot.camera_(script.camera,0);script.tick(shot,0,1/24);
      shot.update(1/24);stage.field!.finish();
      const now=figure.group.getWorldPosition(new THREE.Vector3());
      if(!k){
        expect(now.distanceTo(mark)).toBeLessThan(.001);
        expect(staff.getWorldPosition(new THREE.Vector3()).distanceTo(start)).toBeLessThan(.001);
        expect(knot.getWorldPosition(new THREE.Vector3()).distanceTo(tip)).toBeLessThan(.001);
        expect(tongue.rotation.z).toBeCloseTo(swing,5);
      }
      if(k<=42)expect(staff.localToWorld(grip.clone()).distanceTo(palm()),'grip '+k).toBeLessThan(.012);
      if(k===42)foot=staff.getWorldPosition(new THREE.Vector3());
      if(foot){
        expect(foot.y).toBeCloseTo(terrainHeight(foot.x,foot.z),4);
        expect(staff.getWorldPosition(new THREE.Vector3()).distanceTo(foot)).toBeLessThan(.001);
      }
      expect(now.y).toBeCloseTo(terrainHeight(now.x,now.z),4);
      expect(Math.abs(now.x-last)).toBeLessThan(.09);
      last=now.x;
    }
    expect(last-x).toBeGreaterThan(.8);
    expect(last-x).toBeLessThan(1.35);
    expect(staff.localToWorld(grip.clone()).distanceTo(palm())).toBeGreaterThan(.28);
    shot.dispose();stage.field!.dispose();root.geometry.dispose();root.material.dispose();
  });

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
    expect(figure.u.uGroundY.value).toBeCloseTo(terrainHeight(5.2,-4.3),4);
    expect(figure.u.uHeight.value).toBeCloseTo(figure.design.height,4);
    enc.stop();expect(figure.group.parent).toBe(shot.root);
    shot.dispose();stage.field!.dispose();enc.dispose();
  });

  it.each([false,true])('grounds the same club before the farewell and preserves its transform (skipped %s)', skipped=>{
    const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(), events=new GameEvents(), cues:string[]=[];
    events.on(e=>cues.push(e.type==='encounter'?e.mode:e.type));
    const enc=new Encounter(scene,camera,[],()=>null,{events});
    const level=LEVELS.find(l=>l.boss==='gorrik')!;
    enc.startLevel({...level,waves:[],bossVision:undefined});
    for(let i=0;i<700 && enc.snapshot().mode!=='boss';i++)enc.update(.05,false,false);
    const foe=enc.targets().find(f=>f.boss)!,figure=foe.figure,club=figure.club!;
    const point=figure.group.position.set(5.2,terrainHeight(5.2,-4.3),-4.3);
    figure.setYaw(-.9);
    expect(club.root.parent).toBe(figure.bones.handR);
    if(skipped)enc.skipCurrentWave();
    else enc.impact(foe,'arrow',point,10000)();
    expect(enc.takeFallenBoss()).toBeUndefined();
    for(let i=0;i<145 && !club.settled;i++)enc.update(i%2?.05:.013,false,false);
    expect(club.settled).toBe(true);
    expect(club.root.parent).toBe(scene);
    expect(cues.filter(e=>e==='club-ground')).toHaveLength(1);
    expect(cues.filter(e=>e==='won')).toHaveLength(1);
    expect(cues.indexOf('club-ground')).toBeLessThan(cues.indexOf('won'));
    expect(enc.takeFallenBoss()).toBe(figure);
    club.root.updateWorldMatrix(true,true);
    const placed=club.root.matrixWorld.clone(), position=new THREE.Vector3();
    let lowest=Infinity;
    club.root.traverse(mesh=>{
      if(!(mesh instanceof THREE.Mesh))return;
      const vertices=mesh.geometry.getAttribute('position');
      for(let i=0;i<vertices.count;i++){
        position.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld);
        lowest=Math.min(lowest,position.y-soilSurface(position.x,position.z));
      }
    });
    expect(lowest).toBeCloseTo(0,4);
    const script=SCRIPTS['gorrik-fall'];
    let release=()=>{};
    const base={scene,camera,keep:(group:THREE.Group,dispose:()=>void)=>{scene.attach(group);release=dispose;},
      mist:{emit:vi.fn()},particles:{emit:vi.fn()}} as unknown as Stage;
    const stage=fieldStage(base,script.fallenAt!,point.clone(),script.camera,[],[],figure,script.bodyYaw);
    const shot=new Shot(stage);script.build(shot);stage.field!.begin();shot.update(0);stage.field!.finish();
    expect(shot.get('gorrik')).toBe(figure);enc.stop();
    shot.settleOnTrail(skipped);shot.dispose();stage.field!.dispose();
    club.root.updateWorldMatrix(true,false);
    expect(club.root.matrixWorld.elements.every((v,i)=>Math.abs(v-placed.elements[i])<1e-5)).toBe(true);
    expect(scene.getObjectByName(club.root.name)).toBe(club.root);
    release();expect(club.root.parent).toBe(null);enc.dispose();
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
