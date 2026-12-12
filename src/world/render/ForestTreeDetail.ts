import * as THREE from 'three';
import type { TreePlacement } from '../woodlandLayout.ts';

/** Preserve the planted transforms as the lens moves between the three painted meshes. */
export class ForestTreeDetail {
  private readonly matrices: THREE.Matrix4[];
  private readonly meshes: THREE.InstancedMesh[];
  private readonly privateGeometries:THREE.BufferGeometry[]=[];
  private readonly tiers: Uint8Array;
  private readonly lastEye = new THREE.Vector2(Infinity, Infinity);

  constructor(parent: THREE.Group, geometries: THREE.BufferGeometry[], material: THREE.Material,
    private readonly trees: TreePlacement[]) {
    const dummy = new THREE.Object3D();
    this.matrices = trees.map(tree => {
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.y = tree.yaw;
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    });
    this.tiers = new Uint8Array(trees.length).fill(255);
    this.meshes = geometries.map((source, index) => {
      // A reused fallback LOD shares vertices but needs its own instance ordering.
      const geometry = geometries.indexOf(source)===index ? source : source.clone();
      if(geometry!==source)this.privateGeometries.push(geometry);
      if(!geometry.hasAttribute('barkPoint'))geometry.setAttribute('barkPoint',geometry.getAttribute('position'));
      geometry.setAttribute('baseSoil',new THREE.InstancedBufferAttribute(new Float32Array(trees.length),1).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geometry, material, trees.length);
      mesh.name = 'Painted ' + trees[0].kind + ' detail ' + index;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      parent.add(mesh);
      return mesh;
    });
    this.update(0, 17);
  }

  update(x: number, z: number): void {
    if (Math.hypot(x-this.lastEye.x, z-this.lastEye.y) < 1.1) return;
    this.lastEye.set(x, z);
    let changed = false;
    for (let i=0; i<this.trees.length; i++) {
      const tree = this.trees[i], previous = this.tiers[i];
      const distance = Math.hypot(x-tree.x, z-tree.z);
      // On a return step keep the current silhouette through a transition band.
      const near = previous === 0 ? 22 : 18;
      const middle = previous < 2 ? 49 : 44;
      const tier = Math.min(this.meshes.length-1, distance < near ? 0 : distance < middle ? 1 : 2);
      if (tier !== previous) { this.tiers[i] = tier; changed = true; }
    }
    if (!changed) return;
    for (const mesh of this.meshes) mesh.count = 0;
    for (let i=0; i<this.tiers.length; i++) {
      const mesh = this.meshes[this.tiers[i]];
      const slot=mesh.count++;
      mesh.setMatrixAt(slot, this.matrices[i]);
      // The bole is buried inside a hummock. Carry only the original 5 cm
      // planting depth out to the toes, not the height of the entire mound.
      mesh.geometry.getAttribute('baseSoil').setX(slot,this.trees[i].y+.05);
    }
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.getAttribute('baseSoil').needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    for(const geometry of this.privateGeometries)geometry.dispose();
  }
}
