"""Bundle the arena, physical models and optional sculptor into one offline file."""
import base64, csv, json, zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STUDIO = ROOT.parents[1]/'WaveLab-Studio'
CLAY = ROOT.parent/'clay'
APP = ROOT/'LUNA60-Arena.html'

def read(path):
    return '\n'.join(s.rstrip(' \t') for s in path.read_text(encoding='utf-8-sig').split('\n'))

def navigation_results():
    """Pack comparisons for the example picker, independent of the live run."""
    def records(name):
        return csv.DictReader(read(ROOT/(name+'Nav.csv')).splitlines())
    out = {}
    for r in records('map'):
        if (r['shape'],r['tau_s'],r['noise_fraction'],r['impulse_mmps'])==('lens','45','0.01','0.02'):
            out.setdefault(r['field'],{})[r['method']] = [int(r['passes']),int(r['n'])]
    for r in records('array'):
        if r['seed']=='pooled' and r['scenario']=='single' and r['device']=='pair' and r['noise_factor']=='1' and float(r['span_m']) in (.3,2.4):
            out['span'+r['span_m']+'-'+r['span_error']] = [
                int(r['within_10cm']),int(r['n']),round(100*float(r['rms_m']),2)]
    for r in records('sun'):
        if (r['noise'],r['bias'])==('1','0'):
            a = out.setdefault(r['world']+r['sign']+'-'+r['laps'],[0,0])
            a[0]+=int(r['pass'])
            a[1]+=1
    return json.dumps(out,separators=(',',':'))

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
    triple = [row for row in csv.DictReader(read(ROOT/'evoTriple.csv').splitlines()) if row['steps']=='5760']
    parts = dict(sunData=read(ROOT/'sunData.json'),evoHistory=read(ROOT/'evoHistory.json'),evoReport=read(ROOT/'evoReport.json'),evoTriple=json.dumps(triple),
                 navCounts=navigation_results(), fieldCounts=json.dumps(counts,separators=(',',':')), css='\n'.join(read(ROOT/s) for s in ('game.css','voyage.css','inspector.css','loom.css','loomTrials.css','loomFleet.css','loomDiagnosis.css','loomGuide.css','fieldLab.css','navLab.css','evoLab.css','sunView.css')),
                 fieldBank=read(ROOT/'fieldBank.json'), passive=json.dumps(json.loads(read(ROOT/'passive.json')),separators=(',',':')),
                 transfer=json.dumps(transfer,separators=(',',':')), three='/*\n'+read(STUDIO/'LICENSE-Three.txt')+'\n*/\n'+
                 read(ROOT.parent/'legacy/WaveLab/three.min.js'), physics=read(STUDIO/'physics.js'),
                 plate=read(CLAY/'plate.js'), sculpt=payload, legacy=json.dumps(archive,separators=(',',':')))
    for key in ('model','school','world','deck','orbital','cosmos','waveProbe','inspector','chronicle','voyageStream','voyage','gradient','tether','traces','bundle','strings','loomModel','loomPhysics','loomView','loomSearch','loomFit','loomForces','loomJobs','loomGuide','loomDiagnosis','loomFleet','loomTrials','loom','formationSense','fieldFlight','fieldVolume','fieldLab','mapNav','arrayNav','sunNav','navView','navLab','evoFaces','evoOrbit','evoBench','evoSearch','evoView','evoLab','sunShapes','sunFlight','sunView','game'):
        parts[key] = read(ROOT/(key+'.js'))
    for key, source in parts.items():
        tag = '__'+key.upper()+'__'
        assert html.count(tag)==1 and '</script' not in source, key
        html = html.replace(tag,source)
    APP.write_bytes(html.encode('utf8'))
    print(APP.name,APP.stat().st_size)
if __name__=='__main__':
    build()
