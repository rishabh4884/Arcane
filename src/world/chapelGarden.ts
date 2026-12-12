import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { tube, type V3 } from './rig/Body.ts';
import { seededRandom } from './forestSites.ts';
import { INK, INK_NOISE } from './render/InkPaint.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './render/CanopyLight.ts';
import { LANTERN_GLSL, groveLamps, SPELL_LIGHTS } from './LanternLighting.ts';
import { woodlandWindGLSL } from './render/woodlandWind.ts';
import { fracture, fractureMask } from './fx/fracture.ts';

type Ground=(x:number,z:number)=>number;

export function chapelPaint(time:{value:number},garden=false) {
  return new THREE.ShaderMaterial({
    vertexColors:true,side:THREE.DoubleSide,
    defines:{GARDEN:garden?1:0},
    uniforms:{...INK,...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,
      uTime:time,uAir:FIGURE_LIGHT.uAir,uFracture:fracture},
    vertexShader:`
      varying vec3 n,world,mark,albedo;
      uniform float uTime;
      ${woodlandWindGLSL}
      void main(){
        n=normalize(mat3(modelMatrix)*normal);
        world=(modelMatrix*vec4(position,1.)).xyz;
        mark=position;
        albedo=color;
        #if GARDEN
          float h=max(0.,position.y-.23);
          float gust=woodlandWind(world.xz,uTime-h*.33);
          world.xz+=vec2(.061,.054)*gust*h*h;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 n,world,mark,albedo;
      uniform vec3 uMoonDir,uFillDir,uAir;
      uniform float uDaylight;
      ${LANTERN_GLSL}
      ${CANOPY_LIGHT_GLSL}
      ${INK_NOISE}
      ${fractureMask}
      void main(){
        #if GARDEN
          if(insideFracture(world.xz)) discard;
        #endif
        vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
        float direct=moonThroughWood(world+normal*.08);
        float facing=dot(normal,uMoonDir);
        float grain=ipNoise(mark*vec3(1.43,3.38,1.62));
        float broken=ipNoise(mark*vec3(2.43,1.8,2.32)+grain);
        float light=smoothstep(.03,.68,facing+.18*(grain-.5))*direct;
        vec3 fill=mix(vec3(.104,.151,.18),vec3(.241,.275,.306),smoothstep(-.66,.47,dot(normal,uFillDir)));
        vec3 col=albedo*(fill+vec3(.28,.32,.34)*light);
        #if GARDEN
          col*=.85+.18*smoothstep(.07,.76,mark.y);
          float brush=smoothstep(.39,.58,grain*.65+broken*.35);
          col*=mix(.78+.27*brush,1.,smoothstep(.05,.35,mark.y));
        #else
          // A bank of old flood stains lies under the dry face. Copper
          // ornaments and timber hold their own colour in the same light.
          float rock=1.-smoothstep(.018,.057,albedo.r-albedo.g);
          float moss=smoothstep(.44,.67,grain*.65+.35*broken+.16*normal.y);
          float wet=1.-smoothstep(.10,.79,mark.y+.36*(broken-.5));
          col*=1.-.37*wet;
          col*=.75+.25*smoothstep(.35,.48,grain*.54+broken*.46);
          col=mix(col,col*vec3(.52,.73,.52),rock*moss*.79);
          float up=smoothstep(.4,.94,normal.y);
          col+=up*rock*(.29+.71*direct)*vec3(.013,.021,.020);
          // Restrict warm light to the cut brass lily and its two buds.
          float brass=smoothstep(.061,.117,albedo.r-albedo.b)*step(.18,albedo.g);
          col+=brass*albedo*vec3(.39,.28,.18)*(.47+.53*direct);
        #endif
        col+=albedo*(spellIllumination(world,normal)+vec3(1.18,.64,.26)*lanternIllumination(world,normal));
        col+=albedo*uDaylight*.4;
        float air=1.-exp(-max(length(cameraPosition-world)-7.,0.)/51.);
        gl_FragColor=vec4(mix(col,uAir,air),1.);
        #include <colorspace_fragment>
      }`
  });
}

/** Find the actual shoreline on this hillside. A rolled lip of exposed
 * mud bridges the triangles at the water edge and supports the reed beds. */
export function chapelGarden(ground:Ground, time:{value:number}) {
  const rng=seededRandom(31592), paint=new Paint(), bands=96;
  function edge(a:number) {
    const x=Math.cos(a),z=Math.sin(a);
    let lo=0,hi=4.1;
    for(let i=0;i<12;i++) {
      const r=.5*(lo+hi);
      if(ground(x*r-.33,z*r+2.58)>0)hi=r;else lo=r;
    }
    return hi;
  }
  const shore=Array.from({length:bands},(_,i)=>edge(i*Math.PI*2/bands));
  const sample=(i:number)=>shore[(i+bands)%bands];
  const xyz:number[]=[],idx:number[]=[],color:number[]=[];
  const pigments=['#212122','#423932','#62523c','#544533','#38392b','#393327','#27241e'].map(v=>new THREE.Color(v));
  const rows=pigments.length;
  for(let i=0;i<bands;i++) {
    const a=i*Math.PI*2/bands;
    const r=.28*sample(i)+.22*(sample(i-2)+sample(i+2))+.14*(sample(i-4)+sample(i+4));
    const fold=Math.cos(a*5+.46*Math.sin(a*3))*.5+.5;
    const tongue=.16+.13*Math.cos(a*7)+.29*fold*fold+.11*Math.sin(a*13);
    const lip=.022+.075*fold;
    const offsets=[-tongue-.12,-tongue*.83,-tongue*.62,-tongue*.17,.09,.26+.24*fold,.54+.42*fold];
    for(let j=0;j<rows;j++){
      const x=-.33+Math.cos(a)*(r+offsets[j]),z=2.58+Math.sin(a)*(r+offsets[j]);
      const base=ground(x,z);
      const y=[-.095,.006,.017,lip,Math.max(base+.015,lip+.012),base-.014+.043*Math.cos(7*a),base-.09][j];
      xyz.push(x,y,z);
      const c=pigments[j];
      const value=.64+.30*fold+.065*Math.cos(a*13);
      color.push(c.r*value,c.g*value,c.b*value);
      if(j>0) {
        const k=i*rows+j,q=((i+1)%bands)*rows+j;
        idx.push(k-1,q-1,k,k,q-1,q);
      }
    }
  }
  const bank=new THREE.BufferGeometry();
  bank.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  bank.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  bank.setIndex(idx);bank.computeVertexNormals();
  const garden=new THREE.Group();garden.name='Flood line and wild iris';
  const material=chapelPaint(time,true);
  garden.add(new THREE.Mesh(bank,material));

  // A current has pushed the loose pads up against the reeds. The split
  // opens into a cupped rim on the side that is lifting out of the water.
  for(const [a,reach,r,roll] of [[2.31,.88,.32,2.1],[2.04,.73,.17,.9],[2.19,1.24,.23,4.1],
    [1.86,.84,.13,3.1],[.12,.80,.29,2.55],[.41,.62,.16,5.2]]){
    const d=edge(a)-reach,x=-.33+Math.cos(a)*d,z=2.58+Math.sin(a)*d;
    const vertices=[x,.012,z],indices:number[]=[];
    for(let i=0;i<=19;i++){
      const u=i/19,az=roll+.20+5.9*u;
      const radius=r*(.92+.09*Math.sin(az*3)+.07*Math.cos(az*4));
      vertices.push(x+Math.cos(az)*radius,.015+.045*Math.pow(Math.abs(2*u-1),5),z+.85*Math.sin(az)*radius);
      if(i)indices.push(0,i+1,i);
    }
    const pad=new THREE.BufferGeometry();
    pad.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    pad.setIndex(indices);pad.computeVertexNormals();
    paint.add(pad,r>.22?'#526340':'#69714e');
  }
  // Bedding planes washed free of mud along the lower lip.
  for(const [a,span,height,exposure] of [[1.48,.54,.21,.02],[1.67,.32,.14,-.22],
    [1.33,.19,.07,.22],[.72,.42,.16,-.21],[3.03,.29,.25,-.1],[3.17,.18,.13,-.21]]){
    const d=edge(a)+exposure,x=-.33+Math.cos(a)*d,z=2.58+Math.sin(a)*d;
    const stone=new THREE.SphereGeometry(1,9,6);
    const p=stone.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=p.getX(i),v=p.getY(i),w=p.getZ(i);
      p.setXYZ(i,u+.2*v,.74*Math.min(.78,v*1.2)+.2*u-.11*w,w*(.81+.21*v));
    }
    stone.computeVertexNormals();
    paint.add(stone.scale(span,height*1.55,span*.81).rotateY(1.96-a)
      .translate(x,Math.max(-.03,ground(x,z))-.037,z),'#666855',.046);
  }

  // Folded leaves spring from a common sheath. Only the two tallest
  // clumps flower, echoing the brass iris carved above the missing bell.
  function blade(x:number,y:number,z:number,a:number,h:number,reach:number,w:number,bend:number,c:string) {
    const p:number[]=[],tri:number[]=[];
    for(let i=0;i<=7;i++){
      const t=i/7,l=reach*(.38*t+.62*t*t),r=w*Math.pow(Math.sin(.29+t*(Math.PI-.29)),.73);
      const u=x+Math.cos(a)*l,v=z+Math.sin(a)*l;
      const rise=y+h*(t*1.5-t*t*.5-bend*t*t*t);
      const roll=a+.44*t*t;
      for(const side of [-1,0,1]) p.push(u-side*r*Math.sin(roll),rise-Math.abs(side)*r*.47,v+side*r*Math.cos(roll));
      if(i)for(let j=0;j<2;j++){
        const k=i*3+j;tri.push(k-3,k,k+1,k-3,k+1,k-2);
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(tri);g.computeVertexNormals();paint.add(g,c);
  }
  for(const [angle,length,num] of [[.37,.82,7],[.93,.48,3],[1.26,.39,2],[2.15,.63,6],[2.68,1.07,5],[3.04,.55,3],[5.91,.64,4]]){
    for(let k=0;k<num;k++){
      const a=angle+k*.086,rad=edge(a)-.12+.5*rng();
      const x=Math.cos(a)*rad-.33,z=Math.sin(a)*rad+2.58,y=Math.max(0,ground(x,z))-.064;
      const h=length*(.69+.48*rng());
      for(let j=0;j<7;j++){
        const az=a+j*2.39,b=.01+.48*rng();
        blade(x,y,z,az,h*(.6+.54*rng()),h*(.16+1.02*b),.033+.034*rng(),b,j%3?'#435546':'#657052');
      }
      if(k===1 && length>.78){
        const stem:V3=[x+.17,y+h*1.10,z-.056];
        paint.add(tube([[x,y,z],[x+.09,y+h*.62,z-.012],stem],[.023,.018,.014],{radial:6,segments:7}),'#77784d');
        for(let j=0;j<6;j++)blade(...stem,j*2.4,j%2?.145:.22,j%2?.173:.060,.056,j%2?.76:.018,j%2?'#c6a453':'#ebc776');
      }
    }
  }
  const plants=paint.mesh('The last yellow flags');
  (plants.material as THREE.Material).dispose();plants.material=material;
  garden.add(plants);
  return garden;
}
