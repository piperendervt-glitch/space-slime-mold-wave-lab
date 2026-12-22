"""Capture numerical replays from the standalone viewer as an iPhone MP4."""
import json
import math
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
from qa import ROOT, APP, RESULTS, browser, ready, watch, state, verify_end, sync_playwright

OUTPUT = ROOT / 'LUNA60-Formation-iPhone.mp4'
FPS = 16
SHELL = """<!doctype html><html lang=ja><meta charset=utf-8>
<style>
body{margin:0;color:#f7fcff;background:#06101a;font:15px "Meiryo",sans-serif}
iframe{width:390px;height:844px;border:none;display:block}
aside{box-sizing:border-box;height:80px;padding:13px 14px;border-top:1px solid #254049;
background:linear-gradient(108deg,#0c242d,#0b1526)}
header{display:flex;align-items:center;font:600 11px "Meiryo",sans-serif;letter-spacing:.03em;color:#8de8da}
#track{border-radius:5px;width:87px;height:3px;background:#203c48;margin-left:auto;overflow:hidden}
#line{display:block;height:3px;background:#83ecdc}
#note{margin-top:7px;font-size:14px;font-weight:600;white-space:nowrap}
</style><iframe title="隊形と太陽周回"></iframe><aside>
<header><span id="title"></span><span id="track"><i id="line"></i></span></header>
<div id="note"></div></aside></html>"""


# stage id, carrier, viewport, moving frames, title, caption
SCENES=[
 (11,0,'local',47,'通信なし','ずれた12体は、互いの位置を測れません。'),
 (11,2,'local',52,'能動通信','隣との距離と速度を使い、格子を整えます。'),
 (12,2,'local',56,'予備機の交代','11号が停止。信号の途絶で12号が移動します。'),
 (13,1,'local',47,'受動光通信','近づくまで届かず、減速が間に合いません。'),
 (13,2,'local',49,'能動通信','同じ初速でも、早くつながると合流できました。'),
 (14,2,'local',66,'分離と再合流','時計に合わせて光を偏向し、左右に分離します。'),
 (15,2,'local',65,'5世代の探索','複合試験は学習の前後とも24件すべて合格。'),
 (16,2,'orbit',70,'太陽の周回軌道','進行方向の初速差をゼロにして2年間追います。'),
 (17,2,'local',44,'初速差 ＋0.7 mm/s','同じ方向に少し速くしても、格子は保てます。'),
 (17,2,'offset',71,'同じ飛行を目標点から見る','547日目、群れの重心が100 km圏を離れます。'),
 (18,2,'offset',54,'明るさによる補正','光の強さから、太陽との距離のずれを推定。'),
 (19,2,'offset',54,'変化率による補正','距離と太陽の見かけの角速度を使います。'),
 (20,2,'offset',50,'軌道上を150 km先行','角速度が同じだと、先行した距離は残ります。'),
 (21,2,'offset',73,'絶対位相を追加','理想時計と基準方向を与えると17.3日で圏内へ。'),
 (22,1,'offset',63,'6号だけが測位','受動光でつながる群れは90.1日で圏内へ。'),
 (23,1,'offset',56,'90日目に6号が故障','代役がいない群れは、終盤に圏外へ戻ります。'),
 (24,1,'local',54,'受動光で引き継ぎ','停止の300秒後に7号が測位を開始。今回は成功。'),
 (24,2,'offset',54,'60 GHzで同じ交代','軌道は合格。最短2.10 mで安全間隔を割ります。'),
 (25,2,'offset',75,'日射だけの補正を10年追跡','2年保てたSW16Cも917.7日で圏外へ。'),
]
SCENES=[(n,k,view,round(count*.87),title,caption)
        for n,k,view,count,title,caption in SCENES]

def captures(n,j,count):
    if j==0:return 3
    if n==24 and j in (16,17):return 7
    if j==count-1:return 18 if n in (17,20,21,25) else 12
    return 1

def record():
    stages={s['id']:s for s in json.loads(RESULTS.read_text(encoding='utf8'))['stages']}
    assert set(stages)==set(range(11,26))
    # These are diagnostics on the selected comparison, not preconditions on
    # the science. If a run changes, revise its editorial captions before exporting.
    for n,k,passed in ((11,0,False),(11,2,True),(12,2,True),(13,1,False),
                       (13,2,True),(14,2,True),(15,2,True)):
        assert stages[n]['cases'][k]['passed'] == passed
    bcase=stages[17]['cases'][2]
    assert bcase['groupOK'] and not bcase['orbitOK']
    assert not stages[20]['cases'][2]['orbitOK'] and stages[21]['cases'][2]['orbitOK']
    assert stages[22]['cases'][1]['passed'] and not stages[23]['cases'][1]['orbitOK']
    assert stages[24]['cases'][1]['passed'] and not stages[24]['cases'][2]['groupOK']
    assert not stages[25]['cases'][2]['orbitOK']
    length=sum(captures(n,j,c) for n,_,_,c,_,_ in SCENES for j in range(c))
    assert 65<=length/FPS<=85
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target=str(Path(folder)/OUTPUT.name)
        b=browser(pw)
        page=b.new_page(viewport={'width':390,'height':924},device_scale_factor=2)
        errors=watch(page)
        page.set_content(SHELL)
        page.evaluate('s=>document.querySelector("iframe").srcdoc=s',APP.read_text(encoding='utf8'))
        f=page.frames[1]
        ready(f)
        f.add_style_tag(content='*{transition:none!important}')
        assert f.evaluate('innerWidth===390 && innerHeight===844')
        pipe=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
            '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
            '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
            '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
            '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1050k','-bufsize','1550k',
            '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',target],stdin=sp.PIPE)
        total=0
        try:
            for i,(n,k,view,count,chapter,caption) in enumerate(SCENES):
                title=stages[n]['code']+'　·　'+chapter
                page.evaluate("""([a,b])=>{
                    document.querySelector('#title').textContent=a;
                    document.querySelector('#note').textContent=b
                }""",[title,caption])
                assert page.evaluate('[...document.querySelectorAll("#note,header")].every(el=>el.scrollWidth<=el.clientWidth)'),caption
                f.evaluate('([n,k,s])=>{formation.select(n,k);formation.view(s)}',[n,k,view])
                for j in range(count):
                    fraction=j/(count-1)
                    t=fraction
                    if n==12: t=.35*t/.6 if t<=.6 else .35+.65*(t-.6)/.4
                    if n==21: t=t**1.7
                    if n==22: t=t**1.25
                    if n==24:
                        day90=90*86400.
                        end=stages[n]['cases'][k]['frames'][-1]['t']
                        t=(day90*j/16 if j<=16 else
                           day90+300+(end-day90-300)*(j-17)/(count-18))/end
                        if j==18 and view=='local':f.evaluate('formation.focus(true)')
                    if view=='local':
                        yaw=15+8*math.cos(math.pi*fraction)*(-1 if i%2 else 1)
                        f.evaluate('([t,a])=>{formation.seek(t);formation.camera(a,58)}',[t,yaw])
                    else:
                        f.evaluate('t=>formation.seek(t)',t)
                    if n==24 and j in (16,17):
                        assert state(f)['guide']==(-1 if j==16 else 6)
                    copies=captures(n,j,count)
                    page.evaluate("q=>document.querySelector('#line').style.width=q+'%'",100*(total+copies)/length)
                    image=page.screenshot(type='jpeg',quality=93)
                    for _ in range(copies):pipe.stdin.write(image)
                    total+=copies
                assert not errors,errors
                s=state(f)
                assert s['stage']==n and s['caseIndex']==k and s['view']==view
                verify_end(f,stages[n]['cases'][k])
                print(title,view,'frames',total,flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and total==length
        sp.run(['ffmpeg','-loglevel','error','-xerror','-i',target,'-f','null','-'],check=True)
        Path(target).replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',OUTPUT.stat().st_size,'bytes')

if __name__=='__main__':record()
