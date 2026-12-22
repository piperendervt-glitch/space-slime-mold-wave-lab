"""Draw the two measured time series for the 275 m checkpoint comparison."""
import json
import subprocess
from pathlib import Path
from qa_loom import CHROME, sync_playwright

here = Path(__file__).resolve().parent
script = """
const M=require('./loomModel.js'), P=require('./loomPhysics.js'), F=require('./loomForces.js');
const series=['359','Trained'].map(key=>{
 const design=require('./Tether-Star7-'+key+'.json');
 const result=P.run({...M.physical(design),sectors:12});
 return F.summary({design,result}).events.map(e=>[e.time,e.distance,e.strain]);
});
console.log(JSON.stringify(series));
"""
a,b = json.loads(subprocess.check_output(['node','-e',script],cwd=here))
assert len(a)==len(b)==1441 and all(round(row[120][1])==275 for row in [a,b])
mint,orange,text,grey = '#67f4d4','#ffad72','#eef8ff','#a6bfd2'
svg=['<svg width="960" height="482" viewBox="0 0 960 482" xmlns="http://www.w3.org/2000/svg">',
     '<rect width="960" height="482" fill="#081624"/>']
def line(x,y,x2,y2,color,width=1,dash='none'):
    svg.append(f'<path d="M{x} {y} L{x2} {y2}" stroke="{color}" stroke-width="{width}" stroke-dasharray="{dash}"/>')
def label(x,y,t,color=grey,size=16,anchor='start',weight=500):
    svg.append(f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}">{t}</text>')
def circle(x,y,color):
    svg.append(f'<circle cx="{x}" cy="{y}" r="5" fill="{color}" stroke="#081624" stroke-width="2"/>')
def X(i):
    return 78+784*i/1440
def Y(m):
    return 396-m*.034

label(32,42,'地球を1周したときの群れの位置ずれ',text,26,weight=700)
label(924,40,'高度 550 km   /   7体   /   自動修正なし',grey,16,'end')
for x,color,legend in [(35,mint,'画像の数値を再現した姿勢（90°, 0°, 359°）'),(502,orange,'学習済みの姿勢（88°, 358°, 359°）')]:
    line(x,76,x+29,76,color,3)
    label(x+39,82,legend,color,17,weight=600)
for m in range(0,8001,2000):
    line(X(0),Y(m),X(1440),Y(m),'#254052')
    label(65,Y(m)+5,f'{m//1000} km',grey,15,'end')
for i,t in [(0,'開始'),(360,'1/4周'),(720,'半周'),(1080,'3/4周'),(1440,'1周')]:
    line(X(i),Y(0),X(i),Y(8000),'#223a51')
    label(X(i),421,t,grey,16,'middle')
line(X(120),Y(7600),X(120),Y(0),'#c3dae8',1.2,'4,5')
label(X(120)+10,160,'477.5 秒',text,16,weight=600)
label(X(120)+10,183,'どちらも約275 m',text,16)
line(X(0),Y(400),X(1440),Y(400),'#cedceb',1.2,'6,5')
label(870,Y(400)-4,'400 m',text,15)
for data,color in [(b,orange),(a,mint)]:
    points=' '.join(f'{X(i):.2f},{Y(row[1]):.2f}' for i,row in enumerate(data))
    svg.append(f'<polyline points="{points}" fill="none" stroke="{color}" stroke-width="3.5" stroke-linejoin="round"/>')
    circle(X(1440),Y(data[-1][1]),color)
    label(873,Y(data[-1][1])+(11 if data is a else 6), '約0 m' if data is a else f'{data[-1][1]/1000:.2f} km',color,16,weight=600)
circle(X(120),Y(a[120][1]),text)
circle(X(720),Y(a[720][1]),mint)
label(X(720)+22,Y(a[720][1])-16,f'最大 {a[720][1]/1000:.2f} km',mint,17,'middle',700)
back=next(i for i in range(721,1441) if a[i][1]<=400)
circle(X(back),Y(a[back][1]),mint)
line(X(back),Y(a[back][1])-7,X(back),Y(a[back][1])-39,mint)
label(X(back),Y(a[back][1])-49,f'{a[back][0]:,.0f} 秒で再進入',mint,16,'middle',600)
label(32,461,'青緑と橙の線は、各時刻で予定位置から最も離れた個体の距離を示します。横の破線は許容値です。',grey,16)
svg.append('</svg>')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(CHROME) if CHROME.is_file() else None)
    page=browser.new_page(offline=True,viewport=dict(width=960,height=482),device_scale_factor=1.5)
    page.set_content('<meta charset="utf-8"><style>body{margin:0;font-family:"Segoe UI","Yu Gothic UI",sans-serif}</style>'+''.join(svg))
    page.screenshot(path=here/'Tether-Star7-Orbit.png')
    browser.close()
