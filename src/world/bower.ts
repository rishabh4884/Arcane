import * as THREE from 'three';
import { Paint } from './landmarkArt.ts';
import { lathe, tube, type V3 } from './rig/Body.ts';
import { INK } from './render/InkPaint.ts';
import { FIGURE_LIGHT } from './rig/figureMaterial.ts';
import { canopyLight, CANOPY_LIGHT_GLSL } from './render/CanopyLight.ts';
import { BOWER_LAMP, gladeLights, LANTERN_GLSL, groveLamps, SPELL_LIGHTS, supperPot } from './LanternLighting.ts';
import { hangingLantern } from '../cutscene/cast.ts';

type Soil=(x:number,z:number)=>number;

function cases(time:{value:number}, planted:boolean) {
  return new THREE.ShaderMaterial({
    uniforms:{...INK,...canopyLight,...SPELL_LIGHTS,uLanterns:groveLamps,uTime:time,
      uAir:FIGURE_LIGHT.uAir,uNear:{value:planted?9:17}},
    vertexShader:`
      attribute float grad;
      varying vec3 n,world,local;
      varying float lengthwise;
      void main(){
        n=normalize(mat3(modelMatrix)*normal);
        world=(modelMatrix*vec4(position,1.)).xyz;
        local=position;
        lengthwise=grad;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 n,world,local;
      varying float lengthwise;
      uniform vec3 uMoonDir,uFillDir,uAir;
      uniform float uNear,uTime;
      ${CANOPY_LIGHT_GLSL}
      ${LANTERN_GLSL}
      void main(){
        vec3 normal=normalize(n);
        float u=lengthwise;
        float q=dot(normal,uFillDir);
        float light=moonThroughWood(world+.07*normal);
        float rib=.47+local.x*.26+.075*sin(8.*u+.65);
        float silk=smoothstep(.015,.025,abs(u-rib));
        float fold=.44*local.x+.23*local.z+.04*sin(6.*u);
        float wrap=smoothstep(.12,.15,u-fold)*(1.-smoothstep(.35,.37,u-fold));
        vec3 col=mix(vec3(.032,.026,.034),vec3(.116,.093,.066),smoothstep(-.1,.1,q));
        col=mix(col,vec3(.24,.205,.137),smoothstep(.47,.64,q+.18*wrap));
        col*=.83+.17*silk+.07*wrap;
        col+=vec3(.085,.132,.174)*light*smoothstep(.52,.77,dot(normal,uMoonDir));
        // A heartbeat under one fold. Draw the shadowed lip first, then
        // let a little warmth through the thinner underside.
        float heart=pow(max(0.,sin(2.14*uTime+world.x*.78+world.z*.31)),6.);
        col+=vec3(.102,.043,.012)*heart*smoothstep(.48,.74,u)*(1.-smoothstep(.76,.98,u));
        col+=.26*spellIllumination(world,normal)+vec3(.38,.21,.10)*lanternIllumination(world,normal);
        float retreat=smoothstep(uNear,uNear+10.,distance(cameraPosition,world));
        gl_FragColor=vec4(mix(col,uAir*.56,retreat*.99),1.);
        #include <colorspace_fragment>
      }`
  });
}

function thread(planted:boolean) {
  return new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{uNear:{value:planted?9:18},resolution:INK.uResolution},
    vertexShader:`
      uniform vec2 resolution;
      varying float distanceFromEye,crossing;
      void main(){
        vec4 p=modelViewMatrix*vec4(0.,position.y,0.,1.);
        vec2 tangent=(modelViewMatrix*vec4(0.,1.,0.,0.)).xy;
        vec2 side=vec2(tangent.y,-tangent.x)/max(length(tangent),.001);
        distanceFromEye=length(p.xyz);
        gl_Position=projectionMatrix*p;
        // Sub-pixel cylindrical thread used to disappear halfway to its
        // weight. Span a pixel either side of the true suspension line.
        crossing=position.x;
        gl_Position.xy+=side*crossing*2.15*gl_Position.w/resolution;
      }`,
    fragmentShader:`
      varying float distanceFromEye,crossing; uniform float uNear;
      void main(){
        float a=1.-smoothstep(uNear,uNear+11.,distanceFromEye);
        gl_FragColor=vec4(.42,.36,.27,(.045+.36*a)*(1.-abs(crossing)));
        #include <colorspace_fragment>
      }`
  });
}

/** Three generations of pollarded mulberry. On the oldest stems the
 * broken side still reaches towards its twin across the clearing. */
export function mothBower(ground:Soil,rng:()=>number,planted:boolean) {
  const group=new THREE.Group(), wood=new Paint(), time={value:0};
  const feet:{x:number;z:number;radius:number;height:number}[]=[];
  group.name='The Matron’s mulberries';
  const silk=thread(planted), skin=cases(time,planted);
  const lamp=planted ? hangingLantern(.49) : undefined;
  const flame=new THREE.Vector3();
  const broods:{group:THREE.Group;hang:number;phase:number}[]=[];
  for(let i=0;i<6;i++){
    // The rear fork stands beyond the next bend. Its inside roots reach
    // back towards the worn bank without crossing the walking line.
    const side=i%2?-1:1,x=side*(11+i%3*2),z=-7-Math.floor(i/2)*10-(planted&&i===4?2.6:0);
    const y=ground(x,z),h=11+i%3,bend=side*(.45+.38*Math.cos(i*1.27));
    feet.push({x,z,radius:.94,height:h-2});
    const points:V3[]=[[x,y-.36,z],[x+side*.36,y+2.4,z-.25],[x+bend,y+5.8,z-.52],
      [x-side*.33,y+h-2.17,z],[x-side*2.65,y+h-.28,z+.49],[x-side*4.28,y+h,z+.79],
      [x-side*7.14,y+h-.94,z+1.58]];
    const branch=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    wood.add(tube(points,[1,.68,.51,.42,.30,.21,.039],{radial:9,segments:36,wobble:.075}),'#564030');
    if(i===1 && lamp){
      // The lamp in the close shot hangs to the left of her bowls.
      // Carry that patch of warm colour back to the trail after the cut.
      const fork=branch.getPointAt(.165),hook:V3=[x+3.15,y+4.28,z-1.51];
      wood.add(tube([fork.toArray(),[x+.65,y+3.55,z-.76],
        [x+1.81,y+4.19,z-1.06],hook,[x+3.51,y+4.50,z-1.55]],
        [.31,.24,.18,.106,.03],{radial:8,segments:19}),'#624534');
      lamp.group.name='Supper lantern';
      lamp.flame.name='Supper wick';
      lamp.group.position.set(...hook);
      lamp.group.scale.setScalar(1.78);
      group.add(lamp.group);
    }
    for(let j=0;j<4;j++){
      const a=j*1.57+i*.68,r=2.52-.33*(j%3),u=Math.cos(a)*r,v=Math.sin(a)*r;
      wood.add(tube([[x+.22*side,y+1.86,z-.2],[x+u*.31,y+.48,z+v*.31],
        [x+u*.68,ground(x+.68*u,z+.68*v)+.11,z+v*.68],[x+u,ground(x+u,z+v)-.11,z+v]],
        [.36,.39,.19,.027],{radial:7,segments:12,flatten:{axis:[0,1,0],amount:.24}}),'#473528');
    }
    const elbow=branch.getPointAt(.45), elbowY=elbow.y;
    wood.add(tube([elbow.toArray(),[x+1.54*side,elbowY+1.9,z-1.14],[x+2.27*side,elbowY+2.24,z-1.39],
      [x+3.04*side,elbowY+3.9,z-1.26]],[.34,.23,.17,.046],{radial:8,segments:15}),'#66503d');
    const spur=branch.getPointAt(.79);
    wood.add(tube([spur.toArray(),[spur.x-side*.54,spur.y+.64,spur.z-.29],[spur.x-side*1.61,spur.y+.75,spur.z-.71]],
      [.15,.076,.012],{radial:6,segments:10}),'#715944');
    // A hanging case and its whole length of thread pivot at the same
    // point on the curve used to sweep the actual limb.
    for(let j=0;j<(i<2?5:4);j++){
      const u=.623+j*.086+.014*Math.sin(j*2+i);
      const anchor=branch.getPointAt(u),hang=2.8+rng()*2.1;
      const joint=new THREE.Group();joint.position.copy(anchor);
      joint.name='Silk fastening';
      const strand=new THREE.PlaneGeometry(2,hang+.12).translate(0,-.5*hang-.06,0);
      joint.add(new THREE.Mesh(strand,silk));
      const caseGeometry=lathe([[.013,.036],[.06,-.071],[.21,-.24],[.279,-.58],[.237,-.91],[.069,-1.16],[.009,-1.19]],
        {segments:11,closeTop:true,closeBottom:true,deform:(p,a,v)=>{
          p.multiplyScalar(1+.044*Math.cos(4*a+v*5));
          p.x+=.056*Math.sin(4*v);p.z+=.046*v*v;
        }});
      const pod=new THREE.Mesh(caseGeometry,skin);
      pod.name='Mulberry silkworm';
      pod.position.y=-hang;pod.rotation.y=j*2.71+i;pod.scale.setScalar(.82+.18*Math.cos(i-j));
      joint.add(pod);group.add(joint);
      broods.push({group:joint,hang,phase:rng()*6});
    }
  }
  const trees=wood.mesh('Mulberry forks');
  (trees.material as THREE.Material).userData.paintedRim=.044;
  trees.castShadow=true;group.add(trees);
  const pot={x:planted ? -8.23 : -2.8,z:-8.5,radius:.84,height:.97};
  group.add(supper(ground,time,pot.x,pot.z));
  const belly=new THREE.Vector3(pot.x,ground(pot.x,pot.z)+.52,pot.z);
  feet.push(pot);
  return {group,feet,update(t:number){
    time.value=t;
    if(lamp){
      const heat=.73+.067*Math.sin(t*2.51)+.041*Math.cos(t*4.28);
      lamp.pivot.rotation.z=.039*Math.sin(t*1.72)+.017*Math.sin(t*.6);
      lamp.set(heat);
      lamp.flame.getWorldPosition(flame);
      gladeLights.value[BOWER_LAMP].set(flame.x,flame.y,flame.z,heat*.48);
      supperPot.value.set(belly.x,belly.y,belly.z,1).applyMatrix4(group.matrixWorld);
      supperPot.value.w=pot.radius*group.matrixWorld.getMaxScaleOnAxis();
    }
    for(const {group:joint,hang,phase} of broods){
      const wave=t*.74-joint.position.x*.19-joint.position.z*.14;
      const gust=THREE.MathUtils.smoothstep(Math.sin(wave*.54),-.37,.81);
      const arc=Math.sqrt(9.81/(hang+.6))*t;
      joint.rotation.z=.016*Math.sin(arc+phase)+gust*(.039+.018*Math.sin(wave*1.59));
      joint.rotation.x=.011*Math.cos(arc+.6*phase)+.026*gust;
    }
  }};
}

function supper(ground:Soil,time:{value:number},x:number,z:number){
  const paint=new Paint(),base=ground(x,z);
  // The pot bears on three stones and its two lifting rings turn through
  // ears cast into the lip. Each little wooden bowl sits on its own patch.
  for(let i=0;i<3;i++){
    const u=x+.54*Math.cos(i*2.094),v=z+.54*Math.sin(i*2.094);
    const y=ground(u,v)-.09;
    paint.add(new THREE.SphereGeometry(1,9,6).scale(.28,Math.max(.12,base+.212-y),.23).translate(u,y,v),'#655b4d');
  }
  const shell=lathe([[.65,.84],[.673,.965],[.738,.952],[.70,.91],[.82,.77],[.845,.49],[.69,.191],[.44,.13]],
    {segments:22,closeBottom:true});
  paint.add(shell.translate(x,base,z),'#46362f');
  // Cast lip, smoke-darkened hoops and a beech spoon worn pale at the grip.
  for(const [y,r,w] of [[.914,.709,.024],[.754,.834,.016],[.293,.779,.023]]){
    paint.add(new THREE.TorusGeometry(r,w,6,42).rotateX(Math.PI/2).translate(x,base+y,z),
      y>.9?'#996449':'#33251f');
  }
  paint.add(tube([[x-.18,base+.71,z+.18],[x+.27,base+.97,z+.54],[x+.84,base+1.33,z+.83]],
    [.042,.031,.058],{radial:7,segments:9}),'#987145');
  paint.add(new THREE.TorusGeometry(.046,.012,6,12).rotateY(.79)
    .translate(x+.863,base+1.379,z+.857),'#ac8958');
  for(let i=0;i<8;i++){
    const a=2.4*i,d=.22+.089*(i%4);
    paint.add(new THREE.SphereGeometry(1,9,5).scale(.081,.022,.036)
      .rotateY(-a+.86).translate(x+d*Math.cos(a),base+.862,z+d*Math.sin(a)),i%3?'#947142':'#767646');
  }
  for(const sign of [-1,1]){
    paint.add(new THREE.TorusGeometry(.137,.027,6,14).rotateY(.36*sign)
      .translate(x+sign*.82,base+.74,z+.01),'#8e6547');
    paint.add(new THREE.SphereGeometry(.08,8,6).translate(x+sign*.78,base+.83,z),'#976d50');
  }
  paint.add(new THREE.CircleGeometry(.666,32).rotateX(-Math.PI/2).translate(x,base+.86,z),'#805232');
  const shade=new THREE.Group();
  // The contact wash follows the slope, including on the planted set.
  const shadow=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
    vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;void main(){
      gl_FragColor=vec4(.003,.002,.006,.73*(1.-smoothstep(.18,.50,length(v-.5))));
      #include <colorspace_fragment>
    }`
  });
  function wash(u:number,v:number,r:number){
    const g=new THREE.PlaneGeometry(2*r,1.68*r,8,8).rotateX(-Math.PI/2).translate(u,0,v);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++)p.setY(i,ground(p.getX(i),p.getZ(i))+.012);
    shade.add(new THREE.Mesh(g,shadow));
  }
  wash(x,z,.98);
  for(let i=0;i<4;i++){
    const bx=x-.91+i*.49,bz=z+1.18+Math.sin(i)*.15;
    wash(bx,bz,.243);
    const dish=lathe([[.083,.053],[.174,.17],[.19,.16],[.123,.038],[.047,.02]],{segments:12,closeTop:true,closeBottom:true});
    paint.add(dish.translate(bx,ground(bx,bz)-.029,bz),'#a37b56');
  }
  const mesh=paint.mesh('Four bowls on the bank');
  (mesh.material as THREE.Material).userData.paintedRim=.10;
  mesh.castShadow=true;
  // Two translucent ribbons start inside the pot. The taper and slow drift
  // follow the warm broth, with a quiet interval as each curl breaks.
  const steam=new THREE.Mesh(new THREE.PlaneGeometry(1,1,5,18),new THREE.ShaderMaterial({
    uniforms:{uTime:time},side:THREE.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float uTime;
      varying vec2 st;
      void main(){
        st=uv;
        float t=uTime*.76,h=uv.y;
        vec3 p=position;
        p.x=p.x*(.69+.38*h)+h*(.135*sin(t-5.*h)+.19);
        p.y=h*1.09;
        p.z=.097*sin(5.*uv.x+t-3.9*h);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float uTime;
      varying vec2 st;
      void main(){
        float t=uTime*1.32,y=st.y;
        float a=abs(st.x-.26+.086*sin(t-5.5*y));
        float b=abs(st.x-.67+.12*sin(t*.87-7.3*y));
        float w=.053+.16*y;
        float curl=(1.-smoothstep(0.,w,a))*(.65+.32*sin(t-8.*y));
        curl+=(1.-smoothstep(0.,w,b))*(.48+.42*cos(1.2*t-6.4*y));
        gl_FragColor=vec4(.59,.45,.32,.21*curl*smoothstep(.0,.17,y)*(1.-smoothstep(.24,.97,y)));
        #include <colorspace_fragment>
      }`
  }));
  steam.name='Steam from supper';
  steam.position.set(x,base+.84,z);
  const cooking=new THREE.Group();cooking.add(mesh,shade,steam);
  return cooking;
}
