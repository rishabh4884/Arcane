import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WAKE_HEAVE, WAKE_REACH, WAKE_SPEED, WAKE_TEETH } from '../../spells/blackthorn.ts';
import { animate, type SpellAnimation, type SpellContext } from '../effects.ts';
import { tube, type V3 } from '../rig/Body.ts';
import { terrainHeight } from '../spatial.ts';
import { clamp01, easeOutCubic, rng } from '../vfx.ts';

const DIRT = new THREE.Color('#75614b'), SPLINTER = new THREE.Color('#74543a'), UP = new THREE.Vector3(0, 1, 0);
const TRAVEL_BEATS = [4, 10, 18, 28, 40];

/** Ground and teeth share a clock. The leading soil lifts a moment before the hooks strike. */
function furrowMaterial(color: THREE.Color, length: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uFront: { value: 0 }, uLength: { value: length }, uFade: { value: 1 }, uSap: { value: color.clone() } },
    vertexShader: `uniform float uFront, uLength; varying vec2 vUv;
      void main(){ vUv=uv; vec3 p=position; float behind=uFront-uv.x*uLength;
        p.y+=0.34*exp(-behind*behind*1.2)*(1.0-abs(uv.y*2.0-1.0));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
    fragmentShader: `uniform float uFront,uLength,uFade; uniform vec3 uSap; varying vec2 vUv;
      void main(){ float d=vUv.x*uLength; if(d>uFront) discard;
        float y=abs(vUv.y*2.0-1.0); float ragged=0.79+0.12*sin(d*3.1)+0.08*sin(d*7.7); if(y>ragged) discard;
        float seam=1.0-smoothstep(0.0,0.28,y); float lip=smoothstep(ragged-0.3,ragged-0.08,y)*(1.0-smoothstep(ragged-0.08,ragged,y));
        vec3 c=mix(vec3(0.015,0.009,0.004),vec3(0.12,0.071,0.032),lip)+uSap*seam*exp(-(uFront-d)*0.60)*(0.62+0.28*sin(d*12.0));
        gl_FragColor=vec4(c,(0.65*seam+0.55*lip+0.2)*smoothstep(0.0,1.0,d)*uFade);
        #include <colorspace_fragment>
      }`,
  });
}

/** A few solid, hooked silhouettes, shared by every shoot of a cast. */
function shootGeometries() {
  const random = rng(4049);
  return Array.from({ length: 5 }, (_, v) => {
    const h = 1.6 + random() * 0.8, lean = (random() - 0.5) * 0.4, hook = 0.45 + random() * 0.35;
    const spine: V3[] = [[0,-0.6,0], [lean*0.2,h*0.35,0.02], [lean*0.6,h*0.72,0.12], [lean*0.7,h*0.95,hook*0.6], [lean*0.5,h*0.9,hook]];
    const parts = [tube(spine, u => 0.004 + 0.2 * (1-u)**1.1, { radial: 7, segments: 18, wobble: 0.3, wobbleFrequency: 9, seed: v*13+1 })];
    const curve = new THREE.CatmullRomCurve3(spine.map(p => new THREE.Vector3(...p)), false, 'centripetal');
    for (let k=0; k<4; k++) {
      const u=0.25+k*0.16+random()*0.05, c=curve.getPointAt(u), side=k%2?1:-1, len=0.2+(1-u)*0.25;
      parts.push(tube([[c.x,c.y,c.z],[c.x+side*len*0.7,c.y+len*0.2,c.z-0.04],[c.x+side*len,c.y-len*0.25,c.z-0.1]], [0.05*(1.2-u),0.02,0.002], { radial: 5, segments: 6 }));
    }
    const geometry=mergeGeometries(parts)!; parts.forEach(p=>p.dispose()); return geometry;
  });
}

interface Shoot { p: THREE.Vector3; variant: number; yaw: number; lean: number; at: number; height: number; struck: number; burst: boolean }

export function blackthornWake(target: THREE.Vector3, color: THREE.Color, ctx: SpellContext): SpellAnimation {
  const group = new THREE.Group(); group.name = 'Blackthorn Wake';
  const from = ctx.lane?.from.clone() ?? (ctx.cameraPosition ?? new THREE.Vector3()).clone();
  const dir = (ctx.lane?.to ?? target).clone().sub(from).setY(0);
  const reach = Math.min(WAKE_REACH, Math.max(4, dir.length()));
  if (dir.lengthSq() < 1e-6) dir.set(0,0,-1);
  dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x), yaw = Math.atan2(dir.x, dir.z);
  const random = rng(Math.floor(Math.abs(from.x*37 + from.z*91 + reach*7)) + 1);
  const atGround = (out: THREE.Vector3, along: number, across = 0) => {
    out.copy(from).addScaledVector(dir, along).addScaledVector(side, across);
    out.y = terrainHeight(out.x, out.z); return out;
  };
  const tip = new THREE.Vector3();
  const furrow = furrowMaterial(color, reach);
  const g = new THREE.PlaneGeometry(reach, 2.8, Math.ceil(reach * 2), 4).rotateX(-Math.PI/2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    atGround(tip, pos.getX(i) + reach / 2, pos.getZ(i)); pos.setXYZ(i, tip.x, tip.y + 0.045, tip.z);
  }
  g.computeBoundingSphere();
  const strip = new THREE.Mesh(g, furrow); strip.renderOrder = 2; group.add(strip);

  const geometries = shootGeometries(), shoots: Shoot[] = [];
  const bark = new THREE.MeshStandardMaterial({ color: '#38271b', roughness: 0.78, emissive: color.clone().multiplyScalar(0.045) });
  for (let d = 1.4; d <= reach; d += 1.05 + random()*1.95) {
    const count = 1 + Math.floor(random()*4);
    for (let k = 0; k < count; k++) {
      const s = (random()-0.5)*3.05, along = Math.min(reach, d+(random()-0.5)*1.5);
      shoots.push({p: atGround(new THREE.Vector3(),along,s), variant: Math.floor(random()*5), yaw: yaw+(random()-0.5)*2.5,
        lean: -s*0.19+(random()-0.5)*0.32, at: WAKE_TEETH+along/WAKE_SPEED, height: 0.44+random()**1.45*1.12, struck: -1, burst: false});
    }
  }
  const batches = geometries.map((geom,i) => {
    const mesh = new THREE.InstancedMesh(geom,bark,Math.max(1,shoots.filter(s=>s.variant===i).length));
    mesh.count = 0; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(mesh); return mesh;
  });
  const clods = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:DIRT,flatShading:true,roughness:1}),18);
  clods.count=0; clods.frustumCulled=false; clods.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(clods);
  const chips = Array.from({length:18},(_,i)=>({along:reach*(i+0.35+random()*0.3)/18, lateral:(random()-0.5)*2.3, size:0.11+random()*0.19, spin:random()*6.28}));
  const pose = new THREE.Object3D();
  const hold=1.05, sink=0.45, life=WAKE_TEETH+reach/WAKE_SPEED+hold+sink+0.3;
  let crossed=0, disturbed=0, beat=0, nextDust=0, clock=0;
  const contact = (foot: THREE.Vector3) => {
    let nearest: Shoot | undefined, best = 16;
    for (const s of shoots) {
      const d = s.p.distanceToSquared(foot);
      if (s.struck < 0 && d < best) { nearest=s; best=d; }
    }
    if (nearest) {
      nearest.p.copy(foot); nearest.p.y=terrainHeight(foot.x,foot.z);
      nearest.at=clock-0.035; nearest.struck=clock;
    }
    tip.copy(foot).y+=0.24;
    ctx.particles?.burst(tip,9,{speed:3.5,direction:UP,spread:0.65,color:SPLINTER,size:0.09,ttl:0.42,gravity:8,style:'spark'});
    ctx.light?.(tip,color,4.5,0.21,6);
    ctx.wake?.sound('hit',foot);
  };
  return animate(group,life,(_t,age) => {
    clock=age;
    const front = Math.min(reach,Math.max(0,(age-WAKE_HEAVE)*WAKE_SPEED));
    if (front > disturbed) { ctx.wake?.ground?.(front); disturbed = front; }
    const teeth = Math.min(reach,Math.max(0,(age-WAKE_TEETH)*WAKE_SPEED));
    if (teeth > crossed) { ctx.wake?.sweep(crossed,teeth,contact); crossed=teeth; }
    if (beat < TRAVEL_BEATS.length && front >= TRAVEL_BEATS[beat]) {
      ctx.wake?.sound('travel',atGround(tip,front));
      while (beat < TRAVEL_BEATS.length && front >= TRAVEL_BEATS[beat]) beat++;
    }
    furrow.uniforms.uFront.value=front;
    furrow.uniforms.uFade.value=1-clamp01((age-life+0.5)/0.5);
    clods.count=0;
    for (const chip of chips) {
      const t=age-WAKE_HEAVE-chip.along/WAKE_SPEED;
      if (t<0 || t>=1.05) continue;
      const flight=clamp01(t/0.49), hop=4*flight*(1-flight);
      atGround(pose.position,chip.along+flight*.35,chip.lateral*(1+flight*.3)).y+=chip.size*(.23+.25*hop)+.47*hop-.3*easeOutCubic((t-.78)/.27);
      pose.rotation.set(flight*1.6,chip.spin,flight*.87); pose.scale.set(chip.size*1.2,chip.size*.74,chip.size);
      pose.updateMatrix(); clods.setMatrixAt(clods.count++,pose.matrix);
    }
    clods.instanceMatrix.needsUpdate=clods.count>0;
    for (const batch of batches) batch.count=0;
    for (const s of shoots) {
      const local=age-s.at;
      if (local < 0 || local >= hold+sink) continue;
      const rise=easeOutCubic(local/0.13), down=easeOutCubic((local-hold)/sink), since=s.struck<0?-1:age-s.struck;
      const lunge=since<0?0:Math.exp(-since*6)*0.45;
      pose.scale.set(s.height,Math.max(0.001,s.height*(rise+lunge)*(1-down)),s.height);
      pose.rotation.set(since<0?0:Math.sin(since*36)*Math.exp(-since*7)*0.14,s.yaw,s.lean);
      pose.position.copy(s.p); pose.updateMatrix();
      const batch=batches[s.variant]; batch.setMatrixAt(batch.count++,pose.matrix);
      if (!s.burst) {
        s.burst=true;
        ctx.particles?.burst(s.p,3,{speed:2.8,direction:UP,spread:0.8,color:DIRT,size:0.07,ttl:0.44,gravity:10,style:'spark'});
      }
    }
    for (const batch of batches) batch.instanceMatrix.needsUpdate=batch.count>0;
    if (front>0 && front<reach && age>=nextDust) {
      nextDust=age+0.085; atGround(tip,front);
      ctx.mist?.emit({x:tip.x,y:tip.y+0.14,z:tip.z,vx:side.x*0.62,vy:0.91,vz:side.z*0.62,color:DIRT,size:0.68,sizeEnd:1.55,alpha:0.28,ttl:0.68,drag:1.5,style:'mist'});
    }
  },WAKE_HEAVE,()=>{
    if (ctx.wake) ctx.wake.sound('heave',from); else ctx.screen?.shake(0.32);
  },()=>{clods.dispose(); for (const batch of batches) batch.dispose();});
}
