"""Record the offline experiment, stepping its real wave renderer and trajectory slider."""
from qa import browser,home,sync_playwright
import subprocess as sp
def record():
    path=home.parent/'WaveLab-AL/legacy/WaveLab/LUNA60-External.html'
    out=home/'LUNA60-Bench-iPhone.mp4'
    fps=15
    with sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':390,'height':944},device_scale_factor=2)
        p.set_default_timeout(24000)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        # Hold the animation clock while copying each frame from the WebGL surface.
        p.add_init_script("""{
          const raf=window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame=fn=>{
            if(fn.name==='render'){window.beamFrame=fn;return -1}
            if(fn.name==='loop')return -1;
            return raf(fn)
          }
        }""")
        p.goto(path.as_uri())
        p.wait_for_function("typeof window.beamFrame==='function' && document.querySelector('#beLab').open")
        p.add_style_tag(content='*{transition:none!important}')
        p.wait_for_timeout(200)
        pipe=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
            '-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264',
            '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
            '-color_range','tv','-colorspace','bt709','-preset','medium','-crf','19',
            '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(out)],stdin=sp.PIPE)
        seq=0
        def frame(repeat=1):
            nonlocal seq
            seq+=1
            p.evaluate("t=>window.beamFrame(t)",1000*seq/fps)
            assert not errors,errors
            img=p.screenshot(type='jpeg',quality=93,timeout=25000)
            for _ in range(repeat):
                pipe.stdin.write(img)
        def wave(s):
            for _ in range(round(s*fps)):
                frame()
            print('frame',seq,flush=True)
        def at(i):
            p.evaluate("""i=>{const b=document.querySelector('#beTime');
                b.value=i;b.dispatchEvent(new Event('input'))}""",i)
        def sweep(s):
            n=round(s*fps)
            for j in range(n):
                at(round(240*j/(n-1)))
                frame()
        def click(s):
            p.click(s)
            p.wait_for_timeout(80)
        def top():
            p.evaluate("document.querySelector('#beGrid').scrollTop=0")
            p.wait_for_timeout(100)
        def angle(a):
            p.evaluate("""v=>{const r=document.querySelector('#beArcA');
              r.value=v;r.dispatchEvent(new Event('change'))}""",a)
        def settings(rotate):
            click('#beDetails')
            p.locator('#beMove').set_checked(True)
            p.locator('#beRotate').set_checked(rotate)
            frame(23)
            click('#beApplyMotion')
            at(0)
            top()
        def verdict(s):
            assert s in p.inner_text('#beJudgment'),p.inner_text('#beJudgment')
            p.evaluate("""()=>{const j=document.querySelector('#beJudgment'),g=document.querySelector('#beGrid');
                g.scrollTop+=Math.max(0,j.getBoundingClientRect().bottom-window.innerHeight+16)}""")
            frame(34)
            top()
        try:
            wave(1.5)
            click('[data-motif=ring]')
            wave(1.2)
            click('#beCW')
            wave(.9)
            click('[data-step="1"]')
            click('[data-switch="0"]')
            top()
            wave(1.3)
            for a in range(5,361,5):
                angle(a)
                frame(7 if a in (90,270) else 1)
                if a==180:
                    wave(1.5)
                    click('[data-section="slice"]')
                    wave(1.5)
                    click('[data-section="full"]')
            assert '表面' in p.inner_text('#beFaceA')
            wave(.8)
            click('#beGallery')
            p.locator('[data-winner=twinSlit]').scroll_into_view_if_needed()
            frame(29)
            click('[data-winner=twinSlit]')
            p.wait_for_selector('#beCatalog',state='hidden',timeout=60000)
            top()
            wave(1.8)
            click('[data-section="layers"]')
            wave(1.3)
            click('[data-section="full"]')
            settings(False)
            sweep(4.5)
            verdict('成功')
            settings(True)
            sweep(6.2)
            verdict('失敗')
            print('PASS camera, 0-360, preset, torque release',flush=True)
        finally:
            pipe.stdin.close()
            assert pipe.wait()==0
            b.close()
        print(out,out.stat().st_size)
if __name__=='__main__':
    record()
