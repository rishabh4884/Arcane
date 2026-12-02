import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { terrainHeight, seededRandom } from '../spatial.ts';
import { INK, INK_NOISE } from '../render/InkPaint.ts';
import { FIGURE_LIGHT } from '../rig/figureMaterial.ts';
import { SPELL_LIGHTS, SPELL_LIGHT_GLSL } from '../LanternLighting.ts';
import { fbm3 } from '../rig/Body.ts';

const tau = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
type Point = [number,number,number];
const fault = new THREE.Vector3(.76,-.23,.61).normalize();
const faultD=.13;
// Supporting planes of the original mass. Both fragments have the same iron skin before
// the front fragment slips down the fault. Plane distances are measured in metres.
const planes: [Point,number][] = [
  [[-.93,.26,.19],1.52],[[.92,-.29,.20],1.48],[[.70,.64,-.28],1.48],
  [[-.56,.82,.16],1.02],[[-.13,.94,-.31],1.37],[[.22,.86,.46],1.11],
  [[.42,.23,.87],1.10],[[-.32,-.12,.94],.96],[[-.57,.38,-.73],1.20],
  [[-.04,-.09,-1],1.05],[[.78,.16,-.63],1.56],[[.13,-.96,-.19],.91],
  [[-.51,-.78,.34],1.01],[[.49,-.65,.57],.99],
];
const depressions:[Point,number,number][]=[
  [[-.74,.66,.77],.33,.108],[[-.96,.21,.64],.25,.077],[[-.36,.18,.91],.28,.073],
  [[.62,1,-.06],.34,.113],[[.17,1.07,.45],.24,.078],[[1.22,.23,.50],.23,.061],
  [[-.49,.98,-.3],.36,.084],[[1.26,-.17,-.64],.42,.095],[[-.32,.6,-.94],.26,.075],
];
const coal=new THREE.Color('#504f4e'), bakedEarth=new THREE.Color('#876953'),
  shale=new THREE.Color('#7b8182'), midnight=new THREE.Color('#504654'), dusk=new THREE.Color('#68537b');
const slip=new THREE.Matrix4().compose(new THREE.Vector3(.16,-.26,.12),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(.04,.07,-.13)),new THREE.Vector3(1,1,1));

// Iron and quartz take the wood's light. The rough crust only catches a little sky at
// grazing angles. The thinner mineral edges carry the last cool light of the fall.
const rockPlanes=planes.map(([normal,d])=>{
  const n=new THREE.Vector3(...normal).normalize();
  return new THREE.Vector4(n.x,n.y,n.z,d);
});
function meteorPaint(mineral=false,otherHalf=0){
  return new THREE.ShaderMaterial({vertexColors:true,side:mineral?THREE.DoubleSide:THREE.FrontSide,
    defines:otherHalf?{PAIR_SHADOW:1}:{},
    uniforms:{...INK,...SPELL_LIGHTS,uAir:FIGURE_LIGHT.uAir,mineral:{value:mineral?1:0},
      otherFromWorld:{value:new THREE.Matrix4()},limits:{value:rockPlanes},cut:{value:new THREE.Vector4(
        fault.x*otherHalf,fault.y*otherHalf,fault.z*otherHalf,faultD*otherHalf)}},

    vertexShader:`
      varying vec3 pointW;varying vec3 normalW;varying vec3 pigment;varying vec3 rest;
      varying float shelter;
      #ifdef PAIR_SHADOW
        uniform mat4 otherFromWorld;
        uniform vec4 limits[14],cut;
        uniform vec3 uFillDir;
        void clipRay(vec4 plane,vec3 origin,vec3 dir,inout float enter,inout float leave){
          float den=dot(plane.xyz,dir),distance=plane.w-dot(plane.xyz,origin);
          if(abs(den)<.0001){if(distance<0.)leave=-1.;}
          else if(den>0.)leave=min(leave,distance/den);
          else enter=max(enter,distance/den);
        }
      #endif
      void main(){
        vec4 p=vec4(position,1.);vec3 n=normal;
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
        #endif
        rest=position;p=modelMatrix*p;pointW=p.xyz;normalW=normalize(mat3(modelMatrix)*n);pigment=color;
        shelter=0.;
        #ifdef PAIR_SHADOW
          vec3 origin=(otherFromWorld*vec4(pointW+normalW*.042,1.)).xyz;
          vec3 dir=mat3(otherFromWorld)*uFillDir;
          float enter=.02,leave=4.;
          for(int i=0;i<14;i++)clipRay(limits[i],origin,dir,enter,leave);
          clipRay(cut,origin,dir,enter,leave);
          shelter=smoothstep(0.,.13,leave-enter)*(1.-smoothstep(.2,2.8,enter));
        #endif
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,fragmentShader:`
      varying float shelter;
      uniform vec3 uFillDir,uMoonDir,uShadeColor,uLitColor,uMidColor,uRimColor,uAir,uInk;uniform float mineral;
      varying vec3 pointW;varying vec3 normalW;varying vec3 pigment;varying vec3 rest;
      ${SPELL_LIGHT_GLSL}
      ${INK_NOISE}
      void main(){
        vec3 n=normalize(normalW);float d=dot(n,uFillDir);
        vec3 shade=mix(uShadeColor,vec3(.14,.16,.18),.15);
        vec3 mid=uMidColor;
        vec3 lit=uLitColor;
        vec3 paint=pigment;
        if(mineral<.5){
          vec3 p=rest;
          float broad=ipFbm(p*2.4+vec3(11.,3.,7.));
          float brush=ipNoise(p*vec3(2.5,4.5,1.9)+vec3(2.,8.6,5.3));
          // Three branching cooling cracks, partly sealed with glass. Their broad dark interiors
          // and narrow upturned lips follow the same rest surface through flight and impact.
          float crest=.49*p.x+p.y-.28*p.z+(broad-.45)*.48;
          float branch=.74*p.x-.40*p.y+.42*p.z+(broad-.45)*.63;
          float line=min(abs(crest-.32),min(abs(crest+.39)*1.23,abs(branch-.20)+max(0.,-.18-crest)*.8));
          float aa=max(.002,fwidth(line)*.65);
          float fissure=1.-smoothstep(.008-aa,.018+aa,line);
          float lip=(1.-smoothstep(.018,.047+aa,line))*(1.-fissure);
          float dryBrush=smoothstep(.51,.56,brush)*smoothstep(.49,.55,broad);
          float lower=1.-smoothstep(-.52,.12,p.y+(broad-.45)*.38);
          paint*=.84+.17*smoothstep(.43,.48,broad)-.32*lower;
          paint=mix(paint,vec3(.028,.031,.039),fissure*.88);
          paint+=pigment*(.34*lip+.18*dryBrush);
        }
        if(mineral>.5){
          float zone=.6*rest.x+rest.y+.18*rest.z+.04*ipNoise(rest*6.);
          float band=1.-smoothstep(.014,.044+fwidth(zone),abs(zone-1.43));
          float veil=smoothstep(.42,.70,ipNoise(rest*vec3(6.,1.5,5.)));
          paint=mix(paint,vec3(.19,.078,.28),.21*veil);
          paint+=vec3(.081,.044,.094)*band;
        }
        float edge=max(.015,1.4*fwidth(d));
        float stroke=ipNoise(rest*2.1+vec3(1.,14.,2.))*.07;
        float litBand=smoothstep(.02-edge,.02+edge,d+stroke);
        float topBand=smoothstep(.63-edge,.63+edge,d+stroke);
        vec3 c=paint*mix(shade,mix(mid,lit,topBand),litBand);
        float sky=clamp(dot(n,uMoonDir),0.,1.)*pow(1.-abs(dot(normalize(cameraPosition-pointW),n)),2.);
        float edgeLight=smoothstep(.36,.46,sky)*(.22+.16*mineral);
        c=mix(c,paint*.56+uRimColor*.22,edgeLight);
        c=mix(c,paint*shade,.53*shelter);
        c+=vec3(.041,.016,.079)*mineral*.34;
        c+=pigment*spellIllumination(pointW)*.85;
        float air=(1.-exp(-max(0.,distance(cameraPosition,pointW)-7.)/65.))*.82;
        gl_FragColor=vec4(mix(c,uAir,air),1.);
        #include <colorspace_fragment>
      }`});
}
// An opaque ink shell respects the depth of trees and passing creatures. Keep the line
// thinner than a character's on broad rock and thinner again around the mineral blades.
function oreContour(geometry:THREE.BufferGeometry,width:number){
  const ink=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{uInk:INK.uInk,
    uResolution:INK.uResolution,uWidth:{value:width}},vertexShader:`
      uniform vec2 uResolution;uniform float uWidth;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.),clip=projectionMatrix*view;
        vec3 n=normalize(normalMatrix*normal); vec2 wind=n.xy;
        clip.xy+=wind*clip.w*uWidth*2./max(vec2(1.),uResolution);
        gl_Position=clip;
      }`,fragmentShader:`
      uniform vec3 uInk;
      void main(){gl_FragColor=vec4(uInk*.77+vec3(.012,.012,.016),1.);
        #include <colorspace_fragment>
      }`});
  return new THREE.Mesh(geometry,ink);
}
function shearRelief(y:number,z:number){
  return .125*Math.sin(3.4*y+z*3.8)+.052*Math.sin(y*7.6-z*4)+.024*Math.sin(z*13-y*6);
}

function ironFragment(front:boolean){
  const bounds=planes.map(([n,d])=>({n:new THREE.Vector3(...n).normalize(),d}));
  bounds.push({n:fault.clone().multiplyScalar(front?-1:1),d:front?-faultD:faultD});
  // Snap the thumbprints to the actual crust before cutting it. Otherwise a depression
  // specified just inside a wide face can disappear from the rendered stone altogether.
  const pits=depressions.concat([
    [[.47,.39,.89],.31,.135],[[.88,.13,.73],.22,.100],[[.72,-.29,.75],.26,.121],
    [[1.36,.40,.45],.29,.108],[[1.27,-.18,.57],.17,.072],[[.16,.06,.96],.16,.080],
    [[-.72,-.13,.93],.19,.087],[[-.20,.44,.95],.175,.075],
  ]).map(([direction,radius,depth])=>{
    const ray=new THREE.Vector3(...direction).normalize();
    const t=Math.min(...bounds.slice(0,-1).map(({n,d})=>n.dot(ray)>.001?d/n.dot(ray):Infinity));
    return {centre:ray.multiplyScalar(t),radius,depth};
  });
  const origin=front?new THREE.Vector3(.56,-.09,.40):new THREE.Vector3(-.58,.14,-.39);
  const raw=new THREE.IcosahedronGeometry(1,27);raw.deleteAttribute('uv');raw.deleteAttribute('normal');
  const g=mergeVertices(raw);raw.dispose();
  const vertices=g.attributes.position as THREE.BufferAttribute,paint=new Float32Array(vertices.count*3);
  const direction=new THREE.Vector3(),p=new THREE.Vector3(),pigment=new THREE.Color();
  for(let i=0;i<vertices.count;i++){
    direction.fromBufferAttribute(vertices,i);
    let nearest=Infinity,face=0;
    for(let j=0;j<bounds.length;j++){
      const {n,d}=bounds[j],aim=direction.dot(n);
      if(aim<=0)continue;
      const hit=(d-origin.dot(n))/aim;
      if(hit<nearest){nearest=hit;face=j;}
    }
    p.copy(origin).addScaledVector(direction,nearest);
    const fresh=face===bounds.length-1;
    // Broad surface-anchored strokes follow the metal's flow around the nose.
    const x=p.x,y=p.y,z=p.z;
    const wash=fbm3(x*1.7+11,y*1.2,z*1.4);
    const layer=y+.29*x-.23*z+.085*Math.sin(x*3.5+z*2)+.055*wash;
    const flake=Math.abs(layer*3.5+.3*Math.sin(3*x-z)-Math.round(layer*3.5+.3*Math.sin(3*x-z)));
    if(fresh){
      pigment.copy(midnight).lerp(shale,.19+.41*wash).lerp(dusk,.48*(1-smooth(flake,.02,.13)));
      p.addScaledVector(direction,-.018*(1+Math.sin(16*layer+wash*1.7))-.025*wash);
    }else{
      let dint=0;
      for(const {centre,radius,depth} of pits){
        const r=Math.hypot((x-centre.x)*.83,y-centre.y,(z-centre.z)*1.09)/radius;
        if(r<1.18)dint+=depth*((1-smooth(r,.31,1))-.17*Math.exp(-((r-.87)**2)/.022));
      }
      const crust=fbm3(x*2.1+13,y*3.3-z*.7,z*2.4);
      pigment.copy(coal).lerp(shale,.14+.29*wash)
        .lerp(bakedEarth,.39*smooth(crust,.39,.68)+Math.min(.28,dint*2));
      pigment.multiplyScalar(.84+.21*wash-.20*(1-smooth(flake,.018,.076))-1.55*dint);
      const distance=Math.abs(fault.dot(p)-faultD);
      pigment.lerp(dusk,(1-smooth(distance,.018,.095))*.65);
      p.addScaledVector(direction,-dint+.068*(wash-.52)+.031*(crust-.5));
    }
    p.addScaledVector(fault,shearRelief(y,z)*(1-smooth(Math.abs(fault.dot(p)-faultD),.10,.65)));
    pigment.toArray(paint,i*3);vertices.setXYZ(i,p.x,p.y,p.z);
  }
  g.setAttribute('color',new THREE.BufferAttribute(paint,3));g.computeVertexNormals();
  return g;
}

/** Twinned quartz blades grow from one buried vein exposed by the shear. Their enamel
 * is dark at the roots. Only the thin fracture edges and a few broken tips take light. */
function crystalVein(){
  const geometry:THREE.BufferGeometry[]=[],tips:THREE.Vector3[]=[];
  const rand=seededRandom(427),black=new THREE.Color('#473e50'),wine=new THREE.Color('#79548c'),
    plum=new THREE.Color('#956bac'),silver=new THREE.Color('#bca5cc');
  function blade(anchor:THREE.Vector3,axis:THREE.Vector3,length:number,width:number,broken:boolean) {
    axis.normalize();
    const wide=new THREE.Vector3(0,0,1).cross(axis).normalize(),thin=axis.clone().cross(wide);
    const lean=width*(rand()-.5),crown=anchor.clone().addScaledVector(axis,length).addScaledVector(wide,lean);
    const phase=rand()*.7, pos:number[]=[],col:number[]=[];
    const rings=Array.from({length:4},()=>[] as THREE.Vector3[]);
    for(let i=0;i<6;i++){
      const a=i*tau/6+phase,edge=wide.clone().multiplyScalar(Math.cos(a)*width)
        .addScaledVector(thin,Math.sin(a)*width*.62);
      rings[0].push(anchor.clone().addScaledVector(edge,.67));
      rings[1].push(anchor.clone().addScaledVector(axis,length*.30).addScaledVector(edge,.97));
      rings[2].push(anchor.clone().addScaledVector(axis,length*(.69+.08*Math.cos(a))).add(edge));
      rings[3].push(crown.clone().addScaledVector(edge,broken?.59:.09).addScaledVector(axis,broken?width*.65*Math.cos(a):0));
    }
    function tri(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,color:THREE.Color){
      for(const p of [a,b,c]){pos.push(p.x,p.y,p.z);col.push(color.r,color.g,color.b);}
    }
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      for(let k=0;k<3;k++){
        const color=(k===0?black:k===1?wine:plum).clone().lerp(k===2?silver:plum,
          i===2?(k===2?.73:.49):.06+.12*rand());
        tri(rings[k][i],rings[k][j],rings[k+1][i],color);
        tri(rings[k+1][i],rings[k][j],rings[k+1][j],color);
      }
      tri(rings[3][i],rings[3][j],crown,broken?plum:silver);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();geometry.push(g);
    if(length>.45)tips.push(crown);
  }
  // Coordinates lie in the fracture plane. The roots start inside its unbroken side.
  const vein=(y:number,z:number)=>new THREE.Vector3((faultD-fault.y*y-fault.z*z)/fault.x,y,z)
    .addScaledVector(fault,shearRelief(y,z)-.082);
  for(const [y,z,h,w,tilt,broken] of [
    [.95,.06,.81,.18,.38,0],[.87,.22,.61,.123,.74,1],[.81,.34,.37,.105,.84,0],
    [.56,.62,.48,.13,.27,1],[.46,.70,.32,.083,.40,0],[.16,.88,.24,.079,.69,1],
  ])blade(vein(y,z),new THREE.Vector3(tilt,.8,.33),h,w,!!broken);
  for(let i=0;i<8;i++){
    const y=i<5?.78+rand()*.17:.43+rand()*.12,z=i<5?.26+rand()*.17:.64+rand()*.11;
    blade(vein(y,z),new THREE.Vector3(.60,.41+rand()*.43,.45),.12+rand()*.14,.044+rand()*.05,i%3===0);
  }
  const g=mergeGeometries(geometry);for(const part of geometry)part.dispose();
  return {mesh:new THREE.Mesh(g,meteorPaint(true)),tips};
}

/** Ground-hugging billows with translucent interiors. Density is integrated through the length
 * of each puff so a player standing in the passing front sees the vapour thin around them. */
function groundVapour() {
  const front=33,wake=17,count=64,random=seededRandom(15891);
  const billows=Array.from({length:count},(_,i)=>({
    angle:tau*(i*.618034+random()*.016),lag:random()*.27+(i<front?0:i<front+wake?.18:.45),
    speed:i<front?5.3+random()*1.9:i<front+wake?2.1+random()*1.2:.85+random()*2.8,
    width:.85+random()*1.05,height:.5+random()*.9,drift:random()-.5,
  }));
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{age:{value:0}},
    vertexShader:`
      uniform float age;varying vec3 localP;varying vec3 localEye;varying float seed;
      void main(){
        vec3 centre=instanceMatrix[3].xyz;
        mat3 axes=mat3(instanceMatrix);
        localEye=inverse(axes)*(cameraPosition-centre);
        localP=position;seed=float(gl_InstanceID)*.897;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 localP;varying vec3 localEye; varying float seed; uniform float age;
      float field(vec3 p){
        return sin(p.x*3.5+p.y*2.+seed)*.27+sin(p.z*4.-p.y*2.7+seed*2.)*.21+
          sin(p.x*7.-p.z*5.+p.y*6.+sin(seed+p.z*3.))*.12;
      }
      void main(){
        bool within=dot(localEye,localEye)<1.;
        if(within==gl_FrontFacing)discard;
        vec3 ray=normalize(localP-localEye);
        float proj=dot(localEye,ray);
        float d=proj*proj-dot(localEye,localEye)+1.;
        if(d<=0.)discard;
        float chord=sqrt(d),start=max(0.,-proj-chord),stepLen=(-proj+chord-start)/7.;
        float weight=0.,lit=0.;
        for(int i=0;i<7;i++){
          vec3 p=localEye+ray*(start+stepLen*(float(i)+.5));
          float n=field(p+vec3(.17*age,-.45*age,.08*age));
          float roll=sin(3.8*p.x+2.4*p.z+seed+age*.7);
          float shell=1.-dot(p,p)+n*.84-.32+.14*roll;
          float sampleD=smoothstep(.04,.57,shell)*smoothstep(-.27,.18,p.y+.31);
          // Each scroll has a shaded hollow on the lee side of its crest.
          sampleD*=.28+.72*smoothstep(-.28,.20,roll+n+p.y*.73);
          weight+=sampleD;lit+=sampleD*clamp(.47+.45*p.y+.16*n,0.,1.);
        }
        float id=seed/.897;
        float end=id<32.5?5.1:id<49.5?7.2:9.6+2.2*fract(seed);
        float fade=smoothstep(0.,.24,age)*(1.-smoothstep(end*.39,end,age));

        float alpha=(1.-exp(-weight*stepLen*(id<32.5?1.57:id<49.5?1.03:.91)))*fade;
        if(alpha<.005)discard;
        float turn=lit/max(weight,.001);
        vec3 c=mix(vec3(.088,.032,.15),vec3(.35,.16,.48),smoothstep(.31,.44,turn));
        c=mix(c,vec3(.68,.46,.74),smoothstep(.57,.67,turn)*.84);
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`});
  const mesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,16,10),mat,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.renderOrder=6;
  const placement=new THREE.Object3D();
  return {group:mesh,update(t:number,site:THREE.Vector3){
    mesh.visible=t>0&&t<11.8;if(!mesh.visible)return;
    mat.uniforms.age.value=t;
    billows.forEach((b,i)=>{
      const life=Math.max(0,t-b.lag);
      const pool=i>=front+wake,retained=pool?.59:.33;
      const r=.36+b.speed*life/(1+life*retained),a=b.angle+b.drift*life*.042;
      const x=site.x+Math.cos(a)*r,z=site.z+Math.sin(a)*r;
      const h=b.height*(pool?.42+.36*Math.exp(-life*.42):.42+.85*(1-Math.exp(-life*1.8)));

      placement.position.set(x,terrainHeight(x,z)+h*.24,z);
      placement.rotation.y=-a;
      const breadth=.55+Math.min(life,4.3)*(pool?.19:.47);
      placement.scale.set(breadth*b.width,h,b.width*breadth*(pool?1:.83));
      placement.updateMatrix();mesh.setMatrixAt(i,placement.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
  }};
}

/** Torn humus under the impact. The skid thins into the approach and heaves a short
 * bank against the buried nose. Its outermost wash fades into the existing trail paint. */
function impactBed(site:THREE.Vector3,yaw:number){
  const pos:number[]=[],col:number[]=[],indices:number[]=[];
  const shade=new THREE.Color('#292923'),loam=new THREE.Color('#584e3e'),clay=new THREE.Color('#705d49');
  const n=72,rings=8,cs=Math.cos(yaw),sn=Math.sin(yaw);
  for(let i=0;i<=n;i++){
    const a=i/n*tau,dx=Math.cos(a),dz=Math.sin(a),nose=Math.max(0,dx*.84+dz*.42);
    const skid=Math.max(0,-dx*.84-dz*.42)**5;
    const cir=1+.073*Math.sin(5*a)+.049*Math.cos(11*a)+.034*Math.sin(19*a+.6);
    for(let j=0;j<=rings;j++){
      const u=j/rings;
      const px=dx*(1.95+1.20*skid)*cir*u,pz=dz*(1.5+.81*skid)*cir*u;
      const x=site.x+cs*px+sn*pz,z=site.z+cs*pz-sn*px;
      const arc=Math.exp(-((u-.72)**2)/.025);
      const clod=.055*Math.sin(a*23+u*4)+.032*Math.cos(a*37);
      const height=.036+arc*(.10+.23*nose+clod);
      pos.push(x,terrainHeight(x,z)+height,z);
      const c=shade.clone().lerp(loam,smooth(u,.15,.76)).lerp(clay,arc*(.24+.44*nose));
      const under=Math.hypot((px-.06)/1.55,(pz+.14)/1.1);
      c.multiplyScalar(.49+.51*smooth(under,.75,1.24));
      col.push(c.r,c.g,c.b,(1-smooth(u,.69,1))*.97);
      if(i&&j){const k=i*(rings+1)+j,b=k-rings-1;indices.push(k,b-1,b,k,k-1,b-1);}
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,4));g.setIndex(indices);
  const bed=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,depthWrite:false}));
  bed.name='Leaf mould pushed up against the fallen star';bed.renderOrder=1;bed.visible=false;return bed;
}

/** The scorched rind shears off on impact. The largest flakes stay where they landed. */
function ejecta() {
  const random=seededRandom(37842),count=23;
  const geometry=new THREE.DodecahedronGeometry(1,0),p=geometry.attributes.position,colors:number[]=[];
  const c=new THREE.Color();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    p.setXYZ(i,x*(1+.19*z),y*.47+.17*x,z*(.84-.16*x));
    c.set(y>.3?'#76695a':z>.18?'#62574c':'#493f3e');colors.push(c.r,c.g,c.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const chips=new THREE.InstancedMesh(geometry,meteorPaint(),count);
  chips.frustumCulled=false;chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const paths=Array.from({length:count},()=>({a:random()*tau,range:1.2+random()**2*2.1,
    height:.28+random()*1.15,scale:.05+random()**2*.27,span:.32+random()*.55,spin:random()*8}));
  const pose=new THREE.Object3D();let atRest=false;
  return {group:chips,update(t:number,site:THREE.Vector3){
    if(atRest)return; chips.visible=t>0;if(!chips.visible)return;
    paths.forEach((path,i)=>{
      const u=Math.min(1,t/path.span),dist=.6+path.range*(1-(1-u)**1.4);
      const x=site.x+dist*Math.cos(path.a),z=site.z+dist*Math.sin(path.a);
      pose.position.set(x,terrainHeight(x,z)+path.scale*.21+(1-u)*.55+4*path.height*u*(1-u),z);
      pose.scale.set(path.scale*1.3,path.scale,path.scale);
      pose.rotation.set(.1+(1-u)*path.spin,path.a+u*path.spin,.18*Math.cos(i));pose.updateMatrix();
      chips.setMatrixAt(i,pose.matrix);
    });
    chips.instanceMatrix.needsUpdate=true;atRest=t>=1;
  }};
}

export function prepareMeteorStone(){
  const shell=ironFragment(false),shard=ironFragment(true),vein=crystalVein();
  const mineral=vein.mesh.geometry;vein.mesh.material.dispose();
  for(const geo of [shell,shard,mineral])geo.userData.borrowedBySpell=true;
  return {shell,shard,mineral,tips:vein.tips,dispose(){shell.dispose();shard.dispose();mineral.dispose();}};
}

export function crystalMeteor(site:THREE.Vector3,yaw:number,asset:ReturnType<typeof prepareMeteorStone>) {
  const root=new THREE.Group(),vapour=groundVapour(),chips=ejecta();
  const stone=new THREE.Mesh(asset.shell,meteorPaint(false,-1)),wedge=new THREE.Mesh(asset.shard,meteorPaint(false,1));
  const crystals=new THREE.Mesh(asset.mineral,meteorPaint(true));
  const shift=new THREE.Vector3(),tilt=new THREE.Quaternion(),identity=new THREE.Quaternion();
  slip.decompose(shift,tilt,new THREE.Vector3());
  root.name='The star that split open';root.add(stone,wedge,crystals);
  stone.add(oreContour(asset.shell,1.05));wedge.add(oreContour(asset.shard,1.05));
  crystals.add(oreContour(asset.mineral,.60));
  return {root,tips:asset.tips,vapour,chips,bed:impactBed(site,yaw),
    footprint(){
      // Bound both halves at impact and at rest. Exclude the ground paint, chips,
      // vapour and glow sprite, whose bounds extend well beyond the solid stone.
      const rest=root.matrixWorld.clone().multiply(slip);
      const samples=[[asset.shell,root.matrixWorld],[asset.shard,root.matrixWorld],
        [asset.shard,rest],[asset.mineral,root.matrixWorld]] as const;
      const point=new THREE.Vector3(),bounds=new THREE.Box3();
      for(const [geometry,matrix] of samples){
        const p=geometry.getAttribute('position');
        for(let i=0;i<p.count;i++)bounds.expandByPoint(point.fromBufferAttribute(p,i).applyMatrix4(matrix));
      }
      const centre=bounds.getCenter(new THREE.Vector3());
      let radiusSq=0;
      for(const [geometry,matrix] of samples){
        const p=geometry.getAttribute('position');
        for(let i=0;i<p.count;i++){
          point.fromBufferAttribute(p,i).applyMatrix4(matrix);
          radiusSq=Math.max(radiusSq,(point.x-centre.x)**2+(point.z-centre.z)**2);
        }
      }
      return {detour:true,x:centre.x,z:centre.z,radius:Math.sqrt(radiusSq),height:bounds.max.y-terrainHeight(centre.x,centre.z)};
    },
    settle(seconds:number){
    const split=smooth(seconds,0,.29);
    wedge.position.copy(shift).multiplyScalar(split);wedge.quaternion.slerpQuaternions(identity,tilt,split);
    root.updateWorldMatrix(true,true);
    stone.material.uniforms.otherFromWorld.value.copy(wedge.matrixWorld).invert();
    wedge.material.uniforms.otherFromWorld.value.copy(stone.matrixWorld).invert();
  }};
}
