import { VALLEY_LIGHT_GLSL } from './ValleyLight.ts';
import * as THREE from 'three';
import type { ArtResources } from '../storybook.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { INK } from './InkPaint.ts';
import { soilSurface } from '../woodlandLayout.ts';
import { seededRandom } from '../forestSites.ts';

const turn=Math.PI*2;

/** Distant coppices. A pair of branches carry two uneven, overlapping
 * heads. Keep the gap between them open on the downhill side. The sides
 * turn with the viewer on the outer bend, so each head has a back too. */
function skylineTrees(position:number[],wash:number[],index:number[],brow:THREE.Vector3[]){
  const rand=seededRandom(2412);
  let layer=-1;
  const ring=(base:THREE.Vector3, bearing:number, width:number, height:number,
              rows:number[][], sides:number, depth:number)=>{
    const c=Math.cos(bearing),s=Math.sin(bearing),phase=rand()*turn;
    const start=position.length/3;
    for(let row=0;row<rows.length;row++){
      const [lean,lift,scale,tone]=rows[row];
      if(scale===0){
        const top=position.length/3;
        position.push(base.x+lean*height*c,base.y+height*lift,base.z+lean*height*s);
        wash.push(layer,tone,.5);
        for(let j=0;j<sides;j++)index.push(top-sides+j,top,top-sides+(j+1)%sides);
        break;
      }
      for(let j=0;j<sides;j++){
        const a=turn*j/sides;
        const r=width*scale*(1+.15*Math.sin(3*a+phase)+.067*Math.cos(a*5-phase));
        const u=lean*height+r*Math.cos(a),v=r*depth*Math.sin(a);
        const y=height*(lift+.065*scale*Math.sin(2*a+phase)+.042*scale*Math.cos(3*a-.47*phase));
        position.push(base.x+u*c-v*s,base.y+y,base.z+u*s+v*c);
        // A negative layer selects forest pigment in the same draw.
        wash.push(layer,tone,.5+.5*Math.sin(a+phase));
        if(row===0)continue;
        const p=start+(row-1)*sides+j,q=start+(row-1)*sides+(j+1)%sides;
        index.push(p,p+sides,q,q,p+sides,q+sides);
      }
    }
  };
  const leaf=[[0,-.32,.03,.05],[.01,-.22,.64,.1],[.04,-.046,1,.23],[.11,.19,.97,.54],[.25,.41,.63,.84],[.32,.55,0,1]];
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

  // In the low country we see below the brow, almost level with the
  // trunks on the other side of the water. Give those trees their own
  // bank in front of the ascending field. Each clump leaves a window
  // onto a second stand, further up and across the valley.
  for(let field=0;field<2;field++){
    layer=-2-field;
    const fen=field===0;
    const clusters=fen?25:29;
    for(let k=0;k<clusters;k++){
      const bearing=(k+rand()*.63+field*.6)*turn/clusters;
      const hollow=3.9*Math.sin(bearing*5+.9*field)+1.8*Math.cos(7*bearing);
      const reach=(fen?85:96)+hollow*.60;
      const count=2+Math.floor(rand()*4);
      const height=(fen?12:9)+4.6*rand();
      const breadth=.24+.12*rand();
      for(let i=0;i<count;i++){
        const a=bearing+i*(.043+.024*rand());
        const r=reach+1.28*Math.sin(a*16)+2.5*rand();
        const x=Math.sin(a)*r,z=-Math.cos(a)*r;
        const h=height*(.56+.25*rand()+.27*Math.sin(Math.PI*i/count));
        const root=new THREE.Vector3(x,soilSurface(x,z)-.17,z);
        const bow=.5+.5*Math.cos(27*a+h+field);
        const crouch=.5+.5*Math.sin(k*2.61+field);
        const yaw=a+(rand()-.5)*.92,lean=(rand()-.55)*.43;
        const side=lean>0 ? -1 : 1;
        const at=(u:number,v:number)=>root.clone().add(new THREE.Vector3(h*u*Math.cos(yaw),h*v,h*u*Math.sin(yaw)));
        const shoulder=.30+.16*rand()+.085*crouch,knee=lean*.31+side*(.065-.107*bow);
        ring(root,yaw,h*(.038+.021*rand()),h,[
          [0,-.13,2.53,.02],[0,.013,1.81,.03],[.008,.11,1.12,.12],
          [.53*knee,shoulder*.67,.91,.14],[knee,shoulder,.97,.13],
          [knee*.62+lean*.38,shoulder+.10,.61,.08],[lean*.82,.76,.48,.11],[lean,.91,.25,.05]
        ],6,1);
        const branch=side*(.22+.20*rand());
        ring(at(knee,shoulder),yaw,h*.043,h,[
          [0,-.047,1.11,.08],[.23*branch,.108,.88,.23],[.68*branch,.14+.13*bow,.55,.12],[branch,.33,.29,.10]
        ],5,.84);
        const w=h*breadth;
        ring(at(lean,.91),yaw,w,w*(.78+.40*rand()+.32*bow),leaf,9,.8);
        ring(at(knee+branch,shoulder+.31),yaw,w*(.67+.29*crouch),w*(.53+.44*bow),leaf,8,.86);
        ring(at(knee+branch*.63,shoulder+.27),yaw+.31,w*.51,w*.61,leaf,6,.86);
        ring(at(lean-side*.15,.84),yaw+.38,w*.61,w*.66,leaf,7,.9);
      }
    }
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
      // Cut saddles behind the east birches and the drowned chapel.
      // Mountains do not rise in parallel bands at a break in the wood.
      const valley=.79*rises(a,.89,.053)+.90*rises(a,2.13,.073);
      const crest=(spine+shoulder)*height*(layer===0?1-valley:1) + pass*saddle +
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
    vertexShader:`attribute vec3 wash;varying vec3 pigment;varying vec3 face;varying vec3 world;
      void main(){pigment=wash;face=normal;world=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=min(gl_Position.z,gl_Position.w*.99998);}`,
    fragmentShader:`${VALLEY_LIGHT_GLSL}
      uniform vec3 uAir;uniform float uDaylight;uniform vec3 uMoon;
      varying vec3 pigment;varying vec3 face;varying vec3 world;
      void main(){
        vec3 n=normalize(face);if(n.y<0.)n=-n;
        float ridge=max(0.,pigment.x),height=pigment.y;
        float facet=smoothstep(-.25,.63,dot(n,uMoon)*.72+.32*pigment.z);
        float wash=smoothstep(.19,.78,height);
        float shoulder=smoothstep(.32,.79,pigment.z+height*.18);
        float low=1.-smoothstep(.0,8.2,world.y);
        vec3 near=mix(vec3(.013,.025,.032),vec3(.006,.012,.016),wash);
        near*=.84+.26*shoulder+.18*low;
        vec3 far=mix(vec3(.020,.036,.054),vec3(.011,.022,.035),wash);
        vec3 night=mix(near,far,ridge)+uAir*(.10+.13*ridge);
        night*=.81+.24*facet+.065*height;
        vec3 daylight=mix(uAir*vec3(.38,.51,.48),uAir*vec3(.79,.85,.85),ridge);
        daylight*=.85+.15*facet+.09*height;
        vec3 paint=mix(night,daylight,uDaylight);
        if(pigment.x<0.) {
          float light=height*(.5+.5*facet);
          vec3 leaf=vec3(.006,.012,.017)+uAir*.10;
          if(pigment.x < -1.5){
            float back=step(2.5,-pigment.x);
            vec3 copse=mix(vec3(.003,.007,.009),vec3(.007,.014,.019),back);
            copse+=uAir*(.09+.03*back);
            leaf=copse;
            daylight*=.69+.17*back;
          }
          paint=mix(leaf*(.86+.35*light+.08*facet),daylight*(.84+.24*light),uDaylight);
        }
        // The first rising slope continues the foot of the valley. Without
        // this return a dark straight seam hangs above the distant floor.
        paint=valleyLight(paint,world,uAir,uDaylight);
        // At the first bend the crowns 75 m away admit small glimpses
        // of coppice another 25 m behind. Lose the far wood in the
        // same blue air as the oaks, keeping the high skyline distinct.
        vec3 sight=world-cameraPosition;
        float reach=length(sight);
        float hollow=1.-smoothstep(.034,.238,sight.y/max(reach,1.));
        float air=smoothstep(39.,108.,reach)*(.31+.36*hollow)*(1.-uDaylight);
        paint=mix(paint,uAir,air);
        gl_FragColor=vec4(paint,1.0);
        #include <colorspace_fragment>
      }`
  }));
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Wooded ridges beyond the Hushwood';return mesh;
}
