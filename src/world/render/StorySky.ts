import { HERALD_STARS_GLSL } from './HeraldStars.ts';

/** Use the same air above the last ridge and at the bottom of the vault.
 * The lower half of the sky is brightest only across the moonlit pass. */
export const DISTANT_AIR_GLSL = /* glsl */`
  float skyFacing(vec3 sight,vec2 north){
    float horizontal=dot(sight.xz,north)/max(.14,length(sight.xz));
    return .5+.5*horizontal;
  }
  vec3 lastBlue(float facing,vec3 air){
    float open=facing*facing*facing;
    return vec3(.006,.012,.019)+min(air,vec3(.058))*.13+vec3(.008,.013,.020)*open;
  }
`;

export const STORY_SKY_GLSL = /* glsl */`
uniform float uTime;
uniform vec3 uMoon;
uniform float uDaylight;
uniform vec3 uAir;
uniform vec3 uLitColor;
varying vec3 direction;

float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);
}
float wash(vec2 p){
  mat2 turn=mat2(1.64,1.23,-1.23,1.64);
  float v=.56*n(p);
  p=turn*p+vec2(1.7,9.2);
  v+=.28*n(p);
  p=turn*p+vec2(1.7,9.2);
  return v+.16*n(p);
}

${HERALD_STARS_GLSL}
${DISTANT_AIR_GLSL}

// A stroke through two tips with a weighty shoulder and a long trailing point.
// Return the distance to its edge so the lit side can take a second, thinner stroke.
float drift(vec2 p,vec2 centre,vec2 size,float slope,float bow,float shoulder) {
  float x=(p.x-centre.x)/size.x;
  float spine=centre.y+x*slope+bow*x*x;
  float spread=1.-x*x;
  return abs(p.y-spine)-size.y*spread*max(.32,1.+shoulder*x);
}

// Project onto the dome from below, in the moon's frame. North is at the
// top of the drawing. Even straight overhead and on the reverse walk the
// brushwork stays continuous. The edges move slightly faster than the core.
vec3 cloudBanks(vec2 p,float flock,float rag,float t){
  vec2 wind=vec2(.022*sin(.061*t),.009*sin(.048*t+.5));
  vec2 q=p+wind+vec2(.026*(rag-.5),.054*(flock-.5)+.017*(rag-.48));
  float a=drift(q,vec2(.15,.337),vec2(.585,.090),-.147,-.104,.51);
  a=min(a,drift(q,vec2(.32,.424),vec2(.331,.053),-.034,-.054,.31));
  a=min(a,drift(q,vec2(-.17,.426),vec2(.218,.020),-.067,-.022,-.47));
  // The lower bank crosses the ridge along the bell road and opens out
  // beneath the Crooked Road. Keep the crescent clear of the brow.
  float b=drift(q,vec2(.302,.591),vec2(.446,.051),-.022,.019,.36);
  b=min(b,drift(q,vec2(-.382,.683),vec2(.36,.077),-.064,.041,-.47));
  b=min(b,drift(q,vec2(-.508,.592),vec2(.209,.040),-.055,-.019,-.24));
  // A long lower curl over the eastern fen. Beyond the chapel the wind
  // combs the cloud into an open fork around the hanging pair.
  q=mat2(.48,.877,-.877,.48)*(q+.57*wind);
  float c=drift(q,vec2(-.022,.732),vec2(.56,.096),.065,-.17,-.45);
  c=min(c,drift(q,vec2(-.182,.582),vec2(.308,.021),.127,-.073,.32));
  c=min(c,drift(q,vec2(.17,-.574),vec2(.449,.090),-.045,.101,.41));
  c=min(c,drift(q,vec2(.51,-.389),vec2(.23,.078),.125,.038,.17));
  c=min(c,drift(q,vec2(.57,-.244),vec2(.229,.017),.129,-.069,.16));
  q=mat2(.48,-.877,.877,.48)*q;
  b=min(b,drift(q,vec2(-.11,-.657),vec2(.489,.079),.060,.076,-.52));
  b=min(b,drift(q,vec2(.074,-.556),vec2(.268,.030),.016,-.029,-.46));
  // Two low strands, swept away from the curve of the moon. A broad
  // stretch of blue remains untouched in the opening of the saddle.
  c=min(c,drift(q,vec2(.29,.782),vec2(.284,.026),-.066,-.053,.47));
  c=min(c,drift(q,vec2(.206,.835),vec2(.205,.014),-.034,-.026,.26));
  // Separate glazes. A thin top stroke breaks where the wind has frayed it.
  float edge=min(a,min(b,c));
  float upper=1.-smoothstep(-.029,.029,edge);
  float body=1.-smoothstep(-.032,.007,edge);
  float rim=(1.-smoothstep(.001,.010,abs(edge+.005)))*smoothstep(.25,.71,rag);
  return vec3(upper,body,rim);
}

void main(){
  vec3 d=normalize(direction);
  vec2 north=normalize(uMoon.xz),east=vec2(-north.y,north.x);
  float facing=skyFacing(d,north);
  float upper=smoothstep(-.04,.79,d.y);
  float nearMoon=max(0.,dot(d,uMoon));
  vec3 night=mix(lastBlue(facing,uAir),vec3(.0013,.0022,.0053),upper);
  vec2 p=vec2(dot(d.xz,east),dot(d.xz,north))/max(1.+d.y,.7);
  vec2 wind=vec2(.00076*uTime,.00031*uTime);
  float flock=wash(p*vec2(6.,11.)+wind+4.9);
  float rag=wash(p*vec2(27.,61.)+wind*4.5+flock);
  vec3 banks=cloudBanks(p,flock,rag,uTime)*smoothstep(.035,.16,d.y);

  // The pale river in the high atmosphere sweeps away from the double
  // star. Break its outer edge into warm fragments over a cooler wash.
  vec2 gas=vec2(dot(d.xz,east),d.y);
  // At the ends of the sweep a flat XY painting would stretch into
  // parallel bands. Turn the brushwork into depth over the western horns.
  float tangent=gas.x+.66*dot(d.xz,north)*gas.x*gas.x;
  float billow=wash(vec2(tangent,d.y)*vec2(5.5,11.)+vec2(.7,1.4));
  float lace=wash(vec2(tangent,d.y)*vec2(12.,26.)+vec2(billow,2.8));
  float lane=d.y-.32*dot(d.xz,north)-.24
    -.15*sin(gas.x*4.6)+.099*(billow-.49)+.032*(lace-.47);
  float lift=smoothstep(.036,.36,d.y);
  float body=smoothstep(.22,.79,billow*.62+.38*lace);
  float seam=(1.-smoothstep(.003,.042,abs(lane-.048-.057*(lace-.5))))
    *smoothstep(.14,.74,billow);
  float ribbon=exp(-lane*lane*72.)+.57*exp(-(lane-.11)*(lane-.11)*164.);
  float river=body*ribbon*lift*(1.-.71*seam);
  vec3 gasLight=mix(vec3(.009,.022,.045),vec3(.026,.015,.033),smoothstep(.26,.86,lace));
  night+=gasLight*river;

  // Thin, warm silk in the southern sky where the drowned road bends.
  float curl=d.y-.69-.24*d.x+.055*sin(5.*d.x)+.094*(billow-.5);
  float sweep=smoothstep(.30,.73,d.z);
  float wisp=sweep*(1.-smoothstep(.012,.16,abs(curl)))*body;
  float lip=(1.-smoothstep(.003,.044,abs(curl+.056+.028*(lace-.5))))*sweep;
  night+=wisp*vec3(.007,.013,.024)+lip*vec3(.014,.009,.014)*smoothstep(.43,.65,lace);

  // Keep the whole row in a quiet wedge. This is the same row the Herald
  // counts from the fork and passes to the player's hand, at any play time.
  float quiet=smoothstep(.943,.989,dot(d,starBend));
  float span=d.y-starBend.y-.29*(d.x-starBend.x)+.033*(lace-.48);
  banks*=1.-quiet*(1.-smoothstep(.034,.137,abs(span)));

  // Stable star positions at any bearing, fewer cells as latitude increases.
  const float tau=6.2831853;
  float latitude=asin(clamp(d.y,-1.,1.)),row=floor(latitude*49.);
  float slots=max(1.,floor(tau*49.*cos((row+.5)/49.)));
  float longitude=fract(atan(d.x,-d.z+.000001)/tau+.5);
  vec2 sp=vec2(longitude*slots+h(vec2(row,8.)),latitude*49.);
  vec2 cell=vec2(mod(floor(sp.x),slots),row);
  vec2 offset=fract(sp)-.5-.57*(vec2(h(cell+1.),h(cell+2.))-.5);
  float mag=pow(h(cell+9.),6.);
  float grouping=n(d.xz*8.+d.y*3.7);
  float rad=.026+.066*mag,pixel=max(.018,49.*max(length(dFdx(d)),length(dFdy(d))));
  float width=sqrt(rad*rad+.32*pixel*pixel);
  float star=step(.61,h(cell))*exp(-dot(offset,offset)/(width*width));
  star*=rad*rad/(width*width)*(.18+.82*mag)*smoothstep(.06,.37,d.y);
  star*=.96+.04*sin(uTime*(.35+h(cell+3.))+h(cell)*30.);
  float pocket=smoothstep(.28,.86,grouping+.46*river+.44*wisp);
  star*=mix(.14,1.,pocket)*(.83+.17*mag)*(1.-.92*quiet);
  vec3 tint=mix(vec3(.56,.72,.99),vec3(.99,.78,.55),pow(h(cell+14.),3.));
  vec3 stars=tint*star+crookedRow(d,pixel/49.)+hangingSeed(d,pixel/49.)+westWind(d,pixel/49.);

  // The crescent and its spill on the blue air behind the boughs.
  vec3 right=normalize(cross(uMoon,vec3(0.,1.,0.)));
  vec2 lunar=vec2(dot(d,right),dot(d,cross(right,uMoon)))/.024;
  float radius=length(lunar),pen=max(.012,fwidth(radius));
  float disc=(1.-smoothstep(1.-pen,1.+pen,radius))*step(.5,nearMoon);
  vec3 face=vec3(lunar,sqrt(max(0.,1.-dot(lunar,lunar))));
  float crescent=smoothstep(-.035-pen,.065+pen,dot(face,vec3(-.74,.38,-.55)));
  float halo=.095*pow(nearMoon,590.)+.024*pow(nearMoon,65.);
  night+=vec3(.33,.49,.67)*halo;
  // The moon still has the luminous air in front of it, but none of
  // the small lights behind it. Fade the unlit limb into that air.
  vec3 earthshine=night*(.85+.15*smoothstep(.72,1.,radius));
  night+=stars*(1.-smoothstep(.0,.22,uDaylight));
  float maria=.91+.09*n(lunar*3.6+4.1);
  night=mix(night,mix(earthshine,vec3(.84,.90,.96)*maria,crescent),disc);

  float light=.18+.82*facing*facing;
  vec3 paint=mix(vec3(.004,.008,.015),vec3(.017,.025,.041),flock*light);
  paint+=vec3(.084,.13,.20)*halo;
  night=mix(night,paint,.29*banks.x+.60*banks.y);
  night+=vec3(.009,.014,.020)*banks.z*light;

  // First light. Peach follows the sun behind the ridge. The blue
  // backing remains in the direction the walkers have come from.
  vec3 horizon=mix(uAir*.76+vec3(.041,.061,.088),uLitColor*vec3(.98,.67,.53),facing*facing);
  vec3 zenith=mix(uAir,vec3(.17,.33,.51),.90);
  vec3 daylight=mix(horizon,zenith,smoothstep(-.025,.67,d.y));
  vec3 sunrise=mix(vec3(.285,.34,.45),vec3(.66,.53,.45),light*flock);
  daylight=mix(daylight,sunrise,.22*banks.x+.49*banks.y);
  daylight+=uLitColor*(.26*banks.z*light+.05*banks.x+disc*.62+halo*.22);
  gl_FragColor=vec4(mix(night,daylight,uDaylight),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
