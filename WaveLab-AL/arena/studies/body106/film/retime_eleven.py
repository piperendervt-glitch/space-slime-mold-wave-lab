"""Offline post-production for a new English voice recording.

Input: one mono WAV for each id in narration.json, recorded in English.
These commands do not call a speech service or require an API key.

    python retime_eleven.py --dry-run --voice-dir <directory>
    python retime_eleven.py

With no --voice-dir, the input is verify-sun097/body106-film/eleven/voice.
The speech WAV is aligned to the new MP4 timeline, including all edit gaps.
"""
import argparse
import importlib.util
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
import numpy as np
import soundfile as sf
import score

HERE = Path(__file__).resolve().parent
BASE = HERE.parents[4] / "verify-sun097" / "body106-film"
DEFAULT = BASE / "eleven" / "voice"
STEM = "LUNA60-Body106-EN-ElevenLabs"
SUFFIXES = (".mp4", ".srt", ".wav")


def stage_clips(source, stage, dry_run):
    """Keep the original voice and all previous renders read-only."""
    destination = stage / "en"
    destination.mkdir()
    cues = [line["id"] for line in score.script]
    if len(cues) != 26 or len(set(cues)) != 26:
        raise ValueError("Expected the 26 unique lines of the Body 106 script")
    missing = [key for key in cues if not (source / (key + ".wav")).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing WAV files in {source}: {', '.join(missing)}")
    for key in cues:
        path = source / (key + ".wav")
        if not dry_run:
            for folder in ("en", "ja"):
                original = BASE / folder / path.name
                if original.exists() and path.samefile(original):
                    raise ValueError("Original clips can be used only for --dry-run")
        samples, rate = sf.read(path, dtype="float32")
        if samples.ndim != 1 or not np.isfinite(samples).all():
            raise ValueError(f"{path.name} must be a finite, mono recording")
        if len(samples) < .25 * rate or np.max(np.abs(samples)) <= .003:
            raise ValueError(f"{path.name} is too short or silent")
        # score.track strips trailing silence and resamples each line to 48 kHz.
        if len(samples) <= rate:
            samples = np.pad(samples, (0, rate + 1 - len(samples)))
        sf.write(destination / path.name, samples, rate, "PCM_24")


def align_caption_splits(path, voice):
    """Move within-line splits toward nearby pauses. Keep clip start/end intact."""
    blocks=[b.splitlines() for b in path.read_text(encoding='utf8').strip().split('\n\n')]
    def ms(s):
        h,m,t,x=map(int,re.split('[:,]',s))
        return ((h*60+m)*60+t)*1000+x
    def stamp(x):
        m,t=divmod(int(x),60000)
        return f'00:{m:02}:{t//1000:02},{t%1000:03}'
    # 10 ms bins. A split is moved only if it has a clear silence within 0.4 s.
    size=score.sr//100
    levels=np.mean(voice[:len(voice)//size*size].reshape(-1,size)**2,axis=1)
    energy=np.convolve(levels,np.ones(7)/7,mode='same')
    for left,right in zip(blocks,blocks[1:]):
        start,mid=left[1].split(' --> ')
        other,end=right[1].split(' --> ')
        if mid!=other:continue
        target=ms(mid)/10
        lo=max(int(target)-40,ms(start)//10+115)
        hi=min(int(target)+41,ms(end)//10-115)
        if lo>=hi:continue
        i=np.arange(lo,hi)
        best=i[np.argmin(energy[i]+((i-target)/40)**2*1e-5)]
        if energy[best]>0.00006:continue
        x=stamp(best*10)
        left[1]=start+' --> '+x
        right[1]=x+' --> '+end
    path.write_text('\n\n'.join('\n'.join(b) for b in blocks)+'\n',encoding='utf8')


def prepare(stage):
    # Stage is a sibling of the original scratch folder so the read-only music
    # reference in score.mix is still correct. Keep its normal filenames here.
    score.here = score.work = stage
    result = score.track("en")
    shots, lines, sounds, frames = result
    if len(shots) != 13 or len(lines) != 26:
        raise ValueError("The new cut must contain all 13 scenes and 26 lines")
    voice = np.zeros(frames * score.unit, dtype=np.float32)
    stop = 0
    for (at, sound), (first, last, _) in zip(sounds, lines):
        if at < stop or at != first * score.unit:
            raise ValueError("Narration overlap or timing mismatch")
        stop = at + len(sound)
        if not stop <= last * score.unit <= len(voice):
            raise ValueError("Narration overruns its caption or the final frame")
        voice[at:stop] = sound
    stem = stage / score.edition("en")
    sf.write(stem.with_suffix(".wav"), voice, score.sr, "PCM_24")
    # Reuse the exact same processed samples in the mix and isolated track.
    score.track = lambda lang: result
    score.mix("en")
    align_caption_splits(stem.with_suffix('.srt'),voice)
    if sf.info(stage / "en-mix.wav").frames != len(voice):
        raise ValueError("The mix length differs from the narration timeline")
    if not (stage / "en.m4a").stat().st_size:
        raise ValueError("The encoded mix is empty")
    if json.loads((stage / "en.json").read_text(encoding="utf8")) != shots:
        raise ValueError("The exported cut does not match the audio")
    return shots, stem


def render(stage, shots, dry_run):
    # Import before redirecting scratch writes so the original simulation
    # telemetry and stress-test data are read directly from the study.
    import film
    film.lang = "en"
    film.here = film.work = stage
    renderer = film.ren.Render()
    try:
        if dry_run:
            film.check(renderer, shots, .83)
            if not (stage / "check-en-0.83.jpg").stat().st_size:
                raise ValueError("No preview generated")
            return
        film.movie(renderer, shots)
    finally:
        renderer.close()
    # The 3D renderer prepends the legacy film directory to sys.path.
    # Always bind this edition's verifier, regardless of that search order.
    spec = importlib.util.spec_from_file_location('verify106', HERE/'verify.py')
    verify = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(verify)
    verify.here = verify.work = stage
    try:
        verify.run("en")
    except Exception:
        saved=BASE/"eleven"/"review-failed"
        saved.mkdir(exist_ok=True,parents=True)
        for f in stage.iterdir():
            if f.is_file() and f.suffix in (".mp4",".srt",".wav",".json"):
                shutil.copyfile(f,saved/f.name)
        raise
    audit = BASE / "eleven" / "review"
    audit.mkdir(parents=True, exist_ok=True)
    for name in ("master-en.jpg","verified-en.json","en.json","en.ffmeta"):
        shutil.copyfile(stage / name, audit / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--voice-dir", type=Path, default=DEFAULT)
    parser.add_argument("--dry-run", "--check-only", action="store_true",
                        help="Check the clips, mix, timing and 13 preview frames only")
    args = parser.parse_args()
    source = args.voice_dir.resolve()
    outputs = [HERE / (STEM + ext) for ext in SUFFIXES]
    if not args.dry_run:
        for path in outputs:
            if path.exists():
                raise FileExistsError(f"Retaining the existing output {path}")
    print("Voice input:", source, flush=True)
    with tempfile.TemporaryDirectory(dir=BASE.parent, prefix="body106-audio-") as temp:
        stage = Path(temp)
        stage_clips(source, stage, args.dry_run)
        shots, stem = prepare(stage)
        render(stage, shots, args.dry_run)
        if args.dry_run:
            print("Dry run passed. No master written.")
            return
        for out in outputs:
            with stem.with_suffix(out.suffix).open("rb") as inp, out.open("xb") as dest:
                shutil.copyfileobj(inp, dest)
            print(out)


if __name__ == "__main__":
    main()
