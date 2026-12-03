import { fungalShade, fungusVertices, plantFungus, type FungalSite, type Fungus } from './trailFungi.ts';
import { woodlandWindGLSL } from './render/woodlandWind.ts';
import * as THREE from 'three';
import { LEVELS } from '../game/campaign.ts';
import { trailFrame, cookingFire, yardRadius } from './journeyFrame.ts';
import { soilSurface, treePlacements } from './woodlandLayout.ts';
import { INK } from './render/InkPaint.ts';
import { CANOPY_LIGHT_GLSL,canopyLight } from './render/CanopyLight.ts';
import { LANTERN_GLSL,groveLamps,SPELL_LIGHTS } from './LanternLighting.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { PAINTED_WORLD } from './authored.ts';
import { seededRandom, terrainHeight } from './spatial.ts';
import { fracture, fractureMask } from './fx/fracture.ts';
import { wakeWind, wakeWindGLSL } from './fx/wakeWind.ts';

type Point = readonly [number,number,number];

/** Understory follows the banks of the walk, so looking back shows the plants just passed. */
export function trailPlants(time:{value:number}) {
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
        float gust=woodlandWind(field,time);
        float freeHeight=max(0.,shootHeight);
        float tip=freeHeight*freeHeight/(.55+freeHeight);
        float sway=gust*(1.15+.23*sin(time*2.12-phase*1.43-shootHeight*2.4))*tip;
        vec2 shove=rootShock(field);
        world=position+vec3(.125*sway,0.,.071*sway);
        world.xz+=shove*freeHeight*.84;world.y-=length(shove)*freeHeight*.44;
        n=normalize(normal+vec3(.07*sway,0.,.04*sway));
        pigment=color;blade=shootHeight;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 pigment,world,n;varying float blade;
      uniform vec3 uFillDir,uMoonDir,uAir;
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      ${fractureMask}
      void main(){
        if(insideFracture(world.xz))discard;
        vec3 normal=normalize(n);if(!gl_FrontFacing)normal=-normal;
        float openness=moonThroughWood(world+vec3(0.,.08,0.));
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
        c+=pigment*catchLight*tip*vec3(.37,.41,.45);
        c+=pigment*(spellIllumination(world,normal)+vec3(1.55,.85,.27)*lanternIllumination(world,normal));
        float air=.85*(1.-exp(-max(length(world-cameraPosition)-7.,0.)/59.));
        gl_FragColor=vec4(mix(c,uAir,air),1.);
        #include <colorspace_fragment>
      }`});
  const patches=new Map<string,{vertices:number[],colors:number[],fungi:FungalSite[]}>();
  let vertices:number[]=[],colors:number[]=[];
  const paint=new THREE.Color(), rng=seededRandom(834629);
  const tri=(a:Point,b:Point,c:Point,color:string,light:number)=>{
    vertices.push(...a,...b,...c);
    paint.set(color).multiplyScalar(light*.86);
    for(let i=0;i<3;i++)colors.push(paint.r,paint.g,paint.b);
  };
  // A folded leaf with a raised midrib and two planes of painted light.
  const leaf=(x:number,y:number,z:number,angle:number,length:number,height:number,width:number,color:string)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const sections=width>.034&&height>.30?4:2;
    // The centreline bends out of the sheath. Each cross-section folds toward
    // the rib and rolls as the tip turns away from the light.
    const row=(t:number):Point[]=>{
      const travel=length*t*(.50+.50*t),lift=height*t*(1.38-.38*t);
      const w=width*(.23*(1-t)+Math.sin(t*Math.PI)**.7);
      const cx=x+dx*travel,cz=z+dz*travel,cy=y+lift;
      return [[cx-dz*w,cy-w*(.45+.30*t),cz+dx*w],[cx,cy,cz],[cx+dz*w,cy-w*(.29-.33*t),cz-dx*w]];
    };
    let base=row(0);
    for(let j=1;j<=sections;j++){
      const t=j/sections,next=row(t),tone=.65+.40*t;
      for(let k=0;k<2;k++){
        const value=tone*(k?.97:.76);
        tri(base[k],next[k],base[k+1],color,value);
        if(j!==sections)tri(base[k+1],next[k],next[k+1],color,value);
      }
      base=next;
    }
  };
  // A leaf caught against wood lifts at one margin. Its underside stays
  // against the hillside, including where the terrain crosses a metre cell.
  const fallenLeaf=(x:number,z:number,turn:number,span:number,width:number,lift:number,color:string)=>{
    const dx=Math.cos(turn),dz=Math.sin(turn);
    const point=(t:number,w:number,curl:number):Point=>{
      const px=x+dx*t*span-dz*w*width,pz=z+dz*t*span+dx*w*width;
      return [px,ground(px,pz)+.009+curl*lift,pz];
    };
    const toe=point(0,0,.03),crease=point(.52,0,.16),tip=point(1,.23,.76);
    const left=point(.37,-1,.49),right=point(.46,.9,.82),lobe=point(.73,-.74,.66);
    tri(toe,left,crease,color,.67);tri(left,lobe,crease,color,.78);
    tri(lobe,tip,crease,color,.84);tri(toe,crease,right,color,1.07);tri(right,crease,tip,color,1.02);
  };
  const mouldRandom=seededRandom(47332);
  for(let i=0;i<950;i++){
    const p=(i+rng()*.8)/950, level=LEVELS[Math.round(p*(LEVELS.length-1))];
    const frame=trailFrame(p), side=rng()<.5?-1:1;
    const bank=(1.6+Math.pow(rng(),1.5)*4.8)*side;
    let x=frame.x+Math.cos(frame.heading)*bank,z=frame.z+Math.sin(frame.heading)*bank;
    const radius=yardRadius(x,z);
    if(radius<1.18){
      // Cold, sheltered banks collect the growth pushed out of the gathering space.
      const dx=x-cookingFire.x,dz=z-cookingFire.z, bearing=Math.atan2(dz,dx);
      const bankAngle=bearing+.27*Math.sin(bearing*4);
      x=cookingFire.x+Math.cos(bankAngle)*(4.85+.45*Math.sin(i));
      z=cookingFire.z+Math.sin(bankAngle)*(4.63+.44*Math.cos(i));
    }
    const y=ground(x,z)-.013;
    const key=Math.floor(x/16)+','+Math.floor(z/16);
    let patch=patches.get(key);
    if(!patch){patch={vertices:[],colors:[],fungi:[]};patches.set(key,patch);}
    vertices=patch.vertices;colors=patch.colors;
    const turn=rng()*Math.PI*2,scale=(.46+rng()*.67)*(.73+.27*Math.min(1,Math.abs(bank)/3.5));
    if(level.chapter===1||level.chapter===2){
      const tufts=2+Math.floor(rng()*4);
      const verge=THREE.MathUtils.smoothstep(Math.abs(bank),1.6,3.9);
      for(let tuft=0;tuft<tufts;tuft++){
        const u=turn+tuft*2.4,len=.12+rng()*.65,sx=x+Math.cos(u)*len,sz=z+Math.sin(u)*len;
        const h=(.14+rng()*.29)*scale,paint=rng()<.4?'#839255':'#586942';
        for(let j=0;j<7;j++){
          const a=u+j*.83+rng()*.4,rx=sx+.04*Math.cos(a),rz=sz+.04*Math.sin(a);
          const bladeReach=h*(.42+rng()*.95)*(1.28-verge*.27);
          const bladeHeight=h*(.69+rng()*.86)*(.62+.54*verge);
          leaf(rx,ground(rx,rz)-.018,rz,a,bladeReach,bladeHeight,.013+rng()*.021,paint);
        }
      }
    }
    if(level.chapter===1){
      for(let j=0;j<(i%3===0?4:2);j++){
        const a=turn+j*1.61,dx=Math.cos(a),dz=Math.sin(a);
        const len=scale*(.53+rng()*.54);
        leaf(x,y,z,a,len,.46*scale,.023,'#687747');
        for(let k=1;k<6;k++){
          const u=k/7, rib=(1-u)*len*.48;
          for(const s of [-1,1])leaf(x+dx*len*u*(.5+.5*u),y+.46*scale*u*(1.38-.38*u),z+dz*len*u*(.5+.5*u),a+s*.87,rib,.10*scale,rib*.21,'#51633e');
        }
      }
    }else if(level.chapter===2){
      for(let j=0;j<8;j++){
        const a=turn+j*2.4,h=scale*(.51+rng()*1.16);
        const rx=x+rng()*.21,rz=z+rng()*.21,ry=ground(rx,rz)-.012,reach=.18+rng()*.27;
        leaf(rx,ry,rz,a,reach,h,.036,'#647356');
        if(j%3===0){
          const tx=rx+Math.cos(a)*reach*.64*.82,tz=rz+Math.sin(a)*reach*.64*.82;
          leaf(tx,ry+h*.64*(1.38-.38*.64),tz,a,.07,h*.24,.055,'#765b45');
        }
      }
    }else if(level.chapter===3){
      const damp=Math.sin(.21*x+.13*z)+.64*Math.cos(z*.31)-.21*y;
      const hollow=Math.sin(x*.43+z*.16)*Math.cos(z*.33);
      const kind:Fungus=damp>.61&&hollow>-.08?'trumpet':damp<.28||i%4===0?'bolete':'bonnet';
      const count=kind==='bolete'?2+i%2:kind==='trumpet'?3+i%3:4+i%2;
      for(let j=0;j<5;j++){
        // Four draws per fruit keep the rest of the established trail planted
        // on the same marks when the composition of a colony changes.
        const a=turn+j*2.4,rx=rng(),rz=rng(),growth=rng(),girth=rng();
        if(j>=count)continue;
        const radius=kind==='bonnet'?.49:kind==='bolete'?.66:.53;
        const tx=x+Math.cos(a)*rx*radius,tz=z+Math.sin(a)*rz*radius;
        const age=(i+j*2)%3;
        const height=scale*(.16+growth*.24)*(age===0?.61:age===1?.84:1)*(kind==='bonnet'?1.08:1);
        patch.fungi.push({kind,x:tx,y:ground(tx,tz),z:tz,height,width:height*(.84+.36*girth),
          turn:a+girth*1.92,age});
      }
      // Small groups of curled leaves and moss occupy the sheltered shoulder.
      // Leave the space between colonies free for the tread to show through.
      const drift=turn+.48;
      for(let j=0;j<4+i%5;j++){
        const along=(mouldRandom()-.5)*1.16,across=(mouldRandom()-.5)*.63;
        const px=x+along*Math.cos(drift)-across*Math.sin(drift);
        const pz=z+along*Math.sin(drift)+across*Math.cos(drift);
        const span=.12+.18*mouldRandom();
        fallenLeaf(px,pz,drift+.9*(mouldRandom()-.5),span,span*.25,.03+.04*mouldRandom(),
          j%3===0?'#a27a50':j%3===1?'#78654c':'#805a40');
      }
      if(i%3===0){
        const px=x+.38*Math.cos(drift),pz=z+.38*Math.sin(drift);
        for(let j=0;j<6;j++){
          const a=drift+j*1.07,rx=px+.06*Math.cos(a),rz=pz+.06*Math.sin(a);
          leaf(rx,ground(rx,rz)-.008,rz,a,.13+.08*mouldRandom(),.06+.07*mouldRandom(),.027,'#738051');
        }
      }
    }else{
      for(let j=0;j<5;j++){
        const a=turn+j*1.22,h=scale*(.28+rng()*.91),len=.22*scale;
        leaf(x,y,z,a,len,h,.026,'#93897b');
        for(let k=1;k<=3;k++){
          const u=k*.21;
          leaf(x+Math.cos(a)*len*u,y+h*u,z+Math.sin(a)*len*u,a+k*2.1,.16*scale,.24*scale,.028,'#a69c87');
        }
      }
    }
  }
  // Fallen oak and birch leaves bank against the planted wood. Curl the
  // margins over the measured hillside so a passing camera sees their thickness.
  const litterRandom=seededRandom(93078);
  const leafMould=['#8c6445','#a77d4e','#73503b','#71634b','#926c43'];
  for(const tree of treePlacements()){
    const birch=tree.kind.startsWith('birch');
    const pockets=birch?2:3;
    for(let pocket=0;pocket<pockets;pocket++){
      const azimuth=tree.yaw+pocket*2.4+.6*litterRandom();
      const radial=tree.scale*(1.1+litterRandom()*1.2);
      const cx=tree.x+radial*Math.cos(azimuth),cz=tree.z+radial*Math.sin(azimuth);
      if(yardRadius(cx,cz)<1)continue;
      const key=Math.floor(cx/16)+','+Math.floor(cz/16);
      let patch=patches.get(key);
      if(!patch){patch={vertices:[],colors:[],fungi:[]};patches.set(key,patch);}
      vertices=patch.vertices;colors=patch.colors;
      for(let j=0;j<9;j++){
        const turn=azimuth+.8+litterRandom()*3;
        const x=cx+(litterRandom()-.5)*1.15,z=cz+(litterRandom()-.5)*.87;
        const span=(birch?.15:.19)+litterRandom()*.12, width=span*(birch?.31:.24);
        const lift=.035+.047*litterRandom();
        const color=leafMould[Math.floor(litterRandom()*leafMould.length)];
        fallenLeaf(x,z,turn,span,width,lift,color);
      }
      // Young fronds grow in little groups out of the same damp pockets.
      if(pocket===1){
        for(let j=0;j<4;j++){
          const a=azimuth+j*1.49,span=.20+.17*litterRandom(),h=.14+.12*litterRandom();
          leaf(cx,ground(cx,cz)-.012,cz,a,span,h,.047,'#687c46');
        }
      }
    }
  }
  const fungi:FungalSite[]=[];
  for(const [key,patch] of patches){
    const geom=new THREE.BufferGeometry();
    const blades=patch.vertices.length/3;
    const heights=new Float32Array(blades+patch.fungi.reduce((n,site)=>n+fungusVertices(site),0));
    for(let i=0;i<blades;i++)heights[i]=Math.max(0,patch.vertices[i*3+1]-ground(patch.vertices[i*3],patch.vertices[i*3+2]));
    fungi.push(...patch.fungi);
    const near:number[]=[],far:number[]=[];
    for(const site of patch.fungi)plantFungus(site,patch.vertices,patch.colors,near,far,heights);
    geom.setAttribute('position',new THREE.Float32BufferAttribute(patch.vertices,3));
    geom.setAttribute('shootHeight',new THREE.BufferAttribute(heights,1));
    geom.setAttribute('color',new THREE.Float32BufferAttribute(patch.colors,3));
    const mesh=new THREE.Mesh(geom,material);
    if(near.length){
      const plantIndices=Array.from({length:blades},(_,i)=>i);
      geom.setIndex(near.concat(plantIndices));
      geom.computeVertexNormals();
      geom.setIndex(near.concat(plantIndices,far));
      const nearCount=near.length,farCount=far.length;
      geom.setDrawRange(0,nearCount+blades);
      const [x,z]=key.split(',').map(s=>Number(s)*16);
      // Two ranges share the ordinary vegetation in the middle. Small caps
      // keep their profile at a distance; only close banks carry every gill.
      mesh.onBeforeRender=(_renderer,_scene,camera)=>{
        const dx=Math.max(x-camera.position.x,0,camera.position.x-x-16);
        const dz=Math.max(z-camera.position.z,0,camera.position.z-z-16);
        if(dx*dx+dz*dz<100)geom.setDrawRange(0,nearCount+blades);
        else geom.setDrawRange(nearCount,farCount+blades);
      };
    }else geom.computeVertexNormals();
    geom.computeBoundingSphere();geom.boundingSphere!.radius+=.27;
    group.add(mesh);
  }
  group.add(fungalShade(fungi,ground));
  group.name='Trail understory';group.visible=false;
  return group;
}
