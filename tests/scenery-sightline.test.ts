import * as THREE from 'three';
import { expect, it } from 'vitest';
import { ArrivalSightline } from '../src/world/arrivalSightline.ts';
import { sceneryDistance } from '../src/cutscene/scenerySightline.ts';

it('measures the first actual surface in world metres for scaled scenery and inside-origin shots', () => {
  const g=new THREE.BoxGeometry(2,2,2,3,3,3);
  g.computeBoundingBox();
  const place=new THREE.Matrix4().makeScale(2,1,3).setPosition(0,0,-8);
  const solid={geometry:g,bounds:g.boundingBox!.clone().applyMatrix4(place),inverse:place.clone().invert()};
  const ray=new THREE.Ray(new THREE.Vector3(),new THREE.Vector3(0,0,-1));
  expect(sceneryDistance(ray,[solid],10)).toBeCloseTo(5);
  expect(sceneryDistance(ray,[solid],4)).toBe(4);
  ray.origin.z=-8;
  expect(sceneryDistance(ray,[solid],10)).toBeCloseTo(3);
  ray.origin.x=3;
  expect(sceneryDistance(ray,[solid],10)).toBe(10);
});


it('finds a clear entrance beside a roof that the movement colliders omit',()=>{
  const roof=new THREE.Mesh(new THREE.BoxGeometry(2.6,4,.5)),camera=new THREE.PerspectiveCamera(60,1.7);
  roof.position.set(0,1,-5);camera.position.y=1.8;
  const sight=new ArrivalSightline(camera,()=>[roof],[],()=>null), mark=new THREE.Vector3(0,0,-27);
  expect(sight.clear(new THREE.Vector3(0,1,-12))).toBe(false);
  const p=sight.arrival(mark,0,3,.7,0,true,[]);
  expect(Math.abs(p.x)).toBeGreaterThan(2);
  for(const h of [.22,.55,.88])expect(sight.clear(p.clone().add(new THREE.Vector3(0,3*h,0)))).toBe(true);
  roof.visible=false;sight.invalidate();
  expect(sight.arrival(mark,0,3,.7,0,true,[]).x).toBeCloseTo(0);
  roof.geometry.dispose();(roof.material as THREE.Material).dispose();
});
