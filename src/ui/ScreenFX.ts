import * as THREE from 'three';
import type { ScreenFeedback } from '../world/vfx.ts';
import type { stormFeedback } from '../spells/stormFeedback.ts';
import { StormHudMotion } from './StormHudMotion.ts';
import './vitality.css';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
const css = (color: THREE.ColorRepresentation): string => `#${new THREE.Color(color).getHexString()}`;

/**
 * Full-screen feedback drawn in the DOM above the canvas: lightning flashes, healing and ward
 * glows, the red sting of a hit, and a steady ward vignette while Aegis holds. Pointer-transparent
 * and cheap; the 3D world never waits on it.
 */
export class ScreenFX {
  private readonly root = document.createElement('div');
  private readonly flashLayer = document.createElement('div');
  private readonly sunflareLayer = document.createElement('div');
  private readonly stormLayer = document.createElement('div');
  private readonly edgeLayer = document.createElement('div');
  private readonly hurtLayer = document.createElement('div');
  private readonly wardLayer = document.createElement('div');
  private readonly lifeLayer = document.createElement('div');
  private ward = 0;
  private wardColor: THREE.ColorRepresentation | null = null;
  private life = 0;
  private heartbeat = false;
  private stormFlash?: Animation;
  private sunflareFlash?: Animation;
  private readonly stormHud = new StormHudMotion(this.root);

  constructor(container: HTMLElement) {
    this.root.className = 'screen-fx';
    this.root.setAttribute('aria-hidden', 'true');
    this.flashLayer.className = 'screen-fx-flash';
    this.sunflareLayer.className = 'screen-fx-sunflare';
    this.stormLayer.className = 'screen-fx-storm';
    this.edgeLayer.className = 'screen-fx-edge';
    this.hurtLayer.className = 'screen-fx-hurt';
    this.wardLayer.className = 'screen-fx-ward';
    this.lifeLayer.className = 'screen-fx-life';
    this.root.append(this.lifeLayer, this.wardLayer, this.edgeLayer, this.hurtLayer, this.flashLayer, this.stormLayer, this.sunflareLayer);
    container.append(this.root);
  }

  /** Bind to the world's ScreenFeedback interface (shake is handled by the camera). */
  feedback(shake: (amount: number) => void): ScreenFeedback {
    return {
      flash: (color, strength, mode = 'full') => {
        strength *= calm.matches ? 0.4 : 1;
        return mode === 'edge' ? this.edge(color, strength) : this.flash(color, strength);
      },
      sunflare: () => this.sunflare(),
      shake,
    };
  }

  flash(color: THREE.ColorRepresentation, strength: number): void {
    this.pulse(this.flashLayer, color, Math.min(0.75, strength), 420);
  }

  private sunflare(): void {
    if (calm.matches) return;
    this.sunflareFlash?.cancel();
    this.sunflareFlash = this.sunflareLayer.animate([
      { opacity: 0, offset: 0 },
      { opacity: 1, offset: 0.09 },
      { opacity: 1, offset: 0.23, easing: 'cubic-bezier(.19,.6,.34,1)' },
      { opacity: 0, offset: 1 },
    ], 900);
  }

  /** The impact shakes the combat chrome independently of the camera and its aim marker. */
  storm(x: number, y: number, color: THREE.ColorRepresentation, shock: ReturnType<typeof stormFeedback>): void {
    this.stormFlash?.cancel();
    this.stormHud.play(x, y, shock.hudKick, shock.duration, calm);
    if (calm.matches) return;
    this.stormLayer.style.setProperty('--storm-x', `${x}%`);
    this.stormLayer.style.setProperty('--storm-y', `${y}%`);
    this.stormLayer.style.setProperty('--fx-color', css(color));
    this.stormFlash = this.stormLayer.animate([
      { opacity: shock.flash }, { opacity: shock.flash * 0.31, offset: 0.30 }, { opacity: 0 },
    ], { duration: shock.duration, easing: 'cubic-bezier(.18,.64,.34,1)' });
  }

  edge(color: THREE.ColorRepresentation, strength: number): void {
    this.pulse(this.edgeLayer, color, Math.min(0.9, strength * 2.6), 900);
  }

  hurt(strength = 1): void {
    this.pulse(this.hurtLayer, '#b3261e', Math.min(0.85, 0.45 + strength * 0.4), 650);
  }

  /** 0..1 strength of the ward or healing vignette. */
  setWard(level: number, color: THREE.ColorRepresentation = '#c6d9ff'): void {
    const next = Math.round(Math.max(0, Math.min(1, level)) * 100) / 100;
    if (next > 0 && color !== this.wardColor) {
      this.wardColor = color;
      this.wardLayer.style.setProperty('--fx-color', css(color));
    }
    if (next === this.ward) return;
    this.ward = next;
    this.wardLayer.style.opacity = String(next * 0.85);
  }

  setLife(f: number): void {
    const next = Math.round(Math.max(0, Math.min(1, (0.6 - f) / 0.6)) * 75) / 100;
    if (next !== this.life) {
      this.life = next;
      this.lifeLayer.style.opacity = String(next);
    }
    const heartbeat = f < 0.3;
    if (heartbeat !== this.heartbeat) {
      this.heartbeat = heartbeat;
      this.lifeLayer.classList.toggle('heartbeat', heartbeat);
    }
  }

  dispose(): void {
    this.stormFlash?.cancel();
    this.sunflareFlash?.cancel();
    this.stormHud.stop();
    this.root.remove();
  }

  private pulse(layer: HTMLElement, color: THREE.ColorRepresentation, strength: number, ms: number): void {
    layer.style.setProperty('--fx-color', css(color));
    layer.style.transition = 'none';
    layer.style.opacity = String(strength);
    // Force the start state before animating back to transparent.
    void layer.offsetWidth;
    layer.style.transition = `opacity ${ms}ms cubic-bezier(.2,.7,.3,1)`;
    layer.style.opacity = '0';
  }
}
