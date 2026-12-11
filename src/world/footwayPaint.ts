import * as THREE from 'three';

/** A painting of the exposed clay in the first footway. Red describes the
 * warm uphill lip, green the dark torn underside and blue the narrow damp face.
 * The yaw of each group follows that bank's drainage. */
export const clayBounds = new THREE.Vector4(-45, 6, 16, 28);
const sweeps = [
  // x, z, direction, length, width, turn, water retained
  [-36.60, 30.98, -.63, 1.28, .41, .13, .08],
  [-37.76, 29.35, -.41, .82, .29, -.13, .35],
  [-38.04, 27.88, -.37, 1.64, .57, -.18, .16],
  [-37.65, 26.07, -1.05, 1.36, .45, .21, .91],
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

export function openingClayPaint() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 896;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  const pixels = canvas.width / clayBounds.z;
  c.setTransform(pixels, 0, 0, pixels, -clayBounds.x*pixels, -clayBounds.y*pixels);
  c.globalCompositeOperation = 'lighter';
  for (const [index, [x,z,angle,length,width,turn,water]] of sweeps.entries()) {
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
      if (lip===0 && water>.28) {
        c.fillStyle='rgb(0,0,'+Math.round(210*water)+')';
        c.beginPath(); c.moveTo(-.38,.12); c.quadraticCurveTo(-.21,.235,.035,.105);
        c.quadraticCurveTo(-.16,.295,-.38,.12); c.fill();
      }
      c.restore();
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name='Painted slip and broken clay at the oak banks';
  texture.flipY=false;
  return texture;
}
