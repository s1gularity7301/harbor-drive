import { ShaderChunk } from 'three';

// Khronos PBR Neutral with two changes. The black offset is much smaller: the stock
// 4 % is meant for product shots and outdoors turns open shade a saturated blue.
// And bright colours roll off channel by channel, as film does, not towards grey:
// a brake lamp goes from red to orange-red and never to pink.
export const NEUTRAL_GLSL = /* glsl */`
vec3 neutralTone( vec3 color ) {
  const float F = 0.008;
  const float start = 0.70;
  const float d = 1.0 - start;
  float x = min( color.r, min( color.g, color.b ) );
  color -= x < 2.0 * F ? x - x * x / ( 4.0 * F ) : F;
  color = max( color, vec3( 0.0 ) );
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < start ) return color;
  vec3 film = mix( color, 1.0 - d * d / ( color + d - start ), step( start, color ) );
  vec3 scaled = color * ( 1.0 - d * d / ( peak + d - start ) ) / peak;
  return mix( scaled, film, 0.72 );
}
`;

// Makes the renderer's own Neutral identical, for running without the post chain.
export function installNeutral() {
  const chunk = ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes('neutralTone')) return;
  ShaderChunk.tonemapping_pars_fragment = chunk.replace('vec3 NeutralToneMapping(', 'vec3 NeutralToneMappingStock(')
    + `${NEUTRAL_GLSL}\nvec3 NeutralToneMapping( vec3 color ) { return neutralTone( toneMappingExposure * color ); }\n`;
}
