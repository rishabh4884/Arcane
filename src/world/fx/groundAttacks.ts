import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tube, type V3 } from '../rig/Body.ts';
import { terrainHeight } from '../spatial.ts';

/** A pressure front follows the soil. Its leading edge is the radius used for contact. */
const sectors = 96;
const angles = Array.from({length:sectors+1}, (_,i) => {
  const theta = i*2*Math.PI/sectors;
  return {x:Math.cos(theta), z:Math.sin(theta), fold:.5 + .32*Math.sin(9*theta+.7) + .18*Math.cos(17*theta)};
});

export type WaveSurface = 'loam' | 'roots' | 'frost' | 'toll' | 'shadow';
const pigments: Record<WaveSurface, [string,string,string]> = {
  loam:['#483728','#ab865e','#71553c'], roots:['#41352a','#b7a26d','#839357'],
  frost:['#507886','#d2f2ed','#8cb7c7'], toll:['#6b6e83','#e2d3af','#a8b1c5'],
  shadow:['#332b46','#bdb1c6','#745287'],
};

export function waveFront(surface: WaveSurface): THREE.Mesh<THREE.BufferGeometry,THREE.MeshBasicMaterial> {
  const geometry = new THREE.PlaneGeometry(1,1,sectors,2);
  const colors: number[] = [];
  for (const pigment of pigments[surface]) {
    const color = new THREE.Color(pigment);
    for (const {fold} of angles) colors.push(color.r*(.72+.28*fold),color.g*(.72+.28*fold),color.b*(.72+.28*fold));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  const front = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    vertexColors:true, transparent:true, depthWrite:false, side:THREE.DoubleSide, opacity:0,
  }));
  // Vertex positions grow outward in world space after creation.
  front.frustumCulled = false;
  return front;
}

export function advanceWave(mesh: THREE.Mesh, origin: THREE.Vector3, radius: number, surface: WaveSurface): void {
  const position = mesh.geometry.attributes.position;
  const earth = surface === 'loam' || surface === 'roots';
  for (let i=0; i<angles.length; i++) {
    const {x,z,fold} = angles[i];
    const width = Math.min(radius, earth ? .49+.45*fold : .18+.19*fold);
    for (let row=0; row<3; row++) {
      const r = radius - width*(1-row*.5);
      const wx = origin.x+x*r, wz = origin.z+z*r;
      const ridge = row === 1 ? (earth ? .16+.27*fold : .085+.10*fold)*Math.min(1,radius) : 0;
      position.setXYZ(i+row*angles.length, wx, terrainHeight(wx,wz)+.055+ridge, wz);
    }
  }
  position.needsUpdate = true;
}

/** Two silhouettes at the same combat mark. Grael raises living roots, the Hollow reaches through the soil. */
export function groundGrowth(hand: boolean): THREE.BufferGeometry {
  function pose(closed: boolean): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const branch = (path: V3[], radii: number[], color: string, flatten = 0) => {
      const part = tube(path, radii, {radial:5,segments:10,flatten:{axis:[0,0,1],amount:flatten}});
      const paint = new THREE.Color(color);
      const tint = new Float32Array(part.attributes.position.count*3);
      for (let i=0; i<part.attributes.position.count; i++) paint.toArray(tint,i*3);
      part.setAttribute('color', new THREE.BufferAttribute(tint,3));
      parts.push(part);
    };
    if (hand) {
      branch([[0,-.48,0],[-.09,.17,-.06],[-.04,.57,0],[.04,.82,.05],[.065,1.00,.08]],
        [.25,.17,.147,.258,.206],'#7e7383',.52);
      const knuckles: ReadonlyArray<[number,number]> = [[-.13,.49],[.006,.59],[.135,.53],[.236,.40]];
      for (const [x,len] of knuckles) {
        const fan = x*.36;
        branch([[x,.91,.08],[x+fan,1.01+len*.45,.09],[x+fan*1.3,1.02+len*(closed ? .61:.85),closed ? .26:.14],
          [x+fan,1.02+len*(closed ? .39:1),closed ? .40:.22]],
          [.067,.060,.045,.012],'#b3a3a7');
      }
      branch([[-.09,.72,.06],[-.24,.81,.12],[-.31,.95,.18],[closed?-.21:-.33,1.05,closed ? .36:.22]],
        [.084,.07,.048,.015],'#a897a4');
      branch([[.06,.08,-.10],[.14,.38,-.12],[.08,.56,-.095]],
        [.066,.051,.015],'#564659');
    } else {
      branch([[-.11,-.46,-.15],[.04,.03,0],[-.08,.43,.07],[.11,.83,.20],
        [.35,closed?1.03:1.18,.36],[closed ? .24:.46,closed ? .87:1.37,closed ? .68:.50]],
        [.29,.235,.18,.132,.083,.006],'#856141');
      branch([[-.03,.21,.055],[-.23,.49,.09],[-.39,.68,-.08],[-.42,closed ? .82:.99,-.14]],
        [.13,.096,.056,.005],'#6c533b');
      branch([[.11,.80,.20],[.22,.89,.025],[.28,1.02,-.13]], [.085,.059,.006],'#9f8259');
      branch([[-.16,-.23,.06],[-.087,.09,.17],[-.14,.42,.16],[.055,.73,.26]],
        [.07,.058,.043,.008],'#aa9668');
    }
    const geometry = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    return geometry;
  }
  const open = pose(false), curl = pose(true);
  open.morphAttributes.position = [curl.getAttribute('position')];
  open.morphAttributes.normal = [curl.getAttribute('normal')];
  curl.dispose();
  return open;
}
