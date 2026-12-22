"""Capture the deterministic app replay at phone size. Encode the chapters and one combined MP4."""
from qa import *
import subprocess as sp
def run():
 target=home/'video';target.mkdir(exist_ok=True)
 shots=[[(0,'flat',2.5),(0,'ramp',2.5),(0,'trained',4),(0,'trained',3,'section'),(0,'mirror',2.5),(0,'trained',3.5,'free')],
 [(1,'sectors',4),(1,'x',3),(1,'1500',4)],[(2,'1',6)],[(3,'memory',6)],[(4,'optical',5),(4,'thermal',4)],[(5,'thermal',4)],[(6,'champion',5)],[(7,'bonded',5)],[(8,'slots',4)],[(9,'Moon',4)],[(10,'spot',4)]]
 fps=20
 with sync_playwright() as pw:
  b=browser(pw);p,errors=load(b,390,844,2)
  p.click('#alPlay');p.evaluate("document.getElementById('alPlay').textContent='Ⅱ'");p.add_style_tag(content='*{transition:none!important}')
  for n,chapter in enumerate(shots):
   if len(sys.argv)>1 and str(n+1) not in sys.argv[1:]:continue
   dest=target/('E%02d.mp4'%(n+1));print('chapter',n+1,flush=True)
   cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate',str(fps),'-i','-','-an','-c:v','libx264','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-profile:v','high','-level','4.1','-movflags','+faststart','-tag:v','avc1',str(dest)]
   en=sp.Popen(cmd,stdin=sp.PIPE)
   for m,key,seconds,*flags in chapter:
    p.evaluate('([m,k])=>lab.show(m,k)',[m,key])
    if 'section' in flags:p.click('#alSection')
    if 'free' in flags:p.click('#alActions [data-value="t"]')
    count=int(fps*seconds)
    for i in range(count):
     q=i/(count-1)
     p.evaluate('v=>lab.seek(...v)',[q,4.525*i/fps,0 if 'section' in flags else .18+.42*q])
     frame=p.screenshot(type='jpeg',quality=94,timeout=25000);en.stdin.write(frame)
     if i==count//2:(home.parent/f'film{n+1}.jpg').write_bytes(frame)
   en.stdin.close();assert en.wait()==0 and not errors,errors
  b.close()
 files=sorted(target.glob('E??.mp4'))
 if len(files)==len(shots):
  (target/'chapters.txt').write_text(''.join("file '"+x.name+"'\n" for x in files))
  sp.run(['ffmpeg','-loglevel','error','-y','-f','concat','-safe','0','-i',str(target/'chapters.txt'),'-c','copy','-movflags','+faststart',str(home/'LUNA60-AL-iPhone.mp4')],check=True)
if __name__=='__main__':run()
