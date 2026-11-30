import * as THREE from 'three';
import { mothWing } from '../characters/creatures.ts';
import { tube, type V3 } from '../rig/Body.ts';
import { drawn } from '../render/DrawnProp.ts';

export type ProjectileStyle = 'ember' | 'venom' | 'bile' | 'boulder' | 'lantern' | 'moth' | 'pale' | 'cold' | 'star' | 'wisp';

function path(points: readonly (readonly [number, number])[]): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  s.closePath(); return s;
}

function inked(shape: THREE.Shape, color: THREE.ColorRepresentation, name: string): THREE.Group {
  const g = new THREE.Group(); g.name = name;
  const geometry = new THREE.ShapeGeometry(shape, 18);
  const ink = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color:'#172327', side:THREE.DoubleSide}));
  ink.scale.set(1.09, 1.06, 1); ink.position.z = -0.006;
  const paint = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({color, side:THREE.DoubleSide}));
  paint.position.z = 0.006;
  ink.userData.keepLit = true; paint.userData.keepLit = true;
  g.add(ink, paint); return g;
}

function stroke(parent: THREE.Group, points: V3[], widths: number[], color: string, lit = false): void {
  const geometry = tube(points, widths, {radial:4, segments:8});
  const material = lit ? new THREE.MeshBasicMaterial({color, toneMapped:false})
    : new THREE.MeshStandardMaterial({color, roughness:1});
  parent.add(new THREE.Mesh(geometry, material));
}

/** Authored attack silhouettes. Their shape and motion identify the creature before their hue does.
 * Instances articulate independently and share the immutable drawing geometry. */
export function createCreatureProjectile(style: ProjectileStyle, color: THREE.Color): THREE.Group {
  const group = new THREE.Group(); group.name = `${style} projectile`;
  const pale = color.clone().lerp(new THREE.Color('#eee7cc'), 0.5);
  if (style === 'boulder') {
    const geo = new THREE.IcosahedronGeometry(0.43, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.12 * Math.sin(x * 8 + z * 5); p.setXYZ(i, x * k, y * 0.8 * k, z * 1.15); }
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color:'#766b50', roughness:1, flatShading:true})));
    return drawn(group);
  }
  if (style === 'moth') {
    const wingPaint = new THREE.MeshBasicMaterial({color:'#fff1da', vertexColors:true});
    const forewing = mothWing([0,0,0], .34, .23, .012, true);
    const hindwing = mothWing([0,0,0], .235, .22, .035, false, -.76);
    for (const sign of [-1,1]) {
      const side = sign > 0 ? 'L' : 'R';
      const fore = new THREE.Group(), hind = new THREE.Group();
      fore.name = 'wing' + side; hind.name = 'hind' + side;
      fore.scale.x = hind.scale.x = sign;
      fore.position.set(sign*.018,.018,.015); hind.position.set(sign*.021,-.015,-.047);
      fore.add(new THREE.Mesh(forewing, wingPaint)); hind.add(new THREE.Mesh(hindwing, wingPaint));
      group.add(fore, hind);
      stroke(group, [[sign*.015,.05,.08],[sign*.04,.095,.12],[sign*.077,.112,.14]],
        [.01,.009,.002], '#bbad93');
    }
    stroke(group, [[0,.048,.10],[0,.036,.045],[0,0,0],[0,-.048,-.082],[0,-.070,-.143]],
      [.027,.047,.041,.032,.012], '#766456');
    return drawn(group);
  } else if (style === 'lantern') {
    const body = new THREE.Shape();
    body.moveTo(0, 0.27); body.bezierCurveTo(0.26, 0.14, 0.24, -0.18, 0, -0.3);
    body.bezierCurveTo(-0.24, -0.18, -0.26, 0.14, 0, 0.27);
    const cage = inked(body, '#514334', 'swinging cage');
    const light = inked(path([[0,0.18],[0.09,0.02],[0.06,-0.17],[0,-0.23],[-0.06,-0.17],[-0.08,0.02]]), pale, 'captive flame');
    light.position.z = 0.025; cage.add(light);
    for (const x of [-0.11,0.11]) {
      const rib = inked(path([[x*0.45,0.23],[x,0.1],[x,-0.12],[x*0.4,-0.24],[x*0.4-0.018,-0.24],[x-0.018,-0.12],[x-0.018,0.1],[x*0.45-0.018,0.23]]), '#2b2621', 'lantern rib');
      rib.position.z = 0.04; cage.add(rib);
    }
    group.add(cage);
    group.add(inked(path([[-0.015,0.27],[0.015,0.27],[0.012,0.5],[-0.008,0.5]]), '#8c7956', 'silk tether'));
  } else if (style === 'cold') {
    // The Stag casts splinters of its own branching crown, not generic blue fireballs.
    const branch = path([[-0.035,-0.38],[-0.06,-0.06],[-0.24,0.11],[-0.3,0.32],[-0.19,0.16],[-0.08,0.11],[-0.14,0.4],[-0.02,0.24],[0.04,0.03],[0.16,0.14],[0.22,0.34],[0.22,0.06],[0.05,-0.1],[0.025,-0.38]]);
    group.add(inked(branch, color, 'cold antler'));
    const core = inked(path([[-0.012,-0.26],[0.006,0.17],[0.026,0.22],[0.025,-0.22]]), pale, 'cold marrow');
    core.position.z = 0.02; group.add(core);
  } else if (style === 'pale') {
    const blade = new THREE.Shape();
    blade.moveTo(-0.32,0.08); blade.bezierCurveTo(-0.25,0.36,0.25,0.36,0.32,0.08);
    blade.bezierCurveTo(0.20,0.18,-0.20,0.18,-0.32,0.08);
    for (let i = 0; i < 3; i++) { const ring = inked(blade, i === 0 ? pale : color, `bell echo ${i}`); ring.position.y = -i * 0.13; ring.scale.setScalar(1 - i * 0.18); group.add(ring); }
    group.add(inked(path([[-0.015,0.2],[0.015,0.2],[0.02,-0.25],[0,-0.32],[-0.02,-0.25]]), '#b1aca0', 'bell tongue'));
  } else if (style === 'star') {
    const points: [number,number][] = [];
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r = i % 2 ? 0.12 : i % 4 ? 0.36 : 0.5; points.push([Math.cos(a)*r,Math.sin(a)*r]); }
    group.add(inked(path(points), color, 'broken star'));
    const hollow = inked(path([[-0.08,0.06],[0.02,0.16],[0.11,-0.04],[-0.02,-0.12]]), '#201b29', 'stolen centre');
    hollow.position.z = 0.025; group.add(hollow);
  } else if (style === 'ember') {
    // The ferrule stays heavy while the charred wick tumbles end over end.
    const wick = new THREE.Group();
    wick.name = 'spent wick';
    stroke(wick, [[-.27,.10,-.03],[-.16,.21,.01],[.02,.18,.07],[.12,.03,.08],[.07,-.16,0],[-.04,-.20,-.08]],
      [.016,.065,.082,.077,.049,.007], '#52382f');
    stroke(wick, [[-.25,.13,.01],[-.14,.23,.035],[.035,.20,.13],[.13,.04,.14],[.08,-.13,.05]],
      [.008,.024,.019,.027,.007], '#ffb155', true);
    const ferrule = new THREE.Mesh(new THREE.TorusGeometry(.088,.025,8,20),
      new THREE.MeshStandardMaterial({color:'#c6a56c',roughness:.86}));
    ferrule.position.set(.12,.025,.075); ferrule.rotation.x = Math.PI * .5;
    wick.add(ferrule);
    for (const side of [-1,1]) {
      stroke(wick, [[-.17,.21,.01],[-.25,.22+side*.07,-.09],[-.35,.19+side*.09,-.17],[-.39,.23+side*.13,-.26]],
        [.029,.021,.013,.002], side > 0 ? '#ef8540' : '#996042');
    }
    group.add(wick);
    return drawn(group);
  } else if (style === 'bile') {
    const crest = new THREE.Group();
    crest.name = 'rolling crest';
    stroke(crest, [[-.25,-.06,-.41],[-.20,.15,-.24],[.04,.18,-.07],[.20,.04,.05],[.09,-.14,.17],[-.07,-.09,.20]],
      [.007,.065,.135,.165,.115,.016], '#548676');
    stroke(crest, [[-.25,-.06,-.39],[-.22,.19,-.23],[.045,.275,-.04],[.23,.11,.10],[.18,-.045,.21]],
      [.003,.019,.038,.030,.004], '#c6e3bd');
    stroke(crest, [[.12,-.08,.14],[.03,-.12,.04],[-.085,-.11,-.14],[-.14,-.03,-.30]],
      [.074,.073,.041,.004], '#9bb483');
    group.add(crest);
    return drawn(group);
  } else if (style === 'venom') {
    const spindle = new THREE.Group();
    spindle.name = 'venom spindle';
    stroke(spindle, [[0,0,-.36],[.03,0,-.12],[0,0,.09],[-.01,.012,.29]],
      [.003,.063,.085,.003], '#68364a');
    for (let i=0; i<3; i++) {
      const hook = new THREE.Group();
      hook.rotation.z = i * Math.PI * 2/3;
      stroke(hook, [[0,0,.14],[.095,.013,.035],[.18,.04,-.07],[.23,.12,-.17],[.18,.16,-.21]],
        [.042,.042,.031,.017,.002], '#c6a399');
      stroke(hook, [[.18,.16,-.21],[.14,.095,-.36],[.045,.025,-.45],[0,0,-.36]],
        [.009,.013,.010,.004], '#cfb4b3');
      const sac = new THREE.Mesh(new THREE.SphereGeometry(.058,10,8),
        new THREE.MeshStandardMaterial({color:'#b94260',emissive:'#4e0c21',roughness:.72}));
      sac.position.set(.093,.025,-.035); sac.scale.z = 1.5;
      hook.add(sac); spindle.add(hook);
    }
    group.add(spindle);
    return drawn(group);
  } else {
    // A wisp drifts on paired samaras, each turning at its own stem.
    for (const side of [-1,1]) {
      const seed = new THREE.Group();
      seed.name = side < 0 ? 'left samara' : 'right samara';
      stroke(seed, [[0,0,.05],[side*.08,.085,0],[side*.18,.15,-.08],[side*.30,.13,-.19]],
        [.026,.059,.048,.002], side < 0 ? '#8ec9bc' : '#c8ead4');
      group.add(seed);
    }
    return drawn(group);
  }
  return group;
}

/** Local articulation follows the already-resolved trajectory; it never changes hit timing. */
export function animateCreatureProjectile(group: THREE.Object3D, style: ProjectileStyle, age: number): void {
  const frame = Math.floor(age * 12) / 12;
  if (style === 'moth') {
    const beat = Math.sin(frame * 33) * 0.9;
    const l = group.getObjectByName('wingL'), r = group.getObjectByName('wingR');
    if (l) l.rotation.y = beat;
    if (r) r.rotation.y = -Math.sin(frame * 33 - 0.2) * 0.9;
    const hindL = group.getObjectByName('hindL'), hindR = group.getObjectByName('hindR');
    if (hindL) hindL.rotation.y = .74 * Math.sin(frame * 33 - .6);
    if (hindR) hindR.rotation.y = -.74 * Math.sin(frame * 33 - .8);
    group.rotateZ(Math.sin(frame * 6) * 0.18);
  } else if (style === 'lantern') {
    const cage = group.getObjectByName('swinging cage');
    if (cage) cage.rotation.z = Math.sin(frame * 9) * 0.22 * Math.exp(-age * 0.18);
  } else if (style === 'cold') group.rotateZ(Math.sin(frame * 5) * 0.28);
  else if (style === 'pale') {
    for (let i=0;i<3;i++) { const echo = group.getObjectByName(`bell echo ${i}`); if (echo) echo.position.x = Math.sin(frame * 26 - i * 1.2) * 0.025; }
  } else if (style === 'boulder') { group.rotateX(age * 2.4); group.rotateY(age * 1.7); }
  else if (style === 'star') group.rotateZ(frame * 1.8);
  else if (style === 'ember') {
    const wick = group.children[0];
    wick.rotation.set(.55 + age * 4.3, .45 * Math.sin(age * 4), age * 3.8);
  } else if (style === 'venom') {
    group.children[0].rotation.set(.22 * Math.cos(age * 9), .24 * Math.sin(age * 9), age * 5);
  } else if (style === 'bile') {
    const crest = group.children[0], pulse = Math.sin(age * 7);
    crest.rotation.set(.32 + pulse * .21, .38 * Math.cos(age * 4), .48 + age * 2.3);
    crest.scale.set(1 + pulse * .14, 1 - pulse * .09, 1 - pulse * .16);
  } else if (style === 'wisp') {
    group.rotateZ(age * 4.8);
    group.children[0].rotation.x = .31 + .25 * Math.sin(age * 8);
    group.children[1].rotation.x = -.24 + .19 * Math.sin(age * 8 - .6);
  }
}
