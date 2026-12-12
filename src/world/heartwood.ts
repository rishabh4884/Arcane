import * as THREE from 'three';
import { LEVELS } from '../game/campaign.ts';
import { landmarkMatrix } from './journeyFrame.ts';
import { soilSurface } from './woodlandLayout.ts';

/** Both the planted landmark and Grael's memory use the same hillside and scale. */
export const firstShadeFrame = landmarkMatrix(LEVELS.find(stop => stop.boss === 'grael')!);
export function firstShadePoint(x: number, height: number, z: number): THREE.Vector3 {
  const point = new THREE.Vector3(x, 0, z).applyMatrix4(firstShadeFrame);
  point.y = soilSurface(point.x, point.z) + height * firstShadeFrame.elements[5];
  return point;
}


type Ground = (x: number, z: number) => number;
type Knot = [x: number, height: number, z: number, radius: number];

const tau = Math.PI * 2;
const bark = new THREE.Color('#685746');
const hollow = new THREE.Color('#423d39');
const silver = new THREE.Color('#958478');
const lip = new THREE.Color('#856b54');
const sap = new THREE.Color('#c19867');
const heart = new THREE.Color('#ac7951');
const cleft = new THREE.Color('#594339');

class Surface {
  positions: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  point(p: THREE.Vector3, color: THREE.Color) {
    this.positions.push(p.x, p.y, p.z);
    this.colors.push(color.r, color.g, color.b);
    return this.positions.length / 3 - 1;
  }

  join(start: number, count: number) {
    for (let j = 0; j < count; j++) {
      const a = start + j, b = start + (j + 1) % count;
      this.indices.push(a, b, a + count, b, b + count, a + count);
    }
  }

  mesh() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    material.userData.paintedRim = .095;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Alder wood, fracture, root bank and living spray';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

/** The alder tipped with its roots still gripping the bank. Its loaded elbow rests on
 * an older outcrop. Both the living leader and the broken side limb grow from that turn. */
export function firstShadeTree(ground: Ground, x: number, z: number, yaw: number, scale = 1) {
  const group = new THREE.Group();
  group.name = 'The fallen alder at First Shade';
  const base = ground(x, z), cs = Math.cos(yaw), sn = Math.sin(yaw);
  group.position.set(x, base, z);
  group.rotation.y = yaw;
  group.scale.setScalar(scale);

  // The caller supplies the height field in world coordinates. Resolve each planting
  // point after the tree's rotation and scale, including the feet on either side of a bank.
  function soil(u: number, v: number) {
    return (ground(x + scale * (cs * u + sn * v), z + scale * (-sn * u + cs * v)) - base) / scale;
  }
  const at = (u: number, h: number, v: number) => new THREE.Vector3(u, soil(u, v) + h, v);
  function marker(name: string, p: THREE.Vector3) {
    const mark = new THREE.Object3D();
    mark.name = name;
    mark.position.copy(p);
    group.add(mark);
  }
  let surface = new Surface();
  const pigment = new THREE.Color();

  // Transport the section continuously through a bend. The few raised bark ribs
  // and their corresponding paint turn through the fork together.
  function wood(knots: Knot[], seed: number, split = false, mute = 0) {
    const curve = new THREE.CatmullRomCurve3(knots.map(([u, h, v]) => at(u, h, v)));
    const sides = Math.max(...knots.map(k => k[3])) > .17 ? 24 : 11;
    const steps = (knots.length - 1) * 5;
    const tangent = curve.getTangent(0);
    const normal = new THREE.Vector3(0, 1, 0);
    if (Math.abs(normal.dot(tangent)) > .92) normal.set(0, 0, 1);
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
    const turn = new THREE.Quaternion(), across = new THREE.Vector3(), offset = new THREE.Vector3();
    const endRing: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, station = u * (knots.length - 1), k = Math.min(knots.length - 2, Math.floor(station));
      const radius = THREE.MathUtils.lerp(knots[k][3], knots[k + 1][3], THREE.MathUtils.smoothstep(station - k, 0, 1));
      const center = curve.getPoint(u), direction = curve.getTangent(u);
      normal.applyQuaternion(turn.setFromUnitVectors(tangent, direction));
      tangent.copy(direction); across.crossVectors(tangent, normal).normalize();
      const first = surface.positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const a = tau * j / sides;
        const twist = a + .36 * Math.sin(u * 3.8 + seed) + .36 * u;
        const roll = Math.cos(twist * 3 + .56 * Math.sin(twist + seed));
        const grain = .5 + .5 * Math.cos(twist * 2.0 + seed + .41 * Math.sin(a + 3 * u));
        const r = radius * (1 + .089 * roll + .052 * Math.sin(twist * 5.0 + seed));
        offset.copy(normal).multiplyScalar(Math.cos(a) * r).addScaledVector(across, Math.sin(a) * r);
        const p = center.clone().add(offset);
        // The shell teeth continue as long fibres on only one side of the break.
        if (split) p.addScaledVector(direction, Math.pow(u, 7) * radius *
          (.11 * Math.sin(3 * a) + .13 * Math.cos(5 * a) + .31 * Math.pow(Math.max(0, Math.cos(a - .6)), 9)));
        pigment.copy(bark).lerp(hollow, .28 * (1 - grain) + mute)
          .lerp(silver, (.10 + .51 * grain * grain) * THREE.MathUtils.smoothstep(roll, -.85, .85) * (1 - mute));
        if (split && u > .76) pigment.lerp(lip, .55 * (u - .76) / .24);
        surface.point(p, pigment);
        if (i === steps) endRing.push(p);
      }
      if (i > 0) surface.join(first - sides, sides);
    }
    const center = curve.getPoint(1);
    if (split) {
      // A standing rim of bark, sapwood, and a recessed torn heart. The pith sits
      // off-center. The dark check runs out to one edge instead of encircling it.
      const pith = center.clone().addScaledVector(normal, -.052).addScaledVector(across, .043);
      const start = surface.positions.length / 3;
      for (const [layer, radius] of [1, .90, .74, .54, .34, .11].entries()) {
        for (let j = 0; j < sides; j++) {
          const a = tau * j / sides;
          const p = pith.clone().lerp(endRing[j], radius);
          p.addScaledVector(tangent, -.038 * Math.sin(radius * Math.PI));
          pigment.copy(layer === 0 ? lip : layer === 1 ? sap : heart);
          if (layer > 1) pigment.lerp(cleft, .12 + .20 * Math.sin(layer * 2.7) ** 2
            + .53 * Math.pow(Math.max(0, Math.cos(a - .98 - .52 * radius)), 30));
          surface.point(p, pigment);
        }
        if (layer > 0) surface.join(start + (layer - 1) * sides, sides);
      }
      const middle = surface.point(center, heart);
      const last = middle - sides;
      for (let j = 0; j < sides; j++) surface.indices.push(last + j, last + (j + 1) % sides, middle);
    } else {
      const middle = surface.point(center, bark), last = middle - sides;
      for (let j = 0; j < sides; j++) surface.indices.push(last + j, last + (j + 1) % sides, middle);
    }
  }

  // A raised root plate full of peat, and the angular cap of the old greywacke.
  // Each ledge has one longer bedding direction. Its lowest row is under soil.
  function bank(u: number, v: number, rx: number, rz: number, height: number, stone: boolean) {
    const outline = [[-.99, -.28], [-.71, -.80], [-.20, -.93], [.52, -.72],
      [.98, -.48], [1, .10], [.51, .72], [-.21, .93], [-.87, .53]];
    const layers = [[1.02, -.15], [1, .20], [.91, .61], [.68, .86], [.31, .97]];
    const palette = (stone ? ['#423f3e', '#575953', '#666965', '#858477', '#858578']
      : ['#4f4235', '#5b4b3c', '#65523d', '#6c684c', '#787650']).map(c => new THREE.Color(c));
    const first = surface.positions.length / 3;
    layers.forEach(([width, rise], row) => {
      outline.forEach(([a, b], i) => {
        const px = u + rx * a * width + .17 * rise, pz = v + rz * b * width - .07 * rise;
        const relief = (a * .09 - b * .05 + .035 * Math.sin(i * 3.7)) * height;
        const bottom = soil(px, pz);
        const y = THREE.MathUtils.lerp(bottom, soil(u, v), Math.max(rise, 0)) + rise * height + relief;
        surface.point(new THREE.Vector3(px, y, pz), pigment.copy(palette[row]).multiplyScalar(.94 + .07 * Math.cos(i * 1.7)));
      });
      if (row) {
        // This outline runs clockwise viewed from above; join the rings outside-first.
        const prev = first + (row - 1) * outline.length;
        for (let i = 0; i < outline.length; i++) {
          const a = prev + i, b = prev + (i + 1) % outline.length, n = outline.length;
          surface.indices.push(a, a + n, b, b, a + n, b + n);
        }
      }
    });
    const middle = surface.point(at(u + .17, height, v - .07), palette[4]);
    const rim = middle - outline.length;
    for (let i = 0; i < outline.length; i++) surface.indices.push(rim + i, middle, rim + (i + 1) % outline.length);
  }
  bank(-.17, -.03, 1.10, .81, .80, false);
  bank(4.25, 1.08, .65, .59, .30, true);
  // A single rubbing stone. The two horns survive on either side of the hollow
  // worn by the lost bough. Shape and colour cross the trough in the same direction.
  const saddle = at(3.45, .85, 1.47);
  const stoneShade = new THREE.Color('#565a55'), stoneLight = new THREE.Color('#8e9584');
  function bearingStone() {
    const cross = [-1, -.68, -.39, -.17, 0, .24, .52, .77, 1];
    const length = [-1, -.71, -.34, 0, .37, .72, 1];
    const top = surface.positions.length / 3;
    const edge: number[] = [];
    for (let i = 0; i < length.length; i++) {
      const along = length[i];
      for (let j = 0; j < cross.length; j++) {
        const side = cross[j], width = 1 - .35 * along ** 2 - .095 * along;
        const px = saddle.x + .92 * side * width + .19 * along;
        const pz = saddle.z + .69 * along - .075 * side;
        const channel = Math.exp(-((side - .08 * along) ** 2) * 17);
        const h = saddle.y + .215 * (1 - channel) - .24 * Math.abs(side) ** 3
          - .14 * along ** 2 - .065 * side * along;
        pigment.copy(stoneShade).lerp(stoneLight, .27 + .38 * channel + .13 * (1 - side) + .09 * along);
        const k = surface.point(new THREE.Vector3(px, h, pz), pigment);
        if (i && j) surface.indices.push(k - cross.length - 1, k - 1, k - cross.length, k - 1, k, k - cross.length);
      }
    }
    for (let j = 0; j < cross.length; j++) edge.push(top + j);
    for (let i = 1; i < length.length; i++) edge.push(top + i * cross.length + cross.length - 1);
    for (let j = cross.length - 2; j >= 0; j--) edge.push(top + (length.length - 1) * cross.length + j);
    for (let i = length.length - 2; i > 0; i--) edge.push(top + i * cross.length);
    const first = surface.positions.length / 3;
    for (const level of [1, .67, .30, 0]) {
      for (const k of edge) {
        const dx = surface.positions[k * 3] - saddle.x, dz = surface.positions[k * 3 + 2] - saddle.z;
        const shoulder = 1 + .13 * Math.sin(level * Math.PI);
        const px = saddle.x + dx * shoulder - .13 * (1 - level);
        const pz = saddle.z + dz * shoulder + .09 * (1 - level);
        const y = THREE.MathUtils.lerp(soil(px, pz) - .12, surface.positions[k * 3 + 1], level);
        pigment.copy(stoneShade).lerp(stoneLight, .07 + level * .25 + .09 * dz).multiplyScalar(.72 + .28 * level);
        surface.point(new THREE.Vector3(px, y, pz), pigment);
      }
    }
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < edge.length; i++) {
        const a = first + row * edge.length + i, b = first + row * edge.length + (i + 1) % edge.length;
        surface.indices.push(a, b, a + edge.length, b, b + edge.length, a + edge.length);
      }
    }
  }
  bearingStone();
  marker('Stone saddle', saddle);
  marker('Missing bough', at(3.45, 1.46, 1.47));

  wood([[-.43,.40,-.16,.49],[.06,.61,-.10,.64],[.84,.83,-.12,.54],[1.70,.93,.04,.45],
    [2.53,1.12,.13,.43],[3.16,1.25,.06,.40],[3.85,1.24,-.09,.325],[4.64,1.34,-.34,.25],
    [5.27,1.61,-.52,.19],[5.77,2.06,-.47,.12],[6.18,2.22,-.71,.075],[6.62,2.47,-.76,.012]], .74);
  // One heavy root ribs the tipped plate; the next clears a little pocket of dark soil.
  wood([[.78,.77,-.19,.39],[.27,.70,.08,.45],[-.25,.85,.30,.39],[-.65,.57,.42,.31],
    [-.86,.20,.77,.21],[-1.27,.08,1.04,.12],[-1.67,-.08,1.17,.035]], .95, false, .19);
  wood([[.72,.85,-.23,.33],[.07,1.00,-.27,.38],[-.49,1.08,-.34,.32],[-.84,1.27,-.52,.20],
    [-1.03,1.55,-.59,.10],[-1.25,1.62,-.62,.046]], 2.7, true, .18);
  wood([[.44,.75,-.27,.32],[-.17,.65,-.46,.29],[-.57,.49,-.77,.24],
    [-.99,.10,-1.03,.13],[-1.33,-.095,-1.44,.045]], 1.1, false, .37);
  wood([[-.20,.87,.06,.22],[-.68,.83,-.01,.20],[-1.07,.69,.12,.16],
    [-1.30,.28,.20,.11],[-1.60,-.065,.27,.032]], 3.35, false, .3);
  // This is the old branch heel. It swells below the fork and turns toward the
  // viewer. The bare patch of air above the shed branch is deliberate.
  wood([[2.00,.99,.08,.295],[2.43,1.08,.22,.33],[2.77,1.23,.34,.39],
    [3.01,1.33,.52,.38],[3.21,1.32,.73,.314],[3.25,1.32,.87,.302]], 2.65, true);
  marker('Lost limb contact', at(3.25, 1.32, .87));
  wood([[3.84,.145,1.47,.134],[4.16,.13,1.61,.118],[4.60,.08,1.79,.073],
    [4.92,.015,2.02,.030],[5.24,-.045,2.11,.010]].reverse() as Knot[], 3.3, true, .24);

  // A heel behind the split gives the bole a second silhouette on the reverse walk.
  wood([[3.52,1.22,-.10,.22],[3.83,1.41,-.26,.22],[4.04,1.59,-.58,.167],
    [4.27,1.58,-.95,.116],[4.45,1.65,-1.21,.067]], 2.5, true, .03);
  wood([[5.31,1.60,-.49,.125],[5.55,1.96,-.41,.125],[5.58,2.26,-.27,.084],
    [5.48,2.54,-.17,.055],[5.57,2.80,-.19,.017]], 2.1);
  wood([[5.64,1.96,-.49,.087],[5.91,2.19,-.44,.078],[6.04,2.52,-.39,.056],
    [6.28,2.77,-.31,.036],[6.47,2.83,-.13,.011]], .75);

  // The surviving spray has cupped alder leaves with a shallow notched tip.
  // Petioles and leaf centers share their actual attachment on each shoot.
  const leaves = ['#65734c', '#788252', '#87905a', '#596b49'].map(c => new THREE.Color(c));
  const twigs: Knot[][] = [
    [[5.53,2.43,-.21,.036],[5.30,2.59,-.11,.024],[5.16,2.61,.06,.009]],
    [[5.54,2.64,-.18,.027],[5.69,2.79,-.05,.017],[5.83,2.84,.065,.006]],
    [[6.02,2.48,-.40,.030],[6.17,2.67,-.56,.024],[6.24,2.94,-.61,.008]],
    [[6.25,2.74,-.32,.029],[6.48,2.98,-.39,.018],[6.73,3.04,-.33,.006]],
    [[6.21,2.24,-.72,.035],[6.48,2.29,-.95,.022],[6.63,2.25,-1.13,.006]],
  ];
  group.add(surface.mesh());
  // Only the surviving shoots bend. Each rocks around its own heel, and the
  // leaf-paint normals turn with it; the flower and the dead wood remain still.
  const sprays: THREE.Group[] = [];
  twigs.forEach((knots, k) => {
    surface = new Surface();
    wood(knots, k + .31);
    const curve = new THREE.CatmullRomCurve3(knots.map(([u,h,v]) => at(u,h,v)));
    for (let i = 0; i < 4; i++) {
      const t = .26 + .23 * i, start = curve.getPoint(t), dir = curve.getTangent(t);
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(i % 2 ? 1 : -1);
      const along = dir.multiplyScalar(.40).addScaledVector(side, .83);
      along.y += .24 - .16 * i; along.normalize();
      const across = new THREE.Vector3(-along.z, .38 * Math.sin(k + i), along.x).normalize();
      const length = .26 + .15 * (.5 + .5 * Math.sin(k * 2.2 + i * 2)), blade = leaves[(i + k) % leaves.length];
      const first = surface.positions.length / 3;
      for (const [u, span] of [[0,.025],[.14,.055],[.35,.28],[.61,.40],[.84,.32],[1,.07]]) {
        const mid = start.clone().addScaledVector(along, length * u);
        mid.y += length * (.26 * Math.sin(Math.PI * u) - .17 * u * u);
        for (const w of [-1,0,1]) {
          const p = mid.clone().addScaledVector(across, length * span * w);
          p.y += length * span * (.23 * Math.abs(w) + .22 * u * w);
          if (!w && u === 1) p.addScaledVector(along, -.029);
          surface.point(p, pigment.copy(blade).multiplyScalar(w === -1 ? .76 : w === 0 ? 1.08 : .98));
        }
      }
      for (let row = 0; row < 5; row++) for (let col = 0; col < 2; col++) {
        const a = first + row * 3 + col;
        surface.indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
    const pivot = new THREE.Group(), heel = curve.getPoint(0);
    pivot.position.copy(heel);
    const mesh = surface.mesh();
    mesh.name = 'Alder bud spray';
    mesh.position.copy(heel).multiplyScalar(-1);
    pivot.add(mesh);
    if (k === 2) {
      // The flower breaks from this actual terminal bud. Its seat follows the
      // living shoot when a gust raises it during the gift.
      const bud = new THREE.Object3D();
      bud.name = 'Last living bud';
      bud.position.copy(curve.getPoint(1)).sub(heel);
      pivot.add(bud);
    }
    group.add(pivot);
    sprays.push(pivot);
  });
  marker('Living crown', at(6.09, 2.68, -.38));
  let lastTime = -1;
  const worldPosition = new THREE.Vector3();
  function wind(time: number) {
    if (time === lastTime) return;
    lastTime = time;
    group.getWorldPosition(worldPosition);
    const travel = time * .73 - worldPosition.x * .23 - worldPosition.z * .14;
    for (const [i, spray] of sprays.entries()) {
      const phase = travel - .27 * i;
      const front = THREE.MathUtils.smoothstep(Math.sin(phase * .57 + .36 * Math.sin(phase * .31)), -.53, .79);
      spray.rotation.x = front * (.049 + .030 * Math.sin(phase * 1.79));
      spray.rotation.z = front * (.034 + .017 * Math.sin(phase * 2.48));
    }
  }
  return { group, wind };
}
