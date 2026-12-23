"""English voice edit, instrumental mix, caption cues. Never draws captions into frames."""
from movie import WORK,DIR,STARTS,SHOTS,PACE,LEAD,TALK,FPS
import numpy as np, re, subprocess as sp, soundfile as sf
from scipy.ndimage import gaussian_filter1d as blur
from pathlib import Path
import textwrap
SR=48000
duration=STARTS[-1]/FPS
total=round(duration*SR)
bed,sr=sf.read(next(WORK.glob('music-*.wav')),dtype='float32')
assert len(bed)==total and sr==SR
speech=np.zeros(total,dtype='float32')
cues=[]
base=DIR/'Space-Slime-Mold-EN.srt'
breaks={
 'Could':'into formation', "It's":'just five', 'It also':'on opposite',
 'A simple':'how to split', 'One layer':'bending each', 'With feedback':'within one',
 'Over the last':'neither sail','When we double':'both sails', 'The next challenge':'the light,'
}
def cue(a,b,st):
    # Break long clauses at word onsets from the local voice.
    st=st.replace('seventy-eight meters','78 meters').replace('of eighty orbits','of 80 orbits').replace('sixty-four movable','64 movable')
    if len(st)<=42:txt=st
    else:
        choices=[(abs(len(st)-2*i)-(9 if st[i-1] in ',.' else 0),i) for i,x in enumerate(st) if x==' ' and i<=42 and len(st)-i<=43]
        if not choices:raise ValueError(st)
        preferred={'Imagine an invisible':'dot circling the Moon.',"That's where we want":'our little sail to be.',
                   'In one test,':'two kilometers ahead', 'It times':'and leaves', 'It also notes':'the Sun and the Moon',
                   'bending each':'and tilting', 'neither sail':'78 meters', 'The next':'a body', 'the light,':'and steer'}
        i=min(choices)[1]
        for before,after in preferred.items():
            if st.startswith(before) and after in st:
                idx=st.index(after)-1
                if idx<=42 and len(st)-idx<=43: i=idx
        txt=st[:i]+'\n'+st[i+1:]
    assert len(txt.splitlines())<=2,txt
    cues.append([int(round(a*1000)),int(round(b*1000)),txt])
def clock(ms):
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
for i,clip in enumerate(TALK,1):
    start=STARTS[SHOTS.index(i)]/FPS+LEAD[i]
    path=WORK/'voice'/clip['file']
    x,s0=sf.read(path,dtype='float32')
    for j,se in enumerate(clip['sentences']):
        t=start+se['start']/PACE
        if i==8 and j==2:t=STARTS[SHOTS.index(13)]/FPS+.34
        a,b=round(se['start']*s0),round(se['end']*s0)
        cmd=['ffmpeg','-loglevel','error','-f','f32le','-ar',str(s0),'-ac','1','-i','pipe:0','-af',
             f'highpass=f=70,atempo={PACE},aresample=48000,acompressor=threshold=0.20:ratio=1.85:attack=9:release=90:makeup=1.27',
             '-f','f32le','pipe:1']
        audio=np.frombuffer(sp.check_output(cmd,input=np.pad(x[a:b],(0,round(.06*s0))).tobytes()),np.float32).copy()
        audio[:240]*=np.linspace(0,1,240);audio[-400:]*=np.linspace(1,0,400)
        w=round(t*SR);speech[w:w+len(audio)]+=audio
        end=t+len(audio)/SR
        st=se['text']
        phrase=next((v for k,v in breaks.items() if st.startswith(k)),None)
        if phrase:
            split=st.index(phrase)
            count=len(st[:split].strip().split())
            tokens=[q for q in se['tokens'] if re.search(r'[A-Za-z0-9]',q['word'])]
            point=t+(tokens[count]['start']-se['start'])/PACE
            cue(t-.034,point-.028,st[:split].strip())
            cue(point,end+.14,st[split:])
        else:cue(t-.034,end+.14,st)
for j,c in enumerate(cues):
    if j+1<len(cues):c[1]=min(c[1],cues[j+1][0]-30)
    assert c[1]>c[0] and c[1]<=duration*1000
base.write_text('\n\n'.join(f'{i+1}\n{clock(a)} --> {clock(b)}\n{z}' for i,(a,b,z) in enumerate(cues))+'\n',encoding='utf-8')
# Preserve the written score's dynamics while making room for speech.
def env(a,seconds):
    a=a.reshape(-1,480,1 if a.ndim==1 else 2)
    return np.sqrt(blur((a*a).mean(axis=(1,2)),sigma=100*seconds))
loud=20*np.log10(env(bed,1.8)+1e-6)
duck=np.clip(env(speech,.36)/.062,0,1)
duck=blur(duck,sigma=18)
gain=10**((np.clip(-31-loud,-16,11)-5.6*duck)/20)
bed*=np.interp(np.arange(total)/480,np.arange(len(gain)),gain)[:,None]
bed[:SR//3]*=np.linspace(0,1,SR//3)[:,None]
bed[-2*SR:]*=np.linspace(1,0,2*SR)[:,None]
out=bed+speech[:,None]
out*=min(.89/np.max(np.abs(out)),1.1)
print('Peak',np.max(abs(out)),'mix dB',20*np.log10(np.mean(out*out)**.5),'speech',20*np.log10(np.mean(speech*speech)**.5),'bed',20*np.log10(np.mean(bed*bed)**.5))
sf.write(WORK/'mix.wav',out,SR,'PCM_24')
