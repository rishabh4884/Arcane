import type * as THREE from 'three';
import type { SpellEffect } from '../config/spells.ts';
import type { WakeBeat } from '../spells/blackthorn.ts';
import type { AttackType, CreatureKind } from './EncounterState.ts';

/**
 * Things that happen in the world that presentation layers (screen feedback, audio, particles,
 * the HUD) react to. Gameplay never depends on a listener being present.
 */
export type GameEvent =
  | { type: 'cast'; effect: SpellEffect; position: THREE.Vector3; pan: number; detail?: string }
  | { type: 'cast-refused'; effect: SpellEffect; pan: number }
  | { type: 'spell-impact'; effect: SpellEffect; position: THREE.Vector3; pan: number; power?: number }
  | { type: 'frost-thaw'; position: THREE.Vector3; pan: number }
  | { type: 'ember-pulse'; pan: number; last: boolean }
  | { type: 'furrow'; beat: 'ignite' | 'freeze'; pan: number }
  | { type: 'wisp-touch'; position: THREE.Vector3; pan: number; voice: number }
  | { type: 'blackthorn'; beat: WakeBeat; pan: number; distance: number; kick: number }
  | { type: 'snare-release'; pan: number }
  | { type: 'snare-cinch'; pan: number; large: boolean }
  | { type: 'ice-contact'; beat: 'bind' | 'shatter'; arrested: boolean; position: THREE.Vector3; pan: number }
  | { type: 'projectile-contact'; style: 'ember' | 'bile' | 'venom'; position: THREE.Vector3; pan: number }
  | { type: 'projectile-return'; position: THREE.Vector3; pan: number }
  | { type: 'player-hurt'; amount: number; source?: string }
  | { type: 'player-blocked' }
  | { type: 'ward-impact'; position: THREE.Vector3; remaining: number; absorbed: number; pan: number }
  | { type: 'enemy-windup'; kind: CreatureKind; position: THREE.Vector3; pan: number; attack?: AttackType; boss?: boolean }
  | { type: 'enemy-strike'; kind: CreatureKind; position: THREE.Vector3; pan: number; attack?: AttackType; attackId?: string; boss?: boolean }
  | { type: 'earth-break'; growth: 'root' | 'hand'; near: boolean; pan: number }
  | { type: 'enemy-hit'; kind: CreatureKind; position: THREE.Vector3; pan: number; effect: SpellEffect; amount?: number; critical?: boolean }
  | { type: 'club-ground'; pan:number }
  | { type: 'widow-landing'; pan:number; near:boolean }
  | { type: 'enemy-death'; kind: CreatureKind; position: THREE.Vector3; pan: number; height: number; boss?: boolean }
  | { type: 'projectile'; position: THREE.Vector3; pan: number; style?: string }
  | { type: 'encounter'; mode: 'active' | 'won' | 'lost' }
  | { type: 'wave'; index: number; total: number }
  | { type: 'wave-clear'; index: number }
  | { type: 'boss'; kind: CreatureKind; phase: number; name: string; title: string }
  | { type: 'boss-arrive'; kind: CreatureKind; position: THREE.Vector3; pan: number }
  | { type: 'goblin-call'; text: string; pan: number }
  | { type: 'boss-memory'; scene: string }
  | { type: 'boss-dialogue'; kind: CreatureKind; speaker: string; text: string; pan: number; tense: boolean }
  | { type: 'gust'; position: THREE.Vector3; color: string }
  | { type: 'darkness'; seconds: number }
  | { type: 'toll'; position: THREE.Vector3 }
  /** A little roadside bell. Strength includes both contact speed and distance. */
  | { type: 'wayside-bell'; pan: number; size: number; strength: number }
  /** A scream: the caster's Screech of Pain (strength 1) or the Widow's milder cry. */
  | { type: 'screech'; position: THREE.Vector3; pan: number; strength: number; source: 'caster' | 'widow' }
  /** One of the Widow's eggs split open. */
  | { type: 'egg-break'; position: THREE.Vector3; pan: number; anger: number }
  | { type: 'quake'; position: THREE.Vector3; amount: number }
  /** The whole wood falls still for `duration` seconds. */
  | { type: 'forest-voice'; voice: 'impact' | 'howl' | 'descent' | 'split' | 'snap' | 'scrabble' }
  | { type: 'hush'; duration: number };

type Listener = (event: GameEvent) => void;

export class GameEvents {
  private readonly listeners = new Set<Listener>();

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        // A presentation fault must never break gameplay.
        console.warn('[arcane] event listener failed', error);
      }
    }
  }
}
