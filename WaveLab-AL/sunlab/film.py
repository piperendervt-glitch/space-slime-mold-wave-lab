"""Record AL9–14 results from the shipped HTML. Python Playwright and FFmpeg."""
import json
import math
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
from qa import ROOT, APP, RESULTS, browser, ready, watch, verify_end, state, sync_playwright

OUTPUT = ROOT / 'LUNA60-Solar-iPhone.mp4'
FPS = 20
NOTES = {
    9: '初速を 0.7 mm/s 増やし、2 年後まで追います。',
    10: '線形 NN では横向きの力が打ち消し合います。',
    11: '温度に応じて光の曲げ方が変わります。',
    12: '熱容量を持たせ、温度変化に遅れを加えます。',
    13: '姿勢を固定せず、軌道と回転を同時に計算。',
    14: '光学構造の面積と配置を世代ごとに変えます。',
}

# The frame contains the unmodified offline player. Editorial captions are
# outside its viewport so no control, scale or numerical readout is obscured.
SHELL = """<!doctype html><html lang=ja><meta charset=utf-8>
<style>
body{margin:0;color:#f7fcff;background:#06101a;font:15px "Meiryo",sans-serif}
iframe{width:390px;height:844px;border:none;display:block}
aside{box-sizing:border-box;height:80px;padding:13px 14px;border-top:1px solid #254049;
background:linear-gradient(108deg,#0c242d,#0b1526)}
header{display:flex;align-items:center;font:600 11px "Meiryo",sans-serif;letter-spacing:.03em;color:#8de8da}
#track{border-radius:5px;width:87px;height:3px;background:#203c48;margin-left:auto;overflow:hidden}
#line{display:block;height:3px;background:#83ecdc}
#note{margin-top:7px;font-size:15px;font-weight:600;white-space:nowrap}
</style><iframe title="太陽周回の計算結果"></iframe><aside>
<header><span id="title"></span><span id="track"><i id="line"></i></span></header>
<div id="note"></div></aside></html>"""


def record():
    data = json.loads(RESULTS.read_text(encoding='utf8'))
    assert [item['id'] for item in data['stages']] == list(NOTES)
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target = str(Path(folder) / OUTPUT.name)
        b = browser(pw)
        page = b.new_page(viewport={'width':390, 'height':924}, device_scale_factor=2)
        errors = watch(page)
        page.set_content(SHELL)
        page.evaluate('s=>document.querySelector("iframe").srcdoc=s', APP.read_text(encoding='utf8'))
        frame = page.frames[1]
        ready(frame)
        frame.add_style_tag(content='*{transition:none!important}')
        assert frame.evaluate('innerWidth===390 && innerHeight===844')
        assert not errors, errors

        cmd = ['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
               '-framerate',str(FPS),'-vcodec','mjpeg','-i','-','-an',
               '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
               '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
               '-c:v','libx264','-preset','medium','-crf','18','-maxrate','1150k','-bufsize','1600k',
               '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',target]
        pipe = sp.Popen(cmd, stdin=sp.PIPE)
        total = 0

        def caption(title, note):
            page.evaluate("""([t,n])=>{
              document.querySelector('#title').textContent=t;
              document.querySelector('#note').textContent=n;
            }""", [title,note])
            assert page.evaluate('[...document.querySelectorAll("#note,header")].every(el=>el.scrollWidth<=el.clientWidth)')

        def capture(progress, repeat=1):
            nonlocal total
            page.evaluate("n=>document.querySelector('#line').style.width=(n*100)+'%'", progress)
            image = page.screenshot(type='jpeg', quality=94)
            assert not errors, errors
            for _ in range(repeat):
                pipe.stdin.write(image)
            total += repeat

        try:
            stages = data['stages']
            tilted = 6
            assert all('0.3°' in s['cases'][tilted]['name'] for s in stages[-2:])
            shots = [(s, 0, 60) for s in stages] + [(s, tilted, 45) for s in stages[-2:]]
            for i, (stage, idx, count) in enumerate(shots):
                key = stage['id']
                case = stage['cases'][idx]
                frame.evaluate('([n,k])=>{sunLab.select(n,k);sunLab.seek(0)}', [key, idx])
                title = '面内回転あり' if stage['free'] else '太陽に正対'
                note = NOTES[key]
                if idx == tilted:
                    title = '初期の傾き ＋0.3°'
                    note = f"AL{key}　最大偏差 {case['peak_km']:.1f} km　·　許容 {case['limit_km']:g} km"
                caption(f'{i+1:02d} / {len(shots):02d}　{title}　·　数値計算', note)
                assert state(frame)['stage'] == key and state(frame)['caseIndex'] == idx
                for j in range(count):
                    t = j/(count-1)
                    yaw = -10 * math.cos(math.pi*t) * (-1 if i%2 else 1)
                    frame.evaluate('([t,y])=>{sunLab.camera(y,37);sunLab.seek(t)}', [t,yaw])
                    capture((i+t)/len(shots), 11 if j == 0 else 19 if j == count-1 else 1)
                verify_end(frame, case)
                print('AL', key, total, case['status'], flush=True)
            frame.evaluate('()=>{sunLab.select(14,0);sunLab.seek(1)}')
            frame.click('#compare')
            frame.locator('#all').wait_for(state='visible')
            caption('AL9 – 14　·　進行方向 ＋0.7 mm/s', '許容圏に残っても、自律復帰は未確認です。')
            page.wait_for_timeout(240)
            capture(1, 74)
        finally:
            pipe.stdin.close()
            rc = pipe.wait()
            b.close()
        assert rc == 0, rc
        assert 25 <= total/FPS <= 40
        sp.run(['ffmpeg','-loglevel','error','-xerror','-i',target,'-f','null','-'], check=True)
        (ROOT / folder / OUTPUT.name).replace(OUTPUT)
        print('PASS', OUTPUT, total/FPS, 's', OUTPUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    record()
