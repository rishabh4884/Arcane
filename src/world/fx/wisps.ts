import * as THREE from 'three';
import { WISP_COUNT, WispHunt } from '../../spells/wispHunt.ts';
import { animate, type SpellAnimation, type SpellContext } from '../effects.ts';
import { forestLayout, terrainHeight, type TreeSite } from '../spatial.ts';
import { Trail, WHITE, clamp01, glowTexture, rng } from '../vfx.ts';

let trees: TreeSite[] | undefined;
let lantern: THREE.Texture | undefined;

/** A pair of pale, veined leaf wings wrapped around a seed of captive light. One shared drawing. */
function wispTexture(): THREE.Texture {
  if (lantern) return lantern;
  if (typeof document === 'undefined') return glowTexture();
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 96;
  const g = canvas.getContext('2d');
  if (!g) return glowTexture();
  g.translate(48, 48);
  const haze = g.createRadialGradient(0, 1, 3, 0, 1, 40);
  haze.addColorStop(0, '#ddffb0'); haze.addColorStop(0.28, '#cdfcaa99'); haze.addColorStop(1, '#caff9700');
  g.fillStyle = haze; g.fillRect(-48, -48, 96, 96);
  for (const mirror of [-1, 1]) {
    g.save(); g.scale(mirror, 1); g.beginPath(); g.moveTo(2, 0);
    g.bezierCurveTo(6, -18, 21, -24, 36, -27); g.bezierCurveTo(29, -10, 20, -2, 2, 0);
    g.fillStyle = '#c9f6d4'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = '#456257'; g.stroke();
    g.beginPath(); g.moveTo(3, -1); g.quadraticCurveTo(17, -9, 33, -24); g.stroke(); g.restore();
  }
  g.beginPath(); g.ellipse(0, 2, 6.6, 11, 0, 0, Math.PI * 2); g.fillStyle = '#fff7bd'; g.fill();
  g.beginPath(); g.ellipse(-1, 1, 3.3, 7, 0, 0, Math.PI * 2); g.fillStyle = '#fffef2'; g.fill();
  lantern = new THREE.CanvasTexture(canvas); lantern.colorSpace = THREE.SRGBColorSpace;
  lantern.userData.shared = true;
  return lantern;
}

function crowns(cam: THREE.Vector3, forward: THREE.Vector3, right: THREE.Vector3): THREE.Vector3[] {
  trees ??= forestLayout();
  const candidates = trees.map(t => {
    const dx = t.x - cam.x, dz = t.z - cam.z, depth = dx * forward.x + dz * forward.z;
    return { t, depth, across: dx * right.x + dz * right.z };
  }).filter(c => c.depth > 6 && c.depth < 34 && Math.abs(c.across) < c.depth * 1.06);
  return [-0.48, 0.62, -0.27, 0.33].map((lane, i) => {
    const depth = 12 + i * 1.5;
    candidates.sort((a, b) => score(a) - score(b));
    function score(c: typeof candidates[number]) { return Math.abs(c.across - lane * c.depth) + 0.55 * Math.abs(c.depth - depth); }
    const tree = candidates.shift()?.t;
    if (tree) return new THREE.Vector3(tree.x, terrainHeight(tree.x, tree.z) + Math.min(tree.height * 0.41, 7), tree.z);
    return cam.clone().addScaledVector(forward, depth).addScaledVector(right, lane * depth).setY(cam.y + 3.4 + i * 0.35);
  });
}

// Distinct silhouettes in flight: a diving hook, a long right flank, a low left skim, then a late corkscrew.
const RELEASE = [0.38, 0.61, 0.82, 1.07];
const UP = new THREE.Vector3(0, 1, 0);
const LIFE = 4.3;

export function wispSwarm(_origin: THREE.Vector3, target: THREE.Vector3, color: THREE.Color, ctx: SpellContext): SpellAnimation {
  const group = new THREE.Group(); group.name = 'Wisp Swarm';
  const cam = (ctx.cameraPosition ?? new THREE.Vector3(0, 1.8, 10)).clone();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.cameraQuaternion).setY(0).normalize();
  const right = forward.clone().cross(UP).normalize();
  const homes = crowns(cam, forward, right);
  const body = color.clone().lerp(new THREE.Color('#ecffae'), 0.50);
  const hot = body.clone().lerp(WHITE, 0.48);
  const random = rng(317 + Math.floor(cam.x * 37 - cam.z * 59));
  // Rehearsal and lookdev can show the complete flight without spawning combat actors.
  const hunt = ctx.wispHunt ?? new WispHunt(Array.from({ length: WISP_COUNT }, (_, i) => {
    const mark = target.clone().addScaledVector(right, (i - 1.5) * 1.05);
    return { id: i, position(out: THREE.Vector3) { out.copy(mark); return true; }, hit() {} };
  }), target, () => true);
  const flies = homes.map((home, i) => {
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: wispTexture(), color: body, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
    head.name = `Hunting wisp ${i + 1}`; head.position.copy(home); head.renderOrder = 7;
    const width = THREE.MathUtils.clamp(cam.distanceTo(home) * 0.012, 0.14, 0.28);
    const trail = new Trail(color.clone().lerp(body, i / 4), width, 0.37, 24, 1.25);
    trail.mesh.material.forceSinglePass = true;
    group.add(head, trail.mesh);
    return { head, trail, home, start: home.clone(), goal: target.clone(), phase: random() * Math.PI * 2,
      id: null as number | null, began: 0, flight: 0, retreat: -1, landed: -1, lastTrail: -1 };
  });

  const desired = new THREE.Vector3(), delta = new THREE.Vector3();
  let landedCallback: (() => void) | undefined;
  const animation = animate(group, LIFE, (_t, age, dt) => {
    if (dt <= 0) return;
    for (let i = 0; i < WISP_COUNT; i++) {
      const f = flies[i], pos = f.head.position;
      const elapsed = age - RELEASE[i];
      let brightness = 1, wing = 1;
      if (f.landed >= 0) {
        f.trail.update(dt, ctx.cameraPosition ?? cam);
        continue;
      }
      if (elapsed < 0) {
        const wake = clamp01(age / 0.22);
        pos.copy(f.home).addScaledVector(forward, age * 0.75).addScaledVector(right, Math.sin(age * 3.6 + f.phase) * 0.38);
        pos.y += Math.sin(age * 3.1 + f.phase) * 0.25 - age * 0.4;
        brightness = wake * (0.64 + 0.36 * Math.cos(age * 8.0 + f.phase) ** 2);
      } else if (f.retreat < 0) {
        const id = age < LIFE - 1 ? hunt.seek(i, f.goal) : null;
        if (id === null) {
          f.start.copy(pos); f.retreat = age;
        } else {
          if (id !== f.id) {
            f.start.copy(pos); f.began = age; f.id = id;
            f.flight = THREE.MathUtils.clamp(pos.distanceTo(f.goal) / 26, 0.44, 1.25) + i * 0.045;
          }
          const u = clamp01((age - f.began) / f.flight), bend = Math.sin(Math.PI * u);
          const along = i === 0 ? u * u : u * (0.54 + 0.46 * u);
          desired.lerpVectors(f.start, f.goal, along);
          const span = Math.min(4.3, 0.19 * f.start.distanceTo(f.goal));
          const sweep = i === 0 ? -0.3 : i === 1 ? 1.05 : i === 2 ? -0.94 : 0.66 * Math.cos(u * 6.3);
          desired.addScaledVector(right, span * bend * sweep);
          desired.y += span * bend * (i === 0 ? 0.82 : i === 2 ? -0.43 : i === 3 ? Math.sin(u * 6.3) * 0.6 : 0.18);
          desired.y = Math.max(terrainHeight(desired.x, desired.z) + 0.18, desired.y);
          // A blink or sudden sidestep bends the remainder of the path; never teleport the glowing head.
          delta.subVectors(desired, pos).clampLength(0, 54 * dt); pos.add(delta);
          wing = 0.75 + 0.55 * u;
          if (pos.distanceToSquared(f.goal) <= 0.18 ** 2 && hunt.touch(i, id, pos)) {
            f.landed = age; f.trail.push(pos); f.head.visible = false;
            ctx.particles?.burst(pos, 7, { speed: 1.9, direction: UP, spread: 0.8, color: hot, size: 0.07, ttl: 0.34, gravity: 3, style: 'spark' });
            ctx.light?.(pos, body, 5, 0.21, 6);
            const callback = landedCallback; landedCallback = undefined; callback?.();
          }
        }
      }
      if (f.retreat >= 0) {
        const t = clamp01((age - f.retreat) / 0.84);
        pos.lerpVectors(f.start, f.home, t * t * (3 - 2 * t));
        pos.y += Math.sin(t * Math.PI) * 0.92;
        brightness = 1 - t; f.head.visible = t < 1;
      }
      const size = THREE.MathUtils.clamp(cam.distanceTo(pos) * 0.057, 0.48, 1.65);
      f.head.scale.set(size * wing, size * (0.82 + 0.14 * Math.cos(18 * age + f.phase)), 1);
      f.head.material.rotation = 0.26 * Math.sin(6 * age + f.phase);
      f.head.material.opacity = brightness;
      if (elapsed >= 0 && f.head.visible && age - f.lastTrail >= 1 / 65) { f.trail.push(pos); f.lastTrail = age; }
      f.trail.update(dt, ctx.cameraPosition ?? cam);
    }
    if (age < 0.9) ctx.illuminate?.(1, homes[0], body, 0.85 * Math.sin(Math.PI * age / 0.9), 8);
  }, LIFE, undefined, () => { for (const f of flies) f.trail.dispose(); });
  animation.setImpactCallback = callback => { landedCallback = callback; };
  return animation;
}
