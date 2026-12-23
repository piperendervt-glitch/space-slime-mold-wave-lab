'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('./model.js');
const right = Math.PI / 2;
const sigma = 5.670374419e-8;

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${actual} vs ${expected}, tolerance ${tolerance}`);
}

test('incident energy is reflected, absorbed or transmitted once, including the web', () => {
  for (const web of [0, 1.2, 8]) for (const rho of [0, 86, 100]) {
    const k = M.prepare({web, rho, cover: 64});
    for (const a of [0, .14, 1.3, right]) for (const b of [0, .94, right]) {
      for (const light of [0, .35, 1]) {
        const q = M.optics(k, a, b, light);
        const solar = k.p.sun * M.area * light;
        near(q.absorbed + q.reflected + q.passed, solar, 2e-15);
        near(q.absorbed, q.web + q.foilAbs, 1e-15);
        near(q.ha + q.hb, q.web * k.p.efficiency / 100, 1e-15);
        for (const x of [q.absorbed, q.passed, q.reflected, q.ha, q.hb, q.fx]) assert.ok(x >= 0);
        assert.ok(Math.hypot(q.fx, q.fy) * M.c <= 2 * (solar - q.passed) + 3e-15);
      }
    }
  }
});

test('internal conduction cancels, heat storage plus net radiation equals absorbed power', () => {
  const k = M.prepare({route: 100, web: 8, efficiency: 100, capacity: 5});
  for (const s of [{ta: 421, tb: 275, tc: 193}, {ta: M.env, tb: M.env, tc: M.env}]) {
    const radiation = sigma * (M.bankEA * (s.ta ** 4 + s.tb ** 4 - 2 * M.env ** 4)
      + M.baseEA * (s.tc ** 4 - M.env ** 4));
    for (const light of [0, 1]) {
      const q = M.optics(k, .4, 1.3, light), d = M.rates(k, s, q);
      near(d.radiated, radiation, 1e-15);
      near(k.C * (d.ta + d.tb) + M.Cbase * d.tc + radiation, q.absorbed, 1e-15);
      if (!light && s.ta === M.env) near(Math.hypot(d.ta, d.tb, d.tc), 0, 0);
      // Check the applied heat step as well as the instantaneous balance.
      const dt = 2, next = {...s, a: .4, b: 1.3};
      const mid = M.advance(k, next, light, dt);
      const stored = k.C * ((next.ta - s.ta) + (next.tb - s.tb)) + M.Cbase * (next.tc - s.tc);
      const midFlux = key => sigma * ((s[key] + dt * d[key] / 2) ** 4 - M.env ** 4);
      const emitted = M.bankEA * (midFlux('ta') + midFlux('tb')) + M.baseEA * midFlux('tc');
      near(stored, dt * (mid.absorbed - emitted), 3e-13);
    }
  }
});

test('normal perfect reflection gives 2P/c, absorption gives P/c, edge-on leaves web pressure', () => {
  const mirror = M.prepare({web: 0, rho: 100}), black = M.prepare({web: 0, rho: 0});
  const hit = mirror.p.sun * M.area * mirror.p.cover / 100;
  near(M.optics(mirror, right, right).fx * M.c, 2 * hit, 1e-15);
  near(M.optics(black, right, right).fx * M.c, hit, 1e-15);
  near(M.optics(black, right, 0).fy, 0, 0);
  near(M.optics(mirror, 0, 0).fx, 0, 0);
  const k = M.prepare();
  near(M.optics(k, 0, 0).fx * M.c, k.p.sun * M.area * k.p.web / 100, 1e-15);
  for (const angle of [0, .13, .87, right]) near(M.optics(k, angle, angle).fy, 0, 0);
  const a = M.optics(mirror, Math.PI / 4, 0);
  near(a.fy, a.fx, 1e-23);
  assert.ok(a.fy > 0);
});

test('swapping optical routing swaps temperatures and opening, reversing transverse force', () => {
  const left = M.prepare({route: 80}), rightBank = M.prepare({route: 20});
  const p = M.initial(left), q = M.initial(rightBank);
  for (let i = 0; i < 900; i++) {
    M.advance(left, p, 1, 2);
    M.advance(rightBank, q, 1, 2);
  }
  assert.ok(p.ta > p.tb && p.a > p.b);
  near(p.ta, q.tb, 1e-10);
  near(p.tb, q.ta, 1e-10);
  near(p.tc, q.tc, 1e-10);
  near(p.a, q.b, 1e-12);
  near(p.b, q.a, 1e-12);
  const a = M.optics(left, p.a, p.b), b = M.optics(rightBank, q.a, q.b);
  assert.ok(Math.abs(a.fy) > 1e-12);
  near(a.fx, b.fx, 1e-20);
  near(a.fy, -b.fy, 1e-20);
});

test('lunar shadow turns off optical forces and allows cooling and closure, followed by reheating', () => {
  const {series, events} = M.run();
  assert.deepEqual(events.map(e => e.lit), [false, true]);
  const dark = series.filter(r => !r.lit);
  assert.ok(dark.length > 0);
  for (const r of dark) {
    near(r.absorbed + r.passed + r.reflected, 0, 0);
    near(Math.hypot(r.fx, r.fy), 0, 0);
  }
  const start = dark[0], end = dark.at(-1), restored = series.at(-1);
  for (const key of ['ta', 'tb', 'a', 'b']) {
    assert.ok(start[key] > end[key]);
    assert.ok(restored[key] > end[key]);
  }
  assert.ok(end.a < 1e-6 && end.b < 1e-6);
});

test('no expansion and equal cold and fixed angles reproduce the fixed trajectory', () => {
  const result = M.run({alpha: 0, cold: 45, fixed: 45, laps: 2});
  assert.ok(result.peak > 0);
  for (const r of result.series) {
    near(r.sep, 0, 1e-11);
    near(r.fx, r.ctrlFx, 1e-22);
    near(r.speed, r.ctrlSpeed, 1e-14);
  }
});

test('zero solar flux gives no drift even with a nonzero initial opening', () => {
  const result = M.run({sun: 0, cold: 90});
  near(result.peak, 0, 0);
  near(result.peakFixed, 0, 0);
  assert.ok(result.series.at(-1).ta < M.Tstart);
});

test('thermal and orbital convergence for default parameters over one revolution', () => {
  const results = [2, 1, .5].map(dt => M.run({laps: 1}, dt));
  const [coarse, medium, fine] = results.map(r => r.series.at(-1));
  const distance = (a, b) => Math.hypot(a.along - b.along, a.radial - b.radial);
  assert.ok(distance(coarse, fine) < 1e-4);
  assert.ok(distance(medium, fine) < .5 * distance(coarse, fine));
  for (const key of ['ta', 'tb', 'tc']) near(coarse[key], fine[key], .001);
  for (const key of ['a', 'b']) near(coarse[key], fine[key], 1e-5);
  near(results[0].maxT, results[2].maxT, .005);
});

test('finite temperatures and bounded angles at extreme inputs and long integrations', () => {
  const hot = {sun: 1600, web: 8, route: 0, efficiency: 100, cover: 64, rho: 0,
    alpha: 25, h: 3, length: 3, capacity: 5, lag: 0, laps: 30};
  for (const params of [hot, {...hot, rho: 100, route: 100, lag: 180, cold: 90, laps: 2}]) {
    const {series, events, end} = M.run(params);
    assert.equal(events.length, params.laps * 2);
    near(series.at(-1).t, end, 1e-9);
    for (const r of series) {
      assert.ok(Object.values(r).every(Number.isFinite));
      assert.ok(Math.min(r.ta, r.tb, r.tc) >= M.env - 1e-9);
      assert.ok(r.a >= 0 && r.a <= right && r.b >= 0 && r.b <= right);
    }
  }
});

test('a sparse collector alone stays below the switch temperature; lower infrared loss changes this', () => {
  const normal = M.run({web:.1}), low = M.run({web:.1, ea:4});
  assert.ok(normal.maxT < M.Tref && normal.maxA === 0 && normal.maxB === 0);
  assert.ok(low.maxT > M.Tref && low.maxA > 0 && low.maxB > 0);
  for (const ea of [3,60]) for(const contact of [0,100]) {
    const trial = M.run({web:8,sun:1600,route:100,efficiency:100,capacity:5,ea,contact});
    assert.ok(trial.series.every(s => Number.isFinite(s.ta+s.tb+s.tc) && Math.min(s.ta,s.tb,s.tc)>=M.env-1e-6));
  }
});

test('out of range inputs cannot bypass physical constraints', () => {
  for (const [k, [low, high]] of Object.entries(M.limits)) {
    for (const v of [low - .1, high + .1, NaN, Infinity]) {
      assert.throws(() => M.prepare({[k]: v}), RangeError);
    }
  }
  assert.throws(() => M.prepare({laps: 1.5}), RangeError);
  assert.throws(() => M.run({}, 0), RangeError);
});
