// Scalar aperture → closed relief. Geometry coordinates, including STL, are in mm.
globalThis.WaveMesh = (() => {
  'use strict';
  // In each square corners 0..3 run CCW from bottom left. Node 4+i
  // is the crossing between i and i+1. Cases 16 and 17 resolve saddles.
  const polygons = [
    [],[[0,4,7]],[[1,5,4]],[[0,1,5,7]],[[2,6,5]],
    [[0,4,7],[2,6,5]],[[1,2,6,4]],[[0,1,2,6,7]],
    [[3,7,6]],[[0,4,6,3]],[[1,5,4],[3,7,6]],
    [[3,0,1,5,6]],[[2,3,7,5]],[[2,3,0,4,5]],
    [[1,2,3,7,4]],[[0,1,2,3]],
    [[0,4,5,2,6,7]],[[1,5,6,3,7,4]]
  ];
  const fans = polygons.map(ps => {
    const out = [];
    for (const p of ps) for (let k=2; k<p.length; ++k) out.push(p[0],p[k-1],p[k]);
    return out;
  });
  const walls = polygons.map(ps => {
    const out = [];
    for (const p of ps) for (let j=0; j<p.length; ++j) {
      const a = p[j], b = p[(j+1)%p.length];
      if (a>=4 && b>=4) out.push(a,b);
    }
    return out;
  });
  // Cubic midpoint, limited to the local range to avoid inventing high peaks.
  function mid(a,b,c,d) {
    return Math.min(Math.max(b,c),Math.max(Math.min(b,c),(9*(b+c)-a-d)/16));
  }
  function surface(mask,n,w,h,t,plate) {
    if (!Number.isInteger(n) || n<1 || mask.length!==n*n ||
        ![w,h,t].every(Number.isFinite) || w<=0 || h<=0)
      throw new RangeError('Invalid grating dimensions');
    const m=2*n+1, count=m*m, f=new Float32Array(count);
    for (let y=0; y<n; ++y) {
      const j=(2*y+1)*m+1;
      for (let x=0; x<n; ++x) {
        const a=mask[y*n+x];
        if (!Number.isFinite(a)) throw new RangeError('Invalid grating sample');
        f[j+2*x]=a-t;
      }
      for (let x=2; x<m-1; x+=2) {
        const k=j+x-1;
        f[k]=mid(f[k-(x===2?1:3)],f[k-1],f[k+1],f[k+(x===m-3?1:3)]);
      }
    }
    for (let y=2; y<m-1; y+=2) for (let x=1; x<m-1; ++x) {
      const k=y*m+x;
      f[k]=mid(f[k-(y===2?1:3)*m],f[k-m],f[k+m],f[k+(y===m-3?1:3)*m]);
    }
    // End the mask just short of the plate rim. Exact threshold ties are off.
    // Keep isocontours from passing through any triangulation vertex.
    for (let k=0; k<count; k++) {
      if (Math.abs(f[k])<1e-7) f[k]=-1e-7;
    }
    for (let y=1; y<m-1; ++y) {
      f[y*m]=-Math.abs(f[y*m+1])/3;
      f[y*m+m-1]=-Math.abs(f[y*m+m-2])/3;
    }
    for (let x=0; x<m; ++x) {
      f[x]=-Math.abs(f[x+m])/3;
      f[count-m+x]=-Math.abs(f[count-2*m+x])/3;
    }
    const ids=new Int32Array(count), hor=new Int32Array(count), ver=new Int32Array(count);
    const X=new Float32Array(count*3), Y=new Float32Array(count*3);
    const pitch=w/(2*n);
    let used=0;
    function point(x,y) { X[used]=(x-n)*pitch; Y[used]=(y-n)*pitch; return used++; }
    for (let k=0; k<count; ++k) if (f[k]>0) ids[k]=point(k%m,Math.floor(k/m));
    const inside=used;
    function ratio(a,b) { return Math.min(.995, Math.max(.005, a/(a-b))); }
    for (let y=0; y<m; ++y) for (let x=0; x<m; ++x) {
      const k=y*m+x,a=f[k];
      if (x<m-1 && (a>0)!==(f[k+1]>0)) hor[k]=point(x+ratio(a,f[k+1]),y);
      if (y<m-1 && (a>0)!==(f[k+m]>0)) ver[k]=point(x,y+ratio(a,f[k+m]));
    }
    const size=used, border=size-inside;
    if (plate) for (let k=0; k<count; ++k) if (f[k]<0) ids[k]=point(k%m,Math.floor(k/m));
    const prev=new Uint32Array(border),next=new Uint32Array(border);
    const top=new Uint32Array(count*12),flat=plate?new Uint32Array(count*12):null;
    let a=0,b=0;
    const v=new Uint32Array(8);
    for (let y=0; y<m-1; ++y) for (let x=0; x<m-1; ++x) {
      const k=y*m+x;
      let c=(f[k]>0?1:0)|(f[k+1]>0?2:0)|(f[k+m+1]>0?4:0)|(f[k+m]>0?8:0);
      if (!c && !plate) continue;
      v[0]=ids[k]; v[1]=ids[k+1]; v[2]=ids[k+m+1]; v[3]=ids[k+m];
      v[4]=hor[k]; v[5]=ver[k+1]; v[6]=hor[k+m]; v[7]=ver[k];
      let d=15-c;
      if (c===5 || c===10) {
        const diag02=f[k]*f[k+m+1] >= f[k+1]*f[k+m];
        if (diag02) { if(c===5) c=16; else d=16; }
        else { if(c===10) c=17; else d=17; }
      }
      const tc=fans[c], wc=walls[c];
      for (let j=0; j<tc.length; ++j) top[a++]=v[tc[j]];
      if (plate) {
        const dc=fans[d];
        for (let j=0; j<dc.length; ++j) flat[b++]=v[dc[j]];
      }
      for (let j=0; j<wc.length; j+=2) {
        const p=v[wc[j]],q=v[wc[j+1]];
        next[p-inside]=q; prev[q-inside]=p;
      }
    }
    return {X,Y,inside,size,border,prev,next,top:top.subarray(0,a),
            flat:plate?flat.subarray(0,b):null,ids,m};
  }
  function build(mask,n,width,height=.8,threshold=.5) {
    const R=typeof THREE!=='undefined'?THREE:T;
    const {X,Y,inside,size,border,prev,next,top}=surface(mask,n,width,height,threshold,false);
    const count=2*size+2*border;
    const pos=new Float32Array(count*3), normals=new Float32Array(count*3);
    const Index=count>65534?Uint32Array:Uint16Array;
    const triangles=new Index(2*top.length+6*border);
    const lines=new Float32Array(border*6);
    function vertex(i,j,z,nx,ny,nz) {
      pos[3*i]=X[j]; pos[3*i+1]=Y[j]; pos[3*i+2]=z;
      normals[3*i]=nx; normals[3*i+1]=ny; normals[3*i+2]=nz;
    }
    for (let j=0; j<size; ++j) {
      vertex(j,j,height,0,0,1);
      vertex(j+size,j,0,0,0,-1);
    }
    let k=top.length;
    triangles.set(top);
    for (let i=0; i<top.length; i+=3) {
      triangles[k++]=top[i]+size; triangles[k++]=top[i+2]+size; triangles[k++]=top[i+1]+size;
    }
    for (let i=0; i<border; ++i) {
      const p=i+inside, q=next[i], r=prev[i];
      const dx=X[q]-X[r],dy=Y[q]-Y[r],len=Math.hypot(dx,dy)||1;
      const u=2*size+i,v=2*size+q-inside;
      vertex(u,p,0,dy/len,-dx/len,0);
      vertex(u+border,p,height,dy/len,-dx/len,0);
      triangles[k++]=u; triangles[k++]=v; triangles[k++]=v+border;
      triangles[k++]=u; triangles[k++]=v+border; triangles[k++]=u+border;
      lines[6*i]=X[p]; lines[6*i+1]=Y[p]; lines[6*i+2]=height;
      lines[6*i+3]=X[q]; lines[6*i+4]=Y[q]; lines[6*i+5]=height;
    }
    const geometry=new R.BufferGeometry(),edges=new R.BufferGeometry();
    geometry.setAttribute('position',new R.BufferAttribute(pos,3));
    geometry.setAttribute('normal',new R.BufferAttribute(normals,3));
    geometry.setIndex(new R.BufferAttribute(triangles,1));
    edges.setAttribute('position',new R.BufferAttribute(lines,3));
    return {geometry,edges};
  }
  // The base is not a second overlapping shell. Its top is the complementary
  // isoregion, reusing the *same* edge nodes, including around through-holes.
  function stl(mask,n,width,height=.8,threshold=.5,base=1.6) {
    if (!Number.isFinite(base) || base<=0) throw new RangeError('Invalid base thickness');
    const {X,Y,inside,border,next,top,flat,ids,m}=surface(mask,n,width,height,threshold,true);
    const count=(top.length+flat.length)/3+2*border+12*(m-1);
    const buffer=new ArrayBuffer(84+50*count), data=new DataView(buffer);
    new Uint8Array(buffer).set(new TextEncoder().encode('LUNA 60 | contour relief | mm | uncalibrated geometry'));
    data.setUint32(80,count,true);
    let k=84;
    function push(x) { data.setFloat32(k,x,true); k+=4; }
    function tri(a,z,b,w,c,h) {
      const px=X[b]-X[a],py=Y[b]-Y[a],pz=w-z;
      const qx=X[c]-X[a],qy=Y[c]-Y[a],qz=h-z;
      const nx=py*qz-pz*qy,ny=pz*qx-px*qz,nz=px*qy-py*qx;
      const len=Math.hypot(nx,ny,nz);
      if (!(len>0)) throw new Error('Degenerate STL triangle');
      push(nx/len); push(ny/len); push(nz/len);
      push(X[a]); push(Y[a]); push(z);
      push(X[b]); push(Y[b]); push(w);
      push(X[c]); push(Y[c]); push(h); k+=2;
    }
    function wall(a,b,lo,hi) {
      tri(a,lo,b,lo,b,hi);
      tri(a,lo,b,hi,a,hi);
    }
    for (let i=0; i<top.length; i+=3) tri(top[i],height,top[i+1],height,top[i+2],height);
    for (let i=0; i<flat.length; i+=3) tri(flat[i],0,flat[i+1],0,flat[i+2],0);
    for (let i=0; i<border; ++i) wall(i+inside,next[i],0,height);
    const center=ids[(m*m-1)/2];
    function rim(a,b) {
      wall(ids[a],ids[b],-base,0);
      tri(center,-base,ids[b],-base,ids[a],-base);
    }
    for (let i=0; i<m-1; ++i) {
      rim(i,i+1); rim(i*m+m-1,i*m+2*m-1);
      rim(m*m-1-i,m*m-2-i); rim((i+1)*m,i*m);
    }
    if (k!==buffer.byteLength) throw new Error('STL facet count mismatch');
    return buffer;
  }
  return {build,stl};
})();
