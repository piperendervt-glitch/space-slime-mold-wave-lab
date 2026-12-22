"""Capture the live offline shader and orbit replay, 390×844 CSS pixels at 2×."""
from qa import browser, load, home, sync_playwright
import math
import subprocess as sp

def film():
    fps = 18
    target = home / 'LUNA60-Motion-iPhone.mp4'
    with sync_playwright() as pw:
        b = browser(pw)
        p, errors = load(b, 390, 844, 2)
        p.add_style_tag(content='*{transition:none!important} #sfToast{display:none!important}')
        js = p.evaluate
        def click(key):
            p.click('#'+key)
        def frame():
            assert not errors, errors
            return p.screenshot(type='jpeg', quality=95, timeout=30000)
        def hold(seconds):
            still = frame()
            for _ in range(round(fps*seconds)):
                pipe.stdin.write(still)
        def frames(seconds):
            n = round(seconds*fps)
            for i in range(n):
                yield i/fps, i/(n-1)
                pipe.stdin.write(frame())
        def sky(seconds,t0,t1,az,turn):
            for t,u in frames(seconds):
                js('([t,x,ph])=>{flight.waves(1,ph);flight.seek(t,0,x,.39,.91)}',
                   [t0+(t1-t0)*u,az+turn*u,t*4.9])
            print('orbit',t1,flush=True)
        phase=0
        def waves(seconds,start,end,az,turn,el=.48,zoom=1):
            nonlocal phase
            for t,u in frames(seconds):
                ease=.5-.5*math.cos(math.pi*u)
                js("""([sec,phi,view])=>{
                  const q=document.getElementById('moSeek');
                  if(+q.value!==sec){q.value=sec;q.dispatchEvent(new Event('input'))}
                  flight.motion.phase(phi,view)
                }""",[round(start+(end-start)*u),phase+t*4.9,[az+turn*ease,el,zoom]])
            phase=(phase+seconds*4.9)%(math.pi*2)
            print('wave flow',end,flush=True)
        js("flight.preset('trained');flight.vectors({kind:'light',frame:'orbit',seconds:450,forecast:true,axes:false})")
        pipe=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg',
            '-framerate',str(fps),'-i','-','-an','-c:v','libx264','-vf',
            'scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
            '-color_range','tv','-colorspace','bt709','-preset','medium','-crf','18',
            '-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(target)],stdin=sp.PIPE)
        try:
            sky(2,320,407,-.56,.21)
            click('flowOpen')
            waves(4.5,407,586,.28,.70)
            waves(1.55,586,586,.98,0)
            click('flowSpread')
            waves(4,586,586,.98,.66,.52,1.06)
            click('flowSpread')
            click('flow_solar')
            waves(2.75,586,586,1.64,-.66)
            click('flow_both')
            waves(2.2,586,586,.98,-.43)
            click('moPage1')
            hold(2.85)
            click('moToTest')
            click('mo_noBeam')
            click('moH450')
            hold(2)
            click('moFar')
            hold(3.5)
            click('moPage0')
            hold(2.35)
            click('moRel3')
            sky(3.8,586,980,-.35,.48)
            hold(.7)
        finally:
            pipe.stdin.close()
            code=pipe.wait()
            b.close()
        assert code==0 and not errors, (code,errors)
        content=target.read_bytes()
        assert content.index(b'moov')<content.index(b'mdat')
        sp.run(['ffmpeg','-v','error','-xerror','-i',str(target),'-f','null','-'],check=True)
        print('PASS',target.name,len(content))

if __name__=='__main__':
    film()
