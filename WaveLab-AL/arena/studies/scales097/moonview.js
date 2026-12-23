// The disk is illustrative procedural terrain, not a map or an elevation model.
const MoonView = (() => {
  'use strict';
  const tau = Math.PI * 2, moon = 1737400;
  const mint = '#50e5c6', gold = '#f0b65f', gray = '#aec6d6';
  const family = '"Yu Gothic UI", "Hiragino Sans", system-ui, sans-serif';
  let texture;

  function surface() {
    const size = 512, half = size / 2;
    const disk = document.createElement('canvas');
    disk.width = disk.height = size;
    const ctx = disk.getContext('2d'), data = ctx.createImageData(size, size);
    const tone = new Float32Array(size * size), height = new Float32Array(size * size);
    let seed = 97109;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    // Multiscale albedo and relief. Cache once, independently of animation time.
    for (let w = 64; w >= 1; w /= 2) {
      const row = size / w + 1;
      const field = Float32Array.from({length: row * row}, () => random() - .5);
      for (let y = 0; y < size; y++) {
        const v = y % w / w, line = Math.floor(y / w) * row;
        for (let x = 0; x < size; x++) {
          const u = x % w / w, p = line + Math.floor(x / w), i = y * size + x;
          const value = (field[p] * (1-u) + field[p+1] * u) * (1-v)
                      + (field[p+row] * (1-u) + field[p+row+1] * u) * v;
          tone[i] += value * (w > 8 ? .25 : .13);
          height[i] += value * Math.sqrt(w) * .14;
        }
      }
    }
    for (let j = 0; j < 2450; j++) {
      const a = random() * tau, d = Math.sqrt(random()) * .995;
      const ca = Math.cos(a), sa = Math.sin(a), z = Math.sqrt(1-d*d);
      const cx = half + ca*d*half, cy = half + sa*d*half;
      const r = j < 24 ? 10 + random()*16 : 1 + 11 * random()**6;
      for (let y = Math.max(0, Math.floor(cy-r*1.4)); y <= cy+r*1.4 && y < size; y++) {
        for (let x = Math.max(0, Math.floor(cx-r*1.4)); x <= cx+r*1.4 && x < size; x++) {
          const dx = x-cx, dy = y-cy;
          const b = Math.sqrt(((dx*ca+dy*sa)/z)**2 + (dy*ca-dx*sa)**2)/r;
          if (b > 1.35) continue;
          const rim = Math.exp(-((b-1)**2)*50), bowl = Math.max(0, 1-b*b);
          const i = y*size+x;
          height[i] += r * (.078*rim - .205*bowl);
          tone[i] += .076*rim - .096*bowl;
        }
      }
    }
    for (let i = 0; i < tone.length; i++) {
      const x = ((i % size)+.5)/half-1, y = (Math.floor(i/size)+.5)/half-1;
      const z2 = 1-x*x-y*y;
      if (z2 < 0) continue;
      const z = Math.sqrt(z2);
      const hx = ((height[i+1] ?? height[i])-(height[i-1] ?? height[i]))/2;
      const hy = ((height[i+size] ?? height[i])-(height[i-size] ?? height[i]))/2;
      const inc = Math.max(0, -x+hx*(1-x*x)-hy*x*y) * Math.max(0, Math.min(1,.55-10*x));
      const albedo = Math.max(.31, Math.min(1.2, .88+tone[i]));
      const light = 227 * albedo * (.47*inc + .53*inc/(inc+z+.01));
      const night = (15 + 9*(1-z) + 11*hx)*albedo;
      data.data[i*4] = night + light;
      data.data[i*4+1] = 1.55*night + light*.967;
      data.data[i*4+2] = 2.15*night + light*.91;
      data.data[i*4+3] = Math.min(255, z2 * half * 128);
    }
    ctx.putImageData(data, 0, 0);
    return disk;
  }

  function distance(d) {
    const [x,unit] = d >= 1000 ? [d/1000,'km'] : d >= 1 || d === 0 ? [d,'m']
      : d >= .001 ? [d*1000,'mm'] : [d*1e6,'µm'];
    return Number(x.toPrecision(3)) + ' ' + unit;
  }

  function draw(canvas, run, s) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !s) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.round(w*ratio), ph = Math.round(h*ratio);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const g = canvas.getContext('2d');
    g.setTransform(pw/w, 0, 0, ph/h, 0, 0);
    g.clearRect(0, 0, w, h);
    g.save();
    const compact = w < 515 || h < 316;
    const available = h-94, pwid = compact ? 0 : Math.min(217, Math.max(166, w*.255));
    const span = w-pwid, cx = span*.5, cy = 60+(available-(compact ? 54 : 0))*.5;
    const R = Math.max(1, Math.min(cy-75, span*.5-63));
    const m = R*moon/LunarOrbit.radius, scale = R/LunarOrbit.radius;
    function label(str,x,y,color=gray,align='center',size=11,weight=500) {
      g.font = weight+' '+size+'px '+family;
      g.textAlign=align; g.textBaseline='middle';
      g.fillStyle=color; g.fillText(str,x,y);
    }
    function line(x,y,u,v,color,width=1) {
      g.strokeStyle=color;g.lineWidth=width;
      g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
    }
    function circle(x,y,r,color,weight=0) {
      g.beginPath();g.arc(x,y,r,0,tau);
      if (weight) {g.lineWidth=weight;g.strokeStyle=color;g.stroke();}
      else {g.fillStyle=color;g.fill();}
    }

    // Eclipse geometry uses the same cylindrical shadow as the integrator.
    const shade = g.createLinearGradient(cx,0,w,0);
    shade.addColorStop(0,'rgba(0,3,13,.90)');shade.addColorStop(1,'rgba(0,3,13,.52)');
    g.fillStyle=shade; g.fillRect(cx,cy-m,w-cx,2*m);
    for (const k of [-1,1]) line(cx,cy+k*m,w,cy+k*m,'rgba(142,183,209,.18)');
    const left = (cx-R)*.48;
    if (run.p.sun) {
      const ray = g.createLinearGradient(0,0,cx,0);
      ray.addColorStop(0,'rgba(241,184,93,.03)');ray.addColorStop(.34,'rgba(241,184,93,.33)');
      ray.addColorStop(1,'rgba(241,184,93,.06)');
      for (const j of [-2,-1,1,2]) {
        const y = cy+m*j*.34, x = left+6;
        line(0,y,cx,y,ray); line(x-5,y-2,x,y,'#d0a563');line(x-5,y+2,x,y,'#d0a563');
      }
    }
    label(run.p.sun ? '太陽光' : '日射なし',left,cy,gold);
    if (compact || left>52) label('月の影',span-left,cy,'#8ea4be');
    if (!texture) texture = surface();
    g.drawImage(texture,cx-m,cy-m,m*2,m*2);
    circle(cx,cy,m,'rgba(159,194,222,.22)',.75);
    circle(cx,cy,R,'rgba(193,219,235,.62)',1);
    const a = Math.atan2(-s.y,s.x);
    const x = cx+s.x*scale, y = cy-s.y*scale;
    // Time runs counterclockwise in the orbital plane. The luminous arc trails it.
    for (let j=0;j<32;j++) {
      g.beginPath();g.arc(cx,cy,R,a+j*.028,a+(j+1)*.028+.002);
      g.strokeStyle='rgba(80,229,198,'+(.92*(1-j/32))+')';g.lineWidth=2.1;g.stroke();
    }
    const arrow = a-16/R, ax=cx+R*Math.cos(arrow), ay=cy+R*Math.sin(arrow);
    g.save(); g.translate(ax,ay);g.rotate(arrow-Math.PI/2);
    g.fillStyle=mint;g.beginPath();g.moveTo(5,0);g.lineTo(-3,-3);g.lineTo(-3,3);g.fill();g.restore();
    g.shadowColor=mint;g.shadowBlur=12;
    circle(x,y,5.3,'#092331');circle(x,y,4.4,mint);g.shadowBlur=0;
    circle(x,y,2.2,'#f6ffff');circle(x,y,8.5,'rgba(80,229,198,.65)',1.2);

    // The local inset uses a fixed equal scale on both axes for the selected run.
    const py = compact ? h-79 : cy-Math.min(available-8, pwid+76)/2;
    const bw = compact ? w-28 : pwid-12, bx = w-bw-14;
    const bh = compact ? 46 : (cy-py)*2;
    g.fillStyle='rgba(7,20,33,.92)';g.strokeStyle='rgba(159,205,233,.22)';g.lineWidth=1;
    g.beginPath();g.roundRect(bx,py,bw,bh,10);g.fill();g.stroke();
    label('基準点からの距離',bx+12,py+(compact ? 12 : 18),'#dbeaf3','left',compact ? 10 : 12,600);
    if (!compact) {
      const side=Math.min(bw-28,bh-102), ox=bx+bw/2, oy=py+39+side/2;
      const lim=Math.max(1e-9,run.peak,run.peakFixed), factor=side*.46/lim;
      const half=side/2;
      line(ox-half,oy,ox+half,oy,'#375064');line(ox,oy-half,ox,oy+half,'#375064');
      circle(ox,oy,half*.92,'#223747',1);circle(ox,oy,half*.46,'#223747',1);
      label('外向き ↑',ox-5,oy-half,'#8fa9b9','right',10);
      label('進行 →',ox+half+5,oy+10,'#8fa9b9','right',10);
      function trace(u,v,color,r) {
        g.beginPath();g.moveTo(ox,oy);
        const stride=Math.ceil(run.series.length/650);
        for (let j=0;j<run.series.length;j+=stride) {
          const z=run.series[j];
          if (z.t>=s.t) break;
          g.lineTo(ox+factor*z[u],oy-factor*z[v]);
        }
        const dx=ox+factor*s[u],dy=oy-factor*s[v];
        g.lineTo(dx,dy);g.lineWidth=1.5;g.strokeStyle=color;g.stroke();
        circle(dx,dy,r,color);
      }
      trace('ctrlAlong','ctrlRadial',gold,4.6);trace('along','radial',mint,3.1);
      circle(ox,oy,1.6,'white');
    }
    for(let j=0;j<2;j++) {
      const l=bx+13+(compact ? j*bw/2 : 0), r=l+(compact ? bw/2 : bw)-26;
      const y=compact ? py+31 : py+bh-39+j*22, c=j ? gold : mint;
      circle(l+3,y,3,c);label(j?'固定':'可変',l+12,y,c,'left',11);
      label(distance(j ? s.control : s.error),r,y,'#e9f3fb','right',12,600);
    }
    g.restore();
  }
  return {draw};
})();
