import * as THREE from 'three';

// The double at the bend is pale honey beside its fainter blue companion.
// Directions stay fixed above the wood when the camera leaves the alder.
const stars = [
  [-.496, .537, -.682, .0021, .58],
  [-.461, .557, -.691, .0029, .89],
  [-.418, .553, -.721, .0022, .67],
  [-.380, .582, -.719, .0034, 1.31],
  [-.313, .616, -.723, .0031, .96],
  [-.293, .611, -.736, .0021, .63],
  [-.237, .638, -.733, .0026, .89],
] as const;

const directions = stars.map(([x,y,z])=>new THREE.Vector3(x,y,z).normalize());

/** Each little turn of his finger follows the same sky the player can see on the trail. */
export function heraldStar(index:number):THREE.Vector3 {
  const position=THREE.MathUtils.clamp(index,0,stars.length-1);
  const left=Math.min(Math.floor(position),stars.length-2);
  return directions[left].clone().lerp(directions[left+1],position-left).normalize();
}

export const HERALD_STARS_GLSL = `
  const vec3 starBend = vec3(${directions[3].toArray().join(',')});
  vec3 familyStar(vec3 d, vec3 direction, float radius, float intensity, float pixel, vec3 tint) {
    vec3 delta=d-direction;
    float dist2=dot(delta,delta), core=radius*radius;
    float area=core+.35*pixel*pixel;
    float pigment=core/area*exp(-dist2/area);
    return intensity*tint*(pigment+.068*exp(-dist2/(5.*area)));
  }
  vec3 crookedRow(vec3 d,float pixel) {
    vec3 light=vec3(0.);
    if(dot(d,starBend)>.977){
      ${stars.map(([x,y,z,r,b],i) =>
        `light+=familyStar(d,normalize(vec3(${x},${y},${z})),${r},${b},pixel,${
          i===4?'vec3(.96,.79,.58)':'vec3(.70,.82,1.)'
        });`).join('\n      ')}
      // A hairline catch on the high point of the bend. Keep the others round.
      vec3 delta=d-starBend;
      float thin=.0011+.35*pixel;
      float shaft=exp(-abs(delta.x+.28*delta.y)/thin-abs(delta.y)*224.);
      float crossbar=exp(-abs(delta.y-.22*delta.x)/thin-abs(delta.x)*340.);
      light+=vec3(.116,.153,.19)*(shaft+crossbar);
    }
    return light;
  }`;
