"""Replay SW20's four matched 60 GHz trials, then inspect each result in the UI.

Build LUNA60-Volume.html first. The locked runs and source recordings are read-only.
"""
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess as sp

from film import FPS, WIDTH, HEIGHT, ease, encoder
from qa import browser, watch, ready, clean, APP, RESULTS, sync_playwright

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT/'LUNA60-Learning-iPhone.mp4'
ACTIVE = [('v0',False), ('v1',True), ('v2',True), ('damping_only',False)]
TRAVEL, INSPECT = int(6.5*FPS), int(3.5*FPS)
# Preserve all source UI text. Only adjust spacing so the whole readout is visible.
STYLE = """
*{transition:none!important}
aside{height:365px}
#graph{height:64px}
section{padding-block:5px}
dialog{font-size:13px; padding:16px; max-height:96dvh}
dialog p{margin:9px 0}
#stats{background:#112539; border-radius:9px; padding:5px 12px}
#stats .row{padding-block:5px}
#stats b{color:#8df4dd}
#stats .row:nth-child(-n+2){font-size:14px;font-weight:600}
#stats .row:nth-child(-n+2) b{color:#ffcf87;font-size:15px}
"""


def records():
    with (ROOT/'locked'/'split-01'/'scores.csv').open(encoding='utf8',newline='') as fp:
        scores = {r['version']:r for r in csv.DictReader(fp)
                  if r['scenario']=='weak' and r['mode']=='active'}
    stages = json.loads(RESULTS.read_text(encoding='utf8'))['stages']
    cases = next(s['cases'] for s in stages if s['id']==20)
    reference = cases[5]['frames'][0]
    result = []
    for i,(version,passed) in enumerate(ACTIVE,5):
        c = cases[i]
        assert c['key']=='learning-active-'+version and c['passed']==passed, c['key']
        assert all(c['frames'][0][k]==reference[k] for k in ('p','v'))
        row = scores[version]
        result.append((i,c,row))
    return result


def steps():
    """Same timing and projection in all four trials. Slow near the return."""
    start, end = 5, 14
    steps = TRAVEL-start-end
    for i in range(steps):
        f = i/(steps-1)
        # Split around 8–22 hours; the second half shows braking and recovery.
        t = f*.60/.51 if f<=.51 else .60+(f-.51)*.40/.49
        copies = 1 + (start if i==0 else end if i==steps-1 else 0)
        yield t, copies, [14 + 30*ease(f), 7 + 14*ease(f), 1.]


def show_details(page, case, score):
    page.click('#info')
    page.mouse.move(0,0)
    page.wait_for_selector('#details[open]')
    assert case['label'] in page.text_content('#name')
    stats = page.inner_text('#stats')
    assert all(str(v) in stats for v in case['stats'].values()), stats
    combined = ''.join(stats.split())
    assert score['passes']+'/'+score['count'] in combined, stats
    assert f"{float(score['median_tail_m'])*1000:.3f}mm" in combined, stats
    assert page.evaluate("""()=>{
        const dialog=document.querySelector('#details');
        const box=document.querySelector('#stats').getBoundingClientRect();
        return box.top>0 && box.bottom<innerHeight && box.bottom<=dialog.getBoundingClientRect().bottom &&
               dialog.scrollWidth<=dialog.clientWidth+1
    }""")
    return page.screenshot(type='jpeg',quality=94)


def render():
    cases = records()
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as folder:
        target = Path(folder)/OUTPUT.name
        b = browser(pw)
        page = b.new_page(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=2)
        errors = watch(page)
        page.goto(APP.as_uri())
        ready(page)
        page.add_style_tag(content=STYLE)
        total = 0
        pipe = encoder(target)
        try:
            for i,c,score in cases:
                page.evaluate('i=>{volume.select(20,i);volume.play(false)}',i)
                clean(page,errors)
                assert page.evaluate("document.querySelector('#frame').getBoundingClientRect().bottom<=document.querySelector('footer').getBoundingClientRect().top")
                for t,count,cam in steps():
                    page.evaluate('([t,...cam])=>{volume.seek(t);volume.camera(...cam)}',[t,*cam])
                    frame = page.screenshot(type='jpeg',quality=94)
                    pipe.stdin.write(frame*count)
                    total += count
                state = page.evaluate('volume.state()')
                assert state['stage']==20 and state['caseIndex']==i
                assert state['fraction']==1 and state['value']==c['frames'][-1]['value']
                assert page.inner_text('#verdict')==('最終 成功' if c['passed'] else '最終 失敗')
                report = show_details(page,c,score)
                pipe.stdin.write(report*INSPECT)
                total += INSPECT
                page.keyboard.press('Escape')
                assert not errors,errors
                print(c['label'],score['passes'],'/',score['count'],total/FPS,'s',flush=True)
        finally:
            pipe.stdin.close()
            rc=pipe.wait()
            b.close()
        assert rc==0 and total==(TRAVEL+INSPECT)*len(cases)
        sp.run(['ffmpeg','-xerror','-v','error','-i',str(target),'-f','null','-'],check=True)
        data = target.read_bytes()
        assert 0 < data.index(b'moov') < data.index(b'mdat')
        target.replace(OUTPUT)
        print(OUTPUT.name,total/FPS,'s',len(data),'bytes')


if __name__=='__main__':
    render()
