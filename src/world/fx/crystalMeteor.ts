import * as THREE from 'three';
import { terrainHeight, seededRandom } from '../spatial.ts';

const tau = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;

const purpleHeart = new THREE.Color('#592d70');
const chalcedony = new THREE.Color('#bfabc1');
const basalt = new THREE.Color('#453b40');
const rust = new THREE.Color('#947c69');
const light = new THREE.Vector3(-0.36, 0.78, 0.51).normalize();

// Longitudinal breaks in the crust. Long, near-planar faces meet along narrow bruised arrises.
const breaks = [-1,-.94,-.72,-.44,-.05,.28,.64,.86,1];
const girth = [0,.51,.91,1.04,1,.86,.72,.52,0];
const centerY = [-.18,-.13,-.02,.12,.09,.03,-.07,-.14,-.20];
function along(u:number,values:number[]){
  let i=1;while(i<breaks.length-1 && u>breaks[i])i++;
  return THREE.MathUtils.lerp(values[i-1],values[i],(u-breaks[i-1])/(breaks[i]-breaks[i-1]));
}
// Cross sections are taken through a broken thunder egg. The same cleft supplies both the
// visible cavity and the points where the minerals actually grow out of its lining.
const crustPlanes=[[.04,.88],[.81,.82],[1.62,.76],[2.23,.87],[2.79,.91],[3.48,.86],[4.12,.89],[5.05,.84],[5.78,.92]];
function section(u: number, angle: number) {
  const profile = along(u,girth);
  const mouth = 0.94 + 0.17*Math.sin(4.1*u) - 0.12*u;
  const gap = Math.atan2(Math.sin(angle-mouth), Math.cos(angle-mouth));
  const width = 0.21 + 0.77*smooth(1-Math.abs(u+0.12), 0.04, 0.83);
  const cut = 1-smooth(Math.abs(gap)/width, 0.62, 1);
  const scallop = 0.075*Math.cos(3*angle+u*2.3) + 0.032*Math.sin(7*angle-4.8*u);
  const lamina = 0.012*Math.cos(u*19 + angle*2) + 0.022*Math.sin(angle*5-u*8);
  const az=angle+.12*u;
  // A ring of individual planes, including a broad iron-stained cleavage across the lower front.
  let wall=1.3;
  for(const [normal,limit] of crustPlanes){
    const dot=Math.cos(az-normal);
    if(dot>0)wall=Math.min(wall,limit/dot);
  }
  const radius=profile*((wall+scallop*.47+lamina*.53)*(1-cut)+cut*(.46+.08*Math.cos(u*9)));

  const point = new THREE.Vector3(2.02*u, along(u,centerY)+1.15*radius*Math.cos(angle),
    0.15*Math.sin(u*3.6)+1.29*radius*Math.sin(angle));
  return {point, cut, gap: Math.abs(gap)/width};
}

function basaltShell() {
  const pos:number[]=[], indices:number[]=[], stones:THREE.Color[]=[];
  const sections=84, around=92;
  for(let i=0;i<=sections;i++){
    const u=Math.sin((i/sections-0.5)*Math.PI);
    for(let j=0;j<around;j++){
      const a=tau*j/around, {point,cut,gap}=section(u,a);
      pos.push(...point.toArray());
      const wash=0.3+0.14*Math.sin(2*a+u*8)+0.12*Math.sin(6*a-4*u);
      const tint=basalt.clone().lerp(rust,wash);
      // Rusty fusion crust, a pale agate rim, and a darker pocket behind the points.
      const seam = Math.exp(-((gap-0.88)**2)/0.00075) * smooth(1-Math.abs(u),0.02,0.23);
      tint.lerp(purpleHeart,cut*.81).lerp(chalcedony,seam*.9);
      const sheet=13*point.y+3.3*point.x+1.7*point.z+.48*Math.sin(point.x*4-point.z);
      const split=Math.abs(Math.sin(sheet));
      tint.multiplyScalar(1-.34*(1-smooth(split,.035,.18))*(1-cut));
      const vein=Math.cos(19*u+4*Math.sin(a*2.4)+3*Math.sin(u*4+a));
      tint.lerp(rust,0.18*smooth(vein,.82,.995)*(1-cut));
      stones.push(tint);
      if(i){
        const n=i*around+j, next=i*around+(j+1)%around;
        indices.push(n-around,next-around,n, n,next-around,next);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const n=new THREE.Vector3(),colors:number[]=[];
  stones.forEach((color,i)=>{
    n.fromBufferAttribute(geo.attributes.normal,i);
    const d=n.dot(light);
    color.multiplyScalar(.46+.44*smooth(d,-.42,-.03)+.39*smooth(d,.47,.59));
    colors.push(color.r,color.g,color.b);
  });
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true}));
}

function amethyst() {
  const pos:number[]=[],colors:number[]=[],tips:THREE.Vector3[]=[];
  const rand=seededRandom(82115);
  const prism=new THREE.Color('#9162bd'),clear=new THREE.Color('#edd8f6'),base=new THREE.Color('#613d78');
  function face(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,ca:THREE.Color,cb:THREE.Color,cc:THREE.Color){
    for(const p of [a,b,c])pos.push(p.x,p.y,p.z);
    for(const k of [ca,cb,cc])colors.push(k.r,k.g,k.b);
  }
  function grow(u:number,offset:number,height:number,width:number,lean:number) {
    const angle=.94+.17*Math.sin(4.1*u)-.12*u+offset;
    const {point}=section(u,angle);
    const axis=new THREE.Vector3(lean,Math.cos(angle-.29),Math.sin(angle-.29)).normalize();
    const across=new THREE.Vector3(1,0,0).cross(axis).normalize();
    const right=axis.clone().cross(across);
    point.addScaledVector(axis,-.08);
    const twist=rand()*tau, tip=point.clone().addScaledVector(axis,height).addScaledVector(right,width*(rand()-.5));
    const root:THREE.Vector3[]=[], shoulder:THREE.Vector3[]=[],band:THREE.Vector3[]=[];
    for(let i=0;i<6;i++){
      const a=twist+i*tau/6;
      const v=across.clone().multiplyScalar(Math.cos(a)*width).addScaledVector(right,Math.sin(a)*width*.84);
      root.push(point.clone().addScaledVector(v,.81));
      band.push(point.clone().addScaledVector(axis,height*.44).addScaledVector(v,.98));
      shoulder.push(point.clone().addScaledVector(axis,height*(.61+.14*rand())).add(v));
    }
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      const normal=shoulder[i].clone().sub(shoulder[j]).cross(axis).normalize();
      const d=Math.max(0,normal.dot(light));
      const mid=prism.clone().lerp(clear,.34*d).multiplyScalar(.62+.45*d);
      const end=mid.clone().lerp(clear,.12+.23*d);
      const glint=prism.clone().lerp(clear,.31+.54*d);
      face(root[i],root[j],band[i],base,base,mid);face(band[i],root[j],band[j],mid,base,mid);
      face(band[i],band[j],shoulder[i],mid,mid,end);face(shoulder[i],band[j],shoulder[j],end,mid,end);
      face(shoulder[i],shoulder[j],tip,glint,glint,clear);
    }
    if(height>.65)tips.push(tip);
  }
  // Three unequal fans frame an open pocket of purple stone.
  for(const [u,offset,h,w,lean] of [
    [-.58,-.14,.84,.20,-.62],[-.48,.12,1.08,.22,-.37],[-.34,-.32,.78,.15,-.15],
    [-.52,.34,.50,.12,-.8],[-.26,.11,.41,.12,.12],[.12,-.19,.54,.13,.26],
    [.21,-.30,1.32,.245,.42],[.34,-.14,1.0,.18,.68],[.42,.13,.61,.14,.82],
    [.59,.04,.45,.13,.81],[.69,-.09,.48,.12,1.1],
  ]) grow(u,offset,h,w,lean);
  for(let i=0;i<94;i++){
    const u=rand()*1.68-.86, offset=(rand()-.5)*1.1;
    const height=.07+rand()**2*.23;
    grow(u,offset,height,height*(.32+.12*rand()),u*.7+rand()*.55-.275);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return {mesh:new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})),tips};
}

/** Ground-hugging billows with translucent interiors. Density is integrated through the length
 * of each puff so a player standing in the passing front sees the vapour thin around them. */
function groundVapour() {
  const count=54,random=seededRandom(15891);
  const billows=Array.from({length:count},(_,i)=>({
    angle:tau*(i+.8*random())/count,lag:random()*.43,speed:6.9+random()*1.9,
    width:1.1+random()*1.05,height:.5+random()*.9,drift:random()-.5,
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
          float sampleD=smoothstep(.0,.67,1.-dot(p,p)+n*.5-.22);
          weight+=sampleD;lit+=sampleD*clamp(.47+.45*p.y+.16*n,0.,1.);
        }
        float fade=smoothstep(0.,.22,age)*(1.-smoothstep(1.65,4.1,age));
        float alpha=(1.-exp(-weight*stepLen*.73))*fade;
        if(alpha<.005)discard;
        vec3 c=mix(vec3(.15,.07,.22),vec3(.64,.43,.75),lit/max(weight,.001));
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`});
  const mesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,16,10),mat,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;mesh.renderOrder=6;
  const placement=new THREE.Object3D();
  return {group:mesh,update(t:number,site:THREE.Vector3){
    mesh.visible=t>0&&t<4.1;if(!mesh.visible)return;
    mat.uniforms.age.value=t;
    billows.forEach((b,i)=>{
      const life=Math.max(0,t-b.lag);
      const r=.7+b.speed*life/(1+life*.095),a=b.angle+b.drift*life*.07;
      const x=site.x+Math.cos(a)*r,z=site.z+Math.sin(a)*r,h=b.height*(.45+.48*life);
      placement.position.set(x,terrainHeight(x,z)+h*.24,z);
      placement.rotation.y=-a;
      placement.scale.set((.7+.57*life)*b.width,h,b.width*(.6+.57*life));
      placement.updateMatrix();mesh.setMatrixAt(i,placement.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
  }};
}

/** The scorched rind shears off on impact. The largest flakes stay where they landed. */
function ejecta() {
  const random=seededRandom(37842),count=23;
  const geometry=new THREE.DodecahedronGeometry(1,0),p=geometry.attributes.position,colors:number[]=[];
  const c=new THREE.Color();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    p.setXYZ(i,x*(1+.19*z),y*.47+.17*x,z*(.84-.16*x));
    c.set(y>.3?'#8f7880':z>.18?'#68515d':'#473c47');colors.push(c.r,c.g,c.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const chips=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true}),count);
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

export function crystalMeteor() {
  const root=new THREE.Group(),crystals=amethyst(),vapour=groundVapour(),chips=ejecta();
  root.name='The star that split open';root.add(basaltShell(),crystals.mesh);
  return {root,tips:crystals.tips,vapour,chips};
}
