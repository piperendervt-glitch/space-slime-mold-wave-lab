"""Offline film post-production. No network requests, API calls or speed changes.
Run with python edit_feedback.py --lang ja (and --lang en). All spoken cues are
pre-existing ElevenLabs MP3s. The existing lunar orbit film instrumental track is reused.
"""
from pathlib import Path
from functools import lru_cache
import json, math, argparse, re, subprocess, os, sys
import numpy as np
from scipy.signal import resample_poly, sosfilt, butter
from scipy.ndimage import maximum_filter1d, gaussian_filter1d
import soundfile as sf

HERE=Path(__file__).resolve().parent
WORK=HERE.parents[6]/'verify-sun097'/'feedback-extended'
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

def tracks(lang,checked=True):
    where=WORK/lang
    if len(STORY)<10:raise RuntimeError('This looks like a preview. Waiting for the entire script.')
    index=json.loads((where/'voice/index.json').read_text('utf8')) if checked else {}
    config=json.loads((where/'script.json').read_text('utf8'))
    missing=[q['id'] for q in STORY if q['id'] not in index]
    if checked and missing:
        raise RuntimeError(f'{lang} index incomplete, waiting for {len(missing)} cues.')
    import hashlib
    for cue in STORY:
        key=cue['id']
        body=json.dumps(dict(text=cue.get(lang+'_read',cue[lang]),model_id=config['model'],language_code=lang),
                        separators=(',',':'),ensure_ascii=False)
        suffix=hashlib.sha256((config['narrator']+body).encode('utf8')).hexdigest()[:12]
        filename=f'voice/{key}-{suffix}.mp3'
        if checked and index[key]!=filename:
            raise ValueError(f'Voice not aligned with updated script {lang}/{key}')
        yield cue,where/filename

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

月の影を手がかりに軌道のずれを直せるか？｜宇宙モジホコリのフィードバック実験

## 概要欄

月の上空100キロを回る小さな帆を、飛行中にほんの少しだけ前に押します。帆には、いつ、どれだけ押されたかを知らせません。月の影に入る時刻や、光が戻ってくる時刻を頼りに、目標とのずれを小さくできるでしょうか。

同じ状態の帆を三つ用意して比べます。一つ目は、加速の直前に使っていた光の配分を保ちます。二つ目は、途中で押されなかった飛行の記録を再生します。三つ目は、月の影を出るたびに新しい観測から配分を決め直します。光の配り方が64枚の小さな鏡の傾きや帆の飛び方にどうつながるか、3DCGと計算記録でたどります。

{times}

結果の読み方

帆は目標と同じ軌道上で、目標の2 km前方か後方から出発します。40周後に進行方向へ毎秒1 mmだけ加速した例では、観測のたびに配分を更新すると、最後の10周の最大距離は前方からの出発で約105 m、後方からは約89 mでした。記録再生の約920 m、約922 mと比べると、大きく縮まりました。

ただし、合格には最後の10周を通して位置差1 km以内、速度差は毎秒50 mm以内に収まる必要があります。配分を更新した帆も、この2例では速度差の上限を一時的に超えました。最終時点ではどちらも上限内です。終了時だけを見ると何を見落とすかにも注目してください。

特定の条件で行った軌道面内の数値シミュレーションです。太陽を向いた姿勢、理想的な光センサー、同期した時計を仮定し、光の配分を決める規則は人が設定しました。実機での動作や、あらゆる外乱からの復帰は未確認です。

LUNA 60 3D ／ Space Slime Mold
日本語ナレーション　ElevenLabsによる合成音声
月面テクスチャ　three.js examples ／ three.js authors
"""
    else:
        doc=f"""# Suggested title

Can a Solar Sail Use the Moon’s Shadow to Correct Its Orbit? | Space Slime Mold

## Description

A tiny sail orbits 100 kilometers above the Moon. Halfway through its flight, we give it a slight push. The sail gets no warning and no report of how much its velocity changed. Can it use the timing of sunlight and shadow to get closer to a moving target?

We compare three copies of the sail. One keeps the light split it used just before the push. One replays settings recorded on a flight with no push. The third uses fresh observations to adjust the split each time sunlight returns. Follow the light through 64 tiny mirrors and see how their angles affect the flight.

{times}

How to read the results

The sail starts two kilometers ahead of the target or two kilometers behind it on the same orbit. In a pair of tests, we add one millimeter per second to its forward speed after 40 orbits. With fresh observations, the largest gaps over the final ten orbits are about 105 meters and 89 meters. Replaying the old settings gives gaps of about 920 and 922 meters.

To pass, the sail must stay within a kilometer of the target and keep its velocity error at or below 50 millimeters per second throughout the last ten orbits. With fresh observations, both flights pass the velocity check at the finish line. Watch what happens when we rewind the clock.

This is a simulation of motion in the orbital plane. It assumes a Sun-facing sail, ideal light sensors and a synchronized clock. The rule for dividing light was designed by hand. Hardware performance and recovery from arbitrary disturbances remain open questions.

LUNA 60 3D / Space Slime Mold
English narration generated with ElevenLabs
Moon texture from the three.js examples, credited to the three.js authors.
"""
    write(HERE/('YouTube-'+lang.upper()+'.md'),doc)

def transcribe(lang,wait=0):
    """Optional diagnostic. The text on screen comes only from story.json."""
    import time
    os.environ['HF_HUB_OFFLINE']='1'
    os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
    from transformers import WhisperProcessor,WhisperForConditionalGeneration
    import torch,difflib
    torch.set_num_threads(3)
    root=Path.home()/'.cache/huggingface/hub/models--openai--whisper-large-v3-turbo/snapshots'
    model_path=next(q for q in root.iterdir() if (q/'model.safetensors').is_file())
    pr=WhisperProcessor.from_pretrained(str(model_path),local_files_only=True)
    model=WhisperForConditionalGeneration.from_pretrained(str(model_path),local_files_only=True,dtype=torch.float16).to('cuda').eval()
    all_clips=list(tracks(lang,checked=False))
    dst=WORK/(lang+'-asr.json')
    done={q['file']:q for q in json.loads(dst.read_text('utf8'))} if dst.is_file() else {}
    deadline=time.monotonic()+wait
    def simplify(txt):
        return re.sub(r'\W+','',txt.casefold())
    with torch.no_grad():
        while True:
            pending=[(row,path) for row,path in all_clips if path.name not in done]
            if not pending:break
            available=[(row,path) for row,path in pending if path.exists() and time.time()-path.stat().st_mtime>0.5]
            if not available or len(available)<min(len(pending),4):
                if time.monotonic()<deadline:
                    time.sleep(2)
                    continue
                if not available:raise RuntimeError(f'Waiting for {len(pending)} audio clips')
            segment=available[:6]
            xs=[resample_poly(sf.read(path,dtype='float32')[0],160,441) for row,path in segment]
            batch=pr(xs,sampling_rate=16000,return_tensors='pt',return_attention_mask=True)
            pred=model.generate(input_features=batch.input_features.to('cuda',torch.float16),attention_mask=batch.attention_mask.to('cuda'),
                             language=lang,task='transcribe',max_new_tokens=190,return_timestamps=False,disable_compile=True)
            texts=pr.batch_decode(pred,skip_special_tokens=True)
            for (cue,path),txt in zip(segment,texts):
                source=cue[lang]
                score=difflib.SequenceMatcher(None,simplify(source),simplify(txt)).ratio()
                done[path.name]=dict(id=cue['id'],file=path.name,source=source,heard=txt,score=round(score,3))
            report=[done[path.name] for _,path in all_clips if path.name in done]
            dump(dst,report)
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
 1:"Halfway/we give|Can the",
 2:"/a research|We want|Sensing light/and using",
 3:"repeating/might work|So we|and ask",
 4:"/a hundred|It makes/in just|This moving",
 6:"In one/two kilometers|In another/two kilometers",
 7:"telling/or how|It has|and an",
 8:"The sail|the light disappears",
 10:"So when|we also|a reference",
 11:"/or behind|We also|Is the gap",
 12:"Its answer|How much/heating power|Using the/to guide",
 13:"/can only|In the/two kilometers|the first/about twelve|of the heating",
 14:"the first/ninety-two|Both decisions|The numbers/were chosen",
 15:"/change a flight|Look closely|A fine/half of one",
 16:"/collected by|reaches/of sixty-four|The mirrors/that open",
 17:"When they/one tries|Because|That is",
 18:"The mirrors|Here we/of the sail",
 19:"Think about/a ball|You feel|A mirror",
 21:"/the push|But the|Their temperatures/of the mirrors|after the light",
 23:"We let/about six|We score",
 24:"The second|the velocity difference/within",
 25:"Two objects/at the same|and immediately|if they/in different|Our comparison/and direction",
 27:"/over the last|about seventy-two/and seventy|Both flights",
 28:"These are/we used|If nothing|the recorded/and reproduce",
 29:"After forty/we make|Their positions|and even/of their hinges",
 30:"/at the last|Remember/forty orbits|before we froze",
 31:"Each time/light split|The values",
 32:"/the new|to calculate|What separates/how they",
 33:"It adds|Their velocities|while their/and temperatures",
 34:"/and the size|The sail|Even the/before it",
 35:"Compared with|it happens/six thousandths",
 36:"/by comparing|The computer/when the crossing|A real sensor/that timing",
 37:"/about eighty|Orange/to about|Green/to about",
 39:"The center|To the right/To the left|We put/in separate",
 40:"/along the|For the/toward|We measure",
 41:"Frozen reached/thirteen|Replay reached/nine hundred|With live/about a hundred",
 42:"/starting two|The largest/about nine|With live/about eighty",
 43:"Pause the/at the finish|in the flight|The velocity|four point/centimeters|That is",
 44:"Just after|the difference|nearly six/centimeters|That one",
 45:"Earlier/its velocity|about five|That is",
 46:"For the/the replayed|nearly/per second|That is",
 47:"What if|We try/and two|That gives/of live",
 48:"/all four|At one/only the|At ten/none passed",
 49:"/the same point|Another|These counts|They cannot",
 50:"Take the/with no|Leave them/but double|to a hundred",
 51:"/both sails|about a hundred|Yet both|Getting close/guarantee",
 52:"/by shrinking|from about/to about|In all/the pass",
 53:"The flight/the sail|and follows/in a single",
 54:"We also|Can the|the calculation/where to send",
 55:"/would start|Change the|measure|and compare/with the",
 56:"What mattered/used the|Sense the/then sense|That is/with Space",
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
 38:"でも、|その変化",
 40:"採点するときは、|目標まで",
 45:"でも、|こちらも、",
}
JA_WRAP={
 '月のまわりを進むと':"やがて",
 '一人が先に':"何周走っても",
 '反対向きに':"二つの",
 'たとえば、':"同じトラック",
 '帆は、一辺':"およそ",
 '月を八十周、':"飛ばします",
 '途中で何も加えずに、':"飛行時間",
 'では、':"どうして",
 '時計も、':"理想化",
 'でも、その前に':"毎秒およそ",
 '三つの結果':"上下に",
 '途中で何も加えずに、飛行時間だけを':"二倍の",
 'どの試験でも、':"四十周",
 '採点するときは、':"月に",
 '光を分ける計算を':"材料",
 '最後の十周で、位置の差':"約百",
 '動画では、':"いろいろな",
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
    # Phrase boundaries after listening to these specific recordings.
    # Revert to automatic placement if any replacement recording is used.
    overrides={
        's13-7518a6385c1a.mp3':[4.39,7.11,9.25],
        's54-46777cd13a26.mp3':[2.70,5.40,7.53],
        's55-8cf3a5adac65.mp3':[4.10,6.43,8.97],
    }
    names={cue['id']:path.name for cue,path in tracks(lang)}
    def stamp(ms):
        h,t=divmod(ms,3600000)
        m,t=divmod(t,60000)
        return f'{h:02}:{m:02}:{t//1000:02},{t%1000:03}'
    cues=[];previous=0
    for scene,(_,_,energy,first,last) in zip(scenes,clips):
        lines=blocks(scene,lang)
        assert re.sub(r'\s+','',''.join(lines))==re.sub(r'\s+','',display_text(scene,lang))
        splits=sync(lines,energy,first,last,lang)
        marks=overrides.get(names[scene['id']])
        if marks and len(marks)==len(splits)-2:
            splits[1:-1]=marks
        assert max(len(x) for line in lines for x in line.splitlines())<=(42 if lang=='en' else 22)
        for j,text in enumerate(lines):
            start=round(1000*(scene['onset']-first+splits[j]))
            end=round(1000*(scene['onset']-first+splits[j+1]))
            assert start>=previous and end>start and len(text.splitlines())<=2
            previous=end
            cues.append(f'{len(cues)+1}\n{stamp(start)} --> {stamp(end)}\n{text}')
    write(HERE/('Space-Slime-Mold-Feedback-Extended-'+lang.upper()+'.srt'),'\n\n'.join(cues)+'\n')
    print(lang,len(cues),'captions')

def main():
    global STORY
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--lang',required=True,choices=['ja','en'])
    parser.add_argument('--stage',default='all',choices=['audio','captions','asr','all'])
    parser.add_argument('--wait',type=int,default=0)
    args=parser.parse_args()
    lang=args.lang
    import time
    if args.stage=='asr':
        transcribe(lang,args.wait)
        return
    deadline=time.monotonic()+args.wait
    while time.monotonic()<deadline:
        try:
            STORY=json.loads((HERE/'story.json').read_text(encoding='utf8'))
            if len(list(tracks(lang)))==len(STORY):break
        except (FileNotFoundError,ValueError,RuntimeError):pass
        time.sleep(2)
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
