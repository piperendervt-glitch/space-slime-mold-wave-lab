'use strict';
const assert = require('node:assert/strict');
const {layouts,build} = require('./layouts.cjs');
const designs = {
  pairr:[2,1],pairx:[2,1],chain3:[3,2],chain5:[5,4],star5:[5,2],star7:[7,2]
};
const near = (a,b,tol=1e-12)=>assert(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b);
const distance = (a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
assert.equal(Object.keys(layouts).length,13);
assert.deepEqual(build('solo',0),{points:[{x:0,z:0,extraMass:0}],edges:[]});
assert.equal(layouts.solo.linked,false);
assert.equal(layouts.solo.count,1);
assert.equal(new Set(Object.values(layouts).map(s=>s.label)).size,13);
let checks=0;
for (const [name,[count,span]] of Object.entries(designs)) {
  for (const spacing of [0.25,1000,1e5,1e6]) for (const rho of [0,.001,.2]) {
    const linked=build(name,spacing,rho),free=build('u'+name,spacing,rho);
    const coords=s=>s.points.map(({x,z})=>[x,z]);
    assert.deepEqual(coords(linked),coords(free));
    for (const [id,s] of [[name,linked],['u'+name,free]]) {
      const connected=s===linked;
      assert.equal(layouts[id].linked,connected);
      assert.equal(layouts[id].count,count);
      assert.equal(s.points.length,count);
      assert.equal(s.edges.length,connected?count-1:0);
      const deg=Array(count).fill(0);
      for (const [i,j,length] of s.edges) {
        assert(i<j);deg[i]++;deg[j]++;
        assert.equal(length,spacing);
        near(distance(s.points[i],s.points[j]),length);
      }
      if (connected) {
        if (name.startsWith('star'))assert.deepEqual(deg,[count-1,...Array(count-1).fill(1)]);
        else assert.deepEqual(deg,[1,...Array(count-2).fill(2),1]);
      }
      let mx=0,mz=0,mass=0,largest=0,smallest=Infinity;
      for (const [i,p] of s.points.entries()) {
        near(p.extraMass,deg[i]*rho*spacing/2e6);
        const m=.010+p.extraMass;
        mx+=p.x*m;mz+=p.z*m;mass+=m;
        assert(s.points.some(q=>q.x===-p.x&&q.z===-p.z&&p.extraMass===q.extraMass));
        for (const q of s.points.slice(i+1)) {
          const d=distance(p,q);largest=Math.max(largest,d);smallest=Math.min(smallest,d);
        }
      }
      near(mass,count*.010+s.edges.length*spacing*rho/1e6);
      near(mx/(mass*spacing),0);near(mz/(mass*spacing),0);
      near(largest,span*spacing);near(smallest,spacing);
      if (name==='pairx') assert(s.points.every(p=>p.z===0));
      else if (!name.startsWith('star')) assert(s.points.every(p=>p.x===0));
      checks++;
    }
  }
}
for(const args of [['__proto__',10],['bogus',10],['chain3',0],['pairr',-42],['star5',Infinity],['upairr',3,-1],['star7',1,NaN]])
 assert.throws(()=>build(...args),RangeError);
const mutated=build('chain3',1,2);
mutated.points[1].x=50;mutated.edges[0][2]=10;
assert.equal(build('chain3',1,2).points[1].x,0);
assert.equal(build('chain3',1,2).edges[0][2],1);
console.log('PASS: solo and '+checks+' geometry, symmetry, span, cable mass and center checks; invalid inputs and instance isolation.');
