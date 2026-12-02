import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Obstacle } from '../src/world/spatial.ts';
import { UnderwoodHunt } from '../src/world/fx/underwoodHunt.ts';
import { ForestSecret } from '../src/world/fx/forestSecrets.ts';
import { prepareMeteorStone } from '../src/world/fx/crystalMeteor.ts';
import { ParticleSystem } from '../src/world/particles.ts';

function forest(){
  const particles=new ParticleSystem(24);
  return {obstacles:[] as Obstacle[],particles,mist:particles,eye:new THREE.Vector3(0,1.8,8),shake:vi.fn(),light:vi.fn(),sound:vi.fn()};
}

describe('forest secrets',()=>{
  it('breaks the star at ground contact and keeps the ore usable for a second invocation',()=>{
    const stone=prepareMeteorStone(),released=vi.fn(),take=vi.fn(),fx=forest();
    stone.shell.addEventListener('dispose',released);
    for(let i=0;i<2;i++){
      const meteor=new ForestSecret('rishabh',new THREE.Vector3(i,0,0),[{position:()=>new THREE.Vector3(),take}],fx,stone);
      const soil=meteor.group.getObjectByName('Leaf mould pushed up against the fallen star')!;
      meteor.update(1.29);
      expect(fx.obstacles).toHaveLength(0);
      expect(soil.visible).toBe(false);expect(take).toHaveBeenCalledTimes(i);
      meteor.update(.02);meteor.update(5);
      expect(soil.visible).toBe(true);expect(take).toHaveBeenCalledTimes(i+1);
      expect(fx.obstacles).toHaveLength(1);
      expect(fx.obstacles[0].radius).toBeGreaterThan(1);
      const footprint=fx.obstacles[0];
      meteor.setVisible(false);expect(fx.obstacles).toHaveLength(0);
      meteor.setVisible(true);meteor.setVisible(true);expect(fx.obstacles).toEqual([footprint]);
      meteor.dispose();expect(fx.obstacles).toHaveLength(0);expect(released).not.toHaveBeenCalled();
    }
    expect(fx.sound.mock.calls.flat()).toEqual(['descent','impact','descent','impact']);
    stone.dispose();expect(released).toHaveBeenCalledTimes(1);fx.particles.dispose();
  });
  it('takes each quarry once at the closing jaw, even after a long frame',()=>{
    const voice=vi.fn(),taken=[vi.fn(),vi.fn()];
    const prey=taken.map((take,i)=>({take,position:()=>new THREE.Vector3(i*2,0,4),release:vi.fn()}));
    const hunt=new UnderwoodHunt(new THREE.Vector3(),new THREE.Vector3(0,2,10),prey,voice);
    hunt.update(5.75);expect(taken[0]).not.toHaveBeenCalled();
    hunt.update(5.82);expect(taken[0]).toHaveBeenCalledTimes(1);
    hunt.update(45);hunt.update(46);
    expect(taken[1]).toHaveBeenCalledTimes(1);
    expect(voice.mock.calls.flat()).toEqual(['scrabble','howl','snap','snap']);
    expect(hunt.root.visible).toBe(false);
    for(const q of prey)expect(q.release).toHaveBeenCalledTimes(1);
    hunt.dispose();
  });
  it('releases frightened creatures when a hunt is replaced',()=>{
    const q={take:vi.fn(),position:()=>new THREE.Vector3(),release:vi.fn()};
    const hunt=new UnderwoodHunt(new THREE.Vector3(),new THREE.Vector3(1,2,7),[q],vi.fn());
    hunt.update(1.8);hunt.dispose();
    expect(q.release).toHaveBeenCalledTimes(1);expect(q.take).not.toHaveBeenCalled();
  });
});
