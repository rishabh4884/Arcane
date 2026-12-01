import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A cupped petal with a narrow attachment, rolled lip and a soft central fold.
 * +Y points from the calyx to its tip; the two skins join around the rim. */
export function petalGeometry(length: number, width: number, curl = 0.08, rows = 12, cols = 8, twist = 0): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const ivory=new THREE.Color('#fff1d4'), back=new THREE.Color('#bfaa91'), throat=new THREE.Color('#b68854');
  const crease=new THREE.Color('#9a877c'),paint=new THREE.Color();
  const n = (rows + 1) * (cols + 1);
  for (let side = 0; side < 2; side++) for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u=r/rows, v=c/cols*2-1, belly=Math.sin(Math.PI*u);
    const span=width*(.035+.965*Math.pow(belly,.71))*(.80+.34*u);
    const midrib=.17*twist*Math.sin(u*2.7), across=v-midrib;
    const flute=Math.exp(-across*across*14)*belly;
    const rolled=Math.max(0,(v*twist+.35))*u*u;
    const thickness=.0007+.0022*(1-u)*belly;
    positions.push(v*span+width*.30*twist*u*u, u*length,
      curl*(u*u+.64*across*across*belly+.32*rolled)-width*.23*flute+(side?-thickness:thickness));
    // The overlap lies in one wing; warm pigment follows the furrow out of the throat.
    const overlap=THREE.MathUtils.smoothstep(v+twist*.23,.04,.94)*belly;
    paint.copy(side?back:ivory).lerp(crease,.42*overlap+.21*flute)
      .lerp(throat,.72*(1-THREE.MathUtils.smoothstep(u,0,.61))+.12*flute);
    colors.push(paint.r,paint.g,paint.b);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
    indices.push(a, b, d, b, e, d, a + n, d + n, b + n, b + n, d + n, e + n);
  }
  const rim: number[] = [];
  for (let c = 0; c <= cols; c++) rim.push(c);
  for (let r = 1; r <= rows; r++) rim.push(r * (cols + 1) + cols);
  for (let c = cols - 1; c >= 0; c--) rim.push(rows * (cols + 1) + c);
  for (let r = rows - 1; r > 0; r--) rim.push(r * (cols + 1));
  for (let i = 0; i < rim.length; i++) { const a = rim[i], b = rim[(i + 1) % rim.length]; indices.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

/** A small complete woodland bloom, including its stem, cup and five overlapping petals. */
export function fieldFlowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stem = new THREE.CylinderGeometry(0.007, 0.012, 0.18, 5, 2).translate(0, 0.09, 0);
  stem.deleteAttribute('uv');
  const green = new THREE.Color('#526140');
  stem.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({length:stem.attributes.position.count}, () => [green.r, green.g, green.b]).flat(), 3));
  parts.push(stem);
  for (let i = 0; i < 5; i++) {
    const g = petalGeometry(0.11, 0.045, 0.025, 5, 3);
    g.rotateX(1.05 + (i % 2) * 0.13).rotateY(i * Math.PI * 2 / 5).translate(0, 0.18, 0);
    parts.push(g);
  }
  const cup = new THREE.SphereGeometry(0.024, 7, 4).scale(1, 0.5, 1).translate(0, 0.185, 0);
  cup.deleteAttribute('uv');
  const ochre = new THREE.Color('#b99848');
  cup.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({length:cup.attributes.position.count}, () => [ochre.r, ochre.g, ochre.b]).flat(), 3));
  parts.push(cup);
  const geometry = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return geometry;
}
