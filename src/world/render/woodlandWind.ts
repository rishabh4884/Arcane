/** Shared travelling wind. The still interval between fronts lets a secondary
 * movement read as a response to the gust that just passed through the grass. */
export const woodlandWindGLSL = `
  float woodlandWind(vec2 field, float seconds) {
    float travel=seconds*.73-dot(field,vec2(.23,.14));
    float front=smoothstep(-.53,.79,sin(travel*.57+.36*sin(travel*.31)));
    return front*(.65+.26*sin(travel*1.79)+.09*sin(travel*3.51));
  }`;

/** Sample the same gust on articulated objects in the scene. */
export function woodlandWind(travel:number) {
  const u=Math.max(0,Math.min(1,(Math.sin(travel*.57+.36*Math.sin(travel*.31))+.53)/1.32));
  return u*u*(3-2*u)*(.65+.26*Math.sin(travel*1.79)+.09*Math.sin(travel*3.51));
}
