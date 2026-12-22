// LUNA 60 — scalar, monochromatic inverse design. Lengths in mm.
// Cell powers are normalized to sum |feed|² = 1. All fields use exp(−iωt).
// This ideal aperture model does not solve for actual dielectric couplings.
(function (root) {
  'use strict';
  const N=64, M=N*N, P=2*N, Q=P*P, O=(P-N)/2, DX=0.8, TAU=2*Math.PI;
  const arr=(n=M)=>new Float64Array(n);
  const field=(n=M)=>({re:arr(n),im:arr(n)});
  const coord=i=>(i-(N-1)/2)*DX;
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const wrap=x=>x-TAU*Math.floor(x/TAU);
  const power=(f,i)=>f.re[i]*f.re[i]+f.im[i]*f.im[i];
  function norm(f) {
    let v=0;
    for(let i=0;i<M;i++) v+=power(f,i);
    return v;
  }
  function copyVector(v,low,high) {
    if(!v || v.length!==M) throw Error('Expected a 64×64 array');
    const out=Float64Array.from(v);
    for(const a of out) if(!Number.isFinite(a)||a<low||a>high) throw Error('Field sample out of range');
    return out;
  }
  function checkPort(n) {
    if(n!==0&&n!==1&&n!==2) throw Error('Expected a port 0, 1, or 2');
    return n;
  }
  // Radix-2 DFT in-place. Positive transform sign means a normalized inverse.
  const rev=new Uint16Array(P), cos=arr(P/2), sin=arr(P/2);
  for(let i=1;i<P;i++) rev[i]=(rev[i>>1]>>1)|((i&1)*(P>>1));
  for(let i=0;i<P/2;i++) {
    cos[i]=Math.cos(TAU*i/P);
    sin[i]=Math.sin(TAU*i/P);
  }
  function fft(f,sign) {
    const r=f.re,b=f.im;
    for(let stride=1;stride<=P;stride*=P) {
      const skip=stride===1?P:1;
      for(let start=0;start<skip*P;start+=skip) {
        for(let i=0;i<P;i++) if(i<rev[i]) {
          const u=start+i*stride,v=start+rev[i]*stride,x=r[u],y=b[u];
          r[u]=r[v]; b[u]=b[v]; r[v]=x; b[v]=y;
        }
        for(let half=1;half<P;half*=2) {
          const step=P/(2*half), d=half*stride;
          for(let j=0;j<P;j+=2*half) {
            for(let t=0,a=start+j*stride;t<P/2;t+=step,a+=stride) {
              const c=a+d,ct=cos[t],st=sign*sin[t];
              const x=r[c]*ct-b[c]*st, y=r[c]*st+b[c]*ct;
              r[c]=r[a]-x; b[c]=b[a]-y; r[a]+=x; b[a]+=y;
            }
          }
        }
      }
    }
    if(sign>0) for(let i=0;i<Q;i++) { r[i]/=Q; b[i]/=Q; }
    return f;
  }
  function spectrum(f) {
    const v=field(Q);
    for(let y=0;y<N;y++) {
      const pos=(y+O)*P+O;
      v.re.set(f.re.subarray(y*N,(y+1)*N),pos);
      v.im.set(f.im.subarray(y*N,(y+1)*N),pos);
    }
    return fft(v,-1);
  }
  function crop(v) {
    const f=field();
    for(let y=0;y<N;y++) {
      const pos=(y+O)*P+O;
      f.re.set(v.re.subarray(pos,pos+N),y*N);
      f.im.set(v.im.subarray(pos,pos+N),y*N);
    }
    return f;
  }
  function phaseGate(f,p,sign) {
    for(let i=0;i<M;i++) {
      const c=Math.cos(p[i]),s=sign*Math.sin(p[i]),x=f.re[i],y=f.im[i];
      f.re[i]=x*c-y*s; f.im[i]=x*s+y*c;
    }
    return f;
  }
  function random(seed) {
    let x=seed>>>0;
    return function () {
      x=(Math.imul(x,1664525)+1013904223)>>>0;
      return x/4294967296;
    };
  }
  // Two passes produce correlated noise, so the seeded relief breaks into
  // smooth islands rather than isolated independent pixels.
  function noise(rand,passes) {
    let a=arr(),b=arr();
    for(let i=0;i<M;i++) a[i]=rand()*2-1;
    for(let j=0;j<passes;j++) {
      for(let i=0;i<M;i++) {
        const x=i%N;
        b[i]=(4*a[i]+a[x?i-1:i]+a[x<N-1?i+1:i]+a[i>=N?i-N:i]+a[i<M-N?i+N:i])/8;
      }
      const c=a;a=b;b=c;
    }
    let rms=0;
    for(let i=0;i<M;i++) rms+=a[i]*a[i];
    rms=Math.sqrt(rms/M);
    for(let i=0;i<M;i++) a[i]/=rms;
    return a;
  }
  class WavePhysics {
    // Center-pad a 64×64 aperture and return the unscaled 128×128 forward DFT.
    // Divide each squared coefficient by 128² for the Parseval power sum.
    static angularSpectrum(f) { return spectrum(f); }
    // In-place inverse transform consumes the 128×128 buffer before cropping.
    static inverseAngularSpectrum(f) { return crop(fft(f,1)); }
    constructor(options={}) {
      const {mask,locks,phases,phaseLocks,weights,active,iteration}=options;
      const mode=options.mode==='sound'?'sound':'em';
      const cfg=this.config={
        mode, freq:Number(options.freq??(mode==='sound'?40:60)),
        layers:Number(options.layers??0), seed:Number(options.seed??1)>>>0,
        pattern:options.pattern??'organic', task:options.task??'focus',
        target:checkPort(options.target??1), input:checkPort(options.input??1),
        distance:Number(options.distance??28), gap:Number(options.gap??12),
        match:!!options.match
      };
      if(!Number.isInteger(cfg.layers)||cfg.layers<0||cfg.layers>3||
         ![cfg.freq,cfg.distance,cfg.gap].every(x=>Number.isFinite(x)&&x>0)) {
        throw Error('Invalid physical dimensions or layer count');
      }
      this.n=N; this.dx=DX; this.size=N*DX; this.scale=1;
      this.lambda=(mode==='em'?299.792458:343)/cfg.freq;
      this.k=TAU/this.lambda;
      this.neff=1.446; this.beta=this.k*this.neff;
      this.distance=cfg.distance; this.gap=cfg.gap;
      this.zRx=cfg.layers*this.gap+this.distance;
      this.sources=[-9.6,0,9.6].map(y=>({x:-29.6,y}));
      this.detectors=[-14.4,0,14.4].map(y=>({x:0,y,r:5.6}));
      this._kz=arr(Q);
      for(let i=0;i<Q;i++) {
        const u=i%P,v=(i/P)|0;
        const kx=TAU*Math.min(u,P-u)/(P*DX),ky=TAU*Math.min(v,P-v)/(P*DX);
        const d=this.k*this.k-kx*kx-ky*ky;
        this._kz[i]=d>0?Math.sqrt(d):-1;
      }
      this._kernelCache=new Map();
      this._spectra=new WeakMap();
      this._feeds=this.sources.map(source=>this._makeFeed(source));
      this._ports=this.detectors.map(({x,y,r})=>{
        const bits=arr();
        for(let i=0;i<M;i++) {
          const a=coord(i%N)-x,b=coord((i/N)|0)-y;
          bits[i]=+(a*a+b*b<=r*r);
        }
        return bits;
      });
      const rand=random(cfg.seed);
      this.mask=this._makeMask(rand);
      if(mask) this.mask=copyVector(mask,0,1);
      this.locks=locks?Uint8Array.from(copyVector(locks,0,1)):new Uint8Array(M);
      this.phases=Array.from({length:cfg.layers},(_,j)=>{
        if(phases&&phases[j]) return copyVector(phases[j],-Infinity,Infinity).map(wrap);
        const v=noise(rand,5);
        for(let i=0;i<M;i++) v[i]=Math.PI+clamp(v[i]*.35,-1.5,1.5);
        return v;
      });
      this.phaseLocks=this.phases.map((_,j)=>phaseLocks&&phaseLocks[j]?
        Uint8Array.from(copyVector(phaseLocks[j],0,1)):new Uint8Array(M));
      this.active=cfg.task==='route'?[0,1,2]:[cfg.input];
      this.weights=[arr(),arr(),arr()];
      if(cfg.task==='route') this._ports.forEach((a,i)=>this.weights[i].set(a));
      else if(cfg.task==='split') {
        for(let i=0;i<M;i++) this.weights[cfg.input][i]=this._ports[0][i]+this._ports[2][i];
      } else this.weights[cfg.input].set(this._ports[cfg.target]);
      if(weights) {
        if(!Array.isArray(weights)||weights.length!==3) throw Error('Expected three target maps');
        this.weights=weights.map(w=>copyVector(w,-1,1));
      }
      if(active) {
        if(!Array.isArray(active)||!active.length||active.length>3) throw Error('Expected one to three inputs');
        this.active=Array.from(new Set(active.map(checkPort)));
      }
      this.iteration=Number.isSafeInteger(iteration)&&iteration>0?iteration:0;
    }
    _makeFeed(source) {
      // Assumed outgoing cylindrical wave with a cosine-like forward lobe.
      const f=field();
      for(let i=0;i<M;i++) {
        const x=coord(i%N)-source.x, y=coord((i/N)|0)-source.y;
        const r=Math.hypot(x,y), a=(.25+.75*x/r)/Math.sqrt(r);
        f.re[i]=a*Math.cos(this.beta*r); f.im[i]=a*Math.sin(this.beta*r);
      }
      const a=1/Math.sqrt(norm(f));
      for(let i=0;i<M;i++) { f.re[i]*=a; f.im[i]*=a; }
      return f;
    }
    _makeMask(rand) {
      const out=arr(), kind=this.config.pattern;
      const a=noise(rand,3),b=noise(rand,9),src=this.sources[this.config.input];
      // For feed exp(i βr), a real mask modulated at βr − Φ creates a
      // component with phase Φ alongside other orders. Propagate them all.
      // These are passive amplitude designs, not literal waveguide dimensions.
      const mask=v=>.5+.5*Math.tanh(2.2*v);
      const fringe=phase=>mask(Math.cos(phase));
      const steer=this.k*Math.sin(20*Math.PI/180);
      const taper=v=>.5+.5*Math.cos(Math.PI*clamp(4*Math.abs(v)/this.size-1,0,1));
      const focus=(X,Y,port)=>{
        const {x,y}=this.detectors[port];
        return this.k*Math.hypot(X-x,Y-y,this.zRx);
      };
      for(let i=0;i<M;i++) {
        const x=coord(i%N)-src.x,y=coord((i/N)|0)-src.y;
        const t=this.beta*Math.hypot(x,y);
        if(kind==='flat') out[i]=1;
        else if(kind==='stripes') out[i]=.5+.5*Math.tanh(2.2*Math.cos(this.beta*x));
        else if(kind==='arcs') out[i]=.5+.5*Math.tanh(2.2*Math.cos(t));
        else if(kind==='random') out[i]=rand();
        else if(kind==='fresnel'||kind==='split') {
          // Counter the free-space phase to the detector. No correction for
          // later phase plates is assumed; those can be trained separately.
          const X=coord(i%N),Y=coord((i/N)|0);
          out[i]=kind==='fresnel'?fringe(t+focus(X,Y,this.config.target)):
            mask(Math.cos(t+focus(X,Y,0))+Math.cos(t+focus(X,Y,2)));
        }
        else if(kind==='steerPlus'||kind==='steerMinus') {
          out[i]=fringe(t+(kind==='steerPlus'?-1:1)*steer*coord((i/N)|0));
        }
        else if(kind==='chirp') {
          // Quadratic X phase gives a linearly varying local spatial frequency.
          const X=coord(i%N);
          out[i]=fringe(t+steer*X*X/this.size);
        }
        else if(kind==='apodized') {
          // Raised-cosine edges over the outer 25% on each side of each axis.
          out[i]=fringe(t)*taper(coord(i%N))*taper(coord((i/N)|0));
        }
        else if(kind==='fork') {
          // Unit winding of the designed order around the aperture centre.
          out[i]=fringe(t-Math.atan2(coord((i/N)|0),coord(i%N)));
        }
        else {
          const side=clamp((Math.abs(y)-.32*x)/10,0,1);
          const u=Math.cos(t+.42*b[i])+(.34+.42*side)*a[i]+.12*b[i];
          out[i]=.5+.5*Math.tanh(2.2*u);
        }
      }
      return out;
    }
    // P(z) = crop F^-1 diag(H) F pad. The adjoint uses conj(H).
    // Evanescent components are discarded. The 2× padding limits but
    // cannot eliminate wrap-around from the periodic FFT domain.
    _propagate(f,z,cache=false) {
      if(z===0) return {re:f.re.slice(),im:f.im.slice()};
      const d=Math.abs(z),sgn=Math.sign(z);
      let h=this._kernelCache.get(d);
      if(!h) {
        h=field(Q);
        for(let i=0;i<Q;i++) if(this._kz[i]>=0) {
          h.re[i]=Math.cos(this._kz[i]*d);
          h.im[i]=Math.sin(this._kz[i]*d);
        }
        if(this._kernelCache.size>=12) this._kernelCache.delete(this._kernelCache.keys().next().value);
        this._kernelCache.set(d,h);
      }
      let a=cache?this._spectra.get(f):null;
      if(!a) { a=spectrum(f); if(cache) this._spectra.set(f,a); }
      const out=cache?field(Q):a;
      for(let i=0;i<Q;i++) {
        const u=a.re[i],v=a.im[i];
        out.re[i]=u*h.re[i]-v*h.im[i]*sgn;
        out.im[i]=u*h.im[i]*sgn+v*h.re[i];
      }
      return crop(fft(out,1));
    }
    forward(input=1) {
      const feed=this._feeds[checkPort(input)], planes=[];
      let f=field();
      for(let i=0;i<M;i++) {
        f.re[i]=feed.re[i]*this.mask[i];
        f.im[i]=feed.im[i]*this.mask[i];
      }
      planes.push(f);
      for(const p of this.phases) {
        f=phaseGate(this._propagate(f,this.gap),p,1);
        planes.push(f);
      }
      const rx=this._propagate(f,this.distance),powers=[0,0,0];
      let total=0;
      for(let i=0;i<M;i++) {
        const v=power(rx,i);
        total+=v;
        for(let j=0;j<3;j++) powers[j]+=v*this._ports[j][i];
      }
      return {input,feed,planes,rx,powers,total,emitted:norm(planes[0])};
    }
    // Exact scalar field at z from the previous aperture. On an interface
    // the returned field is immediately after the corresponding phase gate.
    slice(result,z) {
      z=clamp(z,0,this.zRx);
      if(z===this.zRx) return result.rx;
      const j=Math.min(result.planes.length-1,Math.floor(z/this.gap));
      return this._propagate(result.planes[j],z-j*this.gap,true);
    }
    _objective(result,adj) {
      const w=this.weights[result.input],f=result.rx;
      const match=this.config.task==='custom'&&this.config.match;
      const split=this.config.task==='split';
      const delta=split?result.powers[0]-result.powers[2]:0;
      let score=-.5*delta*delta, sumW=0,overlap=0;
      if(match) {
        for(let i=0;i<M;i++) if(w[i]>0) {
          sumW+=w[i];
          overlap+=Math.sqrt(w[i])*(Math.sqrt(power(f,i)+1e-24)-1e-12);
        }
        if(sumW>0) score+=overlap*overlap/sumW;
      }
      for(let i=0;i<M;i++) {
        let d=w[i];
        if(match&&d>0) d=overlap/sumW*Math.sqrt(d/(power(f,i)+1e-24));
        else score+=d*power(f,i);
        if(adj) {
          if(split) d-=delta*(this._ports[0][i]-this._ports[2][i]);
          adj.re[i]=d*f.re[i]; adj.im[i]=d*f.im[i];
        }
      }
      return score;
    }
    evaluate() {
      const results=[0,1,2].map(i=>this.forward(i));
      let score=0;
      for(const input of this.active) score+=this._objective(results[input]);
      return {results,score:score/(this.active.length||1)};
    }
    // Loss differentials use dS = 2 Re(sum conj(adjoint) * dE).
    gradient(atAperture=null) {
      const mask=arr(),phases=this.phases.map(()=>arr());
      let score=0;
      const count=this.active.length||1;
      for(const input of this.active) {
        const result=this.forward(input);
        let a=field();
        if(atAperture)score+=atAperture(this,result,a)/count;
        else{
          score+=this._objective(result,a)/count;
          a=this._propagate(a,-this.distance);
        }
        for(let j=phases.length-1;j>=0;j--) {
          const f=result.planes[j+1];
          for(let i=0;i<M;i++) phases[j][i]+=2*(a.im[i]*f.re[i]-a.re[i]*f.im[i])/count;
          a=this._propagate(phaseGate(a,this.phases[j],-1),-this.gap);
        }
        const f=result.feed;
        for(let i=0;i<M;i++) mask[i]+=2*(a.re[i]*f.re[i]+a.im[i]*f.im[i])/count;
      }
      return {mask,phases,score};
    }
    // Projected gradient ascent. All masks and phases of active inputs are
    // shared. A short line search rejects steps which decrease the objective.
    step(count=1,trainMask=true,trainLayers=true,atAperture=null) {
      let prev=0;
      for(let t=0;t<count;t++) {
        const g=this.gradient(atAperture), sets=[];
        prev=g.score;
        function include(v,d,scale,locks,phase) {
          let rms=0;
          for(let i=0;i<M;i++) {
            if(locks[i]) d[i]=0;
            rms+=d[i]*d[i];
          }
          if(rms>0) sets.push({v,d,before:v.slice(),alpha:scale/Math.sqrt(rms/M),locks,phase});
        }
        if(trainMask) include(this.mask,g.mask,.17,this.locks,false);
        if(trainLayers) this.phases.forEach((p,j)=>include(p,g.phases[j],.31,this.phaseLocks[j],true));
        if(!sets.length) break;
        let accepted=false;
        for(let factor=1;factor>=1/128;factor*=.5) {
          for(const {v,d,before,alpha,locks,phase} of sets) {
            for(let i=0;i<M;i++) {
              if(locks[i]) continue;
              const updated=before[i]+factor*alpha*d[i];
              v[i]=phase?wrap(updated):clamp(updated,0,1);
            }
          }
          let score=0;
          for(const id of this.active) {
            const result=this.forward(id);
            score+=atAperture?atAperture(this,result):this._objective(result);
          }
          if(score/this.active.length>=prev) { accepted=true;break; }
        }
        if(!accepted) {
          for(const {v,before} of sets) v.set(before);
          break;
        }
        this.iteration++;
      }
      return prev;
    }
    dump() {
      return {...this.config,mask:Array.from(this.mask),phases:this.phases.map(v=>Array.from(v)),
        weights:this.weights.map(v=>Array.from(v)),active:this.active.slice(),
        locks:Array.from(this.locks),phaseLocks:this.phaseLocks.map(v=>Array.from(v)),iteration:this.iteration};
    }
  }
  root.WavePhysics=WavePhysics;
  if(typeof module==='object'&&module.exports) module.exports=WavePhysics;
})(typeof globalThis==='object'?globalThis:self);
