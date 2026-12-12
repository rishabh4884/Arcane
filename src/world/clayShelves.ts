/** The rain cuts in from the exposed bank. A tongue of wet clay extends
 * from the raised shoulder and thins where the crossing is worn smooth.
 * Consecutive sections follow the crest, outer end first. */
type Section=readonly [x:number,z:number,spread:number];
const shelves:readonly (readonly Section[])[]=[
  [[17.15,20.78,0],[16.66,20.61,.21],[16.11,20.53,.48],[15.83,20.42,.37],
    [15.38,20.43,.18],[14.9,20.34,0]],
  // The silver side of the old oak root, eroded in two steps.
  [[12.49,19.14,0],[12.02,19.68,.32],[11.47,20.04,.65],[11.03,20.16,.62],
    [10.89,20.27,.35],[10.42,20.32,.18],[9.83,20.67,0]],
  [[11.68,20.06,0],[11.26,20.47,.16],[11,20.49,.22],[10.59,20.79,0]],
  // A slip from the grassy side folded over the worn hollow.
  [[9.21,22.8,0],[8.75,22.49,.36],[8.27,22.38,.53],[7.83,22.06,.68],
    [7.52,22.01,.48],[7.43,21.92,.34],[6.92,21.84,.22],[6.05,21.33,0]],
  [[7.84,21.8,0],[7.71,21.62,.13],[7.39,21.54,.19],[7.28,21.46,.07],[7.05,21.46,0]],
  // Worn rim above the last small patch of reflected sky.
  [[6.68,19.29,0],[6.04,19.58,.23],[5.59,19.67,.54],[5.27,19.89,.28],
    [5.03,19.88,.17],[4.73,20.1,0]],
  [[3.35,20.2,0],[2.81,20.44,.10],[2.41,20.42,.22],[2.29,20.51,.38],
    [1.68,20.63,.25],[1.18,20.5,0]],
  [[1.64,18.37,0],[1.12,18.52,.27],[.49,18.55,.59],[-.04,18.81,.44],
    [-.39,18.81,.31],[-.92,18.97,.17],[-1.43,18.93,0]],
  [[-2.77,19.92,0],[-3.09,19.76,.13],[-3.29,19.81,.35],[-3.44,19.73,.24],[-4.13,19.68,0]],
  [[-5.25,16.03,0],[-5.75,16.19,.34],[-6.17,16.64,.57],[-6.24,16.93,.33],[-6.72,17.22,0]],
];

/** Carry the larger shelves into the same metre grid used for the feet,
 * shadows and visible soil. Their little breaks live in the clay painting. */
export function shelfRise(x:number,z:number) {
  let rise=0;
  if(x< -8||x>19||z<14||z>25)return rise;
  for(const row of shelves)for(let i=1;i<row.length;i++){
    const [ax,az,a]=row[i-1],[bx,bz,b]=row[i];
    const dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    const w=a+t*(b-a);
    if(w<.28)continue;
    const d=((x-ax-t*dx)**2+(z-az-t*dz)**2)/(w*1.65)**2;
    rise=Math.max(rise,.19*(w-.28)*Math.max(0,1-d)**2);
  }
  return rise;
}

// A few oak leaves have washed into the breaks, tip first. Keep the
// lifted tips distinct and the middle of the path almost bare.
export const caughtLeaves=[
  // stalk x, z, heading, length, lift
  [15.83,20.52,2.94,.19,.04],[15.78,20.58,2.49,.22,.028],
  [11.32,20.24,2.28,.26,.047],[11.49,20.19,2.78,.28,.036],
  [11.10,20.36,-2.83,.15,.032],[11.67,20.04,3.05,.16,.034],
  [8.61,22.21,-2.67,.16,.026],[8.27,22.13,-2.88,.22,.033],
  [8.06,22.26,-2.22,.29,.048],[7.94,21.96,-2.36,.21,.034],
  [7.67,21.71,3.01,.16,.029],[6.71,21.32,-2.66,.17,.024],
  [5.46,19.9,2.90,.21,.034],[5.49,19.96,2.35,.14,.021],
  [2.21,20.46,-2.94,.23,.024],[2.05,20.51,-2.4,.22,.033],
  [.55,18.72,2.84,.29,.049],[.36,18.76,-2.64,.15,.031],
  [-5.99,16.71,1.96,.22,.051],[-6.10,16.94,2.21,.25,.038],
] as const;

/** The bright face rolls away from a narrow undercut. Shape both with
 * the same contour so the paint stays attached on the reverse walk. */
export function paintShelves(c:CanvasRenderingContext2D){
  for(const row of shelves){
    const [x,z]=row[0], [endX,endZ]=row[row.length-1];
    const side=endZ>z?1:-1;
    const band=(from:number,to:number,pigment:string|CanvasGradient)=>{
      const p=(i:number,f:number)=>{
        const [u,v,w]=row[i];
        const [ax,az]=row[Math.max(0,i-1)], [bx,bz]=row[Math.min(row.length-1,i+1)];
        const t=w*side*f/Math.hypot(bx-ax,bz-az);
        return [u+t*(bz-az),v-t*(bx-ax)] as const;
      };
      c.fillStyle=pigment;
      c.beginPath();c.moveTo(x,z);
      for(let i=1;i<row.length;i++)c.lineTo(...p(i,from));
      for(let i=row.length-2;i>=0;i--)c.lineTo(...p(i,to));
      c.closePath();c.fill();
    };
    band(-1.29,-.12,'rgb(45,3,0)');
    band(-.72,.02,'rgb(51,2,0)');
    band(.04,.95,'rgb(0,37,1)');
    const shade=c.createLinearGradient(x,z,endX,endZ);
    shade.addColorStop(0,'#000');
    shade.addColorStop(.34,'rgb(0,83,1)');
    shade.addColorStop(.46,'rgb(0,54,1)');
    shade.addColorStop(.67,'rgb(0,12,0)');
    shade.addColorStop(.76,'rgb(0,46,0)');
    shade.addColorStop(1,'#000');
    band(.01,.48,shade);
    const rim=c.createLinearGradient(x,z,endX,endZ);
    rim.addColorStop(0,'#000');
    rim.addColorStop(.29,'rgb(148,0,0)');
    rim.addColorStop(.44,'rgb(65,0,0)');
    rim.addColorStop(.61,'#000');
    rim.addColorStop(.79,'rgb(123,0,0)');
    rim.addColorStop(1,'#000');
    band(-.28,.02,rim);
  }
  for(const [x,z,a,len] of caughtLeaves){
    c.save();
    c.translate(x,z);c.rotate(a);c.scale(len,len*.53);
    const contact=c.createRadialGradient(.46,0,.09,.46,0,.76);
    contact.addColorStop(0,'rgb(0,139,0)');
    contact.addColorStop(1,'#000');
    c.fillStyle=contact;
    c.fillRect(-.32,-.8,1.56,1.6);
    c.restore();
  }
}
