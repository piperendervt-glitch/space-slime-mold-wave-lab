// Keep judgment stats immutable. Extend the sampled trajectory from the real terminal state.
// Always stop on an actual integration step (a pulse or a kick may subdivide dt).
let timeline={follow:true,width:900},events=[],band=[0,900],scrub=null,firstRow=0,endRow=0,flightFault='',clipped=false;
const held=()=>last.alt<=0||!!flightFault||!timeline.follow;
const spanSeconds=()=>Math.max(10*c.dt,Math.min(timeline.width,12000*c.dt));
function resetTrace(){
 rows=sim.rows.slice();last=rows.at(-1);events=sim.stats.events.slice();flightFault='';clipped=false;scrub=null;
 prepPaths()
}
function extendTrace(until){
 let count=Math.ceil(clamp(spanSeconds()/c.dt/3,48,1024)),old=rows.length;
 while(last.t+1e-7<until&&!held()){
  try{
   let next=P.simulate(c,h,{state:last,end:last.t+(count+1)*c.dt,segmentSteps:count}).rows;
   if(next.length<2)throw Error('積分が進みません。');
   for(let i=1;i<next.length;i++){
    let v=next[i];
    if(!Number.isFinite(v.spin+v.speed+v.dist+v.alt+v.abs+v.q[0]))throw Error('数値が発散しました。時間刻みを小さくしてください。');
    if(last.valid!==v.valid)events.push([v.t,+v.valid,...v.d]);
    v.first=last.first??(v.valid?null:v.t);v.back=last.back+Number(!last.valid&&v.valid);
    v.max=Math.max(last.max,v.dist);v.inside=last.inside+(+last.valid+Number(v.valid))*.5*(v.t-last.t);
    rows.push(v);last=v
   }
  }catch(err){flightFault=err.message;toast(flightFault)}
  if(rows.length>64000){
   let cut=at(last.t-1.6*spanSeconds()-2*c.dt);
   if(cut>0){
    rows=rows.slice(cut);events=events.filter(e=>e[0]>=rows[0].t);old=0;clipped=true
   }
  }
 }
 if(old!==rows.length||!old)prepPaths(old)
}
function advance(target){
 if(!Number.isFinite(target))target=0;
 target=Math.max(0,target);
 let width=spanSeconds(),start=Math.max(0,target-width*.55);
 if(rows[0].t>start+1e-6)resetTrace();
 if(!held())extendTrace(Math.max(target,start+width));
 time=Math.min(target,last.t);
 if(held())start=Math.max(0,Math.min(time-.55*width,last.t-width));
 band=scrub||[start,Math.min(last.t,start+width)];
 if(band[1]<=band[0])band=[0,Math.max(last.t,1)];
 firstRow=at(band[0]);endRow=at(band[1]);
 if(endRow<rows.length-1&&rows[endRow].t<band[1]-1e-6)endRow++;
 // Keep axes tied to the visible interval, not to computations outside it.
 span=c.tol;orbitExtent=env.r;
 for(let k=firstRow;k<=endRow;k++){span=Math.max(span,rows[k].dist);orbitExtent=Math.max(orbitExtent,rows[k].alt+env.planet.R)}
 return time<last.t||!held()
}
function prettyDist(d,n=1){
 let unit=d>=1e6?'km':d>=10000?'m':'mm',k=unit==='km'?1e6:unit==='m'?1000:1;
 return fmt(d/k,k>1?2:n)+' <small>'+unit+'</small>'
}
function forecastPanel(){
 start('予測と再生位置');
 body.innerHTML='<h3>表示する時間</h3><div class="sfGrid"><label class="sfField"><span>時刻 s</span><input type="number" id="moveTime" min="0" step="any" value="'+rows[index].t+'"></label><label class="sfField"><span>グラフの幅 s<small>過去 55% ／ 予測 45% が目安</small></span><input type="number" id="windowTime" step="any" min="'+10*c.dt+'" max="'+Math.min(86400,c.dt*12000)+'" value="'+spanSeconds()+'"></label><label class="sfField"><span>判定後も飛行を続ける</span><input type="checkbox" id="autoTrace" '+(timeline.follow?'checked':'')+'></label></div>'+
 '<div class="sfFlex">'+btn('toJudge','判定 '+c.duration+' s')+btn('toNext','＋ 1 画面分')+btn('toStart','開始時')+'</div>'+
 '<p>結果は '+c.duration+' 秒までの飛行で判定します。以後は同じ姿勢・速度から積分を続け、判定結果と現在の状態を分けて表示します。天体への衝突で停止します。</p><p>実線は再生済み、破線は設定が続いた場合の予測です。下のバーをドラッグして時刻を移動できます。長時間の飛行では古い履歴を整理し、巻き戻すと再計算します。</p>';
 body.scrollTop=0;foot.innerHTML='<small id="sfMessage"></small>'+btn('goStill','移動')+btn('goLive','再生','primary');
 click('toJudge',()=>$('moveTime').value=c.duration);click('toNext',()=>$('moveTime').value=+$('moveTime').value+ +$('windowTime').value);click('toStart',()=>$('moveTime').value=0);
 function apply(run){
  let t=$('moveTime').valueAsNumber,width=$('windowTime').valueAsNumber;
  if(!(t>=0&&t<=last.t+100000*c.dt&&(!clipped||t>=rows[0].t+width||t<=100000*c.dt)))return error('一度に移動できるのは約 10 万ステップまでです。');
  if(!(width>=10*c.dt&&width<=Math.min(86400,c.dt*12000)))return error('幅は '+10*c.dt+' ～ '+Math.min(86400,c.dt*12000)+' 秒です。');
  timeline={follow:$('autoTrace').checked,width};if(!timeline.follow)resetTrace();
  seek(t,run);closePanel()
 }
 click('goStill',()=>apply(false));click('goLive',()=>apply(true))
}
click('forecastOpen',forecastPanel);
$('sTime').addEventListener('pointerdown',()=>{scrub=band.slice()});
function releaseScrub(){if(scrub){scrub=null;dirty=true}}
$('sTime').addEventListener('change',releaseScrub);
$('sTime').addEventListener('pointercancel',releaseScrub);
addEventListener('pointerup',()=>setTimeout(releaseScrub,0));
