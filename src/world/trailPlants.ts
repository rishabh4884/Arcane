import { plantedOnTurf, vergePoint, vergeLips } from './trailCut.ts';
import { fenWater, reedFans } from './fenWater.ts';
import { brokenClay, caughtLeaves } from './clayShelves.ts';
import { VALLEY_LIGHT_GLSL } from './render/ValleyLight.ts';
import { fungalShade, fungusVertices, plantFungus, type FungalSite } from './trailFungi.ts';
import { lastGrove } from './lastGrove.ts';
import { bentGrass, fernBank, fungalDrifts, sedgeDrifts, woodRushes } from './understoryDrifts.ts';
import { woodlandWindGLSL } from './render/woodlandWind.ts';
import * as THREE from 'three';
import { LEVELS } from '../game/campaign.ts';
import { trailFrame, cookingFire, flowerBank, yardRadius } from './journeyFrame.ts';
import { chapelVerge } from './chapelBank.ts';
import type { SwardBed } from './swardBed.ts';
import { soilPaint, soilSurface, treePlacements } from './woodlandLayout.ts';
import { INK } from './render/InkPaint.ts';
import { BANK_LIGHT_GLSL,CANOPY_LIGHT_GLSL,canopyLight } from './render/CanopyLight.ts';
import { LANTERN_GLSL,groveLamps,SPELL_LIGHTS } from './LanternLighting.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { forestLayout } from './forestSites.ts';
import { stoneBeds } from './render/StoneBank.ts';
import { PAINTED_WORLD } from './authored.ts';
import { seededRandom, terrainHeight } from './spatial.ts';
import { fracture, fractureMask } from './fx/fracture.ts';
import { wakeWind, wakeWindGLSL } from './fx/wakeWind.ts';

type Point = readonly [number,number,number];

/** Understory follows the banks of the walk, so looking back shows the plants just passed. */
export function trailPlants(time:{value:number},sward?:SwardBed) {
  const group=new THREE.Group();
  const ground=PAINTED_WORLD?soilSurface:terrainHeight;
  const material=new THREE.ShaderMaterial({vertexColors:true,side:THREE.DoubleSide,
    uniforms:{...INK,...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,uWakeWind:wakeWind,uFracture:fracture,
      time,uAir:FIGURE_LIGHT.uAir},
    vertexShader:`
      attribute float shootHeight;
      uniform float time;
      varying vec3 pigment,world,n;
      varying float blade;
      ${wakeWindGLSL}
      ${woodlandWindGLSL}
      void main(){
        vec2 field=position.xz;
        float phase=dot(field,vec2(.25,.19));
        float gust=woodlandWind(field,time-.14*clamp(shootHeight,0.,1.));
        float freeHeight=max(0.,shootHeight);
        float tip=freeHeight*freeHeight/(.31+freeHeight);
        float sway=gust*(1.15+.23*sin(time*2.12-phase*1.43-shootHeight*2.4))*tip;
        vec2 shove=rootShock(field);
        world=position+vec3(.155*sway,-.019*sway*sway,.09*sway);
        world.xz+=shove*freeHeight*.84;world.y-=length(shove)*freeHeight*.44;
        n=normalize(normal+vec3(.07*sway,0.,.04*sway));
        pigment=color;blade=shootHeight;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 pigment,world,n;varying float blade;
      uniform vec3 uFillDir,uMoonDir,uAir;uniform float time;
      ${LANTERN_GLSL}
      uniform float uDaylight;
      ${CANOPY_LIGHT_GLSL}
      ${BANK_LIGHT_GLSL}
      ${VALLEY_LIGHT_GLSL}
      ${fractureMask}
      void main(){
        if(insideFracture(world.xz))discard;
        vec3 normal=normalize(n);if(!gl_FrontFacing)normal=-normal;
        float openness=bankMoon(world+vec3(0.,.08,0.),time);
        float tip=blade<0. ? clamp(-blade-.02,0.,1.) : smoothstep(.03,.55,blade);
        float lit=smoothstep(-.08,.26,dot(normal,uFillDir));
        vec3 c=pigment*mix(vec3(.30,.34,.36),vec3(.74,.80,.71),.23+lit*.48+tip*.29);
        // The broad faces turn into cool shade. Only the last thin portion
        // transmits the moon when the player looks back through a blade.
        float backlight=max(0.,dot(normalize(world-cameraPosition),uMoonDir));
        float facing=dot(normal,uMoonDir);
        float catchLight=openness*(smoothstep(.18,.70,facing)
          +.29*backlight*tip*smoothstep(.18,.80,-facing));
        c*=mix(vec3(.46,.55,.67),vec3(1.14,1.18,1.07),openness);
        // Broadleaf and grass share the bank's dark value near their sheaths.
        // On the moonward side only the turning, exposed tip separates.
        if(blade>=0.){
          float exposed=smoothstep(.09,.43,blade)*smoothstep(.16,.85,openness);
          // Most of a stand reads as one deep green shape, with a bright
          // plane on the open side. Leave undercut sheaths against the bank.
          float sweep=.5+.5*sin(world.x*1.82+world.z*2.14+.76*sin(world.z*3.2));
          exposed*=smoothstep(.25,.83,sweep);
          c*=mix(vec3(.42,.40,.46),vec3(.81,.78,.80),exposed);
          float groundWash=1.-smoothstep(.025,.20,blade);
          c=mix(c,vec3(dot(c,vec3(.24,.55,.21)))*vec3(1.,.94,.95),groundWash*.61);
          // The sun reaches into the translucent upper half of a stand
          // on the way out of the wood. Keep its buried folds cool.
          c*=1.+uDaylight*(1.35+2.6*openness)*vec3(1.12,1.10,.69);
          catchLight*=.35+.65*exposed;
        }
        else{
          // Shelter the foot under the cap. Save the cool edge for gills
          // exposed through a real break in the crown.
          float neck=smoothstep(.05,.66,tip);
          c*=mix(vec3(.21,.24,.30),vec3(.66,.69,.72),neck);
          c*=mix(.55,1.,smoothstep(-.45,.24,normal.y));
          catchLight*=neck*.76;
        }
        c+=pigment*catchLight*tip*vec3(.23,.25,.32);
        c*=skyUnderBoughs(world,openness,1.-uDaylight);
        c+=pigment*(spellIllumination(world,normal)+vec3(1.55,.85,.27)*lanternIllumination(world,normal));
        float air=.85*(1.-exp(-max(length(world-cameraPosition)-7.,0.)/59.));
        gl_FragColor=vec4(valleyLight(mix(c,uAir,air),world,uAir,uDaylight),1.);
        #include <colorspace_fragment>
      }`});
  const patches=new Map<string,{vertices:number[],colors:number[],indices:number[],fungi:FungalSite[]}>();
  let vertices:number[]=[],colors:number[]=[],indices:number[]=[];
  const paint=new THREE.Color(), rng=seededRandom(834629);
  const earth=new THREE.Color(),bladePaint=new THREE.Color(),mixed=new THREE.Color();
  const basalColor=(x:number,z:number)=>PAINTED_WORLD?soilPaint(x,z,earth):earth.set('#383b2e');
  // A ribbon has two continuous turned faces and a narrow fold between them.
  // Returning its axis lets a pinna, oat or seed spike attach to the posed stem.
  const leaf=(x:number,y:number,z:number,angle:number,length:number,height:number,width:number,color:string,
    droop=.16,curl=.12,ruffle=0)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const axis=(t:number):Point=>{
      const travel=length*t*(.30+.70*t),side=length*curl*t*t*(1.55-.55*t);
      return [x+dx*travel-dz*side,y+height*t*(1.60-.60*t-droop*t*t),z+dz*travel+dx*side];
    };
    const sections=ruffle?8:length+height>.36?5:3;
    const rooted=y-ground(x,z)<.045;
    basalColor(x,z);bladePaint.set(color);
    for(let side=0;side<2;side++){
      const first=vertices.length/3;
      for(let j=0;j<=sections;j++){
        const t=j/sections,[cx,cy,cz]=axis(t);
        const sweep=angle+curl*(.16+t*1.52);
        const w=width*(.34+.66*Math.sin(Math.PI*t*.96)**.64)*(1-t**2.4);
        const bank=side===0?-1:1,roll=.41+.25*bank*Math.sin(angle+1.24*t)+ruffle*Math.sin(t*13+bank);
        const px=cx-bank*Math.sin(sweep)*w,pz=cz+bank*Math.cos(sweep)*w;
        mixed.copy(bladePaint);
        if(rooted)mixed.lerp(earth,.85*(1-THREE.MathUtils.smoothstep(t,.16,.78)));
        mixed.multiplyScalar((.68+.28*t)*(side===0?.88:1));
        const edge=vertices.length/3;
        if(j===sections){
          vertices.push(cx,cy,cz);colors.push(mixed.r,mixed.g,mixed.b);
          if(side===0)indices.push(edge-2,edge,edge-1);else indices.push(edge-1,edge,edge-2);
        }else{
          vertices.push(px,cy-w*roll,pz,cx,cy,cz);
          colors.push(mixed.r*.94,mixed.g*.94,mixed.b*.94,mixed.r,mixed.g,mixed.b);
          if(edge>first){
            if(side===0)indices.push(edge-2,edge,edge-1,edge-1,edge,edge+1);
            else indices.push(edge-1,edge,edge-2,edge+1,edge,edge-1);
          }
        }
      }
    }
    return axis;
  };
  // A wetland spike is rounded in section. Its neck enters the supporting culm.
  const seedSpike=(at:(t:number)=>Point,width:number,pigment:string)=>{
    const first=vertices.length/3,sides=7;
    for(let j=0;j<=5;j++){
      const t=j/5,[x,y,z]=at(t),radius=width*[.27,.84,1,.97,.78,.11][j];
      for(let k=0;k<sides;k++){
        const a=k*2*Math.PI/sides;
        vertices.push(x+Math.cos(a)*radius,y,z+Math.sin(a)*radius);
        paint.set(pigment).multiplyScalar(.56+.30*t+.12*Math.cos(a+.5));
        colors.push(paint.r,paint.g,paint.b);
        if(j){const p=first+j*sides+k,n=first+j*sides+(k+1)%sides;indices.push(p-sides,p,n-sides,n-sides,p,n);}
      }
    }
  };
  // A leaf caught against wood lifts at one margin. Its underside stays
  // against the hillside, including where the terrain crosses a metre cell.
  const fallenLeaf=(x:number,z:number,turn:number,span:number,width:number,lift:number,color:string)=>{
    const dx=Math.cos(turn),dz=Math.sin(turn);
    const first=vertices.length/3,tilt=.62*Math.sin(x*5.41-z*2.6);
    // A curled lengthwise crease carries a smaller, warmer plane. Leave
    // one ear chipped and turn the other under as it meets the ground.
    const lobes=[[0,.025],[.18,.15],[.32,.83],[.48,.98],[.63,.75],[.74,.83],[.89,.38],[1,.014]];
    for(const [t,w] of lobes){
      const row=vertices.length/3;
      for(const side of [-1,0,1]){
        const cross=w*side*(1-.31*side*Math.sin(6*t+turn));
        const bow=tilt*t*t+cross;
        const px=x+dx*t*span-dz*bow*width,pz=z+dz*t*span+dx*bow*width;
        const curl=(.53+tilt*side*.61)*Math.abs(cross)+.79*t**5;
        vertices.push(px,ground(px,pz)+.004+curl*lift,pz);
        paint.set(color).multiplyScalar((side===0?.56:side===1?1.06:.74)*(.61+.38*t));
        colors.push(paint.r,paint.g,paint.b);
      }
      if(row!==first)for(let i=row;i<row+2;i++)indices.push(i-3,i-2,i,i,i-2,i+1);
    }
  };
  const ledges=PAINTED_WORLD?stoneBeds(forestLayout()):[];
  function setPatch(x:number,z:number){
    const key=Math.floor(x/16)+','+Math.floor(z/16);
    let patch=patches.get(key);
    if(!patch){patch={vertices:[],colors:[],indices:[],fungi:[]};patches.set(key,patch);}
    vertices=patch.vertices;colors=patch.colors;indices=patch.indices;
    return patch;
  }
  for(let i=0;i<950;i++){
    const p=(i+rng()*.8)/950, level=LEVELS[Math.round(p*(LEVELS.length-1))];
    if(level.chapter>2)break;
    const frame=trailFrame(p), side=rng()<.5?-1:1;
    const bank=(1.6+Math.pow(rng(),1.5)*4.8)*side;
    let x=frame.x+Math.cos(frame.heading)*bank,z=frame.z+Math.sin(frame.heading)*bank;
    const verge=chapelVerge(x,z);
    if(verge){x=verge.x;z=verge.z;}
    const radius=yardRadius(x,z);
    if(radius<1.18){
      // Cold, sheltered banks collect the growth pushed out of the gathering space.
      const dx=x-cookingFire.x,dz=z-cookingFire.z, bearing=Math.atan2(dz,dx);
      const bankAngle=bearing+.27*Math.sin(bearing*4);
      x=cookingFire.x+Math.cos(bankAngle)*(4.85+.45*Math.sin(i));
      z=cookingFire.z+Math.sin(bankAngle)*(4.63+.44*Math.cos(i));
    }
    // Push the stand to the edge. Preserve the seed sequence downstream.
    for(const bed of ledges){
      const dx=x-bed.x,dz=z-bed.z, reach=bed.scale*.90+.29;
      if(Math.abs(dx)>reach||Math.abs(dz)>reach)continue;
      const d=Math.hypot(dx,dz);
      if(d>=reach)continue;
      const angle=Math.atan2(dz,dx);
      x=bed.x+reach*Math.cos(angle);
      z=bed.z+reach*Math.sin(angle);
    }
    const y=ground(x,z)-.013;
    setPatch(x,z);
    const opening=p<2.6/(LEVELS.length-1);
    const turn=rng()*Math.PI*2,scale=(.46+rng()*.67)*(.73+.27*Math.min(1,Math.abs(bank)/3.5));
    if(level.chapter===1||level.chapter===2){
      const tufts=2+Math.floor(rng()*4);
      const verge=THREE.MathUtils.smoothstep(Math.abs(bank),1.6,3.9);
      for(let tuft=0;tuft<tufts;tuft++){
        const u=turn+tuft*2.4,len=.12+rng()*.65;
        // Rhizomes spread along the bank. The lowest leaves are swept along the tread.
        const flow=frame.heading+.48*Math.sin(x*.31+z*.17);
        const sx=x+Math.sin(flow)*Math.cos(u)*len*1.65+Math.cos(flow)*Math.sin(u)*len*.43;
        const sz=z-Math.cos(flow)*Math.cos(u)*len*1.65+Math.sin(flow)*Math.sin(u)*len*.43;
        const h=(.14+rng()*.29)*scale,young=rng()<.4;
        const pigment=opening?(young?'#606748':'#485440'):level.chapter===2?(young?'#67715a':'#48574a'):(young?'#6c754f':'#526244');
        sward?.plant(sx,sz,flow-Math.PI*.5,.42+h*1.65,.27+h*.64);
        for(let j=0;j<7;j++){
          const fan=(j-3)*.63+rng()*.38,azimuth=u+fan;
          const a=azimuth+.42*Math.sin(flow-azimuth),rx=sx+.054*Math.cos(a),rz=sz+.054*Math.sin(a);
          const reach=h*(.53+rng()*1.06)*(1.46-.35*verge);
          const rise=h*(.65+rng()*.91)*(.60+.48*verge);
          const w=.014+rng()*.021;
          if(opening || level.chapter===2 || i%4===0){
            // These fans grew along a wet shelf, with long swept leaves leaning
            // over the bare tread. A short, upturned blade sets off the long arc.
            const posture=Math.sin(tuft*3.27+j*2.18+turn);
            if((tuft+j)%4===2)continue;
            const lay=flow-Math.PI*.5+.38*Math.cos(turn+tuft)+(opening?0:.59*Math.sin(x*.68+z*.5));
            const arc=lay+fan*.62+posture*.16;
            const spread=posture>.50?.66:1.28;
            leaf(rx,ground(rx,rz)-.024,rz,arc,reach*spread,rise*(1.60-.60*spread),
              w*1.42,pigment,.29+.17*Math.abs(fan),.25*posture);
          }else leaf(rx,ground(rx,rz)-.015,rz,a,reach,rise,w,pigment,.25+.20*Math.abs(fan),.21*Math.sin(azimuth+turn));
        }
      }
    }
    if(level.chapter===1){
      for(let j=0;j<(i%3===0?4:2);j++){
        const a=turn+j*1.61,span=scale*(.53+rng()*.54);
        // The footworn bends have low sedges at the lip and larger fern fans
        // gathered in sheltered pockets farther up the bank.
        if(opening&&Math.abs(bank)<3.1)continue;
        const stem=leaf(x,y,z,a,span,.48*scale,.013,'#6b7150',.42,.16*Math.sin(a));
        for(let k=1;k<=5;k++){
          const u=k/6.6,[px,py,pz]=stem(u),rib=Math.sin(Math.PI*(.14+.83*u))*span*.28;
          for(const sign of [-1,1])
            leaf(px,py,pz,a+sign*(1.19-.39*u),rib,.105*scale*(1-u*.45),rib*.148,'#586b49',.41,sign*.22);
        }
      }
    }else if(level.chapter===2){
      // Reeds only go to seed on the high side of the wet shelf. Elsewhere
      // the flood lays a low mat in one direction, with one or two upturns.
      const flow=frame.heading-Math.PI*.5+.36*Math.sin(x*.66-z*.32);
      const stand=THREE.MathUtils.smoothstep(Math.sin(x*.64+z*.41)+Math.cos(x*.25-z*.86),-.35,1.22);
      const tall=stand>.48 && Math.abs(bank)>1.92;
      sward?.plant(x,z,flow,.69*scale+.43,.42*scale+.22);
      for(let j=0;j<8;j++){
        const fan=(j-3.5)*.47;
        const h=scale*(.64+rng()*.94);
        const spread=rng()*.36-.18;
        const rx=x+spread*Math.cos(flow),rz=z+spread*Math.sin(flow)+rng()*.16;
        const ry=ground(rx,rz)-.018,reach=.23+rng()*.36;
        if(tall && (j===3 || (j===5 && i%3===0))){
          const stalk=leaf(rx,ry,rz,flow+fan,reach*.42,h,.014,'#696d4c',.05,.12);
          seedSpike(t=>stalk(.67+.29*t),.031*scale,'#806149');
        }else{
          const a=flow+fan+.36*Math.cos(turn+fan);
          const high=.34+.41*stand-.085*Math.abs(fan);
          leaf(rx,ry,rz,a,reach*(1.22+.31*Math.sin(j)),h*high,.029+scale*.02,
            j%3?'#465746':'#636f51',.35+.13*Math.abs(fan),.21*Math.sin(a));
        }
      }
    }
  }

  if(PAINTED_WORLD)for(const {x,z,height,lean} of reedFans){
    setPatch(x,z);
    const y=ground(x,z)-.025;
    for(let j=-3;j<=3;j++){
      const a=lean+j*.79;
      if(j===0 && height>.63){
        const stalk=leaf(x,y,z,a,.19,height*1.44,.014,'#78764d',.02,.17);
        seedSpike(t=>stalk(.78+.2*t),.033,'#a77442');
      }else leaf(x,y,z,a,height*(.55+.28*Math.cos(a)),height*(.98+.31*Math.sin(4*a)),
        .038,j%2?'#6b7852':'#64765a',.12+.12*Math.abs(j),.24*Math.sin(a));
    }
  }

  // Each seam has one mature pocket, a folded herb at one end and a loose
  // drift of mould against the stems. Other stretches can recede into shadow.
  const mouldRandom=seededRandom(47332);
  for(const {plants,angle} of fungalDrifts(ground)){
    const {x,z,height}=plants[0];
    for(const plant of plants){
      setPatch(plant.x,plant.z).fungi.push(plant);
      sward?.plant(plant.x,plant.z,angle,.19+plant.width*1.42,.13+plant.width*1.24);
    }
    setPatch(x,z);
    const cs=Math.cos(angle),sn=Math.sin(angle);
    for(let j=0;j<plants.length+6;j++){
      const u=(mouldRandom()-.5)*height*10,v=(mouldRandom()-.6)*height*4.8;
      const px=x+u*cs-v*sn,pz=z+u*sn+v*cs;
      const length=.086+.151*mouldRandom();
      fallenLeaf(px,pz,angle+2.7*mouldRandom(),length,length*.26,.024+.03*mouldRandom(),
        j%3===0?'#80573f':j%3===1?'#68513c':'#745237');
    }
    const fx=x+sn*height*1.69,fz=z-cs*height*1.69;
    for(let j=0;j<6;j++){
      const a=angle-.12-.47*j+.33*mouldRandom();
      const rx=fx+.042*Math.cos(a),rz=fz+.042*Math.sin(a);
      const spread=height*(.73+mouldRandom());
      leaf(rx,ground(rx,rz)-.013,rz,a,spread,height*(.54+.51*mouldRandom()),
        .22*height,j===1?'#677652':'#415345',.34,.24*Math.sin(a),.23);
    }
  }

  // A whole stand shares the direction of the last gale. Fresh low leaves
  // bend out from the protected side. Only the old culms keep their husks.
  const windSeed=seededRandom(12331);
  for(const {x,z,height:h,angle,ears} of sedgeDrifts()){
    setPatch(x,z);
    sward?.plant(x,z,angle,.31+1.37*h,.16+.74*h);
    const pigment=windSeed()<.48?'#686847':'#576044';
    for(let j=0;j<7;j++){
      const fan=(j-3)*.51+.39*windSeed(),a=angle+fan;
      const rx=x+.049*Math.cos(a),rz=z+.049*Math.sin(a);
      const low=.34+.46*Math.abs(Math.sin(fan*.81));
      const length=h*(low+.84*windSeed());
      const rise=h*(1.58-low)*(.59+.55*windSeed());
      leaf(rx,ground(rx,rz)-.024,rz,a,length,rise,.017+.048*h,
        j===1?'#817352':pigment,.2+.50*low,.24*Math.sin(fan));
    }
    if(ears){
      const lean=angle+.36*windSeed(),a=Math.cos(lean),b=Math.sin(lean);
      const stalk=leaf(x,ground(x,z)-.016,z,lean,h*.69,h*1.36,.012,'#807255',.14,.19);
      for(let j=0;j<5;j++){
        const u=.65+j*.068,[px,py,pz]=stalk(u);
        const side=j%2?1:-1;
        const finish=1-j*.112;
        const reach=.149*finish*h;
        seedSpike(t=>[px+t*reach*(a-side*b*.71),py+t*reach*(1.14-.26*t),pz+t*reach*(b+side*a*.71)],
          .026*finish*h,'#a28d61');
      }
    }
  }
  // The high meadow has been combed flat in the direction of the wind.
  // The oat hulls hang in pairs along a stem, each below its own joint.
  const hay=seededRandom(7165);
  for(const {x,z,height:h,angle,ears} of bentGrass()){
    setPatch(x,z);
    const y=ground(x,z)-.015,cs=Math.cos(angle),sn=Math.sin(angle);
    sward?.plant(x+.22*cs,z+.22*sn,angle,h*2.65+.22,h+.12);
    const lay=hay(),straw=hay()>.76;
    for(let j=-2;j<3;j++){
      const slope=angle+(.29+.29*lay)*j+.24*hay(),length=h*(1.08+.39*lay+.97*hay());
      leaf(x,y,z,slope,length,h*(1.72-.32*Math.abs(j)-.48*lay),.018+h*.074,
        j===0&&straw?'#a0975e':j===1?'#747846':'#596541',.18+.38*lay+.15*hay(),-.28+.30*hay());
    }
    if(!straw&&lay<.34)fallenLeaf(x,z,angle+.6,.23,.068,.071,'#90673e');
    if(!ears)continue;
    const stem=leaf(x,y,z,angle,h*(.49+.97*lay),h*2.11,.012,'#997543',.16+.12*lay,-.13);
    for(let j=0;j<3;j++){
      const [px,py,pz]=stem(.66+.145*j),side=j%2?1:-1;
      const length=h*(.39-.063*j);
      seedSpike(t=>[px+length*t*(cs+side*.57*sn),py+length*t*(.12-t*.69),
        pz+length*t*(sn-side*.57*cs)],.069*h,'#c09b63');
    }
  }
  // The surviving plant grows from a crescent of spent leaves. Tuck
  // short, folded shoots in its lee, keeping the opening toward the road.
  const spent=seededRandom(9614);
  sward?.plant(flowerBank.x,flowerBank.z,-.31,1.47,.86);
  for(const [dx,dz,h,count] of [[.25,.35,.28,6],[-.64,.19,.25,4],[.68,.12,.16,3],
    [-.84,.75,.32,6],[-1.54,.41,.22,3],[1.25,.24,.13,3],[.25,-.45,.12,2]]){
    const cx=flowerBank.x+dx,cz=flowerBank.z+dz;
    sward?.plant(cx,cz,-.42,.36+h,.24+h);
    for(let j=0;j<count;j++){
      const x=cx+.84*(spent()-.5),z=cz+.47*(spent()-.5);
      setPatch(x,z);
      const a=spent()*3.7-.71;
      fallenLeaf(x,z,a,.13+spent()*.15,.056,.027+spent()*.045,j%3?'#775237':'#978253');
      const rise=h*(.56+.51*spent());
      for(let k=0;k<5;k++){
        const lean=a+(k-2)*.89;
        leaf(x,ground(x,z)-.017,z,lean,rise*(.56+spent()),rise*(.78+.54*spent()),rise*.132,
          k===1?'#85804b':'#526043',.33+.24*spent(),.29*Math.sin(lean));
      }
    }
  }
  // Three long arching leaves, a new folded shoot and a short return
  // on the sheltered side. The tallest blade carries a worn straw lip.
  // Follow the ground at the foot even where the root lifts the bank.
  const rush=seededRandom(14777);
  for(const {x,z,angle,height:h} of woodRushes()){
    if(yardRadius(x,z)<1.14)continue;
    setPatch(x,z);
    const hand=rush()<.5?-1:1;
    sward?.plant(x,z,angle,h*1.65,h*.92);
    for(const [j,[offset,reach,rise,droop]] of [
      [-.53,1.38,.91,.68],[.06,1.54,1.33,.47],[.49,1.04,1.12,.56],
      [.81,.47,.68,.22],[2.81,.76,.78,.58],
    ].entries()){
      const a=angle+hand*(offset+.17*rush());
      const px=x+.053*Math.cos(a),pz=z+.053*Math.sin(a);
      const len=h*reach*(.81+.31*rush());
      leaf(px,ground(px,pz)-.015,pz,a,len,h*rise*(.92+.2*rush()),h*(.074+.02*rush()),
        j===1?'#a69e67':j===3?'#75864e':'#718054',droop,.14*hand,.045);
    }
    for(let i=0;i<4;i++){
      const a=angle+hand*(.25+1.37*rush());
      const span=h*(.36+.27*rush()),r=h*(.13+.82*rush());
      fallenLeaf(x+r*Math.cos(a),z+r*Math.sin(a),a+2.25,span,span*.34,span*.21,i<2?'#8c5f36':'#70502e');
    }
  }
  // Fallen oak and birch leaves bank against the planted wood. Curl the
  // margins over the measured hillside so a passing camera sees their thickness.
  const litterRandom=seededRandom(93078);
  const nestle=fernBank((x,z)=>yardRadius(x,z)>=1);
  const leafMould=['#8c6445','#a77d4e','#73503b','#71634b','#926c43'];
  // The exposed leaves caught on the clay are close enough to see the
  // stalk, alternating lobes and turned-up end of the central crease.
  const oakMargin=[[0,.036,.036],[.14,.045,.043],[.22,.41,.31],[.31,.57,.64],
    [.38,.42,.49],[.48,.88,.69],[.54,.94,.95],[.62,.63,.72],[.70,.77,.57],
    [.75,.74,.82],[.82,.38,.54],[.91,.41,.31],[1,0,0]];
  for(const [i,[x,z,angle,span,lift]] of caughtLeaves.entries()){
    setPatch(x,z);
    const dx=Math.cos(angle),dz=Math.sin(angle),bend=.23*Math.sin(i*3.76);
    const first=vertices.length/3, flip=i%2===0?1:-1;
    for(const [t,left,right] of oakMargin){
      const row=vertices.length/3;
      for(const side of t===1?[0]:[-left,0,right]){
        const along=t*span,across=span*(bend*t*t+side*.26);
        const px=x+dx*along-dz*across,pz=z+dz*along+dx*across;
        const roll=.69*t**4+(.33+.20*flip*side)*Math.abs(side);
        vertices.push(px,ground(px,pz)+.005+lift*roll,pz);
        paint.set(leafMould[i%leafMould.length]).multiplyScalar(
          t<.2?.54:side===0?.78:side*flip>0?1.23:.50);
        colors.push(paint.r,paint.g,paint.b);
      }
      if(row!==first)for(let j=row;j<row+2;j++){
        indices.push(j-3,j-2,t===1?row:j);
        if(t<1)indices.push(j,j-2,j+1);
      }
    }
  }
  for(const tree of [...treePlacements(),...lastGrove()]){
    const birch=tree.kind.startsWith('birch');
    const pockets=birch?2:3;
    for(let pocket=0;pocket<pockets;pocket++){
      const bearing=tree.yaw+pocket*2.4+.6*litterRandom();
      const radial=tree.scale*(1.1+litterRandom()*1.2);
      const x0=tree.x+radial*Math.cos(bearing),z0=tree.z+radial*Math.sin(bearing);
      if(yardRadius(x0,z0)<1)continue;
      const fern=pocket===1?nestle(tree,bearing,radial):undefined;
      const cx=fern?.x??x0,cz=fern?.z??z0,azimuth=fern?.angle??bearing;
      setPatch(cx,cz);
      for(let j=0;j<9;j++){
        const turn=azimuth+.8+litterRandom()*3;
        const x=cx+(litterRandom()-.5)*1.15,z=cz+(litterRandom()-.5)*.87;
        const span=(birch?.15:.19)+litterRandom()*.12, width=span*(birch?.31:.24);
        const lift=.035+.047*litterRandom();
        const color=leafMould[Math.floor(litterRandom()*leafMould.length)];
        fallenLeaf(x,z,turn,span,width,lift,color);
      }
      // Hart's-tongue ferns take the cool inner bank. Their undivided blades
      // make a low, broad fan among the finer divided woodland fronds.
      if(pocket===1){
        const blades=birch?4:6,fan=azimuth+.68;
        for(let j=0;j<blades;j++){
          const spread=(j/(blades-1)-.5)*2.6,a=fan+spread+.17*litterRandom();
          const length=.25+.33*litterRandom(),h=.24+.19*litterRandom();
          if(!fern)continue; // Keep the seed sequence for the next stand.
          const rx=cx+.06*Math.cos(a),rz=cz+.06*Math.sin(a);
          leaf(rx,ground(rx,rz)-.014,rz,a,length,h,.055+.015*Math.cos(spread),
            j%3===0?'#67774b':'#526647',.26+.18*Math.abs(spread),.22*Math.sin(a),.32);
        }
      }
    }
  }
  // The leading stones catch a pocket of fallen leaves on the lee side.
  for(const {x,z,scale,yaw} of ledges){
    setPatch(x,z);
    const bearing=-yaw+1.7+Math.cos(z);
    if(scale>1){
      // Broad hart's-tongue leaves in the notch behind a broken ledge.
      const a=-yaw-1.31+.24*Math.cos(x);
      const fx=x+scale*.79*Math.cos(a),fz=z+scale*.79*Math.sin(a);
      for(let k=0;k<6;k++){
        const turn=a+.43*(k-2.5);
        const spread=.30+.17*Math.sin(z+k);
        leaf(fx,ground(fx,fz)-.017,fz,turn,spread*scale,(.27+.14*Math.sin(k+x))*scale,
          .044*scale,k%2===1?'#6b7441':'#495737',.17+.41*spread,.21*Math.sin(k),.28);
      }
    }
    for(let j=0;j<9;j++){
      const a=bearing+(litterRandom()-.5)*1.42;
      const r=scale*(.68+.42*litterRandom());
      const span=.13+.12*litterRandom();
      fallenLeaf(x+r*Math.cos(a),z+r*Math.sin(a),a+1.14+litterRandom(),span,span*.29,
        .027+.051*litterRandom(),leafMould[j%leafMould.length]);
    }
  }
  const fungi:FungalSite[]=[];
  // Use the same patch, lamp and fracture mask as the leaves on the
  // bank. Record the end of the moving shoots before adding the soil.
  // Lay the ribbon grass along a friable edge. Derive its bend height
  // from the planted crown, so even the strongest gust holds the roots.
  const sod=PAINTED_WORLD?vergeLips():[];
  const anchors=new Map<typeof vertices,number[]>();
  const grass=seededRandom(8363);
  for(const lip of sod){
    setPatch(lip.x,lip.z);
    const wet=lip.kind==='water', high=lip.kind==='oats';
    const hue=wet?'#627359':high?'#858056':lip.kind==='shade'?'#545455':'#666f44';
    const run=lip.a+(.5-grass())*1.32;
    const centre=grass()-.5;
    // Rubbed leaves collect in the notch, with one lifted corner projecting
    // over a sheltered sliver of bare earth. Leave the rest uninterrupted.
    if(grass()>.38){
      for(let n=0,count=2+grass()*5;n<count;n++){
        const {x,z}=vergePoint(lip,lip.split+(grass()-.5)*.49,-.08-grass()*.21);
        const len=.08+.23*grass();
        fallenLeaf(x,z,lip.a+grass()*1.79+2.4,len,len*(.18+grass()*.18),.018+.027*grass(),
          n===1?'#986841':n%2?'#654535':'#776044');
      }
    }
    const plumes=2+Math.floor(grass()*(wet?7:4));
    const locks=anchors.get(vertices)??[];anchors.set(vertices,locks);
    sward?.plant(lip.x,lip.z,lip.a,lip.length*1.12,lip.depth*.93);
    for(let k=0;k<plumes;k++){
      const t=centre+.86*(k/plumes-.45)+.095*(grass()-.5),turn=run+.55*Math.sin(3.6*t+lip.seed);
      const col=grass()<.24?3:grass()>.59?4:5;
      const h=(wet?.345:high?.28:.24)*(.46+.87*grass())*(1-.72*t*t);
      const num=3+Math.floor(grass()*4);
      for(let b=0;b<num;b++){
        const lean=(b/(num-1)-.5)*2,ang=turn+lean*1.07+grass()*.48;
        const p=plantedOnTurf(lip,t+lean*.045,col);
        const y=p.y-.013;
        const begin=vertices.length/3;
        const long=b===0||b===num-1;
        leaf(p.x,y,p.z,ang,h*(long?1.67:.51+grass()*.82),
          h*(long?.79:.85+grass()*.65),(.011+.016*grass())*(wet?1.38:1.07),hue,
          long?.51:.19,.25*lean);
        locks.push(begin,vertices.length/3,y);
      }
    }
  }
  const shoots=new Map(Array.from(patches.values(),p=>[p,p.vertices.length/3] as const));
  const clay=new THREE.Color('#996c4c');
  brokenClay(ground,setPatch,(x,y,z,light,join,stride)=>{
    const i=vertices.length/3, prev=i-stride;
    vertices.push(x,y,z);
    colors.push(clay.r*light,clay.g*light,clay.b*light);
    if(join)indices.push(prev-1,prev,i-1,i-1,prev,i);
  });
  for(const [key,patch] of patches){
    const geom=new THREE.BufferGeometry();
    const blades=patch.vertices.length/3;
    const heights=new Float32Array(blades+patch.fungi.reduce((n,site)=>n+fungusVertices(site),0));
    const moving=shoots.get(patch)??0;
    for(let i=0;i<moving;i++)heights[i]=Math.max(0,patch.vertices[i*3+1]-ground(patch.vertices[i*3],patch.vertices[i*3+2]));
    const locks=anchors.get(patch.vertices)??[];
    for(let j=0;j<locks.length;j+=3){
      for(let i=locks[j];i<locks[j+1];i++)heights[i]=Math.max(0,patch.vertices[3*i+1]-locks[j+2]);
    }
    fungi.push(...patch.fungi);
    const near:number[]=[],far:number[]=[];
    for(const site of patch.fungi)plantFungus(site,patch.vertices,patch.colors,near,far,heights);
    geom.setAttribute('position',new THREE.Float32BufferAttribute(patch.vertices,3));
    geom.setAttribute('shootHeight',new THREE.BufferAttribute(heights,1));
    geom.setAttribute('color',new THREE.Float32BufferAttribute(patch.colors,3));
    const mesh=new THREE.Mesh(geom,material);
    if(near.length){
      const plantIndices=patch.indices;
      geom.setIndex(near.concat(plantIndices));
      geom.computeVertexNormals();
      geom.setIndex(near.concat(plantIndices,far));
      const nearCount=near.length,farCount=far.length;
      geom.setDrawRange(0,nearCount+plantIndices.length);
      const [x,z]=key.split(',').map(s=>Number(s)*16);
      // Two ranges share the ordinary vegetation in the middle. Small caps
      // keep their profile at a distance; only close banks carry every gill.
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        const dx=Math.max(x-camera.position.x,0,camera.position.x-x-16);
        const dz=Math.max(z-camera.position.z,0,camera.position.z-z-16);
        if(dx*dx+dz*dz<100)geom.setDrawRange(0,nearCount+plantIndices.length);
        else geom.setDrawRange(nearCount,farCount+plantIndices.length);
      };
    }else{geom.setIndex(patch.indices);geom.computeVertexNormals();}
    geom.computeBoundingSphere();geom.boundingSphere!.radius+=.27;
    group.add(mesh);
  }
  if(PAINTED_WORLD)group.add(...fenWater(time,ground));
  group.add(fungalShade(fungi,ground));
  group.name='Trail understory';group.visible=false;
  return group;
}
