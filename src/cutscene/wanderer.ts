import * as THREE from 'three';
import { type Body,ellipsoid,lathe,tube,type V3 } from '../world/rig/Body.ts';
import { wandererRobes } from '../world/characters/wandererRobes.ts';
import { Sculpt } from '../world/rig/Sculpt.ts';

/** All story shots share this face, hand rig, and bone-mounted festival mask. */
export const MASK_SEAT=new THREE.Vector3(0,8.04,.68);
const skin='#c38b69',warm='#a06650',hair='#44362d',coat='#49634a',lining='#283e35';

function travellerFace(b:Body):void{
  const face=new Sculpt(), flesh={color:skin,shade:warm,surface:'skin' as const,bones:['head'],blend:.045};
  face.blob([0,8.16,.23],[.397,.516,.355],flesh);
  face.blob([0,7.95,.36],[.34,.39,.272],flesh);
  face.blob([0,7.69,.42],[.225,.166,.19],{...flesh,blend:.085});
  face.blob([0,7.81,.53],[.215,.151,.135],{...flesh,blend:.08});
  for(const s of [-1,1]){
    face.blob([s*.224,7.97,.495],[.145,.134,.131],{...flesh,blend:.083});
    face.blob([s*.381,8.0,.23],[.083,.142,.064],{...flesh,color:'#c08467',blend:.036},[.12,0,-s*.15]);
    face.carveBlob([s*.425,8.015,.27],[.041,.096,.040],.021);
    face.carveBlob([s*.148,8.09,.597],[.117,.069,.075],.022);
  }
  face.chain([[0,8.20,.56],[0,8.075,.632],[0,7.978,.705]], [.048,.051,.069],{...flesh,blend:.063});
  for(const s of [-1,1]){
    face.blob([s*.053,7.955,.652],[.063,.045,.060],{...flesh,blend:.031});
    face.carveBlob([s*.052,7.932,.692],[.027,.013,.029],.009);
  }
  b.sculpted(face,.013,(p,col)=>{
    const blush=Math.exp(-((Math.abs(p.x)-.235)**2/.013+(p.y-7.965)**2/.012+(p.z-.55)**2/.022));
    col.g*=1-.13*blush;col.b*=1-.10*blush;
  });
  const stroke=(pts:V3[],r:number[],color:string,bone='head')=>b.part(tube(pts,r,{radial:9,segments:18}),{color,bones:[bone],relief:0});
  for(const s of [-1,1]){
    const side=s<0?'R':'L',eye='eye'+side,brow='brow'+side;
    b.bone(eye,'head',[s*.153,8.087,.591]).bone(brow,'head',[s*.151,8.179,.572]);
    b.part(ellipsoid([s*.153,8.087,.586],[.094,.046,.054]),{color:'#d4c5a4',shade:'#ac9779',surface:'skin',bones:[eye],relief:0});
    b.part(ellipsoid([s*.151,8.086,.636],[.035,.035,.011]),{color:'#62543a',bones:[eye],relief:0});
    b.part(ellipsoid([s*.150,8.089,.645],[.017,.024,.006]),{color:'#2d2824',bones:[eye],relief:0});
    b.part(ellipsoid([s*.15-.009,8.100,.651],[.008,.009,.003]),{color:'#d9c6a4',bones:[eye],relief:0});
    stroke([[s*.061,8.083,.610],[s*.119,8.116,.632],[s*.177,8.119,.625],[s*.239,8.095,.591]],[.009,.014,.014,.006],'#744e3c',eye);
    stroke([[s*.065,8.168,.591],[s*.126,8.193,.586],[s*.198,8.199,.56],[s*.254,8.172,.527]],[.015,.028,.026,.005],hair,brow);
  }
  b.bone('smile','head',[0,7.785,.616]);
  stroke([[-.145,7.806,.618],[-.092,7.784,.657],[.004,7.776,.674],[.087,7.786,.656],[.148,7.811,.617]],[.004,.010,.012,.009,.003],'#845041','smile');
  stroke([[-.093,7.766,.650],[.018,7.752,.662],[.09,7.77,.65]],[.004,.014,.003],'#bd7c65','smile');
  const cap=ellipsoid([0,8.235,.205],[.425,.474,.381],{widthSegments:38,heightSegments:26,
    deform:(n,p)=>{
      const fringe=.17-.06*n.x+.06*Math.sin(3*n.x);
      const edge=THREE.MathUtils.lerp(-.79,fringe,THREE.MathUtils.smoothstep(n.z,-.22,.66));
      if(n.y<edge){p.y=.474*edge-.04*(edge-n.y);p.z*=.92;}
    }});
  b.part(cap,{color:hair,shade:'#352a28',bones:['head'],surface:'hair',relief:.06});
  for(const side of [-1,1]){
    const a=side;
    stroke([[a*.32,8.39,.41],[a*.365,8.27,.414],[a*.374,8.124,.335],[a*.367,8.006,.304]],[.067,.084,.055,.018],hair);
    stroke([[a*.29,8.59,.24],[a*.36,8.47,.21],[a*.402,8.30,.16],[a*.392,8.21,.13]],[.023,.037,.033,.006],'#685342');
  }
  stroke([[-.28,8.35,.46],[-.20,8.43,.50],[.06,8.44,.545],[.239,8.42,.495],[.33,8.36,.432]],[.034,.067,.060,.042,.008],'#514132');
}

function alderMask(b:Body):void{
  // Hollow the reverse so he can turn the piece in his palm. Keep wood across
  // the bridge and temple rim; the two almond openings go all the way through.
  const m=new Sculpt(),wood={color:'#ac9168',shade:'#6f573d',surface:'bark' as const,bones:['alderMask'],relief:0,blend:.035};
  m.blob([0,8.087,.48],[.45,.506,.31],wood);
  m.blob([0,7.85,.615],[.266,.40,.233],{...wood,blend:.1});
  m.chain([[0,8.23,.748],[0,8.05,.818],[0,7.918,.892]],[.081,.077,.052],wood);
  m.carveBlob([0,8.058,.311],[.435,.532,.423],.016);
  m.carveBlob([0,7.77,.46],[.242,.36,.31],.015);
  for(const side of [-1,1]){
    m.chain([[side*.038,8.208,.767],[side*.19,8.224,.747],[side*.34,8.26,.629]],
      [.029,.042,.018],{...wood,color:'#c7ac7f',blend:.032});
    m.carveBlob([side*.156,8.09,.71],[.118,.055,.215],.012,[0,side*.14,side*.13]);
    m.carveBlob([side*.315,7.893,.741],[.076,.133,.089],.025,[0,side*.30,side*-.33]);
    m.carveBlob([side*.041,7.909,.897],[.018,.023,.046],.005);
  }
  b.sculpted(m,.012,(p,col)=>{
    const grain=Math.exp(-Math.pow((Math.abs(p.x)-.19-.17*(p.y-8.04))/.033,2));
    col.multiplyScalar(1-.18*grain*THREE.MathUtils.smoothstep(.80-p.y+7.4,0,.33));
  });
  // The leather ties emerge from the pierced temples and curve behind the hair.
  for(const s of [-1,1]){
    b.part(tube([[s*.39,8.15,.55],[s*.414,8.175,.37],[s*.413,8.20,.16],[s*.345,8.225,-.046],[s*.18,8.24,-.146],[0,8.235,-.166]],
      [.023,.025,.024,.022,.020,.018],{radial:7}),{color:'#594331',shade:'#3b302a',bones:['alderMask'],relief:0});
  }
}

export function buildTraveller(b:Body):void{
  b.bone('hips','root',[0,4.08,.02]).bone('spine','hips',[0,5.23,.025])
    .bone('chest','spine',[0,6.48,.055]).bone('neck','chest',[0,7.32,.13])
    .bone('head','neck',[0,7.73,.24]).bone('alderMask','head',MASK_SEAT.toArray())
    .bone('cape1','chest',[0,5.6,-.45]).bone('cape2','cape1',[0,3.55,-.48]);
  const body=new Sculpt();
  const wool={color:'#806746',shade:'#54442f',surface:'fabric' as const,relief:0,bones:['spine','chest'],blend:.09};
  const leather={...wool,color:'#634633',shade:'#382e29'};
  const flesh={...wool,color:skin,shade:warm,surface:'skin' as const};
  body.chain([[0,7.07,.07],[0,7.39,.13],[0,7.75,.23]], [.35,.245,.215],{...flesh,bones:['chest','neck','head']});
  body.blob([0,6.42,.04],[.89,1.11,.5],wool);
  body.blob([0,5.12,.04],[.637,.94,.42],{...wool,bones:['spine','hips'],blend:.28});
  b.part(lathe([[.62,5.4],[.68,5.06],[.75,4.48],[.86,3.80]],{scaleZ:.71,segments:40,deform:(o,a,t)=>{o.multiplyScalar(1+.04*Math.sin(a*7)*t);o.y+=.06*Math.sin(a*2)*t;}}),
    {color:'#735f42',shade:'#514733',surface:'fabric',bones:['hips','spine'],relief:0});
  for(const side of [-1,1]){
    const s=side,S=s<0?'R':'L';
    const shoulder:V3=[s,7,.05],elbow:V3=[s*1.50,5.4,.40],wrist:V3=[s*1.62,3.80,.85],palm:V3=[s*1.64,3.57,.91];
    b.bone('shoulder'+S,'chest',shoulder).bone('elbow'+S,'shoulder'+S,elbow)
      .bone('wrist'+S,'elbow'+S,wrist).bone('hand'+S,'wrist'+S,palm)
      .bone('thigh'+S,'hips',[s*.343,4.1,.03]).bone('knee'+S,'thigh'+S,[s*.40,2.20,.105])
      .bone('ankle'+S,'knee'+S,[s*.41,.43,.007]).bone('toe'+S,'ankle'+S,[s*.41,.19,.36]);
    body.chain([[s*.46,7.02,.05],shoulder,[s*1.20,6.42,.18],elbow,[s*1.53,5.02,.50]],
      [.27,.315,.275,.235,.205],{...wool,color:'#75816a',shade:'#4c5849',bones:['chest','shoulder'+S,'elbow'+S]});
    body.chain([[s*1.53,5.10,.49],[s*1.56,4.72,.60],wrist,palm],[.191,.179,.111,.106],{...flesh,bones:['elbow'+S,'wrist'+S,'hand'+S]});
    body.blob(palm,[.091,.196,.152],{...flesh,bones:['hand'+S]});
    for(let i=0;i<5;i++){
      const thumb=i===4,reach=[.279,.31,.277,.215,.218][i],z=1.04-i*.078;
      const base:V3=thumb?[s*1.571,3.59,1.04]:[s*1.645,3.425,z];
      const mid:V3=thumb?[s*1.492,3.511,1.10]:[s*1.635,3.425-reach*.51,z+.013];
      const end:V3=thumb?[s*1.43,3.415,1.12]:[s*1.593,3.425-reach,z+.014];
      const kn='digit'+i+S,tip='tip'+i+S;
      b.bone(kn,'hand'+S,base,mid).bone(tip,kn,mid,end);
      body.chain([base,mid,end],[thumb?.055:.048,thumb?.053:.041,.031],{...flesh,bones:[kn,tip],blend:.016});
    }
    body.chain([[s*.34,4.18,.02],[s*.375,3.43,.018],[s*.40,2.20,.105],[s*.403,1.44,.04]],
      [.34,.31,.222,.212],{...wool,color:'#534e42',shade:'#393c34',bones:['hips','thigh'+S,'knee'+S]});
    body.chain([[s*.403,1.61,.046],[s*.414,1.13,.005],[s*.41,.42,.007],[s*.41,.25,.17]],
      [.224,.202,.153,.162],{...leather,bones:['knee'+S,'ankle'+S]});
    body.blob([s*.41,.191,.21],[.194,.19,.39],{...leather,bones:['ankle'+S,'toe'+S]});
    b.part(tube([[s*.403,1.63,.04],[s*.403,1.52,.04]],[.239,.249],{radial:18}),{...leather,bones:['knee'+S]});
  }
  b.sculpted(body,.031);
  wandererRobes(b,coat,lining,false);
  const fasteners={color:'#b29767',shade:'#74573d',bones:['chest'],surface:'metal' as const,relief:0};
  b.part(tube([[-.22,7.28,.35],[-.11,7.21,.422],[.055,7.23,.461],[.21,7.30,.37]],[.027,.022,.022,.026],{radial:9}),fasteners);
  b.part(ellipsoid([.21,7.29,.374],[.069,.066,.034]),fasteners);
  b.part(lathe([[.677,5.13],[.691,5.095],[.703,4.97],[.687,4.945]],{center:[0,0,.045],scaleZ:.72,segments:40}),{...leather,bones:['hips','spine']});
  // A linen seed bag and its strap are his only carried baggage.
  b.part(tube([[-.68,6.99,.315],[-.40,6.60,.519],[.04,5.96,.535],[.43,5.37,.427],[.65,5.06,.284]],
    [.067,.065,.064,.064,.059],{radial:10,flatten:{axis:[0,0,1],amount:.69}}),{...leather,bones:['chest','spine','hips']});
  b.part(ellipsoid([.636,4.81,.295],[.24,.30,.118],{deform:(n,p)=>{p.x*=1+.13*(1-n.y);p.y+=.025*n.x;}}),
    {color:'#967754',shade:'#68543e',surface:'fabric',bones:['hips'],relief:0});
  travellerFace(b);
  alderMask(b);
}
