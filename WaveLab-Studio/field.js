function fieldPanel(key='after'){window.flight.openField(key)}
;(()=>{
 const names={empty:'試験片なし',before:'学習前',after:'学習後'},planes={},pi2=2*Math.PI;
 const {width:nx,height:nz,peak}=FIELD;
 const palette=new Uint8ClampedArray(4097*4);
 // Symmetric square-root contrast. No per-frame or per-structure rescaling.
 for(let i=-2048;i<=2048;i++){
  let a=Math.sqrt(Math.abs(i)/2048),stops=i<0?[[3,12,26],[10,74,171],[74,189,255],[216,246,255]]:[[3,12,26],[161,34,62],[255,100,62],[255,223,161]];
  let u=a*3,k=Math.min(2,Math.floor(u)),f=u-k;
  for(let j=0;j<3;j++)palette[(i+2048)*4+j]=stops[k][j]*(1-f)+stops[k+1][j]*f;
  palette[(i+2048)*4+3]=255
 }
 function plane(key){
  if(planes[key])return planes[key];
  const raw=atob(FIELD.planes[key].data),d=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer),v=new Float32Array(nx*nz*2);
  for(let i=0;i<v.length;i++)v[i]=d.getFloat32(i*4,true);
  return planes[key]=v
 }
 // Interpolate the complex coefficients first. Reconstruct every phase on that grid.
 function sampled(key,difference,w,h){
  let u=plane(key),ref=plane('empty'),data=new Float32Array(u.length),a=new Float32Array(w*h),b=new Float32Array(w*h);
  for(let i=0;i<u.length;i++)data[i]=(u[i]-(difference?ref[i]:0))*2048/peak;
  for(let j=0;j<h;j++){
   let y=(nz-1)*(1-j/(h-1)),y0=Math.min(nz-2,Math.floor(y)),f=y-y0;
   for(let i=0;i<w;i++){
    let x=(nx-1)*i/(w-1),x0=Math.min(nx-2,Math.floor(x)),g=x-x0;
    let m=2*(x0+nx*y0),n=m+2*nx;
    a[j*w+i]=(1-f)*((1-g)*data[m]+g*data[m+2])+f*((1-g)*data[n]+g*data[n+2]);
    b[j*w+i]=(1-f)*((1-g)*data[m+1]+g*data[m+3])+f*((1-g)*data[n+1]+g*data[n+3])
   }
  }
  return {a,b}
 }
 function openField(key='after'){
  if(!Object.hasOwn(names,key))key='after';
  start('60 GHz ｜ 電場断面');
  tabs.innerHTML=Object.entries(names).map(([k,v])=>btn('field_'+k,v)).join('');
  body.innerHTML='<div id="fieldPane"><div class="fieldLine"><strong id="fieldKind">電場 Eᵧ</strong><span>Y = 0 mm　入射 ↑ +Z</span><span>3D FDTD</span></div>'+
   '<canvas id="fieldPlot" aria-label="中央の XZ 面の電場。下側から上側へ入射します。"></canvas>'+
   '<div class="fieldLegend"><span>−1</span><i></i><span>+1</span><small>電場の符号・相対値</small></div>'+
   '<div class="fieldControls">'+btn('fieldRun','停止')+'<input id="fieldSlider" type="range" min="0" max="360" step="0.1" value="0" aria-label="位相角"><output id="fieldAngle"></output></div>'+
   '<div class="fieldOptions"><label><input type="checkbox" id="fieldLayer" checked>形状の輪郭</label><label><input type="checkbox" id="fieldDiff">散乱場のみ</label></div>'+
   '<div id="fieldMetrics"></div><p id="fieldRisk"></p>'+
   '<details id="fieldDetails"><summary>計算条件と色の読み方</summary><p>正面からの 60 GHz ガウス照射。電流面は Z = −8 mm、強度の標準偏差は 10 mm です。真空波長は約 5 mm。0.2 mm 格子・72 周期で計算したうち最後の 6 周期から、複素電場を 0.4 mm 間隔で抽出しました。断面は固定条件の再生です。現在の飛行条件や独自形状には連動しません。</p>'+
   '<p>赤は正、青は負で暗部はゼロ付近です。全例の全電場と散乱場の最大振幅を 1 とし、色の濃さを相対値の絶対値の平方根で強調します。電力や温度の表示ではありません。散乱場は試験片なしの複素電場を引いた差です。</p>'+
   '<p>形状の実線と破線は中央断面の両側の隣接列を示します。支持材は含めていません。実際の 1 周期は約 16.7 ps で、表示は約 2 秒に引き延ばしています。</p>'+
   '<p>力は閉曲面上の電磁応力を時間平均し、試験片なしの入射面通過電力 1 W に換算しています。積分面差は 2 種類の閉曲面で得た力ベクトルの差の大きさです。誤差の上限を保証する値ではありません。試験片なしの残留値は数値誤差です。</p></details></div>';
  foot.innerHTML='<small>正面照射の保存データ。飛行中の波とは別条件です。</small>'+btn('fieldBack','推力表示へ');
  click('fieldBack',()=>fluxPanel());
  body.scrollTop=0;
  const cv=$('fieldPlot'),g=cv.getContext('2d'),slider=$('fieldSlider');
  let run=!matchMedia('(prefers-reduced-motion: reduce)').matches,phase=0,tick=performance.now(),cache=null;
  function status(){
   let v=FIELD.planes[key],blank=key==='empty';
   for(let k in names)$('field_'+k).classList.toggle('sel',key===k);
   for(let id of ['fieldLayer','fieldDiff'])$(id).disabled=blank;
   if(blank)$('fieldDiff').checked=false;
   $('fieldKind').textContent=$('fieldDiff').checked?'散乱場 Eᵧ':'全電場 Eᵧ';
   let signed=v=>(v>=0?'+':'−')+Math.abs(v).toFixed(blank?6:4);
   $('fieldMetrics').innerHTML='<div class="fieldLine"><strong>'+(blank?'数値残差':'平均力')+'　nN</strong><span>入射基準 1 W</span></div><div class="fieldForces">'+['Fx','Fy','Fz'].map(k=>'<div><span>F<sub>'+k[1]+'</sub></span><b>'+signed(v[k])+'</b></div>').join('')+'</div><p>積分面差 '+v.box_nN.toFixed(blank?6:4)+' nN　'+(blank?'':'吸収 '+(v.abs_W*100).toFixed(2)+'%')+'</p>';
   $('fieldRisk').textContent=blank?'試験片なし。残差は推進力に数えません。':key==='after'?'学習後の X・Y 成分は積分面差より小さく、横力の向きは要検証です。':'この試験の横力と飛行用の近似モデルは一致しません。';
   cache=null;paint()
  }
  function paint(){
   if(!cv.isConnected||!cv.clientWidth)return;
   const width=cv.clientWidth,r=Math.min(2,Math.max(1,devicePixelRatio)),pad=33,top=8;
   const w=Math.max(40,Math.round((width-pad-10)*r)),h=Math.round(w*27.2/56),left=Math.round(pad*r);
   const x=v=>left+w*(v+28)/56,z=v=>top*r+h*(20-v)/27.2;
   if(!cache||cache.w!==w||cv.width!==Math.round(width*r)){
    cv.width=Math.round(width*r);cv.height=Math.round((top+26)*r)+h;
    cache={w,...sampled(key,$('fieldDiff').checked,w,h),img:g.createImageData(w,h)}
   }
   let {a,b,img}=cache,cos=Math.cos(phase),sin=Math.sin(phase),pixels=img.data;
   for(let j=0;j<a.length;j++){
    let k=4*(2048+Math.max(-2048,Math.min(2048,Math.round(a[j]*cos-b[j]*sin)))),p=j*4;
    pixels[p]=palette[k];pixels[p+1]=palette[k+1];pixels[p+2]=palette[k+2];pixels[p+3]=255
   }
   g.fillStyle='#07131f';g.fillRect(0,0,cv.width,cv.height);
   g.putImageData(img,left,top*r);
   g.font=(10*r)+'px Segoe UI,sans-serif';g.lineWidth=r;g.strokeStyle='#cce8f026';g.fillStyle='#b7d3e7';g.textAlign='center';
   for(let v of [-20,-10,0,10,20]){
    g.fillText(v,x(v),z(-7.2)+14*r);g.beginPath();g.moveTo(x(v),z(-7.2));g.lineTo(x(v),z(20));g.stroke()
   }
   g.textAlign='right';g.fillText('X',x(28),z(-7.2)+14*r);
   for(let v of [-5,0,5,10,15,20]){
    g.fillText(v,left-6*r,z(v)+3*r);g.beginPath();g.moveTo(x(-28),z(v));g.lineTo(x(28),z(v));g.stroke()
   }
   g.fillText('mm',left-5*r,z(-7.2)+14*r);g.fillText('Z',left-22*r,z(12.5)+3*r);
   if($('fieldLayer').checked){
    g.save();g.strokeStyle='#fff6bf';g.lineWidth=1.2*r;g.shadowBlur=r*2;g.shadowColor='#000';
    FIELD.planes[key].profiles.forEach((pair,k)=>pair.forEach((row,j)=>{
     const base=k*5.6;
     g.setLineDash(j===0?[3*r,3*r]:[]);g.globalAlpha=j===0?.62:.92;
     g.beginPath();g.moveTo(x(-25.6),z(base));
     row.forEach((lev,i)=>{g.lineTo(x(-25.6+i*3.2),z(base+lev));g.lineTo(x(-25.6+(i+1)*3.2),z(base+lev))});
     g.lineTo(x(25.6),z(base));g.closePath();g.stroke()
    }));
    g.restore()
   }
   slider.value=phase*360/pi2;$('fieldAngle').textContent=Math.round(phase*360/pi2)+'°';
   $('fieldRun').textContent=run?'停止':'再生'
  }
  function setPhase(v){if(!Number.isFinite(v))return;run=false;phase=((v%pi2)+pi2)%pi2;paint()}
  window.flight.fieldPhase=setPhase;
  for(let k in names)click('field_'+k,()=>{key=k;status()});
  click('fieldRun',()=>{run=!run;tick=performance.now();paint()});
  slider.oninput=()=>setPhase(+slider.value*pi2/360);
  $('fieldLayer').onchange=paint;$('fieldDiff').onchange=status;
  function frame(t){
   if(!cv.isConnected||!dialog.open)return;
   if(run&&t-tick>=1000/32){phase=(phase+(t-tick)*pi2/2000)%pi2;tick=t;paint()}
   else if(cv.width!==Math.round(cv.clientWidth*Math.min(2,Math.max(1,devicePixelRatio))))paint();
   requestAnimationFrame(frame)
  }
  status();requestAnimationFrame(frame)
 }
 window.flight.openField=openField
})();
