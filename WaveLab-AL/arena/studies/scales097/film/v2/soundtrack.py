"""Assemble locally recorded lines at the captioned onsets and crossfade the original score."""
from cut import *
import numpy as np, subprocess as sp, soundfile as sf
from scipy.ndimage import gaussian_filter1d as blur
from concurrent.futures import ThreadPoolExecutor
from captions import main as sidecar
SR=48000; length=round(total*SR/FPS)
def process(task):
    start,path,s=task
    x,s0=sf.read(path,dtype='float32')
    assert x.ndim==1
    a,b=round(s['start']*s0),round(s['end']*s0)
    cmd=['ffmpeg','-nostdin','-loglevel','error','-f','f32le','-ar',str(s0),'-ac','1','-i','pipe:0','-af',
         f'highpass=f=70,atempo={PACE},aresample=48000,acompressor=threshold=0.20:ratio=1.85:attack=9:release=90:makeup=1.27',
         '-f','f32le','pipe:1']
    audio=np.frombuffer(sp.check_output(cmd,input=np.pad(x[a:b],(0,round(.06*s0))).tobytes()),np.float32).copy()
    audio[:240]*=np.linspace(0,1,240)
    audio[-400:]*=np.linspace(1,0,400)
    assert abs((b-a)/(s0*PACE)-len(audio)/SR)<.13
    return round(start*SR),audio
def env(x,sigma):
    return np.sqrt(blur((x[:len(x)//480*480].reshape(-1,480,1 if x.ndim==1 else 2)**2).mean(axis=(1,2)),sigma=sigma*100))
def main():
    sidecar()
    speech=np.zeros(length,np.float32)
    tasks=[(a['start']/FPS+rel,a['voice'],sen) for a in shots.values() for rel,sen in a['speech']]
    with ThreadPoolExecutor(4) as pool:
        finish=0
        for offset,wav in pool.map(process,tasks):
            assert offset>=finish
            finish=offset+len(wav)
            speech[offset:finish]=wav
    score,rate=sf.read(next(WORK.glob('music-*.wav')),dtype='float32')
    assert rate==SR and score.shape[1]==2
    bed=np.zeros((length,2),dtype='float32')
    def put(at,frm,duration,rise,fall):
        seg=score[round(frm*SR):round(frm*SR)+round(duration*SR)].copy()
        first,last=round(rise*SR),round(fall*SR)
        seg[:first]*=np.sin(np.linspace(0,np.pi/2,first))[:,None]
        seg[-last:]*=np.cos(np.linspace(0,np.pi/2,last))[:,None]
        start=round(at*SR)
        bed[start:start+len(seg)]+=seg
    # Quiet through the eclipse, bring back the pulse as the mirrors open.
    put(0,0,95,1,6)
    put(88,0,68,6,5)
    put(145,88,32,7,8)
    put(165,0,69,9,5)
    # Rise into the target-relative view, then let the last phrase resolve on the credits.
    put(total/FPS-123,0,123,11,4)
    loud=20*np.log10(env(bed,1.83)+1e-6)
    duck=blur(np.clip(env(speech,.34)/.061,0,1),sigma=17)
    gain=10**((np.clip(-30.7-loud,-16,12)-5.7*duck)/20)
    bed*=np.interp(np.arange(length)/480,np.arange(len(gain)),gain)[:,None]
    mix=bed+speech[:,None]
    mix*=min(.915/np.max(np.abs(mix)),1.14)
    for label,x in [('voice',speech),('music',bed),('output',mix)]:
        print(label,'rms dB',20*np.log10(np.mean(x*x)**.5),'Peak',abs(x).max())
    sf.write(TMP/'sound.wav',mix,SR,'PCM_24')
    cmd=['ffmpeg','-nostdin','-hide_banner','-i',str(TMP/'sound.wav'),'-af','loudnorm=I=-16:TP=-1.7:LRA=10:print_format=json','-f','null','-']
    data=sp.run(cmd,capture_output=True,check=True).stderr.decode('utf-8','replace')
    vals=json.loads(data[data.rfind('{'):data.rfind('}')+1])
    print(vals)
    af='loudnorm=I=-16:TP=-1.7:LRA=10:measured_I={input_i}:measured_TP={input_tp}:measured_LRA={input_lra}:measured_thresh={input_thresh}:offset={target_offset}:linear=false'.format(**vals)
    sp.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(TMP/'sound.wav'),'-af',af,'-ar','48000','-c:a','aac','-b:a','192k',str(TMP/'sound.m4a')],check=True)
if __name__=='__main__':main()
