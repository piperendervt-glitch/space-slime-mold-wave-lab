(() => {
  'use strict';
  const $=id=>document.getElementById(id), M=ScaleModel;
  const text=(id,x)=>$(id).textContent=x, fmt=(x,n=1)=>x.toFixed(n);
  const distance=d=>d===0?'0 m':d<.1?fmt(d*1000,2)+' mm':d>=1000?fmt(d*.001,3)+' km':fmt(d,2)+' m';
  const time=t=>{
    const n=Math.round(t);
    return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':');
  };
  const options={
    sun:['太陽光の強さ','W/m²'],web:['支持網の吸収面積率','%'],route:['Aへの配光','%'],efficiency:['網からの集光効率','%'],
    cover:['網を除く鱗の面積率','%'],rho:['鱗の鏡面反射率','%'],
    alpha:['線膨張係数の差','ppm/K'],h:['ヒンジの合計厚さ','µm'],length:['ヒンジの長さ','mm'],capacity:['片群の熱容量','mJ/K'],
    ea:['片群の有効放射面積 εA','mm²'],contact:['本体への熱コンダクタンス','µW/K'],
    lag:['角度の応答時定数','秒'],cold:['215 Kでの角度','°'],fixed:['固定対照の角度','°'],laps:['計算する周回数','周']
  };
  for(const [k,[label,u]] of Object.entries(options)){
    const heading={sun:'入射光と支持網',alpha:'二層ヒンジ',fixed:'対照と期間'}[k];
    if(heading){const h=document.createElement('h3');h.textContent=heading;$('inputs').append(h)}
    const [lo,hi]=M.limits[k],l=document.createElement('label');
    l.textContent=label+'（'+u+'）';
    const i=document.createElement('input');
    Object.assign(i,{id:'p_'+k,min:lo,max:hi,type:'number',step:['laps','route'].includes(k)?1:'any',required:true,title:lo+' 〜 '+hi+' '+u});
    l.append(i);$('inputs').append(l);
  }
  let run,view='body',metric='angle',paths=true,elapsed=480,playing=false,prev=0,frame=0;
  const scene=BodyView.create($('body'),render);
  const dataAt=t=>{
    const data=run.series;
    let lo=0,hi=data.length-1;
    while(lo<hi){const m=(lo+hi+1)>>1;if(data[m].t<=t+1e-7)lo=m;else hi=m-1}
    return data[lo];
  };
  function starField(){
    const canvas=$('stars'),w=canvas.clientWidth,h=canvas.clientHeight;
    canvas.width=w*2;canvas.height=h*2;
    const c=canvas.getContext('2d');c.scale(2,2);
    let n=237;
    const rand=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296);
    for(let i=0;i<w*h/780;i++){
      const x=rand()*w,y=rand()*h,r=.23+.85*rand()**4;
      c.fillStyle='rgba(187,218,255,'+(.2+.66*rand())+')';
      c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
    }
  }
  const gold='#ffcb79',blue='#83cdff',mint='#56e7c7';
  const plots={
    angle:{unit:'°',labels:['A','B'],colors:[gold,blue],get:s=>[s.a/M.rad,s.b/M.rad]},
    temp:{unit:'K',labels:['ヒンジ A','ヒンジ B','本体'],colors:[gold,blue,'#c4a4e5'],get:s=>[s.ta,s.tb,s.tc]},
    force:{unit:'nN',labels:['X','Y','支持網 X'],colors:[mint,blue,gold],get:s=>[s.fx*1e9,s.fy*1e9,s.web/M.c*1e9]},
    error:{unit:'m',labels:['熱変形','固定'],colors:[mint,gold],get:s=>[s.error,s.control]}
  };
  let plotCache=null;
  function graph(s) {
    const p=plots[metric],cv=$('chart'),w=cv.clientWidth,h=cv.clientHeight;
    if(w<10||h<10)return;
    const dpi=Math.min(window.devicePixelRatio||1,2.5);
    if(cv.width!==Math.round(w*dpi)||cv.height!==Math.round(h*dpi)){
      cv.width=Math.round(w*dpi);cv.height=Math.round(h*dpi);plotCache=null;
    }
    const ctx=cv.getContext('2d');
    if(!plotCache) {
      const bg=document.createElement('canvas');bg.width=cv.width;bg.height=cv.height;
      const c=bg.getContext('2d');c.scale(dpi,dpi);
      let lo=metric==='temp'?Infinity:0,hi=-Infinity;
      const ys=run.series.map(r=>{const v=p.get(r);lo=Math.min(lo,...v);hi=Math.max(hi,...v);return v});
      if(hi===lo){lo=0;hi=Math.max(hi,1)}
      const grid=Math.pow(10,Math.floor(Math.log10(hi-lo)))*.5;
      hi=Math.ceil(hi/grid)*grid;lo=Math.floor(lo/grid)*grid;
      const dec=hi-lo>=10?0:Math.min(7,1+Math.max(0,Math.ceil(-Math.log10(hi-lo))));
      const margin=Math.max(33,Math.max(fmt(hi,dec).length,fmt(lo,dec).length)*6.6+9);
      const X=t=>margin+(w-margin-10)*t/run.end,Y=v=>h-22-(h-33)*(v-lo)/(hi-lo);
      c.fillStyle='#1b304580';c.fillRect(margin,11,w-10-margin,h-33);
      for(let j=0;j<run.events.length;j+=2){
        c.fillStyle='#020a18bd';const x=X(run.events[j].t);
        c.fillRect(x,11,X(run.events[j+1].t)-x,h-33);
      }
      c.font='10.5px "Segoe UI",sans-serif';c.textAlign='right';
      for(let i=0;i<=4;i++){
        const v=lo+(hi-lo)*i/4,y=Y(v);
        c.fillStyle='#9ab0c4';c.fillText(fmt(v,dec),margin-7,y+3);
        c.fillStyle='#38506882';c.fillRect(margin,y,w-margin-10,1);
      }
      if(lo<0&&hi>0){c.fillStyle='#678393';c.fillRect(margin,Y(0),w-margin-10,1)}
      const useH=run.p.laps>1;
      for(let i=0;i<=4;i++){
        const x=X(run.end*i/4);c.fillStyle='#374b603f';c.fillRect(x,11,1,h-33);
        c.textAlign=i===4?'right':i===0?'left':'center';c.fillStyle='#91a7bd';
        if(w>=320 || i!==3)c.fillText(i===0?'0':fmt(run.end*i/(4*(useH?3600:60)),1)+(i===4?(useH?' h':' min'):''),x,h-5);
      }
      p.colors.forEach((color,k)=>{
        c.strokeStyle=color;c.lineWidth=1.7;c.lineJoin='round';c.beginPath();
        if(k===p.colors.length-1)c.setLineDash([4,3]);
        run.series.forEach((r,i)=>c.lineTo(X(r.t),Y(ys[i][k])));c.stroke();c.setLineDash([]);
      });
      plotCache={bg,X,Y,margin};
      text('plotUnit',p.unit);
      $('legend').replaceChildren();
      p.labels.forEach((label,i)=>{
        const span=document.createElement('span'),line=document.createElement('i');
        line.style.background=p.colors[i];span.append(line,document.createTextNode(label));$('legend').append(span);
      });
      const span=document.createElement('span');span.textContent='濃紺は月の影';$('legend').append(span);
    }
    const {bg,X,Y}=plotCache;
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);ctx.drawImage(bg,0,0);
    ctx.scale(dpi,dpi);
    const x=X(s.t);ctx.fillStyle='#d2f4f693';ctx.fillRect(x,7,1,h-25);
    p.get(s).forEach((v,i)=>{
      ctx.beginPath();ctx.arc(x,Y(v),3.5,0,2*Math.PI);ctx.fillStyle=p.colors[i];ctx.fill();ctx.strokeStyle='#071521';ctx.lineWidth=1;ctx.stroke();
    });
  }
  function mark(group,key,value) {
    for(const b of $(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset[key]===value));
  }
  function setView(v) {
    view=v;mark('views','view',v);
    for(const id of ['body','tools','hint','dims'])$(id).hidden=v!=='body';
    $('section').hidden=v!=='section';$('moon').hidden=v!=='moon';render();
  }
  function jump(t){
    pause();elapsed=Math.max(0,Math.min(run.end,t));render();
  }
  function update(p) {
    const old=run;
    run=M.run(p);plotCache=null;
    if(old&&elapsed>=old.end-1e-6)elapsed=run.end;
    elapsed=Math.min(run.end,elapsed);
    const opt=(id,v,suffix)=>{
      if(![...$(id).options].some(o=>+o.value===v))$(id).add(new Option(v+suffix,String(v)));
      $(id).value=v;
    };
    opt('fixed',p.fixed,'°');opt('laps',p.laps,' 周');
    $('balanceSlider').value=p.route;
    $('balanceSlider').style.setProperty('--track','linear-gradient(to right,'+gold+' '+p.route+'%,'+blue+' '+p.route+'%)');
    text('aRatio',p.route+'%');text('bRatio',100-p.route+'%');
    let bands=['#796a4c 0%'];
    for(const e of run.events){
      const x=e.t/run.end*100+'%';bands.push((e.lit?'#354e6a ':'#796a4c ')+x,(e.lit?'#796a4c ':'#354e6a ')+x);
    }
    bands.push('#796a4c 100%');
    $('seek').style.setProperty('--track','linear-gradient(to right,'+bands.join(',')+')');
    $('seek').max=run.series.length-1;
    text('endTime',time(run.end));text('finalLabel',p.laps+'周後のずれ（熱変形 / 固定）');
    const last=run.series.at(-1);$('both').innerHTML='<em>'+distance(last.error)+'</em> / <em>'+distance(last.control)+'</em>';
    render();
  }
  function render(){
    if(!run)return;
    const s=dataAt(elapsed),p=run.p,lit=s.lit&&p.sun>0;
    $('space').classList.toggle('dark',!lit);
    $('sunState').lastElementChild.textContent=!s.lit?'月の影':lit?'日照':'日射なし';
    $('incident').hidden=!lit||view!=='body'||!paths;
    text('sunValue',p.sun.toLocaleString('en-US')+' W/m²');
    if(view==='body')scene.draw(run,s,paths);
    else if(view==='section')SectionView.draw($('section'),run,s,true);
    else MoonView.draw($('moon'),run,s);
    text('clock',time(s.t));$('seek').value=Math.round(s.t/run.end*(run.series.length-1));
    $('seek').setAttribute('aria-valuetext',time(s.t));
    text('aAng',fmt(s.a/M.rad)+'°');text('bAng',fmt(s.b/M.rad)+'°');
    text('aHeat',fmt(s.ta,0)+' K · '+fmt(s.ha*1000)+' mW');text('bHeat',fmt(s.tb,0)+' K · '+fmt(s.hb*1000)+' mW');
    text('forceX',fmt(s.fx*1e9,3)+' nN');
    text('forceY',(s.fy>=.5e-12?'+':'')+fmt(Math.abs(s.fy)<.5e-12?0:s.fy*1e9,3)+' nN');
    text('through',lit?fmt(s.passed/(p.sun*M.area)*100,2)+' %':'—');
    text('moving',distance(s.error));text('locked',distance(s.control));graph(s);
  }
  function playBtn(){
    $('play').setAttribute('aria-label',playing?'一時停止':'再生');
    $('play').querySelector('path').setAttribute('d',playing?'M5 4h3v12H5zM12 4h3v12h-3z':'M5 3v14l11-7z');
  }
  function pause(){playing=false;cancelAnimationFrame(frame);playBtn()}
  function tick(now){
    if(!playing)return;
    elapsed=Math.min(run.end,elapsed+Math.min(.25,(now-prev)/1000)*Number($('speed').value));prev=now;
    if(elapsed>=run.end)pause();
    render();if(playing)frame=requestAnimationFrame(tick);
  }
  $('play').onclick=()=>{
    if(playing)return pause();
    if(elapsed>=run.end)elapsed=0;
    playing=true;prev=performance.now();playBtn();frame=requestAnimationFrame(tick);
  };
  $('back').onclick=()=>jump(0);$('finish').onclick=()=>jump(run.end);
  for(const id of ['entry','exit'])$(id).onclick=()=>{
    const ee=run.events.filter(e=>e.lit===(id==='exit'));
    jump((ee.find(e=>e.t>elapsed+1e-4)||ee[0]).t);
  };
  for(const angle of [0,15,30,45,60,75,90])$('fixed').add(new Option(angle+'°',String(angle)));
  $('balance').onclick=()=>update({...run.p,route:50});
  $('balanceSlider').oninput=e=>update({...run.p,route:+e.target.value});
  for(const id of ['laps','fixed'])$(id).onchange=e=>update({...run.p,[id]:+e.target.value});
  $('seek').oninput=e=>jump(run.series[+e.target.value].t);
  $('chart').onpointerdown=e=>{
    const rect=e.currentTarget.getBoundingClientRect(),l=plotCache.margin;
    jump((e.clientX-rect.left-l)/(rect.width-10-l)*run.end);
  };
  $('metrics').onclick=e=>{if(e.target.dataset.key){metric=e.target.dataset.key;plotCache=null;mark('metrics','key',metric);render()}};
  $('views').onclick=e=>{if(e.target.dataset.view)setView(e.target.dataset.view)};
  $('home').onclick=()=>{scene.reset();render()};
  $('plus').onclick=()=>scene.magnify(1.18);$('minus').onclick=()=>scene.magnify(1/1.18);
  $('rays').onclick=()=>{paths=!paths;$('rays').setAttribute('aria-pressed',String(paths));render()};
  function loadParameters(p){for(const k of Object.keys(options))$('p_'+k).value=p[k]}
  $('options').onclick=()=>{pause();loadParameters(run.p);$('settings').showModal()};
  $('notes').onclick=()=>{pause();$('info').showModal()};
  for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
  for(const b of document.querySelectorAll('[data-set]'))b.onclick=()=>{
    const preset=b.dataset.set;
    if(preset==='flip')$('p_route').value=100-Number($('p_route').value);
    else loadParameters({...M.defaults,...(preset==='thin'?{web:.1}:preset==='insulated'?{web:.1,ea:4}:preset==='none'?{alpha:0}:{})});
  };
  $('params').onsubmit=e=>{
    e.preventDefault();const p={};for(const k of Object.keys(options))p[k]=Number($('p_'+k).value);
    update(p);$('settings').close();
  };
  $('csv').onclick=()=>{
    const fields=['sun_W_m2','web_pct','routeA_pct','efficiency_pct','cover_pct','rho_pct','alpha_ppm_K','h_um','length_mm','capacity_mJ_K','ea_mm2','contact_uW_K','lag_s','cold_deg','fixed_deg','laps'];
    const keys=['t','lit','ta','tb','tc','a','b','ha','hb','web','foilAbs','reflected','passed','fx','fy','x','y','along','radial','error','speed','ctrlLit','ctrlFx','ctrlAlong','ctrlRadial','control','ctrlSpeed','sep'];
    const names='time_s,sunlit,T_A_K,T_B_K,T_body_K,A_deg,B_deg,heat_A_W,heat_B_W,web_abs_W,foil_abs_W,reflected_W,through_W,Fx_N,Fy_N,x_m,y_m,along_m,radial_m,error_m,relative_speed_m_s,fixed_sunlit,fixed_Fx_N,fixed_along_m,fixed_radial_m,fixed_error_m,fixed_relative_speed_m_s,separation_m';
    const params=Object.keys(options).map(k=>run.p[k]).join(',');
    const csv=[names+','+fields.join(','),...run.series.map(s=>keys.map(k=>k==='a'||k==='b'?s[k]/M.rad:s[k]).join(',')+','+params)].join('\r\n');
    const anchor=document.createElement('a');anchor.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    anchor.download='LUNA60-Scales097-'+run.p.laps+'lap.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),5000);
  };
  new ResizeObserver(()=>{plotCache=null;starField();render()}).observe(document.querySelector('main'));
  window.addEventListener('resize',()=>{plotCache=null;starField();render()});
  update({...M.defaults});starField();
})();
