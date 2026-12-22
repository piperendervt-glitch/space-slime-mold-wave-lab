"""Record a deterministic replay of the actual application, in portrait format."""
from qa import *
import subprocess as sp
def film():
 fps=18
 with sync_playwright() as pw:
  b=browser(pw);p,e=load(b,390,844,2)
  p.add_style_tag(content='*{transition:none!important} #sfToast{display:none!important}')
  target=home/'LUNA60-Studio-iPhone.mp4'
  en=sp.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(target)],stdin=sp.PIPE)
  def frame():return p.screenshot(type='jpeg',quality=95,timeout=20000)
  def hold(seconds):
   image=frame()
   for _ in range(round(fps*seconds)):en.stdin.write(image)
  js=p.evaluate
  def click(k):p.click('#'+k)
  def scene(seconds,t0,t1,mode=0,az=-.56,el=.39,turn=0):
   n=round(seconds*fps)
   for i in range(n):
    u=i/(n-1)
    js('([t,m,x,y,ph])=>{if(!m)flight.waves(1,ph);flight.seek(t,m,x,y,.91)}',[t0+(t1-t0)*u,mode,az+turn*u,el,i*5.2/fps])
    en.stdin.write(frame())
   print('flight',mode,t1,flush=True)
  def bench(sec,turn=0,scan=False):
   n=round(sec*fps)
   if turn:
    p.mouse.move(142,198);p.mouse.down()
   for i in range(n):
    u=i/(n-1)
    if turn:p.mouse.move(142+turn*u,198-15*u)
    js('([ph,s,x])=>{flight.studio.phase(ph);if(s){const t=document.getElementById("sd_bx");t.value=x;t.oninput()}}',[i*5.25/fps,scan,30*__import__('math').sin(6.283185*u)])
    en.stdin.write(frame())
   if turn:p.mouse.up()
  js("flight.preset('base'); flight.vectors({kind:'light',frame:'orbit',seconds:450,forecast:true})")
  scene(4.2,100,790,0,-.48,.33,.54)
  click('vectorOpen');p.select_option('#vectorKind','velocity');p.select_option('#vectorFrame','body');click('vectorAxes');hold(1.7)
  click('vectorApply');scene(2.6,850,1520,0,.06,.35,-.55)
  js("flight.vectors({kind:'light',frame:'orbit',seconds:450,forecast:true,axes:false})")
  click('studioOpen');p.wait_for_timeout(200);bench(1)
  click('sdPair');bench(2.45,95)
  click('sdLayer0');click('sdToolinput');bench(1.1)
  click('sdTab1');bench(3.2,0,True)
  click('sdTab3');hold(1.3)
  click('sdNext');scene(3.2,0,600,3);hold(1.2)
  assert not js('flight.status().stats.ok')
  click('studioReturn');hold(2)
  click('sdFit0');hold(1.1);click('sdTrain')
  while js("flight.studio.status().running"):
   js("document.querySelector('#sdLearnBox').scrollIntoView({block:'center'})")
   en.stdin.write(frame())
  j=js("flight.studio.status().trial.after")
  print('trained',j,flush=True);assert j['ok'] and abs(j['tailMax']-6.61987)<.01
  hold(2.35);click('sdAccept');hold(1.4);click('sdNext')
  scene(3,0,328,0,-.4,.45,.42)
  scene(2.7,328,600,2,.13,.44,.5);hold(1)
  scene(3,600,1250,3);hold(1.1)
  assert js('flight.status().stats.ok && !flight.status().row.valid')
  click('studioReturn');p.click('#sdExamplePicker summary');hold(2.6)
  click('sdDim');hold(1.25);click('sdNext')
  scene(2.5,0,600,3);hold(1)
  assert not js('flight.status().stats.ok')
  click('studioReturn');hold(2.4);click('sdRev0');bench(2.6,96)
  en.stdin.close();assert en.wait()==0
  assert not e,e
  print('FINAL',target.stat().st_size,flush=True);b.close()
if __name__=='__main__':film()
