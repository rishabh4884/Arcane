import { Vector4 } from 'three';

// World X/Z of the passing ridge and its direction. A zero direction means quiet soil.
export const wakeWind = { value: new Vector4(0, 0, 0, 0) };
export const wakeWindGLSL = `
  uniform vec4 uWakeWind;
  vec2 rootShock(vec2 position) {
    vec2 dir = uWakeWind.zw;
    vec2 d = position - uWakeWind.xy;
    float strength = max(0.0, 1.0 - dot(d,d)/22.0);
    vec2 side = vec2(-dir.y,dir.x);
    return strength*strength*(side*clamp(dot(d,side)*1.6,-1.0,1.0)+dir*0.32);
  }`;
