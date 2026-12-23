'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path');
const report=path.resolve(__dirname,'../../../../verify-sun097/noon-20261223/report.html');
// Fresh clones have no local search directory. Exercise the actual template
// against a recorded set of display inputs in that case.
const html=fs.existsSync(report)?fs.readFileSync(report,'utf8'):
 fs.readFileSync(path.join(__dirname,'view.in'),'utf8').replace('/*STUDYDATA*/',()=>
  JSON.stringify(require('./fixtures/view.json')).replaceAll('<','\\u003c'));
assert(!/https?:|<iframe|<script src=|fetch\(/.test(html));
const elements={},tabs=Array.from(html.matchAll(/data-tab="(\w+)"/g),m=>({dataset:{tab:m[1]},setAttribute(k,v){this[k]=v}}));
for(const match of html.matchAll(/id="(\w+)"/g))elements[match[1]]={textContent:'',innerHTML:'',value:'',clientWidth:338};
for(const m of html.matchAll(/<select id="(\w+)"><option value="([^"]+)"/g))elements[m[1]].value=m[2];
elements.hops.value='8';
const env={document:{getElementById:id=>elements[id],querySelectorAll:()=>tabs},window:{addEventListener(){}}};
const src=html.match(/<script>([\s\S]+)<\/script>/)[1];
new vm.Script(src).runInNewContext(env,{timeout:4000});
const data=vm.runInNewContext('D',env);
function good(el){
 assert(!/undefined|NaN|Infinity/.test(el.innerHTML+el.textContent));
}
for(const t of tabs){t.onclick();assert.equal(t['aria-pressed'],'true')}
for(const v of [1,0])for(const m of data.moon.filter(d=>d.sub==='flood'&&d.earth===1)){elements.earth.value=v;elements.link.value=m.key;elements.link.onchange();good(elements.mstats)}
for(const t of [2000,-2000])for(let i=1;i<=4;i++){
 elements.sign.value=t;elements.quantity.value=i;elements.sign.onchange();good(elements.chart);
 assert.equal(elements.chart.innerHTML.split('<polyline').length,4);
}
for(const id of Object.keys(data.layouts))for(const v of [0,-.4,.4])for(const tag of ['core','legacy','long']){
 elements.layout.value=id;elements.dv.value=v;elements.scenario.value=tag;elements.layout.onchange();good(elements.direction);assert.equal(elements.direction.innerHTML.split('<tr>').length,6);
}
for(const [cuts,h,n] of [[0,0,1],[0,8,17],[0,16,32],[1,30,31],[1,31,32],[2,31,16]]){
 elements.hops.value=h;elements.broken.value=cuts;elements.hops.oninput();assert(elements.ring.innerHTML.includes('>'+n+' / 32<'));
}
for(const el of Object.values(elements))good(el);
console.log('PASS 4 tabs, 16 link and gravity combinations, 8 plots, 117 solar selectors, 6 relay cases.');
console.log('Report snapshots:',data.s.status,data.s.completedSets,data.total,data.ok,data.groupsAll);
