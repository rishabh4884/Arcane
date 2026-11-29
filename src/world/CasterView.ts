import * as THREE from 'three';
import { EYE_HEIGHT, moveOnGround, SPAWN, terrainHeight, type Obstacle } from './spatial.ts';

export function worldInputBlocked():boolean {
  const c=document.body.classList;
  return c.contains('vision-onset')||document.hidden||c.contains('is-intro')||c.contains('is-menu')||c.contains('is-paused')||c.contains('is-cutscene')
    ||document.querySelector<HTMLElement>('#spellbook')?.hidden===false;
}

/** The Kindler's view, with footsteps on the trail and brief looks toward approaching creatures. */
export class CasterView {
  private readonly base = new THREE.Vector3();
  private readonly pivot = new THREE.Vector3();
  private advanceTime = 0;
  private advanceDuration = 0;
  private stride = 0;
  private hop = 0;
  private angularVelocity = 0;
  private lookAngle = 0;
  private angle = 0;
  private dip = 0;

  constructor(private readonly camera:THREE.PerspectiveCamera,canvas:HTMLCanvasElement){
    canvas.tabIndex=0;canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','The Hushwood. Hold up your hands to aim and cast spells as you move through the forest.');
    canvas.style.cursor='default';
    this.reset();
  }
  heading = 0;
  anchor(x:number,z:number,heading:number) {
    this.base.set(x,terrainHeight(x,z)+EYE_HEIGHT,z); this.heading=heading;
  }
  reset():void {
    this.heading=0;
    this.base.set(SPAWN.x,terrainHeight(SPAWN.x,SPAWN.z)+EYE_HEIGHT,SPAWN.z);
    this.camera.position.copy(this.base);
    this.camera.lookAt(0,1.2,-12);this.camera.updateMatrixWorld(true);
    this.advanceTime = this.advanceDuration = this.angularVelocity = this.lookAngle = this.angle = this.dip = 0;
  }


  advance(distance: number, duration: number, stepOver: boolean): void {
    this.advanceTime = 0;
    this.advanceDuration = duration;
    this.stride = distance / duration;
    this.hop = stepOver ? 1 : 0;
  }

  lookAside(angle: number): void {
    this.lookAngle = THREE.MathUtils.clamp(angle, -1.03, 1.03);
  }

  update(dt: number, obstacles: readonly Obstacle[], reduced: boolean, groundThreat: number): void {
    const old = this.advanceTime;
    this.advanceTime = Math.min(this.advanceDuration, old + dt);
    const moving = this.advanceTime < this.advanceDuration;
    const phase = this.advanceDuration ? this.advanceTime / this.advanceDuration : 0;
    if (this.advanceTime > old) {
      const previous = old / this.advanceDuration;
      const ease = (u: number) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);
      const distance = this.stride * this.advanceDuration * (ease(phase) - ease(previous));
      moveOnGround(this.base, 0, -distance, obstacles);
    }
    // Critically damp the gaze so acquiring and releasing a target both start gently.
    const rate = reduced ? 2.3 : 3.2;
    const offset = this.angle - this.lookAngle;
    const slope = this.angularVelocity + rate * offset;
    const decay = Math.exp(-rate * dt);
    this.angle = this.lookAngle + (offset + slope * dt) * decay;
    this.angularVelocity = (this.angularVelocity - rate * slope * dt) * decay;
    this.dip = THREE.MathUtils.damp(this.dip, groundThreat, 3.5, dt);

    const motion = !reduced && moving ? Math.sin(Math.PI * phase) : 0;
    const step = this.advanceTime * (this.hop ? 15 : 10);
    this.camera.position.copy(this.base);
    this.camera.position.y += Math.cos(step) * 0.024 * motion + this.hop * Math.sin(Math.PI * THREE.MathUtils.clamp((phase - 0.26) / 0.57, 0, 1)) ** 2 * 0.095 * motion;
    this.pivot.set(Math.sin(this.heading+this.angle) * 20, -0.38 - this.dip * 3.6, -Math.cos(this.heading+this.angle) * 20).add(this.camera.position);
    this.camera.lookAt(this.pivot);
    this.camera.rotateZ(motion * Math.sin(step * 0.5) * 0.004);
    this.camera.updateMatrixWorld(true);
  }

  dispose():void{}
}
