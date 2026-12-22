"""Record the offline experiment, stepping its real wave renderer and trajectory slider."""
from qa import browser,home,sync_playwright
import subprocess as sp
def record():
    path=home.parent/'WaveLab-AL/legacy/WaveLab/LUNA60-External.html'
    out=home/'LUNA60-External-iPhone.mp4'
    fps=18
    with sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':390,'height':906},device_scale_factor=2)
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
        def trial(s):
            click('#be'+s)
            at(0)
            p.evaluate("document.getElementById('beGrid').scrollTop=0")
            p.wait_for_timeout(150)
        try:
            wave(1.6)
            click('#beWaves')
            for motif in ['cross','ring','branch','arcs','taper']:
                click('[data-motif='+motif+']')
                frame(17)
            click('[data-motif=blank]')
            click('[data-tool=grating]')
            box=p.locator('#bePad').bounding_box()
            def move(u,v):
                p.mouse.move(box['x']+box['width']*u,box['y']+box['height']*v)
            move(.10,.43);p.mouse.down()
            for j in range(30):
                move(.10+.8*j/29,.43+.10*j/29)
                frame()
            p.mouse.up()
            frame(14);click('#beWaves');wave(1.5)
            trial('Straight')
            sweep(3.4);frame(15)
            assert '成功' in p.inner_text('#beVerdict') and '35.0°' not in p.inner_text('#beScores')
            trial('Same')
            sweep(3.6);frame(26)
            assert '失敗' in p.inner_text('#beVerdict')
            trial('Demo')
            sweep(4.2);frame(22)
            assert '失敗' in p.inner_text('#beVerdict')
            click('#beFit')
            p.wait_for_function("!document.querySelector('#beFit').disabled",timeout=60000)
            assert '成功' in p.inner_text('#beVerdict')
            at(0);frame(22);sweep(5.5);wave(2.5)
            print('Recorded trial and control',flush=True)
        finally:
            pipe.stdin.close()
            assert pipe.wait()==0
            b.close()
        print(out,out.stat().st_size)
if __name__=='__main__':
    record()
