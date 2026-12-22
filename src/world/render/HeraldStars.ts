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
  }
  // Above the drowned road the bright pair hang from a broken hook.
  // It is the shape of the lamp the player will find on the inner road.
  vec3 hangingSeed(vec3 d,float pixel){
    const vec3 amber=vec3(1.,.74,.40),ice=vec3(.59,.78,1.);
    vec3 light=vec3(0.);
    if(dot(d,normalize(vec3(.07,.74,.67)))>.978){
      light+=familyStar(d,normalize(vec3(.154,.690,.719)),.0018,.43,pixel,ice);
      light+=familyStar(d,normalize(vec3(.137,.758,.639)),.0021,.68,pixel,ice);
      light+=familyStar(d,normalize(vec3(.087,.788,.610)),.0017,.42,pixel,ice);
      light+=familyStar(d,normalize(vec3(.024,.773,.634)),.0023,.60,pixel,ice);
      vec3 tip=normalize(vec3(-.008,.724,.689));
      light+=familyStar(d,tip,.0033,1.25,pixel,amber);
      light+=familyStar(d,normalize(vec3(-.024,.706,.708)),.00165,.60,pixel,amber);
      light+=amber*.024*exp(-dot(d-tip,d-tip)*2200.);
    }
    return light;
  }
  // A swept wing over the western hills, with a close, warm pair at
  // the shoulder and a much fainter trailing feather.
  vec3 westWind(vec3 d,float pixel){
    const vec3 ice=vec3(.65,.81,1.),wheat=vec3(.92,.74,.54);
    vec3 light=vec3(0.);
    if(dot(d,normalize(vec3(-.84,.53,.28)))>.963){
      vec3 joint=normalize(vec3(-.835,.518,.292));
      light+=familyStar(d,normalize(vec3(-.845,.430,.408)),.0018,.42,pixel,ice);
      light+=familyStar(d,normalize(vec3(-.85,.457,.37)),.0022,.52,pixel,ice);
      light+=familyStar(d,joint,.0030,.89,pixel,wheat);
      light+=familyStar(d,normalize(vec3(-.829,.524,.3)),.0014,.55,pixel,wheat);
      light+=familyStar(d,normalize(vec3(-.858,.451,.245)),.0020,.55,pixel,ice);
      light+=familyStar(d,normalize(vec3(-.89,.423,.193)),.0015,.38,pixel,ice);
      light+=familyStar(d,normalize(vec3(-.915,.438,.11)),.0018,.60,pixel,ice);
      light+=familyStar(d,normalize(vec3(-.848,.52,.246)),.0013,.37,pixel,ice);
      light+=wheat*.021*exp(-dot(d-joint,d-joint)*2400.);
    }
    return light;
  }`;
