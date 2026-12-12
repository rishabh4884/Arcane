import * as THREE from 'three';
import { PAINTED_WORLD } from '../authored.ts';
import { terrainHeight } from '../spatial.ts';
import { soilSurface } from '../woodlandLayout.ts';
import { fracture, fractureMask } from './fracture.ts';

// Use the same triangles as the visible earth, including the raised toes of the trees.
const ground = PAINTED_WORLD ? soilSurface : terrainHeight;
const lift = .021;
const divisions = 128;
const directions = Array.from({ length: divisions + 1 }, (_, i) => {
  const a = i * Math.PI * 2 / divisions;
  return [Math.cos(a), Math.sin(a)] as const;
});

export type Warning = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

// Keep a fine, continuous edge at the reach of the attack. The changing pressure
// of the brush, split bristles and wet wash all fall *inside* that edge.
const arc = `
  float a = vUv.x * 6.2831853;
  float d = 1. - vUv.y;
  float pressure = .5 + .27*sin(a*3. + .9) + .16*sin(a*5. - 1.7) + .07*sin(a*11.);
  float feather = min(.15, .45*fwidth(d) + .018);
  float edge = smoothstep(0., feather, d);
  float width = .08 + .155*pressure;
  float stroke = 1. - smoothstep(width-feather, width+feather, d);
  float wisp = 1. - smoothstep(.012, .045+feather, abs(d - .38 - .18*pressure));
  float wash = 1. - smoothstep(.04, 1., d);
  float run = .5 + .5*cos(2.*a - uProgress*4.);
  float shine = run*run*run;
  float weight = edge*(.105*wash + .69*stroke + .43*wisp*smoothstep(.32,.81,pressure));
  float light = .74 + .26*pressure + .28*shine;
`;

// A charge leaves a pair of fine scores travelling towards the player.
// A buried spike shows a splitting seam that widens along the same path.
const lane = `
  float x = vUv.x;
  float wave = sin(x*21. + sin(x*32.));
  float side = vUv.y*2. - 1.;
  float d = abs(side + (uSpikes ? .045 : .004)*wave);
  float run = smoothstep(.25, 1., .5 + .5*cos(11.*x - 9.*uProgress));
  float aspect = uSpikes ? 1. : uTracks;
  float wash = 1. - smoothstep(.03, .98, d/aspect);
  float pressure = smoothstep(-.63,.68,sin(x*15. + sign(side)*1.55 + wave*.35));
  float seam = uSpikes ? .075 + .045*wave : .65 - .32*x*x + .031*wave;
  float grain = abs(d/aspect - seam);
  float stroke = 1. - smoothstep(.004, .035 + .062*pressure + .45*fwidth(grain), grain);
  float edge = 1. - smoothstep(.002, .008 + .037*pressure, abs(.96 - abs(side)));
  float spread = (uSpikes ? 0. : .018)*(1.-smoothstep(.64,1.,abs(side)));
  float weight = (spread + .12*wash + (.028+.115*pressure)*edge +
                  (.17+.21*run+.26*pressure)*stroke)*smoothstep(0., .12, x);
  float light = .75 + .35*run;
`;

function paint(color: THREE.ColorRepresentation, path?: 'charge' | 'spikes'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uFracture: fracture,
      uProgress: { value: 0 }, uAlpha: { value: 0 }, uSpikes: { value: path === 'spikes' }, uTracks: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv, vGround;
      void main(){
        vUv = uv;
        vGround = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uAlpha, uProgress, uTracks;
      uniform bool uSpikes;
      varying vec2 vUv, vGround;
      ${fractureMask}
      void main(){
        ${path ? lane : arc}
        if(insideFracture(vGround)) discard;
        gl_FragColor = vec4(uColor * light, weight * uAlpha);
        #include <colorspace_fragment>
      }`,
  });
}

export function warningArc(color: THREE.ColorRepresentation): Warning {
  const geometry = new THREE.PlaneGeometry(1, 1, divisions, 4);
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(geometry, paint(color));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  return mesh;
}

export function traceArc(mesh: Warning, centre: THREE.Vector3, radius: number, progress: number, alpha: number): void {
  const {position, uv} = mesh.geometry.attributes;
  const width = Math.min(.62, radius*.25);
  for (let i = 0; i < position.count; i++) {
    const [dx, dz] = directions[i % directions.length];
    const r = radius - (1 - uv.getY(i))*width;
    const x = centre.x + dx*r, z = centre.z + dz*r;
    position.setXYZ(i, x, ground(x,z) + lift, z);
  }
  position.needsUpdate = true;
  mesh.material.uniforms.uAlpha.value = alpha;
  mesh.material.uniforms.uProgress.value = progress;
  mesh.visible = true;
}

export function warningPath(from: THREE.Vector3, to: THREE.Vector3, width: number, color: THREE.Color, path: 'charge' | 'spikes'): Warning {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const geometry = new THREE.PlaneGeometry(1, width, Math.max(1, Math.ceil(length*5)), Math.ceil(width*5));
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const mesh = new THREE.Mesh(geometry, paint(color, path));
  mesh.name = path === 'charge' ? 'Charge path' : 'Breaking soil';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  tracePath(mesh,from,to);
  return mesh;
}

/** A charging creature follows the caster through the windup. A growing
 * root keeps the spot it marked. Refit the same surface if either end moves. */
export function tracePath(mesh: Warning, from: THREE.Vector3, to: THREE.Vector3) {
  const {position, uv} = mesh.geometry.attributes;
  const width = mesh.geometry.parameters.height;
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const dx = (to.x-from.x)/Math.max(length,.001), dz = (to.z-from.z)/Math.max(length,.001);
  for (let i = 0; i < position.count; i++) {
    const along = length*uv.getX(i), across = width*(uv.getY(i)-.5);
    const x = from.x + along*dx - across*dz, z = from.z + along*dz + across*dx;
    position.setXYZ(i, x, ground(x,z)+lift, z);
  }
  position.needsUpdate = true;
}

export function disposeWarning(mesh: Warning): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
}
