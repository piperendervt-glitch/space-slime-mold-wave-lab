/* Six hands-on steps. Only the caller records actions in the actual experiment. */
function mountLoomGuide(root,options){
 'use strict';
 const {step=0,progress=[],go,close}=options;
 const lessons=[
  { tab:'設計',title:'紐の形と向きを決める',cta:'設計画面へ',
    body:'まずは<b>「直線」</b>を選び、「全体の姿勢」の<b>回転 −Y</b>を 30° に。紫の点と辺を目印に、向きの違いを見てみましょう。',
    tip:'自分で描くには「白紙」を選び、順に点を置きます。始点に戻ると輪になります。背景のドラッグでは視点だけが変わります。',
    alt:'軌道面を正面から見る。X は進行方向、Z は天体から外向き、Y は軌道面に垂直。直線を X から Z へ30度回した例。'},
  { tab:'飛行',title:'学習前の動きを見る',cta:'地球で張力を見る',
    body:'地球の高度 550 km で、今の形をそのまま飛ばします。<b>「一時停止」</b>を押し、時刻を動かして橙色の紐を探しましょう。',
    tip:'円軌道と一緒に回る座標で、初速ゼロから 1 周の 1/12 を計算します。近くの個体同士の相対運動を扱うヒル近似です。',
    alt:'伸びた紐は両端を互いに引き、たるんだ紐には張力が働かない。地球の試験時間は約478秒。'},
  { tab:'登録',title:'比べたい案を並べる',cta:'今の設計を試験に追加',
    body:'<b>「試験に追加」</b>で今の設計を登録します。編集に戻り、同じ直線を<b>「進行と平行」</b>にして、もう一度追加しましょう。',
    tip:'最初は形も紐の長さもそろえ、向きだけを変えると、結果が変わった理由を絞り込めます。',
    alt:'同じ7体の直線を30度傾けた案と進行方向にそろえた案を比較する例。'},
  { tab:'学習',title:'学習で変わった点を探す',cta:'基礎の試験室へ',
    body:'試験室で<b>「基礎」</b>を選び、まずは 60 試行で<b>「学習開始」</b>。学習に使っていない条件（標準 16 件）で、前後の成功数を比べましょう。',
    tip:'「姿勢＋形状」は点の配置も変えます。「試験データで姿勢学習」は失敗を含む飛行結果で予測モデルを学び、次に試す角度を選びます。',
    alt:'元の案から姿勢や点の配置を変えた候補を作り、良い候補を次の世代へ残す。'},
  { tab:'地球',title:'地球で配置を保てるか',cta:'地球の試験室へ',
    body:'設計室の左下で<b>「地球へ投入」</b>。学習せずに今の形を試せます。複数の案を比較するときは試験室で案を選んで投入します。',
    tip:'1/12周は学習用の短期判定です。1周まで観察し、位置ずれの山や再進入を確認します。自動で軌道を修正する力は加えていません。',
    alt:'地球の高度550キロメートル。各個体のずれは初期半径の10%以内、紐の伸び率は5%以内。'},
  { tab:'太陽',title:'太陽でも同じ案を試す',cta:'太陽の試験室へ',
    body:'「太陽」で地球と同じ案を選んで<b>「太陽へ投入」</b>。約30.4日が短期判定、約365日で1周です。ずれと伸び率のどちらが先に限界を超えるか見てみましょう。',
    tip:'判定は地球より厳しくなります。失敗したら太陽の条件で学習し直して再投入を。ここでの成功は長期の軌道維持を保証しません。',
    alt:'太陽から1天文単位。各個体のずれは初期半径の5%以内、紐の伸び率は1%以内。'}
 ];
 const done=lessons.map((_,i)=>!!progress[i]),total=done.filter(Boolean).length;
 const previous=document.activeElement;
 let current=lessons[step]?Number(step):0,contact=null;
 const $=key=>root.querySelector('[data-lg="'+key+'"]');
 const sea='#6cebd9',ice='#8fc5ec',pale='#dceefd',iris='#bd9dff',gold='#ffbf6c';
 const label=(x,y,txt,color=pale,size=12)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" font-weight="600" text-anchor="middle">'+txt+'</text>';
 const circle=(x,y,r,fill,extra='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'" '+extra+'/>';
 const line=(path,color=ice,width=1.5,extra='')=>'<path d="'+path+'" stroke="'+color+'" fill="none" stroke-width="'+width+'" '+extra+'/>';
 const arrow=(x,y,angle,color)=>'<path transform="translate('+x+' '+y+') rotate('+angle+')" d="M0 0L-8 -4L-6 0L-8 4Z" fill="'+color+'"/>';
 const bead=(x,y,r=5,ink=sea)=>circle(x,y,r*2.4,ink,'opacity=".085"')+
    circle(x,y,r,ink,'stroke="#d2ffff" stroke-width=".8"')+circle(x-1,y-1.2,r*.36,'#fff','opacity=".7"');
 function thread(x,y,theta,spacing,r=4,offsets=[]){
  const points=Array.from({length:7},(_,i)=>[(i-3)*spacing,offsets[i]||0]);
  return '<g transform="translate('+x+' '+y+') rotate('+theta+')">'+
   line('M'+points.join('L'),ice,2)+line('M'+points[0]+'L'+points[1],iris,2)+
   points.map(([a,b],i)=>bead(a,b,r,i===0?iris:sea)).join('')+'</g>';
 }
 function planet(solar){
  const glow=solar?'#fa962b':'#409fe5',face=solar?'#ffe0a2':'#70daff',base=solar?'#e54c16':'#0c2750';
  const skin=solar?Array.from({length:10},(_,i)=>line('M17 '+(55+i*10)+'q18 -17 37 0t40 0t28 0','#ffe177',2,'opacity=".3"')).join(''):
   '<path fill="#6ebfc6" opacity=".6" d="M27 54L67 43L60 70L77 78L62 86L42 80L37 91L52 100L55 126L37 117L22 84ZM100 69L115 80L113 117L85 141L91 121L73 106L79 90Z"/>'+
   line('M10 102H114M15 82Q61 67 110 82M15 120Q61 134 110 120M62 50C22 63 22 139 62 152M62 50C102 63 102 139 62 152M62 50V152','#a6d6ff',.9,'opacity=".36"');
  return '<defs><radialGradient id="lgFace" cx="80%" cy="29%" r="83%"><stop stop-color="'+face+'"/><stop offset="1" stop-color="'+base+'"/></radialGradient>'+
   '<clipPath id="lgGlobe">'+circle(62,101,50,'#fff')+'</clipPath></defs>'+
   [56,63,70,77,84].map(r=>circle(62,101,r,glow,'opacity=".055"')).join('')+
   circle(62,101,51,'url(#lgFace)','stroke="'+face+'" stroke-width="1.6"')+
   '<g clip-path="url(#lgGlobe)">'+skin+'</g>'+
   line('M127.4 23A102 102 0 0 1 127.4 179',ice,1,'opacity=".5" stroke-dasharray="3 4"')+
   line('M160.53 127.4A102 102 0 0 0 160.53 74.6',sea,2.5)+arrow(160.53,74.6,-105,sea)+
   line('M62 101L160.53 74.6M62 101L160.53 127.4',pale,1,'opacity=".57" stroke-dasharray="2 3"')+
   bead(160.53,127.4,4,iris)+thread(164,101,-90,5.3,1.8)+
   label(66,28,solar?'太陽  1 au':'地球  550 km',pale,13)+label(90,188,solar?'1/12 周  ≈ 30.4 日':'1/12 周  ≈ 478 秒',pale,12)+
   line('M194 31V171','#85b0d644',1)+label(255,48,'位置のずれ',pale,12)+label(255,76,solar?'≤ 5 %':'≤ 10 %',sea,21)+
   label(255,96,'初期半径に対して',ice,10.5)+label(255,132,'紐の伸び率',pale,12)+label(255,160,solar?'≤ 1 %':'≤ 5 %',gold,21);
 }
 function scene(i){
  switch(i){
   case 0:return line('M22 96H298',sea)+arrow(298,96,0,sea)+label(275,82,'X 進行',sea)+
    line('M152 14V183',gold)+arrow(152,183,90,gold)+label(115,181,'Z 外側',gold)+
    circle(28,28,6,'none','stroke="'+iris+'" stroke-width="1.5"')+circle(28,28,2,iris)+label(74,32,'Y 面の法線',iris,11)+
    line('M220 96A68 68 0 0 1 210.9 130',pale,1.5)+arrow(210.9,130,120,pale)+label(247,124,'30°',pale,15)+
    thread(152,96,30,36,5)+label(265,184,'回転 −Y',pale);
   case 1:return label(160,26,'伸びると引き合う',gold,13)+
    line('M47 57H273',gold,2.7)+bead(47,57,6)+bead(273,57,6)+
    line('M60 46H103M260 46H217',gold,2)+arrow(103,46,0,gold)+arrow(217,46,180,gold)+
    line('M85 73V135M235 73V135',ice,1,'stroke-dasharray="2 4" opacity=".64"')+
    label(160,97,'自然長',ice,11)+line('M85 93H133M187 93H235',ice,1)+
    line('M107 116Q160 186 213 116',ice,2,'opacity=".73"')+bead(107,116,6)+bead(213,116,6)+label(160,181,'たるむと張力はゼロ',ice,13);
   case 2:return label(82,28,'案 A',iris,13)+label(238,28,'案 B',iris,13)+
    line('M160 25V177','#768ebb55',1)+line('M13 99H147M173 99H307',ice,1,'stroke-dasharray="2 3"')+
    thread(80,99,30,19)+thread(240,99,0,19)+
    line('M114 99A34 34 0 0 1 109.4 116',pale,1.5)+
    label(80,177,'回転 −Y   30°',pale,12)+label(240,177,'進行と平行   0°',pale,12);
   case 3:return label(71,36,'元の案',pale,13)+thread(69,102,30,18)+
    line('M117 102H143V49H167M143 102V151H167',ice,1.4)+arrow(167,49,0,ice)+arrow(167,151,0,ice)+
    thread(238,49,12,17,3.6)+label(238,88,'向きを調整',sea,12)+
    thread(238,145,24,17,3.6,[0,7,-7,3,-6,4,0])+label(238,188,'配置を調整',sea,12)+
    label(73,181,'候補を比較',gold,12);
   default:return planet(i===5);
  }
 }
 function diagram(i){
  return '<svg viewBox="0 0 320 202" class="lgArt" role="img" aria-label="'+lessons[i].alt+'" stroke-linecap="round" stroke-linejoin="round">'+scene(i)+'</svg>';
 }
 const icon=(d,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" aria-hidden="true">'+line(d,'currentColor',1.8,'stroke-linecap="round" stroke-linejoin="round"')+'</svg>';
 const check=icon('M5 12l4.6 4.6L19 7',16);
 const nav=lessons.map(({tab},i)=>'<button type="button" data-lg-tab="'+i+'" aria-label="手順 '+(i+1)+' '+tab+(done[i]?' 実践済み':'')+'">'+
    '<span class="lgMark'+(done[i]?' lgDone':'')+'">'+(done[i]?check:'0'+(i+1))+'</span>'+tab+'</button>').join('');
 root.classList.add('lgRoot');
 root.innerHTML='<div id="lgShell" role="dialog" aria-modal="true" aria-label="紐の設計室 実践ガイド">'+
  '<div class="lgBar"><b>紐の設計室 <span>実践ガイド</span></b><span class="lgTotal">実践済み '+total+' / 6</span>'+
  '<button type="button" data-lg="close" aria-label="ガイドを閉じる">'+icon('M6 6L18 18M6 18L18 6',20)+'</button></div>'+
  '<div class="lgNav" role="group" aria-label="手順を選択">'+nav+'</div>'+
  '<div class="lgStory" data-lg="story"></div>'+
  '<div class="lgControls"><button type="button" data-lg="prev" aria-label="前の手順">'+icon('M15 5L8 12L15 19')+'</button>'+
  '<button type="button" data-lg="next" aria-label="次の手順">'+icon('M9 5L16 12L9 19')+'</button>'+
  '<button type="button" data-lg="go" class="ok"></button></div></div>';
 const shell=root.firstElementChild, tabs=Array.from(root.querySelectorAll('[data-lg-tab]'));
 function show(n){
  if(n<0||n>=lessons.length)return;
  current=n;
  const item=lessons[n],story=$('story');
  tabs.forEach((el,i)=>i===current?el.setAttribute('aria-current','step'):el.removeAttribute('aria-current'));
  story.innerHTML='<div class="lgDiagram">'+diagram(n)+'</div><div class="lgLesson">'+
   '<div class="lgChapter">STEP 0'+(n+1)+' / 06'+(done[n]?'<span>'+check+'実践済み</span>':'')+'</div>'+
   '<h2 aria-live="polite">'+item.title+'</h2><p>'+item.body+'</p><div class="lgTip">'+item.tip+'</div></div>';
  $('prev').disabled=!n;$('next').disabled=n===lessons.length-1;
  $('go').innerHTML=item.cta+icon('M4 12H20M14 6L20 12L14 18');
  story.scrollTop=0;
 }
 tabs.forEach((tab,i)=>tab.onclick=()=>show(i));
 $('prev').onclick=()=>{show(current-1);if(!current)tabs[current].focus()};
 $('next').onclick=()=>{show(current+1);if(current===lessons.length-1)tabs[current].focus()};
 $('go').onclick=()=>go(current);
 $('close').onclick=close;
 const story=$('story');
 story.onpointerdown=e=>{contact=e.isPrimary?[e.clientX,e.clientY]:null};
 story.onpointercancel=()=>{contact=null};
 story.onpointerup=e=>{
  if(!contact||!e.isPrimary)return;
  const dx=e.clientX-contact[0],dy=e.clientY-contact[1];
  contact=null;
  if(Math.abs(dx)>52&&Math.abs(dx)>1.7*Math.abs(dy))show(current+(dx>0?-1:1));
 };
 function key(e){
  if(e.altKey||e.metaKey||e.ctrlKey)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
  if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
   e.preventDefault();
   const edge=e.key==='Home'?0:e.key==='End'?lessons.length-1:null;
   show(edge??current+(e.key==='ArrowLeft'?-1:1));tabs[current].focus();
  }
  if(e.key==='Tab'){
   const buttons=Array.from(shell.querySelectorAll('button:enabled')),first=buttons[0],last=buttons[buttons.length-1];
   if(!shell.contains(document.activeElement)||document.activeElement===(e.shiftKey?first:last)){
    e.preventDefault();(e.shiftKey?last:first).focus();
   }
  }
 }
 shell.addEventListener('keydown',key);
 show(current);tabs[current].focus({preventScroll:true});
 return ()=>{
  shell.removeEventListener('keydown',key);
  shell.remove();root.classList.remove('lgRoot');
  if(previous?.isConnected)previous.focus({preventScroll:true});
 };
}
