// Recreate SW29 dynamics reports: node dynamic-test.cjs [output-directory]
'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const O=require('./optical.js'),D=require('./dynamics.js');
const {add,sub,cross,mul,norm,unit}=O;
const {rotate,unrotate,flight,inertia,freeRotation}=D;
const axes=[0,1,2], dot=(x,y)=>x.reduce((s,t,i)=>s+t*y[i],0);
const mv=(A,x)=>A.map(row=>dot(row,x));
const deg=180/Math.PI;
const angle=(a,b=[0,0,0,1])=>4*deg*Math.asin(Math.min(1,Math.min(norm(sub(a,b)),norm(add(a,b)))/2));
const ids=Object.keys(O.catalog);
const dirs=[[0,0,1],[1,2,3],[-1,-2,-3],[3,-1,2],[1,0,0],[-1,-1,-1]];
const flux=1361,rho=.65;
const checkOnly=process.argv.includes('--check');
function save(out,name,rows){
  const keys=Object.keys(rows[0]);
  const lines=[keys.join(',')];
  for(const row of rows){
    const cells=keys.map(k=>row[k]);
    assert(cells.every(x=>(typeof x==='string'&&!/[,\r\n]/.test(x))||Number.isFinite(x)));
    lines.push(cells.join(','));
  }
  const data=lines.join('\n')+'\n',target=path.join(out,name);
  if(checkOnly){
    const saved=fs.readFileSync(target,'utf8').replace(/\r\n/g,'\n');
    assert(saved===data,'Saved record changed: '+name);
  }else fs.writeFileSync(target,data);
}
function xyz(key,v){return Object.fromEntries(v.map((x,i)=>[key+'_'+'xyzw'[i],x]))}
function independentInertia(id){
  // Four Gaussian nodes per face integrate quadratic mass moments exactly.
  const {faces}=O.geometry(id),samples=[];
  for(const [normal,z] of faces)for(const x of [-1,1])for(const y of [-1,1]){
    const r=O.V(normal,z);
    r[(normal+1)%3]=x/Math.sqrt(12);r[(normal+2)%3]=y/Math.sqrt(12);
    samples.push(mul(r,.05));
  }
  const com=mul(samples.reduce(add),1/samples.length);
  assert(norm(sub(com,mul(O.geometry(id).com,.05)))<1e-16);
  const K=axes.map(()=>[0,0,0]);
  for(const sample of samples){
    const r=sub(sample,com);
    for(const i of axes)for(const j of axes)
      K[i][j]+=.0025*dot(cross(O.V(i),r),cross(O.V(j),r));
  }
  return K;
}
function linSolve(A,b){
  // Independent positive-definite elimination, used to evaluate free spin.
  const B=A.map((row,i)=>[...row,b[i]]);
  for(const j of axes){
    const pivot=B[j][j];
    assert(pivot>0);
    B[j]=mul(B[j],1/pivot);
    for(const i of axes)if(i!==j)B[i]=sub(B[i],mul(B[j],B[i][j]));
  }
  return B.map(r=>r[3]);
}
function spinTrial(id){
  const J=inertia(id), K=independentInertia(id);
  const tensorResidual=norm(sub(J.flat(),K.flat()));
  assert(tensorResidual<1e-18);
  const q0=unit([.2,-.1,.3,.8]),L=rotate(q0,mv(K,[.008,-.002,.006]));
  function energy(q){
    const m=unrotate(q,L);
    return .5*dot(m,linSolve(K,m));
  }
  let q=q0, energyDrift=0;
  const H0=energy(q0);
  for(let i=0;i<300;i++){
    q=freeRotation(id,q,L,2);
    energyDrift=Math.max(energyDrift,Math.abs(energy(q)/H0-1));
  }
  for(let i=0;i<300;i++)q=freeRotation(id,q,L,-2);
  const reversed=angle(q,q0);
  assert(energyDrift<1e-11 && reversed<1e-9);
  return {id,grams:O.geometry(id).grams,Jxx:J[0][0],Jyy:J[1][1],Jzz:J[2][2],
          Jxy:J[0][1],Jxz:J[0][2],Jyz:J[1][2],tensor_residual_kgm2:tensorResidual,
          energy_relative_drift:energyDrift,reverse_error_deg:reversed};
}
function basics(){
  // Execute the exact browser branch with no CommonJS loader in the VM.
  const context=vm.createContext({});
  for(const file of ['optical.js','dynamics.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
  const test=vm.runInContext('JSON.stringify(Dynamics29.flight("corner3",[3,-1,2],.65,1361,300,2))',context);
  assert.equal(test,JSON.stringify(flight('corner3',[3,-1,2])));
  assert.deepEqual(flight('plate',[0,0,1],rho,flux,5,2).map(s=>s.t),[0,2,4,5]);
  assert.equal(flight('plate',[0,0,1],rho,flux,0).length,1);
  assert.throws(()=>flight('plate',[0,0,0]));
  assert.throws(()=>flight('plate',[1,0,0],rho,flux,300,0));
  const q=unit([.2,.35,-.5,1]);
  for(const axis of axes)assert(norm(sub(unrotate(q,rotate(q,O.V(axis))),O.V(axis)))<1e-14);
  for(const id of ids){
    const dark=flight(id,[1,2,3],rho,0);
    for(const s of dark){
      assert.equal(norm(s.p)+norm(s.v)+norm(s.omega)+angle(s.q),0);
    }
  }
  for(const r of [0,rho,1]){
    const a=(1+r)*flux*.05**2/299792458/.01;
    for(const s of flight('plate',[0,0,1],r,flux,600)){
      assert(norm(sub(s.p,[0,0,.5*a*s.t*s.t]))<1e-13);
      assert(norm(sub(s.v,[0,0,a*s.t]))<1e-14);
    }
  }
  assert.equal(norm(flight('plate',[1,0,0]).at(-1).p),0);
}
function trial(id,duration,beam,tracks){
  const mode={id,...xyz('beam',beam),duration_s:duration};
  const [coarse,std,fine]=[4,2,1].map(h=>flight(id,beam,rho,flux,duration,h));
  const J=independentInertia(id),mass=O.geometry(id).grams/1000;
  let impulse=[0,0,0],rot=[0,0,0],previous=null,incident=0,reflected=0,heat=0;
  let kinetic=0,mechanicalWork=0,workErr=0,beta=0;
  let pErr=0,lErr=0,qErr=0,peak=0,maxTau=0,maxPower=0,minPower=Infinity,solverResidual=0;
  let p42=0,p21=0,q42=0,q21=0,v21=0,w21=0;
  const start=O.solve(id,beam,rho,flux);
  for(const [j,s] of std.entries()){
    const ray=O.solve(id,unrotate(s.q,beam),rho,flux);
    const f=rotate(s.q,ray.force),tau=rotate(s.q,ray.torque);
    const force=mul(f,1e-9),torque=mul(tau,1e-12),aboutOrigin=add(torque,cross(s.p,force));
    const spin=rotate(s.q,mv(J,unrotate(s.q,s.omega)));
    const linear=mul(s.v,mass),total=add(spin,cross(s.p,linear));
    kinetic=.5*(dot(linear,s.v)+dot(spin,s.omega));
    const mech=dot(force,s.v)+dot(torque,s.omega);
    beta=Math.max(beta,(norm(s.v)+Math.sqrt(3)*.05*norm(s.omega))/299792458);
    assert(dot(f,unit(beam))>=-1e-11);
    assert(ray.errP<1e-8 && ray.errL<1e-7 && ray.errW<1e-9);
    solverResidual=Math.max(solverResidual,ray.errW);
    if(previous){
      const half=.5*(s.t-previous.t);
      impulse=add(impulse,mul(add(previous.force,force),half));
      rot=add(rot,mul(add(previous.aboutOrigin,aboutOrigin),half));
      mechanicalWork+=half*(previous.mech+mech);
      incident+=half*(previous.power+ray.power);
      reflected+=half*(previous.escaped+ray.escaped);
      heat+=half*(previous.heat+ray.heat);
    }
    workErr=Math.max(workErr,Math.abs(kinetic-mechanicalWork));
    previous={t:s.t,mech,force,aboutOrigin,power:ray.power,escaped:ray.escaped,heat:ray.heat};
    pErr=Math.max(pErr,norm(sub(impulse,linear)));
    lErr=Math.max(lErr,norm(sub(rot,total)));
    qErr=Math.max(qErr,Math.abs(norm(s.q)-1));
    peak=Math.max(peak,angle(s.q));maxTau=Math.max(maxTau,norm(tau));
    maxPower=Math.max(maxPower,ray.power);minPower=Math.min(minPower,ray.power);
    const fineState=fine[j*2];
    p21=Math.max(p21,norm(sub(s.p,fineState.p)));
    q21=Math.max(q21,angle(s.q,fineState.q));
    v21=Math.max(v21,norm(sub(s.v,fineState.v)));
    w21=Math.max(w21,norm(sub(s.omega,fineState.omega)));
    if(j%2===0){
      p42=Math.max(p42,norm(sub(s.p,coarse[j/2].p)));
      q42=Math.max(q42,angle(s.q,coarse[j/2].q));
    }
    if(s.t%10===0){
      tracks.push({...mode,t_s:s.t,...xyz('p_m',s.p),...xyz('v_m_s',s.v),...xyz('q',s.q),
        ...xyz('omega_rad_s',s.omega),...xyz('d_body',ray.d),...xyz('F_nN',f),...xyz('tau_nNmm',tau),
        in_W:ray.power,absorbed_W:ray.heat,escaped_W:ray.escaped,
        ...Object.fromEntries(Array.from({length:6},(_,i)=>['panel'+(i+1)+'_W',ray.detail[i]?.total??0]))});
    }
  }
  const last=std.at(-1),energyError=Math.abs(incident-reflected-heat);
  const held=mul(start.force,.5*duration**2*1e-9/mass);
  assert(workErr<1e-12 && beta<1e-10);
  assert(pErr<1e-15 && lErr<1e-16 && qErr<1e-14 && energyError<1e-8);
  if(['plate','cross2','cross3','cube'].includes(id)){
    assert(maxTau<1e-9 && peak<1e-8 && norm(sub(held,last.p))<1e-11);
  }
  if(id==='edge2' && beam[2]===1 && duration===300){
    assert(start.torque[1]<0 && O.solve(id,unrotate(last.q,beam)).torque[1]>0);
    assert(norm(sub(held,last.p))>.002);
  }
  assert(p21<5e-6 && q21<.005);
  return {...mode,...xyz('p_m',last.p),...xyz('v_m_s',last.v),...xyz('q',last.q),
    ...xyz('omega_rad_s',last.omega),angle_deg:angle(last.q),peak_angle_deg:peak,
    peak_torque_nNmm:maxTau,min_W:minPower,max_W:maxPower,delta_from_held_m:norm(sub(held,last.p)),
    kinetic_J:kinetic,work_J:mechanicalWork,work_residual_J:workErr,max_v_c_bound:beta,
    in_J:incident,absorbed_J:heat,escaped_J:reflected,light_residual_J:energyError,
    max_force_balance_Ns:pErr,max_total_moment_error_Nms:lErr,max_norm_drift:qErr,
    optical_residual_W:solverResidual,max_gap_4_2_m:p42,max_gap_2_1_m:p21,
    max_gap_4_2_deg:q42,max_gap_2_1_deg:q21,max_gap_2_1_m_s:v21,max_gap_2_1_rad_s:w21};
}
function run(out=__dirname){
  basics();
  const tensors=ids.map(spinTrial),rows=[],tracks=[];
  for(const d of dirs)for(const id of ids)rows.push(trial(id,300,d,tracks));
  for(const id of ['edge2','corner3'])rows.push(trial(id,600,[0,0,1],tracks));
  if(!checkOnly)fs.mkdirSync(out,{recursive:true});
  save(out,'dynamic-inertia.csv',tensors);
  save(out,'dynamic-trials.csv',rows);
  save(out,'dynamic-tracks.csv',tracks);
  console.log('SW29',rows.length,'matched trials',tracks.length,'snapshots');
  for(const key of ['max_gap_2_1_m','max_gap_2_1_deg','max_force_balance_Ns','max_total_moment_error_Nms','light_residual_J'])
    console.log(key,Math.max(...rows.map(r=>r[key])));
  return rows;
}
if(require.main===module)run(process.argv.slice(2).find(v=>v!=='--check'));
module.exports={run};
