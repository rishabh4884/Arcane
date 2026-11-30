import * as THREE from 'three';
import { ellipsoid, lathe, tube, type Body, type V3 } from '../rig/Body.ts';
import { BodyProxy, drape } from '../rig/Cloth.ts';

/** The bell-ringer wears a storm hood over a separate, cord-bound bone mask. */
export function heraldVestments(b:Body):void {
  const head=['head'];
  const ivory='#dfd8c6', linen='#b5afa2', facing='#524b4b', bronze='#9c8155';
  // The raised front of the rim follows the brow. The two sides drop behind
  // the cheekbones and the back covers the nape when the head looks down.
  const profile=[[.023,4.29],[.128,4.28],[.209,4.16],[.26,4.02],[.284,3.88],[.303,3.72]] as const;
  const fold=(p:THREE.Vector3,a:number,u:number)=>{
    const front=Math.max(0,-Math.sin(a)), top=(1-u)**2;
    const pleat=1+.045*Math.sin(5*a+.8*u)+.034*Math.cos(3*a-u*1.5);
    p.x=p.x*pleat-.13*top;
    p.z=p.z*pleat-.195*top-.023;
    p.y+=u*u*(.272*front**1.8-.071*(1-front))+.048*top*Math.cos(a);
  };
  b.part(lathe(profile,{segments:36,closeTop:true,deform:fold}),
    {color:linen,shade:'#897f72',surface:'cloth',bones:head,relief:0});
  const edge:V3[]=[];
  for(let i=0;i<=36;i++){
    const a=i*Math.PI/18, p=new THREE.Vector3(.303*Math.cos(a),0,-.303*Math.sin(a));
    fold(p,a,1);edge.push([p.x,3.72+p.y,p.z]);
  }
  b.part(tube(edge,[.014],{radial:6,segments:46}),{color:facing,surface:'fabric',bones:head,relief:0});
  // Three suspended bells on each side sit on loops through the actual hem.
  for(const i of [1,5,12,17,21,32]){
    const [x,y,z]=edge[i], h=i%2?.09:.073;
    b.part(tube([[x,y+.004,z],[x,y-.028,z],[x,y-.043,z]],[.009,.008,.009],{radial:5,segments:4}),
      {color:facing,surface:'thread',bones:head,relief:0});
    b.part(lathe([[.01,0],[.024,-.014],[.029,-h*.67],[.039,-h]],{center:[x,y-.035,z],segments:12,closeTop:true}),
      {color:bronze,shade:'#61543f',surface:'metal',bones:head,relief:0});
  }
  // The mask extends beyond the cheek flaps. Its broad brow is cut back on the
  // underside, leaving two deep, tapered sockets and a narrow ridge between.
  b.part(ellipsoid([0,3.81,.164],[.206,.249,.151],{
    deform:(d,p)=>{p.x*=.71+.29*THREE.MathUtils.smoothstep(d.y,-.74,.19);if(d.z<0)p.z*=.68;}
  }),{color:ivory,shade:'#ada18d',surface:'bone',bones:head,relief:0});
  b.part(tube([[0,3.946,.259],[0,3.865,.302],[0,3.771,.341],[0,3.746,.331]],[.04,.037,.026,.007],{radial:9,segments:8}),
    {color:'#d7cbb5',shade:'#9b8775',surface:'bone',bones:head,relief:0});
  for(const s of [-1,1]){
    const ridge:V3[]=[[s*.017,3.878,.307],[s*.077,3.894,.301],[s*.137,3.918,.273],[s*.175,3.925,.238]];
    b.part(tube(ridge,[.012,.021,.016,.004],{radial:8,segments:8}),
      {color:'#ece2cd',shade:'#aa9a84',surface:'bone',bones:head,relief:0});
    const socket=ellipsoid([0,0,0],[.077,.031,.018]).rotateZ(.21*s).rotateY(.39*s).translate(.091*s,3.851,.292);
    b.part(socket,{color:'#302f35',surface:'dark',bones:head,relief:0});
    b.part(ellipsoid([s*.071,3.851,.314],[.016,.012,.007]),
      {color:'#c5d7cb',surface:'glow',glow:1,bones:['eyes'],relief:0});
    const cut:V3[]=[[s*.157,3.84,.255],[s*.134,3.81,.277],[s*.095,3.782,.294]];
    b.part(tube(cut,[.004,.009,.003],{radial:6,segments:6}),{color:'#918372',surface:'bone',bones:head,relief:0});
  }
  // A repair through the left temple holds an old split shut.
  b.part(tube([[-.155,3.94,.247],[-.134,3.93,.262],[-.119,3.94,.274],[-.102,3.92,.284]],
    [.003,.005,.005,.002],{radial:4,segments:7}),{color:'#796a5a',surface:'bone',bones:head,relief:0});

  const collar=new BodyProxy().ellipsoid([0,3.25,.015],[.394,.40,.274])
    .capsule([0,3.3,0],[0,3.62,.03],.212,.119);
  const cape=drape({cols:46,rows:16,closed:true,profile:[[.152,3.55],[.29,3.46],[.43,3.29],[.45,3.10]],
    center:[0,.018],depth:.84,collider:collar,folds:6,foldDepth:.022,stiffness:.6,steps:44,
    thickness:.013,color:'#a49c88',shade:'#726c63',surface:'fabric',bones:['neck','chest'],
    tatter:u=>.92+.074*Math.cos(u*2*Math.PI-.52),
    bands:[{where:(_,v)=>v>.81&&v<.9,color:'#c1ac80',surface:'thread'}]});
  b.draped(cape);
  const [x,y,z]=cape.at(0,.52);
  b.part(ellipsoid([x,y,z+.014],[.042,.053,.015]),{color:bronze,surface:'metal',bones:['chest','neck'],relief:0});
}

/** A lined, gathered sleeve leaves room for the forearm and the working fingers. */
export function heraldSleeves(b:Body):void {
  const bones=['shoulderL','elbowL','wristL'];
  b.pair(tube([[.24,3.35,.02],[.35,3.29,.03],[.459,2.91,.093],[.503,2.75,.12],
    [.5,2.68,.154],[.531,2.5,.228],[.548,2.342,.274]],[.119,.137,.113,.096,.103,.099,.082],
    {radial:12,segments:16,wobble:.08,capEnd:false}),
    {color:'#c8c0ae',shade:'#91877c',surface:'fabric',bones,relief:0});
  b.pair(tube([[.545,2.386,.266],[.548,2.343,.276],[.55,2.303,.289],[.55,2.29,.291]],
    [.084,.082,.074,.064],{radial:12,segments:7}),
    {color:'#7e7466',shade:'#655f56',surface:'cloth',bones:['elbowL','wristL'],relief:0});
  b.pair(tube([[.548,2.35,.275],[.55,2.328,.28]],[.084,.082],{radial:12,segments:3,capEnd:false,capStart:false}),
    {color:'#b29d7e',surface:'thread',bones:['elbowL','wristL'],relief:0});
}
