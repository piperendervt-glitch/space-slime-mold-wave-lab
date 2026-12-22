"""Record a deterministic replay of the actual application, in portrait format."""
from qa import *
import subprocess as sp
def film():
 fps=18
 with sync_playwright() as pw:
  b=browser(pw);p,e=load(b,390,844,2)
  p.add_style_tag(content='*{transition:none!important} #sfToast{display:none!important}')
  target=home/'LUNA60-Orbit-iPhone.mp4'
  en=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(target)],stdin=sp.PIPE)
  def frame():return p.screenshot(type='jpeg',quality=95,timeout=20000)
  def hold(seconds):
   image=frame()
   for _ in range(round(fps*seconds)):en.stdin.write(image)
  js=p.evaluate
  def click(k):p.click('#'+k)
  def play(seconds,t0,t1,mode=0,az=-.66,el=.428,zoom=.94,spin=0,wave=1):
   length=round(seconds*fps)
   for i in range(length):
    u=i/(length-1)
    js("""v=>{const [t,m,az,el,z,w,ph]=v;
          if(m===0)flight.waves(w,ph);
          flight.seek(t,m,az,el,z)}""",[t0+(t1-t0)*u,mode,az+u*spin,el,zoom,wave,6.283185307*i/fps*.79])
    en.stdin.write(frame())
   print(mode,t0,t1,flush=True)
  def field(key):
   js('k=>flight.openField(k)',key)
   for i in range(round(2.3*fps)):
    js("ph=>flight.fieldPhase(ph)",(i/fps*.76%1)*6.2831853)
    en.stdin.write(frame())
  js("flight.preset('base')")
  play(3.4,0,68,0,-.3,.5,.97,-.36)
  click('fluxOpen');hold(2.5)
  field('before');field('after')
  click('sfClose');js("flight.preset('base')")
  click('presetOpen');click('preset_reentry');hold(2)
  click('presetRun')
  play(5,0,1350,3);hold(.75)
  click('presetOpen');click('preset_after');hold(1.6);click('presetRun')
  play(2.7,0,900,2,.59,.58,.94,.7);hold(1.15)
  play(3.9,900,2710,3);hold(.7)
  play(2.6,2710,5700,2,1.7,.5,.94,-1);hold(.8)
  js("flight.preset('base');flight.seek(20,0)")
  click('worldOpen');click('wu_jupiter');p.wait_for_function("document.querySelector('#wu_sun').textContent.includes('失敗')");hold(2.4)
  click('wuApply')
  play(2.8,0,530,1,.35,.42,.92,-.32)
  play(2.6,30,270,0,-.62,.53,.96,.52)
  click('worldOpen');click('wuNatural');click('wu_sun');p.select_option('#wuAU','0.5')
  p.wait_for_function("document.querySelector('#wu_sun').textContent.includes('5444') && document.querySelector('#wu_jupiter').textContent.includes('成功')")
  hold(2.4);click('wuApply')
  play(2.8,0,1100,0,-.54,.65,.93,.82,3);hold(.7)
  assert not e,e
  en.stdin.close();assert en.wait()==0
  print('FINAL',target.stat().st_size,flush=True);b.close()
if __name__=='__main__':film()
