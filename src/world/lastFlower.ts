import * as THREE from 'three';
import { lanternBloom } from '../cutscene/cast.ts';
import { FLOWER_LAMP,gladeLights } from './LanternLighting.ts';
import { tube,type V3 } from './rig/Body.ts';
import { flowerBankZ } from './journeyFrame.ts';

/** The outer leaves have spent a winter pressed to the bank. The new spear
 * and the heavy stalk rise through them in opposite directions. */
export function lastFlower(ground:(x:number,z:number)=>number,planted:boolean){
  const group=new THREE.Group(),stem=new THREE.Group(),cup=new THREE.Group();
  const z=flowerBankZ,size=4,base=ground(0,z);
  group.name='The last lantern-flower';
  group.position.set(0,base,z);
  group.scale.setScalar(size);
  group.add(stem);
  const localY=(a:number,b:number)=>(ground(a*size,z+b*size)-base)/size;
  const hook:V3[]=[[0,-.075,0],[-.024,.22,-.025],[-.118,.54,-.049],[-.135,.78,-.009],
    [-.059,.946,.05],[.087,.988,.098],[.195,.95,.112],[.217,.886,.121]];
  const stalkPaint=new THREE.MeshStandardMaterial({color:'#506038',roughness:1});
  stalkPaint.userData.paintedRim=.1;
  const stalk=new THREE.Mesh(tube(hook,[.031,.022,.019,.015,.014,.012,.010,.016],{radial:10,segments:44}),stalkPaint);
  stem.add(stalk);
  cup.position.set(...hook[hook.length-1]);
  stem.add(cup);
  const flower=lanternBloom(.89);
  cup.add(flower.blossom);

  // Project the low leaves away from the centre of the lamp. The soft
  // outer wash takes up its small swing and falls off at the high tips.
  const shadow:number[]=[],ink:number[]=[],faces:number[]=[];
  function foliage(parent:THREE.Group){
    const positions:number[]=[],colors:number[]=[],indices:number[]=[];
    function blade(from:V3,angle:number,reach:number,height:number,bow:number,half:number,turn:number,old=false){
      const [x,y,z]=from,c=Math.cos(angle),s=Math.sin(angle);
      // Different widths either side of the fold. Paint the narrow raised
      // midrib into the mesh so the highlight follows the roll of the blade.
      const paint=new THREE.Color(old?'#795038':'#425d3d');
      const edge=new THREE.Color(old?'#b78759':'#89964e');
      const cols=[-1,-.89,-.48,-.05,0,.05,.56,1];
      for(let i=0;i<=15;i++){
        const u=i/15,swell=Math.sin(u*Math.PI),twist=turn*(u-.22);
        const width=half*(.012+Math.pow(Math.max(0,swell),.94)*(.71+.38*u));
        const sweep=reach*(u+.10*swell);
        for(const [j,v] of cols.entries()){
          const a=width*v*(1+.17*v*turn)+turn*reach*u*u*.29;
          const px=x+c*sweep-s*a,pz=z+s*sweep+c*a;
          const margin=v*v*(.33+.14*Math.sin(u*7+turn));
          const roll=old?.021*u*u*Math.sin(turn*8+u*7):0;
          const py=y+height*u+bow*swell+width*(margin+twist*v+.10*(j===4?1:0))+roll;
          const lift=py+(parent===group?localY(px,pz)*u:0);
          positions.push(px,lift,pz);
          if(parent===group){
            const ratio=.83/(.83-Math.min(.39,Math.max(0,lift)));
            const sx=.20+(px-.20)*ratio,sz=.15+(pz-.15)*ratio;
            shadow.push(sx,localY(sx,sz)+.008,sz);
            ink.push((1-v*v)*(.53-.38*u)*Math.min(1,(1-u)*6));
          }
          const ridge=j===4?.61*swell:j===0?.23:0;
          const stroke=paint.clone().lerp(edge,Math.min(1,ridge+u*u*.5));
          stroke.multiplyScalar((.11+.88*Math.sin(u*1.87))*(v<0?.54:1));
          colors.push(stroke.r,stroke.g,stroke.b);
          const n=positions.length/3-1;
          if(i&&j){
            const prev=n-cols.length;
            indices.push(prev-1,n-1,n,prev-1,n,prev);
          }
        }
      }
    }
    function finish(){
      const geo=new THREE.BufferGeometry();
      if(parent===group)faces.push(...indices);
      geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geo.setIndex(indices);geo.computeVertexNormals();
      const paint=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:1});
      paint.userData.paintedRim=.055;
      const leaves=new THREE.Mesh(geo,paint);
      leaves.name=parent===group?'Winter rosette':'Throat leaves';
      parent.add(leaves);
    }
    return {blade,finish};
  }
  const bed=foliage(group);
  const toe:V3=[0,-.009,0];
  bed.blade(toe,-.62,.53,.048,.078,.091,-.74,true);
  bed.blade(toe,1.16,.39,.038,.061,.069,.76,true);
  bed.blade(toe,2.95,.49,.063,.13,.081,.63);
  bed.blade(toe,4.45,.33,.17,.126,.101,-.86);
  bed.blade(toe,.33,.44,.24,.112,.10,-.43);
  bed.blade(toe,2,.29,.27,.089,.071,.67);
  bed.blade(toe,3.5,.22,.43,.08,.069,.91);
  bed.finish();
  const wash=new THREE.BufferGeometry();
  wash.setAttribute('position',new THREE.Float32BufferAttribute(shadow,3));
  wash.setAttribute('density',new THREE.Float32BufferAttribute(ink,1));
  wash.setIndex(faces);
  const contact=new THREE.Mesh(wash,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`attribute float density;varying float alpha;
      void main(){alpha=density;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float alpha;void main(){gl_FragColor=vec4(.009,.007,.011,alpha);
      #include <colorspace_fragment>
    }`,
  }));
  contact.name='Rosette shadow';
  group.add(contact);
  const spear=foliage(stem);
  spear.blade(hook[1],-.23,.36,.23,.073,.078,.94);
  spear.blade(hook[2],2.99,.26,.14,.071,.063,-.61);
  spear.blade(hook[3],3.67,.135,.16,.018,.041,.73);
  spear.finish();

  const light=new THREE.Vector3();
  function update(t:number){
    const breath=.5+.5*Math.sin(t*1.26-.7);
    const bend=(at:number)=>Math.sin(at*1.86)*(.42+.56*Math.cos(at*.52));
    // The heavy bell lags behind the top of the stem. It opens far
    // enough for the gold to show between the petals, then cups it again.
    stem.rotation.z=.033*bend(t);
    stem.rotation.x=.014*Math.sin(t*.94);
    cup.rotation.set(-.50+.078*bend(t-.29),.43,-.16-.096*bend(t-.37));
    flower.set(.626+.084*breath,.81+.17*breath,t);
    if(planted){
      light.set(0,-.091,0);
      flower.blossom.localToWorld(light);
      gladeLights.value[FLOWER_LAMP].set(light.x,light.y,light.z,.68+.17*breath);
    }
  }
  return {group,update};
}
