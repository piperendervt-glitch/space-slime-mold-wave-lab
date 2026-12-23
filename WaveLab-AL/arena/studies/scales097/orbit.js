// Planar Moon point mass. SI units. The Sun is fixed at -X, rays propagate along +X.
const LunarOrbit = (() => {
  'use strict';
  const moon = 1737400, radius = moon + 100000, mu = 4.9028e12;
  const n2 = mu / radius ** 3, n = Math.sqrt(n2), period = 2 * Math.PI / n;

  // r, s are projections of the position error on the outward and prograde
  // axes of the unperturbed reference. u, v are their rotating-frame rates.
  function init() { return {r: 0, s: 0, u: 0, v: 0}; }

  function sample({r, s, u, v}, t) {
    const c = Math.cos(n * t), d = Math.sin(n * t);
    return {
      x: -(radius + r) * c + s * d, y: -(radius + r) * d - s * c,
      along: s, radial: r, error: Math.hypot(r, s),
      speed: Math.hypot(u - n * s, v + n * r)
    };
  }

  function isLit(state, t) {
    const {x, y} = sample(state, t);
    return x <= 0 || Math.abs(y) >= moon;
  }

  // For short steps (nominally 2 s) crossing at most one limb, predict
  // the boundary time with a local quadratic. Light acceleration is omitted
  // only for locating the shadow edge. This does not advance the state.
  function lightFraction(state, t, dt) {
    const {x, y} = sample(state, t);
    const {r, s, u, v} = state;
    const vy = -(u - n * s) * Math.sin(n * t) - (v + n * (radius + r)) * Math.cos(n * t);
    const ay = -mu * y / (x * x + y * y) ** 1.5;
    const yEnd = y + dt * (vy + 0.5 * dt * ay);
    if (x <= 0) return 1;
    const lit = Math.abs(y) >= moon;
    if (lit === (Math.abs(yEnd) >= moon)) return Number(lit);
    const delta = Math.sign(y) * moon - y;
    // Rationalized quadratic root continuous as ay tends to zero.
    const crossing = 2 * delta / (vy + Math.sign(vy) * Math.sqrt(vy * vy + 2 * ay * delta));
    const f = Math.max(0, Math.min(1, crossing / dt));
    return lit ? f : 1 - f;
  }

  // Exact centrifugal + central gravity coefficient n² - mu/|position|³.
  // Evaluating the small difference via log1p/expm1 preserves weak forces.
  function gravity(r, s) {
    const q = (r * (2 * radius + r) + s * s) / (radius * radius);
    return -n2 * Math.expm1(-1.5 * Math.log1p(q));
  }

  // Classical RK4 in the rotating frame. Light acceleration is specified in
  // inertial axes and is held constant over dt. The caller handles shadowing.
  function step(state, t, dt, ax = 0, ay = 0) {
    const {r, s, u, v} = state;
    const h = dt / 2;
    const c = Math.cos(n * t), d = Math.sin(n * t);
    const g = gravity(r, s);
    const ar = 2 * n * v + g * (radius + r) - ax * c - ay * d;
    const as = -2 * n * u + g * s + ax * d - ay * c;

    const cm = Math.cos(n * (t + h)), dm = Math.sin(n * (t + h));
    const am = -ax * cm - ay * dm, bm = ax * dm - ay * cm;
    const r2 = r + h * u, s2 = s + h * v, u2 = u + h * ar, v2 = v + h * as;
    const g2 = gravity(r2, s2);
    const ar2 = 2 * n * v2 + g2 * (radius + r2) + am;
    const as2 = -2 * n * u2 + g2 * s2 + bm;

    const r3 = r + h * u2, s3 = s + h * v2, u3 = u + h * ar2, v3 = v + h * as2;
    const g3 = gravity(r3, s3);
    const ar3 = 2 * n * v3 + g3 * (radius + r3) + am;
    const as3 = -2 * n * u3 + g3 * s3 + bm;

    const ce = Math.cos(n * (t + dt)), de = Math.sin(n * (t + dt));
    const r4 = r + dt * u3, s4 = s + dt * v3, u4 = u + dt * ar3, v4 = v + dt * as3;
    const g4 = gravity(r4, s4);
    const ar4 = 2 * n * v4 + g4 * (radius + r4) - ax * ce - ay * de;
    const as4 = -2 * n * u4 + g4 * s4 + ax * de - ay * ce;
    state.r += dt / 6 * (u + 2 * (u2 + u3) + u4);
    state.s += dt / 6 * (v + 2 * (v2 + v3) + v4);
    state.u += dt / 6 * (ar + 2 * (ar2 + ar3) + ar4);
    state.v += dt / 6 * (as + 2 * (as2 + as3) + as4);
  }

  return {period, radius, init, isLit, lightFraction, step, sample};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = LunarOrbit;
