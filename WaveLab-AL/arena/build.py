"""Bundle the arena, physical models and optional sculptor into one offline file."""
import base64, csv, json, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STUDIO = ROOT.parents[1]/'WaveLab-Studio'
CLAY = ROOT.parent/'clay'
APP = ROOT/'LUNA60-Arena.html'

def read(path):
    return '\n'.join(s.rstrip(' \t') for s in path.read_text(encoding='utf-8-sig').split('\n'))

def build():
    html = read(ROOT/'game.in')
    # Reuse the parent scripts when opening the optional editor in a fresh iframe.
    old = read(CLAY/'editor.in')
    for tag, filename in [('CSS','style.css'), ('RENDER','view.js'), ('BRUSH','brush.js'),
                          ('SWARM','swarm.js'), ('CONTROLS','controls.js')]:
        old = old.replace('__'+tag+'__',read(CLAY/filename))
    payload = base64.b64encode(zlib.compress(old.encode('utf8'),9)).decode()
    bench = json.loads(read(STUDIO/'checks/benchmark.json'))
    archive = bench['best']
    transfer = {k:bench[k] for k in ('h','history','start','c')}
    assert len(archive)==512 and all(0<=v<=1 for v in archive)
    counts = {}
    for row in csv.DictReader(read(ROOT/'fieldFlights.csv').splitlines()):
        counts.setdefault(row['scenario'],{}).setdefault(row['shape'],{})[row['policy']] = int(row['passes'])
    parts = dict(fieldCounts=json.dumps(counts,separators=(',',':')), css='\n'.join(read(ROOT/s) for s in ('game.css','voyage.css','inspector.css','loom.css','loomTrials.css','loomFleet.css','loomDiagnosis.css','loomGuide.css','fieldLab.css')),
                 fieldBank=read(ROOT/'fieldBank.json'), passive=json.dumps(json.loads(read(ROOT/'passive.json')),separators=(',',':')),
                 transfer=json.dumps(transfer,separators=(',',':')), three='/*\n'+read(STUDIO/'LICENSE-Three.txt')+'\n*/\n'+
                 read(ROOT.parent/'legacy/WaveLab/three.min.js'), physics=read(STUDIO/'physics.js'),
                 plate=read(CLAY/'plate.js'), sculpt=payload, legacy=json.dumps(archive,separators=(',',':')))
    for key in ('model','school','world','deck','orbital','cosmos','waveProbe','inspector','chronicle','voyageStream','voyage','gradient','tether','traces','bundle','strings','loomModel','loomPhysics','loomView','loomSearch','loomFit','loomForces','loomJobs','loomGuide','loomDiagnosis','loomFleet','loomTrials','loom','formationSense','fieldFlight','fieldVolume','fieldLab','game'):
        parts[key] = read(ROOT/(key+'.js'))
    for key, source in parts.items():
        tag = '__'+key.upper()+'__'
        assert html.count(tag)==1 and '</script' not in source, key
        html = html.replace(tag,source)
    APP.write_bytes(html.encode('utf8'))
    print(APP.name,APP.stat().st_size)
if __name__=='__main__':
    build()
