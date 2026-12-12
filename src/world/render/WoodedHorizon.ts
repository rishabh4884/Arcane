import * as THREE from 'three';
import type { ArtResources } from '../storybook.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { INK } from './InkPaint.ts';
import { seededRandom } from '../forestSites.ts';

const turn=Math.PI*2;

/** Distant coppices. A pair of branches carry two uneven, overlapping
 * heads. Keep the gap between them open on the downhill side. The sides
 * turn with the viewer on the outer bend, so each head has a back too. */
function skylineTrees(position:number[],wash:number[],index:number[],brow:THREE.Vector3[]){
  const rand=seededRandom(2412);
  const ring=(base:THREE.Vector3, bearing:number, width:number, height:number,
              rows:number[][], sides:number, depth:number)=>{
    const c=Math.cos(bearing),s=Math.sin(bearing),phase=rand()*turn;
    const start=position.length/3;
    for(let row=0;row<rows.length;row++){
      const [lean,lift,scale,tone]=rows[row];
      if(scale===0){
        const top=position.length/3;
        position.push(base.x+lean*height*c,base.y+height*lift,base.z+lean*height*s);
        wash.push(-1,tone,.5);
        for(let j=0;j<sides;j++)index.push(top-sides+j,top,top-sides+(j+1)%sides);
        break;
      }
      for(let j=0;j<sides;j++){
        const a=turn*j/sides;
        const r=width*scale*(1+.15*Math.sin(3*a+phase));
        const u=lean*height+r*Math.cos(a),v=r*depth*Math.sin(a);
        const y=height*(lift+.07*scale*Math.sin(2*a+phase));
        position.push(base.x+u*c-v*s,base.y+y,base.z+u*s+v*c);
        // A negative layer selects forest pigment in the same draw.
        wash.push(-1,tone,.5+.5*Math.sin(a+phase));
        if(row===0)continue;
        const p=start+(row-1)*sides+j,q=start+(row-1)*sides+(j+1)%sides;
        index.push(p,p+sides,q,q,p+sides,q+sides);
      }
    }
  };
  const leaf=[[0,-.27,.02,.05],[0,-.14,.93,.1],[.10,.13,1,.46],[.31,.39,.59,.86],[.34,.49,0,1]];
  for(let i=2;i<brow.length-2;){
    const count=2+Math.floor(4*rand());
    for(let j=0;j<count&&i<brow.length-2;j++,i+=3+Math.floor(rand()*4)){
      const base=brow[i];
      // The two ends of a copse fall away into the neighbouring gully.
      const h=(5+rand()*5)*(j===0||j===count-1 ? .75:1);
      const w=h*(.33+.18*rand()),side=rand()>.5?1:-1;
      const a=turn*i/brow.length+(rand()-.5)*.86;
      const tip=(u:number,v:number)=>new THREE.Vector3(base.x+Math.cos(a)*h*u,base.y+h*v,base.z+Math.sin(a)*h*u);
      ring(base,a,h*.083,h,[[0,-.32,1.7,0],[.05,.39,1,.09],[-.19*side,.87,.52,.04]],5,1);
      ring(tip(.05,.36),a,h*.056,h,[[0,0,1,.04],[.32*side,.32,.66,.05]],4,.9);
      ring(tip(-.19*side,.88),a,w,w,leaf,8,.83);
      ring(tip(.05+.33*side,.68),a,w*.75,w*.85,leaf,7,.92);
    }
    i+=5+Math.floor(rand()*10);
  }
}

/** Hills beyond the walkable wood. The low saddle is where the fen drains.
 * The higher folded country to its west stays in the same place on a return walk. */
export function woodedHorizon(art:ArtResources):THREE.Mesh {
  const position:number[]=[], wash:number[]=[], index:number[]=[];
  const brow:THREE.Vector3[]=[];
  const stations=512, folds=[0,.28,.56,.80,1];
  const rises=(a:number,centre:number,width:number)=>Math.exp((Math.cos(a-centre)-1)/width);
  for(let layer=0;layer<3;layer++){
    const start=position.length/3;
    for(let i=0;i<=stations;i++){
      const a=(i%stations)/stations*turn, co=Math.cos(a),si=Math.sin(a);
      // The north pass is seen between the posts of the old gate. Let the
      // first slope fall away so the second and third can cross behind it.
      const pass=rises(a,.27,.109);
      const spine = 7+layer*2.9 + rises(a,-1.9+layer*.19,.16)*(12+layer*4)
        + rises(a,.53+layer*.14,.20)*(8+layer*3) + rises(a,2.33-layer*.1,.12)*10;
      const shoulder=3.6*Math.sin(3*a+layer*.9)+1.6*Math.cos(7*a-layer*1.7);
      const distance=103+layer*35+8*Math.sin(2*a+layer)+4*Math.cos(5*a+layer*.91);
      const groves=.5+.5*Math.sin(7*a+.8*Math.sin(3*a)+layer);
      // The nearest ridge breaks into little asymmetric wooded heads. Far
      // summits only carry the broad wash of rock; the two don't share a contour.
      const knuckles=Math.abs(Math.sin(a*61+2*Math.cos(13*a)+layer))*.8
        +Math.sin(a*28+1.4*Math.cos(9*a));
      const height=layer===0 ? .74-.48*pass : layer===1 ? 1-.30*pass : 1;
      const saddle=layer===1 ? 2.7*Math.sin(a*15+.4) : layer===2 ? 5.5*Math.cos(10*a+.42) : 0;
      const crest=(spine+shoulder)*height + pass*saddle +
        (layer<2?(1.5-layer*.45)*groves*knuckles:Math.sin(a*14+.7)*1.3);
      for(const v of folds){
        const spur=3.8*Math.cos(8*a-layer+v*2)+1.4*Math.sin(21*a+.9*v);
        const r=distance-(1-v)*(17+3*layer+spur);
        const y=-7+v*(crest+7)+(1-v)*v*(spur-3.2);
        position.push(si*r,y,-co*r);
        if(layer===0&&v===1&&i<stations)brow.push(new THREE.Vector3(si*r,y,-co*r));
        wash.push(layer/2,v,.5+.5*Math.cos(8*a+v*1.8-layer));
      }
      if(i===stations)continue;
      for(let row=0;row<folds.length-1;row++){
        const p=start+i*folds.length+row,next=p+folds.length;
        index.push(p,p+1,next,next,p+1,next+1);
      }
    }
  }
  skylineTrees(position,wash,index,brow);
  const geometry=art.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('wash',new THREE.Float32BufferAttribute(wash,3));
  geometry.setIndex(index);geometry.computeVertexNormals();
  const material=art.material(new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{uAir:FIGURE_LIGHT.uAir,uDaylight:INK.uDaylight,uMoon:INK.uMoonDir},
    vertexShader:`attribute vec3 wash;varying vec3 pigment;varying vec3 face;
      void main(){pigment=wash;face=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=min(gl_Position.z,gl_Position.w*.99998);}`,
    fragmentShader:`uniform vec3 uAir;uniform float uDaylight;uniform vec3 uMoon;
      varying vec3 pigment;varying vec3 face;
      void main(){
        vec3 n=normalize(face);if(n.y<0.)n=-n;
        float ridge=max(0.,pigment.x),height=pigment.y;
        float facet=smoothstep(-.25,.63,dot(n,uMoon)*.72+.32*pigment.z);
        float wash=smoothstep(.19,.78,height);
        vec3 near=mix(vec3(.006,.013,.016),vec3(.007,.014,.017),wash);
        vec3 far=mix(vec3(.014,.025,.034),vec3(.013,.023,.034),wash);
        vec3 night=mix(near,far,ridge)+uAir*(.10+.13*ridge);
        night*=.81+.24*facet+.065*height;
        vec3 daylight=mix(uAir*vec3(.38,.51,.48),uAir*vec3(.79,.85,.85),ridge);
        daylight*=.85+.15*facet+.09*height;
        vec3 paint=mix(night,daylight,uDaylight);
        if(pigment.x<0.) {
          vec3 leaf=near+uAir*.10;
          float light=height*(.5+.5*facet);
          paint=mix(leaf*(.88+.24*light),daylight*(.84+.24*light),uDaylight);
        }
        gl_FragColor=vec4(paint,1.0);
        #include <colorspace_fragment>
      }`
  }));
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Wooded ridges beyond the Hushwood';return mesh;
}
