"""Capture numerical replays from the standalone viewer as an iPhone MP4."""
import json
import math
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
from qa import ROOT, APP, RESULTS, browser, ready, watch, state, sync_playwright

OUTPUT = ROOT / 'LUNA60-Swarm-iPhone.mp4'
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
</style><iframe title="群体実験室"></iframe><aside>
<header><span id="title"></span><span id="track"><i id="line"></i></span></header>
<div id="note"></div></aside></html>"""


# Stage, mode, frame count, global view, caption. No fabricated trajectories.
SCENES=[
 (1,2,44,False,'2体の距離を離し、信号の届く範囲を調べます。'),
 (2,1,48,False,'1号の温度変化を、反射光の変調で2号へ。'),
 (3,1,48,False,'受信した個体が次の個体に中継します。'),
 (4,2,48,False,'1号の観測を12体が共有するまで30秒。'),
 (5,1,52,False,'3体が停止。受動光では3群に分かれました。'),
 (5,2,52,False,'同じ故障でも、60 GHzでは9体がつながります。'),
 (6,1,64,False,'接近して復旧した後、再び通信が途切れます。'),
 (7,0,46,False,'通信なしでは、最短20 cmまで近づきます。'),
 (7,2,46,False,'近隣と情報を共有すると、最短間隔は8.84 m。'),
 (8,1,64,False,'明るい帯に接近。24時間の延長試験では失敗。'),
 (9,2,60,False,'混合群は24条件中10件で合格。画面は失敗例。'),
 (10,2,67,True,'三重星系へ投入。主星Aの周りを1年間追跡。'),
 (10,2,82,False,'約81日で半径50 mに6体が集まれなくなります。')]
def record():
    stages=json.loads(RESULTS.read_text(encoding='utf8'))['stages']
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
            for i,(n,k,count,star,caption) in enumerate(SCENES):
                title=f'SW{n:02}　·　'+stages[n-1]['name']+'　/　数値実験'
                page.evaluate("""([a,b])=>{
                    document.querySelector('#title').textContent=a;
                    document.querySelector('#note').textContent=b
                }""",[title,caption])
                assert page.evaluate('[...document.querySelectorAll("#note,header")].every(el=>el.scrollWidth<=el.clientWidth)'),caption
                f.evaluate('([n,k,s])=>{swarm.select(n,k);if(s)swarm.global(true)}',[n,k,star])
                for j in range(count):
                    t=j/(count-1)
                    if n==10 and not star:
                        t=.35*t/.55 if t<.55 else .35+.65*(t-.55)/.45
                    yaw=17.-8*math.cos(math.pi*t) if 3<=n<=9 else (8 if n<=2 else 17)
                    f.evaluate('([t,a])=>{swarm.seek(t);swarm.camera(a,54)}',[t,yaw])
                    page.evaluate("q=>document.querySelector('#line').style.width=q+'%'",100*(i+t)/len(SCENES))
                    image=page.screenshot(type='jpeg',quality=93)
                    copies=5 if j==0 else (24 if n==10 else 13) if j==count-1 else 1
                    for _ in range(copies):pipe.stdin.write(image)
                    total+=copies
                assert not errors,errors
                assert state(f)['stage']==n and state(f)['caseIndex']==k
                assert abs(state(f)['value']-stages[n-1]['cases'][k]['frames'][-1]['value'])<1e-4
                print(n,k,'frames',total,flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and 45<=total/FPS<=75
        sp.run(['ffmpeg','-loglevel','error','-xerror','-i',target,'-f','null','-'],check=True)
        Path(target).replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',OUTPUT.stat().st_size,'bytes')

if __name__=='__main__':record()
