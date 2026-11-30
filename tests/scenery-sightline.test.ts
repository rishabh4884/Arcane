import * as THREE from 'three';
import { expect, it } from 'vitest';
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
