"""Offline film post-production. No network requests, API calls or speed changes.
Run with python edit107.py --lang ja (and --lang en). All spoken cues are
pre-existing ElevenLabs MP3s. The existing 106 instrumental track is reused.
"""
from pathlib import Path
from functools import lru_cache
import json, math, argparse, re, subprocess, os, sys
import numpy as np
from scipy.signal import resample_poly, sosfilt, butter
from scipy.ndimage import maximum_filter1d, gaussian_filter1d
import soundfile as sf

HERE=Path(__file__).resolve().parent
WORK=HERE.parents[4]/'verify-sun097'/'mesh107-film'
BGM=WORK.parent/'orbit-film-en'/'music-123s-952d8e0ddcbc.wav'
SR,FPS=48000,30
STEP=SR//FPS
STORY=json.loads((HERE/'story.json').read_text(encoding='utf8'))

def write(path,s):
    temp=path.with_name(path.name+'.partial')
    temp.write_text(s,encoding='utf8')
    temp.replace(path)

def dump(path,obj):
    write(path,json.dumps(obj,ensure_ascii=False,indent=2)+'\n')

def tracks(lang):
    where=WORK/lang
    index=json.loads((where/'voice/index.json').read_text('utf8'))
    config=json.loads((where/'script.json').read_text('utf8'))
    missing=[q['id'] for q in STORY if q['id'] not in index]
    if missing:
        raise RuntimeError(f'{lang} index incomplete, waiting for {len(missing)} cues.')
    import hashlib
    for cue in STORY:
        key=cue['id']
        body=json.dumps(dict(text=cue.get(lang+'_read',cue[lang]),model_id=config['model'],language_code=lang),
                        separators=(',',':'),ensure_ascii=False)
        suffix=hashlib.sha256((config['narrator']+body).encode('utf8')).hexdigest()[:12]
        if index[key]!=f'voice/{key}-{suffix}.mp3':
            raise ValueError(f'Voice not aligned with updated script {lang}/{key}')
        yield cue,where/index[key]

def speech(path):
    a,fs=sf.read(path,dtype='float32')
    assert a.ndim==1 and np.isfinite(a).all() and fs==44100
    x=resample_poly(a,160,147)
    # Remove the sub-audible component; retain the full clip except for long
    # padding below -60 dBFS. Leave margins on both sides for fricatives.
    x=sosfilt(butter(2,52,btype='highpass',fs=SR,output='sos'),x).astype('float32')
    energy=np.sqrt((x[:len(x)//480*480].reshape(-1,480)**2).mean(1)+1e-14)
    active=np.flatnonzero(energy>.001)
    if len(active)<90:raise ValueError(f'Short or silent clip {path.name}')
    begin=480*max(0,active[0]-15)
    stop=min(len(x),480*(active[-1]+31))
    x=x[begin:stop]
    energy=energy[begin//480:stop//480]
    on=np.flatnonzero(energy>.0032)
    first=int(on[0])/100;last=(int(on[-1])+1)/100
    # Fades affect only quiet MP3 boundary padding, never audible consonants.
    l=min(int(first*SR),240)
    r=max(0,min(len(x)-round(last*SR),480))
    if l:x[:l]*=np.linspace(0,1,l)
    if r:x[-r:]*=np.linspace(1,0,r)
    # 48 kHz K-weighting, overlapping 400 ms blocks, gated per-cue matching.
    k=np.array([[1.53512485958697,-2.69169618940638,1.19839281085285,1,-1.69065929318241,.73248077421585],
                [1,-2,1,1,-1.99004745483398,.99007225036621]])
    z=sosfilt(k,x)
    chunks=SR//10
    mean=(z[:len(z)//chunks*chunks].reshape(-1,chunks)**2).mean(1)
    levels=np.convolve(mean,np.ones(4)/4,mode='valid')
    gate=max(1.17e-7,levels[levels>1.17e-7].mean()*.1)
    loud=-.691+10*np.log10(levels[levels>gate].mean())
    gain=float(np.clip(-19.2-loud,-6,8))
    x*=10**(gain/20)
    return x,first,last,energy,dict(seconds=round(len(a)/fs,3),lufs=round(float(loud),2),gainDb=round(gain,2),
                                 leading=round(first,3),trailing=round(len(x)/SR-last,3),peak=round(float(np.max(abs(x))),3))

def build(lang):
    scenes=[];clips=[];diagnostics=[];total=0
    for idx,(row,path) in enumerate(tracks(lang)):
        x,first,last,energy,meta=speech(path)
        before=1.10 if idx==0 else .71 if 'chapter' in row else .34
        after=2.35 if idx==len(STORY)-1 else .63 if 'chapter' in STORY[idx+1] else .39
        lead=max(2,round((before-first)*FPS))
        tail=max(3,round((after+last-len(x)/SR)*FPS))
        n=lead+math.ceil(len(x)/STEP)+tail
        offset=(total+lead)/FPS
        onset=round(offset+first,6)
        end=round(offset+last,6)
        scene=dict(row,start=total,n=n,onset=onset,end=end,
                   speechStart=round(onset*FPS),speechEnd=round(end*FPS))
        scenes.append(scene)
        clips.append(((total+lead)*STEP,x,energy,first,last))
        total+=n
        text=row[lang]
        units=len(text.split())*60 if lang=='en' else len(text)
        pace=round(units/(last-first),2)
        diagnostics.append(dict(id=row['id'],pace=pace,**meta))
    assert len(scenes)==46
    dump(WORK/(lang+'.json'),scenes)
    dump(WORK/(lang+'-levels.json'),diagnostics)
    print(lang,len(scenes),'shots',total,'frames',round(total/FPS,3),'seconds',flush=True)
    for d in diagnostics:
        if d['pace']<(92 if lang=='en' else 3.7) or d['pace']>(220 if lang=='en' else 8) or d['trailing']<.026:
            print('inspect',d)
    return scenes,clips,total

def ff(*args):
    return subprocess.run(['ffmpeg','-nostdin','-hide_banner','-y',*map(str,args)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE).stderr.decode('utf8','replace')

def measure(path):
    result=ff('-i',path,'-af','ebur128=peak=true:framelog=verbose','-f','null','-').split('Summary:')[-1]
    val=lambda key:float(re.search(r'\b'+key+r':\s+(-?[\d.]+)',result).group(1))
    return dict(integrated=val('I'),truePeak=val('Peak'),lra=val('LRA'))

def premix(length,clips):
    voice=np.zeros(length,np.float32)
    for i,x,*_ in clips:voice[i:i+len(x)]=x
    # Seamless joins of the existing instrumental, never recompose or retime.
    music,rate=sf.read(BGM,dtype='float32')
    assert rate==SR and music.shape==(123*SR,2)
    overlap=SR*9
    bed=np.zeros((length,2),np.float32)
    window=np.linspace(0,np.pi/2,overlap,dtype=np.float32)
    at=0
    while at<length:
        n=min(len(music),length-at)
        cut=music[:n].copy()
        if at:
            w=min(overlap,n)
            bed[at:at+w]*=np.cos(window[:w])[:,None]
            cut[:w]*=np.sin(window[:w])[:,None]
        bed[at:at+n]+=cut
        if at+n>=length:break
        at+=n-overlap
    def env(x,blur):
        y=x[:(length//480)*480].reshape(length//480,-1)
        return np.sqrt(gaussian_filter1d(np.mean(y*y,axis=1),blur)+1e-8)
    # Subtle instrumental under the voice, ~22 dB lower in active speech.
    duck=1.-.50*np.clip(env(voice,20)/.073,0,1)
    gain=np.clip(.0175/env(bed,110),.032,1.)*duck
    for i in range(0,length,SR*20):
        j=min(length,i+SR*20)
        bed[i:j]*=np.interp(np.arange(i,j)/480,np.arange(len(gain)),gain)[:,None].astype('float32')
    bed[:SR]*=np.linspace(0,1,SR)[:,None]
    bed[-SR*3:]*=np.linspace(1,0,SR*3)[:,None]
    bed+=voice[:,None]
    # A very occasional fast peak is reduced with a smooth lookahead gain.
    p=length//48
    hi=np.abs(bed[:p*48]).reshape(p,96).max(1)
    peak=maximum_filter1d(hi,21)
    limiter=gaussian_filter1d(np.minimum(1.,.713/(peak+1e-8)),3)
    for i in range(0,length,SR*20):
        j=min(length,i+SR*20)
        bed[i:j]*=np.interp(np.arange(i,j)/48,np.arange(p),limiter)[:,None].astype('float32')
    return bed

def mix(lang,clips,total):
    raw=WORK/(lang+'-mix.wav')
    out=WORK/(lang+'.m4a')
    result=premix(total*STEP,clips)
    sf.write(raw,result,SR,'PCM_24')
    del result
    stats=measure(raw)
    gain=min(-16.-stats['integrated'],-2.15-stats['truePeak'])
    for tries in range(3):
        ff('-v','error','-i',raw,'-af',f'volume={gain:.4f}dB','-ar','48000','-ac','2','-c:a','aac','-b:a','256k','-movflags','+faststart',out)
        m=measure(out)
        if m['truePeak']<=-1.6:break
        gain-=m['truePeak']+1.9
    print(lang,'AAC',m,'raw',stats,flush=True)
    assert m['truePeak']<=-1.5
    dump(WORK/(lang+'-mix.json'),dict(pre=stats,encoded=m,gain=round(gain,3)))

def description(lang,scenes,total):
    chapters=[(s['start'],s['chapter'][lang=='en']) for s in scenes if 'chapter' in s]
    meta=';FFMETADATA1\n'
    lines=[]
    for i,(n,title) in enumerate(chapters):
        end=chapters[i+1][0] if i+1<len(chapters) else total
        meta+=f'[CHAPTER]\nTIMEBASE=1/30\nSTART={n}\nEND={end}\ntitle={title}\n'
        t=n//FPS
        lines.append(f'{t//60:02}:{t%60:02} {title}')
    write(WORK/(lang+'.ffmeta'),meta)
    refs="""https://ntrs.nasa.gov/api/citations/19820006405/downloads/19820006405.pdf#page=32
https://ntrs.nasa.gov/api/citations/19690022318/downloads/19690022318.pdf#page=32"""
    times='\n'.join(lines)
    if lang=='ja':
        doc=f"""# タイトル案

光を記憶する帆は、月を回りながら姿勢を戻せるか？｜宇宙モジホコリ 107

## 概要欄

光の向きを反対にしても、帆が押される場所はすぐには反対側へ移りません。以前の光で温まった部分に、熱が残っているからです。この遅れは、帆の揺れを小さくするのに役立つでしょうか。

月の上空を飛ぶ小さな帆を、コンピューターの中に作りました。光を受ける二つの面、熱で曲がる薄い板、そして光を通す窓を、3DCGで一つずつ見ていきます。

{times}

計算の条件と限界

受光網の正面から1度傾けて光を当て続けると、網に働く光の力の中心は約0.25 mm動きました。別の月周回試験では、外乱を変えた64条件のうち、終盤に姿勢が安定したのは64件、位置と速度の条件も満たしたのは59件でした。姿勢の判定には太陽の方向を軸とする回転を含めていません。

さらに、開口の位置に±1 µm、吸収板の動きに±5%のばらつきを加えました。姿勢が安定した件数は、左右の熱の通り道を切った場合は64件中28件、つないだ場合は64件中63件でした。

映像はシミュレーションと模式図です。軌道補正には理想的な時計と位置の推定を併用しました。材料や実機の性能は未検証です。飛行中の自己学習は実装していません。

参考資料　スリット式太陽センサーと二層材の曲がり方
{refs}

LUNA 60 3D ／ Space Slime Mold
日本語ナレーション　ElevenLabsによる合成音声
月面テクスチャ　three.js examples ／ three.js authors
"""
    else:
        doc=f"""# Suggested title

Can a Sail Remember Sunlight and Steady Itself in Lunar Orbit? | Space Slime Mold 107

## Description

Switch the direction of light and the bright side of this sail changes instantly. The warm side takes longer to change. Could that delay help a tiny sail stop rocking in lunar orbit?

Follow the light through a small opening to two patches that warm up, bend a pair of thin strips and move a shutter. Then watch what happens when we give the simulated sail a push and a twist.

{times}

What the numbers mean

In a test of the mesh alone, holding the light at one degree shifted the mesh’s center of pressure by about 0.25 mm. In a separate set of 64 simulated flights with different disturbances, the sail settled in all 64 and also met the position and velocity limits in 59. The pointing test excludes rotation about the direction of sunlight.

We also simulated small manufacturing errors. With opening offsets up to one micrometer and variation in blade response up to five percent, the sail settled in 28 of 64 trials with the heat bridges disconnected and in 63 of 64 with them connected.

The video shows computer simulations and 3D illustrations. Orbital correction still uses an ideal clock and a position estimate. The materials and hardware have yet to be tested. The sail does not learn during flight.

Background reading on slit sun sensors and the bending of two bonded layers
{refs}

LUNA 60 3D / Space Slime Mold
English narration generated with ElevenLabs
Moon texture from the three.js examples, credited to the three.js authors.
"""
    write(HERE/('YouTube-'+lang.upper()+'.md'),doc)

def transcribe(lang):
    """Optional diagnostic. The text on screen comes only from story.json."""
    os.environ['HF_HUB_OFFLINE']='1'
    from transformers import WhisperProcessor,WhisperForConditionalGeneration
    import torch,difflib
    torch.set_num_threads(3)
    root=Path.home()/'.cache/huggingface/hub/models--openai--whisper-large-v3-turbo/snapshots'
    model_path=next(q for q in root.iterdir() if (q/'model.safetensors').is_file())
    pr=WhisperProcessor.from_pretrained(str(model_path),local_files_only=True)
    model=WhisperForConditionalGeneration.from_pretrained(str(model_path),local_files_only=True,dtype=torch.float16).to('cuda').eval()
    all_clips=list(tracks(lang)); report=[]
    def simplify(txt):
        return re.sub(r'\W+','',txt.casefold())
    with torch.no_grad():
        for i in range(0,len(all_clips),6):
            segment=all_clips[i:i+6]
            xs=[resample_poly(sf.read(path,dtype='float32')[0],160,441) for row,path in segment]
            batch=pr(xs,sampling_rate=16000,return_tensors='pt',return_attention_mask=True)
            pred=model.generate(input_features=batch.input_features.to('cuda',torch.float16),attention_mask=batch.attention_mask.to('cuda'),
                             language=lang,task='transcribe',max_new_tokens=190,return_timestamps=False,disable_compile=True)
            texts=pr.batch_decode(pred,skip_special_tokens=True)
            for (cue,path),txt in zip(segment,texts):
                source=cue[lang]
                score=difflib.SequenceMatcher(None,simplify(source),simplify(txt)).ratio()
                report.append(dict(id=cue['id'],source=source,heard=txt,score=round(score,3)))
            dump(WORK/(lang+'-asr.json'), report)
            print(lang,'checked',len(report),flush=True)

def display_text(row,lang):
    # Use the same units the narrator actually speaks.
    q=row[lang]
    if lang=='ja':
        q=q.replace('0.065ミリ','65マイクロメートル').replace('0.086ミリ','86マイクロメートル')
    return q

JA_SPLITS="""何かの拍子に|帆そのものが
これから見るのは|そのまわりを
生き物のように|その仕組みを
答えは光です|光は、物に
ちょうつがいの|ところが
右側で|左側で
中央には|その後ろ
それぞれに|まず、
その下には
ここで光を|すると、
左側に43|光の向きの違いが
もう一方より|次は、
片方が|二つは
2本の|光が通り
黒い板に|向かい側
画面の点|これを、
黒い板が動く|一方、
同時に光の|網そのものを
ここからは|3時間の
ここで、|明るい側は|ところが
点が中央|計算上は
温度として|どれだけ長く
熱い側から|道の太さ
光の入り方と|こうして、
今回は、|飛行中に
光が1度|そして、
ブランコ|同じ強さで|揺れを大きく
そこに受光中心|行き過ぎた
1周は|出発するときに
小さな乱れを|画面では
乱れを受けた|その後は
決めておいた|外乱の後に|最大で
オレンジ|最後の
最後の10周|目標からの
姿勢は、|位置と速度
問題は速度|目標との
実際に作る|ぴったり同じ|そこで、
左右の熱の|姿勢が安定
すると、
熱が隣に|ただし、
先ほどの|終盤の速度
この網には|最初から
月の影に|正確な時計|この計算の
光の向きを
明るさが|板がしばらく|実物で
宇宙モジホコリ|こうした""".splitlines()
assert len(JA_SPLITS)==46

def linewrap(txt,lang):
    jp=lang=='ja'
    limit=22 if jp else 42
    if len(txt)<=limit:return txt
    cuts=[]
    for j in range(max(1,len(txt)-limit),min(limit+1,len(txt))):
        pre,post=txt[:j],txt[j:]
        if jp:
            if post[0] in '、。とをがへのはもにでやくんりしう' or (pre[-1] in '0123456789.' and post[0] in '0123456789.センキパミマ度周倍'):continue
            penalty=0 if pre[-1] in '。、' else 2 if pre[-1] in 'のとはがをにやでへも' else 7
        else:
            if post[0]!=' ':continue
            penalty=0 if pre[-1] in ',.?!' else 4 if pre.split()[-1].lower() in ('the','a','an','for','by','of','to','is','our','this','one','that','about') else 1.5
        cost=penalty+abs(len(pre)-len(post))*.15
        cuts.append((cost,pre.strip()+'\n'+post.strip()))
    if not cuts:raise ValueError((lang,txt))
    return min(cuts)[1]

def split_en(txt):
    words=txt.split()
    @lru_cache(None)
    def recurse(i):
        if i==len(words):return 0,[]
        best=(1e9,[])
        for j in range(i+1,len(words)+1):
            sub=' '.join(words[i:j])
            if len(sub)>78:break
            if len(sub)<12 and j<len(words):continue
            try:lines=linewrap(sub,'en')
            except ValueError:continue
            here=(len(sub)-53)**2/1300+3*max(0,(19-len(sub))/13)
            if j<len(words):
                if sub[-1] in '.?!':pass
                elif sub[-1]==',':here+=.5
                elif words[j].lower() in ('and','or','can','with','through','the','that','to','in','as','when','by','for','from','at','which','is','it','of','while','how','if','on','an','than','but','about','a','then','our','its','after','over'):here+=1.2
                else:here+=2.6
                if words[j-1].lower() in ('a','the','an','and','about','by','their','more','that','as','in','a','of','its','every','your','our','to','this','is','for','one','two'):here+=3
            here+=sum(q[-1] in '.!?' for q in words[i:j-1])*.66
            tail,more=recurse(j)
            if here+tail<best[0]:best=here+tail,[lines]+more
        return best
    return recurse(0)[1]

# Editorial cue boundaries. A vertical bar starts another timed caption,
# a slash forces a specific line break inside the caption.
EN_SPLITS={
 1:'If something|could the sail/which way',
 2:'The Moon,/and the experimental|are all part',
 3:'We’re exploring|Could the structure/sense changes|and respond',
 4:'/there’s no breeze|So what|When a surface|it receives/in the direction',
 8:'Each one/to the direction|Let’s zoom',
 11:'|and the left|A small change/has become',
 12:'and the brighter|about seventeen/warmer than|Now we need/that difference',
 13:'One expands/than the other|Bond them|and the longer/to take|The strip bends',
 14:'A linkage/in how far|It slides/across part|that would otherwise',
 15:'/through the window|gives the sail|Light absorbed|As one window/the window',
 17:'the blade/about sixty-five|That’s less|The center of pressure/shifts by',
 19:'/to the other|Let’s isolate/a three-hour',
 20:'We switch/plus one|The brighter|But watch/It’s still',
 21:'/a moment ago|In our calculation,/nine minutes|after the switch/for the dot',
 22:'The effect/in the temperatures|How long/how much|and how quickly',
 23:'/with a narrow|Heat flows/to the cooler|Changing the bridge’s|how strongly/influence each other',
 24:'/give us eight|The incoming/and the heat|determine what|That’s a simple/carried out',
 25:'We tested|combinations of heat/and heat|Those settings|The sail doesn’t',
 26:'For a one-degree|we wanted/of about a quarter|with a gradual/that builds',
 27:'A push at/can make|A push against/can slow|Timing matters',
 28:'/already tends|the tilted body|As the center/responds with|it can help/from swinging',
 29:'/around the Moon|Each lap|We start/from the target|with the body',
 30:'/its fortieth|we give it/along its path|and a tiny|We’ve magnified/fifteen times',
 31:'/how far|to either side/of the direction|After the disturbance,/the sail swings|Over time',
 32:'/about four|for both/and the rate|to stay within|After the disturbance,/the center|moves at most/about eighty-six',
 34:'/and being|are two different|Over the final|we also check/from its moving|and how closely',
 35:'/of the disturbances|across sixty-four|The sail settled|In fifty-nine/it also passed',
 36:'the one-kilometer/during the final|The problem|At times,/more than',
 38:'/vary by|With the thermal/between the two|only twenty-eight/of the sixty-four',
 39:'This time,/of the sixty-four',
 40:'even when|Sharing heat|But share|and the sail/to a real tilt',
 41:'When we extended/to a hundred|the sail still|But the velocity/in the final|was now',
 42:'Spin the sail/the direction|and the mesh|In a separate|the sail also/from a starting',
 43:'/the model still|including when/and leaves|It assumes/and a way',
 45:'Will the blade/on the old|even after|That prediction/waiting for',
 46:'Hold a trace|Then use|Our goal for|is to bring/physical responses|in a body',
}

def marked_en(key,text):
    if key not in EN_SPLITS:return split_en(text)
    limits=[0];soft=[]
    for segment in EN_SPLITS[key].split('|'):
        hint,_,secondary=segment.partition('/')
        if hint:
            j=text.index(hint,limits[-1]+1)
            limits.append(j)
        if secondary:soft.append(text.index(secondary,limits[-1]+1))
    out=[]
    for a,b in zip(limits,limits[1:]+[len(text)]):
        q=text[a:b].strip()
        mark=next((i for i in soft if a<i<b),None)
        if mark:
            line=text[a:mark].strip()+'\n'+text[mark:b].strip()
            if any(len(l)>42 for l in line.splitlines()):line=linewrap(q,'en')
        else:line=linewrap(q,'en')
        out.append(line)
    return out

def blocks(row,lang):
    text=display_text(row,lang)
    if lang=='en':return marked_en(int(row['id'][1:]),text)
    start=0;parts=[]
    for mark in JA_SPLITS[int(row['id'][1:])-1].split('|'):
        cut=text.index(mark,start+1)
        parts.append(text[start:cut])
        start=cut
    parts.append(text[start:])
    return [linewrap(p,lang) for p in parts]

def sync(words,levels,first,last,lang):
    # Match caption boundaries to breaks in the recorded phrase, with a
    # duration-aware prior to avoid clustering at any one long pause.
    def cost(q):
        s=q.replace('\n',' ')
        if lang=='ja':
            s=s.replace('マイクロメートル','まいくろめーとる').replace('パーセント','ぱーせんと')
            return sum(1.8 if '\u4e00'<=x<='\u9faf' else 1.7 if x.isdigit() else .75 if x in '、。' else .87 for x in s)
        return sum(.48+.155*len(x)+.4*(x[-1] in '.?!')+.15*(x[-1]==',') for x in s.split())
    weights=np.array([cost(x) for x in words])
    sizes=np.diff(np.r_[0,np.cumsum(weights)/weights.sum()])*(last-first)
    expected=first+np.cumsum(sizes)
    # Short breaks receive less weight than actual sentence gaps.
    silence=np.r_[False,levels<.0045,False]
    breaks=np.flatnonzero(silence[:-1]!=silence[1:]).reshape(-1,2)
    options=[((a*.42+b*.58)/100,(b-a)/100) for a,b in breaks if b-a>=5]
    previous=[(first,0,[first])]
    for j,x in enumerate(expected):
        final=j==len(expected)-1
        boundary=words[j][-1] in '。.!?'
        cand=[(last,0.)] if final else [(u,w) for u,w in options if abs(u-x)<1.85]+[(x,0.)]
        current=[]
        for u,w in cand:
            score=(u-x)**2*.82
            if not final:score-=min(w,.56)*(4.8 if boundary else 2.2)+(w>0)*.13
            best=(1e10,[])
            for old,acc,pts in previous:
                duration=u-old
                if duration<.80:continue
                delta=(duration-sizes[j])**2*.63
                if lang=='en':
                    ideal=max(1.15,len(words[j])/19.8)
                    delta+=15*max(0.,ideal-duration)**2
                if score+acc+delta<best[0]:best=score+acc+delta,pts+[u]
            if best[1]:current.append((u,*best))
        previous=current
    if not previous:raise ValueError(words)
    result=previous[0][2]
    result[0]=max(0,result[0]-.07)
    result[-1]+=.12
    return result

def captions(lang,scenes,clips):
    def stamp(ms):
        h,t=divmod(ms,3600000)
        m,t=divmod(t,60000)
        return f'{h:02}:{m:02}:{t//1000:02},{t%1000:03}'
    cues=[];previous=0
    for scene,(_,_,energy,first,last) in zip(scenes,clips):
        lines=blocks(scene,lang)
        assert re.sub(r'\s+','',''.join(lines))==re.sub(r'\s+','',display_text(scene,lang))
        splits=sync(lines,energy,first,last,lang)
        for j,text in enumerate(lines):
            start=round(1000*(scene['onset']-first+splits[j]))
            end=round(1000*(scene['onset']-first+splits[j+1]))
            assert start>=previous and end>start and len(text.splitlines())<=2
            previous=end
            cues.append(f'{len(cues)+1}\n{stamp(start)} --> {stamp(end)}\n{text}')
    write(HERE/('LUNA60-Mesh107-'+lang.upper()+'.srt'),'\n\n'.join(cues)+'\n')
    print(lang,len(cues),'captions')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lang',required=True,choices=['ja','en'])
    parser.add_argument('--stage',default='all',choices=['audio','captions','asr','all'])
    parser.add_argument('--wait',type=int,default=0)
    args=parser.parse_args()
    lang=args.lang
    import time
    deadline=time.monotonic()+args.wait
    while time.monotonic()<deadline:
        try:
            if len(list(tracks(lang)))==len(STORY):break
        except (FileNotFoundError,ValueError,RuntimeError):pass
        time.sleep(2)
    if args.stage=='asr':
        transcribe(lang)
        return
    if args.stage=='captions':
        scenes=json.loads((WORK/(lang+'.json')).read_text('utf8'))
        clips=[]
        for row,path in tracks(lang):
            x,first,last,energy,_=speech(path)
            clips.append((0,x,energy,first,last))
        captions(lang,scenes,clips)
        return
    scenes,clips,total=build(lang)
    description(lang,scenes,total)
    if args.stage=='all':captions(lang,scenes,clips)
    mix(lang,clips,total)

if __name__=='__main__':main()
