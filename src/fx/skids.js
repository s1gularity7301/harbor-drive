import * as THREE from 'three';

const FADE_AFTER = 45;
const FADE_OVER = 25;

// Rubber laid down as one ring of quads shared by all four tyres. Neighbouring
// quads share their edge exactly, and the ribbon lies in the road's own plane.
export function createSkids(ctx, capacity = 3072) {
  const STRIDE = 16, weak = ctx.quality.detail < 2;
  const data = new Float32Array(capacity * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  // Start and end centre with alpha, then the half-width vectors with time and length.
  ['iA', 'iB', 'iSideA', 'iSideB'].forEach((name, i) => {
    geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4));
  });
  geometry.instanceCount = 0;

  const material = new THREE.ShaderMaterial({
    name: 'skids',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    // Darkens what is there, so light and shadow on the road stay as they are.
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uTime: { value: 0 } },
    defines: weak ? { PLAIN: 1 } : {},
    vertexShader: /* glsl */`
      attribute vec4 iA, iB, iSideA, iSideB;
      uniform float uTime;
      varying vec3 vMark;
      varying float vAlpha;
      void main() {
        vec3 p = mix(iA.xyz + iSideA.xyz * position.x, iB.xyz + iSideB.xyz * position.x, position.y);
        float a = mix(iA.w, iB.w, position.y);
        float age = uTime - iSideA.w;
        a *= 1.0 - smoothstep(${FADE_AFTER.toFixed(1)}, ${(FADE_AFTER + FADE_OVER).toFixed(1)}, age);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        a *= 1.0 - smoothstep(${weak ? '50.0, 90.0' : '110.0, 190.0'}, -mv.z);
        vAlpha = a;
        vMark = vec3(position.x, iSideB.w + position.y * distance(iA.xyz, iB.xyz), length(iSideA.xyz));
        gl_Position = a < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vMark;
      varying float vAlpha;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
        return mix(mix(h(i), h(i + vec2(1,0)), u.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), u.x), u.y); }
      void main() {
        float x = vMark.x, across = x * vMark.z;
        #ifdef PLAIN
          gl_FragColor = vec4(0.0, 0.0, 0.0, vAlpha * 0.72 * (1.0 - smoothstep(0.8, 1.0, abs(x))));
          return;
        #endif
        // Heavier under the shoulders, with streaks along the tread ribs.
        float shoulder = 0.70 + 0.30 * smoothstep(0.35, 0.85, abs(x));
        float ribs = 0.72 + 0.28 * n(vec2(across * 95.0, vMark.y * 0.8));
        float grain = 0.75 + 0.25 * n(vec2(across * 60.0, vMark.y * 45.0));
        float edge = 1.0 - smoothstep(0.86 + 0.08 * n(vec2(vMark.y * 9.0, sign(x) * 7.0)), 1.0, abs(x));
        gl_FragColor = vec4(0.0, 0.0, 0.0, vAlpha * shoulder * ribs * grain * edge);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'skids';
  mesh.frustumCulled = false;
  mesh.layers.set(1);
  mesh.renderOrder = 5;

  const tyres = [0, 1, 2, 3].map(() => ({
    active: false, along: 0, alpha: 0, p: new THREE.Vector3(), side: new THREE.Vector3(),
  }));
  const point = new THREE.Vector3(), side = new THREE.Vector3(), step = new THREE.Vector3();
  let cursor = 0, count = 0, time = 0, from = -1, to = -1;

  return {
    mesh,
    get count() { return count; },
    update(dt) {
      time += dt;
      material.uniforms.uTime.value = time;
      if (from < 0) return;
      buffer.clearUpdateRanges();
      // A wrap is rare; sending everything once is simpler than two ranges.
      if (to >= from) buffer.addUpdateRange(from * STRIDE, (to - from + 1) * STRIDE);
      buffer.needsUpdate = true;
      geometry.instanceCount = count;
      from = to = -1;
    },
    // strength 0..1; zero lifts the tyre off and ends the ribbon.
    lay(wheel, contact, normal, halfWidth, strength) {
      const t = tyres[wheel];
      if (strength < 0.02) { t.active = false; return; }
      point.copy(contact).addScaledVector(normal, 0.008);
      if (!t.active) {
        t.active = true; t.fresh = true; t.alpha = 0;
        t.p.copy(point);
        return;
      }
      step.subVectors(point, t.p);
      const length = step.length();
      if (length < 0.10) { t.alpha = Math.max(t.alpha, t.fresh ? 0 : strength * 0.92); return; }
      if (length > 4) { t.p.copy(point); t.fresh = true; return; }
      side.crossVectors(normal, step).setLength(halfWidth);
      if (t.fresh) { t.side.copy(side); t.fresh = false; }
      // A sudden change of direction would pinch the ribbon; start a new one.
      if (t.side.dot(side) < 0) t.side.copy(side);
      const o = cursor * STRIDE;
      t.p.toArray(data, o); data[o + 3] = t.alpha;
      point.toArray(data, o + 4); data[o + 7] = strength * 0.92;
      t.side.toArray(data, o + 8); data[o + 11] = time;
      side.toArray(data, o + 12); data[o + 15] = t.along % 512;
      if (from < 0) from = cursor;
      if (cursor < from) from = 0, to = capacity - 1; else to = cursor;
      cursor = (cursor + 1) % capacity;
      count = Math.min(count + 1, capacity);
      t.p.copy(point); t.side.copy(side); t.alpha = strength * 0.92; t.along += length;
    },
    clear() { count = cursor = 0; geometry.instanceCount = 0; for (const t of tyres) t.active = false; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
