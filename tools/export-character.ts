/** Preserve an editable copy of a procedural character, including its actual skin weights.
 * npx vite-node tools/export-character.ts stag
 * Blender -b --factory-startup -P art/character_source.py -- stag
 * Runtime TypeScript remains the source of truth; the blend is a modeling/posing review source. */
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { Body } from '../src/world/rig/Body.ts';
import { heraldStaff } from '../src/world/characters/heraldStaff.ts';
import { DESIGNS } from '../src/world/characters/index.ts';

const kind = process.argv[2] ?? 'stag';
const design = DESIGNS[kind as keyof typeof DESIGNS];
if (!design) throw new Error(`Unknown character: ${kind}`);
const body = new Body(); design.build(body);
const baked = body.bake(); baked.root.updateMatrixWorld(true);
const bones: {name:string; parent:string|null; head:number[]}[] = [];
baked.root.traverse((bone) => {
  if (bone instanceof THREE.Bone) bones.push({name:bone.name,parent:bone.parent?.name ?? null,head:bone.getWorldPosition(new THREE.Vector3()).toArray()});
});
const attributes = Object.fromEntries(Object.entries(baked.geometry.attributes).map(([name,a])=>[name, {size:a.itemSize,data:Array.from(a.array)}]));
// Detachable props keep their own pivots in Blender so the bell, tongue and pull can be posed.
function propNode(o:THREE.Object3D):object {
  o.updateMatrix();
  const node={name:o.name, matrix:o.matrix.toArray(), children:o.children.map(propNode)};
  if(!(o instanceof THREE.Mesh))return node;
  const geometry=o.geometry as THREE.BufferGeometry;
  const material=o.material as THREE.MeshStandardMaterial;
  return {...node, positions:Array.from(geometry.attributes.position.array),
    index:geometry.index ? Array.from(geometry.index.array) : null,
    color:material.color.toArray(),roughness:material.roughness};
}
const props=[];
if(kind==='herald'){
  const gear=heraldStaff(false);
  gear.staff.scale.setScalar(1.22);gear.staff.position.y=-1.22;
  props.push({bone:'staff',root:propNode(gear.staff)});
  gear.dispose();
}
mkdirSync('art/build/characters', {recursive:true});
writeFileSync(`art/build/characters/${kind}.json`, JSON.stringify({kind,name:design.name,attributes,index:Array.from(baked.geometry.index!.array),bones,names:baked.names,props}));
console.log(`${design.name}: ${baked.geometry.attributes.position.count} vertices, ${bones.length} bones`);
