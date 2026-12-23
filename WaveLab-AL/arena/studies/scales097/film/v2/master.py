"""Render the edit in two independently reproducible reels with a cut between them."""
import cut
from cut import shots,order,NAME,TMP,HOME,total
from sequence import *
import cv2,subprocess as sp
def shot(r,key,t,u,sec):
    s.ui=r.ui
    if key=='pass':s.shot(r,13,t,u,sec)
    elif key=='v7':optical.heat(r,t,u,sec)
    elif key.startswith('v'):
        s.shot(r,int(key[1:]),t,u,sec)
        if key=='v9':
            txt((1172,211),'No push',33,D,'r','rm')
            txt((1573,679),'Fixed at 52 / 48 from launch',29,G,'r','mm',pop(u,.15))
        if key=='v10':txt((107,976),'No push    /    Both also pass the velocity test',29,D,'r')
    elif key=='n2':s.shot(r,2,t,u,sec)
    elif key=='n6':
        s.shot(r,6,t,u,sec)
        txt((682,787),'Hand-set weights',30,D,'r','mm',pop(u,.36))
    elif key=='n7':optical.split(r,t,u,sec)
    elif key=='n18':
        s.shot(r,11,t,u,sec)
        txt((1130,226),'No push',34,D,'r')
    elif key=='n19':
        s.shot(r,12,t,u,sec)
        txt((105,777),'Ideal sensors   /   Hand-set weights',34,D,'r',alpha=pop(u,.1,.18))
    elif key in first:first[key](r,t,u,sec)
    else:
        from challenge import follow
        follow(r,key,t,u,sec)
first={'n1':intro,'n3':timing,'n4':boundary,'n5':clockface,'n8':rules,'n9':pivot}
part={'a':order[:order.index('n9')],'b':order[order.index('n9'):]}
def check(keys,poses,suffix):
    r=Render()
    nx=3;w,h=560,315
    sheet=Image.new('RGB',(nx*w,math.ceil(len(keys)*len(poses)/nx)*h))
    j=0
    for key in keys:
        a=shots[key]
        for u in poses:
            sec=(a['start']+round(u*(a['count']-1)))/FPS
            shot(r,key,sec,u,a['sec'])
            pic=Image.frombytes('RGBA',(W,H),r.read()).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGB')
            pic=pic.resize((w,h),Image.Resampling.LANCZOS)
            ImageDraw.Draw(pic).text((w-70,5),key+' '+str(u),font=font(14,'m'),fill='white',stroke_width=2,stroke_fill='black')
            sheet.paste(pic,(j%nx*w,j//nx*h));j+=1
    r.close();sheet.save(TMP/(suffix+'.jpg'),quality=94)
def render(reel):
    r=Render()
    keys=part[reel]
    cmd=['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','1920x1080',
         '-r',str(FPS),'-i','pipe:0','-vf','vflip,scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
         '-an','-c:v','h264_nvenc','-preset','p6','-tune','hq','-rc','vbr','-cq','17','-b:v','9M','-maxrate','18M','-bufsize','30M',
         '-g','60','-bf','3','-profile:v','high','-level:v','4.1','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',str(TMP/(reel+'.mp4'))]
    enc=sp.Popen(cmd,stdin=sp.PIPE)
    prev=None;beg=time.time()
    cv2.setNumThreads(2)
    try:
        for key in keys:
            a=shots[key];num=a['count']
            fadein=12 if key in 'n2 v3 n3 n4 v5 n5 n7 v7 pass n8 v9 v10 n10 n12 n14 n21 n22 n15 n16 n17 n18 n19'.split() else 0
            print('Shot',key,'frames',num,'elapsed %.2f s'%(time.time()-beg),flush=True)
            for j in range(num):
                f=a['start']+j;u=j/(num-1)
                shot(r,key,f/FPS,u,a['sec'])
                data=r.read(smooth(f/28)*smooth((total-f-1)/54))
                if j<fadein and prev is not None:
                    alpha=smooth((j+1)/fadein)
                    data=cv2.addWeighted(prev,1-alpha,np.frombuffer(data,dtype=np.uint8),alpha,0.)
                enc.stdin.write(data)
                if j==num-1:prev=np.frombuffer(data,dtype=np.uint8)
                if j%50==0:glfw.poll_events()
    finally:
        enc.stdin.close();code=enc.wait();r.close()
    if code:raise RuntimeError(code)
    print('Render seconds',time.time()-beg)
if __name__=='__main__':
    args=sys.argv[1:]
    if args and args[0]=='check':check(part.get(args[1],args[1].split(',')),[float(q) for q in args[3:]] or [.81],args[2])
    else:
        for key in args or ['a','b']:render(key)
