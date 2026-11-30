import * as THREE from 'three';
import { ellipsoid, lathe, tube, type Body, type V3 } from '../rig/Body.ts';
import { BodyProxy, drape } from '../rig/Cloth.ts';

/** The original tall travelling cap. Its low brim and lining stay closed in every pose. */
export function heraldVestments(b:Body):void {
  const head=['head'],bronze='#9c8155';
  const capProfile=[[.02,4.55],[.08,4.4],[.14,4.15],[.22,3.95],[.27,3.78],[.24,3.62]] as const;
  b.part(lathe(capProfile,{segments:24,closeTop:true,center:[0,0,.04]}),
    {color:'#bdb6a8',shade:'#5e5a53',surface:'cloth',bones:head});
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    b.part(lathe([[.004,3.78],[.02,3.76],[.03,3.72],[.033,3.7]],
      {center:[Math.cos(a)*.27,0,.04+Math.sin(a)*.27],segments:8,closeTop:true}),
      {color:'#9a8a5c',surface:'metal',bones:head});
  }
  // The turned-under brim meets a recessed, opaque lining. A low camera
  // sees deep shadow behind the chin, even when the bell-ringer looks up.
  b.part(lathe([[.241,3.623],[.227,3.625],[.160,3.690],[.090,3.741],[.004,3.749]],
    {segments:28,center:[0,0,.04],closeBottom:true}),
    {color:'#15141a',shade:'#201f24',surface:'dark',bones:head,relief:0});
  // One continuous, tapered underside. Only its last plane clears the brim.
  // It comes forward as it narrows, catching a trace of reflected light at the tip.
  const chin=lathe([[.150,3.755],[.146,3.675],[.116,3.624],[.073,3.596],[.031,3.562],[.003,3.546]],
    {segments:30,scaleZ:.73,closeBottom:true,center:[0,0,.110],
      deform:(p,_a,u)=>{p.z+=.115*u; p.y+=.029*u*(1-Math.max(0,p.z-.115*u)/.11)*(1-u);}});
  const pos=chin.attributes.position,colors:number[]=[];
  pos.setXYZ(pos.count-1,0,3.546,.225);
  chin.computeVertexNormals();
  const umber=new THREE.Color('#201e23'),ash=new THREE.Color('#7e756c'),tone=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const depth=1-THREE.MathUtils.smoothstep(pos.getY(i),3.547,3.625);
    tone.copy(umber).lerp(ash,.7*depth*THREE.MathUtils.smoothstep(pos.getZ(i),.158,.226));
    colors.push(tone.r,tone.g,tone.b);
  }
  chin.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  b.part(chin,{color:'#262328',surface:'dark',bones:head,relief:0});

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
