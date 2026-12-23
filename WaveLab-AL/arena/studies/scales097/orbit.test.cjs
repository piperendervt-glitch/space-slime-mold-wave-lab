'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const orbit = require('./orbit.js');
const {radius: R, period: T} = orbit;
const mu = 4.9028e12, V = Math.sqrt(mu / R);

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${actual} vs ${expected}, tolerance ${tolerance}`);
}

test('counterclockwise reference, Sun side start and exact zero deviations over 30 orbits', () => {
  const p = orbit.init();
  assert.equal(R, 1837400);
  near(T, 2 * Math.PI * R / V, 1e-10);
  near(orbit.sample(p, 0).x, -R, 0);
  near(orbit.sample(p, T / 4).y, -R, 1e-9);
  near(orbit.sample(p, T / 2).x, R, 1e-9);
  for (let t = 0; t < 30 * T; t += 2) {
    orbit.step(p, t, Math.min(2, 30 * T - t), 0, 0);
  }
  assert.equal(orbit.sample(p, 30 * T).error, 0);
  assert.equal(orbit.sample(p, 30 * T).speed, 0);
});

test('cylindrical eclipse has the analytic duration, including partial 2 s steps', () => {
  const p = orbit.init();
  const shadow = T * Math.asin(1737400 / R) / Math.PI;
  assert.equal(orbit.isLit(p, 0), true);
  assert.equal(orbit.isLit(p, T / 2), false);
  assert.equal(orbit.isLit(p, T), true);
  let duration = 0, partial = 0;
  for (let t = 0; t < T; t += 2) {
    const dt = Math.min(2, T - t);
    const f = orbit.lightFraction(p, t, dt);
    assert.ok(f >= 0 && f <= 1);
    duration += dt * (1 - f);
    if (f > 0 && f < 1) partial++;
  }
  assert.equal(partial, 2);
  near(duration, shadow, 3e-6);
});

// Independent inertial integration, without the relative-motion formulation.
function inertialReference(duration, ax, ay) {
  const h = 0.25;
  let p = [-R, 0, 0, -V];
  function rates([x, y, vx, vy]) {
    const g = -mu / Math.hypot(x, y) ** 3;
    return [vx, vy, g * x + ax, g * y + ay];
  }
  const stage = (k, dt) => rates(p.map((x, i) => x + dt * k[i]));
  for (let t = 0; t < duration; t += h) {
    const k1 = rates(p), k2 = stage(k1, h / 2), k3 = stage(k2, h / 2), k4 = stage(k3, h);
    p = p.map((x, i) => x + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  }
  return p;
}

test('forced orbit agrees with integration in full inertial coordinates', () => {
  const duration = 7100, ax = 1.4e-6, ay = -3.2e-7;
  const p = orbit.init();
  for (let t = 0; t < duration; t += 2) orbit.step(p, t, 2, ax, ay);
  const out = orbit.sample(p, duration);
  const [x, y, vx, vy] = inertialReference(duration, ax, ay);
  const angle = Math.PI + V / R * duration;
  const c = Math.cos(angle), s = Math.sin(angle);
  near(out.x, x, 2e-5);
  near(out.y, y, 2e-5);
  near(out.along, -s * x + c * y, 2e-5);
  near(out.radial, c * x + s * y - R, 2e-5);
  near(out.error, Math.hypot(x - R * c, y - R * s), 2e-5);
  near(out.speed, Math.hypot(vx + V * s, vy - V * c), 2e-8);
});

test('2 s vs 1 s convergence after 30 orbits under constant acceleration', () => {
  function run(dt) {
    const p = orbit.init();
    for (let t = 0; t < 30 * T; t += dt) {
      orbit.step(p, t, Math.min(dt, 30 * T - t), 1.2e-6, 2e-7);
    }
    return orbit.sample(p, 30 * T);
  }
  const coarse = run(2), fine = run(1);
  near(coarse.along, fine.along, 1e-5);
  near(coarse.radial, fine.radial, 1e-5);
  near(coarse.speed, fine.speed, 1e-8);
});
