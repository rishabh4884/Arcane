import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/game/campaign.ts';
import { BELL_CONTACT } from '../src/world/bronze.ts';
import { landmarkMatrix } from '../src/world/journeyFrame.ts';
import { alderBells, bellMeadow } from '../src/world/roadside.ts';
import { seededRandom } from '../src/world/spatial.ts';
import { disposeGroup } from '../src/world/vfx.ts';

describe('the wind on the bell road',()=>{
  it.each([33,39])('rings on contact in the planted frame at the old marker %i',id=>{
    const matrix=landmarkMatrix(LEVELS.find(s=>s.legacyId===id)!);
    const bed=(x:number,z:number)=>.05*x-.12*z;
    const line=id===33?bellMeadow(bed,seededRandom(83),matrix):alderBells(bed,matrix);
    line.group.applyMatrix4(matrix);
    const clappers=line.group.getObjectsByProperty('name','Suspended clapper');
    expect(clappers).toHaveLength(16);
    const strikes=new Set<THREE.Object3D>();
    let hadFreeSwing=false;
    const note=(hook:THREE.Vector3,size:number,speed:number)=>{
      const tongue=clappers.find(c=>c.parent!.getWorldPosition(new THREE.Vector3()).distanceTo(hook)<.0001)!;
      expect(tongue.parent!.scale.x).toBeCloseTo(size);
      expect(Math.abs(tongue.rotation.z)).toBeCloseTo(BELL_CONTACT,5);
      expect(speed).toBeGreaterThan(.6);
      strikes.add(tongue);
    };
    for(let i=0;i<30*48;i++){
      line.update(i/30,note);
      hadFreeSwing ||= clappers.some(c=>c.rotation.z*c.parent!.rotation.z<-.003);
    }
    expect(hadFreeSwing).toBe(true);
    expect(strikes.size).toBe(id===33?2:3);
    // Resuming in the middle of a new gust never plays a backlog of notes.
    const backlog=()=>{throw new Error('a stale note');};
    for(let i=0;i<64;i++)line.update(120+i*.33,backlog);
    disposeGroup(line.group);
  });
});
