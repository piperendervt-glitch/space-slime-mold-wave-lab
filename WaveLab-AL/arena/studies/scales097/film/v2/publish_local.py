"""Build a local chaptered, fast-start MP4. No subtitles are burned in."""
from cut import *
import subprocess as sp
chapters=[
    ('n1','Can the sail steer itself?'),
    ('v3','The moving target'),
    ('n4','How the sail senses its timing'),
    ('n7','Light, heat and mirror motion'),
    ('n8','Two rules and an undisturbed flight'),
    ('n9','A controlled comparison'),
    ('n13','The unexpected push'),
    ('n21','Can a real sensor tell?'),
    ('n22','Riding with the target'),
    ('n15','Peak distance and speed'),
    ('n20','Why the last instant can mislead'),
    ('n17','Testing different pushes'),
    ('n18','A longer flight'),
    ('n19','What the model shows')]
def build():
    meta=';FFMETADATA1\ntitle=Space Slime Mold | The Feedback Test\nartist=LUNA 60\ncomment=Phase 097. Simulated planar lunar orbit. Illustrative 3D rendering. Lunar texture from Three.js examples.\n'
    bounds=[shots[key]['start'] for key,title in chapters]+[total]
    for k,(_,name) in enumerate(chapters):
        meta+=f'[CHAPTER]\nTIMEBASE=1/30000\nSTART={bounds[k]*1000}\nEND={bounds[k+1]*1000}\ntitle={name}\n'
    (TMP/'chapters.ffmeta').write_text(meta,encoding='utf-8')
    (TMP/'source.ffconcat').write_text("ffconcat version 1.0\nfile a.mp4\nfile b.mp4\n",encoding='utf-8')
    target=HOME/(NAME+'.mp4')
    sp.run(['ffmpeg','-nostdin','-y','-hide_banner','-loglevel','warning','-f','concat','-i','source.ffconcat',
        '-i','sound.m4a','-f','ffmetadata','-i','chapters.ffmeta','-map','0:v:0','-map','1:a:0','-map_metadata','2','-map_chapters','2',
        '-metadata:s:a:0','language=eng','-metadata:s:v:0','language=eng','-c:a','copy','-c:v','libx264',
        '-preset','fast','-crf','19','-threads','10','-g','60','-profile:v','high','-level:v','4.1',
        '-maxrate','14M','-bufsize','24M','-pix_fmt','yuv420p','-movflags','+faststart','-progress','finish.log',str(target)],cwd=TMP,check=True)
if __name__=='__main__':build()
