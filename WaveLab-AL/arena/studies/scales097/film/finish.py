"""Encode a fast-start H.264 MP4 with a separate companion SRT."""
from pathlib import Path
import subprocess as sp
DIR=Path(__file__).resolve().parent
WORK=DIR.parents[4]/'verify-sun097'/'orbit-film-en'
sp.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-y',
 '-i',str(WORK/'main.mp4'),'-i',str(WORK/'mix.wav'),
 '-map','0:v:0','-map','1:a:0','-c:v','libx264','-profile:v','high','-level:v','4.1',
 '-preset','medium','-crf','18','-pix_fmt','yuv420p','-threads','8','-maxrate','18M','-bufsize','30M',
 '-g','60','-c:a','aac','-b:a','192k','-ar','48000','-af',
 'loudnorm=I=-16:TP=-1.6:LRA=10:measured_I=-17.54:measured_TP=-0.97:measured_LRA=5.60:measured_thresh=-28.83:offset=0.15:linear=false',
 '-metadata:s:a:0','language=eng','-metadata','title=Space Slime Mold | Steering with Sunlight',
 '-metadata','comment=LUNA 60 simulation study. Phase 097, 100 km lunar orbit. Enlarged sail and illustrative views. Moon texture from Three.js examples.',
 '-movflags','+faststart',str(DIR/'Space-Slime-Mold-EN.mp4')],check=True)
