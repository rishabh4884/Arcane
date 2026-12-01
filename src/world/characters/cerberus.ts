import * as THREE from 'three';
import { Body, ellipsoid, tube, type V3 } from '../rig/Body.ts';
import type { Design } from '../rig/Character.ts';
import { Sculpt, type FormOptions } from '../rig/Sculpt.ts';

const pelt='#756066',shadow='#453740',cheek='#aa867a',nearBlack='#382f38';
const tawny='#936f65',ivory='#ead7ac';
const soot=new THREE.Color('#50434c'),russet=new THREE.Color('#a17963'),ash=new THREE.Color('#c2a58b');
const smooth=THREE.MathUtils.smoothstep;

const skins=(bones:string[],color=pelt,blend=.11):FormOptions=>({bones,color,shade:shadow,blend,surface:'fur'});

function strand(b:Body,bones:string[],points:V3[],radii:number[],color:string,flat=.38){
  b.part(tube(points,radii,{segments:7,radial:5,flatten:{axis:[0,0,1],amount:flat}}),
    {color,shade:shadow,surface:'fur',bones,relief:0});
}

/** A single clump of guard hair. Its arched outside ridge casts a turning plane,
 * while its thin back disappears into the coat. No separate strands at screen scale. */
function lock(b:Body,bones:string[],start:V3,bend:V3,tip:V3,width:number,depth:number,color:string){
  const p=(v:V3)=>new THREE.Vector3(...v),a=p(start),m=p(bend),z=p(tip);
  const along=z.clone().sub(a).normalize(),cross=new THREE.Vector3(0,0,1).cross(along);
  if(cross.lengthSq()<.001)cross.set(1,0,0);cross.normalize();
  const ridge=m.clone().addScaledVector(new THREE.Vector3(0,0,1),depth);
  const left=m.clone().addScaledVector(cross,width),right=m.clone().addScaledVector(cross,-width*.78);
  const back=m.clone().addScaledVector(new THREE.Vector3(0,0,1),-depth*.6);
  const geo=new THREE.BufferGeometry().setFromPoints([a,left,ridge,right,z,back]);
  const indices=[0,1,2,0,2,3,1,4,2,2,4,3,0,5,1,3,5,0,1,5,4,3,4,5];
  // Every face points away from the central ridge's interior.
  const points=[a,left,ridge,right,z,back],centre=m.clone(),normal=new THREE.Vector3(),edge=new THREE.Vector3();
  for(let i=0;i<indices.length;i+=3){
    const [u,v,w]=indices.slice(i,i+3).map(j=>points[j]);
    if(normal.subVectors(v,u).cross(edge.subVectors(w,u)).dot(edge.subVectors(u,centre))<0)
      [indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
  }
  geo.setIndex(indices);geo.computeVertexNormals();
  b.part(geo,{color,shade:'#4c3b43',surface:'fur',bones,relief:0});
}

// The three heads grow from one deep keel. Each has a different stop, bridge and ear carriage.
const heads=[
  {id:'Ash',x:-.80,y:2.43,z:.99,yaw:-.43,width:1.03,length:.98,ear:.28,coat:'#8b726c'},
  {id:'Coal',x:0,y:2.91,z:.92,yaw:0,width:.93,length:1.21,ear:.47,coat:'#806e76'},
  {id:'Cinder',x:.78,y:2.41,z:1.08,yaw:.43,width:.81,length:1.18,ear:.55,coat:'#937364'},
];

function head(b:Body,h:typeof heads[number]){
  const {id,yaw,width,length}=h,cs=Math.cos(yaw),sn=Math.sin(yaw);
  const at=(x:number,y:number,z:number):V3=>[h.x+x*width*cs+z*length*sn,h.y+y,h.z+z*length*cs-x*width*sn];
  const neck='neck'+id,skull='skull'+id,jaw='jaw'+id;
  b.bone(skull,neck,at(0,0,-.20),at(0,-.02,.72));
  b.bone(jaw,skull,at(0,-.125,.065),at(0,-.23,.83));
  const headClay=new Sculpt(), boneSkin=skins([skull],h.coat,.095);
  headClay.blob(at(0,.02,.02),[.34*width,.31,.43*length],boneSkin,[.08,yaw,0]);
  headClay.box(at(0,-.055,.45),[.20*width,.135,.34*length],.105,boneSkin,[.075,yaw,0]);
  for(const s of [-1,1]){
    headClay.blob(at(s*.235,-.045,.15),[.15*width,.215,.26],skins([skull],tawny,.075),[.11,yaw,s*.2]);
    headClay.cone(at(s*.16,.11,.24),at(s*.19,-.077,.69),.125,.082,skins([skull],h.coat,.06));
    headClay.carveBlob(at(s*.239,.077,.324),[.125,.077,.138],.024,[.09,yaw,s*.22]);
  }
  b.sculpted(headClay,.029,(p,color)=>{
    const dx=p.x-h.x,dz=p.z-h.z,x=(dx*cs-dz*sn)/width,z=(dx*sn+dz*cs)/length,y=p.y-h.y;
    const blaze=.050+.075*smooth(z,-.08,.46)+(id==='Cinder'?.045:0);
    const stripe=(1-smooth(Math.abs(x+.017*Math.sin(z*8)),blaze,blaze+.027))*smooth(y,.008,.074);
    color.lerp(ash,stripe*(id==='Coal'?.84:id==='Ash'?.49:.23));
    const mask=1-smooth(Math.abs(y+.12*z-.083),.033,.093);
    color.lerp(soot,smooth(Math.abs(x),.105,.21)*mask*.72);
    color.lerp(russet,smooth(z,.14,.36)*(1-smooth(z,.60,.7))*smooth(-y,.058,.143)*.79);
  });
  const patch=(joint:string,center:V3,r:V3,color:string,angle=yaw,tilt=0,glow=0)=>{
    const geo=ellipsoid([0,0,0],r,{widthSegments:9,heightSegments:6}).rotateZ(tilt).rotateY(angle).translate(...center);
    b.part(geo,{color,bones:[joint],surface:glow?'glow':'skin',rigid:true,relief:0,glow});
  };
  patch(skull,at(0,-.048,.79),[.185*width,.103,.116],nearBlack);
  for(const s of [-1,1]){
    patch(skull,at(s*.092,-.034,.874),[.046,.035,.017],'#17131d',yaw+s*.27);
    patch(skull,at(s*.225,.077,.329),[.103,.056,.10],'#302332',yaw,s*.27);
        patch(skull,at(s*.262,.078,.361),[.071,.030,.073],'#f4b967',yaw,s*.28,.89);
    patch(skull,at(s*.306,.080,.408),[.018,.023,.019],'#422e31',yaw,s*.20);
    strand(b,[skull],[at(s*.14,.17,.415),at(s*.266,.174,.289),at(s*.334,.082,.06)],[.055,.085,.008],cheek);
    strand(b,[skull],[at(s*.24,-.015,.60),at(s*.30,-.07,.283),at(s*.375,-.23,.03)],[.03,.062,.003],cheek);
    for(let j=0;j<2;j++){
      lock(b,[skull,neck],at(s*.24,.10-.12*j,.10),at(s*(.344+.015*j),-.021-.13*j,-.035),
        at(s*(.44+.04*j),-.29-.15*j,-.26),.10,.064,j?tawny:h.coat);
    }
    const ear='ear'+id+(s<0?'R':'L');
    const base=at(s*.221,.23,-.14);
    const tip=at(s*(id==='Ash'&&s<0?.53:.35),.24+h.ear,-.22-(s>0?.08:0));
    b.bone(ear,skull,base,tip);
    // Dog ears are folded pinnae. Cup the ear around its dark concha and turn one
    // bitten edge down on the broad head. The back and rim have real thickness.
    const outline=[[-.123,0],[-.138,.19],[-.090,.57],[.02,1],[.095,.62],[.15,.19],[.128,.015]];
    const shell:number[]=[],paint:number[]=[];
    const rim=outline.map(([u,v],i)=>{
      const q=id==='Ash'&&s<0&&i===3?.72:v;
      return at(s*(.221+.136*q+u),.205+h.ear*q,-.13-.15*q+.047*Math.abs(u)*5);
    });
    const cup=at(s*.245,.22+h.ear*.27,-.109),back=at(s*.25,.23+h.ear*.29,-.24);
    const tri=(a:V3,b:V3,c:V3,color:string)=>{
      shell.push(...a,...b,...c);const t=new THREE.Color(color);
      for(let k=0;k<3;k++)paint.push(t.r,t.g,t.b);
    };
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length,inner=(v:V3):V3=>[v[0]*.72+cup[0]*.28,v[1]*.72+cup[1]*.28,v[2]*.72+cup[2]*.28];
      const a=rim[i],c=rim[j],d=inner(a),e=inner(c);
      const sides:[V3,V3,V3,string][]=[[a,c,d,i<3?h.coat:nearBlack],[d,c,e,h.coat],[d,e,cup,i<3?'#935f59':'#65434c'],[c,a,back,h.coat]];
      for(const [v,w,x,color] of sides){if(s===1)tri(v,x,w,color);else tri(v,w,x,color);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(shell,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(paint,3));g.computeVertexNormals();
    b.part(g,{color:'#ffffff',surface:'fur',bones:[ear],rigid:true,relief:0});
  }
  // Lower lip, tongue and individual teeth all travel with their own jaw hinge.
  b.part(tube([at(0,-.147,.02),at(0,-.245,.32),at(0,-.239,.6),at(0,-.206,.762)],
    [.17*width,.171*width,.142*width,.09*width],{flatten:{axis:[0,1,0],amount:.60},radial:9,segments:13}),
    {color:h.coat,shade:nearBlack,surface:'fur',relief:0,rigid:true,bones:[jaw]});
  patch(jaw,at(0,-.175,.466),[.125*width,.035,.263*length],'#a45b62');
  for(const s of [-1,1]){
    for(const [j,z] of [.29,.43,.63].entries()){
      const top=at(s*(.162+(j===2?.006:0)),-.13,z);
      const tip=at(s*.155,-.13-(j===2?.181:.072),z-.042);
      b.part(tube([top,at(s*.165,-.17,z+.003),tip],[j===2?.047:.033,.032,.002],{radial:5,segments:4}),
        {color:ivory,shade:'#b69a80',bones:[skull],rigid:true,surface:'bone',relief:0});
    }
    b.part(tube([at(s*.13,-.215,.708),at(s*.134,-.17,.71),at(s*.13,-.13,.699)],[.036,.023,.002],{radial:5,segments:4}),
      {color:ivory,bones:[jaw],rigid:true,surface:'bone',relief:0});
  }
}

function build(b:Body){
  const clay=new Sculpt();
  b.bone('hips','root',[0,1.53,-.95],[0,1.78,-.46])
    .bone('spine','hips',[0,1.72,-.42],[0,1.9,.38]).bone('chest','spine',[0,1.87,.37],[0,2.27,.82]);
  clay.blob([0,1.58,-1.02],[.55,.49,.69],skins(['hips']),[-.11,0,0]);
  clay.blob([0,1.70,-.36],[.40,.39,.88],skins(['hips','spine'],pelt,.20),[-.12,0,0]);
  clay.blob([0,1.68,.35],[.515,.68,.93],skins(['spine','chest'],pelt,.23),[-.17,0,0]);
  clay.cone([0,1.04,.53],[0,1.84,.91],.145,.32,skins(['chest'],tawny,.26));
  for(const s of [-1,1]){
    const side=s>0?'L':'R', shoulder='shoulder'+side,elbow='elbow'+side,hand='hand'+side;
    const thigh='thigh'+side,knee='knee'+side,hock='hock'+side,foot='foot'+side;
    const arm:V3=[s*.49,1.73,.67],hinge:V3=[s*.52,1.02,.38],wrist:V3=[s*.53,.215,.66];
    const hip:V3=[s*.40,1.57,-1.01],stifle:V3=[s*.49,.98,-.71],ankle:V3=[s*.47,.46,-1.31],heel:V3=[s*.48,.16,-1.20];
    b.bone('blade'+side,'chest',[s*.43,2.10,.30],arm)
      .bone(shoulder,'blade'+side,arm,hinge).bone(elbow,shoulder,hinge,wrist).bone(hand,elbow,wrist,[s*.53,.09,.90])
      .bone(thigh,'hips',hip,stifle).bone(knee,thigh,stifle,ankle).bone(hock,knee,ankle,heel).bone(foot,hock,heel,[s*.48,.07,-1.01]);
    clay.cone([s*.43,2.10,.30],arm,.19,.26,skins(['chest','blade'+side,shoulder],tawny,.20));
    clay.cone([s*.14,1.17,.81],[s*.41,1.71,.76],.12,.205,skins(['chest','blade'+side],tawny,.14));
    clay.cone(arm,hinge,.225,.157,skins([shoulder,elbow]));
    clay.cone(hinge,wrist,.141,.088,skins([elbow,hand]));
    clay.blob([s*.41,1.49,-1.09],[.24,.41,.38],skins(['hips',thigh],pelt,.18));
    clay.cone(hip,stifle,.255,.179,skins([thigh,knee]));
    clay.cone(stifle,ankle,.167,.103,skins([knee,hock]));
    clay.cone(ankle,heel,.098,.079,skins([hock,foot]));
    for(const [joint,p] of [[hand,wrist],[foot,heel]] as const){
      const sole:V3=[p[0],.107,p[2]+.065];
      clay.blob(sole,[.154,.101,.192],skins([joint],pelt,.052));
      for(let toe=-1;toe<=1;toe++){
        const x=p[0]+toe*.080,z=p[2]+.194-Math.abs(toe)*.026;
        clay.blob([x,.08,z],[.067,.065,.104],skins([joint],tawny,.025));
        b.part(tube([[x,.086,z+.053],[x,.058,z+.109],[x+toe*.009,.026,z+.139]],[.027,.022,.002],{radial:4,segments:4}),
          {color:'#bb9b85',surface:'bone',bones:[joint],rigid:true,relief:0});
      }
    }
  }
  const tail:V3[]=[[0,1.74,-1.45],[.05,1.63,-1.82],[.11,1.31,-2.18],[.16,1.07,-2.52],[.25,1.16,-2.87]];
  for(let i=0;i<4;i++)b.bone('tail'+i,i?'tail'+(i-1):'hips',tail[i],tail[i+1]);
  clay.chain(tail,[.205,.216,.158,.119,.016],skins(['hips','tail0','tail1','tail2','tail3'],pelt,.10));
  for(const h of heads){
    const base:V3=[h.x*.44,1.99,.65],end:V3=[h.x,h.y,h.z-.16],neck='neck'+h.id;
    b.bone(neck,'chest',base,end);
    clay.cone(base,end,h.id==='Coal'?.39:.31,.245,skins(['chest',neck,'skull'+h.id],h.coat,.17));
    head(b,h);
    for(const s of [-1,1])for(let i=0;i<3;i++){
      const u=.76-i*.23,x=base[0]+(end[0]-base[0])*u,y=base[1]+(end[1]-base[1])*u;
      lock(b,[neck,'chest'],[x+s*.13,y+.11,.71],[x+s*.26,y-.09,.58-i*.05],
        [x+s*.39,y-.30,.32-i*.13],.15,.06,i%2?h.coat:tawny);
    }
  }
  for(const s of [-1,1]){
    lock(b,['chest','neckCoal'],[s*.19,2.41,1.05],[s*.21,2.05,1.19],[s*.08,1.78,1.15],.14,.075,'#997d71');
    lock(b,['chest','blade'+(s>0?'L':'R')],[s*.36,1.99,1.03],[s*.34,1.78,1.08],[s*.16,1.49,.99],.145,.049,'#83665f');
  }
  // One patch of ash rises from the sternum, parts at the two clavicles and returns
  // in short, broken stockings. The dark dorsal saddle runs uninterrupted into the tail.
  b.sculpted(clay,.044,(p,color)=>{
    const ax=Math.abs(p.x),jag=.025*Math.sin(13*p.y+2*p.z)+.017*Math.sin(p.z*8);
    const belly=1.53+.20*Math.cos((p.z+.29)*2.2)+.13*ax+jag;
    color.lerp(soot,smooth(p.y,belly+.29,belly+.48)*.69);
    const throatWidth=Math.max(.008,.075+.46*(p.y-1.08)+jag);
    const throat=(1-smooth(ax,throatWidth,throatWidth+.036))*smooth(p.z,.69,.95)*smooth(p.y,1.02,1.29);
    color.lerp(ash,.58*throat);
    const trim=(1-smooth(Math.abs(ax-throatWidth),.034,.09))*smooth(p.z,.66,.98);
    color.lerp(russet,trim*.61);
    const flank=smooth(ax,.28,.47)*(1-smooth(Math.abs(p.y-1.40-.17*Math.cos(p.z*2.2)),.11,.21));
    color.lerp(russet,.55*flank);
    color.lerp(russet,.65*(1-smooth(p.y,.38+jag,.52+jag))*smooth(ax,.28,.41));
    color.lerp(soot,.48*smooth(-p.z,1.85,2.6));
  });
}

export const CERBERUS:Design={
  kind:'cerberus',name:'The Hound Beneath the Wood',height:3.49,radius:1.07,turnRate:5,stride:3.4,pace:3,
  eye:'#ffc27a',eyeAngry:'#ff9357',edge:'#bb654c',mist:.10,build,
  animate({rig,t}){
    rig.rot('spine',.012*Math.sin(t*2.8)).scl('chest',.012*Math.sin(t*2.8),.009*Math.sin(t*2.8),0);
  },
};
