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
import { wakeWind, wakeWindGLSL } from './fx/wakeWind.ts';

type Point = readonly [number,number,number];

/** Understory follows the banks of the walk, so looking back shows the plants just passed. */
export function trailPlants(time:{value:number}) {
  const group=new THREE.Group();
  const ground=PAINTED_WORLD?soilSurface:terrainHeight;
  const material=new THREE.ShaderMaterial({vertexColors:true,side:THREE.DoubleSide,
    uniforms:{...INK,...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,uWakeWind:wakeWind,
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
        float tip=shootHeight*shootHeight/(.55+shootHeight);
        float sway=gust*(1.15+.23*sin(time*2.12-phase*1.43-shootHeight*2.4))*tip;
        vec2 shove=rootShock(field);
        world=position+vec3(.125*sway,0.,.071*sway);
        world.xz+=shove*shootHeight*.84;world.y-=length(shove)*shootHeight*.44;
        n=normalize(normal+vec3(.07*sway,0.,.04*sway));
        pigment=color;blade=shootHeight;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 pigment,world,n;varying float blade;
      uniform vec3 uFillDir,uMoonDir,uAir;
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      void main(){
        vec3 normal=normalize(n);if(!gl_FrontFacing)normal=-normal;
        float openness=moonThroughWood(world+vec3(0.,.08,0.));
        float tip=smoothstep(.03,.55,blade);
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
        c+=pigment*(spellIllumination(world)+vec3(1.55,.85,.27)*lanternIllumination(world,normal));
        float air=.85*(1.-exp(-max(length(world-cameraPosition)-7.,0.)/59.));
        gl_FragColor=vec4(mix(c,uAir,air),1.);
        #include <colorspace_fragment>
      }`});
  const patches=new Map<string,{vertices:number[],colors:number[]}>();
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
    if(!patch){patch={vertices:[],colors:[]};patches.set(key,patch);}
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
      for(let j=0;j<5;j++){
        const a=turn+j*2.4,tx=x+Math.cos(a)*rng()*.43,tz=z+Math.sin(a)*rng()*.43;
        const h=scale*(.14+rng()*.27),r=h*(.72+rng()*.48),base=ground(tx,tz);
        const lean=r*.15, crown:Point=[tx+lean,base+h+r*.50,tz];
        const ring=(ang:number,span:number,lift:number):Point=>[
          tx+lean+Math.cos(ang)*r*span,base+h+r*(lift+.09*Math.sin(ang*3+turn)*span),tz+Math.sin(ang)*r*span];
        const stalk=(ang:number,top:boolean):Point=>[
          tx+(top?lean:0)+r*.12*Math.cos(ang),base+(top?h:.005),tz+r*.12*Math.sin(ang)];
        for(let k=0;k<10;k++){
          const a0=k*Math.PI/5,a1=(k+1)*Math.PI/5;
          const shade=.82+.16*Math.cos(a0+.68);
          const shoulder=ring(a0,.58,.39),nextShoulder=ring(a1,.58,.39);
          const lip=ring(a0,1,.015),nextLip=ring(a1,1,.015);
          const top=stalk(a0,true),nextTop=stalk(a1,true),foot=stalk(a0,false);
          tri(foot,top,nextTop,'#aa9278',shade);tri(foot,nextTop,stalk(a1,false),'#aa9278',shade);
          tri(crown,shoulder,nextShoulder,'#938875',shade);
          tri(shoulder,lip,nextLip,'#7e7666',shade);tri(shoulder,nextLip,nextShoulder,'#7e7666',shade);
          const gill=ring((a0+a1)*.5,.89,-.09);
          tri(top,lip,gill,'#b49a79',.67);tri(top,gill,nextLip,'#92785e',.63);tri(top,nextLip,nextTop,'#92785e',.64);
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
      if(!patch){patch={vertices:[],colors:[]};patches.set(key,patch);}
      vertices=patch.vertices;colors=patch.colors;
      for(let j=0;j<9;j++){
        const turn=azimuth+.8+litterRandom()*3,dx=Math.cos(turn),dz=Math.sin(turn);
        const x=cx+(litterRandom()-.5)*1.15,z=cz+(litterRandom()-.5)*.87;
        const span=(birch?.15:.19)+litterRandom()*.12, width=span*(birch?.31:.24);
        const lift=.035+.047*litterRandom();
        const point=(t:number,w:number,curl:number):Point=>{
          const px=x+dx*t*span-dz*w*width,pz=z+dz*t*span+dx*w*width;
          return [px,ground(px,pz)+.009+curl*lift,pz];
        };
        const toe=point(0,0,.03),crease=point(.52,0,.16),tip=point(1,.23,.76);
        const left=point(.37,-1,.49),right=point(.46,.9,.82),lobe=point(.73,-.74,.66);
        const color=leafMould[Math.floor(litterRandom()*leafMould.length)];
        tri(toe,left,crease,color,.67);tri(left,lobe,crease,color,.78);
        tri(lobe,tip,crease,color,.84);tri(toe,crease,right,color,1.07);tri(right,crease,tip,color,1.02);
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
  for(const patch of patches.values()){
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(patch.vertices,3));
    const heights = new Float32Array(patch.vertices.length / 3);
    for (let i=0;i<heights.length;i++) heights[i]=Math.max(0,patch.vertices[i*3+1]-ground(patch.vertices[i*3],patch.vertices[i*3+2]));
    geom.setAttribute('shootHeight',new THREE.BufferAttribute(heights,1));
    geom.setAttribute('color',new THREE.Float32BufferAttribute(patch.colors,3));
    geom.computeVertexNormals();geom.computeBoundingSphere();geom.boundingSphere!.radius+=.27;
    group.add(new THREE.Mesh(geom,material));
  }
  group.name='Trail understory';group.visible=false;
  return group;
}
