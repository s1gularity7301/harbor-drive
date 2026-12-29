// The sky of low and lite: painted once into a picture and shown on a coarse dome, for
// one texture lookup per pixel. Also the other small pictures and numbers that stand in
// for the environment there. All of it comes from the same analytic sky as elsewhere.
import * as THREE from 'three';
import { prepare } from './fullscreen.js';
import { lightUniforms } from './lite.js';
import { NEUTRAL_GLSL } from './tonemap.js';
import { glslFloat as f, glslVec3 as c3, now } from '../core/daytime.js';

// Elevation, in radians, from the bottom row of the picture to the zenith. The rows
// crowd towards the horizon, where the clouds, the sun and the player's eye are.
const LOW = -0.05, POWER = 1.7;
const elevation = (v) => LOW + (Math.PI / 2 - LOW) * v ** POWER;

const SHOWN = /* glsl */`
  ${NEUTRAL_GLSL}
  vec3 encoded( vec3 c ) {
    c = clamp( neutralTone( c ), 0.0, 1.0 );
    return mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  }
`;

// `surroundings` is GLSL for vec3 surroundings( vec3 d ), the world seen from the road.
export function createPanorama(renderer, shared, { size, rings, around }) {
  const { sky } = now;
  const target = new THREE.WebGLRenderTarget(size, size / 4, {
    depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
  });
  target.texture.name = 'sky';
  const { paint } = prepare(renderer, target, {
    uniforms: { tClouds: { value: shared.clouds } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D tClouds;
      ${shared.glsl}
      ${SHOWN}
      void main() {
        float el = ${LOW.toFixed(4)} + ${(Math.PI / 2 - LOW).toFixed(7)} * pow( vUv.y, ${POWER.toFixed(3)} );
        float az = ( vUv.x - 0.5 ) * 6.2831853;
        vec3 d = vec3( cos( el ) * cos( az ), sin( el ), cos( el ) * sin( az ) );
        float mu = dot( d, ATM_SUN );
        vec4 c = d.y > 0.0 ? cloudSample( tClouds, d, 0.0 ) : vec4( 0.0 );
        // No bloom follows in these tiers, so the glow around the sun is painted wider.
        vec3 col = atmSky( d ) + atmGlow( d ) + ${c3(sky.near)} * ${f(sky.nearGain)} * pow( max( mu, 0.0 ), 60.0 );
        float r = acos( min( mu, 1.0 ) ) / ${f(sky.discSize)};
        col += ${c3(sky.disc)} * ${f(sky.discGain)} * ( 1.0 - smoothstep( 0.7, 1.5, r ) );
        col = col * ( 1.0 - c.a ) + c.rgb;
        ${now.stars ? /* glsl */`
        {
          uvec2 q = uvec2( gl_FragCoord.xy ) * uvec2( 1597334673u, 3812015801u );
          uint k = ( q.x ^ q.y ) * 1597334673u;
          float luck = float( k ) / 4294967295.0, size = float( k * 3812015801u ) / 4294967295.0;
          if ( luck < 0.0030 * cos( el ) * pow( vUv.y, 0.7 ) ) col += vec3( 0.9, 0.95, 1.0 ) * ( 0.03 / ( 0.03 + size ) + 0.025 ) * pow( 1.0 - c.a, 3.0 ) * smoothstep( 0.03, 0.25, d.y ) * ( 1.0 - 0.9 * smoothstep( 0.90, 0.995, mu ) );
        }` : ''}
        // Eight bits are too few for a clear sky without a little noise.
        float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
        gl_FragColor = vec4( encoded( col ) + n / 255.0, 1.0 );
      }`,
  });

  const position = [], uv = [], index = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const v = j / rings, el = elevation(v), az = (i / around - 0.5) * Math.PI * 2;
    position.push(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    uv.push(i / around, v);
    if (j === rings || i === around) continue;
    const a = j * (around + 1) + i, b = a + around + 1;
    index.push(a, a + 1, b);
    if (j < rings - 1) index.push(a + 1, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const dome = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    name: 'sky',
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { tSky: { value: target.texture }, uExposure: lightUniforms.uExposure },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying float vGain;
      uniform float uExposure;
      void main() {
        vUv = uv;
        // The picture holds display values for an exposure of 1.
        vGain = pow( uExposure, 0.42 );
        gl_Position = projectionMatrix * vec4( mat3( viewMatrix ) * position * 1000.0, 1.0 );
        gl_Position.z = gl_Position.w * 0.9999999;
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying float vGain;
      uniform sampler2D tSky;
      void main() { gl_FragColor = vec4( texture2D( tSky, vUv ).rgb * vGain, 1.0 ); }`,
  }));
  return { dome, texture: target.texture, paint: () => { paint(); }, dispose() { target.dispose(); geometry.dispose(); dome.material.dispose(); } };
}

// Fills in the light that lite.js spreads over everything: the open sky as four
// numbers per colour, and the reflections as one small mirror ball seen from above.
// Both are worked out at paint(), once the clouds are there.
export function prepareLight(renderer, surroundings, clouds, { stored }) {
  const ball = new THREE.WebGLRenderTarget(256, 256, {
    type: stored ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
    minFilter: stored ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
  });
  ball.texture.name = 'shine';
  lightUniforms.uShine.value = ball.texture;
  const both = prepare(renderer, ball, {
    uniforms: { tClouds: { value: clouds }, uBall: { value: true } },
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform sampler2D tClouds;
      uniform bool uBall;
      ${surroundings}
      ${SHOWN}
      void main() {
        // The mirror ball, or everything around by direction, for the sums below.
        vec2 q = vUv * 2.0 - 1.0, a = q * vec2( 3.14159265, 1.57079633 );
        q *= min( 1.0, 0.999 / max( length( q ), 1e-4 ) );
        float r2 = dot( q, q );
        vec3 d = uBall ? vec3( q.x * 2.0 * sqrt( 1.0 - r2 ), 1.0 - 2.0 * r2, q.y * 2.0 * sqrt( 1.0 - r2 ) )
          : vec3( cos( a.y ) * cos( a.x ), sin( a.y ), cos( a.y ) * sin( a.x ) );
        vec3 col = surroundings( d );
        if ( uBall ) {
          // The sun as a soft spot, large enough for this small picture.
          float mu = max( dot( d, ATM_SUN ), 0.0 );
          col += ${c3(now.sky.spot)} * ${f(now.sky.spotGain)} * ( 9.0 * pow( mu, 1400.0 ) + 0.8 * pow( mu, 90.0 ) );
          ${stored ? 'col = encoded( col );' : ''}
        }
        gl_FragColor = vec4( col, 1.0 );
      }`,
  });
  return {
    paint() {
      const w = 64, h = 32;
      const small = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      both.uniforms.uBall.value = false;
      both.paint(small, false);
      const seen = new Float32Array(w * h * 4), sum = new Float64Array(12);
      renderer.readRenderTargetPixels(small, 0, 0, w, h, seen);
      small.dispose();
      let total = 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const el = ((j + 0.5) / h - 0.5) * Math.PI, az = ((i + 0.5) / w - 0.5) * Math.PI * 2, share = Math.cos(el), o = (j * w + i) * 4;
        total += share;
        const d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az), 1];
        for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) sum[k * 3 + c] += seen[o + c] * d[k] * share * (k < 3 ? 2 : 1);
      }
      const m = lightUniforms.uSkyLight.value.elements;
      for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) m[k * 4 + c] = sum[k * 3 + c] / total;
      both.uniforms.uBall.value = true;
      both.paint();
    },
    dispose() { ball.dispose(); },
  };
}
