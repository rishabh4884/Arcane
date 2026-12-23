import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { tube,type V3 } from './rig/Body.ts';
import { rootShadow,roundFootprint } from './pollard.ts';

/** Stolen sailcloth. Both halves wrap the same ridge from the top of each
 * fork. The two market tarps still have part of a weather flap at one end. */
export function patchedShelter(x:number,z:number,yaw:number,ground:(x:number,z:number)=>number,style:number,stall=false) {
  const group=new THREE.Group(),wood=new Paint(),cs=Math.cos(yaw),sn=Math.sin(yaw);
  const low=style%2===1, width=low?1.65:2.12,height=low?1.93:2.46;
  const at=(u:number,h:number,v:number):V3=>[x+cs*u+sn*v,h,z-sn*u+cs*v];
  const floor=(u:number,v:number)=>{const [px,,pz]=at(u,0,v);return ground(px,pz);};
  const h=floor(0,0)+height;
  const ridge=(u:number)=>h+.14*u*Math.cos(2.43*style)-.13*(1-u*u);
  const twig=(points:V3[],radii:number[],pigment:string)=>wood.add(
    tube(points,radii,{radial:5,segments:Math.max(3,points.length*2)}),pigment);
  const prints:number[][]=[];
  const foot=(u:number,v:number,r:number)=>{
    const toe:number[]=[];
    for(let i=0;i<12;i++){
      const a=Math.PI*i/6,[px,,pz]=at(u+r*Math.cos(a),0,v+r*Math.sin(a));
      toe.push(px,pz);
    }
    prints.push(toe);
  };

  // Cut hazel forks, splayed into the earth. A couple of turns of rope
  // under the crutch secure the crooked pole, exposed beyond the tarpaulin.
  for(const end of [-1,1]){
    const u=end*width,y=ridge(end),splay=u+.17*end;
    twig([at(splay,floor(splay,-.08)-.13,-.08),at(u-.036*end,y-.59,.05),at(u,y-.27,0),
      at(u+.029,y+.18,-.135)],[.113,.082,.073,.032],'#725437');
    twig([at(u,y-.27,0),at(u-.024,y+.14,.134)],[.064,.034],'#856143');
    foot(splay,-.08,.19);
    for(let winding=0;winding<3;winding++)wood.add(new THREE.TorusGeometry(.091,.021,5,11)
      .rotateX(Math.PI*.5).rotateZ((winding-1)*.09).translate(...at(u,y-.39+winding*.044,0)),'#9e8056');
  }
  const cross=Array.from({length:7},(_,i)=>{const u=(i/3-1)*1.15;return at(width*u,ridge(u),0);});
  twig(cross,[.087,.069,.077,.062],'#745234');

  const xyz:number[]=[],rgb:number[]=[],indices:number[]=[],flex:number[]=[];
  const cloth=['#926848','#466474','#975e43','#71554a','#804840','#786747'][style%6];
  const pigment=new THREE.Color(cloth),patch=new THREE.Color(low?'#a17852':'#546562');
  const hem=new THREE.Color('#47342c'),worn=new THREE.Color('#a58a62'),c=new THREE.Color();
  const frontH=style===1&&stall?1.13:low?.81:1.27,backH=style===2?.63:.35;
  const depth=(side:number)=>side>0?(low?1.36:1.62):1.85;
  const cut=(side:number,u:number,t:number)=>{
    const edge=side>0?frontH:backH;
    const centre=1-u*u,sag=Math.sin(Math.PI*t);
    // Long diagonals pull up from the ties, broad shallow folds in between.
    const wave=u*7.8+style*1.97+side*t*1.7;
    const fan=(1-Math.abs(u))*(10+6*t)+t*2.6;
    const fold=.112*Math.cos(wave)+.064*Math.sin(fan)+.038*Math.sin(2.1*wave);
    const spread=u*(width-.15)-.078*u*sag;
    const v=side*(depth(side)*t+.075*centre*sag);
    // Keep the lower edge clear of the actual slope on the way back up.
    const groundY=floor(spread,v);
    const high=ridge(u)+.09, end=groundY+edge-.158*centre+fold*centre*.64;
    const smooth=Math.min(t/.1,1);
    const h=THREE.MathUtils.lerp(high,end,t)-sag*(.095+.215*centre)
      +sag*fold+.024*Math.sin(Math.PI*smooth);
    const seat=1-.19*sag*(1-fold*6)-.22*t*t;
    return {p:at(spread,h,v),light:seat,weight:t*t*centre};
  };

  // Stitched panels use the very same vertices along a repair as the sail.
  // Give the seam two painted edges and carry its moving hem round the lip.
  const columns=32,rows=16;
  for(const side of [-1,1]){
    const seam=low?22:10;
    const first=xyz.length/3;
    const left=(low?9:13)+(style===3?-5:0),right=left+(style===4?10:7);
    const top=style===1?5:6,bottom=13;
    for(let j=0;j<=rows+2;j++){
      const t=Math.min(j/rows,1);
      for(let i=0;i<=columns;i++){
        const u=2*i/columns-1;
        const {p,light,weight}=cut(side,u,t);
        const sewn=i===seam||i===1||i===columns-1;
        const lip=j>rows;
        const tuck=lip?(j===rows+1?.016:-.027):0;
        const drop=lip?(j===rows+1?.034:.065):0;
        xyz.push(p[0]+sn*side*tuck,p[1]-drop+(sewn?.017*t:0),p[2]+cs*side*tuck);
        flex.push(weight);
        c.copy(pigment);
        if((style===0||style===3)&&i>seam)c.lerp(hem,.31);
        if(i<2||i>columns-2)c.lerp(hem,.59);
        if(sewn)c.lerp(worn,.75);
        if(j===1||j===rows-1)c.lerp(hem,.38);
        if(j===rows)c.lerp(worn,.51);
        if(lip)c.lerp(hem,.73);
        if(side>0&&j>=top&&j<=bottom&&i>=left&&i<=right)c.multiplyScalar(.55);
        c.multiplyScalar(light*(lip?.55:1)).toArray(rgb,rgb.length);
        if(i&&j){
          if(side>0&&i>left&&i<=right&&j>top&&j<=bottom)continue;
          const k=first+j*(columns+1)+i;
          if(side>0)indices.push(k-columns-2,k-1,k,k-columns-2,k,k-columns-1);
          else indices.push(k-columns-2,k,k-1,k-columns-2,k-columns-1,k);
        }
      }
    }
    // Cut the patch into the sail. A split colour at the joint keeps the
    // line of the repair readable without a second floating layer of fabric.
    if(side>0){
      const mend:number[]=[], stride=right-left+1;
      for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
        const k=first+j*(columns+1)+i, edge=i===left||i===right||j===top||j===bottom;
        const vertex=edge?xyz.length/3:k;
        mend.push(vertex);
        if(edge){
          xyz.push(xyz[k*3],xyz[k*3+1],xyz[k*3+2]);
          flex.push(flex[k]);
        }else xyz[k*3+1]+=.019;
        const shade=rgb[k*3+1]/pigment.g;
        c.copy(patch).multiplyScalar(shade*(edge?1.15:1.59)).toArray(rgb,vertex*3);
        if(i>left&&j>top){
          const a=mend.length-1;
          indices.push(mend[a-stride-1],mend[a-1],mend[a],mend[a-stride-1],mend[a],mend[a-stride]);
        }
      }
      const thread=new THREE.Color('#ccab7a');
      for(const j of [top,bottom]){
        for(let i=left;i<right;i++){
          const base=xyz.length/3, k=first+j*(columns+1)+i;
          // Short flax stitches catch the top of the repair, with one
          // broken thread where the lower corner was sewn a second time.
          if((style+i)%6===0&&j===bottom)continue;
          for(const [u,v] of [[.15,-.08],[.25,.13],[.79,.06],[.69,-.15]]){
            const neighbor=k+Math.sign(v)*(columns+1);
            for(let a=0;a<3;a++)xyz.push(THREE.MathUtils.lerp(xyz[k*3+a],xyz[(k+1)*3+a],u)
              +Math.abs(v)*(xyz[neighbor*3+a]-xyz[k*3+a])+(a===1?.013:0));
            flex.push(THREE.MathUtils.lerp(flex[k],flex[k+1],u));thread.toArray(rgb,rgb.length);
          }
          indices.push(base,base+1,base+2,base,base+2,base+3);
        }
      }
    }

    for(const end of [-1,1]){
      const eye=cut(side,end,1).p, u=end*(width+.47), v=side*(depth(side)+.54);
      const floorY=floor(u,v);
      const peg=at(u,floorY+.18,v);
      twig([at(u-.11*end,floorY-.124,v-.13*side),peg,at(u+.04*end,floorY+.31,v+.047*side)],
        [.063,.060,.056],'#765439');
      foot(u-.066*end,v-.077*side,.102);
      twig([eye,[(eye[0]+peg[0])*.5,(eye[1]+peg[1])*.5-.035,(eye[2]+peg[2])*.5],peg],
        [.028,.021,.026],'#ac9168');
      wood.add(new THREE.TorusGeometry(.065,.022,5,10).rotateX(Math.PI*.5).translate(...peg),'#ac9168');
      wood.add(new THREE.TorusGeometry(.046,.017,5,10)
        .rotateX(-.65*side).rotateY(yaw).translate(...eye),'#b3884c');
    }
  }

  // A cut-down side curtain narrows the draught at the sleeping end.
  // Leave one end open and gather the edge against the side post.
  if(!stall||style!==3){
    const end=style===0||style===2?1:-1;
    const first=xyz.length/3;
    for(let j=0;j<=12;j++){
      const progress=j/12,t=.05+.95*progress;
      const back=cut(-1,end,t).p, front=cut(1,end,t).p;
      for(let i=0;i<=10;i++){
        const across=i/10, sweep=across*(.86-.46*progress);
        const fold=Math.sin(10*across+progress*.8)*Math.sin(across*Math.PI);
        const inset=progress*(.12*fold-.16*Math.sin(Math.PI*across));
        xyz.push(THREE.MathUtils.lerp(back[0],front[0],sweep)+end*cs*inset,
          THREE.MathUtils.lerp(back[1],front[1],sweep)-progress*(.125+.078*fold)*across,
          THREE.MathUtils.lerp(back[2],front[2],sweep)-end*sn*inset);
        flex.push(progress*progress*across*.83);
        c.copy(pigment).lerp(i===10?worn:hem,.34)
          .multiplyScalar(.51+fold*.19+.14*progress).toArray(rgb,rgb.length);
        if(i&&j){
          const k=first+j*11+i;
          indices.push(k-12,k-1,k,k-12,k,k-11);
        }
      }
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  const awning=new THREE.Mesh(mesh,new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:1}));
  awning.name='Sailcloth, patches and rolled hems';
  const bowl=new THREE.LatheGeometry([[0,0],[.20,.012],[.32,.16],[.32,.19],[.28,.18],[.14,.052],[0,.043]]
    .map(([a,b])=>new THREE.Vector2(a,b)),23);
  const bowlU=stall&&style===1?-.78:-.48;
  wood.add(bowl.translate(...at(bowlU,floor(bowlU,.16)-.02,.16)),'#935f43');
  foot(bowlU,.16,.238);
  if(stall){
    // Gorrik's last words give away the flour under the blue stall.
    const flour=style===1;
    const top=flour?.65:.37;
    const bag=new THREE.LatheGeometry([[0,0],[.25,.016],[.36,.125],[.35,top*.71],[.24,top],[.08,top+.095],
      [.14,top+.16],[.18,top+.19],[.11,top+.19],[0,top+.106]].map(([a,b])=>new THREE.Vector2(a,b)),24);
    const pos=bag.attributes.position;
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i),h=pos.getY(i),v=pos.getZ(i),a=Math.atan2(u,v);
      const f=1+(.022+.095*h)*Math.cos(5*a+h);
      pos.setXYZ(i,u*f-.105*h*h,h+.032*h*Math.sin(a*3),v*f*.83);
    }
    bag.computeVertexNormals();
    const seat=floor(.61,.29)-.024;
    wood.add(bag.translate(...at(.61,seat,.29)),flour?'#886c48':'#71563d',seat+.1);
    wood.add(new THREE.TorusGeometry(.083,.023,5,14).rotateX(Math.PI*.5)
      .translate(...at(.61-.105*(top+.095)**2,seat+top+.095,.29)),'#533824');
    foot(.61,.29,.36);
  }
  const frame=wood.mesh('Forks, lashings and an empty bowl');
  for(const part of [frame,awning]){
    const material=part.material as THREE.Material;
    material.userData.livingWood=true;
    material.userData.paintedRim=.036;
    part.castShadow=true;
  }
  // Contact at the pegs remains tight. The shelter casts a wider,
  // softer pool beneath the low side of the cloth.
  const outline:number[]=[];
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    const round=(x:number)=>Math.sign(x)*Math.pow(Math.abs(x),.47);
    const [px,,pz]=at(width*.93*round(Math.cos(a)),0,-.37+1.24*round(Math.sin(a)));
    outline.push(px,pz);
  }
  const shadow=rootShadow(prints,ground,[{outline,opacity:.52}]);shadow.name='Shelter footings';
  group.add(frame,awning,shadow);group.name='Patched shelter';
  const positions=mesh.getAttribute('position') as THREE.BufferAttribute;
  let last=-1;
  return {group,radius:width,height,update(time:number){
    if(Math.abs(time-last)<1/24)return;
    last=time;
    const gust=.2+.8*(.5+.5*Math.sin(time*1.31-style))**2;
    for(let i=0;i<positions.count;i++){
      const k=i*3,wind=gust*(.071*Math.sin(time*2.14-xyz[k]*1.2+style)+.026*Math.sin(time*3.17+xyz[k+2]*2))*flex[i];
      positions.setXYZ(i,xyz[k]+wind*.34*sn,xyz[k+1]+wind,xyz[k+2]+wind*.34*cs);
    }
    positions.needsUpdate=true;
  }};
}

/** A poor camp winds pliant hazel through rough stakes. An opening at the
 * hearth lets people pass firewood from the rear shelter without climbing it. */
export function cookyard(ground:(x:number,z:number)=>number,random:()=>number) {
  const paint=new Paint();
  const wood=(points:V3[],radii:number[],tint:string)=>
    paint.add(tube(points,radii,{segments:Math.max(5,points.length*2),radial:5}),tint);
  for(const [cx,cz,bearing,length,count] of [
    [-8.45,-27,-.42,5.2,7],[-3.0,-33,.23,5.6,6],[4.1,-30.5,.51,5.1,6],[7.23,-23.62,1.62,3.9,5],
  ]){
    const sideX=Math.cos(bearing),sideZ=Math.sin(bearing);
    const seats:V3[]=[];
    for(let i=0;i<count;i++){
      const u=(i/(count-1)-.5)*length,x=cx+u*sideX,z=cz+u*sideZ;
      const y=ground(x,z),lean=(random()-.5)*.25,height=.94+.32*random();
      seats.push([x,y,z]);
      wood([[x,y-.09,z],[x+.04,y+.54,z],[x+lean,y+height,z+.06]],
        [.061,.060,.032],i%3?'#5b4632':'#786044');
    }
    for(let row=0;row<4;row++){
      const switches=seats.map(([x,y,z],i):V3=>{
        const dir=(i+row)%2?1:-1;
        return [x-dir*sideZ*.094,y+.20+row*.155+.04*Math.sin(i*1.7+row),z+dir*sideX*.094];
      });
      wood(switches,switches.map((_,i)=>.040-i*.003),row%2?'#776047':'#65543b');
    }
  }
  // The banked coals sit between heat-cracked stones. Leave one side open for a cook.
  const x=0,z=-22;
  const ashes=new THREE.SphereGeometry(1,24,10),bed=ashes.attributes.position;
  for(let i=0;i<bed.count;i++){
    const px=bed.getX(i)*1.28,pz=bed.getZ(i)*1.03;
    bed.setXYZ(i,px,ground(px,z+pz)-.051+.146*bed.getY(i),z+pz);
  }
  ashes.computeVertexNormals();paint.add(ashes,'#291f20');
  for(let i=0;i<8;i++){
    const a=-.28+i*.73,rx=x+Math.cos(a)*1.03,rz=z+Math.sin(a)*.82,y=ground(rx,rz);
    const stone=new THREE.SphereGeometry(1,11,7);
    const pos=stone.getAttribute('position');
    for(let k=0;k<pos.count;k++){
      const sx=pos.getX(k),sy=pos.getY(k),sz=pos.getZ(k);
      const cap=Math.min(sy,.67+.14*sx-.09*sz);
      pos.setXYZ(k,sx*(.27+.048*Math.cos(a))+.068*cap,cap*.24,sz*.21);
    }
    stone.computeVertexNormals();stone.rotateY(-a).translate(rx,y+.055,rz);
    paint.add(stone,i%2?'#736756':'#675748',y+.03);
  }
  // An empty crock. Most of the ochre slip has been burned away at the
  // belly. A ring of clay survives above the soot and inside the lip.
  const py=ground(1.46,z+.25)-.035;
  const profile=[[0,0],[.23,0],[.245,.05],[.29,.07],[.37,.17],[.396,.27],[.39,.34],
    [.36,.39],[.337,.416],[.364,.436],[.37,.465],[.35,.489],[.32,.488],[.303,.456],
    [.304,.414],[.332,.348],[.334,.236],[.25,.13],[.16,.106],[0,.10]];
  const crock=new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),24);
  const paintPot=new Float32Array(crock.attributes.position.count*3),soot=new THREE.Color('#392529');
  const clay=new THREE.Color('#9b5938'),lip=new THREE.Color('#bd8453'),color=new THREE.Color();
  for(let i=0;i<crock.attributes.position.count;i++){
    const row=i%profile.length,a=Math.floor(i/profile.length)*Math.PI/12;
    const exposed=THREE.MathUtils.smoothstep(profile[row][1]+.02*Math.sin(4*a),.16,.38);
    color.copy(soot).lerp(clay,row>14?.19:exposed);
    if(row===8||row===11)color.lerp(lip,.6);
    color.toArray(paintPot,3*i);
  }
  crock.deleteAttribute('uv');crock.setAttribute('color',new THREE.BufferAttribute(paintPot,3));
  paint.painted(crock.translate(1.46,py,z+.25));
  for(const sign of [-1,1]){
    const side=1.46+sign*.37;
    wood([[side,py+.355,z+.20],[side+.09*sign,py+.34,z+.23],[side+.098*sign,py+.21,z+.29],
      [side,py+.17,z+.30]],[.041,.039,.034,.041],'#6e4030');
  }
  wood([[1.20,py+.51,z+.09],[1.42,py+.474,z+.25],[1.76,py+.534,z+.43],[2.05,py+.61,z+.60]],
    [.063,.045,.036,.047],'#996946');
  paint.add(new THREE.SphereGeometry(1,14,7).scale(.148,.038,.091).rotateY(-.58)
    .translate(1.19,py+.514,z+.09),'#ad8154');
  // The cook feeds the long pieces through the opening in the stone ring.
  // Their far ends rest on soil while the inner ends bridge the banked coals.
  for(const [ax,az,bx,bz,rise,radius] of [
    [-.82,-.40,.57,-.18,.13,.13],[-.91,.36,.55,.28,.11,.115],
    [-.46,-.51,.20,.58,.27,.095],[-.14,.76,.40,-.38,.26,.082],
  ]){
    const start:V3=[ax,ground(ax,z+az)+radius*.64,z+az];
    const end:V3=[bx,ground(bx,z+bz)+rise,z+bz];
    const middle:V3=[(ax+bx)*.5,(start[1]+end[1])*.5+.025,z+(az+bz)*.5];
    wood([start,middle,end],[radius,radius*.88,radius*.66],'#563f30');
    wood([middle,end],[radius*.91,radius*.69],'#382d29');
  }
  const mesh=paint.mesh('Woven windbreaks and the cook’s hearth');
  const mat=mesh.material as THREE.MeshStandardMaterial;
  mat.userData.paintedRim=.035;
  mat.userData.livingWood=true;
  mesh.castShadow=true;
  const bedShadow=rootShadow([],ground,[roundFootprint(1.46,z+.25,.37,.69),roundFootprint(0,z,1.12,.54)]);
  bedShadow.name='Soot beneath the hearth';
  mesh.add(bedShadow);
  return mesh;
}
