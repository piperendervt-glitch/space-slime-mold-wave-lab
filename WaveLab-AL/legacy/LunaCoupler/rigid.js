// Free flight from rest in vacuum. Forces (nN/W) and moments (nN mm/W)
// stay fixed in the body frame. Origin = assumed COM at (25, 0, 0.8) mm.
// Inertia approximation: a homogeneous 50 x 50 x 2 mm rectangular solid.
function flightPath(force, torque, massG, powerW) {
  if (![force, torque].every(a => a?.length === 3 && Array.from(a).every(Number.isFinite))
      || !Number.isFinite(massG) || massG <= 0 || !Number.isFinite(powerW) || powerW < 0)
    throw new RangeError("Invalid rigid-body parameters");
  // 1 nN = 0.001 g mm/s². Work in mm and s, dividing out the mass.
  const gain = 0.001 * powerW / massG;
  const [ax, ay, az] = Array.from(force, f => f * gain);
  const [tx, ty, tz] = Array.from(torque, t => t * gain);
  const ix = (50**2 + 2**2) / 12, iy = ix, iz = (50**2 + 50**2) / 12;
  // State order: world position, world velocity, body-to-world quaternion
  // (vector first), body angular velocity. q' = q (omega, 0) / 2.
  function derivative(s) {
    const [,,, vx, vy, vz, x, y, z, r, u, v, w] = s;
    const k = 2 / (x*x + y*y + z*z + r*r);
    const a = k * (y*az - z*ay), b = k * (z*ax - x*az), c = k * (x*ay - y*ax);
    return [
      vx, vy, vz,
      ax + r*a + y*c - z*b, ay + r*b + z*a - x*c, az + r*c + x*b - y*a,
      (r*u + y*w - z*v)/2, (r*v + z*u - x*w)/2, (r*w + x*v - y*u)/2,
      -(x*u + y*v + z*w)/2,
      (tx + (iy - iz)*v*w)/ix, (ty + (iz - ix)*w*u)/iy, (tz + (ix - iy)*u*v)/iz
    ];
  }
  const s = [0,0,0, 0,0,0, 0,0,0,1, 0,0,0], samples = [];
  const offset = (d, dt) => s.map((val,i) => val + dt*d[i]);
  for (let sec=0; sec<=900; sec++) {
    samples.push({p:s.slice(0,3), v:s.slice(3,6), q:s.slice(6,10), w:s.slice(10,13)});
    if (sec === 900) break;
    // Classical RK4, h = 1 s. Angular increments are small for the two
    // supplied field solutions in the 5–100 g, 0.1–2 W display range.
    const a = derivative(s), b = derivative(offset(a, .5));
    const c = derivative(offset(b, .5)), d = derivative(offset(c, 1));
    for (let i=0; i<13; i++) s[i] += (a[i] + 2*b[i] + 2*c[i] + d[i])/6;
    const norm = Math.hypot(s[6],s[7],s[8],s[9]);
    for (let i=6; i<10; i++) s[i] /= norm;
  }
  return samples;
}
