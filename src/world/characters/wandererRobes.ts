import { lathe, tube, type Body, type V3 } from '../rig/Body.ts';
import { BodyProxy, drape, RadialHull, union, vAtHeight } from '../rig/Cloth.ts';
import { TAU } from '../rig/Rig.ts';

/** The same sewn garment follows the traveller through the entire story. */
export function wandererRobes(b: Body, cloth: string, lining: string, enchanted: boolean): void {
  const GOLD = enchanted ? '#b08a45' : '#9b875b', GOLD_DARK = enchanted ? '#5e4824' : '#645935';
  // ── The robes, cut and hung, not turned on a lathe. ──
  // The body beneath them, rough masses for the cloth to fall over.
  const torso = new BodyProxy()
    .capsule([0, 7.15, 0.15], [0, 7.8, 0.3], 0.25)
    .capsule([-1.0, 7.05, 0.02], [1.0, 7.05, 0.02], 0.3)
    .ellipsoid([0, 6.35, 0.1], [0.95, 0.95, 0.62])
    .ellipsoid([0, 6.3, 0.5], [0.62, 0.72, 0.5])
    .ellipsoid([0, 4.7, 0.05], [0.88, 1.15, 0.66]);
  for (const x of [1, -1]) torso.capsule([x * 0.48, 4.0, 0], [x * 0.58, 2.1, 0.2], 0.42, 0.36).capsule([x * 0.58, 2.1, 0.2], [x * 0.6, 0.2, 0.05], 0.34, 0.28);
  const legBones = (y: number) => [y > 5.2 ? 'spine' : 'hips', 'thighL', 'thighR', 'kneeL', 'kneeR', 'cape1'];
  // An under-skirt sewn at the waist, of a darker night, light drifting up through its weave.
  const skirtProfile = [[1.0, 5.6], [1.12, 4.4], [1.45, 2.6], [1.85, 0.9], [2.0, 0.1]] as const;
  const skirt = drape({
    cols: 64, rows: 46, closed: true, profile: skirtProfile, extra: 0.3, depth: 0.78, center: [0, 0.05],
    sew: (u, _v, p) => { const a = u * TAU; p.set(Math.sin(a) * 0.8, 5.55, 0.05 + Math.cos(a) * 0.6); },
    collider: torso, thickness: 0.03, folds: 9, foldDepth: 0.06, seed: 3, stiffness: 0.3, steps: 100,
    color: enchanted ? '#1a1524' : '#2a3a24', shade: enchanted ? '#0b0910' : '#121a10', surface: 'fabric', glow: enchanted ? 0.9 : 0,
    bones: legBones(5), bonesByHeight: [[3.2, ['hips', 'thighL', 'thighR', 'kneeL', 'kneeR']]],
  });
  b.draped(skirt);
  // The over-robe: sewn at the collar, cinched at the waist so the bodice blouses over the belt,
  // open in a V onto the caged heart and parting below; embroidered along every edge.
  const robeProfile = [[0.55, 7.55], [1.4, 7.1], [1.45, 6.3], [1.3, 5.6], [1.35, 4.4], [1.7, 2.6], [2.15, 0.9], [2.35, 0.1]] as const;
  const vWaist = vAtHeight(robeProfile, 0.45, 5.55);
  const ROWS = 64, waistRow = Math.round(vWaist * (ROWS - 1)) / (ROWS - 1);
  const robe = drape({
    cols: 100, rows: ROWS, arc: [0.42, TAU - 0.42], profile: robeProfile, extra: 0.45, depth: 0.8, center: [0, 0.05],
    pinned: (_u, v) => v === 0 || Math.abs(v - waistRow) < 1e-6,
    sew: (u, v, p) => {
      if (v === 0) { const a = 0.55 + (TAU - 1.1) * u; p.set(Math.sin(a) * 0.44, 7.38 + (1 - Math.cos(a)) * 0.05, 0.15 + Math.cos(a) * 0.38); }
      else { const a = 0.5 + (TAU - 1.0) * u; p.set(Math.sin(a) * 0.98, 5.55, 0.05 + Math.cos(a) * 0.74); }
    },
    collider: union(torso, new RadialHull(skirt.geometry, 0, 0.05, 0.78, 0.035)), thickness: 0.06,
    folds: 11, foldDepth: 0.07, seed: 11, stiffness: 0.35, steps: 110,
    color: cloth, shade: lining, surface: 'fabric', glow: enchanted ? 0.3 : 0,
    bands: [
      { where: (_u, v) => v > 0.925, color: GOLD, shade: GOLD_DARK, surface: 'thread', glow: enchanted ? 0.4 : 0.15 },
      { where: (u, v) => (u < 0.022 || u > 0.978) && v > 0.02, color: GOLD, shade: GOLD_DARK, surface: 'thread', glow: enchanted ? 0.4 : 0.15 },
    ],
    bones: ['neck', 'chest', 'spine'], bonesByHeight: [[6.2, ['chest', 'spine']], [5.2, legBones(5)], [3.0, ['hips', 'thighL', 'thighR', 'kneeL', 'kneeR', 'cape1']]],
  });
  b.draped(robe);
  // A rolled hem and edges give the cloth its thickness.
  const roll = (pts: V3[], r: number, color: string, surface: 'fabric' | 'thread', bones: string[]) =>
    b.part(tube(pts, pts.map(() => r), { radial: 6, segments: Math.max(8, pts.length * 2) }), { color, surface, glow: surface === 'thread' && enchanted ? 0.35 : 0, bones });
  roll(robe.hem, 0.035, GOLD, 'thread', ['hips', 'kneeL', 'kneeR', 'cape1']);
  roll(robe.left.slice(1), 0.03, GOLD, 'thread', ['chest', 'spine', 'hips', 'kneeL']);
  roll(robe.right.slice(1), 0.03, GOLD, 'thread', ['chest', 'spine', 'hips', 'kneeR']);
  roll(skirt.hem, 0.025, enchanted ? '#0b0910' : '#121a10', 'fabric', ['hips', 'kneeL', 'kneeR']);
  // A sash cinches the waist, closed by a clasp of old gold.
  b.part(lathe([[0.99, 5.69], [1.04, 5.63], [1.05, 5.55], [1.04, 5.47], [0.99, 5.41]], { center: [0, 0, 0.05], segments: 56, scaleZ: 0.755 }), { color: enchanted ? '#2a1a1c' : '#4a3020', shade: '#120a0b', surface: 'fabric', bones: ['spine', 'hips'] });
  // Bell sleeves, draped over the arms and the robe.
  const robeHull = new RadialHull(robe.geometry, 0, 0.05, 0.8, 0.03);
  for (const x of [1, -1]) {
    const S = x > 0 ? 'L' : 'R';
    const arm = new BodyProxy()
      .ellipsoid([x * 1.0, 7.05, 0.02], [0.36, 0.32, 0.36])
      .capsule([x * 1.0, 7.05, 0.05], [x * 1.5, 5.4, 0.4], 0.27, 0.25)
      .capsule([x * 1.5, 5.4, 0.4], [x * 1.62, 3.85, 0.85], 0.25, 0.2);
    // Before the cloth unravels, the faced cuffs hold their round opening.
    const cuffBones = [`elbow${S}`, `wrist${S}`];
    const sleeve = drape({
      cols: 40, rows: 36, closed: true, profile: [[0.55, 7.3], [0.66, 6.0], [0.76, 4.6], [0.88, 3.5]], center: [x * 1.42, 0.5],
      pinned: (_u,v) => v===0 || (!enchanted && v===1),
      sew: (u,v,p) => {
        const a=u*TAU;
        if(v===0)p.set(x*1.06+Math.sin(a)*.36,7.14+Math.sin(a)*x*.06,.04+Math.cos(a)*.36);
        else {
          const pleat=.40+.046*Math.cos(a*4+.48);
          p.set(x*1.62+Math.sin(a)*pleat,3.97+.12*Math.cos(a),.81+Math.cos(a)*pleat*.9);
        }
      },
      collider: union(arm, robeHull), thickness: 0.035, folds: 5, foldDepth: 0.06, seed: x > 0 ? 5 : 6, stiffness: 0.35, steps: 90,
      color: cloth, shade: lining, surface: 'fabric', glow: enchanted ? 0.3 : 0,
      bands: [{ where: (_u, v) => v > 0.86, color: GOLD, shade: GOLD_DARK, surface: 'thread', glow: enchanted ? 0.4 : 0.15 }],
      bones: [`shoulder${S}`, `elbow${S}`, `wrist${S}`],
      bonesByHeight: enchanted ? undefined : [[4.32,cuffBones]],
    });
    b.draped(sleeve);
    // Sew a closed gusset through the shoulder opening. The bodice stays on the torso while the
    // sleeve and its lining turn on the same pivot, including when both hands rise overhead.
    b.part(tube([[x*0.65,7.04,0.04],[x*1.03,7.08,0.05],[x*1.17,6.70,0.13]], [0.31,0.38,0.29], {radial:16}),
      {color:cloth,shade:lining,surface:'fabric',bones:['chest',`shoulder${S}`],relief:0});

    roll(sleeve.hem, 0.03, GOLD, 'thread', cuffBones);
    // A collar of dead feathers lies over each shoulder, following the cloth.
    for (let i = 0; i < 9; i++) {
      const u = 0.08 + i * 0.105, top = robe.at(x > 0 ? 0.5 - u * 0.5 : 0.5 + u * 0.5, 0.03), low = robe.at(x > 0 ? 0.5 - u * 0.5 : 0.5 + u * 0.5, 0.13), n = robe.normalAt(x > 0 ? 0.5 - u * 0.5 : 0.5 + u * 0.5, 0.08);
      const mid: V3 = [(top[0] + low[0]) / 2 + n[0] * 0.07, (top[1] + low[1]) / 2 + n[1] * 0.07, (top[2] + low[2]) / 2 + n[2] * 0.07];
      b.part(tube([[top[0] + n[0] * 0.03, top[1] + 0.02, top[2] + n[2] * 0.03], mid, [low[0] + n[0] * 0.05, low[1] - 0.12, low[2] + n[2] * 0.05]], [0.075, 0.06, 0.004], { radial: 6, flatten: { axis: [n[0], 0, n[2]], amount: 0.6 } }),
        { color: enchanted ? '#2d2834' : '#3f5a35', shade: enchanted ? '#5a5068' : '#7f9a5a', surface: 'fur', bones: ['chest', `shoulder${S}`] });
    }
  }
}
