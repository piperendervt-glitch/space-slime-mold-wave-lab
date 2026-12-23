"""Decode the complete delivery, audit captions and compare CSV values to trials."""
from cut import *
from publish_local import chapters
from captions import cues
import csv,re,subprocess as sp,numpy as np
video=HOME/(NAME+'.mp4')
cc=HOME/(NAME+'.srt')
meta=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_chapters','-of','json',str(video)]))
def stream(kind):
    selected=[q for q in meta['streams'] if q['codec_type']==kind]
    assert len(selected)==1
    return selected[0]
v,a=stream('video'),stream('audio')
assert not any(x['codec_type']=='subtitle' for x in meta['streams'])
assert [v['codec_name'],v['width'],v['height'],v['avg_frame_rate'],v['nb_frames']]==['h264',1920,1080,'30/1',str(total)]
assert a['codec_name']=='aac' and a['channels']==2 and a['tags']['language']=='eng'
assert abs(float(a['duration'])-total/FPS)<.045
assert len(meta['chapters'])==len(chapters)
for ch,(k,name) in zip(meta['chapters'],chapters):
    assert abs(float(ch['start_time'])-shots[k]['start']/FPS)<.002 and ch['tags']['title']==name
print('Frames',total,'duration',v['duration'],'MB',round(video.stat().st_size/1e6,2),'chapters',len(chapters),flush=True)
audio=np.frombuffer(sp.check_output(['ffmpeg','-v','error','-xerror','-i',str(video),'-map','0:a:0','-f','f32le','pipe:1']),np.float32).reshape(-1,2)
print('Peak',abs(audio).max(),'audio length',len(audio)/48000)
assert abs(audio).max()<1
def time_s(s):
    h,m,sec,ms=map(int,re.split('[:,]',s))
    return h*3600+m*60+sec+ms/1000
srt=cc.read_text(encoding='utf-8').strip().split('\n\n')
check=list(cues())
assert len(srt)==len(check)
last=0
for i,(block,(p,q,phrase)) in enumerate(zip(srt,check),1):
    n,ts,*words=block.splitlines()
    start,end=map(time_s,ts.split(' --> '))
    assert last<=start<end<=total/FPS and int(n)==i
    assert abs(start-p)<.001 and abs(end-q)<.001 and phrase=='\n'.join(words)
    assert 1<=len(words)<=2 and max(map(len,words))<=42
    assert (audio[round(start*48000):round(end*48000)]**2).mean()>.00015
    last=end
print('Spoken captions',len(check),flush=True)
raw=sp.check_output(['ffmpeg','-nostdin','-v','error','-xerror','-threads','6','-i',str(video),'-map','0:v:0','-vf','scale=176:100:flags=area,format=gray','-threads','4','-f','rawvideo','pipe:1'])
assert len(raw)==total*176*100
pix=np.frombuffer(raw,np.uint8).reshape(-1,176*100)
br=pix.mean(axis=1)
assert (br[30:-58]>4).all()
print('Decoded all frames. Mid-film brightness range',br[30:-58].min(),br[30:-58].max())
data=lines(TMP/'trials.json')
with (HOME/'Disturbance-Trials.csv').open() as f:
    table=list(csv.DictReader(f))
assert len(table)==len(data['rows'])==48
for item,trial in zip(table,data['rows']):
    assert item['mode']==trial['mode'] and float(item['initial_along_m'])==trial['offset']
    assert float(item['prograde_impulse_mm_s'])==trial['dv']
    assert float(item['peak_distance_m'])==trial['peak']
    assert float(item['peak_relative_speed_mm_s'])==trial['speed']
    assert (item['pass_both_limits']=='true')==(trial['peak']<=1000 and trial['speed']<=50)
print('CSV rows checked',len(table))
