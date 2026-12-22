// SW29. Geometrically similar thin, rigid panels with a common mass per panel.
// Coordinates in the optics and rendering meshes stay in panel-side units.
const Panel29=(()=>{
'use strict';
const node=typeof module!=='undefined' && module.exports;
const O=node?require('./optical.js'):Optics29,D=node?require('./dynamics.js'):Dynamics29;
function configure(sideMM=50,panelG=10){
  if(!Number.isFinite(sideMM)||!Number.isFinite(panelG)||sideMM<5||sideMM>100||panelG<.05||panelG>100)
    throw RangeError('invalid panel dimensions');
  const s=sideMM/50,m=panelG/10,area=s*s;
  const standard=s===1&&m===1;
  const geometry=id=>{
    const body=O.geometry(id);
    body.grams=panelG*body.faces.length;
    return body;
  };
  function solve(id,direction,rho=.65,flux=1361,collect=false){
    // With identical dimensionless ray paths, incident power scales as area.
    const v=O.solve(id,direction,rho,flux*area,collect);
    if(standard)return v;
    v.flux=flux;
    v.grams=panelG*v.faces.length;
    v.acceleration=O.mul(v.force,1/v.grams);
    v.projection*=area;
    v.torque=O.mul(v.torque,s);
    v.errL*=s;
    for(const panel of v.detail){
      panel.area*=area;
      panel.torque=O.mul(panel.torque,s);
    }
    return v;
  }
  // J/J0 = m*s² and torque/torque0 = s³. Thus a reference body at
  // flux*s/m has the same attitude history, but p and v are 1/s as large.
  // Keep the angular time resolution for light builds and retain 2 s exports.
  const substeps=Math.max(1,2**Math.ceil(Math.log2(s/m)/2)),step=2/substeps;
  function flight(id,direction,rho=.65,flux=1361){
    if(standard)return D.flight(id,direction,rho,flux,300,2);
    const raw=D.flight(id,direction,rho,flux*(s/m),300,step);
    return raw.filter((_,i)=>i%substeps===0).map(h=>({...h,p:O.mul(h.p,s),v:O.mul(h.v,s)}));
  }
  return Object.freeze({sideMM,panelG,s,area,step,geometry,solve,flight});
}
return configure;
})();
if(typeof module!=='undefined')module.exports=Panel29;
