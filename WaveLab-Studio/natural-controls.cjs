// node natural-controls.cjs
// Read the saved hybrid designs and write a single CSV to stdout.
// Keep mass, inertia, centre of mass, solar coefficients and starting state fixed.
// Only the microwave response uses the height map in this model.
'use strict';
const assert = require('node:assert/strict');
const P = require('./physics.js');
const trials = require('./checks/studio-trials.json').filter(t => t.shape === 'hybrid');
const planets = ['moon', 'earth', 'mars', 'europa'];
assert.deepEqual(trials.map(t => t.c.planet).sort(), [...planets].sort());

// Distances to the reference circle are in mm. The window is the entire run
// for station keeping and the final recoverHold seconds for recovery tasks.
function windowPeak(run) {
  return run.stats.tailMax ?? run.stats.max;
}

// Compare vectors in the same inertial frame. Subtracting two scalar errors
// would lose directional information. The stored d vectors are in metres.
function separation(a, b) {
  assert.equal(a.rows.length, b.rows.length);
  let max = 0, final = 0;
  for (let i = 0; i < a.rows.length; i++) {
    const u = a.rows[i], v = b.rows[i];
    assert.equal(u.t, v.t);
    final = 1000 * Math.hypot(...u.d.map((x, k) => x - v.d[k]));
    max = Math.max(max, final);
  }
  return {max, final};
}

function compare(trial, oneOrbit = false) {
  const {id, h, best} = trial;
  const c = {...trial.c};
  assert.ok(c.gravity && c.gravScale === 1 && !c.drag && c.beam && c.solar);
  assert.notDeepEqual(h, best, 'The two height maps must actually differ.');
  if (oneOrbit) {
    assert.ok(c.planet === 'earth' && c.goal === 'track' && !c.kick);
    // Mean motion of the reference circle. Integrate the partial last step.
    c.duration = 2 * Math.PI / P.env(c, best).n;
  }

  function run(heights, beam, solar) {
    // The Mars trial retains the same prescribed impulse in every branch.
    const sim = P.simulate({...c, beam, solar}, heights);
    assert.ok(!sim.stats.impact && Math.abs(sim.stats.t - c.duration) < 1e-8);
    assert.ok(sim.rows.every(r => Number.isFinite(r.dist)));
    assert.equal(sim.rows.some(r => r.beam > 0), beam);
    assert.equal(sim.rows.some(r => r.sun > 0), solar);
    return sim;
  }

  const illuminated = oneOrbit ? null : run(best, true, true);
  const initial = run(h, false, true);
  const trained = run(best, false, true);
  const dark = run(best, false, false);
  const designChange = separation(initial, trained);
  const sunlight = separation(trained, dark);

  // Check every sample and the complete attitude, velocity, force and
  // position histories. These are exact checks, before any CSV formatting.
  assert.equal(designChange.max, 0);
  assert.deepEqual(initial, trained, 'Beam-off dynamics changed with tile heights.');
  for (const key of ['d', 'v', 'q', 'w']) {
    assert.deepEqual(trained.rows[0][key], dark.rows[0][key]);
  }
  if (oneOrbit) {
    assert.ok(trained.rows.some(r => r.shade), 'Expected an Earth eclipse.');
    assert.ok(dark.stats.max < 0.001, 'Check numerical drift on the reference orbit.');
  } else {
    assert.ok(Math.abs(windowPeak(illuminated) - trial.after.tailMax) < 1e-6);
  }

  return {
    mission: oneOrbit ? 'one_orbit' : id,
    planet: c.planet,
    duration_s: c.duration,
    dt_s: c.dt,
    window_s: c.goal === 'recover' ? c.recoverHold : c.duration,
    tolerance_mm: c.tol,
    kick_s: c.kick ? c.kickTime : '',
    solar_beam_trained_window_peak_mm: illuminated ? windowPeak(illuminated) : '',
    solar_initial_window_peak_mm: windowPeak(initial),
    solar_trained_window_peak_mm: windowPeak(trained),
    solar_max_design_separation_mm: designChange.max,
    dark_window_peak_mm: windowPeak(dark),
    solar_trained_final_mm: trained.rows.at(-1).dist,
    dark_final_mm: dark.rows.at(-1).dist,
    solar_vs_dark_max_separation_mm: sunlight.max,
    solar_vs_dark_final_separation_mm: sunlight.final
  };
}

const findTrial = planet => trials.find(t => t.c.planet === planet);
const results = planets.map(planet => compare(findTrial(planet)));
results.push(compare(findTrial('earth'), true));
console.log(Object.keys(results[0]).join(','));
for (const row of results) console.log(Object.values(row).join(','));
