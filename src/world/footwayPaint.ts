import { banks } from './trailRelief.ts';
import { paintShelves } from './clayShelves.ts';
import { seededRandom, terrainHeight } from './spatial.ts';
import { openingBankWeight } from './openingBanks.ts';
import * as THREE from 'three';

/** A painting of the exposed clay across the walk. Red describes the
 * warm uphill lip, green the dark torn underside and blue the narrow damp face.
 * The yaw of each group follows that bank's drainage. */
export const clayBounds = new THREE.Vector4(-48, -48, 96, 96);
const sweeps = [
  // x, z, direction, length, width, turn, water retained
  [-36.60, 30.98, -.63, 1.28, .41, .13, .08],
  [-37.76, 29.35, -.41, .82, .29, -.13, .12],
  [-38.04, 27.88, -.37, 1.64, .57, -.18, .16],
  [-39.54, 27.38, -.71, 1.47, .64, .12, .92],
  [-37.65, 26.07, -1.05, 1.36, .45, .21, .21],
  [-38.70, 24.85, -.49, 1.17, .34, -.23, .40],
  [-38.25, 23.03, -.71, .77, .22, .13, .12],
  [-39.11, 21.04, -.82, 1.64, .58, .17, .28],
  [-38.60, 19.83, -.35, 1.18, .37, -.24, .67],
  [-39.65, 17.53, .63, 1.53, .50, .16, .30],
  [-38.92, 16.35, .91, 1.06, .35, -.21, .83],
  [-38.15, 13.17, .51, 1.49, .54, .14, .18],
  [-37.44, 11.34, .88, .74, .25, .18, .38],
  [-35.83, 8.63, .45, 1.45, .43, -.23, .16],
] as const;

type Slip = readonly [number,number,number,number,number,number,number];

/** Wet slips are broad and short, left across the tread by water draining
 * downhill. A companion chip sometimes breaks away from the same bank.
 * Everything is located in world coordinates, independent of chapter mood. */
export function clayBeds(): Slip[] {
  const all: Slip[] = [...sweeps], random=seededRandom(239901);
  let next=0, lastGlint=-10;
  for (let i=1; i<banks.length-1; i++) {
    const bank=banks[i];
    if (bank.length<next || openingBankWeight(bank.x,bank.z)>.5) continue;
    const prev=banks[i-1], after=banks[i+1];
    const tangent=Math.atan2(after.z-prev.z,after.x-prev.x);
    const nx=-Math.sin(tangent), nz=Math.cos(tangent);
    const grade=terrainHeight(bank.x+nx,bank.z+nz)-terrainHeight(bank.x-nx,bank.z-nz);
    const side=random()<.72 ? (grade>0?-1:1) : (grade>0?1:-1);
    const width=side===1?bank.right:bank.left;
    const offset=side*width*(.15+.65*random());
    const x=bank.x+nx*offset,z=bank.z+nz*offset;
    const h=terrainHeight(x,z);
    const hollow=(terrainHeight(x+.8,z)+terrainHeight(x-.8,z)+terrainHeight(x,z+.8)+terrainHeight(x,z-.8))*.25-h;
    const fen=i>232 && i<436;
    const saturation=.16+4*hollow+(fen?.43:.13)-Math.abs(grade)+.69*(random()-.5);
    const exposed=bank.length-lastGlint>(fen?4.1:6.6);
    const water=THREE.MathUtils.clamp(saturation,0,exposed?1:.24);
    if (water>.30) lastGlint=bank.length;
    const angle=tangent+side*(.59+random()*.99);
    const scale=.63+random()*.70;
    all.push([x,z,angle,scale,.22+.41*random(),random()*.58-.29,water]);
    if (random()<.52) all.push([x+.29*Math.cos(tangent),z+.29*Math.sin(tangent),angle-.21,
        scale*(.35+.36*random()),.17+.17*random(),.19*side,water*.27]);
    next=bank.length+.93+random()*(fen?1.86:3.2);
  }
  // Water leaves short terraces where the turf banks break on either
  // side of the clearing. One silver runnel points back at the last lamp.
  all.push(
    [18.46,19.23,.79,1.14,.51,.14,.11],
    [14.26,21.66,1.42,1.25,.46,-.17,.07],
    [13.51,22.06,1.25,.70,.25,-.13,.04],
    [11.26,19.95,-.46,1.24,.40,.27,.13],
    [9.76,20.25,-.52,.70,.24,-.13,.21],
    [7.84,22.28,.49,1.46,.62,-.11,.09],
    [7.06,22.08,.16,.66,.26,.27,.13],
    [5.15,19.62,1.52,1.57,.59,-.24,.93],
    [4.78,19.42,1.13,.79,.31,.14,.48],
    [2.06,20.61,.15,.92,.34,.12,.14],
    [-.32,18.68,-.71,1.09,.51,-.23,.18],
    [-6.21,17.50,.76,1.52,.54,.22,.15],
  );
  return all;
}

export function footwayPaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  const pixels = canvas.width / clayBounds.z;
  c.setTransform(pixels, 0, 0, pixels, -clayBounds.x*pixels, -clayBounds.y*pixels);
  c.globalCompositeOperation = 'lighter';
  for (const [index, [x,z,angle,length,width,turn,water]] of clayBeds().entries()) {
    c.save();
    c.translate(x, z); c.rotate(angle); c.scale(length, width);
    // An exposed bed of silt feathers into the darker loam on the downhill
    // side. Its broken facets are partly buried in this same wash.
    const wash=c.createRadialGradient(-.13,.04,.02,0,0,.94);
    wash.addColorStop(0,'rgb(74,9,2)'); wash.addColorStop(.5,'rgb(39,5,1)'); wash.addColorStop(1,'#000');
    c.fillStyle=wash;
    c.beginPath();c.moveTo(-.94,.13);c.bezierCurveTo(-.49,-.11,-.52,-.79,-.17,-.67);
    c.quadraticCurveTo(.19,-.55,.59,-.91);c.lineTo(.93,-.66);
    c.quadraticCurveTo(.49,-.09,.42,.17);c.bezierCurveTo(.21,.39,-.27,.71,-.88,.48);c.closePath();c.fill();
    // Some banks expose a broad, wet inner plane. Other beds break into a
    // short shelf of compressed sediment with an offset fragment beside it.
    const pieces=water>.62?1:index%3===0?3:2;
    for (let lip=0; lip<pieces; lip++) {
      c.save();
      const lean=Math.sin(index*1.76+lip*4.82);
      c.translate(lip===0?0:(lip===1?-.39:.47),lip===0?0:lip===1?.38:-.28);
      c.rotate(lip===0?turn*.35:.15+.24*lean);
      c.scale(lip===0?1.14:.22+.14*(1+lean),lip===0?(water>.62?1.94:1.5):.47+.2*lean);
      const pigment = c.createLinearGradient(-.55,0,.53,0);
      pigment.addColorStop(0,'#000');
      pigment.addColorStop(.24,'rgb(78,6,2)');
      pigment.addColorStop(.65,'rgb(136,0,3)');
      pigment.addColorStop(1,'#000');
      c.fillStyle=pigment;
      c.beginPath(); c.moveTo(-.59,-.02);
      c.bezierCurveTo(-.28,turn-.36,.14,turn-.18,.52,-.25);
      c.quadraticCurveTo(.24,.06+turn,.06,.07);
      c.quadraticCurveTo(-.22,.23,-.59,-.02); c.fill();
      c.fillStyle='rgb(0,105,0)';
      c.beginPath(); c.moveTo(-.52,.025); c.quadraticCurveTo(-.18,.25,.07,.09);
      c.quadraticCurveTo(.29,turn+.02,.47,-.20);
      c.quadraticCurveTo(.22,turn+.12,.04,.17);
      c.quadraticCurveTo(-.23,.31,-.52,.025); c.fill();
      if (lip===0 && water>.30) {
        if(water>.66){
          // A shallow bed of rainwater. Split the reflection where silt
          // has slid in at the low side and keep a dark shelf behind it.
          const pool=c.createLinearGradient(-.37,-.16,.12,.18);
          pool.addColorStop(0,'rgb(0,32,0)');
          pool.addColorStop(.62,'rgb(0,29,40)');
          pool.addColorStop(1,'rgb(0,8,19)');
          c.fillStyle=pool;
          c.beginPath();c.moveTo(-.49,.09);
          c.lineTo(-.19,-.02);c.lineTo(-.24,-.083);
          c.bezierCurveTo(-.07,-.08,.02,.017,.37,-.066);
          c.quadraticCurveTo(.31,.072,.045,.112);
          c.lineTo(.105,.192);c.lineTo(-.14,.16);
          c.quadraticCurveTo(-.28,.225,-.49,.09);c.fill();
        }
        c.fillStyle='rgb(0,0,'+Math.round(245*water)+')';
        c.beginPath(); c.moveTo(-.42,.083); c.quadraticCurveTo(-.18,.224,.112,.064);
        c.lineTo(.027,.168);c.lineTo(-.083,.164);
        c.quadraticCurveTo(-.28,.27,-.42,.083); c.fill();
        if (water>.66) {
          c.beginPath();c.moveTo(-.24,.128);c.lineTo(-.15,.012);
          c.lineTo(.02,.035);c.lineTo(.094,.01);c.lineTo(-.004,.088);
          c.lineTo(.057,.102);c.lineTo(-.146,.159);c.closePath();c.fill();
          c.beginPath();c.moveTo(-.16,.253);c.lineTo(.053,.19);
          c.lineTo(-.02,.25); c.lineTo(-.078,.235);c.closePath();c.fill();
        }
      }
      c.restore();
    }
    c.restore();
  }
  paintShelves(c);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name='Painted slip and broken clay along the tread';
  texture.anisotropy=4;
  texture.flipY=false;
  return texture;
}
