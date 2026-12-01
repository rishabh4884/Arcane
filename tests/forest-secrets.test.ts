import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ForestSecret } from '../src/world/fx/forestSecrets.ts';
import { prepareMeteorStone } from '../src/world/fx/crystalMeteor.ts';
import { ParticleSystem } from '../src/world/particles.ts';

function forest(){
  const particles=new ParticleSystem(24);
  return {particles,mist:particles,eye:new THREE.Vector3(0,1.8,8),shake:vi.fn(),light:vi.fn(),sound:vi.fn()};
}

describe('forest secrets',()=>{
  it('breaks the star at ground contact and keeps the ore usable for a second invocation',()=>{
    const stone=prepareMeteorStone(),released=vi.fn(),take=vi.fn(),fx=forest();
    stone.shell.addEventListener('dispose',released);
    for(let i=0;i<2;i++){
      const meteor=new ForestSecret('rishabh',new THREE.Vector3(i,0,0),[{position:()=>new THREE.Vector3(),take}],fx,stone);
      const soil=meteor.group.getObjectByName('Leaf mould pushed up against the fallen star')!;
      meteor.update(1.29);
      expect(soil.visible).toBe(false);expect(take).toHaveBeenCalledTimes(i);
      meteor.update(.02);meteor.update(5);
      expect(soil.visible).toBe(true);expect(take).toHaveBeenCalledTimes(i+1);
      meteor.dispose();expect(released).not.toHaveBeenCalled();
    }
    expect(fx.sound.mock.calls.flat()).toEqual(['descent','impact','descent','impact']);
    stone.dispose();expect(released).toHaveBeenCalledTimes(1);fx.particles.dispose();
  });
});
