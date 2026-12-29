// Faces turned to the sun are lit, so only the ones turned away need to cast a
// shadow. Free of three.js, because workers ask it too.
export function leeward(position, a, b, c, sun) {
  const ax = position[a * 3], ay = position[a * 3 + 1], az = position[a * 3 + 2];
  const ux = position[b * 3] - ax, uy = position[b * 3 + 1] - ay, uz = position[b * 3 + 2] - az;
  const vx = position[c * 3] - ax, vy = position[c * 3 + 1] - ay, vz = position[c * 3 + 2] - az;
  return (uy * vz - uz * vy) * sun.x + (uz * vx - ux * vz) * sun.y + (ux * vy - uy * vx) * sun.z < 0;
}
