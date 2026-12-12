import * as THREE from 'three';

// One active fissure. Aperture zero leaves the forest floor intact in memories and menus.
export const fracture = { value:new THREE.Vector3(0,0,0) };
// Match the cut in the painted soil when planting an animated object.
export function insideFracture(x:number,z:number) {
  const opening = fracture.value;
  if (opening.z <= 0) return false;
  const u = (x-opening.x)/16+.5;
  if (u <= 0 || u >= 1) return false;
  const centre = Math.sin(u*32)*.15 + Math.sin(u*79)*.056;
  return Math.abs((z-opening.y)/1.75-centre) < Math.pow(Math.sin(u*Math.PI),.67)*opening.z;
}
export const fractureMask = `
  uniform vec3 uFracture;
  bool insideFracture(vec2 p) {
    float u=(p.x-uFracture.x)/16.+.5;
    if(uFracture.z<=0. || u<=0. || u>=1.) return false;
    float centre=sin(u*32.)*.15+sin(u*79.)*.056;
    float width=pow(sin(u*3.14159265),.67)*uFracture.z;
    return abs((p.y-uFracture.y)/1.75-centre)<width;
  }`;
