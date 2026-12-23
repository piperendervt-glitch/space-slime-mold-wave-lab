"""Render the 123-second English master using shot narration timings and prior orbit trials."""
from scenes import *
import os,subprocess as sp,cv2
SHOTS=[1,2,3,4,5,6,7,8,13,9,10,11,12]
LENGTHS=[8.0,10.8,7.8,8.1,11.6,11.4,9.0,9.8,6.3,11.6,8.5,8.5,11.6]
STARTS=np.round(np.cumsum([0]+LENGTHS)*FPS).astype(int)
LEAD={1:1.59,2:.72,3:.84,4:.65,5:.74,6:.65,7:.67,8:.54,9:.77,10:.65,11:.65,12:.82}
PACE=.88
TALK=json.loads((WORK/'voice'/'timings.json').read_text(encoding='utf-8'))
def words(n):
    if n==13:return []
    return [(LEAD[n]+s['start']/PACE)/LENGTHS[SHOTS.index(n)] for s in TALK[n-1]['sentences']]
def comp(start=0,stop=13,suffix='main'):
    r=Render()
    cmd=['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080',
         '-r',str(FPS),'-i','pipe:0','-vf','vflip,scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
         '-an','-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','16','-b:v','12M','-maxrate','28M','-bufsize','32M',
         '-g','60','-bf','3','-profile:v','high','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(WORK/(suffix+'.mp4'))]
    enc=sp.Popen(cmd,stdin=sp.PIPE)
    prev=None;beg=time.time()
    cv2.setNumThreads(2)
    try:
        for k in range(start,stop):
            n=SHOTS[k];num=STARTS[k+1]-STARTS[k]
            sec=words(n)
            fadein=12 if n in [2,3,5,7,13,9,10,12] else 0
            print('Rendering shot',n,'frames',num,'elapsed %.2f s'%(time.time()-beg),flush=True)
            for j in range(num):
                f=int(STARTS[k]+j);u=j/(num-1)
                shot(r,n,f/FPS,u,sec)
                data=r.read(smooth(f/29)*smooth((STARTS[-1]-f-1)/39))
                if j<fadein and prev is not None:
                    mix=smooth((j+1)/fadein)
                    data=cv2.addWeighted(prev,1-mix,np.frombuffer(data,dtype=np.uint8),mix,0.)
                enc.stdin.write(data)
                if j==num-1:prev=np.frombuffer(data,dtype=np.uint8)
                if j%50==0:glfw.poll_events()
    finally:
        enc.stdin.close();code=enc.wait();r.close()
    if code:raise RuntimeError(code)
    print('Render seconds',time.time()-beg)
if __name__=='__main__':comp()
