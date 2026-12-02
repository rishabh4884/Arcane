/** Shared travelling wind. The still interval between fronts lets a secondary
 * movement read as a response to the gust that just passed through the grass. */
export const woodlandWindGLSL = `
  float woodlandWind(vec2 field, float seconds) {
    float travel=seconds*.73-dot(field,vec2(.23,.14));
    float front=smoothstep(-.53,.79,sin(travel*.57+.36*sin(travel*.31)));
    return front*(.65+.26*sin(travel*1.79)+.09*sin(travel*3.51));
  }`;
