"""Record the actual initial Wave Lab UI with a deterministic display clock."""
from qa import browser,home,sync_playwright
import subprocess as sp
from pathlib import Path

def record():
    path=home.parent/'WaveLab-AL/legacy/WaveLab/LUNA60-WaveLab.html'
    fps=18
    out=home/'LUNA60-Couplers-iPhone.mp4'
    with sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        # Hold only the normal wave animation between screen captures. Its normal
        # step, solid geometry and computed fields are used without modification.
        p.add_init_script("""{
          const raf=window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame=fn=>{
            if(fn.name==='loop'){window.waveFrame=fn;return 0}
            return raf(fn)
          }
        }""")
        p.goto(path.as_uri())
        p.wait_for_function("typeof window.waveFrame==='function'")
        p.add_style_tag(content='*{transition:none!important}')
        p.wait_for_timeout(250)
        pipe=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe',
          '-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264',
          '-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
          '-color_range','tv','-colorspace','bt709','-preset','medium','-crf','19',
          '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(out)],stdin=sp.PIPE)
        tick=0
        def frame():
            assert not errors,errors[:3]
            return p.screenshot(type='jpeg',quality=94,timeout=25000)
        def hold(s):
            still=frame()
            for _ in range(round(s*fps)):
                pipe.stdin.write(still)
        def wave(seconds):
            nonlocal tick
            p.wait_for_timeout(110)
            for j in range(round(seconds*fps)):
                tick+=1
                p.evaluate("t=>waveFrame(t)",1000*tick/fps)
                pipe.stdin.write(frame())
            print('phase frames',tick,flush=True)
        def sweep(seconds):
            n=round(seconds*fps)
            for i in range(n):
                p.evaluate("""i=>{const s=document.getElementById('rcTime');
                 s.value=i;s.dispatchEvent(new Event('input'))}""",round(240*i/(n-1)))
                pipe.stdin.write(frame())
        def click(k):
            p.click('#'+k)
        try:
            wave(2.8)
            click('rcOpen')
            for k in ('fresnel','fork','steerPlus'):
                p.click('[data-rcpattern="'+k+'"]')
                wave(1.6)
            p.click('[data-rclayers="2"]')
            wave(2.1)
            p.click('[data-rcmode="1"]')
            hold(2.4)
            p.click('[data-rcmode="2"]')
            sweep(2.3)
            hold(1.2)
            click('rcFit')
            p.wait_for_function("document.getElementById('rcRead').textContent.includes('3.93°')")
            sweep(3)
            hold(1.7)
            p.select_option('#rcCut','200')
            sweep(3.2)
            hold(.7)
            p.select_option('#rcCut','600')
            p.select_option('#rcSpin','0.3' if p.locator('#rcSpin option[value="0.3"]').count() else '.3')
            sweep(3.3)
            hold(1.7)
        finally:
            pipe.stdin.close()
            status=pipe.wait()
            b.close()
        assert not errors and status==0
    blob=out.read_bytes()
    assert blob.index(b'moov')<blob.index(b'mdat')
    sp.run(['ffmpeg','-v','error','-xerror','-i',str(out),'-f','null','-'],check=True)
    print('PASS',out.name,len(blob))
if __name__=='__main__':
    record()
