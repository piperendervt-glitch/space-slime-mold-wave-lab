"""Set the two editions to their own speech lengths. No web access."""
from pathlib import Path
import sys, json, math, subprocess as sp, textwrap, re
import numpy as np, soundfile as sf
from scipy.signal import resample_poly, butter, sosfilt
from scipy.ndimage import gaussian_filter1d
here=Path(__file__).resolve().parent
work=here.parents[4]/'verify-sun097'/'body106-film'
script=json.loads((here/'narration.json').read_text(encoding='utf8'))
sr=48000
fps=30
unit=sr//fps
titles=[
('光で姿勢を戻す身体','A sail that steadies itself'),('月を回る目標点','The moving target'),
('反射鱗と受光網','A look inside'),('光圧の作用点','Where sunlight pushes'),('固定と熱応答','Fixed versus shifting'),
('40周後の外乱','An unexpected push'),('姿勢が戻るまで','Settling time'),('月影を使った配光','Timing the eclipse'),
('配光を再生したら','Replaying the commands'),('32条件での検証','32 further tests'),('軌道用の熱記憶','Thermal memory'),
('復元できない条件','Where it fails'),('次の実験','The next experiment')]
def edition(lang):return 'LUNA60-Body106-'+lang.upper()
def track(lang):
    clips=[]
    for a in script:
        x,fs=sf.read(work/lang/(a['id']+'.wav'),dtype='float32')
        assert x.ndim==1 and len(x)>fs
        x=resample_poly(x,sr//math.gcd(fs,sr),fs//math.gcd(fs,sr))
        x=sosfilt(butter(2,72,fs=sr,btype='highpass',output='sos'),x)
        mid=np.where(np.abs(x)>.003)[0]
        x=x[max(0,mid[0]-2200):mid[-1]+5000]
        rms=np.mean(x*x)**.5
        x=.74*np.tanh(x*(.115/rms)/.74)
        x[:160]*=np.linspace(0,1,160)
        x[-350:]*=np.linspace(1,0,350)
        clips.append(x.astype('float32'))
    start=0
    shots=[];lines=[];sounds=[]
    for j in range(len(titles)):
        pair=script[2*j:2*j+2]
        cursor=start+(40 if j==0 else 17)
        for k,item in enumerate(pair):
            x=clips[2*j+k];n=math.ceil(len(x)/unit)
            if k==1:second=cursor
            lines.append([cursor,cursor+n,item[lang]])
            sounds.append((cursor*unit,x))
            cursor+=n+12
        end=cursor+(55 if j==len(titles)-1 else 12)
        shots.append(dict(key=pair[0]['id'],start=start,n=end-start,second=second-start,title=titles[j][int(lang=='en')]))
        start=end
    return shots,lines,sounds,start
def write_text(lang,shots,lines):
    def stamp(q):
        m,s=divmod(round(q*1000/fps),60000)
        return f'00:{m:02}:{s//1000:02},{s%1000:03}'
    def wrap(s):
        if lang=='en':
            if len(s)<=42:return s
            splits=[i for i,c in enumerate(s) if c==' ' and i<=44 and len(s)-i<=45]
            if not splits:return '\n'.join(textwrap.wrap(s,42,break_long_words=False))
            i=min(splits,key=lambda i:abs(len(s)/2-i)-(6 if s[i-1] in ',.?' else 0))
            return s[:i]+'\n'+s[i+1:]
        if len(s)<=22:return s
        p=[q.end() for q in re.finditer('[。、がはもをで]',s)]
        if not p:return s
        i=min(p,key=lambda q:abs(q-len(s)/2)-(3 if s[q-1] in '。、' else 0))
        return s[:i]+'\n'+s[i:]
    blocks=[]
    for start,end,text in lines:
        if lang=='en':
            text=text.replace('one degree tilt','one-degree tilt').replace('one degree twist','one-degree twist').replace('ten gram body','ten-gram body').replace('thirty two','thirty-two').replace('thirty eight','thirty-eight')
        short=re.split(r'(?<=[.?]) (?=[A-Z])|(?<=。)(?=.)',text) if len(text)>(36 if lang=='ja' else 78) else [text]
        if lang=='en' and text.startswith('A separate thermal memory'):
            short=['A separate thermal memory stores a signal','for steering along the orbit. Did it help?']
        if lang=='en' and text.startswith('With fresh observations'):
            short=['With fresh observations, the largest speed error','over the final ten orbits is about forty millimeters per second.']
        if lang=='en' and len(short)==1 and len(text)>84:
            cuts=[m.end() for m in re.finditer(', | and | is | by | the ',text)]
            if cuts:
                pos=min(cuts,key=lambda x:abs(x-len(text)/2)-(11 if text[x-2]==',' else 0))
                if ' the '==text[pos-5:pos]:pos-=4
                short=[text[:pos],text[pos:]]
        n=sum(len(s) for s in short);i=0
        for s in short:
            if not s.strip():continue
            a=start+round((end-start)*i/n)
            i+=len(s);b=start+round((end-start)*i/n)
            blocks.append(f'{len(blocks)+1}\n{stamp(a)} --> {stamp(b)}\n{wrap(s.strip())}\n')
    (here/(edition(lang)+'.srt')).write_text('\n'.join(blocks)+'\n',encoding='utf8')
    (work/(lang+'.json')).write_text(json.dumps(shots,ensure_ascii=False,indent=1),encoding='utf8')
    chapters=';FFMETADATA1\n'+''.join('[CHAPTER]\nTIMEBASE=1/30\nSTART={start}\nEND={end}\ntitle={title}\n'.format(**s,end=s['start']+s['n']) for s in shots)
    (work/(lang+'.ffmeta')).write_text(chapters,encoding='utf8')
def mix(lang):
    shots,lines,sounds,frames=track(lang)
    write_text(lang,shots,lines)
    for a in shots:print(lang,a['key'],round(a['start']/fps,2),round(a['n']/fps,2),round(a['second']/a['n'],2))
    length=frames*unit
    speech=np.zeros(length,np.float32)
    for i,x in sounds:speech[i:i+len(x)]=x
    music,fs=sf.read(next((work.parent/'orbit-film-en').glob('music-*.wav')),dtype='float32')
    assert fs==sr and len(music)>121*sr and music.ndim==2
    bed=np.zeros((length,2),np.float32)
    if length<len(music):bed[:]=music[:length]
    else:
        n=len(music)
        cross=sr*10
        end=(length+cross)//2
        assert end<=n
        bed[:end]=music[:end]
        fade=np.linspace(0,np.pi/2,cross)[:,None]
        bed[end-cross:end]*=np.cos(fade)
        last=music[-(length-end+cross):].copy()
        last[:cross]*=np.sin(fade)
        bed[end-cross:]+=last
    def env(x,seconds):
        y=x[:len(x)//480*480].reshape(len(x)//480,-1)
        return np.sqrt(gaussian_filter1d(np.mean(y*y,axis=1),seconds*100)+1e-10)
    # Let the score rise during the opening and the gaps in the voiceover.
    gain=np.clip(.027/env(bed,1.7),.038,1.6)*(1-.51*np.clip(env(speech,.24)/.065,0,1))
    bed*=np.interp(np.arange(length)/480,np.arange(len(gain)),gain)[:,None]
    bed[:sr]*=np.linspace(0,1,sr)[:,None];bed[-3*sr:]*=np.linspace(1,0,3*sr)[:,None]
    # Subtle signal at the impulse, followed by a high interval on settling.
    for q,f,duration,level in [(5,154,.76,.043),(6,523,.89,.016),(6,784,1.4,.010)]:
        e=shots[q];j=round((e['start']+(.44 if q==5 else .76)*e['n'])*unit)
        t=np.arange(round(duration*sr))/sr
        tone=np.sin(2*np.pi*f*t)*np.exp(-t*5)*(1-np.exp(-t*60))
        bed[j:j+len(tone)]+=level*tone[:,None]
    result=speech[:,None]+bed
    result*=min(1.17,.87/np.max(np.abs(result)))
    out=work/(lang+'-mix.wav')
    sf.write(out,result,sr,'PCM_24')
    rpt=sp.run(['ffmpeg','-hide_banner','-nostdin','-i',str(out),'-af','loudnorm=I=-16:TP=-1.8:LRA=9:print_format=json','-f','null','-'],check=True,capture_output=True).stderr.decode('utf8','replace')
    v=json.loads(rpt[rpt.rfind('{'):rpt.rfind('}')+1])
    af='loudnorm=I=-16:TP=-1.8:LRA=9:measured_I={input_i}:measured_LRA={input_lra}:measured_TP={input_tp}:measured_thresh={input_thresh}:offset={target_offset}:linear=true'.format(**v)
    sp.run(['ffmpeg','-y','-nostdin','-v','error','-i',str(out),'-af',af,'-ar','48000','-c:a','aac','-b:a','192k',str(work/(lang+'.m4a'))],check=True)
    print(lang,'frames',frames,'time',frames/fps,'premix',v['input_i'],v['input_tp'])
if __name__=='__main__':
    for lang in sys.argv[1:] or ['ja','en']:mix(lang)
