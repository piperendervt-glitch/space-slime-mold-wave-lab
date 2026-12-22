"""Record AL15–32 results from the shipped HTML. Python Playwright and FFmpeg."""
import json
import math
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
from qa import ROOT, APP, RESULTS, browser, ready, watch, verify_end, state, sync_playwright

OUTPUT = ROOT / 'LUNA60-Nursery-iPhone.mp4'
FPS = 20
NOTES = {
    15: '片側から光を当て、直進できるか試します。',
    16: '同じ光で、今度は進む向きを ＋5° に。',
    18: '傾きを ＋5° にして離すと、姿勢が戻りません。',
    19: '強い光で −Y 向きの力を出す課題です。',
    20: '弱い光では反対の ＋Y 向きを狙います。',
    22: '同じ明るさに戻し、過去の熱の影響を調べます。',
    24: '中心線を通り過ぎても、光だけで戻れるか。',
    26: '横に 2 回押し、両方の揺れが収まるか試します。',
    27: '重力と光の力が 1 時間つり合うかを確認。',
    29: '投入速度を少し変え、円軌道を 1 年追います。',
    30: '目標点に近づいても、離心率は下がりません。',
    32: '太陽光の変動と光の抵抗を加え、10 年間追跡。',
}
CHAPTERS = ('方向と姿勢', '材料の応答', '位置の復元', '重力と軌道')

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
</style><iframe title="物理人工生命の実験記録"></iframe><aside>
<header><span id="title"></span><span id="track"><i id="line"></i></span></header>
<div id="note"></div></aside></html>"""


def record():
    data = json.loads(RESULTS.read_text(encoding='utf8'))
    assert [item['id'] for item in data['stages']] == list(range(15,33))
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
               '-c:v','libx264','-preset','medium','-crf','18','-maxrate','875k','-bufsize','1300k',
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
            index = 2  # first held-out validation condition
            for i, (key, note) in enumerate(NOTES.items()):
                stage = stages[key-15]
                case = stage['cases'][index]
                assert case['split'] == '検証', (key, case['split'])
                frame.evaluate('([n,k])=>{nursery.select(n,k);nursery.seek(0)}', [key, index])
                chapter = CHAPTERS[min((key-15)//4,3)]
                caption(f'{i+1:02d} / {len(NOTES):02d}　{chapter}　·　検証条件', note)
                assert state(frame)['stage'] == key and state(frame)['caseIndex'] == index
                # Ten solar revolutions need enough samples to follow the marker.
                count = 130 if key == 32 else (56 if key == 30 else 41)
                for j in range(count):
                    t = j/(count-1)
                    yaw = (-24 if stage['mode']=='orbit' else 24) - 10*math.cos(math.pi*t)*(-1 if i%2 else 1)
                    frame.evaluate('([t,y])=>{nursery.camera(y,39);nursery.seek(t)}', [t,yaw])
                    capture((i+t)/len(NOTES), 10 if j==0 else 19 if j==count-1 else 1)
                verify_end(frame, case)
                print('AL', key, total, case['passed'], flush=True)
            frame.click('#matrix')
            frame.locator('#all').wait_for(state='visible')
            kept = sum(stages[-1]['retest'])
            caption('AL15 – 32　·　再試験', f'最終設計が達成したのは 18 課題中 {kept} 件です。')
            page.wait_for_timeout(240)
            capture(1, 84)
        finally:
            pipe.stdin.close()
            rc = pipe.wait()
            b.close()
        assert rc == 0, rc
        assert 30 <= total/FPS <= 52
        sp.run(['ffmpeg','-loglevel','error','-xerror','-i',target,'-f','null','-'], check=True)
        (Path(folder) / OUTPUT.name).replace(OUTPUT)
        print('PASS', OUTPUT, total/FPS, 's', OUTPUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    record()
