"""Offline Japanese WAV narration from installed OneCore voices, no speaker output."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import wave

HERE=Path(__file__).resolve().parent
DEST=HERE.parents[4]/'verify-sun097'/'body106-film'/'ja'
CS=r'''
using System;
using System.Linq;
using System.IO;
using System.Globalization;
using System.Text;
using Windows.Media.SpeechSynthesis;
class WaveSpeech {
    static void Main(string[] args) {
        Console.InputEncoding = new UTF8Encoding(false);
        using(var s = new SpeechSynthesizer()) {
            s.Voice = SpeechSynthesizer.AllVoices.First(v =>
                v.Language == "ja-JP" && v.DisplayName == "Microsoft " + args[0]);
            s.Options.SpeakingRate = Double.Parse(args[1], CultureInfo.InvariantCulture);
            s.Options.AudioPitch = Double.Parse(args[2], CultureInfo.InvariantCulture);
            s.Options.AppendedSilence = SpeechAppendedSilence.Min;
            string line;
            while((line=Console.ReadLine())!=null) {
                int split = line.IndexOf('\t');
                string id = line.Substring(0,split);
                if (!System.Text.RegularExpressions.Regex.IsMatch(id, @"^[a-zA-Z0-9_-]+$")) throw new ArgumentException("Invalid cue id");
                using(var stream = s.SynthesizeTextToStreamAsync(line.Substring(split+1)).AsTask().GetAwaiter().GetResult())
                using(var input = stream.AsStreamForRead())
                using(var file = File.Create(id+".wav")) input.CopyTo(file);
            }
        }
    }
}'''

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('script',nargs='?',type=Path,default=HERE/'narration.json')
    ap.add_argument('--voice',default='Ayumi')
    ap.add_argument('--rate',default=1.0,type=float)
    ap.add_argument('--pitch',default=1.0,type=float)
    args=ap.parse_args()
    cues=json.loads(args.script.read_text(encoding='utf-8-sig'))
    seen=set()
    lines=[]
    for cue in cues:
        key=str(cue['id'])
        if not re.fullmatch('[A-Za-z0-9_-]+',key) or key.lower() in seen:
            raise ValueError('Invalid or duplicate id '+key)
        seen.add(key.lower())
        text=' '.join((cue.get('speak') or cue['ja']).split())
        if not text: raise ValueError('Empty narration for '+key)
        lines.append(key+'\t'+text+'\n')
    DEST.mkdir(parents=True,exist_ok=True)
    sdk=Path(os.environ['ProgramFiles(x86)'])/'Windows Kits'/'10'/'UnionMetadata'
    md=max(sdk.glob('10.*/Windows.winmd'))
    net=Path(os.environ['SystemRoot'])/'Microsoft.NET'/'Framework64'/'v4.0.30319'
    src=DEST/'speak106.cs'
    exe=DEST/'speak106.exe'
    src.write_text(CS,encoding='utf-8')
    subprocess.run([net/'csc.exe','/nologo','/target:exe','/out:'+str(exe),'/r:'+str(md),
        '/r:'+str(net/'System.Runtime.dll'),'/r:'+str(net/'System.Runtime.WindowsRuntime.dll'),str(src)],check=True,cwd=DEST)
    subprocess.run([exe,args.voice,str(args.rate),str(args.pitch)],cwd=DEST,
                   input=''.join(lines).encode('utf-8'),check=True)
    for cue in cues:
        path=DEST/(str(cue['id'])+'.wav')
        with wave.open(str(path),'rb') as w:
            if not w.getnframes(): raise ValueError('Empty WAV '+path.name)
            print(f'{path.name}  {w.getnframes()/w.getframerate():.3f} s  {w.getframerate()} Hz')
if __name__=='__main__':main()
