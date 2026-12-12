import * as THREE from 'three';
import { lanternSites, type LanternSite } from './LanternGrove.ts';
import { terrainHeight } from './spatial.ts';
import { soilSurface } from './woodlandLayout.ts';

type Mask = { texture: THREE.DataTexture; span: number };
type Point = readonly [x:number,y:number,z:number];
type Ring = readonly [x:number,y:number,z:number,radius:number,pigment:string];
const tau = 2*Math.PI;
const {sin,cos} = Math;
const paint = (pigment:string) => new THREE.Color(pigment);

/** Join a sequence of closed contours. The last point of each contour
 * shares the first point's normal, including on the back of the lamp. */
class Brush {
  private xyz:number[]=[];
  private rgb:number[]=[];
  private indices:number[]=[];

  surface(rows:number,sides:number,draw:(row:number,a:number)=>[Point,THREE.Color]){
    for(let j=0;j<rows;j++){
      const start=this.xyz.length/3;
      for(let i=0;i<sides;i++){
        const [[x,y,z],c]=draw(j,i*tau/sides);
        this.xyz.push(x,y,z);
        this.rgb.push(c.r,c.g,c.b);
        if(!j)continue;
        const v=start+i,n=start+(i+1)%sides;
        this.indices.push(v-sides,v,n-sides,n-sides,v,n);
      }
    }
  }

  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
}

// The post is seated against the sculpted bank. The hook and wick keep
// the exact centres used by the shared cast, ground and fog lights.
function plant(site:LanternSite,wood:Brush,glass:Brush,mask:Mask){
  const {x,z,scale,index,arm,lampHeight}=site;
  const base=terrainHeight(x,z), foot=(u:number,v:number)=>
    (soilSurface(x+u*scale,z+v*scale)-base)/scale;
  const at=(u:number,h:number,v:number):Point=>[x+scale*u,base+scale*h,z+scale*v];
  const brass='#bd8d50', aged='#805339', iron='#473332', coal='#302729';
  const grain='#554037',hewn='#6d523f',cut='#ad825b';
  const twist=.23+.61*index;
  const lean=.065*cos(index*2.6);
  const y=foot(0,0);
  const turn=(rows:Ring[],sides=12,carve=0,split=false)=>{
    wood.surface(rows.length,sides,(j,a)=>{
      const [u,h,v,r,pigment]=rows[j],side=a+.1*h;
      const ridge=sin(3*side+twist)+.3*cos(5*side-h);
      // A weathered strip of sapwood follows the twist around the old knot.
      const stroke=split?THREE.MathUtils.smoothstep(h,.64,1.36)*(1-THREE.MathUtils.smoothstep(h,2.32,3.18)):0;
      const bank=stroke*THREE.MathUtils.smoothstep(cos(2*a+.77*h-.5*index),.73,.99);
      const crack=stroke*THREE.MathUtils.smoothstep(cos(2*a+.77*h-.5*index+.54),.82,.99);
      const rad=r*(1+.068*carve*ridge+.046*bank-.08*crack);
      const value=paint(pigment).multiplyScalar(1+carve*.32*ridge-.46*crack).lerp(paint(cut),bank*.49);
      return [at(u+rad*cos(a),h,v+rad*sin(a)),value];
    });
  };
  // The first axis of this local frame follows the sweep, the other two
  // are parallel transported around folds in a strap, branch or handle.
  const bow=(rows:Ring[],sides=7)=>{
    const spine=rows.map(([u,h,v])=>new THREE.Vector3(u,h,v));
    const frames=new THREE.CatmullRomCurve3(spine).computeFrenetFrames(rows.length-1,false);
    wood.surface(rows.length,sides,(j,a)=>{
      const p=spine[j].clone().addScaledVector(frames.normals[j],rows[j][3]*cos(a))
        .addScaledVector(frames.binormals[j],-rows[j][3]*sin(a));
      return [at(p.x,p.y,p.z),paint(rows[j][4])];
    });
  };
  // A dark wet heel gives way to a split hazel stake. Leave a single
  // bright face opposite the knot where the old side shoot was sawn off.
  turn([[0,y-.31,0,.182,coal],[0,y+.06,0,.175,'#45322b'],
    [.02,y+.43,.016,.143,grain],[.012,y+.68,.012,.131,hewn],[-.031,1.06,lean*.57,.12,grain],
    [-.065,1.36,lean,.113,grain],[-.043,1.56,lean,.102,hewn],
    [.012,2.09,.024,.11,grain],[.046,2.39,.018,.128,grain],[.095,2.53,0,.115,hewn],
    [.137,2.75,-.024,.105,hewn],
    [.17,3.23,-.04,.101,grain],[.11,3.78,-.016,.119,grain],
    [.102,4.04,0,.105,hewn],[.08,4.31,0,.082,grain],
    [-.034,4.55+lean,.02,.048,hewn],[-.034,4.56+lean,.02,.001,cut]],22,1,true);
  bow([[.095,2.39,.015,.079,grain],[.17,2.49,.062,.067,hewn],
    [.216,2.58,.079,.043,grain],[.22,2.588,.081,.038,cut],[.221,2.59,.081,.001,cut]],9);

  // Two slanting wedges and the shallow shoe disappear into the bank.
  // A pair of face lashings holds them to the post just above the soil.
  for(const side of [-1,1]){
    const u=.15*side, v=.26*side;
    bow([[u,foot(u,v)-.18,v,.106,coal],[u,foot(u,v)+.048,v,.094,'#49392e'],
      [.07*side,y+.29,.142*side,.066,hewn],[.055*side,y+.39,.104*side,.052,grain],
      [.01*side,y+.56,.069*side,.038,grain]],8);
  }
  turn([[0,y-.13,0,.28,coal],[0,y+.042,0,.264,'#302920'],
    [.01,y+.095,0,.248,'#574a34'],[.02,y+.18,0,.171,'#483a2d']],12,.9);
  for(const [h,r] of [[y+.41,.174],[y+.47,.164],[y+.521,.153],[3.86,.124],[3.929,.116]]){
    const u=h>3?.11:.02,v=h>3?-.016:.014;
    turn([[u,h-.037,v,r-.024,iron],[u,h-.02,v,r+.018,aged],
      [u,h+.011,v,r+.021,'#9b764f'],[u,h+.028,v,r-.016,iron]]);
  }

  // A tuck joins each group of windings. Dark cord disappears behind
  // the outer strand and the broad loop catches a narrower edge of light.
  for(const h of [y+.47,3.892]){
    const u=h>3?.11:.02, r=h>3?.145:.196;
    bow([[u+r-.04,h-.018,.016,.021,iron],[u+r+.011,h+.014,.042,.028,aged],
      [u+r-.012,h+.053,.068,.021,'#a47f52'],[u+r-.09,h+.063,.083,.017,iron]],7);
  }

  // A reused crook cradles the pod. The little cut-back thorn beyond
  // the notch stops its iron bail sliding off.
  bow([[.082,3.73,0,.066,grain],[.168,3.92,0,.112,grain],
    [.33,4.134,0,.091,hewn],[.56,4.253,.01,.071,grain],
    [.79,4.285,.01,.055,hewn],[arm,4.25,0,.046,grain],
    [arm+.185,4.303,-.014,.032,hewn],[arm+.28,4.426,-.03,.002,cut]],9);
  bow([[.084,3.53,-.01,.052,grain],[.24,3.825,.02,.047,hewn],
    [.4,4.013,.02,.035,grain],[.58,4.215,0,.022,cut]],7);
  // The through-pin is visible on both sides of the split crook.
  bow([[.136,3.98,-.136,.002,brass],[.136,3.98,-.121,.035,aged],
    [.136,3.98,-.093,.032,iron],[.136,3.98,.093,.032,iron],
    [.136,3.98,.121,.035,aged],[.136,3.98,.136,.002,brass]],8);
  // Interlocked loops, one over the crook and one cast onto the lid.
  for(const [h,rx,rz,ry] of [[4.163,0,.076,.16],[3.997,.076,0,.089]]){
    const radius=Math.max(rx,rz),u=rx/radius,v=rz/radius;
    wood.surface(17,6,(j,a)=>{
      const angle=j*tau/16;
      const r=radius+.016*cos(a);
      return [at(arm+u*r*cos(angle)-v*.016*sin(a), h+(ry+.016*cos(a))*sin(angle),
        v*r*cos(angle)+u*.016*sin(a)),paint(j<8?aged:brass)];
    });
  }

  const ribs=6, spin=.25+index*.33;
  // The pressed copper hood has the turned lip and drooping points
  // of a seed case. A little light returns under its rolled edge.
  const cap=(rows:[number,number,string][],relief:number)=>{
    wood.surface(rows.length,24,(j,a)=>{
      const [d,r,tone]=rows[j];
      const dart=.5+.5*cos(ribs*a);
      const radius=r*(1+.056*dart);
      return [at(arm+radius*cos(a+spin),lampHeight+d-relief*dart*r,radius*sin(a+spin)),
        paint(tone).multiplyScalar(.78+.47*dart)];
    });
  };
  cap([[.282,.021,iron],[.29,.293,aged],[.306,.343,brass],[.33,.348,iron],
    [.347,.309,aged],[.399,.243,aged],[.497,.143,'#705345'],[.556,.104,iron],
    [.573,.103,brass],[.59,.07,aged],[.65,.052,iron],[.658,.002,aged]],.13);
  cap([[-.623,.002,iron],[-.578,.056,brass],[-.52,.061,aged],[-.5,.096,iron],
    [-.467,.087,aged],[-.421,.187,iron],[-.36,.238,aged],[-.344,.251,brass],
    [-.307,.25,iron],[-.296,.209,aged],[-.286,.047,aged]],.078);

  // Pressed amber panes bow out between the stays. Light is held in a
  // small off-centre core, then falls into burnt sugar under the eaves.
  const panes:[number,number,string][]=[
    [-.353,.166,'#9b451c'],[-.268,.21,'#d58136'],[-.164,.245,'#f6b359'],
    [-.06,.265,'#ffda80'],[.085,.274,'#ffe3a3'],[.202,.268,'#e8a347'],
    [.265,.245,'#cf7129'],[.312,.229,'#904322'],
  ];
  glass.surface(panes.length,ribs*6,(j,a)=>{
    const [d,r,tone]=panes[j],edge=.5+.5*cos(ribs*a);
    const radius=r*(.951+.049*edge);
    const light=paint(tone).multiplyScalar((1-.28*edge)*(.92+.11*cos(a+spin)));
    return [at(arm+radius*cos(a+spin),lampHeight+d,radius*sin(a+spin)),light];
  });
  for(let j=0;j<ribs;j++){
    const a=spin+j*tau/ribs;
    const stay=(r:number,d:number,w:number,tone:string):Ring=>
      [arm+r*cos(a),lampHeight+d,r*sin(a),w,tone];
    bow([stay(.186,-.363,.032,aged),stay(.224,-.276,.021,iron),
      stay(.266,-.124,.014,coal),stay(.288,.081,.016,iron),
      stay(.277,.182,.019,aged),stay(.255,.306,.041,iron)],6);
  }

  const {data,width}=mask.texture.image;
  const unit=mask.span/width;
  const column=(n:number)=>Math.floor(n/unit+width*.5);
  for(let row=column(z-.63);row<=column(z+.63);row++){
    for(let col=column(x-.63);col<=column(x+.63);col++){
      if(col<0||row<0||col>=width||row>=width)continue;
      const d=Math.hypot((col+.5-width*.5)*unit-x,(row+.5-width*.5)*unit-z);
      const k=(row*width+col)*4+3;
      data[k]=Math.max(data[k],Math.round(255*(1-THREE.MathUtils.smoothstep(d,.18*scale,.62*scale))));
    }
  }
}

/** Six lamps, two draws. The set owns both materials and both geometries. */
export function trailLamps(propMaterial:THREE.Material,glowMaterial:THREE.Material,mask:Mask){
  const frames=new Brush(),panes=new Brush();
  for(const site of lanternSites())plant(site,frames,panes,mask);
  mask.texture.needsUpdate=true;
  const group=new THREE.Group();
  group.name='Hazel lanterns';
  const metal=new THREE.Mesh(frames.geometry(),propMaterial);
  const glass=new THREE.Mesh(panes.geometry(),glowMaterial);
  metal.name='Split hazel and folded copper';
  glass.name='Honeyglass';
  group.add(metal,glass);
  return group;
}
