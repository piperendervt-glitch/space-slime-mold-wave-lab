"""Offline af_heart narration. Uses the local inference code and weights of the first lunar film."""
from pathlib import Path
import os, sys, json, hashlib
os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
sys.dont_write_bytecode=True
import numpy as np, soundfile as sf
here=Path(__file__).resolve().parent
work=here.parents[4]/'verify-sun097'
sys.path.insert(0,str(work/'orbit-film-en'/'voice'))
import localvoice as lv
out=work/'body106-film'/'en'
SR=24000
# Kokoro American phonetic spellings, in narration order. | inserts a breath.
phonetics="""kæn ɐ tˈɪltᵻd sˈAl stˈɛdi ɪtsˈɛlf wɪð sˈʌnlˌIt ɐlˈOn?
mˈit spˈAs slˈIm mˈOld, ɐ sˈɪmjəlˌATᵻd sˈOləɹ sˈAl ˈɔɹbᵻTɪŋ ðə mˈun.
ɐ hˈʌndɹəd kəlˈɑməTəɹz ɐbˈʌv ðə mˈun, ðɪs ɡlˈOɪŋ dˈɑt mˈɑɹks ˌWəɹ tˈɑɹɡət.
wi ɹəlˈis ðə sˈAl tˈu kəlˈɑməTəɹz ɐhˈɛd ɑn ðə sˈAm ˈɔɹbət, wɪð ɐ wˈʌn dəɡɹˈi tˈɪlt.
ðə tˈɛn ɡɹˈæm bˈɑdi kˈæɹiz sˈɪksti tˈIni mˈɪɹəɹz ðæt ˈOpən æz ðA wˈɔɹm ˈʌp.
tˈu wˈAts bˈæləns ðə bˈɑdi.|ɐ fˈIn mˈɛʃ bəhˈInd ɪt kˈæʧᵻz sˈʌnlˌIt.
hˈɪɹ ɪz ði Idˈiə wi wˈɑntᵻd tə tˈɛst.
wˈʌt ɪf hˈit bˈɪldz ˈʌp ʌnˈivənli əkɹˈɔs ðə mˈɛʃ, ʃˈɪftɪŋ ðə pˈYnt wˌɛɹ sˈʌnlˌIt pˈʊʃᵻz?
ɑn ðə lˈɛft, ðə pɹˈɛʃəɹ sˈɛntəɹ stˈAz fˈɪkst.|ɑn ðə ɹˈIt, ɪt ʃˈɪfts wɪð hˈit.
bˈOθ tˈɜɹn bˈæk tʊwˈɔɹd ðə sˈʌn.|wˈɑʧ ðə wˈʌn ɑn ðə lˈɛft swˈɪŋ ɹˈIt pˈæst ɪt.
nˈW wˈɑʧ ðə sˈAl ɑn ðə ɹˈIt.|ˈæftəɹ fˈɔɹTi ˈɔɹbəts, wi ɡˈɪv ɪt ɐ sˈʌdən pˈʊʃ.
wi ˈæd wˈʌn mˈɪləmˌiTəɹ pɜɹ sˈɛkənd ʌv fˈɔɹwəɹd spˈid, ænd ɐ tˈIni spˈɪn.
ðə tˈɪlt ɡɹˈOz, ænd ðə pɹˈɛʃəɹ sˈɛntəɹ ʃˈɪfts.
ɐbˈWt tˈu ˈWəɹz ænd θˌɜɹTi ˈAt mˈɪnəts lˈATəɹ, bˈOθ tˈɪlt ænd tˈɜɹnɪŋ ɹˈAt ɑɹ bˈæk wɪðˈɪn lˈɪməts.
pˈYntɪŋ ðə ɹˈIt wˈA ɪz ˈOnli hˈæf ðə tˈɛst.|kæn ðə sˈAl ɡˈɛt bˈæk ɪn stˈɛp wɪð ðə tˈɑɹɡət?
ðə sˈAl jˈuzᵻz tˈImɪŋ kjˈuz, ɪnklˈudɪŋ lˈunəɹ ɪklˈɪpsᵻz, tə ɐʤˈʌst hˈW ɪt hˈits ðə mˈɪɹəɹz.
ɹiplˈA ðə lˈIt pˈæTəɹn fɹəm ɐn ˌʌndɪstˈɜɹbd flˈIt, ænd ðə spˈid ˈɛɹəɹ ɡɹˈOz.
wɪð fɹˈɛʃ ˌɑbzəɹvˈAʃənz, ðə lˈɑɹʤəst spˈid ˈɛɹəɹ ˈOvəɹ ðə fˈInᵊl tˈɛn ˈɔɹbəts ɪz ɐbˈWt fˈɔɹTi mˈɪləmˌiTəɹz pɜɹ sˈɛkənd.
wi ɹˈæn θˌɜɹTi tˈu mˈɔɹ sənˈɛɹiˌOz, vˈɛɹiɪŋ ðə dəɹˈɛkʃən ænd tˈImɪŋ ʌv ðə pˈʊʃ.
ˈɔl θˌɜɹTi tˈu pˈæst ðə pˈYntɪŋ tˈɛst.|θˈɜɹTi ˈɔlsO pˈæst ði ˈɔɹbət tˈɛst.
ɐ sˈɛpəɹət θˈɜɹmᵊl mˈɛməɹi stˈɔɹz ɐ sˈɪɡnᵊl fɔɹ stˈɪɹɪŋ ɐlˈɔŋ ði ˈɔɹbət.|dˈɪd ɪt hˈɛlp?
wi kˈɛpt ðə mˈɛʃ ɹɪspˈɑns, bət ɪɡnˈɔɹd ðæt mˈɛməɹi.|ɪɡzˈæktli ðə sˈAm kˈAsᵻz pˈæst.
ɐ wˈʌn dəɡɹˈi twˈɪst ɐɹˈWnd ðə pˈYntɪŋ ˈæksɪs stˈAd ðˈɛɹ.
ɪn ɐ lˈɔŋɡəɹ tˈɛst wɪð ʤˈʌst ɐ spˈid ʧˈAnʤ, ðə sˈAl mˈɪst ðə spˈid lˈɪmət bI ˈɔɹbət wˈʌn hˈʌndɹəd ænd sˈɪksti.
ðə klˈɑk ænd sˈɛnsəɹz ɑɹ IdˈiəlˌIzd.|ðə mətˈɪɹiəl ɹɪspˈɑns ɪz stˈɪl ɐ hIpˈɑθəsɪs.
ðə nˈɛkst ɪkspˈɛɹəmənt ɪz tˈænʤəbᵊl.|kæn ɐ ɹˈiəl mˈɛʃ ʃˈɪft ɪts pɹˈɛʃəɹ sˈɛntəɹ bI ɐbˈWt ɐ θˈɜɹd ʌv ɐ mˈɪləmˌiTəɹ?""".splitlines()

def render():
    lines=json.loads((here/'narration.json').read_text(encoding='utf8'))
    assert hashlib.sha256(chr(10).join(k['en'] for k in lines).encode()).hexdigest()=='ef473aabf407a6455ec00704f5925b04d7864675f454785fde63e2259b90a9ef','Update phonetics for new text'
    out.mkdir(parents=True,exist_ok=True)
    for i,(line,ph) in enumerate(zip(lines,phonetics,strict=True)):
        sid=line['id']
        if len(sys.argv)>1 and sid not in sys.argv[1:]: continue
        lv.torch.manual_seed(2705+i)
        waves=[]
        for part in ph.split('|'):
            assert all(c in lv.config['vocab'] for c in part)
            x=lv.say(part,.985)[0]
            assert np.isfinite(x).all()
            where=np.flatnonzero(np.abs(x)>.002)
            x=x[max(0,where[0]-1440):min(len(x),where[-1]+2150)].copy()
            x[:120]*=np.linspace(0.,1.,120)
            x[-120:]*=np.linspace(1.,0.,120)
            if waves: waves.append(np.zeros(round(.25*SR),np.float32))
            waves.append(x)
        y=np.concatenate(waves)
        y*=min(.8/np.max(np.abs(y)),.085/np.sqrt(np.mean(y*y)))
        path=out/(sid+'.wav')
        sf.write(path,y,SR,subtype='PCM_24')
        print(sid,round(len(y)/SR,3),flush=True)
if __name__=='__main__': render()
