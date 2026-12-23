'use strict';
// In-plane offsets in units of the distance between adjacent cells.
// +x is prograde, +z points away from the Sun. Stars have a hub at index 0.
// Opposite nodes have identical degree, so adding half a segment mass at each
// endpoint preserves the initial mass center for equal 10 g cells.
const h = Math.sqrt(3)/2;
const shapes = {
  solo:   ['単体', [[0,0]]],
  pairr:  ['径方向2体', [[0,-.5],[0,.5]]],
  pairx:  ['進行方向2体', [[-.5,0],[.5,0]]],
  chain3: ['径方向3体', [[0,-1],[0,0],[0,1]]],
  chain5: ['径方向5体', [[0,-2],[0,-1],[0,0],[0,1],[0,2]]],
  star5:  ['十字型5体', [[0,0],[0,1],[1,0],[0,-1],[-1,0]]],
  star7:  ['放射型7体', [[0,0],[0,1],[h,.5],[h,-.5],[0,-1],[-h,-.5],[-h,.5]]]
};
const layouts = {};
for (const [id,[name,coords]] of Object.entries(shapes)) {
  const count = coords.length;
  if (id === 'solo') layouts[id] = {label:name,count,linked:false};
  else {
    layouts[id] = {label:name+'（紐あり）',count,linked:true};
    layouts['u'+id] = {label:name+'（紐なし）',count,linked:false};
  }
}

function build(id,spacingM,lineMgPerM=0) {
  if (typeof id !== 'string' || !Object.hasOwn(layouts,id)) throw new RangeError('Unknown layout');
  if (id === 'solo') return {points:[{x:0,z:0,extraMass:0}],edges:[]};
  if (!Number.isFinite(spacingM) || spacingM <= 0 ||
      !Number.isFinite(lineMgPerM) || lineMgPerM < 0) throw new RangeError('Invalid spacing or line density');
  const {linked} = layouts[id];
  const key = linked ? id : id.slice(1);
  const points = shapes[key][1].map(([x,z])=>({x:x*spacingM,z:z*spacingM,extraMass:0}));
  const edges = [];
  if (linked) {
    const halfMassKg = spacingM*lineMgPerM*5e-7;
    for (let j=1;j<points.length;j++) {
      const i = key.startsWith('star') ? 0 : j-1;
      edges.push([i,j,spacingM]);
      points[i].extraMass += halfMassKg;
      points[j].extraMass += halfMassKg;
    }
  }
  if (!points.every(p=>[p.x,p.z,p.extraMass].every(Number.isFinite))) throw new RangeError('Layout overflow');
  return {points,edges};
}
module.exports = {layouts,build};
