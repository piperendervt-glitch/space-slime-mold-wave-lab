"""Small mobile copy and clean MP3 stem from the verified English re-voice."""
from pathlib import Path
import json
import subprocess as sp

root = Path(__file__).resolve().parent
name = 'LUNA60-Body106-EN-ElevenLabs'
def transcode(source,flags,dest):
    if dest.exists():
        raise FileExistsError(dest)
    sp.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-n','-i',str(source),*flags,str(dest)],check=True)

def streams(p):
    cmd=['ffprobe','-v','error','-show_streams','-show_chapters','-show_format','-of','json',str(p)]
    return json.loads(sp.check_output(cmd))

def main():
    movie=root/(name+'.mp4')
    stem=root/(name+'.wav')
    mp3=root/(name+'.mp3')
    mobile=root/(name+'-720p.mp4')
    src=streams(movie)
    length=float(src['format']['duration'])
    assert abs(float(streams(stem)['format']['duration'])-length)<.05
    assert len(src['chapters'])==13
    transcode(stem,['-map','0:a:0','-c:a','libmp3lame','-b:a','192k','-metadata','title=Body 106 | English narration (ElevenLabs)'],mp3)
    transcode(movie,['-map','0:v:0','-map','0:a:0','-map_chapters','0',
        '-vf','scale=1280:720:flags=lanczos,format=yuv420p','-c:v','libx264','-threads','6',
        '-crf','22','-preset','veryfast','-maxrate','3400k','-bufsize','6800k',
        '-profile:v','high','-level:v','3.1','-g','60','-c:a','copy','-movflags','+faststart'],mobile)
    for p in [mp3,mobile]:
        q=streams(p)
        assert abs(float(q['format']['duration'])-length)<.1
        if p==mobile:
            assert len(q['chapters'])==13
            video=next(x for x in q['streams'] if x['codec_type']=='video')
            assert (video['width'],video['height'],video['nb_frames'])==(1280,720,src['streams'][0]['nb_frames'])
        sp.run(['ffmpeg','-v','error','-nostdin','-xerror','-i',str(p),'-f','null','-'],check=True)
        print(p.name,q['format']['duration'],p.stat().st_size)
if __name__=='__main__':main()
