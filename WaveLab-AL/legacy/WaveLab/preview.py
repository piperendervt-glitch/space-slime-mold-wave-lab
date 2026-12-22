"""Drive the actual offline app at constant visual time, capturing the screen directly to H.264."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os,sys,subprocess
H=Path(__file__).resolve().parent
chrome=Path(os.environ.get('CHROME_BIN','C:/Program Files/Google/Chrome/Application/chrome.exe'))
dest=Path(sys.argv[1]) if len(sys.argv)>1 else H/'LUNA60-WaveLab-iPhone.mp4'
fps=24
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,headless=True,args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
 pg=b.new_page(viewport=dict(width=390,height=844),device_scale_factor=2)
 pg.on('pageerror',lambda e: print('ERROR',e,flush=True))
 pg.add_init_script("""window.queue=[];window.requestAnimationFrame=cb=>queue.push(cb);window.advance=t=>{const q=queue.splice(0);for(const cb of q)cb(t)};""")
 pg.goto((H/'LUNA60-WaveLab.html').as_uri())
 pg.add_style_tag(content='*{transition:none!important}#notify{display:none!important}')
 pg.wait_for_timeout(100)
 ff=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(dest)],stdin=subprocess.PIPE)
 def click(query):pg.evaluate('q=>document.querySelector(q).click()',query)
 click('#orbit')
 try:
  for i in range(360):
   if i==28:click('#train')
   if i==88:click('#choose')
   if i==109:click('#ring');click('#orbit')
   if i==137:click('#train')
   if i==196:click('#choose')
   if i==214:click('[data-mission="2"]');click('#orbit')
   if i==224:click('#train')
   if i==259:click('[data-in="0"]')
   if i==292:click('[data-in="1"]')
   if i==326:click('[data-in="2"]')
   pg.evaluate('t=>advance(t)',1000*(i+1)/fps)
   ff.stdin.write(pg.screenshot(type='jpeg',quality=96,timeout=15000))
   if i%36==0:print(i,pg.inner_text('#score'),flush=True)
 finally:
  ff.stdin.close();assert ff.wait()==0
 b.close()
print(dest,dest.stat().st_size)
