"""Check the delivery file, caption order, decoded frames and narration coverage."""
from pathlib import Path
import subprocess as sp,json,re,sys
import numpy as np
p=Path(__file__).parent
video=p/'Space-Slime-Mold-EN.mp4'
cc=p/'Space-Slime-Mold-EN.srt'
streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(video)]))['streams']
assert len(streams)==2
v,a=streams
assert [v['codec_name'],v['width'],v['height'],v['avg_frame_rate'],v['nb_frames']]==['h264',1920,1080,'30/1','3690']
assert a['codec_name']=='aac' and a['channels']==2 and a['tags']['language']=='eng'
assert abs(float(a['duration'])-123)<.035
audio=np.frombuffer(sp.check_output(['ffmpeg','-loglevel','error','-xerror','-i',str(video),'-map','0:a:0','-f','f32le','pipe:1']),np.float32).reshape(-1,2)
print('Duration',v['duration'],'size',round(video.stat().st_size/1e6,2),'MB','Peak',abs(audio).max())
assert abs(audio).max()<1
srt=cc.read_text(encoding='utf-8').strip().split('\n\n')
def time_s(s):
    h,m,sec,ms=map(int,re.split('[:,]',s))
    return h*3600+m*60+sec+ms/1000
prior=0
for i,block in enumerate(srt,1):
    n,ts,*words=block.splitlines()
    start,end=map(time_s,ts.split(' --> '))
    assert prior<start<end<=123 and int(n)==i
    assert 1<=len(words)<=2 and max(map(len,words))<=42
    assert (audio[round(start*48000):round(end*48000)]**2).mean()>.00015
    prior=end
assert len(srt)==34
print('Caption windows with sound',len(srt))
a=sp.run(['ffmpeg','-nostdin','-loglevel','error','-xerror','-i',str(video),'-map','0:v:0','-vf','scale=192:108:flags=area,format=gray','-threads','4','-f','rawvideo','pipe:1'],stdout=sp.PIPE,check=True)
assert len(a.stdout)==3690*192*108
light=np.frombuffer(a.stdout,np.uint8).reshape(-1,192*108).mean(axis=1)
assert (light[30:-45]>4).all()
print('All frames decoded. Mid-film brightness range',light[30:-45].min(),light[30:-45].max())
