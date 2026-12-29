import { glslVec3 as v3, landLike, skyLike } from '../../core/daytime.js';

// What the glass of the door mirrors shows, by the direction the eye is thrown back to: haze over the hills,
// blue higher up, the road below. A true reflection from the chase camera is nothing but
// road, and the mirrors look like empty rings; a dark place takes the picture away too.
// open: 1 under the sky, 0 in the tunnel.
export const MIRROR_GLSL = /* glsl */`
vec3 mirrorView( vec3 R, vec3 sun, float open ) {
  vec2 flat_ = normalize( R.xz + vec2( 1e-4 ) );
  float warm = 0.5 + 0.5 * dot( flat_, normalize( sun.xz ) ); warm *= warm; warm *= warm;
  float turn = atan( flat_.x, flat_.y ), hill = 0.030 + 0.020 * sin( turn * 5.0 + 1.0 ) + 0.010 * sin( turn * 13.0 );
  vec3 sky = mix( mix( ${v3(skyLike([0.56, 0.70, 0.88], 'away'))}, ${v3(skyLike([0.98, 0.86, 0.72], 'toward'))}, warm ), ${v3(skyLike([0.20, 0.37, 0.74]))}, smoothstep( 0.02, 0.30, R.y ) );
  vec3 land = mix( ${v3(landLike([0.20, 0.215, 0.235]))}, ${v3(landLike([0.105, 0.112, 0.125]))}, smoothstep( 0.0, -0.30, R.y ) );
  land = mix( land, ${v3(landLike([0.075, 0.095, 0.085]))}, smoothstep( -0.022, -0.006, R.y ) );
  vec3 lined = mix( vec3( 0.075, 0.062, 0.044 ), vec3( 0.20, 0.165, 0.112 ), smoothstep( -0.05, 0.04, R.y ) * ( 1.0 - 0.6 * smoothstep( 0.2, 0.5, R.y ) ) );
  return mix( lined, mix( land, sky, smoothstep( hill - 0.008, hill + 0.008, R.y ) ), open );
}`;

// Told to the shaders where the lamps have the number of their glow (GLOW in lamps.js).
export const MIRROR_ID = 12;
