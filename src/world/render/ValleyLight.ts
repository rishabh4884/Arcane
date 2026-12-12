/** Below the far coppices the ground and foot of each trunk share a
 * strip of cold air. It follows the river valley in world space. */
export const VALLEY_LIGHT_GLSL=`
  vec3 valleyLight(vec3 paint,vec3 world,vec3 air,float morning){
    float d2=dot(world.xz,world.xz);
    if(d2<2809.||world.y>10.) return paint;
    float distanceOut=sqrt(d2);
    float approach=smoothstep(54.,81.,distanceOut);
    float layer=smoothstep(81.,106.,distanceOut);
    float eddy=cos(world.x*.124+.73*sin(world.z*.084))+.92*sin(world.z*.157);
    float above=world.y+.96*eddy+.23*sin(world.x*.34-world.z*.29);
    float lift=1.-smoothstep(-.88,5.9,above);
    float ribbon=1.-smoothstep(.23,1.47,abs(above-1.37+.18*eddy));
    vec3 night=mix(vec3(.009,.018,.022),vec3(.016,.030,.039),layer);
    vec3 glow=mix(night+.10*air,air*vec3(.45,.57,.52),morning);
    float weight=approach*(.75+.16*layer)*lift;
    return mix(paint,glow,weight)+glow*(.13*approach*ribbon);
  }`;
