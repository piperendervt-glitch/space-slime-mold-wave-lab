// Run with node test-rigid.cjs. No npm packages required.
const assert = require("node:assert/strict");
const path = require("node:path");
const src = require("node:fs").readFileSync(path.join(__dirname,"rigid.js"), "utf8");
const simulate = require("node:vm").runInNewContext(src+"\nflightPath;");
const zero = [0,0,0];
function close(actual, reference, tol=1e-10) {
  assert.equal(actual.length, reference.length);
  actual.forEach((v,i)=>assert.ok(Math.abs(v-reference[i]) <= tol,
    "component "+i+": "+v+" expected "+reference[i]));
}
const straight = simulate([1,-2,3],zero,10,1);
assert.equal(straight.length,901);
for (let t=0;t<=900;t++){
  const s = straight[t];
  close(s.p, [1,-2,3].map(f=>f*t*t/20000));
  close(s.v, [1,-2,3].map(f=>f*t/10000));
  close(s.q, [0,0,0,1]);
  close(s.w, zero);
}
const dark = simulate([1,1,1],[1,1,1],10,0)[900];
close(dark.p,zero);close(dark.q,[0,0,0,1]);
// Known constant angular acceleration around each principal axis.
for(let i=0;i<3;i++) {
  const torque = zero.slice(); torque[i] = 1;
  const alpha = 2e-3/(5*[2504,2504,5000][i]/12);
  const spin = simulate(zero,torque,5,2);
  for (const t of [0,1,90,450,900]){
    const halfAngle = alpha*t*t/4;
    close(spin[t].p,zero);
    close(spin[t].q,[...torque.map(n=>n*Math.sin(halfAngle)), Math.cos(halfAngle)]);
    close(spin[t].w,torque.map(n=>n*alpha*t));
  }
}
// Independent reference: scipy.integrate.solve_ivp DOP853, SI units, 900 s,
// rtol=1e-12, atol=1e-21, with a body-to-world matrix R and world momentum L.
// dL/dt=R*tau, omega_world=R inv(I_body) R.T L, dR/dt=[omega_world]x R.
// Frozen bilateral relief case at the highest power-to-mass ratio in the UI.
const history = simulate(
  [-1.0743718021183049,-.04532598739637549,.03126987767762722],
  [-.11302700831523935,-.13437322414670697,.4594626038830802],5,2);
for(const s of history) close([Math.hypot(...s.q)],[1],1e-14);
const last = history[900];
close(last.p,[-173.6730094791898,-12.490693626506344,2.180670776878271],1e-8);
close(last.v,[-.38455650913533485,-.039265876426865715,-.0014795842864224612]);
close(last.q,[-.0405046473126722,-.05440149910925906,.0892233921646526,.9936996712947901]);
close(last.w,[-.00016593218868570889,-.00025293468106144846,.0003969756897549824],1e-13);
console.log("Rigid-body tests passed (translation, zero power, 3 principal axes, coupled flight).");
