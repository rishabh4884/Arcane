/** The rain cuts in from the exposed bank. A tongue of wet clay extends
 * from the raised shoulder and thins where the crossing is worn smooth.
 * Consecutive sections follow the crest, outer end first. */
type Section=readonly [x:number,z:number,spread:number];
type Bank=readonly (readonly Section[])[];
const lastFlower:Bank=[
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

// The earth falls west here. The rain leaves two narrow steps in
// the taller bank, then travels diagonally beneath the leaning oak.
const watchRoad:Bank=[
  [[-10.32,5.68,0],[-10.74,4.73,.23],[-10.95,4.45,.36],[-11.24,4.19,.18],[-11.42,3.70,0]],
  [[-13.39,3.70,0],[-13.07,3.46,.46],[-12.97,3.06,.59],[-12.58,2.71,.36],
    [-12.31,2.07,.17],[-12.15,1.83,0]],
  [[-9.76,.84,0],[-9.69,.08,.24],[-9.40,-.21,.39],[-9.34,-.62,.31],
    [-9.08,-.93,.65],[-8.97,-1.40,.43],[-8.76,-1.97,.24],[-8.43,-2.57,0]],
  [[-9.79,-.61,0],[-9.69,-.89,.13],[-9.50,-1.14,.24],[-9.49,-1.39,.19],[-9.12,-1.86,0]],
  [[-11.94,-.67,0],[-11.72,-1.29,.20],[-11.37,-1.82,.31],[-11.30,-2.12,.55],
    [-11.02,-2.39,.46],[-10.87,-2.79,.27],[-10.39,-3.04,0]],
  [[-11.17,-2.05,0],[-10.96,-2.21,.14],[-10.56,-2.27,.08],[-10.40,-2.48,0]],
  [[-8.98,-2.92,0],[-8.63,-3.12,.18],[-8.4,-3.45,.26],[-7.88,-3.74,.56],
    [-7.45,-4.13,.34],[-6.76,-4.27,.24],[-6.33,-4.63,0]],
  [[-7.26,-6.83,0],[-7.07,-7.14,.35],[-6.43,-7.12,.44],[-5.98,-7.40,.24],[-5.31,-7.41,0]],
  [[-10.49,-4.86,0],[-10.20,-4.74,.16],[-9.81,-4.53,.24],[-9.56,-4.32,.18],[-9.17,-4.19,0]],
  [[-10.27,-4.67,0],[-10.45,-4.19,.22],[-10.76,-4.08,.18],[-10.89,-3.67,0]],
];
// Round the weathered shoulders at the source. The narrow slips can
// still break sharply. Follow the same curve for paint, mesh and height.
function soften(row:readonly Section[]):Section[]{
  const curve:Section[]=[row[0]];
  for(let i=1;i<row.length;i++){
    const [x,z,w]=row[i-1], [u,v,r]=row[i];
    for(const t of [.24,.76])curve.push([x+t*(u-x),z+t*(v-z),w+t*(r-w)]);
  }
  curve.push(row[row.length-1]);
  return curve;
}
const watchBanks=watchRoad.map(soften);
const shelves=[...lastFlower,...watchBanks];

// Material at the very edge of the wash folds back on itself. The
// profile is shared by the shadow stroke and the low relief above it.
function across(row:readonly Section[],i:number,f:number) {
  const [x,z,w]=row[i];
  const [ax,az]=row[Math.max(0,i-1)], [bx,bz]=row[Math.min(row.length-1,i+1)];
  const eastBank=row[0][0]>-10 && row[0][1]<1 && row[0][1]>-4;
  const t=w*(row[row.length-1][1]>row[0][1]||eastBank?1:-1)*f/Math.hypot(bx-ax,bz-az);
  return [x+t*(bz-az),z-t*(bx-ax)] as const;
}

// Signed width, rise and value across a lip. The two outside margins
// sink through the earth on either side, including at a change of grade.
const profile=[[-.53,-.035,.41],[-.23,.019,.75],[-.09,.043,1.12],
  [.01,.041,.94],[.075,.008,.37],[.16,-.025,.22]] as const;
export function brokenClay(
  ground:(x:number,z:number)=>number,
  start:(x:number,z:number)=>void,
  section:(x:number,y:number,z:number,light:number,join:boolean,stride:number)=>void,
) {
  for(const row of shelves){
    start(row[0][0],row[0][1]);
    for(let i=0;i<row.length-1;i++){
      const [ax,az,aw]=row[i],[bx,bz,bw]=row[i+1];
      const steps=Math.ceil(Math.hypot(bx-ax,bz-az)/.09);
      for(let j=0;j<steps+(i===row.length-2?1:0);j++){
        const t=j/steps,w=aw+(bw-aw)*t;
        const chip=.46+.54*Math.sin(6.5*ax+3*az+t*(6.5*(bx-ax)+3*(bz-az)));
        for(let k=0;k<profile.length;k++){
          const [f,rise,light]=profile[k];
          const [x0,z0]=across(row,i,f),[x1,z1]=across(row,i+1,f);
          const x=x0+(x1-x0)*t,z=z0+(z1-z0)*t;
          const height=rise<0?rise:w*rise*(.74+.58*chip);
          section(x,ground(x,z)+height-.006,z,light*(.71+.29*chip),k>0 && (i>0||j>0),profile.length);
        }
      }
    }
  }
}

/** Carry the larger shelves into the same metre grid used for the feet,
 * shadows and visible soil. Their little breaks live in the clay painting. */
export function shelfRise(x:number,z:number) {
  let rise=0;
  if(z>10 ? x< -8||x>19||z<14||z>25 : x< -15||x> -4||z< -9||z>7)return rise;
  for(const row of z>10?lastFlower:watchBanks)for(let i=1;i<row.length;i++){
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
  [-12.57,2.97,-.94,.23,.032],[-12.67,3.13,-1.29,.29,.045],
  [-9.71,-.40,.64,.22,.035],[-9.56,-.75,1.05,.14,.023],
  [-9.51,-.95,1.26,.28,.046],[-9.43,-1.25,2.04,.19,.037],
  [-11.26,-1.91,.57,.25,.039],[-11.15,-2.04,.27,.19,.027],[-11.15,-2.52,1.09,.13,.017],
  [-8.32,-3.52,2.94,.23,.041],[-8.04,-3.73,2.53,.21,.031],[-7.95,-3.78,1.79,.29,.038],
  [-6.87,-6.92,.78,.21,.038],[-6.60,-6.96,1.56,.26,.027],
] as const;

/** The bright face rolls away from a narrow undercut. Shape both with
 * the same contour so the paint stays attached on the reverse walk. */
export function paintShelves(c:CanvasRenderingContext2D){
  for(const row of shelves){
    const [x,z]=row[0], [endX,endZ]=row[row.length-1];
    const band=(from:number,to:number,pigment:string|CanvasGradient)=>{
      c.fillStyle=pigment;
      c.beginPath();c.moveTo(x,z);
      for(let i=1;i<row.length;i++)c.lineTo(...across(row,i,from));
      for(let i=row.length-2;i>=0;i--)c.lineTo(...across(row,i,to));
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
