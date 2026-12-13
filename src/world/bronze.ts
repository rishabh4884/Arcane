import * as THREE from 'three';

// Angle to the inner wall of this casting with a .20 spindle and .055 ball.
// Uniformly scaled hanging bells keep these proportions.
export const BELL_CONTACT=.42024;

/** A hollow bell with a rolled mouth, a dark counterbore and an interrupted
 * line of polished metal on the shoulder. The origin is the crown. */
export function bronzeBell(patina=false) {
  const profile:[number,number,string][]=[
    [0,0,'#584035'],[.042,0,'#7c5335'],[.084,-.014,'#c69c61'],
    [.111,-.036,'#ac814e'],[.12,-.05,'#a37849'],[.122,-.057,'#73533b'],
    [.127,-.059,'#d0ac63'],[.129,-.066,'#d0a660'],[.125,-.07,'#735133'],
    [.129,-.11,'#b08852'],[.138,-.154,'#aa7e48'],[.151,-.189,'#c29355'],
    [.161,-.201,'#765238'],[.166,-.21,'#bd8b48'],[.187,-.224,'#c39a56'],
    [.199,-.233,'#e6bd70'],[.20,-.246,'#d4ae65'],[.192,-.25,'#896147'],
    [.166,-.25,'#604033'],[.14,-.212,'#402c26'],[.106,-.17,'#543928'],
    [.089,-.071,'#392728'],[.064,-.042,'#302329'],[0,-.032,'#302329'],
  ];
  profile.reverse();
  const segments=28;
  const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),segments);
  const rgb:number[]=[], verdigris=new THREE.Color('#577164'), paint=new THREE.Color();
  const pigments=profile.map(([, ,c])=>new THREE.Color(c));
  for(let j=0;j<=segments;j++){
    const a=2*Math.PI*j/segments;
    for(const [i,[,y]] of profile.entries()){
      const oxide=THREE.MathUtils.smoothstep(Math.cos(a*3+.57)+.33*Math.sin(5*a+17*y),.39,1.27);
      const stripe=i>=profile.length-14?1:.13;
      paint.copy(pigments[i]).lerp(verdigris,(patina?.70:.08)*stripe*(.51+.47*oxide))
        .multiplyScalar(.90+.095*Math.cos(2*a-.21)+.16*oxide);
      rgb.push(paint.r,paint.g,paint.b);
    }
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  g.deleteAttribute('uv');
  return g;
}
