// Draws one triangle of everything there is, seen or unseen, near or far. What a thing
// needs for its first appearance - shaders for the picture and for the shadows, vertices,
// textures - then reaches the graphics card behind the loading picture. Left to chance it
// happens while driving, and every time it stops the picture for up to a third of a second.
export function withEverything(scenes, draw) {
  const undo = [], seen = new Set();
  const set = (object, key, value) => {
    const before = object[key];
    if (before === value) return;
    object[key] = value;
    undo.push(() => { object[key] = before; });
  };
  for (const scene of scenes) scene?.traverse((o) => {
    // The number of lights is part of every shader.
    if (o.isLight) return;
    set(o, 'visible', true);
    const { geometry } = o;
    if (!geometry || !o.material) return;
    set(o, 'frustumCulled', false);
    if (o.isBatchedMesh) { set(o, 'perObjectFrustumCulled', false); return; }
    if (o.isInstancedMesh) set(o, 'count', 1);
    if (seen.has(geometry)) return;
    seen.add(geometry);
    if (geometry.isInstancedBufferGeometry) set(geometry, 'instanceCount', 1);
    // Several materials share one geometry by ranges of their own.
    if (Array.isArray(o.material)) return;
    const { start, count } = geometry.drawRange;
    geometry.setDrawRange(start, Math.min(count || 3, 3));
    undo.push(() => geometry.setDrawRange(start, count));
  });
  try {
    draw();
  } finally {
    while (undo.length) undo.pop()();
  }
}
