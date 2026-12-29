import { ShaderChunk } from 'three';
import { glslFloat as f, glslVec3 as c3, now } from '../core/daytime.js';

const vec3 = (v) => `vec3(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;

// One analytic sky shared by the dome, the haze on every material, the sea and
// the environment map, so the horizon can never disagree between them.
// Radiance units: a white card facing the sun is a little above 1. The colours come from
// the time of day in core/daytime.js.
export function atmosphereGLSL(sunDirection) {
  const { sky, band, mist } = now;
  return /* glsl */`
#ifndef ATMOSPHERE_LIB
#define ATMOSPHERE_LIB
const vec3 ATM_SUN = ${vec3(sunDirection)};
const vec2 ATM_SUN_AZ = ${`vec2(${f(sunDirection.x / Math.hypot(sunDirection.x, sunDirection.z))}, ${f(sunDirection.z / Math.hypot(sunDirection.x, sunDirection.z))})`};

vec3 atmHorizon(float s) {
  vec3 c = mix(${c3(sky.away)}, ${c3(sky.toward)}, smoothstep(0.05, 0.85, s));
  float g = s * s; g *= g; g *= g;
  return mix(c, ${c3(sky.at)}, g);
}

// Sky without the sun disc or its tight glow. d.y below zero reads the horizon.
vec3 atmSky(vec3 d) {
  float y = max(d.y, 0.0);
  float flatLen = length(d.xz);
  float s = 0.5 + 0.5 * dot(d.xz, ATM_SUN_AZ) / max(flatLen, 1e-4);
  vec3 zenith = ${c3(sky.zenith)};
  vec3 middle = mix(${c3(sky.middle)}, ${c3(sky.middleToward)}, s * s * flatLen * 0.8);
  vec3 c = mix(middle, zenith, 1.0 - exp(-y * ${f(sky.rise)}));
  // The bright band at the horizon stands taller on the sun's side.
${band ? /* glsl */`  // Rose above the orange, all the way round.
  { float b = (y - ${f(band.height)}) / ${f(band.width)}; c = mix(c, mix(${c3(band.color)}, ${c3(band.toward)}, s * s), ${f(band.share)} * exp(-b * b)); }
` : ''}  c = mix(c, atmHorizon(s), exp(-y * mix(${f(sky.low[0])}, ${f(sky.low[1])}, s * s)));
  float mu = max(dot(d, ATM_SUN), 0.0);
  float m2 = mu * mu, m4 = m2 * m2;
  float m32 = m4 * m4; m32 *= m32; m32 *= m32;
  // The wide glow takes the place of the blue instead of adding to it, and is bright
  // enough that the two meet in white and not in grey.
  c = mix(c, ${c3(sky.wide)}, ${f(sky.wideShare)} * m4 * m4);
  return c + ${c3(sky.halo)} * (${f(sky.haloGain)} * m32);
}

// Tight glow around the sun, for the dome and for mirror reflections only.
vec3 atmGlow(vec3 d) {
  float mu = max(dot(d, ATM_SUN), 0.0);
  return ${c3(sky.glow)} * (${f(sky.tight[0])} * pow(mu, 180.0) + ${f(sky.tight[1])} * pow(mu, 1500.0));
}

// Colour that distance fades towards along a view ray.
vec3 atmHaze(vec3 d) {
  // Never nought: straight below the camera x and z are nought too, and one point there blackens its triangle
  return atmSky(normalize(vec3(d.x, max(d.y * 0.3, 1e-4), d.z)));
}

// What is left of the light along a ray from the camera. The air is thickest over
// the sea and thins with height, so valleys fill and ridges stand clear of them.
// Blue scatters out sooner: far hills turn blue before they turn pale.
vec3 atmAir(vec3 ray, float density) {
  float k = clamp(ray.y / 240.0, -4.0, 8.0);
  float mean = abs(k) < 0.01 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
  float thick = 0.40 + 0.95 * exp(-max(cameraPosition.y, 0.0) / 240.0) * mean;
${mist ? /* glsl */`  // Fog lying on the sea, thinning out upwards within a few houses' height.
  float m = clamp(ray.y / ${f(mist.height)}, -12.0, 12.0);
  float fog = length(ray) * ${f(mist.density)} * exp(-max(cameraPosition.y, 0.0) / ${f(mist.height)}) * (abs(m) < 0.01 ? 1.0 - 0.5 * m : (1.0 - exp(-m)) / m);
  return exp(-length(ray) * density * thick * vec3(0.72, 1.0, 1.42) - min(fog, 1.6) * vec3(0.92, 1.0, 1.06));` : /* glsl */`  return exp(-length(ray) * density * thick * vec3(0.72, 1.0, 1.42));`}
}
#endif
`;
}

// Replaces three's flat fog with the haze above, for every material with fog on.
// Fog now runs before tone mapping, so it is right with and without the post chain.
// `perVertex` works it out at the corners of each triangle instead of in every pixel,
// for weak machines.
export function installHaze(sunDirection, perVertex = false) {
  const guard = /* glsl */`
    // One undefined pixel (a normal that interpolates to zero, say) would be spread
    // over half the screen by the bloom. On D3D max( NaN, 0 ) is 0.
    gl_FragColor.rgb = min( max( gl_FragColor.rgb, vec3( 0.0 ) ), vec3( 400.0 ) );`;
  const apply = /* glsl */`
#if defined( USE_FOG ) && ! defined( HAZE_DONE )
  #define HAZE_DONE
  {
    ${perVertex ? 'vec3 hazeT = vHazeLeft, hazeC = vHazeAdded;' : /* glsl */`${guard}
    float hazeDist = length( vHazeRay );
    vec3 hazeT = atmAir( vHazeRay, fogDensity );
    vec3 hazeC = atmHaze( vHazeRay / max( hazeDist, 1e-3 ) ) * ( 1.0 - hazeT );`}
    #ifdef PREMULTIPLIED_ALPHA
      hazeC *= gl_FragColor.a;
    #endif
    gl_FragColor.rgb = gl_FragColor.rgb * hazeT + hazeC;
  }
#endif
`;
  ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  ${perVertex ? `varying vec3 vHazeLeft, vHazeAdded;
  uniform float fogDensity;
  ${atmosphereGLSL(sunDirection)}` : 'varying vec3 vHazeRay;'}
#endif
`;
  ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  ${perVertex ? `{
    vec3 hazeRay = mvPosition.xyz * mat3( viewMatrix );
    vHazeLeft = atmAir( hazeRay, fogDensity );
    vHazeAdded = atmHaze( hazeRay / max( length( hazeRay ), 1e-3 ) ) * ( 1.0 - vHazeLeft );
  }` : 'vHazeRay = mvPosition.xyz * mat3( viewMatrix );'}
#endif
`;
  ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  ${perVertex ? 'varying vec3 vHazeLeft, vHazeAdded;' : `uniform vec3 fogColor;
  uniform float fogDensity;
  varying vec3 vHazeRay;
  ${atmosphereGLSL(sunDirection)}`}
#endif
`;
  // In the tunnel the sky turns environmentIntensity down, for the car. What is seen of the
  // outside keeps its skylight, and glares a little to an eye used to the lamps.
  const reflections = ShaderChunk.envmap_physical_pars_fragment;
  if (!reflections.includes('envHere')) {
    ShaderChunk.envmap_physical_pars_fragment = reflections.replaceAll('* envMapIntensity', '* envHere()')
      .replace('#ifdef USE_ENVMAP', `#ifdef USE_ENVMAP
  float envHere() {
    return mix( envMapIntensity, max( envMapIntensity, 1.9 - 0.9 * envMapIntensity ), smoothstep( 30.0, 80.0, 1.0 / gl_FragCoord.w ) );
  }`);
  }
  if (!ShaderChunk.tonemapping_fragment.includes('HAZE_DONE')) {
    ShaderChunk.tonemapping_fragment = apply + ShaderChunk.tonemapping_fragment;
  }
  // Only for custom shaders that include the fog chunk but not the tone mapping one.
  ShaderChunk.fog_fragment = apply;
}
