import * as THREE from 'three';
import { LEVELS } from '../game/campaign.ts';
import { trailFrame } from './journeyFrame.ts';
import { seededRandom, terrainHeight } from './spatial.ts';
import { wakeWind, wakeWindGLSL } from './fx/wakeWind.ts';

type Point = readonly [number,number,number];

/** Understory follows the banks of the walk, so looking back shows the plants just passed. */
export function trailPlants() {
  const group=new THREE.Group();
  const material=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  material.onBeforeCompile = shader => {
    shader.uniforms.uWakeWind = wakeWind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nattribute float shootHeight;\n${wakeWindGLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec2 shove=rootShock(position.xz); transformed.xz+=shove*shootHeight*0.84; transformed.y-=min(1.0,length(shove))*shootHeight*0.44;`);
  };
  const patches=new Map<string,{vertices:number[],colors:number[]}>();
  let vertices:number[]=[],colors:number[]=[];
  const paint=new THREE.Color(), rng=seededRandom(834629);
  const tri=(a:Point,b:Point,c:Point,color:string,light:number)=>{
    vertices.push(...a,...b,...c);
    paint.set(color).multiplyScalar(light*.48);
    for(let i=0;i<3;i++)colors.push(paint.r,paint.g,paint.b);
  };
  // A folded leaf with a raised midrib and two planes of painted light.
  const leaf=(x:number,y:number,z:number,angle:number,length:number,height:number,width:number,color:string)=>{
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const root:Point=[x,y,z], tip:Point=[x+dx*length,y+height,z+dz*length];
    const cx=x+dx*length*.57,cz=z+dz*length*.57;
    const mid:Point=[cx,y+height*.74+width*.35,cz];
    const left:Point=[cx-dz*width,y+height*.64,cz+dx*width],right:Point=[cx+dz*width,y+height*.64,cz-dx*width];
    tri(root,left,mid,color,.72);tri(left,tip,mid,color,.78);tri(root,mid,right,color,1);tri(mid,tip,right,color,.94);
  };
  for(let i=0;i<950;i++){
    const p=(i+rng()*.8)/950, level=LEVELS[Math.round(p*(LEVELS.length-1))];
    const frame=trailFrame(p), side=rng()<.5?-1:1;
    const bank=(1.6+Math.pow(rng(),1.5)*4.8)*side;
    const x=frame.x+Math.cos(frame.heading)*bank,z=frame.z+Math.sin(frame.heading)*bank,y=terrainHeight(x,z)+.025;
    const key=Math.floor(x/16)+','+Math.floor(z/16);
    let patch=patches.get(key);
    if(!patch){patch={vertices:[],colors:[]};patches.set(key,patch);}
    vertices=patch.vertices;colors=patch.colors;
    const turn=rng()*Math.PI*2,scale=.48+rng()*.72;
    if(level.chapter===1){
      for(let j=0;j<5;j++){
        const a=turn+j*1.26,dx=Math.cos(a),dz=Math.sin(a);
        const len=scale*(.53+rng()*.54);
        leaf(x,y,z,a,len,.46*scale,.023,'#687747');
        for(let k=1;k<6;k++){
          const u=k/7, rib=(1-u)*len*.48;
          for(const s of [-1,1])leaf(x+dx*len*u,y+.46*scale*u,z+dz*len*u,a+s*.87,rib,.10*scale,rib*.21,'#51633e');
        }
      }
    }else if(level.chapter===2){
      for(let j=0;j<8;j++){
        const a=turn+j*2.4,h=scale*(.51+rng()*1.16);
        leaf(x+rng()*.21,y,z+rng()*.21,a,.18+rng()*.27,h,.036,'#647356');
        if(j%3===0){
          const tx=x+Math.cos(a)*.23,tz=z+Math.sin(a)*.23;
          leaf(tx,y+h*.69,tz,a,.07,h*.24,.055,'#765b45');
        }
      }
    }else if(level.chapter===3){
      for(let j=0;j<5;j++){
        const a=turn+j*2.4,tx=x+Math.cos(a)*rng()*.43,tz=z+Math.sin(a)*rng()*.43;
        const h=scale*(.14+rng()*.27),r=h*(.72+rng()*.48),base=terrainHeight(tx,tz);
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
  for(const patch of patches.values()){
    const geom=new THREE.BufferGeometry();
    geom.setAttribute('position',new THREE.Float32BufferAttribute(patch.vertices,3));
    const heights = new Float32Array(patch.vertices.length / 3);
    for (let i=0;i<heights.length;i++) heights[i]=Math.max(0,patch.vertices[i*3+1]-terrainHeight(patch.vertices[i*3],patch.vertices[i*3+2])-.024);
    geom.setAttribute('shootHeight',new THREE.BufferAttribute(heights,1));
    geom.setAttribute('color',new THREE.Float32BufferAttribute(patch.colors,3));
    group.add(new THREE.Mesh(geom,material));
  }
  group.name='Trail understory';group.visible=false;
  return group;
}
