import * as THREE from 'three';

// Adjacent triangles in the authored props tend to describe the same branch,
// cap or rock face. Bound small runs, then pair them into a tree. Geometry is
// shared by forest instances, so each source needs an index only once.
interface Bounds {
  box: THREE.Box3;
  first: number;
  end: number;
  children?: [Bounds, Bounds];
}
const cache = new WeakMap<THREE.BufferGeometry, Bounds>();
const point = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const localRay = new THREE.Ray(), boxHit = new THREE.Vector3();

function boundsFor(g: THREE.BufferGeometry): Bounds {
  const existing = cache.get(g);
  if (existing) return existing;
  const pos = g.attributes.position, indices = g.index;
  const count = indices?.count ?? pos.count;
  let nodes: Bounds[] = [];
  for (let first = 0; first < count; first += 48) {
    const end = Math.min(count, first + 48), box = new THREE.Box3();
    for (let i = first; i < end; i++) box.expandByPoint(point.fromBufferAttribute(pos,indices ? indices.getX(i) : i));
    nodes.push({box,first,end});
  }
  if (!nodes.length) nodes.push({box:new THREE.Box3(),first:0,end:0});
  while (nodes.length > 1) {
    const next: Bounds[] = [];
    for (let i=0; i<nodes.length; i+=2) {
      const left=nodes[i], right=nodes[i+1];
      next.push(right ? {box:left.box.clone().union(right.box),first:left.first,end:right.end,children:[left,right]} : left);
    }
    nodes=next;
  }
  cache.set(g,nodes[0]);
  return nodes[0];
}

export interface SolidInstance {
  geometry: THREE.BufferGeometry;
  bounds: THREE.Box3;
  inverse: THREE.Matrix4;
}

// Distance is in world metres even on nonuniformly scaled props. Test a finite
// segment and retain only its nearest hit. An inside-origin ray must visit
// the box even if its exit lies beyond the subject.
export function sceneryDistance(ray: THREE.Ray, solids: readonly SolidInstance[], range: number) {
  let nearest = range;
  for (const solid of solids) {
    if (!solid.bounds.containsPoint(ray.origin) && (!ray.intersectBox(solid.bounds,boxHit) ||
      ray.origin.distanceToSquared(boxHit)>nearest*nearest)) continue;
    localRay.copy(ray).applyMatrix4(solid.inverse);
    const localUnits=point.copy(ray.direction).applyMatrix3(normalScale.setFromMatrix4(solid.inverse)).length();
    const g=solid.geometry, pos=g.attributes.position, index=g.index;
    let limit=nearest*localUnits;
    const visit=(node:Bounds):void=>{
      if (!node.box.containsPoint(localRay.origin) && (!localRay.intersectBox(node.box,boxHit) ||
        localRay.origin.distanceToSquared(boxHit)>limit*limit)) return;
      if (node.children) {
        visit(node.children[0]); visit(node.children[1]); return;
      }
      for(let i=node.first;i+2<node.end;i+=3){
        a.fromBufferAttribute(pos,index ? index.getX(i) : i);
        b.fromBufferAttribute(pos,index ? index.getX(i+1) : i+1);
        c.fromBufferAttribute(pos,index ? index.getX(i+2) : i+2);
        if(localRay.intersectTriangle(a,b,c,false,point)) limit=Math.min(limit,point.distanceTo(localRay.origin));
      }
    };
    visit(boundsFor(g));
    if(limit<nearest*localUnits) nearest=limit/localUnits;
  }
  return nearest;
}
const normalScale = new THREE.Matrix3();

// Extract only the opaque scenery in reach of the camera move. Instanced tree
// roots and leaning boughs can fill a shot well outside the movement collider.
export function nearbyScenery(groups: readonly THREE.Object3D[], centre: THREE.Vector3, reach: number) {
  const solids: SolidInstance[] = [];
  const area = new THREE.Sphere(centre, reach);
  const matrix = new THREE.Matrix4(), bounds = new THREE.Box3();
  const add = (source: THREE.Mesh, placement: THREE.Matrix4) => {
    if (!source.geometry.boundingBox) source.geometry.computeBoundingBox();
    bounds.copy(source.geometry.boundingBox!).applyMatrix4(placement);
    if (!bounds.intersectsSphere(area)) return;
    solids.push({geometry:source.geometry, bounds:bounds.clone(), inverse:placement.clone().invert()});
  };
  for (const group of groups) {
    group.updateWorldMatrix(true, true);
    group.traverseVisible(object => {
      if (!(object instanceof THREE.Mesh) || /ground/i.test(object.name)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (materials.every(m => m.transparent && !m.depthWrite)) return;
      if (object instanceof THREE.InstancedMesh) {
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, matrix);
          add(object, matrix.premultiply(object.matrixWorld));
        }
      } else add(object, object.matrixWorld);
    });
  }
  return solids;
}
