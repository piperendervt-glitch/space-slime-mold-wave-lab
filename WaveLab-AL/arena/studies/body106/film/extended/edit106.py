"""Offline film post-production. No network requests, API calls or speed changes.
Run with python edit106.py --lang ja (and --lang en). All spoken cues are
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
WORK=HERE.parents[5]/'verify-sun097'/'body106-extended'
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
    if len(STORY)<10:raise RuntimeError('This looks like a preview. Waiting for the entire script.')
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
    assert len(scenes)==len(STORY) and len(STORY)>10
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
    assert chapters[0][0]==0
    assert all((chapters[i+1][0] if i+1<len(chapters) else total)-chapter[0]>=10*FPS for i,chapter in enumerate(chapters))
    meta=';FFMETADATA1\n'
    lines=[]
    for i,(n,title) in enumerate(chapters):
        end=chapters[i+1][0] if i+1<len(chapters) else total
        meta+=f'[CHAPTER]\nTIMEBASE=1/30\nSTART={n}\nEND={end}\ntitle={title}\n'
        t=n//FPS
        lines.append(f'{t//60:02}:{t%60:02} {title}')
    write(WORK/(lang+'.ffmeta'),meta)
    times='\n'.join(lines)
    if lang=='ja':
        doc=f"""# タイトル案

太陽の光だけで姿勢を戻せる？ 月を回る小さな帆の実験｜宇宙モジホコリ 106

## 概要欄

月の上空100キロを回る、重さ10グラムの小さな帆。飛んでいる途中に少し押して、回転も加えたら、元の向きに戻れるでしょうか。さらに、2キロ後ろから同じ軌道を進んできた目標と、位置も速度も合わせられるでしょうか。

中央に並ぶ60枚の反射板と、前後のおもり、光を受ける網を3DCGで分解して見ていきます。光の力が働く場所を固定した場合や、外乱のない飛行で記録した光の配り方をそのまま繰り返した場合と比べます。

{times}

計算の条件と限界

網を重心から24 mm後ろに置き、熱の偏りに応じて光の力が働く位置がずれると仮定しました。判定するのは全80周のうち最後の10周です。この間ずっと、傾きが0.1°以内、軸の向きが変わる速さが毎秒0.0001°以内なら、姿勢が落ち着いたとみなします。軌道の判定では、同時刻の目標との位置の差が1 km以内、速度の差が毎秒50 mm以内であることを求めます。

外乱を変えた32件で姿勢の条件を満たしたのは32件、位置と速度の条件も満たしたのは30件でした。残る2件は速度の差が基準を超えました。網の受光中心を固定すると、姿勢の条件を満たしたのは0件でした。

これらは特定の条件で行った数値シミュレーションの結果です。実機の試験や、材料の性能を測定したものではありません。姿勢の判定に太陽方向を軸とする回転は含めていません。軌道の補正には理想的な時計と位置の推定を使っています。

LUNA 60 3D ／ Space Slime Mold
日本語ナレーション　ElevenLabsによる合成音声
月面テクスチャ　three.js examples ／ three.js authors
"""
    else:
        doc=f"""# Suggested title

Can Sunlight Steady a Tiny Sail in Lunar Orbit? | Space Slime Mold 106

## Description

Picture a ten-gram sail circling the Moon, a hundred kilometers above the surface. Give it a little push and a twist. Can it regain its bearings? Can it also match the position and velocity of a target that started two kilometers behind it on the same orbit?

Take the sail apart in 3D to see how sixty reflective scales, two balancing masses and a rear mesh work together. Then compare two changes to the experiment. What happens if the point where light pushes on the mesh stays fixed? What if the sail simply repeats the way it distributed light on an undisturbed flight?

{times}

How to read the results

The mesh sits 24 mm behind the center of mass. The model assumes that differences in stored heat can shift where sunlight pushes on the mesh. We score the last ten of eighty orbits. The tilt must stay within 0.1° and the pointing direction must change by no more than 0.0001° per second. We also compare the sail with the moving target at each moment. The limits are 1 km for position error and 50 mm per second for velocity error.

The sail met the pointing limits in all 32 simulated flights. It also met the position and velocity limits in 30. The other two exceeded the velocity limit. With the center of pressure on the mesh held fixed, none of the 32 flights met the pointing limits.

These are numerical predictions for specific test conditions. The materials and hardware remain untested. The pointing test excludes rotation about the direction of sunlight. Orbital correction assumes an ideal clock and an estimate of position.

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

def display_text(row,lang):return row[lang]

def linewrap(txt,lang):
    jp=lang=='ja'
    limit=22 if jp else 42
    if len(txt)<=limit:return txt
    if jp:
        for prefix,mark in JA_WRAP.items():
            if txt.startswith(prefix) and mark in txt:
                j=txt.index(mark)
                if max(j,len(txt)-j)<=limit:return txt[:j]+'\n'+txt[j:]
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
 3:'It has|And as|it has to/and velocity',
 5:'If they|they can/on the same',
 6:'Then we/one degree|Now we',
 7:'/across|Look for|a pair',
 8:'As their|That changes/in which',
 9:'Think of/and throwing|You can',
 10:'/of thirty|Send more/the hinges|and the balance',
 11:'Picture|Watch what|stretches/then pulls',
 16:'At the instant/points the right|it may|That carries',
 17:'A force/toward the|So how',
 18:'The gold|We’ll call/center of',
 19:'Suppose|And suppose|lets one side/more light',
 22:'the previous|as the sail|With the right/this can',
 23:'On the left|On the right/stores heat|but we lock/in the middle',
 24:'is the first/a tenth|But keep|It swings/and ends up',
 25:'After about/both the tilt|There’s a difference/between passing|and staying',
 26:'Just as|we add/to its forward|At the same',
 27:'As the sail/the push|After the disturbance|the farthest|is about/of a millimeter',
 28:'it takes/and forty|From then|the sail stays/both of',
 29:'But a gap/between|High above/how could',
 30:'the sail spends|Comparing/of shadow|with the expected/about the',
 31:'It can|and the moment/a reference|It gets',
 33:'get just|To find out|another copy/a different',
 34:'/on a flight|Then we/orbit by orbit|on a sail/the push',
 35:'/over the final|The sail/reached|The one',
 36:'stayed within/during|But two|and then/if their',
 37:'Stay within|and keep/below five|We check/and the turning',
 38:'and how strongly|Moving the mesh',
 39:'When we|from about/to thirty|neither|passed both/in any',
 40:'We varied|and the timing|We also',
 41:'/twenty-four|the body|Thirty also|When we|none of',
 42:'We had/five centimeters|In those/reached|and five',
 43:'We used|Heat stored/affects|A separate',
 44:'/the temperature|between those|The result?/thirty flights',
 45:'and the controller|So these|that the extra/for orbital',
 46:'It can|In a separate/we started|That same/still there',
 47:'and extended|The body|but the final|at about/centimeters|That’s over',
 48:'Across the/its center|by as much/zero point|We still/if a real',
 49:'Shine light/on either|Measure|and where',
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

JA_SPLITS={
 3:'傾いた体|もう一つは|目標の位置',
 5:'二人が同じ|一人が先に|二人の間',
 6:'さらに、|二つのずれ',
 19:'光が斜め|その差に|片側が',
 21:'今回選んだ|およそ18分で|もとの4割',
 24:'意外にも|ところが、',
 31:'影の境目|わかると|月面から',
 43:'このモデル|メッシュに残る',
 45:'今回の結果|熱の記憶まで',
}
JA_WRAP={
 '二人が同じ':'ところを', 'では、前後':'何のため', '実験では':'2キロ', '月面から':'仕組み',
 '熱は、':'しばらく', '月の裏を':'太陽の', 'もう一つ、はっきり':'させて',
 '外乱のあとに':'この点', '今回の結果':'軌道用に', '場所は、月面':'およそ', '体の向きと':'それぞれ',
}

def split_ja(txt):
    # Prefer complete sentences, then clauses, then common particle boundaries.
    @lru_cache(None)
    def seq(i):
        if i==len(txt):return (0,[])
        best=(1e9,[])
        for j in range(i+5,min(i+40,len(txt))+1):
            q=txt[i:j]
            if j<len(txt) and txt[j] in '。、？！れはへをがもとしのでばているらり':continue
            if j<len(txt) and txt[j] in '0123456789.メミキセパ周度秒件枚回' and q[-1] in '0123456789.':continue
            boundary=0 if q[-1] in '。？！' else 1 if q[-1]=='、' else 3 if q[-1] in 'がをでにとはから' else 6
            try:line=linewrap(q,'ja')
            except ValueError:continue
            cost=boundary+len(re.findall('[。？！]',q[:-1]))*3+(len(q)-21)**2/114
            tail,rest=seq(j)
            if cost+tail<best[0]:best=(cost+tail,[line]+rest)
        return best
    blocks=seq(0)[1]
    if not blocks:raise ValueError(txt)
    return blocks

def blocks(row,lang):
    text=display_text(row,lang)
    key=int(row['id'][1:])
    if lang=='en':return marked_en(key,text)
    if key not in JA_SPLITS:return split_ja(text)
    start=0;parts=[]
    for mark in JA_SPLITS[key].split('|'):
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
                else:
                    ideal=max(1.12,len(words[j].replace('\n',''))/8.6)
                    delta+=7*max(0.,ideal-duration)**2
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
    write(HERE/('LUNA60-Body106-Extended-'+lang.upper()+'.srt'),'\n\n'.join(cues)+'\n')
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
